import { createMemoryStorage } from '../engine/save';
import {
  applyShaniCoinEvent,
  createInitialCoinLedger,
  extractDailyEventDate,
  formatUtcDate,
  getDailyBonusCoinEvent,
  isValidCosmeticId,
  isValidUtcDate,
  pruneLedgerEventIds,
  safeDescribeValue,
  sanitizeCosmeticItem,
  validateShaniCoinEvent
} from '../engine/shaniCoins';
import type {
  CosmeticItem,
  DebugPostMessageRecord,
  ShaniCoinEvent,
  ShaniCoinLedger,
  StorageLike
} from '../engine/types';
import {
  DEFAULT_CATALOG_PRICES,
  POLLUTION_KEYS,
  sanitizeBalance,
  sanitizePlainText,
  validateCatalogCosmeticPrice,
  validateIdempotencyKey,
  type LeaderboardEntry,
  type NotificationPayload,
  type PlatformAdapter,
  type PlayerIdentity,
  type ScoreSubmissionMeta,
  type WalletResult
} from './adapter';

export const LOCAL_PLATFORM_STORAGE_KEY = 'family_stick_rpg_platform_v1';
export const MAX_LOCAL_LEADERBOARD = 20;

interface PersistedLocalWallet {
  balance: number;
  ledger: ShaniCoinLedger;
  processedSpendKeys: Record<string, string>; // idempotencyKey -> cosmeticId
  ownedCosmetics: string[];
  leaderboard: LeaderboardEntry[];
}

export interface LocalMockAdapterOptions {
  storage?: StorageLike;
  /** Default 0 SC — pairs with the claimable +25 SC/day daily bonus. */
  initialBalance?: number;
  playerName?: string;
  now?: () => Date;
  catalogPrices?: ReadonlyMap<string, number>;
}

function getDefaultStorage(): StorageLike {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      const candidate = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
      if (candidate && typeof candidate.getItem === 'function') {
        return candidate;
      }
    } catch {
      // Fallback to in-memory storage if localStorage throws (e.g. sandboxed iframe)
    }
  }
  return createMemoryStorage();
}

function clampFiniteInt(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

export class LocalMockAdapter implements PlatformAdapter {
  public readonly mode = 'local' as const;
  private readonly storage: StorageLike;
  private readonly now: () => Date;
  private readonly initialBalance: number;
  private readonly catalogPrices: ReadonlyMap<string, number>;
  private readonly identity: PlayerIdentity;
  private readonly balanceListeners = new Set<(balance: number) => void>();
  private readonly audioListeners = new Set<(muted: boolean) => void>();
  private wallet: PersistedLocalWallet;

  constructor(options: LocalMockAdapterOptions = {}) {
    this.storage = options.storage ?? getDefaultStorage();
    this.now = options.now ?? (() => new Date());
    this.initialBalance = sanitizeBalance(options.initialBalance ?? 0, 0);
    this.catalogPrices = options.catalogPrices ?? DEFAULT_CATALOG_PRICES;
    const displayName = sanitizePlainText(options.playerName ?? 'Treehouse Player', 40) || 'Treehouse Player';
    this.identity = {
      id: 'local_player',
      username: 'local_player',
      displayName,
      isShenanigans: false
    };
    this.wallet = this.loadWallet();
  }

  private defaultWallet(): PersistedLocalWallet {
    return {
      balance: this.initialBalance,
      ledger: createInitialCoinLedger(),
      processedSpendKeys: {},
      ownedCosmetics: [],
      leaderboard: []
    };
  }

  private loadWallet(): PersistedLocalWallet {
    try {
      const raw = this.storage.getItem(LOCAL_PLATFORM_STORAGE_KEY);
      if (!raw) return this.defaultWallet();
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return this.defaultWallet();
      }
      const p = parsed as Partial<PersistedLocalWallet>;
      const rawLedger = p.ledger;
      const baseLedger = createInitialCoinLedger();
      const sanitizeDateCountRecord = (rawRec: unknown, max: number): Record<string, number> => {
        const out: Record<string, number> = {};
        if (!rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) return out;
        for (const [k, v] of Object.entries(rawRec as Record<string, unknown>)) {
          if (POLLUTION_KEYS.has(k) || !isValidUtcDate(k)) continue;
          if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
            out[k] = Math.min(max, Math.floor(v));
          }
        }
        return out;
      };

      const isValidSubmittedAt = (val: unknown): string => {
        if (typeof val !== 'string') return '';
        const trimmed = val.slice(0, 40);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(trimmed)) return '';
        return isValidUtcDate(trimmed.slice(0, 10)) && !Number.isNaN(Date.parse(trimmed)) ? trimmed : '';
      };

      const ledger: ShaniCoinLedger =
        rawLedger && typeof rawLedger === 'object' && !Array.isArray(rawLedger)
          ? (() => {
              const allValidBonusDates = Array.isArray(rawLedger.dailyBonusDates)
                ? Array.from(new Set(rawLedger.dailyBonusDates.filter(isValidUtcDate))).sort()
                : [];
              const dailyBonusDates = allValidBonusDates.slice(-500);
              const dailyBountyCounts = sanitizeDateCountRecord(rawLedger.dailyBountyCounts, 100);
              const dailyBountyCoins = sanitizeDateCountRecord(rawLedger.dailyBountyCoins, 1000);
              const dedupedProcessed = Array.isArray(rawLedger.processedEventIds)
                ? Array.from(
                    new Set(
                      rawLedger.processedEventIds.filter(
                        (x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 128
                      )
                    )
                  )
                : [];
              let lastSeenUtcDate = isValidUtcDate(rawLedger.lastSeenUtcDate)
                ? rawLedger.lastSeenUtcDate
                : '';
              for (const d of [
                ...allValidBonusDates,
                ...Object.keys(dailyBountyCounts),
                ...Object.keys(dailyBountyCoins)
              ]) {
                if (isValidUtcDate(d) && d > lastSeenUtcDate) lastSeenUtcDate = d;
              }
              for (const id of dedupedProcessed) {
                const d = extractDailyEventDate(id);
                if (d !== null && isValidUtcDate(d) && d > lastSeenUtcDate) lastSeenUtcDate = d;
              }
              const validProcessed = dedupedProcessed.filter((id) => {
                if (!id.startsWith('daily_')) return true;
                const d = extractDailyEventDate(id);
                return d !== null && isValidUtcDate(d);
              });
              const prunedProcessed = pruneLedgerEventIds(validProcessed, lastSeenUtcDate);
              const permanentIds: string[] = [];
              const dailyIds: string[] = [];
              for (const id of prunedProcessed) {
                if (id.startsWith('daily_')) {
                  dailyIds.push(id);
                } else {
                  permanentIds.push(id);
                }
              }
              const currentOrFutureDaily: string[] = [];
              const expiredDaily: string[] = [];
              for (const id of dailyIds) {
                const d = extractDailyEventDate(id);
                if (d === null || !isValidUtcDate(d)) continue;
                if (lastSeenUtcDate && d >= lastSeenUtcDate) {
                  currentOrFutureDaily.push(id);
                } else {
                  expiredDaily.push(id);
                }
              }
              let keptDaily: string[];
              if (permanentIds.length >= 2500) {
                keptDaily = currentOrFutureDaily.slice(-500);
              } else {
                const dailyCap = 2500 - permanentIds.length;
                if (currentOrFutureDaily.length >= dailyCap) {
                  keptDaily = currentOrFutureDaily.slice(-dailyCap);
                } else {
                  const remaining = dailyCap - currentOrFutureDaily.length;
                  keptDaily = [...expiredDaily.slice(-remaining), ...currentOrFutureDaily];
                }
              }
              return {
                processedEventIds: [...permanentIds, ...keptDaily],
                dailyBonusDates,
                dailyBountyCounts,
                dailyBountyCoins,
                lastSeenUtcDate,
                totalEarned: sanitizeBalance(rawLedger.totalEarned, 0)
              };
            })()
          : baseLedger;

      const processedSpendKeys: Record<string, string> = {};
      if (p.processedSpendKeys && typeof p.processedSpendKeys === 'object' && !Array.isArray(p.processedSpendKeys)) {
        for (const [k, v] of Object.entries(p.processedSpendKeys)) {
          if (POLLUTION_KEYS.has(k)) continue;
          if (validateIdempotencyKey(k) === k && isValidCosmeticId(v)) {
            processedSpendKeys[k] = v;
          }
        }
      }

      const ownedCosmetics = Array.isArray(p.ownedCosmetics)
        ? Array.from(new Set(p.ownedCosmetics.filter(isValidCosmeticId)))
        : [];

      const leaderboard = Array.isArray(p.leaderboard)
        ? p.leaderboard
            .filter(
              (entry): entry is LeaderboardEntry =>
                typeof entry === 'object' &&
                entry !== null &&
                typeof entry.score === 'number' &&
                Number.isFinite(entry.score)
            )
            .slice(0, MAX_LOCAL_LEADERBOARD)
            .map((entry, idx) => ({
              rank: idx + 1,
              username: sanitizePlainText(entry.username, 32) || 'Player',
              score: Math.max(0, Math.round(entry.score)),
              character: sanitizePlainText(entry.character, 16) || 'asher',
              act: clampFiniteInt(entry.act, 1, 1, 5),
              daysUsed: clampFiniteInt(entry.daysUsed, 1, 1, 365),
              ngPlus: clampFiniteInt(entry.ngPlus, 0, 0, 999),
              submittedAtUtc: isValidSubmittedAt(entry.submittedAtUtc)
            }))
        : [];

      return {
        balance: sanitizeBalance(p.balance, this.initialBalance),
        ledger,
        processedSpendKeys,
        ownedCosmetics,
        leaderboard
      };
    } catch {
      return this.defaultWallet();
    }
  }

  private saveWallet(): void {
    try {
      this.storage.setItem(LOCAL_PLATFORM_STORAGE_KEY, JSON.stringify(this.wallet));
    } catch {
      // Ignore quota/storage errors in standalone mock
    }
  }

  private notifyBalanceListeners(): void {
    for (const cb of this.balanceListeners) {
      cb(this.wallet.balance);
    }
  }

  public async init(): Promise<PlayerIdentity> {
    this.wallet = this.loadWallet();
    return { ...this.identity };
  }

  public async getBalance(): Promise<number> {
    return this.wallet.balance;
  }

  public async earnCoins(event: ShaniCoinEvent): Promise<WalletResult> {
    const validation = validateShaniCoinEvent(event);
    if (!validation.valid || !validation.snapshot) {
      return {
        success: false,
        balance: this.wallet.balance,
        error: validation.error ?? 'Coin event rejected'
      };
    }
    const snap = validation.snapshot;
    const utcDate = formatUtcDate(this.now());
    const res = applyShaniCoinEvent(this.wallet.ledger, snap, utcDate);
    if (!res.applied) {
      return {
        success: false,
        balance: this.wallet.balance,
        error: res.reason ?? 'Coin event rejected'
      };
    }
    this.wallet = {
      ...this.wallet,
      balance: sanitizeBalance(this.wallet.balance + snap.amount),
      ledger: res.ledger
    };
    this.saveWallet();
    this.notifyBalanceListeners();
    return {
      success: true,
      balance: this.wallet.balance
    };
  }

  public async claimDailyBonus(utcDate?: string): Promise<WalletResult> {
    const dateStr = utcDate ?? formatUtcDate(this.now());
    if (!isValidUtcDate(dateStr)) {
      return {
        success: false,
        balance: this.wallet.balance,
        error: `Invalid UTC date: ${safeDescribeValue(dateStr)}`
      };
    }
    const event = getDailyBonusCoinEvent(dateStr);
    const res = applyShaniCoinEvent(this.wallet.ledger, event, dateStr);
    if (!res.applied) {
      return {
        success: false,
        balance: this.wallet.balance,
        error: res.reason ?? 'Daily bonus already claimed'
      };
    }
    this.wallet = {
      ...this.wallet,
      balance: sanitizeBalance(this.wallet.balance + event.amount),
      ledger: res.ledger
    };
    this.saveWallet();
    this.notifyBalanceListeners();
    return {
      success: true,
      balance: this.wallet.balance
    };
  }

  public async spendCoins(item: CosmeticItem, idempotencyKey: string): Promise<WalletResult> {
    // Hard cosmetics-only check via frozen descriptor snapshot BEFORE any deduction!
    const sanitized = sanitizeCosmeticItem(item);
    if (!sanitized.valid || !sanitized.item) {
      return {
        success: false,
        balance: this.wallet.balance,
        error: `Non-cosmetic purchase blocked: ${sanitized.errors.join('; ')}`
      };
    }
    const snap = sanitized.item;
    const priceError = validateCatalogCosmeticPrice(snap, this.catalogPrices);
    if (priceError) {
      return {
        success: false,
        balance: this.wallet.balance,
        itemId: snap.id,
        error: priceError
      };
    }

    const safeKey = validateIdempotencyKey(idempotencyKey);
    if (!safeKey) {
      return {
        success: false,
        balance: this.wallet.balance,
        itemId: snap.id,
        error: 'Valid idempotencyKey is required'
      };
    }

    // Idempotent replay vs conflict check
    if (Object.prototype.hasOwnProperty.call(this.wallet.processedSpendKeys, safeKey)) {
      const existingItemId = this.wallet.processedSpendKeys[safeKey];
      if (existingItemId === snap.id) {
        return {
          success: true,
          balance: this.wallet.balance,
          itemId: snap.id
        };
      }
      return {
        success: false,
        balance: this.wallet.balance,
        itemId: snap.id,
        error: 'Idempotency key already used for a different item'
      };
    }

    if (this.wallet.ownedCosmetics.includes(snap.id)) {
      this.wallet = {
        ...this.wallet,
        processedSpendKeys: {
          ...this.wallet.processedSpendKeys,
          [safeKey]: snap.id
        }
      };
      this.saveWallet();
      return {
        success: true,
        balance: this.wallet.balance,
        itemId: snap.id
      };
    }

    if (this.wallet.balance < snap.price) {
      return {
        success: false,
        balance: this.wallet.balance,
        itemId: snap.id,
        error: `Need ${snap.price} Shani Coins (have ${this.wallet.balance})`
      };
    }

    this.wallet = {
      ...this.wallet,
      balance: sanitizeBalance(this.wallet.balance - snap.price),
      ownedCosmetics: [...this.wallet.ownedCosmetics, snap.id],
      processedSpendKeys: {
        ...this.wallet.processedSpendKeys,
        [safeKey]: snap.id
      }
    };
    this.saveWallet();
    this.notifyBalanceListeners();

    return {
      success: true,
      balance: this.wallet.balance,
      itemId: snap.id
    };
  }

  public async getOwnedCosmetics(): Promise<string[]> {
    return this.wallet.ownedCosmetics.slice();
  }

  public async submitScore(score: number, meta: ScoreSubmissionMeta): Promise<void> {
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) return;
    const safeMeta: Partial<ScoreSubmissionMeta> =
      meta && typeof meta === 'object' ? meta : {};
    const entry: LeaderboardEntry = {
      rank: 1,
      username: sanitizePlainText(this.identity.displayName, 32) || 'Player',
      score: Math.round(score),
      character: sanitizePlainText(safeMeta.character, 16) || 'asher',
      act: clampFiniteInt(safeMeta.act, 1, 1, 5),
      daysUsed: clampFiniteInt(safeMeta.daysUsed, 1, 1, 365),
      ngPlus: clampFiniteInt(safeMeta.ngPlus, 0, 0, 999),
      submittedAtUtc: this.now().toISOString()
    };
    const merged = [...this.wallet.leaderboard, entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_LOCAL_LEADERBOARD)
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    this.wallet = { ...this.wallet, leaderboard: merged };
    this.saveWallet();
  }

  public getLeaderboard(): LeaderboardEntry[] {
    return this.wallet.leaderboard.map((e) => ({ ...e }));
  }

  public async notify(_payload: NotificationPayload): Promise<boolean> {
    // Standalone mock has no external notification delivery
    return false;
  }

  public setSubPath(_subPath: string): void {
    // No parent shell in standalone mode
  }

  public setShellOverlayState(_state: 'menu' | 'playing'): void {
    // No parent shell in standalone mode
  }

  public onAudioToggle(cb: (muted: boolean) => void): () => void {
    this.audioListeners.add(cb);
    return () => {
      this.audioListeners.delete(cb);
    };
  }

  public onBalanceChange(cb: (balance: number) => void): () => void {
    this.balanceListeners.add(cb);
    return () => {
      this.balanceListeners.delete(cb);
    };
  }

  public getRecentPostMessages(): DebugPostMessageRecord[] {
    return [];
  }

  public destroy(): void {
    this.balanceListeners.clear();
    this.audioListeners.clear();
  }
}
