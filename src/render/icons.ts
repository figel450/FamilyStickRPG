import type { CombatElement, StatusEffectId } from '../engine/types';

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
export const SAFE_COLOR_REGEX = /^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|currentColor|none)$/;
export const SAFE_CLASS_REGEX = /^[a-zA-Z0-9_ -]{0,64}$/;

export const CORE_ICON_IDS = [
  'shani_coin',
  'dollar',
  'energy',
  'fun',
  'intel',
  'strength',
  'crafting',
  'heart',
  'star',
  'check',
  'lock',
  'clock',
  'calendar',
  'sun',
  'moon',
  'cloud',
  'rain',
  'flame',
  'snowflake',
  'nail',
  'screw',
  'lumber',
  'filament',
  'printer_3d',
  'treehouse',
  'house',
  'church',
  'school',
  'backpack',
  'cap_backward',
  'burger',
  'sushi',
  'dumpling',
  'bento',
  'taco',
  'slurpee',
  'basketball',
  'baseball',
  'golf_flag',
  'chess_knight',
  'paw',
  'bone_toy',
  'siren',
  'gavel',
  'gamepad',
  'postcard',
  'shield',
  'crown'
] as const;

export const EXTRA_ICON_IDS = [
  'map_pin',
  'trophy',
  'sparkle',
  'sound_on',
  'sound_off',
  'pause',
  'close',
  'arrow_right',
  'chip'
] as const;

export type CoreIconId = (typeof CORE_ICON_IDS)[number];
export type ExtraIconId = (typeof EXTRA_ICON_IDS)[number];
export type IconId = CoreIconId | ExtraIconId;

type IconShape =
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      sw?: number;
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      rx?: number;
      fill?: string;
      stroke?: string;
      sw?: number;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke?: string;
      sw?: number;
    }
  | {
      kind: 'poly';
      points: ReadonlyArray<readonly [number, number]>;
      closed: boolean;
      fill?: string;
      stroke?: string;
      sw?: number;
    }
  | {
      kind: 'arc';
      cx: number;
      cy: number;
      r: number;
      startAngle: number;
      endAngle: number;
      fill?: string;
      stroke?: string;
      sw?: number;
    }
  | {
      kind: 'heart';
      cx: number;
      cy: number;
      s: number;
      fill?: string;
      stroke?: string;
      sw?: number;
    };

interface IconDef {
  readonly defaultColor: string;
  readonly label: string;
  readonly shapes: readonly IconShape[];
}

const INK = '#0f172a';
const PRIMARY = '$PRIMARY$';

const ICON_DEFS: Readonly<Record<IconId, IconDef>> = {
  shani_coin: {
    defaultColor: '#facc15',
    label: 'Shani Coin',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 9.5, fill: PRIMARY, stroke: INK, sw: 1.8 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [9, 5.5],
          [15, 5.5],
          [18.5, 9],
          [18.5, 15],
          [15, 18.5],
          [9, 18.5],
          [5.5, 15],
          [5.5, 9]
        ],
        fill: '#fef08a',
        stroke: '#b45309',
        sw: 1.2
      },
      {
        kind: 'poly',
        closed: false,
        points: [
          [14.2, 8.8],
          [10.2, 8.8],
          [9.8, 11.6],
          [14.2, 12.4],
          [13.8, 15.2],
          [9.8, 15.2]
        ],
        stroke: '#92400e',
        sw: 1.8
      },
      { kind: 'line', x1: 7.4, y1: 6.4, x2: 9.1, y2: 5.2, stroke: '#ffffff', sw: 1.3 }
    ]
  },
  dollar: {
    defaultColor: '#22c55e',
    label: 'Dollar',
    shapes: [
      { kind: 'rect', x: 2.5, y: 6, w: 19, h: 12, rx: 2.5, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'circle', cx: 12, cy: 12, r: 4.1, fill: '#bbf7d0', stroke: '#166534', sw: 1.2 },
      { kind: 'line', x1: 12, y1: 8.6, x2: 12, y2: 15.4, stroke: '#14532d', sw: 1.4 },
      {
        kind: 'poly',
        closed: false,
        points: [
          [13.5, 10],
          [10.6, 10],
          [10.6, 12],
          [13.4, 12],
          [13.4, 14],
          [10.5, 14]
        ],
        stroke: '#14532d',
        sw: 1.2
      }
    ]
  },
  energy: {
    defaultColor: '#fbbf24',
    label: 'Energy',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [13.5, 2.5],
          [5.5, 13],
          [11.2, 13],
          [10, 21.5],
          [18.5, 10.5],
          [12.7, 10.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.7
      },
      { kind: 'line', x1: 12.2, y1: 6.2, x2: 8.8, y2: 11.4, stroke: '#fef9c3', sw: 1.2 }
    ]
  },
  fun: {
    defaultColor: '#a78bfa',
    label: 'Fun',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 9.2, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'circle', cx: 8.7, cy: 9.7, r: 1.3, fill: INK },
      { kind: 'circle', cx: 15.3, cy: 9.7, r: 1.3, fill: INK },
      { kind: 'arc', cx: 12, cy: 12.3, r: 4.8, startAngle: 0.25, endAngle: Math.PI - 0.25, stroke: INK, sw: 1.8 },
      { kind: 'line', x1: 6.3, y1: 12.8, x2: 7.5, y2: 12.8, stroke: '#f472b6', sw: 1.5 },
      { kind: 'line', x1: 16.5, y1: 12.8, x2: 17.7, y2: 12.8, stroke: '#f472b6', sw: 1.5 }
    ]
  },
  intel: {
    defaultColor: '#38bdf8',
    label: 'Intel',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [3.5, 7],
          [12, 8.5],
          [12, 19.5],
          [3.5, 17.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      {
        kind: 'poly',
        closed: true,
        points: [
          [20.5, 7],
          [12, 8.5],
          [12, 19.5],
          [20.5, 17.5]
        ],
        fill: '#e0f2fe',
        stroke: INK,
        sw: 1.6
      },
      { kind: 'circle', cx: 12, cy: 4.2, r: 1.5, fill: '#facc15', stroke: INK, sw: 1 },
      { kind: 'circle', cx: 8.6, cy: 4.8, r: 0.9, fill: '#facc15' },
      { kind: 'circle', cx: 15.4, cy: 4.8, r: 0.9, fill: '#facc15' }
    ]
  },
  strength: {
    defaultColor: '#ef4444',
    label: 'Strength',
    shapes: [
      { kind: 'line', x1: 4.5, y1: 18, x2: 19.5, y2: 6, stroke: INK, sw: 4.2 },
      { kind: 'line', x1: 4.5, y1: 18, x2: 19.5, y2: 6, stroke: '#cbd5e1', sw: 2 },
      { kind: 'rect', x: 3, y: 14.5, w: 4, h: 6, rx: 1.2, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'rect', x: 17, y: 3.5, w: 4, h: 6, rx: 1.2, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 6.2, cy: 16.5, r: 1.1, fill: '#fecaca' },
      { kind: 'circle', cx: 17.8, cy: 7.5, r: 1.1, fill: '#fecaca' }
    ]
  },
  crafting: {
    defaultColor: '#f59e0b',
    label: 'Crafting',
    shapes: [
      { kind: 'line', x1: 5.5, y1: 18.5, x2: 17.5, y2: 6.5, stroke: INK, sw: 4.5 },
      { kind: 'line', x1: 5.5, y1: 18.5, x2: 17.5, y2: 6.5, stroke: '#92400e', sw: 2.3 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [13.5, 4],
          [17, 3.2],
          [20.5, 6.7],
          [18.8, 9.2],
          [16, 7.6],
          [14.2, 6.1]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.5
      },
      { kind: 'line', x1: 18.2, y1: 18.2, x2: 7, y2: 7, stroke: INK, sw: 4 },
      { kind: 'line', x1: 18.2, y1: 18.2, x2: 7, y2: 7, stroke: '#94a3b8', sw: 2 },
      { kind: 'arc', cx: 6.4, cy: 6.4, r: 2.7, startAngle: 0.7, endAngle: 5.5, stroke: INK, sw: 1.8 }
    ]
  },
  heart: {
    defaultColor: '#fb7185',
    label: 'Heart',
    shapes: [
      { kind: 'heart', cx: 12, cy: 12.2, s: 1.0, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'arc', cx: 8.8, cy: 9.2, r: 1.8, startAngle: Math.PI * 1.05, endAngle: Math.PI * 1.7, stroke: '#ffe4e6', sw: 1.3 }
    ]
  },
  star: {
    defaultColor: '#facc15',
    label: 'Star',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 2.6],
          [14.9, 8.6],
          [21.4, 9.5],
          [16.7, 14],
          [17.8, 20.5],
          [12, 17.4],
          [6.2, 20.5],
          [7.3, 14],
          [2.6, 9.5],
          [9.1, 8.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      }
    ]
  },
  check: {
    defaultColor: '#22c55e',
    label: 'Check',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 9.2, fill: '#dcfce7', stroke: PRIMARY, sw: 1.9 },
      {
        kind: 'poly',
        closed: false,
        points: [
          [7.2, 12.2],
          [10.6, 15.6],
          [17.2, 8.6]
        ],
        stroke: '#166534',
        sw: 2.5
      }
    ]
  },
  lock: {
    defaultColor: '#94a3b8',
    label: 'Lock',
    shapes: [
      { kind: 'arc', cx: 12, cy: 9.5, r: 4.1, startAngle: Math.PI, endAngle: Math.PI * 2, stroke: INK, sw: 2.2 },
      { kind: 'rect', x: 5.5, y: 9.8, w: 13, h: 10.7, rx: 2.4, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'circle', cx: 12, cy: 14.3, r: 1.6, fill: INK },
      { kind: 'line', x1: 12, y1: 15.5, x2: 12, y2: 18, stroke: INK, sw: 1.8 }
    ]
  },
  clock: {
    defaultColor: '#38bdf8',
    label: 'Clock',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 9.2, fill: '#f8fafc', stroke: INK, sw: 1.8 },
      { kind: 'circle', cx: 12, cy: 12, r: 7.4, stroke: PRIMARY, sw: 1.3 },
      { kind: 'line', x1: 12, y1: 4.4, x2: 12, y2: 5.8, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 12, y1: 18.2, x2: 12, y2: 19.6, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 4.4, y1: 12, x2: 5.8, y2: 12, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 18.2, y1: 12, x2: 19.6, y2: 12, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 12, y1: 12, x2: 12, y2: 7.2, stroke: INK, sw: 1.9 },
      { kind: 'line', x1: 12, y1: 12, x2: 15.8, y2: 13.6, stroke: '#ef4444', sw: 1.7 }
    ]
  },
  calendar: {
    defaultColor: '#3b82f6',
    label: 'Calendar',
    shapes: [
      { kind: 'rect', x: 3.5, y: 5.5, w: 17, h: 15, rx: 2.2, fill: '#f8fafc', stroke: INK, sw: 1.7 },
      { kind: 'rect', x: 3.5, y: 5.5, w: 17, h: 4.6, rx: 2, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'line', x1: 8, y1: 3.2, x2: 8, y2: 7.2, stroke: INK, sw: 2 },
      { kind: 'line', x1: 16, y1: 3.2, x2: 16, y2: 7.2, stroke: INK, sw: 2 },
      { kind: 'rect', x: 6.5, y: 12.2, w: 3.2, h: 2.6, rx: 0.6, fill: '#93c5fd' },
      { kind: 'rect', x: 11.2, y: 12.2, w: 3.2, h: 2.6, rx: 0.6, fill: '#cbd5e1' },
      { kind: 'rect', x: 6.5, y: 16, w: 3.2, h: 2.6, rx: 0.6, fill: '#cbd5e1' },
      { kind: 'rect', x: 11.2, y: 16, w: 3.2, h: 2.6, rx: 0.6, fill: '#facc15' }
    ]
  },
  sun: {
    defaultColor: '#facc15',
    label: 'Sun',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 4.8, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'line', x1: 12, y1: 2.5, x2: 12, y2: 5.2, stroke: PRIMARY, sw: 2.2 },
      { kind: 'line', x1: 12, y1: 18.8, x2: 12, y2: 21.5, stroke: PRIMARY, sw: 2.2 },
      { kind: 'line', x1: 2.5, y1: 12, x2: 5.2, y2: 12, stroke: PRIMARY, sw: 2.2 },
      { kind: 'line', x1: 18.8, y1: 12, x2: 21.5, y2: 12, stroke: PRIMARY, sw: 2.2 },
      { kind: 'line', x1: 5.2, y1: 5.2, x2: 7.2, y2: 7.2, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 16.8, y1: 16.8, x2: 18.8, y2: 18.8, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 18.8, y1: 5.2, x2: 16.8, y2: 7.2, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 7.2, y1: 16.8, x2: 5.2, y2: 18.8, stroke: PRIMARY, sw: 2 }
    ]
  },
  moon: {
    defaultColor: '#c7d2fe',
    label: 'Moon',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [14.5, 3.2],
          [10.2, 5.2],
          [7.6, 9.6],
          [8.1, 14.8],
          [11.6, 18.8],
          [16.8, 19.6],
          [19.2, 17.5],
          [14.4, 16.5],
          [11.5, 13.4],
          [11.6, 8.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'circle', cx: 17.6, cy: 6.2, r: 1.1, fill: '#facc15' },
      { kind: 'circle', cx: 19.8, cy: 10.6, r: 0.85, fill: '#facc15' }
    ]
  },
  cloud: {
    defaultColor: '#e2e8f0',
    label: 'Cloud',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [6.5, 17.5],
          [4.2, 16.2],
          [4.2, 13],
          [7.2, 11.2],
          [8.8, 7.6],
          [13.2, 6.8],
          [16.2, 9.5],
          [19.2, 10.8],
          [20.2, 14],
          [18.6, 17.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      }
    ]
  },
  rain: {
    defaultColor: '#38bdf8',
    label: 'Rain',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [6, 13.5],
          [4, 12.2],
          [4, 9.5],
          [7.2, 8],
          [9.2, 4.8],
          [13.5, 4.4],
          [16.2, 7.1],
          [19.4, 8.2],
          [20, 11],
          [18.4, 13.5]
        ],
        fill: '#cbd5e1',
        stroke: INK,
        sw: 1.5
      },
      { kind: 'line', x1: 8.2, y1: 15.8, x2: 6.7, y2: 20.2, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 12.8, y1: 15.8, x2: 11.3, y2: 20.2, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 17.4, y1: 15.8, x2: 15.9, y2: 20.2, stroke: PRIMARY, sw: 2 }
    ]
  },
  flame: {
    defaultColor: '#f97316',
    label: 'Flame',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 2.4],
          [16.8, 8.4],
          [18.6, 13.2],
          [17, 18.2],
          [12, 21],
          [7, 18.2],
          [5.4, 13.2],
          [7.8, 8.6],
          [10.2, 10.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 10],
          [14.8, 14.2],
          [14, 17.4],
          [12, 18.6],
          [10, 17.4],
          [9.2, 14.2]
        ],
        fill: '#fef08a'
      }
    ]
  },
  snowflake: {
    defaultColor: '#7dd3fc',
    label: 'Snowflake',
    shapes: [
      { kind: 'line', x1: 12, y1: 2.5, x2: 12, y2: 21.5, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 3.8, y1: 7.2, x2: 20.2, y2: 16.8, stroke: PRIMARY, sw: 2 },
      { kind: 'line', x1: 20.2, y1: 7.2, x2: 3.8, y2: 16.8, stroke: PRIMARY, sw: 2 },
      {
        kind: 'poly',
        closed: false,
        points: [
          [9.8, 5.2],
          [12, 7.2],
          [14.2, 5.2]
        ],
        stroke: INK,
        sw: 1.3
      },
      {
        kind: 'poly',
        closed: false,
        points: [
          [9.8, 18.8],
          [12, 16.8],
          [14.2, 18.8]
        ],
        stroke: INK,
        sw: 1.3
      },
      { kind: 'circle', cx: 12, cy: 12, r: 2.1, fill: '#e0f2fe', stroke: INK, sw: 1.2 }
    ]
  },
  nail: {
    defaultColor: '#94a3b8',
    label: 'Nail',
    shapes: [
      { kind: 'rect', x: 7, y: 3.5, w: 10, h: 3, rx: 1, fill: PRIMARY, stroke: INK, sw: 1.5 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [10.4, 6.5],
          [13.6, 6.5],
          [13, 17.5],
          [12, 21.2],
          [11, 17.5]
        ],
        fill: '#cbd5e1',
        stroke: INK,
        sw: 1.5
      }
    ]
  },
  screw: {
    defaultColor: '#cbd5e1',
    label: 'Screw',
    shapes: [
      { kind: 'arc', cx: 12, cy: 6.5, r: 4.5, startAngle: Math.PI, endAngle: Math.PI * 2, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'line', x1: 12, y1: 3.2, x2: 12, y2: 6.5, stroke: INK, sw: 1.5 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [10, 6.5],
          [14, 6.5],
          [13, 18.5],
          [12, 21],
          [11, 18.5]
        ],
        fill: '#94a3b8',
        stroke: INK,
        sw: 1.4
      },
      { kind: 'line', x1: 9.2, y1: 10.2, x2: 14.8, y2: 8.8, stroke: INK, sw: 1.3 },
      { kind: 'line', x1: 9.4, y1: 13.6, x2: 14.6, y2: 12.2, stroke: INK, sw: 1.3 },
      { kind: 'line', x1: 9.9, y1: 16.9, x2: 14.1, y2: 15.6, stroke: INK, sw: 1.3 }
    ]
  },
  lumber: {
    defaultColor: '#d97706',
    label: 'Lumber',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [2.5, 13.5],
          [15.5, 5],
          [21.5, 8.2],
          [8.5, 16.8]
        ],
        fill: '#fbbf24',
        stroke: INK,
        sw: 1.6
      },
      {
        kind: 'poly',
        closed: true,
        points: [
          [2.5, 13.5],
          [8.5, 16.8],
          [8.5, 19.8],
          [2.5, 16.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.5
      },
      {
        kind: 'poly',
        closed: true,
        points: [
          [8.5, 16.8],
          [21.5, 8.2],
          [21.5, 11.2],
          [8.5, 19.8]
        ],
        fill: '#b45309',
        stroke: INK,
        sw: 1.5
      },
      { kind: 'line', x1: 7.5, y1: 13.8, x2: 16.2, y2: 8.1, stroke: '#92400e', sw: 1.1 }
    ]
  },
  filament: {
    defaultColor: '#06b6d4',
    label: 'Filament Spool',
    shapes: [
      { kind: 'circle', cx: 11.5, cy: 12, r: 8, fill: '#334155', stroke: INK, sw: 1.6 },
      { kind: 'circle', cx: 11.5, cy: 12, r: 5.7, fill: PRIMARY, stroke: INK, sw: 1.2 },
      { kind: 'circle', cx: 11.5, cy: 12, r: 2.3, fill: '#f8fafc', stroke: INK, sw: 1.4 },
      {
        kind: 'poly',
        closed: false,
        points: [
          [16.8, 15.2],
          [20.2, 16.6],
          [19.2, 20.1],
          [21.6, 21.2]
        ],
        stroke: PRIMARY,
        sw: 1.9
      }
    ]
  },
  printer_3d: {
    defaultColor: '#38bdf8',
    label: '3D Printer',
    shapes: [
      { kind: 'rect', x: 3.5, y: 3.5, w: 17, h: 17, rx: 2, fill: '#334155', stroke: INK, sw: 1.7 },
      { kind: 'rect', x: 5.8, y: 5.8, w: 12.4, h: 11.2, rx: 1, fill: '#0f172a', stroke: '#64748b', sw: 1 },
      { kind: 'line', x1: 6, y1: 9.2, x2: 18, y2: 9.2, stroke: PRIMARY, sw: 1.8 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [10.2, 9.2],
          [13.8, 9.2],
          [12, 12.2]
        ],
        fill: '#facc15',
        stroke: INK,
        sw: 1
      },
      { kind: 'rect', x: 9.4, y: 13.5, w: 5.2, h: 3.3, rx: 0.6, fill: '#22c55e' },
      { kind: 'line', x1: 7.2, y1: 18.8, x2: 16.8, y2: 18.8, stroke: PRIMARY, sw: 1.3 }
    ]
  },
  treehouse: {
    defaultColor: '#d97706',
    label: 'Treehouse',
    shapes: [
      { kind: 'line', x1: 7, y1: 15, x2: 7, y2: 21, stroke: '#78350f', sw: 2.2 },
      { kind: 'line', x1: 17, y1: 15, x2: 17, y2: 21, stroke: '#78350f', sw: 2.2 },
      { kind: 'line', x1: 10.5, y1: 15, x2: 10.5, y2: 21, stroke: INK, sw: 1.2 },
      { kind: 'line', x1: 13.5, y1: 15, x2: 13.5, y2: 21, stroke: INK, sw: 1.2 },
      { kind: 'line', x1: 10.5, y1: 17.5, x2: 13.5, y2: 17.5, stroke: INK, sw: 1.2 },
      { kind: 'rect', x: 5.5, y: 8.6, w: 13, h: 7, rx: 1, fill: PRIMARY, stroke: INK, sw: 1.6 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [3.2, 10.2],
          [20.8, 5.4],
          [21.4, 7.6],
          [3.8, 12.2]
        ],
        fill: '#92400e',
        stroke: INK,
        sw: 1.5
      },
      { kind: 'rect', x: 9.8, y: 10.8, w: 4.4, h: 3.1, rx: 0.5, fill: '#fef08a', stroke: INK, sw: 1 }
    ]
  },
  house: {
    defaultColor: '#a78bfa',
    label: 'House',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [3, 11.4],
          [12, 3.6],
          [21, 11.4]
        ],
        fill: '#ef4444',
        stroke: INK,
        sw: 1.6
      },
      { kind: 'rect', x: 5.2, y: 11.2, w: 13.6, h: 9.2, rx: 1, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'rect', x: 10, y: 14.5, w: 4, h: 5.9, rx: 1, fill: '#fef3c7', stroke: INK, sw: 1.3 },
      { kind: 'rect', x: 15.8, y: 4.4, w: 2.5, h: 4, rx: 0.5, fill: '#64748b', stroke: INK, sw: 1.2 }
    ]
  },
  church: {
    defaultColor: '#9333ea',
    label: 'Church',
    shapes: [
      { kind: 'line', x1: 12, y1: 1.8, x2: 12, y2: 5.6, stroke: '#facc15', sw: 1.8 },
      { kind: 'line', x1: 10.2, y1: 3.2, x2: 13.8, y2: 3.2, stroke: '#facc15', sw: 1.8 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [9.2, 10],
          [12, 5.4],
          [14.8, 10]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.5
      },
      { kind: 'rect', x: 4.5, y: 11.5, w: 15, h: 9.2, rx: 1, fill: '#f8fafc', stroke: INK, sw: 1.6 },
      { kind: 'rect', x: 8.6, y: 9.8, w: 6.8, h: 10.9, rx: 0.8, fill: '#ede9fe', stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 12, cy: 13, r: 1.6, fill: '#c084fc', stroke: INK, sw: 1 },
      { kind: 'rect', x: 10.3, y: 16.4, w: 3.4, h: 4.3, rx: 1.2, fill: '#6b21a8', stroke: INK, sw: 1 }
    ]
  },
  school: {
    defaultColor: '#dc2626',
    label: 'School',
    shapes: [
      { kind: 'line', x1: 12, y1: 2.5, x2: 12, y2: 6.8, stroke: INK, sw: 1.5 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 2.5],
          [16, 3.8],
          [12, 5.1]
        ],
        fill: '#3b82f6'
      },
      { kind: 'rect', x: 9.2, y: 6.8, w: 5.6, h: 3.5, rx: 0.8, fill: '#fef3c7', stroke: INK, sw: 1.4 },
      { kind: 'rect', x: 3.2, y: 10.2, w: 17.6, h: 10.4, rx: 1.2, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'rect', x: 9.8, y: 14.5, w: 4.4, h: 6.1, rx: 0.8, fill: '#fef3c7', stroke: INK, sw: 1.3 },
      { kind: 'rect', x: 5.2, y: 12.6, w: 2.8, h: 2.8, rx: 0.4, fill: '#bae6fd' },
      { kind: 'rect', x: 16, y: 12.6, w: 2.8, h: 2.8, rx: 0.4, fill: '#bae6fd' }
    ]
  },
  backpack: {
    defaultColor: '#3b82f6',
    label: 'Backpack',
    shapes: [
      { kind: 'arc', cx: 12, cy: 6.2, r: 3, startAngle: Math.PI, endAngle: Math.PI * 2, stroke: INK, sw: 1.9 },
      { kind: 'rect', x: 5.4, y: 6.5, w: 13.2, h: 14, rx: 4, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'rect', x: 7.4, y: 13, w: 9.2, h: 5.5, rx: 1.6, fill: '#1d4ed8', stroke: INK, sw: 1.3 },
      { kind: 'line', x1: 8.6, y1: 14.8, x2: 15.4, y2: 14.8, stroke: '#93c5fd', sw: 1.3 },
      { kind: 'line', x1: 8, y1: 8.8, x2: 8, y2: 10.8, stroke: '#bfdbfe', sw: 1.4 },
      { kind: 'line', x1: 16, y1: 8.8, x2: 16, y2: 10.8, stroke: '#bfdbfe', sw: 1.4 }
    ]
  },
  cap_backward: {
    defaultColor: '#ef4444',
    label: 'Backward Cap',
    shapes: [
      { kind: 'arc', cx: 13, cy: 14.8, r: 6.4, startAngle: Math.PI, endAngle: Math.PI * 2, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'rect', x: 2.6, y: 13.6, w: 10.6, h: 2.6, rx: 1.2, fill: '#991b1b', stroke: INK, sw: 1.5 },
      { kind: 'rect', x: 6.6, y: 13.6, w: 12.8, h: 2.6, rx: 1.2, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 13, cy: 7.8, r: 1.1, fill: '#fecaca', stroke: INK, sw: 1 }
    ]
  },
  burger: {
    defaultColor: '#d97706',
    label: 'Burger',
    shapes: [
      { kind: 'arc', cx: 12, cy: 10.5, r: 7.6, startAngle: Math.PI, endAngle: Math.PI * 2, fill: '#f59e0b', stroke: INK, sw: 1.6 },
      { kind: 'circle', cx: 9.2, cy: 6.6, r: 0.7, fill: '#fef3c7' },
      { kind: 'circle', cx: 12.4, cy: 5.5, r: 0.7, fill: '#fef3c7' },
      { kind: 'circle', cx: 15.2, cy: 7.1, r: 0.7, fill: '#fef3c7' },
      {
        kind: 'poly',
        closed: false,
        points: [
          [4, 11.4],
          [6.8, 12.6],
          [9.4, 11.2],
          [12, 12.6],
          [14.6, 11.2],
          [17.2, 12.6],
          [20, 11.4]
        ],
        stroke: '#22c55e',
        sw: 2.4
      },
      { kind: 'rect', x: 4, y: 13, w: 16, h: 3.1, rx: 1.4, fill: '#7c2d12', stroke: INK, sw: 1.4 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [7, 13],
          [11.4, 13],
          [9.2, 15.6]
        ],
        fill: '#facc15'
      },
      { kind: 'rect', x: 4.5, y: 16.4, w: 15, h: 3, rx: 1.4, fill: '#f59e0b', stroke: INK, sw: 1.5 }
    ]
  },
  sushi: {
    defaultColor: '#fb7185',
    label: 'Sushi Roll',
    shapes: [
      { kind: 'rect', x: 4.2, y: 7.5, w: 15.6, h: 9.8, rx: 4.8, fill: '#1e293b', stroke: INK, sw: 1.7 },
      { kind: 'circle', cx: 12, cy: 11.8, r: 5, fill: '#f8fafc', stroke: INK, sw: 1.3 },
      { kind: 'circle', cx: 10.6, cy: 11.8, r: 2, fill: PRIMARY },
      { kind: 'circle', cx: 14, cy: 11.5, r: 1.6, fill: '#4ade80' }
    ]
  },
  dumpling: {
    defaultColor: '#fde68a',
    label: 'Dumpling',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [3.6, 15.2],
          [6, 9],
          [12, 6.8],
          [18, 9],
          [20.4, 15.2],
          [17, 17.6],
          [7, 17.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'line', x1: 8.6, y1: 8.4, x2: 10, y2: 11.6, stroke: '#b45309', sw: 1.3 },
      { kind: 'line', x1: 12, y1: 7.2, x2: 12, y2: 11.2, stroke: '#b45309', sw: 1.3 },
      { kind: 'line', x1: 15.4, y1: 8.4, x2: 14, y2: 11.6, stroke: '#b45309', sw: 1.3 }
    ]
  },
  bento: {
    defaultColor: '#ef4444',
    label: 'Bento Box',
    shapes: [
      { kind: 'rect', x: 3, y: 5.2, w: 18, h: 13.6, rx: 2.2, fill: '#1e293b', stroke: INK, sw: 1.7 },
      { kind: 'rect', x: 4.8, y: 7, w: 6.4, h: 4.6, rx: 0.9, fill: '#f8fafc' },
      { kind: 'rect', x: 12.6, y: 7, w: 6.4, h: 4.6, rx: 0.9, fill: PRIMARY },
      { kind: 'rect', x: 4.8, y: 12.6, w: 6.4, h: 4.6, rx: 0.9, fill: '#f59e0b' },
      { kind: 'rect', x: 12.6, y: 12.6, w: 6.4, h: 4.6, rx: 0.9, fill: '#22c55e' },
      { kind: 'circle', cx: 8, cy: 9.3, r: 1.2, fill: '#ef4444' }
    ]
  },
  taco: {
    defaultColor: '#facc15',
    label: 'Walking Taco',
    shapes: [
      { kind: 'arc', cx: 12, cy: 17, r: 8.4, startAngle: Math.PI, endAngle: Math.PI * 2, fill: PRIMARY, stroke: INK, sw: 1.7 },
      {
        kind: 'poly',
        closed: false,
        points: [
          [5.6, 13],
          [8.2, 11.4],
          [10.8, 13],
          [13.4, 11.2],
          [16, 12.8],
          [18.2, 11.8]
        ],
        stroke: '#22c55e',
        sw: 2.2
      },
      { kind: 'circle', cx: 9.6, cy: 14.6, r: 1, fill: '#7c2d12' },
      { kind: 'circle', cx: 13.8, cy: 14.4, r: 1, fill: '#ef4444' },
      { kind: 'line', x1: 3.6, y1: 17, x2: 20.4, y2: 17, stroke: INK, sw: 1.7 }
    ]
  },
  slurpee: {
    defaultColor: '#22d3ee',
    label: 'Slurpee',
    shapes: [
      { kind: 'line', x1: 13.2, y1: 9.2, x2: 16.5, y2: 2.6, stroke: '#ef4444', sw: 2.1 },
      { kind: 'arc', cx: 12, cy: 10.6, r: 5.5, startAngle: Math.PI, endAngle: Math.PI * 2, fill: '#e0f2fe', stroke: INK, sw: 1.5 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [6.8, 10.6],
          [17.2, 10.6],
          [15.4, 20.6],
          [8.6, 20.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'line', x1: 7.4, y1: 14.2, x2: 16.6, y2: 14.2, stroke: '#f43f5e', sw: 2.4 }
    ]
  },
  basketball: {
    defaultColor: '#f97316',
    label: 'Basketball',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 9.2, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'line', x1: 12, y1: 2.8, x2: 12, y2: 21.2, stroke: INK, sw: 1.3 },
      { kind: 'line', x1: 2.8, y1: 12, x2: 21.2, y2: 12, stroke: INK, sw: 1.3 },
      { kind: 'arc', cx: 4, cy: 12, r: 7, startAngle: -0.95, endAngle: 0.95, stroke: INK, sw: 1.3 },
      { kind: 'arc', cx: 20, cy: 12, r: 7, startAngle: Math.PI - 0.95, endAngle: Math.PI + 0.95, stroke: INK, sw: 1.3 }
    ]
  },
  baseball: {
    defaultColor: '#f8fafc',
    label: 'Baseball',
    shapes: [
      { kind: 'circle', cx: 12, cy: 12, r: 9.2, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'arc', cx: 4.5, cy: 12, r: 6.4, startAngle: -1, endAngle: 1, stroke: '#dc2626', sw: 1.4 },
      { kind: 'arc', cx: 19.5, cy: 12, r: 6.4, startAngle: Math.PI - 1, endAngle: Math.PI + 1, stroke: '#dc2626', sw: 1.4 },
      { kind: 'line', x1: 9.2, y1: 8.6, x2: 10.6, y2: 9.2, stroke: '#dc2626', sw: 1.2 },
      { kind: 'line', x1: 9.2, y1: 14.8, x2: 10.6, y2: 14.2, stroke: '#dc2626', sw: 1.2 },
      { kind: 'line', x1: 14.8, y1: 8.6, x2: 13.4, y2: 9.2, stroke: '#dc2626', sw: 1.2 },
      { kind: 'line', x1: 14.8, y1: 14.8, x2: 13.4, y2: 14.2, stroke: '#dc2626', sw: 1.2 }
    ]
  },
  golf_flag: {
    defaultColor: '#22c55e',
    label: 'Golf Flag',
    shapes: [
      { kind: 'rect', x: 3.5, y: 15.8, w: 17, h: 4.8, rx: 2.4, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 11, cy: 18.2, r: 1.4, fill: INK },
      { kind: 'line', x1: 11, y1: 18, x2: 11, y2: 4, stroke: '#f8fafc', sw: 2.4 },
      { kind: 'line', x1: 11, y1: 18, x2: 11, y2: 4, stroke: INK, sw: 1.2 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [11, 4],
          [19.2, 7.2],
          [11, 10.2]
        ],
        fill: '#ef4444',
        stroke: INK,
        sw: 1.4
      }
    ]
  },
  chess_knight: {
    defaultColor: '#14b8a6',
    label: 'Chess Knight',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [7, 17.5],
          [8.6, 12.6],
          [5.6, 11.4],
          [6.4, 8.2],
          [10.2, 4.6],
          [13.4, 3.6],
          [15.6, 6.2],
          [17.4, 11],
          [16, 17.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'rect', x: 5.5, y: 17.5, w: 13, h: 3.2, rx: 1, fill: '#0f766e', stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 10.2, cy: 7.9, r: 1, fill: '#fef9c3' }
    ]
  },
  paw: {
    defaultColor: '#d97706',
    label: 'Paw',
    shapes: [
      { kind: 'circle', cx: 12, cy: 14.8, r: 4.5, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'circle', cx: 6.4, cy: 10.2, r: 2.1, fill: PRIMARY, stroke: INK, sw: 1.4 },
      { kind: 'circle', cx: 9.8, cy: 6.4, r: 2.1, fill: PRIMARY, stroke: INK, sw: 1.4 },
      { kind: 'circle', cx: 14.2, cy: 6.4, r: 2.1, fill: PRIMARY, stroke: INK, sw: 1.4 },
      { kind: 'circle', cx: 17.6, cy: 10.2, r: 2.1, fill: PRIMARY, stroke: INK, sw: 1.4 }
    ]
  },
  bone_toy: {
    defaultColor: '#22d3ee',
    label: 'Dog Toy',
    shapes: [
      { kind: 'circle', cx: 5.6, cy: 9.8, r: 2.5, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 5.6, cy: 14.2, r: 2.5, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 18.4, cy: 9.8, r: 2.5, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 18.4, cy: 14.2, r: 2.5, fill: PRIMARY, stroke: INK, sw: 1.5 },
      { kind: 'rect', x: 6, y: 9.7, w: 12, h: 4.6, rx: 1, fill: PRIMARY, stroke: INK, sw: 1.3 },
      { kind: 'arc', cx: 12, cy: 6, r: 2.8, startAngle: Math.PI * 1.15, endAngle: Math.PI * 1.85, stroke: '#f97316', sw: 1.5 }
    ]
  },
  siren: {
    defaultColor: '#ef4444',
    label: 'Siren',
    shapes: [
      { kind: 'rect', x: 5.2, y: 16.5, w: 13.6, h: 3.6, rx: 1, fill: '#334155', stroke: INK, sw: 1.5 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [7.4, 16.5],
          [8.6, 10],
          [12, 8.2],
          [15.4, 10],
          [16.6, 16.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'line', x1: 12, y1: 2.8, x2: 12, y2: 5.6, stroke: '#facc15', sw: 2 },
      { kind: 'line', x1: 4.6, y1: 6.4, x2: 6.8, y2: 8.2, stroke: '#3b82f6', sw: 2 },
      { kind: 'line', x1: 19.4, y1: 6.4, x2: 17.2, y2: 8.2, stroke: '#ef4444', sw: 2 }
    ]
  },
  gavel: {
    defaultColor: '#facc15',
    label: 'Gavel',
    shapes: [
      { kind: 'line', x1: 10.6, y1: 10.6, x2: 19.6, y2: 19.6, stroke: INK, sw: 4.2 },
      { kind: 'line', x1: 10.6, y1: 10.6, x2: 19.6, y2: 19.6, stroke: '#b45309', sw: 2.2 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [4.8, 10.6],
          [10.8, 4.6],
          [14.2, 8],
          [8.2, 14]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'rect', x: 3.5, y: 18, w: 9.2, h: 2.6, rx: 0.9, fill: '#92400e', stroke: INK, sw: 1.4 }
    ]
  },
  gamepad: {
    defaultColor: '#a855f7',
    label: 'Gamepad',
    shapes: [
      { kind: 'rect', x: 2.6, y: 7.2, w: 18.8, h: 10.8, rx: 4.6, fill: PRIMARY, stroke: INK, sw: 1.7 },
      { kind: 'line', x1: 7.8, y1: 10.2, x2: 7.8, y2: 15, stroke: '#f8fafc', sw: 2 },
      { kind: 'line', x1: 5.4, y1: 12.6, x2: 10.2, y2: 12.6, stroke: '#f8fafc', sw: 2 },
      { kind: 'circle', cx: 15.8, cy: 13.6, r: 1.2, fill: '#facc15' },
      { kind: 'circle', cx: 18, cy: 11.4, r: 1.2, fill: '#22d3ee' }
    ]
  },
  postcard: {
    defaultColor: '#38bdf8',
    label: 'Postcard',
    shapes: [
      { kind: 'rect', x: 2.8, y: 5.4, w: 18.4, h: 13.2, rx: 1.8, fill: '#fef3c7', stroke: INK, sw: 1.6 },
      {
        kind: 'poly',
        closed: true,
        points: [
          [4.2, 16.5],
          [8.6, 10],
          [12.4, 14.2],
          [15.2, 11.4],
          [18.2, 16.5]
        ],
        fill: '#16a34a',
        stroke: INK,
        sw: 1.1
      },
      { kind: 'rect', x: 15.4, y: 7.1, w: 3.8, h: 3.8, rx: 0.4, fill: PRIMARY, stroke: INK, sw: 1.1 }
    ]
  },
  shield: {
    defaultColor: '#60a5fa',
    label: 'Shield',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 2.8],
          [19.5, 6],
          [18.4, 13.5],
          [12, 21],
          [5.6, 13.5],
          [4.5, 6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.7
      },
      { kind: 'line', x1: 12, y1: 5.5, x2: 12, y2: 18.2, stroke: '#dbeafe', sw: 1.6 }
    ]
  },
  crown: {
    defaultColor: '#facc15',
    label: 'Crown',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [3.6, 17.5],
          [3.2, 7.2],
          [8.2, 12],
          [12, 5.2],
          [15.8, 12],
          [20.8, 7.2],
          [20.4, 17.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.7
      },
      { kind: 'rect', x: 3.6, y: 16.2, w: 16.8, h: 3.4, rx: 1, fill: '#f59e0b', stroke: INK, sw: 1.5 },
      { kind: 'circle', cx: 12, cy: 17.9, r: 1, fill: '#ef4444' },
      { kind: 'circle', cx: 7.4, cy: 17.9, r: 0.9, fill: '#3b82f6' },
      { kind: 'circle', cx: 16.6, cy: 17.9, r: 0.9, fill: '#22c55e' }
    ]
  },
  map_pin: {
    defaultColor: '#ef4444',
    label: 'Map Pin',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 21],
          [6.8, 12.8],
          [6.2, 8.6],
          [8.8, 4.4],
          [12, 3.4],
          [15.2, 4.4],
          [17.8, 8.6],
          [17.2, 12.8]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'circle', cx: 12, cy: 9.2, r: 2.8, fill: '#fef2f2', stroke: INK, sw: 1.3 }
    ]
  },
  trophy: {
    defaultColor: '#facc15',
    label: 'Trophy',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [7, 4.5],
          [17, 4.5],
          [15.6, 12.6],
          [12, 14.4],
          [8.4, 12.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'line', x1: 12, y1: 14.4, x2: 12, y2: 18, stroke: INK, sw: 2.2 },
      { kind: 'rect', x: 7.5, y: 17.8, w: 9, h: 2.8, rx: 0.9, fill: '#b45309', stroke: INK, sw: 1.4 },
      { kind: 'arc', cx: 6.8, cy: 8.2, r: 2.4, startAngle: Math.PI * 0.5, endAngle: Math.PI * 1.5, stroke: INK, sw: 1.5 },
      { kind: 'arc', cx: 17.2, cy: 8.2, r: 2.4, startAngle: -Math.PI * 0.5, endAngle: Math.PI * 0.5, stroke: INK, sw: 1.5 }
    ]
  },
  sparkle: {
    defaultColor: '#38bdf8',
    label: 'Sparkle',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [12, 2.5],
          [14.4, 9.6],
          [21.5, 12],
          [14.4, 14.4],
          [12, 21.5],
          [9.6, 14.4],
          [2.5, 12],
          [9.6, 9.6]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.5
      }
    ]
  },
  sound_on: {
    defaultColor: '#22c55e',
    label: 'Sound On',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [4, 9.5],
          [8.2, 9.5],
          [12.8, 5.5],
          [12.8, 18.5],
          [8.2, 14.5],
          [4, 14.5]
        ],
        fill: PRIMARY,
        stroke: INK,
        sw: 1.6
      },
      { kind: 'arc', cx: 12.8, cy: 12, r: 4, startAngle: -0.9, endAngle: 0.9, stroke: INK, sw: 1.8 },
      { kind: 'arc', cx: 12.8, cy: 12, r: 7, startAngle: -0.85, endAngle: 0.85, stroke: PRIMARY, sw: 1.8 }
    ]
  },
  sound_off: {
    defaultColor: '#ef4444',
    label: 'Sound Off',
    shapes: [
      {
        kind: 'poly',
        closed: true,
        points: [
          [4, 9.5],
          [8.2, 9.5],
          [12.8, 5.5],
          [12.8, 18.5],
          [8.2, 14.5],
          [4, 14.5]
        ],
        fill: '#94a3b8',
        stroke: INK,
        sw: 1.6
      },
      { kind: 'line', x1: 15.6, y1: 9.2, x2: 20.6, y2: 14.8, stroke: PRIMARY, sw: 2.2 },
      { kind: 'line', x1: 20.6, y1: 9.2, x2: 15.6, y2: 14.8, stroke: PRIMARY, sw: 2.2 }
    ]
  },
  pause: {
    defaultColor: '#f8fafc',
    label: 'Pause',
    shapes: [
      { kind: 'rect', x: 6, y: 4.5, w: 4.4, h: 15, rx: 1.2, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'rect', x: 13.6, y: 4.5, w: 4.4, h: 15, rx: 1.2, fill: PRIMARY, stroke: INK, sw: 1.6 }
    ]
  },
  close: {
    defaultColor: '#ef4444',
    label: 'Close',
    shapes: [
      { kind: 'line', x1: 5.5, y1: 5.5, x2: 18.5, y2: 18.5, stroke: INK, sw: 4.2 },
      { kind: 'line', x1: 18.5, y1: 5.5, x2: 5.5, y2: 18.5, stroke: INK, sw: 4.2 },
      { kind: 'line', x1: 5.5, y1: 5.5, x2: 18.5, y2: 18.5, stroke: PRIMARY, sw: 2.4 },
      { kind: 'line', x1: 18.5, y1: 5.5, x2: 5.5, y2: 18.5, stroke: PRIMARY, sw: 2.4 }
    ]
  },
  arrow_right: {
    defaultColor: '#facc15',
    label: 'Arrow Right',
    shapes: [
      { kind: 'line', x1: 4, y1: 12, x2: 18.5, y2: 12, stroke: INK, sw: 4 },
      { kind: 'line', x1: 4, y1: 12, x2: 18.5, y2: 12, stroke: PRIMARY, sw: 2.2 },
      {
        kind: 'poly',
        closed: false,
        points: [
          [13, 6.2],
          [19.2, 12],
          [13, 17.8]
        ],
        stroke: PRIMARY,
        sw: 2.4
      }
    ]
  },
  chip: {
    defaultColor: '#38bdf8',
    label: 'Circuit Chip',
    shapes: [
      { kind: 'rect', x: 6.5, y: 6.5, w: 11, h: 11, rx: 1.8, fill: PRIMARY, stroke: INK, sw: 1.6 },
      { kind: 'rect', x: 9.2, y: 9.2, w: 5.6, h: 5.6, rx: 0.8, fill: '#0f172a' },
      { kind: 'line', x1: 9, y1: 3, x2: 9, y2: 6.5, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 15, y1: 3, x2: 15, y2: 6.5, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 9, y1: 17.5, x2: 9, y2: 21, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 15, y1: 17.5, x2: 15, y2: 21, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 3, y1: 9, x2: 6.5, y2: 9, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 3, y1: 15, x2: 6.5, y2: 15, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 17.5, y1: 9, x2: 21, y2: 9, stroke: INK, sw: 1.5 },
      { kind: 'line', x1: 17.5, y1: 15, x2: 21, y2: 15, stroke: INK, sw: 1.5 }
    ]
  }
};

export const ALL_ICON_IDS: readonly IconId[] = [...CORE_ICON_IDS, ...EXTRA_ICON_IDS];

export function hasIcon(id: string): id is IconId {
  return Object.prototype.hasOwnProperty.call(ICON_DEFS, id);
}

export function sanitizeIconId(id: string): IconId {
  return hasIcon(id) ? id : 'sparkle';
}

export function listIconIds(): IconId[] {
  return ALL_ICON_IDS.slice();
}

export function sanitizeColor(color: string | undefined, fallback: string): string {
  if (typeof color === 'string' && SAFE_COLOR_REGEX.test(color.trim())) {
    return color.trim();
  }
  return SAFE_COLOR_REGEX.test(fallback) ? fallback : '#38bdf8';
}

export function sanitizeSize(size: number | undefined, fallback = 24): number {
  if (typeof size !== 'number' || !Number.isFinite(size)) {
    return Math.min(256, Math.max(8, Math.round(fallback)));
  }
  return Math.min(256, Math.max(8, Math.round(size)));
}

export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveColorToken(token: string | undefined, primary: string): string | undefined {
  if (!token) return undefined;
  return token === PRIMARY ? primary : token;
}

export function resolveElementIcon(element: CombatElement): IconId {
  switch (element) {
    case 'burger':
      return 'burger';
    case 'fire':
      return 'flame';
    case 'tech':
      return 'printer_3d';
    case 'snack':
      return 'dumpling';
    case 'sports':
      return 'basketball';
    case 'comedy':
      return 'gavel';
    case 'heart':
      return 'heart';
    case 'wild':
      return 'paw';
    default:
      return 'sparkle';
  }
}

export function resolveStatusIcon(status: StatusEffectId): IconId {
  switch (status) {
    case 'burn':
      return 'flame';
    case 'greased':
      return 'burger';
    case 'hyped':
      return 'energy';
    case 'smug':
      return 'crown';
    case 'shielded':
      return 'shield';
    case 'stunned':
      return 'snowflake';
    case 'salty':
      return 'taco';
    case 'sugar_rush':
      return 'slurpee';
    default:
      return 'sparkle';
  }
}

function heartSvgPath(cx: number, cy: number, s: number): string {
  const x0 = cx;
  const yBottom = cy + 8 * s;
  const yTop = cy - 3.6 * s;
  return [
    `M ${x0.toFixed(2)} ${yBottom.toFixed(2)}`,
    `C ${(cx - 10 * s).toFixed(2)} ${(cy + 2 * s).toFixed(2)}, ${(cx - 10.5 * s).toFixed(2)} ${(cy - 6.8 * s).toFixed(2)}, ${(cx - 4.5 * s).toFixed(2)} ${(cy - 6.8 * s).toFixed(2)}`,
    `C ${(cx - 1.8 * s).toFixed(2)} ${(cy - 6.8 * s).toFixed(2)}, ${x0.toFixed(2)} ${(cy - 4.8 * s).toFixed(2)}, ${x0.toFixed(2)} ${yTop.toFixed(2)}`,
    `C ${x0.toFixed(2)} ${(cy - 4.8 * s).toFixed(2)}, ${(cx + 1.8 * s).toFixed(2)} ${(cy - 6.8 * s).toFixed(2)}, ${(cx + 4.5 * s).toFixed(2)} ${(cy - 6.8 * s).toFixed(2)}`,
    `C ${(cx + 10.5 * s).toFixed(2)} ${(cy - 6.8 * s).toFixed(2)}, ${(cx + 10 * s).toFixed(2)} ${(cy + 2 * s).toFixed(2)}, ${x0.toFixed(2)} ${yBottom.toFixed(2)} Z`
  ].join(' ');
}

function arcSvgPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const x1 = cx + Math.cos(startAngle) * r;
  const y1 = cy + Math.sin(startAngle) * r;
  const x2 = cx + Math.cos(endAngle) * r;
  const y2 = cy + Math.sin(endAngle) * r;
  const sweep = endAngle - startAngle;
  const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
  const sweepFlag = sweep >= 0 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} ${sweepFlag} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function traceCanvasRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number
): void {
  const r = Math.max(0, Math.min(rx, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function drawIcon(
  ctx: CanvasRenderingContext2D,
  iconId: string,
  cx: number,
  cy: number,
  size: number,
  color?: string
): void {
  const safeId = sanitizeIconId(iconId);
  const def = ICON_DEFS[safeId];
  const primary = sanitizeColor(color, def.defaultColor);
  const safeSize = Number.isFinite(size) ? Math.min(256, Math.max(4, size)) : 24;
  const scale = safeSize / 24;

  ctx.save();
  ctx.translate(Number.isFinite(cx) ? cx : 0, Number.isFinite(cy) ? cy : 0);
  ctx.scale(scale, scale);
  ctx.translate(-12, -12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const shape of def.shapes) {
    const fill = shape.kind === 'line' ? undefined : resolveColorToken(shape.fill, primary);
    const stroke = resolveColorToken(shape.stroke, primary);

    if (shape.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = shape.sw ?? 1.5;
        ctx.stroke();
      }
    } else if (shape.kind === 'rect') {
      traceCanvasRoundRect(ctx, shape.x, shape.y, shape.w, shape.h, shape.rx ?? 0);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = shape.sw ?? 1.5;
        ctx.stroke();
      }
    } else if (shape.kind === 'line') {
      ctx.beginPath();
      ctx.moveTo(shape.x1, shape.y1);
      ctx.lineTo(shape.x2, shape.y2);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = shape.sw ?? 1.5;
        ctx.stroke();
      }
    } else if (shape.kind === 'poly') {
      const first = shape.points[0];
      if (!first) continue;
      ctx.beginPath();
      ctx.moveTo(first[0], first[1]);
      for (let i = 1; i < shape.points.length; i += 1) {
        const pt = shape.points[i];
        if (pt) {
          ctx.lineTo(pt[0], pt[1]);
        }
      }
      if (shape.closed) {
        ctx.closePath();
      }
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = shape.sw ?? 1.5;
        ctx.stroke();
      }
    } else if (shape.kind === 'arc') {
      ctx.beginPath();
      ctx.arc(shape.cx, shape.cy, shape.r, shape.startAngle, shape.endAngle);
      if (fill) {
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = shape.sw ?? 1.5;
        ctx.stroke();
      }
    } else if (shape.kind === 'heart') {
      const s = shape.s;
      ctx.beginPath();
      ctx.moveTo(shape.cx, shape.cy + 8 * s);
      ctx.bezierCurveTo(
        shape.cx - 10 * s,
        shape.cy + 2 * s,
        shape.cx - 10.5 * s,
        shape.cy - 6.8 * s,
        shape.cx - 4.5 * s,
        shape.cy - 6.8 * s
      );
      ctx.bezierCurveTo(
        shape.cx - 1.8 * s,
        shape.cy - 6.8 * s,
        shape.cx,
        shape.cy - 4.8 * s,
        shape.cx,
        shape.cy - 3.6 * s
      );
      ctx.bezierCurveTo(
        shape.cx,
        shape.cy - 4.8 * s,
        shape.cx + 1.8 * s,
        shape.cy - 6.8 * s,
        shape.cx + 4.5 * s,
        shape.cy - 6.8 * s
      );
      ctx.bezierCurveTo(
        shape.cx + 10.5 * s,
        shape.cy - 6.8 * s,
        shape.cx + 10 * s,
        shape.cy + 2 * s,
        shape.cx,
        shape.cy + 8 * s
      );
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = shape.sw ?? 1.5;
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

export function createIconSvgElement(
  iconId: string,
  size = 24,
  color?: string,
  options?: { className?: string; ariaLabel?: string }
): SVGSVGElement {
  const safeId = sanitizeIconId(iconId);
  const def = ICON_DEFS[safeId];
  const primary = sanitizeColor(color, def.defaultColor);
  const safeSize = sanitizeSize(size, 24);

  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('xmlns', SVG_NAMESPACE);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(safeSize));
  svg.setAttribute('height', String(safeSize));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  if (options?.ariaLabel) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', options.ariaLabel);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }

  if (options?.className && SAFE_CLASS_REGEX.test(options.className)) {
    svg.setAttribute('class', options.className);
  }

  for (const shape of def.shapes) {
    const fill = shape.kind === 'line' ? 'none' : (resolveColorToken(shape.fill, primary) ?? 'none');
    const stroke = resolveColorToken(shape.stroke, primary);

    if (shape.kind === 'circle') {
      const el = document.createElementNS(SVG_NAMESPACE, 'circle');
      el.setAttribute('cx', String(shape.cx));
      el.setAttribute('cy', String(shape.cy));
      el.setAttribute('r', String(shape.r));
      el.setAttribute('fill', fill);
      if (stroke) {
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(shape.sw ?? 1.5));
      }
      svg.appendChild(el);
    } else if (shape.kind === 'rect') {
      const el = document.createElementNS(SVG_NAMESPACE, 'rect');
      el.setAttribute('x', String(shape.x));
      el.setAttribute('y', String(shape.y));
      el.setAttribute('width', String(shape.w));
      el.setAttribute('height', String(shape.h));
      if (shape.rx) el.setAttribute('rx', String(shape.rx));
      el.setAttribute('fill', fill);
      if (stroke) {
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(shape.sw ?? 1.5));
      }
      svg.appendChild(el);
    } else if (shape.kind === 'line') {
      const el = document.createElementNS(SVG_NAMESPACE, 'line');
      el.setAttribute('x1', String(shape.x1));
      el.setAttribute('y1', String(shape.y1));
      el.setAttribute('x2', String(shape.x2));
      el.setAttribute('y2', String(shape.y2));
      if (stroke) {
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(shape.sw ?? 1.5));
      }
      svg.appendChild(el);
    } else if (shape.kind === 'poly') {
      const el = document.createElementNS(SVG_NAMESPACE, shape.closed ? 'polygon' : 'polyline');
      el.setAttribute('points', shape.points.map((pt) => `${pt[0]},${pt[1]}`).join(' '));
      el.setAttribute('fill', fill);
      if (stroke) {
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(shape.sw ?? 1.5));
      }
      svg.appendChild(el);
    } else if (shape.kind === 'arc') {
      const el = document.createElementNS(SVG_NAMESPACE, 'path');
      const d = arcSvgPath(shape.cx, shape.cy, shape.r, shape.startAngle, shape.endAngle) + (fill !== 'none' ? ' Z' : '');
      el.setAttribute('d', d);
      el.setAttribute('fill', fill);
      if (stroke) {
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(shape.sw ?? 1.5));
      }
      svg.appendChild(el);
    } else if (shape.kind === 'heart') {
      const el = document.createElementNS(SVG_NAMESPACE, 'path');
      el.setAttribute('d', heartSvgPath(shape.cx, shape.cy, shape.s));
      el.setAttribute('fill', fill);
      if (stroke) {
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(shape.sw ?? 1.5));
      }
      svg.appendChild(el);
    }
  }

  return svg;
}

export function getIconSvg(
  iconId: string,
  size = 24,
  color?: string,
  options?: { className?: string; ariaLabel?: string }
): string {
  const safeId = sanitizeIconId(iconId);
  const def = ICON_DEFS[safeId];
  const primary = sanitizeColor(color, def.defaultColor);
  const safeSize = sanitizeSize(size, 24);
  const safeClass =
    options?.className && SAFE_CLASS_REGEX.test(options.className)
      ? ` class="${escapeXmlAttr(options.className)}"`
      : '';
  const a11y = options?.ariaLabel
    ? ` role="img" aria-label="${escapeXmlAttr(options.ariaLabel)}"`
    : ' aria-hidden="true"';

  const parts: string[] = [];
  for (const shape of def.shapes) {
    const fill = shape.kind === 'line' ? 'none' : escapeXmlAttr(resolveColorToken(shape.fill, primary) ?? 'none');
    const strokeRaw = resolveColorToken(shape.stroke, primary);
    const strokeAttr = strokeRaw
      ? ` stroke="${escapeXmlAttr(strokeRaw)}" stroke-width="${String(shape.sw ?? 1.5)}"`
      : '';

    if (shape.kind === 'circle') {
      parts.push(`<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" fill="${fill}"${strokeAttr} />`);
    } else if (shape.kind === 'rect') {
      const rxAttr = shape.rx ? ` rx="${shape.rx}"` : '';
      parts.push(
        `<rect x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}"${rxAttr} fill="${fill}"${strokeAttr} />`
      );
    } else if (shape.kind === 'line') {
      parts.push(`<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}"${strokeAttr} />`);
    } else if (shape.kind === 'poly') {
      const tag = shape.closed ? 'polygon' : 'polyline';
      const pts = shape.points.map((pt) => `${pt[0]},${pt[1]}`).join(' ');
      parts.push(`<${tag} points="${pts}" fill="${fill}"${strokeAttr} />`);
    } else if (shape.kind === 'arc') {
      const d = arcSvgPath(shape.cx, shape.cy, shape.r, shape.startAngle, shape.endAngle) + (fill !== 'none' ? ' Z' : '');
      parts.push(`<path d="${d}" fill="${fill}"${strokeAttr} />`);
    } else if (shape.kind === 'heart') {
      parts.push(`<path d="${heartSvgPath(shape.cx, shape.cy, shape.s)}" fill="${fill}"${strokeAttr} />`);
    }
  }

  return `<svg xmlns="${SVG_NAMESPACE}" viewBox="0 0 24 24" width="${safeSize}" height="${safeSize}" fill="none" stroke-linecap="round" stroke-linejoin="round"${safeClass}${a11y}>${parts.join('')}</svg>`;
}

export const renderIconSvgString = getIconSvg;
