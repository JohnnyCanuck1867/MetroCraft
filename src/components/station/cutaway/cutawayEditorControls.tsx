import React, { useRef } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { PlatformTier } from '../../../types/game';
import { ConsoleInfoKey } from '../../console/ConsolePrimitives';
import { CutawayMode, MAX_RETAIL_BAYS } from './cutawayTypes';
import { CutawayPopoverId } from './cutawayEditorHeader';

interface CutawayExplodeRailProps {
  explode: number;
  onChangeExplode: (val: number) => void;
}

export const CutawayExplodeRail: React.FC<CutawayExplodeRailProps> = ({
  explode,
  onChangeExplode,
}) => {
  const explodeTrackRef = useRef<HTMLDivElement | null>(null);
  const explodeDraggingRef = useRef<boolean>(false);

  return (
    <div className="fixed right-2 sm:right-3.5 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChangeExplode(1.0)}
        title="Explode spacing (Shift+Scroll) — click to reset to 1.0×"
        className="flex flex-col items-center leading-tight cursor-pointer hover:text-sky-300 transition-colors"
      >
        <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
          Explode
        </span>
        <span className="font-lcd text-[9.5px] font-bold text-sky-300 tabular-nums">
          {explode.toFixed(2)}×
        </span>
      </button>
      <div
        ref={explodeTrackRef}
        role="slider"
        aria-label="Tier explode spacing"
        aria-valuemin={0.45}
        aria-valuemax={1.65}
        aria-valuenow={Number(explode.toFixed(2))}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            onChangeExplode(Math.min(1.65, +(explode + 0.05).toFixed(2)));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            onChangeExplode(Math.max(0.45, +(explode - 0.05).toFixed(2)));
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          explodeDraggingRef.current = true;
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
          onChangeExplode(+(0.45 + frac * (1.65 - 0.45)).toFixed(2));
        }}
        onPointerMove={(e) => {
          if (!explodeDraggingRef.current) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
          onChangeExplode(+(0.45 + frac * (1.65 - 0.45)).toFixed(2));
        }}
        onPointerUp={(e) => {
          explodeDraggingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore if already released
          }
        }}
        onPointerCancel={() => {
          explodeDraggingRef.current = false;
        }}
        className="relative h-[160px] w-10 flex items-center justify-center touch-none cursor-ns-resize select-none"
      >
        <div className="w-2 h-[144px] rounded-full bg-slate-800/90 border border-slate-600/60 overflow-hidden relative">
          <div
            className="absolute inset-x-0 bottom-0 bg-sky-400"
            style={{ height: `${((explode - 0.45) / (1.65 - 0.45)) * 100}%` }}
          />
        </div>
        <div
          className="absolute left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-sky-300 border-2 border-slate-950 shadow-[0_2px_8px_rgba(56,189,248,0.55)] pointer-events-none"
          style={{
            bottom: `calc(${((explode - 0.45) / (1.65 - 0.45)) * 144}px - 2px)`,
          }}
        />
      </div>
    </div>
  );
};

interface CutawayCompassDpadProps {
  camYawRad: number;
  onShiftWorldDir: (dx: number, dy: number) => void;
  onRotateSelectedPlatform: () => void;
}

export const CutawayCompassDpad: React.FC<CutawayCompassDpadProps> = ({
  camYawRad,
  onShiftWorldDir,
  onRotateSelectedPlatform,
}) => {
  const cosY = Math.cos(camYawRad);
  const sinY = Math.sin(camYawRad);
  const padSize = 114;
  const center = padSize / 2;
  const radiusX = 40;
  const radiusY = 34;
  const cardinals = [
    { key: 'N', dx: 0, dy: -1, isNorth: true },
    { key: 'E', dx: 1, dy: 0, isNorth: false },
    { key: 'S', dx: 0, dy: 1, isNorth: false },
    { key: 'W', dx: -1, dy: 0, isNorth: false },
  ] as const;

  return (
    <div
      className="fixed left-2.5 sm:left-4 bottom-[112px] sm:bottom-[92px] z-20"
      style={{ width: padSize, height: padSize }}
    >
      {/* Subtle compass ring backdrop */}
      <div className="pointer-events-none absolute inset-[10px] rounded-full border border-slate-500/30 bg-[#0b121e]/55" />

      {cardinals.map((c) => {
        const rx = c.dx * cosY - c.dy * sinY;
        const ry = c.dx * sinY + c.dy * cosY;
        const left = center + rx * radiusX;
        const top = center + ry * radiusY;
        const arrowDeg = (Math.atan2(ry * 0.72, rx) * 180) / Math.PI + 90;
        return (
          <button
            key={c.key}
            type="button"
            onClick={() => onShiftWorldDir(c.dx, c.dy)}
            aria-label={`Shift ${c.key === 'N' ? 'North' : c.key === 'S' ? 'South' : c.key === 'E' ? 'East' : 'West'}`}
            style={{
              left: `${left}px`,
              top: `${top}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute w-[34px] h-[34px] rounded-full border flex items-center justify-center cursor-pointer transition-colors shadow-md ${
              c.isNorth
                ? 'border-cyan-300/90 bg-[#082c38]/95 hover:bg-[#0d4252] text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.35)]'
                : 'border-slate-500/75 bg-[#1a2230]/92 hover:bg-[#273347] text-slate-100'
            }`}
          >
            <svg
              viewBox="0 0 16 16"
              className="w-3.5 h-3.5"
              style={{ transform: `rotate(${arrowDeg.toFixed(1)}deg)` }}
              aria-hidden="true"
            >
              <polygon
                points="8,2 13,12 8,9.5 3,12"
                fill={c.isNorth ? '#22d3ee' : 'currentColor'}
                stroke={c.isNorth ? '#e0f2fe' : 'none'}
                strokeWidth={c.isNorth ? 0.9 : 0}
              />
            </svg>
          </button>
        );
      })}

      <button
        type="button"
        onClick={onRotateSelectedPlatform}
        aria-label="Rotate platform 90 degrees"
        title="Rotate platform 90° (R)"
        style={{
          left: `${center}px`,
          top: `${center}px`,
          transform: 'translate(-50%, -50%)',
        }}
        className="absolute w-[34px] h-[34px] rounded-full border border-sky-400/70 bg-[#0d2438]/95 hover:bg-[#133654] text-sky-200 cursor-pointer flex items-center justify-center shadow-md"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

interface CutawayBottomDrawerProps {
  activeMode: CutawayMode;
  lrtColor: string;
  subColor: string;
  isSelectedUnconfirmed: boolean;
  activeTierHasShaft: boolean;
  activeTierHasWc: boolean;
  activeTierCanWc: boolean;
  activeEditTier: PlatformTier;
  retailCount: number;
  openPopover: CutawayPopoverId;
  onSetMode: (mode: CutawayMode) => void;
  onAddPlatform: (modeOverride?: CutawayMode) => void;
  onPrimaryAddOrSet: () => void;
  onDeleteSelected: () => void;
  onToggleShaft: () => void;
  onAddCorridor: () => void;
  onToggleWc: (tier: PlatformTier) => void;
  onTogglePopover: (id: Exclude<CutawayPopoverId, null>) => void;
}

export const CutawayBottomDrawer: React.FC<CutawayBottomDrawerProps> = ({
  activeMode,
  lrtColor,
  subColor,
  isSelectedUnconfirmed,
  activeTierHasShaft,
  activeTierHasWc,
  activeTierCanWc,
  activeEditTier,
  retailCount,
  openPopover,
  onSetMode,
  onAddPlatform,
  onPrimaryAddOrSet,
  onDeleteSelected,
  onToggleShaft,
  onAddCorridor,
  onToggleWc,
  onTogglePopover,
}) => (
  <div className="pointer-events-none fixed bottom-0 inset-x-0 z-20 p-1.5 sm:p-2 flex justify-center">
    <div className="pointer-events-auto flex items-stretch gap-1.5 rounded-xl border border-zinc-950/90 bg-gradient-to-b from-[#252c36]/95 to-[#141922]/95 p-1.5 shadow-[0_-6px_24px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.08)] max-w-full">
      {/* Compact LRT / SUB Stack (tap to add when no unconfirmed draft is selected) */}
      <div className="flex flex-col gap-1 shrink-0">
        {(['LRT', 'SUB'] as CutawayMode[]).map((m) => {
          const active = activeMode === m;
          const col = m === 'LRT' ? lrtColor : subColor;
          return (
            <button
              key={m}
              type="button"
              onClick={() => {
                if (isSelectedUnconfirmed) onSetMode(m);
                else onAddPlatform(m);
              }}
              title={
                isSelectedUnconfirmed
                  ? `Switch selected draft to ${m}`
                  : `Add ${m} platform on current tier`
              }
              className="min-w-[48px] min-h-[26px] flex-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: active ? col : '#121822',
                color: active ? '#071018' : col,
                borderColor: active ? '#f8fafc' : col,
              }}
            >
              {isSelectedUnconfirmed ? m : `+${m}`}
            </button>
          );
        })}
      </div>

      {/* Primary +Add / ✓ Place & Del */}
      <div className="flex flex-col gap-1 shrink-0">
        <button
          type="button"
          onClick={onPrimaryAddOrSet}
          className={`min-w-[70px] min-h-[26px] flex-1 px-2 py-0.5 rounded-md text-[10.5px] font-extrabold border cursor-pointer whitespace-nowrap ${
            isSelectedUnconfirmed
              ? 'bg-emerald-500 text-slate-950 border-emerald-200 hover:bg-emerald-400'
              : 'bg-sky-400 text-slate-950 border-sky-200 hover:bg-sky-300'
          }`}
        >
          {isSelectedUnconfirmed ? '✓ Place' : '+ Add'}
        </button>
        <button
          type="button"
          onClick={onDeleteSelected}
          className="min-w-[70px] min-h-[26px] flex-1 px-2 py-0.5 rounded-md text-[10px] font-bold border border-rose-500/45 bg-[#32151a] hover:bg-[#471c24] text-rose-200 inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-2.5 h-2.5" />
          <span>Del</span>
        </button>
      </div>

      {/* Compact Facilities Strip + Inline Layout Rules (i) */}
      <div className="flex items-stretch gap-1 min-w-0">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 min-w-0">
          <button
            type="button"
            onClick={onToggleShaft}
            className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
              activeTierHasShaft
                ? 'bg-blue-500 text-white border-blue-200'
                : 'bg-[#1a2230] text-slate-200 border-slate-700 hover:bg-[#253042]'
            }`}
          >
            Elevator
          </button>
          <button
            type="button"
            onClick={onAddCorridor}
            className="min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border border-emerald-500/45 bg-[#10261f] text-emerald-200 hover:bg-[#16382d] cursor-pointer whitespace-nowrap"
          >
            Corridor
          </button>
          <button
            type="button"
            onClick={() => onToggleWc(activeEditTier)}
            className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
              activeTierHasWc
                ? 'bg-cyan-600 text-white border-cyan-200'
                : activeTierCanWc
                  ? 'bg-[#132630] text-cyan-200 border-cyan-600/50 hover:bg-[#1a3442]'
                  : 'bg-[#161c26] text-slate-500 border-slate-800'
            }`}
          >
            WC
          </button>
          <button
            type="button"
            onClick={() => onTogglePopover('shops')}
            className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
              openPopover === 'shops'
                ? 'bg-amber-500 text-slate-950 border-amber-200'
                : 'bg-[#2a1f10] text-amber-200 border-amber-500/45 hover:bg-[#3a2b14]'
            }`}
          >
            Shop ({retailCount}/{MAX_RETAIL_BAYS})
          </button>
        </div>
        <ConsoleInfoKey
          open={openPopover === 'rules'}
          onClick={() => onTogglePopover('rules')}
          ariaLabel="Layout rules help"
          className="self-center shrink-0 min-w-[26px] min-h-[26px]"
        />
      </div>
    </div>
  </div>
);
