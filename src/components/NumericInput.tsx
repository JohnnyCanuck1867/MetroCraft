import React, { useEffect, useState } from 'react';

interface NumericInputProps {
  value: number;
  min: number;
  max: number;
  allowDecimal?: boolean;
  decimals?: number;
  fixedDecimals?: boolean;
  onChange: (nextValue: number) => void;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  min,
  max,
  allowDecimal = false,
  decimals = 2,
  fixedDecimals = false,
  onChange,
  ariaLabel,
  title,
  className = '',
}) => {
  const formatVal = (v: number) =>
    allowDecimal
      ? fixedDecimals
        ? v.toFixed(decimals)
        : String(Number(v.toFixed(decimals)))
      : String(Math.round(v));

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(() => formatVal(value));

  useEffect(() => {
    if (!editing) {
      setDraft(formatVal(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editing]);

  const parseDraft = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '.') return null;
    const parsed = allowDecimal ? Number(trimmed) : parseInt(trimmed, 10);
    if (!Number.isFinite(parsed)) return null;
    return allowDecimal ? parsed : Math.floor(parsed);
  };

  const commitDraft = () => {
    setEditing(false);
    const parsed = parseDraft(draft);
    if (parsed === null) {
      setDraft(formatVal(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    const rounded = allowDecimal ? Number(clamped.toFixed(decimals)) : Math.floor(clamped);
    setDraft(formatVal(rounded));
    if (rounded !== value) {
      onChange(rounded);
    }
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      pattern={allowDecimal ? '[0-9.]*' : '[0-9]*'}
      aria-label={ariaLabel}
      title={title}
      value={editing ? draft : formatVal(value)}
      onFocus={(e) => {
        setEditing(true);
        setDraft(formatVal(value));
        const el = e.currentTarget;
        requestAnimationFrame(() => {
          try {
            el.select();
          } catch {
            // ignore selection errors on unsupported inputs
          }
        });
      }}
      onChange={(e) => {
        let next = e.target.value;
        if (allowDecimal) {
          next = next.replace(/[^0-9.]/g, '');
          const firstDot = next.indexOf('.');
          if (firstDot >= 0) {
            next = next.slice(0, firstDot + 1) + next.slice(firstDot + 1).replace(/\./g, '');
          }
        } else {
          next = next.replace(/[^0-9]/g, '');
        }
        setDraft(next);
        const parsed = parseDraft(next);
        if (parsed !== null && parsed >= min && parsed <= max) {
          const rounded = allowDecimal ? Number(parsed.toFixed(decimals)) : Math.floor(parsed);
          if (rounded !== value) {
            onChange(rounded);
          }
        }
      }}
      onBlur={commitDraft}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setEditing(false);
          setDraft(formatVal(value));
          e.currentTarget.blur();
        }
      }}
      className={`font-lcd tabular-nums ${
        className ||
        'rounded-lg border border-zinc-950 bg-[#0b1410] px-2 py-1 text-[#7dff9b] shadow-[inset_0_2px_5px_rgba(0,0,0,0.9)] focus:outline-none focus:bg-[#0f2119] focus:border-emerald-400/70'
      }`}
    />
  );
};
