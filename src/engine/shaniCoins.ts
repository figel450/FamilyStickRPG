import type {
  AchievementTier,
  CosmeticCategory,
  CosmeticItem,
  ShaniCoinCategory,
  ShaniCoinEvent,
  ShaniCoinLedger,
  StoryAct
} from './types';

export const COSMETIC_CATEGORIES: readonly CosmeticCategory[] = [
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
] as const;

export const ALLOWED_COSMETIC_KEYS: readonly string[] = [
  'id',
  'name',
  'category',
  'price',
  'description',
  'previewToken',
  'gameplayEffect'
] as const;

const KNOWN_FORBIDDEN_KEYS = new Set<string>([
  'statBonus',
  'statBonuses',
  'energyBonus',
  'energyRestore',
  'maxEnergyBonus',
  'damageBonus',
  'damageMultiplier',
  'defenseBonus',
  'xpMultiplier',
  'xpBonus',
  'speedBonus',
  'speedMultiplier',
  'oddsBonus',
  'printOddsBonus',
  'moneyBonus',
  'dollarsBonus',
  'funBonus',
  'revive',
  'extraLife',
  'powerup',
  'buff',
  'buffs',
  'effect',
  'effects',
  'stats',
  'unlockSkip',
  'skipAct',
  'gameplayBonus',
  'gameplayAdvantage',
  'payToWin',
  'combatBonus',
  'cooldownReduction'
]);

export const COSMETIC_ID_REGEX = /^cosmetic_(?=.*[a-z0-9])[a-z0-9_]+$/;
export const PREVIEW_TOKEN_REGEX = /^[a-z0-9_-]{1,64}$/;
export const UTC_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
export const EVENT_ID_REGEX = /^[a-zA-Z0-9_:-]{1,120}$/;
export const CONTROL_OR_BIDI_REGEX = /[\x00-\x1f\x7f\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;

export const MAX_COSMETIC_ID_LENGTH = 64;
export const MIN_COSMETIC_PRICE = 1;
export const MAX_COSMETIC_PRICE = 10_000;
export const MAX_PROCESSED_EVENT_IDS = 2_000;

export function safeDescribeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  const t = typeof value;
  if (t === 'string') return value as string;
  if (t === 'number' || t === 'boolean' || t === 'bigint') return String(value);
  if (t === 'symbol') return (value as symbol).toString();
  if (t === 'function') return '[function]';
  try {
    return Object.prototype.toString.call(value);
  } catch {
    return '[object]';
  }
}

function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function readOwnDataProp(
  obj: object,
  key: string
): { present: boolean; isAccessor: boolean; value: unknown; error?: string } {
  try {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { present: false, isAccessor: false, value: undefined };
    if (desc.get !== undefined || desc.set !== undefined) {
      return { present: true, isAccessor: true, value: undefined };
    }
    return { present: true, isAccessor: false, value: desc.value };
  } catch {
    return { present: true, isAccessor: true, value: undefined, error: `Failed to inspect property "${key}"` };
  }
}

// --- Single source of truth for ALL Shani Coin rewards ---
// Target 5h campaign run budget: strictly inside [700, 950] SC, identical for Asher & Elliot.
export const ACT_COIN_REWARDS: Readonly<Record<StoryAct, number>> = {
  1: 40,
  2: 55,
  3: 70,
  4: 85,
  5: 100
}; // Sum = 350

export const MAIN_QUEST_COINS = 4; // 25 x 4 = 100
export const SIDE_QUEST_COINS = 5; // 20 x 5 = 100

export type BossCoinId =
  | 'supreme_court_1'
  | 'supreme_court_2'
  | 'evil_hamburger_part1'
  | 'evil_hamburger_part2';

export const BOSS_COIN_REWARDS: Readonly<Record<BossCoinId, number>> = {
  supreme_court_1: 15,
  supreme_court_2: 15,
  evil_hamburger_part1: 25,
  evil_hamburger_part2: 35
}; // Sum = 90

export type CollectibleCoinKind = 'postcard' | 'food_rating' | 'print_3d';

export const COLLECTIBLE_COIN_REWARDS: Readonly<Record<CollectibleCoinKind, number>> = {
  postcard: 4, // 12 x 4 = 48
  food_rating: 3, // 15 x 3 = 45
  print_3d: 4 // 10 x 4 = 40
}; // Sum = 133

export const MINIGAME_FIRST_CLEAR_COINS = 2; // 12 x 2 = 24

// Pure mirror of src/content/districts.ts CANONICAL_MINIGAME_IDS (keeps src/engine/ free of src/content/ imports)
export const CANONICAL_MINIGAME_IDS: readonly string[] = [
  'basketball',
  'dog_chase',
  'target_math',
  'home_depot_shift',
  'burger_tour',
  'slurpee_run',
  'print_lab',
  'circuit_puzzle',
  'supreme_court',
  'fire_rescue',
  'park_games',
  'retro_doom_egg'
] as const;

export const CANONICAL_MINIGAME_ID_SET: ReadonlySet<string> = new Set(CANONICAL_MINIGAME_IDS);

export const ACHIEVEMENT_COIN_REWARDS: Readonly<Record<AchievementTier, number>> = {
  bronze: 2, // 10 x 2 = 20
  silver: 3, // 12 x 3 = 36
  gold: 5 // 8 x 5 = 40
}; // Sum = 96

export const DAILY_BONUS_COINS = 25;
export const DAILY_BOUNTY_COINS = 10;
export const MAX_DAILY_BOUNTIES_PER_DAY = 3;
export const MAX_DAILY_BOUNTY_COINS_PER_DAY = 30;
export const NG_PLUS_CLEAR_COINS = 100;
export const MAX_NG_PLUS_REWARD_TIER = 99;

export const CAMPAIGN_BUDGET_MIN = 700;
export const CAMPAIGN_BUDGET_MAX = 950;

export const CATEGORY_MAX_AMOUNT: Readonly<Record<ShaniCoinCategory, number>> = {
  act: 100,
  quest: 5,
  boss: 35,
  daily: 25,
  achievement: 5,
  collectible: 4,
  minigame: 2,
  ngplus: 100
};

export interface CampaignBudgetCounts {
  mainQuests?: number;
  sideQuests?: number;
  postcards?: number;
  foodRatings?: number;
  prints3d?: number;
  minigames?: number;
  bronzeAchievements?: number;
  silverAchievements?: number;
  goldAchievements?: number;
  includeDayOneBonus?: boolean;
  dayOneBounties?: number;
}

export interface CampaignBudgetBreakdown {
  acts: number;
  mainQuests: number;
  sideQuests: number;
  bosses: number;
  collectibles: number;
  minigames: number;
  achievements: number;
  campaignSubtotal: number;
  dailyBonus: number;
  dailyBounties: number;
  total: number;
}

export function calculateCampaignBudget(counts: CampaignBudgetCounts = {}): CampaignBudgetBreakdown {
  const mainQuestsCount = counts.mainQuests ?? 25;
  const sideQuestsCount = counts.sideQuests ?? 20;
  const postcardsCount = counts.postcards ?? 12;
  const foodRatingsCount = counts.foodRatings ?? 15;
  const prints3dCount = counts.prints3d ?? 10;
  const minigamesCount = counts.minigames ?? 12;
  const bronzeCount = counts.bronzeAchievements ?? 10;
  const silverCount = counts.silverAchievements ?? 12;
  const goldCount = counts.goldAchievements ?? 8;
  const includeDayOneBonus = counts.includeDayOneBonus ?? true;
  const dayOneBountiesCount = Math.max(
    0,
    Math.min(MAX_DAILY_BOUNTIES_PER_DAY, counts.dayOneBounties ?? MAX_DAILY_BOUNTIES_PER_DAY)
  );

  const acts =
    ACT_COIN_REWARDS[1] +
    ACT_COIN_REWARDS[2] +
    ACT_COIN_REWARDS[3] +
    ACT_COIN_REWARDS[4] +
    ACT_COIN_REWARDS[5];
  const mainQuests = mainQuestsCount * MAIN_QUEST_COINS;
  const sideQuests = sideQuestsCount * SIDE_QUEST_COINS;
  const bosses =
    BOSS_COIN_REWARDS.supreme_court_1 +
    BOSS_COIN_REWARDS.supreme_court_2 +
    BOSS_COIN_REWARDS.evil_hamburger_part1 +
    BOSS_COIN_REWARDS.evil_hamburger_part2;
  const collectibles =
    postcardsCount * COLLECTIBLE_COIN_REWARDS.postcard +
    foodRatingsCount * COLLECTIBLE_COIN_REWARDS.food_rating +
    prints3dCount * COLLECTIBLE_COIN_REWARDS.print_3d;
  const minigames = minigamesCount * MINIGAME_FIRST_CLEAR_COINS;
  const achievements =
    bronzeCount * ACHIEVEMENT_COIN_REWARDS.bronze +
    silverCount * ACHIEVEMENT_COIN_REWARDS.silver +
    goldCount * ACHIEVEMENT_COIN_REWARDS.gold;
  const campaignSubtotal = acts + mainQuests + sideQuests + bosses + collectibles + minigames + achievements;
  const dailyBonus = includeDayOneBonus ? DAILY_BONUS_COINS : 0;
  const dailyBounties = dayOneBountiesCount * DAILY_BOUNTY_COINS;

  return {
    acts,
    mainQuests,
    sideQuests,
    bosses,
    collectibles,
    minigames,
    achievements,
    campaignSubtotal,
    dailyBonus,
    dailyBounties,
    total: campaignSubtotal + dailyBonus + dailyBounties
  };
}

// --- Deterministic event builders (ZERO character parameter -> strictly equal sibling earn rate) ---

function sanitizeIdPart(raw: string): string {
  if (typeof raw !== 'string') {
    throw new RangeError('Coin event ID part must be a string');
  }
  const trimmed = raw.trim();
  const cleaned = trimmed.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (trimmed.length === 0 || !/[a-z0-9]/.test(cleaned)) {
    throw new RangeError('Coin event ID part must contain alphanumeric characters');
  }
  if (cleaned === raw && cleaned.length <= 64) {
    return cleaned;
  }
  // Append deterministic hash when sanitization or truncation altered raw input to prevent collisions
  const hash = fnv1a32Hex(raw);
  const maxPrefix = 64 - 1 - hash.length;
  return `${cleaned.slice(0, maxPrefix)}_${hash}`;
}

export function getActCoinEvent(act: StoryAct): ShaniCoinEvent {
  if (
    typeof act !== 'number' ||
    !Number.isInteger(act) ||
    !Object.prototype.hasOwnProperty.call(ACT_COIN_REWARDS, act)
  ) {
    throw new RangeError(`Invalid story act for coin event: ${safeDescribeValue(act)}`);
  }
  return {
    eventId: `act_complete_${act}`,
    amount: ACT_COIN_REWARDS[act],
    reason: `Completed Act ${act}`,
    category: 'act'
  };
}

const QUEST_COIN_REWARDS: Readonly<Record<'main' | 'side', number>> = {
  main: MAIN_QUEST_COINS,
  side: SIDE_QUEST_COINS
};

export function getQuestCoinEvent(kind: 'main' | 'side', questId: string): ShaniCoinEvent {
  if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(QUEST_COIN_REWARDS, kind)) {
    throw new RangeError(`Invalid quest kind for coin event: ${safeDescribeValue(kind)}`);
  }
  const safeId = sanitizeIdPart(questId);
  return {
    eventId: `quest_${kind}_${safeId}`,
    amount: QUEST_COIN_REWARDS[kind],
    reason: `Completed ${kind} quest: ${safeId}`,
    category: 'quest'
  };
}

export function getBossCoinEvent(bossCoinId: BossCoinId): ShaniCoinEvent {
  if (
    typeof bossCoinId !== 'string' ||
    !Object.prototype.hasOwnProperty.call(BOSS_COIN_REWARDS, bossCoinId)
  ) {
    throw new RangeError(`Invalid bossCoinId for coin event: ${safeDescribeValue(bossCoinId)}`);
  }
  return {
    eventId: `boss_clear_${bossCoinId}`,
    amount: BOSS_COIN_REWARDS[bossCoinId],
    reason: `Defeated boss: ${bossCoinId}`,
    category: 'boss'
  };
}

export function getCollectibleCoinEvent(kind: CollectibleCoinKind, id: string): ShaniCoinEvent {
  if (
    typeof kind !== 'string' ||
    !Object.prototype.hasOwnProperty.call(COLLECTIBLE_COIN_REWARDS, kind)
  ) {
    throw new RangeError(`Invalid collectible kind for coin event: ${safeDescribeValue(kind)}`);
  }
  const safeId = sanitizeIdPart(id);
  return {
    eventId: `collectible_${kind}_${safeId}`,
    amount: COLLECTIBLE_COIN_REWARDS[kind],
    reason: `Unlocked ${kind}: ${safeId}`,
    category: 'collectible'
  };
}

export function getMinigameFirstClearCoinEvent(minigameId: string): ShaniCoinEvent {
  const safeId = sanitizeIdPart(minigameId);
  return {
    eventId: `minigame_first_${safeId}`,
    amount: MINIGAME_FIRST_CLEAR_COINS,
    reason: `First clear of minigame: ${safeId}`,
    category: 'minigame'
  };
}

export function getAchievementCoinEvent(tier: AchievementTier, achievementId: string): ShaniCoinEvent {
  if (
    typeof tier !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ACHIEVEMENT_COIN_REWARDS, tier)
  ) {
    throw new RangeError(`Invalid achievement tier for coin event: ${safeDescribeValue(tier)}`);
  }
  const safeId = sanitizeIdPart(achievementId);
  return {
    eventId: `achievement_${tier}_${safeId}`,
    amount: ACHIEVEMENT_COIN_REWARDS[tier],
    reason: `Achievement (${tier}): ${safeId}`,
    category: 'achievement'
  };
}

export function getDailyBonusCoinEvent(utcDate: string): ShaniCoinEvent {
  if (!isValidUtcDate(utcDate)) {
    throw new Error(`Invalid UTC date for daily bonus: ${safeDescribeValue(utcDate)}`);
  }
  return {
    eventId: `daily_bonus_${utcDate}`,
    amount: DAILY_BONUS_COINS,
    reason: `Daily login bonus (${utcDate})`,
    category: 'daily'
  };
}

export function getDailyBountyCoinEvent(utcDate: string, bountyId: string): ShaniCoinEvent {
  if (!isValidUtcDate(utcDate)) {
    throw new Error(`Invalid UTC date for daily bounty: ${safeDescribeValue(utcDate)}`);
  }
  const safeId = sanitizeIdPart(bountyId);
  return {
    eventId: `daily_bounty_${utcDate}_${safeId}`,
    amount: DAILY_BOUNTY_COINS,
    reason: `Daily bounty (${utcDate}): ${safeId}`,
    category: 'daily'
  };
}

export function getNgPlusClearCoinEvent(tier: number): ShaniCoinEvent {
  if (typeof tier !== 'number' || !Number.isInteger(tier) || tier < 1 || tier > MAX_NG_PLUS_REWARD_TIER) {
    throw new RangeError(`NG+ tier must be an integer between 1 and ${MAX_NG_PLUS_REWARD_TIER}`);
  }
  return {
    eventId: `ngplus_clear_${tier}`,
    amount: NG_PLUS_CLEAR_COINS,
    reason: `Cleared New Game+ Tier ${tier}`,
    category: 'ngplus'
  };
}

// --- UTC date helpers (pure — callers inject Date or explicit YYYY-MM-DD when headless) ---

export function formatUtcDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidUtcDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = UTC_DATE_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2020 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= daysInMonth;
}

export function createInitialCoinLedger(): ShaniCoinLedger {
  return {
    processedEventIds: [],
    dailyBonusDates: [],
    dailyBountyCounts: {},
    dailyBountyCoins: {},
    lastSeenUtcDate: '',
    totalEarned: 0
  };
}

export interface CoinValidationResult {
  valid: boolean;
  error?: string;
  snapshot?: Readonly<ShaniCoinEvent>;
}

export function validateShaniCoinEvent(event: unknown): CoinValidationResult {
  if (typeof event !== 'object' || event === null || Array.isArray(event)) {
    return { valid: false, error: 'Coin event must be a plain object' };
  }
  const obj = event as object;
  const eventIdProp = readOwnDataProp(obj, 'eventId');
  const amountProp = readOwnDataProp(obj, 'amount');
  const reasonProp = readOwnDataProp(obj, 'reason');
  const categoryProp = readOwnDataProp(obj, 'category');

  if (eventIdProp.isAccessor || amountProp.isAccessor || reasonProp.isAccessor || categoryProp.isAccessor) {
    return { valid: false, error: 'Coin event properties must be plain own data properties (no accessors)' };
  }

  const eventId = eventIdProp.value;
  const amount = amountProp.value;
  const reason = reasonProp.value;
  const category = categoryProp.value;

  if (typeof eventId !== 'string' || !EVENT_ID_REGEX.test(eventId)) {
    return { valid: false, error: 'Invalid coin eventId' };
  }
  if (typeof category !== 'string' || !Object.prototype.hasOwnProperty.call(CATEGORY_MAX_AMOUNT, category)) {
    return { valid: false, error: `Unknown coin category: ${safeDescribeValue(category)}` };
  }
  const typedCategory = category as ShaniCoinCategory;

  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
    return { valid: false, error: 'Coin amount must be a positive integer' };
  }
  if (amount > CATEGORY_MAX_AMOUNT[typedCategory]) {
    return {
      valid: false,
      error: `Coin amount ${amount} exceeds cap ${CATEGORY_MAX_AMOUNT[typedCategory]} for category ${typedCategory}`
    };
  }
  if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 160) {
    return { valid: false, error: 'Coin event reason must be a non-empty string <= 160 chars' };
  }
  if (CONTROL_OR_BIDI_REGEX.test(reason)) {
    return { valid: false, error: 'Coin event reason contains control or bidi characters' };
  }

  // Block cross-category daily_ prefix poisoning
  if (typedCategory !== 'daily' && eventId.startsWith('daily_')) {
    return { valid: false, error: 'Non-daily coin events cannot use the daily_ eventId prefix' };
  }

  if (typedCategory === 'ngplus') {
    const match = /^ngplus_clear_([1-9]\d?)$/.exec(eventId);
    if (!match) {
      return { valid: false, error: 'NG+ eventId must match canonical ngplus_clear_<1-99>' };
    }
    const tier = Number(match[1]);
    if (!Number.isInteger(tier) || tier < 1 || tier > MAX_NG_PLUS_REWARD_TIER) {
      return { valid: false, error: `NG+ tier out of range (1..${MAX_NG_PLUS_REWARD_TIER})` };
    }
    if (amount !== NG_PLUS_CLEAR_COINS) {
      return { valid: false, error: `NG+ coin reward must equal ${NG_PLUS_CLEAR_COINS}` };
    }
  }

  if (typedCategory === 'act') {
    const match = /^act_complete_([1-5])$/.exec(eventId);
    if (!match) {
      return { valid: false, error: 'Act eventId must match act_complete_<1-5>' };
    }
    const act = Number(match[1]) as StoryAct;
    if (amount !== ACT_COIN_REWARDS[act]) {
      return { valid: false, error: `Act ${act} reward must equal ${ACT_COIN_REWARDS[act]}` };
    }
  }

  if (typedCategory === 'boss') {
    const match = /^boss_clear_(supreme_court_1|supreme_court_2|evil_hamburger_part1|evil_hamburger_part2)$/.exec(eventId);
    if (!match) {
      return { valid: false, error: 'Boss eventId must match a known boss reward ID' };
    }
    const bossId = match[1] as BossCoinId;
    if (amount !== BOSS_COIN_REWARDS[bossId]) {
      return { valid: false, error: `Boss ${bossId} reward must equal ${BOSS_COIN_REWARDS[bossId]}` };
    }
  }

  if (typedCategory === 'quest') {
    const match = /^quest_(main|side)_(?=.*[a-z0-9])[a-z0-9_]+$/.exec(eventId);
    if (!match) {
      return { valid: false, error: 'Quest eventId must match quest_(main|side)_<id>' };
    }
    const expected = match[1] === 'main' ? MAIN_QUEST_COINS : SIDE_QUEST_COINS;
    if (amount !== expected) {
      return { valid: false, error: `${match[1]} quest reward must equal ${expected}` };
    }
  }

  if (typedCategory === 'collectible') {
    const match = /^collectible_(postcard|food_rating|print_3d)_(?=.*[a-z0-9])[a-z0-9_]+$/.exec(eventId);
    if (!match) {
      return { valid: false, error: 'Collectible eventId must match collectible_(postcard|food_rating|print_3d)_<id>' };
    }
    const kind = match[1] as CollectibleCoinKind;
    if (amount !== COLLECTIBLE_COIN_REWARDS[kind]) {
      return { valid: false, error: `Collectible ${kind} reward must equal ${COLLECTIBLE_COIN_REWARDS[kind]}` };
    }
  }

  if (typedCategory === 'minigame') {
    const match = /^minigame_first_([a-z0-9_]+)$/.exec(eventId);
    if (!match || !CANONICAL_MINIGAME_ID_SET.has(match[1]!)) {
      return { valid: false, error: 'Minigame eventId must match minigame_first_<canonicalId>' };
    }
    if (amount !== MINIGAME_FIRST_CLEAR_COINS) {
      return { valid: false, error: `Minigame first-clear reward must equal ${MINIGAME_FIRST_CLEAR_COINS}` };
    }
  }

  if (typedCategory === 'achievement') {
    const match = /^achievement_(bronze|silver|gold)_(?=.*[a-z0-9])[a-z0-9_]+$/.exec(eventId);
    if (!match) {
      return { valid: false, error: 'Achievement eventId must match achievement_(bronze|silver|gold)_<id>' };
    }
    const tier = match[1] as AchievementTier;
    if (amount !== ACHIEVEMENT_COIN_REWARDS[tier]) {
      return { valid: false, error: `Achievement ${tier} reward must equal ${ACHIEVEMENT_COIN_REWARDS[tier]}` };
    }
  }

  if (typedCategory === 'daily') {
    const isBonus = /^daily_bonus_(\d{4}-\d{2}-\d{2})$/.exec(eventId);
    const isBounty = /^daily_bounty_(\d{4}-\d{2}-\d{2})_(?=.*[a-z0-9])[a-z0-9_-]+$/.exec(eventId);
    if (!isBonus && !isBounty) {
      return { valid: false, error: 'Daily eventId must match daily_bonus_<date> or daily_bounty_<date>_<id>' };
    }
    if (isBonus) {
      if (!isValidUtcDate(isBonus[1])) {
        return { valid: false, error: 'Invalid date in daily_bonus eventId' };
      }
      if (amount !== DAILY_BONUS_COINS) {
        return { valid: false, error: `Daily bonus must equal ${DAILY_BONUS_COINS}` };
      }
    }
    if (isBounty) {
      if (!isValidUtcDate(isBounty[1])) {
        return { valid: false, error: 'Invalid date in daily_bounty eventId' };
      }
      if (amount !== DAILY_BOUNTY_COINS) {
        return { valid: false, error: `Daily bounty must equal ${DAILY_BOUNTY_COINS}` };
      }
    }
  }

  return {
    valid: true,
    snapshot: Object.freeze({ eventId, amount, reason, category: typedCategory })
  };
}

export interface ApplyCoinEventResult {
  applied: boolean;
  ledger: ShaniCoinLedger;
  reason?: string;
}

export function extractDailyEventDate(eventId: string): string | null {
  const bonusMatch = /^daily_bonus_(\d{4}-\d{2}-\d{2})$/.exec(eventId);
  if (bonusMatch) return bonusMatch[1] ?? null;
  const bountyMatch = /^daily_bounty_(\d{4}-\d{2}-\d{2})_/.exec(eventId);
  if (bountyMatch) return bountyMatch[1] ?? null;
  return null;
}

export function pruneLedgerEventIds(ids: string[], activeDate: string): string[] {
  if (ids.length <= MAX_PROCESSED_EVENT_IDS) return ids;
  // Evict ONLY expired daily_* IDs so permanent campaign milestones are never lost!
  const result = ids.slice();
  let i = 0;
  while (result.length > MAX_PROCESSED_EVENT_IDS && i < result.length) {
    const id = result[i]!;
    const dailyDate = extractDailyEventDate(id);
    if (dailyDate !== null && dailyDate < activeDate) {
      result.splice(i, 1);
    } else {
      i += 1;
    }
  }
  return result;
}

export function applyShaniCoinEvent(
  ledger: ShaniCoinLedger,
  event: ShaniCoinEvent,
  utcDate?: string
): ApplyCoinEventResult {
  const validation = validateShaniCoinEvent(event);
  if (!validation.valid || !validation.snapshot) {
    return { applied: false, ledger, reason: validation.error };
  }
  const snap = validation.snapshot;

  if (ledger.processedEventIds.includes(snap.eventId)) {
    return { applied: false, ledger, reason: 'Duplicate eventId already processed' };
  }

  const effectiveDate = utcDate && isValidUtcDate(utcDate) ? utcDate : ledger.lastSeenUtcDate;
  let nextLastSeen = ledger.lastSeenUtcDate;
  const nextDailyBonusDates = ledger.dailyBonusDates.slice();
  const nextDailyBountyCounts: Record<string, number> = { ...ledger.dailyBountyCounts };
  const nextDailyBountyCoins: Record<string, number> = { ...ledger.dailyBountyCoins };

  if (snap.category === 'daily') {
    if (!utcDate || !isValidUtcDate(utcDate)) {
      return { applied: false, ledger, reason: 'Valid utcDate is required for daily coin events' };
    }
    // Strict clock-rollback defense
    if (ledger.lastSeenUtcDate && utcDate < ledger.lastSeenUtcDate) {
      return { applied: false, ledger, reason: 'Clock rollback detected; daily reward rejected' };
    }
    const eventDate = extractDailyEventDate(snap.eventId);
    if (eventDate !== utcDate) {
      return { applied: false, ledger, reason: 'Daily eventId date does not match provided utcDate' };
    }

    if (snap.eventId.startsWith('daily_bonus_')) {
      if (nextDailyBonusDates.includes(utcDate)) {
        return { applied: false, ledger, reason: 'Daily bonus already claimed for this UTC date' };
      }
      nextDailyBonusDates.push(utcDate);
    } else if (snap.eventId.startsWith('daily_bounty_')) {
      const count = nextDailyBountyCounts[utcDate] ?? 0;
      const coins = nextDailyBountyCoins[utcDate] ?? 0;
      if (count >= MAX_DAILY_BOUNTIES_PER_DAY) {
        return {
          applied: false,
          ledger,
          reason: `Daily bounty cap (${MAX_DAILY_BOUNTIES_PER_DAY}/day) reached`
        };
      }
      if (coins + snap.amount > MAX_DAILY_BOUNTY_COINS_PER_DAY) {
        return {
          applied: false,
          ledger,
          reason: `Daily bounty coin cap (${MAX_DAILY_BOUNTY_COINS_PER_DAY}/day) reached`
        };
      }
      nextDailyBountyCounts[utcDate] = count + 1;
      nextDailyBountyCoins[utcDate] = coins + snap.amount;
    }

    if (!nextLastSeen || utcDate > nextLastSeen) {
      nextLastSeen = utcDate;
    }
  } else if (utcDate && isValidUtcDate(utcDate) && (!nextLastSeen || utcDate > nextLastSeen)) {
    nextLastSeen = utcDate;
  }

  const nextProcessed = pruneLedgerEventIds(
    [...ledger.processedEventIds, snap.eventId],
    nextLastSeen || effectiveDate
  );

  return {
    applied: true,
    ledger: {
      processedEventIds: nextProcessed,
      dailyBonusDates: nextDailyBonusDates,
      dailyBountyCounts: nextDailyBountyCounts,
      dailyBountyCoins: nextDailyBountyCoins,
      lastSeenUtcDate: nextLastSeen,
      totalEarned: ledger.totalEarned + snap.amount
    }
  };
}

// --- HARD COSMETICS-ONLY VALIDATOR ---

export interface CosmeticValidationResult {
  valid: boolean;
  errors: string[];
}

export interface CosmeticSanitizeResult extends CosmeticValidationResult {
  item?: Readonly<CosmeticItem>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  try {
    const proto = Object.getPrototypeOf(value) as unknown;
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

export function isValidCosmeticId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= MAX_COSMETIC_ID_LENGTH && COSMETIC_ID_REGEX.test(id);
}

/**
 * Validates and snapshots a cosmetic item into a frozen plain object by reading
 * each own property descriptor ONCE (zero Proxy `get` trap invocation, zero TOCTOU).
 */
export function sanitizeCosmeticItem(item: unknown): CosmeticSanitizeResult {
  const errors: string[] = [];

  if (!isPlainObject(item)) {
    return {
      valid: false,
      errors: ['Cosmetic item must be a plain object with Object.prototype or null prototype']
    };
  }

  const allowedSet = new Set<string>(ALLOWED_COSMETIC_KEYS);
  const snapshot: Record<string, unknown> = Object.create(null);
  let sawAccessor = false;

  try {
    const symbolKeys = Object.getOwnPropertySymbols(item);
    if (symbolKeys.length > 0) {
      errors.push(`Symbol properties are forbidden on cosmetic items (${symbolKeys.length} found)`);
    }

    const ownKeys = Object.getOwnPropertyNames(item);
    for (const key of ownKeys) {
      const desc = Object.getOwnPropertyDescriptor(item, key);
      if (!desc) continue;
      if (desc.get !== undefined || desc.set !== undefined) {
        sawAccessor = true;
        errors.push(`Accessor (getter/setter) property "${key}" is forbidden on cosmetic items`);
        continue;
      }
      if (!allowedSet.has(key)) {
        if (KNOWN_FORBIDDEN_KEYS.has(key)) {
          errors.push(`Forbidden gameplay-affecting key "${key}" detected on cosmetic item`);
        } else {
          errors.push(`Unexpected property "${key}" is forbidden on cosmetic item (strict allowlist)`);
        }
        continue;
      }
      snapshot[key] = desc.value;
    }
  } catch {
    return { valid: false, errors: ['Failed to inspect cosmetic item properties safely'] };
  }

  for (const requiredKey of ALLOWED_COSMETIC_KEYS) {
    if (!(requiredKey in snapshot)) {
      errors.push(`Missing required cosmetic property "${requiredKey}"`);
    }
  }

  if (sawAccessor) {
    return { valid: false, errors };
  }

  const id = snapshot.id;
  const name = snapshot.name;
  const category = snapshot.category;
  const price = snapshot.price;
  const description = snapshot.description;
  const previewToken = snapshot.previewToken;
  const gameplayEffect = snapshot.gameplayEffect;

  if (!isValidCosmeticId(id)) {
    errors.push(
      `Invalid cosmetic id "${safeDescribeValue(id)}" (must match ${COSMETIC_ID_REGEX.source} and length <= ${MAX_COSMETIC_ID_LENGTH})`
    );
  }

  if (typeof name !== 'string' || name.trim().length === 0 || name.length > 80) {
    errors.push('Cosmetic name must be a non-empty string <= 80 chars');
  } else if (CONTROL_OR_BIDI_REGEX.test(name)) {
    errors.push('Cosmetic name contains control or bidi characters');
  }

  if (typeof category !== 'string' || !COSMETIC_CATEGORIES.includes(category as CosmeticCategory)) {
    errors.push(`Invalid cosmetic category "${safeDescribeValue(category)}"`);
  }

  if (
    typeof price !== 'number' ||
    !Number.isInteger(price) ||
    price < MIN_COSMETIC_PRICE ||
    price > MAX_COSMETIC_PRICE
  ) {
    errors.push(
      `Cosmetic price must be a finite integer in [${MIN_COSMETIC_PRICE}, ${MAX_COSMETIC_PRICE}]`
    );
  }

  if (typeof description !== 'string' || description.trim().length === 0 || description.length > 240) {
    errors.push('Cosmetic description must be a non-empty string <= 240 chars');
  } else if (CONTROL_OR_BIDI_REGEX.test(description)) {
    errors.push('Cosmetic description contains control or bidi characters');
  }

  if (typeof previewToken !== 'string' || !PREVIEW_TOKEN_REGEX.test(previewToken)) {
    errors.push('Cosmetic previewToken must match /^[a-z0-9_-]{1,64}$/');
  }

  // Literal null check — rejects undefined, false, 0, '', 'null', {}, []
  if (gameplayEffect !== null) {
    errors.push('Cosmetic item gameplayEffect MUST be strictly null (cosmetics-only invariant)');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const frozen: Readonly<CosmeticItem> = Object.freeze({
    id: id as string,
    name: name as string,
    category: category as CosmeticCategory,
    price: price as number,
    description: description as string,
    previewToken: previewToken as string,
    gameplayEffect: null
  });

  return { valid: true, errors: [], item: frozen };
}

export function validateCosmeticItem(item: unknown): CosmeticValidationResult {
  const res = sanitizeCosmeticItem(item);
  return { valid: res.valid, errors: res.errors };
}

export function assertCosmeticsOnlyCatalog(items: readonly CosmeticItem[]): void {
  if (!Array.isArray(items)) {
    throw new Error('Cosmetics catalog must be an array');
  }
  const seenIds = new Set<string>();
  for (let i = 0; i < items.length; i += 1) {
    const res = sanitizeCosmeticItem(items[i]);
    if (!res.valid || !res.item) {
      throw new Error(`Invalid cosmetic item at index ${i}: ${res.errors.join('; ')}`);
    }
    if (seenIds.has(res.item.id)) {
      throw new Error(`Duplicate cosmetic id in catalog: ${res.item.id}`);
    }
    seenIds.add(res.item.id);
  }
}

export function validateOwnedCosmetics(ids: unknown): { valid: boolean; sanitized: string[]; rejected: string[] } {
  if (!Array.isArray(ids)) {
    return { valid: false, sanitized: [], rejected: ['<non-array>'] };
  }
  const seen = new Set<string>();
  const sanitized: string[] = [];
  const rejected: string[] = [];

  for (const entry of ids) {
    if (isValidCosmeticId(entry)) {
      if (!seen.has(entry)) {
        seen.add(entry);
        sanitized.push(entry);
      }
    } else {
      rejected.push(safeDescribeValue(entry));
    }
  }

  return { valid: rejected.length === 0, sanitized, rejected };
}
