import React, { useMemo, useRef, useState } from 'react';
import { GameState, LedgerRange, TransitMode } from '../types/game';
import { GripHorizontal, X } from 'lucide-react';
import { useDraggableWindow } from '../hooks/useDraggableWindow';

interface LedgerModalProps {
  gameState: GameState;
  onClose: () => void;
}

const RANGES: { key: LedgerRange; fullLabel: string; days: number }[] = [
  { key: '1m', fullLabel: 'Past 1 Month', days: 30 },
  { key: '3m', fullLabel: 'Past 3 Months', days: 90 },
  { key: '6m', fullLabel: 'Past 6 Months', days: 180 },
  { key: '1y', fullLabel: 'Past 1 Year', days: 365 },
  { key: '3y', fullLabel: 'Past 3 Years', days: 1095 },
  { key: 'all', fullLabel: 'All Time', days: Infinity },
];

const MODE_SUBTABS: { key: 'all' | TransitMode; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'bus', label: 'Bus' },
  { key: 'streetcar', label: 'Streetcar' },
  { key: 'lrt', label: 'LRT' },
  { key: 'subway', label: 'Subway' },
];

function formatSignedMillions(val: number, decimals = 3, showPlus = true): string {
  const rounded = Number(val.toFixed(decimals));
  if (Math.abs(rounded) === 0) {
    return `$0.${'0'.repeat(decimals)}M`;
  }
  const absStr = Math.abs(rounded).toFixed(decimals);
  if (rounded < 0) return `-$${absStr}M`;
  return showPlus ? `+$${absStr}M` : `$${absStr}M`;
}

function MiniProjectDiagram({
  points,
  mode,
}: {
  points: { x: number; y: number }[];
  mode: TransitMode;
}) {
  if (!points || points.length === 0) {
    return (
      <div className="w-[74px] h-[50px] rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-[9px] text-slate-500 font-mono shrink-0">
        {mode.toUpperCase()}
      </div>
    );
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const pad = 7;
  const innerW = 74 - pad * 2;
  const innerH = 50 - pad * 2;
  const scale = Math.min(innerW / w, innerH / h);
  const offsetX = (74 - w * scale) / 2;
  const offsetY = (50 - h * scale) / 2;

  const normPts = points.map((p) => ({
    x: offsetX + (p.x - minX) * scale,
    y: offsetY + (p.y - minY) * scale,
  }));

  const strokeColor =
    mode === 'subway'
      ? '#60a5fa'
      : mode === 'lrt'
      ? '#a855f7'
      : mode === 'streetcar'
      ? '#f59e0b'
      : '#34d399';

  return (
    <svg
      width={74}
      height={50}
      viewBox="0 0 74 50"
      className="rounded-lg bg-slate-950 border border-slate-800 shrink-0"
    >
      {normPts.length >= 2 ? (
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={normPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
        />
      ) : (
        <rect
          x={normPts[0].x - 5}
          y={normPts[0].y - 5}
          width={10}
          height={10}
          rx={2}
          fill={strokeColor}
        />
      )}
      {normPts.length >= 2 && (
        <>
          <circle cx={normPts[0].x} cy={normPts[0].y} r={2.5} fill="#ffffff" />
          <circle
            cx={normPts[normPts.length - 1].x}
            cy={normPts[normPts.length - 1].y}
            r={2.5}
            fill="#ffffff"
          />
        </>
      )}
    </svg>
  );
}

export const LedgerModal: React.FC<LedgerModalProps> = ({ gameState, onClose }) => {
  const [modalTab, setModalTab] = useState<'cashflow' | 'projects'>('cashflow');
  const [modeFilter, setModeFilter] = useState<'all' | TransitMode>('all');
  const [rangeIdx, setRangeIdx] = useState<number>(0);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const { dragStyle, dragHandleProps } = useDraggableWindow(modalRef, true);

  const activeRange = RANGES[rangeIdx] || RANGES[0];

  const summary = useMemo(() => {
    const minDay =
      activeRange.days === Infinity ? 0 : Math.max(1, gameState.day - activeRange.days);
    const filtered = gameState.ledgerEntries.filter((e) => e.day >= minDay);

    const totals = {
      fares: 0,
      bonus: 0,
      staffing: 0,
      maintenance: 0,
      infra: 0,
      vehicles: 0,
    };

    for (const e of filtered) {
      totals[e.category] += e.amount;
    }

    const operatingNet = totals.fares + totals.staffing + totals.maintenance;
    const totalNet =
      totals.fares +
      totals.bonus +
      totals.staffing +
      totals.maintenance +
      totals.infra +
      totals.vehicles;

    return { filtered: filtered.slice(-60).reverse(), totals, operatingNet, totalNet };
  }, [gameState.ledgerEntries, gameState.day, activeRange.days]);

  const filteredArchivedProjects = useMemo(() => {
    const list = gameState.archivedProjects || [];
    if (modeFilter === 'all') return list;
    return list.filter((p) => p.mode === modeFilter);
  }, [gameState.archivedProjects, modeFilter]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div
        ref={modalRef}
        style={dragStyle}
        className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        <div
          {...dragHandleProps}
          className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60 cursor-move touch-none select-none"
          title="Drag header to move window"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <GripHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white truncate">Finances</h3>
              <p className="text-xs text-slate-400 truncate">
                {gameState.agencyName} · Treasury:{' '}
                {gameState.gameMode === 'sandbox'
                  ? 'SANDBOX'
                  : `$${gameState.treasury.toFixed(2)}M`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Modal Tabs: Cashflow Ledger vs Past Infrastructure Projects */}
        <div className="px-4 pt-3 pb-2 border-b border-slate-800 bg-slate-950/35 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModalTab('cashflow')}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-bold transition ${
              modalTab === 'cashflow'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Cashflow Ledger
          </button>
          <button
            type="button"
            onClick={() => setModalTab('projects')}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-bold transition ${
              modalTab === 'projects'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Past Infrastructure Projects ({(gameState.archivedProjects || []).length})
          </button>
        </div>

        {modalTab === 'cashflow' ? (
          <div className="p-4 overflow-y-auto space-y-4">
            {/* Stepped Timeframe Slider with 6 Tick Marks & Left-Justified Full Label */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/90">
              <input
                type="range"
                min={0}
                max={RANGES.length - 1}
                step={1}
                value={rangeIdx}
                onChange={(e) => setRangeIdx(Number(e.target.value))}
                aria-label="Finances timeframe"
                className="w-full accent-sky-500 cursor-pointer block"
              />
              <div className="flex justify-between px-1.5 mt-1" aria-hidden="true">
                {RANGES.map((r, i) => (
                  <span
                    key={r.key}
                    className={`w-0.5 h-2 rounded-full transition-colors ${
                      i === rangeIdx ? 'bg-sky-400 h-2.5' : 'bg-slate-600'
                    }`}
                  />
                ))}
              </div>
              <div className="mt-1.5 text-left text-xs font-bold text-sky-300">
                {activeRange.fullLabel}
              </div>
            </div>

            {/* Breakdown Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 tabular-nums">
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Farebox Revenue</div>
                <div className="text-sm font-mono font-bold text-emerald-400">
                  {formatSignedMillions(summary.totals.fares, 3)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Vehicle Ops ($/100km)</div>
                <div className="text-sm font-mono font-bold text-rose-400">
                  {formatSignedMillions(summary.totals.staffing, 3, false)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Yard Maintenance</div>
                <div className="text-sm font-mono font-bold text-amber-400">
                  {formatSignedMillions(summary.totals.maintenance, 3, false)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Capital Infra</div>
                <div className="text-sm font-mono font-bold text-slate-200">
                  {formatSignedMillions(summary.totals.infra, 2, false)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Rolling Stock</div>
                <div className="text-sm font-mono font-bold text-slate-200">
                  {formatSignedMillions(summary.totals.vehicles, 2, false)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Operating Cashflow</div>
                <div
                  className={`text-sm font-mono font-bold ${
                    summary.operatingNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatSignedMillions(summary.operatingNet, 3)}
                </div>
                {summary.totals.bonus > 0 && (
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    Incl. Grant: {formatSignedMillions(summary.totalNet, 2)}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Entries */}
            <div className="space-y-1 max-h-[240px] overflow-y-auto pr-1">
              {summary.filtered.map((entry, idx) => (
                <div
                  key={`${entry.day}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-950/60 border border-slate-800/70 text-xs"
                >
                  <div className="min-w-0 truncate text-slate-300">
                    <span className="font-mono text-slate-500 mr-2">D{entry.day}</span>
                    <span>{entry.label}</span>
                  </div>
                  <span
                    className={`font-mono font-bold shrink-0 tabular-nums ${
                      entry.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatSignedMillions(entry.amount, 4)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-4 overflow-y-auto space-y-3">
            {/* Mode Filter Sub-Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {MODE_SUBTABS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setModeFilter(m.key)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border transition ${
                    modeFilter === m.key
                      ? 'bg-emerald-600/30 border-emerald-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {filteredArchivedProjects.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-950/70 border border-slate-800 text-center text-xs text-slate-400">
                No major infrastructure projects recorded yet for this mode. Curved track corridors,
                major stations, bus terminals, and capital projects are archived automatically upon completion.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {filteredArchivedProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-start gap-3"
                  >
                    <MiniProjectDiagram points={proj.miniPathPoints} mode={proj.mode} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            {proj.name}
                          </div>
                          <div className="text-[10.5px] text-slate-400">
                            {proj.mode.toUpperCase()} · Completed Day {proj.completedDay}
                            {proj.lengthKm ? ` · ${proj.lengthKm.toFixed(2)} km` : ''}
                            {proj.minRadiusM ? ` · Min R ${Math.round(proj.minRadiusM)} m` : ''}
                            {proj.trackCount ? ` · ${proj.trackCount}T` : ''}
                          </div>
                        </div>
                        <div className="text-xs font-mono font-extrabold tabular-nums text-emerald-400 shrink-0">
                          ${proj.costBreakdown.total.toFixed(2)}M
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-300 leading-snug">
                        {proj.description}
                      </div>

                      <div className="flex flex-wrap gap-2 text-[10px] font-mono tabular-nums text-slate-400 pt-0.5">
                        {proj.costBreakdown.trackBoring > 0 && (
                          <span>Track/Bore ${proj.costBreakdown.trackBoring.toFixed(2)}M</span>
                        )}
                        {proj.costBreakdown.demolition > 0 && (
                          <span>Demo/ROW ${proj.costBreakdown.demolition.toFixed(2)}M</span>
                        )}
                        {proj.costBreakdown.structures > 0 && (
                          <span>Structures ${proj.costBreakdown.structures.toFixed(2)}M</span>
                        )}
                        {proj.costBreakdown.stationsAndTerminals > 0 && (
                          <span>
                            Stns/Terms ${proj.costBreakdown.stationsAndTerminals.toFixed(2)}M
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

