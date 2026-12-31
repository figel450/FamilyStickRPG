import { safeDescribeValue } from './shaniCoins';
import { checkBlackout, isLateNight } from './time';
import type {
  CoreStatKey,
  DialogRequest,
  EngineEvent,
  GameState,
  SkillDef,
  SoundCue,
  StatDelta
} from './types';

export const MIN_FUN = -100;
export const MAX_FUN = 100;
export const MAX_LEVEL = 30;
export const MAX_XP = 10_000_000;
export const MAX_STAT_GAIN_MULT = 2.75;
export const MIN_STAT_GAIN_MULT = 0.5;
export const BENTO_STAT_BONUS = 0.15;
export const DUMPLING_STAT_BONUS = 0.5;
export const ESPRESSO_INTEL_BONUS = 0.2;

export function clampFun(fun: number): number {
  if (!Number.isFinite(fun)) return 0;
  return Math.max(MIN_FUN, Math.min(MAX_FUN, Math.round(fun)));
}

/**
 * Fun stat multiplier:
 * - fun >= 0 -> 1.0 .. 1.5 (+0% .. +50%)
 * - fun < 0  -> 0.75 .. 1.0 (-25% .. 0%, NEVER 0 softlock!)
 */
export function getFunStatMultiplier(fun: number): number {
  const c = clampFun(fun);
  if (c >= 0) {
    return 1 + 0.5 * (c / 100);
  }
  return Math.max(0.75, 1 + 0.25 * (c / 100));
}

/**
 * Fun energy cost multiplier:
 * - fun >= 0 -> 1.0 .. 0.7 (-0% .. -30%, NEVER 0-cost exploit!)
 * - fun < 0  -> 1.0 .. 1.3 (+0% .. +30%)
 */
export function getFunEnergyCostMultiplier(fun: number): number {
  const c = clampFun(fun);
  if (c >= 0) {
    return Math.max(0.7, 1 - 0.3 * (c / 100));
  }
  return Math.min(1.3, 1 + 0.3 * (-c / 100));
}

export function getXpRequiredForNextLevel(level: number): number {
  const k = Math.max(0, Math.trunc(level) - 1);
  return 50 + 30 * k + 2 * k * k;
}

export function getSkillPointsForLevel(newLevel: number): number {
  return newLevel === 10 || newLevel === 20 || newLevel === 30 ? 2 : 1;
}

export function getLateNightPenaltyMultiplier(
  state: Pick<GameState, 'clockMinutes' | 'mutators'>,
  skipLatePenalty = false
): number {
  if (skipLatePenalty || state.mutators.includes('no_late_penalty')) {
    return 1;
  }
  return isLateNight(state.clockMinutes) ? 2 : 1;
}

export function getTotalStatGainMultiplier(
  state: Pick<GameState, 'fun' | 'buffs' | 'companion' | 'unlockedSkills'>,
  statKey: CoreStatKey,
  skills: Record<string, SkillDef> = {}
): number {
  // Always computed from pre-action fun!
  let mult = getFunStatMultiplier(state.fun);

  if (state.buffs.dumplingTimer > 0) {
    mult += DUMPLING_STAT_BONUS;
  }
  if (state.companion && state.companion.remainingMinutes > 0) {
    mult += Math.max(0, state.companion.statGainBonus);
  }
  if (state.buffs.hasBentoBonus && (statKey === 'intel' || statKey === 'crafting')) {
    mult += BENTO_STAT_BONUS;
  }
  if (state.buffs.espressoFocusTimer > 0 && statKey === 'intel') {
    mult += ESPRESSO_INTEL_BONUS;
  }

  for (const skillId of state.unlockedSkills) {
    const skill = Object.prototype.hasOwnProperty.call(skills, skillId) ? skills[skillId] : undefined;
    if (!skill || !skill.statGainBonus) continue;
    if (!skill.targetStat || skill.targetStat === statKey) {
      mult += skill.statGainBonus;
    }
  }

  return Math.max(MIN_STAT_GAIN_MULT, Math.min(MAX_STAT_GAIN_MULT, mult));
}

export function getTotalEnergyCostMultiplier(
  state: Pick<GameState, 'fun' | 'clockMinutes' | 'mutators' | 'companion' | 'unlockedSkills'>,
  skills: Record<string, SkillDef> = {},
  skipLatePenalty = false
): number {
  let mult = getFunEnergyCostMultiplier(state.fun);
  mult *= getLateNightPenaltyMultiplier(state, skipLatePenalty);

  if (state.companion && state.companion.remainingMinutes > 0) {
    const discount = Math.max(0, Math.min(0.35, state.companion.energyDiscount));
    mult *= 1 - discount;
  }

  let skillDiscount = 0;
  for (const skillId of state.unlockedSkills) {
    const skill = Object.prototype.hasOwnProperty.call(skills, skillId) ? skills[skillId] : undefined;
    if (skill?.energyDiscount) {
      skillDiscount += skill.energyDiscount;
    }
  }
  mult *= 1 - Math.min(0.3, Math.max(0, skillDiscount));

  return Math.max(0.45, mult);
}

export function getSkillCombatBonuses(
  unlockedSkills: readonly string[],
  skills: Record<string, SkillDef> = {}
): {
  damageBonus: number;
  defenseBonus: number;
  printBonus: number;
  dollarsBonus: number;
  funBonus: number;
} {
  let damageBonus = 0;
  let defenseBonus = 0;
  let printBonus = 0;
  let dollarsBonus = 0;
  let funBonus = 0;
  for (const id of unlockedSkills) {
    const s = Object.prototype.hasOwnProperty.call(skills, id) ? skills[id] : undefined;
    if (!s) continue;
    damageBonus += typeof s.combatDamageBonus === 'number' && Number.isFinite(s.combatDamageBonus) ? s.combatDamageBonus : 0;
    defenseBonus += typeof s.combatDefenseBonus === 'number' && Number.isFinite(s.combatDefenseBonus) ? s.combatDefenseBonus : 0;
    printBonus += typeof s.printBonus === 'number' && Number.isFinite(s.printBonus) ? s.printBonus : 0;
    dollarsBonus += typeof s.dollarsBonus === 'number' && Number.isFinite(s.dollarsBonus) ? s.dollarsBonus : 0;
    funBonus += typeof s.funBonus === 'number' && Number.isFinite(s.funBonus) ? s.funBonus : 0;
  }
  return { damageBonus, defenseBonus, printBonus, dollarsBonus, funBonus };
}

export interface ApplyStatDeltaOptions {
  skills?: Record<string, SkillDef>;
  skipFunMultiplier?: boolean;
  skipLatePenalty?: boolean;
  allowBlackout?: boolean;
  source?: string;
}

export interface ApplyStatDeltaResult {
  state: GameState;
  events: EngineEvent[];
  dialogRequests: DialogRequest[];
  soundCues: SoundCue[];
  levelsGained: number;
  triggeredBlackout: boolean;
}

/**
 * Pure, non-mutating stat delta application.
 * - Pre-action fun is used for multipliers before delta.fun updates state.fun.
 * - Positive energy costs and positive core stat gains enforce hard floor >= 1.
 * - Dollars are NEVER Fun-multiplied.
 */
export function applyStatDelta(
  state: GameState,
  delta: StatDelta,
  options: ApplyStatDeltaOptions = {}
): ApplyStatDeltaResult {
  if (state.mode === 'game_over') {
    return {
      state,
      events: [],
      dialogRequests: [],
      soundCues: [],
      levelsGained: 0,
      triggeredBlackout: false
    };
  }
  const skills = options.skills ?? {};
  const events: EngineEvent[] = [];
  const dialogRequests: DialogRequest[] = [];
  const soundCues: SoundCue[] = [];

  // Snapshot pre-action fun BEFORE mutating/updating fun!
  const preActionState = state;

  let nextMaxEnergy = state.maxEnergy;
  if (typeof delta.maxEnergy === 'number' && Number.isFinite(delta.maxEnergy)) {
    nextMaxEnergy = Math.max(50, Math.min(300, Math.round(state.maxEnergy + delta.maxEnergy)));
  }

  let nextEnergy = state.energy;
  let energySpent = 0;
  if (typeof delta.energy === 'number' && Number.isFinite(delta.energy) && delta.energy !== 0) {
    if (delta.energy < 0) {
      const baseCost = Math.abs(delta.energy);
      const costMult = options.skipFunMultiplier
        ? getLateNightPenaltyMultiplier(preActionState, options.skipLatePenalty)
        : getTotalEnergyCostMultiplier(preActionState, skills, options.skipLatePenalty);
      const scaledCost = Math.max(1, Math.round(baseCost * costMult));
      nextEnergy = Math.max(0, state.energy - scaledCost);
      energySpent = Math.min(state.energy, scaledCost);
    } else {
      nextEnergy = Math.min(nextMaxEnergy, state.energy + Math.round(delta.energy));
    }
  } else {
    nextEnergy = Math.min(nextMaxEnergy, nextEnergy);
  }

  let nextIntel = state.intel;
  if (typeof delta.intel === 'number' && Number.isFinite(delta.intel) && delta.intel !== 0) {
    if (delta.intel > 0) {
      const mult = options.skipFunMultiplier
        ? 1
        : getTotalStatGainMultiplier(preActionState, 'intel', skills);
      const gain = Math.max(1, Math.round(delta.intel * mult));
      nextIntel = Math.max(0, state.intel + gain);
    } else {
      nextIntel = Math.max(0, state.intel + Math.round(delta.intel));
    }
  }

  let nextStrength = state.strength;
  if (typeof delta.strength === 'number' && Number.isFinite(delta.strength) && delta.strength !== 0) {
    if (delta.strength > 0) {
      const mult = options.skipFunMultiplier
        ? 1
        : getTotalStatGainMultiplier(preActionState, 'strength', skills);
      const gain = Math.max(1, Math.round(delta.strength * mult));
      nextStrength = Math.max(0, state.strength + gain);
    } else {
      nextStrength = Math.max(0, state.strength + Math.round(delta.strength));
    }
  }

  let nextCrafting = state.crafting;
  if (typeof delta.crafting === 'number' && Number.isFinite(delta.crafting) && delta.crafting !== 0) {
    if (delta.crafting > 0) {
      const mult = options.skipFunMultiplier
        ? 1
        : getTotalStatGainMultiplier(preActionState, 'crafting', skills);
      const gain = Math.max(1, Math.round(delta.crafting * mult));
      nextCrafting = Math.max(0, state.crafting + gain);
    } else {
      nextCrafting = Math.max(0, state.crafting + Math.round(delta.crafting));
    }
  }

  // Dollars are NEVER Fun-multiplied!
  let nextDollars = state.dollars;
  let dollarsEarned = 0;
  let dollarsSpent = 0;
  if (typeof delta.dollars === 'number' && Number.isFinite(delta.dollars) && delta.dollars !== 0) {
    const rounded = Math.round(delta.dollars);
    if (rounded > 0) {
      nextDollars = state.dollars + rounded;
      dollarsEarned = rounded;
    } else {
      dollarsSpent = Math.min(state.dollars, Math.abs(rounded));
      nextDollars = Math.max(0, state.dollars + rounded);
    }
  }

  // Apply Fun change AFTER reading pre-action fun for multipliers!
  const nextFun =
    typeof delta.fun === 'number' && Number.isFinite(delta.fun)
      ? clampFun(state.fun + delta.fun)
      : state.fun;

  // XP & level ups
  let nextXp = state.xp;
  let nextLevel = state.level;
  let nextSkillPoints = state.skillPoints;
  let levelsGained = 0;

  if (typeof delta.xp === 'number' && Number.isFinite(delta.xp) && delta.xp > 0) {
    nextXp = state.xp + Math.round(delta.xp);
    while (nextLevel < MAX_LEVEL) {
      const needed = getXpRequiredForNextLevel(nextLevel);
      if (nextXp < needed) break;
      nextXp -= needed;
      nextLevel += 1;
      levelsGained += 1;
      const spAward = getSkillPointsForLevel(nextLevel);
      nextSkillPoints += spAward;
      events.push({
        type: 'level_up',
        message: `Level Up! Reached Level ${nextLevel} (+${spAward} Skill Point${spAward > 1 ? 's' : ''}).`,
        data: { level: nextLevel, skillPointsAwarded: spAward }
      });
      soundCues.push({ id: 'level_up' });
    }
    if (nextLevel >= MAX_LEVEL) {
      nextLevel = MAX_LEVEL;
    }
    // Post-L30 prestige XP is bounded at MAX_XP to stay consistent with save sanitization
    nextXp = Math.min(MAX_XP, nextXp);
  }

  let nextState: GameState = {
    ...state,
    energy: nextEnergy,
    maxEnergy: nextMaxEnergy,
    fun: nextFun,
    intel: nextIntel,
    strength: nextStrength,
    crafting: nextCrafting,
    dollars: nextDollars,
    xp: nextXp,
    level: nextLevel,
    skillPoints: nextSkillPoints,
    statsHistory: {
      ...state.statsHistory,
      totalDollarsEarned: state.statsHistory.totalDollarsEarned + dollarsEarned,
      totalDollarsSpent: state.statsHistory.totalDollarsSpent + dollarsSpent,
      totalEnergySpent: state.statsHistory.totalEnergySpent + energySpent
    }
  };

  let triggeredBlackout = false;
  if (
    options.allowBlackout !== false &&
    typeof delta.energy === 'number' &&
    delta.energy < 0 &&
    nextState.energy <= 0
  ) {
    const bo = checkBlackout(nextState, { force: true, reason: options.source });
    nextState = bo.state;
    events.push(...bo.events);
    dialogRequests.push(...bo.dialogRequests);
    soundCues.push(...bo.soundCues);
    triggeredBlackout = true;
  }

  return {
    state: nextState,
    events,
    dialogRequests,
    soundCues,
    levelsGained,
    triggeredBlackout
  };
}

export interface UnlockSkillResult {
  state: GameState;
  unlocked: boolean;
  events: EngineEvent[];
  soundCues: SoundCue[];
  error?: string;
}

export function unlockSkill(
  state: GameState,
  skillId: string,
  skills: Record<string, SkillDef>
): UnlockSkillResult {
  if (state.mode === 'game_over') {
    return {
      state,
      unlocked: false,
      events: [],
      soundCues: [],
      error: 'Game is over'
    };
  }
  const skill =
    typeof skillId === 'string' && Object.prototype.hasOwnProperty.call(skills, skillId)
      ? skills[skillId]
      : undefined;
  if (!skill) {
    const desc = safeDescribeValue(skillId);
    return {
      state,
      unlocked: false,
      events: [{ type: 'error', message: `Unknown skill: ${desc}` }],
      soundCues: [{ id: 'ui_deny' }],
      error: `Unknown skill: ${desc}`
    };
  }
  if (state.unlockedSkills.includes(skillId)) {
    return {
      state,
      unlocked: false,
      events: [{ type: 'error', message: `${skill.name} is already unlocked.` }],
      soundCues: [{ id: 'ui_deny' }],
      error: 'Skill already unlocked'
    };
  }
  if (skill.prerequisiteId && !state.unlockedSkills.includes(skill.prerequisiteId)) {
    return {
      state,
      unlocked: false,
      events: [{ type: 'error', message: `Unlock prerequisite skill first.` }],
      soundCues: [{ id: 'ui_deny' }],
      error: 'Prerequisite not unlocked'
    };
  }
  if (!Number.isFinite(skill.cost) || !Number.isInteger(skill.cost) || skill.cost < 0) {
    return {
      state,
      unlocked: false,
      events: [{ type: 'error', message: `Invalid skill cost for ${skill.name}.` }],
      soundCues: [{ id: 'ui_deny' }],
      error: 'Invalid skill cost'
    };
  }
  if (state.skillPoints < skill.cost) {
    return {
      state,
      unlocked: false,
      events: [{ type: 'error', message: `Need ${skill.cost} Skill Points.` }],
      soundCues: [{ id: 'ui_deny' }],
      error: 'Insufficient skill points'
    };
  }

  const nextState: GameState = {
    ...state,
    skillPoints: state.skillPoints - skill.cost,
    unlockedSkills: [...state.unlockedSkills, skillId]
  };

  return {
    state: nextState,
    unlocked: true,
    events: [
      {
        type: 'skill_unlocked',
        message: `Unlocked perk: ${skill.name}!`,
        data: { skillId, tree: skill.tree }
      }
    ],
    soundCues: [{ id: 'skill_unlock' }]
  };
}
