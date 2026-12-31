export type CharacterId = 'asher' | 'elliot';

export type DistrictId = 'home' | 'downtown' | 'sports' | 'wilderness';

export type Facing = 'up' | 'down' | 'left' | 'right';

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun ... 6 = Sat

export type TimeOfDayPhase = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'late_night';

export type WeatherId = 'sunny' | 'partly_cloudy' | 'rain' | 'golden_hour' | 'storm';

export type DifficultyId = 'cozy' | 'classic' | 'legend';

export type CompanionId = 'rohan' | 'taj';

export type StoryAct = 1 | 2 | 3 | 4 | 5;

export type SkillTreeId = 'maker' | 'athletics' | 'comedy';

export type CoreStatKey = 'intel' | 'strength' | 'crafting';

export type StatKey =
  | 'energy'
  | 'maxEnergy'
  | 'fun'
  | 'intel'
  | 'strength'
  | 'crafting'
  | 'dollars'
  | 'xp';

export type GameMode =
  | 'title'
  | 'playing'
  | 'dialog'
  | 'minigame'
  | 'battle'
  | 'paused'
  | 'victory'
  | 'game_over';

export type MutatorId =
  | 'no_late_penalty'
  | 'iron_stomach'
  | 'speed_clock'
  | 'speedrun_20_days'
  | 'super_dogs'
  | 'hard_bosses'
  | 'spicy_bosses'
  | 'legacy_500_gates'
  | 'cheap_mystery_roll'
  | 'random_weather';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScheduleWindow {
  days: readonly DayOfWeek[];
  startMinute: number;
  endMinute: number;
}

export type ZoneKind =
  | 'building'
  | 'landmark'
  | 'interior_exit'
  | 'minigame'
  | 'shop'
  | 'treehouse'
  | 'home'
  | 'church'
  | 'park'
  | 'wilderness';

export interface ZoneDef {
  id: string;
  name: string;
  district: DistrictId;
  kind: ZoneKind;
  bounds: Rect;
  solid: boolean;
  door?: Vec2;
  interactRadius: number;
  label?: string;
  color?: string;
  accentColor?: string;
  interiorId?: string;
  spawnPoint?: Vec2;
  minigameId?: string;
  shopId?: string;
  openSchedule?: ScheduleWindow;
  description?: string;
}

export interface NpcDef {
  id: string;
  name: string;
  role: string;
  district: DistrictId;
  zoneId?: string;
  x: number;
  y: number;
  interactRadius: number;
  color: string;
  accentColor?: string;
  schedule?: readonly ScheduleWindow[];
  dialogId?: string;
  companionId?: CompanionId;
  isDog?: boolean;
  breed?: string;
  bio?: string;
}

export interface DistrictExit {
  id: string;
  fromDistrict: DistrictId;
  bounds: Rect;
  toDistrict: DistrictId;
  spawnX: number;
  spawnY: number;
  label: string;
  requiredAct?: StoryAct;
  requiredFlag?: string;
}

export interface DistrictDef {
  id: DistrictId;
  name: string;
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  bgColor: string;
  groundColor: string;
  zones: readonly ZoneDef[];
  obstacles: readonly Rect[];
  npcs: readonly NpcDef[];
  exits: readonly DistrictExit[];
  musicTrackId?: string;
}

export interface FastTravelPin {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  y: number;
  zoneId?: string;
  unlockedByFlag?: string;
  unlockedByAct?: StoryAct;
  travelMinutes?: number;
}

export type CosmeticCategory =
  | 'hat'
  | 'outfit'
  | 'trail'
  | 'emote'
  | 'treehouse_led'
  | 'treehouse_poster'
  | 'treehouse_decor'
  | 'dog_gear'
  | 'ui_theme'
  | 'title_badge';

export interface CosmeticItem {
  readonly id: string;
  readonly name: string;
  readonly category: CosmeticCategory;
  readonly price: number;
  readonly description: string;
  readonly previewToken: string;
  readonly gameplayEffect: null;
}

export type EquippedCosmetics = Partial<Record<CosmeticCategory, string | null>>;

export interface BuffState {
  dumplingTimer: number;
  hasBentoBonus: boolean;
  maxEnergyBuffTimer: number;
  maxEnergyBuffAmount: number;
  saltPepperBonus: boolean;
  espressoFocusTimer: number;
  dogToyCooldownMinutes: number;
  sugarRushTimer: number;
  foodBuffs: Record<string, number>;
}

export interface CompanionState {
  id: CompanionId;
  name: string;
  remainingMinutes: number;
  statGainBonus: number;
  energyDiscount: number;
}

export interface TreehouseState {
  stage: number; // 0..10
  hasCouch: boolean;
  hasTV: boolean;
  hasLEDs: boolean;
  hasCableClips: boolean;
  hasAmsRiser: boolean;
  hasA1MiniDesk: boolean;
  ledTheme: string;
  posterIds: string[];
  decorIds: string[];
  fireDamageActive: boolean;
  evilHamburgerPart1Triggered: boolean;
  evilHamburgerPart1Defeated: boolean;
  evilHamburgerPart2Triggered: boolean;
  evilHamburgerPart2Defeated: boolean;
}

export interface InventoryState {
  nails: number;
  screws: number;
  lumber: number;
  items: Record<string, number>;
  keyItems: string[];
  materials: Record<string, number>;
}

export interface FoodRatingEntry {
  spotId: string;
  spotName: string;
  category: string;
  rating: 1 | 2 | 3 | 4 | 5;
  note: string;
  favoriteItem?: string;
  skippedZucchini?: boolean;
  visits: number;
  dayRated: number;
}

export interface ItemDef {
  id: string;
  name: string;
  category: 'material' | 'food' | 'freeze_dried' | 'print_3d' | 'key' | 'gadget' | 'dog_gear';
  price: number;
  description: string;
  energyRestore?: number;
  funDelta?: number;
  containsMilk?: boolean;
  isPrank?: boolean;
  prankMessage?: string;
  buffKey?: keyof Pick<BuffState, 'dumplingTimer' | 'espressoFocusTimer' | 'maxEnergyBuffTimer' | 'sugarRushTimer'>;
  buffMinutes?: number;
  synergyItemId?: string;
  preferredBy?: CharacterId;
  battleHeal?: number;
  battleStatus?: StatusEffectId;
  battleBuffTurns?: number;
  homeDepotStock?: boolean;
}

export interface PrintBlueprint {
  id: string;
  name: string;
  printer: 'X1C' | 'A1 mini';
  filamentCost: number;
  materialKey?: string;
  difficulty: number; // subtracted from success roll
  craftMinutes: number;
  energyCost: number;
  rewardItemId: string;
  rewardQuantity: number;
  description: string;
  flagOnComplete?: string;
  treehouseUpgrade?: 'cable_clips' | 'ams_riser' | 'a1_mini_desk';
}

export type ShaniCoinCategory =
  | 'act'
  | 'quest'
  | 'boss'
  | 'daily'
  | 'achievement'
  | 'collectible'
  | 'minigame'
  | 'ngplus';

export interface ShaniCoinEvent {
  eventId: string;
  amount: number;
  reason: string;
  category: ShaniCoinCategory;
}

export interface ShaniCoinLedger {
  processedEventIds: string[];
  dailyBonusDates: string[];
  dailyBountyCounts: Record<string, number>;
  dailyBountyCoins: Record<string, number>;
  lastSeenUtcDate: string;
  totalEarned: number;
}

export interface QuestObjective {
  id: string;
  description: string;
  target: number;
  current?: number;
  flagKey?: string;
  statKey?: CoreStatKey | 'dollars' | 'level';
  minigameId?: string;
  bossId?: string;
  collectibleId?: string;
  treehouseStage?: number;
  itemId?: string;
}

export interface QuestReward {
  dollars?: number;
  xp?: number;
  fun?: number;
  intel?: number;
  strength?: number;
  crafting?: number;
  items?: Record<string, number>;
  keyItems?: string[];
  flag?: string;
}

export interface QuestDef {
  id: string;
  title: string;
  description: string;
  act: StoryAct;
  kind: 'main' | 'side';
  objectives: readonly QuestObjective[];
  rewards: QuestReward;
  prerequisiteQuestId?: string;
  giverNpcId?: string;
  autoAccept?: boolean;
}

export interface QuestProgress {
  questId: string;
  status: 'locked' | 'active' | 'ready' | 'completed';
  progress: Record<string, number>;
  completedDay?: number;
}

export interface DailyBountyDef {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardDollars: number;
  rewardXp: number;
  actionType: 'minigame' | 'food' | 'print' | 'study' | 'work' | 'dog_dodge' | 'church' | 'battle';
}

export interface DailyBountyState {
  id: string;
  title: string;
  description: string;
  dayGenerated: number;
  progress: number;
  target: number;
  claimed: boolean;
  rewardDollars: number;
  rewardXp: number;
  actionType?: DailyBountyDef['actionType'];
}

export type AchievementTier = 'bronze' | 'silver' | 'gold';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  tier: AchievementTier;
  conditionType:
    | 'flag'
    | 'stat'
    | 'treehouse_stage'
    | 'prints_count'
    | 'food_ratings_count'
    | 'collectibles_count'
    | 'quests_completed'
    | 'acts_completed'
    | 'bosses_defeated'
    | 'minigames_count'
    | 'level'
    | 'ng_plus'
    | 'blackouts';
  conditionKey?: string;
  threshold: number;
}

export interface CollectibleDef {
  id: string;
  title: string;
  kind: 'postcard' | 'recipe' | 'print_3d' | 'lore';
  region?: string;
  description: string;
  hint?: string;
}

export interface SkillDef {
  id: string;
  name: string;
  tree: SkillTreeId;
  tier: 1 | 2 | 3;
  cost: number;
  prerequisiteId?: string;
  description: string;
  statGainBonus?: number;
  energyDiscount?: number;
  printBonus?: number;
  combatDamageBonus?: number;
  combatDefenseBonus?: number;
  funBonus?: number;
  dollarsBonus?: number;
  targetStat?: CoreStatKey;
}

export interface StatsHistory {
  totalDollarsEarned: number;
  totalDollarsSpent: number;
  totalEnergySpent: number;
  totalMinutesElapsed: number;
  totalPlaySeconds: number;
  totalMinigamesPlayed: number;
  totalBattlesWon: number;
  totalBattlesLost: number;
  totalPrintsSucceeded: number;
  totalPrintsFailed: number;
  totalDogEncounters: number;
  totalDogToysUsed: number;
  totalChurchVisits: number;
  totalSleeps: number;
  totalMealsEaten: number;
  totalFastTravels: number;
  totalDamageDealt: number;
  bestBasketballScore: number;
  runsCompleted: number;
  wrappedTitlesEarned: string[];
}

export type CombatElement =
  | 'burger'
  | 'fire'
  | 'tech'
  | 'snack'
  | 'sports'
  | 'comedy'
  | 'heart'
  | 'wild';

export type MoveCategory = 'physical' | 'special' | 'gadget' | 'support' | 'heal' | 'tag_combo';

export type TimingRating = 'miss' | 'good' | 'perfect';

export type StatusEffectId =
  | 'burn'
  | 'greased'
  | 'hyped'
  | 'smug'
  | 'shielded'
  | 'stunned'
  | 'salty'
  | 'sugar_rush';

export interface StatusInstance {
  id: StatusEffectId;
  turns: number;
  potency?: number;
}

export interface MoveDef {
  id: string;
  name: string;
  description: string;
  element: CombatElement;
  category: MoveCategory;
  power: number;
  energyCost: number;
  accuracy: number; // 0..1
  character?: CharacterId | 'both';
  statusEffect?: StatusEffectId;
  statusChance?: number;
  statusTurns?: number;
  healAmount?: number;
  cleanseSelf?: boolean;
  requiresAlly?: boolean;
  isTagCombo?: boolean;
  soundCue?: string;
}

export interface EnemyPhaseDef {
  id: string;
  name: string;
  hpThresholdRatio: number; // triggers when enemy HP <= ratio * maxHp
  dialogue: string;
  moveIds: readonly string[];
  buffStatus?: StatusEffectId;
  pendingMinigameHook?: string;
  triggerFireDamage?: boolean;
  summonCrewCutscene?: boolean;
}

export interface EnemyDef {
  id: string;
  name: string;
  title: string;
  element: CombatElement;
  isBoss: boolean;
  bossCoinId?: 'supreme_court_1' | 'supreme_court_2' | 'evil_hamburger_part1' | 'evil_hamburger_part2';
  maxHp: number;
  attack: number;
  special: number;
  defense: number;
  speed: number;
  moveIds: readonly string[];
  phases?: readonly EnemyPhaseDef[];
  rewardDollars: number;
  rewardXp: number;
  rewardFun?: number;
  rewardFlag?: string;
  description: string;
  spriteId?: string;
}

export interface CombatantState {
  id: string;
  name: string;
  element: CombatElement;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  strength: number;
  intel: number;
  crafting: number;
  defense: number;
  speed: number;
  statuses: StatusInstance[];
  stunImmunityTurns: number;
  defending: boolean;
}

export interface DamageBreakdown {
  basePower: number;
  attackStat: number;
  attackStatKey: 'strength' | 'intel' | 'crafting';
  defenseStat: number;
  statRatio: number;
  typeMultiplier: number;
  timingMultiplier: number;
  critMultiplier: number;
  statusMultiplier: number;
  skillMultiplier: number;
  rngVariance: number;
  isCrit: boolean;
  isBlocked: boolean;
  rawDamage: number;
  finalDamage: number;
}

export interface BattleLogEntry {
  turn: number;
  actor: 'player' | 'enemy' | 'ally' | 'system';
  message: string;
  damage?: DamageBreakdown;
  heal?: number;
  statusApplied?: StatusEffectId;
}

export interface BattleOutcome {
  status: 'victory' | 'defeat' | 'fled';
  canRetry: boolean;
  revivePurchaseAllowed: false;
  rewardDollars: number;
  rewardXp: number;
  rewardFun: number;
  coinEvent?: ShaniCoinEvent;
  unlockedFlag?: string;
  summary: string;
}

export interface BattleState {
  battleId: string;
  enemyId: string;
  enemyName: string;
  isBoss: boolean;
  turn: number;
  activeSibling: CharacterId;
  player: CombatantState;
  bench: CombatantState;
  enemy: CombatantState;
  tagGauge: number; // 0..100
  allyCharges: number;
  activePhaseIndex: number;
  triggeredPhaseIds: string[];
  pendingMinigameHook?: string;
  pendingCrewCutscene?: boolean;
  status: 'ongoing' | 'victory' | 'defeat' | 'fled';
  outcome?: BattleOutcome;
  log: BattleLogEntry[];
  lastDamageBreakdown?: DamageBreakdown;
  turnRngState?: number;
}

export interface SoundCue {
  id: string;
  volume?: number;
  pitch?: number;
}

export interface DialogOption {
  id: string;
  label: string;
  nextNodeId?: string;
  action?: EngineAction;
  disabled?: boolean;
  hint?: string;
}

export interface DialogRequest {
  id: string;
  speaker: string;
  text: string;
  portrait?: string;
  mood?: 'happy' | 'excited' | 'silly' | 'serious' | 'warning' | 'victory';
  options?: DialogOption[];
  autoCloseMs?: number;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  text: string;
  portrait?: string;
  nextId?: string;
  choices?: ReadonlyArray<{
    id: string;
    label: string;
    nextId?: string;
    setFlag?: string;
    requireFlag?: string;
    energyCost?: number;
    funDelta?: number;
    dollarsDelta?: number;
  }>;
  scheduleFilter?: ScheduleWindow;
  requireFlag?: string;
  excludeFlag?: string;
}

export interface MinigameResult {
  minigameId: string;
  completed: boolean;
  score: number;
  statRewards: Partial<Record<StatKey, number>>;
  itemsAwarded?: Record<string, number>;
  minutesSpent?: number;
  coinEvent?: ShaniCoinEvent;
  unlockedFlag?: string;
  summaryText: string;
  soundCues: SoundCue[];
}

export interface ActiveMinigameRef {
  id: string;
  startedAtMinute: number;
  meta?: Record<string, string | number | boolean>;
}

export interface EngineEvent {
  type:
    | 'state_changed'
    | 'time_advanced'
    | 'day_changed'
    | 'buff_expired'
    | 'companion_left'
    | 'blackout'
    | 'sleep'
    | 'level_up'
    | 'skill_unlocked'
    | 'district_changed'
    | 'fast_travel'
    | 'purchase'
    | 'print_success'
    | 'print_failure'
    | 'treehouse_upgraded'
    | 'quest_updated'
    | 'act_completed'
    | 'achievement_unlocked'
    | 'collectible_unlocked'
    | 'battle_started'
    | 'battle_turn'
    | 'battle_ended'
    | 'boss_hook'
    | 'dog_encounter'
    | 'minigame_started'
    | 'minigame_completed'
    | 'cosmetic_equipped'
    | 'coin_awarded'
    | 'ng_plus_started'
    | 'game_over'
    | 'error';
  message: string;
  data?: Record<string, string | number | boolean | null>;
}

export interface ContentRegistry {
  districts: Record<DistrictId, DistrictDef>;
  fastTravelPins: readonly FastTravelPin[];
  items: Record<string, ItemDef>;
  blueprints: Record<string, PrintBlueprint>;
  quests: Record<string, QuestDef>;
  dailyBounties: readonly DailyBountyDef[];
  skills: Record<string, SkillDef>;
  moves: Record<string, MoveDef>;
  enemies: Record<string, EnemyDef>;
  achievements: readonly AchievementDef[];
  collectibles: Record<string, CollectibleDef>;
  cosmetics: readonly CosmeticItem[];
  dialogues?: Record<string, DialogueNode>;
  foodSpots?: Record<string, { id: string; name: string; category?: string }>;
}

export interface StatDelta {
  energy?: number;
  maxEnergy?: number;
  fun?: number;
  intel?: number;
  strength?: number;
  crafting?: number;
  dollars?: number;
  xp?: number;
}

export interface HomeDepotCart {
  nails?: number;
  screws?: number;
  lumber?: number;
  items?: Record<string, number>;
}

export interface BurgerRatingInput {
  spotId: string;
  spotName: string;
  category: string;
  rating: 1 | 2 | 3 | 4 | 5;
  note: string;
  favoriteItem?: string;
  skippedZucchini?: boolean;
}

export type BattleActionInput =
  | { kind: 'move'; moveId: string; timing: TimingRating; timingMultiplier?: number }
  | { kind: 'defend' }
  | { kind: 'item'; itemId: string }
  | { kind: 'switch'; targetSibling: CharacterId }
  | { kind: 'tag_combo'; timing: TimingRating; timingMultiplier?: number }
  | { kind: 'ally'; allyId: string }
  | { kind: 'flee' };

export type EngineAction =
  | { type: 'move'; dx: number; dy: number; dt: number; speedScale?: number }
  | { type: 'interact'; targetNpcId?: string; targetZoneId?: string }
  | { type: 'advance_time'; minutes: number; skipLatePenalty?: boolean; applyClockMutator?: boolean }
  | { type: 'sleep'; skipToMorning?: boolean }
  | { type: 'blackout'; reason?: string }
  | { type: 'stat_delta'; delta: StatDelta; source?: string; skipFunMultiplier?: boolean; skipLatePenalty?: boolean }
  | { type: 'unlock_skill'; skillId: string }
  | { type: 'fast_travel'; pinId: string }
  | { type: 'transfer_district'; district: DistrictId; x: number; y: number }
  | { type: 'buy_home_depot_cart'; cart: HomeDepotCart }
  | { type: 'home_depot_shift'; performance?: number }
  | { type: 'buy_fugu_meal'; mealId: string }
  | { type: 'rate_burger_spot'; entry: BurgerRatingInput }
  | { type: 'eat_freeze_dried'; mealId: string }
  | { type: 'print_3d'; blueprintId: string; calibrationScore?: number }
  | { type: 'use_dog_toy' }
  | { type: 'upgrade_treehouse_stage' }
  | {
      type: 'buy_treehouse_upgrade';
      upgrade: 'couch' | 'tv' | 'leds' | 'cable_clips' | 'ams_riser' | 'a1_mini_desk';
    }
  | { type: 'set_companion'; companion: CompanionState | null }
  | { type: 'church_visit'; sleepover?: boolean; friendIds?: string[] }
  | { type: 'accept_quest'; questId: string }
  | { type: 'progress_quest'; questId: string; objectiveId: string; amount?: number }
  | { type: 'turn_in_quest'; questId: string }
  | { type: 'complete_act'; act: StoryAct }
  | { type: 'refresh_daily_bounties'; utcDate?: string }
  | { type: 'claim_daily_bounty'; bountyId: string; utcDate?: string }
  | { type: 'progress_daily_bounty'; bountyId?: string; actionType?: DailyBountyDef['actionType']; amount?: number }
  | { type: 'unlock_collectible'; kind: 'postcard' | 'food_rating' | 'print_3d'; id: string }
  | { type: 'set_flag'; key: string; value: boolean }
  | { type: 'start_battle'; enemyId: string }
  | { type: 'battle_action'; action: BattleActionInput }
  | { type: 'finish_battle' }
  | { type: 'start_minigame'; minigameId: string; meta?: Record<string, string | number | boolean> }
  | { type: 'complete_minigame'; result: MinigameResult }
  | { type: 'cancel_minigame' }
  | { type: 'grant_cosmetic'; itemId: string }
  | { type: 'equip_cosmetic'; category: CosmeticCategory; itemId: string | null }
  | { type: 'switch_sibling'; sibling: CharacterId }
  | { type: 'set_mode'; mode: GameMode }
  | { type: 'set_weather'; weather: WeatherId }
  | { type: 'apply_coin_event'; event: ShaniCoinEvent; utcDate?: string }
  | { type: 'start_ng_plus'; mutators?: MutatorId[] }
  | { type: 'dog_encounter'; dogId: string; outcome: 'escaped' | 'distracted' | 'caught' }
  | { type: 'check_achievements' };

export interface GameState {
  version: number;
  seed: number;
  character: CharacterId;
  activeSibling: CharacterId;
  difficulty: DifficultyId;
  mode: GameMode;
  day: number;
  daysLimit: number;
  clockMinutes: number; // strictly 0..1439
  weather: WeatherId;
  energy: number;
  maxEnergy: number;
  fun: number; // strictly -100..100
  intel: number;
  strength: number;
  crafting: number;
  dollars: number;
  xp: number;
  level: number;
  skillPoints: number;
  unlockedSkills: string[];
  district: DistrictId;
  x: number;
  y: number;
  facing: Facing;
  nearbyNpcId: string | null;
  nearbyZoneId: string | null;
  companion: CompanionState | null;
  buffs: BuffState;
  inventory: InventoryState;
  treehouse: TreehouseState;
  currentAct: StoryAct;
  completedActs: number[];
  flags: Record<string, boolean>;
  quests: Record<string, QuestProgress>;
  dailyBounties: DailyBountyState[];
  collectibles: string[];
  foodRatings: FoodRatingEntry[];
  printsCompleted: string[];
  printProgress: Record<string, number>;
  achievements: string[];
  equippedCosmetics: EquippedCosmetics;
  ownedCosmetics: string[];
  ngPlusLevel: number;
  mutators: MutatorId[];
  statsHistory: StatsHistory;
  coinLedger: ShaniCoinLedger;
  dogCooldownSec: number;
  daysBlackedOut: number;
  visitedZones: string[];
  talkedNpcs: string[];
  defeatedEnemies: string[];
  completedMinigames: string[];
  activeBattle: BattleState | null;
  activeMinigame: ActiveMinigameRef | null;
  lastSavedUtc?: string;
}

export interface EngineResult {
  state: GameState;
  events: EngineEvent[];
  coinEvents: ShaniCoinEvent[];
  soundCues: SoundCue[];
  dialogRequests: DialogRequest[];
  reopenPanel?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}

export interface DebugPostMessageRecord {
  direction: 'in' | 'out' | 'dropped' | 'blocked';
  type: string;
  timestamp: number;
  origin?: string;
  payload: unknown;
}

export interface DebugSnapshot {
  version: string;
  mode: GameMode;
  platformMode: 'shenanigans' | 'local';
  character: CharacterId;
  activeSibling: CharacterId;
  day: number;
  daysRemaining: number;
  clockMinutes: number;
  district: DistrictId;
  x: number;
  y: number;
  energy: number;
  maxEnergy: number;
  fun: number;
  intel: number;
  strength: number;
  crafting: number;
  dollars: number;
  level: number;
  currentAct: StoryAct;
  treehouseStage: number;
  shaniBalance: number;
  ownedCosmetics: string[];
  equippedCosmetics: EquippedCosmetics;
  activeBattleEnemy: string | null;
  activeMinigameId: string | null;
  activeQuestIds: string[];
  recentPostMessages: DebugPostMessageRecord[];
}
