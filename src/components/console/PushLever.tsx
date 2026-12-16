import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrewPill } from './ConsolePrimitives';
import {
  primeLaunchTunnelAudio,
  startLaunchTunnelFeedback,
} from '../transitions/launchTunnelFeedback';

interface PushLeverProps {
  cityName: string;
  onLaunch: () => void;
  paused?: boolean;
  onLatchChange?: (latch: 0 | 1 | 2) => void;
}

const SLOP_PX = 8;
const HOLD_THRESHOLD_MS = 350;
const FULL_TRAVEL_MS = 1500;
const READY_DWELL_MS = 400;
const REDUCED_RUN_STEP_MS = 800;
const SNAP_DURATION_MS = 180;
const NUDGE_UP_MS = 100;
const NUDGE_HOLD_MS = 100;
const NUDGE_BACK_MS = 160;
const IDLE_PEEK_MS = 20000;
const MAX_IDLE_PEEKS = 3;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);

export const PushLever: React.FC<PushLeverProps> = ({
  cityName,
  onLaunch,
  paused = false,
  onLatchChange,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onLatchChangeRef = useRef(onLatchChange);
  onLatchChangeRef.current = onLatchChange;
  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);

  const [latch, setLatch] = useState<0 | 1 | 2>(0);
  const latchRef = useRef<0 | 1 | 2>(0);
  const pRef = useRef(0);
  const lockedRef = useRef(false);
  const reducedMotionRef = useRef(false);

  // Gesture / animation refs
  const animRafRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const reducedRunTimerRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const holdActiveRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startPRef = useRef(0);
  const startTimeRef = useRef(0);
  const activePointerIdRef = useRef<number | null>(null);
  const passedReadyHapticRef = useRef(false);
  const passedRunHapticRef = useRef(false);

  // Idle peek hint refs
  const hasNudgedRef = useRef(false);
  const reachedReadyOrRunRef = useRef(false);
  const peekCountRef = useRef(0);
  const idleTimerRef = useRef<number | null>(null);
  const idleRemainingRef = useRef(IDLE_PEEK_MS);
  const idleStartedAtRef = useRef<number | null>(null);

  const onLaunchRef = useRef(onLaunch);
  onLaunchRef.current = onLaunch;

  const vibrate = useCallback((ms: number) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // Ignore vibration permission restrictions
    }
  }, []);

  const playAirBrakeSound = useCallback((kind: 'ready' | 'hold' | 'run') => {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;

      let ctx = audioCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioCtor();
        audioCtxRef.current = ctx;
        noiseBufferRef.current = null;
      }
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      if (!noiseBufferRef.current) {
        const len = Math.floor(ctx.sampleRate * 0.4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i += 1) {
          data[i] = Math.random() * 2 - 1;
        }
        noiseBufferRef.current = buf;
      }

      const now = ctx.currentTime;

      // Mechanical detent relay click / clunk
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      const fStart = kind === 'run' ? 155 : kind === 'ready' ? 125 : 92;
      const fEnd = kind === 'run' ? 48 : kind === 'ready' ? 62 : 50;
      const oscDur = kind === 'run' ? 0.075 : 0.045;
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + oscDur);
      oscGain.gain.setValueAtTime(kind === 'run' ? 0.16 : 0.12, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + oscDur);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + oscDur + 0.01);

      // Pneumatic air-brake release / set hiss
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBufferRef.current;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(kind === 'ready' ? 1250 : kind === 'run' ? 950 : 750, now);
      filter.Q.setValueAtTime(1.1, now);

      const hissGain = ctx.createGain();
      const peakGain = kind === 'ready' ? 0.09 : kind === 'run' ? 0.07 : 0.055;
      const hissDur = kind === 'ready' ? 0.32 : kind === 'run' ? 0.22 : 0.17;
      hissGain.gain.setValueAtTime(0.001, now);
      hissGain.gain.linearRampToValueAtTime(peakGain, now + 0.014);
      hissGain.gain.exponentialRampToValueAtTime(0.001, now + hissDur);

      noise.connect(filter);
      filter.connect(hissGain);
      hissGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + hissDur + 0.02);
    } catch {
      // Ignore browser Web Audio restrictions
    }
  }, []);

  const getTravelPx = useCallback(() => {
    const ch = channelRef.current;
    const h = handleRef.current;
    if (!ch || !h) return 96;
    return Math.max(68, ch.clientHeight - 8 - h.offsetHeight);
  }, []);

  const applyVisualP = useCallback(
    (rawP: number) => {
      const p = clamp01(rawP);
      pRef.current = p;

      const travel = getTravelPx();
      const yOffset = (1 - p) * travel;
      if (handleRef.current) {
        handleRef.current.style.transform = `translate3d(0, ${yOffset.toFixed(2)}px, 0)`;
      }

      const holdA = p <= 0.05 ? 1 : p >= 0.3 ? 0 : 1 - smoothstep(0.05, 0.3, p);
      const readyA =
        p <= 0.38 || p >= 0.62
          ? 0
          : p <= 0.5
            ? smoothstep(0.38, 0.5, p)
            : 1 - smoothstep(0.5, 0.62, p);
      const runA = p <= 0.7 ? 0 : smoothstep(0.7, 1.0, p);

      if (rootRef.current) {
        rootRef.current.style.setProperty('--lever-hold-a', holdA.toFixed(3));
        rootRef.current.style.setProperty('--lever-ready-a', readyA.toFixed(3));
        rootRef.current.style.setProperty('--lever-run-a', runA.toFixed(3));
      }
    },
    [getTravelPx]
  );

  const syncLatch = useCallback(
    (next: 0 | 1 | 2) => {
      if (latchRef.current !== next) {
        const prev = latchRef.current;
        latchRef.current = next;
        setLatch(next);
        onLatchChangeRef.current?.(next);
        if (next === 1 && prev === 0) {
          playAirBrakeSound('ready');
        } else if (next === 0 && prev === 1) {
          playAirBrakeSound('hold');
        } else if (next === 2) {
          playAirBrakeSound('run');
        }
      }
      if (next >= 1) {
        reachedReadyOrRunRef.current = true;
      }
    },
    [playAirBrakeSound]
  );

  const cancelAllMotion = useCallback(() => {
    if (animRafRef.current) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = 0;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (reducedRunTimerRef.current !== null) {
      window.clearTimeout(reducedRunTimerRef.current);
      reducedRunTimerRef.current = null;
    }
    holdActiveRef.current = false;
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    idleStartedAtRef.current = null;
  }, []);

  const animateP = useCallback(
    (from: number, to: number, durationMs: number, onDone?: () => void) => {
      if (animRafRef.current) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = 0;
      }
      if (reducedMotionRef.current || durationMs <= 0) {
        applyVisualP(to);
        onDone?.();
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = clamp01((now - start) / durationMs);
        applyVisualP(from + (to - from) * easeOutCubic(t));
        if (t < 1) {
          animRafRef.current = requestAnimationFrame(step);
        } else {
          animRafRef.current = 0;
          onDone?.();
        }
      };
      animRafRef.current = requestAnimationFrame(step);
    },
    [applyVisualP]
  );

  const scheduleIdlePeekRef = useRef<(resetElapsed?: boolean) => void>(() => {});

  const runPeek = useCallback(() => {
    if (
      pausedRef.current ||
      lockedRef.current ||
      reachedReadyOrRunRef.current ||
      !hasNudgedRef.current ||
      reducedMotionRef.current ||
      peekCountRef.current >= MAX_IDLE_PEEKS ||
      latchRef.current !== 0
    ) {
      return;
    }
    peekCountRef.current += 1;
    animateP(0, 0.12, 170, () => {
      const holdBack = window.setTimeout(() => {
        if (pausedRef.current || lockedRef.current || isDraggingRef.current || holdActiveRef.current) return;
        animateP(pRef.current, 0, 210, () => {
          scheduleIdlePeekRef.current(true);
        });
      }, 120);
      holdTimerRef.current = holdBack;
    });
  }, [animateP]);

  const scheduleIdlePeek = useCallback(
    (resetElapsed = true) => {
      clearIdleTimer();
      if (
        pausedRef.current ||
        lockedRef.current ||
        reachedReadyOrRunRef.current ||
        !hasNudgedRef.current ||
        reducedMotionRef.current ||
        peekCountRef.current >= MAX_IDLE_PEEKS ||
        latchRef.current !== 0
      ) {
        return;
      }
      if (resetElapsed) {
        idleRemainingRef.current = IDLE_PEEK_MS;
      }
      if (document.hidden) return;
      idleStartedAtRef.current = performance.now();
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = null;
        idleStartedAtRef.current = null;
        runPeek();
      }, idleRemainingRef.current);
    },
    [clearIdleTimer, runPeek]
  );
  scheduleIdlePeekRef.current = scheduleIdlePeek;

  const triggerRun = useCallback(() => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    cancelAllMotion();
    clearIdleTimer();
    syncLatch(2);
    applyVisualP(1);
    startLaunchTunnelFeedback({ reducedMotion: reducedMotionRef.current });
    onLaunchRef.current();
  }, [applyVisualP, cancelAllMotion, clearIdleTimer, syncLatch]);

  const snapFromRelease = useCallback(
    (releasedP: number) => {
      if (lockedRef.current) return;
      cancelAllMotion();
      if (releasedP >= 0.97) {
        triggerRun();
        return;
      }
      if (releasedP >= 0.47) {
        const wasHold = latchRef.current === 0;
        syncLatch(1);
        clearIdleTimer();
        if (wasHold) vibrate(12);
        animateP(releasedP, 0.5, SNAP_DURATION_MS);
        return;
      }
      syncLatch(0);
      animateP(releasedP, 0, SNAP_DURATION_MS, () => {
        scheduleIdlePeek(true);
      });
    },
    [animateP, cancelAllMotion, clearIdleTimer, scheduleIdlePeek, syncLatch, triggerRun, vibrate]
  );

  const runNudge = useCallback(() => {
    if (lockedRef.current) return;
    const baseLatch = latchRef.current;
    const baseP = baseLatch === 0 ? 0 : 0.5;
    if (baseLatch === 0) {
      hasNudgedRef.current = true;
    }
    if (reducedMotionRef.current) {
      applyVisualP(baseP);
      return;
    }
    const peakP = baseLatch === 0 ? 0.25 : 0.75;
    animateP(pRef.current, peakP, NUDGE_UP_MS, () => {
      const pauseId = window.setTimeout(() => {
        if (lockedRef.current || isDraggingRef.current || holdActiveRef.current) return;
        animateP(pRef.current, baseP, NUDGE_BACK_MS, () => {
          scheduleIdlePeek(true);
        });
      }, NUDGE_HOLD_MS);
      holdTimerRef.current = pauseId;
    });
  }, [animateP, applyVisualP, scheduleIdlePeek]);

  const startHoldAutoDrive = useCallback(() => {
    if (lockedRef.current || isDraggingRef.current) return;
    holdActiveRef.current = true;
    clearIdleTimer();

    if (reducedMotionRef.current) {
      if (pRef.current < 0.47) {
        syncLatch(1);
        applyVisualP(0.5);
        vibrate(12);
        reducedRunTimerRef.current = window.setTimeout(() => {
          if (holdActiveRef.current && !lockedRef.current) {
            triggerRun();
          }
        }, REDUCED_RUN_STEP_MS);
      } else {
        triggerRun();
      }
      return;
    }

    let phase: 'to_ready' | 'dwell' | 'to_run' = pRef.current < 0.5 ? 'to_ready' : 'to_run';
    let lastTs = performance.now();
    let dwellRemaining = READY_DWELL_MS;

    const step = (now: number) => {
      if (!holdActiveRef.current || lockedRef.current) {
        animRafRef.current = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      if (phase === 'to_ready') {
        const nextP = pRef.current + dt / (FULL_TRAVEL_MS / 1000);
        if (nextP >= 0.5) {
          applyVisualP(0.5);
          syncLatch(1);
          vibrate(12);
          phase = 'dwell';
          dwellRemaining = READY_DWELL_MS;
        } else {
          applyVisualP(nextP);
        }
      } else if (phase === 'dwell') {
        dwellRemaining -= dt * 1000;
        if (dwellRemaining <= 0) {
          phase = 'to_run';
        }
      } else {
        const nextP = pRef.current + dt / (FULL_TRAVEL_MS / 1000);
        if (nextP >= 0.97) {
          triggerRun();
          return;
        }
        applyVisualP(nextP);
      }

      animRafRef.current = requestAnimationFrame(step);
    };

    animRafRef.current = requestAnimationFrame(step);
  }, [applyVisualP, clearIdleTimer, syncLatch, triggerRun, vibrate]);

  // Sync reduced motion, resize position, and tab visibility pause
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncRm = () => {
      reducedMotionRef.current = mq.matches;
      if (mq.matches) clearIdleTimer();
    };
    syncRm();
    mq.addEventListener('change', syncRm);

    const handleVisibility = () => {
      if (document.hidden) {
        if (idleStartedAtRef.current !== null) {
          const elapsed = performance.now() - idleStartedAtRef.current;
          idleRemainingRef.current = Math.max(200, idleRemainingRef.current - elapsed);
        }
        clearIdleTimer();
      } else {
        scheduleIdlePeek(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const ch = channelRef.current;
    const ro = ch
      ? new ResizeObserver(() => {
          applyVisualP(pRef.current);
        })
      : null;
    if (ch && ro) ro.observe(ch);

    applyVisualP(0);

    return () => {
      mq.removeEventListener('change', syncRm);
      document.removeEventListener('visibilitychange', handleVisibility);
      ro?.disconnect();
      cancelAllMotion();
      clearIdleTimer();
      try {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          void audioCtxRef.current.close();
        }
      } catch {
        // Ignore close error
      }
    };
  }, [applyVisualP, cancelAllMotion, clearIdleTimer, scheduleIdlePeek]);

  useEffect(() => {
    if (paused) {
      if (idleStartedAtRef.current !== null) {
        const elapsed = performance.now() - idleStartedAtRef.current;
        idleRemainingRef.current = Math.max(200, idleRemainingRef.current - elapsed);
      }
      clearIdleTimer();
    } else {
      scheduleIdlePeek(false);
    }
  }, [paused, clearIdleTimer, scheduleIdlePeek]);

  // Soft continuous READY idle haptic thrum (spaced 8ms pulse) while latched at midpoint
  useEffect(() => {
    if (latch !== 1 || paused || reducedMotionRef.current) return;

    const pulseIfActive = () => {
      if (
        !document.hidden &&
        !pausedRef.current &&
        !lockedRef.current &&
        !reducedMotionRef.current &&
        latchRef.current === 1
      ) {
        vibrate(8);
      }
    };

    const intervalId = window.setInterval(pulseIfActive, 750);
    return () => window.clearInterval(intervalId);
  }, [latch, paused, vibrate]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lockedRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    primeLaunchTunnelAudio();

    cancelAllMotion();
    clearIdleTimer();

    activePointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    startPRef.current = pRef.current;
    startTimeRef.current = performance.now();
    isDraggingRef.current = false;
    holdActiveRef.current = false;
    passedReadyHapticRef.current = pRef.current >= 0.47;
    passedRunHapticRef.current = pRef.current >= 0.97;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore unsupported capture
    }

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      startHoldAutoDrive();
    }, HOLD_THRESHOLD_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lockedRef.current || activePointerIdRef.current !== e.pointerId) return;

    const dx = e.clientX - startXRef.current;
    const dy = startYRef.current - e.clientY;
    if (!isDraggingRef.current) {
      if (Math.hypot(dx, dy) <= SLOP_PX) return;
      isDraggingRef.current = true;
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (holdActiveRef.current) {
        holdActiveRef.current = false;
        if (animRafRef.current) {
          cancelAnimationFrame(animRafRef.current);
          animRafRef.current = 0;
        }
        if (reducedRunTimerRef.current !== null) {
          window.clearTimeout(reducedRunTimerRef.current);
          reducedRunTimerRef.current = null;
        }
        startPRef.current = pRef.current;
        startYRef.current = e.clientY;
      }
    }

    const travel = getTravelPx();
    const nextP = clamp01(startPRef.current + (startYRef.current - e.clientY) / travel);
    if (!passedReadyHapticRef.current && nextP >= 0.5) {
      passedReadyHapticRef.current = true;
      vibrate(10);
    } else if (passedReadyHapticRef.current && nextP < 0.44) {
      passedReadyHapticRef.current = false;
    }

    if (!passedRunHapticRef.current && nextP >= 0.97) {
      passedRunHapticRef.current = true;
      vibrate(14);
    } else if (passedRunHapticRef.current && nextP < 0.9) {
      passedRunHapticRef.current = false;
    }

    applyVisualP(nextP);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (lockedRef.current) return;

    const elapsed = performance.now() - startTimeRef.current;
    const wasDragging = isDraggingRef.current;
    const wasHold = holdActiveRef.current;
    isDraggingRef.current = false;

    if (!wasDragging && !wasHold && elapsed <= HOLD_THRESHOLD_MS) {
      cancelAllMotion();
      runNudge();
      return;
    }

    snapFromRelease(pRef.current);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    isDraggingRef.current = false;
    snapFromRelease(Math.min(pRef.current, 0.9));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (lockedRef.current) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      primeLaunchTunnelAudio();
      clearIdleTimer();
      if (latchRef.current === 0) {
        syncLatch(1);
        vibrate(12);
        animateP(pRef.current, 0.5, SNAP_DURATION_MS);
      } else if (latchRef.current === 1) {
        triggerRun();
      }
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      if (latchRef.current === 1) {
        syncLatch(0);
        animateP(pRef.current, 0, SNAP_DURATION_MS);
      }
    }
  };

  const valueText = latch === 0 ? 'Hold' : latch === 1 ? 'Ready' : 'Run';

  return (
    <div
      ref={rootRef}
      className="h-full pt-2 sm:pt-2.5 flex items-stretch justify-end gap-1.5 sm:gap-2 select-none"
      style={
        {
          '--lever-hold-a': '1',
          '--lever-ready-a': '0',
          '--lever-run-a': '0',
        } as React.CSSProperties
      }
    >
      {/* Left Label Column: Riveted Cutout Signal Pills (non-interactive) */}
      <div className="relative flex flex-col justify-between pt-2.5 pb-3 sm:pt-3 sm:pb-4 items-end shrink-0">
        <ScrewPill
          compact
          variant="cutout"
          fastener="rivet"
          label="RUN"
          washColor="var(--mc-lever-run)"
          washOpacityVar="var(--lever-run-a, 0)"
        />
        <ScrewPill
          compact
          variant="cutout"
          fastener="rivet"
          label="READY"
          washColor="var(--mc-lever-ready)"
          washOpacityVar="var(--lever-ready-a, 0)"
        />
        <ScrewPill
          compact
          variant="cutout"
          fastener="rivet"
          label="HOLD"
          washColor="var(--mc-lever-hold)"
          washOpacityVar="var(--lever-hold-a, 1)"
        />
      </div>

      {/* Narrow Track Guard (~1/3 width) Centered Behind Overhanging Master Handle */}
      <div
        ref={channelRef}
        className="relative w-[50px] sm:w-[56px] h-full min-h-[250px] sm:min-h-[276px] py-[4px] flex justify-center touch-none overflow-visible shrink-0"
      >
        {/* Narrow Bevelled Metallic Grey Guard Rail & Recessed Vertical Slot */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 p-[3px] sm:p-1 rounded-xl border border-zinc-950/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_10px_rgba(0,0,0,0.65)] flex justify-center"
          style={{
            background:
              'repeating-linear-gradient(180deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, rgba(0,0,0,0.025) 1px, rgba(0,0,0,0.025) 3px), linear-gradient(180deg, var(--mc-metal-pill-top) 0%, var(--mc-metal-pill-bottom) 100%)',
          }}
        >
          <div className="relative w-[14px] sm:w-[16px] h-full rounded-lg bg-[#11161d] border border-zinc-950 shadow-[inset_0_4px_10px_rgba(0,0,0,0.94),inset_0_0_0_1px_rgba(148,163,184,0.14)] flex justify-center">
            <div className="pointer-events-none absolute inset-y-3 w-[6px] sm:w-[7px] rounded-full bg-[#06090d] border-x border-slate-500/20 shadow-[inset_0_2px_5px_rgba(0,0,0,0.95)]" />
            <span className="pointer-events-none absolute inset-x-0.5 top-1/2 -translate-y-1/2 h-[2px] rounded-full bg-slate-400/35" />
          </div>
        </div>

        {/* Movable Truncated Master-Controller Handle (overhangs narrow rail on both sides) */}
        <div
          ref={handleRef}
          role="slider"
          tabIndex={0}
          aria-label={`Launch lever for ${cityName}`}
          aria-valuemin={0}
          aria-valuemax={2}
          aria-valuenow={latch}
          aria-valuetext={valueText}
          draggable={false}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onKeyDown={handleKeyDown}
          onContextMenu={(e) => e.preventDefault()}
          className="relative z-10 w-[48px] h-[84px] sm:w-[54px] sm:h-[96px] shrink-0 rounded-[12px] border border-slate-300/35 shadow-[0_10px_18px_rgba(0,0,0,0.88),0_3px_6px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.28),inset_0_-3px_6px_rgba(0,0,0,0.65)] flex flex-col items-center justify-between py-2 cursor-grab active:cursor-grabbing touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 will-change-transform"
          style={{
            WebkitTouchCallout: 'none',
            userSelect: 'none',
            background:
              'linear-gradient(90deg, #1d222b 0%, #303743 22%, #3a4250 50%, #2a303b 78%, #1b2028 100%)',
          }}
        >
            {/* Top cylinder rim highlight & tactile grip grooves */}
            <div className="w-[34px] sm:w-[38px] space-y-1 pointer-events-none">
              <div className="h-[2px] rounded-full bg-white/25" />
              <div className="h-[2px] rounded-full bg-black/55 border-b border-white/10" />
            </div>

            {/* Pad-printed Cobalt Navy "MC" Monogram with outside Silver Stroke */}
            <svg
              width="26"
              height="20"
              viewBox="0 0 26 20"
              aria-hidden="true"
              className="pointer-events-none select-none overflow-visible"
              style={{ filter: 'drop-shadow(0 1px 0 rgba(0, 0, 0, 0.7))' }}
            >
              <text
                x="13"
                y="15.5"
                textAnchor="middle"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="900"
                fontSize="14.5"
                letterSpacing="-0.5"
                fill="var(--mc-monogram-navy)"
                stroke="#969fae"
                strokeWidth="2.8"
                strokeLinejoin="round"
                style={{ paintOrder: 'stroke fill' }}
              >
                MC
              </text>
              {/* Subtle top-edge glint across silver stroke */}
              <text
                x="13"
                y="15.2"
                textAnchor="middle"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="900"
                fontSize="14.5"
                letterSpacing="-0.5"
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="0.6"
                strokeLinejoin="round"
              >
                MC
              </text>
            </svg>

            {/* Lower tactile grip grooves */}
            <div className="w-[34px] sm:w-[38px] space-y-1 pointer-events-none">
              <div className="h-[2px] rounded-full bg-black/55 border-b border-white/10" />
              <div className="h-[2px] rounded-full bg-black/55 border-b border-white/10" />
            </div>
          </div>
        </div>
      </div>
  );
};
