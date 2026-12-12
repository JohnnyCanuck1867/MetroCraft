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
    <div
      className={`p-3 rounded-xl bg-slate-950/85 border space-y-3 ${
        isDirty ? 'border-amber-500/65' : 'border-slate-700/80'
      }`}
    >
      {/* Unsaved Switch / Exit Confirmation Banner */}
      {(pendingSwitchRouteId || pendingExitConfirm) && isDirty && (
        <div className="p-2.5 rounded-lg bg-amber-950/80 border border-amber-500/60 space-y-2">
          <div className="text-[11px] font-bold text-amber-200">
            Save changes to Route #{draft.num}
            {selectedRoute.branchLetter} before{' '}
            {pendingSwitchRouteId ? 'switching routes' : 'closing'}?
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onConfirmSaveAndContinue}
              className="min-h-[30px] px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save &amp; Continue</span>
            </button>
            <button
              type="button"
              onClick={onDiscardAndExit}
              className="min-h-[30px] px-2.5 rounded-md bg-rose-900/80 hover:bg-rose-800 border border-rose-500/40 text-[11px] font-bold text-rose-100"
            >
              Exit Without Saving
            </button>
            <button
              type="button"
              onClick={onCancelPendingConfirm}
              className="min-h-[30px] px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <input
            type="text"
            value={draft.num}
            maxLength={5}
            onChange={(e) => onUpdateDraft({ num: e.target.value })}
            aria-label="Route Number"
            className="w-14 min-h-[34px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono font-black text-white text-center"
          />
          <input
            type="text"
            value={draft.name}
            maxLength={34}
            onChange={(e) => onUpdateDraft({ name: e.target.value })}
            aria-label="Route Name"
            className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
          />
        </div>

        {selectedRoute.path.length > 0 && (
          <button
            type="button"
            onClick={() => onLocateTile(selectedRoute.path[0].x, selectedRoute.path[0].y)}
            className="min-w-[34px] min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 flex items-center justify-center shrink-0"
            title="Locate Route on Map"
          >
            <MapPin className="w-4 h-4" />
          </button>
        )}
      </div>

      {(selectedRoute.paused || selectedRoute.cityMandatePaused) && (
        <div className="p-2.5 rounded-lg bg-amber-950/75 border border-amber-500/50 space-y-2">
          <div className="text-[11px] font-bold text-amber-200 leading-snug">
            {selectedRoute.cityMandateReason ||
              `Service suspended by City of ${gameState.cityName} mandate during construction.`}
          </div>
          {onReopenMandatedRoute && (
            <button
              type="button"
              onClick={() => onReopenMandatedRoute(selectedRoute.id)}
              className="w-full min-h-[32px] px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white transition"
            >
              Verify Routing &amp; Reopen Service
            </button>
          )}
        </div>
      )}

      {/* Metrics Strip */}
      <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
        <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Length</div>
          <div className="text-[11px] font-mono font-bold text-white">
            {formatDistanceKm(metrics.oneWayKm, units)}
          </div>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Round trip</div>
          <div className="text-[11px] font-mono font-bold text-white">
            {formatDurationHMM(metrics.roundTripMin)}
          </div>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">
            {isNightRoute ? 'Req Night' : 'Req P|OP'}
          </div>
          <div className="text-[11px] font-mono font-bold text-amber-300">
            {isNightRoute
              ? metrics.reqNight
              : `${metrics.reqPeak}|${metrics.reqOffPeak}`}
          </div>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Load</div>
          <div className="text-[11px] font-mono font-bold text-emerald-300">
            {selectedRoute.lastLoadFactor || 0}%
          </div>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[9.5px] text-slate-400">Est. Rev/d</div>
          <div className="text-[11px] font-mono font-bold text-emerald-400">
            ${Math.round(estDailyRev).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Interactive 24-Hour Route Ridership Curve */}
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

      {/* Color Swatches + Custom Color Picker + Modality Default */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Route Color
          </span>
          {draft.color.toLowerCase() !== defaultModalityColor.toLowerCase() && (
            <button
              type="button"
              onClick={() => onUpdateDraft({ color: defaultModalityColor })}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 flex items-center gap-1"
              title="Reset to modality default colour"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Use Default</span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ROUTE_PALETTE.slice(0, 10).map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => onUpdateDraft({ color: col })}
              className={`w-6 h-6 rounded-md border ${
                draft.color === col ? 'border-white scale-110' : 'border-white/20'
              }`}
              style={{ backgroundColor: col }}
              aria-label={`Color ${col}`}
            />
          ))}
          <input
            type="color"
            value={draft.color}
            onChange={(e) => onUpdateDraft({ color: e.target.value })}
            className="w-7 h-6 rounded bg-transparent border border-slate-600 cursor-pointer"
            title="Custom Color Wheel"
          />
        </div>
      </div>

      {/* Target Headways (calculates Req Fleet) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Target Headways
          </span>
          {onOpenScheduleOverview && (
            <button
              type="button"
              onClick={onOpenScheduleOverview}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1"
            >
              <CalendarClock className="w-3 h-3" />
              <span>Schedule (Wk/Sat/Sun)</span>
            </button>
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
                  <span className="font-mono text-indigo-300">{nightTargetHw} min</span>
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
                <span className="font-mono text-sky-300">{draft.peakHeadway} min</span>
              </div>
              <input
                type="range"
                min={2}
                max={30}
                value={draft.peakHeadway}
                onChange={(e) =>
                  onUpdateDraft({ peakHeadway: Number(e.target.value) })
                }
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Off-Peak Target</span>
                <span className="font-mono text-sky-300">{draft.offPeakHeadway} min</span>
              </div>
              <input
                type="range"
                min={4}
                max={60}
                value={draft.offPeakHeadway}
                onChange={(e) =>
                  onUpdateDraft({ offPeakHeadway: Number(e.target.value) })
                }
                className="w-full accent-sky-500"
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
        <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Service Pattern
              </span>
              <span className="text-[10px] text-slate-400">
                Policy spacing:{' '}
                <strong className="font-mono text-sky-300">
                  {formatSpacingM(activePolicyMin, units)}–{formatSpacingM(activePolicyMax, units)}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onRegenerateStops(selectedRoute.id)}
              className="min-h-[30px] px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Regenerate Stops</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['Local', 'Express', 'Night'] as RouteServiceType[]).map((svc) => (
              <button
                key={svc}
                type="button"
                onClick={() => onServiceTypeChange(svc)}
                className={`min-h-[34px] px-2 rounded-md border text-[11px] font-bold transition ${
                  draft.serviceType === svc
                    ? svc === 'Express'
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : svc === 'Night'
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'bg-rose-600 border-rose-400 text-white'
                    : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {svc === 'Local' ? 'Local' : svc === 'Express' ? 'Express' : 'Overnight'}
              </button>
            ))}
          </div>
          {draft.serviceType === 'Local' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!loopCheck?.closed}
                  onClick={() => onCopyAsExpress(selectedRoute.id)}
                  title={
                    !loopCheck?.closed
                      ? 'Close and finalize the Local route loop first'
                      : 'Create an Express overlay service along this Local corridor'
                  }
                  className="w-full min-h-[34px] px-2.5 rounded-md bg-emerald-950/75 hover:bg-emerald-900/90 disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed border border-emerald-500/45 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 transition"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Express Service</span>
                </button>
                <button
                  type="button"
                  disabled={!loopCheck?.closed}
                  onClick={() => onCopyAsOvernight(selectedRoute.id)}
                  title={
                    !loopCheck?.closed
                      ? 'Close and finalize the Local route loop first'
                      : 'Create an Overnight service along this Local corridor'
                  }
                  className="w-full min-h-[34px] px-2.5 rounded-md bg-indigo-950/75 hover:bg-indigo-900/90 disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed border border-indigo-500/45 text-xs font-bold text-indigo-200 flex items-center justify-center gap-1.5 transition"
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Overnight Service</span>
                </button>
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
        <button
          type="button"
          onClick={() => onToggleShowStops(selectedRoute.id)}
          className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold ${
            highlightRouteStopsId === selectedRoute.id
              ? 'bg-amber-600 border-amber-400 text-white'
              : 'bg-slate-900 border-slate-700 text-slate-300'
          }`}
        >
          Show Stops ({selectedRoute.stops.length})
        </button>
        <button
          type="button"
          onClick={() => onStartPlaceStops(selectedRoute.id)}
          className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300"
        >
          Add / Sweep Stops
        </button>
        {selectedRoute.mode !== 'bus' && (
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={draft.atc}
              onChange={(e) => onUpdateDraft({ atc: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>ATC</span>
          </label>
        )}
      </div>

      {/* In-Window Confirmation Bar (Save / Revert / Exit Without Saving) */}
      <div
        className={`p-2 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 ${
          isDirty
            ? 'bg-amber-950/35 border-amber-500/50'
            : 'bg-slate-900/70 border-slate-800'
        }`}
      >
        <button
          type="button"
          disabled={!isDirty}
          onClick={onCommitDraft}
          className="flex-1 min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center justify-center gap-1.5 transition"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Save Changes</span>
        </button>
        <button
          type="button"
          disabled={!isDirty}
          onClick={onRevertDraft}
          className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
          title="Revert to last saved changes"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Revert</span>
        </button>
        {isDirty && (
          <button
            type="button"
            onClick={onExitWithoutSaving}
            className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200"
            title="Discard changes and close without saving"
          >
            Exit
          </button>
        )}
      </div>

      {/* Branching & Delete */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
        {!selectedRoute.parentId ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetBranchModePicker((v) => !v)}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-purple-300 flex items-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Create Branch</span>
            </button>
            {branchModePicker && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onSetBranchModePicker(false);
                    onStartBranchRoute(selectedRoute.id, true);
                  }}
                  className="min-h-[34px] px-2 rounded-md bg-purple-700 hover:bg-purple-600 text-[11px] font-bold text-white"
                >
                  Keep Start
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetBranchModePicker(false);
                    onStartBranchRoute(selectedRoute.id, false);
                  }}
                  className="min-h-[34px] px-2 rounded-md bg-purple-700 hover:bg-purple-600 text-[11px] font-bold text-white"
                >
                  Keep End
                </button>
              </>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-purple-300 font-semibold">
            Branch {selectedRoute.branchLetter} of Trunk #{selectedRoute.num}
          </span>
        )}

        <button
          type="button"
          onClick={() => onDeleteRoute(selectedRoute.id)}
          className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/30 text-xs font-bold text-rose-300 flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};
