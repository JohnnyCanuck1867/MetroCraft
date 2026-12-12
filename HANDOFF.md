From: AI Studio

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.6` (`1.13.6`)
- **Last Session Focus:** Documentation refactor splitting rules, state, history, and handoff across `AGENTS.md`, `PROJECT_STATE.md`, `HANDOFF.md`, and `CHANGELOG.md`.
- **Modified / Split / Created Files (Docs Only — No App Code Touched):**
  - Created: `AGENTS.md`, `HANDOFF.md`, `CHANGELOG.md`
  - Updated: `PROJECT_STATE.md` (removed permanent rules; archived `#22` and earlier to `CHANGELOG.md`)
- **Changed Imports / Exports / Function Names:**
  - None (zero `src/` or config changes).
- **Current Build Status:**
  - Clean `Beta 1.13.6` baseline (`#27` verified previously via build/lint/dev server; no code changes since).
- **Immediate Next Step:**
  - Ready for next session (GitHub multi-assistant setup, future realism cost-rebalance pass, or Tier 1 module splits when explicitly approved per `AGENTS.md`).

---

## `#28` Session Update (`Beta 1.13.6`)
- **UI Fixes & Version Sync:**
  - `metadata.json`: Updated `"name"` from `Beta 1.13.5` → `Beta 1.13.6`.
  - `src/engine/render/renderSystemMap.ts`, `src/components/panels/SystemMapPanel.tsx`: Wired `settings.defaultRouteColors.regionalRail` into Regional Rail canvas strokes and reactive `useEffect` dependencies.
  - `src/utils/format.ts`, `src/components/panels/routes/RouteListSection.tsx`: Added `compareRouteNumbers` & `compareRoutesByNumber` and auto-sorted trunks and branches numerically.
  - `src/components/NumericInput.tsx`, `src/components/governance/FaresTab.tsx`, `src/components/governance/OperationsTab.tsx`: Added `fixedDecimals` prop; enabled 2-decimal display & entry on Adult Base Fare, Weekly/Monthly Passes, Public Washroom Fee, and dollar Fare Caps.
- **P3 Consolidations & High-ROI Splits:**
  - Consolidated `hexToRgba` (`renderUtils.ts` → `format.ts`), `isInfraOperational` (`projects.ts` → `types/game.ts`), `getRetailThreshold` (`types/specs.ts`, used in `simulation.ts`, `StationBoxEditor.tsx`, `TerminalOverlays.tsx`), `WEEKEND_HEADWAY_MULTIPLIERS` (`schedule.ts`), and `src/engine/render/constructionOverlay.ts` (simplifying `renderRailTrackAndLoopLayers` signature in `renderTrackLayer.ts` & `renderTransitInfra.ts`).
  - Repointed `pathfinding.ts`, `renderTransitInfra.ts`, `renderTrackLayer.ts`, `renderRoutesAndFleet.ts`, and `stopPlacement.ts` directly to `routing/*` and deleted `src/engine/corridorRouting.ts`.
  - Split `src/types/game.ts` → `src/types/specs.ts` (`export * from './specs'`), `src/components/GovernanceModal.tsx` → `src/components/governance/*`, and `src/components/panels/RoutesPanel.tsx` → `src/components/panels/routes/*`.
  - Cleared obsolete screenshot/archive files inside `public/assets/aistudio/` (105 files removed; folder kept).
- **Large File Candidates (>1,250 lines, untouched for future split):** `renderTrackLayer.ts`, `campusAndPoiGen.ts`, `renderTransitInfra.ts`, `simulation.ts`, `regionalRailGen.ts`, `tileTrackAndStationActions.ts`, `renderRoutesAndFleet.ts`, `renderWorldBase.ts`, `useFacilityAndProjectHandlers.ts`, `PlacementControls.tsx`.
- **Deleted Paths (remove from GitHub if syncing manually):** `src/engine/corridorRouting.ts`, plus the 105 deleted screenshot/HTML files in `public/assets/aistudio/`.
- **Next Step:** Ready for next feature pass or multi-assistant split wave (after syncing deleted files on GitHub).

---

## Render Split Wave — R1 (`Beta 1.13.6`)
- **Batch Summary:** Pure verbatim extraction from `src/engine/render/renderWorldBase.ts` (~1,386 → ~622 lines), preserving exact `(ctx, gameState, cam, opts, bounds)` signature and `roads → ramps → labels → complexes` draw order.
- **Created / Modified Files:**
  - Created `src/engine/render/renderRoadLabels.ts` (verbatim lines `618–881`; exports `renderRoadLabels`).
  - Created `src/engine/render/renderWorldComplexes.ts` (verbatim lines `883–1384`; exports `renderWorldComplexes`).
  - Modified `src/engine/render/renderWorldBase.ts` (imports & calls `renderRoadLabels` then `renderWorldComplexes`).
  - Updated `PROJECT_STATE.md` File Map and remaining oversized module candidates.
- **Build Status:** Verified cleanly via `compile_applet` (`npm run build`) and `lint_applet` (`tsc --noEmit`).
- **Next Batch:** **R2** (`renderRoutesAndFleet.ts` → `routeRenderGeometry.ts` + `renderBuildPreviews.ts`), awaiting screenshot check and `"Go"`.

---

## Render Split Wave — R2 (`Beta 1.13.6`)
- **Batch Summary:** Pure verbatim extraction from `src/engine/render/renderRoutesAndFleet.ts` (~1,393 → ~505 lines), preserving exact `(ctx, gameState, cam, opts, bounds)` signature and `routes → stops → draft route preview → vehicles → build previews` draw order.
- **Created / Modified Files:**
  - Created `src/engine/render/routeRenderGeometry.ts` (verbatim lines `31–290`; exports `projectTileToCorridorWorld`, `isTransitHubTile`, `getRhtVectorForStep`, `buildRailRenderPoints`, `applyRhtPolylineOffset`).
  - Created `src/engine/render/renderBuildPreviews.ts` (verbatim lines `782–1391`; exports `renderBuildPreviews`).
  - Modified `src/engine/render/renderRoutesAndFleet.ts` (pruned unused imports, imports & delegates to `routeRenderGeometry` and `renderBuildPreviews`).
  - Updated `PROJECT_STATE.md` File Map and remaining oversized module candidates.
- **Build Status:** Verified cleanly via `compile_applet` (`npm run build`) and `lint_applet` (`tsc --noEmit`).
- **Next Batch:** **R3** (Option A on `renderTransitInfra.ts` → `renderRegionalRail.ts` [lines `185–395` + fold in missing `road_overpass` dashed lane dividers / intersection crosswalk fix], `renderLotsAndTerminals.ts` [lines `29–53` + `397–817`], `renderStationsAndDepots.ts` [lines `879–1279`]), awaiting screenshot check and `"Go"`.

---

## Batches 1–3 Summary — `R3 Split`, `Concession Hwys + 4-Tile Rule`, `Neighbourhood Redevelopments` (`Beta 1.13.6`)
- **Created Files:**
  - `src/engine/render/renderRegionalRail.ts`, `src/engine/render/renderLotsAndTerminals.ts`, `src/engine/render/renderStationsAndDepots.ts` (from `renderTransitInfra.ts` `R3` split)
  - `src/engine/redevelopment.ts`
  - `src/components/RedevelopmentModal.tsx`
- **Modified Files:**
  - Core & Engine: `src/types/specs.ts`, `src/types/game.ts`, `src/engine/cityGenerator.ts`, `src/engine/city/genHelpers.ts`, `src/engine/city/campusAndPoiGen.ts`, `src/engine/city/roadGridGen.ts`, `src/engine/terminals.ts`, `src/engine/routing/roadLanesAndStreetcar.ts`, `src/engine/routing/corridorAStar.ts`, `src/engine/routing/loopClosure.ts`, `src/engine/traffic.ts`, `src/engine/stopPlacement.ts`, `src/engine/schedule.ts`, `src/engine/routeMetrics.ts`, `src/engine/simulation.ts`, `src/engine/renderer.ts`
  - Renderers: `src/engine/render/renderTransitInfra.ts`, `src/engine/render/renderUtils.ts`, `src/engine/render/renderWorldBase.ts`, `src/engine/render/renderRoadLabels.ts`, `src/engine/render/routeRenderGeometry.ts`, `src/engine/render/renderTrackLayer.ts`
  - Hooks, UI & Storage: `src/hooks/tileActions/tileTrackAndStationActions.ts`, `src/hooks/useFacilityAndProjectHandlers.ts`, `src/hooks/useRouteBuilder.ts`, `src/utils/format.ts`, `src/utils/storage.ts`, `src/components/TopHeader.tsx`, `src/components/SideDrawer.tsx`, `src/components/panels/RoutesPanel.tsx`, `src/components/panels/routes/RouteListSection.tsx`, `src/components/panels/routes/RouteInspector.tsx`, `src/components/governance/SettingsTab.tsx`, `src/App.tsx`
- **Next Batch:** **R4** (`renderTrackLayer.ts` split) held until user reviews Batches 1–3.

---

## `#30` Session Update — Urban Evolution Setup Knob (`Beta 1.13.7`)
- **Modified Files:**
  - `src/components/TitleScreen.tsx`: Refined as a brushed metallic medium-grey subway console with dark engraved lettering, `β 1.13.7` single-line header, 2-row selector tabs (`New City | Load City` above `Training Manuals` hosting interactive tutorials + guide), `Dormant` / `Active` Urban Evolution rotary dial, enlarged circular red `Go For / Launch` button, and A/B LCD inputs (dark backlit emerald glass vs. reflective olive-grey) with active-focus backlight glow.
  - `src/engine/redevelopment.ts`: Updated `isRedevelopmentFeatureEnabled` so `enableRedevelopments` governs both Budget and Sandbox modes.
  - `src/engine/cityGenerator.ts`, `src/App.tsx`: Wired `enableRedevelopments` option from Title Screen launch into `generateNewCity` (`settings.enableRedevelopments` & `nextRedevelopmentDay`).
  - `src/components/governance/SettingsTab.tsx`: Replaced editable Sandbox toggle with read-only `Urban Evolution (Set at Launch)` (`Active` / `Dormant`) indicator.
  - Version sync to **`Beta 1.13.7`** (`1.13.7`) across `metadata.json`, `index.html`, `src/utils/storage.ts`, `AGENTS.md`, `PROJECT_STATE.md`, and `HANDOFF.md`.
- **Next Step:** **R4** (`renderTrackLayer.ts` split) still on hold for user review.
