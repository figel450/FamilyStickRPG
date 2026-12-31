import {
  DOG_CANVAS_HEIGHT,
  DOG_CANVAS_WIDTH,
  getDogChaseFenceSpeed,
  pruneOffscreenFences,
  spawnFenceInBounds,
  type DogFence
} from '../engine/economy';
import type { SeededRng } from '../engine/rng';
import type { CharacterId, GameState, MinigameResult } from '../engine/types';
import { BEIGNET_PENALTY_ENERGY, DOG_TOY_COOLDOWN_MINUTES } from '../engine/world';
import {
  advanceFixedStep,
  buildMinigameResult,
  clamp,
  computeViewportLayout,
  consumeLatchedEdges,
  createFixedStepClock,
  createInputLatch,
  drawFittedText,
  drawFourLeggedDog,
  drawHudBar,
  drawPanelCard,
  drawRoundedRect,
  drawStickHero,
  drawVectorBone,
  emitSoundSafe,
  ensureRng,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
  isTouchMode,
  latchInputEdges,
  screenToLogical,
  type FixedStepClock,
  type InputLatch,
  type ViewportLayout
} from './shared';
import type { MinigameContext, MinigameController, MinigameInputState } from './types';

const GROUND_Y = 352;
const RUNNER_X = 275;
const RUNNER_HALF_W = 16;
const RUNNER_HEIGHT = 60;
export const DOG_GRAVITY = 1650;
export const DOG_JUMP_VELOCITY_BASE = -560;
export const DOG_JUMP_VELOCITY_3D_SHOES = -650;
const ESCAPE_DURATION_SEC = 15.0;
const DISTRACT_OUTRO_SEC = 1.1;
const CATCH_OUTRO_SEC = 0.7;

export type DogChaseVariant = 'beignet' | 'kylo_finn';
export type DogChaseOutcome = 'escaped' | 'distracted' | 'caught';

export function has3dPrintedShoes(state: Pick<GameState, 'inventory' | 'flags'>): boolean {
  const count = state?.inventory?.items?.['shoes_3d_item'] ?? 0;
  return (Number.isFinite(count) && count > 0) || Boolean(state?.flags?.['printed_shoes_3d']);
}

export function getDogJumpVelocity(has3dShoes: boolean): number {
  return has3dShoes ? DOG_JUMP_VELOCITY_3D_SHOES : DOG_JUMP_VELOCITY_BASE;
}

export function getDogJumpApexHeight(has3dShoes: boolean): number {
  const vy = getDogJumpVelocity(has3dShoes);
  return (vy * vy) / (2 * DOG_GRAVITY);
}

const JUMP_BTN = { x: 28, y: 344, w: 120, h: 58 };
const TOY_BTN = { x: DOG_CANVAS_WIDTH - 148, y: 344, w: 120, h: 58 };

export function createDogChaseMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let rng: SeededRng = ensureRng(undefined, 'dog_chase');
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let character: CharacterId = 'asher';
  let variant: DogChaseVariant = 'beignet';
  let hasShoes = false;
  let fenceSpeed = getDogChaseFenceSpeed(false);
  let toyCount = 0;
  let toyCooldownMins = 0;
  let toyThrown = false;
  let toyArcTimer = 0;

  let runnerY = GROUND_Y;
  let runnerVy = 0;
  let onGround = true;
  let stridePhase = 0;
  let timeSurvived = 0;
  let spawnTimer = 1.1;
  let nextFenceId = 1;
  let fences: DogFence[] = [];
  let fencesDodged = 0;
  let status: 'running' | 'distracted' | 'caught' | 'done' = 'running';
  let outroTimer = 0;
  let banner = '';
  let lastOutcome: DogChaseOutcome = 'escaped';
  let lastLayout: ViewportLayout = computeViewportLayout(
    DOG_CANVAS_WIDTH,
    DOG_CANVAS_HEIGHT,
    DOG_CANVAS_WIDTH,
    DOG_CANVAS_HEIGHT
  );
  let lastPointerX: number | undefined;
  let lastPointerY: number | undefined;

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    rng = ensureRng(nextCtx.rng, 'dog_chase');
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    lastLayout = computeViewportLayout(
      DOG_CANVAS_WIDTH,
      DOG_CANVAS_HEIGHT,
      DOG_CANVAS_WIDTH,
      DOG_CANVAS_HEIGHT
    );
    lastPointerX = undefined;
    lastPointerY = undefined;

    character = nextCtx.character;
    const rawDog = String(nextCtx.meta?.['dogId'] ?? 'beignet').toLowerCase();
    variant = rawDog.includes('kylo') || rawDog.includes('finn') ? 'kylo_finn' : 'beignet';
    hasShoes = has3dPrintedShoes(nextCtx.state);
    fenceSpeed = getDogChaseFenceSpeed(hasShoes);

    const rawToys = nextCtx.state?.inventory?.items?.['dog_toy'] ?? 0;
    toyCount = Number.isFinite(rawToys) ? Math.max(0, Math.floor(rawToys)) : 0;
    const rawCd = nextCtx.state?.buffs?.dogToyCooldownMinutes;
    toyCooldownMins =
      typeof rawCd === 'number' && Number.isFinite(rawCd)
        ? Math.max(0, Math.floor(rawCd))
        : rawCd === undefined
          ? 0
          : Infinity;
    toyThrown = false;
    toyArcTimer = 0;

    runnerY = GROUND_Y;
    runnerVy = 0;
    onGround = true;
    stridePhase = 0;
    timeSurvived = 0;
    spawnTimer = 1.15;
    nextFenceId = 1;
    fences = [];
    fencesDodged = 0;
    status = 'running';
    outroTimer = 0;
    lastOutcome = 'escaped';
    banner = variant === 'kylo_finn' ? 'Kylo & Finn Zoomies!' : 'Beignet Wants Your Lunch!';
  };

  const tryJump = (): void => {
    if (finished || status !== 'running' || !onGround) return;
    runnerVy = getDogJumpVelocity(hasShoes);
    onGround = false;
    emitSoundSafe(ctx, 'jump');
  };

  const tryThrowToy = (): boolean => {
    if (finished || !ctx || status !== 'running') return false;
    if (toyCount <= 0) {
      banner = 'No Dog Toy! 3D print one in the Garage.';
      emitSoundSafe(ctx, 'ui_deny');
      return false;
    }
    if (toyCooldownMins > 0) {
      banner = Number.isFinite(toyCooldownMins)
        ? `Toy on cooldown (${toyCooldownMins}m left)`
        : 'Toy unavailable (cooldown invalid)';
      emitSoundSafe(ctx, 'ui_deny');
      return false;
    }
    toyCount -= 1;
    toyCooldownMins = DOG_TOY_COOLDOWN_MINUTES;
    toyThrown = true;
    toyArcTimer = 0;
    status = 'distracted';
    outroTimer = 0;
    lastOutcome = 'distracted';
    banner = 'SQUEAK! Dog distracted 100%! (+10 Fun)';
    emitSoundSafe(ctx, 'toy_squeak');
    return true;
  };

  const finishOnce = (outcome: DogChaseOutcome): void => {
    if (finished || !ctx) return;
    finished = true;
    status = 'done';
    lastOutcome = outcome;

    const dogName = variant === 'kylo_finn' ? 'Kylo & Finn' : 'Beignet';
    const rawEnergy = ctx.state?.energy;
    const safeEnergy = Math.max(0, typeof rawEnergy === 'number' && Number.isFinite(rawEnergy) ? Math.floor(rawEnergy) : 0);
    const energyPenalty = -Math.min(BEIGNET_PENALTY_ENERGY, safeEnergy);

    if (outcome === 'distracted') {
      const score = 200 + Math.round(timeSurvived * 10) + fencesDodged * 15;
      const result = buildMinigameResult({
        minigameId: 'dog_chase',
        completed: true,
        score,
        statRewards: {
          fun: 10,
          strength: 2,
          xp: 35
        },
        minutesSpent: 10,
        summaryText: `Distracted ${dogName} with a squeaky Dog Toy! Clean escape (outcome: distracted, +10 Fun).`,
        soundCues: [{ id: 'toy_squeak' }, { id: 'minigame_win' }]
      });
      lastResult = result;
      ctx.finish(result);
      return;
    }

    if (outcome === 'escaped') {
      const score = 150 + fencesDodged * 25 + Math.round(timeSurvived * 10);
      const result = buildMinigameResult({
        minigameId: 'dog_chase',
        completed: true,
        score,
        statRewards: {
          strength: 4,
          fun: 12,
          xp: 45,
          energy: -Math.min(6, safeEnergy)
        },
        minutesSpent: 12,
        summaryText: `Outran ${dogName}! Cleared ${fencesDodged} fence${fencesDodged === 1 ? '' : 's'} (outcome: escaped${hasShoes ? ', 3D Shoes' : ''}).`,
        soundCues: [{ id: 'minigame_win' }]
      });
      lastResult = result;
      ctx.finish(result);
      return;
    }

    const score = Math.round(timeSurvived * 10) + fencesDodged * 10;
    const result = buildMinigameResult({
      minigameId: 'dog_chase',
      completed: false,
      score,
      statRewards: {
        energy: energyPenalty,
        fun: 4,
        xp: 12
      },
      minutesSpent: 10,
      summaryText: `${dogName} caught up and playfully bumped you! (outcome: caught, energy ${energyPenalty}).`,
      soundCues: [{ id: 'dog_bark' }, { id: 'ui_cancel' }]
    });
    lastResult = result;
    ctx.finish(result);
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    stridePhase += dt;
    const edges = consumeLatchedEdges(latch);

    if (status === 'distracted') {
      toyArcTimer += dt;
      outroTimer += dt;
      if (outroTimer >= DISTRACT_OUTRO_SEC) {
        finishOnce('distracted');
      }
      return;
    }

    if (status === 'caught') {
      outroTimer += dt;
      if (outroTimer >= CATCH_OUTRO_SEC) {
        finishOnce('caught');
      }
      return;
    }

    // Running state
    if (edges.secondaryJustPressed) {
      if (tryThrowToy()) return;
    }
    if (edges.pointerJustDown) {
      const mapped = screenToLogical(lastPointerX, lastPointerY, lastLayout);
      if (mapped && isPointInRect(mapped.x, mapped.y, TOY_BTN.x, TOY_BTN.y, TOY_BTN.w, TOY_BTN.h)) {
        if (tryThrowToy()) return;
      } else {
        tryJump();
      }
    }
    if (edges.actionJustPressed) {
      tryJump();
    }

    // Gravity & jumping
    if (!onGround) {
      runnerVy += DOG_GRAVITY * dt;
      runnerY += runnerVy * dt;
      if (runnerY >= GROUND_Y) {
        runnerY = GROUND_Y;
        runnerVy = 0;
        onGround = true;
      }
    }

    timeSurvived += dt;
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      const f = spawnFenceInBounds(nextFenceId, rng);
      nextFenceId += 1;
      fences.push(f);
      spawnTimer = rng.nextRange(1.45, 2.35);
    }

    for (const f of fences) {
      const prevX = f.x + f.w;
      f.x -= fenceSpeed * dt;
      if (prevX >= RUNNER_X - RUNNER_HALF_W && f.x + f.w < RUNNER_X - RUNNER_HALF_W) {
        fencesDodged += 1;
        emitSoundSafe(ctx, 'ui_confirm', 0.5, 1.3);
      }

      // Collision check against runner box (forgiving inner padding)
      const pLeft = RUNNER_X - RUNNER_HALF_W + 4;
      const pRight = RUNNER_X + RUNNER_HALF_W - 4;
      const pBottom = runnerY - 2;
      const pTop = runnerY - RUNNER_HEIGHT + 10;
      const fLeft = f.x + 3;
      const fRight = f.x + f.w - 3;
      const fTop = GROUND_Y - f.h + 4;
      if (pRight > fLeft && pLeft < fRight && pBottom > fTop && pTop < GROUND_Y) {
        status = 'caught';
        outroTimer = 0;
        banner = variant === 'kylo_finn' ? 'Kylo & Finn tackled you!' : 'Beignet got a fence-trip snack!';
        emitSoundSafe(ctx, 'dog_bark');
        return;
      }
    }

    fences = pruneOffscreenFences(fences, -80);

    if (timeSurvived >= ESCAPE_DURATION_SEC) {
      finishOnce('escaped');
    }
  };

  return {
    id: 'dog_chase',
    title: 'Neighborhood Dog Chase',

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
      if (input.up) {
        latch.actionJustPressed = true;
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
      if (type === 'jump' || type === 'action') {
        tryJump();
        return;
      }
      if (type === 'throw_toy' || type === 'secondary') {
        tryThrowToy();
        return;
      }
      if (type === 'pointer_tap' && payload && typeof payload === 'object') {
        const pt = payload as { x?: number; y?: number; width?: number; height?: number };
        const layout =
          typeof pt.width === 'number' && pt.width > 0 && typeof pt.height === 'number' && pt.height > 0
            ? computeViewportLayout(pt.width, pt.height, DOG_CANVAS_WIDTH, DOG_CANVAS_HEIGHT)
            : lastLayout;
        const mapped = screenToLogical(pt.x, pt.y, layout);
        if (mapped && isPointInRect(mapped.x, mapped.y, TOY_BTN.x, TOY_BTN.y, TOY_BTN.w, TOY_BTN.h)) {
          tryThrowToy();
        } else {
          tryJump();
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, DOG_CANVAS_WIDTH, DOG_CANVAS_HEIGHT);
      lastLayout = layout;

      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Sky & Georgia neighborhood backdrop
      const sky = c.createLinearGradient(0, 0, 0, GROUND_Y);
      sky.addColorStop(0, '#60a5fa');
      sky.addColorStop(1, '#dbeafe');
      c.fillStyle = sky;
      c.fillRect(0, 0, DOG_CANVAS_WIDTH, GROUND_Y);

      // Scrolling houses silhouette
      const houseScroll = (stridePhase * fenceSpeed * 0.25) % 240;
      for (let i = -1; i < 6; i += 1) {
        const hx = i * 240 - houseScroll;
        drawRoundedRect(c, hx, 215, 130, 92, 4, i % 2 === 0 ? '#fef3c7' : '#e2e8f0', '#94a3b8', 2);
        c.fillStyle = i % 2 === 0 ? '#7c2d12' : '#334155';
        c.beginPath();
        c.moveTo(hx - 12, 217);
        c.lineTo(hx + 65, 174);
        c.lineTo(hx + 142, 217);
        c.closePath();
        c.fill();
      }

      // Grass strip & sidewalk
      c.fillStyle = '#22c55e';
      c.fillRect(0, 305, DOG_CANVAS_WIDTH, 48);
      c.fillStyle = '#e2e8f0';
      c.fillRect(0, GROUND_Y, DOG_CANVAS_WIDTH, DOG_CANVAS_HEIGHT - GROUND_Y);
      // Dashed sidewalk lines
      const dashOffset = (stridePhase * fenceSpeed) % 80;
      c.strokeStyle = '#94a3b8';
      c.lineWidth = 3;
      for (let x = -dashOffset; x < DOG_CANVAS_WIDTH + 80; x += 80) {
        c.beginPath();
        c.moveTo(x, GROUND_Y + 26);
        c.lineTo(x + 36, GROUND_Y + 26);
        c.stroke();
      }

      // Draw fences
      for (const f of fences) {
        drawRoundedRect(c, f.x, GROUND_Y - f.h, f.w, f.h, 4, '#b45309', '#451a03', 2);
        c.fillStyle = '#f59e0b';
        c.fillRect(f.x + 5, GROUND_Y - f.h + 8, f.w - 10, 6);
        c.fillRect(f.x + 5, GROUND_Y - f.h + 22, f.w - 10, 6);
      }

      // Draw chaser dog(s) — real 4-legged animated dogs!
      const distracted = status === 'distracted';
      const dogSlide = distracted ? clamp(toyArcTimer * 85, 0, 120) : 0;
      if (variant === 'kylo_finn') {
        drawFourLeggedDog(c, 108 - dogSlide * 0.7, GROUND_Y - 2, 1.05, 'kylo', stridePhase, distracted);
        drawFourLeggedDog(c, 162 - dogSlide * 0.4, GROUND_Y + 4, 0.96, 'finn', stridePhase + 0.4, distracted);
      } else {
        drawFourLeggedDog(c, 132 - dogSlide * 0.55, GROUND_Y + 2, 1.15, 'beignet', stridePhase, distracted);
      }

      // Bouncing squeaky bone toy arc when thrown
      if (toyThrown) {
        const t = clamp(toyArcTimer / DISTRACT_OUTRO_SEC, 0, 1);
        const bx = RUNNER_X - t * 240;
        const by = GROUND_Y - 56 - Math.abs(Math.sin(t * Math.PI * 2.5)) * 110 * (1 - t * 0.5);
        drawVectorBone(c, bx, by, 34, t * Math.PI * 5, '#fef08a', '#b45309');
        drawFittedText(c, 'SQUEAK!', bx, by - 26, 90, 14, '#fef08a', 'center', 'bold');
      }

      // Draw hero stick figure
      drawStickHero(c, RUNNER_X, runnerY, 1.05, character, {
        pose: !onGround ? 'jump' : status === 'distracted' ? 'celebrate' : 'run',
        phase: stridePhase,
        facing: 1,
        has3dShoes: hasShoes
      });

      // Top HUD card
      drawPanelCard(c, 18, 12, DOG_CANVAS_WIDTH - 36, 58, 'rgba(15, 23, 42, 0.88)', '#f59e0b');
      drawFittedText(c, banner, 36, 38, 340, 17, '#fde047', 'left', 'bold');
      const perkTag = hasShoes ? '3D Shoes Active (High Jump, Fair 280px/s)' : 'Standard Sneakers (280px/s)';
      drawFittedText(c, perkTag, 36, 58, 360, 12, hasShoes ? '#22d3ee' : '#cbd5e1', 'left');

      drawHudBar(c, 420, 26, 200, 14, timeSurvived / ESCAPE_DURATION_SEC, '#4ade80');
      drawFittedText(
        c,
        `Escape ${Math.max(0, ESCAPE_DURATION_SEC - timeSurvived).toFixed(1)}s`,
        520,
        58,
        180,
        12,
        '#f8fafc',
        'center'
      );
      drawFittedText(c, `Dodged: ${fencesDodged}`, 690, 38, 95, 14, '#38bdf8', 'center', 'bold');
      drawFittedText(c, `Toys: ${toyCount}`, 812, 38, 90, 14, toyCount > 0 && toyCooldownMins <= 0 ? '#fde047' : '#94a3b8', 'center', 'bold');
      if (toyCooldownMins > 0) {
        drawFittedText(
          c,
          Number.isFinite(toyCooldownMins) ? `CD ${toyCooldownMins}m` : 'CD LOCK',
          812,
          58,
          90,
          11,
          '#fb7185',
          'center'
        );
      }

      // Contextual prompts & buttons (NEVER prints "Press Space" on touch!)
      const touch = isTouchMode(ctx);
      if (touch) {
        drawRoundedRect(c, JUMP_BTN.x, JUMP_BTN.y, JUMP_BTN.w, JUMP_BTN.h, 12, '#2563eb', '#93c5fd', 2);
        drawFittedText(c, 'Tap JUMP', JUMP_BTN.x + JUMP_BTN.w * 0.5, JUMP_BTN.y + 35, 102, 16, '#ffffff', 'center', 'bold');
        const toyReady = toyCount > 0 && toyCooldownMins <= 0;
        drawRoundedRect(
          c,
          TOY_BTN.x,
          TOY_BTN.y,
          TOY_BTN.w,
          TOY_BTN.h,
          12,
          toyReady ? '#d97706' : '#475569',
          toyReady ? '#fef08a' : '#94a3b8',
          2
        );
        drawFittedText(c, 'Tap TOY', TOY_BTN.x + TOY_BTN.w * 0.5, TOY_BTN.y + 35, 102, 16, '#ffffff', 'center', 'bold');
      }

      const footerPrompt = getControlPrompt(
        ctx,
        'Press Space/Up Jump  |  Shift/E Throw Dog Toy  |  Esc Cancel',
        'Tap JUMP to leap fences  |  Tap TOY to distract dog'
      );
      drawFittedText(c, footerPrompt, DOG_CANVAS_WIDTH * 0.5, GROUND_Y + 52, DOG_CANVAS_WIDTH - 280, 13, '#1e293b', 'center', 'bold');

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Chaser', value: variant === 'kylo_finn' ? 'Kylo & Finn' : 'Beignet' },
        { label: 'Time Left', value: `${Math.max(0, ESCAPE_DURATION_SEC - timeSurvived).toFixed(1)}s` },
        { label: 'Dodged', value: `${fencesDodged}` },
        { label: 'Dog Toys', value: `${toyCount}${toyCooldownMins > 0 ? ` (${Number.isFinite(toyCooldownMins) ? `${toyCooldownMins}m CD` : 'LOCK'})` : ''}` },
        { label: 'Shoes', value: hasShoes ? '3D Shoes' : 'Standard' },
        { label: 'Status', value: lastOutcome }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
