export const MIN_FREQ_HZ = 20;
export const MAX_FREQ_HZ = 20_000;
export const MIN_GAIN = 0.0001;
export const MAX_GAIN = 1.0;
export const MIN_DURATION_SEC = 0.001;
export const MAX_DURATION_SEC = 30.0;

export type NoiseKind = 'white' | 'pink' | 'brown';
export type OscWave = 'sine' | 'triangle' | 'square' | 'sawtooth';
export type FilterKind = 'lowpass' | 'highpass' | 'bandpass';

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
  cancelScheduledValues?(cancelTime: number): void;
  cancelAndHoldAtTime?(cancelTime: number): void;
  setTargetAtTime?(target: number, startTime: number, timeConstant: number): void;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike | void;
  disconnect?(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscWave;
  frequency: AudioParamLike;
  detune?: AudioParamLike;
  onended?: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: FilterKind;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface AudioBufferLike {
  readonly length: number;
  readonly sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop?: boolean;
  playbackRate?: AudioParamLike;
  onended?: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface DynamicsCompressorNodeLike extends AudioNodeLike {
  threshold?: AudioParamLike;
  knee?: AudioParamLike;
  ratio?: AudioParamLike;
  attack?: AudioParamLike;
  release?: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate?: number;
  readonly state: 'suspended' | 'running' | 'closed' | string;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBufferSource?(): AudioBufferSourceNodeLike;
  createBuffer?(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBiquadFilter?(): BiquadFilterNodeLike;
  createDynamicsCompressor?(): DynamicsCompressorNodeLike;
  resume?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

export interface AdsrSpec {
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
}

export interface FilterSpec {
  type: FilterKind;
  freq: number;
  freqEnd?: number;
  q?: number;
}

export interface ToneOptions {
  type: OscWave;
  freq: number;
  freqEnd?: number;
  ramp?: 'exp' | 'lin';
  detuneCents?: number;
  detunePairCents?: number;
  filter?: FilterSpec;
  startTime?: number;
  duration: number;
  gain: number;
  adsr?: AdsrSpec;
  pitchScale?: number;
}

export interface NoiseBurstOptions {
  kind: NoiseKind;
  filter?: FilterSpec;
  startTime?: number;
  duration: number;
  gain: number;
  adsr?: AdsrSpec;
  playbackRate?: number;
  loop?: boolean;
}

export interface SequenceNote {
  note?: string;
  freq?: number;
  offsetSec: number;
  durSec: number;
  gainScale?: number;
  wave?: OscWave;
  detunePairCents?: number;
  filter?: FilterSpec;
}

export interface AudioBusGraph {
  masterGain: GainNodeLike;
  musicBus: GainNodeLike;
  sfxBus: GainNodeLike;
  compressor: DynamicsCompressorNodeLike | null;
  dispose(): void;
}

export interface VoiceHandle {
  stopAt: number;
  stop(when?: number): void;
}

const SEMITONE_MAP: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11
};

const noiseCache = new WeakMap<AudioContextLike, Map<NoiseKind, AudioBufferLike>>();

export function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function clampFreq(hz: number, fallback = 440): number {
  const safeFallback = clampFinite(fallback, MIN_FREQ_HZ, MAX_FREQ_HZ, 440);
  return clampFinite(hz, MIN_FREQ_HZ, MAX_FREQ_HZ, safeFallback);
}

export function clampGain(g: number, fallback = 0): number {
  const safeFallback = clampFinite(fallback, 0, MAX_GAIN, 0);
  return clampFinite(g, 0, MAX_GAIN, safeFallback);
}

export function clampPositiveGain(g: number, fallback = MIN_GAIN): number {
  const safeFallback = clampFinite(fallback, MIN_GAIN, MAX_GAIN, MIN_GAIN);
  return clampFinite(g, MIN_GAIN, MAX_GAIN, safeFallback);
}

export function clampDuration(sec: number, fallback = 0.1): number {
  const safeFallback = clampFinite(fallback, MIN_DURATION_SEC, MAX_DURATION_SEC, 0.1);
  return clampFinite(sec, MIN_DURATION_SEC, MAX_DURATION_SEC, safeFallback);
}

export function safeTime(ctx: AudioContextLike, t?: number): number {
  let rawNow = 0;
  try {
    rawNow = ctx.currentTime;
  } catch {
    rawNow = 0;
  }
  const now = typeof rawNow === 'number' && Number.isFinite(rawNow) ? Math.max(0, rawNow) : 0;
  if (typeof t !== 'number' || !Number.isFinite(t)) return now;
  return Math.max(now, t);
}

export function midiToFreq(midi: number): number {
  const safeMidi = clampFinite(midi, 12, 127, 69);
  return clampFreq(440 * Math.pow(2, (safeMidi - 69) / 12));
}

export function noteToFreq(note: string): number {
  if (typeof note !== 'string') return 440;
  const trimmed = note.trim();
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(trimmed);
  if (!match) return 440;
  const letter = (match[1] ?? 'A').toUpperCase();
  const accidental = match[2] ?? '';
  const octave = Number(match[3]);
  const base = SEMITONE_MAP[letter];
  if (base === undefined || !Number.isFinite(octave)) return 440;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  const midi = (octave + 1) * 12 + base + shift;
  return midiToFreq(midi);
}

export function safeDisconnect(node: AudioNodeLike | null | undefined): void {
  try {
    node?.disconnect?.();
  } catch {
    // ignore already-disconnected node
  }
}

export function clampFilterFreq(ctx: AudioContextLike, hz: number, fallback = 1000): number {
  const base = clampFreq(hz, fallback);
  const sr = ctx.sampleRate;
  if (typeof sr === 'number' && Number.isFinite(sr) && sr > 0) {
    return Math.max(MIN_FREQ_HZ, Math.min(base, sr * 0.45));
  }
  return base;
}

export function resolveDefaultAudioContext(): AudioContextLike | null {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  try {
    const holder = globalThis as Record<string, unknown>;
    const ctorCandidate = holder['AudioContext'] ?? holder['webkitAudioContext'];
    if (typeof ctorCandidate !== 'function') {
      return null;
    }
    const instance = new (ctorCandidate as new () => AudioContextLike)();
    if (!instance || typeof instance.createGain !== 'function' || typeof instance.createOscillator !== 'function') {
      return null;
    }
    return instance;
  } catch {
    return null;
  }
}

function isExplicitlySilentGain(gain: number): boolean {
  return gain === Number.NEGATIVE_INFINITY || (Number.isFinite(gain) && gain <= 0);
}

function getMaxOscHz(ctx: AudioContextLike): number {
  const sr = ctx.sampleRate;
  if (typeof sr === 'number' && Number.isFinite(sr) && sr > 0) {
    return Math.min(MAX_FREQ_HZ, Math.max(MIN_FREQ_HZ, sr * 0.48));
  }
  return MAX_FREQ_HZ;
}

function clampOscFreq(ctx: AudioContextLike, hz: number, fallback = 440): number {
  const maxHz = getMaxOscHz(ctx);
  const base = clampFreq(hz, fallback);
  return Math.max(MIN_FREQ_HZ, Math.min(maxHz, base));
}

export function createAudioBusGraph(ctx: AudioContextLike, musicVol: number, sfxVol: number, muted: boolean): AudioBusGraph {
  let masterGain: GainNodeLike | null = null;
  let musicBus: GainNodeLike | null = null;
  let sfxBus: GainNodeLike | null = null;
  let compressor: DynamicsCompressorNodeLike | null = null;

  try {
    masterGain = ctx.createGain();
    musicBus = ctx.createGain();
    sfxBus = ctx.createGain();
    const now = safeTime(ctx);

    masterGain.gain.setValueAtTime(muted ? 0 : 1, now);
    musicBus.gain.setValueAtTime(clampGain(musicVol, 0.55), now);
    sfxBus.gain.setValueAtTime(clampGain(sfxVol, 0.75), now);

    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold?.setValueAtTime(-14, now);
        compressor.knee?.setValueAtTime(12, now);
        compressor.ratio?.setValueAtTime(4, now);
        compressor.attack?.setValueAtTime(0.004, now);
        compressor.release?.setValueAtTime(0.12, now);
      } catch {
        safeDisconnect(compressor);
        compressor = null;
      }
    }

    if (compressor) {
      musicBus.connect(compressor);
      sfxBus.connect(compressor);
      compressor.connect(masterGain);
    } else {
      musicBus.connect(masterGain);
      sfxBus.connect(masterGain);
    }
    masterGain.connect(ctx.destination);

    const mg = masterGain;
    const mb = musicBus;
    const sb = sfxBus;
    const comp = compressor;
    return {
      masterGain: mg,
      musicBus: mb,
      sfxBus: sb,
      compressor: comp,
      dispose(): void {
        safeDisconnect(mb);
        safeDisconnect(sb);
        safeDisconnect(comp);
        safeDisconnect(mg);
      }
    };
  } catch (err) {
    safeDisconnect(musicBus);
    safeDisconnect(sfxBus);
    safeDisconnect(compressor);
    safeDisconnect(masterGain);
    throw err;
  }
}

export function scheduleAdsr(
  gainParam: AudioParamLike,
  startTime: number,
  duration: number,
  peakGain: number,
  adsr?: AdsrSpec
): number {
  const t0 = Math.max(0, Number.isFinite(startTime) ? startTime : 0);
  const dur = clampDuration(duration, 0.1);
  const peak = clampPositiveGain(peakGain, MIN_GAIN);

  let attack = clampFinite(adsr?.attack ?? 0.006, 0.001, 2, 0.006);
  let decay = clampFinite(adsr?.decay ?? Math.min(0.05, dur * 0.45), 0.001, 5, 0.04);
  const sustain = clampFinite(adsr?.sustain ?? 0.45, 0.0, 1.0, 0.45);
  const release = clampFinite(adsr?.release ?? Math.min(0.06, Math.max(0.015, dur * 0.35)), 0.005, 4, 0.04);

  if (attack + decay > dur) {
    const scale = dur / (attack + decay);
    attack = Math.max(0.001, attack * scale);
    decay = Math.max(0.001, decay * scale);
  }

  const sustainLevel = Math.max(MIN_GAIN, peak * sustain);
  const tAttack = t0 + attack;
  const tDecay = Math.max(tAttack + 0.0005, t0 + attack + decay);
  const tReleaseStart = Math.max(tDecay, t0 + dur);
  const tEnd = tReleaseStart + release;

  gainParam.setValueAtTime(MIN_GAIN, t0);
  gainParam.linearRampToValueAtTime(peak, tAttack);
  gainParam.linearRampToValueAtTime(sustainLevel, tDecay);
  gainParam.setValueAtTime(sustainLevel, tReleaseStart);
  gainParam.linearRampToValueAtTime(MIN_GAIN, tEnd);
  gainParam.setValueAtTime(0, tEnd + 0.002);

  return tEnd + 0.004;
}

function attachFilter(ctx: AudioContextLike, spec: FilterSpec | undefined, t0: number, dur: number): BiquadFilterNodeLike | null {
  if (!spec || typeof ctx.createBiquadFilter !== 'function') return null;
  let filter: BiquadFilterNodeLike | null = null;
  try {
    filter = ctx.createBiquadFilter();
    filter.type = spec.type;
    const fStart = clampFilterFreq(ctx, spec.freq, 1000);
    filter.frequency.setValueAtTime(fStart, t0);
    if (typeof spec.freqEnd === 'number' && Number.isFinite(spec.freqEnd)) {
      filter.frequency.exponentialRampToValueAtTime(clampFilterFreq(ctx, spec.freqEnd, fStart), t0 + dur);
    }
    filter.Q.setValueAtTime(clampFinite(spec.q ?? 1.0, 0.1, 20, 1.0), t0);
    return filter;
  } catch {
    safeDisconnect(filter);
    return null;
  }
}

export function getNoiseBuffer(ctx: AudioContextLike, kind: NoiseKind): AudioBufferLike | null {
  if (typeof ctx.createBuffer !== 'function') return null;
  let byKind = noiseCache.get(ctx);
  if (!byKind) {
    byKind = new Map<NoiseKind, AudioBufferLike>();
    noiseCache.set(ctx, byKind);
  }
  const existing = byKind.get(kind);
  if (existing) return existing;

  const sampleRate = clampFinite(ctx.sampleRate ?? 44100, 8000, 96000, 44100);
  const length = Math.max(1024, Math.floor(sampleRate * 1.0));
  let buffer: AudioBufferLike;
  try {
    buffer = ctx.createBuffer(1, length, sampleRate);
  } catch {
    return null;
  }
  if (!buffer || !Number.isFinite(buffer.length) || buffer.length <= 0) {
    return null;
  }

  let data: Float32Array;
  try {
    data = buffer.getChannelData(0);
  } catch {
    return null;
  }
  if (!data || data.length <= 0) {
    return null;
  }

  const writeLen = Math.min(length, data.length);
  let seed = kind === 'white' ? 0x1234567 : kind === 'pink' ? 0x7654321 : 0x3366991;
  const nextRand = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  if (kind === 'white') {
    for (let i = 0; i < writeLen; i += 1) {
      data[i] = nextRand();
    }
  } else if (kind === 'pink') {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < writeLen; i += 1) {
      const white = nextRand();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, sample));
    }
  } else {
    let last = 0;
    for (let i = 0; i < writeLen; i += 1) {
      const white = nextRand();
      last = (last + 0.025 * white) / 1.025;
      data[i] = Math.max(-1, Math.min(1, last * 3.2));
    }
  }

  byKind.set(kind, buffer);
  return buffer;
}

export function playTone(ctx: AudioContextLike, dest: AudioNodeLike, opts: ToneOptions): VoiceHandle {
  const t0 = safeTime(ctx, opts.startTime);
  if (isExplicitlySilentGain(opts.gain)) {
    return { stopAt: t0, stop: () => {} };
  }
  const dur = clampDuration(opts.duration, 0.12);
  const pitchScale = clampFinite(opts.pitchScale ?? 1, 0.5, 2.0, 1);
  const maxOscHz = getMaxOscHz(ctx);
  const fStart = clampOscFreq(ctx, opts.freq * pitchScale, 440);
  const fEnd =
    typeof opts.freqEnd === 'number' && Number.isFinite(opts.freqEnd)
      ? clampOscFreq(ctx, opts.freqEnd * pitchScale, fStart)
      : null;
  const fMax = fEnd !== null ? Math.max(fStart, fEnd) : fStart;
  const env = ctx.createGain();
  let filter: BiquadFilterNodeLike | null = null;
  let stopAt: number;
  try {
    stopAt = scheduleAdsr(env.gain, t0, dur, opts.gain, opts.adsr);
    filter = attachFilter(ctx, opts.filter, t0, dur);
    if (filter) {
      filter.connect(env);
    }
    env.connect(dest);
  } catch (err) {
    safeDisconnect(filter);
    safeDisconnect(env);
    throw err;
  }

  const oscs: OscillatorNodeLike[] = [];
  let remaining = 0;
  const spawnOsc = (detuneCents: number): void => {
    let ended = false;
    let started = false;
    let osc: OscillatorNodeLike | null = null;
    try {
      osc = ctx.createOscillator();
      osc.type = opts.type;
      osc.frequency.setValueAtTime(fStart, t0);
      if (fEnd !== null) {
        if (opts.ramp === 'lin') {
          osc.frequency.linearRampToValueAtTime(fEnd, t0 + dur);
        } else {
          osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);
        }
      }
      const rawDetune = clampFinite(detuneCents, -2400, 2400, 0);
      const maxDetuneCents = fMax > 0 ? Math.max(-2400, Math.min(2400, 1200 * Math.log2(maxOscHz / fMax))) : 0;
      const safeDetune = Math.min(rawDetune, maxDetuneCents);
      if (safeDetune !== 0 && osc.detune) {
        osc.detune.setValueAtTime(safeDetune, t0);
      }
      osc.connect(filter ?? env);
      const spawned = osc;
      remaining += 1;
      spawned.onended = () => {
        if (ended) return;
        ended = true;
        safeDisconnect(spawned);
        remaining -= 1;
        if (remaining <= 0) {
          safeDisconnect(filter);
          safeDisconnect(env);
        }
      };
      spawned.start(t0);
      started = true;
      spawned.stop(stopAt);
      oscs.push(spawned);
    } catch (err) {
      if (osc) {
        if (started) {
          try {
            osc.stop(t0);
          } catch {
            // ignore already-stopped osc
          }
        }
        safeDisconnect(osc);
      }
      for (const prev of oscs) {
        try {
          prev.stop(t0);
        } catch {
          // ignore already-stopped osc
        }
        safeDisconnect(prev);
      }
      oscs.length = 0;
      remaining = 0;
      safeDisconnect(filter);
      safeDisconnect(env);
      throw err;
    }
  };

  const baseDetune = clampFinite(opts.detuneCents ?? 0, -2400, 2400, 0);
  spawnOsc(baseDetune);
  if (typeof opts.detunePairCents === 'number' && Number.isFinite(opts.detunePairCents) && opts.detunePairCents !== 0) {
    spawnOsc(baseDetune + opts.detunePairCents);
  }

  return {
    stopAt,
    stop(when?: number): void {
      const w = safeTime(ctx, when);
      for (const o of oscs) {
        try {
          o.stop(w);
        } catch {
          // ignore already-stopped osc
        }
      }
    }
  };
}

export function playNoiseBurst(ctx: AudioContextLike, dest: AudioNodeLike, opts: NoiseBurstOptions): VoiceHandle {
  const t0 = safeTime(ctx, opts.startTime);
  if (isExplicitlySilentGain(opts.gain)) {
    return { stopAt: t0, stop: () => {} };
  }
  const dur = clampDuration(opts.duration, 0.1);
  if (typeof ctx.createBufferSource !== 'function') {
    return { stopAt: t0 + dur, stop: () => {} };
  }
  const buffer = getNoiseBuffer(ctx, opts.kind);
  if (!buffer || !Number.isFinite(buffer.length) || buffer.length <= 0) {
    return { stopAt: t0 + dur, stop: () => {} };
  }

  let env: GainNodeLike | null = null;
  let filter: BiquadFilterNodeLike | null = null;
  let src: AudioBufferSourceNodeLike | null = null;
  let started = false;
  let stopAt = t0 + dur;

  try {
    env = ctx.createGain();
    stopAt = scheduleAdsr(env.gain, t0, dur, opts.gain, opts.adsr);
    filter = attachFilter(ctx, opts.filter, t0, dur);
    src = ctx.createBufferSource();
    src.buffer = buffer;
    if (typeof src.loop === 'boolean') {
      src.loop = opts.loop ?? dur > 0.9;
    }
    if (src.playbackRate && typeof opts.playbackRate === 'number') {
      src.playbackRate.setValueAtTime(clampFinite(opts.playbackRate, 0.25, 4.0, 1.0), t0);
    }

    if (filter) {
      src.connect(filter);
      filter.connect(env);
    } else {
      src.connect(env);
    }
    env.connect(dest);

    const activeSrc = src;
    const activeFilter = filter;
    const activeEnv = env;
    activeSrc.onended = () => {
      safeDisconnect(activeSrc);
      safeDisconnect(activeFilter);
      safeDisconnect(activeEnv);
    };
    activeSrc.start(t0);
    started = true;
    activeSrc.stop(stopAt);

    return {
      stopAt,
      stop(when?: number): void {
        try {
          activeSrc.stop(safeTime(ctx, when));
        } catch {
          // ignore already-stopped source
        }
      }
    };
  } catch (err) {
    if (src && started) {
      try {
        src.stop(t0);
      } catch {
        // ignore already-stopped source
      }
    }
    safeDisconnect(src);
    safeDisconnect(filter);
    safeDisconnect(env);
    throw err;
  }
}

export function playPitchSequence(
  ctx: AudioContextLike,
  dest: AudioNodeLike,
  notes: readonly SequenceNote[],
  opts: {
    startTime?: number;
    gain: number;
    wave?: OscWave;
    adsr?: AdsrSpec;
    pitchScale?: number;
    outHandles?: VoiceHandle[];
  }
): number {
  const baseTime = safeTime(ctx, opts.startTime);
  if (isExplicitlySilentGain(opts.gain)) {
    return baseTime;
  }
  const defaultWave = opts.wave ?? 'triangle';
  let maxStop = baseTime;

  for (const item of notes) {
    const rawGain = opts.gain * (item.gainScale ?? 1);
    if (isExplicitlySilentGain(rawGain)) {
      continue;
    }
    const freq = typeof item.freq === 'number' ? item.freq : noteToFreq(item.note ?? 'C5');
    const handle = playTone(ctx, dest, {
      type: item.wave ?? defaultWave,
      freq,
      detunePairCents: item.detunePairCents,
      filter: item.filter,
      startTime: baseTime + Math.max(0, item.offsetSec),
      duration: clampDuration(item.durSec, 0.08),
      gain: clampPositiveGain(rawGain, MIN_GAIN),
      adsr: opts.adsr,
      pitchScale: opts.pitchScale
    });
    opts.outHandles?.push(handle);
    if (handle.stopAt > maxStop) {
      maxStop = handle.stopAt;
    }
  }

  return maxStop;
}
