import { getTimeOfDayPhase, normalizeClockMinutes } from '../engine/time';
import type {
  ContentRegistry,
  CosmeticItem,
  DistrictDef,
  DistrictId,
  GameState,
  NpcDef,
  Rect,
  TimeOfDayPhase,
  TreehouseState,
  WeatherId,
  ZoneDef
} from '../engine/types';
import {
  applyCameraTransform,
  applyScreenTransform,
  DEFAULT_WORLD_H,
  DEFAULT_WORLD_W,
  getVisibleWorldBounds,
  type CameraState
} from './camera';
import { drawDog, type DogGait } from './dogs';
import { drawIcon, type IconId } from './icons';
import {
  drawCharacterRig,
  drawEmoteBubble,
  getTreehouseLedPalette,
  hashString,
  normalizeCosmeticToken,
  type RigPose
} from './rigs';

export interface FloatingText {
  id: number;
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  space: 'world' | 'screen';
  badge?: string;
  icon?: IconId;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'square' | 'star' | 'heart' | 'ring' | 'spark' | 'smoke' | 'leaf';
  rotation: number;
  vRot: number;
  space: 'world' | 'screen';
}

export interface LightingState {
  phase: TimeOfDayPhase;
  tintColor: string;
  tintAlpha: number;
  lampsOn: boolean;
  lampStrength: number;
}

export interface WorldRenderOptions {
  timeSec: number;
  isMoving: boolean;
  playerSpeed: number;
  activePose: RigPose | null;
  activeEmote: string | null;
  touchMode: boolean;
  dialogOpen: boolean;
  reducedMotion: boolean;
  showDebugHitboxes: boolean;
  interactHintLabel: string | null;
  particles: readonly Particle[];
  floatingTexts: readonly FloatingText[];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function getLightingState(clockMinutes: number, weather: WeatherId): LightingState {
  const m = normalizeClockMinutes(clockMinutes);
  const phase = getTimeOfDayPhase(m);
  let tintColor = '#0f172a';
  let tintAlpha = 0;
  let lampStrength = 0;

  if (phase === 'dawn') {
    const t = Math.max(0, Math.min(1, (m - 420) / 120));
    tintColor = '#fb923c';
    tintAlpha = 0.14 * (1 - t);
    lampStrength = 0.35 * (1 - t);
  } else if (phase === 'morning') {
    tintColor = '#fef9c3';
    tintAlpha = 0.02;
    lampStrength = 0;
  } else if (phase === 'afternoon') {
    if (m >= 960) {
      const t = (m - 960) / 90;
      tintColor = '#f59e0b';
      tintAlpha = 0.09 * t;
      lampStrength = 0.15 * t;
    } else {
      tintAlpha = 0;
      lampStrength = 0;
    }
  } else if (phase === 'evening') {
    const t = Math.max(0, Math.min(1, (m - 1050) / 240));
    tintColor = t < 0.45 ? '#f59e0b' : '#312e81';
    tintAlpha = t < 0.45 ? 0.12 + t * 0.14 : 0.18 + (t - 0.45) * 0.28;
    lampStrength = 0.35 + t * 0.55;
  } else {
    tintColor = '#0f172a';
    tintAlpha = 0.42;
    lampStrength = 0.95;
  }

  if (weather === 'golden_hour') {
    tintColor = '#f59e0b';
    tintAlpha = Math.max(tintAlpha, 0.14);
    lampStrength = Math.max(lampStrength, 0.25);
  } else if (weather === 'rain') {
    tintColor = '#1e293b';
    tintAlpha = Math.max(tintAlpha, 0.16);
  } else if (weather === 'storm') {
    tintColor = '#0f172a';
    tintAlpha = Math.max(tintAlpha, 0.26);
    lampStrength = Math.max(lampStrength, 0.7);
  }

  return {
    phase,
    tintColor,
    tintAlpha: Math.min(0.5, Math.max(0, tintAlpha)),
    lampsOn: lampStrength > 0.12,
    lampStrength: Math.min(1, Math.max(0, lampStrength))
  };
}

function rectIntersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function sanitizeDistrictDim(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function drawGround(
  ctx: CanvasRenderingContext2D,
  district: DistrictDef,
  visible: Rect,
  timeSec: number
): void {
  const worldW = sanitizeDistrictDim(district.width, DEFAULT_WORLD_W);
  const worldH = sanitizeDistrictDim(district.height, DEFAULT_WORLD_H);
  // Base ground
  ctx.fillStyle = district.groundColor;
  ctx.fillRect(0, 0, worldW, worldH);

  // Subtle decorative ground grid patches (deterministic hash, zero flicker)
  const step = 120;
  const startX = Math.max(0, Math.floor(visible.x / step) * step);
  const startY = Math.max(0, Math.floor(visible.y / step) * step);
  const endX = Math.min(worldW, visible.x + visible.w + step);
  const endY = Math.min(worldH, visible.y + visible.h + step);

  for (let gx = startX; gx < endX; gx += step) {
    for (let gy = startY; gy < endY; gy += step) {
      const h = hashString(`${district.id}:${gx}:${gy}`);
      if (district.id === 'home' || district.id === 'sports' || district.id === 'wilderness') {
        if (h % 3 === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
          ctx.beginPath();
          ctx.ellipse(gx + (h % 70) + 20, gy + ((h >>> 4) % 70) + 20, 34, 18, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // Grass tufts
        const tx = gx + ((h >>> 8) % 95) + 12;
        const ty = gy + ((h >>> 12) % 95) + 12;
        const sway = Math.sin(timeSec * 2 + (h % 11)) * 1.5;
        ctx.strokeStyle = district.id === 'wilderness' ? '#14532d' : '#3f6212';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - 3 + sway, ty - 7);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + 2 + sway, ty - 8);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + 5 + sway, ty - 5);
        ctx.stroke();

        // Occasional wildflowers
        if (h % 5 === 1) {
          const colors = ['#fef08a', '#f472b6', '#93c5fd', '#ffffff'];
          ctx.fillStyle = colors[(h >>> 3) % colors.length] ?? '#fef08a';
          ctx.beginPath();
          ctx.arc(tx + 16, ty + 8, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(tx + 16, ty + 8, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Subtle urban paving tiles
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(gx, gy, step, step);
      }
    }
  }

  // District roads, paths & sidewalks
  if (district.id === 'home') {
    // Main horizontal street & vertical neighborhood loop (clear of Sope Creek, porch, obstacle, and Treehouse)
    ctx.fillStyle = '#cbd5e1'; // concrete sidewalk apron
    ctx.fillRect(40, 280, 1760, 76);
    ctx.fillRect(754, 280, 102, 920);

    ctx.fillStyle = '#334155'; // asphalt road
    ctx.fillRect(0, 288, 1800, 58);
    ctx.fillRect(762, 288, 86, 912);

    // Dashed yellow centerlines
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.setLineDash([24, 20]);
    ctx.beginPath();
    ctx.moveTo(0, 317);
    ctx.lineTo(1800, 317);
    ctx.moveTo(805, 317);
    ctx.lineTo(805, 1200);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosswalk stripes near Sope Creek
    ctx.fillStyle = '#f8fafc';
    for (let cy = 294; cy < 340; cy += 12) {
      ctx.fillRect(1425, cy, 42, 7);
    }

    // White backyard picket fence framing Treehouse lawn
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    for (let fx = 860; fx <= 1185; fx += 22) {
      if (fx > 965 && fx < 1055) continue; // open entrance to Treehouse
      ctx.fillRect(fx, 636, 7, 16);
      ctx.strokeRect(fx, 636, 7, 16);
    }
    ctx.fillRect(860, 642, 105, 4);
    ctx.fillRect(1055, 642, 137, 4);
  } else if (district.id === 'downtown') {
    // Wide Marietta & Roadtrip Strip avenue
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 300, 1800, 126);
    ctx.fillRect(0, 622, 1800, 96);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 314, 1800, 98);
    ctx.fillRect(0, 634, 1800, 72);
    ctx.fillRect(470, 314, 80, 886);
    ctx.fillRect(835, 314, 110, 320);
    ctx.fillRect(1600, 314, 100, 886);

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.setLineDash([28, 22]);
    ctx.beginPath();
    ctx.moveTo(0, 363);
    ctx.lineTo(1800, 363);
    ctx.moveTo(0, 670);
    ctx.lineTo(1800, 670);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosswalks
    ctx.fillStyle = '#f8fafc';
    for (let cx = 485; cx < 538; cx += 14) {
      ctx.fillRect(cx, 320, 8, 86);
    }
    for (let cx = 850; cx < 930; cx += 16) {
      ctx.fillRect(cx, 320, 9, 86);
    }
    for (let cx = 1615; cx < 1688; cx += 16) {
      ctx.fillRect(cx, 320, 9, 86);
    }
  } else if (district.id === 'sports') {
    // Winding brick/stone park pathways
    ctx.fillStyle = '#e7e5e4';
    ctx.strokeStyle = '#a8a29e';
    ctx.lineWidth = 4;
    ctx.fillRect(650, 0, 120, 1200);
    ctx.fillRect(0, 420, 1800, 66);
    ctx.fillRect(0, 760, 1800, 56);
    ctx.strokeRect(650, 0, 120, 1200);
  } else {
    // Wilderness winding dirt switchback trail
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 68;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 1040);
    ctx.lineTo(420, 1040);
    ctx.lineTo(520, 560);
    ctx.lineTo(900, 520);
    ctx.lineTo(1200, 460);
    ctx.lineTo(1200, 0);
    ctx.stroke();

    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 52;
    ctx.stroke();

    // Footbridge plank crossing near falls
    ctx.fillStyle = '#78350f';
    ctx.fillRect(465, 505, 86, 56);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    for (let bx = 472; bx < 548; bx += 10) {
      ctx.beginPath();
      ctx.moveTo(bx, 505);
      ctx.lineTo(bx, 561);
      ctx.stroke();
    }
  }
}

function drawExitSigns(ctx: CanvasRenderingContext2D, district: DistrictDef, timeSec: number): void {
  const worldW = sanitizeDistrictDim(district.width, DEFAULT_WORLD_W);
  const worldH = sanitizeDistrictDim(district.height, DEFAULT_WORLD_H);
  const pulse = 0.72 + Math.sin(timeSec * 4) * 0.22;
  for (const exit of district.exits) {
    const cx = exit.bounds.x + exit.bounds.w / 2;
    const cy = exit.bounds.y + exit.bounds.h / 2;
    ctx.save();
    ctx.fillStyle = `rgba(250, 204, 21, ${0.22 * pulse})`;
    roundRectPath(ctx, exit.bounds.x, exit.bounds.y, exit.bounds.w, exit.bounds.h, 8);
    ctx.fill();

    ctx.strokeStyle = `rgba(250, 204, 21, ${0.85 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Compact arrow + label pill
    const pillW = Math.max(92, exit.label.length * 6.4 + 26);
    const px = Math.max(pillW / 2 + 6, Math.min(worldW - pillW / 2 - 6, cx));
    const py = Math.max(20, Math.min(worldH - 20, cy));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    roundRectPath(ctx, px - pillW / 2, py - 12, pillW, 24, 12);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    drawIcon(ctx, 'arrow_right', px - pillW / 2 + 13, py, 14, '#facc15');
    ctx.fillStyle = '#fef9c3';
    ctx.font = 'bold 10px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(exit.label.slice(0, 22), px + 8, py + 0.5);
    ctx.restore();
  }
}

function drawObstacle(ctx: CanvasRenderingContext2D, rect: Rect, districtId: DistrictId, timeSec: number): void {
  ctx.save();
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  if (districtId === 'downtown') {
    // Concrete planter with decorative hedge
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#15803d';
    roundRectPath(ctx, rect.x + 8, rect.y + 8, rect.w - 16, rect.h - 16, 10);
    ctx.fill();
    ctx.stroke();
  } else if (districtId === 'wilderness') {
    // Mossy granite boulder cluster
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, rect.w * 0.48, rect.h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(cx - rect.w * 0.12, cy - 6, rect.w * 0.3, rect.h * 0.24, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(34, 197, 94, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy - 10, rect.w * 0.2, rect.h * 0.1, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Lush swaying garden shrub / hedge box
    const sway = Math.sin(timeSec * 1.9 + rect.x * 0.05) * 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, rect.y + rect.h - 4, rect.w * 0.5, rect.h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#166534';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    roundRectPath(ctx, rect.x + sway * 0.3, rect.y, rect.w, rect.h - 6, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(cx - rect.w * 0.18 + sway, cy - 8, rect.w * 0.28, rect.h * 0.26, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + rect.w * 0.18 + sway * 0.7, cy - 10, rect.w * 0.24, rect.h * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRoofLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, bg = '#0f172a', fg = '#f8fafc'): void {
  ctx.save();
  ctx.font = 'bold 11px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  const w = Math.max(68, ctx.measureText(text).width + 16);
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, cx - w / 2, y - 9, w, 18, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, y + 0.5);
  ctx.restore();
}

function drawTreehousePoster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  posterToken: string
): void {
  ctx.save();
  ctx.fillStyle = '#fef3c7';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.fillRect(x, y, 22, 26);
  ctx.strokeRect(x, y, 22, 26);

  if (posterToken === 'poster_evil_burger') {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(x + 2, y + 2, 18, 22);
    drawIcon(ctx, 'burger', x + 11, y + 13, 14, '#f59e0b');
  } else if (posterToken === 'poster_burger_chart') {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(x + 2, y + 2, 18, 22);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x + 4, y + 5, 14, 3);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(x + 4, y + 10, 10, 3);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(x + 4, y + 15, 12, 3);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(x + 4, y + 20, 8, 2);
  } else if (posterToken === 'poster_travel_map') {
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(x + 2, y + 2, 18, 22);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 18);
    ctx.quadraticCurveTo(x + 11, y + 8, x + 17, y + 10);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(x + 5, y + 18, 2, 0, Math.PI * 2);
    ctx.arc(x + 17, y + 10, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (posterToken === 'poster_logic_saurus') {
    ctx.fillStyle = '#dcfce7';
    ctx.fillRect(x + 2, y + 2, 18, 22);
    drawIcon(ctx, 'gavel', x + 11, y + 13, 14, '#16a34a');
  } else {
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(x + 2, y + 2, 18, 22);
    drawIcon(ctx, 'star', x + 11, y + 13, 12, '#facc15');
  }
  ctx.restore();
}

function drawTreehouseDecor(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  decorToken: string,
  timeSec: number
): void {
  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  if (decorToken === 'decor_a1_trophy') {
    // Miniature Bambu A1 mini trophy pedestal
    ctx.fillStyle = '#78350f';
    ctx.fillRect(bx + bw - 56, by + 132, 22, 14);
    ctx.strokeRect(bx + bw - 56, by + 132, 22, 14);
    drawIcon(ctx, 'printer_3d', bx + bw - 45, by + 121, 18, '#facc15');
  } else if (decorToken === 'decor_neptune_lamp') {
    const pulse = 0.75 + Math.sin(timeSec * 3) * 0.2;
    ctx.fillStyle = `rgba(56, 189, 248, ${0.35 * pulse})`;
    ctx.beginPath();
    ctx.arc(bx + 54, by + 122, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(bx + 54, by + 122, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.ellipse(bx + 54, by + 122, 13, 3.6, -0.25, 0, Math.PI * 2);
    ctx.stroke();
  } else if (decorToken === 'decor_robot_plush') {
    // Cute mini Caleb & Haley robot head figure
    ctx.fillStyle = '#94a3b8';
    roundRectPath(ctx, bx + 44, by + 138, 18, 16, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(bx + 47, by + 143, 4, 4);
    ctx.fillRect(bx + 55, by + 143, 4, 4);
    ctx.beginPath();
    ctx.moveTo(bx + 53, by + 138);
    ctx.lineTo(bx + 53, by + 132);
    ctx.stroke();
  } else if (decorToken === 'decor_gold_couch_throw') {
    // Cozy stitched gold quilt draped across deck / couch
    ctx.fillStyle = '#facc15';
    roundRectPath(ctx, bx + 98, by + 150, 44, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(bx + 108, by + 150);
    ctx.lineTo(bx + 108, by + 168);
    ctx.moveTo(bx + 128, by + 150);
    ctx.lineTo(bx + 128, by + 168);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTreehouse(
  ctx: CanvasRenderingContext2D,
  zone: ZoneDef,
  treehouse: TreehouseState,
  equippedLed: string | null | undefined,
  equippedPoster: string | null | undefined,
  equippedDecor: string | null | undefined,
  catalog: readonly CosmeticItem[] | undefined,
  timeSec: number,
  reducedMotion: boolean
): void {
  const { x, y, w, h } = zone.bounds;
  const stage = Math.max(0, Math.min(10, Number.isFinite(treehouse.stage) ? Math.trunc(treehouse.stage) : 0));

  ctx.save();
  // Ground lawn clearing shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h - 18, w * 0.48, 30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stage 0: Staked-out chalk blueprint plot & lumber stack
  if (stage === 0) {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(x + 28, y + 40, w - 56, h - 70);
    ctx.setLineDash([]);
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.fillRect(x + 48, y + 148, 66, 18);
    ctx.strokeRect(x + 48, y + 148, 66, 18);
    ctx.fillRect(x + 54, y + 136, 56, 14);
    ctx.strokeRect(x + 54, y + 136, 56, 14);
    drawRoofLabel(ctx, 'Treehouse Plot (Stage 0/10)', x + w / 2, y + 26, '#713f12', '#fef3c7');
    ctx.restore();
    return;
  }

  // Stages 1+: Wooden corner stilts & ladder
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  for (const sx of [x + 36, x + w - 54]) {
    ctx.fillRect(sx, y + 165, 18, 72);
    ctx.strokeRect(sx, y + 165, 18, 72);
  }
  // Ladder in center
  ctx.fillRect(x + w / 2 - 22, y + 178, 6, 66);
  ctx.fillRect(x + w / 2 + 16, y + 178, 6, 66);
  for (let ly = y + 190; ly < y + 236; ly += 14) {
    ctx.fillRect(x + w / 2 - 18, ly, 36, 5);
  }

  // Stages 3+: Plank deck floor & safety railings
  if (stage >= 3) {
    ctx.fillStyle = '#b45309';
    roundRectPath(ctx, x + 22, y + 150, w - 44, 42, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    for (let px = x + 36; px < x + w - 32; px += 20) {
      ctx.beginPath();
      ctx.moveTo(px, y + 150);
      ctx.lineTo(px, y + 192);
      ctx.stroke();
    }
    if (stage >= 4) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 26, y + 134, w - 52, 20);
    }
  }

  // Stages 5+: Framed walls / shed siding
  if (stage >= 5) {
    const wallFill = stage >= 9 ? '#fde68a' : stage >= 7 ? '#d97706' : '#fef3c7';
    ctx.fillStyle = wallFill;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.fillRect(x + 30, y + 58, w - 60, 108);
    ctx.strokeRect(x + 30, y + 58, w - 60, 108);

    if (stage === 5 || stage === 6) {
      // Exposed framing studs
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 3;
      for (let sx = x + 60; sx < x + w - 40; sx += 36) {
        ctx.beginPath();
        ctx.moveTo(sx, y + 58);
        ctx.lineTo(sx, y + 166);
        ctx.stroke();
      }
    }

    // Window & doorway
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 128, y + 106, 44, 60);
    ctx.fillStyle = '#bae6fd';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.fillRect(x + 56, y + 86, 44, 34);
    ctx.strokeRect(x + 56, y + 86, 44, 34);
    ctx.fillRect(x + w - 100, y + 86, 44, 34);
    ctx.strokeRect(x + w - 100, y + 86, 44, 34);
  }

  // Cable clips conduit
  if (treehouse.hasCableClips && stage >= 4) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 34, y + 162);
    ctx.lineTo(x + w - 34, y + 162);
    ctx.stroke();
  }

  // Interior/deck upgrades visible on facade cutaway
  if (treehouse.hasCouch && stage >= 3) {
    ctx.fillStyle = '#a78bfa';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, x + 78, y + 142, 74, 24, 6);
    ctx.fill();
    ctx.stroke();
  }
  if (treehouse.hasTV && stage >= 5) {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.8;
    ctx.fillRect(x + 178, y + 114, 46, 28);
    ctx.strokeRect(x + 178, y + 114, 46, 28);
    if (treehouse.fireDamageActive) {
      // Cracked TV zigzag
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x + 186, y + 116);
      ctx.lineTo(x + 200, y + 128);
      ctx.lineTo(x + 195, y + 134);
      ctx.lineTo(x + 214, y + 140);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 182, y + 118, 38, 20);
    }
  }
  if (treehouse.hasAmsRiser && stage >= 5) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.fillRect(x + w - 58, y + 128, 24, 28);
    ctx.strokeRect(x + w - 58, y + 128, 24, 28);
  }
  if (treehouse.hasA1MiniDesk && stage >= 5) {
    ctx.fillStyle = '#d4a373';
    ctx.fillRect(x + 36, y + 142, 34, 14);
    ctx.fillStyle = '#0078d7';
    ctx.fillRect(x + 45, y + 130, 14, 12);
  }

  // Equipped posters (cosmetic; walls appear at stage 5+)
  if (stage >= 5) {
    const posterList = [...treehouse.posterIds];
    if (equippedPoster) {
      posterList.push(equippedPoster);
    }
    const uniquePosters = Array.from(new Set(posterList)).slice(-2);
    for (let i = 0; i < uniquePosters.length; i += 1) {
      const pid = uniquePosters[i];
      if (pid) {
        const tok = normalizeCosmeticToken(pid, catalog) ?? pid;
        drawTreehousePoster(ctx, x + 106 + i * 28, y + 72, tok);
      }
    }
  }

  // Equipped decor (cosmetic; gated to required structural stage / furniture)
  const decorList = [...treehouse.decorIds];
  if (equippedDecor) {
    decorList.push(equippedDecor);
  }
  for (const did of Array.from(new Set(decorList))) {
    const tok = normalizeCosmeticToken(did, catalog) ?? did;
    if (tok === 'decor_gold_couch_throw') {
      if (treehouse.hasCouch && stage >= 3) {
        drawTreehouseDecor(ctx, x, y, w, tok, timeSec);
      }
    } else if (stage >= 5) {
      drawTreehouseDecor(ctx, x, y, w, tok, timeSec);
    }
  }

  // Stages 7+: Iconic single-pitch slanted Shed-Style roof!
  if (stage >= 7) {
    ctx.fillStyle = stage >= 9 ? '#1e3a8a' : '#7c2d12';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 78);
    ctx.lineTo(x + w - 12, y + 32);
    ctx.lineTo(x + w - 8, y + 54);
    ctx.lineTo(x + 16, y + 98);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Skylight window on stage 9-10
    if (stage >= 9) {
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.moveTo(x + 120, y + 57);
      ctx.lineTo(x + 178, y + 48);
      ctx.lineTo(x + 178, y + 60);
      ctx.lineTo(x + 120, y + 69);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Animated RGB LED strip glow!
  if (treehouse.hasLEDs || equippedLed) {
    const pal = getTreehouseLedPalette(equippedLed ?? treehouse.ledTheme, catalog);
    const bulbs = 10;
    for (let i = 0; i < bulbs; i += 1) {
      const bx = x + 28 + ((w - 56) * i) / (bulbs - 1);
      const by = stage >= 7 ? y + 90 - ((i / (bulbs - 1)) * 42) : y + 150;
      const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
      const len = pal.colors.length;
      const colorIdx =
        len > 0
          ? reducedMotion
            ? i % len
            : (((Math.floor(safeTime * 3.2 + i)) % len) + len) % len
          : 0;
      const c = pal.colors[colorIdx] ?? '#facc15';
      ctx.fillStyle = c;
      ctx.globalAlpha = pal.glowAlpha * 0.45;
      ctx.beginPath();
      ctx.arc(bx, by, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Active Evil Hamburger Fire Damage flames
  if (treehouse.fireDamageActive) {
    for (let i = 0; i < 4; i += 1) {
      const fx = x + 65 + i * 52;
      const fy = y + 124 + Math.sin(timeSec * 14 + i) * 5;
      drawIcon(ctx, 'flame', fx, fy, 26 + (i % 2) * 8, i % 2 === 0 ? '#ef4444' : '#f97316');
    }
  }

  drawRoofLabel(
    ctx,
    `Treehouse (Stage ${stage}/10)`,
    x + w / 2,
    y + 20,
    stage >= 9 ? '#1e3a8a' : '#854d0e',
    '#fef3c7'
  );
  ctx.restore();
}

function drawBuildingZone(
  ctx: CanvasRenderingContext2D,
  zone: ZoneDef,
  timeSec: number,
  lampsOn: boolean,
  reducedMotion: boolean
): void {
  const { x, y, w, h } = zone.bounds;
  const base = zone.color ?? '#475569';
  const accent = zone.accentColor ?? '#cbd5e1';
  const label = zone.label ?? zone.name;

  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;

  // Ground contact shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  roundRectPath(ctx, x + 6, y + 10, w, h, 10);
  ctx.fill();

  if (zone.id === 'bedroom') {
    ctx.fillStyle = '#e0e7ff';
    ctx.fillRect(x, y + 48, w, h - 48);
    ctx.strokeRect(x, y + 48, w, h - 48);
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 54);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w + 10, y + 54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Glowing bay window
    ctx.fillStyle = lampsOn ? '#fde68a' : '#bae6fd';
    ctx.fillRect(x + 28, y + 76, 56, 38);
    ctx.strokeRect(x + 28, y + 76, 56, 38);
    // Door
    ctx.fillStyle = '#4338ca';
    ctx.fillRect(x + w / 2 - 20, y + h - 54, 40, 54);
    ctx.strokeRect(x + w / 2 - 20, y + h - 54, 40, 54);
    drawRoofLabel(ctx, label, x + w / 2, y + 18, '#312e81', '#e0e7ff');
  } else if (zone.id === 'office') {
    // Deep midnight-blue walls + pine desk cutaway + subtle Doom glow!
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(x, y + 36, w, h - 36);
    ctx.strokeRect(x, y + 36, w, h - 36);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - 6, y + 12, w + 12, 30);
    ctx.strokeRect(x - 6, y + 12, w + 12, 30);
    // Big window showing L-shaped pine desk & dual monitors
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 24, y + 58, w - 48, 66);
    ctx.strokeRect(x + 24, y + 58, w - 48, 66);
    ctx.fillStyle = '#d4a373';
    ctx.fillRect(x + 42, y + 98, 120, 18);
    // Monitor glows (subtle Retro Doom crimson/cyan glint)
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(x + 56, y + 74, 34, 22);
    ctx.fillStyle = Math.sin(timeSec * 4) > 0 ? '#ef4444' : '#f97316';
    ctx.fillRect(x + 104, y + 74, 34, 22);
    drawRoofLabel(ctx, label, x + w / 2, y + 26, '#0f172a', '#93c5fd');
  } else if (zone.id === 'garage') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x, y + 34, w, h - 34);
    ctx.strokeRect(x, y + 34, w, h - 34);
    ctx.fillStyle = '#334155';
    ctx.fillRect(x - 6, y + 10, w + 12, 28);
    ctx.strokeRect(x - 6, y + 10, w + 12, 28);
    // Open garage bay revealing animated Bambu X1C & A1 mini!
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 22, y + 56, w - 44, 96);
    ctx.strokeRect(x + 22, y + 56, w - 44, 96);
    // X1C CoreXY printer
    const gantryX = x + 68 + Math.sin(timeSec * 5.2) * 18;
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + 42, y + 76, 62, 62);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(x + 42, y + 76, 62, 62);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 46, y + 98);
    ctx.lineTo(x + 100, y + 98);
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(gantryX - 5, y + 93, 10, 14);
    // AMS filament spools on top
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = ['#3b82f6', '#ef4444', '#22c55e', '#facc15'][i] ?? '#ffffff';
      ctx.fillRect(x + 47 + i * 13, y + 66, 9, 10);
    }
    // Bambu A1 mini open cantilever
    const a1X = x + 178 + Math.sin(timeSec * 4.4) * 16;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x + 150, y + 128, 60, 10);
    ctx.fillRect(x + 148, y + 80, 10, 56);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 150, y + 128, 60, 10);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(a1X - 4, y + 104, 8, 12);
    drawRoofLabel(ctx, label, x + w / 2, y + 24, '#0f172a', '#38bdf8');
  } else if (zone.id === 'home_porch') {
    ctx.fillStyle = '#d6d3d1';
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Wooden deck planks
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.28)';
    ctx.lineWidth = 1.5;
    for (let py = y + 22; py < y + h; py += 20) {
      ctx.beginPath();
      ctx.moveTo(x + 8, py);
      ctx.lineTo(x + w - 8, py);
      ctx.stroke();
    }
    drawRoofLabel(ctx, label, x + w / 2, y + 18, '#6b21a8', '#ede9fe');
  } else if (zone.id === 'sope_creek') {
    // Brick schoolhouse + white bell cupola
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(x, y + 44, w, h - 44);
    ctx.strokeRect(x, y + 44, w, h - 44);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(x + w / 2 - 26, y + 6, 52, 38);
    ctx.strokeRect(x + w / 2 - 26, y + 6, 52, 38);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + 24, 10, 0, Math.PI * 2);
    ctx.fill();
    for (let wx = x + 28; wx < x + w - 38; wx += 62) {
      ctx.fillStyle = lampsOn ? '#fef08a' : '#bae6fd';
      ctx.fillRect(wx, y + 78, 36, 42);
      ctx.strokeRect(wx, y + 78, 36, 42);
    }
    drawRoofLabel(ctx, label, x + w / 2, y + 54, '#7f1d1d', '#fef2f2');
  } else if (zone.id === 'grace_marietta') {
    // Welcoming church courtyard + steeple + glowing stained glass
    ctx.fillStyle = 'rgba(237, 233, 254, 0.55)';
    roundRectPath(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = '#9333ea';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.fillRect(x + w / 2 - 68, y + 18, 136, 70);
    ctx.strokeRect(x + w / 2 - 68, y + 18, 136, 70);
    drawIcon(ctx, 'church', x + w / 2, y + 52, 42, '#9333ea');
    drawRoofLabel(ctx, label, x + w / 2, y + 12, '#6b21a8', '#f3e8ff');
  } else if (zone.id === 'rohan_taj_house') {
    ctx.fillStyle = 'rgba(204, 251, 241, 0.65)';
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = '#0d9488';
    ctx.lineWidth = 3;
    ctx.stroke();
    drawIcon(ctx, 'house', x + w / 2, y + 48, 46, '#0d9488');
    drawRoofLabel(ctx, label, x + w / 2, y + 14, '#115e59', '#ccfbf1');
  } else if (zone.id === 'gp_center') {
    // Sleek dark-slate office plaza framing Dad (Kyle) inside!
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    // Subtle green CAD grid floor
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.22)';
    ctx.lineWidth = 1;
    for (let gx = x + 30; gx < x + w; gx += 30) {
      ctx.beginPath();
      ctx.moveTo(gx, y + 10);
      ctx.lineTo(gx, y + h - 10);
      ctx.stroke();
    }
    drawRoofLabel(ctx, label, x + w / 2, y + 18, '#14532d', '#bbf7d0');
  } else if (zone.id === 'fugu_express') {
    ctx.fillStyle = '#fff7ed';
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Red paper lanterns swaying
    for (let i = 0; i < 4; i += 1) {
      const lx = x + 46 + i * 68 + Math.sin(timeSec * 3 + i) * 3;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.ellipse(lx, y + 36, 9, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawIcon(ctx, 'sushi', x + 52, y + h - 42, 30, '#fb7185');
    drawRoofLabel(ctx, label, x + w / 2, y + 16, '#9a3412', '#ffedd5');
  } else if (zone.id === 'home_depot') {
    ctx.fillStyle = '#ffedd5';
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.fillRect(x, y, w, 40);
    // Lumber stack bay
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.fillRect(x + 28, y + h - 42, 74, 22);
    ctx.strokeRect(x + 28, y + h - 42, 74, 22);
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#9a3412', '#ffffff');
  } else if (zone.id === 'burger_strip') {
    ctx.fillStyle = '#fef2f2';
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 4;
    ctx.stroke();
    drawIcon(ctx, 'burger', x + w / 2 - 90, y + 48, 34, '#f59e0b');
    drawIcon(ctx, 'star', x + w / 2 + 90, y + 48, 28, '#facc15');
    drawRoofLabel(ctx, label, x + w / 2, y + 18, '#991b1b', '#fde047');
  } else if (zone.id === 'retro_arcade') {
    ctx.fillStyle = '#1e1b4b';
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    // CRT neon marquee lights
    for (let i = 0; i < 6; i += 1) {
      ctx.fillStyle = (Math.floor(timeSec * 5 + i) % 2 === 0) ? '#22d3ee' : '#e879f9';
      ctx.beginPath();
      ctx.arc(x + 38 + i * 40, y + 36, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    drawIcon(ctx, 'gamepad', x + w / 2, y + h - 46, 36, '#a855f7');
    drawRoofLabel(ctx, label, x + w / 2, y + 16, '#4c1d95', '#22d3ee');
  } else if (zone.id === 'sports_complex') {
    ctx.fillStyle = '#1e3a8a';
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // Half-court lines painted outside on southern face
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 40, y + 52, w - 80, h - 66);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(x + 40, y + 52, w - 80, h - 66);
    ctx.beginPath();
    ctx.arc(x + w / 2, y + 52 + (h - 66) / 2, 34, 0, Math.PI * 2);
    ctx.stroke();
    drawIcon(ctx, 'basketball', x + w / 2, y + 100, 28, '#f97316');
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#1d4ed8', '#bfdbfe');
  } else if (zone.id === 'braves_diamond') {
    // Full illustrated baseball diamond!
    ctx.fillStyle = '#15803d';
    roundRectPath(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Clay infield diamond
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + h - 38);
    ctx.lineTo(x + w / 2 + 86, y + h - 118);
    ctx.lineTo(x + w / 2, y + h - 198);
    ctx.lineTo(x + w / 2 - 86, y + h - 118);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Bases
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + w / 2 - 5, y + h - 42, 10, 10);
    ctx.fillRect(x + w / 2 + 80, y + h - 123, 10, 10);
    ctx.fillRect(x + w / 2 - 5, y + h - 203, 10, 10);
    ctx.fillRect(x + w / 2 - 90, y + h - 123, 10, 10);
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#1e3a8a', '#fef08a');
  } else if (zone.id === 'puttshack') {
    ctx.fillStyle = '#2e1065';
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Animated rotating neon windmill blades!
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2 + 12);
    ctx.rotate(timeSec * 1.4);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.fillRect(-52, -7, 104, 14);
    ctx.strokeRect(-52, -7, 104, 14);
    ctx.fillRect(-7, -52, 14, 104);
    ctx.strokeRect(-7, -52, 14, 104);
    ctx.restore();
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#6d28d9', '#22d3ee');
  } else if (zone.id === 'chess_gazebo') {
    ctx.fillStyle = '#ccfbf1';
    roundRectPath(ctx, x, y, w, h, 26);
    ctx.fill();
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Checkered chess table
    const tx = x + w / 2 - 36;
    const ty = y + h / 2 - 24;
    for (let r = 0; r < 4; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#0f172a' : '#f8fafc';
        ctx.fillRect(tx + c * 18, ty + r * 14, 18, 14);
      }
    }
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#0f766e', '#ccfbf1');
  } else if (zone.id === 'supreme_court_pavilion') {
    ctx.fillStyle = '#581c87';
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Red carpet runner
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(x + w / 2 - 34, y + 26, 68, h - 36);
    // Oscillating Smug-o-Meter balloon prop
    const balR = 16 + Math.sin(timeSec * 3.5) * 3;
    ctx.fillStyle = '#f43f5e';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + w - 58, y + 66, balR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#3b0764', '#facc15');
  } else if (zone.id === 'dog_park') {
    ctx.fillStyle = '#84cc16';
    roundRectPath(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 6;
    ctx.stroke();
    // Agility hoop & hydrant
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x + 120, y + 110, 24, 0, Math.PI * 2);
    ctx.stroke();
    drawIcon(ctx, 'paw', x + w - 56, y + 52, 32, '#78350f');
    drawRoofLabel(ctx, label, x + w / 2, y + 18, '#3f6212', '#fef3c7');
  } else if (zone.id === 'fall_creek_falls') {
    // Stepped limestone cliff + cascading animated waterfall + turquoise plunge pool!
    ctx.fillStyle = '#475569';
    roundRectPath(ctx, x, y, w, 120, 14);
    ctx.fill();
    ctx.stroke();
    // Turquoise plunge pool
    ctx.fillStyle = '#0284c7';
    roundRectPath(ctx, x + 60, y + 150, w - 120, 170, 60);
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Cascading water bands
    const fallX = x + w / 2 - 74;
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(fallX, y + 42, 148, 162);
    // Scrolling foam streaks
    ctx.fillStyle = 'rgba(240, 249, 255, 0.72)';
    for (let i = 0; i < 6; i += 1) {
      const sy = y + 46 + ((((timeSec * 120 + i * 28) % 150) + 150) % 150);
      ctx.fillRect(fallX + 12 + i * 22, sy, 10, 26);
    }
    // Concentric pool ripples
    const rip = (((timeSec * 30) % 45) + 45) % 45;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 216, 65 + rip, 18 + rip * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
    drawRoofLabel(ctx, label, x + w / 2, y + 22, '#0c4a6e', '#bae6fd');
  } else if (zone.id === 'campsite') {
    ctx.fillStyle = 'rgba(113, 63, 18, 0.35)';
    roundRectPath(ctx, x, y, w, h, 18);
    ctx.fill();
    // A-frame canvas tent
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 60, y + 130);
    ctx.lineTo(x + 115, y + 54);
    ctx.lineTo(x + 170, y + 130);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Crackling stone-ring campfire
    const fireX = x + w - 130;
    const fireY = y + 150;
    ctx.fillStyle = '#64748b';
    for (let a = 0; a < 8; a += 1) {
      const ang = (a / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fireX + Math.cos(ang) * 20, fireY + Math.sin(ang) * 14, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    drawIcon(ctx, 'flame', fireX, fireY - 6 + Math.sin(timeSec * 12) * 2, 28, '#f97316');
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#713f12', '#fef3c7');
  } else if (zone.id === 'scenic_overlook') {
    ctx.fillStyle = '#0369a1';
    roundRectPath(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Layered mountain ridge silhouettes
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 165);
    ctx.lineTo(x + 115, y + 65);
    ctx.lineTo(x + 225, y + 130);
    ctx.lineTo(x + 340, y + 52);
    ctx.lineTo(x + w - 12, y + 165);
    ctx.closePath();
    ctx.fill();
    drawIcon(ctx, 'postcard', x + w - 58, y + h - 52, 34, '#38bdf8');
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#0e7490', '#e0f2fe');
  } else if (zone.id === 'fire_tower') {
    ctx.fillStyle = 'rgba(180, 83, 9, 0.35)';
    roundRectPath(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Lookout tower cab + rotating gentle red beacon sweep
    ctx.fillStyle = '#78350f';
    ctx.fillRect(x + 80, y + 62, 64, 54);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 80, y + 62, 64, 54);
    ctx.save();
    ctx.translate(x + 112, y + 56);
    ctx.rotate(reducedMotion ? 0 : timeSec * 1.8);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 96, -0.25, 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    drawIcon(ctx, 'siren', x + 112, y + 56, 26, '#ef4444');
    drawRoofLabel(ctx, label, x + w / 2, y + 20, '#7c2d12', '#fef3c7');
  } else {
    // Kiosks & 7/11 Slurpee stops
    ctx.fillStyle = accent;
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = base;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = base;
    ctx.fillRect(x, y, w, 34);
    const isSlurpee = zone.id.startsWith('slurpee_');
    drawIcon(ctx, isSlurpee ? 'slurpee' : 'burger', x + w / 2, y + h / 2 + 12, 34, isSlurpee ? '#22d3ee' : '#f59e0b');
    drawRoofLabel(ctx, label, x + w / 2, y + 17, '#0f172a', '#ffffff');
  }

  ctx.restore();
}

function drawSceneryTree(ctx: CanvasRenderingContext2D, x: number, y: number, kind: 'oak' | 'pine', timeSec: number, scale = 1): void {
  const sway = Math.sin(timeSec * 1.8 + x * 0.03) * 2.4;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.fillRect(-6, -24, 12, 26);
  ctx.strokeRect(-6, -24, 12, 26);

  if (kind === 'pine') {
    const tiers: ReadonlyArray<[number, number, string]> = [
      [-18, 28, '#14532d'],
      [-34, 22, '#166534'],
      [-48, 16, '#15803d']
    ];
    for (const [ty, halfW, fill] of tiers) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(sway * (Math.abs(ty) / 48), ty - 22);
      ctx.lineTo(-halfW + sway * 0.4, ty + 8);
      ctx.lineTo(halfW + sway * 0.4, ty + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(sway, -34, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(-8 + sway, -42, 13, 0, Math.PI * 2);
    ctx.arc(10 + sway, -38, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLightingPass(
  ctx: CanvasRenderingContext2D,
  district: DistrictDef,
  lighting: LightingState,
  treehouse: TreehouseState,
  timeSec: number
): void {
  const worldW = sanitizeDistrictDim(district.width, DEFAULT_WORLD_W);
  const worldH = sanitizeDistrictDim(district.height, DEFAULT_WORLD_H);
  if (lighting.tintAlpha > 0.005) {
    ctx.save();
    ctx.fillStyle = lighting.tintColor;
    ctx.globalAlpha = lighting.tintAlpha;
    ctx.fillRect(0, 0, worldW, worldH);
    ctx.restore();
  }

  if (!lighting.lampsOn) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pools: Array<{ x: number; y: number; r: number; c: string; a: number }> = [];

  for (const z of district.zones) {
    if (z.id === 'treehouse' && (treehouse.hasLEDs || treehouse.stage >= 5)) {
      pools.push({ x: z.bounds.x + z.bounds.w / 2, y: z.bounds.y + z.bounds.h / 2, r: 165, c: '#fbbf24', a: 0.16 });
    } else if (z.id === 'retro_arcade') {
      pools.push({ x: z.bounds.x + z.bounds.w / 2, y: z.bounds.y + z.bounds.h / 2, r: 150, c: '#22d3ee', a: 0.16 });
    } else if (z.id === 'campsite') {
      pools.push({
        x: z.bounds.x + z.bounds.w - 130,
        y: z.bounds.y + 150,
        r: 120 + Math.sin(timeSec * 8) * 10,
        c: '#f97316',
        a: 0.24
      });
    } else if (z.id === 'fire_tower') {
      pools.push({ x: z.bounds.x + 112, y: z.bounds.y + 56, r: 110, c: '#ef4444', a: 0.18 });
    } else if (z.door) {
      const door = z.door as { x: number; y: number; w?: unknown; h?: unknown };
      if (
        Number.isFinite(door.x) &&
        Number.isFinite(door.y) &&
        (door.w === undefined || Number.isFinite(door.w)) &&
        (door.h === undefined || Number.isFinite(door.h))
      ) {
        pools.push({ x: door.x, y: door.y, r: 78, c: '#fde68a', a: 0.12 });
      }
    }
  }

  for (const p of pools) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.r) || p.r <= 4) {
      continue;
    }
    const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
    grad.addColorStop(0, p.c);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = p.a * lighting.lampStrength;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  cam: CameraState,
  weather: WeatherId,
  timeSec: number,
  reducedMotion: boolean
): void {
  if (weather === 'sunny') return;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const viewW = Math.max(1, Number.isFinite(cam.viewW) ? cam.viewW : 1120);
  const viewH = Math.max(1, Number.isFinite(cam.viewH) ? cam.viewH : 700);
  ctx.save();
  if (weather === 'partly_cloudy') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    const cloudSpan = Math.max(1, viewW + 420);
    for (let i = 0; i < 3; i += 1) {
      const cx = ((((safeTime * (reducedMotion ? 8 : 26) + i * 380) % cloudSpan) + cloudSpan) % cloudSpan) - 210;
      const cy = 120 + i * (viewH * 0.28);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 190, 58, -0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (weather === 'golden_hour') {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
    for (let i = 0; i < 16; i += 1) {
      const mx = (((i * 97 + safeTime * (reducedMotion ? 4 : 14)) % viewW) + viewW) % viewW;
      const my = (((i * 71 + Math.sin(safeTime + i) * 18) % viewH) + viewH) % viewH;
      ctx.beginPath();
      ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (weather === 'rain' || weather === 'storm') {
    const count = weather === 'storm' ? 95 : 60;
    const rainSpanW = Math.max(1, viewW + 60);
    const rainSpanH = Math.max(1, viewH + 40);
    ctx.strokeStyle = weather === 'storm' ? 'rgba(186, 230, 253, 0.45)' : 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = weather === 'storm' ? 2 : 1.4;
    ctx.beginPath();
    for (let i = 0; i < count; i += 1) {
      const speed = reducedMotion ? 90 : 380;
      const rx = ((((i * 61.7 + safeTime * 120) % rainSpanW) + rainSpanW) % rainSpanW) - 30;
      const ry = ((((i * 93.3 + safeTime * speed) % rainSpanH) + rainSpanH) % rainSpanH) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 18);
    }
    ctx.stroke();

    if (weather === 'storm' && !reducedMotion && Math.sin(safeTime * 2.1) > 0.992) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }
  ctx.restore();
}

function drawInteractBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  touchMode: boolean,
  timeSec: number,
  clampBounds?: { minX: number; maxX: number; minY?: number; maxY?: number }
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const safe = label.slice(0, 18);
  const badge = touchMode ? 'TAP' : 'E';
  const bounce = Math.sin(safeTime * 5.2) * 3;
  ctx.save();
  ctx.font = 'bold 11px "Inter", "Segoe UI", system-ui, sans-serif';
  const w = Math.max(76, ctx.measureText(safe).width + 48);
  const h = 26;
  const lineHalf = 2.4 / 2;
  const pointerDrop = 7;
  let drawX = x;
  let drawY = y + bounce;
  if (clampBounds) {
    const halfW = w / 2 + 2;
    const loX = clampBounds.minX + halfW;
    const hiX = clampBounds.maxX - halfW;
    drawX = loX <= hiX ? Math.max(loX, Math.min(hiX, x)) : (clampBounds.minX + clampBounds.maxX) / 2;
    if (
      typeof clampBounds.minY === 'number' &&
      typeof clampBounds.maxY === 'number' &&
      Number.isFinite(clampBounds.minY) &&
      Number.isFinite(clampBounds.maxY)
    ) {
      const topExtent = h + lineHalf + 0.8;
      const bottomExtent = pointerDrop + lineHalf + 1.0;
      const loY = clampBounds.minY + topExtent;
      const hiY = clampBounds.maxY - bottomExtent;
      drawY =
        loY <= hiY
          ? Math.max(loY, Math.min(hiY, y + bounce))
          : (clampBounds.minY + clampBounds.maxY + topExtent - bottomExtent) / 2;
    }
  }
  ctx.translate(drawX, drawY);

  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  roundRectPath(ctx, -w / 2, -h, w, h, 13);
  ctx.fill();
  ctx.stroke();

  // Pointer tail
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(0, 7);
  ctx.lineTo(6, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Key badge pill
  ctx.fillStyle = '#3b82f6';
  roundRectPath(ctx, -w / 2 + 5, -h + 5, touchMode ? 30 : 18, 16, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, -w / 2 + 5 + (touchMode ? 15 : 9), -h + 13.5);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 11px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(safe, -w / 2 + (touchMode ? 40 : 28), -h + 13.5);
  ctx.restore();
}

export function drawParticles(
  ctx: CanvasRenderingContext2D,
  particles: readonly Particle[],
  space: 'world' | 'screen'
): void {
  for (const p of particles) {
    if (
      p.space !== space ||
      !Number.isFinite(p.life) ||
      p.life <= 0 ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.size) ||
      p.size <= 0
    ) {
      continue;
    }
    const safeMax = Number.isFinite(p.maxLife) && p.maxLife > 0 ? p.maxLife : 1;
    const t = Math.max(0, Math.min(1, p.life / safeMax));
    const safeAlpha = Number.isFinite(p.alpha) ? p.alpha : 0;
    const safeRot = Number.isFinite(p.rotation) ? p.rotation : 0;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, safeAlpha * t));
    ctx.translate(p.x, p.y);
    ctx.rotate(safeRot);
    if (p.shape === 'circle' || p.shape === 'smoke') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.5, p.size * (p.shape === 'smoke' ? 1.4 - t * 0.4 : t)), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'square') {
      const s = Math.max(1, p.size * t);
      ctx.fillStyle = p.color;
      ctx.fillRect(-s / 2, -s / 2, s, s);
    } else if (p.shape === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, p.size * (1.8 - t * 0.8)), 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.shape === 'star') {
      drawIcon(ctx, 'star', 0, 0, Math.max(6, p.size * 2.2), p.color);
    } else if (p.shape === 'heart') {
      drawIcon(ctx, 'heart', 0, 0, Math.max(6, p.size * 2.2), p.color);
    } else if (p.shape === 'leaf') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-p.size, 0);
      ctx.lineTo(p.size, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: readonly FloatingText[],
  space: 'world' | 'screen'
): void {
  for (const ft of texts) {
    if (
      ft.space !== space ||
      !Number.isFinite(ft.life) ||
      ft.life <= 0 ||
      !Number.isFinite(ft.x) ||
      !Number.isFinite(ft.y)
    ) {
      continue;
    }
    const safeMax = Number.isFinite(ft.maxLife) && ft.maxLife > 0 ? ft.maxLife : 1;
    const progress = Math.max(0, Math.min(1, 1 - ft.life / safeMax));
    const rawScale = Number.isFinite(ft.scale) && ft.scale > 0 ? ft.scale : 1;
    const safeScale = Math.max(0.2, Math.min(5, rawScale));
    const alpha = progress > 0.72 ? Math.max(0, (1 - progress) / 0.28) : 1;
    const pop = progress < 0.14 ? 0.55 + (progress / 0.14) * 0.75 : 1.0;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(ft.x, ft.y);
    ctx.scale(safeScale * pop, safeScale * pop);

    if (ft.badge) {
      ctx.font = 'bold 10px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.badge, 0, -18);
      ctx.fillStyle = '#fde047';
      ctx.fillText(ft.badge, 0, -18);
    }

    ctx.font = 'bold 20px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4.5;
    ctx.strokeText(ft.text, ft.icon ? 8 : 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.icon ? 8 : 0, 0);

    if (ft.icon) {
      drawIcon(ctx, ft.icon, -ctx.measureText(ft.text).width / 2 - 4, 0, 18, ft.color);
    }
    ctx.restore();
  }
}

export function renderWorldScene(
  ctx: CanvasRenderingContext2D,
  cam: CameraState,
  state: GameState,
  content: ContentRegistry,
  opts: WorldRenderOptions
): void {
  const district = content.districts[state.district];
  if (!district) return;

  const safeTime = Number.isFinite(opts.timeSec) ? opts.timeSec : 0;
  const lighting = getLightingState(state.clockMinutes, state.weather);
  const visible = getVisibleWorldBounds(cam, 96);

  applyScreenTransform(ctx, cam);
  ctx.fillStyle = district.bgColor;
  ctx.fillRect(0, 0, cam.viewW, cam.viewH);

  applyCameraTransform(ctx, cam);
  drawGround(ctx, district, visible, safeTime);
  drawExitSigns(ctx, district, safeTime);

  for (const obs of district.obstacles) {
    if (rectIntersects(obs, visible)) {
      drawObstacle(ctx, obs, district.id, safeTime);
    }
  }

  // Y-sorted render list for crisp 2.5D depth occlusion!
  const drawList: Array<{ sortY: number; draw: () => void }> = [];

  for (const zone of district.zones) {
    if (!rectIntersects(zone.bounds, visible)) continue;
    const isSolid = zone.solid;
    const sortY = isSolid ? zone.bounds.y + zone.bounds.h : zone.bounds.y + 8;
    drawList.push({
      sortY,
      draw: () => {
        if (zone.id === 'treehouse') {
          drawTreehouse(
            ctx,
            zone,
            state.treehouse,
            state.equippedCosmetics.treehouse_led,
            state.equippedCosmetics.treehouse_poster,
            state.equippedCosmetics.treehouse_decor,
            content.cosmetics,
            safeTime,
            opts.reducedMotion
          );
        } else {
          drawBuildingZone(ctx, zone, safeTime, lighting.lampsOn, opts.reducedMotion);
        }
      }
    });
  }

  // Decorative perimeter trees (culled to visible rect)
  const treeCoords: ReadonlyArray<[number, number, 'oak' | 'pine']> =
    district.id === 'wilderness'
      ? [
          [70, 120, 'pine'],
          [90, 480, 'pine'],
          [880, 110, 'pine'],
          [1640, 140, 'pine'],
          [1690, 460, 'pine'],
          [860, 1020, 'pine'],
          [1640, 1060, 'pine']
        ]
      : [
          [32, 260, 'oak'],
          [1720, 260, 'oak'],
          [80, 620, 'oak'],
          [1710, 740, 'oak'],
          [1160, 1100, 'oak']
        ];
  for (const [tx, ty, kind] of treeCoords) {
    if (tx >= visible.x - 40 && tx <= visible.x + visible.w + 40 && ty >= visible.y - 60 && ty <= visible.y + visible.h + 40) {
      drawList.push({ sortY: ty, draw: () => drawSceneryTree(ctx, tx, ty, kind, safeTime, district.id === 'wilderness' ? 1.15 : 0.95) });
    }
  }

  // NPCs & Dogs
  for (const npc of district.npcs) {
    if (!Number.isFinite(npc.x) || !Number.isFinite(npc.y)) {
      continue;
    }
    if (npc.x < visible.x - 50 || npc.x > visible.x + visible.w + 50 || npc.y < visible.y - 80 || npc.y > visible.y + visible.h + 60) {
      continue;
    }
    const npcRef: NpcDef = npc;
    drawList.push({
      sortY: npcRef.y,
      draw: () => {
        if (npcRef.isDog) {
          const gait: DogGait = npcRef.id === 'dog_kylo_finn' ? 'trot' : 'idle';
          drawDog(ctx, {
            x: npcRef.x,
            y: npcRef.y,
            dogId: npcRef.id,
            gait,
            timeSec: safeTime,
            facing: 'right',
            dogGear: state.equippedCosmetics.dog_gear,
            cosmeticCatalog: content.cosmetics
          });
        } else {
          drawCharacterRig(ctx, {
            x: npcRef.x,
            y: npcRef.y,
            characterId: npcRef.id,
            pose: 'idle',
            facing: 'down',
            timeSec: safeTime,
            primaryColor: npcRef.color,
            accentColor: npcRef.accentColor,
            label: npcRef.name
          });
        }
      }
    });
  }

  // Active trailing companion (Rohan or Taj!)
  if (state.companion) {
    const compX = state.x + (state.facing === 'right' ? -44 : state.facing === 'left' ? 44 : -36);
    const compY = state.y + (state.facing === 'down' ? -24 : 18);
    const compPose: RigPose = opts.isMoving ? (opts.playerSpeed > 180 ? 'run' : 'walk') : 'idle';
    drawList.push({
      sortY: compY,
      draw: () => {
        drawCharacterRig(ctx, {
          x: compX,
          y: compY,
          characterId: `companion_${state.companion!.id}`,
          pose: compPose,
          facing: state.facing,
          timeSec: safeTime,
          label: state.companion!.name
        });
      }
    });
  }

  // Player sibling (Asher or Elliot)
  const playerPose: RigPose =
    opts.activePose ?? (opts.isMoving ? (opts.playerSpeed > 195 ? 'run' : 'walk') : 'idle');
  drawList.push({
    sortY: state.y,
    draw: () => {
      drawCharacterRig(ctx, {
        x: state.x,
        y: state.y,
        characterId: state.activeSibling,
        pose: playerPose,
        facing: state.facing,
        timeSec: safeTime,
        equippedCosmetics: state.equippedCosmetics,
        cosmeticCatalog: content.cosmetics,
        label: state.activeSibling === 'asher' ? 'Asher' : 'Elliot'
      });

      if (opts.activeEmote) {
        drawEmoteBubble(ctx, state.x, state.y - 84, opts.activeEmote, safeTime, content.cosmetics);
      }
    }
  });

  drawList.sort((a, b) => a.sortY - b.sortY);
  for (const item of drawList) {
    item.draw();
  }

  // World-space particles
  drawParticles(ctx, opts.particles, 'world');

  // Dynamic Day/Night Lighting pass
  drawLightingPass(ctx, district, lighting, state.treehouse, safeTime);

  // Floating contextual interact bubble
  if (!opts.dialogOpen && state.mode === 'playing') {
    let bubbleTarget: { x: number; y: number; label: string } | null = null;
    if (state.nearbyNpcId) {
      const npc = district.npcs.find((n) => n.id === state.nearbyNpcId);
      if (npc) {
        bubbleTarget = {
          x: npc.x,
          y: npc.y - (npc.isDog ? 46 : 74),
          label: opts.interactHintLabel ?? npc.name
        };
      }
    } else if (state.nearbyZoneId) {
      const zone = district.zones.find((z) => z.id === state.nearbyZoneId);
      if (zone) {
        const anchor = zone.door ?? { x: zone.bounds.x + zone.bounds.w / 2, y: zone.bounds.y + zone.bounds.h / 2 };
        bubbleTarget = {
          x: anchor.x,
          y: anchor.y - 42,
          label: opts.interactHintLabel ?? zone.label ?? zone.name
        };
      }
    }
    if (bubbleTarget && Number.isFinite(bubbleTarget.x) && Number.isFinite(bubbleTarget.y)) {
      const unpadded = getVisibleWorldBounds(cam, 0);
      drawInteractBubble(ctx, bubbleTarget.x, bubbleTarget.y, bubbleTarget.label, opts.touchMode, safeTime, {
        minX: unpadded.x,
        maxX: unpadded.x + unpadded.w,
        minY: unpadded.y,
        maxY: unpadded.y + unpadded.h
      });
    }
  }

  // Optional debug hitboxes
  if (opts.showDebugHitboxes) {
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.lineWidth = 2;
    for (const z of district.zones) {
      if (z.solid) {
        ctx.strokeRect(z.bounds.x, z.bounds.y, z.bounds.w, z.bounds.h);
      }
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.strokeRect(state.x - 14, state.y - 14, 28, 28);
    ctx.restore();
  }

  drawFloatingTexts(ctx, opts.floatingTexts, 'world');

  // Screen-space weather & popups
  applyScreenTransform(ctx, cam);
  drawWeatherOverlay(ctx, cam, state.weather, safeTime, opts.reducedMotion);
  drawParticles(ctx, opts.particles, 'screen');
  drawFloatingTexts(ctx, opts.floatingTexts, 'screen');
}
