From: AISTUDIO_LAPTOP

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`)
- **Last Session Focus:** **3 Map Refinements Batch** on top of **Neighbourhood Map Overlay & Living Ward Boundaries — Phase 1** (`Beta 1.13.8`).
- **Current Build Status:** `compile_applet` (`npm run build`) and `lint_applet` (`tsc --noEmit`) both passed cleanly; 30-seed invariant suite green (`realMidWaterCross: 0`, `portOver4: 0`, `disconnectedMainlandSeeds: 0`, `unassigned: 0`, `adjConflicts: 0`, `emptyGeom: 0`, `divMedianMatch: 17,100/17,130` (`99.8%`), `halfTileSnappedSegs: 8,400`).
- **Immediate Next Step:** Awaiting `"Go"` to implement the Title Screen **horizontal 3-position `WARDS` (`LO · STD · HI`) Tilt Rocker** (Matte Charcoal / Graphite body with soft backlight behind the active `LO`/`STD`/`HI` facet, `48px` height flush with `Agency Name` LCD, narrow width balancing `Terrain Seed`, dark-locked when UEv = `Dormant`, plus updating the UEv `i` popover to explain the `WARDS` switch), followed by the logged **Neighbourhood Border Geometry Follow-ups** (spline-matched Regional Rail boundaries + zero mid-intersection border jogs).

---

## Session Summary — Neighbourhood Map Overlay & Living Ward Boundaries (Phase 1, `Beta 1.13.8`)

### 1. New & Modified Files
- `src/types/game.ts` (`897` lines): Added `NeighbourhoodColorMode`, `NeighbourhoodKind`, `NeighbourhoodBoundarySegment`, `Neighbourhood`, `AgencySettings` colour fields (`neighbourhoodColorMode`, `neighbourhoodSingleColor`, `neighbourhoodPalette`), and `GameState` fields (`neighbourhoods`, `neighbourhoodArr`, `lastWardRedrawYear`, `lastWardRedrawRedevCount`, `pendingWardRedraw`).
- `src/types/specs.ts` (`631` lines): Added `DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR` (`'#FEF08A'`), `DEFAULT_NEIGHBOURHOOD_PALETTE` (`['#FEF08A', '#6EE7B7', '#93C5FD', '#FDBA74']`), and updated `DEFAULT_AGENCY_SETTINGS`.
- `src/utils/format.ts` (`243` lines): Updated `mergeAgencySettings` to safely merge `neighbourhoodColorMode`, `neighbourhoodSingleColor`, and `neighbourhoodPalette`.
- `src/utils/storage.ts` (`666` lines): Preserved neighbourhood & Jan 1 census state in `normalizeLoadedState`, plus read-only backfill generating `neighbourhoods` / `neighbourhoodArr` when loading older saved cities without ward data.
- `src/engine/city/neighbourhoodGen.ts` (**New**, `458` lines): Neighbourhood generator (`generateCityNeighbourhoods`, targeting `Standard ~30k` urban pop/ward across 100% of land, with dedicated `port` & `island` wards and normal regional names on airport-containing districts), Jan 1 minimal-diff census rebalance (`rebalanceNeighbourhoodsJan1`), tile lookup (`getNeighbourhoodAtTile`), and re-exports (`DistrictScaleMode`, `tilePopulation`).
- `src/engine/city/neighbourhoodHelpers.ts` (**New**, `601` lines): Curated downtown/inner/outer/island Canadian neighbourhood name pools, `tilePopulation`, `getTargetPopulation`, DSATUR + `(c1, c2)` Kempe-chain + MRV backtracking `solveFourColorGraph`, `buildWardAdjacency`, pole-of-inaccessibility + boundary-segment builder `computePoleAndSegments`, `pickUniqueWardName`, and `isWardContiguous`.
- `src/engine/city/neighbourhoodPartition.ts` (**New**, `570` lines): Bridge-aware mainland/island splitter (`extractIslandComponents`), collector/local/bisection `splitLargeParcel`, `buildMainlandAtomicBlocks`, and population-fit + highway-averse `mergeBlocksIntoWards`.
- `src/engine/cityGenerator.ts` (`492` lines): Invokes `generateCityNeighbourhoods` post-apron zoning, updates secondary `separate_pair` airfield & POI names to match the enclosing ward name, and initializes Year 1 census counters.
- `src/engine/naming/facilityNaming.ts` (`357` lines): `resolveNeighbourhoodFallback` now reads enclosing/nearby real map `neighbourhoods` before falling back to `FACILITY_NEIGHBOURHOODS`.
- `src/engine/redev/redevZonePlanner.ts` (`720` lines): Standard redevelopment zones inherit the majority enclosing `Neighbourhood.name` across `chosenRect`.
- `src/engine/redev/redevTickAndRender.ts` (`361` lines): Flags `st.pendingWardRedraw = true` when completed redevelopments reach `>= 3` since `lastWardRedrawRedevCount` while Urban Evolution is active.
- `src/engine/simulation.ts` (`594` lines): Triggers `rebalanceNeighbourhoodsJan1` on Jan 1 (`currentYear > lastPopUpdateYear`) when `enableRedevelopments !== false` and `pendingWardRedraw || currentYear - lastWardRedrawYear >= 5`, posting a census dispatch notification on changes.
- `src/engine/render/renderUtils.ts` (`463` lines) & `src/engine/renderer.ts` (`61` lines): Added `showNeighbourhoods?: boolean` to `RenderOptions` and dispatched `renderNeighbourhoods` cleanly above `renderWorldBase` and beneath `renderTransitInfra`.
- `src/engine/render/renderNeighbourhoods.ts` (**New**, `220` lines): Viewport-culled 3-pass soft feathered perimeter glow (deduplicated seam edges in Single-Colour; dark seam hairline + inward-offset glow in 4-Colour), zoom-faded uppercase interior names with `#090D16` halo, and dimmed underground opacity (`0.55×`).
- `src/App.tsx` (`1,108` lines — **> 1,000 watch**), `src/components/UtilityDrawer.tsx` (`796` lines), & `src/components/governance/SettingsTab.tsx` (`532` lines): Added independent `showNeighbourhoods` Analytics toggle + **Neighbourhood Overlay Colours** settings panel (`4-Colour` / `Single-Colour`, swatch pickers, **Reset Defaults**).

### 2. Verification (`30` seeds, `1001 + i * 7919`)
- **`avgWards`:** `50.1`, **`avgUrbanPop`:** `33,440` (vs `30,000` Standard target).
- **Coverage & Colour Invariants:** `unassigned: 0`, `waterAssigned: 0`, `adjConflicts: 0`, `emptyGeom: 0`, `airportBadNames: 0`, `secAirfieldMatch: 2/2`.
- **Jan 1 Census & Legacy Backfill:** UEv ON triggers Year 6 redraw (`msgs: 1`), UEv OFF stays at Year 1 (`msgs: 0`), booming ward rebalance (`14` adjusted, `2` split) preserves `94.6%` of land assignments, and `normalizeLoadedState` cleanly backfills missing `neighbourhoods` on older saves.

### 3. Remaining `> 1,000`-Line Watchlist (All Under `1,250` Split Trigger)
- `src/App.tsx` (`1,108`), `src/components/panels/BuildNetworkPanel.tsx` (`1,093`), `src/engine/tracks/trackCurveGeometry.ts` (`1,092`), `src/engine/city/islandAndBeachGen.ts` (`1,076`), `src/engine/routing/loopClosure.ts` (`1,070`), `src/engine/tracks/trackCorridorPlanning.ts` (`1,047`), `src/engine/city/genHelpers.ts` (`1,004`).

---

## Appended Session Summary — 3 Map Refinements Batch (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **No Mid-Water Perpendicular Bridge Crossings (`src/engine/city/macroReservation.ts` `700` lines, `src/engine/city/corridorManifest.ts` `962` lines):** Updated `canBridgeWaterSpanForBuf(..., allowCrossingExisting = false)` to reject surface spans crossing or flanking perpendicular over-water bridges while passing `allowCrossingExisting = true` for `Tier 5` highways. Verified `realMidWaterCross: 0` across `30` seeds with `disconnectedMainlandSeeds: 0`.
- **Rebalanced Portlands Horizontal Rungs + Label Clearance (`src/engine/city/portGen.ts` `673` lines, `src/engine/city/portAccessAndAlign.ts` `741` lines, `src/engine/render/renderNeighbourhoods.ts` `238` lines):** Replaced the deep bottom-edge lakefront Portlands rung with a median horizontal `Tier 2` Collector rung tested against the 4-tile rule, falling back symmetrically to `1/3` and `2/3` horizontal rungs (keeping only L/R vertical arms) and updating `alignPortInternalSpurs` & `enforcePortRoadAccess` for multi-rung support (`portOver4: 0` across `30/30` seeds); nudged `PORTLANDS` ward labels clear of the `⚓ Port of ...` banner.
- **Road-Centerline & Divided-Median Neighbourhood Borders (`src/engine/city/neighbourhoodPartition.ts` `620` lines, `src/engine/city/neighbourhoodHelpers.ts` `750` lines, `src/engine/city/neighbourhoodGen.ts` `470` lines, `src/engine/cityGenerator.ts` `493` lines, `src/utils/storage.ts` `668` lines):** Added `alignDividedRoadBorders` splitting `Tier 3/4` 2-tile divided arterials along their median (`17,100 / 17,130` pairs = `99.8%`) and `±0.5`-tile yellow-centerline segment snapping with closed corner vertices in `computePoleAndSegments` (`8,400` snapped segments across 30 seeds, `emptyGeom: 0`, `unassigned: 0`, `adjConflicts: 0`).

### Appended Observations & Queued Polish (`Beta 1.13.8`, `AISTUDIO_LAPTOP`)

- **Title Screen `WARDS` (`LO · STD · HI`) Tilt Rocker Proposal (Unimplemented, Ready for `"Go"`):** Horizontal 3-position **Matte Charcoal / Graphite** tilt rocker (`WardRockerSwitch.tsx`) on Row 2 left (`48px` height matching `Agency Name` LCD pill, narrow horizontal width `~112px`/`126px` balancing `Terrain Seed`), with cream pad-printed `LO · STD · HI` legends, a **soft backlight glow behind whichever facet (`LO`, `STD`, or `HI`) is currently active**, and full dark unlit lockout when `Urban Evolution` is `Dormant`. Also update the **`Urban Evolution` `i` info button popover** (`UrbanEvolutionDial.tsx`) to explain the `WARDS` switch alongside Dormant/Active behavior.
- **Neighbourhood Border Follow-up #1 — Follow Rendered Regional Rail Curves:** Observed on curved Regional Rail corridors (e.g., east of `Commonwealth Hub`) that tile-edge ward boundaries stair-step awkwardly alongside the smooth curved spline tracks; future border extraction/rendering should sample and snap seams along the actual rendered RR spline centerline (`regionalPaths` / `regionalCurve.ts`) instead of pixelated `regionalRowArr` teeth.
- **Neighbourhood Border Follow-up #2 — Eliminate Mid-Intersection Jogs:** Observed `0.5`-tile / `1`-tile stepped kinks occurring mid-intersection where road-centerline-snapped ward boundaries cross 4-way intersections or transition between `±0.5` single-lane centerlines and `2`-tile divided-arterial medians; future pass in `computePoleAndSegments` / `neighbourhoodPartition.ts` should keep crossing seams straight through intersection boxes and align corner transitions cleanly.


