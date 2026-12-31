import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyBattleAction,
  assertCosmeticsOnlyCatalog,
  buyFuguMeal,
  buyHomeDepotCart,
  calculateCampaignBudget,
  canStartNewGamePlus,
  CHARACTER_PRESETS,
  COSMETIC_CATEGORIES,
  createInitialState,
  createRng,
  DEFAULT_BEDROOM_SPAWN,
  DEFAULT_SPAWN_X,
  DEFAULT_SPAWN_Y,
  eatFreezeDriedMeal,
  FALL_CREEK_TRIP_MINUTES,
  getPlayerBounds,
  hydrateStarterQuests,
  print3dBlueprint,
  rateBurgerSpot,
  rectsOverlap,
  reduce,
  startBattle,
  validateWorldSpatialInvariants
} from '../engine';
import type { DistrictId, GameState } from '../engine';
import {
  ACHIEVEMENTS,
  ACT_DEFINITIONS,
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
  GAME_CONTENT,
  ITEMS,
  MAIN_QUESTS,
  MOVES,
  NPC_ROSTER,
  PLAYABLE_CHARACTERS,
  PRINT_BLUEPRINTS,
  SIDE_QUESTS,
  SKILLS,
  STATUS_FLAVOR_LABELS,
  SUPREME_COURT_DEBATES,
  validateContentRegistry,
  WRAPPED_TITLES
} from '../content';

const CONTENT_DIR = path.resolve(process.cwd(), 'src/content');

const BANNED_COSMETIC_SUBSTRINGS = [
  'revive',
  'powerup',
  'power_up',
  'second_chance',
  'extra_life',
  'booster',
  'boost',
  'buff',
  'stat',
  'damage',
  'speed',
  'xp',
  'coin',
  'cheat',
  'skip',
  'energy',
  'heal',
  'perk',
  'bonus',
  'upgrade',
  'fast',
  'extra',
  'odds',
  'crit',
  'luck'
];

describe('GAME_CONTENT full structural & spatial validation', () => {
  it('passes validateContentRegistry with zero errors', () => {
    const res = validateContentRegistry(GAME_CONTENT);
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
  });

  it('passes validateWorldSpatialInvariants with Dad inside GP Center and Mom well clear of Treehouse', () => {
    const issues = validateWorldSpatialInvariants(GAME_CONTENT);
    expect(issues).toEqual([]);

    const home = DISTRICTS.home;
    const dad = home.npcs.find((n) => n.id === 'dad_kyle');
    const mom = home.npcs.find((n) => n.id === 'mom_kim');
    const gp = home.zones.find((z) => z.id === 'gp_center');
    const treehouse = home.zones.find((z) => z.id === 'treehouse');

    expect(dad).toBeDefined();
    expect(gp).toBeDefined();
    expect(dad!.x).toBeGreaterThanOrEqual(gp!.bounds.x + 50);
    expect(dad!.x).toBeLessThanOrEqual(gp!.bounds.x + gp!.bounds.w - 50);
    expect(dad!.y).toBeGreaterThanOrEqual(gp!.bounds.y + 50);
    expect(dad!.y).toBeLessThanOrEqual(gp!.bounds.y + gp!.bounds.h - 50);

    expect(mom).toBeDefined();
    expect(treehouse).toBeDefined();
    expect(treehouse!.solid).toBe(true);
    expect(treehouse!.bounds.x - mom!.x).toBeGreaterThanOrEqual(284);
    const treePin = FAST_TRAVEL_PINS.find((p) => p.id === 'pin_treehouse');
    expect(treePin).toBeDefined();
    expect(treePin!.y).toBeGreaterThan(treehouse!.bounds.y + treehouse!.bounds.h);
    expect(treehouse!.door!.y).toBe(treehouse!.bounds.y + treehouse!.bounds.h);

    // Verify home spawn and blackout spawn are both clear of solid zones & obstacles
    const homeSolids = [
      ...home.obstacles,
      ...home.zones.filter((z) => z.solid).map((z) => z.bounds)
    ];
    for (const pt of [
      { label: 'default_spawn', x: DEFAULT_SPAWN_X, y: DEFAULT_SPAWN_Y },
      { label: 'blackout_spawn', x: DEFAULT_BEDROOM_SPAWN.x, y: DEFAULT_BEDROOM_SPAWN.y }
    ]) {
      const box = getPlayerBounds(pt.x, pt.y);
      for (const s of homeSolids) {
        expect(rectsOverlap(box, s), `${pt.label} overlaps solid rect`).toBe(false);
      }
    }
  });

  it('has exact district, zone, NPC, exit, and fast-travel counts with bidirectional diameter <= 2', () => {
    const districtIds = Object.keys(DISTRICTS) as DistrictId[];
    expect(districtIds).toHaveLength(4);
    expect(Object.values(DISTRICTS).flatMap((d) => d.zones)).toHaveLength(29);
    expect(NPC_ROSTER).toHaveLength(25);
    expect(DISTRICT_EXITS).toHaveLength(10);
    expect(FAST_TRAVEL_PINS).toHaveLength(25);
    expect(CANONICAL_MINIGAME_IDS).toHaveLength(12);
    expect(CANONICAL_SHOP_IDS).toHaveLength(7);

    // All exits ungated Day 1 and bidirectional
    for (const exit of DISTRICT_EXITS) {
      expect(exit.requiredAct).toBeUndefined();
      expect(exit.requiredFlag).toBeUndefined();
      const reciprocal = DISTRICT_EXITS.find(
        (other) => other.fromDistrict === exit.toDistrict && other.toDistrict === exit.fromDistrict
      );
      expect(reciprocal, `Missing reciprocal exit for ${exit.id}`).toBeDefined();
    }

    // Check max BFS diameter <= 2
    for (const start of districtIds) {
      const dist = new Map<DistrictId, number>([[start, 0]]);
      const queue: DistrictId[] = [start];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        const d = dist.get(cur)!;
        for (const ex of DISTRICTS[cur].exits) {
          if (!dist.has(ex.toDistrict)) {
            dist.set(ex.toDistrict, d + 1);
            queue.push(ex.toDistrict);
          }
        }
      }
      expect(dist.size).toBe(4);
      for (const hops of dist.values()) {
        expect(hops).toBeLessThanOrEqual(2);
      }
    }

    // Fall Creek exact duration wording
    const fcf = DISTRICTS.wilderness.zones.find((z) => z.id === 'fall_creek_falls');
    expect(fcf?.description).toContain(`12 hours (${FALL_CREEK_TRIP_MINUTES} minutes)`);

    // Zero pairwise NPC interactRadius overlaps across all districts
    for (const dId of districtIds) {
      const npcs = DISTRICTS[dId].npcs;
      for (let i = 0; i < npcs.length; i += 1) {
        for (let j = i + 1; j < npcs.length; j += 1) {
          const a = npcs[i]!;
          const b = npcs[j]!;
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          expect(dist, `NPC radius overlap in ${dId}: ${a.id} vs ${b.id}`).toBeGreaterThanOrEqual(
            a.interactRadius + b.interactRadius
          );
        }
      }
    }
  });
});

describe('Characters, Companions & Dogs', () => {
  it('syncs Asher and Elliot with CHARACTER_PRESETS with equal core stat sum (20)', () => {
    for (const id of ['asher', 'elliot'] as const) {
      const p = PLAYABLE_CHARACTERS[id];
      const preset = CHARACTER_PRESETS[id];
      expect(p.intel + p.strength + p.crafting).toBe(20);
      expect(p.intel).toBe(preset.intel);
      expect(p.strength).toBe(preset.strength);
      expect(p.crafting).toBe(preset.crafting);
      expect(p.headTiltDeg).toBe(preset.headTiltDeg);
      expect(p.presetAccentColor).toBe(preset.accentColor);
      expect(p.maxEnergy).toBe(100);
      expect(p.startingDollars).toBe(50);
    }
    expect(Object.keys(CAST_PROFILES).length).toBeGreaterThanOrEqual(25);
    expect(COMPANION_PRESETS.rohan.remainingMinutes).toBe(300);
    expect(COMPANION_PRESETS.taj.statGainBonus).toBe(0.5);
    expect(COMPANION_PRESETS.taj.energyDiscount).toBe(0.1);
    expect(DOG_ENCOUNTER_IDS).toEqual(['beignet', 'dog_kylo_finn', 'kylo', 'finn']);
  });
});

describe('Items, 3D Print Blueprints, Food Spots & Economy Runtime', () => {
  it('contains exact item, blueprint, and food spot counts with matching lore details', () => {
    expect(Object.keys(ITEMS)).toHaveLength(43);
    expect(Object.keys(PRINT_BLUEPRINTS)).toHaveLength(10);
    const x1cCount = Object.values(PRINT_BLUEPRINTS).filter((b) => b.printer === 'X1C').length;
    const a1Count = Object.values(PRINT_BLUEPRINTS).filter((b) => b.printer === 'A1 mini').length;
    expect(x1cCount).toBe(6);
    expect(a1Count).toBe(4);
    expect(PRINT_BLUEPRINTS['dog_toy']?.rewardItemId).toBe('dog_toy');
    expect(Object.keys(FOOD_SPOTS)).toHaveLength(15);
    expect(Object.keys(AWESOME_SAUCE_SCALE)).toHaveLength(5);
    expect(Object.keys(BURGER_SPOT_DETAILS)).toHaveLength(10);
    expect(BURGER_SPOT_DETAILS['moxie_burger']?.note).toContain(
      'skip the zucchini even if kyle says it will be different this time'
    );
    expect(BURGER_SPOT_DETAILS['cookout']?.note).toContain('Doritos walkin taco');
    expect(BURGER_SPOT_DETAILS['freddys']?.note).toContain('fun skinny fries');
    expect(ITEMS['fd_mango_sticky_rice']?.prankMessage).toBe(
      "Not worth it, shouldn't be classified as a treat!"
    );
  });

  it('supports real engine economy actions cleanly (cart, Fugu, Burger rating, freeze-dried, 3D print)', () => {
    const rng = createRng(42);
    let state = createInitialState('elliot', 42);
    state = {
      ...state,
      dollars: 500,
      energy: 60,
      inventory: {
        ...state.inventory,
        materials: { filament: 40 },
        items: {
          item_salt_pepper: 1,
          fd_alfredo: 1,
          fd_tikka_masala: 1,
          fd_mango_sticky_rice: 1
        }
      }
    };

    // Home Depot cart with core materials; filament cart routing into inventory.materials is handled in src/engine/economy.ts
    const cartRes = buyHomeDepotCart(state, { nails: 2, screws: 2, lumber: 1 }, GAME_CONTENT);
    expect(cartRes.ok).toBe(true);
    state = cartRes.state;
    expect(state.inventory.nails).toBe(2);
    expect(state.inventory.screws).toBe(2);
    expect(state.inventory.lumber).toBe(1);

    // Fugu Bento Box for Elliot
    const fuguRes = buyFuguMeal(state, 'bento_box', rng, SKILLS);
    expect(fuguRes.ok).toBe(true);
    expect(fuguRes.state.buffs.hasBentoBonus).toBe(true);

    // BurgerPallooza rating
    const rateRes = rateBurgerSpot(
      fuguRes.state,
      {
        spotId: 'moxie_burger',
        spotName: 'Moxie Burger',
        category: 'burger',
        rating: 4,
        note: 'Skipped zucchini!',
        skippedZucchini: true
      },
      GAME_CONTENT
    );
    expect(rateRes.ok).toBe(true);
    expect(rateRes.coinEvents).toHaveLength(1);

    // Freeze-dried meals: Alfredo + Salt & Pepper, Tikka Masala (Elliot), Mango Sticky Rice prank
    const alfredoRes = eatFreezeDriedMeal(state, 'fd_alfredo', GAME_CONTENT);
    expect(alfredoRes.ok).toBe(true);
    expect(alfredoRes.state.buffs.saltPepperBonus).toBe(true);

    const tikkaRes = eatFreezeDriedMeal(alfredoRes.state, 'fd_tikka_masala', GAME_CONTENT);
    expect(tikkaRes.ok).toBe(true);
    expect(tikkaRes.dialogRequests[0]?.text).toContain('4.9/5');

    const mangoRes = eatFreezeDriedMeal(tikkaRes.state, 'fd_mango_sticky_rice', GAME_CONTENT);
    expect(mangoRes.ok).toBe(true);
    expect(mangoRes.dialogRequests[0]?.text).toBe("Not worth it, shouldn't be classified as a treat!");

    // 3D Print all 10 blueprints with seeded materials.filament & high calibration/pity
    const printStateBase: GameState = {
      ...mangoRes.state,
      energy: 1000,
      maxEnergy: 1000,
      inventory: {
        ...mangoRes.state.inventory,
        materials: { filament: 500 }
      },
      printProgress: Object.fromEntries(Object.keys(PRINT_BLUEPRINTS).map((k) => [k, 100]))
    };
    let afterPrints = printStateBase;
    for (const bpId of Object.keys(PRINT_BLUEPRINTS)) {
      const printRes = print3dBlueprint(afterPrints, bpId, 95, rng, GAME_CONTENT);
      expect(printRes.ok, `Blueprint ${bpId} failed to print`).toBe(true);
      afterPrints = printRes.state;
    }
    expect(afterPrints.inventory.items['dog_toy']).toBe(1);
    expect(afterPrints.printsCompleted).toHaveLength(10);
  });
});

describe('Acts, Quests, Daily Bounties & Skills', () => {
  it('defines 5 acts, 25 main quests, 20 side quests, and 12 bounties covering all 8 actionTypes', () => {
    expect(ACT_DEFINITIONS).toHaveLength(5);
    const totalTargetMin = ACT_DEFINITIONS.reduce((acc, a) => acc + a.targetMinutes, 0);
    expect(totalTargetMin).toBeGreaterThanOrEqual(300);

    expect(Object.keys(MAIN_QUESTS)).toHaveLength(25);
    expect(Object.keys(SIDE_QUESTS)).toHaveLength(20);
    expect(Object.keys(ALL_QUESTS)).toHaveLength(45);
    expect(DAILY_BOUNTIES).toHaveLength(12);

    const actionTypes = new Set(DAILY_BOUNTIES.map((b) => b.actionType));
    expect(actionTypes).toEqual(
      new Set(['minigame', 'food', 'print', 'study', 'work', 'dog_dodge', 'church', 'battle'])
    );

    // Strict linear prereq chain across all 25 MAIN_QUESTS
    const mainList = Object.values(MAIN_QUESTS);
    const mainRoots = mainList.filter((q) => !q.prerequisiteQuestId);
    expect(mainRoots).toHaveLength(1);
    expect(mainRoots[0]?.id).toBe('mq_01_backyard_blueprints');
    const seenPrereqs = new Set<string>();
    for (const mq of mainList) {
      if (mq.prerequisiteQuestId) {
        expect(MAIN_QUESTS[mq.prerequisiteQuestId]).toBeDefined();
        expect(seenPrereqs.has(mq.prerequisiteQuestId)).toBe(false);
        seenPrereqs.add(mq.prerequisiteQuestId);
      }
    }
    // Exactly 4 side quests per act
    for (const act of [1, 2, 3, 4, 5] as const) {
      expect(Object.values(SIDE_QUESTS).filter((q) => q.act === act)).toHaveLength(4);
    }

    // Act 2 & Act 5 summaries match Retro Arcade quest placement
    expect(ACT_DEFINITIONS[1]?.summary.toLowerCase()).not.toContain('retro doom');
    expect(ACT_DEFINITIONS[4]?.summary).toContain('Retro Arcade');
    expect(MAIN_QUESTS['mq_20_fire_tower_drill']?.giverNpcId).toBe('fire_chief');
    expect(MAIN_QUESTS['mq_24_retro_doom_secret']?.giverNpcId).toBe('arcade_wizard');

    // hydrateStarterQuests activates ONLY mq_01
    const hydrated = hydrateStarterQuests(createInitialState('asher', 7), GAME_CONTENT);
    expect(Object.keys(hydrated.quests)).toEqual(['mq_01_backyard_blueprints']);
  });

  it('defines 24 skills (8/tree, 30 SP total) strictly within engine caps', () => {
    const list = Object.values(SKILLS);
    expect(list).toHaveLength(24);
    for (const tree of ['maker', 'athletics', 'comedy'] as const) {
      const subset = list.filter((s) => s.tree === tree);
      expect(subset).toHaveLength(8);
      expect(subset.reduce((acc, s) => acc + s.cost, 0)).toBe(10);
    }
    expect(list.reduce((acc, s) => acc + s.cost, 0)).toBe(30);

    const energyDiscountSum = list.reduce((acc, s) => acc + (s.energyDiscount ?? 0), 0);
    expect(energyDiscountSum).toBeCloseTo(0.27, 5);
    expect(energyDiscountSum).toBeLessThanOrEqual(0.3);
    expect(list.reduce((acc, s) => acc + (s.printBonus ?? 0), 0)).toBe(12);
    expect(list.reduce((acc, s) => acc + (s.combatDamageBonus ?? 0), 0)).toBeCloseTo(0.52, 5);
    expect(list.reduce((acc, s) => acc + (s.combatDefenseBonus ?? 0), 0)).toBe(10);
    expect(list.reduce((acc, s) => acc + (s.dollarsBonus ?? 0), 0)).toBe(28);
    expect(SKILLS['com_mic_drop']?.name).toBe('Supreme Court Mic Drop');
  });
});

describe('Dialogue graph integrity & family quotes', () => {
  it('covers all 25 NPC root nodes with node.id === key and zero dangling nextIds', () => {
    for (const npc of NPC_ROSTER) {
      expect(npc.dialogId).toBeDefined();
      expect(DIALOGUES[npc.dialogId!], `Missing root dialogue ${npc.dialogId} for ${npc.id}`).toBeDefined();
    }
    for (const [key, node] of Object.entries(DIALOGUES)) {
      expect(node.id).toBe(key);
      if (node.nextId) expect(DIALOGUES[node.nextId]).toBeDefined();
      for (const c of node.choices ?? []) {
        if (c.nextId) expect(DIALOGUES[c.nextId]).toBeDefined();
      }
    }
    expect(DIALOGUES['dlg_fugu_chef']?.text).toBe(
      'Welcome! Try to avoid the cheddar cheese and onions today.'
    );
    expect(DIALOGUES['dlg_office_intro']?.text).toContain('L-shaped pine desk and midnight blue walls');
    expect(DIALOGUES['dlg_evil_hamburger_part1_fire']?.text).toContain('Mom called 911 (tap tap tap)');
    expect(DIALOGUES['dlg_evil_hamburger_part1_aftermath']?.text).toContain(
      'The end intell the evil hamberger part 2 the evil hamberger and the super power juice'
    );
    expect(DIALOGUES['dlg_evil_hamburger_part1_aftermath']?.requireFlag).toBe(
      'boss_defeated_evil_hamburger_part1'
    );
    expect(DIALOGUES['dlg_evil_hamburger_part2_victory']?.requireFlag).toBe(
      'boss_defeated_evil_hamburger_part2'
    );

    // ALL 56 dialogue nodes reachable via BFS from the 25 NPC root dialogIds
    expect(Object.keys(DIALOGUES)).toHaveLength(56);
    const visited = new Set<string>();
    const queue: string[] = [];
    for (const npc of NPC_ROSTER) {
      if (npc.dialogId && !visited.has(npc.dialogId)) {
        visited.add(npc.dialogId);
        queue.push(npc.dialogId);
      }
    }
    while (queue.length > 0) {
      const id = queue.shift()!;
      const node = DIALOGUES[id];
      if (!node) continue;
      if (node.nextId && !visited.has(node.nextId)) {
        visited.add(node.nextId);
        queue.push(node.nextId);
      }
      for (const c of node.choices ?? []) {
        if (c.nextId && !visited.has(c.nextId)) {
          visited.add(c.nextId);
          queue.push(c.nextId);
        }
      }
    }
    expect(visited.size).toBe(56);
    expect(DIALOGUES['dlg_mom_rest']?.nextId).toBeUndefined();
    expect(DIALOGUES['dlg_dad_fusion']?.nextId).toBeUndefined();
  });
});

describe('Combat content & live boss phase smoke tests', () => {
  it('has 8 status labels, 11 ally assists, 5 debates, 40 moves, and 12 enemies', () => {
    expect(Object.keys(STATUS_FLAVOR_LABELS)).toHaveLength(8);
    expect(ALLY_ASSIST_DEFS).toHaveLength(11);
    expect(SUPREME_COURT_DEBATES).toHaveLength(5);
    expect(Object.keys(MOVES)).toHaveLength(40);
    expect(Object.keys(ENEMIES)).toHaveLength(12);
    expect(Object.values(ENEMIES).filter((e) => e.isBoss)).toHaveLength(4);
    expect(ENEMIES['evil_hamburger_part1']?.phases?.[2]?.pendingMinigameHook).toBe('fire_rescue');
    expect(ENEMIES['evil_hamburger_part1']?.phases?.[2]?.triggerFireDamage).toBe(true);
    expect(ENEMIES['evil_hamburger_part2']?.phases?.[2]?.summonCrewCutscene).toBe(true);
    expect(MOVES['asher_walking_taco_toss']?.statusEffect).toBe('greased');
    expect(MOVES['asher_walking_taco_toss']?.description.toLowerCase()).toContain('grease');
    expect(MOVES['asher_dumpling_flurry']?.statusEffect).toBe('greased');
    expect(MOVES['asher_dumpling_flurry']?.description.toLowerCase()).toContain('grease');
    expect(MOVES['shared_slurpee_sip']?.cleanseSelf).toBe(true);
    expect(MOVES['shared_slurpee_sip']?.description).toContain('Burn, Salty, and Grease');
  });

  it('runs live battles vs rogue_fries, supreme_court_1, evil_hamburger_part1, evil_hamburger_part2, and defeat path', () => {
    const rng = createRng(101);
    const strongBase = {
      ...createInitialState('asher', 101),
      strength: 120,
      intel: 120,
      crafting: 120,
      level: 20,
      energy: 150,
      maxEnergy: 150
    };

    // 1. Rogue Fries quick victory
    let s1 = startBattle(strongBase, 'rogue_fries', GAME_CONTENT, rng).state;
    const r1 = applyBattleAction(s1, { kind: 'move', moveId: 'asher_comeback_rally', timing: 'perfect' }, GAME_CONTENT, rng);
    expect(r1.state.activeBattle?.status).toBe('victory');
    expect(r1.state.activeBattle?.outcome?.revivePurchaseAllowed).toBe(false);

    // 2. Supreme Court 1 boss phase clamping & victory
    let s2 = startBattle(strongBase, 'supreme_court_1', GAME_CONTENT, rng).state;
    for (let i = 0; i < 6 && s2.activeBattle?.status === 'ongoing'; i += 1) {
      s2 = applyBattleAction(
        s2,
        { kind: 'move', moveId: 'asher_minecraft_pickaxe', timing: 'perfect' },
        GAME_CONTENT,
        rng
      ).state;
    }
    expect(s2.activeBattle?.status).toBe('victory');
    expect(s2.flags['boss_defeated_supreme_court_1']).toBe(true);

    // 3. Evil Hamburger Part 1: verify burst clamping triggers fire_rescue + fireDamageActive
    let s3 = startBattle(strongBase, 'evil_hamburger_part1', GAME_CONTENT, rng).state;
    for (let i = 0; i < 8 && s3.activeBattle?.status === 'ongoing'; i += 1) {
      s3 = applyBattleAction(
        s3,
        { kind: 'move', moveId: 'asher_comeback_rally', timing: 'perfect' },
        GAME_CONTENT,
        rng
      ).state;
    }
    expect(s3.activeBattle?.triggeredPhaseIds).toEqual([
      'eh1_phase_couch',
      'eh1_phase_tv',
      'eh1_phase_fire'
    ]);
    expect(s3.activeBattle?.pendingMinigameHook).toBe('fire_rescue');
    expect(s3.treehouse.fireDamageActive).toBe(true);
    expect(s3.activeBattle?.status).toBe('victory');
    expect(s3.flags['boss_defeated_evil_hamburger_part1']).toBe(true);

    // 4. Evil Hamburger Part 2: 3 phases, crew cutscene hook, clears fire, unlocks NG+
    let s4 = startBattle(s3, 'evil_hamburger_part2', GAME_CONTENT, rng, { allowReplaceOngoing: true }).state;
    s4 = { ...s4, mode: 'battle' };
    for (let i = 0; i < 10 && s4.activeBattle?.status === 'ongoing'; i += 1) {
      s4 = applyBattleAction(
        s4,
        { kind: 'move', moveId: 'asher_comeback_rally', timing: 'perfect' },
        GAME_CONTENT,
        rng
      ).state;
    }
    expect(s4.activeBattle?.triggeredPhaseIds).toEqual([
      'eh2_phase_juice',
      'eh2_phase_blaze',
      'eh2_phase_crew'
    ]);
    expect(s4.activeBattle?.status).toBe('victory');
    expect(s4.treehouse.fireDamageActive).toBe(false);
    expect(s4.flags['boss_defeated_evil_hamburger_part2']).toBe(true);
    expect(canStartNewGamePlus(s4)).toBe(true);

    // 5. Defeat path: free retry, ZERO revive purchase
    const weakState = { ...createInitialState('elliot', 7), strength: 1, intel: 1, crafting: 1, energy: 100 };
    let sd = startBattle(weakState, 'evil_hamburger_part2', GAME_CONTENT, rng).state;
    for (let i = 0; i < 20 && sd.activeBattle?.status === 'ongoing'; i += 1) {
      sd = applyBattleAction(sd, { kind: 'defend' }, GAME_CONTENT, rng).state;
    }
    expect(sd.activeBattle?.status).toBe('defeat');
    expect(sd.activeBattle?.outcome?.canRetry).toBe(true);
    expect(sd.activeBattle?.outcome?.revivePurchaseAllowed).toBe(false);
  });
});

describe('Collectibles, Achievements, Shani Coin Budget & Equal Earn Rate', () => {
  it('verifies 36 collectibles, 30 achievements (10B/12S/8G), and exact 893/948 budget', () => {
    expect(ELLIOT_BIRTHDAY_TITLES).toHaveLength(6);
    expect(WRAPPED_TITLES).toHaveLength(6);
    expect(BESTIARY_ENTRIES).toHaveLength(12);
    expect(Object.keys(COLLECTIBLES)).toHaveLength(36);
    expect(Object.values(COLLECTIBLES).filter((c) => c.kind === 'postcard')).toHaveLength(12);
    expect(Object.values(COLLECTIBLES).filter((c) => c.kind === 'recipe')).toHaveLength(8);
    expect(Object.values(COLLECTIBLES).filter((c) => c.kind === 'print_3d')).toHaveLength(10);
    expect(Object.values(COLLECTIBLES).filter((c) => c.kind === 'lore')).toHaveLength(6);

    expect(ACHIEVEMENTS).toHaveLength(30);
    const bronze = ACHIEVEMENTS.filter((a) => a.tier === 'bronze').length;
    const silver = ACHIEVEMENTS.filter((a) => a.tier === 'silver').length;
    const gold = ACHIEVEMENTS.filter((a) => a.tier === 'gold').length;
    expect({ bronze, silver, gold }).toEqual({ bronze: 10, silver: 12, gold: 8 });

    const budget = calculateCampaignBudget({
      mainQuests: Object.keys(MAIN_QUESTS).length,
      sideQuests: Object.keys(SIDE_QUESTS).length,
      postcards: 12,
      foodRatings: Object.keys(FOOD_SPOTS).length,
      prints3d: Object.keys(PRINT_BLUEPRINTS).length,
      minigames: CANONICAL_MINIGAME_IDS.length,
      bronzeAchievements: bronze,
      silverAchievements: silver,
      goldAchievements: gold,
      includeDayOneBonus: true,
      dayOneBounties: 3
    });
    expect(budget.campaignSubtotal).toBe(893);
    expect(budget.total).toBe(948);
    expect(budget.campaignSubtotal).toBeGreaterThanOrEqual(700);
    expect(budget.campaignSubtotal).toBeLessThanOrEqual(950);
    expect(budget.total).toBeGreaterThanOrEqual(700);
    expect(budget.total).toBeLessThanOrEqual(950);

    // Bestiary tips must never recommend resisted (0.67x) elements
    const rogueFries = BESTIARY_ENTRIES.find((e) => e.enemyId === 'rogue_fries');
    const brainfreeze = BESTIARY_ENTRIES.find((e) => e.enemyId === 'slurpee_brainfreeze');
    expect(rogueFries).toBeDefined();
    expect(brainfreeze).toBeDefined();
    for (const resisted of rogueFries!.resists) {
      expect(rogueFries!.tip.toLowerCase()).not.toContain(resisted);
    }
    for (const resisted of brainfreeze!.resists) {
      expect(brainfreeze!.tip.toLowerCase()).not.toContain(resisted);
    }
    expect(COLLECTIBLES['recipe_bento_grid']?.description).not.toContain('compartmentalized compartments');
  });

  it('earns strictly equal Shani Coins for Asher and Elliot across identical actions', () => {
    const runFor = (char: 'asher' | 'elliot') => {
      const rng = createRng(99);
      let st = createInitialState(char, 99);
      const r1 = reduce(st, { type: 'complete_act', act: 1 }, GAME_CONTENT, rng, { utcDate: '2026-12-29' });
      st = r1.state;
      const r2 = reduce(st, { type: 'unlock_collectible', kind: 'postcard', id: 'postcard_flagstaff_az' }, GAME_CONTENT, rng, { utcDate: '2026-12-29' });
      return r2.state.coinLedger.totalEarned;
    };
    expect(runFor('asher')).toBe(runFor('elliot'));
  });
});

describe('Cosmetics-Only Catalog & Privacy/Security Hygiene', () => {
  it('enforces 48 strictly cosmetics-only items across all 10 categories with zero banned tokens', () => {
    expect(COSMETICS).toHaveLength(48);
    expect(Object.isFrozen(COSMETICS)).toBe(true);
    expect(() => assertCosmeticsOnlyCatalog(COSMETICS)).not.toThrow();

    const cats = new Map<string, number>();
    for (const item of COSMETICS) {
      expect(Object.isFrozen(item)).toBe(true);
      expect(Object.keys(item).sort()).toEqual([
        'category',
        'description',
        'gameplayEffect',
        'id',
        'name',
        'previewToken',
        'price'
      ]);
      expect(item.gameplayEffect).toBeNull();
      expect(item.price).toBeGreaterThanOrEqual(15);
      expect(item.price).toBeLessThanOrEqual(400);
      expect(Number.isInteger(item.price)).toBe(true);
      const lowerId = item.id.toLowerCase();
      const lowerToken = item.previewToken.toLowerCase();
      for (const banned of BANNED_COSMETIC_SUBSTRINGS) {
        expect(lowerId.includes(banned), `${item.id} contains banned token "${banned}"`).toBe(false);
        expect(lowerToken.includes(banned), `${item.previewToken} contains banned token "${banned}"`).toBe(false);
      }
      cats.set(item.category, (cats.get(item.category) ?? 0) + 1);
    }

    for (const cat of COSMETIC_CATEGORIES) {
      expect(cats.get(cat) ?? 0).toBeGreaterThanOrEqual(4);
    }

    // Verify grant_cosmetic and equip_cosmetic modify ZERO gameplay stats
    const rng = createRng(55);
    const before = createInitialState('asher', 55);
    const granted = reduce(before, { type: 'grant_cosmetic', itemId: COSMETICS[0]!.id }, GAME_CONTENT, rng);
    const equipped = reduce(
      granted.state,
      { type: 'equip_cosmetic', category: COSMETICS[0]!.category, itemId: COSMETICS[0]!.id },
      GAME_CONTENT,
      rng
    );
    expect(equipped.state.intel).toBe(before.intel);
    expect(equipped.state.strength).toBe(before.strength);
    expect(equipped.state.crafting).toBe(before.crafting);
    expect(equipped.state.energy).toBe(before.energy);
    expect(equipped.state.maxEnergy).toBe(before.maxEnergy);
    expect(equipped.state.dollars).toBe(before.dollars);
    expect(equipped.state.fun).toBe(before.fun);
  });

  it('passes privacy, security, and hollow-glyph sweeps across all src/content/*.ts files', () => {
    const files = fs.readdirSync(CONTENT_DIR).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBe(10);

    const legacyForbidden = [
      ['dream', 'lo'].join(''),
      ['player', 'Died'].join(''),
      ['arcade', 'Powerup'].join(''),
      ['inner', 'HTML'].join(''),
      ['outer', 'HTML'].join(''),
      ['insertAdjacent', 'HTML'].join(''),
      ['document', '.write'].join(''),
      ['new ', 'Function'].join(''),
      ['ev', 'al('].join('')
    ];
    const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
    const phoneRe = /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/;
    const httpRe = new RegExp(['ht', 'tp', '://'].join(''), 'i');
    const hollowGlyphRe = /[★✓•●◆□■▪▶►]/;
    const domGlobalRe = /\b(?:window|document|localStorage|sessionStorage|fetch)\s*[.(]/;

    for (const file of files) {
      const content = fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8');
      for (const word of legacyForbidden) {
        expect(content.toLowerCase().includes(word.toLowerCase()), `${file} contains ${word}`).toBe(false);
      }
      expect(emailRe.test(content), `${file} contains email pattern`).toBe(false);
      expect(phoneRe.test(content), `${file} contains phone pattern`).toBe(false);
      expect(httpRe.test(content), `${file} contains plaintext http`).toBe(false);
      expect(hollowGlyphRe.test(content), `${file} contains hollow Unicode glyph`).toBe(false);
      expect(domGlobalRe.test(content), `${file} accesses DOM/browser global`).toBe(false);
    }
  });
});
