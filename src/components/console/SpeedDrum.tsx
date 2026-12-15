import React, { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Plus } from 'lucide-react';

export const SPEED_WHEEL_OPTIONS: readonly {
  value: number;
  wheelLabel: string;
  ariaLabel: string;
}[] = [
  { value: 0, wheelLabel: 'Pause', ariaLabel: 'Paused' },
  { value: 0.125, wheelLabel: '.125×', ariaLabel: '0.125x speed' },
  { value: 0.25, wheelLabel: '.25×', ariaLabel: '0.25x speed' },
  { value: 0.5, wheelLabel: '.5×', ariaLabel: '0.5x speed' },
  { value: 1, wheelLabel: '1×', ariaLabel: '1x speed' },
  { value: 2, wheelLabel: '2×', ariaLabel: '2x speed' },
  { value: 4, wheelLabel: '4×', ariaLabel: '4x speed' },
  { value: 6, wheelLabel: '6×', ariaLabel: '6x speed' },
];

const SPEED_STEP_PX = 40;

function triggerDrumHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(10);
  }
}

interface SpeedDrumProps {
  /** Speed the dial is currently positioned on (0 when manually dialed to Pause, or a running speed > 0). */
  dialSpeed: number;
  /** True while the simulation is running (lights up the top amber indicator triangle). */
  isRunning: boolean;
  onSelectSpeed: (speed: number) => void;
}

export const SpeedDrum: React.FC<SpeedDrumProps> = ({
  dialSpeed,
  isRunning,
  onSelectSpeed,
}) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const foundIdx = SPEED_WHEEL_OPTIONS.findIndex((opt) => opt.value === dialSpeed);
  const selectedIdx = foundIdx >= 0 ? foundIdx : 4; // Fallback to 1x

  const [dragDeltaIdx, setDragDeltaIdx] = useState(0);
  const [stepGlow, setStepGlow] = useState<'dec' | 'inc' | null>(null);
  const glowTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startIdx: number;
    moved: boolean;
    lastSteppedIdx: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (glowTimerRef.current !== null) {
        window.clearTimeout(glowTimerRef.current);
      }
    };
  }, []);

  const flashStepGlow = (dir: 'dec' | 'inc') => {
    if (glowTimerRef.current !== null) {
      window.clearTimeout(glowTimerRef.current);
    }
    setStepGlow(dir);
    glowTimerRef.current = window.setTimeout(() => {
      setStepGlow(null);
      glowTimerRef.current = null;
    }, 180);
  };

  const handleStep = (delta: -1 | 1) => {
    const nextIdx = Math.max(0, Math.min(SPEED_WHEEL_OPTIONS.length - 1, selectedIdx + delta));
    if (nextIdx === selectedIdx) return;
    flashStepGlow(delta < 0 ? 'dec' : 'inc');
    triggerDrumHaptic();
    onSelectSpeed(SPEED_WHEEL_OPTIONS[nextIdx].value);
  };

  const clampedFloatIdx = Math.max(
    0,
    Math.min(SPEED_WHEEL_OPTIONS.length - 1, selectedIdx + dragDeltaIdx),
  );

  // Non-passive wheel listener so rolling the drum does not zoom/pan the map underneath
  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;
  const onSelectRef = useRef(onSelectSpeed);
  onSelectRef.current = onSelectSpeed;

  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const dominantDelta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(dominantDelta) < 4) return;
      const dir = dominantDelta > 0 ? 1 : -1;
      const nextIdx = Math.max(
        0,
        Math.min(SPEED_WHEEL_OPTIONS.length - 1, selectedIdxRef.current + dir),
      );
      if (
        nextIdx !== selectedIdxRef.current ||
        (!isRunningRef.current && SPEED_WHEEL_OPTIONS[nextIdx].value > 0)
      ) {
        triggerDrumHaptic();
        onSelectRef.current(SPEED_WHEEL_OPTIONS[nextIdx].value);
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startIdx: selectedIdx,
      moved: false,
      lastSteppedIdx: selectedIdx,
    };
    setDragDeltaIdx(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) >= 5) drag.moved = true;
    const rawDelta = -dx / SPEED_STEP_PX;
    const minDelta = -drag.startIdx;
    const maxDelta = SPEED_WHEEL_OPTIONS.length - 1 - drag.startIdx;
    const boundedDelta = Math.max(minDelta, Math.min(maxDelta, rawDelta));
    setDragDeltaIdx(boundedDelta);

    const nearest = Math.max(
      0,
      Math.min(SPEED_WHEEL_OPTIONS.length - 1, Math.round(drag.startIdx + boundedDelta)),
    );
    if (nearest !== drag.lastSteppedIdx) {
      drag.lastSteppedIdx = nearest;
      triggerDrumHaptic();
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    // Drag-only dial: bare taps do not step the wheel so -/+ buttons never conflict
    if (cancelled || !drag.moved) {
      setDragDeltaIdx(0);
      return;
    }

    const dx = e.clientX - drag.startX;
    const finalDeltaIdx = Math.max(
      -drag.startIdx,
      Math.min(SPEED_WHEEL_OPTIONS.length - 1 - drag.startIdx, -dx / SPEED_STEP_PX),
    );
    const finalIdx = Math.max(
      0,
      Math.min(SPEED_WHEEL_OPTIONS.length - 1, Math.round(drag.startIdx + finalDeltaIdx)),
    );
    setDragDeltaIdx(0);
    onSelectSpeed(SPEED_WHEEL_OPTIONS[finalIdx].value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleStep(-1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      handleStep(1);
    }
  };

  const stepBtnClass = (glow: boolean) =>
    `w-[40px] h-[19px] rounded-[5px] flex items-center justify-center border transition-all duration-100 motion-reduce:transition-none cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
      glow
        ? 'border-amber-300/80 bg-amber-500/30 text-[#fff1d0] shadow-[0_0_9px_rgba(245,158,11,0.65),inset_0_0_6px_rgba(255,214,102,0.3)]'
        : 'border-zinc-950/90 bg-[#141920] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.45)] hover:text-amber-200 active:translate-y-[0.5px]'
    }`;

  return (
    <div className="w-full flex flex-col items-center select-none">
      {/* Incremental (-) | Center Amber Indicator Triangle | Incremental (+) */}
      <div className="w-full flex items-center justify-between mb-[2px] px-0.5">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          disabled={selectedIdx <= 0}
          title="Slower speed step"
          aria-label="Step speed down"
          className={stepBtnClass(stepGlow === 'dec')}
        >
          <Minus className="w-3 h-3" strokeWidth={2.6} />
        </button>

        <div className="relative z-10 translate-y-[5px] flex items-center justify-center pointer-events-none">
          <svg
            width="16"
            height="11"
            viewBox="0 0 18 13"
            aria-hidden="true"
            style={{
              filter: isRunning
                ? 'drop-shadow(0 0 6px rgba(255, 209, 26, 0.8))'
                : 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85))',
            }}
          >
            <defs>
              <linearGradient id="mcSpeedTriLit" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffe566" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
              <linearGradient id="mcSpeedTriDark" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#323a46" />
                <stop offset="100%" stopColor="#1b2028" />
              </linearGradient>
            </defs>
            <polygon
              points="2,1.5 16,1.5 9,11.5"
              fill={isRunning ? 'url(#mcSpeedTriLit)' : 'url(#mcSpeedTriDark)'}
              stroke={isRunning ? '#78350f' : '#090c10'}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <button
          type="button"
          onClick={() => handleStep(1)}
          disabled={selectedIdx >= SPEED_WHEEL_OPTIONS.length - 1}
          title="Faster speed step"
          aria-label="Step speed up"
          className={stepBtnClass(stepGlow === 'inc')}
        >
          <Plus className="w-3 h-3" strokeWidth={2.6} />
        </button>
      </div>

      {/* Slim 32px Recessed Bezel Housing + Horizontal 3D Cylindrical Ivory Wheel */}
      <div
        ref={wheelRef}
        role="slider"
        tabIndex={0}
        aria-label="Simulation speed scroll wheel"
        aria-valuemin={0}
        aria-valuemax={SPEED_WHEEL_OPTIONS.length - 1}
        aria-valuenow={selectedIdx}
        aria-valuetext={SPEED_WHEEL_OPTIONS[selectedIdx].ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointerDrag(e, false)}
        onPointerCancel={(e) => finishPointerDrag(e, true)}
        onKeyDown={handleKeyDown}
        className="relative w-full h-[32px] rounded-[10px] p-[2px] bg-[#090d12] border border-zinc-950 shadow-[inset_0_3px_8px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.12)] touch-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
      >
        <div
          className="relative w-full h-full rounded-[8px] overflow-hidden border border-zinc-950/90"
          style={{
            background:
              'linear-gradient(90deg, #4b525e 0%, #8e96a3 12%, #d7dadf 28%, #faf9f5 50%, #d7dadf 72%, #8e96a3 88%, #4b525e 100%)',
          }}
        >
          {/* Top-Bottom Cylindrical Barrel Rim Shading */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              background:
                'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, rgba(255,255,255,0.18) 24%, rgba(255,255,255,0.28) 50%, rgba(0,0,0,0.12) 82%, rgba(0,0,0,0.38) 100%)',
            }}
          />

          {/* Rolling Drum Detents & Vertical Ribs */}
          {SPEED_WHEEL_OPTIONS.map((opt, idx) => {
            const offsetSteps = idx - clampedFloatIdx;
            const absDist = Math.abs(offsetSteps);
            const xPx = offsetSteps * SPEED_STEP_PX;
            const scaleX = Math.max(0.62, 1 - absDist * 0.18);
            const scaleY = Math.max(0.88, 1 - absDist * 0.05);
            const opacity = absDist > 2.25 ? 0 : Math.max(0.22, 1 - absDist * 0.32);

            return (
              <div
                key={opt.value}
                className="pointer-events-none absolute top-0 bottom-0 left-1/2 flex items-center justify-center border-x border-zinc-500/20"
                style={{
                  width: `${SPEED_STEP_PX}px`,
                  transform: `translateX(calc(-50% + ${xPx}px)) scale(${scaleX}, ${scaleY})`,
                  opacity,
                  transition:
                    dragStateRef.current === null
                      ? 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease'
                      : 'none',
                }}
              >
                {opt.value === 0 ? (
                  <Pause
                    className="w-3 h-3 text-zinc-950"
                    fill="currentColor"
                    strokeWidth={2.2}
                  />
                ) : (
                  <span className="font-lcd text-[12px] font-extrabold text-zinc-950 tracking-tight whitespace-nowrap">
                    {opt.wheelLabel}
                  </span>
                )}
              </div>
            );
          })}

          {/* Subtle Center Alignment Band Framing */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[40px] z-20 border-x border-zinc-900/20 shadow-[inset_1px_0_0_rgba(255,255,255,0.5)]"
          />

          {/* Deep Cylindrical Left & Right Lip Curvature Shadows */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                'linear-gradient(90deg, rgba(10,14,20,0.74) 0%, rgba(10,14,20,0.2) 16%, rgba(0,0,0,0) 34%, rgba(0,0,0,0) 66%, rgba(10,14,20,0.2) 84%, rgba(10,14,20,0.76) 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
