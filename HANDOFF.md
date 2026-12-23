From: AISTUDIO_MOBILE

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`)
- **Last Session Focus:** **Title Screen `DISTRICT SIZE` (`SM · MD · LG`) 3-Position Olive Tilt Rocker** (`Beta 1.13.8`).
- **Current Build Status:** `compile_applet` (`npm run build`) and `lint_applet` (`tsc --noEmit`) both passed cleanly. Seed `1001` parity check confirmed `SM` (`'high'`) = `63` wards, `MD` (`'standard'`) = `49` wards, `LG` (`'low'`) = `41` wards (`districtScale` stored accurately on `GameState`).
- **Immediate Next Step:** Awaiting `"Go"` to tackle the 2 queued **Neighbourhood Border Geometry Follow-ups** below (smooth Regional Rail spline snapping and eliminating mid-intersection border jogs).

---

## Current Session — Title Screen `DISTRICT SIZE` Tilt Rocker (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### New & Modified Files
- `src/components/console/WardRockerSwitch.tsx` (**New**, `188` lines): Matte military-olive 3-position horizontal tilt rocker (`perspective: 240px`, `rotateY(-13deg / 0deg / +13deg)` for left/flat/right tilt) with directional bevel gradients, cast shadows, subtle grain, warm pale-amber active facet backlight + pilot slit bar, `SM · MD · LG` radio buttons with `ArrowLeft`/`ArrowRight` keyboard support, `48px` height flush with `Agency Name` LCD pill, and flat dark unlit lockout when `Urban Evolution` is `Dormant` (or launch lever armed).
- `src/types/game.ts` (`899` lines): Added `export type DistrictScaleMode = 'low' | 'standard' | 'high'` and optional `districtScale?: DistrictScaleMode` on `GameState`.
- `src/components/console/UrbanEvolutionDial.tsx` (`213` lines): Updated `showInfo` popover copy to explain `DISTRICT SIZE` (`SM · MD · LG`, `~20k / 30k / 45k`) and Dormant flat/unlit lockout.
- `src/components/TitleScreen.tsx` (`740` lines): Imported `DistrictScaleMode` and `WardRockerSwitch`; added `districtScale` state (default `'standard'`); placed `WardRockerSwitch` on Row 2 left (`grid-cols-[112px_minmax(0,1fr)] sm:grid-cols-[126px_minmax(0,1fr)]`) opposite `Agency Name` LCD + `LOCK` LED; forwarded `districtScale` in `onStartNewCity`.
- `src/App.tsx` (`1,113` lines — **> 1,000 watch**): Imported `DistrictScaleMode`; plumbed `districtScale` through `pendingNewCityOptsRef`, `handleStartNewCity`, and `handleLaunchNewCityWithTransition`.
- `src/engine/cityGenerator.ts` (`496` lines): Imported `DistrictScaleMode`; added `districtScale?: DistrictScaleMode` to `generateNewCity` options, passed `{ scale: districtScale }` to `generateCityNeighbourhoods`, and stored `districtScale` on returned `GameState`.
- `src/engine/simulation.ts` (`598` lines): Passed `gameState.districtScale ?? 'standard'` to `rebalanceNeighbourhoodsJan1(...)`.
- `src/utils/storage.ts` (`674` lines): Preserved validated `raw.districtScale` (default `'standard'`) in `normalizeLoadedState` and passed it to backfill `generateCityNeighbourhoods`.

### Mapping Summary
- `SM` → `'high'` (`20,000` target pop, smaller/more wards, **left tilt**)
- `MD` → `'standard'` (`30,000` target pop, default, **flat**)
- `LG` → `'low'` (`45,000` target pop, larger/fewer wards, **right tilt**)

---

## Prior Baseline Summary (from `AISTUDIO_LAPTOP`, `Beta 1.13.8`)
- **Neighbourhood Map Overlay & Living Ward Boundaries (Phase 1):** `neighbourhoodGen.ts`, `neighbourhoodHelpers.ts`, `neighbourhoodPartition.ts`, `renderNeighbourhoods.ts`, independent `showNeighbourhoods` Analytics toggle, Settings `4-Colour` / `Single-Colour` palette, Jan 1 census rebalance (`redev >= 3` or `5` yrs while UEv active), `facilityNaming.ts` & `redevZonePlanner.ts` ward-name integration, secondary `separate_pair` airfield naming from enclosing ward.
- **3 Map Refinements Batch:** No mid-water perpendicular bridge crossings (`canBridgeWaterSpanForBuf(..., allowCrossingExisting)`), rebalanced Portlands horizontal `Tier 2` rungs + `PORTLANDS` label clearance, and road-centerline / `2`-tile divided-median ward border snapping (`alignDividedRoadBorders`, `computePoleAndSegments`).

---

## Queued Polish & Follow-ups (Awaiting `"Go"`)
- None currently queued — ready for next feature/polish request (e.g., Zoned Fare Policy, Neighbourhood Bylaws, or Council missions).

---

## Remaining `> 1,000`-Line Watchlist (All Under `1,250` Split Trigger)
- `src/App.tsx` (`1,113`), `src/components/panels/BuildNetworkPanel.tsx` (`1,093`), `src/engine/tracks/trackCurveGeometry.ts` (`1,092`), `src/engine/city/islandAndBeachGen.ts` (`1,076`), `src/engine/routing/loopClosure.ts` (`1,070`), `src/engine/tracks/trackCorridorPlanning.ts` (`1,047`), `src/engine/city/neighbourhoodHelpers.ts` (`1,013`), `src/engine/city/genHelpers.ts` (`1,004`).

---

## Appended Polish — Concave Z-Curved `DISTRICT SIZE` Rocker (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/console/WardRockerSwitch.tsx` (`219` lines):** Reshaped into a single seamless concave saddle-style olive rocker (removed dividing lines and top pilot slit bars; warm amber backlit active `SM · MD · LG` etched label; flat dark unlit when Dormant). Follow-up flush fix anchored `transformOrigin` to the pressed edge (`left center` / `right center`) with `rotateY(±5.5deg)` inside `perspective: 560px` and removed the sunken pressed-side pit so the pressed end stops **flush** against the bezel collar while the opposite unpressed end lifts above flush with a sculpted olive end-wall strip and cast shadow. `compile_applet` and `lint_applet` passed cleanly.

---

## Appended Batch — Neighbourhood Border Smoothness & Plain-Language UEv Popover (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/types/game.ts` (`899` lines):** Widened `NeighbourhoodBoundarySegment.inX`/`inY` from `-1 | 0 | 1` to `number` to hold exact unit-length normals on curved diagonal Regional Rail segments.
- **`src/engine/city/neighbourhoodHelpers.ts` (`1,013` lines):** Added `RegionalLineGeom`, intersection gap-smoothing (`1–2` tiles across crossing roads, skipping parallel divided medians) + road-only `1`-tile T-junction end-cap carry in `computePoleAndSegments`, and shared-vertex snapping of `regionalRowArr` border vertices onto `sampleRegionalCurveTileCenters(..., 5.5, 0.35)` with recomputed unit inward normals. Follow-up middle-ground priority fix hoisted `hasRR`, skipped `±0.5` road-centerline shifts directly on Regional Rail tiles, yielded only to shifted **non-RR** road borders (`shiftedNonRRTouch`), tightened `nearestOnRR` max distance `1.35 -> 1.0`, raised degenerate sliver cutoff `0.02 -> 0.08`, and required `rrEdgeCount >= 2` so non-rail corners merely grazing a track don't spike onto the spline.
- **`src/engine/city/neighbourhoodGen.ts` (`487` lines), `src/engine/cityGenerator.ts` (`497` lines), `src/utils/storage.ts` (`679` lines):** Threaded `regionalLines` (with `regionalPath` / `regionalStations` fallback) into initial generation, Jan 1 census redraw, and legacy save backfill.
- **`src/engine/render/renderNeighbourhoods.ts` (`306` lines):** Updated `getUniqueSeamEdges` to canonically deduplicate diagonal spline boundary segments, and added `WeakMap`-cached clamped shared **mitered inward corner offsets** (`getMiteredSegments`, clamped at `1.85×`) so 4-colour glow turns cleanly with zero overshooting tips or gaps.
- **`src/engine/city/neighbourhoodPartition.ts` (`765` lines):** Restored pure population-first Pass 1 merging (`maxRuralTiles = 2,500`, `isTiny` `< 85` tiles or `< 3,500` pop) and Pass 2 absorption of all mainland wards under `4,500` pop (removing the old `wTileCount < 240` cap so zero `0`-pop or tiny-pop pockets survive). Added **Pass 3**, a contiguity-safe local neighbour-to-neighbour empty-land balance pass (`100`-tile tolerance) that shifts whole road-bounded predominantly-empty atomic blocks (`>= 72%` empty, `>= 12` empty tiles) between adjacent wards both holding `>= 150` empty tiles while keeping `fromW` pop `>= 4,500` and avoiding major highway/rail crossings.
- **`src/components/console/UrbanEvolutionDial.tsx` (`215` lines):** Rewrote `i` popover in plain, natural language (no population numbers) explaining Urban Evolution, `District Size` (`SM · MD · LG`), Jan 1 redraws (every 3rd redev cycle or 5 years while Active), and Dormant lockout, with slight mobile left-offset adjustment (`-left-2 sm:left-0`).
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Latest `30`-seed suite: `avgWards: 48.8`, **`zeroPop: 0`**, **`under4500: 0`**, **`minMainlandPop: 4,620`**, `emptyGeom: 0`, `adjConflicts: 0`. Seed `1001` scale check: `high` `61` wards (`minPop: 6,170`, `zero: 0`), `standard` `48` (`minPop: 4,740`, `zero: 0`), `low` `40` (`minPop: 6,095`, `zero: 0`).
- **`src/components/console/LcdTickerInput.tsx` (`242` lines):** Shrunk LCD input, ticker overlay, width-measure probe, and seed text to `text-[13px] sm:text-[14.5px] tracking-[0.02em] sm:tracking-wide` so long names like `Prince Rupert Transit` fit cleanly without scrolling. `compile_applet` and `lint_applet` passed cleanly.

---

## Appended Batch — Pass 3 Anti-Gerrymander Guard & Bare Runway Clearways (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/engine/city/neighbourhoodPartition.ts` (`771` lines):** Added `fromShared` perimeter tracking and an anti-gerrymandering convexity guard (`if (edge.sharedEdges < fromShared * 0.9) continue;`) in Pass 3 empty-land balancing, and lowered max transfer steps `80 -> 40`, preventing 3-sided Pac-Man forks/notches while preserving the `< 4,500` mainland pop floor.
- **`src/engine/city/terrainAndZoningGen.ts` (`794` lines):** Removed public parkland (`zone = 5`) fill for `airportClearwaySet` and `airportApproachSet` inside `applyAirportDistrictApron`, leaving runway clearways and approach corridors as plain open land (`zone = 1`) while keeping all clearway airspace and transit exclusions intact.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Latest `30`-seed suite (`1001 + i * 7919`): `avgWards: 48.8`, `zeroPop: 0`, `under4500: 0`, `minMainlandPop: 4,545`, `emptyGeom: 0`, `adjConflicts: 0`, **`clearwayParks: 0`**. (Note: diagonal yellow/blue teeth at the top of the earlier screenshots are non-rail undeveloped block edges with no curved Regional Rail line underneath.)

---

## Appended Batch — Master Schedule Batch 1 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/governance/MasterScheduleCard.tsx` (New, `425` lines):** Built the **`Master Schedule`** card with an `i` popover (`master_schedule` explaining independent overlapping night service, next-morning calendar handoff, and shared depot night fleet pool), 3 top sync checkboxes (`Same day service`, `Same peak hours`, `Same night service` — all default `true`, locking/dimming Sat & Sun when checked), and 3 stacked day-type blocks (**Weekdays**, **Saturday**, **Sunday**), each a 3-column grid (`Label | Start | End`) with 4 editable rows (`Day service`, `AM Peak`, `PM Peak`, `Night service`). Start/End cells use split **`HH : MM`** 5-minute dropdowns respecting `clockFmt` (`24h` `00`–`23` / `12h` `12a`–`11p`) with a subtle split-flap horizontal mid-seam line.
- **`src/components/governance/OperationsTab.tsx` (`521` lines):** Replaced legacy `Service Day & Peak Hour Clocks` block with `<MasterScheduleCard />` and extended `OperationsPolicyPatch` with `MasterSchedulePatch`.
- **`src/types/game.ts` (`916` lines):** Added `ServiceDayWindow`, `ServiceScheduleByDay`, and optional `serviceScheduleByDay`, `masterSyncDayService`, `masterSyncPeaks`, `masterSyncNightService` on `GameState`.
- **`src/engine/schedule.ts` (`282` lines):** Added `getWrappedWindowMidpoint`, `createDefaultServiceScheduleByDay`, `getServiceWindowForDay`, and `isAgencyNightServiceWindow`; updated `ensureRouteSchedule`, `isPeakHour`, `isAgencyOvernightWindow`, and `isRouteActiveAtSimTime` to resolve active day-type windows with independent Night hours.
- **`src/engine/simulation.ts` (`600` lines):** Updated `getServicePeriod` to read `getServiceWindowForDay(gameState, dayType)` while keeping weekday `serviceDayStartHour` as the 24-hour chart/accounting rollover anchor.
- **`src/engine/fleetMix.ts` (`570` lines):** Widened `Pick<GameState, ...>` signatures on `getRoutePeriodFleetCount`, `getAssignedVehiclesForRoute`, and `getEffectiveRouteFleetProfile` to include `day` and Master Schedule fields.
- **`src/engine/routeMetrics.ts` (`374` lines):** Updated `evalHour` / `peakHour` / `offPeakHour` / `nightHour` to use `getServiceWindowForDay` and `getWrappedWindowMidpoint`.
- **`src/engine/cityGenerator.ts` (`502` lines) & `src/utils/storage.ts` (`742` lines):** Initialized defaults on new cities and safely backfilled legacy saves.
- **`src/components/ScheduleOverviewTab.tsx` (`416` lines):** Updated Peak LCD badge and Night fallback dropdowns to read the active day-type window (`WK/SAT/SUN PEAK` label shown when peaks differ).
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `tsx` schedule-logic assertion script all passed cleanly (day/peak/night separation, 01:00 overlap active on both day & night, wrapped midpoint `3.75`, and sync re-locking).
- **Immediate Next Step:** User visual check, then awaiting `"Go"` for **Batch 2 — Player-Set Terminus Pull-In Stops & Look-Ahead Dispatch** (`RouteStop.isTerminus`, `Set Terminus` toggle in `RouteInspector`, smart terminal/loop default, and `≤ min(15 min, 50% of leg)` overrun rule across Day/Night/Peak transitions).

---

## Appended Batch — Operations Tactile Console Polish & Colour Palette (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/console/ConsoleAnalogControls.tsx` (New, `464` lines):** Added reusable tactile hardware controls: `ConsoleFader` (recessed slot, engraved ticks, LED fill, brushed-metal notched cap), `ConsoleStepper` (`−` / `LcdWell` / `+` detent buttons), `SpeedometerDial` (semicircular SVG glass-bezel dial, `10–30 km/h` / `mph`, tappable detents + stepper), and `PressureGaugeDial` (read-only industrial circular pressure dial `0–140%` with green/amber/red bands, live needle, rivets, and inset `%` LCD readout).
- **`src/components/governance/governanceShared.tsx` (`57` lines):** Unified `PolicyHelpTip` across all governance tabs onto the title screen's teal `ConsoleInfoKey` (`i`).
- **`src/types/game.ts` (`923` lines), `src/types/specs.ts` (`644` lines), `src/utils/format.ts` (`279` lines):** Added `ScheduleDayColors`, `DEFAULT_SCHEDULE_DAY_COLORS` (`#e6e2d6` / `#d1ded0` / `#ebe1bf`), `scheduleDayColors` normalization in `mergeAgencySettings`, and `isLightHexColor` auto-contrast helper.
- **`src/components/governance/MasterScheduleCard.tsx` (`445` lines):** Removed `"24H · 5 MIN STEPS"`, applied aged printed cardstock styling (inline SVG fiber-grain overlay, worn vignette & faint crease line) reading `scheduleDayColors` with dark charcoal/black ink (auto-switches on dark custom swatches) while keeping dark glowing LCD `HH : MM` wells.
- **`src/components/governance/OperationsTab.tsx` (`484` lines):** Renamed module to **`Operations`** and reorganized into a balanced hardware desk: 2-up Instrument Cluster (`SpeedometerDial` + `PressureGaugeDial`), Upkeep & Recovery (`ConsoleFader` Maintenance + `ConsoleStepper` Layover), Station Amenities (`ConsoleFader` Washroom Fee + numeric `$` well + 3-key Busking bank), 2×2 Auto-Stop Spacing faders, and 3-up Default Headway steppers.
- **`src/components/governance/SettingsTab.tsx` (`638` lines):** Collapsed **Route Defaults**, **Neighbourhood Borders**, and new **Schedule Cardstock** colour pickers into one collapsible **`Colour Palette`** drawer (default collapsed with swatch preview strip).
- **`src/components/ScheduleOverviewTab.tsx` (`438` lines):** Synced Sunday / Weekdays / Saturday matrix header accent top-borders to `scheduleDayColors`.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly (fixed `ConsoleInfoKey` `() => void` `onClick` typing in `governanceShared.tsx`).
- **Immediate Next Step:** User visual check, then awaiting `"Go"` for **Batch 2 — Player-Set Terminus Pull-In Stops & Look-Ahead Dispatch**.

---

## Appended Batch — Portlands Waterfront Apron, Pass 1/2 Spillover Affinity & Union Rail Borders (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/engine/city/neighbourhoodGen.ts` (`681` lines):** Expanded the `port` ward (`Portlands`) after mainland merging to claim its contiguous waterfront residential/commercial/civic apron (`zone === 2 || 3 || 6` plus minor roads `tier <= 2`, up to `7` tiles from the dock apron, stopping at water, empty land, or `tier >= 3` arterials/highways). Small rural donors dropping below `4,500` pop after donating their apron have remaining connected components merged into their best shared-border mainland neighbour (pinched waterfront slivers with no mainland neighbour stay with Portlands), followed by ward-index compaction and orphan minor-road stub cleanup.
- **`src/engine/city/neighbourhoodPartition.ts` (`780` lines):** Upgraded **Pass 1 & Pass 2** directly (no Pass 4) with continuous urban-density affinity (`charAffinity = (1 - urbanDiff) * 1.8 - urbanDiff * 1.1`, plus Pass 2 `charBonus`) and `±5%` population variance headroom (`effPopCap = isDevSpillover ? maxPopCap * 1.05 : maxPopCap`) so small red/blue spillover dabs attach to their developed neighbour wards rather than empty beige districts.
- **`src/engine/city/neighbourhoodHelpers.ts` (`1,094` lines — **> 1,000 watch**, under `1,250` trigger):** Added `lineIdx` per `CurveSeg` and `preferLineIdx` in `nearestOnRR`, stabilized converging/wye vertices via neighbor-majority pinning in `rawRR`, removed `hShiftArr[eIdx] === 0` / `vShiftArr[eIdx] === 0` gates on `snap1`/`snap2` in `emitH`/`emitV`, lowered `pushSnappedSeg` degenerate cutoff `0.08 -> 0.015`, and added `0.5`-tile shift-bridge emission when `!snap1` enters a snapped edge.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Latest `30`-seed suite (`1001 + i * 7919`): `avgWards: 47.8`, **`zeroPop: 0`**, **`under4500: 0`**, **`minMainlandPop: 4,510`**, `emptyGeom: 0`, `adjConflicts: 0`, `tinySegs: 0`, `openBoundaryEndpoints: 356 -> 36`, **`portWithDev: 29/30`** (`avgPortDevTiles: 15.4 -> 80`, `avgPortPop: 2,089 -> 7,282`).
- **Immediate Next Step:** User visual check of Portlands apron, spillover edges, and Union rail convergence borders; awaiting `"Go"` for **Batch 2 — Player-Set Terminus Pull-In Stops & Look-Ahead Dispatch**.

---

## Appended Batch — Option A Compactness-First Districts, ±50% Tolerance & Landmark Protection (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/engine/city/neighbourhoodPartition.ts` (`1,088` lines — **> 1,000 watch**, under `1,250` trigger):**
  - Switched partitioning from rigid population balancing to **Option A built-up footprint** (`tileFootprintWeight`: `1.0` developed, `0.40` empty/park/road; `getTargetFootprint`: `SM/high = 380`, `MD/standard = 520`, `LG/low = 700`) with a **±50% tolerance band (`0.50×–1.50×`)**.
  - Added `shapeCompactness` (`fill = tiles / bboxArea`, `aspect` penalty above `1.6`) tracked in `O(1)` via ward bounding boxes inside `mergeInto`, making compactness outrank size in Pass 1 & Pass 2 and removing the rigid `< 4,500` political pop floor.
  - Added `buildLandmarkGroupMap`, `keepLandmarksWholeAcrossParts`, and block fusion for shared `landmarkGroupArr` IDs so multi-tile POIs (including twin-block `historic_market` + its dividing street), `majorParks`, and `universityComplex` never split across two districts.
  - Updated **Pass 3** suburban/rural empty-land balance to a `180`-tile deadband, `highwayCrossEdges < sharedEdges * 0.5`, skip landmark blocks, and strict donor+receiver compactness gating (`fill` drop `<= 0.03`, combined score delta `>= -0.02`).
- **`src/engine/city/neighbourhoodGen.ts` (`755` lines):** Added `majorParks` & `universityComplex` inputs to `GenerateNeighbourhoodsInput`, passed them into `buildMainlandAtomicBlocks`, and updated `rebalanceNeighbourhoodsJan1` to trigger nudges (`> 1.50×`) and splits (`> 1.90×`) by footprint while keeping multi-tile landmarks whole.
- **`src/engine/cityGenerator.ts` (`506` lines) & `src/utils/storage.ts` (`744` lines):** Passed `majorParks` and `universityComplex` into `generateCityNeighbourhoods`.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Latest `30`-seed suite (`1001 + i * 7919`): `avgWards: 44.4`, `seed1001Scales: { SM: 61, MD: 45, LG: 34 }`, `emptyGeom: 0`, `adjConflicts: 0`, **`portWithDev: 30/30`**, **`checkedLandmarks: 577, splitLandmarks: 0`** (`markets: 30/30`, `majorParks: 60/60`, `universities: 30/30` intact), **`avgFill: 0.834`** (`lowFillPct: 2.6%`), **`avgAspect: 1.60`** (`highAspectPct: 4.9%`). (Observation: occasional outer rural edge concessions reach up to `3,168` empty tiles when kept compact—check visually.)
- **Immediate Next Step:** User visual check of district shapes, Historic Market/POI intactness, and outer rural balance; awaiting `"Go"` for **Batch 2 — Player-Set Terminus Pull-In Stops & Look-Ahead Dispatch**.

---

## Appended Batch — Squared-Up Portlands Road Borders & 40-Tile Island Rollup (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/engine/city/neighbourhoodGen.ts` (`873` lines):**
  - Replaced the tile-by-tile Portlands apron BFS (which created jagged crenellated edges around developed pixels) with **whole road-bounded atomic block (`blockArr`) claiming** around the dock apron, plus straight enclosing-road row slicing for oversized rural blocks touching the docks and a 3+-side enclosed notch fill so borders stay squared cleanly to the streets.
  - Added `MIN_ISLAND_WARD_TILES = 40`: islands with `< 40` tiles merge into whichever larger island or mainland ward is geographically closest (updating its population), and real islands (`>= 40` tiles) sort **west-to-east** with cardinal name consistency (`West / Centre / East / Harbour Island`).
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Latest `30`-seed suite (`1001 + i * 7919`): `avgWards: 45.3`, `emptyGeom: 0`, `adjConflicts: 0`, **`portWithDev: 30/30`** (`portAvgFill: 0.605`, `portAvgSegs: 30.9`), **`islandWards: 55, minIslandTiles: 51, under40Islands: 0`**, **`checkedLandmarks: 562, splitLandmarks: 0`**.
- **Immediate Next Step:** User visual check of Portlands road alignment and island naming/merging; awaiting `"Go"` for **Batch 2 — Player-Set Terminus Pull-In Stops & Look-Ahead Dispatch**.

---

## Appended Fix — Highway Overpass Seam Straightening (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/engine/city/neighbourhoodPartition.ts` (`1,182` lines — **> 1,000 watch**, approaching `1,250` split trigger):** Added horizontal (`isCrossH`) and vertical (`isCrossV`) straight-through seam carry passes inside `alignDividedRoadBorders` for `1–8` tile `roadTier === 5` highway or perpendicular `Tier >= 3` arterial intersection boxes where the same two wards face each other on both sides, eliminating square-wave overpass jogs.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Across `30` seeds (`1001 + i * 7919`): **`checkedH: 319, jogsH: 0`**, **`checkedV: 353, jogsV: 0`**.
- **Immediate Next Step:** Discussing and awaiting `"Go"` for **Batch 2 — Player-Set Terminus Pull-In Stops & Look-Ahead Dispatch**.





---

## Appended Batch 2 — Directional Terminus Pull-In Stops & Look-Ahead Dispatch (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

- **Modified Files & Line Counts:**
  - `src/types/game.ts` (`925` lines): Added `isTerminus?: boolean` on `RouteStop` and `retiring?: boolean` on `ActiveVehicle`.
  - `src/components/CurbStopOverlays.tsx` (`208` lines): Added `onToggleStopTerminus` prop, sibling `Term` toggle button per `(route.id, stop.id)` row inside `stopPopover` (independent per curb direction), magenta stroke support in `renderCategoryShapeSvg`, and `· Terminus` hint in hover preview.
  - `src/App.tsx` (`1,157` lines — **> 1,000 watch**, under `1,250` trigger): Wired `handleToggleStopTerminus(routeId, stopId)` (flips `isTerminus`, clones popover entry for immediate refresh, syncs HUD/toast).
  - `src/engine/render/renderRoutesAndFleet.ts` (`515` lines): Updated `drawServiceShape` to render terminus curb stops with a sleek conforming bright magenta stroke (`#e879f9`, `2.2px`) matching the stop's existing shape (`●` / `◆` / `▲`).
  - `src/engine/schedule.ts` (`486` lines): Added `getRouteTerminusTargets` (tagged `isTerminus` → Bus Terminal/Loop/Union Hub using `bt.tiles`/`bt.stationTiles` → `stops[0]` → `path[0]`), directional `isStopMatchingTerminus`, `getMinutesToNextServiceTransition`, and `shouldDispatchRunBeforeTransition` (`≤ min(15 min, 50% of one leg)` overrun guard).
  - `src/engine/simulation.ts` (`864` lines): Added `reconcileLiveVehiclesForTransition` (reconciles schedule transitions in place: surplus/ending runs marked `retiring: true`, revives retiring runs first, checks look-ahead overrun guard before spawning fresh runs). Updated `stepSimulationTick` to scan every traversed index span between `currIdx` and `nextIdx` (plus closed-circuit wraparound and linear endpoints) so fast ticks never leap over a terminus stop; retiring vehicles exit cleanly only when matching their directional terminus.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. `npx tsx -e` assertions passed: smart terminus priority order, directional NB-vs-SB same-tile matching, overrun boundary checks (`leg=20 → 10m`, `leg=40 → 15m`), transition minutes, and `stepSimulationTick` exiting only the retiring NB vehicle while the SB vehicle continues on tile `(10,18)`.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,182`), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,094`).
- **Immediate Next Step:** Visual check of the magenta terminus stroke and `Term` curb popover toggle on desktop/mobile; ready for next batch/task upon user `"Go"`.
