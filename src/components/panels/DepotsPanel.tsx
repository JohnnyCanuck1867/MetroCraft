import React, { useState } from 'react';
import {
  DEPOT_MATRIX_ROWS,
  DEPOT_SPECS,
  GameState,
  RouteFleetAllocation,
} from '../../types/game';
import { getDivisionStats } from '../../engine/simulation';
import { getDepotReachableRailCoordSet } from '../../engine/railConnectivity';
import {
  getDepotModelAvailability,
  getRouteAllocations,
  getSortedVehicleSpecsForMode,
} from '../../engine/fleetMix';
import { MapPin } from 'lucide-react';
import { CompactStepper } from '../CompactStepper';
import { HardSwitchKey } from '../console/ConsolePrimitives';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
} from '../governance/governanceShared';

interface DepotsPanelProps {
  gameState: GameState;
  focusedDivisionId: string | null;
  onFocusDivision: (depotId: string | null) => void;
  onSpawnDepotGhost: (specId: string) => void;
  onRenameDepot: (depotId: string, name: string) => void;
  onLocateDepot: (x: number, y: number) => void;
  onBuyVehicles: (depotId: string, specId: string, qty: number) => void;
  onSellVehicle: (depotId: string, specId: string) => void;
}

function formatAllocationTag(isNight: boolean, peak: number, offPeak: number, night: number): string {
  if (isNight) return `${night}N`;
  if (peak === offPeak) return `${peak}P/OP`;
  return `${peak}P/${offPeak}OP`;
}

export const DepotsPanel: React.FC<DepotsPanelProps> = ({
  gameState,
  focusedDivisionId,
  onFocusDivision,
  onSpawnDepotGhost,
  onRenameDepot,
  onLocateDepot,
  onBuyVehicles,
  onSellVehicle,
}) => {
  // Per-vehicle-model purchase quantity stepper state (defaults to 1)
  const [buyQuantities, setBuyQuantities] = useState<Record<string, number>>({});

  const getQty = (key: string, maxCap = 999) =>
    Math.max(1, Math.min(maxCap, buyQuantities[key] ?? 1));
  const setQty = (key: string, next: number, maxCap = 999) => {
    const clamped = Math.max(1, Math.min(maxCap, Number.isFinite(next) ? Math.floor(next) : 1));
    setBuyQuantities((prev) => ({ ...prev, [key]: clamped }));
  };

  return (
    <div className="space-y-4">
      {/* 4×3 Depot Overview Placement Matrix */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Place New Facility (Drag onto Non-Road Parcel)
        </div>
        <div className="space-y-1.5">
          {DEPOT_MATRIX_ROWS.map((row) => (
            <div
              key={row.category}
              className="grid grid-cols-[88px_1fr_1fr_1fr] gap-1.5 items-stretch"
            >
              <div className="px-2 py-1.5 rounded-lg bg-[#0d1218] border border-zinc-950/90 shadow-[inset_0_1px_4px_rgba(0,0,0,0.75)] flex flex-col justify-center">
                <div className="text-xs font-extrabold text-white leading-tight">{row.title}</div>
                <div className="text-[10px] font-semibold text-slate-400 leading-tight">
                  {row.subtitle}
                </div>
              </div>

              {row.ids.map((specId) => {
                const spec = DEPOT_SPECS[specId];
                return (
                  <HardSwitchKey
                    key={specId}
                    compact
                    tone="frost"
                    onClick={() => onSpawnDepotGhost(specId)}
                    className="!min-h-[46px] !px-1.5 !py-1.5 flex-col !gap-0.5 text-center"
                  >
                    <span className="text-xs font-extrabold leading-tight">
                      {spec.sizeLabel}
                    </span>
                    <span className="text-[10px] font-lcd text-[#7dff9b] leading-tight tabular-nums">
                      {spec.cap}·${spec.cost}M
                    </span>
                  </HardSwitchKey>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Built Depots / Carhouses / Yards & Rolling Stock Roster */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Active Facilities ({gameState.depots.length})
        </div>

        {gameState.depots.length === 0 ? (
          <div
            className={`${CONSOLE_SUBWELL_CLASS} p-4 border-dashed border-slate-700/75 text-xs text-slate-400 text-center`}
          >
            Select a Sml / Med / Lrg facility above to position your first depot or yard.
          </div>
        ) : (
          gameState.depots.map((depot) => {
            const stats = getDivisionStats(depot);
            const isExpanded = focusedDivisionId === depot.id;
            const compatibleModels = getSortedVehicleSpecsForMode(stats.spec.category);
            const isRailDepot = stats.spec.category !== 'bus';
            const reachableRailCount = isRailDepot
              ? getDepotReachableRailCoordSet(gameState, depot, stats.spec.category).size
              : 0;

            // Gather per-route commitment totals from this depot across Peak / Off-Peak / Night
            const depotRouteAllocTotals = new Map<
              string,
              { isNight: boolean; peak: number; offPeak: number; night: number }
            >();
            for (const rt of gameState.routes) {
              const allocs = getRouteAllocations(gameState, rt).filter(
                (a) => a.depotId === depot.id
              );
              if (allocs.length === 0) continue;
              const sumPeak = allocs.reduce((s, a) => s + a.peak, 0);
              const sumOff = allocs.reduce((s, a) => s + a.offPeak, 0);
              const sumNight = allocs.reduce((s, a) => s + a.night, 0);
              if (sumPeak + sumOff + sumNight > 0) {
                depotRouteAllocTotals.set(rt.id, {
                  isNight: rt.serviceType === 'Night',
                  peak: sumPeak,
                  offPeak: sumOff,
                  night: sumNight,
                });
              }
            }

            return (
              <div
                key={depot.id}
                className={`rounded-xl border transition overflow-hidden ${
                  isExpanded
                    ? 'bg-[#12171e] border-sky-400/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_12px_rgba(56,189,248,0.16)]'
                    : 'bg-[#10151c] border-zinc-950/90 shadow-[inset_0_1px_4px_rgba(0,0,0,0.65)]'
                }`}
              >
                <div className="p-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusDivision(isExpanded ? null : depot.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-extrabold text-white truncate">
                      {depot.name}
                      {depot.isBlueprint ? ' (Blueprint)' : ''}
                    </div>
                    <div className="mt-0.5 text-[11px] font-lcd text-slate-400 tabular-nums">
                      Spaces {stats.usedSlots}/{stats.maxSlots} ·{' '}
                      <span className="text-[#7dff9b]">{stats.readyCount} Idle</span> ·{' '}
                      <span className="text-sky-300">{stats.inServiceCount} Running</span>
                      {stats.servicingCount > 0 && (
                        <>
                          {' '}
                          · <span className="text-amber-400">{stats.servicingCount} Svc</span>
                        </>
                      )}
                    </div>
                    {depotRouteAllocTotals.size > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-bold uppercase text-slate-400 mr-0.5">
                          Serving:
                        </span>
                        {Array.from(depotRouteAllocTotals.entries()).map(([rid, counts]) => {
                          const rt = gameState.routes.find((r) => r.id === rid);
                          if (!rt) return null;
                          return (
                            <span
                              key={rid}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white border border-black/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                              style={{ backgroundColor: rt.color }}
                              title={`${rt.num}${rt.branchLetter} ${rt.name}`}
                            >
                              <span>
                                #{rt.num}
                                {rt.branchLetter}
                              </span>
                              <span className="opacity-90">
                                {formatAllocationTag(
                                  counts.isNight,
                                  counts.peak,
                                  counts.offPeak,
                                  counts.night
                                )}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {isRailDepot && (
                      <div
                        className={`mt-0.5 text-[10px] font-semibold ${
                          reachableRailCount > 0 ? 'text-[#7dff9b]' : 'text-amber-400'
                        }`}
                      >
                        {reachableRailCount > 0
                          ? `Track Linked (${reachableRailCount} reachable tiles)`
                          : 'Isolated — extend compatible rail track inside depot parcel to dispatch vehicles'}
                      </div>
                    )}
                  </button>

                  <HardSwitchKey
                    tone="dark"
                    compact
                    onClick={() => onLocateDepot(depot.x, depot.y)}
                    className="min-w-[36px] min-h-[36px] !px-2 shrink-0 text-sky-300"
                    title="Centre Map on Facility"
                    aria-label="Centre Map on Facility"
                  >
                    <MapPin className="w-4 h-4" />
                  </HardSwitchKey>
                </div>

                {isExpanded && (
                  <div className="px-3 pb-3 pt-2.5 border-t border-zinc-900 space-y-3 bg-[#0e1319]">
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0">
                        Name
                      </label>
                      <input
                        type="text"
                        value={depot.name}
                        maxLength={36}
                        onChange={(e) => onRenameDepot(depot.id, e.target.value)}
                        className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] text-xs font-bold text-[#e2f7ea] focus:outline-none focus:border-emerald-400/70"
                      />
                    </div>

                    <div className="space-y-2">
                      {compatibleModels.map((vSpec) => {
                        const qtyKey = `${depot.id}:${vSpec.id}`;
                        const maxInputCap = Math.max(
                          99,
                          Math.ceil(stats.maxSlots / Math.max(0.25, vSpec.slots))
                        );
                        const maxFitSlots = Math.max(
                          0,
                          Math.floor((stats.maxSlots - stats.usedSlots + 0.001) / vSpec.slots)
                        );
                        const qty = getQty(qtyKey, maxInputCap);
                        const modelUnits = depot.vehicles.filter((v) => v.specId === vSpec.id);
                        const avail = getDepotModelAvailability(gameState, depot.id, vSpec.id);
                        const activeCount = modelUnits.filter((v) => v.status === 'in_service').length;

                        const modelAllocBadges: {
                          routeId: string;
                          num: string;
                          branchLetter: string;
                          name: string;
                          color: string;
                          isNight: boolean;
                          alloc: RouteFleetAllocation;
                        }[] = [];
                        for (const rt of gameState.routes) {
                          const match = getRouteAllocations(gameState, rt).find(
                            (a) => a.depotId === depot.id && a.specId === vSpec.id
                          );
                          if (match && match.peak + match.offPeak + match.night > 0) {
                            modelAllocBadges.push({
                              routeId: rt.id,
                              num: rt.num,
                              branchLetter: rt.branchLetter,
                              name: rt.name,
                              color: rt.color,
                              isNight: rt.serviceType === 'Night',
                              alloc: match,
                            });
                          }
                        }

                        return (
                          <div
                            key={vSpec.id}
                            className="p-2.5 rounded-xl bg-[#141a22] border border-zinc-950/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-white leading-snug">
                                  {vSpec.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {vSpec.byline} · {vSpec.cap} cap · {vSpec.slots} sp.
                                  {vSpec.minCurveRadiusM ? ` · ≥${vSpec.minCurveRadiusM}m R` : ''}
                                </div>
                                <div className="text-[10px] font-lcd text-amber-300 mt-0.5 tabular-nums">
                                  Op: ${vSpec.opCostPer100Km}/100km · Cap: ${vSpec.cost}M
                                </div>
                              </div>
                              <div className="flex flex-wrap justify-end gap-1 shrink-0 tabular-nums">
                                <span className="px-1.5 py-0.5 rounded bg-[#0b1016] border border-zinc-900 text-[10px] font-lcd font-bold text-slate-200">
                                  Own {avail.owned}
                                </span>
                                {avail.owned > 0 && (
                                  <>
                                    <span
                                      className="px-1.5 py-0.5 rounded bg-[#0b1812] border border-emerald-900/70 text-[10px] font-lcd font-bold text-[#7dff9b]"
                                      title="Available in Peak hours"
                                    >
                                      {avail.peakAvail}P Av
                                    </span>
                                    <span
                                      className="px-1.5 py-0.5 rounded bg-[#0b161a] border border-teal-900/70 text-[10px] font-lcd font-bold text-teal-300"
                                      title="Available in Off-Peak hours"
                                    >
                                      {avail.offPeakAvail}OP Av
                                    </span>
                                    {activeCount > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#0c1824] border border-sky-900/70 text-[10px] font-lcd font-bold text-sky-300">
                                        {activeCount} Run
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {modelAllocBadges.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-semibold text-slate-400 mr-0.5">
                                  Assigned:
                                </span>
                                {modelAllocBadges.map((b) => (
                                  <span
                                    key={b.routeId}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white border border-black/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                                    style={{ backgroundColor: b.color }}
                                    title={`${b.num}${b.branchLetter} ${b.name}`}
                                  >
                                    <span>
                                      #{b.num}
                                      {b.branchLetter}
                                    </span>
                                    <span className="opacity-90">
                                      {formatAllocationTag(
                                        b.isNight,
                                        b.alloc.peak,
                                        b.alloc.offPeak,
                                        b.alloc.night
                                      )}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Compact Stepper [−][qty][+][Max] + Buy + Sell + Pending Space Check */}
                            {(() => {
                              const pendingSpaces = +(qty * vSpec.slots).toFixed(2);
                              const projectedUsed = +(stats.usedSlots + pendingSpaces).toFixed(2);
                              const remainingAfter = +(stats.maxSlots - projectedUsed).toFixed(2);
                              const overCap = remainingAfter < -0.001;
                              const isRedSpace = overCap || remainingAfter <= 0.5;
                              const isAmberSpace =
                                !isRedSpace && projectedUsed / Math.max(1, stats.maxSlots) > 0.8;
                              const freeNow = Math.max(
                                0,
                                +(stats.maxSlots - stats.usedSlots).toFixed(2)
                              );
                              return (
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <CompactStepper
                                      value={qty}
                                      min={1}
                                      max={maxInputCap}
                                      onChange={(nextVal) => setQty(qtyKey, nextVal, maxInputCap)}
                                      ariaLabel={`${vSpec.shortName || vSpec.name} purchase quantity`}
                                      inputWidthClass="w-8"
                                      canIncrease={qty < maxInputCap}
                                      canDecrease={qty > 1}
                                      maxButtonLabel="Max"
                                      onMaxClick={
                                        maxFitSlots >= 1
                                          ? () => setQty(qtyKey, maxFitSlots, maxInputCap)
                                          : undefined
                                      }
                                    />

                                    <div className="flex items-center gap-1.5">
                                      <HardSwitchKey
                                        compact
                                        tone={overCap ? 'cherry' : 'emerald'}
                                        active={!overCap}
                                        disabled={overCap}
                                        onClick={() => onBuyVehicles(depot.id, vSpec.id, qty)}
                                        className="!min-h-[28px] !px-2.5 tabular-nums"
                                      >
                                        {overCap
                                          ? `Full (${freeNow} sp. free)`
                                          : `+ Buy ($${(vSpec.cost * qty).toFixed(2)}M)`}
                                      </HardSwitchKey>
                                      <HardSwitchKey
                                        compact
                                        tone="cherry"
                                        disabled={avail.sellable <= 0}
                                        onClick={() => onSellVehicle(depot.id, vSpec.id)}
                                        className="!min-h-[28px] !px-2"
                                        title={
                                          avail.sellable > 0
                                            ? `Sell 1 Uncommitted Vehicle (60% Salvage · ${avail.sellable} sellable)`
                                            : 'Committed to Peak, Off-Peak, or Overnight route allocations'
                                        }
                                      >
                                        Sell
                                      </HardSwitchKey>
                                    </div>
                                  </div>
                                  <div
                                    className={`text-[10px] font-lcd tabular-nums leading-tight ${
                                      isRedSpace
                                        ? 'text-rose-400 font-bold'
                                        : isAmberSpace
                                          ? 'text-amber-300 font-semibold'
                                          : 'text-slate-400'
                                    }`}
                                  >
                                    {overCap
                                      ? `Needs ${pendingSpaces} sp. · only ${freeNow} sp. free`
                                      : `Uses +${pendingSpaces} sp. → ${projectedUsed}/${stats.maxSlots} (${remainingAfter} sp. left)`}
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
