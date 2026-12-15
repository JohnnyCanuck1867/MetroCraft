import React, { useEffect, useState } from 'react';
import { GameState } from '../types/game';
import { BUILD_TIME_HOURS_TESTING, computeProjectStats } from '../engine/projects';
import { getModeBuildColor } from '../utils/format';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderKanban,
  Hammer,
  X,
} from 'lucide-react';
import { ConsolePlate, HardSwitchKey, LcdWell } from './console/ConsolePrimitives';
import {
  ENGRAVED_ON_GUNMETAL_STYLE,
  ENGRAVED_ON_SILVER_STYLE,
} from './console/consoleTokens';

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
  const [expanded, setExpanded] = useState<boolean>(!hasActiveTool && window.innerWidth >= 640);

  useEffect(() => {
    setExpanded(!hasActiveTool && window.innerWidth >= 640);
  }, [hasActiveTool]);

  const projects = gameState.projects || [];
  const activeDraft = gameState.activeDraftProjectId
    ? projects.find((p) => p.id === gameState.activeDraftProjectId && p.status === 'drafting') ||
      null
    : null;

  const activeConstruction = projects.filter((p) => p.status === 'active');
  const isSandbox = gameState.gameMode === 'sandbox';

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
          className="fixed left-2 sm:left-4 z-20 pointer-events-auto"
        >
          <ConsolePlate
            surface="silver"
            className="h-[42px] max-w-[154px] sm:max-w-[240px] pl-1.5 pr-1.5 flex items-center gap-1.5 border-l-[3px]"
            style={{ borderLeftColor: modeCol }}
          >
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="min-w-0 flex items-center gap-1 cursor-pointer"
              title="Expand draft project controls"
            >
              <LcdWell
                tone="green"
                className="px-1.5 py-[2px] text-[10.5px] font-bold truncate"
              >
                {isSandbox
                  ? `${stats.itemCount} ${stats.itemCount === 1 ? 'item' : 'items'}`
                  : `$${stats.totalCost.toFixed(1)}M`}
              </LcdWell>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-900 shrink-0" />
            </button>
            <HardSwitchKey
              compact
              active={stats.itemCount > 0}
              tone="frost"
              disabled={stats.itemCount === 0}
              onClick={() => onFinalizeProject(activeDraft.id)}
              className="min-h-[28px] px-2 text-[10.5px] font-extrabold shrink-0"
              title="Finalize & Start Construction"
            >
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span>Build</span>
            </HardSwitchKey>
          </ConsolePlate>
        </div>
      );
    }

    return (
      <div
        style={{ top: `${topOffsetPx}px` }}
        className="fixed left-2 sm:left-4 max-sm:mt-[46px] z-20 pointer-events-auto w-[244px] sm:w-[288px]"
      >
        <ConsolePlate
          className="px-3 py-2 space-y-2 border-l-[3px]"
          style={{ borderLeftColor: modeCol }}
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div
                className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: modeCol }}
                />
                <span className="truncate">
                  {activeDraft.mode.toUpperCase()} · {currentPhase?.name || 'Phase 1'}
                </span>
              </div>
              <div className="text-xs font-extrabold text-slate-100 truncate">
                {activeDraft.name}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onOpenProjectsDrawer}
                className="px-2 py-1 rounded-md border border-[#3d8b91]/40 border-b-[2px] border-b-[#12373b] text-[10px] font-bold text-[#cfe8e8] hover:text-[#fff1d0] cursor-pointer"
                style={{
                  background:
                    'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
                }}
                title="Manage Phases & Tools"
              >
                Manage
              </button>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1 rounded-md border border-slate-700 bg-[#1e242c] hover:bg-[#2a323d] text-slate-300 cursor-pointer"
                title="Collapse Project Pill"
                aria-label="Collapse Project Pill"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <LcdWell
            className={`grid ${isSandbox ? 'grid-cols-2' : 'grid-cols-3'} gap-1.5 px-2 py-1 text-[10.5px]`}
          >
            <div>
              <div className="text-[8.5px] font-sans font-bold uppercase text-slate-400">Items</div>
              <div className="font-bold text-slate-100">{stats.itemCount}</div>
            </div>
            {!isSandbox && (
              <div>
                <div className="text-[8.5px] font-sans font-bold uppercase text-slate-400">
                  Est. Cost
                </div>
                <div className="font-bold text-[#7dff9b]">${stats.totalCost.toFixed(2)}M</div>
              </div>
            )}
            <div>
              <div className="text-[8.5px] font-sans font-bold uppercase text-slate-400">Build</div>
              <div className="font-bold text-[#ff9f43]">{totalEstHours.toFixed(0)}h</div>
            </div>
          </LcdWell>

          <div className="flex items-center gap-1.5">
            <HardSwitchKey
              compact
              active={stats.itemCount > 0}
              tone="frost"
              disabled={stats.itemCount === 0}
              onClick={() => onFinalizeProject(activeDraft.id)}
              className="flex-1 min-h-[34px] text-[11px] font-extrabold"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Finalize &amp; Build</span>
            </HardSwitchKey>
            <button
              type="button"
              onClick={() => onDiscardProject(activeDraft.id)}
              className="min-h-[34px] px-2.5 rounded-lg border border-rose-500/45 bg-[#36161b] hover:bg-[#4a1c24] text-[11px] font-bold text-rose-200 flex items-center justify-center cursor-pointer"
              title="Discard Draft Project"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </ConsolePlate>
      </div>
    );
  }

  const primary = activeConstruction[0];
  const buildingPhase =
    primary.phases.find((p) => p.status === 'building') || primary.phases[0];

  return (
    <div
      style={{ top: `${topOffsetPx}px` }}
      className="fixed left-2 sm:left-4 z-20 pointer-events-auto"
    >
      <button
        type="button"
        onClick={onOpenProjectsDrawer}
        className="text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 rounded-xl"
        title="View Active Construction Projects"
      >
        <ConsolePlate
          surface="silver"
          className="h-[42px] px-2 flex items-center gap-1.5 max-w-[160px] sm:max-w-[260px] border-l-[3px] border-l-[#ea580c]"
        >
          <div className="w-6 h-6 rounded-md bg-[#2a170b] border border-orange-600/70 flex items-center justify-center shrink-0">
            <Hammer className="w-3 h-3 text-[#ff9f43]" />
          </div>
          <div className="min-w-0 leading-tight">
            <div
              className="text-[10.5px] font-extrabold truncate"
              style={ENGRAVED_ON_SILVER_STYLE}
            >
              {activeConstruction.length === 1
                ? primary.name
                : `${activeConstruction.length} Active`}
            </div>
            <LcdWell tone="amber" className="inline-flex items-center gap-1 px-1 py-[0.5px] text-[9.5px]">
              <Clock className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">
                {buildingPhase
                  ? `${formatRemainingTime(buildingPhase.remainingHours)} left`
                  : 'Building'}
              </span>
            </LcdWell>
          </div>
          <FolderKanban className="w-3.5 h-3.5 text-zinc-800 shrink-0 hidden sm:block" />
        </ConsolePlate>
      </button>
    </div>
  );
};

