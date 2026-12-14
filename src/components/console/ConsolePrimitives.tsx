import React from 'react';
import { Dice5, Info } from 'lucide-react';
import { GUNMETAL_PLATE_BG } from './consoleTokens';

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
        onClick={onClick}
        aria-label={ariaLabel ?? label}
        aria-pressed={lit}
        className={`group min-h-[44px] inline-flex items-center justify-center cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${className}`}
      >
        <span
          className={`${pillClasses} group-active:translate-y-[1px]`}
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
  className?: string;
}

export const LcdPill: React.FC<LcdPillProps> = ({
  children,
  onRandomize,
  randomizeAriaLabel = 'Randomize',
  randomizeTitle,
  className = '',
}) => {
  return (
    <div
      className={`flex items-stretch rounded-xl overflow-hidden border-2 border-zinc-900 bg-[#0b1410] shadow-[inset_0_3px_8px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.36)] transition-all duration-150 motion-reduce:transition-none focus-within:bg-[#0f2119] focus-within:border-emerald-400/75 focus-within:shadow-[inset_0_0_16px_rgba(125,255,155,0.28),0_0_12px_rgba(125,255,155,0.26)] ${className}`}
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
            onClick={onRandomize}
            aria-label={randomizeAriaLabel}
            title={randomizeTitle ?? randomizeAriaLabel}
            className="w-[44px] min-h-[44px] shrink-0 flex items-center justify-center transition-all duration-100 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300 active:brightness-90 active:shadow-[inset_0_2px_5px_rgba(0,0,0,0.55)]"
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

