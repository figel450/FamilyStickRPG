import { COSMETICS } from '../content/cosmetics';
import type { CosmeticItem, DebugPostMessageRecord, ShaniCoinEvent } from '../engine/types';

export const GAME_KEY = 'family-stick-rpg';
export const GAME_TITLE = 'Family Stick RPG — Treehouse Legends';
const CANONICAL_CATALOG_PRICES = new Map<string, number>(
  COSMETICS.map((item) => [item.id, item.price])
);

export const DEFAULT_CATALOG_PRICES: ReadonlyMap<string, number> = Object.freeze({
  get size() {
    return CANONICAL_CATALOG_PRICES.size;
  },
  has: (key: string) => CANONICAL_CATALOG_PRICES.has(key),
  get: (key: string) => CANONICAL_CATALOG_PRICES.get(key),
  forEach: (
    callbackfn: (value: number, key: string, map: ReadonlyMap<string, number>) => void,
    thisArg?: unknown
  ) => {
    CANONICAL_CATALOG_PRICES.forEach((value, key) => {
      callbackfn.call(thisArg, value, key, DEFAULT_CATALOG_PRICES);
    });
  },
  entries: () => CANONICAL_CATALOG_PRICES.entries(),
  keys: () => CANONICAL_CATALOG_PRICES.keys(),
  values: () => CANONICAL_CATALOG_PRICES.values(),
  [Symbol.iterator]: () => CANONICAL_CATALOG_PRICES[Symbol.iterator]()
});

export function getCanonicalCosmeticPrice(id: string): number | undefined {
  return CANONICAL_CATALOG_PRICES.get(id);
}

export function validateCatalogCosmeticPrice(
  item: Pick<CosmeticItem, 'id' | 'price'>,
  catalogPrices: ReadonlyMap<string, number> = DEFAULT_CATALOG_PRICES
): string | null {
  const canonicalPrice =
    catalogPrices === DEFAULT_CATALOG_PRICES
      ? getCanonicalCosmeticPrice(item.id)
      : catalogPrices.has(item.id)
        ? catalogPrices.get(item.id)
        : undefined;
  if (canonicalPrice === undefined) return null;
  if (item.price !== canonicalPrice) {
    return `Price mismatch for ${item.id}: expected ${canonicalPrice} SC, got ${item.price} SC`;
  }
  return null;
}

export interface PlayerIdentity {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  isShenanigans: boolean;
}

export interface WalletResult {
  success: boolean;
  balance: number;
  itemId?: string;
  error?: string;
}

export interface ScoreSubmissionMeta {
  character: string;
  act: number;
  daysUsed: number;
  ngPlus: number;
  summary?: string;
}

export interface NotificationPayload {
  title: string;
  body: string;
  subPath?: string;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
  character: string;
  act: number;
  daysUsed: number;
  ngPlus: number;
  submittedAtUtc: string;
}

export interface PlatformAdapter {
  readonly mode: 'shenanigans' | 'local';
  init(): Promise<PlayerIdentity>;
  getBalance(): Promise<number>;
  earnCoins(event: ShaniCoinEvent): Promise<WalletResult>;
  spendCoins(item: CosmeticItem, idempotencyKey: string): Promise<WalletResult>;
  claimDailyBonus(utcDate?: string): Promise<WalletResult>;
  getOwnedCosmetics(): Promise<string[]>;
  submitScore(score: number, meta: ScoreSubmissionMeta): Promise<void>;
  notify(payload: NotificationPayload): Promise<boolean>;
  setSubPath(subPath: string): void;
  setShellOverlayState(state: 'menu' | 'playing'): void;
  onAudioToggle(cb: (muted: boolean) => void): () => void;
  onBalanceChange(cb: (balance: number) => void): () => void;
  getRecentPostMessages(): DebugPostMessageRecord[];
  destroy(): void;
}

export const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

const LEGACY_BOARD_WORD = ['dream', 'lo'].join('');
const SENSITIVE_KEY_REGEX = new RegExp(
  `token|secret|password|passcode|x-api-key|api[-_]?key|credential|private[-_]?key|bearer|jwt|auth|cookie|email|session|signature|${LEGACY_BOARD_WORD}`,
  'i'
);
const LEGACY_BOARD_VALUE_REGEX = new RegExp(LEGACY_BOARD_WORD, 'gi');
const EMAIL_VALUE_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const BEARER_VALUE_REGEX = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const API_KEY_VALUE_REGEX = /shenanigans_ak_[A-Za-z0-9_-]+/gi;
const CONTROL_OR_BIDI_REGEX = /[\x00-\x1f\x7f\u061C\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const CONTROL_OR_BIDI_TEST_REGEX = /[\x00-\x1f\x7f\u061C\u200B-\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;
const IDEMPOTENCY_KEY_REGEX = /^[a-zA-Z0-9._:-]{1,128}$/;

export function validateIdempotencyKey(key: unknown): string | null {
  if (typeof key !== 'string') return null;
  if (key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH) return null;
  if (POLLUTION_KEYS.has(key)) return null;
  if (!IDEMPOTENCY_KEY_REGEX.test(key)) return null;
  return key;
}

function redactStringValue(str: string): string {
  return str
    .replace(EMAIL_VALUE_REGEX, '[redacted-email]')
    .replace(BEARER_VALUE_REGEX, 'Bearer [redacted]')
    .replace(API_KEY_VALUE_REGEX, '[redacted-key]')
    .replace(LEGACY_BOARD_VALUE_REGEX, '[redacted]');
}

const MAX_REDACT_DEPTH = 5;
const MAX_REDACT_NODES = 500;

interface RedactContext {
  ancestors: WeakSet<object>;
  nodesVisited: number;
}

function redactMessagePayloadInternal(payload: unknown, depth: number, ctx: RedactContext): unknown {
  if (depth > MAX_REDACT_DEPTH) return '[truncated]';
  ctx.nodesVisited += 1;
  if (ctx.nodesVisited > MAX_REDACT_NODES) return '[truncated]';

  if (typeof payload === 'string') {
    return redactStringValue(payload);
  }
  if (typeof payload === 'number' || typeof payload === 'boolean' || payload === null || payload === undefined) {
    return payload;
  }
  if (Array.isArray(payload)) {
    if (ctx.ancestors.has(payload)) return '[circular]';
    ctx.ancestors.add(payload);
    try {
      const out: unknown[] = [];
      const limit = Math.min(20, payload.length);
      for (let i = 0; i < limit; i += 1) {
        if (ctx.nodesVisited >= MAX_REDACT_NODES) {
          out.push('[truncated]');
          break;
        }
        out.push(redactMessagePayloadInternal(payload[i], depth + 1, ctx));
      }
      return out;
    } catch {
      return '[unreadable]';
    } finally {
      ctx.ancestors.delete(payload);
    }
  }
  if (typeof payload === 'object') {
    const obj = payload as object;
    if (ctx.ancestors.has(obj)) return '[circular]';
    ctx.ancestors.add(obj);
    try {
      const out = Object.create(null) as Record<string, unknown>;
      let keys: string[];
      try {
        keys = Object.keys(obj);
      } catch {
        return '[unreadable]';
      }
      for (const key of keys) {
        if (ctx.nodesVisited >= MAX_REDACT_NODES) break;
        if (POLLUTION_KEYS.has(key)) continue;
        const safeKey = redactStringValue(key);
        // Check sensitive key name BEFORE reading descriptor so throwing getters never run
        if (SENSITIVE_KEY_REGEX.test(key)) {
          ctx.nodesVisited += 1;
          out[safeKey] = '[redacted]';
          continue;
        }
        try {
          const desc = Object.getOwnPropertyDescriptor(obj, key);
          if (!desc) continue;
          if (desc.get !== undefined || desc.set !== undefined) {
            ctx.nodesVisited += 1;
            out[safeKey] = '[accessor]';
            continue;
          }
          out[safeKey] = redactMessagePayloadInternal(desc.value, depth + 1, ctx);
        } catch {
          ctx.nodesVisited += 1;
          out[safeKey] = '[unreadable]';
        }
      }
      return out;
    } finally {
      ctx.ancestors.delete(obj);
    }
  }
  try {
    return redactStringValue(String(payload));
  } catch {
    return '[unreadable]';
  }
}

export function redactMessagePayload(payload: unknown, depth = 0): unknown {
  const safeDepth =
    typeof depth === 'number' && !Number.isNaN(depth) ? Math.max(0, depth) : 0;
  return redactMessagePayloadInternal(payload, safeDepth, {
    ancestors: new WeakSet<object>(),
    nodesVisited: 0
  });
}

export function sanitizePlainText(input: unknown, maxLength = 120): string {
  if (typeof input !== 'string') return '';
  return redactStringValue(
    input
      .replace(/<[^>]*>?/g, '')
      .replace(/[<>]/g, '')
      .replace(CONTROL_OR_BIDI_REGEX, '')
  )
    .replace(/\[redacted-email\]/g, '[redacted]')
    .replace(/\[redacted-key\]/g, '[redacted]')
    .trim()
    .slice(0, Math.max(0, maxLength));
}

export function sanitizeSubPath(subPath: unknown): string {
  if (typeof subPath !== 'string') return '';
  const trimmed = subPath.trim().replace(/^\/+|\/+$/g, '');
  if (trimmed.length === 0 || trimmed.length > 120) return '';
  // Reject directory traversal, duplicate slashes, backslashes, query/hash smuggling, or unusual characters
  if (
    trimmed.includes('..') ||
    trimmed.includes('//') ||
    trimmed.includes('\\') ||
    !/^[a-zA-Z0-9/_-]+$/.test(trimmed)
  ) {
    return '';
  }
  return trimmed;
}

export function sanitizeAvatarUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (trimmed.length === 0 || trimmed.length > 512) return undefined;
  if (CONTROL_OR_BIDI_TEST_REGEX.test(trimmed)) return undefined;
  if (/[\\"'<>]/.test(trimmed) || /\s/.test(trimmed)) return undefined;
  // Allow ONLY valid HTTPS URLs (no embedded credentials) or single-slash same-origin relative paths
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return undefined;
      if (parsed.username !== '' || parsed.password !== '') return undefined;
      const authority = trimmed.slice('https://'.length).split(/[/?#]/, 1)[0] ?? '';
      if (authority.includes('@')) return undefined;
      const host = parsed.hostname;
      if (!host || host.startsWith('.') || host.endsWith('.') || host.includes('..')) return undefined;
      const isIpv6 = host.startsWith('[') && host.endsWith(']');
      if (!isIpv6 && !/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/.test(host)) return undefined;
      return parsed.href;
    } catch {
      return undefined;
    }
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    const pathOnly = trimmed.split(/[?#]/, 1)[0] ?? '';
    const segments = pathOnly.split('/');
    for (const seg of segments) {
      let decoded: string;
      try {
        decoded = decodeURIComponent(seg);
      } catch {
        return undefined;
      }
      if (decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
        return undefined;
      }
    }
    return trimmed;
  }
  return undefined;
}

export function sanitizeBalance(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(10_000_000, Math.floor(value)));
}
