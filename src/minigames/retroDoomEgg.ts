import type { MinigameResult } from '../engine/types';
import {
  advanceFixedStep,
  buildMinigameResult,
  clamp,
  computeViewportLayout,
  consumeLatchedEdges,
  createFixedStepClock,
  createInputLatch,
  drawFittedText,
  drawHudBar,
  drawPanelCard,
  drawRoundedRect,
  emitSoundSafe,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  isTouchMode,
  latchInputEdges,
  screenToLogical,
  type FixedStepClock,
  type InputLatch,
  type ViewportLayout
} from './shared';
import type { MinigameContext, MinigameController, MinigameInputState } from './types';

const LOGICAL_W = 900;
const LOGICAL_H = 540;
const RAY_COUNT = 180;
const MAX_DDA_STEPS = 64;
const PLAYER_RADIUS = 0.22;
const MOVE_SPEED = 2.6;
const ROT_SPEED = 2.2;

/**
 * 12x12 neon arcade maze: 0 = open, 1 = cyan neon wall, 2 = magenta wall, 3 = emerald wall.
 */
export const DOOM_MAP: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 2, 0, 3, 3, 0, 1],
  [1, 0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 2, 0, 0, 0, 0, 0, 0, 2, 0, 1],
  [1, 0, 0, 0, 0, 3, 3, 0, 0, 2, 0, 1],
  [1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 0, 0, 0, 0, 0, 3, 0, 0, 1],
  [1, 0, 1, 1, 0, 0, 2, 0, 3, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
] as const;

export interface RayHit {
  hit: boolean;
  distance: number;
  side: 0 | 1;
  wallType: number;
  mapX: number;
  mapY: number;
  wallX: number;
}

/**
 * Genuine Lodev DDA raycaster returning perpendicular wall distance (zero fisheye).
 * Guards NaN, zero ray direction, starting inside solid wall, and caps traversal at 64 steps.
 */
export function castRayDDA(
  posX: number,
  posY: number,
  rayDirX: number,
  rayDirY: number,
  map: readonly (readonly number[])[]
): RayHit {
  if (
    !Number.isFinite(posX) ||
    !Number.isFinite(posY) ||
    !Number.isFinite(rayDirX) ||
    !Number.isFinite(rayDirY) ||
    !Array.isArray(map) ||
    map.length === 0
  ) {
    return { hit: false, distance: 32, side: 0, wallType: 0, mapX: -1, mapY: -1, wallX: 0 };
  }

  const height = map.length;
  const width = Array.isArray(map[0]) ? map[0].length : 0;
  if (height === 0 || width === 0) {
    return { hit: false, distance: 32, side: 0, wallType: 0, mapX: -1, mapY: -1, wallX: 0 };
  }

  let mapX = Math.floor(posX);
  let mapY = Math.floor(posY);

  let rdx = rayDirX;
  let rdy = rayDirY;
  const maxAbs = Math.max(Math.abs(rdx), Math.abs(rdy));
  if (maxAbs > 1e150 || (maxAbs > 0 && maxAbs < 1e-150)) {
    rdx /= maxAbs;
    rdy /= maxAbs;
  }
  if (Math.hypot(rdx, rdy) < 1e-12) {
    return { hit: false, distance: 0, side: 0, wallType: 0, mapX, mapY, wallX: 0 };
  }

  if (mapY >= 0 && mapY < height && mapX >= 0 && mapX < width) {
    const rawStart = map[mapY]?.[mapX];
    const startCell = typeof rawStart === 'number' && Number.isFinite(rawStart) ? rawStart : 0;
    if (startCell > 0) {
      return { hit: true, distance: 0.05, side: 0, wallType: startCell, mapX, mapY, wallX: 0 };
    }
  }

  const deltaDistX = Math.abs(rdx) < 1e-12 ? 1e30 : Math.abs(1 / rdx);
  const deltaDistY = Math.abs(rdy) < 1e-12 ? 1e30 : Math.abs(1 / rdy);

  let stepX = 0;
  let stepY = 0;
  let sideDistX = 0;
  let sideDistY = 0;

  if (rdx < 0) {
    stepX = -1;
    sideDistX = (posX - mapX) * deltaDistX;
  } else {
    stepX = 1;
    sideDistX = (mapX + 1.0 - posX) * deltaDistX;
  }

  if (rdy < 0) {
    stepY = -1;
    sideDistY = (posY - mapY) * deltaDistY;
  } else {
    stepY = 1;
    sideDistY = (mapY + 1.0 - posY) * deltaDistY;
  }

  let hit = false;
  let side: 0 | 1 = 0;
  let wallType = 0;

  for (let i = 0; i < MAX_DDA_STEPS; i += 1) {
    if (sideDistX < sideDistY) {
      sideDistX += deltaDistX;
      mapX += stepX;
      side = 0;
    } else {
      sideDistY += deltaDistY;
      mapY += stepY;
      side = 1;
    }
    if (mapY < 0 || mapY >= height || mapX < 0 || mapX >= width) {
      break;
    }
    const rawCell = map[mapY]?.[mapX];
    const cell = typeof rawCell === 'number' && Number.isFinite(rawCell) ? rawCell : 0;
    if (cell > 0) {
      hit = true;
      wallType = cell;
      break;
    }
  }

  const rawDist = side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
  const distance = hit ? Math.max(0.05, rawDist) : 32;
  const rawWall =
    side === 0 ? posY + distance * rdy : posX + distance * rdx;
  const wallX = hit && Number.isFinite(rawWall) ? rawWall - Math.floor(rawWall) : 0;
  return { hit, distance, side, wallType, mapX, mapY, wallX };
}

export interface DoomTarget {
  id: string;
  kind: 'broccoli' | 'onion';
  x: number;
  y: number;
  alive: boolean;
}

function isWalkable(x: number, y: number): boolean {
  const checks: readonly [number, number][] = [
    [x - PLAYER_RADIUS, y - PLAYER_RADIUS],
    [x + PLAYER_RADIUS, y - PLAYER_RADIUS],
    [x - PLAYER_RADIUS, y + PLAYER_RADIUS],
    [x + PLAYER_RADIUS, y + PLAYER_RADIUS]
  ];
  for (const [cx, cy] of checks) {
    const mx = Math.floor(cx);
    const my = Math.floor(cy);
    if (my < 0 || my >= DOOM_MAP.length || mx < 0 || mx >= DOOM_MAP[0]!.length) return false;
    if ((DOOM_MAP[my]?.[mx] ?? 1) > 0) return false;
  }
  return true;
}

function makeInitialTargets(): DoomTarget[] {
  return [
    { id: 'broc_1', kind: 'broccoli', x: 3.5, y: 1.5, alive: true },
    { id: 'onion_1', kind: 'onion', x: 1.5, y: 6.5, alive: true },
    { id: 'broc_2', kind: 'broccoli', x: 5.5, y: 4.5, alive: true },
    { id: 'onion_2', kind: 'onion', x: 7.5, y: 1.5, alive: true },
    { id: 'broc_3', kind: 'broccoli', x: 10.5, y: 5.5, alive: true },
    { id: 'onion_3', kind: 'onion', x: 8.5, y: 9.8, alive: true }
  ];
}

const WALL_COLORS: Readonly<Record<number, [string, string]>> = {
  1: ['#06b6d4', '#0e7490'],
  2: ['#d946ef', '#86198f'],
  3: ['#10b981', '#047857']
};

const AMMO_STATS = {
  nerf: { cooldown: 0.22, minDot: 0.96, label: 'Nerf Foam Darts (Fast, Tight)' },
  slurpee: { cooldown: 0.36, minDot: 0.91, label: 'Slurpee Frost Bolts (Wide Chill)' }
} as const;

const TOUCH_FWD = { x: 78, y: 344, w: 62, h: 52 };
const TOUCH_BACK = { x: 78, y: 458, w: 62, h: 52 };
const TOUCH_LEFT = { x: 18, y: 400, w: 58, h: 54 };
const TOUCH_RIGHT = { x: 142, y: 400, w: 58, h: 54 };
const TOUCH_SWAP = { x: 716, y: 344, w: 158, h: 50 };
const TOUCH_FIRE = { x: 716, y: 406, w: 158, h: 98 };

export function createRetroDoomEggMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let posX = 1.6;
  let posY = 1.6;
  let dirX = 1;
  let dirY = 0;
  let planeX = 0;
  let planeY = 0.66;

  let targets: DoomTarget[] = makeInitialTargets();
  let ammoKind: 'nerf' | 'slurpee' = 'nerf';
  let fireCooldown = 0;
  let recoil = 0;
  let flashTimer = 0;
  let score = 0;
  let shotsFired = 0;
  let banner = 'Blast Rogue Broccoli & Angry Onions with Nerf/Slurpee bolts!';
  let heldUp = false;
  let heldDown = false;
  let heldLeft = false;
  let heldRight = false;
  let pointerDownHeld = false;
  let lastPointerX: number | undefined;
  let lastPointerY: number | undefined;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const rotateBy = (angle: number): void => {
    if (!Number.isFinite(angle)) return;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const oldDirX = dirX;
    dirX = dirX * cos - dirY * sin;
    dirY = oldDirX * sin + dirY * cos;
    const oldPlaneX = planeX;
    planeX = planeX * cos - planeY * sin;
    planeY = oldPlaneX * sin + planeY * cos;
  };

  const tryMove = (forward: number, dt: number): void => {
    if (!Number.isFinite(forward) || !Number.isFinite(dt) || dt <= 0) return;
    const safeForward = clamp(forward, -20, 20);
    const totalX = dirX * safeForward * MOVE_SPEED * dt;
    const totalY = dirY * safeForward * MOVE_SPEED * dt;
    const totalDist = Math.hypot(totalX, totalY);
    if (totalDist <= 1e-9) return;
    // Sub-step <= 0.12 (< PLAYER_RADIUS 0.22) so large move requests cannot teleport through walls.
    const steps = Math.max(1, Math.min(256, Math.ceil(totalDist / 0.12)));
    const stepX = totalX / steps;
    const stepY = totalY / steps;
    for (let i = 0; i < steps; i += 1) {
      let moved = false;
      if (isWalkable(posX + stepX, posY)) {
        posX += stepX;
        moved = true;
      }
      if (isWalkable(posX, posY + stepY)) {
        posY += stepY;
        moved = true;
      }
      if (!moved) break;
    }
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    posX = 1.6;
    posY = 1.6;
    dirX = 1;
    dirY = 0;
    planeX = 0;
    planeY = 0.66;
    targets = makeInitialTargets();
    ammoKind = 'nerf';
    fireCooldown = 0;
    recoil = 0;
    flashTimer = 0;
    score = 0;
    shotsFired = 0;
    heldUp = false;
    heldDown = false;
    heldLeft = false;
    heldRight = false;
    pointerDownHeld = false;
    lastPointerX = undefined;
    lastPointerY = undefined;
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
    banner = 'Clear all 6 Veggie Targets to win the Retro Doom Token!';
  };

  const aliveCount = (): number => targets.filter((t) => t.alive).length;

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    const clearedAll = aliveCount() === 0;
    const result = buildMinigameResult({
      minigameId: 'retro_doom_egg',
      completed: clearedAll,
      score: Math.max(0, score),
      statRewards: {
        fun: clearedAll ? 20 : 6,
        intel: clearedAll ? 4 : 1,
        xp: clearedAll ? 80 : 20,
        energy: -8
      },
      ...(clearedAll ? { itemsAwarded: { retro_doom_token: 1 } } : {}),
      minutesSpent: 15,
      summaryText: clearedAll
        ? `ALL 6 VEGGIES BLASTED in ${shotsFired} shots! Earned retro_doom_token!`
        : `Arcade break done (${6 - aliveCount()}/6 targets cleared).`,
      soundCues: [{ id: clearedAll ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, clearedAll ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const swapAmmo = (): void => {
    ammoKind = ammoKind === 'nerf' ? 'slurpee' : 'nerf';
    banner = `Switched to ${AMMO_STATS[ammoKind].label}!`;
    emitSoundSafe(ctx, 'ui_confirm', 0.5, ammoKind === 'nerf' ? 1.25 : 0.85);
  };

  const fireBlaster = (): boolean => {
    if (finished || !ctx || fireCooldown > 0) return false;
    const stats = AMMO_STATS[ammoKind];
    fireCooldown = stats.cooldown;
    shotsFired += 1;
    recoil = 1.0;
    flashTimer = ammoKind === 'slurpee' ? 0.22 : 0.14;
    emitSoundSafe(ctx, ammoKind === 'nerf' ? 'jump' : 'ui_confirm', 0.6, ammoKind === 'nerf' ? 1.5 : 0.8);

    // Check closest alive target aligned inside ammo cone AND unoccluded by walls!
    let hitTarget: DoomTarget | null = null;
    let bestDist = Infinity;
    for (const t of targets) {
      if (!t.alive) continue;
      const dx = t.x - posX;
      const dy = t.y - posY;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0.1) continue;
      const dot = (dx / dist) * dirX + (dy / dist) * dirY;
      if (dot < stats.minDot) continue;
      const wallRay = castRayDDA(posX, posY, dx / dist, dy / dist, DOOM_MAP);
      if (wallRay.hit && wallRay.distance < dist - 0.15) continue; // Occluded behind wall!
      if (dist < bestDist) {
        bestDist = dist;
        hitTarget = t;
      }
    }

    if (hitTarget) {
      hitTarget.alive = false;
      const pts = hitTarget.kind === 'broccoli' ? 50 : 65;
      score += pts;
      banner = `SPLAT! Blasted ${hitTarget.kind === 'broccoli' ? 'Rogue Broccoli' : 'Angry Onion'} (+${pts})!`;
      emitSoundSafe(ctx, 'coin_pickup', 0.7, 1.3);
      if (aliveCount() === 0) {
        finishOnce();
      }
      return true;
    }

    banner = ammoKind === 'nerf' ? 'NERF THWIP! Keep aiming!' : 'SLURPEE FROST SPLASH!';
    return false;
  };

  const handleLogicalTap = (lx: number, ly: number): void => {
    if (isPointInRect(lx, ly, TOUCH_SWAP.x, TOUCH_SWAP.y, TOUCH_SWAP.w, TOUCH_SWAP.h)) {
      swapAmmo();
    } else if (isPointInRect(lx, ly, TOUCH_FWD.x, TOUCH_FWD.y, TOUCH_FWD.w, TOUCH_FWD.h)) {
      tryMove(1, 0.25);
    } else if (isPointInRect(lx, ly, TOUCH_BACK.x, TOUCH_BACK.y, TOUCH_BACK.w, TOUCH_BACK.h)) {
      tryMove(-1, 0.25);
    } else if (isPointInRect(lx, ly, TOUCH_LEFT.x, TOUCH_LEFT.y, TOUCH_LEFT.w, TOUCH_LEFT.h)) {
      rotateBy(-0.28);
    } else if (isPointInRect(lx, ly, TOUCH_RIGHT.x, TOUCH_RIGHT.y, TOUCH_RIGHT.w, TOUCH_RIGHT.h)) {
      rotateBy(0.28);
    } else {
      fireBlaster();
    }
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    fireCooldown = Math.max(0, fireCooldown - dt);
    recoil = Math.max(0, recoil - dt * 5.0);
    flashTimer = Math.max(0, flashTimer - dt);

    if (heldUp) tryMove(1, dt);
    if (heldDown) tryMove(-1, dt);
    if (heldLeft) rotateBy(-ROT_SPEED * dt);
    if (heldRight) rotateBy(ROT_SPEED * dt);

    if (pointerDownHeld && lastPointerX !== undefined && lastPointerY !== undefined) {
      const mapped = screenToLogical(lastPointerX, lastPointerY, lastLayout);
      if (mapped) {
        if (isPointInRect(mapped.x, mapped.y, TOUCH_FWD.x, TOUCH_FWD.y, TOUCH_FWD.w, TOUCH_FWD.h)) tryMove(1, dt);
        else if (isPointInRect(mapped.x, mapped.y, TOUCH_BACK.x, TOUCH_BACK.y, TOUCH_BACK.w, TOUCH_BACK.h)) tryMove(-1, dt);
        else if (isPointInRect(mapped.x, mapped.y, TOUCH_LEFT.x, TOUCH_LEFT.y, TOUCH_LEFT.w, TOUCH_LEFT.h)) rotateBy(-ROT_SPEED * dt);
        else if (isPointInRect(mapped.x, mapped.y, TOUCH_RIGHT.x, TOUCH_RIGHT.y, TOUCH_RIGHT.w, TOUCH_RIGHT.h)) rotateBy(ROT_SPEED * dt);
      }
    }

    const edges = consumeLatchedEdges(latch);
    if (edges.secondaryJustPressed) {
      swapAmmo();
    }
    if (edges.pointerJustDown) {
      const mapped = screenToLogical(lastPointerX, lastPointerY, lastLayout);
      if (mapped && isPointInRect(mapped.x, mapped.y, TOUCH_SWAP.x, TOUCH_SWAP.y, TOUCH_SWAP.w, TOUCH_SWAP.h)) {
        swapAmmo();
      } else if (
        mapped &&
        (isPointInRect(mapped.x, mapped.y, TOUCH_FWD.x, TOUCH_FWD.y, TOUCH_FWD.w, TOUCH_FWD.h) ||
          isPointInRect(mapped.x, mapped.y, TOUCH_BACK.x, TOUCH_BACK.y, TOUCH_BACK.w, TOUCH_BACK.h) ||
          isPointInRect(mapped.x, mapped.y, TOUCH_LEFT.x, TOUCH_LEFT.y, TOUCH_LEFT.w, TOUCH_LEFT.h) ||
          isPointInRect(mapped.x, mapped.y, TOUCH_RIGHT.x, TOUCH_RIGHT.y, TOUCH_RIGHT.w, TOUCH_RIGHT.h))
      ) {
        // Movement handled continuously above while held
      } else {
        fireBlaster();
      }
    }
    if (edges.actionJustPressed) {
      fireBlaster();
    }
  };

  return {
    id: 'retro_doom_egg',
    title: 'Retro Arcade Raycaster',

    mount(nextCtx: MinigameContext): void {
      resetAll(nextCtx);
    },

    update(dt: number, input: MinigameInputState): void {
      if (finished || !ctx) return;
      if (input.cancelJustPressed) {
        finished = true;
        ctx.cancel();
        return;
      }
      if (!Number.isFinite(dt) || dt <= 0) return;
      heldUp = input.up;
      heldDown = input.down;
      heldLeft = input.left;
      heldRight = input.right;
      pointerDownHeld = Boolean(input.pointerDown);
      if (input.pointerDown) {
        lastPointerX = input.pointerX;
        lastPointerY = input.pointerY;
      }
      latchInputEdges(latch, input);
      advanceFixedStep(clock, dt, stepFixed);
    },

    handleAction(type: string, payload?: unknown): void {
      if (!ctx || finished) return;
      if (type === 'cancel') {
        finished = true;
        ctx.cancel();
        return;
      }
      if (type === 'fire' || type === 'action') {
        fireBlaster();
        return;
      }
      if (type === 'switch_ammo') {
        swapAmmo();
        return;
      }
      if (type === 'move' && payload && typeof payload === 'object') {
        const mv = payload as { forward?: number; rotate?: number; dt?: number };
        const dt = typeof mv.dt === 'number' && Number.isFinite(mv.dt) ? clamp(mv.dt, 0, 0.25) : 0.1;
        if (typeof mv.rotate === 'number' && Number.isFinite(mv.rotate)) rotateBy(mv.rotate);
        if (typeof mv.forward === 'number' && Number.isFinite(mv.forward)) tryMove(mv.forward, dt);
        return;
      }
      if (type === 'set_pose' && payload && typeof payload === 'object') {
        const p = payload as { x?: number; y?: number; angle?: number };
        if (typeof p.x === 'number' && typeof p.y === 'number' && isWalkable(p.x, p.y)) {
          posX = p.x;
          posY = p.y;
        }
        if (typeof p.angle === 'number' && Number.isFinite(p.angle)) {
          dirX = Math.cos(p.angle);
          dirY = Math.sin(p.angle);
          planeX = -dirY * 0.66;
          planeY = dirX * 0.66;
        }
        return;
      }
      if (type === 'pointer_tap' && payload && typeof payload === 'object') {
        const pt = payload as { x?: number; y?: number; width?: number; height?: number };
        const layout =
          typeof pt.width === 'number' && pt.width > 0 && typeof pt.height === 'number' && pt.height > 0
            ? computeViewportLayout(pt.width, pt.height, LOGICAL_W, LOGICAL_H)
            : lastLayout;
        const mapped = screenToLogical(pt.x, pt.y, layout);
        if (!mapped) return;
        handleLogicalTap(mapped.x, mapped.y);
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;

      c.save();
      c.fillStyle = '#090d16';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Ceiling & Floor
      c.fillStyle = '#1e1b4b';
      c.fillRect(0, 0, LOGICAL_W, LOGICAL_H * 0.5);
      c.fillStyle = '#1e293b';
      c.fillRect(0, LOGICAL_H * 0.5, LOGICAL_W, LOGICAL_H * 0.5);

      // DDA wall raycasting + zBuffer
      const colW = LOGICAL_W / RAY_COUNT;
      const zBuffer: number[] = new Array(RAY_COUNT);
      for (let i = 0; i < RAY_COUNT; i += 1) {
        const cameraX = (2 * i) / RAY_COUNT - 1;
        const rayDirX = dirX + planeX * cameraX;
        const rayDirY = dirY + planeY * cameraX;
        const hit = castRayDDA(posX, posY, rayDirX, rayDirY, DOOM_MAP);
        zBuffer[i] = hit.distance;

        const lineH = Math.min(LOGICAL_H * 1.6, LOGICAL_H / Math.max(0.05, hit.distance));
        const drawStart = (LOGICAL_H - lineH) * 0.5;
        const pair = WALL_COLORS[hit.wallType] ?? ['#64748b', '#475569'];
        c.fillStyle = hit.side === 0 ? pair[0] : pair[1];
        c.fillRect(i * colW, drawStart, colW + 1, lineH);
      }

      // Depth-sorted billboard vector targets (Rogue Broccoli & Angry Onions!)
      const visible = targets
        .filter((t) => t.alive)
        .map((t) => ({ t, distSq: (t.x - posX) ** 2 + (t.y - posY) ** 2 }))
        .sort((a, b) => b.distSq - a.distSq);

      for (const { t } of visible) {
        const sx = t.x - posX;
        const sy = t.y - posY;
        const invDet = 1.0 / (planeX * dirY - dirX * planeY);
        const transformX = invDet * (dirY * sx - dirX * sy);
        const transformY = invDet * (-planeY * sx + planeX * sy);
        if (transformY <= 0.2) continue;
        const screenX = Math.floor((LOGICAL_W * 0.5) * (1 + transformX / transformY));
        const spriteSize = Math.min(260, Math.abs(Math.floor(LOGICAL_H / transformY)) * 0.65);
        const colIdx = clamp(Math.floor(screenX / colW), 0, RAY_COUNT - 1);
        if (transformY >= (zBuffer[colIdx] ?? 0)) continue;

        const cy = LOGICAL_H * 0.5;
        if (t.kind === 'broccoli') {
          // Stalk + fluffy green crown
          drawRoundedRect(c, screenX - spriteSize * 0.14, cy + spriteSize * 0.05, spriteSize * 0.28, spriteSize * 0.35, 6, '#84cc16', '#365314', 2);
          c.fillStyle = '#16a34a';
          c.beginPath();
          c.arc(screenX, cy - spriteSize * 0.06, spriteSize * 0.34, 0, Math.PI * 2);
          c.arc(screenX - spriteSize * 0.22, cy, spriteSize * 0.22, 0, Math.PI * 2);
          c.arc(screenX + spriteSize * 0.22, cy, spriteSize * 0.22, 0, Math.PI * 2);
          c.fill();
        } else {
          // Angry Onion bulb
          c.fillStyle = '#a855f7';
          c.beginPath();
          c.arc(screenX, cy + spriteSize * 0.06, spriteSize * 0.34, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = '#fef08a';
          c.lineWidth = 2;
          c.stroke();
        }
        // Goofy angry eyes
        c.fillStyle = '#fef08a';
        c.beginPath();
        c.arc(screenX - spriteSize * 0.12, cy, Math.max(2, spriteSize * 0.07), 0, Math.PI * 2);
        c.arc(screenX + spriteSize * 0.12, cy, Math.max(2, spriteSize * 0.07), 0, Math.PI * 2);
        c.fill();
      }

      // Crosshair reticle
      c.strokeStyle = '#fef08a';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(LOGICAL_W * 0.5, LOGICAL_H * 0.5, 14, 0, Math.PI * 2);
      c.stroke();

      // Blaster recoil silhouette
      const bx = LOGICAL_W * 0.5;
      const by = LOGICAL_H - 96 + recoil * 28;
      if (flashTimer > 0) {
        c.fillStyle = ammoKind === 'nerf' ? '#fde047' : '#22d3ee';
        c.beginPath();
        c.arc(bx, by - 12, ammoKind === 'slurpee' ? 38 : 26, 0, Math.PI * 2);
        c.fill();
      }
      drawRoundedRect(c, bx - 26, by, 52, 98, 10, ammoKind === 'nerf' ? '#f97316' : '#0284c7', '#0f172a', 3);
      drawFittedText(c, ammoKind === 'nerf' ? 'NERF' : 'SLRP', bx, by + 54, 44, 13, '#ffffff', 'center', 'bold');

      // Corner minimap radar
      const mmX = LOGICAL_W - 142;
      const mmY = 18;
      const cell = 10;
      drawRoundedRect(c, mmX - 6, mmY - 6, 132, 132, 8, 'rgba(15, 23, 42, 0.85)', '#38bdf8', 2);
      for (let r = 0; r < DOOM_MAP.length; r += 1) {
        for (let col = 0; col < DOOM_MAP[r]!.length; col += 1) {
          if ((DOOM_MAP[r]![col] ?? 0) > 0) {
            c.fillStyle = '#38bdf8';
            c.fillRect(mmX + col * cell, mmY + r * cell, cell - 1, cell - 1);
          }
        }
      }
      for (const t of targets) {
        if (!t.alive) continue;
        c.fillStyle = t.kind === 'broccoli' ? '#4ade80' : '#e879f9';
        c.beginPath();
        c.arc(mmX + t.x * cell, mmY + t.y * cell, 3, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#fde047';
      c.beginPath();
      c.arc(mmX + posX * cell, mmY + posY * cell, 3.5, 0, Math.PI * 2);
      c.fill();

      // Top HUD card
      drawPanelCard(c, 22, 18, 520, 62, 'rgba(15, 23, 42, 0.86)', '#d946ef');
      drawFittedText(c, `RETRO ARCADE — ${6 - aliveCount()}/6 BLASTED`, 40, 44, 460, 18, '#fde047', 'left', 'bold');
      drawFittedText(c, banner, 40, 66, 480, 12, '#e2e8f0', 'left');
      drawHudBar(c, 560, 30, 180, 16, (6 - aliveCount()) / 6, '#4ade80');

      if (isTouchMode(ctx)) {
        const padBtns = [
          { r: TOUCH_FWD, label: 'FWD' },
          { r: TOUCH_BACK, label: 'BACK' },
          { r: TOUCH_LEFT, label: 'L' },
          { r: TOUCH_RIGHT, label: 'R' }
        ];
        for (const b of padBtns) {
          drawRoundedRect(c, b.r.x, b.r.y, b.r.w, b.r.h, 10, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 2);
          drawFittedText(c, b.label, b.r.x + b.r.w * 0.5, b.r.y + b.r.h * 0.5 + 5, b.r.w - 10, 14, '#f8fafc', 'center', 'bold');
        }
        drawRoundedRect(c, TOUCH_SWAP.x, TOUCH_SWAP.y, TOUCH_SWAP.w, TOUCH_SWAP.h, 10, ammoKind === 'nerf' ? '#0284c7' : '#f97316', '#fde047', 2);
        drawFittedText(c, ammoKind === 'nerf' ? 'SWAP: SLRP' : 'SWAP: NERF', TOUCH_SWAP.x + TOUCH_SWAP.w * 0.5, TOUCH_SWAP.y + 31, TOUCH_SWAP.w - 14, 14, '#ffffff', 'center', 'bold');
        drawRoundedRect(c, TOUCH_FIRE.x, TOUCH_FIRE.y, TOUCH_FIRE.w, TOUCH_FIRE.h, 14, '#dc2626', '#fef08a', 3);
        drawFittedText(c, 'FIRE!', TOUCH_FIRE.x + TOUCH_FIRE.w * 0.5, TOUCH_FIRE.y + 56, TOUCH_FIRE.w - 18, 22, '#ffffff', 'center', 'bold');
      }

      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          'WASD/Arrows Move  |  Space Fire  |  Shift Swap Ammo  |  Esc Exit',
          'Move Pad + Tap FIRE  |  Swap Nerf/Slurpee  |  Back Exit'
        ),
        LOGICAL_W * 0.5,
        LOGICAL_H - 14,
        780,
        13,
        '#fef08a',
        'center',
        'bold'
      );

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Targets', value: `${6 - aliveCount()}/6` },
        { label: 'Ammo', value: ammoKind === 'nerf' ? 'Nerf Dart' : 'Slurpee Frost' },
        { label: 'Score', value: `${score}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
