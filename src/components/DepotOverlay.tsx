import React, { useState } from 'react';
import {
  DEFAULT_ROUTE_COLORS,
  DEPOT_SPECS,
  GameState,
} from '../types/game';
import { getDivisionStats } from '../engine/simulation';
import { getDepotReachableRailCoordSet } from '../engine/railConnectivity';
import {
  getDepotModelAvailability,
  getRouteAllocations,
  getSortedVehicleSpecsForMode,
} from '../engine/fleetMix';
import { isLightHexColor } from '../utils/format';
import { CompactStepper } from './CompactStepper';
import { ConsolePlate, HardSwitchKey, LcdWell } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';
import { CONSOLE_SUBWELL_CLASS } from './governance/governanceShared';
import { InlineFacilityRename } from './InlineFacilityRename';

export interface DepotOverlayData {
  depotId: string;
  clientX: number;
  clientY: number;
}

interface DepotOverlayProps {
  popover: DepotOverlayData | null;
  gameState: GameState;
  onClose: () => void;
  onRenameDepot: (depotId: string, name: string) => void;
  onBuyVehicles: (depotId: string, specId: string, qty: number) => void;
  onSellVehicle: (depotId: string, specId: string) => void;
  onSelectRoute: (routeId: string) => void;
  onOpenDepotsPanel: (depotId: string) => void;
}

type DepotModeKey = 'bus' | 'streetcar' | 'lrt' | 'subway';

function formatAllocTag(isNight: boolean, peak: number, offPeak: number, night: number): string {
  if (isNight) return `${night}N`;
  if (peak === offPeak) return `${peak}P/OP`;
  return `${peak}P/${offPeak}OP`;
}

const DepotModeGlyph: React.FC<{ mode: DepotModeKey; color: string }> = ({ mode, color }) => {
  if (mode === 'bus') {
    return (
      <svg viewBox="0 0 16 16" className="w-4 h-4 shrink-0" aria-hidden="true">
        <rect x="2" y="3" width="12" height="9" rx="1.5" fill={color} />
        <rect x="3.5" y="4.8" width="9" height="3.6" rx="0.6" fill="currentColor" opacity="0.28" />
        <circle cx="4.8" cy="12.8" r="1.4" fill={color} />
        <circle cx="11.2" cy="12.8" r="1.4" fill={color} />
      </svg>
    );
  }
  if (mode === 'streetcar') {
    return (
      <svg viewBox="0 0 16 16" className="w-4 h-4 shrink-0" aria-hidden="true">
        <path
          d="M5 1.8 L8 3.8 L11 1.8"
          stroke={color}
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <rect x="2.2" y="4.2" width="11.6" height="8" rx="1.5" fill={color} />
        <rect x="3.8" y="5.7" width="8.4" height="3" rx="0.6" fill="currentColor" opacity="0.28" />
        <circle cx="5" cy="13.2" r="1.2" fill={color} />
        <circle cx="11" cy="13.2" r="1.2" fill={color} />
      </svg>
    );
  }
  if (mode === 'lrt') {
    return (
      <svg viewBox="0 0 16 16" className="w-4 h-4 shrink-0" aria-hidden="true">
        <path d="M2 5 H11.2 L14 11 H2 Z" fill={color} />
        <rect x="3.4" y="6.4" width="3.5" height="2.6" rx="0.5" fill="currentColor" opacity="0.28" />
        <rect x="7.8" y="6.4" width="3" height="2.6" rx="0.5" fill="currentColor" opacity="0.28" />
        <rect x="2" y="12" width="12" height="1.4" rx="0.6" fill={color} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path d="M2.2 13 V8.2 A5.8 5.8 0 0 1 13.8 8.2 V13 Z" fill={color} />
      <rect x="4.5" y="5.4" width="7" height="5.6" rx="1.2" fill="currentColor" opacity="0.28" />
      <rect x="5.4" y="6.6" width="5.2" height="2.2" rx="0.4" fill={color} />
    </svg>
  );
};

export const DepotOverlay: React.FC<DepotOverlayProps> = ({
  popover,
  gameState,
  onClose,
  onRenameDepot,
  onBuyVehicles,
  onSellVehicle,
  onSelectRoute,
  onOpenDepotsPanel,
}) => {
  const [buyQuantities, setBuyQuantities] = useState<Record<string, number>>({});

  if (!popover) return null;
  const depot = gameState.depots.find((d) => d.id === popover.depotId);
  if (!depot) return null;

  const isSandbox = gameState.gameMode === 'sandbox';
  const stats = getDivisionStats(depot);
  const cat = stats.spec.category;
  const depotMode: DepotModeKey =
    cat === 'bus' || depot.specId.startsWith('bus')
      ? 'bus'
      : cat === 'streetcar' || depot.specId.startsWith('sc')
      ? 'streetcar'
      : cat === 'lrt' || depot.specId.startsWith('lrt')
      ? 'lrt'
      : 'subway';

  const routeCols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  const modeColor =
    depotMode === 'bus'
      ? routeCols.busLocal
      : depotMode === 'streetcar'
      ? routeCols.streetcar
      : depotMode === 'lrt'
      ? routeCols.lrt
      : routeCols.subway;
  const headerInk = isLightHexColor(modeColor) ? '#0f172a' : '#f8fafc';
  const modeLabel =
    depotMode === 'bus'
      ? 'Bus Division'
      : depotMode === 'streetcar'
      ? 'Streetcar Carhouse'
      : depotMode === 'lrt'
      ? 'LRT Yard'
      : 'Subway Yard';

  const isRailDepot = depotMode !== 'bus';
  const reachableRailCount = isRailDepot
    ? getDepotReachableRailCoordSet(gameState, depot, stats.spec.category).size
    : 0;

  // Assigned routes served from this depot
  const assignedRoutes: {
    id: string;
    num: string;
    branchLetter: string;
    name: string;
    color: string;
    tag: string;
  }[] = [];
  for (const rt of gameState.routes) {
    const allocs = getRouteAllocations(gameState, rt).filter((a) => a.depotId === depot.id);
    if (allocs.length === 0) continue;
    const sumPeak = allocs.reduce((s, a) => s + a.peak, 0);
    const sumOff = allocs.reduce((s, a) => s + a.offPeak, 0);
    const sumNight = allocs.reduce((s, a) => s + a.night, 0);
    if (sumPeak + sumOff + sumNight > 0) {
      assignedRoutes.push({
        id: rt.id,
        num: rt.num,
        branchLetter: rt.branchLetter,
        name: rt.name,
        color: rt.color,
        tag: formatAllocTag(rt.serviceType === 'Night', sumPeak, sumOff, sumNight),
      });
    }
  }

  const compatibleModels = getSortedVehicleSpecsForMode(stats.spec.category);
  const spec = DEPOT_SPECS[depot.specId];

  const getQty = (key: string, maxCap = 999) =>
    Math.max(1, Math.min(maxCap, buyQuantities[key] ?? 1));
  const setQty = (key: string, next: number, maxCap = 999) => {
    const clamped = Math.max(1, Math.min(maxCap, Number.isFinite(next) ? Math.floor(next) : 1));
    setBuyQuantities((prev) => ({ ...prev, [key]: clamped }));
  };

  return (
    <div
      style={{
        left: Math.min(window.innerWidth - 332, Math.max(12, popover.clientX + 12)),
        top: Math.min(window.innerHeight - 480, Math.max(72, popover.clientY - 18)),
      }}
      className="fixed z-40 w-[320px]"
    >
      <ConsolePlate
        surface="gunmetal"
        className="max-h-[82vh] flex flex-col overflow-hidden"
        style={{ borderColor: modeColor, borderWidth: 2 }}
      >
        {/* Glossy enamel header bar matching mode colour */}
        <div
          className="px-3 py-2 border-b border-zinc-950/90 flex items-center justify-between gap-2 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
          style={{ backgroundColor: modeColor, color: headerInk }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div
              className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
              style={{
                backgroundColor: isLightHexColor(modeColor)
                  ? 'rgba(15,23,42,0.14)'
                  : 'rgba(15,23,42,0.34)',
                color: headerInk,
              }}
            >
              <DepotModeGlyph mode={depotMode} color={headerInk} />
            </div>
            <div className="min-w-0 flex-1">
              <InlineFacilityRename
                entityKey={depot.id}
                value={depot.name}
                ariaLabel="Rename Depot"
                onSave={(nextName) => onRenameDepot(depot.id, nextName)}
                titleClassName="text-xs font-extrabold truncate"
                buttonClassName="p-1 rounded-md opacity-80 hover:opacity-100 hover:bg-black/15 transition shrink-0 cursor-pointer"
              />
              <div className="text-[10px] font-bold opacity-85 truncate">
                {modeLabel} · {spec?.sizeLabel || `${depot.w}×${depot.h}`}
                {depot.isBlueprint ? ' · Blueprint' : ''}
              </div>
            </div>
          </div>
          <HardSwitchKey
            compact
            tone="dark"
            onClick={onClose}
            className="min-h-[28px] w-7 px-0 shrink-0"
            aria-label="Close Depot Popover"
          >
            ×
          </HardSwitchKey>
        </div>

        <div className="p-2.5 space-y-2 overflow-y-auto flex-1 min-h-0">
          {/* Fleet Capacity & Usage LCD Wells */}
          <div className="grid grid-cols-3 gap-1.5">
            <LcdWell tone="neutral" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">Spaces</div>
              <div className="text-[11px] font-bold text-white tabular-nums">
                {stats.usedSlots}/{stats.maxSlots}
              </div>
            </LcdWell>
            <LcdWell tone="green" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">Idle</div>
              <div className="text-[11px] font-bold tabular-nums">{stats.readyCount}</div>
            </LcdWell>
            <LcdWell tone="neutral" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">Running</div>
              <div className="text-[11px] font-bold text-sky-300 tabular-nums">
                {stats.inServiceCount}
                {stats.servicingCount > 0 ? ` · ${stats.servicingCount}s` : ''}
              </div>
            </LcdWell>
          </div>

          {isRailDepot && (
            <div
              className={`px-2 py-1 rounded-md border text-[10px] font-semibold ${
                reachableRailCount > 0
                  ? 'bg-[#0b1812] border-emerald-900/70 text-[#7dff9b]'
                  : 'bg-[#1c1309] border-amber-800/70 text-amber-300'
              }`}
            >
              {reachableRailCount > 0
                ? `Track linked (${reachableRailCount} reachable tiles)`
                : 'Isolated — extend compatible track inside parcel to dispatch'}
            </div>
          )}

          {/* Assigned Routes */}
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Assigned Routes ({assignedRoutes.length})
            </div>
            {assignedRoutes.length === 0 ? (
              <div className="text-[10.5px] text-slate-400">
                No vehicles from this facility are assigned to routes yet.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {assignedRoutes.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => onSelectRoute(rt.id)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white border border-black/40 hover:brightness-110 transition cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                    style={{ backgroundColor: rt.color }}
                    title={`Open #${rt.num}${rt.branchLetter} ${rt.name}`}
                  >
                    <span>
                      #{rt.num}
                      {rt.branchLetter}
                    </span>
                    <span className="opacity-90">{rt.tag}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Rolling Stock Buy / Sell */}
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Buy / Sell Vehicles
            </div>
            <div className="space-y-1.5">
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
                const avail = getDepotModelAvailability(gameState, depot.id, vSpec.id);
                const pendingSpaces = +(qty * vSpec.slots).toFixed(2);
                const projectedUsed = +(stats.usedSlots + pendingSpaces).toFixed(2);
                const remainingAfter = +(stats.maxSlots - projectedUsed).toFixed(2);
                const overCap = remainingAfter < -0.001;
                const isRedSpace = overCap || remainingAfter <= 0.5;
                const isAmberSpace = !isRedSpace && projectedUsed / Math.max(1, stats.maxSlots) > 0.8;
                const freeNow = Math.max(0, +(stats.maxSlots - stats.usedSlots).toFixed(2));

                return (
                  <div
                    key={vSpec.id}
                    className="px-2 py-1.5 rounded-lg bg-[#141a22] border border-zinc-950/90 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="min-w-0 flex items-baseline gap-1.5 truncate">
                        <span className="text-[11px] font-extrabold text-white truncate">
                          {vSpec.shortName || vSpec.name}
                        </span>
                        <span className="text-[9px] text-slate-400 tabular-nums shrink-0">
                          {vSpec.cap}p · {vSpec.slots} sp.
                          {!isSandbox ? ` · $${vSpec.cost}M` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 tabular-nums">
                        <span className="px-1 py-[1px] rounded bg-[#0b1016] border border-zinc-900 text-[9px] font-lcd font-bold text-slate-200">
                          Own {avail.owned}
                        </span>
                        {avail.owned > 0 && (
                          <span className="px-1 py-[1px] rounded bg-[#0b1812] border border-emerald-900/70 text-[9px] font-lcd font-bold text-[#7dff9b]">
                            {avail.peakAvail}P
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <CompactStepper
                        value={qty}
                        min={1}
                        max={maxInputCap}
                        onChange={(nextVal) => setQty(qtyKey, nextVal, maxInputCap)}
                        ariaLabel={`${vSpec.shortName || vSpec.name} purchase quantity`}
                        inputWidthClass="w-7"
                        canIncrease={qty < maxInputCap}
                        canDecrease={qty > 1}
                        maxButtonLabel="Max"
                        onMaxClick={
                          maxFitSlots >= 1
                            ? () => setQty(qtyKey, maxFitSlots, maxInputCap)
                            : undefined
                        }
                      />
                      <div className="flex items-center gap-1">
                        <HardSwitchKey
                          compact
                          tone={overCap ? 'cherry' : 'emerald'}
                          active={!overCap}
                          disabled={overCap}
                          onClick={() => onBuyVehicles(depot.id, vSpec.id, qty)}
                          className="!min-h-[26px] !px-2 text-[10px] tabular-nums"
                          title={
                            overCap
                              ? `Needs ${pendingSpaces} sp., only ${freeNow} sp. free`
                              : `Uses ${pendingSpaces} sp. (${projectedUsed}/${stats.maxSlots} total)`
                          }
                        >
                          {overCap
                            ? `Full (${freeNow} sp.)`
                            : isSandbox
                              ? `+ Buy ${qty}`
                              : `+ Buy $${(vSpec.cost * qty).toFixed(1)}M`}
                        </HardSwitchKey>
                        <HardSwitchKey
                          compact
                          tone="cherry"
                          disabled={avail.sellable <= 0}
                          onClick={() => onSellVehicle(depot.id, vSpec.id)}
                          className="!min-h-[26px] !px-1.5 text-[10px]"
                          title={
                            avail.sellable > 0
                              ? `Sell 1 uncommitted vehicle (${avail.sellable} sellable)`
                              : 'All units are assigned to routes'
                          }
                        >
                          Sell
                        </HardSwitchKey>
                      </div>
                    </div>
                    <div
                      className={`text-[9.5px] font-lcd tabular-nums leading-none ${
                        isRedSpace
                          ? 'text-rose-400 font-bold'
                          : isAmberSpace
                            ? 'text-amber-300 font-semibold'
                            : 'text-slate-400'
                      }`}
                    >
                      {overCap
                        ? `Needs ${pendingSpaces} sp. · only ${freeNow} sp. free`
                        : `+${pendingSpaces} sp. → ${projectedUsed}/${stats.maxSlots} (${remainingAfter} sp. left)`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <HardSwitchKey
            compact
            tone="dark"
            onClick={() => onOpenDepotsPanel(depot.id)}
            className="w-full !min-h-[28px] text-[10.5px] text-sky-300"
          >
            Open Full Depots Panel
          </HardSwitchKey>
        </div>
      </ConsolePlate>
    </div>
  );
};
