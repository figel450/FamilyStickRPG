import {
  assertCosmeticsOnlyCatalog,
  calculateCampaignBudget,
  CAMPAIGN_BUDGET_MAX,
  CAMPAIGN_BUDGET_MIN,
  COSMETIC_CATEGORIES
} from '../engine/shaniCoins';
import { SPOT_ID_REGEX } from '../engine/economy';
import { validateWorldSpatialInvariants, getPlayerBounds, rectsOverlap } from '../engine/world';
import type { ContentRegistry, DistrictId, QuestDef, SkillDef } from '../engine/types';
import { ACT_DEFINITIONS, ALL_QUESTS, DAILY_BOUNTIES, MAIN_QUESTS, SIDE_QUESTS } from './acts';
import { CAST_PROFILES, COMPANION_PRESETS, DOG_ENCOUNTER_IDS, NPC_ROSTER, PLAYABLE_CHARACTERS } from './characters';
import {
  ACHIEVEMENTS,
  BESTIARY_ENTRIES,
  COLLECTIBLES,
  ELLIOT_BIRTHDAY_TITLES,
  WRAPPED_TITLES
} from './collectibles';
import {
  ALLY_ASSIST_DEFS,
  ENEMIES,
  MOVES,
  STATUS_FLAVOR_LABELS,
  SUPREME_COURT_DEBATES
} from './combatData';
import { COSMETICS } from './cosmetics';
import { DIALOGUES } from './dialogues';
import {
  CANONICAL_MINIGAME_IDS,
  CANONICAL_SHOP_IDS,
  DISTRICT_EXITS,
  DISTRICTS,
  FAST_TRAVEL_PINS,
  WORLD_HEIGHT,
  WORLD_WIDTH
} from './districts';
import { AWESOME_SAUCE_SCALE, BURGER_SPOT_DETAILS, FOOD_SPOTS, ITEMS, PRINT_BLUEPRINTS } from './items';
import { SKILL_TREE_META, SKILLS } from './skills';

export {
  ACT_DEFINITIONS,
  ACHIEVEMENTS,
  ALL_QUESTS,
  ALLY_ASSIST_DEFS,
  AWESOME_SAUCE_SCALE,
  BESTIARY_ENTRIES,
  BURGER_SPOT_DETAILS,
  CANONICAL_MINIGAME_IDS,
  CANONICAL_SHOP_IDS,
  CAST_PROFILES,
  COLLECTIBLES,
  COMPANION_PRESETS,
  COSMETICS,
  DAILY_BOUNTIES,
  DIALOGUES,
  DISTRICT_EXITS,
  DISTRICTS,
  DOG_ENCOUNTER_IDS,
  ELLIOT_BIRTHDAY_TITLES,
  ENEMIES,
  FAST_TRAVEL_PINS,
  FOOD_SPOTS,
  ITEMS,
  MAIN_QUESTS,
  MOVES,
  NPC_ROSTER,
  PLAYABLE_CHARACTERS,
  PRINT_BLUEPRINTS,
  SIDE_QUESTS,
  SKILL_TREE_META,
  SKILLS,
  STATUS_FLAVOR_LABELS,
  SUPREME_COURT_DEBATES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WRAPPED_TITLES
};

export const GAME_CONTENT: ContentRegistry = {
  districts: DISTRICTS,
  fastTravelPins: FAST_TRAVEL_PINS,
  items: { ...ITEMS },
  blueprints: { ...PRINT_BLUEPRINTS },
  quests: { ...ALL_QUESTS },
  dailyBounties: DAILY_BOUNTIES,
  skills: { ...SKILLS },
  moves: { ...MOVES },
  enemies: { ...ENEMIES },
  achievements: ACHIEVEMENTS,
  collectibles: { ...COLLECTIBLES },
  cosmetics: COSMETICS,
  dialogues: { ...DIALOGUES },
  foodSpots: Object.fromEntries(
    Object.entries(FOOD_SPOTS).map(([k, v]) => [k, { id: v.id, name: v.name, category: v.category }])
  )
};

const POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty'
]);

const VALID_PLAYER_DEBUFFS = new Set(['burn', 'greased', 'salty', 'stunned']);
const VALID_STATUS_EFFECTS = new Set([
  'burn',
  'greased',
  'hyped',
  'smug',
  'shielded',
  'stunned',
  'salty',
  'sugar_rush'
]);
const VALID_ENEMY_MOVE_CATEGORIES = new Set(['physical', 'special', 'gadget']);
const VALID_STAT_ACHIEVEMENT_KEYS = new Set(['intel', 'strength', 'crafting', 'dollars', 'fun']);
const VALID_BOUNTY_ACTION_TYPES = new Set([
  'minigame',
  'food',
  'print',
  'study',
  'work',
  'dog_dodge',
  'church',
  'battle'
]);
const CANONICAL_MINIGAME_SET = new Set<string>(CANONICAL_MINIGAME_IDS);
const CANONICAL_SHOP_SET = new Set<string>(CANONICAL_SHOP_IDS);

function isRectInsideDistrict(
  rect: { x: number; y: number; w: number; h: number },
  width: number,
  height: number
): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.w) &&
    Number.isFinite(rect.h) &&
    rect.w > 0 &&
    rect.h > 0 &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.w <= width &&
    rect.y + rect.h <= height
  );
}

function detectQuestCycle(quests: Record<string, QuestDef>): string | null {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function dfs(id: string): boolean {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    const q = quests[id];
    if (q?.prerequisiteQuestId && Object.prototype.hasOwnProperty.call(quests, q.prerequisiteQuestId)) {
      if (dfs(q.prerequisiteQuestId)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  }

  for (const id of Object.keys(quests)) {
    if (dfs(id)) return id;
  }
  return null;
}

function detectSkillCycle(skills: Record<string, SkillDef>): string | null {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function dfs(id: string): boolean {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    const s = skills[id];
    if (s?.prerequisiteId && Object.prototype.hasOwnProperty.call(skills, s.prerequisiteId)) {
      if (dfs(s.prerequisiteId)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  }

  for (const id of Object.keys(skills)) {
    if (dfs(id)) return id;
  }
  return null;
}

export function validateContentRegistry(
  registry: ContentRegistry = GAME_CONTENT
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // 1. Spatial invariants
  for (const issue of validateWorldSpatialInvariants(registry)) {
    errors.push(`[SPATIAL:${issue.code}] ${issue.message}`);
  }

  // 2. District zone overlaps, exit bounds, NPC dialogIds, and fast-travel safety
  const allNpcIds = new Set<string>();
  const allZoneIds = new Set<string>();
  const districtIds = Object.keys(registry.districts) as DistrictId[];

  for (const dId of districtIds) {
    const dist = registry.districts[dId];
    for (let i = 0; i < dist.zones.length; i += 1) {
      const zA = dist.zones[i]!;
      if (allZoneIds.has(zA.id)) errors.push(`Duplicate zone id: ${zA.id}`);
      allZoneIds.add(zA.id);
      if (!isRectInsideDistrict(zA.bounds, dist.width, dist.height)) {
        errors.push(`Zone ${zA.id} bounds lie outside ${dId} (${dist.width}x${dist.height})`);
      }
      if (zA.minigameId && !CANONICAL_MINIGAME_SET.has(zA.minigameId)) {
        errors.push(`Zone ${zA.id} references non-canonical minigameId: ${zA.minigameId}`);
      }
      if (zA.shopId && !CANONICAL_SHOP_SET.has(zA.shopId)) {
        errors.push(`Zone ${zA.id} references non-canonical shopId: ${zA.shopId}`);
      }
      for (let j = i + 1; j < dist.zones.length; j += 1) {
        const zB = dist.zones[j]!;
        if (rectsOverlap(zA.bounds, zB.bounds)) {
          errors.push(`Overlapping zones in ${dId}: ${zA.id} and ${zB.id}`);
        }
      }
    }

    for (let i = 0; i < dist.obstacles.length; i += 1) {
      const obs = dist.obstacles[i]!;
      if (!isRectInsideDistrict(obs, dist.width, dist.height)) {
        errors.push(`Obstacle ${dId}[${i}] bounds lie outside ${dId} (${dist.width}x${dist.height})`);
      }
    }

    const solidRects = [
      ...dist.obstacles,
      ...dist.zones.filter((z) => z.solid).map((z) => z.bounds)
    ];

    if (
      !Number.isFinite(dist.spawnX) ||
      !Number.isFinite(dist.spawnY) ||
      dist.spawnX < 0 ||
      dist.spawnX > dist.width ||
      dist.spawnY < 0 ||
      dist.spawnY > dist.height
    ) {
      errors.push(`District ${dId} spawn (${dist.spawnX},${dist.spawnY}) out of bounds`);
    } else {
      const spawnBox = getPlayerBounds(dist.spawnX, dist.spawnY);
      for (const s of solidRects) {
        if (rectsOverlap(spawnBox, s)) {
          errors.push(`District ${dId} spawn (${dist.spawnX},${dist.spawnY}) overlaps solid rect`);
        }
      }
      for (const ex of dist.exits) {
        if (rectsOverlap(spawnBox, ex.bounds)) {
          errors.push(`District ${dId} spawn (${dist.spawnX},${dist.spawnY}) overlaps exit ${ex.id}`);
        }
      }
    }

    for (const exit of dist.exits) {
      if (!isRectInsideDistrict(exit.bounds, dist.width, dist.height)) {
        errors.push(`Exit ${exit.id} bounds lie outside ${dId} (${dist.width}x${dist.height})`);
      }
      if (!Object.prototype.hasOwnProperty.call(registry.districts, exit.toDistrict)) {
        errors.push(`Exit ${exit.id} targets unknown district: ${exit.toDistrict}`);
        continue;
      }
      const targetDist = registry.districts[exit.toDistrict];
      if (
        exit.spawnX < 0 ||
        exit.spawnX > targetDist.width ||
        exit.spawnY < 0 ||
        exit.spawnY > targetDist.height
      ) {
        errors.push(`Exit ${exit.id} spawn out of bounds in ${exit.toDistrict}`);
      }
      const arrivalBox = getPlayerBounds(exit.spawnX, exit.spawnY);
      const targetSolids = [
        ...targetDist.obstacles,
        ...targetDist.zones.filter((z) => z.solid).map((z) => z.bounds)
      ];
      for (const s of targetSolids) {
        if (rectsOverlap(arrivalBox, s)) {
          errors.push(`Exit ${exit.id} arrival (${exit.spawnX},${exit.spawnY}) overlaps solid in ${exit.toDistrict}`);
        }
      }
      for (const tExit of targetDist.exits) {
        if (rectsOverlap(arrivalBox, tExit.bounds)) {
          errors.push(`Exit ${exit.id} arrival overlaps exit ${tExit.id} in ${exit.toDistrict}`);
        }
      }
    }

    for (let i = 0; i < dist.npcs.length; i += 1) {
      const npc = dist.npcs[i]!;
      if (allNpcIds.has(npc.id)) errors.push(`Duplicate NPC id: ${npc.id}`);
      allNpcIds.add(npc.id);
      if (npc.dialogId && registry.dialogues && !Object.prototype.hasOwnProperty.call(registry.dialogues, npc.dialogId)) {
        errors.push(`NPC ${npc.id} references missing dialogId: ${npc.dialogId}`);
      }
      for (let j = i + 1; j < dist.npcs.length; j += 1) {
        const other = dist.npcs[j]!;
        const sep = Math.hypot(npc.x - other.x, npc.y - other.y);
        const minSep = npc.interactRadius + other.interactRadius;
        if (sep < minSep) {
          errors.push(
            `NPC interactRadius overlap in ${dId}: ${npc.id} and ${other.id} (${sep.toFixed(1)}px < ${minSep}px)`
          );
        }
      }
    }

    for (const pin of registry.fastTravelPins) {
      if (pin.district !== dId) continue;
      if (pin.x < 0 || pin.x > dist.width || pin.y < 0 || pin.y > dist.height) {
        errors.push(`FastTravelPin ${pin.id} out of bounds in ${dId}`);
      }
      const pinBox = getPlayerBounds(pin.x, pin.y);
      for (const s of solidRects) {
        if (rectsOverlap(pinBox, s)) {
          errors.push(`FastTravelPin ${pin.id} overlaps solid rect in ${dId}`);
        }
      }
      for (const ex of dist.exits) {
        if (rectsOverlap(pinBox, ex.bounds)) {
          errors.push(`FastTravelPin ${pin.id} overlaps exit ${ex.id} in ${dId}`);
        }
      }
    }
  }

  // 3. Pollution key check
  const recordSets: Array<[string, Record<string, unknown>]> = [
    ['items', registry.items],
    ['blueprints', registry.blueprints],
    ['quests', registry.quests],
    ['skills', registry.skills],
    ['moves', registry.moves],
    ['enemies', registry.enemies],
    ['collectibles', registry.collectibles]
  ];
  if (registry.dialogues) recordSets.push(['dialogues', registry.dialogues]);
  if (registry.foodSpots) recordSets.push(['foodSpots', registry.foodSpots]);

  for (const [label, rec] of recordSets) {
    for (const key of Object.keys(rec)) {
      if (POLLUTION_KEYS.has(key)) {
        errors.push(`Forbidden prototype key "${key}" in ${label}`);
      }
    }
  }

  // 3b. def.id === key invariants across items, blueprints, skills, moves, collectibles
  const idMatchSets: Array<[string, Record<string, { id: string }>]> = [
    ['items', registry.items],
    ['blueprints', registry.blueprints],
    ['skills', registry.skills],
    ['moves', registry.moves],
    ['collectibles', registry.collectibles]
  ];
  for (const [label, rec] of idMatchSets) {
    for (const [key, def] of Object.entries(rec)) {
      if (def.id !== key) {
        errors.push(`${label} key mismatch: ${key} !== ${def.id}`);
      }
    }
  }

  // 3c. Daily bounties invariants
  if (registry.dailyBounties.length === 0) {
    errors.push('dailyBounties must be non-empty');
  }
  const bountyIds = new Set<string>();
  for (const bounty of registry.dailyBounties) {
    if (!bounty.id || POLLUTION_KEYS.has(bounty.id)) {
      errors.push(`Invalid daily bounty id: ${bounty.id}`);
    } else if (bountyIds.has(bounty.id)) {
      errors.push(`Duplicate daily bounty id: ${bounty.id}`);
    }
    bountyIds.add(bounty.id);
    if (!VALID_BOUNTY_ACTION_TYPES.has(bounty.actionType)) {
      errors.push(`Daily bounty ${bounty.id} has invalid actionType: ${bounty.actionType}`);
    }
    if (!Number.isFinite(bounty.target) || !Number.isInteger(bounty.target) || bounty.target <= 0) {
      errors.push(`Daily bounty ${bounty.id} target must be a positive integer`);
    }
    if (
      !Number.isFinite(bounty.rewardDollars) ||
      !Number.isInteger(bounty.rewardDollars) ||
      bounty.rewardDollars <= 0
    ) {
      errors.push(`Daily bounty ${bounty.id} rewardDollars must be a positive integer`);
    }
    if (
      !Number.isFinite(bounty.rewardXp) ||
      !Number.isInteger(bounty.rewardXp) ||
      bounty.rewardXp <= 0
    ) {
      errors.push(`Daily bounty ${bounty.id} rewardXp must be a positive integer`);
    }
  }

  // 4. Moves & Enemies & Boss phase rules
  const enemyMoveIds = new Set<string>();
  for (const [enemyId, enemy] of Object.entries(registry.enemies)) {
    if (enemy.id !== enemyId) errors.push(`Enemy key mismatch: ${enemyId} !== ${enemy.id}`);
    for (const mId of enemy.moveIds) {
      if (!Object.prototype.hasOwnProperty.call(registry.moves, mId)) {
        errors.push(`Enemy ${enemyId} references missing move: ${mId}`);
      } else {
        enemyMoveIds.add(mId);
      }
    }
    if (enemy.phases) {
      let prevRatio = 1.01;
      const phaseIds = new Set<string>();
      for (const ph of enemy.phases) {
        if (!ph.id || phaseIds.has(ph.id)) {
          errors.push(`Boss ${enemyId} has duplicate or empty phase id: ${ph.id}`);
        }
        phaseIds.add(ph.id);
        if (ph.hpThresholdRatio <= 0 || ph.hpThresholdRatio > 1 || ph.hpThresholdRatio >= prevRatio) {
          errors.push(`Boss ${enemyId} phase ${ph.id} threshold ${ph.hpThresholdRatio} not strictly descending in (0,1]`);
        }
        prevRatio = ph.hpThresholdRatio;
        if (ph.pendingMinigameHook && !CANONICAL_MINIGAME_SET.has(ph.pendingMinigameHook)) {
          errors.push(`Boss ${enemyId} phase ${ph.id} references non-canonical pendingMinigameHook: ${ph.pendingMinigameHook}`);
        }
        if (ph.buffStatus && !VALID_STATUS_EFFECTS.has(ph.buffStatus)) {
          errors.push(`Boss ${enemyId} phase ${ph.id} has invalid buffStatus: ${ph.buffStatus}`);
        }
        for (const mId of ph.moveIds) {
          if (!Object.prototype.hasOwnProperty.call(registry.moves, mId)) {
            errors.push(`Boss ${enemyId} phase ${ph.id} references missing move: ${mId}`);
          } else {
            enemyMoveIds.add(mId);
          }
        }
      }
    }
  }

  for (const mId of enemyMoveIds) {
    const move = registry.moves[mId];
    if (!move) continue;
    if (move.power <= 0) {
      errors.push(`Enemy move ${mId} must have power > 0`);
    }
    if (!VALID_ENEMY_MOVE_CATEGORIES.has(move.category)) {
      errors.push(`Enemy move ${mId} category "${move.category}" must be physical/special/gadget`);
    }
    if (move.statusEffect && !VALID_PLAYER_DEBUFFS.has(move.statusEffect)) {
      errors.push(`Enemy move ${mId} applies forbidden non-debuff status: ${move.statusEffect}`);
    }
  }

  // 5. Blueprints <-> print_3d collectibles 1:1 & reward items
  const bpKeys = Object.keys(registry.blueprints).sort();
  const print3dKeys = Object.values(registry.collectibles)
    .filter((c) => c.kind === 'print_3d')
    .map((c) => c.id)
    .sort();
  if (JSON.stringify(bpKeys) !== JSON.stringify(print3dKeys)) {
    errors.push(`print_3d collectibles do not match PRINT_BLUEPRINTS keys 1:1`);
  }
  for (const bp of Object.values(registry.blueprints)) {
    if (!Object.prototype.hasOwnProperty.call(registry.items, bp.rewardItemId)) {
      errors.push(`Blueprint ${bp.id} rewardItemId missing from items: ${bp.rewardItemId}`);
    }
    if (bp.materialKey && !Object.prototype.hasOwnProperty.call(registry.items, bp.materialKey)) {
      errors.push(`Blueprint ${bp.id} materialKey missing from items: ${bp.materialKey}`);
    }
  }

  // 6. Food spots vs SPOT_ID_REGEX
  if (registry.foodSpots) {
    for (const [key, spot] of Object.entries(registry.foodSpots)) {
      if (key !== spot.id || !SPOT_ID_REGEX.test(key)) {
        errors.push(`Invalid foodSpot id: ${key}`);
      }
    }
  }

  // 7. Quests DAG & references
  const questCycle = detectQuestCycle(registry.quests);
  if (questCycle) errors.push(`Cycle detected in quest prerequisites at: ${questCycle}`);

  let autoAcceptCount = 0;
  const mainQuests = Object.values(registry.quests).filter((q) => q.kind === 'main');
  const mainQuestIds = new Set(mainQuests.map((q) => q.id));
  const usedMainPrereqs = new Set<string>();
  let mainRootCount = 0;

  for (const mq of mainQuests) {
    if (!mq.prerequisiteQuestId) {
      mainRootCount += 1;
    } else {
      if (!mainQuestIds.has(mq.prerequisiteQuestId)) {
        errors.push(`Main quest ${mq.id} prerequisiteQuestId "${mq.prerequisiteQuestId}" is not a main quest`);
      }
      if (usedMainPrereqs.has(mq.prerequisiteQuestId)) {
        errors.push(`Main quest prerequisite "${mq.prerequisiteQuestId}" is reused (breaks strict linear chain)`);
      }
      usedMainPrereqs.add(mq.prerequisiteQuestId);
    }
  }
  if (mainQuests.length > 0 && mainRootCount !== 1) {
    errors.push(`Main quests must form a strict linear chain with exactly 1 root, found ${mainRootCount}`);
  }

  for (const [qId, q] of Object.entries(registry.quests)) {
    if (q.id !== qId) errors.push(`Quest key mismatch: ${qId} !== ${q.id}`);
    if (q.autoAccept) autoAcceptCount += 1;
    if (q.giverNpcId && !allNpcIds.has(q.giverNpcId)) {
      errors.push(`Quest ${qId} references unknown giverNpcId: ${q.giverNpcId}`);
    }
    if (q.prerequisiteQuestId && !Object.prototype.hasOwnProperty.call(registry.quests, q.prerequisiteQuestId)) {
      errors.push(`Quest ${qId} references unknown prerequisiteQuestId: ${q.prerequisiteQuestId}`);
    }
    if (q.rewards.flag && POLLUTION_KEYS.has(q.rewards.flag)) {
      errors.push(`Quest ${qId} rewards.flag uses forbidden key: ${q.rewards.flag}`);
    }
    if (q.rewards.items) {
      for (const rItemId of Object.keys(q.rewards.items)) {
        if (POLLUTION_KEYS.has(rItemId) || !Object.prototype.hasOwnProperty.call(registry.items, rItemId)) {
          errors.push(`Quest ${qId} rewards.items references unknown/forbidden itemId: ${rItemId}`);
        }
      }
    }
    if (q.rewards.keyItems) {
      for (const keyItemId of q.rewards.keyItems) {
        if (POLLUTION_KEYS.has(keyItemId) || !Object.prototype.hasOwnProperty.call(registry.items, keyItemId)) {
          errors.push(`Quest ${qId} rewards.keyItems references unknown/forbidden itemId: ${keyItemId}`);
        }
      }
    }
    const objIds = new Set<string>();
    for (const obj of q.objectives) {
      if (!obj.id || objIds.has(obj.id)) {
        errors.push(`Quest ${qId} has duplicate or empty objective id: ${obj.id}`);
      }
      objIds.add(obj.id);
      if (!Number.isFinite(obj.target) || obj.target <= 0) {
        errors.push(`Quest ${qId}/${obj.id} objective target must be > 0`);
      }
      if (obj.flagKey && POLLUTION_KEYS.has(obj.flagKey)) {
        errors.push(`Quest ${qId}/${obj.id} uses forbidden flagKey: ${obj.flagKey}`);
      }
      if (
        obj.treehouseStage !== undefined &&
        (!Number.isInteger(obj.treehouseStage) || obj.treehouseStage < 1 || obj.treehouseStage > 10)
      ) {
        errors.push(`Quest ${qId}/${obj.id} treehouseStage ${obj.treehouseStage} must be integer in [1, 10]`);
      }
      if (obj.minigameId && !CANONICAL_MINIGAME_SET.has(obj.minigameId)) {
        errors.push(`Quest ${qId}/${obj.id} references non-canonical minigameId: ${obj.minigameId}`);
      }
      if (obj.bossId && !Object.prototype.hasOwnProperty.call(registry.enemies, obj.bossId)) {
        errors.push(`Quest ${qId}/${obj.id} references unknown bossId: ${obj.bossId}`);
      }
      if (obj.collectibleId && !Object.prototype.hasOwnProperty.call(registry.collectibles, obj.collectibleId)) {
        errors.push(`Quest ${qId}/${obj.id} references unknown collectibleId: ${obj.collectibleId}`);
      }
      if (obj.itemId) {
        const item = registry.items[obj.itemId];
        if (!item) {
          errors.push(`Quest ${qId}/${obj.id} references unknown itemId: ${obj.itemId}`);
        } else if (item.category === 'material' || item.category === 'key') {
          errors.push(`Quest ${qId}/${obj.id} uses material/key itemId "${obj.itemId}" instead of inventory.items`);
        }
      }
    }
  }
  if (autoAcceptCount !== 1) {
    errors.push(`Expected exactly 1 autoAccept quest, found ${autoAcceptCount}`);
  }

  // 8. Skills DAG
  const skillCycle = detectSkillCycle(registry.skills);
  if (skillCycle) errors.push(`Cycle detected in skill prerequisites at: ${skillCycle}`);
  for (const [sId, s] of Object.entries(registry.skills)) {
    if (s.prerequisiteId && !Object.prototype.hasOwnProperty.call(registry.skills, s.prerequisiteId)) {
      errors.push(`Skill ${sId} references unknown prerequisiteId: ${s.prerequisiteId}`);
    }
  }

  // 9. Dialogues integrity & BFS reachability from all NPC dialogId roots
  if (registry.dialogues) {
    for (const [key, node] of Object.entries(registry.dialogues)) {
      if (node.id !== key) errors.push(`Dialogue key mismatch: ${key} !== ${node.id}`);
      if (node.nextId && !Object.prototype.hasOwnProperty.call(registry.dialogues, node.nextId)) {
        errors.push(`Dialogue ${key} has dangling nextId: ${node.nextId}`);
      }
      if (node.choices) {
        for (const c of node.choices) {
          if (c.nextId && !Object.prototype.hasOwnProperty.call(registry.dialogues, c.nextId)) {
            errors.push(`Dialogue ${key} choice ${c.id} has dangling nextId: ${c.nextId}`);
          }
        }
      }
    }
    const visitedDialogIds = new Set<string>();
    const queue: string[] = [];
    for (const dId of districtIds) {
      for (const npc of registry.districts[dId].npcs) {
        if (
          npc.dialogId &&
          Object.prototype.hasOwnProperty.call(registry.dialogues, npc.dialogId) &&
          !visitedDialogIds.has(npc.dialogId)
        ) {
          visitedDialogIds.add(npc.dialogId);
          queue.push(npc.dialogId);
        }
      }
    }
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const cur = registry.dialogues[curId];
      if (!cur) continue;
      if (
        cur.nextId &&
        Object.prototype.hasOwnProperty.call(registry.dialogues, cur.nextId) &&
        !visitedDialogIds.has(cur.nextId)
      ) {
        visitedDialogIds.add(cur.nextId);
        queue.push(cur.nextId);
      }
      for (const c of cur.choices ?? []) {
        if (
          c.nextId &&
          Object.prototype.hasOwnProperty.call(registry.dialogues, c.nextId) &&
          !visitedDialogIds.has(c.nextId)
        ) {
          visitedDialogIds.add(c.nextId);
          queue.push(c.nextId);
        }
      }
    }
    for (const key of Object.keys(registry.dialogues)) {
      if (!visitedDialogIds.has(key)) {
        errors.push(`Unreachable dialogue node from NPC roots: ${key}`);
      }
    }
  }

  // 10. Cosmetics strictly cosmetics-only + all 10 categories
  try {
    assertCosmeticsOnlyCatalog(registry.cosmetics);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Invalid cosmetics catalog');
  }
  const presentCategories = new Set(registry.cosmetics.map((c) => c.category));
  for (const cat of COSMETIC_CATEGORIES) {
    if (!presentCategories.has(cat)) {
      errors.push(`Cosmetics catalog missing category: ${cat}`);
    }
  }

  // 11. Achievements IDs, thresholds & stat/flag keys
  const achIds = new Set<string>();
  for (const ach of registry.achievements) {
    if (achIds.has(ach.id)) errors.push(`Duplicate achievement id: ${ach.id}`);
    achIds.add(ach.id);
    if (!Number.isFinite(ach.threshold) || ach.threshold <= 0) {
      errors.push(`Achievement ${ach.id} threshold must be > 0`);
    }
    if (ach.conditionType === 'stat' && (!ach.conditionKey || !VALID_STAT_ACHIEVEMENT_KEYS.has(ach.conditionKey))) {
      errors.push(`Achievement ${ach.id} uses unsupported stat conditionKey: ${ach.conditionKey ?? 'undefined'}`);
    }
    if (ach.conditionType === 'flag' && (!ach.conditionKey || ach.conditionKey.trim() === '' || POLLUTION_KEYS.has(ach.conditionKey))) {
      errors.push(`Achievement ${ach.id} requires a non-empty safe conditionKey for conditionType "flag"`);
    }
  }

  // 12. Shani Coin budget bounds
  const mainCount = Object.values(registry.quests).filter((q) => q.kind === 'main').length;
  const sideCount = Object.values(registry.quests).filter((q) => q.kind === 'side').length;
  const postcardCount = Object.values(registry.collectibles).filter((c) => c.kind === 'postcard').length;
  const foodCount = registry.foodSpots ? Object.keys(registry.foodSpots).length : 0;
  const printCount = Object.keys(registry.blueprints).length;
  const bronzeCount = registry.achievements.filter((a) => a.tier === 'bronze').length;
  const silverCount = registry.achievements.filter((a) => a.tier === 'silver').length;
  const goldCount = registry.achievements.filter((a) => a.tier === 'gold').length;

  const budget = calculateCampaignBudget({
    mainQuests: mainCount,
    sideQuests: sideCount,
    postcards: postcardCount,
    foodRatings: foodCount,
    prints3d: printCount,
    minigames: CANONICAL_MINIGAME_IDS.length,
    bronzeAchievements: bronzeCount,
    silverAchievements: silverCount,
    goldAchievements: goldCount,
    includeDayOneBonus: true,
    dayOneBounties: 3
  });

  if (budget.campaignSubtotal < CAMPAIGN_BUDGET_MIN || budget.campaignSubtotal > CAMPAIGN_BUDGET_MAX) {
    errors.push(`Campaign SC budget subtotal ${budget.campaignSubtotal} outside [${CAMPAIGN_BUDGET_MIN}, ${CAMPAIGN_BUDGET_MAX}]`);
  }
  if (budget.total < CAMPAIGN_BUDGET_MIN || budget.total > CAMPAIGN_BUDGET_MAX) {
    errors.push(`Campaign SC budget total ${budget.total} outside [${CAMPAIGN_BUDGET_MIN}, ${CAMPAIGN_BUDGET_MAX}]`);
  }

  return { valid: errors.length === 0, errors };
}
