import type { MinigameResult } from '../engine/types';
import {
  advanceFixedStep,
  buildMinigameResult,
  clamp,
  computeViewportLayout,
  consumeLatchedEdges,
  createFixedStepClock,
  createInputLatch,
  drawFittedText,
  drawHudBar,
  drawPanelCard,
  drawRoundedRect,
  drawVectorFlame,
  drawVectorStar,
  emitSoundSafe,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  latchInputEdges,
  screenToLogical,
  type FixedStepClock,
  type InputLatch,
  type ViewportLayout
} from './shared';
import type { MinigameContext, MinigameController, MinigameInputState } from './types';

const LOGICAL_W = 900;
const LOGICAL_H = 540;
const SIREN_DURATION_SEC = 2.0;
const YAY_DURATION_SEC = 1.2;
const SPRAY_BURST_COOLDOWN_SEC = 0.14;

export type FireRescuePhase = 'dial_911' | 'siren_arrive' | 'hose_spray' | 'yay' | 'done';

export interface FlameTarget {
  readonly id: 'couch' | 'tv' | 'deck' | 'roof';
  readonly label: string;
  readonly x: number;
  readonly y: number;
  hp: number;
}

const DIAL_SEQUENCE: readonly ('9' | '1' | '1')[] = ['9', '1', '1'];

const PAD_9_RECT = { x: 250, y: 274, w: 170, h: 92 };
const PAD_1_RECT = { x: 480, y: 274, w: 170, h: 92 };

function makeInitialFlames(): FlameTarget[] {
  return [
    { id: 'couch', label: 'Couch', x: 220, y: 295, hp: 100 },
    { id: 'tv', label: 'TV', x: 375, y: 255, hp: 100 },
    { id: 'deck', label: 'Deck', x: 545, y: 318, hp: 100 },
    { id: 'roof', label: 'Roof', x: 460, y: 170, hp: 100 }
  ];
}

export function createFireRescueMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let phase: FireRescuePhase = 'dial_911';
  let dialIdx = 0;
  let wrongTaps = 0;
  let sirenTimer = 0;
  let yayTimer = 0;
  let treehouseHp = 100;
  let flames: FlameTarget[] = makeInitialFlames();
  let hoseAimX = 450;
  let hoseSpraying = false;
  let hoseVisualActive = false;
  let sprayBurstCooldown = 0;
  let sprayBurstTimer = 0;
  let burstCreditRemaining = 0;
  let wasContinuousSpraying = false;
  let heldLeft = false;
  let heldRight = false;
  let heldAction = false;
  let pointerDownHeld = false;
  let lastPointerX: number | undefined;
  let lastPointerY: number | undefined;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
  let animPhase = 0;
  let banner = 'EVIL HAMBURGER ALERT! Dial 9-1-1 (tap tap tap)!';

  const resetHoseVisuals = (): void => {
    hoseSpraying = false;
    hoseVisualActive = false;
    sprayBurstCooldown = 0;
    sprayBurstTimer = 0;
    burstCreditRemaining = 0;
    wasContinuousSpraying = false;
    heldLeft = false;
    heldRight = false;
    heldAction = false;
    pointerDownHeld = false;
    lastPointerX = undefined;
    lastPointerY = undefined;
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    phase = 'dial_911';
    dialIdx = 0;
    wrongTaps = 0;
    sirenTimer = 0;
    yayTimer = 0;
    treehouseHp = 100;
    flames = makeInitialFlames();
    hoseAimX = 450;
    resetHoseVisuals();
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
    animPhase = 0;
    banner = 'Dial 9-1-1 (tap tap tap) to call Chief Miller!';
  };

  const finishOnce = (won: boolean): void => {
    if (finished || !ctx) return;
    finished = true;
    phase = 'done';
    resetHoseVisuals();
    const score = won ? Math.max(150, Math.round(treehouseHp * 3.5) - wrongTaps * 10) : Math.max(0, 40 - wrongTaps * 5);
    const summaryText = won
      ? `Weeee-ooooo! Yay! Treehouse saved with ${Math.round(treehouseHp)}% HP intact!`
      : 'The treehouse got too smoky — Chief Miller says regroup and retry the drill!';
    const result = buildMinigameResult({
      minigameId: 'fire_rescue',
      completed: won,
      score,
      statRewards: {
        fun: won ? 18 : 4,
        strength: won ? 4 : 1,
        xp: won ? 75 : 15,
        energy: -10
      },
      ...(won ? { itemsAwarded: { fire_extinguisher: 1 } } : {}),
      minutesSpent: 20,
      summaryText,
      soundCues: [{ id: won ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, won ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const handleDialTap = (digit?: string): void => {
    if (finished || !ctx) return;
    if (phase !== 'dial_911') {
      // Premature/extra taps during siren/yay are safely ignored with gentle feedback.
      return;
    }
    const expected = DIAL_SEQUENCE[dialIdx] ?? '1';
    if (digit === undefined || digit === expected) {
      dialIdx += 1;
      emitSoundSafe(ctx, 'ui_confirm', 0.8, 0.9 + dialIdx * 0.15);
      if (dialIdx >= DIAL_SEQUENCE.length) {
        phase = 'siren_arrive';
        sirenTimer = 0;
        banner = 'Weeee-ooooo! Firetruck inbound!';
        emitSoundSafe(ctx, 'siren_wail');
      } else {
        banner = `Dialed ${DIAL_SEQUENCE.slice(0, dialIdx).join('-')}... next digit: ${DIAL_SEQUENCE[dialIdx]}`;
      }
    } else {
      wrongTaps += 1;
      banner = `Easy! Next digit is "${expected}" (9-1-1 tap tap tap)!`;
      emitSoundSafe(ctx, 'ui_deny');
    }
  };

  const applyHoseSpray = (dt: number, targetX: number): void => {
    let extinguished = 0;
    for (const f of flames) {
      if (f.hp <= 0) {
        extinguished += 1;
        continue;
      }
      if (Math.abs(targetX - f.x) <= 78) {
        f.hp = Math.max(0, f.hp - 115 * dt);
        if (f.hp <= 0) {
          extinguished += 1;
          banner = `${f.label} flame extinguished!`;
          emitSoundSafe(ctx, 'coin_pickup', 0.7, 1.2);
        }
      }
    }
    if (extinguished >= flames.length) {
      phase = 'yay';
      yayTimer = 0;
      resetHoseVisuals();
      banner = 'YAY! Every treehouse flame is out!';
      emitSoundSafe(ctx, 'minigame_win');
    }
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    animPhase += dt;
    sprayBurstCooldown = Math.max(0, sprayBurstCooldown - dt);
    sprayBurstTimer = Math.max(0, sprayBurstTimer - dt);
    const edges = consumeLatchedEdges(latch);

    if (phase === 'dial_911') {
      hoseVisualActive = false;
      if (edges.pointerJustDown) {
        const mapped = screenToLogical(lastPointerX, lastPointerY, lastLayout);
        if (mapped && isPointInRect(mapped.x, mapped.y, PAD_9_RECT.x, PAD_9_RECT.y, PAD_9_RECT.w, PAD_9_RECT.h)) {
          handleDialTap('9');
        } else if (mapped && isPointInRect(mapped.x, mapped.y, PAD_1_RECT.x, PAD_1_RECT.y, PAD_1_RECT.w, PAD_1_RECT.h)) {
          handleDialTap('1');
        } else {
          handleDialTap();
        }
        return;
      }
      if (edges.actionJustPressed) {
        handleDialTap();
      }
      return;
    }

    if (phase === 'siren_arrive') {
      hoseVisualActive = false;
      sirenTimer += dt;
      if (sirenTimer >= SIREN_DURATION_SEC) {
        phase = 'hose_spray';
        banner = 'Aim hose left/right & spray Couch, TV, Deck, and Roof!';
      }
      return;
    }

    if (phase === 'hose_spray') {
      if (heldLeft) hoseAimX = clamp(hoseAimX - 360 * dt, 140, 740);
      if (heldRight) hoseAimX = clamp(hoseAimX + 360 * dt, 140, 740);
      if (pointerDownHeld && lastPointerX !== undefined) {
        const mapped = screenToLogical(lastPointerX, lastPointerY ?? lastLayout.offsetY + lastLayout.logicalH * lastLayout.scale * 0.5, lastLayout);
        if (mapped) {
          hoseAimX = clamp(mapped.x, 140, 740);
        }
      }

      let activeFlames = 0;
      for (const f of flames) {
        if (f.hp > 0) activeFlames += 1;
      }
      treehouseHp = Math.max(0, treehouseHp - activeFlames * 2.1 * dt);
      const spraying = heldAction || pointerDownHeld || hoseSpraying;
      if (wasContinuousSpraying && !spraying) {
        sprayBurstCooldown = Math.max(sprayBurstCooldown, SPRAY_BURST_COOLDOWN_SEC);
      }
      wasContinuousSpraying = spraying;
      hoseVisualActive = spraying || sprayBurstTimer > 0;
      if (spraying) {
        if (burstCreditRemaining > 0) {
          const covered = Math.min(dt, burstCreditRemaining);
          burstCreditRemaining = Math.max(0, burstCreditRemaining - covered);
          const remainingDt = dt - covered;
          if (remainingDt > 1e-9) {
            applyHoseSpray(remainingDt, hoseAimX);
          }
        } else {
          applyHoseSpray(dt, hoseAimX);
        }
      } else if (burstCreditRemaining > 0) {
        burstCreditRemaining = Math.max(0, burstCreditRemaining - dt);
      }
      if (treehouseHp <= 0 && phase === 'hose_spray') {
        finishOnce(false);
      }
      return;
    }

    if (phase === 'yay') {
      hoseVisualActive = false;
      yayTimer += dt;
      if (yayTimer >= YAY_DURATION_SEC) {
        finishOnce(true);
      }
    }
  };

  return {
    id: 'fire_rescue',
    title: '911 Fire Rescue Drill',

    mount(nextCtx: MinigameContext): void {
      resetAll(nextCtx);
    },

    update(dt: number, input: MinigameInputState): void {
      if (finished || !ctx) return;
      if (input.cancelJustPressed) {
        finished = true;
        phase = 'done';
        resetHoseVisuals();
        ctx.cancel();
        return;
      }
      if (!Number.isFinite(dt) || dt <= 0) return;
      heldLeft = input.left;
      heldRight = input.right;
      heldAction = Boolean(input.action);
      pointerDownHeld = Boolean(input.pointerDown);
      if (input.pointerDown) {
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
        phase = 'done';
        resetHoseVisuals();
        ctx.cancel();
        return;
      }
      if (type === 'tap_911') {
        if (payload === undefined) {
          handleDialTap(undefined);
          return;
        }
        if (payload === '9' || payload === '1' || payload === 9 || payload === 1) {
          handleDialTap(String(payload));
          return;
        }
        handleDialTap('__invalid__');
        return;
      }
      if (type === 'aim' && typeof payload === 'number' && Number.isFinite(payload)) {
        hoseAimX = clamp(payload, 140, 740);
        return;
      }
      if (type === 'spray_start') {
        hoseSpraying = true;
        return;
      }
      if (type === 'spray_stop') {
        if (hoseSpraying || wasContinuousSpraying) {
          sprayBurstCooldown = Math.max(sprayBurstCooldown, SPRAY_BURST_COOLDOWN_SEC);
        }
        hoseSpraying = false;
        return;
      }
      if (type === 'spray_burst' && phase === 'hose_spray') {
        if (typeof payload === 'number' && Number.isFinite(payload)) {
          hoseAimX = clamp(payload, 140, 740);
        }
        const continuousActive = heldAction || pointerDownHeld || hoseSpraying;
        if (continuousActive || wasContinuousSpraying || sprayBurstCooldown > 0 || burstCreditRemaining > 0) return;
        sprayBurstCooldown = SPRAY_BURST_COOLDOWN_SEC;
        sprayBurstTimer = SPRAY_BURST_COOLDOWN_SEC;
        burstCreditRemaining = SPRAY_BURST_COOLDOWN_SEC;
        hoseVisualActive = true;
        applyHoseSpray(SPRAY_BURST_COOLDOWN_SEC, hoseAimX);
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
        if (phase === 'dial_911') {
          if (isPointInRect(mapped.x, mapped.y, PAD_9_RECT.x, PAD_9_RECT.y, PAD_9_RECT.w, PAD_9_RECT.h)) {
            handleDialTap('9');
          } else if (isPointInRect(mapped.x, mapped.y, PAD_1_RECT.x, PAD_1_RECT.y, PAD_1_RECT.w, PAD_1_RECT.h)) {
            handleDialTap('1');
          } else {
            handleDialTap();
          }
        } else if (phase === 'hose_spray') {
          hoseAimX = clamp(mapped.x, 140, 740);
          const continuousActive = heldAction || pointerDownHeld || hoseSpraying;
          if (continuousActive || wasContinuousSpraying || sprayBurstCooldown > 0 || burstCreditRemaining > 0) return;
          sprayBurstCooldown = SPRAY_BURST_COOLDOWN_SEC;
          sprayBurstTimer = SPRAY_BURST_COOLDOWN_SEC;
          burstCreditRemaining = SPRAY_BURST_COOLDOWN_SEC;
          hoseVisualActive = true;
          applyHoseSpray(SPRAY_BURST_COOLDOWN_SEC, hoseAimX);
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;

      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Night rescue sky
      const sky = c.createLinearGradient(0, 0, 0, 380);
      sky.addColorStop(0, '#0f172a');
      sky.addColorStop(1, phase === 'yay' ? '#065f46' : '#312e81');
      c.fillStyle = sky;
      c.fillRect(0, 0, LOGICAL_W, 380);
      // Lawn
      c.fillStyle = '#15803d';
      c.fillRect(0, 370, LOGICAL_W, LOGICAL_H - 370);

      // Treehouse structure
      drawRoundedRect(c, 265, 290, 26, 110, 4, '#713f12');
      drawRoundedRect(c, 480, 290, 26, 110, 4, '#713f12');
      drawRoundedRect(c, 195, 198, 390, 142, 8, '#b45309', '#451a03', 4);
      // Shed roof
      c.fillStyle = '#7c2d12';
      c.beginPath();
      c.moveTo(175, 200);
      c.lineTo(605, 152);
      c.lineTo(605, 202);
      c.closePath();
      c.fill();
      // Couch & TV silhouettes
      drawRoundedRect(c, 210, 286, 86, 36, 8, '#7e22ce', '#3b0764', 2);
      drawRoundedRect(c, 342, 240, 74, 48, 5, '#0f172a', '#94a3b8', 3);

      // Flickering flames
      for (const f of flames) {
        if (f.hp <= 0) continue;
        const size = 18 + (f.hp / 100) * 28;
        drawVectorFlame(c, f.x, f.y, size, animPhase + f.x * 0.02);
        drawFittedText(c, `${f.label}`, f.x, f.y + 34, 68, 12, '#fef08a', 'center', 'bold');
      }

      // Firetruck rolling in during siren_arrive and staying for hose_spray/yay
      if (phase !== 'dial_911') {
        const truckX = phase === 'siren_arrive' ? -220 + (sirenTimer / SIREN_DURATION_SEC) * 260 : 40;
        drawRoundedRect(c, truckX, 346, 168, 72, 10, '#dc2626', '#7f1d1d', 3);
        drawRoundedRect(c, truckX + 114, 358, 42, 26, 4, '#bae6fd', '#0f172a', 2);
        c.fillStyle = '#0f172a';
        c.beginPath();
        c.arc(truckX + 34, 422, 18, 0, Math.PI * 2);
        c.arc(truckX + 132, 422, 18, 0, Math.PI * 2);
        c.fill();
        // Flashing siren lights
        const flashRed = Math.floor(animPhase * 10) % 2 === 0;
        c.fillStyle = flashRed ? '#ef4444' : '#3b82f6';
        c.beginPath();
        c.arc(truckX + 132, 338, 10, 0, Math.PI * 2);
        c.fill();
        if (phase === 'siren_arrive') {
          drawFittedText(c, 'Weeee-ooooo!', truckX + 90, 316, 180, 22, '#fde047', 'center', 'bold');
        }
      }

      // Water hose stream
      if (phase === 'hose_spray') {
        c.strokeStyle = '#38bdf8';
        c.lineWidth = hoseSpraying || hoseVisualActive || sprayBurstTimer > 0 ? 14 : 5;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(192, 376);
        c.quadraticCurveTo((192 + hoseAimX) * 0.5, 220, hoseAimX, 265);
        c.stroke();
        // Crosshair
        c.strokeStyle = '#bae6fd';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(hoseAimX, 265, 26, 0, Math.PI * 2);
        c.stroke();
      }

      // Dial 9-1-1 keypad overlay
      if (phase === 'dial_911') {
        drawPanelCard(c, 210, 178, 480, 218, 'rgba(15, 23, 42, 0.94)', '#ef4444');
        const nextDigit = DIAL_SEQUENCE[dialIdx] ?? '1';
        drawFittedText(c, `DIAL 9-1-1:  ${DIAL_SEQUENCE.slice(0, dialIdx).join(' - ')}${dialIdx > 0 ? ' - ' : ''}[ ${nextDigit} ]`, 450, 226, 420, 26, '#fde047', 'center', 'bold');
        drawFittedText(c, 'Tap-Tap-Tap! (9 -> 1 -> 1)', 450, 254, 360, 14, '#fca5a5', 'center');

        drawRoundedRect(c, PAD_9_RECT.x, PAD_9_RECT.y, PAD_9_RECT.w, PAD_9_RECT.h, 14, nextDigit === '9' ? '#dc2626' : '#1e293b', '#fde047', 3);
        drawFittedText(c, '9', PAD_9_RECT.x + PAD_9_RECT.w * 0.5, PAD_9_RECT.y + 62, 120, 44, '#ffffff', 'center', 'bold');

        drawRoundedRect(c, PAD_1_RECT.x, PAD_1_RECT.y, PAD_1_RECT.w, PAD_1_RECT.h, 14, nextDigit === '1' ? '#dc2626' : '#1e293b', '#fde047', 3);
        drawFittedText(c, '1', PAD_1_RECT.x + PAD_1_RECT.w * 0.5, PAD_1_RECT.y + 62, 120, 44, '#ffffff', 'center', 'bold');
      }

      // Yay! Confetti stars
      if (phase === 'yay') {
        drawFittedText(c, 'YAY!', LOGICAL_W * 0.5, 200, 320, 74, '#fde047', 'center', 'bold');
        for (let i = 0; i < 12; i += 1) {
          const sx = 120 + i * 62;
          const sy = 100 + Math.abs(Math.sin(animPhase * 4 + i)) * 220;
          drawVectorStar(c, sx, sy, 14, 6, 5, i % 2 === 0 ? '#4ade80' : '#38bdf8');
        }
      }

      // Header HUD
      drawPanelCard(c, 26, 16, LOGICAL_W - 52, 58, 'rgba(15, 23, 42, 0.9)', '#ef4444');
      drawFittedText(c, banner, 44, 46, 560, 16, '#fef08a', 'left', 'bold');
      drawFittedText(c, `Treehouse HP ${Math.round(treehouseHp)}%`, 755, 38, 210, 13, '#f8fafc', 'center', 'bold');
      drawHudBar(c, 650, 46, 210, 14, treehouseHp / 100, treehouseHp > 40 ? '#4ade80' : '#ef4444');

      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          phase === 'dial_911' ? 'Press Space to Tap 9-1-1  |  Esc Cancel' : 'Arrows Aim + Hold Space Spray  |  Esc Cancel',
          phase === 'dial_911' ? 'Tap 9 then 1 then 1!  |  Back Cancel' : 'Drag/Tap Flames to Spray Hose!'
        ),
        LOGICAL_W * 0.5,
        504,
        780,
        14,
        '#f8fafc',
        'center',
        'bold'
      );

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
      phase = 'done';
      resetHoseVisuals();
      latch = createInputLatch();
    },

    getHudSummary(): { label: string; value: string }[] {
      const lit = flames.filter((f) => f.hp > 0).length;
      return [
        { label: 'Phase', value: phase.replace('_', ' ').toUpperCase() },
        { label: 'Treehouse HP', value: `${Math.round(treehouseHp)}%` },
        { label: 'Flames Lit', value: `${lit}/${flames.length}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
