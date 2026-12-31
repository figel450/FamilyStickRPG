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
  drawVectorGavel,
  emitSoundSafe,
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

export interface SupremeCourtCase {
  readonly id: string;
  readonly exhibitName: string;
  readonly fallacyName: string;
  readonly claim: string;
  readonly options: readonly [string, string, string];
  readonly winningIndex: 0 | 1 | 2;
  readonly smugDrop: number;
  readonly popText: string;
}

export const SUPREME_COURT_CASES: readonly SupremeCourtCase[] = [
  {
    id: 'exhibit_because_i_said_so',
    exhibitName: 'Powdered Wig Decree',
    fallacyName: 'Appeal to Authority',
    claim: '"Because I Said So! I own the bigger chair!"',
    options: [
      'Larger chairs do not grant extra truth points!',
      'Maybe the chair is very comfy though...',
      'I guess I will sit on the floor.'
    ],
    winningIndex: 0,
    smugDrop: 25,
    popText: 'PBFFFFFFT! Smug-o-Meter drops 25%!'
  },
  {
    id: 'exhibit_too_young',
    exhibitName: 'Propeller Hat Objection',
    fallacyName: 'Ad Hominem',
    claim: '"You\'re Too Young! Look at that tiny propeller hat!"',
    options: [
      'Fine, I will take my hat off.',
      'Propeller hats improve aerodynamic facts!',
      'My hat is actually pretty silly.'
    ],
    winningIndex: 1,
    smugDrop: 25,
    popText: 'SQUEEEEAK! Bench shrinks two inches (-25%)!'
  },
  {
    id: 'exhibit_red_herring',
    exhibitName: 'Remember That One Time Scroll',
    fallacyName: 'Red Herring',
    claim: '"Wait — Remember That One Time you spilled syrup?"',
    options: [
      'Last summer syrup has zero jurisdiction here!',
      'Was it maple syrup or blueberry?',
      'Okay yeah I did spill it...'
    ],
    winningIndex: 0,
    smugDrop: 25,
    popText: 'WHOOOOOSH! Red Herring recycled (-25%)!'
  },
  {
    id: 'exhibit_ancient_one',
    exhibitName: 'Ancient One Three-Foot Beard',
    fallacyName: 'Age Fallacy',
    claim: '"Behold the Ancient One beard! Age equals infallibility!"',
    options: [
      'Respect the beard unconditionally.',
      'Three-foot beards are cool magic capes.',
      'A beard is cozy insulation, not a citation!'
    ],
    winningIndex: 2,
    smugDrop: 25,
    popText: 'POOF! Fake cotton beard floats away (-25%)!'
  },
  {
    id: 'exhibit_logic_saurus',
    exhibitName: 'Logic-Saurus Pinstripe Brief',
    fallacyName: 'Fossil Logic',
    claim: '"ROAR! I am Logic-Saurus — ancient fossil logic wins!"',
    options: [
      'Run away from the pinstripe dinosaur!',
      'Tiny T-Rex arms cannot reach real evidence!',
      'Wait, dinosaurs were smart!'
    ],
    winningIndex: 1,
    smugDrop: 30,
    popText: 'HONK-DEFLATE! Logic-Saurus giggles (-30%)!'
  }
] as const;

const OPTION_RECTS = [
  { x: 46, y: 316, w: 808, h: 52 },
  { x: 46, y: 378, w: 808, h: 52 },
  { x: 46, y: 440, w: 808, h: 52 }
] as const;

export function createSupremeCourtMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let caseIdx = 0;
  let selectedOption = 0;
  let smugMeter = 100;
  let gavelsLeft = 3;
  let score = 0;
  let feedbackTimer = 0;
  let animPhase = 0;
  let gavelSwing = 0;
  let banner = 'Deflate the Smug-o-Meter by spotting logical fallacies!';
  let outcomePending: 'next' | 'win' | 'lose' | null = null;
  let vTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldUp = false;
  let heldDown = false;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const currentCase = (): SupremeCourtCase => {
    return SUPREME_COURT_CASES[caseIdx] ?? SUPREME_COURT_CASES[0]!;
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    caseIdx = 0;
    selectedOption = 0;
    smugMeter = 100;
    gavelsLeft = 3;
    score = 0;
    feedbackTimer = 0;
    animPhase = 0;
    gavelSwing = 0;
    outcomePending = null;
    banner = 'Spot the fallacy to pop the Smug-o-Meter balloon!';
    resetHeldRepeatTracker(vTracker);
    heldUp = false;
    heldDown = false;
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
  };

  const finishOnce = (won: boolean): void => {
    if (finished || !ctx) return;
    finished = true;
    const finalScore = Math.max(0, score + (won ? gavelsLeft * 40 : 0));
    const summaryText = won
      ? `COURT ADJOURNED! Deflated Ancient Authority (Smug 0%, ${gavelsLeft}/3 gavels left)!`
      : 'Overruled for now! Brush up on fallacies and file an appeal!';
    const result = buildMinigameResult({
      minigameId: 'supreme_court',
      completed: won,
      score: finalScore,
      statRewards: {
        intel: won ? 10 : 3,
        fun: won ? 16 : 6,
        xp: won ? 85 : 25,
        energy: -10
      },
      ...(won ? { itemsAwarded: { court_gavel: 1 } } : {}),
      minutesSpent: 25,
      summaryText,
      soundCues: [{ id: won ? 'minigame_win' : 'fart_brass' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, won ? 'minigame_win' : 'fart_brass');
    ctx.finish(result);
  };

  const submitRebuttal = (choiceIndex: number): void => {
    if (finished || !ctx || feedbackTimer > 0) return;
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 2) {
      banner = 'Pick rebuttal 1, 2, or 3!';
      emitSoundSafe(ctx, 'ui_deny');
      return;
    }
    const c = currentCase();
    selectedOption = choiceIndex;
    gavelSwing = 1.0;

    if (choiceIndex === c.winningIndex) {
      smugMeter = clamp(smugMeter - c.smugDrop, 0, 100);
      score += 55;
      banner = c.popText;
      emitSoundSafe(ctx, 'coin_pickup');
      if (smugMeter <= 0 || caseIdx + 1 >= SUPREME_COURT_CASES.length) {
        outcomePending = smugMeter <= 0 ? 'win' : 'lose';
      } else {
        outcomePending = 'next';
      }
    } else {
      gavelsLeft = clamp(gavelsLeft - 1, 0, 3);
      banner = `Weak rebuttal! Lost a credibility gavel (${gavelsLeft}/3 left).`;
      emitSoundSafe(ctx, 'ui_deny');
      if (gavelsLeft <= 0) {
        outcomePending = 'lose';
      } else {
        outcomePending = 'next';
      }
    }
    feedbackTimer = 0.75;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    animPhase += dt;
    gavelSwing = Math.max(0, gavelSwing - dt * 3.0);
    const edges = consumeLatchedEdges(latch);

    if (feedbackTimer > 0) {
      feedbackTimer = Math.max(0, feedbackTimer - dt);
      if (feedbackTimer === 0 && outcomePending) {
        const pending = outcomePending;
        outcomePending = null;
        if (pending === 'win') {
          finishOnce(true);
        } else if (pending === 'lose') {
          finishOnce(false);
        } else {
          caseIdx = Math.min(SUPREME_COURT_CASES.length - 1, caseIdx + 1);
          selectedOption = 0;
          banner = `Exhibit ${caseIdx + 1}/5: ${currentCase().exhibitName}`;
        }
      }
      return;
    }

    const vDir = stepHeldRepeat(vTracker, heldUp, heldDown, dt);
    if (vDir < 0) selectedOption = Math.max(0, selectedOption - 1);
    else if (vDir > 0) selectedOption = Math.min(2, selectedOption + 1);

    if (edges.actionJustPressed) {
      submitRebuttal(selectedOption);
    }
  };

  return {
    id: 'supreme_court',
    title: 'Sibling Supreme Court',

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
      heldUp = input.up;
      heldDown = input.down;
      latchHeldRepeat(vTracker, heldUp, heldDown);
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
      if (type === 'select_rebuttal' || type === 'choose') {
        if (finished || !ctx || feedbackTimer > 0) return;
        if (typeof payload === 'number' && Number.isFinite(payload) && Number.isInteger(payload)) {
          submitRebuttal(payload);
        } else {
          banner = 'Invalid choice — pick 0, 1, or 2.';
          emitSoundSafe(ctx, 'ui_deny');
        }
        return;
      }
      if (type === 'action' || type === 'confirm') {
        submitRebuttal(selectedOption);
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
        for (let i = 0; i < OPTION_RECTS.length; i += 1) {
          const r = OPTION_RECTS[i]!;
          if (isPointInRect(mapped.x, mapped.y, r.x, r.y, r.w, r.h)) {
            submitRebuttal(i);
            return;
          }
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const cur = currentCase();

      c.save();
      c.fillStyle = '#29150c';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Courtroom mahogany paneling
      c.fillStyle = '#451a03';
      c.fillRect(0, 0, LOGICAL_W, 290);
      drawRoundedRect(c, 32, 16, LOGICAL_W - 64, 54, 10, 'rgba(15, 23, 42, 0.9)', '#fbbf24', 2);
      drawFittedText(c, 'SUPREME COURT: TINY REBEL VS ANCIENT AUTHORITY', 50, 48, 560, 18, '#fef08a', 'left', 'bold');
      // Credibility gavels
      for (let i = 0; i < 3; i += 1) {
        c.globalAlpha = i < gavelsLeft ? 1 : 0.25;
        drawVectorGavel(c, 706 + i * 48, 42, 0.55, -0.35 + (i === 0 ? gavelSwing * 0.6 : 0));
      }
      c.globalAlpha = 1;

      // Judge bench on left (clear of claim bubble at x >= 266!)
      drawRoundedRect(c, 46, 164, 198, 94, 8, '#78350f', '#d97706', 4);
      drawFittedText(c, 'HON. LOGIC-SAURUS', 145, 214, 178, 14, '#fde68a', 'center', 'bold');
      // Stick figure judge with powdered wig (head+wig bbox: x 111..179, y 94..150)
      c.beginPath();
      c.arc(145, 128, 22, 0, Math.PI * 2);
      c.fillStyle = '#fef3c7';
      c.fill();
      c.strokeStyle = '#0f172a';
      c.lineWidth = 3;
      c.stroke();
      // Fluffy wig curls
      for (const wx of [121, 130, 145, 160, 169]) {
        c.beginPath();
        c.arc(wx, wx === 145 ? 104 : 113, 10, 0, Math.PI * 2);
        c.fillStyle = '#f8fafc';
        c.fill();
      }
      c.fillStyle = '#0f172a';
      c.beginPath();
      c.arc(138, 126, 2.5, 0, Math.PI * 2);
      c.arc(152, 126, 2.5, 0, Math.PI * 2);
      c.fill();

      // Animated deflating Smug-o-Meter balloon on right
      const balloonR = 26 + (smugMeter / 100) * 46 + Math.sin(animPhase * 4) * 2;
      const balloonX = 740;
      const balloonY = 160;
      c.beginPath();
      c.moveTo(balloonX, balloonY + balloonR);
      c.lineTo(balloonX, 248);
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.arc(balloonX, balloonY, balloonR, 0, Math.PI * 2);
      c.fillStyle = smugMeter > 50 ? '#ef4444' : smugMeter > 20 ? '#f97316' : '#facc15';
      c.fill();
      c.strokeStyle = '#fef08a';
      c.lineWidth = 3;
      c.stroke();
      drawFittedText(c, `${smugMeter}%`, balloonX, balloonY + 6, balloonR * 1.6, 20, '#ffffff', 'center', 'bold');
      drawHudBar(c, 650, 248, 180, 14, smugMeter / 100, '#ef4444', '#1e293b', '#fef08a');
      drawFittedText(c, 'SMUG-O-METER', balloonX, 282, 160, 12, '#fde68a', 'center', 'bold');

      // Active exhibit card (below bench, clear of Smug bar)
      drawPanelCard(c, 46, 268, 548, 38, 'rgba(15, 23, 42, 0.92)', '#f59e0b');
      drawFittedText(c, `Case ${caseIdx + 1}/5: ${cur.exhibitName} (${cur.fallacyName})`, 62, 292, 516, 14, '#fde047', 'left', 'bold');

      // Claim bubble (x: 266..594, y: 84..164 — 87px clear of judge face/wig!)
      drawPanelCard(c, 266, 84, 328, 80, '#fffbeb', '#b45309');
      // Comic speech tail pointing toward judge without touching wig
      c.fillStyle = '#fffbeb';
      c.beginPath();
      c.moveTo(268, 118);
      c.lineTo(234, 128);
      c.lineTo(268, 138);
      c.closePath();
      c.fill();
      drawFittedText(c, cur.claim, 282, 128, 296, 14, '#451a03', 'left', 'bold');

      // 3 rebuttal choices
      for (let i = 0; i < OPTION_RECTS.length; i += 1) {
        const r = OPTION_RECTS[i]!;
        const sel = i === selectedOption;
        drawRoundedRect(c, r.x, r.y, r.w, r.h, 10, sel ? '#2563eb' : '#1e293b', sel ? '#fde047' : '#64748b', sel ? 3 : 2);
        drawFittedText(c, `${i + 1}) ${cur.options[i]!}`, r.x + 22, r.y + 32, r.w - 44, 16, '#f8fafc', 'left', sel ? 'bold' : 'normal');
      }

      // Status footer
      drawFittedText(c, banner, LOGICAL_W * 0.5, 512, 820, 14, '#fde047', 'center', 'bold');
      drawFittedText(
        c,
        getControlPrompt(ctx, 'Up/Down + Space or Keys 1-3  |  Esc Cancel', 'Tap Your Best Objection!  |  Back Cancel'),
        LOGICAL_W * 0.5,
        530,
        780,
        11,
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
      return [
        { label: 'Case', value: `${Math.min(caseIdx + 1, 5)}/5` },
        { label: 'Smug-o-Meter', value: `${smugMeter}%` },
        { label: 'Gavels', value: `${gavelsLeft}/3` },
        { label: 'Score', value: `${score}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
