import { formatClock, getDayName } from '../engine/index';
import type { ContentRegistry, GameState } from '../engine/types';
import { SVG_NAMESPACE } from '../render/index';
import { clear, el, formatSafeNumber, svgIcon } from './dom';

export type DrawerSlug =
  | 'quests'
  | 'skills'
  | 'map'
  | 'wardrobe'
  | 'dex'
  | 'achievements'
  | 'inventory'
  | 'saves'
  | 'settings';

export interface HudCallbacks {
  onOpenDrawer(slug: DrawerSlug, trigger: HTMLElement): void;
  onPause(trigger: HTMLElement): void;
  onInteract(): void;
  onSwitchSibling(): void;
}

export interface HudView {
  readonly element: HTMLElement;
  readonly interactButton: HTMLButtonElement;
  readonly minimapWrap: HTMLElement;
  update(state: GameState, content: ContentRegistry, scBalance: number, interactLabel: string | null): void;
  updateBalance(scBalance: number): void;
  setVisible(visible: boolean, showMinimap?: boolean, showNav?: boolean): void;
}

export function createHud(callbacks: HudCallbacks): HudView {
  const statsGroup = el('div', { className: 'hud-group', ariaLabel: 'Player stats' });
  const navGroup = el('nav', { className: 'hud-nav', ariaLabel: 'Game panels' });
  const buffsRow = el('div', { className: 'hud-buffs', ariaLabel: 'Active buffs' });

  const makeNavBtn = (
    testId: string,
    label: string,
    ariaLabel: string,
    icon: Parameters<typeof svgIcon>[0],
    onClick: (btn: HTMLButtonElement) => void
  ): HTMLButtonElement => {
    const btn = el('button', {
      type: 'button',
      className: 'hud-nav-btn',
      testId,
      ariaLabel,
      on: {
        click: () => onClick(btn)
      }
    }, [svgIcon(icon, 14), el('span', { text: label })]);
    return btn;
  };

  const navButtons: HTMLButtonElement[] = [
    makeNavBtn('hud-btn-quests', 'Quests', 'Open Quests', 'star', (b) => callbacks.onOpenDrawer('quests', b)),
    makeNavBtn('hud-btn-skills', 'Skills', 'Open Skills', 'sparkle', (b) => callbacks.onOpenDrawer('skills', b)),
    makeNavBtn('hud-btn-map', 'Map', 'Open World Map', 'map_pin', (b) => callbacks.onOpenDrawer('map', b)),
    makeNavBtn('hud-btn-wardrobe', 'Wardrobe', 'Open Wardrobe & Shani Coins Shop', 'crown', (b) => callbacks.onOpenDrawer('wardrobe', b)),
    makeNavBtn('hud-btn-inventory', 'Bag', 'Open Inventory', 'backpack', (b) => callbacks.onOpenDrawer('inventory', b)),
    makeNavBtn('hud-btn-dex', 'Dex', 'Open Cast, Bestiary & Postcards', 'postcard', (b) => callbacks.onOpenDrawer('dex', b)),
    makeNavBtn('hud-btn-achievements', 'Badges', 'Open Achievements', 'trophy', (b) => callbacks.onOpenDrawer('achievements', b)),
    makeNavBtn('hud-btn-saves', 'Saves', 'Open Save Slots', 'shield', (b) => callbacks.onOpenDrawer('saves', b)),
    makeNavBtn('hud-btn-settings', 'Audio', 'Open Audio Settings', 'sound_on', (b) => callbacks.onOpenDrawer('settings', b)),
    makeNavBtn('hud-btn-pause', 'Pause', 'Pause Game', 'pause', (b) => callbacks.onPause(b))
  ];
  for (const b of navButtons) navGroup.appendChild(b);

  const topRow = el('div', { className: 'hud-row' }, [statsGroup, navGroup]);
  const root = el('header', { className: 'hud-shell', testId: 'hud', role: 'banner' }, [topRow, buffsRow]);

  const interactButton = el('button', {
    type: 'button',
    className: 'interact-prompt-btn',
    testId: 'interact-prompt',
    ariaLabel: 'Interact',
    style: { display: 'none' },
    on: {
      click: () => callbacks.onInteract()
    }
  });

  const minimapSvg = document.createElementNS(SVG_NAMESPACE, 'svg');
  minimapSvg.setAttribute('viewBox', '0 0 180 120');
  minimapSvg.setAttribute('class', 'minimap-svg');
  minimapSvg.setAttribute('aria-hidden', 'true');
  const minimapWrap = el('div', {
    className: 'minimap-wrap',
    ariaLabel: 'District minimap',
    on: {
      click: () => callbacks.onOpenDrawer('map', navButtons[2]!)
    }
  }, [minimapSvg]);

  let lastDistrictId = '';
  let lastMinimapKey = '';
  let lastStatsKey = '';
  let lastBuffsKey = '';
  let scStatTextNode: Text | null = null;

  interactButton.hidden = true;
  interactButton.setAttribute('inert', '');

  function setInteractPrompt(interactLabel: string | null): void {
    if (interactLabel) {
      interactButton.hidden = false;
      interactButton.removeAttribute('inert');
      interactButton.textContent = interactLabel;
      interactButton.setAttribute('aria-label', interactLabel);
      interactButton.style.display = 'inline-flex';
    } else {
      interactButton.hidden = true;
      interactButton.setAttribute('inert', '');
      interactButton.style.display = 'none';
    }
  }

  function updateBalance(scBalance: number): void {
    if (scStatTextNode) {
      scStatTextNode.nodeValue = `${formatSafeNumber(scBalance)} SC`;
    }
  }

  function update(
    state: GameState,
    content: ContentRegistry,
    scBalance: number,
    interactLabel: string | null
  ): void {
    const districtDef = content.districts[state.district];
    const sibLabel = state.activeSibling === 'asher' ? 'Asher' : 'Elliot';
    const otherSibLabel = state.activeSibling === 'asher' ? 'Elliot' : 'Asher';
    const distShort = districtDef
      ? (districtDef.name.split(' ')[0] ?? state.district).replace(/[,;:]+$/, '')
      : state.district;
    const statsKey = `${state.activeSibling}|${state.level}|${state.day}|${state.clockMinutes}|${distShort}|${Math.round(state.energy)}|${Math.round(state.maxEnergy)}|${Math.round(state.fun)}|${Math.round(state.intel)}|${Math.round(state.strength)}|${Math.round(state.crafting)}|${Math.round(state.dollars)}|${Math.round(scBalance)}`;

    if (statsKey !== lastStatsKey) {
      lastStatsKey = statsKey;
      clear(statsGroup);
      const sibBtn = el('button', {
        type: 'button',
        className: `hud-sibling-chip ${state.activeSibling === 'asher' ? 'hud-sibling-asher' : 'hud-sibling-elliot'}`,
        ariaLabel: `Active sibling ${sibLabel}. Click to switch to ${otherSibLabel}.`,
        style: { minHeight: '34px', minWidth: '58px', padding: '2px 7px', fontSize: '0.76rem' },
        on: { click: () => callbacks.onSwitchSibling() }
      }, [sibLabel, ` L${formatSafeNumber(state.level, 1)}`]);

      statsGroup.appendChild(sibBtn);
      statsGroup.appendChild(
        el('span', { className: 'hud-stat', title: 'Day and Clock' }, [
          svgIcon('clock', 13, '#93c5fd'),
          `D${formatSafeNumber(state.day, 1)} ${getDayName(state.day).slice(0, 3)} ${formatClock(state.clockMinutes)}`
        ])
      );
      statsGroup.appendChild(
        el('span', { className: 'hud-stat', title: 'Current District' }, [
          svgIcon('map_pin', 13, '#fcd34d'),
          distShort
        ])
      );
      statsGroup.appendChild(
        el('span', { className: 'hud-stat', title: 'Energy' }, [
          svgIcon('energy', 13, '#facc15'),
          `Energy ${formatSafeNumber(state.energy)}/${formatSafeNumber(state.maxEnergy, 100)}`
        ])
      );
      statsGroup.appendChild(
        el('span', { className: 'hud-stat', title: 'Fun' }, [
          svgIcon('fun', 13, '#c4b5fd'),
          `Fun ${formatSafeNumber(state.fun)}`
        ])
      );
      statsGroup.appendChild(
        el('span', { className: 'hud-stat', title: 'Intel / Strength / Crafting' }, [
          `Int:${formatSafeNumber(state.intel)} Str:${formatSafeNumber(state.strength)} Craft:${formatSafeNumber(state.crafting)}`
        ])
      );
      statsGroup.appendChild(
        el('span', { className: 'hud-stat hud-stat-dollars', title: 'Dollars' }, [
          svgIcon('dollar', 13, '#4ade80'),
          `$${formatSafeNumber(state.dollars)}`
        ])
      );
      scStatTextNode = document.createTextNode(`${formatSafeNumber(scBalance)} SC`);
      statsGroup.appendChild(
        el('span', { className: 'hud-stat hud-stat-sc', testId: 'hud-sc-stat', title: 'Shani Coins (Cosmetics Only)' }, [
          svgIcon('shani_coin', 13, '#fde047'),
          scStatTextNode
        ])
      );
    }

    // Buffs
    const buffsKey = `${state.companion?.name ?? ''}:${Math.round(state.companion?.remainingMinutes ?? 0)}|${Math.round(state.buffs.dumplingTimer)}|${state.buffs.hasBentoBonus ? 1 : 0}|${state.buffs.saltPepperBonus ? 1 : 0}|${state.treehouse.stage}`;
    if (buffsKey !== lastBuffsKey) {
      lastBuffsKey = buffsKey;
      clear(buffsRow);
      if (state.companion) {
        buffsRow.appendChild(
          el('span', { className: 'buff-badge', text: `Buddy: ${state.companion.name} (${formatSafeNumber(state.companion.remainingMinutes)}m)` })
        );
      }
      if (state.buffs.dumplingTimer > 0) {
        buffsRow.appendChild(el('span', { className: 'buff-badge', text: `Dumpling +50% (${formatSafeNumber(state.buffs.dumplingTimer)}m)` }));
      }
      if (state.buffs.hasBentoBonus) {
        buffsRow.appendChild(el('span', { className: 'buff-badge', text: 'Bento Focus +15%' }));
      }
      if (state.buffs.saltPepperBonus) {
        buffsRow.appendChild(el('span', { className: 'buff-badge', text: 'S&P Alfredo Bonus' }));
      }
      if (state.treehouse.stage > 0) {
        buffsRow.appendChild(el('span', { className: 'buff-badge', text: `Treehouse Stg ${formatSafeNumber(state.treehouse.stage)}/10` }));
      }
    }

    // Interact prompt
    setInteractPrompt(interactLabel);

    // Minimap SVG update (zero canvas leaks!)
    const px = Math.max(0, Math.min(180, (Number.isFinite(state.x) ? state.x : 0) / 10));
    const py = Math.max(0, Math.min(120, (Number.isFinite(state.y) ? state.y : 0) / 10));
    const mapKey = `${state.district}:${Math.round(px)}:${Math.round(py)}`;
    if (districtDef && mapKey !== lastMinimapKey) {
      lastMinimapKey = mapKey;
      if (state.district !== lastDistrictId) {
        lastDistrictId = state.district;
      }
      while (minimapSvg.firstChild) minimapSvg.removeChild(minimapSvg.firstChild);
      for (const z of districtDef.zones) {
        const rect = document.createElementNS(SVG_NAMESPACE, 'rect');
        rect.setAttribute('x', String(z.bounds.x / 10));
        rect.setAttribute('y', String(z.bounds.y / 10));
        rect.setAttribute('width', String(z.bounds.w / 10));
        rect.setAttribute('height', String(z.bounds.h / 10));
        rect.setAttribute('rx', '2');
        rect.setAttribute('fill', z.color ?? '#3b82f6');
        rect.setAttribute('opacity', '0.78');
        minimapSvg.appendChild(rect);
      }
      for (const ex of districtDef.exits) {
        const rect = document.createElementNS(SVG_NAMESPACE, 'rect');
        rect.setAttribute('x', String(ex.bounds.x / 10));
        rect.setAttribute('y', String(ex.bounds.y / 10));
        rect.setAttribute('width', String(Math.max(3, ex.bounds.w / 10)));
        rect.setAttribute('height', String(Math.max(3, ex.bounds.h / 10)));
        rect.setAttribute('fill', '#facc15');
        minimapSvg.appendChild(rect);
      }
      const dot = document.createElementNS(SVG_NAMESPACE, 'circle');
      dot.setAttribute('cx', String(px));
      dot.setAttribute('cy', String(py));
      dot.setAttribute('r', '4');
      dot.setAttribute('fill', state.activeSibling === 'asher' ? '#60a5fa' : '#f87171');
      dot.setAttribute('stroke', '#ffffff');
      dot.setAttribute('stroke-width', '1.4');
      minimapSvg.appendChild(dot);
    }
  }

  function setVisible(visible: boolean, showMinimap = visible, showNav = visible): void {
    root.style.display = visible ? 'flex' : 'none';
    minimapWrap.style.display = showMinimap ? '' : 'none';
    navGroup.style.display = showNav ? '' : 'none';
    if (!visible) {
      setInteractPrompt(null);
    }
  }

  return {
    element: root,
    interactButton,
    minimapWrap,
    update,
    updateBalance,
    setVisible
  };
}
