From: AISTUDIO_MOBILE

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`, synced across `metadata.json`, `index.html`, `AGENTS.md`, `PROJECT_STATE.md`)
- **Last Session Focus:** **PC & Tablet Secondary Cab Console Cockpit Polish (`InboxConsole.tsx` + `InboxCabDetails.tsx`, `Beta 1.13.8`) — Horizon-Locked Framing, Edge-Anchored Wings/Shelf, Overhead Roof Canopy, Analog Gauges & Under-Dash Footwell**.
- **Current Build Status:** `Beta 1.13.8` verified cleanly (`compile_applet` / `vite build` and `lint_applet` / `tsc --noEmit` both passed with zero errors).
- **Immediate Next Step:** Visually inspect the desktop/tablet Training Manuals secondary console layout (plus mobile `< 768px` parity), then choose the next backlog track (`Beta 1.13.8`).

---

## Ferry Docks, Regional Malls & Streetcars on Highway Overpasses (`Beta 1.13.7`)

### 1. Modified Files (`Keep`)
- `src/types/game.ts` (`824` lines): Added optional `tiles?: TileCoord[];` to `POI` for non-rectangular contiguous mall polygons.
- `src/engine/city/civicAndSchoolGen.ts` (`939` lines):
  - Replaced legacy 1-tile `'mall'` placeholder with `stampContiguousMall(...)`: spawns 1 Downtown flagship (`${cityName} Eaton Centre`, `≤ 5×4`) + 3 Suburban Regional Malls (`Yorkdale Mall`, `Fairview Mall`, `Scarborough Town Centre`, bounded `≤ 6×6`), 4-connected contiguous notched shapes (`12–24` tiles), `minRoadTier >= 2` frontage, local-street overwrite + dead-end cleanup.
  - Exported `placeFerryTerminalsAndRoute(buf, pois)`: places `2×2` `Harbourfront Ferry Terminal` on mainland south shore with guaranteed `min Tier 2` road frontage (auto `Tier 2` BFS spur if needed) and `2×2` `Centre Island Dock` on `islandTileSet` north shore, wired into `ferryTerminals` and `computeWaterFerryPath`.
- `src/engine/city/campusAndPoiGen.ts` (`357` lines): Re-exported `placeFerryTerminalsAndRoute`.
- `src/engine/cityGenerator.ts` (`622` lines): Always generates primary Harbour Island (`zone = 5` scenic parkland, `> 3.8`-tile offshore channel from `getBayShoreY(x)`) + `55%` chance of secondary offshore bay island; calls `placeFerryTerminalsAndRoute(buf, pois)` cleanly (eliminating the misplaced inland blue square).
- `src/engine/render/renderWorldComplexes.ts` (`679` lines): Added `poi.type === 'ferry_terminal'` (`2×2` slate quay, `#0369a1` terminal shed, `#38bdf8` border, water-side pilings) and `poi.type === 'mall'` (`poi.tiles`/rect `#581c87` purple fill, `#6d28d9` atrium skylight accents, crisp outer-perimeter `#1d4ed8`/`#60a5fa` blue stroke).
- `src/engine/render/renderTransitInfra.ts` (`406` lines): Skipped legacy `12×12` blue square when `pois` has `ferry_terminal` `rect`, centered POI icon/label on `poi.tiles`, and enabled complex labels for `'mall'` and `'ferry_terminal'`.
- `src/hooks/tileActions/tileInspectAction.ts` (`188` lines): Updated POI hit-testing to check `p.tiles` first.
- `src/engine/redevelopment.ts` (`1262` lines — flagged below): Protected exact `poi.tiles` cells during Urban Evolution candidate validation.
- `src/engine/tracks/trackCorridorPlanning.ts` (`1043` lines — flagged below): Checked `p.tiles` in `isBlockedSurfaceBuilding`.
- `src/engine/routing/roadLanesAndStreetcar.ts` (`603` lines): Exported `isOverpassSurfaceTraversal`, `getOverpassCrossingRoadTier`, and `getEffectiveSurfaceRoadTierAt`; extended `getArterialCarriagewayDirs` and `getArterialTwinTile` across `roadTier === 5 && (grade === 1 || grade === 2)` bridge decks; updated `canPlaceMixedStreetcarAt` and `computeStreetcarStretchPath` to permit `track_sc_mixed` across `< 70 km/h` highway overpasses strictly along the deck axis.
- `src/engine/pathfinding.ts` (`26` lines): Re-exported `isOverpassSurfaceTraversal`, `getOverpassCrossingRoadTier`, and `getEffectiveSurfaceRoadTierAt`.
- `src/hooks/tileActions/tileTrackBuildAction.ts` (`655` lines): Refined mixed-streetcar error toast on `roadTier === 5` non-overpass vs overpass tiles.
- `src/engine/routing/corridorAStar.ts` (`1059` lines — flagged below): Updated `mode === 'bus'` and `mode === 'streetcar'` (`track_sc_mixed`) overpass checks to enforce deck-axis traversal, divided-arterial RHT, and `< 70 km/h` crossing limits while keeping longitudinal `Tier 5` / ramp `Tier 6` streetcar moves blocked.
- `src/engine/routing/loopClosure.ts` (`1018` lines — flagged below): Applied `getEffectiveSurfaceRoadTierAt` in `projectMirroredCorridorTile`.
- `src/engine/traffic.ts` (`190` lines), `src/engine/routeMetrics.ts` (`371` lines), `src/engine/simulation.ts` (`571` lines): Resolved overpass crossing surface tier (`30–60 km/h`) for crossing buses & mixed streetcars while keeping longitudinal highway buses underneath at `100 km/h`.
- `src/engine/render/renderTrackLayer.ts` (`657` lines) & `src/engine/render/routeRenderGeometry.ts` (`286` lines): Applied `getEffectiveSurfaceRoadTierAt` / `getOverpassCrossingRoadTier` for divided-arterial twin detection, median ROW offsets, and RHT lane vectors across highway overpasses.
- `src/engine/render/renderWorldBase.ts` (`773` lines): Drew `drawHighwayTileMarkings` underneath bridge decks and painted continuous crossing street centerlines, shared yellow medians, dedicated ROW bands, and dashed lane dividers onto `grade === 1 | 2` overpass decks.
- `PROJECT_STATE.md` (`150` lines): Updated file map and recent completions.

### 2. Verification & Observations
- **Build & Lint:** `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Simulation Checks (`npx tsx`):**
  - Across seeds `195403, 42, 777, 12345, 99991`: every seed spawned offshore Parkland islands (`114–177` tiles), `2` `2×2` ferry terminals with `Tier >= 2` mainland road frontage and `6–10`-tile open-water ferry routes, and `4` contiguous `12–24`-tile malls all strictly bounded `≤ 6×6` (`badMalls: 0`).
  - Seed `195403` overpass checks confirmed `canPlaceMixedStreetcarAt` + `computeStreetcarStretchPath` + RHT `findCorridorPath` succeed across `Tier 2` (`grade=2`) and `Tier 3` divided (`grade=1`) overpasses, block longitudinal `Tier 5` highway travel/stretches (`0`), and price crossing speed at `49 km/h` (`Tier 3`) vs `98 km/h` (`Tier 5`) along the highway beneath.
- **Untouched Per Scope:** `src/engine/city/regionalRailGen.ts` (`1453` lines) was intentionally untouched — deferred to its upcoming dedicated split (alongside overlapping dark RR ballast smoothing & minor highway/paint-gap notes).
- **Split Watch (`AGENTS.md`):**
  - `src/engine/redevelopment.ts`: **`1,262` lines** (crosses `1,250` split trigger; pre-existing `1,255` before this batch — flagged rather than auto-split inside a feature batch).
  - Above `1,000` flag: `corridorAStar.ts` (`1,059`), `trackCorridorPlanning.ts` (`1,043`), `loopClosure.ts` (`1,018`), `airportGen.ts` (`1,124`), `roadGridGen.ts` (`1,053`), `StationBoxEditor.tsx` (`1,150`), `PlacementControls.tsx` (`1,411`), `regionalRailGen.ts` (`1,453`), `useFacilityAndProjectHandlers.ts` (`1,497`).
  - Approaching `1,000` flag: `civicAndSchoolGen.ts` (`939`).

---

## Option 2 Part 1: Waterfront Life, Beaches, Marina, Smooth Ferry Paths & Fictional Malls (`Beta 1.13.8`)

### 1. Created & Modified Files
- `src/version.ts` (`2` lines), `metadata.json`, `index.html`, `AGENTS.md`: Bumped canonical app version to **`Beta 1.13.8`** (`1.13.8`).
- `src/types/game.ts` (`828` lines): Added `waterRect?: TileRect` to `POI` and `beachTiles?: TileCoord[]`, `islandTiles?: TileCoord[]`, `footpathPolylines?: TileCoord[][]` to `GameState`.
- `src/engine/city/islandAndBeachGen.ts` (`740` lines — **New Keep**): Exported `placeBeachesMarinaAndIslandLife(buf, pois, ferryTerminals)`:
  - Places `4×4` or `4×5` land+water **Marina / Yacht Club** (`min Tier 2` road frontage + `waterRect` slips).
  - Guarantees `1`-tile deep sun-gold beach (`4–7` tiles) on Harbour Island + `1–2` mainland cove beaches (`4–8` tiles, `min Tier 1` road frontage/spur), plus optional `2×1` **Boardwalk Pavilion**.
  - Places size-scaled attractions (`<= 2` per island: **Lighthouse**, **Island Petting Zoo & Farm**, or **Boardwalk Pavilion**), `2–6` car-free **Island Cottages** (`zone = 2, density = 1`), and simplified BFS crushed-stone **footpaths** linking dock → beach → POIs → cottages.
- `src/engine/city/genHelpers.ts` (`625` lines): Upgraded `computeWaterFerryPath` with 4×-oversampled open-water line-of-sight string-pulling and subtle bowed harbour channel waypoints (eliminating 90° staircases).
- `src/engine/city/civicAndSchoolGen.ts` (`1,009` lines — crosses `1,000` flag): Replaced Toronto mall names with `pickMallName` (downtown `${cityName} Galleria / City Centre / Exchange` and nearest `Tier 2–4` road street-base suburban names or seeded fallbacks).
- `src/engine/cityGenerator.ts` (`633` lines): Wired `placeBeachesMarinaAndIslandLife` after `placeFerryTerminalsAndRoute` and returned `beachTiles`, `islandTiles`, `footpathPolylines`.
- `src/utils/storage.ts` (`624` lines): Preserved `beachTiles`, `islandTiles`, and `footpathPolylines` across `normalizeLoadedGameState`.
- `src/engine/sim/simDemandAndTod.ts` (`373` lines): Added beach leisure demand boost, exempted `islandTiles` and `beachTiles` from 4-tile road reversion, and kept `islandMask` cottages capped at density `1`.
- `src/engine/redevelopment.ts` (`1,272` lines — flagged) & `src/engine/tracks/trackCorridorPlanning.ts` (`1,047` lines — flagged): Protected `beachTiles`, `islandTiles`, and `poi.waterRect`.
- `src/engine/render/renderWorldBase.ts` (`825` lines): Rendered `beachSet` tiles sun-gold (`#f1d589`) with pale coastal foam (`rgba(224, 242, 254, 0.85)`) on water edges and `footpathPolylines` (`#e7e5e4` core + stone casing).
- `src/engine/render/renderWorldComplexes.ts` (`758` lines): Added canvas renderers for `'marina'` (clubhouse, quay, 3 timber finger piers across `waterRect`, moored yachts), `'beach_pavilion'`, `'lighthouse'`, and `'island_attraction'`.
- `src/engine/render/renderTransitInfra.ts` (`406` lines): Switched `ferryWaterPath` rendering to `traceQuadraticSmoothPolyline` and added `'marina' | 'beach_pavilion' | 'lighthouse' | 'island_attraction'` to `isCivicComplex`.
- `src/hooks/tileActions/tileInspectAction.ts` (`197` lines): Included `p.waterRect` in POI hit-testing so clicking marina boat slips inspects the Yacht Club.
- `PROJECT_STATE.md`: Updated to `Beta 1.13.8`, added `city/islandAndBeachGen.ts`, and logged completion.

### 2. Verification & Split Watch
- **Build & Lint:** `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Simulation Checks (`npx tsx` across seeds `195403, 42, 777, 12345, 99991`):** Every seed produced `version: "1.13.8"`, `4` fictional street/city-named malls (`badNames: 0, badSize: 0`), a `4×5` Marina (`waterOk: true, roadOk: true`), `23` beach tiles intact after `processDailyTODGrowth`, `3` car-free cottages staying at `density = 1`, `<= 2` island POIs on primary island (`+1` on secondary island), `4–5` footpath polylines, and `4`-waypoint smooth open-water ferry routes.
- **Untouched Per Scope:** `useFacilityAndProjectHandlers.ts` (`1,497`), `regionalRailGen.ts` (`1,453`), `StationBoxEditor.tsx` (`1,150`), and `App.tsx` (`1,070`) untouched — deferred to module splits + Option 2 Part 2.
- **Split Watch (`AGENTS.md`):**
  - Exceeds `1,250`: `useFacilityAndProjectHandlers.ts` (`1,497`), `regionalRailGen.ts` (`1,453`), `PlacementControls.tsx` (`1,411`), `redevelopment.ts` (`1,272`).
  - Above `1,000` flag: `StationBoxEditor.tsx` (`1,150`), `airportGen.ts` (`1,124`), `App.tsx` (`1,070`), `corridorAStar.ts` (`1,059`), `roadGridGen.ts` (`1,053`), `trackCorridorPlanning.ts` (`1,047`), `loopClosure.ts` (`1,018`), `civicAndSchoolGen.ts` (`1,009`).

---

## Waterfront & Park Trail Polish: Contiguous Beach Bends, Marina Yachts, Portlands Piers & Rounded Park Footpaths (`Beta 1.13.8`)

- `src/engine/city/islandAndBeachGen.ts` (`994` lines — approaching `1,000` flag): Added diagonal step-corner inland tile filling on both Harbour Island and mainland cove beaches so curved shores remain 4-connected (`26` contiguous beach tiles / `3` components across seeds), keeping Boardwalk Pavilions clear of bend corners; plus seeded randomized meandering & forked walking trails (`mainSpine` + `1–2` spur branches) inside each `6×6` `anchorPark`.
- `src/engine/cityGenerator.ts` (`634` lines): Passed `roadMeta.anchorParks` into `placeBeachesMarinaAndIslandLife`.
- `src/engine/render/renderWorldBase.ts` (`824` lines): Rendered `footpathPolylines` via `traceSmoothPolyline(ctx, worldPts, TILE_SIZE * 0.44)` so 90° bends arc smoothly inside their turning tiles while straights remain centered.
- `src/engine/render/renderTransitInfra.ts` (`412` lines): Centered the `'marina'` label horizontally on `poi.rect` and omitted the redundant mainland `⛵` icon.
- `src/engine/render/renderWorldComplexes.ts` (`936` lines): Added Yacht Club clubhouse roof/terrace detail + pointed-bow moored yachts/sailboats along Marina finger piers, and added concrete/timber industrial cargo piers with crane booms, containers, and docked freighters along water-facing `portComplex` berths (`lakefront` `'S'` and `riverfront` `'E'`, rendered across all zoom levels matching Marina piers).
- **Verification:** `vite build` (`compile_applet`), `tsc --noEmit` (`lint_applet`), and 5-seed beach continuity & park trail checks passed cleanly (`4–6` forked park trails across 2 `6×6` major parks + `4–5` island paths per seed).

---

## Stage 1 Oversized Module Splits + Option 2 Part 2: Street-Tier Facility Auto-Naming & Inline Popover Renaming (`Beta 1.13.8`)

### 1. Stage 1 Module Splits (Zero Behavior Change, All `<= 720` Lines)
- `src/hooks/useFacilityAndProjectHandlers.ts` (`131` lines — **Split Coordinator**): Delegated to `hooks/facility/useDepotAndPortalHandlers.ts` (`298`), `hooks/facility/useTerminalHandlers.ts` (`341`), `hooks/facility/useStationAndRowHandlers.ts` (`720`), and `hooks/facility/useProjectAndCorridorHandlers.ts` (`414`).
- `src/components/PlacementControls.tsx` (`226` lines — **Split Coordinator**): Delegated to `components/placement/TrackAndProjectPlacementCards.tsx` (`716`) and `components/placement/ActiveToolBannerCard.tsx` (`651`).
- `src/engine/city/regionalRailGen.ts` (`440` lines — **Split Coordinator**): Delegated hazard checks and curve/spline solving to `city/regionalRailHazards.ts` (`587`) and `city/regionalRailCurveSolver.ts` (`568`).
- `src/engine/redevelopment.ts` (`19` lines — **Split Barrel**): Delegated to `engine/redev/redevScoringAndDiscount.ts` (`283`), `engine/redev/redevZonePlanner.ts` (`679`), and `engine/redev/redevTickAndRender.ts` (`314`).

### 2. Stage 2 Created & Modified Files (`Keep`)
- `src/engine/naming/facilityNaming.ts` (`321` lines — **New Keep**): Exported `getSurfaceNamingTierPriority`, `getRankedNearbySurfaceStreets`, and `resolveStreetTierFacilityName` (`<= 5`-tile scan excluding Tier `5`/`6` except `roadGrade === 1 | 2` surface overpass streets via `getOverpassCrossingRoadTier`; priority `Tier 8 > Tier 7 > Tier 4 > Tier 3 > Tier 2 > Tier 1`; collision chain `1st Street -> 2nd Street -> Directional Suffix (N/S/E/W) -> Neighbourhood`).
- `src/engine/pathfinding.ts` (`33` lines): Re-exported `naming/facilityNaming` helpers.
- `src/types/game.ts` (`830` lines) & `src/utils/storage.ts` (`626` lines): Added optional `name?: string` to `safetyIslands` and `loops`, preserving/trimming in `normalizeLoadedState`.
- `src/engine/stopPlacement.ts` (`1,172` lines — flagged below): Exported `findSafetyIslandForTile` and `findLoopForTile`; updated `buildRouteStopsList` to resolve non-bus stop names via `adjStation` -> manual name -> `loops[].name` -> `safetyIslands[].name` -> `resolveStreetTierFacilityName(..., 'Stop')` while keeping local `'bus'` routes on `getStreetIntersectionName`.
- `src/hooks/facility/useDepotAndPortalHandlers.ts` (`298`), `useTerminalHandlers.ts` (`341`), `useStationAndRowHandlers.ts` (`720`), `src/hooks/tileActions/tileStationActions.ts` (`719`), `tileFacilityAndRouteActions.ts` (`608`), and `src/components/StationBoxEditor.tsx` (`1,151` lines — flagged): Wired `resolveStreetTierFacilityName` into new Stations, unlinked Bus/Streetcar Terminals, Depots/Yards, Turnaround Loops, Safety Islands, and rail/ROW manual stops.
- `src/components/InlineFacilityRename.tsx` (`226` lines — **New Keep**): Exported `InlineFacilityRename` (recessed `#090e14` LCD input, `Enter`/Save, `Esc`/Cancel, rejects blank names) and `LoopOrIslandOverlay`.
- `src/components/TerminalOverlays.tsx` (`904`), `src/components/CurbStopOverlays.tsx` (`156`), `src/hooks/tileActions/tileActionTypes.ts` (`108`), `tileInspectAction.ts` (`288`), `useMapTileActions.ts` (`151`), `useFacilityAndProjectHandlers.ts` (`131`), and `src/App.tsx` (`1,103` lines — flagged): Wired built Station, Terminal, Curb/ROW Stop Cluster, and Loop/ROW Safety Island inspect renaming with automatic route stop name synchronization.

### 3. Verification & Split Watch (`AGENTS.md`)
- **Build & Lint:** `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Unit Checks (`npx tsx`):** Verified Tier `7` > closer Tier `5`/`1`, full `n1 -> n2 -> n3 -> n4` collision fallback chain (`King County Rd Station` -> `Queen Arterial Station` -> `King County Rd East Station` -> `Runnymede Gardens Station`), `normalizeLoadedState` `loops[].name`/`safetyIslands[].name` handling, `'bus'` cross-street naming preservation, and `'lrt'` Safety Island/Loop stop naming.
- **Split Watch (`AGENTS.md`):**
  - Exceeds `1,250`: *None* (all 4 prior `>1,250` modules now split!).
  - Above `1,000` flag: `stopPlacement.ts` (`1,172`), `StationBoxEditor.tsx` (`1,151`), `airportGen.ts` (`1,124`), `App.tsx` (`1,103`), `corridorAStar.ts` (`1,059`), `roadGridGen.ts` (`1,053`), `trackCorridorPlanning.ts` (`1,047`), `loopClosure.ts` (`1,018`), `civicAndSchoolGen.ts` (`1,009`).
  - Approaching `1,000`: `islandAndBeachGen.ts` (`994`), `renderWorldComplexes.ts` (`936`), `TerminalOverlays.tsx` (`904`).

---

## PC & Tablet Secondary Cab Console Cockpit Polish (`Beta 1.13.8`)

### 1. Created & Modified Files (`Keep`)
- `src/components/console/InboxCabDetails.tsx` (`377` lines — **New Keep**): Extracted tablet/PC-scoped (`md:`+) vector/CSS cab hardware components:
  - `CabOverheadCanopy`: Sculpted steel roof ribs, center dome-light glow bezel, fastener screws, and hinged smoked-acrylic windshield sun visor.
  - `LeftConsoleGauges`: Dual-needle `AIR PSI` brake/reservoir manometer, luminous `600V DC` line voltmeter, and chrome bat toggle + pilot strip.
  - `CabFootwellBay`: Shadowed under-dash footwell pocket with ribbed traction mat, warm courtesy glow, slanted cast-steel Dead-Man pedal, circular sanding plunger, and floor conduit.
- `src/components/console/InboxConsole.tsx` (`818` lines): Left `< 768px` mobile layout identical; overhauled `md:`/`lg:`/`xl:` desktop framing with `md:top-[38%] md:bottom-0` horizon-locked 3-column workstation grid (fixing width-percentage height squish and floating pedestal), grounded pedestal base flange, flush left-edge wing housing `LeftConsoleGauges`, widened tapered right side-sill shelf supporting enlarged cup holder & switch panel, rounded `10px` windshield/side-window gaskets, and thicker cowl horizon lip.
- `PROJECT_STATE.md`: Updated component map, Active Queue completion, and recent entries.

### 2. Verification & Split Watch (`AGENTS.md`)
- **Build & Lint:** `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Line-Budget Watch:** `InboxCabDetails.tsx` (`377`), `InboxConsole.tsx` (`818` — compact, slightly over `800` target because of inline tunnel/cup SVGs, well below `1,000`/`1,250`).
