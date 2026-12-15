From: AI Studio

# HANDOFF.md — Session Handoff

- **App Version:** `Beta 1.13.7` (`1.13.7`, single source in `src/version.ts`, synced across `metadata.json`, `index.html`, `AGENTS.md`, `PROJECT_STATE.md`)
- **Last Session Focus:** **Subway/Rail Curve Solver Fix, Directional Portal Ghost & Target-Tier Overlay, Branch Snapping & Hold-Slide Drag, and Compact `PlacementControls` `Done` Bar** — Fixed `solveTangentStartToPoint` inverted-arc loop knots, softened station throats (`+0.95` tiles), added 2-tile interactive portal/ramp ghosting + translucent target-tier overlay + steel rails/chevron on portals, added color-coded anchor highlight rings + 1-tile `snapCurvedWaypointTile` + `200 ms` hold-and-slide waypoint placement, and compacted curved rail buttons (`Undo`, `Confirm`, `Done`) + `Confirm` Portal/Ramp + `Done` labeling across multi-build tools.
- **Current Build Status:** `Beta 1.13.7` verified cleanly (`compile_applet` & `lint_applet` both passed with zero errors).
- **Immediate Next Step:** Verify the updated curved track throats, portal ghost/overlay placement, branch snapping/hold-slide drag, and `Undo`/`Confirm`/`Done` action bar on mobile/browser; then choose **`Plan B`** (Concession Highway 2-tile + 4-lane cap), **`Brief #3 Batch 3`** (Corner `StationBoxEditor` + map overlays), or **Governance/Bottom-Nav Console Redesign** on `"Go"`.

---

## `#30` Session Update — Urban Evolution Setup Knob (`Beta 1.13.7`)
- **Modified Files:**
  - `src/components/TitleScreen.tsx`: Brushed metallic medium-grey dispatch console with stamped navy title (`#112a57`), `β1.13.7` stamp, 2-row selector tabs (`New City | Load City` above `Training Manuals`), right-justified `Urban Evolution` (`Dormant` / `Active` at `135°` / `45°` in emerald green) + `"i"` popover, `Share Tech Mono` dark emerald backlit LCD inputs with focus glow + right-aligned blue rubber `Random` buttons, textured Ice Blue (`Charter Mandate`) / Goldenrod (`Sandbox Playground`) hard-plastic switches + `"i"` popover, and circular red `Go For / Launch` push-button.
  - `src/engine/redevelopment.ts`, `src/engine/cityGenerator.ts`, `src/App.tsx`, `src/components/governance/SettingsTab.tsx`: Wired `enableRedevelopments` for both Budget & Sandbox modes and locked in-game setting as read-only (`Active` / `Dormant`).
  - Version sync to `Beta 1.13.7` across `metadata.json`, `index.html`, `src/utils/storage.ts`, `AGENTS.md`, `PROJECT_STATE.md`.

---

## Brief #1 — Batch A: Housekeeping & Docs (`Beta 1.13.7`)
- **A1 Dependencies (`package.json`, `34` lines — Keep in place):**
  - Audited `esbuild`, `autoprefixer`, `tsx`, `@google/genai`, `express`, `dotenv`, `motion`, `@types/express` across `src/`, `vite.config.ts`, `index.html`, and scripts: zero direct imports/usages.
  - Removed `esbuild` (`^0.25.0`, conflicted with `vite` `8.3.0` on `npm install`) and `autoprefixer` (unused with `@tailwindcss/vite`); kept the AI Studio template deps (`@google/genai`, `express`, `dotenv`, `tsx`, `motion`, `@types/express`) intact per user confirmation.
- **A2 `public/assets/aistudio/`:** Left `.gitignore` and existing files untouched per user preference.
- **A3 Unused Exports Removed (all `Keep (trimmed in place)`):**
  - `src/engine/fleetMix.ts` (`508` lines): removed `getRouteAllocationQty`, `getAssignedMixBreakdown`.
  - `src/engine/projects.ts` (`701` lines): removed `isInfraDraft`, `isInfraVisibleForDrafting`.
  - `src/engine/railConnectivity.ts` (`259` lines): removed `isTrackCompatibleWithVehicle` and pruned unused `VEHICLE_SPECS` import.
  - `src/engine/schedule.ts` (`181` lines): removed `getDayShortName` and unused `DAY_NAMES_SHORT`.
  - `src/engine/simulation.ts` (`1,555` lines — flagged `>1,250` for Batch C): removed `isRouteActiveInWindow`.
  - `src/engine/terminals.ts` (`634` lines): removed `getTerminalMaxBusSlots`.
  - `src/engine/traffic.ts` (`183` lines): removed `getEffectiveSurfaceRoadSpeed` and pruned unused `ROAD_TIERS` import.
  - `src/types/specs.ts` (`605` lines): removed `DEFAULT_STOP_SPACING`.
  - `src/utils/format.ts` (`224` lines): removed `formatSpeedKmh`.
- **Single-Source Version Amendment (`Beta 1.13.7`):**
  - Created `src/version.ts` (`2` lines; exports `APP_VERSION`, `APP_VERSION_BETA`).
  - Wired `APP_VERSION` into `src/engine/cityGenerator.ts` (`616` lines), `src/utils/storage.ts` (`621` lines), and `src/components/TitleScreen.tsx` (`707` lines) — all `Keep (trimmed in place)`.
- **A4 Docs:**
  - Updated `AGENTS.md` (`28` lines) with size thresholds (`≤ 800` target, `~1,000` flag, `1,250` split trigger with architectural exception clause), one-batch-per-commit rule, and pure-move verification gate.
  - Archived `#28`, `R1`, `R2`, and `Batches 1–3` handoff entries into `CHANGELOG.md` (`39` lines); added `src/version.ts` to `PROJECT_STATE.md` (`122` lines).
- **Observations (not fixed here):**
  - `package.json` `"clean"` script references `server.js`, which does not exist.
  - `FleetMixGroup` in `src/engine/fleetMix.ts` (`lines 43–48`) is now unreferenced outside its own declaration after removing `getAssignedMixBreakdown` (kept pending approval).
  - Automated version-consistency check script (comparing `src/version.ts` against `metadata.json`, `index.html`, and docs) deferred as a future optional safeguard.
- **Watch List (`>1,000` lines):**
  - Mandatory split queue (`>1,250`): `src/engine/render/renderTrackLayer.ts` (`2,007`), `src/engine/simulation.ts` (`1,555`), `src/engine/city/campusAndPoiGen.ts` (`1,548`), `src/hooks/tileActions/tileTrackAndStationActions.ts` (`1,479`), `src/engine/city/regionalRailGen.ts` (`1,450`), `src/hooks/useFacilityAndProjectHandlers.ts` (`1,376`), `src/components/PlacementControls.tsx` (`1,310`).
  - Flagged watch (`1,000–1,250`): `src/hooks/useRouteBuilder.ts`, `src/engine/redevelopment.ts`, `src/engine/stopPlacement.ts`, `src/components/panels/BuildNetworkPanel.tsx`, `src/engine/routing/loopClosure.ts`, `src/engine/tracks/trackCorridorPlanning.ts`, `src/engine/routing/corridorAStar.ts`.

---

## Brief #2 — Phase `T1`: Console Tokens & Shared Primitives (`Beta 1.13.7`)
- **Created / Modified Files:**
  - `src/index.css` (`101` lines): Added `:root` console material tokens (`--mc-title-navy`, `--mc-monogram-navy`, `--mc-gunmetal-*`, `--mc-metal-pill-*`, `--mc-teal-*`, `--mc-cream-*`, `--mc-lcd-*`, `--mc-frost-*`, `--mc-sandbox-*`, `--mc-amber-warn`, `--mc-lever-*`).
  - `src/components/console/consoleTokens.ts` (`66` lines): Exported `CONSOLE_TOKENS`, `GUNMETAL_PLATE_BG`, `ENGRAVED_ON_SILVER_STYLE`, `ENGRAVED_ON_GUNMETAL_STYLE`.
  - `src/components/console/ConsolePrimitives.tsx` (`213` lines): Created `Screw`, `ScrewPill`, `GunmetalPlate`, `RubberKey`, `LcdPill`.
  - `src/components/TitleScreen.tsx` (`708` lines): Wired `CONSOLE_TOKENS.titleNavy` into `titleEngravedStyle` (zero visible changes yet).
  - `PROJECT_STATE.md` (`123` lines): Documented `console/*` in UI Components map.
- **Notes for Brief #3 (`G1`):** Shared tokens & primitives are live in `src/index.css` and `src/components/console/*`; `G1` can reuse them directly instead of duplicating.
- **Next Phase:** **Brief #2 `T2`** (Tab Plate and Keys), pending plan & user `"Go"`.

---

## Brief #2 — Phase `T2`: Tab Plate, Tab Keys & Load City View (`Beta 1.13.7`)
- **Modified Files:**
  - `src/components/console/ConsolePrimitives.tsx` (`238` lines): Added `slim?: boolean` prop to `RubberKey` (renders a slimmer `min-h-[34px]` matte muted-teal cap centered inside a `min-h-[44px]` accessible tap target with `group-active` sink animation).
  - `src/components/TitleScreen.tsx` (`725` lines):
    - Added `lastMainTab` (`'new' | 'load'`) state so clicking `Training Manuals` acts as a momentary slim `RubberKey` toggle (`prev === 'guide' ? lastMainTab : 'guide'`) with no selected/lit state.
    - Wrapped `New City`, `Load City`, and `Training Manuals` inside a 4-screw `GunmetalPlate`; `New City` / `Load City` render as `RubberKey` tabs (pressed in with `#FFF1D0` warm cream legend when active, raised with `#CFE8E8` legend when inactive).
    - Restyled `tab === 'load'`: `Import .JSON` uses `<RubberKey>`, save slot cards and empty state use opaque brushed `GUNMETAL_PLATE_BG` cards, `slotLabel` uses unboxed `.font-lcd` text (`--mc-lcd-text`) after a `·` separator, `Load` uses a `44px` **Icy Frost Blue** hard-plastic switch, and `Delete` uses a `44×44px` **Red** destructive key. (Kept existing `'Free Play'` label text on old `sandbox` saves untouched.)
- **Next Phase:** **Brief #2 `T3`** (`LcdPill` City Name, 5-Digit Seed & Default Agency Name), pending plan & user `"Go"`.

---

## Brief #2 — Phases `T3`–`T5`: Setup LCDs, Mode Switches & Evolution Dial (`Beta 1.13.7`)
- **Created / Modified Files:**
  - `src/index.css` (`101` lines): Matched `--mc-metal-pill-top/bottom` (`#969fae` → `#737d8c`) to the brushed console silver palette (eliminating a third metal shade).
  - `src/components/console/ConsolePrimitives.tsx` (`323` lines): Added `compact` + `variant="wash" | "cutout"` to `ScrewPill` (`cutout` keeps the brushed console-silver screw plate and frames a `#161b22` recessed window where selected text glows `#fff1d0` cream-white and unselected text reads `#a9b4c2`), `44 px` clickable target wrapper, `ConsoleInfoKey` (`44×44 px` tap target around a `22×22 px` muted-teal `(i)` key), and `LcdPill` optional die cap (`Dice5`, `:focus-within` glow).
  - `src/components/console/LcdTickerInput.tsx` (`227` lines): Exported `LcdTickerInput` (`ResizeObserver` overflow detection, `35 px/s` ticker scroll with `1.2 s` end pauses when blurred, native caret input on focus, ellipsis under `prefers-reduced-motion`) and `LcdSeedInput` (digits-only 5-char input zero-padded on blur).
  - `src/components/console/OperatingModeSwitches.tsx` (`139` lines): Interlocked `Charter Mandate` (Icy Frost Blue when lit, smoked blue raised key when dim) and `Sandbox Playground` (Warm Golden Yellow when lit, smoked amber raised key when dim) switches + `ConsoleInfoKey` popover.
  - `src/components/console/UrbanEvolutionDial.tsx` (`197` lines): Placed `DORMANT` / `ACTIVE` (`cutout` `ScrewPill`s) side-by-side over the `-135°` / `-45°` upper ticks, shrank dial collar (`58 px` / `66 px`) and nudged it cleanly below the pills, plus click/drag/keyboard control and `ConsoleInfoKey` popover.
  - `src/components/TitleScreen.tsx` (`489` lines): Tightened mobile padding (`360 px` row 1 fits ~14–15 City Name chars alongside `112 px` 5-digit Seed), removed nested inner `max-h-[84vh]` scroll clipping, capped City Name at `24` chars, changed default Agency Name to `[City] Transit`, removed old glossy `Random` buttons, and moved `Urban Evolution` + temporary `Go For Launch` slot into the full-width bottom `GunmetalPlate`.
- **Verified Defaults & Input Decisions:** City Name capped at `24`, Agency Name at `48`, Seed randomizer generates `1–99999` (manual `00000` accepted; terrain generation untouched).
- **Next Phase:** **Brief #2 `T6`–`T7`** (Push Lever + `LaunchTransition` using `350 ms` hold / `1.5 s` travel / `400 ms` READY pause + title/heading contrast & responsive polish), pending plan & user `"Go"`.

---

## Brief #2 — Phases `T6`–`T7`: Push Lever, Launch Transition & Final Console Polish (`Beta 1.13.7`)
- **Created / Modified Files:**
  - `src/index.css` (`127` lines): Added `mcFadeToWhite` (`300 ms`) & `mcFadeFromWhite` (`400 ms`) keyframes with `80 ms` `prefers-reduced-motion` override.
  - `src/components/console/ConsolePrimitives.tsx` (`384` lines): Added domed `Rivet` primitive, `fastener?: 'screw' | 'rivet'` on `ScrewPill`, and zero-re-render CSS custom-property colour-wash layers (`washColor`, `washOpacityVar`).
  - `src/components/console/UrbanEvolutionDial.tsx` (`195` lines): Switched `DORMANT` / `ACTIVE` `cutout` pills to `fastener="rivet"` and nudged inward cleanly inside the gunmetal border.
  - `src/components/console/OperatingModeSwitches.tsx` (`139` lines): Tuned mobile switch height (`min-h-[48px] sm:min-h-[56px]`) to keep the full console reachable at `360×640`.
  - `src/components/console/PushLever.tsx` (`661` lines): Toronto-inspired truncated matte-charcoal handle (`48×96 px` / `54×108 px`, `112 px` / `124 px` travel) in dark slate channel with console-silver guard rim; cobalt-navy `"MC"` SVG monogram with outside silver stroke (`paint-order: stroke fill`); riveted `HOLD` / `READY` / `RUN` pills washed directly via `--lever-*-a`; drag snap rule (`0.03` tolerance), tap-nudge (`≤350 ms` / `<8 px`), `350 ms` press-and-hold (`1.5 s` travel, `400 ms` `READY` dwell), post-nudge `20 s` idle peek (max `3`, paused when hidden), `role="slider"` keyboard stepping, and reduced-motion step timing (`350 ms` → `+800 ms`).
  - `src/components/console/LaunchTransition.tsx` (`31` lines): Placeholder `[A→B→C→D]` white-veil transition component ready for Brief #4 tunnel replacement.
  - `src/components/TitleScreen.tsx` (`470` lines): Removed `Go For Launch` button, mounted `PushLever` in bottom `GunmetalPlate`, raised title emboss & tagline/`β1.13.7` contrast (`text-zinc-950`), widened `CITY NAME` via `106 px` `TERRAIN SEED` on phones, and trimmed ~62 px vertical spacing above the control plate.
  - `src/App.tsx` (`887` lines): Mounted `<LaunchTransition phase={launchPhase} />` above the `!gameState` boundary wrapping `handleStartNewCity` (`Load City` & `Training Manuals` unchanged).
- **Next Brief:** **Brief #2 complete (`T1–T7`)**. Ready for mobile/keyboard/mouse verification, then **Brief #3 `G1`** or **Brief #1 `B1`**.

---

## Brief #2 — Plan A Polish & Road Pass Queue (`Beta 1.13.7`)
- **Modified Files:**
  - `src/index.css` (`128` lines): Brightened `--mc-lever-hold` to `#ff4d42` for crisp red signal text inside `#161b22` cutout windows.
  - `src/components/console/ConsolePrimitives.tsx` (`408` lines): Updated `ScrewPill` (`variant="cutout"` with dynamic `washColor`/`washOpacityVar`) so signal colour tints **only the text + subtle glow** inside the dark inset cutout window while keeping the silver pill bezel pure brushed console silver; tightened compact mobile cutout padding (`px-1` / `gap-[3px]` / `text-[8.5px]`) to eliminate crowding.
  - `src/components/console/PushLever.tsx` (`662` lines): Switched `RUN` / `READY` / `HOLD` pills to `variant="cutout"` (`fastener="rivet"`) and narrowed the bevelled bevel/slot guard to `22 px` (`sm: 26 px`, `~1/3` old width) centered behind the `48×96 px` (`sm: 54×108 px`) master handle so the grip visibly overhangs both sides of the rail (`getTravelPx` updated for `py-[4px]`).
  - `src/components/console/UrbanEvolutionDial.tsx` (`196` lines) & `src/components/TitleScreen.tsx` (`471` lines): Centered dial pills inside `px-3` plate with `gap-3` (`sm: gap-5`) and `124 px` (`sm: 144 px`) lever column for ~17–18 px horizontal margin around `DORMANT`, `ACTIVE`, and `READY`.
  - `src/components/console/LcdTickerInput.tsx` (`228` lines) & `src/components/TitleScreen.tsx`: Widened `TERRAIN SEED` column (`112 px` / `sm: 126 px`) and trimmed `LcdSeedInput` mobile padding/tracking (`px-1 text-[14px] tracking-[0.02em]`) to stop 5th-digit clipping.
- **Queued (`PROJECT_STATE.md`):** **Plan B** (`renderWorldBase.ts` 4-lane cap fix + unified 2-tile Concession Highways with `¼`-tile gravel shoulders & `routeRenderGeometry.ts` bus offsets) logged in Section 3 Active Queue for the next Road System pass.
- **Next:** **Brief #4** (`V1`: pure `src/components/transitions/tunnelRenderer.ts`), pending `"Go"`.

---

## Brief #4 — Phase `V1`: Pure Tunnel Renderer & Square Cutouts (`Beta 1.13.7`)
- **Created / Modified Files:**
  - `src/components/console/ConsolePrimitives.tsx` (`408` lines): Switched `variant="cutout"` inner `#161b22` inset windows (`DORMANT`, `ACTIVE`, `HOLD`, `READY`, `RUN`) to `90°` square edges (`rounded-[1px]`).
  - `src/components/transitions/tunnelRenderer.ts` (`239` lines): Pure deterministic `renderTunnelFrame(ctx, progress, options)` + `computeTunnelResolution` at `120 px` vertical resolution using a 16-colour hybrid palette (soot-brick lower walls, poured concrete upper vault, blue steel arch ribs, true perspective-converging twin running rails + ties + offset third rail, high-speed contrast fade, ordered `4×4` Bayer dithering, smooth straight head-on bore portal, and `0.8s` radial daylight white-out; amber wall lights dropped and curved bore logged to `PROJECT_STATE.md` Future Plans).
  - `src/components/transitions/TunnelPreviewOverlay.tsx` (`126` lines), `src/components/TitleScreen.tsx` (`483` lines), `src/App.tsx` (`896` lines): Added hidden zero-UI developer preview trigger (triple-tap `β1.13.7` or `?previewTunnel=1`) with Play/Pause/Replay/Scrub bar only visible while previewing.
- **Next:** Inspect updated `V1` rails/walls on phone/browser; on `"Go"`, proceed to **Brief #4 `V2`** (`LaunchTunnel.tsx` component + Pan Up / Rush / White-Out / Reveal timeline + tap-to-skip + reduced-motion).

---

## Brief #4 `V1` Tuning & Bottom Console Condensing (`Beta 1.13.7`)
- **Modified Files:**
  - `src/components/console/OperatingModeSwitches.tsx` (`150` lines): Added `14 ms` mechanical click haptic feedback (`triggerSwitchHaptic`) on mode selection.
  - `src/components/console/UrbanEvolutionDial.tsx` (`201` lines): Centered and raised `"URBAN EVOLUTION"` over `DORMANT`/`ACTIVE`, condensed dial vertical height (`62 px` / `70 px`), and relocated `<ConsoleInfoKey>` cleanly into the lower-right corner beside the dial (popover opens upward).
  - `src/components/console/PushLever.tsx` (`662` lines): Condensed track (`188 px` / `210 px`) and handle (`84 px` / `96 px`) vertically, pulling `RUN`/`READY`/`HOLD` slightly closer (`py-6 sm:py-7`).
  - `src/components/TitleScreen.tsx` (`483` lines): Reduced bottom `GunmetalPlate` vertical padding (`py-2 sm:py-2.5`) and increased bottom silver margin (`pb-5 sm:pb-6`) so the main silver plate's bottom corner screws sit comfortably clear of the bezel.
  - `src/components/transitions/tunnelRenderer.ts` (`244` lines): Converged brick courses & dado seam in wall perspective (`yWall = ny / ax`), switched to solid dark ballast (`#101722`) with distinct weathered sleepers (`#2e2926`), and seated an exposed steel third rail (`0.445..0.495`) beside the right running rail visibly capped by a continuous muted dusty-ochre protection board (`#7d6a2e`, `0.495..0.56`).
- **Next:** User verification on phone; **`Brief #4 V2`** (`LaunchTunnel.tsx`), pending `"Go"`.

---

## Brief #4 — Phase `V2`: LaunchTunnel Timeline & Header Stamp Fix (`Beta 1.13.7`)
- **Created / Modified Files:**
  - `src/components/TitleScreen.tsx` (`489` lines): Softened `titleEngravedStyle` text-shadow (`0 1px 0 rgba(255, 255, 255, 0.34)`) to remove the bright white drop-shadow halo; added `isLaunching` prop (`z-[105] pointer-events-none`, downward `500 ms ease-in` console slide + backdrop reveal).
  - `src/components/transitions/LaunchTunnel.tsx` (`268` lines): Implemented full-screen `V2` transition overlay (`0.50s` Pan-Up → `1.65s` Rush → `0.80s` Radial White-Out → `onCovered()` → white hold while `!isGameReady` → `0.40s` Reveal → `onDone()`), time-based `rAF` with `50 ms` frame-gap clamping, `300 ms`-grace tap-to-skip (to smooth white-out), `prefers-reduced-motion` white fade fallback, `try/finally` callback safety, and `6.5s` safety timeout.
  - `src/App.tsx` (`923` lines): Wired `triple-tap β1.13.7` / `?previewTunnel=1` to run the full isolated `LaunchTunnel` sequence (`?previewTunnel=scrub` still opens `TunnelPreviewOverlay`).
- **Next:** Inspect `V2` animation & tap-to-skip on phone; **`Brief #4 V3`** (wire `LaunchTunnel` to the push lever replacing the placeholder `LaunchTransition` white fade), pending `"Go"`.

---

## Brief #4 — Phase `V3`: Lever Integration & Timing Tune (`Beta 1.13.7`)
- **Created / Modified / Deleted Files:**
  - `src/components/transitions/tunnelRenderer.ts` (`244` lines), `src/components/transitions/LaunchTunnel.tsx` (`268` lines), `src/components/transitions/TunnelPreviewOverlay.tsx` (`126` lines), `src/components/TitleScreen.tsx` (`489` lines): Tuned Phase A Pan-Up to `750 ms` (`duration-[750ms] ease-in`) and Phase B Rush to `1750 ms` (`RUSH_END_PROGRESS = 0.686`), maintaining `800 ms` radial white-out and `400 ms` reveal (`7.5s` safety timeout).
  - `src/App.tsx` (`938` lines): Replaced `LaunchTransition` placeholder timers with single-instance `<LaunchTunnel key="mc-launch-tunnel" />` rendered outside the `!gameState`/`gameState` branch so `onCovered()` triggers `handleStartNewCity(opts)` behind pure `#FFFFFF`, waits 2 `requestAnimationFrame` frames for live map canvas paint, and triggers `Phase D` reveal cleanly (`Load City` & `Training Manuals` unchanged).
  - Removed obsolete `src/components/console/LaunchTransition.tsx` and unused `mcFadeToWhite` / `mcFadeFromWhite` keyframes in `src/index.css` (`103` lines).
- **Next:** Verify full lever -> tunnel -> city reveal on phone; ready for **`Brief #4 V4`** polish (if needed), **`Plan B`** (Concession Highway 2-tile + 4-lane cap), or **`Brief #3 G1`**.

---

## Brief #2 Final Tweak — PushLever Release-on-Drag (`Beta 1.13.7`)
- **Modified Files:**
  - `src/components/console/PushLever.tsx` (`664` lines): Removed auto-trigger from `handlePointerMove` so manual knob drags hold at `RUN` (with a `14 ms` `passedRunHapticRef` detent tick at `p >= 0.97`) and fire `triggerRun()` on `handlePointerUp` release via `snapFromRelease`; kept `startHoldAutoDrive` press-and-hold auto-launch intact and clamped `handlePointerCancel` below `0.97` so interrupted gestures do not launch.
- **Status:** **Brief #2** and **Brief #4 (`V1`–`V3`)** closed out cleanly.

---

## Brief #3 — Batch 1: Dark Console Frame & Shared Pieces (`G1`–`G5`, `Beta 1.13.7`)
- **Modified Files:**
  - `src/index.css` (`105` lines), `src/components/console/consoleTokens.ts` (`79` lines), `src/components/console/ConsolePrimitives.tsx` (`598` lines): Added `--mc-amber-text`/`--mc-red-text`, `FROST_LIT_BG`/`FROST_DIM_BG`/`SANDBOX_LIT_BG`/`DARK_KEY_BG`, and exported `ConsolePlate`, `LcdWell`, `HardSwitchKey`, `ConsoleTabPair`, and `SegmentedLedBar`.
  - `src/components/NumericInput.tsx` (`125` lines) & `src/components/CompactStepper.tsx` (`97` lines): Applied `.font-lcd` tabular readouts, recessed `#0b1410` LCD well centers (`#7dff9b`), raised gunmetal `− / +` keys, and a muted-teal `Max` key.
  - `src/components/TopHeader.tsx` (`289` lines): Opaque `ConsolePlate` HUD, Golden Yellow `SANDBOX` badge, `#7dff9b` LCD clock (zero cyan), `SegmentedLedBar` Rep indicator, explicit `-$` negative treasury in red, muted-teal right-side admin key capsule, and opaque ridership popover.
  - `src/components/UtilityDrawer.tsx` (`368` lines): Opaque gunmetal tray with 5 muted-teal utility keys (`Icy Frost Blue` active state, `#ea580c` paused warning, zero `backdrop-blur`) and `44 px` zoom buttons.
  - `src/components/ProjectCornerHud.tsx` (`241` lines): Opaque `ConsolePlate` with mode-colour left border, `$` cost figures omitted in `sandbox`, and collapsed/expanded mobile offset (`max-sm:mt-[46px]`) clearing `UtilityDrawer` + zoom bar.
  - `src/components/BottomNav.tsx` (`63` lines) & `src/App.tsx` (`969` lines): Opaque gunmetal dock with `Icy Frost Blue` active switch, safe-area inset bottom padding, automatic hide while `activeTool !== null`, and opaque gunmetal toast banner.
- **Next:** Inspect phone screenshots of `TopHeader`, `UtilityDrawer`, `ProjectCornerHud`, and `BottomNav`; on `"Go"`, plan & implement **Brief #3 Batch 2** (tunnel geometry/UX, pinch-to-zoom, `BuildNetworkPanel`, `PlacementControls`).

---

## Brief #3 — Batch 1B: Tier 1 Console Silver & 3D Map Control Drum (`Beta 1.13.7`)
- **Modified Files:**
  - `src/index.css` (`117` lines), `src/components/console/consoleTokens.ts` (`92` lines): Added `--mc-hud-silver-*`, `--mc-cherry-*`, `SILVER_PLATE_BG`, `CHERRY_LIT_BG`, `CHERRY_DIM_BG`, and updated `ENGRAVED_ON_SILVER_STYLE`.
  - `src/components/console/ConsolePrimitives.tsx` (`714` lines): Added `surface?: 'gunmetal' | 'silver'` on `ConsolePlate`, `tone?: 'cherry'` on `HardSwitchKey` (warm cherry plastic lit with `#fff1d0` cream text, dark cherry recessed off state), and exported `RockerSwitch` (`role="switch"`, sculpted 3D two-wing paddle with `ON`/`OFF` legends).
  - `src/components/TopHeader.tsx` (`350` lines), `src/components/BottomNav.tsx` (`68` lines), `src/components/ProjectCornerHud.tsx` (`265` lines): Switched Tier 1 persistent HUD plates to `surface="silver"` with dark silver-engraved labels while preserving dark `#0b1410` LCD wells, dark/frost dock keycaps, and Tier 2 gunmetal popovers/expanded cards.
  - `src/components/UtilityDrawer.tsx` (`646` lines): Switched the 5-key utility bar to `surface="silver"` and replaced the Map Layers popover with a compact (`w-[212px]`) Tier 2 gunmetal cluster featuring the `ElevationDrum` 3D ivory scroll wheel (`46×106 px`, `+1, 0, -1, -2, -3` with curved top/bottom shading, drag/tap/wheel/keyboard stepping, amber-lit indicator triangle darkened during `Show All Levels`), stacked compact warm cherry `Show All Levels` & `Show All Stops` switches, compact `Street Names` 3D `RockerSwitch`, and a bottom strip with right-justified two-line `NOW / SHOWING` beside the centered single-word LCD (`All`, `Elevated`, `Surface`, `Shallow`, `Medium`, `Deep`).
- **Next:** Inspect updated Map Controls on phone & confirm surface/elevated heavy-rail station rules; run **Brief #3 Batch 2** on `"Go"`.

---

## Brief #3 — Batch 2 + `0`/`+1` `3×1` Platform Update (`Beta 1.13.7`)
- **Modified Files (`Keep`):**
  - `src/types/game.ts` (`797`), `src/types/specs.ts` (`619`): Expanded `PlatformTier` (`1 | 0 | -1 | -2 | -3`), added optional `StationPlatform.layout` (`'island' | 'side'`), `ActiveTool['edit_station_box'].activeTier`, and `[1]`/`[0]` `STATION_TIER_COSTS`.
  - `src/engine/stations.ts` (`817`), `src/engine/stopPlacement.ts` (`1,074` — watch), `src/engine/render/renderStationsAndDepots.ts` (`449`): Unified `3×1` platform validation across `+1..−3` (Surface `0` no road/water; Elevated `+1` Jenga + allows 1-tile roads while forbidding 2/3-tile roads; auto-cascades `0` removal if disconnected `+1` platforms depend on it; renders `+1`/`0` badges & island/side bars).
  - `src/engine/tracks/trackCurveGeometry.ts` (`990`), `src/engine/tracks/trackCorridorPlanning.ts` (`1,034` — watch): Added `0.25`-tile straight station entry/exit throats (`affixEdgePt`/`throatPt`), abutting short-edge auto-affix when no track exists on the tile, Dubins `t1` arrival-tangent fallback ladder, and endpoint side-wall enforcement on `3×1` platforms across `+1..−3`.
  - `src/hooks/useCanvasInteraction.ts` (`649`), `src/engine/render/renderBuildPreviews.ts` (`684`): Added centered two-finger pinch-to-zoom + midpoint pan, draggable curved corridor anchor pins (2-tile touch clearance + 1-tile station snap), Point-1 dashed exit heading ray + `0.25`-tile throat tick, `hoverTile` suppression during pan/pinch, and removed `8px` canvas radius badges.
  - `src/hooks/tileActions/tileTrackAndStationActions.ts` (`1,566` — flagged `>1,250`), `src/hooks/useFacilityAndProjectHandlers.ts` (`1,400` — flagged `>1,250`), `src/components/StationBoxEditor.tsx` (`1,088` — watch), `src/components/TerminalOverlays.tsx` (`826`): Wired `0`/`+1` `3×1` platforms into build/editor/inspect/demolish actions, added `Centre Island`/`Side Plats` layout toggle, restyled `StationBoxEditor` at `bottom-3` in Tier 2 gunmetal, and omitted `$` figures in `sandbox`.
  - `src/components/SideDrawer.tsx` (`240`), `src/components/panels/BuildNetworkPanel.tsx` (`1,093` — watch), `src/components/PlacementControls.tsx` (`1,349` — flagged `>1,250`), `src/App.tsx` (`971`): Applied opaque Tier 2 gunmetal cards (zero `backdrop-blur`), compacted `BuildNetworkPanel` into `grid-cols-2` mobile grids across all 4 modes + Capital Projects Hub, anchored `PlacementControls` at `bottom-3` with wrapped subtitles and inline build toasts, and suppressed `$` prices in `sandbox`.
- **Observations / Split Queue Note:** `tileTrackAndStationActions.ts` (`1,566`), `useFacilityAndProjectHandlers.ts` (`1,400`), and `PlacementControls.tsx` (`1,349`) crossed `1,250` lines cleanly without regressions; `StationBoxEditor.tsx` (`1,088`), `BuildNetworkPanel.tsx` (`1,093`), `stopPlacement.ts` (`1,074`), and `trackCorridorPlanning.ts` (`1,034`) sit in the `1,000–1,250` watch band for Batch 3/C splits.
- **Verification:** `compile_applet` and `lint_applet` (`tsc --noEmit`) both passed with zero errors.
- **Next:** Inspect updated `0`/`+1` platforms, curved corridor throats/pin-dragging, pinch zoom, and compact build drawer/bar on phone; then choose **`Plan B`** (Concession Highway 2-tile + 4-lane cap) or **`Brief #3 Batch 3`** (Corner `StationBoxEditor` + map overlays) on `"Go"`.

---

## Brief #3 Follow-Up — Curve Solver Fix, Directional Portal Ghost & Target Overlay, Branch Snap & Hold-Slide Drag, and Compact `Done` Bar (`Beta 1.13.7`)
- **Modified Files (`Keep`):**
  - `src/types/game.ts` (`797`): Added optional `ghostX?: number; ghostY?: number;` to `build_portal` and `build_ramp` in `ActiveTool`.
  - `src/engine/tracks/trackCurveGeometry.ts` (`1,092` — flagged `~1,000`) & `src/engine/trackCurves.ts`: Fixed `solveTangentStartToPoint` inverted-arc sign (`ccw = crossZ > 0` and swapped `alphaCenterToP1 ± beta`), softened `throatPt` station outset (`+0.75` → `+0.95` tiles with `fwd > 0.65` guard), and exported `snapCurvedWaypointTile(gameState, rawX, rawY, tier, mode)`.
  - `src/engine/render/renderUtils.ts` (`312`), `src/engine/render/renderTrackLayer.ts` (`2,095` — flagged `>1,250`), & `src/engine/render/renderStationsAndDepots.ts` (`471`): Added `getPortalOverlayGhostTier(opts)` to render target/opposite-tier curved corridors, discrete tracks, and `3×1` station boxes as translucent dashed/ghost overlays (`0.42–0.44` alpha) while placing portals/ramps; upgraded placed portals/ramps with concrete sleeve, sleepers, twin steel rails, `p1` arch, directional yellow chevron (`p1 → p2`), and `+N→M` badge.
  - `src/engine/render/renderBuildPreviews.ts` (`881`): Added Section `12b` curved-track anchor rings (station short ends/abutting tiles `#38bdf8`, matching portals `#fbbf24`, open stubs/tails `#34d399`, trunk nodes at `zoom >= 0.58`) and Section `13f` 2-tile directional `p1 → p2` portal/ramp ghost with solid/dashed tier frames, twin rails, yellow chevron, and tier badges.
  - `src/hooks/useCanvasInteraction.ts` (`709`), `src/hooks/tileActions/tileTrackAndStationActions.ts` (`1,546` — flagged `>1,250`), & `src/hooks/useFacilityAndProjectHandlers.ts` (`1,471` — flagged `>1,250`): Added `rampDirIdx` dependency, `drag_portal` ghost drag/tap positioning, `snapCurvedWaypointTile` snapping on taps & drags, `200 ms` hold-and-slide live placement for curved waypoints (`Pin #2+`), and `handleConfirmPortalGhost` keeping the portal tool active across placements.
  - `src/App.tsx` (`999`) & `src/components/PlacementControls.tsx` (`1,407` — flagged `>1,250`): Spawned centered portal/ramp ghosts with auto-tier switching when hidden, wired `onConfirmPortalGhost`, compacted curved track buttons into one non-wrapping mobile row (`Undo`, `Confirm`, `Done`), added `Confirm` Portal/Ramp + directional subtitle, and switched multi-build/continuous tools from red `Cancel` to neutral dark `Done`.
- **Observations / Split Queue Note:** Existing oversized files touched surgically without auto-split (`trackCurveGeometry.ts` `1,092`, `renderTrackLayer.ts` `2,095`, `tileTrackAndStationActions.ts` `1,546`, `useFacilityAndProjectHandlers.ts` `1,471`, `PlacementControls.tsx` `1,407`).
- **Verification:** `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) both passed with zero errors.
- **Next:** Inspect curved track corridors, portal ghost + opposite-tier translucent overlay, anchor snapping/hold-slide drag, and `Undo`/`Confirm`/`Done` mobile buttons on phone; then pick the next batch (**`Plan B`** Roads, **`Brief #3 Batch 3`** Corner `StationBoxEditor`, or **Governance/Bottom-Nav Console Redesign**) on `"Go"`.
