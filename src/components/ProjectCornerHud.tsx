import React, { useEffect, useState } from 'react';
import { GameState } from '../types/game';
import { BUILD_TIME_HOURS_TESTING, computeProjectStats } from '../engine/projects';
import { getModeBuildColor, hexToRgba } from '../utils/format';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderKanban,
  Hammer,
  X,
} from 'lucide-react';

interface ProjectCornerHudProps {
  gameState: GameState;
  activeDraftPhaseIdx: number;
  hasActiveTool?: boolean;
  onFinalizeProject: (projectId: string) => void;
  onDiscardProject: (projectId: string) => void;
  onOpenProjectsDrawer: () => void;
  topOffsetPx?: number;
}

function formatRemainingTime(hours: number): string {
  const mins = Math.max(1, Math.ceil(hours * 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export const ProjectCornerHud: React.FC<ProjectCornerHudProps> = ({
  gameState,
  activeDraftPhaseIdx,
  hasActiveTool = false,
  onFinalizeProject,
  onDiscardProject,
  onOpenProjectsDrawer,
  topOffsetPx = 112,
}) => {
  const [expanded, setExpanded] = useState<boolean>(!hasActiveTool);

  useEffect(() => {
    setExpanded(!hasActiveTool);
  }, [hasActiveTool]);

  const projects = gameState.projects || [];
  const activeDraft = gameState.activeDraftProjectId
    ? projects.find((p) => p.id === gameState.activeDraftProjectId && p.status === 'drafting') ||
      null
    : null;

  const activeConstruction = projects.filter((p) => p.status === 'active');

  if (!activeDraft && activeConstruction.length === 0) {
    return null;
  }

  if (activeDraft) {
    const stats = computeProjectStats(gameState, activeDraft.id);
    const phaseCount = Math.max(1, Object.keys(stats.byPhase).length || activeDraft.phases.length);
    const totalEstHours = phaseCount * BUILD_TIME_HOURS_TESTING;
    const currentPhase = activeDraft.phases[activeDraftPhaseIdx] || activeDraft.phases[0];
    const modeCol = getModeBuildColor(gameState.settings, activeDraft.mode);

    if (!expanded) {
      return (
        <div
          style={{ top: `${topOffsetPx}px` }}
          className="fixed left-2.5 sm:left-4 z-20 pointer-events-auto"
        >
          <div
            className="h-[40px] max-w-[164px] sm:max-w-[230px] rounded-full backdrop-blur-md border shadow-lg px-2 flex items-center gap-1.5"
            style={{
              borderColor: hexToRgba(modeCol, 0.72),
              background: `linear-gradient(135deg, ${hexToRgba(modeCol, 0.24)}, rgba(15, 23, 42, 0.94))`,
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: modeCol }}
            />
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="min-w-0 flex items-center gap-1 text-[10.5px] font-mono font-bold tabular-nums text-white"
              title="Expand draft project controls"
            >
              <span className="truncate">${stats.totalCost.toFixed(1)}M</span>
              <ChevronDown className="w-3 h-3 text-slate-300 shrink-0" />
            </button>
            <button
              type="button"
              disabled={stats.itemCount === 0}
              onClick={() => onFinalizeProject(activeDraft.id)}
              className="h-[28px] px-2 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-[10.5px] font-extrabold text-white flex items-center gap-1 shrink-0 transition"
              title="Finalize & Start Construction"
            >
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span>Build</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        style={{ top: `${topOffsetPx}px` }}
        className="fixed left-2.5 sm:left-4 z-20 pointer-events-auto w-[244px] sm:w-[288px]"
      >
        <div
          className="rounded-xl backdrop-blur-md border shadow-2xl px-3 py-2 space-y-2"
          style={{
            borderColor: hexToRgba(modeCol, 0.72),
            background: `linear-gradient(135deg, ${hexToRgba(modeCol, 0.22)}, rgba(15, 23, 42, 0.95))`,
          }}
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-200">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: modeCol }}
                />
                <span className="truncate">
                  {activeDraft.mode.toUpperCase()} · {currentPhase?.name || 'Phase 1'}
                </span>
              </div>
              <div className="text-xs font-extrabold text-white truncate">
                {activeDraft.name}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onOpenProjectsDrawer}
                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-200"
                title="Manage Phases & Tools"
              >
                Manage
              </button>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1 rounded-md bg-slate-800/85 hover:bg-slate-700 text-slate-300"
                title="Collapse Project Pill"
                aria-label="Collapse Project Pill"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-mono tabular-nums bg-slate-950/80 border border-slate-800 rounded-lg px-2 py-1">
            <div>
              <div className="text-[9px] font-sans uppercase text-slate-400">Items</div>
              <div className="font-bold text-white">{stats.itemCount}</div>
            </div>
            <div>
              <div className="text-[9px] font-sans uppercase text-slate-400">Est. Cost</div>
              <div className="font-bold text-emerald-400">${stats.totalCost.toFixed(2)}M</div>
            </div>
            <div>
              <div className="text-[9px] font-sans uppercase text-slate-400">Build</div>
              <div className="font-bold text-amber-300">{totalEstHours.toFixed(0)}h</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={stats.itemCount === 0}
              onClick={() => onFinalizeProject(activeDraft.id)}
              className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-extrabold text-white flex items-center justify-center gap-1 transition"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Finalize &amp; Build</span>
            </button>
            <button
              type="button"
              onClick={() => onDiscardProject(activeDraft.id)}
              className="min-h-[32px] px-2 rounded-lg bg-slate-800 hover:bg-rose-900/70 border border-slate-700 text-[11px] font-bold text-rose-200 flex items-center justify-center"
              title="Discard Draft Project"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const primary = activeConstruction[0];
  const buildingPhase =
    primary.phases.find((p) => p.status === 'building') || primary.phases[0];

  return (
    <div
      style={{ top: `${topOffsetPx}px` }}
      className="fixed left-2.5 sm:left-4 z-20 pointer-events-auto"
    >
      <button
        type="button"
        onClick={onOpenProjectsDrawer}
        className="h-[40px] rounded-full bg-slate-900/92 hover:bg-slate-800/95 backdrop-blur-md border border-orange-500/55 shadow-lg px-2.5 text-left transition flex items-center gap-2 max-w-[164px] sm:max-w-[250px]"
        title="View Active Construction Projects"
      >
        <div className="w-6 h-6 rounded-full bg-orange-500/20 border border-orange-400/50 flex items-center justify-center shrink-0">
          <Hammer className="w-3 h-3 text-orange-400" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-[10.5px] font-extrabold text-white truncate">
            {activeConstruction.length === 1
              ? primary.name
              : `${activeConstruction.length} Active`}
          </div>
          <div className="text-[9.5px] font-mono tabular-nums text-orange-300 flex items-center gap-1">
            <Clock className="w-2.5 h-2.5 shrink-0" />
            <span className="truncate">
              {buildingPhase
                ? `${formatRemainingTime(buildingPhase.remainingHours)} left`
                : 'Building'}
            </span>
          </div>
        </div>
        <FolderKanban className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
      </button>
    </div>
  );
};
