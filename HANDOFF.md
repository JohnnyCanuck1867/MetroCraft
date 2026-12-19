From: AISTUDIO_MOBILE

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`, synced across `metadata.json`, `index.html`, `AGENTS.md`, `PROJECT_STATE.md`)
- **Last Session Focus:** **Pure-Move Splits** — `airportGen.ts` (`1,283` → `848` + `airportClearway.ts` `277` + `airportExpansion.ts` `188`) and `macroReservation.ts` (`1,089` → `669` + `airportParkwayStubs.ts` `441`) (`Beta 1.13.8`).
- **Current Build Status:** **10/10 SHA-256 seed parity** (exact byte-for-byte worldgen match pre- vs post-split on seeds `1, 3, 7, 19, 42, 108, 256, 512, 1024, 2026`); `compile_applet` + `lint_applet` verified green.
- **Immediate Next Step:** User approves **Batch 2 (`Stage B: #4 Road Network Randomness`)** or requests optional split of `islandAndBeachGen.ts` (`1,076`) / `genHelpers.ts` (`986`).

---

## Batch 1 — Worldgen Pipeline Overhaul (`Stage A`) (`Beta 1.13.8`)

### 1. Created Files (`New` / `Split`)
- `src/engine/city/macroReservation.ts` (**New**, `648` lines): Exports `MaskFlag` bitflags (`MASK_WATER`, `MASK_ISLAND`, `MASK_MACRO_HARD`, `MASK_CLEARWAY`, `MASK_MACRO_FRONTAGE`, `MASK_RAIL_CORRIDOR`, `MASK_RAIL_STATION`, `MASK_SUPER_PARCEL`), `ConnectorStub`, `createReservationMask`, `ensureReservationState`, `hasMaskFlag`, `markSetOnMask`, `markRectOnMask`, `getConsecutiveRailOverlapLen`, `canBridgeWaterSpanForBuf`, `isPlannedHighwayTile`, `connectStubToMainNetwork` (straight-ray + BFS at exact `stub.tier`), and `registerAirportParkwayAndStubs` (midfield dual-end stubs + single-runway axial/perpendicular frontage stubs).
- `src/engine/city/corridorManifest.ts` (**New**, `493` lines): Exports `CorridorManifest`, `createCorridorManifest` (early highway/arterial planning synced into zoning `corridorBoost` + `buf.plannedHighways`), and `realizeCorridorManifest` (`Tier 5` highways, `2×2` `Tier 6` ramps, `Tier 3/4` 2-lane arterials with atomic `±1` clearway/POI shifts, `sharedBridgeRows`, and highway/arterial `ConnectorStub`s).
- `src/engine/city/superParcelGen.ts` (**New**, `503` lines): Extracted Phase 1B `placePhase1BSuperParcels` placing two `6×6` Anchor Major Parks, `6×6` Exhibition Fairgrounds, outer-suburban `7×8`/`8×7` Metro Zoo (`>= 65` tiles), and `3–4` contiguous Regional Malls (`<= 6×6`) right after Arterials (`MASK_SUPER_PARCEL`).
- `src/engine/city/superblockSubdiv.ts` (**New**, `421` lines): Phase 3 `subdivideSuperblocksAndConnectStubs` subdividing open superblocks at Stage-A `~5`-tile cadence (`Tier 2` Collectors / `Tier 1` Locals) respecting `ReservationMask`, shifting `±1` on `>= 4`-tile longitudinal RR overlaps, connecting remaining `ConnectorStub`s, punching district through-streets, and syncing highway overpass grades.

### 2. Modified Files (`Keep` / `Overhauled`)
- `src/engine/cityGenerator.ts` (**Overhauled**, `656` lines): Enforces Phase 1A (`buf.isPreRoadPhase = true`: `placeUnionHub` -> `generateRegionalRailLines` -> `placeAirportComplex` -> `placeUniversityComplex` -> `placePortComplex` -> `placeFerryTerminalsAndRoute` -> `placeLakeshoreMarina`) -> Phase 2 (`realizeCorridorManifest`) -> Phase 1B (`placePhase1BSuperParcels`) -> Phase 3 (`subdivideSuperblocksAndConnectStubs`) -> Phase 4 (`placeCivicPoisAndSchools`, `finalizeRoadAndRailNetwork`, `classifyRegionalCrossings`, `placeBeachesMarinaAndIslandLife`). Removed unreferenced `generateCityGrid` import.
- `src/engine/city/roadGridGen.ts` (**Overhauled**, `558` lines): Replaced old monolithic brute-force `generateCityGrid` (`1,056` -> `558` lines) with Phase 4 `finalizeRoadAndRailNetwork` (`applyConcessionHighwayConversionPass`, `seedRegionalStationVillages`, dead-end/divided-arterial cleanup, trapped rural/border edge-scrap drop + BFS connectivity bridge/prune, overpass revalidation, bridge sync, and `<= 4`-tile rural pocket reversion).
- `src/engine/city/genHelpers.ts` (**Keep**, `951` lines): Extended `CityGridBuffers` with optional `isPreRoadPhase`, `reservationMask`, `connectorStubs`, `plannedHighways`; updated `findNonRoadParcel` to guard against `MASK_*` and `plannedHighways`.
- `src/engine/city/regionalRailHazards.ts` (**Keep**, `632` lines) & `src/engine/city/regionalRailCurveSolver.ts` (**Keep**, `705` lines): Reads planned interchange coordinates from `buf.plannedHighways` during pre-road Phase 1A (`seedPlannedInterchangeHazards`), updated `findClearRegionalParcel` for `buf.isPreRoadPhase`, and split `stampRegionalRowMaskAndStubs` vs `seedRegionalStationVillages`.
- `src/engine/city/airportAndHubGen.ts` (**Keep**, `184` lines): Updated `placeUnionHub` for `buf.isPreRoadPhase`, stamped `MASK_RAIL_STATION`/`MASK_RAIL_CORRIDOR`, and emitted `union_hub_north_frontage` stub.
- `src/engine/city/airportGen.ts` (**Keep**, `1,259` lines): Added mask/`plannedHighways`/`isPreRoadPhase` guards and delegated parkway/curb-loop + `ConnectorStub` setup to `registerAirportParkwayAndStubs`. *(See Split Watch below — crossed `1,250` trigger by 9 lines.)*
- `src/engine/city/campusAndPoiGen.ts` (**Keep**, `455` lines): Updated `placeUniversityComplex` for `buf.isPreRoadPhase`, `radius <= 12` (+ `{ x: 66, y: 56 }`), and two `university` `ConnectorStub`s (`MASK_MACRO_HARD`).
- `src/engine/city/portGen.ts` (**Keep**, `522` lines) & `src/engine/city/ferryGen.ts` (**Keep**, `356` lines): Added mask/`plannedHighways`/`isPreRoadPhase` guards and emitted `port` / `ferry` `ConnectorStub`s.
- `src/engine/city/islandAndBeachGen.ts` (**Keep**, `1,041` lines): Promoted `findTier2Spur` / `buildPoiOccupiedSet` / `isMarinaTileBlocked`, exported `placeLakeshoreMarina` for Phase 1A pre-road placement (`marina` stub + skip re-run inside `placeBeachesMarinaAndIslandLife`), restored `roadGradeArr` and `registerPoiFootprint`.
- `src/engine/city/civicAndSchoolGen.ts` (**Split/Cleaned**, `938` -> `705` lines): Removed moved `> 4×4` Zoo/Exhibition/Mall code (`superParcelGen.ts`), added mask/`plannedHighways` legality checks, and added block-interior `2×2`–`4×4` Pocket Parks (`allowOverwriteLocal: false`).

### 3. Multi-Seed Verification, Observations & Split Watch
- **10-Seed Verification (`195403, 42, 1001, 7777, 99999, 2026, 314159, 8888, 12345, 55555`):**
  - `10/10` single connected surface road component (`10,488–10,748` surface tiles, `100%` match).
  - `10/10` full macro & super-parcel spawn: `univ=true`, `air=true`, `port=true`, `ferry=2`, `mar=1`, `zoo=1`, `exh=1`, `mall=4`, `ap=2`, `sch=11–12`.
  - `maxOverlap <= 3` (`0` longitudinal RR overlaps `>= 4`), `orphanedUrban === 0`, `pwDeadEnds === 0`, `114–151` classified RR crossing tiles (`road_overpass`, `rail_overpass`, `at_grade`).
- **Pre-Road Bug & Fix Note:** Downstream Phase 1A generators originally checked `roadTierArr.some(...)`, which triggered falsely once Airport stamped its midfield parkway. Fixed via explicit `buf.isPreRoadPhase` flag across `CityGridBuffers`, `genHelpers`, and Phase 1A placers. Also fixed single-runway airport frontage dead-ends by emitting axial curb stubs when unobstructed.
- **Split Watch (`AGENTS.md`):**
  - **Exceeds `1,250`:** `airportGen.ts` (`1,259` lines — recommended next pure split: extract `findAirportExpansionPlan` into `airportExpansionGen.ts` once approved).
  - **Above `1,000` flag:** `stopPlacement.ts` (`1,172`), `StationBoxEditor.tsx` (`1,151`), `renderWorldComplexes.ts` (`1,146`), `App.tsx` (`1,103`), `corridorAStar.ts` (`1,053`), `trackCorridorPlanning.ts` (`1,047`), `islandAndBeachGen.ts` (`1,041`), `loopClosure.ts` (`1,018`). *(Note `roadGridGen.ts` dropped from `1,056` -> `558` lines and `civicAndSchoolGen.ts` from `938` -> `705` lines.)*
- **Immediate Next Step:** Visual map verification of Batch 1 (Stage A), optional pure split of `airportGen.ts` expansion planner, then `"Go"` for **Batch 2 (`Stage B: #4 Road Network Randomness` — variable block cadence, staggered T-junctions, 45° diagonal highways)**.

---

## Batch 1 Follow-Up — Stage A Visual Cleanup (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Fixes)
- `src/engine/city/macroReservation.ts` (**Keep**, `832` lines): Updated `connectStubToMainNetwork` with `applyPathTiles`, perpendicular straight-ray joins, `options?.straightRayOnly` gate for Phase 2, and a binary-min-heap turn-penalized straight-first Dijkstra (`turnPenalty=14`, `clearwayPenalty=16`, `parallelBesidePenalty=18`). Updated `registerAirportParkwayAndStubs` so non-bisecting terminals lay one straight tangent frontage line and `wantsCurbLoop` checks `!hasParallelSurfaceRoadNeighbor(...)` so Tier 1 curb loops never glue beside Airport Pkwy (`seed=512` fix).
- `src/engine/city/corridorManifest.ts` (**Keep**, `497` lines): Removed `curDelta = ±1` sideways arterial swerves and `2×2` overlap notches in `stampCorridor`; passed `{ straightRayOnly: true }` in Phase 2; added post-`realizedCorridors` cleanup stripping redundant non-airport/non-port `MASK_MACRO_FRONTAGE` `Tier 1/2` segments running 1 tile parallel-adjacent on matching axis to realized `Tier 3/4` arterials (`seed=1024` university south loop fix).
- `src/engine/city/genHelpers.ts` (**Keep**, `983` lines): In `cleanDividedArterialPairsAndTransitions`, handled orphan 1-tile-wide `axis === 'X'`/`''` `Tier 3/4` tiles in Pass 1 (`seed=3`); generalized Pass 2 `trimDeadEndDividedStub` (`step <= 14`, 2 passes, preserving map-edge bounds) to trim clearway/mid-block/water dead-end divided stubs back to the nearest cross-street; fixed swapped `isHoriz` longitudinal scan offsets in Pass 3 `snapAxisTransitions`, enforced matching `roadAxisArr`, extended `backDist <= 12`, added outer-side parallel road/frontage guards in `canPaintTwinLand`, and removed single-tile `narrowTier` fallback mutation.
- `src/engine/city/superblockSubdiv.ts` (**Keep**, `431` lines): Sorted `ConnectorStubs` by facility priority (`airport_parkway` -> `union_hub` -> `port` -> `university` -> others) and descending `tier` before Phase 3 `connectStubToMainNetwork`.
- `src/engine/city/roadGridGen.ts` (**Keep**, `562` lines): Ran two converging passes of `cleanDividedArterialPairsAndTransitions` + `pruneDeadEndStreets` + `revalidateHighwayOverpasses()` before Step 4 connectivity BFS; fixed Step 4 bridge loop to set `visitedRoad[cur] = 1` alongside `mainSurfaceSet.add(cur)` so newly created `<= 8`-tile bridges are not erased as tiny islands (`seed=256`).

### 2. Verification & Split Watch Update
- **15-Seed Audit** (`1, 3, 7, 19, 42, 77, 108, 123, 256, 512, 777, 1024, 2026, 31415, 99999`) + **`1..30` Connectivity Sweep:**
  - `15/15` (and `30/30` sweep): `comps=1` (single connected surface road network).
  - `15/15`: `dead34=0`, `parBlobs=0`, `longRail=0`, `univ=1`, `air=1`, `port=1`, `ferry=2`.
  - Airport ASCII crops checked on `seed=256` and `seed=512`: straight midfield/tangent parkways, clean right-angle connectors, zero staircases, zero clearway stumps.
- **Split Watch Updates (`AGENTS.md`):** `airportGen.ts` (`1,259`, exceeds `1,250` trigger); `genHelpers.ts` (`983`) and `macroReservation.ts` (`832`) noted approaching `1,000` (above `800` ideal, under `1,000` flag).
- **Immediate Next Step:** User visually re-checks Stage A map output, then gives `"Go"` for **Batch 2 (`Stage B: #4 Road Network Randomness`)**.

---

## Batch 1 Follow-Up 2 — Airport Access, 2-Tile Runway End Buffer & Symmetrical Portway (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Fixes)
- `src/engine/city/airportGen.ts` (**Keep**, `1,278` lines): Fixed asymmetric vertical-runway scan bounds (`padX`/`padY`) in `collectClearwayIndicesForRunways`; split return into `{ roadClearway, approachZoneClearway }` so runway ends keep tiles `1–2` strictly clear of roads (allowing surface roads on tile `3+`, forcing 2-tile divided roads onto tiles `3–4` never `2–3`) while keeping landing/takeoff approach tiles `1–5` clear of zoned buildings (`zone 2/3/4 -> 1`). Lateral `1–3` clearway unchanged; player transit `checkAirportClearway` rules unchanged.
- `src/engine/city/macroReservation.ts` (**Keep**, `1,030` lines): Added optional `twinDx`/`twinDy` to `ConnectorStub` and symmetric twin-lane straight-ray extension in `connectStubToMainNetwork` (checking outward direction in `stubTouchingTarget`, outer-side cross-street joins, and never bending one lane alone). Added infield fallback in `registerAirportParkwayAndStubs` when no clearway-free tangent side exists (solid dual-runway midfield terminals): exempts one straight Tier 2 exit out between the runways (`airportClearwaySet.delete(pi)`, capturing `wasCw` first, never crossing runways) and emits `airport_infield_0`.
- `src/engine/city/portGen.ts` (**Keep**, `526` lines): Ended lakefront `portFrontageSet` flush at `[xStart, xStart + len - 1]` (removing the 1-tile overhang) and added `twinDy: 1` on `port_lake_west_1`/`port_lake_east_1` plus `twinDx: 1` on `port_river_north_1`/`port_river_south_1`.

### 2. Verification & Split Watch Update
- **30-Seed Audit** (`1..10, 12, 19, 42, 77, 108, 123, 256, 512, 777, 1001, 1024, 1234, 2026, 4242, 7777, 8888, 12345, 31415, 55555, 99999` — `16` single-runway, `9` dual split, `5` dual solid midfield):
  - `30/30`: `comps=1` (including highway overpass decks), `airAccess=true`, `rwEndRoad12=0`, `rwEndDiv2=0`, `rwEndZone15=0`, `dead34=0`, `portOrphan=0`.
  - ASCII crops checked on dual-solid airports (`seed=3, 8, 9`) and lakefront ports (`seed=1, 2`): crisp straight Tier 2 exits between runways, symmetrical Portway extensions flush onto cross-streets. *(The 3 single-tile `parBlobs=1` hits on `1, 9, 1001` are harmless 90° L-bend corner tiles, not parallel roads.)*
- **Split Watch Updates (`AGENTS.md`):** `airportGen.ts` (`1,278`, exceeds `1,250` trigger); `macroReservation.ts` (`1,030`, crossed `1,000` flag) and `genHelpers.ts` (`983`, near `1,000`).
- **Immediate Next Step:** User visually re-checks dual-runway airport access + Port edges, then gives `"Go"` for **Batch 2 (`Stage B: #4 Road Network Randomness`)**.

---

## Batch 1 Follow-Up 3 — Dual-Side Midfield Access, Runway Gap Cap & Parkway Convention Centre (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Fixes)
- `src/engine/city/genHelpers.ts` (**Keep**, `986` lines): Added optional `airportApproachSet?: Set<number>` on `CityGridBuffers` and guarded `findNonRoadParcel` against `airportApproachSet`.
- `src/engine/city/airportGen.ts` (**Keep**, `1,283` lines): Capped `gapOptions` to `[5, 6, 7, 8]`, set `wantsMidfieldRoad = runwayCount === 2 && runwayGap >= 6` (always bisecting dual-runway airports when `gap >= 6`), destructured `roadClearway` at the fallback wing snap site, and populated `buf.airportApproachSet` from `approachZoneClearway` (`1..5` tiles off runway ends).
- `src/engine/city/macroReservation.ts` (**Keep**, `1,044` lines): Updated solid dual-runway infield fallback in `registerAirportParkwayAndStubs` (`findBestInfieldExitForDir` + `stampInfieldExit`) to place straight Tier 2 exits on **both** opposite infield sides (`airport_infield_0` & `airport_infield_1`, never crossing runways).
- `src/engine/city/civicAndSchoolGen.ts` (**Keep**, `867` lines) & `src/engine/city/campusAndPoiGen.ts` (**Keep**, `458` lines): Exported `placeAirportConventionCentreOnParkway` anchoring the `3×2`/`2×3` Airport Convention Centre flush beside the Airport Parkway (or projected straight stub ray) in Phase 1A outside all clearways and approach paths (`MASK_MACRO_HARD`); guarded all Phase 4 POIs and schools via `airportApproachSet`; made Phase 4 fallback run only if not yet placed (centered on parkway).
- `src/engine/cityGenerator.ts` (**Keep**, `659` lines): Initialized `airportApproachSet` on `buf` and called `placeAirportConventionCentreOnParkway(buf, pois, airportComplex)` right after `placeAirportComplex(buf)` in Phase 1A.
- `src/engine/city/roadGridGen.ts` (**Keep**, `578` lines): Re-ran `connectStubToMainNetwork` for `airport_parkway` stubs after dead-end divided-arterial trimming, and added `hasProtectedFrontage` protection in Step 4 BFS so `<= 8`-tile isolated airport/port frontage stubs bridge out (crossing clearways if needed) instead of being erased (`seed=3` north exit fix).

### 2. Verification & Observations
- **30-Seed Audit:** `30/30` passed (`badCount=0`) across `comps=1`, `airAccess=true`, `bothSides=true`, `maxGap<=8`, `rwEndRoad12=0`, `rwEndDiv2=0`, `rwEndZone15=0`, `poiInApp=0`, `convFound=true`, `convRoad=true`, `convInApp=0`, `dead34=0`, `portOrphan=0`.
- **Minor visual observation:** On `seed=3`, `(225, 138..139)` retains `Tier 3` (`3`) from the trimmed horizontal arterial tip inside the otherwise straight Tier 2 north exit (`y=142..132`). Harmless and connected; noted for optional polish later.
- **Future Plans note logged:** Added **Airport District Apron** (commercial/hotel strip along Airport Parkway, light industrial/cargo flanking outer airport blocks, parkland greenbelts in runway-end clearway & approach strips) to `PROJECT_STATE.md`.
- **Split Watch Updates (`AGENTS.md`):** `airportGen.ts` (`1,283`, exceeds `1,250` trigger); `macroReservation.ts` (`1,044`, above `1,000` flag); `genHelpers.ts` (`986`, approaching `1,000`); `civicAndSchoolGen.ts` (`867`, above `800` ideal).
- **Immediate Next Step:** User visually re-checks a dual-runway airport + Convention Centre, then gives `"Go"` for **Batch 2 (`Stage B: #4 Road Network Randomness`)**.

---

## Batch 1 Follow-Up 4 — Marina Access, Symmetrical Portway Ends & Aligned Dockside Spurs (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Fixes)
- `src/engine/city/islandAndBeachGen.ts` (**Keep**, `1,076` lines): Protected Phase 1A `marina_access` stub & Phase 4 fallback marina spur tiles with `portFrontageSet` + `MASK_MACRO_FRONTAGE` + `protectAsPortFrontage: true` (matching `ferryGen.ts`), and added a Phase 4 safety pass ensuring existing marinas remain linked to a surface road if anything trimmed or blocked them.
- `src/engine/city/macroReservation.ts` (**Keep**, `1,089` lines): Extended `connectStubToMainNetwork`'s `isTwinStub` branch so paired 2-tile `Portway` stubs encountering a single-lane co-axial `Tier 1/2` continuation (without perpendicular cross-neighbors) keep advancing both lanes symmetrically (capped at `10` co-axial tiles) up to a real perpendicular cross-street/corner rather than abutting `2→1` bluntly; dropped stale `roadAxisArr` check inside `isCoaxialSingleRoad`.
- `src/engine/city/superblockSubdiv.ts` (**Keep**, `433` lines): Guarded `markAxis` on existing surface roads inside `stampSegmentLine` so skipped rural Local lines (`!isCollector && zone === 1`) do not stamp phantom `'X'` axes onto collectors/arterials.
- `src/engine/city/portGen.ts` (**Keep**, `758` lines) & `src/engine/cityGenerator.ts` (**Keep**, `661` lines): Exported `alignPortInternalSpurs(buf, portComplex)` (invoked immediately after `subdivideSuperblocksAndConnectStubs`) snapping internal lakefront/riverfront `Tier 1` dockside spurs within `±2` tiles to align directly with perpendicular city streets across `Portway Ave`/`Portway Rd` and re-syncing the U-loop span.

### 2. Verification & Split Watch Update
- **30-Seed Audit:** `marinas=30/30` connected, `trueAbuts=0/30` (all `23` `dir=1` hits occur across `Tier 4` vertical arterials `44`, not blunt abutments), `portStaggers=0/30`, `comps=1`, `dead34=0`, `portOrphan=0`, `rwEndRoad12=0`, `rwEndZone15=0`, `poiInApp=0`, `conv=true/true`.
- **ASCII spot-checks (`seed=1`):** West-end `Portway Ave` runs symmetrically `33` straight onto the vertical `Tier 2` corner (`x=12`), internal `Tier 1` dockside spur aligns straight with the north `Tier 2` street across `Portway`, and `Harbourview Yacht Club & Marina` has direct `Tier 2` frontage.
- **Split Watch Updates (`AGENTS.md`):** `airportGen.ts` (`1,283`, exceeds `1,250` trigger); `macroReservation.ts` (`1,089`, above `1,000` flag); `islandAndBeachGen.ts` (`1,076`, above `1,000` flag); `genHelpers.ts` (`986`, near `1,000`); `civicAndSchoolGen.ts` (`866`, above `800` ideal).
- **Immediate Next Step:** User approves pure-move split plan (`airportGen.ts`, `macroReservation.ts`, optional `genHelpers.ts` / `islandAndBeachGen.ts`) or gives `"Go"` for **Batch 2 (`Stage B: #4 Road Network Randomness`)**.

---

## Pure-Move Splits — `airportGen.ts` & `macroReservation.ts` (`Beta 1.13.8`)

### 1. New / Split Files (Zero Behavior Change, Re-Export Compatible)
- `src/engine/city/airportClearway.ts` (**New**, `277` lines): Moved `AirportTransitBuildKind`, `AirportClearwayCheckOptions`, `AirportClearwayResult`, `getRunwayRects`, `getTerminalRects`, `isTileInRect`, `getAirportClearwayZoneAt`, `checkAirportClearway`, `collectClearwayIndicesForRunways`, `buildRandomWingRects` from `airportGen.ts`.
- `src/engine/city/airportExpansion.ts` (**New**, `188` lines): Moved `findAirportExpansionPlan` from `airportGen.ts`.
- `src/engine/city/airportGen.ts` (**Split**, `1,283` → `848` lines): Retains `placeAirportComplex`; imports `registerAirportParkwayAndStubs` from `./airportParkwayStubs`, imports clearway/wing helpers from `./airportClearway`, and re-exports all moved public types/functions (`getAirportClearwayZoneAt`, `checkAirportClearway`, `findAirportExpansionPlan`).
- `src/engine/city/airportParkwayStubs.ts` (**New**, `441` lines): Moved `registerAirportParkwayAndStubs` from `macroReservation.ts`.
- `src/engine/city/macroReservation.ts` (**Split**, `1,089` → `669` lines): Retains `MASK_*` bitflags, `ConnectorStub`, mask/overlap/bridge helpers, `isPlannedHighwayTile`, and `connectStubToMainNetwork`; re-exports `registerAirportParkwayAndStubs` from `./airportParkwayStubs`.

### 2. Verification & Split Watch Update
- **10-Seed SHA-256 Parity (`1, 3, 7, 19, 42, 108, 256, 512, 1024, 2026`):** **`10/10` exact MATCH** (identical `zoneArr`, `densityArr`, `roadTierArr`, `roadGradeArr`, `roadAxisArr`, `regionalRowArr`, `airportComplex`, `portComplex`, `pois`, `bridges`, `hStreetNames`, `vStreetNames`).
- **Remaining Split Watch (`AGENTS.md`, `src/engine/city/`):** `islandAndBeachGen.ts` (`1,076`, above `1,000` flag), `genHelpers.ts` (`986`, approaching `1,000`), `civicAndSchoolGen.ts` (`866`, above `800` ideal), `airportGen.ts` (`848`, slightly above `800` ideal — well below `1,000`/`1,250`). *(No city files exceed `1,250`.)*
- **Immediate Next Step:** User confirms numeric parity / visual check and gives `"Go"` for **Batch 2 (`Stage B: #4 Road Network Randomness`)**.

---

## Batch 1 Follow-Up 5 — Ravine River to North Edge & Convention Centre Arterial Guard (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Fixes)
- `src/engine/city/genHelpers.ts` (**Keep**, `990` lines): Added optional `plannedArterials?: { hYs: number[]; vXs: number[] }` on `CityGridBuffers`.
- `src/engine/cityGenerator.ts` (**Keep**, `665` lines): Populated `buf.plannedArterials` from `corridorManifest` and removed `&& y > 14` on line 336 so the ravine river flows continuously to `y = 0`.
- `src/engine/city/civicAndSchoolGen.ts` (**Keep**, `881` lines): Added `isPlannedArterialTile` and `isParallelToPlannedArterial` inside `placeAirportConventionCentreOnParkway` so the Airport Convention Centre rejects both lanes of planned `Tier 3/4` arterials and breaks projected stub-ray anchors running parallel beside them (falling back cleanly to Phase 4 when the parkway itself is hugged by a planned arterial).

### 2. Verification & Observations
- **30-Seed Audit:** `riverAtY0=30/30`, `singleComp=30/30`, `convFound=30/30`, `convOnArt=0/30`, `convRoadByRect=30/30`, `marinas=30/30`, `airAccess=30/30`, `portOrphan=0`, `rwEndRoad12=0`, `rwEndZone15=0`, `poiInApp=0`.
- **Root cause traced for parallel `Tier 2` terminal sliver (NOT patched yet — awaiting user review):** Seen on `2/30` seeds (`seed=1001` vertical `2-3-3` at `x=27..29, y=82..86`; `seed=1234` horizontal `2` glued on `3-3` at `y=21..23`). Origin is **Phase 1A `airportParkwayStubs.ts`**, which places a straight `Tier 2` tangent line before Phase 2 realizes `Tier 3/4` arterials 1 tile away — so `corridorManifest.ts` does **not** need a fragile post-hoc cleanup hack.
- **Unrelated pre-existing observation:** `dead34Total=1` on `seed=6` at `(123, 82)` (`Tier 4` downtown edge).
- **Split Watch (`AGENTS.md`, `src/engine/city/`):** `islandAndBeachGen.ts` (`1,076`, above `1,000` flag), `genHelpers.ts` (`990`, near `1,000`), `civicAndSchoolGen.ts` (`881`, above `800` ideal), `airportGen.ts` (`848`, slightly above `800` ideal).
- **Immediate Next Step:** User decides whether to patch the `airportParkwayStubs.ts` 1-tile parallel-to-planned-arterial case (and optionally `seed=6` `dead34`) or move directly to **Batch 2 (`Stage B: #4 Road Network Randomness`)**.

---

## Batch 2 — Orthogonal Road Network Randomness (`Stage B: #4A`) (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Upgrades)
- `src/engine/city/genHelpers.ts` (**Keep**, `992` lines): Added optional `rampXs?: number[]` and `rampYs?: number[]` to `CityGridBuffers.plannedHighways`.
- `src/engine/city/corridorManifest.ts` (**Keep**, `522` lines): Replaced hardcoded `hHighwayY = 36`, `vHighwayX = 44`, `hCoords`, `vCoords`, `majorArterialYs`, `majorArterialXs`, `sharedBridgeRows`, and ramp anchor arrays (`[62, dtX, 196]`, `[74, dtY]`) with seeded, separation-enforced coordinates (`hHighwayY` `30..42`, `vHighwayX` `36..52`, `southHighwayTerminusY` `dtY+16..22`, downtown spine pinned to `dtX/dtY`, `sharedBridgeRows` `8..12` tiles apart). Exported `rampXs`/`rampYs` on `CorridorManifest`.
- `src/engine/cityGenerator.ts` (**Keep**, `667` lines): Forwarded `rampXs`/`rampYs` from `corridorManifest` onto `buf.plannedHighways`.
- `src/engine/city/regionalRailHazards.ts` (**Keep**, `632` lines): Updated planned ramp hazard loop to read `hw.rampXs`/`hw.rampYs` instead of hardcoded `[62, dtX, 196]` / `[74, dtY]`.
- `src/engine/city/superblockSubdiv.ts` (**Keep**, `547` lines): Replaced fixed `+= 5` grid loop with seeded variable block spacing (`4–6` inner / `5–8` outer, keeping `sharedBridgeRows` pinned across the river); skipped ~`35%` of continuous outer Local rows and added a per-superblock edge-to-edge **staggered T-junction** `Tier 1` pass inside wide outer suburban blocks (`wGap`/`hGap >= 8`).

### 2. Verification & Observations
- **30-Seed Audit:** `riverAtY0=30/30`, `singleComp=30/30`, `univOk=30/30`, `portOk=30/30`, `ferry2=30/30`, `convFound=30/30`, `convRoad=30/30`, `marinas=30/30`, `airAccess=30/30`, `portOrphan=0`, `rwEndRoad12=0`, `rwEndZone15=0`, `poiInApp=0`, `maxOver4=0`, `hHwyRange=[30,41]`, `vHwyRange=[36,51]`, `avgTJunctionsPerCity=125`.
- **ASCII spot-checks (`seed=1`, `seed=42`):** Confirmed organic uneven block widths, staggered outer suburban T-junctions, and clean arterial/collector hierarchy.
- **Pre-existing observations (unchanged):** `dead34Total=1` on `seed=6` (`123, 82`), `2/30` seeds with `airportParkwayStubs.ts` 1-tile parallel-to-arterial tangent (`1001`, `1234`).
- **Split Watch (`AGENTS.md`, `src/engine/city/`):** `islandAndBeachGen.ts` (`1,076`, above `1,000` flag), `genHelpers.ts` (`992`, near `1,000`), `civicAndSchoolGen.ts` (`881`, above `800` ideal), `airportGen.ts` (`848`, slightly above `800` ideal).
- **Immediate Next Step:** Visual check of Batch 2 worlds across new seeds, then plan **Batch 2B (Piecewise Straight + 45° Bend Provincial Highways)** or other queued items.

---

## Batch 2 Follow-Up — Variable N/S Highway Terminus (`427` vs. `Allen`) (`Beta 1.13.8`)

### 1. Modified Files (`Keep` / Targeted Edit)
- `src/engine/city/corridorManifest.ts` (**Keep**, `527` lines): Computed `h0..h5` before selecting `southHighwayTerminusY` across `h1..h5` (`20%` `h1`, `20%` `h2` `Allen`-style short stub, `18%` `h3`, `14%` `h4` downtown, `28%` `h5` full `427` run); filtered `rampYs` to `y < southHighwayTerminusY - 5` so diamond ramps only appear strictly north of the terminus. (`plannedHighways.vMaxY`, `regionalRailHazards.ts`, overpasses, and terminus ramps already track `southHighwayTerminusY` dynamically.)

### 2. Verification & Batch 2B Hold Note
- **30-Seed Audit:** `riverAtY0=30/30`, `singleComp=30/30`, `univOk=30/30`, `portOk=30/30`, `ferry2=30/30`, `convFound=30/30`, `convRoad=30/30`, `marinas=30/30`, `airAccess=30/30`, `portOrphan=0`, `rwEndRoad12=0`, `poiInApp=0`. `vHwyTerminusRange=[43,140]` (`9` short `<=85`, `11` mid `86..125`, `10` full `>125`).
- **Minor RNG-shifted edge observations logged (non-blocking):** `dead34Total=3` (`seed=1` `40,120`; `seed=3` `225..226,33`), `rwEndZone15=2` (`seed=3` `207,27..28` at `d=5`), `maxOver4=2` (`seed=12345` `233,93`; `seed=99999` `181,119`, both `Tier 2`).
- **Batch 2B Held for Dedicated Pass:** Confirmed via grep that `renderWorldBase.ts`, `roadGridGen.ts`, `superblockSubdiv.ts`, and `roadLanesAndStreetcar.ts` all assume fixed straight H/V `Tier 5` highway coordinates; piecewise straight + `45°` bend highways require their own focused cross-layer design pass (`coordByPos` highway centerline, diagonal asphalt/median/label rendering, and diagonal traversal/overpass rules).
- **Immediate Next Step:** Plan **Batch 2B (Piecewise Straight + 45° Bend Provincial Highways)** when requested, or tackle another queued item.



