import type { CosmeticCategory, CosmeticItem, EquippedCosmetics, Facing } from '../engine/types';
import { drawIcon, type IconId } from './icons';

export const ASHER_HEAD_TILT_RAD = (-3.5 * Math.PI) / 180;
export const ELLIOT_HEAD_TILT_RAD = 0;

export type RigPose =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'hammer'
  | 'eat'
  | 'attack'
  | 'hurt'
  | 'defend'
  | 'celebrate'
  | 'dance';

export const ALL_RIG_POSES: readonly RigPose[] = [
  'idle',
  'walk',
  'run',
  'jump',
  'hammer',
  'eat',
  'attack',
  'hurt',
  'defend',
  'celebrate',
  'dance'
];

export interface CastPalette {
  readonly id: string;
  readonly scale: number;
  readonly primary: string;
  readonly accent: string;
  readonly hair?: string;
  readonly isTrex?: boolean;
  readonly headTiltRad?: number;
  readonly accessory:
    | 'backpack'
    | 'backward_cap'
    | 'mom_bob'
    | 'dad_glasses'
    | 'headband'
    | 'wristband'
    | 'spiky_tuft'
    | 'yellow_cap'
    | 'round_glasses'
    | 'jersey'
    | 'bow_left'
    | 'bow_right'
    | 'chef_apron'
    | 'depot_apron'
    | 'judge_visor'
    | 'neon_headphones'
    | 'slurpee_polo'
    | 'coach_whistle'
    | 'bailiff_robe'
    | 'fire_helmet'
    | 'ranger_hat'
    | 'guide_beanie'
    | 'logic_saurus'
    | 'logic_ator'
    | 'none';
}

export const CAST_PALETTES: Readonly<Record<string, CastPalette>> = {
  asher: {
    id: 'asher',
    scale: 0.94,
    primary: '#3b82f6',
    accent: '#1d4ed8',
    hair: '#78350f',
    headTiltRad: ASHER_HEAD_TILT_RAD,
    accessory: 'backpack'
  },
  elliot: {
    id: 'elliot',
    scale: 0.98,
    primary: '#ef4444',
    accent: '#991b1b',
    hair: '#451a03',
    headTiltRad: ELLIOT_HEAD_TILT_RAD,
    accessory: 'backward_cap'
  },
  mom_kim: { id: 'mom_kim', scale: 1.08, primary: '#a78bfa', accent: '#ede9fe', hair: '#92400e', accessory: 'mom_bob' },
  dad_kyle: { id: 'dad_kyle', scale: 1.12, primary: '#22c55e', accent: '#bbf7d0', hair: '#451a03', accessory: 'dad_glasses' },
  companion_rohan: { id: 'companion_rohan', scale: 0.92, primary: '#10b981', accent: '#a7f3d0', hair: '#1e293b', accessory: 'headband' },
  companion_taj: { id: 'companion_taj', scale: 0.92, primary: '#14b8a6', accent: '#99f6e4', hair: '#1e293b', accessory: 'wristband' },
  friend_david: { id: 'friend_david', scale: 0.93, primary: '#38bdf8', accent: '#e0f2fe', hair: '#713f12', accessory: 'spiky_tuft' },
  friend_will: { id: 'friend_will', scale: 0.93, primary: '#eab308', accent: '#fef9c3', hair: '#78350f', accessory: 'yellow_cap' },
  friend_joey: { id: 'friend_joey', scale: 0.94, primary: '#818cf8', accent: '#e0e7ff', hair: '#334155', accessory: 'round_glasses' },
  friend_brian: { id: 'friend_brian', scale: 0.95, primary: '#fb923c', accent: '#ffedd5', hair: '#451a03', accessory: 'jersey' },
  cameo_lois: { id: 'cameo_lois', scale: 0.72, primary: '#f472b6', accent: '#fce7f3', hair: '#b45309', accessory: 'bow_left' },
  cameo_faye: { id: 'cameo_faye', scale: 0.72, primary: '#fb7185', accent: '#ffe4e6', hair: '#b45309', accessory: 'bow_right' },
  fugu_chef: { id: 'fugu_chef', scale: 1.06, primary: '#ea580c', accent: '#ffffff', hair: '#0f172a', accessory: 'chef_apron' },
  home_depot_clerk: { id: 'home_depot_clerk', scale: 1.08, primary: '#f97316', accent: '#ffffff', hair: '#475569', accessory: 'depot_apron' },
  burger_judge: { id: 'burger_judge', scale: 1.06, primary: '#dc2626', accent: '#fde047', hair: '#334155', accessory: 'judge_visor' },
  arcade_wizard: { id: 'arcade_wizard', scale: 1.0, primary: '#a855f7', accent: '#22d3ee', hair: '#0f172a', accessory: 'neon_headphones' },
  slurpee_clerk_north: { id: 'slurpee_clerk_north', scale: 1.02, primary: '#10b981', accent: '#f97316', hair: '#713f12', accessory: 'slurpee_polo' },
  slurpee_clerk_park: { id: 'slurpee_clerk_park', scale: 1.02, primary: '#0ea5e9', accent: '#e0f2fe', hair: '#334155', accessory: 'slurpee_polo' },
  slurpee_clerk_south: { id: 'slurpee_clerk_south', scale: 1.02, primary: '#f43f5e', accent: '#ffe4e6', hair: '#451a03', accessory: 'slurpee_polo' },
  coach_chen: { id: 'coach_chen', scale: 1.1, primary: '#2563eb', accent: '#fef08a', hair: '#0f172a', accessory: 'coach_whistle' },
  court_bailiff: { id: 'court_bailiff', scale: 1.08, primary: '#facc15', accent: '#581c87', hair: '#475569', accessory: 'bailiff_robe' },
  fire_chief: { id: 'fire_chief', scale: 1.12, primary: '#dc2626', accent: '#facc15', hair: '#334155', accessory: 'fire_helmet' },
  ranger_dana: { id: 'ranger_dana', scale: 1.06, primary: '#65a30d', accent: '#fef3c7', hair: '#713f12', accessory: 'ranger_hat' },
  trail_guide_scout: { id: 'trail_guide_scout', scale: 1.04, primary: '#0891b2', accent: '#cffafe', hair: '#78350f', accessory: 'guide_beanie' },
  logic_saurus: { id: 'logic_saurus', scale: 1.28, primary: '#16a34a', accent: '#fef9c3', isTrex: true, accessory: 'logic_saurus' },
  boss_logic_ator: { id: 'boss_logic_ator', scale: 1.3, primary: '#581c87', accent: '#facc15', accessory: 'logic_ator' }
};

export interface RigJoints {
  pelvisX: number;
  pelvisY: number;
  neckX: number;
  neckY: number;
  headX: number;
  headY: number;
  headTiltRad: number;
  bobY: number;
  squashX: number;
  squashY: number;
  armLAngle: number;
  armLForeAngle: number;
  armRAngle: number;
  armRForeAngle: number;
  legLAngle: number;
  legLShinAngle: number;
  legRAngle: number;
  legRShinAngle: number;
  bodyLeanRad: number;
  blink: boolean;
}

export interface UiThemeVisualSpec {
  readonly id: string;
  readonly panelBg: string;
  readonly panelBorder: string;
  readonly accent: string;
  readonly text: string;
  readonly glow: string;
}

export const UI_THEME_SPECS: Readonly<Record<string, UiThemeVisualSpec>> = {
  theme_midnight_pine: {
    id: 'theme_midnight_pine',
    panelBg: '#0f1d3a',
    panelBorder: '#d4a373',
    accent: '#93c5fd',
    text: '#f8fafc',
    glow: 'rgba(147, 197, 253, 0.25)'
  },
  theme_slurpee_night: {
    id: 'theme_slurpee_night',
    panelBg: '#1e1b33',
    panelBorder: '#22d3ee',
    accent: '#fb7185',
    text: '#f8fafc',
    glow: 'rgba(34, 211, 238, 0.3)'
  },
  theme_fall_creek: {
    id: 'theme_fall_creek',
    panelBg: '#132a1e',
    panelBorder: '#38bdf8',
    accent: '#4ade80',
    text: '#f0fdf4',
    glow: 'rgba(56, 189, 248, 0.25)'
  },
  theme_gold_notebook: {
    id: 'theme_gold_notebook',
    panelBg: '#271e12',
    panelBorder: '#facc15',
    accent: '#fbbf24',
    text: '#fefce8',
    glow: 'rgba(250, 204, 21, 0.32)'
  }
};

export interface TrailVisualSpec {
  readonly token: string;
  readonly colors: readonly string[];
  readonly shape: 'circle' | 'square' | 'star' | 'ring' | 'spark' | 'leaf';
  readonly count: number;
  readonly size: number;
}

export interface EmoteVisualSpec {
  readonly token: string;
  readonly icon: IconId;
  readonly label: string;
  readonly bubbleColor: string;
  readonly borderColor: string;
}

export interface LedPaletteSpec {
  readonly token: string;
  readonly colors: readonly string[];
  readonly glowAlpha: number;
}

export interface BadgeVisualSpec {
  readonly token: string;
  readonly icon: IconId;
  readonly ringColor: string;
  readonly accent: string;
  readonly label: string;
}

export interface ResolvedCosmeticSpec {
  readonly category: CosmeticCategory;
  readonly key: string;
  readonly color: string;
  readonly accent: string;
  readonly icon: IconId;
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeCosmeticToken(
  idOrToken: string | null | undefined,
  catalog?: readonly CosmeticItem[]
): string | null {
  if (!idOrToken || typeof idOrToken !== 'string') return null;
  if (catalog) {
    const found = catalog.find((c) => c.id === idOrToken || c.previewToken === idOrToken);
    if (found) return found.previewToken;
  }
  return idOrToken.startsWith('cosmetic_') ? idOrToken.slice('cosmetic_'.length) : idOrToken;
}

function hashColor(token: string): string {
  const palette = ['#3b82f6', '#ef4444', '#a78bfa', '#22c55e', '#f59e0b', '#06b6d4', '#ec4899', '#facc15'];
  return palette[hashString(token) % palette.length] ?? '#38bdf8';
}

export function getUiThemeVisual(
  idOrToken: string | null | undefined,
  catalog?: readonly CosmeticItem[]
): UiThemeVisualSpec {
  const tok = normalizeCosmeticToken(idOrToken, catalog);
  if (tok && UI_THEME_SPECS[tok]) {
    return UI_THEME_SPECS[tok]!;
  }
  return {
    id: tok ?? 'default',
    panelBg: '#1e293b',
    panelBorder: '#64748b',
    accent: '#38bdf8',
    text: '#f8fafc',
    glow: 'rgba(56, 189, 248, 0.2)'
  };
}

export function getTrailVisual(
  idOrToken: string | null | undefined,
  catalog?: readonly CosmeticItem[]
): TrailVisualSpec | null {
  const tok = normalizeCosmeticToken(idOrToken, catalog);
  if (!tok) return null;
  switch (tok) {
    case 'trail_sawdust':
      return { token: tok, colors: ['#fbbf24', '#d97706', '#fde68a'], shape: 'leaf', count: 2, size: 4.5 };
    case 'trail_slurpee_fizz':
      return { token: tok, colors: ['#fb7185', '#22d3ee', '#e0f2fe'], shape: 'circle', count: 3, size: 4.0 };
    case 'trail_pixel_cubes':
      return { token: tok, colors: ['#3b82f6', '#38bdf8', '#e0f2fe'], shape: 'square', count: 2, size: 4.8 };
    case 'trail_confetti_crew':
      return { token: tok, colors: ['#3b82f6', '#ef4444', '#a78bfa', '#22c55e'], shape: 'star', count: 3, size: 4.8 };
    case 'trail_daylight_rings':
      return { token: tok, colors: ['#7dd3fc', '#facc15', '#ffffff'], shape: 'ring', count: 1, size: 7.5 };
    default:
      return { token: tok, colors: [hashColor(tok), '#f8fafc'], shape: 'spark', count: 2, size: 4.2 };
  }
}

export function getEmoteVisual(
  idOrToken: string | null | undefined,
  catalog?: readonly CosmeticItem[]
): EmoteVisualSpec | null {
  const tok = normalizeCosmeticToken(idOrToken, catalog);
  if (!tok) return null;
  switch (tok) {
    case 'emote_head_tilt':
      return { token: tok, icon: 'fun', label: '-3.5!', bubbleColor: '#dbeafe', borderColor: '#2563eb' };
    case 'emote_siren_dance':
      return { token: tok, icon: 'siren', label: 'WEE-OO', bubbleColor: '#fee2e2', borderColor: '#dc2626' };
    case 'emote_robot_boogie':
      return { token: tok, icon: 'chip', label: 'BOOP', bubbleColor: '#cffafe', borderColor: '#0891b2' };
    case 'emote_gavel_slam':
      return { token: tok, icon: 'gavel', label: 'ORDER!', bubbleColor: '#fef9c3', borderColor: '#ca8a04' };
    default:
      return { token: tok, icon: 'star', label: 'HI!', bubbleColor: '#f8fafc', borderColor: hashColor(tok) };
  }
}

export function getTreehouseLedPalette(
  ledTheme: string | null | undefined,
  catalog?: readonly CosmeticItem[]
): LedPaletteSpec {
  const tok = normalizeCosmeticToken(ledTheme, catalog) ?? 'default_warm';
  switch (tok) {
    case 'led_crew_rainbow':
      return { token: tok, colors: ['#3b82f6', '#ef4444', '#a78bfa', '#22c55e'], glowAlpha: 0.72 };
    case 'led_midnight_office':
      return { token: tok, colors: ['#1e3a8a', '#3b82f6', '#f59e0b', '#fbbf24'], glowAlpha: 0.68 };
    case 'led_sunset_naples':
    case 'sunset':
      return { token: tok, colors: ['#f97316', '#ec4899', '#a855f7', '#fbbf24'], glowAlpha: 0.72 };
    case 'led_arcade_neon':
    case 'neon_arcade':
      return { token: tok, colors: ['#22d3ee', '#e879f9', '#facc15', '#38bdf8'], glowAlpha: 0.78 };
    case 'led_aurora_falls':
    case 'ocean':
      return { token: tok, colors: ['#10b981', '#14b8a6', '#38bdf8', '#6ee7b7'], glowAlpha: 0.75 };
    case 'tech_gold':
      return { token: tok, colors: ['#b3a369', '#003057', '#facc15'], glowAlpha: 0.68 };
    case 'vandy_gold':
      return { token: tok, colors: ['#cfae70', '#facc15', '#334155'], glowAlpha: 0.65 };
    case 'everton_blue':
      return { token: tok, colors: ['#003399', '#38bdf8', '#f8fafc'], glowAlpha: 0.68 };
    default:
      return { token: tok, colors: ['#fde68a', '#fbbf24', '#f59e0b'], glowAlpha: 0.62 };
  }
}

export function getTitleBadgeVisual(
  idOrToken: string | null | undefined,
  catalog?: readonly CosmeticItem[]
): BadgeVisualSpec | null {
  const tok = normalizeCosmeticToken(idOrToken, catalog);
  if (!tok) return null;
  switch (tok) {
    case 'badge_awesome_sauce':
      return { token: tok, icon: 'star', ringColor: '#f59e0b', accent: '#fde047', label: 'AWESOME' };
    case 'badge_troubleshooter':
      return { token: tok, icon: 'chip', ringColor: '#38bdf8', accent: '#e0f2fe', label: 'PRO' };
    case 'badge_fossil_busted':
      return { token: tok, icon: 'gavel', ringColor: '#a855f7', accent: '#f3e8ff', label: 'REBEL' };
    case 'badge_treehouse_legend':
      return { token: tok, icon: 'crown', ringColor: '#facc15', accent: '#fef08a', label: 'LEGEND' };
    default:
      return { token: tok, icon: 'trophy', ringColor: hashColor(tok), accent: '#f8fafc', label: 'BADGE' };
  }
}

export function resolveCosmeticVisual(
  idOrToken: string | null | undefined,
  category: CosmeticCategory,
  catalog?: readonly CosmeticItem[]
): ResolvedCosmeticSpec {
  const key = normalizeCosmeticToken(idOrToken, catalog) ?? 'none';
  if (category === 'ui_theme') {
    const t = getUiThemeVisual(key, catalog);
    return { category, key, color: t.panelBorder, accent: t.accent, icon: 'sparkle' };
  }
  if (category === 'trail') {
    const t = getTrailVisual(key, catalog);
    return { category, key, color: t?.colors[0] ?? '#94a3b8', accent: t?.colors[1] ?? '#f8fafc', icon: 'sparkle' };
  }
  if (category === 'emote') {
    const e = getEmoteVisual(key, catalog);
    return { category, key, color: e?.borderColor ?? '#38bdf8', accent: e?.bubbleColor ?? '#f8fafc', icon: e?.icon ?? 'fun' };
  }
  if (category === 'treehouse_led') {
    const l = getTreehouseLedPalette(key, catalog);
    return { category, key, color: l.colors[0] ?? '#fbbf24', accent: l.colors[1] ?? '#fde68a', icon: 'energy' };
  }
  if (category === 'title_badge') {
    const b = getTitleBadgeVisual(key, catalog);
    return { category, key, color: b?.ringColor ?? '#facc15', accent: b?.accent ?? '#fef08a', icon: b?.icon ?? 'crown' };
  }
  if (category === 'hat') {
    const iconMap: Record<string, IconId> = {
      hat_backward_cap_red: 'cap_backward',
      hat_propeller_rainbow: 'star',
      hat_powdered_wig: 'gavel',
      hat_slurpee_dome: 'slurpee',
      hat_fire_helmet: 'siren',
      hat_dino_hood: 'paw',
      hat_space_neptune: 'sparkle',
      hat_treehouse_crown: 'crown'
    };
    return { category, key, color: hashColor(key), accent: '#f8fafc', icon: iconMap[key] ?? 'cap_backward' };
  }
  if (category === 'outfit') {
    return { category, key, color: hashColor(key), accent: '#e2e8f0', icon: 'shield' };
  }
  if (category === 'treehouse_poster') {
    return { category, key, color: hashColor(key), accent: '#fef3c7', icon: 'postcard' };
  }
  if (category === 'treehouse_decor') {
    return { category, key, color: hashColor(key), accent: '#facc15', icon: 'trophy' };
  }
  return { category, key, color: hashColor(key), accent: '#fde68a', icon: 'paw' };
}

export function getCastPalette(id: string, fallbackColor?: string, fallbackAccent?: string): CastPalette {
  const known = CAST_PALETTES[id];
  if (known) return known;
  return {
    id,
    scale: 1.0,
    primary: fallbackColor ?? '#64748b',
    accent: fallbackAccent ?? '#cbd5e1',
    hair: '#334155',
    accessory: 'none'
  };
}

export function computeRigJoints(
  characterId: string,
  pose: RigPose,
  timeSec: number,
  facing: Facing = 'down'
): RigJoints {
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const phaseOffset = (hashString(characterId) % 37) * 0.1;
  const blinkPhase = (((t + phaseOffset) % 3.8) + 3.8) % 3.8;
  const blink = blinkPhase < 0.13 && pose !== 'eat' && pose !== 'celebrate';
  const baseTilt =
    characterId === 'asher'
      ? ASHER_HEAD_TILT_RAD
      : characterId === 'elliot'
        ? ELLIOT_HEAD_TILT_RAD
        : (CAST_PALETTES[characterId]?.headTiltRad ?? 0);

  let bobY = Math.sin(t * 2.6 + phaseOffset) * 1.1;
  let squashY = 1 + Math.sin(t * 2.6 + phaseOffset) * 0.025;
  let bodyLeanRad = 0;
  let armLAngle = -0.25;
  let armLForeAngle = -0.15;
  let armRAngle = 0.25;
  let armRForeAngle = 0.15;
  let legLAngle = 0.08;
  let legLShinAngle = 0.04;
  let legRAngle = -0.08;
  let legRShinAngle = -0.04;
  let headTiltRad = baseTilt;

  if (pose === 'walk') {
    const s = Math.sin(t * 9.5);
    bobY = -Math.abs(Math.cos(t * 9.5)) * 2.2;
    legLAngle = s * 0.55;
    legLShinAngle = Math.max(0, -s * 0.45);
    legRAngle = -s * 0.55;
    legRShinAngle = Math.max(0, s * 0.45);
    armLAngle = -s * 0.48;
    armLForeAngle = 0.25;
    armRAngle = s * 0.48;
    armRForeAngle = 0.25;
    bodyLeanRad = 0.06;
    headTiltRad = baseTilt + Math.sin(t * 9.5) * 0.02;
  } else if (pose === 'run') {
    const s = Math.sin(t * 14);
    bobY = -Math.abs(Math.cos(t * 14)) * 3.8;
    squashY = 1.04 + Math.sin(t * 28) * 0.04;
    legLAngle = s * 0.85;
    legLShinAngle = Math.max(0.1, -s * 0.72);
    legRAngle = -s * 0.85;
    legRShinAngle = Math.max(0.1, s * 0.72);
    armLAngle = -s * 0.85;
    armLForeAngle = 0.9;
    armRAngle = s * 0.85;
    armRForeAngle = 0.9;
    bodyLeanRad = 0.17;
  } else if (pose === 'jump') {
    bobY = -14;
    squashY = 1.15;
    armLAngle = -2.45;
    armLForeAngle = -0.3;
    armRAngle = 2.45;
    armRForeAngle = 0.3;
    legLAngle = -0.45;
    legLShinAngle = 0.85;
    legRAngle = 0.35;
    legRShinAngle = 0.75;
  } else if (pose === 'hammer') {
    const swing = Math.sin(t * 11);
    const snap = swing > 0 ? swing : swing * 0.45;
    bobY = -Math.max(0, snap) * 1.6;
    armLAngle = 0.45;
    armLForeAngle = 0.5;
    armRAngle = 2.15 - snap * 1.15;
    armRForeAngle = 0.35 - Math.max(0, snap) * 0.2;
    bodyLeanRad = 0.12 + snap * 0.08;
  } else if (pose === 'eat') {
    const chew = Math.sin(t * 7.5);
    bobY = chew * 0.9;
    armRAngle = 1.3 + chew * 0.18;
    armRForeAngle = 1.35 - chew * 0.15;
    armLAngle = -0.25;
    armLForeAngle = -0.15;
  } else if (pose === 'attack') {
    bodyLeanRad = 0.24;
    bobY = -1.5;
    squashY = 0.96;
    legLAngle = -0.5;
    legRAngle = 0.55;
    armLAngle = -0.7;
    armLForeAngle = 0.25;
    armRAngle = 1.45 + Math.sin(t * 16) * 0.2;
    armRForeAngle = 0.15;
  } else if (pose === 'hurt') {
    bodyLeanRad = -0.24;
    squashY = 0.86;
    bobY = 2.0;
    armLAngle = -1.9;
    armLForeAngle = -0.35;
    armRAngle = 1.9;
    armRForeAngle = 0.35;
    legLAngle = -0.25;
    legRAngle = 0.3;
  } else if (pose === 'defend') {
    bobY = 3.2;
    squashY = 0.9;
    legLAngle = -0.4;
    legLShinAngle = 0.42;
    legRAngle = 0.4;
    legRShinAngle = 0.38;
    armLAngle = 0.65;
    armLForeAngle = 1.15;
    armRAngle = 0.45;
    armRForeAngle = 1.25;
  } else if (pose === 'celebrate') {
    const hop = Math.abs(Math.sin(t * 8.5));
    bobY = -hop * 9;
    squashY = 1 + hop * 0.1;
    armLAngle = -2.55 + Math.sin(t * 12) * 0.16;
    armLForeAngle = -0.2;
    armRAngle = 2.55 - Math.sin(t * 12) * 0.16;
    armRForeAngle = 0.2;
    legLAngle = -0.18;
    legRAngle = 0.18;
  } else if (pose === 'dance') {
    const groove = Math.sin(t * 6.5);
    bobY = -Math.abs(Math.cos(t * 6.5)) * 4.2;
    bodyLeanRad = groove * 0.14;
    armLAngle = groove > 0 ? -2.2 : -0.7;
    armLForeAngle = groove > 0 ? -0.45 : 0.65;
    armRAngle = groove > 0 ? 0.7 : 2.2;
    armRForeAngle = groove > 0 ? -0.65 : 0.45;
    legLAngle = groove * 0.3;
    legRAngle = -groove * 0.25;
  }

  const squashX = 1 / Math.sqrt(Math.max(0.65, squashY));
  const facingSign = facing === 'left' ? -1 : 1;
  const lean = bodyLeanRad * facingSign;
  const pelvisX = pose === 'dance' ? Math.sin(t * 6.5) * 2.5 * facingSign : 0;
  const pelvisY = -18 + bobY;
  const neckX = pelvisX + Math.sin(lean) * 17 * squashY;
  const neckY = pelvisY - Math.cos(lean) * 17 * squashY;

  return {
    pelvisX,
    pelvisY,
    neckX,
    neckY,
    headX: neckX,
    headY: neckY - 10,
    headTiltRad,
    bobY,
    squashX,
    squashY,
    armLAngle,
    armLForeAngle,
    armRAngle,
    armRForeAngle,
    legLAngle,
    legLShinAngle,
    legRAngle,
    legRShinAngle,
    bodyLeanRad: lean,
    blink
  };
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  strokeColor: string,
  width: number
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = width + 2.8;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.stroke();

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.stroke();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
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

function drawBackpack(ctx: CanvasRenderingContext2D, x: number, y: number, primary: string, accent: string, sideShift: number): void {
  ctx.save();
  ctx.translate(x + sideShift, y);
  ctx.fillStyle = primary;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -9, -2, 18, 18, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  drawRoundedRect(ctx, -6, 6, 12, 7.5, 2.5);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4.5, 8.2);
  ctx.lineTo(4.5, 8.2);
  ctx.stroke();
  ctx.restore();
}

function drawEquippedOutfit(
  ctx: CanvasRenderingContext2D,
  outfitToken: string | null,
  pelvisX: number,
  pelvisY: number,
  neckX: number,
  neckY: number,
  palette: CastPalette,
  timeSec: number
): void {
  const cx = (pelvisX + neckX) / 2;
  const cy = (pelvisY + neckY) / 2;

  if (!outfitToken) {
    // Signature base tunic
    ctx.fillStyle = palette.primary;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.9;
    drawRoundedRect(ctx, cx - 6.5, neckY + 1, 13, 15.5, 4);
    ctx.fill();
    ctx.stroke();
    return;
  }

  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.9;

  if (outfitToken === 'outfit_bsod_hoodie') {
    ctx.fillStyle = '#0078d7';
    drawRoundedRect(ctx, cx - 7.8, neckY, 15.6, 17, 4.5);
    ctx.fill();
    ctx.stroke();
    // Circular Elliot Runs on Tech crest
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy + 1, 4.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0078d7';
    ctx.beginPath();
    ctx.arc(cx, cy + 1, 2.1, 0, Math.PI * 2);
    ctx.fill();
    // Drawstrings
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 2.2, neckY + 2);
    ctx.lineTo(cx - 2.2, neckY + 7);
    ctx.moveTo(cx + 2.2, neckY + 2);
    ctx.lineTo(cx + 2.2, neckY + 7);
    ctx.stroke();
  } else if (outfitToken === 'outfit_pine_flannel') {
    ctx.fillStyle = '#f97316';
    drawRoundedRect(ctx, cx - 7.2, neckY + 0.5, 14.4, 16, 3.8);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#166534';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 6.5, cy);
    ctx.lineTo(cx + 6.5, cy);
    ctx.moveTo(cx - 6.5, cy + 4.5);
    ctx.lineTo(cx + 6.5, cy + 4.5);
    ctx.moveTo(cx - 2.5, neckY + 1);
    ctx.lineTo(cx - 2.5, pelvisY - 1);
    ctx.moveTo(cx + 2.5, neckY + 1);
    ctx.lineTo(cx + 2.5, pelvisY - 1);
    ctx.stroke();
  } else if (outfitToken === 'outfit_barber_cape') {
    const wave = Math.sin(timeSec * 4) * 2;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx - 7.5, neckY + 1);
    ctx.lineTo(cx + 7.5, neckY + 1);
    ctx.lineTo(cx + 12 + wave, pelvisY + 4);
    ctx.lineTo(cx - 12 + wave, pelvisY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    for (let i = -8; i <= 8; i += 6) {
      ctx.fillRect(cx + i - 1.4, neckY + 2, 2.8, 18);
    }
  } else if (outfitToken === 'outfit_judge_robe') {
    ctx.fillStyle = '#3b0764';
    ctx.beginPath();
    ctx.moveTo(cx - 7.5, neckY);
    ctx.lineTo(cx + 7.5, neckY);
    ctx.lineTo(cx + 11.5, pelvisY + 7);
    ctx.lineTo(cx - 11.5, pelvisY + 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(cx - 1.6, neckY + 1, 3.2, 21);
  } else if (outfitToken === 'outfit_ranger_vest') {
    ctx.fillStyle = '#166534';
    drawRoundedRect(ctx, cx - 7.4, neckY + 0.5, 14.8, 16, 3.8);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 4.5, cy + 1);
    ctx.quadraticCurveTo(cx - 1.5, cy - 1.5, cx + 1.5, cy + 1);
    ctx.quadraticCurveTo(cx + 3.5, cy + 3, cx + 5, cy + 0.5);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx - 3.6, neckY + 4.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (outfitToken === 'outfit_crew_jacket') {
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, cx - 7.8, neckY + 0.5, 15.6, 16.5, 4.2);
    ctx.fill();
    ctx.stroke();
    // 4-color crew stripe band
    const stripes = ['#3b82f6', '#ef4444', '#a78bfa', '#22c55e'];
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = stripes[i] ?? '#ffffff';
      ctx.fillRect(cx - 6.8 + i * 3.4, cy - 2, 3.4, 5.5);
    }
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx, neckY + 4, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = hashColor(outfitToken);
    drawRoundedRect(ctx, cx - 7, neckY + 0.5, 14, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(cx - 6.5, cy - 1, 13, 3);
  }
  ctx.restore();
}

function drawBackwardCap(ctx: CanvasRenderingContext2D, color: string, brimColor: string, dirSign: number): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.9;
  // Dome crown
  ctx.beginPath();
  ctx.arc(0, -1, 11.2, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Backward brim pointing opposite dirSign
  drawRoundedRect(ctx, dirSign >= 0 ? -17.5 : 3.5, -3.5, 14, 3.8, 1.8);
  ctx.fillStyle = brimColor;
  ctx.fill();
  ctx.stroke();
  // Top button
  ctx.fillStyle = '#fecaca';
  ctx.beginPath();
  ctx.arc(0, -12.3, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawEquippedHat(
  ctx: CanvasRenderingContext2D,
  hatToken: string,
  timeSec: number,
  facing: Facing
): void {
  const dirSign = facing === 'left' ? -1 : 1;
  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;

  if (hatToken === 'hat_backward_cap_red') {
    drawBackwardCap(ctx, '#ef4444', '#991b1b', dirSign);
  } else if (hatToken === 'hat_propeller_rainbow') {
    const panels = ['#ef4444', '#facc15', '#22c55e', '#3b82f6'];
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = panels[i] ?? '#ef4444';
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.arc(0, -1, 11, Math.PI + (i * Math.PI) / 4, Math.PI + ((i + 1) * Math.PI) / 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, -11.5);
    ctx.lineTo(0, -16.5);
    ctx.stroke();
    const spin = Math.max(2, Math.abs(Math.sin(timeSec * 14)) * 12);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(0, -17, spin, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hatToken === 'hat_powdered_wig') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, -6.5, 10.5, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const curls: ReadonlyArray<[number, number, number]> = [
      [-10.5, -2.5, 4.2],
      [-11.8, 3, 4.0],
      [-10.8, 8, 3.6],
      [10.5, -2.5, 4.2],
      [11.8, 3, 4.0],
      [10.8, 8, 3.6]
    ];
    for (const [cx, cy, r] of curls) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (hatToken === 'hat_slurpee_dome') {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.beginPath();
    ctx.arc(0, -3.5, 10.5, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Red/cyan swirl inside dome
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(-9.2, -5.8, 18.4, 2.5);
    // Angled straw
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(2, -10);
    ctx.lineTo(7, -21);
    ctx.stroke();
  } else if (hatToken === 'hat_fire_helmet') {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, -2, 11.4, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, -14.5, -4, 29, 4.2, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    drawRoundedRect(ctx, -3.8, -11.5, 7.6, 7.2, 1.5);
    ctx.fill();
    ctx.stroke();
  } else if (hatToken === 'hat_dino_hood') {
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.arc(0, -2, 11.8, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
    ctx.stroke();
    // T-Rex dorsal spikes
    ctx.fillStyle = '#facc15';
    for (let i = -6; i <= 6; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i - 2.4, -12.5);
      ctx.lineTo(i, -18);
      ctx.lineTo(i + 2.4, -12.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Cute tiny red necktie badge
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 10.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatToken === 'hat_space_neptune') {
    const orbit = timeSec * 2.4;
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, -11.5, 16, 4.2, -0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -11.5, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Orbiting moon bead
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(Math.cos(orbit) * 16, -11.5 + Math.sin(orbit) * 4.2, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatToken === 'hat_treehouse_crown') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-10, -8);
    ctx.lineTo(-10.5, -18);
    ctx.lineTo(-4.5, -12.5);
    ctx.lineTo(0, -21);
    ctx.lineTo(4.5, -12.5);
    ctx.lineTo(10.5, -18);
    ctx.lineTo(10, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, -11, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(-6, -11, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(6, -11, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawBackwardCap(ctx, hashColor(hatToken), '#0f172a', -dirSign);
  }
  ctx.restore();
}

function resolveRigScale(scaleOverride: number | undefined, fallback: number): number {
  return typeof scaleOverride === 'number' && Number.isFinite(scaleOverride) && scaleOverride > 0
    ? scaleOverride
    : fallback;
}

function drawTrexRig(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palette: CastPalette,
  pose: RigPose,
  timeSec: number,
  facing: Facing,
  hitFlash = false,
  scaleOverride?: number
): void {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeY = Number.isFinite(y) ? y : 0;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const dir = facing === 'left' ? -1 : 1;
  const scale = resolveRigScale(scaleOverride, palette.scale);
  const bounce =
    pose === 'walk' || pose === 'attack' ? Math.abs(Math.sin(safeTime * 8)) * 4 : Math.sin(safeTime * 2.5) * 1.5;
  const tailWag = Math.sin(safeTime * 5) * 5;

  ctx.save();
  ctx.translate(safeX, safeY);
  ctx.scale(dir * scale, scale);

  // Contact shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 22, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -bounce);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;

  // Tail
  ctx.fillStyle = hitFlash ? '#ffffff' : palette.primary;
  ctx.beginPath();
  ctx.moveTo(-8, -18);
  ctx.quadraticCurveTo(-24, -14 + tailWag, -36, -24 + tailWag);
  ctx.quadraticCurveTo(-22, -29 + tailWag, -8, -28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Legs
  ctx.fillStyle = hitFlash ? '#ffffff' : '#15803d';
  drawRoundedRect(ctx, -11, -12, 9, 13, 3);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, 2, -12, 9, 13, 3);
  ctx.fill();
  ctx.stroke();

  // Torso in pinstripe courtroom suit
  ctx.fillStyle = hitFlash ? '#ffffff' : '#1e293b';
  ctx.beginPath();
  ctx.ellipse(0, -24, 15, 16, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!hitFlash) {
    // Pinstripes
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    for (let i = -8; i <= 8; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, -37);
      ctx.lineTo(i, -11);
      ctx.stroke();
    }
  }

  // Red tie
  ctx.fillStyle = hitFlash ? '#ffffff' : '#ef4444';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(4, -34);
  ctx.lineTo(7, -23);
  ctx.lineTo(4.5, -18);
  ctx.lineTo(2, -23);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tiny T-Rex arms + mini gavel
  ctx.strokeStyle = hitFlash ? '#ffffff' : palette.primary;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(10, -28);
  ctx.lineTo(18, -25);
  ctx.stroke();
  ctx.fillStyle = hitFlash ? '#ffffff' : '#facc15';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 16, -34, 8, 5, 1.5);
  ctx.fill();
  ctx.stroke();

  // Big T-Rex head & snout
  ctx.fillStyle = hitFlash ? '#ffffff' : palette.primary;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -10, -56, 34, 21, 8);
  ctx.fill();
  ctx.stroke();
  // Toothy jaw
  ctx.fillStyle = hitFlash ? '#ffffff' : '#fef9c3';
  for (let tx = 8; tx <= 20; tx += 5) {
    ctx.beginPath();
    ctx.moveTo(tx, -39);
    ctx.lineTo(tx + 2, -35);
    ctx.lineTo(tx + 4, -39);
    ctx.closePath();
    ctx.fill();
  }
  // Eye
  ctx.fillStyle = hitFlash ? '#ffffff' : '#fef08a';
  ctx.beginPath();
  ctx.arc(8, -48, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = hitFlash ? '#ffffff' : '#0f172a';
  ctx.beginPath();
  ctx.arc(9, -48, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export interface DrawRigOptions {
  x: number;
  y: number;
  characterId: string;
  pose?: RigPose;
  facing?: Facing;
  timeSec?: number;
  equippedCosmetics?: EquippedCosmetics;
  cosmeticCatalog?: readonly CosmeticItem[];
  primaryColor?: string;
  accentColor?: string;
  hitFlash?: boolean;
  label?: string;
  scaleOverride?: number;
}

export function drawCharacterRig(ctx: CanvasRenderingContext2D, opts: DrawRigOptions): void {
  const palette = getCastPalette(opts.characterId, opts.primaryColor, opts.accentColor);
  const pose = opts.pose ?? 'idle';
  const facing = opts.facing ?? 'down';
  const timeSec = Number.isFinite(opts.timeSec) ? (opts.timeSec ?? 0) : 0;

  const safeX = Number.isFinite(opts.x) ? opts.x : 0;
  const safeY = Number.isFinite(opts.y) ? opts.y : 0;

  if (palette.isTrex) {
    drawTrexRig(ctx, safeX, safeY, palette, pose, timeSec, facing, Boolean(opts.hitFlash), opts.scaleOverride);
    if (opts.label) {
      const trexScale = resolveRigScale(opts.scaleOverride, palette.scale);
      drawNameTag(ctx, safeX, safeY - 72 * trexScale, opts.label, null);
    }
    return;
  }

  const scale = resolveRigScale(opts.scaleOverride, palette.scale);
  const joints = computeRigJoints(opts.characterId, pose, timeSec, facing);
  const dirSign = facing === 'left' ? -1 : 1;
  const equipped = opts.equippedCosmetics;
  const catalog = opts.cosmeticCatalog;

  const hatToken = normalizeCosmeticToken(equipped?.hat, catalog);
  const outfitToken = normalizeCosmeticToken(equipped?.outfit, catalog);
  const badgeVisual = getTitleBadgeVisual(equipped?.title_badge, catalog);

  ctx.save();
  ctx.translate(safeX, safeY);
  ctx.scale(scale, scale);

  // Subtle decorative ground ring for title_badge cosmetic
  if (badgeVisual) {
    const pulse = 1 + Math.sin(timeSec * 3.5) * 0.06;
    ctx.save();
    ctx.strokeStyle = badgeVisual.ringColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(0, 1, 18 * pulse, 6.8 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Ground contact shadow (shrinks when jumping)
  const shadowScale = Math.max(0.55, 1 + joints.bobY * 0.025);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 13 * shadowScale, 4.8 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(joints.squashX, joints.squashY);

  // Backpack drawn behind torso when Asher (facing down/left/right)
  if (palette.accessory === 'backpack' && facing !== 'up') {
    const backShift = facing === 'left' ? 7 : facing === 'right' ? -7 : 0;
    drawBackpack(ctx, joints.neckX, joints.neckY + 1, palette.primary, palette.accent, backShift);
  }

  // Rear cape / dinosaur tail if outfit calls for it
  if (outfitToken === 'outfit_barber_cape' && facing === 'up' && !opts.hitFlash) {
    drawEquippedOutfit(ctx, outfitToken, joints.pelvisX, joints.pelvisY, joints.neckX, joints.neckY, palette, timeSec);
  }

  const limbColor = opts.hitFlash ? '#ffffff' : palette.primary;
  const skinColor = opts.hitFlash ? '#ffffff' : '#fff7ed';

  // Compute legs (mirror hip anchors and horizontal swing by dirSign for symmetric left/right poses)
  const legLx1 = joints.pelvisX - 3.5 * dirSign;
  const legLy1 = joints.pelvisY;
  const kneeLx = legLx1 + Math.sin(joints.legLAngle) * 10 * dirSign;
  const kneeLy = legLy1 + Math.cos(joints.legLAngle) * 10;
  const footLx = kneeLx + Math.sin(joints.legLAngle + joints.legLShinAngle) * 9.5 * dirSign;
  const footLy = kneeLy + Math.cos(joints.legLAngle + joints.legLShinAngle) * 9.5;

  const legRx1 = joints.pelvisX + 3.5 * dirSign;
  const legRy1 = joints.pelvisY;
  const kneeRx = legRx1 + Math.sin(joints.legRAngle) * 10 * dirSign;
  const kneeRy = legRy1 + Math.cos(joints.legRAngle) * 10;
  const footRx = kneeRx + Math.sin(joints.legRAngle + joints.legRShinAngle) * 9.5 * dirSign;
  const footRy = kneeRy + Math.cos(joints.legRAngle + joints.legRShinAngle) * 9.5;

  drawLimb(ctx, legLx1, legLy1, kneeLx, kneeLy, footLx, footLy, limbColor, 3.4);
  drawLimb(ctx, legRx1, legRy1, kneeRx, kneeRy, footRx, footRy, limbColor, 3.4);

  // Shoes
  ctx.fillStyle = opts.hitFlash ? '#ffffff' : palette.accent;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(footLx + dirSign * 2, footLy, 4.2, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(footRx + dirSign * 2, footRy, 4.2, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Compute arms (mirror shoulder anchors by dirSign for symmetric left/right poses)
  const shLx = joints.neckX - 5 * dirSign;
  const shLy = joints.neckY + 3.5;
  const elbLx = shLx + Math.sin(joints.armLAngle) * 9 * dirSign;
  const elbLy = shLy + Math.cos(joints.armLAngle) * 9;
  const handLx = elbLx + Math.sin(joints.armLAngle + joints.armLForeAngle) * 8.5 * dirSign;
  const handLy = elbLy + Math.cos(joints.armLAngle + joints.armLForeAngle) * 8.5;

  const shRx = joints.neckX + 5 * dirSign;
  const shRy = joints.neckY + 3.5;
  const elbRx = shRx + Math.sin(joints.armRAngle) * 9 * dirSign;
  const elbRy = shRy + Math.cos(joints.armRAngle) * 9;
  const handRx = elbRx + Math.sin(joints.armRAngle + joints.armRForeAngle) * 8.5 * dirSign;
  const handRy = elbRy + Math.cos(joints.armRAngle + joints.armRForeAngle) * 8.5;

  // Far arm behind torso
  drawLimb(ctx, shLx, shLy, elbLx, elbLy, handLx, handLy, limbColor, 3.1);

  // Torso outfit
  if (!opts.hitFlash) {
    if (!(outfitToken === 'outfit_barber_cape' && facing === 'up')) {
      drawEquippedOutfit(ctx, outfitToken, joints.pelvisX, joints.pelvisY, joints.neckX, joints.neckY, palette, timeSec);
    }
    const tcx = (joints.pelvisX + joints.neckX) / 2;
    const tcy = (joints.pelvisY + joints.neckY) / 2;
    if (palette.accessory === 'jersey') {
      ctx.save();
      ctx.fillStyle = '#ffedd5';
      ctx.fillRect(tcx - 6.8, joints.neckY + 1.5, 13.6, 2.5);
      ctx.fillRect(tcx - 2, tcy - 2, 4, 8);
      ctx.fillStyle = palette.primary;
      ctx.fillRect(tcx - 0.8, tcy - 0.6, 1.6, 2);
      ctx.fillRect(tcx - 0.8, tcy + 2.6, 1.6, 2);
      ctx.restore();
    } else if (palette.accessory === 'chef_apron') {
      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tcx - 4, joints.neckY + 1.5);
      ctx.lineTo(tcx - 3.5, tcy - 1);
      ctx.moveTo(tcx + 4, joints.neckY + 1.5);
      ctx.lineTo(tcx + 3.5, tcy - 1);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(tcx - 6, tcy - 1, 12, 9.5);
      ctx.strokeRect(tcx - 6, tcy - 1, 12, 9.5);
      ctx.restore();
    } else if (palette.accessory === 'depot_apron') {
      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tcx - 4.2, joints.neckY + 1);
      ctx.lineTo(tcx - 4.2, joints.neckY + 5);
      ctx.moveTo(tcx + 4.2, joints.neckY + 1);
      ctx.lineTo(tcx + 4.2, joints.neckY + 5);
      ctx.stroke();
      ctx.fillStyle = '#f97316';
      drawRoundedRect(ctx, tcx - 6.6, joints.neckY + 4, 13.2, 13.5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c2410c';
      ctx.fillRect(tcx - 4.2, tcy + 2, 8.4, 4.8);
      ctx.strokeRect(tcx - 4.2, tcy + 2, 8.4, 4.8);
      ctx.restore();
    } else if (palette.accessory === 'slurpee_polo') {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(tcx - 4.5, joints.neckY + 1);
      ctx.lineTo(tcx, joints.neckY + 5.5);
      ctx.lineTo(tcx + 4.5, joints.neckY + 1);
      ctx.closePath();
      ctx.fill();
      const poloStripes = ['#ef4444', '#10b981', '#f97316'] as const;
      for (let i = 0; i < poloStripes.length; i += 1) {
        ctx.strokeStyle = poloStripes[i] ?? '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tcx - 6, tcy + 3.5 + i * 2.1);
        ctx.lineTo(tcx + 6, tcy - 1.5 + i * 2.1);
        ctx.stroke();
      }
      ctx.restore();
    } else if (palette.accessory === 'coach_whistle') {
      ctx.save();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tcx - 4, joints.neckY + 1.5);
      ctx.lineTo(tcx, tcy + 1);
      ctx.lineTo(tcx + 4, joints.neckY + 1.5);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(tcx, tcy + 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (palette.accessory === 'bailiff_robe') {
      ctx.save();
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tcx - 7, joints.neckY + 0.5);
      ctx.lineTo(tcx + 7, joints.neckY + 0.5);
      ctx.lineTo(tcx + 11, joints.pelvisY + 6);
      ctx.lineTo(tcx - 11, joints.pelvisY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(tcx - 1.6, joints.neckY + 1, 3.2, 20);
      ctx.restore();
    }
  } else {
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, joints.neckX - 6.5, joints.neckY + 1, 13, 15.5, 4);
    ctx.fill();
  }

  // Backpack drawn in front if facing up
  if (palette.accessory === 'backpack' && facing === 'up') {
    drawBackpack(ctx, joints.neckX, joints.neckY + 2, palette.primary, palette.accent, 0);
  }

  // Near arm
  drawLimb(ctx, shRx, shRy, elbRx, elbRy, handRx, handRy, limbColor, 3.1);

  if (!opts.hitFlash && palette.accessory === 'wristband') {
    ctx.save();
    ctx.fillStyle = '#99f6e4';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    const wxL = elbLx + (handLx - elbLx) * 0.72;
    const wyL = elbLy + (handLy - elbLy) * 0.72;
    const wxR = elbRx + (handRx - elbRx) * 0.72;
    const wyR = elbRy + (handRy - elbRy) * 0.72;
    ctx.beginPath();
    ctx.arc(wxL, wyL, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wxR, wyR, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Hammer / snack / shield pose props
  if (pose === 'hammer') {
    ctx.save();
    ctx.translate(handRx, handRy);
    ctx.rotate(dirSign * (-0.6 + Math.sin(timeSec * 11) * 0.8));
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, -5, -13.5, 10, 4.8, 1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (pose === 'eat') {
    ctx.fillStyle = opts.characterId === 'elliot' ? '#ef4444' : '#fde68a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(handRx, handRy - 2, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pose === 'defend') {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 2.2;
    const startA = dirSign >= 0 ? -1.1 : Math.PI - 1.1;
    const endA = dirSign >= 0 ? 1.1 : Math.PI + 1.1;
    ctx.beginPath();
    ctx.arc(joints.neckX + dirSign * 10, joints.neckY + 9, 13, startA, endA);
    ctx.stroke();
    ctx.fill();
  } else if (opts.characterId === 'elliot' && (pose === 'attack' || pose === 'celebrate')) {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(handRx + dirSign * 4, handRy - 3, 2.5 + Math.sin(timeSec * 18) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head pivot with exact Asher -3.5° tilt vs Elliot 0.0° level!
  ctx.save();
  ctx.translate(joints.neckX, joints.neckY);
  ctx.rotate(joints.headTiltRad);
  ctx.translate(0, -10);

  // Head circle with illustrated ink outline + crew rim
  ctx.fillStyle = skinColor;
  ctx.strokeStyle = opts.hitFlash ? '#ffffff' : palette.primary;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, 10.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 11.4, 0, Math.PI * 2);
  ctx.stroke();

  // Signature hair / face details when not facing strictly away
  if (facing !== 'up') {
    const faceX = facing === 'left' ? -2.2 : facing === 'right' ? 2.2 : 0;

    // Hair silhouette if no full-cover hat
    if (!hatToken && palette.accessory !== 'backward_cap' && palette.accessory !== 'fire_helmet' && palette.accessory !== 'ranger_hat' && palette.accessory !== 'guide_beanie' && palette.accessory !== 'yellow_cap') {
      ctx.fillStyle = palette.hair ?? '#451a03';
      if (palette.accessory === 'mom_bob') {
        ctx.beginPath();
        ctx.arc(0, -1.5, 11.4, Math.PI * 0.85, Math.PI * 2.15);
        ctx.fill();
        ctx.stroke();
      } else if (palette.accessory === 'spiky_tuft') {
        ctx.beginPath();
        ctx.moveTo(-7, -8.5);
        ctx.lineTo(-4, -15.5);
        ctx.lineTo(-1, -10);
        ctx.lineTo(2, -16);
        ctx.lineTo(5, -10);
        ctx.lineTo(8, -13.5);
        ctx.lineTo(7, -8.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (palette.accessory === 'bow_left' || palette.accessory === 'bow_right') {
        const bx = palette.accessory === 'bow_left' ? -8 : 8;
        ctx.fillStyle = palette.primary;
        ctx.beginPath();
        ctx.arc(bx - 2.6, -9.5, 3, 0, Math.PI * 2);
        ctx.arc(bx + 2.6, -9.5, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, -3.5, 9.6, Math.PI * 1.08, Math.PI * 1.92);
        ctx.fill();
      }
    }

    // Eyes
    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    if (pose === 'hurt') {
      for (const ex of [-3.6, 3.6]) {
        ctx.beginPath();
        ctx.moveTo(faceX + ex - 1.8, -2.5);
        ctx.lineTo(faceX + ex + 1.8, 1.1);
        ctx.moveTo(faceX + ex + 1.8, -2.5);
        ctx.lineTo(faceX + ex - 1.8, 1.1);
        ctx.stroke();
      }
    } else if (joints.blink || pose === 'eat' || pose === 'celebrate') {
      for (const ex of [-3.6, 3.6]) {
        ctx.beginPath();
        ctx.arc(faceX + ex, -0.5, 2.2, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    } else {
      const eyeR = opts.characterId === 'asher' ? 2.1 : 1.7;
      ctx.beginPath();
      ctx.arc(faceX - 3.6, -1.2, eyeR, 0, Math.PI * 2);
      ctx.arc(faceX + 3.6, -1.2, eyeR, 0, Math.PI * 2);
      ctx.fill();
      // White sparkle highlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(faceX - 3.1, -1.8, 0.7, 0, Math.PI * 2);
      ctx.arc(faceX + 4.1, -1.8, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glasses / tech visor accents
    if (palette.accessory === 'round_glasses' || palette.accessory === 'dad_glasses') {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(faceX - 6.6, -4.1, 5.2, 4.4);
      ctx.strokeRect(faceX + 1.4, -4.1, 5.2, 4.4);
      ctx.beginPath();
      ctx.moveTo(faceX - 1.4, -1.9);
      ctx.lineTo(faceX + 1.4, -1.9);
      ctx.stroke();
    } else if (opts.characterId === 'elliot' && !opts.hitFlash) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(faceX - 6.2, -3.4, 12.4, 3.2);
    }

    // Mouth
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    if (pose === 'jump' || pose === 'attack') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(faceX, 4.2, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pose === 'hurt') {
      ctx.beginPath();
      ctx.arc(faceX, 6.2, 2.8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(faceX, 2.8, 3.4, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }

    // Subtle rosy cheeks
    ctx.fillStyle = 'rgba(251, 113, 133, 0.35)';
    ctx.beginPath();
    ctx.arc(faceX - 6.2, 2.2, 1.5, 0, Math.PI * 2);
    ctx.arc(faceX + 6.2, 2.2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Headgear: equipped cosmetic hat takes priority over default cap
  if (hatToken) {
    drawEquippedHat(ctx, hatToken, timeSec, facing);
  } else if (palette.accessory === 'backward_cap') {
    drawBackwardCap(ctx, palette.primary, palette.accent, dirSign);
  } else if (palette.accessory === 'fire_helmet') {
    drawEquippedHat(ctx, 'hat_fire_helmet', timeSec, facing);
  } else if (palette.accessory === 'logic_ator') {
    drawEquippedHat(ctx, 'hat_powdered_wig', timeSec, facing);
  } else if (palette.accessory === 'yellow_cap') {
    drawBackwardCap(ctx, '#eab308', '#ca8a04', -dirSign);
  } else if (palette.accessory === 'ranger_hat') {
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    drawRoundedRect(ctx, -14, -9, 28, 3.4, 1.6);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, -8, -16, 16, 7.5, 2.8);
    ctx.fill();
    ctx.stroke();
  } else if (palette.accessory === 'guide_beanie') {
    ctx.fillStyle = '#0891b2';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -3.5, 10.6, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (palette.accessory === 'headband') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-10.2, -7.2, 20.4, 3);
  } else if (palette.accessory === 'neon_headphones') {
    ctx.fillStyle = '#22d3ee';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -1, 12.2, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.fillRect(-13.5, -4, 4, 8);
    ctx.fillRect(9.5, -4, 4, 8);
  } else if (palette.accessory === 'judge_visor' && facing !== 'up' && !opts.hitFlash) {
    ctx.save();
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, -11, -7, 22, 3.5, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-9.5, -4.6, 19, 1.4);
    ctx.restore();
  }

  ctx.restore(); // head
  ctx.restore(); // rig root

  if (opts.label) {
    drawNameTag(ctx, safeX, safeY - 62 * scale, opts.label, badgeVisual);
  }
}

export function drawNameTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  badge?: BadgeVisualSpec | null
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeLabel = label.slice(0, 22);
  ctx.save();
  ctx.font = 'bold 11px "Inter", "Segoe UI", system-ui, sans-serif';
  const metrics = ctx.measureText(safeLabel);
  const badgePad = badge ? 16 : 0;
  const w = Math.max(36, metrics.width + 14 + badgePad);
  const h = 18;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.strokeStyle = badge ? badge.ringColor : 'rgba(248, 250, 252, 0.55)';
  ctx.lineWidth = 1.4;
  drawRoundedRect(ctx, x - w / 2, y - h / 2, w, h, 9);
  ctx.fill();
  ctx.stroke();

  if (badge) {
    drawIcon(ctx, badge.icon, x - w / 2 + 10, y, 12, badge.accent);
  }
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(safeLabel, x + (badge ? 7 : 0), y + 0.5);
  ctx.restore();
}

export function drawEmoteBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  emoteToken: string,
  timeSec: number,
  catalog?: readonly CosmeticItem[]
): void {
  const spec = getEmoteVisual(emoteToken, catalog);
  if (!spec) return;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const sx = Number.isFinite(x) ? x : 0;
  const sy = Number.isFinite(y) ? y : 0;
  const bounce = Math.sin(safeTime * 7.2) * 3;
  ctx.save();
  ctx.translate(sx, sy + bounce);
  ctx.fillStyle = spec.bubbleColor;
  ctx.strokeStyle = spec.borderColor;
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -28, -22, 56, 26, 12);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-5, 4);
  ctx.lineTo(0, 11);
  ctx.lineTo(5, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawIcon(ctx, spec.icon, -14, -9, 14, spec.borderColor);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 9px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.label, 9, -8.5);
  ctx.restore();
}
