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
  drawPanelCard,
  drawRoundedRect,
  drawVectorCheck,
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

export type GateKind = 'INPUT' | 'AND' | 'OR' | 'NOT' | 'XOR' | 'LED';

export interface CircuitNode {
  id: string;
  kind: GateKind;
  label: string;
  x: number;
  y: number;
  value?: boolean;
  editable?: boolean;
}

export interface CircuitEdge {
  from: string;
  to: string;
}

export interface CircuitStageDef {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly nodes: readonly CircuitNode[];
  readonly edges: readonly CircuitEdge[];
}

/**
 * Genuine bounded fixed-point boolean gate evaluator.
 * Runs at most `nodes.length + 1` iterations so cyclic graphs never hang.
 */
export function evaluateCircuit(
  nodes: readonly CircuitNode[],
  edges: readonly CircuitEdge[]
): Record<string, boolean> {
  const values: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
  const incoming = new Map<string, string[]>();

  for (const node of nodes) {
    if (!isSafeKey(node.id)) continue;
    values[node.id] = node.kind === 'INPUT' ? Boolean(node.value) : false;
    incoming.set(node.id, []);
  }

  for (const edge of edges) {
    if (!isSafeKey(edge.from) || !isSafeKey(edge.to)) continue;
    const list = incoming.get(edge.to);
    if (list && Object.prototype.hasOwnProperty.call(values, edge.from)) {
      list.push(edge.from);
    }
  }

  const maxIters = Math.max(1, nodes.length + 1);
  for (let iter = 0; iter < maxIters; iter += 1) {
    let changed = false;
    for (const node of nodes) {
      if (!isSafeKey(node.id) || node.kind === 'INPUT') continue;
      const srcs = incoming.get(node.id) ?? [];
      const inputs = srcs.map((srcId) => Boolean(values[srcId]));
      let nextVal = false;
      switch (node.kind) {
        case 'AND':
          nextVal = inputs.length > 0 && inputs.every(Boolean);
          break;
        case 'OR':
          nextVal = inputs.some(Boolean);
          break;
        case 'NOT':
          nextVal = inputs.length > 0 ? !inputs[0] : true;
          break;
        case 'XOR':
          nextVal = inputs.reduce((acc, v) => acc !== v, false);
          break;
        case 'LED':
          nextVal = inputs.length > 0 && inputs.some(Boolean);
          break;
      }
      if (values[node.id] !== nextVal) {
        values[node.id] = nextVal;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return values;
}

export const CIRCUIT_STAGES: readonly CircuitStageDef[] = [
  {
    id: 'stage_and_relay',
    title: 'Stage 1: Solder Relay AND Gate',
    subtitle: 'Ellicode tip: Flip BOTH switches ON to power the treehouse LED!',
    nodes: [
      { id: 'in_a', kind: 'INPUT', label: 'SW-A', x: 140, y: 185, value: false },
      { id: 'in_b', kind: 'INPUT', label: 'SW-B', x: 140, y: 315, value: false },
      { id: 'g1', kind: 'AND', label: 'AND', x: 430, y: 250, editable: false },
      { id: 'led_1', kind: 'LED', label: 'LED-1', x: 720, y: 250 }
    ],
    edges: [
      { from: 'in_a', to: 'g1' },
      { from: 'in_b', to: 'g1' },
      { from: 'g1', to: 'led_1' }
    ]
  },
  {
    id: 'stage_redstone_inv',
    title: 'Stage 2: Redstone Inverter & Relay',
    subtitle: 'Asher tip: Power the NOT inverter & AND relay together!',
    nodes: [
      { id: 'in_a', kind: 'INPUT', label: 'SW-A', x: 110, y: 165, value: true },
      { id: 'in_b', kind: 'INPUT', label: 'SW-B', x: 110, y: 265, value: false },
      { id: 'in_c', kind: 'INPUT', label: 'SW-C', x: 110, y: 365, value: false },
      { id: 'g1', kind: 'NOT', label: 'NOT', x: 300, y: 165, editable: false },
      { id: 'g2', kind: 'OR', label: 'OR', x: 470, y: 215, editable: true },
      { id: 'g3', kind: 'AND', label: 'AND', x: 610, y: 290, editable: false },
      { id: 'led_1', kind: 'LED', label: 'LED-1', x: 768, y: 290 }
    ],
    edges: [
      { from: 'in_a', to: 'g1' },
      { from: 'g1', to: 'g2' },
      { from: 'in_b', to: 'g2' },
      { from: 'g2', to: 'g3' },
      { from: 'in_c', to: 'g3' },
      { from: 'g3', to: 'led_1' }
    ]
  },
  {
    id: 'stage_dual_led',
    title: 'Stage 3: Dual Relay XOR Matrix',
    subtitle: 'Light BOTH treehouse LEDs simultaneously (XOR + NOT + AND)!',
    nodes: [
      { id: 'in_a', kind: 'INPUT', label: 'SW-A', x: 100, y: 145, value: false },
      { id: 'in_b', kind: 'INPUT', label: 'SW-B', x: 100, y: 235, value: false },
      { id: 'in_c', kind: 'INPUT', label: 'SW-C', x: 100, y: 325, value: true },
      { id: 'in_d', kind: 'INPUT', label: 'SW-D', x: 100, y: 405, value: false },
      { id: 'g1', kind: 'XOR', label: 'XOR', x: 310, y: 190, editable: true },
      { id: 'g2', kind: 'NOT', label: 'NOT', x: 310, y: 325, editable: false },
      { id: 'g3', kind: 'AND', label: 'AND', x: 525, y: 240, editable: false },
      { id: 'g4', kind: 'XOR', label: 'XOR', x: 525, y: 365, editable: true },
      { id: 'led_1', kind: 'LED', label: 'LED-1', x: 750, y: 240 },
      { id: 'led_2', kind: 'LED', label: 'LED-2', x: 750, y: 365 }
    ],
    edges: [
      { from: 'in_a', to: 'g1' },
      { from: 'in_b', to: 'g1' },
      { from: 'in_c', to: 'g2' },
      { from: 'g1', to: 'g3' },
      { from: 'g2', to: 'g3' },
      { from: 'g1', to: 'g4' },
      { from: 'in_d', to: 'g4' },
      { from: 'g3', to: 'led_1' },
      { from: 'g4', to: 'led_2' }
    ]
  }
] as const;

const CYCLABLE_GATES: readonly ('AND' | 'OR' | 'XOR')[] = ['AND', 'OR', 'XOR'];
const TEST_BTN = { x: 560, y: 454, w: 164, h: 48 };
const RESET_BTN = { x: 738, y: 454, w: 126, h: 48 };

export function createCircuitPuzzleMinigame(): MinigameController {
  let ctx: MinigameContext | null = null;
  let clock: FixedStepClock = createFixedStepClock();
  let latch: InputLatch = createInputLatch();
  let finished = false;
  let lastResult: MinigameResult | null = null;

  let stageIdx = 0;
  let nodes: CircuitNode[] = [];
  let edges: CircuitEdge[] = [];
  let values: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
  let selectedIdx = 0;
  let movesUsed = 0;
  let banner = '';
  let animPhase = 0;
  let hTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let vTracker: HeldRepeatTracker = createHeldRepeatTracker();
  let heldLeft = false;
  let heldRight = false;
  let heldUp = false;
  let heldDown = false;
  let lastLayout: ViewportLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);

  const getInteractiveNodes = (): CircuitNode[] => {
    return nodes.filter((n) => n.kind === 'INPUT' || n.editable);
  };

  const loadStage = (idx: number): void => {
    const def = CIRCUIT_STAGES[idx] ?? CIRCUIT_STAGES[0]!;
    stageIdx = idx;
    nodes = def.nodes.map((n) => ({ ...n }));
    edges = def.edges.map((e) => ({ ...e }));
    values = evaluateCircuit(nodes, edges);
    selectedIdx = 0;
    banner = def.subtitle;
  };

  const resetAll = (nextCtx: MinigameContext): void => {
    ctx = nextCtx;
    clock = createFixedStepClock();
    latch = createInputLatch();
    finished = false;
    lastResult = null;
    movesUsed = 0;
    animPhase = 0;
    heldLeft = false;
    heldRight = false;
    heldUp = false;
    heldDown = false;
    resetHeldRepeatTracker(hTracker);
    resetHeldRepeatTracker(vTracker);
    lastLayout = computeViewportLayout(LOGICAL_W, LOGICAL_H, LOGICAL_W, LOGICAL_H);
    loadStage(0);
  };

  const allLedsLit = (): boolean => {
    const leds = nodes.filter((n) => n.kind === 'LED');
    return leds.length > 0 && leds.every((l) => Boolean(values[l.id]));
  };

  const finishOnce = (): void => {
    if (finished || !ctx) return;
    finished = true;
    const score = Math.max(120, 400 - movesUsed * 8);
    const result = buildMinigameResult({
      minigameId: 'circuit_puzzle',
      completed: true,
      score,
      statRewards: {
        intel: 8,
        crafting: 6,
        fun: 12,
        xp: 65,
        energy: -8
      },
      minutesSpent: 25,
      summaryText: `Cleared all 3 Solder & Redstone relay puzzles in ${movesUsed} moves! Score ${score}.`,
      soundCues: [{ id: 'minigame_win' }]
    });
    lastResult = result;
    emitSoundSafe(ctx, 'minigame_win');
    ctx.finish(result);
  };

  const testCircuit = (): boolean => {
    values = evaluateCircuit(nodes, edges);
    if (allLedsLit()) {
      emitSoundSafe(ctx, 'coin_pickup');
      if (stageIdx + 1 >= CIRCUIT_STAGES.length) {
        finishOnce();
      } else {
        loadStage(stageIdx + 1);
      }
      return true;
    }
    banner = 'Not all LEDs are lit yet! Check the glowing wire path.';
    emitSoundSafe(ctx, 'ui_deny');
    return false;
  };

  const toggleInput = (nodeId: string): boolean => {
    const node = nodes.find((n) => n.id === nodeId && n.kind === 'INPUT');
    if (!node) return false;
    node.value = !node.value;
    movesUsed += 1;
    values = evaluateCircuit(nodes, edges);
    emitSoundSafe(ctx, 'ui_confirm', 0.6, node.value ? 1.25 : 0.85);
    return true;
  };

  const cycleGate = (nodeId: string): boolean => {
    const node = nodes.find((n) => n.id === nodeId && n.editable && n.kind !== 'INPUT' && n.kind !== 'LED' && n.kind !== 'NOT');
    if (!node) return false;
    const cur = CYCLABLE_GATES.indexOf(node.kind as 'AND' | 'OR' | 'XOR');
    const nextKind = CYCLABLE_GATES[(cur + 1) % CYCLABLE_GATES.length] ?? 'AND';
    node.kind = nextKind;
    node.label = nextKind;
    movesUsed += 1;
    values = evaluateCircuit(nodes, edges);
    emitSoundSafe(ctx, 'ui_confirm', 0.7, 1.1);
    return true;
  };

  const toggleSelectedNode = (): boolean => {
    const interactive = getInteractiveNodes();
    const target = interactive[selectedIdx];
    if (!target) return false;
    if (target.kind === 'INPUT') return toggleInput(target.id);
    if (target.editable) return cycleGate(target.id);
    return false;
  };

  const stepFixed = (dt: number): void => {
    if (finished || !ctx) return;
    animPhase += dt;
    const stepEdges = consumeLatchedEdges(latch);
    const interactive = getInteractiveNodes();
    const hDir = stepHeldRepeat(hTracker, heldLeft, heldRight, dt, 0.28, 0.12);
    const vDir = stepHeldRepeat(vTracker, heldUp, heldDown, dt, 0.28, 0.12);
    const moveDir = vDir !== 0 ? vDir : hDir;
    if (moveDir !== 0 && interactive.length > 0) {
      selectedIdx = (selectedIdx + moveDir + interactive.length) % interactive.length;
    }
    if (stepEdges.actionJustPressed) {
      toggleSelectedNode();
      return;
    }
    if (stepEdges.secondaryJustPressed) {
      testCircuit();
    }
  };

  return {
    id: 'circuit_puzzle',
    title: 'Ellicode Circuit & Redstone Lab',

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
      if (type === 'toggle_input' && typeof payload === 'string') {
        toggleInput(payload);
        return;
      }
      if (type === 'cycle_gate' && typeof payload === 'string') {
        cycleGate(payload);
        return;
      }
      if (type === 'toggle_selected') {
        toggleSelectedNode();
        return;
      }
      if (type === 'test_circuit' || type === 'action') {
        testCircuit();
        return;
      }
      if (type === 'reset_stage') {
        loadStage(stageIdx);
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
        if (isPointInRect(mapped.x, mapped.y, TEST_BTN.x, TEST_BTN.y, TEST_BTN.w, TEST_BTN.h)) {
          testCircuit();
          return;
        }
        if (isPointInRect(mapped.x, mapped.y, RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h)) {
          loadStage(stageIdx);
          return;
        }
        const interactive = getInteractiveNodes();
        for (const n of nodes) {
          if (Math.hypot(mapped.x - n.x, mapped.y - n.y) <= 38) {
            const idx = interactive.findIndex((item) => item.id === n.id);
            if (idx >= 0) selectedIdx = idx;
            if (n.kind === 'INPUT') toggleInput(n.id);
            else if (n.editable) cycleGate(n.id);
            return;
          }
        }
      }
    },

    render(c: CanvasRenderingContext2D, width: number, height: number): void {
      if (!isRenderableCanvas(width, height)) return;
      const layout = computeViewportLayout(width, height, LOGICAL_W, LOGICAL_H);
      lastLayout = layout;
      const stage = CIRCUIT_STAGES[stageIdx] ?? CIRCUIT_STAGES[0]!;
      const solved = allLedsLit();

      c.save();
      c.fillStyle = '#022c22';
      c.fillRect(0, 0, width, height);
      c.translate(layout.offsetX, layout.offsetY);
      c.scale(layout.scale, layout.scale);

      // Subtle PCB trace grid
      c.strokeStyle = 'rgba(16, 185, 129, 0.14)';
      c.lineWidth = 1;
      for (let x = 0; x < LOGICAL_W; x += 36) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, LOGICAL_H);
        c.stroke();
      }
      for (let y = 0; y < LOGICAL_H; y += 36) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(LOGICAL_W, y);
        c.stroke();
      }

      // Header
      drawPanelCard(c, 28, 18, LOGICAL_W - 56, 62, 'rgba(6, 78, 59, 0.92)', '#34d399');
      drawFittedText(c, `${stage.title} (${stageIdx + 1}/3)`, 48, 46, 560, 20, '#fef08a', 'left', 'bold');
      drawFittedText(c, banner, 48, 67, 620, 13, '#d1fae5', 'left');
      drawFittedText(c, `Moves: ${movesUsed}`, 850, 48, 120, 15, '#a7f3d0', 'right', 'bold');

      // Draw wires
      for (const e of edges) {
        const fromN = nodes.find((n) => n.id === e.from);
        const toN = nodes.find((n) => n.id === e.to);
        if (!fromN || !toN) continue;
        const powered = Boolean(values[e.from]);
        const midX = (fromN.x + toN.x) * 0.5;
        c.strokeStyle = powered ? '#facc15' : '#0f766e';
        c.lineWidth = powered ? 6 : 4;
        c.beginPath();
        c.moveTo(fromN.x, fromN.y);
        c.lineTo(midX, fromN.y);
        c.lineTo(midX, toN.y);
        c.lineTo(toN.x, toN.y);
        c.stroke();
      }

      // Draw nodes
      const focusedId = getInteractiveNodes()[selectedIdx]?.id;
      for (const n of nodes) {
        const on = Boolean(values[n.id]);
        const focused = n.id === focusedId;
        if (focused) {
          drawRoundedRect(c, n.x - 48, n.y - 31, 96, 62, 13, undefined, '#fde047', 3);
        }
        if (n.kind === 'INPUT') {
          drawRoundedRect(c, n.x - 42, n.y - 24, 84, 48, 10, on ? '#16a34a' : '#1e293b', focused ? '#fef08a' : on ? '#fde047' : '#64748b', 3);
          drawFittedText(c, `${n.label}: ${on ? '1' : '0'}`, n.x, n.y + 6, 74, 15, '#ffffff', 'center', 'bold');
        } else if (n.kind === 'LED') {
          const glow = on ? 28 + Math.sin(animPhase * 8) * 3 : 24;
          c.beginPath();
          c.arc(n.x, n.y, glow, 0, Math.PI * 2);
          c.fillStyle = on ? '#facc15' : '#334155';
          c.fill();
          c.strokeStyle = on ? '#fef9c3' : '#94a3b8';
          c.lineWidth = 4;
          c.stroke();
          drawFittedText(c, on ? 'ON' : 'OFF', n.x, n.y + 5, 48, 14, on ? '#0f172a' : '#cbd5e1', 'center', 'bold');
          drawFittedText(c, n.label, n.x, n.y + 44, 70, 12, '#d1fae5', 'center');
        } else {
          drawRoundedRect(c, n.x - 38, n.y - 26, 76, 52, 8, on ? '#0f766e' : '#0f172a', focused ? '#fde047' : n.editable ? '#38bdf8' : on ? '#fde047' : '#64748b', 3);
          drawFittedText(c, n.label, n.x, n.y + 6, 68, 16, '#ffffff', 'center', 'bold');
          if (n.editable) {
            drawFittedText(c, 'TAP', n.x, n.y + 39, 52, 10, '#7dd3fc', 'center');
          }
        }
      }

      // Bottom action bar
      drawPanelCard(c, 28, 444, 518, 68, 'rgba(15, 23, 42, 0.9)', solved ? '#4ade80' : '#34d399');
      if (solved) drawVectorCheck(c, 58, 478, 22, '#4ade80', 4);
      drawFittedText(
        c,
        solved ? 'RELAY POWERED! Press Shift / Test Circuit to advance!' : 'Select Switches (0/1) & Blue Gates to light every LED.',
        solved ? 82 : 48,
        473,
        460,
        14,
        solved ? '#86efac' : '#f8fafc',
        'left',
        'bold'
      );
      drawFittedText(
        c,
        getControlPrompt(ctx, 'Arrows Select Node  |  Space Toggle/Cycle  |  Shift Test  |  Esc', 'Tap Nodes & Test Circuit  |  Back Cancel'),
        48,
        496,
        460,
        12,
        '#94a3b8',
        'left'
      );

      drawRoundedRect(c, TEST_BTN.x, TEST_BTN.y, TEST_BTN.w, TEST_BTN.h, 10, solved ? '#16a34a' : '#2563eb', '#fde047', 2.5);
      drawFittedText(c, 'TEST CIRCUIT', TEST_BTN.x + TEST_BTN.w * 0.5, TEST_BTN.y + 30, 148, 15, '#ffffff', 'center', 'bold');

      drawRoundedRect(c, RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h, 10, '#334155', '#94a3b8', 2);
      drawFittedText(c, 'RESET', RESET_BTN.x + RESET_BTN.w * 0.5, RESET_BTN.y + 30, 108, 15, '#f8fafc', 'center', 'bold');

      c.restore();
    },

    unmount(): void {
      ctx = null;
      finished = true;
    },

    getHudSummary(): { label: string; value: string }[] {
      return [
        { label: 'Stage', value: `${stageIdx + 1}/3` },
        { label: 'LEDs', value: allLedsLit() ? 'LIT!' : 'Unlit' },
        { label: 'Moves', value: `${movesUsed}` }
      ];
    },

    getResult(): MinigameResult | null {
      return lastResult;
    }
  };
}
