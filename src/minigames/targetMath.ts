import type { SeededRng } from '../engine/rng';
import type { MinigameResult } from '../engine/types';
import {
  advanceFixedStep,
  buildMinigameResult,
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
  drawVectorFlame,
  emitSoundSafe,
  ensureRng,
  getControlPrompt,
  isPointInRect,
  isRenderableCanvas,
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
const FEEDBACK_DURATION = 0.7;

export type TargetMathMode = 'exam' | 'blitz';

export interface MathQuestion {
  readonly a: number;
  readonly b: number;
  readonly answer: number;
  readonly choices: readonly number[];
}

const CHOICE_RECTS = [
  { x: 110, y: 270, w: 320, h: 72 },
  { x: 470, y: 270, w: 320, h: 72 },
  { x: 110, y: 360, w: 320, h: 72 },
  { x: 470, y: 360, w: 320, h: 72 }
] as const;

export function generateMathQuestion(mode: TargetMathMode, rng: SeededRng): MathQuestion {
  const a = rng.nextInt(1, 9);
  const b = mode === 'exam' ? rng.nextInt(1, 9) : rng.nextInt(10, 99);
  const answer = a * b;
  const set = new Set<number>([answer]);
  const offsets = [a, -a, b, -b, 1, -1, 10, -10, 2, -2, 3, -3];
  let guard = 0;
  while (set.size < 4 && guard < 40) {
    guard += 1;
    const delta = offsets[rng.nextInt(0, offsets.length - 1)] ?? 2;
    const candidate = answer + delta;
    if (candidate > 0 && candidate !== answer) {
      set.add(candidate);
    }
  }
  let fallback = 1;
  while (set.size < 4) {
    if (!set.has(answer + fallback)) set.add(answer + fallback);
    fallback += 1;
  }
  const choices = rng.shuffle(Array.from(set));
  return { a, b, answer, choices };
}

export function createTargetMathMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let rng: SeededRng = ensureRng(undefined, 'target_math');
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let mode: TargetMathMode = 'exam';
  let totalQuestions = 3;
  let timePerQuestion = 10;
  let passThreshold = 3;

  let questions: MathQuestion[] = [];
  let qIndex = 0;
  let correctCount = 0;
  let streak = 0;
  let bestStreak = 0;
  let score = 0;
  let timeLeft = 10;
  let typedBuffer = '';
  let selectedIdx = 0;
  let phase: 'asking' | 'feedback' | 'done' = 'asking';
  let feedbackTimer = 0;
  let lastCorrect: boolean | null = null;
  let feedbackText = '';
  let animPhase = 0;
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let vTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
  let lastPointerX: number | undefined;
  let lastPointerY: number | undefined;
  let heldLeft = false;
  let heldRight = false;
  let heldUp = false;
  let heldDown = false;

  const currentQuestion = (): MathQuestion => {
    const q = questions[qIndex];
    if (q) return q;
    return { a: 2, b: 2, answer: 4, choices: [4, 6, 8, 2] };
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    rng = ensureRng(nextCtx.rng, 'target_math');
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;

    mode = nextCtx.meta?.['mode'] === 'blitz' ? 'blitz' : 'exam';
    totalQuestions = mode === 'exam' ? 3 : 6;
    timePerQuestion = mode === 'exam' ? 10 : 20;
    passThreshold = mode === 'exam' ? 3 : 4;

    questions = [];
    for (let i = 0; i < totalQuestions; i += 1) {
      questions.push(generateMathQuestion(mode, rng));
    }
    qIndex = 0;
    correctCount = 0;
    streak = 0;
    bestStreak = 0;
    score = 0;
    timeLeft = timePerQuestion;
    typedBuffer = '';
    selectedIdx = 0;
    phase = 'asking';
    feedbackTimer = 0;
    lastCorrect = null;
    feedbackText = '';
    animPhase = 0;
    resetHeldRepeatTracker(hTracker);
    resetHeldRepeatTracker(vTracker);
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
    lastPointerX = undefined;
    lastPointerY = undefined;
    heldLeft = false;
    heldRight = false;
    heldUp = false;
    heldDown = false;
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    phase = 'done';
    const completed = correctCount >= passThreshold;
    const isExam = mode === 'exam';
    const summaryText = completed
      ? isExam
        ? `Passed Sope Creek Target Exam (${correctCount}/${totalQuestions})! Target Program unlocked!`
        : `Target Math Blitz cleared! ${correctCount}/${totalQuestions} correct, Best Streak x${bestStreak}, Score ${score}.`
      : isExam
        ? `Scored ${correctCount}/${totalQuestions} on the Target Exam. Need 3/3 — study and retry!`
        : `Blitz finished at ${correctCount}/${totalQuestions} (need ${passThreshold}). Keep sharpening!`;

    const result = buildMinigameResult({
      minigameId: 'target_math',
      completed,
      score,
      statRewards: {
        intel: completed ? (isExam ? 8 : 6) : 2,
        xp: Math.max(15, correctCount * 15),
        fun: completed ? 10 : 2,
        energy: -8
      },
      ...(completed && isExam ? { unlockedFlag: 'in_target_program', itemsAwarded: { target_badge: 1 } } : {}),
      minutesSpent: 20,
      summaryText,
      soundCues: [{ id: completed ? 'minigame_win' : 'ui_deny' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, completed ? 'minigame_win' : 'ui_deny');
    ctx.finish(result);
  };

  const submitAnswer = (value: number | null, labelOverride?: string): void => {
    if (finished || !ctx || phase !== 'asking') return;
    const q = currentQuestion();
    const isCorrect = value !== null && Number.isFinite(value) && value === q.answer;
    lastCorrect = isCorrect;
    typedBuffer = '';

    if (isCorrect) {
      correctCount += 1;
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      const timeBonus = Math.round(timeLeft * 3);
      const pts = (mode === 'exam' ? 40 : 30 * streak) + timeBonus;
      score += pts;
      feedbackText = `CORRECT! ${q.a} x ${q.b} = ${q.answer} (+${pts})`;
      emitSoundSafe(ctx, 'ui_confirm');
    } else {
      streak = 0;
      feedbackText = labelOverride ?? `Wrong! ${q.a} × ${q.b} = ${q.answer}`;
      emitSoundSafe(ctx, 'ui_deny');
    }

    phase = 'feedback';
    feedbackTimer = 0;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    animPhase += dt;
    const edges = consumeLatchedEdges(latch);

    if (phase === 'asking') {
      timeLeft = Math.max(0, timeLeft - dt);
      if (timeLeft <= 0) {
        submitAnswer(null, `Time's up! ${currentQuestion().a} × ${currentQuestion().b} = ${currentQuestion().answer}`);
        return;
      }
      const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt);
      if (hDir < 0 && selectedIdx % 2 === 1) selectedIdx -= 1;
      else if (hDir > 0 && selectedIdx % 2 === 0) selectedIdx = Math.min(3, selectedIdx + 1);
      const vDir = stepHeldRepeat(vTracker, heldUp, heldDown, dt);
      if (vDir < 0 && selectedIdx >= 2) selectedIdx -= 2;
      else if (vDir > 0 && selectedIdx < 2) selectedIdx += 2;

      if (edges.pointerJustDown) {
        const mapped = screenToLogical(lastPointerX, lastPointerY, lastLayout);
        if (mapped) {
          for (let i = 0; i < CHOICE_RECTS.length; i += 1) {
            const r = CHOICE_RECTS[i]!;
            if (isPointInRect(mapped.x, mapped.y, r.x, r.y, r.w, r.h)) {
              selectedIdx = i;
              const choice = currentQuestion().choices[i];
              if (choice !== undefined) {
                submitAnswer(choice);
                return;
              }
            }
          }
        }
      }

      if (edges.actionJustPressed) {
        if (typedBuffer.length > 0) {
          const parsed = Number.parseInt(typedBuffer, 10);
          submitAnswer(Number.isSafeInteger(parsed) ? parsed : null);
        } else {
          const choice = currentQuestion().choices[selectedIdx];
          if (choice !== undefined) {
            submitAnswer(choice);
          }
        }
      }
    } else if (phase === 'feedback') {
      feedbackTimer += dt;
      if (feedbackTimer >= FEEDBACK_DURATION) {
        if (qIndex + 1 >= totalQuestions) {
          finishOnce();
        } else {
          qIndex += 1;
          timeLeft = timePerQuestion;
          selectedIdx = 0;
          lastCorrect = null;
          feedbackText = '';
          phase = 'asking';
        }
      }
    }
  };

  return {
    id: 'target_math',
    title: 'Sope Creek Target Math',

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
      latchHeldRepeat(vTracker, heldUp, heldDown);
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
      if (phase !== 'asking') return;

      if (type === 'select_choice') {
        if (
          typeof payload !== 'number' ||
          !Number.isFinite(payload) ||
          !Number.isInteger(payload) ||
          payload < 0 ||
          payload >= 4
        ) {
          emitSoundSafe(ctx, 'ui_deny');
          return;
        }
        selectedIdx = payload;
        const choice = currentQuestion().choices[payload];
        if (choice !== undefined) {
          submitAnswer(choice);
        }
        return;
      }
      if (type === 'digit') {
        if (typeof payload === 'number') {
          if (!Number.isFinite(payload) || !Number.isInteger(payload) || payload < 0 || payload > 9) {
            emitSoundSafe(ctx, 'ui_deny');
            return;
          }
          if (typedBuffer.length < 6) {
            typedBuffer += String(payload);
          }
          return;
        }
        if (typeof payload === 'string' && /^[0-9]$/.test(payload)) {
          if (typedBuffer.length < 6) {
            typedBuffer += payload;
          }
          return;
        }
        emitSoundSafe(ctx, 'ui_deny');
        return;
      }
      if (type === 'backspace') {
        typedBuffer = typedBuffer.slice(0, -1);
        return;
      }
      if (type === 'confirm') {
        if (typedBuffer.length > 0 && /^\d+$/.test(typedBuffer)) {
          const parsed = Number(typedBuffer);
          submitAnswer(Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null);
        } else {
          const choice = currentQuestion().choices[selectedIdx];
          if (choice !== undefined) submitAnswer(choice);
        }
        return;
      }
      if (type === 'answer' || type === 'submit') {
        if (typeof payload === 'number') {
          if (!Number.isFinite(payload) || !Number.isSafeInteger(payload) || payload < 0) {
            emitSoundSafe(ctx, 'ui_deny');
            return;
          }
          submitAnswer(payload);
          return;
        }
        if (typeof payload === 'string') {
          const trimmed = payload.trim();
          if (/^\d+$/.test(trimmed)) {
            const parsed = Number(trimmed);
            if (Number.isSafeInteger(parsed) && parsed >= 0) {
              submitAnswer(parsed);
              return;
            }
          }
          emitSoundSafe(ctx, 'ui_deny');
          return;
        }
        if (payload === undefined && typedBuffer.length > 0 && /^\d+$/.test(typedBuffer)) {
          const parsed = Number(typedBuffer);
          if (Number.isSafeInteger(parsed) && parsed >= 0) {
            submitAnswer(parsed);
            return;
          }
        }
        emitSoundSafe(ctx, 'ui_deny');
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
        for (let i = 0; i < CHOICE_RECTS.length; i += 1) {
          const r = CHOICE_RECTS[i]!;
          if (isPointInRect(mapped.x, mapped.y, r.x, r.y, r.w, r.h)) {
            selectedIdx = i;
            const choice = currentQuestion().choices[i];
            if (choice !== undefined) submitAnswer(choice);
            return;
          }
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const q = currentQuestion();

      c.save();
      c.fillStyle = '#1e293b';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Classroom chalkboard wall
      drawRoundedRect(c, 36, 22, LOGICAL_W - 72, 226, 14, '#14532d', '#b45309', 10);
      // Subtle chalk tray
      drawRoundedRect(c, 60, 238, LOGICAL_W - 120, 14, 4, '#d97706', '#78350f', 2);

      const header = mode === 'exam' ? 'SOPE CREEK TARGET EXAM (3/3 TO PASS)' : 'TARGET MATH BLITZ (4/6 TO PASS)';
      drawFittedText(c, header, LOGICAL_W * 0.5, 62, 740, 18, '#bbf7d0', 'center', 'bold');
      drawFittedText(c, `Q ${qIndex + 1}/${totalQuestions}`, 84, 62, 110, 16, '#fde047', 'left', 'bold');

      // Streak flame
      if (streak >= 1) {
        drawVectorFlame(c, 742, 54, 16, animPhase);
        drawFittedText(c, `x${streak}`, 765, 61, 60, 16, '#fde047', 'left', 'bold');
      }

      // Main equation
      drawFittedText(c, `${q.a} x ${q.b} = ${typedBuffer.length > 0 ? typedBuffer : '?'}`, LOGICAL_W * 0.5, 148, 660, 56, '#f8fafc', 'center', 'bold');

      // Feedback icon or timer bar
      if (phase === 'feedback') {
        if (lastCorrect) {
          drawVectorCheck(c, 112, 198, 28, '#4ade80', 5);
          drawFittedText(c, feedbackText, 468, 206, 540, 22, '#86efac', 'center', 'bold');
        } else {
          drawVectorCross(c, 112, 198, 26, '#f87171', 5);
          drawFittedText(c, feedbackText, 468, 206, 540, 22, '#fca5a5', 'center', 'bold');
        }
      } else {
        const ratio = timeLeft / timePerQuestion;
        const barColor = ratio > 0.45 ? '#4ade80' : ratio > 0.2 ? '#facc15' : '#ef4444';
        drawHudBar(c, 180, 192, 540, 18, ratio, barColor, '#052e16', '#bbf7d0');
        drawFittedText(c, `${timeLeft.toFixed(1)}s`, 738, 206, 70, 15, '#f8fafc', 'left', 'bold');
      }

      // 4 selectable multiple-choice tiles
      for (let i = 0; i < CHOICE_RECTS.length; i += 1) {
        const r = CHOICE_RECTS[i]!;
        const val = q.choices[i] ?? 0;
        const isSel = i === selectedIdx;
        let fill = isSel ? '#2563eb' : '#0f172a';
        let border = isSel ? '#fde047' : '#475569';
        if (phase === 'feedback' && val === q.answer) {
          fill = '#15803d';
          border = '#86efac';
        }
        drawRoundedRect(c, r.x, r.y, r.w, r.h, 12, fill, border, 3);
        drawFittedText(c, `${i + 1})`, r.x + 28, r.y + 44, 40, 20, '#93c5fd', 'left', 'bold');
        drawFittedText(c, `${val}`, r.x + r.w * 0.5 + 10, r.y + 46, r.w - 80, 30, '#f8fafc', 'center', 'bold');
      }

      // Footer prompt panel
      drawPanelCard(c, 60, 456, LOGICAL_W - 120, 62, 'rgba(15, 23, 42, 0.9)', '#38bdf8');
      drawFittedText(c, `Score: ${score}  |  Correct: ${correctCount}/${totalQuestions}`, LOGICAL_W * 0.5, 482, 720, 16, '#fde047', 'center', 'bold');
      drawFittedText(
        c,
        getControlPrompt(
          ctx,
          'Keys 1-4 or Type Digits + Enter  |  Arrows + Space  |  Esc Cancel',
          'Tap an Answer Tile  |  Back Cancel'
        ),
        LOGICAL_W * 0.5,
        504,
        740,
        13,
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
      const q = currentQuestion();
      const summary = [
        { label: 'Mode', value: mode === 'exam' ? 'Target Exam' : 'Target Blitz' },
        { label: 'Question', value: `${Math.min(qIndex + 1, totalQuestions)}/${totalQuestions}` },
        { label: 'Problem', value: `${q.a} × ${q.b}` },
        { label: 'Correct', value: `${correctCount}/${passThreshold} needed` },
        { label: 'Time', value: `${timeLeft.toFixed(1)}s` },
        { label: 'Score', value: `${score}` }
      ];
      if (phase === 'feedback' && feedbackText) {
        summary.push({ label: 'Status', value: feedbackText });
      }
      return summary;
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
