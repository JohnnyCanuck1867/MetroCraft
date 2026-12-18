import React from 'react';
import { Dice5, Info } from 'lucide-react';
import {
  CHERRY_DIM_BG,
  CHERRY_LIT_BG,
  DARK_KEY_BG,
  EMERALD_DIM_BG,
  EMERALD_LIT_BG,
  FROST_DIM_BG,
  FROST_LIT_BG,
  GUNMETAL_PLATE_BG,
  SILVER_PLATE_BG,
} from './consoleTokens';

interface ScrewProps {
  angleDeg?: number;
  size?: 'sm' | 'md';
  className?: string;
}

export const Screw: React.FC<ScrewProps> = ({
  angleDeg = 18,
  size = 'md',
  className = '',
}) => {
  const px = size === 'sm' ? 'w-[7px] h-[7px]' : 'w-2.5 h-2.5';
  const slotW = size === 'sm' ? 'w-[4.5px]' : 'w-1.5';

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-flex items-center justify-center rounded-full bg-gradient-to-br from-zinc-300 via-zinc-400 to-zinc-600 border border-zinc-800/90 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85),0_1px_1px_rgba(0,0,0,0.65)] ${px} ${className}`}
      style={{ transform: `rotate(${angleDeg}deg)` }}
    >
      <span className={`h-[1px] bg-zinc-900/90 rounded-full ${slotW}`} />
    </span>
  );
};

interface RivetProps {
  size?: 'sm' | 'md';
  className?: string;
}

export const Rivet: React.FC<RivetProps> = ({ size = 'sm', className = '' }) => {
  const px = size === 'sm' ? 'w-[6px] h-[6px]' : 'w-2 h-2';

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-block rounded-full border border-zinc-900/85 shadow-[0_1px_1px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.75)] ${px} ${className}`}
      style={{
        background:
          'radial-gradient(circle at 35% 30%, #e4e4e7 0%, #9ca3af 48%, #52525b 100%)',
      }}
    />
  );
};

interface ScrewPillProps {
  label: string;
  lit?: boolean;
  compact?: boolean;
  variant?: 'wash' | 'cutout';
  fastener?: 'screw' | 'rivet';
  washColor?: string;
  washOpacityVar?: string;
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  leftScrewAngle?: number;
  rightScrewAngle?: number;
}

export const ScrewPill: React.FC<ScrewPillProps> = ({
  label,
  lit = false,
  compact = false,
  variant = 'wash',
  fastener = 'screw',
  washColor,
  washOpacityVar,
  onClick,
  disabled = false,
  ariaLabel,
  className = '',
  style,
  leftScrewAngle = -24,
  rightScrewAngle = 38,
}) => {
  const pillClasses = `relative inline-flex items-center justify-center rounded-full border border-zinc-950/85 select-none transition-all duration-150 motion-reduce:transition-none ${
    compact
      ? variant === 'cutout'
        ? 'gap-[3px] sm:gap-1.5 px-1 sm:px-2 py-[3px]'
        : 'gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-[3px]'
      : 'gap-1.5 px-2.5 py-1'
  }`;

  const isCutout = variant === 'cutout';
  const hasDynamicWash = Boolean(washColor && washOpacityVar);

  const pillBackground =
    !isCutout && !hasDynamicWash && lit
      ? 'linear-gradient(180deg, var(--mc-cream-pill-top) 0%, var(--mc-cream-pill-bottom) 100%)'
      : 'repeating-linear-gradient(180deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, rgba(0,0,0,0.025) 1px, rgba(0,0,0,0.025) 3px), linear-gradient(180deg, var(--mc-metal-pill-top) 0%, var(--mc-metal-pill-bottom) 100%)';

  const pillShadow =
    !hasDynamicWash && lit
      ? isCutout
        ? 'inset 0 1px 0 rgba(255,255,255,0.52), 0 0 8px rgba(255,241,208,0.22), 0 1px 2px rgba(0,0,0,0.7)'
        : 'inset 0 1px 0 rgba(255,255,255,0.85), 0 0 10px var(--mc-cream-halo), 0 1px 2px rgba(0,0,0,0.65)'
      : 'inset 0 1px 0 rgba(255,255,255,0.48), 0 1px 2px rgba(0,0,0,0.65)';

  const renderFastener = (angle: number) =>
    fastener === 'rivet' ? (
      <Rivet size="sm" className="relative z-10" />
    ) : (
      <Screw size="sm" angleDeg={angle} className="relative z-10" />
    );

  const washLayers =
    !isCutout && hasDynamicWash ? (
      <>
        {/* Outer signal halo on gunmetal plate */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[1px] rounded-full transition-opacity duration-75"
          style={{
            boxShadow: `0 0 12px ${washColor}`,
            opacity: washOpacityVar,
          }}
        />
        {/* Pill face colour wash clipped inside pill */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full overflow-hidden transition-opacity duration-75"
          style={{
            background: `linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.08) 100%), ${washColor}`,
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.55)',
            opacity: washOpacityVar,
          }}
        />
      </>
    ) : null;

  const content = isCutout ? (
    <>
      {renderFastener(leftScrewAngle)}
      <span
        className={`relative z-10 rounded-[1px] border border-zinc-950/90 shadow-[inset_0_1px_3px_rgba(0,0,0,0.9)] transition-all duration-150 motion-reduce:transition-none ${
          compact ? 'px-1 sm:px-1.5 py-[2px]' : 'px-2 py-[2px]'
        }`}
        style={{ backgroundColor: 'var(--mc-gunmetal-bottom)' }}
      >
        {hasDynamicWash ? (
          <span
            className={`relative block ${
              compact ? 'text-[8.5px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]'
            } font-extrabold uppercase tracking-wider leading-none`}
          >
            <span className="block" style={{ color: '#94a3b8' }}>
              {label}
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 block transition-opacity duration-75"
              style={{
                color: washColor,
                textShadow: `0 0 8px ${washColor}`,
                opacity: washOpacityVar,
              }}
            >
              {label}
            </span>
          </span>
        ) : (
          <span
            className={`block ${
              compact ? 'text-[8.5px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]'
            } font-extrabold uppercase tracking-wider leading-none transition-all duration-150 motion-reduce:transition-none`}
            style={{
              color: lit ? 'var(--mc-cream-white)' : '#a9b4c2',
              textShadow: lit ? '0 0 7px rgba(255, 241, 208, 0.55)' : 'none',
            }}
          >
            {label}
          </span>
        )}
      </span>
      {renderFastener(rightScrewAngle)}
    </>
  ) : (
    <>
      {washLayers}
      {renderFastener(leftScrewAngle)}
      <span
        className={`relative z-10 ${
          compact ? 'text-[9.5px] sm:text-[10.5px]' : 'text-[10px] sm:text-[11px]'
        } font-extrabold uppercase tracking-wider leading-none`}
        style={{ color: 'var(--mc-metal-pill-text)' }}
      >
        {label}
      </span>
      {renderFastener(rightScrewAngle)}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={ariaLabel ?? label}
        aria-pressed={lit}
        className={`group min-h-[44px] inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
          disabled ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
        } ${className}`}
      >
        <span
          className={`${pillClasses} ${disabled ? '' : 'group-active:translate-y-[1px]'}`}
          style={{
            background: pillBackground,
            boxShadow: pillShadow,
            ...style,
          }}
        >
          {content}
        </span>
      </button>
    );
  }

  return (
    <span
      className={`${pillClasses} ${className}`}
      style={{
        background: pillBackground,
        boxShadow: pillShadow,
        ...style,
      }}
    >
      {content}
    </span>
  );
};

interface GunmetalPlateProps {
  children: React.ReactNode;
  className?: string;
  screwAngles?: readonly [number, number, number, number];
}

export const GunmetalPlate: React.FC<GunmetalPlateProps> = ({
  children,
  className = '',
  screwAngles = [18, -34, 52, -14],
}) => {
  return (
    <div
      className={`relative rounded-xl border border-zinc-950/90 shadow-[inset_0_1px_0_var(--mc-gunmetal-bevel),inset_1px_0_0_rgba(255,255,255,0.08),0_4px_12px_rgba(0,0,0,0.5)] ${className}`}
      style={{ backgroundImage: GUNMETAL_PLATE_BG }}
    >
      <Screw angleDeg={screwAngles[0]} className="absolute top-1.5 left-1.5 z-10" />
      <Screw angleDeg={screwAngles[1]} className="absolute top-1.5 right-1.5 z-10" />
      <Screw angleDeg={screwAngles[2]} className="absolute bottom-1.5 left-1.5 z-10" />
      <Screw angleDeg={screwAngles[3]} className="absolute bottom-1.5 right-1.5 z-10" />
      {children}
    </div>
  );
};

interface RubberKeyProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  compact?: boolean;
  slim?: boolean;
}

export const RubberKey: React.FC<RubberKeyProps> = ({
  active = false,
  compact = false,
  slim = false,
  className = '',
  children,
  style,
  type = 'button',
  ...rest
}) => {
  if (slim) {
    return (
      <button
        type={type}
        className={`group w-full min-h-[44px] py-[4px] flex items-center justify-center bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 rounded-lg ${className}`}
        {...rest}
      >
        <span
          className="w-full min-h-[34px] px-3 py-1 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold border border-[#3d8b91]/40 border-b-[3px] border-b-[#12373b] shadow-[0_2px_4px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.18)] transition-all duration-100 motion-reduce:transition-none group-active:translate-y-[1.5px] group-active:border-b-[1.5px] group-active:brightness-90"
          style={{
            background:
              'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
            color: 'var(--mc-teal-legend-dim)',
            textShadow: '0 -1px 0 rgba(0, 0, 0, 0.4)',
            ...style,
          }}
        >
          {children}
        </span>
      </button>
    );
  }

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-bold transition-all duration-100 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
        compact ? 'min-h-[36px] px-2.5 py-1 text-xs' : 'min-h-[44px] px-3 py-1.5 text-xs sm:text-sm'
      } ${
        active
          ? 'translate-y-[1.5px] border border-[#12373b] border-b-[1.5px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.55),inset_0_0_8px_rgba(255,241,208,0.12)]'
          : 'border border-[#3d8b91]/40 border-b-[3px] border-b-[#12373b] shadow-[0_2px_4px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.18)] active:translate-y-[1.5px] active:border-b-[1.5px]'
      } ${className}`}
      style={{
        background: active
          ? 'var(--mc-teal-key-pressed)'
          : 'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
        color: active ? 'var(--mc-cream-white)' : 'var(--mc-teal-legend-dim)',
        textShadow: active ? '0 0 8px rgba(255, 241, 208, 0.42)' : '0 -1px 0 rgba(0, 0, 0, 0.4)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
};

interface ConsoleInfoKeyProps {
  open: boolean;
  onClick: () => void;
  ariaLabel: string;
  className?: string;
}

export const ConsoleInfoKey: React.FC<ConsoleInfoKeyProps> = ({
  open,
  onClick,
  ariaLabel,
  className = '',
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-expanded={open}
      className={`group min-w-[44px] min-h-[44px] -my-2 inline-flex items-center justify-center rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 shrink-0 ${className}`}
    >
      <span
        className={`w-[22px] h-[22px] rounded-md inline-flex items-center justify-center transition-all duration-100 motion-reduce:transition-none ${
          open
            ? 'translate-y-[1px] border border-[#12373b] border-b border-b-[#0a2326] shadow-[inset_0_2px_4px_rgba(0,0,0,0.6),0_0_8px_rgba(255,241,208,0.28)]'
            : 'border border-[#3d8b91]/45 border-b-[2px] border-b-[#12373b] shadow-[0_1px_3px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] group-active:translate-y-[1px] group-active:border-b'
        }`}
        style={{
          background: open
            ? 'var(--mc-teal-key-pressed)'
            : 'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
          color: open ? 'var(--mc-cream-white)' : 'var(--mc-teal-legend-dim)',
        }}
      >
        <Info className="w-3 h-3" />
      </span>
    </button>
  );
};

interface LcdPillProps {
  children: React.ReactNode;
  onRandomize?: () => void;
  randomizeAriaLabel?: string;
  randomizeTitle?: string;
  disabled?: boolean;
  className?: string;
}

export const LcdPill: React.FC<LcdPillProps> = ({
  children,
  onRandomize,
  randomizeAriaLabel = 'Randomize',
  randomizeTitle,
  disabled = false,
  className = '',
}) => {
  return (
    <div
      className={`flex items-stretch rounded-xl overflow-hidden border-2 bg-[#0b1410] shadow-[inset_0_3px_8px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.36)] transition-all duration-150 motion-reduce:transition-none ${
        disabled
          ? 'border-zinc-900/95 opacity-95'
          : 'border-zinc-900 focus-within:bg-[#0f2119] focus-within:border-emerald-400/75 focus-within:shadow-[inset_0_0_16px_rgba(125,255,155,0.28),0_0_12px_rgba(125,255,155,0.26)]'
      } ${className}`}
    >
      <div className="flex-1 min-w-0 flex items-center">{children}</div>
      {onRandomize && (
        <>
          <div
            aria-hidden="true"
            className="w-[2px] shrink-0 bg-zinc-950 shadow-[1px_0_0_rgba(255,255,255,0.14)]"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={onRandomize}
            aria-label={randomizeAriaLabel}
            title={randomizeTitle ?? randomizeAriaLabel}
            className="w-[44px] min-h-[44px] shrink-0 flex items-center justify-center transition-all duration-100 motion-reduce:transition-none cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300 enabled:active:brightness-90 enabled:active:shadow-[inset_0_2px_5px_rgba(0,0,0,0.55)]"
            style={{
              background:
                'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
              color: 'var(--mc-teal-legend-dim)',
              boxShadow:
                'inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -2px 0 rgba(18,55,59,0.85)',
            }}
          >
            <Dice5 className="w-[18px] h-[18px] shrink-0" />
          </button>
        </>
      )}
    </div>
  );
};

interface ConsolePlateProps {
  children: React.ReactNode;
  surface?: 'gunmetal' | 'silver';
  className?: string;
  style?: React.CSSProperties;
}

export const ConsolePlate: React.FC<ConsolePlateProps> = ({
  children,
  surface = 'gunmetal',
  className = '',
  style,
}) => (
  <div
    className={`rounded-xl border ${
      surface === 'silver'
        ? 'border-zinc-900/90 shadow-[inset_0_1px_0_var(--mc-hud-silver-bevel),inset_1px_0_0_rgba(255,255,255,0.22),0_6px_16px_rgba(0,0,0,0.46)]'
        : 'border-zinc-950/90 shadow-[inset_0_1px_0_var(--mc-gunmetal-bevel),inset_1px_0_0_rgba(255,255,255,0.06),0_6px_16px_rgba(0,0,0,0.55)]'
    } ${className}`}
    style={{
      backgroundImage: surface === 'silver' ? SILVER_PLATE_BG : GUNMETAL_PLATE_BG,
      ...style,
    }}
  >
    {children}
  </div>
);

interface LcdWellProps {
  children: React.ReactNode;
  className?: string;
  tone?: 'green' | 'amber' | 'red' | 'neutral';
  style?: React.CSSProperties;
}

export const LcdWell: React.FC<LcdWellProps> = ({
  children,
  className = '',
  tone = 'green',
  style,
}) => {
  const color =
    tone === 'amber'
      ? 'var(--mc-amber-text)'
      : tone === 'red'
        ? 'var(--mc-red-text)'
        : tone === 'neutral'
          ? '#e2e8f0'
          : 'var(--mc-lcd-text)';

  return (
    <div
      className={`rounded-lg border border-zinc-950/95 bg-[#0b1410] shadow-[inset_0_2px_5px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.12)] font-lcd tabular-nums ${className}`}
      style={{ color, ...style }}
    >
      {children}
    </div>
  );
};

interface HardSwitchKeyProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  tone?: 'frost' | 'amber' | 'cherry' | 'emerald' | 'dark';
  compact?: boolean;
}

export const HardSwitchKey: React.FC<HardSwitchKeyProps> = ({
  active = false,
  tone = 'frost',
  compact = false,
  className = '',
  children,
  style,
  type = 'button',
  ...rest
}) => {
  let background = DARK_KEY_BG;
  let color = '#cbd5e1';
  let textShadow: string | undefined;
  let borderClass = active
    ? 'translate-y-[1px] border border-sky-200/80 border-b border-b-sky-900 shadow-[inset_0_1px_4px_rgba(9,27,46,0.38),0_0_10px_rgba(137,201,248,0.34)]'
    : 'border border-slate-700/80 border-b-[2px] border-b-zinc-950 shadow-[0_2px_4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.1)] active:translate-y-[1px] active:border-b';

  if (active && tone === 'frost') {
    background = FROST_LIT_BG;
    color = 'var(--mc-frost-lit-text)';
  } else if (active && tone === 'amber') {
    background = 'linear-gradient(180deg, #f97316 0%, #c2410c 100%)';
    color = '#fff7ed';
    borderClass =
      'translate-y-[1px] border border-orange-300/70 border-b border-b-orange-950 shadow-[inset_0_1px_3px_rgba(0,0,0,0.35),0_0_10px_rgba(234,88,12,0.4)]';
  } else if (active && tone === 'cherry') {
    background = CHERRY_LIT_BG;
    color = 'var(--mc-cherry-lit-text)';
    textShadow = '0 0 8px rgba(255, 241, 208, 0.48)';
    borderClass =
      'translate-y-[1px] border border-red-300/75 border-b border-b-red-950 shadow-[inset_0_1px_4px_rgba(40,0,0,0.45),0_0_10px_rgba(220,38,38,0.42)]';
  } else if (!active && tone === 'cherry') {
    background = CHERRY_DIM_BG;
    color = 'var(--mc-cherry-dim-text)';
    textShadow = '0 -1px 0 rgba(0, 0, 0, 0.65)';
    borderClass =
      'border border-[#5c252b] border-b-[2.5px] border-b-[#19090b] shadow-[0_2px_4px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,190,190,0.14)] active:translate-y-[1px] active:border-b';
  } else if (active && tone === 'emerald') {
    background = EMERALD_LIT_BG;
    color = 'var(--mc-emerald-lit-text)';
    textShadow = '0 0 8px rgba(240, 253, 244, 0.45)';
    borderClass =
      'translate-y-[1px] border border-emerald-200/75 border-b border-b-emerald-950 shadow-[inset_0_1px_4px_rgba(5,46,22,0.42),0_0_10px_rgba(34,197,94,0.42)]';
  } else if (!active && tone === 'emerald') {
    background = EMERALD_DIM_BG;
    color = 'var(--mc-emerald-dim-text)';
    textShadow = '0 -1px 0 rgba(0, 0, 0, 0.65)';
    borderClass =
      'border border-[#245738] border-b-[2.5px] border-b-[#081a0f] shadow-[0_2px_4px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(187,247,208,0.14)] active:translate-y-[1px] active:border-b';
  } else if (!active && tone === 'frost') {
    background = FROST_DIM_BG;
    color = 'var(--mc-frost-dim-text)';
  }

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1 rounded-lg font-bold transition-all duration-100 motion-reduce:transition-none cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
        compact ? 'min-h-[32px] px-2 py-1 text-[11px]' : 'min-h-[40px] px-2.5 py-1 text-xs'
      } ${borderClass} ${className}`}
      style={{ background, color, textShadow, ...style }}
      {...rest}
    >
      {children}
    </button>
  );
};

interface ConsoleTabOption<T extends string> {
  id: T;
  label: string;
}

interface ConsoleTabPairProps<T extends string> {
  options: readonly ConsoleTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}

export function ConsoleTabPair<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: ConsoleTabPairProps<T>) {
  return (
    <div
      className={`p-1 rounded-xl border border-zinc-950/90 shadow-[inset_0_2px_5px_rgba(0,0,0,0.65)] grid gap-1 ${className}`}
      style={{
        background: 'var(--mc-gunmetal-bottom)',
        gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))`,
      }}
    >
      {options.map((opt) => (
        <RubberKey
          key={opt.id}
          compact
          active={value === opt.id}
          onClick={() => onChange(opt.id)}
          className="w-full"
        >
          {opt.label}
        </RubberKey>
      ))}
    </div>
  );
}

interface SegmentedLedBarProps {
  value: number;
  max?: number;
  segments?: number;
  className?: string;
}

export const SegmentedLedBar: React.FC<SegmentedLedBarProps> = ({
  value,
  max = 100,
  segments = 8,
  className = '',
}) => {
  const ratio = Math.max(0, Math.min(1, value / Math.max(1, max)));
  const litCount = Math.round(ratio * segments);
  const fillColor =
    ratio >= 0.65
      ? 'var(--mc-lcd-text)'
      : ratio >= 0.35
        ? 'var(--mc-sandbox-lit-top)'
        : 'var(--mc-amber-text)';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center gap-[2px] px-[3px] py-[2px] rounded bg-[#070d0b] border border-zinc-950/90 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)] ${className}`}
    >
      {Array.from({ length: segments }, (_, idx) => {
        const lit = idx < litCount;
        return (
          <span
            key={idx}
            className="w-[3px] h-[7px] rounded-[1px]"
            style={{
              backgroundColor: lit ? fillColor : '#1c2623',
              boxShadow: lit ? `0 0 4px ${fillColor}` : 'none',
            }}
          />
        );
      })}
    </span>
  );
};

interface RockerSwitchProps {
  checked: boolean;
  onToggle: () => void;
  onLabel?: string;
  offLabel?: string;
  ariaLabel: string;
  compact?: boolean;
  className?: string;
}

export const RockerSwitch: React.FC<RockerSwitchProps> = ({
  checked,
  onToggle,
  onLabel = 'ON',
  offLabel = 'OFF',
  ariaLabel,
  compact = false,
  className = '',
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={onToggle}
    className={`group ${compact ? 'min-h-[34px] gap-1.5' : 'min-h-[40px] gap-2'} inline-flex items-center justify-center px-1 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${className}`}
  >
    <span
      className={`font-lcd ${compact ? 'text-[9.5px]' : 'text-[10px]'} font-bold tracking-wider uppercase transition-all duration-150 motion-reduce:transition-none`}
      style={{
        color: checked ? 'var(--mc-cream-white)' : '#64748b',
        textShadow: checked ? '0 0 8px rgba(255, 241, 208, 0.5)' : '0 -1px 0 rgba(0,0,0,0.8)',
      }}
    >
      {onLabel}
    </span>

    {/* Recessed Bezel + Sculpted 3D Two-Wing Rocker Paddle */}
    <span
      className={`relative inline-flex items-center ${
        compact ? 'w-[46px] h-[22px] rounded-[6px] p-[2.5px]' : 'w-[58px] h-[26px] rounded-[7px] p-[3px]'
      } bg-[#0a0e13] border border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.12)]`}
    >
      <span
        className="relative w-full h-full rounded-[4px] border border-zinc-950/90 overflow-hidden grid grid-cols-2 transition-all duration-150 motion-reduce:transition-none"
        style={{
          boxShadow: checked
            ? '-2px 0 4px rgba(0,0,0,0.75) inset, 3px 0 5px rgba(255,255,255,0.16) inset, 0 2px 3px rgba(0,0,0,0.75)'
            : '2px 0 4px rgba(0,0,0,0.75) inset, -3px 0 5px rgba(255,255,255,0.16) inset, 0 2px 3px rgba(0,0,0,0.75)',
        }}
      >
        {/* Left Wing (ON side) */}
        <span
          className="relative flex items-center justify-center border-r border-zinc-950/70 transition-all duration-150 motion-reduce:transition-none"
          style={{
            background: checked
              ? 'linear-gradient(90deg, #1b2129 0%, #27303c 100%)'
              : 'linear-gradient(90deg, #525d6c 0%, #3b4452 100%)',
          }}
        >
          <span
            className={`${compact ? 'w-[3px] h-[7px]' : 'w-[4px] h-[9px]'} rounded-full transition-all duration-150 motion-reduce:transition-none`}
            style={{
              backgroundColor: checked ? '#7dff9b' : '#242a34',
              boxShadow: checked ? '0 0 6px rgba(125,255,155,0.75)' : 'inset 0 1px 1px rgba(0,0,0,0.7)',
            }}
          />
        </span>

        {/* Center Pivot Ridge Highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] bg-gradient-to-b from-white/25 via-slate-400/20 to-black/50"
        />

        {/* Right Wing (OFF side) */}
        <span
          className="relative flex items-center justify-center transition-all duration-150 motion-reduce:transition-none"
          style={{
            background: !checked
              ? 'linear-gradient(270deg, #1b2129 0%, #27303c 100%)'
              : 'linear-gradient(270deg, #525d6c 0%, #3b4452 100%)',
          }}
        >
          <span
            className="w-[4px] h-[4px] rounded-full border transition-all duration-150 motion-reduce:transition-none"
            style={{
              borderColor: !checked ? '#cbd5e1' : '#313946',
              backgroundColor: !checked ? 'rgba(226,232,240,0.22)' : 'transparent',
            }}
          />
        </span>
      </span>
    </span>

    <span
      className={`font-lcd ${compact ? 'text-[9.5px]' : 'text-[10px]'} font-bold tracking-wider uppercase transition-all duration-150 motion-reduce:transition-none`}
      style={{
        color: !checked ? 'var(--mc-amber-text)' : '#64748b',
        textShadow: !checked ? '0 0 7px rgba(255, 159, 67, 0.4)' : '0 -1px 0 rgba(0,0,0,0.8)',
      }}
    >
      {offLabel}
    </span>
  </button>
);

interface McMonogramProps {
  className?: string;
}

/**
 * Flush pad-printed "MC" monogram (zero 3D emboss/shadow) with a tight dark ink-trap
 * border and satin-silver outline so it reads identically on dark handles and silver bezels.
 */
export const McMonogram: React.FC<McMonogramProps> = ({
  className = 'w-[26px] h-[20px]',
}) => (
  <svg
    viewBox="0 0 26 20"
    aria-hidden="true"
    className={`pointer-events-none select-none overflow-visible ${className}`}
  >
    <text
      x="13"
      y="15.5"
      textAnchor="middle"
      fontFamily="'Plus Jakarta Sans', sans-serif"
      fontWeight="900"
      fontSize="14.5"
      letterSpacing="-0.5"
      fill="none"
      stroke="#1b222d"
      strokeWidth="3.0"
      strokeLinejoin="round"
    >
      MC
    </text>
    <text
      x="13"
      y="15.5"
      textAnchor="middle"
      fontFamily="'Plus Jakarta Sans', sans-serif"
      fontWeight="900"
      fontSize="14.5"
      letterSpacing="-0.5"
      fill="var(--mc-monogram-navy)"
      stroke="#cdd5df"
      strokeWidth="2.2"
      strokeLinejoin="round"
      style={{ paintOrder: 'stroke fill' }}
    >
      MC
    </text>
  </svg>
);

