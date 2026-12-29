From: AISTUDIO_MOBILE

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.8` (`1.13.8`, single source in `src/version.ts`)
- **Last Session Focus:** **Batch 1 — Street Uniqueness, Station Naming, Expandable Phases & Cutaway Polish** (`AISTUDIO_MOBILE`).
- **Current Build Status:** `compile_applet` (`npm run build`), `lint_applet` (`tsc --noEmit`), and targeted `npx tsx -e` sanity checks (naming rules, 0 duplicate realized street base names across 3 seeds, short-end blocking, WC off-deck/off-track placement, missing support shaft detection) all passed cleanly.
- **Immediate Next Step:** Visual check of Batch 1 in preview, then await `"Go"` to inspect and plan **Batch 2 (loop track deletion + missing half-tile straight exit stub out of station)**.

---

## Current Session — Batch 1 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Modified Files & Line Counts
- `src/engine/cityGenerator.ts` (`600` lines): Deduplicated `CANADIAN_STREETS` prior to shuffle, offset V array by half length, and added realized-road city-wide unique base-name enforcement pass (shared `usedBases` across H & V roads excluding tiers `5`/`6`, directional qualifier fallback only if pool exhausted).
- `src/engine/naming/facilityNaming.ts` (`412` lines): Added exported `stripRoadSuffixForStation`, `formatStationListName`, `formatStationLcdName`; updated `formatWithSuffix` so `Station` / `Stn` suffixes strip road suffixes, expand directionals in full (`North`/`South`/`East`/`West`), and output `Stn`.
- `src/engine/projects.ts` (`1,218` lines — **> 1,000 watch**): Added `ProjectPhaseItemKind`, `ProjectPhaseItem`, `listProjectItems`, and `moveProjectItemToPhase` (using coordinate-tier composite keys for `portal`, `island`, `loop`, `park_ride`, and `kiss_ride` which have no `.id`).
- `src/hooks/facility/useProjectAndCorridorHandlers.ts` (`434` lines): Added and returned `handleMoveProjectItemToPhase`.
- `src/components/SideDrawer.tsx` (`255` lines): Plumbed `onMoveProjectItemToPhase` to `BuildNetworkPanel`.
- `src/App.tsx` (`842` lines): Destructured and passed `handleMoveProjectItemToPhase` into `SideDrawer`.
- `src/components/panels/BuildNetworkPanel.tsx` (`1,207` lines — **> 1,000 watch**): Added `expandedPhaseIdx` state, phase expand/collapse chevron toggle, and scrollable phase contents drawer with `◀ / ▶` bump arrows to move items between adjacent phases.
- `src/components/station/cutaway/cutawayAdapter.ts` (`535` lines): Used `Stn` for default `autoName` and `formatStationLcdName` for LCD-compact `payload.stationName`.
- `src/components/station/cutaway/cutawayRules.ts` (`1,129` lines — **> 1,000 watch**): Added `isShortEndAdjacentToPlatform` (blocks short-end corridors/facilities), `getMissingSupportShaftTiers`, removed `End Concourse` short-end retail bay, updated `computeWcSlots(state, payload?)` to place platform-tier WCs on long-side flanking bays (off both `Side` tracks and `Ctr` island decks), updated `syncBaysToPlatforms`.
- `src/components/station/cutaway/cutawayPrimitives.ts` (`1,029` lines — **> 1,000 watch**): Lowered ghost WC footprint on platform tiers to `gz + 0.02`.
- `src/components/station/cutaway/cutawayRenderer.ts` (`1,180` lines — **> 1,000 watch**): Passed `payload` to `computeWcSlots`; redesigned `drawHeadhouse` (removed `M`, added ground contact shadow, glazed lobby with mullions, cantilevered canopy, skylight lantern, slim cyan-topped pylon totem); upgraded `drawShaftBlock` to semi-transparent glass/steel shaft spanning continuously to `tier + 1` with translucent cab; lowered platform-tier `drawWashroomPod` to `gz`.
- `src/components/station/cutaway/CutawayStationEditor.tsx` (`1,643` lines — **> 1,250 split trigger flagged, pre-existing, not auto-split**): Passed `payload` to `computeWcSlots`, removed top-row tier tabs, renamed `All` → `View All Layers`, added `Est. {costLabel}` in Row 2, shortened `Save Build` → `Save` to widen LCD name input, added inline auto-place elevator action button on toast (`top-[108px]`), replaced rotated range input with custom vertical pointer-capture Explode rail, replaced tilted D-pad with upright world-aligned compass D-pad (cyan North arrow), preserved `Stn` on save via `formatStationListName`.

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS** (resolved initial `.id` / `.name` type errors in `projects.ts` using composite coordinate keys)
- Sanity checks (`npx tsx -e`):
  - Naming: `Warden St` → LCD `Warden` / List `Warden Stn`; `Dufferin St S` → `Dufferin South` / `Dufferin South Stn`; `Yonge Ave N` → `Yonge North` / `Yonge North Stn`; `St. Clair Ave` → `St. Clair` / `St. Clair Stn`.
  - Streets: `0` duplicate base names across realized H (`44`) & V (`64`) roads on `test-seed-1`, `dashwood-check`, and `toronto-99`.
  - Cutaway rules: short ends blocked (`true`), long side allowed (`false`), `Ctr` T-1 WC placed at flanking bay `(2,2)`, `getMissingSupportShaftTiers` returned `null` for `-2` and `[-2]` for `-3`.

### Deferred / Observations
- **Batch 2 (queued, not started):** Turnaround loop deletion (remove from map & list) and missing half-tile straight exit stub out of station.
- **File size watch (no auto-split):** `CutawayStationEditor.tsx` (`1,643` lines) exceeds `1,250`; `projects.ts` (`1,218`), `BuildNetworkPanel.tsx` (`1,207`), `cutawayRenderer.ts` (`1,180`), `cutawayRules.ts` (`1,129`), and `cutawayPrimitives.ts` (`1,029`) exceed `1,000`.

---

## Current Session — Batch 2 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Modified Files & Line Counts
- `src/components/ProjectCornerHud.tsx` (`421` lines): Redrew `BulldozerIcon` as a colourized construction-yellow bulldozer with treads/rollers, cab window, exhaust stack, push arm, and steel blade; moved demolish button to the **left** side of each station row with a vertical divider; added inline `Stations (N)` + `Hide` collapse bar inside the floating station list.
- `src/App.tsx` (`875` lines): Added `isMobileTyping` (`focusin`/`focusout` on editable fields when `< 768px`) to hide `BottomNav` while the on-screen keyboard is active.
- `src/engine/naming/facilityNaming.ts` (`414` lines): Extended `formatWithSuffix` to strip road suffixes (`Rd`, `St`, `Ave`, etc.) and expand directionals for `Yard`, `Carhouse`, `Garage`, `Division`, `Depot`, and `Terminal`.
- `src/components/DepotOverlay.tsx` (`419` lines): Switched outer `ConsolePlate` to `flex flex-col overflow-hidden` with inner scrollable body to eliminate the top-right corner sliver beside the yellow header; condensed `Buy / Sell Vehicles` cards.
- `src/components/placement/ActiveToolBannerCard.tsx` (`651` lines): Stacked portal/ramp banner text full-width above `Rotate Dir | Confirm | Done` (`flex-col items-stretch`).
- `src/hooks/facility/useDepotAndPortalHandlers.ts` (`305` lines): Cleared portal/ramp ghost coordinates after confirmation and added coordinate-stamped confirmation toast so players don't hit an immediate duplicate-placement warning.
- `src/components/station/cutaway/cutawayAdapter.ts` (`600` lines): Grouped `zone === 6` civic tiles by nearest POI type/name (`Airport`, `Zoo`, `School`, `University`, `Hospital`, `Harbour`, `Conv. Ctr`, `Market`, `Mall`, `Arena`, `Union Hub`, `Park`, etc.) instead of generic `CIVIC`.
- `src/components/station/cutaway/cutawayPrimitives.ts` (`1,096` lines — **> 1,000 watch**): Updated `drawSurfaceRoadTile` to join adjacent road tiles flush, draw curb edges only along non-road borders, render continuous yellow centrelines on arterials/collectors with thin white lane dashes, and show crosswalk ticks at intersections.
- `src/components/station/cutaway/CutawayStationEditor.tsx` (`1,673` lines — **> 1,250 split trigger flagged, pre-existing, not auto-split**): Preserved `focusTier` when stepping between proto stations; updated `handleAutoPlaceElevators` to also add the target platform on `targetTier` in the same tap; condensed the 2-row top header into a single compact row and moved the toast to `top-[58px]`.

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS**
- `resolveStreetTierFacilityName` check (`npx tsx -e`): `Ossington Yard`, `Ossington Carhouse`, `Ossington Garage`, `Ossington Stn`.

---

## Current Session — Batch 3 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Modified Files & Line Counts
- `src/engine/projects.ts` (`1,341` lines — **> 1,250 split trigger flagged, not auto-split**): Added `isUpgrade?` and `warning?` on `ProjectPhaseItem`, `formatEndpointNameForProject`, and `corridorEndpointHasTurnback`; added descriptive endpoint/tier corridor labels (`A → B`, track count, tier, tunnel/viaduct type), specific upgrade labels (`Crossover (✕)`, `Tail Track Stub`, `X-Track Widening`), and dead-end turnback warnings on open rail corridors lacking a crossover, tail track, or loop.
- `src/components/panels/BuildNetworkPanel.tsx` (`1,353` lines — **> 1,250 split trigger flagged, not auto-split**): Replaced single expanded phase drawer with side-by-side Phase Board (`phaseBoardOpen`, default `true`, equal-fraction columns `minmax(148px, 1fr)` up to 4 cols max with horizontal scroll), per-phase item count and cost headers (hidden in Sandbox), mini type icons (station/track + amber up-right arrow for upgrades), `MapPin` locator button calling `onLocateTile`, amber `No ✕/tail` warning badge, and `◀ / ▶` bump arrows.
- `src/components/SideDrawer.tsx` (`256` lines): Forwarded `onLocateTile` to `BuildNetworkPanel`.
- `src/hooks/tileActions/tileFacilityAndRouteActions.ts` (`654` lines): Imported `getStationsCoveringTile` and blocked placing `subway` stops outside a station platform at matching tier.
- `src/engine/tracks/trackCorridorPlanning.ts` (`1,069` lines — **> 1,000 watch**): Relaxed `directOverlap` hard block and parallel adjacent throat run (`3` → `5`) so crossing/branching off existing same-tier tracks is permitted.
- `src/hooks/tileActions/tileTrackBuildAction.ts` (`697` lines): Auto-advanced curved corridor anchor to the far platform short end facing the next waypoint when chaining past a 3×1 station.
- `src/hooks/facility/useProjectAndCorridorHandlers.ts` (`461` lines): Added build-time crossover/tail-track reminder in corridor creation toast when an open dead end lacks turnback infrastructure.
- `src/engine/render/renderTrackCorridors.ts` (`477` lines): Split `renderCurvedTrackCorridors` into Pass 1 (all outer outlines/casings) and Pass 2 (all inner beds, decks, bellmouths, rails) so overlapping junctions merge cleanly.
- `src/engine/render/routeRenderGeometry.ts` (`375` lines): Rewrote `buildRailRenderPoints` to sample exact smooth `corr.subLegs` polylines via `sampleSubLegPolyline` (forward or reversed) with steady small stagger offset, zero corner rounding on corridor spans, and per-point tier preservation on non-corridor spans (eliminates corkscrew loops over parallel tracks).
- `src/hooks/useRouteBuilder.ts` (`632` lines): Surfaced `loopStatus.reason` in open-ended route save toast.

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS** (resolved `corr.polyline` → `sampleSubLegPolyline(leg, 0.22)`, non-corridor `tier` typing, and missing `getStationsCoveringTile` import)
- Sanity check (`npx tsx -e`): `buildRailRenderPoints` returned exact `22` / `22` sampled points with `allZeroRadius: true` along a curved `TrackCorridor` leg.

### Deferred / Observations
- **File size watch (no auto-split):** `CutawayStationEditor.tsx` (`1,673` lines), `BuildNetworkPanel.tsx` (`1,353` lines), and `projects.ts` (`1,341` lines) exceed `1,250`; `cutawayRenderer.ts` (`1,180`), `cutawayRules.ts` (`1,129`), `cutawayPrimitives.ts` (`1,096`), and `trackCorridorPlanning.ts` (`1,069`) exceed `1,000`.
- **Immediate Next Step:** Visual check of Batch 2 and Batch 3 in preview (side-by-side Phase Board, overlapping trackbed junctions, smooth subway route curves, station auto-chaining, subway stop restriction, and build-time crossover reminders).

---

## Current Session — Batch 4 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Modified Files & Line Counts
- `PROJECT_STATE.md` (`182` lines): Added scribbled future notes under **Customer Service Department** covering real stop-by-stop vehicle loads/queues, crush load (`100–115%`) left-behinds, demand-driven boarding dwell (highlighting `LFS Artic` `1.4s` vs `LFS40` `3.6s`), `Demand vs. Cap` + missed-fare readouts, and plain-English crowding complaints.
- `src/components/ProjectCornerHud.tsx` (`451` lines): Renamed **`Manage`** → **`Add to Project`** (and updated tooltip); added `inline`, `expanded`, and `onExpandedChange` props for shared top-row layout alongside `UtilityDrawer`, plus compact `Stn (N)` label on `< 400px` screens.
- `src/components/UtilityDrawer.tsx` (`880` lines): Added `inline`, `collapsed`, and `onCollapsedChange` props plus a one-tap collapse/expand toggle (`ChevronRight` / `ChevronLeft + Layers`) on the 5-button map tool bar; closes any open popover on collapse.
- `src/App.tsx` (`913` lines): Placed `ProjectCornerHud` and `UtilityDrawer` inside a single shared fixed flex row directly beneath `TopHeader` with mutually coordinating expand/collapse state on `< 640px` screens (and auto-collapsing the 5-button bar when a build tool opens on mobile).
- `src/components/station/cutaway/CutawayStationEditor.tsx` (`1,678` lines — **> 1,250 split trigger flagged, pre-existing, not auto-split**): Added `modeOverride?: CutawayMode` to `handleAddPlatform`; made tapping **`+LRT`** / **`+SUB`** directly add a platform of that type when no unconfirmed draft is selected (flips mode without duplicating when an unconfirmed draft is selected); renamed all **`✓ Set`** labels/toasts/help copy to **`✓ Place`**; and vertically shrunk the bottom drawer (`p-1.5`, `min-h-[26px]` buttons, inline `(i)` rules button replacing the `Facilities` header row).

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS**

### Immediate Next Step
- Visual check of Batch 4 in preview (shared top row on mobile when expanding/collapsing the build HUD vs. 5-button tool bar, `Add to Project` button, compact cutaway bottom drawer, `+LRT` / `+SUB` direct add, and `✓ Place`).

---

## Current Session — Batch 5 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Modified Files & Line Counts
- `src/types/specs.ts` (`644` lines): Rebalanced `DEPOT_SPECS` capacities — Bus **`80 / 150 / 250`**, Streetcar **`30 / 65 / 100`**, LRT **`25 / 50 / 80`**, Subway **`20 / 45 / 60`**.
- `src/components/DepotOverlay.tsx` (`449` lines) & `src/components/panels/DepotsPanel.tsx` (`467` lines): Renamed `Slots` / `slot` / `s` → **`Spaces`** / **`sp.`**; added live pending space usage preview (`+X sp. → Y/Z`) with **amber** warning above `80%`, **red** at `<= 0.5 sp.` left, and red disabled `+ Buy` state when an order won't fit.
- `src/components/placement/TrackAndProjectPlacementCards.tsx` (`764` lines), `src/components/PlacementControls.tsx` (`248` lines), & `src/App.tsx` (`916` lines): Added minimal corner **`+XO`** and **`+TT`** SVG icon chips on subway/LRT curved corridor cards wired to `upgrade_crossover` / `upgrade_tail_track`, with a one-line legend tucked into existing help copy.
- `src/engine/render/renderBuildPreviews.ts` (`930` lines): Enhanced matching-tier station platform highlighting during curved track building with a soft translucent rectangle, glowing short ends, and a `T{tier}` pill badge on multi-tier stations.
- `src/components/station/cutaway/CutawayStationEditor.tsx` (`1,793` lines — **> 1,250 split trigger flagged, pre-existing, not auto-split**): Added compact blue **`!` count** checklist button in the header opening a live dynamic issues list (unconfirmed drafts, invalid platform/corridor placement, missing support shafts) that flips to a green **`✓`** when all checks are clear.
- `src/components/placement/ActiveToolBannerCard.tsx` (`711` lines): Added a live reachable **Depot Link** status chip while drawing `streetcar` / `lrt` / `subway` routes (`Linked: [Yard Name] (X sp. free)` vs. amber warning).

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS**

### Immediate Next Step
- Visual check of Batch 5 in preview (new depot capacities & `Spaces` warnings, `+XO`/`+TT` quick chips, matching-tier station glow, cutaway `!` → green `✓` checklist, and live rail route yard-link chip).

---

## Current Session — Batch 6 (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Modified Files & Line Counts
- `src/components/governance/fares/FareSampleReceipt.tsx` (`564` lines): Added optional `fill` prop on `TornEdgeSvg` (top `#faf8f2`, bottom `#ebe7dc` for seamless joins); added `ThermalPaperTexture` overlay seeded by receipt `serial` featuring procedural SVG `feTurbulence` + `feDiffuseLighting` crinkle relief (`mix-blend-multiply opacity-[0.22]`), two faint diagonal pocket-fold ridge/valley creases, diagonal coated thermal-paper specular sheen, and subtle top/bottom spindle roll-curl and side-edge warmth shading. Wrapped receipt body contents in `relative z-10` with `overflow-hidden` and adjusted close button offset (`-top-1.5 -right-2`) to remain anchored at the top-right corner.

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS**

### Immediate Next Step
- Visual check in FareCraft preview by pulling a couple of sample receipts to verify crinkle/sheen subtlety, roll-curl seam blending, and close button alignment near the serrated top edge.
