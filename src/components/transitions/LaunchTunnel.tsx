import React, { useEffect, useRef, useState } from 'react';
import { computeTunnelResolution, renderTunnelFrame } from './tunnelRenderer';
import {
  startLaunchTunnelFeedback,
  stopLaunchTunnelFeedback,
} from './launchTunnelFeedback';

export type LaunchTunnelPhase = 'pan_up' | 'rush' | 'white_out' | 'holding' | 'reveal' | 'done';

export interface LaunchTunnelProps {
  active: boolean;
  /** Signals that the destination view (city map or preview target) is ready underneath white cover */
  isGameReady: boolean;
  /** Invoked exactly once when the screen is 100% opaque plain white */
  onCovered: () => void;
  /** Invoked once when Phase D reveal finishes and the overlay is safe to unmount */
  onDone: () => void;
  onPhaseChange?: (phase: LaunchTunnelPhase) => void;
}

const PAN_UP_MS = 750;
const RUSH_MS = 1750;
const WHITE_OUT_MS = 800;
const REVEAL_MS = 400;
const SKIP_GRACE_MS = 300;
const REDUCED_COVER_MS = 300;
const REDUCED_REVEAL_MS = 400;
const SAFETY_TIMEOUT_MS = 7500;

const RUSH_END_PROGRESS = 0.686; // Must match tunnelRenderer.ts white-out boundary
const RUSH_SPAN_MS = RUSH_MS + WHITE_OUT_MS;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Full-screen Brief #4 V2 Tunnel Launch transition overlay:
 * - Phase A (~0.50s): camera pans up into tunnel mouth as console slides down
 * - Phase B (~1.65s): deterministic low-res 90s tunnel rush
 * - Phase C (~0.80s): radial daylight white-out -> calls onCovered() -> holds white until isGameReady
 * - Phase D (~0.40s): eases opacity from white -> calls onDone()
 * - Tap-to-skip after 300ms jumps smoothly to white-out; honours prefers-reduced-motion; never traps input.
 */
export const LaunchTunnel: React.FC<LaunchTunnelProps> = ({
  active,
  isGameReady,
  onCovered,
  onDone,
  onPhaseChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | undefined>(undefined);
  const veilRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<LaunchTunnelPhase>('pan_up');
  const [reducedMotion, setReducedMotion] = useState(false);

  const phaseRef = useRef<LaunchTunnelPhase>('pan_up');
  const coveredFiredRef = useRef(false);
  const doneFiredRef = useRef(false);
  const gameReadyRef = useRef(isGameReady);
  gameReadyRef.current = isGameReady;

  const onCoveredRef = useRef(onCovered);
  onCoveredRef.current = onCovered;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onPhaseChangeRef = useRef(onPhaseChange);
  onPhaseChangeRef.current = onPhaseChange;

  const setPhaseSafe = (next: LaunchTunnelPhase) => {
    if (phaseRef.current !== next) {
      phaseRef.current = next;
      setPhase(next);
      try {
        onPhaseChangeRef.current?.(next);
      } catch {
        // Ignore observer callback errors
      }
    }
  };

  const fireCoveredOnce = () => {
    if (coveredFiredRef.current) return;
    coveredFiredRef.current = true;
    try {
      onCoveredRef.current();
    } catch (err) {
      console.error('LaunchTunnel onCovered callback failed:', err);
    }
  };

  const fireDoneOnce = () => {
    if (doneFiredRef.current) return;
    doneFiredRef.current = true;
    setPhaseSafe('done');
    try {
      onDoneRef.current();
    } catch (err) {
      console.error('LaunchTunnel onDone callback failed:', err);
    }
  };

  // Shared skip trigger exposed cleanly for pointer & keyboard handlers
  const requestSkipRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!active) return;

    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const isReduced = Boolean(mq?.matches);
    setReducedMotion(isReduced);

    coveredFiredRef.current = false;
    doneFiredRef.current = false;
    phaseRef.current = isReduced ? 'white_out' : 'pan_up';
    setPhase(phaseRef.current);
    try {
      onPhaseChangeRef.current?.(phaseRef.current);
    } catch {
      // ignore
    }

    let rafId = 0;
    let cancelled = false;
    const startWallMs = performance.now();
    let lastFrameMs = startWallMs;
    let simElapsedMs = 0;
    let phaseClockMs = 0;
    let skipped = false;

    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const { width, height } = computeTunnelResolution(window.innerWidth, window.innerHeight);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        imageDataRef.current = undefined;
      }
    };

    if (!isReduced) {
      syncCanvasSize();
      window.addEventListener('resize', syncCanvasSize);
      startLaunchTunnelFeedback({ reducedMotion: false });
    }

    requestSkipRef.current = () => {
      if (isReduced || skipped || coveredFiredRef.current || doneFiredRef.current) return;
      if (performance.now() - startWallMs < SKIP_GRACE_MS) return;
      skipped = true;
      stopLaunchTunnelFeedback(180);
      // Jump smoothly straight into the radial white-out ramp (never a sudden flash)
      if (simElapsedMs < PAN_UP_MS + RUSH_MS) {
        simElapsedMs = PAN_UP_MS + RUSH_MS;
      }
      setPhaseSafe('white_out');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        requestSkipRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Hard safety timeout guarantees the overlay never traps input even if tab stalls or callback throws
    const safetyTimer = window.setTimeout(() => {
      if (cancelled) return;
      stopLaunchTunnelFeedback(80);
      fireCoveredOnce();
      fireDoneOnce();
    }, SAFETY_TIMEOUT_MS);

    const frame = (now: number) => {
      if (cancelled || doneFiredRef.current) return;
      const dtMs = Math.min(50, Math.max(0, now - lastFrameMs));
      lastFrameMs = now;
      simElapsedMs += dtMs;

      if (isReduced) {
        // Reduced-motion path: quiet white fade in -> cover -> fade out
        const veil = veilRef.current;
        if (!coveredFiredRef.current) {
          const tCov = clamp01(simElapsedMs / REDUCED_COVER_MS);
          if (veil) veil.style.opacity = tCov.toFixed(3);
          if (tCov >= 1) {
            setPhaseSafe('holding');
            fireCoveredOnce();
            phaseClockMs = 0;
          }
        } else if (phaseRef.current === 'holding') {
          if (veil) veil.style.opacity = '1';
          if (gameReadyRef.current) {
            setPhaseSafe('reveal');
            phaseClockMs = 0;
          }
        } else if (phaseRef.current === 'reveal') {
          phaseClockMs += dtMs;
          const tRev = clamp01(phaseClockMs / REDUCED_REVEAL_MS);
          const eased = 1 - Math.pow(1 - tRev, 2);
          if (veil) veil.style.opacity = (1 - eased).toFixed(3);
          if (tRev >= 1) {
            fireDoneOnce();
            return;
          }
        }
        rafId = requestAnimationFrame(frame);
        return;
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');

      if (!coveredFiredRef.current) {
        if (simElapsedMs < PAN_UP_MS) {
          setPhaseSafe('pan_up');
          const tA = clamp01(simElapsedMs / PAN_UP_MS);
          const easeInA = tA * tA;
          // Gentle vertical pan-up into the tunnel mouth as the console slides out
          if (canvas) {
            const shiftPct = -10 * (1 - easeInA);
            const scale = 1.12 - 0.12 * easeInA;
            canvas.style.transform = `translate3d(0, ${shiftPct.toFixed(2)}%, 0) scale(${scale.toFixed(4)})`;
          }
          if (ctx) {
            renderTunnelFrame(ctx, easeInA * 0.04, { imageDataBuffer: imageDataRef.current });
          }
        } else {
          if (canvas && canvas.style.transform !== 'translate3d(0px, 0px, 0px)') {
            canvas.style.transform = 'translate3d(0px, 0px, 0px)';
          }
          const rushElapsed = simElapsedMs - PAN_UP_MS;
          if (rushElapsed < RUSH_MS) {
            setPhaseSafe('rush');
          } else {
            setPhaseSafe('white_out');
          }

          const tB = clamp01(rushElapsed / RUSH_SPAN_MS);
          const progress = 0.04 + (1 - 0.04) * tB;
          if (ctx) {
            renderTunnelFrame(ctx, progress, { imageDataBuffer: imageDataRef.current });
          }

          if (rushElapsed >= RUSH_SPAN_MS) {
            // Ensure pure white frame before invoking city generation / mount
            if (ctx) {
              renderTunnelFrame(ctx, 1, { imageDataBuffer: imageDataRef.current });
            }
            if (veilRef.current) {
              veilRef.current.style.opacity = '1';
            }
            setPhaseSafe('holding');
            fireCoveredOnce();
            phaseClockMs = 0;
          }
        }
      } else if (phaseRef.current === 'holding') {
        if (veilRef.current) {
          veilRef.current.style.opacity = '1';
        }
        // Hold plain white cleanly until game screen mounts underneath (minimum 60ms settle)
        phaseClockMs += dtMs;
        if (gameReadyRef.current && phaseClockMs >= 60) {
          setPhaseSafe('reveal');
          phaseClockMs = 0;
        }
      } else if (phaseRef.current === 'reveal') {
        phaseClockMs += dtMs;
        const tRev = clamp01(phaseClockMs / REVEAL_MS);
        const easeOutRev = 1 - Math.pow(1 - tRev, 3);
        const opacity = 1 - easeOutRev;
        if (veilRef.current) {
          veilRef.current.style.opacity = opacity.toFixed(3);
        }
        if (tRev >= 1) {
          fireDoneOnce();
          return;
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (!isReduced) {
        window.removeEventListener('resize', syncCanvasSize);
      }
      stopLaunchTunnelFeedback(90);
    };
  }, [active]);

  if (!active || phase === 'done') return null;

  const showWhiteVeil =
    reducedMotion || phase === 'holding' || phase === 'reveal';

  return (
    <div
      aria-hidden="true"
      onPointerDown={() => requestSkipRef.current()}
      className="fixed inset-0 z-[100] pointer-events-auto select-none touch-none overflow-hidden"
      style={{
        backgroundColor: showWhiteVeil ? 'transparent' : '#080c12',
      }}
    >
      {!reducedMotion && !showWhiteVeil && (
        <canvas
          ref={canvasRef}
          className="w-full h-full block will-change-transform"
          style={{ imageRendering: 'pixelated' }}
        />
      )}

      {/* Solid white veil used for pure white hold, Phase D reveal, and reduced-motion fade */}
      <div
        ref={veilRef}
        className="absolute inset-0 bg-white pointer-events-none"
        style={{
          opacity: showWhiteVeil ? (reducedMotion ? 0 : 1) : 0,
        }}
      />
    </div>
  );
};

export { RUSH_END_PROGRESS };
