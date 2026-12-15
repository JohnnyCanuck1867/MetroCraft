From: AISTUDIO_LAPTOP

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.7` (`1.13.7`, single source in `src/version.ts`, synced across `metadata.json`, `index.html`, `AGENTS.md`, `PROJECT_STATE.md`)
- **Last Session Focus:** **Plan B — County Road / County Highway 2-Tile Unification, 4-Lane Cap, Gravel Shoulders, Bus Lane Offsets & Left-Turn Stop Buffer** (plus GitHub import migration cleanup: removed `bun.lock`, added `.env.example`).
- **Current Build Status:** `Beta 1.13.7` verified cleanly (`compile_applet` & `lint_applet` both passed with zero errors).
- **Immediate Next Step:** Visually inspect newly generated cities for 2-tile `County Road` (`1+1`, `70 km/h`) & `County Highway` (`2+2`, `80 km/h`) gravel shoulders, bus centering in the right-hand asphalt lane, and full-tile left-turn stop buffers; then tackle the user's next requested items (or **`Brief #3 Batch 3`** / **`One-Way Streets`**).

---

## Plan B — County Roads & Highways (`Beta 1.13.7`)
- **Modified Files (`Keep`):**
  - `src/types/specs.ts` (`619`): Renamed `ROAD_TIERS[7]` → `'County Road (2-Tile)'` (`70 km/h`, `widthTiles: 2`) and `ROAD_TIERS[8]` → `'County Highway (2-Tile)'` (`80 km/h`, `widthTiles: 2`); added `7` to `isDividedTwoTileRoadTier(tier)`.
  - `src/engine/city/roadGridGen.ts` (`984`): Updated `applyConcessionHighwayConversionPass()` so Tier 7 stamps both carriageway tiles (`2` tiles wide) instead of clearing the sibling tile.
  - `src/engine/render/renderWorldBase.ts` (`672`) & `src/engine/render/renderRegionalRail.ts` (`406`): Fixed the 6-lane wide-divider bug (`isWideDiv` / `isWide` now `=== 4` only), rendered `0.25`-tile outer dirt/gravel shoulders (`#5c5346`) + fog edge line (`1.5`-tile inner asphalt) on Tiers 7 & 8, drew no inner dashed divider on Tier 7 (`1+1`) and one centered dashed divider (`0.625` / `0.375`) on Tier 8 (`2+2`), aligned median ROW width (`0.34 * TILE_SIZE`), and removed obsolete `1↔2`-tile taper wedges and Tier 7 1-tile branches.
  - `src/engine/render/routeRenderGeometry.ts` (`271`) & `src/engine/render/renderTrackLayer.ts` (`2,095` — flagged `>1,250`): Updated `getRhtVectorForStep` bus `laneShift` to center buses in the right-hand asphalt lane next to the shoulder (`-0.125 * TILE_SIZE` on Tier 7 `1+1`, `+0.0625 * TILE_SIZE` on Tier 8 `2+2`), and included Tier 7 in `0.34 * TILE_SIZE` median LRT/streetcar ROW offsets.
  - `src/engine/routing/roadLanesAndStreetcar.ts` (`500`) & `src/engine/routing/loopClosure.ts` (`1,016` — watch): Updated `getRoadDisplayName` to `County Rd` / `County Hwy`, removed obsolete Tier 7 `1↔2`-tile taper exceptions in `getArterialCarriagewayDirs`, and routed Tier 7 through the divided-road turnaround branch.
  - `src/engine/redevelopment.ts` (`1,111` — watch) & `src/hooks/tileActions/tileTrackAndStationActions.ts` (`1,546` — flagged `>1,250`): Updated player-facing `"Concession"` strings to `"County Road / Highway"` / `"Highways & County Roads"` (internal `urbanizedConcession` save field untouched).
  - `src/engine/stopPlacement.ts` (`1,111` — watch): Added `isImmediatelyAdjacentToLeftTurn` in `buildRouteStopsList` (`leftTurnAdjPenalty = 30`, skipping early overdue break on `adjInt1` at left turns) so bus auto-stop placement keeps at least 1 full `85 m` buffer tile before or after left-turn intersections whenever possible.
  - `PROJECT_STATE.md` (`131`): Marked Plan B complete and added **Resurrect One-Way Streets** to Future Plans.
- **Observations / Split Queue Note:** No backwards-compatibility migration added for old 1-tile Tier 7 saves per user request (start fresh cities). Touched existing watch/split-queue files (`renderTrackLayer.ts`, `tileTrackAndStationActions.ts`, `redevelopment.ts`, `stopPlacement.ts`, `loopClosure.ts`) surgically without auto-splitting.

---

## Batch 1 (`R4`) — `renderTrackLayer.ts` Pure-Move Split (`Beta 1.13.7`)
- **Split / Created Files (Zero Behavior Change):**
  - `src/engine/render/renderTrackLayer.ts` (`2,095` → `645` lines, `Split`): Retained `renderRailTrackAndLoopLayers` coordinator (`routeTurnQuadsByTile`, `getEffectiveTwin`, `getMedianTrackOffset`, per-tile `visibleTracks` stroke/crossover/tail loop) and `intersectRays` / `normDir` / `offsetPoint`; removed dead `loopByTileKey` map.
  - `src/engine/render/renderTrackCorridors.ts` (`379` lines, `New`): Extracted `renderCurvedTrackCorridors` and `renderPortalsAndRamps`.
  - `src/engine/render/renderTrackJunctions.ts` (`561` lines, `New`): Extracted `QuadKey`, `dirToQuad`, and `renderStreetcarArterialJunctions` (`2×2` arterial-meets-arterial boxes + divided-arterial junction pairs).
  - `src/engine/render/renderTrackLoops.ts` (`712` lines, `New`): Extracted `LoopTransitionInfo`, `collectLoopTransitions`, and `renderTurnaroundLoops` (loop transition detection, lead-in switch curves, and pad/ring rendering).
  - `PROJECT_STATE.md` (`134` lines, `Keep`): Updated Section 2 Canvas Render Layers map, Section 3 `Oversized Module Splits` (`R4`), and `In Progress / Waiting on "Go"` verification gate.
- **Current Build Status:** `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Immediate Next Step:** Visual verification gate for Batch 1 (`R4`) curved corridors, portals/ramps, divided-arterial streetcar junctions, and turnaround loops before proceeding to **Batch 2** (`simulation.ts` split) on `"Go"`.

---

## PC Keyboard & Mouse Controls + Settings Customizer (`Beta 1.13.7`)
- **Created / Modified Files (`Keep`):**
  - `src/utils/keybindings.ts` (`319` lines, `New`): Added `DEFAULT_KEYBINDINGS`, `KEYBINDING_META`, `useKeybindings` (`mc_keybindings_v1` `localStorage` persistence + conflict-swapping rebind + `resetAllBindings`), and `useHasDesktopOrKeyboardControls` (`(any-pointer: fine) and (any-hover: hover)` or real `keydown` detection via `mc_keyboard_detected_v1`); matches `Numpad9`/`Numpad3` + `e.key` `PageUp`/`PageDown` for elevation.
  - `src/hooks/useCanvasInteraction.ts` (`889` lines — watch): Added smooth `rAF` panning (`WASD` + `Arrows` + `Numpad 2/4/6/8` + `Shift` fast pan), keyboard zoom (`Q`/`+` in, `Z`/`-` out, `0` reset), `handleCanvasDoubleClick` (confirm), `handleCanvasContextMenu` (right-click rotate CW / `Shift+Right-click` CCW), and right-click guard in `handleCanvasPointerDown`.
  - `src/hooks/useKeyboardShortcuts.ts` (`658` lines, `New`): Added global shortcuts (`Space` Pause/Resume, `[`/`]` across `0.125×–6×`, `PageUp`/`PageDown`/`Num 9`/`Num 3`/`V` elevation with toast feedback, `Ctrl+S` quick save to `getDefaultSaveSlotKey`, `B`/`L`/`Y`/`M`/`G` drawers, `Esc` modal/popover/tool/drawer cancel, `Ctrl+Arrows/Numpad` nudge for active depot/portal/`edit_station_box`, `R`/`Shift+R` rotate, `Backspace`/`Ctrl+Z` undo, `Enter`/`NumpadEnter` confirm).
  - `src/components/governance/SettingsTab.tsx` (`353` lines): Added conditional **Keyboard & Mouse Controls** customization block (auto-hidden on touch-only devices) with click-to-rebind badges, `Reset Defaults`, and mouse reference note.
  - `src/App.tsx` (`1,060` lines — flagged `>1,000` watch): Wired `useKeyboardShortcuts`, `onDoubleClick`/`onContextMenu` canvas handlers, and modal-open blocking refs.
  - `PROJECT_STATE.md` (`137` lines, `Keep`): Updated `Hooks & Utils` and `Completed`.
- **Current Build Status:** `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Immediate Next Step:** Test PC keyboard navigation, shortcuts, and Settings key-rebinding (plus verify Batch 1 `R4` tracks before **Batch 2** `simulation.ts` split on `"Go"`).

---

## Speed Menu Horizontal Drum & Transport Keys (`Beta 1.13.7`)
- **Created / Modified Files (`Keep`):**
  - `src/index.css` (`123` lines) & `src/components/console/consoleTokens.ts` (`97` lines): Added `--mc-emerald-*` dim/lit tokens and `EMERALD_LIT_BG` / `EMERALD_DIM_BG` constants matching the `cherry` and `frost` plastic switch finishes.
  - `src/components/console/ConsolePrimitives.tsx` (`748` lines): Added `'emerald'` plastic switch styling (`HardSwitchKeyProps['tone']`) with recessed dim bezel and illuminated pressed glow.
  - `src/components/console/SpeedDrum.tsx` (`348` lines, `New`): Added horizontal `32px` 3D ivory cylindrical `SpeedDrum` (`SPEED_WHEEL_OPTIONS`: `Pause` `0`, `.125×`, `.25×`, `.5×`, `1×`, `2×`, `4×`, `6×`) with drag/wheel/keyboard input (bare drum taps disabled so increment buttons never conflict), flanking `−` / `+` step buttons with `180ms` amber tap glow around the top amber indicator triangle, and haptic detents.
  - `src/components/UtilityDrawer.tsx` (`732` lines): Replaced the `openSection === 'speed'` 4×2 button grid with a compact `166px` left-aligned (`self-start`) plate matching the left edge of the 5-button tray, housing full-width `SpeedDrum`, a thin engraved horizontal divider, and a 3-column `32px`-tall rounded-rectangle `HardSwitchKey` row (`cherry` Pause, `frost` `1×`, `emerald` Resume Play); Pause preserves `dialSpeed`, dialing to `❚❚` pauses + activates cherry Pause, and Resume restores `dialSpeed` (or spins `❚❚` → `1×`).
  - `PROJECT_STATE.md` (`137` lines, `Keep`): Listed `console/SpeedDrum.tsx` and `'emerald'` switch tone in Section 2.
- **Current Build Status:** `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Immediate Next Step:** Visually verify the slim `32px` Speed Menu popover (left-edge alignment with the 5-button tray, `−`/`+` amber tap steppers, drag-only dial, Pause/Resume dial retention vs `❚❚` → `1×` spin-back, and rectangular plastic keys); then resume **Batch 2** (`simulation.ts` split) or next requested UI work on `"Go"`.

---

## Batch 2 — `simulation.ts` Pure-Move Split (`Beta 1.13.7`)
- **Split / Created Files (Zero Behavior Change):**
  - `src/engine/simulation.ts` (`1,556` → `560` lines, `Split`): Retained `getTimePeriodInfo`, `getDivisionStats`, `getActiveRouteSignature`, `rebuildLiveVehicles`, `stepSimulationTick`, and `canPlaceDepotAt`, and re-exported all moved public symbols (`getStationWalkCatchmentTiles`, `getRouteStopWalkCatchmentTiles`, `recomputeAccessibilityAndDemand`, `recordLedgerEntry`, `processDailyAmenitiesAndTenancy`, `computeWeightedSystemCrowdingIndex`) so zero external callers required changes.
  - `src/engine/sim/simDemandAndTod.ts` (`377` lines, `New`): Extracted `addRadialAccessibility`, `getStationWalkCatchmentTiles`, `getRouteStopWalkCatchmentTiles`, `recomputeAccessibilityAndDemand`, and `processDailyTODGrowth`.
  - `src/engine/sim/simEconomyAndReputation.ts` (`658` lines, `New`): Extracted `recordLedgerEntry`, `processDailyAmenitiesAndTenancy`, `recordDistanceOpCost` (encapsulating `pendingDistanceOpCostDollars` & `routeOpCostAccumulator`), `computeWeightedSystemCrowdingIndex`, `updateDailyReputation`, and `settleHourlyOperations`.
  - `PROJECT_STATE.md` (`139` lines, `Keep`): Updated Section 2 Engine map, Section 3 `Oversized Module Splits`, and `Pure-Move Verification Gate (Batch 2)`.
- **Current Build Status:** `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Immediate Next Step:** Visually/numerically verify Batch 2 simulation ticks, hourly ridership/revenue settlement, daily rollover, and TOD growth before proceeding to **Batch 3** on `"Go"`.

---

## Batch 3 — `campusAndPoiGen.ts` Pure-Move Split (`Beta 1.13.7`)
- **Split / Created Files (Zero Behavior Change):**
  - `src/engine/city/campusAndPoiGen.ts` (`1,549` → `357` lines, `Split`): Retained `AnchorPark`, `countUniversityRoadContact`, `placeUniversityComplex`, and `ensureUniversityRoadAccess`, and re-exported `placeAirportComplex`, `placeUnionHub`, `placePortComplex`, and `placeCivicPoisAndSchools` so `cityGenerator.ts` and `roadGridGen.ts` required zero import changes.
  - `src/engine/city/airportAndHubGen.ts` (`387` lines, `New`): Extracted `placeAirportComplex` and `placeUnionHub`.
  - `src/engine/city/portGen.ts` (`407` lines, `New`): Extracted `placePortComplex`.
  - `src/engine/city/civicAndSchoolGen.ts` (`440` lines, `New`): Extracted `placeCivicPoisAndSchools` (importing `type AnchorPark` from `./campusAndPoiGen`).
  - `PROJECT_STATE.md` (`142` lines, `Keep`): Updated Section 2 city-gen file map, Section 3 `Oversized Module Splits`, and `Pure-Move Verification Gate (Batch 3)`.
- **Current Build Status:** `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Immediate Next Step:** Visually verify newly generated cities (Airport, University Campus, Lakefront/River Port, Union Hub, civic POIs, and schools) before proceeding to **Batch 4** (`tileTrackAndStationActions.ts`, `1,546` lines) on `"Go"`.

---

## Major Highway Rename & 3+3 / 4+4 Lanes (`Beta 1.13.7`)
- **Modified Files (`Keep`):**
  - `src/types/specs.ts` (`619` lines), `src/components/VisualGuideContent.tsx` (`351` lines), & `src/components/LegendBox.tsx` (`108` lines): Renamed Tier 5 (`ROAD_TIERS[5]`, Visual Guide headings/copy, and Map Key swatch) from `"Canadian Highway"` / `"Canadian Hwy"` to `"Major Highway (3-Tile)"` / `"Major Highway"`.
  - `src/engine/render/renderUtils.ts` (`412` lines): Added `MAJOR_HIGHWAY_FOUR_LANE_POP = 850_000` and `drawHighwayTileMarkings(ctx, gameState, x, y, px, py, axis, zoom, sameSideCheck?)` to render `3+3` lanes (`<= 850k` pop: outer tile center dash at `0.5 * TILE_SIZE` + center tile inset seam dashes at `[0.6, TILE_SIZE - 0.6]` around the `#f59e0b` median) and `4+4` lanes (`> 850k` pop: N/W `[0.375, 0.75]`, center `[0.125, 0.875]`, S/E `[0.25, 0.625]`).
  - `src/engine/render/renderWorldBase.ts` (`631` lines) & `src/engine/render/renderRegionalRail.ts` (`369` lines): Replaced single-line Tier 5 striping across ground highways, highway-over-highway bridges (`grade === 3`), and Regional Rail highway overpasses (`ro.rTier === 5`) with `drawHighwayTileMarkings`.
- **Current Build Status:** `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) passed with zero errors.
- **Immediate Next Step:** Visually inspect Major Highway `3+3` (`<= 850k` pop) vs `4+4` (`> 850k` pop) lane striping across straight runs, bridges, and Regional Rail overpasses; then proceed to **Batch 4** (`tileTrackAndStationActions.ts`, `1,546` lines) on `"Go"`.

