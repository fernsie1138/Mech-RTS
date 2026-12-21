# Changelog

## v142 Zig-zag trench: longer zigs, zig-zag dirt
- Each zig of a zig-zag trench is twice as long (a 10-unit section is now one zig and one zag, swinging 3 to each side).
- The brown fresh earth and the spoil bank follow the zig-zag too, instead of a straight band.

## v141 Bunkers and zig-zag trenches; splash and price changes
- **Mobile Infantry research** now costs ⚡500 (was 1500).
- **Splash damage** taken: Defend × 0.6 (was 0.65); in a trench or Fighting Position × 0.5 (was 0.6); Infantry in a foxhole × 0.4 (was 0.45).
- **Zig-zag Trench** (new Engineer build item; Infantry with Entrenching Tools can dig it too): ⚡40, 9 s per 10-unit section. Thinner and a little shallower than a trench, and it zig-zags along its line, with sandbags along the zigs. **Infantry only**: a trench's cover (0.5) and detection, and splash × 0.45. Mechs and vehicles get nothing from it, but can drive across. A squad ordered beside one steps into it.
- **Bunkers** can be built by Engineers: ⚡250, 25 s. Tap to place (drag across to turn it), then Build. It becomes a building like the map's bunkers: up to 2 squads go in and fire from it. Your Engineers can demolish it (half the cost back).
- **Bunkers are 75% of their old size** (6 across instead of 8), the map's bunkers too.
- **Fighting Position is 75% of its old size**: 7.2 × 9.3 (was 9.6 × 12.4). A Land Fortress still drives in, but no longer fits with room to spare.

## v140 The Technical; setting a unit's facing
- **Technical** (People's Freedom League only, your model): a pickup truck with a weapon on a pylon in the back and a second weapon on the dashboard in front of the passenger seat. Two fighters sit in the front seats.
  - BV 2, build time 5 s, speed 8, strength 150, weapon rating 5, sight 50, detection 45, accuracy 0.5, turn speed 6.
  - Stock weapons: infantry AT Missile (on the pylon) and infantry Light Machine Gun (on the dashboard).
  - It can carry infantry and vehicle weapons alike, two at most (two mounts). Design variants of it in the Lab (from the HQ).
  - The pylon gun turns all the way round; the dashboard gun swivels on its own mount. Both fire on the move. Its wheels roll as it drives.
  - Cost ⚡120 (you didn't give one; easy to change in Dev -> Stats).
  - A PFL enemy builds Technicals too, alongside its squads.
- **Facing**:
  - Press and hold one of your units for about half a second, then drag: a green arrow follows your finger. Let go and the unit turns on the spot to face that way, and keeps facing it. If the unit is one of several selected, they all turn.
  - Press and hold open ground with units selected, then drag: they go there, then turn to face the arrow.
  - A unit with an enemy in its sights fights first. Any other order (or Stop) forgets the facing. Saved games keep it.
  - A quick tap and a quick drag (box select) work as before.

## v139 Natural rivers and canyons
- Rivers and canyons on random maps no longer look like an even tube. Along the way:
  - the width swells and narrows;
  - the banks are ragged, not smooth curves;
  - the grade changes from stretch to stretch: gentle shelving banks, steep cut banks, and in canyons cliffs and stepped rock ledges;
  - the slopes are broken and uneven, and a canyon floor is no longer dead flat.
- Lakes and dry basins get ragged shores, gentle on one side and steep on another.
- The editor's River / Canyon tool draws the same way: one stroke gets ragged banks that change in width and steepness as it goes. Going over the same ground again gives the same banks.
- Rivers still block units the same as before (bridges are still the way across), and the water still lies flat.

## v138 Industrial buildings
- The editor's buildings are now two sets. **Frontier** has the houses you had before (and the factory, bunker, wall and bridge). **Industrial** is new.
- Industrial houses, low and blocky with a sci-fi touch (glowing cyan energy lines, power cells and lamps):
  - **Workshop**: roller-shutter bay, saw-tooth skylights, chimney stack, power cell.
  - **Twin-bay garage**: two roller doors, antenna array, charging pylon.
  - **Container hab**: three cargo modules round a lit airlock, solar panels.
  - **Pump house**: water tower on legs, glowing filter column.
  - **Barrel hut**: half-round ribbed roof, lit door.
- Multi-storey industrial buildings. Infantry can go in and move up and down storeys, as in the tall houses. If a storey is blown away, the storeys above it collapse.
  - **Works block** (2 storeys): outside stair and balcony.
  - **Process plant** (3 storeys): storage tanks joined by a pipe rack, balconies.
  - **Refinery tower** (4 storeys): distillation column, flare stack.
- Works:
  - **Tank farm**: four tanks with a catwalk over them. The tanks explode.
  - **Fusion core**: glowing containment drum. Its core explodes.
  - **Fabrication hall**: gantry crane over its yard.
- **Connect** (in the Industrial menu): **Catwalk**, **Conduit** and **Gantry**. Tap one building, then another, and the link is built between them.
  - It meets both buildings at the lower one's upper level and stands on its own legs down to the ground.
  - Units walk and see under it. It breaks under fire.
  - Moving a building afterwards doesn't move its links.
- Random maps:
  - Some towns are built in the Industrial style.
  - Most industry sites are now industrial works joined by catwalks, conduits and gantries.

## v137 No rocket
- The Rocket is gone from the editor's Spacecraft menu, and random maps no longer put one on a landing pad. Shuttle, Lander and Freighter remain.
- A map or saved game that already has a rocket still loads and shows it.

## v136 Title screen picture
- The title screen shows David's picture of a mech in battle, filling the screen.
- MECH RTS is large in the top right corner, and the main menu buttons sit in the bottom right corner. On a short screen, such as a phone held sideways, the buttons go in two columns.
- New Game, Campaign and Instructions still open their usual panel, over the same picture dimmed.

## v135 Campaign planets from David's pictures
- The campaign planet is now one of David's planet pictures (seven different planets; one picture was sent twice), and only one quarter of it is shown. That gives 28 different looks.
- Each new campaign picks the picture and the quarter at random and keeps them. A campaign started before v135 is given one the first time its planet is shown.
- The quarter is turned so it always sits in the same place (the planet's centre at the bottom left corner). The planet's edge fades softly into space.
- The routes between regions have a dark edge, so they show on bright deserts and clouds.

## v134 Campaign planet screen redrawn
- The campaign's planet screen follows David's sketch. A quarter of the planet fills the screen from the bottom left corner, with a starfield, a lit surface and a blue atmosphere at its edge.
- The regions and their routes are spread across the visible part of the planet, sized to the screen.
- The planet's name is large in the top right corner. The details (factions, regions held, difficulty, the picked region) and the buttons sit under it, right-aligned, their lines following the planet's curve.
- Veterans opens the roster as a panel in the bottom right corner.

## v133 Landing zone at your end of the map
- Your dropship no longer lands anywhere in your half. Each match it gets a landing zone: a circle round the middle of your end of the map, reaching out 50 to 100 units from that point (picked at random every match).
- The zone is lit up and ringed in blue while you choose. The rest of your half stays dimmed. A tap outside the ring is refused ("Land inside your landing zone").
- If nothing in the zone is level enough to land on, the zone grows until there is room. It never crosses into the enemy's half.

## v132 New dropship model; pick your whole veteran roster
- The dropship is now your model (Tiger Class), both your home base and the Retreat ship. It flies in with its legs folded and the ramp shut, lowers its four landing legs as it comes down, and then drops the ramp at the front. On take-off the ramp closes and the legs fold away. Flames show under the lift engines and behind the main engines while it flies.
- It is painted grey with heavy wear like the mechs: worn and repainted panels, chipped edges, rust and oil streaks, scorch marks, soot low down and dirt on top. Your side's ring and star are on the roof.
- The two free turret pads are now the round pads on each side of the ship (from the model), and turrets stand on them.
- The ship no longer spins round as it lands. It flies straight in from behind your side, nose first.
- At the end of a campaign battle you now choose your whole roster. The debrief lists everyone who came through (new units and veterans) and, under **Did not fight**, the veterans who sat the battle out. Tick who to keep (up to 12). An unticked veteran is dismissed. All veterans start ticked. This works after a victory, a retreat and a defeat too, though after a defeat only veterans can be kept, as before.

## v131 Squads settle into foxholes; sandbags stay on top
- An Infantry squad that stops right next to a free foxhole now steps into it by itself, even if you didn't tap the hole exactly. Once in, its soldiers bunch up in the bottom of the hole and crouch behind the sandbags, and a green marker pops up on the hole, so you can see they're in it.
- Moving off climbs out again. A foxhole another unit is standing in is left alone.
- Sandbags round foxholes and along trenches are set back on the ground every time it changes, so a crater's raised rim nearby no longer buries them. Bags right where a shell lands are still knocked down, as before.

## v130 Your base lands by dropship
- You no longer start with an HQ building. Your base is a big dropship, and you choose where it lands.
- After **Start**, the match waits. Your half of the map is shown (the enemy's half stays dark): tap where the dropship should land, anywhere on open, level ground in your half. A green ring marks a good site; a red one, a spot it can't use (over the halfway line, on a capture point, too near the edge, or on cliffs, buildings or water). A tap close to a good spot moves to it. Tap **Land Here** and it flies in from behind you, turns round as it hovers, and sets down with its ramp toward the front; then the match starts.
- The dropship does the HQ's job: it makes Engineers, Infantry resupply at it, it has a gun on its spine, and losing it loses the match. It has the HQ's strength.
- Two yellow turret pads stand beside it: a turret on either costs power but no Battle Value, as before.
- Trees under it are flattened as it lands, the ground is levelled, and it leaves scorch marks.
- The enemy keeps its HQ. A PFL side still has its hidden HQ in a building, and the Testing Area lands your dropship at once at the usual spot.
- Saved games keep where it landed.
- Fixed: with units selected, a tap on a landed Retreat dropship always sends them aboard, even when a unit or building is under your finger too.

## v129 Retreat by dropship; battlefields remembered
- Campaign battles have a **Retreat** tab (next to Pause, Ranges, Nav and FPS). Tap it, then tap where the dropship should land: it comes down on the nearest open, level ground there 15 seconds later. The tab counts down, and a ring marks the landing zone (yellow on its way, green once down).
- Once it has landed, select units and tap **Board Dropship** (or tap the dropship itself): they walk to its ramp and go aboard, leaving the field. The tab reads **Launch (n)** with the number aboard. Tap it, then tap again within 3 seconds to confirm, and it takes off.
- The battle then ends in a **Retreat** debrief: the units aboard can be kept as veterans as after a win, the veterans left behind (or killed) are lost, and the region stays the enemy's (counted as a loss). If your HQ falls while units are aboard, the dropship gets away with them.
- The dropship can't be shot down; units walking to it can. Units aboard can't get off again.
- A campaign region now keeps its battlefield: craters, scorch and rubble marks, ruined buildings, felled trees, sandbags and wrecks are all still there when you fight over it again. Abandoning a campaign clears them.
- Saved games keep the dropship, who is aboard and who is on the way. Saves also keep ground marks still waiting for their pictures to load.

## v128 Bigger Small maps; campaign difficulty climbs
- Small maps are now 192 across (halfway between the old Small, 128, and Medium, 256). This covers Random Map, the editor's New and campaign regions. Small random layouts get the towns, rivers and farms a Medium one would.
- Campaign: the Enemy Difficulty is no longer chosen. It starts on Normal and gets one step harder every 2 regions you take: Normal, Normal, Advanced, Advanced, then Expert. Losing a battle doesn't change it. The planet screen shows the current difficulty and how many more regions until it gets harder. The Pause menu has no difficulty buttons in a campaign battle.

## v127 Campaign Mode
- New **Campaign** button on the title screen. Start a campaign by choosing both factions and the Enemy Difficulty. You then fight across a planet of 8 regions joined by routes.
- The planet screen: your regions are blue and the enemy's are red. The regions you can attack (next to one of yours) are ringed in yellow. Tap one, then **Attack**.
- Each region is its own random map, with its size and tile set fixed for the whole campaign. Win the battle and the region is yours, which opens up its neighbours. Take every region to win the campaign. A lost battle can be fought again.
- **Veterans:** after a win you pick, with tick boxes, which surviving units to keep (up to 12 on the roster; Engineers aren't kept).
  - In later battles each veteran gets its own build card at the building that makes its unit, at its rank and with its name and portrait. Its gold chevrons show on the card.
  - A veteran costs 25% more per rank. It can be fielded once per battle.
  - A veteran killed is gone for good. Veterans who come through a lost battle keep their new kills.
- **Veterans** on the planet screen lists your roster with prices.
- Main Menu and Continue Game keep a campaign battle as it was. **Abandon Campaign** starts over.

## v126 The enemy sometimes breaches walls
- Most enemy attack groups still go round your walls, but about one in three will, if a wall is in its way, stop and shoot a hole in it wide enough for its biggest unit, then go through. If the wall holds out for 45 seconds they give up and go round.
- Insectoids break walls with their legs (leg strikes now damage buildings, including a building with a squad inside).
- You get a banner when the enemy breaks through one of your walls.

## v125 Unit cards: name before rank
- Each unit's card in the console now reads: unit type, then the soldier's name, then rank and kills.

## v124 Fighting Positions, placement ghosts, production bars, fresh dirt
- New dig job for every faction: the **Fighting Position** (⚡60, 16 s of work). A square dugout a little bigger than a Land Fortress, with a ramp at the back and an earth berm topped with two rows of sandbags along the front (the side facing the enemy). Anything inside gets the same cover as a trench. Tap to place it, or drag to aim its front. Engineers and Infantry with Entrenching Tools can dig it.
- Placing a building or turret now shows a see-through green copy of it where it will stand (red where it can't go), not a marked-out square.
- Your Mech Lab, Barracks, HQ or Research Lab shows a blue progress bar under its health bar while it is making something.
- Digging a trench, foxhole or fighting position lays freshly dug earth into the ground picture, over any craters or scorch marks already there. Later blasts crater over it.

## v123 Unit sizes and stats from David's spreadsheet
- The GalEx Mobile Mortar is drawn at 80% of its size, the Insectoid Bomber at 120% (shots, health bars and wheel / leg steps follow).
- Stats from the spreadsheet: Insectoid Drone strength 300 (was 150), detection 45 (100), leg strike 40 a hit (15); Insectoid Buller strength 600 (500), detection 70 (100), leg strike 80 a hit (30); Insectoid Bomber strength 700 (1200); Assault Rifle damage 1 a shot (2).

## v122 Walls right up against things, with end towers
- A wall line now runs right up to whatever is in its way and stops against it: a building (not through its empty inside either), a cliff face, water, a turret or HQ, another site, the edge of the map. It carries on past the obstacle on the other side, if your line does. Before, any 10-unit piece that touched something was refused whole, leaving big gaps.
- Each wall piece has a small round tower at each end (after David's sketch: tapering, with a band near the bottom). Pieces in one line share the tower where they meet.
- Start or end a new wall line within 3 of a wall's end (built or still a site) and it joins that end tower: no second tower, no gap.
- Pieces are about 10 long (between 2 and 12.5), priced and built by length: a 5-long piece costs 30 and takes half the time. Demolishing refunds by length too.
- The ground isn't levelled under the wall where it meets a cliff or a building.

## v121 GalEx Mobile Mortar; tank turrets turn all the way round
- The Battle Tank's turret (and the Land Fortress's) now turns all the way round, and a tank that has stopped keeps its hull still while the turret swings to aim. Before, the hull turned to face the target and the turret only turned part way, like a mech's torso.
- New GalEx unit, the **Mobile Mortar** (made at the Mech Lab): David's wheeled model, in military paint. The Medium Mech's stats except strength 350 and speed 6. Its one weapon, the infantry Mortar (arcing fire over cover, range 50, minimum 15), can't be changed: it isn't offered in the Lab designer. Its mortar mount turns to aim and its wheels roll as it drives.
- The Light Mech is gone from GalEx: a GalEx side starts with a Mobile Mortar, a Battle Tank, a Land Fortress and an Engineer, and the GalEx enemy AI sends Mobile Mortars to claim capture points.

## v120 GalEx Battle Tank and Land Fortress
- The Galactic Executive has its own heavy units, made at the Mech Lab: the **Battle Tank** replaces both the Medium Mech and the Heavy Mech, and the **Land Fortress** replaces the Assault Mech. David's models, in military paint with the side's marks.
- Battle Tank: exactly the Heavy Mech's stats (strength 450, sight 34, BV 4, cost 220, 75mm MLRS Rack), one attach point on the turret.
- Land Fortress: exactly the Assault Mech's stats (strength 950, sight 36, BV 6, cost 420, two 120mm Cannons in the turret), three attach points: two in the turret, one on the front of the hull (free for a Lab variant).
- Both turrets turn on their own, so they fire while driving; shots leave from the guns on the turret. Wrecks settle with the turret knocked askew.
- Research (Weapon / Engine Upgrade), the Lab designer and the enemy AI use them for GalEx; the GalEx starting force is a Light Mech, a Battle Tank, a Land Fortress and an Engineer.

## v119 Science Academy, Insectoid Bomber, Insect Assault 120mm
- Playing the Insectoids, your Engineers build the Science Academy instead of the Mech Lab: David's model, textured as living blue chitin with ribbed walls, two rows of glowing amber cells along its crown, glowing doorways and four pale egg pods lit from inside. All Insectoid combat units are made there. Destroyed, it turns charred and dark.
- New unit, the Insectoid Bomber (made at the Science Academy): the Artillery's rules (deploy to fire, can't move deployed, range 50, needs spotters) and the same damage and splash, but it throws an arcing stream of fire that sets the ground alight where it lands. Strength 1200 (as the Insect Assault). David's model, its four legs walking in Travel and splayed out when Deployed.
- The Insect Assault's main gun is now the 120mm Cannon instead of the Rail Gun.
- The enemy Insectoids' Bombardment strategy brings up to two Bombers along.

## v118 Insectoid HQ: the hive
- The Insectoids have their own HQ: David's hive model, textured as living chitin in the side's colour, with pulsing veins, glowing eggs in the pit at its core and a glowing membrane deep in the front tunnel. Their units come out of the tunnel, and the HQ's gun fires from the pit.
- Destroyed, the hive slumps, turns charred black and its stalk topples.
- Either side can have it: playing the Insectoids, your HQ is the hive. United Empire, GalEx and PFL keep the usual HQ.
- Fixed: a side's other buildings could set its HQ's look (standing or ruined) when it should only follow the HQ itself.

## v117 Fallen bridges, enemies cross them
- When a Bridging Tank with its bridge down is destroyed, the bridge collapses: the plates over the river or canyon fall into it (one may lean from the hull or the far bank), with spray or dust where they land. The plates over the hull stay on the wreck.
- A laid bridge is no longer a target: enemy units cross it instead of destroying it, and a blast aimed at something else nearby doesn't harm it. An order to attack it still destroys it (and a shot aimed at it hurts it), so you can still take down an enemy bridge on purpose.

## v116 Insectoid Mech Lab, stats spreadsheet
- Playing the Insectoids, the Mech Lab had no build buttons. It now shows the Drone, Buller and Insect Assault.
- Unit Stats has a **Download spreadsheet** button: the whole list as shown (units with DPS, weapons, loadouts, Engineer jobs, rank, economy), your changes included, as a .csv file that opens in Numbers or Excel.

## v115 Factions and a one-screen New Game
- **New Game is one screen**: your faction, the enemy's faction, the map (Random Map in Small / Medium / Large / Long, your saved maps, the built-in maps, or Load Map File), which HQ is yours, Enemy Difficulty and Enemy Tactics, then **Start**. Everything is remembered on the device. (Enemy Tactics is hidden for an Insectoid enemy: they have their own strategies.)
- **Play any faction**, either side. "Human" is now the **United Empire (UE)**.
- **Galactic Executive (GalEx)**: the UE's units and buildings for now; its own units come in later updates.
- **People's Freedom League (PFL)**: rebel guerrillas. Infantry only, in squads of 6 from the start; they begin with 4 squads. No Engineers, no buildings, no turrets. Their HQ is one of the map's ordinary buildings (the one nearest their HQ spot; if there is none, a house is put there). Only the PFL see the blue flag on it: the enemy has no sign which building it is. Tap it to make squads there; its **Lab** button designs squads (loadouts). Squads resupply at it, or inside it. **Transfer HQ**: put a squad in another building, select the squad and tap Transfer HQ. It takes 60 s with the squad staying inside (it is called off if they leave). If the HQ building is reduced to rubble, the PFL lose.
- The enemy AI against a PFL player hunts for the HQ where the PFL's forces are, and only learns which building it is once its units come close to it; then they shell it. The enemy AI can also play the PFL (Infantry only, ambushes) or GalEx.
- Each faction's Engineers can only build that faction's buildings (Insectoids: only a Mech Lab, no turrets). Saved games keep both factions and the PFL's HQ.

## v114 Units no longer stuck on a FOB
- Units standing where a FOB was built could be left trapped in the little gaps between its crates and its building, and then blocked the way out for others. Such walled-in gaps (of any structure) are now closed ground: units in one step out to open ground that joins the rest of the map, and no one is sent into one.

## v113 Mobile Infantry
- **Mobile Infantry** (Humans only; David's model with jump packs): research **Mobile Infantry** at a Research Lab first (⚡1500, 60 s). Until then its Barracks card shows a lock. Then the Barracks makes them for ⚡200, Battle Value 3. They have Infantry's other stats, come in squads of 5 (6 with the Squad Size research) and can have their own variants (loadouts) in the Barracks designer.
- **Jump**: select them, tap **Jump**, then where to land, at most 40 away (a tap further away takes them as far as they can go). Their jump packs fire and they fly there in an arc, over rivers, cliffs and walls. They can't shoot or take orders in the air. Afterwards the packs recharge for 10 s (the button counts down). Several squads land spread round the spot. Kept in saved games.

## v112 Insectoid Engineer
- The Insectoids' Engineers are drawn with David's new Insectoid Engineer model (a three-legged walker with a hump on its back, in the Insectoids' chitin shell) instead of the human Engineer. They work as before; your Engineers are unchanged.

## v111 Bridging Tank; FOB changes
- **Bridging Tank** (Humans only, built at the Mech Lab; David's model): the Artillery's chassis with the same strength, speed, cost, build time and sight, but Battle Value 2 and no gun. Select it, tap **Lay Bridge**, then a river or canyon (at most 13 across). It drives to the near bank, turns to face across and lays its six plates end to end as a bridge (animated, 3 s). Any unit, either side, can then cross both ways. Once laid it never moves again. If it is destroyed, its bridge goes with it. Kept in saved games.
- Bridges can no longer be repaired: the Engineers' Repair no longer takes a bridge, and the enemy AI no longer sends Engineers to rebuild bridges.
- **FOB**: costs no Battle Value now, and a side can have only one (standing or being built). An Engineer can Demolish your FOB (half its cost back); the turret on its pad goes with it. Then you can build it again elsewhere.

## v110 Insectoid strategies
- The Insectoids no longer use Enemy Tactics (it is hidden while they are the enemy). Every 5 to 10 minutes they change to another of their own three strategies:
  - **Rush**: packs of 10-15 Drones with a few Bullers. Each pack first gathers at a jump-off point near your forces, just out of range of every one of your weapons, then charges.
  - **Bombardment**: 4-5 Insectoid Assaults (fewer while their Battle Value is short) with Bullers. The Assaults stop at their Pulse Lasers' range and come no closer (the others flow round them rather than shoving them forward); the Bullers go right in.
  - **Divert**: every kind of unit. The slower units attack your front line (your capture point nearest them) from a jump-off point, while the faster ones sneak round by a waypoint off to one side, out of your units' sight where they can, and attack your base (your buildings round your HQ, or the HQ).
- Each strategy builds its own mix of units. An Insectoid fighting next to its target no longer walks back to its rally point when its wave is over.
- The faction note at New Game and the How combat works page describe the strategies.

## v109 The Insectoids
- A new enemy faction, the **Insectoids**. Choose the enemy's faction under "Choose your HQ" at New Game (Enemy Faction: Human or Insectoids). The old red team is "Human". The choice is remembered on the device and kept in saved games.
- Three Insectoid units (David's models), built at their Mech Lab:
  - **Insectoid Drone**: a small quad walker. BV 2, built in 4 s, speed 9, strength 150, sight 50, turn 10. No guns: it strikes with its legs (30 damage a second) when right next to its target.
  - **Insectoid Buller**: a tripod about the size of a Heavy Mech. BV 6, 12 s, speed 7.5, strength 500, sight 45, turn 4. Leg strikes, 60 damage a second.
  - **Insectoid Assault**: a big quadruped, taller than the Assault Mech. BV 8, 15 s, speed 4, strength 1200, sight 36, turn 2, weapon rating 12: a Rail Gun and two Pulse Lasers. The bulge under its body is its cockpit and faces forward, and all its weapons point that way.
  - All have detection 100% and accuracy 0.5. Power costs (not given) are 100, 260 and 520.
- How they fight: they never retreat, and they keep walking in on their target, firing as they come, until they are right next to it. A move order still moves them. Their whole body turns to face the target (no torso).
- The Insectoid enemy builds only its HQ and Mech Lab: no Barracks, Research Lab, turrets, trenches or Infantry, and no ambushes.
- Insect look: a dark, mottled chitin shell with growth bands, legs that step in turn, and a lunge with the front leg on each strike.
- **Enemy Difficulty**: on Advanced the enemy's units aim at accuracy 0.6, on Expert 0.7, each +0.1 a rank (at most 1). Normal is unchanged (0.5, +0.1 a rank). Your units and the enemy's turrets are unchanged.

## v108 Fewer triangles
- Terrain detail by distance: each piece of ground far from the camera is drawn with fewer triangles (every 2nd or 4th point inside, edges always full, so no cracks). Bumpy ground (craters, cliffs, hills) keeps its detail until it is far enough away that nothing visible is lost, and a fresh crater brings the detail back. Terrain on a Medium random map at the starting view: about 524,000 triangles down to 136,000.
- Tree stumps and charred trunks are only drawn once a tree is down (before, one of each was drawn, shrunk to nothing, under every standing tree), and gone trees are no longer drawn at all.
- Boulders: 29 triangles each instead of 80.
- Oaks, birches and bushes: simpler leaf clumps (oak 344 to 224 triangles, birch 234 to 174, bush 120 to 60).
- Whole scene on a Medium random map: about 870,000 triangles down to 310,000; per frame (with shadows) about 650,000 down to 255,000.

## v107 Fence billboards
- White picket fences removed from house yards (yards are now wooden rails, hedges or low stone walls).
- Crash barriers, wooden road fences, wire fences and yard rails are drawn as flat picture panels (two triangles per section) instead of posts and rails built from boxes: about 40,000 fewer triangles (49,000 down to 8,000) on a Medium random map.

## v106 — Building detail, quieter colours
- Buildings now carry structural detail painted onto every wall and roof, different on each panel:
  - Metal walls: rivets along the edges, plus ribbed cladding, hatches (hinges, handle, stencil band), pipe runs with flanges and brackets, louvred service boxes with conduits, rows of slit windows, or inset access panels.
  - Roofs: plates with seams, and vents, hatches or grilled units, sometimes a pipe.
  - Concrete (bunkers, walls): board marks, tie holes, expansion joints, gun slits, pipes and vents.
  - Glass: framed panes with a glint of sky, a few lit faintly from inside.
  - Tanks, silos and other round parts: hoops with rivets.
- The bright blue and orange panels are gone: accents are now muted ochre, olive and khaki, glass is dark smoked glass, and the spaceport's cyan glow is a dull grey-teal.
- The base colours sit much closer together (greys, grey-greens and stone, a trim only a little darker). Rust is softer.

## v105 — Worn buildings
- Every building, bridge and spaceport piece now has a well-worn but working look, like the mechs:
  - Painted metal: faded, mottled paint; grime and rust streaks running down from the tops; dirt on the roofs; mud splashed up near the ground; paint chipped off the edges down to bare steel; scratches.
  - Concrete and stone (bunkers, walls, floors, bridges, pads): grain, pits, water stains, damp patches, lighter chipped edges, oil stains on top.
  - Glass: darker and shiny, with dust.
  - Pad rings and stripes: faded and worn through. Lights stay bright. Crops, animals and bales stay plain.
- Each building's wear is different. Blast marks, holes and burning still show on top.
- Mech Lab, Barracks, HQ and FOB keep their own painted look.

## v104 — Weapon changes, Random Map, Long maps
- Weapon numbers changed to David's values:
  - 40mm Cannon: range 21 → 25.
  - 120mm Cannon: damage 17 → 20.
  - Rail Gun: fires every 2 s → 2.5 s.
  - Light Machine Gun: damage 2 → 3.
  - Heavy Machine Gun: damage 3 → 4, fires every 0.12 s → 0.1 s.
- **Random Map** at the top of New Game's map list:
  - You pick only its size: Small, Medium, Large or **Long**.
  - Everything else is random: the land, the tile set (Country Farmland, Moonscape or Desert) and the layout (rivers or canyons, roads, towns, farms, industry, spaceport).
  - Every Random Map is new. It isn't shown before the match, and the fog of war hides it until your units explore. A saved game keeps it.
- **Long** maps are as wide as a Medium map (256) and as long as a Large one (512). The HQs are at either end of the long side.
  - Beyond the sides is black, like the edge of any map. Units can't go there, and the camera stays over the map.
  - The minimap shows the strip down its middle.
## v103 — Main Menu at the end of a match; detailed random mountains
- When a match ends, the end screen has one button, **Main Menu**, which takes you back to the title screen. There is no Play Again button any more.
- Random maps (Random terrain and Random layout in the editor's New dialog) no longer make long, plain mountains:
  - A mountain is now a cluster of 3 to 7 peaks, each its own height, size and shape.
  - A ridge winds as it goes, rising to peaks and dipping to saddles along its length, with spurs branching off its sides.
  - Mesas have ragged outlines, cracked tops, and sometimes a second step on top.
  - Every slope gets crests and gullies running down it, so no two faces look alike.
  - Mountains keep further back from the HQs and capture points.
## v102 — Desert tile set
- A third tile set, **Desert**, beside Country Farmland and Moonscape: pick it under "Tile set" in the editor's New map dialog.
- Plain ground is drawn with David's ten desert tiles (sand and stones with the odd tuft), blended into each other.
- Like the Moonscape: no trees or forests, no farms, no hedges round houses, and rivers are dry canyons with cliff walls, bridged where roads cross. Random terrain and random layouts follow these rules.
- Unlike the Moonscape the ground keeps its own colours (not greyed), there is no snow on high ground, and the minimap shows sand.
## v101 — Enemy waves keep together
- Under **Aggressive** and **Cautious** tactics, an enemy wave now gathers first at the enemy's own capture point nearest the target. It waits there for its units (up to 90 seconds), then marches on as one group at the pace of its slowest unit, so they all reach the fight together.
- A unit that hasn't reached the gathering point when the wave sets off stays behind for the next wave, instead of trailing in alone.
- Waves are often all one type of unit (60% of the time, when 5 or more of one type are waiting); the rest wait for the next wave. Otherwise everyone waiting goes, together, at the slowest unit's pace.
- With no capture point of its own, a wave forms up short of the target as before.
- Fewer units stuck in one place, for both sides:
  - A unit sent somewhere it can't get to (a bridge down, a pass flooded) now stops as near as it can get and stays there. Before, it kept walking into the same dead end. It tries the route again every few seconds while the ground changes.
  - Units wedged against each other in a crowd no longer keep shoving each other back.
  - An Engineer that can't get round to what it was told to repair tries other sides, then gives up.
## v100 — Version number always showing
- The version number now sits in the bottom right corner on every screen. Before, menus, the Pause screen, the end screen, How combat works, the editor's dialogs and the console in a match all covered it.
- It has a faint dark backing so it reads over the map and the console. Taps go straight through it.
## v99 — Enemy Tactics
- A new setting, **Enemy Tactics**, under "Choose your HQ" at New Game and in the Pause menu. It can be changed at any time, the device remembers it, and saved games keep it.
- **Aggressive**: the enemy never retreats. It attacks in groups of at least 5. About one wave in three is a massive push of 10–14.
- **Cautious** (the default, closest to how the enemy fought before): waves as Aggressive. A unit pulls back once its health bar is red (below 30%), a ranked one below 50%. Engineers mend them, and the finishing blow on a nearly dead foe goes to the unit closest to its next rank.
- **Defensive**: sends two units to each free capture point. Each point it holds is fortified on the side facing you with a turret, a trench and two foxholes, with Infantry in the foxholes and Artillery deployed behind. Its waves (8 or more) go only for capture points.
- **Rush**: every unit goes for you as soon as it is free, in ones and twos: your capture points first, then your base. No retreat, and no defences beyond the HQ's two pad turrets. It builds more light, fast units.
- **Mixed**: a different one of the four every 10–15 minutes.
- How combat works describes each tactic.
## v98 — No false error at the start of a match
- Starting a game (seen on a Moonscape map) could bring up the error box "ResizeObserver loop completed with undelivered notifications". That is a harmless browser notice, not a crash: the game was fine underneath it.
- The error box now ignores that notice; real errors still show.
- The likely cause is also removed: the size watcher that re-places a panel when the HUD changes size now waits a frame before it does so.
## v97 — Weapon marks show how many
- A unit carrying two (or more) of the same weapon now shows it in its marks: by its health bar, on its unit panel, and in a design's name. Two Heavy Machine Guns show **HH**, three Light Machine Guns **LLL**.
- Marks longer than one letter get a count instead, so they stay readable: two AT Missiles show **2×AT**, two 20mm Autocannons **2×20**.
- Since the count now shows, two designs that differ only in how many of a weapon they carry (for example **H** and **HH**) can both be saved.
- How combat works explains the new marks.
## v96 — Tile sets: Moonscape
- The editor's opening list of maps now has a **New Map** button.
- **New map** asks for a **Tile set** first: **Country Farmland** (the usual) or **Moonscape**. The map keeps its tile set in its file, and saved games keep it too.
- **Moonscape** draws plain ground with David's ten moon ground tiles instead of the grass, and draws all the ground in greys: dirt, roads, craters and scorch marks. The minimap is grey too.
- There are no trees on the Moonscape. The Forest and Tree tools and the Farms menu are hidden, and random maps make no forests or farms.
- Houses get no hedges round their yards (picket, rails or stone instead).
- Rivers are **Canyons**: dry, deeper (6 instead of 3), and their walls can be cliffs. The tool is called Canyon. Random layouts make canyons and dry basins instead of rivers and lakes, and bridges span the canyons where roads cross them.
- Cliff walls and bridges work as before.

## v95 — Enemy Difficulty
- The Pause menu now has **Enemy Difficulty**: Normal, Advanced and Expert. You can change it at any time in a match and it takes effect straight away.
- **Normal** is the game exactly as it was.
- **Advanced**: the enemy gets +1 power a second and +1 Battle Value for its HQ, and the same again for each capture point it holds. So it gets 5/s and 31 BV with no points, then +3/s and +6 BV per point.
- **Expert**: the enemy gets +2 of each. So it gets 6/s and 32 BV with no points, then +4/s and +7 BV per point.
- Your own power and Battle Value never change.
- The setting is remembered on the device, so your next new game starts with it. It is also kept in saved games and comes back when you load them. Older saves load as Normal.

## v94 — Scorch marks without craters
- About half of all blasts now leave only a scorch mark (plain, or the forest one among trees), with no crater picture over it. This applies everywhere on the map.
- The ground is still dug the same as before, so movement and cover don't change. Only the picture differs.

## v93 — Forest scorch marks
- Explosions in or near woodland now leave David's forest scorch marks, with charred branches lying in the burn, instead of the plain ones. This counts trees that are still standing and trees already knocked down, burnt or left as stumps, so a wood keeps getting forest scorch marks as it is blasted away.
- Flamethrower hits in a wood leave them too.
- The Research Lab's Weapon Upgrade (+1 weapon rating) and Engine Upgrade (+1 speed) are confirmed as they are.

## v92 — Scorch marks
- David's ten scorch-mark pictures are now burned into the ground by explosions. Every crater gets a scorch mark under it, a little wider than the crater, picked at random and turned at random, so the burn spreads out round the hole.
- A Flamethrower hit leaves a scorch mark on its own (it digs no crater).
- Rifles and machine guns leave none.
- Scorch marks are kept in saved games, like the craters.

## v91 — Flamethrower stream and fires
- When a Flamethrower fires, a stream of fire now runs from the muzzle all the way out to its full range (past the target if it is closer), sinking to the ground at the far end, with black smoke curling off. It lasts until the fire reaches the target.
- Where it hits, a fire is left burning on the ground for 9 seconds (it used to flicker for 2.5 s).

## v90 — Infantry carry their own weapons
- Infantry use David's new soldier model, with each weapon a separate model fixed to the soldier's attach point (as on the mechs).
- Each soldier carries the weapon the squad's loadout gives them: Assault Rifle, Light or Heavy Machine Gun, AT Missile launcher (with its missile), or Mortar. The biggest weapons go out first. The crew members a bigger weapon needs, and soldiers with equipment, carry nothing.
- The Flamethrower uses the Light Machine Gun model with a small flame flickering at its muzzle.
- Shots come from the muzzle of the soldier carrying that weapon: AT missiles from the shoulder, mortar rounds from the top of the tube.
- Fallen soldiers lie without a weapon.

## v89 — Repair and Demolish first
- With Engineers selected, **Repair** and **Demolish** are now the first two items in the console's build list, ahead of the buildings.

## v88 — Weapon marks for your designs, a flat Testing Area, plan then Build
- Your own unit designs are no longer lettered A, B, C. Each is named and marked by its weapons, by its health bar, on its unit panel and on its build button.
  - A mech's guns show their calibre: 20, 40, 75 and 120. A Pulse Laser shows PL, a Rail Gun RG, and then any equipment (S, ECM). For example, "Light Mech 20 PL".
  - Infantry keep their letters: L, H, F, AT, M, E and S.
- Two designs of the same unit that would show the same marks are not allowed: the second one isn't saved. That holds even when only the number of weapons or the armour differs. A squad with no special weapons isn't saved either, as it would look like the stock squad.
- **Testing Area:** now a plain flat map with an HQ at each end and three capture points. The enemy AI and the fog of war start off.
  - A **Spawn** button (top left) opens a menu of every unit (and your variants) and every building, for your side or the enemy's.
  - Tap one, then tap the ground to put it down at once, finished. Keep tapping to put down more.
  - The menu also turns the enemy AI and the fog on and off, and fills your power.
- **Buildings and turrets are planned first.** Tap where one goes and it shows as a green (or red) outline. Tap somewhere else to move it, then tap **Build**, as with trenches and walls. If it can't go there, it stays planned so you can move it. Foxholes still go down with one tap.
- Fix: a unit coming out of a building whose exit is hemmed in (a Mech Lab right beside the HQ) now comes out where it has room to move. Before, it could get stuck on the spot and block an Engineer behind it.

## v87 — Status bar on each unit panel
- Each unit's panel in the console now has the same status bar that floats over the unit on screen. Health shows green above 60%, yellow above 30% and red below.
- Gold rank chevrons sit left of the bar. Right of it are the D / C / H icons (Defend, cover, high ground; green good, yellow moderate), then a squad's special weapons or a mech's variant letter and equipment, and a green boxed A in Ambush.
- The bar updates as the unit fights (four times a second).

## v86 — New Engineer model and the Research Lab
- The Engineer is drawn with David's new model: a squat walker with a crane arm and claw in front. Its legs walk, and it wears the military paint.
- New building: the **Research Lab** (David's model, painted like the other buildings, "R&D" on the roof). An Engineer builds it near the HQ for ⚡1200 in 50 s. It is locked (🔒) until a Mech Lab and Barracks are finished.
- Tap your Research Lab and its upgrades appear in the console. Tap one to research it, or press and hold to cancel it and get the power back. One is researched at a time, and the card shows its progress and then a tick.
  - **Infantry Squad Size** (⚡750, 40 s): squads of 6 soldiers with strength 600, and a rifle for the sixth soldier. New squads get it; squads already in the field get it when they next resupply.
  - **Weapon Upgrade** for each mech (⚡1200, 60 s): weapon rating +1 for that mech, for designing its variants in the Mech Lab.
  - **Engine Upgrade** for each mech (⚡1000, 60 s): speed +1 for that mech, at once.
- Losing the Research Lab keeps everything already researched, and refunds anything waiting in its queue. Nothing more can be researched until another one is built.
- The enemy AI builds a Research Lab once its army is going, and researches when it has power to spare.
- Research is kept in saved games.

## v85 — Units snap into foxholes and trenches
- Order units to move onto or next to a foxhole or trench and they take places in it instead of standing in a ring round the spot. Infantry squads take the foxholes first (one squad each); everyone else (and Infantry left over) spreads out along the trench, nearest first. Places already held by your other units are skipped; units with no place left move as usual.

## v84 — Build items in the console
- Select an Engineer and its build items now appear in the console's context area, after its panel, instead of the box in the top-right corner: Mech Lab, Barracks, Turret, Trench, Wall, Foxhole, FOB, then Repair and Demolish. Infantry with Entrenching Tools get Trench and Foxhole.
- Every build item (these, and the unit buttons of the Mech Lab, Barracks and HQ) sits on a grey metal plate with a picture of what it builds, its cost and its build time (⏱; for Engineers, the time one Engineer takes).
- The pictures come from the real models (Turret, Mech Lab, Barracks, FOB, the wall segments, sandbags). Repair has a wrench, Demolish a blast.

## v83 — Names and portraits
- Every unit gets one of David's 100 portraits and a random first name and surname from his list (an Infantry squad's are its commander's). Women's portraits get women's first names, men's men's. No portrait is used twice on a side until all 100 are in use.
- The unit panels in the console show the portrait and the name. Both are kept in saved games.
- Fixed old test checks: the title menu (Testing Area), the editor's Farms menu, the HQ choice before a match, a phone scrolling check.

## v82 — The new console in every game
- The military-metal console along the bottom is now the game's controls, not just the Testing Area's: minimap with Pause / Ranges / Nav / FPS tabs, the command grid, and the context area (unit panels; tap your Mech Lab, Barracks or HQ for its build buttons and the Lab).
- The old bottom order bar, the build buttons down the left, the Pause / Ranges / Nav / FPS buttons top right and the floating minimap are gone from the game.

## v81 — Context area: unit panels and build buttons (Testing Area)
- Select units and the context area shows a panel for each one, two high, running on to the right (swipe sideways when there are more than fit). Each panel has a portrait box (blank for now), a picture of the unit drawn from its real model, its type, its rank with kills in brackets, and a line for its name (blank for now). Tap a panel to select just that unit.
- Tap your Mech Lab, Barracks or HQ to see its build buttons in the context area, each with a picture of the unit. The Mech Lab and Barracks also get a **Lab** button for designing variants (tapping the building no longer opens the designer straight away). The HQ builds Engineers.
- The build buttons have gone from the left side of the screen, and the old floating "selected units" text is gone (the panels show it).
- Tap empty ground with nothing selected to clear the context area.

## v80 — New command console (Testing Area)
- In the Testing Area the controls now sit in one long panel along the bottom of the screen, in worn olive metal with rivets, like a classic RTS:
  - the minimap on the left, with Pause, Ranges, Nav and FPS on tabs above it;
  - a grid of command buttons beside it (3 across, 4 down). It shows only the commands the selected units can use: Move, Stop, All, Defend, Hold Fire, Target Ground, plus Deploy and Smoke for Artillery, Ambush and Resupply for Infantry, Up and Down in tall houses. A small lamp lights on a button that is switched on;
  - a big context area, empty for now.
- Dev and its test tools sit just above the console, beside the tabs.
- The normal game keeps its old controls until the console is finished.

## v79 — Military paint in every game
- The new military paint is now the game's look, not just the Testing Area's: camo, worn edges and grime on every vehicle (Light, Medium, Heavy and Assault Mechs, Artillery, auto turrets, Engineers), with bright blue or red team markings you can see from above.
- The Testing Area stays on the title screen, ready for the next thing to try out.

## v78 — Military paint on every vehicle (Testing Area)
- Team colours are brighter and bolder: bright blue or red, wider stripes, bigger roundels, much less chipped.
- In the Testing Area every vehicle now has the military paint (camo, worn edges, grime), each with team markings you can see from above:
  - Light Mech: the tops of its hip pods in the team colour, stripes round the body and shins.
  - Medium Mech: a roundel with a star on top of the body, team-coloured hip-pod tops, stripes round the body and shins.
  - Heavy Mech: stripes down the top of the body and both arms, rings round the body, arms and thighs.
  - Assault Mech: as before, brighter, plus a ring round the body.
  - Artillery: two stripes along the turret top either side of the barrel, a ring round the hull.
  - Auto turret: a roundel on top of the gun head, a ring round the tower.
  - Engineer: khaki, with its top and work arm in the team colour.
- The real game keeps the old look for now.

## v77 — Testing Area, military Assault Mech
- **Testing Area** on the title screen: the same game on a generic map, the same every time, for trying new things before they go into the real game. The version label says "Testing Area" while you're in it. Save, Continue Game and Main Menu work as normal.
- In the Testing Area the **Assault Mech** has a military paint job:
  - camouflage (khaki, olive, grey and brown) on its armour, a gunmetal frame and dark joints;
  - panel lines, paint chipped off the edges down to bare steel, scratches, dirt streaks, and mud toward the feet;
  - team markings in blue or red: chipped stripes round the shoulder pads and shins, a roundel with a star on top of each shoulder pad, and a stripe down the top of the head, so you can tell the side from above.
- The real game keeps the old look for now.

## v76 — No more units stuck on a FOB, farms
- Fixed units getting stuck next to a FOB (and, more rarely, against other small obstacles). A unit that reached a corner of its path used to cut it short and head straight for the next point, even when that line ran into a FOB's crates, tanks or dish. It would then slide against them and give up. Now it cuts a corner only when the way on is clear, and otherwise walks right up to the corner first.
- **Farms** have their own menu in the editor, with a **Random** button (a different farm each tap) and eleven kinds:
  - Fields: Wheat field (two blocks, a cart track, round bales, a grain bin), Corn field (tall stalks, tassels, a scarecrow), Vegetable plots (six beds: cabbages, pumpkins, carrots, lettuce, red cabbage, beans on poles; tool shed, water tank), Orchard (rows of fruit trees: apples, oranges or pears; fruit crates), Vineyard (trellis rows, leafy vines, grapes, a press house and barrels), Greenhouses (three glass tunnels), Hydroponic farm (growing houses with glowing racks, nutrient tanks, solar panels), and the old Farmland.
  - Farmyards: Barn and yard (barn with a lean-to, stacked and round bales, a tractor, a trough), Grain silos (three silos, a conveyor, a hopper house), Paddock (fenced field, open shelter, trough, windpump, a few cows).
  - Crop colours, bales, cows and the like differ from farm to farm.
  - Crops, trees, fences and animals don't block movement or sight (blasts flatten them). Barns, sheds, silos, tanks and greenhouses are obstacles and cover.
- Random layout farms are now a field with a farmyard and a farmhouse beside it, often with a second, different field.

## v75 — Forward Operating Base, choose your HQ, Random layout
- New Engineer building: the **Forward Operating Base (FOB)**, from David's model. ⚡1000, Battle Value 6, and it can go **anywhere** on the map (not only near the HQ). Refused, with nothing paid, if it would take you over your Battle Value limit.
- Once a FOB is finished it is a **resupply point**: Infantry get lost soldiers back next to it, and the Resupply button sends each squad to whichever is nearer, the HQ or a FOB.
- A turret built on the FOB's octagon pad costs no Battle Value, like the HQ's two pads. The pad only takes a turret once the FOB is finished.
- **Choose your HQ**: after picking a map, New Game asks which of its two HQs is yours (named by where they are: North HQ, South HQ...). The camera starts behind your HQ looking toward the enemy. Saved games keep the choice.
- **Random layout** in the editor's New dialog (all three sizes): random terrain plus everything on it. Rivers and lakes, a main road from HQ to HQ, country roads to the capture points and towns, dirt tracks to farms, bridges where roads cross water, ditches and fences. Towns of houses along the roads, each with a factory and sometimes a bunker. Farms, industrial yards, and a spaceport with a ship on its pad (always on Large maps, often on Medium). Bio-domes, desert and rocky patches, forests. Every map is checked so every unit can reach the enemy HQ and every capture point. Tap again for a different one; undo works as before.
- In the editor, replacing the whole map (New, Open, undo) now redraws the road markings and roadside fences too.

## v74 — Equipment: Entrenching Tools, Sensors, ECM
- New equipment goes in a loadout in the Mech Lab or Barracks, like a weapon. It uses weapon rating but never fires and needs no weapon mount. Infantry need as many soldiers standing as its size to carry it.
- **Entrenching Tools** (Infantry, rating 1, "E"): the squad can dig Trenches and Foxholes. With only such squads selected, the build panel says "Dig" and shows just those two. The squad stops digging if it loses the soldier carrying the tools.
- **Sensor Unit** (Infantry rating 4, vehicles rating 3, "S"): sight × 1.5, on top of every other bonus. It also finds every enemy unit within the unit's normal sight, even out of line of sight. These show as pulsing red rings on the ground and hollow red circles on the minimap. They can't be targeted.
- **ECM** (vehicles, rating 3, "ECM"): enemy Sensor Units don't work against this unit (no bonus, no blip), and every enemy sees it only at 60% of their sight range.
- Vehicles now show their equipment letters next to the health bar, as Infantry do.
- How combat works has a new Equipment section.

## v73 — Foxholes, sandbags, black map edge
- Beyond the edge of the map is now black, in the game and in the editor.
- Trenches get a row of small sandbags, two high, along their front edge (the side facing the enemy), laid as the Engineer digs.
- New Engineer job: **Foxhole** (⚡20), placed with a tap. A small round hole ringed with two layers of sandbags. Infantry inside get heavy cover (hit chance down 70%, less splash, harder to spot), and see 8% further for each rank they have. Mechs get no cover from a foxhole.
- Shells knock sandbags down. The trench or hole still gives its cover. Sandbags are kept in saved games.

## v72 — Map sizes, random buildings, flat water
- New map in the editor now asks for a size: Small (128 across, half of Medium), Medium (256, the size maps have always been) or Large (512, double). Flat map and Random terrain both use it. Random maps scale with the size: more hills and capture points on a Large map, fewer on a Small one.
- Buildings and Infrastructure each have a Random button at the top: every tap places a different building (or piece of infrastructure) at a random angle.
- Water always lies flat. Each river or lake has one level along its whole length (set by its lowest banks), so the surface never slopes or steps. Separate rivers and lakes can still sit at different heights.
- Large maps are four times the ground of Medium: they take longer to load and are heavier on the iPad.

## v71 — Houses with yards
- Every house now stands in its own fenced yard: a white picket fence, wooden rails, a hedge or a low stone wall, different from house to house.
- Each yard has a gate on the side facing the nearest road, and most have a garden shed in a back corner (wooden, painted or metal).
- Neighbours share a fence. Fences stop at roads, rivers, cliffs and other buildings. Factories get a wire fence round their works.
- Like the roadside fences, yards are scenery: they don't block movement or give cover, and shells knock fences and sheds down.
- Map files are unchanged. In the editor, yards follow houses as you place, move or delete them.

## v70 — Roads
- Roads now look like roads, and their width decides what kind they are. Narrow ones are dirt tracks: bare earth with two wheel ruts and grass up the middle. Middling ones are country roads: asphalt with a dashed white centre line. Wide ones are main roads: dashed centre line plus solid white lines along both edges. The centre lines stop short of junctions.
- Asphalt is mottled, with darker repair patches and cracks, and a gravel shoulder. Road edges are smoother and rounder. Blasts and fire wear all of it away.
- Shallow ditches run beside country and main roads.
- Fences and barriers line the roads: steel crash barriers on main roads (where the ground drops away, near rivers and on bends), wooden fences along country roads, wire fences along dirt tracks, and concrete barriers through industrial ground. Shells knock them down. They are scenery and don't block anything.
- In the editor the road tool's brush size sets the kind: 2 to 4 makes a dirt track, 5 to 9 a country road, 10 and up a main road (10 is the default). Ditches are dug when you lift your finger, and Undo removes them.
- Sample map: the east-west highway is now a wide main road with a wider bridge to match, the roads to the HQs are country roads, and dirt tracks lead to the farm and out to three capture points.

## v69 — More natural ground and mountains
- Hillsides turn rocky as they steepen: warm brown rock shows through the grass on steep slopes, so a hill blends gradually into its cliff face instead of jumping from grass to grey. You can still walk on the brown rock; grey is still cliff.
- Rocky outcrops break through the grass here and there, with boulders lying on them.
- Bare patches of earth and mud in the grass, so open fields are no longer one even green.
- Scree: piles of small stones at the foot of cliffs. Now and then a lone boulder sits in a field.
- Snow patches on the highest peaks.
- Boulders are scenery: they don't block movement or give cover. Map files are unchanged; in the editor the rocks follow your edits.

## v68 — Realistic trees
- Six kinds of tree instead of two plain shapes: tall pines with bare trunks, dense spruces, small young firs, wide oaks with boughs, slim white birches, and low bushes. Forests mix them.
- Leaves, needles and bark are now textured (leafy clumps, drooping needles, furrowed bark, birch bark with black marks), and the crowns are ragged instead of smooth.
- Every tree is a little different: bigger or smaller, taller or wider, leaning a little, lighter or darker. The same tree always looks the same.
- Nothing changes in play: trees give the same cover and burn, fall and splinter as before. Map files are unchanged.

## v67 — Enemy attacks in formations
- The enemy no longer sends its units out in ones and twos. New units gather at a rally point beside its HQ, and a wave goes out only when enough have gathered: 5 at first, growing by one each wave up to 16. On the 45-second timer it still needs most of a full wave.
- A big wave splits up to attack from several directions: 7 or more units in two groups, 12 or more in three, one head-on and the others round the flanks. Each group forms up at its own staging point near the target, the groups wait for each other, then all attack at the same moment.
- A group marches together at its slowest unit's pace, and the units in front slow down until the rest catch up, so Light Mechs no longer run ahead of the Assault Mechs.
- The enemy sends single units only to capture points nobody holds. Your capture points are left to its waves.
- Fewer units stay behind: one trench guard per 4 units in its army (3 at most), and no mech ambushers until its army is bigger.
- Fixed: a trench guard that was pushed just short of its trench could stand there forever without crouching.

## v66 — An enemy that pushes
- Income is now 4 power per second, plus 2 per capture point held (was 6 and 3).
- The enemy no longer sits at home. It used to wait for a wave bigger than its Battle Value allowed, so its army never left. Now it attacks every 40 seconds with whatever it has (3 units or more), and at once when it can't build any more. Every third wave goes for your base: your Mech Lab, Barracks and turrets first, your HQ with a big wave.
- It expands fast. Straight after its Mech Lab it makes two Light Mechs that run for the capture points, and while any point is unclaimed most of its new mechs are Light Mechs. Each point it doesn't hold gets a unit or two sent to take it.
- It rebuilds bridges. When a bridge on its way to the capture points or your HQ is down and none of your units are near it, a spare Engineer (it makes a third) goes to rebuild it, and pulls out if you come close.
- It ranks its units up. When one of your units is badly hurt, the enemy unit nearest its next promotion is sent to finish it off. Its ranked units pull back to be repaired early.
- It repairs. Its Engineers mend any damaged unit, turret or building near its base, not only the ones that came back badly hurt.
- Fixed: the enemy could spend all its power on cheap mechs and never build its Barracks, and while saving for one its Engineers repaired nothing.

## v65 — Veterans share the kills; selection panel back
- A unit at rank 3 (Sergeant) no longer takes kills. Its damage still hurts the enemy, but it's left out when working out who gets the kill, so the unit that did most of the rest of the damage gets it (still more than half of that rest). Your other units can rank up even with a veteran Artillery gun in the battle. How combat works says so.
- The selection panel is back: how many of each unit are selected, and their kills (one unit: its rank too). It now sits in the middle at the bottom, just above the order buttons, not in the left column, and moves up out of the way of anything it would cover (the Engineer's Build / Cancel bar, the build hint, and so on).

## v64 — Rock cliffs with sharp edges
- Cliff faces now show David's four rock photos, a random one per patch, blended into each other.
- In the editor, when you lift your finger after raising (or lowering) ground into a cliff, it gets sharp edges: a level top, a sheer rock face and a level foot, instead of a rounded hill. Existing maps aren't reshaped when they load; a Raise or Lower stroke over an old cliff sharpens that cliff. Undo puts the ground back exactly.
- Faces are about 0.75 units wide (the terrain grid is 0.5 units), so very steep but not perfectly vertical.
- In a match cliffs aren't reshaped: shells only dig their craters. River banks and roads are never sharpened.
- The rock photos are on every cliff, old maps included.

## v63 — Weapon models on every mech
- David's new Light, Medium and Heavy Mech models (v02) are in: the mechs without their built-in guns. Their weapons are now separate models from the weapon master file, like the Assault Mech's.
- Attach points: Light Mech 2 (top of the body, right hip), Medium Mech 2 (top of the body, the sloped top right edge), Heavy Mech 3 (top of each arm, top of the body). That's how many weapons each can carry; the Mech Lab and Stats show the mounts.
- A weapon now sits against the face its attach point is on: hanging outward on a side, upright on top, tilted on a sloped face. On the Assault Mech the shoulder weapons now sit on top of the shoulders instead of half inside them.
- Weapons are the same size on every mech (a 120mm Cannon is as long on a Light Mech as on an Assault Mech).
- The Heavy Mech's stock MLRS rack sits on attach point 1 (its right arm), and all its missiles come from it.
- The Light and Heavy Mechs' bodies are the same size as before. The Heavy Mech's two back vents are dark grey.
- (Correction to v62: attach point 1 on the Assault Mech is its right arm and point 2 its left; in the model files +x is the mech's left.)

## v62 — Weapon models
- David's weapon master file is in the game. The Assault Mech now carries real weapon models: weapon 1 of its loadout on attach point 1 (left arm), weapon 2 on point 2 (right arm), 3 on the right shoulder, 4 on the left shoulder. Weapons on the right side are mirrored so they hang outward.
- Any loadout shows: change it in the Mech Lab (a variant) or Dev -> Stats and the mech carries those guns. Wrecks keep their weapons.
- Shots leave from the end of each weapon's own barrel.
- The Assault Mech can carry at most 4 weapons (one per attach point). The Mech Lab and Stats show "n of 4 weapon mounts used".
- The 155mm Howitzer is for the Artillery only, and the 30mm Autocannon for turrets only.
- The other mechs keep their built-in guns until their base models arrive.

## v61 — New Assault Mech model
- The Assault Mech uses David's new model (v03): the mech without its weapons, which will become separate models.
- Coloured: team-coloured chest, shoulders and shins, dark vents in the shoulders, grey arms, thighs and head, dark hips and feet.
- The model has four weapon attach points: the ends of both arms and the tops of both shoulders. They aren't drawn. The game reads their positions, ready for weapon models to be mounted on them.
- Until the weapon models arrive, the Assault Mech's cannon shots come from the ends of its arms (attach points 1 and 2).

## v60 — Engineers repair bridges
- Select Engineers, tap **Repair**, then tap a bridge (on it, or the gap where its deck fell). They mend its damaged parts and rebuild the parts that were destroyed, so a cut bridge can be crossed again.
- They rebuild from the banks outward, using whatever deck still stands: pillars first, then the deck sections on them, then the side rails. A section being rebuilt grows into place as they work.
- Each Engineer mends 25 strength a second, and several add up (two Engineers rebuild a badly shelled bridge in about a minute). It's free, like other repairs. Either side's Engineers can repair any bridge.

## v59 — Spaceport buildings and spacecraft
- New infrastructure (editor: Infrastructure): Large landing pad, Cargo gantry, Refuelling depot, Cargo terminal, Servicing mast, Radar station and Power generator.
- New Spacecraft category in the editor: Shuttle, Lander, Freighter and Rocket. Pick one and tap a landing pad (small or large): the ship is set down in the middle of the pad, on its deck. Dragging a ship onto an empty pad snaps it there. Tapping a pad that already has a ship selects the ship.
- All of them are built from many small parts and break up piece by piece, like the other buildings, ending as rubble. Fuel tanks, the generator's reactor core and each ship's fuel section explode when destroyed.
- Fixed: a Mech Lab or Barracks that was hit stayed plain white. The hit flash now fades as on everything else.

## v58 — Variants per game, squad weapon labels
- A new game (and Play Again) starts with only the stock units on the build menu. Variants you design belong to that game; a saved or continued game brings its own back. (Variants are no longer kept on the device.)
- Infantry variants' build buttons show the squad's special weapons instead of a letter, as by its health bar: "Infantry M" for a Mortar squad, "Infantry AT" for AT Missiles, "Infantry F AT" for both, and so on.

## v57 — Multi-storey houses, editor menus
- New buildings: the House, 2, 3, 4 and 5 storeys high ("2 Storeys" ... "5 Storeys" in the editor). The walls lean in as on the House, so each one is widest at the base. Damage breaks wall panels one by one, as on other buildings.
- If every wall of one storey is destroyed, that storey and all the storeys above it collapse. Infantry on those storeys are killed.
- Infantry in a tall house: **▲ Up** / **▼ Down** buttons move the squad between storeys. They see 7% further for each storey up. Tall houses hold 3 to 6 squads.
- Infantry inside any building now look out of the windows, so their own building no longer blocks their sight. Other buildings still do.
- Editor: the tool list is now one button per category (Terrain; Water, Roads, Trees; Biomes; Buildings; Infrastructure; Gameplay). Tapping a category opens its tools beside the menu. Picking a tool, or touching the map, closes it.

## v56 — Range circles
- A **Ranges** button (top right, or the R key) draws a circle on the ground for each weapon range round your units: the selected ones, or all of them when none is selected.
- A unit with weapons of different ranges gets a circle for each, in its own colour (white, blue, green, orange). A minimum range is a red circle.
- Ranks are included, and a squad only shows the weapons it still has soldiers for.

## v55 — No selection panel
- Removed the panel on the left that listed the selected units (with a single unit's rank and kills). Rank still shows as chevrons by the health bar, and promotions still get a banner.
- Fix: holding a group slot during a slow frame could count as a tap instead of a hold.

## v54 — Infantry weapon icons, arcing Mortar
- **Mortar:** now arcing fire over cover. It fires at anything your side has spotted, like the Heavy Mech's rockets and the Artillery.
- **Infantry icons:** a squad no longer shows a variant letter by its health bar. It shows an orange icon for each special weapon it carries instead:
  - **F** Flamethrower, **M** Mortar, **L** Light Machine Gun, **H** Heavy Machine Gun, **AT** AT Missile.
  - A squad with more than one kind shows more than one icon.
  - The green Ambush "A" comes after them.

## v53 — Infantry Ambush, enemy defences
- **Ambush** (Infantry, new button):
  - The squad can't be spotted further away than 15, even when it fires.
  - It holds fire until it comes under fire itself, or you order an attack.
  - A green boxed "A" shows by its health bar, next to the variant letter if it has one. Tap Ambush again to end it.
- **The enemy now always builds its defences.**
  - Before, it spent every credit on units, so no turrets or trenches ever went up.
  - Now it builds a turret on both HQ pads as soon as its Mech Lab and Barracks are started, holding back the power for them.
  - Once it has an army of 5, it also builds 2–3 turrets in front and two trench sections, holding back power for those too.
  - It keeps two Engineers once its Mech Lab stands, so one can repair retreating mechs while the other builds.
  - Its Infantry ambushers use Ambush.
- Checked in AI-vs-AI matches:
  - Retreating enemy mechs walk home and are repaired by its Engineers.
  - Enemy units gain rank from their kills, like yours.

## v52 — Variants, new weapons, squads carry weapons
- **Weapon changes:**
  - 20mm Autocannon damage 4.
  - 120mm Cannon damage 17.
  - Assault Rifle range 15.
  - The 30mm Autocannon is for turrets only, and the turret's loadout can no longer be edited.
- **New vehicle weapons:**
  - **Pulse Laser:** size 3, 12 / 1 s, range 30, min 3. Hits instantly; a flickering green beam shows for 0.5 s.
  - **Rail Gun:** size 6, 50 / 2 s, range 45, min 5. A blue streak, with a shockwave where it hits.
- **New infantry weapons:**
  - **Light Machine Gun:** size 2, 2 / 0.1 s, range 22.
  - **Heavy Machine Gun:** size 3, 3 / 0.12 s, range 25.
  - **Flamethrower:** size 3, 150 / 3 s, range 10, splash 2. A stream of fire.
  - **AT Missile:** size 3, 100 / 6 s, range 35, splash 3. A missile with a smoke trail.
  - **Mortar:** size 4, 75 / 5 s, range 50, min 15, splash 4. A small bomb arcing up at 60° with a smoke trail.
- **Infantry squads carry the weapons:** a weapon's size is how many soldiers it takes, and the rest go unarmed.
  - Soldiers fall smallest weapons first, the unarmed before them.
  - A weapon with fewer soldiers left than its size can't fire.
  - Stock: 5 Assault Rifles.
- **Variants:** tap your finished **Mech Lab** (the four mechs) or **Barracks** (the squad) to design one.
  - Choose its weapons; a mech can also trade one unit of armour (75 strength) for 1 weapon rating, or the other way.
  - **Add Variant** makes "Light Mech A", "B" and so on, each with its own build button. Its letter shows next to the unit's health bar.
  - Your variants are remembered on the device and kept in saved games.
- **The enemy designs and builds its own variants.**

## v51 — New Artillery model
- The Artillery uses David's new model (`assets/artillery.gltf`, v02).
  - **Travel:** four track pads under the chassis, barrel level.
  - **Deployed:** the pads swing out 45° as outriggers and the barrel rises.
  - Deploying and packing up animate between the two.
- Shells now leave from the new barrel's tip.

## v50 — Weapons and loadouts
- **Units and weapons are now separate.** Each unit has a **weapon rating**, and carries weapons whose sizes add up to no more than it.
  - Each weapon fires on its own, with its own cooldown, range and minimum range. A unit fires only the weapons that can reach its target.
  - Weapons are vehicle weapons or infantry weapons, and the two don't mix.
- **Stock loadouts:**
  - Light Mech 4: 2× 20mm Autocannon.
  - Medium Mech 6: 2× 40mm Cannon.
  - Heavy Mech 8: 75mm MLRS Rack.
  - Assault Mech 10: 2× 120mm Cannon.
  - Artillery 12: 155mm Howitzer.
  - Turret 6: 2× 30mm Autocannon.
  - Infantry 1 per soldier: Assault Rifle.
- **Weapons:**
  - 20mm Autocannon: size 2, 5 dmg / 0.22 s, range 18.
  - 40mm Cannon: size 3, 8 / 0.45 s, range 21, splash 0.6.
  - 75mm MLRS Rack: size 8, 75 a salvo of 6 rockets / 2.6 s, range 32, min 10, splash 4, arcing at 30°.
  - 120mm Cannon: size 5, 14 / 0.9 s, range 23, splash 2.
  - 155mm Howitzer: size 12, 200 / 3 s, range 50, min 15, splash 5, arcing.
  - 30mm Autocannon: size 3, 5 / 0.16 s, range 35.
  - Assault Rifle: size 1, 2 / 0.1 s, range 22.
- Armour, sight, accuracy, turn, deploy, detection and movement are unchanged. The HQ keeps its own gun.
- **Dev → Stats (Unit Stats):**
  - The unit table shows weapon rating, DPS and range from the loadout.
  - A new **Weapons** table holds every weapon's numbers.
  - A new **Loadouts** editor: take weapons off, add any that fit, or go back to Stock. Units on the map are re-armed, and the change is remembered on the device.
- Rank now improves each weapon (damage, range, minimum range).
- How combat works lists the weapons and loadouts.

## v49 — Heavy Mech missiles, Assault Mech cannon
- **Heavy Mech:** now fires a barrage of 6 missiles from its forearm guns on an arcing path, launched at 30° up.
  - It fires over cover at anything another of your units can see, and at what it sees itself.
  - The missiles land where the target was, so fast units can dodge them. Each missile has the splash (4) the Assault Mech's missiles had.
- **Assault Mech:** now fires single cannon rounds on a flat path (direct fire, splash 1.5), so it needs its own line of sight.
- Damage, fire rate, range, minimum range and sight stay as in v48.
- Enemy trench guards are never units with arcing fire (Heavy Mechs, Artillery).

## v48 — DPS, Unit Stats on the title screen, Heavy and Assault weapons swapped
- **Stats list:** a **DPS** row (damage per second: damage / fire every; Infantry counts all 5 soldiers). It updates as you change the numbers.
- **Unit Stats** on the title screen opens the same stats list.
- **Heavy and Assault Mechs swap weapon numbers:**
  - Heavy Mech: damage 75 every 2.6 s, range 32, minimum range 10, sight 34, and strength 450 (was 360). It backs off from anything closer than 10.
  - Assault Mech: damage 28 every 0.9 s, range 23, no minimum range, sight 36.
  - Everything else stays the same: the Heavy still fires its cannons and the Assault Mech its missile salvos.
- **Fix:** an Engineer sent to repair a mech on the other side of a wall stood still. It now walks round to it. Repairing the HQ or a building, it goes to the nearest side of it.

## v47 — Engineers, groups and rank
- **The Builder is now the Engineer.**
- **Groups:** five slots down the right side of the screen.
  - Select units, then tap an empty slot to make a group.
  - Tap a group to select it; tap it again to move the camera to it.
  - Hold a slot to put the selected units in it instead (or, with nothing selected, to empty it).
  - The slots show how many units are left, move clear of the Engineer's panel and the minimap, and are kept in saved games.
- **Rank:** a unit that does more than half the damage to an enemy unit that dies gets the kill.
  - At 5 kills it gains one gold chevron (Private First Class), at 12 two (Corporal), at 20 three (Sergeant). The chevrons show left of the health bar, with a "promoted" banner.
  - Each rank adds +10% damage and +5% range (both rounded up), 1 less minimum range, +3 sight, +10 strength, +0.1 accuracy, and 0.5 s faster deploy.
  - Select a single unit to see its rank and kills.
  - All these numbers are in Dev -> Stats -> Rank. Kills and ranks are kept in saved games.
- Instructions and How combat works describe groups and rank.

## v46 — Menus
- **Title screen** (black, for now): New Game, Continue Game, Load Game, Map Editor, Instructions.
  - **New Game** always shows the map list: maps saved in this browser, then the built-in ones, plus **Load Map** for a downloaded map file.
  - **Continue Game** carries on with the game you left with Main Menu (greyed out when there is none).
  - **Load Game** opens a saved game file.
  - **Map Editor** first asks which map to open: one saved in the browser, a built-in one, or a map file (or keep editing the last one).
- **Pause menu:** Resume, Save (downloads the game), Main Menu.
  - Main Menu keeps the game in the browser for Continue Game, then goes to the title screen.
  - Load Game and How combat works moved to the title screen (How combat works is under Instructions).
- **Editor:** a **Main Menu** button saves the map to the game, then goes to the title screen. Open now lists maps saved in the browser too.
- The in-match **Editor** button only shows when testing a map from the editor (and in the sandbox). **Test** in the editor now goes straight into the match.
- **FPS overlay:** now sits at the top in the middle, just below the top bars, drawn over the rest of the UI, so nothing covers it. Taps go through it.

## v45 — Enemy defences, retreats and ambushes
- **Base defences:** once its Mech Lab is up, the enemy puts a turret on each yellow pad of its HQ, then 2–3 turrets in front of the HQ, then digs two trench sections across the approach.
- **Trench guards:** up to three units (Infantry first) man the trenches, crouched in Defend stance.
- **Defend stance:** enemy units resting on a capture point it holds crouch in Defend.
- **Retreat and repair:** a badly hurt enemy unit goes back to its HQ, where a Builder repairs it (Infantry resupply), then rejoins the fight.
  - Below 35% health, or below 50% for costly units (⚡220 and up).
- **Ambushes:** some new enemy Infantry (and a few Light and Medium Mechs) hide near a capture point and Hold Fire.
  - Infantry hide in an empty building, otherwise rubble.
  - They open fire when your units come within 14. An "Ambush!" banner shows if you can see them.
- **Tidier enemy base:** its Mech Lab and Barracks go further from the HQ, clear of the turret pads, and units waiting for a wave gather a little way out. Before, a pad turret or a parked mech could wall in its Builder.
- **Stuck units:** a unit that can't make progress for 15 s gives up its move, instead of re-planning for ever. Seen at a broken bridge in an AI-vs-AI test.

## v44 — Fixes and HQ turret pads
- **Black squares in the grass:**
  - Fixed: at some points the grass shader skipped every photo tile, then divided by zero. Those spots showed as black squares on the iPad.
  - The two spare cells of the grass atlas now hold copies of real tiles instead of black.
- Removed the big landing "H" from the HQ's pad, the star from the Barracks roof and "MECH LAB" from the Mech Lab's roof.
- **Repair indicator:** ordering a Builder to repair puts a cyan marker on the target, and a cyan marker pulses on it while Builders are mending it.
- **More sparks while repairing:** twice as many bursts, three times as many sparks each.
- **Turrets on the HQ's yellow pads:** the two yellow octagons on the HQ's pad take a turret each.
  - Tap near one with the Turret tool and it snaps onto it.
  - It costs power, but no Battle Value.

## v43 — Scrolling menus, Select tool, painted Mech Lab and Barracks
- **Menus scroll with a finger** when they don't fit the screen: the editor's tool list, the title / pause / end screens, the build buttons, the Builder panel, the map list and the instructions. A drag that starts on a button scrolls too. (Before, the page's touch blocking stopped them from scrolling on phones.)
- **Select tool** (was "Arrow") in the editor now also picks up the **HQs and capture points**:
  - tap one to select it; drag to move it;
  - Delete removes it;
  - every change is one Undo step.
- **Mech Lab and Barracks** are painted like the HQ:
  - armour plates and rivets on a concrete plinth;
  - a row of slit windows, some lit;
  - a blast door with hazard stripes and a lamp on the front;
  - a team-coloured band with chevrons, and grime;
  - tanks with hoops and team bands, crates with team stripes.
  - The Mech Lab has "MECH LAB" stencilled on its roof; the Barracks roof has a ring-and-star emblem.
  - Wrecks are burnt dark; hits flash.

## v42 — Photo grass, bare trunks after shelling
- **Grass** is drawn from your ten grass photos (`assets/grass.jpg`, cut from your sheet by `tools/make-grass.mjs`).
  - Each 10-unit patch of ground gets a random photo. Patches blend softly into each other at their edges, so there are no seams or repeating grid.
  - The photos show only on plain grass. Roads, biomes, forest floor, cliffs, worn, cratered, scorched and ashy ground keep their own look, and crater pictures lie on top.
  - The ground beyond the map edge has the same grass.
- **Bare trunks:** when shelling would flatten or shatter a tree, about a third of trees are left standing as a bare, charred trunk with broken branch stubs. It's always the same trees.
  - Like a stump, a bare trunk doesn't block movement or give cover.
  - A close hit later breaks it down to a stump.
  - Saved with the game.

## v41 — The HQ painted as a military command post
- The HQ model is painted to look like a sci-fi military base (`world/hqview.js`):
  - **Main building:** olive armour plates with seams and rivets; a ribbed blast door with a hazard-striped frame and a lamp above, in the front recess; a row of slit windows on the upper storey, some lit; a team-coloured band with white chevrons below the roof; grime and streaks; "HQ" stencilled on the roof, with roof units.
  - **Pad:** concrete slabs with joints and oil stains, hazard stripes on its raised edges, a landing circle with an H and a yellow guide line.
  - **The rest:** pipes from the fuel tanks into the building. The tanks have hoops, a team band and rust. The mast has red and white bands and a blinking red light; the landing lights pulse amber; the crate has a team stripe.
  - A destroyed HQ is burnt dark, with no lights.

## v40 — Mech Lab and Barracks farther out
- A Mech Lab or Barracks can now go anywhere within **100** of your HQ (was 20). The yellow ring shown while you place one has grown to match. The enemy AI still builds its own close to its HQ.

## v39 — Mech Lab, Barracks, new HQ and walls
- **The HQ** is David's model: the main building on a big pad that spreads out in front of it, toward the middle of the map. In a match the ground under the pad is levelled. The HQ still fires its gun.
- **Only Builders come from the HQ now.** Each side starts with a Builder as well as its squad. A Builder can put up:
  - a **Mech Lab** (⚡200, David's model): makes all the mechs and Artillery;
  - **Barracks** (⚡200, David's model): train Infantry.
- Both must go within **20 of your HQ**. While you place one, a yellow ring round the HQ shows the limit; red means it can't go there. Neither can be placed in the editor.
- Mech and Infantry buttons are locked (🔒) until you have the building for them; tapping one says what's needed. Each building has its own queue, and new units come out in front of the building that made them. Two Mech Labs make two mechs at once. A destroyed Lab or Barracks leaves a burnt-out wreck and refunds whatever was waiting in its queue.
- **The enemy AI** has to do the same: its Builder puts up a Mech Lab, then Barracks, next to its HQ (again if they're destroyed), and repairs its HQ when it's hurt.
- **Walls** are David's wall segment model, five per wall, each showing three damage stages: intact; battered below 2/3 strength; knocked down to half height below 1/3. At half height a segment can be seen and shot over, but it still blocks movement.
- **Light Mech sight 50** (was 46).
- Saved games keep each building's queue. Older saves come back with their queued units refunded. In older saves that have walls, buildings come back undamaged, because walls are now made of different pieces.

## v38 — Cliffs, biomes, random maps
- **Cliffs:** ground raised steep enough to turn grey is now a cliff, and no unit can cross it. Paths go round.
  - Grey now always means cliff. Steep ground that isn't a cliff shows bare brown earth.
  - River banks and the ground beside roads never become cliffs.
  - In a match, craters never make new cliffs. Enough shelling on one spot can wear a cliff away there.
- **Biomes:** a new Biomes section in the editor paints **Desert**, **Rocky** or **Industrial** ground over the grass, with blended edges. **Grass** paints it back. Roads are left alone. Biomes are only a look for now: they don't change movement or cover.
- **Random terrain:** the editor's **New** button now offers **Flat map** or **Random terrain**. A random map has:
  - rolling hills, mountains, ridges and mesas, with cliffs;
  - forests and scattered trees;
  - both HQs and 3–5 capture points, all reachable from each other.
  - Tap it again for a different map. It can be undone.

## v37 — Map choice, new buildings, embers, roads, flooding
- **Flooding stays near rivers:** a crater floods only within about 6 units of the map's own water, so chains of craters can't carry a flood across the map.
- **Embers char the ground:** cannon rounds, shells and missiles throw embers that land around the blast a moment later and leave patches of grey ash. Saved with the game.
- **Choose a map for New Game:**
  - In the editor, **Save** now offers **Save to game** (kept in this browser) or **Download file**.
  - New Game lists the built-in maps and the ones saved to the game. Saved ones can be deleted (✕).
  - **Map file…** plays a map file from the device (and keeps it in the list).
  - With only one map, New Game starts straight away.
  - Map Editor on the title screen opens whichever map is loaded, saved ones included.
- **New buildings in the editor:**
  - Five more houses: two-storey, long house, dome house, house with garage, tower house. Infantry can go into all of them; the long house holds 3 squads.
  - Infrastructure:
    - **gas tanks**: they explode when destroyed, hurting everything nearby;
    - **crane**;
    - **storage crates**: an obstacle and cover;
    - **wire fence**: see-through, and mechs walk through it;
    - **bio-dome**: holds 3 Infantry squads;
    - **landing pad**;
    - **farmland**: crop rows and a silo.
- **Roads blend into the land:** each edge fades over a unit or so, roughened, with a dusty verge, instead of a hard step.
- Tests: new `tests/props.mjs` (the new buildings) and `tests/library.mjs` (save to game, choose a map). `tests/world-unit.mjs` now checks that a flood stays near the river.
## v36 — Title screen, smaller UI, Target Ground, smoke, editor Arrow
- **Title screen** when the game loads: New Game, Load Game, Map Editor, Instructions.
  - Instructions shows the controls, with a link to "How combat works".
- **UI size:** the compact layout that phones used is now the default everywhere (iPad included).
  - **Mobile Mode** makes everything smaller still. It's still on by default on phone-sized screens.
- **Target Ground:** select units, tap **Target Ground**, then a spot. They fire at that spot (walking into range first) until given another order.
- **Artillery smoke:** with Artillery selected, tap **Smoke**, then a spot. The gun deploys and fires one smoke shell, then holds.
  - The shell leaves a large white cloud (16 across, 7 tall) for 20–40 s.
  - Nothing can see through the cloud or out of it: no spotting, no direct fire, and the fog of war stays dark behind it.
  - Each gun can fire smoke once every 60 s; the button counts down. Clouds and cooldowns are saved with the game.
- **Editor Arrow tool** (top of the tool list): tap a building, bridge, wall or tree to select it.
  - Drag it with one finger to move it; Delete removes it. Every change can be undone.
- Tests: new `tests/targeting.mjs` (title screen, Target Ground, smoke) and `tests/arrow.mjs` (editor Arrow).
## v35 — Infantry tuning
- **Infantry detection 30%** (was 50).
  - The 40% floor on detection now only limits how far a trench can lower a unit's detection. It never raises a unit above its own value, so Infantry really are 30% (in a trench, 30% too).
- **Infantry range 22** (was 16).
- **Full cover on wrecked ground:** Infantry on cratered, torn-up ground (`COMBAT.infantryRough`) or on rubble get full cover, the same as a trench (hit chance halved, green C icon). Mechs get nothing extra there.
- **Bigger rifle muzzle flashes** (0.22 → 0.55, bigger than the Light Mech's machine gun).
- The "How combat works" page is updated. `tests/infantry.mjs` checks all four changes.
## v34 — Infantry, Demolish, power limit
- **Infantry** (your model, `assets/infantry.gltf`): a squad of 5 soldiers moved and ordered as one unit.
  - Stats: ⚡150, build 5 s, speed 4, strength 500 (100 per soldier), damage 2 per soldier still standing, fires every 0.1 s, detection 50%, accuracy 0.5, no splash, shot speed 100, turn 10.
  - My choices (you didn't give them): range 16, sight 36, Battle Value 2.
  - A soldier falls at each 20% of the health bar and his body is left on the ground. The squad's firepower drops with him.
  - Each soldier walks with his own rhythm and drifts about his place, but the squad sticks together.
  - **Can't be repaired.** The new **Resupply** button sends them back to the HQ. Within 8 of it they get a soldier back every 4 s (free).
  - **Buildings:** with Infantry selected, tap a house, factory or bunker and they go in. A house or bunker holds 2 squads, a factory 4.
    - Inside, they fire from the windows and can't be hurt: shots and blasts hit the building instead.
    - They show as a green outline through the walls; enemy squads you can see inside show red.
    - When the building is reduced to rubble they're out in the open again. Any move order brings them out.
    - Tapping a building your squads hold (with no Infantry selected) selects them.
  - The enemy AI builds some Infantry too, but doesn't use buildings yet.
- **Artillery minimum range 15.**
- **Power is capped at 2000.** Income stops at the cap, and the HUD shows "max".
- **Demolish** (Builder panel): tap one of your turrets or walls, and the selected Builders take it down.
  - It takes half its build time and gives half its cost back.
  - Walls that came with the map can't be demolished.
- Infantry and Demolish are on the start screen and the "How combat works" page.
- Tests: new `tests/infantry.mjs`.
## v33 — Status icons and a combat reference page
- **Status icons above each unit's health bar:**
  - **D:** in Defend (always green).
  - **C:** in cover. Green for good cover (a trench or deep forest), yellow for moderate (rubble, next to a wall, thin forest).
  - **H:** high-ground advantage over the enemy it's fighting or facing. Yellow when 2+ units higher, green when 6+.
  - They're worked out a few times a second, not every frame, to save effort on the iPad.
- **"How combat works" reference page** in the Pause menu. It covers hit chance, cover, high ground, splash, Defend, trenches, sight, line of sight, detection and spotting, and explains the icons.
  - Its numbers come from the game's current settings each time it opens, so they stay right when stats change (Dev → Stats edits included).
  - It scrolls, and fits on a phone.
- Tests: new `tests/status.mjs` checks the D icon (Defend), C (yellow on rubble, green in a trench), H on a hill, and no icons in the open. It also checks the reference page: it opens from Pause, has the sections and current numbers, follows changed stats, closes back to Pause, and fits on a phone.

## v32 — Firing gives you away, Hold Fire, order markers
- **Firing reveals the shooter.** When a unit fires, its detection doubles for 5 seconds (muzzle flash), so enemies may briefly spot it. A Light Mech (45%) that fires is seen as if it were 90% for those 5 s; a normal unit as if 200% (seen from twice as far).
- **Hold Fire button** in the command bar, for the selected units. They keep their orders and still spot for others, but don't shoot or chase, so they stay hidden. Tap it again to lift it; an attack order on an enemy also lifts it. Saved games keep it.
- **Move orders show a small marker** instead of the dust puff: a little arrow that drops onto the spot with a ring that pulls in, gone in under a second. It's green for Move, orange for A-Move, and red over an enemy you ordered attacked.
- **Accuracy is 0.5 for every unit**, the turret and the HQ (it was 0.75 to 1). Fights last longer.
- **Detection: Light Mechs 45%, Medium Mechs 65%** (were 75% and 100%). A Light Mech in a trench is 40% (the floor).
- Tests:
  - `tests/vision-unit.mjs` checks the new detection values, that firing doubles detection so a hidden Light Mech is seen, and that it's hidden again 5 s later.
  - `tests/units-unit.mjs` checks Hold Fire (no shots, no chasing, not revealed; lifted by the button or an attack order) and that every accuracy is 0.5.
  - `tests/combat.mjs` checks the move and A-Move markers.
  - Older tests that used Light Mechs as stand-in targets now set their detection to 100, since they test other things.

## v31 — Artillery
- **New unit: Artillery**, a tracked gun drawn from your model (`assets/artillery.gltf`), built from the HQ like the mechs. Stats as you gave them: range 50, damage 200, fires every 3 s, speed 3, cost 500, build time 12 s, strength 300, sight 40, detection 100, accuracy 1, splash 5, shot speed 45, turn speed 2. Battle Value 6 (my choice: tell me if you want another).
- **Two states, Travel and Deployed**, both taken from your file:
  - **Travel:** gun compact, treads flush with the chassis, anchors raised. It drives but can't fire, and its turret is locked forward.
  - **Deployed:** treads out, anchors dug in, barrel raised and extended. It fires big arcing shells but can't move, and only the turret turns.
  - Changing state takes 3 seconds, animated piece by piece: anchors swing down on their hinges, treads slide out, and the barrel lifts and extends.
- **Deploy / Travel button** in the command bar, shown while Artillery is selected.
- **It also deploys by itself** when idle or on an attack-move and an enemy it can hit is spotted. On an attack-move it packs up and carries on once there's been nothing to shoot for 4 s. A move order makes it pack up first, then drive. Ordered to attack something out of range, it packs up, closes in, and deploys.
- Its range (50) is longer than its sight (40), so it needs other units to spot for it.
- Dev → Stats has its column, and a "Deploy time (s)" row.
- The enemy AI builds Artillery now and then in the late game.
- Saved games keep each Artillery's state.
- **Fixed: a speed of 0 counted as full speed** in the movement code (it never came up before).
- Tests:
  - `tests/units-unit.mjs` checks the stats, and that it drives but doesn't fire in Travel. It deploys by itself on arrival with an enemy in range, the Deploy button takes 3 s and it then stays put, a move order packs it up before it drives off, and it hits a target 46 away that a Light Mech spots.
  - `tests/models.mjs` checks the two shapes and that shells leave the end of the barrel with the turret turned.

## v30 — Assault Mech minimum range
- **Assault Mechs have a minimum range of 10.** They can't fire at anything closer, won't pick such targets, and don't walk toward an enemy that's too close.
- Ordered to attack an enemy that's too close, an Assault Mech backs off to just beyond 10, then fires.
- **Assault Mech splash radius 4** (was 3) on each missile.
- **Dev → Stats has a "Min range" row** for every armed unit and the turret and HQ (all 0 except the Assault Mech).
- **Fixed: a mech holding its ground could be shoved far off its spot** by other mechs walking past, and never went back (an Assault Mech by the HQ was pushed 13 away). Now it walks back once it's pushed more than 6 from where it was sent.
- Tests: `tests/units-unit.mjs` checks that it holds fire at a mech inside 10, backs off and fires when ordered to attack it, fires at one just beyond 10, and that other mechs have no minimum range.

## v29 — Repair fix; Assault Mech missiles
- **Fixed: an error when ordering a Builder to repair.** With Repair on, a finger that stayed down a moment or drifted a little while tapping the mech was taken as dragging out a wall line, and the game stopped with an error. Now it counts as a tap on the mech, and the Builder goes to repair it. (Reproduced in a headless test before fixing, and covered by `tests/builder.mjs` from now on.)
- **The Assault Mech fires a stream of small missiles.** Each salvo is 6 missiles, launched 0.12 s apart from its four arm-cannon barrels in turn. They fly in a low arc with thick little smoke trails and burst where they land, each digging a small crater. Fast mechs can still dodge them.
- **Assault Mech damage 75 a salvo** (was 110 a shell), shared between the 6 missiles. **Splash radius 3** (was 5) on each missile.
- Tests: `tests/units-unit.mjs` checks the salvo: 6 missiles, launched one after another, together carrying 75 damage, each with splash 3, from different barrels, landing on the target.

## v28 — Light and Assault Mech models, a bigger Heavy, manual repair
- **The Light Mech uses your model** (`assets/light-mech.gltf`). It is the same size as before (2.9 tall). Its backward-bending legs walk, the body and gun turn to aim, and shots come out of the gun. Its shins are in team colour.
- **The Assault Mech uses your model** (`assets/assault-mech.gltf`). It is the same size as before (5.8 tall). It walks, its torso, shoulders and arm cannons turn to aim, and shells come from the four cannon barrels, in turn.
- **The Heavy Mech is 60% bigger**: 6.6 tall (was 4.1), now the tallest mech. Its guns and health bar moved with it. Its footprint for moving round obstacles is unchanged, so it still fits through the same gaps. Being so tall, it can now fire over a Builder's wall (2.6 high) at mechs a little way behind it. Shorter mechs still can't. Tapping a mech now uses a slimmer target round tall mechs, so a tap beside a small mech standing next to a Heavy still picks the small one.
- **Builders no longer repair by themselves.** Select Builders, tap Repair, then the damaged mech, turret or HQ. The start screen help says so.
- Tests: `tests/models.mjs` now checks all four models: their size (the Heavy 60% bigger, the others as before), feet on the ground, shots from the guns with the torso turned, and legs moving. `tests/repair-unit.mjs` checks that idle Builders don't repair anything by themselves, but do when ordered.

## v27 — Your Heavy Mech and turret models
- **The Heavy Mech now uses your model** (`assets/heavy-mech.gltf`): body, rocket pod, both arms, hips, thighs, calves and feet.
  - It is the same size as before (4.1 tall).
  - Its legs walk with normal, forward-bending knees, and the feet stay flat.
  - The upper body (body, rocket pod, arms) turns on its own to aim.
  - It crouches in Defend.
  - Wrecks use the model too.
  - Shots come out of the forearm guns.
- **The auto turret now uses your model** (`assets/turret.gltf`): the tower stands still, and the head and both barrels turn to aim. Shots come out of the barrels. It still rises out of the ground while a Builder builds it.
- Like the Medium Mech, the models have no textures. Team colours, panel seams and grime are painted in code: the Heavy's body and thighs and the turret's head are in team colour, the rest in greys.
- The new `units/modelview.js` draws any glTF model with named parts, so later models can be added the same way.
- **Fixed: mechs could get stuck in a flooded crater.** A mech crawling out of a steep, flooded crater could be pushed back in by another mech pressing against it, again and again. Now a mech on much harder ground is barely pushed by others, so it can crawl out. (The simulated AI-vs-AI match found this.)
- Tests: new `tests/models.mjs` checks that both models load and are drawn, their sizes, that the legs move when walking, that shots leave from the barrels with the torso or head turned, and that wrecks use the model.

## v26 — Battle Value replaces the unit cap
- **Battle Value (BV)** replaces the old limit of 40 mechs a side. Every unit has a BV, and bigger, stronger units cost more of it: Turret 1, Light Mech 1, Medium Mech 2, Builder 3, Heavy Mech 4, Assault Mech 6.
- **Each side may field 30 BV at the start, plus 5 for each capture point it holds.** Mechs alive and in the build queue count, and so do turrets (standing, being built, or ordered). So nobody can build only Assault Mechs.
- **Losing a capture point lowers the limit but takes nothing away.** You just can't build more until you are back under it.
- The top bar shows **BV used / limit** (red when full). Each build button shows its BV, and is dimmed with its BV in red when it won't fit. Building over the limit shows "Battle Value limit (used/limit): take capture points to raise it". Ordering a turret over the limit is refused the same way.
- The enemy AI keeps to the same limit: when its pick doesn't fit, it builds something smaller.
- **Dev → Stats** has a Battle Value row for every unit and the turret, plus "Battle Value at the start" and "+ BV per capture point" (these replace "Mechs per side").
- Tests: `tests/match-unit.mjs` checks the limit, queued mechs and turrets counting, capture points raising it, and an AI-vs-AI match never going over it. `tests/builder-unit.mjs` checks that a turret over the limit is refused.

## v25 — Pause, save and load; rubble on the ground; longer fires
- **Pause button** (top right, or the P key). It stops the battle and opens a menu with **Resume**, **Save game** and **Load game**.
- **Save game** downloads the whole battle as one JSON file (about 0.5 MB). On the iPad, Safari offers to save it to Files (Downloads). The file holds:
  - the ground as it is now (craters, wear, scorch, trenches, flooded craters) and every crater and rubble picture;
  - the trees, and each building piece by piece (blast marks, holes, the rubble round it);
  - every mech, turret, HQ and wreck, the Builders' unfinished jobs, credits, build queues, capture points, the enemy AI, the ground you have explored, and the camera.
  - Not saved: fires and smoke burning at the moment, shells in flight, and each mech's exact route (moving mechs are sent to the same place again).
- **Load game** (in the pause menu, or on the start screen) opens a saved file and puts the battle back, paused, so you can look before you carry on. Reset still goes back to the map as it was at the start of the match.
- **Rubble heaps baked into the ground.** Your 12-heap picture was cut out (`tools/make-rubble.mjs`, giving `assets/rubble.png`; the overgrown green heap is left out). Heaps are stamped into the ground texture, at random, round the foot of damaged buildings as they are hit and where panels fall. They also gather round turrets and HQs when they are hit, and a ring of big heaps marks a destroyed HQ. Like craters, they stay for the rest of the match.
- **Fires burn longer:** about twice as long for buildings (14–24 s), rubble (10–18 s) and mech wrecks (20–32 s), and an HQ burns for 90 s.
- **Fire smoke lasts longer** (4–6.5 s per puff) and is drawn as **flat puffs that face the camera** (2 triangles each instead of 80), as is the low battle haze. The short smoke of explosions is still 3D.
- Tests: new `tests/savegame.mjs` (pause, save, load back through the file picker and compare everything, play on, refuse a file that isn't a save, rubble pictures, flat smoke).

## v24 — Sci-fi buildings that break panel by panel
- **New look for every building and the HQ.** There are no more pitched roofs and eaves. Each building is now a simple sci-fi structure with sloping armour walls, chamfered corners with trim ribs, buttress struts and flat sloped roof slabs. Panel seams and lines are painted on, with orange or teal lights, antennas and vents.
  - **Houses** are small habitats: an octagonal plan, a dark door with a light over it, and a raised roof cap.
  - **The factory** is a hangar: buttresses along both long walls, a big door, sloped roof halves round a lit ridge, and two exhaust stacks.
  - **The bunker** is an octagonal pillbox with a periscope.
  - **Builder walls** are sloped plinths topped with armour panels.
  - **The command centre (HQ)** is an octagonal fortress on a skirt, with buttresses and a tapered command tower carrying the gun turret, plus an antenna and a dish. Its armour is grey with bands in the team's colour.
- **Every wall panel, roof slab and stack is damaged on its own, in three stages:**
  1. **Blast marks:** sooty scorches appear where each hit lands (up to 4 per panel).
  2. **Half destroyed:** below half strength the panel gets a jagged hole with charred edges. You can see its girder framework and the dark inside of the building through it, and the hole shows in the panel's shadow too.
  3. **Blown away:** the panel is knocked off and tumbles down, as before.
- **Rubble builds up at the foot of the walls** as they take damage. Chips of the panel that was hit fall on the side it was hit from and pile higher where many land. Craters still clear them away.
- Bunker walls are a little weaker (420 hp, was 600), so a bunker takes about as many shells to flatten as before (about 19).
- Tests: `tests/buildings-unit.mjs` checks the new house layout and each panel's three stages (marks, hole, gone), and that chips pile up on the side that was hit.

## v23 — Fast flat shockwaves, faster shells, smoke trails
- **Shockwaves** now lie flat on the ground (they were tilted at random angles) and race outward far faster: about a sixth of a second (was nearly half a second), and a little wider.
- **Assault Mech shells fly faster** (speed 32, was 20). A running Light Mech can still often dodge them, but less easily.
- **Every round leaves a small smoke trail**: thin wisps behind machine-gun and autocannon fire, a bit more behind cannon rounds, and a longer trail behind Assault Mech shells. Trails drift away on the wind.
- Tests: `tests/effects.mjs` checks the shockwave is flat and quick, and that rounds leave trails.

## v22 — Spotting, stealthier Light Mechs, turret range, slimmer health bars
- **Light Mechs** now have a **75% detection factor**: enemies spot them only within three quarters of their sight range (a Heavy Mech, sight 36, sees them within 27).
- **Trenches hide units too:** a unit in a trench has its detection factor x0.8 on top of its own (a Light Mech in a trench: 60%).
- **No unit's detection factor goes below 40%** in total.
- **Spotting for each other:** a unit can now fire at any enemy within its weapon range that its side has spotted, even if it can't see that enemy itself (e.g. a Light Mech spotting for a Heavy Mech). Its own line of fire still has to be clear: hills and walls still block direct fire. Assault Mechs still lob shells over obstacles.
- **Turrets** now reach **35** (their own sight is still 30, so the last stretch needs a spotter).
- **Health bars are slimmer and float above each mech** instead of over it, including the big ones.
- Tests: detection, trench, 40% floor, spotter fire (and walls blocking it) and turret range in `tests/vision-unit.mjs`.

## v21 — Lingering battle haze, black smoke, detection factor
- **Explosion smoke lasts longer again (6-10 s) but is much more see-through** (it starts at 26% opacity).
- **Battle haze:** every big blast leaves a little low, very faint smoke that hangs over the battlefield for 35-60 seconds and drifts slowly downwind. Many blasts build up a light haze you can still see mechs through, which then clears within a minute.
- **Burning mechs and wrecks give off black smoke** (not grey), and a mech blowing up sends up a burst of it. Burning wreckage trails black smoke too.
- **New stat: Detection factor** (Dev -> Stats, "Detection (%)"), 100% for every unit for now. An enemy only spots a unit within its sight range x that factor: a 50% unit is spotted by a Light Mech (sight 46) only within 23. The enemy still clears the fog of war around it as normal, but can't see, tap or shoot at the unit until it is close enough. Ready for stealthy units.
- Units now only fire at enemies their side has actually spotted.
- Tests: stealth checks in `tests/vision-unit.mjs`; smoke and haze checks in `tests/effects.mjs`.

## v20 — New names, and the Medium Mech
- **Renamed:** Scout -> **Light Mech**, Assault -> **Heavy Mech**, Titan -> **Assault Mech**. The build buttons say Light, Medium, Heavy, Assault and Builder. (Stats you changed in Dev -> Stats are kept.)
- **New: the Medium Mech** (⚡160, 5.5 s to build), between the Light and the Heavy: 250 hp, 7.5 speed, sight 40, and an autocannon (15 damage twice a second, range 21, a little splash, small scorch marks). One on one it usually beats a Light Mech and loses to a Heavy. The enemy builds them too.
- **Its look comes from your model** (`assets/medium-mech.gltf`). Each part (body, gun, hip pods, shins, feet) moves on its own:
  - It walks on digitigrade legs: the hips swing, the knees fold backwards to lift each foot, and the feet stay level.
  - The body bobs, and the body and gun turn to aim while the legs keep walking.
  - It crouches low on Defend, and topples over as a dark wreck.
  - Its colours are painted in code: team colour on the armour, gunmetal gun, steel legs, dark feet, with panel lines and grime toward the feet.
  - The "Right_Thigh_Copy" part in the file duplicates the right hip pod, so it isn't used.
- The selection label wraps onto two lines when it's long; the build buttons are a little shorter on phones.
- Tests: Medium Mech checks in `tests/units-unit.mjs` (stats between Light and Heavy, duels, autocannon) and `tests/match.mjs` (built from the HQ and drawn with its model).

## v19 — Less smoke, fiery mech deaths
- **Explosion smoke clears much sooner** (3-5 s instead of 6-10 s), is thinner and see-through (it starts at 45% opacity instead of 80%), and is blown sideways by a stronger wind.
- **Smoke from fires, burning trees and wrecks** is lighter (24% opacity), thinner, comes off less often, and drifts sideways faster, so it no longer hides the battlefield.
- **Mechs blow up properly:** a big fireball and flash, two or three secondary blasts over the next second, a shower of sparks, and lots of wreckage (dark steel and the mech's own colour) flung out. Most pieces burn, leaving trails of flame and smoke, and keep burning for a while where they land. Bigger mechs make bigger blasts. Turrets go up the same way.
- Tests: `tests/effects.mjs` checks the smoke clears by 6 s and drifts, and that a destroyed Titan throws out burning wreckage with secondary blasts.

## v18 — Shallow craters with crater pictures, Builders repair
- **Shallower craters:** a Titan shell now digs about 0.8 deep (was 1.7), a cannon round 0.3 (was 0.7). Shelling the same spot again and again can never take the ground more than 1.5 below where it started (about trench depth). Shells erode ridges a little harder, so sustained artillery still wears hills down, and craters on a river bank still flood (with shallower water).
- **Crater pictures:** every cannon and shell crater paints one of the six crater pictures you sent into the ground, picked at random and turned at random, sized to the crater. They are baked into the ground texture and stay for the whole match, lit like the terrain. Machine-gun hits and blasts high on a building leave none. (The pictures were cut out of their white background by `tools/make-craters.mjs`; the original is kept in `assets/craters-source.png`.)
- **Builders repair:** select Builders, tap **Repair** in the Builder panel, then tap one of your mechs, turrets or the HQ. The Builders walk over and mend it (25 hp per second each, free). Idle Builders also repair damaged friendly units within 10 units by themselves. A new order takes them off the repair. The repair rate is in Dev -> Stats.
- On phones the Builder panel is now two buttons wide.
- After an ordered attack kills its target, mechs go back to guarding (taking on enemies close by) instead of holding still.
- Tests: `tests/repair-unit.mjs`; crater depth and picture checks in `tests/terrain.mjs`; Repair by touch in `tests/builder.mjs`.

## v17 — Health bars on every unit, Defend, turning walls and trenches
- **Health bars on every unit you can see** (not only selected or damaged ones), and they are now drawn on top of smoke, fire and explosions, so they never disappear in a battle.
- **Defend** button (next to Stop): the selected mechs crouch where they stand and keep firing. Defending mechs are much harder to hit (hit chance x0.55) and take less damage from blasts (x0.65). Any move or attack order stands them up again. Tap Defend again to stand them up where they are.
- **Trenches** now also protect against blasts (x0.6 splash damage), on top of making mechs harder to hit. It all stacks: an Assault that hits 80% in the open hits 44% in a trench, and 24% in a trench while defending.
- **Turning walls and trenches:** picking Wall or Trench and tapping (or dragging a line) now *plans* it, shown in green. Turn it with **⟲ 15°** / **15° ⟳**, tap somewhere else to move it, then **Build** (or **Cancel**). Turrets are still placed with a single tap.
- Tests: `tests/defend-unit.mjs`; `tests/builder.mjs` plans, turns and builds; `tests/mobile.mjs` checks the new buttons fit on phones.

## v16 — Mechs obey move orders
- **Tapping the ground is now a plain Move** by default. Mechs go where you send them even in the middle of a fight. They still shoot at enemies in range on the way (the torso turns), but they don't stop. The **A-Move** button switches taps to attack-move (stop and fight anything met), as before; it lights up when it is on.
- **After a move (or Stop) mechs hold their ground:** they shoot whatever comes into range but no longer wander off to chase enemies, so they don't drift back into the fight. Mechs fresh out of the HQ, and mechs that finish an A-Move, still guard their area as before.
- **Only a tap on an enemy's body is an attack order.** A tap on the ground right beside an enemy in a crowded fight is a move order.
- Tests: new checks in `tests/units-unit.mjs` (engaged mechs pull back when ordered, hold without chasing, still shoot what comes in range; an A-Move fight can be overridden) and `tests/combat.mjs` (default Move, a tap beside an enemy mid-fight, retreating home).

## v15 — Mobile Mode in the editor, brighter health bars, unit stats in Dev
- The **Mobile** button is now in the **top-left corner**, next to the credits, in both the game and the editor (it was off the edge of the screen on some phones). It also works on the start screen.
- **Mobile Mode in the editor:** smaller toolbars; the tool list scrolls if it doesn't fit; the brush and building panels sit clear of it; works held sideways or upright. The setting is shared with the game.
- **Health bars** are bigger, brighter and easier to read: solid green, yellow, then red on a black backing. They are never dimmed by the fog, and they grow when you zoom out.
- **Dev → Stats:** a table of every unit's stats that you can change while playing. For Scout, Assault, Titan, Builder, Turret and HQ: cost, build time, speed, strength (hp), damage, fire rate, range, sight, accuracy, splash radius, shot speed and turn speed. Also the Builder's wall and trench costs and times, and the economy (starting credits, income, income per capture point, mechs per side, queue length).
  - Changes apply at once, also to units already on the map (they keep the same share of their health).
  - They are remembered on the device until **Reset to defaults**. Changed values show in yellow.
  - **Copy** puts your changes on the clipboard, so you can paste them into a message.
- Tests: `tests/stats.mjs`; `tests/mobile.mjs` now also covers the editor and the Mobile button.

## v14 — Fog of war and line of sight
- **Fog of war** in a match. Ground nobody on your side has seen is black; ground you have seen before but can't see now is dimmed and grey; what your units can see right now is in full colour. It fades smoothly as your mechs move.
- **Line of sight:** you only see an enemy mech, turret or HQ while one of your units has a clear view of it within its sight range. Hills, ridges and standing walls block the view (and leave "shadows" behind them you can't see into); trees don't. Sight ranges: Scout 46, Assault 36, Titan 34, Builder 30, turret 30, HQ 40. Scouts are your eyes.
- Enemies you can't see aren't drawn, can't be tapped (a tap there is a move order) and aren't on the minimap. Enemy turrets and HQs stay marked where you last saw them. Titans can still only shell what your side sees.
- The minimap shows the fog too.
- **Fog** button under **Dev** to switch it off (or `index.html?fog=0`). The sandbox has no fog.
- The enemy AI doesn't use the fog yet (it still knows where your units are).
- The Dev toolbar now wraps onto two rows on the iPad instead of running under the minimap.
- Tests: `tests/vision-unit.mjs`, `tests/fog.mjs`.

## v13 — Mobile Mode for phones
- New **Mobile** button (top right) switches to a compact UI for playing on a phone: smaller buttons, resources bar, build buttons and minimap, so most of the screen is battlefield. The Builder panel moves to the right-hand side, and the start screen fits a phone.
- It turns itself on for phone-sized screens and off on an iPad; your choice is remembered on that device. Works best with the phone held sideways; held upright, the buttons stack down the right edge.
- Easier selecting on small screens: a tap just beside a mech selects it (a finger's width in Mobile Mode, a little less otherwise), and the camera starts a little closer.
- The editor is unchanged (still designed for the iPad).
- Tests: `tests/mobile.mjs` (landscape and portrait phones: everything on screen, nothing overlapping, the toggle remembered).

## v12 — Builders: walls, auto turrets and trenches
- New unit: **Builder** (⚡150, built at the HQ). Unarmed, a little slower than a Scout, with a work arm and a yellow roof. It still spots enemies for your Titans.
- Select a Builder and a **Builder** panel appears above the orders bar:
  - **Wall** (⚡60 each): a 10-unit stone wall. It blocks movement and line of sight and gives cover, and it can be shot down to rubble like any wall.
  - **Turret** (⚡180): an auto turret with twin machine guns (700 hp, range 22). It rises out of the ground as it is built, only shoots once finished, can be destroyed, and leaves a wreck.
  - **Trench** (⚡30 per 10 units): about 1.4 deep, with the dug earth banked up on the side facing the enemy. Mechs in it are harder to hit (half the hit chance) and stand lower behind the bank. All mechs can still cross it.
- Placing: pick one, then **tap** the ground to place one wall, turret or trench section (walls and trenches run across the screen), or **drag a line** to place a row. A green preview shows where it goes (red: can't build there, e.g. in water or on a building). You pay when you order.
- The Builder walks over and works; two Builders on the same job work twice as fast. New orders queue up behind the current ones. Unfinished sites stay marked in yellow: if the Builder is sent elsewhere or destroyed, select a Builder and tap the site to carry on.
- The enemy AI doesn't build yet.
- Tests: `tests/builder-unit.mjs`, `tests/builder.mjs`.

## v11 — Milestone 8: a complete match
- The game now opens a **match**: destroy the enemy HQ (north) before it destroys yours. A start screen explains the controls; a Victory or Defeat screen shows the time and losses, with **Play again**.
- **Economy:** credits (⚡) come in at +6/s, plus +3/s for each capture point you hold. Build Scouts (100), Assaults (220) and Titans (420) with the buttons on the left: tap to queue one (up to 8), press and hold to cancel one (refunded). They come out of your HQ and gather in front of it. Up to 40 mechs a side.
- **Capture points:** stand mechs in the ring (more mechs, faster, up to 3). It turns blue when it's yours, red when it's the enemy's; contested points don't change. Banners tell you when you take or lose one.
- **HQs:** have 8000 hit points and a twin-cannon roof turret that defends them. They block movement. Tap the enemy HQ to attack it. A destroyed HQ goes up in a chain of blasts and burns.
- **Enemy AI:** builds a mix of mechs (heavier later on), sends growing waves at the capture points and every third wave at your HQ, and defends its base.
- **Minimap** (bottom right): the live map, which darkens as it gets cratered and burnt, plus capture points, HQs, mechs and your view. Tap or drag on it to move the camera.
- **HUD:** credits, income, points held, army size and match clock (top left). **Stop** button. Test tools (+Squad, +Enemy, fire buttons, Barrage, Reset) are now behind **Dev**. `index.html?sandbox` opens the old combat sandbox.
- Fixed: a mech passing another could steer into a wall and jitter there; and a mech whose spot in a formation was taken kept trying to reach it. Both showed up as stuck mechs in long AI-vs-AI test matches.
- Fixed: the Editor button is no longer hidden behind the start screen.
- Tests: `tests/match-unit.mjs` (including a whole AI-vs-AI match on the sample map), `tests/match.mjs`.

## v10 — Milestone 7: mechs and combat
- Mechs from the prototype, rebuilt on the new terrain: **Scout** (fast, machine gun), **Assault** (twin cannons, small splash), **Titan** (slow, arcing shells with a big splash). Walking legs, and a torso that turns on its own so mechs fire on the move. All mech parts are one instanced mesh; health bars show once a mech is hurt.
- Every weapon damages the ground as it does to units: machine-gun fire scuffs it, cannons dig small craters, shells dig big ones, knock trees flat and set them alight. Misses land beside the target. Destroyed mechs explode and leave a burning wreck.
- Line of sight: hills and standing walls block direct fire (trees don't). Cover: mechs in forest, on rubble or behind a wall are harder to hit. High ground makes hits easier.
- Titans fire over hills, but only at enemies their side can see: any friendly mech that spots an enemy (within 40) lets the Titans shell it. Shells land where the target was, so a running Scout can dodge them.
- Titans flatten trees as they walk through forest.
- Controls: tap a mech to select it, **double-tap** to select all of that type on screen, **one-finger drag** to box-select (two fingers move the camera). Tap the ground to send them; **A-Move** (default: stop to fight anything on the way) toggles to **Move** (ignore enemies). Tap an enemy to attack it (they chase it and shoot only that). **+Enemy** brings an enemy squad for testing. Idle mechs guard where they stand.
- Pinch zoom now zooms around your fingers instead of the screen centre, so the ground stays under them.
- Tests: `tests/units-unit.mjs`, `tests/combat.mjs`.

## v9 — Bigger explosions, fires and drifting smoke; rotate and move buildings
- Explosions rebuilt as pooled particles (one instanced mesh per kind): a flash that lights up the ground, a rolling fireball, a shockwave ring, showers of sparks, tumbling and bouncing debris (some trailing smoke), dust thrown out along the ground, and a billowing smoke column that lingers 6-10 s and drifts sideways on the wind.
- Buildings that are hit catch fire for 6-12 s (flames and smoke; a fire goes out if its wall falls) and shed debris in their own colours; some rubble smoulders.
- Trees caught in a blast burn for a few seconds and are left charred (a few still catch properly and can spread, as before). Burning trees give off drifting smoke.
- Editor: a selected building shows its name and angle; turn it live with the **Angle** slider (or ⟲ / ⟳ 15°); **drag** it with one finger to move it. The angle also applies to the next building you place. All undoable.
- Tests: `tests/effects.mjs`.

## v8 — Milestone 6: nav grid and pathfinding
- Nav grid (1 cell per unit, 256 x 256) with a movement cost per unit size (Scout / Assault / Titan): slope (steep ground is a slow scramble, cliffs over 1.9 block everyone), deep water blocks, shallow water slows, intact road is faster, rubble slows, buildings block with clearance by size (Scouts fit through 3-unit gaps, Titans need 7), dense forest stops Assaults (Scouts squeeze through, Titans push through), bridge decks carry units over rivers until destroyed.
- Only cells touched by craters, rubble, flooding, falling / burnt trees and collapsing buildings are recomputed; incremental updates match a full rebuild exactly.
- A* paths (8-way, no corner cutting) smoothed without cutting across slower ground; unreachable goals go to the closest reachable point.
- Test units (placeholders until mechs arrive): follow paths at their class speed, re-plan when the ground on their route changes or they stop making progress, steer round each other, spread into a formation at the target, and always escape if a crater or rubble lands on them.
- Game: **Move** mode (default): tap the ground to send the selected units, tap a unit to select it, **All**, **+Squad**. **Nav** button tints ground the selected unit can't cross (red) or crosses slowly (yellow). Path lines show the route.
- Fixed: forest lookups near the map edge counted some trees twice.
- Tests: `tests/nav-unit.mjs`, `tests/nav.mjs`.

## v7 — Milestone 5: buildings, rubble and bridges
- Modular buildings: house, factory, bunker, wall, bridge. Each is made of pieces (wall tiles in rows, roof, floor, blocks, deck, pillars, rails) with their own hit points, drawn with 2 instanced meshes.
- Pieces rest on supports: knocking out a lower wall tile drops the one above (holes); the roof falls when half its walls are gone; a bridge deck falls when its pillars go. Buildings go intact -> damaged -> ruin -> rubble. Falling pieces tumble down.
- Rubble: fallen pieces raise a real rubble mound in the terrain (a collapsed house leaves a heap ~1.7 high), painted as rubble with loose chunks. It is cover and an obstacle, and shells dig into it.
- Bridges: placed automatically where roads cross rivers (import and older maps); walkable deck (`deckAt`) for units later; shelling the middle cuts the crossing.
- Weapons damage buildings (MG chips, cannon breaks tiles, shells wreck houses; a bunker takes ~17 shells). Tapping a building fires at the building itself; bursts above the ground don't crater it.
- Editor: House, Factory, Bunker, Wall, Bridge tools (tap to place on levelled ground, tap a building to select), rotate 15°, Delete, Fill lots (builds on the red building areas). All undoable.
- Map format v3 stores buildings (v2 maps get bridges at road crossings). Sample map: a town of houses, a bridge, bunkers by the HQs and a wall.
- Tests: `tests/buildings-unit.mjs`, `tests/buildings.mjs`.

## v6 — Fix: "map formatVersion 2 is newer than this game supports"
- Cause: Safari kept old cached copies of the game's modules (GitHub Pages lets browsers cache files for up to 10 minutes) while loading the new map, so old code met a new map file.
- Every module is now loaded through an import map with `?v=N` on every file, so a new version always fetches all-new code. `node tools/bump-version.mjs vN` updates the version, labels and import maps in one step.
- If old cached code still meets a newer map, the game / editor reloads itself once with a fresh URL instead of showing the error.
- Smoke test checks every module is versioned and simulates a stale cache.

## v5 — Milestone 4: water, trees and roads
- Rivers hold water: the level is worked out from the river layer and the bank heights, so rivers follow the land. Drawn with a chunked water surface, shaded by depth. Rivers are mostly deep (impassable for mechs later), shallow at the edges.
- Flooding: a crater beside water that dips below its level fills (water pours over low lips in the blast area). Floods stay local, so one shell can't drain a river over a whole plain; a chain of craters floods one crater at a time.
- Trees: instanced low-poly conifers and broadleaf trees placed in forest areas (475 on the sample map). Blasts shatter nearby trees to stumps, knock others flat away from the blast and can set them alight. Fires spread slowly to neighbours, burn out to stumps and scorch the ground. Hooks ready for Titans crushing trees and for forest cover.
- Map format v2 stores the tree list (v1 maps are upgraded by planting trees in their forest areas). Imported rivers are carved with steeper banks so they run nearly full.
- Editor tools: **River** (draw a channel that fills with water), **Road** (flatten and paint), **Forest** (spray trees), **Tree** (tap one, or drag a row), **Erase** (trees, water, roads). All undoable; tool panel is now two columns.
- Save / Test serialise faster (layers compressed in parallel, one serialisation for Test).
- Debug overlay shows water triangles and tree counts.
- Tests: `tests/world-unit.mjs`, `tests/world.mjs`.

## v4 — Milestone 3: map import and editor (part 1)
- Map files: one JSON per map (`maps/*.json`, listed in `maps/index.json`) with versioned format and gzipped height / ground / feature layers (~220 KB). Matches never modify the file.
- Image import (height map + feature map, see `maps/README.md`): rivers carve channels (and keep flowing under road crossings), roads flatten and paint, forests / building areas are recorded (shown as ground tints until trees and buildings arrive), capture points and HQs are found from coloured dots and squares, HQ pads are flattened.
- Sample map "River Crossing" built from `maps/sample-height.png` + `maps/sample-features.png`; the game now opens it by default (`?map=<id>` picks another).
- Map editor (`editor.html`): Raise / Lower / Flatten / Smooth brushes with size and strength; Player HQ / Enemy HQ / Capture point tools; undo / redo (also Ctrl/Cmd+Z); New, Open (built-in or from file), Import images, Save (download), rename; autosave; **Test ▶** opens the current map in the game and **◀ Editor** comes back.
- Editor touch: one finger paints, two fingers pan / pinch / rotate. Mouse: left paints, right or middle drag pans.
- Game: HQ and capture-point markers, an Editor button, the map name, a loading message and readable load errors. The map edge has an earth wall so hills at the border don't float.
- Tests: `tests/maps-unit.mjs`, `tests/editor-unit.mjs`, `tests/editor.mjs`.

## v3 — Milestone 2: deformable terrain
- Height grid terrain: 256 x 256 world units, 512 x 512 cells (0.5 units each), drawn as 64 chunks. Only chunks touched by damage are rebuilt, at most 4 per frame, reusing their buffers.
- Placeholder test landscape (until map import): rolling hills, a mountain (NE) with a snowy peak, a long ridge (NW), a dry riverbed and a road.
- Craters with a raised rim, sized per weapon (MG / Cannon / Shell). Repeated hits wear down peaks and ridges; material slides when a slope gets too steep; nothing digs below bedrock; the map edge can't be holed.
- Surface wear and a permanent damage map: grass churns to dirt, then torn earth; blasts leave scorch marks; craters break the road.
- Test-fire toolbar: tap the ground to fire the selected weapon, Barrage drops 24 shells around the view centre, Reset restores the map. Keys: 1/2/3 select, B barrage.
- Pooled explosion effects (flash, smoke, debris).
- Camera: two-finger twist rotates (Q/E on keyboard), follows the ground height, never dips into hills.
- Tests: `node tests/terrain-unit.mjs` (numerical crater/erosion/bedrock/slope/wear checks) and `node tests/terrain.mjs` (browser: chunk rebuilds, seams, tap-to-fire, buttons).

## v2 — Milestone 1: project setup
- New game entry `index.html` loading plain ES modules from `src/`; three.js r170 vendored in `lib/` (no CDN).
- Placeholder scene (flat ground, markers) with one shadow-casting sun whose shadow area follows the camera.
- RTS camera: one-finger drag pans (ground stays under the finger), pinch zooms; mouse drag/wheel and WASD/arrows/+/- on desktop.
- Debug overlay (fps, frame time, draw calls, triangles) toggled by the **FPS** button or the ` key.
- Version label bottom-right; turns red with a "stale cache" note if the page and the JS come from different builds.
- Add to Home Screen support: web app manifest, icons, full-screen meta tags. Page zoom, scroll and long-press callouts blocked.
- Errors during load are shown on screen.
- Test hook `window.__game` (pause, step, render, stats) and headless test harness: `node tests/smoke.mjs`.

## prototype v1
- Single-file three.js prototype (`prototype/index.html`): Scout/Assault/Titan mechs with walking legs and independent torso aiming, HQ production, 5 capture points, enemy AI waves, touch + mouse controls, minimap. Flat terrain only — reference for the real build described in CLAUDE.md.
