import { SPOT_ID_REGEX } from './economy';
import {
  createInitialCoinLedger,
  extractDailyEventDate,
  isValidCosmeticId,
  isValidUtcDate,
  pruneLedgerEventIds,
  safeDescribeValue
} from './shaniCoins';
import {
  CHARACTER_PRESETS,
  createInitialBuffs,
  createInitialInventory,
  createInitialState,
  createInitialStatsHistory,
  createInitialTreehouse,
  DEFAULT_DAYS_LIMIT,
  DEFAULT_START_CLOCK_MINUTES,
  ENGINE_STATE_VERSION
} from './state';
import { clampFun } from './stats';
import { normalizeClockMinutes } from './time';
import type {
  CharacterId,
  CosmeticCategory,
  DifficultyId,
  DistrictId,
  EquippedCosmetics,
  Facing,
  GameMode,
  GameState,
  MutatorId,
  ShaniCoinLedger,
  StorageLike,
  StoryAct,
  WeatherId
} from './types';

export const SAVE_SCHEMA_VERSION = 1;
export const MAX_SAVE_BYTES = 262_144; // 256 KB
export const SAVE_KEY_PREFIX = 'family_stick_rpg_save_';
export const DEFAULT_SAVED_AT_UTC = '1970-01-01T00:00:00.000Z';

export type SaveSlotId = 'autosave' | 'slot_1' | 'slot_2' | 'slot_3';
export const SAVE_SLOTS: readonly SaveSlotId[] = ['autosave', 'slot_1', 'slot_2', 'slot_3'] as const;

export type SaveErrorCode =
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_SCHEMA'
  | 'CORRUPT_CHECKSUM'
  | 'PROTOTYPE_POLLUTION_BLOCKED'
  | 'INVALID_COSMETIC_DETECTED'
  | 'INVALID_STATE'
  | 'SLOT_EMPTY'
  | 'STORAGE_ERROR';

export interface SaveEnvelope {
  version?: number;
  schemaVersion: number;
  slotId: SaveSlotId;
  savedAtUtc: string;
  checksum: string;
  summary: {
    character: CharacterId;
    day: number;
    level: number;
    act: StoryAct;
    dollars: number;
    treehouseStage: number;
    ngPlusLevel: number;
  };
  state: GameState;
}

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  empty: boolean;
  savedAtUtc?: string;
  character?: CharacterId;
  day?: number;
  level?: number;
  act?: StoryAct;
  dollars?: number;
  treehouseStage?: number;
  ngPlusLevel?: number;
  corrupt?: boolean;
}

export interface SaveResult<T> {
  ok: boolean;
  data?: T;
  errorCode?: SaveErrorCode;
  error?: string;
}

const POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty'
]);
const VALID_DISTRICTS: readonly DistrictId[] = ['home', 'downtown', 'sports', 'wilderness'];
const VALID_FACINGS: readonly Facing[] = ['up', 'down', 'left', 'right'];
const VALID_MODES: readonly GameMode[] = [
  'title',
  'playing',
  'dialog',
  'minigame',
  'battle',
  'paused',
  'victory',
  'game_over'
];
const VALID_DIFFICULTIES: readonly DifficultyId[] = ['cozy', 'classic', 'legend'];
const VALID_WEATHERS: readonly WeatherId[] = ['sunny', 'partly_cloudy', 'rain', 'golden_hour', 'storm'];
const VALID_MUTATORS: readonly MutatorId[] = [
  'no_late_penalty',
  'iron_stomach',
  'speed_clock',
  'speedrun_20_days',
  'super_dogs',
  'hard_bosses',
  'spicy_bosses',
  'legacy_500_gates',
  'cheap_mystery_roll',
  'random_weather'
];
const VALID_COSMETIC_CATEGORIES: readonly CosmeticCategory[] = [
  'hat',
  'outfit',
  'trail',
  'emote',
  'treehouse_led',
  'treehouse_poster',
  'treehouse_decor',
  'dog_gear',
  'ui_theme',
  'title_badge'
];
const VALID_BOUNTY_ACTION_TYPES = new Set([
  'minigame',
  'food',
  'print',
  'study',
  'work',
  'dog_dodge',
  'church',
  'battle'
]);

export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    get length() {
      return map.size;
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null
  };
}

/**
 * Pure ES2022 UTF-8 byte length calculation (zero Node/DOM globals).
 */
export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < str.length) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4;
          i += 1;
          continue;
        }
      }
      bytes += 3; // lone high surrogate encodes as U+FFFD (3 UTF-8 bytes)
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function slotStorageKey(slotId: SaveSlotId): string {
  return `${SAVE_KEY_PREFIX}${slotId}`;
}

function safeParseJson(raw: string): SaveResult<unknown> {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, errorCode: 'INVALID_JSON', error: 'Save payload is empty.' };
  }
  if (utf8ByteLength(raw) > MAX_SAVE_BYTES) {
    return {
      ok: false,
      errorCode: 'PAYLOAD_TOO_LARGE',
      error: `Save payload exceeds ${MAX_SAVE_BYTES} bytes.`
    };
  }

  let pollutedKey: string | null = null;
  try {
    const parsed: unknown = JSON.parse(raw, (key, value: unknown) => {
      if (POLLUTION_KEYS.has(key)) {
        pollutedKey = key;
        throw new Error('POLLUTION_BLOCKED');
      }
      return value;
    });
    if (pollutedKey !== null) {
      return {
        ok: false,
        errorCode: 'PROTOTYPE_POLLUTION_BLOCKED',
        error: `Blocked forbidden key "${pollutedKey}".`
      };
    }
    return { ok: true, data: parsed };
  } catch {
    if (pollutedKey !== null) {
      return {
        ok: false,
        errorCode: 'PROTOTYPE_POLLUTION_BLOCKED',
        error: `Blocked forbidden key "${pollutedKey}".`
      };
    }
    return { ok: false, errorCode: 'INVALID_JSON', error: 'Malformed JSON in save payload.' };
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.trunc(clampNum(value, fallback, min, max));
}

function safeStringArray(value: unknown, maxLen = 500): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === 'string' && entry.length > 0 && entry.length <= 128 && !seen.has(entry)) {
      seen.add(entry);
      out.push(entry);
      if (out.length >= maxLen) break;
    }
  }
  return out;
}

function safeNumberRecord(
  value: unknown,
  min = 0,
  max = 1_000_000,
  integer = false
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isPlainRecord(value)) return out;
  for (const [k, v] of Object.entries(value)) {
    if (POLLUTION_KEYS.has(k) || k.length === 0 || k.length > 100) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      const clamped = Math.max(min, Math.min(max, v));
      out[k] = integer ? Math.floor(clamped) : clamped;
    }
  }
  return out;
}

function safeDateIntRecord(value: unknown, max: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isPlainRecord(value)) return out;
  for (const [k, v] of Object.entries(value)) {
    if (POLLUTION_KEYS.has(k) || !isValidUtcDate(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = Math.max(0, Math.min(max, Math.floor(v)));
    }
  }
  return out;
}

function safeBoolRecord(value: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!isPlainRecord(value)) return out;
  for (const [k, v] of Object.entries(value)) {
    if (POLLUTION_KEYS.has(k) || k.length === 0 || k.length > 100) continue;
    if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeCoinLedger(value: unknown): ShaniCoinLedger {
  const base = createInitialCoinLedger();
  if (!isPlainRecord(value)) return base;
  const allValidBonusDates = Array.isArray(value.dailyBonusDates)
    ? Array.from(new Set(value.dailyBonusDates.filter(isValidUtcDate))).sort()
    : [];
  const dailyBonusDates = allValidBonusDates.slice(-500);
  const dailyBountyCounts = safeDateIntRecord(value.dailyBountyCounts, 100);
  const dailyBountyCoins = safeDateIntRecord(value.dailyBountyCoins, 1000);
  const rawProcessed = safeStringArray(value.processedEventIds, 20_000);
  let lastSeenUtcDate = isValidUtcDate(value.lastSeenUtcDate) ? value.lastSeenUtcDate : '';
  for (const d of [
    ...allValidBonusDates,
    ...Object.keys(dailyBountyCounts),
    ...Object.keys(dailyBountyCoins)
  ]) {
    if (isValidUtcDate(d) && d > lastSeenUtcDate) {
      lastSeenUtcDate = d;
    }
  }
  for (const id of rawProcessed) {
    const d = extractDailyEventDate(id);
    if (d !== null && isValidUtcDate(d) && d > lastSeenUtcDate) {
      lastSeenUtcDate = d;
    }
  }
  const validProcessed = rawProcessed.filter((id) => {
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
    totalEarned: clampInt(value.totalEarned, 0, 0, 10_000_000)
  };
}

export interface SaveSanitizeOptions {
  validCosmeticIds?: ReadonlySet<string>;
}

function isAllowedCosmeticId(id: unknown, options?: SaveSanitizeOptions): id is string {
  if (!isValidCosmeticId(id)) return false;
  if (options?.validCosmeticIds && options.validCosmeticIds.size > 0) {
    return options.validCosmeticIds.has(id);
  }
  return true;
}

/**
 * Reconstructs a GameState strictly via allowlist & clamping.
 * Rejects any non-cosmetic injected IDs in ownedCosmetics or equippedCosmetics!
 */
function sanitizeGameState(raw: unknown, options?: SaveSanitizeOptions): SaveResult<GameState> {
  if (!isPlainRecord(raw)) {
    return { ok: false, errorCode: 'INVALID_STATE', error: 'State payload is not an object.' };
  }

  // Strict cosmetic allowlist check
  if (Array.isArray(raw.ownedCosmetics)) {
    for (const entry of raw.ownedCosmetics) {
      if (!isAllowedCosmeticId(entry, options)) {
        return {
          ok: false,
          errorCode: 'INVALID_COSMETIC_DETECTED',
          error: `Rejected invalid cosmetic id "${safeDescribeValue(entry)}" in ownedCosmetics.`
        };
      }
    }
  }
  const equipped: EquippedCosmetics = {};
  if (isPlainRecord(raw.equippedCosmetics)) {
    for (const [cat, id] of Object.entries(raw.equippedCosmetics)) {
      if (!VALID_COSMETIC_CATEGORIES.includes(cat as CosmeticCategory)) {
        return {
          ok: false,
          errorCode: 'INVALID_COSMETIC_DETECTED',
          error: `Rejected unknown cosmetic category "${cat}" in equippedCosmetics.`
        };
      }
      if (id === null) {
        equipped[cat as CosmeticCategory] = null;
      } else if (isAllowedCosmeticId(id, options)) {
        equipped[cat as CosmeticCategory] = id;
      } else {
        return {
          ok: false,
          errorCode: 'INVALID_COSMETIC_DETECTED',
          error: `Rejected invalid equipped cosmetic "${safeDescribeValue(id)}" in category "${cat}".`
        };
      }
    }
  }

  const character: CharacterId = raw.character === 'elliot' ? 'elliot' : 'asher';
  const activeSibling: CharacterId = raw.activeSibling === 'elliot' ? 'elliot' : raw.activeSibling === 'asher' ? 'asher' : character;
  const preset = CHARACTER_PRESETS[character];
  const seed = clampInt(raw.seed, 123456, 0, 0xffffffff);
  const ownedCosmetics = safeStringArray(raw.ownedCosmetics, 300).filter((id) =>
    isAllowedCosmeticId(id, options)
  );

  const base = createInitialState(character, seed, { ownedCosmetics, equippedCosmetics: equipped });
  const maxEnergy = clampInt(raw.maxEnergy, preset.maxEnergy, 50, 300);

  const rawBuffs = isPlainRecord(raw.buffs) ? raw.buffs : {};
  const maxEnergyBuffTimer = clampInt(rawBuffs.maxEnergyBuffTimer, 0, 0, 10_000);
  const maxEnergyBuffAmount =
    maxEnergyBuffTimer === 0 ? 0 : clampInt(rawBuffs.maxEnergyBuffAmount, 0, 0, 100);
  const buffs = {
    ...createInitialBuffs(),
    dumplingTimer: clampInt(rawBuffs.dumplingTimer, 0, 0, 10_000),
    hasBentoBonus: Boolean(rawBuffs.hasBentoBonus),
    maxEnergyBuffTimer,
    maxEnergyBuffAmount,
    saltPepperBonus: Boolean(rawBuffs.saltPepperBonus),
    espressoFocusTimer: clampInt(rawBuffs.espressoFocusTimer, 0, 0, 10_000),
    dogToyCooldownMinutes: clampInt(rawBuffs.dogToyCooldownMinutes, 0, 0, 10_000),
    sugarRushTimer: clampInt(rawBuffs.sugarRushTimer, 0, 0, 10_000),
    foodBuffs: safeNumberRecord(rawBuffs.foodBuffs, 0, 10_000)
  };

  const rawInv = isPlainRecord(raw.inventory) ? raw.inventory : {};
  const inventory = {
    ...createInitialInventory(),
    nails: clampInt(rawInv.nails, 0, 0, 9999),
    screws: clampInt(rawInv.screws, 0, 0, 9999),
    lumber: clampInt(rawInv.lumber, 0, 0, 9999),
    items: safeNumberRecord(rawInv.items, 0, 999, true),
    keyItems: safeStringArray(rawInv.keyItems, 200),
    materials: {
      filament: 20,
      ...safeNumberRecord(rawInv.materials, 0, 9999, true)
    }
  };

  const rawTh = isPlainRecord(raw.treehouse) ? raw.treehouse : {};
  const rawLedTheme = typeof rawTh.ledTheme === 'string' ? rawTh.ledTheme.slice(0, 64) : 'default_warm';
  const ledTheme =
    rawLedTheme === 'default_warm' ||
    rawLedTheme === 'warm_white' ||
    (isValidCosmeticId(rawLedTheme) && ownedCosmetics.includes(rawLedTheme))
      ? rawLedTheme
      : 'default_warm';
  const treehouse = {
    ...createInitialTreehouse(),
    stage: clampInt(rawTh.stage, 0, 0, 10),
    hasCouch: Boolean(rawTh.hasCouch),
    hasTV: Boolean(rawTh.hasTV),
    hasLEDs: Boolean(rawTh.hasLEDs),
    hasCableClips: Boolean(rawTh.hasCableClips),
    hasAmsRiser: Boolean(rawTh.hasAmsRiser),
    hasA1MiniDesk: Boolean(rawTh.hasA1MiniDesk),
    ledTheme,
    posterIds: safeStringArray(rawTh.posterIds, 100).filter((id) =>
      isAllowedCosmeticId(id, options)
    ),
    decorIds: safeStringArray(rawTh.decorIds, 100).filter((id) =>
      isAllowedCosmeticId(id, options)
    ),
    fireDamageActive: Boolean(rawTh.fireDamageActive),
    evilHamburgerPart1Triggered: Boolean(rawTh.evilHamburgerPart1Triggered),
    evilHamburgerPart1Defeated: Boolean(rawTh.evilHamburgerPart1Defeated),
    evilHamburgerPart2Triggered: Boolean(rawTh.evilHamburgerPart2Triggered),
    evilHamburgerPart2Defeated: Boolean(rawTh.evilHamburgerPart2Defeated)
  };

  const rawHist = isPlainRecord(raw.statsHistory) ? raw.statsHistory : {};
  const baseHist = createInitialStatsHistory();
  const statsHistory = {
    totalDollarsEarned: clampInt(rawHist.totalDollarsEarned, baseHist.totalDollarsEarned, 0, 100_000_000),
    totalDollarsSpent: clampInt(rawHist.totalDollarsSpent, baseHist.totalDollarsSpent, 0, 100_000_000),
    totalEnergySpent: clampInt(rawHist.totalEnergySpent, baseHist.totalEnergySpent, 0, 100_000_000),
    totalMinutesElapsed: clampInt(rawHist.totalMinutesElapsed, baseHist.totalMinutesElapsed, 0, 100_000_000),
    totalPlaySeconds: clampNum(rawHist.totalPlaySeconds, baseHist.totalPlaySeconds, 0, 100_000_000),
    totalMinigamesPlayed: clampInt(rawHist.totalMinigamesPlayed, baseHist.totalMinigamesPlayed, 0, 100_000),
    totalBattlesWon: clampInt(rawHist.totalBattlesWon, baseHist.totalBattlesWon, 0, 100_000),
    totalBattlesLost: clampInt(rawHist.totalBattlesLost, baseHist.totalBattlesLost, 0, 100_000),
    totalPrintsSucceeded: clampInt(rawHist.totalPrintsSucceeded, baseHist.totalPrintsSucceeded, 0, 100_000),
    totalPrintsFailed: clampInt(rawHist.totalPrintsFailed, baseHist.totalPrintsFailed, 0, 100_000),
    totalDogEncounters: clampInt(rawHist.totalDogEncounters, baseHist.totalDogEncounters, 0, 100_000),
    totalDogToysUsed: clampInt(rawHist.totalDogToysUsed, baseHist.totalDogToysUsed, 0, 100_000),
    totalChurchVisits: clampInt(rawHist.totalChurchVisits, baseHist.totalChurchVisits, 0, 100_000),
    totalSleeps: clampInt(rawHist.totalSleeps, baseHist.totalSleeps, 0, 100_000),
    totalMealsEaten: clampInt(rawHist.totalMealsEaten, baseHist.totalMealsEaten, 0, 100_000),
    totalFastTravels: clampInt(rawHist.totalFastTravels, baseHist.totalFastTravels, 0, 100_000),
    totalDamageDealt: clampInt(rawHist.totalDamageDealt, baseHist.totalDamageDealt, 0, 100_000_000),
    bestBasketballScore: clampInt(rawHist.bestBasketballScore, baseHist.bestBasketballScore, 0, 100_000),
    runsCompleted: clampInt(rawHist.runsCompleted, baseHist.runsCompleted, 0, 10_000),
    wrappedTitlesEarned: safeStringArray(rawHist.wrappedTitlesEarned, 100)
  };

  const companion: GameState['companion'] =
    isPlainRecord(raw.companion) &&
    (raw.companion.id === 'rohan' || raw.companion.id === 'taj') &&
    typeof raw.companion.remainingMinutes === 'number' &&
    Number.isFinite(raw.companion.remainingMinutes) &&
    raw.companion.remainingMinutes > 0
      ? {
          id: raw.companion.id,
          name: raw.companion.id === 'rohan' ? 'Rohan' : 'Taj',
          remainingMinutes: clampInt(raw.companion.remainingMinutes, 120, 1, 1440),
          statGainBonus: clampNum(raw.companion.statGainBonus, 0.25, 0, 1.0),
          energyDiscount: clampNum(raw.companion.energyDiscount, 0.1, 0, 0.35)
        }
      : null;

  const district: DistrictId = VALID_DISTRICTS.includes(raw.district as DistrictId)
    ? (raw.district as DistrictId)
    : 'home';
  const facing: Facing = VALID_FACINGS.includes(raw.facing as Facing)
    ? (raw.facing as Facing)
    : 'down';
  const mode: GameMode = VALID_MODES.includes(raw.mode as GameMode)
    ? (raw.mode === 'battle' || raw.mode === 'minigame' ? 'playing' : (raw.mode as GameMode))
    : 'playing';
  const difficulty: DifficultyId = VALID_DIFFICULTIES.includes(raw.difficulty as DifficultyId)
    ? (raw.difficulty as DifficultyId)
    : 'classic';
  const weather: WeatherId = VALID_WEATHERS.includes(raw.weather as WeatherId)
    ? (raw.weather as WeatherId)
    : 'sunny';

  const mutators: MutatorId[] = Array.isArray(raw.mutators)
    ? Array.from(
        new Set(raw.mutators.filter((m): m is MutatorId => VALID_MUTATORS.includes(m as MutatorId)))
      )
    : [];

  const quests: GameState['quests'] = {};
  if (isPlainRecord(raw.quests)) {
    for (const [qId, qVal] of Object.entries(raw.quests)) {
      if (POLLUTION_KEYS.has(qId) || !isPlainRecord(qVal)) continue;
      const status =
        qVal.status === 'locked' ||
        qVal.status === 'active' ||
        qVal.status === 'ready' ||
        qVal.status === 'completed'
          ? qVal.status
          : 'active';
      const questEntry: GameState['quests'][string] = {
        questId: qId,
        status,
        progress: safeNumberRecord(qVal.progress, 0, 10_000)
      };
      if (typeof qVal.completedDay === 'number' && Number.isFinite(qVal.completedDay)) {
        questEntry.completedDay = clampInt(qVal.completedDay, 1, 1, 9999);
      }
      quests[qId] = questEntry;
    }
  }

  const foodRatings: GameState['foodRatings'] = [];
  if (Array.isArray(raw.foodRatings)) {
    for (const entry of raw.foodRatings) {
      if (
        !isPlainRecord(entry) ||
        typeof entry.spotId !== 'string' ||
        !SPOT_ID_REGEX.test(entry.spotId) ||
        POLLUTION_KEYS.has(entry.spotId)
      ) {
        continue;
      }
      const ratingEntry: GameState['foodRatings'][number] = {
        spotId: entry.spotId,
        spotName: typeof entry.spotName === 'string' ? entry.spotName.slice(0, 80) : entry.spotId,
        category: typeof entry.category === 'string' ? entry.category.slice(0, 40) : 'burger',
        rating: clampInt(entry.rating, 3, 1, 5) as 1 | 2 | 3 | 4 | 5,
        note: typeof entry.note === 'string' ? entry.note.slice(0, 200) : '',
        visits: clampInt(entry.visits, 1, 1, 10_000),
        dayRated: clampInt(entry.dayRated, 1, 1, 9999)
      };
      if (typeof entry.favoriteItem === 'string') {
        ratingEntry.favoriteItem = entry.favoriteItem.slice(0, 80);
      }
      if (typeof entry.skippedZucchini === 'boolean') {
        ratingEntry.skippedZucchini = entry.skippedZucchini;
      }
      foodRatings.push(ratingEntry);
    }
  }

  const dailyBounties: GameState['dailyBounties'] = [];
  if (Array.isArray(raw.dailyBounties)) {
    for (const b of raw.dailyBounties) {
      if (!isPlainRecord(b) || typeof b.id !== 'string') continue;
      const actionType =
        typeof b.actionType === 'string' && VALID_BOUNTY_ACTION_TYPES.has(b.actionType)
          ? (b.actionType as GameState['dailyBounties'][number]['actionType'])
          : undefined;
      dailyBounties.push({
        id: b.id.slice(0, 64),
        title: typeof b.title === 'string' ? b.title.slice(0, 80) : b.id,
        description: typeof b.description === 'string' ? b.description.slice(0, 160) : '',
        dayGenerated: clampInt(b.dayGenerated, 1, 1, 9999),
        progress: clampInt(b.progress, 0, 0, 1000),
        target: clampInt(b.target, 1, 1, 1000),
        claimed: Boolean(b.claimed),
        rewardDollars: clampInt(b.rewardDollars, 20, 0, 1000),
        rewardXp: clampInt(b.rewardXp, 20, 0, 1000),
        ...(actionType ? { actionType } : {})
      });
    }
  }

  const completedActs = Array.isArray(raw.completedActs)
    ? Array.from(
        new Set(
          raw.completedActs
            .filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5)
        )
      ).sort((a, b) => a - b)
    : [];

  const daysLimit = clampInt(raw.daysLimit, DEFAULT_DAYS_LIMIT, 1, 365);
  const day = clampInt(raw.day, 1, 1, daysLimit + 1);
  const normalizedMode: GameMode = day > daysLimit && mode !== 'victory' ? 'game_over' : mode;

  const sanitized: GameState = {
    ...base,
    version: ENGINE_STATE_VERSION,
    seed,
    character,
    activeSibling,
    difficulty,
    mode: normalizedMode,
    day,
    daysLimit,
    clockMinutes: normalizeClockMinutes(
      typeof raw.clockMinutes === 'number' ? raw.clockMinutes : DEFAULT_START_CLOCK_MINUTES
    ),
    weather,
    maxEnergy,
    energy: clampInt(raw.energy, maxEnergy, 0, maxEnergy),
    fun: clampFun(typeof raw.fun === 'number' ? raw.fun : 0),
    intel: clampInt(raw.intel, preset.intel, 0, 9999),
    strength: clampInt(raw.strength, preset.strength, 0, 9999),
    crafting: clampInt(raw.crafting, preset.crafting, 0, 9999),
    dollars: clampInt(raw.dollars, preset.startingDollars, 0, 10_000_000),
    xp: clampInt(raw.xp, 0, 0, 10_000_000),
    level: clampInt(raw.level, 1, 1, 30),
    skillPoints: clampInt(raw.skillPoints, 0, 0, 200),
    unlockedSkills: safeStringArray(raw.unlockedSkills, 100),
    district,
    x: clampNum(raw.x, base.x, 0, 5000),
    y: clampNum(raw.y, base.y, 0, 5000),
    facing,
    nearbyNpcId: null,
    nearbyZoneId: null,
    companion,
    buffs,
    inventory,
    treehouse,
    currentAct: clampInt(raw.currentAct, 1, 1, 5) as StoryAct,
    completedActs,
    flags: safeBoolRecord(raw.flags),
    quests,
    dailyBounties,
    collectibles: safeStringArray(raw.collectibles, 300),
    foodRatings,
    printsCompleted: safeStringArray(raw.printsCompleted, 100),
    printProgress: safeNumberRecord(raw.printProgress, 0, 100),
    achievements: safeStringArray(raw.achievements, 200),
    equippedCosmetics: base.equippedCosmetics,
    ownedCosmetics,
    ngPlusLevel: clampInt(raw.ngPlusLevel, 0, 0, 999),
    mutators,
    statsHistory,
    coinLedger: sanitizeCoinLedger(raw.coinLedger),
    dogCooldownSec: clampNum(raw.dogCooldownSec, 15, 0, 300),
    daysBlackedOut: clampInt(raw.daysBlackedOut, 0, 0, 9999),
    visitedZones: safeStringArray(raw.visitedZones, 200),
    talkedNpcs: safeStringArray(raw.talkedNpcs, 200),
    defeatedEnemies: safeStringArray(raw.defeatedEnemies, 200),
    completedMinigames: safeStringArray(raw.completedMinigames, 100),
    activeBattle: null,
    activeMinigame: null
  };
  if (typeof raw.lastSavedUtc === 'string') {
    sanitized.lastSavedUtc = raw.lastSavedUtc.slice(0, 40);
  }

  return { ok: true, data: sanitized };
}

/**
 * Migrates legacy v0 saves (bits -> dollars, daysRemaining -> day, initializes crafting/buffs/ledger).
 */
export function migrateLegacyV0(
  raw: unknown,
  options?: SaveSanitizeOptions
): SaveResult<GameState> {
  if (!isPlainRecord(raw)) {
    return { ok: false, errorCode: 'INVALID_STATE', error: 'Legacy save is not an object.' };
  }
  const character: CharacterId = raw.character === 'elliot' ? 'elliot' : 'asher';
  const preset = CHARACTER_PRESETS[character];
  const daysLimit = clampInt(raw.daysLimit, DEFAULT_DAYS_LIMIT, 1, 365);
  const daysRemaining =
    typeof raw.daysRemaining === 'number' && Number.isFinite(raw.daysRemaining)
      ? clampInt(raw.daysRemaining, daysLimit, 1, daysLimit)
      : daysLimit;
  const derivedDay = Math.max(1, Math.min(daysLimit, daysLimit - daysRemaining + 1));

  // Legacy currency was called "bits" (sometimes alongside or instead of "dollars")
  const dollars =
    typeof raw.dollars === 'number'
      ? raw.dollars
      : typeof raw.bits === 'number'
        ? raw.bits
        : preset.startingDollars;

  const rawTreehouse = isPlainRecord(raw.treehouse) ? raw.treehouse : {};
  const legacyStage =
    typeof raw.treehouseStage === 'number'
      ? raw.treehouseStage
      : typeof raw.treehouseBuildCount === 'number'
        ? raw.treehouseBuildCount
        : typeof rawTreehouse.stage === 'number'
          ? rawTreehouse.stage
          : 0;

  return sanitizeGameState({
    version: ENGINE_STATE_VERSION,
    seed: raw.seed ?? 123456,
    character,
    activeSibling: character,
    day: typeof raw.day === 'number' ? raw.day : derivedDay,
    daysLimit,
    clockMinutes:
      typeof raw.clockMinutes === 'number'
        ? raw.clockMinutes
        : typeof raw.time === 'number'
          ? raw.time * 60
          : DEFAULT_START_CLOCK_MINUTES,
    energy: raw.energy ?? preset.maxEnergy,
    maxEnergy: raw.maxEnergy ?? preset.maxEnergy,
    fun: raw.fun ?? 0,
    intel: raw.intel ?? preset.intel,
    strength: raw.strength ?? preset.strength,
    crafting: raw.crafting ?? preset.crafting,
    dollars,
    buffs: {
      dumplingTimer: 0,
      hasBentoBonus: false,
      maxEnergyBuffTimer: 0,
      maxEnergyBuffAmount: 0,
      saltPepperBonus: false,
      espressoFocusTimer: 0,
      dogToyCooldownMinutes: 0,
      sugarRushTimer: 0,
      foodBuffs: {}
    },
    inventory: {
      nails: isPlainRecord(raw.inventory) ? raw.inventory.nails ?? 0 : raw.nails ?? 0,
      screws: isPlainRecord(raw.inventory) ? raw.inventory.screws ?? 0 : raw.screws ?? 0,
      lumber: isPlainRecord(raw.inventory) ? raw.inventory.lumber ?? 0 : raw.lumber ?? 0,
      items: isPlainRecord(raw.inventory) && isPlainRecord(raw.inventory.items) ? raw.inventory.items : {},
      keyItems: [],
      materials: { filament: 20 }
    },
    treehouse: {
      stage: legacyStage,
      hasCouch: Boolean(raw.hasCouch ?? rawTreehouse.hasCouch),
      hasTV: Boolean(raw.hasTV ?? rawTreehouse.hasTV),
      hasLEDs: Boolean(raw.hasLEDs ?? rawTreehouse.hasLEDs)
    },
    coinLedger: createInitialCoinLedger(),
    printProgress: {}
  }, options);
}

const LEGACY_V0_KEYS = [
  'character',
  'activeSibling',
  'day',
  'daysLeft',
  'daysRemaining',
  'clockMinutes',
  'time',
  'energy',
  'maxEnergy',
  'fun',
  'intel',
  'strength',
  'crafting',
  'dollars',
  'bits',
  'money',
  'inventory',
  'treehouse',
  'treehouseBuildCount',
  'nails',
  'screws',
  'lumber',
  'hasCouch',
  'hasTV',
  'hasLEDs'
] as const;

function isLegacyV0Payload(parsed: Record<string, unknown>): boolean {
  if ('version' in parsed) return false;
  if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== 0) return false;
  if ('state' in parsed || 'checksum' in parsed || 'slotId' in parsed || 'savedAtUtc' in parsed) {
    return false;
  }
  return LEGACY_V0_KEYS.some((key) => Object.prototype.hasOwnProperty.call(parsed, key));
}

function buildEnvelope(
  state: GameState,
  slotId: SaveSlotId,
  savedAtUtc: string,
  options?: SaveSanitizeOptions
): SaveResult<SaveEnvelope> {
  const sanitizedRes = sanitizeGameState({ ...state, lastSavedUtc: savedAtUtc }, options);
  if (!sanitizedRes.ok || !sanitizedRes.data) {
    return {
      ok: false,
      errorCode: sanitizedRes.errorCode ?? 'INVALID_STATE',
      error: sanitizedRes.error ?? 'State failed save sanitization.'
    };
  }
  const cleanState = sanitizedRes.data;
  const payloadStr = JSON.stringify(cleanState);
  const checksum = fnv1aHex(payloadStr);
  return {
    ok: true,
    data: {
      version: SAVE_SCHEMA_VERSION,
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId,
      savedAtUtc,
      checksum,
      summary: {
        character: cleanState.character,
        day: cleanState.day,
        level: cleanState.level,
        act: cleanState.currentAct,
        dollars: cleanState.dollars,
        treehouseStage: cleanState.treehouse.stage,
        ngPlusLevel: cleanState.ngPlusLevel
      },
      state: cleanState
    }
  };
}

export function exportSave(
  state: GameState,
  slotId: SaveSlotId = 'slot_1',
  savedAtUtc = DEFAULT_SAVED_AT_UTC,
  options?: SaveSanitizeOptions
): SaveResult<string> {
  const envRes = buildEnvelope(state, slotId, savedAtUtc, options);
  if (!envRes.ok || !envRes.data) {
    return { ok: false, errorCode: envRes.errorCode, error: envRes.error };
  }
  const json = JSON.stringify(envRes.data);
  if (utf8ByteLength(json) > MAX_SAVE_BYTES) {
    return {
      ok: false,
      errorCode: 'PAYLOAD_TOO_LARGE',
      error: `Serialized save exceeds ${MAX_SAVE_BYTES} bytes.`
    };
  }
  return { ok: true, data: json };
}

export function importSave(
  rawJson: string,
  options?: SaveSanitizeOptions
): SaveResult<SaveEnvelope> {
  const parsedRes = safeParseJson(rawJson);
  if (!parsedRes.ok) {
    return { ok: false, errorCode: parsedRes.errorCode, error: parsedRes.error };
  }
  const parsed = parsedRes.data;
  if (!isPlainRecord(parsed)) {
    return { ok: false, errorCode: 'INVALID_JSON', error: 'Save data must be a JSON object.' };
  }

  // Legacy v0 detection — reject v1+ envelope shapes masquerading as v0!
  if (parsed.schemaVersion === undefined || parsed.schemaVersion === 0) {
    if (!isLegacyV0Payload(parsed)) {
      return {
        ok: false,
        errorCode: 'UNSUPPORTED_SCHEMA',
        error: 'Envelope-shaped payload cannot downgrade to legacy v0.'
      };
    }
    const migrated = migrateLegacyV0(parsed, options);
    if (!migrated.ok || !migrated.data) {
      return { ok: false, errorCode: migrated.errorCode, error: migrated.error };
    }
    return buildEnvelope(migrated.data, 'slot_1', DEFAULT_SAVED_AT_UTC, options);
  }

  if (typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion)) {
    return { ok: false, errorCode: 'UNSUPPORTED_SCHEMA', error: 'Invalid schemaVersion.' };
  }
  if (parsed.schemaVersion > SAVE_SCHEMA_VERSION || parsed.schemaVersion < 0) {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_SCHEMA',
      error: `Unsupported save schema version ${parsed.schemaVersion} (max supported: ${SAVE_SCHEMA_VERSION}).`
    };
  }
  if (parsed.version !== undefined) {
    if (
      typeof parsed.version !== 'number' ||
      !Number.isInteger(parsed.version) ||
      parsed.version < 1 ||
      parsed.version > SAVE_SCHEMA_VERSION
    ) {
      return {
        ok: false,
        errorCode: 'UNSUPPORTED_SCHEMA',
        error: `Unsupported save version ${safeDescribeValue(parsed.version)} (supported: 1..${SAVE_SCHEMA_VERSION}).`
      };
    }
    if (parsed.schemaVersion !== undefined && parsed.version !== parsed.schemaVersion) {
      return {
        ok: false,
        errorCode: 'UNSUPPORTED_SCHEMA',
        error: `Save version (${parsed.version}) does not match schemaVersion (${parsed.schemaVersion}).`
      };
    }
  }

  if (!isPlainRecord(parsed.state)) {
    return { ok: false, errorCode: 'INVALID_STATE', error: 'Envelope missing state object.' };
  }

  // REQUIRE non-empty string checksum for schemaVersion >= 1
  if (typeof parsed.checksum !== 'string' || parsed.checksum.trim().length === 0) {
    return {
      ok: false,
      errorCode: 'CORRUPT_CHECKSUM',
      error: 'Missing or invalid save checksum.'
    };
  }
  const expected = fnv1aHex(JSON.stringify(parsed.state));
  if (parsed.checksum !== expected) {
    return {
      ok: false,
      errorCode: 'CORRUPT_CHECKSUM',
      error: 'Save checksum mismatch (data corrupted or tampered).'
    };
  }

  const stateRes = sanitizeGameState(parsed.state, options);
  if (!stateRes.ok || !stateRes.data) {
    return { ok: false, errorCode: stateRes.errorCode, error: stateRes.error };
  }

  const slotId: SaveSlotId = SAVE_SLOTS.includes(parsed.slotId as SaveSlotId)
    ? (parsed.slotId as SaveSlotId)
    : 'slot_1';
  const savedAtUtc =
    typeof parsed.savedAtUtc === 'string' && parsed.savedAtUtc.trim().length > 0
      ? parsed.savedAtUtc.slice(0, 40)
      : DEFAULT_SAVED_AT_UTC;

  return buildEnvelope(stateRes.data, slotId, savedAtUtc, options);
}

export function saveToSlot(
  storage: StorageLike,
  slotId: SaveSlotId,
  state: GameState,
  savedAtUtc = DEFAULT_SAVED_AT_UTC
): SaveResult<SaveEnvelope> {
  if (!SAVE_SLOTS.includes(slotId)) {
    return { ok: false, errorCode: 'STORAGE_ERROR', error: `Invalid save slot: ${safeDescribeValue(slotId)}` };
  }
  const exported = exportSave(state, slotId, savedAtUtc);
  if (!exported.ok || !exported.data) {
    return { ok: false, errorCode: exported.errorCode, error: exported.error };
  }
  try {
    storage.setItem(slotStorageKey(slotId), exported.data);
  } catch {
    return { ok: false, errorCode: 'STORAGE_ERROR', error: 'Storage write failed (quota or disabled).' };
  }
  return importSave(exported.data);
}

export function loadFromSlot(
  storage: StorageLike,
  slotId: SaveSlotId,
  options?: SaveSanitizeOptions
): SaveResult<GameState> {
  if (!SAVE_SLOTS.includes(slotId)) {
    return { ok: false, errorCode: 'STORAGE_ERROR', error: `Invalid save slot: ${safeDescribeValue(slotId)}` };
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(slotStorageKey(slotId));
  } catch {
    return { ok: false, errorCode: 'STORAGE_ERROR', error: 'Storage read failed.' };
  }
  if (raw === null) {
    return { ok: false, errorCode: 'SLOT_EMPTY', error: `Slot "${slotId}" is empty.` };
  }
  const imported = importSave(raw, options);
  if (!imported.ok || !imported.data) {
    return { ok: false, errorCode: imported.errorCode, error: imported.error };
  }
  return { ok: true, data: imported.data.state };
}

export function listSlots(storage: StorageLike): SaveSlotSummary[] {
  return SAVE_SLOTS.map((slotId) => {
    let raw: string | null = null;
    try {
      raw = storage.getItem(slotStorageKey(slotId));
    } catch {
      return { slotId, empty: true, corrupt: true };
    }
    if (raw === null) {
      return { slotId, empty: true };
    }
    const imported = importSave(raw);
    if (!imported.ok || !imported.data) {
      return { slotId, empty: false, corrupt: true };
    }
    const env = imported.data;
    return {
      slotId,
      empty: false,
      savedAtUtc: env.savedAtUtc,
      character: env.summary.character,
      day: env.summary.day,
      level: env.summary.level,
      act: env.summary.act,
      dollars: env.summary.dollars,
      treehouseStage: env.summary.treehouseStage,
      ngPlusLevel: env.summary.ngPlusLevel,
      corrupt: false
    };
  });
}

export function deleteSlot(storage: StorageLike, slotId: SaveSlotId): SaveResult<void> {
  if (!SAVE_SLOTS.includes(slotId)) {
    return { ok: false, errorCode: 'STORAGE_ERROR', error: `Invalid save slot: ${safeDescribeValue(slotId)}` };
  }
  try {
    storage.removeItem(slotStorageKey(slotId));
    return { ok: true };
  } catch {
    return { ok: false, errorCode: 'STORAGE_ERROR', error: 'Storage remove failed.' };
  }
}
