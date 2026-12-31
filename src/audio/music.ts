import {
  clampPositiveGain,
  MIN_GAIN,
  noteToFreq,
  playNoiseBurst,
  playTone,
  safeDisconnect,
  safeTime,
  type AudioContextLike,
  type GainNodeLike,
  type OscWave
} from './synth';

export const CANONICAL_MUSIC_TRACKS = [
  'home_cozy',
  'town_upbeat',
  'roadtrip_groove',
  'wilderness_breeze',
  'boss_synth',
  'victory_fanfare'
] as const;

export type MusicTrackId = (typeof CANONICAL_MUSIC_TRACKS)[number];

export const LOOPING_MUSIC_TRACKS: readonly MusicTrackId[] = [
  'home_cozy',
  'town_upbeat',
  'roadtrip_groove',
  'wilderness_breeze',
  'boss_synth'
];

export const MUSIC_TRACK_ALIASES: Readonly<Record<string, MusicTrackId>> = {
  home_cozy: 'home_cozy',
  theme_home_sunny: 'home_cozy',
  home: 'home_cozy',
  title: 'home_cozy',
  interior: 'home_cozy',
  neighborhood: 'home_cozy',
  treehouse: 'home_cozy',

  town_upbeat: 'town_upbeat',
  theme_downtown_bop: 'town_upbeat',
  downtown: 'town_upbeat',
  town: 'town_upbeat',
  shop: 'town_upbeat',
  burger_strip: 'town_upbeat',
  arcade: 'town_upbeat',

  roadtrip_groove: 'roadtrip_groove',
  theme_sports_hype: 'roadtrip_groove',
  sports: 'roadtrip_groove',
  roadtrip: 'roadtrip_groove',
  slurpee: 'roadtrip_groove',
  park: 'roadtrip_groove',

  wilderness_breeze: 'wilderness_breeze',
  theme_wilderness_trail: 'wilderness_breeze',
  wilderness: 'wilderness_breeze',
  trail: 'wilderness_breeze',
  camp: 'wilderness_breeze',
  falls: 'wilderness_breeze',

  boss_synth: 'boss_synth',
  boss: 'boss_synth',
  theme_boss: 'boss_synth',
  battle: 'boss_synth',
  battle_boss: 'boss_synth',
  evil_hamburger: 'boss_synth',
  evil_hamburger_part1: 'boss_synth',
  evil_hamburger_part2: 'boss_synth',
  supreme_court: 'boss_synth',
  supreme_court_1: 'boss_synth',
  supreme_court_2: 'boss_synth',

  victory_fanfare: 'victory_fanfare',
  theme_victory: 'victory_fanfare',
  victory: 'victory_fanfare',
  win_fanfare: 'victory_fanfare',
  fanfare: 'victory_fanfare'
};

export type TimerHandle = ReturnType<typeof setTimeout>;
export type IntervalHandle = ReturnType<typeof setInterval>;

export interface TimerApi {
  setTimeout(cb: () => void, ms: number): TimerHandle;
  clearTimeout(id: TimerHandle): void;
  setInterval(cb: () => void, ms: number): IntervalHandle;
  clearInterval(id: IntervalHandle): void;
}

export const DEFAULT_TIMER_API: TimerApi = {
  setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
  setInterval: (cb, ms) => globalThis.setInterval(cb, ms),
  clearInterval: (id) => globalThis.clearInterval(id)
};

export function resolveMusicTrackId(trackId: string): MusicTrackId | null {
  if (typeof trackId !== 'string') return null;
  const key = trackId.trim().toLowerCase();
  if (!key) return null;
  return Object.prototype.hasOwnProperty.call(MUSIC_TRACK_ALIASES, key)
    ? (MUSIC_TRACK_ALIASES[key] ?? null)
    : null;
}

interface TrackPattern {
  readonly id: MusicTrackId;
  readonly bpm: number;
  readonly baseGain: number;
  readonly loop: boolean;
  readonly totalSteps: number;
  readonly swingSec: number;
  readonly chords: readonly (readonly string[])[];
  readonly bass: readonly string[];
  readonly melody: readonly string[];
  readonly melodyWave: OscWave;
  readonly bassWave: OscWave;
  readonly bassFilterHz: number;
  readonly chordFilterHz: number;
  readonly chordWave: OscWave;
  readonly detuneLeadCents?: number;
  readonly ambientMist?: boolean;
  readonly percStyle: 'cozy' | 'upbeat' | 'roadtrip' | 'wilderness' | 'boss';
}

function expandBars(bars: readonly string[]): string[] {
  const out: string[] = [];
  for (const bar of bars) {
    const tokens = bar.trim().split(/\s+/);
    for (const tok of tokens) {
      if (tok) out.push(tok);
    }
  }
  return out;
}

const TRACK_PATTERNS: Readonly<Record<Exclude<MusicTrackId, 'victory_fanfare'>, TrackPattern>> = {
  home_cozy: {
    id: 'home_cozy',
    bpm: 104,
    baseGain: 0.25,
    loop: true,
    totalSteps: 64,
    swingSec: 0,
    chords: [
      ['G3', 'B3', 'D4', 'F#4'],
      ['E3', 'G3', 'B3', 'D4'],
      ['C3', 'E3', 'G3', 'B3'],
      ['D3', 'F#3', 'A3', 'B3']
    ],
    bass: expandBars([
      'G2 . . . . . D3 . G2 . . . . . . .',
      'E2 . . . . . B2 . E2 . . . . . . .',
      'C2 . . . . . G2 . C2 . . . . . . .',
      'D2 . . . . . A2 . D2 . . . . . . .'
    ]),
    melody: expandBars([
      'B4 . D5 . G5 . F#5 . E5 . D5 . B4 . . .',
      'G4 . B4 . D5 . B4 . A4 . G4 . . . . .',
      'E4 . G4 . C5 . B4 . A4 . G4 . E4 . G4 .',
      'A4 . D5 . F#5 . E5 . D5 . A4 . B4 . . .'
    ]),
    melodyWave: 'triangle',
    bassWave: 'sine',
    bassFilterHz: 420,
    chordFilterHz: 1100,
    chordWave: 'triangle',
    percStyle: 'cozy'
  },
  town_upbeat: {
    id: 'town_upbeat',
    bpm: 124,
    baseGain: 0.26,
    loop: true,
    totalSteps: 64,
    swingSec: 0,
    chords: [
      ['C4', 'E4', 'G4'],
      ['G3', 'B3', 'D4'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4']
    ],
    bass: expandBars([
      'C2 . C3 . E2 . G2 . C2 . C3 . E2 . G2 .',
      'G2 . G3 . B2 . D3 . G2 . G3 . B2 . D3 .',
      'A2 . A3 . C3 . E3 . A2 . A3 . C3 . E3 .',
      'F2 . F3 . G2 . B2 . F2 . F3 . G2 . B2 .'
    ]),
    melody: expandBars([
      'E5 . G5 E5 . D5 C5 . E5 . G5 . A5 . G5 .',
      'D5 . G5 D5 . C5 B4 . D5 . G5 . F5 . D5 .',
      'E5 . A5 E5 . D5 C5 . E5 . A5 . G5 . E5 .',
      'F5 . A5 C6 . B5 A5 . G5 . F5 E5 . D5 . .'
    ]),
    melodyWave: 'triangle',
    bassWave: 'square',
    bassFilterHz: 650,
    chordFilterHz: 2200,
    chordWave: 'triangle',
    detuneLeadCents: 3,
    percStyle: 'upbeat'
  },
  roadtrip_groove: {
    id: 'roadtrip_groove',
    bpm: 118,
    baseGain: 0.26,
    loop: true,
    totalSteps: 64,
    swingSec: 0.012,
    chords: [
      ['F3', 'A3', 'C4', 'E4'],
      ['Eb3', 'G3', 'Bb3', 'F4'],
      ['Bb3', 'D4', 'F4', 'C5'],
      ['C3', 'F3', 'G3', 'Bb3']
    ],
    bass: expandBars([
      'F2 . . F2 . A2 . . C3 . . A2 . G2 . .',
      'Eb2 . . Eb2 . G2 . . Bb2 . . G2 . F2 . .',
      'Bb2 . . Bb2 . D3 . . F3 . . D3 . C3 . .',
      'C2 . . C2 . G2 . Bb2 . C3 . . G2 . E2 .'
    ]),
    melody: expandBars([
      '. . A4 C5 . F5 . E5 . D5 . C5 . . . .',
      '. . G4 Bb4 . Eb5 . D5 . C5 . Bb4 . . . .',
      'D5 . F5 . D5 . Bb4 . D5 . F5 . G5 . F5 .',
      'E5 . G5 . Bb5 . A5 G5 . F5 . E5 . C5 . .'
    ]),
    melodyWave: 'sine',
    bassWave: 'sawtooth',
    bassFilterHz: 580,
    chordFilterHz: 1500,
    chordWave: 'sine',
    detuneLeadCents: 4,
    percStyle: 'roadtrip'
  },
  wilderness_breeze: {
    id: 'wilderness_breeze',
    bpm: 82,
    baseGain: 0.24,
    loop: true,
    totalSteps: 64,
    swingSec: 0,
    chords: [
      ['D3', 'F#3', 'A3', 'E4'],
      ['B2', 'D3', 'F#3', 'A3'],
      ['G3', 'B3', 'D4', 'F#4'],
      ['A2', 'D3', 'E3', 'F#3']
    ],
    bass: expandBars([
      'D2 . . . . . . . . . . . . . . .',
      'B1 . . . . . . . . . . . . . . .',
      'G2 . . . . . . . . . . . . . . .',
      'A1 . . . . . . . . . . . . . . .'
    ]),
    melody: expandBars([
      'A4 . . . F#4 . . . A4 . B4 . D5 . . .',
      'B4 . . . F#4 . . . E4 . D4 . B3 . . .',
      'G4 . . . B4 . . . D5 . . . B4 . A4 .',
      'E4 . . . A4 . . . F#4 . . . E4 . . .'
    ]),
    melodyWave: 'sine',
    bassWave: 'sine',
    bassFilterHz: 380,
    chordFilterHz: 1300,
    chordWave: 'triangle',
    ambientMist: true,
    percStyle: 'wilderness'
  },
  boss_synth: {
    id: 'boss_synth',
    bpm: 144,
    baseGain: 0.28,
    loop: true,
    totalSteps: 64,
    swingSec: 0,
    chords: [
      ['D3', 'F3', 'A3'],
      ['Bb2', 'D3', 'F3'],
      ['G2', 'Bb2', 'D3'],
      ['A2', 'C#3', 'E3', 'G3']
    ],
    bass: expandBars([
      'D2 D3 D2 D3 D2 D3 D2 D3 D2 D3 D2 D3 D2 D3 D2 D3',
      'Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2',
      'G1 G2 G1 G2 G1 G2 G1 G2 G1 G2 G1 G2 G1 G2 G1 G2',
      'A1 A2 A1 A2 A1 A2 A1 A2 A1 A2 A1 A2 C#3 A2 G2 E2'
    ]),
    melody: expandBars([
      'D5 . F5 . A5 . G5 F5 E5 . D5 . A4 . . .',
      'Bb4 . D5 . F5 . E5 D5 C5 . D5 . F5 . . .',
      'G4 . Bb4 . D5 . F5 E5 D5 . C5 . Bb4 . A4 .',
      'A4 . C#5 . E5 . G5 F5 E5 . C#5 . A5 . G5 E5'
    ]),
    melodyWave: 'square',
    bassWave: 'sawtooth',
    bassFilterHz: 480,
    chordFilterHz: 1400,
    chordWave: 'sawtooth',
    detuneLeadCents: 7,
    percStyle: 'boss'
  }
};

export interface MusicController {
  play(trackId: string): boolean;
  stop(opts?: { immediate?: boolean }): void;
  setContext(ctx: AudioContextLike | null, musicBus: GainNodeLike | null): void;
  setMutedOrSilent(silent: boolean): void;
  getCurrentTrack(): MusicTrackId | null;
  getActiveTimerCount(): number;
  dispose(): void;
}

const LOOKAHEAD_SEC = 0.1;
const SCHEDULER_TICK_MS = 25;
const CROSSFADE_SEC = 0.08;
const STUCK_TAB_GUARD_SEC = 0.35;

export function createMusicController(options?: {
  timerApi?: TimerApi;
  onStingerEnd?: (trackId: MusicTrackId) => void;
}): MusicController {
  const timerApi = options?.timerApi ?? DEFAULT_TIMER_API;
  let ctx: AudioContextLike | null = null;
  let musicBus: GainNodeLike | null = null;
  let currentTrack: MusicTrackId | null = null;
  let activeLoopTrack: Exclude<MusicTrackId, 'victory_fanfare'> | null = null;
  let activeTrackGain: GainNodeLike | null = null;
  let schedulerId: IntervalHandle | null = null;
  let stepIndex = 0;
  let nextStepTime = 0;
  let silent = false;
  let disposed = false;

  const trackedTimeouts = new Set<TimerHandle>();
  const nodeTargetGain = new WeakMap<GainNodeLike, number>();
  let stingerGen = 0;
  let stingerTimer: TimerHandle | null = null;
  let activeFade: { handle: TimerHandle; node: GainNodeLike } | null = null;

  function scheduleTrackedTimeout(cb: () => void, ms: number): TimerHandle {
    const handle = timerApi.setTimeout(() => {
      trackedTimeouts.delete(handle);
      if (!disposed) {
        cb();
      }
    }, Math.max(0, Math.round(ms)));
    trackedTimeouts.add(handle);
    return handle;
  }

  function cancelStingerTimer(): void {
    stingerGen += 1;
    if (stingerTimer !== null) {
      timerApi.clearTimeout(stingerTimer);
      trackedTimeouts.delete(stingerTimer);
      stingerTimer = null;
    }
  }

  function clearScheduler(): void {
    if (schedulerId !== null) {
      timerApi.clearInterval(schedulerId);
      schedulerId = null;
    }
  }

  function clearAllTimers(): void {
    clearScheduler();
    cancelStingerTimer();
    if (activeFade) {
      safeDisconnect(activeFade.node);
      activeFade = null;
    }
    for (const handle of trackedTimeouts) {
      timerApi.clearTimeout(handle);
    }
    trackedTimeouts.clear();
  }

  function fadeOutAndDisconnect(node: GainNodeLike | null, immediate: boolean): void {
    if (!node) return;
    if (activeFade) {
      timerApi.clearTimeout(activeFade.handle);
      trackedTimeouts.delete(activeFade.handle);
      safeDisconnect(activeFade.node);
      activeFade = null;
    }
    if (immediate || !ctx) {
      safeDisconnect(node);
      return;
    }
    const now = safeTime(ctx);
    const param = node.gain;
    const fallbackGain = Math.max(
      MIN_GAIN,
      nodeTargetGain.get(node) ?? (Number.isFinite(param.value) ? param.value : MIN_GAIN)
    );
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        try {
          param.cancelAndHoldAtTime(now);
        } catch {
          param.cancelScheduledValues?.(now);
          param.setValueAtTime(fallbackGain, now);
        }
      } else {
        param.cancelScheduledValues?.(now);
        param.setValueAtTime(fallbackGain, now);
      }
      param.linearRampToValueAtTime(MIN_GAIN, now + CROSSFADE_SEC);
    } catch {
      // safe mock fallback
    }
    const handle = scheduleTrackedTimeout(() => {
      if (activeFade?.node === node) {
        activeFade = null;
      }
      safeDisconnect(node);
    }, 105);
    activeFade = { handle, node };
  }

  function scheduleStep(pattern: TrackPattern, step: number, time: number, dest: GainNodeLike): void {
    if (!ctx || silent) return;
    const stepSec = 60 / pattern.bpm / 4;
    const barIndex = Math.floor(step / 16) % pattern.chords.length;
    const beatStep = step % 16;
    const t = time + (beatStep % 2 === 1 ? pattern.swingSec : 0);

    // Chords
    const chord = pattern.chords[barIndex];
    if (chord) {
      if (pattern.percStyle === 'upbeat' && (beatStep === 2 || beatStep === 6 || beatStep === 10 || beatStep === 14)) {
        for (const note of chord) {
          playTone(ctx, dest, {
            type: pattern.chordWave,
            freq: noteToFreq(note),
            filter: { type: 'lowpass', freq: pattern.chordFilterHz, q: 0.7 },
            startTime: t,
            duration: stepSec * 1.4,
            gain: 0.085,
            adsr: { attack: 0.01, decay: 0.08, sustain: 0.25, release: 0.04 }
          });
        }
      } else if (pattern.percStyle === 'wilderness' && beatStep % 4 === 0) {
        const arpNote = chord[(beatStep / 4) % chord.length];
        if (arpNote) {
          playTone(ctx, dest, {
            type: 'sine',
            freq: noteToFreq(arpNote),
            startTime: t,
            duration: stepSec * 3.5,
            gain: 0.11,
            adsr: { attack: 0.015, decay: 0.25, sustain: 0.15, release: 0.18 }
          });
        }
      } else if (beatStep === 0 || (pattern.percStyle === 'boss' && beatStep === 8)) {
        for (const note of chord) {
          playTone(ctx, dest, {
            type: pattern.chordWave,
            freq: noteToFreq(note),
            detunePairCents: pattern.percStyle === 'boss' ? 7 : pattern.percStyle === 'roadtrip' ? 4 : undefined,
            filter: {
              type: 'lowpass',
              freq: pattern.chordFilterHz,
              freqEnd: pattern.percStyle === 'boss' ? 600 : undefined,
              q: 0.8
            },
            startTime: t,
            duration: pattern.percStyle === 'boss' ? stepSec * 6 : stepSec * 14,
            gain: pattern.percStyle === 'boss' ? 0.075 : 0.065,
            adsr: { attack: 0.04, decay: 0.25, sustain: 0.45, release: 0.18 }
          });
        }
      }
    }

    // Bass
    const bassNote = pattern.bass[step % pattern.bass.length];
    if (bassNote && bassNote !== '.') {
      playTone(ctx, dest, {
        type: pattern.bassWave,
        freq: noteToFreq(bassNote),
        filter: { type: 'lowpass', freq: pattern.bassFilterHz, q: 0.9 },
        startTime: t,
        duration: pattern.percStyle === 'boss' ? stepSec * 0.82 : stepSec * 2.1,
        gain: pattern.percStyle === 'boss' ? 0.2 : 0.17,
        adsr: { attack: 0.008, decay: 0.08, sustain: 0.35, release: 0.06 }
      });
    }

    // Melody
    const melNote = pattern.melody[step % pattern.melody.length];
    if (melNote && melNote !== '.') {
      playTone(ctx, dest, {
        type: pattern.melodyWave,
        freq: noteToFreq(melNote),
        detunePairCents: pattern.detuneLeadCents,
        filter: pattern.percStyle === 'boss' ? { type: 'lowpass', freq: 2400, q: 1 } : undefined,
        startTime: t,
        duration: pattern.percStyle === 'wilderness' ? stepSec * 3.1 : stepSec * 1.65,
        gain: pattern.percStyle === 'boss' ? 0.16 : 0.19,
        adsr: {
          attack: pattern.percStyle === 'wilderness' ? 0.045 : 0.008,
          decay: 0.14,
          sustain: 0.32,
          release: 0.08
        }
      });
      if (pattern.percStyle === 'cozy') {
        playTone(ctx, dest, {
          type: 'sine',
          freq: noteToFreq(melNote) * 2,
          startTime: t,
          duration: stepSec * 0.7,
          gain: 0.045,
          adsr: { attack: 0.004, decay: 0.07, sustain: 0.05, release: 0.03 }
        });
      }
    }

    // Ambient waterfall mist bed for wilderness
    if (pattern.ambientMist && step === 0) {
      playNoiseBurst(ctx, dest, {
        kind: 'pink',
        filter: { type: 'bandpass', freq: 650, q: 0.7 },
        startTime: t,
        duration: stepSec * 64,
        gain: 0.025,
        loop: true,
        adsr: { attack: 0.4, decay: 0.8, sustain: 0.7, release: 0.6 }
      });
    }

    // Percussion
    if (pattern.percStyle === 'cozy') {
      if (beatStep === 2 || beatStep === 6 || beatStep === 10 || beatStep === 14) {
        playNoiseBurst(ctx, dest, {
          kind: 'pink',
          filter: { type: 'highpass', freq: 5000, q: 0.7 },
          startTime: t,
          duration: 0.03,
          gain: 0.04
        });
      }
      if (beatStep === 4 || beatStep === 12) {
        playTone(ctx, dest, {
          type: 'triangle',
          freq: 420,
          freqEnd: 240,
          startTime: t,
          duration: 0.032,
          gain: 0.055
        });
      }
    } else if (pattern.percStyle === 'upbeat') {
      if (beatStep % 4 === 0) {
        playTone(ctx, dest, {
          type: 'sine',
          freq: 135,
          freqEnd: 48,
          startTime: t,
          duration: 0.09,
          gain: 0.22
        });
      }
      if (beatStep === 4 || beatStep === 12) {
        playNoiseBurst(ctx, dest, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1900, q: 1.1 },
          startTime: t,
          duration: 0.06,
          gain: 0.1
        });
      }
      if (beatStep % 2 === 0) {
        playNoiseBurst(ctx, dest, {
          kind: 'white',
          filter: { type: 'highpass', freq: 7500, q: 0.7 },
          startTime: t,
          duration: 0.025,
          gain: 0.045
        });
      }
    } else if (pattern.percStyle === 'roadtrip') {
      if (beatStep === 0 || beatStep === 6 || beatStep === 8 || beatStep === 14) {
        playTone(ctx, dest, {
          type: 'sine',
          freq: 128,
          freqEnd: 50,
          startTime: t,
          duration: 0.095,
          gain: 0.2
        });
      }
      if (beatStep === 4 || beatStep === 12) {
        playNoiseBurst(ctx, dest, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1700, q: 1.2 },
          startTime: t,
          duration: 0.065,
          gain: 0.11
        });
      }
      playNoiseBurst(ctx, dest, {
        kind: 'pink',
        filter: { type: 'highpass', freq: 5200, q: 0.8 },
        startTime: t,
        duration: 0.028,
        gain: beatStep % 2 === 0 ? 0.055 : 0.028
      });
    } else if (pattern.percStyle === 'wilderness') {
      if (beatStep === 0 || beatStep === 10) {
        playTone(ctx, dest, {
          type: 'triangle',
          freq: 110,
          freqEnd: 68,
          startTime: t,
          duration: 0.11,
          gain: 0.06
        });
      }
    } else if (pattern.percStyle === 'boss') {
      if (beatStep === 0 || beatStep === 3 || beatStep === 6 || beatStep === 8 || beatStep === 11 || beatStep === 14) {
        playTone(ctx, dest, {
          type: 'sine',
          freq: 150,
          freqEnd: 46,
          startTime: t,
          duration: 0.1,
          gain: 0.24
        });
      }
      if (beatStep === 4 || beatStep === 12 || (barIndex === 3 && beatStep >= 12)) {
        playNoiseBurst(ctx, dest, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1600, q: 1.0 },
          startTime: t,
          duration: 0.07,
          gain: 0.12
        });
        playTone(ctx, dest, {
          type: 'triangle',
          freq: 190,
          freqEnd: 100,
          startTime: t,
          duration: 0.06,
          gain: 0.12
        });
      }
      if (beatStep % 2 === 0) {
        playNoiseBurst(ctx, dest, {
          kind: 'white',
          filter: { type: 'highpass', freq: 7000, q: 0.7 },
          startTime: t,
          duration: 0.03,
          gain: 0.05
        });
      }
    }
  }

  function startLoopTrack(trackId: Exclude<MusicTrackId, 'victory_fanfare'>): void {
    clearScheduler();
    if (!ctx || !musicBus || disposed) return;

    const pattern = TRACK_PATTERNS[trackId];
    const now = safeTime(ctx);
    const trackGain = ctx.createGain();
    const targetGain = clampPositiveGain(pattern.baseGain, 0.25);
    nodeTargetGain.set(trackGain, targetGain);
    trackGain.gain.setValueAtTime(MIN_GAIN, now);
    trackGain.gain.linearRampToValueAtTime(targetGain, now + CROSSFADE_SEC);
    trackGain.connect(musicBus);

    activeTrackGain = trackGain;
    activeLoopTrack = trackId;
    stepIndex = 0;
    nextStepTime = now + 0.02;

    const stepSec = 60 / pattern.bpm / 4;
    const tick = (): void => {
      if (!ctx || disposed || activeLoopTrack !== trackId || activeTrackGain !== trackGain) return;
      const curNow = safeTime(ctx);
      if (curNow - nextStepTime > STUCK_TAB_GUARD_SEC) {
        nextStepTime = curNow + 0.02;
      }
      let guard = 0;
      while (nextStepTime < curNow + LOOKAHEAD_SEC && guard < 8) {
        scheduleStep(pattern, stepIndex, nextStepTime, trackGain);
        stepIndex = (stepIndex + 1) % pattern.totalSteps;
        nextStepTime += stepSec;
        guard += 1;
      }
    };

    tick();
    schedulerId = timerApi.setInterval(tick, SCHEDULER_TICK_MS);
  }

  function playVictoryFanfare(): void {
    clearScheduler();
    cancelStingerTimer();
    activeLoopTrack = null;
    if (!ctx || !musicBus || disposed) return;

    const now = safeTime(ctx);
    const stingerGain = ctx.createGain();
    nodeTargetGain.set(stingerGain, 0.32);
    stingerGain.gain.setValueAtTime(0.32, now);
    stingerGain.connect(musicBus);
    activeTrackGain = stingerGain;

    if (!silent) {
      const phrase: ReadonlyArray<{ note: string; offset: number; dur: number; gain: number }> = [
        { note: 'G4', offset: 0.0, dur: 0.09, gain: 0.18 },
        { note: 'G4', offset: 0.11, dur: 0.09, gain: 0.18 },
        { note: 'G4', offset: 0.22, dur: 0.09, gain: 0.2 },
        { note: 'C5', offset: 0.34, dur: 0.36, gain: 0.24 },
        { note: 'G4', offset: 0.72, dur: 0.14, gain: 0.18 },
        { note: 'A4', offset: 0.88, dur: 0.14, gain: 0.2 },
        { note: 'B4', offset: 1.04, dur: 0.14, gain: 0.22 }
      ];
      for (const n of phrase) {
        playTone(ctx, stingerGain, {
          type: 'sawtooth',
          freq: noteToFreq(n.note),
          detunePairCents: 6,
          filter: { type: 'lowpass', freq: 2600, q: 0.9 },
          startTime: now + n.offset,
          duration: n.dur,
          gain: n.gain,
          adsr: { attack: 0.008, decay: 0.06, sustain: 0.65, release: 0.05 }
        });
        playTone(ctx, stingerGain, {
          type: 'sine',
          freq: noteToFreq(n.note) * 2,
          startTime: now + n.offset,
          duration: n.dur * 0.9,
          gain: n.gain * 0.25
        });
      }

      const finalChord = ['C5', 'E5', 'G5', 'C6'];
      for (const note of finalChord) {
        playTone(ctx, stingerGain, {
          type: 'sawtooth',
          freq: noteToFreq(note),
          detunePairCents: 6,
          filter: { type: 'lowpass', freq: 2600, q: 0.8 },
          startTime: now + 1.2,
          duration: 0.65,
          gain: 0.12,
          adsr: { attack: 0.015, decay: 0.2, sustain: 0.7, release: 0.55 }
        });
      }

      playNoiseBurst(ctx, stingerGain, {
        kind: 'pink',
        filter: { type: 'highpass', freq: 4500, q: 0.7 },
        startTime: now + 1.2,
        duration: 0.85,
        gain: 0.08,
        adsr: { attack: 0.01, decay: 0.4, sustain: 0.15, release: 0.4 }
      });
    }

    const myGen = stingerGen;
    stingerTimer = scheduleTrackedTimeout(() => {
      stingerTimer = null;
      if (myGen !== stingerGen) return;
      if (activeTrackGain === stingerGain) {
        safeDisconnect(stingerGain);
        activeTrackGain = null;
      }
      if (currentTrack === 'victory_fanfare') {
        currentTrack = null;
        options?.onStingerEnd?.('victory_fanfare');
      }
    }, 2450);
  }

  return {
    play(trackId: string): boolean {
      if (disposed) return false;
      const resolved = resolveMusicTrackId(trackId);
      if (!resolved) return false;

      if (resolved !== 'victory_fanfare' && currentTrack === resolved && activeLoopTrack === resolved && schedulerId !== null) {
        return true;
      }

      cancelStingerTimer();
      const prevGain = activeTrackGain;
      activeTrackGain = null;
      currentTrack = resolved;

      if (!ctx || !musicBus) {
        clearScheduler();
        activeLoopTrack = resolved === 'victory_fanfare' ? null : resolved;
        return true;
      }

      fadeOutAndDisconnect(prevGain, false);

      if (resolved === 'victory_fanfare') {
        playVictoryFanfare();
      } else {
        startLoopTrack(resolved);
      }
      return true;
    },

    stop(opts?: { immediate?: boolean }): void {
      const immediate = opts?.immediate === true;
      clearScheduler();
      cancelStingerTimer();
      if (immediate) {
        clearAllTimers();
      }
      const prev = activeTrackGain;
      activeTrackGain = null;
      activeLoopTrack = null;
      currentTrack = null;
      fadeOutAndDisconnect(prev, immediate);
    },

    setContext(nextCtx: AudioContextLike | null, nextBus: GainNodeLike | null): void {
      safeDisconnect(activeTrackGain);
      activeTrackGain = null;
      clearAllTimers();
      ctx = nextCtx;
      musicBus = nextBus;
      if (!ctx || !musicBus) {
        return;
      }
      if (disposed || !currentTrack) return;
      if (currentTrack === 'victory_fanfare') {
        playVictoryFanfare();
      } else {
        startLoopTrack(currentTrack);
      }
    },

    setMutedOrSilent(nextSilent: boolean): void {
      silent = nextSilent;
    },

    getCurrentTrack(): MusicTrackId | null {
      return currentTrack;
    },

    getActiveTimerCount(): number {
      return (schedulerId !== null ? 1 : 0) + trackedTimeouts.size;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      clearAllTimers();
      safeDisconnect(activeTrackGain);
      activeTrackGain = null;
      activeLoopTrack = null;
      currentTrack = null;
      ctx = null;
      musicBus = null;
    }
  };
}
