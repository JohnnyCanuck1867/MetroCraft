import React, { useEffect, useRef, useState } from 'react';
import { GameState } from '../types/game';
import { getTimePeriodInfo } from '../engine/simulation';
import { formatSimClock, getAvgDailyRiders } from '../utils/format';
import { GovernanceTab } from './GovernanceModal';
import { BarChart3, ListChecks, Save, Settings, X } from 'lucide-react';
import { RidershipChart } from './RidershipChart';

interface TopHeaderProps {
  gameState: GameState;
  onOpenGovernanceModal: (tab: GovernanceTab) => void;
  onOpenLedgerModal: () => void;
  onOpenRedevelopmentModal?: () => void;
  onHeaderBottomChange?: (bottomPx: number) => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  gameState,
  onOpenGovernanceModal,
  onOpenLedgerModal,
  onOpenRedevelopmentModal,
  onHeaderBottomChange,
}) => {
  const [showCurvePopover, setShowCurvePopover] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || !onHeaderBottomChange) return;
    const measure = () => {
      onHeaderBottomChange(Math.round(el.getBoundingClientRect().bottom));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [onHeaderBottomChange]);

  const period = getTimePeriodInfo(gameState.hour, gameState);
  const modeShare = gameState.totalPotentialTrips
    ? ((gameState.dailyRidership / Math.max(1, gameState.totalPotentialTrips)) * 100).toFixed(1)
    : '0.0';
  const avgDailyRiders = getAvgDailyRiders(gameState);
  const dailyRevDollars =
    (gameState.dailyRevToday ?? 0) > 0
      ? gameState.dailyRevToday!
      : gameState.lastDailyRev ?? 0;

  return (
    <header
      ref={headerRef}
      className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-2.5 pt-2 sm:px-4 sm:pt-2.5"
    >
      <div className="pointer-events-auto relative mx-auto max-w-screen-2xl bg-slate-900/90 backdrop-blur-md border border-slate-700/70 rounded-xl shadow-lg px-3 py-2 flex items-center justify-between gap-2.5 sm:gap-4">
        {/* Left: Agency Name, Finances & Byline */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-extrabold text-white truncate max-w-[215px] sm:max-w-[270px]">
                {gameState.agencyName}
              </span>
              <span className="text-[10px] font-semibold text-slate-400 hidden sm:inline">
                ({gameState.cityName})
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenLedgerModal}
              className="px-2.5 py-0.5 rounded-md bg-emerald-950/80 hover:bg-emerald-900/70 border border-emerald-500/40 text-xs font-mono font-bold text-emerald-300 tabular-nums transition whitespace-nowrap"
              title="Open Finances"
            >
              {gameState.gameMode === 'sandbox'
                ? 'SANDBOX'
                : `$${gameState.treasury.toFixed(2)}M`}
            </button>
            {gameState.activeRedevelopment && (
              <button
                type="button"
                onClick={onOpenRedevelopmentModal}
                className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold tabular-nums transition whitespace-nowrap ${
                  gameState.activeRedevelopment.status === 'phase2'
                    ? 'bg-emerald-950/80 hover:bg-emerald-900/70 border-emerald-500/45 text-emerald-300'
                    : 'bg-amber-950/80 hover:bg-amber-900/70 border-amber-500/50 text-amber-300'
                }`}
                title="View Neighbourhood Redevelopment Plan"
              >
                {gameState.activeRedevelopment.status === 'notice'
                  ? `Notice · ${Math.max(0, gameState.activeRedevelopment.phase1StartDay - gameState.day)}d`
                  : gameState.activeRedevelopment.status === 'phase1'
                  ? `Const. Ph1 · ${Math.max(0, gameState.activeRedevelopment.phase1EndDay - gameState.day)}d`
                  : `Move-In Ph2 · ${Math.max(0, gameState.activeRedevelopment.phase2EndDay - gameState.day)}d`}
              </button>
            )}
          </div>

          {/* Byline beneath Agency Name */}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 sm:gap-x-2.5 gap-y-0.5 text-[11px] font-medium text-slate-300 tabular-nums">
            <span className="font-mono font-semibold text-sky-300">
              {formatSimClock(gameState.day, gameState.hour, gameState.settings?.clockFormat)}
            </span>
            <span className="text-slate-500 hidden md:inline">•</span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 hidden md:inline">
              {period.label}
            </span>
            <span className="text-slate-500">•</span>
            <span>
              Rep <strong className="text-amber-300">{gameState.reputation.toFixed(1)}%</strong>
            </span>
            <span className="text-slate-500">•</span>
            <span>
              Pop{' '}
              <strong className="text-slate-100">
                {gameState.cityPopulation.toLocaleString()}
              </strong>
            </span>
            <span className="text-slate-500">•</span>
            <button
              type="button"
              onClick={() => setShowCurvePopover((v) => !v)}
              className="inline-flex items-center gap-1 hover:text-white transition"
              title="Toggle 24h Ridership & Farebox Curve"
            >
              <span>
                Avg Daily{' '}
                <strong className="text-emerald-300 font-mono">
                  {avgDailyRiders.toLocaleString()}
                </strong>
              </span>
              <span className="sm:hidden text-slate-500">•</span>
              <span className="sm:hidden">
                Rev{' '}
                <strong className="text-emerald-400 font-mono">
                  ${Math.round(dailyRevDollars).toLocaleString()}
                </strong>
              </span>
              <BarChart3 className="w-3 h-3 text-sky-400 sm:hidden" />
            </button>
          </div>
        </div>

        {/* Right: Vertical Mobile / Horizontal Desktop Admin Pill + Daily Ridership Metrics */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenGovernanceModal('operations')}
            className="px-1.5 py-1.5 sm:px-3 sm:py-1 sm:min-h-[30px] rounded-full bg-slate-800/95 hover:bg-slate-700 border border-slate-600/80 text-slate-200 flex flex-col sm:flex-row items-center gap-1.5 sm:gap-2 transition shadow-sm"
            title="Operations, Fares, Master Schedule, Settings & Save"
            aria-label="Open Operations, Fares, Schedule, Settings & Save"
          >
            <ListChecks className="w-3.5 h-3.5 text-sky-400" />
            <Settings className="w-3.5 h-3.5 text-slate-300" />
            <Save className="w-3.5 h-3.5 text-emerald-400" />
          </button>

          <button
            type="button"
            onClick={() => setShowCurvePopover((v) => !v)}
            className={`hidden sm:flex items-center gap-2.5 px-2.5 py-1 rounded-lg border text-[11px] tabular-nums transition ${
              showCurvePopover
                ? 'bg-sky-950/80 border-sky-400/70'
                : 'bg-slate-950/70 hover:bg-slate-900 border-slate-800 hover:border-slate-700'
            }`}
            title="Click to inspect 24-hour operational ridership curve"
          >
            <div>
              <span className="text-slate-400 mr-1">Riders</span>
              <strong className="text-white font-mono">
                {gameState.dailyRidership.toLocaleString()}
              </strong>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-400 mr-1">Rev/d</span>
              <strong className="text-emerald-400 font-mono">
                ${Math.round(dailyRevDollars).toLocaleString()}
              </strong>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-400 mr-1">Share</span>
              <strong className="text-sky-300 font-mono">{modeShare}%</strong>
            </div>
            <BarChart3 className="w-3.5 h-3.5 text-sky-400 ml-0.5" />
          </button>
        </div>

        {/* System-Wide 24-Hour Operational Ridership & Revenue Popover */}
        {showCurvePopover && (
          <div className="absolute right-0 top-[calc(100%+8px)] w-full sm:w-[368px] rounded-2xl bg-slate-900/98 border border-sky-500/60 shadow-2xl p-3 space-y-2 backdrop-blur-md z-50">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-white">
                System Daily Ridership &amp; Farebox
              </div>
              <button
                type="button"
                onClick={() => setShowCurvePopover(false)}
                className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
                aria-label="Close Ridership Chart"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums text-[10.5px]">
              <div className="p-1.5 rounded-lg bg-slate-950/90 border border-slate-800">
                <div className="text-[9px] uppercase text-slate-400">Today Pax</div>
                <div className="font-bold text-emerald-300">
                  {Math.round(gameState.dailyBoardingsToday || 0).toLocaleString()}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-950/90 border border-slate-800">
                <div className="text-[9px] uppercase text-slate-400">Today Rev</div>
                <div className="font-bold text-emerald-400">
                  ${Math.round(gameState.dailyRevToday || 0).toLocaleString()}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-950/90 border border-slate-800">
                <div className="text-[9px] uppercase text-slate-400">Prev Day Rev</div>
                <div className="font-bold text-sky-300">
                  ${Math.round(gameState.lastDailyRev || 0).toLocaleString()}
                </div>
              </div>
            </div>
            <RidershipChart
              today={gameState.hourlyBoardingsToday || []}
              yesterday={gameState.hourlyBoardingsYesterday || []}
              revenueToday={gameState.hourlyRevToday}
              revenueYesterday={gameState.hourlyRevYesterday}
              serviceDayStartHour={gameState.serviceDayStartHour ?? 5.5}
              currentHour={gameState.hour}
              clockFormat={gameState.settings?.clockFormat}
              title={`Operational Day (${formatSimClock(gameState.day, gameState.serviceDayStartHour ?? 5.5, gameState.settings?.clockFormat).split('•').pop()?.trim() || 'Start'} →)`}
            />
          </div>
        )}
      </div>
    </header>
  );
};
