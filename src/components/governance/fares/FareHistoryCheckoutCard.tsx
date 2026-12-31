import React, { useMemo, useState } from 'react';
import { X, RotateCcw } from 'lucide-react';
import {
  FareChangeLogEntry,
  FareNotebookSnapshot,
  GameState,
} from '../../../types/game';
import {
  formatGameDateShort,
  getModelLabel,
  hasAnyConcessionEnabled,
  resolveConcessionRates,
  resolveConcessionSettings,
  resolveModelPricing,
  summarizeConcessionsLine,
  summarizeCustomRecipeLine,
} from '../../../engine/fareModels';
import { splitAgencyRoundelLines } from './FareNotebookChrome';

function formatThreeColDate(day: number): { yy: string; mm: string; dd: string } {
  const safeDay = Math.max(1, Math.floor(day));
  const year = Math.floor((safeDay - 1) / 365) + 1;
  const dayInYear = ((safeDay - 1) % 365) + 1;
  const month = Math.min(12, Math.floor((dayInYear - 1) / 30) + 1);
  const dom = ((dayInYear - 1) % 30) + 1;
  const p = (n: number) => String(n).padStart(2, '0');
  return { yy: p(year), mm: p(month), dd: p(dom) };
}

function getSchemeDisplayName(entry: FareChangeLogEntry): string {
  if (entry.modelId === 'custom') {
    const nm = (entry.customName || entry.snapshot?.fareModelPricing?.custom?.customConfig?.name || '').trim();
    return nm || 'Custom Model';
  }
  const base = getModelLabel(entry.modelId);
  if (entry.modelId === 'toronto') return `${base} — Flat`;
  if (entry.modelId === 'sydney') return `${base} — Mode`;
  if (entry.modelId === 'dc') return `${base} — Distance`;
  if (entry.modelId === 'luxembourg') return `${base} — Free`;
  if (entry.modelId === 'london') return `${base} — Rings`;
  if (entry.modelId === 'zurich') return `${base} — Grid`;
  return base;
}

const RoundelStampSvg: React.FC<{
  agencyName: string;
  maskId: string;
  color: string;
  opacity: number;
  tiltDeg: number;
  className?: string;
}> = ({ agencyName, maskId, color, opacity, tiltDeg, className = '' }) => {
  const { top, bottom } = splitAgencyRoundelLines(agencyName);
  const topSize = bottom
    ? Math.max(12.5, Math.min(22, Math.floor(242 / Math.max(1, top.length))))
    : Math.max(14.5, Math.min(26, Math.floor(262 / Math.max(1, top.length))));
  const bottomSize = bottom
    ? Math.max(9, Math.min(13.5, Math.floor(220 / Math.max(1, bottom.length))))
    : 0;

  return (
    <svg
      viewBox="0 0 280 230"
      className={`pointer-events-none select-none ${className}`}
      style={{ opacity }}
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <rect width="280" height="230" fill="black" />
          <g transform={`rotate(${tiltDeg} 140 115)`}>
            <circle cx="140" cy="115" r="76" fill="none" stroke="white" strokeWidth="18" />
            <rect x="8" y="80" width="264" height="70" fill="black" />
            <rect x="14" y="86" width="252" height="58" rx="4" fill="white" />
            {bottom ? (
              <>
                <text
                  x="140"
                  y="112"
                  textAnchor="middle"
                  fill="black"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                  fontWeight="900"
                  fontSize={topSize}
                  letterSpacing="0.06em"
                  textLength={top.length > 15 ? 232 : undefined}
                  lengthAdjust={top.length > 15 ? 'spacingAndGlyphs' : undefined}
                >
                  {top}
                </text>
                <text
                  x="140"
                  y="132"
                  textAnchor="middle"
                  fill="black"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                  fontWeight="800"
                  fontSize={bottomSize}
                  letterSpacing="0.14em"
                  textLength={bottom.length > 18 ? 226 : undefined}
                  lengthAdjust={bottom.length > 18 ? 'spacingAndGlyphs' : undefined}
                >
                  {bottom}
                </text>
              </>
            ) : (
              <text
                x="140"
                y="124"
                textAnchor="middle"
                fill="black"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
                fontWeight="900"
                fontSize={topSize}
                letterSpacing="0.07em"
                textLength={top.length > 14 ? 232 : undefined}
                lengthAdjust={top.length > 14 ? 'spacingAndGlyphs' : undefined}
              >
                {top}
              </text>
            )}
          </g>
        </mask>
      </defs>
      <rect width="280" height="230" fill={color} mask={`url(#${maskId})`} />
    </svg>
  );
};

interface FareHistoryCheckoutCardProps {
  agencyName: string;
  currentDay: number;
  currentSnapshot: FareNotebookSnapshot;
  pendingFareChange: GameState['pendingFareChange'];
  fareChangeLog?: FareChangeLogEntry[];
  onCancelPending: () => void;
  onLoadSnapshotIntoDraft: (snapshot: FareNotebookSnapshot, entry: FareChangeLogEntry) => void;
}

/**
 * Tactile library-style checkout card tucked inside a manila pocket sleeve (~80% of page).
 * Records every applied fare model in typewriter ink starting from launch day 01 01 01.
 * Tapping a row lifts the card at a handheld skew and opens a carbon-copy snapshot slip
 * with a one-tap Load into Draft action.
 */
export const FareHistoryCheckoutCard: React.FC<FareHistoryCheckoutCardProps> = ({
  agencyName,
  pendingFareChange,
  fareChangeLog,
  onCancelPending,
  onLoadSnapshotIntoDraft,
}) => {
  const [pulled, setPulled] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Build chronological card entries (oldest first so launch day 01 01 01 sits at row 1)
  const rows = useMemo<FareChangeLogEntry[]>(() => {
    const raw = (fareChangeLog || []).slice();
    raw.sort((a, b) => a.day - b.day);
    const hasLaunchEntry = raw.some((r) => Math.floor(r.day) <= 1);
    if (!hasLaunchEntry) {
      return [
        {
          day: 1,
          label: 'Launch Default',
          modelId: 'toronto',
          revDeltaPct: 0,
          paxDeltaPct: 0,
        },
        ...raw,
      ];
    }
    return raw;
  }, [fareChangeLog]);

  const activeRowIdx = rows.length - 1;
  const selectedEntry = selectedIdx !== null ? rows[selectedIdx] ?? null : null;
  const isCardOut = pulled || selectedEntry !== null;

  // Keep ruled sheet filled straight down to the bottom edge of the card
  const minLines = 12;
  const fillerCount = Math.max(0, minLines - rows.length);

  const renderSnapshotSummary = (entry: FareChangeLogEntry) => {
    const snap = entry.snapshot;
    if (!snap) return null;
    const mp =
      entry.modelId === 'custom'
        ? {
            baseFare: snap.fareModelPricing?.custom?.baseFare ?? snap.baseFare,
            dayPassPrice: snap.fareModelPricing?.custom?.dayPassPrice ?? snap.dayPassPrice,
            concessions: snap.fareModelPricing?.custom?.concessions,
          }
        : resolveModelPricing(snap, entry.modelId);
    const concSettings = resolveConcessionSettings(snap.concessionSettings);
    const concOn = hasAnyConcessionEnabled(concSettings);
    const concRates = resolveConcessionRates(mp, entry.modelId);
    const lines: { k: string; v: string }[] = [];

    if (entry.modelId === 'luxembourg') {
      lines.push({ k: 'Fare', v: '$0.00 (Free Network)' });
    } else {
      lines.push({ k: 'Adult Base', v: `$${mp.baseFare.toFixed(2)}` });
      if (snap.transferPolicy === 'timed2h') {
        lines.push({ k: 'Transfers', v: `Free (${snap.transferWindowMinutes}m)` });
      } else {
        lines.push({ k: 'Transfers', v: 'Pay Per Board' });
      }
      if (snap.dayPassEnabled) {
        lines.push({ k: 'Day Pass', v: `$${mp.dayPassPrice.toFixed(2)}` });
      }
      if (concOn) {
        lines.push({ k: 'Reduced Fares', v: summarizeConcessionsLine(concSettings, concRates) });
      }
      if (entry.modelId === 'custom') {
        lines.push({ k: 'Clauses', v: summarizeCustomRecipeLine(snap) });
      }
    }
    return lines;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
      {/* Scheduled pending plan strip above the card pocket */}
      {pendingFareChange && (
        <div className="shrink-0 flex items-center justify-between gap-1.5 px-2 py-1 border border-[#15803d]/80 bg-[#f0fdf4]/90 rounded-[2px] text-[8.5px] leading-tight">
          <div className="min-w-0 truncate">
            <span className="font-extrabold uppercase text-[#166534]">Pending</span>{' '}
            <span className="font-typewriter text-stone-900">
              {pendingFareChange.label} · {formatGameDateShort(pendingFareChange.effectiveDay)}
            </span>
          </div>
          <button
            type="button"
            data-allow-view-click="true"
            onClick={onCancelPending}
            className="shrink-0 px-1.5 py-[1px] border border-[#b91c1c] bg-white text-[7.5px] font-extrabold uppercase text-[#b91c1c] rounded-[2px] cursor-pointer hover:bg-red-50"
          >
            Void
          </button>
        </div>
      )}

      {/* Manila Pocket Sleeve & Library Checkout Card */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 pt-1 pb-1">
        <div className="relative w-[88%] max-w-[286px] h-[95%] flex flex-col items-center justify-end">
          {/* Card protruding out of pocket — tilts -2deg when pulled/inspected */}
          <div
            data-allow-view-click="true"
            onClick={() => {
              if (!isCardOut) setPulled(true);
            }}
            className={`relative w-[93%] transition-all duration-300 ease-out rounded-t-[4px] border border-stone-500/90 overflow-hidden flex flex-col ${
              isCardOut
                ? 'h-[95%] -translate-y-3 -rotate-[2deg] shadow-[0_14px_24px_rgba(20,16,12,0.34)] z-20'
                : 'h-[92%] translate-y-0 rotate-[0.25deg] shadow-[0_4px_10px_rgba(20,16,12,0.22)] cursor-pointer hover:-translate-y-1.5 z-10'
            }`}
            style={{
              background: 'linear-gradient(180deg, #faf7ee 0%, #f1ecdd 100%)',
            }}
          >
            {/* Faint grey agency roundel watermark across the checkout card body */}
            <div className="absolute inset-x-0 bottom-3 top-14 flex items-center justify-center pointer-events-none">
              <RoundelStampSvg
                agencyName={agencyName}
                maskId="checkoutCardWatermark"
                color="#57534e"
                opacity={0.06}
                tiltDeg={-14}
                className="w-[78%]"
              />
            </div>

            {/* Header Block: MetroCraft / [Agency Name] / Fare History */}
            <div className="relative z-10 border-b-[1.5px] border-stone-900 px-2 pt-1.5 pb-1.5 text-center leading-tight shrink-0">
              <div className="min-w-0">
                <div className="font-typewriter text-[8px] font-bold uppercase tracking-[0.2em] text-stone-700">
                  MetroCraft
                </div>
                <div className="font-typewriter text-[10px] font-bold uppercase tracking-[0.04em] text-stone-950 truncate px-1">
                  {agencyName || 'Transit Authority'}
                </div>
                <div className="font-typewriter text-[8.5px] font-bold uppercase tracking-[0.14em] text-stone-800">
                  Fare History
                </div>
              </div>
              {isCardOut && (
                <button
                  type="button"
                  data-allow-view-click="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedIdx(null);
                    setPulled(false);
                  }}
                  title="Tuck card back into sleeve"
                  className="absolute top-1 right-1 w-4 h-4 flex items-center justify-center text-stone-500 hover:text-stone-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Single scroll container keeps sticky header and full-length rows pixel-aligned */}
            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {/* Column Headers: centered Model | split Date Applied (top) over YY | MM | DD (bottom) */}
              <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_70px] border-b border-stone-900 text-[8px] font-bold uppercase bg-[#f5f0e2]">
                <div className="px-1.5 py-1 flex items-center justify-center border-r border-stone-800 text-stone-900 tracking-[0.08em]">
                  Model
                </div>
                <div className="flex flex-col">
                  <div className="border-b border-stone-700/80 py-[2px] text-center text-[6.8px] font-extrabold tracking-[0.05em] text-stone-900 leading-none">
                    Date Applied
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-stone-600/65 py-[2px] text-[7px] font-typewriter font-bold text-stone-800 leading-none">
                    <span className="flex items-center justify-center">YY</span>
                    <span className="flex items-center justify-center">MM</span>
                    <span className="flex items-center justify-center">DD</span>
                  </div>
                </div>
              </div>

              {/* Typewriter Log Rows */}
              {rows.map((entry, idx) => {
                const { yy, mm, dd } = formatThreeColDate(entry.day);
                const isSelected = selectedIdx === idx;
                const isActive = idx === activeRowIdx;
                return (
                  <button
                    key={`${entry.day}-${entry.modelId}-${idx}`}
                    type="button"
                    data-allow-view-click="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPulled(true);
                      setSelectedIdx(isSelected ? null : idx);
                    }}
                    className={`w-full text-left grid grid-cols-[minmax(0,1fr)_70px] items-stretch border-b border-stone-500/45 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#1e3a5f]/15'
                        : 'hover:bg-stone-900/[0.06]'
                    }`}
                  >
                    <div className="px-1.5 py-1 border-r border-stone-800/75 min-w-0 flex items-center justify-between gap-1">
                      <span className="font-typewriter text-[9px] font-bold text-stone-900 truncate">
                        {getSchemeDisplayName(entry)}
                      </span>
                      {isActive && (
                        <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-[#15803d]" title="Currently active" />
                      )}
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-stone-500/45 font-typewriter text-[9px] font-bold text-stone-900">
                      <span className="flex items-center justify-center">{yy}</span>
                      <span className="flex items-center justify-center">{mm}</span>
                      <span className="flex items-center justify-center">{dd}</span>
                    </div>
                  </button>
                );
              })}

              {Array.from({ length: fillerCount }).map((_, i) => (
                <div
                  key={`blank-${i}`}
                  className="grid grid-cols-[minmax(0,1fr)_70px] h-[24px] border-b border-stone-500/45"
                  aria-hidden="true"
                >
                  <div className="border-r border-stone-800/75" />
                  <div className="grid grid-cols-3 divide-x divide-stone-500/45" />
                </div>
              ))}
            </div>
          </div>

          {/* Manila Library Sleeve Front Lip + Indigo-Navy Agency Roundel Rubber Stamp */}
          <button
            type="button"
            data-allow-view-click="true"
            onClick={() => {
              if (isCardOut) {
                setSelectedIdx(null);
                setPulled(false);
              } else {
                setPulled(true);
              }
            }}
            aria-label={isCardOut ? 'Tuck checkout card back in sleeve' : 'Pull out checkout card'}
            className={`absolute inset-x-0 bottom-0 rounded-b-[4px] rounded-t-[2px] border border-amber-950/45 shadow-[0_6px_14px_rgba(20,14,6,0.28),inset_0_1px_0_rgba(255,255,255,0.42)] flex items-center justify-center overflow-hidden cursor-pointer transition-all duration-300 ${
              isCardOut ? 'h-[34%] z-10' : 'h-[73%] z-20 hover:h-[69%]'
            }`}
            style={{
              background:
                'linear-gradient(180deg, #e5cf9f 0%, #d8be85 52%, #cca969 100%)',
            }}
          >
            {/* Semi-circle thumb notch cut into the top lip of the manila sleeve */}
            <div
              className="absolute -top-3 left-1/2 -translate-x-1/2 w-12 h-6 rounded-full border border-amber-950/35 shadow-[inset_0_2px_4px_rgba(0,0,0,0.22)]"
              style={{ background: '#f5efe2' }}
              aria-hidden="true"
            />
            {/* Side gusset creases */}
            <div className="absolute inset-y-0 left-2 w-[1px] border-l border-dashed border-amber-950/25" aria-hidden="true" />
            <div className="absolute inset-y-0 right-2 w-[1px] border-r border-dashed border-amber-950/25" aria-hidden="true" />

            {/* Indigo-navy rubber stamp imprint on the front pocket */}
            <RoundelStampSvg
              agencyName={agencyName}
              maskId="pocketSleeveRubberStamp"
              color="#1e3a5f"
              opacity={0.72}
              tiltDeg={-6}
              className={`transition-all duration-300 ${isCardOut ? 'w-[42%] translate-y-1' : 'w-[54%] translate-y-1'}`}
            />

            <span className="absolute bottom-1 right-2 font-typewriter text-[7.5px] font-bold uppercase tracking-wider text-amber-950/70">
              {isCardOut ? 'Tuck Card' : 'Tap to Pull'}
            </span>
          </button>

          {/* Compact Carbon-Copy Detail Slip when a row is selected */}
          {selectedEntry && (
            <div
              data-allow-view-click="true"
              className="absolute inset-x-1 bottom-2 z-30 rounded-[3px] border-2 border-[#1e3a5f] bg-[#f4f7fb] shadow-[0_12px_24px_rgba(0,0,0,0.38)] p-2 space-y-1.5 text-stone-900"
            >
              <div className="flex items-start justify-between gap-1 border-b border-dashed border-[#1e3a5f]/50 pb-1">
                <div className="min-w-0">
                  <div className="font-typewriter text-[10px] font-bold text-[#1e3a5f] truncate">
                    {getSchemeDisplayName(selectedEntry)}
                  </div>
                  <div className="font-typewriter text-[8px] text-stone-600">
                    Applied {formatGameDateShort(selectedEntry.day)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {selectedIdx === activeRowIdx && (
                    <span className="px-1 py-[1px] border border-[#15803d] text-[#15803d] font-typewriter text-[7px] font-bold uppercase -rotate-3">
                      Active
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedIdx(null)}
                    className="p-0.5 text-stone-500 hover:text-stone-950 cursor-pointer"
                    aria-label="Close detail slip"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {selectedEntry.snapshot ? (
                <>
                  <div className="space-y-0.5 text-[8.5px] font-typewriter">
                    {renderSnapshotSummary(selectedEntry)?.map((l) => (
                      <div key={l.k} className="flex justify-between gap-2">
                        <span className="text-stone-600 shrink-0">{l.k}:</span>
                        <span className="font-bold text-stone-950 truncate">{l.v}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadSnapshotIntoDraft(selectedEntry.snapshot!, selectedEntry);
                      setSelectedIdx(null);
                      setPulled(false);
                    }}
                    className="w-full py-1 rounded-[2px] border border-[#1e3a5f] bg-[#1e3a5f] hover:bg-[#172f4d] text-white font-typewriter text-[8.5px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Load into Draft</span>
                  </button>
                </>
              ) : (
                <div className="text-[8px] font-typewriter italic text-stone-500 text-center py-0.5">
                  Preset log — no snapshot saved
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
