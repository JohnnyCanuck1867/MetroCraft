import React from 'react';
import { GameMode } from '../../types/game';
import { ConsoleInfoKey } from './ConsolePrimitives';
import { ENGRAVED_ON_SILVER_STYLE } from './consoleTokens';

interface OperatingModeSwitchesProps {
  mode: GameMode;
  onChangeMode: (mode: GameMode) => void;
  showInfo: boolean;
  onToggleInfo: () => void;
}

const MOLDED_TEXTURE_LIT =
  'repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 2px, rgba(0,0,0,0.03) 2px, rgba(0,0,0,0.03) 4px), repeating-linear-gradient(0deg, rgba(255,255,255,0.04) 0px, rgba(255,255,255,0.04) 2px, rgba(0,0,0,0.025) 2px, rgba(0,0,0,0.025) 4px)';

const MOLDED_TEXTURE_DIM =
  'repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 2px, rgba(0,0,0,0.05) 2px, rgba(0,0,0,0.05) 4px), repeating-linear-gradient(0deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 2px, rgba(0,0,0,0.04) 2px, rgba(0,0,0,0.04) 4px)';

const triggerSwitchHaptic = () => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(14);
    }
  } catch {
    // Ignore vibration permission restrictions
  }
};

export const OperatingModeSwitches: React.FC<OperatingModeSwitchesProps> = ({
  mode,
  onChangeMode,
  showInfo,
  onToggleInfo,
}) => {
  const isBudget = mode === 'budget';
  const isSandbox = mode === 'sandbox';

  const selectMode = (next: GameMode) => {
    if (mode !== next) {
      triggerSwitchHaptic();
      onChangeMode(next);
    }
  };

  return (
    <div>
      <div className="relative flex items-center gap-0.5 mb-1">
        <span
          className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 whitespace-nowrap"
          style={ENGRAVED_ON_SILVER_STYLE}
        >
          Operating Mode
        </span>
        <ConsoleInfoKey
          open={showInfo}
          onClick={onToggleInfo}
          ariaLabel="About Operating Mode"
        />

        {showInfo && (
          <div className="absolute left-0 bottom-full mb-1.5 z-30 w-[264px] sm:w-[320px] rounded-lg bg-zinc-900 border border-zinc-400/60 px-3 py-2.5 shadow-2xl text-[11px] leading-relaxed text-zinc-100 space-y-1.5">
            <div>
              <span className="font-bold text-sky-300">Charter Mandate:</span> $400M to start from
              the City. You take it from there.
            </div>
            <div>
              <span className="font-bold text-amber-300">Sandbox Playground:</span> Like a
              holodeck... when the safeties are working.
            </div>
          </div>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Operating Mode"
        className="grid grid-cols-2 gap-2.5 sm:gap-3.5 pt-0.5"
      >
        {/* Charter Mandate — Icy Frost Blue Hard-Plastic Switch */}
        <button
          type="button"
          role="radio"
          aria-checked={isBudget}
          onClick={() => selectMode('budget')}
          className={`relative overflow-hidden w-full min-h-[48px] sm:min-h-[56px] px-2 py-1.5 rounded-lg flex flex-col items-center justify-center text-center transition-all duration-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer ${
            isBudget
              ? 'translate-y-[3px] border border-[#e3f3ff]/85 border-b border-b-[#19537d] shadow-[0_0_0_1px_rgba(9,9,11,0.85),inset_0_2px_4px_rgba(255,255,255,0.6),inset_0_-2px_5px_rgba(14,84,132,0.35),0_0_14px_rgba(191,227,255,0.44)]'
              : 'translate-y-0 border border-[#67a9da]/25 border-b-[4px] border-b-[#071622] shadow-[0_0_0_1px_rgba(9,9,11,0.8),0_4px_7px_rgba(0,0,0,0.55),inset_0_2px_1px_rgba(191,227,255,0.16)] active:translate-y-[2px] active:border-b-[2px]'
          }`}
          style={{
            backgroundImage: isBudget
              ? `${MOLDED_TEXTURE_LIT}, linear-gradient(180deg, var(--mc-frost-lit-top) 0%, var(--mc-frost-lit-bottom) 100%)`
              : `${MOLDED_TEXTURE_DIM}, linear-gradient(180deg, var(--mc-frost-dim-top) 0%, var(--mc-frost-dim-bottom) 100%)`,
            color: isBudget ? 'var(--mc-frost-lit-text)' : 'var(--mc-frost-dim-text)',
            textShadow: isBudget
              ? '0 1px 0 rgba(255, 255, 255, 0.45)'
              : '0 -1px 0 rgba(0, 0, 0, 0.72)',
          }}
        >
          {/* Glossy molded plastic top sheen */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-1 top-0.5 h-2 rounded-t-md ${
              isBudget
                ? 'bg-gradient-to-b from-white/55 to-transparent'
                : 'bg-gradient-to-b from-white/15 to-transparent'
            }`}
          />
          <span className="relative block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
            Charter
          </span>
          <span className="relative block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
            Mandate
          </span>
        </button>

        {/* Sandbox Playground — Warm Golden Yellow Hard-Plastic Switch */}
        <button
          type="button"
          role="radio"
          aria-checked={isSandbox}
          onClick={() => selectMode('sandbox')}
          className={`relative overflow-hidden w-full min-h-[48px] sm:min-h-[56px] px-2 py-1.5 rounded-lg flex flex-col items-center justify-center text-center transition-all duration-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 cursor-pointer ${
            isSandbox
              ? 'translate-y-[3px] border border-[#fff0b3]/85 border-b border-b-[#7d5204] shadow-[0_0_0_1px_rgba(9,9,11,0.85),inset_0_2px_4px_rgba(255,255,255,0.55),inset_0_-2px_5px_rgba(146,84,6,0.35),0_0_14px_rgba(255,201,51,0.4)]'
              : 'translate-y-0 border border-[#f5c451]/22 border-b-[4px] border-b-[#171003] shadow-[0_0_0_1px_rgba(9,9,11,0.8),0_4px_7px_rgba(0,0,0,0.55),inset_0_2px_1px_rgba(255,217,102,0.14)] active:translate-y-[2px] active:border-b-[2px]'
          }`}
          style={{
            backgroundImage: isSandbox
              ? `${MOLDED_TEXTURE_LIT}, linear-gradient(180deg, var(--mc-sandbox-lit-top) 0%, var(--mc-sandbox-lit-bottom) 100%)`
              : `${MOLDED_TEXTURE_DIM}, linear-gradient(180deg, var(--mc-sandbox-dim-top) 0%, var(--mc-sandbox-dim-bottom) 100%)`,
            color: isSandbox ? 'var(--mc-sandbox-lit-text)' : 'var(--mc-sandbox-dim-text)',
            textShadow: isSandbox
              ? '0 1px 0 rgba(255, 255, 255, 0.35)'
              : '0 -1px 0 rgba(0, 0, 0, 0.72)',
          }}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-1 top-0.5 h-2 rounded-t-md ${
              isSandbox
                ? 'bg-gradient-to-b from-white/50 to-transparent'
                : 'bg-gradient-to-b from-white/14 to-transparent'
            }`}
          />
          <span className="relative block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
            Sandbox
          </span>
          <span className="relative block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
            Playground
          </span>
        </button>
      </div>
    </div>
  );
};
