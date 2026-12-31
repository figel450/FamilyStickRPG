import type { DistrictId } from '../engine/types';
import { createBasketballMinigame, getBasketballMeterSpeed, hasAirlessBasketball } from './basketball';
import {
  AWESOME_SAUCE_LABELS,
  BURGER_TOUR_SPOTS,
  createBurgerTourMinigame,
  isValidAwesomeRating
} from './burgerTour';
import { CIRCUIT_STAGES, createCircuitPuzzleMinigame, evaluateCircuit } from './circuitPuzzle';
import {
  createDogChaseMinigame,
  DOG_GRAVITY,
  DOG_JUMP_VELOCITY_3D_SHOES,
  DOG_JUMP_VELOCITY_BASE,
  getDogJumpApexHeight,
  getDogJumpVelocity,
  has3dPrintedShoes
} from './dogChase';
import { createFireRescueMinigame } from './fireRescue';
import {
  adjustCartQty,
  clearCart,
  computeCartTotal,
  computeHomeDepotShiftPayout,
  createCartState,
  createHomeDepotShiftMinigame,
  FILAMENT_PRICE,
  HOME_DEPOT_PRICES,
  setCartQty,
  toEngineCartPayload
} from './homeDepot';
import {
  CHESS_PUZZLES,
  createParkGamesMinigame,
  isSquareAttacked,
  isValidChessSolution,
  PUTTSHACK_BUMPERS,
  PUTTSHACK_CUP,
  stepMiniGolfBall,
  VOXEL_POINTS
} from './parkGames';
import {
  computeCalibrationScore,
  createPrintLabMinigame,
  PRINT_LAB_BLUEPRINTS
} from './printLab';
import {
  castRayDDA,
  createRetroDoomEggMinigame,
  DOOM_MAP,
  type RayHit
} from './retroDoomEgg';
import { isSafeKey } from './shared';
import { createSlurpeeRunMinigame, SLURPEE_CREW, SLURPEE_STOPS } from './slurpeeRun';
import { createSupremeCourtMinigame, SUPREME_COURT_CASES } from './supremeCourt';
import { createTargetMathMinigame, generateMathQuestion } from './targetMath';
import type { MinigameController, MinigameFactory } from './types';

export const CANONICAL_MINIGAME_IDS = [
  'basketball',
  'dog_chase',
  'target_math',
  'home_depot_shift',
  'burger_tour',
  'slurpee_run',
  'print_lab',
  'circuit_puzzle',
  'supreme_court',
  'fire_rescue',
  'park_games',
  'retro_doom_egg'
] as const;

export type CanonicalMinigameId = (typeof CANONICAL_MINIGAME_IDS)[number];

export interface MinigameMetadata {
  readonly id: CanonicalMinigameId;
  readonly title: string;
  readonly district: DistrictId;
  readonly zoneId: string;
  readonly description: string;
  readonly controlsHintDesktop: string;
  readonly controlsHintTouch: string;
}

export const MINIGAME_METADATA: Readonly<Record<CanonicalMinigameId, MinigameMetadata>> = {
  basketball: {
    id: 'basketball',
    title: 'Backyard Hoop Shootout',
    district: 'sports',
    zoneId: 'sports_complex',
    description: '5-round shootout with Airless Basketball and Bento speed perks.',
    controlsHintDesktop: 'Press Space or Click to shoot in the gold ring.',
    controlsHintTouch: 'Tap anywhere on the court to shoot.'
  },
  dog_chase: {
    id: 'dog_chase',
    title: 'Neighborhood Dog Chase',
    district: 'sports',
    zoneId: 'dog_park',
    description: 'Outrun Beignet or Kylo & Finn, leap fences with 3D Shoes, or toss a Squeaky Dog Toy!',
    controlsHintDesktop: 'Space/Up Jump, Shift/E Throw Dog Toy.',
    controlsHintTouch: 'Tap JUMP to leap fences, Tap TOY to distract.'
  },
  target_math: {
    id: 'target_math',
    title: 'Sope Creek Target Math',
    district: 'home',
    zoneId: 'sope_creek',
    description: 'Timed multiplication entrance exam (3/3) and Target Math Blitz (6 questions).',
    controlsHintDesktop: 'Keys 1-4 or type digits + Enter.',
    controlsHintTouch: 'Tap an answer tile before time runs out.'
  },
  home_depot_shift: {
    id: 'home_depot_shift',
    title: 'Home Depot Work Shift',
    district: 'downtown',
    zoneId: 'home_depot',
    description: 'Sort Nails, Screws, Lumber, and Filament orders on a 45s warehouse conveyor.',
    controlsHintDesktop: 'Arrows + Space or click bins 1-4.',
    controlsHintTouch: 'Tap the matching hardware bin.'
  },
  burger_tour: {
    id: 'burger_tour',
    title: 'BurgerPallooza Tour',
    district: 'downtown',
    zoneId: 'burger_strip',
    description: 'Rate all 10 family burger spots on the 1-5 Awesome sauce scale and skip Dad’s zucchini!',
    controlsHintDesktop: 'Arrows pick spot/rating, Space rates, Shift bluff/finish.',
    controlsHintTouch: 'Tap booth cards, star ratings (1-5), and Zucchini Bluff.'
  },
  slurpee_run: {
    id: 'slurpee_run',
    title: 'GA 7/11 Slurpee Run',
    district: 'downtown',
    zoneId: 'slurpee_chickamauga',
    description: 'Layer Mom, Dad, Asher, and Elliot colors across 3 roadtrip Slurpee stops!',
    controlsHintDesktop: 'Hold Space to pour, Shift for next layer.',
    controlsHintTouch: 'Hold POUR, tap NEXT FLAVOR.'
  },
  print_lab: {
    id: 'print_lab',
    title: 'Bambu 3D Print Lab',
    district: 'home',
    zoneId: 'garage',
    description: 'Calibrate bed screws, PLA+ nozzle temp, and first-layer flow for 10 blueprints.',
    controlsHintDesktop: 'Arrows adjust values, Space advances phase.',
    controlsHintTouch: 'Tap corners, +/- buttons, and Confirm.'
  },
  circuit_puzzle: {
    id: 'circuit_puzzle',
    title: 'Ellicode Circuit & Redstone Lab',
    district: 'home',
    zoneId: 'office',
    description: 'Wire boolean AND/OR/NOT/XOR gates across 3 escalating PCB relay stages.',
    controlsHintDesktop: 'Arrows select node, Space toggles/cycles, Shift tests circuit.',
    controlsHintTouch: 'Tap switches & gates, tap TEST CIRCUIT.'
  },
  supreme_court: {
    id: 'supreme_court',
    title: 'Sibling Supreme Court',
    district: 'sports',
    zoneId: 'supreme_court_pavilion',
    description: 'Spot 5 classic fallacies and deflate Ancient Authority’s Smug-o-Meter!',
    controlsHintDesktop: 'Up/Down + Space or Keys 1-3.',
    controlsHintTouch: 'Tap your strongest rebuttal.'
  },
  fire_rescue: {
    id: 'fire_rescue',
    title: '911 Fire Rescue Drill',
    district: 'wilderness',
    zoneId: 'fire_tower',
    description: 'Dial 9-1-1 (tap tap tap), summon Chief Miller, and hose down 4 treehouse flames!',
    controlsHintDesktop: 'Space dials 9-1-1, Arrows aim + hold Space to spray.',
    controlsHintTouch: 'Tap 9-1-1, then drag/tap flames to spray.'
  },
  park_games: {
    id: 'park_games',
    title: 'Park & Arcade Hub (4-in-1)',
    district: 'sports',
    zoneId: 'braves_diamond',
    description: 'Braves Batting, Puttshack Mini-Golf, Chess Gazebo Mate-in-1, and Minecraft Voxel Dig.',
    controlsHintDesktop: 'Click a card or use Arrows + Space.',
    controlsHintTouch: 'Tap any game card and play.'
  },
  retro_doom_egg: {
    id: 'retro_doom_egg',
    title: 'Retro Arcade Raycaster',
    district: 'downtown',
    zoneId: 'retro_arcade',
    description: 'Pure Canvas2D DDA raycaster! Blast Rogue Broccoli & Angry Onions with Nerf/Slurpee bolts.',
    controlsHintDesktop: 'WASD/Arrows move, Space fire, Shift swap ammo.',
    controlsHintTouch: 'Move pad + Tap FIRE.'
  }
};

export const MINIGAME_REGISTRY: Readonly<Record<CanonicalMinigameId, MinigameFactory>> = {
  basketball: createBasketballMinigame,
  dog_chase: createDogChaseMinigame,
  target_math: createTargetMathMinigame,
  home_depot_shift: createHomeDepotShiftMinigame,
  burger_tour: createBurgerTourMinigame,
  slurpee_run: createSlurpeeRunMinigame,
  print_lab: createPrintLabMinigame,
  circuit_puzzle: createCircuitPuzzleMinigame,
  supreme_court: createSupremeCourtMinigame,
  fire_rescue: createFireRescueMinigame,
  park_games: createParkGamesMinigame,
  retro_doom_egg: createRetroDoomEggMinigame
};

function normalizeMinigameId(id: unknown): string {
  if (typeof id !== 'string') return '';
  if (/[\r\n\t\u0000-\u001f\u007f]/.test(id)) return '';
  return id.trim().toLowerCase();
}

export function hasMinigame(id: unknown): id is CanonicalMinigameId {
  const norm = normalizeMinigameId(id);
  if (!isSafeKey(norm)) return false;
  return Object.prototype.hasOwnProperty.call(MINIGAME_REGISTRY, norm);
}

export function createMinigame(id: string): MinigameController {
  const norm = normalizeMinigameId(id);
  if (!hasMinigame(norm)) {
    throw new Error(
      `Unknown minigame ID "${String(id)}". Expected one of: ${CANONICAL_MINIGAME_IDS.join(', ')}`
    );
  }
  return MINIGAME_REGISTRY[norm]();
}

// Re-export shared helpers & pure testable functions
export * from './shared';
export type { MinigameContext, MinigameController, MinigameFactory, MinigameInputState } from './types';
export {
  adjustCartQty,
  AWESOME_SAUCE_LABELS,
  BURGER_TOUR_SPOTS,
  castRayDDA,
  CHESS_PUZZLES,
  CIRCUIT_STAGES,
  clearCart,
  computeCalibrationScore,
  computeCartTotal,
  computeHomeDepotShiftPayout,
  createCartState,
  DOG_GRAVITY,
  DOG_JUMP_VELOCITY_3D_SHOES,
  DOG_JUMP_VELOCITY_BASE,
  DOOM_MAP,
  evaluateCircuit,
  FILAMENT_PRICE,
  generateMathQuestion,
  getBasketballMeterSpeed,
  getDogJumpApexHeight,
  getDogJumpVelocity,
  has3dPrintedShoes,
  hasAirlessBasketball,
  HOME_DEPOT_PRICES,
  isSquareAttacked,
  isValidAwesomeRating,
  isValidChessSolution,
  PRINT_LAB_BLUEPRINTS,
  PUTTSHACK_BUMPERS,
  PUTTSHACK_CUP,
  setCartQty,
  SLURPEE_CREW,
  SLURPEE_STOPS,
  stepMiniGolfBall,
  SUPREME_COURT_CASES,
  toEngineCartPayload,
  VOXEL_POINTS
};
export type { RayHit };
