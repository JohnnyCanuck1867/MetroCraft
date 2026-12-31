# HANDOFF_RECONCILIATION_BACKUP.md — Pre-Overwrite Snapshot (`AISTUDIO_MOBILE` Batches 1–11)

> Soft backup created by `AISTUDIO_LAPTOP` on **2026-12-30** before overwriting `HANDOFF.md` (`From: AISTUDIO_MOBILE` → `From: AISTUDIO_LAPTOP`). Contains only open, unverified, or potentially conflicting notes that may still need reconciliation.

---

## 1. Open Bug / Queued Code Item (Not Started)
- **Turnaround loop deletion + missing half-tile straight exit stub out of station** (originally queued as Batch 2 in `AISTUDIO_MOBILE` Batch 1, line 37, and re-flagged in Batch 11, line 246):
  - Deleting a turnaround loop should remove it from both map and list.
  - Missing half-tile straight exit stub out of station needs inspection and planning.

## 2. Unverified Visual / Mobile Checks (`compile_applet` + `tsc --noEmit` Passed Only)
- **Batch 1:** Street base-name uniqueness, `Stn` naming, cutaway short-end blocking, off-deck/off-track WC placement, redesigned headhouse & glass elevator shaft, vertical pointer-capture Explode rail, world-aligned compass D-pad.
- **Batch 2:** Construction-yellow `BulldozerIcon`, left-aligned demolish + collapsible `Stations (N)` bar, `isMobileTyping` hiding `BottomNav`, `DepotOverlay` top-right corner fix, stacked portal/ramp banner + post-confirm ghost clear, POI-grouped civic cutaway zones, flush cutaway road tiles, single-row cutaway header & `focusTier` preservation.
- **Batch 3:** Side-by-side Phase Board (up to 4 cols, horizontal scroll), 2-pass `renderCurvedTrackCorridors` overlapping junctions, smooth `buildRailRenderPoints` subway curves (`corr.subLegs`), 3×1 station auto-chaining, subway stop platform restriction, build-time crossover/tail reminders.
- **Batch 4:** Mobile shared top-row `ProjectCornerHud` / collapsible `UtilityDrawer` coordination (`< 640px`), `Add to Project` label, compact cutaway bottom drawer, `+LRT`/`+SUB` direct platform add, `✓ Place`.
- **Batch 5:** Rebalanced depot capacities (Bus `80/150/250`, SC `30/65/100`, LRT `25/50/80`, Sub `20/45/60`), `Spaces`/`sp.` amber/red overflow warnings, `+XO`/`+TT` corner chips, matching-tier station glow, cutaway blue `!` → green `✓` checklist, live rail route **Depot Link** chip.
- **Batch 6:** `ThermalPaperTexture` (`feTurbulence` + `feDiffuseLighting` SVG crinkle/sheen/roll-curl) on `FareSampleReceipt.tsx` — check visual subtlety, close button alignment, and scroll/animation performance on older mobile phones.
- **Batch 7:** `Reduced Fares` (formerly Concessions) across `General` → city tabs → receipt rider chips; pastel ROYGBIV tabs; `Custom` builder (dual `Ideal` clips, `Roll` model name, Schrödinger's map, +20% handwriting jitter); `History` library checkout card (`Load into Draft`, pre-patch logs without `.snapshot`).
- **Batch 8:** Taller tucked `History` sleeve (`h-[73%]` / `h-[34%]`), sticky `Date Applied` / `YY | MM | DD` header & aligned full-length filler rows, fixed 10-track `FareTopTabs`, 3 calm `General` pages (`'hours'`/`'never'` transfer count expiry; `'same_day'` removed), dynamic per-city `Reduced` pages, static Page 1 `Custom` checklist replacing accordions.
- **Batch 9:** Corner-stapled `FareCustomBooklet` (`z-40`, keeping `FareTopBezel` uncovered/draggable, `160ms` staple-pivot flip), post-save coiled notebook expansion, zero-scroll Page 1 2-col checklist, `"tariff"` wording removal, `Reduced Fares` copy swap.
- **Batch 10:** `Route Ideas` modal (`Analytics`), `Route Suggestions` settings (`Settings`), 1-in-25 wild-cards, 60% completed-route auto-replacement & pinning, `120%` crush load (`simulation.ts`, `simEconomyAndReputation.ts`, `TerminalOverlays.tsx`).
- **Batch 11:** Corridor-based default route naming (`suggestRouteName`) and branch retention of `trunk.name` verbatim.

## 3. Items Present in Repo Without Dedicated `HANDOFF.md` Batch Notes
- **Zurich Fare Map & Preview:** `src/engine/fares/zurichZones.ts` (`524` lines), `src/components/governance/fares/FareZurichMap.tsx` (`1,025` lines — **> 1,000 watch**), `src/engine/render/renderZurichZonePreview.ts` (`208` lines). Built/present on disk; verify whether any follow-up tweaks or visual checks remain.
- **Additional Created Files Seen in Snapshot Awareness:**
  - `src/components/AppMapOverlays.tsx` (`284`), `src/components/AppModals.tsx` (`333`), `src/hooks/useAppSimulationLoop.ts` (`215`), `src/hooks/useLaunchTransition.ts` (`115`), `src/components/station/cutaway/cutawayTypes.ts` (`311`), `src/components/station/cutaway/cutawayUiHelpers.ts` (`185`), `src/engine/fares/fareHelpers.ts` (`205`), `src/engine/fares/farePresets.ts` (`377`), `src/components/governance/fares/FareToolArt.tsx` (`258`), `src/components/governance/fares/FareLondonMap.tsx` (`531`).
  - External/prototype folders: `IsometricStationBuilder/*` and `public/assets/aistudio/ai_studio_code_24253a67.html`.

## 4. Minor Reconciliation Notes & Naming Follow-Ups
- **Batch 9 wording:** Note line 206 of prior `HANDOFF.md` wrote `"Adds a Concessions page on each paid city"` in `FareGeneralPage.tsx`, then line 207 swapped user-facing `Concessions` → `Reduced Fares` / `Reduced`. Double-check `FareGeneralPage.tsx` doesn't have any stray `"Concessions"` phrasing if revisiting FareCraft.
- **`PROJECT_STATE.md` crush load:** Updated from `115%` → `120%` on 2026-12-30 to match Batch 10 code.
- **Batch numbering collision (historical):** `HANDOFF.md` had two distinct "Batch 1" eras (original Dec 24 FareCraft Batch 1 vs. `AISTUDIO_MOBILE` Batch 1 street uniqueness / cutaway / phases). Harmless now that `PROJECT_STATE.md` is synced.
- **Outdated pre-split watch claims removed from `PROJECT_STATE.md`:** `airportGen.ts` (`281`), `corridorAStar.ts` (`676`), `stopPlacement.ts` (`432`), `StationBoxEditor.tsx` (`742`), and `useRouteBuilder.ts` (`627`) are all well under `1,000` lines now.
