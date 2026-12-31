import { applyBattleAction, finishBattle, startBattle } from './combat';
import {
  buyFuguMeal,
  buyHomeDepotCart,
  buyTreehouseUpgrade,
  checkTreehouseBossHooks,
  eatFreezeDriedMeal,
  performHomeDepotShift,
  print3dBlueprint,
  rateBurgerSpot,
  upgradeTreehouseStage,
  useDogToy
} from './economy';
import {
  acceptQuest,
  canStartNewGamePlus,
  checkAchievements,
  claimDailyBounty,
  completeAct,
  hydrateStarterQuests,
  progressDailyBounty,
  progressQuestObjective,
  refreshDailyBounties,
  resolveChurchVisit,
  startNewGamePlus,
  syncQuestObjectivesFromState,
  turnInQuest,
  unlockCollectible
} from './quests';
import { MAX_ITEM_STACK } from './economy';
import { createRng, type SeededRng } from './rng';
import {
  applyShaniCoinEvent,
  CANONICAL_MINIGAME_ID_SET,
  COSMETIC_CATEGORIES,
  getMinigameFirstClearCoinEvent,
  isValidCosmeticId,
  safeDescribeValue,
  sanitizeCosmeticItem
} from './shaniCoins';
import { applyStatDelta, unlockSkill } from './stats';
import { advanceTime, checkBlackout, sleepAction } from './time';
import { fastTravel, findInteractTarget, movePlayer, resolveDogEncounter, transferDistrict } from './world';
import type {
  ContentRegistry,
  DailyBountyDef,
  DialogRequest,
  EngineAction,
  EngineEvent,
  EngineResult,
  GameState,
  ShaniCoinEvent,
  SoundCue
} from './types';

const REDUCER_POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty'
]);

const REDUCER_POLLUTION_KEYS_LOWER = new Set(
  Array.from(REDUCER_POLLUTION_KEYS, (k) => k.toLowerCase())
);

function normalizeMinigameId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (/[\x00-\x1f\x7f]/.test(raw) || raw !== raw.trim()) return null;
  const normalized = raw.toLowerCase();
  if (
    normalized.length === 0 ||
    REDUCER_POLLUTION_KEYS.has(raw) ||
    REDUCER_POLLUTION_KEYS_LOWER.has(normalized) ||
    !CANONICAL_MINIGAME_ID_SET.has(normalized)
  ) {
    return null;
  }
  return normalized;
}

function autoProgressBounty(
  state: GameState,
  actionType: DailyBountyDef['actionType'],
  content: ContentRegistry
): { state: GameState; events: EngineEvent[] } {
  if (state.mode === 'game_over' || state.dailyBounties.length === 0) {
    return { state, events: [] };
  }
  const res = progressDailyBounty(state, { actionType, amount: 1 }, content.dailyBounties);
  return { state: res.state, events: res.events };
}

function refreshBountiesIfDayAdvanced(
  prevDay: number,
  result: EngineResult,
  content: ContentRegistry
): EngineResult {
  if (
    result.state.day > prevDay &&
    result.state.mode !== 'game_over' &&
    content.dailyBounties.length > 0
  ) {
    const daySeed =
      (Math.imul(result.state.seed ^ 0x51f15e, 2654435761) ^
        Math.imul(result.state.day, 0x9e3779b1)) >>>
      0;
    const refreshedState = refreshDailyBounties(
      result.state,
      content.dailyBounties,
      createRng(daySeed)
    );
    return {
      ...result,
      state: refreshedState,
      events: [
        ...result.events,
        { type: 'quest_updated', message: `Day ${refreshedState.day} daily bounties refreshed.` }
      ]
    };
  }
  return result;
}

export * from './types';
export * from './rng';
export * from './state';
export * from './time';
export * from './stats';
export * from './world';
export * from './shaniCoins';
export * from './economy';
export * from './quests';
export * from './combat';
export * from './save';

export interface ReduceOptions {
  utcDate?: string;
}

function finalizeResult(
  state: GameState,
  events: EngineEvent[],
  rawCoinEvents: ShaniCoinEvent[],
  soundCues: SoundCue[],
  dialogRequests: DialogRequest[],
  content: ContentRegistry,
  reopenPanel?: string,
  utcDate?: string,
  allowAchievementsOnGameOver = false
): EngineResult {
  let nextState = state;
  const allEvents = events.slice();
  const allSoundCues = soundCues.slice();
  const allDialogs = dialogRequests.slice();
  const candidateCoins = rawCoinEvents.slice();

  // Check treehouse boss hooks
  const hookRes = checkTreehouseBossHooks(nextState);
  if (hookRes.triggeredEnemyId) {
    nextState = hookRes.state;
    allEvents.push(...hookRes.events);
    allDialogs.push(...hookRes.dialogRequests);
    allSoundCues.push(...hookRes.soundCues);
  }

  // Sync quest objective progress retroactively (skip on game_over)
  if (nextState.mode !== 'game_over') {
    nextState = syncQuestObjectivesFromState(nextState, content.quests);
  }

  // Check newly unlocked achievements (skip implicit auto-check on game_over; explicit check_achievements still runs)
  if (content.achievements.length > 0 && (nextState.mode !== 'game_over' || allowAchievementsOnGameOver)) {
    const achRes = checkAchievements(nextState, content.achievements);
    if (achRes.coinEvents.length > 0 || achRes.events.length > 0) {
      nextState = achRes.state;
      allEvents.push(...achRes.events);
      candidateCoins.push(...achRes.coinEvents);
      allSoundCues.push(...achRes.soundCues);
    }
  }

  // Deduplicate ALL coin events via state.coinLedger (idempotent & daily-capped!)
  const acceptedCoins: ShaniCoinEvent[] = [];
  for (const coin of candidateCoins) {
    const applied = applyShaniCoinEvent(nextState.coinLedger, coin, utcDate);
    if (applied.applied) {
      nextState = { ...nextState, coinLedger: applied.ledger };
      acceptedCoins.push(coin);
      allEvents.push({
        type: 'coin_awarded',
        message: `Earned ${coin.amount} Shani Coins: ${coin.reason}`,
        data: { eventId: coin.eventId, amount: coin.amount, category: coin.category }
      });
    }
  }

  return {
    state: nextState,
    events: allEvents,
    coinEvents: acceptedCoins,
    soundCues: allSoundCues,
    dialogRequests: allDialogs,
    reopenPanel
  };
}

/**
 * Pure, exhaustive engine reducer. Zero browser, storage, clock, or global randomness calls.
 */
export function reduce(
  state: GameState,
  action: EngineAction,
  content: ContentRegistry,
  rng: SeededRng,
  options: ReduceOptions = {}
): EngineResult {
  const utcDate = options.utcDate;

  switch (action.type) {
    case 'move': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      if (
        typeof state.district !== 'string' ||
        !Object.prototype.hasOwnProperty.call(content.districts, state.district)
      ) {
        return {
          state,
          events: [{ type: 'error', message: `Unknown district: ${safeDescribeValue(state.district)}` }],
          coinEvents: [],
          soundCues: [{ id: 'ui_deny' }],
          dialogRequests: []
        };
      }
      const district = content.districts[state.district];
      const nextState = movePlayer(state, action.dx, action.dy, action.dt, district, action.speedScale);
      return {
        state: nextState,
        events: [],
        coinEvents: [],
        soundCues: [],
        dialogRequests: []
      };
    }

    case 'interact': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      if (
        typeof state.district !== 'string' ||
        !Object.prototype.hasOwnProperty.call(content.districts, state.district)
      ) {
        return {
          state,
          events: [{ type: 'error', message: `Unknown district: ${safeDescribeValue(state.district)}` }],
          coinEvents: [],
          soundCues: [{ id: 'ui_deny' }],
          dialogRequests: []
        };
      }
      const district = content.districts[state.district];
      const resolved = findInteractTarget(state, district);
      const npc = action.targetNpcId
        ? district.npcs.find((n) => n.id === action.targetNpcId) ?? null
        : resolved.kind === 'npc'
          ? resolved.npc
          : null;
      const zone = action.targetZoneId
        ? district.zones.find((z) => z.id === action.targetZoneId) ?? null
        : resolved.kind === 'zone'
          ? resolved.zone
          : null;

      if (npc) {
        const talkedNpcs = state.talkedNpcs.includes(npc.id)
          ? state.talkedNpcs
          : [...state.talkedNpcs, npc.id];
        return finalizeResult(
          { ...state, talkedNpcs },
          [{ type: 'state_changed', message: `Interacted with ${npc.name}`, data: { npcId: npc.id } }],
          [],
          [{ id: 'ui_select' }],
          [
            {
              id: npc.dialogId ?? `npc_${npc.id}`,
              speaker: npc.name,
              text: npc.bio ?? `${npc.name} waves warmly!`,
              mood: 'happy'
            }
          ],
          content,
          undefined,
          utcDate
        );
      }

      if (zone) {
        const visitedZones = state.visitedZones.includes(zone.id)
          ? state.visitedZones
          : [...state.visitedZones, zone.id];
        return finalizeResult(
          { ...state, visitedZones },
          [{ type: 'state_changed', message: `Interacted with ${zone.name}`, data: { zoneId: zone.id } }],
          [],
          [{ id: 'door_open' }],
          [],
          content,
          zone.shopId,
          utcDate
        );
      }

      return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
    }

    case 'advance_time': {
      const res = advanceTime(state, action.minutes, {
        applyClockMutator: action.applyClockMutator ?? true
      });
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          res.state,
          res.events,
          [],
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'sleep': {
      const res = sleepAction(state);
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          res.state,
          res.events,
          [],
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'blackout': {
      const res = checkBlackout(state, { force: true, reason: action.reason });
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          res.state,
          res.events,
          [],
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'stat_delta': {
      const res = applyStatDelta(state, action.delta, {
        skills: content.skills,
        source: action.source,
        skipFunMultiplier: action.skipFunMultiplier,
        skipLatePenalty: action.skipLatePenalty
      });
      const bounty =
        typeof action.delta.intel === 'number' &&
        Number.isFinite(action.delta.intel) &&
        action.delta.intel > 0 &&
        res.state.mode !== 'game_over'
          ? autoProgressBounty(res.state, 'study', content)
          : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          [],
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'unlock_skill': {
      const res = unlockSkill(state, action.skillId, content.skills);
      return finalizeResult(res.state, res.events, [], res.soundCues, [], content, undefined, utcDate);
    }

    case 'fast_travel': {
      const res = fastTravel(state, action.pinId, content);
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          res.state,
          res.events,
          [],
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'transfer_district': {
      const res = transferDistrict(state, action.district, action.x, action.y, content);
      return finalizeResult(res.state, res.events, [], res.soundCues, [], content, undefined, utcDate);
    }

    case 'buy_home_depot_cart': {
      const res = buyHomeDepotCart(state, action.cart, content);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        res.reopenPanel,
        utcDate
      );
    }

    case 'home_depot_shift': {
      const res = performHomeDepotShift(state, rng, action.performance, content.skills);
      const bounty = res.ok ? autoProgressBounty(res.state, 'work', content) : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'buy_fugu_meal': {
      const res = buyFuguMeal(state, action.mealId, rng, content.skills);
      const bounty = res.ok ? autoProgressBounty(res.state, 'food', content) : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'rate_burger_spot': {
      const res = rateBurgerSpot(state, action.entry, content);
      const bounty = res.ok ? autoProgressBounty(res.state, 'food', content) : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'eat_freeze_dried': {
      const res = eatFreezeDriedMeal(state, action.mealId, content);
      const bounty = res.ok ? autoProgressBounty(res.state, 'food', content) : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'print_3d': {
      const res = print3dBlueprint(state, action.blueprintId, action.calibrationScore ?? 70, rng, content);
      const bounty = res.ok ? autoProgressBounty(res.state, 'print', content) : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'use_dog_toy': {
      const res = useDogToy(state);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'upgrade_treehouse_stage': {
      const res = upgradeTreehouseStage(state, content.skills);
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          res.state,
          res.events,
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'buy_treehouse_upgrade': {
      const res = buyTreehouseUpgrade(state, action.upgrade);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'set_companion': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      return finalizeResult(
        { ...state, companion: action.companion },
        [
          {
            type: 'state_changed',
            message: action.companion
              ? `${action.companion.name} joined your squad!`
              : 'Companion left the squad.'
          }
        ],
        [],
        [{ id: action.companion ? 'companion_join' : 'ui_select' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'church_visit': {
      const res = resolveChurchVisit(state, rng, {
        sleepover: action.sleepover,
        friendIds: action.friendIds
      });
      const bounty = res.ok ? autoProgressBounty(res.state, 'church', content) : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          res.coinEvents,
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'accept_quest': {
      const res = acceptQuest(state, action.questId, content.quests);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'progress_quest': {
      const res = progressQuestObjective(
        state,
        action.questId,
        action.objectiveId,
        action.amount ?? 1,
        content.quests
      );
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'turn_in_quest': {
      const res = turnInQuest(state, action.questId, content.quests);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'complete_act': {
      const res = completeAct(state, action.act);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'refresh_daily_bounties': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      const nextState = refreshDailyBounties(state, content.dailyBounties, rng);
      return finalizeResult(
        nextState,
        [{ type: 'quest_updated', message: 'Daily bounties refreshed.' }],
        [],
        [],
        [],
        content,
        undefined,
        action.utcDate ?? utcDate
      );
    }

    case 'claim_daily_bounty': {
      const res = claimDailyBounty(state, action.bountyId, action.utcDate ?? utcDate);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        action.utcDate ?? utcDate
      );
    }

    case 'progress_daily_bounty': {
      const res = progressDailyBounty(
        state,
        { bountyId: action.bountyId, actionType: action.actionType, amount: action.amount },
        content.dailyBounties
      );
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'unlock_collectible': {
      const res = unlockCollectible(state, action.kind, action.id);
      return finalizeResult(
        res.state,
        res.events,
        res.coinEvents,
        res.soundCues,
        res.dialogRequests,
        content,
        undefined,
        utcDate
      );
    }

    case 'set_flag': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      if (
        typeof action.key !== 'string' ||
        action.key.length === 0 ||
        REDUCER_POLLUTION_KEYS.has(action.key)
      ) {
        return finalizeResult(
          state,
          [{ type: 'error', message: 'Invalid flag key.' }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      return finalizeResult(
        { ...state, flags: { ...state.flags, [action.key]: action.value } },
        [{ type: 'state_changed', message: `Flag ${safeDescribeValue(action.key)}=${safeDescribeValue(action.value)}` }],
        [],
        [],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'start_battle': {
      const res = startBattle(state, action.enemyId, content, rng);
      return finalizeResult(res.state, res.events, res.coinEvents, res.soundCues, [], content, undefined, utcDate);
    }

    case 'battle_action': {
      const wasOngoing = state.activeBattle?.status === 'ongoing';
      const res = applyBattleAction(state, action.action, content, rng);
      const wonBattle = wasOngoing && res.state.activeBattle?.status === 'victory';
      const bounty = wonBattle ? autoProgressBounty(res.state, 'battle', content) : { state: res.state, events: [] };
      return finalizeResult(
        bounty.state,
        [...res.events, ...bounty.events],
        res.coinEvents,
        res.soundCues,
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'finish_battle': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      if (!state.activeBattle || state.activeBattle.status === 'ongoing') {
        return finalizeResult(
          state,
          [{ type: 'error', message: 'Cannot finish an ongoing or missing battle.' }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      const nextState = finishBattle(state);
      return finalizeResult(nextState, [], [], [], [], content, undefined, utcDate);
    }

    case 'start_minigame': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      const canonicalMinigameId = normalizeMinigameId(action.minigameId);
      if (!canonicalMinigameId) {
        return finalizeResult(
          state,
          [{ type: 'error', message: 'Invalid minigameId.' }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      return finalizeResult(
        {
          ...state,
          mode: 'minigame',
          activeMinigame: {
            id: canonicalMinigameId,
            startedAtMinute: state.clockMinutes,
            meta: action.meta
          }
        },
        [
          {
            type: 'minigame_started',
            message: `Started minigame: ${canonicalMinigameId}`,
            data: { minigameId: canonicalMinigameId }
          }
        ],
        [],
        [{ id: 'ui_select' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'complete_minigame': {
      if (state.mode === 'game_over') {
        return finalizeResult(
          state,
          [{ type: 'error', message: 'Cannot complete minigame after game over.' }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      const r = action.result;
      const canonicalMinigameId = normalizeMinigameId(r.minigameId);
      if (!canonicalMinigameId) {
        return finalizeResult(
          state,
          [{ type: 'error', message: 'Invalid minigameId.' }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }

      const safeScore = Number.isFinite(r.score) ? Math.max(0, Math.round(r.score)) : 0;
      const alreadyCompleted = state.completedMinigames.some(
        (id) => id.trim().toLowerCase() === canonicalMinigameId
      );
      const isFirstClear = r.completed && !alreadyCompleted;
      const events: EngineEvent[] = [];
      const dialogRequests: DialogRequest[] = [];
      const soundCues: SoundCue[] = Array.isArray(r.soundCues) ? r.soundCues.slice() : [];
      const coinEvents: ShaniCoinEvent[] = [];

      const isBattleHook =
        state.activeBattle?.status === 'ongoing' &&
        state.activeBattle.pendingMinigameHook === canonicalMinigameId;
      let nextState: GameState = {
        ...state,
        mode: isBattleHook
          ? 'battle'
          : state.mode === 'minigame'
            ? 'playing'
            : state.mode,
        activeMinigame: null,
        activeBattle:
          isBattleHook && state.activeBattle
            ? { ...state.activeBattle, pendingMinigameHook: undefined }
            : state.activeBattle
      };

      if (typeof r.minutesSpent === 'number' && Number.isFinite(r.minutesSpent) && r.minutesSpent > 0) {
        const t = advanceTime(nextState, r.minutesSpent, { silent: false });
        nextState = t.state;
        events.push(...t.events);
        dialogRequests.push(...t.dialogRequests);
        if (t.gameOver || nextState.mode === 'game_over') {
          return finalizeResult(
            nextState,
            events,
            [],
            [...soundCues, { id: 'game_over' }],
            dialogRequests,
            content,
            undefined,
            utcDate
          );
        }
      }

      const nextItems = { ...nextState.inventory.items };
      if (r.itemsAwarded && typeof r.itemsAwarded === 'object') {
        for (const [id, qty] of Object.entries(r.itemsAwarded)) {
          if (REDUCER_POLLUTION_KEYS.has(id) || id.length === 0 || id.length > 64) continue;
          if (typeof qty !== 'number' || !Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) continue;
          const rawPrev = Object.prototype.hasOwnProperty.call(nextItems, id) ? nextItems[id] ?? 0 : 0;
          const safePrev = Number.isFinite(rawPrev) ? rawPrev : 0;
          nextItems[id] = Math.min(MAX_ITEM_STACK, safePrev + qty);
        }
      }
      const nextFlags =
        typeof r.unlockedFlag === 'string' &&
        r.unlockedFlag.length > 0 &&
        !REDUCER_POLLUTION_KEYS.has(r.unlockedFlag)
          ? { ...nextState.flags, [r.unlockedFlag]: true }
          : nextState.flags;

      nextState = {
        ...nextState,
        inventory: { ...nextState.inventory, items: nextItems },
        flags: nextFlags,
        completedMinigames: isFirstClear
          ? [...nextState.completedMinigames, canonicalMinigameId]
          : nextState.completedMinigames,
        statsHistory: {
          ...nextState.statsHistory,
          totalMinigamesPlayed: nextState.statsHistory.totalMinigamesPlayed + 1,
          bestBasketballScore:
            canonicalMinigameId === 'basketball'
              ? Math.max(nextState.statsHistory.bestBasketballScore, safeScore)
              : nextState.statsHistory.bestBasketballScore
        }
      };

      events.push({
        type: 'minigame_completed',
        message: r.summaryText,
        data: { minigameId: canonicalMinigameId, score: safeScore, completed: r.completed }
      });

      const statRewards = r.statRewards && typeof r.statRewards === 'object' ? r.statRewards : {};
      const statRes = applyStatDelta(nextState, statRewards, {
        skills: content.skills,
        source: canonicalMinigameId,
        allowBlackout: !isBattleHook
      });
      nextState =
        isBattleHook && statRes.state.energy <= 0
          ? { ...statRes.state, energy: 1 }
          : statRes.state;
      events.push(...statRes.events);
      dialogRequests.push(...statRes.dialogRequests);
      soundCues.push(...statRes.soundCues);

      // Strictly allow ONLY canonical first-clear coin event (never forward forged r.coinEvent!)
      if (isFirstClear && nextState.mode !== 'game_over') {
        try {
          coinEvents.push(getMinigameFirstClearCoinEvent(canonicalMinigameId));
        } catch {
          // Non-canonical minigameId produces no coin event
        }
      }

      const bounty =
        r.completed && nextState.mode !== 'game_over'
          ? autoProgressBounty(nextState, 'minigame', content)
          : { state: nextState, events: [] };

      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...events, ...bounty.events],
          coinEvents,
          soundCues,
          dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'cancel_minigame': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      return finalizeResult(
        {
          ...state,
          mode:
            state.activeBattle?.status === 'ongoing'
              ? 'battle'
              : state.mode === 'minigame'
                ? 'playing'
                : state.mode,
          activeMinigame: null
        },
        [{ type: 'state_changed', message: 'Minigame closed.' }],
        [],
        [{ id: 'ui_cancel' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'grant_cosmetic': {
      if (!isValidCosmeticId(action.itemId)) {
        return finalizeResult(
          state,
          [{ type: 'error', message: `Invalid cosmetic id: ${safeDescribeValue(action.itemId)}` }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      if (content.cosmetics.length > 0) {
        const def = content.cosmetics.find((c) => c.id === action.itemId);
        const sanitized = def ? sanitizeCosmeticItem(def) : { valid: false, errors: ['Unknown cosmetic'] };
        if (!sanitized.valid || !sanitized.item) {
          return finalizeResult(
            state,
            [{ type: 'error', message: `Unknown or invalid cosmetic id: ${safeDescribeValue(action.itemId)}` }],
            [],
            [{ id: 'ui_deny' }],
            [],
            content,
            undefined,
            utcDate
          );
        }
      }
      if (state.ownedCosmetics.includes(action.itemId)) {
        return finalizeResult(state, [], [], [], [], content, undefined, utcDate);
      }
      return finalizeResult(
        { ...state, ownedCosmetics: [...state.ownedCosmetics, action.itemId] },
        [{ type: 'cosmetic_equipped', message: `Unlocked cosmetic ${action.itemId}.`, data: { itemId: action.itemId } }],
        [],
        [{ id: 'collectible_chime' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'equip_cosmetic': {
      if (!COSMETIC_CATEGORIES.includes(action.category)) {
        return finalizeResult(
          state,
          [{ type: 'error', message: `Invalid cosmetic category: ${safeDescribeValue(action.category)}` }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      if (action.itemId !== null) {
        if (!isValidCosmeticId(action.itemId) || !state.ownedCosmetics.includes(action.itemId)) {
          return finalizeResult(
            state,
            [{ type: 'error', message: `Cosmetic not owned or invalid: ${safeDescribeValue(action.itemId)}` }],
            [],
            [{ id: 'ui_deny' }],
            [],
            content,
            undefined,
            utcDate
          );
        }
        if (content.cosmetics.length > 0) {
          const def = content.cosmetics.find((c) => c.id === action.itemId);
          const sanitized = def ? sanitizeCosmeticItem(def) : { valid: false, errors: ['Unknown cosmetic'] };
          if (!sanitized.valid || !sanitized.item || sanitized.item.category !== action.category) {
            return finalizeResult(
              state,
              [
                {
                  type: 'error',
                  message: `Cosmetic ${safeDescribeValue(action.itemId)} does not match category ${safeDescribeValue(action.category)}.`
                }
              ],
              [],
              [{ id: 'ui_deny' }],
              [],
              content,
              undefined,
              utcDate
            );
          }
        }
      }
      const nextEquipped = {
        ...state.equippedCosmetics,
        [action.category]: action.itemId
      };
      const nextTreehouse =
        action.category === 'treehouse_led'
          ? { ...state.treehouse, ledTheme: action.itemId ?? 'default_warm' }
          : state.treehouse;
      return finalizeResult(
        { ...state, equippedCosmetics: nextEquipped, treehouse: nextTreehouse },
        [
          {
            type: 'cosmetic_equipped',
            message: action.itemId
              ? `Equipped ${action.itemId} (${action.category}).`
              : `Cleared ${action.category} slot.`,
            data: { category: action.category, itemId: action.itemId }
          }
        ],
        [],
        [{ id: 'ui_select' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'switch_sibling': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      if (action.sibling !== 'asher' && action.sibling !== 'elliot') {
        return {
          state,
          events: [{ type: 'error', message: `Invalid sibling: ${safeDescribeValue(action.sibling)}` }],
          coinEvents: [],
          soundCues: [{ id: 'ui_deny' }],
          dialogRequests: []
        };
      }
      if (state.activeBattle && state.activeBattle.status === 'ongoing') {
        return {
          state,
          events: [
            {
              type: 'error',
              message: 'Cannot switch sibling directly during an ongoing battle; use battle switch instead.'
            }
          ],
          coinEvents: [],
          soundCues: [{ id: 'ui_deny' }],
          dialogRequests: []
        };
      }
      return finalizeResult(
        { ...state, activeSibling: action.sibling },
        [{ type: 'state_changed', message: `Switched active sibling to ${action.sibling}.` }],
        [],
        [{ id: 'tag_switch' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'set_mode': {
      return finalizeResult(
        { ...state, mode: action.mode },
        [],
        [],
        [],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'set_weather': {
      if (state.mode === 'game_over') {
        return { state, events: [], coinEvents: [], soundCues: [], dialogRequests: [] };
      }
      return finalizeResult(
        { ...state, weather: action.weather },
        [{ type: 'state_changed', message: `Weather shifted to ${action.weather}.` }],
        [],
        [],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'apply_coin_event': {
      return finalizeResult(
        state,
        [],
        [action.event],
        [],
        [],
        content,
        undefined,
        action.utcDate ?? utcDate
      );
    }

    case 'start_ng_plus': {
      if (!canStartNewGamePlus(state)) {
        return finalizeResult(
          state,
          [{ type: 'error', message: 'Defeat Evil Hamburger Part 2 before starting New Game+.' }],
          [],
          [{ id: 'ui_deny' }],
          [],
          content,
          undefined,
          utcDate
        );
      }
      let nextState = startNewGamePlus(state, action.mutators ?? []);
      nextState = hydrateStarterQuests(nextState, content);
      nextState = refreshDailyBounties(nextState, content.dailyBounties, rng);
      return finalizeResult(
        nextState,
        [
          {
            type: 'ng_plus_started',
            message: `Started New Game+ Tier ${nextState.ngPlusLevel}!`,
            data: { ngPlusLevel: nextState.ngPlusLevel }
          }
        ],
        [],
        [{ id: 'act_complete' }],
        [],
        content,
        undefined,
        utcDate
      );
    }

    case 'dog_encounter': {
      const res = resolveDogEncounter(state, action.dogId, action.outcome);
      const bounty =
        res.ok && (action.outcome === 'escaped' || action.outcome === 'distracted')
          ? autoProgressBounty(res.state, 'dog_dodge', content)
          : { state: res.state, events: [] };
      return refreshBountiesIfDayAdvanced(
        state.day,
        finalizeResult(
          bounty.state,
          [...res.events, ...bounty.events],
          [],
          res.soundCues,
          res.dialogRequests,
          content,
          undefined,
          utcDate
        ),
        content
      );
    }

    case 'check_achievements': {
      return finalizeResult(state, [], [], [], [], content, undefined, utcDate, true);
    }

    default: {
      const exhaustive: never = action;
      throw new Error(`Unhandled engine action: ${JSON.stringify(exhaustive)}`);
    }
  }
}
