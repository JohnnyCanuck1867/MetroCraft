import React from 'react';
import {
  ActiveTool,
  CapitalProject,
  GameState,
  INFRA_SPECS,
  TransitMode,
} from '../../types/game';
import {
  BUILD_TIME_HOURS_TESTING,
  computeProjectStats,
  listProjectItems,
  ProjectPhaseItemKind,
} from '../../engine/projects';
import { isFreeformCurvedSpec } from '../../engine/trackCurves';
import { getModeBuildColor, hexToRgba } from '../../utils/format';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Hammer,
  Layers,
  MapPin,
  Plus,
  RotateCw,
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
  onMoveProjectItemToPhase: (
    projectId: string,
    kind: ProjectPhaseItemKind,
    itemId: string,
    targetPhaseIdx: number,
    stationId?: string
  ) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onFinalizeProject: (projectId: string) => void;
  onDiscardProject: (projectId: string) => void;
  onLocateProject: (projectId: string) => void;
  onLocateTile?: (x: number, y: number) => void;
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
  onMoveProjectItemToPhase,
  onRenameProject,
  onFinalizeProject,
  onDiscardProject,
  onLocateProject,
  onLocateTile,
  onStartSuggestRowStops,
}) => {
  const [stationDepth, setStationDepth] = React.useState<'elev' | 'surface' | 'ug' | 'shell'>('ug');
  const [platformLayout, setPlatformLayout] = React.useState<'island' | 'side'>('island');
  const [phaseBoardOpen, setPhaseBoardOpen] = React.useState<boolean>(true);

  const isSandbox = gameState.gameMode === 'sandbox';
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
      <div className="space-y-3">
        {/* Active Draft Header & Phase Selector */}
        <div
          className="p-2.5 rounded-xl border space-y-2"
          style={{
            borderColor: hexToRgba(modeColor, 0.68),
            background: `linear-gradient(135deg, ${hexToRgba(modeColor, 0.2)}, rgba(14, 18, 24, 0.92))`,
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
            className="w-full min-h-[32px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-extrabold text-white"
            aria-label="Project Name"
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => setPhaseBoardOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:text-white cursor-pointer"
                aria-expanded={phaseBoardOpen}
              >
                {phaseBoardOpen ? (
                  <ChevronUp className="w-3 h-3 text-sky-400" />
                ) : (
                  <ChevronDown className="w-3 h-3 text-sky-400" />
                )}
                <span>Build Phases ({activeDraftProject.phases.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddPhaseToProject(activeDraftProject.id);
                }}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Phase</span>
              </button>
            </div>

            {!phaseBoardOpen ? (
              <div className="flex flex-wrap gap-1">
                {activeDraftProject.phases.map((ph, idx) => {
                  const phSummary = stats.byPhase[idx];
                  const active = activeDraftPhaseIdx === idx;
                  return (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => onSelectDraftPhaseIdx(idx)}
                      className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold transition cursor-pointer ${
                        active
                          ? 'bg-sky-600 border-sky-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {ph.name} ({phSummary?.itemCount || 0})
                      {!isSandbox && phSummary?.cost ? ` · $${phSummary.cost.toFixed(1)}M` : ''}
                    </button>
                  );
                })}
              </div>
            ) : (
              (() => {
                const allItems = listProjectItems(gameState, activeDraftProject.id);
                const maxPhase = activeDraftProject.phases.length - 1;
                const colCount = Math.min(4, Math.max(1, activeDraftProject.phases.length));
                const renderKindIcon = (kind: ProjectPhaseItemKind, isUpgrade?: boolean) => {
                  const isStnUpgrade =
                    kind === 'station_platform' ||
                    kind === 'station_retail' ||
                    kind === 'station_washroom' ||
                    kind === 'station_corridor' ||
                    kind === 'terminal_retail' ||
                    Boolean(isUpgrade);
                  if (kind === 'station') {
                    return (
                      <span
                        className="w-4 h-4 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 inline-flex items-center justify-center shrink-0 text-[8.5px] font-extrabold"
                        title="New Station"
                      >
                        S
                      </span>
                    );
                  }
                  if (isStnUpgrade) {
                    return (
                      <span
                        className="relative w-4 h-4 rounded bg-sky-500/20 border border-sky-400/55 text-sky-200 inline-flex items-center justify-center shrink-0 text-[8px] font-extrabold"
                        title="Station / Track Upgrade"
                      >
                        {kind === 'track_upgrade' ? 'T' : 'S'}
                        <ArrowUpRight className="w-2.5 h-2.5 text-amber-300 absolute -top-1 -right-1 drop-shadow" />
                      </span>
                    );
                  }
                  if (kind === 'corridor' || kind === 'track') {
                    return (
                      <span
                        className="w-4 h-4 rounded bg-amber-500/15 border border-amber-400/45 text-amber-300 inline-flex items-center justify-center shrink-0"
                        title="Track Corridor"
                      >
                        <TrainFront className="w-2.5 h-2.5" />
                      </span>
                    );
                  }
                  if (kind === 'portal') {
                    return (
                      <span
                        className="w-4 h-4 rounded bg-violet-500/20 border border-violet-400/50 text-violet-300 inline-flex items-center justify-center shrink-0 text-[9px] font-extrabold"
                        title="Portal / Ramp"
                      >
                        ⇅
                      </span>
                    );
                  }
                  if (kind === 'loop') {
                    return (
                      <span
                        className="w-4 h-4 rounded bg-orange-500/20 border border-orange-400/50 text-orange-300 inline-flex items-center justify-center shrink-0"
                        title="Turnaround Loop"
                      >
                        <RotateCw className="w-2.5 h-2.5" />
                      </span>
                    );
                  }
                  return (
                    <span
                      className="w-4 h-4 rounded bg-slate-700/60 border border-slate-500/50 text-slate-200 inline-flex items-center justify-center shrink-0 text-[8.5px] font-extrabold"
                      title={kind}
                    >
                      {kind === 'bus_terminal' ? 'B' : kind === 'island' ? 'I' : 'P'}
                    </span>
                  );
                };

                return (
                  <div className="overflow-x-auto pb-1 -mx-0.5 px-0.5">
                    <div
                      className="grid gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${colCount}, minmax(148px, 1fr))`,
                        gridAutoFlow: activeDraftProject.phases.length > 4 ? 'column' : 'row',
                        gridAutoColumns: 'minmax(148px, 1fr)',
                      }}
                    >
                      {activeDraftProject.phases.map((ph, idx) => {
                        const phSummary = stats.byPhase[idx];
                        const phaseItems = allItems.filter((it) => it.phaseIdx === idx);
                        const active = activeDraftPhaseIdx === idx;
                        return (
                          <div
                            key={ph.id}
                            className={`rounded-lg border flex flex-col max-h-[196px] overflow-hidden ${
                              active
                                ? 'border-sky-400/90 bg-slate-950/95 shadow-[0_0_0_1px_rgba(56,189,248,0.3)]'
                                : 'border-slate-700/80 bg-slate-950/80'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectDraftPhaseIdx(idx)}
                              className={`w-full px-2 py-1 text-left border-b flex items-center justify-between gap-1 cursor-pointer shrink-0 ${
                                active
                                  ? 'bg-sky-600/35 border-sky-400/50 text-white'
                                  : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800/80'
                              }`}
                              title={`Set ${ph.name} as active build phase`}
                            >
                              <span className="text-[10px] font-extrabold truncate">
                                {ph.name} ({phSummary?.itemCount || 0})
                              </span>
                              {!isSandbox && (
                                <span className="text-[9px] font-mono text-emerald-300 shrink-0 tabular-nums">
                                  ${(phSummary?.cost || 0).toFixed(1)}M
                                </span>
                              )}
                            </button>

                            <div className="p-1 space-y-1 overflow-y-auto flex-1">
                              {phaseItems.length === 0 ? (
                                <div className="px-1 py-2 text-[9.5px] text-slate-500 text-center">
                                  Empty phase
                                </div>
                              ) : (
                                phaseItems.map((it) => (
                                  <div
                                    key={it.key}
                                    className="rounded border border-slate-800 bg-slate-900/90 px-1.5 py-1 space-y-0.5"
                                  >
                                    <div className="flex items-start gap-1">
                                      <div className="pt-0.5">
                                        {renderKindIcon(it.kind, it.isUpgrade)}
                                      </div>
                                      <div className="min-w-0 flex-1 leading-tight">
                                        <div className="text-[10px] font-bold text-slate-100 truncate">
                                          {it.label}
                                        </div>
                                        {it.sublabel && (
                                          <div className="text-[8.5px] text-slate-400 truncate">
                                            {it.sublabel}
                                            {!isSandbox && it.cost > 0
                                              ? ` · $${it.cost.toFixed(1)}M`
                                              : ''}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-1 pt-0.5">
                                      <div className="flex items-center gap-1 min-w-0">
                                        {onLocateTile &&
                                          it.x !== undefined &&
                                          it.y !== undefined && (
                                            <button
                                              type="button"
                                              onClick={() => onLocateTile(it.x!, it.y!)}
                                              className="p-0.5 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer shrink-0"
                                              title={`Locate ${it.label} on map`}
                                              aria-label={`Locate ${it.label} on map`}
                                            >
                                              <MapPin className="w-2.5 h-2.5" />
                                            </button>
                                          )}
                                        {it.warning && (
                                          <span
                                            className="inline-flex items-center gap-0.5 text-[8px] font-bold text-amber-300 truncate"
                                            title={it.warning}
                                          >
                                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                            <span className="truncate">No ✕/tail</span>
                                          </span>
                                        )}
                                      </div>
                                      {maxPhase > 0 && (
                                        <div className="flex items-center gap-0.5 shrink-0">
                                          <button
                                            type="button"
                                            disabled={idx <= 0}
                                            onClick={() =>
                                              onMoveProjectItemToPhase(
                                                activeDraftProject.id,
                                                it.kind,
                                                it.itemId,
                                                idx - 1,
                                                it.stationId
                                              )
                                            }
                                            className="p-0.5 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-sky-300 cursor-pointer"
                                            title={`Move to Phase ${idx}`}
                                            aria-label={`Move ${it.label} to previous phase`}
                                          >
                                            <ChevronLeft className="w-2.5 h-2.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={idx >= maxPhase}
                                            onClick={() =>
                                              onMoveProjectItemToPhase(
                                                activeDraftProject.id,
                                                it.kind,
                                                it.itemId,
                                                idx + 1,
                                                it.stationId
                                              )
                                            }
                                            className="p-0.5 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-sky-300 cursor-pointer"
                                            title={`Move to Phase ${idx + 2}`}
                                            aria-label={`Move ${it.label} to next phase`}
                                          >
                                            <ChevronRight className="w-2.5 h-2.5" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1 border-t border-slate-800/80">
            <span className="text-slate-300">
              {stats.itemCount} items
              {!isSandbox && (
                <>
                  {' '}
                  · <strong className="text-emerald-400">${stats.totalCost.toFixed(2)}M</strong>
                </>
              )}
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
              className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finalize &amp; Start</span>
            </button>
            {stats.itemCount >= 2 && activeDraftProject.phases.length < 2 && (
              <button
                type="button"
                onClick={() => onSplitProjectIntoPhases(activeDraftProject.id)}
                className="min-h-[34px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-amber-300 flex items-center gap-1"
                title="Split draft items into 2 sequential phases"
              >
                <Split className="w-3.5 h-3.5" />
                <span>2 Phases</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDiscardProject(activeDraftProject.id)}
              className="min-h-[34px] px-2 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200"
              title="Discard Draft"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode-Filtered Infrastructure Tools */}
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
                <div className="text-[10.5px] font-mono text-emerald-400 shrink-0">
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
                        onClick={() => selectStationDepth(d.id)}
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
      </div>
    );
  }

  // Capital Projects Hub (No active draft open)
  const draftAndActive = projects.filter((p) => p.status !== 'complete');
  const completedProjects = projects.filter((p) => p.status === 'complete').slice(-4).reverse();

  return (
    <div className="space-y-3">
      <div>
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">
          Start Capital Construction Project
        </div>
        <p className="text-[10.5px] text-slate-400 mb-2 leading-snug">
          Draft infrastructure by mode, split phases, then finalize to build. Depots &amp; curb bus routes remain instant.
        </p>

        <div className="grid grid-cols-2 gap-1.5">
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
                  background: `linear-gradient(135deg, ${hexToRgba(mColor, 0.14)}, rgba(14, 18, 24, 0.94))`,
                }}
                className="min-h-[52px] p-2 rounded-xl border text-left transition flex items-start gap-2 hover:brightness-110"
              >
                <div className="mt-0.5 shrink-0">{meta.icon}</div>
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold text-white flex items-center gap-1 leading-tight">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: mColor }}
                    />
                    <span>{existingDraft ? `Resume ${m.toUpperCase()}` : meta.label.replace(' Project', '')}</span>
                  </div>
                  <div className="text-[9.5px] text-slate-400 leading-tight mt-0.5 line-clamp-2">
                    {meta.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Mode-Neutral Station Hub Shell Quick Placement */}
        <button
          type="button"
          onClick={() => onSelectTool({ kind: 'build_station_shell' })}
          className={`mt-1.5 w-full min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
            isSelected('build_station_shell')
              ? 'bg-sky-600/25 border-sky-400 text-white'
              : 'bg-slate-950/75 border-slate-800 hover:border-sky-500/60 text-slate-200'
          }`}
        >
          <div className="min-w-0">
            <div className="text-[11.5px] font-extrabold leading-tight">
              Station Entrance Shell (1×1)
            </div>
            <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
              Street entrance ready for LRT, SC, or Subway platforms
            </div>
          </div>
          {!isSandbox && (
            <span className="text-[11px] font-mono font-bold text-emerald-400 shrink-0">$2.00M</span>
          )}
        </button>
      </div>

      {/* Active Construction & Saved Drafts */}
      <div className="space-y-1.5">
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
          Active Construction &amp; Drafts ({draftAndActive.length})
        </div>

        {draftAndActive.length === 0 ? (
          <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400">
            No projects drafted or under construction. Pick one of the 4 mode buttons above to start planning.
          </div>
        ) : (
          <div className="space-y-1.5">
            {draftAndActive.map((proj) => {
              const stats = computeProjectStats(gameState, proj.id);
              const isDraft = proj.status === 'drafting';
              return (
                <div
                  key={proj.id}
                  className={`p-2.5 rounded-xl border space-y-1.5 ${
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
                    {!isSandbox && (
                      <span className="text-[11px] font-mono font-bold text-emerald-400 shrink-0">
                        ${(isDraft ? stats.totalCost : proj.estimatedCost).toFixed(2)}M
                      </span>
                    )}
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
                {isSandbox ? 'Open' : `$${proj.estimatedCost.toFixed(2)}M · Open`}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Quick Demolish access */}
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
          <div className="text-xs font-extrabold">Demolish</div>
          <div className="text-[10.5px] font-mono text-amber-300">
            {isSandbox ? 'Remove built assets' : '50% Salvage'}
          </div>
        </div>
        <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
      </button>
    </div>
  );
};
