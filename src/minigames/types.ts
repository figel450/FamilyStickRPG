import type {
  CharacterId,
  ContentRegistry,
  GameState,
  MinigameResult,
  SoundCue
} from '../engine/types';
import type { SeededRng } from '../engine/rng';

export type MinigameInputState = {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  action: boolean;
  actionJustPressed: boolean;
  secondaryJustPressed: boolean;
  cancelJustPressed: boolean;
  pointerX?: number;
  pointerY?: number;
  pointerDown?: boolean;
};

export interface MinigameContext {
  readonly state: GameState;
  readonly content: ContentRegistry;
  readonly rng: SeededRng;
  readonly character: CharacterId;
  readonly meta?: Record<string, string | number | boolean>;
  emitSound(cue: SoundCue): void;
  finish(result: MinigameResult): void;
  cancel(): void;
}

export interface MinigameController {
  readonly id: string;
  readonly title: string;
  mount(ctx: MinigameContext): void;
  update(dt: number, input: MinigameInputState): void;
  render(ctx2d: CanvasRenderingContext2D, width: number, height: number): void;
  handleAction(type: string, payload?: unknown): void;
  unmount(): void;
  getHudSummary?(): { label: string; value: string }[];
  getResult?(): MinigameResult | null;
}

export type MinigameFactory = () => MinigameController;
