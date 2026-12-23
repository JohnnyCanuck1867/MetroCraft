import React, { useRef } from 'react';
import { ConsoleInfoKey, ScrewPill } from './ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './consoleTokens';

interface UrbanEvolutionDialProps {
  enableRedevelopments: boolean;
  onChange: (next: boolean) => void;
  showInfo: boolean;
  onToggleInfo: () => void;
  disabled?: boolean;
}

export const UrbanEvolutionDial: React.FC<UrbanEvolutionDialProps> = ({
  enableRedevelopments,
  onChange,
  showInfo,
  onToggleInfo,
  disabled = false,
}) => {
  const dragStartRef = useRef<{ x: number; didDrag: boolean } | null>(null);

  const handleKnobPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    dragStartRef.current = { x: e.clientX, didDrag: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }
  };

  const handleKnobPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) >= 12) {
      start.didDrag = true;
      if (dx < 0 && enableRedevelopments) {
        onChange(false);
      } else if (dx > 0 && !enableRedevelopments) {
        onChange(true);
      }
    }
  };

  const handleKnobPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (!disabled && start && !start.didDrag) {
      onChange(!enableRedevelopments);
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center min-w-0">
      {/* Centered & Nudged-Up Engraved Heading */}
      <div className="mb-1 text-center">
        <span
          className="text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-wider whitespace-nowrap"
          style={ENGRAVED_ON_GUNMETAL_STYLE}
        >
          Urban Evolution
        </span>
      </div>

      {/* DORMANT & ACTIVE Riveted Pill Labels Anchored Over Their Upper Ticks */}
      <div className="flex items-center justify-center gap-1.5 sm:gap-2 -mb-2 relative z-10">
        <ScrewPill
          compact
          variant="cutout"
          fastener="rivet"
          label="DORMANT"
          lit={!enableRedevelopments}
          disabled={disabled}
          onClick={() => onChange(false)}
          ariaLabel="Set Urban Evolution to Dormant"
        />
        <ScrewPill
          compact
          variant="cutout"
          fastener="rivet"
          label="ACTIVE"
          lit={enableRedevelopments}
          disabled={disabled}
          onClick={() => onChange(true)}
          ariaLabel="Set Urban Evolution to Active"
        />
      </div>

      {/* Condensed Rotary Dial + Lower-Right (i) Info Key */}
      <div className="relative mt-0 w-full flex items-center justify-center select-none">
        <div className="relative w-[94px] h-[60px] sm:w-[108px] sm:h-[68px] flex items-center justify-center">
          {/* Left (-135deg) & Right (-45deg) Detent Ticks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[54%] w-[40px] sm:w-[46px] h-[2px] origin-left"
            style={{ transform: 'rotate(-135deg)' }}
          >
            <div
              className="ml-[30px] sm:ml-[35px] h-[2.5px] w-[9px] sm:w-[10px] rounded-full transition-colors duration-150 motion-reduce:transition-none"
              style={{
                background: !enableRedevelopments ? 'var(--mc-cream-white)' : '#64748b',
                boxShadow: !enableRedevelopments ? '0 0 6px var(--mc-cream-halo)' : 'none',
              }}
            />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[54%] w-[40px] sm:w-[46px] h-[2px] origin-left"
            style={{ transform: 'rotate(-45deg)' }}
          >
            <div
              className="ml-[30px] sm:ml-[35px] h-[2.5px] w-[9px] sm:w-[10px] rounded-full transition-colors duration-150 motion-reduce:transition-none"
              style={{
                background: enableRedevelopments ? 'var(--mc-cream-white)' : '#64748b',
                boxShadow: enableRedevelopments ? '0 0 6px var(--mc-cream-halo)' : 'none',
              }}
            />
          </div>

          {/* Recessed Dial Collar + Light Brushed-Metal Knurled Knob */}
          <button
            type="button"
            role="switch"
            aria-checked={enableRedevelopments}
            aria-label={`Urban Evolution: ${enableRedevelopments ? 'Active' : 'Dormant'}`}
            disabled={disabled}
            onPointerDown={handleKnobPointerDown}
            onPointerMove={handleKnobPointerMove}
            onPointerUp={handleKnobPointerUp}
            onPointerCancel={() => {
              dragStartRef.current = null;
            }}
            onKeyDown={(e) => {
              if (disabled) return;
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onChange(false);
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                onChange(true);
              } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChange(!enableRedevelopments);
              }
            }}
            className={`relative top-[2px] w-[56px] h-[56px] sm:w-[64px] sm:h-[64px] rounded-full flex items-center justify-center touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
              disabled ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
            }`}
          >
            {/* Recessed dark well ring around dial */}
            <span
              aria-hidden="true"
              className="w-[52px] h-[52px] sm:w-[60px] sm:h-[60px] rounded-full flex items-center justify-center border border-zinc-950 shadow-[inset_0_3px_8px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.14)]"
              style={{
                background: 'radial-gradient(circle at 50% 45%, #161b22 0%, #090c10 100%)',
              }}
            >
              {/* Knurled Brushed Metal Outer Ring */}
              <span
                className="w-[44px] h-[44px] sm:w-[52px] sm:h-[52px] rounded-full flex items-center justify-center transition-transform duration-150 ease-out motion-reduce:transition-none shadow-[0_5px_10px_rgba(0,0,0,0.85),0_2px_4px_rgba(0,0,0,0.7)]"
                style={{
                  transform: `rotate(${enableRedevelopments ? 45 : -45}deg)`,
                  background:
                    'repeating-conic-gradient(from 0deg, #d7dde5 0deg 4deg, #747e8a 4deg 8deg)',
                  border: '1px solid rgba(255, 255, 255, 0.35)',
                }}
              >
                {/* Light Brushed Metal Inner Cap */}
                <span
                  className="relative w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] rounded-full border border-slate-100/65 shadow-[inset_0_2px_3px_rgba(255,255,255,0.78),inset_0_-3px_5px_rgba(51,65,85,0.55)]"
                  style={{
                    background:
                      'conic-gradient(from 210deg, #cbd5e1 0deg, #f1f5f9 55deg, #94a3b8 140deg, #cbd5e1 225deg, #f8fafc 295deg, #cbd5e1 360deg)',
                  }}
                >
                  {/* Engraved Dark Indicator Notch */}
                  <span className="absolute left-1/2 top-[3px] -translate-x-1/2 w-[3px] sm:w-[3.5px] h-[9px] sm:h-[10px] rounded-full bg-zinc-900 shadow-[inset_0_1px_1px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.65)]" />
                </span>
              </span>
            </span>
          </button>
        </div>

        {/* Lower-Right Corner Info Key Next to Dial */}
        <ConsoleInfoKey
          open={showInfo}
          onClick={onToggleInfo}
          ariaLabel="About Urban Evolution"
          className="absolute right-0 bottom-0.5 sm:right-1 sm:bottom-0.5"
        />

        {showInfo && (
          <div className="absolute -left-2 sm:left-0 bottom-full mb-2 z-30 w-[238px] sm:w-[278px] rounded-lg bg-zinc-900 border border-zinc-400/60 px-3 py-2.5 shadow-2xl text-[11px] leading-relaxed text-zinc-100 text-left">
            Controls whether neighbourhoods periodically redevelop over time, reshaping local
            streets and density, or stay permanently fixed. When Active, the{' '}
            <span className="font-bold text-amber-200">District Size</span> switch (SM · MD · LG)
            sets how compact or sprawling your districts start out, and boundaries are gently
            redrawn on January 1 after every third redevelopment cycle—or every five years—as the
            city grows. When Dormant, the map stays fixed and the switch locks off. Cannot be
            changed after launch.
          </div>
        )}
      </div>
    </div>
  );
};
