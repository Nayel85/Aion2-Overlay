/**
 * What changed in each version, newest first: one short line per change (its French in
 * shared/i18n.fr.ts), shown on the dashboard's
 * What's new page (the sidebar's App group), and this version's on the Updates page. Add the next
 * version's lines at the top as they land; the release takes them as they are (updates.md).
 */
export interface ChangelogEntry {
  version: string
  items: string[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.3.48',
    items: [
      "Daevanion: the points left are back, read from the game (the points your crystals earned, plus the base), so the plan uses your real total and a crystal used counts at once.",
      "Skill icons: every class skill's icon checked against NCSoft's site (Absolution, Salvation, Earth Punishment, Chanter's attacks and more were wrong).",
      "Daevanion: the larger boards (Triniel, Ariel, Azphel) shrink their cells to keep the side panel beside them.",
    ],
  },
  {
    version: '0.3.47',
    items: [
      "Corridors: when your faction has none of the three, the special corridor (reduced gains) shows as a purple dot on the Characters page and the HUD, and counts as one to do.",
      "Equipment guide: the lines a piece can draw list the BiS first in their order, a check for the ones it has, and stay beside the piece on narrower windows.",
    ],
  },
  {
    version: '0.3.46',
    items: [
      "Arcana: a held card is better only for a step it reaches, a higher grade or the set; one with more plain levels at the same grade is marked Alternative, and a lower grade is no longer offered for a level that opens nothing.",
      "Equipment guide: BiS ranks stats and skills as one list, and the lines a piece can draw (skills included) stay in sight beside it.",
      "Inventory: the worn grid keeps its width with the boss crit card under it; the Arcana, the chosen piece and its lines sit beside.",
      "Daevanion: the points left are no longer shown (they could be wrong, 23 told where the game had 0), so the plan no longer asks for more points than you have.",
      "Skills: a speciality is no longer marked to take before the skill reaches its first step.",
      "Fixed: a missing space after an item's enchantment (+1Chalice).",
    ],
  },
  {
    version: '0.3.45',
    items: [
      "Skills: your three skill profiles are read live: the active one, its stigmas, specialities and points follow your switches in game.",
      "Skills: pick a profile's use (Solo, Group, Tank, Heal, PvP) to see the stigmas to slot and their levels, from post-patch guides and MetaBot's top 5,000 players; Reset shows them as they are.",
      "Skills: active and passive skill points are checked against the levels the best players run, counting what your boards, cards and gear already give.",
      "Skills: hover a skill or stigma for its in-game tooltip at your level, and a stigma's step bonuses.",
      "Arcana and Daevanion: skills the build raises to 20 are never capped, and the Daevanion plan no longer shifts with the cards you wear.",
      "Fixed: at login, a character's skills could land in the previous character's profile.",
    ],
  },
  {
    version: '0.3.44',
    items: [
      "Equipment guide: a held piece to transfer from or onto is shown only when both are gold or better, one per case (no more copies).",
      "Arcana: skills the class leaves low (Gust Rampage, Arrow Scattershot, Rapid Scattershot) no longer count as wanted, and a full card is no longer told a skill as carried as its own would be better.",
      "Inventory: item icons in the guide and the hover card have their grade's frame.",
    ],
  },
  {
    version: '0.3.43',
    items: [
      "Skills: a speciality you pick in game shows at once on the Skills and Inventory pages, no zone change needed.",
      "Arcana: the guide compares cards by the set the best wear on each slot (Vigor, Magic on the Bell...), then grade, wanted skills and god stat, and shows the best card held.",
      "Arcana: a card's set and god stat are shown; common cards lose their frame.",
    ],
  },
  {
    version: '0.3.42',
    items: [
      "Arcana: every god stat is named (Destruction, Death, Wisdom, Destiny, Space... showed as Stat 0x...).",
    ],
  },
  {
    version: '0.3.41',
    items: [
      "Inventory: Damage Boost lines read right (they showed 0x1c), as do Critical, Back and Front Attack Damage Boost and Move Speed.",
      "Inventory: the \"On bosses\" card and the character sheet load as the page opens, no longer only after picking another character.",
    ],
  },
  {
    version: '0.3.40',
    items: [
      "Daevanion: a new page (Records) shows your boards as in the game, the points left, and the nodes to take or give back, from the top players' boards on shugo.gg.",
      "Skills: a new page (Records) with the order to raise your skills and the specialities to take, as the top players run them.",
      "Inventory: each equipped piece has a guide to its lines, manastones, enchant, Soul Binding and Soul Fuse.",
      "Inventory: an \"On bosses\" card shows your crit rate out of stagger against the 50% cap, how often you are parried, and whether more Critical Hit or Accuracy is still worth it.",
      "Gear lines, manastones and Daevanion count Critical Hit and Accuracy less when you already have enough on bosses.",
      "Item details: questlog's item database is read at its new address.",
      "Duty board: a character switch no longer counts as a reroll's cost.",
    ],
  },
  {
    version: '0.3.39',
    items: [
      "Loot stats: a cube opening of 3 cubes counts 3 (it counted 1), and the runs already kept are corrected.",
      "Duty board: the window stays up while the board is open, even if you move.",
      "Duty board: the missions taken today on the server (any character) are read from the game; the board is no longer watched once all are taken.",
      "HUD: a duty icon shows the missions left today; click it to open the duty board in the panel.",
      "Field bosses: a boss whose respawn time has passed shows as up instead of vanishing from the list.",
    ],
  },
  {
    version: '0.3.38',
    items: [
      "Fix: the overlay no longer freezes (then closes) on Abyss Points bursts, as in the corridors.",
      "Minimap follow: after a teleport, the minimap is found again at once instead of half a minute later.",
    ],
  },
  {
    version: '0.3.37',
    items: [
      "Characters: a link button next to Copy aion2lab code opens the aion2lab.dev build optimizer.",
    ],
  },
  {
    version: '0.3.36',
    items: [
      "Kina chests: the window opens with the market only, no longer with the shop, and closes as you close the market.",
    ],
  },
  {
    version: '0.3.35',
    items: [
      "Recipes: a new tab with every crafting recipe of your faction, by craft and kind, rarity and item level: what each takes with what you have of it, and once priced (one or 20 at once) each ingredient's cost, crafting it buying what you lack or it all, and what it sells for, a proc and your mastery's success counted, on your server and the world market.",
      "Recipes: favourites, craftable now, a craft count, sorting by profit or margin, and an ingredient you can craft linked to its recipe; a recipe's sure way and its proc way shown together.",
      "Kina chests: as you open the market, a window with the three Kina chests' prices on the exchange, now and over 7 days, 30 days or all, for a million Kina so they compare.",
      "Duty board: seen opening in every language by the Journal's title and the lit Duty tab, faster, and no longer opening on a character switch or once the server's 5 missions are done.",
      "Minimap: follows you every 150 ms and smoothly, with the game's arrow and camera cone, its distance rings, and the game's own icons masked when matching (the Abyss).",
      "Enemies: followed as they move, drawn as the game's red triangle, and coloured by their combat power against yours (green to red), their level and item level read as they come.",
    ],
  },
  {
    version: '0.3.34',
    items: [
      "Characters: a Copy aion2lab code button under each character, its stats, skills and specialities, genus and titles as the code aion2lab.dev's build optimizer imports (the Abyss Logs format), read as the game sends them.",
      "Characters: the combat power is the game's own once it has told it, no longer NCSoft's site's a day late.",
    ],
  },
  {
    version: '0.3.33',
    items: [
      "Abyss: players of your own server no longer shown as enemies (their server was sometimes read wrong, 6400 for 1305).",
      "Black Cloud Merchant: a soul bought shows +5 souls, as the game gives, not +1.",
    ],
  },
  {
    version: '0.3.32',
    items: [
      "Duty board: a reroll's cost learned from its own Kina spend only (two rerolls close together were added up), and the window no longer blinks as you reroll.",
      "A data file Windows refused to save for a moment is saved again a second later.",
    ],
  },
  {
    version: '0.3.31',
    items: [
      "Large Hidden Cube: the new big cube found, bigger and violet on the maps, by its name on the minimap and the bar.",
      "Minimap follow: a place read off the game's minimap that cannot be where you surely are (gathering, casting) is left out, and the minimap looked for again around you.",
      "Gatherables: Sapphire and Orichalcum spots named from the start, and every kind learnt from all the spots ever seen.",
    ],
  },
  {
    version: '0.3.30',
    items: [
      "Screen captures (the minimap's follow, Map V2) only while the game runs, even with the app kept awake without it.",
    ],
  },
  {
    version: '0.3.29',
    items: [
      "Minimap: follows you as you walk, ride or fly, read off the game's minimap on the screen (an option: pick the game's minimap once), with an arrow the way you are going.",
      "Gatherables on the maps: the spots the game shows you bright, the map's other places dimmed; the map's points corrected to the game's, and those that do not exist left out.",
      "Gathering respawns: the spots you depleted ringed with when they should be back (an option), and the minimap's view circle (an option).",
      "Gathering outcome: every kind's Plentiful Harvest and the gemstones' doubling read, a failure's last roll no longer lost, the ring in the colour of what it gives; a bonus item beside it no longer squeezes it.",
      "Pets: the Souls box tells your souls out of all those needed for every pet at the top level, and the percentage.",
      "Duty board: left alone once the day's five missions are taken.",
      "Memory: the overlays share one process and keep only what they show, about 40% less memory.",
      "Join requests cleared as a dungeon starts; a dungeon in another mode shown on its map; an overlay Windows left at its old size set again.",
    ],
  },
  {
    version: '0.3.28',
    items: [
      "Stats: Crafts and Gathering tell how lucky each row was, as Loot does.",
      "Stats: the loot luck leaves out the items that drop several at once (Amplify Stone Fragments), whose rates are unsure.",
      "DPS meter: just the size of your row alone or of your group, whatever the height set.",
    ],
  },
  {
    version: '0.3.27',
    items: [
      "Stats: how lucky you were for the filters picked, from no luck at all to very lucky, overall and for each loot category.",
      "HUD: the corridors left count the closed ones out, as the Characters page does.",
      "Enemies: every window and the alarm tell the same threats, the Abyss's other servers included.",
      "DPS meter: shows as you enter a dungeon, even when hidden while idle.",
    ],
  },
  {
    version: '0.3.26',
    items: [
      "Updates: the newest version goes in at once, not one update after the other.",
      "DPS meter: starts over as you enter a dungeon, with a row for each member of your group from the start.",
      "Join requests: one you reject leaves the list.",
    ],
  },
  {
    version: '0.3.25',
    items: [
      "PvP page: only the kills that concern you (yours, your deaths, those of players you fought, your legion's), each kill or assist with the Abyss Points it earned and the rank points it gave or took.",
      "Enemies in the Abyss: other servers' players too, whatever their side.",
      "Watcher Kaira: shown dead once killed, in view or as the Abyss's list says.",
      "DPS meter: starts over as you switch character.",
    ],
  },
  {
    version: '0.3.24',
    items: [
      "Duty board window: no longer opened as you leave the Shugo Festival or enter the Abyss.",
    ],
  },
  {
    version: '0.3.23',
    items: [
      "Duty board window: no longer opened as you log in or switch character.",
    ],
  },
  {
    version: '0.3.22',
    items: [
      "Updates from the menu: the app restarts on its own once the new files are copied (it closed and stayed closed). The update to this version still needs the step by hand: run nayel-install-update.ps1 from the %TEMP% folder once the app has closed.",
      "Cleanup: what earlier updates left in the temp folder (hundreds of MB, old Lokthar names too) removed at every start; Lokthar's old data can be removed from Settings → Cache.",
    ],
  },
  {
    version: '0.3.21',
    items: [
      "Duty board: its window opens with the Journal's Duty tab (learned once in its settings) and closes once your 5 missions are taken; each mission on one line with its rewards' icons; the advice weighs taking some then rerolling, at your server's market prices (questlog.gg), with rewards you can leave out or want first.",
      "Arenas in the session: each match a run, Solo or Co-op, with your kills, deaths and assists; the other team your enemies, whatever their race.",
      "Sessions: Hidden Cubes with all they gave, the Nightmares, arenas and Shugo games each one group to open, a gathering's bonus (a Poko's Skin Bundle) counted and shown beside its icon, the game's icons for Kina and the currencies.",
      "Characters page: a wallet (Kina, Abyss Points, Oath Coins, Phantasmal Fragments, Centuryroot Tokens), the season's weekly bar, and the corridors open this time shared by the server's characters.",
      "DPS meter: no other players' fights, no rows of 0, no more rows than your group in an instance, names that come late shown, and you known even when the app started mid-game.",
      "Flight timer: steady in the air, refilling as soon as you land, even after the app restarted.",
      "Personal bests: Corroded Decontamination Facility (2100) and the Hard modes' item levels.",
      "Faster and lighter: much less work every second on several pages, portraits kept as files, a smaller app.",
    ],
  },
  {
    version: '0.3.20',
    items: [
      "Duty board: its window opens each time you open the board in game, not only the first.",
      "The app's last Lokthar names are Nayel's (the engine, the update's folder). Updating from Settings works from this version on.",
    ],
  },
  {
    version: '0.3.19',
    items: [
      "Updating from Settings works again: a retry no longer fails on the earlier attempt's files.",
      "Characters page: the portrait of a character the overlay never saw on the selection screen, and its refresh button, work.",
      "The Unified HUD has the Aggro overlay's button.",
    ],
  },
  {
    version: '0.3.18',
    items: [
      "Personal bests redone: a tab per kind of content (Expeditions, Transcendence, Nightmares, Ascension Trials, Sanctuaries), each a grid of every instance and boss in the game's order with the item level each mode asks, best DPS or fastest run, each character on their own line, each value a link to its fight.",
      "New Aggro overlay: the monsters on you, the bosses first, as soon as one takes you as its target; and the party frames show whom the boss is on, at once.",
      "Party frames show each member's debuffs, as the Buffs overlay shows yours.",
      "Duty board: today's missions ranked by what you are after, in a window as you open the board in game.",
      "Characters page: each expedition's cubes toward its guaranteed chest, the season's weekly bar and the Shugo Festival's games for Festival-Loving Daeva, and a wallet (Kina, Abyss Points, Oath Coins).",
      "Pets: where each comes from (a boss, an instance, the Black Cloud Merchant), a filter by it, and the dungeons' maps with their spawns.",
      "Sessions: each run's DPS, a run timed on the game's own clock (the countdown left out), each entry of a daily, a Nightmare or a trial its own run, and a run going on when the app restarts.",
      "An Overlays page lists every overlay with its settings; a search finds any setting (Ctrl+F); the overlays have English names that say what they do.",
      "DPS meter: ten rows in a raid, and a fight keeps only the players who took part in it.",
      "Fixed: an expedition's chest counted one cube of two with the membership; the group's deaths counted monsters; data could be lost on closing the app.",
    ],
  },
  {
    version: '0.3.17',
    items: [
      "What comes into your characters' hands is journaled, with when and where from (a Hidden Cube, a dungeon's cube, a box, a duty mission); the Inventory page shows what came lately, and a searched item when it last came.",
      'Each Hidden Cube you open is in the session and its history, with what it gave.',
      "The overlays can be placed with a button in the dashboard's title bar instead of whenever it is in front (Settings → This window); an Alt+Tab through the dashboard no longer shows them all.",
      "The Unified HUD's buttons are back.",
      "New default settings: the overlays' places and sizes, the party frames, the DPS meter and the map's options as Nayel plays with them.",
    ],
  },
  {
    version: '0.3.16',
    items: [
      "New Inventory page: each character's bag, equipment laid out as in game (soul binding, stones, each stat's roll), warehouse and Arcana, and the account's warehouse.",
      "Party frames made to heal by: shields, debuffs and the boss's target. A flight timer and a stagger gauge.",
      'Gathering and crafting: the outcome (fail, rank up, x2, proc) known as it starts, in its own window. A Stats page with Loot, Crafts and Gathering.',
      'Personal bests on their own page (best DPS, party DPS and fastest kill on each dungeon boss), each opening its fight. World bosses and dummies you did not hit are no longer kept.',
      'Unified HUD by click only: Kina and Abyss Points per hour for farming only (dungeons apart unless set), session totals, join requests, personal bests and corridors, the icons to pick.',
      "Rift, Kaira, corridors and the siege on Europe's server clock (corridors and the siege on Thursday and Saturday).",
      'French in place of Spanish. Guild, Guild Events and Boss Runs removed.',
      "Settings reorganised: each overlay's on its own page, with the same rows (opacity, size, hide while idle, reset position). Every overlay shows a sample to be placed.",
      'DPS meter: every member of your party gets a row, without resizing it in a dungeon.',
      "Maps: each pet's portrait over its spawns; a click on one shows that pet alone, its spawns lit up.",
      "A run you go into as the app first knows your character (started before a Shugo Festival's game or a dungeon, the teleport telling it who you are) is kept in your session.",
      'The portable update no longer leaves a window waiting: the new files are put in as soon as the app has closed.',
    ],
  },
  {
    version: '0.3.15',
    items: [
      "Nayel Overlay: Lokthar with play sessions, dungeon loot and duty missions. Its own name, exe and data folder (Lokthar's data is copied in on the first start), and updates from its own releases.",
      'Sessions: each dungeon run with its mode, clear time, deaths, cubes and loot (gold equipment, materials, wings and artworks, Arcana cards), Shugo Festival chests, field boss chests, gathering stats and duty missions with their reward lists and chances.',
      'New Past sessions and Loot pages: every session in a list with all of it beside, and your loot rates per run, cube or hour against the drop rates of the game.',
      'The Lokthar site (guild events, your characters sent to it) is off until you turn it on, on the Guild Events page.',
    ],
  },
  {
    version: '0.3.14',
    items: [
      'New Guild page: every member of your Lokthar roster with all their characters, their gear score, combat power and Odyle energy, by member or as one list, filtered by class and name.',
      'Your characters sync with lokthar.com: it shows them on its dashboard with their energy and entries, your main is starred on the Characters page, and characters it has no alt for become your alts there (only if one of your characters is on an Aion 2 roster).',
      'New Join requests widget: everyone who asks to join your party, with class, combat power and gear score (the game shows only the first), up while people apply and hidden after a time you set.',
      'Odyle Energy updates the moment you open a chest or use a recharge item.',
      'Abyssal Forge: Ludra Easy and Hard fights are recorded, and the Combat history tells the difficulty (and the other dungeons\') apart.',
    ],
  },
  {
    version: '0.3.13',
    items: [
      'New Unified HUD (its own page): one small bar at the top of the game with the next two events and your ping, which unfolds on hover into buttons for the DPS meter, map, kill feed, pets and Boss Runs, a speaker that mutes every sound, and a cog that opens the app. It shows what you are hitting, Kina and Abyss Points per hour while they come in (a rift\'s total during a Spacetime Rift), a Hidden Cube in view, the enemies who can attack you, a field boss alive, a guild event about to start and where you last died, each only while it matters.',
      'The Unified HUD is on from this version and the other widgets (map, timer bar, Boss Runs, kill feed, Enemies, My skills, Training dummy and Buffs) start closed, once: the DPS meter and the pets HUD stay as you had them, and each widget is a click away from the HUD\'s buttons or its page. The HUD shows your Odyle Energy and ping by default, and its settings page is reorganised.',
      'The Unified HUD shows a player the moment you select them (name, class, legion, combat power, gear score), and keeps what it learns of each player between runs; the DPS meter can follow your last hit so hitting a player shows at once.',
      'Abyss Points per hour, like the Kina: at the top right of the HUD and on the Session page, with this week\'s total against its limit.',
      'New Cache page (in Records): the disk the app uses, with buttons to clear it.',
      'Combat history (was History): a fight opens in the page with a Back button, keeps real player names, and fights are grouped by dungeon.',
      'DPS meter: three row styles, combat power next to names, and a bars-only mode.',
      'PvP fights: Details lists everyone in them, with a rotation timeline and each kill\'s Abyss Points.',
      'Abyss Points count from your balance, so corridor kills show; My skills has an X.',
      'The PvP page lists your rift farms with the Abyss Points earned in each.',
      'The DPS meter reads the game\'s traffic again after the 2026-11-04 patch.',
      'Pets keep the souls past a level\'s cost, and a pet from a chest counts at once.',
      'A field boss that is up stays on the timer bar as Alive.',
    ],
  },
  {
    version: '0.3.12',
    items: [
      'Eternal Gartua and High Commander Lagta respawn 11 hours after they die (the 2026-11-04 patch), on both sides, and Argo, the Spirit King spawns at 10:30 and 22:30 every day: lokthar.com has the new times, and the Field Bosses page takes them from the game as before.',
      'Watcher Kaira no longer stays dead on the Abyss tab after you see it killed: it counts down to its next scheduled spawn.',
    ],
  },
  {
    version: '0.3.11',
    items: [
      'New Guild Events page: the guild\'s events on lokthar.com that ask who is coming (the Rift at 23, a raid night...), answered Sign up, Maybe or Decline, here or from a popup over the game in the bottom right corner of the screen, as soon as an event is made. Open one to see who comes, going first, then maybe, with each player\'s class, gear score and combat power. The site knows you by your characters: no sign-in.',
      'The Field Bosses page has an Abyss tab: Argo, Watcher Kaira, the three Guardian Lord Nahmas and the Executors, with their respawns and alerts, updated each time you enter the Abyss.',
      'The timer bar names a timer the moment you hover its icon, with the time it starts.',
      'Watcher Kaira has its time on the Abyss tab (the game sends none: it follows its schedule, every 3 hours), and the Kaira alert now matches the game\'s countdown. Guardian Lord Nahma\'s alert takes the game\'s own time once you enter the Abyss, and is at 21:10, as the game has it. The South America region is confirmed (UTC-3).',
      'The Lokthar sync sends the Abyss\'s bosses too, so lokthar.com follows Argo, the Spirit King from the game (it respawns 12 hours after it dies).',
      'New Boss Runs page: Verteron\'s bosses in the order they spawn, each with its closest Kibelisk as chat calls it (Dartan, TP 33), and a list over the game that comes up by itself when more than 2 spawn within 10 minutes of each other; a boss killed near you is struck out and fades away. Move it by its header, size it by its corner, minimize it, or close it until the next run. How far ahead it looks, how many it lists, and whether it also comes up when several bosses are alive at once (leaving out the bosses you mark low priority there; Neikel, Kutar and Kernon, back every 30 minutes, start marked) are set on the page.',
      'The Field Bosses page has an Asmodian bosses tab: Altgard\'s 24 field bosses, with their respawns and alerts, updated when you open Altgard\'s map in game (an Elyos can too).',
    ],
  },
  {
    version: '0.3.10',
    items: [
      'The kill feed no longer wraps its title bar onto two lines, and it can be resized from its corner (a double-click there resets it).',
      'The Black Cloud Merchant\'s pets window goes away once the shop is gone from the screen, and comes back when you open a tab of the shop again.',
      'The Black Cloud Merchant\'s pets are forgotten when you switch characters: each character has its own shop.',
      'Hidden Cubes are cleared when you switch characters, like the merchant\'s pets.',
      'The Characters page takes a Nightmare or an Ascension Trial off as soon as you enter it, and the Ascension Trial shows the entries you have left (it showed the weekly cap before).',
      'Escape puts the dashboard away (back to the game); in a text box it leaves the box first, and on a pet\'s map it closes the map first.',
    ],
  },
  {
    version: '0.3.9',
    items: [
      'Where you last died in PvP is marked with a skull on the maps (Map page, map overlay, Map V2), and the kill feed\'s skull opens a small map of it.',
      'The floating icon shows a yellow "!" when a newer version is out (looked up by itself now and then), in place of the session\'s soul count.',
      'Enemies on the map are red when they can attack you (PvP on, or anyone in the Abyss) and grey with their PvP off.',
      'The kill feed has a speaker button to mute or unmute the enemy sound.',"Enemies nearby reads players' PvP right: some with it off were marked PvP (and set off the sound), and a player switching it on in view is marked straight away.",
      'The DPS meter has a button to show or hide the My skills overlay.',
      "The Characters page shows each character's Abyss corridors (Reshanta's Root, Sulfur Tree Island, Archipelago of Siel's Wings): which are still to do since the last reset, on Mondays, Thursdays and Saturdays at 21:00.",
      "Markers on the game's own map: pick the part of the screen where you keep the game's map, and gatherables, your tracked pets' spawns, Hidden Cubes and enemies are drawn on it, following it as you zoom and move it (the new Map V2 page).",
      "The markers on the game's map follow it more surely: the game's own map of your zone at full detail is downloaded the first time you are there and kept (the one the app comes with is used meanwhile).",
      'Gatherables on the maps: ores, gemstones, logs and plants in Verteron and Altgard, as their icons, on the Map page and the map overlay (a switch on each). A new Gatherables page pins the ones you are after, so the maps show only those.',
      'The Map page keeps its switches (Pets you still need, Hidden Cubes, the pets hidden) as you left them.',
      'Resizable map overlay: drag its bottom-right corner (double-click it for the default size). Hovering the map shows a slider for its opacity.',
      'Resizable DPS meter: drag its bottom-right corner (double-click it for the default size). It can also hide itself when no damage has come in for a while (15 s by default), in its settings on the Combat Meter page and in Settings.',
      "The Characters page: every character of your account with its class, level, gear score, combat power and portrait, and their Odyle Energy, Nightmare and Ascension Trial at a glance, read at each login and refilled on the game's schedule in between.",
      'What the game sends as you connect, before the overlay found its connection, is read too: nothing from the login is missed when the overlay opens with the game.'],
  },
  {
    version: '0.3.8',
    items: ['The Spacetime Rift and the daily and weekly resets were an hour off: the rift is now at 2, 5, 8... UTC (17:00 in Buenos Aires) and the resets at 07:00 UTC (04:00 in Buenos Aires).'],
  },
  {
    version: '0.3.7',
    items: [
      'In the Abyss, where everyone fights, the enemy sound plays for every enemy, PvP on or not.',
      'The app is now lokthar-overlay.exe (was Aion2DropTracker.exe). A taskbar pin to the old one needs pinning again; a portable copy of 0.3.6 or older updates by hand this once.',
    ],
  },
  {
    version: '0.3.6',
    items: [
      'Alt+Shift+R starts and stops the packet log from the game, with a pill over the game while it records.',
      'The packet log can be copied while it runs: it is written to disk every second.',
      'Enemies nearby and the PvP log show combat power as soon as a player comes into view.',
      'PvP fight details include your allies\' hits on the enemy and the enemy\'s hits on them.',
      'Alt+E hides the dashboard again when it is open.',
      'PvP fight details show the enemy\'s name in red.',
      'The app is in Spanish (with the community\'s game words), or English: switch on Home or in Settings.',
      'The app opens on Home, with a greeting that knows the time and what is going on.',
      'Enemies nearby marks the players with their PvP on and lists them first; the enemy sound plays only for them (a setting on the PvP page).',
      'Without Npcap, Home says so with a link to download it, and the overlay starts by itself once it is installed.',
    ],
  },
  {
    version: '0.3.5',
    items: [
      'Check for updates now downloads, installs and restarts by itself, the portable copy included.',
      'Updates and What\'s new have their own place in the sidebar.',
    ],
  },
  {
    version: '0.3.4',
    items: [
      'Click your PvP kills and deaths to see the fight: damage, DPS and skills on both sides.',
      'Fights are saved for assists too, when someone else takes the kill.',
      'Enemy players show as red pins on the map overlay.',
      'Fixed: enemies stayed on the Enemies nearby list after leaving or dying.',
      'Players\' classes are read from the skills they use: class icons on kills, enemies and fights.',
    ],
  },
  {
    version: '0.3.3',
    items: [
      'New Enemies nearby overlay: enemy players around you, with class, server and combat power.',
      'Sound alert when an enemy comes into view (Enemy spotted by default).',
      'Your target under the kill feed: class icon, name, server and combat power.',
      'Class icons on the kill feed, the PvP page and the Enemies list.',
      'Kill feed and Enemies: background opacity down to none, with glowing text.',
      'Kill feed and Enemies can be minimized from their header.',
      'All PvP overlay settings are now on the PvP page.',
      'Choose the Hidden Cube sound, test it, or add your own mp3.',
      'Pin as many pets as you like; the HUD shows the first 15 and counts the rest.',
      'Pin or unpin a pet from its own page.',
      'HUD mode (this session or pinned) can be switched from the Pets page.',
      'The map overlay always shows your pinned pets that spawn in your zone.',
      'Pets page: "only in Verteron/Altgard" and "only in Reshanta" labels per faction filter.',
      'Bigger, square map on a pet\'s page.',
      'Fixed: pets jumping to "max" before reaching Lv3.',
      'This What\'s new page.',
    ],
  },
  {
    version: '0.3.2',
    items: [
      'Portable zip: run without installing.',
      'Sync now button for field boss timers.',
      'Field Bosses page shows time left and exact respawn times.',
      'Packet log for debugging, in Settings → Developer.',
    ],
  },
  {
    version: '0.3.1',
    items: [
      'Minimize buttons on the damage meter, map and training overlays.',
      'The dashboard hides when you click back into the game.',
      'Fixed: clicks ignored on the meter and map overlays.',
      'Fixed: the CC overlay could not be dragged.',
      'Centre on me button on the map overlay; the map stays shown when you fly.',
      'Training runs keep a full skill breakdown, with Details.',
    ],
  },
]
