import type { SeededRng } from './rng';
import { getCollectibleCoinEvent, safeDescribeValue } from './shaniCoins';
import { applyStatDelta, getSkillCombatBonuses } from './stats';
import { advanceTime } from './time';
import { consumeDogToy, DOG_TOY_COOLDOWN_MINUTES } from './world';
export { DOG_TOY_COOLDOWN_MINUTES };
import type {
  BurgerRatingInput,
  ContentRegistry,
  DialogRequest,
  EngineEvent,
  FoodRatingEntry,
  GameState,
  HomeDepotCart,
  PrintBlueprint,
  ShaniCoinEvent,
  SkillDef,
  SoundCue
} from './types';

export const NAIL_PRICE = 2;
export const SCREW_PRICE = 2;
export const LUMBER_PRICE = 6;
export const MAX_CART_QTY = 999;
export const MAX_MATERIAL_QTY = 9999;
export const MAX_ITEM_STACK = 999;
const POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty'
]);
export const SPOT_ID_REGEX = /^(?=.*[a-z0-9])[a-z0-9_]{1,48}$/;

export const TREEHOUSE_MAX_STAGE = 10;
export const COUCH_PRICE = 120;
export const TV_PRICE = 160;
export const LEDS_PRICE = 90;
export const LEGACY_GATE_PRICE = 500;
export const CABLE_CLIPS_PRICE = 60;
export const AMS_RISER_PRICE = 85;
export const A1_MINI_DESK_PRICE = 110;

export const HOME_DEPOT_SHIFT_MINUTES = 180;
export const HOME_DEPOT_SHIFT_ENERGY = 35;

export const FUGU_CALIFORNIA_ROLL_PRICE = 25;
export const FUGU_DUMPLINGS_PRICE = 150;
export const FUGU_BENTO_PRICE = 150;
export const FUGU_MYSTERY_ROLL_PRICE = 10;
export const FUGU_MYSTERY_ROLL_MUTATOR_PRICE = 5;

export const PRINT_FAILURE_REFUND_RATIO = 0.6;
export const PRINT_PITY_PER_FAILURE = 50;
export const PRINT_MIN_ODDS = 50;
export const PRINT_MAX_ODDS = 99;

// Shared pure Dog Chase constants so M4 minigame reuses canonical bounds & fair speed
export const DOG_CANVAS_WIDTH = 900;
export const DOG_CANVAS_HEIGHT = 420;
export const DOG_CHASE_FENCE_SPEED_BASE = 280;

export function getDogChaseFenceSpeed(_has3dShoes: boolean): number {
  // 3D Shoes keeps fence speed strictly fair (1.0x) — zero hidden penalty!
  return DOG_CHASE_FENCE_SPEED_BASE;
}

export interface DogFence {
  id: number;
  x: number;
  w: number;
  h: number;
}

export function spawnFenceInBounds(id: number, rng: SeededRng): DogFence {
  const w = rng.nextInt(26, 40);
  const h = rng.nextInt(38, 62);
  const minX = Math.max(0, DOG_CANVAS_WIDTH - w - 50);
  const maxX = Math.max(minX, DOG_CANVAS_WIDTH - w - 4);
  return {
    id,
    x: rng.nextInt(minX, maxX),
    w,
    h
  };
}

export function pruneOffscreenFences(fences: readonly DogFence[], cutoffX = -80): DogFence[] {
  return fences.filter((f) => f.x + f.w > cutoffX);
}

export interface EconomyResult {
  state: GameState;
  events: EngineEvent[];
  coinEvents: ShaniCoinEvent[];
  dialogRequests: DialogRequest[];
  soundCues: SoundCue[];
  reopenPanel?: string;
  ok: boolean;
}

function emptyEconomyResult(state: GameState, ok = true): EconomyResult {
  return {
    state,
    events: [],
    coinEvents: [],
    dialogRequests: [],
    soundCues: [],
    ok
  };
}

function isValidCartQty(qty: unknown): qty is number {
  return typeof qty === 'number' && Number.isInteger(qty) && qty >= 0 && qty <= MAX_CART_QTY;
}

export function buyHomeDepotCart(
  state: GameState,
  cart: HomeDepotCart,
  content: Pick<ContentRegistry, 'items'>
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  const nails = cart.nails ?? 0;
  const screws = cart.screws ?? 0;
  const lumber = cart.lumber ?? 0;

  if (!isValidCartQty(nails) || !isValidCartQty(screws) || !isValidCartQty(lumber)) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: 'Invalid quantity in Home Depot cart.' }],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }

  const rawCurNails = state.inventory.nails;
  const rawCurScrews = state.inventory.screws;
  const rawCurLumber = state.inventory.lumber;
  const hasCurFilament =
    Object.prototype.hasOwnProperty.call(state.inventory.materials, 'filament') &&
    state.inventory.materials['filament'] !== undefined;
  const rawCurFilament = hasCurFilament ? state.inventory.materials['filament'] : 0;

  if (
    typeof rawCurNails !== 'number' || !Number.isFinite(rawCurNails) || rawCurNails < 0 ||
    typeof rawCurScrews !== 'number' || !Number.isFinite(rawCurScrews) || rawCurScrews < 0 ||
    typeof rawCurLumber !== 'number' || !Number.isFinite(rawCurLumber) || rawCurLumber < 0 ||
    typeof rawCurFilament !== 'number' || !Number.isFinite(rawCurFilament) || rawCurFilament < 0
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: 'Invalid existing inventory quantity.' }],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }
  const curNails = rawCurNails;
  const curScrews = rawCurScrews;
  const curLumber = rawCurLumber;
  const curFilament = rawCurFilament;

  let extraNails = 0;
  let extraScrews = 0;
  let extraLumber = 0;
  let extraFilament = 0;
  let totalQty = nails + screws + lumber;
  let totalCost = nails * NAIL_PRICE + screws * SCREW_PRICE + lumber * LUMBER_PRICE;
  const extraItems: Array<[string, number]> = [];

  if (cart.items) {
    for (const [itemId, qty] of Object.entries(cart.items)) {
      if (POLLUTION_KEYS.has(itemId) || !Object.prototype.hasOwnProperty.call(content.items, itemId)) {
        return {
          ...emptyEconomyResult(state, false),
          events: [{ type: 'error', message: `Unknown Home Depot item: ${safeDescribeValue(itemId)}` }],
          soundCues: [{ id: 'ui_deny' }],
          reopenPanel: 'home_depot'
        };
      }
      if (!isValidCartQty(qty)) {
        return {
          ...emptyEconomyResult(state, false),
          events: [{ type: 'error', message: `Invalid quantity for item ${safeDescribeValue(itemId)}.` }],
          soundCues: [{ id: 'ui_deny' }],
          reopenPanel: 'home_depot'
        };
      }
      if (qty === 0) continue;
      const def = content.items[itemId];
      if (!def || !Number.isFinite(def.price) || !Number.isInteger(def.price) || def.price <= 0) {
        return {
          ...emptyEconomyResult(state, false),
          events: [{ type: 'error', message: `Invalid price for Home Depot item: ${safeDescribeValue(itemId)}` }],
          soundCues: [{ id: 'ui_deny' }],
          reopenPanel: 'home_depot'
        };
      }
      const inStockAtHomeDepot =
        def.homeDepotStock === true || (def.homeDepotStock !== false && def.category === 'material');
      if (!inStockAtHomeDepot) {
        return {
          ...emptyEconomyResult(state, false),
          events: [{ type: 'error', message: `${def.name} is not sold at Home Depot.` }],
          soundCues: [{ id: 'ui_deny' }],
          reopenPanel: 'home_depot'
        };
      }
      if (itemId === 'filament') {
        extraFilament += qty;
      } else if (itemId === 'nails') {
        extraNails += qty;
      } else if (itemId === 'screws') {
        extraScrews += qty;
      } else if (itemId === 'lumber') {
        extraLumber += qty;
      } else {
        const hasOwned =
          Object.prototype.hasOwnProperty.call(state.inventory.items, itemId) &&
          state.inventory.items[itemId] !== undefined;
        const rawOwned = hasOwned ? state.inventory.items[itemId] : 0;
        if (typeof rawOwned !== 'number' || !Number.isFinite(rawOwned) || rawOwned < 0) {
          return {
            ...emptyEconomyResult(state, false),
            events: [{ type: 'error', message: `Invalid existing inventory count for ${def.name}.` }],
            soundCues: [{ id: 'ui_deny' }],
            reopenPanel: 'home_depot'
          };
        }
        if (rawOwned + qty > MAX_ITEM_STACK) {
          return {
            ...emptyEconomyResult(state, false),
            events: [{ type: 'error', message: `Item stack cap (${MAX_ITEM_STACK}) exceeded for ${def.name}.` }],
            soundCues: [{ id: 'ui_deny' }],
            reopenPanel: 'home_depot'
          };
        }
        extraItems.push([itemId, qty]);
      }
      totalQty += qty;
      totalCost += def.price * qty;
    }
  }

  const totalNails = nails + extraNails;
  const totalScrews = screws + extraScrews;
  const totalLumber = lumber + extraLumber;

  if (totalNails > MAX_CART_QTY || totalScrews > MAX_CART_QTY || totalLumber > MAX_CART_QTY) {
    return {
      ...emptyEconomyResult(state, false),
      events: [
        {
          type: 'error',
          message: `Combined cart quantity exceeds per-transaction limit (${MAX_CART_QTY}).`
        }
      ],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }

  if (
    curNails + totalNails > MAX_MATERIAL_QTY ||
    curScrews + totalScrews > MAX_MATERIAL_QTY ||
    curLumber + totalLumber > MAX_MATERIAL_QTY ||
    curFilament + extraFilament > MAX_MATERIAL_QTY
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Material storage cap (${MAX_MATERIAL_QTY}) would be exceeded.` }],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }

  if (totalQty === 0) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: 'Cart is empty.' }],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }

  if (!Number.isSafeInteger(totalCost) || totalCost < 0) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: 'Cart total overflow rejected.' }],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }

  if (!Number.isFinite(state.dollars) || state.dollars < totalCost) {
    const displayDollars = Number.isFinite(state.dollars) ? `$${state.dollars}` : 'invalid balance';
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Need $${totalCost} (have ${displayDollars}).` }],
      dialogRequests: [
        {
          id: `hd_insufficient_${state.day}_${state.clockMinutes}`,
          speaker: 'Home Depot Clerk',
          text: Number.isFinite(state.dollars)
            ? `That comes to $${totalCost}, but you only have $${state.dollars}. Nothing was charged!`
            : `That comes to $${totalCost}, but your balance looks invalid. Nothing was charged!`,
          mood: 'warning'
        }
      ],
      soundCues: [{ id: 'ui_deny' }],
      reopenPanel: 'home_depot'
    };
  }

  const nextItems: Record<string, number> = { ...state.inventory.items };
  for (const [id, qty] of extraItems) {
    const prev =
      Object.prototype.hasOwnProperty.call(nextItems, id) && nextItems[id] !== undefined
        ? nextItems[id]!
        : 0;
    nextItems[id] = prev + qty;
  }

  const paid = applyStatDelta(
    state,
    { dollars: -totalCost },
    { skipFunMultiplier: true, skipLatePenalty: true, allowBlackout: false }
  );

  const nextMaterials: Record<string, number> = { ...paid.state.inventory.materials };
  if (extraFilament > 0) {
    nextMaterials['filament'] = curFilament + extraFilament;
  }

  const nextState: GameState = {
    ...paid.state,
    inventory: {
      ...paid.state.inventory,
      nails: curNails + totalNails,
      screws: curScrews + totalScrews,
      lumber: curLumber + totalLumber,
      items: nextItems,
      materials: nextMaterials
    }
  };

  return {
    state: nextState,
    events: [
      {
        type: 'purchase',
        message: `Bought Home Depot order for $${totalCost}.`,
        data: {
          totalCost,
          nails: totalNails,
          screws: totalScrews,
          lumber: totalLumber,
          ...(extraFilament > 0 ? { filament: extraFilament } : {})
        }
      }
    ],
    coinEvents: [],
    dialogRequests: [
      {
        id: `hd_bought_${state.day}_${state.clockMinutes}`,
        speaker: 'Home Depot Clerk',
        text: `Thanks for shopping! Order total: $${totalCost}. Need anything else?`,
        mood: 'happy'
      }
    ],
    soundCues: [{ id: 'cash_register' }],
    reopenPanel: 'home_depot',
    ok: true
  };
}

export function performHomeDepotShift(
  state: GameState,
  rng: SeededRng,
  performance = 1,
  skills: Record<string, SkillDef> = {}
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  const perf = Math.max(0.5, Math.min(1.5, Number.isFinite(performance) ? performance : 1));
  const skillBonuses = getSkillCombatBonuses(state.unlockedSkills, skills);
  const rawPay =
    (28 + state.strength * 1.4 + state.crafting * 1.8) * perf +
    rng.nextInt(0, 8) +
    skillBonuses.dollarsBonus;
  const payout = Math.max(15, Math.round(rawPay));

  const timeRes = advanceTime(state, HOME_DEPOT_SHIFT_MINUTES, { silent: false });
  if (timeRes.gameOver || timeRes.state.mode === 'game_over') {
    return {
      state: timeRes.state,
      events: timeRes.events,
      coinEvents: [],
      dialogRequests: timeRes.dialogRequests,
      soundCues: [{ id: 'game_over' }],
      ok: false
    };
  }

  const energyRes = applyStatDelta(
    timeRes.state,
    { energy: -HOME_DEPOT_SHIFT_ENERGY },
    { skills, source: 'Home Depot shift' }
  );
  if (energyRes.state.mode === 'game_over') {
    return {
      state: energyRes.state,
      events: [...timeRes.events, ...energyRes.events],
      coinEvents: [],
      dialogRequests: [...timeRes.dialogRequests, ...energyRes.dialogRequests],
      soundCues: [...energyRes.soundCues, { id: 'game_over' }],
      ok: false
    };
  }

  const statRes = applyStatDelta(
    energyRes.state,
    {
      dollars: payout,
      crafting: 1,
      strength: 1,
      xp: 25
    },
    { skills, source: 'Home Depot shift', allowBlackout: false }
  );

  return {
    state: statRes.state,
    events: [
      ...timeRes.events,
      ...energyRes.events,
      ...statRes.events,
      {
        type: 'purchase',
        message: `Worked Home Depot shift! Earned $${payout}.`,
        data: { payout, minutes: HOME_DEPOT_SHIFT_MINUTES }
      }
    ],
    coinEvents: [],
    dialogRequests: [
      ...timeRes.dialogRequests,
      ...energyRes.dialogRequests,
      ...statRes.dialogRequests,
      {
        id: `hd_shift_${statRes.state.day}_${statRes.state.clockMinutes}`,
        speaker: 'Shift Supervisor',
        text: `Great lumber stacking! Here is your $${payout} paycheck.`,
        mood: 'happy'
      }
    ],
    soundCues: [...energyRes.soundCues, ...statRes.soundCues, { id: 'cash_register' }],
    ok: true
  };
}

export function buyFuguMeal(
  state: GameState,
  mealId: string,
  rng: SeededRng,
  skills: Record<string, SkillDef> = {}
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  const isCheapMystery = state.mutators.includes('cheap_mystery_roll');
  const mysteryPrice = isCheapMystery ? FUGU_MYSTERY_ROLL_MUTATOR_PRICE : FUGU_MYSTERY_ROLL_PRICE;

  const menu: Record<string, { name: string; price: number; minutes: number }> = {
    california_roll: { name: 'California Roll', price: FUGU_CALIFORNIA_ROLL_PRICE, minutes: 30 },
    dumplings: { name: 'Steamed Dumplings', price: FUGU_DUMPLINGS_PRICE, minutes: 45 },
    bento_box: { name: 'Chef Bento Box', price: FUGU_BENTO_PRICE, minutes: 45 },
    mystery_roll: { name: 'Mystery Roll', price: mysteryPrice, minutes: 30 }
  };

  const entry =
    typeof mealId === 'string' && Object.prototype.hasOwnProperty.call(menu, mealId)
      ? menu[mealId]
      : undefined;
  if (!entry) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Unknown Fugu Express meal: ${safeDescribeValue(mealId)}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  if (!Number.isFinite(state.dollars) || state.dollars < entry.price) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Need $${entry.price} for ${entry.name}.` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const events: EngineEvent[] = [];
  const dialogRequests: DialogRequest[] = [];
  const soundCues: SoundCue[] = [{ id: 'eat_bite' }];

  const timeRes = advanceTime(state, entry.minutes, { silent: false });
  if (timeRes.gameOver || timeRes.state.mode === 'game_over') {
    return {
      state: timeRes.state,
      events: timeRes.events,
      coinEvents: [],
      dialogRequests: timeRes.dialogRequests,
      soundCues: [{ id: 'game_over' }],
      ok: false
    };
  }
  let nextState: GameState = {
    ...timeRes.state,
    statsHistory: {
      ...timeRes.state.statsHistory,
      totalMealsEaten: timeRes.state.statsHistory.totalMealsEaten + 1
    }
  };
  events.push(...timeRes.events);
  dialogRequests.push(...timeRes.dialogRequests);

  const charge = applyStatDelta(
    nextState,
    { dollars: -entry.price },
    { skipFunMultiplier: true, skipLatePenalty: true, allowBlackout: false }
  );
  nextState = charge.state;

  if (mealId === 'california_roll') {
    const res = applyStatDelta(
      nextState,
      { energy: 25, fun: 10 },
      { skills, skipFunMultiplier: true, allowBlackout: false }
    );
    nextState = res.state;
    dialogRequests.push({
      id: `fugu_cal_${nextState.day}_${nextState.clockMinutes}`,
      speaker: 'Fugu Express',
      text: 'Fresh California Roll (no cheddar, no onions!). +25 Energy, +10 Fun.',
      mood: 'happy'
    });
  } else if (mealId === 'dumplings') {
    const timer = nextState.activeSibling === 'asher' ? 240 : 120;
    const res = applyStatDelta(
      nextState,
      { energy: 45, fun: 20 },
      { skills, skipFunMultiplier: true, allowBlackout: false }
    );
    nextState = {
      ...res.state,
      buffs: {
        ...res.state.buffs,
        dumplingTimer: Math.max(res.state.buffs.dumplingTimer, timer)
      }
    };
    dialogRequests.push({
      id: `fugu_dump_${nextState.day}_${nextState.clockMinutes}`,
      speaker: 'Fugu Express',
      text:
        nextState.activeSibling === 'asher'
          ? 'Asher’s favorite Steamed Dumplings! +50% stat gains for 4 hours (240m)!'
          : 'Steamed Dumplings! +50% stat gains for 2 hours (120m)!',
      mood: 'excited'
    });
  } else if (mealId === 'bento_box') {
    if (nextState.activeSibling === 'asher') {
      const isFreshBuff = nextState.buffs.maxEnergyBuffTimer === 0;
      const prevMax = nextState.maxEnergy;
      const cappedMax = isFreshBuff ? Math.min(300, prevMax + 20) : prevMax;
      const addedMax = isFreshBuff ? Math.max(0, cappedMax - prevMax) : nextState.buffs.maxEnergyBuffAmount;
      const nextTimer = Math.max(nextState.buffs.maxEnergyBuffTimer, 240);
      // Cap maxEnergy FIRST and track exact delta, THEN restore +50 energy clamped to NEW maxEnergy
      const res = applyStatDelta(
        {
          ...nextState,
          maxEnergy: cappedMax,
          buffs: {
            ...nextState.buffs,
            maxEnergyBuffTimer: nextTimer,
            maxEnergyBuffAmount: addedMax
          }
        },
        { energy: 50, fun: 20 },
        { skills, skipFunMultiplier: true, allowBlackout: false }
      );
      nextState = res.state;
    } else {
      const res = applyStatDelta(
        nextState,
        { energy: 50, fun: 20 },
        { skills, skipFunMultiplier: true, allowBlackout: false }
      );
      nextState = {
        ...res.state,
        buffs: {
          ...res.state.buffs,
          hasBentoBonus: nextState.activeSibling === 'elliot' ? true : res.state.buffs.hasBentoBonus
        }
      };
    }
    dialogRequests.push({
      id: `fugu_bento_${nextState.day}_${nextState.clockMinutes}`,
      speaker: 'Fugu Express',
      text:
        nextState.activeSibling === 'elliot'
          ? 'Elliot’s signature Bento Box! +15% Intel & Crafting until bedtime!'
          : 'Loaded Bento Box! +50 Energy and a 4h Max Energy boost (+20)!',
      mood: 'excited'
    });
  } else if (mealId === 'mystery_roll') {
    const isGood = rng.chance(0.5);
    if (isGood) {
      const res = applyStatDelta(
        nextState,
        { energy: 40, fun: 25 },
        { skills, skipFunMultiplier: true, allowBlackout: false }
      );
      nextState = res.state;
      events.push({
        type: 'purchase',
        message: 'Mystery Roll was delicious! (+40 Energy, +25 Fun)',
        data: { mealId, outcome: 'good' }
      });
      dialogRequests.push({
        id: `fugu_mystery_good_${nextState.day}_${nextState.clockMinutes}`,
        speaker: 'Fugu Express',
        text: 'JACKPOT! Zero cheddar, zero onions — pure crispy perfection! +40 Energy, +25 Fun!',
        mood: 'excited'
      });
      soundCues.push({ id: 'victory_chime' });
    } else {
      const penalty = nextState.mutators.includes('iron_stomach') ? -15 : -30;
      const res = applyStatDelta(
        nextState,
        { energy: penalty, fun: -15 },
        {
          skills,
          source: 'Mystery Roll (cheddar & onions)',
          skipFunMultiplier: true,
          skipLatePenalty: true,
          allowBlackout: true
        }
      );
      nextState = res.state;
      events.push(...res.events, {
        type: 'purchase',
        message: `Mystery Roll had cheddar & onions! (${penalty} Energy)`,
        data: { mealId, outcome: 'bad', penalty }
      });
      dialogRequests.push(...res.dialogRequests, {
        id: `fugu_mystery_bad_${nextState.day}_${nextState.clockMinutes}`,
        speaker: 'Fugu Express',
        text: `OH NO! Hidden cheddar AND onions! ${penalty} Energy, -15 Fun!`,
        mood: 'silly'
      });
      soundCues.push(...res.soundCues, { id: 'fart_brass' });
    }
  }

  if (mealId !== 'mystery_roll') {
    events.push({
      type: 'purchase',
      message: `Ate ${entry.name} at Fugu Express ($${entry.price}).`,
      data: { mealId, price: entry.price }
    });
  }

  return {
    state: nextState,
    events,
    coinEvents: [],
    dialogRequests,
    soundCues,
    ok: true
  };
}

export function rateBurgerSpot(
  state: GameState,
  input: BurgerRatingInput,
  content?: Pick<ContentRegistry, 'foodSpots'>
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  if (
    typeof input.spotId !== 'string' ||
    POLLUTION_KEYS.has(input.spotId) ||
    !SPOT_ID_REGEX.test(input.spotId) ||
    !Number.isInteger(input.rating) ||
    input.rating < 1 ||
    input.rating > 5
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: 'Invalid spot ID or rating (must be integer 1..5).' }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  if (
    content?.foodSpots &&
    Object.keys(content.foodSpots).length > 0 &&
    !Object.prototype.hasOwnProperty.call(content.foodSpots, input.spotId)
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Unknown food spot: ${input.spotId}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const canonicalSpot =
    content?.foodSpots && Object.prototype.hasOwnProperty.call(content.foodSpots, input.spotId)
      ? content.foodSpots[input.spotId]
      : undefined;
  const resolvedSpotName = canonicalSpot?.name ?? input.spotName;
  const resolvedCategory = canonicalSpot?.category ?? input.category;

  const existingIdx = state.foodRatings.findIndex((r) => r.spotId === input.spotId);
  const coinEvents: ShaniCoinEvent[] = [];
  const nextRatings: FoodRatingEntry[] = state.foodRatings.slice();
  const isFirstVisit = existingIdx === -1;

  if (existingIdx >= 0) {
    const prev = nextRatings[existingIdx]!;
    nextRatings[existingIdx] = {
      ...prev,
      spotName: canonicalSpot?.name ?? prev.spotName,
      category: canonicalSpot?.category ?? prev.category,
      rating: input.rating,
      note: input.note,
      favoriteItem: input.favoriteItem ?? prev.favoriteItem,
      skippedZucchini: input.skippedZucchini ?? prev.skippedZucchini,
      visits: prev.visits + 1,
      dayRated: state.day
    };
  } else {
    nextRatings.push({
      spotId: input.spotId,
      spotName: resolvedSpotName,
      category: resolvedCategory,
      rating: input.rating,
      note: input.note,
      favoriteItem: input.favoriteItem,
      skippedZucchini: input.skippedZucchini,
      visits: 1,
      dayRated: state.day
    });
    coinEvents.push(getCollectibleCoinEvent('food_rating', input.spotId));
  }

  const funGain = input.rating >= 4 ? 12 : 6;
  const zucchiniBonus = input.skippedZucchini ? 5 : 0;
  const statRes = applyStatDelta(
    state,
    { fun: funGain + zucchiniBonus, energy: 15, xp: isFirstVisit ? 20 : 8 },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  const nextState: GameState = {
    ...statRes.state,
    foodRatings: nextRatings,
    statsHistory: {
      ...statRes.state.statsHistory,
      totalMealsEaten: statRes.state.statsHistory.totalMealsEaten + 1
    }
  };

  const zucchiniLine = input.skippedZucchini ? ' Bold call: skipped the zucchini! (+5 bonus Fun)' : '';
  return {
    state: nextState,
    events: [
      ...statRes.events,
      {
        type: 'collectible_unlocked',
        message: `Rated ${resolvedSpotName}: ${input.rating}/5 Awesome sauce!${zucchiniLine}`,
        data: { spotId: input.spotId, rating: input.rating, isFirstVisit }
      }
    ],
    coinEvents,
    dialogRequests: [
      {
        id: `burger_rate_${input.spotId}_${state.day}_${state.clockMinutes}`,
        speaker: resolvedSpotName,
        text: `${input.rating}/5 Awesome sauce logged!${zucchiniLine}`,
        mood: input.rating >= 4 ? 'excited' : 'happy'
      }
    ],
    soundCues: [{ id: isFirstVisit ? 'collectible_chime' : 'eat_bite' }],
    ok: true
  };
}

export function eatFreezeDriedMeal(
  state: GameState,
  mealId: string,
  content: Pick<ContentRegistry, 'items'>
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  const count =
    typeof mealId === 'string' &&
    !POLLUTION_KEYS.has(mealId) &&
    Object.prototype.hasOwnProperty.call(state.inventory.items, mealId)
      ? state.inventory.items[mealId] ?? 0
      : 0;
  const def =
    typeof mealId === 'string' && Object.prototype.hasOwnProperty.call(content.items, mealId)
      ? content.items[mealId]
      : undefined;
  if (!def || def.category !== 'freeze_dried') {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Unknown freeze-dried meal: ${safeDescribeValue(mealId)}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const wholeCount = Number.isFinite(count) ? Math.floor(count) : 0;
  if (wholeCount <= 0) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `You don't have any ${def.name} left.` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const nextItems = { ...state.inventory.items };
  if (wholeCount === 1) {
    delete nextItems[mealId];
  } else {
    nextItems[mealId] = wholeCount - 1;
  }

  const hasSaltPepper =
    (Object.prototype.hasOwnProperty.call(state.inventory.items, 'item_salt_pepper') &&
      (state.inventory.items['item_salt_pepper'] ?? 0) > 0) ||
    state.inventory.keyItems.includes('item_salt_pepper');

  let energyRestore =
    typeof def.energyRestore === 'number' && Number.isFinite(def.energyRestore) ? def.energyRestore : 25;
  let funDelta =
    typeof def.funDelta === 'number' && Number.isFinite(def.funDelta) ? def.funDelta : 10;
  let saltPepperActivated = state.buffs.saltPepperBonus;
  let dialogText = `${def.name} rehydrated!`;
  let mood: DialogRequest['mood'] = 'happy';

  const isPrankMeal = mealId === 'fd_mango_sticky_rice' || Boolean(def.isPrank);
  if (isPrankMeal) {
    energyRestore = 5;
    funDelta = -10;
    dialogText = def.prankMessage ?? 'NOT A TREAT! Wait — why is this rice pretending to be dessert?! (-10 Fun)';
    mood = 'silly';
  } else if (mealId === 'fd_alfredo' && hasSaltPepper) {
    energyRestore += 15;
    funDelta += 10;
    saltPepperActivated = true;
    dialogText = 'Freeze-Dried Alfredo + Salt & Pepper combo! Peak trail luxury (+15E, +10 Fun bonus)!';
    mood = 'excited';
  } else if (mealId === 'fd_tikka_masala' && state.activeSibling === 'elliot') {
    energyRestore += 15;
    funDelta += 15;
    dialogText = 'Elliot rates Tikka Masala 4.9/5! Extra energy & joy on the trail!';
    mood = 'excited';
  }
  if (!isPrankMeal && def.containsMilk) {
    dialogText += ' (Dairy note: contains milk!)';
  }

  const statRes = applyStatDelta(
    {
      ...state,
      inventory: { ...state.inventory, items: nextItems },
      buffs: { ...state.buffs, saltPepperBonus: saltPepperActivated },
      statsHistory: {
        ...state.statsHistory,
        totalMealsEaten: state.statsHistory.totalMealsEaten + 1
      }
    },
    { energy: energyRestore, fun: funDelta },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  return {
    state: statRes.state,
    events: [
      {
        type: 'purchase',
        message: dialogText,
        data: { mealId, containsMilk: Boolean(def.containsMilk), saltPepperActivated }
      }
    ],
    coinEvents: [],
    dialogRequests: [
      {
        id: `fd_${mealId}_${state.day}_${state.clockMinutes}`,
        speaker: 'Trail Kitchen',
        text: dialogText,
        mood
      }
    ],
    soundCues: [{ id: isPrankMeal ? 'fart_brass' : 'eat_bite' }],
    ok: true
  };
}

export function get3dPrintSuccessChance(
  state: Pick<GameState, 'crafting' | 'unlockedSkills' | 'treehouse' | 'printProgress'>,
  blueprint: PrintBlueprint,
  calibrationScore = 70,
  skills: Record<string, SkillDef> = {}
): number {
  const rawPity =
    typeof blueprint.id === 'string' &&
    !POLLUTION_KEYS.has(blueprint.id) &&
    Object.prototype.hasOwnProperty.call(state.printProgress, blueprint.id)
      ? state.printProgress[blueprint.id] ?? 0
      : 0;
  const safePity = Number.isFinite(rawPity) ? Math.max(0, rawPity) : 0;
  if (safePity >= 100) return 100;

  const safeCrafting = Number.isFinite(state.crafting) ? Math.max(0, state.crafting) : 0;
  const skillBonus = Math.min(
    20,
    Math.floor(safeCrafting * 0.8) + getSkillCombatBonuses(state.unlockedSkills, skills).printBonus
  );
  const clampedCal = Math.max(0, Math.min(100, Number.isFinite(calibrationScore) ? calibrationScore : 70));
  const calBonus = Math.max(0, Math.min(18, Math.round((clampedCal - 50) * 0.36)));
  const printerBonus =
    (blueprint.printer === 'X1C' ? 8 : 5) +
    (state.treehouse.hasAmsRiser ? 4 : 0) +
    (state.treehouse.hasCableClips ? 3 : 0);
  const safeDifficulty = Number.isFinite(blueprint.difficulty) ? blueprint.difficulty : 0;

  const rawOdds = 65 + skillBonus + calBonus + printerBonus - safeDifficulty;
  return Math.max(PRINT_MIN_ODDS, Math.min(PRINT_MAX_ODDS, Math.round(rawOdds)));
}

export function print3dBlueprint(
  state: GameState,
  blueprintId: string,
  calibrationScore: number,
  rng: SeededRng,
  content: Pick<ContentRegistry, 'blueprints' | 'skills'>
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  const bp =
    typeof blueprintId === 'string' &&
    !POLLUTION_KEYS.has(blueprintId) &&
    Object.prototype.hasOwnProperty.call(content.blueprints, blueprintId)
      ? content.blueprints[blueprintId]
      : undefined;
  if (!bp) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Unknown 3D print blueprint: ${safeDescribeValue(blueprintId)}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  if (
    !Number.isFinite(bp.filamentCost) ||
    !Number.isInteger(bp.filamentCost) ||
    bp.filamentCost < 0
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Invalid filament cost for blueprint: ${bp.name}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const materialKey = bp.materialKey ?? 'filament';
  if (typeof materialKey !== 'string' || materialKey.length === 0 || POLLUTION_KEYS.has(materialKey)) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Invalid material key: ${safeDescribeValue(materialKey)}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const hasOwnMat = Object.prototype.hasOwnProperty.call(state.inventory.materials, materialKey);
  const rawHaveMat = hasOwnMat ? state.inventory.materials[materialKey] : 0;
  if (typeof rawHaveMat !== 'number' || !Number.isFinite(rawHaveMat) || rawHaveMat < bp.filamentCost) {
    const displayHave = typeof rawHaveMat === 'number' && Number.isFinite(rawHaveMat) ? rawHaveMat : 0;
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Need ${bp.filamentCost} ${materialKey} (have ${displayHave}).` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }
  const haveMat = rawHaveMat;

  const odds = get3dPrintSuccessChance(state, bp, calibrationScore, content.skills);
  const rawPity = Object.prototype.hasOwnProperty.call(state.printProgress, bp.id)
    ? state.printProgress[bp.id] ?? 0
    : 0;
  const currentPity = Number.isFinite(rawPity) ? Math.max(0, rawPity) : 0;
  const succeeded = currentPity >= 100 || rng.chance(odds / 100);

  const timeRes = advanceTime(state, bp.craftMinutes, { silent: false });
  if (timeRes.gameOver || timeRes.state.mode === 'game_over') {
    return {
      state: timeRes.state,
      events: timeRes.events,
      coinEvents: [],
      dialogRequests: timeRes.dialogRequests,
      soundCues: [{ id: 'game_over' }],
      ok: false
    };
  }
  const energyRes = applyStatDelta(
    timeRes.state,
    { energy: -bp.energyCost },
    { skills: content.skills, source: `3D printing ${bp.name}` }
  );
  if (energyRes.state.mode === 'game_over') {
    return {
      state: energyRes.state,
      events: [...timeRes.events, ...energyRes.events],
      coinEvents: [],
      dialogRequests: [...timeRes.dialogRequests, ...energyRes.dialogRequests],
      soundCues: [...energyRes.soundCues, { id: 'game_over' }],
      ok: false
    };
  }

  if (!succeeded) {
    const refund = Math.floor(bp.filamentCost * PRINT_FAILURE_REFUND_RATIO);
    const netSpend = Math.max(0, bp.filamentCost - refund);
    const nextPity = Math.min(100, currentPity + PRINT_PITY_PER_FAILURE);

    const nextState: GameState = {
      ...energyRes.state,
      inventory: {
        ...energyRes.state.inventory,
        materials:
          hasOwnMat && bp.filamentCost > 0
            ? {
                ...energyRes.state.inventory.materials,
                [materialKey]: Math.max(0, haveMat - netSpend)
              }
            : energyRes.state.inventory.materials
      },
      printProgress: {
        ...energyRes.state.printProgress,
        [bp.id]: nextPity
      },
      statsHistory: {
        ...energyRes.state.statsHistory,
        totalPrintsFailed: energyRes.state.statsHistory.totalPrintsFailed + 1
      }
    };

    return {
      state: nextState,
      events: [
        ...timeRes.events,
        ...energyRes.events,
        {
          type: 'print_failure',
          message: `${bp.name} spaghettied! Refunded 60% filament (${refund}). Pity progress: ${nextPity}%.`,
          data: { blueprintId: bp.id, refund, pity: nextPity, odds }
        }
      ],
      coinEvents: [],
      dialogRequests: [
        ...timeRes.dialogRequests,
        ...energyRes.dialogRequests,
        {
          id: `print_fail_${bp.id}_${nextState.day}_${nextState.clockMinutes}`,
          speaker: `Bambu ${bp.printer}`,
          text: `Bed adhesion hiccup! Recovered ${refund} ${materialKey} (60% refund). Next try pity: ${nextPity}% (${nextPity >= 100 ? 'GUARANTEED!' : 'boosted'}).`,
          mood: 'silly'
        }
      ],
      soundCues: [...energyRes.soundCues, { id: 'printer_fail' }],
      ok: false
    };
  }

  // Print succeeded!
  const isFirstPrint = !energyRes.state.printsCompleted.includes(bp.id);
  const coinEvents: ShaniCoinEvent[] = isFirstPrint ? [getCollectibleCoinEvent('print_3d', bp.id)] : [];

  const nextItems = { ...energyRes.state.inventory.items };
  const safeRewardQty = Number.isFinite(bp.rewardQuantity) ? Math.max(0, Math.floor(bp.rewardQuantity)) : 0;
  if (
    typeof bp.rewardItemId === 'string' &&
    bp.rewardItemId.length > 0 &&
    !POLLUTION_KEYS.has(bp.rewardItemId)
  ) {
    const rawPrev = Object.prototype.hasOwnProperty.call(nextItems, bp.rewardItemId)
      ? nextItems[bp.rewardItemId] ?? 0
      : 0;
    const safePrev = Number.isFinite(rawPrev) ? rawPrev : 0;
    nextItems[bp.rewardItemId] = Math.min(MAX_ITEM_STACK, safePrev + safeRewardQty);
  }

  const nextTreehouse = { ...energyRes.state.treehouse };
  if (bp.treehouseUpgrade === 'cable_clips') nextTreehouse.hasCableClips = true;
  if (bp.treehouseUpgrade === 'ams_riser') nextTreehouse.hasAmsRiser = true;
  if (bp.treehouseUpgrade === 'a1_mini_desk') nextTreehouse.hasA1MiniDesk = true;

  const nextFlags =
    typeof bp.flagOnComplete === 'string' &&
    bp.flagOnComplete.length > 0 &&
    !POLLUTION_KEYS.has(bp.flagOnComplete)
      ? { ...energyRes.state.flags, [bp.flagOnComplete]: true }
      : energyRes.state.flags;

  const rewardRes = applyStatDelta(
    {
      ...energyRes.state,
      inventory: {
        ...energyRes.state.inventory,
        materials:
          hasOwnMat && bp.filamentCost > 0
            ? {
                ...energyRes.state.inventory.materials,
                [materialKey]: Math.max(0, haveMat - bp.filamentCost)
              }
            : energyRes.state.inventory.materials,
        items: nextItems
      },
      treehouse: nextTreehouse,
      flags: nextFlags,
      printsCompleted: isFirstPrint
        ? [...energyRes.state.printsCompleted, bp.id]
        : energyRes.state.printsCompleted,
      printProgress: {
        ...energyRes.state.printProgress,
        [bp.id]: 0
      },
      statsHistory: {
        ...energyRes.state.statsHistory,
        totalPrintsSucceeded: energyRes.state.statsHistory.totalPrintsSucceeded + 1
      }
    },
    { crafting: 2, xp: 30, fun: 8 },
    { skills: content.skills, allowBlackout: false }
  );

  return {
    state: rewardRes.state,
    events: [
      ...timeRes.events,
      ...energyRes.events,
      ...rewardRes.events,
      {
        type: 'print_success',
        message: `Printed ${bp.name} x${safeRewardQty} on Bambu ${bp.printer}!`,
        data: { blueprintId: bp.id, rewardItemId: bp.rewardItemId, qty: safeRewardQty, isFirstPrint, odds }
      }
    ],
    coinEvents,
    dialogRequests: [
      ...timeRes.dialogRequests,
      ...energyRes.dialogRequests,
      {
        id: `print_ok_${bp.id}_${rewardRes.state.day}_${rewardRes.state.clockMinutes}`,
        speaker: `Bambu ${bp.printer}`,
        text: `Print complete! Crafted ${bp.name} (x${safeRewardQty}).`,
        mood: 'excited'
      }
    ],
    soundCues: [...rewardRes.soundCues, { id: 'printer_done' }],
    ok: true
  };
}

export function useDogToy(state: GameState): EconomyResult {
  const res = consumeDogToy(state);
  return {
    state: res.state,
    events: res.events,
    coinEvents: [],
    dialogRequests: res.dialogRequests,
    soundCues: res.soundCues,
    ok: res.ok
  };
}

export interface TreehouseStageCost {
  stage: number;
  nails: number;
  screws: number;
  lumber: number;
}

export function getTreehouseStageCost(nextStage: number): TreehouseStageCost {
  const k = Math.max(1, Math.min(TREEHOUSE_MAX_STAGE, Math.trunc(nextStage)));
  return { stage: k, nails: 2 * k, screws: 2 * k, lumber: k };
}

export function getTotalTreehouseMaterialCost(): { nails: number; screws: number; lumber: number; dollars: number } {
  let nails = 0;
  let screws = 0;
  let lumber = 0;
  for (let k = 1; k <= TREEHOUSE_MAX_STAGE; k += 1) {
    nails += 2 * k;
    screws += 2 * k;
    lumber += k;
  }
  return {
    nails,
    screws,
    lumber,
    dollars: nails * NAIL_PRICE + screws * SCREW_PRICE + lumber * LUMBER_PRICE
  };
}

export function getTreehouseUpgradePrice(
  state: Pick<GameState, 'mutators'>,
  upgrade: 'couch' | 'tv' | 'leds' | 'cable_clips' | 'ams_riser' | 'a1_mini_desk'
): number {
  const legacy = state.mutators.includes('legacy_500_gates');
  switch (upgrade) {
    case 'couch':
      return legacy ? LEGACY_GATE_PRICE : COUCH_PRICE;
    case 'tv':
      return legacy ? LEGACY_GATE_PRICE : TV_PRICE;
    case 'leds':
      return legacy ? LEGACY_GATE_PRICE : LEDS_PRICE;
    case 'cable_clips':
      return CABLE_CLIPS_PRICE;
    case 'ams_riser':
      return AMS_RISER_PRICE;
    case 'a1_mini_desk':
      return A1_MINI_DESK_PRICE;
  }
}

export function upgradeTreehouseStage(state: GameState, skills: Record<string, SkillDef> = {}): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  if (state.treehouse.stage >= TREEHOUSE_MAX_STAGE) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: 'Treehouse structure is already at max Stage 10!' }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const nextStage = state.treehouse.stage + 1;
  const cost = getTreehouseStageCost(nextStage);
  if (
    !Number.isFinite(state.inventory.nails) ||
    !Number.isFinite(state.inventory.screws) ||
    !Number.isFinite(state.inventory.lumber) ||
    state.inventory.nails < cost.nails ||
    state.inventory.screws < cost.screws ||
    state.inventory.lumber < cost.lumber
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [
        {
          type: 'error',
          message: `Stage ${nextStage} needs ${cost.nails} Nails, ${cost.screws} Screws, ${cost.lumber} Lumber.`
        }
      ],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const timeRes = advanceTime(state, 60, { silent: false });
  if (timeRes.gameOver || timeRes.state.mode === 'game_over') {
    return {
      state: timeRes.state,
      events: timeRes.events,
      coinEvents: [],
      dialogRequests: timeRes.dialogRequests,
      soundCues: [{ id: 'game_over' }],
      ok: false
    };
  }
  const energyRes = applyStatDelta(
    timeRes.state,
    { energy: -15 },
    { skills, source: `Treehouse Stage ${nextStage}` }
  );
  if (energyRes.state.mode === 'game_over') {
    return {
      state: energyRes.state,
      events: [...timeRes.events, ...energyRes.events],
      coinEvents: [],
      dialogRequests: [...timeRes.dialogRequests, ...energyRes.dialogRequests],
      soundCues: [...energyRes.soundCues, { id: 'game_over' }],
      ok: false
    };
  }

  const statRes = applyStatDelta(
    {
      ...energyRes.state,
      inventory: {
        ...energyRes.state.inventory,
        nails: energyRes.state.inventory.nails - cost.nails,
        screws: energyRes.state.inventory.screws - cost.screws,
        lumber: energyRes.state.inventory.lumber - cost.lumber
      },
      treehouse: {
        ...energyRes.state.treehouse,
        stage: nextStage
      }
    },
    { crafting: 2, fun: 8, xp: 35 },
    { skills, allowBlackout: false }
  );

  const hookRes = checkTreehouseBossHooks(statRes.state);

  return {
    state: hookRes.state,
    events: [
      ...timeRes.events,
      ...energyRes.events,
      ...statRes.events,
      {
        type: 'treehouse_upgraded',
        message: `Treehouse upgraded to Stage ${nextStage}/10!`,
        data: { stage: nextStage }
      },
      ...hookRes.events
    ],
    coinEvents: [],
    dialogRequests: [
      ...timeRes.dialogRequests,
      ...energyRes.dialogRequests,
      ...statRes.dialogRequests,
      ...hookRes.dialogRequests
    ],
    soundCues: [...energyRes.soundCues, ...statRes.soundCues, { id: 'hammer_build' }, ...hookRes.soundCues],
    ok: true
  };
}

export function buyTreehouseUpgrade(
  state: GameState,
  upgrade: 'couch' | 'tv' | 'leds' | 'cable_clips' | 'ams_riser' | 'a1_mini_desk'
): EconomyResult {
  if (state.mode === 'game_over') {
    return emptyEconomyResult(state, false);
  }
  const flagMap: Record<typeof upgrade, keyof GameState['treehouse']> = {
    couch: 'hasCouch',
    tv: 'hasTV',
    leds: 'hasLEDs',
    cable_clips: 'hasCableClips',
    ams_riser: 'hasAmsRiser',
    a1_mini_desk: 'hasA1MiniDesk'
  };
  const labelMap: Record<typeof upgrade, string> = {
    couch: 'Treehouse Couch',
    tv: 'Treehouse TV',
    leds: 'RGB LED Strips',
    cable_clips: '3D Cable Clips',
    ams_riser: 'AMS Riser Shelf',
    a1_mini_desk: 'A1 mini Desk'
  };

  if (typeof upgrade !== 'string' || !Object.prototype.hasOwnProperty.call(flagMap, upgrade)) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Unknown treehouse upgrade: ${safeDescribeValue(upgrade)}` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  if (
    (upgrade === 'couch' || upgrade === 'tv' || upgrade === 'leds') &&
    state.treehouse.stage < TREEHOUSE_MAX_STAGE
  ) {
    return {
      ...emptyEconomyResult(state, false),
      events: [
        {
          type: 'error',
          message: `Finish Treehouse Stage ${TREEHOUSE_MAX_STAGE} before installing ${labelMap[upgrade]}.`
        }
      ],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  if (state.treehouse[flagMap[upgrade]]) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `${labelMap[upgrade]} is already installed!` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const price = getTreehouseUpgradePrice(state, upgrade);
  if (!Number.isFinite(state.dollars) || state.dollars < price) {
    return {
      ...emptyEconomyResult(state, false),
      events: [{ type: 'error', message: `Need $${price} for ${labelMap[upgrade]}.` }],
      soundCues: [{ id: 'ui_deny' }]
    };
  }

  const paid = applyStatDelta(
    state,
    { dollars: -price, fun: 15, xp: 40 },
    { skipFunMultiplier: true, allowBlackout: false }
  );

  const upgraded: GameState = {
    ...paid.state,
    treehouse: {
      ...paid.state.treehouse,
      [flagMap[upgrade]]: true
    }
  };

  const hookRes = checkTreehouseBossHooks(upgraded);

  return {
    state: hookRes.state,
    events: [
      ...paid.events,
      {
        type: 'treehouse_upgraded',
        message: `Installed ${labelMap[upgrade]} ($${price})!`,
        data: { upgrade, price }
      },
      ...hookRes.events
    ],
    coinEvents: [],
    dialogRequests: [...hookRes.dialogRequests],
    soundCues: [{ id: 'hammer_build' }, ...hookRes.soundCues],
    ok: true
  };
}

export interface BossHookCheckResult {
  state: GameState;
  events: EngineEvent[];
  dialogRequests: DialogRequest[];
  soundCues: SoundCue[];
  triggeredEnemyId?: string;
}

export function checkTreehouseBossHooks(state: GameState): BossHookCheckResult {
  if (state.mode === 'game_over') {
    return { state, events: [], dialogRequests: [], soundCues: [] };
  }
  const th = state.treehouse;

  // Act 3: Evil Hamburger Part 1 triggers when stage 10 + Couch + TV + LEDs
  if (
    th.stage >= TREEHOUSE_MAX_STAGE &&
    th.hasCouch &&
    th.hasTV &&
    th.hasLEDs &&
    !th.evilHamburgerPart1Triggered
  ) {
    return {
      state: {
        ...state,
        treehouse: {
          ...th,
          evilHamburgerPart1Triggered: true
        },
        flags: {
          ...state.flags,
          evil_hamburger_part1_unlocked: true
        }
      },
      events: [
        {
          type: 'boss_hook',
          message: 'WAIT — something is sizzling outside the Treehouse! Evil Hamburger Part 1 has arrived!',
          data: { enemyId: 'evil_hamburger_part1', act: 3 }
        }
      ],
      dialogRequests: [
        {
          id: 'evil_hamburger_part1_intro',
          speaker: 'Evil Hamburger',
          text: 'SIZZLE-STOMP! Nice Couch, TV, and LEDs... it would be a shame if someone crashed the housewarming!',
          mood: 'warning'
        }
      ],
      soundCues: [{ id: 'boss_alarm' }],
      triggeredEnemyId: 'evil_hamburger_part1'
    };
  }

  // Act 5: Evil Hamburger Part 2 triggers after Part 1 defeated AND Act 4 completed
  if (
    th.evilHamburgerPart1Defeated &&
    state.completedActs.includes(4) &&
    !th.evilHamburgerPart2Triggered
  ) {
    return {
      state: {
        ...state,
        treehouse: {
          ...th,
          evilHamburgerPart2Triggered: true
        },
        flags: {
          ...state.flags,
          evil_hamburger_part2_unlocked: true
        }
      },
      events: [
        {
          type: 'boss_hook',
          message: 'Evil Hamburger Part 2: Super Power Juice is charging up!',
          data: { enemyId: 'evil_hamburger_part2', act: 5 }
        }
      ],
      dialogRequests: [
        {
          id: 'evil_hamburger_part2_intro',
          speaker: 'Evil Hamburger (Part 2)',
          text: 'MWAHAHA! I drank the Super Power Juice! Time for the GRAND TREEHOUSE REMATCH!',
          mood: 'warning'
        }
      ],
      soundCues: [{ id: 'boss_alarm' }],
      triggeredEnemyId: 'evil_hamburger_part2'
    };
  }

  return { state, events: [], dialogRequests: [], soundCues: [] };
}
