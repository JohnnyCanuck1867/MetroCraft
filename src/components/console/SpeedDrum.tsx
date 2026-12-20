import React, { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Plus } from 'lucide-react';

export const MIN_SIM_SPEED = 0;
export const MAX_SIM_SPEED = 6;

const UNIT_PX = 88; // 1.0 speed unit = 88px => 1/8 tick = 11px, 1/4 = 22px, 1/2 = 44px
const EIGHTHS_COUNT = MAX_SIM_SPEED * 8; // 0..48 (0..6 in 1/8 increments)
const HOLD_THRESHOLD_MS = 230;
const HOLD_GLIDE_UNITS_PER_SEC = 1.25;

export function clampSimSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1;
  return Math.max(MIN_SIM_SPEED, Math.min(MAX_SIM_SPEED, speed));
}

/**
 * Soft-snaps a continuous speed value onto either the 1/8 ruler ticks OR unmarked tenths (0.1).
 */
export function roundToRulerSnapTarget(speed: number): number {
  const c = clampSimSpeed(speed);
  const nearestEighth = Math.round(c * 8) / 8;
  const nearestTenth = Math.round(c * 10) / 10;
  const diffEighth = Math.abs(c - nearestEighth);
  const diffTenth = Math.abs(c - nearestTenth);
  const chosen = diffTenth + 1e-6 < diffEighth ? nearestTenth : nearestEighth;
  return Number(clampSimSpeed(chosen).toFixed(3));
}

/**
 * Steps cleanly to the next or previous 1/8 ruler tick mark from any current speed.
 */
export function stepSpeedTick(currentSpeed: number, dir: -1 | 1): number {
  const c = clampSimSpeed(currentSpeed);
  const eps = 1e-5;
  if (dir > 0) {
    const nextIdx = Math.min(EIGHTHS_COUNT, Math.floor(c * 8 + eps) + 1);
    return Number((nextIdx / 8).toFixed(3));
  }
  const prevIdx = Math.max(0, Math.ceil(c * 8 - eps) - 1);
  return Number((prevIdx / 8).toFixed(3));
}

export function formatSpeedFactor(speed: number): string {
  const c = clampSimSpeed(speed);
  return Number(c.toFixed(3)).toString();
}

function triggerDrumHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(10);
  }
}

interface SpeedDrumProps {
  /** Speed the dial is positioned on (0 when manually dialed to Pause, or a running speed > 0). */
  dialSpeed: number;
  /** True while the simulation is running (lights up the top amber indicator triangle). */
  isRunning: boolean;
  onSelectSpeed: (speed: number) => void;
  /** Live preview speed (or null when released) while dragging the wheel or holding +/- buttons. */
  onPreviewSpeed?: (speed: number | null) => void;
}

export const SpeedDrum: React.FC<SpeedDrumProps> = ({
  dialSpeed,
  isRunning,
  onSelectSpeed,
  onPreviewSpeed,
}) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const baseSpeed = clampSimSpeed(dialSpeed);

  const [dragFloatSpeed, setDragFloatSpeed] = useState<number | null>(null);
  const [holdFloatSpeed, setHoldFloatSpeed] = useState<number | null>(null);
  const [stepGlow, setStepGlow] = useState<'dec' | 'inc' | null>(null);

  const glowTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdValRef = useRef<number>(baseSpeed);

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startSpeed: number;
    moved: boolean;
    lastEighthIdx: number;
  } | null>(null);

  const btnHoldRef = useRef<{
    dir: -1 | 1;
    pointerId: number;
    startSpeed: number;
    longPress: boolean;
    lastEighthIdx: number;
  } | null>(null);

  const baseSpeedRef = useRef(baseSpeed);
  baseSpeedRef.current = baseSpeed;
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;
  const onSelectRef = useRef(onSelectSpeed);
  onSelectRef.current = onSelectSpeed;
  const onPreviewRef = useRef(onPreviewSpeed);
  onPreviewRef.current = onPreviewSpeed;

  useEffect(() => {
    return () => {
      if (glowTimerRef.current !== null) window.clearTimeout(glowTimerRef.current);
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      if (holdRafRef.current !== null) window.cancelAnimationFrame(holdRafRef.current);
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
    }, 170);
  };

  const commitTickStep = (dir: -1 | 1, fromSpeed = baseSpeedRef.current) => {
    const next = stepSpeedTick(fromSpeed, dir);
    if (next === fromSpeed && !(dir > 0 && !isRunningRef.current && next > 0)) return;
    flashStepGlow(dir < 0 ? 'dec' : 'inc');
    triggerDrumHaptic();
    onPreviewRef.current?.(null);
    onSelectRef.current(next);
  };

  // Non-passive wheel listener so rolling the drum does not zoom/pan the map underneath
  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const dominantDelta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(dominantDelta) < 4) return;
      const dir: -1 | 1 = dominantDelta > 0 ? 1 : -1;
      const next = stepSpeedTick(baseSpeedRef.current, dir);
      if (
        next !== baseSpeedRef.current ||
        (!isRunningRef.current && next > 0)
      ) {
        triggerDrumHaptic();
        onSelectRef.current(next);
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const handleDrumPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startSpeed: baseSpeed,
      moved: false,
      lastEighthIdx: Math.round(baseSpeed * 8),
    };
    setDragFloatSpeed(baseSpeed);
  };

  const handleDrumPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) >= 4) drag.moved = true;
    const nextFloat = clampSimSpeed(drag.startSpeed - dx / UNIT_PX);
    setDragFloatSpeed(nextFloat);
    if (drag.moved) {
      onPreviewRef.current?.(roundToRulerSnapTarget(nextFloat));
    }

    const nearestEighth = Math.round(nextFloat * 8);
    if (nearestEighth !== drag.lastEighthIdx) {
      drag.lastEighthIdx = nearestEighth;
      triggerDrumHaptic();
    }
  };

  const finishDrumPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (cancelled || !drag.moved) {
      setDragFloatSpeed(null);
      onPreviewRef.current?.(null);
      return;
    }

    const dx = e.clientX - drag.startX;
    const rawFinal = clampSimSpeed(drag.startSpeed - dx / UNIT_PX);
    const snapped = roundToRulerSnapTarget(rawFinal);
    setDragFloatSpeed(null);
    onPreviewRef.current?.(null);
    onSelectSpeed(snapped);
  };

  const cancelButtonHoldTimers = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
  };

  const handleStepBtnPointerDown = (
    dir: -1 | 1,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0) return;
    if ((dir < 0 && baseSpeed <= MIN_SIM_SPEED) || (dir > 0 && baseSpeed >= MAX_SIM_SPEED)) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    cancelButtonHoldTimers();
    const startVal = baseSpeed;
    holdValRef.current = startVal;
    btnHoldRef.current = {
      dir,
      pointerId: e.pointerId,
      startSpeed: startVal,
      longPress: false,
      lastEighthIdx: Math.round(startVal * 8),
    };

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      const hold = btnHoldRef.current;
      if (!hold) return;
      hold.longPress = true;
      setStepGlow(dir < 0 ? 'dec' : 'inc');
      setHoldFloatSpeed(holdValRef.current);
      onPreviewRef.current?.(roundToRulerSnapTarget(holdValRef.current));

      let lastTime = performance.now();
      const stepFrame = (now: number) => {
        const activeHold = btnHoldRef.current;
        if (!activeHold || !activeHold.longPress) return;
        const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const nextVal = clampSimSpeed(
          holdValRef.current + activeHold.dir * HOLD_GLIDE_UNITS_PER_SEC * dtSec
        );
        holdValRef.current = nextVal;
        setHoldFloatSpeed(nextVal);
        onPreviewRef.current?.(roundToRulerSnapTarget(nextVal));

        const eighth = Math.round(nextVal * 8);
        if (eighth !== activeHold.lastEighthIdx) {
          activeHold.lastEighthIdx = eighth;
          triggerDrumHaptic();
        }

        if (
          (activeHold.dir < 0 && nextVal <= MIN_SIM_SPEED) ||
          (activeHold.dir > 0 && nextVal >= MAX_SIM_SPEED)
        ) {
          holdRafRef.current = null;
          return;
        }
        holdRafRef.current = window.requestAnimationFrame(stepFrame);
      };
      holdRafRef.current = window.requestAnimationFrame(stepFrame);
    }, HOLD_THRESHOLD_MS);
  };

  const finishStepBtnPointer = (
    e: React.PointerEvent<HTMLButtonElement>,
    cancelled = false
  ) => {
    const hold = btnHoldRef.current;
    if (!hold || hold.pointerId !== e.pointerId) return;
    btnHoldRef.current = null;
    cancelButtonHoldTimers();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (cancelled) {
      setHoldFloatSpeed(null);
      setStepGlow(null);
      onPreviewRef.current?.(null);
      return;
    }

    if (!hold.longPress) {
      commitTickStep(hold.dir, hold.startSpeed);
      return;
    }

    const snapped = roundToRulerSnapTarget(holdValRef.current);
    setHoldFloatSpeed(null);
    setStepGlow(null);
    onPreviewRef.current?.(null);
    triggerDrumHaptic();
    onSelectSpeed(snapped);
  };

  const handleDrumKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      commitTickStep(-1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      commitTickStep(1);
    }
  };

  const handleBtnKeyDown = (dir: -1 | 1, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      commitTickStep(dir);
    }
  };

  const activeFloatSpeed = dragFloatSpeed ?? holdFloatSpeed ?? baseSpeed;
  const isContinuousMotion = dragFloatSpeed !== null || holdFloatSpeed !== null;

  const stepBtnClass = (glow: boolean) =>
    `w-[40px] h-[19px] rounded-[5px] flex items-center justify-center border transition-all duration-100 motion-reduce:transition-none cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
      glow
        ? 'border-amber-300/80 bg-amber-500/30 text-[#fff1d0] shadow-[0_0_9px_rgba(245,158,11,0.65),inset_0_0_6px_rgba(255,214,102,0.3)]'
        : 'border-zinc-950/90 bg-[#141920] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.45)] hover:text-amber-200 active:translate-y-[0.5px]'
    }`;

  const ticks: React.ReactNode[] = [];
  for (let k = 0; k <= EIGHTHS_COUNT; k++) {
    const val = k / 8;
    const xPx = (val - activeFloatSpeed) * UNIT_PX;
    if (Math.abs(xPx) > 96) continue;

    const mod = k % 8;
    const isInteger = mod === 0;
    const isHalf = mod === 4;
    const isQuarter = mod === 2 || mod === 6;

    const tickColor = isInteger
      ? '#15803d'
      : isHalf
        ? '#dc2626'
        : isQuarter
          ? '#2563eb'
          : '#18181b';
    const tickHeightPx = isInteger ? 12 : isHalf ? 10.5 : isQuarter ? 7.5 : 4.5;
    const tickWidthPx = isInteger ? 2.25 : isHalf ? 2 : isQuarter ? 1.5 : 1.25;
    const opacity = Math.max(0.2, 1 - (Math.abs(xPx) / 82) * 0.62);

    const hasLabel = k === 0 || k === 4 || (k >= 8 && isInteger);

    ticks.push(
      <div
        key={k}
        className="pointer-events-none absolute top-0 bottom-0 left-1/2"
        style={{
          transform: `translateX(${xPx.toFixed(2)}px)`,
          opacity,
          transition: isContinuousMotion
            ? 'none'
            : 'transform 130ms cubic-bezier(0.22, 1, 0.36, 1), opacity 130ms ease',
        }}
      >
        <span
          className="absolute top-0 left-0 -translate-x-1/2 rounded-b-[0.5px]"
          style={{
            width: `${tickWidthPx}px`,
            height: `${tickHeightPx}px`,
            backgroundColor: tickColor,
          }}
        />
        {hasLabel && (
          <div className="absolute bottom-[3px] left-0 -translate-x-1/2 flex items-center justify-center">
            {k === 0 ? (
              <Pause
                className="w-3 h-3 text-zinc-950"
                fill="currentColor"
                strokeWidth={2.4}
              />
            ) : (
              <span
                className={`font-lcd font-extrabold text-zinc-950 leading-none tracking-tight whitespace-nowrap ${
                  k === 4 ? 'text-[11px]' : 'text-[12px]'
                }`}
              >
                {k === 4 ? '0.5' : String(k / 8)}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  const ariaDisplay = formatSpeedFactor(activeFloatSpeed);

  return (
    <div className="w-full flex flex-col items-center select-none">
      {/* Incremental (-) | Center Amber Indicator Triangle | Incremental (+) */}
      <div className="w-full flex items-center justify-between mb-[2px] px-0.5">
        <button
          type="button"
          onPointerDown={(e) => handleStepBtnPointerDown(-1, e)}
          onPointerUp={(e) => finishStepBtnPointer(e, false)}
          onPointerCancel={(e) => finishStepBtnPointer(e, true)}
          onKeyDown={(e) => handleBtnKeyDown(-1, e)}
          disabled={activeFloatSpeed <= MIN_SIM_SPEED}
          title="Tap: -1/8 tick • Hold: smooth slow down"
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
          onPointerDown={(e) => handleStepBtnPointerDown(1, e)}
          onPointerUp={(e) => finishStepBtnPointer(e, false)}
          onPointerCancel={(e) => finishStepBtnPointer(e, true)}
          onKeyDown={(e) => handleBtnKeyDown(1, e)}
          disabled={activeFloatSpeed >= MAX_SIM_SPEED}
          title="Tap: +1/8 tick • Hold: smooth speed up"
          aria-label="Step speed up"
          className={stepBtnClass(stepGlow === 'inc')}
        >
          <Plus className="w-3 h-3" strokeWidth={2.6} />
        </button>
      </div>

      {/* 40px Recessed Bezel Housing + Horizontal 3D Cylindrical Tape-Measure Ruler Wheel */}
      <div
        ref={wheelRef}
        role="slider"
        tabIndex={0}
        aria-label="Simulation speed scroll wheel"
        aria-valuemin={MIN_SIM_SPEED}
        aria-valuemax={MAX_SIM_SPEED}
        aria-valuenow={Number(activeFloatSpeed.toFixed(3))}
        aria-valuetext={activeFloatSpeed === 0 ? 'Paused' : `${ariaDisplay}x speed`}
        onPointerDown={handleDrumPointerDown}
        onPointerMove={handleDrumPointerMove}
        onPointerUp={(e) => finishDrumPointerDrag(e, false)}
        onPointerCancel={(e) => finishDrumPointerDrag(e, true)}
        onKeyDown={handleDrumKeyDown}
        className="relative w-full h-[40px] rounded-[10px] p-[2px] bg-[#090d12] border border-zinc-950 shadow-[inset_0_3px_8px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.12)] touch-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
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
                'linear-gradient(180deg, rgba(0,0,0,0.3) 0%, rgba(255,255,255,0.16) 24%, rgba(255,255,255,0.26) 50%, rgba(0,0,0,0.1) 82%, rgba(0,0,0,0.34) 100%)',
            }}
          />

          {/* Ruler Scale Ticks & Sparse Black Labels */}
          {ticks}

          {/* Center Hairline Sight Index */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1.5px] z-20 ${
              isRunning ? 'bg-amber-600/70' : 'bg-zinc-900/45'
            }`}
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
