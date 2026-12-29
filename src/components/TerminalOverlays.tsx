import React from 'react';
import {
  BusTerminal,
  DEFAULT_ROUTE_COLORS,
  DefaultRouteColors,
  INFRA_SPECS,
  RETAIL_CLOSE_STREAK_DAYS,
  RETAIL_OPEN_STREAK_DAYS,
  RETAIL_PAX_THRESHOLDS,
  Station,
  getRetailThreshold,
} from '../types/game';
import { isLightHexColor } from '../utils/format';
import { StationCrowdingStats, TerminalCapacityStats } from '../engine/terminals';
import { StationRetailSlotSpec } from '../engine/stations';
import { TrackTechSpecsInfo } from '../engine/trackCurves';
import { NumericInput } from './NumericInput';
import { Gauge, Layers, Music, PlusSquare, Store, Toilet, Bike } from 'lucide-react';
import { ConsolePlate, HardSwitchKey, LcdWell } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';
import { CONSOLE_SUBWELL_CLASS } from './governance/governanceShared';
import { InlineFacilityRename } from './InlineFacilityRename';

export interface TerminalOverlayData {
  terminal: BusTerminal;
  stats: TerminalCapacityStats;
  linkedStationNames: string[];
  clientX: number;
  clientY: number;
}

export interface StationOverlayData {
  station: Station;
  crowding: StationCrowdingStats;
  retailSlots: StationRetailSlotSpec[];
  clientX: number;
  clientY: number;
}

export interface TrackTechOverlayData {
  specs: TrackTechSpecsInfo;
  clientX: number;
  clientY: number;
}

interface TerminalOverlaysProps {
  hoveredTerminal: TerminalOverlayData | null;
  terminalPopover: TerminalOverlayData | null;
  agencyBusTerminalSpeedLimit: number;
  washroomFee: number;
  onClosePopover: () => void;
  onSelectRouteFromPopover: (routeId: string) => void;
  onExpandTerminal: (terminal: BusTerminal) => void;
  onRenameTerminal: (terminalId: string, name: string) => void;
  onUpdateTerminalSpeedLimit: (terminalId: string, speedKmh: number | undefined) => void;
  onBuyTerminalWashroom: (terminalId: string) => void;
  onBuyTerminalRetail: (terminalId: string) => void;
}

export const TerminalOverlays: React.FC<TerminalOverlaysProps> = ({
  hoveredTerminal,
  terminalPopover,
  agencyBusTerminalSpeedLimit,
  washroomFee,
  onClosePopover,
  onSelectRouteFromPopover,
  onExpandTerminal,
  onRenameTerminal,
  onUpdateTerminalSpeedLimit,
  onBuyTerminalWashroom,
  onBuyTerminalRetail,
}) => {
  const formatCapStatus = (stats: TerminalCapacityStats) => {
    const r = Math.max(stats.slotRatio, stats.paxRatio);
    if (r > 1.15) return 'Over Capacity';
    if (r > 0.95) return 'Near Limit';
    if (r > 0.65) return 'Busy';
    return 'Fluid';
  };

  return (
    <>
      {/* Desktop Hover Preview Card */}
      {hoveredTerminal && !terminalPopover && (
        <div
          style={{
            left: Math.min(window.innerWidth - 260, Math.max(12, hoveredTerminal.clientX + 14)),
            top: Math.min(window.innerHeight - 190, Math.max(76, hoveredTerminal.clientY - 14)),
          }}
          className="fixed z-30 pointer-events-none w-[248px]"
        >
          <ConsolePlate surface="gunmetal" className="px-3 py-2.5 border-emerald-500/55">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-extrabold text-white truncate">
                {hoveredTerminal.terminal.name}
              </div>
              <span
                className="w-2.5 h-2.5 rounded-sm border border-white/60 shrink-0"
                style={{ backgroundColor: hoveredTerminal.stats.canopyColor }}
              />
            </div>

            <div className="mt-1 flex items-center justify-between text-[10px] font-lcd tabular-nums text-slate-300">
              <span>
                Slots: {hoveredTerminal.stats.usedSlots}/{hoveredTerminal.stats.maxSlots}
              </span>
              <span>
                Pax: {Math.round(hoveredTerminal.stats.paxRatio * 100)}% ·{' '}
                {hoveredTerminal.terminal.speedLimitKmh ?? agencyBusTerminalSpeedLimit} km/h
              </span>
            </div>

            {hoveredTerminal.terminal.incomplete && (
              <div className="mt-1 text-[10px] font-bold text-amber-300">
                Incomplete threshold — tap to rebuild In/Out
              </div>
            )}

            {hoveredTerminal.stats.linkedTerminalNames.length > 0 && (
              <div className="mt-1 text-[10px] text-amber-300 truncate">
                Intermodal Complex: {hoveredTerminal.stats.linkedTerminalNames.join(', ')}
              </div>
            )}

            {hoveredTerminal.linkedStationNames.length > 0 ? (
              <div className="mt-1 text-[10px] text-sky-300 truncate">
                Rail Transfer: {hoveredTerminal.linkedStationNames.join(', ')}
              </div>
            ) : hoveredTerminal.stats.pendingStationTileCount > 0 ? (
              <div className="mt-1 text-[10px] text-orange-300 truncate">
                Rail Transfer: Pending Construction (Bus open)
              </div>
            ) : null}

            <div className="mt-1.5 flex flex-wrap gap-1">
              {hoveredTerminal.stats.assignedRoutes.length === 0 ? (
                <span className="text-[10px]" style={ENGRAVED_ON_GUNMETAL_STYLE}>
                  {hoveredTerminal.terminal.mode === 'streetcar'
                    ? 'No streetcar routes assigned'
                    : 'No bus routes assigned'}
                </span>
              ) : (
                hoveredTerminal.stats.assignedRoutes.slice(0, 6).map((ent) => (
                  <span
                    key={ent.route.id}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0d1218] border border-zinc-950/90 text-[10px] font-bold text-white"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: ent.route.color }}
                    />
                    <span>
                      #{ent.route.num}
                      {ent.route.branchLetter}
                    </span>
                  </span>
                ))
              )}
              {hoveredTerminal.stats.assignedRoutes.length > 6 && (
                <span className="text-[10px] font-lcd text-amber-300 px-1">
                  +{hoveredTerminal.stats.assignedRoutes.length - 6} more
                </span>
              )}
            </div>
          </ConsolePlate>
        </div>
      )}

      {/* Interactive Soft-Tap / Click Terminal Popover */}
      {terminalPopover && (
        <div
          style={{
            left: Math.min(window.innerWidth - 308, Math.max(12, terminalPopover.clientX + 12)),
            top: Math.min(window.innerHeight - 360, Math.max(76, terminalPopover.clientY - 18)),
          }}
          className="fixed z-40 w-[294px]"
        >
          <ConsolePlate surface="gunmetal" className="overflow-hidden border-emerald-500/65">
            <div className="px-3 py-2 bg-[#12171e] border-b border-zinc-950/90 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm border border-white/60 shrink-0"
                    style={{ backgroundColor: terminalPopover.stats.canopyColor }}
                  />
                  <InlineFacilityRename
                    entityKey={terminalPopover.terminal.id}
                    value={terminalPopover.terminal.name}
                    ariaLabel="Rename Terminal"
                    onSave={(nextName) =>
                      onRenameTerminal(terminalPopover.terminal.id, nextName)
                    }
                  />
                </div>
                <div className="text-[10px]" style={ENGRAVED_ON_GUNMETAL_STYLE}>
                  {terminalPopover.stats.bayTileCount} bay tile
                  {terminalPopover.stats.bayTileCount === 1 ? '' : 's'} ·{' '}
                  {formatCapStatus(terminalPopover.stats)}
                  {terminalPopover.stats.kissAndRideCount > 0
                    ? ` · ${terminalPopover.stats.kissAndRideCount} K&R`
                    : ''}
                </div>
              </div>
              <HardSwitchKey
                compact
                tone="dark"
                onClick={onClosePopover}
                className="min-h-[28px] w-7 px-0 shrink-0"
                aria-label="Close Terminal Popover"
              >
                ×
              </HardSwitchKey>
            </div>

            <div className="p-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <LcdWell
                  tone={
                    terminalPopover.stats.slotRatio > 1
                      ? 'red'
                      : terminalPopover.stats.slotRatio > 0.85
                      ? 'amber'
                      : 'green'
                  }
                  className="px-2 py-1.5"
                >
                  <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                    {terminalPopover.terminal.mode === 'streetcar'
                      ? 'Streetcar Slots'
                      : 'Bus Bay Slots'}
                  </div>
                  <div className="text-[11px] font-bold">
                    {terminalPopover.stats.usedSlots} / {terminalPopover.stats.maxSlots}
                  </div>
                </LcdWell>
                <LcdWell
                  tone={
                    terminalPopover.stats.paxRatio > 1
                      ? 'red'
                      : terminalPopover.stats.paxRatio > 0.72
                      ? 'amber'
                      : 'neutral'
                  }
                  className="px-2 py-1.5"
                >
                  <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                    Crowding
                  </div>
                  <div className="text-[11px] font-bold">
                    {terminalPopover.stats.hourlyPaxLoad.toLocaleString()} /{' '}
                    {terminalPopover.stats.maxPaxCap.toLocaleString()}
                  </div>
                </LcdWell>
              </div>

              {/* Per-Terminal Bay Speed Limit Override */}
              <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2`}>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-slate-200 flex items-center gap-1">
                    <Gauge className="w-3 h-3 text-emerald-400" />
                    <span>Bay Speed Limit</span>
                  </div>
                  <div className="text-[9.5px] text-slate-400">
                    {terminalPopover.terminal.speedLimitKmh !== undefined
                      ? `Custom (Agency ${agencyBusTerminalSpeedLimit})`
                      : `Agency default (${agencyBusTerminalSpeedLimit} km/h)`}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <NumericInput
                    value={terminalPopover.terminal.speedLimitKmh ?? agencyBusTerminalSpeedLimit}
                    min={8}
                    max={35}
                    onChange={(val: number) =>
                      onUpdateTerminalSpeedLimit(terminalPopover.terminal.id, Math.round(val))
                    }
                    ariaLabel="Terminal bay speed limit km/h"
                    className="w-12 h-7 px-1.5 rounded bg-[#0b1410] border border-zinc-950 text-xs font-lcd font-bold text-[#7dff9b] text-center"
                  />
                  <span className="text-[10px] text-slate-400">km/h</span>
                  {terminalPopover.terminal.speedLimitKmh !== undefined && (
                    <HardSwitchKey
                      compact
                      tone="frost"
                      onClick={() =>
                        onUpdateTerminalSpeedLimit(terminalPopover.terminal.id, undefined)
                      }
                      className="min-h-[26px] px-1.5 text-[9.5px]"
                      title="Reset to agency default"
                    >
                      Def
                    </HardSwitchKey>
                  )}
                </div>
              </div>

              {terminalPopover.terminal.incomplete && (
                <div className="px-2.5 py-1.5 rounded-lg bg-[#241608] border border-amber-500/45 text-[10.5px] font-semibold text-amber-200">
                  Entrance or Exit threshold is missing. Tap below to rebuild threshold edges and restore bus service.
                </div>
              )}

              {terminalPopover.stats.linkedTerminalNames.length > 0 && (
                <div className="px-2 py-1.5 rounded-lg bg-[#22170a] border border-amber-500/40 text-[10.5px] text-amber-200">
                  <span className="font-bold text-amber-300">Intermodal Complex: </span>
                  Linked w/ {terminalPopover.stats.linkedTerminalNames.join(', ')}
                </div>
              )}

              {terminalPopover.linkedStationNames.length > 0 ? (
                <div className="px-2 py-1.5 rounded-lg bg-[#0d1c29] border border-sky-500/35 text-[10.5px] text-sky-200">
                  <span className="font-bold text-sky-300">Direct Rail Transfer: </span>
                  {terminalPopover.linkedStationNames.join(', ')}
                </div>
              ) : terminalPopover.stats.pendingStationTileCount > 0 ? (
                <div className="px-2 py-1.5 rounded-lg bg-[#24140a] border border-orange-500/40 text-[10.5px] text-orange-200">
                  <span className="font-bold text-orange-300">Rail Transfer Pending: </span>
                  Attached station is still under construction. Bus bays are open now.
                </div>
              ) : null}

              <div className="space-y-1 max-h-[120px] overflow-y-auto">
                <div
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={ENGRAVED_ON_GUNMETAL_STYLE}
                >
                  Assigned {terminalPopover.terminal.mode === 'streetcar' ? 'Streetcar' : 'Bus'} Routes ({terminalPopover.stats.assignedRoutes.length})
                </div>
                {terminalPopover.stats.assignedRoutes.length === 0 ? (
                  <div className={`${CONSOLE_SUBWELL_CLASS} text-[10.5px] text-slate-400`}>
                    Route {terminalPopover.terminal.mode === 'streetcar' ? 'streetcars' : 'buses'} through Entrance → Terminal → Exit to serve this terminal.
                  </div>
                ) : (
                  terminalPopover.stats.assignedRoutes.map((ent) => (
                    <button
                      key={ent.route.id}
                      type="button"
                      onClick={() => onSelectRouteFromPopover(ent.route.id)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#12171e] hover:bg-[#1a222d] border border-zinc-950/90 flex items-center gap-2 text-left transition cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ent.route.color }}
                      />
                      <span className="text-[11px] font-extrabold text-white shrink-0">
                        #{ent.route.num}
                        {ent.route.branchLetter}
                      </span>
                      <span className="text-[10.5px] text-slate-300 truncate flex-1">
                        {ent.route.name}
                      </span>
                      <span className="text-[9.5px] font-lcd tabular-nums text-slate-400 shrink-0">
                        {ent.usageType === 'through' ? 'Through 0.875×' : 'Term 1.0×'}
                      </span>
                    </button>
                  ))
                )}
              </div>

              {/* Terminal Public Washroom & Standalone Retail Bay */}
              <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
                <div className="flex items-center justify-between text-[10px]">
                  <span
                    className="font-bold uppercase tracking-wider"
                    style={ENGRAVED_ON_GUNMETAL_STYLE}
                  >
                    Terminal Amenities
                  </span>
                  <span className="font-lcd text-slate-300">
                    Daily: {(terminalPopover.terminal.lastDailyPax ?? Math.round(terminalPopover.terminal.dailyPaxToday || 0)).toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {terminalPopover.terminal.hasWashroom ? (
                    <div className="px-2 py-1.5 rounded-lg bg-[#0d1d29] border border-sky-500/40 text-[10px] text-sky-200 flex items-center gap-1">
                      <Toilet className="w-3 h-3 shrink-0 text-sky-300" />
                      <span className="truncate">
                        WC · {washroomFee === 0 ? 'Free' : `$${washroomFee.toFixed(2)}`}
                      </span>
                    </div>
                  ) : (
                    <HardSwitchKey
                      compact
                      tone="frost"
                      onClick={() => onBuyTerminalWashroom(terminalPopover.terminal.id)}
                      className="text-[10px]"
                    >
                      <Toilet className="w-3 h-3 shrink-0" />
                      <span>+ WC (${(INFRA_SPECS.public_washroom.cost ?? 0.45).toFixed(2)}M)</span>
                    </HardSwitchKey>
                  )}

                  {terminalPopover.terminal.retailSpace ? (
                    <div
                      className={`px-2 py-1.5 rounded-lg border text-[10px] flex items-center gap-1 ${
                        terminalPopover.terminal.retailSpace.status === 'active'
                          ? 'bg-[#22170a] border-amber-500/45 text-amber-200'
                          : 'bg-[#12171e] border-zinc-950/90 text-slate-300'
                      }`}
                      title={`Opens at ${RETAIL_PAX_THRESHOLDS[0].toLocaleString()} pax/day (${RETAIL_OPEN_STREAK_DAYS}d); closes after ${RETAIL_CLOSE_STREAK_DAYS}d below`}
                    >
                      <Store className="w-3 h-3 shrink-0 text-amber-400" />
                      <span className="truncate">
                        {terminalPopover.terminal.retailSpace.status === 'active'
                          ? 'Retail ($450/d)'
                          : `Vacant (${terminalPopover.terminal.retailSpace.aboveStreakDays}/30d)`}
                      </span>
                    </div>
                  ) : (
                    <HardSwitchKey
                      compact
                      tone="amber"
                      onClick={() => onBuyTerminalRetail(terminalPopover.terminal.id)}
                      title={`Threshold: ${RETAIL_PAX_THRESHOLDS[0].toLocaleString()} pax/day`}
                      className="text-[10px] text-amber-200"
                    >
                      <Store className="w-3 h-3 shrink-0 text-amber-300" />
                      <span>+ Retail (${(INFRA_SPECS.retail_bay.cost ?? 1.25).toFixed(2)}M)</span>
                    </HardSwitchKey>
                  )}
                </div>
              </div>

              <HardSwitchKey
                compact
                tone="emerald"
                active
                onClick={() => onExpandTerminal(terminalPopover.terminal)}
                className="w-full min-h-[36px] text-xs"
              >
                <PlusSquare className="w-3.5 h-3.5" />
                <span>
                  {terminalPopover.terminal.incomplete
                    ? 'Rebuild Entrance / Exit'
                    : '+ Expand / Link Station'}
                </span>
              </HardSwitchKey>
            </div>
          </ConsolePlate>
        </div>
      )}
    </>
  );
};

interface TrackTechOverlaysProps {
  trackPopover: TrackTechOverlayData | null;
  onClose: () => void;
}

export const TrackTechOverlays: React.FC<TrackTechOverlaysProps> = ({
  trackPopover,
  onClose,
}) => {
  if (!trackPopover) return null;
  const { specs, clientX, clientY } = trackPopover;

  return (
    <div
      style={{
        left: Math.min(window.innerWidth - 318, Math.max(12, clientX + 12)),
        top: Math.min(window.innerHeight - 340, Math.max(76, clientY - 18)),
      }}
      className="fixed z-40 w-[304px]"
    >
      <ConsolePlate surface="gunmetal" className="overflow-hidden border-sky-400/65">
        <div className="px-3 py-2 bg-[#12171e] border-b border-zinc-950/90 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white truncate">
              Track Tech Specs · {specs.modeLabel}
            </div>
            <div className="text-[10px] text-sky-300 truncate">
              {specs.tierLabel} · {specs.trackCount}-Track
              {specs.isViaductBridge ? ' · River Viaduct' : ''}
              {specs.track.hasCrossover ? ' · Crossover (✕)' : ''}
              {specs.track.isTailTrack ? ' · Tail Track' : ''}
            </div>
          </div>
          <HardSwitchKey
            compact
            tone="dark"
            onClick={onClose}
            className="min-h-[28px] w-7 px-0 shrink-0"
            aria-label="Close Track Tech Specs"
          >
            ×
          </HardSwitchKey>
        </div>

        <div className="p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <LcdWell tone="neutral" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Curve Radius
              </div>
              <div className="text-[11px] font-bold text-white">
                {specs.minRadiusM ? `R ${Math.round(specs.minRadiusM)} m` : 'Straight Tangent'}
              </div>
            </LcdWell>
            <LcdWell tone="amber" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Civil Speed Limit
              </div>
              <div className="text-[11px] font-bold">{specs.civilMaxSpeed} km/h</div>
            </LcdWell>
            <LcdWell tone="neutral" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Section Length
              </div>
              <div className="text-[11px] font-bold text-sky-300">
                {specs.lengthM >= 1000
                  ? `${(specs.lengthM / 1000).toFixed(2)} km`
                  : `${Math.round(specs.lengthM)} m`}
              </div>
            </LcdWell>
            <LcdWell tone="green" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Track Age
              </div>
              <div className="text-[11px] font-bold">
                {specs.ageYears}y {specs.ageMonths}m (D{specs.builtDay})
              </div>
            </LcdWell>
          </div>

          <div className="space-y-1">
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Fleet Compatibility
            </div>
            <div className="max-h-[120px] overflow-y-auto space-y-1">
              {specs.compatibleFleet.map((f) => (
                <div
                  key={f.spec.id}
                  className={`px-2 py-1 rounded-lg border text-[10px] flex items-center justify-between gap-2 ${
                    f.allowed
                      ? 'bg-[#0b1912] border-emerald-500/45 text-emerald-200'
                      : 'bg-[#1c0d11] border-rose-500/45 text-rose-200'
                  }`}
                >
                  <span className="font-bold truncate">{f.spec.name}</span>
                  <span
                    className={`font-lcd font-extrabold uppercase tracking-wide shrink-0 ${
                      f.allowed ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {f.allowed ? 'Yes' : 'No'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </ConsolePlate>
    </div>
  );
};

interface StationOverlaysProps {
  stationPopover: StationOverlayData | null;
  washroomFee: number;
  buskerPermitFee: 0 | 75 | 250;
  isSandbox?: boolean;
  defaultRouteColors?: DefaultRouteColors;
  onClose: () => void;
  onRenameStation: (stationId: string, name: string) => void;
  onBuyStationWashroom: (stationId: string, tier: number) => void;
  onBuyStationRetail: (stationId: string, slot: StationRetailSlotSpec) => void;
  onBuyStationBikeRacks: (stationId: string) => void;
  onStartBuildBikeHub: (stationId: string) => void;
  onToggleStationBusker: (stationId: string) => void;
  onToggleAboveGroundPlatformLayout: (stationId: string, platId: string) => void;
  onOpenStationBoxEditor: (station: Station) => void;
}

export const StationOverlays: React.FC<StationOverlaysProps> = ({
  stationPopover,
  washroomFee,
  buskerPermitFee,
  isSandbox = false,
  defaultRouteColors,
  onClose,
  onRenameStation,
  onBuyStationWashroom,
  onBuyStationRetail,
  onBuyStationBikeRacks,
  onStartBuildBikeHub,
  onToggleStationBusker,
  onToggleAboveGroundPlatformLayout,
  onOpenStationBoxEditor,
}) => {
  if (!stationPopover) return null;
  const { station, crowding, retailSlots, clientX, clientY } = stationPopover;
  const retailList = station.retailSpaces || [];
  const activeRetailCount = retailList.filter((r) => r.status === 'active').length;
  const wcList = station.washrooms || [];
  const nextThreshold = getRetailThreshold(activeRetailCount);
  const surfaceSlot = retailSlots.find((s) => s.tier === 0);
  const surfaceRetailBuilt = surfaceSlot
    ? retailList.find((r) => r.slotKey === surfaceSlot.slotKey)
    : undefined;
  const hasSurfaceWc = wcList.some((w) => w.tier === 0);
  const nextAvailableSlot = retailSlots.find(
    (s) => !retailList.some((r) => r.slotKey === s.slotKey)
  );
  const dailyPax = station.lastDailyPax ?? Math.round(station.dailyPaxToday || 0);
  const agPlats = station.aboveGroundPlatforms || [];
  const ugPlats = station.platforms || [];
  const isBareShell = agPlats.length === 0 && ugPlats.length === 0 && station.tiers.length === 0;
  const buskerDays = station.buskerEligibleDays || 0;
  const buskerUnlocked = Boolean(station.buskerUnlocked);
  const buskerEnabled = Boolean(station.buskerEnabled);

  return (
    <div
      style={{
        left: Math.min(window.innerWidth - 322, Math.max(12, clientX + 12)),
        top: Math.min(window.innerHeight - 480, Math.max(72, clientY - 18)),
      }}
      className="fixed z-40 w-[312px]"
    >
      <ConsolePlate
        surface="gunmetal"
        className="max-h-[82vh] overflow-y-auto border-sky-400/65"
      >
        <div className="px-3 py-2 bg-[#12171e] border-b border-zinc-950/90 flex items-center justify-between gap-2 sticky top-0 z-10">
          <div className="min-w-0 flex-1">
            <InlineFacilityRename
              entityKey={station.id}
              value={station.name}
              ariaLabel="Rename Station"
              onSave={(nextName) => onRenameStation(station.id, nextName)}
            />
            <div className="text-[10px] text-sky-300 truncate">
              {isBareShell
                ? 'Mode-Neutral Shell · Attach Platforms'
                : `Tiers ${station.tiers.map((t) => (t > 0 ? `+${t}` : t)).join(', ') || '0'}${
                    ugPlats.length ? ` · ${ugPlats.length} 3×1` : ''
                  } · ${crowding.statusLabel}`}
            </div>
          </div>
          <HardSwitchKey
            compact
            tone="dark"
            onClick={onClose}
            className="min-h-[28px] w-7 px-0 shrink-0"
            aria-label="Close Station Popover"
          >
            ×
          </HardSwitchKey>
        </div>

        <div className="p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <LcdWell tone="neutral" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Hourly Load
              </div>
              <div className="text-[11px] font-bold text-sky-300">
                {crowding.hourlyPaxLoad.toLocaleString()} / {crowding.maxPaxCap.toLocaleString()}
              </div>
            </LcdWell>
            <LcdWell tone="green" className="px-2 py-1.5">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Daily Foot Traffic
              </div>
              <div className="text-[11px] font-bold">{dailyPax.toLocaleString()} pax/d</div>
            </LcdWell>
          </div>

          {/* Attached Rail Platforms (Enamel LRT | Subway Columns) */}
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Attached Rail Platforms
            </div>
            {isBareShell ? (
              <div className="text-[10px] text-slate-400 leading-snug">
                Bare Station Shell. Attach +1/0 platforms from a Rail project or tap{' '}
                <strong className="text-sky-300">Upgrade Station</strong> below for underground levels.
              </div>
            ) : (
              (() => {
                const cols = defaultRouteColors || DEFAULT_ROUTE_COLORS;
                const columns = [
                  {
                    key: 'lrt',
                    label: 'LRT / SC',
                    color: cols.lrt,
                    ag: agPlats.filter((p) => p.railSystem !== 'subway'),
                    ug: ugPlats.filter((p) => p.railSystem === 'light_rail'),
                  },
                  {
                    key: 'subway',
                    label: 'Subway',
                    color: cols.subway,
                    ag: agPlats.filter((p) => p.railSystem === 'subway'),
                    ug: ugPlats.filter((p) => p.railSystem !== 'light_rail'),
                  },
                ];
                return (
                  <div className="grid grid-cols-2 gap-1.5">
                    {columns.map((col) => {
                      const lightInk = isLightHexColor(col.color);
                      const isEmpty = col.ag.length === 0 && col.ug.length === 0;
                      return (
                        <div
                          key={col.key}
                          className="rounded-lg border-2 overflow-hidden bg-[#0c1117] flex flex-col"
                          style={{
                            borderColor: col.color,
                            boxShadow:
                              'inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 6px rgba(0,0,0,0.45)',
                          }}
                        >
                          <div
                            className={`px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider flex items-center justify-between ${
                              lightInk ? 'text-slate-950' : 'text-white'
                            }`}
                            style={{
                              background: `linear-gradient(180deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.14) 100%), ${col.color}`,
                              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.38)',
                            }}
                          >
                            <span>{col.label}</span>
                            <span className="font-lcd text-[9px] opacity-85">
                              {col.ag.length + col.ug.length}
                            </span>
                          </div>
                          <div className="p-1 space-y-1 flex-1">
                            {isEmpty ? (
                              <div className="py-1.5 text-center text-[9.5px] text-slate-500">
                                None
                              </div>
                            ) : (
                              <>
                                {col.ag.map((ag) => (
                                  <div
                                    key={ag.id}
                                    className="px-1.5 py-1 rounded bg-[#141b24] border border-zinc-950/90 space-y-1 text-[9.5px]"
                                  >
                                    <div className="font-bold text-slate-100 truncate">
                                      Tier {ag.tier > 0 ? '+1' : '0'}
                                    </div>
                                    <HardSwitchKey
                                      compact
                                      tone="frost"
                                      onClick={() => onToggleAboveGroundPlatformLayout(station.id, ag.id)}
                                      className="w-full min-h-[24px] px-1.5 text-[9px]"
                                      title="Click to switch between Centre Island and Outer Side Platforms"
                                    >
                                      {ag.layout === 'side' ? 'Side Plats' : 'Island'}
                                    </HardSwitchKey>
                                  </div>
                                ))}
                                {col.ug.map((up) => (
                                  <div
                                    key={up.id}
                                    className="px-1.5 py-1 rounded bg-[#141b24] border border-zinc-950/90 space-y-1 text-[9.5px]"
                                  >
                                    <div className="font-bold text-slate-100 truncate">
                                      Tier {up.tier > 0 ? `+${up.tier}` : up.tier}{' '}
                                      <span className="text-slate-400 font-normal">
                                        3×1 {up.orientation}
                                      </span>
                                    </div>
                                    {up.tier >= 0 ? (
                                      <HardSwitchKey
                                        compact
                                        tone="frost"
                                        onClick={() => onToggleAboveGroundPlatformLayout(station.id, up.id)}
                                        className="w-full min-h-[24px] px-1.5 text-[9px]"
                                        title="Click to switch between Centre Island and Outer Side Platforms"
                                      >
                                        {up.layout === 'side' ? 'Side Plats' : 'Island'}
                                      </HardSwitchKey>
                                    ) : (
                                      <div className="font-lcd text-[8.5px] text-slate-400">
                                        Underground
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>

          {/* Station Public Washrooms & Commercial Retail Tenancy */}
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div className="flex items-center justify-between text-[10px]">
              <span
                className="font-bold uppercase tracking-wider"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                Station Amenities
              </span>
              <span className="font-lcd text-amber-300">
                Retail: {activeRetailCount}/{retailList.length} (max 9)
              </span>
            </div>

            <div className="text-[10px] text-slate-300 flex items-center justify-between">
              <span>
                WC: <strong className="text-sky-300">{wcList.length}</strong> (
                {washroomFee === 0 ? 'Free · +Rep' : `$${washroomFee.toFixed(2)} Fee`})
              </span>
              <span className="font-lcd text-slate-400">
                Next: {nextThreshold.toLocaleString()} pax/d
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {hasSurfaceWc ? (
                <div className="px-2 py-1.5 rounded-lg bg-[#0d1d29] border border-sky-500/40 text-[10px] text-sky-200 flex items-center gap-1">
                  <Toilet className="w-3 h-3 shrink-0 text-sky-300" />
                  <span className="truncate">Surface WC Open</span>
                </div>
              ) : (
                <HardSwitchKey
                  compact
                  tone="frost"
                  onClick={() => onBuyStationWashroom(station.id, 0)}
                  className="text-[10px]"
                >
                  <Toilet className="w-3 h-3 shrink-0" />
                  <span>
                    + L0 WC{isSandbox ? '' : ` ($${(INFRA_SPECS.public_washroom.cost ?? 0.45).toFixed(2)}M)`}
                  </span>
                </HardSwitchKey>
              )}

              {surfaceSlot && !surfaceRetailBuilt ? (
                <HardSwitchKey
                  compact
                  tone="amber"
                  onClick={() => onBuyStationRetail(station.id, surfaceSlot)}
                  title="Surface concourse allows max 1 bay · Opens @ 2,000 pax/day (30d streak)"
                  className="text-[10px] text-amber-200"
                >
                  <Store className="w-3 h-3 shrink-0 text-amber-300" />
                  <span>
                    + L0 Retail{isSandbox ? '' : ` ($${(INFRA_SPECS.retail_bay.cost ?? 1.25).toFixed(2)}M)`}
                  </span>
                </HardSwitchKey>
              ) : nextAvailableSlot ? (
                <HardSwitchKey
                  compact
                  tone="amber"
                  onClick={() => onBuyStationRetail(station.id, nextAvailableSlot)}
                  title={nextAvailableSlot.label}
                  className="text-[10px] text-amber-200"
                >
                  <Store className="w-3 h-3 shrink-0 text-amber-300" />
                  <span>+ {nextAvailableSlot.tier} Retail</span>
                </HardSwitchKey>
              ) : (
                <div className="px-2 py-1.5 rounded-lg bg-[#0d1218] border border-zinc-950/90 text-[10px] text-slate-400 text-center">
                  Slots filled ({retailList.length}/9)
                </div>
              )}
            </div>
          </div>

          {/* Two-Tier Bike Parking + Licensed Busking Zone */}
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Bike Access &amp; Concourse Culture
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {station.hasBikeRacks ? (
                <div className="px-2 py-1.5 rounded-lg bg-[#0b1912] border border-emerald-500/40 text-[10px] text-emerald-200 flex items-center gap-1">
                  <Bike className="w-3 h-3 shrink-0 text-emerald-300" />
                  <span className="truncate">Racks (+1t walk)</span>
                </div>
              ) : (
                <HardSwitchKey
                  compact
                  tone="emerald"
                  onClick={() => onBuyStationBikeRacks(station.id)}
                  title="Zero-footprint entrance bike racks (+1 tile non-stacking catchment)"
                  className="text-[10px]"
                >
                  <Bike className="w-3 h-3 shrink-0" />
                  <span>+ Racks{isSandbox ? '' : ' ($0.08M)'}</span>
                </HardSwitchKey>
              )}

              {station.bikeHubTile ? (
                <div className="px-2 py-1.5 rounded-lg bg-[#0b1d1c] border border-teal-500/45 text-[10px] text-teal-200 flex items-center gap-1">
                  <Bike className="w-3 h-3 shrink-0 text-teal-300" />
                  <span className="truncate">1×1 Hub (+2t)</span>
                </div>
              ) : (
                <HardSwitchKey
                  compact
                  tone="frost"
                  onClick={() => onStartBuildBikeHub(station.id)}
                  title="1×1 adjacent Bike Locker Hub (+2 tiles non-stacking catchment; supersedes racks/P&R)"
                  className="text-[10px]"
                >
                  <Bike className="w-3 h-3 shrink-0" />
                  <span>+ 1×1 Hub{isSandbox ? '' : ' ($0.45M)'}</span>
                </HardSwitchKey>
              )}
            </div>

            <div
              className="px-2 py-1.5 rounded-lg border border-zinc-950/90 bg-[#0d1218] flex items-center justify-between gap-2 text-[10.5px]"
              title={
                buskerUnlocked
                  ? `Licensed Busking Zone (${buskerPermitFee === 0 ? 'Free Permit' : `$${buskerPermitFee}/mo`})`
                  : `Unlocks at ≥1,500 pax/day for 30 days (${buskerDays}/30d)`
              }
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Music
                  className={`w-3.5 h-3.5 shrink-0 ${
                    buskerEnabled ? 'text-amber-300' : 'text-slate-500'
                  }`}
                />
                <span className="truncate font-semibold text-slate-200">
                  Licensed Busking
                  {!buskerUnlocked ? ` (${buskerDays}/30d)` : buskerPermitFee > 0 ? ` ($${buskerPermitFee}/mo)` : ''}
                </span>
              </span>
              <HardSwitchKey
                compact
                tone={buskerEnabled ? 'amber' : 'dark'}
                active={buskerEnabled}
                disabled={!buskerUnlocked}
                onClick={() => onToggleStationBusker(station.id)}
                className="min-h-[26px] px-2 text-[9.5px] shrink-0"
              >
                {buskerEnabled ? 'ON' : 'OFF'}
              </HardSwitchKey>
            </div>
          </div>

          <HardSwitchKey
            compact
            tone="frost"
            active
            onClick={() => onOpenStationBoxEditor(station)}
            className="w-full min-h-[36px] text-xs"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Upgrade Station</span>
          </HardSwitchKey>
        </div>
      </ConsolePlate>
    </div>
  );
};
