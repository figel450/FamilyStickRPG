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
  drawHudBar,
  drawPanelCard,
  drawRoundedRect,
  drawVectorCheck,
  emitSoundSafe,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  isTouchMode,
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
const POUR_RATE_PER_SEC = 0.42;

export interface SlurpeeCrewMember {
  readonly id: 'mom' | 'dad' | 'asher' | 'elliot';
  readonly name: string;
  readonly color: string;
  readonly flavor: string;
  readonly targetRatio: number;
}

export const SLURPEE_CREW: readonly SlurpeeCrewMember[] = [
  { id: 'mom', name: 'Mom', color: '#a78bfa', flavor: 'Berry Purple', targetRatio: 0.25 },
  { id: 'dad', name: 'Dad', color: '#22c55e', flavor: 'Lime Green', targetRatio: 0.25 },
  { id: 'asher', name: 'Asher', color: '#3b82f6', flavor: 'Blue Razz', targetRatio: 0.25 },
  { id: 'elliot', name: 'Elliot', color: '#ef4444', flavor: 'Cherry Red', targetRatio: 0.25 }
] as const;

export const SLURPEE_STOPS = [
  { id: 'chickamauga_7_eleven', name: 'Chickamauga 7-Eleven', targets: [0.3, 0.25, 0.25, 0.2] as const },
  { id: 'coolidge_park_slurpee', name: 'Coolidge Park', targets: [0.2, 0.2, 0.35, 0.25] as const },
  { id: 'ringgold_7_eleven', name: 'Ringgold 7-Eleven', targets: [0.25, 0.2, 0.25, 0.3] as const }
] as const;

const POUR_BTN = { x: 560, y: 318, w: 260, h: 74 };
const NEXT_BTN = { x: 560, y: 408, w: 260, h: 58 };

export function createSlurpeeRunMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let stopIdx = 0;
  let activeLayer = 0;
  let fills: number[] = [0, 0, 0, 0];
  let pourHeld = false;
  let tapPourTimer = 0;
  let lastInputPouring = false;
  let pointerOnPour = false;
  let pointerDownHeld = false;
  let actionHeld = false;
  let lastPointerX: number | undefined;
  let lastPointerY: number | undefined;
  let spills = 0;
  let totalGrade = 0;
  let stopGrades: number[] = [];
  let stopPouredAmounts: number[] = [];
  let banner = 'Hold Pour to match the family layer lines!';
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldLeft = false;
  let heldRight = false;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const totalFill = (): number => fills.reduce((acc, v) => acc + v, 0);

  const clearPourState = (clearPointerEdge = true): void => {
    pourHeld = false;
    tapPourTimer = 0;
    pointerOnPour = false;
    lastInputPouring = false;
    if (clearPointerEdge) {
      latch.pointerJustDown = false;
      lastPointerX = undefined;
      lastPointerY = undefined;
    }
  };

  const resetCup = (): void => {
    fills = [0, 0, 0, 0];
    activeLayer = 0;
    clearPourState(true);
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    stopIdx = 0;
    spills = 0;
    totalGrade = 0;
    stopGrades = [];
    stopPouredAmounts = [];
    actionHeld = false;
    pointerDownHeld = false;
    lastPointerX = undefined;
    lastPointerY = undefined;
    heldLeft = false;
    heldRight = false;
    resetHeldRepeatTracker(hTracker);
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
    resetCup();
    banner = `${SLURPEE_STOPS[0]!.name}: Hold Pour for Mom (Purple)!`;
  };

  const currentTargets = (): readonly [number, number, number, number] => {
    return (SLURPEE_STOPS[stopIdx] ?? SLURPEE_STOPS[0]!).targets;
  };

  const gradeStop = (): number => {
    const targets = currentTargets();
    let errorSum = 0;
    for (let i = 0; i < 4; i += 1) {
      errorSum += Math.abs((fills[i] ?? 0) - targets[i]!);
    }
    return Math.round(clamp((1 - errorSum * 0.95) * 100, 10, 100));
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    clearPourState(true);
    actionHeld = false;
    pointerDownHeld = false;
    const avg = stopGrades.length > 0 ? Math.round(totalGrade / stopGrades.length) : 0;
    const score = avg * 3 - spills * 15;
    const completed =
      stopGrades.length >= SLURPEE_STOPS.length &&
      avg >= 40 &&
      stopPouredAmounts.length >= SLURPEE_STOPS.length &&
      stopPouredAmounts.every((amt) => Number.isFinite(amt) && amt >= 0.25);
    const summaryText = completed
      ? `GA 7/11 Slurpee Run complete! Avg match ${avg}% across 3 stops (${spills} brain-freeze spill${spills === 1 ? '' : 's'}). Earned slurpee_pass!`
      : `Slurpee Run incomplete (${avg}% avg match; need 40%+ avg and 25%+ poured per stop). Try layering every flavor!`;
    const result = buildMinigameResult({
      minigameId: 'slurpee_run',
      completed,
      score: Math.max(0, score),
      statRewards: {
        fun: completed ? Math.max(10, Math.round(avg * 0.2)) : 2,
        energy: completed ? 15 : 2,
        xp: completed ? Math.max(25, Math.round(avg * 0.5)) : 8
      },
      ...(completed ? { itemsAwarded: { slurpee_pass: 1 } } : {}),
      minutesSpent: 30,
      summaryText,
      soundCues: [{ id: completed ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const advanceLayerOrStop = (): void => {
    if (finished || !ctx) return;
    if (activeLayer < 3) {
      activeLayer += 1;
      const crew = SLURPEE_CREW[activeLayer]!;
      banner = `Now pouring ${crew.name} (${crew.flavor})!`;
      emitSoundSafe(ctx, 'ui_confirm', 0.6, 1.15);
      return;
    }
    const g = gradeStop();
    stopGrades.push(g);
    stopPouredAmounts.push(totalFill());
    totalGrade += g;
    emitSoundSafe(ctx, 'coin_pickup');
    if (stopIdx + 1 >= SLURPEE_STOPS.length) {
      finishOnce();
    } else {
      stopIdx += 1;
      resetCup();
      banner = `Stop ${stopIdx + 1}: ${SLURPEE_STOPS[stopIdx]!.name} (Prev ${g}%)`;
    }
  };

  const triggerSpill = (): void => {
    spills += 1;
    resetCup();
    banner = 'BRAIN-FREEZE SPILL! Over 100% — cup reset!';
    emitSoundSafe(ctx, 'fart_brass');
  };

  const crewRowHit = (lx: number, ly: number): number => {
    for (let i = 0; i < 4; i += 1) {
      const ry = 152 + i * 36;
      if (isPointInRect(lx, ly, 548, ry - 4, 296, 30)) return i;
    }
    return -1;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    const edges = consumeLatchedEdges(latch);

    if (edges.secondaryJustPressed) {
      clearPourState(true);
      advanceLayerOrStop();
      return;
    }

    const mappedPointer = edges.pointerJustDown
      ? screenToLogical(lastPointerX, lastPointerY, lastLayout)
      : null;

    if (edges.pointerJustDown && mappedPointer) {
      if (isPointInRect(mappedPointer.x, mappedPointer.y, NEXT_BTN.x, NEXT_BTN.y, NEXT_BTN.w, NEXT_BTN.h)) {
        clearPourState(true);
        advanceLayerOrStop();
        return;
      }
      const rowIdx = crewRowHit(mappedPointer.x, mappedPointer.y);
      if (rowIdx >= 0) {
        activeLayer = rowIdx;
        clearPourState(true);
        return;
      }
    }

    const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
    if (hDir < 0 && activeLayer > 0) {
      activeLayer -= 1;
      clearPourState(true);
      return;
    }
    if (hDir > 0 && activeLayer < 3) {
      activeLayer += 1;
      clearPourState(true);
      return;
    }

    if (edges.pointerJustDown) {
      if (
        mappedPointer &&
        isPointInRect(mappedPointer.x, mappedPointer.y, POUR_BTN.x, POUR_BTN.y, POUR_BTN.w, POUR_BTN.h)
      ) {
        if (pointerDownHeld) {
          pointerOnPour = true;
        } else {
          // Preserve single-frame quick taps released before the next FIXED_DT step.
          pointerOnPour = false;
          tapPourTimer = Math.max(tapPourTimer, 0.06);
        }
      } else {
        pointerOnPour = false;
      }
    } else if (!pointerDownHeld) {
      pointerOnPour = false;
    }

    const pouring = actionHeld || pointerOnPour || pourHeld || tapPourTimer > 0;
    lastInputPouring = pouring;
    if (pouring) {
      const deltaFill = POUR_RATE_PER_SEC * dt;
      const next = (fills[activeLayer] ?? 0) + deltaFill;
      fills[activeLayer] = Number.isFinite(next) ? next : 0;
      if (tapPourTimer > 0) {
        tapPourTimer = Math.max(0, tapPourTimer - dt);
      }
      if (totalFill() > 1.0) {
        triggerSpill();
      }
    }
  };

  return {
    id: 'slurpee_run',
    title: 'GA 7/11 Slurpee Run',

    mount(nextCtx: MinigameContext): void {
      resetAll(nextCtx);
    },

    update(dt: number, input: MinigameInputState): void {
      if (finished || !ctx) return;
      if (input.cancelJustPressed) {
        finished = true;
        clearPourState(true);
        ctx.cancel();
        return;
      }
      if (!Number.isFinite(dt) || dt <= 0) return;
      heldLeft = input.left;
      heldRight = input.right;
      actionHeld = Boolean(input.action);
      pointerDownHeld = Boolean(input.pointerDown);
      latchHeldRepeat(hTracker, heldLeft, heldRight);
      if (input.pointerDown && !latch.prevPointerDown) {
        lastPointerX = input.pointerX;
        lastPointerY = input.pointerY;
      }
      latchInputEdges(latch, input);
      advanceFixedStep(clock, dt, stepFixed);
    },

    handleAction(type: string, payload?: unknown): void {
      if (!ctx || finished) return;
      if (type === 'cancel') {
        finished = true;
        clearPourState(true);
        ctx.cancel();
        return;
      }
      if (type === 'pour_start') {
        pourHeld = true;
        return;
      }
      if (type === 'pour_stop') {
        pourHeld = false;
        return;
      }
      if (type === 'next_flavor' || type === 'serve') {
        clearPourState(true);
        advanceLayerOrStop();
        return;
      }
      if (type === 'select_flavor') {
        if (
          typeof payload === 'number' &&
          Number.isFinite(payload) &&
          Number.isInteger(payload) &&
          payload >= 0 &&
          payload < SLURPEE_CREW.length
        ) {
          clearPourState(true);
          activeLayer = payload;
        } else {
          emitSoundSafe(ctx, 'ui_deny');
        }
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
        if (isPointInRect(mapped.x, mapped.y, NEXT_BTN.x, NEXT_BTN.y, NEXT_BTN.w, NEXT_BTN.h)) {
          clearPourState(true);
          advanceLayerOrStop();
          return;
        }
        const rowIdx = crewRowHit(mapped.x, mapped.y);
        if (rowIdx >= 0) {
          activeLayer = rowIdx;
          clearPourState(true);
          return;
        }
        if (isPointInRect(mapped.x, mapped.y, POUR_BTN.x, POUR_BTN.y, POUR_BTN.w, POUR_BTN.h)) {
          tapPourTimer = 0.18;
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const stop = SLURPEE_STOPS[stopIdx] ?? SLURPEE_STOPS[0]!;
      const targets = stop.targets;
      const crew = SLURPEE_CREW[activeLayer]!;

      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // 7-Eleven neon stripe header
      c.fillStyle = '#065f46';
      c.fillRect(0, 0, LOGICAL_W, 82);
      c.fillStyle = '#f97316';
      c.fillRect(0, 74, LOGICAL_W, 5);
      c.fillStyle = '#ef4444';
      c.fillRect(0, 79, LOGICAL_W, 5);

      drawFittedText(c, `SLURPEE RUN — STOP ${stopIdx + 1}/3: ${stop.name.toUpperCase()}`, 36, 40, 620, 20, '#fef08a', 'left', 'bold');
      drawFittedText(c, banner, 36, 63, 620, 14, '#e2e8f0', 'left');
      drawFittedText(c, `Spills: ${spills}`, 860, 46, 120, 15, spills > 0 ? '#fca5a5' : '#86efac', 'right', 'bold');

      // Roadtrip stop chips
      for (let i = 0; i < SLURPEE_STOPS.length; i += 1) {
        const s = SLURPEE_STOPS[i]!;
        const x = 36 + i * 168;
        drawRoundedRect(c, x, 98, 158, 30, 8, i === stopIdx ? '#15803d' : '#1e293b', i <= stopIdx ? '#4ade80' : '#475569', 2);
        drawFittedText(c, s.name.split(' ')[0] ?? s.name, x + 79, 118, 140, 12, '#f8fafc', 'center', 'bold');
      }

      // Slurpee dome cup illustration
      const cupX = 240;
      const cupTopY = 178;
      const cupW = 190;
      const cupH = 290;
      // Dome lid
      c.beginPath();
      c.arc(cupX + cupW * 0.5, cupTopY + 4, cupW * 0.46, Math.PI, 0, false);
      c.closePath();
      c.fillStyle = 'rgba(226, 232, 240, 0.25)';
      c.fill();
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 3;
      c.stroke();

      // Straw
      drawRoundedRect(c, cupX + cupW * 0.5 - 6, 108, 12, 92, 4, '#22c55e', '#14532d', 1.5);

      // Cup body
      drawRoundedRect(c, cupX, cupTopY, cupW, cupH, 16, 'rgba(30, 41, 59, 0.9)', '#e2e8f0', 4);

      // Filled layers bottom-up
      let accumPx = 0;
      for (let i = 0; i < 4; i += 1) {
        const r = clamp(fills[i] ?? 0, 0, 1);
        const hPx = r * (cupH - 12);
        if (hPx > 1) {
          c.fillStyle = SLURPEE_CREW[i]!.color;
          c.fillRect(cupX + 6, cupTopY + cupH - 6 - accumPx - hPx, cupW - 12, hPx);
          accumPx += hPx;
        }
      }

      // Target guide dashed lines
      let targetAcc = 0;
      for (let i = 0; i < 4; i += 1) {
        targetAcc += targets[i]!;
        const lineY = cupTopY + cupH - 6 - targetAcc * (cupH - 12);
        c.strokeStyle = SLURPEE_CREW[i]!.color;
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(cupX - 18, lineY);
        c.lineTo(cupX + cupW + 18, lineY);
        c.stroke();
      }

      // Spout nozzle above cup
      drawRoundedRect(c, cupX + cupW * 0.5 - 16, 136, 32, 34, 6, '#64748b', '#e2e8f0', 2);
      if (pourHeld || lastInputPouring || tapPourTimer > 0) {
        c.fillStyle = crew.color;
        c.fillRect(cupX + cupW * 0.5 - 5, 170, 10, cupH - accumPx);
      }

      // Crew order card
      drawPanelCard(c, 536, 108, 320, 194, 'rgba(15, 23, 42, 0.92)', crew.color);
      drawFittedText(c, 'FAMILY CREW LAYERS', 696, 134, 280, 15, '#fde047', 'center', 'bold');
      for (let i = 0; i < 4; i += 1) {
        const m = SLURPEE_CREW[i]!;
        const ry = 152 + i * 36;
        const pctFill = Math.floor((fills[i] ?? 0) * 100);
        const pctTarget = Math.round(targets[i]! * 100);
        if (i === activeLayer) {
          drawRoundedRect(c, 548, ry - 4, 296, 30, 6, 'rgba(255,255,255,0.08)', m.color, 1.5);
        }
        drawRoundedRect(c, 558, ry + 2, 18, 18, 5, m.color);
        drawFittedText(c, `${m.name}: ${pctFill}% / ${pctTarget}%`, 586, ry + 16, 210, 14, '#f8fafc', 'left', i === activeLayer ? 'bold' : 'normal');
        if (Math.abs(pctFill - pctTarget) <= 6 && pctFill > 0) {
          drawVectorCheck(c, 822, ry + 11, 16, '#4ade80', 3);
        }
      }

      // Hold Pour & Next Layer / Serve buttons
      drawRoundedRect(c, POUR_BTN.x, POUR_BTN.y, POUR_BTN.w, POUR_BTN.h, 14, crew.color, '#ffffff', 3);
      drawFittedText(c, `HOLD POUR: ${crew.name.toUpperCase()}`, POUR_BTN.x + POUR_BTN.w * 0.5, POUR_BTN.y + 44, 236, 16, '#0f172a', 'center', 'bold');

      drawRoundedRect(c, NEXT_BTN.x, NEXT_BTN.y, NEXT_BTN.w, NEXT_BTN.h, 12, '#1e293b', '#4ade80', 2.5);
      const nextLabel =
        activeLayer < 3
          ? isTouchMode(ctx)
            ? 'NEXT FLAVOR'
            : 'NEXT FLAVOR (Shift)'
          : stopIdx < 2
            ? 'SERVE & NEXT STOP'
            : 'FINISH RUN!';
      drawFittedText(c, nextLabel, NEXT_BTN.x + NEXT_BTN.w * 0.5, NEXT_BTN.y + 36, 236, 15, '#86efac', 'center', 'bold');

      // Total cup meter
      drawHudBar(c, 536, 482, 320, 16, totalFill(), totalFill() > 0.9 ? '#ef4444' : '#38bdf8');
      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          'Hold Space Pour  |  Shift Next Layer  |  Esc Cancel',
          'Tap/Hold POUR  |  Tap NEXT FLAVOR  |  Back Cancel'
        ),
        LOGICAL_W * 0.5,
        522,
        780,
        13,
        '#cbd5e1',
        'center'
      );

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
      clearPourState(true);
      actionHeld = false;
      pointerDownHeld = false;
      heldLeft = false;
      heldRight = false;
      latch = createInputLatch();
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Stop', value: `${stopIdx + 1}/${SLURPEE_STOPS.length}` },
        { label: 'Crew', value: SLURPEE_CREW[activeLayer]!.name },
        { label: 'Cup Fill', value: `${Math.floor(totalFill() * 100)}%` },
        { label: 'Spills', value: `${spills}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
