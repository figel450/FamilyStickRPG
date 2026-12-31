import { createRngFromState, type SeededRng } from './rng';
import { getBossCoinEvent, safeDescribeValue } from './shaniCoins';
import { CHARACTER_PRESETS } from './state';
import { applyStatDelta, getSkillCombatBonuses } from './stats';
import type {
  BattleActionInput,
  BattleLogEntry,
  BattleOutcome,
  BattleState,
  CharacterId,
  CombatantState,
  CombatElement,
  ContentRegistry,
  DamageBreakdown,
  EnemyDef,
  EngineEvent,
  GameState,
  MoveDef,
  ShaniCoinEvent,
  SoundCue,
  StatusEffectId,
  StatusInstance,
  TimingRating
} from './types';

const POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty'
]);

// Pure mirror of ALLY_ASSIST_DEFS elements (keeps src/engine/ free of src/content/ imports)
const ALLY_ELEMENT_MAP: Readonly<Record<string, CombatElement>> = {
  mom_kim: 'heart',
  mom: 'heart',
  dad_kyle: 'tech',
  dad: 'tech',
  friend_joey: 'tech',
  joey: 'tech',
  companion_rohan: 'sports',
  rohan: 'sports',
  companion_taj: 'sports',
  taj: 'sports',
  friend_david: 'comedy',
  david: 'comedy',
  friend_will: 'comedy',
  will: 'comedy',
  friend_brian: 'heart',
  brian: 'heart',
  beignet: 'wild',
  dog_kylo_finn: 'wild',
  kylo: 'wild',
  finn: 'wild',
  fire_chief: 'fire'
};

function resolveAllyElement(allyId: string): CombatElement {
  const key = allyId.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ALLY_ELEMENT_MAP, key)
    ? ALLY_ELEMENT_MAP[key]!
    : 'heart';
}

export const TYPE_CHART: Readonly<Record<CombatElement, Readonly<Partial<Record<CombatElement, number>>>>> = {
  burger: { sports: 1.5, snack: 1.5, tech: 0.67, heart: 0.67 },
  fire: { sports: 1.5, burger: 1.5, tech: 0.67, snack: 0.67 },
  tech: { burger: 1.5, fire: 1.5, comedy: 0.67, sports: 0.67 },
  snack: { heart: 1.5, comedy: 1.5, burger: 0.67, fire: 0.67 },
  sports: { comedy: 1.5, tech: 1.5, fire: 0.67, burger: 0.67 },
  comedy: { tech: 1.5, burger: 1.5, sports: 0.67, snack: 0.67 },
  heart: { burger: 1.5, fire: 1.5, snack: 0.67, wild: 0.67 },
  wild: { snack: 1.5, sports: 1.5, heart: 0.67, tech: 0.67 }
};

export const TIMING_MULTIPLIERS: Readonly<Record<TimingRating, number>> = {
  miss: 1.0,
  good: 1.15,
  perfect: 1.35
};

export const MAX_TIMING_MULTIPLIER = 1.35;
export const CRIT_MULTIPLIER = 1.5;
export const BASE_CRIT_CHANCE = 0.08;
export const PERFECT_CRIT_BONUS = 0.12;
export const TAG_COMBO_COST = 100;
export const TAG_COMBO_POWER = 95;

export function getTypeMultiplier(attackEl: CombatElement, defendEl: CombatElement): number {
  return TYPE_CHART[attackEl][defendEl] ?? 1.0;
}

export function clampTimingMultiplier(timing: TimingRating, requested?: number): number {
  const safeTiming: TimingRating =
    typeof timing === 'string' && Object.prototype.hasOwnProperty.call(TIMING_MULTIPLIERS, timing)
      ? timing
      : 'miss';
  const rawCap = TIMING_MULTIPLIERS[safeTiming];
  const cap = typeof rawCap === 'number' && Number.isFinite(rawCap) ? rawCap : TIMING_MULTIPLIERS.miss;
  if (typeof requested !== 'number' || !Number.isFinite(requested)) return cap;
  return Math.max(1.0, Math.min(Math.min(cap, MAX_TIMING_MULTIPLIER), requested));
}

function getAttackStat(
  attacker: CombatantState,
  category: MoveDef['category']
): { value: number; key: 'strength' | 'intel' | 'crafting' } {
  if (category === 'special' || category === 'heal' || category === 'support') {
    return { value: attacker.intel, key: 'intel' };
  }
  if (category === 'gadget') {
    return { value: attacker.crafting, key: 'crafting' };
  }
  if (category === 'tag_combo') {
    const best = Math.max(attacker.strength, attacker.intel, attacker.crafting);
    const key =
      best === attacker.crafting ? 'crafting' : best === attacker.intel ? 'intel' : 'strength';
    return { value: best, key };
  }
  return { value: attacker.strength, key: 'strength' };
}

function hasStatus(c: CombatantState, id: StatusEffectId): boolean {
  return c.statuses.some((s) => s.id === id && s.turns > 0);
}

function addOrRefreshStatus(
  statuses: readonly StatusInstance[],
  id: StatusEffectId,
  turns: number,
  potency?: number
): StatusInstance[] {
  const next = statuses.filter((s) => s.id !== id);
  next.push({ id, turns, potency });
  return next;
}

export interface ComputeDamageOptions {
  timing?: TimingRating;
  requestedTimingMultiplier?: number;
  skillDamageBonus?: number;
  targetDefenseBonus?: number;
  forceCrit?: boolean;
}

export function computeDamageBreakdown(
  attacker: CombatantState,
  defender: CombatantState,
  move: MoveDef,
  rng: SeededRng,
  options: ComputeDamageOptions = {}
): DamageBreakdown {
  const { value: attackStat, key: attackStatKey } = getAttackStat(attacker, move.category);
  const effectiveDefense = Math.max(
    1,
    defender.defense + (options.targetDefenseBonus ?? 0) - (hasStatus(defender, 'greased') ? Math.round(defender.defense * 0.25) : 0)
  );
  const statRatio = Math.max(0.25, attackStat / effectiveDefense);
  const typeMultiplier = getTypeMultiplier(move.element, defender.element);
  const timing: TimingRating = options.timing ?? 'miss';
  const timingMultiplier = clampTimingMultiplier(timing, options.requestedTimingMultiplier);

  const critChance = BASE_CRIT_CHANCE + (timing === 'perfect' ? PERFECT_CRIT_BONUS : 0) + (hasStatus(attacker, 'hyped') ? 0.08 : 0);
  const isCrit = options.forceCrit ?? rng.chance(critChance);
  const critMultiplier = isCrit ? CRIT_MULTIPLIER : 1.0;

  let statusMultiplier = 1.0;
  if (hasStatus(attacker, 'hyped')) statusMultiplier *= 1.25;
  if (hasStatus(attacker, 'sugar_rush')) statusMultiplier *= 1.15;
  if (hasStatus(attacker, 'salty')) statusMultiplier *= 0.85;
  if (hasStatus(attacker, 'smug')) statusMultiplier *= 1.1;
  if (hasStatus(defender, 'shielded')) statusMultiplier *= 0.7;

  const isBlocked = defender.defending;
  const defendMult = isBlocked ? 0.5 : 1.0;
  const skillMultiplier = Math.max(0.5, 1 + (options.skillDamageBonus ?? 0));
  const rngVariance = rng.nextRange(0.92, 1.08);

  const rawDamage =
    move.power *
    statRatio *
    0.55 *
    typeMultiplier *
    timingMultiplier *
    critMultiplier *
    statusMultiplier *
    skillMultiplier *
    defendMult *
    rngVariance;

  const finalDamage = Math.max(1, Math.round(rawDamage));

  return {
    basePower: move.power,
    attackStat,
    attackStatKey,
    defenseStat: effectiveDefense,
    statRatio,
    typeMultiplier,
    timingMultiplier,
    critMultiplier,
    statusMultiplier,
    skillMultiplier,
    rngVariance,
    isCrit,
    isBlocked,
    rawDamage,
    finalDamage
  };
}

function buildSiblingCombatant(state: GameState, siblingId: CharacterId): CombatantState {
  const preset = CHARACTER_PRESETS[siblingId];
  const isActive = state.activeSibling === siblingId;
  const levelBonus = (state.level - 1) * 6;
  const maxHp = 80 + levelBonus + (isActive ? Math.round(state.strength * 2.5) : Math.round(preset.strength * 2.5));
  const strength = isActive ? state.strength : preset.strength + Math.floor((state.level - 1) * 1.2);
  const intel = isActive ? state.intel : preset.intel + Math.floor((state.level - 1) * 1.2);
  const crafting = isActive ? state.crafting : preset.crafting + Math.floor((state.level - 1) * 1.2);

  return {
    id: siblingId,
    name: preset.name,
    element: siblingId === 'asher' ? 'sports' : 'tech',
    hp: maxHp,
    maxHp,
    energy: Math.max(30, state.energy),
    maxEnergy: state.maxEnergy,
    strength,
    intel,
    crafting,
    defense: 6 + Math.floor((strength + crafting) * 0.25),
    speed: 10 + (siblingId === 'asher' ? 2 : 1) + Math.floor(state.level * 0.5),
    statuses: [],
    stunImmunityTurns: 0,
    defending: false
  };
}

function buildEnemyCombatant(enemy: EnemyDef, state: GameState): CombatantState {
  const ngScale = 1 + state.ngPlusLevel * 0.25;
  const hardScale = state.mutators.includes('hard_bosses') && enemy.isBoss ? 1.3 : 1.0;
  const mult = ngScale * hardScale;
  const maxHp = Math.max(10, Math.round(enemy.maxHp * mult));

  return {
    id: enemy.id,
    name: enemy.name,
    element: enemy.element,
    hp: maxHp,
    maxHp,
    energy: 999,
    maxEnergy: 999,
    strength: Math.max(1, Math.round(enemy.attack * mult)),
    intel: Math.max(1, Math.round(enemy.special * mult)),
    crafting: Math.max(1, Math.round(enemy.special * mult)),
    defense: Math.max(1, Math.round(enemy.defense * mult)),
    speed: enemy.speed,
    statuses: state.mutators.includes('spicy_bosses') && enemy.isBoss
      ? [{ id: 'hyped', turns: 2 }]
      : [],
    stunImmunityTurns: 0,
    defending: false
  };
}

export interface BattleStepResult {
  state: GameState;
  events: EngineEvent[];
  coinEvents: ShaniCoinEvent[];
  soundCues: SoundCue[];
}

export function startBattle(
  state: GameState,
  enemyId: string,
  content: Pick<ContentRegistry, 'enemies'>,
  rng: SeededRng,
  options: { allowReplaceOngoing?: boolean } = {}
): BattleStepResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], soundCues: [] };
  }
  if (state.activeBattle?.status === 'ongoing' && !options.allowReplaceOngoing) {
    return {
      state,
      events: [{ type: 'error', message: 'A battle is already in progress.' }],
      coinEvents: [],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const enemyDef =
    typeof enemyId === 'string' &&
    !POLLUTION_KEYS.has(enemyId) &&
    Object.prototype.hasOwnProperty.call(content.enemies, enemyId)
      ? content.enemies[enemyId]
      : undefined;
  if (!enemyDef) {
    return {
      state,
      events: [{ type: 'error', message: `Unknown enemy: ${safeDescribeValue(enemyId)}` }],
      coinEvents: [],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const activeSibling = state.activeSibling;
  const benchSibling: CharacterId = activeSibling === 'asher' ? 'elliot' : 'asher';
  const battle: BattleState = {
    battleId: `battle_${enemyId}_${state.day}_${state.clockMinutes}_${rng.nextInt(100, 999)}`,
    enemyId: enemyDef.id,
    enemyName: enemyDef.name,
    isBoss: enemyDef.isBoss,
    turn: 1,
    activeSibling,
    player: buildSiblingCombatant(state, activeSibling),
    bench: buildSiblingCombatant(state, benchSibling),
    enemy: buildEnemyCombatant(enemyDef, state),
    tagGauge: 0,
    allyCharges: 2,
    activePhaseIndex: -1,
    triggeredPhaseIds: [],
    status: 'ongoing',
    log: [
      {
        turn: 1,
        actor: 'system',
        message: `${enemyDef.name} appeared! ${enemyDef.title}`
      }
    ],
    turnRngState: rng.getState()
  };

  return {
    state: {
      ...state,
      mode: 'battle',
      activeBattle: battle
    },
    events: [
      {
        type: 'battle_started',
        message: `Battle started vs ${enemyDef.name}!`,
        data: { enemyId, isBoss: enemyDef.isBoss }
      }
    ],
    coinEvents: [],
    soundCues: [{ id: enemyDef.isBoss ? 'boss_start' : 'battle_start' }]
  };
}

interface EndOfTurnTickOptions {
  skipStunImmunityTick?: boolean;
  skipStatusIds?: ReadonlySet<StatusEffectId>;
}

function tickEndOfTurnStatuses(
  combatant: CombatantState,
  turn: number,
  actor: 'player' | 'enemy',
  log: BattleLogEntry[],
  options: EndOfTurnTickOptions = {}
): { combatant: CombatantState; burnDamageDealt: number; burnLogEntries: Array<{ index: number; amount: number }> } {
  let hp = combatant.hp;
  let burnDamageDealt = 0;
  const burnLogEntries: Array<{ index: number; amount: number }> = [];
  const nextStatuses: StatusInstance[] = [];
  for (const s of combatant.statuses) {
    if (options.skipStatusIds?.has(s.id)) {
      nextStatuses.push({ ...s });
      continue;
    }
    if (s.id === 'burn') {
      const burnDmg = Math.max(1, Math.round(combatant.maxHp * 0.08));
      const actualBurnDmg = Math.min(hp, burnDmg);
      hp = Math.max(0, hp - burnDmg);
      burnDamageDealt += actualBurnDmg;
      burnLogEntries.push({ index: log.length, amount: actualBurnDmg });
      log.push({
        turn,
        actor,
        message: `${combatant.name} took ${actualBurnDmg} burn damage!`
      });
    }
    const left = s.turns - 1;
    if (left > 0) {
      nextStatuses.push({ ...s, turns: left });
    }
  }
  return {
    combatant: {
      ...combatant,
      hp,
      statuses: nextStatuses,
      stunImmunityTurns: options.skipStunImmunityTick
        ? combatant.stunImmunityTurns
        : Math.max(0, combatant.stunImmunityTurns - 1),
      defending: false
    },
    burnDamageDealt,
    burnLogEntries
  };
}

interface BossPhaseContext {
  enemyDef: EnemyDef;
  turn: number;
  enemy: CombatantState;
  activePhaseIndex: number;
  triggeredPhaseIds: string[];
  pendingMinigameHook?: string;
  pendingCrewCutscene?: boolean;
  nextTreehouse: GameState['treehouse'];
  log: BattleLogEntry[];
  events: EngineEvent[];
  soundCues: SoundCue[];
}

function applyBossPhaseTransitions(ctx: BossPhaseContext): {
  enemy: CombatantState;
  activePhaseIndex: number;
  triggeredPhaseIds: string[];
  pendingMinigameHook?: string;
  pendingCrewCutscene?: boolean;
  nextTreehouse: GameState['treehouse'];
} {
  let enemy = ctx.enemy;
  let activePhaseIndex = ctx.activePhaseIndex;
  const triggeredPhaseIds = ctx.triggeredPhaseIds.slice();
  let pendingMinigameHook = ctx.pendingMinigameHook;
  let pendingCrewCutscene = ctx.pendingCrewCutscene;
  let nextTreehouse = ctx.nextTreehouse;

  if (!ctx.enemyDef.phases || ctx.enemyDef.phases.length === 0) {
    return { enemy, activePhaseIndex, triggeredPhaseIds, pendingMinigameHook, pendingCrewCutscene, nextTreehouse };
  }

  // Sort phases descending by threshold so a burst hit processes every crossed phase in order
  const ordered = ctx.enemyDef.phases
    .map((phase, index) => ({ phase, index }))
    .sort((a, b) => b.phase.hpThresholdRatio - a.phase.hpThresholdRatio);

  const ratio = enemy.hp / enemy.maxHp;
  let minClampHp = 0;

  for (const { phase, index } of ordered) {
    if (ratio <= phase.hpThresholdRatio && !triggeredPhaseIds.includes(phase.id)) {
      triggeredPhaseIds.push(phase.id);
      activePhaseIndex = index;
      const clampHp = Math.max(1, Math.ceil(enemy.maxHp * phase.hpThresholdRatio));
      minClampHp = minClampHp === 0 ? clampHp : Math.min(minClampHp, clampHp);
      if (phase.buffStatus) {
        enemy = { ...enemy, statuses: addOrRefreshStatus(enemy.statuses, phase.buffStatus, 3) };
      }
      if (phase.pendingMinigameHook) {
        pendingMinigameHook = phase.pendingMinigameHook;
      }
      if (phase.summonCrewCutscene) {
        pendingCrewCutscene = true;
      }
      if (phase.triggerFireDamage) {
        nextTreehouse = { ...nextTreehouse, fireDamageActive: true };
      }
      ctx.log.push({
        turn: ctx.turn,
        actor: 'system',
        message: `PHASE TRANSITION — ${phase.name}: ${phase.dialogue}`
      });
      ctx.events.push({
        type: 'boss_hook',
        message: `${ctx.enemyDef.name} entered phase: ${phase.name}`,
        data: {
          phaseId: phase.id,
          pendingMinigameHook: phase.pendingMinigameHook ?? null,
          summonCrewCutscene: Boolean(phase.summonCrewCutscene)
        }
      });
      ctx.soundCues.push({ id: 'phase_shift' });
    }
  }

  if (minClampHp > 0 && enemy.hp < minClampHp) {
    enemy = { ...enemy, hp: minClampHp };
  }

  return { enemy, activePhaseIndex, triggeredPhaseIds, pendingMinigameHook, pendingCrewCutscene, nextTreehouse };
}

function buildVictoryOutcome(enemyDef: EnemyDef, state: GameState): BattleOutcome {
  const coinEvent = enemyDef.bossCoinId ? getBossCoinEvent(enemyDef.bossCoinId) : undefined;
  const safeRewardFlag =
    typeof enemyDef.rewardFlag === 'string' &&
    enemyDef.rewardFlag.length > 0 &&
    !POLLUTION_KEYS.has(enemyDef.rewardFlag)
      ? enemyDef.rewardFlag
      : undefined;
  return {
    status: 'victory',
    canRetry: false,
    revivePurchaseAllowed: false,
    rewardDollars: enemyDef.rewardDollars + state.ngPlusLevel * 20,
    rewardXp: enemyDef.rewardXp + state.ngPlusLevel * 25,
    rewardFun: enemyDef.rewardFun ?? 20,
    coinEvent,
    unlockedFlag: safeRewardFlag,
    summary: `Defeated ${enemyDef.name}! Earned $${enemyDef.rewardDollars + state.ngPlusLevel * 20} and ${enemyDef.rewardXp + state.ngPlusLevel * 25} XP.`
  };
}

function buildDefeatOutcome(enemyDef: EnemyDef): BattleOutcome {
  // STRICT INVARIANT: Defeat ALWAYS offers free retry and NEVER allows revive purchase!
  return {
    status: 'defeat',
    canRetry: true,
    revivePurchaseAllowed: false,
    rewardDollars: 0,
    rewardXp: 0,
    rewardFun: -5,
    summary: `${enemyDef.name} won that round! Regroup and retry for free anytime.`
  };
}

export function applyBattleAction(
  state: GameState,
  input: BattleActionInput,
  content: Pick<ContentRegistry, 'enemies' | 'moves' | 'items' | 'skills'>,
  rng: SeededRng
): BattleStepResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], soundCues: [] };
  }
  const battle = state.activeBattle;
  if (!battle || battle.status !== 'ongoing') {
    return {
      state,
      events: [{ type: 'error', message: 'No active ongoing battle.' }],
      coinEvents: [],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const enemyDef =
    typeof battle.enemyId === 'string' &&
    !POLLUTION_KEYS.has(battle.enemyId) &&
    Object.prototype.hasOwnProperty.call(content.enemies, battle.enemyId)
      ? content.enemies[battle.enemyId]
      : undefined;
  if (!enemyDef) {
    return {
      state,
      events: [{ type: 'error', message: `Missing enemy def: ${safeDescribeValue(battle.enemyId)}` }],
      coinEvents: [],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const activeRng = battle.turnRngState !== undefined ? createRngFromState(battle.turnRngState) : rng;
  const skillBonuses = getSkillCombatBonuses(state.unlockedSkills, content.skills);
  const log = battle.log.slice();
  const soundCues: SoundCue[] = [];
  const events: EngineEvent[] = [];
  const coinEvents: ShaniCoinEvent[] = [];

  let player = { ...battle.player, defending: false };
  let bench = { ...battle.bench };
  let enemy = { ...battle.enemy };
  let activeSibling = battle.activeSibling;
  let tagGauge = battle.tagGauge;
  let allyCharges = battle.allyCharges;
  let activePhaseIndex = battle.activePhaseIndex;
  let triggeredPhaseIds = battle.triggeredPhaseIds.slice();
  let pendingMinigameHook = battle.pendingMinigameHook;
  let pendingCrewCutscene = battle.pendingCrewCutscene;
  let lastDamageBreakdown: DamageBreakdown | undefined = battle.lastDamageBreakdown;
  let nextInventory = state.inventory;
  let nextTreehouse = state.treehouse;
  let skipEnemyTurn = false;
  let turnDamageDealt = 0;
  let playerStunClearedThisTurn = false;
  let enemyStunClearedThisTurn = false;
  const enemyAppliedPlayerStatuses = new Set<StatusEffectId>();
  const enemyHpBeforeAction = enemy.hp;

  // Player turn stun check
  if (hasStatus(player, 'stunned')) {
    log.push({
      turn: battle.turn,
      actor: 'player',
      message: `${player.name} is stunned and shakes it off!`
    });
    player.statuses = player.statuses.filter((s) => s.id !== 'stunned');
    player.stunImmunityTurns = 1;
    playerStunClearedThisTurn = true;
  } else if (input.kind === 'flee') {
    if (enemyDef.isBoss) {
      log.push({
        turn: battle.turn,
        actor: 'system',
        message: `Cannot flee from boss battle ${enemyDef.name}!`
      });
      return {
        state: { ...state, activeBattle: { ...battle, log, turnRngState: activeRng.getState() } },
        events: [{ type: 'error', message: 'Cannot flee from a boss battle.' }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    const outcome: BattleOutcome = {
      status: 'fled',
      canRetry: true,
      revivePurchaseAllowed: false,
      rewardDollars: 0,
      rewardXp: 0,
      rewardFun: 0,
      summary: `Escaped from ${enemyDef.name}.`
    };
    return {
      state: {
        ...state,
        activeBattle: {
          ...battle,
          status: 'fled',
          outcome,
          log: [...log, { turn: battle.turn, actor: 'player', message: 'Safely fled the battle!' }],
          turnRngState: activeRng.getState()
        }
      },
      events: [{ type: 'battle_ended', message: outcome.summary, data: { status: 'fled' } }],
      coinEvents: [],
      soundCues: [{ id: 'dog_escape' }]
    };
  } else if (input.kind === 'defend') {
    player.defending = true;
    player.energy = Math.min(player.maxEnergy, player.energy + 12);
    tagGauge = Math.min(100, tagGauge + 15);
    log.push({
      turn: battle.turn,
      actor: 'player',
      message: `${player.name} braced in Defend stance (0.5x incoming damage, +12 Energy)!`
    });
    soundCues.push({ id: 'shield_up' });
  } else if (input.kind === 'switch') {
    if (input.targetSibling !== 'asher' && input.targetSibling !== 'elliot') {
      return {
        state,
        events: [
          {
            type: 'error',
            message: `Invalid sibling target: ${safeDescribeValue(input.targetSibling)}`
          }
        ],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    if (input.targetSibling === activeSibling) {
      return {
        state,
        events: [{ type: 'error', message: `${player.name} is already active!` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    const prevPlayer = player;
    player = { ...bench, defending: false };
    bench = prevPlayer;
    activeSibling = input.targetSibling;
    tagGauge = Math.min(100, tagGauge + 15);
    log.push({
      turn: battle.turn,
      actor: 'player',
      message: `Tagged in ${player.name}!`
    });
    soundCues.push({ id: 'tag_switch' });
  } else if (input.kind === 'item') {
    const isValidItemId = typeof input.itemId === 'string' && !POLLUTION_KEYS.has(input.itemId);
    const count =
      isValidItemId && Object.prototype.hasOwnProperty.call(nextInventory.items, input.itemId)
        ? nextInventory.items[input.itemId] ?? 0
        : 0;
    const itemDef =
      isValidItemId && Object.prototype.hasOwnProperty.call(content.items, input.itemId)
        ? content.items[input.itemId]
        : undefined;
    if (!Number.isFinite(count) || Math.floor(count) <= 0 || !itemDef) {
      return {
        state,
        events: [{ type: 'error', message: `Item not available: ${safeDescribeValue(input.itemId)}` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }

    const isPrankItem = input.itemId === 'fd_mango_sticky_rice' || Boolean(itemDef.isPrank);
    const rawHeal = itemDef.battleHeal ?? itemDef.energyRestore ?? 35;
    if (!isPrankItem && (typeof rawHeal !== 'number' || !Number.isFinite(rawHeal) || rawHeal < 0)) {
      return {
        state,
        events: [{ type: 'error', message: `Invalid heal value on item: ${itemDef.name}` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }

    const updatedItems = { ...nextInventory.items };
    const remaining = Math.floor(count) - 1;
    if (remaining <= 0) delete updatedItems[input.itemId];
    else updatedItems[input.itemId] = remaining;
    nextInventory = { ...nextInventory, items: updatedItems };

    if (isPrankItem) {
      enemy.statuses = addOrRefreshStatus(enemy.statuses, 'salty', 2);
      log.push({
        turn: battle.turn,
        actor: 'player',
        message: `Threw Mango Sticky Rice! "NOT A TREAT!" ${enemy.name} became Salty (-15% dmg)!`,
        statusApplied: 'salty'
      });
      soundCues.push({ id: 'fart_brass' });
    } else {
      const heal = Math.max(0, Math.round(rawHeal));
      player.hp = Math.min(player.maxHp, player.hp + heal);
      if (itemDef.battleStatus) {
        player.statuses = addOrRefreshStatus(
          player.statuses,
          itemDef.battleStatus,
          itemDef.battleBuffTurns ?? 2
        );
      }
      log.push({
        turn: battle.turn,
        actor: 'player',
        message: `Used ${itemDef.name}! Restored ${heal} HP.`,
        heal
      });
      soundCues.push({ id: 'heal_chime' });
    }
  } else if (input.kind === 'ally') {
    if (allyCharges <= 0) {
      return {
        state,
        events: [{ type: 'error', message: 'No ally summon charges left!' }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    allyCharges -= 1;
    const safeAllyId = safeDescribeValue(input.allyId);
    const allyMove: MoveDef = {
      id: `ally_${safeAllyId}`,
      name: `${safeAllyId} Assist`,
      description: 'Crew assist!',
      element: resolveAllyElement(safeAllyId),
      category: 'special',
      power: 55,
      energyCost: 0,
      accuracy: 1
    };
    const breakdown = computeDamageBreakdown(player, enemy, allyMove, activeRng, {
      timing: 'good',
      skillDamageBonus: skillBonuses.damageBonus
    });
    enemy.hp = Math.max(0, enemy.hp - breakdown.finalDamage);
    player.statuses = addOrRefreshStatus(player.statuses, 'hyped', 2);
    tagGauge = Math.min(100, tagGauge + 25);
    lastDamageBreakdown = breakdown;
    log.push({
      turn: battle.turn,
      actor: 'ally',
      message: `${safeAllyId} leaped in to assist for ${breakdown.finalDamage} damage and hyped the team!`,
      damage: breakdown,
      statusApplied: 'hyped'
    });
    soundCues.push({ id: 'ally_summon' });
  } else if (input.kind === 'tag_combo') {
    if (tagGauge < TAG_COMBO_COST) {
      return {
        state,
        events: [{ type: 'error', message: `Tag Gauge needs ${TAG_COMBO_COST} (at ${tagGauge}).` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    tagGauge = 0;
    const comboMove: MoveDef = {
      id: 'sibling_tag_combo',
      name: 'Asher & Elliot Treehouse Combo',
      description: 'Dual-sibling signature strike!',
      element: 'heart',
      category: 'tag_combo',
      power: TAG_COMBO_POWER,
      energyCost: 0,
      accuracy: 1,
      isTagCombo: true
    };
    const breakdown = computeDamageBreakdown(player, enemy, comboMove, activeRng, {
      timing: input.timing,
      requestedTimingMultiplier: input.timingMultiplier,
      skillDamageBonus: skillBonuses.damageBonus + 0.15
    });
    enemy.hp = Math.max(0, enemy.hp - breakdown.finalDamage);
    lastDamageBreakdown = breakdown;
    log.push({
      turn: battle.turn,
      actor: 'player',
      message: `DUAL-SIBLING TAG COMBO! Dealt ${breakdown.finalDamage} massive damage!`,
      damage: breakdown
    });
    soundCues.push({ id: 'tag_combo_hit' });
  } else if (input.kind === 'move') {
    const move =
      typeof input.moveId === 'string' &&
      !POLLUTION_KEYS.has(input.moveId) &&
      Object.prototype.hasOwnProperty.call(content.moves, input.moveId)
        ? content.moves[input.moveId]
        : undefined;
    if (!move) {
      return {
        state,
        events: [{ type: 'error', message: `Unknown move: ${safeDescribeValue(input.moveId)}` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    if (move.isTagCombo || move.category === 'tag_combo' || move.requiresAlly) {
      return {
        state,
        events: [{ type: 'error', message: `${move.name} must be triggered as a Tag Combo!` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    if (move.character && move.character !== 'both' && move.character !== activeSibling) {
      return {
        state,
        events: [{ type: 'error', message: `${move.name} is exclusive to ${move.character}!` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    if (move.id.startsWith('enm_') || input.moveId.startsWith('enm_')) {
      return {
        state,
        events: [{ type: 'error', message: `${move.name} is an enemy-only move!` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    if (player.energy < move.energyCost) {
      return {
        state,
        events: [{ type: 'error', message: `Not enough battle energy for ${move.name}!` }],
        coinEvents: [],
        soundCues: [{ id: 'ui_deny' }]
      };
    }
    player.energy = Math.max(0, player.energy - move.energyCost);
    tagGauge = Math.min(100, tagGauge + 25);

    if (move.category === 'heal') {
      const heal = Math.max(10, Math.round((move.healAmount ?? 30) + player.intel * 1.2));
      player.hp = Math.min(player.maxHp, player.hp + heal);
      if (move.cleanseSelf) {
        player.statuses = player.statuses.filter((s) => s.id !== 'burn' && s.id !== 'salty' && s.id !== 'greased');
      }
      log.push({
        turn: battle.turn,
        actor: 'player',
        message: `${player.name} used ${move.name} and restored ${heal} HP!`,
        heal
      });
      soundCues.push({ id: move.soundCue ?? 'heal_chime' });
    } else if (move.category === 'support') {
      if (move.cleanseSelf) {
        player.statuses = player.statuses.filter((s) => s.id !== 'burn' && s.id !== 'salty' && s.id !== 'greased');
      }
      if (move.statusEffect) {
        player.statuses = addOrRefreshStatus(
          player.statuses,
          move.statusEffect,
          move.statusTurns ?? 3
        );
      }
      log.push({
        turn: battle.turn,
        actor: 'player',
        message: `${player.name} used ${move.name}!`,
        statusApplied: move.statusEffect
      });
      soundCues.push({ id: move.soundCue ?? 'buff_up' });
    } else {
      const moveAccuracy = Number.isFinite(move.accuracy) ? Math.max(0, Math.min(1, move.accuracy)) : 1;
      if (!activeRng.chance(moveAccuracy)) {
        log.push({
          turn: battle.turn,
          actor: 'player',
          message: `${player.name} used ${move.name}, but it missed!`
        });
        soundCues.push({ id: 'ui_deny' });
      } else {
        const breakdown = computeDamageBreakdown(player, enemy, move, activeRng, {
          timing: input.timing,
          requestedTimingMultiplier: input.timingMultiplier,
          skillDamageBonus: skillBonuses.damageBonus
        });
        enemy.hp = Math.max(0, enemy.hp - breakdown.finalDamage);
        lastDamageBreakdown = breakdown;
        let statusApplied: StatusEffectId | undefined;
        let stunImmuneNote = '';
        if (
          move.statusEffect &&
          activeRng.chance(move.statusChance ?? 1)
        ) {
          if (move.statusEffect === 'stunned' && enemy.stunImmunityTurns > 0) {
            stunImmuneNote = ` (${enemy.name} is stun-immune!)`;
          } else {
            enemy.statuses = addOrRefreshStatus(
              enemy.statuses,
              move.statusEffect,
              move.statusTurns ?? 2
            );
            statusApplied = move.statusEffect;
          }
        }
        log.push({
          turn: battle.turn,
          actor: 'player',
          message: `${player.name} used ${move.name}! Dealt ${breakdown.finalDamage} dmg${breakdown.isCrit ? ' (CRIT!)' : ''}${statusApplied ? ` [${statusApplied}]` : ''}.${stunImmuneNote}`,
          damage: breakdown,
          statusApplied
        });
        soundCues.push({ id: move.soundCue ?? (breakdown.isCrit ? 'hit_crit' : 'hit_normal') });
      }
    }
  } else {
    return {
      state,
      events: [
        {
          type: 'error',
          message: `Unknown battle action kind: ${safeDescribeValue((input as { kind?: unknown }).kind)}`
        }
      ],
      coinEvents: [],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  // Boss phase transitions (clamps HP to lowest crossed threshold so bursts never skip hooks)
  const phaseRes = applyBossPhaseTransitions({
    enemyDef,
    turn: battle.turn,
    enemy,
    activePhaseIndex,
    triggeredPhaseIds,
    pendingMinigameHook,
    pendingCrewCutscene,
    nextTreehouse,
    log,
    events,
    soundCues
  });
  enemy = phaseRes.enemy;
  activePhaseIndex = phaseRes.activePhaseIndex;
  triggeredPhaseIds = phaseRes.triggeredPhaseIds;
  pendingMinigameHook = phaseRes.pendingMinigameHook;
  pendingCrewCutscene = phaseRes.pendingCrewCutscene;
  nextTreehouse = phaseRes.nextTreehouse;
  turnDamageDealt += Math.max(0, enemyHpBeforeAction - enemy.hp);

  // Check enemy defeat
  if (enemy.hp <= 0) {
    skipEnemyTurn = true;
    const outcome = buildVictoryOutcome(enemyDef, state);
    if (outcome.coinEvent) coinEvents.push(outcome.coinEvent);
    log.push({
      turn: battle.turn,
      actor: 'system',
      message: outcome.summary
    });
    const nextBattle: BattleState = {
      ...battle,
      player,
      bench,
      enemy,
      activeSibling,
      tagGauge,
      allyCharges,
      activePhaseIndex,
      triggeredPhaseIds,
      pendingMinigameHook,
      pendingCrewCutscene,
      status: 'victory',
      outcome,
      log,
      lastDamageBreakdown,
      turnRngState: activeRng.getState()
    };

    const nextDefeated = state.defeatedEnemies.includes(enemyDef.id)
      ? state.defeatedEnemies
      : [...state.defeatedEnemies, enemyDef.id];
    const nextFlags =
      typeof enemyDef.rewardFlag === 'string' &&
      enemyDef.rewardFlag.length > 0 &&
      !POLLUTION_KEYS.has(enemyDef.rewardFlag)
        ? { ...state.flags, [enemyDef.rewardFlag]: true }
        : state.flags;

    if (enemyDef.id === 'evil_hamburger_part1') {
      nextTreehouse = { ...nextTreehouse, evilHamburgerPart1Defeated: true };
    }
    if (enemyDef.id === 'evil_hamburger_part2') {
      nextTreehouse = { ...nextTreehouse, evilHamburgerPart2Defeated: true, fireDamageActive: false };
    }

    const rewardRes = applyStatDelta(
      {
        ...state,
        activeSibling,
        inventory: nextInventory,
        treehouse: nextTreehouse,
        flags: nextFlags,
        defeatedEnemies: nextDefeated,
        activeBattle: nextBattle,
        statsHistory: {
          ...state.statsHistory,
          totalBattlesWon: state.statsHistory.totalBattlesWon + 1,
          totalDamageDealt: state.statsHistory.totalDamageDealt + turnDamageDealt
        }
      },
      {
        dollars: outcome.rewardDollars,
        xp: outcome.rewardXp,
        fun: outcome.rewardFun
      },
      { skipFunMultiplier: true, allowBlackout: false }
    );

    return {
      state: rewardRes.state,
      events: [
        ...events,
        ...rewardRes.events,
        {
          type: 'battle_ended',
          message: outcome.summary,
          data: { status: 'victory', enemyId: enemyDef.id, revivePurchaseAllowed: false }
        }
      ],
      coinEvents,
      soundCues: [...soundCues, { id: 'victory_chime' }]
    };
  }

  // Enemy turn
  if (!skipEnemyTurn) {
    if (hasStatus(enemy, 'stunned')) {
      log.push({
        turn: battle.turn,
        actor: 'enemy',
        message: `${enemy.name} is stunned and skips its turn!`
      });
      enemy.statuses = enemy.statuses.filter((s) => s.id !== 'stunned');
      enemy.stunImmunityTurns = 1;
      enemyStunClearedThisTurn = true;
    } else {
      const phaseMoves =
        activePhaseIndex >= 0 && enemyDef.phases?.[activePhaseIndex]
          ? enemyDef.phases[activePhaseIndex]!.moveIds
          : enemyDef.moveIds;
      const movePool = phaseMoves.length > 0 ? phaseMoves : enemyDef.moveIds;
      const chosenId = movePool.length > 0 ? activeRng.pick(movePool) : '';
      const enemyMove: MoveDef = (
        Object.prototype.hasOwnProperty.call(content.moves, chosenId)
          ? content.moves[chosenId]
          : undefined
      ) ?? {
        id: 'enemy_chomp',
        name: 'Power Bite',
        description: 'A chomp!',
        element: enemyDef.element,
        category: 'physical',
        power: 35,
        energyCost: 0,
        accuracy: 1
      };

      const enemyAccuracy = Number.isFinite(enemyMove.accuracy)
        ? Math.max(0, Math.min(1, enemyMove.accuracy))
        : 1;
      if (!activeRng.chance(enemyAccuracy)) {
        log.push({
          turn: battle.turn,
          actor: 'enemy',
          message: `${enemy.name} used ${enemyMove.name}, but it missed!`
        });
      } else {
        const breakdown = computeDamageBreakdown(enemy, player, enemyMove, activeRng, {
          timing: 'miss',
          targetDefenseBonus: skillBonuses.defenseBonus
        });
        player.hp = Math.max(0, player.hp - breakdown.finalDamage);
        let stunImmuneNote = '';
        if (enemyMove.statusEffect && activeRng.chance(enemyMove.statusChance ?? 0.35)) {
          if (enemyMove.statusEffect === 'stunned' && player.stunImmunityTurns > 0) {
            stunImmuneNote = ` (${player.name} is stun-immune!)`;
          } else {
            player.statuses = addOrRefreshStatus(
              player.statuses,
              enemyMove.statusEffect,
              enemyMove.statusTurns ?? 2
            );
            enemyAppliedPlayerStatuses.add(enemyMove.statusEffect);
          }
        }
        log.push({
          turn: battle.turn,
          actor: 'enemy',
          message: `${enemy.name} used ${enemyMove.name}! Dealt ${breakdown.finalDamage} dmg${breakdown.isBlocked ? ' (blocked!)' : ''}.${stunImmuneNote}`,
          damage: breakdown
        });
        soundCues.push({ id: breakdown.isBlocked ? 'shield_hit' : 'enemy_hit' });
      }
    }
  }

  // Check direct enemy KO on player BEFORE end-of-turn burn ticks!
  if (player.hp <= 0) {
    const outcome = buildDefeatOutcome(enemyDef);
    log.push({
      turn: battle.turn,
      actor: 'system',
      message: outcome.summary
    });
    return {
      state: {
        ...state,
        activeSibling,
        inventory: nextInventory,
        treehouse: nextTreehouse,
        activeBattle: {
          ...battle,
          player,
          bench,
          enemy,
          activeSibling,
          tagGauge,
          allyCharges,
          activePhaseIndex,
          triggeredPhaseIds,
          pendingMinigameHook,
          pendingCrewCutscene,
          status: 'defeat',
          outcome,
          log,
          lastDamageBreakdown,
          turnRngState: activeRng.getState()
        },
        statsHistory: {
          ...state.statsHistory,
          totalBattlesLost: state.statsHistory.totalBattlesLost + 1,
          totalDamageDealt: state.statsHistory.totalDamageDealt + turnDamageDealt
        }
      },
      events: [
        ...events,
        {
          type: 'battle_ended',
          message: outcome.summary,
          data: { status: 'defeat', canRetry: true, revivePurchaseAllowed: false }
        }
      ],
      coinEvents: [],
      soundCues: [...soundCues, { id: 'battle_defeat' }]
    };
  }

  // End-of-turn status ticks
  const playerTick = tickEndOfTurnStatuses(player, battle.turn, 'player', log, {
    skipStunImmunityTick: playerStunClearedThisTurn,
    skipStatusIds: enemyAppliedPlayerStatuses
  });
  player = playerTick.combatant;

  const enemyHpBeforeBurn = enemy.hp;
  const enemyTick = tickEndOfTurnStatuses(enemy, battle.turn, 'enemy', log, {
    skipStunImmunityTick: enemyStunClearedThisTurn
  });
  enemy = enemyTick.combatant;

  // Guard burn damage against skipping boss phase hooks
  const burnPhaseRes = applyBossPhaseTransitions({
    enemyDef,
    turn: battle.turn,
    enemy,
    activePhaseIndex,
    triggeredPhaseIds,
    pendingMinigameHook,
    pendingCrewCutscene,
    nextTreehouse,
    log,
    events,
    soundCues
  });
  enemy = burnPhaseRes.enemy;
  activePhaseIndex = burnPhaseRes.activePhaseIndex;
  triggeredPhaseIds = burnPhaseRes.triggeredPhaseIds;
  pendingMinigameHook = burnPhaseRes.pendingMinigameHook;
  pendingCrewCutscene = burnPhaseRes.pendingCrewCutscene;
  nextTreehouse = burnPhaseRes.nextTreehouse;
  const actualEnemyBurnDealt = Math.max(0, enemyHpBeforeBurn - enemy.hp);
  turnDamageDealt += actualEnemyBurnDealt;
  if (actualEnemyBurnDealt < enemyTick.burnDamageDealt && enemyTick.burnLogEntries.length > 0) {
    let excess = enemyTick.burnDamageDealt - actualEnemyBurnDealt;
    for (let i = enemyTick.burnLogEntries.length - 1; i >= 0 && excess > 0; i -= 1) {
      const ref = enemyTick.burnLogEntries[i]!;
      const reduction = Math.min(ref.amount, excess);
      const adjusted = ref.amount - reduction;
      excess -= reduction;
      const entry = log[ref.index];
      if (entry) {
        log[ref.index] = {
          ...entry,
          message: `${enemy.name} took ${adjusted} burn damage!`
        };
      }
    }
  }

  // Double-burn KO tiebreaker: if both combatants hit 0 HP from end-of-turn burn,
  // enemy defeat resolves first (player victory, revivePurchaseAllowed: false).
  if (enemy.hp <= 0) {
    const outcome = buildVictoryOutcome(enemyDef, state);
    if (outcome.coinEvent) coinEvents.push(outcome.coinEvent);
    if (enemyDef.id === 'evil_hamburger_part1') {
      nextTreehouse = { ...nextTreehouse, evilHamburgerPart1Defeated: true };
    }
    if (enemyDef.id === 'evil_hamburger_part2') {
      nextTreehouse = { ...nextTreehouse, evilHamburgerPart2Defeated: true, fireDamageActive: false };
    }
    const rewardRes = applyStatDelta(
      {
        ...state,
        activeSibling,
        inventory: nextInventory,
        treehouse: nextTreehouse,
        defeatedEnemies: state.defeatedEnemies.includes(enemyDef.id)
          ? state.defeatedEnemies
          : [...state.defeatedEnemies, enemyDef.id],
        flags:
          typeof enemyDef.rewardFlag === 'string' &&
          enemyDef.rewardFlag.length > 0 &&
          !POLLUTION_KEYS.has(enemyDef.rewardFlag)
            ? { ...state.flags, [enemyDef.rewardFlag]: true }
            : state.flags,
        activeBattle: {
          ...battle,
          player,
          bench,
          enemy,
          activeSibling,
          tagGauge,
          allyCharges,
          activePhaseIndex,
          triggeredPhaseIds,
          pendingMinigameHook,
          pendingCrewCutscene,
          status: 'victory',
          outcome,
          log: [...log, { turn: battle.turn, actor: 'system', message: outcome.summary }],
          lastDamageBreakdown,
          turnRngState: activeRng.getState()
        },
        statsHistory: {
          ...state.statsHistory,
          totalBattlesWon: state.statsHistory.totalBattlesWon + 1,
          totalDamageDealt: state.statsHistory.totalDamageDealt + turnDamageDealt
        }
      },
      {
        dollars: outcome.rewardDollars,
        xp: outcome.rewardXp,
        fun: outcome.rewardFun
      },
      { skipFunMultiplier: true, allowBlackout: false }
    );
    return {
      state: rewardRes.state,
      events: [
        ...events,
        ...rewardRes.events,
        {
          type: 'battle_ended',
          message: outcome.summary,
          data: { status: 'victory', enemyId: enemyDef.id, revivePurchaseAllowed: false }
        }
      ],
      coinEvents,
      soundCues: [...soundCues, { id: 'victory_chime' }]
    };
  }

  // Check player burn defeat (ZERO revive purchase!)
  if (player.hp <= 0) {
    const outcome = buildDefeatOutcome(enemyDef);
    log.push({
      turn: battle.turn,
      actor: 'system',
      message: outcome.summary
    });
    return {
      state: {
        ...state,
        activeSibling,
        inventory: nextInventory,
        treehouse: nextTreehouse,
        activeBattle: {
          ...battle,
          player,
          bench,
          enemy,
          activeSibling,
          tagGauge,
          allyCharges,
          activePhaseIndex,
          triggeredPhaseIds,
          pendingMinigameHook,
          pendingCrewCutscene,
          status: 'defeat',
          outcome,
          log,
          lastDamageBreakdown,
          turnRngState: activeRng.getState()
        },
        statsHistory: {
          ...state.statsHistory,
          totalBattlesLost: state.statsHistory.totalBattlesLost + 1,
          totalDamageDealt: state.statsHistory.totalDamageDealt + turnDamageDealt
        }
      },
      events: [
        ...events,
        {
          type: 'battle_ended',
          message: outcome.summary,
          data: { status: 'defeat', canRetry: true, revivePurchaseAllowed: false }
        }
      ],
      coinEvents: [],
      soundCues: [...soundCues, { id: 'battle_defeat' }]
    };
  }

  return {
    state: {
      ...state,
      activeSibling,
      inventory: nextInventory,
      treehouse: nextTreehouse,
      activeBattle: {
        ...battle,
        turn: battle.turn + 1,
        player,
        bench,
        enemy,
        activeSibling,
        tagGauge,
        allyCharges,
        activePhaseIndex,
        triggeredPhaseIds,
        pendingMinigameHook,
        pendingCrewCutscene,
        log,
        lastDamageBreakdown,
        turnRngState: activeRng.getState()
      },
      statsHistory: {
        ...state.statsHistory,
        totalDamageDealt: state.statsHistory.totalDamageDealt + turnDamageDealt
      }
    },
    events: [
      ...events,
      { type: 'battle_turn', message: `Turn ${battle.turn} resolved.`, data: { turn: battle.turn } }
    ],
    coinEvents,
    soundCues
  };
}

export function finishBattle(state: GameState): GameState {
  if (!state.activeBattle || state.activeBattle.status === 'ongoing') {
    return state;
  }
  return {
    ...state,
    mode: state.mode === 'battle' ? 'playing' : state.mode,
    activeBattle: null
  };
}
