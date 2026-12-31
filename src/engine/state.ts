import { normalizeSeed } from './rng';
import { COSMETIC_CATEGORIES, createInitialCoinLedger, isValidCosmeticId, safeDescribeValue } from './shaniCoins';
import type {
  BuffState,
  CharacterId,
  DifficultyId,
  DistrictId,
  EquippedCosmetics,
  GameState,
  InventoryState,
  MutatorId,
  StatsHistory,
  TreehouseState,
  WeatherId
} from './types';

export const ENGINE_STATE_VERSION = 1;
export const DEFAULT_START_CLOCK_MINUTES = 420; // 7:00 AM
export const DEFAULT_DAYS_LIMIT = 30;
export const SPEEDRUN_DAYS_LIMIT = 20;
export const DEFAULT_DOG_COOLDOWN_SEC = 15;
export const DEFAULT_MAX_ENERGY = 100;
export const DEFAULT_STARTING_DOLLARS = 50;
export const DEFAULT_SPAWN_X = 240;
export const DEFAULT_SPAWN_Y = 360;

export interface CharacterPreset {
  id: CharacterId;
  name: string;
  intel: number;
  strength: number;
  crafting: number;
  headTiltDeg: number;
  accentColor: string;
  maxEnergy: number;
  startingDollars: number;
}

// Equal core stat sum (20), equal starting dollars ($50), equal Shani Coin earn rate.
export const CHARACTER_PRESETS: Readonly<Record<CharacterId, CharacterPreset>> = {
  asher: {
    id: 'asher',
    name: 'Asher',
    intel: 6,
    strength: 10,
    crafting: 4,
    headTiltDeg: -3.5,
    accentColor: '#2563eb',
    maxEnergy: DEFAULT_MAX_ENERGY,
    startingDollars: DEFAULT_STARTING_DOLLARS
  },
  elliot: {
    id: 'elliot',
    name: 'Elliot',
    intel: 9,
    strength: 5,
    crafting: 6,
    headTiltDeg: 0,
    accentColor: '#dc2626',
    maxEnergy: DEFAULT_MAX_ENERGY,
    startingDollars: DEFAULT_STARTING_DOLLARS
  }
};

export interface CreateInitialStateOptions {
  difficulty?: DifficultyId;
  daysLimit?: number;
  weather?: WeatherId;
  district?: DistrictId;
  spawnX?: number;
  spawnY?: number;
  mutators?: MutatorId[];
  ngPlusLevel?: number;
  ownedCosmetics?: string[];
  equippedCosmetics?: EquippedCosmetics;
}

export function createInitialBuffs(): BuffState {
  return {
    dumplingTimer: 0,
    hasBentoBonus: false,
    maxEnergyBuffTimer: 0,
    maxEnergyBuffAmount: 0,
    saltPepperBonus: false,
    espressoFocusTimer: 0,
    dogToyCooldownMinutes: 0,
    sugarRushTimer: 0,
    foodBuffs: {}
  };
}

export function createInitialInventory(): InventoryState {
  return {
    nails: 0,
    screws: 0,
    lumber: 0,
    items: {},
    keyItems: [],
    materials: {
      filament: 20
    }
  };
}

export function createInitialTreehouse(): TreehouseState {
  return {
    stage: 0,
    hasCouch: false,
    hasTV: false,
    hasLEDs: false,
    hasCableClips: false,
    hasAmsRiser: false,
    hasA1MiniDesk: false,
    ledTheme: 'default_warm',
    posterIds: [],
    decorIds: [],
    fireDamageActive: false,
    evilHamburgerPart1Triggered: false,
    evilHamburgerPart1Defeated: false,
    evilHamburgerPart2Triggered: false,
    evilHamburgerPart2Defeated: false
  };
}

export function createInitialStatsHistory(): StatsHistory {
  return {
    totalDollarsEarned: 0,
    totalDollarsSpent: 0,
    totalEnergySpent: 0,
    totalMinutesElapsed: 0,
    totalPlaySeconds: 0,
    totalMinigamesPlayed: 0,
    totalBattlesWon: 0,
    totalBattlesLost: 0,
    totalPrintsSucceeded: 0,
    totalPrintsFailed: 0,
    totalDogEncounters: 0,
    totalDogToysUsed: 0,
    totalChurchVisits: 0,
    totalSleeps: 0,
    totalMealsEaten: 0,
    totalFastTravels: 0,
    totalDamageDealt: 0,
    bestBasketballScore: 0,
    runsCompleted: 0,
    wrappedTitlesEarned: []
  };
}

export function createInitialState(
  character: CharacterId,
  seed: number | string,
  options: CreateInitialStateOptions = {}
): GameState {
  const preset = CHARACTER_PRESETS[character];
  const mutators = options.mutators ? Array.from(new Set(options.mutators)) : [];
  const defaultLimit = mutators.includes('speedrun_20_days')
    ? SPEEDRUN_DAYS_LIMIT
    : DEFAULT_DAYS_LIMIT;
  const daysLimit = Math.max(1, Math.min(365, Math.trunc(options.daysLimit ?? defaultLimit)));

  const ownedCosmetics = (options.ownedCosmetics ?? []).filter(isValidCosmeticId);
  const ownedSet = new Set(ownedCosmetics);
  const equippedCosmetics: EquippedCosmetics = {};
  if (options.equippedCosmetics) {
    for (const [category, cosmeticId] of Object.entries(options.equippedCosmetics)) {
      if (cosmeticId === null) {
        equippedCosmetics[category as keyof EquippedCosmetics] = null;
      } else if (typeof cosmeticId === 'string' && isValidCosmeticId(cosmeticId) && ownedSet.has(cosmeticId)) {
        equippedCosmetics[category as keyof EquippedCosmetics] = cosmeticId;
      }
    }
  }

  return {
    version: ENGINE_STATE_VERSION,
    seed: normalizeSeed(seed),
    character,
    activeSibling: character,
    difficulty: options.difficulty ?? 'classic',
    mode: 'playing',
    day: 1,
    daysLimit,
    clockMinutes: DEFAULT_START_CLOCK_MINUTES,
    weather: options.weather ?? 'sunny',
    energy: preset.maxEnergy,
    maxEnergy: preset.maxEnergy,
    fun: 0,
    intel: preset.intel,
    strength: preset.strength,
    crafting: preset.crafting,
    dollars: preset.startingDollars,
    xp: 0,
    level: 1,
    skillPoints: 0,
    unlockedSkills: [],
    district: options.district ?? 'home',
    x: options.spawnX ?? DEFAULT_SPAWN_X,
    y: options.spawnY ?? DEFAULT_SPAWN_Y,
    facing: 'down',
    nearbyNpcId: null,
    nearbyZoneId: null,
    companion: null,
    buffs: createInitialBuffs(),
    inventory: createInitialInventory(),
    treehouse: createInitialTreehouse(),
    currentAct: 1,
    completedActs: [],
    flags: {},
    quests: {},
    dailyBounties: [],
    collectibles: [],
    foodRatings: [],
    printsCompleted: [],
    printProgress: {},
    achievements: [],
    equippedCosmetics,
    ownedCosmetics,
    ngPlusLevel: Math.max(0, Math.trunc(options.ngPlusLevel ?? 0)),
    mutators,
    statsHistory: createInitialStatsHistory(),
    coinLedger: createInitialCoinLedger(),
    dogCooldownSec: DEFAULT_DOG_COOLDOWN_SEC,
    daysBlackedOut: 0,
    visitedZones: [],
    talkedNpcs: [],
    defeatedEnemies: [],
    completedMinigames: [],
    activeBattle: null,
    activeMinigame: null
  };
}

function deepCloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepCloneValue(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = deepCloneValue(v);
  }
  return out as T;
}

export function cloneState(state: GameState): GameState {
  return deepCloneValue(state);
}

export interface StateValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateGameState(state: unknown): StateValidationResult {
  const errors: string[] = [];
  if (typeof state !== 'object' || state === null || Array.isArray(state)) {
    return { valid: false, errors: ['State must be a non-null object'] };
  }
  const s = state as Partial<GameState>;

  if (typeof s.version !== 'number' || !Number.isInteger(s.version) || s.version < 1) {
    errors.push('Invalid state.version');
  }
  if (s.character !== 'asher' && s.character !== 'elliot') {
    errors.push('Invalid state.character');
  }
  if (s.activeSibling !== 'asher' && s.activeSibling !== 'elliot') {
    errors.push('Invalid state.activeSibling');
  }
  if (typeof s.day !== 'number' || !Number.isInteger(s.day) || s.day < 1) {
    errors.push('Invalid state.day');
  }
  if (typeof s.daysLimit !== 'number' || !Number.isInteger(s.daysLimit) || s.daysLimit < 1) {
    errors.push('Invalid state.daysLimit');
  }
  if (
    typeof s.clockMinutes !== 'number' ||
    !Number.isFinite(s.clockMinutes) ||
    s.clockMinutes < 0 ||
    s.clockMinutes >= 1440
  ) {
    errors.push('state.clockMinutes must be in [0, 1439]');
  }
  if (typeof s.energy !== 'number' || !Number.isFinite(s.energy) || s.energy < 0) {
    errors.push('Invalid state.energy');
  }
  if (typeof s.maxEnergy !== 'number' || !Number.isFinite(s.maxEnergy) || s.maxEnergy < 10) {
    errors.push('Invalid state.maxEnergy');
  }
  if (typeof s.fun !== 'number' || !Number.isFinite(s.fun) || s.fun < -100 || s.fun > 100) {
    errors.push('state.fun must be clamped in [-100, 100]');
  }
  for (const key of ['intel', 'strength', 'crafting', 'dollars', 'xp'] as const) {
    const val = s[key];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
      errors.push(`Invalid state.${key}`);
    }
  }
  if (typeof s.level !== 'number' || !Number.isInteger(s.level) || s.level < 1 || s.level > 30) {
    errors.push('state.level must be in [1, 30]');
  }
  if (!s.buffs || typeof s.buffs !== 'object') {
    errors.push('Missing state.buffs');
  }
  if (!s.inventory || typeof s.inventory !== 'object') {
    errors.push('Missing state.inventory');
  }
  if (!s.treehouse || typeof s.treehouse !== 'object') {
    errors.push('Missing state.treehouse');
  } else if (
    typeof s.treehouse.stage !== 'number' ||
    !Number.isInteger(s.treehouse.stage) ||
    s.treehouse.stage < 0 ||
    s.treehouse.stage > 10
  ) {
    errors.push('state.treehouse.stage must be integer in [0, 10]');
  }
  if (!s.coinLedger || typeof s.coinLedger !== 'object') {
    errors.push('Missing state.coinLedger');
  }
  if (!s.printProgress || typeof s.printProgress !== 'object') {
    errors.push('Missing state.printProgress');
  }
  const ownedSet = new Set<string>();
  if (!Array.isArray(s.ownedCosmetics)) {
    errors.push('state.ownedCosmetics must be an array');
  } else {
    for (const id of s.ownedCosmetics) {
      if (!isValidCosmeticId(id)) {
        errors.push(`Invalid cosmetic id in ownedCosmetics: ${safeDescribeValue(id)}`);
      } else {
        ownedSet.add(id);
      }
    }
  }
  if (
    s.equippedCosmetics === null ||
    typeof s.equippedCosmetics !== 'object' ||
    Array.isArray(s.equippedCosmetics)
  ) {
    errors.push('state.equippedCosmetics must be an object');
  } else {
    for (const [category, id] of Object.entries(s.equippedCosmetics)) {
      if (!(COSMETIC_CATEGORIES as readonly string[]).includes(category)) {
        errors.push(`Invalid cosmetic category in equippedCosmetics: ${safeDescribeValue(category)}`);
      } else if (id !== null && id !== undefined) {
        if (!isValidCosmeticId(id)) {
          errors.push(`Invalid cosmetic id in equippedCosmetics.${category}: ${safeDescribeValue(id)}`);
        } else if (!ownedSet.has(id)) {
          errors.push(`Unowned cosmetic in equippedCosmetics.${category}: ${safeDescribeValue(id)}`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
