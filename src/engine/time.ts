import type {
  DayOfWeek,
  DialogRequest,
  DistrictId,
  EngineEvent,
  GameState,
  ScheduleWindow,
  SoundCue,
  TimeOfDayPhase
} from './types';

export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 1440;
export const MORNING_START_MINUTES = 420; // 7:00 AM
export const SLEEP_ALLOWED_START_MINUTES = 1140; // 7:00 PM
export const LATE_NIGHT_START_MINUTES = 1290; // 9:30 PM
export const LATE_NIGHT_END_MINUTES = 419; // 6:59 AM
export const FALL_CREEK_TRIP_MINUTES = 720; // 12h roadtrip
export const BLACKOUT_ADVANCE_MINUTES = 480; // 8h forced recovery
export const BLACKOUT_ENERGY_CAP = 40;
export const BLACKOUT_ENERGY_RATIO = 0.25;
export const SLEEP_MIN_RECOVERY_RATIO = 0.45;
export const DEFAULT_BEDROOM_SPAWN = { district: 'home' as DistrictId, x: 220, y: 260 };

const DAY_NAMES: readonly string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function normalizeClockMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return MORNING_START_MINUTES;
  const mod = Math.floor(minutes) % MINUTES_PER_DAY;
  return mod < 0 ? mod + MINUTES_PER_DAY : mod;
}

export function getDayOfWeek(day: number): DayOfWeek {
  const safeDay = Math.max(1, Math.trunc(day));
  return (((safeDay - 1) % 7) as DayOfWeek);
}

export function getDayName(day: number): string {
  return DAY_NAMES[getDayOfWeek(day)] ?? 'Sun';
}

export function isWeekend(day: number): boolean {
  const dow = getDayOfWeek(day);
  return dow === 0 || dow === 6;
}

export function getDaysRemaining(
  state: Pick<GameState, 'day' | 'daysLimit'> & { mode?: GameState['mode'] }
): number {
  if (state.mode === 'game_over') return 0;
  return Math.max(0, state.daysLimit - state.day + 1);
}

export function isLateNight(clockMinutes: number): boolean {
  const m = normalizeClockMinutes(clockMinutes);
  return m >= LATE_NIGHT_START_MINUTES || m <= LATE_NIGHT_END_MINUTES;
}

export function getTimeOfDayPhase(clockMinutes: number): TimeOfDayPhase {
  const m = normalizeClockMinutes(clockMinutes);
  if (m >= LATE_NIGHT_START_MINUTES || m <= LATE_NIGHT_END_MINUTES) return 'late_night';
  if (m < 540) return 'dawn'; // 7:00 AM - 8:59 AM
  if (m < 720) return 'morning'; // 9:00 AM - 11:59 AM
  if (m < 1050) return 'afternoon'; // 12:00 PM - 5:29 PM
  return 'evening'; // 5:30 PM - 9:29 PM
}

export function formatClock(clockMinutes: number): string {
  const m = normalizeClockMinutes(clockMinutes);
  const hours24 = Math.floor(m / 60);
  const mins = m % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function isWithinSchedule(
  day: number,
  clockMinutes: number,
  schedule: ScheduleWindow | undefined
): boolean {
  if (!schedule) return true;
  const dow = getDayOfWeek(day);
  if (!schedule.days.includes(dow)) return false;
  const m = normalizeClockMinutes(clockMinutes);
  if (schedule.startMinute <= schedule.endMinute) {
    return m >= schedule.startMinute && m <= schedule.endMinute;
  }
  // Overnight schedule window (e.g., 21:00 -> 02:00)
  return m >= schedule.startMinute || m <= schedule.endMinute;
}

export interface TimeStepResult {
  state: GameState;
  events: EngineEvent[];
  dialogRequests: DialogRequest[];
  soundCues: SoundCue[];
  dayChanged: boolean;
  gameOver: boolean;
}

export interface AdvanceTimeOptions {
  applyClockMutator?: boolean;
  silent?: boolean;
}

export function advanceTime(
  state: GameState,
  rawMinutes: number,
  options: AdvanceTimeOptions = {}
): TimeStepResult {
  const events: EngineEvent[] = [];
  const dialogRequests: DialogRequest[] = [];
  const soundCues: SoundCue[] = [];

  if (state.mode === 'game_over') {
    return { state, events, dialogRequests, soundCues, dayChanged: false, gameOver: false };
  }

  if (!Number.isFinite(rawMinutes) || rawMinutes <= 0) {
    return { state, events, dialogRequests, soundCues, dayChanged: false, gameOver: false };
  }

  let minutes = Math.round(rawMinutes);
  if (options.applyClockMutator !== false && state.mutators.includes('speed_clock')) {
    minutes = Math.round(minutes * 1.25);
  }
  minutes = Math.max(0, minutes);

  const totalMinutes = state.clockMinutes + minutes;
  const dayOverflow = Math.floor(totalMinutes / MINUTES_PER_DAY);
  const nextClockMinutes = totalMinutes % MINUTES_PER_DAY;
  const nextDay = state.day + dayOverflow;

  // Tick all minute-based buffs cleanly
  const prevBuffs = state.buffs;
  const nextFoodBuffs: Record<string, number> = {};
  for (const [key, remaining] of Object.entries(prevBuffs.foodBuffs)) {
    const nextRemaining = Math.max(0, remaining - minutes);
    if (nextRemaining > 0) {
      nextFoodBuffs[key] = nextRemaining;
    } else if (remaining > 0) {
      events.push({
        type: 'buff_expired',
        message: `${key} wore off.`,
        data: { buff: key }
      });
    }
  }

  const nextDumpling = Math.max(0, prevBuffs.dumplingTimer - minutes);
  const nextEspresso = Math.max(0, prevBuffs.espressoFocusTimer - minutes);
  const nextMaxEnergyBuff = Math.max(0, prevBuffs.maxEnergyBuffTimer - minutes);
  const nextDogToyCooldown = Math.max(0, prevBuffs.dogToyCooldownMinutes - minutes);
  const nextSugarRush = Math.max(0, prevBuffs.sugarRushTimer - minutes);

  let nextMaxEnergy = state.maxEnergy;
  let nextEnergy = state.energy;

  if (prevBuffs.dumplingTimer > 0 && nextDumpling === 0) {
    events.push({
      type: 'buff_expired',
      message: 'Dumpling Power wore off.',
      data: { buff: 'dumplingTimer' }
    });
  }
  if (prevBuffs.espressoFocusTimer > 0 && nextEspresso === 0) {
    events.push({
      type: 'buff_expired',
      message: 'Espresso Focus wore off.',
      data: { buff: 'espressoFocusTimer' }
    });
  }
  let nextMaxEnergyBuffAmount = prevBuffs.maxEnergyBuffAmount;
  if (prevBuffs.maxEnergyBuffTimer > 0 && nextMaxEnergyBuff === 0) {
    const revertAmount = Math.max(0, prevBuffs.maxEnergyBuffAmount);
    const floorMax = Math.min(state.maxEnergy, 50);
    nextMaxEnergy = Math.max(floorMax, state.maxEnergy - revertAmount);
    nextEnergy = Math.min(nextEnergy, nextMaxEnergy);
    nextMaxEnergyBuffAmount = 0;
    events.push({
      type: 'buff_expired',
      message: 'Max Energy boost wore off.',
      data: { buff: 'maxEnergyBuffTimer' }
    });
  }
  if (prevBuffs.sugarRushTimer > 0 && nextSugarRush === 0) {
    events.push({
      type: 'buff_expired',
      message: 'Sugar Rush wore off.',
      data: { buff: 'sugarRushTimer' }
    });
  }

  let nextCompanion = state.companion;
  if (state.companion) {
    const remaining = state.companion.remainingMinutes - minutes;
    if (remaining <= 0) {
      const leftName = state.companion.name;
      nextCompanion = null;
      events.push({
        type: 'companion_left',
        message: `${leftName} headed home for the evening.`,
        data: { companionId: state.companion.id }
      });
      if (!options.silent) {
        dialogRequests.push({
          id: `companion_left_${state.companion.id}_${nextDay}_${nextClockMinutes}`,
          speaker: leftName,
          text: 'Gotta head home! Catch you next time at the treehouse!',
          mood: 'happy'
        });
      }
    } else {
      nextCompanion = { ...state.companion, remainingMinutes: remaining };
    }
  }

  let nextMode: GameState['mode'] = state.mode;
  let gameOver = false;
  let clampedDay = nextDay;
  if (nextDay > state.daysLimit) {
    clampedDay = Math.min(nextDay, state.daysLimit);
    nextMode = 'game_over';
    gameOver = true;
    events.push({
      type: 'game_over',
      message: 'Time ran out! Retry for free to keep exploring, or return to Title.',
      data: { day: clampedDay, daysLimit: state.daysLimit }
    });
    if (!options.silent) {
      dialogRequests.push({
        id: `game_over_${clampedDay}`,
        speaker: 'Narrator',
        text: `All ${state.daysLimit} days are up! Retry for free to keep building your Treehouse, or return to Title.`,
        mood: 'warning'
      });
    }
  }

  if (dayOverflow > 0 && clampedDay > state.day) {
    events.push({
      type: 'day_changed',
      message: `Day ${clampedDay} (${getDayName(clampedDay)})`,
      data: { day: clampedDay, previousDay: state.day }
    });
  }

  events.push({
    type: 'time_advanced',
    message: `Advanced ${formatDuration(minutes)} to ${formatClock(nextClockMinutes)}`,
    data: { minutes, clockMinutes: nextClockMinutes, day: clampedDay }
  });

  const nextState: GameState = {
    ...state,
    day: clampedDay,
    clockMinutes: nextClockMinutes,
    energy: nextEnergy,
    maxEnergy: nextMaxEnergy,
    mode: nextMode,
    companion: nextCompanion,
    buffs: {
      ...prevBuffs,
      dumplingTimer: nextDumpling,
      espressoFocusTimer: nextEspresso,
      maxEnergyBuffTimer: nextMaxEnergyBuff,
      maxEnergyBuffAmount: nextMaxEnergyBuffAmount,
      dogToyCooldownMinutes: nextDogToyCooldown,
      sugarRushTimer: nextSugarRush,
      foodBuffs: nextFoodBuffs
    },
    statsHistory: {
      ...state.statsHistory,
      totalMinutesElapsed: state.statsHistory.totalMinutesElapsed + minutes
    }
  };

  return {
    state: nextState,
    events,
    dialogRequests,
    soundCues,
    dayChanged: dayOverflow > 0 && clampedDay > state.day,
    gameOver
  };
}

export function getSleepRecoveryRatio(clockMinutes: number): number {
  const m = normalizeClockMinutes(clockMinutes);
  // 7:00 PM - 9:29 PM (1140..1289): full 100% recovery (aligned with LATE_NIGHT_START_MINUTES)
  if (m >= SLEEP_ALLOWED_START_MINUTES && m < LATE_NIGHT_START_MINUTES) return 1.0;
  // 9:30 PM - 11:59 PM (1290..1439): 75% recovery
  if (m >= LATE_NIGHT_START_MINUTES) return 0.75;
  // 12:00 AM - 6:59 AM (0..419): linear ramp from 70% down to 45% floor (strictly > blackout)
  if (m <= LATE_NIGHT_END_MINUTES) {
    const ratio = 0.7 - (m / LATE_NIGHT_END_MINUTES) * (0.7 - SLEEP_MIN_RECOVERY_RATIO);
    return Math.max(SLEEP_MIN_RECOVERY_RATIO, Math.min(0.7, ratio));
  }
  // Should not normally be called during daytime
  return 0.5;
}

export function canSleepNow(clockMinutes: number): boolean {
  const m = normalizeClockMinutes(clockMinutes);
  return m >= SLEEP_ALLOWED_START_MINUTES || m <= LATE_NIGHT_END_MINUTES;
}

export interface SleepOptions {
  force?: boolean;
}

export function sleepAction(state: GameState, options: SleepOptions = {}): TimeStepResult {
  if (state.mode === 'game_over') {
    return { state, events: [], dialogRequests: [], soundCues: [], dayChanged: false, gameOver: false };
  }
  const m = normalizeClockMinutes(state.clockMinutes);
  if (!options.force && !canSleepNow(m)) {
    return {
      state,
      events: [
        {
          type: 'error',
          message: 'Too early to sleep! Bedtime opens at 7:00 PM.'
        }
      ],
      dialogRequests: [
        {
          id: `sleep_blocked_${state.day}_${m}`,
          speaker: 'Bed',
          text: 'It is still daytime! Come back after 7:00 PM to go to sleep.',
          mood: 'happy'
        }
      ],
      soundCues: [{ id: 'ui_deny' }],
      dayChanged: false,
      gameOver: false
    };
  }

  const recoveryRatio = getSleepRecoveryRatio(m);
  const restoredEnergy = Math.max(1, Math.min(state.maxEnergy, Math.round(state.maxEnergy * recoveryRatio)));
  const minutesToMorning =
    m >= MORNING_START_MINUTES
      ? MINUTES_PER_DAY - m + MORNING_START_MINUTES
      : MORNING_START_MINUTES - m;

  const clearedBase: GameState = {
    ...state,
    clockMinutes: m,
    fun: 0,
    companion: null,
    buffs: {
      ...state.buffs,
      hasBentoBonus: false,
      saltPepperBonus: false
    },
    statsHistory: {
      ...state.statsHistory,
      totalSleeps: state.statsHistory.totalSleeps + 1
    }
  };

  const stepped = advanceTime(clearedBase, minutesToMorning, { silent: true, applyClockMutator: false });
  const nextEnergy = Math.min(stepped.state.maxEnergy, restoredEnergy);

  const nextState: GameState = {
    ...stepped.state,
    energy: nextEnergy
  };

  const pct = Math.round(recoveryRatio * 100);
  const events: EngineEvent[] = [
    ...stepped.events,
    {
      type: 'sleep',
      message: `Slept until 7:00 AM (${pct}% energy recovery -> ${nextEnergy}/${nextState.maxEnergy}).`,
      data: { recoveryPct: pct, energy: nextEnergy, day: nextState.day }
    }
  ];

  const dialogRequests: DialogRequest[] = [];
  if (stepped.gameOver) {
    dialogRequests.push({
      id: `game_over_sleep_${nextState.day}`,
      speaker: 'Narrator',
      text: `Morning arrived, and all ${nextState.daysLimit} days are up! Retry for free or return to Title.`,
      mood: 'warning'
    });
  } else {
    dialogRequests.push({
      id: `sleep_done_${nextState.day}`,
      speaker: 'Morning',
      text: `Good morning! Day ${nextState.day} (${getDayName(nextState.day)}) begins with ${nextEnergy}/${nextState.maxEnergy} Energy (${pct}% recovery).`,
      mood: 'happy'
    });
  }

  return {
    state: nextState,
    events,
    dialogRequests,
    soundCues: [{ id: stepped.gameOver ? 'game_over' : 'sleep_chime' }],
    dayChanged: stepped.dayChanged,
    gameOver: stepped.gameOver
  };
}

export interface BlackoutOptions {
  force?: boolean;
  reason?: string;
  bedroomSpawn?: { district: DistrictId; x: number; y: number };
}

export function checkBlackout(state: GameState, options: BlackoutOptions = {}): TimeStepResult {
  if (state.mode === 'game_over') {
    return { state, events: [], dialogRequests: [], soundCues: [], dayChanged: false, gameOver: false };
  }
  if (!options.force && state.energy > 0) {
    return { state, events: [], dialogRequests: [], soundCues: [], dayChanged: false, gameOver: false };
  }

  const spawn = options.bedroomSpawn ?? DEFAULT_BEDROOM_SPAWN;
  const recoveryEnergy = Math.max(
    1,
    Math.min(BLACKOUT_ENERGY_CAP, Math.round(state.maxEnergy * BLACKOUT_ENERGY_RATIO))
  );

  const clearedBase: GameState = {
    ...state,
    energy: 0,
    fun: 0,
    companion: null,
    district: spawn.district,
    x: spawn.x,
    y: spawn.y,
    nearbyNpcId: null,
    nearbyZoneId: null,
    daysBlackedOut: state.daysBlackedOut + 1,
    buffs: {
      ...state.buffs,
      hasBentoBonus: false,
      saltPepperBonus: false
    }
  };

  const stepped = advanceTime(clearedBase, BLACKOUT_ADVANCE_MINUTES, {
    silent: true,
    applyClockMutator: false
  });
  const nextEnergy = Math.min(stepped.state.maxEnergy, recoveryEnergy);

  const nextState: GameState = {
    ...stepped.state,
    energy: nextEnergy
  };

  const reasonText = options.reason ? ` (${options.reason})` : '';
  const events: EngineEvent[] = [
    ...stepped.events,
    {
      type: 'blackout',
      message: `Passed out from exhaustion${reasonText}. Woke in Bedroom 8h later with ${nextEnergy} Energy.`,
      data: {
        recoveryEnergy: nextEnergy,
        daysBlackedOut: nextState.daysBlackedOut,
        day: nextState.day
      }
    }
  ];

  const dialogRequests: DialogRequest[] = [
    {
      id: `blackout_${nextState.day}_${nextState.clockMinutes}_${nextState.daysBlackedOut}`,
      speaker: 'Mom (Kim)',
      text: stepped.gameOver
        ? `Whoa, you crashed right out${reasonText} — and summer break just wrapped up! Let's see how you did.`
        : `Whoa, you ran completely out of energy${reasonText}! You woke up in the Bedroom 8 hours later with ${nextEnergy} Energy. Remember to sleep before midnight!`,
      mood: 'warning'
    }
  ];

  return {
    state: nextState,
    events,
    dialogRequests,
    soundCues: [{ id: stepped.gameOver ? 'game_over' : 'blackout_thud' }],
    dayChanged: stepped.dayChanged,
    gameOver: stepped.gameOver
  };
}
