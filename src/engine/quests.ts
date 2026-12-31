import { MAX_ITEM_STACK } from './economy';
import type { SeededRng } from './rng';
import {
  applyShaniCoinEvent,
  getAchievementCoinEvent,
  getActCoinEvent,
  getCollectibleCoinEvent,
  getDailyBountyCoinEvent,
  getNgPlusClearCoinEvent,
  getQuestCoinEvent,
  isValidUtcDate,
  MAX_DAILY_BOUNTIES_PER_DAY,
  MAX_NG_PLUS_REWARD_TIER,
  safeDescribeValue
} from './shaniCoins';
import { createInitialState } from './state';
import { applyStatDelta } from './stats';
import {
  advanceTime,
  isWeekend,
  MINUTES_PER_DAY,
  MORNING_START_MINUTES,
  normalizeClockMinutes
} from './time';
import type {
  AchievementDef,
  ContentRegistry,
  DailyBountyDef,
  DailyBountyState,
  DialogRequest,
  EngineEvent,
  GameState,
  MutatorId,
  QuestDef,
  QuestProgress,
  ShaniCoinEvent,
  SoundCue,
  StoryAct
} from './types';

const POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty'
]);

export interface QuestActionResult {
  state: GameState;
  events: EngineEvent[];
  coinEvents: ShaniCoinEvent[];
  dialogRequests: DialogRequest[];
  soundCues: SoundCue[];
  ok: boolean;
}

export function evaluateActGate(state: GameState, act: StoryAct): { eligible: boolean; reason?: string } {
  switch (act) {
    case 1:
      return { eligible: true };
    case 2:
      return state.completedActs.includes(1)
        ? { eligible: true }
        : { eligible: false, reason: 'Complete Act 1 first.' };
    case 3:
      return state.completedActs.includes(2)
        ? { eligible: true }
        : { eligible: false, reason: 'Complete Act 2 first.' };
    case 4:
      return state.completedActs.includes(3)
        ? { eligible: true }
        : { eligible: false, reason: 'Complete Act 3 first.' };
    case 5:
      return state.completedActs.includes(4)
        ? { eligible: true }
        : { eligible: false, reason: 'Complete Act 4 first.' };
  }
}

export function completeAct(state: GameState, act: StoryAct): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  if (state.completedActs.includes(act)) {
    return {
      state,
      events: [],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [],
      ok: true // idempotent!
    };
  }

  const gate = evaluateActGate(state, act);
  if (!gate.eligible) {
    return {
      state,
      events: [{ type: 'error', message: gate.reason ?? `Act ${act} is locked.` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  const nextCompleted = [...state.completedActs, act].sort((a, b) => a - b);
  const nextAct = Math.min(5, act + 1) as StoryAct;
  const coinEvents: ShaniCoinEvent[] = [getActCoinEvent(act)];
  if (act === 5 && state.ngPlusLevel >= 1 && state.ngPlusLevel <= MAX_NG_PLUS_REWARD_TIER) {
    coinEvents.push(getNgPlusClearCoinEvent(state.ngPlusLevel));
  }

  const rewardRes = applyStatDelta(
    {
      ...state,
      completedActs: nextCompleted,
      currentAct: act < 5 ? nextAct : state.currentAct,
      mode: act === 5 ? 'victory' : state.mode,
      statsHistory:
        act === 5
          ? { ...state.statsHistory, runsCompleted: state.statsHistory.runsCompleted + 1 }
          : state.statsHistory
    },
    { xp: 60 + act * 25, fun: 20 },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  return {
    state: rewardRes.state,
    events: [
      ...rewardRes.events,
      {
        type: 'act_completed',
        message: act === 5 ? 'Completed Act 5 — YOU BEAT THE GAME!' : `Completed Act ${act}!`,
        data: { act, nextAct: rewardRes.state.currentAct }
      }
    ],
    coinEvents,
    dialogRequests: [
      {
        id: `act_complete_${act}`,
        speaker: 'Treehouse Legends',
        text:
          act === 5
            ? 'Victory! The whole crew celebrates inside the legendary Treehouse! Check your Family Wrapped recap or launch NG+!'
            : `Act ${act} complete! Act ${nextAct} is now unlocked!`,
        mood: 'victory'
      }
    ],
    soundCues: [{ id: act === 5 ? 'victory_fanfare' : 'act_complete' }],
    ok: true
  };
}

function isQuestReady(def: QuestDef, progress: Record<string, number>): boolean {
  return def.objectives.every((obj) => (progress[obj.id] ?? 0) >= obj.target);
}

export function acceptQuest(
  state: GameState,
  questId: string,
  quests: Record<string, QuestDef>
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  const isValidQuestId = typeof questId === 'string' && !POLLUTION_KEYS.has(questId);
  const def = isValidQuestId && Object.prototype.hasOwnProperty.call(quests, questId) ? quests[questId] : undefined;
  if (!def) {
    return {
      state,
      events: [{ type: 'error', message: `Unknown quest: ${safeDescribeValue(questId)}` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  const existing = Object.prototype.hasOwnProperty.call(state.quests, questId)
    ? state.quests[questId]
    : undefined;
  if (existing && (existing.status === 'active' || existing.status === 'ready' || existing.status === 'completed')) {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: true };
  }
  if (def.prerequisiteQuestId) {
    const prereq =
      !POLLUTION_KEYS.has(def.prerequisiteQuestId) &&
      Object.prototype.hasOwnProperty.call(state.quests, def.prerequisiteQuestId)
        ? state.quests[def.prerequisiteQuestId]
        : undefined;
    if (prereq?.status !== 'completed') {
      return {
        state,
        events: [{ type: 'error', message: 'Complete the prerequisite quest first.' }],
        coinEvents: [],
        dialogRequests: [],
        soundCues: [{ id: 'ui_deny' }],
        ok: false
      };
    }
  }

  // Retroactively hydrate objective progress already met by current state!
  const initialProgress: Record<string, number> = {};
  for (const obj of def.objectives) {
    let val = obj.current ?? 0;
    if (
      obj.flagKey &&
      !POLLUTION_KEYS.has(obj.flagKey) &&
      Object.prototype.hasOwnProperty.call(state.flags, obj.flagKey) &&
      state.flags[obj.flagKey]
    ) {
      val = obj.target;
    }
    if (obj.bossId && state.defeatedEnemies.includes(obj.bossId)) val = obj.target;
    if (obj.minigameId && state.completedMinigames.includes(obj.minigameId)) val = obj.target;
    if (obj.collectibleId && state.collectibles.includes(obj.collectibleId)) val = obj.target;
    if (obj.treehouseStage !== undefined && state.treehouse.stage >= obj.treehouseStage) val = obj.target;
    if (obj.itemId) {
      const owned =
        !POLLUTION_KEYS.has(obj.itemId) &&
        Object.prototype.hasOwnProperty.call(state.inventory.items, obj.itemId)
          ? state.inventory.items[obj.itemId] ?? 0
          : 0;
      val = Math.max(val, Math.min(obj.target, owned));
    }
    if (obj.statKey) {
      const statVal = state[obj.statKey];
      val = Math.max(val, Math.min(obj.target, statVal));
    }
    initialProgress[obj.id] = Math.min(obj.target, val);
  }

  const entry: QuestProgress = {
    questId,
    status: isQuestReady(def, initialProgress) ? 'ready' : 'active',
    progress: initialProgress
  };

  return {
    state: {
      ...state,
      quests: {
        ...state.quests,
        [questId]: entry
      }
    },
    events: [
      {
        type: 'quest_updated',
        message: `Accepted quest: ${def.title}`,
        data: { questId, status: entry.status }
      }
    ],
    coinEvents: [],
    dialogRequests: [],
    soundCues: [{ id: 'quest_accept' }],
    ok: true
  };
}

export function progressQuestObjective(
  state: GameState,
  questId: string,
  objectiveId: string,
  amount = 1,
  quests: Record<string, QuestDef> = {},
  options: { allowLocked?: boolean } = {}
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount) <= 0) {
    return {
      state,
      events: [{ type: 'error', message: 'Quest progress amount must be a positive number.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  const isValidQuestId = typeof questId === 'string' && !POLLUTION_KEYS.has(questId);
  const def = isValidQuestId && Object.prototype.hasOwnProperty.call(quests, questId) ? quests[questId] : undefined;
  const existing = isValidQuestId && Object.prototype.hasOwnProperty.call(state.quests, questId)
    ? state.quests[questId]
    : undefined;
  if (
    !def ||
    !existing ||
    existing.status === 'completed' ||
    (existing.status === 'locked' && !options.allowLocked)
  ) {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  const obj = def.objectives.find((o) => o.id === objectiveId);
  if (!obj) {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }

  const nextVal = Math.max(0, Math.min(obj.target, (existing.progress[objectiveId] ?? 0) + Math.round(amount)));
  const nextProgressMap = { ...existing.progress, [objectiveId]: nextVal };
  const nextStatus: QuestProgress['status'] = isQuestReady(def, nextProgressMap) ? 'ready' : 'active';

  return {
    state: {
      ...state,
      quests: {
        ...state.quests,
        [questId]: {
          ...existing,
          progress: nextProgressMap,
          status: nextStatus
        }
      }
    },
    events: [
      {
        type: 'quest_updated',
        message: `${def.title}: ${obj.description} (${nextVal}/${obj.target})`,
        data: { questId, objectiveId, progress: nextVal, target: obj.target, status: nextStatus }
      }
    ],
    coinEvents: [],
    dialogRequests: [],
    soundCues: nextStatus === 'ready' ? [{ id: 'quest_ready' }] : [],
    ok: true
  };
}

export function syncQuestObjectivesFromState(
  state: GameState,
  quests: Record<string, QuestDef>
): GameState {
  let changed = false;
  const nextQuests: Record<string, QuestProgress> = { ...state.quests };

  for (const [questId, entry] of Object.entries(state.quests)) {
    if (entry.status === 'completed' || entry.status === 'locked') continue;
    const def = Object.prototype.hasOwnProperty.call(quests, questId) ? quests[questId] : undefined;
    if (!def) continue;

    let entryChanged = false;
    const nextProgress = { ...entry.progress };
    for (const obj of def.objectives) {
      let cur = nextProgress[obj.id] ?? 0;
      if (
        obj.flagKey &&
        !POLLUTION_KEYS.has(obj.flagKey) &&
        Object.prototype.hasOwnProperty.call(state.flags, obj.flagKey) &&
        state.flags[obj.flagKey] &&
        cur < obj.target
      ) {
        cur = obj.target;
      }
      if (obj.bossId && state.defeatedEnemies.includes(obj.bossId) && cur < obj.target) cur = obj.target;
      if (obj.minigameId && state.completedMinigames.includes(obj.minigameId) && cur < obj.target) {
        cur = obj.target;
      }
      if (obj.collectibleId && state.collectibles.includes(obj.collectibleId) && cur < obj.target) {
        cur = obj.target;
      }
      if (obj.treehouseStage !== undefined && state.treehouse.stage >= obj.treehouseStage && cur < obj.target) {
        cur = obj.target;
      }
      if (obj.itemId) {
        const owned =
          !POLLUTION_KEYS.has(obj.itemId) &&
          Object.prototype.hasOwnProperty.call(state.inventory.items, obj.itemId)
            ? state.inventory.items[obj.itemId] ?? 0
            : 0;
        const have = Math.min(obj.target, owned);
        if (have > cur) cur = have;
      }
      if (obj.statKey) {
        const have = Math.min(obj.target, state[obj.statKey]);
        if (have > cur) cur = have;
      }
      if (cur !== (nextProgress[obj.id] ?? 0)) {
        nextProgress[obj.id] = cur;
        entryChanged = true;
      }
    }

    if (entryChanged) {
      const nextStatus: QuestProgress['status'] = isQuestReady(def, nextProgress) ? 'ready' : 'active';
      nextQuests[questId] = { ...entry, progress: nextProgress, status: nextStatus };
      changed = true;
    }
  }

  return changed ? { ...state, quests: nextQuests } : state;
}

export function turnInQuest(
  state: GameState,
  questId: string,
  quests: Record<string, QuestDef>
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  const isValidQuestId = typeof questId === 'string' && !POLLUTION_KEYS.has(questId);
  const def = isValidQuestId && Object.prototype.hasOwnProperty.call(quests, questId) ? quests[questId] : undefined;
  const existing = isValidQuestId && Object.prototype.hasOwnProperty.call(state.quests, questId)
    ? state.quests[questId]
    : undefined;
  if (!def || !existing) {
    return {
      state,
      events: [{ type: 'error', message: `Quest not found: ${safeDescribeValue(questId)}` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  if (existing.status === 'completed') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: true };
  }
  if (existing.status === 'locked') {
    return {
      state,
      events: [{ type: 'error', message: `${def.title} is locked.` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  if (!isQuestReady(def, existing.progress)) {
    return {
      state,
      events: [{ type: 'error', message: `${def.title} objectives are not finished yet.` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  let coinEvent: ShaniCoinEvent;
  try {
    coinEvent = getQuestCoinEvent(def.kind, def.id);
  } catch (err) {
    return {
      state,
      events: [
        {
          type: 'error',
          message: err instanceof Error ? err.message : 'Invalid quest coin event.'
        }
      ],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  const nextItems = { ...state.inventory.items };
  if (def.rewards.items) {
    for (const [id, qty] of Object.entries(def.rewards.items)) {
      if (POLLUTION_KEYS.has(id)) continue;
      if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0) continue;
      const rawPrev = Object.prototype.hasOwnProperty.call(nextItems, id) ? nextItems[id] ?? 0 : 0;
      const safePrev = Number.isFinite(rawPrev) ? rawPrev : 0;
      nextItems[id] = Math.min(MAX_ITEM_STACK, safePrev + Math.floor(qty));
    }
  }
  const nextKeyItems = def.rewards.keyItems
    ? Array.from(new Set([...state.inventory.keyItems, ...def.rewards.keyItems]))
    : state.inventory.keyItems;

  const nextFlags =
    typeof def.rewards.flag === 'string' &&
    def.rewards.flag.length > 0 &&
    !POLLUTION_KEYS.has(def.rewards.flag)
      ? { ...state.flags, [def.rewards.flag]: true }
      : state.flags;

  const rewardRes = applyStatDelta(
    {
      ...state,
      inventory: {
        ...state.inventory,
        items: nextItems,
        keyItems: nextKeyItems
      },
      flags: nextFlags,
      quests: {
        ...state.quests,
        [questId]: {
          ...existing,
          status: 'completed',
          completedDay: state.day
        }
      }
    },
    {
      dollars: def.rewards.dollars,
      xp: def.rewards.xp,
      fun: def.rewards.fun,
      intel: def.rewards.intel,
      strength: def.rewards.strength,
      crafting: def.rewards.crafting
    },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  return {
    state: rewardRes.state,
    events: [
      ...rewardRes.events,
      {
        type: 'quest_updated',
        message: `Completed quest: ${def.title}!`,
        data: { questId, status: 'completed', kind: def.kind }
      }
    ],
    coinEvents: [coinEvent],
    dialogRequests: [
      {
        id: `quest_done_${questId}`,
        speaker: 'Quest Complete',
        text: `${def.title} complete!`,
        mood: 'victory'
      }
    ],
    soundCues: [...rewardRes.soundCues, { id: 'quest_complete' }],
    ok: true
  };
}

export function refreshDailyBounties(
  state: GameState,
  bountyPool: readonly DailyBountyDef[],
  rng: SeededRng
): GameState {
  if (state.mode === 'game_over') return state;
  if (bountyPool.length === 0) return state;
  // Deterministic selection for seed + in-game day
  const shuffled = rng.shuffle(bountyPool);
  const picked = shuffled.slice(0, Math.min(MAX_DAILY_BOUNTIES_PER_DAY, shuffled.length));
  const dailyBounties: DailyBountyState[] = picked.map((b) => ({
    id: b.id,
    title: b.title,
    description: b.description,
    dayGenerated: state.day,
    progress: 0,
    target: b.target,
    claimed: false,
    rewardDollars: b.rewardDollars,
    rewardXp: b.rewardXp,
    actionType: b.actionType
  }));
  return { ...state, dailyBounties };
}

export interface ProgressDailyBountyOptions {
  bountyId?: string;
  actionType?: DailyBountyDef['actionType'];
  amount?: number;
}

export function progressDailyBounty(
  state: GameState,
  opts: ProgressDailyBountyOptions,
  bountyPool: readonly DailyBountyDef[] = []
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  const amount = opts.amount ?? 1;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
    return {
      state,
      events: [{ type: 'error', message: 'Bounty progress amount must be a positive integer.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  if (!opts.bountyId && !opts.actionType) {
    return {
      state,
      events: [{ type: 'error', message: 'Bounty progress requires bountyId or actionType.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  const poolById = new Map<string, DailyBountyDef>();
  for (const def of bountyPool) {
    poolById.set(def.id, def);
  }

  let matchedAny = false;
  let changed = false;
  const events: EngineEvent[] = [];
  const nextBounties = state.dailyBounties.map((b) => {
    const resolvedType = b.actionType ?? poolById.get(b.id)?.actionType;
    const isMatch = opts.bountyId ? b.id === opts.bountyId : resolvedType === opts.actionType;
    if (!isMatch) return b;
    matchedAny = true;
    if (b.claimed || b.progress >= b.target) return b;
    const nextProgress = Math.min(b.target, b.progress + amount);
    if (nextProgress !== b.progress) {
      changed = true;
      events.push({
        type: 'quest_updated',
        message: `Daily bounty progress: ${b.title} (${nextProgress}/${b.target})`,
        data: { bountyId: b.id, progress: nextProgress, target: b.target }
      });
      return { ...b, progress: nextProgress };
    }
    return b;
  });

  if (opts.bountyId && !matchedAny) {
    return {
      state,
      events: [{ type: 'error', message: `Daily bounty not found: ${safeDescribeValue(opts.bountyId)}` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  return {
    state: changed ? { ...state, dailyBounties: nextBounties } : state,
    events,
    coinEvents: [],
    dialogRequests: [],
    soundCues: [],
    ok: true
  };
}

export function claimDailyBounty(
  state: GameState,
  bountyId: string,
  utcDate?: string
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  const idx = state.dailyBounties.findIndex((b) => b.id === bountyId);
  if (idx < 0) {
    return {
      state,
      events: [{ type: 'error', message: `Daily bounty not found: ${safeDescribeValue(bountyId)}` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  const bounty = state.dailyBounties[idx]!;
  if (bounty.claimed) {
    return {
      state,
      events: [{ type: 'error', message: 'Daily bounty already claimed.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  if (bounty.progress < bounty.target) {
    return {
      state,
      events: [{ type: 'error', message: `Bounty incomplete (${bounty.progress}/${bounty.target}).` }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  if (!utcDate || !isValidUtcDate(utcDate)) {
    return {
      state,
      events: [{ type: 'error', message: 'Valid utcDate (YYYY-MM-DD) is required to claim daily bounty.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  let coinEvent: ShaniCoinEvent;
  try {
    coinEvent = getDailyBountyCoinEvent(utcDate, bounty.id);
  } catch (err) {
    return {
      state,
      events: [
        {
          type: 'error',
          message: err instanceof Error ? err.message : 'Invalid daily bounty coin event.'
        }
      ],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  // Dry-run ledger validation BEFORE marking claimed or granting rewards
  const dryRun = applyShaniCoinEvent(state.coinLedger, coinEvent, utcDate);
  if (!dryRun.applied) {
    return {
      state,
      events: [{ type: 'error', message: dryRun.reason ?? 'Daily bounty cannot be claimed right now.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  const nextBounties = state.dailyBounties.slice();
  nextBounties[idx] = { ...bounty, claimed: true };

  const statRes = applyStatDelta(
    { ...state, dailyBounties: nextBounties },
    { dollars: bounty.rewardDollars, xp: bounty.rewardXp, fun: 10 },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  return {
    state: statRes.state,
    events: [
      ...statRes.events,
      {
        type: 'quest_updated',
        message: `Claimed daily bounty: ${bounty.title}!`,
        data: { bountyId }
      }
    ],
    coinEvents: [coinEvent],
    dialogRequests: [],
    soundCues: [...statRes.soundCues, { id: 'quest_complete' }],
    ok: true
  };
}

export interface ChurchFriendOutcome {
  id: 'david' | 'will' | 'joey' | 'brian';
  name: string;
  bonusText: string;
}

export interface ChurchVisitOptions {
  sleepover?: boolean;
  friendIds?: string[];
  energyCost?: number;
}

/**
 * Grace Marietta Church visit:
 * - Preserves individual David, Will, Joey, and Brian bonuses WITHOUT any global roll overwriting them!
 * - Uses strictly positive "Energy used: X" phrasing (never "Energy used: -50").
 * - Restores optional weekend Sleepover (energy = maxEnergy, fun = 100, clears hasBentoBonus, advances to 7 AM).
 */
export function resolveChurchVisit(
  state: GameState,
  rng: SeededRng,
  options: ChurchVisitOptions = {}
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  if (options.energyCost !== undefined && (!Number.isFinite(options.energyCost) || options.energyCost < 0)) {
    return {
      state,
      events: [{ type: 'error', message: 'Church visit energyCost must be a finite non-negative number.' }],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  const energyUsed = Math.max(0, Math.round(options.energyCost ?? 20));
  const friendIds = options.friendIds && options.friendIds.length > 0
    ? options.friendIds
    : ['david', 'will', 'joey', 'brian'];

  const outcomes: ChurchFriendOutcome[] = [];
  let intelBonus = 0;
  let strengthBonus = 0;
  let craftingBonus = 0;
  let funBonus = 15;
  let dollarsBonus = 0;

  // Individual friend bonuses — each applied independently so none overwrite another!
  if (friendIds.includes('david')) {
    const bonus = 1 + (rng.chance(0.5) ? 1 : 0);
    strengthBonus += bonus;
    outcomes.push({ id: 'david', name: 'David', bonusText: `David raced you on the lawn (+${bonus} Strength)!` });
  }
  if (friendIds.includes('will')) {
    const bonus = 1 + (rng.chance(0.5) ? 1 : 0);
    intelBonus += bonus;
    outcomes.push({ id: 'will', name: 'Will', bonusText: `Will cracked a trivia challenge (+${bonus} Intel)!` });
  }
  if (friendIds.includes('joey')) {
    const bonus = 10 + rng.nextInt(0, 10);
    funBonus += bonus;
    outcomes.push({ id: 'joey', name: 'Joey', bonusText: `Joey delivered peak comedy (+${bonus} Fun)!` });
  }
  if (friendIds.includes('brian')) {
    // Brian grants +1 Crafting and +$10 tip
    const craft = 1;
    const tip = 10;
    craftingBonus += craft;
    dollarsBonus += tip;
    outcomes.push({ id: 'brian', name: 'Brian', bonusText: `Brian shared a workshop trick (+${craft} Crafting, +$${tip})!` });
  }

  const timeRes = advanceTime(state, 120, { silent: false });
  if (timeRes.gameOver || timeRes.state.mode === 'game_over') {
    return {
      state: timeRes.state,
      events: timeRes.events,
      coinEvents: [],
      dialogRequests: timeRes.dialogRequests,
      soundCues: [{ id: 'game_over' }],
      ok: false
    };
  }
  let nextState = timeRes.state;
  const energySpentBefore = nextState.statsHistory.totalEnergySpent;
  const events: EngineEvent[] = [...timeRes.events];
  const dialogRequests: DialogRequest[] = [...timeRes.dialogRequests];
  const soundCues: SoundCue[] = [{ id: 'church_chime' }];

  const willActuallySleepover = Boolean(options.sleepover && isWeekend(state.day));

  const applyRes = applyStatDelta(
    {
      ...nextState,
      statsHistory: {
        ...nextState.statsHistory,
        totalChurchVisits: nextState.statsHistory.totalChurchVisits + 1
      }
    },
    {
      energy: -energyUsed,
      intel: intelBonus,
      strength: strengthBonus,
      crafting: craftingBonus,
      fun: funBonus,
      dollars: dollarsBonus,
      xp: 35
    },
    {
      source: 'Grace Marietta Church',
      skipFunMultiplier: true,
      skipLatePenalty: true,
      allowBlackout: !willActuallySleepover
    }
  );

  const actualEnergyUsed = applyRes.state.statsHistory.totalEnergySpent - energySpentBefore;
  nextState = applyRes.state;
  events.push(...applyRes.events);
  dialogRequests.push(...applyRes.dialogRequests);
  soundCues.push(...applyRes.soundCues);

  if (nextState.mode === 'game_over') {
    return {
      state: nextState,
      events,
      coinEvents: [],
      dialogRequests,
      soundCues: [...soundCues, { id: 'game_over' }],
      ok: false
    };
  }

  let sleepoverTriggered = false;
  if (willActuallySleepover) {
    sleepoverTriggered = true;
    const m = normalizeClockMinutes(nextState.clockMinutes);
    const minutesToMorning =
      m >= MORNING_START_MINUTES
        ? MINUTES_PER_DAY - m + MORNING_START_MINUTES
        : MORNING_START_MINUTES - m;

    const sleepStep = advanceTime(
      {
        ...nextState,
        clockMinutes: m,
        buffs: {
          ...nextState.buffs,
          hasBentoBonus: false,
          saltPepperBonus: false
        },
        companion: null,
        statsHistory: {
          ...nextState.statsHistory,
          totalSleeps: nextState.statsHistory.totalSleeps + 1
        }
      },
      minutesToMorning,
      { silent: true, applyClockMutator: false }
    );
    if (sleepStep.gameOver || sleepStep.state.mode === 'game_over') {
      return {
        state: sleepStep.state,
        events: [...events, ...sleepStep.events],
        coinEvents: [],
        dialogRequests: [...dialogRequests, ...sleepStep.dialogRequests],
        soundCues: [...soundCues, { id: 'game_over' }],
        ok: false
      };
    }
    nextState = {
      ...sleepStep.state,
      energy: sleepStep.state.maxEnergy,
      fun: 100
    };
    events.push(...sleepStep.events, {
      type: 'sleep',
      message: 'Weekend Church Sleepover! Woke at 7:00 AM with full Energy and 100 Fun!',
      data: { sleepover: true }
    });
    soundCues.push({ id: 'sleep_chime' });
  }

  const friendLines = outcomes.map((o) => o.bonusText).join(' ');
  const energyLine = `Energy used: ${actualEnergyUsed}.`; // Always positive phrasing reflecting actual energy spent!
  const sleepoverLine = sleepoverTriggered
    ? ' Bonus weekend Sleepover: Energy restored to max & Fun 100!'
    : '';

  dialogRequests.push({
    id: `church_visit_${nextState.day}_${nextState.clockMinutes}`,
    speaker: 'Grace Marietta Church',
    text: `${friendLines} ${energyLine}${sleepoverLine}`.trim(),
    mood: 'happy'
  });

  return {
    state: nextState,
    events,
    coinEvents: [],
    dialogRequests,
    soundCues,
    ok: true
  };
}

export function unlockCollectible(
  state: GameState,
  kind: 'postcard' | 'food_rating' | 'print_3d',
  id: string
): QuestActionResult {
  if (state.mode === 'game_over') {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: false };
  }
  if (state.collectibles.includes(id)) {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: true };
  }
  let coinEvent: ShaniCoinEvent;
  try {
    coinEvent = getCollectibleCoinEvent(kind, id);
  } catch (err) {
    return {
      state,
      events: [
        {
          type: 'error',
          message: err instanceof Error ? err.message : 'Invalid collectible coin event.'
        }
      ],
      coinEvents: [],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  return {
    state: {
      ...state,
      collectibles: [...state.collectibles, id]
    },
    events: [
      {
        type: 'collectible_unlocked',
        message: `Unlocked ${kind}: ${id}!`,
        data: { kind, id }
      }
    ],
    coinEvents: [coinEvent],
    dialogRequests: [],
    soundCues: [{ id: 'collectible_chime' }],
    ok: true
  };
}

function meetsAchievement(state: GameState, ach: AchievementDef): boolean {
  switch (ach.conditionType) {
    case 'flag':
      return Boolean(
        typeof ach.conditionKey === 'string' &&
        ach.conditionKey.length > 0 &&
        !POLLUTION_KEYS.has(ach.conditionKey) &&
        Object.prototype.hasOwnProperty.call(state.flags, ach.conditionKey) &&
        state.flags[ach.conditionKey]
      );
    case 'stat':
      if (!ach.conditionKey) return false;
      if (ach.conditionKey === 'intel') return state.intel >= ach.threshold;
      if (ach.conditionKey === 'strength') return state.strength >= ach.threshold;
      if (ach.conditionKey === 'crafting') return state.crafting >= ach.threshold;
      if (ach.conditionKey === 'dollars') return state.dollars >= ach.threshold;
      if (ach.conditionKey === 'fun') return state.fun >= ach.threshold;
      return false;
    case 'treehouse_stage':
      return state.treehouse.stage >= ach.threshold;
    case 'prints_count':
      return state.printsCompleted.length >= ach.threshold;
    case 'food_ratings_count':
      return state.foodRatings.length >= ach.threshold;
    case 'collectibles_count':
      return state.collectibles.length >= ach.threshold;
    case 'quests_completed':
      return (
        Object.values(state.quests).filter((q) => q.status === 'completed').length >= ach.threshold
      );
    case 'acts_completed':
      return state.completedActs.length >= ach.threshold;
    case 'bosses_defeated':
      return state.defeatedEnemies.length >= ach.threshold;
    case 'minigames_count':
      return state.completedMinigames.length >= ach.threshold;
    case 'level':
      return state.level >= ach.threshold;
    case 'ng_plus':
      return state.ngPlusLevel >= ach.threshold;
    case 'blackouts':
      return state.daysBlackedOut >= ach.threshold;
  }
}

export function checkAchievements(
  state: GameState,
  achievements: readonly AchievementDef[]
): QuestActionResult {
  const newlyUnlocked: Array<{ ach: AchievementDef; coinEvent: ShaniCoinEvent }> = [];
  for (const ach of achievements) {
    if (state.achievements.includes(ach.id)) continue;
    if (meetsAchievement(state, ach)) {
      try {
        const coinEvent = getAchievementCoinEvent(ach.tier, ach.id);
        newlyUnlocked.push({ ach, coinEvent });
      } catch {
        // Skip invalid achievement IDs instead of throwing an uncaught RangeError
      }
    }
  }
  if (newlyUnlocked.length === 0) {
    return { state, events: [], coinEvents: [], dialogRequests: [], soundCues: [], ok: true };
  }

  return {
    state: {
      ...state,
      achievements: [...state.achievements, ...newlyUnlocked.map((u) => u.ach.id)]
    },
    events: newlyUnlocked.map((u) => ({
      type: 'achievement_unlocked',
      message: `Achievement unlocked: ${u.ach.title} (${u.ach.tier})!`,
      data: { id: u.ach.id, tier: u.ach.tier }
    })),
    coinEvents: newlyUnlocked.map((u) => u.coinEvent),
    dialogRequests: [],
    soundCues: [{ id: 'achievement_chime' }],
    ok: true
  };
}

export function canStartNewGamePlus(state: Pick<GameState, 'treehouse'>): boolean {
  return state.treehouse.evilHamburgerPart2Defeated === true;
}

export function startNewGamePlus(
  state: GameState,
  mutators: MutatorId[] = [],
  nextSeed?: number,
  options: { allowDebugBypass?: boolean } = {}
): GameState {
  if (!options.allowDebugBypass && !canStartNewGamePlus(state)) {
    throw new Error('Defeat Evil Hamburger Part 2 before starting New Game+.');
  }
  const nextNg = state.ngPlusLevel + 1;
  const fresh = createInitialState(state.character, nextSeed ?? state.seed + nextNg, {
    difficulty: state.difficulty,
    mutators,
    ngPlusLevel: nextNg,
    ownedCosmetics: state.ownedCosmetics,
    equippedCosmetics: state.equippedCosmetics
  });

  // Preserve permanent cosmetics, trophies, collectibles, food ratings, 3D prints, coinLedger, and legacy history!
  return {
    ...fresh,
    achievements: state.achievements.slice(),
    collectibles: state.collectibles.slice(),
    foodRatings: state.foodRatings.map((f) => ({ ...f })),
    printsCompleted: state.printsCompleted.slice(),
    coinLedger: {
      processedEventIds: state.coinLedger.processedEventIds.slice(),
      dailyBonusDates: state.coinLedger.dailyBonusDates.slice(),
      dailyBountyCounts: { ...state.coinLedger.dailyBountyCounts },
      dailyBountyCoins: { ...state.coinLedger.dailyBountyCoins },
      lastSeenUtcDate: state.coinLedger.lastSeenUtcDate,
      totalEarned: state.coinLedger.totalEarned
    },
    statsHistory: {
      ...state.statsHistory,
      totalDollarsEarned: state.statsHistory.totalDollarsEarned,
      totalDollarsSpent: state.statsHistory.totalDollarsSpent
    }
  };
}

export function hydrateStarterQuests(
  state: GameState,
  content: Pick<ContentRegistry, 'quests'>
): GameState {
  let next = state;
  for (const def of Object.values(content.quests)) {
    if (
      def.autoAccept &&
      typeof def.id === 'string' &&
      !POLLUTION_KEYS.has(def.id) &&
      !Object.prototype.hasOwnProperty.call(next.quests, def.id)
    ) {
      next = acceptQuest(next, def.id, content.quests).state;
    }
  }
  return next;
}
