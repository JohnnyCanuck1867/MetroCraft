import React from 'react';
import { CapitalProject, GameState } from '../../types/game';
import {
  ProjectCostSummary,
  ProjectPhaseItemKind,
  listProjectItems,
} from '../../engine/projects';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  RotateCw,
  TrainFront,
} from 'lucide-react';

interface PhaseBoardDrawerProps {
  gameState: GameState;
  activeDraftProject: CapitalProject;
  stats: ProjectCostSummary;
  activeDraftPhaseIdx: number;
  isSandbox: boolean;
  onSelectDraftPhaseIdx: (idx: number) => void;
  onMoveProjectItemToPhase: (
    projectId: string,
    kind: ProjectPhaseItemKind,
    itemId: string,
    targetPhaseIdx: number,
    stationId?: string
  ) => void;
  onLocateTile?: (x: number, y: number) => void;
}

function renderKindIcon(kind: ProjectPhaseItemKind, isUpgrade?: boolean) {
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
}

export const PhaseBoardDrawer: React.FC<PhaseBoardDrawerProps> = ({
  gameState,
  activeDraftProject,
  stats,
  activeDraftPhaseIdx,
  isSandbox,
  onSelectDraftPhaseIdx,
  onMoveProjectItemToPhase,
  onLocateTile,
}) => {
  const allItems = listProjectItems(gameState, activeDraftProject.id);
  const maxPhase = activeDraftProject.phases.length - 1;
  const colCount = Math.min(4, Math.max(1, activeDraftProject.phases.length));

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
};
