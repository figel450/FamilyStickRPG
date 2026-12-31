import { WRAPPED_TITLES } from '../content/index';
import type { CharacterId, GameState, MutatorId } from '../engine/types';
import { el, formatSafeNumber, sanitizeDisplayText, svgIcon } from './dom';

const MUTATOR_DEFS: ReadonlyArray<{ id: MutatorId; label: string; desc: string }> = [
  { id: 'hard_bosses', label: 'Spicy Bosses', desc: 'Bosses hit harder and bring extra flair.' },
  { id: 'speedrun_20_days', label: 'Speedrun 20 Days', desc: 'Complete the campaign inside 20 days.' },
  { id: 'cheap_mystery_roll', label: 'Cheap Mystery Roll', desc: 'Lower price, same cheddar-or-onion gamble!' },
  { id: 'iron_stomach', label: 'Iron Stomach', desc: 'Softer penalties from surprise food pranks.' },
  { id: 'legacy_500_gates', label: 'Legacy $500 Treehouse', desc: 'Classic v1 throwback $500 milestone vibe.' }
];

export interface TitleScreenCallbacks {
  hasAutosave: boolean;
  onStart(character: CharacterId): void;
  onContinue(): void;
  onOpenSettings(): void;
  onOpenSaves(): void;
}

export function renderTitleScreen(cb: TitleScreenCallbacks): HTMLElement {
  const heading = el('h1', { className: 'title-heading', text: 'Family Stick RPG: Treehouse Legends' });
  const sub = el('p', {
    className: 'title-sub',
    text: '5-Act Marietta adventure • 12 minigames • Turn-based sibling battles • Cosmetics-only Shani Coins!'
  });

  const asherBtn = el('button', {
    type: 'button',
    className: 'sibling-btn btn-primary',
    testId: 'start-asher',
    ariaLabel: 'Play as Asher',
    on: { click: () => cb.onStart('asher') }
  }, [
    el('span', { text: 'Play as Asher', style: { fontSize: '1.05rem', fontWeight: '800' } }),
    el('span', { text: 'Blue • Comeback Champion • -3.5° Tilt', style: { fontSize: '0.76rem', opacity: '0.9' } })
  ]);

  const elliotBtn = el('button', {
    type: 'button',
    className: 'sibling-btn btn-danger',
    testId: 'start-elliot',
    ariaLabel: 'Play as Elliot',
    on: { click: () => cb.onStart('elliot') }
  }, [
    el('span', { text: 'Play as Elliot', style: { fontSize: '1.05rem', fontWeight: '800' } }),
    el('span', { text: 'Red • Maker & Tech • 0.0° Level', style: { fontSize: '0.76rem', opacity: '0.9' } })
  ]);

  const row = el('div', { className: 'sibling-pick-grid' }, [asherBtn, elliotBtn]);

  const utilRow = el('div', {
    style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px' }
  });
  if (cb.hasAutosave) {
    utilRow.appendChild(
      el('button', {
        type: 'button',
        className: 'btn-success',
        testId: 'btn-continue',
        ariaLabel: 'Continue autosaved game',
        on: { click: () => cb.onContinue() }
      }, [svgIcon('shield', 15), 'Continue Autosave'])
    );
  }
  utilRow.appendChild(
    el('button', {
      type: 'button',
      className: 'btn-ghost',
      testId: 'btn-saves',
      ariaLabel: 'Load saved game',
      on: { click: () => cb.onOpenSaves() }
    }, [svgIcon('backpack', 15), 'Saves'])
  );
  utilRow.appendChild(
    el('button', {
      type: 'button',
      className: 'btn-ghost',
      testId: 'btn-settings',
      ariaLabel: 'Audio settings',
      on: { click: () => cb.onOpenSettings() }
    }, [svgIcon('sound_on', 15), 'Settings'])
  );

  const card = el('div', { className: 'panel-card panel-card-narrow title-card' }, [
    heading,
    sub,
    row,
    utilRow,
    el('p', {
      className: 'item-card-meta',
      text: 'Pure local save & Shenanigans SDK ready. Zero pay-to-win — Shani Coins are strictly cosmetics only!'
    })
  ]);

  return el('div', {
    className: 'backdrop-layer screen-backdrop',
    testId: 'title-screen',
    role: 'region',
    ariaLabel: 'Title screen'
  }, [card]);
}

export interface PauseScreenCallbacks {
  onResume(): void;
  onHelp(): void;
  onSettings(): void;
  onSaves(): void;
  onReturnToTitle(): void;
}

export function renderPauseScreen(cb: PauseScreenCallbacks): HTMLElement {
  const body = el('div', { className: 'panel-body' }, [
    el('button', { type: 'button', className: 'btn-primary', ariaLabel: 'Resume game', on: { click: () => cb.onResume() } }, ['Resume']),
    el('button', { type: 'button', ariaLabel: 'Open Help guide', on: { click: () => cb.onHelp() } }, ['Help']),
    el('button', { type: 'button', ariaLabel: 'Open Settings', on: { click: () => cb.onSettings() } }, ['Settings']),
    el('button', { type: 'button', ariaLabel: 'Open Save Slots', on: { click: () => cb.onSaves() } }, ['Save / Load']),
    el('button', { type: 'button', className: 'btn-danger', ariaLabel: 'Return to Title', on: { click: () => cb.onReturnToTitle() } }, ['Return to Title'])
  ]);

  const card = el('div', {
    className: 'panel-card panel-card-narrow',
    role: 'dialog',
    ariaModal: true,
    ariaLabel: 'Pause menu'
  }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', text: 'Game Paused' })
    ]),
    body
  ]);

  return el('div', {
    className: 'backdrop-layer screen-backdrop',
    testId: 'pause-drawer'
  }, [card]);
}

export interface SettingsDrawerCallbacks {
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  onMusicChange(val: number): void;
  onSfxChange(val: number): void;
  onToggleMute(): void;
  onClose(): void;
}

export function renderSettingsDrawer(cb: SettingsDrawerCallbacks): HTMLElement {
  const musicLabel = el('span', { className: 'item-card-meta', text: `Music Volume: ${Math.round(cb.musicVolume * 100)}%` });
  const musicSlider = el('input', {
    type: 'range',
    min: '0',
    max: '1',
    step: '0.05',
    value: String(cb.musicVolume),
    testId: 'audio-music-slider',
    ariaLabel: 'Music volume',
    on: {
      input: (ev) => {
        const val = Number((ev.target as HTMLInputElement).value);
        if (Number.isFinite(val)) {
          musicLabel.textContent = `Music Volume: ${Math.round(val * 100)}%`;
          cb.onMusicChange(val);
        }
      }
    }
  });

  const sfxLabel = el('span', { className: 'item-card-meta', text: `SFX Volume: ${Math.round(cb.sfxVolume * 100)}%` });
  const sfxSlider = el('input', {
    type: 'range',
    min: '0',
    max: '1',
    step: '0.05',
    value: String(cb.sfxVolume),
    testId: 'audio-sfx-slider',
    ariaLabel: 'Sound effects volume',
    on: {
      input: (ev) => {
        const val = Number((ev.target as HTMLInputElement).value);
        if (Number.isFinite(val)) {
          sfxLabel.textContent = `SFX Volume: ${Math.round(val * 100)}%`;
          cb.onSfxChange(val);
        }
      }
    }
  });

  const muteBtn = el('button', {
    type: 'button',
    className: cb.muted ? 'btn-danger' : 'btn-primary',
    testId: 'audio-mute-toggle',
    ariaPressed: cb.muted,
    ariaLabel: cb.muted ? 'Unmute audio' : 'Mute audio',
    on: {
      click: () => {
        cb.onToggleMute();
      }
    }
  }, [svgIcon(cb.muted ? 'sound_off' : 'sound_on', 16), cb.muted ? 'Audio Muted' : 'Audio On']);

  const body = el('div', { className: 'panel-body' }, [
    el('div', { className: 'field-row' }, [musicLabel, musicSlider]),
    el('div', { className: 'field-row' }, [sfxLabel, sfxSlider]),
    el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } }, [
      el('span', { text: 'Master Mute' }),
      muteBtn
    ]),
    el('p', { className: 'item-card-meta', text: 'Audio unlocks automatically on first tap or keypress. Synced with Shenanigans host audio toggle.' })
  ]);

  const card = el('div', {
    className: 'panel-card panel-card-narrow',
    role: 'dialog',
    ariaModal: true,
    ariaLabel: 'Settings'
  }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', text: 'Audio & Settings' }),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close settings', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    body
  ]);

  return el('div', {
    className: 'backdrop-layer',
    testId: 'settings-drawer'
  }, [card]);
}

export interface GameOverScreenCallbacks {
  reason?: string;
  day: number;
  level: number;
  onRetry(): void;
  onReturnToTitle(): void;
}

export function renderGameOverScreen(cb: GameOverScreenCallbacks): HTMLElement {
  const card = el('div', {
    className: 'panel-card panel-card-narrow',
    role: 'dialog',
    ariaModal: true,
    ariaLabel: 'Game over free retry'
  }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', text: 'Time for a Free Retry!' })
    ]),
    el('div', { className: 'panel-body' }, [
      el('p', {
        className: 'dialog-text',
        text: cb.reason || 'Whoa — long day! Good news: retrying in Family Stick RPG is always 100% free (zero paid revives).'
      }),
      el('div', { className: 'tag-row' }, [
        el('span', { className: 'chip', text: `Day ${formatSafeNumber(cb.day, 1)}` }),
        el('span', { className: 'chip', text: `Level ${formatSafeNumber(cb.level, 1)}` })
      ]),
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } }, [
        el('button', { type: 'button', className: 'btn-primary', ariaLabel: 'Retry for free', on: { click: () => cb.onRetry() } }, ['Retry Free']),
        el('button', { type: 'button', className: 'btn-ghost', ariaLabel: 'Return to Title', on: { click: () => cb.onReturnToTitle() } }, ['Return to Title'])
      ])
    ])
  ]);

  return el('div', {
    className: 'backdrop-layer screen-backdrop',
    testId: 'gameover-screen'
  }, [card]);
}

export interface WrappedScreenCallbacks {
  state: GameState;
  scBalance: number;
  initials: string;
  selectedMutators: readonly MutatorId[];
  onInitialsChange(val: string): void;
  onToggleMutator(id: MutatorId, checked: boolean): void;
  onStartNgPlus(): void;
  onReturnToTitle(): void;
}

export function renderWrappedScreen(cb: WrappedScreenCallbacks): HTMLElement {
  const s = cb.state;
  const h = s.statsHistory;
  const safeInitials = sanitizeDisplayText(cb.initials || (s.activeSibling === 'asher' ? 'ASH' : 'ELL'), 24);
  const previewBadge = el('span', {
    className: 'chip chip-gold',
    text: safeInitials || 'FAM'
  });

  const initialsInput = el('input', {
    type: 'text',
    id: 'wrapped-initials-input',
    value: cb.initials,
    maxLength: 24,
    placeholder: 'Type family initials or nickname',
    testId: 'wrapped-initials',
    ariaLabel: 'Family Wrapped initials',
    on: {
      input: (ev) => {
        const val = sanitizeDisplayText((ev.target as HTMLInputElement).value, 24);
        previewBadge.textContent = val || 'FAM';
        cb.onInitialsChange(val);
      }
    }
  });

  const statItems: Array<[string, string]> = [
    ['Character', s.activeSibling === 'asher' ? 'Asher' : 'Elliot'],
    ['Days Played', `${formatSafeNumber(s.day, 1)} / ${formatSafeNumber(s.daysLimit, 30)}`],
    ['Level', formatSafeNumber(s.level, 1)],
    ['Treehouse Stage', `${formatSafeNumber(s.treehouse.stage, 0)} / 10`],
    ['3D Prints Done', formatSafeNumber(s.printsCompleted.length, 0)],
    ['Food Spots Rated', formatSafeNumber(s.foodRatings.length, 0)],
    ['Minigames Cleared', formatSafeNumber(s.completedMinigames.length, 0)],
    ['Collectibles', formatSafeNumber(s.collectibles.length, 0)],
    ['Achievements', formatSafeNumber(s.achievements.length, 0)],
    ['Battles Won', formatSafeNumber(h.totalBattlesWon, 0)],
    ['Dollars Saved', `$${formatSafeNumber(s.dollars, 0)}`],
    ['Shani Coins', `${formatSafeNumber(cb.scBalance, 0)} SC`],
    ['NG+ Cycle', formatSafeNumber(s.ngPlusLevel, 0)]
  ];

  const statsGrid = el('div', { className: 'card-grid' }, statItems.map(([k, v]) =>
    el('div', { className: 'item-card' }, [
      el('div', { className: 'item-card-meta', text: k }),
      el('div', {
        className: k === 'Shani Coins' ? 'item-card-title wrapped-sc-value' : 'item-card-title',
        text: v
      })
    ])
  ));

  const titlesRow = el('div', { className: 'tag-row' }, WRAPPED_TITLES.map((t) =>
    el('span', { className: 'chip chip-gold', text: t })
  ));

  const mutatorList = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
    MUTATOR_DEFS.map((m) =>
      el('label', { className: 'checkbox-row' }, [
        el('input', {
          type: 'checkbox',
          checked: cb.selectedMutators.includes(m.id),
          ariaLabel: m.label,
          on: {
            change: (ev) => cb.onToggleMutator(m.id, (ev.target as HTMLInputElement).checked)
          }
        }),
        el('div', {}, [
          el('div', { className: 'item-card-title', text: m.label }),
          el('div', { className: 'item-card-meta', text: m.desc })
        ])
      ])
    )
  );

  const card = el('div', {
    className: 'panel-card',
    role: 'dialog',
    ariaModal: true,
    ariaLabel: 'Family Wrapped summary'
  }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', text: 'Family Wrapped' }),
      previewBadge
    ]),
    el('div', { className: 'panel-body' }, [
      el('p', {
        className: 'dialog-text',
        text: 'What a year! From Sope Creek mornings to the Shed-Style Treehouse, BurgerPallooza, Fall Creek Falls, and Super Power Juice — your crew made it legendary.'
      }),
      el('div', { className: 'field-row' }, [
        el('label', {
          className: 'item-card-meta',
          htmlFor: 'wrapped-initials-input',
          text: 'Leaderboard / Scrapbook Initials (shown safely as plain text):'
        }),
        initialsInput
      ]),
      titlesRow,
      statsGrid,
      el('h3', { className: 'panel-title', text: 'New Game+ Mutators' }),
      mutatorList
    ]),
    el('div', { className: 'panel-footer' }, [
      el('button', { type: 'button', className: 'btn-ghost', ariaLabel: 'Return to Title', on: { click: () => cb.onReturnToTitle() } }, ['Return to Title']),
      el('button', {
        type: 'button',
        className: 'btn-accent',
        testId: 'btn-ngplus',
        ariaLabel: 'Start New Game+ / Rematch',
        on: { click: () => cb.onStartNgPlus() }
      }, ['Start New Game+ / Rematch'])
    ])
  ]);

  return el('div', {
    className: 'backdrop-layer screen-backdrop',
    testId: 'wrapped-screen'
  }, [card]);
}
