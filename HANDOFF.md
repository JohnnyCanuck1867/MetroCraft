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

---

## Current Session — Batch 7: FareCraft Batches A, B & C (`Beta 1.13.8`, `AISTUDIO_MOBILE`)

### Added / Modified Files & Line Counts
- **Batch A — Concessions:**
  - `src/types/game.ts`: Added concession, custom fare config, and history snapshot types (`RiderGroupId`, `ConcessionUniversalSettings`, `ConcessionModelRates`, `CustomFareConfig`, `FareChangeLogEntry.customName` / `.snapshot`).
  - `src/engine/fares/concessions.ts` *(NEW, `253` lines)*: Defaults, resolvers, age validation, fare calculation, simulation mix factors, and summary formatter.
  - `src/components/governance/fares/FareGeneralPage.tsx`: Added universal **Age & Student Fares** block on Page 2.
  - `src/components/governance/fares/FareCityPage.tsx`: Added compact **Concession Rates** strip on paid city pricing pages (Post-Sec shows `ID`).
  - `src/components/governance/fares/FareSampleReceipt.tsx` (`631` lines): Added rider-group filter chips, concession line item/badge, and widened `tripLabels: string[]` (`grid-cols-4` for Custom's 8-slip deck).
- **Batch B — `Custom` Builder, `Ideal`-Clip Receipts, Handwriting Chaos & ROYGBIV Tabs:**
  - `src/engine/fares/customFare.ts` *(NEW, `601` lines)*: `Custom` defaults, 26-letter alliterative name generator (`rollSassySchemeName`), `collapseUnusedZoneCache` (clears discarded Rings/Grid cache on final Stamp), `customHasOverflowPage`, `validateCustomFareScheme`, `computeCustomFareMetrics`, and `buildCustomReceiptDeck`.
  - `src/components/governance/fares/FareIdealClipReceipts.tsx` *(NEW, `365` lines)*: 1902 `Ideal` bowtie chrome wire clip with contact shadow/pinch dimple, stepped thermal slips labelled in charcoal Sharpie (`#23201e`), empty-clip state, ruled `TARIFF NAME` field in blue ink + `Roll` button, and inline conflict/warning fix actions.
  - `src/components/governance/fares/FareCustomPage.tsx` *(NEW, `1,027` lines — **> 1,000 watch**)*: Collapsible greyed-out `PrintedClause` worksheet, dynamic 4/5-page layout, Schrödinger's Map (`Rings | Neighbourhoods`), and dual-clip `Sample Slips & Sign-Off` page.
  - `src/components/governance/fares/FareInkFields.tsx` (`686` lines): Added deterministic `handJitterStyle` (+20% tilt/bounce/skew) and angled thicker red strike-through on edit-mode floats.
  - `src/components/governance/fares/fareNotebookHelpers.ts` (`332` lines): Added dynamic `buildBookPages(draft)`, `'custom'` tab, dedicated `Slips` page on every paid city tab, eraser revert keys, and pastel ROYGBIV palette (`#EAC4C9` for Toronto; cream/manila for Help/General/History).
  - `src/components/governance/fares/FareNotebookChrome.tsx` (`600` lines): Extended `tabDirty` for `'custom'`, updated Help (`#f4f0e6`) and History (`#e8dcc0`) tabs, exported `splitAgencyRoundelLines`.
  - `src/engine/fareModels.ts` (`1,038` lines — **> 1,000 watch**): Re-exported `concessions`/`customFare`; wired snapshots, metrics, `collapseUnusedZoneCache` on stamp, `fareChangeLog` snapshot storage, and `summarizeDraftChanges`.
- **Batch C — `History` Library Checkout Card Pocket:**
  - `src/index.css` (`188` lines): Added `.font-typewriter` utility class.
  - `src/components/governance/fares/FareHistoryCheckoutCard.tsx` *(NEW, `486` lines)*: Manila pocket sleeve (`~80%` page) with indigo-navy `#1e3a5f` agency roundel rubber stamp, faint grey roundel watermark on card stock, `MetroCraft / [Agency Name] / Fare Models` header, `Scheme | Date Applied (YY MM DD)` watermarked columns, typewriter entries starting from `01 | 01 | 01` (`Toronto — Flat`), `-2°` handheld pull-out skew, carbon-copy detail slip with `Load into Draft` (graceful message for pre-patch logs without `.snapshot`), and `PendingFareChange` `Void` strip.
  - `src/components/governance/fares/FareNotebook.tsx` (`999` lines — **near 1,000 watch**): Wired dynamic `buildBookPages`, `FareCustomPage`, single-clip city `Slips` pages, Custom 8-slip deck in `FareSampleReceiptOverlay`, Custom stamp blockers, custom LCD title, and `FareHistoryCheckoutCard` (`Load into Draft`).

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS** (0 errors)
- Fixed 3 TS narrowing/type issues in `FareHistoryCheckoutCard.tsx` (`entry.modelId === 'custom'` inline narrowing, `per_board` transfer label, `summarizeCustomRecipeLine(snap)`).

### Immediate Next Step
- Visual check in FareCraft preview: test Concessions (`General` → city tabs → receipt rider chips), pastel ROYGBIV tabs (`#EAC4C9` Toronto + cream/manila anchors), `Custom` builder (dual `Ideal` clips, `Roll` tariff name, Schrödinger's map, dynamic 4↔5 pages, +20% handwriting jitter), and the `History` library checkout card (pull skew, roundel rubber stamp, tap row → `Load into Draft`).



---

## Batch 8 — History Checkout Card, Fixed Top Tabs & Notebook Declutter (`AISTUDIO_MOBILE`)

### Disposition & Modified Files
- **`FareHistoryCheckoutCard.tsx`** (`486` lines): Renamed `Fare Models` → `Fare History` and `Scheme` → centred `Model`; split right header lengthwise (`Date Applied` merged top row over crisp `YY | MM | DD` lower thirds); moved close `×` button to absolute top-right so long agency names fit; switched to a single sticky-header scroll container (`grid-cols-[minmax(0,1fr)_70px]`, hidden scrollbar) so header and full-length blank filler rows (`minLines = 12`) stay pixel-aligned; raised tucked manila sleeve (`h-[73%]`) so only the top header block peeks above the thumb notch (`h-[34%]` when pulled).
- **`fareNotebookHelpers.ts`** (`348` lines): Split `General` into 3 calm pages; added dynamic `Conc.` sub-page before `Slips` on all 5 paid city tabs whenever any concession group is enabled; set `General` tab to charcoal grey (`#3f3f46`) with cream text (`#faf6ed`); added eraser revert for `transfer_count_expiry`.
- **`FareNotebookChrome.tsx`** (`600` lines): Rebuilt `FareTopTabs` on a fixed 10-track CSS grid (`auto` `Help` + 8 equal-width slots + `auto` `History`) so tabs never shrink, grow, or collide; matched `Help` and `History` cream bookends (`#ece4d2`); honoured `tab.textColor` on closed-cover tabs; added scroll safety and header clearance to `FareQuickGuidePage`.
- **`FareGeneralPage.tsx`** (`650` lines): Rewritten into 3 calm scrollable pages (`1 = Payments & Passes`, `2 = Transfers & Concessions` incl. `Hours` default `3` decimal / `Same Day` / `Never` count-based expiry backstop, `3 = Caps & Notice Period`); removed dead legacy history view.
- **`FareCityPage.tsx`** (`1,168` lines — **> 1,000 watch**): Added `concessionsOnly` mode for dedicated per-city `Conc.` page; removed clipped inline `Concession Rates` block from pricing pages; added `overflow-y-auto` safety and `editMode` header clearance (`pr-[106px]`).
- **`FareCustomPage.tsx`** (`1,027` lines — **> 1,000 watch**) & **`FareIdealClipReceipts.tsx`** (`365` lines): Added `editMode ? 'pr-[106px]' : 'pr-12'` header clearance.
- **`FareNotebook.tsx`** (`1,030` lines — **> 1,000 watch**): Added `transferCountExpiryMode`/`Hours` sync deps; routed dynamic `Conc.` and `Slips` sub-pages on paid cities; shortened `Close Book` → `Close` and hid `Receipt` on `guide`, `general`, and `history`; applied `tab.textColor` on vertical right-edge tabs.
- **`src/types/game.ts`** (`1,180` lines — **> 1,000 watch**), **`src/engine/fareModels.ts`** (`1,065` lines — **> 1,000 watch**), **`FareSampleReceipt.tsx`** (`645` lines): Added `transferCountExpiryMode`/`transferCountExpiryHours` state, metrics (`expiryLeak` + `+0.01` ridership bump on `never`), diff/revert wiring, and Toronto transfer receipt backstop sublabel.

### Verification Notes
- `npm run build` (`compile_applet`): **PASS**
- `tsc --noEmit` (`lint_applet`): **PASS** (0 errors)

### Immediate Next Step
- Visual check on mobile: verify the taller tucked `History` sleeve, `Date Applied` / `YY | MM | DD` header and aligned full-length rows, fixed non-resizing top tabs with matching cream `Help`/`History` bookends and charcoal `General` tab, the 3 calm `General` pages (including `Hours / Same Day / Never` transfer expiry), and the dynamic per-city `Conc.` pages.

- **Follow-up (Transfer Expiry Cleanup — `AISTUDIO_MOBILE`):** Removed `'same_day'` option from count-based transfer expiry backstop (keeping `'hours'` default `3` up to `24.0`, and `'never'`) across `src/types/game.ts` (`1,180` lines), `src/engine/fareModels.ts` (`1,060` lines), `FareGeneralPage.tsx` (`644` lines), and `FareSampleReceipt.tsx` (`640` lines).
- **Follow-up (Cardstock Clip Band & Receipts Cleanup — `AISTUDIO_MOBILE`):** Grounded `IdealPaperClipSvg` (cropped `viewBox="0 8 60 50"` so only the front half wraps over the top edge) onto a full-width `CardstockClipBand` in both active and unused/empty states (`FareIdealClipReceipts.tsx`, `387` lines); removed old top-right edit-mode `Receipt` button & unused `Receipt` import (`FareNotebook.tsx`, `1,014` lines); renamed headers to `Sample Receipts` / `Sample Receipts & Sign-Off` (`FareNotebook.tsx`, `FareCustomPage.tsx`, `1,027` lines), footer page-turners `Slips` → `Examples` (`fareNotebookHelpers.ts`, `348` lines), and updated Quick Guide copy (`FareNotebookChrome.tsx`, `601` lines).
- **Follow-up (`Custom` Static Checklist & Conditional Pages — `AISTUDIO_MOBILE`):** Replaced all 7 collapsible `PrintedClause` accordions with a calm static Page 1 **Base Fare + Optional Clauses Checklist** plus dynamic conditional worksheet pages (`short_hop`, `concessions`, `passes`, `modifiers` showing only checked Distance/Mode/Peak blocks, `zones`, and `receipts`). Added `CustomPageSection` & `getBookPageForCustomSection` (`fareNotebookHelpers.ts`, `384` lines); rewrote `FareCustomPage.tsx` (`925` lines, down from `1,028`, removed `ChevronDown`/`ChevronRight`/`openClause`); updated `FareNotebook.tsx` (`1,012` lines) to route by `section` and jump to `receipts` on Custom stamp blocker. `compile_applet` + `lint_applet`: **PASS** (0 errors).

---

## Batch 9 — Stapled `Custom` Mini-Booklet, Post-Save Expansion & Wording Consistency (`AISTUDIO_MOBILE`)

### Disposition & Modified/New Files
- **`FareCustomBooklet.tsx`** *(NEW, `219` lines)*: Corner-stapled staff mini-booklet overlaying **only** the open notebook body (`z-40`) so `FareTopBezel` (**Eraser**, **LCD**, **Wood Stamp**) stays uncovered and draggable (`FareFloatingDragTool` is `z-[120]`). Features fanned bottom-right sheet edges, diagonal top-left wire staple, quick `160ms` staple-pivot flip (`animate-booklet-next` / `animate-booklet-prev`), `Prev / Sheet X / Y / Next`, **`Back to Book`** close without saving, and an in-booklet `renderStampTarget()`.
- **`src/index.css`** (`222` lines): Added `booklet-pivot-next` / `booklet-pivot-prev` (`160ms`, `transform-origin: 12px 10px`).
- **`fareNotebookHelpers.ts`** (`399` lines): Exported `getCustomWorksheetSections(draft)` (shared by mini-booklet and post-save coiled chapter); updated `buildBookPages(draft, approvedActiveModel)` so `Custom` stays **2 pages** pre-approval (`Checklist` → `Examples`) and formally binds its selected worksheet pages into the coiled notebook once `approvedActiveModel === 'custom'`.
- **`FareCustomPage.tsx`** (`969` lines): Page 1 header reads **`[Saved Name] — Custom`** post-save (view mode) or **`Custom Model`** otherwise; added separate **`Prepare this model`** checkbox + **`Open Booklet`** button; added `inBooklet` header padding (`pr-1` in booklet, `pr-12` in coiled book).
- **`FareNotebook.tsx`** (`1,084` lines — **> 1,000 watch**): Added `customPrepared`, `customBookletOpen`, `bookletInitialSection` (`CustomPageSection | undefined`); mounted `FareCustomBooklet` inside the open notebook body; routes blocker focus into booklet or notebook `receipts` sheet; clears booklet state on approve/discard/close/tab change.
- **`FareIdealClipReceipts.tsx`** (`381` lines): Moved required **`Model Name:`** + **`Roll`** line to **directly above the Stamp Approval Box** (edit mode only) and dropped all `"tariff"` wording.
- **Consistency & Wording Cleanup:** Dropped `"tariff"` across `FareHistoryCheckoutCard.tsx` (`486` lines, `'Custom Model'`) and `farePresets.ts` (`'Single flat fare...'`); removed leftover `pr-[106px]` edit-mode padding and changed `"stamp seal to enact"` → `"stamp box to apply"` in `FareCityPage.tsx` (`1,168` lines — **> 1,000 watch**); unified `General` headings to `13.5px` and spelled out `"Adds a Concessions page on each paid city"` in `FareGeneralPage.tsx` (`644` lines).
- **Follow-up (`Reduced Fares` Copy Swap — `AISTUDIO_MOBILE`):** Replaced user-facing `Concessions` / `Concession` / `Conc.` copy with `Reduced Fares` / `Reduced Fare` / `Reduced` across `fareNotebookHelpers.ts`, `FareGeneralPage.tsx`, `FareCityPage.tsx`, `FareCustomPage.tsx`, `FareSampleReceipt.tsx`, and `FareHistoryCheckoutCard.tsx`. `compile_applet` + `lint_applet`: **PASS** (0 errors).
- **Follow-up (`Custom` Page 1 Zero-Scroll Grid — `AISTUDIO_MOBILE`):** Refactored `FareCustomPage.tsx` Page 1 checklist into a compact 2-column grid (with full-width `City Zones` row), dropped `overflow-y-auto` (`overflow-hidden`), and boxed `Prepare this model` full-width at the bottom so everything fits above the Stamp Box with zero scrollbar (`975` lines). `compile_applet` + `lint_applet`: **PASS** (0 errors).

## Batch 10 — Advisory Route Suggestions (`Route Ideas`) & 120% Crush Load (`AISTUDIO_MOBILE`)

### Disposition & Modified/New Files
- **Crush Load `115%` → `120%` (all 3 spots):**
  - `src/engine/simulation.ts` (`905` lines): `veh.loadPct` cap updated `1.15` → `1.2`.
  - `src/engine/sim/simEconomyAndReputation.ts` (`723` lines): `actualRiders` hourly crush cap updated `maxHourlyCap * 1.15` → `1.2`.
  - `src/components/TerminalOverlays.tsx` (`969` lines): Terminal `'Over Capacity'` cutoff updated `r > 1.15` → `r > 1.2`.
- **Route Suggestions Types & Settings:**
  - `src/types/game.ts` (`1,193` lines — **> 1,000 watch**): Added `RouteAdvisorModePref`, `RouteAdvisorLengthUnit`, `RouteAdvisorLayoutStyle`, `RouteAdvisorSettings`, and `AgencySettings.routeAdvisorSettings`.
  - `src/types/specs.ts` (`653` lines): Added `DEFAULT_ROUTE_ADVISOR_SETTINGS` (`4` ideas, `auto`, `min` round-trip `75`, `either`) inside `DEFAULT_AGENCY_SETTINGS`.
  - `src/utils/format.ts` (`311` lines): Sanitized/clamped `routeAdvisorSettings` inside `mergeAgencySettings`.
  - `src/components/governance/SettingsTab.tsx` (`810` lines): Added **Route Suggestions** console module (`3–6` proposals, `Nbhd`/`Grid`/`Either`, `Auto`/`Bus`/`SC`/`LRT`/`Sub`, max length with `One-way km`/`mi` vs `Round-trip min` toggle & slider).
- **Advisory Engine & Live Map Overlay:**
  - `src/engine/routeRecommender.ts` *(NEW, `1,320` lines — **> 1,250 split-watch**; pure-move candidate later, no auto-split inside feature batch)*: Exports `STAFF_ROSTER` (Dave, Aaron, Pierre, Ivan, James, Kevin, Crystal, Ava, Glenda, Eileen, Denise, Stephanie), `ProtoRouteSuggestion`, `ProtoRouteBatch`, `generateProtoRouteBatch`, `isProtoRouteCovered`, `replaceCoveredProtoRoutes`. Implements road-tier legality (`noArtic`/`noStreetcar`), combined track + fleet cost, headway/fleet ceiling at 120% crush load, ~15% growth cushion, station/terminal/loop endpoint snapping, extensions/branches/upgrades/new lines, `N/A` crowding cutoff (`< 0.80`), rounded `±` numeric rider/revenue estimates, 1-in-25 wild-card (`over_ambitious` up to +10% length cap or `falling_short`, max 1/batch, equal odds), exact preferred-mode fallback disclaimer, and 60% completed-route coverage auto-replacement.
  - `src/engine/render/renderProtoRouteOverlay.ts` *(NEW, `83` lines)*: Cased dashed advisory line (including station/loop entries), terminal rings only (no stop dots), dimmed slightly when pinned.
  - `src/engine/render/renderUtils.ts` (`470` lines), `src/engine/renderer.ts` (`67` lines), `src/hooks/useAppSimulationLoop.ts` (`215` lines): Plumbed `protoRoutePreview` and `protoRoutePinned` into `renderMapCanvas`.
- **Modal, Analytics Toggle & App Wiring:**
  - `src/components/RouteSuggestionsModal.tsx` *(NEW, `458` lines)*: Self-contained gunmetal modal under map controls with clickable mini-map `<canvas>` insets (grouped `Neighbourhood`/`Grid` on `Either`), `Dice5` Refresh, `Pin` / Keep on map, disclaimer & auto-replaced banners, tabular `±` stats, and 4-metric scorecard (`POIs`, `Underserved`, `Crowd Relief` w/ `N/A`, `Future Growth`).
  - `src/components/UtilityDrawer.tsx` (`919` lines): Added on-demand **Route Ideas** button inside `Analytics`.
  - `src/App.tsx` (`1,152` lines — **> 1,000 watch**): Added cached `protoRouteBatch`, smooth camera pan/zoom on inset click, `Pin` state + dismissible pinned chip, and `routeCoverageSig` effect triggering 60% auto-replacement (auto-unpinning replaced items).

### Verification
- `compile_applet` (`npm run build`): **PASS**.
- `lint_applet` (`tsc --noEmit`): **PASS** (0 errors).
- Immediate next step: User visual/gameplay check of **Route Ideas** in `Analytics`, **Route Suggestions** in `Settings`, and `120%` crush load. Optional future pure-move split of `src/engine/routeRecommender.ts` (`1,320` lines) into pathfinding/scoring helpers if approved.

## Batch 11 — Corridor-Based Route Naming (`AISTUDIO_MOBILE`)

### Disposition & Modified Files
- `src/engine/naming/facilityNaming.ts` (`597` lines): Added exported `suggestRouteName(gameState, path, mode, serviceType)`. Surface routes use the longest-stretch actual road (`>= 45%` of on-road tiles, road suffix stripped, directional suffix preserved) or else the dominant neighbourhood; subways/off-road rail score the highest-tier city street within a 10-tile radius (or a directly served major landmark like Airport/University), falling back to dominant neighbourhood; preserves `EXPRESS` / `Overnight` suffixes.
- `src/hooks/useRouteBuilder.ts` (`627` lines): Replaced `startPt.y - endPt.x` route naming with `suggestRouteName(st, finalPath, tool.mode, serviceType)` and updated branches to retain `trunk.name` verbatim (no parenthetical street suffix).
- Note: Original **Batch 1** (street uniqueness, station naming, expandable phases, cutaway polish) was already completed earlier in this streak.

### Verification
- `compile_applet` (`npm run build`): **PASS**.
- `lint_applet` (`tsc --noEmit`): **PASS** (0 errors).
- Immediate next step: User visual/gameplay check of new default route names; confirm whether to inspect and plan the queued **loop track deletion + missing half-tile straight exit stub out of station** item next.
