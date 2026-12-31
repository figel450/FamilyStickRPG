import { get3dPrintSuccessChance } from '../engine/economy';
import type { MinigameResult, PrintBlueprint } from '../engine/types';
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

export const PRINT_LAB_BLUEPRINTS: readonly PrintBlueprint[] = [
  {
    id: 'airless_basketball',
    name: 'Airless Basketball',
    printer: 'X1C',
    filamentCost: 14,
    materialKey: 'filament',
    difficulty: 18,
    craftMinutes: 120,
    energyCost: 18,
    rewardItemId: 'airless_basketball_item',
    rewardQuantity: 1,
    description: 'Full-scale lattice hoop ball printed smoothly on the Bambu X1C.',
    flagOnComplete: 'printed_airless_basketball'
  },
  {
    id: 'airless_tennis_2',
    name: 'Airless Tennis 2.0',
    printer: 'X1C',
    filamentCost: 8,
    materialKey: 'filament',
    difficulty: 14,
    craftMinutes: 90,
    energyCost: 12,
    rewardItemId: 'airless_tennis_2_item',
    rewardQuantity: 1,
    description: 'Upgraded v2.0 honeycomb tennis ball tuned for crisp bounce.',
    flagOnComplete: 'printed_airless_tennis_2'
  },
  {
    id: 'shoes_3d',
    name: '3D Printed Shoes',
    printer: 'X1C',
    filamentCost: 18,
    materialKey: 'filament',
    difficulty: 20,
    craftMinutes: 150,
    energyCost: 22,
    rewardItemId: 'shoes_3d_item',
    rewardQuantity: 1,
    description: 'Springy lattice sneakers that keep dog-park jumps light and fair.',
    flagOnComplete: 'printed_shoes_3d'
  },
  {
    id: 'dog_toy',
    name: 'Squeaky Dog Toy',
    printer: 'A1 mini',
    filamentCost: 6,
    materialKey: 'filament',
    difficulty: 8,
    craftMinutes: 45,
    energyCost: 8,
    rewardItemId: 'dog_toy',
    rewardQuantity: 1,
    description: 'Bouncy distraction bone for Beignet, Kylo, and Finn!',
    flagOnComplete: 'printed_dog_toy'
  },
  {
    id: 'cable_management_clip',
    name: 'Treehouse Cable Management Clip',
    printer: 'A1 mini',
    filamentCost: 5,
    materialKey: 'filament',
    difficulty: 6,
    craftMinutes: 40,
    energyCost: 8,
    rewardItemId: 'cable_management_clip_item',
    rewardQuantity: 2,
    description: 'Clean snap-on clips that route treehouse LEDs and raise print odds (+3).',
    treehouseUpgrade: 'cable_clips',
    flagOnComplete: 'printed_cable_clips'
  },
  {
    id: 'neptune_stand',
    name: "Neptune and Stand (Asher's 4th Grade)",
    printer: 'X1C',
    filamentCost: 10,
    materialKey: 'filament',
    difficulty: 12,
    craftMinutes: 90,
    energyCost: 14,
    rewardItemId: 'neptune_stand_item',
    rewardQuantity: 1,
    description: "Asher's iconic classroom astronomy display piece in deep ocean blue.",
    flagOnComplete: 'printed_neptune_stand'
  },
  {
    id: 'amulet_of_daylight',
    name: 'Trollhunters Amulet of Daylight',
    printer: 'X1C',
    filamentCost: 9,
    materialKey: 'filament',
    difficulty: 15,
    craftMinutes: 100,
    energyCost: 15,
    rewardItemId: 'amulet_of_daylight_item',
    rewardQuantity: 1,
    description: 'Multi-ring metallic tribute print! For the glory of daylight in the treehouse.',
    flagOnComplete: 'printed_amulet_of_daylight'
  },
  {
    id: 'ams_riser',
    name: 'AMS Riser - The Drawers You Are Looking For',
    printer: 'X1C',
    filamentCost: 16,
    materialKey: 'filament',
    difficulty: 16,
    craftMinutes: 120,
    energyCost: 18,
    rewardItemId: 'ams_riser_item',
    rewardQuantity: 1,
    description: 'Clever organizer drawers under the X1C AMS unit! Raises print odds (+4).',
    treehouseUpgrade: 'ams_riser',
    flagOnComplete: 'printed_ams_riser'
  },
  {
    id: 'robot_head_caleb_haley',
    name: 'Robot Head for Caleb and Haley',
    printer: 'A1 mini',
    filamentCost: 7,
    materialKey: 'filament',
    difficulty: 10,
    craftMinutes: 60,
    energyCost: 10,
    rewardItemId: 'robot_head_caleb_haley_item',
    rewardQuantity: 1,
    description: 'Goofy smiling robot bust crafted as a surprise gift for Caleb and Haley!',
    flagOnComplete: 'printed_robot_head'
  },
  {
    id: 'bsod_keycap',
    name: 'Elliot Runs on Tech BSOD Keycap',
    printer: 'A1 mini',
    filamentCost: 4,
    materialKey: 'filament',
    difficulty: 8,
    craftMinutes: 45,
    energyCost: 8,
    rewardItemId: 'bsod_keycap_item',
    rewardQuantity: 1,
    description: 'Signature blue-screen circular crest keycap unlocking the A1 mini desk setup!',
    treehouseUpgrade: 'a1_mini_desk',
    flagOnComplete: 'printed_bsod_keycap'
  }
] as const;

export function computeCalibrationScore(
  bedCorners: readonly [number, number, number, number],
  nozzleTempC: number,
  flowCursorPos: number
): number {
  const avgErr = bedCorners.reduce((s, v) => s + Math.abs(v), 0) / 4;
  const bedPts = clamp((1 - avgErr / 0.8) * 40, 0, 40);

  let tempPts = 0;
  if (nozzleTempC >= 210 && nozzleTempC <= 220) {
    tempPts = 30;
  } else {
    const dist = nozzleTempC < 210 ? 210 - nozzleTempC : nozzleTempC - 220;
    tempPts = clamp(30 - dist * 1.4, 0, 30);
  }

  const flowErr = Math.abs(clamp(flowCursorPos, 0, 1) - 0.5);
  const flowPts = clamp((1 - flowErr / 0.5) * 30, 0, 30);

  return safeInt(Math.round(bedPts + tempPts + flowPts), 0, 100);
}

type PrintPhase = 'bed' | 'temp' | 'flow' | 'done';

const CORNER_POS: readonly [number, number, string][] = [
  [136, 198, 'FL'],
  [420, 198, 'FR'],
  [136, 382, 'BL'],
  [420, 382, 'BR']
];
const CORNER_HIT_RADIUS = 32;
const BED_MINUS_BTN = { x: 186, y: 428, w: 82, h: 34 };
const BED_PLUS_BTN = { x: 288, y: 428, w: 82, h: 34 };
const TEMP_BTNS: readonly { x: number; y: number; w: number; h: number; delta: number; label: string }[] = [
  { x: 570, y: 242, w: 62, h: 30, delta: -5, label: '-5' },
  { x: 642, y: 242, w: 62, h: 30, delta: -1, label: '-1' },
  { x: 714, y: 242, w: 62, h: 30, delta: 1, label: '+1' },
  { x: 786, y: 242, w: 64, h: 30, delta: 5, label: '+5' }
];
const ACTION_BTN = { x: 560, y: 400, w: 280, h: 60 };

export function createPrintLabMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let blueprintIdx = 0;
  let phase: PrintPhase = 'bed';
  let screws: [number, number, number, number] = [0.6, -0.45, 0.5, -0.55];
  let activeScrew = 0;
  let nozzleTemp = 192;
  let flowCursor = 0;
  let flowDir: 1 | -1 = 1;
  let flowLocked = 0;
  let banner = 'Phase 1/3: Level all 4 bed screws toward 0.00mm!';
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let vTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldLeft = false;
  let heldRight = false;
  let heldUp = false;
  let heldDown = false;
  let lastPointerX: number | undefined;
  let lastPointerY: number | undefined;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const resolveBlueprint = (): PrintBlueprint => {
    const fallback = PRINT_LAB_BLUEPRINTS[blueprintIdx] ?? PRINT_LAB_BLUEPRINTS[0]!;
    const live = ctx?.content?.blueprints?.[fallback.id];
    return live ?? fallback;
  };

  const currentCalibration = (): number => {
    const flowVal = phase === 'done' ? flowLocked : flowCursor;
    return computeCalibrationScore(screws, nozzleTemp, flowVal);
  };

  const computeSafeOdds = (calScore: number): number => {
    if (!ctx) return 70;
    const rawCrafting = ctx.state?.crafting;
    const safeCrafting = typeof rawCrafting === 'number' && Number.isFinite(rawCrafting) ? Math.max(0, rawCrafting) : 0;
    const safeState = {
      crafting: safeCrafting,
      unlockedSkills: Array.isArray(ctx.state?.unlockedSkills) ? ctx.state.unlockedSkills : [],
      treehouse: ctx.state?.treehouse ?? {
        stage: 0,
        hasCouch: false,
        hasTV: false,
        hasLEDs: false,
        hasAmsRiser: false,
        hasCableClips: false,
        hasA1MiniDesk: false
      },
      printProgress: ctx.state?.printProgress ?? {}
    };
    const rawOdds = get3dPrintSuccessChance(
      safeState,
      resolveBlueprint(),
      calScore,
      ctx.content?.skills ?? {}
    );
    return Number.isFinite(rawOdds) ? rawOdds : 70;
  };

  const currentOdds = (): number => computeSafeOdds(currentCalibration());

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;

    const reqId = typeof nextCtx.meta?.['blueprintId'] === 'string' ? nextCtx.meta['blueprintId'] : '';
    const found = PRINT_LAB_BLUEPRINTS.findIndex((b) => b.id === reqId);
    blueprintIdx = found >= 0 ? found : 0;

    phase = 'bed';
    screws = [0.6, -0.45, 0.5, -0.55];
    activeScrew = 0;
    nozzleTemp = 192;
    flowCursor = 0;
    flowDir = 1;
    flowLocked = 0;
    banner = 'Phase 1/3: Level 4 bed screws near 0.00mm!';
    resetHeldRepeatTracker(hTracker);
    resetHeldRepeatTracker(vTracker);
    heldLeft = false;
    heldRight = false;
    heldUp = false;
    heldDown = false;
    lastPointerX = undefined;
    lastPointerY = undefined;
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    phase = 'done';
    const bp = resolveBlueprint();
    const calScore = computeCalibrationScore(screws, nozzleTemp, flowLocked);
    const odds = computeSafeOdds(calScore);
    const completed = calScore >= 45;
    const summaryText = `Calibrated ${bp.name} (${bp.printer}) at ${calScore}/100! Print odds: ${odds}%.`;
    const result = buildMinigameResult({
      minigameId: 'print_lab',
      completed,
      score: calScore,
      statRewards: {
        crafting: completed ? 6 : 2,
        intel: 2,
        xp: Math.max(15, Math.round(calScore * 0.45)),
        energy: -8
      },
      minutesSpent: 20,
      summaryText,
      soundCues: [{ id: completed ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const advancePhase = (): void => {
    if (finished) return;
    if (phase === 'bed') {
      phase = 'temp';
      banner = 'Phase 2/3: Tune PLA+ Nozzle Temp into 210-220 C!';
      emitSoundSafe(ctx, 'ui_confirm');
    } else if (phase === 'temp') {
      phase = 'flow';
      flowCursor = 0;
      flowDir = 1;
      banner = 'Phase 3/3: Lock First-Layer Flow near center!';
      emitSoundSafe(ctx, 'ui_confirm');
    } else if (phase === 'flow') {
      flowLocked = flowCursor;
      finishOnce();
    }
  };

  const handleLogicalTap = (lx: number, ly: number): void => {
    if (isPointInRect(lx, ly, ACTION_BTN.x, ACTION_BTN.y, ACTION_BTN.w, ACTION_BTN.h)) {
      advancePhase();
      return;
    }
    if (phase === 'bed') {
      for (let i = 0; i < CORNER_POS.length; i += 1) {
        const [cx, cy] = CORNER_POS[i]!;
        if (Math.hypot(lx - cx, ly - cy) <= CORNER_HIT_RADIUS) {
          activeScrew = i;
          emitSoundSafe(ctx, 'ui_confirm', 0.45, 1.15);
          return;
        }
      }
      if (isPointInRect(lx, ly, BED_MINUS_BTN.x, BED_MINUS_BTN.y, BED_MINUS_BTN.w, BED_MINUS_BTN.h)) {
        screws[activeScrew] = Number(clamp((screws[activeScrew] ?? 0) - 0.1, -1, 1).toFixed(2));
        emitSoundSafe(ctx, 'ui_confirm', 0.4, 0.95);
        return;
      }
      if (isPointInRect(lx, ly, BED_PLUS_BTN.x, BED_PLUS_BTN.y, BED_PLUS_BTN.w, BED_PLUS_BTN.h)) {
        screws[activeScrew] = Number(clamp((screws[activeScrew] ?? 0) + 0.1, -1, 1).toFixed(2));
        emitSoundSafe(ctx, 'ui_confirm', 0.4, 1.1);
        return;
      }
    } else if (phase === 'temp') {
      for (const btn of TEMP_BTNS) {
        if (isPointInRect(lx, ly, btn.x, btn.y, btn.w, btn.h)) {
          nozzleTemp = safeInt(nozzleTemp + btn.delta, 185, 245);
          emitSoundSafe(ctx, 'ui_confirm', 0.4, btn.delta > 0 ? 1.15 : 0.9);
          return;
        }
      }
    }
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    const edges = consumeLatchedEdges(latch);

    if (edges.pointerJustDown) {
      const mapped = screenToLogical(lastPointerX, lastPointerY, lastLayout);
      if (mapped) {
        handleLogicalTap(mapped.x, mapped.y);
      }
      if (finished) return;
    }

    if (phase === 'bed') {
      const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt, 0.24, 0.09);
      if (hDir !== 0) {
        screws[activeScrew] = Number(clamp((screws[activeScrew] ?? 0) + hDir * 0.1, -1, 1).toFixed(2));
      }
      const vDir = stepHeldRepeat(vTracker, heldUp, heldDown, dt, 0.26, 0.12);
      if (vDir < 0) activeScrew = (activeScrew + 3) % 4;
      else if (vDir > 0) activeScrew = (activeScrew + 1) % 4;
    } else if (phase === 'temp') {
      const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt, 0.24, 0.08);
      const vDir = stepHeldRepeat(vTracker, heldDown, heldUp, dt, 0.24, 0.08);
      const deltaDir = hDir !== 0 ? hDir : vDir;
      if (deltaDir !== 0) {
        nozzleTemp = clamp(nozzleTemp + deltaDir * 2, 185, 245);
      }
    } else if (phase === 'flow') {
      flowCursor += flowDir * 1.15 * dt;
      if (flowCursor >= 1) {
        flowCursor = 1;
        flowDir = -1;
      } else if (flowCursor <= 0) {
        flowCursor = 0;
        flowDir = 1;
      }
    }
    if (edges.actionJustPressed) {
      advancePhase();
    }
  };

  return {
    id: 'print_lab',
    title: 'Bambu 3D Print Lab',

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
      if (phase === 'temp') {
        latchHeldRepeat(vTracker, heldDown, heldUp);
      } else {
        latchHeldRepeat(vTracker, heldUp, heldDown);
      }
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
        ctx.cancel();
        return;
      }
      if (type === 'select_blueprint') {
        if (typeof payload === 'string') {
          const idx = PRINT_LAB_BLUEPRINTS.findIndex((b) => b.id === payload);
          if (idx >= 0) blueprintIdx = idx;
        } else if (typeof payload === 'number' && Number.isFinite(payload)) {
          blueprintIdx = clamp(Math.floor(payload), 0, PRINT_LAB_BLUEPRINTS.length - 1);
        }
        return;
      }
      if (type === 'select_screw' && typeof payload === 'number' && Number.isFinite(payload)) {
        activeScrew = clamp(Math.floor(payload), 0, 3);
        return;
      }
      if (type === 'adjust_screw') {
        if (payload && typeof payload === 'object') {
          const obj = payload as { index?: number; delta?: number; value?: number };
          const idx = clamp(Math.floor(obj.index ?? activeScrew), 0, 3);
          if (typeof obj.value === 'number' && Number.isFinite(obj.value)) {
            screws[idx] = Number(clamp(obj.value, -1, 1).toFixed(2));
          } else if (typeof obj.delta === 'number' && Number.isFinite(obj.delta)) {
            screws[idx] = Number(clamp((screws[idx] ?? 0) + obj.delta, -1, 1).toFixed(2));
          }
        }
        return;
      }
      if (type === 'next_screw') {
        activeScrew = (activeScrew + 1) % 4;
        return;
      }
      if (type === 'adjust_temp' && typeof payload === 'number' && Number.isFinite(payload)) {
        nozzleTemp = safeInt(nozzleTemp + payload, 185, 245);
        return;
      }
      if (type === 'set_temp' && typeof payload === 'number' && Number.isFinite(payload)) {
        nozzleTemp = safeInt(payload, 185, 245);
        return;
      }
      if (type === 'confirm_bed' && phase === 'bed') {
        advancePhase();
        return;
      }
      if (type === 'confirm_temp' && phase === 'temp') {
        advancePhase();
        return;
      }
      if (type === 'lock_flow' && phase === 'flow') {
        if (typeof payload === 'number' && Number.isFinite(payload)) {
          flowCursor = clamp(payload, 0, 1);
        }
        advancePhase();
        return;
      }
      if (type === 'action' || type === 'confirm') {
        advancePhase();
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
        handleLogicalTap(mapped.x, mapped.y);
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const bp = resolveBlueprint();
      const cal = currentCalibration();
      const odds = currentOdds();

      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      drawPanelCard(c, 28, 18, LOGICAL_W - 56, 66, 'rgba(30, 41, 59, 0.94)', '#38bdf8');
      drawFittedText(c, `BAMBU PRINT LAB — ${bp.printer}`, 48, 46, 460, 20, '#38bdf8', 'left', 'bold');
      drawFittedText(c, `${bp.name} (${bp.filamentCost} filament)`, 48, 70, 520, 14, '#e2e8f0', 'left');
      drawFittedText(c, `Cal: ${cal}/100`, 690, 46, 120, 18, cal >= 75 ? '#4ade80' : '#fde047', 'center', 'bold');
      drawFittedText(c, `Odds: ${odds}%`, 806, 46, 110, 18, odds >= 80 ? '#4ade80' : '#fbbf24', 'center', 'bold');

      // Build plate visual on left
      drawPanelCard(c, 28, 102, 500, 368, '#1e293b', '#64748b');
      drawFittedText(c, banner, 278, 134, 460, 15, '#fde047', 'center', 'bold');

      // PEI build plate grid
      drawRoundedRect(c, 98, 160, 360, 260, 10, '#334155', '#94a3b8', 3);
      c.strokeStyle = '#475569';
      c.lineWidth = 1;
      for (let gx = 138; gx < 458; gx += 40) {
        c.beginPath();
        c.moveTo(gx, 162);
        c.lineTo(gx, 418);
        c.stroke();
      }
      for (let gy = 200; gy < 420; gy += 40) {
        c.beginPath();
        c.moveTo(100, gy);
        c.lineTo(456, gy);
        c.stroke();
      }

      // 4 bed leveling corners
      for (let i = 0; i < 4; i += 1) {
        const [cx, cy, label] = CORNER_POS[i]!;
        const val = screws[i] ?? 0;
        const ok = Math.abs(val) <= 0.12;
        c.beginPath();
        c.arc(cx, cy, 28, 0, Math.PI * 2);
        c.fillStyle = ok ? '#14532d' : '#7f1d1d';
        c.fill();
        c.strokeStyle = i === activeScrew && phase === 'bed' ? '#fde047' : '#cbd5e1';
        c.lineWidth = i === activeScrew && phase === 'bed' ? 4 : 2;
        c.stroke();
        drawFittedText(c, `${label}`, cx, cy - 4, 48, 12, '#cbd5e1', 'center', 'bold');
        drawFittedText(c, `${val >= 0 ? '+' : ''}${val.toFixed(2)}`, cx, cy + 12, 52, 11, '#ffffff', 'center', 'bold');
      }

      // Touch-friendly bed corner nudge buttons
      if (phase === 'bed') {
        drawRoundedRect(c, BED_MINUS_BTN.x, BED_MINUS_BTN.y, BED_MINUS_BTN.w, BED_MINUS_BTN.h, 8, '#334155', '#fde047', 2);
        drawFittedText(c, '- 0.1', BED_MINUS_BTN.x + BED_MINUS_BTN.w * 0.5, BED_MINUS_BTN.y + 22, 68, 14, '#ffffff', 'center', 'bold');
        drawRoundedRect(c, BED_PLUS_BTN.x, BED_PLUS_BTN.y, BED_PLUS_BTN.w, BED_PLUS_BTN.h, 8, '#334155', '#fde047', 2);
        drawFittedText(c, '+ 0.1', BED_PLUS_BTN.x + BED_PLUS_BTN.w * 0.5, BED_PLUS_BTN.y + 22, 68, 14, '#ffffff', 'center', 'bold');
      }

      // First layer silhouette in center
      if (phase === 'flow' || phase === 'done') {
        const alpha = phase === 'done' ? 0.9 : clamp(flowCursor, 0.25, 0.9);
        drawRoundedRect(c, 224, 244, 108, 92, 18, `rgba(56, 189, 248, ${alpha.toFixed(2)})`, '#e0f2fe', 2);
        drawFittedText(c, bp.printer, 278, 296, 90, 14, '#0f172a', 'center', 'bold');
      }

      // Right calibration panel (Temp + Flow + Odds)
      drawPanelCard(c, 548, 102, 324, 368, 'rgba(15, 23, 42, 0.92)', '#38bdf8');
      drawFittedText(c, '1. BED LEVELING', 570, 134, 260, 14, phase === 'bed' ? '#fde047' : '#4ade80', 'left', 'bold');
      if (phase !== 'bed') drawVectorCheck(c, 840, 129, 18, '#4ade80', 3);

      drawFittedText(c, `2. NOZZLE TEMP: ${nozzleTemp} C`, 570, 182, 260, 14, phase === 'temp' ? '#fde047' : '#cbd5e1', 'left', 'bold');
      drawHudBar(c, 570, 198, 280, 18, (nozzleTemp - 185) / 60, nozzleTemp >= 210 && nozzleTemp <= 220 ? '#4ade80' : '#f97316');
      drawFittedText(c, 'Sweet Spot: 210-220 C PLA+', 570, 232, 280, 12, '#94a3b8', 'left');

      // Touch-friendly temperature buttons
      for (const btn of TEMP_BTNS) {
        const activeTemp = phase === 'temp';
        drawRoundedRect(
          c,
          btn.x,
          btn.y,
          btn.w,
          btn.h,
          6,
          activeTemp ? '#1e3a8a' : '#1e293b',
          activeTemp ? '#fde047' : '#475569',
          1.8
        );
        drawFittedText(
          c,
          btn.label,
          btn.x + btn.w * 0.5,
          btn.y + 20,
          btn.w - 8,
          13,
          activeTemp ? '#ffffff' : '#94a3b8',
          'center',
          'bold'
        );
      }

      drawFittedText(c, '3. FIRST-LAYER FLOW', 570, 294, 260, 14, phase === 'flow' ? '#fde047' : '#cbd5e1', 'left', 'bold');
      drawRoundedRect(c, 570, 310, 280, 24, 12, '#0f172a', '#64748b', 2);
      drawRoundedRect(c, 570 + 0.36 * 280, 312, 0.28 * 280, 20, 6, '#22c55e');
      drawRoundedRect(c, 570 + flowCursor * 280 - 5, 304, 10, 36, 4, '#ffffff', '#0f172a', 2);

      drawFittedText(c, `LIVE PRINT ODDS: ${odds}%`, 710, 378, 260, 20, odds >= 80 ? '#4ade80' : '#fde047', 'center', 'bold');

      drawRoundedRect(c, ACTION_BTN.x, ACTION_BTN.y, ACTION_BTN.w, ACTION_BTN.h, 12, '#2563eb', '#93c5fd', 2.5);
      const btnLabel = phase === 'bed' ? 'CONFIRM BED -> TEMP' : phase === 'temp' ? 'CONFIRM TEMP -> FLOW' : 'LOCK FIRST LAYER!';
      drawFittedText(c, btnLabel, ACTION_BTN.x + ACTION_BTN.w * 0.5, ACTION_BTN.y + 36, 250, 15, '#ffffff', 'center', 'bold');

      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          'Arrows Adjust Screw/Temp  |  Space Next Phase  |  Esc Cancel',
          'Tap Corners, -/+ Nudge, Temp Buttons & Confirm  |  Back Cancel'
        ),
        LOGICAL_W * 0.5,
        506,
        780,
        14,
        '#cbd5e1',
        'center'
      );

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      const bp = resolveBlueprint();
      return [
        { label: 'Blueprint', value: bp.id },
        { label: 'Printer', value: bp.printer },
        { label: 'Phase', value: phase.toUpperCase() },
        { label: 'Calibration', value: `${currentCalibration()}/100` },
        { label: 'Odds', value: `${currentOdds()}%` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
