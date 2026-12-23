import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { LcdWell } from './ConsolePrimitives';

export interface ConsoleFaderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  tone?: 'sky' | 'emerald' | 'amber' | 'indigo';
  ariaLabel: string;
  onChange: (value: number) => void;
  className?: string;
}

const FADER_FILL: Record<NonNullable<ConsoleFaderProps['tone']>, string> = {
  sky: 'linear-gradient(90deg, rgba(14,116,144,0.85) 0%, rgba(56,189,248,0.95) 100%)',
  emerald: 'linear-gradient(90deg, rgba(5,150,105,0.85) 0%, rgba(52,211,153,0.95) 100%)',
  amber: 'linear-gradient(90deg, rgba(180,83,9,0.85) 0%, rgba(251,191,36,0.95) 100%)',
  indigo: 'linear-gradient(90deg, rgba(67,56,202,0.85) 0%, rgba(129,140,248,0.95) 100%)',
};

const FADER_NOTCH: Record<NonNullable<ConsoleFaderProps['tone']>, string> = {
  sky: '#38bdf8',
  emerald: '#34d399',
  amber: '#fbbf24',
  indigo: '#818cf8',
};

/**
 * Tactile horizontal mixing-desk style fader with recessed track, engraved tick marks,
 * LED fill bar, and a brushed-metal notched slider cap.
 */
export const ConsoleFader: React.FC<ConsoleFaderProps> = ({
  value,
  min,
  max,
  step = 1,
  tone = 'sky',
  ariaLabel,
  onChange,
  className = '',
}) => {
  const span = Math.max(0.0001, max - min);
  const clamped = Math.max(min, Math.min(max, value));
  const pct = ((clamped - min) / span) * 100;

  return (
    <div className={`relative h-8 flex items-center select-none ${className}`}>
      {/* Engraved background ticks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2.5 top-[2px] flex justify-between"
      >
        {Array.from({ length: 9 }).map((_, i) => (
          <span
            key={i}
            className={`w-[1px] ${i % 4 === 0 ? 'h-2 bg-slate-400/55' : 'h-1.5 bg-slate-500/35'}`}
          />
        ))}
      </div>

      {/* Recessed track slot */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2 h-[7px] rounded-full bg-[#070b0f] border border-zinc-950 shadow-[inset_0_2px_3px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.08)] overflow-hidden"
      >
        <div
          className="h-full rounded-full transition-[width] duration-75 motion-reduce:transition-none"
          style={{ width: `${pct}%`, background: FADER_FILL[tone] }}
        />
      </div>

      {/* Brushed-metal notched fader cap */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[18px] h-[22px] rounded-[4px] border border-zinc-950 border-b-[2px] shadow-[0_2px_4px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.45)] flex items-center justify-center transition-[left] duration-75 motion-reduce:transition-none"
        style={{
          left: `calc(${pct}% * 0.9 + 5%)`,
          background:
            'linear-gradient(180deg, #dce2ea 0%, #9aa4b2 28%, #6d7785 52%, #b0bac7 80%, #8691a0 100%)',
        }}
      >
        <span
          className="w-[2px] h-[12px] rounded-full shadow-[0_0_4px_rgba(0,0,0,0.65)]"
          style={{ backgroundColor: FADER_NOTCH[tone] }}
        />
      </div>

      {/* Accessible native range input overlay */}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="relative z-10 w-full h-full opacity-0 cursor-pointer"
      />
    </div>
  );
};

export interface ConsoleStepperProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  tone?: 'green' | 'amber' | 'neutral';
  valueClassName?: string;
  ariaLabel: string;
  onChange: (next: number) => void;
  className?: string;
}

/**
 * Tactile hardware (− / LCD / +) detent stepper for discrete operational values.
 */
export const ConsoleStepper: React.FC<ConsoleStepperProps> = ({
  value,
  min,
  max,
  step = 1,
  displayValue,
  tone = 'green',
  valueClassName = '',
  ariaLabel,
  onChange,
  className = '',
}) => {
  const canDec = value > min;
  const canInc = value < max;
  const btnClass =
    'w-8 h-8 rounded-md inline-flex items-center justify-center border border-zinc-950 border-b-[2px] text-slate-100 bg-gradient-to-b from-[#303a48] to-[#1e252e] shadow-[0_2px_3px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.16)] active:translate-y-[1px] active:border-b hover:from-[#394556] hover:to-[#242c37] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-all';

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <button
        type="button"
        disabled={!canDec}
        aria-label={`Decrease ${ariaLabel}`}
        onClick={() => onChange(Math.max(min, value - step))}
        className={btnClass}
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <LcdWell
        tone={tone}
        className={`flex-1 min-w-0 h-8 px-1.5 flex items-center justify-center text-xs font-bold tabular-nums ${valueClassName}`}
      >
        {displayValue}
      </LcdWell>
      <button
        type="button"
        disabled={!canInc}
        aria-label={`Increase ${ariaLabel}`}
        onClick={() => onChange(Math.min(max, value + step))}
        className={btnClass}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export interface SpeedometerDialProps {
  speedKmh: number;
  units: 'metric' | 'imperial';
  onChange: (nextKmh: number) => void;
}

const SPEED_DETENTS = [10, 15, 20, 25, 30] as const;

/**
 * Semicircular glass-bezel analog speedometer for Bus Terminal Bay Speed Limit.
 */
export const SpeedometerDial: React.FC<SpeedometerDialProps> = ({
  speedKmh,
  units,
  onChange,
}) => {
  const clamped = Math.max(10, Math.min(30, Math.round(speedKmh / 5) * 5));
  const idx = SPEED_DETENTS.indexOf(clamped as (typeof SPEED_DETENTS)[number]);
  const safeIdx = idx >= 0 ? idx : 1;
  // Sweep from -72 deg (10 km/h) to +72 deg (30 km/h)
  const needleDeg = -72 + (safeIdx / (SPEED_DETENTS.length - 1)) * 144;
  const displayNum = units === 'imperial' ? Math.round(clamped * 0.621371) : clamped;
  const unitLabel = units === 'imperial' ? 'MPH' : 'KM/H';

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-full max-w-[148px] aspect-[1.45/1] rounded-t-full rounded-b-xl bg-gradient-to-b from-[#3d4654] via-[#1c222b] to-[#11151b] p-[4px] border border-zinc-950 shadow-[0_3px_8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.22)]">
        <div className="relative w-full h-full rounded-t-full rounded-b-lg bg-[#090e12] border border-zinc-950 overflow-hidden shadow-[inset_0_4px_10px_rgba(0,0,0,0.92)]">
          <svg viewBox="0 0 120 82" className="w-full h-full">
            {/* Background arc tracks */}
            <path
              d="M 16 66 A 46 46 0 0 1 104 66"
              fill="none"
              stroke="#1f2937"
              strokeWidth="6"
              strokeLinecap="round"
            />
            {/* Normal green band (10–20) */}
            <path
              d="M 16 66 A 46 46 0 0 1 60 20"
              fill="none"
              stroke="#22c55e"
              strokeOpacity="0.65"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Amber band (20–25) */}
            <path
              d="M 60 20 A 46 46 0 0 1 92 34"
              fill="none"
              stroke="#f59e0b"
              strokeOpacity="0.75"
              strokeWidth="4"
            />
            {/* Red upper band (25–30) */}
            <path
              d="M 92 34 A 46 46 0 0 1 104 66"
              fill="none"
              stroke="#ef4444"
              strokeOpacity="0.82"
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Tappable detent ticks & labels */}
            {SPEED_DETENTS.map((det, i) => {
              const deg = -72 + (i / (SPEED_DETENTS.length - 1)) * 144;
              const rad = ((deg - 90) * Math.PI) / 180;
              const x1 = 60 + Math.cos(rad) * 39;
              const y1 = 68 + Math.sin(rad) * 39;
              const x2 = 60 + Math.cos(rad) * 49;
              const y2 = 68 + Math.sin(rad) * 49;
              const tx = 60 + Math.cos(rad) * 29;
              const ty = 68 + Math.sin(rad) * 29;
              const label = units === 'imperial' ? Math.round(det * 0.621371) : det;
              const active = det === clamped;
              return (
                <g
                  key={det}
                  onClick={() => onChange(det)}
                  className="cursor-pointer"
                >
                  <circle cx={x1} cy={y1} r="10" fill="transparent" />
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={active ? '#fef08a' : '#cbd5e1'}
                    strokeWidth={active ? '2.4' : '1.4'}
                    strokeLinecap="round"
                  />
                  <text
                    x={tx}
                    y={ty + 2.5}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="700"
                    fill={active ? '#fef08a' : '#94a3b8'}
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* Pivoting needle */}
            <g
              style={{
                transform: `rotate(${needleDeg}deg)`,
                transformOrigin: '60px 68px',
                transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <polygon points="58.4,68 60,21 61.6,68" fill="#fb7185" />
              <line x1="60" y1="68" x2="60" y2="22" stroke="#ffedd5" strokeWidth="0.6" strokeOpacity="0.65" />
            </g>

            {/* Hub cap */}
            <circle cx="60" cy="68" r="6.5" fill="#475569" stroke="#090e12" strokeWidth="1.5" />
            <circle cx="60" cy="68" r="2.6" fill="#cbd5e1" />

            {/* Subtle glass sheen */}
            <path
              d="M 19 42 Q 58 14 97 34"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Compact detent stepper below dial */}
      <ConsoleStepper
        value={clamped}
        min={10}
        max={30}
        step={5}
        displayValue={`${displayNum} ${unitLabel}`}
        tone={clamped >= 25 ? 'amber' : 'green'}
        ariaLabel="Bus Terminal Speed Limit"
        onChange={onChange}
        className="w-full max-w-[148px]"
      />
    </div>
  );
};

export interface PressureGaugeDialProps {
  crowdingPct: number;
}

/**
 * Read-only industrial circular analog pressure gauge for System Crowding Index.
 */
export const PressureGaugeDial: React.FC<PressureGaugeDialProps> = ({ crowdingPct }) => {
  const maxScale = 140;
  const clamped = Math.max(0, Math.min(maxScale, crowdingPct));
  // Sweep from -128 deg (0%) to +128 deg (140%)
  const needleDeg = -128 + (clamped / maxScale) * 256;
  const lcdTone: 'green' | 'amber' | 'red' =
    crowdingPct > 100 ? 'red' : crowdingPct > 85 ? 'amber' : 'green';

  const polar = (val: number, r: number) => {
    const deg = -128 + (val / maxScale) * 256;
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: 60 + Math.cos(rad) * r, y: 58 + Math.sin(rad) * r };
  };

  const arcPath = (vStart: number, vEnd: number, r: number) => {
    const s = polar(vStart, r);
    const e = polar(vEnd, r);
    const spanDeg = ((vEnd - vStart) / maxScale) * 256;
    const largeArc = spanDeg > 180 ? 1 : 0;
    return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
  };

  const majorTicks = [0, 35, 70, 100, 140];

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-[112px] h-[112px] rounded-full bg-gradient-to-b from-[#64748b] via-[#27313f] to-[#0f141a] p-[5px] border border-zinc-950 shadow-[0_4px_10px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.28)]">
        {/* Corner bezel rivets */}
        <span className="absolute top-[6px] left-[50%] -translate-x-1/2 w-1 h-1 rounded-full bg-slate-300/55" />
        <span className="absolute bottom-[6px] left-[50%] -translate-x-1/2 w-1 h-1 rounded-full bg-slate-300/35" />

        <div className="relative w-full h-full rounded-full bg-[#090d11] border border-zinc-950 overflow-hidden shadow-[inset_0_4px_10px_rgba(0,0,0,0.95)]">
          <svg viewBox="0 0 120 120" className="w-full h-full">
            {/* Pressure bands */}
            <path d={arcPath(0, 85, 43)} fill="none" stroke="#22c55e" strokeWidth="5.5" strokeOpacity="0.72" />
            <path d={arcPath(85, 100, 43)} fill="none" stroke="#f59e0b" strokeWidth="5.5" strokeOpacity="0.85" />
            <path d={arcPath(100, 140, 43)} fill="none" stroke="#ef4444" strokeWidth="5.5" strokeOpacity="0.88" />

            {/* Minor ticks */}
            {Array.from({ length: 15 }).map((_, i) => {
              const v = i * 10;
              const p1 = polar(v, 36.5);
              const p2 = polar(v, 40.5);
              return (
                <line
                  key={`mn-${v}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />
              );
            })}

            {/* Major ticks & numerals */}
            {majorTicks.map((v) => {
              const p1 = polar(v, 34);
              const p2 = polar(v, 45);
              const lbl = polar(v, 27);
              return (
                <g key={`mj-${v}`}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="#e2e8f0"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <text
                    x={lbl.x}
                    y={lbl.y + 2.5}
                    textAnchor="middle"
                    fontSize="7"
                    fontWeight="700"
                    fill="#cbd5e1"
                  >
                    {v}
                  </text>
                </g>
              );
            })}

            {/* Tiny PSI/LOAD label */}
            <text
              x="60"
              y="47"
              textAnchor="middle"
              fontSize="6"
              fontWeight="800"
              letterSpacing="0.8"
              fill="#64748b"
            >
              LOAD %
            </text>

            {/* Pivoting needle */}
            <g
              style={{
                transform: `rotate(${needleDeg}deg)`,
                transformOrigin: '60px 58px',
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <polygon points="58.5,64 60,18 61.5,64" fill={lcdTone === 'red' ? '#f87171' : lcdTone === 'amber' ? '#fbbf24' : '#e2e8f0'} />
            </g>

            {/* Center hub */}
            <circle cx="60" cy="58" r="5.5" fill="#475569" stroke="#090e12" strokeWidth="1.4" />
            <circle cx="60" cy="58" r="2.2" fill="#cbd5e1" />

            {/* Subtle glass glare */}
            <path
              d="M 24 38 A 40 40 0 0 1 78 19"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>

          {/* Inset LCD numeric readout tucked cleanly at bottom of gauge face */}
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[11px]">
            <LcdWell tone={lcdTone} className="px-2 py-0.5 text-[10.5px] font-bold leading-none tabular-nums">
              {crowdingPct}%
            </LcdWell>
          </div>
        </div>
      </div>

      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {crowdingPct > 100 ? 'Overloaded' : crowdingPct > 85 ? 'Near Capacity' : 'Nominal'}
      </span>
    </div>
  );
};
