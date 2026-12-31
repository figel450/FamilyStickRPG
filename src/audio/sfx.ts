import {
  clampFinite,
  noteToFreq,
  playNoiseBurst as rawPlayNoiseBurst,
  playPitchSequence as rawPlayPitchSequence,
  playTone as rawPlayTone,
  safeTime,
  type AdsrSpec,
  type AudioContextLike,
  type AudioNodeLike,
  type NoiseBurstOptions,
  type OscWave,
  type SequenceNote,
  type ToneOptions,
  type VoiceHandle
} from './synth';

export const MAX_CONCURRENT_SFX_VOICES = 12;

export const MANDATORY_SFX_IDS = [
  'tap',
  'footstep',
  'door',
  'hammer',
  'build_stage',
  'printer_hum',
  'printer_done',
  'coin',
  'buy',
  'eat',
  'slurp',
  'mystery_bad',
  'bball_bounce',
  'swish',
  'brick',
  'dog_bark',
  'dog_toy_squeak',
  'jump',
  'math_tick',
  'math_ok',
  'math_wrong',
  'fart_brass',
  'smug_deflate',
  'siren_911_tap',
  'fire_siren',
  'hit',
  'crit',
  'super_effective',
  'level_up',
  'sleep',
  'blackout',
  'win_fanfare',
  'doom_shot'
] as const;

export const EXTRA_ENGINE_SFX_IDS = [
  'ui_deny',
  'ui_cancel',
  'companion_join',
  'quest_accept',
  'quest_ready',
  'quest_complete',
  'act_complete',
  'church_chime',
  'collectible_chime',
  'achievement_chime',
  'skill_unlock',
  'boss_alarm',
  'boss_start',
  'battle_start',
  'phase_shift',
  'shield_up',
  'shield_hit',
  'tag_switch',
  'tag_combo_hit',
  'ally_summon',
  'heal_chime',
  'buff_up',
  'battle_defeat',
  'game_over',
  'printer_fail',
  'fast_travel',
  'district_enter',
  'dog_escape',
  'enemy_hit'
] as const;

export const CANONICAL_SFX_IDS = [...MANDATORY_SFX_IDS, ...EXTRA_ENGINE_SFX_IDS] as const;
export type SfxId = (typeof CANONICAL_SFX_IDS)[number];

export const SFX_ALIASES: Readonly<Record<string, SfxId>> = {
  // Engine & combatData.ts cue aliases (covers all 45 engine cues!)
  ui_select: 'tap',
  door_open: 'door',
  cash_register: 'buy',
  eat_bite: 'eat',
  hammer_build: 'hammer',
  toy_squeak: 'dog_toy_squeak',
  hit_normal: 'hit',
  hit_crit: 'crit',
  sleep_chime: 'sleep',
  blackout_thud: 'blackout',
  victory_chime: 'win_fanfare',
  victory_fanfare: 'win_fanfare',

  // M4 minigame & ergonomic aliases (22)
  ui_tap: 'tap',
  ui_confirm: 'tap',
  step: 'footstep',
  build: 'hammer',
  treehouse_upgrade: 'build_stage',
  printer_tick: 'printer_hum',
  coin_pickup: 'coin',
  purchase: 'buy',
  mystery_roll_bad: 'mystery_bad',
  bounce: 'bball_bounce',
  bark: 'dog_bark',
  squeak: 'dog_toy_squeak',
  fart: 'fart_brass',
  deflate: 'smug_deflate',
  siren: 'fire_siren',
  siren_wail: 'fire_siren',
  tap_911: 'siren_911_tap',
  victory: 'win_fanfare',
  minigame_win: 'win_fanfare',
  sleep_action: 'sleep',
  blackout_event: 'blackout',
  doom: 'doom_shot'
};

type Priority = 'low' | 'normal' | 'high';

interface SfxMeta {
  readonly cooldownMs: number;
  readonly priority: Priority;
  readonly durationMs: number;
}

const DEFAULT_META: SfxMeta = { cooldownMs: 40, priority: 'normal', durationMs: 220 };

const SFX_META: Partial<Record<SfxId, SfxMeta>> = {
  tap: { cooldownMs: 35, priority: 'low', durationMs: 60 },
  footstep: { cooldownMs: 190, priority: 'low', durationMs: 80 },
  door: { cooldownMs: 120, priority: 'normal', durationMs: 200 },
  hammer: { cooldownMs: 95, priority: 'normal', durationMs: 150 },
  build_stage: { cooldownMs: 180, priority: 'high', durationMs: 560 },
  printer_hum: { cooldownMs: 280, priority: 'low', durationMs: 220 },
  printer_done: { cooldownMs: 140, priority: 'normal', durationMs: 460 },
  coin: { cooldownMs: 55, priority: 'normal', durationMs: 280 },
  buy: { cooldownMs: 90, priority: 'normal', durationMs: 360 },
  eat: { cooldownMs: 90, priority: 'normal', durationMs: 240 },
  slurp: { cooldownMs: 140, priority: 'normal', durationMs: 420 },
  mystery_bad: { cooldownMs: 140, priority: 'normal', durationMs: 520 },
  bball_bounce: { cooldownMs: 80, priority: 'normal', durationMs: 120 },
  swish: { cooldownMs: 90, priority: 'normal', durationMs: 260 },
  brick: { cooldownMs: 90, priority: 'normal', durationMs: 220 },
  dog_bark: { cooldownMs: 220, priority: 'normal', durationMs: 300 },
  dog_toy_squeak: { cooldownMs: 160, priority: 'normal', durationMs: 240 },
  jump: { cooldownMs: 90, priority: 'normal', durationMs: 180 },
  math_tick: { cooldownMs: 75, priority: 'low', durationMs: 50 },
  math_ok: { cooldownMs: 70, priority: 'normal', durationMs: 320 },
  math_wrong: { cooldownMs: 90, priority: 'normal', durationMs: 220 },
  fart_brass: { cooldownMs: 180, priority: 'normal', durationMs: 460 },
  smug_deflate: { cooldownMs: 140, priority: 'normal', durationMs: 480 },
  siren_911_tap: { cooldownMs: 55, priority: 'normal', durationMs: 110 },
  fire_siren: { cooldownMs: 500, priority: 'high', durationMs: 980 },
  hit: { cooldownMs: 60, priority: 'normal', durationMs: 140 },
  crit: { cooldownMs: 90, priority: 'high', durationMs: 280 },
  super_effective: { cooldownMs: 100, priority: 'high', durationMs: 300 },
  level_up: { cooldownMs: 200, priority: 'high', durationMs: 760 },
  sleep: { cooldownMs: 250, priority: 'normal', durationMs: 650 },
  blackout: { cooldownMs: 250, priority: 'high', durationMs: 550 },
  win_fanfare: { cooldownMs: 250, priority: 'high', durationMs: 950 },
  doom_shot: { cooldownMs: 85, priority: 'normal', durationMs: 320 },
  ui_deny: { cooldownMs: 110, priority: 'low', durationMs: 150 },
  ui_cancel: { cooldownMs: 55, priority: 'low', durationMs: 80 },
  companion_join: { cooldownMs: 120, priority: 'normal', durationMs: 300 },
  quest_accept: { cooldownMs: 120, priority: 'normal', durationMs: 250 },
  quest_ready: { cooldownMs: 120, priority: 'normal', durationMs: 250 },
  quest_complete: { cooldownMs: 180, priority: 'high', durationMs: 540 },
  act_complete: { cooldownMs: 250, priority: 'high', durationMs: 700 },
  church_chime: { cooldownMs: 220, priority: 'normal', durationMs: 700 },
  collectible_chime: { cooldownMs: 90, priority: 'normal', durationMs: 340 },
  achievement_chime: { cooldownMs: 180, priority: 'high', durationMs: 500 },
  skill_unlock: { cooldownMs: 140, priority: 'normal', durationMs: 340 },
  boss_alarm: { cooldownMs: 250, priority: 'high', durationMs: 380 },
  boss_start: { cooldownMs: 300, priority: 'high', durationMs: 550 },
  battle_start: { cooldownMs: 250, priority: 'high', durationMs: 320 },
  phase_shift: { cooldownMs: 220, priority: 'high', durationMs: 420 },
  shield_up: { cooldownMs: 100, priority: 'normal', durationMs: 240 },
  shield_hit: { cooldownMs: 60, priority: 'normal', durationMs: 130 },
  tag_switch: { cooldownMs: 100, priority: 'normal', durationMs: 200 },
  tag_combo_hit: { cooldownMs: 160, priority: 'high', durationMs: 420 },
  ally_summon: { cooldownMs: 180, priority: 'normal', durationMs: 340 },
  heal_chime: { cooldownMs: 120, priority: 'normal', durationMs: 420 },
  buff_up: { cooldownMs: 120, priority: 'normal', durationMs: 280 },
  battle_defeat: { cooldownMs: 250, priority: 'high', durationMs: 600 },
  game_over: { cooldownMs: 250, priority: 'high', durationMs: 800 },
  printer_fail: { cooldownMs: 150, priority: 'normal', durationMs: 260 },
  fast_travel: { cooldownMs: 140, priority: 'normal', durationMs: 320 },
  district_enter: { cooldownMs: 160, priority: 'normal', durationMs: 340 },
  dog_escape: { cooldownMs: 120, priority: 'normal', durationMs: 220 },
  enemy_hit: { cooldownMs: 60, priority: 'normal', durationMs: 140 }
};

export function resolveSfxId(sfxId: string): SfxId | null {
  if (typeof sfxId !== 'string') return null;
  const key = sfxId.trim().toLowerCase();
  if (!key) return null;
  if ((CANONICAL_SFX_IDS as readonly string[]).includes(key)) {
    return key as SfxId;
  }
  return Object.prototype.hasOwnProperty.call(SFX_ALIASES, key) ? (SFX_ALIASES[key] ?? null) : null;
}

interface ActiveVoiceEntry {
  id: SfxId;
  priority: Priority;
  endMs: number;
  handles: VoiceHandle[];
}

export interface SfxPlayer {
  play(sfxId: string, opts?: { volume?: number; pitch?: number }): boolean;
  setContext(ctx: AudioContextLike | null, sfxBus: AudioNodeLike | null): void;
  setMuted(muted: boolean): void;
  getActiveVoiceCount(): number;
  resetCooldowns(): void;
}

export function createSfxPlayer(options?: { nowMs?: () => number }): SfxPlayer {
  const nowMs = options?.nowMs ?? (() => Date.now());
  let ctx: AudioContextLike | null = null;
  let sfxBus: AudioNodeLike | null = null;
  let muted = false;
  let dtmfIndex = 0;

  const lastPlayedMs = new Map<string, number>();
  const activeVoices: ActiveVoiceEntry[] = [];

  function pruneVoices(now: number): void {
    let write = 0;
    for (let i = 0; i < activeVoices.length; i += 1) {
      const entry = activeVoices[i];
      if (entry && now < entry.endMs) {
        activeVoices[write] = entry;
        write += 1;
      }
    }
    activeVoices.length = write;
  }

  function synthesize(id: SfxId, vol: number, pitch: number, handles: VoiceHandle[]): VoiceHandle[] {
    if (!ctx || !sfxBus) return handles;
    const t0 = safeTime(ctx);
    const v = Math.max(0, Math.min(1, vol));
    const playTone = (c: AudioContextLike, d: AudioNodeLike, o: ToneOptions): VoiceHandle => {
      const h = rawPlayTone(c, d, o);
      handles.push(h);
      return h;
    };
    const playNoiseBurst = (c: AudioContextLike, d: AudioNodeLike, o: NoiseBurstOptions): VoiceHandle => {
      const h = rawPlayNoiseBurst(c, d, o);
      handles.push(h);
      return h;
    };
    const playPitchSequence = (
      c: AudioContextLike,
      d: AudioNodeLike,
      notes: readonly SequenceNote[],
      o: { startTime?: number; gain: number; wave?: OscWave; adsr?: AdsrSpec; pitchScale?: number }
    ): number => rawPlayPitchSequence(c, d, notes, { ...o, outHandles: handles });

    switch (id) {
      case 'tap':
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 760,
          freqEnd: 520,
          startTime: t0,
          duration: 0.045,
          gain: 0.18 * v,
          pitchScale: pitch,
          adsr: { attack: 0.002, decay: 0.035, sustain: 0, release: 0.008 }
        });
        break;
      case 'footstep':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'pink',
          filter: { type: 'bandpass', freq: 520, q: 1.4 },
          startTime: t0,
          duration: 0.055,
          gain: 0.12 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 125,
          freqEnd: 65,
          startTime: t0,
          duration: 0.04,
          gain: 0.1 * v,
          pitchScale: pitch
        });
        break;
      case 'door':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 2400, q: 2.0 },
          startTime: t0,
          duration: 0.025,
          gain: 0.14 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 290,
          freqEnd: 410,
          startTime: t0 + 0.015,
          duration: 0.12,
          gain: 0.14 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 120,
          freqEnd: 75,
          startTime: t0 + 0.1,
          duration: 0.06,
          gain: 0.15 * v
        });
        break;
      case 'hammer':
        playTone(ctx, sfxBus, {
          type: 'square',
          freq: 1850,
          freqEnd: 900,
          startTime: t0,
          duration: 0.025,
          gain: 0.12 * v,
          pitchScale: pitch
        });
        playNoiseBurst(ctx, sfxBus, {
          kind: 'brown',
          filter: { type: 'lowpass', freq: 420, q: 1 },
          startTime: t0,
          duration: 0.09,
          gain: 0.2 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 210,
          freqEnd: 78,
          startTime: t0,
          duration: 0.08,
          gain: 0.2 * v
        });
        break;
      case 'build_stage':
        playTone(ctx, sfxBus, { type: 'triangle', freq: 220, freqEnd: 90, startTime: t0, duration: 0.06, gain: 0.18 * v });
        playTone(ctx, sfxBus, { type: 'triangle', freq: 240, freqEnd: 95, startTime: t0 + 0.09, duration: 0.06, gain: 0.2 * v });
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0.16, durSec: 0.11 },
            { note: 'E5', offsetSec: 0.23, durSec: 0.11 },
            { note: 'G5', offsetSec: 0.3, durSec: 0.13 },
            { note: 'C6', offsetSec: 0.37, durSec: 0.22 }
          ],
          { startTime: t0, gain: 0.19 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'printer_hum':
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 185,
          freqEnd: 210,
          filter: { type: 'bandpass', freq: 780, q: 2.5 },
          startTime: t0,
          duration: 0.18,
          gain: 0.1 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 620,
          freqEnd: 840,
          startTime: t0 + 0.03,
          duration: 0.12,
          gain: 0.06 * v,
          pitchScale: pitch
        });
        break;
      case 'printer_done':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'E5', offsetSec: 0.0, durSec: 0.16, wave: 'sine' },
            { note: 'G5', offsetSec: 0.1, durSec: 0.16, wave: 'sine' },
            { note: 'C6', offsetSec: 0.2, durSec: 0.32, wave: 'triangle' }
          ],
          { startTime: t0, gain: 0.2 * v, pitchScale: pitch }
        );
        break;
      case 'printer_fail':
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 310,
          freqEnd: 140,
          filter: { type: 'bandpass', freq: 700, q: 2 },
          startTime: t0,
          duration: 0.22,
          gain: 0.18 * v,
          pitchScale: pitch
        });
        break;
      case 'coin':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'B5', offsetSec: 0.0, durSec: 0.06, wave: 'sine' },
            { note: 'E6', offsetSec: 0.065, durSec: 0.22, wave: 'triangle' }
          ],
          { startTime: t0, gain: 0.22 * v, pitchScale: pitch }
        );
        break;
      case 'buy':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'highpass', freq: 3200, q: 0.8 },
          startTime: t0,
          duration: 0.04,
          gain: 0.16 * v
        });
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'A5', offsetSec: 0.04, durSec: 0.1 },
            { note: 'E6', offsetSec: 0.11, durSec: 0.12 },
            { note: 'A6', offsetSec: 0.18, durSec: 0.22 }
          ],
          { startTime: t0, gain: 0.2 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'eat':
        for (const off of [0.0, 0.12]) {
          playNoiseBurst(ctx, sfxBus, {
            kind: 'white',
            filter: { type: 'bandpass', freq: 1350, q: 2 },
            startTime: t0 + off,
            duration: 0.05,
            gain: 0.16 * v
          });
          playTone(ctx, sfxBus, {
            type: 'triangle',
            freq: 260,
            freqEnd: 170,
            startTime: t0 + off,
            duration: 0.065,
            gain: 0.13 * v,
            pitchScale: pitch
          });
        }
        break;
      case 'slurp':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'pink',
          filter: { type: 'bandpass', freq: 650, freqEnd: 2600, q: 4.5 },
          startTime: t0,
          duration: 0.34,
          gain: 0.19 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 340,
          freqEnd: 760,
          startTime: t0 + 0.31,
          duration: 0.07,
          gain: 0.16 * v,
          pitchScale: pitch
        });
        break;
      case 'mystery_bad':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'F3', offsetSec: 0, durSec: 0.11, filter: { type: 'lowpass', freq: 1100 } },
            { note: 'E3', offsetSec: 0.11, durSec: 0.11, filter: { type: 'lowpass', freq: 1100 } },
            { note: 'Eb3', offsetSec: 0.22, durSec: 0.11, filter: { type: 'lowpass', freq: 1100 } },
            { note: 'D3', offsetSec: 0.33, durSec: 0.2, filter: { type: 'lowpass', freq: 900 } }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'sawtooth', pitchScale: pitch }
        );
        break;
      case 'bball_bounce':
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 195,
          freqEnd: 68,
          startTime: t0,
          duration: 0.09,
          gain: 0.24 * v,
          pitchScale: pitch
        });
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 950, q: 1.5 },
          startTime: t0,
          duration: 0.025,
          gain: 0.12 * v
        });
        break;
      case 'swish':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1600, freqEnd: 3800, q: 1.6 },
          startTime: t0,
          duration: 0.22,
          gain: 0.2 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 1100,
          freqEnd: 1500,
          startTime: t0 + 0.05,
          duration: 0.06,
          gain: 0.08 * v,
          pitchScale: pitch
        });
        break;
      case 'brick':
        playTone(ctx, sfxBus, {
          type: 'square',
          freq: 420,
          filter: { type: 'lowpass', freq: 1800 },
          startTime: t0,
          duration: 0.09,
          gain: 0.15 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 613,
          startTime: t0,
          duration: 0.09,
          gain: 0.14 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 150,
          freqEnd: 75,
          startTime: t0 + 0.08,
          duration: 0.09,
          gain: 0.16 * v
        });
        break;
      case 'dog_bark':
        for (const off of [0.0, 0.15]) {
          playTone(ctx, sfxBus, {
            type: 'sawtooth',
            freq: 430,
            freqEnd: 260,
            filter: { type: 'bandpass', freq: 820, q: 2.2 },
            startTime: t0 + off,
            duration: 0.095,
            gain: 0.2 * v,
            pitchScale: pitch
          });
          playNoiseBurst(ctx, sfxBus, {
            kind: 'pink',
            filter: { type: 'bandpass', freq: 900, q: 1.5 },
            startTime: t0 + off,
            duration: 0.08,
            gain: 0.12 * v
          });
        }
        break;
      case 'dog_escape':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { freq: 420, offsetSec: 0, durSec: 0.045 },
            { freq: 680, offsetSec: 0.05, durSec: 0.045 },
            { freq: 1100, offsetSec: 0.1, durSec: 0.06 }
          ],
          { startTime: t0, gain: 0.16 * v, wave: 'sine', pitchScale: pitch }
        );
        break;
      case 'dog_toy_squeak':
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 1350,
          freqEnd: 2350,
          startTime: t0,
          duration: 0.11,
          gain: 0.18 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 1500,
          freqEnd: 2100,
          startTime: t0 + 0.11,
          duration: 0.08,
          gain: 0.14 * v,
          pitchScale: pitch
        });
        break;
      case 'jump':
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 210,
          freqEnd: 560,
          startTime: t0,
          duration: 0.13,
          gain: 0.19 * v,
          pitchScale: pitch
        });
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'highpass', freq: 2400 },
          startTime: t0,
          duration: 0.04,
          gain: 0.05 * v
        });
        break;
      case 'math_tick':
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 1200,
          freqEnd: 800,
          startTime: t0,
          duration: 0.022,
          gain: 0.13 * v,
          pitchScale: pitch
        });
        break;
      case 'math_ok':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'G5', offsetSec: 0, durSec: 0.1 },
            { note: 'B5', offsetSec: 0.07, durSec: 0.1 },
            { note: 'D6', offsetSec: 0.14, durSec: 0.22 }
          ],
          { startTime: t0, gain: 0.19 * v, wave: 'sine', pitchScale: pitch }
        );
        break;
      case 'math_wrong':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'F3', offsetSec: 0, durSec: 0.09, filter: { type: 'lowpass', freq: 780 } },
            { note: 'C#3', offsetSec: 0.09, durSec: 0.13, filter: { type: 'lowpass', freq: 780 } }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'square', pitchScale: pitch }
        );
        break;
      case 'fart_brass':
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 112,
          freqEnd: 78,
          detunePairCents: 90,
          filter: { type: 'lowpass', freq: 650, freqEnd: 380, q: 4 },
          startTime: t0,
          duration: 0.36,
          gain: 0.22 * v,
          pitchScale: pitch
        });
        playNoiseBurst(ctx, sfxBus, {
          kind: 'brown',
          filter: { type: 'lowpass', freq: 420, q: 2 },
          startTime: t0 + 0.02,
          duration: 0.32,
          gain: 0.18 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 220,
          freqEnd: 360,
          startTime: t0 + 0.34,
          duration: 0.06,
          gain: 0.09 * v,
          pitchScale: pitch
        });
        break;
      case 'smug_deflate':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 2800, freqEnd: 750, q: 3.5 },
          startTime: t0,
          duration: 0.42,
          gain: 0.19 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: 980,
          freqEnd: 210,
          startTime: t0,
          duration: 0.4,
          gain: 0.11 * v,
          pitchScale: pitch
        });
        break;
      case 'siren_911_tap': {
        const pair: readonly [number, number] = dtmfIndex % 3 === 0 ? [852, 1477] : [697, 1209];
        dtmfIndex += 1;
        playTone(ctx, sfxBus, { type: 'sine', freq: pair[0], startTime: t0, duration: 0.08, gain: 0.14 * v, pitchScale: pitch });
        playTone(ctx, sfxBus, { type: 'sine', freq: pair[1], startTime: t0, duration: 0.08, gain: 0.14 * v, pitchScale: pitch });
        break;
      }
      case 'fire_siren':
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 580,
          freqEnd: 1180,
          detunePairCents: 6,
          filter: { type: 'lowpass', freq: 2000 },
          startTime: t0,
          duration: 0.45,
          gain: 0.18 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 1180,
          freqEnd: 560,
          filter: { type: 'lowpass', freq: 1800 },
          startTime: t0 + 0.45,
          duration: 0.48,
          gain: 0.14 * v,
          pitchScale: pitch
        });
        break;
      case 'hit':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1600, q: 1.2 },
          startTime: t0,
          duration: 0.045,
          gain: 0.18 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 220,
          freqEnd: 68,
          startTime: t0,
          duration: 0.095,
          gain: 0.24 * v,
          pitchScale: pitch
        });
        break;
      case 'enemy_hit':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1100, q: 1.2 },
          startTime: t0,
          duration: 0.06,
          gain: 0.2 * v
        });
        playTone(ctx, sfxBus, {
          type: 'triangle',
          freq: 165,
          freqEnd: 52,
          startTime: t0,
          duration: 0.095,
          gain: 0.24 * v,
          pitchScale: pitch
        });
        break;
      case 'crit':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1800, q: 1.0 },
          startTime: t0,
          duration: 0.08,
          gain: 0.24 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 190,
          freqEnd: 52,
          detunePairCents: 10,
          startTime: t0,
          duration: 0.16,
          gain: 0.22 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: noteToFreq('C6'),
          freqEnd: noteToFreq('G6'),
          startTime: t0 + 0.04,
          duration: 0.2,
          gain: 0.16 * v,
          pitchScale: pitch
        });
        break;
      case 'super_effective':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'E5', offsetSec: 0, durSec: 0.06, filter: { type: 'lowpass', freq: 2400 } },
            { note: 'G#5', offsetSec: 0.04, durSec: 0.06, filter: { type: 'lowpass', freq: 2400 } },
            { note: 'B5', offsetSec: 0.08, durSec: 0.06, filter: { type: 'lowpass', freq: 2400 } },
            { note: 'E6', offsetSec: 0.12, durSec: 0.18, filter: { type: 'lowpass', freq: 2600 } }
          ],
          { startTime: t0, gain: 0.19 * v, wave: 'square', pitchScale: pitch }
        );
        break;
      case 'level_up':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0.0, durSec: 0.1 },
            { note: 'E5', offsetSec: 0.08, durSec: 0.1 },
            { note: 'G5', offsetSec: 0.16, durSec: 0.1 },
            { note: 'C6', offsetSec: 0.24, durSec: 0.14 },
            { note: 'G5', offsetSec: 0.36, durSec: 0.1 },
            { note: 'C6', offsetSec: 0.44, durSec: 0.42 }
          ],
          { startTime: t0, gain: 0.22 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'sleep':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'G5', offsetSec: 0, durSec: 0.18 },
            { note: 'E5', offsetSec: 0.14, durSec: 0.18 },
            { note: 'C5', offsetSec: 0.28, durSec: 0.22 },
            { note: 'G4', offsetSec: 0.42, durSec: 0.4 }
          ],
          { startTime: t0, gain: 0.16 * v, wave: 'sine', adsr: { attack: 0.03, decay: 0.1, sustain: 0.3, release: 0.2 }, pitchScale: pitch }
        );
        break;
      case 'blackout':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'brown',
          filter: { type: 'lowpass', freq: 260 },
          startTime: t0,
          duration: 0.28,
          gain: 0.26 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 320,
          freqEnd: 55,
          filter: { type: 'lowpass', freq: 620 },
          startTime: t0,
          duration: 0.48,
          gain: 0.18 * v,
          pitchScale: pitch
        });
        break;
      case 'win_fanfare':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0.0, durSec: 0.08, detunePairCents: 6 },
            { note: 'C5', offsetSec: 0.09, durSec: 0.08, detunePairCents: 6 },
            { note: 'C5', offsetSec: 0.18, durSec: 0.08, detunePairCents: 6 },
            { note: 'E5', offsetSec: 0.28, durSec: 0.14 },
            { note: 'G5', offsetSec: 0.43, durSec: 0.14 },
            { note: 'C6', offsetSec: 0.58, durSec: 0.42, detunePairCents: 5 }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'triangle', pitchScale: pitch }
        );
        playNoiseBurst(ctx, sfxBus, {
          kind: 'pink',
          filter: { type: 'highpass', freq: 4500 },
          startTime: t0 + 0.58,
          duration: 0.32,
          gain: 0.06 * v
        });
        break;
      case 'doom_shot':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 1400, freqEnd: 280, q: 0.9 },
          startTime: t0,
          duration: 0.18,
          gain: 0.26 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 180,
          freqEnd: 42,
          startTime: t0,
          duration: 0.14,
          gain: 0.22 * v,
          pitchScale: pitch
        });
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 2600, q: 2 },
          startTime: t0 + 0.19,
          duration: 0.03,
          gain: 0.12 * v
        });
        playNoiseBurst(ctx, sfxBus, {
          kind: 'white',
          filter: { type: 'bandpass', freq: 2200, q: 2 },
          startTime: t0 + 0.25,
          duration: 0.03,
          gain: 0.12 * v
        });
        break;
      case 'ui_deny':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { freq: 260, offsetSec: 0, durSec: 0.055 },
            { freq: 210, offsetSec: 0.065, durSec: 0.06 }
          ],
          { startTime: t0, gain: 0.15 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'ui_cancel':
        playTone(ctx, sfxBus, { type: 'sine', freq: 520, freqEnd: 340, startTime: t0, duration: 0.06, gain: 0.14 * v, pitchScale: pitch });
        break;
      case 'companion_join':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'D5', offsetSec: 0, durSec: 0.09 },
            { note: 'F#5', offsetSec: 0.075, durSec: 0.09 },
            { note: 'A5', offsetSec: 0.15, durSec: 0.16 }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'sine', pitchScale: pitch }
        );
        break;
      case 'quest_accept':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'F5', offsetSec: 0, durSec: 0.09 },
            { note: 'C6', offsetSec: 0.08, durSec: 0.16 }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'quest_ready':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'A5', offsetSec: 0, durSec: 0.07 },
            { note: 'A5', offsetSec: 0.09, durSec: 0.12 }
          ],
          { startTime: t0, gain: 0.17 * v, wave: 'sine', pitchScale: pitch }
        );
        break;
      case 'quest_complete':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0, durSec: 0.09 },
            { note: 'E5', offsetSec: 0.07, durSec: 0.09 },
            { note: 'G5', offsetSec: 0.14, durSec: 0.11 },
            { note: 'C6', offsetSec: 0.22, durSec: 0.28 }
          ],
          { startTime: t0, gain: 0.2 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'act_complete':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'G4', offsetSec: 0, durSec: 0.1 },
            { note: 'C5', offsetSec: 0.09, durSec: 0.1 },
            { note: 'E5', offsetSec: 0.18, durSec: 0.1 },
            { note: 'G5', offsetSec: 0.27, durSec: 0.12 },
            { note: 'C6', offsetSec: 0.36, durSec: 0.35, detunePairCents: 5 }
          ],
          { startTime: t0, gain: 0.21 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'church_chime':
        for (const note of ['C5', 'E5', 'G5']) {
          playTone(ctx, sfxBus, {
            type: 'sine',
            freq: noteToFreq(note),
            startTime: t0,
            duration: 0.65,
            gain: 0.11 * v,
            pitchScale: pitch,
            adsr: { attack: 0.015, decay: 0.2, sustain: 0.2, release: 0.3 }
          });
        }
        break;
      case 'collectible_chime':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'E6', offsetSec: 0, durSec: 0.09 },
            { note: 'G#6', offsetSec: 0.07, durSec: 0.09 },
            { note: 'B6', offsetSec: 0.14, durSec: 0.2 }
          ],
          { startTime: t0, gain: 0.17 * v, wave: 'sine', pitchScale: pitch }
        );
        break;
      case 'achievement_chime':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'G5', offsetSec: 0, durSec: 0.09 },
            { note: 'B5', offsetSec: 0.08, durSec: 0.09 },
            { note: 'D6', offsetSec: 0.16, durSec: 0.1 },
            { note: 'G6', offsetSec: 0.24, durSec: 0.26 }
          ],
          { startTime: t0, gain: 0.19 * v, wave: 'sine', pitchScale: pitch }
        );
        playNoiseBurst(ctx, sfxBus, { kind: 'pink', filter: { type: 'highpass', freq: 5200 }, startTime: t0 + 0.22, duration: 0.22, gain: 0.05 * v });
        break;
      case 'skill_unlock':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'A4', offsetSec: 0, durSec: 0.08 },
            { note: 'C#5', offsetSec: 0.06, durSec: 0.08 },
            { note: 'E5', offsetSec: 0.12, durSec: 0.09 },
            { note: 'A5', offsetSec: 0.18, durSec: 0.22 }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'boss_alarm':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'A5', offsetSec: 0, durSec: 0.09, filter: { type: 'lowpass', freq: 1600 } },
            { note: 'F5', offsetSec: 0.095, durSec: 0.09, filter: { type: 'lowpass', freq: 1600 } },
            { note: 'A5', offsetSec: 0.19, durSec: 0.11, filter: { type: 'lowpass', freq: 1600 } }
          ],
          { startTime: t0, gain: 0.2 * v, wave: 'square', pitchScale: pitch }
        );
        break;
      case 'boss_start':
        for (const note of ['D2', 'A2', 'D3']) {
          playTone(ctx, sfxBus, {
            type: 'sawtooth',
            freq: noteToFreq(note),
            detunePairCents: 6,
            filter: { type: 'lowpass', freq: 320, freqEnd: 1400 },
            startTime: t0,
            duration: 0.45,
            gain: 0.12 * v,
            pitchScale: pitch
          });
        }
        playNoiseBurst(ctx, sfxBus, { kind: 'white', filter: { type: 'highpass', freq: 3000 }, startTime: t0, duration: 0.2, gain: 0.09 * v });
        break;
      case 'battle_start':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'E4', offsetSec: 0, durSec: 0.06, filter: { type: 'lowpass', freq: 2000 } },
            { note: 'G4', offsetSec: 0.055, durSec: 0.06, filter: { type: 'lowpass', freq: 2000 } },
            { note: 'B4', offsetSec: 0.11, durSec: 0.06, filter: { type: 'lowpass', freq: 2000 } },
            { note: 'E5', offsetSec: 0.165, durSec: 0.14, filter: { type: 'lowpass', freq: 2200 } }
          ],
          { startTime: t0, gain: 0.17 * v, wave: 'square', pitchScale: pitch }
        );
        break;
      case 'phase_shift':
        playTone(ctx, sfxBus, {
          type: 'sawtooth',
          freq: 280,
          freqEnd: 980,
          filter: { type: 'bandpass', freq: 900, freqEnd: 2600, q: 2 },
          startTime: t0,
          duration: 0.38,
          gain: 0.2 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, { type: 'sine', freq: 140, freqEnd: 55, startTime: t0 + 0.15, duration: 0.2, gain: 0.18 * v });
        break;
      case 'shield_up':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0, durSec: 0.1, wave: 'sine' },
            { note: 'G5', offsetSec: 0.06, durSec: 0.16, wave: 'triangle' }
          ],
          { startTime: t0, gain: 0.18 * v, pitchScale: pitch }
        );
        break;
      case 'shield_hit':
        playTone(ctx, sfxBus, {
          type: 'square',
          freq: 510,
          filter: { type: 'lowpass', freq: 1400 },
          startTime: t0,
          duration: 0.08,
          gain: 0.14 * v,
          pitchScale: pitch
        });
        playTone(ctx, sfxBus, { type: 'triangle', freq: 730, startTime: t0, duration: 0.08, gain: 0.13 * v, pitchScale: pitch });
        break;
      case 'tag_switch':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'pink',
          filter: { type: 'bandpass', freq: 900, freqEnd: 2400, q: 2 },
          startTime: t0,
          duration: 0.11,
          gain: 0.15 * v
        });
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0.02, durSec: 0.08 },
            { note: 'G5', offsetSec: 0.09, durSec: 0.1 }
          ],
          { startTime: t0, gain: 0.16 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'tag_combo_hit':
        playNoiseBurst(ctx, sfxBus, { kind: 'white', filter: { type: 'bandpass', freq: 1900, q: 1 }, startTime: t0, duration: 0.09, gain: 0.22 * v });
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0.02, durSec: 0.18 },
            { note: 'E5', offsetSec: 0.04, durSec: 0.18 },
            { note: 'G5', offsetSec: 0.06, durSec: 0.2 },
            { note: 'C6', offsetSec: 0.08, durSec: 0.26 }
          ],
          { startTime: t0, gain: 0.16 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'ally_summon':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'G4', offsetSec: 0, durSec: 0.1 },
            { note: 'C5', offsetSec: 0.05, durSec: 0.12 },
            { note: 'E5', offsetSec: 0.1, durSec: 0.14 },
            { note: 'G5', offsetSec: 0.15, durSec: 0.2 }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'heal_chime':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C5', offsetSec: 0, durSec: 0.14 },
            { note: 'D5', offsetSec: 0.04, durSec: 0.14 },
            { note: 'E5', offsetSec: 0.08, durSec: 0.15 },
            { note: 'G5', offsetSec: 0.12, durSec: 0.18 },
            { note: 'C6', offsetSec: 0.16, durSec: 0.26 }
          ],
          { startTime: t0, gain: 0.16 * v, wave: 'sine', pitchScale: pitch }
        );
        break;
      case 'buff_up':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'D5', offsetSec: 0, durSec: 0.1 },
            { note: 'A5', offsetSec: 0.07, durSec: 0.1 },
            { note: 'D6', offsetSec: 0.14, durSec: 0.18 }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'battle_defeat':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'G4', offsetSec: 0, durSec: 0.13, filter: { type: 'lowpass', freq: 900 } },
            { note: 'F#4', offsetSec: 0.14, durSec: 0.13, filter: { type: 'lowpass', freq: 900 } },
            { note: 'F4', offsetSec: 0.28, durSec: 0.13, filter: { type: 'lowpass', freq: 900 } },
            { note: 'E4', offsetSec: 0.42, durSec: 0.24, filter: { type: 'lowpass', freq: 850 } }
          ],
          { startTime: t0, gain: 0.18 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'game_over':
        playPitchSequence(
          ctx,
          sfxBus,
          [
            { note: 'C4', offsetSec: 0, durSec: 0.18 },
            { note: 'G3', offsetSec: 0.18, durSec: 0.18 },
            { note: 'E3', offsetSec: 0.36, durSec: 0.2 },
            { note: 'C3', offsetSec: 0.56, durSec: 0.35 }
          ],
          { startTime: t0, gain: 0.17 * v, wave: 'triangle', pitchScale: pitch }
        );
        break;
      case 'fast_travel':
        playNoiseBurst(ctx, sfxBus, {
          kind: 'pink',
          filter: { type: 'bandpass', freq: 500, freqEnd: 2200, q: 1.8 },
          startTime: t0,
          duration: 0.28,
          gain: 0.18 * v
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: noteToFreq('E5'),
          freqEnd: noteToFreq('B5'),
          startTime: t0 + 0.18,
          duration: 0.14,
          gain: 0.15 * v,
          pitchScale: pitch
        });
        break;
      case 'district_enter':
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: noteToFreq('E5'),
          startTime: t0,
          duration: 0.28,
          gain: 0.15 * v,
          pitchScale: pitch,
          adsr: { attack: 0.02, decay: 0.1, sustain: 0.35, release: 0.12 }
        });
        playTone(ctx, sfxBus, {
          type: 'sine',
          freq: noteToFreq('B5'),
          startTime: t0 + 0.06,
          duration: 0.26,
          gain: 0.13 * v,
          pitchScale: pitch,
          adsr: { attack: 0.02, decay: 0.1, sustain: 0.35, release: 0.12 }
        });
        break;
      default: {
        const exhaustive: never = id;
        void exhaustive;
        break;
      }
    }
    return handles;
  }

  function stopHandles(handles: readonly VoiceHandle[]): void {
    for (const h of handles) {
      try {
        h.stop();
      } catch {
        // ignore already-stopped voice
      }
    }
  }

  return {
    play(sfxId: string, opts?: { volume?: number; pitch?: number }): boolean {
      const resolved = resolveSfxId(sfxId);
      if (!resolved) return false;
      const vol =
        opts?.volume === Number.NEGATIVE_INFINITY
          ? 0
          : opts?.volume === Number.POSITIVE_INFINITY
            ? 2
            : clampFinite(opts?.volume ?? 1, 0, 2, 1);
      if (muted || vol <= 0) return false;

      const now = nowMs();
      const meta = SFX_META[resolved] ?? DEFAULT_META;
      const last = lastPlayedMs.get(resolved);
      if (typeof last === 'number' && now - last < meta.cooldownMs) {
        return false;
      }

      pruneVoices(now);

      let victimIndex = -1;
      if (activeVoices.length >= MAX_CONCURRENT_SFX_VOICES) {
        victimIndex = activeVoices.findIndex((entry) => entry.priority === 'low');
        if (victimIndex < 0 && meta.priority !== 'low') {
          victimIndex = activeVoices.findIndex((entry) => entry.priority === 'normal');
        }
        if (victimIndex < 0 && meta.priority === 'high') {
          victimIndex = 0;
        }
        if (victimIndex < 0) {
          return false;
        }
      }

      const handles: VoiceHandle[] = [];
      if (ctx && sfxBus) {
        const pitch = clampFinite(opts?.pitch ?? 1, 0.5, 2.0, 1);
        try {
          synthesize(resolved, vol, pitch, handles);
        } catch {
          stopHandles(handles);
          return false;
        }
      }

      if (victimIndex >= 0) {
        const [evicted] = activeVoices.splice(victimIndex, 1);
        if (evicted) {
          stopHandles(evicted.handles);
        }
      }
      lastPlayedMs.set(resolved, now);
      activeVoices.push({ id: resolved, priority: meta.priority, endMs: now + meta.durationMs, handles });
      return true;
    },

    setContext(nextCtx: AudioContextLike | null, nextBus: AudioNodeLike | null): void {
      if (nextCtx === null || nextBus === null || nextCtx !== ctx) {
        for (const entry of activeVoices) {
          stopHandles(entry.handles);
        }
        activeVoices.length = 0;
      }
      ctx = nextCtx;
      sfxBus = nextBus;
    },

    setMuted(nextMuted: boolean): void {
      muted = nextMuted;
    },

    getActiveVoiceCount(): number {
      pruneVoices(nowMs());
      return activeVoices.length;
    },

    resetCooldowns(): void {
      for (const entry of activeVoices) {
        stopHandles(entry.handles);
      }
      lastPlayedMs.clear();
      activeVoices.length = 0;
    }
  };
}
