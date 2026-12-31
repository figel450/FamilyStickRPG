import type { DailyBountyDef, QuestDef, StoryAct } from '../engine/types';

export interface ActDefinition {
  readonly act: StoryAct;
  readonly title: string;
  readonly subtitle: string;
  readonly targetMinutes: number;
  readonly districtFocus: readonly string[];
  readonly summary: string;
  readonly ngPlusRematchNote: string;
}

export const ACT_DEFINITIONS: readonly ActDefinition[] = [
  {
    act: 1,
    title: 'Backyard Blueprints',
    subtitle: 'Garage printers, porch hugs, and Stage 1 framing',
    targetMinutes: 55,
    districtFocus: ['home', 'downtown'],
    summary: 'Wake up on the L-shaped pine desk morning, meet Mom, Dad, and visiting Lois & Faye, stock Home Depot supplies, print your first Squeaky Dog Toy, and raise the Shed-Style Treehouse framing.',
    ngPlusRematchNote: 'NG+ adds speedier days or legacy $500 gates for nostalgic bragging rights.'
  },
  {
    act: 2,
    title: 'BurgerPallooza & Slurpee Run',
    subtitle: 'Downtown taste-testing, 7/11 stops, and Sibling Court',
    targetMinutes: 65,
    districtFocus: ['downtown', 'sports'],
    summary: 'Rate every legendary burger stop on the 1-to-5 Awesome sauce scale, skip Moxie zucchini, chase all three GA 7/11 Slurpee stamps, and overrule Judge Logic-ator.',
    ngPlusRematchNote: 'NG+ mutator Cheap Mystery Roll keeps the Fugu gamble spicy!'
  },
  {
    act: 3,
    title: 'Raise the Treehouse!',
    subtitle: 'Couch, Free TV, RGB LEDs, and The Evil Hamburger',
    targetMinutes: 70,
    districtFocus: ['home', 'sports'],
    summary: 'Play park games across Braves Diamond, Puttshack, and Chess Gazebo, hit Stage 10, install the Couch, TV, and RGB LEDs — then defend the house when Evil Hamburger Part 1 crashes the party!',
    ngPlusRematchNote: 'Spicy Bosses starts Evil Hamburger Part 1 hyped up right out of the bun.'
  },
  {
    act: 4,
    title: 'Fall Creek Falls Expedition',
    subtitle: '12-hour waterfall hike, camp rations, and fire drills',
    targetMinutes: 65,
    districtFocus: ['wilderness'],
    summary: 'Pack Mountain House pouches (remember Salt & Pepper for Alfredo!), watch the milk label, survive the Mango Sticky Rice prank, hike the 12-hour (720 minute) waterfall trail, and train with Chief Miller.',
    ngPlusRematchNote: 'Iron Stomach mutator softens surprise cheddar/onion mishaps on the trail.'
  },
  {
    act: 5,
    title: 'Evil Hamburger Part 2: Super Power Juice',
    subtitle: 'Crew assemble, Supreme rematch, and Family Wrapped',
    targetMinutes: 70,
    districtFocus: ['home', 'sports', 'wilderness'],
    summary: 'Investigate the fizzy Super Power Juice sample, defeat Supreme Logic-Saurus, rally every friend and neighbor, clear the Retro Arcade secret cabinet, and conquer the grand 3-phase Evil Hamburger Part 2 rematch to unlock NG+!',
    ngPlusRematchNote: 'Hard Bosses + Speedrun 20 Days turn the grand finale into a true sibling showdown!'
  }
];

// --- EXACTLY 25 MAIN QUESTS (strictly linear acyclic DAG; ONLY mq_01 has autoAccept: true) ---

export const MAIN_QUESTS: Readonly<Record<string, QuestDef>> = {
  // === Act 1 (mq_01..mq_05) ===
  mq_01_backyard_blueprints: {
    id: 'mq_01_backyard_blueprints',
    title: 'Backyard Blueprints',
    description: 'Check in with Mom (Kim) on the Front Porch and Dad (Kyle) inside GP Center.',
    act: 1,
    kind: 'main',
    autoAccept: true,
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_talk_mom', description: 'Say hi to Mom (Kim) on the Front Porch', target: 1, flagKey: 'flag_talked_mom_intro' },
      { id: 'obj_talk_dad', description: 'Visit Dad (Kyle) inside GP Center', target: 1, flagKey: 'flag_talked_dad_intro' }
    ],
    rewards: { dollars: 25, xp: 40, fun: 10 }
  },
  mq_02_pine_desk_warmup: {
    id: 'mq_02_pine_desk_warmup',
    title: 'Midnight Blue Circuit Check',
    description: 'Test your brain at the L-shaped pine desk circuit puzzle in the Office.',
    act: 1,
    kind: 'main',
    prerequisiteQuestId: 'mq_01_backyard_blueprints',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_circuit', description: 'Clear the Office Circuit Puzzle minigame', target: 1, minigameId: 'circuit_puzzle' }
    ],
    rewards: { dollars: 20, xp: 45, intel: 3, crafting: 2, fun: 8 }
  },
  mq_03_bambu_dog_toy: {
    id: 'mq_03_bambu_dog_toy',
    title: 'First Print on the A1 mini',
    description: 'Print a squeaky Dog Toy in the Garage so Beignet, Kylo & Finn let you pass.',
    act: 1,
    kind: 'main',
    prerequisiteQuestId: 'mq_02_pine_desk_warmup',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_print_dog_toy', description: 'Craft 1 Squeaky Dog Toy', target: 1, itemId: 'dog_toy' }
    ],
    rewards: { dollars: 30, xp: 55, crafting: 3, fun: 12 }
  },
  mq_04_home_depot_run: {
    id: 'mq_04_home_depot_run',
    title: 'Home Depot Lumber Dash',
    description: 'Head Downtown to work a shift at Home Depot and grab supplies for framing.',
    act: 1,
    kind: 'main',
    prerequisiteQuestId: 'mq_03_bambu_dog_toy',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_hd_shift', description: 'Complete a Home Depot Shift minigame', target: 1, minigameId: 'home_depot_shift' }
    ],
    rewards: { dollars: 35, xp: 60, strength: 2, crafting: 2 }
  },
  mq_05_stage_one_treehouse: {
    id: 'mq_05_stage_one_treehouse',
    title: 'Raise the Foundation',
    description: 'Upgrade the Backyard Shed-Style Treehouse to Stage 2 and finish Act 1!',
    act: 1,
    kind: 'main',
    prerequisiteQuestId: 'mq_04_home_depot_run',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_th_stage2', description: 'Upgrade Treehouse to Stage 2', target: 1, treehouseStage: 2 },
      { id: 'obj_flagstaff', description: 'Collect the Flagstaff, AZ postcard', target: 1, collectibleId: 'postcard_flagstaff_az' }
    ],
    rewards: { dollars: 45, xp: 80, fun: 15, crafting: 3, flag: 'act1_ready' }
  },

  // === Act 2 (mq_06..mq_10) ===
  mq_06_fugu_welcome: {
    id: 'mq_06_fugu_welcome',
    title: 'Zero Cheddar, Zero Onions',
    description: 'Stop by Fugu Express and try Chef Kenji’s menu without triggering an onion surprise.',
    act: 2,
    kind: 'main',
    prerequisiteQuestId: 'mq_05_stage_one_treehouse',
    giverNpcId: 'fugu_chef',
    objectives: [
      { id: 'obj_fugu_visit', description: 'Dine at Fugu Express', target: 1, flagKey: 'flag_visited_fugu' }
    ],
    rewards: { dollars: 30, xp: 65, fun: 12 }
  },
  mq_07_burger_pallooza_kickoff: {
    id: 'mq_07_burger_pallooza_kickoff',
    title: 'BurgerPallooza Tour Kickoff',
    description: 'Run the BurgerPallooza Taste Tour minigame and log your first official Awesome sauce scores.',
    act: 2,
    kind: 'main',
    prerequisiteQuestId: 'mq_06_fugu_welcome',
    giverNpcId: 'burger_judge',
    objectives: [
      { id: 'obj_burger_minigame', description: 'Play the Burger Tour minigame', target: 1, minigameId: 'burger_tour' }
    ],
    rewards: { dollars: 45, xp: 75, fun: 16 }
  },
  mq_08_slurpee_roadtrip: {
    id: 'mq_08_slurpee_roadtrip',
    title: 'GA 7/11 Slurpee Roadtrip',
    description: 'Stamp Chickamauga 7-Eleven, Coolidge Park, and Ringgold 7-Eleven in one frosty streak!',
    act: 2,
    kind: 'main',
    prerequisiteQuestId: 'mq_07_burger_pallooza_kickoff',
    giverNpcId: 'slurpee_clerk_north',
    objectives: [
      { id: 'obj_slurpee_run', description: 'Complete the Slurpee Run minigame', target: 1, minigameId: 'slurpee_run' },
      { id: 'obj_orlando_card', description: 'Collect the Orlando / Sanford, FL postcard', target: 1, collectibleId: 'postcard_orlando_sanford_fl' }
    ],
    rewards: { dollars: 50, xp: 85, fun: 18, keyItems: ['slurpee_pass'] }
  },
  mq_09_target_exam: {
    id: 'mq_09_target_exam',
    title: 'Sope Creek Target Challenge',
    description: 'Sharpen your math skills with the timed Target Math minigame.',
    act: 2,
    kind: 'main',
    prerequisiteQuestId: 'mq_08_slurpee_roadtrip',
    giverNpcId: 'friend_joey',
    objectives: [
      { id: 'obj_target_math', description: 'Clear Target Math at Sope Creek', target: 1, minigameId: 'target_math' }
    ],
    rewards: { dollars: 45, xp: 85, intel: 5, keyItems: ['target_badge'] }
  },
  mq_10_supreme_court_round1: {
    id: 'mq_10_supreme_court_round1',
    title: 'Sibling Supreme Court: Round 1',
    description: 'Take the stand against Judge Logic-ator and deflate the powdered-wig Smug-o-Meter!',
    act: 2,
    kind: 'main',
    prerequisiteQuestId: 'mq_09_target_exam',
    giverNpcId: 'court_bailiff',
    objectives: [
      { id: 'obj_sc_mini', description: 'Clear the Supreme Court debate minigame', target: 1, minigameId: 'supreme_court' },
      { id: 'obj_sc1_boss', description: 'Defeat Judge Logic-ator', target: 1, bossId: 'supreme_court_1' }
    ],
    rewards: { dollars: 75, xp: 110, fun: 20, flag: 'act2_ready' }
  },

  // === Act 3 (mq_11..mq_15) ===
  mq_11_park_and_hoops: {
    id: 'mq_11_park_and_hoops',
    title: 'Sports Complex Warmup',
    description: 'Sink crisp jumpers at the Sports Complex and dodge zoomies at the Dog Park.',
    act: 3,
    kind: 'main',
    prerequisiteQuestId: 'mq_10_supreme_court_round1',
    giverNpcId: 'coach_chen',
    objectives: [
      { id: 'obj_bball', description: 'Complete the Basketball Shootout minigame', target: 1, minigameId: 'basketball' },
      { id: 'obj_dog_chase', description: 'Complete the Dog Chase minigame', target: 1, minigameId: 'dog_chase' }
    ],
    rewards: { dollars: 55, xp: 95, strength: 4, fun: 15 }
  },
  mq_12_garage_print_master: {
    id: 'mq_12_garage_print_master',
    title: 'Calibrate the Bambu Fleet',
    description: 'Master bed calibration in the Garage Print Lab and craft an Airless Basketball.',
    act: 3,
    kind: 'main',
    prerequisiteQuestId: 'mq_11_park_and_hoops',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_print_lab', description: 'Clear the Print Lab minigame', target: 1, minigameId: 'print_lab' },
      { id: 'obj_airless_ball', description: 'Print the Airless Basketball', target: 1, itemId: 'airless_basketball_item' }
    ],
    rewards: { dollars: 65, xp: 100, crafting: 4 }
  },
  mq_13_treehouse_stage_10: {
    id: 'mq_13_treehouse_stage_10',
    title: 'Finish Stage 10 Framing',
    description: 'Push the Shed-Style Treehouse all the way up to Stage 10!',
    act: 3,
    kind: 'main',
    prerequisiteQuestId: 'mq_12_garage_print_master',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_th_10', description: 'Reach Treehouse Stage 10', target: 1, treehouseStage: 10 },
      { id: 'obj_atlanta_card', description: 'Collect the Metro Atlanta, GA postcard', target: 1, collectibleId: 'postcard_metro_atlanta_ga' }
    ],
    rewards: { dollars: 95, xp: 130, crafting: 5, fun: 20, keyItems: ['treehouse_key'] }
  },
  mq_14_couch_tv_leds: {
    id: 'mq_14_couch_tv_leds',
    title: 'Couch, Free TV & RGB LEDs',
    description: 'Install the Couch from Mom, Free TV from the Office, and RGB LEDs from Dad.',
    act: 3,
    kind: 'main',
    prerequisiteQuestId: 'mq_13_treehouse_stage_10',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_upgrades', description: 'Install Couch, TV, and LEDs in the Treehouse', target: 1, flagKey: 'evil_hamburger_part1_unlocked' }
    ],
    rewards: { dollars: 80, xp: 115, fun: 20 }
  },
  mq_15_evil_hamburger_part1: {
    id: 'mq_15_evil_hamburger_part1',
    title: 'The Evil Hamburger (Part 1)',
    description: 'He was on the couch, broke the TV, and lighted the fire! Call 911 (tap tap tap)!',
    act: 3,
    kind: 'main',
    prerequisiteQuestId: 'mq_14_couch_tv_leds',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_eh1', description: 'Defeat The Evil Hamburger (Part 1)', target: 1, bossId: 'evil_hamburger_part1' },
      { id: 'obj_fire_rescue', description: 'Clear the Fire Rescue siren minigame', target: 1, minigameId: 'fire_rescue' }
    ],
    rewards: { dollars: 130, xp: 180, fun: 30, flag: 'act3_ready' }
  },

  // === Act 4 (mq_16..mq_20) ===
  mq_16_trail_provisions: {
    id: 'mq_16_trail_provisions',
    title: 'Basecamp Provisions',
    description: 'Grab a Trail Salt & Pepper Shaker before tackling the Fall Creek waterfall hike.',
    act: 4,
    kind: 'main',
    prerequisiteQuestId: 'mq_15_evil_hamburger_part1',
    giverNpcId: 'ranger_dana',
    objectives: [
      { id: 'obj_salt_pepper', description: 'Obtain the Trail Salt & Pepper Shaker', target: 1, itemId: 'item_salt_pepper' }
    ],
    rewards: { dollars: 45, xp: 90, fun: 12 }
  },
  mq_17_fall_creek_hike: {
    id: 'mq_17_fall_creek_hike',
    title: 'Fall Creek Falls 12-Hour Hike',
    description: 'Complete the full 12 hours (720 minutes) scenic waterfall loop!',
    act: 4,
    kind: 'main',
    prerequisiteQuestId: 'mq_16_trail_provisions',
    giverNpcId: 'trail_guide_scout',
    objectives: [
      { id: 'obj_hike_flag', description: 'Complete the Fall Creek Falls hike', target: 1, flagKey: 'flag_completed_fall_creek_hike' }
    ],
    rewards: { dollars: 85, xp: 140, strength: 6, fun: 25 }
  },
  mq_18_mango_prank_lesson: {
    id: 'mq_18_mango_prank_lesson',
    title: 'Not Classified As A Treat',
    description: 'Check the Freeze-Dried allergy labels and survive the Mango Sticky Rice test.',
    act: 4,
    kind: 'main',
    prerequisiteQuestId: 'mq_17_fall_creek_hike',
    giverNpcId: 'ranger_dana',
    objectives: [
      { id: 'obj_label_check', description: 'Complete the dairy & prank check with Ranger Dana', target: 1, flagKey: 'flag_checked_trail_labels' }
    ],
    rewards: { dollars: 55, xp: 100, intel: 4, fun: 14 }
  },
  mq_19_overlook_postcards: {
    id: 'mq_19_overlook_postcards',
    title: 'Ridge Lookout Cartography',
    description: 'Help Guide Scout map the family vistas stretching across North Georgia.',
    act: 4,
    kind: 'main',
    prerequisiteQuestId: 'mq_18_mango_prank_lesson',
    giverNpcId: 'trail_guide_scout',
    objectives: [
      { id: 'obj_overlook', description: 'Check the Scenic Overlook compass markers', target: 1, flagKey: 'flag_mapped_overlook' }
    ],
    rewards: { dollars: 70, xp: 120, intel: 4, fun: 15 }
  },
  mq_20_fire_tower_drill: {
    id: 'mq_20_fire_tower_drill',
    title: 'Chief Miller Ready Check',
    description: 'Ace Chief Miller’s emergency response drill at the Ranger Fire Tower.',
    act: 4,
    kind: 'main',
    prerequisiteQuestId: 'mq_19_overlook_postcards',
    giverNpcId: 'fire_chief',
    objectives: [
      { id: 'obj_tower_drill', description: 'Complete Chief Miller’s Fire Tower readiness check', target: 1, flagKey: 'flag_fire_tower_certified' }
    ],
    rewards: { dollars: 90, xp: 150, strength: 4, crafting: 4, flag: 'act4_ready' }
  },

  // === Act 5 (mq_21..mq_25) ===
  mq_21_super_power_clue: {
    id: 'mq_21_super_power_clue',
    title: 'The Super Power Juice Clue',
    description: 'Inspect the fizzy leftover bottle teasing Evil Hamburger Part 2!',
    act: 5,
    kind: 'main',
    prerequisiteQuestId: 'mq_20_fire_tower_drill',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_juice_sample', description: 'Acquire a Super Power Juice Sample', target: 1, itemId: 'super_power_juice_sample' }
    ],
    rewards: { dollars: 75, xp: 130, intel: 5 }
  },
  mq_22_supreme_court_round2: {
    id: 'mq_22_supreme_court_round2',
    title: 'Sibling Supreme Court: Round 2',
    description: 'Win the grand rematch against pinstripe-suited Supreme Logic-Saurus!',
    act: 5,
    kind: 'main',
    prerequisiteQuestId: 'mq_21_super_power_clue',
    giverNpcId: 'court_bailiff',
    objectives: [
      { id: 'obj_sc2_boss', description: 'Defeat Supreme Logic-Saurus', target: 1, bossId: 'supreme_court_2' }
    ],
    rewards: { dollars: 110, xp: 170, fun: 25 }
  },
  mq_23_rally_the_crew: {
    id: 'mq_23_rally_the_crew',
    title: 'Rally the Marietta Crew',
    description: 'Gather Rohan, Taj, David, Will, Joey, and Brian for the grand defense!',
    act: 5,
    kind: 'main',
    prerequisiteQuestId: 'mq_22_supreme_court_round2',
    giverNpcId: 'companion_rohan',
    objectives: [
      { id: 'obj_rally_flag', description: 'Sound the Treehouse rally bell with the crew', target: 1, flagKey: 'flag_rallied_crew' }
    ],
    rewards: { dollars: 95, xp: 150, fun: 25 }
  },
  mq_24_retro_doom_secret: {
    id: 'mq_24_retro_doom_secret',
    title: 'Retro Arcade Finale Prep',
    description: 'Clear the hidden Retro Doom cabinet to unlock the legendary arcade token!',
    act: 5,
    kind: 'main',
    prerequisiteQuestId: 'mq_23_rally_the_crew',
    giverNpcId: 'arcade_wizard',
    objectives: [
      { id: 'obj_doom_egg', description: 'Clear the Retro Doom Egg minigame', target: 1, minigameId: 'retro_doom_egg' },
      { id: 'obj_doom_token', description: 'Collect the Retro Doom Arcade Token', target: 1, itemId: 'retro_doom_token' }
    ],
    rewards: { dollars: 100, xp: 165, crafting: 4, intel: 4 }
  },
  mq_25_evil_hamburger_part2: {
    id: 'mq_25_evil_hamburger_part2',
    title: 'Grand Finale: Super Power Juice!',
    description: 'Defeat Evil Hamburger Part 2 in the 3-phase showdown and celebrate inside the Treehouse!',
    act: 5,
    kind: 'main',
    prerequisiteQuestId: 'mq_24_retro_doom_secret',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_eh2', description: 'Defeat Evil Hamburger (Part 2)', target: 1, bossId: 'evil_hamburger_part2' }
    ],
    rewards: { dollars: 250, xp: 300, fun: 50, flag: 'flag_treehouse_legends_champion' }
  }
};

// --- EXACTLY 20 SIDE QUESTS (4 per Act, zero prereq cycles) ---

export const SIDE_QUESTS: Readonly<Record<string, QuestDef>> = {
  // === Act 1 Side Quests (sq_01..sq_04) ===
  sq_01_porch_twin_cheers: {
    id: 'sq_01_porch_twin_cheers',
    title: 'Porch High-Fives',
    description: 'Say hello to visiting twin nieces Lois and Faye on the Front Porch!',
    act: 1,
    kind: 'side',
    giverNpcId: 'cameo_lois',
    objectives: [
      { id: 'obj_lois_faye', description: 'Wave to Lois & Faye on the porch', target: 1, flagKey: 'flag_visited_lois_faye' }
    ],
    rewards: { dollars: 20, xp: 35, fun: 18 }
  },
  sq_02_neptune_science_fair: {
    id: 'sq_02_neptune_science_fair',
    title: "Asher's 4th Grade Neptune",
    description: 'Print the Neptune and Stand display piece on the Bambu X1C.',
    act: 1,
    kind: 'side',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_neptune', description: 'Craft Neptune & Stand Model', target: 1, itemId: 'neptune_stand_item' }
    ],
    rewards: { dollars: 35, xp: 55, intel: 3, crafting: 2 }
  },
  sq_03_knock_rohan_taj: {
    id: 'sq_03_knock_rohan_taj',
    title: 'Can Rohan & Taj Play?',
    description: 'Knock on the neighbor door to team up with Rohan or Taj.',
    act: 1,
    kind: 'side',
    giverNpcId: 'companion_rohan',
    objectives: [
      { id: 'obj_buddy', description: 'Recruit Rohan or Taj as a squad buddy', target: 1, flagKey: 'flag_recruited_neighbor' }
    ],
    rewards: { dollars: 25, xp: 45, fun: 20 }
  },
  sq_04_cable_clip_tidy: {
    id: 'sq_04_cable_clip_tidy',
    title: 'Zero Messy Cables',
    description: 'Print Treehouse Cable Management Clips on the A1 mini for clean LED wiring.',
    act: 1,
    kind: 'side',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_clips', description: 'Craft Treehouse Cable Clip Set', target: 1, itemId: 'cable_management_clip_item' }
    ],
    rewards: { dollars: 30, xp: 50, crafting: 3 }
  },

  // === Act 2 Side Quests (sq_05..sq_08) ===
  sq_05_skip_the_zucchini: {
    id: 'sq_05_skip_the_zucchini',
    title: 'Skip the Zucchini!',
    description: 'Order at Moxie Burger and resist Dad’s zucchini pitch.',
    act: 2,
    kind: 'side',
    giverNpcId: 'burger_judge',
    objectives: [
      { id: 'obj_no_zucchini', description: 'Skip the zucchini at Moxie Burger', target: 1, flagKey: 'flag_skipped_zucchini' }
    ],
    rewards: { dollars: 35, xp: 55, fun: 20 }
  },
  sq_06_walking_taco_fan: {
    id: 'sq_06_walking_taco_fan',
    title: 'Doritos Walkin Taco Club',
    description: 'Log Cookout and Freddy’s fun skinny fries with Judge Patty.',
    act: 2,
    kind: 'side',
    giverNpcId: 'burger_judge',
    objectives: [
      { id: 'obj_cookout_note', description: 'Try Cookout & Freddy’s combo stop', target: 1, flagKey: 'flag_logged_cookout_freddys' }
    ],
    rewards: { dollars: 40, xp: 60, fun: 16 }
  },
  sq_07_limerick_gold: {
    id: 'sq_07_limerick_gold',
    title: '5/5 Date-Night Legends',
    description: 'Review Limerick Junction and Chick-fil-A at the top of the Awesome sauce chart.',
    act: 2,
    kind: 'side',
    giverNpcId: 'burger_judge',
    objectives: [
      { id: 'obj_limerick', description: 'Review Limerick Junction & Chick-fil-A', target: 1, flagKey: 'flag_logged_limerick_cfa' }
    ],
    rewards: { dollars: 45, xp: 65, fun: 18 }
  },
  sq_08_sunday_crew_hangout: {
    id: 'sq_08_sunday_crew_hangout',
    title: 'David & Brian Lawn Show',
    description: 'Visit Grace Marietta Church on a weekend to catch up with David, Will, Joey & Brian.',
    act: 2,
    kind: 'side',
    giverNpcId: 'friend_david',
    objectives: [
      { id: 'obj_church_hang', description: 'Visit Grace Marietta Church', target: 1, flagKey: 'flag_visited_church_weekend' }
    ],
    rewards: { dollars: 35, xp: 60, fun: 22 }
  },

  // === Act 3 Side Quests (sq_09..sq_12) ===
  sq_09_amulet_print: {
    id: 'sq_09_amulet_print',
    title: 'For the Glory of Daylight',
    description: 'Print the Trollhunters Amulet of Daylight on the Bambu X1C.',
    act: 3,
    kind: 'side',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_amulet', description: 'Craft the Amulet of Daylight', target: 1, itemId: 'amulet_of_daylight_item' }
    ],
    rewards: { dollars: 55, xp: 75, crafting: 3, fun: 15 }
  },
  sq_10_robot_head_gift: {
    id: 'sq_10_robot_head_gift',
    title: 'Gift for Caleb & Haley',
    description: 'Print the goofy Robot Head bust on Elliot’s A1 mini!',
    act: 3,
    kind: 'side',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_robot', description: 'Craft Robot Head (Caleb & Haley)', target: 1, itemId: 'robot_head_caleb_haley_item' }
    ],
    rewards: { dollars: 45, xp: 70, crafting: 3, fun: 20 }
  },
  sq_11_park_triple_crown: {
    id: 'sq_11_park_triple_crown',
    title: 'Marietta Park Triple Crown',
    description: 'Hit the Braves Diamond, play Puttshack Park Games, and solve the Chess Gazebo puzzle!',
    act: 3,
    kind: 'side',
    giverNpcId: 'coach_chen',
    objectives: [
      { id: 'obj_braves', description: 'Join batting warmup at Braves Diamond', target: 1, flagKey: 'flag_did_braves' },
      { id: 'obj_putt', description: 'Clear the Park Games minigame', target: 1, minigameId: 'park_games' },
      { id: 'obj_chess', description: 'Solve the Chess Gazebo puzzle', target: 1, flagKey: 'flag_cleared_chess_puzzle' }
    ],
    rewards: { dollars: 75, xp: 105, intel: 4, strength: 3, keyItems: ['braves_ticket', 'puttshack_card'] }
  },
  sq_12_ams_drawers: {
    id: 'sq_12_ams_drawers',
    title: 'The Drawers You Are Looking For',
    description: 'Print the AMS Riser Drawers to tidy up every nozzle and scraper.',
    act: 3,
    kind: 'side',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_ams', description: 'Craft AMS Riser Drawers', target: 1, itemId: 'ams_riser_item' }
    ],
    rewards: { dollars: 60, xp: 85, crafting: 4 }
  },

  // === Act 4 Side Quests (sq_13..sq_16) ===
  sq_13_alfredo_combo: {
    id: 'sq_13_alfredo_combo',
    title: 'Five-Star Camp Alfredo',
    description: 'Pair Trail Salt & Pepper with Fettuccine Alfredo at Basecamp.',
    act: 4,
    kind: 'side',
    giverNpcId: 'ranger_dana',
    objectives: [
      { id: 'obj_alfredo_flag', description: 'Try the Alfredo + Salt & Pepper combo', target: 1, flagKey: 'flag_ate_alfredo_combo' }
    ],
    rewards: { dollars: 50, xp: 80, fun: 20 }
  },
  sq_14_tikka_elliot_pick: {
    id: 'sq_14_tikka_elliot_pick',
    title: 'Super Good 4.9/5 Curry',
    description: 'Pack Chicken Tikka Masala for Basecamp dinner tonight.',
    act: 4,
    kind: 'side',
    giverNpcId: 'ranger_dana',
    objectives: [
      { id: 'obj_tikka_flag', description: 'Taste-test Chicken Tikka Masala', target: 1, flagKey: 'flag_ate_tikka_masala' }
    ],
    rewards: { dollars: 45, xp: 75, fun: 18 }
  },
  sq_15_airless_tennis: {
    id: 'sq_15_airless_tennis',
    title: 'Airless Tennis 2.0 Field Test',
    description: 'Print the upgraded honeycomb tennis ball for camp fetch!',
    act: 4,
    kind: 'side',
    giverNpcId: 'trail_guide_scout',
    objectives: [
      { id: 'obj_tennis', description: 'Craft Airless Tennis 2.0', target: 1, itemId: 'airless_tennis_2_item' }
    ],
    rewards: { dollars: 50, xp: 80, crafting: 3 }
  },
  sq_16_3d_shoes_upgrade: {
    id: 'sq_16_3d_shoes_upgrade',
    title: 'Springy Lattice Kicks',
    description: 'Print 3D Printed Shoes on the Bambu X1C for effortless trail hops.',
    act: 4,
    kind: 'side',
    giverNpcId: 'coach_chen',
    objectives: [
      { id: 'obj_shoes', description: 'Craft 3D Printed Shoes', target: 1, itemId: 'shoes_3d_item' }
    ],
    rewards: { dollars: 70, xp: 95, strength: 3, crafting: 3 }
  },

  // === Act 5 Side Quests (sq_17..sq_20) ===
  sq_17_bsod_desk_plaque: {
    id: 'sq_17_bsod_desk_plaque',
    title: 'Elliot Runs on Tech Crest',
    description: 'Print the circular BSOD Keycap to complete the A1 mini desk setup.',
    act: 5,
    kind: 'side',
    giverNpcId: 'dad_kyle',
    objectives: [
      { id: 'obj_bsod', description: 'Craft Elliot BSOD Keycap', target: 1, itemId: 'bsod_keycap_item' }
    ],
    rewards: { dollars: 65, xp: 95, crafting: 4, intel: 3 }
  },
  sq_18_haircut_chronicles: {
    id: 'sq_18_haircut_chronicles',
    title: 'Haircut Chronicles Museum',
    description: 'Check in on Mom to record all 5 iconic cuts — Wahl Barber Cape included!',
    act: 5,
    kind: 'side',
    giverNpcId: 'mom_kim',
    objectives: [
      { id: 'obj_haircut_flag', description: 'Unlock the Haircut Chronicles recap', target: 1, flagKey: 'flag_viewed_haircuts' }
    ],
    rewards: { dollars: 60, xp: 90, fun: 25, keyItems: ['barber_cape_pass'] }
  },
  sq_19_mystery_roll_dare: {
    id: 'sq_19_mystery_roll_dare',
    title: 'Mystery Roll Bravado',
    description: 'Take the classic 50/50 Fugu Express Mystery Roll dare!',
    act: 5,
    kind: 'side',
    giverNpcId: 'fugu_chef',
    objectives: [
      { id: 'obj_mystery_flag', description: 'Order a Fugu Mystery Roll', target: 1, flagKey: 'flag_tried_mystery_roll' }
    ],
    rewards: { dollars: 55, xp: 85, fun: 20 }
  },
  sq_20_hype_squad_encore: {
    id: 'sq_20_hype_squad_encore',
    title: 'Brian Encore Sleepover',
    description: 'Host one more epic Grace Marietta Church weekend celebration!',
    act: 5,
    kind: 'side',
    giverNpcId: 'friend_brian',
    objectives: [
      { id: 'obj_encore_flag', description: 'Join a weekend Church celebration', target: 1, flagKey: 'flag_did_encore_sleepover' }
    ],
    rewards: { dollars: 75, xp: 110, fun: 30 }
  }
};

export const ALL_QUESTS: Readonly<Record<string, QuestDef>> = {
  ...MAIN_QUESTS,
  ...SIDE_QUESTS
};

// --- 12 DAILY BOUNTIES covering ALL 8 actionType values ---

export const DAILY_BOUNTIES: readonly DailyBountyDef[] = [
  {
    id: 'bounty_minigame_duo',
    title: 'Arcade Warmup',
    description: 'Complete 2 minigames anywhere in town.',
    target: 2,
    rewardDollars: 30,
    rewardXp: 45,
    actionType: 'minigame'
  },
  {
    id: 'bounty_minigame_spark',
    title: 'Quick Round',
    description: 'Complete 1 minigame to keep reflexes crisp.',
    target: 1,
    rewardDollars: 20,
    rewardXp: 30,
    actionType: 'minigame'
  },
  {
    id: 'bounty_food_taster',
    title: 'Awesome Sauce Check',
    description: 'Enjoy or rate 2 meals across Marietta or the trail.',
    target: 2,
    rewardDollars: 25,
    rewardXp: 40,
    actionType: 'food'
  },
  {
    id: 'bounty_food_snack',
    title: 'Afternoon Snack Stop',
    description: 'Eat or rate 1 meal today.',
    target: 1,
    rewardDollars: 18,
    rewardXp: 28,
    actionType: 'food'
  },
  {
    id: 'bounty_print_job',
    title: 'Bambu Bed Check',
    description: 'Successfully complete 1 3D print in the Garage.',
    target: 1,
    rewardDollars: 35,
    rewardXp: 50,
    actionType: 'print'
  },
  {
    id: 'bounty_study_sprint',
    title: 'Target Brain Sprint',
    description: 'Complete 1 study or puzzle session.',
    target: 1,
    rewardDollars: 28,
    rewardXp: 45,
    actionType: 'study'
  },
  {
    id: 'bounty_home_depot_shift',
    title: 'Aisle 7 Shift',
    description: 'Work 1 lumber-stacking shift at Home Depot.',
    target: 1,
    rewardDollars: 32,
    rewardXp: 42,
    actionType: 'work'
  },
  {
    id: 'bounty_home_depot_double',
    title: 'Double Builder Shift',
    description: 'Complete 2 Home Depot shifts today.',
    target: 2,
    rewardDollars: 50,
    rewardXp: 65,
    actionType: 'work'
  },
  {
    id: 'bounty_dog_dodge',
    title: 'Zoomies Evasion',
    description: 'Outrun or distract Beignet, Kylo, or Finn once.',
    target: 1,
    rewardDollars: 25,
    rewardXp: 35,
    actionType: 'dog_dodge'
  },
  {
    id: 'bounty_church_visit',
    title: 'Sunday Crew Check-In',
    description: 'Visit Grace Marietta Church with David, Will, Joey, and Brian.',
    target: 1,
    rewardDollars: 28,
    rewardXp: 40,
    actionType: 'church'
  },
  {
    id: 'bounty_battle_win',
    title: 'Snack Squad Skirmish',
    description: 'Win 1 turn-based battle today.',
    target: 1,
    rewardDollars: 35,
    rewardXp: 55,
    actionType: 'battle'
  },
  {
    id: 'bounty_battle_duo',
    title: 'Double Battle Champ',
    description: 'Win 2 turn-based battles today.',
    target: 2,
    rewardDollars: 55,
    rewardXp: 75,
    actionType: 'battle'
  }
];
