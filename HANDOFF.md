From: AISTUDIO_MOBILE

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.7` (`1.13.7`, single source in `src/version.ts`, synced across `metadata.json`, `index.html`, `AGENTS.md`, `PROJECT_STATE.md`)
- **Last Session Focus:** **2×2 Waterfront Ferry Docks + Harbour Islands, Purple/Blue Contiguous Regional Malls (`≤ 6×6`), and Streetcars + Crossing Speeds on Highway Overpasses** (`Beta 1.13.7`).
- **Current Build Status:** `Beta 1.13.7` verified cleanly (`compile_applet` / `vite build` & `lint_applet` / `tsc --noEmit` both passed with zero errors; multi-seed generator + streetcar overpass routing/speed `tsx` checks passed).
- **Immediate Next Step:** Visually inspect generated Harbour Islands, `2×2` Ferry Terminals, `≤ 6×6` purple-and-blue Regional Malls, and mixed-streetcar highway overpass crossings (including continuous divided-arterial overpass deck paint), then say `"Go"` for the `regionalRailGen.ts` split (+ ballast/paint cleanups noted for it), Secondary Console PC desktop polish, or oversized-module refactor splits.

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
