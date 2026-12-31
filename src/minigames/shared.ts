import { createRng, type SeededRng } from '../engine/rng';
import { getMinigameFirstClearCoinEvent } from '../engine/shaniCoins';
import type {
  CharacterId,
  MinigameResult,
  SoundCue,
  StatKey
} from '../engine/types';
import type { MinigameContext, MinigameInputState } from './types';

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;
export const MAX_STEPS_PER_UPDATE = 6;
export const ACC_EPS = 1e-9;

const UNSAFE_KEYS = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
  'tostring',
  'valueof',
  'hasownproperty',
  'tolocalestring',
  'isprototypeof',
  'propertyisenumerable',
  '__definegetter__',
  '__definesetter__',
  '__lookupgetter__',
  '__lookupsetter__'
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
const BIDI_OR_FORMAT_RE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;

const ALLOWED_STAT_KEYS = new Set<StatKey>([
  'energy',
  'maxEnergy',
  'fun',
  'intel',
  'strength',
  'crafting',
  'dollars',
  'xp'
]);

export interface FixedStepClock {
  accumulator: number;
  tickCount: number;
  elapsedSec: number;
}

export function createFixedStepClock(): FixedStepClock {
  return { accumulator: 0, tickCount: 0, elapsedSec: 0 };
}

/**
 * Advances simulation strictly on FIXED_DT (60 Hz) ticks.
 * Clamps NaN/Infinity/negative/large spike frame deltas so physics and timers
 * match identically across 60 Hz and 120 Hz frame pacing.
 */
export function advanceFixedStep(
  clock: FixedStepClock,
  rawDt: number,
  stepFn: (dt: number) => void
): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) {
    return 0;
  }
  const dt = Math.min(rawDt, MAX_FRAME_DT);
  clock.accumulator += dt;
  let steps = 0;
  while (clock.accumulator + ACC_EPS >= FIXED_DT && steps < MAX_STEPS_PER_UPDATE) {
    clock.accumulator = Math.max(0, clock.accumulator - FIXED_DT);
    clock.tickCount += 1;
    clock.elapsedSec = clock.tickCount * FIXED_DT;
    stepFn(FIXED_DT);
    steps += 1;
  }
  if (steps >= MAX_STEPS_PER_UPDATE && clock.accumulator > FIXED_DT) {
    clock.accumulator = FIXED_DT;
  }
  return steps;
}

export interface InputLatch {
  actionJustPressed: boolean;
  secondaryJustPressed: boolean;
  pointerJustDown: boolean;
  prevPointerDown: boolean;
}

export function createInputLatch(): InputLatch {
  return {
    actionJustPressed: false,
    secondaryJustPressed: false,
    pointerJustDown: false,
    prevPointerDown: false
  };
}

export function latchInputEdges(latch: InputLatch, input: MinigameInputState): void {
  if (input.actionJustPressed) {
    latch.actionJustPressed = true;
  }
  if (input.secondaryJustPressed) {
    latch.secondaryJustPressed = true;
  }
  const pDown = Boolean(input.pointerDown);
  if (pDown && !latch.prevPointerDown) {
    latch.pointerJustDown = true;
  }
  latch.prevPointerDown = pDown;
}

export function consumeLatchedEdges(latch: InputLatch): {
  actionJustPressed: boolean;
  secondaryJustPressed: boolean;
  pointerJustDown: boolean;
} {
  const out = {
    actionJustPressed: latch.actionJustPressed,
    secondaryJustPressed: latch.secondaryJustPressed,
    pointerJustDown: latch.pointerJustDown
  };
  latch.actionJustPressed = false;
  latch.secondaryJustPressed = false;
  latch.pointerJustDown = false;
  return out;
}

export interface HeldRepeatTracker {
  activeDir: -1 | 0 | 1;
  holdSec: number;
  repeatAccum: number;
  prevNeg: boolean;
  prevPos: boolean;
  pendingDir: -1 | 0 | 1;
}

export function createHeldRepeatTracker(): HeldRepeatTracker {
  return {
    activeDir: 0,
    holdSec: 0,
    repeatAccum: 0,
    prevNeg: false,
    prevPos: false,
    pendingDir: 0
  };
}

export function resetHeldRepeatTracker(tracker: HeldRepeatTracker): void {
  tracker.activeDir = 0;
  tracker.holdSec = 0;
  tracker.repeatAccum = 0;
  tracker.prevNeg = false;
  tracker.prevPos = false;
  tracker.pendingDir = 0;
}

/**
 * Latches directional press edges so brief 1-2 frame taps at 120Hz/144Hz
 * are never dropped before the next FIXED_DT step.
 */
export function latchHeldRepeat(
  tracker: HeldRepeatTracker,
  negHeld: boolean,
  posHeld: boolean
): void {
  const negEdge = negHeld && !tracker.prevNeg;
  const posEdge = posHeld && !tracker.prevPos;
  if (negEdge && !posEdge) {
    tracker.pendingDir = -1;
  } else if (posEdge && !negEdge) {
    tracker.pendingDir = 1;
  }
  tracker.prevNeg = negHeld;
  tracker.prevPos = posHeld;
}

/**
 * Steps held directional navigation strictly on fixed dt.
 * Fires immediately on edge press, waits `delay` seconds, then repeats every `interval` seconds.
 * Zero state mutation occurs when dt <= 0 or non-finite.
 */
export function stepHeldRepeat(
  tracker: HeldRepeatTracker,
  negHeld: boolean,
  posHeld: boolean,
  dt: number,
  delay = 0.28,
  interval = 0.11
): -1 | 0 | 1 {
  if (!Number.isFinite(dt) || dt <= 0) {
    return 0;
  }
  const safeDelay = Number.isFinite(delay) && delay > 0 ? delay : 0.28;
  const safeInterval = Number.isFinite(interval) && interval > 0 ? interval : 0.11;
  const dir: -1 | 0 | 1 = negHeld && !posHeld ? -1 : posHeld && !negHeld ? 1 : 0;

  if (tracker.pendingDir !== 0 && dir === 0) {
    const fired = tracker.pendingDir;
    tracker.pendingDir = 0;
    tracker.activeDir = 0;
    tracker.holdSec = 0;
    tracker.repeatAccum = 0;
    return fired;
  }

  if (dir === 0) {
    tracker.pendingDir = 0;
    tracker.activeDir = 0;
    tracker.holdSec = 0;
    tracker.repeatAccum = 0;
    return 0;
  }

  if (dir !== tracker.activeDir) {
    tracker.pendingDir = 0;
    tracker.activeDir = dir;
    tracker.holdSec = 0;
    tracker.repeatAccum = 0;
    return dir;
  }

  tracker.pendingDir = 0;

  if (tracker.holdSec < safeDelay) {
    tracker.holdSec += dt;
    if (tracker.holdSec + ACC_EPS >= safeDelay) {
      tracker.repeatAccum = Math.max(0, tracker.holdSec - safeDelay);
      tracker.holdSec = safeDelay;
      return dir;
    }
    return 0;
  }

  tracker.repeatAccum += dt;
  if (tracker.repeatAccum + ACC_EPS >= safeInterval) {
    tracker.repeatAccum = Math.max(0, tracker.repeatAccum - safeInterval);
    return dir;
  }
  return 0;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function safeInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.round(clamp(value, min, max));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export function isSafeKey(key: unknown): key is string {
  return typeof key === 'string' && key.length > 0 && !UNSAFE_KEYS.has(key.toLowerCase());
}

function safeDescribe(val: unknown): string {
  try {
    return String(val);
  } catch (_err) {
    return '[unprintable]';
  }
}

export function ensureRng(rng?: SeededRng, fallbackSeed = 'minigame_default'): SeededRng {
  if (rng && typeof rng.next === 'function' && typeof rng.nextInt === 'function') {
    return rng;
  }
  return createRng(fallbackSeed);
}

export function isTouchMode(ctx: MinigameContext | null): boolean {
  if (!ctx?.meta) return false;
  return ctx.meta['touch'] === true || ctx.meta['inputMode'] === 'touch';
}

export function getControlPrompt(
  ctx: MinigameContext | null,
  desktopPrompt: string,
  touchPrompt: string
): string {
  return isTouchMode(ctx) ? touchPrompt : desktopPrompt;
}

export interface ViewportLayout {
  width: number;
  height: number;
  logicalW: number;
  logicalH: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function computeViewportLayout(
  width: number,
  height: number,
  logicalW: number,
  logicalH: number
): ViewportLayout {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1;
  const safeH = Number.isFinite(height) && height > 0 ? height : 1;
  const safeLW = Number.isFinite(logicalW) && logicalW > 0 ? logicalW : 900;
  const safeLH = Number.isFinite(logicalH) && logicalH > 0 ? logicalH : 540;
  const scale = Math.min(safeW / safeLW, safeH / safeLH);
  const offsetX = (safeW - safeLW * scale) * 0.5;
  const offsetY = (safeH - safeLH * scale) * 0.5;
  return {
    width: safeW,
    height: safeH,
    logicalW: safeLW,
    logicalH: safeLH,
    scale,
    offsetX,
    offsetY
  };
}

export function screenToLogical(
  px: number | undefined,
  py: number | undefined,
  layout: ViewportLayout
): { x: number; y: number } | null {
  if (px === undefined || py === undefined || !Number.isFinite(px) || !Number.isFinite(py)) {
    return null;
  }
  if (
    !Number.isFinite(layout.scale) ||
    layout.scale <= 0 ||
    !Number.isFinite(layout.offsetX) ||
    !Number.isFinite(layout.offsetY)
  ) {
    return null;
  }
  return {
    x: (px - layout.offsetX) / layout.scale,
    y: (py - layout.offsetY) / layout.scale
  };
}

export function isPointInRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
}

export interface BuildMinigameResultOptions {
  minigameId: string;
  completed: boolean;
  score: number;
  statRewards?: Partial<Record<StatKey, number>>;
  itemsAwarded?: Record<string, number>;
  minutesSpent?: number;
  unlockedFlag?: string;
  summaryText: string;
  soundCues?: readonly SoundCue[];
}

export function buildMinigameResult(opts: BuildMinigameResultOptions): MinigameResult {
  if (
    typeof opts.minigameId !== 'string' ||
    opts.minigameId.length === 0 ||
    opts.minigameId.length > 64 ||
    BIDI_OR_FORMAT_RE.test(opts.minigameId) ||
    !SAFE_ID_RE.test(opts.minigameId) ||
    !isSafeKey(opts.minigameId)
  ) {
    throw new Error(`Unsafe minigameId rejected: ${safeDescribe(opts.minigameId)}`);
  }
  const safeScore = safeInt(opts.score, 0, 1_000_000);
  const statRewards: Partial<Record<StatKey, number>> = {};
  if (opts.statRewards && typeof opts.statRewards === 'object') {
    for (const k of Object.keys(opts.statRewards)) {
      if (!ALLOWED_STAT_KEYS.has(k as StatKey)) continue;
      const desc = Object.getOwnPropertyDescriptor(opts.statRewards, k);
      if (!desc || !('value' in desc) || typeof desc.value !== 'number' || !Number.isFinite(desc.value)) {
        continue;
      }
      const rounded = Math.round(clamp(desc.value, -500, 10000));
      if (rounded !== 0) {
        statRewards[k as StatKey] = rounded;
      }
    }
  }

  let itemsAwarded: Record<string, number> | undefined;
  if (opts.itemsAwarded && typeof opts.itemsAwarded === 'object') {
    const clean: Record<string, number> = {};
    for (const itemId of Object.keys(opts.itemsAwarded)) {
      if (!isSafeKey(itemId) || itemId.length > 64 || !SAFE_ID_RE.test(itemId)) continue;
      const desc = Object.getOwnPropertyDescriptor(opts.itemsAwarded, itemId);
      if (!desc || !('value' in desc) || typeof desc.value !== 'number' || !Number.isFinite(desc.value) || desc.value < 1) {
        continue;
      }
      const qty = Math.min(99, Math.floor(desc.value));
      if (Number.isSafeInteger(qty) && qty >= 1) {
        clean[itemId] = qty;
      }
    }
    if (Object.keys(clean).length > 0) {
      itemsAwarded = clean;
    }
  }

  const soundCues: SoundCue[] = [];
  if (opts.soundCues) {
    for (const cue of opts.soundCues) {
      if (cue && typeof cue.id === 'string' && cue.id.length > 0) {
        soundCues.push({
          id: cue.id,
          ...(typeof cue.volume === 'number' && Number.isFinite(cue.volume)
            ? { volume: clamp(cue.volume, 0, 2) }
            : {}),
          ...(typeof cue.pitch === 'number' && Number.isFinite(cue.pitch)
            ? { pitch: clamp(cue.pitch, 0.25, 4) }
            : {})
        });
      }
    }
  }

  const result: MinigameResult = {
    minigameId: opts.minigameId,
    completed: Boolean(opts.completed),
    score: safeScore,
    statRewards,
    summaryText: opts.summaryText,
    soundCues
  };

  if (itemsAwarded) {
    result.itemsAwarded = itemsAwarded;
  }
  if (typeof opts.minutesSpent === 'number' && Number.isFinite(opts.minutesSpent) && opts.minutesSpent >= 0) {
    result.minutesSpent = Math.round(Math.min(1440, opts.minutesSpent));
  }
  if (
    opts.unlockedFlag &&
    isSafeKey(opts.unlockedFlag) &&
    opts.unlockedFlag.length <= 64 &&
    !BIDI_OR_FORMAT_RE.test(opts.unlockedFlag) &&
    SAFE_ID_RE.test(opts.unlockedFlag)
  ) {
    result.unlockedFlag = opts.unlockedFlag;
  }
  if (opts.completed) {
    result.coinEvent = getMinigameFirstClearCoinEvent(opts.minigameId);
  }
  return result;
}

export function emitSoundSafe(ctx: MinigameContext | null, id: string, volume?: number, pitch?: number): void {
  if (!ctx) return;
  const cue: SoundCue = { id };
  if (typeof volume === 'number' && Number.isFinite(volume)) cue.volume = clamp(volume, 0, 2);
  if (typeof pitch === 'number' && Number.isFinite(pitch)) cue.pitch = clamp(pitch, 0.25, 4);
  ctx.emitSound(cue);
}

// --- Pure Canvas2D Vector Primitives (zero hollow Unicode glyphs, mock-safe) ---

export function isRenderableCanvas(width: number, height: number): boolean {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill?: string | CanvasGradient,
  stroke?: string,
  lineWidth = 2
): void {
  const sx = Number.isFinite(x) ? x : 0;
  const sy = Number.isFinite(y) ? y : 0;
  const sw = Number.isFinite(w) ? w : 0;
  const sh = Number.isFinite(h) ? h : 0;
  if (sw <= 0 || sh <= 0) return;
  const sr = Number.isFinite(radius) ? radius : 0;
  const r = Math.min(Math.max(0, sr), sw * 0.5, sh * 0.5);
  const sLineWidth = Number.isFinite(lineWidth) && lineWidth >= 0 ? lineWidth : 2;
  ctx.beginPath();
  ctx.moveTo(sx + r, sy);
  ctx.lineTo(sx + sw - r, sy);
  ctx.quadraticCurveTo(sx + sw, sy, sx + sw, sy + r);
  ctx.lineTo(sx + sw, sy + sh - r);
  ctx.quadraticCurveTo(sx + sw, sy + sh, sx + sw - r, sy + sh);
  ctx.lineTo(sx + r, sy + sh);
  ctx.quadraticCurveTo(sx, sy + sh, sx, sy + sh - r);
  ctx.lineTo(sx, sy + r);
  ctx.quadraticCurveTo(sx, sy, sx + r, sy);
  ctx.closePath();
  if (fill !== undefined) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke !== undefined) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = sLineWidth;
    ctx.stroke();
  }
}

export function drawVectorStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  fill: string,
  stroke?: string
): void {
  const count = Math.max(3, Math.floor(points));
  ctx.beginPath();
  for (let i = 0; i < count * 2; i += 1) {
    const angle = (Math.PI * i) / count - Math.PI * 0.5;
    const rad = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * rad;
    const py = cy + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

export function drawVectorCheck(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  lineWidth = 3
): void {
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.45, cy + size * 0.02);
  ctx.lineTo(cx - size * 0.1, cy + size * 0.36);
  ctx.lineTo(cx + size * 0.48, cy - size * 0.34);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function drawVectorCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  lineWidth = 3
): void {
  const half = size * 0.38;
  ctx.beginPath();
  ctx.moveTo(cx - half, cy - half);
  ctx.lineTo(cx + half, cy + half);
  ctx.moveTo(cx + half, cy - half);
  ctx.lineTo(cx - half, cy + half);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function drawVectorHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  stroke?: string
): void {
  const s = Math.max(2, size * 0.5);
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.35, cy + s * 0.1, cx - s * 1.1, cy - s * 1.05, cx, cy - s * 0.25);
  ctx.bezierCurveTo(cx + s * 1.1, cy - s * 1.05, cx + s * 1.35, cy + s * 0.1, cx, cy + s * 0.85);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

export function drawVectorBone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  length: number,
  angle: number,
  fill: string,
  stroke = '#78350f'
): void {
  const half = length * 0.5;
  const knobR = Math.max(3, length * 0.18);
  const shaftH = Math.max(4, length * 0.22);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8;

  ctx.fillRect(-half + knobR * 0.4, -shaftH * 0.5, length - knobR * 0.8, shaftH);
  const knobs: readonly [number, number][] = [
    [-half + knobR * 0.5, -shaftH * 0.55],
    [-half + knobR * 0.5, shaftH * 0.55],
    [half - knobR * 0.5, -shaftH * 0.55],
    [half - knobR * 0.5, shaftH * 0.55]
  ];
  for (const [kx, ky] of knobs) {
    ctx.beginPath();
    ctx.arc(kx, ky, knobR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillRect(-half + knobR * 0.35, -shaftH * 0.5, length - knobR * 0.7, shaftH);
  ctx.restore();
}

export function drawVectorFlame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  phase: number,
  outerColor = '#f97316',
  innerColor = '#fde047'
): void {
  const sway = Math.sin(phase * 6) * size * 0.14;
  const stretch = 1 + Math.sin(phase * 9.3) * 0.1;
  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.5);
  ctx.quadraticCurveTo(cx - size * 0.55, cy + size * 0.15, cx - size * 0.28, cy - size * 0.25 * stretch);
  ctx.quadraticCurveTo(cx - size * 0.12, cy - size * 0.08, cx + sway, cy - size * 0.72 * stretch);
  ctx.quadraticCurveTo(cx + size * 0.35, cy - size * 0.22 * stretch, cx + size * 0.52, cy + size * 0.14);
  ctx.quadraticCurveTo(cx + size * 0.45, cy + size * 0.52, cx, cy + size * 0.5);
  ctx.closePath();
  ctx.fillStyle = outerColor;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.38);
  ctx.quadraticCurveTo(cx - size * 0.26, cy + size * 0.12, cx + sway * 0.5, cy - size * 0.32 * stretch);
  ctx.quadraticCurveTo(cx + size * 0.26, cy + size * 0.12, cx, cy + size * 0.38);
  ctx.closePath();
  ctx.fillStyle = innerColor;
  ctx.fill();
}

export function drawVectorGavel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  angle: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  // Handle
  drawRoundedRect(ctx, -4, -4, 42, 8, 3, '#92400e', '#451a03', 1.5);
  // Head
  drawRoundedRect(ctx, -18, -16, 22, 32, 4, '#b45309', '#451a03', 2);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-18, -14, 22, 4);
  ctx.fillRect(-18, 10, 22, 4);
  ctx.restore();
}

export function drawStickHero(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  character: CharacterId,
  opts: {
    pose?: 'idle' | 'run' | 'jump' | 'shoot' | 'celebrate';
    phase?: number;
    facing?: 1 | -1;
    strokeColor?: string;
    has3dShoes?: boolean;
  } = {}
): void {
  const pose = opts.pose ?? 'idle';
  const phase = opts.phase ?? 0;
  const facing = opts.facing ?? 1;
  const bodyColor = opts.strokeColor ?? '#0f172a';
  const isAsher = character === 'asher';
  const accent = isAsher ? '#2563eb' : '#dc2626';
  const shoeColor = opts.has3dShoes ? '#22d3ee' : accent;

  const stride = pose === 'run' ? Math.sin(phase * 14) : 0;
  const bob = pose === 'run' ? Math.abs(Math.sin(phase * 14)) * -4 : pose === 'idle' ? Math.sin(phase * 3) * -1.5 : 0;
  const headTilt = isAsher ? (-3.5 * Math.PI) / 180 : (1.2 * Math.PI) / 180;

  ctx.save();
  ctx.translate(x, y + bob * scale);
  ctx.scale(facing * scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Backpack for Asher
  if (isAsher) {
    drawRoundedRect(ctx, -18, -46, 13, 24, 4, '#2563eb', '#1e3a8a', 2);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(-15, -36, 7, 7);
  }

  // Torso
  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -44);
  ctx.lineTo(0, -18);
  ctx.stroke();

  // Legs
  let lFootX = -8;
  let lFootY = 0;
  let rFootX = 8;
  let rFootY = 0;
  if (pose === 'run') {
    lFootX = -14 * stride;
    lFootY = -Math.max(0, stride) * 8;
    rFootX = 14 * stride;
    rFootY = -Math.max(0, -stride) * 8;
  } else if (pose === 'jump') {
    lFootX = -12;
    lFootY = -10;
    rFootX = 13;
    rFootY = -16;
  } else if (pose === 'celebrate') {
    lFootX = -10;
    rFootX = 10;
  }
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(lFootX, lFootY - 3);
  ctx.moveTo(0, -18);
  ctx.lineTo(rFootX, rFootY - 3);
  ctx.stroke();

  // Shoes
  drawRoundedRect(ctx, lFootX - 4, lFootY - 6, 12, 6, 3, shoeColor, '#0f172a', 1.2);
  drawRoundedRect(ctx, rFootX - 4, rFootY - 6, 12, 6, 3, shoeColor, '#0f172a', 1.2);

  // Arms
  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  if (pose === 'shoot') {
    ctx.moveTo(0, -40);
    ctx.lineTo(14, -56);
    ctx.lineTo(22, -68);
    ctx.moveTo(0, -40);
    ctx.lineTo(-10, -48);
  } else if (pose === 'celebrate') {
    ctx.moveTo(0, -40);
    ctx.lineTo(-16, -62 + Math.sin(phase * 10) * 4);
    ctx.moveTo(0, -40);
    ctx.lineTo(16, -62 - Math.sin(phase * 10) * 4);
  } else if (pose === 'jump') {
    ctx.moveTo(0, -40);
    ctx.lineTo(-14, -52);
    ctx.moveTo(0, -40);
    ctx.lineTo(18, -50);
  } else {
    ctx.moveTo(0, -40);
    ctx.lineTo(-12 - stride * 8, -28);
    ctx.moveTo(0, -40);
    ctx.lineTo(12 + stride * 8, -28);
  }
  ctx.stroke();

  // Head
  ctx.save();
  ctx.translate(0, -56);
  ctx.rotate(headTilt);
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Eyes & smile
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(4, -2, 1.8, 0, Math.PI * 2);
  ctx.arc(-2, -2, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1, 3, 4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Signature headgear: Elliot red backward cap vs Asher hair tuft
  if (!isAsher) {
    ctx.beginPath();
    ctx.arc(0, -3, 12.5, Math.PI, 0, false);
    ctx.closePath();
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Backward brim
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(-19, -5, 11, 4);
  } else {
    ctx.beginPath();
    ctx.moveTo(-7, -10);
    ctx.lineTo(-2, -16);
    ctx.lineTo(4, -12);
    ctx.lineTo(9, -15);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

export function drawFourLeggedDog(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  variant: 'beignet' | 'kylo' | 'finn',
  stridePhase: number,
  distracted = false
): void {
  const isBeignet = variant === 'beignet';
  const fur = isBeignet ? '#d97706' : variant === 'kylo' ? '#991b1b' : '#7f1d1d';
  const furLight = isBeignet ? '#fcd34d' : variant === 'kylo' ? '#dc2626' : '#b91c1c';
  const collar = isBeignet ? '#0284c7' : variant === 'kylo' ? '#f59e0b' : '#22c55e';
  const swing = Math.sin(stridePhase * 15) * 9;
  const bounce = Math.abs(Math.sin(stridePhase * 15)) * -3.5;

  ctx.save();
  ctx.translate(x, y + bounce * scale);
  ctx.scale(scale, scale);

  // Tail (wagging faster when distracted)
  const wag = Math.sin(stridePhase * (distracted ? 28 : 14)) * 10;
  ctx.strokeStyle = fur;
  ctx.lineWidth = isBeignet ? 7 : 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-24, -22);
  ctx.quadraticCurveTo(-36, -30 + wag * 0.5, -34, -40 + wag);
  ctx.stroke();

  // Back two legs (slightly behind torso)
  ctx.strokeStyle = fur;
  ctx.lineWidth = isBeignet ? 6.5 : 5;
  ctx.beginPath();
  // Back left
  ctx.moveTo(-16, -15);
  ctx.lineTo(-19 - swing * 0.8, -5);
  ctx.lineTo(-17 - swing, 0);
  // Front left
  ctx.moveTo(14, -15);
  ctx.lineTo(17 + swing * 0.8, -5);
  ctx.lineTo(19 + swing, 0);
  ctx.stroke();

  // Body (fluffier rounded torso for Beignet)
  ctx.fillStyle = fur;
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -26, -32, 50, isBeignet ? 21 : 17, isBeignet ? 10 : 7, fur, '#451a03', 1.8);
  // Belly fluff patch
  drawRoundedRect(ctx, -18, -19, 34, 7, 3, furLight);

  // Front two legs
  ctx.strokeStyle = fur;
  ctx.lineWidth = isBeignet ? 6.5 : 5;
  ctx.beginPath();
  // Back right
  ctx.moveTo(-12, -14);
  ctx.lineTo(-12 + swing * 0.8, -4);
  ctx.lineTo(-10 + swing, 0);
  // Front right
  ctx.moveTo(18, -14);
  ctx.lineTo(19 - swing * 0.8, -4);
  ctx.lineTo(22 - swing, 0);
  ctx.stroke();

  // Collar
  drawRoundedRect(ctx, 18, -32, 7, 15, 3, collar, '#0f172a', 1);

  // Head
  const headX = 27;
  const headY = -31;
  ctx.beginPath();
  ctx.arc(headX, headY, isBeignet ? 12 : 10.5, 0, Math.PI * 2);
  ctx.fillStyle = fur;
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Snout
  drawRoundedRect(ctx, headX + 7, headY - 3, 12, 8, 4, furLight, '#451a03', 1.4);
  // Nose
  ctx.beginPath();
  ctx.arc(headX + 18, headY - 1, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Happy tongue when distracted
  if (distracted) {
    drawRoundedRect(ctx, headX + 12, headY + 4, 6, 7, 3, '#fb7185', '#9f1239', 1);
  }

  // Ears
  if (isBeignet) {
    // Floppy amber ear
    drawRoundedRect(ctx, headX - 8, headY - 6, 9, 16, 4.5, '#b45309', '#451a03', 1.2);
  } else {
    // Pointy energetic ears for Kylo & Finn
    ctx.beginPath();
    ctx.moveTo(headX - 6, headY - 7);
    ctx.lineTo(headX - 10, headY - 21);
    ctx.lineTo(headX, headY - 10);
    ctx.closePath();
    ctx.fillStyle = fur;
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Eye
  ctx.beginPath();
  ctx.arc(headX + 3, headY - 4, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(headX + 3.6, headY - 4.6, 0.7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}

export function truncateText(text: string, maxChars: number): string {
  const limit = Math.max(4, Math.floor(maxChars));
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 3)}...`;
}

function measureWidthSafe(ctx: CanvasRenderingContext2D, str: string, safeSize: number): number {
  if (typeof ctx.measureText === 'function') {
    try {
      const measured = ctx.measureText(str);
      if (measured && Number.isFinite(measured.width) && measured.width >= 0) {
        return measured.width;
      }
    } catch {
      // Fallback to deterministic width estimate if measureText throws.
    }
  }
  return str.length * safeSize * 0.56;
}

export function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  color: string,
  align: CanvasTextAlign = 'left',
  weight: 'normal' | 'bold' = 'normal'
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(maxWidth) || maxWidth <= 0) {
    return;
  }
  const safeSize = Number.isFinite(fontSize) ? Math.max(6, Math.round(fontSize)) : 12;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.font = `${weight} ${safeSize}px system-ui, -apple-system, sans-serif`;

  let output = typeof text === 'string' ? text : safeDescribe(text ?? '');
  if (measureWidthSafe(ctx, output, safeSize) > maxWidth) {
    let lo = 0;
    let hi = output.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) * 0.5);
      const candidate = `${output.slice(0, mid)}...`;
      if (measureWidthSafe(ctx, candidate, safeSize) <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    output = lo <= 0 ? '...' : `${output.slice(0, lo)}...`;
  }
  ctx.fillText(output, x, y);
}

export function drawPanelCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill = 'rgba(15, 23, 42, 0.88)',
  border = '#38bdf8'
): void {
  drawRoundedRect(ctx, x, y, w, h, 10, fill, border, 2);
}

export function drawHudBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fillColor: string,
  bgColor = '#1e293b',
  borderColor = '#475569'
): void {
  const safeR = clamp(ratio, 0, 1);
  drawRoundedRect(ctx, x, y, w, h, h * 0.5, bgColor, borderColor, 1.5);
  if (safeR > 0.01) {
    drawRoundedRect(ctx, x + 2, y + 2, Math.max(4, (w - 4) * safeR), Math.max(2, h - 4), (h - 4) * 0.5, fillColor);
  }
}
