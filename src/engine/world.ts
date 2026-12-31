import { safeDescribeValue } from './shaniCoins';
import { applyStatDelta } from './stats';
import { advanceTime } from './time';
import type {
  ContentRegistry,
  DialogRequest,
  DistrictDef,
  DistrictExit,
  DistrictId,
  EngineEvent,
  Facing,
  FastTravelPin,
  GameState,
  NpcDef,
  Rect,
  SoundCue,
  ZoneDef
} from './types';

export const BASE_MOVE_SPEED = 220; // px/sec — cosmetics NEVER modify movement speed
export const MAX_DT_SECONDS = 0.1;
export const PLAYER_HALF_W = 14;
export const PLAYER_HALF_H = 14;
export const DOOR_PRIORITY_MARGIN = 10; // prefer door if strictly closer by > 10px
export const DEFAULT_DOG_COOLDOWN_RESET_SEC = 45;
export const DOG_TOY_COOLDOWN_MINUTES = 30;
export const BEIGNET_PENALTY_ENERGY = 30;
export const NPC_ZONE_PADDING_PX = 16;

export function rectContainsPoint(rect: Rect, x: number, y: number, padding = 0): boolean {
  return (
    x >= rect.x + padding &&
    x <= rect.x + rect.w - padding &&
    y >= rect.y + padding &&
    y <= rect.y + rect.h - padding
  );
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function circleIntersectsRect(cx: number, cy: number, radius: number, rect: Rect): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

export function getPlayerBounds(x: number, y: number): Rect {
  return {
    x: x - PLAYER_HALF_W,
    y: y - PLAYER_HALF_H,
    w: PLAYER_HALF_W * 2,
    h: PLAYER_HALF_H * 2
  };
}

function getSolidRects(district: DistrictDef): Rect[] {
  const solids: Rect[] = district.obstacles.slice();
  for (const zone of district.zones) {
    if (zone.solid) {
      solids.push(zone.bounds);
    }
  }
  return solids;
}

function collidesAny(x: number, y: number, solids: readonly Rect[]): boolean {
  const player = getPlayerBounds(x, y);
  for (const rect of solids) {
    if (rectsOverlap(player, rect)) {
      return true;
    }
  }
  return false;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export interface InteractTarget {
  kind: 'npc' | 'zone' | null;
  npc: NpcDef | null;
  zone: ZoneDef | null;
  distance: number;
}

function getZoneInteractAnchor(zone: ZoneDef): { x: number; y: number } {
  if (zone.door) return zone.door;
  return {
    x: zone.bounds.x + zone.bounds.w / 2,
    y: zone.bounds.y + zone.bounds.h / 2
  };
}

/**
 * Resolves nearby NPC vs Zone interaction priority cleanly.
 * If both an NPC and a zone door are in range, prefers the door if strictly closer by > 10px.
 */
export function findInteractTarget(
  state: Pick<GameState, 'x' | 'y' | 'district'>,
  district: DistrictDef
): InteractTarget {
  let closestNpc: NpcDef | null = null;
  let closestNpcDist = Infinity;

  for (const npc of district.npcs) {
    const d = distance(state.x, state.y, npc.x, npc.y);
    if (d <= npc.interactRadius && d < closestNpcDist) {
      closestNpc = npc;
      closestNpcDist = d;
    }
  }

  let closestZone: ZoneDef | null = null;
  let closestZoneDist = Infinity;

  for (const zone of district.zones) {
    const anchor = getZoneInteractAnchor(zone);
    const d = distance(state.x, state.y, anchor.x, anchor.y);
    if (d <= zone.interactRadius && d < closestZoneDist) {
      closestZone = zone;
      closestZoneDist = d;
    }
  }

  if (closestNpc && closestZone) {
    if (closestZoneDist < closestNpcDist - DOOR_PRIORITY_MARGIN) {
      return { kind: 'zone', npc: closestNpc, zone: closestZone, distance: closestZoneDist };
    }
    return { kind: 'npc', npc: closestNpc, zone: closestZone, distance: closestNpcDist };
  }

  if (closestNpc) {
    return { kind: 'npc', npc: closestNpc, zone: null, distance: closestNpcDist };
  }
  if (closestZone) {
    return { kind: 'zone', npc: null, zone: closestZone, distance: closestZoneDist };
  }
  return { kind: null, npc: null, zone: null, distance: Infinity };
}

function resolveFacing(dx: number, dy: number, fallback: Facing): Facing {
  if (dx === 0 && dy === 0) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 'right' : 'left';
  }
  return dy > 0 ? 'down' : 'up';
}

export function movePlayer(
  state: GameState,
  dx: number,
  dy: number,
  dt: number,
  district: DistrictDef,
  speedScale = 1
): GameState {
  if (state.mode === 'game_over') {
    return state;
  }
  const clampedDt = Math.max(0, Math.min(MAX_DT_SECONDS, Number.isFinite(dt) ? dt : 0));
  const nextCooldown = Math.max(0, state.dogCooldownSec - clampedDt);

  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const mag = Math.hypot(safeDx, safeDy);

  if (mag === 0 || clampedDt === 0) {
    const target = findInteractTarget(state, district);
    return {
      ...state,
      dogCooldownSec: nextCooldown,
      nearbyNpcId: target.npc?.id ?? null,
      nearbyZoneId: target.zone?.id ?? null
    };
  }

  const nx = safeDx / mag;
  const ny = safeDy / mag;
  const clampedScale = Math.max(0.25, Math.min(2.0, Number.isFinite(speedScale) ? speedScale : 1));
  const stepDist = BASE_MOVE_SPEED * clampedScale * clampedDt;

  const solids = getSolidRects(district);
  const safeWidth = Number.isFinite(district.width) ? Math.max(0, district.width) : 0;
  const safeHeight = Number.isFinite(district.height) ? Math.max(0, district.height) : 0;
  const minX = safeWidth < PLAYER_HALF_W * 2 ? 0 : PLAYER_HALF_W;
  const maxX = safeWidth < PLAYER_HALF_W * 2 ? safeWidth : safeWidth - PLAYER_HALF_W;
  const minY = safeHeight < PLAYER_HALF_H * 2 ? 0 : PLAYER_HALF_H;
  const maxY = safeHeight < PLAYER_HALF_H * 2 ? safeHeight : safeHeight - PLAYER_HALF_H;

  // Axis-separated sliding collision
  let nextX = Math.max(minX, Math.min(maxX, state.x + nx * stepDist));
  if (collidesAny(nextX, state.y, solids)) {
    nextX = state.x;
  }

  let nextY = Math.max(minY, Math.min(maxY, state.y + ny * stepDist));
  if (collidesAny(nextX, nextY, solids)) {
    nextY = state.y;
  }

  const nextFacing = resolveFacing(nx, ny, state.facing);
  const movedState: GameState = {
    ...state,
    x: nextX,
    y: nextY,
    facing: nextFacing,
    dogCooldownSec: nextCooldown
  };

  const target = findInteractTarget(movedState, district);
  return {
    ...movedState,
    nearbyNpcId: target.npc?.id ?? null,
    nearbyZoneId: target.zone?.id ?? null
  };
}

export function checkDistrictExits(
  state: Pick<GameState, 'x' | 'y' | 'currentAct' | 'flags'>,
  district: DistrictDef
): DistrictExit | null {
  const player = getPlayerBounds(state.x, state.y);
  for (const exit of district.exits) {
    if (!rectsOverlap(player, exit.bounds)) continue;
    if (exit.requiredAct && state.currentAct < exit.requiredAct) continue;
    if (
      exit.requiredFlag &&
      (typeof exit.requiredFlag !== 'string' ||
        !Object.prototype.hasOwnProperty.call(state.flags, exit.requiredFlag) ||
        !state.flags[exit.requiredFlag])
    ) {
      continue;
    }
    return exit;
  }
  return null;
}

export function transferDistrict(
  state: GameState,
  districtId: DistrictId,
  x: number,
  y: number,
  content: Pick<ContentRegistry, 'districts'>
): { state: GameState; events: EngineEvent[]; soundCues: SoundCue[] } {
  if (state.mode === 'game_over') {
    return { state, events: [], soundCues: [] };
  }
  if (state.activeBattle?.status === 'ongoing') {
    return {
      state,
      events: [{ type: 'error', message: 'Cannot travel while in an active battle.' }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const targetDistrict =
    typeof districtId === 'string' && Object.prototype.hasOwnProperty.call(content.districts, districtId)
      ? content.districts[districtId]
      : undefined;
  if (!targetDistrict) {
    return {
      state,
      events: [{ type: 'error', message: `Unknown district: ${safeDescribeValue(districtId)}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const safeSpawnX = Number.isFinite(targetDistrict.spawnX) ? targetDistrict.spawnX : 0;
  const safeSpawnY = Number.isFinite(targetDistrict.spawnY) ? targetDistrict.spawnY : 0;
  const safeX = Number.isFinite(x) ? x : safeSpawnX;
  const safeY = Number.isFinite(y) ? y : safeSpawnY;
  const safeWidth = Number.isFinite(targetDistrict.width) ? Math.max(0, targetDistrict.width) : 0;
  const safeHeight = Number.isFinite(targetDistrict.height) ? Math.max(0, targetDistrict.height) : 0;
  const clampedX =
    safeWidth < PLAYER_HALF_W * 2
      ? Math.max(0, Math.min(safeWidth, safeX))
      : Math.max(PLAYER_HALF_W, Math.min(safeWidth - PLAYER_HALF_W, safeX));
  const clampedY =
    safeHeight < PLAYER_HALF_H * 2
      ? Math.max(0, Math.min(safeHeight, safeY))
      : Math.max(PLAYER_HALF_H, Math.min(safeHeight - PLAYER_HALF_H, safeY));

  const tempState: GameState = {
    ...state,
    district: districtId,
    x: clampedX,
    y: clampedY
  };
  const interact = findInteractTarget(tempState, targetDistrict);

  return {
    state: {
      ...tempState,
      nearbyNpcId: interact.npc?.id ?? null,
      nearbyZoneId: interact.zone?.id ?? null
    },
    events: [
      {
        type: 'district_changed',
        message: `Entered ${targetDistrict.name}.`,
        data: { district: districtId, x: clampedX, y: clampedY }
      }
    ],
    soundCues: [{ id: 'district_enter' }]
  };
}

export function fastTravel(
  state: GameState,
  pinId: string,
  content: Pick<ContentRegistry, 'districts' | 'fastTravelPins'>
): { state: GameState; events: EngineEvent[]; dialogRequests: DialogRequest[]; soundCues: SoundCue[]; traveled: boolean } {
  if (state.mode === 'game_over') {
    return {
      state,
      events: [],
      dialogRequests: [],
      soundCues: [],
      traveled: false
    };
  }
  if (state.activeBattle?.status === 'ongoing') {
    return {
      state,
      events: [{ type: 'error', message: 'Cannot fast travel while in an active battle.' }],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      traveled: false
    };
  }
  const pin: FastTravelPin | undefined = content.fastTravelPins.find((p) => p.id === pinId);
  if (!pin) {
    return {
      state,
      events: [{ type: 'error', message: `Unknown fast-travel pin: ${safeDescribeValue(pinId)}` }],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      traveled: false
    };
  }
  if (pin.unlockedByAct && state.currentAct < pin.unlockedByAct) {
    return {
      state,
      events: [{ type: 'error', message: `${pin.name} unlocks in Act ${pin.unlockedByAct}.` }],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      traveled: false
    };
  }
  if (
    pin.unlockedByFlag &&
    (typeof pin.unlockedByFlag !== 'string' ||
      !Object.prototype.hasOwnProperty.call(state.flags, pin.unlockedByFlag) ||
      !state.flags[pin.unlockedByFlag])
  ) {
    return {
      state,
      events: [{ type: 'error', message: `${pin.name} is not unlocked yet.` }],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      traveled: false
    };
  }

  const minutes = Math.max(0, pin.travelMinutes ?? 15);
  const timeRes = advanceTime(state, minutes, { silent: false });
  if (timeRes.gameOver || timeRes.state.mode === 'game_over') {
    return {
      state: timeRes.state,
      events: timeRes.events,
      dialogRequests: timeRes.dialogRequests,
      soundCues: [{ id: 'game_over' }],
      traveled: false
    };
  }
  const moved = transferDistrict(timeRes.state, pin.district, pin.x, pin.y, content);
  const visitedZones =
    pin.zoneId && !moved.state.visitedZones.includes(pin.zoneId)
      ? [...moved.state.visitedZones, pin.zoneId]
      : moved.state.visitedZones;

  return {
    state: {
      ...moved.state,
      visitedZones,
      statsHistory: {
        ...moved.state.statsHistory,
        totalFastTravels: moved.state.statsHistory.totalFastTravels + 1
      }
    },
    events: [
      ...timeRes.events,
      ...moved.events,
      {
        type: 'fast_travel',
        message: `Fast-traveled to ${pin.name}.`,
        data: { pinId, district: pin.district, minutes }
      }
    ],
    dialogRequests: timeRes.dialogRequests,
    soundCues: [...moved.soundCues, { id: 'fast_travel' }],
    traveled: true
  };
}

/**
 * Frame-rate-independent encounter probability: 1 - (1 - ratePerSec)^dt
 */
export function getDogEncounterProbability(ratePerSecond: number, dt: number): number {
  const safeRate = Math.max(0, Math.min(0.9999, Number.isFinite(ratePerSecond) ? ratePerSecond : 0));
  const safeDt = Math.max(0, Math.min(MAX_DT_SECONDS, Number.isFinite(dt) ? dt : 0));
  return 1 - Math.pow(1 - safeRate, safeDt);
}

export function canUseDogToy(state: Pick<GameState, 'inventory' | 'buffs'>): boolean {
  const count = state.inventory.items['dog_toy'] ?? 0;
  return (
    Number.isFinite(count) &&
    Math.floor(count) > 0 &&
    Number.isFinite(state.buffs.dogToyCooldownMinutes) &&
    state.buffs.dogToyCooldownMinutes <= 0
  );
}

export interface DogToyResult {
  state: GameState;
  events: EngineEvent[];
  dialogRequests: DialogRequest[];
  soundCues: SoundCue[];
  ok: boolean;
}

export function consumeDogToy(state: GameState, dogId?: string): DogToyResult {
  if (state.mode === 'game_over') {
    return { state, events: [], dialogRequests: [], soundCues: [], ok: false };
  }
  const count = state.inventory.items['dog_toy'] ?? 0;
  if (!Number.isFinite(count) || Math.floor(count) <= 0) {
    return {
      state,
      events: [{ type: 'error', message: 'No Dog Toy available! 3D print one in the Garage.' }],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }
  if (!Number.isFinite(state.buffs.dogToyCooldownMinutes) || state.buffs.dogToyCooldownMinutes > 0) {
    const msg = Number.isFinite(state.buffs.dogToyCooldownMinutes)
      ? `Dog Toy is on cooldown (${state.buffs.dogToyCooldownMinutes}m left).`
      : 'Dog Toy cooldown state is invalid.';
    return {
      state,
      events: [{ type: 'error', message: msg }],
      dialogRequests: [],
      soundCues: [{ id: 'ui_deny' }],
      ok: false
    };
  }

  const nextItems = { ...state.inventory.items };
  const nextCount = Math.floor(count) - 1;
  if (nextCount <= 0) {
    delete nextItems['dog_toy'];
  } else {
    nextItems['dog_toy'] = nextCount;
  }

  const statRes = applyStatDelta(
    {
      ...state,
      dogCooldownSec: DEFAULT_DOG_COOLDOWN_RESET_SEC,
      inventory: { ...state.inventory, items: nextItems },
      buffs: { ...state.buffs, dogToyCooldownMinutes: DOG_TOY_COOLDOWN_MINUTES },
      statsHistory: {
        ...state.statsHistory,
        totalDogToysUsed: state.statsHistory.totalDogToysUsed + 1
      }
    },
    { fun: 10 },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  const safeDogId = dogId ? safeDescribeValue(dogId) : '';
  const msg = safeDogId
    ? `Distracted ${safeDogId} with a squeaky Dog Toy! (+10 Fun)`
    : 'Threw a squeaky Dog Toy! Dog distracted 100% (+10 Fun).';

  return {
    state: statRes.state,
    events: [
      {
        type: 'dog_encounter',
        message: msg,
        data: safeDogId
          ? { dogId: safeDogId, outcome: 'distracted', remaining: nextItems['dog_toy'] ?? 0 }
          : { outcome: 'distracted', remaining: nextItems['dog_toy'] ?? 0 }
      }
    ],
    dialogRequests: [
      {
        id: `dog_toy_${state.day}_${state.clockMinutes}`,
        speaker: 'Squeaky Toy',
        text: 'SQUEAK! The dog went full zoomies chasing it! (+10 Fun)',
        mood: 'silly'
      }
    ],
    soundCues: [{ id: 'toy_squeak' }],
    ok: true
  };
}

export function resolveDogEncounter(
  state: GameState,
  dogId: string,
  outcome: 'escaped' | 'distracted' | 'caught'
): DogToyResult {
  if (state.mode === 'game_over') {
    return { state, events: [], dialogRequests: [], soundCues: [], ok: false };
  }

  if (outcome === 'distracted') {
    const toyRes = consumeDogToy(state, dogId);
    if (!toyRes.ok) {
      return toyRes;
    }
    return {
      ...toyRes,
      state: {
        ...toyRes.state,
        statsHistory: {
          ...toyRes.state.statsHistory,
          totalDogEncounters: toyRes.state.statsHistory.totalDogEncounters + 1
        }
      },
      ok: true
    };
  }

  const events: EngineEvent[] = [];
  const dialogRequests: DialogRequest[] = [];
  const soundCues: SoundCue[] = [];

  let nextState: GameState = {
    ...state,
    dogCooldownSec: DEFAULT_DOG_COOLDOWN_RESET_SEC,
    statsHistory: {
      ...state.statsHistory,
      totalDogEncounters: state.statsHistory.totalDogEncounters + 1
    }
  };

  const safeDogId = safeDescribeValue(dogId);
  if (outcome === 'caught') {
    const penaltyRes = applyStatDelta(
      nextState,
      { energy: -BEIGNET_PENALTY_ENERGY, fun: -5 },
      { source: `${safeDogId} ambush`, skipFunMultiplier: true, skipLatePenalty: true, allowBlackout: true }
    );
    nextState = penaltyRes.state;
    events.push(...penaltyRes.events);
    dialogRequests.push(...penaltyRes.dialogRequests);
    soundCues.push(...penaltyRes.soundCues, { id: 'dog_bark' });
    events.push({
      type: 'dog_encounter',
      message: `${safeDogId} caught you! Lost ${BEIGNET_PENALTY_ENERGY} Energy.`,
      data: { dogId, outcome, energyPenalty: BEIGNET_PENALTY_ENERGY }
    });
  } else {
    soundCues.push({ id: 'dog_escape' });
    events.push({
      type: 'dog_encounter',
      message: `Outran ${safeDogId}!`,
      data: { dogId, outcome }
    });
  }

  return { state: nextState, events, dialogRequests, soundCues, ok: true };
}

export interface SpatialInvariantIssue {
  code: 'NPC_OUTSIDE_ZONE' | 'NPC_OVERLAPS_OTHER_DOOR' | 'NPC_OVERLAPS_SOLID_ZONE' | 'ZONE_INVALID_BOUNDS';
  message: string;
  districtId: DistrictId;
  npcId?: string;
  zoneId?: string;
}

/**
 * Validates spatial correctness across all districts:
 * 1. Every NPC referencing a `zoneId` sits strictly inside its zone bounds with >= 16px padding.
 * 2. No NPC interactRadius overlaps a DIFFERENT zone's door anchor.
 * Catches legacy bugs like Dad standing outside GP Center or Mom overlapping the Treehouse wall!
 */
export function validateWorldSpatialInvariants(
  content: Pick<ContentRegistry, 'districts'>,
  padding = NPC_ZONE_PADDING_PX
): SpatialInvariantIssue[] {
  const issues: SpatialInvariantIssue[] = [];

  for (const district of Object.values(content.districts)) {
    const zonesById = new Map<string, ZoneDef>();
    for (const zone of district.zones) {
      zonesById.set(zone.id, zone);
      const b = zone.bounds;
      if (
        !Number.isFinite(b.x) ||
        !Number.isFinite(b.y) ||
        !Number.isFinite(b.w) ||
        !Number.isFinite(b.h) ||
        b.w <= 0 ||
        b.h <= 0
      ) {
        issues.push({
          code: 'ZONE_INVALID_BOUNDS',
          districtId: district.id,
          zoneId: zone.id,
          message: `Zone ${zone.id} has invalid bounds (${b.x}, ${b.y}, ${b.w}x${b.h})`
        });
      }
    }

    for (const npc of district.npcs) {
      if (npc.zoneId) {
        const homeZone = zonesById.get(npc.zoneId);
        if (!homeZone || !rectContainsPoint(homeZone.bounds, npc.x, npc.y, padding)) {
          issues.push({
            code: 'NPC_OUTSIDE_ZONE',
            districtId: district.id,
            npcId: npc.id,
            zoneId: npc.zoneId,
            message: `NPC ${npc.id} at (${npc.x}, ${npc.y}) is not strictly inside zone ${npc.zoneId} with ${padding}px padding`
          });
        }
      }

      for (const zone of district.zones) {
        if (zone.id === npc.zoneId) continue;
        if (zone.door) {
          const d = distance(npc.x, npc.y, zone.door.x, zone.door.y);
          if (d < npc.interactRadius) {
            issues.push({
              code: 'NPC_OVERLAPS_OTHER_DOOR',
              districtId: district.id,
              npcId: npc.id,
              zoneId: zone.id,
              message: `NPC ${npc.id} (radius ${npc.interactRadius}) overlaps door of zone ${zone.id} at distance ${d.toFixed(1)}px`
            });
          }
        }
        const b = zone.bounds;
        if (
          zone.solid &&
          Number.isFinite(b.x) &&
          Number.isFinite(b.y) &&
          Number.isFinite(b.w) &&
          Number.isFinite(b.h) &&
          b.w > 0 &&
          b.h > 0 &&
          circleIntersectsRect(npc.x, npc.y, npc.interactRadius, b)
        ) {
          issues.push({
            code: 'NPC_OVERLAPS_SOLID_ZONE',
            districtId: district.id,
            npcId: npc.id,
            zoneId: zone.id,
            message: `NPC ${npc.id} (radius ${npc.interactRadius}) overlaps solid zone ${zone.id}`
          });
        }
      }
    }
  }

  return issues;
}
