import {
  HOME_DEPOT_SHIFT_ENERGY,
  HOME_DEPOT_SHIFT_MINUTES,
  LUMBER_PRICE,
  MAX_CART_QTY,
  NAIL_PRICE,
  SCREW_PRICE
} from '../engine/economy';
import type { SeededRng } from '../engine/rng';
import type { HomeDepotCart, MinigameResult } from '../engine/types';
import {
  advanceFixedStep,
  buildMinigameResult,
  clamp,
  computeViewportLayout,
  consumeLatchedEdges,
  createFixedStepClock,
  createHeldRepeatTracker,
  createInputLatch,
  drawFittedText,
  drawHudBar,
  drawPanelCard,
  drawRoundedRect,
  drawVectorCheck,
  drawVectorCross,
  emitSoundSafe,
  ensureRng,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  isSafeKey,
  latchHeldRepeat,
  latchInputEdges,
  resetHeldRepeatTracker,
  safeInt,
  screenToLogical,
  stepHeldRepeat,
  type FixedStepClock,
  type HeldRepeatTracker,
  type InputLatch,
  type ViewportLayout
} from './shared';
import type { MinigameContext, MinigameController, MinigameInputState } from './types';

const LOGICAL_W = 900;
const LOGICAL_H = 540;
const SHIFT_DURATION_SEC = 45.0;
const MAX_ORDERS = 10;
const FEEDBACK_SEC = 0.35;

export const FILAMENT_PRICE = 12;

export type HomeDepotSku = 'nails' | 'screws' | 'lumber' | 'filament';

export const HOME_DEPOT_PRICES: Readonly<Record<HomeDepotSku, number>> = {
  nails: NAIL_PRICE,
  screws: SCREW_PRICE,
  lumber: LUMBER_PRICE,
  filament: FILAMENT_PRICE
};

const SKU_ORDER: readonly HomeDepotSku[] = ['nails', 'screws', 'lumber', 'filament'] as const;

const SKU_META: Readonly<Record<HomeDepotSku, { label: string; color: string; short: string }>> = {
  nails: { label: 'Nails ($2)', color: '#94a3b8', short: 'NAILS' },
  screws: { label: 'Screws ($2)', color: '#fbbf24', short: 'SCREWS' },
  lumber: { label: 'Lumber ($6)', color: '#b45309', short: 'LUMBER' },
  filament: { label: 'Filament ($12)', color: '#38bdf8', short: 'FILAMENT' }
};

// --- Pure Home Depot Cart Helpers (clamped 0..MAX_CART_QTY, rejects NaN, zero keepOpen bugs) ---

export type HomeDepotCartState = Record<HomeDepotSku, number>;

export function createCartState(): HomeDepotCartState {
  return { nails: 0, screws: 0, lumber: 0, filament: 0 };
}

export function setCartQty(cart: HomeDepotCartState, sku: HomeDepotSku, rawQty: number): HomeDepotCartState {
  if (!isSafeKey(sku) || !Object.prototype.hasOwnProperty.call(HOME_DEPOT_PRICES, sku)) {
    return { ...cart };
  }
  if (!Number.isFinite(rawQty)) {
    return { ...cart };
  }
  const nextQty = safeInt(Math.floor(rawQty), 0, MAX_CART_QTY);
  return { ...cart, [sku]: nextQty };
}

export function adjustCartQty(cart: HomeDepotCartState, sku: HomeDepotSku, delta: number): HomeDepotCartState {
  if (!isSafeKey(sku) || !Object.prototype.hasOwnProperty.call(HOME_DEPOT_PRICES, sku)) {
    return { ...cart };
  }
  if (!Number.isFinite(delta)) {
    return { ...cart };
  }
  const rawCurrent = Object.prototype.hasOwnProperty.call(cart, sku) ? cart[sku] : 0;
  const current = Number.isFinite(rawCurrent) ? rawCurrent : 0;
  return setCartQty(cart, sku, current + Math.trunc(delta));
}

export function computeCartTotal(cart: HomeDepotCartState): number {
  let total = 0;
  for (const sku of SKU_ORDER) {
    const rawQty = Object.prototype.hasOwnProperty.call(cart, sku) ? cart[sku] : 0;
    const qty = Number.isFinite(rawQty) ? clamp(Math.floor(rawQty), 0, MAX_CART_QTY) : 0;
    total += qty * HOME_DEPOT_PRICES[sku];
  }
  return total;
}

// src/engine/economy.ts:buyHomeDepotCart() routes items.filament directly to inventory.materials.filament.
export function toEngineCartPayload(
  cart: HomeDepotCartState & { items?: Record<string, number> }
): HomeDepotCart {
  const nails = Number.isFinite(cart?.nails) ? safeInt(Math.floor(cart.nails), 0, MAX_CART_QTY) : 0;
  const screws = Number.isFinite(cart?.screws) ? safeInt(Math.floor(cart.screws), 0, MAX_CART_QTY) : 0;
  const lumber = Number.isFinite(cart?.lumber) ? safeInt(Math.floor(cart.lumber), 0, MAX_CART_QTY) : 0;
  const filament = Number.isFinite(cart?.filament) ? safeInt(Math.floor(cart.filament), 0, MAX_CART_QTY) : 0;
  const items: Record<string, number> = {};
  if (cart?.items && typeof cart.items === 'object') {
    for (const [k, v] of Object.entries(cart.items)) {
      if (isSafeKey(k) && typeof v === 'number' && Number.isFinite(v)) {
        const qty = safeInt(Math.floor(v), 0, MAX_CART_QTY);
        if (qty > 0) {
          items[k] = qty;
        }
      }
    }
  }
  if (filament > 0) {
    items['filament'] = filament;
  } else {
    delete items['filament'];
  }
  return { nails, screws, lumber, items };
}

export function clearCart(): HomeDepotCartState {
  return createCartState();
}

export function computeHomeDepotShiftPayout(
  strength: number,
  crafting: number,
  performance: number,
  bonusJitter = 0
): number {
  const perf = clamp(performance, 0.5, 1.5);
  const safeStr = Number.isFinite(strength) ? Math.max(0, strength) : 0;
  const safeCraft = Number.isFinite(crafting) ? Math.max(0, crafting) : 0;
  const safeJitter = Number.isFinite(bonusJitter) ? clamp(Math.round(bonusJitter), 0, 8) : 0;
  return Math.max(15, Math.round((28 + safeStr * 1.4 + safeCraft * 1.8) * perf + safeJitter));
}

interface OrderTicket {
  id: number;
  sku: HomeDepotSku;
  qty: number;
}

const BIN_RECTS = [
  { x: 52, y: 356, w: 184, h: 92 },
  { x: 256, y: 356, w: 184, h: 92 },
  { x: 460, y: 356, w: 184, h: 92 },
  { x: 664, y: 356, w: 184, h: 92 }
] as const;

export function createHomeDepotShiftMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let rng: SeededRng = ensureRng(undefined, 'home_depot_shift');
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let orders: OrderTicket[] = [];
  let orderIdx = 0;
  let selectedLane = 0;
  let timeLeft = SHIFT_DURATION_SEC;
  let correctCount = 0;
  let wrongCount = 0;
  let beltOffset = 0;
  let feedbackTimer = 0;
  let lastOk: boolean | null = null;
  let lastBanner = 'Sort incoming orders into matching hardware bins!';
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldLeft = false;
  let heldRight = false;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const makeOrders = (r: SeededRng): OrderTicket[] => {
    const list: OrderTicket[] = [];
    for (let i = 0; i < MAX_ORDERS; i += 1) {
      const sku = SKU_ORDER[r.nextInt(0, SKU_ORDER.length - 1)] ?? 'nails';
      list.push({ id: i + 1, sku, qty: r.nextInt(2, 12) });
    }
    return list;
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    rng = ensureRng(nextCtx.rng, 'home_depot_shift');
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    orders = makeOrders(rng);
    orderIdx = 0;
    selectedLane = 0;
    timeLeft = SHIFT_DURATION_SEC;
    correctCount = 0;
    wrongCount = 0;
    beltOffset = 0;
    feedbackTimer = 0;
    lastOk = null;
    lastBanner = 'Sort incoming orders into matching hardware bins!';
    resetHeldRepeatTracker(hTracker);
    heldLeft = false;
    heldRight = false;
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
  };

  const currentOrder = (): OrderTicket => {
    return orders[orderIdx] ?? { id: MAX_ORDERS, sku: 'nails', qty: 4 };
  };

  const computePerformance = (): number => {
    const accuracy = correctCount / MAX_ORDERS;
    const speedBonus = correctCount >= MAX_ORDERS ? (timeLeft / SHIFT_DURATION_SEC) * 0.35 : 0;
    return clamp(0.5 + accuracy * 0.85 + speedBonus, 0.5, 1.5);
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    const perf = computePerformance();
    const safeStrength = Number.isFinite(ctx.state?.strength) ? ctx.state.strength : 0;
    const safeCrafting = Number.isFinite(ctx.state?.crafting) ? ctx.state.crafting : 0;
    const safeEnergy = Number.isFinite(ctx.state?.energy) ? Math.max(0, ctx.state.energy) : 0;
    const payout =
      correctCount <= 0
        ? 0
        : computeHomeDepotShiftPayout(safeStrength, safeCrafting, perf, rng.nextInt(0, 8));
    const completed = correctCount >= 5;
    const score = correctCount * 35 + Math.round(timeLeft * 2) - wrongCount * 10;
    const summaryText = `Home Depot shift done! Sorted ${correctCount}/${MAX_ORDERS} orders (Perf ${perf.toFixed(2)}x, Pay $${payout}).`;
    const result = buildMinigameResult({
      minigameId: 'home_depot_shift',
      completed,
      score: Math.max(0, score),
      statRewards: {
        dollars: payout,
        strength: 3,
        crafting: 3,
        energy: -Math.min(HOME_DEPOT_SHIFT_ENERGY, safeEnergy),
        xp: Math.max(20, correctCount * 6)
      },
      minutesSpent: HOME_DEPOT_SHIFT_MINUTES,
      summaryText,
      soundCues: [{ id: completed ? 'coin_pickup' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'coin_pickup' : 'ui_cancel');
    ctx.finish(result);
  };

  const pickLane = (lane: number): void => {
    if (finished || !ctx || feedbackTimer > 0) return;
    if (!Number.isFinite(lane) || !Number.isInteger(lane) || lane < 0 || lane >= SKU_ORDER.length) {
      emitSoundSafe(ctx, 'ui_deny');
      return;
    }
    selectedLane = lane;
    const chosenSku = SKU_ORDER[lane];
    const order = currentOrder();
    if (chosenSku === order.sku) {
      correctCount += 1;
      lastOk = true;
      lastBanner = `Sorted #${order.id}: ${order.qty}x ${SKU_META[order.sku].short}!`;
      emitSoundSafe(ctx, 'ui_confirm');
    } else {
      wrongCount += 1;
      lastOk = false;
      lastBanner = `Wrong aisle! Needed ${SKU_META[order.sku].short}.`;
      emitSoundSafe(ctx, 'ui_deny');
    }
    feedbackTimer = FEEDBACK_SEC;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    beltOffset = (beltOffset + dt * 95) % 48;
    timeLeft = Math.max(0, timeLeft - dt);
    const edges = consumeLatchedEdges(latch);

    if (feedbackTimer > 0) {
      feedbackTimer = Math.max(0, feedbackTimer - dt);
      if (feedbackTimer === 0) {
        orderIdx += 1;
        lastOk = null;
        if (orderIdx >= MAX_ORDERS || timeLeft <= 0) {
          finishOnce();
          return;
        }
      }
      return;
    }

    if (timeLeft <= 0) {
      finishOnce();
      return;
    }

    const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
    if (hDir < 0 && selectedLane > 0) selectedLane -= 1;
    else if (hDir > 0 && selectedLane < SKU_ORDER.length - 1) selectedLane += 1;

    if (edges.actionJustPressed) {
      pickLane(selectedLane);
    }
  };

  return {
    id: 'home_depot_shift',
    title: 'Home Depot Work Shift',

    mount(nextCtx: MinigameContext): void {
      resetAll(nextCtx);
    },

    update(dt: number, input: MinigameInputState): void {
      if (finished || !ctx) return;
      if (input.cancelJustPressed) {
        finished = true;
        ctx.cancel();
        return;
      }
      if (!Number.isFinite(dt) || dt <= 0) return;
      heldLeft = input.left;
      heldRight = input.right;
      latchHeldRepeat(hTracker, heldLeft, heldRight);
      latchInputEdges(latch, input);
      advanceFixedStep(clock, dt, stepFixed);
    },

    handleAction(type: string, payload?: unknown): void {
      if (!ctx || finished) return;
      if (type === 'cancel') {
        finished = true;
        ctx.cancel();
        return;
      }
      if (type === 'move_lane') {
        if (payload === 'left') selectedLane = Math.max(0, selectedLane - 1);
        else if (payload === 'right') selectedLane = Math.min(SKU_ORDER.length - 1, selectedLane + 1);
        else if (typeof payload === 'number' && Number.isFinite(payload)) {
          selectedLane = clamp(selectedLane + Math.trunc(payload), 0, SKU_ORDER.length - 1);
        }
        return;
      }
      if (type === 'pick_bin') {
        if (
          typeof payload === 'number' &&
          Number.isFinite(payload) &&
          Number.isInteger(payload) &&
          payload >= 0 &&
          payload < SKU_ORDER.length
        ) {
          pickLane(payload);
        } else if (typeof payload === 'string') {
          const idx = SKU_ORDER.indexOf(payload as HomeDepotSku);
          if (idx >= 0) pickLane(idx);
          else emitSoundSafe(ctx, 'ui_deny');
        } else {
          emitSoundSafe(ctx, 'ui_deny');
        }
        return;
      }
      if (type === 'confirm' || type === 'action') {
        pickLane(selectedLane);
        return;
      }
      if (type === 'pointer_tap' && payload && typeof payload === 'object') {
        const pt = payload as { x?: number; y?: number; width?: number; height?: number };
        const layout =
          typeof pt.width === 'number' && pt.width > 0 && typeof pt.height === 'number' && pt.height > 0
            ? computeViewportLayout(pt.width, pt.height, LOGICAL_W, LOGICAL_H)
            : lastLayout;
        const mapped = screenToLogical(pt.x, pt.y, layout);
        if (!mapped) return;
        for (let i = 0; i < BIN_RECTS.length; i += 1) {
          const r = BIN_RECTS[i]!;
          if (isPointInRect(mapped.x, mapped.y, r.x, r.y, r.w, r.h)) {
            pickLane(i);
            return;
          }
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const order = currentOrder();

      c.save();
      c.fillStyle = '#1c1917';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Orange apron warehouse wall
      c.fillStyle = '#ea580c';
      c.fillRect(0, 0, LOGICAL_W, 88);
      drawFittedText(c, 'HOME DEPOT WORK SHIFT — ORDER SORT', 40, 44, 540, 20, '#ffffff', 'left', 'bold');
      drawFittedText(c, `3h Shift  |  -${HOME_DEPOT_SHIFT_ENERGY} Energy  |  Perf ${computePerformance().toFixed(2)}x`, 40, 70, 520, 14, '#ffedd5', 'left');

      drawHudBar(c, 600, 26, 260, 18, timeLeft / SHIFT_DURATION_SEC, '#fde047', '#431407', '#fed7aa');
      drawFittedText(c, `${timeLeft.toFixed(1)}s  |  ${orderIdx + 1}/${MAX_ORDERS}`, 730, 70, 240, 15, '#ffffff', 'center', 'bold');

      // Conveyor belt
      drawRoundedRect(c, 40, 178, LOGICAL_W - 80, 92, 12, '#334155', '#64748b', 4);
      c.strokeStyle = '#475569';
      c.lineWidth = 4;
      for (let x = 48 + beltOffset; x < LOGICAL_W - 52; x += 48) {
        c.beginPath();
        c.moveTo(x, 184);
        c.lineTo(x - 10, 264);
        c.stroke();
      }

      // Active crate on conveyor
      const meta = SKU_META[order.sku];
      drawRoundedRect(c, 330, 124, 240, 118, 12, '#fef3c7', meta.color, 5);
      drawRoundedRect(c, 350, 138, 200, 32, 6, meta.color);
      drawFittedText(c, `ORDER #${order.id}`, 450, 160, 180, 16, '#0f172a', 'center', 'bold');
      drawFittedText(c, `${order.qty}x ${meta.short}`, 450, 204, 210, 26, '#0f172a', 'center', 'bold');
      drawFittedText(c, `$${HOME_DEPOT_PRICES[order.sku]} ea`, 450, 229, 160, 14, '#78350f', 'center');

      // Next order preview
      const next = orders[orderIdx + 1];
      if (next) {
        drawRoundedRect(c, 650, 166, 150, 76, 8, 'rgba(254, 243, 199, 0.72)', SKU_META[next.sku].color, 2);
        drawFittedText(c, `NEXT: ${SKU_META[next.sku].short}`, 725, 209, 134, 14, '#0f172a', 'center', 'bold');
      }

      // Feedback banner
      drawPanelCard(c, 160, 286, 580, 48, 'rgba(15, 23, 42, 0.9)', lastOk === true ? '#4ade80' : lastOk === false ? '#f87171' : '#f97316');
      if (lastOk === true) drawVectorCheck(c, 194, 310, 22, '#4ade80', 4);
      if (lastOk === false) drawVectorCross(c, 194, 310, 20, '#f87171', 4);
      drawFittedText(c, lastBanner, 458, 316, 480, 16, '#f8fafc', 'center', 'bold');

      // 4 Hardware bins
      for (let i = 0; i < BIN_RECTS.length; i += 1) {
        const r = BIN_RECTS[i]!;
        const sku = SKU_ORDER[i]!;
        const sm = SKU_META[sku];
        const sel = i === selectedLane;
        drawRoundedRect(c, r.x, r.y, r.w, r.h, 12, sel ? '#292524' : '#0f172a', sel ? '#fde047' : sm.color, sel ? 4 : 2);
        drawRoundedRect(c, r.x + 12, r.y + 12, r.w - 24, 14, 5, sm.color);
        drawFittedText(c, sm.short, r.x + r.w * 0.5, r.y + 52, r.w - 24, 20, '#f8fafc', 'center', 'bold');
        drawFittedText(c, `${i + 1}) ${sm.label}`, r.x + r.w * 0.5, r.y + 76, r.w - 24, 13, '#cbd5e1', 'center');
      }

      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          'Arrows + Space or Click Bin (1-4)  |  Esc Cancel',
          'Tap the Matching Hardware Bin  |  Back Cancel'
        ),
        LOGICAL_W * 0.5,
        494,
        780,
        14,
        '#fed7aa',
        'center',
        'bold'
      );

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      const order = currentOrder();
      return [
        { label: 'Order', value: `${order.qty}x ${SKU_META[order.sku].short}` },
        { label: 'Sorted', value: `${correctCount}/${MAX_ORDERS}` },
        { label: 'Mistakes', value: `${wrongCount}` },
        { label: 'Time Left', value: `${timeLeft.toFixed(1)}s` },
        { label: 'Perf', value: `${computePerformance().toFixed(2)}x` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
