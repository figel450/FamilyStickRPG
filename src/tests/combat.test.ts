import { describe, expect, it } from 'vitest';
import {
  applyBattleAction,
  clampTimingMultiplier,
  computeDamageBreakdown,
  createInitialState,
  createRng,
  finishBattle,
  getTypeMultiplier,
  reduce,
  startBattle,
  type CharacterId,
  type CombatantState,
  type CombatElement,
  type ContentRegistry,
  type DistrictDef,
  type MoveDef
} from '../engine';

function makeCombatContent(): Pick<ContentRegistry, 'enemies' | 'moves' | 'items' | 'skills'> {
  return {
    skills: {},
    items: {
      fd_mango_sticky_rice: {
        id: 'fd_mango_sticky_rice',
        name: 'Mango Sticky Rice',
        category: 'freeze_dried',
        price: 12,
        description: 'Gag item!',
        isPrank: true
      },
      dumplings_pack: {
        id: 'dumplings_pack',
        name: 'Warm Dumplings',
        category: 'food',
        price: 20,
        description: 'Heals 40 HP',
        battleHeal: 40,
        battleStatus: 'hyped',
        battleBuffTurns: 2
      }
    },
    moves: {
      dunk_slam: {
        id: 'dunk_slam',
        name: 'Dunk Slam',
        description: 'Physical strength move',
        element: 'sports',
        category: 'physical',
        power: 50,
        energyCost: 8,
        accuracy: 1
      },
      ai_beam: {
        id: 'ai_beam',
        name: 'Ellicode Beam',
        description: 'Special intel move',
        element: 'tech',
        category: 'special',
        power: 50,
        energyCost: 8,
        accuracy: 1
      },
      clip_barrage: {
        id: 'clip_barrage',
        name: 'Cable Clip Barrage',
        description: 'Gadget crafting move',
        element: 'tech',
        category: 'gadget',
        power: 50,
        energyCost: 8,
        accuracy: 1
      },
      stun_horn: {
        id: 'stun_horn',
        name: 'Airhorn Stun',
        description: 'Stuns foe',
        element: 'comedy',
        category: 'special',
        power: 20,
        energyCost: 6,
        accuracy: 1,
        statusEffect: 'stunned',
        statusChance: 1,
        statusTurns: 1
      },
      cleanse_laugh: {
        id: 'cleanse_laugh',
        name: 'Cleanse Laugh',
        description: 'Heals and cleanses',
        element: 'heart',
        category: 'heal',
        power: 0,
        energyCost: 5,
        accuracy: 1,
        healAmount: 35,
        cleanseSelf: true
      },
      sizzle_burn: {
        id: 'sizzle_burn',
        name: 'Sizzle Spit',
        description: 'Burns foe',
        element: 'fire',
        category: 'special',
        power: 25,
        energyCost: 0,
        accuracy: 1,
        statusEffect: 'burn',
        statusChance: 1,
        statusTurns: 2
      },
      mega_nuke: {
        id: 'mega_nuke',
        name: 'Overcooked Meteor',
        description: 'Strong hit',
        element: 'burger',
        category: 'physical',
        power: 400,
        energyCost: 0,
        accuracy: 1
      }
    },
    enemies: {
      evil_hamburger_part1: {
        id: 'evil_hamburger_part1',
        name: 'Evil Hamburger',
        title: 'Part 1: Couch Crasher',
        element: 'burger',
        isBoss: true,
        bossCoinId: 'evil_hamburger_part1',
        maxHp: 200,
        attack: 12,
        special: 10,
        defense: 8,
        speed: 8,
        moveIds: ['sizzle_burn'],
        phases: [
          {
            id: 'couch_escape',
            name: 'Couch Escape',
            hpThresholdRatio: 0.75,
            dialogue: 'Flips the couch!',
            moveIds: ['sizzle_burn']
          },
          {
            id: 'fire_911_rescue',
            name: '911 Fire Rescue',
            hpThresholdRatio: 0.4,
            dialogue: 'Call 911 tap-tap-tap!',
            moveIds: ['sizzle_burn'],
            pendingMinigameHook: 'fire_rescue_911',
            triggerFireDamage: true
          }
        ],
        rewardDollars: 100,
        rewardXp: 150,
        rewardFlag: 'defeated_eh1',
        description: 'A giant angry burger.'
      },
      evil_hamburger_part2: {
        id: 'evil_hamburger_part2',
        name: 'Evil Hamburger (Super Power Juice)',
        title: 'Part 2: Grand Finale',
        element: 'fire',
        isBoss: true,
        bossCoinId: 'evil_hamburger_part2',
        maxHp: 120,
        attack: 14,
        special: 12,
        defense: 6,
        speed: 10,
        moveIds: ['sizzle_burn'],
        phases: [
          {
            id: 'super_power_juice',
            name: 'Super Power Juice',
            hpThresholdRatio: 0.75,
            dialogue: 'Slurped the juice!',
            moveIds: ['sizzle_burn'],
            buffStatus: 'hyped'
          },
          {
            id: 'crew_assemble',
            name: 'Crew Assemble',
            hpThresholdRatio: 0.35,
            dialogue: 'The whole family arrives!',
            moveIds: ['sizzle_burn'],
            summonCrewCutscene: true
          }
        ],
        rewardDollars: 200,
        rewardXp: 250,
        rewardFlag: 'defeated_eh2',
        description: 'Powered up by juice.'
      },
      test_bruiser: {
        id: 'test_bruiser',
        name: 'Test Bruiser',
        title: 'Hits super hard',
        element: 'burger',
        isBoss: false,
        maxHp: 500,
        attack: 30,
        special: 20,
        defense: 10,
        speed: 10,
        moveIds: ['mega_nuke'],
        rewardDollars: 10,
        rewardXp: 10,
        description: 'Defeat test dummy'
      }
    }
  };
}

function makeFighter(overrides: Partial<CombatantState> = {}): CombatantState {
  return {
    id: 'asher',
    name: 'Asher',
    element: 'sports',
    hp: 100,
    maxHp: 100,
    energy: 100,
    maxEnergy: 100,
    strength: 12,
    intel: 12,
    crafting: 12,
    defense: 8,
    speed: 10,
    statuses: [],
    stunImmunityTurns: 0,
    defending: false,
    ...overrides
  };
}

describe('Combat damage formula, elements, timing caps & determinism', () => {
  it('scales monotonically with strength/intel/crafting matching move category', () => {
    const content = makeCombatContent();
    const foe = makeFighter({ id: 'foe', element: 'wild', defense: 10 });

    const physLow = computeDamageBreakdown(makeFighter({ strength: 6 }), foe, content.moves.dunk_slam!, createRng(1), { forceCrit: false });
    const physHigh = computeDamageBreakdown(makeFighter({ strength: 20 }), foe, content.moves.dunk_slam!, createRng(1), { forceCrit: false });
    expect(physLow.attackStatKey).toBe('strength');
    expect(physHigh.finalDamage).toBeGreaterThan(physLow.finalDamage);

    const spec = computeDamageBreakdown(makeFighter({ intel: 18 }), foe, content.moves.ai_beam!, createRng(1), { forceCrit: false });
    expect(spec.attackStatKey).toBe('intel');

    const gad = computeDamageBreakdown(makeFighter({ crafting: 22 }), foe, content.moves.clip_barrage!, createRng(1), { forceCrit: false });
    expect(gad.attackStatKey).toBe('crafting');
    expect(gad.finalDamage).toBeGreaterThan(spec.finalDamage);
  });

  it('covers all 8 elements with 1.5 / 1.0 / 0.67 multipliers and caps timing against cheats', () => {
    const elements: CombatElement[] = ['burger', 'fire', 'tech', 'snack', 'sports', 'comedy', 'heart', 'wild'];
    expect(elements.length).toBe(8);
    expect(getTypeMultiplier('tech', 'burger')).toBe(1.5);
    expect(getTypeMultiplier('burger', 'tech')).toBe(0.67);
    expect(getTypeMultiplier('tech', 'tech')).toBe(1.0);

    expect(clampTimingMultiplier('miss', 99)).toBe(1.0);
    expect(clampTimingMultiplier('good', 99)).toBe(1.15);
    expect(clampTimingMultiplier('perfect', 99)).toBe(1.35);
  });

  it('is deterministic per seed, applies RNG variance in [0.92, 1.08], crits 1.5x, and floors dmg >= 1', () => {
    const content = makeCombatContent();
    const attacker = makeFighter({ strength: 1 });
    const defender = makeFighter({ defense: 500 });
    const move: MoveDef = content.moves.dunk_slam!;

    const b1 = computeDamageBreakdown(attacker, defender, move, createRng(55), { forceCrit: false });
    const b2 = computeDamageBreakdown(attacker, defender, move, createRng(55), { forceCrit: false });
    expect(b1).toEqual(b2);
    expect(b1.rngVariance).toBeGreaterThanOrEqual(0.92);
    expect(b1.rngVariance).toBeLessThanOrEqual(1.08);
    expect(b1.finalDamage).toBeGreaterThanOrEqual(1);

    const crit = computeDamageBreakdown(makeFighter(), makeFighter({ element: 'wild' }), move, createRng(55), { forceCrit: true });
    expect(crit.isCrit).toBe(true);
    expect(crit.critMultiplier).toBe(1.5);
  });
});

describe('Statuses, defend, switch, ally, tag-combo, gag item & multi-phase bosses', () => {
  it('supports stun immunity, defend stance, sibling switch, mango sticky rice gag & cleanse heal', () => {
    const content = makeCombatContent();
    let s: ReturnType<typeof createInitialState> = {
      ...createInitialState('asher', 12),
      inventory: {
        ...createInitialState('asher', 12).inventory,
        items: { fd_mango_sticky_rice: 1 }
      }
    };
    s = startBattle(s, 'evil_hamburger_part1', content, createRng(12)).state;

    // Mango Sticky Rice gag applies salty to enemy!
    s = applyBattleAction(s, { kind: 'item', itemId: 'fd_mango_sticky_rice' }, content, createRng(12)).state;
    expect(s.activeBattle?.enemy.statuses.some((st) => st.id === 'salty')).toBe(true);
    expect(s.activeBattle?.log.some((l) => l.message.includes('NOT A TREAT!'))).toBe(true);

    // Stun enemy -> skips enemy turn and retains 1-turn stun immunity entering the next turn
    s = applyBattleAction(s, { kind: 'move', moveId: 'stun_horn', timing: 'good' }, content, createRng(12)).state;
    expect(s.activeBattle?.enemy.stunImmunityTurns).toBe(1);
    expect(s.activeBattle?.log.some((l) => l.message.includes('stunned and skips'))).toBe(true);
    // Consecutive stun while stun-immune MUST be blocked
    s = applyBattleAction(s, { kind: 'move', moveId: 'stun_horn', timing: 'good' }, content, createRng(12)).state;
    expect(s.activeBattle?.enemy.statuses.some((st) => st.id === 'stunned')).toBe(false);
    expect(s.activeBattle?.log.some((l) => l.message.includes('stun-immune'))).toBe(true);

    // Switch sibling Asher -> Elliot (syncs both activeBattle and top-level state.activeSibling)
    s = applyBattleAction(s, { kind: 'switch', targetSibling: 'elliot' }, content, createRng(12)).state;
    expect(s.activeBattle?.activeSibling).toBe('elliot');
    expect(s.activeSibling).toBe('elliot');

    // Defend stance reduces damage and restores energy
    s = applyBattleAction(s, { kind: 'defend' }, content, createRng(12)).state;
    expect(s.activeBattle?.tagGauge).toBeGreaterThan(0);

    // Cleanse heal (apply burn to player & stun enemy so we verify cleanse removes burn cleanly before enemy acts)
    s = {
      ...s,
      activeBattle: s.activeBattle
        ? {
            ...s.activeBattle,
            player: {
              ...s.activeBattle.player,
              hp: Math.max(10, s.activeBattle.player.hp - 20),
              statuses: [{ id: 'burn', turns: 2 }]
            },
            enemy: {
              ...s.activeBattle.enemy,
              statuses: [{ id: 'stunned', turns: 1 }]
            }
          }
        : null
    };
    const hpBeforeCleanse = s.activeBattle!.player.hp;
    s = applyBattleAction(s, { kind: 'move', moveId: 'cleanse_laugh', timing: 'miss' }, content, createRng(12)).state;
    expect(s.activeBattle?.player.statuses.some((st) => st.id === 'burn')).toBe(false);
    expect(s.activeBattle!.player.hp).toBeGreaterThan(hpBeforeCleanse);

    // Ally summon
    s = applyBattleAction(s, { kind: 'ally', allyId: 'Rohan' }, content, createRng(12)).state;
    expect(s.activeBattle?.allyCharges).toBe(1);
    expect(s.activeBattle?.player.statuses.some((st) => st.id === 'hyped')).toBe(true);
  });

  it('triggers Evil Hamburger Part 1 fire_rescue_911 hook + 25 SC and Part 2 35 SC with zero revive purchase', () => {
    const content = makeCombatContent();
    // Use balanced Elliot stats so Evil Hamburger Part 1 traverses couch_escape -> fire_911_rescue -> victory
    let s = { ...createInitialState('elliot', 7), intel: 10, strength: 10, crafting: 10, level: 8 };
    s = startBattle(s, 'evil_hamburger_part1', content, createRng(7)).state;

    // Hammer Part 1 until victory
    let hookSeen = false;
    let coinEvent = null;
    for (let turn = 0; turn < 12 && s.activeBattle?.status === 'ongoing'; turn += 1) {
      const action =
        (s.activeBattle?.tagGauge ?? 0) >= 100
          ? { kind: 'tag_combo' as const, timing: 'perfect' as const }
          : { kind: 'move' as const, moveId: 'ai_beam', timing: 'perfect' as const };
      const res = applyBattleAction(s, action, content, createRng(7 + turn));
      s = res.state;
      if (s.activeBattle?.pendingMinigameHook === 'fire_rescue_911') hookSeen = true;
      if (res.coinEvents.length > 0) coinEvent = res.coinEvents[0];
    }
    expect(hookSeen).toBe(true);
    expect(s.activeBattle?.status).toBe('victory');
    expect(s.treehouse.evilHamburgerPart1Defeated).toBe(true);
    expect(coinEvent?.amount).toBe(25);
    expect(s.activeBattle?.outcome?.revivePurchaseAllowed).toBe(false);

    // Part 2 victory awards 35 SC, emits summonCrewCutscene boss_hook, sets pendingCrewCutscene, and clears fireDamageActive
    s = finishBattle(s);
    s = startBattle(s, 'evil_hamburger_part2', content, createRng(9)).state;
    let p2Coin = null;
    let crewCutsceneHookSeen = false;
    let crewCutsceneStateSeen = false;
    for (let turn = 0; turn < 10 && s.activeBattle?.status === 'ongoing'; turn += 1) {
      const res = applyBattleAction(s, { kind: 'move', moveId: 'ai_beam', timing: 'perfect' }, content, createRng(9 + turn));
      s = res.state;
      if (res.events.some((e) => e.type === 'boss_hook' && e.data?.summonCrewCutscene === true)) {
        crewCutsceneHookSeen = true;
      }
      if (res.state.activeBattle?.pendingCrewCutscene === true) {
        crewCutsceneStateSeen = true;
      }
      if (res.coinEvents.length > 0) p2Coin = res.coinEvents[0];
    }
    expect(crewCutsceneHookSeen).toBe(true);
    expect(crewCutsceneStateSeen).toBe(true);
    expect(s.activeBattle?.pendingCrewCutscene).toBe(true);
    expect(s.activeBattle?.status).toBe('victory');
    expect(p2Coin?.amount).toBe(35);
    expect(s.treehouse.fireDamageActive).toBe(false);
    expect(s.treehouse.evilHamburgerPart2Defeated).toBe(true);
  });

  it('defeat ALWAYS allows free retry and strictly forbids revive purchases', () => {
    const content = makeCombatContent();
    let s = createInitialState('asher', 3);
    s = startBattle(s, 'test_bruiser', content, createRng(3)).state;
    const res = applyBattleAction(s, { kind: 'move', moveId: 'dunk_slam', timing: 'miss' }, content, createRng(3));
    expect(res.state.activeBattle?.status).toBe('defeat');
    expect(res.state.activeBattle?.outcome?.canRetry).toBe(true);
    expect(res.state.activeBattle?.outcome?.revivePurchaseAllowed).toBe(false);
    expect(res.coinEvents).toEqual([]);
  });

  it('enemy 1-turn stun skips player next turn and grants player stun immunity afterwards', () => {
    const base = makeCombatContent();
    const content = {
      ...base,
      moves: {
        ...base.moves,
        enemy_stun: {
          id: 'enemy_stun',
          name: 'Pickle Shock',
          description: 'Stuns player for 1 turn',
          element: 'burger' as const,
          category: 'special' as const,
          power: 10,
          energyCost: 0,
          accuracy: 1,
          statusEffect: 'stunned' as const,
          statusChance: 1,
          statusTurns: 1
        }
      },
      enemies: {
        ...base.enemies,
        stunner: {
          id: 'stunner',
          name: 'Pickle Stunner',
          title: 'Stun test',
          element: 'burger' as const,
          isBoss: false,
          maxHp: 300,
          attack: 10,
          special: 10,
          defense: 10,
          speed: 10,
          moveIds: ['enemy_stun'],
          rewardDollars: 10,
          rewardXp: 10,
          description: 'Stuns'
        }
      }
    };
    let s = startBattle(createInitialState('asher', 5), 'stunner', content, createRng(5)).state;
    // Turn 1: enemy applies 1-turn stun — must NOT tick off at end of Turn 1!
    s = applyBattleAction(s, { kind: 'defend' }, content, createRng(5)).state;
    expect(s.activeBattle?.player.statuses.some((st) => st.id === 'stunned')).toBe(true);
    // Turn 2: player is stunned and skips action, gaining stunImmunityTurns === 1
    s = applyBattleAction(s, { kind: 'move', moveId: 'dunk_slam', timing: 'perfect' }, content, createRng(5)).state;
    expect(s.activeBattle?.log.some((l) => l.message.includes('shakes it off'))).toBe(true);
    expect(s.activeBattle?.player.stunImmunityTurns).toBe(1);
    // Turn 3: enemy stun is blocked by immunity
    s = applyBattleAction(s, { kind: 'defend' }, content, createRng(5)).state;
    expect(s.activeBattle?.player.statuses.some((st) => st.id === 'stunned')).toBe(false);
    expect(s.activeBattle?.log.some((l) => l.message.includes('stun-immune'))).toBe(true);
  });

  it('clamps Evil Hamburger Part 1 single-hit burst to 80 HP and triggers fire_rescue_911 with exact damage tracked', () => {
    const content = makeCombatContent();
    let s = { ...createInitialState('asher', 1), strength: 99, level: 20 };
    s = startBattle(s, 'evil_hamburger_part1', content, createRng(1)).state;
    const res = applyBattleAction(s, { kind: 'move', moveId: 'mega_nuke', timing: 'perfect' }, content, createRng(1));
    expect(res.state.activeBattle?.status).toBe('ongoing');
    expect(res.state.activeBattle?.enemy.hp).toBe(80);
    expect(res.state.activeBattle?.pendingMinigameHook).toBe('fire_rescue_911');
    expect(res.state.treehouse.fireDamageActive).toBe(true);
    expect(res.state.statsHistory.totalDamageDealt).toBe(120);
  });

  it('fires tag_combo, avoids double-counting stale damage on defend, and tracks burn KO damage accurately', () => {
    const content = makeCombatContent();
    let s = { ...createInitialState('elliot', 3), intel: 15, strength: 15, crafting: 15 };
    s = startBattle(s, 'test_bruiser', content, createRng(3)).state;
    // Keep player alive through test_bruiser's mega_nuke so tag_combo test reaches Turn 3
    s = {
      ...s,
      activeBattle: s.activeBattle
        ? {
            ...s.activeBattle,
            player: { ...s.activeBattle.player, hp: 1000, maxHp: 1000 }
          }
        : null
    };
    // Attack once to record lastDamageBreakdown
    s = applyBattleAction(s, { kind: 'move', moveId: 'ai_beam', timing: 'good' }, content, createRng(3)).state;
    const dmgAfterAttack = s.statsHistory.totalDamageDealt;
    expect(dmgAfterAttack).toBeGreaterThan(0);

    // Defend turn must add 0 damage (NOT re-add stale lastDamageBreakdown!)
    s = applyBattleAction(s, { kind: 'defend' }, content, createRng(3)).state;
    expect(s.statsHistory.totalDamageDealt).toBe(dmgAfterAttack);

    // Charge tagGauge to 100 and fire tag_combo
    s = {
      ...s,
      activeBattle: s.activeBattle ? { ...s.activeBattle, tagGauge: 100 } : null
    };
    s = applyBattleAction(s, { kind: 'tag_combo', timing: 'perfect' }, content, createRng(3)).state;
    expect(s.activeBattle?.tagGauge).toBe(0);
    expect(s.statsHistory.totalDamageDealt).toBeGreaterThan(dmgAfterAttack);
    expect(s.activeBattle?.log.some((l) => l.message.includes('DUAL-SIBLING TAG COMBO'))).toBe(true);

    // Burn KO tracks actual remaining HP dealt
    const beforeBurnDmg = s.statsHistory.totalDamageDealt;
    s = {
      ...s,
      activeBattle: s.activeBattle
        ? {
            ...s.activeBattle,
            player: { ...s.activeBattle.player, hp: 500, maxHp: 500 },
            enemy: { ...s.activeBattle.enemy, hp: 5, statuses: [{ id: 'burn', turns: 2 }] }
          }
        : null
    };
    const burnKo = applyBattleAction(s, { kind: 'defend' }, content, createRng(3));
    expect(burnKo.state.activeBattle?.status).toBe('victory');
    expect(burnKo.state.statsHistory.totalDamageDealt).toBe(beforeBurnDmg + 5);
  });

  it('resolves direct enemy KO before burn ticks, and double-burn KO favors player victory', () => {
    const content = makeCombatContent();
    // Direct enemy KO beats enemy burn tick
    let s1 = startBattle(createInitialState('asher', 2), 'test_bruiser', content, createRng(2)).state;
    s1 = {
      ...s1,
      activeBattle: s1.activeBattle
        ? {
            ...s1.activeBattle,
            player: { ...s1.activeBattle.player, hp: 1 },
            enemy: { ...s1.activeBattle.enemy, hp: 1, statuses: [{ id: 'burn', turns: 2 }] }
          }
        : null
    };
    const directKo = applyBattleAction(s1, { kind: 'defend' }, content, createRng(2));
    expect(directKo.state.activeBattle?.status).toBe('defeat');

    // Double-burn KO tiebreaker: enemy stunned (no direct attack), both burn to 0 HP -> victory
    let s2 = startBattle(createInitialState('asher', 2), 'test_bruiser', content, createRng(2)).state;
    s2 = {
      ...s2,
      activeBattle: s2.activeBattle
        ? {
            ...s2.activeBattle,
            player: { ...s2.activeBattle.player, hp: 1, statuses: [{ id: 'burn', turns: 2 }] },
            enemy: {
              ...s2.activeBattle.enemy,
              hp: 1,
              statuses: [
                { id: 'stunned', turns: 1 },
                { id: 'burn', turns: 2 }
              ]
            }
          }
        : null
    };
    const tieKo = applyBattleAction(s2, { kind: 'defend' }, content, createRng(2));
    expect(tieKo.state.activeBattle?.status).toBe('victory');
    expect(tieKo.state.activeBattle?.outcome?.revivePurchaseAllowed).toBe(false);
  });

  it('honors accuracy: 0 misses and guards startBattle / finishBattle on ongoing battles', () => {
    const base = makeCombatContent();
    const content = {
      ...base,
      moves: {
        ...base.moves,
        whiff_move: {
          id: 'whiff_move',
          name: 'Whiff',
          description: 'Always misses',
          element: 'wild' as const,
          category: 'physical' as const,
          power: 100,
          energyCost: 0,
          accuracy: 0
        }
      },
      enemies: {
        ...base.enemies,
        whiff_foe: {
          id: 'whiff_foe',
          name: 'Clumsy Foe',
          title: 'Misses',
          element: 'wild' as const,
          isBoss: false,
          maxHp: 100,
          attack: 10,
          special: 10,
          defense: 5,
          speed: 5,
          moveIds: ['whiff_move'],
          rewardDollars: 10,
          rewardXp: 10,
          description: 'Test'
        }
      }
    };

    let s = startBattle(createInitialState('asher', 4), 'whiff_foe', content, createRng(4)).state;
    const hpBefore = s.activeBattle!.player.hp;
    const enemyHpBefore = s.activeBattle!.enemy.hp;

    // Cannot start a second battle while one is ongoing
    const blockedStart = startBattle(s, 'evil_hamburger_part1', content, createRng(4));
    expect(blockedStart.state.activeBattle?.enemyId).toBe('whiff_foe');
    expect(blockedStart.events[0]?.type).toBe('error');

    // Cannot finish an ongoing battle
    expect(finishBattle(s).activeBattle?.status).toBe('ongoing');

    // Both player & enemy accuracy: 0 moves miss
    s = applyBattleAction(s, { kind: 'move', moveId: 'whiff_move', timing: 'perfect' }, content, createRng(4)).state;
    expect(s.activeBattle?.enemy.hp).toBe(enemyHpBefore);
    expect(s.activeBattle?.player.hp).toBe(hpBefore);
    expect(s.activeBattle?.log.some((l) => l.actor === 'player' && l.message.includes('missed!'))).toBe(true);
    expect(s.activeBattle?.log.some((l) => l.actor === 'enemy' && l.message.includes('missed!'))).toBe(true);
  });

  it('guards game_over, prototype item/move/enemy keys, negative item heals, and clamped boss burn log', () => {
    const base = makeCombatContent();
    const content = {
      ...base,
      items: {
        ...base.items,
        poison_heal: {
          id: 'poison_heal',
          name: 'Bad Heal',
          category: 'food' as const,
          price: 10,
          description: 'Negative heal',
          battleHeal: -25
        }
      },
      enemies: {
        ...base.enemies,
        proto_move_foe: {
          ...base.enemies.test_bruiser!,
          id: 'proto_move_foe',
          moveIds: ['toString']
        }
      }
    };

    // game_over early returns
    const over = { ...createInitialState('asher', 1), mode: 'game_over' as const };
    expect(startBattle(over, 'evil_hamburger_part1', content, createRng(1)).state).toBe(over);
    const ongoing = startBattle(createInitialState('asher', 1), 'evil_hamburger_part1', content, createRng(1)).state;
    const overBattle = { ...ongoing, mode: 'game_over' as const };
    expect(applyBattleAction(overBattle, { kind: 'defend' }, content, createRng(1)).state).toBe(overBattle);

    // Prototype item/move/enemy keys rejected cleanly
    expect(applyBattleAction(ongoing, { kind: 'item', itemId: 'toString' }, content, createRng(1)).events[0]?.type).toBe('error');
    expect(applyBattleAction(ongoing, { kind: 'move', moveId: 'toString', timing: 'miss' }, content, createRng(1)).events[0]?.type).toBe('error');
    expect(applyBattleAction(ongoing, { kind: 'move', moveId: 'constructor', timing: 'miss' }, content, createRng(1)).events[0]?.type).toBe('error');
    expect(startBattle(createInitialState('asher', 1), 'constructor', content, createRng(1)).events[0]?.type).toBe('error');
    const badEnemyBattle = {
      ...ongoing,
      activeBattle: { ...ongoing.activeBattle!, enemyId: 'constructor' }
    };
    expect(applyBattleAction(badEnemyBattle, { kind: 'defend' }, content, createRng(1)).events[0]?.type).toBe('error');

    // Negative battleHeal rejected without consuming item
    const withBadHeal = {
      ...ongoing,
      inventory: { ...ongoing.inventory, items: { poison_heal: 1 } }
    };
    const badHealRes = applyBattleAction(withBadHeal, { kind: 'item', itemId: 'poison_heal' }, content, createRng(1));
    expect(badHealRes.events[0]?.type).toBe('error');
    expect(badHealRes.state.inventory.items.poison_heal).toBe(1);

    // Enemy moveIds containing 'toString' falls back cleanly to Power Bite
    const protoFoeState = startBattle(createInitialState('asher', 1), 'proto_move_foe', content, createRng(1)).state;
    const protoTurn = applyBattleAction(protoFoeState, { kind: 'defend' }, content, createRng(1));
    expect(protoTurn.state.activeBattle?.log.some((l) => l.message.includes('Power Bite'))).toBe(true);

    // Burn damage log matches actual HP lost after boss phase clamp
    const clampState = {
      ...ongoing,
      activeBattle: {
        ...ongoing.activeBattle!,
        player: { ...ongoing.activeBattle!.player, hp: 500, maxHp: 500 },
        enemy: {
          ...ongoing.activeBattle!.enemy,
          hp: 82, // 40% of 200 = 80 clamp; burn attempts 16 -> actual dealt = 2
          statuses: [
            { id: 'stunned' as const, turns: 1 },
            { id: 'burn' as const, turns: 2 }
          ]
        },
        triggeredPhaseIds: ['couch_escape']
      }
    };
    const beforeDmg = clampState.statsHistory.totalDamageDealt;
    const clampRes = applyBattleAction(clampState, { kind: 'defend' }, content, createRng(1));
    expect(clampRes.state.activeBattle?.enemy.hp).toBe(80);
    expect(clampRes.state.statsHistory.totalDamageDealt).toBe(beforeDmg + 2);
    expect(clampRes.state.activeBattle?.log.some((l) => l.message.includes('took 2 burn damage!'))).toBe(true);
  });

  it('sanitizes unlockedFlag and safely describes non-string/null-proto IDs in combat (Iter 5)', () => {
    const base = makeCombatContent();
    const content = {
      ...base,
      enemies: {
        ...base.enemies,
        e_flag_proto: {
          ...base.enemies.test_bruiser!,
          id: 'e_flag_proto',
          maxHp: 5,
          rewardFlag: 'toString'
        }
      },
      moves: {
        ...base.moves,
        m_boom: {
          id: 'm_boom',
          name: 'Boom',
          description: 'Hit',
          element: 'tech' as const,
          category: 'physical' as const,
          power: 200,
          energyCost: 0,
          accuracy: 1
        }
      }
    };
    const s = createInitialState('asher', 1);
    const b = startBattle(s, 'e_flag_proto', content, createRng(1)).state;
    const win = applyBattleAction(b, { kind: 'move', moveId: 'm_boom', timing: 'perfect' }, content, createRng(1));
    expect(win.state.activeBattle?.outcome?.unlockedFlag).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(win.state.flags, 'toString')).toBe(false);

    const nullObj = Object.create(null) as unknown;
    expect(() => startBattle(s, nullObj as unknown as string, content, createRng(1))).not.toThrow();
    expect(() => applyBattleAction(b, { kind: 'item', itemId: nullObj as unknown as string }, content, createRng(1))).not.toThrow();
    expect(() => applyBattleAction(b, { kind: 'move', moveId: nullObj as unknown as string, timing: 'miss' }, content, createRng(1))).not.toThrow();
    expect(() => applyBattleAction(b, { kind: 'ally', allyId: nullObj as unknown as 'rohan' }, content, createRng(1))).not.toThrow();
    const badEnemy = { ...b, activeBattle: { ...b.activeBattle!, enemyId: nullObj as unknown as string } };
    expect(() => applyBattleAction(badEnemy, { kind: 'defend' }, content, createRng(1))).not.toThrow();
  });

  it('rejects tag combos, sibling-exclusive mismatches, and enm_* moves in kind:move, and maps ally assist elements (M2-3, M2-7a)', () => {
    const base = makeCombatContent();
    const content = {
      ...base,
      moves: {
        ...base.moves,
        combo_flag: {
          id: 'combo_flag',
          name: 'Flag Combo',
          description: 'Must use tag_combo',
          element: 'heart' as const,
          category: 'special' as const,
          power: 90,
          energyCost: 0,
          accuracy: 1,
          isTagCombo: true
        },
        combo_cat: {
          id: 'combo_cat',
          name: 'Cat Combo',
          description: 'Must use tag_combo',
          element: 'heart' as const,
          category: 'tag_combo' as const,
          power: 90,
          energyCost: 0,
          accuracy: 1
        },
        combo_req: {
          id: 'combo_req',
          name: 'Ally Combo',
          description: 'Requires ally',
          element: 'heart' as const,
          category: 'special' as const,
          power: 90,
          energyCost: 0,
          accuracy: 1,
          requiresAlly: true
        },
        elliot_only: {
          id: 'elliot_only',
          name: 'Elliot Only',
          description: 'Exclusive to Elliot',
          element: 'tech' as const,
          category: 'special' as const,
          power: 45,
          energyCost: 5,
          accuracy: 1,
          character: 'elliot' as const
        },
        enm_enemy_move: {
          id: 'enm_enemy_move',
          name: 'Secret Enemy Move',
          description: 'Enemy only',
          element: 'burger' as const,
          category: 'physical' as const,
          power: 60,
          energyCost: 0,
          accuracy: 1
        }
      },
      enemies: {
        ...base.enemies,
        burger_dummy: {
          ...base.enemies.test_bruiser!,
          id: 'burger_dummy',
          element: 'burger' as const,
          maxHp: 5000,
          attack: 1,
          special: 1,
          defense: 10,
          moveIds: ['enm_enemy_move']
        },
        snack_dummy: {
          ...base.enemies.test_bruiser!,
          id: 'snack_dummy',
          element: 'snack' as const,
          maxHp: 5000,
          attack: 1,
          special: 1,
          defense: 10,
          moveIds: ['enm_enemy_move']
        }
      }
    };

    const start = startBattle(createInitialState('asher', 42), 'burger_dummy', content, createRng(42)).state;
    const beforeTurn = start.activeBattle!.turn;
    const beforeEnergy = start.activeBattle!.player.energy;
    const beforeEnemyHp = start.activeBattle!.enemy.hp;

    for (const blockedId of ['combo_flag', 'combo_cat', 'combo_req', 'elliot_only', 'enm_enemy_move']) {
      const res = applyBattleAction(start, { kind: 'move', moveId: blockedId, timing: 'perfect' }, content, createRng(42));
      expect(res.events[0]?.type, blockedId).toBe('error');
      expect(res.soundCues, blockedId).toEqual([{ id: 'ui_deny' }]);
      expect(res.state.activeBattle?.turn, blockedId).toBe(beforeTurn);
      expect(res.state.activeBattle?.player.energy, blockedId).toBe(beforeEnergy);
      expect(res.state.activeBattle?.enemy.hp, blockedId).toBe(beforeEnemyHp);
    }

    // Verify ally element resolution via TYPE_CHART multipliers against burger (sports=0.67, tech=1.5, comedy=1.5, fire=1.5, heart=1.5)
    // and against snack (wild=1.5, heart=0.67)
    const rohanRes = applyBattleAction(start, { kind: 'ally', allyId: 'Rohan' }, content, createRng(42));
    expect(rohanRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(0.67);

    const dadRes = applyBattleAction(start, { kind: 'ally', allyId: 'dad_kyle' }, content, createRng(42));
    expect(dadRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(1.5);

    const davidRes = applyBattleAction(start, { kind: 'ally', allyId: 'friend_david' }, content, createRng(42));
    expect(davidRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(1.5);

    const chiefRes = applyBattleAction(start, { kind: 'ally', allyId: 'fire_chief' }, content, createRng(42));
    expect(chiefRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(1.5);

    const snackBattle = startBattle(createInitialState('asher', 42), 'snack_dummy', content, createRng(42)).state;
    const beignetRes = applyBattleAction(snackBattle, { kind: 'ally', allyId: 'beignet' }, content, createRng(42));
    expect(beignetRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(1.5);

    const kyloFinnRes = applyBattleAction(snackBattle, { kind: 'ally', allyId: 'dog_kylo_finn' }, content, createRng(42));
    expect(kyloFinnRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(1.5);

    const unknownRes = applyBattleAction(snackBattle, { kind: 'ally', allyId: 'mystery_guest' }, content, createRng(42));
    expect(unknownRes.state.activeBattle?.lastDamageBreakdown?.typeMultiplier).toBe(0.67);

    // Verify top-level state.activeSibling stays synced on switch -> victory too
    const switchWinContent = {
      ...content,
      enemies: {
        ...content.enemies,
        fragile: { ...content.enemies.burger_dummy!, id: 'fragile', maxHp: 10 }
      }
    };
    let sw = startBattle(createInitialState('asher', 1), 'fragile', switchWinContent, createRng(1)).state;
    sw = applyBattleAction(sw, { kind: 'switch', targetSibling: 'elliot' }, switchWinContent, createRng(1)).state;
    expect(sw.activeSibling).toBe('elliot');
    sw = applyBattleAction(sw, { kind: 'move', moveId: 'elliot_only', timing: 'perfect' }, switchWinContent, createRng(1)).state;
    expect(sw.activeBattle?.status).toBe('victory');
    expect(sw.activeSibling).toBe('elliot');
  });

  it('rejects invalid switch targets, blocks switch_sibling during ongoing battle, and keeps startBattle safe (M5A-Fix)', () => {
    const base = makeCombatContent();
    const emptyDistrict = (id: DistrictDef['id']): DistrictDef => ({
      id,
      name: id,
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
    const fullContent: ContentRegistry = {
      districts: {
        home: emptyDistrict('home'),
        downtown: emptyDistrict('downtown'),
        sports: emptyDistrict('sports'),
        wilderness: emptyDistrict('wilderness')
      },
      fastTravelPins: [],
      items: base.items,
      blueprints: {},
      skills: base.skills,
      quests: {},
      achievements: [],
      cosmetics: [],
      collectibles: {},
      enemies: base.enemies,
      moves: base.moves,
      dailyBounties: [],
      foodSpots: {}
    };

    const battleState = startBattle(createInitialState('asher', 12), 'test_bruiser', fullContent, createRng(12)).state;
    const invalidTargets: unknown[] = ['hacker', '__proto__', '', undefined];

    for (const bad of invalidTargets) {
      const res = applyBattleAction(
        battleState,
        { kind: 'switch', targetSibling: bad as CharacterId },
        fullContent,
        createRng(12)
      );
      expect(res.state).toBe(battleState);
      expect(res.events[0]?.type).toBe('error');
      expect(res.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(res.state.activeSibling).toBe('asher');
      expect(res.state.activeBattle?.activeSibling).toBe('asher');
      expect(res.state.activeBattle?.player.id).toBe('asher');

      const red = reduce(
        battleState,
        { type: 'switch_sibling', sibling: bad as CharacterId },
        fullContent,
        createRng(12)
      );
      expect(red.state).toBe(battleState);
      expect(red.events[0]?.type).toBe('error');
      expect(red.soundCues).toEqual([{ id: 'ui_deny' }]);
      expect(red.state.activeSibling).toBe('asher');
    }

    // Valid switch_sibling must be rejected while battle is ongoing to prevent activeSibling desync
    const midBattleSwitch = reduce(
      battleState,
      { type: 'switch_sibling', sibling: 'elliot' },
      fullContent,
      createRng(12)
    );
    expect(midBattleSwitch.state).toBe(battleState);
    expect(midBattleSwitch.events[0]?.type).toBe('error');
    expect(midBattleSwitch.soundCues).toEqual([{ id: 'ui_deny' }]);
    expect(midBattleSwitch.state.activeSibling).toBe('asher');
    expect(midBattleSwitch.state.activeBattle?.activeSibling).toBe('asher');

    // Finishing after rejected switch attempts must still allow subsequent startBattle without throwing
    const fled = applyBattleAction(battleState, { kind: 'flee' }, fullContent, createRng(12)).state;
    const cleared = finishBattle(fled);
    const restarted = startBattle(cleared, 'test_bruiser', fullContent, createRng(13));
    expect(restarted.state.activeBattle?.status).toBe('ongoing');
    expect(restarted.state.activeBattle?.player.id).toBe('asher');

    // Direct switch_sibling works again once no battle is ongoing
    const postBattleSwitch = reduce(
      cleared,
      { type: 'switch_sibling', sibling: 'elliot' },
      fullContent,
      createRng(13)
    );
    expect(postBattleSwitch.state.activeSibling).toBe('elliot');
  });

  it('clamps invalid timing ratings safely without NaN softlocks and rejects unknown battle action kinds (M5 W4)', () => {
    const base = makeCombatContent();
    const content = {
      ...base,
      enemies: {
        ...base.enemies,
        durable_foe: {
          ...base.enemies.test_bruiser!,
          id: 'durable_foe',
          maxHp: 500,
          attack: 1,
          special: 1,
          moveIds: ['dunk_slam']
        }
      },
      moves: {
        ...base.moves,
        dunk_slam: {
          ...base.moves.dunk_slam!,
          power: 20,
          energyCost: 0
        }
      }
    };

    for (const badTiming of ['super', 'toString', '__proto__', 'constructor', '']) {
      expect(clampTimingMultiplier(badTiming as 'miss')).toBe(1.0);
      expect(clampTimingMultiplier(badTiming as 'miss', 1.2)).toBe(1.0);

      const s0 = startBattle(createInitialState('asher', 7), 'durable_foe', content, createRng(7)).state;
      const moveRes = applyBattleAction(
        s0,
        { kind: 'move', moveId: 'dunk_slam', timing: badTiming as 'miss' },
        content,
        createRng(7)
      );
      expect(Number.isFinite(moveRes.state.activeBattle?.enemy.hp), `move:${badTiming}`).toBe(true);
      expect(Number.isFinite(moveRes.state.activeBattle?.lastDamageBreakdown?.finalDamage), `dmg:${badTiming}`).toBe(true);
      expect(Number.isFinite(moveRes.state.statsHistory.totalDamageDealt), `total:${badTiming}`).toBe(true);

      const sCombo = {
        ...s0,
        activeBattle: { ...s0.activeBattle!, tagGauge: 100 }
      };
      const comboRes = applyBattleAction(
        sCombo,
        { kind: 'tag_combo', timing: badTiming as 'miss' },
        content,
        createRng(7)
      );
      expect(Number.isFinite(comboRes.state.activeBattle?.enemy.hp), `combo:${badTiming}`).toBe(true);
      expect(Number.isFinite(comboRes.state.statsHistory.totalDamageDealt), `comboTotal:${badTiming}`).toBe(true);
    }

    // Follow-up valid move KOs cleanly (no immortal NaN enemy softlock)
    const sLow = startBattle(createInitialState('asher', 7), 'durable_foe', content, createRng(7)).state;
    const afterBad = applyBattleAction(
      sLow,
      { kind: 'move', moveId: 'dunk_slam', timing: 'super' as 'miss' },
      content,
      createRng(7)
    ).state;
    const readyKo = {
      ...afterBad,
      activeBattle: {
        ...afterBad.activeBattle!,
        enemy: { ...afterBad.activeBattle!.enemy, hp: 1 }
      }
    };
    const koRes = applyBattleAction(
      readyKo,
      { kind: 'move', moveId: 'dunk_slam', timing: 'perfect' },
      content,
      createRng(7)
    );
    expect(koRes.state.activeBattle?.status).toBe('victory');

    // Unknown action kind returns error + ui_deny with zero turn/HP/state mutation
    const sUnknown = startBattle(createInitialState('asher', 9), 'durable_foe', content, createRng(9)).state;
    const unknownRes = applyBattleAction(
      sUnknown,
      { kind: 'bogus' } as unknown as Parameters<typeof applyBattleAction>[1],
      content,
      createRng(9)
    );
    expect(unknownRes.state).toBe(sUnknown);
    expect(unknownRes.events[0]?.type).toBe('error');
    expect(unknownRes.coinEvents).toEqual([]);
    expect(unknownRes.soundCues).toEqual([{ id: 'ui_deny' }]);
    expect(unknownRes.state.activeBattle?.turn).toBe(sUnknown.activeBattle?.turn);
    expect(unknownRes.state.activeBattle?.player.hp).toBe(sUnknown.activeBattle?.player.hp);
  });
});
