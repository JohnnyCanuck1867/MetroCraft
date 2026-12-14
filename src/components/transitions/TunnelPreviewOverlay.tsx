import React, { useEffect, useRef, useState } from 'react';
import { computeTunnelResolution, renderTunnelFrame } from './tunnelRenderer';

interface TunnelPreviewOverlayProps {
  onClose: () => void;
}

const PREVIEW_DURATION_MS = 2550; // 1.75s rush + 0.80s white-out
const END_HOLD_MS = 450;

export const TunnelPreviewOverlay: React.FC<TunnelPreviewOverlayProps> = ({ onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | undefined>(undefined);

  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const cycleStartRef = useRef(performance.now());

  playingRef.current = playing;

  useEffect(() => {
    const syncSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const { width, height } = computeTunnelResolution(window.innerWidth, window.innerHeight);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        imageDataRef.current = undefined;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        renderTunnelFrame(ctx, progressRef.current, { imageDataBuffer: imageDataRef.current });
      }
    };

    syncSize();
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        if (playingRef.current) {
          const totalCycle = PREVIEW_DURATION_MS + END_HOLD_MS;
          const elapsed = (now - cycleStartRef.current) % totalCycle;
          const nextP = Math.min(1, elapsed / PREVIEW_DURATION_MS);
          progressRef.current = nextP;
          setProgress(nextP);
        }
        renderTunnelFrame(ctx, progressRef.current, { imageDataBuffer: imageDataRef.current });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleScrub = (next: number) => {
    setPlaying(false);
    playingRef.current = false;
    progressRef.current = next;
    setProgress(next);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      renderTunnelFrame(ctx, next, { imageDataBuffer: imageDataRef.current });
    }
  };

  const handleReplay = () => {
    cycleStartRef.current = performance.now();
    progressRef.current = 0;
    setProgress(0);
    setPlaying(true);
    playingRef.current = true;
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black select-none">
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        style={{ imageRendering: 'pixelated' }}
      />

      {/* Dev-only V1 inspection bar (only visible while hidden preview is open) */}
      <div className="fixed inset-x-3 bottom-4 z-10 mx-auto max-w-md rounded-xl bg-zinc-950/90 border border-zinc-600/70 px-3 py-2.5 shadow-2xl text-xs text-zinc-100 space-y-2 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-bold text-amber-300">
            V1 TUNNEL PREVIEW · {(progress * 100).toFixed(0)}%
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (playing) {
                  setPlaying(false);
                  playingRef.current = false;
                } else {
                  cycleStartRef.current = performance.now() - progressRef.current * PREVIEW_DURATION_MS;
                  setPlaying(true);
                  playingRef.current = true;
                }
              }}
              className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 font-semibold"
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={handleReplay}
              className="px-2 py-1 rounded bg-sky-800 hover:bg-sky-700 border border-sky-500/60 font-semibold"
            >
              Replay
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 rounded bg-red-900/90 hover:bg-red-800 border border-red-400/50 font-semibold"
            >
              Exit
            </button>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={progress}
          aria-label="Scrub tunnel frame progress"
          onChange={(e) => handleScrub(parseFloat(e.target.value))}
          className="w-full accent-amber-400"
        />
      </div>
    </div>
  );
};
