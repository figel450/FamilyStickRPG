import type { ContentRegistry, EquippedCosmetics, GameState } from '../engine/types';
import {
  computeSmugPercent,
  drawEnemySprite,
  renderBattleScene
} from './battleRenderer';
import {
  ASHER_HEAD_TILT_RAD,
  ALL_RIG_POSES,
  CAST_PALETTES,
  computeRigJoints,
  drawCharacterRig,
  drawEmoteBubble,
  ELLIOT_HEAD_TILT_RAD,
  getCastPalette,
  getEmoteVisual,
  getTitleBadgeVisual,
  getTrailVisual,
  getTreehouseLedPalette,
  getUiThemeVisual,
  resolveCosmeticVisual,
  UI_THEME_SPECS,
  type RigPose
} from './rigs';
import {
  applyCameraTransform,
  applyScreenTransform,
  clampCameraCenter,
  clampDpr,
  computeAspectPreservingZoom,
  computeCanvasBackingSize,
  configureCameraViewport,
  createCameraState,
  DEFAULT_MAX_DPR,
  DEFAULT_WORLD_H,
  DEFAULT_WORLD_W,
  getVisibleWorldBounds,
  MAX_CANVAS_BACKING_PX,
  MAX_HITSTOP_SEC,
  resetCameraEffects,
  resizeCanvasIfNeeded,
  screenToWorld,
  stepCameraFollow,
  stepCameraHitstop,
  stepCameraShake,
  triggerCameraHitstop,
  triggerCameraShake,
  worldToScreen,
  type CameraState
} from './camera';
import {
  computeDogGaitPose,
  DOG_COATS,
  drawDog,
  drawDogToy,
  type DogGait,
  type DogId
} from './dogs';
import {
  ALL_ICON_IDS,
  CORE_ICON_IDS,
  createIconSvgElement,
  drawIcon,
  EXTRA_ICON_IDS,
  getIconSvg,
  hasIcon,
  listIconIds,
  renderIconSvgString,
  resolveElementIcon,
  resolveStatusIcon,
  sanitizeColor,
  sanitizeIconId,
  sanitizeSize,
  SVG_NAMESPACE,
  type IconId
} from './icons';
import {
  getLightingState,
  renderWorldScene,
  type FloatingText,
  type LightingState,
  type Particle
} from './worldRenderer';

export {
  ALL_ICON_IDS,
  ALL_RIG_POSES,
  applyCameraTransform,
  applyScreenTransform,
  ASHER_HEAD_TILT_RAD,
  CAST_PALETTES,
  clampCameraCenter,
  clampDpr,
  computeAspectPreservingZoom,
  computeCanvasBackingSize,
  computeDogGaitPose,
  computeRigJoints,
  computeSmugPercent,
  configureCameraViewport,
  CORE_ICON_IDS,
  createCameraState,
  createIconSvgElement,
  DEFAULT_MAX_DPR,
  DEFAULT_WORLD_H,
  DEFAULT_WORLD_W,
  DOG_COATS,
  drawCharacterRig,
  drawDog,
  drawDogToy,
  drawEmoteBubble,
  drawEnemySprite,
  drawIcon,
  ELLIOT_HEAD_TILT_RAD,
  EXTRA_ICON_IDS,
  getCastPalette,
  getEmoteVisual,
  getIconSvg,
  getLightingState,
  getTitleBadgeVisual,
  getTrailVisual,
  getTreehouseLedPalette,
  getUiThemeVisual,
  getVisibleWorldBounds,
  hasIcon,
  listIconIds,
  MAX_CANVAS_BACKING_PX,
  MAX_HITSTOP_SEC,
  renderIconSvgString,
  resetCameraEffects,
  resizeCanvasIfNeeded,
  resolveCosmeticVisual,
  resolveElementIcon,
  resolveStatusIcon,
  sanitizeColor,
  sanitizeIconId,
  sanitizeSize,
  screenToWorld,
  stepCameraFollow,
  stepCameraHitstop,
  stepCameraShake,
  SVG_NAMESPACE,
  triggerCameraHitstop,
  triggerCameraShake,
  UI_THEME_SPECS,
  worldToScreen
};
export type { CameraState, DogGait, DogId, FloatingText, IconId, LightingState, Particle, RigPose };

export type BurstPreset =
  | 'confetti'
  | 'coins'
  | 'build_dust'
  | 'swish'
  | 'hearts'
  | 'sparks'
  | 'burger'
  | 'fire'
  | 'tech'
  | 'snack'
  | 'sports'
  | 'comedy'
  | 'wild'
  | 'water'
  | 'smoke'
  | 'slurpee'
  | 'filament'
  | 'print_done';

export interface RenderUiState {
  viewportWidth?: number;
  viewportHeight?: number;
  dpr?: number;
  timeSec?: number;
  isMoving?: boolean;
  playerSpeed?: number;
  activePose?: RigPose | null;
  activeEmote?: string | null;
  touchMode?: boolean;
  dialogOpen?: boolean;
  reducedMotion?: boolean;
  showDebugHitboxes?: boolean;
  cameraZoomOverride?: number | null;
  snapCamera?: boolean;
  interactHintLabel?: string | null;
  battleTimingCursor?: number;
  battleFlashTarget?: 'player' | 'enemy' | null;
  battleSmugPercent?: number;
  battleCrewRescue?: boolean;
  overlayDimAlpha?: number;
}

export interface PortraitOptions {
  equippedCosmetics?: EquippedCosmetics;
  mood?: 'happy' | 'excited' | 'silly' | 'serious' | 'warning' | 'victory';
  timeSec?: number;
  content?: Partial<ContentRegistry>;
}

export interface Renderer {
  renderFrame(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    content: ContentRegistry,
    uiState: RenderUiState,
    dt: number
  ): void;
  renderPortrait(
    ctx: CanvasRenderingContext2D,
    characterOrNpcId: string,
    width: number,
    height: number,
    options?: PortraitOptions
  ): void;
  updateParticles(dt: number): void;
  spawnFloatingText(opts: Omit<FloatingText, 'id' | 'life'> & { life?: number }): void;
  spawnBurst(
    x: number,
    y: number,
    preset: BurstPreset,
    count?: number,
    space?: 'world' | 'screen'
  ): void;
  triggerShake(intensity: number, durationSec?: number): void;
  triggerHitstop(durationSec?: number): void;
  getCamera(): Readonly<CameraState>;
  getParticleCount(): number;
  getFloatingTextCount(): number;
  reset(): void;
  dispose(): void;
}

const BURST_COLORS: Readonly<Record<BurstPreset, { colors: readonly string[]; shape: Particle['shape'] }>> = {
  confetti: { colors: ['#3b82f6', '#ef4444', '#a78bfa', '#22c55e', '#facc15'], shape: 'square' },
  coins: { colors: ['#facc15', '#fde047', '#f59e0b'], shape: 'star' },
  build_dust: { colors: ['#d6d3d1', '#fef3c7', '#a8a29e'], shape: 'smoke' },
  swish: { colors: ['#f8fafc', '#fb923c', '#38bdf8'], shape: 'spark' },
  hearts: { colors: ['#fb7185', '#f472b6', '#fda4af'], shape: 'heart' },
  sparks: { colors: ['#fde047', '#38bdf8', '#f97316'], shape: 'spark' },
  burger: { colors: ['#f59e0b', '#dc2626', '#facc15', '#22c55e'], shape: 'circle' },
  fire: { colors: ['#ef4444', '#f97316', '#fde047'], shape: 'circle' },
  tech: { colors: ['#38bdf8', '#0078d7', '#e0f2fe'], shape: 'square' },
  snack: { colors: ['#fde68a', '#fb923c', '#facc15'], shape: 'star' },
  sports: { colors: ['#f97316', '#f8fafc', '#3b82f6'], shape: 'spark' },
  comedy: { colors: ['#a855f7', '#facc15', '#ec4899'], shape: 'star' },
  wild: { colors: ['#22c55e', '#7dd3fc', '#4ade80'], shape: 'leaf' },
  water: { colors: ['#38bdf8', '#bae6fd', '#0284c7'], shape: 'circle' },
  smoke: { colors: ['#94a3b8', '#64748b', '#cbd5e1'], shape: 'smoke' },
  slurpee: { colors: ['#fb7185', '#22d3ee', '#e0f2fe'], shape: 'circle' },
  filament: { colors: ['#06b6d4', '#f97316', '#facc15'], shape: 'ring' },
  print_done: { colors: ['#22c55e', '#38bdf8', '#facc15'], shape: 'star' }
};

function createDeterministicRand(seedStart: number): () => number {
  let s = seedStart >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function createRenderer(options?: {
  maxParticles?: number;
  maxFloatingTexts?: number;
  maxDpr?: number;
}): Renderer {
  const maxParticles =
    typeof options?.maxParticles === 'number' && Number.isFinite(options.maxParticles) && options.maxParticles > 0
      ? Math.max(16, Math.min(2000, Math.trunc(options.maxParticles)))
      : 280;
  const maxFloatingTexts =
    typeof options?.maxFloatingTexts === 'number' && Number.isFinite(options.maxFloatingTexts) && options.maxFloatingTexts > 0
      ? Math.max(4, Math.min(200, Math.trunc(options.maxFloatingTexts)))
      : 32;
  const maxDpr = clampDpr(options?.maxDpr ?? DEFAULT_MAX_DPR);

  const cam = createCameraState();
  const particles: Particle[] = [];
  const floatingTexts: FloatingText[] = [];
  const rand = createDeterministicRand(0x51a7f00d);

  let elapsedSec = 0;
  let lastDistrictId: string | null = null;
  let nextTextId = 1;
  let trailAccumSec = 0;
  let reducedMotionActive = false;

  function readViewport(ctx: CanvasRenderingContext2D, uiState: RenderUiState): { w: number; h: number; dpr: number } {
    const canvasObj = ctx.canvas as Partial<HTMLCanvasElement> | undefined;
    const rawW =
      uiState.viewportWidth ??
      (canvasObj && typeof canvasObj.clientWidth === 'number' && canvasObj.clientWidth > 0
        ? canvasObj.clientWidth
        : canvasObj && typeof canvasObj.width === 'number' && canvasObj.width > 0
          ? canvasObj.width
          : 1120);
    const rawH =
      uiState.viewportHeight ??
      (canvasObj && typeof canvasObj.clientHeight === 'number' && canvasObj.clientHeight > 0
        ? canvasObj.clientHeight
        : canvasObj && typeof canvasObj.height === 'number' && canvasObj.height > 0
          ? canvasObj.height
          : 700);
    const fallbackDpr =
      typeof globalThis !== 'undefined' &&
      typeof (globalThis as { devicePixelRatio?: number }).devicePixelRatio === 'number'
        ? (globalThis as { devicePixelRatio: number }).devicePixelRatio
        : 1;
    return { w: rawW, h: rawH, dpr: clampDpr(uiState.dpr ?? fallbackDpr, maxDpr) };
  }

  function pushParticle(p: Particle): void {
    if (particles.length >= maxParticles) {
      particles.shift();
    }
    particles.push(p);
  }

  function updateParticles(dt: number): void {
    const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0;
    if (clampedDt <= 0) return;

    let writeP = 0;
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (!p) continue;
      p.life -= clampedDt;
      if (p.life > 0) {
        p.vy += p.gravity * clampedDt;
        p.x += p.vx * clampedDt;
        p.y += p.vy * clampedDt;
        p.rotation += p.vRot * clampedDt;
        particles[writeP] = p;
        writeP += 1;
      }
    }
    particles.length = writeP;

    let writeT = 0;
    for (let i = 0; i < floatingTexts.length; i += 1) {
      const ft = floatingTexts[i];
      if (!ft) continue;
      ft.life -= clampedDt;
      if (ft.life > 0) {
        ft.y += ft.vy * clampedDt;
        floatingTexts[writeT] = ft;
        writeT += 1;
      }
    }
    floatingTexts.length = writeT;
  }

  function spawnFloatingText(opts: Omit<FloatingText, 'id' | 'life'> & { life?: number }): void {
    const maxLife = Math.min(15, Math.max(0.15, Number.isFinite(opts.maxLife) ? opts.maxLife : 1.0));
    const rawLife = opts.life ?? maxLife;
    const life = Math.min(maxLife, Math.max(0.05, Number.isFinite(rawLife) ? rawLife : maxLife));
    const ft: FloatingText = {
      id: nextTextId,
      text: opts.text,
      x: Number.isFinite(opts.x) ? opts.x : 0,
      y: Number.isFinite(opts.y) ? opts.y : 0,
      vy: Number.isFinite(opts.vy) ? opts.vy : -36,
      color: opts.color,
      scale: Math.max(0.2, Math.min(5, Number.isFinite(opts.scale) ? opts.scale : 1)),
      life,
      maxLife,
      space: opts.space,
      badge: opts.badge,
      icon: opts.icon
    };
    nextTextId += 1;
    if (floatingTexts.length >= maxFloatingTexts) {
      floatingTexts.shift();
    }
    floatingTexts.push(ft);
  }

  function spawnBurst(
    x: number,
    y: number,
    preset: BurstPreset,
    count = 14,
    space: 'world' | 'screen' = 'world'
  ): void {
    const cfg = BURST_COLORS[preset] ?? BURST_COLORS.confetti;
    const safeX = Number.isFinite(x) ? x : 0;
    const safeY = Number.isFinite(y) ? y : 0;
    const safeCount = Number.isFinite(count) ? Math.max(1, Math.min(48, Math.trunc(count))) : 14;
    for (let i = 0; i < safeCount; i += 1) {
      const ang = (i / safeCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const spd = 45 + rand() * 145;
      const color = cfg.colors[i % cfg.colors.length] ?? '#facc15';
      const maxLife = 0.45 + rand() * 0.55;
      pushParticle({
        x: safeX,
        y: safeY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (cfg.shape === 'smoke' ? 40 : 65),
        size: 3.5 + rand() * 4.5,
        color,
        alpha: 0.95,
        life: maxLife,
        maxLife,
        gravity: cfg.shape === 'smoke' ? -25 : 220,
        shape: cfg.shape,
        rotation: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 7,
        space
      });
    }
  }

  function renderFrame(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    content: ContentRegistry,
    uiState: RenderUiState,
    dt: number
  ): void {
    const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0;
    reducedMotionActive = uiState.reducedMotion === true;
    if (reducedMotionActive) {
      cam.shakeMag = 0;
      cam.shakeTime = 0;
      cam.shakeDuration = 0;
      cam.shakeRemaining = 0;
      cam.shakeX = 0;
      cam.shakeY = 0;
    }

    const hitstopFrozen = stepCameraHitstop(cam, clampedDt);
    stepCameraShake(cam, clampedDt);
    if (!hitstopFrozen) {
      elapsedSec += clampedDt;
      updateParticles(clampedDt);
    }

    const timeSec = typeof uiState.timeSec === 'number' && Number.isFinite(uiState.timeSec)
      ? uiState.timeSec
      : elapsedSec;

    const district = content.districts[state.district];
    const worldW =
      district && Number.isFinite(district.width) && district.width > 0 ? district.width : DEFAULT_WORLD_W;
    const worldH =
      district && Number.isFinite(district.height) && district.height > 0 ? district.height : DEFAULT_WORLD_H;
    const vp = readViewport(ctx, uiState);
    const hudOffsetY = uiState.touchMode && vp.h > vp.w ? Math.round(vp.h * 0.04) : 0;

    configureCameraViewport(cam, vp.w, vp.h, vp.dpr, worldW, worldH, {
      hudOffsetY,
      zoomOverride: uiState.cameraZoomOverride,
      maxDpr
    });

    const districtChanged = lastDistrictId !== null && lastDistrictId !== state.district;
    if (districtChanged) {
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        if (particles[i]?.space === 'world') {
          particles.splice(i, 1);
        }
      }
    }
    lastDistrictId = state.district;

    const focusX = state.mode === 'title' ? 780 : state.x;
    const focusY = state.mode === 'title' ? 460 : state.y;
    stepCameraFollow(cam, focusX, focusY, clampedDt, Boolean(uiState.snapCamera || districtChanged));

    // Emit equipped cosmetic trail particles while walking
    if (!hitstopFrozen && !reducedMotionActive && state.mode === 'playing' && (uiState.playerSpeed ?? 0) > 20 && state.equippedCosmetics.trail) {
      const trailSpec = getTrailVisual(state.equippedCosmetics.trail, content.cosmetics);
      if (trailSpec) {
        trailAccumSec += clampedDt;
        if (trailAccumSec >= 0.065) {
          trailAccumSec = 0;
          for (let i = 0; i < trailSpec.count; i += 1) {
            const col = trailSpec.colors[i % trailSpec.colors.length] ?? '#38bdf8';
            pushParticle({
              x: state.x + (rand() - 0.5) * 14,
              y: state.y - 4 + (rand() - 0.5) * 8,
              vx: (rand() - 0.5) * 26,
              vy: -14 - rand() * 24,
              size: trailSpec.size,
              color: col,
              alpha: 0.9,
              life: 0.48,
              maxLife: 0.48,
              gravity: trailSpec.shape === 'leaf' ? 45 : 0,
              shape: trailSpec.shape,
              rotation: rand() * Math.PI * 2,
              vRot: (rand() - 0.5) * 4,
              space: 'world'
            });
          }
        }
      }
    }

    if (state.mode === 'battle' && state.activeBattle) {
      renderBattleScene(ctx, cam, state, state.activeBattle, content, {
        timeSec,
        reducedMotion: reducedMotionActive,
        battleTimingCursor: uiState.battleTimingCursor,
        battleFlashTarget: uiState.battleFlashTarget,
        battleSmugPercent: uiState.battleSmugPercent,
        battleCrewRescue: uiState.battleCrewRescue,
        particles,
        floatingTexts
      });
    } else {
      renderWorldScene(ctx, cam, state, content, {
        timeSec,
        isMoving: Boolean(uiState.isMoving),
        playerSpeed: uiState.playerSpeed ?? 0,
        activePose: uiState.activePose ?? null,
        activeEmote: uiState.activeEmote ?? null,
        touchMode: Boolean(uiState.touchMode),
        dialogOpen: Boolean(uiState.dialogOpen),
        reducedMotion: reducedMotionActive,
        showDebugHitboxes: Boolean(uiState.showDebugHitboxes),
        interactHintLabel: uiState.interactHintLabel ?? null,
        particles,
        floatingTexts
      });
    }

    if (typeof uiState.overlayDimAlpha === 'number' && uiState.overlayDimAlpha > 0.005) {
      applyScreenTransform(ctx, cam);
      ctx.save();
      ctx.fillStyle = `rgba(15, 23, 42, ${Math.min(1, Math.max(0, uiState.overlayDimAlpha))})`;
      ctx.fillRect(0, 0, cam.viewW, cam.viewH);
      ctx.restore();
    }
  }

  function renderPortrait(
    ctx: CanvasRenderingContext2D,
    characterOrNpcId: string,
    width: number,
    height: number,
    opts?: PortraitOptions
  ): void {
    const w = Math.max(16, Number.isFinite(width) ? width : 96);
    const h = Math.max(16, Number.isFinite(height) ? height : 96);
    const timeSec = typeof opts?.timeSec === 'number' && Number.isFinite(opts.timeSec) ? opts.timeSec : elapsedSec;
    const mood = opts?.mood ?? 'happy';

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Warm portrait card backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const isDog =
      characterOrNpcId === 'beignet' ||
      characterOrNpcId === 'kylo' ||
      characterOrNpcId === 'finn' ||
      characterOrNpcId === 'dog_kylo_finn';
    const ENEMY_PORTRAIT_IDS = new Set([
      'rogue_fries',
      'cheddar_onion_roll',
      'salty_burger_minion',
      'zucchini_ambush',
      'smug_o_meter_bot',
      'spaghetti_print_golem',
      'spark_plug_gremlin',
      'slurpee_brainfreeze',
      'supreme_court_1',
      'supreme_court_2'
    ]);
    const isEnemy =
      characterOrNpcId.startsWith('evil_hamburger') ||
      characterOrNpcId.startsWith('boss_') ||
      characterOrNpcId.startsWith('enemy_') ||
      ENEMY_PORTRAIT_IDS.has(characterOrNpcId);

    if (isDog) {
      const dogScale = characterOrNpcId === 'dog_kylo_finn' ? Math.min(w, h) / 106 : Math.min(w, h) / 74;
      ctx.save();
      ctx.translate(cx, h * 0.78);
      ctx.scale(dogScale, dogScale);
      drawDog(ctx, {
        x: 0,
        y: 0,
        dogId: characterOrNpcId,
        gait: mood === 'excited' ? 'bark' : 'idle',
        timeSec,
        facing: 'right',
        dogGear: opts?.equippedCosmetics?.dog_gear,
        cosmeticCatalog: opts?.content?.cosmetics
      });
      ctx.restore();
    } else if (isEnemy) {
      let eScale = Math.min(w, h) / 124;
      let anchorY = h * 0.78;
      if (characterOrNpcId === 'evil_hamburger_part2' || characterOrNpcId === 'boss_evil_hamburger_2') {
        eScale = Math.min(w, h) / 252;
        anchorY = h * 0.7;
      } else if (characterOrNpcId === 'evil_hamburger_part1' || characterOrNpcId === 'boss_evil_hamburger_1') {
        eScale = Math.min(w, h) / 210;
        anchorY = h * 0.74;
      } else if (characterOrNpcId === 'supreme_court_1' || characterOrNpcId === 'boss_logic_ator') {
        eScale = Math.min(w, h) / 154;
        anchorY = h * 0.83;
      } else if (characterOrNpcId === 'supreme_court_2' || characterOrNpcId === 'boss_logic_saurus') {
        eScale = Math.min(w, h) / 168;
        anchorY = h * 0.84;
      }
      ctx.save();
      ctx.translate(cx, anchorY);
      ctx.scale(eScale, eScale);
      drawEnemySprite(ctx, characterOrNpcId, 0, 0, timeSec, false);
      ctx.restore();
    } else {
      const rigScale = Math.min(w, h) / 108;
      const pose: RigPose =
        mood === 'excited' || mood === 'victory'
          ? 'celebrate'
          : mood === 'warning'
            ? 'hurt'
            : mood === 'silly'
              ? 'dance'
              : 'idle';
      drawCharacterRig(ctx, {
        x: cx,
        y: h * 0.5 + 42 * rigScale,
        characterId: characterOrNpcId,
        pose,
        facing: 'down',
        timeSec,
        equippedCosmetics: opts?.equippedCosmetics,
        cosmeticCatalog: opts?.content?.cosmetics,
        scaleOverride: rigScale
      });
    }

    ctx.restore();
  }

  return {
    renderFrame,
    renderPortrait,
    updateParticles,
    spawnFloatingText,
    spawnBurst,
    triggerShake(intensity: number, durationSec = 0.25): void {
      triggerCameraShake(cam, intensity, durationSec, reducedMotionActive);
    },
    triggerHitstop(durationSec = 0.06): void {
      triggerCameraHitstop(cam, durationSec);
    },
    getCamera(): Readonly<CameraState> {
      return { ...cam };
    },
    getParticleCount(): number {
      return particles.length;
    },
    getFloatingTextCount(): number {
      return floatingTexts.length;
    },
    reset(): void {
      particles.length = 0;
      floatingTexts.length = 0;
      resetCameraEffects(cam);
      lastDistrictId = null;
      trailAccumSec = 0;
      elapsedSec = 0;
    },
    dispose(): void {
      particles.length = 0;
      floatingTexts.length = 0;
      resetCameraEffects(cam);
      lastDistrictId = null;
    }
  };
}
