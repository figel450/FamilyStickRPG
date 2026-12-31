import type { SeededRng } from '../engine/rng';
import type { MinigameResult } from '../engine/types';
import {
  advanceFixedStep,
  buildMinigameResult,
  clamp,
  computeViewportLayout,
  consumeLatchedEdges,
  createFixedStepClock,
  createHeldRepeatTracker,
  createInputLatch,
  drawFittedText,
  drawHudBar,
  drawPanelCard,
  drawRoundedRect,
  emitSoundSafe,
  ensureRng,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  latchHeldRepeat,
  latchInputEdges,
  MAX_FRAME_DT,
  resetHeldRepeatTracker,
  screenToLogical,
  stepHeldRepeat,
  type FixedStepClock,
  type HeldRepeatTracker,
  type InputLatch,
  type ViewportLayout
} from './shared';
import type { MinigameContext, MinigameController, MinigameInputState } from './types';

const LOGICAL_W = 900;
const LOGICAL_H = 540;

export type ParkSubgame = 'hub' | 'braves' | 'puttshack' | 'chess' | 'minecraft';

// --- Puttshack Bumper Physics (exported for unit tests) ---

export interface GolfBallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface GolfWall {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PUTTSHACK_BOUNDS = { left: 100, top: 120, right: 800, bottom: 420 };
export const PUTTSHACK_CUP = { x: 735, y: 270, radius: 18 };
export const PUTTSHACK_BUMPERS: readonly GolfWall[] = [
  { x: 350, y: 120, w: 28, h: 170 },
  { x: 540, y: 250, w: 28, h: 170 }
];

export const MAX_GOLF_SPEED = 1400;

function sweepSegmentAABB(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): { t: number; nx: number; ny: number } | null {
  if (x0 > minX && x0 < maxX && y0 > minY && y0 < maxY) {
    return null;
  }
  let tEnter = -1e-12;
  let tExit = 1;
  let nx = 0;
  let ny = 0;

  if (Math.abs(dx) < 1e-12) {
    if (x0 < minX || x0 > maxX) return null;
  } else {
    const invX = 1 / dx;
    let tx1 = (minX - x0) * invX;
    let tx2 = (maxX - x0) * invX;
    let curNx = -1;
    if (tx1 > tx2) {
      const tmp = tx1;
      tx1 = tx2;
      tx2 = tmp;
      curNx = 1;
    }
    if (tx1 > tEnter) {
      tEnter = tx1;
      nx = curNx;
      ny = 0;
    }
    if (tx2 < tExit) tExit = tx2;
    if (tEnter >= tExit) return null;
  }

  if (Math.abs(dy) < 1e-12) {
    if (y0 < minY || y0 > maxY) return null;
  } else {
    const invY = 1 / dy;
    let ty1 = (minY - y0) * invY;
    let ty2 = (maxY - y0) * invY;
    let curNy = -1;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
      curNy = 1;
    }
    if (ty1 > tEnter) {
      tEnter = ty1;
      nx = 0;
      ny = curNy;
    }
    if (ty2 < tExit) tExit = ty2;
    if (tEnter >= tExit) return null;
  }

  if (tEnter < 0 || tEnter > 1 || (nx === 0 && ny === 0)) return null;
  return { t: tEnter, nx, ny };
}

function isValidGolfWall(w: GolfWall | undefined): w is GolfWall {
  return Boolean(
    w &&
      Number.isFinite(w.x) &&
      Number.isFinite(w.y) &&
      Number.isFinite(w.w) &&
      Number.isFinite(w.h) &&
      w.w > 0 &&
      w.h > 0
  );
}

function ballOverlapsWall(px: number, py: number, radius: number, w: GolfWall): boolean {
  const cx = clamp(px, w.x, w.x + w.w);
  const cy = clamp(py, w.y, w.y + w.h);
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy < radius * radius;
}

function resolveBallWallOverlap(ball: GolfBallState, w: GolfWall, pushEps: number): boolean {
  const r = ball.radius;
  const cx = clamp(ball.x, w.x, w.x + w.w);
  const cy = clamp(ball.y, w.y, w.y + w.h);
  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const distSq = dx * dx + dy * dy;
  if (distSq >= r * r) {
    return false;
  }

  const bMinX = PUTTSHACK_BOUNDS.left + r;
  const bMaxX = PUTTSHACK_BOUNDS.right - r;
  const bMinY = PUTTSHACK_BOUNDS.top + r;
  const bMaxY = PUTTSHACK_BOUNDS.bottom - r;
  const hasValidBounds = bMinX <= bMaxX && bMinY <= bMaxY;
  const inBounds = (px: number, py: number): boolean =>
    hasValidBounds && px >= bMinX && px <= bMaxX && py >= bMinY && py <= bMaxY;

  // Prefer exact shortest radial separation when the center is strictly outside the raw wall AABB
  if (distSq > 1e-24) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const rx = cx + nx * (r + pushEps);
    const ry = cy + ny * (r + pushEps);
    if (inBounds(rx, ry)) {
      ball.x = rx;
      ball.y = ry;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= 1.85 * vn * nx;
        ball.vy -= 1.85 * vn * ny;
      }
      return true;
    }
  }

  const rawFaces = [
    { x: w.x - r - pushEps, y: ball.y, nx: -1, ny: 0, pen: ball.x - (w.x - r) },
    { x: w.x + w.w + r + pushEps, y: ball.y, nx: 1, ny: 0, pen: w.x + w.w + r - ball.x },
    { x: ball.x, y: w.y - r - pushEps, nx: 0, ny: -1, pen: ball.y - (w.y - r) },
    { x: ball.x, y: w.y + w.h + r + pushEps, nx: 0, ny: 1, pen: w.y + w.h + r - ball.y }
  ];

  let chosen: {
    x: number;
    y: number;
    nx: number;
    ny: number;
    score: number;
    clampedLeft: boolean;
    clampedRight: boolean;
    clampedTop: boolean;
    clampedBottom: boolean;
  } | null = null;

  if (hasValidBounds) {
    // Prefer the minimum-displacement face clamped to outer bounds that cleanly escapes the wall
    for (const f of rawFaces) {
      const clampedX = clamp(f.x, bMinX, bMaxX);
      const clampedY = clamp(f.y, bMinY, bMaxY);
      if (ballOverlapsWall(clampedX, clampedY, r, w)) {
        continue;
      }
      const moveDistSq = (clampedX - ball.x) * (clampedX - ball.x) + (clampedY - ball.y) * (clampedY - ball.y);
      if (!chosen || moveDistSq < chosen.score) {
        chosen = {
          x: clampedX,
          y: clampedY,
          nx: f.nx,
          ny: f.ny,
          score: moveDistSq,
          clampedLeft: f.x < bMinX,
          clampedRight: f.x > bMaxX,
          clampedTop: f.y < bMinY,
          clampedBottom: f.y > bMaxY
        };
      }
    }
  }

  if (!chosen) {
    // Impossible geometry fallback (e.g. radius larger than half playfield): pick unconstrained minimum face
    for (const f of rawFaces) {
      if (!chosen || f.pen < chosen.score) {
        chosen = {
          x: f.x,
          y: f.y,
          nx: f.nx,
          ny: f.ny,
          score: f.pen,
          clampedLeft: false,
          clampedRight: false,
          clampedTop: false,
          clampedBottom: false
        };
      }
    }
  }

  if (chosen) {
    ball.x = chosen.x;
    ball.y = chosen.y;
    const vn = ball.vx * chosen.nx + ball.vy * chosen.ny;
    if (vn < 0) {
      ball.vx -= 1.85 * vn * chosen.nx;
      ball.vy -= 1.85 * vn * chosen.ny;
    }
    if (chosen.clampedLeft && ball.vx < 0) ball.vx = -ball.vx * 0.85;
    else if (chosen.clampedRight && ball.vx > 0) ball.vx = -ball.vx * 0.85;
    if (chosen.clampedTop && ball.vy < 0) ball.vy = -ball.vy * 0.85;
    else if (chosen.clampedBottom && ball.vy > 0) ball.vy = -ball.vy * 0.85;
  }
  return true;
}

export function stepMiniGolfBall(
  ball: GolfBallState,
  walls: readonly GolfWall[],
  dt: number
): boolean {
  if (!Array.isArray(walls)) return false;
  if (
    !ball ||
    !Number.isFinite(ball.x) ||
    !Number.isFinite(ball.y) ||
    !Number.isFinite(ball.vx) ||
    !Number.isFinite(ball.vy) ||
    !Number.isFinite(ball.radius) ||
    ball.radius <= 0 ||
    !Number.isFinite(dt) ||
    dt <= 0
  ) {
    return false;
  }

  const clampedDt = Math.min(dt, MAX_FRAME_DT);
  let speed = Math.hypot(ball.vx, ball.vy);
  if (!Number.isFinite(speed)) {
    const absMax = Math.max(Math.abs(ball.vx), Math.abs(ball.vy));
    if (absMax > 0) {
      ball.vx = (ball.vx / absMax) * MAX_GOLF_SPEED;
      ball.vy = (ball.vy / absMax) * MAX_GOLF_SPEED;
      speed = Math.hypot(ball.vx, ball.vy);
    } else {
      ball.vx = 0;
      ball.vy = 0;
      speed = 0;
    }
  }
  if (speed > MAX_GOLF_SPEED) {
    const scale = MAX_GOLF_SPEED / speed;
    ball.vx *= scale;
    ball.vy *= scale;
    speed = MAX_GOLF_SPEED;
  }
  const maxMovePerSub = Math.max(0.5, ball.radius * 0.45);
  const numSubSteps = Math.max(1, Math.min(64, Math.ceil((speed * clampedDt) / maxMovePerSub)));
  const subDt = clampedDt / numSubSteps;
  const pushEps = Math.min(1e-4, ball.radius * 0.01);
  let bounced = false;

  for (let s = 0; s < numSubSteps; s += 1) {
    // Resolve pre-existing overlap on BOTH swept and non-swept substeps so straddling balls bounce instead of tunneling
    let resolvedOverlap = false;
    for (const w of walls) {
      if (!isValidGolfWall(w)) continue;
      if (resolveBallWallOverlap(ball, w, pushEps)) {
        bounced = true;
        resolvedOverlap = true;
      }
    }
    if (resolvedOverlap) {
      if (ball.x - ball.radius < PUTTSHACK_BOUNDS.left) {
        ball.x = PUTTSHACK_BOUNDS.left + ball.radius;
        if (ball.vx < 0) ball.vx = -ball.vx * 0.85;
      } else if (ball.x + ball.radius > PUTTSHACK_BOUNDS.right) {
        ball.x = PUTTSHACK_BOUNDS.right - ball.radius;
        if (ball.vx > 0) ball.vx = -ball.vx * 0.85;
      }
      if (ball.y - ball.radius < PUTTSHACK_BOUNDS.top) {
        ball.y = PUTTSHACK_BOUNDS.top + ball.radius;
        if (ball.vy < 0) ball.vy = -ball.vy * 0.85;
      } else if (ball.y + ball.radius > PUTTSHACK_BOUNDS.bottom) {
        ball.y = PUTTSHACK_BOUNDS.bottom - ball.radius;
        if (ball.vy > 0) ball.vy = -ball.vy * 0.85;
      }
    }

    const prevX = ball.x;
    const prevY = ball.y;
    const stepDist = Math.hypot(ball.vx * subDt, ball.vy * subDt);
    if (stepDist > Math.max(0.01, ball.radius * 0.5)) {
      let remDt = subDt;
      for (let b = 0; b < 4 && remDt > 1e-12; b += 1) {
        const moveX = ball.vx * remDt;
        const moveY = ball.vy * remDt;
        let earliest: { t: number; nx: number; ny: number } | null = null;
        for (const w of walls) {
          if (!isValidGolfWall(w)) continue;
          const hit = sweepSegmentAABB(
            ball.x,
            ball.y,
            moveX,
            moveY,
            w.x - ball.radius,
            w.y - ball.radius,
            w.x + w.w + ball.radius,
            w.y + w.h + ball.radius
          );
          if (hit && (!earliest || hit.t < earliest.t)) {
            earliest = hit;
          }
        }
        if (!earliest) {
          ball.x += moveX;
          ball.y += moveY;
          break;
        }
        bounced = true;
        ball.x += moveX * earliest.t + earliest.nx * pushEps;
        ball.y += moveY * earliest.t + earliest.ny * pushEps;
        const vn = ball.vx * earliest.nx + ball.vy * earliest.ny;
        if (vn < 0) {
          ball.vx -= 1.85 * vn * earliest.nx;
          ball.vy -= 1.85 * vn * earliest.ny;
        }
        remDt *= 1 - earliest.t;
      }
    } else {
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;
    }

    // Outer bounds reflection
    if (ball.x - ball.radius < PUTTSHACK_BOUNDS.left) {
      ball.x = PUTTSHACK_BOUNDS.left + ball.radius;
      ball.vx = Math.abs(ball.vx) * 0.85;
      bounced = true;
    } else if (ball.x + ball.radius > PUTTSHACK_BOUNDS.right) {
      ball.x = PUTTSHACK_BOUNDS.right - ball.radius;
      ball.vx = -Math.abs(ball.vx) * 0.85;
      bounced = true;
    }
    if (ball.y - ball.radius < PUTTSHACK_BOUNDS.top) {
      ball.y = PUTTSHACK_BOUNDS.top + ball.radius;
      ball.vy = Math.abs(ball.vy) * 0.85;
      bounced = true;
    } else if (ball.y + ball.radius > PUTTSHACK_BOUNDS.bottom) {
      ball.y = PUTTSHACK_BOUNDS.bottom - ball.radius;
      ball.vy = -Math.abs(ball.vy) * 0.85;
      bounced = true;
    }

    // Interior bumper walls (resolve along penetration vector from previous position, with bounds-aware fallback)
    for (const w of walls) {
      if (!isValidGolfWall(w)) continue;
      if (!ballOverlapsWall(ball.x, ball.y, ball.radius, w)) continue;
      bounced = true;
      const prevCx = clamp(prevX, w.x, w.x + w.w);
      const prevCy = clamp(prevY, w.y, w.y + w.h);
      const pdx = prevX - prevCx;
      const pdy = prevY - prevCy;
      if (Math.hypot(pdx, pdy) > 1e-6) {
        if (Math.abs(pdx) >= Math.abs(pdy)) {
          ball.x = pdx >= 0 ? w.x + w.w + ball.radius : w.x - ball.radius;
          ball.vx = pdx >= 0 ? Math.abs(ball.vx) * 0.85 : -Math.abs(ball.vx) * 0.85;
        } else {
          ball.y = pdy >= 0 ? w.y + w.h + ball.radius : w.y - ball.radius;
          ball.vy = pdy >= 0 ? Math.abs(ball.vy) * 0.85 : -Math.abs(ball.vy) * 0.85;
        }
      } else {
        resolveBallWallOverlap(ball, w, pushEps);
      }
    }

    // Re-apply outer bounds clamping after interior bumper resolution
    if (ball.x - ball.radius < PUTTSHACK_BOUNDS.left) {
      ball.x = PUTTSHACK_BOUNDS.left + ball.radius;
      if (ball.vx < 0) ball.vx = -ball.vx * 0.85;
      bounced = true;
    } else if (ball.x + ball.radius > PUTTSHACK_BOUNDS.right) {
      ball.x = PUTTSHACK_BOUNDS.right - ball.radius;
      if (ball.vx > 0) ball.vx = -ball.vx * 0.85;
      bounced = true;
    }
    if (ball.y - ball.radius < PUTTSHACK_BOUNDS.top) {
      ball.y = PUTTSHACK_BOUNDS.top + ball.radius;
      if (ball.vy < 0) ball.vy = -ball.vy * 0.85;
      bounced = true;
    } else if (ball.y + ball.radius > PUTTSHACK_BOUNDS.bottom) {
      ball.y = PUTTSHACK_BOUNDS.bottom - ball.radius;
      if (ball.vy > 0) ball.vy = -ball.vy * 0.85;
      bounced = true;
    }
  }

  // Exponential damping friction
  const damping = Math.exp(-1.55 * clampedDt);
  ball.vx *= damping;
  ball.vy *= damping;
  if (Math.hypot(ball.vx, ball.vy) < 8) {
    ball.vx = 0;
    ball.vy = 0;
  }
  return bounced;
}

// --- Real 8x8 Chess Gazebo Mate-in-1 Verifier (exported for unit tests) ---

export interface ChessPiece {
  color: 'w' | 'b';
  kind: 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
}

export interface ChessCoord {
  file: number; // 0='a' .. 7='h'
  rank: number; // 0='1' .. 7='8'
}

export interface ChessPuzzleDef {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  readonly pieces: ReadonlyArray<{ coord: string; piece: ChessPiece }>;
  readonly solutionFrom: string;
  readonly solutionTo: string;
}

export const CHESS_PUZZLES: readonly ChessPuzzleDef[] = [
  {
    id: 'back_rank',
    title: 'Back-Rank Breeze',
    hint: 'Deliver a back-rank checkmate with your White Rook!',
    pieces: [
      { coord: 'g1', piece: { color: 'w', kind: 'K' } },
      { coord: 'd1', piece: { color: 'w', kind: 'R' } },
      { coord: 'g8', piece: { color: 'b', kind: 'K' } },
      { coord: 'f7', piece: { color: 'b', kind: 'P' } },
      { coord: 'g7', piece: { color: 'b', kind: 'P' } },
      { coord: 'h7', piece: { color: 'b', kind: 'P' } }
    ],
    solutionFrom: 'd1',
    solutionTo: 'd8'
  },
  {
    id: 'gazebo_queen',
    title: 'Gazebo Queen Corner',
    hint: 'White Queen mates right beside the protected corner!',
    pieces: [
      { coord: 'f6', piece: { color: 'w', kind: 'K' } },
      { coord: 'g6', piece: { color: 'w', kind: 'Q' } },
      { coord: 'h8', piece: { color: 'b', kind: 'K' } }
    ],
    solutionFrom: 'g6',
    solutionTo: 'g7'
  },
  {
    id: 'two_rook_roller',
    title: 'Two-Rook Roller',
    hint: 'Lift the b6 Rook to the top rank!',
    pieces: [
      { coord: 'g1', piece: { color: 'w', kind: 'K' } },
      { coord: 'a7', piece: { color: 'w', kind: 'R' } },
      { coord: 'b6', piece: { color: 'w', kind: 'R' } },
      { coord: 'h8', piece: { color: 'b', kind: 'K' } }
    ],
    solutionFrom: 'b6',
    solutionTo: 'b8'
  }
] as const;

export function parseChessCoord(sq: string): ChessCoord | null {
  if (typeof sq !== 'string' || sq.length !== 2) return null;
  const f = sq.charCodeAt(0) - 97;
  const r = Number.parseInt(sq[1] ?? '', 10) - 1;
  if (f < 0 || f > 7 || !Number.isInteger(r) || r < 0 || r > 7) return null;
  return { file: f, rank: r };
}

type ChessBoard = (ChessPiece | null)[][];

export function buildChessBoard(puzzle: ChessPuzzleDef): ChessBoard {
  const board: ChessBoard = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null));
  for (const item of puzzle.pieces) {
    const c = parseChessCoord(item.coord);
    if (c) board[c.rank]![c.file] = { ...item.piece };
  }
  return board;
}

function isPathClear(board: ChessBoard, from: ChessCoord, to: ChessCoord): boolean {
  const df = Math.sign(to.file - from.file);
  const dr = Math.sign(to.rank - from.rank);
  let f = from.file + df;
  let r = from.rank + dr;
  while (f !== to.file || r !== to.rank) {
    if (board[r]?.[f] !== null) return false;
    f += df;
    r += dr;
  }
  return true;
}

function canPieceAttack(board: ChessBoard, from: ChessCoord, to: ChessCoord, piece: ChessPiece): boolean {
  const df = to.file - from.file;
  const dr = to.rank - from.rank;
  const af = Math.abs(df);
  const ar = Math.abs(dr);
  if (af === 0 && ar === 0) return false;
  switch (piece.kind) {
    case 'K':
      return af <= 1 && ar <= 1;
    case 'R':
      return (df === 0 || dr === 0) && isPathClear(board, from, to);
    case 'B':
      return af === ar && isPathClear(board, from, to);
    case 'Q':
      return (df === 0 || dr === 0 || af === ar) && isPathClear(board, from, to);
    case 'N':
      return (af === 1 && ar === 2) || (af === 2 && ar === 1);
    case 'P': {
      const dir = piece.color === 'w' ? 1 : -1;
      return dr === dir && af === 1;
    }
  }
}

export function isSquareAttacked(
  board: ChessBoard,
  target: ChessCoord,
  byColor: 'w' | 'b'
): boolean {
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const p = board[r]?.[f];
      if (p && p.color === byColor && canPieceAttack(board, { file: f, rank: r }, target, p)) {
        return true;
      }
    }
  }
  return false;
}

function findKing(board: ChessBoard, color: 'w' | 'b'): ChessCoord | null {
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const p = board[r]?.[f];
      if (p && p.color === color && p.kind === 'K') {
        return { file: f, rank: r };
      }
    }
  }
  return null;
}

function cloneBoard(board: ChessBoard): ChessBoard {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function canPieceMove(board: ChessBoard, from: ChessCoord, to: ChessCoord, piece: ChessPiece): boolean {
  const dest = board[to.rank]?.[to.file] ?? null;
  if (dest && dest.color === piece.color) return false;
  if (piece.kind === 'P') {
    const dir = piece.color === 'w' ? 1 : -1;
    if (to.file === from.file && to.rank === from.rank + dir && dest === null) return true;
    if (Math.abs(to.file - from.file) === 1 && to.rank === from.rank + dir && dest !== null) return true;
    return false;
  }
  return canPieceAttack(board, from, to, piece);
}

export function isValidChessSolution(puzzleIdx: number, fromSq: string, toSq: string): boolean {
  const puzzle = CHESS_PUZZLES[puzzleIdx];
  if (!puzzle) return false;
  const from = parseChessCoord(fromSq);
  const to = parseChessCoord(toSq);
  if (!from || !to) return false;

  const board = buildChessBoard(puzzle);
  const piece = board[from.rank]?.[from.file];
  if (!piece || piece.color !== 'w') return false;
  if (!canPieceMove(board, from, to, piece)) return false;

  const nextBoard = cloneBoard(board);
  nextBoard[to.rank]![to.file] = piece;
  nextBoard[from.rank]![from.file] = null;

  const whiteKing = findKing(nextBoard, 'w');
  if (whiteKing && isSquareAttacked(nextBoard, whiteKing, 'b')) return false;

  const blackKing = findKing(nextBoard, 'b');
  if (!blackKing || !isSquareAttacked(nextBoard, blackKing, 'w')) return false;

  // Verify Black has NO legal move escaping check (true checkmate!)
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const bp = nextBoard[r]?.[f];
      if (!bp || bp.color !== 'b') continue;
      for (let tr = 0; tr < 8; tr += 1) {
        for (let tf = 0; tf < 8; tf += 1) {
          if (!canPieceMove(nextBoard, { file: f, rank: r }, { file: tf, rank: tr }, bp)) continue;
          const tryB = cloneBoard(nextBoard);
          tryB[tr]![tf] = bp;
          tryB[r]![f] = null;
          const bk = findKing(tryB, 'b');
          if (bk && !isSquareAttacked(tryB, bk, 'w')) {
            return false; // Escape exists!
          }
        }
      }
    }
  }
  return true;
}

// --- Minecraft Voxel Dig Values ---

export type VoxelKind = 'empty' | 'dirt' | 'stone' | 'coal' | 'iron' | 'diamond';

export const VOXEL_POINTS: Readonly<Record<VoxelKind, number>> = {
  empty: 0,
  dirt: 5,
  stone: 10,
  coal: 20,
  iron: 35,
  diamond: 100
};

const VOXEL_COLORS: Readonly<Record<VoxelKind, string>> = {
  empty: '#0f172a',
  dirt: '#78350f',
  stone: '#64748b',
  coal: '#1e293b',
  iron: '#cbd5e1',
  diamond: '#22d3ee'
};

const BACK_BTN = { x: 28, y: 478, w: 112, h: 42 };

const HUB_CARDS = [
  { id: 'braves', label: 'Braves Batting', desc: '3 pitches — time the sweet spot!', x: 84, y: 120, w: 344, h: 150, color: '#dc2626' },
  { id: 'puttshack', label: 'Puttshack Mini-Golf', desc: 'Bank shots off neon bumpers!', x: 472, y: 120, w: 344, h: 150, color: '#7c3aed' },
  { id: 'chess', label: 'Chess Gazebo Tactics', desc: '3 real Mate-in-1 puzzles!', x: 84, y: 300, w: 344, h: 150, color: '#0f766e' },
  { id: 'minecraft', label: 'Minecraft Voxel Dig', desc: 'Mine diamond clusters (20s)!', x: 472, y: 300, w: 344, h: 150, color: '#2563eb' }
] as const;

export function createParkGamesMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let rng: SeededRng = ensureRng(undefined, 'park_games');
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let mode: ParkSubgame = 'hub';
  let hubCursor = 0;
  let subgameBestScores: Record<Exclude<ParkSubgame, 'hub'>, number> = {
    braves: 0,
    puttshack: 0,
    chess: 0,
    minecraft: 0
  };
  let totalScore = 0;
  let cleared = new Set<Exclude<ParkSubgame, 'hub'>>();
  let banner = 'Pick a Park & Arcade game!';
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let vTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldLeft = false;
  let heldRight = false;
  let heldUp = false;
  let heldDown = false;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  // Braves state
  let bravesPitchesLeft = 3;
  let pitchProgress = 0;
  let bravesRuns = 0;
  let bravesHits = 0;
  let bravesRunScore = 0;
  let bravesActive = false;
  let bravesFeedback = '';

  // Puttshack state
  let golfBall: GolfBallState = { x: 155, y: 270, vx: 0, vy: 0, radius: 12 };
  let golfAimAngle = -0.35;
  let golfPower = 0.72;
  let golfStrokes = 0;
  let golfRolling = false;

  // Chess state
  let chessIdx = 0;
  let chessSelectedFrom: string | null = null;
  let chessRunScore = 0;
  let chessCursorCol = 3;
  let chessCursorRow = 0;

  // Minecraft state
  const gridCols = 6;
  const gridRows = 5;
  let voxelGrid: VoxelKind[][] = [];
  let digTimeLeft = 20;
  let digScore = 0;
  let digCount = 0;
  let digCursorRow = 0;
  let digCursorCol = 0;

  const recomputeTotalScore = (): void => {
    totalScore =
      subgameBestScores.braves +
      subgameBestScores.puttshack +
      subgameBestScores.chess +
      subgameBestScores.minecraft;
  };

  const recordSubgameScore = (sub: Exclude<ParkSubgame, 'hub'>, runScore: number): void => {
    const clean = Math.max(0, Math.round(Number.isFinite(runScore) ? runScore : 0));
    if (clean > subgameBestScores[sub]) {
      subgameBestScores[sub] = clean;
      recomputeTotalScore();
    }
  };

  const initVoxelGrid = (): void => {
    voxelGrid = [];
    for (let r = 0; r < gridRows; r += 1) {
      const row: VoxelKind[] = [];
      for (let c = 0; c < gridCols; c += 1) {
        const roll = rng.next();
        if (roll < 0.14) row.push('diamond');
        else if (roll < 0.3) row.push('iron');
        else if (roll < 0.5) row.push('coal');
        else if (roll < 0.75) row.push('stone');
        else row.push('dirt');
      }
      voxelGrid.push(row);
    }
    // Guarantee at least one diamond
    voxelGrid[2]![4] = 'diamond';
    digTimeLeft = 20;
    digScore = 0;
    digCount = 0;
    digCursorRow = 2;
    digCursorCol = 4;
  };

  const resetGolf = (): void => {
    golfBall = { x: 155, y: 270, vx: 0, vy: 0, radius: 12 };
    golfAimAngle = -0.32;
    golfPower = 0.78;
    golfStrokes = 0;
    golfRolling = false;
  };

  const resetBraves = (): void => {
    bravesPitchesLeft = 3;
    pitchProgress = 0;
    bravesRuns = 0;
    bravesHits = 0;
    bravesRunScore = 0;
    bravesActive = true;
    bravesFeedback = 'Swing right as the ball crosses home plate!';
  };

  const enterSubgame = (sub: ParkSubgame): void => {
    mode = sub;
    if (sub === 'braves') resetBraves();
    else if (sub === 'puttshack') resetGolf();
    else if (sub === 'chess') {
      chessIdx = 0;
      chessSelectedFrom = null;
      chessRunScore = 0;
      chessCursorCol = 3;
      chessCursorRow = 0;
      banner = CHESS_PUZZLES[0]!.hint;
    } else if (sub === 'minecraft') {
      initVoxelGrid();
      banner = 'Mine diamonds & combos before time runs out (dig 3+ to clear)!';
    } else {
      banner = 'Choose any Park & Arcade game (clear 1+ to claim victory)!';
    }
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    rng = ensureRng(nextCtx.rng, 'park_games');
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    hubCursor = 0;
    subgameBestScores = { braves: 0, puttshack: 0, chess: 0, minecraft: 0 };
    totalScore = 0;
    cleared = new Set();
    heldLeft = false;
    heldRight = false;
    heldUp = false;
    heldDown = false;
    resetHeldRepeatTracker(hTracker);
    resetHeldRepeatTracker(vTracker);
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
    banner = 'Choose any Park & Arcade game (clear 1+ to claim victory)!';

    const requested = typeof nextCtx.meta?.['subgame'] === 'string' ? nextCtx.meta['subgame'] : 'hub';
    if (requested === 'braves' || requested === 'puttshack' || requested === 'chess' || requested === 'minecraft') {
      enterSubgame(requested);
    } else {
      mode = 'hub';
    }
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    const completed = cleared.size >= 1;
    const itemsAwarded: Record<string, number> = {};
    if (cleared.has('braves')) itemsAwarded['braves_ticket'] = 1;
    if (cleared.has('puttshack')) itemsAwarded['puttshack_card'] = 1;
    if (cleared.has('chess')) itemsAwarded['chess_clock'] = 1;
    const result = buildMinigameResult({
      minigameId: 'park_games',
      completed,
      score: Math.max(0, totalScore),
      statRewards: {
        fun: Math.max(6, cleared.size * 6 + 4),
        intel: cleared.has('chess') ? 6 : 2,
        strength: cleared.has('braves') ? 5 : 1,
        crafting: cleared.has('minecraft') ? 5 : 1,
        xp: Math.max(20, cleared.size * 30)
      },
      ...(Object.keys(itemsAwarded).length > 0 ? { itemsAwarded } : {}),
      minutesSpent: 25,
      summaryText: `Park & Arcade session complete! Cleared ${Array.from(cleared).join(', ') || 'warm-up'} (Score ${totalScore}).`,
      soundCues: [{ id: completed ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const swingBraves = (): void => {
    if (mode !== 'braves' || !bravesActive) return;
    const diff = Math.abs(pitchProgress - 0.85);
    let gained = 0;
    if (diff <= 0.06) {
      gained = 100;
      bravesRuns += 2;
      bravesHits += 1;
      bravesFeedback = 'HOME RUN! +100';
      emitSoundSafe(ctx, 'coin_pickup');
    } else if (diff <= 0.14) {
      gained = 60;
      bravesRuns += 1;
      bravesHits += 1;
      bravesFeedback = 'DOUBLE! +60';
      emitSoundSafe(ctx, 'ui_confirm');
    } else if (diff <= 0.24) {
      gained = 30;
      bravesHits += 1;
      bravesFeedback = 'SINGLE! +30';
      emitSoundSafe(ctx, 'ui_confirm', 0.6);
    } else {
      bravesFeedback = 'STRIKE!';
      emitSoundSafe(ctx, 'ui_deny');
    }
    bravesRunScore += gained;
    recordSubgameScore('braves', bravesRunScore);
    bravesPitchesLeft -= 1;
    pitchProgress = 0;
    if (bravesPitchesLeft <= 0) {
      bravesActive = false;
      if (bravesHits >= 1) {
        cleared.add('braves');
        banner = `Braves cleared! ${bravesHits} hit(s), ${bravesRuns} runs (Score ${totalScore}).`;
      } else {
        banner = '0 hits — step back up and try for a base hit!';
      }
      mode = 'hub';
    }
  };

  const puttGolf = (): void => {
    if (mode !== 'puttshack' || golfRolling) return;
    const speed = 260 + clamp(golfPower, 0.1, 1) * 520;
    golfBall.vx = Math.cos(golfAimAngle) * speed;
    golfBall.vy = Math.sin(golfAimAngle) * speed;
    golfStrokes += 1;
    golfRolling = true;
    emitSoundSafe(ctx, 'jump', 0.6, 1.3);
  };

  const digVoxel = (row: number, col: number): boolean => {
    if (mode !== 'minecraft') return false;
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row >= gridRows || col < 0 || col >= gridCols) {
      return false;
    }
    const kind = voxelGrid[row]?.[col] ?? 'empty';
    if (kind === 'empty') return false;
    voxelGrid[row]![col] = 'empty';
    digCount += 1;
    // Adjacent cluster combo bonus
    let combo = 0;
    const dirs: readonly [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      const nKind = voxelGrid[row + dr]?.[col + dc];
      if (nKind === kind) combo += 1;
    }
    const pts = VOXEL_POINTS[kind] + combo * 10;
    digScore += pts;
    recordSubgameScore('minecraft', digScore);
    banner = `Mined ${kind.toUpperCase()} +${pts}${combo > 0 ? ` (Cluster x${combo + 1})` : ''}`;
    emitSoundSafe(ctx, kind === 'diamond' ? 'coin_pickup' : 'ui_confirm', 0.7, kind === 'diamond' ? 1.4 : 1.0);
    return true;
  };

  const attemptChessMove = (fromSq: string, toSq: string): boolean => {
    if (isValidChessSolution(chessIdx, fromSq, toSq)) {
      chessRunScore += 90;
      recordSubgameScore('chess', chessRunScore);
      banner = `CHECKMATE! ${fromSq}->${toSq} solved!`;
      emitSoundSafe(ctx, 'coin_pickup');
      if (chessIdx + 1 >= CHESS_PUZZLES.length) {
        cleared.add('chess');
        mode = 'hub';
      } else {
        chessIdx += 1;
        banner = CHESS_PUZZLES[chessIdx]!.hint;
      }
      chessSelectedFrom = null;
      return true;
    }
    banner = `Illegal or not mate (${fromSq}->${toSq}). Try again!`;
    emitSoundSafe(ctx, 'ui_deny');
    chessSelectedFrom = null;
    return false;
  };

  const handleChessSquareTap = (coord: string): void => {
    const puzzle = CHESS_PUZZLES[chessIdx] ?? CHESS_PUZZLES[0]!;
    const board = buildChessBoard(puzzle);
    const parsed = parseChessCoord(coord);
    const pieceAt = parsed ? board[parsed.rank]?.[parsed.file] ?? null : null;
    if (!chessSelectedFrom) {
      if (pieceAt && pieceAt.color === 'w') {
        chessSelectedFrom = coord;
      }
      return;
    }
    if (pieceAt && pieceAt.color === 'w' && coord !== chessSelectedFrom) {
      chessSelectedFrom = coord;
      return;
    }
    attemptChessMove(chessSelectedFrom, coord);
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    const edges = consumeLatchedEdges(latch);

    if (mode !== 'hub' && edges.secondaryJustPressed) {
      enterSubgame('hub');
      return;
    }

    if (mode === 'hub') {
      const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
      if (hDir < 0 && hubCursor % 2 === 1) hubCursor -= 1;
      else if (hDir > 0 && hubCursor % 2 === 0) hubCursor += 1;
      const vDir = stepHeldRepeat(vTracker, heldUp, heldDown, dt);
      if (vDir < 0 && hubCursor >= 2) hubCursor -= 2;
      else if (vDir > 0 && hubCursor < 2) hubCursor += 2;
      if (edges.secondaryJustPressed && cleared.size >= 1) {
        finishOnce();
        return;
      }
      if (edges.actionJustPressed) {
        const card = HUB_CARDS[hubCursor];
        if (card) enterSubgame(card.id);
      }
    } else if (mode === 'braves' && bravesActive) {
      pitchProgress += 0.92 * dt;
      if (edges.actionJustPressed) {
        swingBraves();
        return;
      }
      if (pitchProgress >= 1.18) {
        bravesPitchesLeft -= 1;
        pitchProgress = 0;
        bravesFeedback = 'CALLED STRIKE!';
        if (bravesPitchesLeft <= 0) {
          bravesActive = false;
          if (bravesHits >= 1) {
            cleared.add('braves');
            banner = `Braves cleared! ${bravesHits} hit(s), ${bravesRuns} runs.`;
          } else {
            banner = '0 hits — step back up and try for a base hit!';
          }
          mode = 'hub';
        }
      }
    } else if (mode === 'puttshack') {
      if (golfRolling) {
        const bounced = stepMiniGolfBall(golfBall, PUTTSHACK_BUMPERS, dt);
        if (bounced) emitSoundSafe(ctx, 'ui_confirm', 0.4, 1.4);
        const distCup = Math.hypot(golfBall.x - PUTTSHACK_CUP.x, golfBall.y - PUTTSHACK_CUP.y);
        if (distCup <= PUTTSHACK_CUP.radius) {
          const pts = Math.max(40, 140 - golfStrokes * 30);
          recordSubgameScore('puttshack', pts);
          cleared.add('puttshack');
          banner = `SUNK IT in ${golfStrokes} stroke(s)! +${pts}`;
          emitSoundSafe(ctx, 'minigame_win');
          mode = 'hub';
          return;
        }
        if (golfBall.vx === 0 && golfBall.vy === 0) {
          golfRolling = false;
          if (golfStrokes >= 3) {
            banner = '3 strokes used — missed cup. Retry Puttshack!';
            mode = 'hub';
          }
        }
      } else {
        if (heldUp) golfAimAngle = clamp(golfAimAngle - 1.8 * dt, -1.2, 1.2);
        if (heldDown) golfAimAngle = clamp(golfAimAngle + 1.8 * dt, -1.2, 1.2);
        if (heldLeft) golfPower = clamp(golfPower - 0.9 * dt, 0.2, 1);
        if (heldRight) golfPower = clamp(golfPower + 0.9 * dt, 0.2, 1);
        if (edges.actionJustPressed) {
          puttGolf();
        }
      }
    } else if (mode === 'chess') {
      const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
      if (hDir !== 0) chessCursorCol = clamp(chessCursorCol + hDir, 0, 7);
      const vDir = stepHeldRepeat(vTracker, heldDown, heldUp, dt);
      if (vDir !== 0) chessCursorRow = clamp(chessCursorRow + vDir, 0, 7);
      if (edges.actionJustPressed) {
        const coord = `${String.fromCharCode(97 + chessCursorCol)}${chessCursorRow + 1}`;
        handleChessSquareTap(coord);
      }
    } else if (mode === 'minecraft') {
      const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
      if (hDir !== 0) digCursorCol = clamp(digCursorCol + hDir, 0, gridCols - 1);
      const vDir = stepHeldRepeat(vTracker, heldUp, heldDown, dt);
      if (vDir !== 0) digCursorRow = clamp(digCursorRow + vDir, 0, gridRows - 1);
      if (edges.actionJustPressed) {
        digVoxel(digCursorRow, digCursorCol);
      }
      digTimeLeft = Math.max(0, digTimeLeft - dt);
      if (digTimeLeft <= 0) {
        if (digCount >= 3) {
          cleared.add('minecraft');
          banner = `Voxel Dig cleared! ${digCount} blocks mined (+${digScore} pts).`;
        } else {
          banner = `Only ${digCount}/3 blocks mined — keep digging next round!`;
        }
        mode = 'hub';
      }
    }
  };

  return {
    id: 'park_games',
    title: 'Park & Arcade Hub (4-in-1)',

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
      heldLeft = input.left;
      heldRight = input.right;
      heldUp = input.up;
      heldDown = input.down;
      latchHeldRepeat(hTracker, heldLeft, heldRight);
      if (mode === 'chess') {
        latchHeldRepeat(vTracker, heldDown, heldUp);
      } else {
        latchHeldRepeat(vTracker, heldUp, heldDown);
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
      if (type === 'select_game' && typeof payload === 'string') {
        if (payload === 'hub' || payload === 'braves' || payload === 'puttshack' || payload === 'chess' || payload === 'minecraft') {
          enterSubgame(payload);
        }
        return;
      }
      if (type === 'back_to_hub') {
        enterSubgame('hub');
        return;
      }
      if (type === 'finish_hub') {
        finishOnce();
        return;
      }
      if (type === 'swing' && mode === 'braves') {
        swingBraves();
        return;
      }
      if (type === 'putt' && mode === 'puttshack') {
        if (payload && typeof payload === 'object') {
          const obj = payload as { angle?: number; power?: number };
          if (typeof obj.angle === 'number' && Number.isFinite(obj.angle)) golfAimAngle = obj.angle;
          if (typeof obj.power === 'number' && Number.isFinite(obj.power)) golfPower = clamp(obj.power, 0.1, 1);
        }
        puttGolf();
        return;
      }
      if (type === 'chess_move' && mode === 'chess' && payload && typeof payload === 'object') {
        const mv = payload as { from?: unknown; to?: unknown };
        if (typeof mv.from === 'string' && typeof mv.to === 'string') {
          attemptChessMove(mv.from, mv.to);
        }
        return;
      }
      if (type === 'dig' && mode === 'minecraft' && payload && typeof payload === 'object') {
        const d = payload as { row?: unknown; col?: unknown };
        if (typeof d.row === 'number' && typeof d.col === 'number') {
          digVoxel(d.row, d.col);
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
        if (mode !== 'hub' && isPointInRect(mapped.x, mapped.y, BACK_BTN.x, BACK_BTN.y, BACK_BTN.w, BACK_BTN.h)) {
          enterSubgame('hub');
          return;
        }
        if (mode === 'hub') {
          for (let i = 0; i < HUB_CARDS.length; i += 1) {
            const card = HUB_CARDS[i]!;
            if (isPointInRect(mapped.x, mapped.y, card.x, card.y, card.w, card.h)) {
              hubCursor = i;
              enterSubgame(card.id);
              return;
            }
          }
          if (isPointInRect(mapped.x, mapped.y, 320, 466, 260, 52)) finishOnce();
        } else if (mode === 'braves') {
          swingBraves();
        } else if (mode === 'puttshack') {
          golfAimAngle = Math.atan2(mapped.y - golfBall.y, mapped.x - golfBall.x);
          puttGolf();
        } else if (mode === 'chess') {
          const bx = 266;
          const by = 112;
          const sq = 46;
          const col = Math.floor((mapped.x - bx) / sq);
          const row = 7 - Math.floor((mapped.y - by) / sq);
          if (col >= 0 && col < 8 && row >= 0 && row < 8) {
            chessCursorCol = col;
            chessCursorRow = row;
            const coord = `${String.fromCharCode(97 + col)}${row + 1}`;
            handleChessSquareTap(coord);
          }
        } else if (mode === 'minecraft') {
          const gx = 210;
          const gy = 132;
          const cell = 64;
          const col = Math.floor((mapped.x - gx) / cell);
          const row = Math.floor((mapped.y - gy) / cell);
          if (row >= 0 && row < gridRows && col >= 0 && col < gridCols) {
            digCursorRow = row;
            digCursorCol = col;
          }
          digVoxel(row, col);
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;

      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      drawPanelCard(c, 28, 16, LOGICAL_W - 56, 62, 'rgba(30, 41, 59, 0.94)', '#38bdf8');
      drawFittedText(c, `PARK & ARCADE — ${mode.toUpperCase()}`, 48, 46, 460, 20, '#fde047', 'left', 'bold');
      drawFittedText(c, banner, 48, 68, 560, 12, '#bae6fd', 'left');
      drawFittedText(c, `Score ${totalScore}  |  Cleared ${cleared.size}/4`, 850, 48, 220, 16, '#4ade80', 'right', 'bold');

      if (mode === 'hub') {
        for (let i = 0; i < HUB_CARDS.length; i += 1) {
          const card = HUB_CARDS[i]!;
          const done = cleared.has(card.id);
          const focused = i === hubCursor;
          drawRoundedRect(c, card.x, card.y, card.w, card.h, 14, '#1e293b', focused ? '#fde047' : done ? '#4ade80' : card.color, focused ? 4 : 3);
          drawRoundedRect(c, card.x + 18, card.y + 18, card.w - 36, 12, 6, card.color);
          drawFittedText(c, card.label, card.x + card.w * 0.5, card.y + 72, card.w - 36, 21, '#ffffff', 'center', 'bold');
          drawFittedText(c, card.desc, card.x + card.w * 0.5, card.y + 102, card.w - 36, 14, '#cbd5e1', 'center');
          if (done) drawFittedText(c, 'CLEARED!', card.x + card.w * 0.5, card.y + 132, 140, 13, '#4ade80', 'center', 'bold');
        }
        drawRoundedRect(c, 320, 466, 260, 52, 12, cleared.size >= 1 ? '#16a34a' : '#475569', '#fde047', 2.5);
        drawFittedText(c, 'COLLECT & FINISH HUB', 450, 498, 230, 16, '#ffffff', 'center', 'bold');
      } else if (mode === 'braves') {
        // Braves diamond
        c.fillStyle = '#15803d';
        c.fillRect(60, 96, 780, 380);
        c.fillStyle = '#d97706';
        c.beginPath();
        c.moveTo(450, 370);
        c.lineTo(290, 260);
        c.lineTo(450, 150);
        c.lineTo(610, 260);
        c.closePath();
        c.fill();
        // Pitch travel indicator
        const ballY = 175 + pitchProgress * 220;
        const ballR = 8 + pitchProgress * 12;
        drawRoundedRect(c, 412, 348, 76, 32, 6, '#ffffff', '#0f172a', 2);
        c.beginPath();
        c.arc(450, ballY, ballR, 0, Math.PI * 2);
        c.fillStyle = '#f8fafc';
        c.fill();
        c.strokeStyle = '#dc2626';
        c.lineWidth = 2;
        c.stroke();
        drawFittedText(c, `${bravesFeedback}  (Pitches Left: ${bravesPitchesLeft})`, 450, 444, 620, 20, '#fde047', 'center', 'bold');
      } else if (mode === 'puttshack') {
        // Neon mini golf green
        drawRoundedRect(c, PUTTSHACK_BOUNDS.left, PUTTSHACK_BOUNDS.top, 700, 300, 12, '#065f46', '#a855f7', 5);
        for (const b of PUTTSHACK_BUMPERS) {
          drawRoundedRect(c, b.x, b.y, b.w, b.h, 6, '#ec4899', '#fdf2f8', 2);
        }
        // Cup
        c.beginPath();
        c.arc(PUTTSHACK_CUP.x, PUTTSHACK_CUP.y, PUTTSHACK_CUP.radius, 0, Math.PI * 2);
        c.fillStyle = '#0f172a';
        c.fill();
        c.strokeStyle = '#fde047';
        c.lineWidth = 3;
        c.stroke();
        // Aim line
        if (!golfRolling) {
          c.strokeStyle = '#38bdf8';
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(golfBall.x, golfBall.y);
          c.lineTo(golfBall.x + Math.cos(golfAimAngle) * (60 + golfPower * 80), golfBall.y + Math.sin(golfAimAngle) * (60 + golfPower * 80));
          c.stroke();
        }
        // Ball
        c.beginPath();
        c.arc(golfBall.x, golfBall.y, golfBall.radius, 0, Math.PI * 2);
        c.fillStyle = '#ffffff';
        c.fill();
        drawFittedText(c, `Strokes: ${golfStrokes}/3  |  Power ${Math.round(golfPower * 100)}%`, 500, 466, 520, 18, '#e9d5ff', 'center', 'bold');
      } else if (mode === 'chess') {
        const puzzle = CHESS_PUZZLES[chessIdx] ?? CHESS_PUZZLES[0]!;
        const board = buildChessBoard(puzzle);
        const bx = 266;
        const by = 112;
        const sq = 46;
        for (let r = 0; r < 8; r += 1) {
          // Rank labels (1-8)
          drawFittedText(c, `${r + 1}`, bx - 18, by + (7 - r) * sq + 28, 22, 13, '#cbd5e1', 'center', 'bold');
          for (let f = 0; f < 8; f += 1) {
            const x = bx + f * sq;
            const y = by + (7 - r) * sq;
            const light = (r + f) % 2 === 1;
            const coord = `${String.fromCharCode(97 + f)}${r + 1}`;
            const isCursor = f === chessCursorCol && r === chessCursorRow;
            c.fillStyle = chessSelectedFrom === coord ? '#facc15' : light ? '#fef3c7' : '#0f766e';
            c.fillRect(x, y, sq, sq);
            if (isCursor) {
              c.strokeStyle = '#38bdf8';
              c.lineWidth = 3;
              c.strokeRect(x + 2, y + 2, sq - 4, sq - 4);
            }
            const p = board[r]?.[f];
            if (p) {
              c.beginPath();
              c.arc(x + sq * 0.5, y + sq * 0.5, 16, 0, Math.PI * 2);
              c.fillStyle = p.color === 'w' ? '#f8fafc' : '#1e293b';
              c.fill();
              c.strokeStyle = p.color === 'w' ? '#0f172a' : '#f8fafc';
              c.lineWidth = 2;
              c.stroke();
              drawFittedText(c, p.kind, x + sq * 0.5, y + sq * 0.5 + 6, 30, 18, p.color === 'w' ? '#0f172a' : '#f8fafc', 'center', 'bold');
            }
          }
        }
        // File labels (a-h)
        for (let f = 0; f < 8; f += 1) {
          drawFittedText(c, String.fromCharCode(97 + f), bx + f * sq + sq * 0.5, by + 8 * sq + 16, 22, 13, '#cbd5e1', 'center', 'bold');
        }
        drawFittedText(c, `Puzzle ${chessIdx + 1}/3: ${puzzle.title} — ${puzzle.hint}`, 510, 514, 660, 14, '#fde047', 'center', 'bold');
      } else if (mode === 'minecraft') {
        const gx = 210;
        const gy = 132;
        const cell = 64;
        for (let r = 0; r < gridRows; r += 1) {
          for (let col = 0; col < gridCols; col += 1) {
            const kind = voxelGrid[r]?.[col] ?? 'empty';
            const focused = r === digCursorRow && col === digCursorCol;
            drawRoundedRect(
              c,
              gx + col * cell + 3,
              gy + r * cell + 3,
              cell - 6,
              cell - 6,
              8,
              VOXEL_COLORS[kind],
              focused ? '#fde047' : kind === 'diamond' ? '#a5f3fc' : '#334155',
              focused ? 4 : 2
            );
            if (kind !== 'empty') {
              const labelColor = kind === 'dirt' ? '#fef3c7' : kind === 'coal' ? '#e2e8f0' : '#0f172a';
              drawFittedText(c, kind[0]!.toUpperCase(), gx + col * cell + cell * 0.5, gy + r * cell + 40, 48, 22, labelColor, 'center', 'bold');
            }
          }
        }
        drawHudBar(c, 210, 466, 384, 18, digTimeLeft / 20, '#22d3ee');
        drawFittedText(c, `${digTimeLeft.toFixed(1)}s  |  Dig Pts ${digScore} (${digCount}/3)`, 500, 512, 460, 15, '#a5f3fc', 'center', 'bold');
      }

      if (mode !== 'hub') {
        drawRoundedRect(c, BACK_BTN.x, BACK_BTN.y, BACK_BTN.w, BACK_BTN.h, 10, '#334155', '#94a3b8', 2);
        drawFittedText(c, '<- HUB', BACK_BTN.x + BACK_BTN.w * 0.5, BACK_BTN.y + 26, 94, 14, '#f8fafc', 'center', 'bold');
      }

      if (mode === 'hub') {
        drawFittedText(
          c,
          getControlPrompt(ctx, 'Arrows + Space Select  |  Click Card or Finish  |  Esc Exit', 'Tap a Game Card to Play  |  Back Exit'),
          450,
          532,
          720,
          12,
          '#94a3b8',
          'center'
        );
      }

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Mode', value: mode.toUpperCase() },
        { label: 'Cleared', value: `${cleared.size}/4` },
        { label: 'Score', value: `${totalScore}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
