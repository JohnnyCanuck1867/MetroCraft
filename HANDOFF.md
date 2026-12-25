From: AISTUDIO_LAPTOP

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`)
- **Last Session Focus:** **Batch B — FareCraft UX Polish** (`Beta 1.13.8`, `AISTUDIO_MOBILE`).
- **Current Build Status:** `compile_applet` (`npm run build`), `lint_applet` (`tsc --noEmit`), and sample receipt / 8-digit serial checks (`RECEIPT_CHECKS_OK`) passed cleanly.
- **Immediate Next Step:** User visual check on top-edge tabs, Help page 2, escalating pen jiggle, torn thermal Sample Receipt (`#XXXXXXXX`), London Page 14 parity, and Analytics `Fare Zones` toggle — then awaiting `"Go"` to plan **Batch 4 (`Custom` Fare Builder + Named Blueprints & History Archive)**.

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

---

## Appended Batch — 3/4-Ward Overpass Seams, Diagonal RR Smoothing, 10% Min-Pop Villages & Saved Fare Notes (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

- **Modified Files & Line Counts:**
  - `src/engine/city/neighbourhoodPartition.ts` (`1,226` lines — **> 1,000 watch**, approaching `1,250` mandatory split trigger!): Extended `isCrossH` / `isCrossV` inside `alignDividedRoadBorders` to cleanly align **3-ward T-junctions** and **4-ward crosshairs** across `Tier 5` highway overpass decks along the arterial median and highway centerline (fixing the 1-tile U-bumps when 3+ wards meet at a highway crossing).
  - `src/engine/city/neighbourhoodHelpers.ts` (`1,117` lines — **> 1,000 watch**, under `1,250` trigger): Tightened `shiftedNonRRTouch` to only dampen snapping when distance `> 0.72` (instead of skipping entirely), widened RR snap distance `1.0 -> 1.25` (`1.3` dominant line pin), and added a bridge pass pinning unsnapped active vertices sitting between `>= 2` snapped RR vertices within `1.35` tiles to eliminate sawtooth spikes along diagonal rail corridors.
  - `src/engine/city/neighbourhoodGen.ts` (`1,029` lines — **> 1,000 watch**, under `1,250` trigger): Added optional `protectedTileSet` and a post-partition **10%-of-target-population village top-up pass** for mainland wards (`SM = 2,000`, `MD = 3,000`, `LG = 4,500`), placing a compact road-adjacent Residential/Commercial/Industrial crossroads cluster on empty `zone 1` tiles while skipping islands, landmarks, rail ROW, and airport clearways/approaches.
  - `src/engine/cityGenerator.ts` (`532` lines): Built `protectedTileSet` from `airportClearwaySet`, `airportApproachSet`, `airportComplex.runwayRect(s)`/`terminalRect(s)`/`tiles`, and passed it into `generateCityNeighbourhoods` (existing `computeCityPopulation` automatically syncs totals).
  - `PROJECT_STATE.md`: Saved the city-based **Manila-folder fare model** design notes (top `"Fare model currently in use:"` LCD, pros/cons table, curated city presets + `Custom` hybrid folder, `fareModels.ts` + `components/governance/fares/` architecture) under Future Plans.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Seed `1001` scale checks: `high` (`SM`, `2k` min) = `61` wards (`minMainlandPop: 2,000`, `underMin: 0`, `cityPop: 1,376,300`); `standard` (`MD`, `3k` min) = `45` wards (`minMainlandPop: 3,015`, `underMin: 0`, `cityPop: 1,377,915`); `low` (`LG`, `4.5k` min) = `34` wards (`minMainlandPop: 4,520`, `underMin: 0`, `cityPop: 1,373,950`). `30`-seed suite (`1001 + i * 7919`, `standard`): `avgWards: 45.3`, **`zeroPop: 0`**, **`underMin: 0`**, **`minMainlandPop: 3,000`**, `emptyGeom: 0`, `adjConflicts: 0`, `hwyJogH: 1` (single `span: 8` edge case at seed `135624`), `hwyJogV: 0`, `innerRRSawtooths30Seeds: 36` (~1.2/city).
- **Watchlist:** **`src/engine/city/neighbourhoodPartition.ts` (`1,226` — next edit should split)**, `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,117`), `src/engine/city/neighbourhoodGen.ts` (`1,029`).
- **Immediate Next Step:** Visual check of highway overpass seams, diagonal RR borders, and new outlying village clusters; consider splitting `neighbourhoodPartition.ts` before its next major change.

---

## Appended Polish — Highway Median Snapping & Contiguous Buffered Village Industry (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

- **Modified Files & Line Counts:**
  - `src/engine/city/neighbourhoodHelpers.ts` (`1,134` lines — **> 1,000 watch**, under `1,250` trigger): Added `isHwyCenterForAxis` detecting 3-tile-wide `Tier 5` highway ribbons and included it in `hShiftArr` / `vShiftArr` inside `computePoleAndSegments` so land-to-land ward borders running down a highway shift `±0.5` tiles directly onto the **yellow highway median** (both horizontal and vertical).
  - `src/engine/city/neighbourhoodGen.ts` (`1,085` lines — **> 1,000 watch**, under `1,250` trigger): Replaced the scattered single-tile industrial ring inside the 10% min-pop village top-up pass with at most **one contiguous road-adjacent light-Industrial block** (`2×2` for `SM`/`MD`, `3×2`–`2×3`–`2×2` for `LG`) strictly buffered away from all Residential (`zone === 2`) tiles across the 8-neighbor ring (skipping industrial if no clean separated block exists), and removed unused `targetInd`.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly. Across `30` seeds (`1001 + i * 7919`, `standard`): `hwyMedian: 531`, `hwyOffCenter: 54` (`90.8%` overall; seed `1001` had **`0` off-center land-to-land highway seams** — the lone `1` edge was a river `-1` edge), `zeroPop: 0`, `underMin: 0`, `emptyGeom: 0`, `adjConflicts: 0`.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`).
- **Immediate Next Step:** Visual check of highway median borders and village R/C/I layout on new seeds; ready for next batch upon user `"Go"`.

---

## Appended Batch 1 — Sandbox 3D Coiled Fare-Policy Notebook (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

- **Scope:** Strictly gated behind `gameState.gameMode === 'sandbox'` — **Budget mode stays untouched** on the existing `FaresTab.tsx` console UI. `Luxembourg` moved to Batch 2 per user request.
- **New Files & Line Counts:**
  - `src/engine/fareModels.ts` (`642` lines): Pure preset registry (`toronto`, `sydney`, `dc`), transition calendar math (`Instant`, `2w`, `1m`, `2m`, `3m`, `6m` aligned to `1st of month` with rushed rep penalty), `computeEffectiveFareMetrics` (single source of truth for live sim & LCD), `projectFareImpact`, comparable-fare sync on save, `summarizeDraftChanges`, and `applyFareSnapshotToGameState`.
  - `src/components/governance/fares/FareInkFields.tsx` (`327` lines): B&W printed-paper controls (`FarePaperNumberField` with black view ink → faded red edit ghost → handwritten blue ink + floated struck-through red original + yellow label highlight; `FareInkCheckbox` with black/red `✓`, blue `✓`, thick blue `X` over red `✓`; `FarePageFooter`).
  - `src/components/governance/fares/FareGeneralPage.tsx` (`395` lines): Structural rules (`p. 1 / 2`: payments, **Day Pass** + Weekly/Monthly, transfers, regional co-fare, cap type, transition notice) and Policy Change History ledger (`p. 2 / 2`, pending change `Void` button).
  - `src/components/governance/fares/FareCityPage.tsx` (`487` lines): `Toronto`, `Sydney`, and `Washington DC` dossiers (`p. 1 / 2`: summary, Pros/Cons table, explicit activation checkbox; `p. 2 / 2`: pricing schedule, Sydney mode multipliers / DC distance+peak modifiers, `Stamp Here to Approve` target box with tilted green `MC` imprint).
  - `src/components/governance/fares/FareNotebook.tsx` (`973` lines — under `1,000` watch): Top gunmetal bezel (`[3D Pink Eraser | Stacked Current Fare Model + Staff Projects LCDs | 3D Green MC Stamp]`), standby cool-white `--% REV | --% PAX` transitioning to mint `#7dff9b` / amber `#fbbf24`, embossed placeholder cover, 1-page inside-cover guide, left spiral coil with clickable blue ballpoint pen (`EDIT`), East-up vertical right-edge tabs with unsaved blue dots, pointer-following 3D eraser (scrub single field or drop to cancel draft) & 3D stamp (drag to approve + tap/keyboard fallbacks), and cancel-draft confirmation slip.
- **Modified Files & Line Counts:**
  - `index.html`, `src/index.css`: Added `Patrick Hand` Google Font and `.font-handwriting` utility class.
  - `src/types/game.ts` (`989` lines): Added optional `FareModelId`, `FareTransitionNotice`, `FareModelPricing`, `FareNotebookSnapshot`, `PendingFareChange`, `FareChangeLogEntry` and optional `GameState` fields.
  - `src/components/governance/FaresTab.tsx` (`362` lines): Renders `FareNotebook` only in `sandbox` mode; Budget mode untouched.
  - `src/components/GovernanceModal.tsx` (`332` lines): Added unsaved blue-ink draft warning slip (`Keep Editing` / `Discard`) on close or tab switch when in Sandbox `Fares`.
  - `src/engine/sim/simEconomyAndReputation.ts` (`723` lines): Routed Sandbox ridership/yield calculations through `computeEffectiveFareMetrics`; Budget mode path untouched.
  - `src/engine/simulation.ts` (`886` lines): Applied `pendingFareChange` on effective day rollover with notification toast, rushed rep hit, and demand recompute.
  - `src/utils/storage.ts` (`753` lines): Persisted/normalized optional fare notebook fields safely.
  - `src/components/RidershipChart.tsx` (`295` lines) & `src/components/TopHeader.tsx` (`358` lines): Added optional `eventBadge` showing today's active fare change on the Operational Day chart.
  - `PROJECT_STATE.md`: Updated fare backlog note to reflect Batch 1 shipped + Batches 2 & 3 queued.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` assertions all passed cleanly (`formatGameDateShort`, notice math, comparable-fare sync on save, `tabDirty`, `projectFareImpact`, Sydney bus vs subway fare scaling).
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`989`), `src/components/governance/fares/FareNotebook.tsx` (`973`).
- **Immediate Next Step:** User visual & tactile test in **Sandbox** mode (mobile & desktop: cover/tab open, coil blue pen, ink transitions, 3D pink eraser scrub/cancel, 3D green `MC` stamp approval, stacked LCDs, `General` Day Pass & ledger, `Toronto`/`Sydney`/`DC`); then await `"Go"` for **Batch 2 (`Luxembourg`, `London` smooth concentric rings, `Zurich` ward-hop + in-tab map overlays)**.

---

## Appended Polish — Sandbox Fare Notebook Physicality, 3/4 Tools & Single-Screen Fit (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

- **New File:** `src/components/governance/fares/FareToolArt.tsx` (`118` lines): Added 3/4-perspective SVG artwork `Eraser3DSvg` (beveled pink rubber block with plain blue sleeve) and `WoodStamp3DSvg` (turned walnut wooden handle, brass ferrule, rectangular hardwood block, forest-green rubber pad).
- **Modified Files & Line Counts:**
  - `src/components/governance/fares/FareInkFields.tsx` (`341` lines): Snugged currency prefix right beside digits (no stretched gap, prevented `Light Rail` wrap), added `inlineSublabel` option, moved section notes directly beneath headings, and simplified `FarePageFooter` to single-line book-wide `Page XX` (`whitespace-nowrap`, no section name or total count).
  - `src/components/governance/fares/FareGeneralPage.tsx` (`382` lines): Removed grey eyebrow headers & intro blurb, put payment media sublabels inline, renamed `PASSES OFFERED` with `Prices set in city tab` underneath, updated transfer sublabel to `Pay per boarding if left unchecked`, tightened height, and wired continuous `Page 02`/`Page 03`.
  - `src/components/governance/fares/FareCityPage.tsx` (`430` lines): Removed grey eyebrows, renamed `MODE MULTIPLIERS` with `Multiplies Base Fare` beneath, compacted rows & Pros/Cons, simplified p. 1 hint (`See Page XX for prices.`), replaced circular seal imprint with rectangular tilted `MC · Approved · Y_ M_ D_` (`renderRectangularStampImprint`), and wired continuous `Page 04`–`Page 09`.
  - `src/components/governance/fares/FareNotebook.tsx` (`914` lines — under `1,000` watch): Removed `ERASER`/`STAMP`/`SOFT` text labels and bottom status strip; sleeker gunmetal bezel using 3/4 `Eraser3DSvg` & `WoodStamp3DSvg`; dynamic left open-book page-back stack growing thicker deeper in book (`2px -> 14px`); blue BIC pen slid cleanly **behind** coil rings with top clip (disappears while in edit mode, tap empty clip slot to return); renamed cover link to `Close Book`; renamed Quick Guide to `FareCraft Quick Guide` with matching 3/4 mini-icons & single-line `Open General →`; blended active right-edge tab flush into paper; and kept rectangular `Stamp Here` box always reachable above the fold on every page when edits exist (fixing the drag-to-stamp scroll deadlock).
  - `src/components/GovernanceModal.tsx` (`338` lines): Trimmed body padding for Sandbox `fares` tab to reduce/eliminate mobile vertical scrolling.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`989`), `src/components/governance/fares/FareNotebook.tsx` (`914`).
- **Immediate Next Step:** User visual check on phone/desktop of 3/4 tools, rectangular stamp box, coil pen hide/return, dynamic left page stack, single-screen fit, and `Page XX` flow; ready for `"Go"` on **Batch 2 (`Luxembourg`, `London` concentric rings, `Zurich` ward-hop + map overlays)**.

---

## Appended Polish — Fixed 364px Notebook Height, Red/`X` Radio Principle & Smart Footer Labels (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

- **Modified Files & Line Counts:**
  - `src/components/governance/fares/FareNotebook.tsx` (`907` lines — under `1,000` watch): Locked both the closed cover and every open page to a strict fixed `h-[364px]` (`overflow-hidden`, zero dynamic resizing); expanded `BOOK_PAGES` to `10` pages (`Guide` `01`, `General` `02`–`04`, `Toronto` `05`–`06`, `Sydney` `07`–`08`, `DC` `09`–`10`); placed the fixed-height rectangular `Stamp Approval Box` **above** `<FarePageFooter />` on every page; wired dynamic `nextLabel` (`Cont.` inside a section, `Next – General` / `Next – Toronto` / `Next – Sydney` / `Next – DC` between sections).
  - `src/components/governance/fares/FareGeneralPage.tsx` (`416` lines): Split `General` into 3 balanced pages (`General Fare Rules`, `Caps & Notice Period`, `Policy Change History`); moved `Reduced transfer link` underneath `Regional Rail Co-Fare`; enforced strict red/blue-`X` ink states on `Fare Cap Type` radio buttons (black view dot → red edit dot → faded red dot + thick blue `X` when superseded, blue dot when newly chosen) and `Transition Notice` buttons.
  - `src/components/governance/fares/FareCityPage.tsx` (`394` lines): Moved activation checkbox sublabel cleanly underneath (`Use [City] Fare Model`), replaced `See Page XX for prices.` + `General →` with `Continue for prices` across all cities, removed duplicate footer rendering (now owned by `FareNotebook.tsx`).
  - `src/components/governance/fares/FareInkFields.tsx` (`342` lines): Added optional `nextLabel` prop on `FarePageFooter` (`whitespace-nowrap shrink-0`).
  - `src/engine/fareModels.ts` (`642` lines): Dropped `(set in General)` from Toronto bullet 2 and changed `calculating` → `additional charges for` in Toronto bullet 3.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`989`), `src/components/governance/fares/FareNotebook.tsx` (`907`).
- **Immediate Next Step:** User visual check of fixed `364px` height, `General` 3-page split, red/blue-`X` radio & notice transitions, `Cont.` / `Next – City` footer flow, and stamp box placement above the footer; ready for `"Go"` on **Batch 2 (`Luxembourg`, `London` concentric rings, `Zurich` ward-hop + map overlays)**.


### Session Update — Polish Pass 3: Expanded `456px` Sandbox View, Side-by-Side Caps/Notice, Monthly Ride Cap, Smartcard Name, Bright `#1d4ed8` Ink & Scribbly `X` (`Beta 1.13.8`)
- **Modified Files & Line Counts:**
  - `src/components/GovernanceModal.tsx` (`361` lines): Added compact `← Tabs` header toggle in Sandbox Fares (`showSandboxFareTabs`) and collapsed the 6-tab recessed bay by default so the gunmetal tool bezel + taller notebook fit cleanly on one screen; close `X` unchanged.
  - `src/types/game.ts` (`996` lines — near `1,000` watch): Added `'monthly_rides'` to `FareCapMode`; added optional `smartcardName?: string` to `FareNotebookSnapshot` and `GameState`.
  - `src/engine/fareModels.ts` (`648` lines): Added `smartcardName` snapshot/apply/diff (`smartcard_name` on `general` tab) with 18-char cap and `'Smartcard'` fallback; handled `'monthly_rides'` in `capYieldMult` (`0.92`).
  - `src/engine/sim/simEconomyAndReputation.ts` (`723` lines): Included `'monthly_rides'` alongside `'monthly_spend'` (`0.92`).
  - `src/utils/storage.ts` (`757` lines): Normalized/persisted optional `smartcardName` (18-char max, `'Smartcard'` default).
  - `src/components/governance/fares/FareInkFields.tsx` (`449` lines): Switched ballpoint blue from `#1e3a8a` to brighter royal blue `#1d4ed8`; added exported `FarePaperTextField` (same black → faded red → blue handwriting + yellow highlight + eraser scrub lifecycle) and `ScribblyBlueX` (thick, crooked, hand-sketched blue `X` extending past box edges).
  - `src/components/governance/fares/FareNotebook.tsx` (`899` lines): Bumped fixed closed-cover and open-sheet height from `h-[364px]` to `h-[456px]`, removed redundant `Open General →` button from `Page 01`, switched ink accents to `#1d4ed8`, added `smartcardName` to sync effect and `revertSingleField`.
  - `src/components/governance/fares/FareGeneralPage.tsx` (`439` lines): Kept all 3 whole sections on `Page 02` with new `Card Name` field tucked under `Smartcard`; arranged `Page 03` (`Caps & Notice Period`) side-by-side with 5-option `Fare Cap Type` (`Weekly Ride Cap`, `Monthly Ride Cap`, `#` placeholders, `"in a week"` / `"in a month"` subtext on own line) next to all 6 stacked `Notice Period` buttons; wired `ScribblyBlueX` and `#1d4ed8` on superseded radios/notice buttons.
  - `src/components/governance/fares/FareCityPage.tsx` (`422` lines): Added `'monthly_rides'` cap input handling (`Monthly Free-After`, `rides` suffix, integer bounds `10–120`; `'weekly_rides'` max `40`).
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`996`), `src/components/governance/fares/FareNotebook.tsx` (`899`).
- **Immediate Next Step:** User visual check on mobile of the taller `456px` Sandbox view (`← Tabs` toggle), `Page 02` `Card Name` + unclipped `Transfers & Regional Link`, `Page 03` side-by-side 5-option Caps & 6-option Notice Period, brighter `#1d4ed8` ink & overflowing scribbly `X`; ready for `"Go"` on **Batch 2 (`Luxembourg`, `London` concentric rings, `Zurich` ward-hop + map overlays)**.


### Session Update — Polish Pass 4: Full-Screen Bezel Takeover, Dark-Teal `Tabs`, Cleaner LCDs, `Card Name` Backspace Fix & Steeper Rushed Rep Penalties (`Beta 1.13.8`)
- **Modified Files & Line Counts:**
  - `src/components/GovernanceModal.tsx` (`366` lines): Renamed `Fares` tab label → `Fare Policy`; hid the bolted top modal header (`Agency Operations & Schedule`) alongside the 6-tab bay when collapsed in Sandbox Fares; forwarded `showSandboxTabs`, `onToggleSandboxTabs`, and `onCloseModal` to `FaresTab`.
  - `src/components/governance/FaresTab.tsx` (`371` lines): Forwarded optional header control props to `<FareNotebook />` in Sandbox mode (Budget mode untouched).
  - `src/components/governance/fares/FareNotebook.tsx` (`922` lines): Placed dark-teal `Tabs` button (`bg-[#115e59]`) on the left and compact `×` close button on the right of the `CURRENT FARE MODEL:` bezel row when collapsed; removed `LIVE`, `Draft·n`, and `Editing` from the top LCD (leaving only model name + optional pending switch date); updated lower LCD labels `REV` → `Revenue` and `PAX` → `Riders` with tighter mobile sizing.
  - `src/components/governance/fares/FareInkFields.tsx` (`474` lines): Fixed `FarePaperTextField` backspace-snap bug using dedicated local `text` state synced from props only when unfocused (empty clears cleanly while typing; restores `originalValue` only on blur if left blank).
  - `src/components/governance/fares/FareGeneralPage.tsx` (`444` lines): Moved effective date off `NOTICE PERIOD` heading to bottom of `Page 03` (`New policies will be effective as of [date]`); passed `smartcardName` with `??` instead of `||`.
  - `src/engine/fareModels.ts` (`648` lines): Updated rushed rollout reputation penalties from `−2.0%` → **`−7.5%`** (`2 wks`) and `−1.0%` → **`−4.0%`** (`1 mo`) in `TRANSITION_NOTICE_OPTIONS`, `computeEffectiveFareDay`, and `applyFareSnapshotToGameState`.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`996`), `src/components/governance/fares/FareNotebook.tsx` (`922`).
- **Immediate Next Step:** User visual check on mobile of the full-screen bezel takeover (`Tabs` dark-teal button + `×`, clean top LCD, `Revenue`/`Riders` fit, `Fare Policy` tab width, `Card Name` backspace, `Page 03` bottom effective-date line + new rep hits); ready for `"Go"` on **Batch 2 (`Luxembourg`, `London` concentric rings, `Zurich` ward-hop + map overlays)**.

---

## Appended Batch — Smooth RR Ballast, Airport Fences & Median Crossing, Rounded `90°` Bends (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Modified Files & Line Counts:**
  - `src/engine/render/renderWorldBase.ts` (`201` lines): Replaced the flat `#292524` square tile fill under `regionalRowArr === 1 && z !== 6` with normal `ZONE_PALETTE.undeveloped` land fill (skipping tile gridline strokes on rail rows) so `renderRegionalRail.ts`'s existing smooth quadratic spline ballast renders cleanly over terrain while preserving `regionalRowArr` for crossings/stations/building.
  - `src/engine/city/airportParkwayStubs.ts` (`682` lines): Tightened `finalizeSingleRunwayServiceFences` — broadened `isParallelMain` to `nTier` `1..4`, dropped the premature `roadTierArr[si] <= 2` run split, kept perpendicular breaks from stripping extra adjacent fence tiles, never fenced across perpendicular terminal/street arms (`hasOwnPerpArm`), and snapped outer dead-end openings inward `1` tile when adjacent to a main-road `X` intersection.
  - `src/engine/cityGenerator.ts` (`532` lines): Moved `finalizeSingleRunwayServiceFences(buf, airportComplex)` from right after `realizeCorridorManifest` to right after `finalizeRoadAndRailNetwork` so fences and openings evaluate against the fully subdivided road grid.
  - `src/engine/routing/roadLanesAndStreetcar.ts` (`722` lines): Added `isAirportSeamFenced` and exported `isUnfencedAirportServiceOpening`; updated `getArterialCarriagewayDirs` to return `{ allowedDx: 0, allowedDy: 0 }` when a divided arterial tile (or its paired twin across the yellow median) abuts an unfenced parallel airport service-road opening, enabling bus left turns across the median without adding full intersection graphics.
  - `src/engine/render/renderSurfaceRoads.ts` (`808` lines): Added `bendSpec` for pure single-tile `2-arm` `90°` bends on Tier `1`/`2` land roads (`!isSurfaceIntersectionBox`, `roadGradeArr === 0`, `!getRegionalCrossingTypeAt`); paints matching outer-corner ground color (respecting `isElevatedView` and skipping opaque fill on heatmaps), draws a seamless quarter-circle asphalt wedge + curved `#090d16` outer curb (`R = T - 0.8`), skips straight square curbs, and aligns Tier `2`'s yellow centerline along the exact `T / 2` circular arc.
- **Verification:** `compile_applet` (`npm run build`) and `lint_applet` (`tsc --noEmit`) passed cleanly. Seeds `1001..1029` airport seam check: **`crossFenced: 0`** (fixed `1001`/`1009` perpendicular terminal crossings), **`openAllowed: 12`**, **`fencedBlocked: 36`**.
- **Watchlist:** `src/engine/city/neighbourhoodPartition.ts` (`1,226` — near `1,250` mandatory split trigger), `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`997`), `src/components/governance/fares/FareNotebook.tsx` (`922`).
- **Queued Plan — `neighbourhoodPartition.ts` Pure-Move Split (Awaiting `"Go"`):**
  1. `src/engine/city/neighbourhoodBlocks.ts` (~580 lines): `AtomicBlock`, `LandmarkProtectInput`, `tileFootprintWeight`, `getTargetFootprint`, `buildLandmarkGroupMap`, `extractIslandComponents`, `keepLandmarksWholeAcrossParts`, `splitLargeParcel`, `buildMainlandAtomicBlocks` (lines `1–580`).
  2. `src/engine/city/neighbourhoodMerge.ts` (~465 lines): `shapeCompactness`, `mergeBlocksIntoWards` (lines `581–1043`).
  3. `src/engine/city/neighbourhoodPartition.ts` (~200 lines): `alignDividedRoadBorders` (lines `1044–1226`) + barrel re-exports from `neighbourhoodBlocks.ts` and `neighbourhoodMerge.ts` so zero external imports break.
- **Follow-ups After Split:** Casa Loma western pocket border nudge; Portlands population-proximity merge rule (only merge into an adjacent district when that district's population sits near the Portlands border).

---

## Appended Batch — `neighbourhoodPartition.ts` Split + Pass 4 Boundary Notch Smoothing (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **New & Modified Files:**
  - `src/engine/city/neighbourhoodBlocks.ts` (**New**, `574` lines): Extracted `AtomicBlock`, `LandmarkProtectInput`, `isDevelopedZone`, `tileFootprintWeight`, `getTargetFootprint`, `buildLandmarkGroupMap`, `extractIslandComponents`, `keepLandmarksWholeAcrossParts`, `splitLargeParcel`, and `buildMainlandAtomicBlocks`.
  - `src/engine/city/neighbourhoodMerge.ts` (**New**, `544` lines): Extracted `MergeEdge`, `shapeCompactness`, and `mergeBlocksIntoWards`; added **Pass 4 (boundary notch/tab smoothing)** (up to `24` steps) reassigning small non-landmark street-bounded pockets (`<= 140` tiles, `<= 25%` of donor ward, keeping donor `>= 95` tiles & contiguous) when shared non-barrier neighbour border `>= 1.25×` donor border and combined compactness improves (`deltaCompact >= 0.04`).
  - `src/engine/city/neighbourhoodPartition.ts` (`201` lines): Retains `alignDividedRoadBorders` plus barrel re-exports from `neighbourhoodBlocks.ts` and `neighbourhoodMerge.ts` (zero external import changes).
- **Verification:**
  - Pure-move parity checked internally across seeds `1001, 1006, 1013, 1024, 1025` before adding Pass 4: **100% identical** ward counts, tile counts, min/max pop, and `ward_1..6` samples.
  - Final `compile_applet`, `lint_applet` (`tsc --noEmit`), and 5-seed check passed cleanly (`224` total wards, `emptyGeom: 0`, `adjConflicts: 0`; Seed `1013` smoothed jutting pocket tabs across `ward_2`/`ward_3`/`ward_4`).
- **Remaining `> 1,000`-Line Watchlist:** `src/App.tsx` (`1,157`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`997`).
- **Immediate Next Step:** Visual check of Casa Loma / smoothed borders; awaiting `"Go"` for **Portlands population-proximity merge rule** or **Fare Policy Notebook Batch 2**.

---

## Appended Batch — Fare Policy Notebook Batch 2: `Luxembourg` + `London` (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)
- **Scope:** Implemented `Luxembourg` (2 pages: `Overview` · read-only `Subsidy Ledger`) and `London` (3 pages: `Overview` · upright `4:3` `Zone Map & Slider` · `Prices & Passes`), expanding the workbook from `10` → **`15` pages**. **Zurich** remains postponed; **`AGENTS.md`** untouched.
- **New Files:**
  - `src/components/governance/fares/FareLondonMap.tsx` (**New**, `377` lines): Upright `4:3` inked sketch `<canvas>`, faint water/coast/arterials/highways/wards, dashed Regional Rail, `DT`/`AIR`/`UNI`/`PORT` markers, faded-red live vs `#1d4ed8` draft rings, `Zones: 3 · 4 · 5` selector, multi-thumb horizontal slider (`minGap: 10`, range `12..136`), `data-fare-field` eraser revert hooks, and **`Preview on Map`** magnifying-glass button.
  - `src/engine/render/renderLondonRingPreview.ts` (**New**, `83` lines): White/silver-cased (`rgba(241, 245, 249, 0.92)`) faded-red (`Live`) and `#1d4ed8` (`Draft`) concentric rings with NE-diagonal `Zone N` labels for main-map preview.
- **Modified Files:**
  - `src/types/game.ts` (`1,037` lines — **> 1,000 watch**): Added `'luxembourg'` to `FareModelId`; added London fields to `FareModelPricing`; exported `LuxSubsidyMonthRecord`, `LuxSubsidyState`, `LondonRingPreview`; added `luxSubsidy?: LuxSubsidyState` on `GameState`.
  - `src/utils/storage.ts` (`789` lines): Persisted/validated optional `luxSubsidy` in `normalizeLoadedState`.
  - `src/engine/fareModels.ts` (`1,013` lines — **> 1,000 watch**): Added `luxembourg` & `london` presets/metrics/pricing/diffing, `LUX_BASE_GRANT_PER_RIDER = 2.65`, `getDefaultLondonRadii`, `normalizeLondonRadii`, `getLondonZoneCenter`, `getMonthKeyFromDay`, `formatMonthKeyLabel`, `computeLuxembourgMonthlyGrant`, `ensureLuxSubsidyState`, `recordDailyLuxMetrics`, `closeAndRollLuxMonth`, `payoutLuxMonthGrant`, `isLuxNoticeLocked`.
  - `src/engine/simulation.ts` (`905` lines): Hooked daily Lux metrics, midnight month rollover, and Launch Day opening cheque on `pendingFareChange` activation.
  - `src/components/governance/fares/FareCityPage.tsx` (`659` lines): Added Luxembourg Page 2 read-only subsidy ledger (`$0.00` waived fares, formula cards, Last Audit / In Progress / Next Deposit `Month N − 2`), London Page 2 `FareLondonMap`, and London Page 3 `Extra Zone Fee` + `Flat Bus Fare`.
  - `src/components/governance/fares/FareGeneralPage.tsx` (`454` lines): Locked `Instant`/`2w`/`1m` notice buttons when switching into Luxembourg via `isLuxNoticeLocked`.
  - `src/components/governance/fares/FareNotebook.tsx` (`991` lines — near `1,000`): Expanded `BOOK_PAGES` to `15` pages & `NOTEBOOK_TABS` to 6 tabs; added `london_*` eraser revert handlers; auto-bumped/clamped notice to `'2m'` for Luxembourg activation; wired `onPreviewLondonMap`.
  - `src/components/governance/FaresTab.tsx` (`375` lines) & `src/components/GovernanceModal.tsx` (`376` lines): Forwarded `onPreviewLondonMap`; applied CSS `hidden` on modal outer wrapper during `hiddenForMapPreview` so notebook draft/page state stays mounted.
  - `src/engine/render/renderUtils.ts` (`465` lines), `src/engine/renderer.ts` (`63` lines), & `src/App.tsx` (`1,190` lines — **> 1,000 watch**): Added `londonRingPreview` render option & state, invoked `renderLondonRingPreview`, and rendered floating `Live`/`Draft` legend + **`← Back to Fare Policy`** return chip.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed with zero errors. `npx tsx -e` unit checks passed: `isLuxNoticeLocked`, `normalizeLondonRadii` (`[12, 22]`, `[12, 22, 32, 136]`), `luxembourg` (`$0`, `1.44×` boost), `london` (flat bus `$3.53` vs non-flat `$3.94`), and lagged payout sequence (`Y1 M3: +$2,756 from Y1 M1`, `Y1 M4: +$7,060 from Y1 M2`, `Y1 M5: +$10,976 from Y1 M3`, duplicate blocked).
- **Watchlist (`> 1,000` lines):** `src/App.tsx` (`1,190`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/engine/city/neighbourhoodGen.ts` (`1,085`), `src/types/game.ts` (`1,037`), `src/engine/fareModels.ts` (`1,013`), `src/components/governance/fares/FareNotebook.tsx` (`991`).
- **Immediate Next Step:** Visual check of Luxembourg Subsidy Ledger and London Zone Map / `Preview on Map` overlay; await `"Go"` for **Zurich** or **Portlands population-proximity merge rule**.

---

## Appended Copy Polish — Fare Model Text & `centred` Preference (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)
- **Modified Files:**
  - `src/engine/fareModels.ts` (`1,013` lines): Updated `summary` and `howItWorks` copy for `toronto`, `sydney`, `dc`, `luxembourg`, and `london` (`"value"` in Toronto, `"centred"` in London, removed `(1.00× default)` in Sydney, removed `"Launch Day pays..."` bullet in Luxembourg, simplified DC tap-off bullet).
  - `src/components/governance/fares/FareCityPage.tsx` (`655` lines): Removed muted launch-day payout footer note on Luxembourg Page 2 (`Subsidy Ledger`).
- **User Preference Logged (Canadian English House Style):** `-our` (`colour`, `favour`, `honour`, `harbour`), `-re` (`centre`/`centred`, `metre`/`kilometre` for distance; `meter` for device/verb), double-`l` (`travelled`, `cancelled`/`cancelling`), `cheque`, `neighbourhood`, `grey`, and standard Canadian `-ize` endings (`customize`, `organize`, etc.).
  - Patched existing stragglers: `src/engine/stations.ts` (`Centre Transfer Corridor`), `src/components/panels/DepotsPanel.tsx` (`Centre Map on Facility`), `src/engine/fareModels.ts` (`travelled`), `src/components/panels/routes/RouteInspector.tsx` (`Colour` / `Custom Colour Wheel`), `src/components/placement/TrackAndProjectPlacementCards.tsx` (`metres`).
- **Queued Idea:** Editable transfer window duration (`2:00` / `2h 00m`, fractional hours editable via blue pen in **General** rules) — separate follow-up batch if requested.

---

## Appended Batch — London Map/Zoom Polish & Portlands Population-Proximity Merge (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)
- **Modified Files:**
  - `src/hooks/useCanvasInteraction.ts` (`889` lines) & `src/App.tsx` (`1,190` lines): Lowered global zoom-out floor from `0.28` → **`0.10`** (wheel, pinch, zoom-out button, keyboard zoom/pan divisor).
  - `src/engine/render/renderLondonRingPreview.ts` (`83` lines): Lowered `invZ` clamp from `0.2` → **`0.08`** so rings stay crisp at full map zoom-out.
  - `src/engine/fareModels.ts` (`1,013` lines): Raised `LONDON_MAX_RING_RADIUS` from `136` → **`180`**; updated notebook titles to en-dash set (`Toronto – Flat Fares`, `Sydney – Tiered Rates`, `DC – Distance & Peak Premiums` with `"Washington DC"` in summary & tab `'DC'`, `Luxembourg – Free Transit`, `London – Ring Zones`).
  - `src/components/governance/fares/FareLondonMap.tsx` (`497` lines): Added inked paper bottom-left **`Live`** checkbox stamp + ultra-faint faded-red rings (`0.25` alpha, `0.95px`), and replaced dot markers with stamped vector icons (`Airport` plane, `University` mortarboard, `PORT` cargo ship) with edge-safe cream halos.
  - `src/components/governance/fares/FareGeneralPage.tsx` (`454` lines): Renamed heading to `Universal Fare Settings`.
  - `src/components/governance/fares/FareNotebook.tsx` (`992` lines): Stretched teal **`< Back`** button alongside both `Current Fare Model:` label and its green LCD screen.
  - `src/engine/city/neighbourhoodGen.ts` (`1,161` lines — **> 1,000 watch**): Implemented **Portlands population-proximity merge rule** (`PROX_RADIUS = 10` Manhattan tiles): fragmented donor slivers only merge into an adjacent mainland district when that district's population actually sits near the border (`nearPop >= 500 || nearPop / candPop >= 0.25`); otherwise retained with Portlands if contiguous (`bestAnyW` fallback if disconnected).
- **Verification:** `compile_applet` & `lint_applet` (`tsc --noEmit`) passed cleanly; `normalizeLondonRadii([30, 60, 110, 180], 5)` returned `[30, 60, 110, 180]`; 5-seed Portlands check (`1001, 1003, 1004, 1005, 1008`): `232` total wards, **`emptyGeom: 0`**.
- **Watchlist (`> 1,000` lines):** `src/App.tsx` (`1,190`), `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,037`), `src/engine/fareModels.ts` (`1,013`), `src/components/governance/fares/FareNotebook.tsx` (`992`).
- **Immediate Next Step:** Await user choice for Batch 3 (**Zurich**, **Custom**, global fare additions such as Japan/Korea/China/India, and/or Universal transfer window & concession tiers).

---

## Appended Batch — Fare Policy Notebook Batch 3A: Universal Settings Additions (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Scope:** Folded the three minor global variants directly into **Pages 02–03** (`Universal Fare Settings` / `Caps & Notice Period`) and existing city pricing pages (kept book at `15` pages; Budget mode untouched).
- **Modified Files & Line Counts:**
  - `src/types/game.ts` (`1,060` lines — **> 1,000 watch**): Added `'monthly_tiered'` to `FareCapMode`; added optional `annualPassEnabled`, `annualPassPrice`, `transferWindowMinutes`, `maxFreeTransfers`, `tier1SpendThreshold`, `tier1DiscountPct`, `tier2SpendThreshold`, and `tier2DiscountPct` on `FareModelPricing`, `FareNotebookSnapshot`, and `GameState`.
  - `src/utils/storage.ts` (`805` lines): Normalized/persisted Batch 3A optional fields with safe bounds (`transferWindowMinutes` `30..240` default `120`, `maxFreeTransfers` `0..5` default `0`).
  - `src/engine/fareModels.ts` (`1,205` lines — **> 1,000 watch, approaching `1,250` split trigger!**): Added preset defaults (`luxembourg` zeroed), `TRANSFER_WINDOW_MIN_MINUTES`/`MAX`, `formatTransferWindow`, `parseTransferWindow`; updated `resolveModelPricing`, `snapshotFromGameState`, `syncComparableFaresOnSave`, `applyFareSnapshotToGameState`, `summarizeDraftChanges`, and `computeEffectiveFareMetrics` (Annual Pass lift + pass revenue, timed window scaling around `120m = 0.78`, `0–5` free-transfer count mode, 2-tier monthly spend discount with top-level field precedence over `fareModelPricing`, and Luxembourg automatically ignoring Annual/Tiered at `$0.00`).
  - `src/components/governance/fares/FareInkFields.tsx` (`607` lines): Added `FarePaperDurationField` (`H:MM`, `0:30–4:00`) using the same black → faded red → `#1d4ed8` blue ink lifecycle and local focus buffer.
  - `src/components/governance/fares/FareGeneralPage.tsx` (`509` lines): Switched **Passes Offered** to a `2×2` grid adding **Annual**; upgraded **Transfers** to **Timed Window** (`"Uncheck for transfer count (0 = per board)"`) swapping nested `Duration` (`0:30–4:00`) vs `Max Free Transfers` (`0–5`); added **Tiered Monthly Discount** as the 6th radio option on Page 03.
  - `src/components/governance/fares/FareCityPage.tsx` (`755` lines): Compacted passes into a `2`-column grid adding **Annual Pass**, added 2-row **Tiered Monthly Discount** (`Tier 1/2 After $` & `Off %`) when `monthly_tiered` is selected, and added a note on Luxembourg's Subsidy Ledger when either is enabled.
  - `src/components/governance/fares/FareNotebook.tsx` (`1,032` lines — **> 1,000 watch**): Added Batch 3A sync deps, eraser revert cases (`pass_annual`, `transfer_window`, `max_free_transfers`, `*_annual`, `*_t1_*`, `*_t2_*`), and `handleActivateCityModel` top-level syncing.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` unit checks all passed (`ALL_3A_CHECKS_OK`: `mBase: 2.968`, `mAnnual: 3.038`, `mShortWin: 0.855`, `mLongWin: 0.68`, `mBoard2: 0.896`, `mTier: 0.922`, `mTierSteeper: 0.88`, `mLux: 0`). Fixed a shadowing bug caught by the unit test where `fareModelPricing[model].tier*` was read before top-level `src.tier*`.
- **Watchlist (`> 1,000` lines):** **`src/engine/fareModels.ts` (`1,205` — near `1,250` split trigger)**, `src/App.tsx` (`1,190`), `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,060`), `src/components/governance/fares/FareNotebook.tsx` (`1,032`).
- **Immediate Next Step:** User visual check on Pages 02–03 and city pricing pages; awaiting `"Go"` for **Batch 3B (`Zurich` – Municipal Zone-Grid)** (note: splitting `fareModels.ts` before adding Zurich/Custom is recommended).

---

## Appended Batch — Pure-Move Split of `src/engine/fareModels.ts` (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Scope:** Pure code move only (zero behaviour changes); barrel re-exports retained in `src/engine/fareModels.ts` so zero external imports changed.
- **New & Modified Files:**
  - `src/engine/fares/farePresets.ts` (**New**, `319` lines): `Batch1FareModelId`, `FareModelPreset`, `DEFAULT_TRANSITION_NOTICE`, `TRANSITION_NOTICE_OPTIONS`, `FARE_MODEL_PRESETS`, `BATCH1_CITY_IDS`, `LONDON_MIN_RING_RADIUS`/`MAX`/`GAP`, `getDefaultLondonRadii`, `normalizeLondonRadii`, `getLondonZoneCenter`, `getModelLabel`, `getDefaultPricingForModel`.
  - `src/engine/fares/fareHelpers.ts` (**New**, `200` lines): `LUX_BASE_GRANT_PER_RIDER`, `getMonthKeyFromDay`, `formatMonthKeyLabel`, `computeLuxembourgMonthlyGrant`, `ensureLuxSubsidyState`, `recordDailyLuxMetrics`, `closeAndRollLuxMonth`, `payoutLuxMonthGrant`, `isLuxNoticeLocked`, `roundToNickel`, `TRANSFER_WINDOW_MIN_MINUTES`/`MAX`, `formatTransferWindow`, `parseTransferWindow`, `formatGameDateShort`, `getNextFirstOfMonthDay`, `computeEffectiveFareDay`.
  - `src/engine/fareModels.ts` (`1,205` → **`714` lines**): Keeps `resolveModelPricing`, `snapshotFromGameState`, `cloneSnapshot`, `syncComparableFaresOnSave`, `EffectiveFareMetrics`, `computeEffectiveFareMetrics`, `FareImpactProjection`, `projectFareImpact`, `applyFareSnapshotToGameState`, `summarizeDraftChanges`, and `buildPendingFareChange`, plus `export *` from both new modules.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` parity check (`SPLIT_PARITY_OK`) all passed identically against Batch 3A baselines.
- **Watchlist (`> 1,000` lines):** `src/App.tsx` (`1,190`), `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,060`), `src/components/governance/fares/FareNotebook.tsx` (`1,032`). (`fareModels.ts` cleared!)
- **Immediate Next Step:** User verification gate for pure-move split; awaiting `"Go"` for **Batch 3B (`Zurich` – Municipal Zone-Grid)**.

---

## Appended Batch — Fare Policy Notebook Batch 3B: `Zurich` (`ZVV` Municipal Zone-Grid) (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Scope:** Added 3-page **`Zurich`** tab (`15` → **`18` pages**: `Overview`, interactive tap-to-paint `Zone Grid Map`, `Prices & Short-Hop`) in Sandbox Fare Policy Notebook; Budget mode untouched; Canadian English copy.
- **New & Modified Files (Line Counts):**
  - `src/engine/fares/zurichZones.ts` (**New**, `296` lines): `ZURICH_MIN_ZONES` (`4`), `ZURICH_MAX_ZONES` (`5`), `ZURICH_SHORT_HOP_MIN_MINUTES` (`15`)/`MAX` (`60`), `ZURICH_ZONE_SWATCHES`, `clampZurichZoneCount`, `clampZurichShortHopMinutes`, `getZurichCoreWardId`, `autoSeedZurichZones` (Zone 1 city-centre core + balanced angular outer regional wedges; islands join nearest coastal block), `normalizeZurichAssignments`, `areZurichAssignmentsEqual`, `computeZurichTripZoneStats` (`doubleCore` counts Zone 1 as 2 zones = **`+1` zone**, not `2×` total fare), and `getZurichZoneLabelCentroid`.
  - `src/components/governance/fares/FareZurichMap.tsx` (**New**, `483` lines): Upright `4:3` cream-paper canvas mirroring `FareLondonMap`, zone-tinted neighbourhood polygons, crisp zone seams, `DT · 2×` landmark stamp, tap-to-paint `[Z1]..[Zn]` brushes (edit mode), `Zones: 4 · 5`, `Auto` reset, bottom-left **`Live`** diff outlines (dashed red / solid blue), and bottom-right **`Preview on Map`** button.
  - `src/engine/render/renderZurichZonePreview.ts` (**New**, `192` lines): Live interactive map overlay with cached `GRID_W×GRID_H` tint canvas, white-cased zone seams, dashed red / solid blue changed-ward outlines, `Zone N` centroid badges, and `City Centre · +1 Zone` pill on core ward when `doubleCore` is active.
  - `src/types/game.ts` (`1,077` lines — **> 1,000 watch**): Added Zurich fields on `FareModelPricing` and exported `ZurichZonePreview`.
  - `src/engine/fares/farePresets.ts` (`373` lines): Added `'zurich'` to `Batch1FareModelId`, `BATCH1_CITY_IDS`, `FARE_MODEL_PRESETS`, and `getDefaultPricingForModel`.
  - `src/engine/fares/fareHelpers.ts` (`205` lines): Added `isZurichCoFareLocked`.
  - `src/engine/fareModels.ts` (`846` lines): Re-exported `zurichZones`; added Zurich support to `resolveModelPricing`, `snapshotFromGameState`, `cloneSnapshot`, `syncComparableFaresOnSave`, `computeEffectiveFareMetrics` (unified ticket locks `regionalBonus = 1.012`, `+1` core zone math, optional timed Short-Hop ticket blend), `applyFareSnapshotToGameState` (forces `regionalCoFare = true`), `projectFareImpact` (optional `zurichContext`), and `summarizeDraftChanges` (`zurich_*` keys).
  - `src/engine/render/renderUtils.ts` (`467` lines) & `src/engine/renderer.ts` (`65` lines): Added `zurichZonePreview` option and rendered `renderZurichZonePreview`.
  - `src/components/governance/fares/FareGeneralPage.tsx` (`521` lines): Auto-locked **`Regional Rail Co-Fare`** checkbox ON & disabled (`"Included in Zurich unified zone ticket"`) when Zurich is active.
  - `src/components/governance/fares/FareCityPage.tsx` (`944` lines): Added Zurich Page 1 hint, Page 2 `<FareZurichMap />`, and Page 3 `Zurich Prices & Short-Hop` (`Extra Zone Fee`, `City Centre counts as 2 zones (+1 zone)`, `Short-Hop Timed Ticket` + `Price` `$` & `Window` `15–60 min`).
  - `src/components/governance/fares/FareNotebook.tsx` (`1,109` lines — **> 1,000 watch**): Expanded `BOOK_PAGES` (`15` → **`18`**) & `NOTEBOOK_TABS` (`7` tabs), added Zurich eraser revert handlers, forced `regionalCoFare = true` on Zurich activation/stamp, passed `gameState` as `zurichContext` to `projectFareImpact`, and wired `onPreviewZurichMap`.
  - `src/components/governance/FaresTab.tsx` (`379` lines) & `src/components/GovernanceModal.tsx` (`380` lines): Forwarded `onPreviewZurichMap`.
  - `src/App.tsx` (`1,220` lines — **> 1,000 watch, near `1,250` split trigger!**): Added `zurichZonePreview` state, `hiddenForMapPreview` guard, canvas option, clear-on-close, and floating legend + `← Back to Fare Policy` chip.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` (`ALL_3B_CHECKS_OK`: `avgExtraOff: 0.5`, `avgExtraOn: 1.17`, `mBaseFare: 3.369`, `mCoreFare: 3.835`, `mShortFare: 3.641`, `mShortPax: 1.2`, `mCorePax: 1.18`, co-fare lock enforced, Batch 3A annual pass regression clean).
- **Watchlist (`> 1,000` lines):** **`src/App.tsx` (`1,220` — near `1,250` split trigger)**, `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/components/governance/fares/FareNotebook.tsx` (`1,109`), `src/types/game.ts` (`1,077`).
- **Immediate Next Step:** User visual check on Zurich (`Pages 16–18`), locked co-fare, and live zone preview; awaiting `"Go"` for **Batch 4 (`Custom` Fare Builder)**. (Consider splitting `src/App.tsx` as its own pure-move batch soon.)

---

## Appended Batch — Fare Policy Notebook Cover Art & Semi-Gloss Finish (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Modified File:** `src/components/governance/fares/FareNotebook.tsx` (`1,109` → `1,130` lines — **> 1,000 watch**).
- **Change:** Replaced the closed-cover navy placeholder inside `!isOpen` with `/assets/aistudio/FareCraft-1_b014c154.png` (`h-[456px]`, `pl-[12px]` left coil clearance on `bg-black` spine strip, `object-contain` for zero edge clipping) plus layered semi-gloss laminate sheen (diagonal reflection, upper-right overhead highlight, spine crease shadow & hinge strip, top gloss lip, subtle corner vignette), nudged vertical side-tab labels from `text-[9.5px] py-1` to `text-[8.5px] py-0.5` so `Luxembourg` fits comfortably, and shortened the gunmetal LCD label from `Current Fare Model:` to `Current Model:` to prevent mobile truncation.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.
- **Immediate Next Step:** User visual check on the semi-gloss closed cover; awaiting `"Go"` for **Batch 4 (`Custom` Fare Builder)** or `src/App.tsx` pure-move split.

---

## Appended Batch — Zurich Open-Ended Custom Zones, Gold Star Stickers & Page 18 Polish (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Scope:** Upgraded Zurich `Pages 17–18` with open-ended custom zones (`1..50`, `Auto` stays `4`/`5`), blank-start zone building with locking / double-tap clear / `Done` leftover sweep, draggable reusable metallic gold star sticker for multi-zone Premium `+1` selection (with hover glow + `Reset`), balanced centred saved rows (no horizontal scroll), and Page 18 narrow-phone polish. Budget mode untouched; version stays **`Beta 1.13.8`**.
- **Modified Files (Line Counts):**
  - `src/types/game.ts` (`1,079` — **> 1,000 watch**): Added `zurichPremiumZones?: number[]` on `FareModelPricing` and `premiumZones: number[]` on `ZurichZonePreview`.
  - `src/engine/fares/zurichZones.ts` (`468`): Added `ZURICH_MIN_ZONES` (`1`), `ZURICH_MAX_ZONES` (`50`), `getZurichZoneSwatch` (hand-tuned `1..5` + cached golden-angle HSL for `6+`), `normalizeZurichPremiumZones`, `areZurichPremiumZonesEqual`, `buildBalancedZoneRows`, `createBlankZurichAssignments`, `countUnassignedZurichWards`, `finalizeUnassignedZurichZones`, `allowUnassigned` option in `normalizeZurichAssignments`, and multi-zone `computeZurichTripZoneStats`.
  - `src/engine/fares/farePresets.ts` (`377`) & `src/engine/fareModels.ts` (`882`): Wired `zurichPremiumZones` default/clone/resolve/sync/metrics/diff (`zurichDoubleCore` stays synced to `premiumZones.length > 0` for backward compatibility).
  - `src/components/governance/fares/FareZurichMap.tsx` (`988`): Clean 2-row edit toolbar (`Auto 4`, `Auto 5`, `Custom (Blank)`, `+ Add Zone`, `Done`), `380ms` double-tap to clear active zone's locked wards back to `0`, uniform `w-[42px]` chips (`flex-wrap` in edit mode, `buildBalancedZoneRows(zoneCount, 5)` centred in saved mode), `GoldStarStickerSvg` (die-cut foil in edit mode) vs `GoldStarInkSvg` (flat gold ink + `#1c1917` keyline stroke in saved mode), draggable reusable gold star sticker with map/chip hit-testing + warm gold hover glow, and `Reset` button.
  - `src/engine/render/renderZurichZonePreview.ts` (`208`): Uses `getZurichZoneSwatch`, skips blank (`0`) tiles, and draws `#1c1917`-stroked gold stars + `(+1)` directly on every premium zone badge.
  - `src/components/governance/fares/FareCityPage.tsx` (`953`): Wired atomic `onChangeCustomZones` & `onChangePremiumZones` on Page 17; removed `City Centre counts as 2 zones (+1 zone)` checkbox from Page 18; removed `inlineSublabel` on `Short-Hop Timed Ticket`; shortened 2-col pass labels to `Day`, `Weekly`, `Monthly`, `Annual` so `$` no longer overlaps on narrow phones.
  - `src/components/governance/fares/FareNotebook.tsx` (`1,177` — **> 1,000 watch**): Wired `zurich_zurichPremiumZones` revert/activate/preview, guarded `approveWithStamp` against explicit unassigned (`0`) custom wards, and passed `onNotify={onToast}` to `FareCityPage`.
  - `src/App.tsx` (`1,222` — **> 1,000 watch, near `1,250` split trigger**): Updated floating `zurichZonePreview` pill to show premium `★` count.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` (`ALL_ZURICH_UPGRADE_CHECKS_OK`: balanced row grids `6..11`, `20` distinct swatches, `Done` sweep, `allowUnassigned`, multi-star zone stats ordering, and `summarizeDraftChanges` diff key) all passed cleanly.
- **Watchlist (`> 1,000` lines):** **`src/App.tsx` (`1,222` — near `1,250` split trigger)**, `src/components/governance/fares/FareNotebook.tsx` (`1,177`), `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,079`), `src/components/governance/fares/FareZurichMap.tsx` (`988`).
- **Immediate Next Step:** User visual check on Zurich `Pages 17–18`; awaiting `"Go"` for **Batch 4 (`Custom` Fare Builder)** (or pure-move split of `src/App.tsx`).

---

## Appended Polish — Zurich Page 17 Unobstructed Map, Edit Borders & 3-Button Stack (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Modified File:** `src/components/governance/fares/FareZurichMap.tsx` (`988` → `999` lines).
- **Changes:**
  - Removed overlaid `Live` and `Preview on Map` buttons from inside the map canvas (`max-h-[176px]`) so every neighbourhood (including coastal/island wards) is easy to tap.
  - Edit mode now draws internal neighbourhood lines in crisp green ink (`rgba(22, 163, 74, 0.72)`, `lineWidth: 1.0`) and outer zone perimeters (`az !== wz`) in blue pen ink (`#1d4ed8`, `lineWidth: 1.5`); saved/view mode keeps faint grey internal lines and charcoal outer seams.
  - `Show current zones` now draws only the dashed red outer borders of the current saved (`normLive`) zones when assignments differ — zero internal red/blue clutter inside a single zone.
  - Replaced bottom sticker row with a 2-column strip: prompt + centred draggable metallic gold star sticker on the left, and a compact 3-button stack on the right (`Show current zones`, 2-line `Preview zones / on map`, and `Redo stickers`).
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.
- **Watchlist (`> 1,000` lines):** `src/App.tsx` (`1,222` — near `1,250` split trigger), `src/components/governance/fares/FareNotebook.tsx` (`1,177`), `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,079`). (`FareZurichMap.tsx` at `999`.)
- **Immediate Next Step:** User visual check on Zurich Page 17; awaiting `"Go"` for **Batch 4 (`Custom` Fare Builder)** (or pure-move split of `src/App.tsx`).

---

## Appended Polish — BIC Pen Art, `Z1–Z12` Palette, Persistent Zone Overlay & Pending Plan Amending (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Modified Files (Line Counts):**
  - `src/engine/fares/zurichZones.ts` (`468` → `524`): Expanded hand-tuned cartographic palette through **`Z12`** (`Z5` violet `#6d28d9`, `Z6` coral `#b91c1c`, `Z7` rose/magenta `#be185d`, `Z8` slate cyan, `Z9` warm gold, `Z10` forest emerald, `Z11` rust, `Z12` indigo) + offset golden-angle sweep for `Z13+`.
  - `src/components/governance/fares/FareToolArt.tsx` (`119` → `219`): Added translucent `BluePenSvg` (clear hexagonal barrel, dark blue inner ink cartridge with air gap/meniscus, warm brass tip cone, chrome point, blue cap & pocket clip) tucked **inside** the spiral coils.
  - `src/components/governance/fares/FareZurichMap.tsx` (`999` → `1,024` — **> 1,000 watch**): Fixed stray red river/coastline seams in `Show current zones` (`la > 0 && la !== lw`, auto-off on `Custom (Blank)`), hid sticker prompt/buttons/`Redo stickers` in saved view (replaced with clean **`Show zones on play map`** persistent toggle; saved map grows to `max-h-[208px]`), and tightened edit-mode fit (`max-h-[152px]`, tighter toolbar gaps) so the gold star never clips behind the Stamp box on 2+ zone rows.
  - `src/components/governance/fares/FareInkFields.tsx` (`608` → `662`): Added `PendingPreviewContext` rendering upcoming scheduled changes in **green ink** (`#15803d`) with subtle struck-through baseline when viewing `Show changes as of [date]`.
  - `src/components/governance/fares/FareNotebook.tsx` (`1,177` → **`1,252` — `1,250` SPLIT TRIGGER**): Mounted `BluePenSvg` inside the coil spine; turned the stamped box into a **`Show changes as of [date]`** ↔ **`Back to current fares`** green-ink toggle when `pendingFareChange` exists; pre-loaded pending plans on re-entering edit mode with the amendment rule (same city model & notice period keeps `effectiveDay` if `> 14d` out or Luxembourg, adds **`+3d`** if `<= 14d` out; different city model or changed notice recomputes fresh).
  - `src/components/governance/fares/FareCityPage.tsx` (`959`), `src/components/governance/FaresTab.tsx` (`385`), `src/components/GovernanceModal.tsx` (`386`): Forwarded `showZurichZoneOverlay` & `onToggleZurichZoneOverlay`.
  - `src/App.tsx` (`1,222` → **`1,254` — `1,250` SPLIT TRIGGER**): Added `showZurichZoneOverlay` state & `effectiveZurichPreview` memo so saved Zurich zones remain pinned on the play map until toggled off.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` (`Z5: #6d28d9 Z6: #b91c1c Z7: #be185d SWATCHES_20_DISTINCT_OK`) passed cleanly.
- **Watchlist / Split Triggers:** **`src/App.tsx` (`1,254` — TRIGGER HIT)**, **`src/components/governance/fares/FareNotebook.tsx` (`1,252` — TRIGGER HIT)**, `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,079`), `src/components/governance/fares/FareZurichMap.tsx` (`1,024`).
- **Immediate Next Step:** User visual check on this batch; recommend explicit `"Go"` for a pure-move split of `src/App.tsx` and/or `FareNotebook.tsx` before **Batch 4 (`Custom` Fare Builder)**.

---

## Appended Batch — Batch A Pure-Move Split: `App.tsx` & `FareNotebook.tsx` (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Disposition:** Pure code moves only (zero behaviour changes, version strictly **`Beta 1.13.8`**).
- **Split 1 — `FareNotebook.tsx` (`1,253` → `746` lines):**
  - `src/components/governance/fares/fareNotebookHelpers.ts` (**New**, `275` lines): Moved `NotebookTabId`, `DragToolState`, `BOOK_PAGES`, `MAX_BOOK_PAGE`, `getBookPageForTab`, `NOTEBOOK_TABS`, `revertFareSnapshotField` (from `revertSingleField`), and `activateCityModelOnDraft` (from `handleActivateCityModel`).
  - `src/components/governance/fares/FareNotebookChrome.tsx` (**New**, `348` lines): Moved `FareTopBezel` (with `renderProjSpan`), `FareClosedCover`, `FareQuickGuidePage`, and `FareFloatingDragTool`.
  - `src/components/governance/fares/FareNotebook.tsx` (**Modified**, `746` lines): Rewired to extracted helpers and chrome; re-exports `type { NotebookTabId }`.
- **Split 2 — `App.tsx` (`1,255` → `784` lines):**
  - `src/hooks/useAppSimulationLoop.ts` (**New**, `179` lines): Moved `effectiveZurichPreview` memo and main `requestAnimationFrame` simulation/render loop. Imports `CameraState` from `src/engine/render/renderUtils.ts`.
  - `src/hooks/useLaunchTransition.ts` (**New**, `115` lines): Moved `NewCityLaunchOpts`, launch/preview tunnel state, timers, reveal `rAF` effect, and start/finish callbacks.
  - `src/components/AppMapOverlays.tsx` (**New**, `245` lines): Moved `applyToggleStopTerminus`, `TutorialTracker`, `CurbStopOverlays`, `TerminalOverlays`, `StationOverlays`, `LoopOrIslandOverlay`, `TrackTechOverlays`, and toast pill. Derives overlay prop types via `React.ComponentProps`.
  - `src/components/AppModals.tsx` (**New**, `321` lines): Moved `LedgerModal`, `RedevelopmentModal`, `GovernanceModal` (plus policy/schedule/settings/default-colour handlers), London/Zurich floating preview pills, and `AppLaunchTunnel`. Imports `TutorialMode` from `src/engine/tutorial.ts`.
  - `src/App.tsx` (**Modified**, `784` lines): Rewired to extracted hooks and overlay/modal hosts.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly with zero errors.
- **Remaining `> 1,000` Watchlist (All Under `1,250` Trigger):** `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,079`), `src/components/governance/fares/FareZurichMap.tsx` (`1,024`).
- **Immediate Next Step:** User visual/functional verification gate on the pure-move splits, then awaiting `"Go"` to plan/execute **Batch B (FareCraft UX Polish)** (top-edge `Help` + flipped-past tabs + right-side `History` tab, 2nd Help page, escalating pen jiggle on locked black ink, torn thermal sample receipt popup, London Page 14 parity + Analytics `Fare Zones` toggle).

---

## Appended Batch — Batch B: FareCraft UX Polish (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Modified & Created Files (Line Counts):**
  - `src/index.css` (`184` lines): Added 3-tier escalating pen-jiggle keyframes (`mcPenJiggle1/2/3`, `.animate-pen-jiggle-1/2/3`) with `prefers-reduced-motion: reduce`.
  - `src/components/governance/fares/fareNotebookHelpers.ts` (`282` lines): Added `'history'` tab id, `shortLabel` (`Gen`, `TOR`, `SYD`, `DC`, `LUX`, `LDN`, `ZRH`), `getTabOrderIndex`, 2nd `guide` sub-page, and re-numbered `BOOK_PAGES` (`19` pages: `Help` p1–2, `Gen` p3–4, `TOR` p5–6, `SYD` p7–8, `DC` p9–10, `LUX` p11–12, `LDN` p13–15, `ZRH` p16–18, `History` p19).
  - `src/components/governance/fares/FareNotebookChrome.tsx` (`479` lines): Added `FareTopTabs` (`Help` left, `History` right, flipped-past sections parked in between) and `FareQuickGuidePage` Page 2 (*Pending Changes & Maps*).
  - `src/components/governance/fares/FareSampleReceipt.tsx` (**New**, `412` lines): Slightly askew torn thermal receipt popup (`rotate-[-1.4deg]`, serrated top/bottom SVG edges, faint paper grain/barcode), fixed 8-digit zero-padded serial number (`generateReceiptSerial()`), and `computeSampleReceipt` across 3 trips (`Short Hop`, `Downtown`, `Airport`).
  - `src/components/governance/fares/FareNotebook.tsx` (`858` lines): Wired `FareTopTabs`, upcoming-only right-edge tabs, `history` tab reusing `FareGeneralPage` timeline, capture-phase escalating pen jiggle on locked black-ink taps (excluding stamp box, `Close Book`, `Receipt`, footer nav, and play-map overlay toggles via `data-allow-view-click="true"`), edit-mode **`Receipt`** button + `FareSampleReceiptOverlay`, and forwarded `showLondonRingOverlay` / `onToggleLondonRingOverlay`.
  - `src/components/governance/fares/FareInkFields.tsx` (`665` lines) & `src/components/governance/fares/FareZurichMap.tsx` (`1,025` lines — **> 1,000 watch**): Added `data-allow-view-click="true"` on footer nav and persistent `Show zones on play map` button.
  - `src/components/governance/fares/FareLondonMap.tsx` (`531` lines): Removed overlaid `Live`/`Preview on Map` canvas buttons; edit mode shows `Show current rings` + 2-line `Preview rings / on map` below the map, saved mode shows persistent `Show rings on play map` toggle (matching Zurich parity).
  - `src/components/governance/fares/FareCityPage.tsx` (`965`), `src/components/governance/FaresTab.tsx` (`391`), `src/components/GovernanceModal.tsx` (`392`), `src/components/AppModals.tsx` (`333`), `src/hooks/useAppSimulationLoop.ts` (`198`), `src/App.tsx` (`808`): Added `showLondonRingOverlay` state, `effectiveLondonPreview` memo, and prop forwarding.
  - `src/components/UtilityDrawer.tsx` (`828` lines): Added conditional **`Fare Zones`** toggle directly under **`Neighbourhoods`** in Analytics → `Boundaries` whenever `london` or `zurich` is active.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` receipt/serial check passed cleanly (`toronto [3.25,3.25,3.25]`, `sydney [3.25,4.71,4.71]`, `dc [3.03,5.24,6.59]`, `luxembourg [0.00,0.00,0.00]`, `london [3.25,4.50,7.00]`, `zurich [2.60,5.65,8.05]`, 100/100 8-digit serials `RECEIPT_CHECKS_OK`).
- **Remaining `> 1,000` Watchlist (All Under `1,250` Trigger):** `src/engine/city/neighbourhoodGen.ts` (`1,161`), `src/engine/city/neighbourhoodHelpers.ts` (`1,134`), `src/types/game.ts` (`1,079`), `src/components/governance/fares/FareZurichMap.tsx` (`1,025`).
- **Immediate Next Step:** User visual check on Batch B, then awaiting `"Go"` to plan **Batch 4 (`Custom` Fare Builder + Named Structural Blueprints & History Archive + Settings Import)**.

---

## Appended Polish — Fixed Tab Slots, Closed Top Tabs & Ballpoint Tip (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/governance/fares/FareToolArt.tsx`:** Split `BluePenSvg` into a 3-part flex column (unstretched fixed-aspect cap SVG, stretchable clear barrel + ink tube, sleek unstretched BIC brass ballpoint tip + fine steel nib).
- **`src/components/governance/fares/FareNotebookChrome.tsx`:** Added `closed` mode on `FareTopTabs` showing **`Help`** (left) and **`History`** (right) above the closed cover; tucked protruding blue pen cap inside closed-cover coils (`-top-3.5`).
- **`src/components/governance/fares/FareNotebook.tsx`:** Mounted `<FareTopTabs closed ... />` above `FareClosedCover`, raised open-book pen cap (`-top-3.5`), and locked right-edge tabs to 7 fixed equal slots (`empty` spacers for flipped-past sections so remaining tabs never stretch).
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.

---

## Appended Polish — Closed-Cover Cap Peek, Vertical Pen Jiggle & Rubber Grip (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/governance/fares/FareNotebookChrome.tsx` (`488` lines):** Clipped the closed-cover `BluePenSvg` container to `-top-3.5 h-[15px] overflow-hidden` so only the tip of the blue cap peeks above the top edge while closed (hiding the barrel from the left spine).
- **`src/index.css` (`184` lines):** Updated `mcPenJiggle1/2/3` to escalating vertical `translateY` bounces (`-2.5px` / `-5px` / `-7.5px`) with subtle wobble (`±0.8°` / `±1.4°` / `±2°`, minimal `translateX` `±0.2–0.4px`) so the pen stays contained inside the spiral coils.
- **`src/components/governance/fares/FareToolArt.tsx` (`254` lines):** Inserted a fixed-aspect matte royal-to-navy blue rubber grip SVG (`h-[54px]`) with 7 horizontal ribs between the stretchable clear barrel and the brass ballpoint tip.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.

---

## Appended Polish — Centered Vertical Pen Jiggle, Flush Cap Height, Deeper Cover Spine & `-20°` Roundel Watermark (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/index.css` (`184` lines):** Removed duplicate `translateX(-50%)` from `mcPenJiggle1/2/3` so Tailwind v4's standalone `translate` property keeps the pen strictly centered in the coils while bouncing vertically with subtle rotation.
- **`src/components/governance/fares/FareNotebookChrome.tsx` (`601` lines):** Raised the closed-cover cap peek to `-top-[18px] h-[19px]` to align with the thin top tabs, extended the black cover deeper beneath the coils (`-mr-2.5` → `-mr-4`, `pl-[12px]` → `pl-[18px]`, hinge crease `left-[14px]` → `left-[20px]`), and added masked single-ink `FarePageWatermark` (`-20°` transit roundel with smart two-line city/agency split).
- **`src/components/governance/fares/FareNotebook.tsx` (`876` lines):** Raised the open-book pen cap to `-top-[18px]` to match closed-cover/tab height and mounted `FarePageWatermark` at `z-0` beneath a `relative z-[1]` content wrapper so text and opaque map graphics sit naturally on top.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.

---

## Appended Polish — Active Right-Side Tab, Rigid Pen Cap, Flush Cap Position & Model-Specific Receipts (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/governance/fares/FareNotebookChrome.tsx` (`600` lines):** Changed `FareTopTabs` `parkedTabs` check from `<=` to `<` so only flipped-past chapters park on top; raised closed-cover cap peek to `-top-[22px] h-[23px]` and nudged right `left-[calc(50%+4px)]`.
- **`src/components/governance/fares/FareToolArt.tsx` (`256` lines):** Removed `justify-between`, isolated `BluePenSvg` into a single GPU-composited layer (`isolate transform-gpu [backface-visibility:hidden]`), overlapped cap/barrel/grip/tip seams (`-mb-[3px]` / `-mt-[2px] -mb-[2px]`), and halved the upper ink air gap so the cap never visually separates during jiggle.
- **`src/components/governance/fares/FareSampleReceipt.tsx` (`492` lines):** Added `tripLabels` and optional `modelOverride`; replaced generic trips with model-specific 3-tab receipt sets (`toronto`, `sydney` using `lrtMultiplier`, `dc`, `luxembourg`, `london`, `zurich` with `★Z_ Premium (+1 zone)` flagged on `2 Zones` and `Cross-Zone` whenever a premium zone is enabled).
- **`src/components/governance/fares/FareNotebook.tsx` (`889` lines):** Changed right-edge spacer check from `<=` to `<` (highlighting active chapter tab on the right edge), matched open-book cap height to `-top-[22px]` without transition conflict during jiggle, and passed the currently viewed city chapter tab as `modelOverride` to `computeSampleReceipt`.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `npx tsx -e` receipt checks passed cleanly (`sydney ['Bus','Light Rail','Subway']`, `zurich 2Z Z1 → ★Z2` with `★Z2 Premium (+1 zone)`).

---

## Appended Polish — Exact-Aspect Pen Segments & Below-Stamp `Continue to view` Hints (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **`src/components/governance/fares/FareToolArt.tsx` (`258` lines):** Replaced fixed heights (`h-[54px]` / `h-[22px]`) on cap, grip, and tip SVGs with exact `viewBox` aspect ratios (`aspect-[28/66]`, `aspect-[28/72]`, `aspect-[28/32]`) to eliminate letterbox gaps, overlapped the cap `-mb-[4px]` over the barrel, and added a subtle top contact shadow inside the barrel so it visibly tucks inside the cap.
- **`src/components/governance/fares/FareCityPage.tsx` (`956` lines):** Removed the inline page-1 `"Continue ..."` hint.
- **`src/components/governance/fares/FareNotebook.tsx` (`903` lines):** Moved the right-aligned `"Continue to view ..."` line directly below the Stamp Approval Box (above the footer) on city overview pages using updated copy (`rates` for Toronto/Sydney/DC, `subsidies` for Luxembourg, `zone map` for London & Zurich).
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed cleanly.

---

## Appended Fix — Asset Cleanup (`197 MB → 1.3 MB`), Cover Relocation & Mobile Loop Throttling (`Beta 1.13.8`, `AISTUDIO_MOBILE`)
- **Moved Cover & Cleaned Uploads:** Moved `public/assets/aistudio/FareCraft-1_b014c154.png` → **`public/assets/farecraft-cover.png`** (`1.3 MB`) and deleted all 286 obsolete files in `public/assets/aistudio/` (shrinking `dist/` to **`6.5 MB`** total).
- **`src/components/governance/fares/FareNotebookChrome.tsx` (`600` lines):** Updated cover `<img src>` to `/assets/farecraft-cover.png`.
- **`src/hooks/useAppSimulationLoop.ts` (`205` lines) & `src/App.tsx` (`810` lines):** Added `blockingModalOpen` gating so the loop draws one fresh frame behind a blocking modal then skips redundant 60 fps canvas redraws, and only triggers periodic `syncHud()` re-renders (relaxed `0.18s → 0.25s`) when `spd > 0 && !blockingModalOpen`.
- **Verification:** `compile_applet`, `lint_applet` (`tsc --noEmit`), and `restart_dev_server` passed cleanly (`dist/` `6.5 MB`).
