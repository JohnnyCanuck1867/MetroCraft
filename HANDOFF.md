From: AISTUDIO_LAPTOP

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`)
- **Last Session Focus:** Added visual-only **elevated (`+1`) support piers** in the cutaway builder (`cutawayRenderer.ts`) and **block roof textures, park tree canopies, and waterfront depth/shoreline ripples** on the main map (`renderWorldBase.ts`), and saved the remaining main-map overhaul ideas + PC Batch D in `PROJECT_STATE.md`.
- **Current Build Status:** **`compile_applet` PASS** + **`lint_applet` (`tsc --noEmit`) PASS** (0 errors).
- **Immediate Next Step:** Visual verification gate — user to inspect elevated `+1` support piers over open ground, straight roads (curb straddle bents), and intersections (skipped), plus main-map building roofs, park canopies, and coastal water depth/foam before choosing the next queued overhaul batch. **0 files `>= 1,250`** remain; **`2` files `1,000–1,249`** remain (`src/types/game.ts` [exempted], `src/App.tsx`).

---

## Current Session — Docs Sync & `1,000+`-Line Audit (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

### Created / Modified Files
- `HANDOFF_RECONCILIATION_BACKUP.md` *(NEW)*: Soft backup of open bugs, unverified visual/mobile checks (Batches 1–11), unlogged files (`FareZurichMap.tsx`, `zurichZones.ts`, `renderZurichZonePreview.ts`, etc.), and minor wording notes before overwriting `HANDOFF.md`.
- `PROJECT_STATE.md`: Synced module map & exact line counts (`src/App.tsx`, `src/types/*`, `fares/*`, `governance/fares/*`, `station/cutaway/*`, `routeRecommender.ts`, `renderProtoRouteOverlay.ts`, `renderZurichZonePreview.ts`, `RouteSuggestionsModal.tsx`, `DepotOverlay.tsx`, `AppMapOverlays.tsx`, `AppModals.tsx`, `useAppSimulationLoop.ts`, `useLaunchTransition.ts`, etc.); updated crush load `115%` → `120%`; updated **Fares / Policy UX** status; added queued **Turnaround Loop Deletion & Half-Tile Exit Stub** item; refreshed **Oversized Module Splits** list with verified counts; summarized `AISTUDIO_MOBILE` Batches 1–11 in Completed.
- `HANDOFF.md`: Overwritten cleanly under `From: AISTUDIO_LAPTOP` per platform handoff rules.

### Verified `>= 1,000`-Line Files (`src/`, 2026-12-30)
- **Mandatory Split Trigger (`>= 1,250` lines — 4 files):**
  1. `src/components/station/cutaway/CutawayStationEditor.tsx` (`1,793`)
  2. `src/components/panels/BuildNetworkPanel.tsx` (`1,353`)
  3. `src/engine/projects.ts` (`1,341`)
  4. `src/engine/routeRecommender.ts` (`1,320`)
- **Watch Tier (`1,000–1,249` lines — 16 files):**
  `types/game.ts` (`1,193`), `cutawayRenderer.ts` (`1,180`), `FareCityPage.tsx` (`1,168`), `neighbourhoodGen.ts` (`1,161`), `App.tsx` (`1,152`), `neighbourhoodHelpers.ts` (`1,134`), `cutawayRules.ts` (`1,129`), `cutawayPrimitives.ts` (`1,096`), `trackCurveGeometry.ts` (`1,092`), `FareNotebook.tsx` (`1,084`), `islandAndBeachGen.ts` (`1,074`), `trackCorridorPlanning.ts` (`1,069`), `fareModels.ts` (`1,060`), `loopClosure.ts` (`1,055`), `FareZurichMap.tsx` (`1,025`), `genHelpers.ts` (`1,004`).

### Observations / Reconciliation
- Open items from `AISTUDIO_MOBILE` Batches 1–11 are preserved in `HANDOFF_RECONCILIATION_BACKUP.md` (including the queued **loop deletion + half-tile exit stub** bug and unlogged Zurich map/preview verification).
- Previously flagged `airportGen.ts` (`281`), `corridorAStar.ts` (`676`), `stopPlacement.ts` (`432`), `StationBoxEditor.tsx` (`742`), and `useRouteBuilder.ts` (`627`) are all under `1,000` lines now.

---

## Appended Session — Tier 1 Pure-Move Splits (`S4`, `S3`, `S2`, `S1`) (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** Pure-move refactor (zero behaviour changes, zero caller signature changes, zero circular imports). Every modified/new file is `<= 800` lines.
- **S4 — Route Recommender (`1,320` → `230` orchestrator):**
  - `src/engine/routeRecommenderPathing.ts` *(NEW, `572` lines)* — geometry/pathing helpers & `buildCandidates`.
  - `src/engine/routeRecommenderScoring.ts` *(NEW, `569` lines)* — `STAFF_ROSTER`, proto-route types, mode evaluation & `scoreAndBuildSuggestion`.
  - `src/engine/routeRecommender.ts` *(`230` lines)* — re-exports `STAFF_ROSTER` + types; retains `generateProtoRouteBatch`, `isProtoRouteCovered`, `replaceCoveredProtoRoutes`.
- **S3 — Projects (`1,341` → `688` lifecycle/stats):**
  - `src/engine/projectPhaseItems.ts` *(NEW, `671` lines)* — `BUILD_TIME_HOURS_TESTING`, `ProjectPhaseItem`/`ProjectPhaseItemKind`, `listProjectItems`, `moveProjectItemToPhase`, `splitProjectIntoTwoPhases`.
  - `src/engine/projects.ts` *(`688` lines)* — imports & re-exports all moved symbols unchanged.
- **S2 — Build Network Panel (`1,353` → `307` coordinator):**
  - `src/components/panels/PhaseBoardDrawer.tsx` *(NEW, `266` lines)* — 4-column Phase Board (`MapPin`, turnback warnings, `◀`/`▶` bump arrows).
  - `src/components/panels/DraftToolPalette.tsx` *(NEW, `597` lines)* — mode-filtered construction tool palette.
  - `src/components/panels/ProjectHubSection.tsx` *(NEW, `327` lines)* — Capital Construction hub, active/completed projects & quick demolish.
  - `src/components/panels/BuildNetworkPanel.tsx` *(`307` lines)* — props unchanged; mounts the 3 extracted components.
- **S1 — Cutaway Station Editor (`1,793` → `623` canvas orchestrator):**
  - `src/components/station/cutaway/cutawayEditorHeader.tsx` *(NEW, `269` lines)* — `CutawayHeaderBar`, `CutawayToast`, shared popover/issue/prompt types.
  - `src/components/station/cutaway/cutawayEditorControls.tsx` *(NEW, `325` lines)* — `CutawayExplodeRail`, `CutawayCompassDpad`, `CutawayBottomDrawer`.
  - `src/components/station/cutaway/cutawayEditorPopovers.tsx` *(NEW, `200` lines)* — `CutawayPopovers` (`reset`, `exit`, `issues`, `controls`, `rules`, `shops`; fixed `CutawayRetailSlotSpec` → `CutawayRetailSlot`).
  - `src/components/station/cutaway/useCutawayEditorActions.ts` *(NEW, `800` lines)* — `computeCutawayStationIssues` & `useCutawayEditorActions`.
  - `src/components/station/cutaway/CutawayStationEditor.tsx` *(`623` lines)* — props unchanged; fixed `activeLayout: CutawayLayout` type narrowing; mounts extracted header/toast/controls/popovers.
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors). Re-verified `src/` scan: **0 files `>= 1,250` lines**; **16 watch-tier files (`1,000–1,249`)** remain.
- **Note / Follow-up:** `useCutawayEditorActions.ts` landed right at `800` lines (at target cap; fine to keep intact). Candidate small folder-grouping batch later: `src/components/panels/buildNetwork/` mirroring `src/components/panels/routes/`.
- **Visual Verification Gate:** User to visually check `CutawayStationEditor`, `BuildNetworkPanel`, Phase Board, and `Route Ideas` before the next batch.

---

## Appended Session — Turnaround Loop Deletion & Station Exit Stub / Pass-Through Chaining (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** Bug fix (3 surgical edits; zero unrelated refactors).
- **Modified Files & Resulting Line Counts:**
  - `src/hooks/tileActions/tileTrackAndStationActions.ts` (`289` lines) — Tracked `before` counts for `loops`, `safetyIslands`, `parkRides`, `kissRides`, plus `depIdx`, `stIdx`, `porIdx`, and `bikeHubRemoved` so demolishing **draft (unpaid)** turnaround loops and other unpaid draft facilities always triggers `recomputeAccessibilityAndDemand`, `syncHud()`, and the `"Draft demolished"` toast (fixing stale Phase Board / HUD entries).
  - `src/engine/tracks/trackCurveGeometry.ts` (`1,286` lines — **flagged `>= 1,250` split trigger**) — Removed the `hasCompatibleTrackAt` guard around abutting short-edge station anchors in `getAnchorConstraint` so chaining a second corridor keeps `affixEdgePt`/`throatPt`; added exported `StationPassThrough` & `findStationPassThroughAt`; extracted `buildSingleSpanSubLegs`, relaxed `fwd > -0.25`, preserved station throats on short spans, collapsed redundant abutting-tile waypoints within `0.15` of `throatPt` to eliminate kinks; updated `buildSubLegsFromWaypoints` (optional `gameState`, `tier`, `mode`) to split chained waypoints through intermediate `3×1` stations into tangential arrival at incoming stub end → straight run through stub + station + opposite stub → tangential departure off exit stub end.
  - `src/engine/tracks/trackCorridorPlanning.ts` (`1,089` lines — watch tier) — Passed `gameState`, `tier`, `mode` into `buildSubLegsFromWaypoints` and added intermediate pass-through station tiles ±1 to `exemptJointKeys`.
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors).
- **File-Size Flag:** `src/engine/tracks/trackCurveGeometry.ts` is now **`1,286` lines** (crossed the `1,250`-line split trigger; not auto-split inside this bug-fix batch per `AGENTS.md`). Candidate clean split: move `findStationPassThroughAt` + `buildSingleSpanSubLegs` / `buildSubLegsFromWaypoints` into `src/engine/tracks/trackWaypointChaining.ts` in a dedicated pure-move batch if approved.

---

## Appended Session — P1 + Group B Pure-Move Splits & `game.ts` Exception (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** Pure-move refactor (zero behaviour changes, zero circular imports, zero external caller changes). Every modified/new file is `<= 800` lines.
- **P1 — Track Curve Geometry (`1,286` → `701`):**
  - `src/engine/tracks/trackWaypointChaining.ts` *(NEW, `600` lines)* — `StationPassThrough`, `findStationPassThroughAt`, `snapCurvedWaypointTile`, private `buildSingleSpanSubLegs`, `buildSubLegsFromWaypoints`. Imports from `./trackCurveGeometry` and `../railConnectivity`.
  - `src/engine/tracks/trackCurveGeometry.ts` *(`701` lines)* — Removed moved waypoint/pass-through functions and unused `GRID_H`/`GRID_W`; exported `resolveHeadingToward`, `solveTangentStartToPoint`, `solveTangentPairSpan`.
- **GB1 — Track Corridor Planning (`1,089` → `676`):**
  - `src/engine/tracks/trackWideningAndInspect.ts` *(NEW, `431` lines)* — `sampleCorridorPointAtDistance`, `commitCurvedCorridor`, `findTrackWideningSpan`, `inspectTrackAtTile`. Uses `import type` only from `./trackCorridorPlanning` (no runtime cycle).
  - `src/engine/tracks/trackCorridorPlanning.ts` *(`676` lines)* — Rewired `buildSubLegsFromWaypoints`/`findStationPassThroughAt` imports to `./trackWaypointChaining`; removed moved helpers and pruned unused imports (`DIRS_4`, `VEHICLE_SPECS`, `getStationsCoveringTile`, `archiveMajorCorridorProject`, `TILE_METERS`, `getVehicleCurveCompatibility`, `normAngleDiff`).
  - `src/engine/trackCurves.ts` *(`33` lines)* — Thin barrel updated to re-export `snapCurvedWaypointTile` from `./tracks/trackWaypointChaining` and `sampleCorridorPointAtDistance`, `commitCurvedCorridor`, `findTrackWideningSpan`, `inspectTrackAtTile` from `./tracks/trackWideningAndInspect`.
- **GB2 — Loop Closure (`1,055` → `301`):**
  - `src/engine/routing/mirrorReturnLoop.ts` *(NEW, `764` lines)* — `mirrorReturnRouteLoop` plus private `projectMirroredCorridorTile`, `canDirectStepBus`. Imports `autoCloseRouteLoop`, `hasTailTrackNearTerminal` from `./loopClosure`.
  - `src/engine/routing/loopClosure.ts` *(`301` lines)* — Exported `hasTailTrackNearTerminal`; removed moved mirror-return helpers and pruned unused imports (`BusTerminal`, `isDividedTwoTileRoadTier`, `isSurfaceRoadTier`, `idxOf`, `EDGE_DELTAS`, `RailCellEntry`, `buildRailTrackMap`, and `./roadLanesAndStreetcar` imports).
  - `src/engine/pathfinding.ts` *(`33` lines)* — Thin barrel updated to re-export `mirrorReturnRouteLoop` from `./routing/mirrorReturnLoop`.
- **`AGENTS.md` Update:** Documented the approved architectural exception for `src/types/game.ts` (`1,193` lines — static type/spec barrel; **revisit splitting if it surpasses `1,400` lines**).
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors). Re-verified `src/` scan: **0 files `>= 1,250` lines**; **13 watch-tier files (`1,000–1,249`)** remain (`types/game.ts` `1,193` [exempted], `cutawayRenderer.ts` `1,180`, `FareCityPage.tsx` `1,168`, `neighbourhoodGen.ts` `1,161`, `App.tsx` `1,152`, `neighbourhoodHelpers.ts` `1,134`, `cutawayRules.ts` `1,129`, `cutawayPrimitives.ts` `1,096`, `FareNotebook.tsx` `1,084`, `islandAndBeachGen.ts` `1,074`, `fareModels.ts` `1,060`, `FareZurichMap.tsx` `1,025`, `genHelpers.ts` `1,004`).
- **Verification Gate:** Pure-move refactor must be visually/numerically verified in-game (curved track chaining/pass-through, 3/4-track widening & Tech Specs popover, `Mirror Return` / loop closure) before starting the next batch.

---

## Appended Session — Cutaway + City Gen Pure-Move Splits (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** Pure-move refactor (zero behaviour changes, zero circular imports, zero external caller signature changes). Every modified/new file is `<= 800` lines (`422–718`).
- **Cutaway Splits (3):**
  - `src/components/station/cutaway/cutawayRenderer.ts` (`633`) + `cutawaySurfaceObjects.ts` *(NEW, `550`)* — moved `drawHeadhouse`, `drawAdjoiningTerminal`.
  - `src/components/station/cutaway/cutawayRules.ts` (`579`) + `cutawayAmenities.ts` *(NEW, `576`)* — moved `clampPt`, `computeRetailBaySlots`, `computeWcSlots`, `syncBaysToPlatforms`, `runDeletionCascade`, `hasBuiltDependentOnTierRemoval`, `findBestPlatformPlacement`, `getDraftSummary`, `computeCutawayDraftCost`, `formatDraftCostCompact`. Updated callers: `CutawayStationEditor.tsx`, `useCutawayEditorActions.ts`, `cutawayRenderer.ts`.
  - `src/components/station/cutaway/cutawayPrimitives.ts` (`584`) + `cutawayTierOverlays.ts` *(NEW, `532`)* — moved `drawTierTracks`, `drawPortalsAndRamps`, `drawReachableTrackHighlights`, `drawGhostCoreSlice`, `drawGhostBaysOnTier`, `drawTierBadge`, `drawAnchorHighlights`, `drawNorthArrow`, `drawInvalidTooltips`. Updated caller: `cutawayRenderer.ts`.
- **City Gen Splits (4):**
  - `src/engine/city/neighbourhoodGen.ts` (`630`) + `neighbourhoodRebalance.ts` *(NEW, `602`)* — moved `topUpUnderpopulatedWards` and `rebalanceNeighbourhoodsJan1` (non-cyclic re-export preserved in `neighbourhoodGen.ts`).
  - `src/engine/city/neighbourhoodHelpers.ts` (`422`) + `neighbourhoodBoundaries.ts` *(NEW, `718`)* — moved `computePoleAndSegments` (`import type { RegionalLineGeom }` only).
  - `src/engine/city/islandAndBeachGen.ts` (`652`) + `parkAndIslandTrails.ts` *(NEW, `494`)* — moved `simplifyFootpath`, `populateIslandPoisAndTrails`, `generateAnchorParkTrails`.
  - `src/engine/city/genHelpers.ts` (`485`) + `roadAndCrossingHelpers.ts` *(NEW, `527`)* — moved `classifyRegionalCrossings`, `getRegionalCrossingTypeAt`, `isAtGradeRegionalCrossingTile`, `isOnRegionalRailCrossingTile`, `isNearAtGradeRegionalCrossing`, `cleanDividedArterialPairsAndTransitions`. Updated all 12 callers: `renderSurfaceRoads.ts`, `renderRegionalRail.ts`, `roadGridGen.ts`, `redevTickAndRender.ts`, `stopRecommender.ts`, `trackCorridorPlanning.ts`, `roadLanesAndStreetcar.ts`, `cityGenerator.ts`, `tileTrackBuildAction.ts`, `tileStationActions.ts`, `tileFacilityAndRouteActions.ts`, `storage.ts`.
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors). Re-verified `src/` scan: **0 files `>= 1,250` lines**; **6 watch-tier files (`1,000–1,249`)** remain (`types/game.ts` `1,193` [exempted], `FareCityPage.tsx` `1,168`, `App.tsx` `1,152`, `FareNotebook.tsx` `1,084`, `fareModels.ts` `1,060`, `FareZurichMap.tsx` `1,025`).
- **Verification Gate:** Pure-move refactor must be visually/numerically verified in-game (Cutaway Station Editor rendering/amenities/costing, neighbourhood boundaries & Jan 1 rebalance, island/park trails, regional rail crossings, and divided arterials) before starting the next batch.

---

## Appended Session — FareCraft Pure-Move Splits (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** Pure-move refactor (zero behaviour changes, zero circular imports, zero external caller signature changes). Every modified/new file is `<= 800` lines (`450–799`).
- **Splits (4):**
  - `src/components/governance/fares/FareCityPage.tsx` (`684`) + `FareCitySubPages.tsx` *(NEW, `654`)* — moved `FareCityConcessionsPage`, `FareCityOverviewPage`, `FareLuxembourgSubsidyPage`, `FareLondonZonePage`, and `FareZurichZonePage`. Kept `renderRectangularStampImprint` exported from `FareCityPage.tsx`.
  - `src/components/governance/fares/FareNotebook.tsx` (`799`) + `FareNotebookPages.tsx` *(NEW, `521`)* — moved `FareStampApprovalBox`, `FareNotebookPageContent`, `FareRightEdgeTabs`, `FareUnsavedDraftModal`, `FareCancelDropStrip`, and `FareNotebookCoilSpine`.
  - `src/engine/fareModels.ts` (`450`) + `src/engine/fares/fareSnapshot.ts` *(NEW, `640`)* — moved `resolveModelPricing`, `snapshotFromGameState`, `cloneSnapshot`, `syncComparableFaresOnSave`, and `summarizeDraftChanges` (re-exported via `export * from './fares/fareSnapshot'` in `fareModels.ts`; zero caller changes).
  - `src/components/governance/fares/FareZurichMap.tsx` (`624`) + `FareZurichMapDraw.tsx` *(NEW, `454`)* — moved `GoldStarStickerSvg`, `GoldStarInkSvg`, `drawCanvasGoldStar`, and `drawZurichSketchMap`.
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors). Re-verified `src/` scan: **0 files `>= 1,250` lines**; **2 watch-tier files (`1,000–1,249`)** remain (`src/types/game.ts` `1,193` [exempted], `src/App.tsx` `1,152`).
- **Verification Gate:** Pure-move refactor must be visually/numerically verified in-game (FareCraft notebook pages, coil/pen/stamp/eraser drag, London & Zurich zone maps, gold star stickers, and draft diff/apply) before starting `src/App.tsx`.

---

## Appended Session — FareCraft PC UX & Layout Polish (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** UI/UX polish & bug fixes from 4 PC preview screenshots (no splits, zero new dependencies, Canadian English).
- **Modified Files & Resulting Line Counts:**
  - `src/engine/fares/zurichZones.ts` (`538`) — Raised `ZURICH_SHORT_HOP_MAX_MINUTES` `60 → 90`; exported `minutesToDecimalHours`, `decimalHoursToShortHopMinutes`, `formatShortHopHours` (re-exported via `src/engine/fareModels.ts`).
  - `src/engine/fares/customFare.ts` (`602`) — Updated Short-Hop receipt labels to decimal hours; unified `'Grid'` → `'Neighbourhoods'` / `'Neighbourhood'` in `summarizeCustomRecipeLine` and cross-zone receipt title.
  - `src/components/governance/fares/FareInkFields.tsx` (`687`) — Added spacing for alphabetic suffixes (`hr`, `rides`) while keeping `%`/`×` tight; added input `pr-[2px]`.
  - `src/components/governance/fares/FareSampleReceipt.tsx` (`641`) — Synced Zurich Short-Hop receipt validity text to `formatShortHopHours`.
  - `src/components/governance/fares/FareCityPage.tsx` (`688`) — Switched Zurich Short-Hop `Window` input to decimal hours (`0.25–1.50 hr`, `step={0.05}`, `decimals={2}`).
  - `src/components/governance/fares/FareNotebook.tsx` (`799`) — Capped desktop outer width (`max-w-[440px]`) and closed cover wrapper (`max-w-[356px]`, `pt-2.5`).
  - `src/components/governance/fares/FareNotebookChrome.tsx` (`601`) — Lowered closed blue pen cap below bezel (`-top-[14px] h-[16px]`); framed cover button at `aspect-[2/3] max-h-[456px]` with `#090d16` backing matching `831×1248` cover art.
  - `src/components/governance/fares/FareNotebookPages.tsx` (`521`) — Lowered open-state protruding blue pen (`-top-[15px]`).
  - `src/components/governance/fares/FareCustomBooklet.tsx` (`255`) — Removed `"Staff Packet · Stapled Draft"` header; expanded booklet (`max-w-[356px] h-[98%] max-h-[446px]`); added natural folded-back top-left corner SVG triangle & crease shadow pinned under the diagonal wire staple.
  - `src/index.css` (`271`) — Updated `.animate-booklet-next`/`prev` pivot to top-left staple; added `booklet-fold-next`/`prev` animations with reduced-motion support.
  - `src/components/governance/fares/fareNotebookHelpers.ts` (`403`) — Replaced `CustomPageSection` union with `'checklist' | 'pricing' | 'concessions' | 'zones_map' | 'zones_rules' | 'receipts'`.
  - `src/components/governance/fares/FareIdealClipReceipts.tsx` (`381`) — Renamed `"Roll"` button to `"Random"` and updated placeholder.
  - `src/components/governance/fares/FareLondonMap.tsx` (`535`) — Added optional `hideHeader?: boolean` with adjusted `max-h`.
  - `src/components/governance/fares/FareZurichMapDraw.tsx` (`454`) — Increased landmark label font/clearance and widened `Z1` centroid dodge around `DT`.
  - `src/components/governance/fares/FareZurichMap.tsx` (`691`) — Added `title`, `hideHeader`, `hideAutoSeeds`, `compact`, `premiumToggle`; gated gold star drag on `premiumToggle.checked`; tightened compact heights (`144px` edit / `188px` view) to prevent clipping; boosted `Tap blank · 2× tap Z# to clear` hint contrast.
  - `src/components/governance/fares/FareCustomPage.tsx` (`973`) — Removed `zoneMapModeOpen`; aligned checklist sheet-count sublabel (`incl. sign-off`); merged Short-Hop/Passes/Modifiers into conditional `'pricing'` sheet (decimal hours `0.25–1.50 hr`); split zones into always-visible `'zones_map'` (`Rings | Neighbourhoods`, `title="Zone Map"`, `hideHeader`, `hideAutoSeeds`, `compact`, `Premium Zones ★` checkbox) and fresh `'zones_rules'` sheet (Zone Connection Fee, mode chips/Flat Bus Fare, premium surcharge).
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors). All modified files `< 1,000` lines (`FareCustomPage.tsx` `973`, `FareNotebook.tsx` `799`).
- **Verification Gate:** User to visually check PC cover framing, folded-back staple corner fold, `0.25–1.50 hr` Short-Hop in Zurich & Custom, condensed pricing sheet, always-visible zone map & fresh fees sheet, `"Neighbourhoods"` naming, and `"Random"` button.

---

## Appended Session — PC Rendering & Ergonomics Batches A–C (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** PC UX, rendering, and input bug fixes (zero new dependencies, zero splits, Canadian English; FareCraft kept as a large centred notebook per user preference).
- **Modified Files & Resulting Line Counts:**
  - `src/engine/renderer.ts` (`69`) — Reads `canvas.dataset.dpr` (capped at `2×`), applies `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, and computes logical viewport width/height.
  - `src/hooks/useCanvasInteraction.ts` (`924`) — Scales main map canvas backing store by `devicePixelRatio` (capped at `2×`) and stores `dataset.dpr`; switches `screenToWorld`/`worldToScreen`/pinch math to CSS rect dimensions; adds zoom-toward-cursor wheel behaviour; exposes dynamic `canvasCursor` (`default`/`pointer`/`crosshair`/`grabbing`); guards `WASD`/Arrow pan loop when `document.body.dataset.cutawayEditorOpen === '1'`.
  - `src/hooks/useDraggableWindow.ts` (`157`) — Clamps dragged windows into new viewport bounds on resize instead of snapping back to `(0,0)`.
  - `src/hooks/useKeyboardShortcuts.ts` (`659`) — Stands down completely while `cutawayEditorOpen === '1'`; routes `Escape` on `GovernanceModal` through cancelable `'mc:governance-escape'` event so dirty checks run.
  - `src/App.tsx` (`1,154`) — Applies dynamic `canvasCursor` to the main map `<canvas>`.
  - `src/components/station/cutaway/CutawayStationEditor.tsx` (`769`) — Sets `cutawayEditorOpen` dataset flag while mounted; adds mouse hover hit-testing + dynamic cursors (`pointer`/`crosshair`/`grabbing`); adds right-drag / middle-drag camera orbit (`onContextMenu` prevented) and `Shift+Scroll` explode adjustment; binds PC shortcuts (layered `Esc`, `WASD`/Arrows nudge, `R` rotate, `Q`/`E` orbit, `Del`/`Backspace` delete, `Enter` place, `0` / `1–5` layer focus).
  - `src/components/station/cutaway/cutawayEditorHeader.tsx` (`269`) — Slightly larger desktop button padding/text (`md:`) and hotkey tooltips (`(0)`, `(Q / E or right-drag)`, `(Esc)`).
  - `src/components/station/cutaway/cutawayEditorControls.tsx` (`335`) — Adds clickable `explode.toFixed(2)×` reset readout (`1.0×`, `Shift+Scroll` hint) and `(R)` tooltip on rotate button.
  - `src/components/station/cutaway/cutawayEditorPopovers.tsx` (`201`) — Documents PC mouse/keyboard controls in the Controls help popover.
  - `src/components/GovernanceModal.tsx` (`392`) — Listens to `'mc:governance-escape'` and runs `requestClose()` (preserving `fareDraftDirty` warning); hugs the centred collapsed FareCraft notebook (`max-w-[496px]`).
  - `src/components/governance/fares/FareNotebook.tsx` (`836`) — Capture-phase layered `Escape` (`showReceipt` → `showCancelConfirm` → `editMode` dirty check, stopping propagation); `ArrowLeft`/`ArrowRight` page flipping; slightly roomier centred desktop sizing (`md:max-w-[468px]`, closed `md:max-w-[372px]`); renames top-right paper link `"Close"` → `"Cover"` (`title="Close to notebook cover"`).
  - `src/components/governance/fares/FareNotebookChrome.tsx` (`601`) — Larger desktop bezel close hit target (`sm:w-[22px] sm:h-[20px]`) and `(Esc)` tooltip.
  - `src/components/governance/fares/FareCustomBooklet.tsx` (`287`) — Adds capture-phase `Escape` close + `ArrowLeft`/`ArrowRight` sheet flipping and guards backdrop click so drags released outside never accidentally dismiss the booklet.
- **Verification:** `compile_applet` PASS; `lint_applet` (`tsc --noEmit`) PASS (0 errors). Note: `FareNotebook.tsx` is `836` lines (mildly above `800` target, under `1,000` watch tier).
- **Immediate Next Step:** Verify Batches A–C on PC, then confirm whether to proceed with Batch D (HUD hotkey hints & slightly wider desktop `SideDrawer`).

---

## Appended Session — Cutaway Support Piers & Main-Map Block/Waterfront Depth (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Disposition:** Pure visual upgrades only (zero gameplay, cost, or rule changes; zero new dependencies; Canadian English).
- **Modified Files & Resulting Line Counts:**
  - `src/components/station/cutaway/cutawayRenderer.ts` (`875`) — Imported `getRoadAt` & `getWaterInfo`; added `ElevatedSupportPier`, `isSurfaceTileBlockedForPier`, `computeElevatedSupportPiers`, and `drawElevatedSupportPier`; depth-sorted piers into `tier === 0` `drawTierObjects` so they rise from `tierZ(0, m)` cleanly beneath `+1` decks (and dim naturally to `0.24` alpha when `focusTier === 1`). Non-road tiles get centred concrete piers with footings/cap collars; straight `EW`/`NS` road tiles get twin-column curb straddle bents at `0.07`/`0.93` with overhead crosshead cap beams clear of traffic lanes; intersections, water, headhouse `(3,3)`, `-1 → 0` shaft landings, tier-`0` washroom/retail pods, tier-`0` platforms, and adjoining terminals are skipped. Styled solid concrete for built platforms, translucent orange-edged drafts for unbuilt platforms, red for invalid, and cyan for selected.
  - `src/engine/render/renderWorldBase.ts` (`423`) — Added deterministic zero-allocation `tileHash`, `isLandTile`, `drawRoofFootprint`, `drawParkCanopies`, and `drawZoneBlockDetail`. Added shallow-to-deep coastal water tinting (`near1` / `near2` / offshore) + subtle shoreline ripple/foam modulated by `gameState.hour` (pauses with sim), dappled park canopy clusters (`cam.zoom >= 0.52`), civic inner plaza trim, and density-scaled roof footprints with NW→SE cast shadows for residential, commercial, and industrial tiles (`cam.zoom >= 0.72`). All detail passes skip underground, elevated, and overlay views so heatmaps and routes remain dominant.
  - `PROJECT_STATE.md` — Saved remaining main-map overhaul ideas (**Stacked Elevation Depth Cues**, **Route Line Clarity / Hover Inspection / Smooth `flyTo`**, **Day/Dusk/Night Atmosphere**) and **PC Batch D** under **Future Plans**.
- **Observations:**
  - `scRowSet` in `renderWorldBase.ts` was left as `Set<string>` to avoid modifying `renderSurfaceRoads.ts` outside the approved file list.
  - `cutawayRenderer.ts` rose to `875` lines (above `800` soft target, well under `1,000` watch / `1,250` trigger).
- **Verification Gate:** User to visually check cutaway elevated piers (open ground, straight roads, intersections, built vs. unbuilt, focused `+1` layer) and main-map roof footprints, park canopies, and coastal shoreline depth/foam.
