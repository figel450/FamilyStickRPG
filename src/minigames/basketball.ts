import type { CharacterId, GameState, MinigameResult } from '../engine/types';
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
  drawStickHero,
  drawVectorStar,
  emitSoundSafe,
  FIXED_DT,
  getControlPrompt,
  isTouchMode,
  isRenderableCanvas,
  latchInputEdges,
  type FixedStepClock,
  type InputLatch
} from './shared';
import type { MinigameContext, MinigameController, MinigameInputState } from './types';

const LOGICAL_W = 900;
const LOGICAL_H = 520;
const TOTAL_ROUNDS = 5;
const FLIGHT_DURATION = 0.72;
const FEEDBACK_DURATION = 0.85;
const ROUND_INPUT_COOLDOWN = 0.25;

const BASE_METER_SPEED = 1.35;
const AIRLESS_METER_SPEED = 0.62;
const BENTO_SPEED_MULT = 0.8;
const MIN_METER_SPEED = 0.48;

const SWISH_HALF_WINDOW = 0.08;
const GOOD_HALF_WINDOW = 0.19;

type ShotPhase = 'aim' | 'flight' | 'feedback' | 'done';
type ShotOutcome = 'swish' | 'good' | 'miss';

export function hasAirlessBasketball(state: Pick<GameState, 'inventory' | 'flags'>): boolean {
  const count = state?.inventory?.items?.['airless_basketball_item'] ?? 0;
  return (Number.isFinite(count) && count > 0) || Boolean(state?.flags?.['printed_airless_basketball']);
}

export function getBasketballMeterSpeed(state: Pick<GameState, 'inventory' | 'flags' | 'buffs'>): number {
  let speed = hasAirlessBasketball(state) ? AIRLESS_METER_SPEED : BASE_METER_SPEED;
  if (state?.buffs?.hasBentoBonus) {
    speed *= BENTO_SPEED_MULT;
  }
  return Math.max(MIN_METER_SPEED, Number(speed.toFixed(4)));
}

export function createBasketballMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let round = 1;
  let score = 0;
  let madeCount = 0;
  let swishCount = 0;
  let streak = 0;
  let bestStreak = 0;

  let meterPos = 0;
  let meterDir: 1 | -1 = 1;
  let meterSpeed = BASE_METER_SPEED;
  let gearLabel = 'Standard';
  let hasAirless = false;
  let hasBento = false;
  let character: CharacterId = 'asher';

  let shotPhase: ShotPhase = 'aim';
  let phaseTimer = 0;
  let actionCooldown = 0;
  let lastOutcome: ShotOutcome | null = null;
  let lastShotMeter = 0.5;
  let flightProgress = 0;
  let netRipple = 0;
  let animPhase = 0;
  let lastBanner = '';

  const resetRound = (addCooldown: boolean): void => {
    meterPos = 0;
    meterDir = 1;
    shotPhase = 'aim';
    phaseTimer = 0;
    flightProgress = 0;
    actionCooldown = addCooldown ? ROUND_INPUT_COOLDOWN : 0;
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    character = nextCtx.character;
    hasAirless = hasAirlessBasketball(nextCtx.state);
    hasBento = Boolean(nextCtx.state?.buffs?.hasBentoBonus);
    meterSpeed = getBasketballMeterSpeed(nextCtx.state);

    const tags: string[] = [];
    if (hasAirless) tags.push('Airless Ball');
    if (hasBento) tags.push('Bento 0.8x speed');
    gearLabel = tags.length > 0 ? tags.join(' + ') : 'Standard';

    round = 1;
    score = 0;
    madeCount = 0;
    swishCount = 0;
    streak = 0;
    bestStreak = 0;
    netRipple = 0;
    animPhase = 0;
    lastOutcome = null;
    lastShotMeter = 0.5;
    lastBanner = 'Line up the shot inside the gold ring!';
    resetRound(false);
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    shotPhase = 'done';
    const completed = madeCount >= 2;
    const summaryText = completed
      ? `Shootout complete! ${madeCount}/${TOTAL_ROUNDS} made (${swishCount} swish${swishCount === 1 ? '' : 'es'}), Score ${score} [${gearLabel}].`
      : `Good warm-up! ${madeCount}/${TOTAL_ROUNDS} made, Score ${score}. Try again to beat the rim!`;
    const result = buildMinigameResult({
      minigameId: 'basketball',
      completed,
      score,
      statRewards: {
        strength: Math.max(2, madeCount * 2),
        fun: Math.max(4, madeCount * 4 + swishCount * 2),
        xp: Math.max(10, Math.round(score * 0.25)),
        energy: -8
      },
      minutesSpent: 25,
      summaryText,
      soundCues: [{ id: completed ? 'minigame_win' : 'ui_cancel' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'minigame_win' : 'ui_cancel');
    ctx.finish(result);
  };

  const triggerShoot = (): void => {
    if (finished || !ctx || shotPhase !== 'aim' || actionCooldown > 0) return;
    lastShotMeter = meterPos;
    const dist = Math.abs(meterPos - 0.5);
    if (dist <= SWISH_HALF_WINDOW) {
      lastOutcome = 'swish';
    } else if (dist <= GOOD_HALF_WINDOW) {
      lastOutcome = 'good';
    } else {
      lastOutcome = 'miss';
    }
    shotPhase = 'flight';
    phaseTimer = 0;
    flightProgress = 0;
    emitSoundSafe(ctx, 'jump');
  };

  const resolveShot = (): void => {
    if (!lastOutcome) return;
    if (lastOutcome === 'swish') {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      madeCount += 1;
      swishCount += 1;
      const pts = 30 + (streak - 1) * 10;
      score += pts;
      netRipple = 1.0;
      lastBanner = `SWISH! +${pts}${streak > 1 ? ` (x${streak} Streak)` : ''}`;
      emitSoundSafe(ctx, 'coin_pickup');
    } else if (lastOutcome === 'good') {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      madeCount += 1;
      const pts = 18 + (streak - 1) * 5;
      score += pts;
      netRipple = 0.65;
      lastBanner = `BUCKET! +${pts}${streak > 1 ? ` (${streak} in a row)` : ''}`;
      emitSoundSafe(ctx, 'ui_confirm');
    } else {
      streak = 0;
      netRipple = 0.2;
      lastBanner = 'CLANK! Rim out — keep your rhythm!';
      emitSoundSafe(ctx, 'ui_deny');
    }
    shotPhase = 'feedback';
    phaseTimer = 0;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    animPhase += dt;
    netRipple = Math.max(0, netRipple - dt * 1.9);

    const edges = consumeLatchedEdges(latch);

    if (shotPhase === 'aim') {
      if (actionCooldown > 0) {
        actionCooldown = Math.max(0, actionCooldown - dt);
        meterPos = 0;
        meterDir = 1;
      } else {
        meterPos += meterDir * meterSpeed * dt;
        if (meterPos >= 1) {
          meterPos = 1;
          meterDir = -1;
        } else if (meterPos <= 0) {
          meterPos = 0;
          meterDir = 1;
        }
        if (edges.actionJustPressed || edges.pointerJustDown) {
          triggerShoot();
        }
      }
    } else if (shotPhase === 'flight') {
      phaseTimer += dt;
      flightProgress = clamp(phaseTimer / FLIGHT_DURATION, 0, 1);
      if (phaseTimer >= FLIGHT_DURATION) {
        resolveShot();
      }
    } else if (shotPhase === 'feedback') {
      phaseTimer += dt;
      if (phaseTimer >= FEEDBACK_DURATION) {
        if (round >= TOTAL_ROUNDS) {
          finishOnce();
        } else {
          round += 1;
          lastBanner = `Round ${round}/${TOTAL_ROUNDS} — line it up!`;
          resetRound(true);
        }
      }
    }
  };

  return {
    id: 'basketball',
    title: 'Backyard Hoop Shootout',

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
      latchInputEdges(latch, input);
      advanceFixedStep(clock, dt, stepFixed);
    },

    handleAction(type: string, _payload?: unknown): void {
      if (!ctx || finished) return;
      if (type === 'cancel') {
        finished = true;
        ctx.cancel();
        return;
      }
      if (type === 'shoot' || type === 'action' || type === 'tap' || type === 'pointer_tap') {
        if (shotPhase === 'aim' && actionCooldown <= 0) {
          triggerShoot();
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);

      c.save();
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Sky backdrop
      const sky = c.createLinearGradient(0, 0, 0, 340);
      sky.addColorStop(0, '#38bdf8');
      sky.addColorStop(0.65, '#bae6fd');
      sky.addColorStop(1, '#fef3c7');
      c.fillStyle = sky;
      c.fillRect(0, 0, LOGICAL_W, 340);

      // Distant Marietta pines
      for (let i = 0; i < 8; i += 1) {
        const tx = 65 + i * 112;
        const th = 70 + (i % 3) * 18;
        c.fillStyle = i % 2 === 0 ? '#166534' : '#15803d';
        c.beginPath();
        c.moveTo(tx, 260 - th);
        c.lineTo(tx - 38, 285);
        c.lineTo(tx + 38, 285);
        c.closePath();
        c.fill();
      }

      // Driveway concrete court
      c.fillStyle = '#cbd5e1';
      c.fillRect(0, 285, LOGICAL_W, LOGICAL_H - 285);
      // Key paint
      drawRoundedRect(c, 535, 300, 280, 120, 8, '#f97316', '#ffffff', 4);
      // Three-point arc (clipped to concrete court so it never bleeds into letterbox below)
      c.save();
      c.beginPath();
      c.rect(0, 285, LOGICAL_W, LOGICAL_H - 285);
      c.clip();
      c.beginPath();
      c.arc(710, 360, 240, Math.PI * 0.65, Math.PI * 1.15);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 4;
      c.stroke();
      c.restore();

      // Hoop pole & backboard
      const hoopX = 720;
      const hoopY = 188;
      c.fillStyle = '#334155';
      c.fillRect(790, 120, 18, 230);
      drawRoundedRect(c, 772, 118, 54, 14, 4, '#475569');
      // Backboard
      drawRoundedRect(c, 756, 108, 16, 105, 3, '#f8fafc', '#0f172a', 3);
      drawRoundedRect(c, 754, 152, 8, 36, 1, '#ef4444');
      // Rim
      c.strokeStyle = '#ea580c';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(hoopX - 24, hoopY);
      c.lineTo(hoopX + 36, hoopY);
      c.stroke();

      // Animated net
      const sway = Math.sin(animPhase * 28) * 14 * netRipple;
      c.strokeStyle = '#f8fafc';
      c.lineWidth = 2.4;
      for (let i = 0; i <= 4; i += 1) {
        const topX = hoopX - 20 + i * 13;
        const botX = hoopX - 11 + i * 8.5 + sway;
        c.beginPath();
        c.moveTo(topX, hoopY + 2);
        c.lineTo(botX, hoopY + 46);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(hoopX - 17 + sway * 0.4, hoopY + 22);
      c.lineTo(hoopX + 27 + sway * 0.4, hoopY + 22);
      c.moveTo(hoopX - 13 + sway * 0.85, hoopY + 38);
      c.lineTo(hoopX + 23 + sway * 0.85, hoopY + 38);
      c.stroke();

      // Shooter figure (Asher blue backpack & -3.5 deg tilt vs Elliot red backward cap)
      const shooterX = 210;
      const shooterY = 362;
      const pose =
        shotPhase === 'flight'
          ? 'shoot'
          : shotPhase === 'feedback' && (lastOutcome === 'swish' || lastOutcome === 'good')
            ? 'celebrate'
            : 'idle';
      drawStickHero(c, shooterX, shooterY, 1.38, character, { pose, phase: animPhase, facing: 1 });

      // Ball trajectory
      let ballX = shooterX + 26;
      let ballY = shooterY - 62;
      if (shotPhase === 'flight') {
        const t = flightProgress;
        const missOffset = lastOutcome === 'miss' ? (lastShotMeter > 0.5 ? 48 : -48) : 0;
        const endX = hoopX + 6 + missOffset;
        const endY = lastOutcome === 'miss' ? hoopY - 12 : hoopY + 26;
        ballX = shooterX + 28 + (endX - (shooterX + 28)) * t;
        const baseY = shooterY - 78 + (endY - (shooterY - 78)) * t;
        const arc = Math.sin(t * Math.PI) * 195;
        ballY = baseY - arc;
      } else if (shotPhase === 'feedback') {
        const t = clamp(phaseTimer / FEEDBACK_DURATION, 0, 1);
        ballX = hoopX + (lastOutcome === 'miss' ? (lastShotMeter > 0.5 ? 60 : -55) : 6);
        ballY = hoopY + 26 + t * 145;
      }

      // Draw basketball (lattice texture if Airless!)
      c.beginPath();
      c.arc(ballX, ballY, 16, 0, Math.PI * 2);
      c.fillStyle = hasAirless ? '#fb923c' : '#ea580c';
      c.fill();
      c.strokeStyle = '#431407';
      c.lineWidth = 2;
      c.stroke();
      if (hasAirless) {
        c.strokeStyle = '#fef3c7';
        c.lineWidth = 1.4;
        for (let r = -8; r <= 8; r += 8) {
          c.beginPath();
          c.arc(ballX + r, ballY, 4, 0, Math.PI * 2);
          c.stroke();
        }
      } else {
        c.strokeStyle = '#431407';
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(ballX - 15, ballY);
        c.lineTo(ballX + 15, ballY);
        c.moveTo(ballX, ballY - 15);
        c.lineTo(ballX, ballY + 15);
        c.stroke();
      }

      // Top HUD card
      drawPanelCard(c, 24, 18, LOGICAL_W - 48, 64, 'rgba(15, 23, 42, 0.88)', '#38bdf8');
      drawFittedText(c, 'BACKYARD HOOP SHOOTOUT', 42, 46, 400, 18, '#f8fafc', 'left', 'bold');
      drawFittedText(c, `Gear: ${gearLabel}`, 42, 68, 390, 13, '#bae6fd', 'left');
      drawFittedText(c, `ROUND ${round}/${TOTAL_ROUNDS}`, 535, 52, 135, 16, '#fde047', 'center', 'bold');
      drawFittedText(c, `SCORE ${score}`, 700, 52, 120, 18, '#4ade80', 'center', 'bold');
      if (streak >= 2) {
        drawVectorStar(c, 818, 46, 13, 6, 5, '#fbbf24', '#92400e');
        drawFittedText(c, `x${streak}`, 842, 52, 44, 15, '#fde047', 'left', 'bold');
      }

      // Responsive Shot Meter bar (positioned clear of bottom HTML Shoot! bar)
      const meterW = Math.min(540, LOGICAL_W - 140);
      const meterX = (LOGICAL_W - meterW) * 0.5;
      const meterY = 398;
      drawPanelCard(c, meterX - 24, meterY - 24, meterW + 48, 86, 'rgba(15, 23, 42, 0.92)', '#64748b');
      drawFittedText(c, lastBanner, LOGICAL_W * 0.5, meterY - 5, meterW + 16, 14, '#fde047', 'center', 'bold');

      drawRoundedRect(c, meterX, meterY + 8, meterW, 24, 12, '#1e293b', '#94a3b8', 2);
      // Good zone
      drawRoundedRect(
        c,
        meterX + (0.5 - GOOD_HALF_WINDOW) * meterW,
        meterY + 10,
        GOOD_HALF_WINDOW * 2 * meterW,
        20,
        6,
        '#22c55e'
      );
      // Swish zone
      drawRoundedRect(
        c,
        meterX + (0.5 - SWISH_HALF_WINDOW) * meterW,
        meterY + 10,
        SWISH_HALF_WINDOW * 2 * meterW,
        20,
        6,
        '#facc15'
      );

      // Cursor indicator
      const cursorX = meterX + meterPos * meterW;
      drawRoundedRect(c, cursorX - 5, meterY + 2, 10, 36, 4, '#ffffff', '#0f172a', 2);

      // Progress bar of rounds completed
      drawHudBar(c, meterX, meterY + 44, meterW * 0.42, 9, (round - 1 + (shotPhase === 'feedback' ? 1 : 0)) / TOTAL_ROUNDS, '#38bdf8');
      const prompt = getControlPrompt(
        ctx,
        'Press Space or Click to Shoot  |  Esc Cancel',
        'Tap Anywhere to Shoot  |  Back Cancel'
      );
      drawFittedText(c, prompt, meterX + meterW, meterY + 52, meterW * 0.55, 11.5, '#cbd5e1', 'right');

      // Subtle touch badge
      if (isTouchMode(ctx) && shotPhase === 'aim' && actionCooldown <= 0) {
        drawRoundedRect(c, 34, 386, 118, 52, 12, '#2563eb', '#93c5fd', 2);
        drawFittedText(c, 'TAP SHOOT', 93, 418, 100, 14, '#ffffff', 'center', 'bold');
      }

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Round', value: `${round}/${TOTAL_ROUNDS}` },
        { label: 'Score', value: `${score}` },
        { label: 'Made', value: `${madeCount} (${swishCount} swish)` },
        { label: 'Streak', value: `${bestStreak}` },
        { label: 'Setup', value: gearLabel }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}

export const BASKETBALL_FIXED_DT = FIXED_DT;
