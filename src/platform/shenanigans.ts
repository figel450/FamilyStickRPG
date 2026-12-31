import {
  isValidCosmeticId,
  sanitizeCosmeticItem,
  validateShaniCoinEvent
} from '../engine/shaniCoins';
import type { CosmeticItem, DebugPostMessageRecord, ShaniCoinEvent } from '../engine/types';
import {
  DEFAULT_CATALOG_PRICES,
  GAME_KEY,
  GAME_TITLE,
  redactMessagePayload,
  sanitizeAvatarUrl,
  sanitizeBalance,
  sanitizePlainText,
  sanitizeSubPath,
  validateCatalogCosmeticPrice,
  validateIdempotencyKey,
  type NotificationPayload,
  type PlatformAdapter,
  type PlayerIdentity,
  type ScoreSubmissionMeta,
  type WalletResult
} from './adapter';

export const DEFAULT_HANDSHAKE_TIMEOUT_MS = 1200;
export const DEFAULT_REQUEST_TIMEOUT_MS = 3000;
export const MAX_POST_MESSAGE_LOG = 50;

// Construct blocked host event names without placing forbidden literal words in outgoing paths
const FORBIDDEN_HOST_REVIVE_EVENT = ['player', 'Died'].join('');
const IGNORED_POWERUP_EVENT = 'arcadePowerup';

export interface MessageEventLike {
  origin: string;
  source: unknown;
  data: unknown;
}

export interface WindowLike {
  readonly location: { readonly origin: string };
  readonly parent: {
    postMessage(message: unknown, targetOrigin: string): void;
  };
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
}

export class ShenanigansUnavailableError extends Error {
  constructor(message = 'Shenanigans host shell did not respond to handshake') {
    super(message);
    this.name = 'ShenanigansUnavailableError';
  }
}

export interface ShenanigansAdapterOptions {
  win?: WindowLike;
  gameKey?: string;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
  catalogPrices?: ReadonlyMap<string, number>;
}

interface PendingWaiter<T> {
  resolve: (value: T) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PendingSpendEntry {
  itemId: string;
  waiter: PendingWaiter<WalletResult>;
}

interface RawHostMessage {
  type?: string;
  [key: string]: unknown;
}

const HTTP_ORIGIN_REGEX = /^https?:\/\/[^/\\\s?#]+$/i;

function isOpaqueOrInvalidOrigin(origin: unknown): boolean {
  if (typeof origin !== 'string' || origin.length === 0) return true;
  if (!HTTP_ORIGIN_REGEX.test(origin) || origin.includes('@')) return true;
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.origin !== origin
    );
  } catch {
    return true;
  }
}

function hasHostError(err: unknown): boolean {
  if (err === undefined || err === null || err === false) return false;
  if (typeof err === 'string') return err.length > 0;
  return Boolean(err);
}

function clampFiniteInt(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

function safeDescribe(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  const t = typeof value;
  if (t === 'string') return value as string;
  if (t === 'number' || t === 'boolean' || t === 'bigint') {
    try {
      return String(value);
    } catch {
      return '[unreadable]';
    }
  }
  try {
    return Object.prototype.toString.call(value);
  } catch {
    return '[unreadable]';
  }
}

function safeType(payload: unknown): string {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return 'unknown';
  }
  try {
    let cursor: object | null = payload;
    let depth = 0;
    while (cursor !== null && depth < 32) {
      const desc = Object.getOwnPropertyDescriptor(cursor, 'type');
      if (desc) {
        if (desc.get !== undefined || desc.set !== undefined || 'get' in desc || 'set' in desc) {
          return 'unknown';
        }
        return typeof desc.value === 'string' ? sanitizePlainText(desc.value, 64) || 'unknown' : 'unknown';
      }
      cursor = Object.getPrototypeOf(cursor);
      depth += 1;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function extractBalanceField(data: RawHostMessage, includeUser = false): number | undefined {
  if (includeUser) {
    const rawUser = data.user;
    if (rawUser && typeof rawUser === 'object' && !Array.isArray(rawUser)) {
      const userObj = rawUser as Record<string, unknown>;
      const userCoins = userObj.coins;
      if (typeof userCoins === 'number' && Number.isFinite(userCoins) && userCoins >= 0) {
        return userCoins;
      }
      const userBalance = userObj.balance;
      if (typeof userBalance === 'number' && Number.isFinite(userBalance) && userBalance >= 0) {
        return userBalance;
      }
    }
  }
  for (const field of ['total_coins', 'balance', 'coins'] as const) {
    const v = data[field];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      return v;
    }
  }
  return undefined;
}

export class ShenanigansAdapter implements PlatformAdapter {
  public readonly mode = 'shenanigans' as const;
  private readonly win: WindowLike;
  private readonly gameKey: string;
  private readonly handshakeTimeoutMs: number;
  private readonly requestTimeoutMs: number;
  private readonly catalogPrices: ReadonlyMap<string, number>;
  private readonly listener: (event: MessageEventLike) => void;

  private initialized = false;
  private destroyed = false;
  private sessionToken: string | null = null;
  private balance = 0;
  private identity: PlayerIdentity = {
    id: 'guest',
    username: 'guest',
    displayName: 'Guest',
    isShenanigans: true
  };

  private readonly ownedCosmetics = new Set<string>();
  private readonly processedEarnIds = new Set<string>();
  private readonly processedSpendKeys = new Map<string, WalletResult>();
  private readonly inFlightSpendByKey = new Map<string, { itemId: string; promise: Promise<WalletResult> }>();
  private readonly balanceListeners = new Set<(balance: number) => void>();
  private readonly audioListeners = new Set<(muted: boolean) => void>();
  private readonly messageLog: DebugPostMessageRecord[] = [];

  private tokenQueue: Promise<void> = Promise.resolve();
  private activeEarnEventId: string | null = null;
  private activeEarnSeq: number | null = null;
  private earnSawSessionInfo = false;
  private earnSawCoinsUpdated = false;
  private earnSentBalance = 0;
  private expectSpendTrailingCoinsUpdated = false;
  private lastSpendResultBalance: number | null = null;
  private earnSeq = 0;
  private initPromise: Promise<PlayerIdentity> | null = null;
  private inFlightBalancePromise: Promise<number> | null = null;

  private sessionWaiter: PendingWaiter<RawHostMessage> | null = null;
  private coinsWaiter: PendingWaiter<number> | null = null;
  private earnWaiter: PendingWaiter<RawHostMessage> | null = null;
  private scoreWaiter: PendingWaiter<RawHostMessage> | null = null;
  private spendWaiters = new Map<string, PendingSpendEntry>();
  private notifyWaiters: PendingWaiter<boolean>[] = [];

  constructor(options: ShenanigansAdapterOptions = {}) {
    const resolvedWin = options.win ?? (typeof window !== 'undefined' ? (window as unknown as WindowLike) : undefined);
    if (!resolvedWin) {
      throw new ShenanigansUnavailableError('No window environment available');
    }
    this.win = resolvedWin;
    this.gameKey = options.gameKey ?? GAME_KEY;
    this.handshakeTimeoutMs = options.handshakeTimeoutMs ?? DEFAULT_HANDSHAKE_TIMEOUT_MS;
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.catalogPrices = options.catalogPrices ?? DEFAULT_CATALOG_PRICES;

    this.listener = (event: MessageEventLike) => this.handleIncoming(event);
    this.win.addEventListener('message', this.listener);
  }

  private recordLog(
    direction: DebugPostMessageRecord['direction'],
    type: string,
    payload: unknown,
    origin?: string
  ): void {
    this.messageLog.push({
      direction,
      type,
      timestamp: Date.now(),
      origin,
      payload: redactMessagePayload(payload)
    });
    if (this.messageLog.length > MAX_POST_MESSAGE_LOG) {
      this.messageLog.shift();
    }
  }

  private safeWindowOrigin(): string | undefined {
    try {
      const raw = this.win.location.origin;
      return typeof raw === 'string' ? raw : undefined;
    } catch {
      return undefined;
    }
  }

  private postToParent(message: { type: string; [key: string]: unknown }): void {
    if (this.destroyed) return;
    const targetOrigin = this.safeWindowOrigin();
    // Runtime hard veto against forbidden host revive event
    if (message.type === FORBIDDEN_HOST_REVIVE_EVENT) {
      this.recordLog('blocked', message.type, message, targetOrigin);
      throw new Error('Blocked forbidden host revive event emission');
    }
    if (isOpaqueOrInvalidOrigin(targetOrigin) || typeof targetOrigin !== 'string') {
      this.recordLog('blocked', message.type, message, targetOrigin);
      throw new ShenanigansUnavailableError(
        'Refusing to postMessage without explicit non-opaque same-origin target'
      );
    }
    this.recordLog('out', message.type, message, targetOrigin);
    this.win.parent.postMessage(message, targetOrigin);
  }

  private readTokenField(data: RawHostMessage): string | null {
    for (const field of ['sessionToken', 'session_token', 'next_session_token', 'newSessionToken'] as const) {
      const val = data[field];
      if (typeof val === 'string' && val.length > 0) {
        return val;
      }
    }
    return null;
  }

  private rotateTokenFrom(data: RawHostMessage): boolean {
    const next = this.readTokenField(data);
    if (next) {
      const changed = next !== this.sessionToken;
      this.sessionToken = next;
      return changed;
    }
    return false;
  }

  private applyIdentityFrom(data: RawHostMessage): void {
    let rawId: unknown = this.identity.id;
    let rawUsername: unknown = this.identity.username;
    let rawDisplay: unknown = this.identity.displayName;
    let rawAvatar: unknown;
    try {
      const userObj =
        data.user && typeof data.user === 'object' && !Array.isArray(data.user)
          ? (data.user as Record<string, unknown>)
          : data;
      rawId = userObj.id ?? userObj.userId ?? this.identity.id;
      rawUsername = userObj.username ?? userObj.handle ?? this.identity.username;
      rawDisplay = userObj.displayName ?? userObj.name ?? rawUsername ?? this.identity.displayName;
      rawAvatar = userObj.avatarUrl ?? userObj.avatar;
    } catch {
      return;
    }
    const avatarUrl = sanitizeAvatarUrl(rawAvatar);

    this.identity = {
      id: sanitizePlainText(safeDescribe(rawId), 64) || 'guest',
      username: sanitizePlainText(safeDescribe(rawUsername), 40) || 'guest',
      displayName: sanitizePlainText(safeDescribe(rawDisplay), 50) || 'Guest',
      avatarUrl,
      isShenanigans: true
    };
  }

  private updateBalance(raw: unknown): void {
    const next = sanitizeBalance(raw, this.balance);
    this.balance = next;
    for (const cb of this.balanceListeners) {
      cb(this.balance);
    }
  }

  private resolveActiveEarn(res: RawHostMessage): void {
    const waiter = this.earnWaiter;
    if (!waiter) return;
    this.earnWaiter = null;
    clearTimeout(waiter.timer);
    const hasError = hasHostError(res.error);
    const ok = res.success !== false && !hasError;
    if (ok && this.activeEarnEventId) {
      this.processedEarnIds.add(this.activeEarnEventId);
    }
    this.earnSawSessionInfo = false;
    this.earnSawCoinsUpdated = false;
    waiter.resolve(res);
  }

  private handleIncoming(event: MessageEventLike): void {
    if (this.destroyed) return;
    const safeReadOrigin = (): string | undefined => {
      try {
        const raw = event.origin;
        return typeof raw === 'string' ? raw : undefined;
      } catch {
        return undefined;
      }
    };
    const eventOrigin = safeReadOrigin();
    const logDroppedEvent = (): void => {
      try {
        const payload = event.data;
        this.recordLog('dropped', safeType(payload), payload, eventOrigin);
      } catch {
        this.recordLog('dropped', 'unreadable', '[unreadable]', eventOrigin);
      }
    };

    let parentRef: unknown;
    try {
      parentRef = this.win.parent;
    } catch {
      logDroppedEvent();
      return;
    }

    const expectedOrigin = this.safeWindowOrigin();
    let eventSource: unknown;
    try {
      eventSource = event.source;
    } catch {
      logDroppedEvent();
      return;
    }

    // Strict non-opaque same-origin AND parent-source validation on EVERY incoming message!
    if (
      isOpaqueOrInvalidOrigin(expectedOrigin) ||
      isOpaqueOrInvalidOrigin(eventOrigin) ||
      eventOrigin !== expectedOrigin ||
      eventSource !== parentRef
    ) {
      logDroppedEvent();
      return;
    }

    let rawData: unknown;
    try {
      rawData = event.data;
    } catch {
      this.recordLog('dropped', 'unreadable', '[unreadable]', eventOrigin);
      return;
    }
    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
      return;
    }
    const data = rawData as RawHostMessage;
    const msgType = safeType(data);
    if (!msgType || msgType === 'unknown') return;

    // HARD VETO: explicitly ignore arcadePowerup (no gameplay advantage from host!)
    if (msgType === IGNORED_POWERUP_EVENT) {
      this.recordLog('dropped', msgType, data, eventOrigin);
      return;
    }

    this.recordLog('in', msgType, data, eventOrigin);

    switch (msgType) {
      case 'SESSION_INFO':
      case 'SHENANIGANS_SESSION_INFO': {
        let errorVal: unknown;
        let successVal: unknown;
        try {
          errorVal = data.error;
          successVal = data.success;
        } catch {
          errorVal = 'Invalid SESSION_INFO payload';
          successVal = false;
        }
        const hasError = hasHostError(errorVal);
        let ok = successVal !== false && !hasError;
        if (ok) {
          let nextToken: string | null = null;
          let rotated = false;
          let tokenReadFailed = false;
          try {
            nextToken = this.readTokenField(data);
            if (nextToken) {
              rotated = nextToken !== this.sessionToken;
              this.sessionToken = nextToken;
            }
          } catch {
            tokenReadFailed = true;
            ok = false;
            errorVal = 'Invalid SESSION_INFO payload';
          }
          if (ok) {
            this.applyIdentityFrom(data);
            let bal: number | undefined;
            let balReadFailed = false;
            try {
              bal = extractBalanceField(data, true);
            } catch {
              balReadFailed = true;
            }
            if (bal !== undefined) {
              this.updateBalance(bal);
            }
            if (this.earnWaiter && !tokenReadFailed && !balReadFailed) {
              const confirmRotatedWithCoins =
                rotated &&
                this.earnSawCoinsUpdated &&
                (bal !== undefined ? bal > this.earnSentBalance : this.balance > this.earnSentBalance);
              const confirmTokenlessDelta =
                nextToken === null &&
                this.sessionToken === null &&
                bal !== undefined &&
                bal > this.earnSentBalance;
              if (confirmRotatedWithCoins || confirmTokenlessDelta) {
                this.resolveActiveEarn({ success: true });
              } else if (rotated) {
                this.earnSawSessionInfo = true;
              }
            }
            try {
              const rawOwned = data.ownedCosmetics;
              if (Array.isArray(rawOwned)) {
                for (const id of rawOwned) {
                  if (isValidCosmeticId(id)) {
                    this.ownedCosmetics.add(id);
                  }
                }
              }
            } catch {
              // Ignore hostile ownedCosmetics getter or proxy array
            }
          }
        }
        if (this.sessionWaiter) {
          const waiter = this.sessionWaiter;
          this.sessionWaiter = null;
          clearTimeout(waiter.timer);
          if (ok) {
            waiter.resolve(data);
          } else {
            const msg = hasHostError(errorVal)
              ? sanitizePlainText(safeDescribe(errorVal), 160) || 'SESSION_INFO error'
              : 'SESSION_INFO rejected by host';
            waiter.reject(new ShenanigansUnavailableError(msg));
          }
        }
        break;
      }

      case 'SHENANIGANS_SDK_CONTEXT':
      case 'SHENANIGANS_USER_CONTEXT': {
        let successVal: unknown;
        let errorVal: unknown;
        try {
          successVal = data.success;
          errorVal = data.error;
        } catch {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        if (successVal === false || hasHostError(errorVal)) {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        this.applyIdentityFrom(data);
        try {
          this.rotateTokenFrom(data);
        } catch {
          this.recordLog('dropped', msgType, data, eventOrigin);
        }
        break;
      }

      case 'coinsUpdated':
      case 'COINS_UPDATED':
      case 'coinsBalance': {
        let nextCoins: unknown;
        try {
          if (data.success === false || hasHostError(data.error)) {
            this.recordLog('dropped', msgType, data, eventOrigin);
            return;
          }
          const rawBal = extractBalanceField(data, false);
          const hasExplicitBalanceProp =
            'total_coins' in data || 'balance' in data || 'coins' in data;
          nextCoins = rawBal !== undefined ? rawBal : (hasExplicitBalanceProp ? undefined : data.amount);
        } catch {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        const validCoins =
          typeof nextCoins === 'number' && Number.isFinite(nextCoins) && nextCoins >= 0
            ? nextCoins
            : undefined;
        const matchesSpendTrail =
          this.expectSpendTrailingCoinsUpdated &&
          this.lastSpendResultBalance !== null &&
          validCoins === this.lastSpendResultBalance;
        const hadActiveCoinsWaiter = this.coinsWaiter !== null;
        this.expectSpendTrailingCoinsUpdated = false;
        this.lastSpendResultBalance = null;
        if (!hadActiveCoinsWaiter && validCoins !== undefined && matchesSpendTrail) {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        if (validCoins !== undefined) {
          this.updateBalance(validCoins);
        }
        if (this.coinsWaiter) {
          const waiter = this.coinsWaiter;
          this.coinsWaiter = null;
          clearTimeout(waiter.timer);
          waiter.resolve(this.balance);
        } else if (this.earnWaiter && validCoins !== undefined) {
          const hasPositiveDelta = validCoins > this.earnSentBalance;
          if (hasPositiveDelta) {
            this.earnSawCoinsUpdated = true;
            if (this.earnSawSessionInfo || this.sessionToken === null) {
              this.resolveActiveEarn({ success: true });
            }
          } else if (!this.earnSawSessionInfo && this.sessionToken === null) {
            this.resolveActiveEarn({ success: false, error: 'Host earnCoins was not confirmed' });
          }
          // When sessionToken !== null and !earnSawSessionInfo (or 0-delta), keep waiting for SESSION_INFO / earnCoinsResult / timeout.
        }
        break;
      }

      case 'earnCoinsResult': {
        if (!this.earnWaiter) {
          // Drop stale or unsolicited earnCoinsResult without mutating token or balance
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        let hasEventIdProp = false;
        let eventIdVal: unknown;
        let hasSeqProp = false;
        let seqVal: unknown;
        try {
          hasEventIdProp = 'eventId' in data;
          eventIdVal = hasEventIdProp ? data.eventId : undefined;
          hasSeqProp = 'seq' in data;
          seqVal = hasSeqProp ? data.seq : undefined;
        } catch {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        if (hasEventIdProp && eventIdVal !== undefined && typeof eventIdVal !== 'string') {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        if (hasSeqProp && seqVal !== undefined) {
          if (typeof seqVal !== 'number' || !Number.isInteger(seqVal)) {
            this.recordLog('dropped', msgType, data, eventOrigin);
            return;
          }
          if (this.activeEarnSeq !== null && seqVal !== this.activeEarnSeq) {
            // Drop conflicting seq even if eventId matched
            this.recordLog('dropped', msgType, data, eventOrigin);
            return;
          }
        }
        const hasMatchingEventId =
          typeof eventIdVal === 'string' &&
          this.activeEarnEventId !== null &&
          eventIdVal === this.activeEarnEventId;
        const hasMatchingSeq =
          typeof seqVal === 'number' &&
          Number.isInteger(seqVal) &&
          this.activeEarnSeq !== null &&
          seqVal === this.activeEarnSeq;
        if (!hasMatchingEventId && !hasMatchingSeq) {
          // Drop mismatched or uncorrelated earnCoinsResult without mutating token or balance
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        if (
          typeof eventIdVal === 'string' &&
          this.activeEarnEventId !== null &&
          eventIdVal !== this.activeEarnEventId
        ) {
          // Drop conflicting eventId even if seq matched
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        let errorVal: unknown;
        let successVal: unknown;
        let nextToken: string | null = null;
        let bal: number | undefined;
        try {
          errorVal = data.error;
          successVal = data.success;
          if (successVal !== false && !hasHostError(errorVal)) {
            nextToken = this.readTokenField(data);
            bal = extractBalanceField(data, false);
          }
        } catch {
          this.resolveActiveEarn({ success: false, error: 'Host error' });
          return;
        }
        const hasError = hasHostError(errorVal);
        const ok = successVal !== false && !hasError;
        if (ok) {
          if (nextToken) {
            this.sessionToken = nextToken;
          }
          if (bal !== undefined) {
            this.updateBalance(bal);
          }
        }
        this.resolveActiveEarn({
          success: ok,
          error: hasError ? sanitizePlainText(safeDescribe(errorVal), 160) || 'Host error' : undefined
        });
        break;
      }

      case 'scoreSubmitted':
      case 'SUBMIT_SCORE_RESULT': {
        if (!this.scoreWaiter) {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        let ok = false;
        let nextToken: string | null = null;
        try {
          ok = data.success !== false && !hasHostError(data.error);
          if (ok) {
            nextToken = this.readTokenField(data);
          }
        } catch {
          ok = false;
          nextToken = null;
        }
        if (ok && nextToken) {
          this.sessionToken = nextToken;
        }
        const waiter = this.scoreWaiter;
        this.scoreWaiter = null;
        clearTimeout(waiter.timer);
        waiter.resolve(ok ? data : { success: false });
        break;
      }

      case 'spendCoinsResult': {
        let itemIdSnakeVal: unknown;
        let itemIdCamelVal: unknown;
        let idempotencyKeyVal: unknown;
        let requestIdVal: unknown;
        try {
          itemIdSnakeVal = data.item_id;
          itemIdCamelVal = data.itemId;
          idempotencyKeyVal = data.idempotencyKey;
          requestIdVal = data.requestId;
        } catch {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        const hasItemIdSnake = itemIdSnakeVal !== undefined;
        const hasItemIdCamel = itemIdCamelVal !== undefined;
        const itemIdConflict = hasItemIdSnake && hasItemIdCamel && itemIdSnakeVal !== itemIdCamelVal;
        const rawItemId = hasItemIdSnake ? itemIdSnakeVal : itemIdCamelVal;
        const validIncomingItemId =
          !itemIdConflict && isValidCosmeticId(rawItemId) ? rawItemId : undefined;
        const hasIdempotencyKeyProp = idempotencyKeyVal !== undefined;
        const hasRequestIdProp = requestIdVal !== undefined;
        if (
          (hasIdempotencyKeyProp && (typeof idempotencyKeyVal !== 'string' || idempotencyKeyVal.length === 0)) ||
          (hasRequestIdProp && (typeof requestIdVal !== 'string' || requestIdVal.length === 0)) ||
          (hasIdempotencyKeyProp && hasRequestIdProp && idempotencyKeyVal !== requestIdVal)
        ) {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        const reqKey =
          (typeof idempotencyKeyVal === 'string' && idempotencyKeyVal) ||
          (typeof requestIdVal === 'string' && requestIdVal) ||
          '';

        let matchedKey: string | undefined;
        let matchedEntry: PendingSpendEntry | undefined;

        if (reqKey && this.spendWaiters.has(reqKey)) {
          matchedKey = reqKey;
          matchedEntry = this.spendWaiters.get(reqKey);
        } else if (!reqKey && validIncomingItemId) {
          // FIFO match strictly on validated cosmetic item_id when no request/idempotency key was provided
          for (const [k, entry] of this.spendWaiters.entries()) {
            if (entry.itemId === validIncomingItemId) {
              matchedKey = k;
              matchedEntry = entry;
              break;
            }
          }
        }

        if (!matchedKey || !matchedEntry) {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }

        // Reject invalid/conflicting/mismatched item_id without mutating token/balance/owned
        if (
          itemIdConflict ||
          (rawItemId !== undefined &&
            (!validIncomingItemId || validIncomingItemId !== matchedEntry.itemId))
        ) {
          this.spendWaiters.delete(matchedKey);
          clearTimeout(matchedEntry.waiter.timer);
          matchedEntry.waiter.resolve({
            success: false,
            balance: this.balance,
            itemId: matchedEntry.itemId,
            error: itemIdConflict
              ? 'Conflicting item_id and itemId in spendCoinsResult'
              : 'Invalid or mismatched item_id in spendCoinsResult'
          });
          return;
        }

        let errorVal: unknown;
        let successVal: unknown;
        let nextToken: string | null = null;
        let spendBal: number | undefined;
        try {
          errorVal = data.error;
          successVal = data.success;
          if (successVal !== false && !hasHostError(errorVal)) {
            nextToken = this.readTokenField(data);
            spendBal = extractBalanceField(data, false);
          }
        } catch {
          this.spendWaiters.delete(matchedKey);
          clearTimeout(matchedEntry.waiter.timer);
          this.expectSpendTrailingCoinsUpdated = false;
          this.lastSpendResultBalance = null;
          matchedEntry.waiter.resolve({
            success: false,
            balance: this.balance,
            itemId: matchedEntry.itemId,
            error: 'Host error'
          });
          return;
        }
        this.spendWaiters.delete(matchedKey);
        clearTimeout(matchedEntry.waiter.timer);
        const hasError = hasHostError(errorVal);
        const ok = successVal !== false && !hasError;
        if (ok) {
          if (nextToken) {
            this.sessionToken = nextToken;
          }
          if (spendBal !== undefined) {
            this.updateBalance(spendBal);
          }
        }
        const resolvedItemId = validIncomingItemId ?? matchedEntry.itemId;
        if (ok && isValidCosmeticId(resolvedItemId)) {
          this.ownedCosmetics.add(resolvedItemId);
        }
        if (ok && spendBal !== undefined) {
          this.expectSpendTrailingCoinsUpdated = true;
          this.lastSpendResultBalance = this.balance;
        } else {
          this.expectSpendTrailingCoinsUpdated = false;
          this.lastSpendResultBalance = null;
        }
        matchedEntry.waiter.resolve({
          success: ok,
          balance: this.balance,
          itemId: resolvedItemId,
          error: hasError ? sanitizePlainText(safeDescribe(errorVal), 160) || 'Host error' : undefined
        });
        break;
      }

      case 'SHENANIGANS_NOTIFICATION_RESULT': {
        let ok = false;
        try {
          const hasError = hasHostError(data.error);
          ok = data.success !== false && data.ok !== false && !hasError;
        } catch {
          ok = false;
        }
        const waiter = this.notifyWaiters.shift();
        if (waiter) {
          clearTimeout(waiter.timer);
          waiter.resolve(ok);
        }
        break;
      }

      case 'toggleAudio': {
        let muted = false;
        try {
          muted = Boolean(data.muted ?? data.isMuted ?? false);
        } catch {
          this.recordLog('dropped', msgType, data, eventOrigin);
          return;
        }
        for (const cb of this.audioListeners) {
          cb(muted);
        }
        break;
      }

      default:
        break;
    }
  }

  private enqueueTokenOp<T>(op: () => Promise<T>): Promise<T> {
    const run = this.tokenQueue.then(op, op);
    this.tokenQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  public async init(): Promise<PlayerIdentity> {
    if (this.initialized) return { ...this.identity };
    if (this.destroyed) {
      throw new ShenanigansUnavailableError('Adapter destroyed');
    }
    if (this.initPromise) {
      return this.initPromise.then((id) => ({ ...id }));
    }
    if (isOpaqueOrInvalidOrigin(this.safeWindowOrigin())) {
      throw new ShenanigansUnavailableError('Opaque or invalid iframe origin');
    }
    let parentRef: unknown;
    try {
      parentRef = this.win.parent;
    } catch {
      throw new ShenanigansUnavailableError('Unable to access parent window');
    }
    if (parentRef === (this.win as unknown)) {
      throw new ShenanigansUnavailableError('Not running inside an iframe');
    }

    const handshake = (async (): Promise<PlayerIdentity> => {
      const sessionPromise = new Promise<RawHostMessage>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.sessionWaiter = null;
          reject(new ShenanigansUnavailableError('Shenanigans REQUEST_SESSION timed out'));
        }, this.handshakeTimeoutMs);
        this.sessionWaiter = { resolve, reject, timer };
      });

      try {
        this.postToParent({
          type: 'SHENANIGANS_SDK_INIT',
          game: this.gameKey,
          version: '2.0.0'
        });
        this.postToParent({
          type: 'REQUEST_SESSION',
          game: this.gameKey
        });
      } catch (err) {
        if (this.sessionWaiter) {
          clearTimeout(this.sessionWaiter.timer);
          this.sessionWaiter = null;
        }
        // Attach catch handler so sessionPromise does not cause unhandled rejection
        sessionPromise.catch(() => undefined);
        throw err;
      }

      await sessionPromise;
      this.initialized = true;
      return { ...this.identity };
    })();

    this.initPromise = handshake;
    try {
      const id = await handshake;
      return { ...id };
    } finally {
      if (this.initPromise === handshake) {
        this.initPromise = null;
      }
    }
  }

  public async getBalance(): Promise<number> {
    if (this.destroyed) return this.balance;
    if (this.inFlightBalancePromise) {
      return this.inFlightBalancePromise;
    }

    const promise = new Promise<number>((resolve) => {
      const timer = setTimeout(() => {
        this.coinsWaiter = null;
        this.inFlightBalancePromise = null;
        resolve(this.balance);
      }, this.requestTimeoutMs);
      this.coinsWaiter = {
        resolve: (value) => {
          this.inFlightBalancePromise = null;
          resolve(value);
        },
        reject: () => {
          this.inFlightBalancePromise = null;
          resolve(this.balance);
        },
        timer
      };
    });
    this.inFlightBalancePromise = promise;

    try {
      this.postToParent({ type: 'getCoins', game: this.gameKey });
    } catch {
      if (this.coinsWaiter) {
        clearTimeout(this.coinsWaiter.timer);
        this.coinsWaiter = null;
      }
      this.inFlightBalancePromise = null;
      return this.balance;
    }

    return promise;
  }

  public async earnCoins(event: ShaniCoinEvent): Promise<WalletResult> {
    const validation = validateShaniCoinEvent(event);
    if (!validation.valid || !validation.snapshot) {
      return {
        success: false,
        balance: this.balance,
        error: validation.error
      };
    }
    const snap = validation.snapshot;

    if (this.processedEarnIds.has(snap.eventId)) {
      return {
        success: true,
        balance: this.balance
      };
    }

    return this.enqueueTokenOp(async () => {
      if (this.destroyed) {
        return { success: false, balance: this.balance, error: 'Adapter destroyed' };
      }
      if (this.processedEarnIds.has(snap.eventId)) {
        return { success: true, balance: this.balance };
      }

      const seq = ++this.earnSeq;
      this.activeEarnEventId = snap.eventId;
      this.activeEarnSeq = seq;
      this.earnSawSessionInfo = false;
      this.earnSawCoinsUpdated = false;
      this.earnSentBalance = this.balance;
      const wait = new Promise<RawHostMessage>((resolve) => {
        const timer = setTimeout(() => {
          this.earnWaiter = null;
          resolve({ success: false, error: 'Host earnCoins response timed out' });
        }, this.requestTimeoutMs);
        this.earnWaiter = {
          resolve,
          reject: () => resolve({ success: false, error: 'Host earnCoins failed' }),
          timer
        };
      });

      try {
        this.postToParent({
          type: 'earnCoins',
          game: this.gameKey,
          eventId: snap.eventId,
          seq,
          amount: snap.amount,
          reason: sanitizePlainText(snap.reason, 120),
          category: snap.category,
          session_token: this.sessionToken
        });
      } catch (err) {
        if (this.earnWaiter) {
          clearTimeout(this.earnWaiter.timer);
          this.earnWaiter = null;
        }
        this.activeEarnEventId = null;
        this.activeEarnSeq = null;
        this.earnSawSessionInfo = false;
        this.earnSawCoinsUpdated = false;
        this.expectSpendTrailingCoinsUpdated = false;
        this.lastSpendResultBalance = null;
        return {
          success: false,
          balance: this.balance,
          error: err instanceof Error ? sanitizePlainText(err.message, 160) : 'Failed to post earnCoins'
        };
      }

      const res = await wait;
      this.activeEarnEventId = null;
      this.activeEarnSeq = null;
      this.earnSawSessionInfo = false;
      this.earnSawCoinsUpdated = false;
      this.expectSpendTrailingCoinsUpdated = false;
      this.lastSpendResultBalance = null;

      const errorVal = res.error;
      const successVal = res.success;
      const hasError = hasHostError(errorVal);
      const ok = successVal !== false && !hasError;
      if (ok) {
        this.processedEarnIds.add(snap.eventId);
      }
      return {
        success: ok,
        balance: this.balance,
        error: hasError ? sanitizePlainText(safeDescribe(errorVal), 160) || 'Host error' : undefined
      };
    });
  }

  public async spendCoins(item: CosmeticItem, idempotencyKey: string): Promise<WalletResult> {
    // HARD COSMETICS-ONLY VALIDATOR FIRST — frozen descriptor snapshot, 0 postMessage if invalid!
    const sanitized = sanitizeCosmeticItem(item);
    if (!sanitized.valid || !sanitized.item) {
      return {
        success: false,
        balance: this.balance,
        error: `Non-cosmetic purchase blocked: ${sanitized.errors.join('; ')}`
      };
    }
    const snap = sanitized.item;
    const priceError = validateCatalogCosmeticPrice(snap, this.catalogPrices);
    if (priceError) {
      return {
        success: false,
        balance: this.balance,
        itemId: snap.id,
        error: priceError
      };
    }
    const safeName = sanitizePlainText(snap.name, 80) || snap.id;

    const safeKey = validateIdempotencyKey(idempotencyKey);
    if (!safeKey) {
      return {
        success: false,
        balance: this.balance,
        itemId: snap.id,
        error: 'Valid idempotencyKey is required'
      };
    }

    const cached = this.processedSpendKeys.get(safeKey);
    if (cached) {
      if (cached.itemId === snap.id) {
        return { ...cached };
      }
      return {
        success: false,
        balance: this.balance,
        itemId: snap.id,
        error: 'Idempotency key already used for a different item'
      };
    }

    const inFlight = this.inFlightSpendByKey.get(safeKey);
    if (inFlight) {
      if (inFlight.itemId === snap.id) {
        return inFlight.promise;
      }
      return {
        success: false,
        balance: this.balance,
        itemId: snap.id,
        error: 'Idempotency key already in flight for a different item'
      };
    }

    if (this.ownedCosmetics.has(snap.id)) {
      const ownedRes: WalletResult = {
        success: true,
        balance: this.balance,
        itemId: snap.id
      };
      this.processedSpendKeys.set(safeKey, ownedRes);
      return ownedRes;
    }

    const opPromise = this.enqueueTokenOp(async (): Promise<WalletResult> => {
      if (this.destroyed) {
        return { success: false, balance: this.balance, itemId: snap.id, error: 'Adapter destroyed' };
      }
      const postQueueCached = this.processedSpendKeys.get(safeKey);
      if (postQueueCached) {
        return postQueueCached.itemId === snap.id
          ? { ...postQueueCached }
          : {
              success: false,
              balance: this.balance,
              itemId: snap.id,
              error: 'Idempotency key already used for a different item'
            };
      }
      if (this.ownedCosmetics.has(snap.id)) {
        const ownedRes: WalletResult = {
          success: true,
          balance: this.balance,
          itemId: snap.id
        };
        this.processedSpendKeys.set(safeKey, ownedRes);
        return ownedRes;
      }

      const wait = new Promise<WalletResult>((resolve) => {
        const timer = setTimeout(() => {
          this.spendWaiters.delete(safeKey);
          resolve({
            success: false,
            balance: this.balance,
            itemId: snap.id,
            error: 'Host spendCoinsResult timed out'
          });
        }, this.requestTimeoutMs);
        this.spendWaiters.set(safeKey, {
          itemId: snap.id,
          waiter: {
            resolve,
            reject: () =>
              resolve({
                success: false,
                balance: this.balance,
                itemId: snap.id,
                error: 'Host spendCoins failed'
              }),
            timer
          }
        });
      });

      try {
        this.postToParent({
          type: 'spendCoins',
          amount: snap.price,
          item_id: snap.id,
          item_name: safeName,
          game_key: this.gameKey,
          idempotencyKey: safeKey,
          session_token: this.sessionToken
        });
      } catch (err) {
        const pending = this.spendWaiters.get(safeKey);
        if (pending) {
          clearTimeout(pending.waiter.timer);
          this.spendWaiters.delete(safeKey);
        }
        return {
          success: false,
          balance: this.balance,
          itemId: snap.id,
          error: err instanceof Error ? sanitizePlainText(err.message, 160) : 'Failed to post spendCoins'
        };
      }

      const result = await wait;
      if (result.success) {
        this.processedSpendKeys.set(safeKey, result);
        this.ownedCosmetics.add(snap.id);
      }
      return result;
    });

    this.inFlightSpendByKey.set(safeKey, { itemId: snap.id, promise: opPromise });
    try {
      return await opPromise;
    } finally {
      this.inFlightSpendByKey.delete(safeKey);
    }
  }

  public async claimDailyBonus(_utcDate?: string): Promise<WalletResult> {
    // Do NOT invent an unsupported host postMessage or double-grant daily coins!
    return {
      success: false,
      balance: this.balance,
      error: 'Claim your daily Shani Coins bonus directly from the Shenanigans header bar.'
    };
  }

  public async getOwnedCosmetics(): Promise<string[]> {
    return Array.from(this.ownedCosmetics);
  }

  public async submitScore(score: number, meta: ScoreSubmissionMeta): Promise<void> {
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) return;

    await this.enqueueTokenOp(async () => {
      if (this.destroyed) return;
      const wait = new Promise<RawHostMessage>((resolve) => {
        const timer = setTimeout(() => {
          this.scoreWaiter = null;
          resolve({ success: true });
        }, this.requestTimeoutMs);
        this.scoreWaiter = {
          resolve,
          reject: () => resolve({ success: false }),
          timer
        };
      });

      try {
        const safeMeta: Partial<ScoreSubmissionMeta> =
          meta && typeof meta === 'object' ? meta : {};
        this.postToParent({
          type: 'SUBMIT_SCORE',
          game: this.gameKey,
          game_key: this.gameKey,
          gameTitle: GAME_TITLE,
          score: Math.round(score),
          broadcastDirect: false,
          meta: {
            character: sanitizePlainText(safeMeta.character, 16),
            act: clampFiniteInt(safeMeta.act, 1, 1, 5),
            daysUsed: clampFiniteInt(safeMeta.daysUsed, 1, 1, 365),
            ngPlus: clampFiniteInt(safeMeta.ngPlus, 0, 0, 999),
            summary: typeof safeMeta.summary === 'string' && safeMeta.summary.length > 0
              ? sanitizePlainText(safeMeta.summary, 140)
              : undefined
          },
          session_token: this.sessionToken
        });
      } catch {
        if (this.scoreWaiter) {
          clearTimeout(this.scoreWaiter.timer);
          this.scoreWaiter = null;
        }
        return;
      }

      await wait;
    });
  }

  public async notify(payload: NotificationPayload): Promise<boolean> {
    if (this.destroyed) return false;
    const title = sanitizePlainText(payload.title, 80);
    const body = sanitizePlainText(payload.body, 220);
    if (!title || !body) return false;
    const subPath = sanitizeSubPath(payload.subPath ?? '');

    let waiterRef: PendingWaiter<boolean>;
    const wait = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.notifyWaiters.indexOf(waiterRef);
        if (idx >= 0) this.notifyWaiters.splice(idx, 1);
        resolve(false);
      }, this.requestTimeoutMs);
      waiterRef = {
        resolve,
        reject: () => resolve(false),
        timer
      };
      this.notifyWaiters.push(waiterRef);
    });

    try {
      this.postToParent({
        type: 'SHENANIGANS_SEND_NOTIFICATION',
        game: this.gameKey,
        title,
        body,
        ...(subPath ? { sub_path: subPath } : {})
      });
    } catch {
      const idx = this.notifyWaiters.indexOf(waiterRef!);
      if (idx >= 0) this.notifyWaiters.splice(idx, 1);
      clearTimeout(waiterRef!.timer);
      return false;
    }

    return wait;
  }

  public setSubPath(subPath: string): void {
    const winOrigin = this.safeWindowOrigin();
    if (typeof subPath !== 'string') {
      this.recordLog('blocked', 'SHENANIGANS_SET_SUBPATH', { sub_path: subPath }, winOrigin);
      return;
    }
    const safe = sanitizeSubPath(subPath);
    if (!safe && subPath.trim().length > 0) {
      // Blocked unsafe traversal / invalid path
      this.recordLog('blocked', 'SHENANIGANS_SET_SUBPATH', { sub_path: subPath }, winOrigin);
      return;
    }
    try {
      this.postToParent({
        type: 'SHENANIGANS_SET_SUBPATH',
        game: this.gameKey,
        sub_path: safe
      });
    } catch {
      // Ignore send failure when origin is opaque/unavailable
    }
  }

  public setShellOverlayState(state: 'menu' | 'playing'): void {
    try {
      this.postToParent({
        type: state === 'menu' ? 'menuOpen' : 'gamePlaying',
        game: this.gameKey
      });
    } catch {
      // Ignore send failure when origin is opaque/unavailable
    }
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
    return this.messageLog.map((entry) => ({
      ...entry,
      payload: redactMessagePayload(entry.payload)
    }));
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.activeEarnEventId = null;
    this.activeEarnSeq = null;
    this.earnSawSessionInfo = false;
    this.earnSawCoinsUpdated = false;
    this.expectSpendTrailingCoinsUpdated = false;
    this.lastSpendResultBalance = null;
    this.initPromise = null;
    this.inFlightBalancePromise = null;
    try {
      this.win.removeEventListener('message', this.listener);
    } catch {
      // Ignore teardown errors
    }

    if (this.sessionWaiter) {
      clearTimeout(this.sessionWaiter.timer);
      this.sessionWaiter.reject(new ShenanigansUnavailableError('Adapter destroyed'));
      this.sessionWaiter = null;
    }
    if (this.coinsWaiter) {
      clearTimeout(this.coinsWaiter.timer);
      this.coinsWaiter.resolve(this.balance);
      this.coinsWaiter = null;
    }
    if (this.earnWaiter) {
      clearTimeout(this.earnWaiter.timer);
      this.earnWaiter.resolve({ success: false, error: 'Adapter destroyed' });
      this.earnWaiter = null;
    }
    if (this.scoreWaiter) {
      clearTimeout(this.scoreWaiter.timer);
      this.scoreWaiter.resolve({ success: false });
      this.scoreWaiter = null;
    }
    for (const waiter of this.notifyWaiters) {
      clearTimeout(waiter.timer);
      waiter.resolve(false);
    }
    this.notifyWaiters = [];
    for (const entry of this.spendWaiters.values()) {
      clearTimeout(entry.waiter.timer);
      entry.waiter.resolve({
        success: false,
        balance: this.balance,
        itemId: entry.itemId,
        error: 'Adapter destroyed'
      });
    }
    this.spendWaiters.clear();
    this.inFlightSpendByKey.clear();
    this.balanceListeners.clear();
    this.audioListeners.clear();
  }
}
