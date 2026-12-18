import React from 'react';
import { AlertTriangle, CheckCircle2, Construction, MapPin, Trash2, X } from 'lucide-react';
import { GameState } from '../types/game';
import { ConsolePlate, HardSwitchKey, LcdWell, Screw } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE, GUNMETAL_PLATE_BG } from './console/consoleTokens';
import { CONSOLE_SUBWELL_CLASS } from './governance/governanceShared';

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
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <ConsolePlate
          surface="gunmetal"
          className="overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.8)]"
        >
          {/* Bolted Status Header */}
          <div
            className={`px-4 py-3 border-b border-zinc-950 flex items-center justify-between gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${
              z.status === 'phase2' ? 'bg-emerald-950/35' : 'bg-amber-950/35'
            }`}
            style={{ backgroundImage: GUNMETAL_PLATE_BG }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Screw angleDeg={-20} size="sm" className="hidden sm:inline-flex" />
              {z.status === 'phase2' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Construction className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div
                  className={`text-[11px] font-extrabold uppercase tracking-wider ${
                    z.status === 'phase2' ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {z.status === 'notice'
                    ? `City Planning Notice · Starts in ${daysRemaining}d`
                    : z.status === 'phase1'
                    ? `Phase 1 Mandate Closure · ${daysRemaining}d remaining`
                    : `Phase 2 Move-In · ${daysRemaining}d remaining`}
                </div>
                <h3
                  className="text-sm font-black truncate"
                  style={ENGRAVED_ON_GUNMETAL_STYLE}
                >
                  {z.kind && z.kind !== 'neighbourhood'
                    ? z.neighborhoodName
                    : `${z.neighborhoodName} Redevelopment`}
                </h3>
              </div>
            </div>
            <HardSwitchKey
              tone="dark"
              compact
              onClick={onClose}
              className="min-w-[34px] min-h-[34px] !px-2 shrink-0"
              aria-label="Close Redevelopment Details"
            >
              <X className="w-4 h-4" />
            </HardSwitchKey>
          </div>

          <div className="p-4 space-y-3 text-xs text-slate-200 bg-[#151a22]">
            <div className="grid grid-cols-3 gap-2 text-center">
              <LcdWell tone="neutral" className="p-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                  Footprint
                </div>
                <div className="font-bold text-white mt-0.5">
                  {z.w}×{z.h} tiles
                </div>
              </LcdWell>
              <LcdWell tone="amber" className="p-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                  Road Reopen
                </div>
                <div className="font-bold mt-0.5">Day {z.phase1EndDay}</div>
              </LcdWell>
              <LcdWell tone="green" className="p-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                  Full Finish
                </div>
                <div className="font-bold mt-0.5">Day {z.phase2EndDay}</div>
              </LcdWell>
            </div>

            <div className="space-y-1.5">
              {z.summaryBullets.map((line, idx) => (
                <div
                  key={idx}
                  className={`${CONSOLE_SUBWELL_CLASS} flex items-start gap-2 !p-2 text-[11.5px] leading-relaxed`}
                >
                  <span className="text-amber-400 font-black mt-0.5">•</span>
                  <span>{line}</span>
                </div>
              ))}
            </div>

            {z.discountPct && z.discountExpiresDay && gameState.day < z.discountExpiresDay && (
              <div className="p-2.5 rounded-lg bg-[#0b1f16] border border-emerald-500/45 text-[11px] font-semibold text-emerald-200 shadow-[inset_0_1px_4px_rgba(0,0,0,0.7)]">
                Active Zone Track Discount: <strong>{z.discountPct}% off</strong> rebuild costs inside{' '}
                {z.neighborhoodName} through Day {z.discountExpiresDay}.
              </div>
            )}

            {z.status === 'phase1' && (
              <div className="p-2.5 rounded-lg bg-[#24180b] border border-amber-500/45 text-[11px] text-amber-200 flex items-start gap-2 shadow-[inset_0_1px_4px_rgba(0,0,0,0.7)]">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Surface, +1 elevated, and -1 shallow routes intersecting this zone are suspended by
                  City of {gameState.cityName} mandate until Day {z.phase1EndDay}. Deep (-2/-3)
                  tunnels continue running at 28 km/h RSZ bypass.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2.5 border-t border-zinc-950">
              {canCooperateSalvage && (
                <HardSwitchKey
                  tone="amber"
                  active
                  onClick={onClearMixedTracks}
                  className="min-h-[38px] px-3"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {z.status === 'notice'
                      ? `Salvage Mixed Track (${currentMixedCount}t · 60–75% + Discount)`
                      : `Clear Mixed Track (${currentMixedCount}t · +30d Phase 1)`}
                  </span>
                </HardSwitchKey>
              )}
              <HardSwitchKey
                tone="frost"
                active
                onClick={() => {
                  onLocateZone();
                  onClose();
                }}
                className="min-h-[38px] px-3"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Locate Zone</span>
              </HardSwitchKey>
            </div>
          </div>
        </ConsolePlate>
      </div>
    </div>
  );
};
