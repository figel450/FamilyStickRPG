import { ALLY_ASSIST_DEFS, ITEMS, MOVES, STATUS_FLAVOR_LABELS } from '../content/index';
import type { BattleActionInput, BattleState, GameState, TimingRating } from '../engine/types';
import { el, formatSafeNumber, svgIcon } from './dom';

export interface BattleUiCallbacks {
  state: GameState;
  battle: BattleState;
  timingPos: number; // 0..1
  turnLocked: boolean;
  subMenu: 'none' | 'item' | 'ally';
  onSetSubMenu(menu: 'none' | 'item' | 'ally'): void;
  onAction(action: BattleActionInput): void;
  onFinishBattle(): void;
  onRetryBattle(enemyId: string): void;
  onLaunchMinigameHook(minigameId: string): void;
}

export function getTimingRating(pos: number): TimingRating {
  const safe = Number.isFinite(pos) ? pos : 0.5;
  const dist = Math.abs(safe - 0.5);
  if (dist <= 0.1) return 'perfect';
  if (dist <= 0.35) return 'good';
  return 'miss';
}

export function renderBattleUi(cb: BattleUiCallbacks): HTMLElement {
  const b = cb.battle;
  const s = cb.state;
  const pHp = Math.max(0, Math.round(b.player.hp));
  const pMax = Math.max(1, Math.round(b.player.maxHp));
  const eHp = Math.max(0, Math.round(b.enemy.hp));
  const eMax = Math.max(1, Math.round(b.enemy.maxHp));
  const otherSib = b.activeSibling === 'asher' ? 'elliot' : 'asher';
  const otherSibName = otherSib === 'asher' ? 'Asher' : 'Elliot';

  const statusChips = (statuses: BattleState['player']['statuses']): HTMLElement =>
    el('div', { className: 'status-row' }, statuses.map((st) => {
      const info = STATUS_FLAVOR_LABELS[st.id];
      return el('span', {
        className: 'status-pill',
        title: info ? info.description : st.id,
        text: `${info ? info.shortTag : st.id.toUpperCase()} ${st.turns}t`
      });
    }));

  const playerCard = el('div', { className: 'battle-card' }, [
    el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontWeight: '800', fontSize: '0.9rem' } }, [
      el('span', { text: `${b.activeSibling === 'asher' ? 'Asher' : 'Elliot'} (Bench: ${otherSibName})` }),
      el('span', { text: `HP ${pHp}/${pMax}` })
    ]),
    el('div', { className: 'hp-bar' }, [
      el('div', { className: 'hp-fill', style: { width: `${Math.min(100, Math.max(0, (pHp / pMax) * 100))}%` } })
    ]),
    el('div', { className: 'tag-row', style: { marginTop: '4px' } }, [
      el('span', { className: 'chip', text: `Energy: ${formatSafeNumber(b.player.energy)}/${formatSafeNumber(b.player.maxEnergy, 100)}` }),
      el('span', { className: 'chip chip-gold', text: `Tag: ${formatSafeNumber(b.tagGauge)}%` }),
      el('span', { className: 'chip', text: `Allies: ${formatSafeNumber(b.allyCharges)}` })
    ]),
    statusChips(b.player.statuses)
  ]);

  const enemyFlavor =
    b.enemyId === 'evil_hamburger_part1'
      ? 'Crash Alert: Couch, TV & Fire Drill!'
      : b.enemyId === 'evil_hamburger_part2'
        ? 'Super Power Juice Surge — Crew Assist Ready!'
        : `Element: ${b.enemy.element.toUpperCase()}`;

  const enemyCard = el('div', { className: 'battle-card' }, [
    el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontWeight: '800', fontSize: '0.9rem' } }, [
      el('span', { text: b.enemyName }),
      el('span', { text: `HP ${eHp}/${eMax}` })
    ]),
    el('div', { className: 'hp-bar' }, [
      el('div', { className: 'hp-fill hp-fill-enemy', style: { width: `${Math.min(100, Math.max(0, (eHp / eMax) * 100))}%` } })
    ]),
    el('div', { className: 'item-card-meta', style: { marginTop: '4px' }, text: enemyFlavor }),
    statusChips(b.enemy.statuses)
  ]);

  const kids: HTMLElement[] = [el('div', { className: 'battle-top-row' }, [playerCard, enemyCard])];

  if (b.pendingCrewCutscene) {
    kids.push(el('div', {
      className: 'ok-banner',
      text: 'The Crew Arrives! Mom, Dad, Rohan, Taj, David, Will, Joey, Brian, Beignet, Kylo & Finn rally around the Treehouse!'
    }));
  }

  if (b.pendingMinigameHook && b.status === 'ongoing') {
    kids.push(el('button', {
      type: 'button',
      className: 'btn-accent',
      ariaLabel: `Launch boss minigame ${b.pendingMinigameHook}`,
      on: { click: () => cb.onLaunchMinigameHook(b.pendingMinigameHook!) }
    }, [svgIcon('siren', 16), `Boss Rescue Event: ${b.pendingMinigameHook.replace(/_/g, ' ')}`]));
  }

  if (b.status === 'ongoing') {
    // Timing bar (optional Space/tap rhythm bonus; move clicks execute immediately!)
    const rating = getTimingRating(cb.timingPos);
    const timingBar = el('div', { className: 'timing-bar-wrap' }, [
      el('span', { className: 'item-card-meta', text: `Timing (${rating.toUpperCase()}):` }),
      el('div', { className: 'timing-track', ariaHidden: true }, [
        el('div', { className: 'timing-sweet-spot' }),
        el('div', { className: 'timing-cursor', style: { left: `${Math.min(98, Math.max(0, cb.timingPos * 100))}%` } })
      ])
    ]);
    kids.push(timingBar);

    const availableMoves = Object.values(MOVES).filter(
      (m) =>
        !m.id.startsWith('enm_') &&
        !m.isTagCombo &&
        m.category !== 'tag_combo' &&
        !m.requiresAlly &&
        (m.character === 'both' || m.character === b.activeSibling)
    );

    const movesGrid = el('div', { className: 'battle-moves-grid' }, availableMoves.map((move) => {
      const canUse = !cb.turnLocked && b.player.energy >= move.energyCost;
      return el('button', {
        type: 'button',
        className: 'btn-primary btn-sm',
        testId: `combat-move-${move.id}`,
        disabled: !canUse,
        ariaLabel: `${move.name} (${move.energyCost} Energy)`,
        style: { flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', padding: '6px 8px' },
        on: {
          click: () => {
            if (!cb.turnLocked) {
              cb.onAction({ kind: 'move', moveId: move.id, timing: getTimingRating(cb.timingPos) });
            }
          }
        }
      }, [
        el('span', { text: move.name, style: { fontSize: '0.82rem', fontWeight: '800' } }),
        el('span', { text: `${move.element.toUpperCase()} • ${move.power} Pow • ${move.energyCost}E`, style: { fontSize: '0.7rem', opacity: '0.88' } })
      ]);
    }));
    kids.push(movesGrid);

    const actionsRow = el('div', { className: 'battle-actions-row' }, [
      el('button', {
        type: 'button',
        className: 'btn-sm',
        testId: 'combat-tag-switch',
        disabled: cb.turnLocked,
        ariaLabel: `Switch to ${otherSibName}`,
        on: {
          click: () => {
            if (!cb.turnLocked) cb.onAction({ kind: 'switch', targetSibling: otherSib });
          }
        }
      }, [`Tag: ${otherSibName}`]),
      el('button', {
        type: 'button',
        className: 'btn-sm',
        disabled: cb.turnLocked,
        ariaLabel: 'Defend',
        on: { click: () => { if (!cb.turnLocked) cb.onAction({ kind: 'defend' }); } }
      }, ['Defend']),
      el('button', {
        type: 'button',
        className: 'btn-sm btn-success',
        disabled: cb.turnLocked,
        ariaLabel: 'Use Item',
        on: { click: () => cb.onSetSubMenu(cb.subMenu === 'item' ? 'none' : 'item') }
      }, ['Item / Heal']),
      el('button', {
        type: 'button',
        className: 'btn-sm btn-accent',
        disabled: cb.turnLocked || b.allyCharges <= 0,
        ariaLabel: 'Call Ally Assist',
        on: { click: () => cb.onSetSubMenu(cb.subMenu === 'ally' ? 'none' : 'ally') }
      }, [`Ally (${b.allyCharges})`]),
      el('button', {
        type: 'button',
        className: 'btn-sm btn-accent',
        disabled: cb.turnLocked || b.tagGauge < 100,
        ariaLabel: 'Sibling Tag Combo',
        on: {
          click: () => {
            if (!cb.turnLocked) cb.onAction({ kind: 'tag_combo', timing: getTimingRating(cb.timingPos) });
          }
        }
      }, ['Tag Combo']),
      el('button', {
        type: 'button',
        className: 'btn-sm btn-ghost',
        disabled: cb.turnLocked || b.isBoss,
        ariaLabel: 'Flee battle',
        on: { click: () => { if (!cb.turnLocked) cb.onAction({ kind: 'flee' }); } }
      }, ['Flee'])
    ]);
    kids.push(actionsRow);

    if (cb.subMenu === 'item') {
      const battleItems = Object.entries(s.inventory.items)
        .filter(([id, qty]) => {
          const def = ITEMS[id];
          return (
            qty > 0 &&
            def &&
            (def.battleHeal || def.battleStatus || def.isPrank || id === 'fd_mango_sticky_rice')
          );
        })
        .map(([id, qty]) => ({ def: ITEMS[id]!, qty }));
      kids.push(
        el('div', { className: 'battle-actions-row' },
          battleItems.length > 0
            ? battleItems.map(({ def, qty }) => {
                const isPrank = Boolean(def.isPrank || def.id === 'fd_mango_sticky_rice');
                return el('button', {
                  type: 'button',
                  className: isPrank ? 'btn-sm btn-accent' : 'btn-sm btn-success',
                  testId: `combat-item-${def.id}`,
                  disabled: cb.turnLocked,
                  ariaLabel: isPrank ? `Throw ${def.name}` : `Use ${def.name}`,
                  on: { click: () => { if (!cb.turnLocked) { cb.onSetSubMenu('none'); cb.onAction({ kind: 'item', itemId: def.id }); } } }
                }, [isPrank ? `Throw ${def.name} (x${qty})` : `${def.name} (x${qty})`]);
              })
            : [el('span', { className: 'item-card-meta', text: 'No battle items in bag right now.' })]
        )
      );
    } else if (cb.subMenu === 'ally') {
      kids.push(
        el('div', { className: 'battle-actions-row' },
          ALLY_ASSIST_DEFS.map((ally) =>
            el('button', {
              type: 'button',
              className: 'btn-sm btn-accent',
              disabled: cb.turnLocked || b.allyCharges <= 0,
              ariaLabel: `Call ${ally.name}`,
              on: { click: () => { if (!cb.turnLocked) { cb.onSetSubMenu('none'); cb.onAction({ kind: 'ally', allyId: ally.id }); } } }
            }, [`${ally.name}`])
          )
        )
      );
    }
  } else if (b.status === 'victory') {
    kids.push(el('div', { className: 'ok-banner' }, [
      el('div', { style: { fontWeight: '800' }, text: `Victory! ${b.outcome?.summary ?? ''}` }),
      el('div', { className: 'item-card-meta', text: `Rewards: $${b.outcome?.rewardDollars ?? 0}, +${b.outcome?.rewardXp ?? 0} XP, +${b.outcome?.rewardFun ?? 0} Fun` })
    ]));
    kids.push(el('button', {
      type: 'button',
      className: 'btn-success',
      ariaLabel: 'Continue after victory',
      on: { click: () => cb.onFinishBattle() }
    }, ['Continue']));
  } else if (b.status === 'defeat') {
    // Strictly free retry — ZERO paid revives!
    kids.push(el('div', { className: 'alert-banner' }, [
      el('div', { style: { fontWeight: '800' }, text: 'Knockout — Free Retry!' }),
      el('div', { text: 'No Shani Coins needed! Family Stick RPG never charges for revives.' })
    ]));
    kids.push(el('div', { className: 'battle-actions-row' }, [
      el('button', {
        type: 'button',
        className: 'btn-primary',
        ariaLabel: 'Retry battle for free',
        on: { click: () => cb.onRetryBattle(b.enemyId) }
      }, ['Retry Battle (Free)']),
      el('button', {
        type: 'button',
        className: 'btn-ghost',
        ariaLabel: 'Return to map',
        on: { click: () => cb.onFinishBattle() }
      }, ['Return to Map'])
    ]));
  } else {
    kids.push(el('button', {
      type: 'button',
      className: 'btn-ghost',
      ariaLabel: 'Return to map',
      on: { click: () => cb.onFinishBattle() }
    }, ['Back to Town']));
  }

  const logLines = b.log.slice(-6).map((entry) => {
    const dmgVal = entry.damage?.finalDamage;
    const dmgText = typeof dmgVal === 'number' && Number.isFinite(dmgVal) && dmgVal > 0 ? ` (${Math.round(dmgVal)} dmg)` : '';
    return el('div', { text: `${entry.message}${dmgText}` });
  });
  kids.push(el('div', { className: 'battle-log', role: 'log', ariaLabel: 'Battle log' }, logLines));

  return el('section', {
    className: 'battle-overlay',
    testId: 'battle-ui',
    role: 'region',
    ariaLabel: 'Battle controls'
  }, [el('div', { className: 'battle-panel' }, kids)]);
}
