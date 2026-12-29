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
  inline?: boolean;
  expanded?: boolean;
  onExpandedChange?: (next: boolean) => void;
  onFinalizeProject: (projectId: string) => void;
  onDiscardProject: (projectId: string) => void;
  onOpenProjectsDrawer: () => void;
  onOpenProjectStationIn3D?: (stationId?: string) => void;
  onRemoveDraftProjectStation?: (stationId: string) => void;
  topOffsetPx?: number;
}

const BulldozerIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {/* Exhaust stack */}
    <rect x="13" y="6.5" width="1.8" height="4" rx="0.5" fill="#94a3b8" />
    {/* Cab */}
    <path d="M5.5 12V7.8c0-.7.5-1.3 1.2-1.3h4.1c.6 0 1.2.4 1.3 1L13 12H5.5z" fill="#facc15" stroke="#854d0e" strokeWidth="0.8" />
    <path d="M6.8 8.2h3.4l.7 3H6.8V8.2z" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="0.5" />
    {/* Body / engine hood */}
    <rect x="4" y="11.2" width="11.5" height="4.2" rx="0.9" fill="#eab308" stroke="#854d0e" strokeWidth="0.8" />
    {/* Push arm */}
    <path d="M13.5 15.2l5-1.2" stroke="#64748b" strokeWidth="1.8" strokeLinecap="round" />
    {/* Front angled steel blade */}
    <path d="M19.8 10.2c-1.1 1.6-1.4 3.8-.9 6.6l2.1.6c.4-2.2.3-4.6-.2-6.8l-1-.4z" fill="#cbd5e1" stroke="#334155" strokeWidth="0.8" />
    {/* Caterpillar treads */}
    <rect x="2.8" y="15.2" width="13.4" height="4.4" rx="2.2" fill="#1e293b" stroke="#475569" strokeWidth="0.9" />
    <circle cx="5.2" cy="17.4" r="1.05" fill="#94a3b8" />
    <circle cx="9.5" cy="17.4" r="1.05" fill="#94a3b8" />
    <circle cx="13.8" cy="17.4" r="1.05" fill="#94a3b8" />
  </svg>
);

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
  inline = false,
  expanded: controlledExpanded,
  onExpandedChange,
  onFinalizeProject,
  onDiscardProject,
  onOpenProjectsDrawer,
  onOpenProjectStationIn3D,
  onRemoveDraftProjectStation,
  topOffsetPx = 112,
}) => {
  const [internalExpanded, setInternalExpanded] = useState<boolean>(
    !hasActiveTool && window.innerWidth >= 640
  );
  const [stationsOpen, setStationsOpen] = useState<boolean>(false);

  const isControlled = controlledExpanded !== undefined;
  const expanded = isControlled ? controlledExpanded : internalExpanded;
  const setExpanded = (next: boolean) => {
    if (!isControlled) setInternalExpanded(next);
    onExpandedChange?.(next);
  };

  useEffect(() => {
    if (!isControlled) {
      setInternalExpanded(!hasActiveTool && window.innerWidth >= 640);
    }
  }, [hasActiveTool, isControlled]);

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
    const draftStations = isSandbox
      ? gameState.stations.filter(
          (s) =>
            s.projectId === activeDraft.id &&
            (s.constructionState === 'draft' || s.isBlueprint) &&
            !s.isUnion
        )
      : [];

    const sandboxStationListPanel =
      isSandbox && stationsOpen && draftStations.length > 0 ? (
        <div className="mt-1.5 w-[244px] sm:w-[272px] rounded-xl border border-zinc-950/90 bg-[#141a22]/95 p-1.5 shadow-xl space-y-1 max-h-[236px] flex flex-col">
          <div className="flex items-center justify-between px-1.5 pb-1 border-b border-slate-700/70 shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Stations ({draftStations.length})
            </span>
            <button
              type="button"
              onClick={() => setStationsOpen(false)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/70 text-[9.5px] font-bold text-slate-200 cursor-pointer"
              aria-label="Collapse stations list"
              title="Collapse stations list"
            >
              <X className="w-2.5 h-2.5" />
              <span>Hide</span>
            </button>
          </div>
          <div className="space-y-1 overflow-y-auto pr-0.5">
            {draftStations.map((stn) => {
              const isAuto = Boolean(stn.nameIsAuto);
              const hasEdits =
                (stn.platforms?.length || 0) > 0 || (stn.corridors?.length || 0) > 0;
              return (
                <div
                  key={stn.id}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700/70 bg-[#1b232f] px-1.5 py-1"
                >
                  {onRemoveDraftProjectStation && (
                    <button
                      type="button"
                      onClick={() => onRemoveDraftProjectStation(stn.id)}
                      className="p-1 rounded-md border border-amber-500/45 bg-[#2a1f10] hover:bg-[#3f2c14] cursor-pointer shrink-0"
                      title="Demolish proto-station"
                      aria-label={`Remove ${stn.name}`}
                    >
                      <BulldozerIcon className="w-4 h-4" />
                    </button>
                  )}
                  <span className="w-px h-4 bg-slate-700/80 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => onOpenProjectStationIn3D?.(stn.id)}
                    className="min-w-0 flex-1 flex items-center gap-1.5 text-left cursor-pointer pl-0.5"
                    title="Open station in 3D cutaway builder"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        hasEdits ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                    <span
                      className={`font-lcd text-[11px] font-bold truncate ${
                        isAuto ? 'text-[#fb923c]' : 'text-[#7dff9b]'
                      }`}
                    >
                      {stn.name}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null;

    if (!expanded) {
      return (
        <div
          style={inline ? undefined : { top: `${topOffsetPx}px` }}
          className={
            inline
              ? 'min-w-0 pointer-events-auto'
              : 'fixed left-2 sm:left-4 z-20 pointer-events-auto'
          }
        >
          <div className="flex items-center gap-1 flex-nowrap min-w-0">
            <ConsolePlate
              surface="silver"
              className="h-[42px] max-w-[164px] sm:max-w-[240px] pl-1.5 pr-1.5 flex items-center gap-1.5 border-l-[3px] shrink-0"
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

            {isSandbox && onOpenProjectStationIn3D && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setStationsOpen((o) => !o)}
                  className="h-[34px] px-2 rounded-lg border border-slate-600 bg-[#18202c]/95 hover:bg-[#232f40] text-[10.5px] font-bold text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span className="hidden min-[400px]:inline">Stations ({draftStations.length})</span>
                  <span className="min-[400px]:hidden">Stn ({draftStations.length})</span>
                  {stationsOpen ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProjectStationIn3D()}
                  disabled={draftStations.length === 0}
                  className="h-[34px] px-2 rounded-lg border border-sky-300/70 bg-sky-500 hover:bg-sky-400 disabled:opacity-45 disabled:cursor-not-allowed text-[10.5px] font-extrabold text-slate-950 cursor-pointer"
                  title="Open 3D cutaway builder for project stations"
                >
                  3D
                </button>
              </div>
            )}
          </div>
          {sandboxStationListPanel}
        </div>
      );
    }

    return (
      <div
        style={inline ? undefined : { top: `${topOffsetPx}px` }}
        className={
          inline
            ? 'flex-1 min-w-0 max-w-[330px] pointer-events-auto'
            : 'fixed left-2 sm:left-4 max-sm:mt-[46px] z-20 pointer-events-auto w-[244px] sm:w-[288px]'
        }
      >
        <ConsolePlate
          className="px-2.5 sm:px-3 py-2 space-y-2 border-l-[3px]"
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
                title="Add tracks, stations & infrastructure to project"
              >
                Add to Project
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
            {isSandbox && onOpenProjectStationIn3D && (
              <button
                type="button"
                onClick={() => onOpenProjectStationIn3D()}
                disabled={draftStations.length === 0}
                className="min-h-[34px] px-2.5 rounded-lg border border-sky-300/70 bg-sky-500 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-extrabold text-slate-950 cursor-pointer"
                title="Open 3D cutaway builder"
              >
                3D
              </button>
            )}
            <button
              type="button"
              onClick={() => onDiscardProject(activeDraft.id)}
              className="min-h-[34px] px-2.5 rounded-lg border border-rose-500/45 bg-[#36161b] hover:bg-[#4a1c24] text-[11px] font-bold text-rose-200 flex items-center justify-center cursor-pointer"
              title="Discard Draft Project"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {isSandbox && draftStations.length > 0 && (
            <div className="pt-1 border-t border-slate-700/60">
              <button
                type="button"
                onClick={() => setStationsOpen((o) => !o)}
                className="w-full flex items-center justify-between text-[10.5px] font-bold text-slate-200 hover:text-white cursor-pointer py-0.5"
              >
                <span>Stations ({draftStations.length})</span>
                {stationsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {sandboxStationListPanel}
            </div>
          )}
        </ConsolePlate>
      </div>
    );
  }

  const primary = activeConstruction[0];
  const buildingPhase =
    primary.phases.find((p) => p.status === 'building') || primary.phases[0];

  return (
    <div
      style={inline ? undefined : { top: `${topOffsetPx}px` }}
      className={
        inline
          ? 'min-w-0 pointer-events-auto'
          : 'fixed left-2 sm:left-4 z-20 pointer-events-auto'
      }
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

