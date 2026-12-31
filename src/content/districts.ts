import { DEFAULT_SPAWN_X, DEFAULT_SPAWN_Y } from '../engine/state';
import { FALL_CREEK_TRIP_MINUTES } from '../engine/time';
import type {
  DistrictDef,
  DistrictExit,
  DistrictId,
  FastTravelPin,
  NpcDef,
  ZoneDef
} from '../engine/types';

export const WORLD_WIDTH = 1800;
export const WORLD_HEIGHT = 1200;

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

export const CANONICAL_SHOP_IDS = [
  'home_depot',
  'fugu_express',
  'garage_printer_lab',
  'treehouse_build',
  'burger_pallooza',
  'slurpee_shop',
  'freeze_dried_shop'
] as const;

export type CanonicalShopId = (typeof CANONICAL_SHOP_IDS)[number];

// --- District Exits (10 bidirectional exits, diameter 2, all ungated Day 1) ---

const HOME_EXITS: readonly DistrictExit[] = [
  {
    id: 'exit_home_to_downtown',
    fromDistrict: 'home',
    bounds: { x: 1756, y: 310, w: 44, h: 100 },
    toDistrict: 'downtown',
    spawnX: 110,
    spawnY: 360,
    label: 'To Downtown Marietta'
  },
  {
    id: 'exit_home_to_sports',
    fromDistrict: 'home',
    bounds: { x: 640, y: 1156, w: 140, h: 44 },
    toDistrict: 'sports',
    spawnX: 710,
    spawnY: 110,
    label: 'To Sports & Parks District'
  },
  {
    id: 'exit_home_to_wilderness',
    fromDistrict: 'home',
    bounds: { x: 1756, y: 1000, w: 44, h: 120 },
    toDistrict: 'wilderness',
    spawnX: 110,
    spawnY: 1040,
    label: 'To Fall Creek Wilderness'
  }
];

const DOWNTOWN_EXITS: readonly DistrictExit[] = [
  {
    id: 'exit_downtown_to_home',
    fromDistrict: 'downtown',
    bounds: { x: 0, y: 310, w: 44, h: 100 },
    toDistrict: 'home',
    spawnX: 1690,
    spawnY: 360,
    label: 'To Home Neighborhood'
  },
  {
    id: 'exit_downtown_to_sports',
    fromDistrict: 'downtown',
    bounds: { x: 640, y: 1156, w: 140, h: 44 },
    toDistrict: 'sports',
    spawnX: 1680,
    spawnY: 580,
    label: 'To Sports & Parks District'
  },
  {
    id: 'exit_downtown_to_wilderness',
    fromDistrict: 'downtown',
    bounds: { x: 1260, y: 1156, w: 140, h: 44 },
    toDistrict: 'wilderness',
    spawnX: 1200,
    spawnY: 110,
    label: 'To Fall Creek Wilderness'
  }
];

const SPORTS_EXITS: readonly DistrictExit[] = [
  {
    id: 'exit_sports_to_home',
    fromDistrict: 'sports',
    bounds: { x: 640, y: 0, w: 140, h: 44 },
    toDistrict: 'home',
    spawnX: 710,
    spawnY: 1090,
    label: 'To Home Neighborhood'
  },
  {
    id: 'exit_sports_to_downtown',
    fromDistrict: 'sports',
    bounds: { x: 1756, y: 530, w: 44, h: 100 },
    toDistrict: 'downtown',
    spawnX: 710,
    spawnY: 1090,
    label: 'To Downtown Marietta'
  }
];

const WILDERNESS_EXITS: readonly DistrictExit[] = [
  {
    id: 'exit_wilderness_to_home',
    fromDistrict: 'wilderness',
    bounds: { x: 0, y: 980, w: 44, h: 120 },
    toDistrict: 'home',
    spawnX: 1690,
    spawnY: 1060,
    label: 'To Home Neighborhood'
  },
  {
    id: 'exit_wilderness_to_downtown',
    fromDistrict: 'wilderness',
    bounds: { x: 1130, y: 0, w: 140, h: 44 },
    toDistrict: 'downtown',
    spawnX: 1330,
    spawnY: 1090,
    label: 'To Downtown Marietta'
  }
];

export const DISTRICT_EXITS: readonly DistrictExit[] = [
  ...HOME_EXITS,
  ...DOWNTOWN_EXITS,
  ...SPORTS_EXITS,
  ...WILDERNESS_EXITS
];

// --- Zones (29 non-overlapping zones across 4 districts) ---

const HOME_ZONES: readonly ZoneDef[] = [
  {
    id: 'bedroom',
    name: 'Bedroom',
    district: 'home',
    kind: 'home',
    bounds: { x: 60, y: 60, w: 220, h: 160 },
    solid: true,
    door: { x: 170, y: 220 },
    interactRadius: 68,
    label: 'Bedroom (Sleep)',
    color: '#6366f1',
    accentColor: '#c7d2fe',
    description: 'Bunk beds, Pokemon sketches, and a cozy lamp. Sleep opens at 7:00 PM for full recovery!'
  },
  {
    id: 'office',
    name: 'Office',
    district: 'home',
    kind: 'home',
    bounds: { x: 340, y: 60, w: 240, h: 160 },
    solid: true,
    door: { x: 460, y: 220 },
    interactRadius: 68,
    label: 'Office & Tech Desk',
    color: '#1e3a8a',
    accentColor: '#93c5fd',
    minigameId: 'circuit_puzzle',
    description: 'L-shaped pine desk and midnight blue walls. Home to Minecraft, soldering, the Free TV, and a suspicious Retro Doom cabinet.'
  },
  {
    id: 'garage',
    name: 'Garage Tech Station',
    district: 'home',
    kind: 'shop',
    bounds: { x: 640, y: 60, w: 260, h: 160 },
    solid: true,
    door: { x: 770, y: 220 },
    interactRadius: 72,
    label: 'Garage 3D Lab',
    color: '#475569',
    accentColor: '#38bdf8',
    shopId: 'garage_printer_lab',
    minigameId: 'print_lab',
    description: "Humming with Dad's Bambu X1C and Elliot's Bambu A1 mini! Calibrate beds and print family legends."
  },
  {
    id: 'home_porch',
    name: 'Family Porch',
    district: 'home',
    kind: 'home',
    bounds: { x: 340, y: 420, w: 380, h: 200 },
    solid: false,
    door: { x: 530, y: 420 },
    interactRadius: 76,
    label: 'Front Porch',
    color: '#a78bfa',
    accentColor: '#ede9fe',
    description: 'Sunny front porch where Mom (Kim) hands out hugs, snacks, and visiting twin nieces Lois & Faye wave hello.'
  },
  {
    id: 'treehouse',
    name: 'Backyard Treehouse',
    district: 'home',
    kind: 'treehouse',
    bounds: { x: 860, y: 360, w: 300, h: 260 },
    solid: true,
    door: { x: 1010, y: 620 },
    interactRadius: 84,
    label: 'Shed-Style Treehouse',
    color: '#854d0e',
    accentColor: '#f59e0b',
    shopId: 'treehouse_build',
    description: 'The legendary Shed-Style Treehouse build site! 10 stages plus Couch, TV, RGB LEDs, and 3D-printed upgrades.'
  },
  {
    id: 'sope_creek',
    name: 'Sope Creek Elementary',
    district: 'home',
    kind: 'minigame',
    bounds: { x: 1280, y: 80, w: 360, h: 200 },
    solid: true,
    door: { x: 1460, y: 280 },
    interactRadius: 74,
    label: 'Sope Creek School',
    color: '#dc2626',
    accentColor: '#fca5a5',
    minigameId: 'target_math',
    openSchedule: {
      days: [1, 2, 3, 4, 5],
      startMinute: 450,
      endMinute: 960
    },
    description: 'Home of the Target Program math exam and Game On with Mom! Open weekdays.'
  },
  {
    id: 'grace_marietta',
    name: 'Grace Marietta Church',
    district: 'home',
    kind: 'church',
    bounds: { x: 1240, y: 420, w: 460, h: 240 },
    solid: false,
    door: { x: 1470, y: 420 },
    interactRadius: 80,
    label: 'Grace Marietta',
    color: '#9333ea',
    accentColor: '#d8b4fe',
    openSchedule: {
      days: [0, 6],
      startMinute: 540,
      endMinute: 1200
    },
    description: 'Weekend hangout with David, Will, Joey, and Brian — plus legendary Church Sleepovers!'
  },
  {
    id: 'rohan_taj_house',
    name: "Rohan & Taj's House",
    district: 'home',
    kind: 'landmark',
    bounds: { x: 1260, y: 760, w: 380, h: 220 },
    solid: false,
    door: { x: 1450, y: 760 },
    interactRadius: 76,
    label: "Rohan & Taj's",
    color: '#0d9488',
    accentColor: '#5eead4',
    description: 'Knock to recruit Rohan or Taj as your squad buddy for 5 hours of bonus stat gains!'
  },
  {
    id: 'gp_center',
    name: 'GP Center',
    district: 'home',
    kind: 'landmark',
    bounds: { x: 80, y: 740, w: 420, h: 240 },
    solid: false,
    door: { x: 290, y: 740 },
    interactRadius: 82,
    label: 'GP Center (Dad)',
    color: '#0f172a',
    accentColor: '#22c55e',
    description: "Dad's maker headquarters! Help Kyle with Fusion 360 scripts, hear old Bits stories, and pick up RGB LED strips."
  }
];

const DOWNTOWN_ZONES: readonly ZoneDef[] = [
  {
    id: 'fugu_express',
    name: 'Fugu Express',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 160, y: 80, w: 300, h: 200 },
    solid: false,
    door: { x: 310, y: 280 },
    interactRadius: 74,
    label: 'Fugu Express',
    color: '#ea580c',
    accentColor: '#fed7aa',
    shopId: 'fugu_express',
    description: 'Welcome! Try to avoid the cheddar cheese and onions today.'
  },
  {
    id: 'home_depot',
    name: 'Home Depot',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 560, y: 80, w: 360, h: 200 },
    solid: false,
    door: { x: 740, y: 280 },
    interactRadius: 78,
    label: 'Home Depot',
    color: '#f97316',
    accentColor: '#ffedd5',
    shopId: 'home_depot',
    minigameId: 'home_depot_shift',
    description: 'Stock up on Nails, Screws, Lumber, and Filament — or work a lumber-stacking shift for big pay!'
  },
  {
    id: 'burger_strip',
    name: 'BurgerPallooza Strip',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 1020, y: 80, w: 380, h: 220 },
    solid: false,
    door: { x: 1210, y: 300 },
    interactRadius: 78,
    label: 'BurgerPallooza HQ',
    color: '#b91c1c',
    accentColor: '#fde047',
    shopId: 'burger_pallooza',
    minigameId: 'burger_tour',
    description: 'Rate every burger joint on the official 1 to 5 Awesome sauce scale! Mind the zucchini.'
  },
  {
    id: 'retro_arcade',
    name: 'Retro Arcade',
    district: 'downtown',
    kind: 'minigame',
    bounds: { x: 1460, y: 80, w: 280, h: 220 },
    solid: false,
    door: { x: 1600, y: 300 },
    interactRadius: 72,
    label: 'Retro Arcade',
    color: '#4c1d95',
    accentColor: '#22d3ee',
    minigameId: 'retro_doom_egg',
    description: 'Neon CRT glow and the legendary secret Retro Doom raycaster cabinet tucked behind the skeeball machine.'
  },
  {
    id: 'kiosk_moxie_burger',
    name: 'Moxie Burger Kiosk',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 200, y: 440, w: 220, h: 150 },
    solid: true,
    door: { x: 310, y: 590 },
    interactRadius: 68,
    label: 'Moxie Burger',
    color: '#d97706',
    accentColor: '#fef08a',
    shopId: 'burger_pallooza',
    description: 'Skip the zucchini even if Kyle says it will be different this time. Elliot wants the adult size burger.'
  },
  {
    id: 'kiosk_cookout_freddys',
    name: "Cookout & Freddy's Stop",
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 560, y: 440, w: 260, h: 150 },
    solid: true,
    door: { x: 690, y: 590 },
    interactRadius: 68,
    label: "Cookout / Freddy's",
    color: '#991b1b',
    accentColor: '#fecaca',
    shopId: 'burger_pallooza',
    description: "Cookout Doritos walkin taco headquarters paired with Freddy's fun skinny fries."
  },
  {
    id: 'kiosk_limerick_cfa',
    name: 'Limerick & Chick-fil-A',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 960, y: 440, w: 260, h: 150 },
    solid: true,
    door: { x: 1090, y: 590 },
    interactRadius: 68,
    label: 'Limerick / CFA',
    color: '#166534',
    accentColor: '#bbf7d0',
    shopId: 'burger_pallooza',
    description: 'Top-tier 5/5 Limerick Junction date-night stand alongside crowd-favorite Chick-fil-A.'
  },
  {
    id: 'slurpee_chickamauga',
    name: 'Chickamauga 7-Eleven',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 140, y: 740, w: 320, h: 200 },
    solid: false,
    door: { x: 300, y: 740 },
    interactRadius: 74,
    label: 'Chickamauga 7/11',
    color: '#047857',
    accentColor: '#f97316',
    shopId: 'slurpee_shop',
    minigameId: 'slurpee_run',
    description: 'Stop 1 on the Georgia 7/11 Slurpee Roadtrip! Layer cherry and blue raspberry without brain-freeze.'
  },
  {
    id: 'slurpee_coolidge',
    name: 'Coolidge Park Stand',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 640, y: 740, w: 320, h: 200 },
    solid: false,
    door: { x: 800, y: 740 },
    interactRadius: 74,
    label: 'Coolidge Park',
    color: '#0284c7',
    accentColor: '#7dd3fc',
    shopId: 'slurpee_shop',
    minigameId: 'slurpee_run',
    description: 'Stop 2 in Chattanooga! Sip Slurpees by the carousel and grab a riverfront snapshot.'
  },
  {
    id: 'slurpee_ringgold',
    name: 'Ringgold 7-Eleven',
    district: 'downtown',
    kind: 'shop',
    bounds: { x: 1140, y: 740, w: 320, h: 200 },
    solid: false,
    door: { x: 1300, y: 740 },
    interactRadius: 74,
    label: 'Ringgold 7/11',
    color: '#be123c',
    accentColor: '#fda4af',
    shopId: 'slurpee_shop',
    minigameId: 'slurpee_run',
    description: 'Stop 3 on the 7/11 Roadtrip finale! Claim your official Slurpee Stamp Pass.'
  }
];

const SPORTS_ZONES: readonly ZoneDef[] = [
  {
    id: 'sports_complex',
    name: 'Sports Complex',
    district: 'sports',
    kind: 'minigame',
    bounds: { x: 100, y: 120, w: 360, h: 220 },
    solid: true,
    door: { x: 280, y: 340 },
    interactRadius: 78,
    label: 'Basketball Court',
    color: '#2563eb',
    accentColor: '#bfdbfe',
    minigameId: 'basketball',
    description: 'Home of the Basketball Shootout! Bring an Airless Basketball or Bento focus for crisp swishes.'
  },
  {
    id: 'braves_diamond',
    name: 'Braves Diamond',
    district: 'sports',
    kind: 'park',
    bounds: { x: 960, y: 120, w: 460, h: 280 },
    solid: false,
    door: { x: 1190, y: 400 },
    interactRadius: 80,
    label: 'Braves Field',
    color: '#1e3a8a',
    accentColor: '#ef4444',
    minigameId: 'park_games',
    description: 'Fresh chalk lines, batting cages, and Coach Chen running afternoon homerun warmups.'
  },
  {
    id: 'puttshack',
    name: 'Puttshack Mini-Golf',
    district: 'sports',
    kind: 'park',
    bounds: { x: 100, y: 500, w: 320, h: 200 },
    solid: true,
    door: { x: 260, y: 700 },
    interactRadius: 72,
    label: 'Puttshack',
    color: '#7c3aed',
    accentColor: '#22d3ee',
    minigameId: 'park_games',
    description: 'High-tech glow mini-golf! Bank around bumpers and beat the family par record.'
  },
  {
    id: 'chess_gazebo',
    name: 'Chess Gazebo',
    district: 'sports',
    kind: 'park',
    bounds: { x: 560, y: 500, w: 300, h: 200 },
    solid: false,
    door: { x: 710, y: 500 },
    interactRadius: 74,
    label: 'Chess Gazebo',
    color: '#0f766e',
    accentColor: '#99f6e4',
    minigameId: 'park_games',
    description: 'Shaded wooden pavilion with built-in marble chessboards and crisp weekend puzzle timers.'
  },
  {
    id: 'supreme_court_pavilion',
    name: 'Sibling Supreme Court',
    district: 'sports',
    kind: 'minigame',
    bounds: { x: 1000, y: 540, w: 460, h: 260 },
    solid: false,
    door: { x: 1230, y: 540 },
    interactRadius: 82,
    label: 'Supreme Court',
    color: '#581c87',
    accentColor: '#facc15',
    minigameId: 'supreme_court',
    description: 'Powdered wigs, propeller hats, and the Smug-o-Meter! Tiny Rebel vs Ancient Authority.'
  },
  {
    id: 'dog_park',
    name: 'Bark & Zoomies Park',
    district: 'sports',
    kind: 'park',
    bounds: { x: 340, y: 840, w: 720, h: 260 },
    solid: false,
    door: { x: 700, y: 840 },
    interactRadius: 80,
    label: 'Dog Park',
    color: '#65a30d',
    accentColor: '#fde68a',
    minigameId: 'dog_chase',
    description: 'Beignet the lunch-bandit plus Kylo & Finn on full zoomies patrol. Bring a 3D-printed Dog Toy!'
  }
];

const WILDERNESS_ZONES: readonly ZoneDef[] = [
  {
    id: 'fall_creek_falls',
    name: 'Fall Creek Falls',
    district: 'wilderness',
    kind: 'wilderness',
    bounds: { x: 120, y: 120, w: 660, h: 360 },
    solid: false,
    door: { x: 450, y: 480 },
    interactRadius: 88,
    label: 'Fall Creek Falls',
    color: '#166534',
    accentColor: '#38bdf8',
    description: `Misty mountain waterfall trail. The round-trip hike takes 12 hours (${FALL_CREEK_TRIP_MINUTES} minutes) — pack freeze-dried rations!`
  },
  {
    id: 'campsite',
    name: 'Basecamp Supply Outpost',
    district: 'wilderness',
    kind: 'shop',
    bounds: { x: 160, y: 620, w: 500, h: 280 },
    solid: false,
    door: { x: 410, y: 620 },
    interactRadius: 80,
    label: 'Trail Kitchen',
    color: '#713f12',
    accentColor: '#fbbf24',
    shopId: 'freeze_dried_shop',
    description: 'Stock Mountain House and Backpackers Pantry pouches, salt & pepper shakers, and milk-check labels.'
  },
  {
    id: 'scenic_overlook',
    name: 'Scenic Overlook',
    district: 'wilderness',
    kind: 'wilderness',
    bounds: { x: 960, y: 220, w: 520, h: 280 },
    solid: false,
    door: { x: 1220, y: 220 },
    interactRadius: 80,
    label: 'Scenic Overlook',
    color: '#0e7490',
    accentColor: '#bae6fd',
    description: 'Panoramic ridge view stretching from North Georgia toward Chattanooga and the Smoky Mountains.'
  },
  {
    id: 'fire_tower',
    name: 'Ranger Fire Tower',
    district: 'wilderness',
    kind: 'minigame',
    bounds: { x: 980, y: 640, w: 520, h: 300 },
    solid: false,
    door: { x: 1240, y: 640 },
    interactRadius: 82,
    label: 'Fire Tower',
    color: '#b45309',
    accentColor: '#fca5a5',
    minigameId: 'fire_rescue',
    description: 'Practice the 911 (tap tap tap) alert drill with Fire Chief and extinguish rogue grill sparks!'
  }
];

// --- NPCs (EXACTLY 25 NPCs across 4 districts, every one inside a non-solid zone with >= 50px padding) ---

const HOME_NPCS: readonly NpcDef[] = [
  {
    id: 'mom_kim',
    name: 'Mom (Kim)',
    role: 'Treehouse CFO & Snack Architect',
    district: 'home',
    zoneId: 'home_porch',
    x: 520,
    y: 520,
    interactRadius: 50,
    color: '#a78bfa',
    accentColor: '#ede9fe',
    dialogId: 'dlg_mom_kim',
    bio: 'Always ready with Cuddles, Rest snacks, and the official Treehouse Couch approval.'
  },
  {
    id: 'cameo_lois',
    name: 'Lois',
    role: 'Visiting Twin Niece',
    district: 'home',
    zoneId: 'home_porch',
    x: 410,
    y: 520,
    interactRadius: 48,
    color: '#f472b6',
    accentColor: '#fce7f3',
    dialogId: 'dlg_cameo_lois',
    bio: 'Cheerful porch visitor cheering on every treehouse board nailed in place!'
  },
  {
    id: 'cameo_faye',
    name: 'Faye',
    role: 'Visiting Twin Niece',
    district: 'home',
    zoneId: 'home_porch',
    x: 630,
    y: 520,
    interactRadius: 48,
    color: '#fb7185',
    accentColor: '#ffe4e6',
    dialogId: 'dlg_cameo_faye',
    bio: 'Waves from the porch swing and rates every silly dance move 5/5!'
  },
  {
    id: 'dad_kyle',
    name: 'Dad (Kyle)',
    role: 'Fusion 360 & Maker Lead',
    district: 'home',
    zoneId: 'gp_center',
    x: 290,
    y: 845,
    interactRadius: 50,
    color: '#22c55e',
    accentColor: '#bbf7d0',
    dialogId: 'dlg_dad_kyle',
    bio: 'Firmly inside GP Center this time! Writes Fusion 360 scripts and still tries to sneak zucchini at Moxie Burger.'
  },
  {
    id: 'companion_rohan',
    name: 'Rohan',
    role: 'Backyard Neighbor Buddy',
    district: 'home',
    zoneId: 'rohan_taj_house',
    x: 1350,
    y: 875,
    interactRadius: 48,
    color: '#10b981',
    accentColor: '#a7f3d0',
    companionId: 'rohan',
    dialogId: 'dlg_companion_rohan',
    bio: 'Fastest treehouse hype buddy on the block! Boosts stat gains by +50% for 5 hours.'
  },
  {
    id: 'companion_taj',
    name: 'Taj',
    role: 'Backyard Neighbor Buddy',
    district: 'home',
    zoneId: 'rohan_taj_house',
    x: 1550,
    y: 875,
    interactRadius: 48,
    color: '#14b8a6',
    accentColor: '#99f6e4',
    companionId: 'taj',
    dialogId: 'dlg_companion_taj',
    bio: 'Always down for a quest sprint or Home Depot run! Grants +50% stat gains for 5 hours.'
  },
  {
    id: 'friend_david',
    name: 'David',
    role: 'Minecraft Crew & Sound Effects Legend',
    district: 'home',
    zoneId: 'grace_marietta',
    x: 1320,
    y: 510,
    interactRadius: 42,
    color: '#38bdf8',
    accentColor: '#e0f2fe',
    schedule: [{ days: [0, 6], startMinute: 540, endMinute: 1200 }],
    dialogId: 'dlg_friend_david',
    bio: 'Minecraft co-op partner famous for timing epic farts at peak comedy moments.'
  },
  {
    id: 'friend_will',
    name: 'Will',
    role: 'Pokemon Strategist',
    district: 'home',
    zoneId: 'grace_marietta',
    x: 1620,
    y: 510,
    interactRadius: 42,
    color: '#eab308',
    accentColor: '#fef9c3',
    schedule: [{ days: [0, 6], startMinute: 540, endMinute: 1200 }],
    dialogId: 'dlg_friend_will',
    bio: 'Brings Pokemon cards to Sunday School and warns everyone about asparagus pee.'
  },
  {
    id: 'friend_joey',
    name: 'Joey',
    role: 'Trivia & Big-Brain Advisor',
    district: 'home',
    zoneId: 'grace_marietta',
    x: 1350,
    y: 595,
    interactRadius: 42,
    color: '#818cf8',
    accentColor: '#e0e7ff',
    schedule: [{ days: [0, 6], startMinute: 540, endMinute: 1200 }],
    dialogId: 'dlg_friend_joey',
    bio: 'Hands out genuinely smart study tips and lightning-fast punchlines.'
  },
  {
    id: 'friend_brian',
    name: 'Brian',
    role: 'Hype Wave Captain',
    district: 'home',
    zoneId: 'grace_marietta',
    x: 1590,
    y: 595,
    interactRadius: 42,
    color: '#fb923c',
    accentColor: '#ffedd5',
    schedule: [{ days: [0, 6], startMinute: 540, endMinute: 1200 }],
    dialogId: 'dlg_friend_brian',
    bio: 'Hypes the crew up so hard your workshop tips and stamina skyrocket.'
  }
];

const DOWNTOWN_NPCS: readonly NpcDef[] = [
  {
    id: 'fugu_chef',
    name: 'Chef Kenji',
    role: 'Fugu Express Sushi Master',
    district: 'downtown',
    zoneId: 'fugu_express',
    x: 310,
    y: 175,
    interactRadius: 50,
    color: '#ea580c',
    accentColor: '#ffedd5',
    dialogId: 'dlg_fugu_chef',
    bio: 'Swears he keeps cheddar cheese and onions out of the California Roll... mostly.'
  },
  {
    id: 'home_depot_clerk',
    name: 'Apron Sam',
    role: 'Lumber Aisle Specialist',
    district: 'downtown',
    zoneId: 'home_depot',
    x: 740,
    y: 175,
    interactRadius: 50,
    color: '#f97316',
    accentColor: '#ffffff',
    dialogId: 'dlg_home_depot_clerk',
    bio: 'Can eyeball a 2x4 cut from 40 paces and always keeps filament spools stocked.'
  },
  {
    id: 'burger_judge',
    name: 'Judge Patty',
    role: 'BurgerPallooza Commissioner',
    district: 'downtown',
    zoneId: 'burger_strip',
    x: 1210,
    y: 185,
    interactRadius: 50,
    color: '#dc2626',
    accentColor: '#fde047',
    dialogId: 'dlg_burger_judge',
    bio: 'Carries a clipboard calibrated strictly to the 1-to-5 Awesome sauce scale.'
  },
  {
    id: 'arcade_wizard',
    name: 'Pixel Pat',
    role: 'Retro Arcade Tech',
    district: 'downtown',
    zoneId: 'retro_arcade',
    x: 1600,
    y: 185,
    interactRadius: 48,
    color: '#a855f7',
    accentColor: '#22d3ee',
    dialogId: 'dlg_arcade_wizard',
    bio: 'Maintains every glowing CRT and guards the secret Retro Doom Easter egg cabinet.'
  },
  {
    id: 'slurpee_clerk_north',
    name: 'Marcy Freeze',
    role: 'Chickamauga 7-Eleven Lead',
    district: 'downtown',
    zoneId: 'slurpee_chickamauga',
    x: 300,
    y: 845,
    interactRadius: 50,
    color: '#10b981',
    accentColor: '#f97316',
    dialogId: 'dlg_slurpee_clerk_north',
    bio: 'First stamp stop on the official Georgia 7/11 Slurpee Roadtrip!'
  },
  {
    id: 'slurpee_clerk_park',
    name: 'Devon Swirl',
    role: 'Coolidge Park Slurpee Guide',
    district: 'downtown',
    zoneId: 'slurpee_coolidge',
    x: 800,
    y: 845,
    interactRadius: 50,
    color: '#0ea5e9',
    accentColor: '#e0f2fe',
    dialogId: 'dlg_slurpee_clerk_park',
    bio: 'Recommends wild cherry bottom layers before hitting the Coolidge Park lawn.'
  },
  {
    id: 'slurpee_clerk_south',
    name: 'Tessa Frost',
    role: 'Ringgold 7-Eleven Captain',
    district: 'downtown',
    zoneId: 'slurpee_ringgold',
    x: 1300,
    y: 845,
    interactRadius: 50,
    color: '#f43f5e',
    accentColor: '#ffe4e6',
    dialogId: 'dlg_slurpee_clerk_south',
    bio: 'Stamps the final leg of the Slurpee Roadtrip with a celebratory dome lid!'
  }
];

const SPORTS_NPCS: readonly NpcDef[] = [
  {
    id: 'coach_chen',
    name: 'Coach Chen',
    role: 'Park Games & Hoops Coach',
    district: 'sports',
    zoneId: 'braves_diamond',
    x: 1190,
    y: 260,
    interactRadius: 52,
    color: '#2563eb',
    accentColor: '#fef08a',
    dialogId: 'dlg_coach_chen',
    bio: 'Runs the Braves batting drills, Puttshack challenges, and Basketball Shootout leaderboard.'
  },
  {
    id: 'court_bailiff',
    name: 'Bailiff Bo',
    role: 'Sibling Supreme Court Clerk',
    district: 'sports',
    zoneId: 'supreme_court_pavilion',
    x: 1120,
    y: 680,
    interactRadius: 50,
    color: '#facc15',
    accentColor: '#581c87',
    dialogId: 'dlg_court_bailiff',
    bio: 'Polishes the Smug-o-Meter balloon valve and calls "All rise for tiny rebels!"'
  },
  {
    id: 'logic_saurus',
    name: 'Logic-Saurus',
    role: 'Fossilized Debate Mascot',
    district: 'sports',
    zoneId: 'supreme_court_pavilion',
    x: 1340,
    y: 680,
    interactRadius: 50,
    color: '#16a34a',
    accentColor: '#fef9c3',
    dialogId: 'dlg_logic_saurus',
    bio: 'A T-Rex in a sharp courtroom suit declaring: "I am old, therefore I am a Fossil!"'
  },
  {
    id: 'beignet',
    name: 'Beignet',
    role: 'Amber Lunch-Bandit Dog',
    district: 'sports',
    zoneId: 'dog_park',
    x: 520,
    y: 970,
    interactRadius: 52,
    color: '#d97706',
    accentColor: '#fef3c7',
    isDog: true,
    breed: 'Golden Fluff Bandit',
    dialogId: 'dlg_beignet',
    bio: 'Sweetest eyes in Marietta, zero remorse around unattended sandwiches.'
  },
  {
    id: 'dog_kylo_finn',
    name: 'Kylo & Finn',
    role: 'Bounding Zoomies Duo',
    district: 'sports',
    zoneId: 'dog_park',
    x: 880,
    y: 970,
    interactRadius: 52,
    color: '#991b1b',
    accentColor: '#fee2e2',
    isDog: true,
    breed: 'Turbo Park Pups',
    dialogId: 'dlg_dog_kylo_finn',
    bio: 'Two unstoppable wagging rockets who happily trade chases for one 3D-printed squeaky toy.'
  }
];

const WILDERNESS_NPCS: readonly NpcDef[] = [
  {
    id: 'ranger_dana',
    name: 'Ranger Dana',
    role: 'Fall Creek Quartermaster',
    district: 'wilderness',
    zoneId: 'campsite',
    x: 410,
    y: 770,
    interactRadius: 52,
    color: '#65a30d',
    accentColor: '#fef3c7',
    dialogId: 'dlg_ranger_dana',
    bio: 'Packs Mountain House favorites, salt & pepper packets, and allergy check cards.'
  },
  {
    id: 'trail_guide_scout',
    name: 'Guide Scout',
    role: 'Scenic Ridge Cartographer',
    district: 'wilderness',
    zoneId: 'scenic_overlook',
    x: 1220,
    y: 365,
    interactRadius: 52,
    color: '#0891b2',
    accentColor: '#cffafe',
    dialogId: 'dlg_trail_guide_scout',
    bio: 'Collects family travel postcards from Flagstaff all the way to North Georgia!'
  },
  {
    id: 'fire_chief',
    name: 'Chief Miller',
    role: 'Treehouse Rescue Captain',
    district: 'wilderness',
    zoneId: 'fire_tower',
    x: 1240,
    y: 795,
    interactRadius: 52,
    color: '#dc2626',
    accentColor: '#facc15',
    dialogId: 'dlg_fire_chief',
    bio: 'Runs the 911 (tap tap tap) siren drill so the crew is ready whenever hamburgers get too spicy.'
  }
];

// --- Districts (4 interconnected districts, 1800 x 1200) ---

export const DISTRICTS: Record<DistrictId, DistrictDef> = {
  home: {
    id: 'home',
    name: 'Home Neighborhood',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    spawnX: DEFAULT_SPAWN_X,
    spawnY: DEFAULT_SPAWN_Y,
    bgColor: '#4d7c0f',
    groundColor: '#65a30d',
    zones: HOME_ZONES,
    obstacles: [
      { x: 660, y: 760, w: 90, h: 70 },
      { x: 960, y: 120, w: 120, h: 50 }
    ],
    npcs: HOME_NPCS,
    exits: HOME_EXITS,
    musicTrackId: 'theme_home_sunny'
  },
  downtown: {
    id: 'downtown',
    name: 'Downtown Marietta & Roadtrip Strip',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    spawnX: 160,
    spawnY: 360,
    bgColor: '#334155',
    groundColor: '#475569',
    zones: DOWNTOWN_ZONES,
    obstacles: [
      { x: 1400, y: 460, w: 180, h: 80 }
    ],
    npcs: DOWNTOWN_NPCS,
    exits: DOWNTOWN_EXITS,
    musicTrackId: 'theme_downtown_bop'
  },
  sports: {
    id: 'sports',
    name: 'Sports, Parks & Supreme Court',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    spawnX: 710,
    spawnY: 140,
    bgColor: '#15803d',
    groundColor: '#22c55e',
    zones: SPORTS_ZONES,
    obstacles: [
      { x: 1520, y: 200, w: 120, h: 80 },
      { x: 1320, y: 920, w: 160, h: 80 }
    ],
    npcs: SPORTS_NPCS,
    exits: SPORTS_EXITS,
    musicTrackId: 'theme_sports_hype'
  },
  wilderness: {
    id: 'wilderness',
    name: 'Fall Creek Wilderness',
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    spawnX: 160,
    spawnY: 1040,
    bgColor: '#14532d',
    groundColor: '#166534',
    zones: WILDERNESS_ZONES,
    obstacles: [
      { x: 800, y: 660, w: 90, h: 120 },
      { x: 1580, y: 680, w: 100, h: 120 }
    ],
    npcs: WILDERNESS_NPCS,
    exits: WILDERNESS_EXITS,
    musicTrackId: 'theme_wilderness_trail'
  }
};

// --- Fast-Travel Pins (25 pins, strictly clear of solids, obstacles, and exits) ---

export const FAST_TRAVEL_PINS: readonly FastTravelPin[] = [
  // Home (9)
  { id: 'pin_bedroom', name: 'Bedroom', district: 'home', x: 170, y: 265, zoneId: 'bedroom', unlockedByAct: 1, travelMinutes: 5 },
  { id: 'pin_office', name: 'Office', district: 'home', x: 460, y: 265, zoneId: 'office', unlockedByAct: 1, travelMinutes: 5 },
  { id: 'pin_garage', name: 'Garage 3D Lab', district: 'home', x: 770, y: 265, zoneId: 'garage', unlockedByAct: 1, travelMinutes: 5 },
  { id: 'pin_home_porch', name: 'Front Porch', district: 'home', x: 530, y: 390, zoneId: 'home_porch', unlockedByAct: 1, travelMinutes: 5 },
  { id: 'pin_treehouse', name: 'Backyard Treehouse', district: 'home', x: 1010, y: 660, zoneId: 'treehouse', unlockedByAct: 1, travelMinutes: 5 },
  { id: 'pin_sope_creek', name: 'Sope Creek Elementary', district: 'home', x: 1460, y: 325, zoneId: 'sope_creek', unlockedByAct: 1, travelMinutes: 10 },
  { id: 'pin_grace_marietta', name: 'Grace Marietta Church', district: 'home', x: 1470, y: 390, zoneId: 'grace_marietta', unlockedByAct: 1, travelMinutes: 10 },
  { id: 'pin_rohan_taj', name: "Rohan & Taj's House", district: 'home', x: 1450, y: 725, zoneId: 'rohan_taj_house', unlockedByAct: 1, travelMinutes: 10 },
  { id: 'pin_gp_center', name: 'GP Center (Dad)', district: 'home', x: 290, y: 710, zoneId: 'gp_center', unlockedByAct: 1, travelMinutes: 10 },

  // Downtown (7)
  { id: 'pin_fugu_express', name: 'Fugu Express', district: 'downtown', x: 310, y: 320, zoneId: 'fugu_express', unlockedByAct: 1, travelMinutes: 15 },
  { id: 'pin_home_depot', name: 'Home Depot', district: 'downtown', x: 740, y: 320, zoneId: 'home_depot', unlockedByAct: 1, travelMinutes: 15 },
  { id: 'pin_burger_strip', name: 'BurgerPallooza Strip', district: 'downtown', x: 1210, y: 340, zoneId: 'burger_strip', unlockedByAct: 2, travelMinutes: 15 },
  { id: 'pin_retro_arcade', name: 'Retro Arcade', district: 'downtown', x: 1600, y: 340, zoneId: 'retro_arcade', unlockedByAct: 2, travelMinutes: 15 },
  { id: 'pin_slurpee_chickamauga', name: 'Chickamauga 7-Eleven', district: 'downtown', x: 300, y: 700, zoneId: 'slurpee_chickamauga', unlockedByAct: 2, travelMinutes: 20 },
  { id: 'pin_slurpee_coolidge', name: 'Coolidge Park Stand', district: 'downtown', x: 800, y: 700, zoneId: 'slurpee_coolidge', unlockedByAct: 2, travelMinutes: 20 },
  { id: 'pin_slurpee_ringgold', name: 'Ringgold 7-Eleven', district: 'downtown', x: 1300, y: 700, zoneId: 'slurpee_ringgold', unlockedByAct: 2, travelMinutes: 20 },

  // Sports (5)
  { id: 'pin_sports_complex', name: 'Sports Complex', district: 'sports', x: 280, y: 385, zoneId: 'sports_complex', unlockedByAct: 1, travelMinutes: 15 },
  { id: 'pin_braves_diamond', name: 'Braves Diamond', district: 'sports', x: 1190, y: 440, zoneId: 'braves_diamond', unlockedByAct: 3, travelMinutes: 20 },
  { id: 'pin_puttshack', name: 'Puttshack', district: 'sports', x: 260, y: 745, zoneId: 'puttshack', unlockedByAct: 3, travelMinutes: 20 },
  { id: 'pin_supreme_court', name: 'Sibling Supreme Court', district: 'sports', x: 1230, y: 505, zoneId: 'supreme_court_pavilion', unlockedByAct: 2, travelMinutes: 15 },
  { id: 'pin_dog_park', name: 'Bark & Zoomies Park', district: 'sports', x: 700, y: 805, zoneId: 'dog_park', unlockedByAct: 1, travelMinutes: 15 },

  // Wilderness (4)
  { id: 'pin_fall_creek_falls', name: 'Fall Creek Falls', district: 'wilderness', x: 450, y: 520, zoneId: 'fall_creek_falls', unlockedByAct: 4, travelMinutes: 30 },
  { id: 'pin_campsite', name: 'Basecamp Supply Outpost', district: 'wilderness', x: 410, y: 580, zoneId: 'campsite', unlockedByAct: 4, travelMinutes: 25 },
  { id: 'pin_scenic_overlook', name: 'Scenic Overlook', district: 'wilderness', x: 1220, y: 185, zoneId: 'scenic_overlook', unlockedByAct: 4, travelMinutes: 25 },
  { id: 'pin_fire_tower', name: 'Ranger Fire Tower', district: 'wilderness', x: 1240, y: 600, zoneId: 'fire_tower', unlockedByAct: 4, travelMinutes: 25 }
];
