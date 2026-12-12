import React from 'react';
import { AlertTriangle, CheckCircle2, Construction, MapPin, Trash2, X } from 'lucide-react';
import { GameState } from '../types/game';

interface RedevelopmentModalProps {
  gameState: GameState;
  onLocateZone: () => void;
  onClearMixedTracks: () => void;
  onClose: () => void;
}

export const RedevelopmentModal: React.FC<RedevelopmentModalProps> = ({
  gameState,
  onLocateZone,
  onClearMixedTracks,
  onClose,
}) => {
  const z = gameState.activeRedevelopment;
  if (!z) return null;

  const currentMixedCount = gameState.tracks.filter(
    (tr) =>
      tr.id === 'track_sc_mixed' &&
      tr.tier === 0 &&
      tr.x >= z.x &&
      tr.x < z.x + z.w &&
      tr.y >= z.y &&
      tr.y < z.y + z.h
  ).length;

  const p1Progress =
    z.status === 'phase1'
      ? (gameState.day - z.phase1StartDay) / Math.max(1, z.phase1EndDay - z.phase1StartDay)
      : 0;
  const canCooperateSalvage =
    currentMixedCount > 0 && (z.status === 'notice' || (z.status === 'phase1' && p1Progress < 0.5));

  const daysRemaining =
    z.status === 'notice'
      ? Math.max(0, z.phase1StartDay - gameState.day)
      : z.status === 'phase1'
      ? Math.max(0, z.phase1EndDay - gameState.day)
      : Math.max(0, z.phase2EndDay - gameState.day);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div
          className={`px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 ${
            z.status === 'phase2' ? 'bg-emerald-950/40' : 'bg-amber-950/40'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {z.status === 'phase2' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Construction className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                {z.status === 'notice'
                  ? `City Planning Notice · Starts in ${daysRemaining}d`
                  : z.status === 'phase1'
                  ? `Phase 1 Mandate Closure · ${daysRemaining}d remaining`
                  : `Phase 2 Move-In · ${daysRemaining}d remaining`}
              </div>
              <h3 className="text-sm font-black text-white truncate">
                {z.neighborhoodName} Redevelopment
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            aria-label="Close Redevelopment Details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs text-slate-200">
          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400">Footprint</div>
              <div className="font-mono font-bold text-white">
                {z.w}×{z.h} tiles
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400">Road Reopen</div>
              <div className="font-mono font-bold text-amber-300">Day {z.phase1EndDay}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400">Full Finish</div>
              <div className="font-mono font-bold text-emerald-300">Day {z.phase2EndDay}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            {z.summaryBullets.map((line, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800/80 text-[11.5px] leading-relaxed"
              >
                <span className="text-amber-400 font-black mt-0.5">•</span>
                <span>{line}</span>
              </div>
            ))}
          </div>

          {z.discountPct && z.discountExpiresDay && gameState.day < z.discountExpiresDay && (
            <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200">
              Active Zone Track Discount: <strong>{z.discountPct}% off</strong> rebuild costs inside{' '}
              {z.neighborhoodName} through Day {z.discountExpiresDay}.
            </div>
          )}

          {z.status === 'phase1' && (
            <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Surface, +1 elevated, and -1 shallow routes intersecting this zone are suspended by
                City of {gameState.cityName} mandate until Day {z.phase1EndDay}. Deep (-2/-3)
                tunnels continue running at 28 km/h RSZ bypass.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
            {canCooperateSalvage && (
              <button
                type="button"
                onClick={onClearMixedTracks}
                className="min-h-[36px] px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-extrabold text-white flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {z.status === 'notice'
                    ? `Salvage Mixed Track (${currentMixedCount}t · 60–75% + Discount)`
                    : `Clear Mixed Track (${currentMixedCount}t · +30d Phase 1)`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onLocateZone();
                onClose();
              }}
              className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-extrabold text-white flex items-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Locate Zone</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
