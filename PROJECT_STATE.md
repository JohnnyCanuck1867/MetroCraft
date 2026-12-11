# PROJECT_STATE.md — MetroCraft: Transit Authority

> Permanent editing rules and session handoff protocol live in `AGENTS.md`. Current session status lives in `HANDOFF.md`.

---

## 1. Locked App Version & Build Baseline

- **App Version:** **`Beta 1.13.6`** (`1.13.6`)
- **Build Baseline:** `Beta 1.13.6` through `#28` (System Map live Regional Rail colour wiring, numeric route auto-sorting, 2-decimal fare/pass formatting, `P3` helper/barrel consolidations, and modular splits of `types/specs.ts`, `GovernanceModal`, and `RoutesPanel`).

---

## 2. Project File Map

### Root & Config
- `AGENTS.md`, `PROJECT_STATE.md`, `HANDOFF.md`, `CHANGELOG.md` — Permanent editing/handoff rules, file map & active queue, session handoff log, and archived changelog.
- `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`, `metadata.json`, `.env.example` — App shell, Vite/TS build config, dependencies, and applet metadata (`Beta 1.13.6`).
- `src/main.tsx`, `src/index.css`, `src/App.tsx` — Entry point, Tailwind styles, and top-level game state/HUD orchestration (delegating map tile actions and facility/project handlers to dedicated hooks).
- `src/types/game.ts`, `src/types/specs.ts` — Core TypeScript interfaces and type barrel (`game.ts` re-exports `specs.ts`), grid constants (`256×192`), road/rail/zone enums, route/vehicle/depot/infra/station-tier specs, retail threshold helpers (`getRetailThreshold`), and rail curve turning-radius/door-side specs.

### Engine (`src/engine/`)
- `cityGenerator.ts` — Thin deterministic city generation orchestrator (`generateNewCity`) and core coordinate/PRNG/ferry re-exports.
- `city/genHelpers.ts` — Shared `CityGridBuffers`, deterministic PRNG, population calculation, ferry pathing, dead-end pruning, and surface axis helpers.
- `city/roadGridGen.ts` — Procedural terrain, water, initial street/arterial/highway grid, parks, and final road connectivity repair.
- `city/campusAndPoiGen.ts` — Airport, University campus, Lakefront/River Port/Harbour district, `3×2` Union Hub, civic POIs, and school placement.
- `city/regionalRailGen.ts` — `1–4` randomized regional rail corridors, `3×2` Union Hub short-edge throats, complex/runway avoidance, and spline ROW stamping.
- `routing/roadLanesAndStreetcar.ts` — Road/intersection naming, RHT arterial/highway lane rules, mixed streetcar placement guards, and streetcar waypoint stretch pathfinding.
- `routing/corridorAStar.ts` — Rail track tier graph indexing and bus/rail A* corridor solver (`findCorridorPath`).
- `routing/loopClosure.ts` — Loop closure verification, `autoCloseRouteLoop`, and `mirrorReturnRouteLoop` (with spur rollback & arterial/local loop search).
- `pathfinding.ts` — Thin barrel re-export for `routing/*`, `stopPlacement`, `routeMetrics`, and `railConnectivity` helpers.
- `projects.ts` — Transit infrastructure construction projects, phased build progress (re-exporting canonical `isInfraOperational` from `types/game.ts`), curved corridor/ROW demolition completion, and archived ledger snapshots.
- `railConnectivity.ts` — Rail mode/tier compatibility, mixed-traffic streetcar off-road adjacency guard (`canPlaceMixedStreetcarAt`), depot-to-route track reachability, and stop island door-side compatibility checks.
- `regionalCurve.ts` — Quadratic spline smoothing and sampling for regional rail corridors.
- `renderer.ts` — Main canvas render coordinator dispatching world, infra, and fleet layers.
- `routeMetrics.ts` — Route length, live/Weekday Peak/Off-Peak runtime (incorporating curve civil speed limits & terminal bay speeds), headway, commercial speed, and vehicle requirement calculations.
- `schedule.ts` — Weekday/weekend/night service periods and headway scheduling helpers.
- `simulation.ts` — Time-of-day clock, accessibility/demand computation, ridership, daily washroom turnstile/cleaning/reputation & 9-slot retail tenancy (`processDailyAmenitiesAndTenancy`), vehicle movement, crowding, and finances.
- `stations.ts` — Underground 3×1 station box validation, platform/shaft placement, max 9-slot retail & washroom rules (`computeStationRetailSlotSpecs`, `0:1 / -1:2 / -2:3 / -3:3`), same-level transfer corridors, and station tile coverage lookups.
- `stopPlacement.ts` — Auto-placement and spacing rules for bus curb stops, side-pill/centre-island safety islands, and rail stops.
- `terminals.ts` — Freeform surface Bus & Streetcar Terminal validation (`mode: 'bus' | 'streetcar'`), entrance/exit/bay rules, washroom/retail slots, speed limits, and station interchange anchoring.
- `trackCurves.ts` — Thin barrel re-exporting curve geometry, corridor planning, widening span, inspection, and project archiving helpers.
- `tracks/trackCurveGeometry.ts` — `G1` tangent/circular-arc Dubins solvers, civil curve speed/compatibility math, station/branch anchor tangents, and polyline sampling.
- `tracks/trackCorridorPlanning.ts` — Corridor alignment validation, 1-tile buffer & river ravine viaduct vs deep bore costing, rasterization, committing, Start->End 3/4-track widening BFS, and Tech Specs inspection.
- `tracks/projectArchiving.ts` — Completed corridor, capital project, terminal, and station ledger archiving (`archiveMajorCorridorProject`, `archiveMajorCapitalProject`, etc.).
- `traffic.ts` — 30-minute Toronto/Vancouver/Montreal-averaged traffic curve (`weekday`/`saturday`/`sunday`), transit mode-shift relief, tier 1 exemption, and at-grade cross-intersection speed multipliers.
- `tutorial.ts` — Guided tutorial objectives, step progression, and completion triggers.

### Canvas Render Layers (`src/engine/render/`)
- `renderWorldBase.ts` — Terrain, water, zones, navy-outlined Port/Harbour perimeter, buildings/POIs (plain `union_hub` roof, hospitals without helipads), surface roads, highways, zoom-tiered Google-Maps yellow-median street/highway labels, and regional ballast.
- `renderTransitInfra.ts` — Safety islands, ferry terminals, regional rail, P+R/K&R, bus/streetcar terminals, depots, stations (hiding `st_union` node dot while preserving click inspection), and vector `union_hub` locomotive+car roof emblem.
- `renderTrackLayer.ts` — Continuous curved track corridors (`2/3/4` parallel rails, bellmouths, viaducts), single-direction divided-arterial streetcar rails & intersection turnout curves, `±2.6px` bidirectional 2-lane streetcar tracks, portals, and smooth loop switch transitions.
- `renderRoutesAndFleet.ts` — Curve-projected route ribbons, live curved corridor & Start->End widening previews, draft/closing preview paths, curb stop clusters, buses, trains, and ferries.
- `constructionOverlay.ts` — Shared diagonal orange hatch pattern and item construction state helpers for infra & track rendering.
- `renderSystemMap.ts` — Schematic system map canvas rendering (reading agency default Regional Rail color).
- `renderUtils.ts` — Shared canvas drawing utilities, coordinate conversions, and re-exported `hexToRgba`.

### UI Components (`src/components/` & `src/components/panels/`)
- `TitleScreen.tsx`, `TopHeader.tsx`, `BottomNav.tsx`, `SideDrawer.tsx`, `UtilityDrawer.tsx`, `LegendBox.tsx` — Launch screen (with named slot badges), HUD bars, drawers, and map legend.
- `NumericInput.tsx`, `CompactStepper.tsx` — Reusable clearable numeric input (with optional `fixedDecimals` formatting) and compact `− / input / +` stepper controls across the route table and depot rosters.
- `RidershipChart.tsx` — Interactive 24-hour operational SVG ridership/revenue chart comparing Today's live curve against Yesterday's completed curve with pointer/tap scrubbing (`TopHeader.tsx`, `RoutesPanel.tsx`).
- `ProjectCornerHud.tsx`, `PlacementControls.tsx`, `StationBoxEditor.tsx`, `TerminalOverlays.tsx`, `CurbStopOverlays.tsx` — Contextual build/placement HUDs (including curved corridor & widening confirmations, bus terminal bay speed controls, and clickable Track Tech Specs popovers).
- `Modals.tsx`, `GovernanceModal.tsx`, `governance/*` (`governanceShared.tsx`, `OperationsTab.tsx`, `FaresTab.tsx`, `SettingsTab.tsx`, `SaveTab.tsx`), `ScheduleOverviewTab.tsx`, `TutorialTracker.tsx`, `VisualGuideContent.tsx`, `Icons.tsx` — Agency finances, modular governance policies (with 2-decimal fare/pass inputs), schedules, tutorial UI, and icons.
- `panels/BuildNetworkPanel.tsx` — Network construction tools (roads, rail, stations, Bus Project tools including Bus Turnaround Loop).
- `panels/RoutesPanel.tsx`, `panels/routes/*` (`routeDraft.ts`, `RouteListSection.tsx`, `RouteFleetTable.tsx`, `RouteInspector.tsx`) — Route creation, numerically auto-sorted corridor list, Mirror Return / Close Ring, staged editing, schedule controls, and multi-model Fleet Mix & Dispatch controls.
- `panels/DepotsPanel.tsx` — Garage/rail yard management, live per-model & per-depot route assignment badges, clearable Buy quantities + `Max` slot helper, and rail turning radius specs.
- `panels/SystemMapPanel.tsx` — Interactive schematic system map modal/panel (re-rendering live when agency default route colors change).

### Hooks & Utils (`src/hooks/`, `src/utils/`)
- `hooks/useCanvasInteraction.ts` — Pan/zoom, tile hover/click, drag painting, and map hit-testing.
- `hooks/useFacilityAndProjectHandlers.ts` — Depot ghost placement, bus terminal & station box editing, curved corridor & widening confirmation, fleet buying/selling, and capital project actions.
- `hooks/useMapTileActions.ts` — Compact hook dispatcher delegating tile clicks/drags to inspection, track/station, and facility/route handlers (`applyTileAction`).
- `hooks/tileActions/tileActionTypes.ts` — Shared hook dependency and per-tile action context interfaces.
- `hooks/tileActions/tileInspectAction.ts` — No-tool canvas inspection and stop/terminal/station/track Tech Specs popover triggers.
- `hooks/tileActions/tileTrackAndStationActions.ts` — Track/corridor placement, upgrades (crossover/tail/widening), portals, islands, loops, station/box editing, and demolition handlers.
- `hooks/tileActions/tileFacilityAndRouteActions.ts` — P&R, K&R, bus/streetcar terminal drawing, curb stop placement, route drawing, and branch picking handlers.
- `hooks/useRouteBuilder.ts` — Waypoint placement, live preview routing, Mirror Return, Close Ring, fleet curve compatibility check, and route saving.
- `hooks/useTutorialController.ts` — Tutorial step polling and UI bindings.
- `hooks/useDraggableWindow.ts` — Draggable floating window/HUD behavior.
- `utils/format.ts`, `utils/storage.ts` — Currency/time formatting, named browser save slots, compact save serialization (including `trackCorridors` & `archivedProjects`), and migration.

---

## 3. Current Active Tasks & Future Plans

### Active Queue (Fixes & Tweaks — No Cap)
- None currently queued.

### Up Next (Feature Modules / Next Batch)
- [ ] **[Stations / Geometry — ON HOLD]** **8-Point Diagonal Stations** — Extend orthogonal `3×1` / `1×1` station platform stamping and bellmouth tangent exits to support 45-degree diagonal alignments *(Target files: `src/engine/stations.ts`, `src/engine/trackCurves.ts`, `src/engine/render/renderTransitInfra.ts`)*

### Future Plans
- **[Economy / Pricing — ON HOLD]** **Realism Build Cost Rebalance & Pricing Sync** — Align division/yard, station/terminal/stop, and track build costs closer to real-world transit economics while resolving internal hardcoded fallbacks (`src/types/game.ts`, `src/engine/stations.ts`, `src/engine/projects.ts`, `src/engine/tracks/projectArchiving.ts`).
- **[Architecture / Refactor — PARTIAL]** **Oversized Module Splits** — Split `types/game.ts`, `GovernanceModal.tsx`, and `RoutesPanel.tsx` in `#28`; remaining `>1,250`-line candidates (`renderTrackLayer.ts`, `campusAndPoiGen.ts`, `renderTransitInfra.ts`, `simulation.ts`, `regionalRailGen.ts`, `tileTrackAndStationActions.ts`, `renderRoutesAndFleet.ts`, `renderWorldBase.ts`, `useFacilityAndProjectHandlers.ts`, `PlacementControls.tsx`) ready for multi-assistant splits.
- **[Map / Navigation]** **Searchable Map Locator & Custom Pins** — Jump-to gazetteer searching POIs, stations, terminals, depots, and street names/intersections with a camera target ping, plus toggleable user-defined planning pins wired to Customer Service complaint locations (`UtilityDrawer.tsx`, `renderWorldBase.ts`, `types/game.ts`).
- **[Stations / Sustainability]** **Eco-Roof** — Optional station roof greenery add-on acting as an agency/station reputation booster (`stations.ts`, `projects.ts`, `TerminalOverlays.tsx`).
- **[Tutorial / Onboarding]** **Update Guided Tutorials** — Update tutorial objectives and visual walkthrough steps to reflect mode-neutral Station Shells, ROW stop placement, carhouse interior track links, and LRT mechanics (`tutorial.ts`).
- **[Council / Traffic]** **Transit Signal Priority (TSP) Policy** — Council policy to offset at-grade cross-intersection congestion slowdowns (66–75% reduction for surface ROW & mixed buses/LRT/streetcars) (`traffic.ts`, `GovernanceModal.tsx`).
- **[Governance / Right-of-Way]** **Council Air Rights** — Municipal air-rights application/permitting workflow to cross above municipal infrastructure/POIs on elevated guideways.
- **[Scenarios / Progression]** **Historic Eras & Chronological Fleet Unlocks** — Time-period scenarios restricting fleet compatibility catalogs to rolling stock introduced up to the active era date.
- **[Feedback / Service]** **Customer Service Department** — Rider feedback feed reporting service frequency gaps, vehicle crowding, cleanliness, and wheel-squeal noise complaints on tight curves (plus Licensed Busking Zone permit quality/variety complaints).

### In Progress / Waiting on "Go"
- None currently editing.

### Completed (Recent — Top 5; older entries in `CHANGELOG.md`)
- [x] **#28 `[UI Fixes / P3 Consolidations / High-ROI Splits]`** Wired live `defaultRouteColors.regionalRail` stroke & reactive redraw into `renderSystemMap.ts` and `SystemMapPanel.tsx`; added numeric + suffix route comparator (`compareRouteNumbers`, `compareRoutesByNumber` in `format.ts`) auto-sorting trunks and branches in `RouteListSection.tsx`; enforced `fixedDecimals` two-decimal formatting (`NumericInput.tsx`) and enabled decimal pass pricing (`Weekly`, `Monthly`, `$ Cap`, `Base Fare`, `Washroom Fee`) in `FaresTab.tsx` / `OperationsTab.tsx`; synced `metadata.json` to `Beta 1.13.6`; cleared obsolete screenshots from `public/assets/aistudio/`; completed P3 consolidations (`hexToRgba` re-export, canonical `isInfraOperational`, `getRetailThreshold`, `WEEKEND_HEADWAY_MULTIPLIERS`, extracted `constructionOverlay.ts`, updated `pathfinding.ts` & deleted redundant `corridorRouting.ts` barrel); and split `types/game.ts` → `types/specs.ts`, `GovernanceModal.tsx` → `components/governance/*`, and `RoutesPanel.tsx` → `components/panels/routes/*` (`Beta 1.13.6`)
- [x] **#27 `[Tracks / Intersections / Pricing]`** Fixed Point-to-Point and twin track placement across `2×2` divided-arterial intersections (`tileTrackAndStationActions.ts`) by forwarding incoming/outgoing travel hints to `getArterialTwinTile` and completing all 4 tiles of any `2×2` arterial junction box when perpendicular tracks meet/turn; added unified `2×2` arterial-meets-arterial junction rail rendering with edge-aligned inner/outer curves (`renderTrackLayer.ts`); fixed mobile right-edge clipping of `PlacementControls.tsx` track action buttons (`max-w-full`); and rebalanced per-tile track costs (`INFRA_SPECS.track_sc_mixed = $0.15M` per `85m` tile instead of `$0.45M`, scaling ROW/LRT/Subway tiers cleanly in `types/game.ts`) (`Beta 1.13.6`)
- [x] **#26 `[Streetcar / Terminals / Routing / Build HUD]`** Fixed jagged `arcTo` overshoot horns via segment-angle radius clamping (`renderUtils.ts`); aligned Streetcar `SB` / `2×2` arterial and `±2.6px` steel-rail route ribbons (`renderRoutesAndFleet.ts`); preserved orthogonal track/street corners while smoothing consecutive curved-corridor segments (`renderRoutesAndFleet.ts`); moved `ProjectCornerHud` to a collapsible top-left compact pill bar (`left-2.5 sm:left-4`) and tightened `PlacementControls.tsx` to eliminate mobile build crowding (`App.tsx`, `ProjectCornerHud.tsx`); defaulted Point-to-Point stretch mode with automatic corner-to-corner chaining and `Detach Anchor` for grid tracks (`BuildNetworkPanel.tsx`, `tileTrackAndStationActions.ts`); kept `Mirror Return` and `Close Ring` visible when ending at a second terminal/loop and fixed `streetcar` `mirrorReturnRouteLoop` return projection into `startTerm.entrance` (`PlacementControls.tsx`, `loopClosure.ts`); reduced Streetcar Terminal capacity to **`2 slots/tile`** (`STREETCAR_SLOTS_PER_BAY_TILE`) and added cross-mode abutting Bus + Streetcar Terminal intermodal complex linking (shared station transfers, `+15%` interchange foot traffic, `+650` concourse bonus, canopy bridge seam, and inspector/hover badges in `terminals.ts`, `simulation.ts`, `renderTransitInfra.ts`, `TerminalOverlays.tsx`, `tileInspectAction.ts`, `useCanvasInteraction.ts`) (`Beta 1.13.6`)
- [x] **#25 `[HUD / Routes / Settings / Terminals]`** Replaced vertical side rail with a compact 5-button horizontal top-right pill bar tucked dynamically beneath `TopHeader` (`ResizeObserver` + `ProjectCornerHud` offset) with an integrated boxed-key **Map Key** popover removing the standalone legend box (`TopHeader.tsx`, `UtilityDrawer.tsx`, `LegendBox.tsx`, `ProjectCornerHud.tsx`, `App.tsx`); restructured `GovernanceModal.tsx` route colour settings into a `2×4` left-swatch grid (without hex codes, using `Bus/Subway - Local/Express/Overnight` and `Light Rail`) plus a full-width `Regional Rail` row wired live (`types/game.ts`, `format.ts`, `renderTransitInfra.ts`); updated `RoutesPanel.tsx` to use `|` fleet counts, live-updating Service Headway metrics, staged `Save Changes` / `Revert` / `Exit` edits with unsaved close/switch prompts, and whole-day initial assignment linking `(0|0)` with automatic opposite-period unlinking across all daytime modes/vehicles; treated terminal driveway road tiles (and divided arterial median twins) as surface intersections (`roadLanesAndStreetcar.ts`, `renderUtils.ts`); eliminated mid-street U-turns near terminals by routing `Mirror Return` explicitly through `Entrance -> Bays -> Exit` (`loopClosure.ts`); removed interior 2×2 diagonal canopy X chords (`renderTransitInfra.ts`); and stacked `PlacementControls.tsx` route-drawing checkboxes cleanly above the action button row (`Beta 1.13.6`)
- [x] **#24 `[RR Crossings / Guideways / Stops / Demand]`** Classified regional rail road crossings into `'at_grade' | 'road_overpass' | 'rail_overpass'` (`genHelpers.ts`, `cityGenerator.ts`, `storage.ts`) forbidding level crossings in downtown, high-density zones, highways (`tier 5–6`), and `tier 4` arterials while permitting outer low/low-medium `tier 1–3` level crossings; blocked mixed streetcars and on-road ROW from crossing `'at_grade'` tracks (`roadLanesAndStreetcar.ts`, `tileTrackAndStationActions.ts`); added off-street curved guideway **Overpass ($5.2M/ea)** vs **Underpass ($9.6M/ea)** crossing mode selector (`trackCorridorPlanning.ts`, `PlacementControls.tsx`, `useFacilityAndProjectHandlers.ts`, `renderRoutesAndFleet.ts`); blocked RR crossings and 1-tile `at_grade` buffers from auto/manual stop placement & safety islands (`stopPlacement.ts`, `tileFacilityAndRouteActions.ts`, `tileTrackAndStationActions.ts`); painted RHT road stop bars, crossing beacons, road overpass decks/parapets, rail viaduct girders, and guideway underpass RR bridges (`renderWorldBase.ts`, `renderTrackLayer.ts`, `renderTransitInfra.ts`); and muted basemap zone fills + Port wash during overlays with a 5-stop thermal **Demand** heatmap (`renderWorldBase.ts`) (`Beta 1.13.6`)
