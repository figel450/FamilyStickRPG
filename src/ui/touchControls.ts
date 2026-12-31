import { el, isTouchViewport } from './dom';

export type TouchDirection = 'up' | 'down' | 'left' | 'right';

export interface TouchControlsCallbacks {
  onDirectionChange(dir: TouchDirection, active: boolean): void;
  onActionPress(): void;
  onActionRelease(): void;
}

export interface TouchControlsView {
  readonly element: HTMLElement;
  setVisible(visible: boolean): void;
  setMinigameMode(active: boolean): void;
  syncTouchMode(): void;
  destroy(): void;
}

export function createTouchControls(callbacks: TouchControlsCallbacks): TouchControlsView {
  const activeDirs = new Set<TouchDirection>();
  const cleanups: Array<() => void> = [];

  function bindDirBtn(dir: TouchDirection, label: string, testId: string, cls: string): HTMLButtonElement {
    const btn = el('button', {
      className: `touch-dpad-btn ${cls}`,
      type: 'button',
      testId,
      ariaLabel: label,
      text: label.slice(0, 1)
    });

    const press = (ev: Event): void => {
      ev.preventDefault();
      if (!activeDirs.has(dir)) {
        activeDirs.add(dir);
        btn.classList.add('active');
        callbacks.onDirectionChange(dir, true);
      }
    };
    const release = (ev: Event): void => {
      ev.preventDefault();
      if (activeDirs.has(dir)) {
        activeDirs.delete(dir);
        btn.classList.remove('active');
        callbacks.onDirectionChange(dir, false);
      }
    };

    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
    cleanups.push(() => {
      btn.removeEventListener('pointerdown', press);
      btn.removeEventListener('pointerup', release);
      btn.removeEventListener('pointercancel', release);
      btn.removeEventListener('pointerleave', release);
    });
    return btn;
  }

  const up = bindDirBtn('up', 'Up', 'touch-dpad-up', 'touch-dpad-up');
  const left = bindDirBtn('left', 'Left', 'touch-dpad-left', 'touch-dpad-left');
  const right = bindDirBtn('right', 'Right', 'touch-dpad-right', 'touch-dpad-right');
  const down = bindDirBtn('down', 'Down', 'touch-dpad-down', 'touch-dpad-down');

  const dpad = el('div', { className: 'touch-dpad', role: 'group', ariaLabel: 'Movement controls' }, [
    up,
    left,
    right,
    down
  ]);

  const actionBtn = el('button', {
    className: 'touch-action-btn',
    type: 'button',
    testId: 'touch-action',
    ariaLabel: 'Interact or Action',
    text: 'ACT'
  });

  let actionHeld = false;
  let inMinigame = false;
  let suppressNextClick = false;
  let suppressTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  const clearSuppressTimer = (): void => {
    if (suppressTimer !== null) {
      globalThis.clearTimeout(suppressTimer);
      suppressTimer = null;
    }
  };

  const releaseActionIfHeld = (): void => {
    actionBtn.classList.remove('active');
    if (actionHeld) {
      actionHeld = false;
      callbacks.onActionRelease();
    }
  };

  const onActDown = (ev: Event): void => {
    ev.preventDefault();
    clearSuppressTimer();
    suppressNextClick = true;
    actionHeld = true;
    actionBtn.classList.add('active');
    callbacks.onActionPress();
  };
  const onActUp = (ev: Event): void => {
    ev.preventDefault();
    releaseActionIfHeld();
    if (suppressNextClick) {
      clearSuppressTimer();
      suppressTimer = globalThis.setTimeout(() => {
        suppressTimer = null;
        suppressNextClick = false;
      }, 0);
    }
  };
  const onActCancel = (ev: Event): void => {
    ev.preventDefault();
    clearSuppressTimer();
    suppressNextClick = false;
    releaseActionIfHeld();
  };
  const onActClick = (): void => {
    if (suppressNextClick) {
      clearSuppressTimer();
      suppressNextClick = false;
      return;
    }
    callbacks.onActionPress();
    callbacks.onActionRelease();
  };
  actionBtn.addEventListener('pointerdown', onActDown);
  actionBtn.addEventListener('pointerup', onActUp);
  actionBtn.addEventListener('pointercancel', onActCancel);
  actionBtn.addEventListener('pointerleave', onActCancel);
  actionBtn.addEventListener('click', onActClick);
  cleanups.push(() => {
    actionBtn.removeEventListener('pointerdown', onActDown);
    actionBtn.removeEventListener('pointerup', onActUp);
    actionBtn.removeEventListener('pointercancel', onActCancel);
    actionBtn.removeEventListener('pointerleave', onActCancel);
    actionBtn.removeEventListener('click', onActClick);
  });

  const root = el('div', { className: 'touch-controls', ariaLabel: 'Touch controls' }, [dpad, actionBtn]);

  function syncTouchMode(): void {
    if (isTouchViewport()) {
      root.classList.remove('auto-hidden');
    } else {
      root.classList.add('auto-hidden');
    }
  }

  syncTouchMode();

  return {
    element: root,
    setVisible(visible: boolean): void {
      root.style.display = visible ? 'flex' : 'none';
      if (!visible) {
        for (const dir of Array.from(activeDirs)) {
          activeDirs.delete(dir);
          callbacks.onDirectionChange(dir, false);
        }
        up.classList.remove('active');
        down.classList.remove('active');
        left.classList.remove('active');
        right.classList.remove('active');
        clearSuppressTimer();
        suppressNextClick = false;
        releaseActionIfHeld();
      }
    },
    setMinigameMode(active: boolean): void {
      if (inMinigame && !active) {
        clearSuppressTimer();
        suppressNextClick = false;
        releaseActionIfHeld();
      }
      inMinigame = active;
      root.classList.toggle('in-minigame', active);
    },
    syncTouchMode,
    destroy(): void {
      clearSuppressTimer();
      suppressNextClick = false;
      for (const dir of Array.from(activeDirs)) {
        activeDirs.delete(dir);
        callbacks.onDirectionChange(dir, false);
      }
      up.classList.remove('active');
      down.classList.remove('active');
      left.classList.remove('active');
      right.classList.remove('active');
      releaseActionIfHeld();
      for (const fn of cleanups) fn();
    }
  };
}
