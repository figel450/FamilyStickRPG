import type {
  BattleState,
  CombatElement,
  ContentRegistry,
  GameState,
  StatusInstance
} from '../engine/types';
import { applyScreenTransform, type CameraState } from './camera';
import { drawIcon, resolveElementIcon, resolveStatusIcon } from './icons';
import { drawCharacterRig, type RigPose } from './rigs';
import { drawFloatingTexts, drawParticles, type FloatingText, type Particle } from './worldRenderer';

export interface BattleRenderOptions {
  timeSec: number;
  reducedMotion: boolean;
  battleTimingCursor?: number;
  battleFlashTarget?: 'player' | 'enemy' | null;
  battleSmugPercent?: number;
  battleCrewRescue?: boolean;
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

export function computeSmugPercent(battle: BattleState, override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override)) {
    return Math.max(0, Math.min(100, override));
  }
  const maxHp = Number.isFinite(battle.enemy.maxHp) && battle.enemy.maxHp > 0 ? battle.enemy.maxHp : 0;
  const hp = Number.isFinite(battle.enemy.hp) ? Math.max(0, battle.enemy.hp) : 0;
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  const smugBonus = battle.enemy.statuses.some((s) => s.id === 'smug') ? 18 : 0;
  return Math.max(0, Math.min(100, Math.round(ratio * 82 + smugBonus)));
}

function getElementColor(el: CombatElement): string {
  switch (el) {
    case 'burger':
      return '#f59e0b';
    case 'fire':
      return '#ef4444';
    case 'tech':
      return '#38bdf8';
    case 'snack':
      return '#fde047';
    case 'sports':
      return '#f97316';
    case 'comedy':
      return '#a855f7';
    case 'heart':
      return '#fb7185';
    case 'wild':
      return '#22c55e';
    default:
      return '#94a3b8';
  }
}

function drawStatusPills(
  ctx: CanvasRenderingContext2D,
  statuses: readonly StatusInstance[],
  cx: number,
  y: number
): void {
  const shown = statuses.slice(0, 4);
  if (shown.length === 0) return;
  const gap = 28;
  const startX = cx - ((shown.length - 1) * gap) / 2;
  for (let i = 0; i < shown.length; i += 1) {
    const st = shown[i];
    if (!st) continue;
    const px = startX + i * gap;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawIcon(ctx, resolveStatusIcon(st.id), px, y, 15);
  }
}

function drawSmugOMeter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  percent: number,
  timeSec: number,
  scale = 1
): void {
  const p = Math.max(0, Math.min(100, percent)) / 100;
  const wobble = Math.sin(timeSec * (p > 0.6 ? 6 : 2.5)) * (p > 0.6 ? 3 : 1.5);
  const r = 18 + p * 30;

  ctx.save();
  ctx.translate(x, y);
  if (scale !== 1) {
    ctx.scale(scale, scale);
  }

  // Brass stand tube
  ctx.fillStyle = '#b45309';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.fillRect(-7, 26, 14, 38);
  ctx.strokeRect(-7, 26, 14, 38);

  // Inflating/deflating glossy balloon
  ctx.fillStyle = p > 0.65 ? '#ef4444' : p > 0.35 ? '#f472b6' : '#94a3b8';
  ctx.beginPath();
  ctx.ellipse(wobble * 0.4, 20 - r, r * 0.92, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3 + wobble * 0.4, 18 - r * 1.35, r * 0.22, r * 0.35, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 10px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SMUG', 0, 44);
  ctx.fillStyle = '#fef08a';
  ctx.fillText(`${Math.round(percent)}%`, 0, 56);
  ctx.restore();
}

function drawEvilHamburger(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  part2: boolean,
  timeSec: number,
  hitFlash: boolean
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const scale = part2 ? 1.15 : 1.0;
  const bob = Math.sin(safeTime * (part2 ? 5.6 : 3.8)) * 7;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);

  // Part 2 neon Super Power Juice aura rings!
  if (part2) {
    ctx.save();
    for (let i = 0; i < 2; i += 1) {
      const rr = 68 + Math.sin(safeTime * 6 + i * 2) * 10 + i * 16;
      ctx.strokeStyle = i === 0 ? 'rgba(34, 211, 238, 0.65)' : 'rgba(132, 204, 22, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -40, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;

  // Bottom bun
  ctx.fillStyle = hitFlash ? '#ffffff' : '#d97706';
  roundRectPath(ctx, -56, -12, 112, 22, 10);
  ctx.fill();
  ctx.stroke();

  // Beef patty (+ double decker for Part 2)
  ctx.fillStyle = hitFlash ? '#ffffff' : '#7c2d12';
  roundRectPath(ctx, -60, -32, 120, 22, 9);
  ctx.fill();
  ctx.stroke();
  if (part2) {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#581c11';
    roundRectPath(ctx, -60, -48, 120, 18, 8);
    ctx.fill();
    ctx.stroke();
  }

  // Melting cheddar fangs
  ctx.fillStyle = hitFlash ? '#ffffff' : '#facc15';
  ctx.beginPath();
  ctx.moveTo(-58, part2 ? -48 : -32);
  ctx.lineTo(58, part2 ? -48 : -32);
  ctx.lineTo(44, part2 ? -24 : -10);
  ctx.lineTo(26, part2 ? -36 : -20);
  ctx.lineTo(4, part2 ? -18 : -4);
  ctx.lineTo(-18, part2 ? -34 : -18);
  ctx.lineTo(-42, part2 ? -22 : -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Angry wavy lettuce brows
  const yTop = part2 ? -64 : -48;
  ctx.fillStyle = hitFlash ? '#ffffff' : '#22c55e';
  roundRectPath(ctx, -64, yTop, 128, 16, 8);
  ctx.fill();
  ctx.stroke();

  // Sesame dome crown
  ctx.fillStyle = hitFlash ? '#ffffff' : '#f59e0b';
  ctx.beginPath();
  ctx.arc(0, yTop + 2, 58, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sesame seeds
  if (!hitFlash) {
    ctx.fillStyle = '#fef3c7';
    for (const [sx, sy] of [
      [-28, yTop - 22],
      [-6, yTop - 36],
      [18, yTop - 26],
      [34, yTop - 12],
      [-14, yTop - 12]
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, 4, 2.2, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Furious glowing comic eyes + brows
  ctx.fillStyle = part2 ? '#22d3ee' : '#fef08a';
  ctx.beginPath();
  ctx.arc(-20, yTop - 10, 10, 0, Math.PI * 2);
  ctx.arc(20, yTop - 10, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(-20, yTop - 10, 4.5, 0, Math.PI * 2);
  ctx.arc(20, yTop - 10, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Angled lettuce eyebrows
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-36, yTop - 26);
  ctx.lineTo(-8, yTop - 16);
  ctx.moveTo(36, yTop - 26);
  ctx.lineTo(8, yTop - 16);
  ctx.stroke();

  // Boxing-glove cartoon hands
  const armWave = Math.sin(safeTime * 6.5) * 14;
  ctx.fillStyle = hitFlash ? '#ffffff' : '#ef4444';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(-74, -26 + armWave, 16, 0, Math.PI * 2);
  ctx.arc(74, -26 - armWave, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  enemyId: string,
  x: number,
  y: number,
  timeSec: number,
  hitFlash = false
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const bob = Math.sin(safeTime * 3.4) * 5;
  if (enemyId === 'evil_hamburger_part1' || enemyId === 'boss_evil_hamburger_1') {
    drawEvilHamburger(ctx, x, y, false, safeTime, hitFlash);
    return;
  }
  if (enemyId === 'evil_hamburger_part2' || enemyId === 'boss_evil_hamburger_2') {
    drawEvilHamburger(ctx, x, y, true, safeTime, hitFlash);
    return;
  }
  if (enemyId === 'supreme_court_1' || enemyId === 'boss_logic_ator') {
    drawCharacterRig(ctx, {
      x,
      y: y + 8,
      characterId: 'boss_logic_ator',
      pose: Math.sin(safeTime * 2) > 0.3 ? 'attack' : 'idle',
      facing: 'left',
      timeSec: safeTime,
      hitFlash,
      scaleOverride: 1.85
    });
    return;
  }
  if (enemyId === 'supreme_court_2' || enemyId === 'boss_logic_saurus') {
    drawCharacterRig(ctx, {
      x,
      y: y + 8,
      characterId: 'logic_saurus',
      pose: 'attack',
      facing: 'left',
      timeSec: safeTime,
      hitFlash,
      scaleOverride: 1.65
    });
    return;
  }
  if (enemyId === 'salty_burger_minion' || enemyId === 'enemy_salty_burger') {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.62, 0.62);
    drawEvilHamburger(ctx, 0, 0, false, safeTime * 1.1, hitFlash);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(x, y - 34 + bob);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.6;

  if (enemyId === 'rogue_fries' || enemyId === 'enemy_rogue_fries') {
    // Golden fries sticking out of red carton
    ctx.fillStyle = hitFlash ? '#ffffff' : '#facc15';
    for (let i = -3; i <= 3; i += 1) {
      ctx.fillRect(i * 9 - 3, -38 + Math.abs(i) * 4, 7, 36);
      ctx.strokeRect(i * 9 - 3, -38 + Math.abs(i) * 4, 7, 36);
    }
    ctx.fillStyle = hitFlash ? '#ffffff' : '#dc2626';
    roundRectPath(ctx, -32, -8, 64, 42, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-11, 10, 4, 0, Math.PI * 2);
    ctx.arc(11, 10, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (enemyId === 'cheddar_onion_roll' || enemyId === 'enemy_cheddar_onion_roll') {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#1e293b';
    roundRectPath(ctx, -36, -24, 72, 48, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(-6, -2, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (enemyId === 'zucchini_ambush' || enemyId === 'enemy_zucchini') {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#16a34a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 38, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Goofy mustache
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-16, 4, 32, 6);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-7, -10, 4, 0, Math.PI * 2);
    ctx.arc(7, -10, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (enemyId === 'smug_o_meter_bot' || enemyId === 'enemy_smug_bot') {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#a855f7';
    roundRectPath(ctx, -30, -26, 60, 44, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(-18, -14, 36, 18);
    drawIcon(ctx, 'crown', 0, -40, 24, '#facc15');
  } else if (enemyId === 'spaghetti_print_golem' || enemyId === 'enemy_spaghetti_golem') {
    ctx.strokeStyle = hitFlash ? '#ffffff' : '#06b6d4';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      ctx.arc(Math.sin(i * 1.8) * 14, -18 + i * 7, 24 - Math.abs(i - 2.5) * 3, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(0, -6, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (enemyId === 'spark_plug_gremlin' || enemyId === 'enemy_spark_gremlin') {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, -6, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawIcon(ctx, 'energy', 0, -6, 28, '#facc15');
  } else if (enemyId === 'slurpee_brainfreeze' || enemyId === 'enemy_brainfreeze') {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#22d3ee';
    ctx.beginPath();
    ctx.arc(0, 6, 30, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hitFlash ? '#ffffff' : '#f43f5e';
    ctx.fillRect(-30, 6, 60, 24);
    ctx.strokeRect(-30, 6, 60, 24);
    drawIcon(ctx, 'snowflake', 0, -8, 22, '#e0f2fe');
  } else {
    ctx.fillStyle = hitFlash ? '#ffffff' : '#64748b';
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawIcon(ctx, 'star', 0, 0, 28, '#facc15');
  }

  ctx.restore();
}

export function renderBattleScene(
  ctx: CanvasRenderingContext2D,
  cam: CameraState,
  state: GameState,
  battle: BattleState,
  content: ContentRegistry,
  opts: BattleRenderOptions
): void {
  const safeTime = Number.isFinite(opts.timeSec) ? opts.timeSec : 0;
  const w = Math.max(1, Number.isFinite(cam.viewW) ? cam.viewW : 1120);
  const h = Math.max(1, Number.isFinite(cam.viewH) ? cam.viewH : 700);
  const shakeX = Number.isFinite(cam.shakeX) ? cam.shakeX : 0;
  const shakeY = Number.isFinite(cam.shakeY) ? cam.shakeY : 0;
  const stageH = Math.round(h * 0.68);
  const enemyId = battle.enemyId;
  const isBurger1 = enemyId === 'evil_hamburger_part1';
  const isBurger2 = enemyId === 'evil_hamburger_part2';
  const isCourt = enemyId === 'supreme_court_1' || enemyId === 'supreme_court_2';

  applyScreenTransform(ctx, cam);

  ctx.save();
  ctx.translate(shakeX * 2, shakeY * 2);

  // 1. Backdrop by arena
  if (isCourt) {
    const grad = ctx.createLinearGradient(0, 0, 0, stageH);
    grad.addColorStop(0, '#451a03');
    grad.addColorStop(1, '#78350f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Wood paneling & gilded pillars
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
    ctx.lineWidth = 2;
    for (let px = 40; px < w; px += 90) {
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, stageH);
      ctx.stroke();
    }
    ctx.fillStyle = '#581c87';
    ctx.fillRect(w * 0.25, 0, w * 0.5, 42);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(w * 0.25, 38, w * 0.5, 4);
  } else if (isBurger1 || isBurger2) {
    const grad = ctx.createLinearGradient(0, 0, 0, stageH);
    if (isBurger2) {
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.55, '#3b0764');
      grad.addColorStop(1, '#7c2d12');
    } else {
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(0.6, '#713f12');
      grad.addColorStop(1, '#451a03');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Treehouse couch & TV props
    ctx.fillStyle = '#6b21a8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, w * 0.14, stageH - 120, 110, 48, 12);
    ctx.fill();
    ctx.stroke();

    // TV (cracked in Phase 2+)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(w * 0.45 - 40, stageH - 148, 80, 50);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(w * 0.45 - 40, stageH - 148, 80, 50);
    if (battle.activePhaseIndex >= 1) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.45 - 26, stageH - 142);
      ctx.lineTo(w * 0.45 + 6, stageH - 118);
      ctx.lineTo(w * 0.45 + 24, stageH - 104);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(w * 0.45 - 34, stageH - 142, 68, 38);
    }

    // Flames during fire phase
    if (battle.activePhaseIndex >= 2 || state.treehouse.fireDamageActive) {
      for (let i = 0; i < 6; i += 1) {
        const fx = w * (0.1 + i * 0.16);
        drawIcon(ctx, 'flame', fx, stageH - 64 + Math.sin(safeTime * 12 + i) * 6, 40, i % 2 === 0 ? '#ef4444' : '#f97316');
      }
    }

    // Red/Blue Fireman Siren Sweep!
    const sweep = opts.reducedMotion ? 0.1 : 0.18 + Math.sin(safeTime * 7.5) * 0.12;
    ctx.fillStyle = `rgba(239, 68, 68, ${Math.max(0.05, sweep)})`;
    ctx.fillRect(0, 0, w * 0.5, stageH);
    ctx.fillStyle = `rgba(59, 130, 246, ${Math.max(0.05, 0.28 - sweep)})`;
    ctx.fillRect(w * 0.5, 0, w * 0.5, stageH);

    // Crew rescue water cannon arcs on Phase 3 / rescue
    if (opts.battleCrewRescue || (isBurger2 && battle.activePhaseIndex >= 2)) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, stageH - 40);
      ctx.quadraticCurveTo(w * 0.35, stageH - 180, w * 0.68, stageH - 105);
      ctx.stroke();
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, stageH);
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(0.55, '#f59e0b');
    grad.addColorStop(1, '#15803d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Lower deck dark backdrop behind DOM tray
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, stageH, w, h - stageH);

  // 2. Spotlight dais rings
  const playerX = Math.max(82, w * 0.26);
  const playerY = stageH - 46;
  const bossScale = isBurger2 && w < 420 ? Math.max(0.72, Math.min(1, (w - 28) / 360)) : 1;
  const burger2HalfExtent = Math.ceil(96 * 1.15 * bossScale);
  const b2Lo = 4 + burger2HalfExtent;
  const b2Hi = w - 4 - burger2HalfExtent;
  const enemyX = isBurger2
    ? b2Lo <= b2Hi
      ? Math.min(b2Hi, Math.max(b2Lo, w * 0.72))
      : w / 2
    : Math.min(w - 92, w * 0.72);
  const enemyY = Math.max(138, stageH - 86);
  const maxEnemyRx = Math.max(1, Math.min(enemyX - 4, w - 4 - enemyX));
  const enemyShadowRx = Math.min(96 * bossScale, maxEnemyRx);
  const enemyShadowRy = 26 * bossScale;
  const enemyHaloRx = Math.min(90 * bossScale, Math.max(1, maxEnemyRx - 2));
  const enemyHaloRy = 24 * bossScale;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.beginPath();
  ctx.ellipse(playerX, playerY + 8, 72, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(enemyX, enemyY + 12, enemyShadowRx, enemyShadowRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Elemental halo under enemy
  const elColor = getElementColor(battle.enemy.element);
  ctx.strokeStyle = elColor;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(enemyX, enemyY + 12, enemyHaloRx, enemyHaloRy, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Bench sibling peek when tagGauge ready
  if (battle.tagGauge >= 100) {
    drawCharacterRig(ctx, {
      x: Math.max(30, playerX - 64),
      y: playerY - 4,
      characterId: battle.activeSibling === 'asher' ? 'elliot' : 'asher',
      pose: 'celebrate',
      facing: 'right',
      timeSec: safeTime,
      scaleOverride: 0.9
    });
  }

  // 4. Active player sibling
  const playerPose: RigPose =
    opts.battleFlashTarget === 'player' ? 'hurt' : battle.player.defending ? 'defend' : 'idle';
  drawCharacterRig(ctx, {
    x: playerX + (opts.battleFlashTarget === 'player' ? -14 : 0),
    y: playerY,
    characterId: battle.activeSibling,
    pose: playerPose,
    facing: 'right',
    timeSec: safeTime,
    equippedCosmetics: state.equippedCosmetics,
    cosmeticCatalog: content.cosmetics,
    hitFlash: opts.battleFlashTarget === 'player',
    scaleOverride: w < 520 ? 1.35 : 1.7
  });

  // 5. Enemy / Boss sprite
  const enemyDef = content.enemies[battle.enemyId];
  const enemyDrawX =
    opts.battleFlashTarget === 'enemy'
      ? isBurger2
        ? b2Lo <= b2Hi
          ? Math.min(b2Hi, enemyX + 14)
          : w / 2
        : enemyX + 14
      : enemyX;
  if (bossScale !== 1) {
    ctx.save();
    ctx.translate(enemyDrawX, enemyY);
    ctx.scale(bossScale, bossScale);
    drawEnemySprite(
      ctx,
      enemyDef?.spriteId ?? battle.enemyId,
      0,
      0,
      safeTime,
      opts.battleFlashTarget === 'enemy'
    );
    ctx.restore();
  } else {
    drawEnemySprite(
      ctx,
      enemyDef?.spriteId ?? battle.enemyId,
      enemyDrawX,
      enemyY,
      safeTime,
      opts.battleFlashTarget === 'enemy'
    );
  }

  // 6. Enemy element badge placement (shared with Smug-o-Meter layout below)
  const enemyPillHalfW = 55; // up to 4 pills spaced by 28px + 12.7px outer radius
  const elHalf = 13;
  const elX = Math.max(elHalf + 4, Math.min(w - elHalf - 4, enemyX + enemyPillHalfW + elHalf + 4));

  // Supreme Court Smug-o-Meter balloon gauge!
  if (isCourt) {
    const smugPct = computeSmugPercent(battle, opts.battleSmugPercent);
    const enemyPillTop = enemyY - 145;
    const enemyPillLeft = enemyX - enemyPillHalfW;
    const playerPillTop = playerY - 135;
    const elRight = elX + elHalf;
    const preferredScale = w < 360 || stageH < 420 ? 0.72 : 1;
    const smugFullW = 94; // 2 * 47px (balloon + wobble + stroke)
    const smugFullH = 142; // 77px above + 65px below origin
    const pad = 4;
    const gap = 8;

    let smugScale = preferredScale;
    let smugX: number;
    let smugY: number;

    // Mode A: dock to the right of the enemy element badge if it fits cleanly inside stage bounds
    const prefHalfW = Math.ceil(47 * preferredScale);
    const prefTopH = Math.ceil(77 * preferredScale);
    const prefBotH = Math.ceil(65 * preferredScale);
    const rightMinX = elRight + gap + prefHalfW;
    const rightMaxX = w - pad - prefHalfW;
    if (rightMinX <= rightMaxX && prefTopH + prefBotH <= stageH - pad * 2) {
      smugX = Math.max(rightMinX, Math.min(rightMaxX, enemyX + 150));
      const minY = pad + prefTopH;
      const maxY = stageH - pad - prefBotH;
      smugY = Math.max(minY, Math.min(maxY, enemyY - 72));
    } else {
      // Mode B: dock above enemy status pills when sufficient vertical headroom exists
      const availAboveH = enemyPillTop - gap - pad;
      const aboveScale = Math.min(preferredScale, (availAboveH - 2) / smugFullH);
      if (aboveScale >= 0.62 && smugFullW * aboveScale <= w - pad * 2) {
        smugScale = aboveScale;
        const halfW = Math.ceil(47 * smugScale);
        const topH = Math.ceil(77 * smugScale);
        const botH = Math.ceil(65 * smugScale);
        smugX = Math.max(pad + halfW, Math.min(w - pad - halfW, w - 60));
        const minY = pad + topH;
        const maxY = Math.max(minY, enemyPillTop - gap - botH);
        const rawY = smugScale < 0.85 ? Math.round((minY + maxY) / 2) : Math.max(108, Math.min(180, enemyY - 260));
        smugY = Math.max(minY, Math.min(maxY, rawY));
      } else {
        // Mode C: dock in the top-left open band (left of enemy pills & above player pills) on short narrow viewports
        const availLeftW = enemyPillLeft - gap - pad;
        const availLeftH = Math.min(stageH - pad * 2, playerPillTop - gap - pad);
        const fitScale = Math.min(preferredScale, (availLeftW - 2) / smugFullW, (availLeftH - 2) / smugFullH);
        smugScale = Math.max(0.25, fitScale);
        const halfW = Math.ceil(47 * smugScale);
        const topH = Math.ceil(77 * smugScale);
        const botH = Math.ceil(65 * smugScale);
        const maxX = Math.max(pad + halfW, enemyPillLeft - gap - halfW);
        smugX = Math.max(pad + halfW, Math.min(maxX, pad + halfW + 16));
        const minY = pad + topH;
        const maxY = Math.max(minY, Math.min(stageH - pad, playerPillTop - gap) - botH);
        smugY = Math.max(minY, Math.min(maxY, Math.round((minY + maxY) / 2)));
      }
    }
    drawSmugOMeter(ctx, smugX, smugY, smugPct, safeTime, smugScale);
  }

  // 6. Status icon pills & element badge
  drawStatusPills(ctx, battle.player.statuses, playerX, playerY - 122);
  drawStatusPills(ctx, battle.enemy.statuses, enemyX, enemyY - 132);
  drawIcon(ctx, resolveElementIcon(battle.enemy.element), elX, enemyY - 110, 26, elColor);

  // 7. Optional combat timing bar ring
  if (typeof opts.battleTimingCursor === 'number' && Number.isFinite(opts.battleTimingCursor)) {
    const barW = Math.min(260, w - 48);
    const bx = w / 2 - barW / 2;
    const by = stageH - 22;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    roundRectPath(ctx, bx, by, barW, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(bx + barW * 0.42, by, barW * 0.16, 12);
    const cx = bx + Math.max(0, Math.min(1, opts.battleTimingCursor)) * barW;
    ctx.fillStyle = '#facc15';
    ctx.fillRect(cx - 3, by - 4, 6, 20);
  }

  ctx.restore(); // shake

  drawParticles(ctx, opts.particles, 'screen');
  drawFloatingTexts(ctx, opts.floatingTexts, 'screen');
}
