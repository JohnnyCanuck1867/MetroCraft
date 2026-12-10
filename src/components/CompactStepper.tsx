import React from 'react';
import { NumericInput } from './NumericInput';

interface CompactStepperProps {
  value: number;
  min?: number;
  max: number;
  step?: number;
  onChange: (nextValue: number) => void;
  ariaLabel?: string;
  disabled?: boolean;
  canDecrease?: boolean;
  canIncrease?: boolean;
  maxButtonLabel?: string;
  onMaxClick?: () => void;
  inputWidthClass?: string;
}

export const CompactStepper: React.FC<CompactStepperProps> = ({
  value,
  min = 0,
  max,
  step = 1,
  onChange,
  ariaLabel,
  disabled = false,
  canDecrease,
  canIncrease,
  maxButtonLabel,
  onMaxClick,
  inputWidthClass = 'w-7',
}) => {
  const decAllowed = !disabled && (canDecrease ?? value > min);
  const incAllowed = !disabled && (canIncrease ?? value < max);

  return (
    <div className="inline-flex items-center gap-0.5 shrink-0">
      <div className="inline-flex items-center rounded border border-slate-700/80 bg-slate-950/90 overflow-hidden">
        <button
          type="button"
          onClick={() => {
            if (!decAllowed) return;
            onChange(Math.max(min, value - step));
          }}
          disabled={!decAllowed}
          aria-label={ariaLabel ? `Decrease ${ariaLabel}` : 'Decrease'}
          className="w-[22px] h-[24px] flex items-center justify-center text-[12px] font-bold leading-none text-slate-300 bg-slate-900 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors border-r border-slate-800/80 select-none"
        >
          −
        </button>
        <NumericInput
          value={value}
          min={min}
          max={Math.max(min, max)}
          onChange={(next) => {
            const clamped = Math.max(min, Math.min(Math.max(min, max), Math.floor(next)));
            onChange(clamped);
          }}
          ariaLabel={ariaLabel}
          className={`${inputWidthClass} h-[24px] bg-transparent px-0.5 text-center font-mono text-[11px] font-semibold text-white focus:outline-none focus:bg-slate-900/90`}
        />
        <button
          type="button"
          onClick={() => {
            if (!incAllowed) return;
            onChange(Math.min(Math.max(min, max), value + step));
          }}
          disabled={!incAllowed}
          aria-label={ariaLabel ? `Increase ${ariaLabel}` : 'Increase'}
          className="w-[22px] h-[24px] flex items-center justify-center text-[12px] font-bold leading-none text-slate-300 bg-slate-900 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors border-l border-slate-800/80 select-none"
        >
          +
        </button>
      </div>
      {onMaxClick && (
        <button
          type="button"
          onClick={onMaxClick}
          disabled={!incAllowed}
          className="h-[24px] px-1.5 rounded border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-[9px] font-semibold uppercase tracking-wide text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          {maxButtonLabel || 'Max'}
        </button>
      )}
    </div>
  );
};
