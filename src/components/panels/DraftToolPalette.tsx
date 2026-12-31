import React from 'react';
import { ActiveTool, INFRA_SPECS, TransitMode } from '../../types/game';
import { isFreeformCurvedSpec } from '../../engine/trackCurves';
import { Trash2 } from 'lucide-react';

interface DraftToolPaletteProps {
  mode: TransitMode;
  activeTool: ActiveTool;
  isSandbox: boolean;
  stationDepth: 'elev' | 'surface' | 'ug' | 'shell';
  platformLayout: 'island' | 'side';
  isSelected: (kind: string, specId?: string, tier?: number) => boolean;
  onSelectTool: (tool: ActiveTool) => void;
  onSelectStationDepth: (depth: 'elev' | 'surface' | 'ug' | 'shell') => void;
  onSetPlatformLayout: (layout: 'island' | 'side') => void;
  onStartSuggestRowStops: (mode: 'streetcar' | 'lrt', tier: 0 | 1) => void;
}

export const DraftToolPalette: React.FC<DraftToolPaletteProps> = ({
  mode,
  activeTool,
  isSandbox,
  stationDepth,
  platformLayout,
  isSelected,
  onSelectTool,
  onSelectStationDepth,
  onSetPlatformLayout,
  onStartSuggestRowStops,
}) => {
  const isRailStationToolActive =
    isSelected('build_station_shell') ||
    isSelected('build_station') ||
    isSelected('build_underground_station') ||
    isSelected('edit_station_box');

  const trackIds =
    mode === 'streetcar'
      ? (['track_sc_mixed', 'track_sc_row', 'track_lrt_elev', 'track_lrt_sub'] as const)
      : mode === 'lrt'
      ? (['track_sc_row', 'track_lrt_grade_row', 'track_lrt_elev', 'track_lrt_sub', 'track_lrt_sub2'] as const)
      : mode === 'subway'
      ? (['track_sub_grade', 'track_sub_elev', 'track_sub_1', 'track_sub_2', 'track_sub_3'] as const)
      : ([] as const);

  const transitionIds =
    mode === 'streetcar'
      ? (['portal_0_m1', 'ramp_0_p1'] as const)
      : mode === 'lrt'
      ? (['portal_0_m1', 'portal_m1_m2', 'ramp_0_p1'] as const)
      : mode === 'subway'
      ? (['portal_0_m1', 'portal_m1_m2', 'portal_m2_m3', 'ramp_0_p1'] as const)
      : ([] as const);

  return (
    <>
      {mode === 'bus' && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
            Bus Facilities &amp; Feeder Hubs
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onSelectTool({
                  kind: 'build_bus_terminal',
                  terminalMode: 'bus',
                  step: 'draw_tiles',
                  expandTerminalId: null,
                  draftTiles: [],
                  draftStationTiles: [],
                  draftKissRideTiles: [],
                  drawPaintMode: 'bay',
                })
              }
              className={`col-span-2 min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                isSelected('build_bus_terminal')
                  ? 'bg-emerald-600/25 border-emerald-400 text-white'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[11.5px] font-extrabold leading-tight">
                  Surface Bus Terminal
                </div>
                <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                  Freeform bays · Snaps to stations
                </div>
              </div>
              {!isSandbox && (
                <span className="text-[11px] font-mono font-bold text-emerald-400 shrink-0">
                  ${INFRA_SPECS.bus_terminal.costPerTile}M/bay
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTool({ kind: 'build_loop', tier: 0 })}
              className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-left transition ${
                isSelected('build_loop', undefined, 0)
                  ? 'bg-emerald-600/25 border-emerald-400 text-white'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-[11.5px] font-bold leading-tight">Bus Loop</div>
              <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                {isSandbox ? 'Non-road tile' : `$${INFRA_SPECS.loop_turn.cost}M · Off-road`}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTool({ kind: 'build_kiss_ride' })}
              className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-left transition ${
                isSelected('build_kiss_ride')
                  ? 'bg-sky-600/25 border-sky-400 text-white'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-[11.5px] font-bold leading-tight">Kiss &amp; Ride</div>
              <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                {isSandbox ? 'Touches road' : `$${INFRA_SPECS.kiss_ride.cost}M · Road adj`}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTool({ kind: 'build_parkride' })}
              className={`col-span-2 min-h-[42px] px-2.5 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                isSelected('build_parkride')
                  ? 'bg-sky-600/25 border-sky-400 text-white'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-[11.5px] font-bold leading-tight">Park-and-Ride Lot</div>
              <div className="text-[10px] font-mono text-emerald-400 shrink-0">
                {isSandbox ? 'Non-road tile' : `$${INFRA_SPECS.park_ride.cost}M · Off-road`}
              </div>
            </button>
          </div>
        </div>
      )}

      {mode !== 'bus' && (
        <>
          {/* Mode Tracks */}
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              {mode.toUpperCase()} Tracks (Tap or Curve)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {trackIds.map((id) => {
                const spec = INFRA_SPECS[id];
                const selected = isSelected('build_track', id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      onSelectTool({
                        kind: 'build_track',
                        specId: id,
                        stretchMode: !isFreeformCurvedSpec(id),
                        stretchStart: null,
                      })
                    }
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border flex flex-col justify-between gap-0.5 text-left transition ${
                      selected
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">{spec.name}</div>
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="text-slate-400 font-semibold">
                        T{spec.tier! > 0 ? `+${spec.tier}` : spec.tier} · {spec.speed}k
                      </span>
                      {!isSandbox && (
                        <span className="font-mono font-bold text-emerald-400 shrink-0">
                          ${spec.costPerTile}M
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Stations */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              {mode === 'subway' ? 'Heavy Rail Stations' : 'LRT & Streetcar Stations'}
            </div>
            <div
              className={`p-2 rounded-xl border space-y-1.5 transition ${
                isRailStationToolActive
                  ? 'bg-sky-950/40 border-sky-400/80'
                  : 'bg-slate-950/70 border-slate-800'
              }`}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'shell', label: 'Station Shell', cost: '$2.0M · Hub', freeSub: '1×1 Hub' },
                    { id: 'elev', label: 'Elevated (+1)', cost: '$3.2M · Plat', freeSub: '3×1 Plat' },
                    { id: 'surface', label: 'Surface (0)', cost: '$2.4M · Plat', freeSub: '3×1 Plat' },
                    { id: 'ug', label: 'Underground', cost: 'From $8M · 3D', freeSub: '3D Box' },
                  ] as const
                ).map((d) => {
                  const active = stationDepth === d.id && isRailStationToolActive;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onSelectStationDepth(d.id)}
                      className={`min-h-[42px] px-2 py-1.5 rounded-lg border text-left transition ${
                        active
                          ? 'bg-emerald-600/30 border-emerald-400 text-white'
                          : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">{d.label}</div>
                      <div className="text-[9.5px] font-mono text-emerald-400 mt-0.5">
                        {isSandbox ? d.freeSub : d.cost}
                      </div>
                    </button>
                  );
                })}
              </div>

              {(stationDepth === 'elev' || stationDepth === 'surface') && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                  <span className="text-[10px] font-bold text-slate-400">Layout:</span>
                  <div className="grid grid-cols-2 gap-1 flex-1">
                    {(
                      [
                        { id: 'island', label: 'Centre Island' },
                        { id: 'side', label: 'Outer Side' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onSetPlatformLayout(opt.id);
                          if (activeTool?.kind === 'build_station') {
                            onSelectTool({ ...activeTool, platformLayout: opt.id });
                          }
                        }}
                        className={`px-2 py-1 rounded text-[10px] font-bold border transition ${
                          platformLayout === opt.id
                            ? 'bg-sky-600/35 border-sky-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Transitions, Loops, Islands & Feeder Lots */}
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Transitions, Loops &amp; Ancillaries
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {transitionIds.map((id) => {
                const spec = INFRA_SPECS[id];
                const kind = spec.kind === 'ramp' ? 'build_ramp' : 'build_portal';
                const selected = isSelected(kind, id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      onSelectTool(
                        kind === 'build_ramp'
                          ? { kind: 'build_ramp', specId: id }
                          : { kind: 'build_portal', specId: id }
                      )
                    }
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      selected
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">{spec.name}</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox ? '2 tiles' : `$${spec.cost}M · 2 tiles`}
                    </div>
                  </button>
                );
              })}

              {(mode === 'streetcar' || mode === 'lrt') && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTool({
                        kind: 'build_island',
                        islandType: mode === 'lrt' ? 'centre_island' : 'side_pills',
                        tier: 0,
                      })
                    }
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('build_island')
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">ROW Stop / Island</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox
                        ? '0 & +1 stops'
                        : `$${INFRA_SPECS.streetcar_island.cost}M · 0 & +1`}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onStartSuggestRowStops(mode, 0)}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('suggest_row_stops', undefined, 0)
                        ? 'bg-emerald-600/25 border-emerald-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">Auto Surface Stops</div>
                    <div className="text-[10px] font-mono text-sky-300 mt-0.5">
                      Spacing · Tier 0
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onStartSuggestRowStops(mode, 1)}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('suggest_row_stops', undefined, 1)
                        ? 'bg-emerald-600/25 border-emerald-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">Auto Elev Stops</div>
                    <div className="text-[10px] font-mono text-sky-300 mt-0.5">
                      Spacing · Tier +1
                    </div>
                  </button>
                </>
              )}

              {mode === 'streetcar' && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectTool({
                      kind: 'build_bus_terminal',
                      terminalMode: 'streetcar',
                      step: 'draw_tiles',
                      expandTerminalId: null,
                      draftTiles: [],
                      draftStationTiles: [],
                      draftKissRideTiles: [],
                      drawPaintMode: 'bay',
                    })
                  }
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                    isSelected('build_bus_terminal')
                      ? 'bg-amber-600/25 border-amber-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">Streetcar Terminal</div>
                  <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                    {isSandbox
                      ? 'Freeform bays'
                      : `$${INFRA_SPECS.streetcar_terminal.costPerTile}M/bay`}
                  </div>
                </button>
              )}

              {mode === 'streetcar' && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectTool({
                      kind: 'build_loop',
                      tier: 0,
                      shape: '1x1',
                      orientation: 'H',
                    })
                  }
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                    isSelected('build_loop', undefined, 0) &&
                    activeTool?.kind === 'build_loop' &&
                    (activeTool.shape || '1x1') === '1x1'
                      ? 'bg-sky-600/25 border-sky-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">Loop (1×1)</div>
                  <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                    {isSandbox ? 'Streetcar' : `$${INFRA_SPECS.loop_turn.cost}M · SC`}
                  </div>
                </button>
              )}

              {(mode === 'streetcar' || mode === 'lrt') && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTool({
                        kind: 'build_loop',
                        tier: 0,
                        shape: '1x2',
                        orientation: 'H',
                      })
                    }
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('build_loop', undefined, 0) &&
                      activeTool?.kind === 'build_loop' &&
                      activeTool.shape === '1x2'
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">Compact Loop (1×2)</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox
                        ? 'SC / LRT'
                        : `$${(INFRA_SPECS.loop_turn.cost! * 1.4).toFixed(2)}M · SC/LRT`}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onSelectTool({
                        kind: 'build_loop',
                        tier: 1,
                        shape: '1x1',
                        orientation: 'H',
                      })
                    }
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('build_loop', undefined, 1)
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">Elev Loop (+1)</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox ? 'Tier +1' : '$1.45M · Tier +1'}
                    </div>
                  </button>
                </>
              )}

              {(mode === 'lrt' || mode === 'subway') && (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectTool({ kind: 'build_parkride' })}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('build_parkride')
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">Park &amp; Ride</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox ? 'Feeder lot' : `$${INFRA_SPECS.park_ride.cost}M`}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTool({ kind: 'build_kiss_ride' })}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('build_kiss_ride')
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">Kiss &amp; Ride</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox ? 'Road adj' : `$${INFRA_SPECS.kiss_ride.cost}M`}
                    </div>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Track Upgrades */}
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Track Upgrades &amp; Express
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_crossover' })}
                className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                  isSelected('upgrade_track', 'upgrade_crossover')
                    ? 'bg-sky-600/25 border-sky-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-[11px] font-bold leading-tight">Crossover (✕)</div>
                <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                  {isSandbox ? 'Rail turnback' : '$0.95M · Turnback'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_tail_track' })}
                className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                  isSelected('upgrade_track', 'upgrade_tail_track')
                    ? 'bg-sky-600/25 border-sky-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-[11px] font-bold leading-tight">Tail Track Stub</div>
                <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                  {isSandbox ? 'Auto-✕' : '$1.65M · Auto-✕'}
                </div>
              </button>

              {(mode === 'lrt' || mode === 'subway') && (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_3track' })}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('upgrade_track', 'upgrade_3track')
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">3-Track Express</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox ? 'Widen corridor' : '$1.8M/tile'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_4track' })}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      isSelected('upgrade_track', 'upgrade_4track')
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">4-Track Express</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                      {isSandbox ? 'Widen corridor' : '$3.4M/tile'}
                    </div>
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}

      <button
        type="button"
        onClick={() => onSelectTool({ kind: 'demolish' })}
        className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
          isSelected('demolish')
            ? 'bg-rose-600/30 border-rose-400 text-white'
            : 'bg-rose-950/30 border-rose-900/50 hover:border-rose-700 text-rose-200'
        }`}
      >
        <div>
          <div className="text-xs font-extrabold">Demolish / Remove Draft Item</div>
          <div className="text-[10px] font-mono text-amber-300">
            {isSandbox ? 'Clear built assets or draft items' : '50% Salvage on built assets'}
          </div>
        </div>
        <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
      </button>
    </>
  );
};
