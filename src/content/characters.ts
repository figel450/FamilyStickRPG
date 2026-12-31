import { CHARACTER_PRESETS } from '../engine/state';
import type { CharacterId, CompanionId, CompanionState, NpcDef } from '../engine/types';
import { DISTRICTS } from './districts';

export interface PlayableCharacterProfile {
  readonly id: CharacterId;
  readonly name: string;
  readonly nickname: string;
  readonly themeColor: string;
  readonly presetAccentColor: string;
  readonly signatureGear: string;
  readonly headTiltDeg: number;
  readonly intel: number;
  readonly strength: number;
  readonly crafting: number;
  readonly maxEnergy: number;
  readonly startingDollars: number;
  readonly favoriteFood: string;
  readonly bonusFood: string;
  readonly officeActivity: string;
  readonly hobbies: readonly string[];
  readonly bio: string;
}

export const PLAYABLE_CHARACTERS: Readonly<Record<CharacterId, PlayableCharacterProfile>> = {
  asher: {
    id: 'asher',
    name: CHARACTER_PRESETS.asher.name,
    nickname: 'Comeback Champion',
    themeColor: '#3b82f6',
    presetAccentColor: CHARACTER_PRESETS.asher.accentColor,
    signatureGear: 'Blue Backpack',
    headTiltDeg: CHARACTER_PRESETS.asher.headTiltDeg,
    intel: CHARACTER_PRESETS.asher.intel,
    strength: CHARACTER_PRESETS.asher.strength,
    crafting: CHARACTER_PRESETS.asher.crafting,
    maxEnergy: CHARACTER_PRESETS.asher.maxEnergy,
    startingDollars: CHARACTER_PRESETS.asher.startingDollars,
    favoriteFood: 'Steamed Dumplings',
    bonusFood: 'Doritos Walking Taco',
    officeActivity: 'Play Minecraft',
    hobbies: ['Minecraft', 'Pokemon RPG stat design', 'Basketball', 'Dumpling runs'],
    bio: 'Younger brother rocking a blue backpack and a -3.5° signature head tilt. Specializes in comeback rallies, Minecraft builds, Pokemon damage math, and 4-hour Dumpling Power!'
  },
  elliot: {
    id: 'elliot',
    name: CHARACTER_PRESETS.elliot.name,
    nickname: 'Engineer Extraordinaire',
    themeColor: '#ef4444',
    presetAccentColor: CHARACTER_PRESETS.elliot.accentColor,
    signatureGear: 'Red Backward Cap',
    headTiltDeg: CHARACTER_PRESETS.elliot.headTiltDeg,
    intel: CHARACTER_PRESETS.elliot.intel,
    strength: CHARACTER_PRESETS.elliot.strength,
    crafting: CHARACTER_PRESETS.elliot.crafting,
    maxEnergy: CHARACTER_PRESETS.elliot.maxEnergy,
    startingDollars: CHARACTER_PRESETS.elliot.startingDollars,
    favoriteFood: 'Chef Bento Box',
    bonusFood: 'Adult-Size Burger & Chicken Tikka Masala (4.9/5)',
    officeActivity: 'Solder Circuits',
    hobbies: ['Soldering circuits', 'Bambu A1 mini 3D printing', 'AI troubleshooting', 'Game dev'],
    bio: 'Older brother wearing a red backward cap with a 0.0° level head. Lover of AI, IT guy, Outstanding Solderer, Troubleshooting Pro, and powerhouse Bento Box focus!'
  }
};

export interface CastProfile {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  readonly tagline: string;
  readonly favoriteDetail: string;
}

export const CAST_PROFILES: Readonly<Record<string, CastProfile>> = {
  mom_kim: {
    id: 'mom_kim',
    name: 'Mom (Kim)',
    role: 'Porch Host & Couch Approver',
    color: '#a78bfa',
    tagline: 'Mom gave you a big hug!',
    favoriteDetail: 'Purple crew color, warm Rest snacks, and the legendary 911 (tap tap tap) hero call.'
  },
  dad_kyle: {
    id: 'dad_kyle',
    name: 'Dad (Kyle)',
    role: 'GP Center Maker Lead',
    color: '#22c55e',
    tagline: 'Want to help me with some Fusion 360 scripts?',
    favoriteDetail: 'Green crew color, Bambu X1C tinkerer, and eternal Moxie Burger zucchini optimist.'
  },
  companion_rohan: {
    id: 'companion_rohan',
    name: 'Rohan',
    role: 'Neighbor Companion',
    color: '#10b981',
    tagline: 'Ready for a treehouse sprint!',
    favoriteDetail: 'Grants +50% stat gains and 10% energy discount for 300m.'
  },
  companion_taj: {
    id: 'companion_taj',
    name: 'Taj',
    role: 'Neighbor Companion',
    color: '#14b8a6',
    tagline: 'Call me when the lumber arrives!',
    favoriteDetail: 'Grants +50% stat gains and 10% energy discount for 300m.'
  },
  friend_david: {
    id: 'friend_david',
    name: 'David',
    role: 'Grace Marietta Crew',
    color: '#38bdf8',
    tagline: 'One more round of Minecraft!',
    favoriteDetail: 'Known across the lawn for legendary comedy timing and epic fart sound effects.'
  },
  friend_will: {
    id: 'friend_will',
    name: 'Will',
    role: 'Grace Marietta Crew',
    color: '#eab308',
    tagline: 'Want to trade Pokemon strategies?',
    favoriteDetail: 'Trivia master with an unforgettable asparagus pee cautionary tale.'
  },
  friend_joey: {
    id: 'friend_joey',
    name: 'Joey',
    role: 'Grace Marietta Crew',
    color: '#818cf8',
    tagline: 'Here is a shortcut nobody noticed.',
    favoriteDetail: 'Peak study tips and rapid-fire comedy at Sunday School.'
  },
  friend_brian: {
    id: 'friend_brian',
    name: 'Brian',
    role: 'Grace Marietta Crew',
    color: '#fb923c',
    tagline: 'HYPE WAVE INCOMING!',
    favoriteDetail: 'Brings workshop tips, encouragement, and maximum stamina and cheer.'
  },
  cameo_lois: {
    id: 'cameo_lois',
    name: 'Lois',
    role: 'Twin Niece Cameo',
    color: '#f472b6',
    tagline: 'Go build that treehouse!',
    favoriteDetail: 'Cheering from the front porch swing with big smiles.'
  },
  cameo_faye: {
    id: 'cameo_faye',
    name: 'Faye',
    role: 'Twin Niece Cameo',
    color: '#fb7185',
    tagline: 'Do the silly robot dance again!',
    favoriteDetail: 'Official porch judge of victory emotes.'
  },
  fugu_chef: {
    id: 'fugu_chef',
    name: 'Chef Kenji',
    role: 'Fugu Express Chef',
    color: '#ea580c',
    tagline: 'Welcome! Try to avoid the cheddar cheese and onions today.',
    favoriteDetail: 'Serves California Rolls, Dumplings, Bento Boxes, and the daring Mystery Roll.'
  },
  home_depot_clerk: {
    id: 'home_depot_clerk',
    name: 'Apron Sam',
    role: 'Home Depot Specialist',
    color: '#f97316',
    tagline: 'Stack two-by-fours, grab filament, build legends!',
    favoriteDetail: 'Never judges a 110-nail cart.'
  },
  burger_judge: {
    id: 'burger_judge',
    name: 'Judge Patty',
    role: 'BurgerPallooza Judge',
    color: '#dc2626',
    tagline: 'Is it a 3 baseline or a 5 Awesome sauce?',
    favoriteDetail: 'Logs every review on the official family BurgerPallooza chart.'
  },
  arcade_wizard: {
    id: 'arcade_wizard',
    name: 'Pixel Pat',
    role: 'Retro Arcade Wizard',
    color: '#a855f7',
    tagline: 'Keep your quarters warm and watch the secret wall.',
    favoriteDetail: 'Caretaker of the hidden Retro Doom raycaster tribute cabinet.'
  },
  slurpee_clerk_north: {
    id: 'slurpee_clerk_north',
    name: 'Marcy Freeze',
    role: 'Chickamauga 7-Eleven',
    color: '#10b981',
    tagline: 'Stop one of the GA 7/11 Slurpee Roadtrip!',
    favoriteDetail: 'Swears by double-swirl dome lids.'
  },
  slurpee_clerk_park: {
    id: 'slurpee_clerk_park',
    name: 'Devon Swirl',
    role: 'Coolidge Park Stand',
    color: '#0ea5e9',
    tagline: 'Half cherry, half blue raspberry, zero regrets.',
    favoriteDetail: 'Chattanooga riverfront pit stop host.'
  },
  slurpee_clerk_south: {
    id: 'slurpee_clerk_south',
    name: 'Tessa Frost',
    role: 'Ringgold 7-Eleven',
    color: '#f43f5e',
    tagline: 'Final stamp unlocked!',
    favoriteDetail: 'Celebrates every completed roadtrip loop.'
  },
  coach_chen: {
    id: 'coach_chen',
    name: 'Coach Chen',
    role: 'Sports & Park Games Coach',
    color: '#2563eb',
    tagline: 'Eyes on the rim and follow through!',
    favoriteDetail: 'Coordinates Braves diamond swings, Puttshack par runs, and Basketball shootouts.'
  },
  court_bailiff: {
    id: 'court_bailiff',
    name: 'Bailiff Bo',
    role: 'Sibling Supreme Court',
    color: '#facc15',
    tagline: 'All rise for the Sibling Supreme Court!',
    favoriteDetail: 'Operates the Smug-o-Meter balloon valve.'
  },
  logic_saurus: {
    id: 'logic_saurus',
    name: 'Logic-Saurus',
    role: 'Courtroom T-Rex',
    color: '#16a34a',
    tagline: 'I am old, therefore I am a Fossil!',
    favoriteDetail: 'Wears a pinstripe suit and loses immediately to actual evidence.'
  },
  beignet: {
    id: 'beignet',
    name: 'Beignet',
    role: 'Amber Lunch-Bandit Dog',
    color: '#d97706',
    tagline: 'Sniff... is that a lunchbox?',
    favoriteDetail: 'Legendary golden fluff who distracts completely for one squeaky Dog Toy.'
  },
  dog_kylo_finn: {
    id: 'dog_kylo_finn',
    name: 'Kylo & Finn',
    role: 'Bounding Duo Dogs',
    color: '#991b1b',
    tagline: 'BORK! Zoomies race across the park!',
    favoriteDetail: 'Double the paws, double the excitement, instant friends with a Dog Toy.'
  },
  ranger_dana: {
    id: 'ranger_dana',
    name: 'Ranger Dana',
    role: 'Basecamp Quartermaster',
    color: '#65a30d',
    tagline: 'Do not forget salt and pepper for the Alfredo!',
    favoriteDetail: 'Stocks Mountain House and Backpackers Pantry pouches.'
  },
  trail_guide_scout: {
    id: 'trail_guide_scout',
    name: 'Guide Scout',
    role: 'Overlook Guide',
    color: '#0891b2',
    tagline: 'From Flagstaff to Marietta, every trail tells a story.',
    favoriteDetail: 'Curates the 12-stop family postcard binder.'
  },
  fire_chief: {
    id: 'fire_chief',
    name: 'Chief Miller',
    role: 'Fire Tower Captain',
    color: '#dc2626',
    tagline: 'Weeeeeeee oooooooooo! Ready for rescue?',
    favoriteDetail: 'Trains rapid 911 (tap tap tap) response for any runaway burger incident.'
  }
};

export const NPC_ROSTER: readonly NpcDef[] = [
  ...DISTRICTS.home.npcs,
  ...DISTRICTS.downtown.npcs,
  ...DISTRICTS.sports.npcs,
  ...DISTRICTS.wilderness.npcs
];

export const COMPANION_PRESETS: Readonly<Record<CompanionId, CompanionState>> = {
  rohan: {
    id: 'rohan',
    name: 'Rohan',
    remainingMinutes: 300,
    statGainBonus: 0.5,
    energyDiscount: 0.1
  },
  taj: {
    id: 'taj',
    name: 'Taj',
    remainingMinutes: 300,
    statGainBonus: 0.5,
    energyDiscount: 0.1
  }
};

export const DOG_ENCOUNTER_IDS = ['beignet', 'dog_kylo_finn', 'kylo', 'finn'] as const;
export type DogEncounterId = (typeof DOG_ENCOUNTER_IDS)[number];
