import type { CosmeticItem, Facing } from '../engine/types';
import { normalizeCosmeticToken } from './rigs';

export type DogGait = 'idle' | 'trot' | 'bound' | 'sit' | 'bark';
export type DogId = 'beignet' | 'kylo' | 'finn' | 'dog_kylo_finn';

export interface DogCoat {
  readonly id: 'beignet' | 'kylo' | 'finn';
  readonly name: string;
  readonly scale: number;
  readonly coat: string;
  readonly belly: string;
  readonly earColor: string;
  readonly fluffy: boolean;
  readonly eyeSpot: boolean;
}

export const DOG_COATS: Readonly<Record<'beignet' | 'kylo' | 'finn', DogCoat>> = {
  beignet: {
    id: 'beignet',
    name: 'Beignet',
    scale: 1.05,
    coat: '#d97706',
    belly: '#fef3c7',
    earColor: '#b45309',
    fluffy: true,
    eyeSpot: false
  },
  kylo: {
    id: 'kylo',
    name: 'Kylo',
    scale: 0.92,
    coat: '#991b1b',
    belly: '#fee2e2',
    earColor: '#7f1d1d',
    fluffy: false,
    eyeSpot: false
  },
  finn: {
    id: 'finn',
    name: 'Finn',
    scale: 0.86,
    coat: '#b45309',
    belly: '#fef3c7',
    earColor: '#7c2d12',
    fluffy: false,
    eyeSpot: true
  }
};

export interface DogLegPose {
  readonly fl: number;
  readonly fr: number;
  readonly bl: number;
  readonly br: number;
  readonly hopY: number;
  readonly tailRad: number;
}

export function computeDogGaitPose(gait: DogGait, timeSec: number, phaseOffset = 0): DogLegPose {
  const t = (Number.isFinite(timeSec) ? timeSec : 0) + (Number.isFinite(phaseOffset) ? phaseOffset : 0);
  if (gait === 'trot') {
    const s = Math.sin(t * 10);
    return {
      fl: s * 0.45,
      br: s * 0.45,
      fr: -s * 0.45,
      bl: -s * 0.45,
      hopY: -Math.abs(Math.cos(t * 10)) * 2.5,
      tailRad: Math.sin(t * 14) * 0.55
    };
  }
  if (gait === 'bound') {
    const s = Math.sin(t * 14);
    return {
      fl: s * 0.72,
      fr: Math.sin(t * 14 + 0.25) * 0.72,
      bl: -s * 0.72,
      br: -Math.sin(t * 14 + 0.25) * 0.72,
      hopY: -Math.max(0, s) * 6.5,
      tailRad: Math.sin(t * 16) * 0.65
    };
  }
  if (gait === 'sit') {
    return {
      fl: 0.08,
      fr: -0.05,
      bl: -0.95,
      br: -0.88,
      hopY: 2.5,
      tailRad: Math.sin(t * 9) * 0.42
    };
  }
  if (gait === 'bark') {
    const hop = Math.abs(Math.sin(t * 12)) * 4;
    return {
      fl: -0.25,
      fr: 0.25,
      bl: 0.2,
      br: -0.15,
      hopY: -hop,
      tailRad: Math.sin(t * 18) * 0.6
    };
  }
  return {
    fl: 0,
    fr: 0,
    bl: 0,
    br: 0,
    hopY: Math.sin(t * 3.1) * 0.8,
    tailRad: Math.sin(t * 6) * 0.42
  };
}

function drawQuadrupedLeg(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  angle: number,
  color: string,
  pawColor: string
): void {
  const kneeX = hipX + Math.sin(angle) * 7.5;
  const kneeY = hipY + Math.cos(angle) * 7.5;
  const pawX = kneeX + Math.sin(angle * 0.6) * 6;
  const pawY = kneeY + Math.cos(angle * 0.6) * 6;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7.4;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(kneeX, kneeY);
  ctx.lineTo(pawX, pawY);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(kneeX, kneeY);
  ctx.lineTo(pawX, pawY);
  ctx.stroke();

  ctx.fillStyle = pawColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(pawX + 1.5, pawY + 1, 3.8, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawDogGear(ctx: CanvasRenderingContext2D, gearToken: string | null, coat: DogCoat, timeSec: number): void {
  if (!gearToken) return;
  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;

  if (gearToken === 'dog_bandana_amber') {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(4, -15.5);
    ctx.lineTo(14.5, -13);
    ctx.lineTo(9.5, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(7, -12.5);
    ctx.lineTo(11, -9);
    ctx.stroke();
  } else if (gearToken === 'dog_bowtie_crimson') {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(11, -13);
    ctx.lineTo(6.5, -16);
    ctx.lineTo(6.5, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(11, -13);
    ctx.lineTo(15.5, -16);
    ctx.lineTo(15.5, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(11, -13, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (gearToken === 'dog_cape_pups') {
    const safeT = Number.isFinite(timeSec) ? timeSec : 0;
    const flutter = Math.sin(safeT * 12) * 3.5;
    ctx.fillStyle = coat.id === 'beignet' ? '#3b82f6' : coat.id === 'kylo' ? '#ef4444' : '#a78bfa';
    ctx.beginPath();
    ctx.moveTo(6, -18.5);
    ctx.quadraticCurveTo(-8, -24 + flutter, -22, -16 + flutter);
    ctx.lineTo(-17, -9 + flutter * 0.6);
    ctx.quadraticCurveTo(-4, -12, 8, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (gearToken === 'dog_flower_collar') {
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(5, -16.5);
    ctx.lineTo(13, -12);
    ctx.stroke();
    // Little daisy blossoms
    for (const [fx, fy] of [
      [7, -14.5],
      [10.5, -12.5],
      [13, -10.8]
    ] as const) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(fx, fy, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(fx, fy, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Graceful collar fallback for future dog gear
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(5, -16);
    ctx.lineTo(13, -12);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(12.5, -10.8, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSingleDog(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  coat: DogCoat,
  gait: DogGait,
  timeSec: number,
  facing: Facing,
  dogGearToken: string | null,
  phaseOffset: number
): void {
  const dir = facing === 'left' ? -1 : 1;
  const safeT = Number.isFinite(timeSec) ? timeSec : 0;
  const safePhase = Number.isFinite(phaseOffset) ? phaseOffset : 0;
  const pose = computeDogGaitPose(gait, safeT, safePhase);
  const blink = (((safeT + safePhase * 2.1) % 3.6) + 3.6) % 3.6 < 0.13;
  const farCoat = coat.earColor;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * coat.scale, coat.scale);

  // Ground shadow
  const shScale = Math.max(0.7, 1 + pose.hopY * 0.03);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 18 * shScale, 5.5 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, pose.hopY);

  // 1. Far legs (back-left, front-left)
  drawQuadrupedLeg(ctx, -10, -11, pose.bl, farCoat, coat.belly);
  drawQuadrupedLeg(ctx, 9, -11, pose.fl, farCoat, coat.belly);

  // 2. Fluffy wagging tail
  ctx.save();
  ctx.translate(-14, -17);
  ctx.rotate(pose.tailRad - 0.5);
  ctx.fillStyle = coat.fluffy ? coat.belly : coat.coat;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-7, -8, -4, -16);
  ctx.quadraticCurveTo(3, -12, 3, -1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 3. Body capsule + fluffy chest
  ctx.fillStyle = coat.coat;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, -15, 16, coat.fluffy ? 9.6 : 8.2, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Soft cream belly patch
  ctx.fillStyle = coat.belly;
  ctx.beginPath();
  ctx.ellipse(3, -11.5, 10, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Optional superhero cape sits over torso before neck
  if (dogGearToken === 'dog_cape_pups') {
    drawDogGear(ctx, dogGearToken, coat, safeT);
  }

  // 4. Near legs (back-right, front-right)
  drawQuadrupedLeg(ctx, -6, -10, pose.br, coat.coat, coat.belly);
  drawQuadrupedLeg(ctx, 11, -10, pose.fr, coat.coat, coat.belly);

  // 5. Collar/bandana/bowtie/flower gear on chest
  if (dogGearToken && dogGearToken !== 'dog_cape_pups') {
    drawDogGear(ctx, dogGearToken, coat, safeT);
  }

  // 6. Head, muzzle, floppy ears, nose, blinking eye & panting tongue
  ctx.save();
  ctx.translate(15, -24);
  if (gait === 'bark') {
    ctx.rotate(-0.12 + Math.sin(safeT * 16) * 0.08);
  }

  // Back ear
  ctx.fillStyle = coat.earColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(-5, -8, 3.8, coat.fluffy ? 6.8 : 5.4, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Skull
  ctx.fillStyle = coat.coat;
  ctx.beginPath();
  ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (coat.eyeSpot) {
    ctx.fillStyle = coat.earColor;
    ctx.beginPath();
    ctx.arc(3.2, -1.5, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Muzzle
  ctx.fillStyle = coat.belly;
  ctx.beginPath();
  ctx.ellipse(7.5, 2.2, 6.2, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Shiny nose
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(12, 0.5, 2.6, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Panting/barking tongue
  if (gait === 'bark' || gait === 'bound' || gait === 'trot') {
    const tongueLen = gait === 'bark' ? 6.2 : 3.6 + Math.abs(Math.sin(safeT * 8)) * 1.6;
    ctx.fillStyle = '#fb7185';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(8.2, 6.2 + tongueLen * 0.25, 2.1, tongueLen * 0.55, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Eye
  if (blink) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(1.5, -2);
    ctx.lineTo(5, -2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(3.2, -2.2, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.8, -2.8, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Floppy front ear
  ctx.fillStyle = coat.earColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(-4.5, 1.2 + Math.sin(safeT * 9 + safePhase) * 1, 4.1, coat.fluffy ? 7.2 : 5.6, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore(); // head
  ctx.restore(); // root
}

export interface DrawDogOptions {
  x: number;
  y: number;
  dogId: string;
  gait?: DogGait;
  timeSec?: number;
  facing?: Facing;
  dogGear?: string | null;
  cosmeticCatalog?: readonly CosmeticItem[];
  showBarkTag?: boolean;
}

export function drawDog(ctx: CanvasRenderingContext2D, opts: DrawDogOptions): void {
  const gait = opts.gait ?? 'idle';
  const timeSec = Number.isFinite(opts.timeSec) ? (opts.timeSec ?? 0) : 0;
  const facing = opts.facing ?? 'right';
  const sx = Number.isFinite(opts.x) ? opts.x : 0;
  const sy = Number.isFinite(opts.y) ? opts.y : 0;
  const gearToken = normalizeCosmeticToken(opts.dogGear, opts.cosmeticCatalog);

  if (opts.dogId === 'dog_kylo_finn') {
    drawSingleDog(ctx, sx - 19, sy - 4, DOG_COATS.kylo, gait, timeSec, facing, gearToken, 0);
    drawSingleDog(ctx, sx + 19, sy + 5, DOG_COATS.finn, gait, timeSec, facing, gearToken, 1.45);
  } else if (opts.dogId === 'kylo') {
    drawSingleDog(ctx, sx, sy, DOG_COATS.kylo, gait, timeSec, facing, gearToken, 0);
  } else if (opts.dogId === 'finn') {
    drawSingleDog(ctx, sx, sy, DOG_COATS.finn, gait, timeSec, facing, gearToken, 0.7);
  } else {
    drawSingleDog(ctx, sx, sy, DOG_COATS.beignet, gait, timeSec, facing, gearToken, 0.3);
  }

  if (opts.showBarkTag || gait === 'bark') {
    ctx.save();
    ctx.font = 'bold 10px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = opts.dogId === 'beignet' ? 'SNIFF?' : 'BORK!';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(text, sx + 1, sy - 44);
    ctx.fillStyle = '#fef08a';
    ctx.fillText(text, sx, sy - 45);
    ctx.restore();
  }
}

export function drawDogToy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rotation = 0,
  squash = 1
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeRot = Number.isFinite(rotation) ? rotation : 0;
  const safeScale = Math.max(0.6, Math.min(1.5, Number.isFinite(squash) ? squash : 1));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(safeRot);
  ctx.scale(safeScale, 1 / safeScale);

  ctx.fillStyle = '#22d3ee';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;

  ctx.beginPath();
  ctx.arc(-9, -3.5, 4, 0, Math.PI * 2);
  ctx.arc(-9, 3.5, 4, 0, Math.PI * 2);
  ctx.arc(9, -3.5, 4, 0, Math.PI * 2);
  ctx.arc(9, 3.5, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillRect(-9, -3.5, 18, 7);
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(4, 0);
  ctx.stroke();

  ctx.restore();
}
