import React from 'react';
import {
  ActiveTool,
  CapitalProject,
  GameState,
  TransitMode,
} from '../../types/game';
import {
  BUILD_TIME_HOURS_TESTING,
  computeProjectStats,
  ProjectPhaseItemKind,
} from '../../engine/projects';
import { getModeBuildColor, hexToRgba } from '../../utils/format';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Split,
  X,
} from 'lucide-react';
import { PhaseBoardDrawer } from './PhaseBoardDrawer';
import { DraftToolPalette } from './DraftToolPalette';
import { ProjectHubSection } from './ProjectHubSection';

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
              <PhaseBoardDrawer
                gameState={gameState}
                activeDraftProject={activeDraftProject}
                stats={stats}
                activeDraftPhaseIdx={activeDraftPhaseIdx}
                isSandbox={isSandbox}
                onSelectDraftPhaseIdx={onSelectDraftPhaseIdx}
                onMoveProjectItemToPhase={onMoveProjectItemToPhase}
                onLocateTile={onLocateTile}
              />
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

        <DraftToolPalette
          mode={mode}
          activeTool={activeTool}
          isSandbox={isSandbox}
          stationDepth={stationDepth}
          platformLayout={platformLayout}
          isSelected={isSelected}
          onSelectTool={onSelectTool}
          onSelectStationDepth={selectStationDepth}
          onSetPlatformLayout={setPlatformLayout}
          onStartSuggestRowStops={onStartSuggestRowStops}
        />
      </div>
    );
  }

  return (
    <ProjectHubSection
      gameState={gameState}
      projects={projects}
      isSandbox={isSandbox}
      isSelected={isSelected}
      onSelectTool={onSelectTool}
      onStartDraftProject={onStartDraftProject}
      onSplitProjectIntoPhases={onSplitProjectIntoPhases}
      onRenameProject={onRenameProject}
      onFinalizeProject={onFinalizeProject}
      onDiscardProject={onDiscardProject}
      onLocateProject={onLocateProject}
    />
  );
};
