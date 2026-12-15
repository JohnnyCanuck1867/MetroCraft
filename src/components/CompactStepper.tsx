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
    <div className="inline-flex items-center gap-1 shrink-0">
      <div className="inline-flex items-center rounded-lg border border-zinc-950/95 bg-[#0b1410] shadow-[inset_0_2px_5px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.1)] overflow-hidden">
        <button
          type="button"
          onClick={() => {
            if (!decAllowed) return;
            onChange(Math.max(min, value - step));
          }}
          disabled={!decAllowed}
          aria-label={ariaLabel ? `Decrease ${ariaLabel}` : 'Decrease'}
          className="w-[24px] h-[26px] flex items-center justify-center text-[12px] font-bold leading-none text-[#d0dae5] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all border-r border-zinc-950 active:translate-y-[0.5px] active:brightness-90 select-none cursor-pointer"
          style={{
            background: 'linear-gradient(180deg, #2b323d 0%, #1b2028 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
          }}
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
          className={`${inputWidthClass} h-[26px] bg-transparent px-0.5 text-center text-[11.5px] font-bold text-[#7dff9b] focus:outline-none focus:bg-[#0f2119]`}
        />
        <button
          type="button"
          onClick={() => {
            if (!incAllowed) return;
            onChange(Math.min(Math.max(min, max), value + step));
          }}
          disabled={!incAllowed}
          aria-label={ariaLabel ? `Increase ${ariaLabel}` : 'Increase'}
          className="w-[24px] h-[26px] flex items-center justify-center text-[12px] font-bold leading-none text-[#d0dae5] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all border-l border-zinc-950 active:translate-y-[0.5px] active:brightness-90 select-none cursor-pointer"
          style={{
            background: 'linear-gradient(180deg, #2b323d 0%, #1b2028 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
          }}
        >
          +
        </button>
      </div>
      {onMaxClick && (
        <button
          type="button"
          onClick={onMaxClick}
          disabled={!incAllowed}
          className="h-[26px] px-2 rounded-md border border-[#3d8b91]/40 border-b-[2px] border-b-[#12373b] text-[9.5px] font-bold uppercase tracking-wide text-[#cfe8e8] hover:text-[#fff1d0] disabled:opacity-30 disabled:cursor-not-allowed transition-all active:translate-y-[0.5px] cursor-pointer"
          style={{
            background:
              'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 1px 2px rgba(0,0,0,0.45)',
          }}
        >
          {maxButtonLabel || 'Max'}
        </button>
      )}
    </div>
  );
};
