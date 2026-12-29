import React from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  GitBranch,
  MapPin,
  Moon,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  Depot,
  GameState,
  ROUTE_PALETTE,
  RouteServiceType,
  TransitRoute,
  VehicleSpec,
} from '../../../types/game';
import { computeRouteMetrics, isRouteClosedLoop } from '../../../engine/pathfinding';
import { ensureRouteSchedule, formatHourClock } from '../../../engine/schedule';
import { FleetPeriod } from '../../../engine/fleetMix';
import {
  formatDistanceKm,
  formatSpacingM,
  getDefaultColorForRoute,
} from '../../../utils/format';
import { RidershipChart } from '../../RidershipChart';
import {
  ConsoleInfoKey,
  ConsolePlate,
  HardSwitchKey,
  LcdWell,
  RockerSwitch,
} from '../../console/ConsolePrimitives';
import {
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
} from '../../governance/governanceShared';
import { RouteDraft, formatDurationHMM } from './routeDraft';
import { RouteFleetTable } from './RouteFleetTable';

interface RouteInspectorProps {
  gameState: GameState;
  previewGameState: GameState;
  selectedRoute: TransitRoute;
  draft: RouteDraft;
  draftRoute: TransitRoute;
  metrics: ReturnType<typeof computeRouteMetrics>;
  loopCheck: ReturnType<typeof isRouteClosedLoop>;
  isDirty: boolean;
  highlightRouteStopsId: string | null;
  compatibleDepots: Depot[];
  connectedRailDepotIds: Set<string>;
  selectedDepotConnected: boolean;
  sortedVehicles: VehicleSpec[];
  selectedDepot: Depot | null;
  savedNonZeroPairs: Set<string>;
  driverByPair: Record<string, 'peak' | 'offPeak'>;
  unlinkedPairs: Set<string>;
  pendingSwitchRouteId: string | null;
  pendingExitConfirm: boolean;
  branchModePicker: boolean;
  onSetBranchModePicker: React.Dispatch<React.SetStateAction<boolean>>;
  onUpdateDraft: (patch: Partial<RouteDraft>) => void;
  onAllocationChange: (
    depotId: string,
    specId: string,
    period: FleetPeriod,
    nextQty: number
  ) => void;
  onClearAllFleet: () => void;
  onServiceTypeChange: (nextSvc: RouteServiceType) => void;
  onCommitDraft: () => void;
  onRevertDraft: () => void;
  onDiscardAndExit: () => void;
  onConfirmSaveAndContinue: () => void;
  onCancelPendingConfirm: () => void;
  onExitWithoutSaving: () => void;
  onStartBranchRoute: (trunkId: string, keepStart: boolean) => void;
  onCopyAsExpress: (routeId: string) => void;
  onCopyAsOvernight: (routeId: string) => void;
  onToggleShowStops: (routeId: string) => void;
  onStartPlaceStops: (routeId: string) => void;
  onRegenerateStops: (routeId: string) => void;
  onDeleteRoute: (routeId: string) => void;
  onLocateTile: (x: number, y: number) => void;
  onOpenScheduleOverview?: () => void;
  onReopenMandatedRoute?: (routeId: string) => void;
}

export const RouteInspector: React.FC<RouteInspectorProps> = ({
  gameState,
  previewGameState,
  selectedRoute,
  draft,
  draftRoute,
  metrics,
  loopCheck,
  isDirty,
  highlightRouteStopsId,
  compatibleDepots,
  connectedRailDepotIds,
  selectedDepotConnected,
  sortedVehicles,
  selectedDepot,
  savedNonZeroPairs,
  driverByPair,
  unlinkedPairs,
  pendingSwitchRouteId,
  pendingExitConfirm,
  branchModePicker,
  onSetBranchModePicker,
  onUpdateDraft,
  onAllocationChange,
  onClearAllFleet,
  onServiceTypeChange,
  onCommitDraft,
  onRevertDraft,
  onDiscardAndExit,
  onConfirmSaveAndContinue,
  onCancelPendingConfirm,
  onExitWithoutSaving,
  onStartBranchRoute,
  onCopyAsExpress,
  onCopyAsOvernight,
  onToggleShowStops,
  onStartPlaceStops,
  onRegenerateStops,
  onDeleteRoute,
  onLocateTile,
  onOpenScheduleOverview,
  onReopenMandatedRoute,
}) => {
  const [showAtcInfo, setShowAtcInfo] = React.useState(false);
  const isRailRoute = draftRoute.mode !== 'bus';
  const isNightRoute = draftRoute.serviceType === 'Night';
  const units = gameState.settings?.units || 'metric';
  const activePolicyMin =
    draftRoute.serviceType === 'Express'
      ? gameState.expressMinStopSpacingM ?? 700
      : gameState.minStopSpacingM ?? 400;
  const activePolicyMax =
    draftRoute.serviceType === 'Express'
      ? gameState.expressMaxStopSpacingM ?? 1600
      : gameState.maxStopSpacingM ?? 765;
  const defaultModalityColor = getDefaultColorForRoute(
    gameState.settings,
    draftRoute.mode,
    draftRoute.serviceType || 'Local'
  );
  const nightTargetHw = draftRoute.nightHeadway ?? gameState.defaultNightHeadway ?? 30;
  const estDailyRev =
    selectedRoute.lastDailyRev ??
    ((selectedRoute.dailyRevToday ?? 0) > 0
      ? selectedRoute.dailyRevToday!
      : (selectedRoute.lastHourlyRev || 0) * 16);

  return (
    <ConsolePlate
      surface="gunmetal"
      className={`p-3 space-y-3 transition-colors ${
        isDirty
          ? '!border-amber-500/75 shadow-[0_6px_18px_rgba(245,158,11,0.16),inset_0_1px_0_var(--mc-gunmetal-bevel)]'
          : ''
      }`}
    >
      {/* Unsaved Switch / Exit Confirmation Banner */}
      {(pendingSwitchRouteId || pendingExitConfirm) && isDirty && (
        <div className="p-2.5 rounded-lg bg-[#1f1407] border border-amber-500/65 shadow-[inset_0_2px_5px_rgba(0,0,0,0.65)] space-y-2">
          <div className="text-[11px] font-bold text-amber-200">
            Save changes to Route #{draft.num}
            {selectedRoute.branchLetter} before{' '}
            {pendingSwitchRouteId ? 'switching routes' : 'closing'}?
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <HardSwitchKey
              compact
              tone="emerald"
              active
              onClick={onConfirmSaveAndContinue}
              className="!min-h-[30px] !px-2.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save &amp; Continue</span>
            </HardSwitchKey>
            <HardSwitchKey
              compact
              tone="cherry"
              active
              onClick={onDiscardAndExit}
              className="!min-h-[30px] !px-2.5"
            >
              Exit Without Saving
            </HardSwitchKey>
            <HardSwitchKey
              compact
              tone="dark"
              onClick={onCancelPendingConfirm}
              className="!min-h-[30px] !px-2.5"
            >
              Cancel
            </HardSwitchKey>
          </div>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <input
            type="text"
            value={draft.num}
            maxLength={5}
            onChange={(e) => onUpdateDraft({ num: e.target.value })}
            aria-label="Route Number"
            className="w-14 min-h-[34px] px-2 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] text-xs font-lcd font-black text-[#7dff9b] text-center focus:outline-none focus:border-emerald-400/70"
          />
          <input
            type="text"
            value={draft.name}
            maxLength={34}
            onChange={(e) => onUpdateDraft({ name: e.target.value })}
            aria-label="Route Name"
            className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] text-xs font-bold text-[#e2f7ea] focus:outline-none focus:border-emerald-400/70"
          />
        </div>

        {selectedRoute.path.length > 0 && (
          <HardSwitchKey
            tone="dark"
            compact
            onClick={() => onLocateTile(selectedRoute.path[0].x, selectedRoute.path[0].y)}
            className="min-w-[34px] min-h-[34px] !px-2 shrink-0 text-sky-300"
            title="Locate Route on Map"
            aria-label="Locate Route on Map"
          >
            <MapPin className="w-4 h-4" />
          </HardSwitchKey>
        )}
      </div>

      {(selectedRoute.paused || selectedRoute.cityMandatePaused) && (
        <div className="p-2.5 rounded-lg bg-[#1f1407] border border-amber-500/55 shadow-[inset_0_2px_5px_rgba(0,0,0,0.65)] space-y-2">
          <div className="text-[11px] font-bold text-amber-200 leading-snug">
            {selectedRoute.cityMandateReason ||
              `Service suspended by City of ${gameState.cityName} mandate during construction.`}
          </div>
          {onReopenMandatedRoute && (
            <HardSwitchKey
              compact
              tone="emerald"
              active
              onClick={() => onReopenMandatedRoute(selectedRoute.id)}
              className="w-full"
            >
              Verify Routing &amp; Reopen Service
            </HardSwitchKey>
          )}
        </div>
      )}

      {/* Metrics Strip */}
      <div className="p-1.5 rounded-lg bg-[#0d1218] border border-zinc-950/90 shadow-[inset_0_2px_5px_rgba(0,0,0,0.8)] grid grid-cols-5 gap-1 text-center tabular-nums">
        <LcdWell tone="neutral" className="p-1.5">
          <div className="text-[9px] text-slate-400 uppercase font-sans">Length</div>
          <div className="text-[11px] font-bold">
            {formatDistanceKm(metrics.oneWayKm, units)}
          </div>
        </LcdWell>
        <LcdWell tone="neutral" className="p-1.5">
          <div className="text-[9px] text-slate-400 uppercase font-sans">Round trip</div>
          <div className="text-[11px] font-bold">
            {formatDurationHMM(metrics.roundTripMin)}
          </div>
        </LcdWell>
        <LcdWell tone="amber" className="p-1.5">
          <div className="text-[9px] text-slate-400 uppercase font-sans">
            {isNightRoute ? 'Req Night' : 'Req P|OP'}
          </div>
          <div className="text-[11px] font-bold">
            {isNightRoute
              ? metrics.reqNight
              : `${metrics.reqPeak}|${metrics.reqOffPeak}`}
          </div>
        </LcdWell>
        <LcdWell tone="green" className="p-1.5">
          <div className="text-[9px] text-slate-400 uppercase font-sans">Load</div>
          <div className="text-[11px] font-bold">
            {selectedRoute.lastLoadFactor || 0}%
          </div>
        </LcdWell>
        <LcdWell tone="green" className="p-1.5">
          <div className="text-[9px] text-slate-400 uppercase font-sans">Est. Rev/d</div>
          <div className="text-[11px] font-bold">
            ${Math.round(estDailyRev).toLocaleString()}
          </div>
        </LcdWell>
      </div>

      {/* Interactive 24-Hour Route Ridership Curve */}
      <div className={CONSOLE_SUBWELL_CLASS}>
        <RidershipChart
          today={selectedRoute.hourlyPaxToday || []}
          yesterday={selectedRoute.hourlyPaxYesterday || []}
          serviceDayStartHour={gameState.serviceDayStartHour ?? 5.5}
          currentHour={gameState.hour}
          clockFormat={gameState.settings?.clockFormat}
          title={`24h Route Ridership (${(
            selectedRoute.lastDailyPax ?? Math.round(selectedRoute.dailyPaxToday || 0)
          ).toLocaleString()} pax/d)`}
          accentColor={draft.color}
          height={94}
        />
      </div>

      {/* Color Swatches + Custom Color Picker + Modality Default */}
      <div className={CONSOLE_SUBWELL_CLASS}>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span
            className="text-[10px] font-extrabold uppercase tracking-wider"
            style={CONSOLE_SECTION_HEADER_STYLE}
          >
            Route Color
          </span>
          {draft.color.toLowerCase() !== defaultModalityColor.toLowerCase() && (
            <HardSwitchKey
              compact
              tone="dark"
              onClick={() => onUpdateDraft({ color: defaultModalityColor })}
              className="!min-h-[24px] !px-2 !py-0.5 !text-[10px]"
              title="Reset to modality default colour"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Use Default</span>
            </HardSwitchKey>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ROUTE_PALETTE.slice(0, 10).map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => onUpdateDraft({ color: col })}
              className={`w-6 h-6 rounded-md border transition cursor-pointer ${
                draft.color === col
                  ? 'border-white scale-110 shadow-[0_0_8px_rgba(255,255,255,0.4)]'
                  : 'border-black/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
              }`}
              style={{ backgroundColor: col }}
              aria-label={`Colour ${col}`}
            />
          ))}
          <input
            type="color"
            value={draft.color}
            onChange={(e) => onUpdateDraft({ color: e.target.value })}
            className="w-7 h-6 rounded bg-[#0b1016] border border-zinc-700 cursor-pointer"
            title="Custom Colour Wheel"
          />
        </div>
      </div>

      {/* Target Headways (calculates Req Fleet) */}
      <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[10px] font-extrabold uppercase tracking-wider"
            style={CONSOLE_SECTION_HEADER_STYLE}
          >
            Target Headways
          </span>
          {onOpenScheduleOverview && (
            <HardSwitchKey
              compact
              tone="frost"
              onClick={onOpenScheduleOverview}
              className="!min-h-[26px] !px-2 !py-0.5 !text-[10px]"
            >
              <CalendarClock className="w-3 h-3" />
              <span>Schedule (Wk/Sat/Sun)</span>
            </HardSwitchKey>
          )}
        </div>
        {isNightRoute ? (
          (() => {
            const sched = ensureRouteSchedule(draftRoute, gameState).weekday;
            const clockFmt = gameState.settings?.clockFormat || '24h';
            const winLabel = `${formatHourClock(
              sched.nightStartHour ?? gameState.serviceDayEndHour ?? 1.5,
              clockFmt
            )}–${formatHourClock(
              sched.nightEndHour ?? gameState.serviceDayStartHour ?? 5.5,
              clockFmt
            )}`;
            return (
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                  <span>Overnight Target ({winLabel})</span>
                  <span className="font-lcd text-indigo-300">{nightTargetHw} min</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={60}
                  step={5}
                  value={nightTargetHw}
                  onChange={(e) =>
                    onUpdateDraft({ nightHeadway: Number(e.target.value) })
                  }
                  className="w-full accent-indigo-400"
                />
              </div>
            );
          })()
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Peak Target</span>
                <span className="font-lcd text-[#7dff9b]">{draft.peakHeadway} min</span>
              </div>
              <input
                type="range"
                min={2}
                max={30}
                value={draft.peakHeadway}
                onChange={(e) =>
                  onUpdateDraft({ peakHeadway: Number(e.target.value) })
                }
                className="w-full accent-sky-400"
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Off-Peak Target</span>
                <span className="font-lcd text-[#7dff9b]">{draft.offPeakHeadway} min</span>
              </div>
              <input
                type="range"
                min={4}
                max={60}
                value={draft.offPeakHeadway}
                onChange={(e) =>
                  onUpdateDraft({ offPeakHeadway: Number(e.target.value) })
                }
                className="w-full accent-sky-400"
              />
            </div>
          </div>
        )}
      </div>

      {/* Fleet Assignment Table & Multi-Division Selector */}
      <RouteFleetTable
        draft={draft}
        draftRoute={draftRoute}
        previewGameState={previewGameState}
        metrics={metrics}
        loopCheck={loopCheck}
        compatibleDepots={compatibleDepots}
        connectedRailDepotIds={connectedRailDepotIds}
        selectedDepotConnected={selectedDepotConnected}
        sortedVehicles={sortedVehicles}
        selectedDepot={selectedDepot}
        isRailRoute={isRailRoute}
        isNightRoute={isNightRoute}
        nightTargetHw={nightTargetHw}
        savedNonZeroPairs={savedNonZeroPairs}
        driverByPair={driverByPair}
        unlinkedPairs={unlinkedPairs}
        onChangeDivisionId={(divisionId) => onUpdateDraft({ divisionId })}
        onAllocationChange={onAllocationChange}
        onClearAllFleet={onClearAllFleet}
      />

      {/* Service Pattern (Policy-Driven Stop Spacing) */}
      {(selectedRoute.mode === 'bus' || selectedRoute.mode === 'streetcar') && (
        <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <span
                className="text-[10px] font-extrabold uppercase tracking-wider block"
                style={CONSOLE_SECTION_HEADER_STYLE}
              >
                Service Pattern
              </span>
              <span className="text-[10px] text-slate-400">
                Policy spacing:{' '}
                <strong className="font-lcd text-[#7dff9b]">
                  {formatSpacingM(activePolicyMin, units)}–{formatSpacingM(activePolicyMax, units)}
                </strong>
              </span>
            </div>
            <HardSwitchKey
              compact
              tone="frost"
              onClick={() => onRegenerateStops(selectedRoute.id)}
              className="!min-h-[30px] !px-2.5 !text-[10px]"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Regenerate Stops</span>
            </HardSwitchKey>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['Local', 'Express', 'Night'] as RouteServiceType[]).map((svc) => (
              <HardSwitchKey
                key={svc}
                compact
                tone={svc === 'Express' ? 'emerald' : svc === 'Local' ? 'cherry' : 'frost'}
                active={draft.serviceType === svc}
                onClick={() => onServiceTypeChange(svc)}
                className="!min-h-[34px]"
              >
                {svc === 'Local' ? 'Local' : svc === 'Express' ? 'Express' : 'Overnight'}
              </HardSwitchKey>
            ))}
          </div>
          {draft.serviceType === 'Local' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <HardSwitchKey
                  compact
                  tone="emerald"
                  disabled={!loopCheck?.closed}
                  onClick={() => onCopyAsExpress(selectedRoute.id)}
                  title={
                    !loopCheck?.closed
                      ? 'Close and finalize the Local route loop first'
                      : 'Create an Express overlay service along this Local corridor'
                  }
                  className="w-full !min-h-[34px]"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Express Service</span>
                </HardSwitchKey>
                <HardSwitchKey
                  compact
                  tone="frost"
                  disabled={!loopCheck?.closed}
                  onClick={() => onCopyAsOvernight(selectedRoute.id)}
                  title={
                    !loopCheck?.closed
                      ? 'Close and finalize the Local route loop first'
                      : 'Create an Overnight service along this Local corridor'
                  }
                  className="w-full !min-h-[34px]"
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Overnight Service</span>
                </HardSwitchKey>
              </div>
              {!loopCheck?.closed && (
                <div className="text-[10px] text-slate-400">
                  Close route loop to unlock Express &amp; Overnight service creation.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stop Controls & Service Flags */}
      <div className="flex flex-wrap items-center gap-2">
        <HardSwitchKey
          compact
          tone="amber"
          active={highlightRouteStopsId === selectedRoute.id}
          onClick={() => onToggleShowStops(selectedRoute.id)}
          className="!min-h-[36px] !px-2.5"
        >
          Show Stops ({selectedRoute.stops.length})
        </HardSwitchKey>
        <HardSwitchKey
          compact
          tone="frost"
          onClick={() => onStartPlaceStops(selectedRoute.id)}
          className="!min-h-[36px] !px-2.5"
        >
          Edit Stops
        </HardSwitchKey>
        {selectedRoute.mode !== 'bus' && (
          <div className="ml-auto flex items-center gap-1.5 pl-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              ATC
            </span>
            <ConsoleInfoKey
              open={showAtcInfo}
              onClick={() => setShowAtcInfo((v) => !v)}
              ariaLabel="Automatic Train Control info"
              className="!min-w-[30px] !min-h-[30px] -my-1 -mx-1"
            />
            <RockerSwitch
              compact
              checked={draft.atc}
              onToggle={() => onUpdateDraft({ atc: !draft.atc })}
              ariaLabel="Automatic Train Control"
              onLabel="ON"
              offLabel="OFF"
            />
          </div>
        )}
      </div>

      {selectedRoute.mode !== 'bus' && showAtcInfo && (
        <div className="rounded-lg border border-sky-400/35 bg-[#0e1b29] px-3 py-2 text-[11px] leading-snug text-slate-200 shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]">
          <div className="font-extrabold text-sky-200 mb-0.5">
            Automatic Train Control (ATC)
          </div>
          <p className="text-slate-300">
            Replaces fixed block signals with computer-spaced trains. Raises corridor capacity
            from <strong>26 to 40 trips/hr</strong> and keeps trains moving much faster through
            busy junctions and heavy headways.
          </p>
        </div>
      )}

      {/* In-Window Confirmation Bar (Save / Revert / Exit Without Saving) */}
      <div
        className={`p-2 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 ${
          isDirty
            ? 'bg-[#1f1407] border-amber-500/55 shadow-[inset_0_2px_5px_rgba(0,0,0,0.65)]'
            : 'bg-[#0d1218] border-zinc-950/90 shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)]'
        }`}
      >
        <HardSwitchKey
          compact
          tone="emerald"
          active={isDirty}
          disabled={!isDirty}
          onClick={onCommitDraft}
          className="flex-1 !min-h-[36px]"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Save Changes</span>
        </HardSwitchKey>
        <HardSwitchKey
          compact
          tone="dark"
          disabled={!isDirty}
          onClick={onRevertDraft}
          className="!min-h-[36px] !px-2.5"
          title="Revert to last saved changes"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Revert</span>
        </HardSwitchKey>
        {isDirty && (
          <HardSwitchKey
            compact
            tone="cherry"
            active
            onClick={onExitWithoutSaving}
            className="!min-h-[36px] !px-2.5"
            title="Discard changes and close without saving"
          >
            Exit
          </HardSwitchKey>
        )}
      </div>

      {/* Branching & Delete */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-900">
        {!selectedRoute.parentId ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <HardSwitchKey
              compact
              tone="frost"
              active={branchModePicker}
              onClick={() => onSetBranchModePicker((v) => !v)}
              className="!min-h-[34px] !px-2.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Create Branch</span>
            </HardSwitchKey>
            {branchModePicker && (
              <>
                <HardSwitchKey
                  compact
                  tone="frost"
                  active
                  onClick={() => {
                    onSetBranchModePicker(false);
                    onStartBranchRoute(selectedRoute.id, true);
                  }}
                  className="!min-h-[34px] !px-2"
                >
                  Keep Start
                </HardSwitchKey>
                <HardSwitchKey
                  compact
                  tone="frost"
                  active
                  onClick={() => {
                    onSetBranchModePicker(false);
                    onStartBranchRoute(selectedRoute.id, false);
                  }}
                  className="!min-h-[34px] !px-2"
                >
                  Keep End
                </HardSwitchKey>
              </>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-sky-300 font-semibold">
            Branch {selectedRoute.branchLetter} of Trunk #{selectedRoute.num}
          </span>
        )}

        <HardSwitchKey
          compact
          tone="cherry"
          onClick={() => onDeleteRoute(selectedRoute.id)}
          className="!min-h-[34px] !px-2.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </HardSwitchKey>
      </div>
    </ConsolePlate>
  );
};
