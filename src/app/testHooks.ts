import { normalizeSeed } from '../engine/index';
import type {
  ContentRegistry,
  DebugPostMessageRecord,
  DistrictId,
  GameState
} from '../engine/types';
import type { AppScreen } from '../ui/index';

export const APP_VERSION = '2.0.0';

export interface LaunchFlags {
  seed: number;
  debugEnabled: boolean;
}

export function parseLaunchFlags(search: string, defaultSeed = 424242): LaunchFlags {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const rawSeed = params.get('seed');
  let seed = normalizeSeed(defaultSeed);
  if (rawSeed !== null && rawSeed.trim() !== '') {
    const parsed = Number(rawSeed);
    if (Number.isFinite(parsed) && parsed >= 0) {
      seed = normalizeSeed(parsed);
    }
  }
  const debugEnabled = params.get('debug') === '1';
  return { seed, debugEnabled };
}

export type ResolvedDebugWarp =
  | {
      kind: 'zone';
      district: DistrictId;
      zoneId: string;
      xOverride?: number;
      yOverride?: number;
    }
  | {
      kind: 'demo';
      demo:
        | 'dog_chase_demo'
        | 'combat_demo'
        | 'combat_defeat_demo'
        | 'boss_evil_hamburger_p1'
        | 'boss_evil_hamburger_p2'
        | 'blackout_demo'
        | 'max_level_demo'
        | 'wrapped_finale';
    };

const ZONE_ALIASES: Readonly<Record<string, { district: DistrictId; zoneId: string; xOverride?: number; yOverride?: number }>> = {
  // Home direct & aliases
  'home/bedroom': { district: 'home', zoneId: 'bedroom' },
  'home/office': { district: 'home', zoneId: 'office' },
  'home/garage': { district: 'home', zoneId: 'garage' },
  'home/treehouse': { district: 'home', zoneId: 'treehouse' },
  'home/sope_creek': { district: 'home', zoneId: 'sope_creek' },
  'home/grace_marietta': { district: 'home', zoneId: 'grace_marietta' },
  'home/gp_center': { district: 'home', zoneId: 'gp_center', xOverride: 290, yOverride: 815 },
  'home/taj_house': { district: 'home', zoneId: 'rohan_taj_house' },
  'home/rohan_taj_house': { district: 'home', zoneId: 'rohan_taj_house' },
  'home/mom': { district: 'home', zoneId: 'home_porch', xOverride: 520, yOverride: 545 },
  'home/home_porch': { district: 'home', zoneId: 'home_porch' },
  'home/supreme_court': { district: 'sports', zoneId: 'supreme_court_pavilion' },
  'home/fire_rescue': { district: 'wilderness', zoneId: 'fire_tower' },
  // Downtown direct & aliases
  'downtown/fugu_express': { district: 'downtown', zoneId: 'fugu_express' },
  'downtown/home_depot': { district: 'downtown', zoneId: 'home_depot' },
  'downtown/burgerpallooza': { district: 'downtown', zoneId: 'burger_strip' },
  'downtown/burger_strip': { district: 'downtown', zoneId: 'burger_strip' },
  'downtown/slurpee_711': { district: 'downtown', zoneId: 'slurpee_chickamauga' },
  'downtown/slurpee_chickamauga': { district: 'downtown', zoneId: 'slurpee_chickamauga' },
  'downtown/arcade': { district: 'downtown', zoneId: 'retro_arcade' },
  'downtown/retro_arcade': { district: 'downtown', zoneId: 'retro_arcade' },
  // Sports direct
  'sports/braves_diamond': { district: 'sports', zoneId: 'braves_diamond' },
  'sports/sports_complex': { district: 'sports', zoneId: 'sports_complex' },
  'sports/supreme_court_pavilion': { district: 'sports', zoneId: 'supreme_court_pavilion' },
  'sports/dog_park': { district: 'sports', zoneId: 'dog_park' },
  'sports/puttshack': { district: 'sports', zoneId: 'puttshack' },
  'sports/chess_gazebo': { district: 'sports', zoneId: 'chess_gazebo' },
  // Wilderness direct
  'wilderness/campsite': { district: 'wilderness', zoneId: 'campsite' },
  'wilderness/fall_creek_falls': { district: 'wilderness', zoneId: 'fall_creek_falls' },
  'wilderness/scenic_overlook': { district: 'wilderness', zoneId: 'scenic_overlook' },
  'wilderness/fire_tower': { district: 'wilderness', zoneId: 'fire_tower' }
};

const DEMO_WARPS = new Set<ResolvedDebugWarp extends infer T ? (T extends { kind: 'demo'; demo: infer D } ? D : never) : never>([
  'dog_chase_demo',
  'combat_demo',
  'combat_defeat_demo',
  'boss_evil_hamburger_p1',
  'boss_evil_hamburger_p2',
  'blackout_demo',
  'max_level_demo',
  'wrapped_finale'
]);

export function resolveDebugWarp(
  districtInput: string,
  zoneAliasInput: string,
  content: ContentRegistry
): ResolvedDebugWarp | null {
  const district = String(districtInput || '').trim().toLowerCase();
  const zoneAlias = String(zoneAliasInput || '').trim().toLowerCase();
  if (!district || !zoneAlias) return null;

  if (DEMO_WARPS.has(zoneAlias as never)) {
    return {
      kind: 'demo',
      demo: zoneAlias as Extract<ResolvedDebugWarp, { kind: 'demo' }>['demo']
    };
  }

  const key = `${district}/${zoneAlias}`;
  const alias = ZONE_ALIASES[key];
  if (alias) {
    return { kind: 'zone', ...alias };
  }

  if (Object.prototype.hasOwnProperty.call(content.districts, district)) {
    const dId = district as DistrictId;
    const zone = content.districts[dId].zones.find((z) => z.id === zoneAlias);
    if (zone) {
      return { kind: 'zone', district: dId, zoneId: zone.id };
    }
  }
  return null;
}

export interface DebugBridgeInput {
  screen: AppScreen;
  platformMode: 'shenanigans' | 'local';
  state: GameState;
  scBalance: number;
  ownedIds: readonly string[];
  equippedIds: readonly string[];
  activeDialog: null | {
    id: string;
    speaker: string;
    title: string;
    body: string;
    optionCount: number;
    queueLength: number;
  };
  recentPostMessages: DebugPostMessageRecord[];
  minigameMeta?: Record<string, string | number | boolean>;
}

export function buildDebugSnapshot(input: DebugBridgeInput): Record<string, unknown> {
  const s = input.state;
  const projectedBattle = s.activeBattle
    ? {
        turn: s.activeBattle.turn,
        enemyId: s.activeBattle.enemyId,
        enemyName: s.activeBattle.enemyName,
        playerHp: Math.max(0, Math.round(s.activeBattle.player.hp)),
        playerMaxHp: Math.max(1, Math.round(s.activeBattle.player.maxHp)),
        enemyHp: Math.max(0, Math.round(s.activeBattle.enemy.hp)),
        enemyMaxHp: Math.max(1, Math.round(s.activeBattle.enemy.maxHp)),
        activeSibling: s.activeBattle.activeSibling,
        status: s.activeBattle.status,
        tagGauge: s.activeBattle.tagGauge,
        allyCharges: s.activeBattle.allyCharges,
        pendingMinigameHook: s.activeBattle.pendingMinigameHook ?? null,
        pendingCrewCutscene: Boolean(s.activeBattle.pendingCrewCutscene)
      }
    : null;

  const projectedMinigame = s.activeMinigame
    ? {
        id: s.activeMinigame.id,
        startedAtMinute: s.activeMinigame.startedAtMinute,
        meta: { ...(s.activeMinigame.meta ?? {}), ...(input.minigameMeta ?? {}) }
      }
    : null;

  return {
    version: APP_VERSION,
    screen: input.screen,
    platformMode: input.platformMode,
    activeDialog: input.activeDialog,
    shaniCoins: {
      balance: input.scBalance,
      ownedIds: Array.from(new Set([...s.ownedCosmetics, ...input.ownedIds])),
      equippedIds: [...input.equippedIds]
    },
    recentPostMessages: input.recentPostMessages,
    state: {
      version: s.version,
      seed: s.seed,
      character: s.character,
      activeSibling: s.activeSibling,
      day: s.day,
      daysLimit: s.daysLimit,
      clockMinutes: s.clockMinutes,
      energy: s.energy,
      maxEnergy: s.maxEnergy,
      fun: s.fun,
      intel: s.intel,
      strength: s.strength,
      crafting: s.crafting,
      dollars: s.dollars,
      xp: s.xp,
      level: s.level,
      skillPoints: s.skillPoints,
      unlockedSkills: [...s.unlockedSkills],
      district: s.district,
      x: s.x,
      y: s.y,
      facing: s.facing,
      companion: s.companion ? { ...s.companion } : null,
      buffs: { ...s.buffs },
      inventory: {
        nails: s.inventory.nails,
        screws: s.inventory.screws,
        lumber: s.inventory.lumber,
        materials: { ...s.inventory.materials },
        items: { ...s.inventory.items }
      },
      treehouse: { ...s.treehouse },
      quests: structuredClone ? structuredClone(s.quests) : JSON.parse(JSON.stringify(s.quests)),
      dailyBounties: s.dailyBounties.map((b) => ({ ...b })),
      collectibles: [...s.collectibles],
      foodRatings: s.foodRatings.map((r) => ({ ...r })),
      printsCompleted: [...s.printsCompleted],
      achievements: [...s.achievements],
      ownedCosmetics: [...s.ownedCosmetics],
      equippedCosmetics: { ...s.equippedCosmetics },
      ngPlusLevel: s.ngPlusLevel,
      mutators: [...s.mutators],
      activeBattle: projectedBattle,
      activeMinigame: projectedMinigame
    }
  };
}

export interface DebugBridgeHandlers {
  getSnapshot(): Record<string, unknown>;
  isAudioMuted(): boolean;
  warpToZone(district: string, zoneAlias: string): boolean;
  setFastForward(minutesOrStep: number | { minutes?: number }): boolean;
}

export function createDebugBridgeObject(
  debugEnabled: boolean,
  handlers: DebugBridgeHandlers
): Readonly<Record<string, unknown>> {
  const base: Record<string, unknown> = {
    version: APP_VERSION,
    getSnapshot: () => handlers.getSnapshot(),
    isAudioMuted: () => handlers.isAudioMuted()
  };
  if (debugEnabled) {
    base['warpToZone'] = (district: string, zoneAlias: string) => handlers.warpToZone(district, zoneAlias);
    base['setFastForward'] = (minutesOrStep: number | { minutes?: number }) =>
      handlers.setFastForward(minutesOrStep);
  }
  return Object.freeze(base);
}

export function installTestHooks(
  debugEnabled: boolean,
  handlers: DebugBridgeHandlers
): Readonly<Record<string, unknown>> {
  const bridge = createDebugBridgeObject(debugEnabled, handlers);
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, '__FAMILY_RPG_DEBUG__', {
      value: bridge,
      configurable: true,
      writable: false,
      enumerable: true
    });
  }
  return bridge;
}
