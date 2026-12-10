import React from 'react';
import {
  ActiveTool,
  CapitalProject,
  GameState,
  INFRA_SPECS,
  TransitMode,
} from '../../types/game';
import { BUILD_TIME_HOURS_TESTING, computeProjectStats } from '../../engine/projects';
import { isFreeformCurvedSpec } from '../../engine/trackCurves';
import { getModeBuildColor, hexToRgba } from '../../utils/format';
import {
  ArrowLeft,
  Bus,
  CheckCircle2,
  Hammer,
  Layers,
  MapPin,
  Plus,
  Split,
  TrainFront,
  TramFront,
  Trash2,
  X,
} from 'lucide-react';

interface BuildNetworkPanelProps {
  gameState: GameState;
  activeTool: ActiveTool;
  activeDraftPhaseIdx: number;
  onSelectTool: (tool: ActiveTool) => void;
  onStartDraftProject: (mode: TransitMode) => void;
  onExitDraftMode: () => void;
  onSelectDraftPhaseIdx: (idx: number) => void;
  onAddPhaseToProject: (projectId: string) => void;
  onSplitProjectIntoPhases: (projectId: string) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onFinalizeProject: (projectId: string) => void;
  onDiscardProject: (projectId: string) => void;
  onLocateProject: (projectId: string) => void;
  onStartSuggestRowStops: (mode: 'streetcar' | 'lrt', tier: 0 | 1) => void;
}

const MODE_META: Record<
  TransitMode,
  { label: string; desc: string; borderCls: string; icon: React.ReactNode }
> = {
  bus: {
    label: 'Draft Bus Project',
    desc: 'Bus Terminals, Turnaround Loops, K&R Squares & Park-and-Ride Lots',
    borderCls: 'border-emerald-500/45 hover:border-emerald-400',
    icon: <Bus className="w-4 h-4 text-emerald-400" />,
  },
  streetcar: {
    label: 'Draft Streetcar Project',
    desc: 'Mixed/ROW Track, Safety Islands, Loops & Stations',
    borderCls: 'border-amber-500/45 hover:border-amber-400',
    icon: <TramFront className="w-4 h-4 text-amber-400" />,
  },
  lrt: {
    label: 'Draft LRT Project',
    desc: 'Elevated/Subsurface Guideways, Ramps, Loops & Stations',
    borderCls: 'border-orange-500/45 hover:border-orange-400',
    icon: <TrainFront className="w-4 h-4 text-orange-400" />,
  },
  subway: {
    label: 'Draft Subway Project',
    desc: 'Grade/Elev/Tunnel Tracks, 3D Boxes, Portals & Express',
    borderCls: 'border-rose-500/45 hover:border-rose-400',
    icon: <Layers className="w-4 h-4 text-rose-400" />,
  },
};

export const BuildNetworkPanel: React.FC<BuildNetworkPanelProps> = ({
  gameState,
  activeTool,
  activeDraftPhaseIdx,
  onSelectTool,
  onStartDraftProject,
  onExitDraftMode,
  onSelectDraftPhaseIdx,
  onAddPhaseToProject,
  onSplitProjectIntoPhases,
  onRenameProject,
  onFinalizeProject,
  onDiscardProject,
  onLocateProject,
  onStartSuggestRowStops,
}) => {
  const [stationDepth, setStationDepth] = React.useState<'elev' | 'surface' | 'ug' | 'shell'>('ug');
  const [platformLayout, setPlatformLayout] = React.useState<'island' | 'side'>('island');

  const projects = gameState.projects || [];
  const activeDraftProject: CapitalProject | null = gameState.activeDraftProjectId
    ? projects.find(
        (p) => p.id === gameState.activeDraftProjectId && p.status === 'drafting'
      ) || null
    : null;

  React.useEffect(() => {
    if (activeTool?.kind === 'build_station_shell') {
      setStationDepth('shell');
    } else if (activeTool?.kind === 'build_station') {
      setStationDepth(activeTool.tier === 1 ? 'elev' : 'surface');
      if (activeTool.platformLayout) setPlatformLayout(activeTool.platformLayout);
    } else if (
      activeTool?.kind === 'build_underground_station' ||
      activeTool?.kind === 'edit_station_box'
    ) {
      setStationDepth('ug');
    }
  }, [activeTool]);

  const isSelected = (kind: string, specId?: string, tier?: number) => {
    if (!activeTool || activeTool.kind !== kind) return false;
    if (specId && 'specId' in activeTool) return activeTool.specId === specId;
    if (tier !== undefined && 'tier' in activeTool) return activeTool.tier === tier;
    return true;
  };

  // Mode-narrowed tools when inside a Draft Project
  if (activeDraftProject) {
    const mode = activeDraftProject.mode;
    const modeColor = getModeBuildColor(gameState.settings, mode);
    const stats = computeProjectStats(gameState, activeDraftProject.id);
    const railSys: 'lrt_sc' | 'subway' = mode === 'subway' ? 'subway' : 'lrt_sc';

    const selectStationDepth = (depth: 'elev' | 'surface' | 'ug' | 'shell') => {
      setStationDepth(depth);
      if (depth === 'shell') {
        onSelectTool({ kind: 'build_station_shell' });
      } else if (depth === 'ug') {
        onSelectTool({ kind: 'build_underground_station', railSystem: railSys });
      } else {
        onSelectTool({
          kind: 'build_station',
          tier: depth === 'elev' ? 1 : 0,
          railSystem: railSys,
          platformLayout,
        });
      }
    };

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
      <div className="space-y-4">
        {/* Active Draft Header & Phase Selector */}
        <div
          className="p-3 rounded-xl border space-y-2.5"
          style={{
            borderColor: hexToRgba(modeColor, 0.68),
            background: `linear-gradient(135deg, ${hexToRgba(modeColor, 0.2)}, rgba(2, 6, 23, 0.85))`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExitDraftMode}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Projects</span>
            </button>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-100 flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: modeColor }}
              />
              <span>{mode.toUpperCase()} DRAFT</span>
            </span>
          </div>

          <input
            type="text"
            value={activeDraftProject.name}
            maxLength={48}
            onChange={(e) => onRenameProject(activeDraftProject.id, e.target.value)}
            className="w-full min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-extrabold text-white"
            aria-label="Project Name"
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Active Build Phase
              </span>
              <button
                type="button"
                onClick={() => {
                  onAddPhaseToProject(activeDraftProject.id);
                }}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Add Phase</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {activeDraftProject.phases.map((ph, idx) => {
                const phSummary = stats.byPhase[idx];
                const active = activeDraftPhaseIdx === idx;
                return (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => onSelectDraftPhaseIdx(idx)}
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold transition ${
                      active
                        ? 'bg-sky-600 border-sky-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {ph.name} ({phSummary?.itemCount || 0})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1 border-t border-slate-800/80">
            <span className="text-slate-300">
              {stats.itemCount} items ·{' '}
              <strong className="text-emerald-400">${stats.totalCost.toFixed(2)}M</strong>
            </span>
            <span className="text-amber-300">
              {(
                Math.max(1, Object.keys(stats.byPhase).length || 1) *
                BUILD_TIME_HOURS_TESTING
              ).toFixed(0)}
              h est.
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={stats.itemCount === 0}
              onClick={() => onFinalizeProject(activeDraftProject.id)}
              className="flex-1 min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finalize &amp; Start Construction</span>
            </button>
            {stats.itemCount >= 2 && activeDraftProject.phases.length < 2 && (
              <button
                type="button"
                onClick={() => onSplitProjectIntoPhases(activeDraftProject.id)}
                className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-amber-300 flex items-center gap-1"
                title="Split draft items into 2 sequential phases"
              >
                <Split className="w-3.5 h-3.5" />
                <span>2 Phases</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDiscardProject(activeDraftProject.id)}
              className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200"
              title="Discard Draft"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode-Filtered Infrastructure Tools */}
        {mode === 'bus' && (
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Bus Facilities &amp; Feeder Hubs
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                className={`col-span-1 sm:col-span-2 min-h-[48px] p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                  isSelected('build_bus_terminal')
                    ? 'bg-emerald-600/25 border-emerald-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold">Surface Bus Terminal (Freeform)</div>
                  <div className="text-[10.5px] text-slate-400">
                    Can snap to active/under-construction stations · Bus bays open once built
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-400 shrink-0">
                  ${INFRA_SPECS.bus_terminal.costPerTile}M/bay
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTool({ kind: 'build_loop', tier: 0 })}
                className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                  isSelected('build_loop', undefined, 0)
                    ? 'bg-emerald-600/25 border-emerald-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-xs font-bold">Bus Turnaround Loop</div>
                <div className="text-[11px] font-mono text-emerald-400">
                  ${INFRA_SPECS.loop_turn.cost}M · Non-road tile
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectTool({ kind: 'build_kiss_ride' })}
                className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                  isSelected('build_kiss_ride')
                    ? 'bg-sky-600/25 border-sky-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-xs font-bold">Kiss-and-Ride Square</div>
                <div className="text-[11px] font-mono text-emerald-400">
                  ${INFRA_SPECS.kiss_ride.cost}M · Must touch road
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectTool({ kind: 'build_parkride' })}
                className={`col-span-1 sm:col-span-2 min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                  isSelected('build_parkride')
                    ? 'bg-sky-600/25 border-sky-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-xs font-bold">Park-and-Ride Lot</div>
                <div className="text-[11px] font-mono text-emerald-400">
                  ${INFRA_SPECS.park_ride.cost}M · Non-road tile
                </div>
              </button>
            </div>
          </div>
        )}

        {mode !== 'bus' && (
          <>
            {/* Mode Tracks */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                {mode.toUpperCase()} Tracks (Tap or Drag)
              </div>
              <div className="grid grid-cols-1 gap-1.5">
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
                      className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                        selected
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{spec.name}</div>
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">
                          Tier {spec.tier! > 0 ? `+${spec.tier}` : spec.tier} · {spec.speed} km/h
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-emerald-400 shrink-0">
                        ${spec.costPerTile}M/tile
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode Stations */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {mode === 'subway' ? 'Heavy Rail Stations & Shell' : 'LRT & Streetcar Stations & Shell'}
              </div>
              <div
                className={`p-2.5 rounded-xl border space-y-2 transition ${
                  isRailStationToolActive
                    ? 'bg-sky-950/40 border-sky-400/80'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'shell', label: 'Station Shell', cost: '$2.0M · Hub' },
                      { id: 'elev', label: 'Elevated (+1)', cost: '$3.2M · Plat' },
                      { id: 'surface', label: 'Surface (0)', cost: '$2.4M · Plat' },
                      { id: 'ug', label: 'Underground', cost: 'From $8M · 3D' },
                    ] as const
                  ).map((d) => {
                    const active = stationDepth === d.id && isRailStationToolActive;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => selectStationDepth(d.id)}
                        className={`min-h-[44px] px-2 py-1.5 rounded-lg border text-left transition ${
                          active
                            ? 'bg-emerald-600/30 border-emerald-400 text-white'
                            : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-[10.5px] font-bold leading-tight">{d.label}</div>
                        <div className="text-[9.5px] font-mono text-emerald-400 mt-0.5">{d.cost}</div>
                      </button>
                    );
                  })}
                </div>

                {(stationDepth === 'elev' || stationDepth === 'surface') && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                    <span className="text-[10px] font-bold text-slate-400">Platform Layout:</span>
                    <div className="grid grid-cols-2 gap-1">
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
                            setPlatformLayout(opt.id);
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
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Transitions, Loops &amp; Station Ancillaries
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        selected
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold leading-snug">{spec.name}</div>
                      <div className="text-[11px] font-mono text-emerald-400">${spec.cost}M (2 tiles)</div>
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
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('build_island')
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">ROW Stop / Safety Island</div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        ${INFRA_SPECS.streetcar_island.cost}M · Side / Centre (0 &amp; +1)
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartSuggestRowStops(mode, 0)}
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('suggest_row_stops', undefined, 0)
                          ? 'bg-emerald-600/25 border-emerald-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">Suggest Surface ROW Stops</div>
                      <div className="text-[11px] font-mono text-sky-300">
                        Auto-spacing · Tier 0
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartSuggestRowStops(mode, 1)}
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('suggest_row_stops', undefined, 1)
                          ? 'bg-emerald-600/25 border-emerald-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">Suggest Elevated Stops</div>
                      <div className="text-[11px] font-mono text-sky-300">
                        Auto-spacing · Tier +1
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
                    className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                      isSelected('build_bus_terminal')
                        ? 'bg-amber-600/25 border-amber-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold">Streetcar Terminal</div>
                    <div className="text-[11px] font-mono text-emerald-400">
                      ${INFRA_SPECS.streetcar_terminal.costPerTile}M/bay · Freeform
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
                    className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                      isSelected('build_loop', undefined, 0) &&
                      activeTool?.kind === 'build_loop' &&
                      (activeTool.shape || '1x1') === '1x1'
                        ? 'bg-sky-600/25 border-sky-400 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold">Streetcar Loop (1×1)</div>
                    <div className="text-[11px] font-mono text-emerald-400">
                      ${INFRA_SPECS.loop_turn.cost}M · Streetcar only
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
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('build_loop', undefined, 0) &&
                        activeTool?.kind === 'build_loop' &&
                        activeTool.shape === '1x2'
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">Compact Loop (1×2)</div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        ${(INFRA_SPECS.loop_turn.cost! * 1.4).toFixed(2)}M · SC / LRT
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
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('build_loop', undefined, 1)
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">Elevated Loop (+1)</div>
                      <div className="text-[11px] font-mono text-emerald-400">$1.45M</div>
                    </button>
                  </>
                )}

                {(mode === 'lrt' || mode === 'subway') && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectTool({ kind: 'build_parkride' })}
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('build_parkride')
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">Park-and-Ride Lot</div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        ${INFRA_SPECS.park_ride.cost}M
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectTool({ kind: 'build_kiss_ride' })}
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('build_kiss_ride')
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">Kiss-and-Ride Square</div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        ${INFRA_SPECS.kiss_ride.cost}M
                      </div>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Track Upgrades */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Track Upgrades &amp; Express Corridors
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_crossover' })}
                  className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                    isSelected('upgrade_track', 'upgrade_crossover')
                      ? 'bg-sky-600/25 border-sky-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">Crossover Switch (✕)</div>
                  <div className="text-[11px] font-mono text-emerald-400">$0.95M · Rail turnback</div>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_tail_track' })}
                  className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                    isSelected('upgrade_track', 'upgrade_tail_track')
                      ? 'bg-sky-600/25 border-sky-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">Tail / Pocket Track Stub</div>
                  <div className="text-[11px] font-mono text-emerald-400">$1.65M · Auto-✕</div>
                </button>

                {(mode === 'lrt' || mode === 'subway') && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_3track' })}
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('upgrade_track', 'upgrade_3track')
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">3-Track Express</div>
                      <div className="text-[11px] font-mono text-emerald-400">$1.8M/tile</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectTool({ kind: 'upgrade_track', specId: 'upgrade_4track' })}
                      className={`min-h-[46px] p-2.5 rounded-xl border text-left transition ${
                        isSelected('upgrade_track', 'upgrade_4track')
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">4-Track Express</div>
                      <div className="text-[11px] font-mono text-emerald-400">$3.4M/tile</div>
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
          className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
            isSelected('demolish')
              ? 'bg-rose-600/30 border-rose-400 text-white'
              : 'bg-rose-950/30 border-rose-900/50 hover:border-rose-700 text-rose-200'
          }`}
        >
          <div>
            <div className="text-xs font-extrabold">Demolish / Remove Draft Item</div>
            <div className="text-[10.5px] font-mono text-amber-300">50% Salvage on built assets</div>
          </div>
          <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
        </button>
      </div>
    );
  }

  // Capital Projects Hub (No active draft open)
  const draftAndActive = projects.filter((p) => p.status !== 'complete');
  const completedProjects = projects.filter((p) => p.status === 'complete').slice(-4).reverse();

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
          Start Capital Construction Project
        </div>
        <p className="text-[11px] text-slate-400 mb-2.5 leading-snug">
          Draft infrastructure by mode, split into phases if desired, then finalize to begin construction (1h test build time). Depots &amp; curb-stop bus routes remain instant.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(['bus', 'streetcar', 'lrt', 'subway'] as TransitMode[]).map((m) => {
            const meta = MODE_META[m];
            const mColor = getModeBuildColor(gameState.settings, m);
            const existingDraft = projects.find((p) => p.status === 'drafting' && p.mode === m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => onStartDraftProject(m)}
                style={{
                  borderColor: hexToRgba(mColor, 0.6),
                  background: `linear-gradient(135deg, ${hexToRgba(mColor, 0.14)}, rgba(2, 6, 23, 0.9))`,
                }}
                className="min-h-[54px] p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 hover:brightness-110"
              >
                <div className="mt-0.5 shrink-0">{meta.icon}</div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: mColor }}
                    />
                    <span>{existingDraft ? `Resume ${m.toUpperCase()} Draft` : meta.label}</span>
                  </div>
                  <div className="text-[10.5px] text-slate-400 leading-snug">{meta.desc}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Mode-Neutral Station Hub Shell Quick Placement */}
        <button
          type="button"
          onClick={() => onSelectTool({ kind: 'build_station_shell' })}
          className={`mt-2 w-full min-h-[46px] px-3 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
            isSelected('build_station_shell')
              ? 'bg-sky-600/25 border-sky-400 text-white'
              : 'bg-slate-950/75 border-slate-800 hover:border-sky-500/60 text-slate-200'
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-extrabold">Place Mode-Neutral Station Shell (1×1)</div>
            <div className="text-[10.5px] text-slate-400">
              Street-level entrance box ready for LRT, Streetcar, or Subway platforms
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-400 shrink-0">$2.00M</span>
        </button>
      </div>

      {/* Active Construction & Saved Drafts */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Active Construction &amp; Drafts ({draftAndActive.length})
        </div>

        {draftAndActive.length === 0 ? (
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
            No projects drafted or under construction. Pick one of the 4 mode project buttons above to plan new lines or terminals.
          </div>
        ) : (
          <div className="space-y-2">
            {draftAndActive.map((proj) => {
              const stats = computeProjectStats(gameState, proj.id);
              const isDraft = proj.status === 'drafting';
              return (
                <div
                  key={proj.id}
                  className={`p-3 rounded-xl border space-y-2 ${
                    isDraft
                      ? 'bg-sky-950/25 border-sky-500/45'
                      : 'bg-orange-950/20 border-orange-500/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {!isDraft && <Hammer className="w-3.5 h-3.5 text-orange-400 shrink-0" />}
                      <input
                        type="text"
                        value={proj.name}
                        maxLength={48}
                        onChange={(e) => onRenameProject(proj.id, e.target.value)}
                        className="w-full min-w-0 bg-slate-900/90 border border-slate-700 rounded px-2 py-1 text-xs font-extrabold text-white"
                      />
                    </div>
                    <span className="text-[11px] font-mono font-bold text-emerald-400 shrink-0">
                      ${(isDraft ? stats.totalCost : proj.estimatedCost).toFixed(2)}M
                    </span>
                  </div>

                  {/* Phase Progress Rows */}
                  <div className="space-y-1">
                    {proj.phases.map((ph, idx) => {
                      const pct =
                        ph.status === 'complete'
                          ? 100
                          : ph.status === 'queued'
                          ? 0
                          : Math.round(
                              ((ph.totalHours - ph.remainingHours) / Math.max(0.01, ph.totalHours)) *
                                100
                            );
                      const phItems = stats.byPhase[idx]?.itemCount || 0;
                      return (
                        <div key={ph.id} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-300">
                            <span>
                              {ph.name} ({phItems} items)
                            </span>
                            <span className="font-mono text-orange-300">
                              {ph.status === 'complete'
                                ? 'Open'
                                : ph.status === 'queued'
                                ? 'Queued'
                                : isDraft
                                ? `${ph.totalHours.toFixed(0)}h est`
                                : `${Math.ceil(ph.remainingHours * 60)}m left`}
                            </span>
                          </div>
                          {!isDraft && (
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full transition-all ${
                                  ph.status === 'complete' ? 'bg-emerald-500' : 'bg-orange-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {isDraft ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartDraftProject(proj.mode)}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-[11px] font-bold text-white"
                        >
                          Edit Draft
                        </button>
                        <button
                          type="button"
                          disabled={stats.itemCount === 0}
                          onClick={() => onFinalizeProject(proj.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-[11px] font-extrabold text-white"
                        >
                          Start Construction
                        </button>
                        <button
                          type="button"
                          onClick={() => onDiscardProject(proj.id)}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-900/70 text-[11px] font-bold text-rose-200"
                        >
                          Discard
                        </button>
                      </>
                    ) : (
                      <>
                        {proj.phases.length < 2 && stats.itemCount >= 2 && (
                          <button
                            type="button"
                            onClick={() => onSplitProjectIntoPhases(proj.id)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-amber-300 flex items-center gap-1"
                          >
                            <Split className="w-3 h-3" />
                            <span>Split into 2 Phases</span>
                          </button>
                        )}
                      </>
                    )}
                    {stats.anchorTile && (
                      <button
                        type="button"
                        onClick={() => onLocateProject(proj.id)}
                        className="ml-auto px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-sky-300 flex items-center gap-1"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Locate</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {completedProjects.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            Recently Completed
          </div>
          {completedProjects.map((proj) => (
            <div
              key={proj.id}
              className="px-3 py-1.5 rounded-lg bg-slate-950/60 border border-emerald-500/25 flex items-center justify-between text-[11px]"
            >
              <span className="font-bold text-emerald-300 truncate">{proj.name}</span>
              <span className="font-mono text-slate-400 shrink-0">
                ${proj.estimatedCost.toFixed(2)}M · Open
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Quick Demolish access */}
      <button
        type="button"
        onClick={() => onSelectTool({ kind: 'demolish' })}
        className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
          isSelected('demolish')
            ? 'bg-rose-600/30 border-rose-400 text-white'
            : 'bg-rose-950/30 border-rose-900/50 hover:border-rose-700 text-rose-200'
        }`}
      >
        <div>
          <div className="text-xs font-extrabold">Demolish</div>
          <div className="text-[11px] font-mono text-amber-300">50% Salvage</div>
        </div>
        <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
      </button>
    </div>
  );
};
