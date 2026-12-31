import React, { useEffect, useMemo, useRef } from 'react';
import { Dice5, Pin, PinOff, X } from 'lucide-react';
import { GameState, TransitMode } from '../types/game';
import { ProtoRouteBatch, ProtoRouteSuggestion } from '../engine/routeRecommender';
import { ConsolePlate, HardSwitchKey, LcdWell } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';
import { idxOf } from '../engine/cityGenerator';

interface RouteSuggestionsModalProps {
  gameState: GameState;
  batch: ProtoRouteBatch;
  selectedId: string | null;
  pinnedId: string | null;
  replacedNotice: string | null;
  topOffsetPx: number;
  onSelectSuggestion: (s: ProtoRouteSuggestion) => void;
  onTogglePin: (id: string) => void;
  onRefresh: () => void;
  onClose: () => void;
}

const MODE_LABELS: Record<TransitMode, string> = {
  bus: 'Bus',
  streetcar: 'Streetcar',
  lrt: 'LRT',
  subway: 'Subway',
};

function formatKindTag(s: ProtoRouteSuggestion): string {
  if (s.kind === 'extension') return s.relatedRouteLabel ? `Extends ${s.relatedRouteLabel}` : 'Extension';
  if (s.kind === 'branch') return s.relatedRouteLabel ? `Branches ${s.relatedRouteLabel}` : 'Branch';
  if (s.kind === 'upgrade') return s.relatedRouteLabel ? `Upgrades ${s.relatedRouteLabel}` : 'Upgrade';
  return 'New Line';
}

function formatDistance(oneWayKm: number, units: 'metric' | 'imperial'): string {
  if (units === 'imperial') return `${(oneWayKm * 0.621371).toFixed(1)} mi`;
  return `${oneWayKm.toFixed(1)} km`;
}

/** Tiny crisp mini-map inset preview centered on a proto route corridor. */
const MiniCorridorInset: React.FC<{
  gameState: GameState;
  suggestion: ProtoRouteSuggestion;
  active: boolean;
}> = ({ gameState, suggestion, active }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#0c1626';
    ctx.fillRect(0, 0, W, H);

    const path = suggestion.path;
    if (path.length < 2) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of path) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const padTiles = 10;
    minX = Math.max(0, minX - padTiles);
    maxX = Math.min(255, maxX + padTiles);
    minY = Math.max(0, minY - padTiles);
    maxY = Math.min(191, maxY + padTiles);

    const spanX = Math.max(18, maxX - minX);
    const spanY = Math.max(12, maxY - minY);
    const scale = Math.min((W - 8) / spanX, (H - 8) / spanY);
    const offX = (W - spanX * scale) / 2;
    const offY = (H - spanY * scale) / 2;
    const tx = (x: number) => offX + (x - minX) * scale;
    const ty = (y: number) => offY + (y - minY) * scale;

    // Coarse terrain/road backdrop
    const step = spanX > 70 ? 2 : 1;
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y += step) {
      for (let x = Math.floor(minX); x <= Math.ceil(maxX); x += step) {
        const ti = idxOf(x, y);
        const zone = gameState.zoneArr[ti];
        const rTier = gameState.roadTierArr[ti];
        if (zone === 0) {
          ctx.fillStyle = '#102844';
          ctx.fillRect(tx(x), ty(y), step * scale + 0.6, step * scale + 0.6);
        } else if (rTier >= 3 && rTier <= 4) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(tx(x), ty(y), step * scale + 0.5, step * scale + 0.5);
        } else if (rTier === 5) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(tx(x), ty(y), step * scale + 0.5, step * scale + 0.5);
        } else if (zone === 5) {
          ctx.fillStyle = '#163526';
          ctx.fillRect(tx(x), ty(y), step * scale + 0.4, step * scale + 0.4);
        } else if (zone === 2 || zone === 3 || zone === 6) {
          ctx.fillStyle = '#1a2538';
          ctx.fillRect(tx(x), ty(y), step * scale + 0.4, step * scale + 0.4);
        }
      }
    }

    // Existing routes faintly for context
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1.25;
    for (const r of gameState.routes) {
      if (r.isBlueprint || r.path.length < 2) continue;
      ctx.strokeStyle = r.color || '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(tx(r.path[0].x), ty(r.path[0].y));
      for (let i = 2; i < r.path.length; i += 2) {
        ctx.lineTo(tx(r.path[i].x), ty(r.path[i].y));
      }
      const last = r.path[r.path.length - 1];
      ctx.lineTo(tx(last.x), ty(last.y));
      ctx.stroke();
    }
    ctx.restore();

    // Proto route dashed line (cased, zero stop dots)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([4.5, 3]);
    ctx.strokeStyle = active ? '#ffffff' : 'rgba(248,250,252,0.75)';
    ctx.lineWidth = active ? 3.4 : 2.8;
    ctx.beginPath();
    ctx.moveTo(tx(path[0].x), ty(path[0].y));
    for (let i = 1; i < path.length; i++) ctx.lineTo(tx(path[i].x), ty(path[i].y));
    ctx.stroke();

    ctx.strokeStyle = suggestion.color || '#38bdf8';
    ctx.lineWidth = active ? 2.1 : 1.7;
    ctx.beginPath();
    ctx.moveTo(tx(path[0].x), ty(path[0].y));
    for (let i = 1; i < path.length; i++) ctx.lineTo(tx(path[i].x), ty(path[i].y));
    ctx.stroke();
    ctx.setLineDash([]);

    // Terminal dots only
    for (const ep of [path[0], path[path.length - 1]]) {
      ctx.beginPath();
      ctx.arc(tx(ep.x), ty(ep.y), 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = '#f8fafc';
      ctx.stroke();
    }
    ctx.restore();
  }, [gameState, suggestion, active]);

  return (
    <canvas
      ref={ref}
      width={144}
      height={64}
      className="w-full h-[54px] rounded border border-zinc-950/90 bg-[#0c1626] block"
    />
  );
};

const ScoreBarRow: React.FC<{ label: string; value: number | null; barClass: string }> = ({
  label,
  value,
  barClass,
}) => (
  <div className="flex items-center gap-2 text-[10px]">
    <span className="w-[82px] shrink-0 text-slate-300 font-semibold">{label}</span>
    {value === null ? (
      <span className="flex-1 text-right font-lcd text-[9.5px] font-bold text-slate-400 tracking-wide">
        N/A
      </span>
    ) : (
      <>
        <div className="flex-1 h-2 rounded-sm bg-zinc-950 border border-zinc-800/90 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-200 ${barClass}`}
            style={{ width: `${Math.max(4, Math.min(100, value))}%` }}
          />
        </div>
        <span className="w-6 text-right font-lcd text-[9.5px] font-bold text-slate-200 tabular-nums">
          {value}
        </span>
      </>
    )}
  </div>
);

export const RouteSuggestionsModal: React.FC<RouteSuggestionsModalProps> = ({
  gameState,
  batch,
  selectedId,
  pinnedId,
  replacedNotice,
  topOffsetPx,
  onSelectSuggestion,
  onTogglePin,
  onRefresh,
  onClose,
}) => {
  const units = gameState.settings?.units || 'metric';
  const layoutStyle = gameState.settings?.routeAdvisorSettings?.layoutStyle ?? 'either';

  const selected = useMemo(
    () => batch.suggestions.find((s) => s.id === selectedId) || batch.suggestions[0] || null,
    [batch.suggestions, selectedId]
  );

  const grouped = useMemo(() => {
    if (layoutStyle !== 'either') {
      return [{ heading: null as string | null, items: batch.suggestions }];
    }
    const nbhd = batch.suggestions.filter((s) => s.layout === 'neighbourhood');
    const grid = batch.suggestions.filter((s) => s.layout === 'grid');
    const groups: { heading: string | null; items: ProtoRouteSuggestion[] }[] = [];
    if (nbhd.length > 0) groups.push({ heading: 'Neighbourhood', items: nbhd });
    if (grid.length > 0) groups.push({ heading: 'Grid', items: grid });
    return groups;
  }, [batch.suggestions, layoutStyle]);

  return (
    <div
      style={{ top: `${Math.max(98, topOffsetPx + 48)}px` }}
      className="fixed right-2 sm:right-4 z-30 w-[min(368px,calc(100vw-1rem))] max-h-[calc(100vh-158px)] flex flex-col pointer-events-none"
    >
      <ConsolePlate className="pointer-events-auto flex flex-col overflow-hidden p-2.5 gap-2 shadow-[0_18px_40px_rgba(0,0,0,0.68)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-950/80">
          <div className="min-w-0 flex items-center gap-2">
            <span
              className="text-[11px] font-extrabold uppercase tracking-wider truncate"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Route Ideas
            </span>
            <LcdWell tone="neutral" className="px-1.5 py-0.5 text-[9px] font-bold uppercase shrink-0">
              Advisory
            </LcdWell>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <HardSwitchKey
              compact
              tone="frost"
              onClick={onRefresh}
              className="min-h-[28px] px-2 text-[10px]"
              title="Refresh route ideas"
              aria-label="Refresh route ideas"
            >
              <Dice5 className="w-3.5 h-3.5" />
            </HardSwitchKey>
            <HardSwitchKey
              compact
              tone="dark"
              onClick={onClose}
              className="min-h-[28px] px-1.5"
              title="Close Route Ideas"
              aria-label="Close Route Ideas"
            >
              <X className="w-3.5 h-3.5" />
            </HardSwitchKey>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto space-y-2 pr-0.5">
          {batch.disclaimer && (
            <div className="rounded-md bg-amber-950/55 border border-amber-500/40 px-2.5 py-1.5 text-[10.5px] leading-snug text-amber-100">
              {batch.disclaimer}
            </div>
          )}

          {replacedNotice && (
            <div className="rounded-md bg-emerald-950/55 border border-emerald-500/40 px-2.5 py-1.5 text-[10.5px] leading-snug text-emerald-100">
              {replacedNotice}
            </div>
          )}

          {batch.suggestions.length === 0 ? (
            <div className="rounded-md bg-slate-950/70 border border-slate-800 px-3 py-4 text-center text-[11px] text-slate-300">
              No viable corridors fit your current length and mode settings. Try widening Max Route Length in Settings.
            </div>
          ) : (
            <div className="space-y-2">
              {grouped.map((g, gi) => (
                <div key={g.heading || `all_${gi}`} className="space-y-1">
                  {g.heading && (
                    <div
                      className="text-[9.5px] font-bold uppercase tracking-wider px-0.5"
                      style={ENGRAVED_ON_GUNMETAL_STYLE}
                    >
                      {g.heading}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    {g.items.map((s) => {
                      const isSel = selected?.id === s.id;
                      const isPinned = pinnedId === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectSuggestion(s)}
                          className={`text-left rounded-lg p-1.5 border transition cursor-pointer min-w-0 ${
                            isSel
                              ? 'bg-slate-800/95 border-sky-300/85 shadow-[0_0_0_1px_rgba(125,211,252,0.4)]'
                              : 'bg-slate-950/70 border-zinc-900 hover:border-slate-600'
                          }`}
                        >
                          <MiniCorridorInset gameState={gameState} suggestion={s} active={isSel} />
                          <div className="mt-1 flex items-center justify-between gap-1">
                            <span
                              className="inline-block px-1.5 py-[1px] rounded text-[8.5px] font-extrabold uppercase tracking-wide text-white shrink-0"
                              style={{ backgroundColor: s.color }}
                            >
                              {MODE_LABELS[s.mode]}
                            </span>
                            <span className="text-[9px] text-slate-400 font-semibold truncate flex items-center gap-0.5">
                              {isPinned && <Pin className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
                              {s.author}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10.5px] font-bold text-slate-100 leading-tight truncate">
                            {s.title}
                          </div>
                          <div className="text-[9px] text-slate-400 tabular-nums truncate">
                            {s.estDailyRiders.toLocaleString()} ± {s.estDailyRidersMargin.toLocaleString()} / day
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Selected proposal info pop-up */}
          {selected && (
            <div className="rounded-lg bg-[#0d1520] border border-slate-700/85 p-2.5 space-y-2 shadow-inner">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide text-white"
                      style={{ backgroundColor: selected.color }}
                    >
                      {MODE_LABELS[selected.mode]}
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-sky-300">
                      {formatKindTag(selected)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12px] font-extrabold text-white leading-tight">
                    {selected.title}
                  </div>
                  <div className="text-[9.5px] text-slate-400">
                    Prepared by <span className="font-semibold text-slate-200">{selected.author}</span>
                  </div>
                </div>
                <HardSwitchKey
                  compact
                  tone={pinnedId === selected.id ? 'amber' : 'dark'}
                  active={pinnedId === selected.id}
                  onClick={() => onTogglePin(selected.id)}
                  className="min-h-[28px] px-2 text-[9.5px] shrink-0"
                  title={pinnedId === selected.id ? 'Unpin from map' : 'Keep on map while building'}
                >
                  {pinnedId === selected.id ? (
                    <>
                      <PinOff className="w-3 h-3" />
                      <span>Pinned</span>
                    </>
                  ) : (
                    <>
                      <Pin className="w-3 h-3" />
                      <span>Pin</span>
                    </>
                  )}
                </HardSwitchKey>
              </div>

              <div className="grid grid-cols-2 gap-1.5 tabular-nums">
                <LcdWell tone="neutral" className="px-2 py-1">
                  <div className="text-[8.5px] font-sans uppercase text-slate-400">Est. Riders / Day</div>
                  <div className="text-[11px] font-bold text-[#fff1d0]">
                    {selected.estDailyRiders.toLocaleString()} ± {selected.estDailyRidersMargin.toLocaleString()}
                  </div>
                </LcdWell>
                <LcdWell tone="green" className="px-2 py-1">
                  <div className="text-[8.5px] font-sans uppercase text-slate-400">Est. Revenue / Day</div>
                  <div className="text-[11px] font-bold">
                    ${selected.estDailyRev.toLocaleString()} ± ${selected.estDailyRevMargin.toLocaleString()}
                  </div>
                </LcdWell>
                <div className="rounded bg-slate-950/75 border border-slate-800 px-2 py-1">
                  <div className="text-[8.5px] uppercase text-slate-400 font-semibold">Length &amp; Cycle</div>
                  <div className="text-[10.5px] font-bold text-slate-100">
                    {formatDistance(selected.oneWayKm, units)} · {selected.roundTripMin} min RT
                  </div>
                </div>
                <div className="rounded bg-slate-950/75 border border-slate-800 px-2 py-1">
                  <div className="text-[8.5px] uppercase text-slate-400 font-semibold">Est. Fleet</div>
                  <div className="text-[10.5px] font-bold text-slate-100 truncate">
                    {selected.peakFleetNeeded}× {selected.vehShortName} ({selected.estHeadwayMin}m)
                  </div>
                </div>
              </div>

              <div className="text-[9.5px] text-slate-300 leading-snug">
                <span className="font-semibold text-slate-100">{selected.infraNote}.</span>{' '}
                {selected.rationale}
              </div>

              <div className="space-y-1 pt-1 border-t border-slate-800/80">
                <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                  Corridor Scorecard
                </div>
                <ScoreBarRow label="POIs" value={selected.scorecard.pois} barClass="bg-sky-400" />
                <ScoreBarRow
                  label="Underserved"
                  value={selected.scorecard.underserved}
                  barClass="bg-emerald-400"
                />
                <ScoreBarRow
                  label="Crowd Relief"
                  value={selected.scorecard.crowdRelief}
                  barClass="bg-amber-400"
                />
                <ScoreBarRow
                  label="Future Growth"
                  value={selected.scorecard.futureGrowth}
                  barClass="bg-violet-400"
                />
              </div>

              <div className="text-[9px] text-slate-500 text-center pt-0.5">
                Staff recommendation only — you still build and run the route.
              </div>
            </div>
          )}
        </div>
      </ConsolePlate>
    </div>
  );
};
