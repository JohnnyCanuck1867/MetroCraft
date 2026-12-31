import React from 'react';
import { ActiveTool, CapitalProject, GameState, TransitMode } from '../../types/game';
import { computeProjectStats } from '../../engine/projects';
import { getModeBuildColor, hexToRgba } from '../../utils/format';
import {
  Bus,
  Hammer,
  Layers,
  MapPin,
  Split,
  TrainFront,
  TramFront,
  Trash2,
} from 'lucide-react';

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

interface ProjectHubSectionProps {
  gameState: GameState;
  projects: CapitalProject[];
  isSandbox: boolean;
  isSelected: (kind: string, specId?: string, tier?: number) => boolean;
  onSelectTool: (tool: ActiveTool) => void;
  onStartDraftProject: (mode: TransitMode) => void;
  onSplitProjectIntoPhases: (projectId: string) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onFinalizeProject: (projectId: string) => void;
  onDiscardProject: (projectId: string) => void;
  onLocateProject: (projectId: string) => void;
}

export const ProjectHubSection: React.FC<ProjectHubSectionProps> = ({
  gameState,
  projects,
  isSandbox,
  isSelected,
  onSelectTool,
  onStartDraftProject,
  onSplitProjectIntoPhases,
  onRenameProject,
  onFinalizeProject,
  onDiscardProject,
  onLocateProject,
}) => {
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
