# Mech RTS — Design Document

Working title: **Mech RTS** (final name TBD).

This file is read by Claude at the start of every session. It describes what we are building, how it is built, and how work is done on this project. Keep it up to date when decisions change.

---

## 1. Vision

A real-time strategy game where squads of mechs fight across **hand-designed, fully destructible 3D landscapes**. Mountains, rivers, forests, roads and buildings all take damage. Over the course of a battle the map is ground down, bit by bit, from a living landscape into a cratered, burned, rubble-strewn wasteland. The changing terrain is the core of the game: cover disappears, new paths open, rivers flood craters and bridges fall.

Built with **three.js**, played in **Safari on iPad** (touch first), with mouse and keyboard also supported.

---

## 2. About the developer and how to work

- The developer (David) builds and tests on an **iPad**. He tests every build in Safari and gives specific, concrete feedback from actually playing.
- He describes himself as a **novice with command-line tools**. Any setup step he has to do himself (GitHub, Pages, settings) must be given as **exact, numbered, step-by-step instructions** with no assumed knowledge.
- **Never claim a fix works without verifying it.** Verify with a test script, numerical checks or a headless runtime simulation (see §11) before reporting something as done. Say plainly what was and wasn't verified, especially anything that can only be checked on a real iPad (touch feel, performance).
- Keep a visible **version label** in the game UI (e.g. `v12`) and bump it with every change, so David can confirm Safari isn't showing a cached build. It is always in the **bottom right corner, on every screen** (game and editor), above everything (`#ver` in style.css, z-index 100000, `pointer-events:none`); tests/version-label.mjs checks each screen.
  Bump with `node tools/bump-version.mjs vN`: it also versions every module URL in the import maps, which is what stops Safari mixing cached old modules with new ones. Never add a module without re-running it (the smoke test checks).
- Add a short entry to `CHANGELOG.md` for every version.

---

## 3. Platform and technical constraints

- **Target:** Safari on iPad, hosted on **GitHub Pages**. Every screen gets the compact UI (`body.compact` in index.html / editor.html). Phones get **Mobile Mode** on top of it: smaller still (`body.mobile`), on by default on phone-sized screens; `tests/mobile.mjs` checks nothing overlaps in landscape or portrait. It must run from the Pages URL with no server-side code.
- **No build step.** Plain ES modules loaded by the browser. three.js is loaded through an `importmap`. Prefer a **vendored copy** of three.js in `lib/` so the game doesn't depend on a CDN.
- ES modules don't load from `file://` in Safari, so testing always happens through Pages (or a local server in headless tests).
- Safari on iPad blocks the Fullscreen API in normal tabs. Support **Add to Home Screen** (web app manifest plus `apple-mobile-web-app-capable`) for full-screen play.
- On-screen errors (`ui/page.js`, `#fatal`: there is no console on the iPad) skip the browser's harmless "ResizeObserver loop ..." notice (v98); ResizeObserver callbacks defer their layout changes to the next frame (`requestAnimationFrame`), so they don't cause it. tests/resize-notice.mjs.
- Prevent page zoom, scrolling and long-press callouts during play (`touch-action: none`, block `gesturestart`). Menus and lists that may not fit a phone get the `.scroll` class (style.css): `page.js` lets touches through on them (and on anything that really scrolls), so they scroll with a finger.
- **Performance is the main constraint.** Design every system to fit the budget in §10.

---

## 4. Code structure

```
index.html            game entry (importmap, canvas, HUD)
editor.html           map editor entry
style.css             styles shared by both pages
lib/three.module.js   vendored three.js
src/
  main.js             game bootstrap and loop
  view.js             renderer, scene, lights, camera and terrain shared by game and editor
  config.js           tunable numbers (unit stats, damage, costs)
  version.js          version label (bump every change)
  terrain/
    heightfield.js    height grid data, sampling, deformation
    chunks.js         chunked terrain meshes, rebuild of dirty chunks; grass photo tiles in the shader (assets/grass.jpg, tools/make-grass.mjs; the Moonscape's assets/moon.jpg and the Desert's assets/desert.jpg, tools/make-moon.mjs, setGround); cliff rock photo tiles on cliff faces (assets/cliff.jpg, tools/make-cliff.mjs)
    surface.js        surface paint layers (grass/dirt/scorch/road)
    roads.js          road classes, edge distance, centrelines and ditches from the painted road (no three.js)
    roadview.js       road centre markings: dashed lines drawn on a map-wide texture the terrain shader reads
    water.js          rivers, water level, flooding; on the Moonscape (v96) dry canyons: no water, Water.crossing for bridges
    watermesh.js      chunked water surface
  world/
    forest.js         tree data, placement, damage states, fire (no three.js)
    trees.js          instanced tree rendering: six kinds (pine, spruce, fir, oak, birch, bush), canvas-drawn leaf / needle / bark textures
    markers.js        HQ (David's model, assets/hq.gltf) and capture-point markers
    hqview.js         the HQ's paint (shader: armour, windows, door, markings, pad) and extra parts (pipes, roof units)
    buildingpaint.js  the same paint for the Mech Lab and Barracks (instanced; layout in MODELS[..].paint)
    buildings.js      modular destructible buildings, bridges and rubble (no three.js)
    infrastructure.js spaceport blueprints: large pad, gantry, fuel depot, cargo, mast, radar, generator; spacecraft (no three.js)
    farms.js          farm blueprints: fields (wheat, corn, vegetables, orchard, vineyard, greenhouses, hydroponics, farmland) and farmyards (barn, silos, paddock) (no three.js)
    buildingview.js   instanced building rendering (worn paint, blast marks, holes and framework in its shader)
    shapes.js         unit shapes for building pieces and the HQ (sloped panel, roof slab, buttress, ...)
    construction.js   Builders' jobs: walls, auto turrets, trenches, foxholes, Mech Labs, Barracks; sandbags (no three.js)
    sandbagview.js    instanced sandbags along trenches and round foxholes
    fogview.js        fog of war drawing: a fog texture every material samples
    decals.js         crater, scorch, forest scorch and rubble pictures (assets/craters.png, scorch.png, forest-scorch.png, rubble.png; tools/make-craters.mjs, make-scorch.mjs, make-forest-scorch.mjs, make-rubble.mjs) baked into a ground texture; every stamp logged for saves
    props.js          rocks, debris, wrecks
    rocks.js          boulders placed from the ground: outcrops, scree under cliffs, lone field boulders (no three.js)
    rockview.js       instanced boulders (one InstancedMesh, canvas rock texture; v108: a jittered dodecahedron, 29 triangles)
    roadside.js       fences and barriers along the roads: guardrails, wooden and wire fences, concrete blocks (no three.js)
    roadsideview.js   instanced roadside and yard fences (billboards: one textured upright panel per section, v107), hedges, stone walls, blocks and sheds; knocked down by blasts
    yards.js          yards round houses: fence kind, gate toward the road, shed at the back; wire round factories (no three.js)
  nav/
    navgrid.js        walkability/cost grid, updated as terrain changes
    pathfinding.js    A* and/or flow fields
  units/
    movers.js         path following, re-planning, unsticking, separation (no three.js)
    units.js          mechs: orders, targeting, facing, firing (weapon by weapon), wrecks (no three.js; stats in config.js)
    dugin.js          snapping into foxholes and trenches (v85): dugPlaces (foxhole middles, spaced trench places from surface.features), snapPlaces (no three.js)
    names.js          unit names and portraits (v83): nameUnit (random portrait, unique per side till all 100 are used; a first name matching its gender, FEMALE_PORTRAITS; a surname), portraitStyle (no three.js)
    weapons.js        weapons and loadouts: checkLoadout / setLoadout / arm, rank on weapons, Infantry crews (usable), reach and DPS summaries (no three.js)
    variants.js       each side's unit variants (Mech Lab / Barracks designs): addVariant, keys 'base:letter:side' in UNIT_TYPES (no three.js)
    mech.js           instanced mech models, walk animation, selection rings, health bars, tracers
    mediummech.js     the Medium Mech's model (assets/medium-mech.gltf): instanced parts, digitigrade walk, painted look
    infantry.js       where each soldier of an Infantry squad stands, who carries which weapon (soldierWeapons) and its muzzle (INF_MUZZLE) (no three.js)
    infantryview.js   instanced Infantry soldiers (assets/infantry.gltf: soldier parts plus separate weapon models on Attach_Point_Soldier, v90; Flamethrower = LMG + flame), walk, bodies, outlines inside buildings
    artilleryview.js  the Artillery's model (assets/artillery.gltf): Travel / Deployed parts, animated between, turret turn
    mounts.js         weapon models on attach points: MOUNT_MODELS, WEAPON_MODELS (assets/weapons.gltf), mountPlace / mountPoint / mountMuzzle, mountCount (no three.js)
    milpaint.js       military paint (camo, worn edges, team marks seen from above) for every vehicle (v79): militaryMaterial, milMesh, milState, milMarks
    weaponview.js     instanced weapon models on a vehicle's attach points (WeaponMounts; used by modelview.js and mediummech.js)
    modelview.js      glTF models with named parts (Light, Heavy and Assault Mechs, turret, Mech Lab, Barracks, HQ: assets/*.gltf): instanced parts, walk, torso turn; loadGltf / modelGeometries
  combat/
    projectiles.js    bullets, cannon rounds and arcing shells (no three.js)
    los.js            line of sight (terrain, walls and smoke), cover (forest, rubble, walls)
    smoke.js          smoke screens from Artillery smoke shells: clouds that block sight (no three.js)
    damage.js         single entry point for all damage to units and terrain
    effects.js        explosions, smoke, fire, sparks (pooled)
  game/match.js       credits, income, HQ build queues, capture points, win/lose (no three.js)
  game/vision.js      fog of war: who sees whom (line of sight), seen/explored ground grid (no three.js)
  game/research.js    Research Lab upgrades (v86): each side's research, researchedType (unit stats with it), save / load (no three.js)
  game/savegame.js    save the whole battle to a JSON file and load it back (Pause menu; loading reloads the page with ?resume)
  ai/enemy.js         enemy AI: build mix, waves at capture points and the HQ, base defence (no three.js)
  ui/camera.js        RTS camera and touch/mouse gestures
  ui/command.js       selection (tap, double tap, box drag) and orders
  ui/hud.js           match HUD: resources, build buttons, banners, start and end screens (the end screen's one button, Main Menu, goes to the title screen, v103)
  ui/minimap.js       minimap from the live terrain, tap to jump
  ui/mobile.js        Mobile Mode toggle, game and editor (compact UI for phones; CSS under body.mobile in each page)
  ui/stats.js         Dev: edit every unit's and weapon's stats and the loadouts live (saved on the device)
  ui/help.js          "How combat works" reference page (Instructions), written from the live numbers
  ui/console.js       command console (v80; every game since v82): bottom panel, minimap | 3x4 command grid | context area
  ui/context.js       the console's context area (v81): selected units' panels (and Engineers' build items, v84), or a tapped Mech Lab / Barracks / HQ's build buttons and Lab button
  ui/thumbs.js        unit pictures (v81): each type / variant drawn once from its model (an off-screen MechView) into a data URL
  ui/groups.js        unit groups: five slots down the right side (placed in the free gap), kept in saved games
  ui/workshop.js      the Mech Lab / Barracks menu: design variants (loadout, armour), Add Variant
  ui/spawner.js       the Testing Area's Spawn menu (v88): any unit or building, either side, at once; AI / fog toggles
  maps/
    loader.js         loads map files (maps/, uploaded file, editor hand-off), decodes images
    imageimport.js    image import format (§7.1)
    format.js         map file schema and versioning
    library.js        maps saved on this device (IndexedDB), listed under New Game
    random.js         random map (editor New -> Random terrain): hills, mountains, cliffs, forests, HQs, capture points; checked crossable
    layout.js         Random layout (editor New): random terrain plus rivers, lakes, roads, bridges, towns, farms, industry, a spaceport (a hook into randomMap; no three.js)
editor/
  editor.js, history.js, tools/*.js
maps/                 map files (*.json), index.json listing them, and source images
tools/                scripts that generate files (e.g. the sample map)
tests/                headless test scripts (see §11)
```

The game opens on a black title screen (main menu):
- **New Game**: a map list (maps saved in this browser, then the built-in ones) plus **Load Map** (a map file from the device), then which of its two HQs is yours.
- **Random Map** (v104, `#btnRandomMap` at the top of New Game's map list, then `#randomSizes`: Small / Medium / Large / Long): `?map=@random&size=<s>&seed=<n>` (`loadChosenMap` in main.js): a random tile set (seeded) and `randomLayout(seed, 'Random map', size, width)`, `meta.randomMap` = the size; then the HQ choice as usual. **Long** (`LONG_MAP` in config.js: 512 long, 256 wide): a 512 square grid of which only a strip `width` wide (x) down the middle is played: `hf.hx` (half the width played, `Heightfield.setWidth`, from `meta.width` in the map file, so saved games keep it; `inPlay`), the live binding `MAP_W` (`setMapSize(size, width)`). Off the strip: the generator leaves flat empty ground (random.js `attempt(.., width)`: HQs always at the z ends, everything placed by `hx`; layout.js routes roads inside it), the nav grid blocks it (counted as cliff), terrain chunks there are hidden and never rebuilt (`chunk.off`), no skirt, the outside planes start at `hx` (`makeOutside`), the camera clamps x to it (`rts.mapW`), the minimap draws it black, building sites and the AI's spots keep inside (`MAP_W`). The editor never makes one. tests/longmap-unit.mjs, randommap.mjs.
- **Continue Game**: the game left with Main Menu, kept in the browser (IndexedDB key `continue`, `?continue`); greyed out when there is none, cleared when a match ends.
- **Load Game**: a saved game file (`?resume`).
- **Map Editor**: opens `editor.html?pick`, which first asks for a map (saved in the browser, built-in, or a map file), or New Map (v96, `#btnOpenNew`: the New dialog).
- **Instructions** (with How combat works).
- **Testing Area** (v77, `?map=@testarea`): the same game on a plain flat map (v88: `blankMap('Testing Area', 256)`, HQs at (0, ±90), three capture points across the middle; before that a random map), for trying things out before they go into the real game; enemy AI (`game.aiOff`) and fog start off; a **Spawn** menu (v88, `ui/spawner.js`, `#btnSpawnMenu` / `#spawner`, `__game.spawner`): every unit, the side's variants and every structure, Yours / Enemy, armed with a tap then put down finished where the ground is tapped (`commander.spawnTap`), plus Enemy AI / Fog toggles and power to the full; the version label adds "· Testing Area" and `body.testarea` is set. Tried there first, then made the game's look in v79 (main.js always passes `military: true`): every vehicle in military paint (v78; `MechView(..., {military})` -> `ModelView` / `MediumMechView` / `ArtilleryView` opts.military; `MODELS[..].military`, `MILITARY` in mediummech.js, `ARTILLERY.military`: part kinds CAMO / FRAME / DARK and team marks per part (`milMarks` spec: ring, roundel, spine, twin, cap), placed clear of the weapons so the side shows from above; `milMesh` / `milState`; the Engineer's boxes khaki with team-coloured top; `units/milpaint.js`: camo, panel lines, edge wear from per-triangle edge data `edgeData`, grime, team rings, a roundel with a star on each shoulder pad top and a stripe down the head, seen from above; aState team / wreck / flash). tests/testarea.mjs.
- **Command console** (v80-81 in the Testing Area, every game since v82, `body.cui`; `ui/console.js` `buildConsole`, CSS `#console` in index.html): one military-metal panel along the bottom (canvas-drawn worn-metal texture `--metal`, riveted plates, recessed bays). The minimap is moved into its left bay with Pause / Ranges / Nav / FPS on tabs above (`#conTabs`); the order buttons are moved into a 3 x 4 grid (`#cmdGrid`, `COMMANDS`; hidden ones take no cell, so the rest pack up; empty slots drawn behind); `#ctxArea` is the context area (v81, `ui/context.js` `ContextArea`, `__game.console`): selected units get a panel each (`.upanel`: portrait; unit picture; type; rank (kills), rank 0 shown as Recruit; name; and (v87, `_status`) the on-screen status bar `.st`: rank chevrons, health in mech.js's colours, D / C / H, weapon / variant / equipment letters, Ambush A), two rows flowing right, scrolling sideways; tap one to select it. A tap on your finished Mech Lab / Barracks / HQ (`commander.prodTypes`, `onWorkshop` -> `showProducer`; it no longer opens the designer) shows that building's build buttons (the HUD's own cards, moved here from `#build`, which is hidden, filtered by `PRODUCER`, each with its picture) and, for the Mech Lab / Barracks, a Lab button that opens the designer (ui/workshop.js); a tap on nothing with nothing selected (`commander.onEmpty`) clears it. With Engineers selected (v84; `ContextArea.setBuild('eng' | 'dig' | null)` from main.js `updateBuildPanel`), their build items follow the unit panels in a new column (`.bitem`, Repair and Demolish first (v89), then `BUILD_ORDER`: Mech Lab, Barracks, Research Lab (v86), Turret, Trench, Wall, Foxhole, FOB; diggers only Trench and Foxhole): the old `#buildpanel` buttons moved here (it is hidden), kept in `#ctxBuildHold` when not shown. Build items and the producers' unit cards are grey plates (`--metalGrey`) with a picture, cost and build time (`⏱`: `BUILD[..].work` / `UNIT_TYPES[..].build`). Pictures: `ui/thumbs.js` `Thumbs` draws each type / variant once (and the build items, keys `b:turret` etc.: structure models, and for wall / trench / foxhole a little scene of wall segments, ground and sandbags) (one a frame, after the models load) with a second MechView in its own scene into a render target (fog off), read back into a data URL. `#selinfo` is hidden there (the panels show it). `--conH` / `--tabsR` keep the rest of the HUD clear (Dev's `#fire` beside the tabs). Built in stages from David's sketch in the Testing Area, then made the game's HUD in v82 (the old order bar, left build column, top-right Pause / Ranges / Nav / FPS and floating minimap are gone from a match). tests/console.mjs (iPad and phone).
- **Names and portraits** (v83, `units/names.js`): every unit (`Units.spawn`) gets `u.portrait` (0-99, one of David's 100 faces in `assets/portraits.jpg`, a 10 x 10 sheet cut from `assets/portraits-source.png` by `tools/make-portraits.py`) and `u.name` (first name + surname from David's list; a woman's first name for the portraits in `FEMALE_PORTRAITS`, judged by eye). An Infantry squad's are its commander's. Saved in games.
- **Unit Stats**: the Dev stats list (`ui/stats.js`), which also shows each unit's damage per second (DPS, worked out from Damage / Fire every).

`index.html?sandbox` is the combat sandbox (no AI, test tools showing), which most browser tests use. The Pause button (on the console's tabs) opens Resume / Save (download the game) / Main Menu (keep the game for Continue Game, then the title screen). The editor's Main Menu button saves the map to the game (library) and goes to the title screen. A saved game is one JSON file (`game/savegame.js`); add any new piece of game state to it. Tests start a match with `newGame(page)` (tests/harness.mjs). The FPS overlay (`ui/debug.js`) sits top middle, below whatever bars are there, above the rest of the UI.

Keep files focused. **All damage**, to units or to the world, goes through `combat/damage.js`, so terrain destruction stays consistent.

---

## 5. Terrain system

### 5.1 Heightfield
- The terrain is a **height grid** (for example 512 × 512 samples over the map area; resolution is tunable).
- It is drawn as **chunks** (for example 32 × 32 samples each). Deformation marks chunks as dirty, and only dirty chunks are rebuilt, at most a few per frame.
- **Detail by distance** (v108, `TERRAIN_LOD` / `gridIndex` / `TerrainMesh.lod(camera)` in chunks.js, called from view.js `update`): every chunk keeps all its vertices, but is drawn with one of three shared index buffers: full, every 2nd or every 4th vertex inside, its edges always at full detail and zipped to the coarse inside, so chunks at different detail meet without cracks. A chunk goes coarser only while the height it would lose (`c.err`, worked out on each rebuild by `_lodError`) is under `tol` (0.0025) x its distance from the camera, and never within `near` (40). `terrain.fullDetail = true` turns it off.
- Every system (units, projectiles, trees, buildings, water) samples height through one function: `heightAt(x, z)`.

### 5.2 Destruction
- Explosions dig **craters** by lowering height in a radius, with a raised rim. The size scales with the weapon. Craters are shallow (a shell digs about 0.8), and in a match the ground never goes more than `TERRAIN.maxDig` (1.5) below where it began.
- Each cannon or shell crater also stamps one of six crater pictures (random, at a random angle) into a ground texture over the whole map, so the art stays where it hit. Only `DECALS.craterChance` (0.5, v94) of blasts get the crater picture; every one gets a scorch mark: one of David's ten scorch marks (v92, `assets/scorch.png` cut from `assets/scorch-source.png` by `tools/make-scorch.mjs`; `Decals.scorch`, `DECALS.scorchScale`), a little wider; a Flamethrower hit leaves one alone (`scorchFrom`, `scorchBurn`). Among trees, standing or felled (any tree in the forest list within `forestNear` x its size, at least `forestMin`: `Damage._scorch`), a forest scorch mark instead (v93, `Decals.forestScorch`, log 'f'; `assets/forest-scorch.png` from `forest-scorch-source.png` by `tools/make-forest-scorch.mjs`): charred branches in the burn. Stamps that come before their picture sheet has loaded wait in one queue, so a crater always lies over its scorch. tests/scorch.mjs.
- Repeated hits **erode** mountains and ridges, so sustained artillery can wear a ridge down.
- Clamp deformation so the terrain stays sane: a minimum height (bedrock) and a maximum slope created per hit.

### 5.3 Surface wear
- A **surface layer** records what the ground looks like: grass, dirt, mud, road, scorched or rubble.
- Damage pushes the surface toward wasteland: grass, then dirt, then scorched and cratered.
- A cumulative **damage map** is stored, so the landscape visibly degrades over the battle and never fully heals.
- Embers from blasts (`Damage._embers`) land round them and leave grey ash (`surface.char`).
- Road edges blend into the land (`Surface.roadWeight`): a ragged fade with a dusty verge.
- **Grass** is drawn from David's photo tiles (`assets/grass.jpg`, 10 tiles): a random tile per `GRASS.cell` (10) unit cell, four half-cell-offset grids blended so tiles fade into each other. `Surface.colorAt` gives each vertex how much plain grass shows (`out[3]`, the `aGrass` attribute); roads, biomes, wear, scorch, cliffs etc. reduce it. Decals draw over it.
- **Biomes** painted over the grass in the editor: desert, rocky, industrial (`SURFACE.DESERT/ROCKY/INDUSTRIAL`, edges blended by `Surface.biomeWeights`). For now they only change the look.
- **Natural ground** (v69, `GROUND` in surface.js): bare earth patches with mud spots in the grass (noise, `bareFrom`); walkable rock on steep slopes (0.4 to 0.85) and in noise-placed outcrop patches (`Surface.rockWeight`, `out[4]`, the `aRock` attribute, drawn with the cliff photos tinted warm); patchy snow on high ground (`snowFrom` 27). Boulders (`world/rocks.js`, `rockview.js`) lie on the outcrops, as scree at the foot of cliffs and now and then alone in a field; they follow from the ground alone (nothing new in map files), are scenery only (no obstacle or cover), and are placed again after edits in the editor.

### 5.6 Tile sets (v96)
- A map has a **tile set** (`map.meta.tileset`, kept in map files and saved games; old maps 'farm'): `TILESETS` in config.js, a live binding `TILESET` / `tileset()` set by `setTileset` with `setMapSize` (view.setMap, main.js). The editor's New dialog asks for it first (`#newTileset`); a different tile set replaces the map outright (no undo).
- **Country Farmland** (`farm`): everything as described elsewhere.
- **Moonscape** (`moon`): plain ground drawn with David's moon tiles (`assets/moon.jpg`, made by `tools/make-moon.mjs` from `assets/moon-source.png`; `setGround` in chunks.js swaps the texture) and the whole ground in greys (`groundGrey` in the terrain shader, after the decals; the minimap too). No trees (random maps grow no forests; the Forest and Tree tools hidden), no farms (Farms menu hidden, none in random layouts), no hedges in yards (`YARDS.dryKinds`). Rivers are **Canyons**: the WATER feature bit stays (roads, bridges and the editor use it) but holds no water (`Water.rebuild` makes no levels; `Water.crossing` is what a bridge spans: water, or a canyon), carved `canyonDepth` (6) deep; their walls may be cliffs (no `clearWater` round them: `wetBit` in surface.js) and their floors look like any ground. Random layouts make canyons and dry basins. tests/moonscape-unit.mjs, moonscape.mjs.
- **Desert** (`desert`, v102): David's desert tiles (`assets/desert.jpg`, made by `node tools/make-moon.mjs desert` from `assets/desert-source.png`). The Moonscape's rules (no trees, farms or hedges; dry canyons `canyonDepth` 6), but in its own colours (`grey` false), no snow (`snow` false, `Surface.colorAt`), plain ground's vertex colours sand where the tiles fade (`ground2`, else the grass greens), minimap plain ground `plain` (sand). tests/moonscape-unit.mjs (both tile sets), desert.mjs.

### 5.5 Cliffs
- Ground steeper than `CLIFF.slope` (0.85) is a **cliff** (`surface.cliff`). It is drawn as grey rock and is impassable for every unit (nav grid). Grey means cliff and nothing else: steep ground short of a cliff is drawn as bare earth or warm brown rock (walkable).
- River banks and road sides never become cliffs (`CLIFF.clearWater`, `clearRoad`).
- In the editor, cliffs follow every edit (`createView(..., {liveCliffs: true})`). In a match they are found once at the start and then locked: craters make no new ones, and a cliff blasted below `CLIFF.keep` stops being one. They are saved with the game.
- **Sharp edges** (v64, `CLIFF_EDGE`, `Surface.sharpen` / `sharpenCliffs`): in the editor, when a Raise or Lower stroke ends (`commitStroke`), the steep bands round the cliffs it touched (slope >= `gentle`, a band holding a cliff) are squeezed into a face about `face` (0.75) units wide, with a level top and a level foot: a raised mound becomes a flat-topped mesa with sheer sides (as near vertical as the 0.5-unit grid allows). Distance fields from each band's top edge (or its highest point) and foot, smoothed, keep neighbouring samples in step, and a final pass removes lone spikes. Idempotent (sharp bands are skipped). Loading a map (`findCliffs`) never reshapes it, a match never does, and the stroke's undo record covers everything that changed. Water banks and roads are left alone.
- **Outside the map** is black (v73, `makeOutside` in view.js), in the game and the editor.
- **Look:** cliff faces are drawn with David's four rock photos (`assets/cliff.jpg`, 2x2 atlas made by `tools/make-cliff.mjs` from `assets/cliff-source.png`), a random tile per 9 × 6-unit cell, projected triplanar onto the face, edges blended like the grass (per-vertex `aCliff`). Off on software renderers (tests force it with `?grass=1`).

### 5.4 Water and rivers
- Rivers are carved channels with a water surface at a set level.
- **Water is flat** (v72, `Water.rebuild`): each body of water (connected water samples: a river or a lake) has one level, a low percentile (`WATER.bodyLevel`, 0.1) of its bank-based levels minus `freeboard`; different bodies can sit at different heights. Where a carved bed rises above its body's level, that stretch is dry.
- **Craters next to water flood**: if a crater connects to water and sits below the water level, it fills. Floods never reach more than `WATER.fromRiver` (6 units) from the map's own water, so they can't creep across the map.
- Water affects movement: shallow water is slow and deep water is impassable for mechs.

---

## 6. World objects

### 6.1 Trees and forests
- Drawn with **InstancedMesh** to allow thousands of trees.
- **Look** (v68, `trees.js`): six kinds, `TREE_KINDS` (conifers: tall pine, spruce, young fir; broadleaf: oak, birch, bush), picked per tree from its position by `treeLook` (also size, height, spread, lean and shade), so map files keep only conifer / broadleaf (`t`). Foliage and wood are textured with tiling leaf, needle, bark and birch-bark pictures drawn on canvases at start-up (box-mapped in world units); each kind is one InstancedMesh with two groups (wood, foliage), so two draw calls. About 40-225 triangles a tree (v108: only the oak's and birch's main crown clump is a finer icosahedron). Instances are packed (v108, `TreeView._put`, `slotOf` / `owner`): a tree body only while it isn't a stump, a stump or snag only once the tree is down.
- Damage states: standing → knocked flat → burning → stump/ash. About a third of trees (`FOREST.snagChance`, fixed per tree: `isSnag`) are left by blasts as a **snag**: a bare charred trunk still standing (a STUMP with `snag`, no obstacle or cover; a close hit breaks it down).
- Large mechs (Titans) flatten trees by walking through them.
- Forests give **cover** (concealment and/or reduced accuracy against units inside).

### 6.2 Buildings
- Built from **modular pieces** (walls, floors, roofs) so they break apart in stages, not all at once.
- Damage states: intact → damaged (holes, missing sections) → ruin → rubble pile.
- Each piece has its own three stages: blast marks where hit → broken (below half strength: a jagged hole showing its framework) → blown away. Chips pile up at the foot of a wall as it is hit.
- Look: simple sci-fi structures (sloped armour panels, chamfered corners, buttresses, flat sloped roofs; no pitched roofs). Shapes are in `world/shapes.js`.
- **Worn paint** (v105, the mechs' look, `patchPieces` in buildingview.js, MeshStandardMaterial, noise from milpaint.js `NOISE`): every piece keeps its own colour, worked over in the shader by its material (`paintClass(p)` -> per-instance `aPaint` = class, ground height under it, a seed per building). Metal (0): faded mottled paint, grime and rust streaks running down from the tops, dirt on roofs, mud splashed up near the ground, paint chipped off the edges to bare steel (edge distance from the piece's own box: `(0.5 - |unit pos|) * scale`, on the face's two other axes), scratches, rougher / shinier where worn. Concrete and stone (1: floor, deck, pillar and the concrete / stone / pad colours): grain, pits, streaks, damp patches, lighter chipped edges, stained tops. Glass (2): dark and shiny, dusty. Lights (3): as they are. Crops, animals, bales and the like (4): plain. Painted markings (5, role `mark`): faded, worn through. Mech Lab, Barracks, HQ and FOB keep their own paint (buildingpaint.js, hqview.js). **Structural detail** (v106), drawn on each face in its own coordinates (`fq`, `fs`: the face picked from the face normal), laid out by a per-piece seed (`aPaint.w`, `seed01`; round shapes -1 / hcyl -2 get hoops with rivets instead, `hoopDetail`; floors, decks, platforms etc. `FLATWORK` +10, so no roof furniture): metal walls (`wallDetail`) get rivets along the edges and one of ribbed cladding, a hatch (groove, hinges, handle, stencil band), pipe runs (`pipe`: lit, flanges, brackets, shadow), a louvred service box with a conduit, a row of slit windows, or an inset access panel; metal and concrete roofs (`roofDetail`) plates with seams and a vent, hatch or grilled unit, sometimes a pipe; concrete walls (`concreteDetail`) board marks, tie holes, expansion joints and a gun slit, pipe or vent; glass (`glassDetail`) framed panes with a sky glint, a few lit faintly. **Palette** (v106, `C` in buildings.js, exported): close greys, grey-greens and stone, a near trim, muted ochre / olive / khaki accents, dark smoked glass (`C.glass` 0x3c474c); infrastructure's WHITE / GLOW / FOIL muted. Alternative looks to follow.
- Rubble stays in the world as **cover and an obstacle**, and updates the nav grid. Rubble heap pictures are baked into the ground round damaged buildings.
- Walls: five segments of David's model (`assets/wall-segment.gltf`, kind `wallseg`), each in three damage stages (`wallStage`: intact, battered below 2/3, half height below 1/3; at half height it can be seen and shot over, `WALLSEG.lowTop`). `buildingview.js` keeps one mesh per stage.
- **Yards** (v71, `world/yards.js`, drawn with the roadside fences by `roadsideview.js`): every house on the map (`YARDS.houses`) gets a fenced yard (wooden rails, hedge or low stone wall, per house; white picket fences removed in v107), deeper behind, with a gate on the side facing the nearest road (the front pulled back off the road verge) and usually a garden shed in a back corner; factories get a wire fence. From the map's building list alone (nothing new in map files), the same every time; fences are cut by roads, water, cliffs, buildings and a neighbour's yard (neighbours share one fence). Scenery: no obstacle or cover; blasts knock fences and sheds down (as roadside fences). In the editor they follow the houses.
- **Multi-storey houses** (`storey2`–`storey5`, `storeyHouse` in buildings.js): the House carried up 2–5 storeys, walls battered (widest at the base). Pieces carry `storey`; `b.storeys` [{y0, h}]. When every structural wall of a storey is gone, `_settle` sets `b.collapsedAt` and destroys that storey and all above it; garrisoned Infantry on `u.floor >= collapsedAt` are killed (`crushed` event). Infantry climb with Up / Down (`Units.climb`, `u.floor`, saved), fire from that storey's windows (`windowY`) and see `INFANTRY.storeySight` (7%) further per storey (`sightOf`).
- Types: six houses (house, house2–6), factory, bunker, walls, bridges, and infrastructure: gas tanks (explode when destroyed: `explosive` pieces), crane, storage crates, wire fence, bio-dome, landing pad, farmland (`BUILDING_NAMES`). Bridges can be destroyed, which cuts the river crossing. High or see-through parts (crane jib, fence, crops) are `detail` pieces: they block neither sight nor movement. Farms: see below.
- **Farms** (`world/farms.js`, v76; `FARMS`, `FARM_FIELDS`, `FARM_YARDS`, `FARM_NAMES`): eleven kinds, each varied per spot by the building's rng (crop colours, bales, cows). Crops, fruit trees, fences, animals are `detail` (walked through, seen over, flattened by blasts); barns, sheds, silos, tanks and greenhouses are `structural`. The editor has a Farms menu with Random (`randfarm`). Random layout puts a field, a farmyard and a farmhouse (sometimes a second field) at each farm site. tests/farms-unit.mjs.
- **Spaceport** (`world/infrastructure.js`, v59): large landing pad, cargo gantry, refuelling depot, cargo terminal, servicing mast, radar station, power generator; and spacecraft (`SPACECRAFT`: shuttle, lander, freighter, rocket; nose at +x). A spacecraft tool on an empty pad (`landingpad`, `bigpad`) sets the ship on its deck (`def.y` = pad y + `PAD_TOP`; editor `padSpot`). Fuel tanks, the reactor core and ships' fuel sections are `explosive`. Pieces can be tilted (`rx`, `rz`, in the piece's frame) for braces and fins.

### 6.3 Roads
- Painted into the surface layer and slightly flattened into the terrain.
- Faster movement on intact road. Craters break the road and remove the bonus at that spot.
- **Classes** (v70, `terrain/roads.js`, `RoadField`, on `surface.roads`): worked out from the painted road alone (map files hold nothing new). `s` = signed distance to the road edge per sample (smoothed, so edges are rounder than the paint), `w` = the road's half width nearby; below `ROADS.track` (1.45) a **dirt track**, from `ROADS.main` (2.6) a **main road**, between them a **country road** (the editor's road tool at size 10 makes a main road; specks below `thin` are ignored). Centrelines (`lines`) come from a thinned road mask, spurs pruned, smoothed. In a match the field is fixed; in the editor it is worked out again after road edits (`view.refreshRoads`).
- **Look** (terrain shader, per-vertex `aRoad` = s, w, `Surface.roadLook`): tracks are earth with wheel ruts and grass up the middle; paved roads mottled asphalt with patches and cracks and a gravel shoulder; main roads have white edge lines; country and main roads dashed centre lines (`terrain/roadview.js`: drawn along the centrelines on a map-wide one-channel texture, stopping short of junctions). Damage and scorch wear all of it away.
- **Ditches** (`carveDitches`): shallow (0.35) ditches beside country and main roads, dug by the editor's road tool when a stroke ends (in the undo record) and by the image importer; never by water, on a hillside cutting or cliff-steep.
- **Fences and barriers** (`world/roadside.js`, drawn by `roadsideview.js`; since v107 crash barriers, wooden and wire fences and yard rails are billboards: one upright panel per section, two triangles, cut out of a canvas atlas by alphaTest and sheared so the posts stay upright): steel crash barriers on main roads where the ground drops away, near water, on bends and in the odd run; wooden post-and-rail fences beyond the ditches of country roads, in runs; wire fences along tracks; concrete blocks through industrial ground. Not on roads, water, building lots, forest or cliffs. Scenery (no obstacle or cover); a blast that moves or churns the ground under a section knocks it down, and placing skips churned ground, so a loaded game shows the same gaps.
- Bridges placed by the importer are as wide as their road (`width` in the bridge def, at least 5; kept in map files and when moved in the editor).

---

## 7. Maps

Every map is **unique and hand-designed**. There are two ways to make one, and they work together.

### 7.1 Image import (rough landscape)
Two PNG images of the same size (512 × 512 recommended):

**Height map**: greyscale. Black = lowest ground (riverbeds, valleys), white = highest (peaks), mid-grey = ordinary flat ground.

**Feature map**: flat colours, no blending or anti-aliasing (the importer snaps each pixel to the nearest key colour):

| Colour | Meaning |
|---|---|
| Blue | River / water |
| Dark green | Dense forest |
| Light green | Scattered trees |
| Grey | Road |
| Red | Building area (buildings get placed in the editor) |
| Yellow dot | Capture point |
| White square | Player HQ position |
| Black square | Enemy HQ position |
| Anything else | Open ground |

The importer turns these into a map file, which is then refined in the editor.

### 7.2 Map editor (detail)
A separate page (`editor.html`), designed for **touch on iPad**:
- **Terrain brushes:** raise, lower, flatten, smooth, with adjustable size and strength.
- **New:** a flat map, **Random terrain** (`maps/random.js`; v103: mountains are clusters of 3-7 peaks of their own heights and stretch, ridges winding spines with peaks, saddles and spurs, mesas ragged, cracked and sometimes stepped, all read at a noise-warped point and given crests and gullies by ridged noise (`ridged`), so no long plain shapes) or **Random layout** (v75, `maps/layout.js`, `randomLayout(seed, name, size)`: `randomMap` with a hook run before the cliffs and forests: river valleys and lakes, roads routed by A* on a 4-unit grid (main road HQ to HQ, country roads to points and towns, tracks to farms), towns of houses along them, farms, industry, a spaceport (Large always, Medium 60%), bio-domes, biomes, ditches and bridges; the crossability check counts bridge decks; `meta.layout` counts what was made; tests/layout-unit.mjs), in three sizes (v72, `MAP_SIZES` in config.js): Small 128, Medium 256 (the usual), Large 512 units across, cells always 0.5 apart (`blankMap(name, size)`, `randomMap(seed, name, size)`: point spacing scales with the size, the number of hills with the area). `MAP_SIZE` is a live binding set by `setMapSize` when a map is shown (`view.setMap`, main.js), so every module reads the current map's size; the crater and road-mark textures are capped at 2048 px (`DECALS.maxPx`, `ROAD_MARKS.maxPx`).
- **Biomes:** desert, rocky and industrial brushes, and Grass to paint them back.
- **Rivers and roads:** drawn as paths with a finger. Rivers carve their channel and roads flatten and paint the ground.
- **Forests:** density spray brush, single-tree placement and an eraser.
- **Buildings:** place from a palette, rotate and scale. **Random** at the top of Buildings, Infrastructure and Farms (tools `randbuilding`, `randinfra`, `randfarm`; `RANDOM_TOOLS` in editor.js): each tap places a different one at a random angle.
- **Spacecraft:** set down on landing pads (or anywhere on the ground).
- **Gameplay layer:** HQ positions, capture points, start positions.
- **Tool menu:** Select plus one button per category (`#tools .cat`); a category opens its tools in a submenu beside it (`#sub .grp`, `openCat` in editor.js); picking a tool or touching the map closes it. Tests pick tools with `tapTool(page, id)` (tests/harness.mjs).
- **Select tool** (internal id `arrow`): select a building, bridge, wall, tree, HQ or capture point; drag to move it, Delete to remove it.
- **Undo/redo.**
- **Test button:** jumps straight into a match on the current map.
- **Save/load:** Save to game (this browser's map library, `maps/library.js`; listed under New Game) or download a map file (to be committed to `maps/`); can import the two images from §7.1. Open lists the saved and built-in maps and takes a map file.
- **Main Menu:** saves the map to the game, then the title screen.

### 7.3 Map file
- One JSON file per map. The height grid, the per-sample layers (ground type, feature bits) and the tree list are embedded in it as gzipped, base64 blobs, so a map is a single file to save and move around on the iPad (~220 KB). It holds terrain, surface, water, trees, buildings, roads and gameplay markers.
- Built-in maps are listed in `maps/index.json`; the game loads `index.html?map=<id>` (default `sample`), or `?map=@saved:<id>` for a map saved to the game. New Game lets the player choose (`&start=1` skips the title).
- It includes a `formatVersion` field so older maps can be upgraded.
- **A match never modifies the map file.** Destruction happens on an in-memory copy.

---

## 8. Movement and pathfinding

- A **nav grid** sits over the map. Each cell gets a movement cost from slope, water depth, surface (road is faster), trees, rubble and buildings.
- When terrain or objects change, only the **affected cells** are updated.
- Paths use A* (or flow fields for large groups). Paths are recomputed when the cells they cross change.
- Unit size matters: Scouts can squeeze through gaps that Titans can't, and Titans can push through light forest.
- Slope limits per class are soft (a slow scramble). Cliffs (§5.5) and anything steeper than 1.9 block everyone. Crater walls never exceed 1.6, so craters can never trap a unit.
- A mover cuts a path corner short (`MOVE.waypointDist`) only if the straight line on to the next waypoint is passable (`Movers._cut`, v76); otherwise it walks right up to the corner (cutting it put units against a FOB's crates for good). tests/fob-unit.mjs checks Infantry never stick on a FOB.
- Units must never get stuck in new craters or rubble. This needs automated tests (§11). A mover that hasn't moved 1 unit in `MOVE.giveUpTime` (15 s) gives up (`m.gaveUp`), so orders built on it (`doneWith` in units.js) don't loop forever.
- **Cut-off goals and crowds** (v101, movers.js): a path that stops short of its goal (a bridge down, a pass flooded) counts as giving the goal up once the unit gets there or can get no nearer (`_arrive`, `_plan`; `m.lastReached` false), so an attack-move doesn't send it into the same dead end every second; such a path is planned again every `MOVE.retryEvery` (5) s while the ground changes. A unit that hasn't moved in `MOVE.jamTime` (3) s is neither pushed by others nor steered round them (`_jammed`), and one wedged at a cell centre with both axes blocked steps to the open neighbour nearest its goal. Engineers sent to repair something they can't reach try other sides, then give up after 6 tries (`u.repairFail`, construction.js).

---

## 9. Units, combat and AI

The single-file prototype v1 (`prototype/index.html`) contains a working version of the parts below. Reuse its ideas, but rebuild them on the new terrain.

- **Mech classes** (shown names; internal keys in brackets, kept so saved stats and tests still work)
  - **Weapons and loadouts** (v50; `WEAPONS` in config.js, `units/weapons.js`): units and weapons are separate. Each unit type has a `weaponRating` and a stock `loadout` (weapon ids); the weapons' `size`s add up to no more than the rating (Infantry: rating and loadout per soldier; each soldier fires it). Weapon `class` vehicle or infantry; they don't mix. Each unit carries `u.weapons` [{ id, w (with its rank), cool, salvo }] (saved), and each weapon fires on its own: its own cooldown, range and minimum range, arcing or direct, so a unit fires only the weapons that can reach its target. The unit's reach is its furthest weapon's, its minimum range its closest weapon's (`reach` / `minReach` / `anyIndirect`). Stock: Light 4 (2x 20mm Autocannon), Medium 6 (2x 40mm Cannon), Heavy 8 (75mm MLRS Rack), Assault 10 (2x 120mm Cannon), Artillery 12 (155mm Howitzer, `artilleryOnly`), Turret 6 (2x 30mm Autocannon, `turretOnly`; its loadout can't be edited), Infantry 5 (5 Assault Rifles); the HQ keeps its own gun (`hqgun`, internal). Also Pulse Laser (`hitscan`: hits at once, a green beam for `BEAM_TIME` 0.5 s), Rail Gun (blue streak, shockwave), and infantry LMG, HMG, Flamethrower (v91: a stream of fire from the muzzle out to its full range, `effects.flameJet`, leaving a fire on the ground where it hits for `FLAME_FIRE.secs` (9) s, main.js), AT Missile, Mortar (arcing fire over cover, at `COMBAT.mortarAngle` 60°). **Infantry**: the loadout is the squad's; a weapon of size n needs n soldiers (rating = squad size), the rest unarmed; soldiers fall smallest weapons first and a weapon with fewer soldiers left than its size can't fire (`usable`). Dev -> Stats has a Weapons table and a Loadouts editor for the stock loadouts (add / remove weapons that fit, Stock; remembered on the device, units on the map re-armed); `setLoadout(t, ids)` does the same in code. Animations by `proj`: mg small tracer, autocannon medium tracer with smoke, cannon large tracer with smoke, missile / atm rockets with smoke trails, shell large arcing tracer, rifle, laser beam, rail, flame, mortar.
  - **Equipment** (v74; WEAPONS entries with `equip`: 'etool' | 'sensor' | 'ecm'): goes in a loadout and takes weapon rating, but never fires (`_fireWeapons` skips it), takes no attach point (`gunCount`, no model in `weaponview.js`) and is left out of reach / DPS / range rings (`guns(u)`); `equipLast` keeps it after the weapons in `u.weapons`. Works only while carried (`hasEquip(u, kind)` = in `usable(u)`, so an Infantry squad needs `size` soldiers). **Entrenching Tools** (`etool`, Infantry 1, E): the squad digs Trenches and Foxholes (`Construction.canBuild` / `canDig`, `DIG_KINDS`; a "Dig" build panel, `#buildpanel.dig`, showing only those two; `commander.builders()` includes diggers, `engineers()` is for repair and demolish); it stops when it loses the tools or goes into a building. **Sensor Unit** (`sensor` Infantry 4, `vsensor` vehicles 3, S): sight x `SENSORS.sight` (1.5) in `Units.sightOf`, multiplied with the storey and foxhole bonuses; every enemy unit (not structures) within its carrier's stock sight (`stockSight`: unranked type's) is a **blip** for its side, line of sight or not (`e.blipBy[team]`, `SENSORS.blipTime`; `Units.blip`): a pulsing red ring on the ground (`mechView.blips`, `blipped`) and a hollow red circle on the minimap, never seen (`seenBy`) so never a target. **ECM** (`ecm`, vehicles 3, ECM): enemy sensors do nothing against the carrier (no bonus, no blip), and enemies see it at `SENSORS.ecmSight` (60%) of their sight (`sightOf(u, e)`). Vehicles show their equipment letters right of the health bar. The AI's random variants carry no equipment.
  - **Variants** (v52; `units/variants.js`, `ui/workshop.js`, `VARIANT` in config.js): tap your finished Mech Lab (the 4 mechs) or Barracks (the squad), then its Lab button in the console (v82), to design a variant: its own loadout, and for mechs up to 1 unit of armour traded for weapon rating either way (`armourHp` 75 strength per 1 rating). Add Variant makes one with its own build button, **named by its marks** (v88, `weaponIcons`, `T.marks`: each different weapon's `WEAPONS[..].icon`, in WEAPONS order (v97, `weaponMarks` / `markOf`: a weapon carried more than once shows it, a one-letter mark repeated, 'HH' for two Heavy Machine Guns, a longer one with a count, '2×AT', '2×20'; also by the health bar and on the unit panel, tests/marks.mjs): mechs' calibres 20 / 40 / 75 / 120, PL, RG, then equipment S / ECM; Infantry F, M, L, H, AT, E, S): 'Light Mech 20 PL', 'Infantry AT M'; the marks show right of the unit's health bar (`mech.js` W icons) and on its unit panel. No letters A, B... are shown any more. **No duplicates** (`sameAs`): a variant whose marks match another of the side's variants of that unit (armour doesn't count; since v97 the counts do, as they show in the marks), or a squad with no marks (the stock squad's look), isn't saved (`{ error, dup }`; the workshop says 'Not saved'); a loaded game keeps what it has. A variant is a unit type in UNIT_TYPES under 'base:letter:side' (the letter internal only; PRODUCER too); a unit of it has `type` = base (model), `vkey` and `variant`. They belong to one game: a new game starts with stock units only; both sides' are kept in saved games (and Continue). The enemy AI designs random ones at the start (`AI.variantChance`) and builds them (`AI.useVariant`).
  - **Light Mech** [scout]: fast, sight 50. David's model (`assets/light-mech.gltf`, `units/modelview.js`).
  - **Medium Mech** [medium]: between Light and Heavy. David's model (`assets/medium-mech.gltf`, drawn by `units/mediummech.js`): digitigrade legs, walk and crouch animated in code, colours and panel lines painted in the shader.
  - **Heavy Mech** [assault]: scale 1.84 (the tallest). Its MLRS rack fires salvos of small arcing missiles from the rack (a weapon model on its attach point 1) (indirect fire: `salvo` missiles `salvoGap` s apart, together the weapon's `dmg`, each with splash; launched at `COMBAT.missileAngle` 30°): over cover at anything its side has spotted, and they can miss fast targets. Minimum range 10 (it backs off from anything closer). Sight 34, strength 450. David's model (`assets/heavy-mech.gltf`, drawn by `units/modelview.js`).
  - **Assault Mech** [titan]: slow; two 120mm Cannons: single rounds on a flat trajectory (direct fire, from the ends of its arms in turn). Sight 36. A unit none of whose weapons can fire that close backs off when ordered to attack something inside its minimum range. David's model v03 (`assets/assault-mech.gltf`, `units/modelview.js`): the base model without weapons, with four attach points.
- **Vehicle and weapon models** (from v61): most vehicles get a base model plus one model per weapon. A base model has nodes `Attach_Point_1`, `Attach_Point_2`, ... (small cubes, not drawn; `MODELS[..].attach`, read by `modelGeometries` into `ModelView.attach`, world units in the unit's frame); each weapon model has an attach point too. Weapon 1 of a unit's loadout mounts on attach point 1, weapon 2 on 2, and so on; the number of attach points is how many weapons the vehicle can carry. Weapon models (v62, v63): David's weapon master file `assets/weapons.gltf` (20mm, 40mm, 75mm MLRS, 120mm, Pulse Laser, Rail Gun; each node with its `..._Attach_Point`), modelled at the Assault Mech's scale (`WEAPON_K`) and drawn the same world size on every vehicle (each vehicle file has its own units, `MOUNT_MODELS[..].K`). Each vehicle attach point sits on a face (`normal`); each weapon's attach point is on its side (`face` [1, 0]) or bottom (MLRS, [0, -1]). `mountPlace` turns the weapon about its barrel so its face lies against the vehicle's: hanging outward on a side (mirrored, winding flipped, on the vehicle's left, x > 0, rather than upside down), upright on top, tilted on a sloped face. `units/mounts.js` (no three.js) holds `MOUNT_MODELS` (origin, K, attach points, normals per unit type) and `WEAPON_MODELS` (node, attach node, face, barrel tip, colour), checked against the files by `tests/weapons-models.mjs`; `mountMuzzle` puts each weapon's shots at its barrel tip (`units.muzzle(u, target, slot)`; no slot: each weapon in turn). `WeaponMounts` (`units/weaponview.js`) makes one InstancedMesh per (weapon, slot) on first use, posed with the torso; ModelView (`MODELS[..].mounts`: the unit type) and MediumMechView use it; `pose` takes `weapons` (wrecks keep theirs). A type's `mounts` (config) limits its loadout (`fits`, `checkLoadout`). Base models (v63): Light Mech v02 (2 attach points: top of the body, right hip), Medium Mech v02 (2: top of the body, sloped top right edge), Heavy Mech v02 (3: tops of the right and left arms, top of the body; two dark back vents as body primitives 1, 2), Assault Mech v03 (4: outsides of the right and left arms, tops of the left and right shoulders). Light and Heavy keep their old scale (`scale` in MODELS), so they stay the same size without the built-in guns. In model files +x is the mech's left. MUZZLES (units.js) are only a fallback for a weapon with no model. The 155mm Howitzer is `artilleryOnly`, the 30mm Autocannon `turretOnly` (`offered`). A model part can take one primitive of a node (`[name, group, colour, prim]`) to colour a two-material part in two colours.
- **Artillery** [artillery]: a tracked gun (`vehicle`), David's model (`assets/artillery.gltf`, v02, drawn by `units/artilleryview.js`; the file holds Travel and Deployed copies of every part, animated between, named by node index in `ARTILLERY.parts`: chassis, four track pads that swing out as outriggers, two rear cylinders, turret and barrel). Two states: Travel (drives, can't fire) and Deployed (fires, can't move); `deploy` seconds to change. Deploy/Travel button; deploys by itself when idle or on attack-move with a target, packs up for move orders. Range 50 beyond sight 40: needs spotters.
- Mechs have animated walking legs and a **torso that turns independently** of the legs, so they can fire while moving.
- **Infantry** [infantry]: a squad of `squad` (5) soldiers as one unit (weapons: see Weapons and loadouts above) (`units/infantry.js` places each soldier; `units/infantryview.js` draws David's model `assets/infantry.gltf`). Weapons are separate models (v90): each weapon's attach point is put on the soldier's (`WEAPON_MODELS` in infantryview.js); `soldierWeapons(u)` gives each soldier still standing its weapon, biggest first, the next size - 1 soldiers its unarmed crew (equipment carriers unarmed too); the Flamethrower is the LMG model with a flickering flame; shots leave from the carrier's muzzle (`INF_MUZZLE`, `Units.muzzle(u, target, slot)`). tests/infantry-weapons.mjs. hp is the squad's; a soldier falls at each 1/squad of it (`u.soldiers`) and `dmg` is per soldier standing. Can't be repaired; Resupply near its HQ or a finished FOB, whichever is nearer (`INFANTRY` in config.js). Goes into houses, factories and bunkers (`u.garrison` = building index, mover removed): fires from windows (`Units.port`), takes no damage (the building does), drawn as green / red outlines; out when the building is rubble or on a move order. Their sight starts outside their own building's walls (they look out of the windows); in a multi-storey house see §6.2. Full cover (as a trench) on cratered ground (`COMBAT.infantryRough`) or rubble.
- **FOB** (v75, structure `fob`, `FOB_TYPE` in config.js, `BUILD.fob`, David's model `assets/fob.gltf`, `MODELS.fob`): an Engineer builds it **anywhere** (`_buildingSite` skips the near-HQ rule) for ⚡1000, BV 6 (`pay` in main.js refuses with 'bv'; `pendingBV` counts unstarted FOB jobs). Finished, it is a resupply point (`t.supply`; `Units.supplyPoints` / `nearestSupply`: Infantry resupply at the nearer of it and the HQ) and its octagon (`FOB_TYPE.turretPads`, `padTop`) takes a turret free of BV (`Construction.turretPads(team)`: every HQ's and finished FOB's pads; the turret gets `free` and `lift`). `BUILDING_KINDS` (config) lists the producer-type structures (Mech Lab, Barracks, FOB). tests/fob-unit.mjs, fob.mjs.
- **Research Lab** (v86, structure `reslab`, `RESLAB_TYPE`, `BUILD.reslab` ⚡1200 / 50 s, David's model `assets/research-lab.gltf`, `MODELS.reslab`, painted by buildingpaint.js): built by an Engineer near its HQ like a Mech Lab, only once a finished Mech Lab and Barracks stand (`RESLAB_TYPE.needs`, `Construction.missing`; `order` refuses with 'needs'; the build item shows 🔒). Tap it: the console shows its research cards (`ContextArea` `rcards`; tap: `match.research(team, id)`, hold: `dequeue`). Research (`RESEARCH` / `RESEARCH_KEYS` in config.js) sits in the lab's `h.queue` (a producer; `match.queued(team)` lists units only, `queued(team, true)` research too), one at a time; done -> `addResearch` (`game/research.js`, per side, saved as `research`) and `units.applyResearch(team)`. A unit's stats: `Units.typeOf(u)` = `rankedType(researchedType(type, key, team, u.big), rank)`. **Infantry Squad Size** (`squad6`, ⚡750, 40 s): squads of 6, hp ×6/5 (600), weapon rating +1, the loadout filled with rifles (`fillLoadout`); new squads are `u.big`, older ones grow when they reach a supply point (`Units.grow`, saved `big`). Per mech (`VARIANT.mechs`): **Weapon Upgrade** (`weapon:<type>`, ⚡1200, 60 s, weapon rating +1, used by the Mech Lab designer: `checkVariant(base, spec, team)`) and **Engine Upgrade** (`engine:<type>`, ⚡1000, 60 s, +1 world unit a second). (David's request listed the effects the other way round; swapped as a slip, confirmed by David in v93.) Losing the lab keeps what is done and refunds its queue. Enemy AI: builds one at `AI.researchArmy` armed units with power to spare, researches at random with `AI.researchSpare` over the price. tests/research.mjs.
- **Engineer model** (v86): David's `assets/engineer.gltf` (`MODELS.engineer`, drawn by `ModelView` as `mechView.models.builder`; parts by node number, its leg names being wrong): crane arm and claw in front, military paint.
- **Choosing the HQ** (v75): after the map, New Game asks which HQ is yours (`#hqMenu`, `askHQ` / `chooseHQ` in main.js, `?hq=0|1` skips it; buttons named by compass direction, the map's own first). Choosing the other one swaps `map.markers.playerHQ` / `enemyHQ` before the match starts, so saved games keep it; `lookFromHQ` puts the camera behind the player's HQ facing the enemy. Tests: `newGame(page)` taps the first.
- **Production:** the HQ makes only Builders. Builders put up a **Mech Lab** (mechs and Artillery) and **Barracks** (Infantry), ⚡200 each, within `BUILD.nearHQ` (100) of their HQ (structures `mechlab` / `barracks`, David's models; not placeable in the editor). Each such building has its own queue (`h.queue`, `game/match.js`; `PRODUCER` in config.js says which makes what); units come out in front of it (v88 `Match._open`: moved to the nearest spot where the ground round it is open for the unit's size, if the exit is hemmed in). A destroyed one refunds its queue. Each side starts with a Builder. The HQ (David's model, `assets/hq.gltf`) sits on a pad that is levelled in a match (`levelPad`).
- **Repair indicator:** a cyan marker (`effects.orderMarker(..., 'repair')`) on the target when ordered, pulsing while Builders mend it; repair throws extra sparks.
- **Engineer** [builder] (was Builder; the internal key and code names `builder` / `jobs` stay): unarmed; builds walls, auto turrets, Mech Labs and Barracks, digs trenches (cover) and foxholes and repairs friendly mechs, turrets and the HQ (only when ordered: the player picks the target). Repairs bridges too (Repair, then tap the bridge or its gap; target `{ bridge }`): `Buildings.bridgeTask` picks the next piece (fallen pillars, deck, rails, then damaged ones) reachable from a bank or standing deck (`BRIDGE_REPAIR`), and `mend` rebuilds it (a fallen piece's progress is kept in its hp, drawn growing into place). Demolishes its side's own turrets and Builder-made walls (half the build time, half the cost back). Walls and trenches are planned first (tap or drag), can be turned in 15° steps, then built. Buildings and turrets too (v88, `SITE_KINDS`: pending `{ point: true }`, `_pointPending`): tap (or drag) to plan, tap elsewhere to move, then Build (no turning: `body.pendpoint` hides ⟲ ⟳; a building faces the map's middle); a plan refused for its site (not for power, BV or a missing building) stays planned (`r.keep`). Foxholes are still one tap. Later: buildings that produce other units (new kinds go in `BUILD` in config.js and `world/construction.js`).
- **Trenches and foxholes** (v73): as a trench is dug, small sandbags (`SANDBAG` in construction.js) are laid two high (staggered) along its front edge, the enemy side. A **Foxhole** (`BUILD.foxhole`, ⚡20, placed with a tap like a turret: `POINT_KINDS`) is a small round hole (`FEATURE.FOXHOLE`, radius 1.4, depth 1.1) ringed by two layers of sandbags. **Infantry only**: heavy cover `COMBAT.foxholeCover` (0.7), splash × `foxholeSplash`, detection × `trenchDetect`, and sight +`foxholeSight` (8%) per rank (`Units.sightOf`); mechs get nothing from it. **Snapping** (v85, `units/dugin.js`, `SNAP`): a player's move order (`Units.order(..., { snap: true })` from command.js) within `SNAP.near` (4) of a dug foxhole or trench sends the units into it: Infantry to the foxholes (one squad each), the rest to places along the middle of the trenches (`SNAP.core`), spaced by the group's size, nearest the spot first; places held by the side's other units are skipped; the rest move as usual (`Movers.goTo` per seated unit). The holes are read from `surface.features`, so it works in loaded games. tests/snap.mjs. Sandbags (`construction.bags`, `bagsVersion`) are scenery drawn by `world/sandbagview.js`; a cratering blast knocks down those within 1.1 × its radius (`knockBags`, from damage.js); saved in the game (`sandbags`).
- **Detection factor** (`detect`, % per unit type; Infantry 30, Light Mech 45, Medium 65, others 100): an enemy spots a unit only within its own sight × that factor (and with a clear line of sight); fog of war still clears as normal. In a trench it is ×0.8, and never below 40% in total (or the unit's own factor, if lower). Firing doubles it for `COMBAT.fireReveal` (5) seconds.
- **Rank** (`RANK` in config.js, editable in Dev -> Stats): the unit that did more than `share` (50%) of the damage to an enemy unit that dies gets the kill (`Damage.hitUnit(u, amount, by)` keeps `u.dmgBy`; `Units.creditKill`). At `kills` [5, 12, 20] it gains rank 1-3 (`u.kills`, `u.rank`, saved): `u.t` becomes `rankedType(type, rank)`, live getters over the type (its weapons: `rankedWeapon`, +10% damage and +5% range rounded up, -1 min range) adding per rank +3 sight, +10 strength, +0.1 accuracy, -0.5 s deploy. Gold chevrons left of the health bar (`mech.js` icons R1-R3); a "promoted" banner. A unit at the top rank (3) no longer takes kills (v65): `creditKill` leaves its damage out of the sums (it still does the damage), so the others can rank up.
- **Selection panel** (`#selinfo`, `updateSelInfo` / `placeSelInfo` in main.js; v65): hidden since v82 (the console's unit panels show the selection); the code stays.
- **Groups** (`ui/groups.js`): select units, tap an empty slot to make a group; tap a group to select it, again to centre the camera; hold a slot to replace it (or empty it with nothing selected).
- **Ambush** (Infantry; button; `Units.ambush`, `u.ambush`, saved): spotted only within `COMBAT.ambushSpot` (15) whatever their detection (and firing), and holding fire until they come under fire themselves (`springAmbush`, from `Damage.hitUnit` or a shot at their building) or are ordered to attack. A green boxed "A" right of the health bar (after the variant letter). The enemy AI's Infantry ambushers use it too.
- **Range circles** (Ranges button on the console's tabs, R key; `mechView.showRanges`, `mech.js _ranges`): a ring on the ground per different weapon range round your selected units (all your units when none is selected), coloured per range, minimum ranges red; a constant line width (`RANGE_RING`, widened in the shader).
- **Hold Fire** (button; `u.holdFire`): the unit keeps its orders but doesn't shoot or chase; an attack order lifts it. All accuracies are 0.5.
- Move orders show a small marker (`effects.orderMarker`).
- **Target Ground** (button, then tap a spot; `Units.attackGround`): units fire at a spot on the ground (a target with `isGround`) until given another order.
- **Smoke** (Artillery; button, then tap a spot; `Units.fireSmoke`): one smoke shell, then the gun holds; `SMOKE.cooldown` (60 s) per gun. The cloud (`combat/smoke.js`, `world.smoke`) lasts 20–40 s and blocks line of sight (`los.js`) and the fog of war (`vision.js`), not shots.
- **Status icons** over each unit's health bar (`units.js _standing`, drawn in `mech.js`): D Defend, C cover, H high ground; green good, yellow moderate (`COMBAT.goodCover`, `someHigh`, `goodHigh`).
- **How combat works** reference page (`ui/help.js`, Pause menu): written from the live config numbers. Keep it in step when combat rules change.
- **Spotting:** a unit may fire at any enemy in weapon range that its side has spotted (another unit can spot for it); direct fire still needs its own clear line of fire.
- **Defend** stance: selected mechs crouch and hold; harder to hit (×0.55) and less hurt by splash, stacking with trench cover.
- **Economy:** base income (`ECONOMY.baseIncome` 4/s) plus `pointIncome` (2/s) per capture point held; power is capped at `ECONOMY.maxCredits` (2000). The HQ produces units from a queue.
- **Enemy Difficulty** (v95, `DIFFICULTY` in config.js, `ui/difficulty.js`, `#diffBox` in the Pause menu, matches only): Normal / Advanced / Expert add `extra` 0 / 1 / 2 to the enemy's (team 1) baseIncome, pointIncome, bvStart and bvPerPoint (`Match.extra(team)` in `income` / `bvCap`; the player never gets it). Can be changed at any time (`match.difficulty`). Remembered on the device (localStorage `mechrts.difficulty`, used by `newMatch`), saved in games (`match.difficulty`; older saves Normal). tests/difficulty-unit.mjs, difficulty.mjs.
- **Enemy Tactics** (v99, `TACTICS` / `MIXED` in config.js, `ui/tactics.js` `initTactics`: `#tacticsBox` in the Pause menu, `#hqTactics` under the HQ choice at New Game; localStorage `mechrts.tactics`, `match.tactics`, saved in games (older saves Cautious)): how the enemy AI fights; each profile overrides some of `AI`'s numbers. The AI's `_tactics()` works out the one in force (`ai.tacticNow`, `ai.P`; under Mixed `mixedNow` until `mixedUntil`, a new one of `MIXED.pick`, never the same twice, every 10-15 min; saved) and `_switch` tidies up on a change. **Aggressive**: no retreat, waves of `minWave` 5+, `push` (30%) chance the next wave is a massive push of `pushSize` 10-14 (`_nextWave`, `ai.pushing`). **Aggressive / Cautious waves keep together** (v101, `assemble`, `sameType`): `_pickWave` takes all of the most numerous type (chance `sameType` 0.6, when minWave+ of it wait), else everyone waiting (a rule keeping only units of like speed was tried and dropped: smaller waves, matches dragging on); a push keeps `pushSize`; `_launch` sends it as one group (`g.at` 'point', `g.wait` = `assembleWait` 90 s) to `_assembly(dest)`: its own capture point nearest the target, at least `assembleMin` (25) from it (none: the usual staging point); when it sets off, units not yet there (> 1.5 x `stageRadius`) are released for the next wave; then attack-move paced (`_pace`). **Cautious** (default): waves the same; retreat below `retreat` (30%, red on the health bar), ranked units below `retreatRanked` (50%); Engineers mend them; `_finish` (rank-up). **Defensive**: `expanders` 2 per free point; `_fortify` (from `_defences`, before the HQ's front turrets) gives each held point, toward the player's HQ, `fort.turrets` turret, a trench and `fort.foxholes` foxholes (`ai.fortSpots`, saved), manned by guards (`_guards` slots: foxholes Infantry only, `guardSlot.fort`; `guards` 12, `perGuard` 2) and `posts` Artillery deployed 10 behind (`_posts`, role `post`, `u.postPt`); waves (8+) go only for points (`pointsOnly`). **Rush**: no waves; `_rush` sends idle pool units at once in pairs (attack-move to the player's nearest points, else free points, else its base, then HQ); no retreat, no ambushes, no defences but the pad turrets; its own build `mix`. tests/tactics-unit.mjs, tactics.mjs.
- **Battle Value (BV)** instead of a unit cap (`bv` per type in config.js; a turret on one of the HQ's two yellow pads, `HQ_TYPE.turretPads`, is free of BV: `h.free`): Turret 1, Light 1, Medium 2, Infantry 2, Builder 3, Heavy 4, Assault 6, Artillery 6. A side's mechs (alive and queued) and turrets may total `ECONOMY.bvStart` (30) + `bvPerPoint` (5) per capture point held.
- **Orders:** move (default: a tap on the ground; mechs always obey it, shoot on the way, then hold their ground without chasing), attack-move (the A-Move toggle: stop to fight anything met), and attack a specific target (a tap on the enemy's body). Touch: tap to select, double-tap to select all of a type, one-finger drag to box-select, two-finger pan, pinch zoom, minimap tap to jump.
- **Enemy AI** (`ai/enemy.js`, numbers in `AI` in config.js): keeps a Builder, which puts up its Mech Lab and Barracks (19+ from the HQ, clear of the turret pads, so nothing gets walled in) and repairs its HQ; builds a unit mix and defends its base. Order (v66): Mech Lab, two Light Mechs to claim points (`claimFirst`), then power held for the Barracks, then the HQ pad turrets (`_reserve`; saving up never stops its Engineers mending). **Waves**: a full wave (`waveSize`, from `firstWave` 5 growing to `maxWave` 16), or every `attackEvery` (45) s once `minShare` (60%) of a full wave (at least the tactic's `minWave`, else `AI.minWave` 4) is waiting, or when it can't build more (Battle Value or power) and `cappedShare` (75%) of its free army is waiting; at the player's capture points, and every third wave the player's base (Mech Lab, Barracks, turrets first; the HQ itself with a big wave or when nothing else stands). **Formations** (v67; `_launch`, `_groupsStep`, `_pace`, `AI.groups` saved, unit role `wave` with `u.waveG`): units waiting for a wave gather at a rally point (`_rally`) `rallyDist` (28) from the HQ, off to one side, clear of its buildings and trenches; units holding a capture point stay there. A wave of `split` (7 / 12)+ attacks in two / three groups (strong and weak dealt out evenly): one head-on from a staging point `stageDist` (30) short of the target, the others from the flanks (`flankDist` 34 to each side). Each group forms up at its staging point (`formShare` 85% within `stageRadius`, or after `stageWait` 60 s; a unit that can't get closer counts after two retries), the groups wait for each other (at most `syncWait` 30 s), then all attack together; each marches at its slowest unit's pace, units more than 2 x `keepUp` ahead of the rear at half that (`mover.pace`, a speed cap in movers.js). Done when its units have stopped at the target, or after `waveGiveUp` (150) s. Trench guards: at most one per `perGuard` (4) units. **Ranks up** (`_finish`): an enemy below `finishHp` (35%) in reach of its units is attacked by the one fewest kills from its next rank (top-rank units left out). **Repairs**: Engineers mend any of its units, turrets and buildings below `repairAt` (80%) within `repairRadius` (45) of the HQ (retreating ones first, then ranked, then costly); ranked units retreat early (Enemy Tactics `retreatRanked`). **Bridges** (`_brokenBridge` / `_bridges`): every `bridgeCheck` (15) s, with a spare Engineer (a third is made for it), one rebuilds a fallen bridge nearest its routes (HQ to the points it doesn't hold and the player's HQ) if no enemy is within `bridgeSafe` (30); called off if one comes near. Each unit can have a role (`u.aiRole`, saved):
  - **Defences:** always a turret on each HQ pad as soon as its Mech Lab and Barracks are started; then, once the Mech Lab is up, 2–3 (`turretsAround`) in front of the HQ, then `trenches` (2) trench sections across the approach. Power is held back for them (`_reserve`: units aren't queued with it; for the pads at once, for the rest once it has `AI.armyFirst` (5) units) and Battle Value for the turrets. Two Engineers once the Mech Lab stands (one can mend while the other builds).
  - `guard`: up to `guards` (3) units (Infantry first) man the trenches in Defend stance.
  - `expand` (`u.expandPoint`, saved): each capture point nobody holds gets `expanders` (1) idle units (a player's point is left to the waves, `expandersHeld` 0), fastest first, at most `expandMax` (5), given up after `expandGiveUp` (90) s. While any point is unclaimed its new mechs are mostly Light Mechs.
  - `retreat` (when the tactic has it, Enemy Tactics): below the tactic's `retreat` (30%) health, or `retreatRanked` (50%) for ranked units, a unit goes home; a Builder repairs it (Infantry resupply), and at `healed` it rejoins.
  - Pool units resting on a capture point it holds crouch in Defend.
  - `ambush`: some new Infantry (`ambushChance`) and Light/Medium Mechs (`mechAmbush`, once it has 2 x `perGuard` units), up to `maxAmbush`, hide near a capture point (Infantry in an empty building, else rubble or forest) on Hold Fire, and open up when a foe comes within `ambushTrigger` (14). The player sees an "Ambush!" banner if they can see the ambusher.
- Weapons damage terrain as well as units, so every weapon type needs a terrain-damage profile.
- Terrain should affect combat: line of sight is blocked by mountains and buildings, and high ground helps. Heavy Mechs, Artillery and Mortars fire indirectly over obstacles.
- **Fog of war** (on in a match): a side sees an enemy only while one of its units has a clear line of sight to it within its sight range. Ground never seen is black, ground seen before is dimmed, and hidden enemies aren't drawn, tappable or on the minimap. The enemy AI does not use the fog yet (it knows where everything is).

---

## 10. Performance budget (iPad Safari)

The targets below are starting points, to be confirmed on the real device:
- 60 fps target, never below 30 fps in a large battle.
- Up to about 80 mechs on the map.
- Terrain rebuilds limited to a few chunks per frame.
- Trees through InstancedMesh, and effects drawn from **pooled** objects (don't create and destroy meshes per particle).
- Shadows from one directional light, with the shadow area following the camera.
- Device pixel ratio capped at 2.
- Add a debug overlay (fps, draw calls, triangles) that can be toggled from the UI.
- Triangle budget (v108, Medium random map, starting view): about 310,000 in the scene, 255,000 drawn a frame with shadows. Biggest shares: terrain (about 136,000), buildings (55,000), boulders (30,000), trees (about 65,000). Fences are billboards (v107).

---

## 11. Testing and verification

Before reporting any change as working:
- Run a **headless browser test** (Playwright with Chrome) that loads the game, checks that there are no console or page errors, and takes screenshots that Claude inspects.
- Use **runtime simulation** for gameplay logic: step the game forward in time and check numbers (units reach their targets, nothing gets stuck, no NaN positions, the match ends, the economy flows).
- **Terrain tests:** craters change height by the expected amount, dirty chunks rebuild, the nav grid updates after damage, and units route around new obstacles.
- The game exposes a test hook (`window.__game`) for these scripts.
- Clearly flag anything that can only be confirmed on the iPad, such as touch feel, real performance and Safari-only quirks.

---

## 12. Build order (milestones)

Each milestone should end with something David can test on the iPad.

1. **Project setup:** repo structure, vendored three.js, GitHub Pages working, version label, test harness.
2. **Deformable terrain:** chunked heightfield, camera controls, craters from a test "fire" tap, surface wear and the damage map.
3. **Map import and editor (part 1):** image import (§7.1), terrain brushes, save/load, test button.
4. **Water, trees and roads:** rivers and flooding, instanced forests with damage states, roads, plus the matching editor tools.
5. **Buildings:** modular destructible buildings, rubble and bridges, plus editor placement.
6. **Nav grid and pathfinding:** updates as terrain changes, no stuck units.
7. **Mechs and combat:** port the prototype's units, weapons that damage terrain, line of sight and cover.
8. **Economy, capture points, AI and HUD:** a complete playable match.
9. **First hand-designed map,** then polish, sound and balance.

---

## 13. Open decisions

- Final game name.
- Map size in world units and the height-grid resolution. Three sizes since v72: 128, 256 (default, 512 × 512 cells, 64 chunks) and 512 (1024 × 1024 cells, 256 chunks), 0.5 units per cell, plus Long (v104, Random Map only: 512 × 256, a strip of the 512 grid, 128 chunks drawn); Large and Long to be confirmed on the iPad.
- Art direction: realistic, stylised, or the low-poly look of the prototype.
- Whether terrain damage should cost the attacker anything, or be purely a side effect.
- Multiplayer (assumed out of scope for now).
