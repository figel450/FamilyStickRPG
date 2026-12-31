import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_MUSIC_TRACKS,
  CANONICAL_SFX_IDS,
  createAudioEngine,
  LOOPING_MUSIC_TRACKS,
  MANDATORY_SFX_IDS,
  MAX_CONCURRENT_SFX_VOICES,
  resolveMusicTrackId,
  resolveSfxId,
  SFX_ALIASES,
  type AudioContextLike,
  type StorageLike
} from '../audio';
import {
  clampDuration,
  clampFilterFreq,
  clampFreq,
  clampGain,
  createAudioBusGraph,
  getNoiseBuffer,
  midiToFreq,
  noteToFreq,
  playNoiseBurst,
  playPitchSequence,
  playTone,
  resolveDefaultAudioContext,
  safeTime
} from '../audio/synth';
import { createMusicController } from '../audio/music';
import { createSfxPlayer } from '../audio/sfx';
import { renderBattleScene } from '../render/battleRenderer';
import { drawNameTag } from '../render/rigs';
import { drawFloatingTexts, drawParticles, renderWorldScene } from '../render/worldRenderer';
import { COSMETICS, DISTRICTS, ENEMIES, GAME_CONTENT, NPC_ROSTER } from '../content';
import { createRng } from '../engine/rng';
import { createInitialState } from '../engine/state';
import { startBattle } from '../engine/combat';
import type { GameState, TimeOfDayPhase, WeatherId } from '../engine/types';
import {
  ALL_ICON_IDS,
  ALL_RIG_POSES,
  applyCameraTransform,
  ASHER_HEAD_TILT_RAD,
  CAST_PALETTES,
  clampCameraCenter,
  clampDpr,
  computeAspectPreservingZoom,
  computeCanvasBackingSize,
  computeDogGaitPose,
  computeRigJoints,
  computeSmugPercent,
  CORE_ICON_IDS,
  createCameraState,
  createRenderer,
  drawCharacterRig,
  drawDog,
  drawDogToy,
  drawEmoteBubble,
  drawEnemySprite,
  drawIcon,
  ELLIOT_HEAD_TILT_RAD,
  getIconSvg,
  getLightingState,
  getTitleBadgeVisual,
  getTrailVisual,
  getTreehouseLedPalette,
  getUiThemeVisual,
  getVisibleWorldBounds,
  hasIcon,
  listIconIds,
  MAX_CANVAS_BACKING_PX,
  MAX_HITSTOP_SEC,
  resolveElementIcon,
  resolveStatusIcon,
  sanitizeColor,
  sanitizeSize,
  screenToWorld,
  stepCameraFollow,
  stepCameraHitstop,
  stepCameraShake,
  SVG_NAMESPACE,
  triggerCameraHitstop,
  triggerCameraShake,
  worldToScreen
} from '../render';

interface MockCall {
  op: string;
  args: unknown[];
}

function createMockCanvasContext(width = 1440, height = 900) {
  const calls: MockCall[] = [];
  const nanArgs: string[] = [];
  const textsDrawn: string[] = [];
  const fillRecords: Array<{ op: string; fillStyle: string; args: unknown[] }> = [];
  let saveDepth = 0;
  let maxSaveDepth = 0;
  let drawCount = 0;

  type Mat = [number, number, number, number, number, number];
  let mat: Mat = [1, 0, 0, 1, 0, 0];
  const matStack: Mat[] = [];
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const transformPoint = (x: number, y: number): [number, number] => [
    mat[0] * x + mat[2] * y + mat[4],
    mat[1] * x + mat[3] * y + mat[5]
  ];
  const expandBounds = (x: number, y: number): void => {
    const [tx, ty] = transformPoint(x, y);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
    if (tx < bounds.minX) bounds.minX = tx;
    if (tx > bounds.maxX) bounds.maxX = tx;
    if (ty < bounds.minY) bounds.minY = ty;
    if (ty > bounds.maxY) bounds.maxY = ty;
  };
  let pathPoints: Array<[number, number]> = [];
  let trackExtents = false;

  function checkFinite(op: string, args: unknown[]): void {
    for (let i = 0; i < args.length; i += 1) {
      const a = args[i];
      if (typeof a === 'number' && !Number.isFinite(a)) {
        nanArgs.push(`${op}[${i}]=${String(a)}`);
      }
    }
  }

  function record(op: string, args: unknown[], isDraw = false): void {
    checkFinite(op, args);
    calls.push({ op, args });
    if (isDraw) {
      drawCount += 1;
      fillRecords.push({ op, fillStyle: String(ctx.fillStyle), args });
    }
  }

  const fakeGrad = {
    addColorStop: (offset: number, color: string) => {
      checkFinite('addColorStop', [offset]);
      calls.push({ op: 'addColorStop', args: [offset, color] });
    }
  };

  const ctx = {
    canvas: { width, height, clientWidth: width, clientHeight: height },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => {
      saveDepth += 1;
      maxSaveDepth = Math.max(maxSaveDepth, saveDepth);
      matStack.push([...mat] as Mat);
      calls.push({ op: 'save', args: [] });
    },
    restore: () => {
      saveDepth -= 1;
      mat = matStack.pop() ?? [1, 0, 0, 1, 0, 0];
      calls.push({ op: 'restore', args: [] });
    },
    translate: (x: number, y: number) => {
      record('translate', [x, y]);
      mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * x + mat[2] * y + mat[4], mat[1] * x + mat[3] * y + mat[5]];
    },
    rotate: (rad: number) => {
      record('rotate', [rad]);
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mat = [
        mat[0] * c + mat[2] * s,
        mat[1] * c + mat[3] * s,
        -mat[0] * s + mat[2] * c,
        -mat[1] * s + mat[3] * c,
        mat[4],
        mat[5]
      ];
    },
    scale: (sx: number, sy: number) => {
      record('scale', [sx, sy]);
      mat = [mat[0] * sx, mat[1] * sx, mat[2] * sy, mat[3] * sy, mat[4], mat[5]];
    },
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      record('setTransform', [a, b, c, d, e, f]);
      mat = [a, b, c, d, e, f];
    },
    beginPath: () => {
      pathPoints = [];
      record('beginPath', []);
    },
    closePath: () => record('closePath', []),
    moveTo: (x: number, y: number) => {
      record('moveTo', [x, y]);
      if (trackExtents) pathPoints.push(transformPoint(x, y));
    },
    lineTo: (x: number, y: number) => {
      record('lineTo', [x, y]);
      if (trackExtents) pathPoints.push(transformPoint(x, y));
    },
    arc: (x: number, y: number, r: number, start: number, end: number) => {
      record('arc', [x, y, r, start, end]);
      if (trackExtents) {
        const samples = 12;
        for (let i = 0; i <= samples; i += 1) {
          const a = start + ((end - start) * i) / samples;
          pathPoints.push(transformPoint(x + Math.cos(a) * r, y + Math.sin(a) * r));
        }
      }
    },
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number) => {
      record('ellipse', [x, y, rx, ry, rot, start, end]);
      if (trackExtents) {
        const cr = Math.cos(rot);
        const sr = Math.sin(rot);
        const samples = 12;
        for (let i = 0; i <= samples; i += 1) {
          const a = start + ((end - start) * i) / samples;
          const lx = Math.cos(a) * rx;
          const ly = Math.sin(a) * ry;
          pathPoints.push(transformPoint(x + lx * cr - ly * sr, y + lx * sr + ly * cr));
        }
      }
    },
    rect: (x: number, y: number, rw: number, rh: number) => {
      record('rect', [x, y, rw, rh]);
      if (trackExtents) {
        pathPoints.push(transformPoint(x, y), transformPoint(x + rw, y + rh));
      }
    },
    roundRect: (...args: unknown[]) => record('roundRect', args),
    quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => {
      record('quadraticCurveTo', [cpx, cpy, x, y]);
      if (trackExtents) {
        pathPoints.push(transformPoint(cpx, cpy), transformPoint(x, y));
      }
    },
    bezierCurveTo: (...args: unknown[]) => record('bezierCurveTo', args),
    fill: () => {
      if (trackExtents) {
        for (const [px, py] of pathPoints) {
          if (px < bounds.minX) bounds.minX = px;
          if (px > bounds.maxX) bounds.maxX = px;
          if (py < bounds.minY) bounds.minY = py;
          if (py > bounds.maxY) bounds.maxY = py;
        }
      }
      record('fill', [], true);
    },
    stroke: () => {
      if (trackExtents) {
        for (const [px, py] of pathPoints) {
          if (px < bounds.minX) bounds.minX = px;
          if (px > bounds.maxX) bounds.maxX = px;
          if (py < bounds.minY) bounds.minY = py;
          if (py > bounds.maxY) bounds.maxY = py;
        }
      }
      record('stroke', [], true);
    },
    clearRect: (...args: unknown[]) => record('clearRect', args),
    fillRect: (x: number, y: number, rw: number, rh: number) => {
      if (trackExtents) {
        expandBounds(x, y);
        expandBounds(x + rw, y + rh);
      }
      record('fillRect', [x, y, rw, rh], true);
    },
    strokeRect: (x: number, y: number, rw: number, rh: number) => {
      if (trackExtents) {
        expandBounds(x, y);
        expandBounds(x + rw, y + rh);
      }
      record('strokeRect', [x, y, rw, rh], true);
    },
    fillText: (text: string, x: number, y: number) => {
      textsDrawn.push(String(text));
      record('fillText', [text, x, y], true);
    },
    strokeText: (text: string, x: number, y: number) => {
      textsDrawn.push(String(text));
      record('strokeText', [text, x, y], true);
    },
    measureText: (text: string) => ({ width: String(text).length * 6.5 }),
    setLineDash: (segments: number[]) => record('setLineDash', segments),
    clip: () => record('clip', []),
    createLinearGradient: (...args: unknown[]) => {
      record('createLinearGradient', args);
      return fakeGrad;
    },
    createRadialGradient: (...args: unknown[]) => {
      record('createRadialGradient', args);
      return fakeGrad;
    }
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    calls,
    nanArgs,
    textsDrawn,
    fillRecords,
    resetExtents: (enable = true) => {
      trackExtents = enable;
      bounds.minX = Infinity;
      bounds.maxX = -Infinity;
      bounds.minY = Infinity;
      bounds.maxY = -Infinity;
    },
    getExtents: () => ({ ...bounds }),
    getSaveDepth: () => saveDepth,
    getMaxSaveDepth: () => maxSaveDepth,
    getDrawCount: () => drawCount,
    fingerprint: () => JSON.stringify(calls.map((c) => c.op)) + '|' + calls.length + '|' + textsDrawn.join(',')
  };
}

interface MockAudioNode {
  kind: string;
  id: number;
  connect: (dest: unknown) => unknown;
  disconnect: () => void;
  disconnected: number;
}

function createMockAudioContext(opts?: {
  sampleRate?: number;
  disableCompressor?: boolean;
  throwingCompressor?: boolean;
  emptyBuffer?: boolean;
  zeroLengthChannelData?: boolean;
}) {
  const rangeErrors: string[] = [];
  const edges: Array<{ from: string; to: string }> = [];
  const filterFreqCalls: number[] = [];
  const filterNodes: Array<MockAudioNode & { type: string; frequency: { value: number }; freqCalls: number[] }> = [];
  const compressorNodes: MockAudioNode[] = [];
  const oscNodes: Array<MockAudioNode & { stops: number[]; onended: (() => void) | null }> = [];
  const bufNodes: Array<MockAudioNode & { loop: boolean; startTimes: number[]; stops: number[]; onended: (() => void) | null }> = [];
  const gainNodes: Array<MockAudioNode & { setCalls: Array<{ v: number; t: number }>; rampCalls: Array<{ v: number; t: number }> }> = [];
  let createdOscillators = 0;
  let createdNoiseSources = 0;
  let createdGains = 0;
  let createdFilters = 0;
  let createdCompressors = 0;
  let closedCalls = 0;
  let nextNodeId = 1;

  function makeNodeBase(kind: string): MockAudioNode {
    const id = nextNodeId;
    nextNodeId += 1;
    let disconnectCount = 0;
    const node: MockAudioNode = {
      kind,
      id,
      get disconnected() {
        return disconnectCount;
      },
      connect: (dest: unknown) => {
        const d = dest as { kind?: string; id?: number } | null;
        edges.push({ from: `${kind}#${id}`, to: d?.kind ? `${d.kind}#${d.id ?? 0}` : 'unknown' });
        return dest;
      },
      disconnect: () => {
        disconnectCount += 1;
      }
    };
    return node;
  }

  function makeParam(initial: number, recordFreq = false, gainTracker?: { setCalls: Array<{ v: number; t: number }>; rampCalls: Array<{ v: number; t: number }> }) {
    const param = {
      value: initial,
      setValueAtTime: (v: number, t: number) => {
        if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0) {
          rangeErrors.push(`setValueAtTime(${v},${t})`);
        }
        if (recordFreq) filterFreqCalls.push(v);
        gainTracker?.setCalls.push({ v, t });
        param.value = v;
      },
      linearRampToValueAtTime: (v: number, t: number) => {
        if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0) {
          rangeErrors.push(`linearRamp(${v},${t})`);
        }
        if (recordFreq) filterFreqCalls.push(v);
        gainTracker?.rampCalls.push({ v, t });
        param.value = v;
      },
      exponentialRampToValueAtTime: (v: number, t: number) => {
        if (!Number.isFinite(v) || v <= 0 || !Number.isFinite(t) || t < 0) {
          rangeErrors.push(`expRamp(${v},${t})`);
          throw new RangeError(`Bad expRamp(${v},${t})`);
        }
        if (recordFreq) filterFreqCalls.push(v);
        gainTracker?.rampCalls.push({ v, t });
        param.value = v;
      },
      cancelScheduledValues: (t: number) => {
        if (!Number.isFinite(t) || t < 0) {
          rangeErrors.push(`cancel(${t})`);
        }
      },
      setTargetAtTime: (v: number, t: number, tc: number) => {
        if (!Number.isFinite(v) || !Number.isFinite(t) || !Number.isFinite(tc) || tc <= 0) {
          rangeErrors.push(`setTarget(${v},${t},${tc})`);
        }
        param.value = v;
      }
    };
    return param;
  }

  const destinationNode = makeNodeBase('destination');

  const ctx: Record<string, unknown> = {
    currentTime: 0,
    sampleRate: opts?.sampleRate ?? 44100,
    state: 'suspended' as 'suspended' | 'running' | 'closed',
    destination: destinationNode,
    createGain: () => {
      createdGains += 1;
      const base = makeNodeBase('gain');
      const setCalls: Array<{ v: number; t: number }> = [];
      const rampCalls: Array<{ v: number; t: number }> = [];
      const gNode = Object.assign(base, {
        setCalls,
        rampCalls,
        gain: makeParam(1, false, { setCalls, rampCalls })
      });
      gainNodes.push(gNode);
      return gNode;
    },
    createOscillator: () => {
      createdOscillators += 1;
      const base = makeNodeBase('osc');
      const stops: number[] = [];
      const osc = Object.assign(base, {
        type: 'sine' as const,
        frequency: makeParam(440),
        detune: makeParam(0),
        onended: null as (() => void) | null,
        stops,
        start: (when = 0) => {
          if (!Number.isFinite(when) || when < 0) rangeErrors.push(`osc.start(${when})`);
        },
        stop: (when = 0) => {
          if (!Number.isFinite(when) || when < 0) rangeErrors.push(`osc.stop(${when})`);
          stops.push(when);
        }
      });
      oscNodes.push(osc);
      return osc;
    },
    createBuffer: (channels: number, length: number, sampleRate: number) => {
      void channels;
      if (opts?.emptyBuffer) {
        return { length: 0, sampleRate, getChannelData: () => new Float32Array(0) };
      }
      if (opts?.zeroLengthChannelData) {
        return { length, sampleRate, getChannelData: () => new Float32Array(0) };
      }
      const buf = new Float32Array(length);
      return {
        length,
        sampleRate,
        getChannelData: () => buf
      };
    },
    createBufferSource: () => {
      createdNoiseSources += 1;
      const base = makeNodeBase('buf');
      const startTimes: number[] = [];
      const stops: number[] = [];
      const src = Object.assign(base, {
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        onended: null as (() => void) | null,
        startTimes,
        stops,
        start: (when = 0) => {
          if (!Number.isFinite(when) || when < 0) rangeErrors.push(`buf.start(${when})`);
          startTimes.push(when);
        },
        stop: (when = 0) => {
          if (!Number.isFinite(when) || when < 0) rangeErrors.push(`buf.stop(${when})`);
          stops.push(when);
        }
      });
      bufNodes.push(src);
      return src;
    },
    createBiquadFilter: () => {
      createdFilters += 1;
      const base = makeNodeBase('filter');
      const freqCalls: number[] = [];
      const fParam = makeParam(1000, true);
      const origSet = fParam.setValueAtTime;
      fParam.setValueAtTime = (v: number, t: number) => {
        freqCalls.push(v);
        origSet(v, t);
      };
      const fNode = Object.assign(base, {
        type: 'lowpass' as string,
        frequency: fParam,
        Q: makeParam(1),
        freqCalls
      });
      filterNodes.push(fNode);
      return fNode;
    },
    resume: () => {
      ctx['state'] = 'running';
      return Promise.resolve();
    },
    close: () => {
      closedCalls += 1;
      ctx['state'] = 'closed';
      return Promise.resolve();
    }
  };

  if (!opts?.disableCompressor) {
    ctx['createDynamicsCompressor'] = () => {
      if (opts?.throwingCompressor) {
        throw new Error('compressor unsupported');
      }
      createdCompressors += 1;
      const base = makeNodeBase('compressor');
      const compNode = Object.assign(base, {
        threshold: makeParam(-14),
        knee: makeParam(12),
        ratio: makeParam(4),
        attack: makeParam(0.004),
        release: makeParam(0.12)
      });
      compressorNodes.push(compNode);
      return compNode;
    };
  }

  return {
    ctx: ctx as unknown as AudioContextLike,
    raw: ctx as { currentTime: number; sampleRate: number; state: string },
    destinationNode,
    rangeErrors,
    edges,
    filterFreqCalls,
    filterNodes,
    compressorNodes,
    oscNodes,
    bufNodes,
    gainNodes,
    getClosedCalls: () => closedCalls,
    stats: () => ({
      createdOscillators,
      createdNoiseSources,
      createdGains,
      createdFilters,
      createdCompressors,
      totalNodes: createdOscillators + createdNoiseSources + createdGains + createdFilters + createdCompressors
    })
  };
}

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    }
  };
}

function makeBattleState(enemyId: string, phaseIndex = 0, hpRatio = 1): GameState {
  const base = createInitialState('asher', 42);
  const started = startBattle(base, enemyId, GAME_CONTENT, createRng(42));
  const st = started.state;
  if (st.activeBattle) {
    st.activeBattle.activePhaseIndex = phaseIndex;
    st.activeBattle.enemy.hp = Math.max(1, Math.round(st.activeBattle.enemy.maxHp * hpRatio));
    if (enemyId === 'supreme_court_1' || enemyId === 'supreme_court_2') {
      st.activeBattle.enemy.statuses = [{ id: 'smug', turns: 2 }];
    }
    if (enemyId === 'evil_hamburger_part1' && phaseIndex >= 2) {
      st.treehouse.fireDamageActive = true;
    }
  }
  return st;
}

describe('M3 Camera pure math', () => {
  it('clamps DPR safely and computes canvas backing size', () => {
    expect(clampDpr(1)).toBe(1);
    expect(clampDpr(2)).toBe(2);
    expect(clampDpr(3)).toBe(2);
    expect(clampDpr(5)).toBe(2);
    expect(clampDpr(0)).toBe(1);
    expect(clampDpr(-2)).toBe(1);
    expect(clampDpr(Number.NaN)).toBe(1);

    const backing = computeCanvasBackingSize(390, 844, 3);
    expect(backing.dpr).toBe(2);
    expect(backing.width).toBe(780);
    expect(backing.height).toBe(1688);
    expect(computeCanvasBackingSize(Number.NaN, -50, Number.POSITIVE_INFINITY).width).toBeGreaterThan(0);
  });

  it('maintains strictly isotropic zoom across 5 viewports with zero letterbox bars', () => {
    const viewports: ReadonlyArray<[number, number]> = [
      [320, 568],
      [390, 844],
      [1280, 720],
      [1440, 900],
      [2560, 1080]
    ];
    for (const [w, h] of viewports) {
      const zoom = computeAspectPreservingZoom(w, h, 1800, 1200);
      const coverScale = Math.max(w / 1800, h / 1200);
      expect(zoom).toBeGreaterThanOrEqual(coverScale);
      const cam = createCameraState({ viewW: w, viewH: h, worldW: 1800, worldH: 1200 });
      const tl = screenToWorld(cam, 0, 0);
      const br = screenToWorld(cam, w, h);
      const visAspect = (br.x - tl.x) / (br.y - tl.y);
      const viewAspect = w / h;
      expect(Math.abs(visAspect / viewAspect - 1)).toBeLessThan(1e-9);
    }
  });

  it('clamps district bounds, round-trips transforms, lerps smoothly, and handles shake/hitstop', () => {
    const clamped = clampCameraCenter(-500, 9999, 1440, 900, 1.286, 1800, 1200);
    expect(clamped.x).toBeGreaterThan(0);
    expect(clamped.y).toBeLessThan(1200);

    const tiny = clampCameraCenter(10, 10, 1440, 900, 1.0, 400, 300);
    expect(tiny.x).toBe(200);
    expect(tiny.y).toBe(150);

    const cam = createCameraState({ viewW: 1280, viewH: 720, x: 500, y: 400, hudOffsetY: 20 });
    const pt = { x: 642.5, y: 318.25 };
    const scr = worldToScreen(cam, pt.x, pt.y);
    const back = screenToWorld(cam, scr.x, scr.y);
    expect(Math.abs(back.x - pt.x)).toBeLessThan(1e-6);
    expect(Math.abs(back.y - pt.y)).toBeLessThan(1e-6);

    stepCameraFollow(cam, 500, 400, 0.016, true);
    stepCameraFollow(cam, 1200, 800, 0.016, false);
    const d1 = cam.x;
    expect(d1).toBeGreaterThan(500);
    expect(d1).toBeLessThan(1200);
    stepCameraFollow(cam, 1200, 800, 0.016, false);
    expect(cam.x).toBeGreaterThan(d1);

    triggerCameraShake(cam, 10, 0.3, false);
    stepCameraShake(cam, 0.05);
    expect(Math.hypot(cam.shakeX, cam.shakeY)).toBeGreaterThan(0);
    for (let i = 0; i < 5; i += 1) {
      stepCameraShake(cam, 0.08);
    }
    expect(cam.shakeX).toBe(0);
    expect(cam.shakeY).toBe(0);

    triggerCameraShake(cam, 10, 0.3, true);
    expect(cam.shakeMag).toBe(0);

    triggerCameraHitstop(cam, 9.0);
    expect(cam.hitstopSec).toBe(MAX_HITSTOP_SEC);
    expect(stepCameraHitstop(cam, 0.05)).toBe(true);
    expect(stepCameraHitstop(cam, 0.2)).toBe(true); // dt clamped to 0.1s -> 0.01s left
    expect(stepCameraHitstop(cam, 0.02)).toBe(true); // finishes on this frozen frame
    expect(stepCameraHitstop(cam, 0.02)).toBe(false);
  });
});

describe('M3 Character Rigs, Cast & ALL 48 Cosmetics', () => {
  it('enforces exact Asher -3.5° tilt and Elliot 0.0° level head across cast palettes', () => {
    expect(ASHER_HEAD_TILT_RAD).toBeCloseTo((-3.5 * Math.PI) / 180, 10);
    expect(ELLIOT_HEAD_TILT_RAD).toBe(0);
    expect(computeRigJoints('asher', 'idle', 0).headTiltRad).toBeCloseTo(ASHER_HEAD_TILT_RAD, 10);
    expect(computeRigJoints('elliot', 'idle', 0).headTiltRad).toBe(0);

    expect(CAST_PALETTES['asher']?.primary).toBe('#3b82f6');
    expect(CAST_PALETTES['elliot']?.primary).toBe('#ef4444');
    expect(CAST_PALETTES['mom_kim']?.primary).toBe('#a78bfa');
    expect(CAST_PALETTES['dad_kyle']?.primary).toBe('#22c55e');

    for (const npc of NPC_ROSTER) {
      if (npc.isDog) continue;
      const m = createMockCanvasContext();
      drawCharacterRig(m.ctx, { x: 200, y: 200, characterId: npc.id, primaryColor: npc.color, accentColor: npc.accentColor, label: npc.name });
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
      expect(m.getDrawCount()).toBeGreaterThan(3);
    }
  });

  it('renders all 11 rig poses cleanly with balanced save/restore', () => {
    expect(ALL_RIG_POSES.length).toBe(11);
    for (const pose of ALL_RIG_POSES) {
      const m = createMockCanvasContext();
      drawCharacterRig(m.ctx, { x: 180, y: 180, characterId: 'asher', pose, timeSec: 0.4 });
      drawCharacterRig(m.ctx, { x: 320, y: 180, characterId: 'elliot', pose, timeSec: 0.4 });
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
      expect(m.getDrawCount()).toBeGreaterThan(10);
    }
  });

  it('maps ALL 48 M2 cosmetics across all 10 categories to unique real visuals with gameplayEffect === null', () => {
    expect(COSMETICS.length).toBe(48);
    const categoriesSeen = new Set<string>();
    const uiThemeBgs = new Set<string>();
    const ledKeys = new Set<string>();

    const baseRig = createMockCanvasContext();
    drawCharacterRig(baseRig.ctx, { x: 100, y: 100, characterId: 'asher', pose: 'idle', timeSec: 0.25 });
    const baseRigFp = baseRig.fingerprint();

    const baseDog = createMockCanvasContext();
    drawDog(baseDog.ctx, { x: 100, y: 100, dogId: 'beignet', gait: 'idle', timeSec: 0.25 });
    const baseDogFp = baseDog.fingerprint();

    const renderer = createRenderer();
    const baseState = createInitialState('asher', 10);
    baseState.treehouse.stage = 9;
    baseState.treehouse.hasCouch = true;
    baseState.treehouse.hasTV = true;
    baseState.treehouse.hasLEDs = true;
    baseState.x = 1000;
    baseState.y = 500;
    const baseTree = createMockCanvasContext(1440, 900);
    renderer.renderFrame(baseTree.ctx, baseState, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
    const baseTreeFp = baseTree.fingerprint();

    for (const item of COSMETICS) {
      expect(item.gameplayEffect).toBeNull();
      categoriesSeen.add(item.category);

      if (item.category === 'hat' || item.category === 'outfit' || item.category === 'title_badge') {
        const m = createMockCanvasContext();
        drawCharacterRig(m.ctx, {
          x: 100,
          y: 100,
          characterId: 'asher',
          pose: 'idle',
          timeSec: 0.25,
          equippedCosmetics: { [item.category]: item.id },
          cosmeticCatalog: COSMETICS
        });
        expect(m.nanArgs).toEqual([]);
        expect(m.getSaveDepth()).toBe(0);
        expect(m.fingerprint()).not.toBe(baseRigFp);
      } else if (item.category === 'trail') {
        const t = getTrailVisual(item.id, COSMETICS);
        expect(t).not.toBeNull();
        expect(t?.token).toBe(item.previewToken);
      } else if (item.category === 'emote') {
        const m = createMockCanvasContext();
        drawEmoteBubble(m.ctx, 100, 100, item.id, 0.2, COSMETICS);
        expect(m.nanArgs).toEqual([]);
        expect(m.getSaveDepth()).toBe(0);
        expect(m.getDrawCount()).toBeGreaterThan(2);
      } else if (item.category === 'treehouse_led') {
        const pal = getTreehouseLedPalette(item.id, COSMETICS);
        expect(pal.token).toBe(item.previewToken);
        ledKeys.add(pal.colors.join(','));
      } else if (item.category === 'treehouse_poster' || item.category === 'treehouse_decor') {
        const st = createInitialState('asher', 10);
        st.treehouse.stage = 9;
        st.treehouse.hasCouch = true;
        st.treehouse.hasTV = true;
        st.treehouse.hasLEDs = true;
        st.x = 1000;
        st.y = 500;
        st.equippedCosmetics = { [item.category]: item.id };
        const m = createMockCanvasContext(1440, 900);
        renderer.renderFrame(m.ctx, st, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
        expect(m.nanArgs).toEqual([]);
        expect(m.fingerprint()).not.toBe(baseTreeFp);
      } else if (item.category === 'dog_gear') {
        const m = createMockCanvasContext();
        drawDog(m.ctx, { x: 100, y: 100, dogId: 'beignet', gait: 'idle', timeSec: 0.25, dogGear: item.id, cosmeticCatalog: COSMETICS });
        expect(m.nanArgs).toEqual([]);
        expect(m.getSaveDepth()).toBe(0);
        expect(m.fingerprint()).not.toBe(baseDogFp);
      } else if (item.category === 'ui_theme') {
        const u = getUiThemeVisual(item.id, COSMETICS);
        expect(u.id).toBe(item.previewToken);
        uiThemeBgs.add(u.panelBg);
      }

      if (item.category === 'title_badge') {
        expect(getTitleBadgeVisual(item.id, COSMETICS)?.token).toBe(item.previewToken);
      }
    }

    expect(categoriesSeen.size).toBe(10);
    expect(uiThemeBgs.size).toBe(4);
    expect(ledKeys.size).toBe(5);
  });
});

describe('M3 4-Legged Dogs & Toy Prop', () => {
  it('animates quadruped gaits and renders dual Kylo & Finn plus dog toy', () => {
    const p0 = computeDogGaitPose('trot', 0);
    const p1 = computeDogGaitPose('trot', 0.25);
    expect(p0.fl).not.toBeCloseTo(p1.fl, 2);

    const solo = createMockCanvasContext();
    drawDog(solo.ctx, { x: 100, y: 100, dogId: 'kylo', gait: 'bound', timeSec: 0.3 });
    const duo = createMockCanvasContext();
    drawDog(duo.ctx, { x: 100, y: 100, dogId: 'dog_kylo_finn', gait: 'bound', timeSec: 0.3 });
    expect(duo.getDrawCount()).toBeGreaterThan(solo.getDrawCount() * 1.5);

    for (const dogId of ['beignet', 'kylo', 'finn', 'dog_kylo_finn'] as const) {
      for (const gait of ['idle', 'trot', 'bound', 'sit', 'bark'] as const) {
        const m = createMockCanvasContext();
        drawDog(m.ctx, { x: 120, y: 120, dogId, gait, timeSec: 0.5 });
        expect(m.nanArgs).toEqual([]);
        expect(m.getSaveDepth()).toBe(0);
      }
    }

    const toy = createMockCanvasContext();
    drawDogToy(toy.ctx, 50, 50, 0.4, 1.1);
    expect(toy.nanArgs).toEqual([]);
    expect(toy.getSaveDepth()).toBe(0);
    expect(toy.getDrawCount()).toBeGreaterThan(1);
  });
});

describe('M3 Vector Icons & SVG XSS Safety', () => {
  it('exposes 48 core icons + UI extras and draws all safely with zero Unicode emojis', () => {
    expect(CORE_ICON_IDS.length).toBe(48);
    expect(ALL_ICON_IDS.length).toBeGreaterThanOrEqual(48);
    expect(listIconIds().length).toBe(ALL_ICON_IDS.length);
    expect(hasIcon('shani_coin')).toBe(true);
    expect(hasIcon('nonexistent_icon')).toBe(false);
    expect(resolveElementIcon('burger')).toBe('burger');
    expect(resolveStatusIcon('smug')).toBe('crown');

    for (const id of ALL_ICON_IDS) {
      const m = createMockCanvasContext();
      drawIcon(m.ctx, id, 64, 64, 28);
      expect(m.nanArgs).toEqual([]);
      expect(m.getSaveDepth()).toBe(0);
      expect(m.getDrawCount()).toBeGreaterThanOrEqual(1);

      const svg = getIconSvg(id, 24, '#3b82f6');
      expect(svg.startsWith('<svg ')).toBe(true);
      expect(svg.includes(`xmlns="${SVG_NAMESPACE}"`)).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg.includes('<script')).toBe(false);
      expect(svg.includes('foreignObject')).toBe(false);
      expect(/on\w+=/i.test(svg)).toBe(false);
      expect(svg.includes('javascript:')).toBe(false);
    }

    expect(sanitizeColor('url(evil)', '#123456')).toBe('#123456');
    expect(sanitizeColor('#ff00aa', '#000000')).toBe('#ff00aa');
    expect(sanitizeSize(2, 24)).toBe(8);
    expect(sanitizeSize(999, 24)).toBe(256);
    const malicious = getIconSvg('<script>', 24, '" onclick="alert(1)', { ariaLabel: '<"test">' });
    expect(malicious.includes('onclick=')).toBe(false);
    expect(malicious.includes('&lt;&quot;test&quot;&gt;')).toBe(true);
  });
});

describe('M3 World, Treehouse Stages, Battle & Portrait Smoke Renders', () => {
  it('renders all 4 districts on desktop & mobile viewports plus all 5 lighting & weather modes', () => {
    const renderer = createRenderer();
    const phases: ReadonlyArray<[TimeOfDayPhase, number]> = [
      ['dawn', 460],
      ['morning', 600],
      ['afternoon', 840],
      ['evening', 1180],
      ['late_night', 1360]
    ];
    const weathers: readonly WeatherId[] = ['sunny', 'partly_cloudy', 'rain', 'golden_hour', 'storm'];

    for (const districtId of Object.keys(DISTRICTS) as Array<keyof typeof DISTRICTS>) {
      for (const [w, h] of [
        [1440, 900],
        [390, 844]
      ] as const) {
        const st = createInitialState('asher', 7);
        st.district = districtId;
        st.x = DISTRICTS[districtId].spawnX;
        st.y = DISTRICTS[districtId].spawnY;
        const m = createMockCanvasContext(w, h);
        renderer.renderFrame(m.ctx, st, GAME_CONTENT, { viewportWidth: w, viewportHeight: h, dpr: 2, timeSec: 1.2, snapCamera: true }, 0.016);
        expect(m.getSaveDepth()).toBe(0);
        expect(m.nanArgs).toEqual([]);
        expect(m.getDrawCount()).toBeGreaterThan(80);
      }
    }

    for (const [phase, mins] of phases) {
      const lit = getLightingState(mins, 'sunny');
      expect(lit.phase).toBe(phase);
    }

    for (const weather of weathers) {
      const st = createInitialState('elliot', 8);
      st.weather = weather;
      st.clockMinutes = 1320;
      const m = createMockCanvasContext(1280, 720);
      renderer.renderFrame(m.ctx, st, GAME_CONTENT, { timeSec: 2.0 }, 0.016);
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
    }

    // Treehouse stages 0..10 with fire damage
    for (let stage = 0; stage <= 10; stage += 1) {
      const st = createInitialState('asher', 9);
      st.x = 1010;
      st.y = 520;
      st.treehouse.stage = stage;
      st.treehouse.hasCouch = stage >= 3;
      st.treehouse.hasTV = stage >= 5;
      st.treehouse.hasLEDs = stage >= 6;
      st.treehouse.hasCableClips = stage >= 6;
      st.treehouse.hasAmsRiser = stage >= 7;
      st.treehouse.hasA1MiniDesk = stage >= 8;
      st.treehouse.fireDamageActive = stage === 10;
      st.nearbyZoneId = 'treehouse';
      const m = createMockCanvasContext(1440, 900);
      renderer.renderFrame(m.ctx, st, GAME_CONTENT, { timeSec: stage * 0.3, snapCamera: true }, 0.016);
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
    }
  });

  it('renders all 8 regular enemies, 4 bosses across phases, particles, popups & portraits', () => {
    const renderer = createRenderer();
    for (const enemy of Object.values(ENEMIES)) {
      const m = createMockCanvasContext();
      drawEnemySprite(m.ctx, enemy.spriteId ?? enemy.id, 300, 260, 0.5, false);
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
    }

    for (const bossId of ['supreme_court_1', 'supreme_court_2', 'evil_hamburger_part1', 'evil_hamburger_part2']) {
      for (const phase of [0, 1, 2]) {
        const st = makeBattleState(bossId, phase, phase === 0 ? 1 : phase === 1 ? 0.6 : 0.2);
        const m = createMockCanvasContext(1280, 720);
        renderer.spawnBurst(640, 320, phase === 2 ? 'fire' : 'comedy', 10, 'screen');
        renderer.spawnFloatingText({ text: 'CRIT 99!', x: 640, y: 240, vy: -40, color: '#facc15', scale: 1.2, maxLife: 0.8, space: 'screen', badge: 'CRIT!' });
        renderer.triggerShake(8, 0.2);
        renderer.triggerHitstop(0.05);
        renderer.renderFrame(
          m.ctx,
          st,
          GAME_CONTENT,
          { viewportWidth: 1280, viewportHeight: 720, timeSec: 0.8, battleTimingCursor: 0.5, battleFlashTarget: phase === 1 ? 'enemy' : null, battleCrewRescue: phase === 2 },
          0.016
        );
        expect(m.getSaveDepth()).toBe(0);
        expect(m.nanArgs).toEqual([]);
        expect(m.getDrawCount()).toBeGreaterThan(20);
        if (st.activeBattle && bossId.startsWith('supreme_court')) {
          expect(computeSmugPercent(st.activeBattle)).toBeGreaterThan(0);
        }
      }
    }

    for (const id of ['asher', 'elliot', 'mom_kim', 'dad_kyle', 'beignet', 'kylo', 'finn', 'evil_hamburger_part1', 'supreme_court_1']) {
      const m = createMockCanvasContext(128, 128);
      renderer.renderPortrait(m.ctx, id, 128, 128, { mood: 'excited', timeSec: 0.3 });
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
      expect(m.getDrawCount()).toBeGreaterThan(2);
    }

    renderer.updateParticles(0.05);
    renderer.reset();
    expect(renderer.getParticleCount()).toBe(0);
    expect(renderer.getFloatingTextCount()).toBe(0);
    renderer.dispose();
  });
});

describe('M3 Procedural Web Audio Engine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('clamps synth params safely and degrades cleanly with absent/throwing AudioContext or storage', () => {
    expect(clampFreq(Number.NaN)).toBe(440);
    expect(clampFreq(-10)).toBe(20);
    expect(clampFreq(99999)).toBe(20_000);
    expect(clampGain(-50)).toBe(0);
    expect(clampGain(999)).toBe(1);
    expect(clampDuration(0)).toBe(0.001);
    expect(clampDuration(999)).toBe(30);
    expect(midiToFreq(69)).toBeCloseTo(440, 4);
    expect(noteToFreq('A4')).toBeCloseTo(440, 4);

    let constructed = 0;
    const throwingEngine = createAudioEngine({
      storage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        }
      },
      audioContextFactory: () => {
        constructed += 1;
        throw new Error('AudioContext disabled');
      }
    });
    expect(constructed).toBe(0); // Never eager!
    expect(throwingEngine.unlock()).toBe(false);
    expect(constructed).toBe(1);
    expect(throwingEngine.playMusic('home_cozy')).toBe(true);
    expect(throwingEngine.playSfx('coin')).toBe(true);
    throwingEngine.dispose();

    const missingEngine = createAudioEngine({ storage: null, audioContextFactory: () => null });
    expect(missingEngine.unlock()).toBe(false);
    missingEngine.dispose();
  });

  it('schedules all 5 loops, theme_* aliases, victory_fanfare stinger, and leaks ZERO timers', () => {
    const mock = createMockAudioContext();
    const ended: string[] = [];
    const engine = createAudioEngine({
      storage: createMemoryStorage(),
      audioContextFactory: () => mock.ctx,
      onStingerEnd: (id) => ended.push(id)
    });

    // Queue track before unlock — no AudioContext created yet
    expect(engine.isUnlocked()).toBe(false);
    expect(engine.playMusic('theme_home_sunny')).toBe(true);
    expect(engine.getCurrentTrack()).toBe('home_cozy');
    expect(engine.getActiveTimerCount()).toBe(0);

    expect(engine.unlock()).toBe(true);
    expect(engine.isUnlocked()).toBe(true);
    expect(mock.stats().createdOscillators).toBeGreaterThan(0);

    for (const alias of ['theme_home_sunny', 'theme_downtown_bop', 'theme_sports_hype', 'theme_wilderness_trail']) {
      expect(resolveMusicTrackId(alias)).not.toBeNull();
      expect(engine.playMusic(alias)).toBe(true);
      vi.advanceTimersByTime(600);
    }

    for (const track of LOOPING_MUSIC_TRACKS) {
      expect(engine.playMusic(track)).toBe(true);
      vi.advanceTimersByTime(400);
    }

    expect(CANONICAL_MUSIC_TRACKS.includes('victory_fanfare')).toBe(true);
    expect(engine.playMusic('victory_fanfare')).toBe(true);
    vi.advanceTimersByTime(2600);
    expect(ended).toContain('victory_fanfare');

    // Rapid track switching 20x then stop & dispose
    for (let i = 0; i < 20; i += 1) {
      const track = LOOPING_MUSIC_TRACKS[i % LOOPING_MUSIC_TRACKS.length] ?? 'home_cozy';
      engine.playMusic(track);
    }
    engine.stopMusic({ immediate: true });
    expect(engine.getActiveTimerCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    engine.playMusic('boss_synth');
    vi.advanceTimersByTime(200);
    engine.dispose();
    expect(engine.getActiveTimerCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(mock.rangeErrors).toEqual([]);
  });

  it('plays all 33 mandatory SFX, all 45 engine cues, gates cooldowns, and caps voices at 12', () => {
    let clock = 1000;
    const mock = createMockAudioContext();
    const engine = createAudioEngine({
      storage: null,
      audioContextFactory: () => mock.ctx,
      nowMs: () => clock
    });
    engine.unlock();

    const engineCues = [
      'ui_select', 'ui_cancel', 'ui_deny', 'door_open', 'fast_travel',
      'district_enter', 'companion_join', 'church_chime', 'sleep_chime', 'blackout_thud',
      'game_over', 'dog_bark', 'dog_escape', 'cash_register', 'eat_bite',
      'hammer_build', 'printer_done', 'printer_fail', 'toy_squeak', 'fart_brass',
      'battle_start', 'boss_start', 'boss_alarm', 'phase_shift', 'hit_normal',
      'hit_crit', 'enemy_hit', 'shield_up', 'shield_hit', 'heal_chime',
      'buff_up', 'ally_summon', 'tag_switch', 'tag_combo_hit', 'battle_defeat',
      'victory_chime', 'level_up', 'skill_unlock', 'quest_accept', 'quest_ready',
      'quest_complete', 'act_complete', 'victory_fanfare', 'collectible_chime', 'achievement_chime'
    ];
    expect(engineCues.length).toBe(45);
    expect(MANDATORY_SFX_IDS.length).toBe(33);
    expect(CANONICAL_SFX_IDS.length).toBe(62);

    for (const cue of [...MANDATORY_SFX_IDS, ...engineCues]) {
      clock += 1000;
      const before = mock.stats().totalNodes;
      expect(resolveSfxId(cue)).not.toBeNull();
      expect(engine.playSfx(cue)).toBe(true);
      expect(mock.stats().totalNodes).toBeGreaterThan(before);
    }

    for (const alias of Object.keys(SFX_ALIASES)) {
      expect(resolveSfxId(alias)).not.toBeNull();
    }

    expect(engine.playSfx('nonexistent_xyz')).toBe(false);

    // Cooldown gating
    clock += 1000;
    expect(engine.playSfx('footstep')).toBe(true);
    expect(engine.playSfx('footstep')).toBe(false);
    clock += 200;
    expect(engine.playSfx('footstep')).toBe(true);

    // Voice saturation cap + high priority stealing
    clock += 5000;
    for (let i = 0; i < 40; i += 1) {
      const id = CANONICAL_SFX_IDS[i % CANONICAL_SFX_IDS.length] ?? 'tap';
      engine.playSfx(id);
    }
    expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(MAX_CONCURRENT_SFX_VOICES);
    expect(engine.playSfx('boss_alarm')).toBe(true);
    expect(mock.rangeErrors).toEqual([]);
    engine.dispose();
  });

  it('persists clamped volumes, mute state, and syncs rapid PlatformAdapter toggleAudio flips', () => {
    const store = createMemoryStorage();
    const engine = createAudioEngine({ storage: store, audioContextFactory: () => null });
    engine.setMusicVolume(-50);
    expect(engine.getMusicVolume()).toBe(0);
    engine.setMusicVolume(999);
    expect(engine.getMusicVolume()).toBe(1);
    engine.setMusicVolume(0.42);
    engine.setSfxVolume(Number.NaN);
    expect(Number.isFinite(engine.getSfxVolume())).toBe(true);
    engine.setSfxVolume(0.68);
    engine.setMuted(true);

    const restored = createAudioEngine({ storage: store, audioContextFactory: () => null });
    expect(restored.getMusicVolume()).toBeCloseTo(0.42, 4);
    expect(restored.getSfxVolume()).toBeCloseTo(0.68, 4);
    expect(restored.isMuted()).toBe(true);

    const holder: { listener: ((m: boolean) => void) | null } = { listener: null };
    let unsubCalled = false;
    restored.bindPlatformAudioToggle({
      onAudioToggle: (cb) => {
        holder.listener = cb;
        return () => {
          unsubCalled = true;
          holder.listener = null;
        };
      }
    });

    const flips = [true, false, true, false, true];
    for (const f of flips) {
      holder.listener?.(f);
      expect(restored.isMuted()).toBe(f);
      expect(restored.getMusicVolume()).toBeCloseTo(0.42, 4);
      expect(restored.getSfxVolume()).toBeCloseTo(0.68, 4);
    }

    restored.dispose();
    expect(unsubCalled).toBe(true);
    engine.dispose();
  });
});

describe('M3 Static Security & Unicode Cleanliness Invariants', () => {
  it('contains zero forbidden patterns or hollow emoji/PUA glyphs in src/render and src/audio', () => {
    const root = process.cwd();
    const dirs = [join(root, 'src', 'render'), join(root, 'src', 'audio')];
    const forbiddenTokens = [
      ['player', 'Died'].join(''),
      ['inner', 'HTML'].join(''),
      ['outer', 'HTML'].join(''),
      ['insertAdjacent', 'HTML'].join(''),
      ['document.', 'write'].join(''),
      ['dream', 'lo'].join(''),
      ['ev', 'al('].join(''),
      ['new ', 'Func', 'tion('].join('')
    ];
    const httpNeedle = ['http', '://'].join('');
    const emojiRe = /[\uFFFD\u25A1\uE000-\uF8FF\u2600-\u27BF]|\p{Extended_Pictographic}/u;

    for (const dir of dirs) {
      const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const text = readFileSync(join(dir, file), 'utf8');
        for (const token of forbiddenTokens) {
          expect(text.includes(token), `${file} contains ${token}`).toBe(false);
        }
        const httpMatches = text.match(new RegExp(httpNeedle + '[^\\s"\'`)]+', 'g')) ?? [];
        for (const url of httpMatches) {
          expect(url.startsWith(SVG_NAMESPACE), `${file} contains unexpected URL ${url}`).toBe(true);
        }
        expect(emojiRe.test(text), `${file} contains raw emoji/tofu/PUA glyph`).toBe(false);
      }
    }
  });
});

describe('M3 Iteration 2 Regression Suite (Audio & Render)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('verifies full 64-step music loops, wilderness mist, boss bar-4 fill, and stuck-tab guard', () => {
    for (const track of LOOPING_MUSIC_TRACKS) {
      const mock = createMockAudioContext();
      const engine = createAudioEngine({ storage: null, audioContextFactory: () => mock.ctx });
      engine.unlock();
      expect(engine.playMusic(track)).toBe(true);
      const before = mock.stats();
      for (let i = 0; i < 650; i += 1) {
        mock.raw.currentTime += 0.02;
        vi.advanceTimersByTime(20);
      }
      const after = mock.stats();
      expect(after.createdOscillators).toBeGreaterThan(before.createdOscillators);
      if (track === 'wilderness_breeze') {
        expect(mock.bufNodes.some((n) => n.loop)).toBe(true);
      }
      if (track === 'boss_synth') {
        const stepSec = 60 / 144 / 4;
        const firstStart = mock.bufNodes[0]?.startTimes[0] ?? 0.02;
        const snareSteps = new Set<number>();
        for (const buf of mock.bufNodes) {
          const edge = mock.edges.find((e) => e.from === `buf#${buf.id}` && e.to.startsWith('filter#'));
          const filterId = edge ? Number(edge.to.split('#')[1]) : -1;
          const filter = mock.filterNodes.find((f) => f.id === filterId);
          if (filter && filter.type === 'bandpass' && filter.frequency.value === 1600) {
            const st = Math.round(((buf.startTimes[0] ?? 0) - firstStart) / stepSec);
            if (st >= 0 && st < 64) {
              snareSteps.add(st);
            }
          }
        }
        // Bars 0-2: steps 4,12 each (6 hits). Bar 3: steps 52,60,61,62,63 (5 hits) => 11 total (vs 8 without fill).
        expect(snareSteps.size).toBe(11);
        for (const s of [4, 12, 20, 28, 36, 44, 52, 60, 61, 62, 63]) {
          expect(snareSteps.has(s), `missing boss_synth snare step ${s}`).toBe(true);
        }
      }
      // Stuck-tab jump (+10s) must cap scheduled steps per tick <= 8
      const oscBeforeJump = mock.stats().createdOscillators;
      mock.raw.currentTime += 10;
      vi.advanceTimersByTime(25);
      const deltaOsc = mock.stats().createdOscillators - oscBeforeJump;
      expect(deltaOsc).toBeLessThanOrEqual(48);
      expect(mock.rangeErrors).toEqual([]);
      engine.dispose();
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it('verifies bus topology, compressor fallback, Nyquist clamping, and throwing AudioContext getter', () => {
    const mock = createMockAudioContext();
    const engine = createAudioEngine({ storage: null, audioContextFactory: () => mock.ctx });
    engine.unlock();
    const masterId = `gain#${mock.gainNodes[0]!.id}`;
    const musicBusId = `gain#${mock.gainNodes[1]!.id}`;
    const sfxBusId = `gain#${mock.gainNodes[2]!.id}`;
    const compId = `compressor#${mock.compressorNodes[0]!.id}`;
    const destId = `destination#${mock.destinationNode.id}`;
    const hasEdge = (edges: Array<{ from: string; to: string }>, from: string, to: string) =>
      edges.some((e) => e.from === from && e.to === to);
    expect(hasEdge(mock.edges, musicBusId, compId)).toBe(true);
    expect(hasEdge(mock.edges, sfxBusId, compId)).toBe(true);
    expect(hasEdge(mock.edges, compId, masterId)).toBe(true);
    expect(hasEdge(mock.edges, masterId, destId)).toBe(true);
    engine.dispose();

    for (const opts of [{ disableCompressor: true }, { throwingCompressor: true }]) {
      const m = createMockAudioContext(opts);
      const eng = createAudioEngine({ storage: null, audioContextFactory: () => m.ctx });
      expect(eng.unlock()).toBe(true);
      const mMasterId = `gain#${m.gainNodes[0]!.id}`;
      const mMusicId = `gain#${m.gainNodes[1]!.id}`;
      const mSfxId = `gain#${m.gainNodes[2]!.id}`;
      const mDestId = `destination#${m.destinationNode.id}`;
      expect(m.compressorNodes.length).toBe(0);
      expect(m.edges.some((e) => e.to.startsWith('compressor#'))).toBe(false);
      expect(hasEdge(m.edges, mMusicId, mMasterId)).toBe(true);
      expect(hasEdge(m.edges, mSfxId, mMasterId)).toBe(true);
      expect(hasEdge(m.edges, mMasterId, mDestId)).toBe(true);
      eng.dispose();
    }

    // Nyquist filter clamp at 16 kHz sample rate
    const lowSr = createMockAudioContext({ sampleRate: 16000 });
    const srEng = createAudioEngine({ storage: null, audioContextFactory: () => lowSr.ctx });
    srEng.unlock();
    srEng.playMusic('town_upbeat');
    srEng.playSfx('buy');
    vi.advanceTimersByTime(200);
    expect(clampFilterFreq(lowSr.ctx, 18000)).toBeCloseTo(16000 * 0.45, 5);
    expect(lowSr.filterFreqCalls.length).toBeGreaterThan(0);
    for (const f of lowSr.filterFreqCalls) {
      expect(f).toBeLessThanOrEqual(16000 * 0.45 + 1e-6);
    }
    srEng.dispose();

    // Throwing globalThis AudioContext property getter
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      get: () => {
        throw new Error('blocked getter');
      }
    });
    try {
      expect(resolveDefaultAudioContext()).toBeNull();
    } finally {
      if (desc) Object.defineProperty(globalThis, 'AudioContext', desc);
      else delete (globalThis as Record<string, unknown>)['AudioContext'];
    }
  });

  it('enforces mute/zero-volume silence, noise cache invariants, detuned unison refcount, and empty buffer rejection', () => {
    const clock = { now: 1000 };
    const mock = createMockAudioContext();
    const engine = createAudioEngine({ storage: null, audioContextFactory: () => mock.ctx, nowMs: () => clock.now });
    engine.unlock();
    const baseNodes = mock.stats().totalNodes;

    engine.setMuted(true);
    expect(engine.playSfx('coin')).toBe(false);
    expect(mock.stats().totalNodes).toBe(baseNodes);

    // Cooldown must NOT have been consumed while muted
    engine.setMuted(false);
    expect(engine.playSfx('coin')).toBe(true);
    expect(mock.stats().totalNodes).toBeGreaterThan(baseNodes);

    clock.now += 1000;
    const beforeZero = mock.stats().totalNodes;
    expect(engine.playSfx('coin', { volume: 0 })).toBe(false);
    expect(mock.stats().totalNodes).toBe(beforeZero);
    engine.dispose();

    // Noise buffer cache identity + finite range
    const nbMock = createMockAudioContext();
    for (const kind of ['white', 'pink', 'brown'] as const) {
      const b1 = getNoiseBuffer(nbMock.ctx, kind);
      const b2 = getNoiseBuffer(nbMock.ctx, kind);
      expect(b1).not.toBeNull();
      expect(b1).toBe(b2);
      const data = b1!.getChannelData(0);
      for (let i = 0; i < data.length; i += 256) {
        const s = data[i] ?? 0;
        expect(Number.isFinite(s) && s >= -1 && s <= 1).toBe(true);
      }
    }

    // Empty buffer rejection (not cached)
    const emptyMock = createMockAudioContext({ emptyBuffer: true });
    expect(getNoiseBuffer(emptyMock.ctx, 'white')).toBeNull();
    const emptyBefore = emptyMock.stats().totalNodes;
    playNoiseBurst(emptyMock.ctx, emptyMock.ctx.destination, { kind: 'white', duration: 0.1, gain: 0.2 });
    expect(emptyMock.stats().totalNodes).toBe(emptyBefore);

    const zeroChanMock = createMockAudioContext({ zeroLengthChannelData: true });
    expect(getNoiseBuffer(zeroChanMock.ctx, 'pink')).toBeNull();

    // Ref-counted detuned unison oscillator disconnect
    const uniMock = createMockAudioContext();
    playTone(uniMock.ctx, uniMock.ctx.destination, {
      type: 'sawtooth',
      freq: 220,
      detunePairCents: 8,
      duration: 0.1,
      gain: 0.2
    });
    expect(uniMock.oscNodes.length).toBe(2);
    const uniGain = uniMock.gainNodes[0]!;
    uniMock.oscNodes[0]?.onended?.();
    expect(uniGain.disconnected).toBe(0);
    uniMock.oscNodes[1]?.onended?.();
    expect(uniGain.disconnected).toBe(1);
  });

  it('handles corrupt JSON storage, exact NaN volume preservation, post-dispose guards, and throwing unsub', () => {
    const store = createMemoryStorage();
    store.setItem('family_stick_rpg_audio_v1', '{not valid json');
    const eng = createAudioEngine({ storage: store, audioContextFactory: () => null });
    expect(eng.getMusicVolume()).toBeCloseTo(0.55, 5);
    expect(eng.getSfxVolume()).toBeCloseTo(0.75, 5);
    expect(eng.isMuted()).toBe(false);

    eng.setMusicVolume(0.42);
    eng.setMusicVolume(Number.NaN);
    expect(eng.getMusicVolume()).toBe(0.42);
    eng.setSfxVolume(0.61);
    eng.setSfxVolume(Number.NaN);
    expect(eng.getSfxVolume()).toBe(0.61);

    const savedCb: { fn: ((m: boolean) => void) | null } = { fn: null };
    const unsub1 = eng.bindPlatformAudioToggle({
      onAudioToggle: (cb) => {
        savedCb.fn = cb;
        return () => {};
      }
    });
    unsub1();
    savedCb.fn?.(true);
    expect(eng.isMuted()).toBe(false);

    let secondUnsubCalled = false;
    eng.bindPlatformAudioToggle({
      onAudioToggle: () => () => {
        throw new Error('unsub boom');
      }
    });
    eng.bindPlatformAudioToggle({
      onAudioToggle: () => () => {
        secondUnsubCalled = true;
      }
    });

    const mock = createMockAudioContext();
    const eng2 = createAudioEngine({ storage: store, audioContextFactory: () => mock.ctx });
    eng2.unlock();
    eng2.bindPlatformAudioToggle({
      onAudioToggle: () => () => {
        throw new Error('first throws');
      }
    });
    let second2 = false;
    eng2.bindPlatformAudioToggle({
      onAudioToggle: () => () => {
        second2 = true;
      }
    });
    eng2.dispose();
    expect(second2).toBe(true);
    expect(mock.raw.state).toBe('closed');

    // Post-dispose setters and bindPlatformAudioToggle must be no-ops
    eng.dispose();
    expect(secondUnsubCalled).toBe(true);
    eng.setMusicVolume(0.9);
    eng.setSfxVolume(0.9);
    eng.setMuted(true);
    expect(eng.getMusicVolume()).toBe(0.42);
    expect(eng.getSfxVolume()).toBe(0.61);
    expect(eng.isMuted()).toBe(false);
    const noopUnsub = eng.bindPlatformAudioToggle({
      onAudioToggle: () => {
        throw new Error('should not bind after dispose');
      }
    });
    expect(() => noopUnsub()).not.toThrow();
  });

  it('handles victory_fanfare retrigger, switch/stop cancellation, and crossfade target gain fallback', () => {
    const mock = createMockAudioContext();
    const ended: string[] = [];
    const engine = createAudioEngine({
      storage: null,
      audioContextFactory: () => mock.ctx,
      onStingerEnd: (id) => ended.push(id)
    });
    engine.unlock();

    // Start loop and switch mid-fade to verify targetGain fallback avoids dropping to MIN_GAIN
    engine.playMusic('home_cozy');
    const firstTrackGain = mock.gainNodes.find((g) => g.rampCalls.length > 0)!;
    expect(firstTrackGain).toBeDefined();
    engine.playMusic('town_upbeat');
    const fadeStartSet = firstTrackGain.setCalls[firstTrackGain.setCalls.length - 1];
    expect(fadeStartSet?.v ?? 0).toBeGreaterThan(0.05);

    // Retrigger victory_fanfare at t=1000ms
    expect(engine.playMusic('victory_fanfare')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(engine.playMusic('victory_fanfare')).toBe(true);
    vi.advanceTimersByTime(1500); // t=2500
    expect(ended).toEqual([]);
    vi.advanceTimersByTime(1000); // t=3500
    expect(ended).toEqual(['victory_fanfare']);

    // Non-immediate stop suppresses stinger callback
    engine.playMusic('victory_fanfare');
    vi.advanceTimersByTime(500);
    engine.stopMusic({ immediate: false });
    expect(engine.getCurrentTrack()).toBeNull();
    vi.advanceTimersByTime(2600);
    expect(ended.length).toBe(1);

    // Switching to loop suppresses stinger callback
    engine.playMusic('victory_fanfare');
    vi.advanceTimersByTime(500);
    engine.playMusic('home_cozy');
    vi.advanceTimersByTime(2600);
    expect(ended.length).toBe(1);
    expect(engine.getCurrentTrack()).toBe('home_cozy');

    engine.dispose();
  });

  it('enforces low->normal->high voice stealing with real .stop() calls, simultaneous hit/enemy_hit, and M4 cues', () => {
    let clock = 1000;
    const mock = createMockAudioContext();
    const engine = createAudioEngine({ storage: null, audioContextFactory: () => mock.ctx, nowMs: () => clock });
    engine.unlock();

    // Simultaneous hit_normal + enemy_hit at identical timestamp
    const beforeHits = mock.stats().totalNodes;
    expect(engine.playSfx('hit_normal')).toBe(true);
    expect(engine.playSfx('enemy_hit')).toBe(true);
    expect(mock.stats().totalNodes).toBeGreaterThan(beforeHits + 2);

    // All 4 M4 minigame cues resolve & emit nodes
    for (const cue of ['coin_pickup', 'minigame_win', 'siren_wail', 'ui_confirm']) {
      clock += 1000;
      const before = mock.stats().totalNodes;
      expect(resolveSfxId(cue)).not.toBeNull();
      expect(engine.playSfx(cue)).toBe(true);
      expect(mock.stats().totalNodes).toBeGreaterThan(before);
    }

    // Live codebase scan across engine, content, and minigames (handles ternaries & push/array literals)
    const root = process.cwd();
    const emitRe = /emitSoundSafe\s*\([^,]+,\s*([^,)]+)/g;
    const singleCueRe = /soundCue\s*:\s*([^,\n\}]+)/g;
    const pushCueRe = /soundCues\.push\s*\(([^;]+)\)/g;
    const arrayCueRe = /soundCues\s*:\s*\[([^\]]+)\]/g;
    const strLitRe = /['"]([a-z0-9_]+)['"]/g;
    const extractCueLiterals = (expr: string): string[] => {
      const out: string[] = [];
      if (expr.includes('?')) {
        const afterQ = expr.slice(expr.indexOf('?') + 1);
        for (const q of afterQ.matchAll(strLitRe)) {
          if (q[1]) out.push(q[1]);
        }
      } else {
        for (const q of expr.matchAll(strLitRe)) {
          if (q[1]) out.push(q[1]);
        }
      }
      return out;
    };
    let scannedCueCount = 0;
    const scannedUnique = new Set<string>();
    const unmapped: string[] = [];
    for (const sub of ['engine', 'content', 'minigames']) {
      const dir = join(root, 'src', sub);
      for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
        const src = readFileSync(join(dir, file), 'utf8');
        const checkExpr = (expr: string): void => {
          for (const cue of extractCueLiterals(expr)) {
            scannedCueCount += 1;
            scannedUnique.add(cue);
            if (resolveSfxId(cue) === null) unmapped.push(`${sub}/${file}:${cue}`);
          }
        };
        for (const m of src.matchAll(emitRe)) checkExpr(m[1] ?? '');
        for (const m of src.matchAll(singleCueRe)) checkExpr(m[1] ?? '');
        for (const m of src.matchAll(pushCueRe)) {
          const body = m[1] ?? '';
          for (const obj of body.matchAll(/\{\s*id\s*:\s*([^,\n\}]+)/g)) {
            checkExpr(obj[1] ?? '');
          }
        }
        for (const m of src.matchAll(arrayCueRe)) {
          const body = m[1] ?? '';
          for (const obj of body.matchAll(/\{\s*id\s*:\s*([^,\n\}]+)/g)) {
            checkExpr(obj[1] ?? '');
          }
          if (!body.includes('id')) {
            checkExpr(body);
          }
        }
      }
    }
    expect(scannedCueCount).toBeGreaterThanOrEqual(50);
    expect(scannedUnique.has('siren_wail')).toBe(true);
    expect(scannedUnique.has('ui_confirm')).toBe(true);
    expect(unmapped).toEqual([]);

    // Voice eviction order: 1 low + 11 normal -> high evicts low first and calls stop()
    clock += 5000;
    const lowIds = ['tap'];
    const normalIds = ['door', 'hammer', 'coin', 'buy', 'eat', 'slurp', 'mystery_bad', 'bball_bounce', 'swish', 'brick', 'jump'];
    expect(engine.playSfx(lowIds[0]!)).toBe(true);
    const lowOsc = mock.oscNodes[mock.oscNodes.length - 1]!;
    const lowStopsBefore = lowOsc.stops.length;
    for (const id of normalIds) {
      expect(engine.playSfx(id)).toBe(true);
    }
    expect(engine.getActiveVoiceCount()).toBe(12);
    expect(engine.playSfx('boss_alarm')).toBe(true);
    expect(lowOsc.stops.length).toBeGreaterThan(lowStopsBefore);

    // 12 normal -> high evicts oldest normal and stops it
    clock += 5000;
    const normals = ['door', 'hammer', 'coin', 'buy', 'eat', 'slurp', 'mystery_bad', 'bball_bounce', 'swish', 'brick', 'jump', 'dog_bark'];
    const firstNormOscIdx = mock.oscNodes.length;
    for (const id of normals) {
      expect(engine.playSfx(id)).toBe(true);
    }
    const firstNormOsc = mock.oscNodes[firstNormOscIdx];
    const firstNormStops = firstNormOsc?.stops.length ?? 0;
    expect(engine.playSfx('boss_alarm')).toBe(true);
    if (firstNormOsc) {
      expect(firstNormOsc.stops.length).toBeGreaterThan(firstNormStops);
    }

    // 12 high -> normal returns false
    clock += 5000;
    const highs = ['build_stage', 'fire_siren', 'crit', 'super_effective', 'level_up', 'blackout', 'win_fanfare', 'quest_complete', 'act_complete', 'achievement_chime', 'boss_alarm', 'boss_start'];
    for (const id of highs) {
      expect(engine.playSfx(id)).toBe(true);
    }
    expect(engine.getActiveVoiceCount()).toBe(12);
    expect(engine.playSfx('door')).toBe(false);

    // Drain after 5s
    clock += 5000;
    expect(engine.getActiveVoiceCount()).toBe(0);
    engine.dispose();
  });

  it('validates symmetric arm kinematics, defend arc mirroring, hammer rotation, and rig defect regressions', () => {
    const getHands = (pose: (typeof ALL_RIG_POSES)[number], facing: 'right' | 'left' | 'down', t = 0.4) => {
      const j = computeRigJoints('asher', pose, t, facing);
      const dirSign = facing === 'left' ? -1 : 1;
      const shLx = j.neckX - 5 * dirSign;
      const shLy = j.neckY + 3.5;
      const elbLx = shLx + Math.sin(j.armLAngle) * 9 * dirSign;
      const elbLy = shLy + Math.cos(j.armLAngle) * 9;
      const handLx = elbLx + Math.sin(j.armLAngle + j.armLForeAngle) * 8.5 * dirSign;
      const handLy = elbLy + Math.cos(j.armLAngle + j.armLForeAngle) * 8.5;
      const shRx = j.neckX + 5 * dirSign;
      const shRy = j.neckY + 3.5;
      const elbRx = shRx + Math.sin(j.armRAngle) * 9 * dirSign;
      const elbRy = shRy + Math.cos(j.armRAngle) * 9;
      const handRx = elbRx + Math.sin(j.armRAngle + j.armRForeAngle) * 8.5 * dirSign;
      const handRy = elbRy + Math.cos(j.armRAngle + j.armRForeAngle) * 8.5;
      return { j, shLx, shLy, elbLx, elbLy, handLx, handLy, shRx, shRy, elbRx, elbRy, handRx, handRy };
    };

    // Outward idle (no belly-crossing)
    const idleD = getHands('idle', 'down', 0);
    expect(idleD.handLx).toBeLessThan(idleD.shLx);
    expect(idleD.handRx).toBeGreaterThan(idleD.shRx);

    // Exact symmetric mirror image & 0px reach asymmetry across ALL 11 poses (right vs left)
    for (const pose of ALL_RIG_POSES) {
      for (const t of [0, 0.25, Math.PI / 22, 0.4, 1.1]) {
        const r = getHands(pose, 'right', t);
        const l = getHands(pose, 'left', t);
        expect(l.j.neckX, `${pose}@${t} neckX`).toBeCloseTo(-r.j.neckX, 6);
        expect(l.j.neckY, `${pose}@${t} neckY`).toBeCloseTo(r.j.neckY, 6);
        expect(l.shLx, `${pose}@${t} shLx`).toBeCloseTo(-r.shLx, 6);
        expect(l.shRx, `${pose}@${t} shRx`).toBeCloseTo(-r.shRx, 6);
        expect(l.elbLx, `${pose}@${t} elbLx`).toBeCloseTo(-r.elbLx, 6);
        expect(l.elbRx, `${pose}@${t} elbRx`).toBeCloseTo(-r.elbRx, 6);
        expect(l.handLx, `${pose}@${t} handLx`).toBeCloseTo(-r.handLx, 6);
        expect(l.handRx, `${pose}@${t} handRx`).toBeCloseTo(-r.handRx, 6);
        expect(l.handLy, `${pose}@${t} handLy`).toBeCloseTo(r.handLy, 6);
        expect(l.handRy, `${pose}@${t} handRy`).toBeCloseTo(r.handRy, 6);
        expect(Math.abs(l.handLx) - Math.abs(r.handLx), `${pose}@${t} reachL`).toBeCloseTo(0, 6);
        expect(Math.abs(l.handRx) - Math.abs(r.handRx), `${pose}@${t} reachR`).toBeCloseTo(0, 6);
      }
    }

    // Forward actions point toward facing direction
    for (const pose of ['attack', 'defend', 'eat'] as const) {
      const r = getHands(pose, 'right', 0);
      const l = getHands(pose, 'left', 0);
      expect(r.handRx).toBeGreaterThan(r.shRx);
      expect(l.handRx).toBeLessThan(l.shRx);
    }

    // Hammer impact (sin(t*11) == 1) strikes forward
    const impactT = Math.PI / 22;
    expect(getHands('hammer', 'right', impactT).handRx).toBeGreaterThan(getHands('hammer', 'right', impactT).shRx);
    expect(getHands('hammer', 'left', impactT).handRx).toBeLessThan(getHands('hammer', 'left', impactT).shRx);

    // Symmetric V-poses
    for (const pose of ['jump', 'celebrate', 'hurt'] as const) {
      const h = getHands(pose, 'right', 0.4);
      expect(h.handLx - h.shLx).toBeCloseTo(-(h.handRx - h.shRx), 6);
      expect(h.handLy).toBeCloseTo(h.handRy, 6);
    }

    // Defend shield arc mirroring
    const defR = createMockCanvasContext();
    drawCharacterRig(defR.ctx, { x: 100, y: 100, characterId: 'asher', pose: 'defend', facing: 'right' });
    expect(defR.calls.some((c) => c.op === 'arc' && c.args[2] === 13 && c.args[3] === -1.1 && c.args[4] === 1.1)).toBe(true);
    const defL = createMockCanvasContext();
    drawCharacterRig(defL.ctx, { x: 100, y: 100, characterId: 'asher', pose: 'defend', facing: 'left' });
    expect(
      defL.calls.some(
        (c) =>
          c.op === 'arc' &&
          c.args[2] === 13 &&
          Math.abs((c.args[3] as number) - (Math.PI - 1.1)) < 1e-6 &&
          Math.abs((c.args[4] as number) - (Math.PI + 1.1)) < 1e-6
      )
    ).toBe(true);

    // Hammer prop rotation flips sign by facing
    const hamR = createMockCanvasContext();
    drawCharacterRig(hamR.ctx, { x: 100, y: 100, characterId: 'asher', pose: 'hammer', facing: 'right', timeSec: 0 });
    const hamL = createMockCanvasContext();
    drawCharacterRig(hamL.ctx, { x: 100, y: 100, characterId: 'asher', pose: 'hammer', facing: 'left', timeSec: 0 });
    expect(hamR.calls.some((c) => c.op === 'rotate' && (c.args[0] as number) === -0.6)).toBe(true);
    expect(hamL.calls.some((c) => c.op === 'rotate' && (c.args[0] as number) === 0.6)).toBe(true);

    // T-Rex hitFlash & scaleOverride sanitizer
    const trex = createMockCanvasContext();
    drawCharacterRig(trex.ctx, { x: 100, y: 100, characterId: 'logic_saurus', hitFlash: true, scaleOverride: 2 });
    const nonShadowFills = trex.fillRecords.filter((r) => r.op === 'fill' && !r.fillStyle.startsWith('rgba('));
    expect(nonShadowFills.length).toBeGreaterThan(3);
    for (const f of nonShadowFills) {
      expect(f.fillStyle).toBe('#ffffff');
    }
    expect(trex.calls.some((c) => c.op === 'scale' && c.args[0] === 2 && c.args[1] === 2)).toBe(true);

    for (const badScale of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      const m = createMockCanvasContext();
      drawCharacterRig(m.ctx, { x: 100, y: 100, characterId: 'logic_saurus', scaleOverride: badScale });
      expect(m.nanArgs).toEqual([]);
      expect(m.calls.some((c) => c.op === 'scale' && c.args[1] === CAST_PALETTES['logic_saurus']?.scale)).toBe(true);
    }

    // Barber cape single-draw on facing='up'
    const capeUp = createMockCanvasContext();
    drawCharacterRig(capeUp.ctx, {
      x: 100,
      y: 100,
      characterId: 'asher',
      facing: 'up',
      equippedCosmetics: { outfit: 'cosmetic_outfit_barber_cape' },
      cosmeticCatalog: COSMETICS
    });
    const capeStripes = capeUp.fillRecords.filter((r) => r.op === 'fillRect' && r.args[2] === 2.8 && r.args[3] === 18);
    expect(capeStripes.length).toBe(3); // 1 cape * 3 stripes (not 6!)

    // Propeller rainbow hub center (0, -1)
    const prop = createMockCanvasContext();
    drawCharacterRig(prop.ctx, {
      x: 100,
      y: 100,
      characterId: 'asher',
      equippedCosmetics: { hat: 'cosmetic_hat_propeller_rainbow' },
      cosmeticCatalog: COSMETICS
    });
    expect(prop.calls.some((c) => c.op === 'moveTo' && c.args[0] === 0 && c.args[1] === -1)).toBe(true);

    // Elliot visor suppressed during hitFlash
    const elliotNormal = createMockCanvasContext();
    drawCharacterRig(elliotNormal.ctx, { x: 100, y: 100, characterId: 'elliot', hitFlash: false });
    const elliotFlash = createMockCanvasContext();
    drawCharacterRig(elliotFlash.ctx, { x: 100, y: 100, characterId: 'elliot', hitFlash: true });
    expect(elliotNormal.fillRecords.some((r) => r.fillStyle === 'rgba(56, 189, 248, 0.45)')).toBe(true);
    expect(elliotFlash.fillRecords.some((r) => r.fillStyle === 'rgba(56, 189, 248, 0.45)')).toBe(false);

    // All 8 previously missing NPC accessories produce distinct visuals vs bare palette
    const bare = createMockCanvasContext();
    drawCharacterRig(bare.ctx, { x: 100, y: 100, characterId: 'generic_npc_none', facing: 'down', timeSec: 0 });
    const bareFp = bare.fingerprint();
    const accessoryCast = [
      'companion_taj', // wristband
      'friend_brian', // jersey
      'fugu_chef', // chef_apron
      'home_depot_clerk', // depot_apron
      'burger_judge', // judge_visor
      'slurpee_clerk_north', // slurpee_polo
      'coach_chen', // coach_whistle
      'court_bailiff' // bailiff_robe
    ];
    for (const id of accessoryCast) {
      const m = createMockCanvasContext();
      drawCharacterRig(m.ctx, { x: 100, y: 100, characterId: id, facing: 'down', timeSec: 0 });
      expect(m.nanArgs).toEqual([]);
      expect(m.fingerprint()).not.toBe(bareFp);
    }
  });

  it('verifies zero-clip renderPortrait bounds at 96x96 and 128x128 sweeping timeSec 0..20s', () => {
    const renderer = createRenderer();
    const cases: Array<{ id: string; mood?: 'excited' | 'happy'; eq?: Record<string, string> }> = [
      { id: 'evil_hamburger_part1' },
      { id: 'evil_hamburger_part2' },
      { id: 'supreme_court_1' },
      { id: 'supreme_court_2' },
      { id: 'dog_kylo_finn', mood: 'excited' },
      { id: 'salty_burger_minion' },
      { id: 'asher', mood: 'excited', eq: { hat: 'cosmetic_hat_treehouse_crown' } },
      { id: 'elliot', mood: 'excited', eq: { hat: 'cosmetic_hat_slurpee_dome' } }
    ];
    for (const size of [96, 128] as const) {
      for (const tc of cases) {
        for (let step = 0; step <= 40; step += 1) {
          const t = step * 0.5;
          const m = createMockCanvasContext(size, size);
          m.resetExtents(true);
          renderer.renderPortrait(m.ctx, tc.id, size, size, {
            mood: tc.mood ?? 'happy',
            timeSec: t,
            equippedCosmetics: tc.eq,
            content: GAME_CONTENT
          });
          const ext = m.getExtents();
          expect(m.nanArgs).toEqual([]);
          expect(m.getSaveDepth()).toBe(0);
          expect(ext.minX, `${tc.id}@${size} t=${t} minX`).toBeGreaterThanOrEqual(0);
          expect(ext.maxX, `${tc.id}@${size} t=${t} maxX`).toBeLessThanOrEqual(size);
          expect(ext.minY, `${tc.id}@${size} t=${t} minY`).toBeGreaterThanOrEqual(0);
          expect(ext.maxY, `${tc.id}@${size} t=${t} maxY`).toBeLessThanOrEqual(size);
        }
      }
    }
    renderer.dispose();
  });

  it('verifies treehouse stage gating, bubble clamp, hudOffsetY, shake override, reducedMotion, and NaN/Infinity fuzz suite', () => {
    // Stage 2 bare vs poster/trophy/couch-throw (hasCouch: false)
    const r = createRenderer();
    const bare2 = createInitialState('asher', 1);
    bare2.x = 1000;
    bare2.y = 500;
    bare2.treehouse.stage = 2;
    bare2.treehouse.hasCouch = false;
    const mBare2 = createMockCanvasContext(1440, 900);
    r.renderFrame(mBare2.ctx, bare2, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);

    const dec2 = createInitialState('asher', 1);
    dec2.x = 1000;
    dec2.y = 500;
    dec2.treehouse.stage = 2;
    dec2.treehouse.hasCouch = false;
    dec2.equippedCosmetics = { treehouse_poster: 'cosmetic_poster_space', treehouse_decor: 'cosmetic_decor_a1_trophy' };
    dec2.treehouse.decorIds = ['cosmetic_decor_gold_couch_throw'];
    const mDec2 = createMockCanvasContext(1440, 900);
    r.renderFrame(mDec2.ctx, dec2, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
    expect(mDec2.fingerprint()).toBe(mBare2.fingerprint());

    // Stage 3 with hasCouch renders throw
    const couch3 = createInitialState('asher', 1);
    couch3.x = 1000;
    couch3.y = 500;
    couch3.treehouse.stage = 3;
    couch3.treehouse.hasCouch = true;
    const mBare3 = createMockCanvasContext(1440, 900);
    r.renderFrame(mBare3.ctx, couch3, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
    couch3.treehouse.decorIds = ['cosmetic_decor_gold_couch_throw'];
    const mThrow3 = createMockCanvasContext(1440, 900);
    r.renderFrame(mThrow3.ctx, couch3, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
    expect(mThrow3.fingerprint()).not.toBe(mBare3.fingerprint());

    // Stage 5 renders poster & trophy
    const s5 = createInitialState('asher', 1);
    s5.x = 1000;
    s5.y = 500;
    s5.treehouse.stage = 5;
    const mBare5 = createMockCanvasContext(1440, 900);
    r.renderFrame(mBare5.ctx, s5, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
    s5.equippedCosmetics = { treehouse_poster: 'cosmetic_poster_space', treehouse_decor: 'cosmetic_decor_a1_trophy' };
    const mDec5 = createMockCanvasContext(1440, 900);
    r.renderFrame(mDec5.ctx, s5, GAME_CONTENT, { timeSec: 0.5, snapCamera: true }, 0.016);
    expect(mDec5.fingerprint()).not.toBe(mBare5.fingerprint());

    // Interact bubble top-edge clamp uses unpadded visible bounds
    const bSt = createInitialState('asher', 2);
    bSt.district = 'home';
    bSt.x = 900;
    bSt.y = 20;
    bSt.nearbyZoneId = 'top_test_zone';
    const topContent = {
      ...GAME_CONTENT,
      districts: {
        ...GAME_CONTENT.districts,
        home: {
          ...GAME_CONTENT.districts.home,
          zones: [
            ...GAME_CONTENT.districts.home.zones,
            {
              id: 'top_test_zone',
              district: 'home' as const,
              name: 'Top Edge Zone',
              label: 'Top Test',
              kind: 'park' as const,
              bounds: { x: 860, y: 0, w: 80, h: 40 },
              door: { x: 900, y: 12 },
              interactRadius: 80,
              solid: false,
              actions: []
            }
          ]
        }
      }
    };
    const bMock = createMockCanvasContext(1440, 900);
    r.renderFrame(bMock.ctx, bSt, topContent, { timeSec: 0, snapCamera: true, interactHintLabel: 'Top Test' }, 0.016);
    const unpadded = getVisibleWorldBounds(r.getCamera(), 0);
    const bubbleTranslate = bMock.calls.find(
      (c) => c.op === 'translate' && typeof c.args[1] === 'number' && Math.abs((c.args[1] as number) - (unpadded.y + 28)) < 0.01
    );
    expect(bubbleTranslate).toBeDefined();

    // 390x844 portrait hudOffsetY=34 stays within [0, 1200]
    const mob = createCameraState({ viewW: 390, viewH: 844, worldW: 1800, worldH: 1200, hudOffsetY: 34 });
    stepCameraFollow(mob, 0, -500, 0.016, true);
    expect(screenToWorld(mob, 0, 0).y).toBeGreaterThanOrEqual(-1e-6);
    stepCameraFollow(mob, 0, 5000, 0.016, true);
    expect(screenToWorld(mob, 0, 844).y).toBeLessThanOrEqual(1200 + 1e-6);

    // Weak-long shake overridden by strong-short shake
    triggerCameraShake(mob, 2, 0.8, false);
    triggerCameraShake(mob, 15, 0.1, false);
    expect(mob.shakeMag).toBe(15);
    expect(mob.shakeRemaining).toBeLessThanOrEqual(0.1);

    // Active shake cleared & cosmetic trails skipped under reducedMotion
    r.triggerShake(12, 0.5);
    const rmSt = createInitialState('asher', 3);
    rmSt.equippedCosmetics = { trail: 'cosmetic_trail_sparks' };
    const rmMock = createMockCanvasContext(1280, 720);
    r.renderFrame(rmMock.ctx, rmSt, GAME_CONTENT, { reducedMotion: true, playerSpeed: 220, isMoving: true, timeSec: 1 }, 0.08);
    expect(r.getCamera().shakeMag).toBe(0);
    expect(r.getCamera().shakeRemaining).toBe(0);
    expect(r.getParticleCount()).toBe(0);

    // NaN / Infinity fuzz probes
    const fuzzR = createRenderer({ maxParticles: Number.NaN, maxFloatingTexts: -5 });
    fuzzR.spawnBurst(Number.NaN, Number.POSITIVE_INFINITY, 'fire', Number.NaN);
    fuzzR.spawnFloatingText({ text: 'OK', x: Number.NaN, y: 100, vy: Number.NaN, color: '#fff', scale: Number.NaN, maxLife: 1, life: 5, space: 'screen' });
    expect(fuzzR.getParticleCount()).toBeGreaterThan(0);
    expect(fuzzR.getFloatingTextCount()).toBe(1);

    const fuzzSt = createInitialState('asher', 4);
    fuzzSt.treehouse.stage = Number.NaN;
    fuzzSt.weather = 'golden_hour';
    const fuzzMock = createMockCanvasContext(1280, 720);
    fuzzR.renderFrame(fuzzMock.ctx, fuzzSt, GAME_CONTENT, { timeSec: Number.NaN, snapCamera: true }, 0.016);
    expect(fuzzMock.nanArgs).toEqual([]);
    expect(fuzzMock.textsDrawn.some((t) => t.includes('NaN'))).toBe(false);
    // Verify spawnFloatingText(life: 5, maxLife: 1) actually rendered with positive finite scale
    const okTextCallIdx = fuzzMock.calls.findIndex((c) => c.op === 'fillText' && c.args[0] === 'OK');
    expect(okTextCallIdx).toBeGreaterThanOrEqual(0);
    const okScale = fuzzMock.calls.slice(0, okTextCallIdx).reverse().find((c) => c.op === 'scale');
    expect(okScale).toBeDefined();
    expect(okScale!.args[0] as number).toBeGreaterThan(0);
    expect(Number.isFinite(okScale!.args[0] as number)).toBe(true);

    // Golden hour motes stay >= 0 even when sin(timeSec + i) < 0
    const ghSt = createInitialState('asher', 5);
    ghSt.weather = 'golden_hour';
    const ghMock = createMockCanvasContext(1280, 720);
    fuzzR.renderFrame(ghMock.ctx, ghSt, GAME_CONTENT, { timeSec: 4.7 }, 0.016);
    const moteArcs = ghMock.calls.filter((c) => c.op === 'arc' && c.args[2] === 2.5);
    expect(moteArcs.length).toBe(16);
    for (const a of moteArcs) {
      expect(a.args[1] as number).toBeGreaterThanOrEqual(0);
    }

    // computeSmugPercent fuzz + salty_burger_minion single-bob 0.62 scale + supreme_court_1 narrow clearance
    const bStCourt = makeBattleState('supreme_court_1', 0, 1);
    bStCourt.activeBattle!.enemy.maxHp = Number.NaN;
    bStCourt.activeBattle!.enemy.hp = Number.POSITIVE_INFINITY;
    expect(Number.isFinite(computeSmugPercent(bStCourt.activeBattle!))).toBe(true);

    const saltyMock = createMockCanvasContext(400, 400);
    drawEnemySprite(saltyMock.ctx, 'salty_burger_minion', 200, 200, 0.4, false);
    expect(saltyMock.nanArgs).toEqual([]);
    expect(saltyMock.calls.some((c) => c.op === 'scale' && c.args[0] === 0.62 && c.args[1] === 0.62)).toBe(true);
    const saltyTranslates = saltyMock.calls.filter((c) => c.op === 'translate');
    expect(saltyTranslates.length).toBe(2); // outer (200, 200) + single bob (0, bob)
    expect(saltyTranslates[0]?.args[1]).toBe(200);
    expect(Math.abs(saltyTranslates[1]?.args[1] as number)).toBeCloseTo(Math.abs(Math.sin(0.4 * 1.1 * 3.8) * 7), 4);

    const narrowCourt = createMockCanvasContext(390, 844);
    const cSt = makeBattleState('supreme_court_1', 0, 1);
    fuzzR.renderFrame(narrowCourt.ctx, cSt, GAME_CONTENT, { viewportWidth: 390, viewportHeight: 844, timeSec: 0.5 }, 0.016);
    expect(narrowCourt.nanArgs).toEqual([]);
    const smugIdx = narrowCourt.calls.findIndex((c) => c.op === 'fillText' && c.args[0] === 'SMUG');
    expect(smugIdx).toBeGreaterThanOrEqual(0);
    const smugTranslate = narrowCourt.calls.slice(0, smugIdx).reverse().find((c) => c.op === 'translate');
    expect(smugTranslate).toBeDefined();
    const smugX = smugTranslate!.args[0] as number;
    const smugY = smugTranslate!.args[1] as number;
    expect(smugX).toBeGreaterThanOrEqual(48);
    expect(smugX).toBeLessThanOrEqual(390 - 48);
    expect(smugY).toBeLessThanOrEqual(200);

    // Hex regex rejects 5- and 7-digit hex + drawIcon cap at 256 + backing size cap at 8192
    expect(sanitizeColor('#12345', '#000000')).toBe('#000000');
    expect(sanitizeColor('#1234567', '#000000')).toBe('#000000');
    expect(sanitizeColor('#abcd', '#000000')).toBe('#abcd');
    const bigIcon = createMockCanvasContext(300, 300);
    drawIcon(bigIcon.ctx, 'star', 100, 100, 99999);
    const iconScale = bigIcon.calls.find((c) => c.op === 'scale');
    expect(iconScale?.args[0] as number).toBeCloseTo(256 / 24, 5);
    const bigBacking = computeCanvasBackingSize(100000, 100000, 2);
    expect(bigBacking.width).toBeLessThanOrEqual(MAX_CANVAS_BACKING_PX);
    expect(bigBacking.height).toBeLessThanOrEqual(MAX_CANVAS_BACKING_PX);

    // Dog NaN timeSec + negative phaseOffset + fire_tower reducedMotion
    const dogMock = createMockCanvasContext(200, 200);
    drawDog(dogMock.ctx, { x: Number.NaN, y: Number.NaN, dogId: 'beignet', gait: 'bark', timeSec: Number.NaN });
    expect(dogMock.nanArgs).toEqual([]);
    expect(Number.isFinite(computeDogGaitPose('trot', -5, Number.NaN).fl)).toBe(true);

    const ftSt = createInitialState('asher', 6);
    ftSt.district = 'wilderness';
    ftSt.x = 1200;
    ftSt.y = 300;
    const ftA = createMockCanvasContext(1280, 720);
    const ftB = createMockCanvasContext(1280, 720);
    fuzzR.renderFrame(ftA.ctx, ftSt, GAME_CONTENT, { reducedMotion: true, timeSec: 1.0, snapCamera: true }, 0.016);
    fuzzR.renderFrame(ftB.ctx, ftSt, GAME_CONTENT, { reducedMotion: true, timeSec: 4.5, snapCamera: true }, 0.016);
    const rotCountA = ftA.calls.filter((c) => c.op === 'rotate' && c.args[0] === 0).length;
    const rotCountB = ftB.calls.filter((c) => c.op === 'rotate' && c.args[0] === 0).length;
    expect(rotCountA).toBeGreaterThan(0);
    expect(rotCountA).toBe(rotCountB);

    // DrawEmoteBubble NaN safety
    const emMock = createMockCanvasContext(200, 200);
    drawEmoteBubble(emMock.ctx, Number.NaN, Number.NaN, 'cosmetic_emote_gg', Number.NaN, COSMETICS);
    expect(emMock.nanArgs).toEqual([]);

    r.dispose();
    fuzzR.dispose();
  });
});

describe('M3 Iteration 3 Final Polish Regression Suite', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps evil_hamburger_part2 inside [0, w] on 320x568 and 390x844 including hit flash and peak aura', () => {
    const r = createRenderer();
    for (const [vw, vh] of [
      [320, 568],
      [390, 844]
    ] as const) {
      for (const flash of [null, 'enemy'] as const) {
        for (const t of [0, 0.25, 0.6, 1.2, 2.5, 4.1]) {
          const st = makeBattleState('evil_hamburger_part2', 2, 0.3);
          const m = createMockCanvasContext(vw, vh);
          m.resetExtents(true);
          r.renderFrame(
            m.ctx,
            st,
            GAME_CONTENT,
            { viewportWidth: vw, viewportHeight: vh, timeSec: t, battleFlashTarget: flash, snapCamera: true },
            0.016
          );
          expect(m.nanArgs).toEqual([]);
          // Track exact aura ring screen bounds (arc with radius > 50 and <= 100 in local burger coords)
          const burgerSaveIdx = m.calls.findIndex((c) => c.op === 'arc' && (c.args[2] as number) > 55 && (c.args[2] as number) <= 100);
          expect(burgerSaveIdx).toBeGreaterThanOrEqual(0);
          // Recompute boss bounds directly via drawEnemySprite extents with camera screen transform
          let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
          const stack: Array<typeof mat> = [];
          let minAuraX = Infinity;
          let maxAuraX = -Infinity;
          for (const c of m.calls) {
            if (c.op === 'save') stack.push([...mat] as typeof mat);
            else if (c.op === 'restore') mat = stack.pop() ?? [1, 0, 0, 1, 0, 0];
            else if (c.op === 'setTransform') {
              const a = c.args as number[];
              mat = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!];
            } else if (c.op === 'translate') {
              const [x, y] = c.args as number[];
              mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * x! + mat[2] * y! + mat[4], mat[1] * x! + mat[3] * y! + mat[5]];
            } else if (c.op === 'scale') {
              const [sx, sy] = c.args as number[];
              mat = [mat[0] * sx!, mat[1] * sx!, mat[2] * sy!, mat[3] * sy!, mat[4], mat[5]];
            } else if (c.op === 'arc' && c.args[1] === -40 && (c.args[2] as number) >= 55) {
              const rad = c.args[2] as number;
              const cx = mat[4];
              const rx = Math.abs(mat[0]) * (rad + 2);
              minAuraX = Math.min(minAuraX, cx - rx);
              maxAuraX = Math.max(maxAuraX, cx + rx);
            }
          }
          expect(minAuraX, `burger2@${vw}x${vh} t=${t} flash=${flash} minX`).toBeGreaterThanOrEqual(0);
          expect(maxAuraX, `burger2@${vw}x${vh} t=${t} flash=${flash} maxX`).toBeLessThanOrEqual(vw);
        }
      }
    }
    r.dispose();
  });

  it('clamps drawInteractBubble horizontally inside viewport on 320x568, 390x844, 1440x900, and 2560x1080', () => {
    const r = createRenderer();
    const edgeContent = (edgeX: number) => ({
      ...GAME_CONTENT,
      districts: {
        ...GAME_CONTENT.districts,
        home: {
          ...GAME_CONTENT.districts.home,
          zones: [
            ...GAME_CONTENT.districts.home.zones,
            {
              id: 'edge_clamp_zone',
              district: 'home' as const,
              name: 'Super Long Edge Zone Name',
              label: 'Super Long Edge Label!',
              kind: 'park' as const,
              bounds: { x: edgeX - 20, y: 400, w: 40, h: 40 },
              door: { x: edgeX, y: 420 },
              interactRadius: 80,
              solid: false,
              actions: []
            }
          ]
        }
      }
    });

    for (const [vw, vh] of [
      [320, 568],
      [390, 844],
      [1440, 900],
      [2560, 1080]
    ] as const) {
      for (const edgeX of [0, 1800]) {
        const st = createInitialState('asher', 7);
        st.district = 'home';
        st.x = edgeX;
        st.y = 420;
        st.nearbyZoneId = 'edge_clamp_zone';
        const m = createMockCanvasContext(vw, vh);
        r.renderFrame(
          m.ctx,
          st,
          edgeContent(edgeX),
          { viewportWidth: vw, viewportHeight: vh, timeSec: 0, snapCamera: true, interactHintLabel: 'Super Long Edge!!' },
          0.016
        );
        const cam = r.getCamera();
        const safeLabel = 'Super Long Edge!!'.slice(0, 18);
        const bubbleIdx = m.calls.findIndex((c) => c.op === 'fillText' && c.args[0] === safeLabel);
        expect(bubbleIdx).toBeGreaterThanOrEqual(0);
        const tr = m.calls.slice(0, bubbleIdx).reverse().find((c) => c.op === 'translate');
        expect(tr).toBeDefined();
        const bubbleWorldX = tr!.args[0] as number;
        const halfW = Math.max(76, safeLabel.length * 6.5 + 48) / 2;
        const leftScreen = worldToScreen(cam, bubbleWorldX - halfW, 0).x;
        const rightScreen = worldToScreen(cam, bubbleWorldX + halfW, 0).x;
        expect(leftScreen, `${vw}x${vh} edge=${edgeX} left`).toBeGreaterThanOrEqual(-0.01);
        expect(rightScreen, `${vw}x${vh} edge=${edgeX} right`).toBeLessThanOrEqual(vw + 0.01);
      }
    }
    r.dispose();
  });

  it('guards drawDogToy, drawParticles, drawFloatingTexts, drawCharacterRig, drawTrexRig, hudOffsetY, and negative time wraps', () => {
    // drawDogToy guards
    const toyBad = createMockCanvasContext(200, 200);
    drawDogToy(toyBad.ctx, Number.NaN, 50, Number.POSITIVE_INFINITY, Number.NaN);
    drawDogToy(toyBad.ctx, 50, Number.NEGATIVE_INFINITY, 0.2, 1);
    expect(toyBad.getDrawCount()).toBe(0);
    expect(toyBad.nanArgs).toEqual([]);
    const toyRotBad = createMockCanvasContext(200, 200);
    drawDogToy(toyRotBad.ctx, 60, 60, Number.NaN, Number.POSITIVE_INFINITY);
    expect(toyRotBad.nanArgs).toEqual([]);
    expect(toyRotBad.getDrawCount()).toBeGreaterThan(0);

    // drawParticles guards
    const pMock = createMockCanvasContext(200, 200);
    drawParticles(
      pMock.ctx,
      [
        { x: Number.NaN, y: 10, vx: 0, vy: 0, size: 5, color: '#fff', alpha: 1, life: 1, maxLife: 1, gravity: 0, shape: 'circle', rotation: 0, vRot: 0, space: 'screen' },
        { x: 10, y: 10, vx: 0, vy: 0, size: Number.NaN, color: '#fff', alpha: 1, life: 1, maxLife: 1, gravity: 0, shape: 'circle', rotation: 0, vRot: 0, space: 'screen' },
        { x: 10, y: 10, vx: 0, vy: 0, size: 0, color: '#fff', alpha: 1, life: 1, maxLife: 1, gravity: 0, shape: 'circle', rotation: 0, vRot: 0, space: 'screen' },
        { x: 10, y: 10, vx: 0, vy: 0, size: 5, color: '#fff', alpha: Number.NaN, life: 0.5, maxLife: 1, gravity: 0, shape: 'circle', rotation: Number.POSITIVE_INFINITY, vRot: 0, space: 'screen' },
        { x: 10, y: 10, vx: 0, vy: 0, size: 5, color: '#fff', alpha: 1, life: Number.POSITIVE_INFINITY, maxLife: 1, gravity: 0, shape: 'circle', rotation: 0, vRot: 0, space: 'screen' }
      ],
      'screen'
    );
    expect(pMock.nanArgs).toEqual([]);
    expect(pMock.getSaveDepth()).toBe(0);

    // drawFloatingTexts guards (clamped scale in [0.2, 5])
    const ftMock = createMockCanvasContext(200, 200);
    drawFloatingTexts(
      ftMock.ctx,
      [
        { id: 1, text: 'BAD', x: Number.NaN, y: 10, vy: 0, color: '#fff', scale: 1, life: 1, maxLife: 1, space: 'screen' },
        { id: 2, text: 'INF', x: 10, y: 10, vy: 0, color: '#fff', scale: 1, life: Number.POSITIVE_INFINITY, maxLife: 1, space: 'screen' },
        { id: 3, text: 'HUGE', x: 100, y: 100, vy: 0, color: '#fff', scale: 999, life: 0.5, maxLife: 1, space: 'screen' },
        { id: 4, text: 'TINY', x: 100, y: 120, vy: 0, color: '#fff', scale: 0.001, life: 0.5, maxLife: 1, space: 'screen' }
      ],
      'screen'
    );
    expect(ftMock.nanArgs).toEqual([]);
    expect(ftMock.textsDrawn).not.toContain('BAD');
    expect(ftMock.textsDrawn).not.toContain('INF');
    const scales = ftMock.calls.filter((c) => c.op === 'scale').map((c) => c.args[0] as number);
    expect(scales.every((s) => s >= 0.2 * 0.55 && s <= 5)).toBe(true);

    // drawCharacterRig & drawTrexRig NaN/Infinity x/y guards
    for (const id of ['asher', 'logic_saurus']) {
      const m = createMockCanvasContext(200, 200);
      drawCharacterRig(m.ctx, { x: Number.NaN, y: Number.POSITIVE_INFINITY, characterId: id, timeSec: Number.NaN, label: 'Test' });
      expect(m.nanArgs).toEqual([]);
      expect(m.getSaveDepth()).toBe(0);
    }

    // createCameraState hudOffsetY clamping
    const camHigh = createCameraState({ viewW: 400, viewH: 800, hudOffsetY: 9999 });
    const camLow = createCameraState({ viewW: 400, viewH: 800, hudOffsetY: -9999 });
    expect(camHigh.hudOffsetY).toBe(200);
    expect(camLow.hudOffsetY).toBe(-200);

    // Negative timeSec blink wrap & treehouse LED wrap
    expect(typeof computeRigJoints('asher', 'idle', -100, 'down').blink).toBe('boolean');
    const blinkHit = computeRigJoints('asher', 'idle', -3.8 - 1.5 + 0.02, 'down');
    expect(typeof blinkHit.blink).toBe('boolean');
    let sawBlinkNeg = false;
    for (let i = 0; i < 40; i += 1) {
      if (computeRigJoints('asher', 'idle', -10 + i * 0.1, 'down').blink) sawBlinkNeg = true;
    }
    expect(sawBlinkNeg).toBe(true);

    const r = createRenderer();
    const ledSt = createInitialState('asher', 8);
    ledSt.x = 1000;
    ledSt.y = 500;
    ledSt.treehouse.stage = 9;
    ledSt.treehouse.hasLEDs = true;
    ledSt.equippedCosmetics = { treehouse_led: 'cosmetic_led_rainbow' };
    const ledMock = createMockCanvasContext(1440, 900);
    r.renderFrame(ledMock.ctx, ledSt, GAME_CONTENT, { timeSec: -7.5, snapCamera: true }, 0.016);
    expect(ledMock.nanArgs).toEqual([]);
    const drawOps = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText']);
    const rainbowPalette = getTreehouseLedPalette('cosmetic_led_rainbow', COSMETICS).colors;
    const bulbFillColors: string[] = [];
    let drawIdx = 0;
    for (let i = 0; i < ledMock.calls.length; i += 1) {
      const c = ledMock.calls[i]!;
      if (drawOps.has(c.op)) {
        const prev = ledMock.calls[i - 1];
        if (c.op === 'fill' && prev?.op === 'arc' && prev.args[2] === 3.6) {
          bulbFillColors.push(ledMock.fillRecords[drawIdx]!.fillStyle);
        }
        drawIdx += 1;
      }
    }
    expect(bulbFillColors.length).toBe(10);
    expect(bulbFillColors.every((col) => rainbowPalette.includes(col))).toBe(true);
    expect(new Set(bulbFillColors).size).toBeGreaterThan(1);
    expect(bulbFillColors.some((col) => col !== '#facc15')).toBe(true);
    r.dispose();
  });

  it('covers all 6 Challenger 2 audio failure and cleanup edge cases', () => {
    // 1. unlock() cleans up sfx, bus, and closes ctx when music.setContext throws
    let oscAttempt = 0;
    const throwMock = createMockAudioContext();
    const origCreateOsc = throwMock.ctx.createOscillator.bind(throwMock.ctx);
    (throwMock.ctx as unknown as Record<string, unknown>)['createOscillator'] = () => {
      oscAttempt += 1;
      throw new Error('osc boom on unlock');
    };
    const eng1 = createAudioEngine({ storage: null, audioContextFactory: () => throwMock.ctx });
    eng1.playMusic('home_cozy'); // triggers music.setContext -> startLoopTrack -> createOscillator -> throw!
    expect(eng1.unlock()).toBe(false);
    expect(eng1.isUnlocked()).toBe(false);
    expect(oscAttempt).toBeGreaterThan(0);
    expect(throwMock.getClosedCalls()).toBe(1);
    expect(throwMock.raw.state).toBe('closed');
    (throwMock.ctx as unknown as Record<string, unknown>)['createOscillator'] = origCreateOsc;
    eng1.dispose();

    // 2. unlock() rejects an already-closed AudioContext
    const closedMock = createMockAudioContext();
    closedMock.raw.state = 'closed';
    const engClosed = createAudioEngine({ storage: null, audioContextFactory: () => closedMock.ctx });
    expect(engClosed.unlock()).toBe(false);
    expect(engClosed.isUnlocked()).toBe(false);
    engClosed.dispose();

    // 3. sfx.play() catches mid-synthesis throws, stops partial handles, and skips cooldown/voice commit
    let sfxClock = 1000;
    const sfxMock = createMockAudioContext();
    let sfxOscCount = 0;
    const origSfxOsc = sfxMock.ctx.createOscillator.bind(sfxMock.ctx);
    (sfxMock.ctx as unknown as Record<string, unknown>)['createOscillator'] = () => {
      sfxOscCount += 1;
      if (sfxOscCount === 2) throw new Error('2nd sfx osc boom');
      return origSfxOsc();
    };
    const player = createSfxPlayer({ nowMs: () => sfxClock });
    player.setContext(sfxMock.ctx, sfxMock.ctx.destination);
    // 'win_fanfare' spawns multiple tones sequentially via pitch sequence -> throws on 2nd osc!
    expect(player.play('win_fanfare')).toBe(false);
    expect(player.getActiveVoiceCount()).toBe(0);
    expect(sfxMock.oscNodes[0]?.stops.length).toBeGreaterThan(0); // partial handle stopped!
    // Cooldown must NOT have been consumed; restore and play immediately at same timestamp
    (sfxMock.ctx as unknown as Record<string, unknown>)['createOscillator'] = origSfxOsc;
    expect(player.play('win_fanfare')).toBe(true);
    expect(player.getActiveVoiceCount()).toBe(1);

    // 4. playTone() disconnects filter & env on 2nd osc throw and ignores detunePairCents: NaN
    const uniFail = createMockAudioContext();
    let uCount = 0;
    const origUOsc = uniFail.ctx.createOscillator.bind(uniFail.ctx);
    (uniFail.ctx as unknown as Record<string, unknown>)['createOscillator'] = () => {
      uCount += 1;
      if (uCount === 2) throw new Error('2nd unison boom');
      return origUOsc();
    };
    expect(() =>
      playTone(uniFail.ctx, uniFail.ctx.destination, {
        type: 'sawtooth',
        freq: 220,
        detunePairCents: 10,
        filter: { type: 'lowpass', freq: 1200, q: 1 },
        duration: 0.1,
        gain: 0.2
      })
    ).toThrow('2nd unison boom');
    expect(uniFail.oscNodes[0]?.stops.length).toBeGreaterThan(0);
    expect(uniFail.oscNodes[0]?.disconnected).toBe(1);
    expect(uniFail.filterNodes[0]?.disconnected).toBe(1);
    expect(uniFail.gainNodes[0]?.disconnected).toBe(1);

    const nanDetuneMock = createMockAudioContext();
    playTone(nanDetuneMock.ctx, nanDetuneMock.ctx.destination, {
      type: 'sine',
      freq: 440,
      detunePairCents: Number.NaN,
      duration: 0.1,
      gain: 0.2
    });
    expect(nanDetuneMock.oscNodes.length).toBe(1);

    // 5. music.setContext() disconnects old activeTrackGain when switching contexts
    const m1 = createMockAudioContext();
    const m2 = createMockAudioContext();
    const m1Bus = m1.ctx.createGain();
    const m2Bus = m2.ctx.createGain();
    const mc = createMusicController();
    mc.setContext(m1.ctx, m1Bus);
    mc.play('home_cozy');
    const oldTrackGain = m1.gainNodes[1]!;
    expect(oldTrackGain.disconnected).toBe(0);
    mc.setContext(m2.ctx, m2Bus);
    expect(oldTrackGain.disconnected).toBe(1);
    expect(m2.gainNodes.length).toBeGreaterThan(1);
    mc.dispose();
    expect(vi.getTimerCount()).toBe(0);

    // 6. opts.volume: -Infinity treated as 0 -> returns false and creates zero nodes
    const vMock = createMockAudioContext();
    const vPlayer = createSfxPlayer({ nowMs: () => 1000 });
    vPlayer.setContext(vMock.ctx, vMock.ctx.destination);
    expect(vPlayer.play('coin', { volume: Number.NEGATIVE_INFINITY })).toBe(false);
    expect(vMock.stats().totalNodes).toBe(0);
    expect(vPlayer.getActiveVoiceCount()).toBe(0);
  });
});

describe('M3 Iteration 4 Surgical Fix Regression Suite', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mirrors rendered legs, knees, feet, and shoes exactly across all 11 poses and guards drawNameTag', () => {
    const extractLegsAndShoes = (pose: (typeof ALL_RIG_POSES)[number], facing: 'right' | 'left', t: number) => {
      const m = createMockCanvasContext(400, 400);
      drawCharacterRig(m.ctx, { x: 0, y: 0, characterId: 'asher', pose, facing, timeSec: t });
      type Mat = [number, number, number, number, number, number];
      let mat: Mat = [1, 0, 0, 1, 0, 0];
      const stack: Mat[] = [];
      const tp = (x: number, y: number): [number, number] => [mat[0] * x + mat[2] * y + mat[4], mat[1] * x + mat[3] * y + mat[5]];
      const limbs: Array<[[number, number], [number, number], [number, number]]> = [];
      const shoes: Array<[number, number]> = [];
      let path: Array<[number, number]> = [];
      let ellipseIdx = 0;

      for (const c of m.calls) {
        if (c.op === 'save') stack.push([...mat] as Mat);
        else if (c.op === 'restore') mat = stack.pop() ?? [1, 0, 0, 1, 0, 0];
        else if (c.op === 'translate') {
          const [x, y] = c.args as number[];
          mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * x! + mat[2] * y! + mat[4], mat[1] * x! + mat[3] * y! + mat[5]];
        } else if (c.op === 'scale') {
          const [sx, sy] = c.args as number[];
          mat = [mat[0] * sx!, mat[1] * sx!, mat[2] * sy!, mat[3] * sy!, mat[4], mat[5]];
        } else if (c.op === 'beginPath') {
          path = [];
        } else if (c.op === 'moveTo' || c.op === 'lineTo') {
          path.push(tp(c.args[0] as number, c.args[1] as number));
        } else if (c.op === 'stroke' && path.length === 3 && limbs.length < 4) {
          limbs.push([path[0]!, path[1]!, path[2]!]);
        } else if (c.op === 'ellipse') {
          // ellipse #0 is ground contact shadow; #1 and #2 are left/right shoes
          if (ellipseIdx === 1 || ellipseIdx === 2) {
            shoes.push(tp(c.args[0] as number, c.args[1] as number));
          }
          ellipseIdx += 1;
        }
      }
      // Each leg draws outline + fill stroke consecutively (4 strokes -> indices 0 and 2 are unique legs)
      return { legL: limbs[0]!, legR: limbs[2]!, shoeL: shoes[0]!, shoeR: shoes[1]! };
    };

    for (const pose of ALL_RIG_POSES) {
      for (const t of [0, 0.25, Math.PI / 22, 0.4, 1.1]) {
        const r = extractLegsAndShoes(pose, 'right', t);
        const l = extractLegsAndShoes(pose, 'left', t);
        for (const key of ['legL', 'legR'] as const) {
          for (let pt = 0; pt < 3; pt += 1) {
            expect(Math.abs(l[key][pt]![0] + r[key][pt]![0]), `${pose}@${t} ${key}[${pt}].x`).toBeLessThan(1e-10);
            expect(Math.abs(l[key][pt]![1] - r[key][pt]![1]), `${pose}@${t} ${key}[${pt}].y`).toBeLessThan(1e-10);
          }
        }
        expect(Math.abs(l.shoeL[0] + r.shoeL[0]), `${pose}@${t} shoeL.x`).toBeLessThan(1e-10);
        expect(Math.abs(l.shoeL[1] - r.shoeL[1]), `${pose}@${t} shoeL.y`).toBeLessThan(1e-10);
        expect(Math.abs(l.shoeR[0] + r.shoeR[0]), `${pose}@${t} shoeR.x`).toBeLessThan(1e-10);
        expect(Math.abs(l.shoeR[1] - r.shoeR[1]), `${pose}@${t} shoeR.y`).toBeLessThan(1e-10);
        // Shoe toe points forward relative to foot
        expect(r.shoeL[0]).toBeGreaterThan(r.legL[2][0]);
        expect(l.shoeL[0]).toBeLessThan(l.legL[2][0]);
      }
    }

    // drawNameTag non-finite guard
    const nt = createMockCanvasContext(200, 200);
    drawNameTag(nt.ctx, Number.NaN, 50, 'Asher');
    drawNameTag(nt.ctx, 50, Number.POSITIVE_INFINITY, 'Asher');
    expect(nt.getDrawCount()).toBe(0);
    expect(nt.getSaveDepth()).toBe(0);
    expect(nt.nanArgs).toEqual([]);
  });

  it('clamps drawInteractBubble vertically and horizontally across viewports and touchMode', () => {
    const r = createRenderer();
    const makeEdgeContent = (edgeX: number, edgeY: number) => ({
      ...GAME_CONTENT,
      districts: {
        ...GAME_CONTENT.districts,
        home: {
          ...GAME_CONTENT.districts.home,
          zones: [
            ...GAME_CONTENT.districts.home.zones,
            {
              id: 'corner_clamp_zone',
              district: 'home' as const,
              name: 'Corner Edge Zone',
              label: 'Corner Edge Zone!',
              kind: 'park' as const,
              bounds: { x: edgeX - 10, y: edgeY - 10, w: 20, h: 20 },
              door: { x: edgeX, y: edgeY },
              interactRadius: 80,
              solid: false,
              actions: []
            }
          ]
        }
      }
    });

    const peakTimes = [Math.PI / (2 * 5.2), (3 * Math.PI) / (2 * 5.2)];
    for (const [vw, vh] of [
      [320, 568],
      [390, 844],
      [1280, 720],
      [1440, 900]
    ] as const) {
      for (const touchMode of [false, true]) {
        for (const [ex, ey] of [
          [0, 0],
          [1800, 0],
          [0, 1200],
          [1800, 1200]
        ] as const) {
          for (const t of peakTimes) {
            const st = createInitialState('asher', 7);
            st.district = 'home';
            st.x = ex;
            st.y = ey;
            st.nearbyZoneId = 'corner_clamp_zone';
            const m = createMockCanvasContext(vw, vh);
            const label = 'Corner Edge Zone!!';
            r.renderFrame(
              m.ctx,
              st,
              makeEdgeContent(ex, ey),
              { viewportWidth: vw, viewportHeight: vh, timeSec: t, snapCamera: true, touchMode, interactHintLabel: label },
              0.016
            );
            const cam = r.getCamera();
            const unpadded = getVisibleWorldBounds(cam, 0);
            const bubbleIdx = m.calls.findIndex((c) => c.op === 'fillText' && c.args[0] === label.slice(0, 18));
            expect(bubbleIdx).toBeGreaterThanOrEqual(0);
            const tr = m.calls.slice(0, bubbleIdx).reverse().find((c) => c.op === 'translate');
            expect(tr).toBeDefined();
            const bx = tr!.args[0] as number;
            const by = tr!.args[1] as number;
            const halfW = Math.max(76, label.slice(0, 18).length * 6.5 + 48) / 2;
            expect(bx - halfW - 1.2, `${vw}x${vh} touch=${touchMode} (${ex},${ey}) t=${t} minX`).toBeGreaterThanOrEqual(unpadded.x - 1e-6);
            expect(bx + halfW + 1.2, `${vw}x${vh} touch=${touchMode} (${ex},${ey}) t=${t} maxX`).toBeLessThanOrEqual(
              unpadded.x + unpadded.w + 1e-6
            );
            expect(by - 26 - 1.2, `${vw}x${vh} touch=${touchMode} (${ex},${ey}) t=${t} minY`).toBeGreaterThanOrEqual(unpadded.y - 1e-6);
            expect(by + 7 + 1.85, `${vw}x${vh} touch=${touchMode} (${ex},${ey}) t=${t} maxY`).toBeLessThanOrEqual(
              unpadded.y + unpadded.h + 1e-6
            );
          }
        }
      }
    }
    r.dispose();
  });

  it('prevents Smug-o-Meter and 4-pill overlap in supreme_court_1 and keeps evil_hamburger_part2 shadow inside bounds', () => {
    const r = createRenderer();
    for (const [vw, vh] of [
      [320, 568],
      [360, 640],
      [390, 844],
      [1440, 900]
    ] as const) {
      for (const smugPct of [0, 50, 100]) {
        const st = makeBattleState('supreme_court_1', 0, smugPct / 100);
        st.activeBattle!.enemy.statuses = [
          { id: 'smug', turns: 3 },
          { id: 'burn', turns: 2 },
          { id: 'shielded', turns: 2 },
          { id: 'greased', turns: 1 }
        ];
        const m = createMockCanvasContext(vw, vh);
        r.renderFrame(
          m.ctx,
          st,
          GAME_CONTENT,
          { viewportWidth: vw, viewportHeight: vh, timeSec: 0.4, battleSmugPercent: smugPct, snapCamera: true },
          0.016
        );
        expect(m.nanArgs).toEqual([]);
        const smugIdx = m.calls.findIndex((c) => c.op === 'fillText' && c.args[0] === 'SMUG');
        expect(smugIdx).toBeGreaterThanOrEqual(0);
        let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
        const stack: Array<typeof mat> = [];
        let smugBox = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
        const pillBoxes: Array<{ minX: number; maxX: number; minY: number; maxY: number }> = [];
        for (let i = 0; i < m.calls.length; i += 1) {
          const c = m.calls[i]!;
          if (c.op === 'save') stack.push([...mat] as typeof mat);
          else if (c.op === 'restore') mat = stack.pop() ?? [1, 0, 0, 1, 0, 0];
          else if (c.op === 'setTransform') {
            const a = c.args as number[];
            mat = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!];
          } else if (c.op === 'translate') {
            const [x, y] = c.args as number[];
            mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * x! + mat[2] * y! + mat[4], mat[1] * x! + mat[3] * y! + mat[5]];
          } else if (c.op === 'scale') {
            const [sx, sy] = c.args as number[];
            mat = [mat[0] * sx!, mat[1] * sx!, mat[2] * sy!, mat[3] * sy!, mat[4], mat[5]];
          } else if (i < smugIdx && c.op === 'fillRect' && c.args[0] === -7 && c.args[1] === 26 && c.args[2] === 14 && c.args[3] === 38) {
            const sx = Math.abs(mat[0]);
            const sy = Math.abs(mat[3]);
            const p = smugPct / 100;
            const rad = 18 + p * 30;
            const cx = mat[4];
            const cy = mat[5];
            smugBox = {
              minX: Math.min(cx - 8 * sx, cx - (rad * 0.92 + 2.2) * sx),
              maxX: Math.max(cx + 8 * sx, cx + (rad * 0.92 + 2.2) * sx),
              minY: cy + (20 - 2 * rad - 1) * sy,
              maxY: cy + 65 * sy
            };
          } else if (c.op === 'arc' && c.args[2] === 12) {
            const cx = mat[0] * (c.args[0] as number) + mat[2] * (c.args[1] as number) + mat[4];
            const cy = mat[1] * (c.args[0] as number) + mat[3] * (c.args[1] as number) + mat[5];
            pillBoxes.push({ minX: cx - 12.7, maxX: cx + 12.7, minY: cy - 12.7, maxY: cy + 12.7 });
          }
        }
        expect(smugBox.minX, `smug@${vw}x${vh} ${smugPct}% minX`).toBeGreaterThanOrEqual(4);
        expect(smugBox.maxX, `smug@${vw}x${vh} ${smugPct}% maxX`).toBeLessThanOrEqual(vw - 4);
        expect(smugBox.minY, `smug@${vw}x${vh} ${smugPct}% minY`).toBeGreaterThanOrEqual(4);
        expect(smugBox.maxY, `smug@${vw}x${vh} ${smugPct}% maxY`).toBeLessThanOrEqual(vh - 4);
        expect(pillBoxes.length).toBe(4);
        for (const pb of pillBoxes) {
          const overlaps =
            smugBox.minX < pb.maxX && smugBox.maxX > pb.minX && smugBox.minY < pb.maxY && smugBox.maxY > pb.minY;
          expect(overlaps, `smug@${vw}x${vh} ${smugPct}% overlaps pill`).toBe(false);
        }
      }
    }

    // evil_hamburger_part2 ground shadow & halo ellipse inside [4, w - 4] at 320x568 and degenerate w=120
    for (const [vw, vh] of [
      [320, 568],
      [120, 320]
    ] as const) {
      const st = makeBattleState('evil_hamburger_part2', 1, 0.5);
      const m = createMockCanvasContext(vw, vh);
      renderBattleScene(m.ctx, createCameraState({ viewW: vw, viewH: vh }), st, st.activeBattle!, GAME_CONTENT, {
        timeSec: 0.3,
        reducedMotion: false,
        particles: [],
        floatingTexts: []
      });
      expect(m.nanArgs).toEqual([]);
      const shadowEllipses = m.calls.filter((c) => c.op === 'ellipse' && (c.args[2] as number) > 40);
      expect(shadowEllipses.length).toBeGreaterThanOrEqual(2);
      // Skip player dais ellipse (index 0); verify enemy ground shadow and halo stay inside [4, vw - 4]
      for (const ell of shadowEllipses.slice(1)) {
        const cx = ell.args[0] as number;
        const rx = ell.args[2] as number;
        expect(cx - rx, `burger2@${vw} shadow minX`).toBeGreaterThanOrEqual(4 - 1e-6);
        expect(cx + rx, `burger2@${vw} shadow maxX`).toBeLessThanOrEqual(vw - 4 + 1e-6);
      }
    }
    r.dispose();
  });

  it('survives non-finite enemy, NPC, zone.door, camera mutations, and negative timeSec wraps', () => {
    // drawEnemySprite / drawEvilHamburger non-finite guards
    for (const enemyId of ['evil_hamburger_part1', 'evil_hamburger_part2', 'salty_burger_minion', 'rogue_fries']) {
      const m = createMockCanvasContext(200, 200);
      drawEnemySprite(m.ctx, enemyId, Number.NaN, 50, Number.POSITIVE_INFINITY, false);
      drawEnemySprite(m.ctx, enemyId, 50, Number.NEGATIVE_INFINITY, Number.NaN, true);
      expect(m.getDrawCount()).toBe(0);
      expect(m.getSaveDepth()).toBe(0);
      expect(m.nanArgs).toEqual([]);
    }

    // Mutated camera fields inside applyCameraTransform & clampCameraCenter
    const cam = createCameraState({ viewW: 400, viewH: 600 });
    cam.x = Number.NaN;
    cam.y = Number.POSITIVE_INFINITY;
    cam.zoom = 0;
    cam.dpr = Number.NaN;
    cam.shakeX = Number.NEGATIVE_INFINITY;
    cam.shakeY = Number.NaN;
    cam.viewW = Number.NaN;
    cam.viewH = -5;
    cam.hudOffsetY = 99999;
    const cm = createMockCanvasContext(400, 600);
    applyCameraTransform(cm.ctx, cam);
    expect(cm.nanArgs).toEqual([]);
    const clampedTop = clampCameraCenter(500, -99999, 400, 800, 1, 1800, 1200, 9999);
    const clampedExpected = clampCameraCenter(500, -99999, 400, 800, 1, 1800, 1200, 200);
    expect(clampedTop.y).toBe(clampedExpected.y);

    // Non-finite NPC + zone.door (with runtime w/h) in lighting pass & interact bubble
    const r = createRenderer();
    const badContent = {
      ...GAME_CONTENT,
      districts: {
        ...GAME_CONTENT.districts,
        home: {
          ...GAME_CONTENT.districts.home,
          npcs: [
            ...GAME_CONTENT.districts.home.npcs,
            {
              id: 'bad_npc',
              name: 'Ghost',
              district: 'home' as const,
              x: Number.NaN,
              y: Number.POSITIVE_INFINITY,
              color: '#fff',
              accentColor: '#000',
              role: 'NPC',
              interactRadius: 80,
              dialogLines: ['hi']
            }
          ],
          zones: [
            ...GAME_CONTENT.districts.home.zones,
            {
              id: 'bad_door_zone',
              district: 'home' as const,
              name: 'Bad Door',
              kind: 'park' as const,
              bounds: { x: 400, y: 400, w: 60, h: 60 },
              door: { x: Number.NaN, y: 420, w: Number.POSITIVE_INFINITY, h: Number.NaN } as unknown as { x: number; y: number },
              interactRadius: 80,
              solid: false,
              actions: []
            }
          ]
        }
      }
    };
    const st = createInitialState('asher', 7);
    st.district = 'home';
    st.clockMinutes = 22 * 60; // night -> lampsOn=true
    st.nearbyNpcId = 'bad_npc';
    const bm = createMockCanvasContext(800, 600);
    r.renderFrame(bm.ctx, st, badContent, { timeSec: -12.34, snapCamera: true }, 0.016);
    expect(bm.nanArgs).toEqual([]);
    st.nearbyNpcId = null;
    st.nearbyZoneId = 'bad_door_zone';
    const bm2 = createMockCanvasContext(800, 600);
    r.renderFrame(bm2.ctx, st, badContent, { timeSec: -12.34, snapCamera: true }, 0.016);
    expect(bm2.nanArgs).toEqual([]);

    // Negative timeSec wraps on fall_creek_falls and all non-sunny weather overlays
    for (const weather of ['partly_cloudy', 'golden_hour', 'rain', 'storm'] as const) {
      const wst = createInitialState('asher', 3);
      wst.district = 'wilderness';
      wst.weather = weather;
      wst.x = 600;
      wst.y = 450;
      const wm = createMockCanvasContext(800, 600);
      r.renderFrame(wm.ctx, wst, GAME_CONTENT, { timeSec: -12.34, snapCamera: true }, 0.016);
      expect(wm.nanArgs).toEqual([]);
      if (weather === 'partly_cloudy') {
        const clouds = wm.calls.filter((c) => c.op === 'ellipse' && c.args[2] === 190 && c.args[3] === 58);
        expect(clouds.length).toBe(3);
        expect(clouds.every((c) => (c.args[0] as number) >= -210 && (c.args[0] as number) <= 800 + 210)).toBe(true);
      } else if (weather === 'rain' || weather === 'storm') {
        const moves = wm.calls.filter((c) => c.op === 'moveTo').slice(-20);
        expect(moves.every((c) => (c.args[0] as number) >= -30 && (c.args[1] as number) >= -20)).toBe(true);
      }
    }
    // Check fall_creek_falls foam rect Y >= y + 46 and < y + 196
    const fallsZone = GAME_CONTENT.districts.wilderness.zones.find((z) => z.id === 'fall_creek_falls')!;
    const fst = createInitialState('asher', 3);
    fst.district = 'wilderness';
    fst.x = fallsZone.bounds.x + fallsZone.bounds.w / 2;
    fst.y = fallsZone.bounds.y + fallsZone.bounds.h / 2;
    const fm = createMockCanvasContext(1280, 720);
    r.renderFrame(fm.ctx, fst, GAME_CONTENT, { timeSec: -12.34, snapCamera: true }, 0.016);
    const foamRects = fm.calls.filter((c) => c.op === 'fillRect' && c.args[2] === 10 && c.args[3] === 26);
    expect(foamRects.length).toBe(6);
    for (const fr of foamRects) {
      expect(fr.args[1] as number).toBeGreaterThanOrEqual(fallsZone.bounds.y + 46);
      expect(fr.args[1] as number).toBeLessThan(fallsZone.bounds.y + 196);
    }
    r.dispose();
  });

  it('recovers from closed AudioContext, cleans up partial bus/noise/tone throws, bounds music timers, caps Nyquist, and guards callbacks', () => {
    // 1. Closed-context recovery: running -> closed -> unlock() creates fresh open context
    const ctx1 = createMockAudioContext();
    const ctx2 = createMockAudioContext();
    let created = 0;
    const eng = createAudioEngine({
      storage: null,
      audioContextFactory: () => {
        created += 1;
        return created === 1 ? ctx1.ctx : ctx2.ctx;
      }
    });
    expect(eng.unlock()).toBe(true);
    expect(eng.playSfx('coin')).toBe(true);
    const c1Nodes = ctx1.stats().totalNodes;
    ctx1.raw.state = 'closed';
    expect(eng.unlock()).toBe(true);
    expect(created).toBe(2);
    expect(eng.isUnlocked()).toBe(true);
    const c2Before = ctx2.stats().totalNodes;
    expect(eng.playSfx('buy')).toBe(true);
    expect(ctx2.stats().totalNodes).toBeGreaterThan(c2Before);
    expect(ctx1.stats().totalNodes).toBe(c1Nodes);
    eng.dispose();

    // 2. createAudioBusGraph partial-throw disconnect (#2, #3, masterGain.connect)
    for (const failGainIdx of [2, 3]) {
      const m = createMockAudioContext();
      let gCount = 0;
      const origGain = m.ctx.createGain.bind(m.ctx);
      (m.ctx as unknown as Record<string, unknown>)['createGain'] = () => {
        gCount += 1;
        if (gCount === failGainIdx) throw new Error(`gain ${failGainIdx} boom`);
        return origGain();
      };
      expect(() => createAudioBusGraph(m.ctx, 0.5, 0.7, false)).toThrow(`gain ${failGainIdx} boom`);
      expect(m.gainNodes.length).toBe(failGainIdx - 1);
      expect(m.gainNodes.every((g) => g.disconnected === 1)).toBe(true);
    }
    {
      const m = createMockAudioContext();
      let gCount = 0;
      const origGain = m.ctx.createGain.bind(m.ctx);
      (m.ctx as unknown as Record<string, unknown>)['createGain'] = () => {
        gCount += 1;
        const g = origGain();
        if (gCount === 1) {
          g.connect = () => {
            throw new Error('master connect boom');
          };
        }
        return g;
      };
      expect(() => createAudioBusGraph(m.ctx, 0.5, 0.7, false)).toThrow('master connect boom');
      expect(m.gainNodes.length).toBe(3);
      expect(m.gainNodes.every((g) => g.disconnected === 1)).toBe(true);
      expect(m.compressorNodes.every((c) => c.disconnected === 1)).toBe(true);
    }

    // 3. playNoiseBurst throw disconnects src, filter, and env
    for (const mode of ['filter_connect', 'src_start', 'src_stop'] as const) {
      const m = createMockAudioContext();
      if (mode === 'filter_connect') {
        const origF = m.ctx.createBiquadFilter!.bind(m.ctx);
        (m.ctx as unknown as Record<string, unknown>)['createBiquadFilter'] = () => {
          const f = origF();
          f.connect = () => {
            throw new Error('filter connect boom');
          };
          return f;
        };
      } else {
        const origB = m.ctx.createBufferSource!.bind(m.ctx);
        (m.ctx as unknown as Record<string, unknown>)['createBufferSource'] = () => {
          const b = origB();
          if (mode === 'src_start') {
            b.start = () => {
              throw new Error('src start boom');
            };
          } else {
            b.stop = () => {
              throw new Error('src stop boom');
            };
          }
          return b;
        };
      }
      expect(() =>
        playNoiseBurst(m.ctx, m.ctx.destination, {
          kind: 'white',
          filter: { type: 'lowpass', freq: 1200 },
          duration: 0.1,
          gain: 0.2
        })
      ).toThrow();
      expect(m.bufNodes[0]?.disconnected).toBe(1);
      expect(m.filterNodes[0]?.disconnected).toBe(1);
      expect(m.gainNodes[0]?.disconnected).toBe(1);
    }

    // 4. music.setContext clears ALL timers after rapid crossfades & active victory_fanfare
    const mcCtx1 = createMockAudioContext();
    const mcCtx2 = createMockAudioContext();
    const mcBus1 = mcCtx1.ctx.createGain();
    const mcBus2 = mcCtx2.ctx.createGain();
    const mc = createMusicController();
    mc.setContext(mcCtx1.ctx, mcBus1);
    const tracks = ['home_cozy', 'town_upbeat', 'roadtrip_groove', 'wilderness_breeze', 'boss_synth'] as const;
    for (let i = 0; i < 100; i += 1) {
      mc.play(tracks[i % tracks.length]!);
    }
    expect(mc.getActiveTimerCount()).toBeLessThanOrEqual(2); // 1 scheduler + 1 bounded fade timer
    mc.play('victory_fanfare');
    expect(mc.getActiveTimerCount()).toBeGreaterThan(0);
    mc.setContext(null, null);
    expect(mc.getActiveTimerCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    mc.setContext(mcCtx2.ctx, mcBus2);
    mc.play('home_cozy');
    mc.play('town_upbeat');
    mc.setContext(null, null);
    expect(mc.getActiveTimerCount()).toBe(0);
    mc.dispose();

    // 5. 8kHz Nyquist cap on dog_toy_squeak at pitch=2.0 and detuned playTone
    const nyq = createMockAudioContext({ sampleRate: 8000 });
    const freqs: number[] = [];
    const origOsc = nyq.ctx.createOscillator.bind(nyq.ctx);
    (nyq.ctx as unknown as Record<string, unknown>)['createOscillator'] = () => {
      const o = origOsc();
      const origSet = o.frequency.setValueAtTime.bind(o.frequency);
      const origExp = o.frequency.exponentialRampToValueAtTime.bind(o.frequency);
      const origLin = o.frequency.linearRampToValueAtTime.bind(o.frequency);
      const origDet = o.detune!.setValueAtTime.bind(o.detune!);
      o.frequency.setValueAtTime = (v, t) => {
        freqs.push(v);
        origSet(v, t);
      };
      o.frequency.exponentialRampToValueAtTime = (v, t) => {
        freqs.push(v);
        origExp(v, t);
      };
      o.frequency.linearRampToValueAtTime = (v, t) => {
        freqs.push(v);
        origLin(v, t);
      };
      o.detune!.setValueAtTime = (v, t) => {
        const shifted = o.frequency.value * Math.pow(2, v / 1200);
        freqs.push(shifted);
        origDet(v, t);
      };
      return o;
    };
    const nyqPlayer = createSfxPlayer({ nowMs: () => 1000 });
    nyqPlayer.setContext(nyq.ctx, nyq.ctx.destination);
    expect(nyqPlayer.play('dog_toy_squeak', { pitch: 2.0 })).toBe(true);
    playTone(nyq.ctx, nyq.ctx.destination, {
      type: 'sawtooth',
      freq: 3500,
      detunePairCents: 1200,
      duration: 0.1,
      gain: 0.15
    });
    expect(freqs.length).toBeGreaterThan(0);
    expect(freqs.every((f) => f < 4000)).toBe(true);

    // 6. Direct playTone & playNoiseBurst silent short-circuit for gain: -Infinity and 0
    for (const silentGain of [0, Number.NEGATIVE_INFINITY]) {
      const sm = createMockAudioContext();
      playTone(sm.ctx, sm.ctx.destination, { type: 'sine', freq: 440, duration: 0.1, gain: silentGain });
      playNoiseBurst(sm.ctx, sm.ctx.destination, { kind: 'white', duration: 0.1, gain: silentGain });
      expect(sm.stats().totalNodes).toBe(0);
    }

    // 7. sfx.setContext(null, null) clears activeVoices and throwing SFX at pool-full keeps 12 active voices
    let sClock = 1000;
    const poolMock = createMockAudioContext();
    const poolPlayer = createSfxPlayer({ nowMs: () => sClock });
    poolPlayer.setContext(poolMock.ctx, poolMock.ctx.destination);
    const fillIds = ['door', 'hammer', 'coin', 'buy', 'eat', 'slurp', 'mystery_bad', 'bball_bounce', 'swish', 'brick', 'jump', 'dog_bark'];
    for (const id of fillIds) {
      expect(poolPlayer.play(id)).toBe(true);
    }
    expect(poolPlayer.getActiveVoiceCount()).toBe(MAX_CONCURRENT_SFX_VOICES);
    const origPoolOsc = poolMock.ctx.createOscillator.bind(poolMock.ctx);
    (poolMock.ctx as unknown as Record<string, unknown>)['createOscillator'] = () => {
      throw new Error('pool boom');
    };
    expect(poolPlayer.play('boss_alarm')).toBe(false);
    expect(poolPlayer.getActiveVoiceCount()).toBe(MAX_CONCURRENT_SFX_VOICES);
    (poolMock.ctx as unknown as Record<string, unknown>)['createOscillator'] = origPoolOsc;
    poolPlayer.setContext(null, null);
    expect(poolPlayer.getActiveVoiceCount()).toBe(0);

    // 8. Throwing onSettingsChange callback inside onAudioToggle does not break toggle or corrupt state
    let toggleHandler: ((muted: boolean) => void) | null = null;
    const cbEng = createAudioEngine({
      storage: null,
      audioContextFactory: () => createMockAudioContext().ctx,
      onSettingsChange: () => {
        throw new Error('consumer callback boom');
      }
    });
    cbEng.bindPlatformAudioToggle({
      onAudioToggle: (cb) => {
        toggleHandler = cb;
        return () => {
          toggleHandler = null;
        };
      }
    });
    expect(() => toggleHandler?.(true)).not.toThrow();
    expect(cbEng.isMuted()).toBe(true);
    expect(() => toggleHandler?.(false)).not.toThrow();
    expect(cbEng.isMuted()).toBe(false);
    cbEng.dispose();
  });
});

describe('M3 Audio Micro-Fix Regression Suite', () => {
  it('dispose() guards throwing ctx.state getter, still closes safely, and completes cleanup', () => {
    const m = createMockAudioContext();
    const eng = createAudioEngine({ storage: null, audioContextFactory: () => m.ctx });
    expect(eng.unlock()).toBe(true);
    expect(eng.isUnlocked()).toBe(true);

    Object.defineProperty(m.ctx, 'state', {
      configurable: true,
      get() {
        throw new Error('state getter boom');
      }
    });

    expect(() => eng.dispose()).not.toThrow();
    expect(eng.isUnlocked()).toBe(false);
    expect(m.getClosedCalls()).toBe(1);
    expect(eng.unlock()).toBe(false);

    // Also verify throwing state + throwing close simultaneously never throws or leaves unlocked=true
    const m2 = createMockAudioContext();
    const eng2 = createAudioEngine({ storage: null, audioContextFactory: () => m2.ctx });
    expect(eng2.unlock()).toBe(true);
    Object.defineProperty(m2.ctx, 'state', {
      configurable: true,
      get() {
        throw new Error('state getter boom 2');
      }
    });
    (m2.ctx as unknown as Record<string, unknown>)['close'] = () => {
      throw new Error('close boom 2');
    };
    expect(() => eng2.dispose()).not.toThrow();
    expect(eng2.isUnlocked()).toBe(false);
    expect(eng2.unlock()).toBe(false);
  });

  it('guards throwing and non-finite ctx.currentTime across unlock(), applyBusGains(), and synth helpers', () => {
    // 1. Throwing currentTime from the very beginning (covers createAudioBusGraph + applyBusGains)
    const m = createMockAudioContext();
    Object.defineProperty(m.ctx, 'currentTime', {
      configurable: true,
      get() {
        throw new Error('currentTime getter boom');
      }
    });
    const eng = createAudioEngine({ storage: null, audioContextFactory: () => m.ctx });
    expect(() => eng.unlock()).not.toThrow();
    expect(eng.isUnlocked()).toBe(true);
    expect(() => eng.setMusicVolume(0.4)).not.toThrow();
    expect(() => eng.setSfxVolume(0.6)).not.toThrow();
    expect(() => eng.setMuted(true)).not.toThrow();
    expect(eng.isMuted()).toBe(true);
    expect(eng.getMusicVolume()).toBe(0.4);
    expect(eng.getSfxVolume()).toBe(0.6);
    expect(m.rangeErrors).toEqual([]);
    expect(safeTime(m.ctx)).toBe(0);
    expect(safeTime(m.ctx, 1.25)).toBe(1.25);

    const toneHandle = playTone(m.ctx, m.ctx.destination, { type: 'sine', freq: 440, duration: 0.1, gain: 0.2 });
    expect(() => toneHandle.stop()).not.toThrow();
    const noiseHandle = playNoiseBurst(m.ctx, m.ctx.destination, { kind: 'white', duration: 0.1, gain: 0.2 });
    expect(() => noiseHandle.stop()).not.toThrow();
    expect(() =>
      playPitchSequence(m.ctx, m.ctx.destination, [{ note: 'C5', offsetSec: 0, durSec: 0.08 }], { gain: 0.2 })
    ).not.toThrow();
    expect(m.rangeErrors).toEqual([]);
    eng.dispose();

    // 2. Non-finite and negative currentTime values clamp safely to 0
    for (const badTime of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5]) {
      const bm = createMockAudioContext();
      bm.raw.currentTime = badTime;
      const bEng = createAudioEngine({ storage: null, audioContextFactory: () => bm.ctx });
      expect(safeTime(bm.ctx)).toBe(0);
      expect(bEng.unlock()).toBe(true);
      bEng.setMusicVolume(0.3);
      bEng.setSfxVolume(0.5);
      bEng.setMuted(true);
      expect(bm.rangeErrors).toEqual([]);
      expect(bm.gainNodes.every((g) => g.setCalls.every((c) => c.t === 0))).toBe(true);
      bEng.dispose();
    }
  });

  it('attachFilter() disconnects partially initialized BiquadFilterNode when setup throws', () => {
    for (const failAt of ['freq_set', 'freq_ramp', 'q_set'] as const) {
      for (const target of ['tone', 'noise'] as const) {
        const m = createMockAudioContext();
        const origCreateFilter = m.ctx.createBiquadFilter!.bind(m.ctx);
        (m.ctx as unknown as Record<string, unknown>)['createBiquadFilter'] = () => {
          const f = origCreateFilter();
          if (failAt === 'freq_set') {
            f.frequency.setValueAtTime = () => {
              throw new Error('filter freq set boom');
            };
          } else if (failAt === 'freq_ramp') {
            f.frequency.exponentialRampToValueAtTime = () => {
              throw new Error('filter freq ramp boom');
            };
          } else {
            f.Q.setValueAtTime = () => {
              throw new Error('filter Q set boom');
            };
          }
          return f;
        };

        const filterSpec = { type: 'lowpass' as const, freq: 1200, freqEnd: 400, q: 2 };
        if (target === 'tone') {
          expect(() =>
            playTone(m.ctx, m.ctx.destination, {
              type: 'sawtooth',
              freq: 330,
              duration: 0.1,
              gain: 0.2,
              filter: filterSpec
            })
          ).not.toThrow();
          expect(m.oscNodes.length).toBe(1);
        } else {
          expect(() =>
            playNoiseBurst(m.ctx, m.ctx.destination, {
              kind: 'white',
              duration: 0.1,
              gain: 0.2,
              filter: filterSpec
            })
          ).not.toThrow();
          expect(m.bufNodes.length).toBe(1);
        }

        expect(m.filterNodes.length).toBe(1);
        expect(m.filterNodes[0]?.disconnected).toBe(1);
        // Ensure leaked filter was NOT connected downstream to env
        expect(m.edges.some((e) => e.from.startsWith('filter#'))).toBe(false);
      }
    }
  });

  it('playPitchSequence() short-circuits on explicitly silent gain and silent per-note gainScale', () => {
    const seq = [
      { note: 'C5', offsetSec: 0, durSec: 0.1 },
      { note: 'E5', offsetSec: 0.08, durSec: 0.1 },
      { note: 'G5', offsetSec: 0.16, durSec: 0.12 }
    ];

    for (const silentGain of [0, -0, -0.25, Number.NEGATIVE_INFINITY]) {
      const m = createMockAudioContext();
      m.raw.currentTime = 2.5;
      const handles: Array<{ stopAt: number; stop(when?: number): void }> = [];
      const stopAt = playPitchSequence(m.ctx, m.ctx.destination, seq, {
        gain: silentGain,
        outHandles: handles
      });
      expect(stopAt).toBe(2.5);
      expect(m.stats().totalNodes).toBe(0);
      expect(m.oscNodes.length).toBe(0);
      expect(handles.length).toBe(0);
    }

    // opts.gain: 0 paired with gainScale: Infinity must still short-circuit (no 0 * Infinity -> NaN)
    {
      const m = createMockAudioContext();
      const handles: Array<{ stopAt: number; stop(when?: number): void }> = [];
      const stopAt = playPitchSequence(
        m.ctx,
        m.ctx.destination,
        [{ note: 'A4', offsetSec: 0, durSec: 0.1, gainScale: Number.POSITIVE_INFINITY }],
        { startTime: 1.5, gain: 0, outHandles: handles }
      );
      expect(stopAt).toBe(1.5);
      expect(m.stats().totalNodes).toBe(0);
      expect(handles.length).toBe(0);
    }

    // Per-note gainScale <= 0 or -Infinity skips only the silent notes
    {
      const m = createMockAudioContext();
      const handles: Array<{ stopAt: number; stop(when?: number): void }> = [];
      const stopAt = playPitchSequence(
        m.ctx,
        m.ctx.destination,
        [
          { note: 'C5', offsetSec: 0, durSec: 0.1, gainScale: 0 },
          { note: 'D5', offsetSec: 0.05, durSec: 0.1, gainScale: -1 },
          { note: 'E5', offsetSec: 0.1, durSec: 0.1, gainScale: Number.NEGATIVE_INFINITY },
          { note: 'G5', offsetSec: 0.15, durSec: 0.1, gainScale: 1 }
        ],
        { startTime: 1, gain: 0.25, outHandles: handles }
      );
      expect(m.oscNodes.length).toBe(1);
      expect(handles.length).toBe(1);
      expect(stopAt).toBeGreaterThan(1.15);
    }
  });

  it('sfx and music survive a throwing ctx.currentTime getter across play, tick, crossfade, fanfare, and stop', () => {
    const defineThrowingCurrentTime = (ctx: AudioContextLike, label: string): void => {
      Object.defineProperty(ctx, 'currentTime', {
        configurable: true,
        get() {
          throw new Error(label);
        }
      });
    };

    // SFX player path (src/audio/sfx.ts synthesize)
    const sfxMock = createMockAudioContext();
    defineThrowingCurrentTime(sfxMock.ctx, 'sfx currentTime boom');
    const sfxPlayer = createSfxPlayer({ nowMs: () => 1000 });
    sfxPlayer.setContext(sfxMock.ctx, sfxMock.ctx.destination);
    expect(() => {
      expect(sfxPlayer.play('tap')).toBe(true);
      expect(sfxPlayer.play('coin')).toBe(true);
      expect(sfxPlayer.play('level_up')).toBe(true);
    }).not.toThrow();
    expect(sfxMock.stats().totalNodes).toBeGreaterThan(0);
    expect(sfxMock.rangeErrors).toEqual([]);

    // Music controller paths (startLoopTrack, interval tick, fadeOutAndDisconnect, playVictoryFanfare)
    vi.useFakeTimers();
    try {
      const musicMock = createMockAudioContext();
      defineThrowingCurrentTime(musicMock.ctx, 'music currentTime boom');
      const bus = musicMock.ctx.createGain();
      const mc = createMusicController();
      mc.setContext(musicMock.ctx, bus);

      expect(() => mc.play('home_cozy')).not.toThrow();
      expect(mc.getCurrentTrack()).toBe('home_cozy');
      expect(() => vi.advanceTimersByTime(60)).not.toThrow();
      expect(musicMock.oscNodes.length).toBeGreaterThan(0);

      expect(() => mc.play('victory_fanfare')).not.toThrow();
      expect(mc.getCurrentTrack()).toBe('victory_fanfare');
      expect(() => vi.advanceTimersByTime(120)).not.toThrow();

      expect(() => mc.stop()).not.toThrow();
      expect(() => vi.advanceTimersByTime(120)).not.toThrow();
      expect(mc.getCurrentTrack()).toBeNull();
      expect(musicMock.rangeErrors).toEqual([]);

      mc.dispose();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('M3 Final Closure Regression Suite (M3-R1..R4)', () => {
  type Box = { minX: number; maxX: number; minY: number; maxY: number };

  function boxesOverlap(a: Box, b: Box): boolean {
    return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
  }

  function extractCourtBoxes(calls: MockCall[], smugPct: number): {
    smugBox: Box;
    elBox: Box;
    pillBoxes: Box[];
  } {
    const smugIdx = calls.findIndex((c) => c.op === 'fillText' && c.args[0] === 'SMUG');
    expect(smugIdx).toBeGreaterThanOrEqual(0);
    let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
    const stack: Array<typeof mat> = [];
    let smugBox: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const elBoxes: Box[] = [];
    const pillBoxes: Box[] = [];
    const elScale = 26 / 24;
    for (let i = 0; i < calls.length; i += 1) {
      const c = calls[i]!;
      if (c.op === 'save') stack.push([...mat] as typeof mat);
      else if (c.op === 'restore') mat = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      else if (c.op === 'setTransform') {
        const a = c.args as number[];
        mat = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!];
      } else if (c.op === 'translate') {
        const [x, y] = c.args as number[];
        mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * x! + mat[2] * y! + mat[4], mat[1] * x! + mat[3] * y! + mat[5]];
      } else if (c.op === 'scale') {
        const [sx, sy] = c.args as number[];
        mat = [mat[0] * sx!, mat[1] * sx!, mat[2] * sy!, mat[3] * sy!, mat[4], mat[5]];
        if (Math.abs(sx! - elScale) < 1e-6 && Math.abs(sy! - elScale) < 1e-6) {
          elBoxes.push({
            minX: mat[4] - 13,
            maxX: mat[4] + 13,
            minY: mat[5] - 13,
            maxY: mat[5] + 13
          });
        }
      } else if (i < smugIdx && c.op === 'fillRect' && c.args[0] === -7 && c.args[1] === 26 && c.args[2] === 14 && c.args[3] === 38) {
        const sx = Math.abs(mat[0]);
        const sy = Math.abs(mat[3]);
        const p = smugPct / 100;
        const rad = 18 + p * 30;
        const cx = mat[4];
        const cy = mat[5];
        smugBox = {
          minX: Math.min(cx - 8 * sx, cx - (rad * 0.92 + 2.2) * sx),
          maxX: Math.max(cx + 8 * sx, cx + (rad * 0.92 + 2.2) * sx),
          minY: cy + (20 - 2 * rad - 1) * sy,
          maxY: cy + 65 * sy
        };
      } else if (c.op === 'arc' && c.args[2] === 12) {
        const cx = mat[0] * (c.args[0] as number) + mat[2] * (c.args[1] as number) + mat[4];
        const cy = mat[1] * (c.args[0] as number) + mat[3] * (c.args[1] as number) + mat[5];
        pillBoxes.push({ minX: cx - 12.7, maxX: cx + 12.7, minY: cy - 12.7, maxY: cy + 12.7 });
      }
    }
    expect(elBoxes.length).toBe(1);
    return { smugBox, elBox: elBoxes[0]!, pillBoxes };
  }

  it('M3-R1 & M3-R2: prevents Smug-o-Meter, element badge, and pill overlaps across w=320..1920 and short narrow viewports', () => {
    const r = createRenderer();
    const viewports: Array<readonly [number, number]> = [];
    for (let w = 320; w <= 1920; w += 20) {
      viewports.push([w, 720]);
    }
    viewports.push(
      [320, 420],
      [320, 380],
      [320, 568],
      [390, 844],
      [540, 420],
      [540, 720],
      [600, 500],
      [600, 720],
      [680, 720],
      [1280, 400],
      [1440, 900]
    );

    const statusSets = [
      [{ id: 'smug', turns: 3 }],
      [
        { id: 'smug', turns: 3 },
        { id: 'burn', turns: 2 },
        { id: 'shielded', turns: 2 },
        { id: 'greased', turns: 1 }
      ]
    ] as const;

    for (const bossId of ['supreme_court_1', 'supreme_court_2'] as const) {
      for (const [vw, vh] of viewports) {
        const stageH = Math.round(vh * 0.68);
        for (const smugPct of [0, 100]) {
          for (const statuses of statusSets) {
            const label = `${bossId}@${vw}x${vh} smug=${smugPct} s=${statuses.length}`;
            const st = makeBattleState(bossId, 0, smugPct / 100);
            st.activeBattle!.enemy.statuses = statuses.map((s) => ({ ...s }));
            st.activeBattle!.player.statuses = statuses.map((s) => ({ ...s }));
            const m = createMockCanvasContext(vw, vh);
            r.renderFrame(
              m.ctx,
              st,
              GAME_CONTENT,
              { viewportWidth: vw, viewportHeight: vh, timeSec: 0.4, battleSmugPercent: smugPct, snapCamera: true },
              0.016
            );
            expect(m.nanArgs, label).toEqual([]);
            const { smugBox, elBox, pillBoxes } = extractCourtBoxes(m.calls, smugPct);
            expect(pillBoxes.length, label).toBe(statuses.length * 2);

            expect(smugBox.minX, `${label} smug.minX`).toBeGreaterThanOrEqual(4 - 1e-6);
            expect(smugBox.maxX, `${label} smug.maxX`).toBeLessThanOrEqual(vw - 4 + 1e-6);
            expect(smugBox.minY, `${label} smug.minY`).toBeGreaterThanOrEqual(4 - 1e-6);
            expect(smugBox.maxY, `${label} smug.maxY`).toBeLessThanOrEqual(stageH - 4 + 1e-6);

            expect(elBox.minX, `${label} el.minX`).toBeGreaterThanOrEqual(4 - 1e-6);
            expect(elBox.maxX, `${label} el.maxX`).toBeLessThanOrEqual(vw - 4 + 1e-6);
            expect(elBox.minY, `${label} el.minY`).toBeGreaterThanOrEqual(4 - 1e-6);
            expect(elBox.maxY, `${label} el.maxY`).toBeLessThanOrEqual(stageH - 4 + 1e-6);

            expect(boxesOverlap(smugBox, elBox), `${label} smug vs el`).toBe(false);
            for (let i = 0; i < pillBoxes.length; i += 1) {
              const pb = pillBoxes[i]!;
              expect(boxesOverlap(smugBox, pb), `${label} smug vs pill[${i}]`).toBe(false);
              expect(boxesOverlap(elBox, pb), `${label} el vs pill[${i}]`).toBe(false);
            }
          }
        }
      }
    }
    r.dispose();
  });

  it('M3-R3: sanitizes non-finite and non-positive district dimensions in renderFrame and renderWorldScene', () => {
    const r = createRenderer();
    const badDims = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -500];
    for (const field of ['width', 'height'] as const) {
      for (const badVal of badDims) {
        const st = createInitialState('asher', 4);
        st.district = 'home';
        st.clockMinutes = 22 * 60; // evening lighting ensures drawLightingPass fillRect runs
        const baseDistrict = GAME_CONTENT.districts.home;
        const badContent = {
          ...GAME_CONTENT,
          districts: {
            ...GAME_CONTENT.districts,
            home: {
              ...baseDistrict,
              [field]: badVal
            }
          }
        };

        const mFrame = createMockCanvasContext(1280, 720);
        r.renderFrame(
          mFrame.ctx,
          st,
          badContent,
          { viewportWidth: 1280, viewportHeight: 720, timeSec: 1.2, snapCamera: true },
          0.016
        );
        expect(mFrame.nanArgs, `renderFrame district.${field}=${String(badVal)}`).toEqual([]);

        const mDirect = createMockCanvasContext(1280, 720);
        renderWorldScene(mDirect.ctx, createCameraState({ viewW: 1280, viewH: 720 }), st, badContent, {
          timeSec: 1.2,
          isMoving: false,
          playerSpeed: 0,
          activePose: null,
          activeEmote: null,
          touchMode: false,
          dialogOpen: false,
          reducedMotion: false,
          showDebugHitboxes: false,
          interactHintLabel: null,
          particles: [],
          floatingTexts: []
        });
        expect(mDirect.nanArgs, `renderWorldScene district.${field}=${String(badVal)}`).toEqual([]);
      }
    }
    r.dispose();
  });

  it('M3-R4: scales effective DPR uniformly when backing dimensions hit MAX_CANVAS_BACKING_PX', () => {
    const ultra = computeCanvasBackingSize(5000, 3000, 2);
    expect(ultra.width).toBeLessThanOrEqual(MAX_CANVAS_BACKING_PX);
    expect(ultra.height).toBeLessThanOrEqual(MAX_CANVAS_BACKING_PX);
    const ratioX = ultra.width / 5000;
    const ratioY = ultra.height / 3000;
    expect(Math.abs(ratioX - ultra.dpr)).toBeLessThan(1e-3);
    expect(Math.abs(ratioY - ultra.dpr)).toBeLessThan(1e-3);
    expect(Math.abs(ratioX - ratioY)).toBeLessThan(1e-3);

    const huge = computeCanvasBackingSize(100000, 100000, 2);
    expect(huge.width).toBe(MAX_CANVAS_BACKING_PX);
    expect(huge.height).toBe(MAX_CANVAS_BACKING_PX);
    expect(huge.dpr).toBe(1);

    // Standard viewports remain unchanged
    expect(computeCanvasBackingSize(320, 568, 1)).toEqual({ width: 320, height: 568, dpr: 1, cssW: 320, cssH: 568 });
    expect(computeCanvasBackingSize(320, 568, 2)).toEqual({ width: 640, height: 1136, dpr: 2, cssW: 320, cssH: 568 });
    expect(computeCanvasBackingSize(320, 568, 3)).toEqual({ width: 640, height: 1136, dpr: 2, cssW: 320, cssH: 568 });
    expect(computeCanvasBackingSize(1440, 900, 2)).toEqual({ width: 2880, height: 1800, dpr: 2, cssW: 1440, cssH: 900 });
    expect(computeCanvasBackingSize(Number.NaN, 0, Number.POSITIVE_INFINITY)).toEqual({
      width: 320,
      height: 1,
      dpr: 1,
      cssW: 320,
      cssH: 1
    });
  });
});
