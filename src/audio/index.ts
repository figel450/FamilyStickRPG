import type { PlatformAdapter } from '../platform/adapter';
import {
  CANONICAL_MUSIC_TRACKS,
  createMusicController,
  LOOPING_MUSIC_TRACKS,
  MUSIC_TRACK_ALIASES,
  resolveMusicTrackId,
  type MusicTrackId,
  type TimerApi
} from './music';
import {
  CANONICAL_SFX_IDS,
  createSfxPlayer,
  EXTRA_ENGINE_SFX_IDS,
  MANDATORY_SFX_IDS,
  MAX_CONCURRENT_SFX_VOICES,
  resolveSfxId,
  SFX_ALIASES,
  type SfxId
} from './sfx';
import {
  clampGain,
  createAudioBusGraph,
  resolveDefaultAudioContext,
  safeTime,
  type AudioBusGraph,
  type AudioContextLike
} from './synth';

export {
  CANONICAL_MUSIC_TRACKS,
  CANONICAL_SFX_IDS,
  EXTRA_ENGINE_SFX_IDS,
  LOOPING_MUSIC_TRACKS,
  MANDATORY_SFX_IDS,
  MAX_CONCURRENT_SFX_VOICES,
  MUSIC_TRACK_ALIASES,
  resolveMusicTrackId,
  resolveSfxId,
  SFX_ALIASES
};
export type { AudioContextLike, MusicTrackId, SfxId, TimerApi };

export const DEFAULT_AUDIO_STORAGE_KEY = 'family_stick_rpg_audio_v1';

export interface AudioSettings {
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AudioEngineOptions {
  storage?: StorageLike | null;
  storageKey?: string;
  onSettingsChange?: (s: AudioSettings) => void;
  audioContextFactory?: () => AudioContextLike | null;
  timerApi?: TimerApi;
  nowMs?: () => number;
  initialSettings?: Partial<AudioSettings>;
  onStingerEnd?: (trackId: string) => void;
}

export interface AudioEngine {
  unlock(): boolean;
  playMusic(trackId: string): boolean;
  stopMusic(opts?: { immediate?: boolean }): void;
  playSfx(sfxId: string, opts?: { volume?: number; pitch?: number }): boolean;
  setMusicVolume(volume: number): void;
  setSfxVolume(volume: number): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  getMusicVolume(): number;
  getSfxVolume(): number;
  getCurrentTrack(): MusicTrackId | null;
  isUnlocked(): boolean;
  getActiveTimerCount(): number;
  getActiveVoiceCount(): number;
  dispose(): void;
  bindPlatformAudioToggle(adapter: Pick<PlatformAdapter, 'onAudioToggle'>): () => void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function loadSettings(storage: StorageLike | null, key: string, init?: Partial<AudioSettings>): AudioSettings {
  let musicVolume = clampGain(init?.musicVolume ?? 0.55, 0.55);
  let sfxVolume = clampGain(init?.sfxVolume ?? 0.75, 0.75);
  let muted = typeof init?.muted === 'boolean' ? init.muted : false;

  if (storage) {
    try {
      const raw = storage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object') {
          const rec = parsed as Record<string, unknown>;
          if (typeof rec['musicVolume'] === 'number') {
            musicVolume = clampGain(rec['musicVolume'], musicVolume);
          }
          if (typeof rec['sfxVolume'] === 'number') {
            sfxVolume = clampGain(rec['sfxVolume'], sfxVolume);
          }
          if (typeof rec['muted'] === 'boolean') {
            muted = rec['muted'];
          }
        }
      }
    } catch {
      // Ignore corrupt or inaccessible storage
    }
  }

  return { musicVolume, sfxVolume, muted };
}

function persistSettings(storage: StorageLike | null, key: string, settings: AudioSettings): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(settings));
  } catch {
    // Ignore private-mode / quota errors
  }
}

export function createAudioEngine(options?: AudioEngineOptions): AudioEngine {
  const storage = options?.storage === undefined ? getDefaultStorage() : options.storage;
  const storageKey = options?.storageKey ?? DEFAULT_AUDIO_STORAGE_KEY;
  const contextFactory = options?.audioContextFactory ?? resolveDefaultAudioContext;

  const settings = loadSettings(storage, storageKey, options?.initialSettings);
  let ctx: AudioContextLike | null = null;
  let bus: AudioBusGraph | null = null;
  let unlocked = false;
  let disposed = false;

  const unsubscribers = new Set<() => void>();

  const music = createMusicController({
    timerApi: options?.timerApi,
    onStingerEnd: (trackId) => options?.onStingerEnd?.(trackId)
  });
  const sfx = createSfxPlayer({ nowMs: options?.nowMs });

  music.setMutedOrSilent(settings.muted || settings.musicVolume <= 0);
  sfx.setMuted(settings.muted || settings.sfxVolume <= 0);

  function notifySettings(): void {
    persistSettings(storage, storageKey, {
      musicVolume: settings.musicVolume,
      sfxVolume: settings.sfxVolume,
      muted: settings.muted
    });
    try {
      options?.onSettingsChange?.({ ...settings });
    } catch {
      // Ignore throwing consumer callback so audio state and platform handlers stay intact
    }
  }

  function applyBusGains(): void {
    music.setMutedOrSilent(settings.muted || settings.musicVolume <= 0);
    sfx.setMuted(settings.muted || settings.sfxVolume <= 0);
    if (!ctx || !bus) return;
    const now = safeTime(ctx);
    try {
      bus.masterGain.gain.cancelScheduledValues?.(now);
      if (bus.masterGain.gain.setTargetAtTime) {
        bus.masterGain.gain.setTargetAtTime(settings.muted ? 0 : 1, now, 0.015);
      } else {
        bus.masterGain.gain.setValueAtTime(settings.muted ? 0 : 1, now);
      }
      bus.musicBus.gain.setValueAtTime(settings.musicVolume, now);
      bus.sfxBus.gain.setValueAtTime(settings.sfxVolume, now);
    } catch {
      // safe mock fallback
    }
  }

  function cleanupContext(targetCtx: AudioContextLike | null, closeOpen: boolean): void {
    try {
      music.setContext(null, null);
    } catch {
      // ignore cleanup errors
    }
    try {
      sfx.setContext(null, null);
    } catch {
      // ignore cleanup errors
    }
    try {
      bus?.dispose();
    } catch {
      // ignore bus dispose errors
    }
    bus = null;
    if (closeOpen && targetCtx && typeof targetCtx.close === 'function') {
      let state: string | undefined;
      try {
        state = targetCtx.state;
      } catch {
        state = undefined;
      }
      if (state !== 'closed') {
        try {
          const maybePromise = targetCtx.close();
          if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
            (maybePromise as Promise<void>).catch(() => {});
          }
        } catch {
          // ignore close errors
        }
      }
    }
    ctx = null;
    unlocked = false;
  }

  return {
    unlock(): boolean {
      if (disposed) return false;
      if (ctx) {
        let state: string | undefined;
        try {
          state = ctx.state;
        } catch {
          state = 'closed';
        }
        if (state === 'closed') {
          cleanupContext(ctx, false);
        }
      }
      if (!ctx) {
        try {
          ctx = contextFactory();
        } catch {
          ctx = null;
        }
        if (ctx) {
          let nextState: string | undefined;
          try {
            nextState = ctx.state;
          } catch {
            nextState = 'closed';
          }
          if (nextState === 'closed') {
            cleanupContext(ctx, false);
            return false;
          }
          try {
            bus = createAudioBusGraph(ctx, settings.musicVolume, settings.sfxVolume, settings.muted);
            music.setContext(ctx, bus.musicBus);
            sfx.setContext(ctx, bus.sfxBus);
          } catch {
            cleanupContext(ctx, true);
            return false;
          }
        }
      }
      if (!ctx) {
        unlocked = false;
        return false;
      }
      let activeState: string | undefined;
      try {
        activeState = ctx.state;
      } catch {
        activeState = 'closed';
      }
      if (activeState === 'closed') {
        cleanupContext(ctx, false);
        return false;
      }
      if (activeState === 'suspended' && typeof ctx.resume === 'function') {
        try {
          const maybePromise = ctx.resume();
          if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
            (maybePromise as Promise<void>).catch(() => {});
          }
        } catch {
          // ignore autoplay block
        }
      }
      unlocked = true;
      applyBusGains();
      return true;
    },

    playMusic(trackId: string): boolean {
      if (disposed) return false;
      return music.play(trackId);
    },

    stopMusic(opts?: { immediate?: boolean }): void {
      music.stop(opts);
    },

    playSfx(sfxId: string, opts?: { volume?: number; pitch?: number }): boolean {
      if (disposed) return false;
      return sfx.play(sfxId, opts);
    },

    setMusicVolume(volume: number): void {
      if (disposed) return;
      settings.musicVolume = clampGain(volume, settings.musicVolume);
      applyBusGains();
      notifySettings();
    },

    setSfxVolume(volume: number): void {
      if (disposed) return;
      settings.sfxVolume = clampGain(volume, settings.sfxVolume);
      applyBusGains();
      notifySettings();
    },

    setMuted(muted: boolean): void {
      if (disposed) return;
      settings.muted = Boolean(muted);
      applyBusGains();
      notifySettings();
    },

    isMuted(): boolean {
      return settings.muted;
    },

    getMusicVolume(): number {
      return settings.musicVolume;
    },

    getSfxVolume(): number {
      return settings.sfxVolume;
    },

    getCurrentTrack(): MusicTrackId | null {
      return music.getCurrentTrack();
    },

    isUnlocked(): boolean {
      return unlocked;
    },

    getActiveTimerCount(): number {
      return music.getActiveTimerCount();
    },

    getActiveVoiceCount(): number {
      return sfx.getActiveVoiceCount();
    },

    bindPlatformAudioToggle(adapter: Pick<PlatformAdapter, 'onAudioToggle'>): () => void {
      if (disposed) return () => {};
      let active = true;
      const unsub = adapter.onAudioToggle((muted) => {
        if (!disposed && active) {
          settings.muted = Boolean(muted);
          applyBusGains();
          notifySettings();
        }
      });
      const wrapped = (): void => {
        if (!active) return;
        active = false;
        unsubscribers.delete(wrapped);
        try {
          unsub();
        } catch {
          // ignore unsubscribe errors
        }
      };
      unsubscribers.add(wrapped);
      return wrapped;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const unsub of Array.from(unsubscribers)) {
        try {
          unsub();
        } catch {
          // ignore unsubscribe errors
        }
      }
      unsubscribers.clear();
      music.dispose();
      sfx.setContext(null, null);
      sfx.resetCooldowns();
      bus?.dispose();
      bus = null;
      if (ctx && typeof ctx.close === 'function') {
        let state: string | undefined;
        try {
          state = ctx.state;
        } catch {
          state = undefined;
        }
        if (state !== 'closed') {
          try {
            const maybePromise = ctx.close();
            if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
              (maybePromise as Promise<void>).catch(() => {});
            }
          } catch {
            // ignore close errors
          }
        }
      }
      ctx = null;
      unlocked = false;
    }
  };
}
