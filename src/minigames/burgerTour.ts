import type { MinigameResult } from '../engine/types';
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
  drawPanelCard,
  drawRoundedRect,
  drawVectorCheck,
  drawVectorStar,
  emitSoundSafe,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  isSafeKey,
  latchHeldRepeat,
  latchInputEdges,
  resetHeldRepeatTracker,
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

export const AWESOME_SAUCE_LABELS: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: '1 - Would not eat again',
  2: "2 - Would eat if it's the only thing",
  3: '3 - It was fine. No regrets trying.',
  4: '4 - I want that. Keep it in the rotation.',
  5: '5 - Awesome sauce'
};

export interface BurgerTourSpot {
  readonly spotId: string;
  readonly name: string;
  readonly shortName: string;
  readonly highlight: string;
  readonly familyRef: number;
  readonly hasZucchiniTrap?: boolean;
  readonly asherBonusTag?: string;
  readonly elliotBonusTag?: string;
}

export const BURGER_TOUR_SPOTS: readonly BurgerTourSpot[] = [
  {
    spotId: 'wendys_baseline',
    name: "Wendy's (Baseline)",
    shortName: "Wendy's",
    highlight: 'Official straight 3s baseline across the board.',
    familyRef: 3.0
  },
  {
    spotId: 'chick_fil_a',
    name: 'Chick-fil-A',
    shortName: 'Chick-fil-A',
    highlight: 'Burger 5/5 Awesome sauce! Fries 4.25/5!',
    familyRef: 5.0
  },
  {
    spotId: 'limerick_junction',
    name: 'Limerick Junction',
    shortName: 'Limerick',
    highlight: '5/5 burger and 5/5 fries — Kim & Kyle gold standard!',
    familyRef: 5.0
  },
  {
    spotId: 'moxie_burger',
    name: 'Moxie Burger',
    shortName: 'Moxie',
    highlight: 'skip the zucchini even if kyle says it will be different this time — Adult size burger!',
    familyRef: 4.25,
    hasZucchiniTrap: true,
    elliotBonusTag: 'Adult size burger'
  },
  {
    spotId: 'freddys',
    name: "Freddy's Frozen Custard & Steakburgers",
    shortName: "Freddy's",
    highlight: 'Fun skinny fries (decoy 3/5 taste!)',
    familyRef: 3.5
  },
  {
    spotId: 'cookout',
    name: 'Cookout',
    shortName: 'Cookout',
    highlight: 'Doritos walkin taco beats onion rings!',
    familyRef: 4.25,
    asherBonusTag: 'Doritos walkin taco'
  },
  {
    spotId: 'hardees',
    name: "Hardee's",
    shortName: "Hardee's",
    highlight: 'Egg and cheese biscuit is amazing!',
    familyRef: 4.0
  },
  {
    spotId: 'marietta_melt_yard',
    name: 'Marietta Melt Yard',
    shortName: 'Melt Yard',
    highlight: 'Toasty local stop near the Marietta square.',
    familyRef: 4.0
  },
  {
    spotId: 'del_taco',
    name: 'Del Taco',
    shortName: 'Del Taco',
    highlight: 'Roadtrip taco curveball with crinkle fries.',
    familyRef: 3.25
  },
  {
    spotId: 'culvers',
    name: "Culver's",
    shortName: "Culver's",
    highlight: 'Verdict: burger too salty and greasy last time.',
    familyRef: 2.5
  }
] as const;

export interface BurgerRatingRecord {
  spotId: string;
  spotName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  skippedZucchini: boolean;
}

export function isValidAwesomeRating(rating: unknown): rating is 1 | 2 | 3 | 4 | 5 {
  return typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 5;
}

const SPOT_CARD_RECTS = BURGER_TOUR_SPOTS.map((_, idx) => {
  const col = idx % 5;
  const row = Math.floor(idx / 5);
  return { x: 34 + col * 168, y: 92 + row * 94, w: 158, h: 82 };
});

const STAR_BTN_RECTS = [0, 1, 2, 3, 4].map((i) => ({
  x: 112 + i * 136,
  y: 356,
  w: 116,
  h: 58
}));

const BLUFF_BTN = { x: 642, y: 428, w: 204, h: 48 };
const FINISH_BTN = { x: 642, y: 482, w: 204, h: 42 };

export function createBurgerTourMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let selectedSpotIdx = 0;
  let draftRating: 1 | 2 | 3 | 4 | 5 = 3;
  let ratings: BurgerRatingRecord[] = [];
  let bluffActive = false;
  let bluffCursor = 0;
  let bluffDir: 1 | -1 = 1;
  let bluffDodged = false;
  let bonusPoints = 0;
  let banner = 'Rate spots on the 1-5 Awesome sauce scale!';
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let vTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldLeft = false;
  let heldRight = false;
  let heldUp = false;
  let heldDown = false;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const syncDraftRating = (): void => {
    const spot = BURGER_TOUR_SPOTS[selectedSpotIdx];
    if (!spot) return;
    const rec = ratings.find((r) => r.spotId === spot.spotId);
    draftRating = rec ? rec.rating : (clamp(Math.round(spot.familyRef), 1, 5) as 1 | 2 | 3 | 4 | 5);
  };

  const getRatingFor = (spotId: string): BurgerRatingRecord | undefined => {
    return ratings.find((r) => r.spotId === spotId);
  };

  const upsertRating = (spot: BurgerTourSpot, rating: 1 | 2 | 3 | 4 | 5): void => {
    const existingIdx = ratings.findIndex((r) => r.spotId === spot.spotId);
    const record: BurgerRatingRecord = {
      spotId: spot.spotId,
      spotName: spot.name,
      rating,
      skippedZucchini: spot.hasZucchiniTrap ? bluffDodged : false
    };
    if (existingIdx >= 0) {
      // Strictly overwrite in place — zero duplicate entries!
      ratings[existingIdx] = record;
      banner = `Updated ${spot.shortName}: ${AWESOME_SAUCE_LABELS[rating]}`;
    } else {
      ratings.push(record);
      banner = `Rated ${spot.shortName}: ${AWESOME_SAUCE_LABELS[rating]}`;
      if (spot.asherBonusTag && ctx?.character === 'asher') {
        bonusPoints += 30;
        banner = `Asher bonus! ${spot.asherBonusTag} (+30)`;
      } else if (spot.elliotBonusTag && ctx?.character === 'elliot') {
        bonusPoints += 30;
        banner = `Elliot bonus! ${spot.elliotBonusTag} (+30)`;
      }
    }
    emitSoundSafe(ctx, 'ui_confirm');
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    selectedSpotIdx = 0;
    draftRating = 3;
    ratings = [];
    bluffActive = false;
    bluffCursor = 0;
    bluffDir = 1;
    bluffDodged = false;
    bonusPoints = 0;
    banner = 'Rate BurgerPallooza spots on the 1-5 Awesome sauce scale!';
    resetHeldRepeatTracker(hTracker);
    resetHeldRepeatTracker(vTracker);
    heldLeft = false;
    heldRight = false;
    heldUp = false;
    heldDown = false;
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    const uniqueCount = ratings.length;
    const completed = uniqueCount >= 3;
    const score = uniqueCount * 25 + bonusPoints;
    const summaryText = completed
      ? `BurgerPallooza tour logged ${uniqueCount}/10 unique spots${bluffDodged ? ' & dodged Dad’s zucchini!' : '!'} Score ${score}.`
      : `Quick bite logged (${uniqueCount}/10 spots). Rate at least 3 spots to complete the tour!`;
    const result = buildMinigameResult({
      minigameId: 'burger_tour',
      completed,
      score,
      statRewards: {
        fun: Math.max(4, uniqueCount * 2 + (bluffDodged ? 6 : 0)),
        energy: Math.min(20, uniqueCount * 3),
        xp: Math.max(12, uniqueCount * 8)
      },
      minutesSpent: 35,
      summaryText,
      soundCues: [{ id: completed ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const startBluff = (): void => {
    if (finished || bluffDodged) return;
    bluffActive = true;
    bluffCursor = 0;
    bluffDir = 1;
    banner = 'Kyle says it will be different this time — HIT SKIP in the green zone!';
    emitSoundSafe(ctx, 'ui_confirm', 0.6, 1.2);
  };

  const strikeBluff = (): boolean => {
    if (!bluffActive || bluffDodged) return false;
    bluffActive = false;
    const hit = Math.abs(bluffCursor - 0.5) <= 0.18;
    if (hit) {
      bluffDodged = true;
      bonusPoints += 50;
      banner = 'DODGED! Skipped the zucchini even with Dad’s bluff! (+50)';
      const moxieIdx = ratings.findIndex((r) => r.spotId === 'moxie_burger');
      if (moxieIdx >= 0) {
        ratings[moxieIdx] = { ...ratings[moxieIdx]!, skippedZucchini: true };
      }
      emitSoundSafe(ctx, 'coin_pickup');
      return true;
    }
    banner = 'Oops — Kyle snuck zucchini fries onto the tray! Retry anytime.';
    emitSoundSafe(ctx, 'fart_brass');
    return false;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    const edges = consumeLatchedEdges(latch);

    if (bluffActive) {
      bluffCursor += bluffDir * 1.45 * dt;
      if (bluffCursor >= 1) {
        bluffCursor = 1;
        bluffDir = -1;
      } else if (bluffCursor <= 0) {
        bluffCursor = 0;
        bluffDir = 1;
      }
      if (edges.actionJustPressed || edges.secondaryJustPressed) {
        strikeBluff();
      }
      return;
    }

    const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
    if (hDir < 0 && selectedSpotIdx > 0) {
      selectedSpotIdx -= 1;
      syncDraftRating();
    } else if (hDir > 0 && selectedSpotIdx < BURGER_TOUR_SPOTS.length - 1) {
      selectedSpotIdx += 1;
      syncDraftRating();
    }

    const vDir = stepHeldRepeat(vTracker, heldDown, heldUp, dt);
    if (vDir !== 0) {
      draftRating = clamp(draftRating + vDir, 1, 5) as 1 | 2 | 3 | 4 | 5;
      banner = `Draft rating: ${AWESOME_SAUCE_LABELS[draftRating]}`;
    }

    if (edges.secondaryJustPressed) {
      const spot = BURGER_TOUR_SPOTS[selectedSpotIdx];
      if (!bluffDodged && spot?.hasZucchiniTrap) {
        startBluff();
      } else if (ratings.length >= 3) {
        finishOnce();
      } else if (!bluffDodged) {
        startBluff();
      }
      return;
    }

    if (edges.actionJustPressed) {
      const spot = BURGER_TOUR_SPOTS[selectedSpotIdx];
      if (spot) {
        upsertRating(spot, draftRating);
      }
    }
  };

  return {
    id: 'burger_tour',
    title: 'BurgerPallooza Tour',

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
      heldUp = input.up;
      heldDown = input.down;
      latchHeldRepeat(hTracker, heldLeft, heldRight);
      latchHeldRepeat(vTracker, heldDown, heldUp);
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
      if (type === 'select_spot') {
        if (typeof payload === 'number' && Number.isFinite(payload)) {
          selectedSpotIdx = clamp(Math.floor(payload), 0, BURGER_TOUR_SPOTS.length - 1);
          syncDraftRating();
        } else if (typeof payload === 'string' && isSafeKey(payload)) {
          const idx = BURGER_TOUR_SPOTS.findIndex((s) => s.spotId === payload);
          if (idx >= 0) {
            selectedSpotIdx = idx;
            syncDraftRating();
          }
        }
        return;
      }
      if (type === 'rate') {
        if (payload && typeof payload === 'object') {
          const obj = payload as { spotId?: unknown; rating?: unknown };
          if (!isValidAwesomeRating(obj.rating)) {
            banner = 'Rating must be an integer from 1 to 5 (Awesome sauce)!';
            emitSoundSafe(ctx, 'ui_deny');
            return;
          }
          if (obj.spotId !== undefined) {
            if (!isSafeKey(obj.spotId)) {
              banner = 'Unknown burger spot rejected!';
              emitSoundSafe(ctx, 'ui_deny');
              return;
            }
            const idx = BURGER_TOUR_SPOTS.findIndex((s) => s.spotId === obj.spotId);
            if (idx < 0) {
              banner = 'Unknown burger spot rejected!';
              emitSoundSafe(ctx, 'ui_deny');
              return;
            }
            selectedSpotIdx = idx;
            draftRating = obj.rating;
            upsertRating(BURGER_TOUR_SPOTS[idx]!, obj.rating);
            return;
          }
          const spot = BURGER_TOUR_SPOTS[selectedSpotIdx];
          if (spot) {
            draftRating = obj.rating;
            upsertRating(spot, obj.rating);
          }
          return;
        }
        if (isValidAwesomeRating(payload)) {
          const spot = BURGER_TOUR_SPOTS[selectedSpotIdx];
          if (spot) {
            draftRating = payload;
            upsertRating(spot, payload);
          }
        } else {
          banner = 'Rating rejected — enter integer 1 to 5!';
          emitSoundSafe(ctx, 'ui_deny');
        }
        return;
      }
      if (type === 'start_bluff') {
        startBluff();
        return;
      }
      if (type === 'bluff_strike') {
        strikeBluff();
        return;
      }
      if (type === 'finish_tour') {
        finishOnce();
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

        if (bluffActive) {
          strikeBluff();
          return;
        }
        for (let i = 0; i < SPOT_CARD_RECTS.length; i += 1) {
          const r = SPOT_CARD_RECTS[i]!;
          if (isPointInRect(mapped.x, mapped.y, r.x, r.y, r.w, r.h)) {
            selectedSpotIdx = i;
            syncDraftRating();
            return;
          }
        }
        for (let i = 0; i < STAR_BTN_RECTS.length; i += 1) {
          const r = STAR_BTN_RECTS[i]!;
          if (isPointInRect(mapped.x, mapped.y, r.x, r.y, r.w, r.h)) {
            const spot = BURGER_TOUR_SPOTS[selectedSpotIdx];
            if (spot) {
              draftRating = (i + 1) as 1 | 2 | 3 | 4 | 5;
              upsertRating(spot, draftRating);
            }
            return;
          }
        }
        if (isPointInRect(mapped.x, mapped.y, BLUFF_BTN.x, BLUFF_BTN.y, BLUFF_BTN.w, BLUFF_BTN.h)) {
          startBluff();
          return;
        }
        if (isPointInRect(mapped.x, mapped.y, FINISH_BTN.x, FINISH_BTN.y, FINISH_BTN.w, FINISH_BTN.h)) {
          finishOnce();
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const spot = BURGER_TOUR_SPOTS[selectedSpotIdx] ?? BURGER_TOUR_SPOTS[0]!;
      const saved = getRatingFor(spot.spotId);

      c.save();
      c.fillStyle = '#450a0a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Retro diner checkered top strip
      for (let x = 0; x < LOGICAL_W; x += 28) {
        c.fillStyle = Math.floor(x / 28) % 2 === 0 ? '#f8fafc' : '#dc2626';
        c.fillRect(x, 0, 28, 18);
      }

      drawPanelCard(c, 34, 24, LOGICAL_W - 68, 56, 'rgba(30, 10, 10, 0.92)', '#fbbf24');
      drawFittedText(c, 'BURGERPALLOOZA TOUR — 1-5 AWESOME SAUCE SCALE', 54, 52, 560, 20, '#fef08a', 'left', 'bold');
      drawFittedText(c, `Rated ${ratings.length}/10  |  Zucchini: ${bluffDodged ? 'SKIPPED!' : 'Beware Dad'}`, 846, 52, 260, 14, bluffDodged ? '#4ade80' : '#fca5a5', 'right', 'bold');

      // 10 diner booth cards
      for (let i = 0; i < BURGER_TOUR_SPOTS.length; i += 1) {
        const s = BURGER_TOUR_SPOTS[i]!;
        const r = SPOT_CARD_RECTS[i]!;
        const rec = getRatingFor(s.spotId);
        const sel = i === selectedSpotIdx;
        drawRoundedRect(c, r.x, r.y, r.w, r.h, 10, sel ? '#7f1d1d' : '#1e1b18', sel ? '#fde047' : rec ? '#4ade80' : '#78716c', sel ? 3 : 2);
        drawFittedText(c, s.shortName, r.x + 12, r.y + 26, r.w - 24, 15, '#ffffff', 'left', 'bold');
        if (rec) {
          drawVectorCheck(c, r.x + r.w - 20, r.y + 20, 16, '#4ade80', 3);
          for (let st = 0; st < rec.rating; st += 1) {
            drawVectorStar(c, r.x + 20 + st * 22, r.y + 56, 8, 3.8, 5, '#fbbf24');
          }
        } else {
          drawFittedText(c, 'Unrated', r.x + 12, r.y + 58, r.w - 24, 12, '#a8a29e', 'left');
        }
      }

      // Active booth spotlight card
      drawPanelCard(c, 34, 282, LOGICAL_W - 68, 66, 'rgba(15, 23, 42, 0.9)', '#fb923c');
      drawFittedText(c, spot.name, 54, 308, 490, 19, '#fde047', 'left', 'bold');
      drawFittedText(c, spot.highlight, 54, 332, 790, 13, '#f8fafc', 'left');
      if (spot.asherBonusTag) {
        drawFittedText(c, `Asher Pick! ${spot.asherBonusTag}`, 844, 308, 280, 13, '#60a5fa', 'right', 'bold');
      } else if (spot.elliotBonusTag) {
        drawFittedText(c, `Elliot Pick! ${spot.elliotBonusTag}`, 844, 308, 280, 13, '#f87171', 'right', 'bold');
      }

      // 1-5 Awesome Sauce rating star buttons
      for (let i = 0; i < STAR_BTN_RECTS.length; i += 1) {
        const r = STAR_BTN_RECTS[i]!;
        const val = (i + 1) as 1 | 2 | 3 | 4 | 5;
        const active = saved?.rating === val;
        const drafted = !saved && draftRating === val;
        drawRoundedRect(
          c,
          r.x,
          r.y,
          r.w,
          r.h,
          10,
          active ? '#ca8a04' : drafted ? '#1d4ed8' : '#1e293b',
          active ? '#fef08a' : drafted ? '#fde047' : '#64748b',
          2.5
        );
        drawVectorStar(c, r.x + 28, r.y + 29, 12, 5.5, 5, active ? '#fef08a' : '#fbbf24');
        drawFittedText(c, val === 5 ? '5 Sauce!' : `${val} / 5`, r.x + 48, r.y + 35, r.w - 56, 15, '#ffffff', 'left', 'bold');
      }

      // Bottom Zucchini Bluff timing bar + actions
      drawPanelCard(c, 34, 424, 590, 98, 'rgba(15, 23, 42, 0.92)', bluffActive ? '#4ade80' : '#f59e0b');
      drawFittedText(c, banner, 54, 450, 550, 14, '#fde047', 'left', 'bold');
      // Bluff bar track
      drawRoundedRect(c, 54, 464, 546, 22, 11, '#0f172a', '#64748b', 2);
      drawRoundedRect(c, 54 + 0.32 * 546, 466, 0.36 * 546, 18, 6, '#16a34a');
      drawRoundedRect(c, 54 + bluffCursor * 546 - 5, 460, 10, 30, 4, '#ffffff', '#0f172a', 2);
      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          'L/R Spot  |  U/D Rate 1-5  |  Space Log  |  Shift Bluff/Finish',
          'Tap Spot & Stars (1-5)  |  Tap Zucchini Bluff  |  Finish'
        ),
        54,
        509,
        550,
        12,
        '#cbd5e1',
        'left'
      );

      // Action buttons
      drawRoundedRect(
        c,
        BLUFF_BTN.x,
        BLUFF_BTN.y,
        BLUFF_BTN.w,
        BLUFF_BTN.h,
        10,
        bluffDodged ? '#14532d' : bluffActive ? '#16a34a' : '#d97706',
        bluffDodged ? '#4ade80' : '#fef08a',
        2
      );
      drawFittedText(
        c,
        bluffDodged ? 'ZUCCHINI SKIPPED!' : bluffActive ? 'STRIKE SKIP!' : 'ZUCCHINI BLUFF',
        BLUFF_BTN.x + BLUFF_BTN.w * 0.5,
        BLUFF_BTN.y + 30,
        184,
        15,
        '#ffffff',
        'center',
        'bold'
      );

      drawRoundedRect(c, FINISH_BTN.x, FINISH_BTN.y, FINISH_BTN.w, FINISH_BTN.h, 10, ratings.length >= 3 ? '#2563eb' : '#475569', '#93c5fd', 2);
      drawFittedText(c, 'FINISH TOUR', FINISH_BTN.x + FINISH_BTN.w * 0.5, FINISH_BTN.y + 27, 184, 14, '#ffffff', 'center', 'bold');

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Unique Spots', value: `${ratings.length}/10` },
        { label: 'Zucchini', value: bluffDodged ? 'Skipped!' : 'Pending' },
        { label: 'Scale', value: '1-5 Awesome sauce' },
        { label: 'Bonus', value: `${bonusPoints}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
