import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  advanceTime,
  applyBattleAction,
  applyStatDelta,
  BASE_MOVE_SPEED,
  BEIGNET_PENALTY_ENERGY,
  buyFuguMeal,
  buyHomeDepotCart,
  buyTreehouseUpgrade,
  canStartNewGamePlus,
  canUseDogToy,
  CHARACTER_PRESETS,
  checkBlackout,
  checkDistrictExits,
  claimDailyBounty,
  clampFun,
  completeAct,
  consumeDogToy,
  createInitialState,
  createRng,
  DOG_CANVAS_WIDTH,
  DOG_CHASE_FENCE_SPEED_BASE,
  eatFreezeDriedMeal,
  exportSave,
  FALL_CREEK_TRIP_MINUTES,
  fastTravel,
  findInteractTarget,
  formatClock,
  get3dPrintSuccessChance,
  getDayName,
  getDaysRemaining,
  getDogChaseFenceSpeed,
  getDogEncounterProbability,
  getFunEnergyCostMultiplier,
  getFunStatMultiplier,
  getSkillCombatBonuses,
  getSleepRecoveryRatio,
  getTotalTreehouseMaterialCost,
  getXpRequiredForNextLevel,
  importSave,
  isLateNight,
  MAX_CART_QTY,
  MAX_MATERIAL_QTY,
  MAX_XP,
  movePlayer,
  normalizeSeed,
  performHomeDepotShift,
  print3dBlueprint,
  progressDailyBounty,
  progressQuestObjective,
  pruneOffscreenFences,
  rateBurgerSpot,
  reduce,
  refreshDailyBounties,
  resolveChurchVisit,
  resolveDogEncounter,
  SAVE_SCHEMA_VERSION,
  sleepAction,
  spawnFenceInBounds,
  startBattle,
  startNewGamePlus,
  transferDistrict,
  turnInQuest,
  unlockSkill,
  upgradeTreehouseStage,
  useDogToy,
  validateGameState,
  validateWorldSpatialInvariants,
  acceptQuest,
  type ContentRegistry,
  type DistrictDef
} from '../engine';

function makeTestContent(): ContentRegistry {
  const home: DistrictDef = {
    id: 'home',
    name: 'Home & Neighborhood',
    width: 1200,
    height: 800,
    spawnX: 240,
    spawnY: 360,
    bgColor: '#e8f4fc',
    groundColor: '#86c57a',
    zones: [
      {
        id: 'gp_center',
        name: 'GP Center',
        district: 'home',
        kind: 'building',
        bounds: { x: 600, y: 120, w: 220, h: 160 },
        solid: true,
        door: { x: 710, y: 280 },
        interactRadius: 65
      },
      {
        id: 'treehouse',
        name: 'Treehouse',
        district: 'home',
        kind: 'treehouse',
        bounds: { x: 100, y: 100, w: 180, h: 140 },
        solid: true,
        door: { x: 190, y: 240 },
        interactRadius: 60
      },
      {
        id: 'solid_box',
        name: 'Garage',
        district: 'home',
        kind: 'building',
        bounds: { x: 350, y: 320, w: 100, h: 100 },
        solid: true,
        door: { x: 400, y: 420 },
        interactRadius: 50
      }
    ],
    obstacles: [{ x: 0, y: 0, w: 40, h: 40 }],
    npcs: [
      {
        id: 'dad',
        name: 'Dad (Kyle)',
        role: 'Maker Mentor',
        district: 'home',
        zoneId: 'gp_center',
        x: 710,
        y: 200,
        interactRadius: 48,
        color: '#16a34a'
      },
      {
        id: 'mom',
        name: 'Mom (Kim)',
        role: 'Family Captain',
        district: 'home',
        x: 200,
        y: 520,
        interactRadius: 48,
        color: '#9333ea'
      }
    ],
    exits: []
  };

  const emptyDistrict = (id: DistrictDef['id'], name: string): DistrictDef => ({
    id,
    name,
    width: 1000,
    height: 700,
    spawnX: 200,
    spawnY: 200,
    bgColor: '#fff',
    groundColor: '#ddd',
    zones: [],
    obstacles: [],
    npcs: [],
    exits: []
  });

  return {
    districts: {
      home,
      downtown: emptyDistrict('downtown', 'Downtown & Roadtrip'),
      sports: emptyDistrict('sports', 'Sports & Park'),
      wilderness: emptyDistrict('wilderness', 'Wilderness')
    },
    fastTravelPins: [
      { id: 'pin_home', name: 'Home', district: 'home', x: 240, y: 360, travelMinutes: 10 },
      { id: 'pin_fall_creek', name: 'Fall Creek Falls', district: 'wilderness', x: 300, y: 300, unlockedByAct: 4, travelMinutes: FALL_CREEK_TRIP_MINUTES }
    ],
    items: {
      item_salt_pepper: { id: 'item_salt_pepper', name: 'Salt & Pepper', category: 'key', price: 0, description: 'Trail seasoning' },
      dog_toy: { id: 'dog_toy', name: '3D Dog Toy', category: 'print_3d', price: 0, description: 'Squeaks!' },
      fd_spaghetti: { id: 'fd_spaghetti', name: 'Freeze-Dried Spaghetti', category: 'freeze_dried', price: 14, description: 'Classic', energyRestore: 30, funDelta: 10 },
      fd_alfredo: { id: 'fd_alfredo', name: 'Freeze-Dried Alfredo', category: 'freeze_dried', price: 16, description: 'Creamy', energyRestore: 30, funDelta: 10, containsMilk: true },
      fd_tikka_masala: { id: 'fd_tikka_masala', name: 'Tikka Masala', category: 'freeze_dried', price: 18, description: '4.9 Elliot rating', energyRestore: 35, funDelta: 12 },
      fd_mango_sticky_rice: {
        id: 'fd_mango_sticky_rice',
        name: 'Mango Sticky Rice',
        category: 'freeze_dried',
        price: 12,
        description: 'Suspicious dessert',
        isPrank: true,
        prankMessage: 'NOT A TREAT!'
      },
      extra_tape: { id: 'extra_tape', name: 'Duct Tape', category: 'material', price: 8, description: 'Fixes anything' }
    },
    blueprints: {
      bp_dog_toy: {
        id: 'bp_dog_toy',
        name: 'Squeaky Dog Toy',
        printer: 'A1 mini',
        filamentCost: 4,
        difficulty: 25,
        craftMinutes: 45,
        energyCost: 10,
        rewardItemId: 'dog_toy',
        rewardQuantity: 2,
        description: 'Distracts dogs!'
      },
      bp_cable_clips: {
        id: 'bp_cable_clips',
        name: 'Treehouse Cable Clips',
        printer: 'X1C',
        filamentCost: 5,
        difficulty: 20,
        craftMinutes: 60,
        energyCost: 12,
        rewardItemId: 'cable_clip',
        rewardQuantity: 4,
        description: 'Clean RGB LED cable routing',
        treehouseUpgrade: 'cable_clips'
      }
    },
    quests: {
      q_main_1: {
        id: 'q_main_1',
        title: 'Backyard Blueprints',
        description: 'Start the treehouse!',
        act: 1,
        kind: 'main',
        objectives: [{ id: 'obj_stage', description: 'Reach Treehouse Stage 1', target: 1, treehouseStage: 1 }],
        rewards: { dollars: 40, xp: 50, fun: 10 }
      }
    },
    dailyBounties: [
      { id: 'b_1', title: 'Shoot Hoops', description: 'Play basketball', target: 1, rewardDollars: 20, rewardXp: 20, actionType: 'minigame' },
      { id: 'b_2', title: 'Rate a Burger', description: 'Visit BurgerPallooza', target: 1, rewardDollars: 20, rewardXp: 20, actionType: 'food' },
      { id: 'b_3', title: 'Print Something', description: 'Use Bambu lab', target: 1, rewardDollars: 20, rewardXp: 20, actionType: 'print' },
      { id: 'b_4', title: 'Church Hangout', description: 'Visit friends', target: 1, rewardDollars: 20, rewardXp: 20, actionType: 'church' }
    ],
    skills: {
      maker_1: {
        id: 'maker_1',
        name: 'CAD Basics',
        tree: 'maker',
        tier: 1,
        cost: 1,
        description: '+20% crafting gains',
        statGainBonus: 0.2,
        targetStat: 'crafting',
        printBonus: 8
      },
      maker_2: {
        id: 'maker_2',
        name: 'X1C Wizard',
        tree: 'maker',
        tier: 2,
        cost: 1,
        prerequisiteId: 'maker_1',
        description: 'Extra print odds',
        printBonus: 10
      }
    },
    moves: {},
    enemies: {},
    achievements: [
      {
        id: 'ach_stage_1',
        title: 'First Nail',
        description: 'Upgrade Treehouse to Stage 1',
        tier: 'bronze',
        conditionType: 'treehouse_stage',
        threshold: 1
      }
    ],
    collectibles: {},
    cosmetics: []
  };
}

describe('PRNG & state presets', () => {
  it('produces identical sequences for identical seeds and hashes strings deterministically', () => {
    const a = createRng('treehouse-2026');
    const b = createRng('treehouse-2026');
    const c = createRng('different-seed');

    const seqA = Array.from({ length: 8 }, () => a.nextInt(1, 1000));
    const seqB = Array.from({ length: 8 }, () => b.nextInt(1, 1000));
    const seqC = Array.from({ length: 8 }, () => c.nextInt(1, 1000));

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    expect(normalizeSeed(0)).not.toBe(0);
    expect(a.chance(0)).toBe(false);
    expect(a.chance(1)).toBe(true);
  });

  it('initializes balanced equal-sum sibling presets and all legacy-bugged buff fields', () => {
    const asher = createInitialState('asher', 42);
    const elliot = createInitialState('elliot', 42);

    const asherSum = asher.intel + asher.strength + asher.crafting;
    const elliotSum = elliot.intel + elliot.strength + elliot.crafting;
    expect(asherSum).toBe(20);
    expect(elliotSum).toBe(20);
    expect(asher.dollars).toBe(elliot.dollars);
    expect(CHARACTER_PRESETS.asher.headTiltDeg).toBe(-3.5);
    expect(CHARACTER_PRESETS.elliot.headTiltDeg).toBe(0);

    // Properly initialized buffs & crafting (fixes legacy undefined bugs)
    expect(asher.buffs.dumplingTimer).toBe(0);
    expect(asher.buffs.hasBentoBonus).toBe(false);
    expect(asher.buffs.maxEnergyBuffTimer).toBe(0);
    expect(asher.companion).toBeNull();
    expect(asher.dogCooldownSec).toBe(15);
    expect(asher.printProgress).toEqual({});
    expect(asher.coinLedger.processedEventIds).toEqual([]);
  });
});

describe('World movement, collisions, interaction priority & spatial invariants', () => {
  it('normalizes diagonal movement and clamps dt <= 0.1s', () => {
    const content = makeTestContent();
    const state = createInitialState('asher', 1, { spawnX: 500, spawnY: 500 });

    const straight = movePlayer(state, 1, 0, 0.5, content.districts.home);
    const diagonal = movePlayer(state, 1, 1, 0.5, content.districts.home);

    const straightDist = Math.hypot(straight.x - state.x, straight.y - state.y);
    const diagDist = Math.hypot(diagonal.x - state.x, diagonal.y - state.y);

    // dt clamped to 0.1s -> max move distance = 220 * 0.1 = 22px
    expect(straightDist).toBeCloseTo(BASE_MOVE_SPEED * 0.1, 4);
    expect(diagDist).toBeCloseTo(BASE_MOVE_SPEED * 0.1, 4);
    expect(straight.dogCooldownSec).toBeCloseTo(state.dogCooldownSec - 0.1, 4);
  });

  it('performs axis-separated sliding collision against solid buildings', () => {
    const content = makeTestContent();
    // Garage solid box is [350..450, 320..420]; player half-size = 14
    const state = createInitialState('asher', 1, { spawnX: 334, spawnY: 360 });
    const next = movePlayer(state, 1, 1, 0.1, content.districts.home);
    // Blocked on X into garage, but still slides cleanly down on Y!
    expect(next.x).toBe(334);
    expect(next.y).toBeGreaterThan(360);
  });

  it('prefers door over NPC when strictly closer by > 10px', () => {
    const content = makeTestContent();
    // Place player right at Treehouse door (190, 240) and add an NPC 15px away
    const district: DistrictDef = {
      ...content.districts.home,
      npcs: [
        {
          id: 'wall_npc',
          name: 'Porch Pal',
          role: 'Friend',
          district: 'home',
          x: 190,
          y: 255,
          interactRadius: 60,
          color: '#000'
        }
      ]
    };
    const target = findInteractTarget({ x: 190, y: 240, district: 'home' }, district);
    expect(target.kind).toBe('zone');
    expect(target.zone?.id).toBe('treehouse');
  });

  it('detects legacy Dad-outside-zone and Mom-overlapping-door spatial bugs', () => {
    const content = makeTestContent();
    // Valid layout passes cleanly
    expect(validateWorldSpatialInvariants(content)).toEqual([]);

    // Legacy regression: Dad standing outside GP Center & Mom overlapping Treehouse door
    const broken: ContentRegistry = {
      ...content,
      districts: {
        ...content.districts,
        home: {
          ...content.districts.home,
          npcs: [
            { ...content.districts.home.npcs[0]!, x: 580, y: 200 }, // outside [600..820]
            { ...content.districts.home.npcs[1]!, x: 190, y: 260 } // overlaps treehouse door (190, 240)
          ]
        }
      }
    };
    const issues = validateWorldSpatialInvariants(broken);
    expect(issues.some((i) => i.code === 'NPC_OUTSIDE_ZONE' && i.npcId === 'dad')).toBe(true);
    expect(issues.some((i) => i.code === 'NPC_OVERLAPS_OTHER_DOOR' && i.npcId === 'mom')).toBe(true);
  });

  it('computes frame-rate-independent dog encounter probability & Beignet penalty clamping', () => {
    const pSingle = getDogEncounterProbability(0.2, 0.1);
    const pSplit = 1 - Math.pow(1 - getDogEncounterProbability(0.2, 0.05), 2);
    expect(pSingle).toBeCloseTo(pSplit, 6);

    const low = { ...createInitialState('asher', 1), energy: 10 };
    const caught = resolveDogEncounter(low, 'beignet', 'caught');
    // Penalty is -30E from 10E -> hits 0 -> triggers blackout (25% = 25E, never negative!)
    expect(BEIGNET_PENALTY_ENERGY).toBe(30);
    expect(caught.state.energy).toBeGreaterThanOrEqual(0);
    expect(caught.state.daysBlackedOut).toBe(1);
    expect(caught.state.energy).toBe(25);
  });

  it('gates fast travel by act and respects Fall Creek 12h=720m trip duration', () => {
    const content = makeTestContent();
    expect(FALL_CREEK_TRIP_MINUTES).toBe(720);
    const s1 = createInitialState('asher', 1);
    expect(fastTravel(s1, 'pin_fall_creek', content).traveled).toBe(false);

    const s4 = { ...s1, currentAct: 4 as const, clockMinutes: 480 };
    const res = fastTravel(s4, 'pin_fall_creek', content);
    expect(res.traveled).toBe(true);
    expect(res.state.district).toBe('wilderness');
    expect(res.state.clockMinutes).toBe(480 + 720);
  });
});

describe('Time, sleep, late-night, blackout & negative-day bypass fix', () => {
  it('formats clock with minutes, identifies day names, and flags late-night window', () => {
    expect(formatClock(420)).toBe('7:00 AM');
    expect(formatClock(1290)).toBe('9:30 PM');
    expect(formatClock(1355)).toBe('10:35 PM');
    expect(formatClock(0)).toBe('12:00 AM');
    expect(getDayName(1)).toBe('Sun');
    expect(getDayName(7)).toBe('Sat');
    expect(isLateNight(1289)).toBe(false);
    expect(isLateNight(1290)).toBe(true);
    expect(isLateNight(419)).toBe(true);
    expect(isLateNight(420)).toBe(false);
  });

  it('blocks daytime sleep, resets fun/bento/companion on valid sleep, and prevents negative-day bypass', () => {
    const daytime = createInitialState('elliot', 1); // 7:00 AM
    const blocked = sleepAction(daytime);
    expect(blocked.state.clockMinutes).toBe(420);
    expect(blocked.events[0]?.type).toBe('error');

    const evening = {
      ...daytime,
      clockMinutes: 1200, // 8:00 PM -> 100% recovery
      energy: 15,
      fun: 80,
      buffs: { ...daytime.buffs, hasBentoBonus: true, saltPepperBonus: true },
      companion: { id: 'taj' as const, name: 'Taj', remainingMinutes: 120, statGainBonus: 0.25, energyDiscount: 0.1 }
    };
    const slept = sleepAction(evening);
    expect(slept.state.day).toBe(2);
    expect(slept.state.clockMinutes).toBe(420);
    expect(slept.state.energy).toBe(100);
    expect(slept.state.fun).toBe(0);
    expect(slept.state.buffs.hasBentoBonus).toBe(false);
    expect(slept.state.buffs.saltPepperBonus).toBe(false);
    expect(slept.state.companion).toBeNull();

    // Sleep after midnight on Day 2 (1:00 AM) stays Day 2 7:00 AM (no double-day decrement!)
    const afterMidnight = { ...evening, day: 2, clockMinutes: 60, energy: 10 };
    const sleptLate = sleepAction(afterMidnight);
    expect(sleptLate.state.day).toBe(2);
    expect(sleptLate.state.clockMinutes).toBe(420);
    expect(sleptLate.state.energy).toBeLessThan(70);
    expect(sleptLate.state.energy).toBeGreaterThanOrEqual(25);

    // Final day overrun triggers game_over instead of negative daysRemaining!
    const lastDay = { ...evening, day: 30, daysLimit: 30 };
    const over = sleepAction(lastDay);
    expect(over.gameOver).toBe(true);
    expect(over.state.mode).toBe('game_over');
    expect(over.state.day).toBe(30);
    expect(getDaysRemaining(over.state)).toBe(0);

    const multiDay = advanceTime(lastDay, 2 * 1440);
    expect(multiDay.gameOver).toBe(true);
    expect(multiDay.state.mode).toBe('game_over');
    expect(multiDay.state.day).toBe(30);
    expect(getDaysRemaining(multiDay.state)).toBe(0);
  });

  it('blackout restores strictly less than early sleep (<= 40 / 25%) and queues dialog immediately', () => {
    const s = {
      ...createInitialState('asher', 1),
      energy: 0,
      maxEnergy: 150,
      district: 'downtown' as const,
      x: 500,
      y: 500,
      fun: 90,
      buffs: { ...createInitialState('asher', 1).buffs, hasBentoBonus: true }
    };
    const bo = checkBlackout(s, { reason: 'ran dry' });
    expect(bo.state.energy).toBe(38); // 25% of 150 = 37.5 -> 38 (strictly < 45% min sleep = 68)
    expect(bo.state.district).toBe('home');
    expect(bo.state.fun).toBe(0);
    expect(bo.state.buffs.hasBentoBonus).toBe(false);
    expect(bo.state.clockMinutes).toBe(420 + 480);
    expect(bo.state.daysBlackedOut).toBe(1);
    expect(bo.dialogRequests.length).toBeGreaterThan(0);
  });

  it('ticks dumplingTimer, espressoFocusTimer, maxEnergyBuffTimer, and companion expiry', () => {
    const base = createInitialState('asher', 1);
    const buffed = {
      ...base,
      maxEnergy: 120,
      energy: 120,
      buffs: {
        ...base.buffs,
        dumplingTimer: 60,
        espressoFocusTimer: 30,
        maxEnergyBuffTimer: 45,
        maxEnergyBuffAmount: 20,
        dogToyCooldownMinutes: 20,
        sugarRushTimer: 15,
        foodBuffs: { chili: 10 }
      },
      companion: { id: 'rohan' as const, name: 'Rohan', remainingMinutes: 50, statGainBonus: 0.25, energyDiscount: 0.1 }
    };

    const step = advanceTime(buffed, 60);
    expect(step.state.buffs.dumplingTimer).toBe(0);
    expect(step.state.buffs.espressoFocusTimer).toBe(0);
    expect(step.state.buffs.maxEnergyBuffTimer).toBe(0);
    expect(step.state.buffs.dogToyCooldownMinutes).toBe(0);
    expect(step.state.buffs.sugarRushTimer).toBe(0);
    expect(step.state.buffs.foodBuffs.chili).toBeUndefined();
    expect(step.state.maxEnergy).toBe(100);
    expect(step.state.energy).toBe(100);
    expect(step.state.companion).toBeNull();
    expect(step.events.some((e) => e.type === 'companion_left')).toBe(true);
    expect(step.dialogRequests.length).toBeGreaterThan(0);
  });
});

describe('Stats, clamped Fun, crafting, XP/Levels & non-mutation', () => {
  it('clamps Fun strictly in [-100, 100] with zero 0-cost exploits or 0-gain softlocks', () => {
    expect(clampFun(999)).toBe(100);
    expect(clampFun(-999)).toBe(-100);
    expect(getFunStatMultiplier(100)).toBeCloseTo(1.5, 4);
    expect(getFunStatMultiplier(-100)).toBeCloseTo(0.75, 4);
    expect(getFunEnergyCostMultiplier(100)).toBeCloseTo(0.7, 4);
    expect(getFunEnergyCostMultiplier(-100)).toBeCloseTo(1.3, 4);
  });

  it('uses pre-action Fun, never Fun-multiplies dollars, and does not mutate input state or delta', () => {
    const state = { ...createInitialState('asher', 1), fun: 0, crafting: 4 };
    const snapshot = structuredClone(state);
    const delta = { energy: -10, crafting: 10, dollars: 100, fun: 100 };
    const deltaCopy = { ...delta };

    const res = applyStatDelta(state, delta, { allowBlackout: false });
    expect(state).toEqual(snapshot);
    expect(delta).toEqual(deltaCopy);
    // Pre-action fun was 0 -> multipliers are 1.0x (NOT 1.5x / 0.7x!)
    expect(res.state.crafting).toBe(14);
    expect(res.state.energy).toBe(90);
    expect(res.state.dollars).toBe(150);
    expect(res.state.fun).toBe(100);

    // Next action at fun=100 gets +50% stat gain & -30% energy cost, dollars still unscaled
    const res2 = applyStatDelta(res.state, { energy: -10, intel: 10, dollars: 50 }, { allowBlackout: false });
    expect(res2.state.energy).toBe(83);
    expect(res2.state.intel).toBe(res.state.intel + 15);
    expect(res2.state.dollars).toBe(200);
  });

  it('applies late-night 2x energy penalty unless no_late_penalty mutator is set', () => {
    const night = { ...createInitialState('asher', 1), clockMinutes: 1320 }; // 10:00 PM
    const hit = applyStatDelta(night, { energy: -10 }, { allowBlackout: false });
    expect(hit.state.energy).toBe(80);

    const chill = createInitialState('asher', 1, { mutators: ['no_late_penalty'] });
    const chillNight = { ...chill, clockMinutes: 1320 };
    const hit2 = applyStatDelta(chillNight, { energy: -10 }, { allowBlackout: false });
    expect(hit2.state.energy).toBe(90);
  });

  it('levels up smoothly and unlocks skills with prerequisites', () => {
    const content = makeTestContent();
    const s = createInitialState('elliot', 1);
    const needed = getXpRequiredForNextLevel(1);
    expect(needed).toBe(50);

    const leveled = applyStatDelta(s, { xp: needed + 5 });
    expect(leveled.state.level).toBe(2);
    expect(leveled.state.skillPoints).toBe(1);

    // Cannot unlock tier 2 before tier 1
    expect(unlockSkill(leveled.state, 'maker_2', content.skills).unlocked).toBe(false);
    const u1 = unlockSkill(leveled.state, 'maker_1', content.skills);
    expect(u1.unlocked).toBe(true);
    expect(u1.state.unlockedSkills).toContain('maker_1');
  });
});

describe('Economy, food, 3D printing, Dog Chase helpers, Treehouse & Church', () => {
  it('handles Home Depot atomic cart validation, reopenPanel fix, and work shift', () => {
    const content = makeTestContent();
    const poor = { ...createInitialState('asher', 1), dollars: 10 };

    // Rejects partial debit, negative/float/empty carts
    expect(buyHomeDepotCart(poor, {}, content).ok).toBe(false);
    expect(buyHomeDepotCart(poor, { nails: -1 }, content).ok).toBe(false);
    expect(buyHomeDepotCart(poor, { nails: 1.5 }, content).ok).toBe(false);
    const denied = buyHomeDepotCart(poor, { nails: 10 }, content);
    expect(denied.ok).toBe(false);
    expect(denied.state.dollars).toBe(10);
    expect(denied.state.inventory.nails).toBe(0);
    expect(denied.reopenPanel).toBe('home_depot');

    const rich = { ...poor, dollars: 200 };
    const bought = buyHomeDepotCart(rich, { nails: 10, screws: 5, lumber: 2 }, content);
    expect(bought.ok).toBe(true);
    expect(bought.reopenPanel).toBe('home_depot');
    expect(bought.state.dollars).toBe(200 - (20 + 10 + 12));
    expect(bought.state.inventory.nails).toBe(10);

    const shift = performHomeDepotShift(bought.state, createRng(7), 1.2, content.skills);
    expect(shift.ok).toBe(true);
    expect(shift.state.dollars).toBeGreaterThan(bought.state.dollars);
    expect(shift.state.clockMinutes).toBe(bought.state.clockMinutes + 180);
  });

  it('supports Fugu Express meals including Dumplings, Bento Box, and 50/50 Mystery Roll', () => {
    const asher = { ...createInitialState('asher', 1), dollars: 300 };
    const dumped = buyFuguMeal(asher, 'dumplings', createRng(1));
    expect(dumped.state.buffs.dumplingTimer).toBe(240);

    const elliot = { ...createInitialState('elliot', 1), dollars: 300 };
    const bento = buyFuguMeal(elliot, 'bento_box', createRng(1));
    expect(bento.state.buffs.hasBentoBonus).toBe(true);

    // Search deterministic seeds for both good & bad Mystery Roll outcomes
    let sawGood = false;
    let sawBad = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const m = buyFuguMeal({ ...asher, energy: 50 }, 'mystery_roll', createRng(seed));
      if (m.state.energy > 50) sawGood = true;
      if (m.state.energy < 50) sawBad = true;
    }
    expect(sawGood).toBe(true);
    expect(sawBad).toBe(true);
  });

  it('logs BurgerPallooza ratings, zucchini bonus, Alfredo Salt&Pepper synergy & Mango prank', () => {
    const content = makeTestContent();
    let s = createInitialState('elliot', 1);
    const rated = rateBurgerSpot(s, {
      spotId: 'bp_adult_burger',
      spotName: 'Skinny Fries Spot',
      category: 'burger',
      rating: 5,
      note: 'Awesome sauce',
      favoriteItem: 'Adult-size burger',
      skippedZucchini: true
    });
    expect(rated.coinEvents[0]?.amount).toBe(3);
    expect(rated.dialogRequests[0]?.text).toContain('skipped the zucchini');

    // Second visit does NOT re-emit first-visit coin event
    const rerated = rateBurgerSpot(rated.state, {
      spotId: 'bp_adult_burger',
      spotName: 'Skinny Fries Spot',
      category: 'burger',
      rating: 5,
      note: 'Still awesome!'
    });
    expect(rerated.coinEvents).toEqual([]);

    s = {
      ...s,
      energy: 40,
      inventory: {
        ...s.inventory,
        items: { fd_alfredo: 1, fd_mango_sticky_rice: 1, fd_tikka_masala: 1, item_salt_pepper: 1 }
      }
    };
    const alfredo = eatFreezeDriedMeal(s, 'fd_alfredo', content);
    expect(alfredo.state.buffs.saltPepperBonus).toBe(true);
    expect(alfredo.state.energy).toBe(85); // 40 + 30 + 15 synergy

    const mango = eatFreezeDriedMeal(alfredo.state, 'fd_mango_sticky_rice', content);
    expect(mango.dialogRequests[0]?.text).toContain('NOT A TREAT!');
    expect(mango.state.fun).toBeLessThan(alfredo.state.fun);
  });

  it('handles 3D printing odds, 60% failure refund, pity guarantee, Dog Toy wiring & fair 3D Shoes speed', () => {
    const content = makeTestContent();
    const s = createInitialState('elliot', 1);
    const bp = content.blueprints.bp_dog_toy!;
    const odds = get3dPrintSuccessChance(s, bp, 80, content.skills);
    expect(odds).toBeGreaterThanOrEqual(50);
    expect(odds).toBeLessThanOrEqual(99);

    // Find a failing seed to verify 60% refund + +50 pity
    let failRes = null;
    for (let seed = 1; seed <= 200; seed += 1) {
      const attempt = print3dBlueprint(s, 'bp_dog_toy', 50, createRng(seed), content);
      if (!attempt.ok) {
        failRes = attempt;
        break;
      }
    }
    expect(failRes).not.toBeNull();
    // Filament cost 4 -> 60% refund = floor(2.4) = 2 -> net spend = 2 -> 20 - 2 = 18
    expect(failRes!.state.inventory.materials.filament).toBe(18);
    expect(failRes!.state.printProgress.bp_dog_toy).toBe(50);

    // Guaranteed success at pity >= 100
    const pityReady = { ...s, printProgress: { bp_dog_toy: 100 } };
    const guaranteed = print3dBlueprint(pityReady, 'bp_dog_toy', 0, createRng(1), content);
    expect(guaranteed.ok).toBe(true);
    expect(guaranteed.state.inventory.items.dog_toy).toBe(2);
    expect(guaranteed.coinEvents[0]?.amount).toBe(4);
    expect(canUseDogToy(guaranteed.state)).toBe(true);

    const used = useDogToy(guaranteed.state);
    expect(used.ok).toBe(true);
    expect(used.state.inventory.items.dog_toy).toBe(1);
    expect(used.state.buffs.dogToyCooldownMinutes).toBe(30);
    expect(used.state.fun).toBeGreaterThan(guaranteed.state.fun);

    // Dog Chase helpers: fair 3D Shoes speed & canvas-bound fences
    expect(getDogChaseFenceSpeed(true)).toBe(DOG_CHASE_FENCE_SPEED_BASE);
    expect(getDogChaseFenceSpeed(false)).toBe(DOG_CHASE_FENCE_SPEED_BASE);
    const fence = spawnFenceInBounds(1, createRng(5));
    expect(fence.x).toBeGreaterThanOrEqual(0);
    expect(fence.x + fence.w).toBeLessThanOrEqual(DOG_CANVAS_WIDTH);
    expect(pruneOffscreenFences([{ id: 1, x: -200, w: 30, h: 40 }, fence])).toEqual([fence]);
  });

  it('builds Treehouse stages 1..10 ($770 total materials) and triggers Evil Hamburger Part 1 & Part 2 hooks', () => {
    const total = getTotalTreehouseMaterialCost();
    expect(total).toEqual({ nails: 110, screws: 110, lumber: 55, dollars: 770 });

    let s: ReturnType<typeof createInitialState> = {
      ...createInitialState('asher', 1),
      dollars: 5000,
      energy: 100,
      inventory: {
        nails: 110,
        screws: 110,
        lumber: 55,
        items: {},
        keyItems: [],
        materials: { filament: 20 }
      }
    };
    for (let stage = 1; stage <= 10; stage += 1) {
      s = { ...s, energy: 100 };
      const up = upgradeTreehouseStage(s);
      expect(up.ok).toBe(true);
      s = up.state;
    }
    expect(s.treehouse.stage).toBe(10);

    s = buyTreehouseUpgrade(s, 'couch').state;
    s = buyTreehouseUpgrade(s, 'tv').state;
    expect(s.treehouse.evilHamburgerPart1Triggered).toBe(false);
    const ledRes = buyTreehouseUpgrade(s, 'leds');
    expect(ledRes.state.treehouse.evilHamburgerPart1Triggered).toBe(true);
    expect(ledRes.events.some((e) => e.type === 'boss_hook' && e.data?.enemyId === 'evil_hamburger_part1')).toBe(true);

    // Part 2 triggers after Part 1 defeated + Act 4 complete
    let postAct4 = {
      ...ledRes.state,
      treehouse: { ...ledRes.state.treehouse, evilHamburgerPart1Defeated: true }
    };
    postAct4 = completeAct(postAct4, 1).state;
    postAct4 = completeAct(postAct4, 2).state;
    postAct4 = completeAct(postAct4, 3).state;
    const act4 = completeAct(postAct4, 4);
    const content = makeTestContent();
    const reduced = reduce(act4.state, { type: 'check_achievements' }, content, createRng(1));
    expect(reduced.state.treehouse.evilHamburgerPart2Triggered).toBe(true);
  });

  it('preserves individual Grace Marietta church friend bonuses, positive energy text & weekend sleepover', () => {
    const saturday = { ...createInitialState('asher', 1), day: 7, clockMinutes: 600, energy: 60 };
    const visit = resolveChurchVisit(saturday, createRng(9), { sleepover: true });
    const text = visit.dialogRequests[0]?.text ?? '';
    expect(text).toContain('David');
    expect(text).toContain('Will');
    expect(text).toContain('Joey');
    expect(text).toContain('Brian');
    expect(text).toContain('Energy used: 20.');
    expect(text).not.toContain('Energy used: -');
    expect(visit.state.energy).toBe(visit.state.maxEnergy);
    expect(visit.state.fun).toBe(100);
    expect(visit.state.day).toBe(8);
    expect(visit.state.clockMinutes).toBe(420);
  });

  it('runs reducer deterministically, deduplicates coins, unlocks achievements & preserves cosmetics in NG+', () => {
    const content = makeTestContent();
    let s = createInitialState('asher', 100);
    s = { ...s, inventory: { ...s.inventory, nails: 10, screws: 10, lumber: 5 } };
    const r1 = reduce(s, { type: 'upgrade_treehouse_stage' }, content, createRng(1));
    // Auto-unlocked bronze achievement "First Nail" -> 2 SC
    expect(r1.state.achievements).toContain('ach_stage_1');
    expect(r1.coinEvents.some((e) => e.eventId === 'achievement_bronze_ach_stage_1')).toBe(true);

    // Repeating check_achievements must NOT re-emit coins
    const r2 = reduce(r1.state, { type: 'check_achievements' }, content, createRng(1));
    expect(r2.coinEvents).toEqual([]);

    const withCosmetic = reduce(r2.state, { type: 'grant_cosmetic', itemId: 'cosmetic_bsod_hoodie' }, content, createRng(1)).state;
    const readyForNg = {
      ...withCosmetic,
      treehouse: { ...withCosmetic.treehouse, evilHamburgerPart2Defeated: true }
    };
    const ng = startNewGamePlus(readyForNg, ['hard_bosses']);
    expect(ng.ngPlusLevel).toBe(1);
    expect(ng.ownedCosmetics).toContain('cosmetic_bsod_hoodie');
    expect(ng.achievements).toContain('ach_stage_1');
    expect(ng.coinLedger.processedEventIds).toContain('achievement_bronze_ach_stage_1');
    expect(ng.day).toBe(1);
    expect(ng.treehouse.stage).toBe(0);
    expect(ng.mutators).toEqual(['hard_bosses']);
  });
});

describe('Explorer 2A hardening regressions', () => {
  it('keeps sleep strictly better than blackout across all maxEnergy values, aligns 9:30 PM cutoff, and normalizes clockMinutes', () => {
    for (const maxEnergy of [10, 50, 100, 120, 150, 200, 300]) {
      const bo = checkBlackout(
        { ...createInitialState('asher', 1), energy: 0, maxEnergy },
        { force: true }
      ).state.energy;
      for (const m of [1140, 1289, 1290, 1439, 0, 210, 419]) {
        const slept = sleepAction({
          ...createInitialState('asher', 1),
          clockMinutes: m,
          maxEnergy,
          energy: 0
        }).state.energy;
        expect(slept, `maxEnergy=${maxEnergy} m=${m}`).toBeGreaterThan(bo);
      }
    }
    expect(getSleepRecoveryRatio(1289)).toBe(1.0);
    expect(getSleepRecoveryRatio(1290)).toBe(0.75);

    // Unnormalized clockMinutes: 2000 (normalizes to 560)
    const forced = sleepAction({ ...createInitialState('asher', 1), clockMinutes: 2000 }, { force: true });
    expect(forced.state.statsHistory.totalMinutesElapsed).toBeGreaterThan(0);
    expect(forced.state.clockMinutes).toBe(420);
  });

  it('caps Asher Bento Box maxEnergy at 300 FIRST and reverts exact added delta', () => {
    const asher = { ...createInitialState('asher', 1), dollars: 300, maxEnergy: 290, energy: 200 };
    const bento = buyFuguMeal(asher, 'bento_box', createRng(1));
    expect(bento.state.maxEnergy).toBe(300);
    expect(bento.state.buffs.maxEnergyBuffAmount).toBe(10);
    expect(bento.state.energy).toBe(250);
    const expired = advanceTime(bento.state, 240);
    expect(expired.state.maxEnergy).toBe(290);
    expect(expired.state.buffs.maxEnergyBuffAmount).toBe(0);

    // Permanent maxEnergy upgrade without buff does not shrink on timer expiry
    const perm = {
      ...createInitialState('asher', 1),
      maxEnergy: 150,
      energy: 150,
      buffs: { ...createInitialState('asher', 1).buffs, maxEnergyBuffTimer: 10, maxEnergyBuffAmount: 0 }
    };
    expect(advanceTime(perm, 20).state.maxEnergy).toBe(150);
  });

  it('enforces Home Depot stock allowlist & caps, spotId validation, milk note on Alfredo, and filamentCost 1 refund 0', () => {
    const content = makeTestContent();
    const rich = { ...createInitialState('asher', 1), dollars: 10_000 };

    // Non-material freeze-dried item blocked at Home Depot
    expect(buyHomeDepotCart(rich, { items: { fd_spaghetti: 1 } }, content).ok).toBe(false);
    // Pollution key blocked
    expect(buyHomeDepotCart(rich, { items: { constructor: 1 } }, content).ok).toBe(false);
    // Material cap enforced pre-debit
    const nearCap = { ...rich, inventory: { ...rich.inventory, nails: 9995 } };
    const capRes = buyHomeDepotCart(nearCap, { nails: 10 }, content);
    expect(capRes.ok).toBe(false);
    expect(capRes.state.dollars).toBe(10_000);

    // Invalid spotId rejected; valid checked against foodSpots when present
    expect(
      rateBurgerSpot(rich, {
        spotId: 'BAD SPOT!',
        spotName: 'Bad',
        category: 'burger',
        rating: 5,
        note: 'nope'
      }).ok
    ).toBe(false);
    const withSpots = { ...content, foodSpots: { spot_ok: { id: 'spot_ok', name: 'OK Burger' } } };
    expect(
      rateBurgerSpot(
        rich,
        { spotId: 'other_spot', spotName: 'Other', category: 'burger', rating: 5, note: 'hi' },
        withSpots
      ).ok
    ).toBe(false);

    // Alfredo + Salt & Pepper still includes milk note
    const alfredoState = {
      ...rich,
      inventory: { ...rich.inventory, items: { fd_alfredo: 1, item_salt_pepper: 1 } }
    };
    const alfredo = eatFreezeDriedMeal(alfredoState, 'fd_alfredo', content);
    expect(alfredo.dialogRequests[0]?.text).toContain('contains milk');

    // filamentCost: 1 failure refunds 0
    const tinyContent = {
      ...content,
      blueprints: {
        bp_tiny: {
          id: 'bp_tiny',
          name: 'Tiny Clip',
          printer: 'A1 mini' as const,
          filamentCost: 1,
          difficulty: 25,
          craftMinutes: 15,
          energyCost: 5,
          rewardItemId: 'tiny_clip',
          rewardQuantity: 1,
          description: 'Tiny'
        }
      }
    };
    let tinyFail = null;
    for (let seed = 1; seed <= 200; seed += 1) {
      const attempt = print3dBlueprint(rich, 'bp_tiny', 50, createRng(seed), tinyContent);
      if (!attempt.ok) {
        tinyFail = attempt;
        break;
      }
    }
    expect(tinyFail).not.toBeNull();
    expect(tinyFail!.state.inventory.materials.filament).toBe(19);
  });

  it('enforces daily bounty purity/atomicity/progress/auto-wiring, NG+ gate & coin, and Treehouse stage 10 gate', () => {
    const content = makeTestContent();
    let s = refreshDailyBounties(createInitialState('asher', 1), content.dailyBounties, createRng(1));
    const b = s.dailyBounties[0]!;
    expect(b.actionType).toBeDefined();

    // Invalid progress amounts rejected
    expect(progressDailyBounty(s, { bountyId: b.id, amount: 0 }).ok).toBe(false);
    expect(progressDailyBounty(s, { bountyId: b.id, amount: 1.5 }).ok).toBe(false);

    // Auto-progress food bounty via rate_burger_spot
    s = {
      ...s,
      dailyBounties: [
        {
          id: 'b_2',
          title: 'Rate a Burger',
          description: 'Visit',
          dayGenerated: 1,
          progress: 0,
          target: 1,
          claimed: false,
          rewardDollars: 20,
          rewardXp: 20,
          actionType: 'food'
        }
      ]
    };
    const rated = reduce(
      s,
      {
        type: 'rate_burger_spot',
        entry: { spotId: 'bp_spot', spotName: 'Spot', category: 'burger', rating: 5, note: 'Good' }
      },
      content,
      createRng(1)
    );
    expect(rated.state.dailyBounties[0]?.progress).toBe(1);

    // Missing/invalid utcDate MUST leave claimed === false and dollars unchanged
    const badClaim = claimDailyBounty(rated.state, 'b_2');
    expect(badClaim.ok).toBe(false);
    expect(badClaim.state.dailyBounties[0]?.claimed).toBe(false);
    expect(badClaim.state.dollars).toBe(rated.state.dollars);

    // Valid utcDate succeeds
    const goodClaim = claimDailyBounty(rated.state, 'b_2', '2026-12-29');
    expect(goodClaim.ok).toBe(true);
    expect(goodClaim.state.dailyBounties[0]?.claimed).toBe(true);
    expect(goodClaim.coinEvents[0]?.eventId).toBe('daily_bounty_2026-12-29_b_2');

    // Treehouse stage 10 gate on couch/tv/leds
    const rich = { ...createInitialState('asher', 1), dollars: 1000 };
    expect(buyTreehouseUpgrade(rich, 'couch').ok).toBe(false);
    expect(buyTreehouseUpgrade(rich, 'tv').ok).toBe(false);
    expect(buyTreehouseUpgrade(rich, 'leds').ok).toBe(false);

    // NG+ gate enforced by reducer and helper; Act 5 in NG+ emits ngplus_clear_1
    expect(canStartNewGamePlus(rich)).toBe(false);
    expect(() => startNewGamePlus(rich)).toThrow();
    const blockedNg = reduce(rich, { type: 'start_ng_plus' }, content, createRng(1));
    expect(blockedNg.events[0]?.type).toBe('error');

    const ngAct4 = {
      ...rich,
      ngPlusLevel: 1,
      completedActs: [1, 2, 3, 4],
      currentAct: 5 as const
    };
    const act5 = completeAct(ngAct4, 5);
    expect(act5.coinEvents.some((e) => e.eventId === 'act_complete_5')).toBe(true);
    expect(act5.coinEvents.some((e) => e.eventId === 'ngplus_clear_1')).toBe(true);
  });

  it('enforces Church weekday sleepover/NaN/totalSleeps, Dog Toy single consume, skill cost guard, MAX_XP, NPC_OVERLAPS_SOLID_ZONE, and game_over guards', () => {
    const content = makeTestContent();
    // Weekday church sleepover must NOT sleepover; NaN energyCost rejected; weekend increments totalSleeps
    const monday = { ...createInitialState('asher', 1), day: 2, clockMinutes: 600, energy: 60 };
    expect(resolveChurchVisit(monday, createRng(1), { energyCost: Number.NaN }).ok).toBe(false);
    const monVisit = resolveChurchVisit(monday, createRng(1), { sleepover: true });
    expect(monVisit.state.day).toBe(2);
    expect(monVisit.state.statsHistory.totalSleeps).toBe(0);

    const sat = { ...monday, day: 7 };
    const satVisit = resolveChurchVisit(sat, createRng(1), { sleepover: true });
    expect(satVisit.state.statsHistory.totalSleeps).toBe(1);

    // Dog Toy atomic single consume
    expect(resolveDogEncounter(createInitialState('asher', 1), 'beignet', 'distracted').ok).toBe(false);
    const withToy = {
      ...createInitialState('asher', 1),
      inventory: { ...createInitialState('asher', 1).inventory, items: { dog_toy: 1 } }
    };
    const distracted = resolveDogEncounter(withToy, 'beignet', 'distracted');
    expect(distracted.ok).toBe(true);
    expect(distracted.state.inventory.items.dog_toy).toBeUndefined();
    expect(distracted.state.fun).toBe(10);
    expect(distracted.state.statsHistory.totalDogToysUsed).toBe(1);
    expect(distracted.state.statsHistory.totalDogEncounters).toBe(1);
    expect(useDogToy(distracted.state).ok).toBe(false);

    // unlockSkill rejects negative/NaN/float cost, allows 0
    const badSkills = {
      neg: { id: 'neg', name: 'Neg', tree: 'maker' as const, tier: 1 as const, cost: -1, description: 'x' },
      flt: { id: 'flt', name: 'Flt', tree: 'maker' as const, tier: 1 as const, cost: 0.5, description: 'x' },
      nan: { id: 'nan', name: 'NaN', tree: 'maker' as const, tier: 1 as const, cost: Number.NaN, description: 'x' },
      free: { id: 'free', name: 'Free', tree: 'maker' as const, tier: 1 as const, cost: 0, description: 'x' }
    };
    expect(unlockSkill(withToy, 'neg', badSkills).unlocked).toBe(false);
    expect(unlockSkill(withToy, 'flt', badSkills).unlocked).toBe(false);
    expect(unlockSkill(withToy, 'nan', badSkills).unlocked).toBe(false);
    expect(unlockSkill(withToy, 'free', badSkills).unlocked).toBe(true);

    // MAX_XP clamp at level 30
    const l30 = { ...createInitialState('asher', 1), level: 30, xp: MAX_XP - 10 };
    expect(applyStatDelta(l30, { xp: 5000 }).state.xp).toBe(MAX_XP);

    // NPC_OVERLAPS_SOLID_ZONE without door
    const doorless: ContentRegistry = {
      ...content,
      districts: {
        ...content.districts,
        home: {
          ...content.districts.home,
          zones: [
            {
              id: 'wall_only',
              name: 'Wall',
              district: 'home',
              kind: 'building',
              bounds: { x: 400, y: 400, w: 100, h: 100 },
              solid: true,
              interactRadius: 10
            }
          ],
          npcs: [
            {
              id: 'clip_npc',
              name: 'Clipper',
              role: 'Test',
              district: 'home',
              x: 380,
              y: 450,
              interactRadius: 40,
              color: '#000'
            }
          ]
        }
      }
    };
    expect(validateWorldSpatialInvariants(doorless).some((i) => i.code === 'NPC_OVERLAPS_SOLID_ZONE')).toBe(true);

    // transferDistrict NaN fallback & movePlayer game_over guard
    const tx = transferDistrict(withToy, 'home', Number.NaN, Number.POSITIVE_INFINITY, content);
    expect(tx.state.x).toBe(content.districts.home.spawnX);
    expect(tx.state.y).toBe(content.districts.home.spawnY);
    const over = { ...withToy, mode: 'game_over' as const };
    expect(movePlayer(over, 1, 0, 0.1, content.districts.home)).toBe(over);
    expect(advanceTime(over, 60).state).toBe(over);

    // acceptQuest hydrates minigameId; progressQuestObjective rejects locked/NaN/neg
    const mgQuest = {
      q_mg: {
        id: 'q_mg',
        title: 'Hoops',
        description: 'Play',
        act: 1 as const,
        kind: 'side' as const,
        objectives: [{ id: 'o1', description: 'Win', target: 1, minigameId: 'basketball' }],
        rewards: {}
      }
    };
    const mgState = { ...withToy, completedMinigames: ['basketball'] };
    const accepted = acceptQuest(mgState, 'q_mg', mgQuest);
    expect(accepted.state.quests.q_mg?.status).toBe('ready');
    expect(progressQuestObjective(accepted.state, 'q_mg', 'o1', Number.NaN, mgQuest).ok).toBe(false);
    expect(progressQuestObjective(accepted.state, 'q_mg', 'o1', -1, mgQuest).ok).toBe(false);
    const locked = {
      ...accepted.state,
      quests: { q_mg: { questId: 'q_mg', status: 'locked' as const, progress: { o1: 0 } } }
    };
    expect(progressQuestObjective(locked, 'q_mg', 'o1', 1, mgQuest).ok).toBe(false);

    // complete_minigame drops forged coinEvent, !completed coins, and sanitizes NaN score
    const mgRes = reduce(
      withToy,
      {
        type: 'complete_minigame',
        result: {
          minigameId: 'basketball',
          completed: false,
          score: Number.NaN,
          statRewards: {},
          coinEvent: { eventId: 'act_complete_5', amount: 100, reason: 'Forge', category: 'act' },
          summaryText: 'Played',
          soundCues: []
        }
      },
      content,
      createRng(1)
    );
    expect(mgRes.coinEvents).toEqual([]);
    expect(mgRes.state.statsHistory.bestBasketballScore).toBe(0);

    // speed_clock applies in advanceTime by default
    const speedy = createInitialState('asher', 1, { mutators: ['speed_clock'] });
    expect(advanceTime(speedy, 40).state.clockMinutes).toBe(420 + 50);
    expect(advanceTime(speedy, 40, { applyClockMutator: false }).state.clockMinutes).toBe(420 + 40);
  });
});

describe('Static hygiene scan of src/engine/ and src/platform/', () => {
  const listTsFiles = (dir: string): string[] =>
    readdirSync(dir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => join(dir, f));

  it('keeps src/engine/ pure (zero DOM, window, localStorage, Math.random, Date.now, new Date, globalThis, process, fetch, timers)', () => {
    const engineDir = resolve(process.cwd(), 'src/engine');
    const files = listTsFiles(engineDir);
    expect(files.length).toBeGreaterThanOrEqual(10);

    const stripComments = (source: string): string =>
      source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const forbidden =
      /\b(window|document|localStorage|sessionStorage|HTMLElement|CanvasRenderingContext2D|AudioContext|Math\.random|Date\.now|globalThis|process|requestAnimationFrame|setTimeout|setInterval)\b|\bfetch\s*\(|\bnew\s+Date\b/;
    for (const file of files) {
      let content = stripComments(readFileSync(file, 'utf8'));
      if (file.endsWith('shaniCoins.ts')) {
        // Allow pure UTC calendar day-count calculation new Date(Date.UTC(...)) in shaniCoins.ts
        content = content.replace(/new\s+Date\(\s*Date\.UTC\(/g, 'utcDays(');
      }
      expect(content, `Impure reference found in ${file}`).not.toMatch(forbidden);
    }
  });

  it('contains zero Dreamlo, plaintext URLs, DOM injection sinks, or forbidden host revive literals in src/engine/ & src/platform/', () => {
    const engineFiles = listTsFiles(resolve(process.cwd(), 'src/engine'));
    const platformFiles = listTsFiles(resolve(process.cwd(), 'src/platform'));
    const banned = new RegExp(
      ['dreamlo', 'http' + '://', 'innerHTML', ['player', 'Died'].join('')].join('|'),
      'i'
    );
    for (const file of [...engineFiles, ...platformFiles]) {
      const content = readFileSync(file, 'utf8');
      expect(content, `Banned pattern found in ${file}`).not.toMatch(banned);
    }
  });
});

describe('M1 Iteration 3 regression suite', () => {
  it('guards transferDistrict against prototype keys, game_over, and tiny maps', () => {
    const content = makeTestContent();
    const s = createInitialState('asher', 1);

    const protoRes = transferDistrict(s, 'constructor' as unknown as DistrictDef['id'], 10, 10, content);
    expect(protoRes.events[0]?.type).toBe('error');

    const over = { ...s, mode: 'game_over' as const };
    expect(transferDistrict(over, 'downtown', 50, 50, content).state).toBe(over);

    const tinyContent: ContentRegistry = {
      ...content,
      districts: {
        ...content.districts,
        downtown: { ...content.districts.downtown, width: 10, height: 10 }
      }
    };
    const tiny = transferDistrict(s, 'downtown', 999, -999, tinyContent);
    expect(tiny.state.district).toBe('downtown');
    expect(tiny.state.x).toBeGreaterThanOrEqual(0);
    expect(tiny.state.x).toBeLessThanOrEqual(10);
    expect(tiny.state.y).toBeGreaterThanOrEqual(0);
    expect(tiny.state.y).toBeLessThanOrEqual(10);
    expect(tiny.state.x).toBe(10);
    expect(tiny.state.y).toBe(0);
  });

  it('reverts maxEnergyBuffTimer cleanly for base maxEnergy < 100 (50 -> 70 -> 50, 80 -> 100 -> 80)', () => {
    for (const baseMax of [50, 80]) {
      const asher = {
        ...createInitialState('asher', 1),
        dollars: 300,
        maxEnergy: baseMax,
        energy: baseMax - 10
      };
      const bento = buyFuguMeal(asher, 'bento_box', createRng(1));
      expect(bento.state.maxEnergy).toBe(baseMax + 20);
      expect(bento.state.buffs.maxEnergyBuffAmount).toBe(20);
      const expired = advanceTime(bento.state, 240);
      expect(expired.state.maxEnergy).toBe(baseMax);
      expect(expired.state.energy).toBeLessThanOrEqual(baseMax);
      expect(expired.state.buffs.maxEnergyBuffAmount).toBe(0);
    }
  });

  it('blocks mutations during game_over while keeping recap/restart actions allowed', () => {
    const content = makeTestContent();
    const base = {
      ...createInitialState('asher', 1),
      mode: 'game_over' as const,
      skillPoints: 5,
      treehouse: { ...createInitialState('asher', 1).treehouse, evilHamburgerPart2Defeated: true },
      quests: {
        q_main_1: { questId: 'q_main_1', status: 'ready' as const, progress: { obj_stage: 1 } }
      },
      dailyBounties: [
        {
          id: 'b_1',
          title: 'Hoops',
          description: 'Play',
          dayGenerated: 1,
          progress: 1,
          target: 1,
          claimed: false,
          rewardDollars: 20,
          rewardXp: 20,
          actionType: 'minigame' as const
        }
      ]
    };

    expect(completeAct(base, 1).ok).toBe(false);
    expect(acceptQuest(base, 'q_main_1', content.quests).ok).toBe(false);
    expect(progressQuestObjective(base, 'q_main_1', 'obj_stage', 1, content.quests).ok).toBe(false);
    expect(turnInQuest(base, 'q_main_1', content.quests).ok).toBe(false);
    expect(refreshDailyBounties(base, content.dailyBounties, createRng(1))).toBe(base);
    expect(progressDailyBounty(base, { bountyId: 'b_1', amount: 1 }, content.dailyBounties).ok).toBe(false);
    expect(claimDailyBounty(base, 'b_1', '2026-12-29').ok).toBe(false);
    expect(reduce(base, { type: 'unlock_collectible', kind: 'postcard', id: 'pc_1' }, content, createRng(1)).state.collectibles).toEqual([]);
    expect(applyStatDelta(base, { dollars: 999 }).state).toBe(base);
    expect(unlockSkill(base, 'maker_1', content.skills).unlocked).toBe(false);
    expect(reduce(base, { type: 'interact', targetNpcId: 'mom' }, content, createRng(1)).state).toBe(base);
    expect(
      reduce(
        base,
        { type: 'set_companion', companion: { id: 'taj', name: 'Taj', remainingMinutes: 60, statGainBonus: 0.25, energyDiscount: 0.1 } },
        content,
        createRng(1)
      ).state
    ).toBe(base);
    expect(reduce(base, { type: 'set_flag', key: 'x', value: true }, content, createRng(1)).state).toBe(base);
    expect(reduce(base, { type: 'start_minigame', minigameId: 'basketball' }, content, createRng(1)).state).toBe(base);
    expect(reduce(base, { type: 'switch_sibling', sibling: 'elliot' }, content, createRng(1)).state).toBe(base);
    expect(reduce(base, { type: 'set_weather', weather: 'storm' }, content, createRng(1)).state).toBe(base);

    // Allowed recap / restart / cosmetic actions during game_over
    const granted = reduce(base, { type: 'grant_cosmetic', itemId: 'cosmetic_led_neon' }, content, createRng(1)).state;
    expect(granted.ownedCosmetics).toContain('cosmetic_led_neon');
    const equipped = reduce(granted, { type: 'equip_cosmetic', category: 'treehouse_led', itemId: 'cosmetic_led_neon' }, content, createRng(1)).state;
    expect(equipped.treehouse.ledTheme).toBe('cosmetic_led_neon');
    const coinRes = reduce(equipped, { type: 'apply_coin_event', event: { eventId: 'act_complete_1', amount: 40, reason: 'Act 1', category: 'act' } }, content, createRng(1));
    expect(coinRes.coinEvents.length).toBe(1);
    expect(reduce(coinRes.state, { type: 'check_achievements' }, content, createRng(1)).state.mode).toBe('game_over');
    expect(reduce(coinRes.state, { type: 'set_mode', mode: 'title' }, content, createRng(1)).state.mode).toBe('title');
    expect(reduce(coinRes.state, { type: 'start_ng_plus' }, content, createRng(1)).state.ngPlusLevel).toBe(1);
  });

  it('wires progress_daily_bounty and claim_daily_bounty through reduce() and enforces weekday church blackout', () => {
    const content = makeTestContent();
    let s = refreshDailyBounties(createInitialState('asher', 1), content.dailyBounties, createRng(2));
    const bId = s.dailyBounties[0]!.id;

    const prog = reduce(s, { type: 'progress_daily_bounty', bountyId: bId, amount: 1 }, content, createRng(2));
    expect(prog.state.dailyBounties[0]?.progress).toBe(1);

    const claimed = reduce(
      prog.state,
      { type: 'claim_daily_bounty', bountyId: bId, utcDate: '2026-12-29' },
      content,
      createRng(2)
    );
    expect(claimed.state.dailyBounties[0]?.claimed).toBe(true);
    expect(claimed.coinEvents[0]?.eventId).toBe(`daily_bounty_2026-12-29_${bId}`);

    // Weekday Church sleepover: true at low energy MUST trigger blackout instead of free heal
    const mondayLow = { ...createInitialState('asher', 1), day: 2, clockMinutes: 600, energy: 10 };
    const monRes = resolveChurchVisit(mondayLow, createRng(1), { sleepover: true });
    expect(monRes.state.daysBlackedOut).toBe(1);
    expect(monRes.state.energy).toBe(25);
  });

  it('normalizes complete_minigame IDs, guards null cues/rewards, blocks pollution/game_over & caps MAX_ITEM_STACK', () => {
    const content = makeTestContent();
    let s = createInitialState('asher', 1);

    // Empty/whitespace and pollution keys rejected
    for (const badId of ['', '   ', '__proto__', 'Constructor', 'prototype']) {
      const bad = reduce(
        s,
        {
          type: 'complete_minigame',
          result: { minigameId: badId, completed: true, score: 10, statRewards: {}, summaryText: 'bad', soundCues: [] }
        },
        content,
        createRng(1)
      );
      expect(bad.coinEvents).toEqual([]);
      expect(bad.events.some((e) => e.type === 'error')).toBe(true);
    }

    // Strict canonical allowlist rejects whitespace, control chars, and unknown IDs
    for (const rejectId of ['  basketball  ', 'basketball\n', 'fire_rescue_911', 'totally_fake_minigame', 'hockey', 'tennis']) {
      const rejStart = reduce(s, { type: 'start_minigame', minigameId: rejectId }, content, createRng(1));
      expect(rejStart.events[0]?.type, `start ${JSON.stringify(rejectId)}`).toBe('error');
      const rejComp = reduce(
        s,
        {
          type: 'complete_minigame',
          result: { minigameId: rejectId, completed: true, score: 10, statRewards: {}, summaryText: 'bad', soundCues: [] }
        },
        content,
        createRng(1)
      );
      expect(rejComp.coinEvents, `complete ${JSON.stringify(rejectId)}`).toEqual([]);
      expect(rejComp.events[0]?.type, `complete ${JSON.stringify(rejectId)}`).toBe('error');
    }

    // Case normalization on exact canonical ID prevents dupe SC; null soundCues & statRewards tolerated; MAX_ITEM_STACK clamped
    s = { ...s, inventory: { ...s.inventory, items: { dog_toy: 998 } } };
    const r1 = reduce(
      s,
      {
        type: 'complete_minigame',
        result: {
          minigameId: 'basketball',
          completed: true,
          score: 10,
          statRewards: null as unknown as Record<string, never>,
          itemsAwarded: { dog_toy: 10 },
          summaryText: 'Win!',
          soundCues: null as unknown as []
        }
      },
      content,
      createRng(1)
    );
    expect(r1.coinEvents.length).toBe(1);
    expect(r1.coinEvents[0]?.eventId).toBe('minigame_first_basketball');
    expect(r1.state.inventory.items.dog_toy).toBe(999);

    for (const dupId of ['basketball', 'BASKETBALL']) {
      const dup = reduce(
        r1.state,
        {
          type: 'complete_minigame',
          result: { minigameId: dupId, completed: true, score: 10, statRewards: {}, summaryText: 'Win', soundCues: [] }
        },
        content,
        createRng(1)
      );
      expect(dup.coinEvents).toEqual([]);
    }

    // Rejected on game_over
    const over = { ...r1.state, mode: 'game_over' as const };
    const overRes = reduce(
      over,
      {
        type: 'complete_minigame',
        result: { minigameId: 'dog_chase', completed: true, score: 10, statRewards: {}, summaryText: 'x', soundCues: [] }
      },
      content,
      createRng(1)
    );
    expect(overRes.coinEvents).toEqual([]);
    expect(overRes.events[0]?.type).toBe('error');
  });

  it('validates equip_cosmetic category, resets ledTheme on null, blocks set_flag pollution keys, and guards skills/upgrades', () => {
    const content = makeTestContent();
    let s = reduce(createInitialState('asher', 1), { type: 'grant_cosmetic', itemId: 'cosmetic_led_rgb' }, content, createRng(1)).state;

    // Invalid category rejected
    const badCat = reduce(
      s,
      { type: 'equip_cosmetic', category: 'weapon' as unknown as 'hat', itemId: null },
      content,
      createRng(1)
    );
    expect(badCat.events[0]?.type).toBe('error');
    expect((badCat.state.equippedCosmetics as Record<string, unknown>).weapon).toBeUndefined();

    // Equip & unequip LED resets ledTheme to default_warm
    s = reduce(s, { type: 'equip_cosmetic', category: 'treehouse_led', itemId: 'cosmetic_led_rgb' }, content, createRng(1)).state;
    expect(s.treehouse.ledTheme).toBe('cosmetic_led_rgb');
    s = reduce(s, { type: 'equip_cosmetic', category: 'treehouse_led', itemId: null }, content, createRng(1)).state;
    expect(s.treehouse.ledTheme).toBe('default_warm');

    // set_flag pollution keys rejected
    for (const k of ['__proto__', 'constructor', 'prototype']) {
      const flagRes = reduce(s, { type: 'set_flag', key: k, value: true }, content, createRng(1));
      expect(flagRes.events[0]?.type).toBe('error');
    }

    // unlockSkill rejects prototype-inherited key
    expect(unlockSkill({ ...s, skillPoints: 5 }, 'toString', content.skills).unlocked).toBe(false);

    // buyTreehouseUpgrade rejects bogus upgrade
    expect(buyTreehouseUpgrade({ ...s, dollars: 9999 }, 'bogus_upgrade' as unknown as 'couch').ok).toBe(false);
  });

  it('hardens economy (homeDepotStock, prices, filamentCost, stack caps, prank cue), dog toy, and quest/achievement sanitization', () => {
    const content = makeTestContent();
    const rich: ReturnType<typeof createInitialState> = {
      ...createInitialState('asher', 1),
      dollars: 10_000,
      inventory: {
        ...createInitialState('asher', 1).inventory,
        items: { dog_toy: 0.5, fd_mango_sticky_rice: 1 }
      }
    };

    // Fractional dog toy rejected
    expect(canUseDogToy(rich)).toBe(false);
    expect(useDogToy(rich).ok).toBe(false);

    // homeDepotStock overrides & bad price rejection (0.4, 0, -5)
    const hdContent: ContentRegistry = {
      ...content,
      items: {
        ...content.items,
        stock_food: { id: 'stock_food', name: 'Snack', category: 'food', price: 5, description: 'ok', homeDepotStock: true },
        blocked_mat: { id: 'blocked_mat', name: 'Hidden', category: 'material', price: 5, description: 'no', homeDepotStock: false },
        cheap_frac: { id: 'cheap_frac', name: 'Frac', category: 'material', price: 0.4, description: 'bad' },
        free_key: { id: 'free_key', name: 'Free', category: 'key', price: 0, description: 'bad', homeDepotStock: true },
        neg_item: { id: 'neg_item', name: 'Neg', category: 'material', price: -5, description: 'bad' }
      }
    };
    expect(buyHomeDepotCart(rich, { items: { stock_food: 1 } }, hdContent).ok).toBe(true);
    expect(buyHomeDepotCart(rich, { items: { blocked_mat: 1 } }, hdContent).ok).toBe(false);
    expect(buyHomeDepotCart(rich, { items: { cheap_frac: 1 } }, hdContent).ok).toBe(false);
    expect(buyHomeDepotCart(rich, { items: { free_key: 1 } }, hdContent).ok).toBe(false);
    expect(buyHomeDepotCart(rich, { items: { neg_item: 1 } }, hdContent).ok).toBe(false);

    // eatFreezeDriedMeal uses isPrankMeal sound cue even when def.isPrank is false
    const prankContent: ContentRegistry = {
      ...content,
      items: {
        ...content.items,
        fd_mango_sticky_rice: {
          ...content.items.fd_mango_sticky_rice!,
          isPrank: false
        }
      }
    };
    const mangoRes = eatFreezeDriedMeal(rich, 'fd_mango_sticky_rice', prankContent);
    expect(mangoRes.soundCues[0]?.id).toBe('fart_brass');

    // print3dBlueprint rejects negative/non-finite filamentCost and clamps reward to MAX_ITEM_STACK
    const bpContent: ContentRegistry = {
      ...content,
      blueprints: {
        bp_neg: {
          id: 'bp_neg', name: 'Neg', printer: 'X1C', filamentCost: -2, difficulty: 10,
          craftMinutes: 10, energyCost: 5, rewardItemId: 'dog_toy', rewardQuantity: 1, description: 'x'
        },
        bp_nan: {
          id: 'bp_nan', name: 'NaN', printer: 'X1C', filamentCost: Number.NaN, difficulty: 10,
          craftMinutes: 10, energyCost: 5, rewardItemId: 'dog_toy', rewardQuantity: 1, description: 'x'
        },
        bp_cap: {
          id: 'bp_cap', name: 'Cap', printer: 'X1C', filamentCost: 1, difficulty: 0,
          craftMinutes: 10, energyCost: 1, rewardItemId: 'dog_toy', rewardQuantity: 50, description: 'x'
        }
      }
    };
    expect(print3dBlueprint(rich, 'bp_neg', 100, createRng(1), bpContent).ok).toBe(false);
    expect(print3dBlueprint(rich, 'bp_nan', 100, createRng(1), bpContent).ok).toBe(false);
    const cappedPrint = print3dBlueprint(
      { ...rich, inventory: { ...rich.inventory, items: { dog_toy: 990 } }, printProgress: { bp_cap: 100 } },
      'bp_cap',
      100,
      createRng(1),
      bpContent
    );
    expect(cappedPrint.ok).toBe(true);
    expect(cappedPrint.state.inventory.items.dog_toy).toBe(999);

    // quests: turnInQuest rejects locked, hasOwnProperty, RangeError guard, MAX_ITEM_STACK clamp
    const dirtyQuests = {
      q_locked: {
        id: 'q_locked', title: 'Locked', description: 'x', act: 1 as const, kind: 'side' as const,
        objectives: [{ id: 'o1', description: 'Done', target: 1 }], rewards: { items: { dog_toy: 50 } }
      },
      '!!!': {
        id: '!!!', title: 'BadId', description: 'x', act: 1 as const, kind: 'side' as const,
        objectives: [{ id: 'o1', description: 'Done', target: 1 }], rewards: {}
      },
      q_cap: {
        id: 'q_cap', title: 'Cap', description: 'x', act: 1 as const, kind: 'side' as const,
        objectives: [{ id: 'o1', description: 'Done', target: 1 }], rewards: { items: { dog_toy: 50 } }
      }
    };
    const qState = {
      ...rich,
      inventory: { ...rich.inventory, items: { dog_toy: 990 } },
      quests: {
        q_locked: { questId: 'q_locked', status: 'locked' as const, progress: { o1: 1 } },
        '!!!': { questId: '!!!', status: 'ready' as const, progress: { o1: 1 } },
        q_cap: { questId: 'q_cap', status: 'ready' as const, progress: { o1: 1 } }
      }
    };
    expect(turnInQuest(qState, 'constructor', dirtyQuests).ok).toBe(false);
    expect(turnInQuest(qState, 'q_locked', dirtyQuests).ok).toBe(false);
    expect(turnInQuest(qState, '!!!', dirtyQuests).ok).toBe(false);
    const turnedCap = turnInQuest(qState, 'q_cap', dirtyQuests);
    expect(turnedCap.ok).toBe(true);
    expect(turnedCap.state.inventory.items.dog_toy).toBe(999);

    // unlockCollectible & checkAchievements guard RangeError on '!!!'
    expect(reduce(rich, { type: 'unlock_collectible', kind: 'postcard', id: '!!!' }, content, createRng(1)).state.collectibles).toEqual([]);
    const achRes = reduce(
      { ...rich, treehouse: { ...rich.treehouse, stage: 1 } },
      { type: 'check_achievements' },
      {
        ...content,
        achievements: [
          { id: '!!!', title: 'Bad', description: 'x', tier: 'bronze', conditionType: 'treehouse_stage', threshold: 1 },
          ...content.achievements
        ]
      },
      createRng(1)
    );
    expect(achRes.state.achievements).toEqual(['ach_stage_1']);
  });
});

describe('M1 Iteration 4 engine regression suite', () => {
  it('guards start/complete_minigame IDs and complete_minigame itemsAwarded inherited keys', () => {
    const content = makeTestContent();
    const s = createInitialState('asher', 1);

    for (const badId of ['!!!', '___', '', '__proto__', 'constructor']) {
      const startRes = reduce(s, { type: 'start_minigame', minigameId: badId }, content, createRng(1));
      expect(startRes.events[0]?.type).toBe('error');
      expect(startRes.state.mode).toBe('playing');

      const compRes = reduce(
        s,
        {
          type: 'complete_minigame',
          result: { minigameId: badId, completed: true, score: 10, statRewards: {}, summaryText: 'x', soundCues: [] }
        },
        content,
        createRng(1)
      );
      expect(compRes.events[0]?.type).toBe('error');
      expect(compRes.coinEvents).toEqual([]);
    }

    const awarded = reduce(
      s,
      {
        type: 'complete_minigame',
        result: {
          minigameId: 'basketball',
          completed: true,
          score: 5,
          statRewards: {},
          itemsAwarded: { toString: 2, valueOf: 3 },
          summaryText: 'ok',
          soundCues: []
        }
      },
      content,
      createRng(1)
    );
    expect(Object.prototype.hasOwnProperty.call(awarded.state.inventory.items, 'toString')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(awarded.state.inventory.items, 'valueOf')).toBe(false);
  });

  it('guards turnInQuest, acceptQuest, print3dBlueprint, rateBurgerSpot, eatFreezeDriedMeal, and combat rewardFlag', () => {
    const content = makeTestContent();
    const s = createInitialState('asher', 1);

    // turnInQuest rewards.items.toString & rewards.flag.__proto__ + acceptQuest prereq/itemId
    const qDefs = {
      q_evil: {
        id: 'q_evil',
        title: 'Evil',
        description: 'x',
        act: 1 as const,
        kind: 'side' as const,
        prerequisiteQuestId: 'toString',
        objectives: [{ id: 'o1', description: 'Check', target: 1, itemId: 'toString' }],
        rewards: { items: { toString: 2 }, flag: '__proto__' }
      },
      q_ready: {
        id: 'q_ready',
        title: 'Ready',
        description: 'x',
        act: 1 as const,
        kind: 'side' as const,
        objectives: [{ id: 'o1', description: 'Done', target: 1 }],
        rewards: { items: { toString: 2 }, flag: '__proto__' }
      }
    };
    expect(acceptQuest(s, 'q_evil', qDefs).ok).toBe(false);
    const qState = { ...s, quests: { q_ready: { questId: 'q_ready', status: 'ready' as const, progress: { o1: 1 } } } };
    const turned = turnInQuest(qState, 'q_ready', qDefs);
    expect(turned.ok).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(turned.state.inventory.items, 'toString')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(turned.state.flags, '__proto__')).toBe(false);

    // print3dBlueprint rewardItemId:'toString', flagOnComplete:'__proto__', NaN material, materialKey:'toString' with cost 0
    const bpContent: ContentRegistry = {
      ...content,
      blueprints: {
        bp_to_str: {
          id: 'bp_to_str',
          name: 'Str',
          printer: 'X1C',
          filamentCost: 0,
          materialKey: 'toString',
          difficulty: 0,
          craftMinutes: 10,
          energyCost: 1,
          rewardItemId: 'toString',
          rewardQuantity: 3,
          flagOnComplete: '__proto__',
          description: 'x'
        }
      }
    };
    const printed = print3dBlueprint(
      { ...s, printProgress: { bp_to_str: 100 } },
      'bp_to_str',
      100,
      createRng(1),
      bpContent
    );
    expect(printed.ok).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(printed.state.inventory.items, 'toString')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(printed.state.inventory.materials, 'toString')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(printed.state.flags, '__proto__')).toBe(false);

    const rewardProtoContent: ContentRegistry = {
      ...content,
      blueprints: {
        bp_reward_str: {
          id: 'bp_reward_str',
          name: 'Reward Str',
          printer: 'X1C',
          filamentCost: 0,
          materialKey: 'filament',
          difficulty: 0,
          craftMinutes: 10,
          energyCost: 1,
          rewardItemId: 'toString',
          rewardQuantity: 3,
          flagOnComplete: '__proto__',
          description: 'x'
        }
      }
    };
    const printedReward = print3dBlueprint(
      { ...s, printProgress: { bp_reward_str: 100 } },
      'bp_reward_str',
      100,
      createRng(1),
      rewardProtoContent
    );
    expect(printedReward.ok).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(printedReward.state.inventory.items, 'toString')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(printedReward.state.flags, '__proto__')).toBe(false);

    const nanMat = print3dBlueprint(
      { ...s, inventory: { ...s.inventory, materials: { filament: Number.NaN } } },
      'bp_dog_toy',
      100,
      createRng(1),
      content
    );
    expect(nanMat.ok).toBe(false);

    // rateBurgerSpot rejects __proto__ and ___
    for (const badSpot of ['__proto__', '___', '_____']) {
      expect(
        rateBurgerSpot(s, {
          spotId: badSpot,
          spotName: 'Bad',
          category: 'burger',
          rating: 5,
          note: 'x'
        }).ok
      ).toBe(false);
    }

    // eatFreezeDriedMeal rejects fractional 0.5 and inherited 'toString'
    const fracMeal = { ...s, inventory: { ...s.inventory, items: { fd_spaghetti: 0.5 } } };
    expect(eatFreezeDriedMeal(fracMeal, 'fd_spaghetti', content).ok).toBe(false);
    expect(
      eatFreezeDriedMeal(s, 'toString', {
        items: { toString: { id: 'toString', name: 'T', category: 'freeze_dried' as const, price: 1, description: 'x' } }
      }).ok
    ).toBe(false);

    // combat rewardFlag: '__proto__' guarded on direct KO and burn KO
    const combatContent: ContentRegistry = {
      ...content,
      moves: {
        m_nuke: {
          id: 'm_nuke',
          name: 'Nuke',
          description: 'Big',
          element: 'tech',
          category: 'physical',
          power: 500,
          energyCost: 0,
          accuracy: 1
        },
        m_weak_burn: {
          id: 'm_weak_burn',
          name: 'Burn',
          description: 'Burn',
          element: 'fire',
          category: 'special',
          power: 1,
          energyCost: 0,
          accuracy: 1,
          statusEffect: 'burn',
          statusChance: 1,
          statusTurns: 2
        }
      },
      enemies: {
        e_proto: {
          id: 'e_proto',
          name: 'Proto',
          title: 'Bug',
          element: 'burger',
          isBoss: false,
          maxHp: 20,
          attack: 1,
          special: 1,
          defense: 1,
          speed: 1,
          moveIds: [],
          rewardDollars: 10,
          rewardXp: 10,
          rewardFun: 5,
          rewardFlag: '__proto__',
          description: 'Test enemy'
        }
      }
    };
    const b1 = startBattle(s, 'e_proto', combatContent, createRng(1));
    const directKo = applyBattleAction(b1.state, { kind: 'move', moveId: 'm_nuke', timing: 'perfect' }, combatContent, createRng(1));
    expect(directKo.state.activeBattle?.status).toBe('victory');
    expect(Object.prototype.hasOwnProperty.call(directKo.state.flags, '__proto__')).toBe(false);

    const b2 = startBattle(s, 'e_proto', combatContent, createRng(1));
    const lowEnemy = {
      ...b2.state,
      activeBattle: {
        ...b2.state.activeBattle!,
        enemy: {
          ...b2.state.activeBattle!.enemy,
          hp: 1,
          statuses: [{ id: 'burn' as const, turns: 2 }]
        }
      }
    };
    const burnKo = applyBattleAction(lowEnemy, { kind: 'defend' }, combatContent, createRng(1));
    expect(burnKo.state.activeBattle?.status).toBe('victory');
    expect(Object.prototype.hasOwnProperty.call(burnKo.state.flags, '__proto__')).toBe(false);
  });

  it('prevents game_over leaks, guards corrupt district in move/interact, validates populated cosmetics, and handles Object.create(null) safely', () => {
    const content = makeTestContent();
    const over = {
      ...createInitialState('asher', 1),
      mode: 'game_over' as const,
      treehouse: { ...createInitialState('asher', 1).treehouse, stage: 1 },
      quests: {
        q_main_1: { questId: 'q_main_1', status: 'active' as const, progress: { obj_stage: 0 } }
      },
      activeMinigame: { id: 'basketball', startedAtMinute: 420 },
      activeBattle: { status: 'victory' as const } as unknown as ReturnType<typeof createInitialState>['activeBattle']
    };

    // finalizeResult skips syncQuestObjectivesFromState on game_over
    const checkOver = reduce(over, { type: 'check_achievements' }, content, createRng(1));
    expect(checkOver.state.quests.q_main_1?.progress.obj_stage).toBe(0);
    expect(checkOver.state.quests.q_main_1?.status).toBe('active');

    for (const action of [
      { type: 'refresh_daily_bounties' as const },
      { type: 'finish_battle' as const },
      { type: 'cancel_minigame' as const }
    ]) {
      const res = reduce(over, action, content, createRng(1));
      expect(res.state).toBe(over);
      expect(res.events).toEqual([]);
    }

    // Corrupt state.district = 'toString' does not throw in move or interact
    const corruptDistrict = { ...createInitialState('asher', 1), district: 'toString' as unknown as DistrictDef['id'] };
    expect(reduce(corruptDistrict, { type: 'move', dx: 1, dy: 0, dt: 0.1 }, content, createRng(1)).events[0]?.type).toBe('error');
    expect(reduce(corruptDistrict, { type: 'interact' }, content, createRng(1)).events[0]?.type).toBe('error');

    // Populated content.cosmetics validates grant_cosmetic existence & equip_cosmetic category match
    const cosmContent: ContentRegistry = {
      ...content,
      cosmetics: [
        {
          id: 'cosmetic_real_hat',
          name: 'Real Hat',
          category: 'hat',
          price: 10,
          description: 'Hat',
          previewToken: 'hat_real',
          gameplayEffect: null
        }
      ]
    };
    const s = createInitialState('asher', 1);
    expect(reduce(s, { type: 'grant_cosmetic', itemId: 'cosmetic_unknown' }, cosmContent, createRng(1)).events[0]?.type).toBe('error');
    const owned = reduce(s, { type: 'grant_cosmetic', itemId: 'cosmetic_real_hat' }, cosmContent, createRng(1)).state;
    expect(owned.ownedCosmetics).toContain('cosmetic_real_hat');
    const wrongCat = reduce(
      owned,
      { type: 'equip_cosmetic', category: 'outfit', itemId: 'cosmetic_real_hat' },
      cosmContent,
      createRng(1)
    );
    expect(wrongCat.events[0]?.type).toBe('error');
    expect(wrongCat.state.equippedCosmetics.outfit).toBeUndefined();

    // Object.create(null) stringification safety across engine reducers & helpers
    const nullObj = Object.create(null) as unknown;
    expect(() => reduce(s, { type: 'set_flag', key: 'ok', value: nullObj as unknown as boolean }, content, createRng(1))).not.toThrow();
    expect(() => reduce(s, { type: 'grant_cosmetic', itemId: nullObj as unknown as string }, content, createRng(1))).not.toThrow();
    expect(() => reduce(s, { type: 'equip_cosmetic', category: nullObj as unknown as 'hat', itemId: null }, content, createRng(1))).not.toThrow();
    expect(() => reduce(s, { type: 'equip_cosmetic', category: 'hat', itemId: nullObj as unknown as string }, content, createRng(1))).not.toThrow();
    expect(() => transferDistrict(s, nullObj as unknown as DistrictDef['id'], 0, 0, content)).not.toThrow();
    expect(() => buyTreehouseUpgrade(s, nullObj as unknown as 'couch')).not.toThrow();
  });

  it('hardens Iteration 5 pollution keys, safeDescribeValue across modules, game_over achievements, world clamps, and validateGameState equippedCosmetics', () => {
    const content = makeTestContent();
    const s = createInitialState('asher', 1);
    const nullObj = Object.create(null) as unknown;

    // Implicit finalizeResult skips checkAchievements on game_over; explicit check_achievements still runs
    const contentWithAch: ContentRegistry = {
      ...content,
      achievements: [
        {
          id: 'ach_over_test',
          title: 'Stage 1',
          description: 'Build stage 1',
          tier: 'bronze',
          conditionType: 'treehouse_stage',
          threshold: 1
        }
      ]
    };
    const overReady = {
      ...s,
      mode: 'game_over' as const,
      treehouse: { ...s.treehouse, stage: 1 }
    };
    const rejectedOver = reduce(overReady, { type: 'sleep' }, contentWithAch, createRng(1));
    expect(rejectedOver.state.achievements).toEqual([]);
    expect(rejectedOver.coinEvents).toEqual([]);
    const explicitOver = reduce(overReady, { type: 'check_achievements' }, contentWithAch, createRng(1));
    expect(explicitOver.state.achievements).toContain('ach_over_test');
    expect(explicitOver.coinEvents.length).toBe(1);

    // complete_minigame rejects hasOwnProperty as unlockedFlag and item key
    const hgRes = reduce(
      s,
      {
        type: 'complete_minigame',
        result: {
          minigameId: 'basketball',
          completed: true,
          score: 5,
          statRewards: {},
          itemsAwarded: { hasOwnProperty: 2 },
          unlockedFlag: 'hasOwnProperty',
          summaryText: 'ok',
          soundCues: []
        }
      },
      content,
      createRng(1)
    );
    expect(Object.prototype.hasOwnProperty.call(hgRes.state.inventory.items, 'hasOwnProperty')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hgRes.state.flags, 'hasOwnProperty')).toBe(false);

    // Object.create(null) safe across quests, economy, world, stats
    expect(() => acceptQuest(s, nullObj as unknown as string, content.quests)).not.toThrow();
    expect(() => progressQuestObjective(s, nullObj as unknown as string, 'o1', 1, content.quests)).not.toThrow();
    expect(() => turnInQuest(s, nullObj as unknown as string, content.quests)).not.toThrow();
    expect(() => progressDailyBounty(s, { bountyId: nullObj as unknown as string, amount: 1 }, content.dailyBounties)).not.toThrow();
    expect(() => claimDailyBounty(s, nullObj as unknown as string)).not.toThrow();
    expect(() => buyFuguMeal(s, nullObj as unknown as string, createRng(1))).not.toThrow();
    expect(() => print3dBlueprint(s, nullObj as unknown as string, 70, createRng(1), content)).not.toThrow();
    expect(() => fastTravel(s, nullObj as unknown as string, content)).not.toThrow();
    expect(() => resolveDogEncounter(s, nullObj as unknown as 'beignet', 'caught')).not.toThrow();
    expect(() => resolveDogEncounter(s, nullObj as unknown as 'beignet', 'escaped')).not.toThrow();
    expect(() => unlockSkill(s, nullObj as unknown as string, content.skills)).not.toThrow();
    expect(() =>
      buyHomeDepotCart(
        { ...s, dollars: 500 },
        { items: { toString: 1 } },
        content
      )
    ).not.toThrow();
    expect(
      buyHomeDepotCart(
        { ...s, dollars: 500 },
        { items: { toString: 1 } },
        content
      ).ok
    ).toBe(false);

    // Inherited flag 'toString' does NOT unlock achievement, exit, or fastTravel pin
    const achWithProtoFlag: ContentRegistry = {
      ...content,
      achievements: [
        {
          id: 'ach_proto_flag',
          title: 'Proto',
          description: 'No',
          tier: 'bronze',
          conditionType: 'flag',
          conditionKey: 'toString',
          threshold: 1
        }
      ]
    };
    expect(reduce(s, { type: 'check_achievements' }, achWithProtoFlag, createRng(1)).state.achievements).toEqual([]);
    const exitDistrict: DistrictDef = {
      ...content.districts.home,
      exits: [
        {
          id: 'e_proto',
          fromDistrict: 'home',
          toDistrict: 'downtown',
          bounds: { x: 0, y: 0, w: 500, h: 500 },
          spawnX: 100,
          spawnY: 100,
          label: 'Proto Exit',
          requiredFlag: 'toString'
        }
      ]
    };
    expect(checkDistrictExits(s, exitDistrict)).toBeNull();
    const protoPinContent: ContentRegistry = {
      ...content,
      fastTravelPins: [
        {
          id: 'pin_proto',
          name: 'Proto Pin',
          district: 'home',
          x: 100,
          y: 100,
          unlockedByFlag: 'toString'
        }
      ]
    };
    expect(fastTravel(s, 'pin_proto', protoPinContent).traveled).toBe(false);

    // Narrow district clamp in movePlayer and NaN spawnX/spawnY fallback to 0 in transferDistrict
    const narrowDistrict: DistrictDef = {
      ...content.districts.home,
      width: 10,
      height: 10,
      spawnX: Number.NaN,
      spawnY: Number.NaN,
      zones: []
    };
    const movedNarrow = movePlayer({ ...s, x: 5, y: 5 }, 1, 1, 0.1, narrowDistrict);
    expect(movedNarrow.x).toBeGreaterThanOrEqual(0);
    expect(movedNarrow.x).toBeLessThanOrEqual(10);
    expect(movedNarrow.y).toBeGreaterThanOrEqual(0);
    expect(movedNarrow.y).toBeLessThanOrEqual(10);
    const nanSpawn = transferDistrict(s, 'home', Number.NaN, Number.NaN, {
      districts: { ...content.districts, home: narrowDistrict }
    });
    expect(Number.isFinite(nanSpawn.state.x)).toBe(true);
    expect(Number.isFinite(nanSpawn.state.y)).toBe(true);
    expect(nanSpawn.state.x).toBe(0);
    expect(nanSpawn.state.y).toBe(0);

    // validateGameState checks equippedCosmetics category, ID, and ownership
    expect(validateGameState({ ...s, equippedCosmetics: { fake_cat: 'cosmetic_hat' } }).valid).toBe(false);
    expect(validateGameState({ ...s, equippedCosmetics: { hat: 'revive_item' } }).valid).toBe(false);
    expect(validateGameState({ ...s, equippedCosmetics: { hat: 'cosmetic_unowned' } }).valid).toBe(false);
    expect(
      validateGameState({
        ...s,
        ownedCosmetics: ['cosmetic_owned_hat'],
        equippedCosmetics: { hat: 'cosmetic_owned_hat' }
      }).valid
    ).toBe(true);
  });

  it('handles null-proto dogId on distracted outcome and rejects prototype-key minigameIds case-insensitively (Iter 6)', () => {
    const content = makeTestContent();
    const s = createInitialState('asher', 1);
    const withToy = {
      ...s,
      inventory: { ...s.inventory, items: { ...s.inventory.items, dog_toy: 1 } }
    };
    const nullObj = Object.create(null) as unknown as string;

    const dogRes = resolveDogEncounter(withToy, nullObj, 'distracted');
    expect(dogRes.ok).toBe(true);
    expect(dogRes.events[0]?.message).toContain('[object Object]');
    expect(dogRes.events[0]?.data?.dogId).toBe('[object Object]');

    for (const badId of [
      'toString',
      'TOSTRING',
      'tostring',
      'valueOf',
      'ValueOf',
      'hasOwnProperty',
      'HASOWNPROPERTY',
      '__proto__',
      'constructor',
      'prototype'
    ]) {
      const startRes = reduce(s, { type: 'start_minigame', minigameId: badId }, content, createRng(1));
      expect(startRes.events[0]?.type, `start_minigame ${badId}`).toBe('error');
      const completeRes = reduce(
        s,
        {
          type: 'complete_minigame',
          result: {
            minigameId: badId,
            completed: true,
            score: 10,
            statRewards: {},
            summaryText: 'Test',
            soundCues: []
          }
        },
        content,
        createRng(1)
      );
      expect(completeRes.events[0]?.type, `complete_minigame ${badId}`).toBe('error');
    }
  });

  it('covers M2-1 filament/material routing, M2-5 canonical foodSpots, M2-6 funBonus, M2-7b study bounty, M4-3/M4-4 NaN guards', () => {
    const base = makeTestContent();
    const hdItems = {
      ...base.items,
      nails: { id: 'nails', name: 'Nails', category: 'material' as const, price: 2, description: 'Nails', homeDepotStock: true },
      screws: { id: 'screws', name: 'Screws', category: 'material' as const, price: 2, description: 'Screws', homeDepotStock: true },
      lumber: { id: 'lumber', name: 'Lumber', category: 'material' as const, price: 6, description: 'Lumber', homeDepotStock: true },
      filament: { id: 'filament', name: 'Filament', category: 'material' as const, price: 12, description: 'Spool', homeDepotStock: true }
    };

    // M2-1: filament routes to inventory.materials; core materials in cart.items route to top-level counters
    const rich = { ...createInitialState('elliot', 1), dollars: 5000 };
    const bought = buyHomeDepotCart(
      rich,
      { nails: 2, screws: 1, lumber: 1, items: { nails: 3, screws: 2, lumber: 1, filament: 10 } },
      { items: hdItems }
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.inventory.nails).toBe(5);
    expect(bought.state.inventory.screws).toBe(3);
    expect(bought.state.inventory.lumber).toBe(2);
    expect(bought.state.inventory.materials.filament).toBe(30); // initial 20 + 10
    expect(bought.state.inventory.items.filament).toBeUndefined();
    expect(bought.state.inventory.items.nails).toBeUndefined();

    // Combined top-level + cart.items cap enforcement
    const nearCap = {
      ...rich,
      inventory: { ...rich.inventory, nails: MAX_MATERIAL_QTY - 3, materials: { filament: MAX_MATERIAL_QTY - 2 } }
    };
    expect(buyHomeDepotCart(nearCap, { nails: 2, items: { nails: 2 } }, { items: hdItems }).ok).toBe(false);
    expect(buyHomeDepotCart(nearCap, { items: { filament: 3 } }, { items: hdItems }).ok).toBe(false);

    // Buying filament enables print3dBlueprint across 10 blueprints
    const tenBps = Array.from({ length: 10 }, (_, idx) => ({
      id: `bp_test_${idx}`,
      name: `Print ${idx}`,
      description: 'Test',
      printer: (idx % 2 === 0 ? 'X1C' : 'A1 mini') as 'X1C' | 'A1 mini',
      filamentCost: 3,
      difficulty: 10,
      craftMinutes: 15,
      energyCost: 1,
      rewardItemId: `item_print_${idx}`,
      rewardQuantity: 1
    }));
    const bpMap = Object.fromEntries(tenBps.map((bp) => [bp.id, bp]));
    const withMoreFilament = buyHomeDepotCart(
      { ...createInitialState('elliot', 1), dollars: 5000, energy: 200, maxEnergy: 200, inventory: { ...createInitialState('elliot', 1).inventory, materials: { filament: 0 } } },
      { items: { filament: 30 } },
      { items: hdItems }
    ).state;
    let bpState = withMoreFilament;
    for (const bp of tenBps) {
      bpState = { ...bpState, printProgress: { ...bpState.printProgress, [bp.id]: 100 } };
      const printed = print3dBlueprint(bpState, bp.id, 90, createRng(1), { blueprints: bpMap, skills: {} });
      expect(printed.ok, bp.id).toBe(true);
      bpState = printed.state;
    }
    expect(bpState.printsCompleted.length).toBe(10);

    // M2-5: canonical foodSpots replaces spoofed name/category
    const spoofed = rateBurgerSpot(
      createInitialState('asher', 1),
      { spotId: 'moxie_burger', spotName: 'Spoofed Name', category: 'trail', rating: 5, note: 'yum' },
      { foodSpots: { moxie_burger: { id: 'moxie_burger', name: 'Moxie Burger', category: 'burger' } } }
    );
    expect(spoofed.ok).toBe(true);
    expect(spoofed.state.foodRatings[0]?.spotName).toBe('Moxie Burger');
    expect(spoofed.state.foodRatings[0]?.category).toBe('burger');
    expect(spoofed.events[spoofed.events.length - 1]?.message).toContain('Moxie Burger');
    expect(spoofed.dialogRequests[0]?.speaker).toBe('Moxie Burger');

    // M2-6: getSkillCombatBonuses sums funBonus and ignores non-finite values
    const bonusSkills = {
      com_a: { id: 'com_a', name: 'A', description: 'a', tree: 'comedy' as const, tier: 1 as const, cost: 1, funBonus: 6 },
      com_b: { id: 'com_b', name: 'B', description: 'b', tree: 'comedy' as const, tier: 2 as const, cost: 1, funBonus: 10 },
      com_bad: { id: 'com_bad', name: 'Bad', description: 'bad', tree: 'comedy' as const, tier: 1 as const, cost: 1, funBonus: Number.NaN }
    };
    const bonuses = getSkillCombatBonuses(['com_a', 'com_b', 'com_bad'], bonusSkills);
    expect(bonuses.funBonus).toBe(16);

    // M2-7b: positive intel stat_delta auto-progresses 'study' daily bounty
    const studyContent: ContentRegistry = {
      ...base,
      dailyBounties: [
        { id: 'bounty_study', title: 'Study', description: 'Study once', target: 1, rewardDollars: 25, rewardXp: 30, actionType: 'study' }
      ]
    };
    const withBounty = {
      ...createInitialState('asher', 1),
      dailyBounties: [
        { id: 'bounty_study', title: 'Study', description: 'Study once', dayGenerated: 1, progress: 0, target: 1, claimed: false, rewardDollars: 25, rewardXp: 30, actionType: 'study' as const }
      ]
    };
    const studied = reduce(withBounty, { type: 'stat_delta', delta: { intel: 2 } }, studyContent, createRng(1));
    expect(studied.state.dailyBounties[0]?.progress).toBe(1);
    const negIntel = reduce(withBounty, { type: 'stat_delta', delta: { intel: -1 } }, studyContent, createRng(1));
    expect(negIntel.state.dailyBounties[0]?.progress).toBe(0);

    // E2E-Save: exportSave emits top-level version matching SAVE_SCHEMA_VERSION alongside schemaVersion
    const saved = exportSave(createInitialState('asher', 1), 'slot_1');
    expect(saved.ok).toBe(true);
    const parsedSave = JSON.parse(saved.data!) as { version?: number; schemaVersion?: number };
    expect(parsedSave.version).toBe(SAVE_SCHEMA_VERSION);
    expect(parsedSave.schemaVersion).toBe(SAVE_SCHEMA_VERSION);

    // M4-3: NaN dogToyCooldownMinutes rejected cleanly by consumeDogToy
    const nanToyState = {
      ...createInitialState('asher', 1),
      inventory: { ...createInitialState('asher', 1).inventory, items: { dog_toy: 1 } },
      buffs: { ...createInitialState('asher', 1).buffs, dogToyCooldownMinutes: Number.NaN }
    };
    const nanToyRes = consumeDogToy(nanToyState, 'beignet');
    expect(nanToyRes.ok).toBe(false);
    expect(nanToyRes.soundCues).toEqual([{ id: 'ui_deny' }]);
    expect(nanToyRes.state.inventory.items.dog_toy).toBe(1);

    // M4-4: NaN crafting and pity produce valid finite odds in [50, 99]
    const nanOddsState = {
      ...createInitialState('elliot', 1),
      crafting: Number.NaN,
      printProgress: { bp_dog_toy: Number.NaN }
    };
    const odds = get3dPrintSuccessChance(nanOddsState, base.blueprints.bp_dog_toy!, Number.NaN, base.skills);
    expect(Number.isFinite(odds)).toBe(true);
    expect(odds).toBeGreaterThanOrEqual(50);
    expect(odds).toBeLessThanOrEqual(99);
  });

  it('hardens economy NaN/double-channel/pity, dog toy -Infinity, and save version validation (M5A-Fix)', () => {
    const content = makeTestContent();
    const hdItems = {
      ...content.items,
      nails: { id: 'nails', name: 'Box of Nails', category: 'material' as const, price: 2, description: 'Nails', homeDepotStock: true },
      screws: { id: 'screws', name: 'Box of Screws', category: 'material' as const, price: 2, description: 'Screws', homeDepotStock: true },
      lumber: { id: 'lumber', name: 'Lumber Plank', category: 'material' as const, price: 6, description: 'Lumber', homeDepotStock: true },
      filament: { id: 'filament', name: 'PLA Filament', category: 'material' as const, price: 15, description: 'Filament', homeDepotStock: true }
    };
    const rich = { ...createInitialState('asher', 1), dollars: 10000 };

    // Double-channel Home Depot cart cap enforcement (MAX_CART_QTY)
    const doubleNails = buyHomeDepotCart(
      rich,
      { nails: MAX_CART_QTY, items: { nails: MAX_CART_QTY } },
      { items: hdItems }
    );
    expect(doubleNails.ok).toBe(false);
    expect(doubleNails.soundCues).toEqual([{ id: 'ui_deny' }]);
    expect(doubleNails.state.inventory.nails).toBe(0);
    expect(doubleNails.state.dollars).toBe(10000);

    const doubleScrews = buyHomeDepotCart(rich, { screws: 500, items: { screws: 500 } }, { items: hdItems });
    expect(doubleScrews.ok).toBe(false);
    expect(doubleScrews.soundCues).toEqual([{ id: 'ui_deny' }]);

    const doubleLumber = buyHomeDepotCart(rich, { lumber: 500, items: { lumber: 500 } }, { items: hdItems });
    expect(doubleLumber.ok).toBe(false);
    expect(doubleLumber.soundCues).toEqual([{ id: 'ui_deny' }]);

    const exactEdge = buyHomeDepotCart(rich, { nails: 500, items: { nails: 499 } }, { items: hdItems });
    expect(exactEdge.ok).toBe(true);
    expect(exactEdge.state.inventory.nails).toBe(MAX_CART_QTY);

    // Non-finite dollars denied in buyHomeDepotCart, buyFuguMeal, and buyTreehouseUpgrade
    for (const badDollars of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const badMoney = { ...rich, dollars: badDollars };

      const hdRes = buyHomeDepotCart(badMoney, { items: { filament: 5 } }, { items: hdItems });
      expect(hdRes.ok).toBe(false);
      expect(hdRes.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(hdRes.state.inventory.materials.filament).toBe(20);

      const fuguRes = buyFuguMeal(badMoney, 'bento_box', createRng(1));
      expect(fuguRes.ok).toBe(false);
      expect(fuguRes.soundCues).toEqual([{ id: 'ui_deny' }]);

      const stage10 = { ...badMoney, treehouse: { ...badMoney.treehouse, stage: 10 } };
      const upgRes = buyTreehouseUpgrade(stage10, 'couch');
      expect(upgRes.ok).toBe(false);
      expect(upgRes.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(upgRes.state.treehouse.hasCouch).toBe(false);
    }

    // Non-finite materials denied in upgradeTreehouseStage
    for (const mat of ['nails', 'screws', 'lumber'] as const) {
      const badMatState = {
        ...rich,
        inventory: {
          ...rich.inventory,
          nails: 100,
          screws: 100,
          lumber: 100,
          [mat]: Number.NaN
        }
      };
      const stRes = upgradeTreehouseStage(badMatState);
      expect(stRes.ok, mat).toBe(false);
      expect(stRes.soundCues, mat).toEqual([{ id: 'ui_deny' }]);
      expect(stRes.state.treehouse.stage, mat).toBe(0);
    }

    // print3dBlueprint sanitizes NaN and negative pity on failure
    const findFailSeed = (basePity: number): number => {
      const s = { ...createInitialState('elliot', 1), printProgress: { bp_dog_toy: basePity } };
      for (let seed = 1; seed <= 200; seed += 1) {
        if (!print3dBlueprint(s, 'bp_dog_toy', 0, createRng(seed), content).ok) return seed;
      }
      throw new Error('Could not find failing seed for bp_dog_toy');
    };
    const nanPitySeed = findFailSeed(Number.NaN);
    const nanPityRes = print3dBlueprint(
      { ...createInitialState('elliot', 1), printProgress: { bp_dog_toy: Number.NaN } },
      'bp_dog_toy',
      0,
      createRng(nanPitySeed),
      content
    );
    expect(nanPityRes.ok).toBe(false);
    expect(nanPityRes.state.printProgress.bp_dog_toy).toBe(50);

    const negPitySeed = findFailSeed(-5);
    const negPityRes = print3dBlueprint(
      { ...createInitialState('elliot', 1), printProgress: { bp_dog_toy: -5 } },
      'bp_dog_toy',
      0,
      createRng(negPitySeed),
      content
    );
    expect(negPityRes.ok).toBe(false);
    expect(negPityRes.state.printProgress.bp_dog_toy).toBe(50);

    // canUseDogToy matches consumeDogToy on -Infinity, NaN, and Infinity
    for (const badCd of [Number.NEGATIVE_INFINITY, Number.NaN, Number.POSITIVE_INFINITY]) {
      const s = {
        ...createInitialState('asher', 1),
        inventory: { ...createInitialState('asher', 1).inventory, items: { dog_toy: 2 } },
        buffs: { ...createInitialState('asher', 1).buffs, dogToyCooldownMinutes: badCd }
      };
      expect(canUseDogToy(s), String(badCd)).toBe(false);
      expect(consumeDogToy(s, 'beignet').ok, String(badCd)).toBe(false);
    }

    // importSave validates optional parsed.version while keeping version-less envelopes and legacy v0 working
    const exported = exportSave(createInitialState('asher', 1), 'slot_1');
    expect(exported.ok).toBe(true);
    const parsed = JSON.parse(exported.data!) as Record<string, unknown>;

    for (const badVer of [99, 0, -1, 1.5, '1', null]) {
      const badEnv = importSave(JSON.stringify({ ...parsed, version: badVer, schemaVersion: 1 }));
      expect(badEnv.ok, String(badVer)).toBe(false);
      expect(badEnv.errorCode, String(badVer)).toBe('UNSUPPORTED_SCHEMA');
    }

    const withoutVersion = { ...parsed };
    delete withoutVersion.version;
    expect(importSave(JSON.stringify(withoutVersion)).ok).toBe(true);

    const legacyV0 = importSave(JSON.stringify({ character: 'asher', day: 2, dollars: 75 }));
    expect(legacyV0.ok).toBe(true);
    expect(legacyV0.data?.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
  });

  it('omits completedDay own-property on imported quests unless it is a finite number', () => {
    const base = createInitialState('elliot', 42);
    const makeQuestSave = (quests: Record<string, unknown>) => {
      const stateWithQuests = { ...base, quests };
      const exp = exportSave(stateWithQuests as typeof base, 'slot_1');
      expect(exp.ok).toBe(true);
      return importSave(exp.data!);
    };

    const res = makeQuestSave({
      q_active: { questId: 'q_active', status: 'active', progress: { a: 0 } },
      q_null: { questId: 'q_null', status: 'active', progress: {}, completedDay: null },
      q_str: { questId: 'q_str', status: 'active', progress: {}, completedDay: '3' },
      q_done: { questId: 'q_done', status: 'completed', progress: { a: 1 }, completedDay: 5 }
    });
    expect(res.ok).toBe(true);
    const importedQuests = res.data!.state.quests;
    expect(Object.prototype.hasOwnProperty.call(importedQuests.q_active!, 'completedDay')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(importedQuests.q_null!, 'completedDay')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(importedQuests.q_str!, 'completedDay')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(importedQuests.q_done!, 'completedDay')).toBe(true);
    expect(importedQuests.q_done!.completedDay).toBe(5);
  });

  it('rejects non-finite and negative existing inventory counters in buyHomeDepotCart without mutating state (M5 W4)', () => {
    const baseContent = makeTestContent();
    const content: ContentRegistry = {
      ...baseContent,
      items: {
        ...baseContent.items,
        filament: {
          id: 'filament',
          name: 'Filament',
          category: 'material',
          price: 12,
          description: 'PLA spool',
          homeDepotStock: true
        },
        dog_toy: {
          id: 'dog_toy',
          name: 'Dog Toy',
          category: 'material',
          price: 5,
          description: 'Squeaky toy',
          homeDepotStock: true
        }
      }
    };
    const rich = { ...createInitialState('asher', 1), dollars: 1000 };
    const badValues = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -100];

    for (const bad of badValues) {
      const sNails = { ...rich, inventory: { ...rich.inventory, nails: bad } };
      const rNails = buyHomeDepotCart(sNails, { nails: 1 }, content);
      expect(rNails.ok, `nails:${bad}`).toBe(false);
      expect(rNails.events[0]?.type).toBe('error');
      expect(rNails.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(rNails.state).toBe(sNails);

      const sScrews = { ...rich, inventory: { ...rich.inventory, screws: bad } };
      const rScrews = buyHomeDepotCart(sScrews, { screws: 1 }, content);
      expect(rScrews.ok, `screws:${bad}`).toBe(false);
      expect(rScrews.events[0]?.type).toBe('error');
      expect(rScrews.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(rScrews.state).toBe(sScrews);

      const sLumber = { ...rich, inventory: { ...rich.inventory, lumber: bad } };
      const rLumber = buyHomeDepotCart(sLumber, { lumber: 1 }, content);
      expect(rLumber.ok, `lumber:${bad}`).toBe(false);
      expect(rLumber.events[0]?.type).toBe('error');
      expect(rLumber.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(rLumber.state).toBe(sLumber);

      const sFil = {
        ...rich,
        inventory: { ...rich.inventory, materials: { ...rich.inventory.materials, filament: bad } }
      };
      const rFil = buyHomeDepotCart(sFil, { items: { filament: 1 } }, content);
      expect(rFil.ok, `filament:${bad}`).toBe(false);
      expect(rFil.events[0]?.type).toBe('error');
      expect(rFil.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(rFil.state).toBe(sFil);

      const sToy = {
        ...rich,
        inventory: { ...rich.inventory, items: { dog_toy: bad } }
      };
      const rToy = buyHomeDepotCart(sToy, { items: { dog_toy: 1 } }, content);
      expect(rToy.ok, `dog_toy:${bad}`).toBe(false);
      expect(rToy.events[0]?.type).toBe('error');
      expect(rToy.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(rToy.state).toBe(sToy);
    }

    // Absent optional keys remain valid 0 starting counts
    const emptyInv = {
      ...rich,
      inventory: { ...rich.inventory, materials: {}, items: {} }
    };
    const okRes = buyHomeDepotCart(emptyInv, { items: { filament: 2, dog_toy: 1 } }, content);
    expect(okRes.ok).toBe(true);
    expect(okRes.state.inventory.materials.filament).toBe(2);
    expect(okRes.state.inventory.items.dog_toy).toBe(1);
  });
});
