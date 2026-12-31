import { FALL_CREEK_TRIP_MINUTES } from '../engine/time';
import type { DialogueNode } from '../engine/types';

// Rich, warm, hilarious, schedule-aware branching dialogue graph.
// Invariants:
// - Includes ALL 25 dlg_<npc_id> root nodes matching every npc.dialogId in districts.ts.
// - Every key strictly equals node.id.
// - Zero dangling nextId or choice.nextId references.
// - Zero hollow Unicode glyphs, emails, phones, street addresses, or minor ages/birthdates.

export const DIALOGUES: Readonly<Record<string, DialogueNode>> = {
  // === HOME: Mom (Kim) + Lois & Faye ===
  dlg_mom_kim: {
    id: 'dlg_mom_kim',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Need some energy? Or looking to buy that couch for the treehouse?',
    choices: [
      { id: 'c_mom_cuddle', label: 'Get Mom Cuddles (+Energy, +Fun)', nextId: 'dlg_mom_cuddles', setFlag: 'flag_talked_mom_intro', funDelta: 10 },
      { id: 'c_mom_rest', label: 'Take a Rest Snack', nextId: 'dlg_mom_rest', setFlag: 'flag_talked_mom_intro' },
      { id: 'c_mom_couch', label: 'Ask about the Treehouse Couch', nextId: 'dlg_mom_couch', setFlag: 'flag_talked_mom_intro' },
      { id: 'c_mom_haircuts', label: 'Open the Haircut Chronicles', nextId: 'dlg_haircut_chronicles' },
      { id: 'c_mom_burger_post', label: 'Check on the Treehouse after Evil Hamburger', nextId: 'dlg_evil_hamburger_part1_aftermath', requireFlag: 'boss_defeated_evil_hamburger_part1' },
      { id: 'c_mom_burger_victory', label: 'Celebrate the Treehouse victory!', nextId: 'dlg_evil_hamburger_part2_victory', requireFlag: 'boss_defeated_evil_hamburger_part2' }
    ]
  },
  dlg_mom_cuddles: {
    id: 'dlg_mom_cuddles',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Mom gave you a big hug! Take a deep breath — you are building something awesome out there.',
    nextId: 'dlg_mom_wrapped'
  },
  dlg_mom_rest: {
    id: 'dlg_mom_rest',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Mom made you a snack! Remember: sleep opens at 7:00 PM so you stay clear of late-night double-cost penalties.'
  },
  dlg_mom_couch: {
    id: 'dlg_mom_couch',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Finish Stage 10 framing first, then we will haul the plush Treehouse Couch straight up the ladder! Just... keep an eye out for rogue hamburgers.',
    choices: [
      { id: 'c_couch_joke', label: 'Wait — why rogue hamburgers?', nextId: 'dlg_evil_hamburger_part1_intro' },
      { id: 'c_couch_bye', label: 'Got it, Mom!', nextId: 'dlg_mom_wrapped' }
    ]
  },
  dlg_mom_wrapped: {
    id: 'dlg_mom_wrapped',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Family Wrapped check: Asher is Comeback Champion, Signature Head-Tilter (-3.5°), and Wide-Eyed Mugger. Elliot is Year-1 Photo Hog with a 0.0° level head. Both? Crowd Cameo Kings!',
    choices: [
      { id: 'c_wrap_elliot', label: 'Read Elliot birthday praise titles', nextId: 'dlg_elliot_titles' },
      { id: 'c_wrap_done', label: 'Best crew ever!' }
    ]
  },
  dlg_elliot_titles: {
    id: 'dlg_elliot_titles',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Official Trophy Shelf titles for Elliot: Engineer Extraordinaire | Lover of AI | Laugh Generator | IT guy | Outstanding Solderer | Troubleshooting Pro!'
  },
  dlg_haircut_chronicles: {
    id: 'dlg_haircut_chronicles',
    speaker: 'Mom (Kim)',
    portrait: 'mom_kim',
    text: 'Haircut Chronicles — all 5 museum classics: 1) First Big Curl Chop, 2) Caught in the Wahl Barber Cape, 3) The Bathtub Buzz Cut, 4) Lockdown Curls to First Buzz, 5) Back-to-School Shag Reset!',
    choices: [
      { id: 'c_hc_save', label: 'Stamp the Wahl Barber Cape Pass!', setFlag: 'flag_viewed_haircuts', funDelta: 10 }
    ]
  },

  // Twin nieces cameo (strictly zero minor ages or birthdates!)
  dlg_cameo_lois: {
    id: 'dlg_cameo_lois',
    speaker: 'Lois',
    portrait: 'cameo_lois',
    text: 'Yay, treehouse builders! Wave from the porch swing and Faye and I will cheer double loud!',
    choices: [
      { id: 'c_lois_wave', label: 'High-five Lois & Faye!', setFlag: 'flag_visited_lois_faye', funDelta: 8, nextId: 'dlg_cameo_faye' }
    ]
  },
  dlg_cameo_faye: {
    id: 'dlg_cameo_faye',
    speaker: 'Faye',
    portrait: 'cameo_faye',
    text: 'That head tilt gets a 5/5 Awesome sauce from the porch judges! Do the robot boogie next!',
    choices: [
      { id: 'c_faye_dance', label: 'Do the Caleb & Haley robot dance!', setFlag: 'flag_visited_lois_faye', funDelta: 6 }
    ]
  },

  // === HOME: Dad (Kyle) inside GP Center ===
  dlg_dad_kyle: {
    id: 'dlg_dad_kyle',
    speaker: 'Dad (Kyle)',
    portrait: 'dad_kyle',
    text: 'Hey buddy! Yes, I am actually INSIDE GP Center this time! Want to help me with some Fusion 360 scripts? Or do you want to buy some LED lights?',
    choices: [
      { id: 'c_dad_fusion', label: 'Help with Fusion 360 scripts', nextId: 'dlg_dad_fusion', setFlag: 'flag_talked_dad_intro' },
      { id: 'c_dad_leds', label: 'Ask about Treehouse RGB LEDs', nextId: 'dlg_dad_leds', setFlag: 'flag_talked_dad_intro' },
      { id: 'c_dad_bits', label: 'Ask about old "Bits" currency lore', nextId: 'dlg_dad_bits_lore', setFlag: 'flag_talked_dad_intro' },
      { id: 'c_dad_zucchini', label: 'Ask about Moxie Burger zucchini', nextId: 'dlg_burger_moxie', setFlag: 'flag_talked_dad_intro' },
      { id: 'c_dad_office', label: 'Check the Office & Free TV notes', nextId: 'dlg_office_intro', setFlag: 'flag_talked_dad_intro' }
    ]
  },
  dlg_dad_fusion: {
    id: 'dlg_dad_fusion',
    speaker: 'Dad (Kyle)',
    portrait: 'dad_kyle',
    text: 'Parametric brackets saved! The Bambu X1C and Elliot’s Bambu A1 mini are humming in the Garage — keep those AMS Riser drawers tidy!'
  },
  dlg_dad_leds: {
    id: 'dlg_dad_leds',
    speaker: 'Dad (Kyle)',
    portrait: 'dad_kyle',
    text: 'Once the Treehouse hits Stage 10, clip the RGB LED strips along the rafters with 3D-printed cable clips. No tangled power cords on my watch!'
  },
  dlg_dad_bits_lore: {
    id: 'dlg_dad_bits_lore',
    speaker: 'Dad (Kyle)',
    portrait: 'dad_kyle',
    text: 'Fun history lesson: before Dollars, my very first Stick RPG sketch paid you in "Bits"! Good thing we also fixed the Dog Toy and Dad coordinates this round.'
  },

  // === Office & Secret Cabinet Lore ===
  dlg_office_intro: {
    id: 'dlg_office_intro',
    speaker: 'Office Notes',
    text: 'The L-shaped pine desk and midnight blue walls glow calmly. Asher runs Minecraft here; Elliot solders circuits! Behind the router shelf sits the Free TV setup... and a glowing cabinet.',
    choices: [
      { id: 'c_office_tv', label: 'Inspect the Free TV setup', nextId: 'dlg_office_free_tv' },
      { id: 'c_office_doom', label: 'Peek behind the secret wall panel', nextId: 'dlg_office_retro_doom' }
    ]
  },
  dlg_office_free_tv: {
    id: 'dlg_office_free_tv',
    speaker: 'Free TV Manual',
    text: 'Step 1: Plug in HDMI. Step 2: Debug Wi-Fi mesh. Step 3: Ask the IT guy. Reward: legendary Free TV for the Treehouse once Stage 10 is framed!'
  },
  dlg_office_retro_doom: {
    id: 'dlg_office_retro_doom',
    speaker: 'Secret Retro Doom Cabinet',
    text: 'Whoa! A pure raycaster Retro Doom tribute cabinet hums softly in the corner — check Downtown’s Retro Arcade for the real playable Easter egg token!'
  },

  // === HOME: Rohan & Taj ===
  dlg_companion_rohan: {
    id: 'dlg_companion_rohan',
    speaker: 'Rohan',
    portrait: 'companion_rohan',
    text: 'Knock knock! Oh nice, you caught us home! Need a squad buddy for 5 hours (300m) of +50% stat gains and 10% energy savings?',
    choices: [
      { id: 'c_rohan_join', label: 'Squad up with Rohan!', setFlag: 'flag_recruited_neighbor', funDelta: 12, nextId: 'dlg_rohan_taj_hype' },
      { id: 'c_rohan_later', label: 'Maybe after lunch!' }
    ]
  },
  dlg_companion_taj: {
    id: 'dlg_companion_taj',
    speaker: 'Taj',
    portrait: 'companion_taj',
    text: 'Yo! I packed my sneakers and snacks. Knock anytime to team up for 300 minutes of bonus stat gains — zero wasted knocks!',
    choices: [
      { id: 'c_taj_join', label: 'Squad up with Taj!', setFlag: 'flag_recruited_neighbor', funDelta: 12, nextId: 'dlg_rohan_taj_hype' },
      { id: 'c_taj_later', label: 'See you at the treehouse!' }
    ]
  },
  dlg_rohan_taj_hype: {
    id: 'dlg_rohan_taj_hype',
    speaker: 'Rohan & Taj',
    text: 'Let’s roll! Remember to bring us when you tackle Home Depot shifts, basketball swishes, or Fall Creek climbs!'
  },

  // === HOME: Grace Marietta Church (weekend schedule) ===
  dlg_friend_david: {
    id: 'dlg_friend_david',
    speaker: 'David',
    portrait: 'friend_david',
    scheduleFilter: { days: [0, 6], startMinute: 540, endMinute: 1200 },
    text: 'You played Minecraft with David! (+20 Extra Fun)... WAIT — hold your nose! David ripped an epic fart! (+100 Fun comedy energy!)',
    choices: [
      { id: 'c_david_laugh', label: 'Laugh & ask about the Sleepover', nextId: 'dlg_church_sleepover', setFlag: 'flag_visited_church_weekend' }
    ]
  },
  dlg_friend_will: {
    id: 'dlg_friend_will',
    speaker: 'Will',
    portrait: 'friend_will',
    scheduleFilter: { days: [0, 6], startMinute: 540, endMinute: 1200 },
    text: 'You played Pokemon with Will! Pro tip: watch the element type chart before Evil Hamburger shows up — and seriously, Will had ridiculous asparagus pee!',
    choices: [
      { id: 'c_will_sleep', label: 'Check Grace Marietta Sleepover plans', nextId: 'dlg_church_sleepover', setFlag: 'flag_visited_church_weekend' }
    ]
  },
  dlg_friend_joey: {
    id: 'dlg_friend_joey',
    speaker: 'Joey',
    portrait: 'friend_joey',
    scheduleFilter: { days: [0, 6], startMinute: 540, endMinute: 1200 },
    text: 'Joey taught you something smart! Quick multiplication shortcut: break 2-digit numbers into tens and ones before the Sope Creek Target timer runs out.',
    choices: [
      { id: 'c_joey_thanks', label: 'Thanks Joey — big brain move!', setFlag: 'flag_visited_church_weekend', funDelta: 6 }
    ]
  },
  dlg_friend_brian: {
    id: 'dlg_friend_brian',
    speaker: 'Brian',
    portrait: 'friend_brian',
    scheduleFilter: { days: [0, 6], startMinute: 540, endMinute: 1200 },
    text: 'Brian hyped you up! Every friend bonus at Grace Marietta stacks cleanly now — nobody overwrites anyone else’s joke or perk!',
    choices: [
      { id: 'c_brian_encore', label: 'Count me in for the Encore Sleepover!', setFlag: 'flag_did_encore_sleepover', nextId: 'dlg_church_sleepover' }
    ]
  },
  dlg_church_sleepover: {
    id: 'dlg_church_sleepover',
    speaker: 'Grace Marietta Crew',
    scheduleFilter: { days: [0, 6], startMinute: 540, endMinute: 1200 },
    text: 'Weekend Church Sleepover unlocked! Sleep straight through to 7:00 AM with full max Energy and 100 Fun — zero negative "Energy used" display bugs either!'
  },

  // === DOWNTOWN: Fugu Express ===
  dlg_fugu_chef: {
    id: 'dlg_fugu_chef',
    speaker: 'Chef Kenji',
    portrait: 'fugu_chef',
    text: 'Welcome! Try to avoid the cheddar cheese and onions today.',
    choices: [
      { id: 'c_fugu_cal', label: 'California Roll ($25) — guaranteed clean!', setFlag: 'flag_visited_fugu', nextId: 'dlg_fugu_specials' },
      { id: 'c_fugu_mystery', label: 'Dare to try the Mystery Roll ($10)?', setFlag: 'flag_tried_mystery_roll', nextId: 'dlg_fugu_mystery' }
    ]
  },
  dlg_fugu_specials: {
    id: 'dlg_fugu_specials',
    speaker: 'Chef Kenji',
    portrait: 'fugu_chef',
    text: 'Asher gets 4-hour Dumpling Power (+50% stat gains for 240m)! Elliot gets the signature Bento Box focus (+15% Intel & Crafting until sleep)!'
  },
  dlg_fugu_mystery: {
    id: 'dlg_fugu_mystery',
    speaker: 'Chef Kenji',
    portrait: 'fugu_chef',
    text: 'Fifty-fifty spin! Either pure crispy bliss (+40 Energy, +25 Fun) OR diced onions and cheddar cheese (-30 Energy)! Classic Stick RPG thrill!'
  },

  // === DOWNTOWN: Home Depot ===
  dlg_home_depot_clerk: {
    id: 'dlg_home_depot_clerk',
    speaker: 'Apron Sam',
    portrait: 'home_depot_clerk',
    text: 'Welcome to Home Depot! We stock Nails, Screws, Lumber, and PLA+ Filament Spools — and your cart stays open even if a typo comes up. Want to work a shift for big pay?'
  },

  // === DOWNTOWN: BurgerPallooza Judge (ALL 10 verdicts!) ===
  dlg_burger_judge: {
    id: 'dlg_burger_judge',
    speaker: 'Judge Patty',
    portrait: 'burger_judge',
    text: 'Official BurgerPallooza scale: 1 - Would not eat again | 2 - Would eat if it is the only thing | 3 - Fine, no regrets | 4 - Keep it in the rotation | 5 - Awesome sauce!',
    choices: [
      { id: 'c_bp_top', label: 'Chick-fil-A, Limerick Junction & Wendy’s Baseline', nextId: 'dlg_burger_top_picks' },
      { id: 'c_bp_moxie', label: 'Moxie Burger (Zucchini alert!)', nextId: 'dlg_burger_moxie' },
      { id: 'c_bp_cookout', label: 'Cookout & Freddy’s verdicts', nextId: 'dlg_burger_cookout_freddys' },
      { id: 'c_bp_rest', label: 'Hardee’s, Melt Yard, Del Taco & Culver’s', nextId: 'dlg_burger_other_four' }
    ]
  },
  dlg_burger_top_picks: {
    id: 'dlg_burger_top_picks',
    speaker: 'Judge Patty',
    portrait: 'burger_judge',
    text: 'Wendy’s (baseline): straight 3s across the board! Chick-fil-A: 5 Burger, 4.25 Fries — everyone loves it! Limerick Junction: pure 5/5 burger and fries gold!',
    choices: [
      { id: 'c_log_limerick', label: 'Stamp Limerick & CFA notes!', setFlag: 'flag_logged_limerick_cfa', funDelta: 8 }
    ]
  },
  dlg_burger_moxie: {
    id: 'dlg_burger_moxie',
    speaker: 'Judge Patty',
    portrait: 'burger_judge',
    text: 'Moxie Burger official note: "skip the zucchini even if kyle says it will be different this time." Also noted: Elliot would want an adult size burger!',
    choices: [
      { id: 'c_skip_zuch', label: 'Skip the zucchini! (+5 bonus Fun)', setFlag: 'flag_skipped_zucchini', funDelta: 5 },
      { id: 'c_trust_dad', label: 'Let Dad convince me... (bravely risky)', nextId: 'dlg_burger_moxie_trap' }
    ]
  },
  dlg_burger_moxie_trap: {
    id: 'dlg_burger_moxie_trap',
    speaker: 'Dad (Kyle)',
    portrait: 'dad_kyle',
    text: 'Okay fine... it was basically the same zucchini as last time. Order the adult size burger next round!'
  },
  dlg_burger_cookout_freddys: {
    id: 'dlg_burger_cookout_freddys',
    speaker: 'Judge Patty',
    portrait: 'burger_judge',
    text: 'Cookout: Asher loves the Doritos walkin taco over onion rings and burger (and Elliot was at David’s on v2)! Freddy’s: Asher loves the fun skinny fries, though they taste a 3!',
    choices: [
      { id: 'c_log_cookout', label: 'Stamp Cookout & Freddy’s combo!', setFlag: 'flag_logged_cookout_freddys', funDelta: 8 }
    ]
  },
  dlg_burger_other_four: {
    id: 'dlg_burger_other_four',
    speaker: 'Judge Patty',
    portrait: 'burger_judge',
    text: 'Hardee’s: biscuits are great! Bacon was not cooked, but the egg and cheese biscuit was amazing. Marietta Melt Yard: 4/5 melty rotation keeper. Del Taco: 3.25/5 roadtrip curveball. Culver’s: burger too salty and greasy!'
  },

  // === DOWNTOWN: Retro Arcade ===
  dlg_arcade_wizard: {
    id: 'dlg_arcade_wizard',
    speaker: 'Pixel Pat',
    portrait: 'arcade_wizard',
    text: 'Shhh — step past the skeeball ramp to play the secret Retro Doom raycaster tribute! Clear it to snag the Retro Doom Arcade Token!'
  },

  // === DOWNTOWN: 7/11 Slurpee Roadtrip ===
  dlg_slurpee_clerk_north: {
    id: 'dlg_slurpee_clerk_north',
    speaker: 'Marcy Freeze',
    portrait: 'slurpee_clerk_north',
    text: 'Stop 1: Chickamauga 7-Eleven! Layer cherry and blue raspberry slowly — next stop Coolidge Park in Chattanooga!'
  },
  dlg_slurpee_clerk_park: {
    id: 'dlg_slurpee_clerk_park',
    speaker: 'Devon Swirl',
    portrait: 'slurpee_clerk_park',
    text: 'Stop 2: Coolidge Park! Riverfront breeze, carousel music, and zero spilled dome lids before Ringgold!'
  },
  dlg_slurpee_clerk_south: {
    id: 'dlg_slurpee_clerk_south',
    speaker: 'Tessa Frost',
    portrait: 'slurpee_clerk_south',
    text: 'Stop 3: Ringgold 7-Eleven! Three stamps complete the legendary Georgia 7/11 Slurpee Roadtrip!'
  },

  // === SPORTS: Coach Chen & Supreme Court & Dogs ===
  dlg_coach_chen: {
    id: 'dlg_coach_chen',
    speaker: 'Coach Chen',
    portrait: 'coach_chen',
    text: 'Sports District triple play: Braves Diamond batting warmup, Puttshack glow mini-golf, Chess Gazebo puzzle clock, and the Basketball Shootout!',
    choices: [
      { id: 'c_braves_go', label: 'Hit Braves batting warmup!', setFlag: 'flag_did_braves', funDelta: 8, nextId: 'dlg_chess_gazebo_note' },
      { id: 'c_chess_go', label: 'Solve the Chess Gazebo puzzle!', setFlag: 'flag_cleared_chess_puzzle', funDelta: 6 }
    ]
  },
  dlg_chess_gazebo_note: {
    id: 'dlg_chess_gazebo_note',
    speaker: 'Coach Chen',
    portrait: 'coach_chen',
    text: 'Nice swing! Head to Puttshack for Park Games and check the Chess Gazebo whenever you want a crisp puzzle timer.'
  },
  dlg_court_bailiff: {
    id: 'dlg_court_bailiff',
    speaker: 'Bailiff Bo',
    portrait: 'court_bailiff',
    text: 'All rise for the Sibling Supreme Court! Tiny Rebel vs Ancient Authority — powdered wigs, propeller hats, and a balloon-powered Smug-o-Meter!',
    choices: [
      { id: 'c_sc_exhibits', label: 'Review the courtroom exhibits', nextId: 'dlg_supreme_exhibits' }
    ]
  },
  dlg_supreme_exhibits: {
    id: 'dlg_supreme_exhibits',
    speaker: 'Bailiff Bo',
    portrait: 'court_bailiff',
    text: 'On the docket: "Because I Said So" powdered wig | "You’re Too Young" propeller hat | "Remember That One Time..." red herring | "Ancient One" 3-ft beard | "Logic-Saurus" T-Rex!',
    nextId: 'dlg_logic_saurus'
  },
  dlg_logic_saurus: {
    id: 'dlg_logic_saurus',
    speaker: 'Logic-Saurus',
    portrait: 'logic_saurus',
    text: 'ROAR! I am old, therefore I am a Fossil! Objection sustained only when you bring real facts (and maybe a squeaky plastic gavel)!'
  },
  dlg_beignet: {
    id: 'dlg_beignet',
    speaker: 'Beignet',
    portrait: 'beignet',
    text: 'Woof! *Tail wags at 200 mph* Is that a turkey sandwich? Toss a 3D-printed Squeaky Dog Toy and I will chase it straight across Dog Park instead!'
  },
  dlg_dog_kylo_finn: {
    id: 'dlg_dog_kylo_finn',
    speaker: 'Kylo & Finn',
    portrait: 'dog_kylo_finn',
    text: 'BORK BORK! Double zoomies ready! Good news: 3D Printed Shoes keep fence speed strictly fair now, and one Dog Toy distracts us 100%!'
  },

  // === WILDERNESS: Ranger Dana, Guide Scout, Chief Miller ===
  dlg_ranger_dana: {
    id: 'dlg_ranger_dana',
    speaker: 'Ranger Dana',
    portrait: 'ranger_dana',
    text: `Fall Creek Falls is a genuine 12 hours (${FALL_CREEK_TRIP_MINUTES} minutes) hike — not 24 hours like the buggy old prototype! Stock Mountain House and Backpackers Pantry rations first.`,
    choices: [
      { id: 'c_dana_alfredo', label: 'Alfredo + Salt & Pepper tip', nextId: 'dlg_fd_alfredo_tip', setFlag: 'flag_checked_trail_labels' },
      { id: 'c_dana_tikka', label: 'Elliot’s 4.9/5 Tikka Masala note', nextId: 'dlg_fd_tikka_tip', setFlag: 'flag_checked_trail_labels' },
      { id: 'c_dana_mango', label: 'Inspect Mango Sticky Rice & Pad Thai labels', nextId: 'dlg_fd_mango_prank', setFlag: 'flag_checked_trail_labels' }
    ]
  },
  dlg_fd_alfredo_tip: {
    id: 'dlg_fd_alfredo_tip',
    speaker: 'Ranger Dana',
    portrait: 'ranger_dana',
    text: 'Fettuccine Alfredo with Chicken is a family 5.0/5 — rule #1: "Add salt and pepper" with the Trail Shaker for +15 Energy and +10 bonus Fun!',
    choices: [
      { id: 'c_alfredo_ok', label: 'Trail luxury unlocked!', setFlag: 'flag_ate_alfredo_combo', funDelta: 6 }
    ]
  },
  dlg_fd_tikka_tip: {
    id: 'dlg_fd_tikka_tip',
    speaker: 'Ranger Dana',
    portrait: 'ranger_dana',
    text: 'Chicken Tikka Masala averages 4.3/5 across the crew — and Elliot rated it a whopping 4.9/5 ("super good!!!")! Extra boost when Elliot leads!',
    choices: [
      { id: 'c_tikka_ok', label: 'Elliot approves!', setFlag: 'flag_ate_tikka_masala', funDelta: 6 }
    ]
  },
  dlg_fd_mango_prank: {
    id: 'dlg_fd_mango_prank',
    speaker: 'Ranger Dana',
    portrait: 'ranger_dana',
    text: 'Dairy check: Pad Thai, Alfredo, Biscuits & Gravy, and Ice Cream Sandwich clearly flag "Contains Milk?"! And Mango Sticky Rice (1.75/5)? "Not worth it, shouldn\'t be classified as a treat!" (Awesome prank throw in battle though!)'
  },
  dlg_trail_guide_scout: {
    id: 'dlg_trail_guide_scout',
    speaker: 'Guide Scout',
    portrait: 'trail_guide_scout',
    text: `Looking north from Fall Creek Falls! Travel arc: Flagstaff, AZ -> Orlando/Sanford, FL (with Daytona Beach!) -> Metro Atlanta, GA. Ready to log the 12 hours (${FALL_CREEK_TRIP_MINUTES} minutes) hike?`,
    choices: [
      { id: 'c_scout_hike', label: 'Stamp Fall Creek Falls hike & overlook!', setFlag: 'flag_completed_fall_creek_hike', nextId: 'dlg_scout_overlook_done' }
    ]
  },
  dlg_scout_overlook_done: {
    id: 'dlg_scout_overlook_done',
    speaker: 'Guide Scout',
    portrait: 'trail_guide_scout',
    text: 'Overlook compass synced! 12 postcards waiting in your scrapbook from Olympic NP & Seattle to the Smoky Mountains!',
    choices: [
      { id: 'c_scout_map', label: 'Save overlook markers!', setFlag: 'flag_mapped_overlook', funDelta: 8 }
    ]
  },
  dlg_fire_chief: {
    id: 'dlg_fire_chief',
    speaker: 'Chief Miller',
    portrait: 'fire_chief',
    text: 'Ready for the Treehouse safety drill? When Mom calls 911 (tap tap tap), we hit the siren — Weeeeeeee oooooooooo — and foam down the sparks!',
    choices: [
      { id: 'c_chief_cert', label: 'Run the readiness checklist!', setFlag: 'flag_fire_tower_certified', nextId: 'dlg_evil_hamburger_part1_intro' }
    ]
  },

  // === Evil Hamburger Story Beats (verbatim family slides quotes + boss flag gates!) ===
  dlg_evil_hamburger_part1_intro: {
    id: 'dlg_evil_hamburger_part1_intro',
    speaker: 'Storyteller',
    text: 'Once there was a boy who had a hamburger. That day, the hamburger came to life he was evil! The evil hamburger was on the couch! The evil hamburger ran away.',
    nextId: 'dlg_evil_hamburger_part1_fire'
  },
  dlg_evil_hamburger_part1_fire: {
    id: 'dlg_evil_hamburger_part1_fire',
    speaker: 'Storyteller',
    text: 'The evil hamburger broke the TV. Then the evil hamburger lighted the house on fire! Mom called 911 (tap tap tap). Weeeeeeee oooooooooo weeeeeeee oooooooooooo weeeeeeeee ooooooooo! The firemen came and they put out the fire. "Yay!" everyone shouted.'
  },
  dlg_evil_hamburger_part1_aftermath: {
    id: 'dlg_evil_hamburger_part1_aftermath',
    speaker: 'Storyteller',
    requireFlag: 'boss_defeated_evil_hamburger_part1',
    excludeFlag: 'boss_defeated_evil_hamburger_part2',
    text: 'The end intell the evil hamberger part 2 the evil hamberger and the super power juice! Rally the crew at the Treehouse to stop the rematch!',
    choices: [
      { id: 'c_rally_now', label: 'Sound the Treehouse rally bell!', setFlag: 'flag_rallied_crew', funDelta: 15 }
    ]
  },
  dlg_evil_hamburger_part2_victory: {
    id: 'dlg_evil_hamburger_part2_victory',
    speaker: 'Whole Crew',
    requireFlag: 'boss_defeated_evil_hamburger_part2',
    text: 'Yay! Everyone shouted inside the legendary Shed-Style Treehouse! Super Power Juice neutralized, Family Wrapped unlocked, and New Game+ ready whenever you want a rematch!'
  }
};
