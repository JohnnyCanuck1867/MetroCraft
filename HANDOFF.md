From: AISTUDIO_MOBILE

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`)
- **Last Session Focus:** **File Split Batch 4 — `corridorAStar.ts`, `useRouteBuilder.ts`, `cityGenerator.ts`, `civicAndSchoolGen.ts` (Pure Move)** (`Beta 1.13.8`), following **Batch 7** through **File Split Batch 3**.
- **Current Build Status:** **Verified cleanly** (`compile_applet` + `lint_applet` green; `30/30` exact SHA-256 city parity; all re-exports verified via `tsx`).
- **Immediate Next Step:** Visual/spot check of the pure-move batches (`StationBoxEditor` corner pods, stop recommender, route builder/fleet actions, A* pathing), then either discuss the **Neighbourhood Map Overlay** or split the next watchlist batch (`App.tsx`, `BuildNetworkPanel.tsx`, `trackCurveGeometry.ts`, `islandAndBeachGen.ts`, `loopClosure.ts`, `trackCorridorPlanning.ts`, `genHelpers.ts`).

---

## Session Summary — File Split Batch 2: Airport & Port Generators (`Beta 1.13.8`)

### 1. Modified & Split Files (Pure Move — Zero Behavior Change)
- `src/engine/city/airportGen.ts` (**Split**, `1,242 -> 281` lines): Thin coordinator retaining all existing re-exports (`AirportClearwayCheckOptions`, `AirportClearwayResult`, `AirportTransitBuildKind`, `checkAirportClearway`, `getAirportClearwayZoneAt`, `findAirportExpansionPlan`) and `placeAirportComplex(buf)` (dice-roll tree, exact `rng()` call order, secondary `separate_pair` handling, legacy curb loop, return object).
- `src/engine/city/airportLayoutScan.ts` (**New**, `802` lines): Extracted `AirportLayoutKind`, `AirportLoopSpec`, `AirportCandidate`, `findLongestFlatSpan`, `isNearHighwayOrWater`, `buildAirportLayoutAt`, `hasDirectThruRoadTouch`, and `scanAirportCandidates`.
- `src/engine/city/airportStamp.ts` (**New**, `286` lines): Extracted `StampAirportContext` and `stampAirportCandidate` (tile stamping, midfield bisecting road, dual CCW one-way loops + two-way exit stems, clearways & airside apron shoulder guard, `registerAirportParkwayAndStubs` / legacy `pruneDeadEndStreets`).
- `src/engine/city/portGen.ts` (**Split**, `1,143 -> 497` lines): Retained `placePortComplex(buf)` (lakefront + riverfront fallback) and re-exports `alignPortInternalSpurs` & `enforcePortRoadAccess` from `./portAccessAndAlign` (zero external import edits needed).
- `src/engine/city/portAccessAndAlign.ts` (**New**, `668` lines): Extracted `alignPortInternalSpurs` and `enforcePortRoadAccess`.

### 2. Verification
- **30-Seed SHA-256 Parity (`seeds = 1001 + i * 7919`):** `30/30` **identical byte-for-byte** (covers `single`, `midfield_unified`, `midfield_pair`, `separate_pair`, `lakefront`, `riverfront`).
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.

### 3. Remaining `> 1,000`-Line Watchlist
- `src/engine/stopPlacement.ts` (`1,178`), `src/components/StationBoxEditor.tsx` (`1,151`), `src/engine/routing/corridorAStar.ts` (`1,148`), `src/hooks/useRouteBuilder.ts` (`1,146`), `src/App.tsx` (`1,103`), `src/components/panels/BuildNetworkPanel.tsx` (`1,093`), `src/engine/tracks/trackCurveGeometry.ts` (`1,092`), `src/engine/city/islandAndBeachGen.ts` (`1,076`), `src/engine/routing/loopClosure.ts` (`1,070`), `src/engine/tracks/trackCorridorPlanning.ts` (`1,047`).

---

## Prior Context (Preserved from `AISTUDIO_LAPTOP`)
- **File Split Batch 1 (Renderers):** `renderWorldBase.ts` (`1,347 -> 203`), `renderRegionalRail.ts` (`151 -> 220`), `renderSurfaceRoads.ts` (`739`), `renderHighwaysAndRamps.ts` (`405`), `renderWorldComplexes.ts` (`1,278 -> 498`), `renderCivicAndPortComplexes.ts` (`796`). Visual verification gate still noted as pending by user.
- **Portlands / Airport / Bypasses:** `portGen` post-Phase-3 with `2`-arm `Tier 2` U-loop and `enforcePortRoadAccess` post-Phase-4 (`0` tiles `> 4` Manhattan tiles); `airportClearway` short-ends only + `2+1` runway/apron split + `simDemandAndTod`/`simEconomyAndReputation`/`stopPlacement` terminal-only demand; `corridorManifest` & `superblockSubdiv` arterial bypass clearance.
- **SpeedDrum UI:** `0–6×` ruler wheel + square bays.

---

## Session Summary — Batch 2: Overpass, Campus Junction & Airport Road Polish (`Beta 1.13.8`)

### 1. Modified Files (`Keep`)
- `src/engine/city/corridorManifest.ts`: Added `±4` bend-transition clearance around non-ramp crossing arterials (`nonRampXs` / `nonRampYs`) in `hForbidden` / `vForbidden` so primary arterials cross highways either fully straight or fully `45°`.
- `src/engine/city/superblockSubdiv.ts`: Added `isNearBendTransition` (`±2` tiles around highway `axisByPos` transitions) to skip placing non-pinned Phase 3 local/collector streets mid-bend, plus a `universityTileSet`-scoped `1`-tile parallel sliver guard inside `canStampSubdivLand`.
- `src/engine/render/renderHighwaysAndRamps.ts`: Replaced blunt per-tile overpass rectangles with unified single/divided bridge decks clipped flush to the exact `3.0T + 5px` mitered highway ribbon polygon (`computeOffsetVertices` / `traceRibbonPolygon`); removed unused `getEffectiveSurfaceRoadTierAt` import.
- `src/engine/city/campusAndPoiGen.ts`: Pruned isolated `deg <= 1` campus-loop tip teeth after stamping `loopTiles`.
- `src/engine/city/airportParkwayStubs.ts`: Pruned isolated `deg <= 1` `curbLoopTiles` teeth hanging off concave L-terminal corners (unmarking `airportFrontageSet` / `MASK_MACRO_FRONTAGE`).
- `src/engine/city/airportLayoutScan.ts`: Added mild `-35` penalty in `scoreCandidate` when a planned arterial runs flush against a runway's outer edge with zero shoulder.
- `src/engine/render/renderTransitInfra.ts`: Wrapped long `convention` POI names (`> 22` chars) onto 2 centered lines above the building so Airport Convention Centre labels stay clear of adjacent road curves.

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- `bendCrossHits`: **`66 -> 2`** (only remaining case is `s=8920` `y=100`, a pinned `sharedBridgeRow` hitting the first row of a `NW` bend — handled visually by the ribbon clip; optional follow-up: add `sharedBridgeRows` to `vForbidden`).
- `univDeadEndBars`: **`1 -> 0`**.
- `airportCurbNotches`: **`39 -> 0`**.
- `airportFlushRunwayArterials`: **`18 -> 14`**.
- `disconnectedSeeds`: **`0/30`**, `portOver4`: **`0`**.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.

---

## Session Summary — Batch 3: Waterfront Tight-Grid Growth, East-Bank Pocket & Twin-Block Historic Market (`Beta 1.13.8`)

### 1. Modified Files (`Keep`)
- `src/types/game.ts` (`860` lines): Added optional `secondaryRect` and `bisectAxis?: 'H' | 'V'` fields to `POI`.
- `src/engine/cityGenerator.ts` (`826` lines): Hoisted `getBayShoreY`, added `harbourfrontLobe`, `riverMouthOldTownLobe`, and smaller opposing `eastBankPocketLobe`, plus waterfront density continuity flush to the bay & river edge (without overriding parks, islands, or industrial zones).
- `src/engine/city/superblockSubdiv.ts` (`865` lines): Added bounded coastal-band `3–4` tile `Tier 1` infill (`tryStampCoastalLocal` + H/V sub-block splits + shore-hugging local street) while leaving `Tier 3/4` arterials continuous and northern suburbs at `5–8` tile spacing.
- `src/engine/city/civicAndSchoolGen.ts` (`1,097` lines — **> 1,000 watch**, up from `898`): Added `placeTwinBlockHistoricMarket` targeting `~5–22` tiles north of `getBayShoreY` between downtown and river mouth, flanking an intact through-street (`isThroughStreetSegment`: requires both ends reach `tier >= 2` or a 4-way crossing so dead-end pruning never removes it), with seeded street/city-anchored names.
- `src/engine/render/renderCivicAndPortComplexes.ts` (`874` lines): Expanded viewport culling for `poi.secondaryRect` and rendered warm red-brick Victorian market halls, slate gabled roofs, amber clerestory skylights, awnings, and cobblestone plazas across both blocks without covering the bisecting street.
- `src/engine/render/renderTransitInfra.ts` (`440` lines): Added `'historic_market'` to `isCivicComplex`, skipped emoji over the bisecting street, and anchored the amber-gold label above the topmost hall.
- `src/engine/sim/simDemandAndTod.ts` (`465` lines): Exported `getSeasonalMarketMultiplier(_day)` (`1.0` stub hook for future Seasons/Events) and `getMarketShiftMultiplier(opSlot, day)` (Midday `1.22×`, Evening `1.28×`, Weekend `1.25–1.38×`), and boosted `demandArr` on both hall blocks (`>= 36 + 28`) and adjacent bisecting street tiles (`>= 34 + 18`).
- `src/engine/sim/simEconomyAndReputation.ts` (`706` lines): Applied `getMarketShiftMultiplier * getSeasonalMarketMultiplier` to routes serving a `historic_market` tile or bisecting street.
- `src/engine/stopPlacement.ts` (`1,187` lines — **> 1,000 watch**, up from `1,178`): Extended `+24` `poiBonus` (`"High Demand"`) across both `historic_market` hall rects and the bisecting Market Street.

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- `disconnectedSeeds`: **`0/30`**.
- `transitionHits` (highway bend-transition crossings): **`0`**.
- `marketPlaced`: **`30/30`** (`3×4+3×4(V): 16`, `4×3+4×3(H): 7`, `3×3+3×3(V): 5`, `3×3+3×3(H): 1`, `4×2+4×2(H): 1`).
- `marketStreetOverwrites`: **`0/30`** (intact through-street on every seed).
- `marketDemandChecksOk`: **`30/30`**; `computeRecommendedRowStops` verified on seed `1001` (`St. Eglinton Market`: `x=144, y=166` bisecting street, `demand=96`, `score=193`, `reason="Cross-St + High Demand"`).
- `westWaterfrontUrbanPct`: **`76.8%`**, `eastPocketUrbanPct`: **`86.7%`**.
- `coastalRoadPct`: **`32.7%`** vs `northSuburbRoadPct`: **`24.2%`** (tighter coastal grid, wider northern suburbs).
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.

### 3. Observations Logged (Out of Scope for Batch 3)
- `portOver4`: `2` tiles on seed `198976` (`(162, 81–82)`, 5 Manhattan tiles from the curved ravine collector `(159, 79)` / arterial `(157, 81)` — untouched during Batch 3, worth inspecting in `portAccessAndAlign.ts` if desired).
- `civicAndSchoolGen.ts` (`1,097` lines) & `stopPlacement.ts` (`1,187` lines) are both above `1,000` (under the `1,250` split trigger).

---

## Session Summary — Batch 4: POI Cluster Spacing & Road Stitching Polish (`Beta 1.13.8`)

### 1. Modified Files (`Keep`)
- `src/engine/city/superParcelGen.ts` (`526` lines): Added `isClearOfMacroFacilities(..., 3)` checking `universityTileSet` & `airportTileSet` in `canPlaceSuperRect` and regional Mall placement so Phase 1B super-parcels never wedge into the University L-notch.
- `src/engine/city/campusAndPoiGen.ts` (`539` lines): Only prune `deg === 0` singletons during pre-road Phase 1A (`deg <= 1` when roads exist), registered `univ_south` & `univ_east` connector stubs alongside `univ_north`/`univ_west`, and updated `ensureUniversityRoadAccess` to connect both ends of the library frontage road so `pruneDeadEndStreets` can't strip it.
- `src/engine/city/roadGridGen.ts` (`608` lines): Called `ensureUniversityRoadAccess(buf, universityComplex)` right after the final `pruneDeadEndStreets(buf)` alongside `enforcePortRoadAccess(buf, portComplex)`.
- `src/engine/city/civicAndSchoolGen.ts` (`1,102` lines — **> 1,000 watch**): Removed speculative Phase 1A `airportStubs` ray anchors (and unused `isParallelToPlannedArterial`) from `placeAirportConventionCentreOnParkway` so it anchors strictly on realized roads or falls back to Phase 4; added `3`-tile University / `2`-tile Airport clearance to `tryStampSchool`.
- `src/engine/city/superblockSubdiv.ts` (`908` lines): Precomputed an 8-tile `macroPoiHalo` BFS mask around clustered macro POIs (`universityTileSet`, `MASK_SUPER_PARCEL`, non-clearway `MASK_MACRO_HARD`) so Phase 3 `Tier 1` locals and through-streets stitch across `zone=1` gaps between them.

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- `disconnectedSeeds`: **`0/30`**, `transitionHits`: **`0`**.
- `marketPlaced`: **`30/30`**, `marketStreetOverwrites`: **`0/30`**.
- `airportConvPlaced`: **`30/30`**, `airportConvNoRoad`: **`0/30`** (eliminates floating convention centres).
- `mallTooCloseToUniv`: **`0/30`**, `schoolTooCloseToUniv`: **`0/30`**.
- `univMinContact`: **`4`**, `univAvgContact`: **`14.0`**, `univNoLoopSeeds`: **`0/30`**, `univHaloRoadPctAvg`: **`35.4%`**.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.

---

## Session Summary — Batch 5: Port Pier Bridge-Clearance & Historic Dockside Neighbourhood (`Beta 1.13.8`)

### 1. Modified Files (`Keep`)
- `src/engine/render/renderCivicAndPortComplexes.ts` (`904` lines): Added `isOpenWaterNoRoad` (`zoneArr === 0 && roadTierArr === 0 && !portSet`) for both `'S'` lakefront and `'E'` riverfront port piers, cranes, and docked freighters; skipped anchor tiles on roads or adjacent (`±1`) to bridge decks; selected up to `3` well-spaced (`>= 4` tiles apart) unobstructed berths; nudged the `⚓ Port of ...` banner label off crossing bridge decks.
- `src/engine/city/portGen.ts` (`623` lines): Added `seedDocksideNeighbourhood(buf, port)` called before returning both lakefront and riverfront ports—upgrades only bare `zone=1` land (`roadTierArr === 0`, outside port/rail/park/macro footprints, within `3` tiles of an existing surface road) into low-rise working-class dockside `zone 2` residential and road-frontage `zone 3` commercial (`density 1–2`), including a smaller east-bank bridgehead pocket across riverfront crossings.

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- `riverPorts`: **`4`**, `lakePorts`: **`26`**, `totalPiers`: **`90`**, `pierRoadHits`: **`0`**.
- `avgDocksideResCommTiles`: **`109.2`** tiles around ports (organic low-rise dockside + bridgehead).
- `disconnectedSeeds`: **`0/30`**, `transitionHits`: **`0`**, `marketPlaced`: **`30/30`**, `marketStreetOverwrites`: **`0/30`**, `airportConvNoRoad`: **`0/30`**, `univNoLoopSeeds`: **`0/30`**.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.

---

## Session Summary — Batch 6: Arterial-Snapped Old Downtown & East-Bank Waterfront Bounds (`Beta 1.13.8`)

### 1. Modified Files (`Keep`)
- `src/engine/cityGenerator.ts` (`864` lines): Derived `riverNorthArterialY` (southmost `corridorManifest.hArterials` row in `[riverMouthY - 42, riverMouthY - 12]`, capturing `h5`) and `eastBankArterialX` (westmost `corridorManifest.vArterials` column in `[riverMouthX + 12, riverMouthX + 44]`, capturing `v5`) — using `hArterials`/`vArterials` rather than `majorArterialYs`/`majorArterialXs` so `h5` is always included. Added `inWestRiverMouthFrame` (`y >= riverNorthArterialY && distShore >= 0 && x >= dtX - 8 && x < ravineX`) and replaced the fixed `distShore <= 20/18` + `x <= ravineX + 24` cap on `inEastBankPocketBand` with `y >= riverNorthArterialY && distShore >= 0 && x > ravineX && x <= eastBankArterialX`. Kept density graded (`2–3` west bank / Old Downtown, `1–2` east-bank riverside pocket) with boosted corner-commercial (`zone 3`) frontage within `2` tiles of the framing arterials and shoreline while preserving industrial, park, and port exclusions.

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- `westFrameUrbanPct`: **`95.4%`**, `eastFrameUrbanPct`: **`97.1%`**, `eastDensityOver2`: **`0`**.
- `marketPlaced`: **`30/30`**, `marketStreetOverwrites`: **`0/30`**, `disconnectedSeeds`: **`0/30`**.
- Seed `1001` ASCII confirmed flush fill up to `hFrameY=137` and `vFrameX=197` with commercial arterial frontage and clean stop at the framing arterials.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.

---

## Session Summary — Batch 7: Airport District Apron, Randomized Shoreline/Islands & Multi-Island Direct Ferry Routes (`Beta 1.13.8`)

### 1. Modified Files (`Keep`)
- `src/types/game.ts` (`861` lines): Added optional `ferryRoutes?: FerryRoute[]` to `GameState` (keeps existing `ferryRoute`, `ferryTerminals`, `ferryWaterPath` backward-compatible).
- `src/engine/city/genHelpers.ts` (`1,004` lines — **> 1,000 watch**): Added optional `getBayShoreY?: (x: number) => number` on `CityGridBuffers`.
- `src/engine/city/superblockSubdiv.ts` (`910` lines) & `src/engine/city/civicAndSchoolGen.ts` (`1,104` lines — **> 1,000 watch**): Switched duplicated hardcoded `getBayShoreY` formulas to read `buf.getBayShoreY` so coastal tight-grid infill and Historic Market stay synced with the randomized shoreline.
- `src/engine/cityGenerator.ts` (`1,125` lines — **> 1,000 watch**): Randomized shoreline phase/frequency/amplitude clamped to `[GRID_H - 33, GRID_H - 15]` and stored `getBayShoreY` on `buf`; replaced fixed 1–2 southern ellipses with `1–3` (`25%/50%/25%`) domain-warped (`fbm2`) organic islands across a wider bay envelope with `< 10`-tile speck cleanup and primary fallback; wired `ferryRoutes` into `GameState`; added post-road **Airport District Apron** zoning pass (strictly bare `zone=1`, `roadTier=0`, skipping `midfieldLoopCells`/`highwayBufferSet`/POIs/parks): `zone=5` greenbelts in `airportClearwaySet` + `airportApproachSet`, low-rise `zone=3` hotel/commercial strips (`density 1–2`) along `parkwayTiles` & nearby `Tier 3/4` arterials, and `fbm2`-patched light industrial/cargo (`zone=4, density 1`) flanking outer runways.
- `src/engine/city/ferryGen.ts` (`491` lines): Grouped `islandTileSet` into BFS connected components sorted closest-first to `mainlandDock`, placed a `2×2` ferry dock on every qualifying island (`>= 16` tiles, distinct names like `Centre/West/East Island Dock`), and computed a separate direct `FerryRoute` originating from the Mainland Terminal for each island dock.
- `src/engine/render/renderTransitInfra.ts` (`448` lines): Drew every route polyline in `gameState.ferryRoutes` (falling back to single `ferryWaterPath` for legacy saves).
- `src/utils/storage.ts` (`627` lines): Preserved optional `raw.ferryRoutes` on save load.

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- `shoreRangeY`: **`[160, 178]`**, `islandCounts`: **`{ 1: 8, 2: 15, 3: 7 }`** (`minIslArea = 34`, `maxIslArea = 163`), `beachSeeds`: **`30/30`**.
- `ferryRouteCounts`: **`{ 1: 8, 2: 15, 3: 7 }`** (1-to-1 with every island), `ferryMissingMainlandOrigin`: **`0`**, `ferryShortRoutes`: **`0`**, `ferryLandCrossings`: **`0`**.
- `avgApronGreen`: **`63.1`**, `avgApronHotel`: **`127.5`**, `avgApronCargo`: **`153.7`**, `apronRoadHits`: **`0`**, `airportsWithZeroApron`: **`0`**.
- `marketPlaced`: **`30/30`**, `marketStreetOverwrites`: **`0/30`**, `disconnectedSeeds`: **`0/30`**.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors (caught and fixed missing `ferryRoutes` return type in `ferryGen.ts`).
- **Watchlist note:** `cityGenerator.ts` crossed `1,000` lines (`1,125`), alongside `civicAndSchoolGen.ts` (`1,104`) and `genHelpers.ts` (`1,004`) — all below the `1,250` split trigger.

---

## Session Summary — File Split Batch 3: `stopPlacement.ts` & `StationBoxEditor.tsx` (`Beta 1.13.8`)

### 1. Modified & Split Files (Pure Move — Zero Behavior Change)
- `src/engine/stopPlacement.ts` (**Split**, `1,187 -> 432` lines): Retains safety-island/loop/streetcar stop checks, route/curb direction helpers, `DisplayStopMarker`/`CurbStopCluster`, `collectCurbStopClusters`, `collectDisplayedStops`, `findClosestCurbPathIndex`, `findClosestPathIndex`, and re-exports `RowStopCandidate`, `buildRouteStopsList`, and `computeRecommendedRowStops` from `./stopRecommender` (zero external import changes).
- `src/engine/stopRecommender.ts` (**New**, `773` lines): Extracted `isNearZonedOrPoi`, `isStopNearIntersection`, `isImmediatelyAdjacentToLeftTurn`, `getBestCrossStreetTier`, `buildRouteStopsList`, `RowStopCandidate`, and `computeRecommendedRowStops`.
- `src/components/StationBoxEditor.tsx` (**Split**, `1,151 -> 739` lines): Retains state, validation, delta-cost calculations, and action handlers; delegates corner pod rendering to `./station/StationBoxPods`.
- `src/components/station/StationBoxPods.tsx` (**New**, `629` lines): Pure presentational corner pods (`EditBoxTool`, `NudgeResult`, `StationBoxTopPod`, `StationBoxBottomLeftPod`, `StationBoxAmenitiesPod`).

### 2. Verification & Remaining `> 1,000`-Line Watchlist
- **Seed `198976` `portOver4` re-check:** **`0/31`** seeds (`198976` + 30 test seeds) have any port tile `> 4` Manhattan tiles from a surface road — resolved naturally by Batch 7's shoreline/river-mouth randomization.
- **Runtime re-export check:** `buildRouteStopsList`, `computeRecommendedRowStops`, and `collectCurbStopClusters` load and execute cleanly via `tsx` with zero circular init issues.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors (matched `StationBoxTopPodProps.statusText?: string`).
- **Remaining `> 1,000`-line files (all under `1,250`):** `corridorAStar.ts` (`1,148`), `useRouteBuilder.ts` (`1,146`), `cityGenerator.ts` (`1,125`), `civicAndSchoolGen.ts` (`1,104`), `App.tsx` (`1,103`), `BuildNetworkPanel.tsx` (`1,093`), `trackCurveGeometry.ts` (`1,092`), `islandAndBeachGen.ts` (`1,076`), `loopClosure.ts` (`1,070`), `trackCorridorPlanning.ts` (`1,047`), `genHelpers.ts` (`1,004`).

---

## Session Summary — File Split Batch 4: Routing, Route Builder, City & Civic Generators (`Beta 1.13.8`)

### 1. Modified & Split Files (Pure Move — Zero Behavior Change)
- `src/engine/routing/corridorAStar.ts` (**Split**, `1,148 -> 676` lines): Retains A* kernel, rail/streetcar step expansion, and `findCorridorPath`; re-exports `RailCellEntry`, `buildRailTrackMap`, and `getAvailableRailTiersAtTile` from `./corridorAStarHelpers` (zero external import edits).
- `src/engine/routing/corridorAStarHelpers.ts` (**New**, `590` lines): Extracted `PathNode`, `RailCellEntry`, `buildRailTrackMap`, `getAvailableRailTiersAtTile`, `buildBlockedFencePairs`, `BusStepContext`, and `expandBusCorridorStep`.
- `src/hooks/useRouteBuilder.ts` (**Split**, `1,146 -> 632` lines): Retains route drawing, branching, undo, commit, auto-finish, mirror-return, closing leg, update, and stop regeneration; composes `useRouteFleetActions` and re-exports `getBestVehicleSpecForDepot`, `routeServesCentreIsland`, and `checkVehicleCompatibilityForRoute` (zero external import edits).
- `src/hooks/useRouteFleetActions.ts` (**New**, `577` lines): Extracted `getBestVehicleSpecForDepot` and `useRouteFleetActions` (`handleCopyRouteAsExpress`, `handleCopyRouteAsOvernight`, `handleSetRouteAllocation`, `handleDispatchFleet`, `handleReturnFleet`, `handleDeleteRoute`, `handleReopenMandatedRoute`).
- `src/engine/cityGenerator.ts` (**Split**, `1,125 -> 442` lines): Orchestrator calling `createTerrainContext`, `populateTerrainIslandsAndZoning`, Phase 1A/2/1B/3/4, and `applyAirportDistrictApron`; retains all re-exports (`idxOf`, `inBounds`, `mulberry32`, `computeCityPopulation`, `computeWaterFerryPath`).
- `src/engine/city/terrainAndZoningGen.ts` (**New**, `802` lines): Extracted `TerrainNoiseAndLobesContext`, `CorridorManifestSummary`, `createTerrainContext`, `populateTerrainIslandsAndZoning`, and `applyAirportDistrictApron` (exact `rng()` call order preserved).
- `src/engine/city/civicAndSchoolGen.ts` (**Split**, `1,104 -> 488` lines): Retains `placeCivicPoisAndSchools` and re-exports `placeAirportConventionCentreOnParkway` from `./civicPlacementHelpers` (zero external import edits).
- `src/engine/city/civicPlacementHelpers.ts` (**New**, `705` lines): Extracted `TileLegalityOpts`, `placeAirportConventionCentreOnParkway`, `createCivicPlacementHelpers`, `CivicPlacementHelpers`, `placeTwinBlockHistoricMarket`, and `placeSchoolsAndPocketParks`.

### 2. Verification & Remaining `> 1,000`-Line Watchlist
- **30-Seed SHA-256 Parity (`seeds = 1001 + i * 73`):** **`30/30` exact byte-for-byte match** (`mismatches: []`).
- **Runtime re-export check:** Verified live via `tsx` for `corridorAStar`, `civicAndSchoolGen`, and `useRouteBuilder` exports with zero circular init issues.
- **Build & Lint:** Co-executed `compile_applet` + `lint_applet` (`tsc --noEmit`) green with zero errors.
- **Remaining `> 1,000`-line files (all under `1,250`):** `src/App.tsx` (`1,103`), `src/components/panels/BuildNetworkPanel.tsx` (`1,093`), `src/engine/tracks/trackCurveGeometry.ts` (`1,092`), `src/engine/city/islandAndBeachGen.ts` (`1,076`), `src/engine/routing/loopClosure.ts` (`1,070`), `src/engine/tracks/trackCorridorPlanning.ts` (`1,047`), `src/engine/city/genHelpers.ts` (`1,004`).
