import React from 'react';
import { AlertTriangle, Link2 } from 'lucide-react';
import { Depot, GameState, TransitRoute, VehicleSpec } from '../../../types/game';
import { computeRouteMetrics, isRouteClosedLoop } from '../../../engine/pathfinding';
import {
  FleetPeriod,
  checkVehicleCompatibilityForRoute,
  getDepotModelAvailability,
  getEffectiveRouteFleetProfile,
  getRouteAllocations,
  getRouteModelTotalAcrossDepots,
} from '../../../engine/fleetMix';
import {
  formatServiceHeadway,
  getServiceHeadwayColorClass,
} from '../../../utils/format';
import { CompactStepper } from '../../CompactStepper';
import { HardSwitchKey } from '../../console/ConsolePrimitives';
import {
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SELECT_CLASS,
  CONSOLE_SUBWELL_CLASS,
} from '../../governance/governanceShared';
import { RouteDraft } from './routeDraft';

interface RouteFleetTableProps {
  draft: RouteDraft;
  draftRoute: TransitRoute;
  previewGameState: GameState;
  metrics: ReturnType<typeof computeRouteMetrics>;
  loopCheck: ReturnType<typeof isRouteClosedLoop>;
  compatibleDepots: Depot[];
  connectedRailDepotIds: Set<string>;
  selectedDepotConnected: boolean;
  sortedVehicles: VehicleSpec[];
  selectedDepot: Depot | null;
  isRailRoute: boolean;
  isNightRoute: boolean;
  nightTargetHw: number;
  savedNonZeroPairs: Set<string>;
  driverByPair: Record<string, 'peak' | 'offPeak'>;
  unlinkedPairs: Set<string>;
  onChangeDivisionId: (divisionId: string | null) => void;
  onAllocationChange: (
    depotId: string,
    specId: string,
    period: FleetPeriod,
    nextQty: number
  ) => void;
  onClearAllFleet: () => void;
}

export const RouteFleetTable: React.FC<RouteFleetTableProps> = ({
  draft,
  draftRoute,
  previewGameState,
  metrics,
  loopCheck,
  compatibleDepots,
  connectedRailDepotIds,
  selectedDepotConnected,
  sortedVehicles,
  selectedDepot,
  isRailRoute,
  isNightRoute,
  nightTargetHw,
  savedNonZeroPairs,
  driverByPair,
  unlinkedPairs,
  onChangeDivisionId,
  onAllocationChange,
  onClearAllFleet,
}) => {
  const peakProfile = getEffectiveRouteFleetProfile(previewGameState, draftRoute, 'peak');
  const offPeakProfile = getEffectiveRouteFleetProfile(previewGameState, draftRoute, 'offPeak');
  const nightProfile = getEffectiveRouteFleetProfile(previewGameState, draftRoute, 'night');

  const allocs = getRouteAllocations(previewGameState, draftRoute);
  const contributingDepots = (() => {
    const byDepot = new Map<
      string,
      { depotId: string; depotName: string; peak: number; offPeak: number; night: number }
    >();
    for (const a of allocs) {
      if (a.peak + a.offPeak + a.night <= 0) continue;
      const dep = previewGameState.depots.find((d) => d.id === a.depotId);
      const prev = byDepot.get(a.depotId);
      if (prev) {
        prev.peak += a.peak;
        prev.offPeak += a.offPeak;
        prev.night += a.night;
      } else {
        byDepot.set(a.depotId, {
          depotId: a.depotId,
          depotName: dep?.name || 'Depot',
          peak: a.peak,
          offPeak: a.offPeak,
          night: a.night,
        });
      }
    }
    return Array.from(byDepot.values());
  })();

  const totalAnyAssigned = allocs.reduce(
    (s, a) => s + a.peak + a.offPeak + a.night,
    0
  );

  return (
    <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2.5`}>
      <div>
        <label
          className="block text-[10px] font-extrabold uppercase tracking-wider mb-1"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Pull Out From Division / Yard
        </label>
        <select
          value={draft.divisionId || ''}
          onChange={(e) => onChangeDivisionId(e.target.value || null)}
          className={`w-full ${CONSOLE_SELECT_CLASS}`}
        >
          <option value="">-- Select Depot / Yard --</option>
          {compatibleDepots.map((d) => {
            const depAvails = sortedVehicles.reduce(
              (acc, v) => {
                const av = getDepotModelAvailability(previewGameState, d.id, v.id);
                acc.peak += av.peakAvail;
                acc.offPeak += av.offPeakAvail;
                acc.night += av.nightAvail;
                return acc;
              },
              { peak: 0, offPeak: 0, night: 0 }
            );
            const connTag = isRailRoute
              ? connectedRailDepotIds.has(d.id)
                ? ' · Linked'
                : ' · Isolated'
              : '';
            const avTag = isNightRoute
              ? `${depAvails.night}N av`
              : `${depAvails.peak}P|${depAvails.offPeak}OP av`;
            return (
              <option key={d.id} value={d.id}>
                {d.name} ({avTag}
                {connTag})
              </option>
            );
          })}
        </select>

        {contributingDepots.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400 mr-0.5">
              Divisions:
            </span>
            {contributingDepots.map((cd) => {
              const activeDiv = cd.depotId === draft.divisionId;
              const tag = isNightRoute
                ? `${cd.night}N`
                : `${cd.peak}P|${cd.offPeak}OP`;
              return (
                <HardSwitchKey
                  key={cd.depotId}
                  compact
                  tone="frost"
                  active={activeDiv}
                  onClick={() => onChangeDivisionId(cd.depotId)}
                  className="!min-h-[26px] !px-2 !py-0.5 !text-[9.5px] font-lcd"
                >
                  {cd.depotName}: {tag}
                </HardSwitchKey>
              );
            })}
          </div>
        )}
      </div>

      {/* 3-Column Assignment Table (or 2-Column for Night) */}
      <div className="rounded-lg border border-zinc-950/95 bg-[#0b1016] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)] overflow-hidden">
        <table className="w-full table-fixed border-collapse">
          <thead>
            <tr className="border-b border-zinc-950 bg-[#18202a] text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              <th className="py-1.5 pl-2 pr-1 text-left font-semibold" aria-label="Vehicle" />
              {isNightRoute ? (
                <th className="w-[108px] py-1.5 px-1 text-center font-bold text-indigo-300">
                  <div>Overnight</div>
                  <div className="text-[9px] font-lcd font-normal text-slate-400 normal-case">
                    Tgt {nightTargetHw}m
                  </div>
                </th>
              ) : (
                <>
                  <th className="w-[82px] py-1.5 px-1 text-center font-bold text-slate-200">
                    <div>Peak</div>
                    <div className="text-[9px] font-lcd font-normal text-slate-400 normal-case">
                      Tgt {draft.peakHeadway}m
                    </div>
                  </th>
                  <th className="w-[82px] py-1.5 px-1 text-center font-bold text-slate-200">
                    <div>Off-Peak</div>
                    <div className="text-[9px] font-lcd font-normal text-slate-400 normal-case">
                      Tgt {draft.offPeakHeadway}m
                    </div>
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {/* Dynamic Service Headways */}
            <tr className="border-b border-zinc-900 bg-[#0d1412]/70">
              <td className="py-2 pl-2 pr-1 align-middle">
                <div className="text-[11px] font-bold text-slate-200 leading-tight">
                  Service Headway
                </div>
                <div className="text-[9px] text-slate-400 leading-tight">
                  Actual spacing
                </div>
              </td>
              {isNightRoute ? (
                <td className="py-2 px-1 text-center align-middle tabular-nums">
                  <div
                    className={`font-lcd text-[13px] font-extrabold leading-tight ${getServiceHeadwayColorClass(
                      metrics.nightServiceHeadwayMin,
                      nightTargetHw,
                      metrics.nightFleetCount,
                      metrics.reqNight
                    )}`}
                  >
                    {formatServiceHeadway(metrics.nightServiceHeadwayMin)}
                  </div>
                  <div className="text-[9px] font-lcd text-slate-400 leading-tight">
                    {metrics.nightFleetCount}/{metrics.reqNight} veh
                  </div>
                </td>
              ) : (
                <>
                  <td className="py-2 px-1 text-center align-middle tabular-nums">
                    <div
                      className={`font-lcd text-[13px] font-extrabold leading-tight ${getServiceHeadwayColorClass(
                        metrics.peakServiceHeadwayMin,
                        draft.peakHeadway,
                        metrics.peakFleetCount,
                        metrics.reqPeak
                      )}`}
                    >
                      {formatServiceHeadway(metrics.peakServiceHeadwayMin)}
                    </div>
                    <div className="text-[9px] font-lcd text-slate-400 leading-tight">
                      {metrics.peakFleetCount}/{metrics.reqPeak} veh
                    </div>
                  </td>
                  <td className="py-2 px-1 text-center align-middle tabular-nums">
                    <div
                      className={`font-lcd text-[13px] font-extrabold leading-tight ${getServiceHeadwayColorClass(
                        metrics.offPeakServiceHeadwayMin,
                        draft.offPeakHeadway,
                        metrics.offPeakFleetCount,
                        metrics.reqOffPeak
                      )}`}
                    >
                      {formatServiceHeadway(metrics.offPeakServiceHeadwayMin)}
                    </div>
                    <div className="text-[9px] font-lcd text-slate-400 leading-tight">
                      {metrics.offPeakFleetCount}/{metrics.reqOffPeak} veh
                    </div>
                  </td>
                </>
              )}
            </tr>

            {/* Sorted Vehicle Models */}
            {sortedVehicles.map((vSpec) => {
              const compat = checkVehicleCompatibilityForRoute(
                previewGameState,
                draftRoute,
                vSpec.id
              );
              const avail = selectedDepot
                ? getDepotModelAvailability(previewGameState, selectedDepot.id, vSpec.id)
                : null;

              const selectedEntry = selectedDepot
                ? allocs.find(
                    (a) => a.depotId === selectedDepot.id && a.specId === vSpec.id
                  )
                : undefined;

              const depotPeak = selectedEntry?.peak || 0;
              const depotOffPeak = selectedEntry?.offPeak || 0;
              const depotNight = selectedEntry?.night || 0;

              const totalPeak = getRouteModelTotalAcrossDepots(
                previewGameState,
                draftRoute,
                vSpec.id,
                'peak'
              );
              const totalOffPeak = getRouteModelTotalAcrossDepots(
                previewGameState,
                draftRoute,
                vSpec.id,
                'offPeak'
              );
              const totalNight = getRouteModelTotalAcrossDepots(
                previewGameState,
                draftRoute,
                vSpec.id,
                'night'
              );

              const maxPeak = avail ? depotPeak + avail.peakAvail : 0;
              const maxOffPeak = avail ? depotOffPeak + avail.offPeakAvail : 0;
              const maxNight = avail ? depotNight + avail.nightAvail : 0;

              const canEditRow = Boolean(
                selectedDepot &&
                  loopCheck?.closed &&
                  selectedDepotConnected &&
                  compat.compatible
              );

              const pairKey = selectedDepot ? `${selectedDepot.id}::${vSpec.id}` : '';
              const isAllDayLinked = Boolean(
                selectedDepot &&
                  !isNightRoute &&
                  !savedNonZeroPairs.has(pairKey) &&
                  !unlinkedPairs.has(pairKey) &&
                  driverByPair[pairKey] &&
                  (depotPeak > 0 || depotOffPeak > 0)
              );

              return (
                <tr
                  key={vSpec.id}
                  className="border-b last:border-b-0 border-zinc-900/90"
                >
                  <td className="py-2 pl-2 pr-1 align-middle">
                    <div className="text-[11px] font-bold text-white leading-tight break-words">
                      {vSpec.shortName || vSpec.name}
                    </div>
                    <div className="text-[9.5px] text-slate-400 leading-tight tabular-nums mt-0.5">
                      {vSpec.cap} cap
                      {avail && (
                        <>
                          {' · '}
                          <span
                            className={
                              (isNightRoute
                                ? avail.nightAvail
                                : avail.peakAvail + avail.offPeakAvail) > 0
                                ? 'font-lcd text-[#7dff9b] font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {isNightRoute
                              ? `Av ${avail.nightAvail}`
                              : `Av ${avail.peakAvail}|${avail.offPeakAvail}`}
                          </span>
                        </>
                      )}
                    </div>
                    {isAllDayLinked && (
                      <div className="inline-flex items-center gap-0.5 mt-0.5 text-[8.5px] font-bold uppercase tracking-wide text-sky-400">
                        <Link2 className="w-2.5 h-2.5" />
                        <span>All-day link</span>
                      </div>
                    )}
                    {!compat.compatible && (
                      <div
                        className="text-[9px] text-rose-400 leading-tight mt-0.5"
                        title={compat.reason}
                      >
                        Incompatible
                      </div>
                    )}
                  </td>

                  {isNightRoute ? (
                    <td className="py-1.5 px-1 text-center align-middle">
                      <div className="flex flex-col items-center gap-0.5">
                        <CompactStepper
                          value={depotNight}
                          min={0}
                          max={maxNight}
                          disabled={!canEditRow}
                          ariaLabel={`${vSpec.shortName || vSpec.name} Overnight`}
                          inputWidthClass="w-[26px]"
                          onChange={(next) => {
                            if (!selectedDepot) return;
                            onAllocationChange(selectedDepot.id, vSpec.id, 'night', next);
                          }}
                        />
                        <div
                          className={`text-[9.5px] font-lcd tabular-nums leading-tight ${
                            totalNight > depotNight
                              ? 'text-sky-300 font-bold'
                              : 'text-slate-500'
                          }`}
                        >
                          All: {totalNight}
                        </div>
                      </div>
                    </td>
                  ) : (
                    <>
                      <td className="py-1.5 px-1 text-center align-middle">
                        <div className="flex flex-col items-center gap-0.5">
                          <CompactStepper
                            value={depotPeak}
                            min={0}
                            max={maxPeak}
                            disabled={!canEditRow}
                            ariaLabel={`${vSpec.shortName || vSpec.name} Peak`}
                            inputWidthClass="w-[26px]"
                            onChange={(next) => {
                              if (!selectedDepot) return;
                              onAllocationChange(selectedDepot.id, vSpec.id, 'peak', next);
                            }}
                          />
                          <div
                            className={`text-[9.5px] font-lcd tabular-nums leading-tight ${
                              totalPeak > depotPeak
                                ? 'text-sky-300 font-bold'
                                : 'text-slate-500'
                            }`}
                          >
                            All: {totalPeak}
                          </div>
                        </div>
                      </td>

                      <td className="py-1.5 px-1 text-center align-middle">
                        <div className="flex flex-col items-center gap-0.5">
                          <CompactStepper
                            value={depotOffPeak}
                            min={0}
                            max={maxOffPeak}
                            disabled={!canEditRow}
                            ariaLabel={`${vSpec.shortName || vSpec.name} Off-Peak`}
                            inputWidthClass="w-[26px]"
                            onChange={(next) => {
                              if (!selectedDepot) return;
                              onAllocationChange(selectedDepot.id, vSpec.id, 'offPeak', next);
                            }}
                          />
                          <div
                            className={`text-[9.5px] font-lcd tabular-nums leading-tight ${
                              totalOffPeak > depotOffPeak
                                ? 'text-sky-300 font-bold'
                                : 'text-slate-500'
                            }`}
                          >
                            All: {totalOffPeak}
                          </div>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer Capacity & Quick Clear */}
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
        <div className="font-lcd tabular-nums">
          {isNightRoute ? (
            nightProfile && nightProfile.count > 0 ? (
              <span>
                Avg Cap:{' '}
                <strong className="text-[#7dff9b]">
                  {Math.round(nightProfile.avgCap)}
                </strong>{' '}
                pax
              </span>
            ) : (
              <span>No vehicles assigned</span>
            )
          ) : (peakProfile && peakProfile.count > 0) ||
            (offPeakProfile && offPeakProfile.count > 0) ? (
            <span>
              Avg Cap:{' '}
              <strong className="text-[#7dff9b]">
                {peakProfile && peakProfile.count > 0
                  ? Math.round(peakProfile.avgCap)
                  : '—'}
              </strong>
              P |{' '}
              <strong className="text-[#7dff9b]">
                {offPeakProfile && offPeakProfile.count > 0
                  ? Math.round(offPeakProfile.avgCap)
                  : '—'}
              </strong>
              OP
            </span>
          ) : (
            <span>No vehicles assigned</span>
          )}
        </div>
        {totalAnyAssigned > 0 && (
          <HardSwitchKey
            compact
            tone="cherry"
            onClick={onClearAllFleet}
            className="!min-h-[26px] !px-2 !py-0.5 !text-[10px]"
          >
            Clear All
          </HardSwitchKey>
        )}
      </div>

      {!loopCheck?.closed && (
        <div className="p-2 rounded-lg bg-[#1f1407] border border-amber-500/50 text-[11px] text-amber-200 font-semibold">
          {loopCheck?.reason}
        </div>
      )}
      {isRailRoute && connectedRailDepotIds.size === 0 && (
        <div className="p-2 rounded-lg bg-[#1f1407] border border-amber-500/50 text-[11px] text-amber-200 font-semibold flex items-start gap-2 leading-snug">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Warning: No rail depot is connected to this section of track. This route will not be able to enter service until trains can reach this area!
          </span>
        </div>
      )}
      {isRailRoute &&
        connectedRailDepotIds.size > 0 &&
        draft.divisionId &&
        !selectedDepotConnected && (
          <div className="p-2 rounded-lg bg-[#1f1407] border border-amber-500/50 text-[11px] text-amber-200 font-semibold flex items-start gap-2 leading-snug">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Selected yard cannot reach this isolated track section. Pick a Linked depot above or link tracks.
            </span>
          </div>
        )}
    </div>
  );
};
