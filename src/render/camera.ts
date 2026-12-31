import type { Rect } from '../engine/types';

export const DEFAULT_WORLD_W = 1800;
export const DEFAULT_WORLD_H = 1200;
export const REF_VIEWPORT_AREA = 1120 * 700;
export const MIN_CAMERA_ZOOM = 0.78;
export const MAX_CAMERA_ZOOM = 1.5;
export const MAX_ZOOM_OVERRIDE = 2.2;
export const DEFAULT_MAX_DPR = 2;
export const MAX_CANVAS_BACKING_PX = 8192;
export const DEFAULT_FOLLOW_LAMBDA = 8.5;
export const MAX_SHAKE_INTENSITY = 18;
export const MAX_SHAKE_DURATION_SEC = 0.8;
export const MAX_HITSTOP_SEC = 0.16;

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  viewW: number;
  viewH: number;
  dpr: number;
  worldW: number;
  worldH: number;
  hudOffsetY: number;
  shakeMag: number;
  shakeTime: number;
  shakeDuration: number;
  shakeRemaining: number;
  shakeX: number;
  shakeY: number;
  hitstopSec: number;
  initialized: boolean;
}

export interface CanvasBackingSize {
  width: number;
  height: number;
  dpr: number;
  cssW: number;
  cssH: number;
}

export function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

export function clampNumber(value: number, min: number, max: number, fallback = min): number {
  const safe = finiteOr(value, fallback);
  return Math.min(max, Math.max(min, safe));
}

export function clampDpr(rawDpr: number, maxDpr = DEFAULT_MAX_DPR): number {
  const safeMax = finiteOr(maxDpr, DEFAULT_MAX_DPR) >= 1 ? finiteOr(maxDpr, DEFAULT_MAX_DPR) : DEFAULT_MAX_DPR;
  if (!Number.isFinite(rawDpr) || rawDpr <= 0) {
    return 1;
  }
  return Math.min(safeMax, Math.max(1, rawDpr));
}

export function computeCanvasBackingSize(
  cssW: number,
  cssH: number,
  rawDpr: number,
  maxDpr = DEFAULT_MAX_DPR
): CanvasBackingSize {
  const safeW = Math.min(MAX_CANVAS_BACKING_PX, Math.max(1, Math.floor(finiteOr(cssW, 320))));
  const safeH = Math.min(MAX_CANVAS_BACKING_PX, Math.max(1, Math.floor(finiteOr(cssH, 240))));
  const safeDpr = clampDpr(rawDpr, maxDpr);
  const dpr = Math.min(safeDpr, MAX_CANVAS_BACKING_PX / safeW, MAX_CANVAS_BACKING_PX / safeH);
  return {
    width: Math.min(MAX_CANVAS_BACKING_PX, Math.max(1, Math.round(safeW * dpr))),
    height: Math.min(MAX_CANVAS_BACKING_PX, Math.max(1, Math.round(safeH * dpr))),
    dpr,
    cssW: safeW,
    cssH: safeH
  };
}

export function computeAspectPreservingZoom(
  viewW: number,
  viewH: number,
  worldW = DEFAULT_WORLD_W,
  worldH = DEFAULT_WORLD_H,
  zoomOverride?: number | null
): number {
  const safeW = Math.max(1, finiteOr(viewW, 1120));
  const safeH = Math.max(1, finiteOr(viewH, 700));
  const safeWorldW = Math.max(1, finiteOr(worldW, DEFAULT_WORLD_W));
  const safeWorldH = Math.max(1, finiteOr(worldH, DEFAULT_WORLD_H));

  const coverScale = Math.max(safeW / safeWorldW, safeH / safeWorldH);
  if (typeof zoomOverride === 'number' && Number.isFinite(zoomOverride) && zoomOverride > 0) {
    return Math.min(Math.max(coverScale, MAX_ZOOM_OVERRIDE), Math.max(coverScale, zoomOverride));
  }

  const areaScale = Math.sqrt((safeW * safeH) / REF_VIEWPORT_AREA);
  const target = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, areaScale));
  return Math.max(coverScale, target);
}

export function clampCameraCenter(
  x: number,
  y: number,
  viewW: number,
  viewH: number,
  zoom: number,
  worldW: number,
  worldH: number,
  hudOffsetY = 0
): { x: number; y: number } {
  const safeZoom = Math.max(0.01, finiteOr(zoom, 1));
  const safeViewW = Math.max(1, finiteOr(viewW, 1120));
  const safeViewH = Math.max(1, finiteOr(viewH, 700));
  const safeWorldW = Math.max(1, finiteOr(worldW, DEFAULT_WORLD_W));
  const safeWorldH = Math.max(1, finiteOr(worldH, DEFAULT_WORLD_H));
  const halfW = safeViewW / (2 * safeZoom);
  const halfH = safeViewH / (2 * safeZoom);
  const safeHudOffsetY = clampNumber(hudOffsetY, -safeViewH * 0.25, safeViewH * 0.25, 0);
  const offsetWorld = safeHudOffsetY / safeZoom;

  const clampedX =
    safeWorldW <= halfW * 2
      ? safeWorldW / 2
      : clampNumber(x, halfW, safeWorldW - halfW, safeWorldW / 2);

  const clampedY =
    safeWorldH <= halfH * 2
      ? safeWorldH / 2 + offsetWorld
      : clampNumber(y, halfH + offsetWorld, safeWorldH - halfH + offsetWorld, safeWorldH / 2 + offsetWorld);

  return { x: clampedX, y: clampedY };
}

export function createCameraState(
  init?: Partial<{
    x: number;
    y: number;
    viewW: number;
    viewH: number;
    dpr: number;
    worldW: number;
    worldH: number;
    hudOffsetY: number;
  }>
): CameraState {
  const viewW = Math.max(1, finiteOr(init?.viewW ?? 1120, 1120));
  const viewH = Math.max(1, finiteOr(init?.viewH ?? 700, 700));
  const worldW = Math.max(1, finiteOr(init?.worldW ?? DEFAULT_WORLD_W, DEFAULT_WORLD_W));
  const worldH = Math.max(1, finiteOr(init?.worldH ?? DEFAULT_WORLD_H, DEFAULT_WORLD_H));
  const dpr = clampDpr(init?.dpr ?? 1);
  const zoom = computeAspectPreservingZoom(viewW, viewH, worldW, worldH);
  const hudOffsetY = clampNumber(init?.hudOffsetY ?? 0, -viewH * 0.25, viewH * 0.25, 0);
  const center = clampCameraCenter(init?.x ?? worldW / 2, init?.y ?? worldH / 2, viewW, viewH, zoom, worldW, worldH, hudOffsetY);

  return {
    x: center.x,
    y: center.y,
    zoom,
    viewW,
    viewH,
    dpr,
    worldW,
    worldH,
    hudOffsetY,
    shakeMag: 0,
    shakeTime: 0,
    shakeDuration: 0,
    shakeRemaining: 0,
    shakeX: 0,
    shakeY: 0,
    hitstopSec: 0,
    initialized: false
  };
}

export function configureCameraViewport(
  cam: CameraState,
  viewW: number,
  viewH: number,
  rawDpr: number,
  worldW = cam.worldW,
  worldH = cam.worldH,
  options?: {
    hudOffsetY?: number;
    zoomOverride?: number | null;
    maxDpr?: number;
  }
): void {
  const safeViewW = Math.max(1, finiteOr(viewW, 1120));
  const safeViewH = Math.max(1, finiteOr(viewH, 700));
  const safeWorldW = Math.max(1, finiteOr(worldW, DEFAULT_WORLD_W));
  const safeWorldH = Math.max(1, finiteOr(worldH, DEFAULT_WORLD_H));

  cam.viewW = safeViewW;
  cam.viewH = safeViewH;
  cam.worldW = safeWorldW;
  cam.worldH = safeWorldH;
  cam.dpr = clampDpr(rawDpr, options?.maxDpr ?? DEFAULT_MAX_DPR);
  cam.zoom = computeAspectPreservingZoom(safeViewW, safeViewH, safeWorldW, safeWorldH, options?.zoomOverride);
  cam.hudOffsetY = clampNumber(options?.hudOffsetY ?? cam.hudOffsetY, -safeViewH * 0.25, safeViewH * 0.25, 0);

  const clamped = clampCameraCenter(cam.x, cam.y, cam.viewW, cam.viewH, cam.zoom, cam.worldW, cam.worldH, cam.hudOffsetY);
  cam.x = clamped.x;
  cam.y = clamped.y;
}

export function stepCameraFollow(
  cam: CameraState,
  targetX: number,
  targetY: number,
  dt: number,
  snap = false
): CameraState {
  const clampedDt = clampNumber(dt, 0, 0.1, 0);
  const clampedTarget = clampCameraCenter(
    targetX,
    targetY,
    cam.viewW,
    cam.viewH,
    cam.zoom,
    cam.worldW,
    cam.worldH,
    cam.hudOffsetY
  );

  if (!cam.initialized || snap) {
    cam.x = clampedTarget.x;
    cam.y = clampedTarget.y;
    cam.initialized = true;
    return cam;
  }

  const alpha = 1 - Math.exp(-DEFAULT_FOLLOW_LAMBDA * clampedDt);
  const next = clampCameraCenter(
    cam.x + (clampedTarget.x - cam.x) * alpha,
    cam.y + (clampedTarget.y - cam.y) * alpha,
    cam.viewW,
    cam.viewH,
    cam.zoom,
    cam.worldW,
    cam.worldH,
    cam.hudOffsetY
  );
  cam.x = next.x;
  cam.y = next.y;
  return cam;
}

export function triggerCameraShake(
  cam: CameraState,
  intensity: number,
  durationSec = 0.25,
  reducedMotion = false
): void {
  if (reducedMotion) {
    cam.shakeMag = 0;
    cam.shakeDuration = 0;
    cam.shakeRemaining = 0;
    cam.shakeX = 0;
    cam.shakeY = 0;
    return;
  }

  const clampedMag = clampNumber(intensity, 0, MAX_SHAKE_INTENSITY, 0);
  const clampedDur = clampNumber(durationSec, 0, MAX_SHAKE_DURATION_SEC, 0);
  if (clampedMag <= 0 || clampedDur <= 0) {
    return;
  }

  const currentAmp =
    cam.shakeDuration > 0 && cam.shakeRemaining > 0
      ? cam.shakeMag * Math.pow(cam.shakeRemaining / cam.shakeDuration, 2)
      : 0;

  if (clampedMag >= currentAmp) {
    cam.shakeMag = clampedMag;
    cam.shakeDuration = clampedDur;
    cam.shakeRemaining = clampedDur;
  }
}

export function stepCameraShake(cam: CameraState, dt: number): void {
  const clampedDt = clampNumber(dt, 0, 0.1, 0);
  if (
    !Number.isFinite(cam.shakeRemaining) ||
    !Number.isFinite(cam.shakeDuration) ||
    !Number.isFinite(cam.shakeMag) ||
    cam.shakeRemaining <= 0 ||
    cam.shakeDuration <= 0 ||
    cam.shakeMag <= 0
  ) {
    cam.shakeMag = 0;
    cam.shakeDuration = 0;
    cam.shakeRemaining = 0;
    cam.shakeX = 0;
    cam.shakeY = 0;
    return;
  }

  cam.shakeTime += clampedDt;
  cam.shakeRemaining = Math.max(0, cam.shakeRemaining - clampedDt);
  if (cam.shakeRemaining <= 0) {
    cam.shakeMag = 0;
    cam.shakeDuration = 0;
    cam.shakeX = 0;
    cam.shakeY = 0;
    return;
  }

  const t = cam.shakeRemaining / cam.shakeDuration;
  const amp = cam.shakeMag * t * t;
  cam.shakeX = Math.sin(cam.shakeTime * 73.1) * amp;
  cam.shakeY = Math.cos(cam.shakeTime * 61.7) * amp * 0.82;
}

export function triggerCameraHitstop(cam: CameraState, durationSec: number): void {
  const clamped = clampNumber(durationSec, 0, MAX_HITSTOP_SEC, 0);
  cam.hitstopSec = Math.max(cam.hitstopSec, clamped);
}

export function stepCameraHitstop(cam: CameraState, dt: number): boolean {
  const clampedDt = clampNumber(dt, 0, 0.1, 0);
  if (cam.hitstopSec <= 0) {
    cam.hitstopSec = 0;
    return false;
  }
  cam.hitstopSec = Math.max(0, cam.hitstopSec - clampedDt);
  return true;
}

export function worldToScreen(cam: CameraState, wx: number, wy: number): { x: number; y: number } {
  const safeZoom = Math.max(0.01, finiteOr(cam.zoom, 1));
  const cx = finiteOr(cam.x, 0);
  const cy = finiteOr(cam.y, 0);
  const sx = finiteOr(cam.shakeX, 0);
  const sy = finiteOr(cam.shakeY, 0);
  const vw = finiteOr(cam.viewW, 1120);
  const vh = finiteOr(cam.viewH, 700);
  const offY = finiteOr(cam.hudOffsetY, 0);
  return {
    x: (finiteOr(wx, 0) - cx - sx) * safeZoom + vw / 2,
    y: (finiteOr(wy, 0) - cy - sy) * safeZoom + vh / 2 + offY
  };
}

export function screenToWorld(cam: CameraState, sx: number, sy: number): { x: number; y: number } {
  const safeZoom = Math.max(0.01, finiteOr(cam.zoom, 1));
  const cx = finiteOr(cam.x, 0);
  const cy = finiteOr(cam.y, 0);
  const shx = finiteOr(cam.shakeX, 0);
  const shy = finiteOr(cam.shakeY, 0);
  const vw = finiteOr(cam.viewW, 1120);
  const vh = finiteOr(cam.viewH, 700);
  const offY = finiteOr(cam.hudOffsetY, 0);
  return {
    x: (finiteOr(sx, 0) - vw / 2) / safeZoom + cx + shx,
    y: (finiteOr(sy, 0) - vh / 2 - offY) / safeZoom + cy + shy
  };
}

export function getVisibleWorldBounds(cam: CameraState, paddingPx = 64): Rect {
  const pad = Math.max(0, finiteOr(paddingPx, 64));
  const tl = screenToWorld(cam, -pad, -pad);
  const br = screenToWorld(cam, cam.viewW + pad, cam.viewH + pad);
  return {
    x: tl.x,
    y: tl.y,
    w: Math.max(0, br.x - tl.x),
    h: Math.max(0, br.y - tl.y)
  };
}

export function applyCameraTransform(ctx: CanvasRenderingContext2D, cam: CameraState): void {
  const safeDpr = Number.isFinite(cam.dpr) && cam.dpr > 0 ? cam.dpr : 1;
  const safeViewW = Math.max(1, finiteOr(cam.viewW, 1120));
  const safeViewH = Math.max(1, finiteOr(cam.viewH, 700));
  const safeHudOffsetY = clampNumber(cam.hudOffsetY, -safeViewH * 0.25, safeViewH * 0.25, 0);
  const rawZoom = finiteOr(cam.zoom, 1);
  const safeZoom = rawZoom > 0 ? Math.max(0.01, rawZoom) : 1;
  const safeX = finiteOr(cam.x, 0);
  const safeY = finiteOr(cam.y, 0);
  const safeShakeX = finiteOr(cam.shakeX, 0);
  const safeShakeY = finiteOr(cam.shakeY, 0);
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
  ctx.translate(safeViewW / 2, safeViewH / 2 + safeHudOffsetY);
  ctx.scale(safeZoom, safeZoom);
  ctx.translate(-(safeX + safeShakeX), -(safeY + safeShakeY));
}

export function applyScreenTransform(ctx: CanvasRenderingContext2D, cam: CameraState): void {
  const safeDpr = Number.isFinite(cam.dpr) && cam.dpr > 0 ? cam.dpr : 1;
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
}

export function resizeCanvasIfNeeded(
  canvas: HTMLCanvasElement,
  cam: CameraState,
  cssW: number,
  cssH: number,
  rawDpr: number,
  maxDpr = DEFAULT_MAX_DPR
): boolean {
  const sizing = computeCanvasBackingSize(cssW, cssH, rawDpr, maxDpr);
  let changed = false;
  if (canvas.width !== sizing.width) {
    canvas.width = sizing.width;
    changed = true;
  }
  if (canvas.height !== sizing.height) {
    canvas.height = sizing.height;
    changed = true;
  }
  configureCameraViewport(cam, sizing.cssW, sizing.cssH, sizing.dpr, cam.worldW, cam.worldH, { maxDpr });
  return changed;
}

export function resetCameraEffects(cam: CameraState): void {
  cam.shakeMag = 0;
  cam.shakeTime = 0;
  cam.shakeDuration = 0;
  cam.shakeRemaining = 0;
  cam.shakeX = 0;
  cam.shakeY = 0;
  cam.hitstopSec = 0;
  cam.initialized = false;
}
