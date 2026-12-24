import React, { useEffect, useRef, useState } from 'react';
import { GameState } from '../types/game';
import { getTimePeriodInfo } from '../engine/simulation';
import { formatSimClock, getAvgDailyRiders } from '../utils/format';
import { GovernanceTab } from './GovernanceModal';
import { BarChart3, ListChecks, Save, Settings, X } from 'lucide-react';
import { RidershipChart } from './RidershipChart';
import { ConsolePlate, LcdWell, SegmentedLedBar } from './console/ConsolePrimitives';
import {
  ENGRAVED_ON_GUNMETAL_STYLE,
  ENGRAVED_ON_SILVER_STYLE,
  SANDBOX_LIT_BG,
} from './console/consoleTokens';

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

  const isSandbox = gameState.gameMode === 'sandbox';
  const isNegativeTreasury = !isSandbox && gameState.treasury < 0;
  const treasuryFormatted = isNegativeTreasury
    ? `-$${Math.abs(gameState.treasury).toFixed(2)}M`
    : `$${gameState.treasury.toFixed(2)}M`;

  return (
    <header
      ref={headerRef}
      className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-2 pt-1.5 sm:px-4 sm:pt-2"
    >
      <ConsolePlate
        surface="silver"
        className="pointer-events-auto relative mx-auto max-w-screen-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex items-center justify-between gap-2 sm:gap-3.5"
      >
        {/* Left: Agency Plate, Treasury/Sandbox & LCD Telemetry Strip */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="text-xs sm:text-sm font-extrabold tracking-tight truncate max-w-[195px] sm:max-w-[270px]"
                style={{
                  color: 'var(--mc-title-navy)',
                  textShadow: '0 1px 0 rgba(255, 255, 255, 0.44)',
                }}
              >
                {gameState.agencyName}
              </span>
              <span
                className="text-[10px] font-bold uppercase tracking-wider hidden sm:inline opacity-80"
                style={ENGRAVED_ON_SILVER_STYLE}
              >
                ({gameState.cityName})
              </span>
            </div>

            {isSandbox ? (
              <button
                type="button"
                onClick={onOpenLedgerModal}
                className="px-2 py-0.5 rounded-md border border-zinc-900/80 border-b-[2px] border-b-[#784f04] text-[10.5px] font-extrabold tracking-wider uppercase shadow-[0_1px_2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.5)] active:translate-y-[0.5px] transition cursor-pointer whitespace-nowrap"
                style={{ background: SANDBOX_LIT_BG, color: 'var(--mc-sandbox-lit-text)' }}
                title="Open Overview"
              >
                SANDBOX
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLedgerModal}
                className="cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                title="Open Finances"
              >
                <LcdWell
                  tone={isNegativeTreasury ? 'red' : 'green'}
                  className="px-2 py-0.5 text-xs font-bold whitespace-nowrap hover:brightness-110 transition"
                >
                  {treasuryFormatted}
                </LcdWell>
              </button>
            )}

            {gameState.activeRedevelopment && (
              <button
                type="button"
                onClick={onOpenRedevelopmentModal}
                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold tabular-nums transition whitespace-nowrap cursor-pointer ${
                  gameState.activeRedevelopment.status === 'phase2'
                    ? 'bg-[#0f261b] hover:bg-[#143324] border-emerald-400/50 text-[#7dff9b]'
                    : 'bg-[#2a170b] hover:bg-[#381e0e] border-orange-500/60 text-[#ff9f43]'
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

          {/* Recessed Telemetry Strip */}
          <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[10.5px] sm:text-[11px] tabular-nums">
            <LcdWell
              tone="green"
              className="px-1.5 py-[1px] text-[10.5px] sm:text-[11px] font-bold tracking-tight"
            >
              {formatSimClock(gameState.day, gameState.hour, gameState.settings?.clockFormat)}
            </LcdWell>

            <span
              className="text-[9.5px] font-extrabold uppercase tracking-wider hidden md:inline"
              style={ENGRAVED_ON_SILVER_STYLE}
            >
              {period.label}
            </span>

            <span className="inline-flex items-center gap-1">
              <span
                className="text-[9.5px] font-extrabold uppercase tracking-wider"
                style={ENGRAVED_ON_SILVER_STYLE}
              >
                REP
              </span>
              <SegmentedLedBar value={gameState.reputation} segments={6} />
              <LcdWell
                tone={gameState.reputation >= 55 ? 'green' : 'amber'}
                className="px-1 py-[1px] text-[10.5px] font-bold"
              >
                {gameState.reputation.toFixed(1)}%
              </LcdWell>
            </span>

            <span className="inline-flex items-center gap-1">
              <span
                className="text-[9.5px] font-extrabold uppercase tracking-wider"
                style={ENGRAVED_ON_SILVER_STYLE}
              >
                POP
              </span>
              <LcdWell tone="neutral" className="px-1.5 py-[1px] text-[10.5px] font-bold">
                {gameState.cityPopulation.toLocaleString()}
              </LcdWell>
            </span>

            <button
              type="button"
              onClick={() => setShowCurvePopover((v) => !v)}
              className="inline-flex items-center gap-1 hover:brightness-110 transition cursor-pointer"
              title="Toggle 24h Ridership & Farebox Curve"
            >
              <span
                className="text-[9.5px] font-extrabold uppercase tracking-wider"
                style={ENGRAVED_ON_SILVER_STYLE}
              >
                AVG
              </span>
              <LcdWell tone="green" className="px-1.5 py-[1px] text-[10.5px] font-bold">
                {avgDailyRiders.toLocaleString()}
              </LcdWell>
              {!isSandbox && (
                <LcdWell tone="green" className="sm:hidden px-1.5 py-[1px] text-[10.5px] font-bold">
                  ${Math.round(dailyRevDollars).toLocaleString()}
                </LcdWell>
              )}
              <BarChart3
                className="w-3.5 h-3.5 sm:hidden shrink-0"
                style={{ color: 'var(--mc-title-navy)' }}
              />
            </button>
          </div>
        </div>

        {/* Right: Muted-Teal Utility Console Key & Desktop LCD Metrics */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenGovernanceModal('operations')}
            className="px-1.5 py-1.5 sm:px-2.5 sm:py-1.5 min-h-[44px] sm:min-h-[34px] rounded-xl border border-[#3d8b91]/45 border-b-[3px] border-b-[#12373b] shadow-[0_2px_4px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.18)] active:translate-y-[1px] active:border-b-[1.5px] flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            style={{
              background:
                'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
              color: 'var(--mc-teal-legend-dim)',
            }}
            title="Operations, Fares, Master Schedule, Settings & Save"
            aria-label="Open Operations, Fares, Schedule, Settings & Save"
          >
            <ListChecks className="w-3.5 h-3.5" style={{ color: 'var(--mc-cream-white)' }} />
            <Settings className="w-3.5 h-3.5" />
            <Save className="w-3.5 h-3.5" style={{ color: 'var(--mc-lcd-text)' }} />
          </button>

          <button
            type="button"
            onClick={() => setShowCurvePopover((v) => !v)}
            className={`hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg border transition cursor-pointer ${
              showCurvePopover
                ? 'border-sky-300/80 shadow-[0_0_10px_rgba(137,201,248,0.3)]'
                : 'border-zinc-950 hover:border-slate-600'
            } bg-[#0b1410] shadow-[inset_0_2px_5px_rgba(0,0,0,0.9)]`}
            title="Click to inspect 24-hour operational ridership curve"
          >
            <div>
              <span
                className="text-[9px] font-extrabold uppercase mr-1"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                RIDERS
              </span>
              <strong className="font-lcd text-[11px] text-[#fff1d0]">
                {gameState.dailyRidership.toLocaleString()}
              </strong>
            </div>
            {!isSandbox && (
              <>
                <div className="h-3 w-px bg-zinc-800" />
                <div>
                  <span
                    className="text-[9px] font-extrabold uppercase mr-1"
                    style={ENGRAVED_ON_GUNMETAL_STYLE}
                  >
                    REV/D
                  </span>
                  <strong className="font-lcd text-[11px] text-[#7dff9b]">
                    ${Math.round(dailyRevDollars).toLocaleString()}
                  </strong>
                </div>
              </>
            )}
            <div className="h-3 w-px bg-zinc-800" />
            <div>
              <span
                className="text-[9px] font-extrabold uppercase mr-1"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                SHARE
              </span>
              <strong className="font-lcd text-[11px] text-[#9bc9ec]">{modeShare}%</strong>
            </div>
            <BarChart3
              className="w-3.5 h-3.5 ml-0.5"
              style={{ color: showCurvePopover ? '#bfe3ff' : 'var(--mc-teal-legend-dim)' }}
            />
          </button>
        </div>

        {/* System-Wide 24-Hour Operational Ridership & Revenue Popover (Opaque Gunmetal) */}
        {showCurvePopover && (
          <ConsolePlate className="absolute right-0 top-[calc(100%+8px)] w-full sm:w-[368px] p-3 space-y-2 z-50">
            <div className="flex items-center justify-between gap-2">
              <div
                className="text-xs font-extrabold uppercase tracking-wider"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                System Daily Ridership &amp; Farebox
              </div>
              <button
                type="button"
                onClick={() => setShowCurvePopover(false)}
                className="w-7 h-7 rounded-lg border border-[#3d8b91]/40 border-b-[2px] border-b-[#12373b] text-[#cfe8e8] hover:text-[#fff1d0] flex items-center justify-center cursor-pointer"
                style={{
                  background:
                    'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
                }}
                aria-label="Close Ridership Chart"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
              <LcdWell tone="green" className="p-1.5">
                <div className="text-[8.5px] font-sans font-bold uppercase text-slate-400">
                  Today Pax
                </div>
                <div className="font-bold">
                  {Math.round(gameState.dailyBoardingsToday || 0).toLocaleString()}
                </div>
              </LcdWell>
              <LcdWell tone="green" className="p-1.5">
                <div className="text-[8.5px] font-sans font-bold uppercase text-slate-400">
                  Today Rev
                </div>
                <div className="font-bold">
                  ${Math.round(gameState.dailyRevToday || 0).toLocaleString()}
                </div>
              </LcdWell>
              <LcdWell tone="neutral" className="p-1.5">
                <div className="text-[8.5px] font-sans font-bold uppercase text-slate-400">
                  Prev Day Rev
                </div>
                <div className="font-bold text-[#9bc9ec]">
                  ${Math.round(gameState.lastDailyRev || 0).toLocaleString()}
                </div>
              </LcdWell>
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
              eventBadge={
                gameState.gameMode === 'sandbox'
                  ? gameState.fareChangeLog?.find((e) => e.day === Math.floor(gameState.day))
                    ? `Fare: ${gameState.fareChangeLog.find((e) => e.day === Math.floor(gameState.day))!.label}`
                    : undefined
                  : undefined
              }
            />
          </ConsolePlate>
        )}
      </ConsolePlate>
    </header>
  );
};

