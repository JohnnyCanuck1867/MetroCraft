import React, { useCallback, useEffect, useRef, useState } from 'react';

interface LcdTickerInputProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  maxLength: number;
  placeholder?: string;
  ariaLabel: string;
  disabled?: boolean;
}

const TICKER_SPEED_PX_PER_SEC = 35;
const PAUSE_MS = 1200;

export const LcdTickerInput: React.FC<LcdTickerInputProps> = ({
  id,
  value,
  onChange,
  maxLength,
  placeholder,
  ariaLabel,
  disabled = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const tickerSpanRef = useRef<HTMLSpanElement | null>(null);

  const [focused, setFocused] = useState(false);
  const [overflowPx, setOverflowPx] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (disabled) setFocused(false);
  }, [disabled]);

  const recomputeOverflow = useCallback(() => {
    const box = containerRef.current;
    const text = measureRef.current;
    if (!box || !text) return;
    const style = window.getComputedStyle(box);
    const padL = parseFloat(style.paddingLeft) || 0;
    const padR = parseFloat(style.paddingRight) || 0;
    const available = Math.max(0, box.clientWidth - padL - padR);
    const needed = text.scrollWidth;
    setOverflowPx(needed > available + 1 ? Math.ceil(needed - available) : 0);
  }, []);

  useEffect(() => {
    recomputeOverflow();
    const box = containerRef.current;
    if (!box) return;
    const ro = new ResizeObserver(recomputeOverflow);
    ro.observe(box);
    return () => ro.disconnect();
  }, [value, recomputeOverflow]);

  const tickerActive = !focused && !reducedMotion && overflowPx > 1 && value.length > 0;

  useEffect(() => {
    const span = tickerSpanRef.current;
    if (span) {
      span.style.transform = 'translateX(0px)';
    }
    if (!tickerActive) return;

    let rafId = 0;
    const travelMs = (overflowPx / TICKER_SPEED_PX_PER_SEC) * 1000;
    const cycleMs = PAUSE_MS + travelMs + PAUSE_MS;
    let startTime = performance.now();

    const step = (now: number) => {
      if (document.hidden) {
        startTime = now;
        rafId = requestAnimationFrame(step);
        return;
      }
      const elapsed = (now - startTime) % cycleMs;
      let offset = 0;
      if (elapsed > PAUSE_MS && elapsed < PAUSE_MS + travelMs) {
        offset = ((elapsed - PAUSE_MS) / travelMs) * overflowPx;
      } else if (elapsed >= PAUSE_MS + travelMs) {
        offset = overflowPx;
      }
      if (tickerSpanRef.current) {
        tickerSpanRef.current.style.transform = `translateX(${-offset.toFixed(1)}px)`;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [tickerActive, overflowPx]);

  return (
    <div
      ref={containerRef}
      className="relative w-full min-w-0 min-h-[44px] px-2.5 sm:px-3 flex items-center"
    >
      {/* Hidden intrinsic-width probe matched to exact LCD font */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="font-lcd pointer-events-none invisible absolute left-0 top-0 whitespace-pre text-[13px] sm:text-[14.5px] tracking-[0.02em] sm:tracking-wide"
      >
        {value}
      </span>

      <input
        id={id}
        type="text"
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={ariaLabel}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
        className={`font-lcd w-full min-w-0 bg-transparent text-[13px] sm:text-[14.5px] font-normal tracking-[0.02em] sm:tracking-wide focus:outline-none placeholder:text-[var(--mc-lcd-placeholder)] disabled:cursor-not-allowed disabled:opacity-90 ${
          tickerActive
            ? 'text-transparent caret-transparent select-none'
            : !focused && reducedMotion && overflowPx > 1
              ? 'truncate text-[var(--mc-lcd-text)]'
              : 'text-[var(--mc-lcd-text)]'
        }`}
      />

      {tickerActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-2.5 right-2.5 sm:left-3 sm:right-3 flex items-center overflow-hidden"
        >
          <span
            ref={tickerSpanRef}
            className="font-lcd whitespace-pre text-[13px] sm:text-[14.5px] font-normal tracking-[0.02em] sm:tracking-wide text-[var(--mc-lcd-text)] will-change-transform"
          >
            {value}
          </span>
        </div>
      )}
    </div>
  );
};

interface LcdSeedInputProps {
  id?: string;
  value: number;
  onChange: (next: number) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

export const LcdSeedInput: React.FC<LcdSeedInputProps> = ({
  id,
  value,
  onChange,
  ariaLabel = 'Terrain seed',
  disabled = false,
}) => {
  const formatSeed = (n: number) =>
    String(Math.max(0, Math.min(99999, Math.floor(Number.isFinite(n) ? n : 0)))).padStart(5, '0');

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatSeed(value));

  useEffect(() => {
    if (disabled) setFocused(false);
  }, [disabled]);

  useEffect(() => {
    if (!focused) {
      setDraft(formatSeed(value));
    }
  }, [value, focused]);

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={5}
      aria-label={ariaLabel}
      disabled={disabled}
      value={focused ? draft : formatSeed(value)}
      onFocus={(e) => {
        setFocused(true);
        setDraft(formatSeed(value));
        const el = e.currentTarget;
        requestAnimationFrame(() => {
          try {
            el.select();
          } catch {
            // ignore
          }
        });
      }}
      onChange={(e) => {
        const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
        setDraft(digits);
        if (digits.length > 0) {
          const parsed = parseInt(digits, 10);
          if (Number.isFinite(parsed) && parsed !== value) {
            onChange(parsed);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseInt(draft, 10);
        if (Number.isFinite(parsed)) {
          const clamped = Math.max(0, Math.min(99999, parsed));
          if (clamped !== value) onChange(clamped);
          setDraft(formatSeed(clamped));
        } else {
          setDraft(formatSeed(value));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setFocused(false);
          setDraft(formatSeed(value));
          e.currentTarget.blur();
        }
      }}
      className="font-lcd w-full min-w-0 min-h-[44px] px-1 sm:px-1.5 bg-transparent text-center text-[13px] sm:text-[14.5px] font-normal tracking-[0.02em] sm:tracking-wide text-[var(--mc-lcd-text)] focus:outline-none tabular-nums disabled:cursor-not-allowed disabled:opacity-90"
    />
  );
};

