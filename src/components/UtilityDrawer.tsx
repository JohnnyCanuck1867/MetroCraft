import React, { useEffect, useRef, useState } from 'react';
import { ElevationKey, GameState, OverlayMode } from '../types/game';
import { getAvgDailyRiders } from '../utils/format';
import { AnalyticsIcon } from './Icons';
import { MapKeyGrid } from './LegendBox';
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
} from 'lucide-react';
import { ConsolePlate, HardSwitchKey, LcdWell, RockerSwitch } from './console/ConsolePrimitives';
import { formatSpeedFactor, SpeedDrum } from './console/SpeedDrum';
import { ENGRAVED_ON_GUNMETAL_STYLE, FROST_LIT_BG } from './console/consoleTokens';

interface UtilityDrawerProps {
  gameState: GameState;
  simSpeed: number;
  onSetSimSpeed: (speed: number) => void;
  activeElevationView: ElevationKey;
  onSetElevationView: (elev: ElevationKey) => void;
  overlayMode: OverlayMode;
  onSetOverlayMode: (mode: OverlayMode) => void;
  showNeighbourhoods: boolean;
  onToggleNeighbourhoods: () => void;
  showFareZones?: boolean;
  onToggleFareZones?: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  topOffsetPx: number;
  showAllStops: boolean;
  onToggleShowAllStops: () => void;
  showStreetLabels: boolean;
  onToggleStreetLabels: () => void;
  showRouteIdeas?: boolean;
  hasPinnedRouteIdea?: boolean;
  onToggleRouteIdeas?: () => void;
  inline?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (next: boolean) => void;
}

type ActiveUtilitySection = 'zoom' | 'speed' | 'layers' | 'analytics' | 'legend' | null;

type SpecificElevationKey = Exclude<ElevationKey, 'all'>;

const WHEEL_LEVELS: { key: SpecificElevationKey; wheelLabel: string; lcdLabel: string }[] = [
  { key: '1', wheelLabel: '+1', lcdLabel: 'Elevated' },
  { key: '0', wheelLabel: '0', lcdLabel: 'Surface' },
  { key: '-1', wheelLabel: '-1', lcdLabel: 'Shallow' },
  { key: '-2', wheelLabel: '-2', lcdLabel: 'Medium' },
  { key: '-3', wheelLabel: '-3', lcdLabel: 'Deep' },
];

const CURRENTLY_SHOWING_LABEL: Record<ElevationKey, string> = {
  all: 'All',
  '1': 'Elevated',
  '0': 'Surface',
  '-1': 'Shallow',
  '-2': 'Medium',
  '-3': 'Deep',
};

const WHEEL_STEP_PX = 28;

function triggerDrumHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(10);
  }
}

interface ElevationDrumProps {
  selectedLevel: SpecificElevationKey;
  allLevelsActive: boolean;
  onSelectLevel: (level: SpecificElevationKey) => void;
}

const ElevationDrum: React.FC<ElevationDrumProps> = ({
  selectedLevel,
  allLevelsActive,
  onSelectLevel,
}) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const selectedIdx = Math.max(
    0,
    WHEEL_LEVELS.findIndex((lvl) => lvl.key === selectedLevel),
  );
  const [dragDeltaIdx, setDragDeltaIdx] = useState(0);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startIdx: number;
    moved: boolean;
    lastSteppedIdx: number;
  } | null>(null);

  const clampedFloatIdx = Math.max(
    0,
    Math.min(WHEEL_LEVELS.length - 1, selectedIdx + dragDeltaIdx),
  );

  // Use non-passive wheel listener so rolling the drum does not zoom/scroll behind it
  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;
  const onSelectRef = useRef(onSelectLevel);
  onSelectRef.current = onSelectLevel;

  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (Math.abs(e.deltaY) < 4) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.max(
        0,
        Math.min(WHEEL_LEVELS.length - 1, selectedIdxRef.current + dir),
      );
      if (nextIdx !== selectedIdxRef.current || allLevelsActive) {
        triggerDrumHaptic();
        onSelectRef.current(WHEEL_LEVELS[nextIdx].key);
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [allLevelsActive]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startIdx: selectedIdx,
      moved: false,
      lastSteppedIdx: selectedIdx,
    };
    setDragDeltaIdx(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) >= 5) drag.moved = true;
    const rawDelta = -dy / WHEEL_STEP_PX;
    const minDelta = -drag.startIdx;
    const maxDelta = WHEEL_LEVELS.length - 1 - drag.startIdx;
    const boundedDelta = Math.max(minDelta, Math.min(maxDelta, rawDelta));
    setDragDeltaIdx(boundedDelta);

    const nearest = Math.max(
      0,
      Math.min(WHEEL_LEVELS.length - 1, Math.round(drag.startIdx + boundedDelta)),
    );
    if (nearest !== drag.lastSteppedIdx) {
      drag.lastSteppedIdx = nearest;
      triggerDrumHaptic();
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (cancelled) {
      setDragDeltaIdx(0);
      return;
    }

    if (!drag.moved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = e.clientY - rect.top - rect.height / 2;
      let targetIdx = drag.startIdx;
      if (relY < -18) targetIdx = Math.max(0, drag.startIdx - 1);
      else if (relY > 18) targetIdx = Math.min(WHEEL_LEVELS.length - 1, drag.startIdx + 1);
      setDragDeltaIdx(0);
      triggerDrumHaptic();
      onSelectLevel(WHEEL_LEVELS[targetIdx].key);
      return;
    }

    const dy = e.clientY - drag.startY;
    const finalDeltaIdx = Math.max(
      -drag.startIdx,
      Math.min(WHEEL_LEVELS.length - 1 - drag.startIdx, -dy / WHEEL_STEP_PX),
    );
    const finalIdx = Math.max(
      0,
      Math.min(WHEEL_LEVELS.length - 1, Math.round(drag.startIdx + finalDeltaIdx)),
    );
    setDragDeltaIdx(0);
    onSelectLevel(WHEEL_LEVELS[finalIdx].key);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = Math.max(0, selectedIdx - 1);
      onSelectLevel(WHEEL_LEVELS[next].key);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = Math.min(WHEEL_LEVELS.length - 1, selectedIdx + 1);
      onSelectLevel(WHEEL_LEVELS[next].key);
    }
  };

  const triangleLit = !allLevelsActive;

  return (
    <div className="flex items-center shrink-0 select-none">
      {/* Side Indicator Triangle (Dark when Show All Levels ON, Amber Lamp Lit when Single Level Active) */}
      <div className="relative z-10 -mr-[4px] flex items-center justify-center pointer-events-none">
        <svg
          width="14"
          height="18"
          viewBox="0 0 14 18"
          aria-hidden="true"
          style={{
            filter: triangleLit
              ? 'drop-shadow(0 0 6px rgba(255, 209, 26, 0.8))'
              : 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85))',
          }}
        >
          <defs>
            <linearGradient id="mcDrumTriLit" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffe566" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
            <linearGradient id="mcDrumTriDark" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#323a46" />
              <stop offset="100%" stopColor="#1b2028" />
            </linearGradient>
          </defs>
          <polygon
            points="1.5,2 12.5,9 1.5,16"
            fill={triangleLit ? 'url(#mcDrumTriLit)' : 'url(#mcDrumTriDark)'}
            stroke={triangleLit ? '#78350f' : '#090c10'}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Recessed Bezel Housing + 3D Cylindrical Ivory Wheel */}
      <div
        ref={wheelRef}
        role="slider"
        tabIndex={0}
        aria-label="Elevation level scroll wheel"
        aria-valuemin={-3}
        aria-valuemax={1}
        aria-valuenow={Number(WHEEL_LEVELS[selectedIdx].key)}
        aria-valuetext={WHEEL_LEVELS[selectedIdx].lcdLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointerDrag(e, false)}
        onPointerCancel={(e) => finishPointerDrag(e, true)}
        onKeyDown={handleKeyDown}
        className="relative w-[46px] h-[106px] rounded-xl p-[2.5px] bg-[#090d12] border border-zinc-950 shadow-[inset_0_3px_8px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.12)] touch-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
      >
        <div
          className="relative w-full h-full rounded-[9px] overflow-hidden border border-zinc-950/90"
          style={{
            background:
              'linear-gradient(180deg, #4b525e 0%, #8e96a3 14%, #d7dadf 32%, #faf9f5 50%, #d7dadf 68%, #8e96a3 86%, #4b525e 100%)',
          }}
        >
          {/* Left-Right Cylindrical Barrel Rim Shading */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              background:
                'linear-gradient(90deg, rgba(0,0,0,0.34) 0%, rgba(255,255,255,0.18) 24%, rgba(255,255,255,0.28) 50%, rgba(0,0,0,0.12) 82%, rgba(0,0,0,0.38) 100%)',
            }}
          />

          {/* Rolling Drum Numerals & Horizontal Detent Ribs */}
          {WHEEL_LEVELS.map((lvl, idx) => {
            const offsetSteps = idx - clampedFloatIdx;
            const absDist = Math.abs(offsetSteps);
            const yPx = offsetSteps * WHEEL_STEP_PX;
            const scaleY = Math.max(0.64, 1 - absDist * 0.17);
            const scaleX = Math.max(0.88, 1 - absDist * 0.05);
            const opacity = absDist > 2.05 ? 0 : Math.max(0.22, 1 - absDist * 0.34);

            return (
              <div
                key={lvl.key}
                className="pointer-events-none absolute left-0 right-0 top-1/2 flex items-center justify-center border-y border-zinc-500/20"
                style={{
                  height: `${WHEEL_STEP_PX}px`,
                  transform: `translateY(calc(-50% + ${yPx}px)) scale(${scaleX}, ${scaleY})`,
                  opacity,
                  transition:
                    dragStateRef.current === null
                      ? 'transform 130ms cubic-bezier(0.22, 1, 0.36, 1), opacity 130ms ease'
                      : 'none',
                }}
              >
                <span className="font-lcd text-[14px] font-extrabold text-zinc-950 tracking-tight">
                  {lvl.wheelLabel}
                </span>
              </div>
            );
          })}

          {/* Subtle Center Alignment Band Framing */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[28px] z-20 border-y border-zinc-900/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]"
          />

          {/* Deep Cylindrical Top & Bottom Lip Curvature Shadows */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                'linear-gradient(180deg, rgba(10,14,20,0.72) 0%, rgba(10,14,20,0.18) 18%, rgba(0,0,0,0) 36%, rgba(0,0,0,0) 64%, rgba(10,14,20,0.18) 82%, rgba(10,14,20,0.75) 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

const OVERLAY_OPTIONS: { key: OverlayMode; label: string; desc: string }[] = [
  { key: 'none', label: 'Off', desc: 'Standard map' },
  { key: 'demand', label: 'Demand', desc: 'Trip hotspots' },
  { key: 'congestion', label: 'Traffic', desc: 'Road bottlenecks' },
  { key: 'tod', label: 'TOD', desc: 'Upzoning index' },
];

const BoxedKeyIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.2" y="3.2" width="15.6" height="13.6" rx="2.6" />
    <circle cx="7.4" cy="10" r="2.1" />
    <path d="M9.5 10h5.3M13.2 10v1.9M14.8 10v1.4" />
  </svg>
);

const TEAL_RUBBER_BG =
  'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)';

export const UtilityDrawer: React.FC<UtilityDrawerProps> = ({
  gameState,
  simSpeed,
  onSetSimSpeed,
  activeElevationView,
  onSetElevationView,
  overlayMode,
  onSetOverlayMode,
  showNeighbourhoods,
  onToggleNeighbourhoods,
  showFareZones = false,
  onToggleFareZones,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  topOffsetPx,
  showAllStops,
  onToggleShowAllStops,
  showStreetLabels,
  onToggleStreetLabels,
  showRouteIdeas = false,
  hasPinnedRouteIdea = false,
  onToggleRouteIdeas,
  inline = false,
  collapsed: controlledCollapsed,
  onCollapsedChange,
}) => {
  const [openSection, setOpenSection] = useState<ActiveUtilitySection>(null);
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(false);
  const isCollapseControlled = controlledCollapsed !== undefined;
  const isCollapsed = isCollapseControlled ? controlledCollapsed : internalCollapsed;
  const setCollapsed = (next: boolean) => {
    if (next) setOpenSection(null);
    if (!isCollapseControlled) setInternalCollapsed(next);
    onCollapsedChange?.(next);
  };
  useEffect(() => {
    if (isCollapsed && openSection !== null) setOpenSection(null);
  }, [isCollapsed, openSection]);
  const [lastInspectedLevel, setLastInspectedLevel] = useState<SpecificElevationKey>(
    activeElevationView === 'all' ? '0' : activeElevationView,
  );
  const [dialSpeed, setDialSpeed] = useState<number>(simSpeed > 0 ? simSpeed : 1);
  const [previewSpeed, setPreviewSpeed] = useState<number | null>(null);

  useEffect(() => {
    if (activeElevationView !== 'all') {
      setLastInspectedLevel(activeElevationView);
    }
  }, [activeElevationView]);

  useEffect(() => {
    if (simSpeed > 0) {
      setDialSpeed(simSpeed);
    }
  }, [simSpeed]);

  const handleDrumSpeedSelect = (nextSpeed: number) => {
    setPreviewSpeed(null);
    setDialSpeed(nextSpeed);
    onSetSimSpeed(nextSpeed);
  };

  const handleResumeFromSpeedDeck = () => {
    if (simSpeed > 0) return;
    const targetSpeed = dialSpeed > 0 ? dialSpeed : 1;
    setPreviewSpeed(null);
    setDialSpeed(targetSpeed);
    onSetSimSpeed(targetSpeed);
  };

  const shownLcdSpeed = previewSpeed ?? simSpeed;
  const shownLcdLabel = formatSpeedFactor(shownLcdSpeed);

  const toggleSection = (sec: ActiveUtilitySection) => {
    setOpenSection((prev) => (prev === sec ? null : sec));
  };

  const modeShare = gameState.totalPotentialTrips
    ? ((gameState.dailyRidership / Math.max(1, gameState.totalPotentialTrips)) * 100).toFixed(1)
    : '0.0';
  const totalVehicles = gameState.depots.reduce((acc, d) => acc + d.vehicles.length, 0);
  const avgDailyRiders = getAvgDailyRiders(gameState);

  const keyStyle = (lit: boolean, amber = false): React.CSSProperties =>
    lit
      ? { background: FROST_LIT_BG, color: 'var(--mc-frost-lit-text)' }
      : amber
        ? {
            background: 'linear-gradient(180deg, #ea580c 0%, #c2410c 100%)',
            color: '#fff7ed',
          }
        : { background: TEAL_RUBBER_BG, color: 'var(--mc-teal-legend-dim)' };

  const keyClass = (lit: boolean, amber = false) =>
    `w-[34px] h-[34px] rounded-lg flex items-center justify-center transition-all duration-100 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
      lit
        ? 'translate-y-[1px] border border-sky-200/80 border-b border-b-sky-900 shadow-[inset_0_1px_4px_rgba(9,27,46,0.38),0_0_8px_rgba(137,201,248,0.32)]'
        : amber
          ? 'border border-orange-300/60 border-b-[2px] border-b-orange-950 shadow-[0_1px_3px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.22)] active:translate-y-[1px]'
          : 'border border-[#3d8b91]/40 border-b-[2px] border-b-[#12373b] shadow-[0_2px_3px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.18)] active:translate-y-[1px] active:brightness-90'
    }`;

  const layersActive =
    openSection === 'layers' ||
    activeElevationView !== 'all' ||
    showAllStops ||
    !showStreetLabels;
  const hasFareZonesModel =
    gameState.activeFareModel === 'london' || gameState.activeFareModel === 'zurich';
  const analyticsActive =
    openSection === 'analytics' ||
    overlayMode !== 'none' ||
    showNeighbourhoods ||
    showRouteIdeas ||
    hasPinnedRouteIdea ||
    (hasFareZonesModel && showFareZones);

  return (
    <div
      style={inline ? undefined : { top: `${Math.max(54, topOffsetPx)}px` }}
      className={
        inline
          ? 'relative shrink-0 ml-auto flex flex-col items-end gap-1.5 pointer-events-none'
          : 'fixed right-2 sm:right-4 z-25 flex flex-col items-end gap-1.5 transition-[top] duration-150 pointer-events-none'
      }
    >
      {/* Collapsible Horizontal 5-Key Tier 1 Silver Utility Console */}
      <ConsolePlate
        surface="silver"
        className="pointer-events-auto flex flex-row items-center gap-1 p-1 rounded-xl"
      >
        <button
          type="button"
          onClick={() => setCollapsed(!isCollapsed)}
          title={isCollapsed ? 'Expand Map Tools' : 'Collapse Map Tools'}
          aria-label={isCollapsed ? 'Expand Map Tools' : 'Collapse Map Tools'}
          className="h-[34px] px-1 rounded-lg flex items-center justify-center gap-0.5 text-zinc-900 hover:bg-black/10 active:bg-black/15 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
        >
          {isCollapsed ? (
            <>
              <ChevronLeft className="w-3.5 h-3.5" />
              <Layers className="w-3.5 h-3.5" />
            </>
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>

        {!isCollapsed && (
          <>
            <button
              type="button"
              onClick={() => toggleSection('zoom')}
              title="Zoom Controls"
              aria-label="Zoom Controls"
              className={keyClass(openSection === 'zoom')}
              style={keyStyle(openSection === 'zoom')}
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => toggleSection('speed')}
              title={`Simulation Speed (${simSpeed === 0 ? 'Paused' : `${simSpeed}x`})`}
              aria-label="Simulation Speed"
              className={keyClass(openSection === 'speed', openSection !== 'speed' && simSpeed === 0)}
              style={keyStyle(openSection === 'speed', openSection !== 'speed' && simSpeed === 0)}
            >
              {simSpeed === 0 ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => toggleSection('layers')}
              title="Map Layers & Elevation"
              aria-label="Map Layers"
              className={keyClass(layersActive)}
              style={keyStyle(layersActive)}
            >
              <Layers className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => toggleSection('analytics')}
              title="Analytics & Map Overlays"
              aria-label="Analytics & Map Overlays"
              className={keyClass(openSection === 'analytics', openSection !== 'analytics' && analyticsActive)}
              style={keyStyle(openSection === 'analytics', openSection !== 'analytics' && analyticsActive)}
            >
              <AnalyticsIcon className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => toggleSection('legend')}
              title="Map Key"
              aria-label="Map Key"
              className={keyClass(openSection === 'legend')}
              style={keyStyle(openSection === 'legend')}
            >
              <BoxedKeyIcon className="w-4 h-4" />
            </button>
          </>
        )}
      </ConsolePlate>

      {/* Downward Opaque Gunmetal Popover Sub-Controls */}
      {openSection === 'zoom' && (
        <ConsolePlate className="pointer-events-auto flex items-center gap-1 p-1.5">
          <HardSwitchKey
            tone="dark"
            onClick={onZoomOut}
            className="min-w-[44px] min-h-[44px] px-0"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <Minus className="w-4 h-4" />
          </HardSwitchKey>
          <HardSwitchKey
            active
            tone="frost"
            onClick={onResetZoom}
            className="min-w-[52px] min-h-[44px] px-2 font-lcd"
            title="Reset Zoom 1:1"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>1:1</span>
          </HardSwitchKey>
          <HardSwitchKey
            tone="dark"
            onClick={onZoomIn}
            className="min-w-[44px] min-h-[44px] px-0"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <Plus className="w-4 h-4" />
          </HardSwitchKey>
        </ConsolePlate>
      )}

      {openSection === 'speed' && (
        <ConsolePlate className="pointer-events-auto self-start p-2.5 w-[178px] max-w-[calc(100vw-1rem)]">
          <SpeedDrum
            dialSpeed={dialSpeed}
            isRunning={simSpeed > 0}
            onSelectSpeed={handleDrumSpeedSelect}
            onPreviewSpeed={setPreviewSpeed}
          />

          <div
            aria-hidden="true"
            className="my-1.5 border-t border-zinc-950/90 shadow-[0_1px_0_rgba(255,255,255,0.09)]"
          />

          <div className="grid grid-cols-3 gap-1.5 h-[48px] items-stretch">
            <HardSwitchKey
              compact
              tone="cherry"
              active={simSpeed === 0}
              onClick={() => {
                setPreviewSpeed(null);
                onSetSimSpeed(0);
              }}
              className="w-full h-full min-h-0 px-0 py-0"
              title="Pause Simulation"
              aria-label="Pause Simulation"
            >
              <Pause className="w-4 h-4" fill="currentColor" strokeWidth={2.2} />
            </HardSwitchKey>

            <div className="flex flex-col gap-[3px] h-full min-w-0">
              <LcdWell
                tone={shownLcdSpeed === 0 ? 'amber' : 'green'}
                className="flex-1 min-h-[22px] px-1 flex items-center justify-center rounded-[5px] leading-none"
                aria-label={
                  shownLcdSpeed === 0 ? 'Speed readout: Paused' : `Speed readout: ${shownLcdLabel}x`
                }
              >
                {shownLcdSpeed === 0 ? (
                  <Pause className="w-3 h-3" fill="currentColor" strokeWidth={2.4} />
                ) : (
                  <span
                    className={`inline-flex items-baseline gap-[1px] font-bold tracking-tight ${
                      shownLcdLabel.length >= 4 ? 'text-[10px]' : 'text-[11.5px]'
                    }`}
                  >
                    <span>{shownLcdLabel}</span>
                    <span className="text-[8.5px] opacity-85">×</span>
                  </span>
                )}
              </LcdWell>

              <HardSwitchKey
                compact
                tone="frost"
                active={simSpeed === 1}
                onClick={() => handleDrumSpeedSelect(1)}
                className="w-full h-[22px] min-h-[22px] px-0 py-0 rounded-[5px] font-lcd text-[11px] font-extrabold leading-none"
                title="1x Normal Speed"
                aria-label="Set 1x Normal Speed"
              >
                1×
              </HardSwitchKey>
            </div>

            <HardSwitchKey
              compact
              tone="emerald"
              active={simSpeed > 0}
              onClick={handleResumeFromSpeedDeck}
              className="w-full h-full min-h-0 px-0 py-0"
              title={
                simSpeed > 0
                  ? 'Simulation Running'
                  : `Resume at ${dialSpeed > 0 ? `${formatSpeedFactor(dialSpeed)}x` : '1x'}`
              }
              aria-label={
                simSpeed > 0
                  ? 'Simulation Running'
                  : `Resume Simulation at ${dialSpeed > 0 ? `${formatSpeedFactor(dialSpeed)}x` : '1x'}`
              }
            >
              <Play className="w-4 h-4 translate-x-[0.5px]" fill="currentColor" strokeWidth={2} />
            </HardSwitchKey>
          </div>
        </ConsolePlate>
      )}

      {openSection === 'layers' && (
        <ConsolePlate className="pointer-events-auto p-2.5 w-[212px] max-w-[calc(100vw-1rem)]">
          {/* Top Cluster: 3D Wheel nudged up beside compact Cherry Buttons & Rocker */}
          <div className="flex items-start gap-2">
            <div className="pt-0.5 flex items-center justify-center shrink-0">
              <ElevationDrum
                selectedLevel={activeElevationView === 'all' ? lastInspectedLevel : activeElevationView}
                allLevelsActive={activeElevationView === 'all'}
                onSelectLevel={(lvl) => {
                  setLastInspectedLevel(lvl);
                  onSetElevationView(lvl);
                }}
              />
            </div>

            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <HardSwitchKey
                compact
                tone="cherry"
                active={activeElevationView === 'all'}
                onClick={() =>
                  onSetElevationView(
                    activeElevationView === 'all' ? lastInspectedLevel : 'all',
                  )
                }
                className="w-full min-h-[30px] px-1.5 py-0.5 text-[10.5px] font-extrabold tracking-tight whitespace-nowrap"
              >
                Show All Levels
              </HardSwitchKey>

              <HardSwitchKey
                compact
                tone="cherry"
                active={showAllStops}
                onClick={onToggleShowAllStops}
                className="w-full min-h-[30px] px-1.5 py-0.5 text-[10.5px] font-extrabold tracking-tight whitespace-nowrap"
              >
                Show All Stops
              </HardSwitchKey>

              <div className="flex flex-col items-center pt-0.5">
                <span
                  className="text-[9px] font-bold uppercase tracking-wider leading-none"
                  style={ENGRAVED_ON_GUNMETAL_STYLE}
                >
                  Street Names
                </span>
                <RockerSwitch
                  compact
                  checked={showStreetLabels}
                  onToggle={onToggleStreetLabels}
                  ariaLabel="Toggle Street Names"
                />
              </div>
            </div>
          </div>

          {/* Bottom Strip: Two-line right-justified NOW SHOWING beside narrowed LCD */}
          <div className="mt-1.5 pt-2 border-t border-zinc-950/75 flex items-center gap-2">
            <div
              className="w-[54px] shrink-0 text-right text-[9px] font-extrabold uppercase tracking-wider leading-[1.12]"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              <div>Now</div>
              <div>Showing</div>
            </div>
            <LcdWell
              tone="green"
              className="flex-1 min-w-0 py-1 px-2 text-center text-[12px] font-extrabold tracking-wide uppercase"
            >
              {CURRENTLY_SHOWING_LABEL[activeElevationView]}
            </LcdWell>
          </div>
        </ConsolePlate>
      )}

      {openSection === 'analytics' && (
        <ConsolePlate className="pointer-events-auto p-2.5 space-y-2.5 w-[250px]">
          <div className="grid grid-cols-2 gap-1.5 tabular-nums">
            <LcdWell tone="neutral" className="p-2">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                Daily Riders
              </div>
              <div className="text-xs font-extrabold text-[#fff1d0]">
                {gameState.dailyRidership.toLocaleString()}
              </div>
              <div className="text-[9px] font-sans font-semibold text-[#9bc9ec]">
                {modeShare}% Share
              </div>
            </LcdWell>
            <LcdWell tone="green" className="p-2">
              <div className="text-[9px] font-sans font-bold uppercase text-slate-400">
                30d Avg / Fleet
              </div>
              <div className="text-xs font-extrabold">{avgDailyRiders.toLocaleString()}</div>
              <div className="text-[9px] font-sans text-slate-400">
                {gameState.activeVehicles.length}/{totalVehicles} active
              </div>
            </LcdWell>
          </div>

          <div>
            <div
              className="text-[10px] font-bold uppercase tracking-wider mb-1"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Diagnostic Layer
            </div>
            <div className="grid grid-cols-2 gap-1">
              {OVERLAY_OPTIONS.map((ov) => (
                <HardSwitchKey
                  key={ov.key}
                  compact
                  active={overlayMode === ov.key}
                  tone={ov.key === 'none' ? 'frost' : 'amber'}
                  onClick={() => onSetOverlayMode(ov.key)}
                  className="flex-col items-start text-left py-1.5"
                >
                  <div className="text-[11px] font-bold leading-tight">{ov.label}</div>
                  <div className="text-[9px] opacity-80 leading-tight font-normal">{ov.desc}</div>
                </HardSwitchKey>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-950/75">
            <div
              className="text-[10px] font-bold uppercase tracking-wider mb-1"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Boundaries
            </div>
            <div className="space-y-1">
              <HardSwitchKey
                compact
                active={showNeighbourhoods}
                tone="frost"
                onClick={onToggleNeighbourhoods}
                className="w-full justify-between px-2.5 py-1.5 text-left"
              >
                <div>
                  <div className="text-[11px] font-bold leading-tight">Neighbourhoods</div>
                  <div className="text-[9px] opacity-80 leading-tight font-normal">
                    Ward borders &amp; names
                  </div>
                </div>
                <span className="text-[9.5px] font-lcd font-bold uppercase tracking-wider">
                  {showNeighbourhoods ? 'ON' : 'OFF'}
                </span>
              </HardSwitchKey>
              {hasFareZonesModel && onToggleFareZones && (
                <HardSwitchKey
                  compact
                  active={showFareZones}
                  tone="frost"
                  onClick={onToggleFareZones}
                  className="w-full justify-between px-2.5 py-1.5 text-left"
                >
                  <div>
                    <div className="text-[11px] font-bold leading-tight">Fare Zones</div>
                    <div className="text-[9px] opacity-80 leading-tight font-normal">
                      {gameState.activeFareModel === 'london'
                        ? 'Concentric ring borders'
                        : 'Municipal zone grid'}
                    </div>
                  </div>
                  <span className="text-[9.5px] font-lcd font-bold uppercase tracking-wider">
                    {showFareZones ? 'ON' : 'OFF'}
                  </span>
                </HardSwitchKey>
              )}
            </div>
          </div>

          {onToggleRouteIdeas && (
            <div className="pt-2 border-t border-zinc-950/75">
              <div
                className="text-[10px] font-bold uppercase tracking-wider mb-1"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                Staff Planning
              </div>
              <HardSwitchKey
                compact
                active={showRouteIdeas || hasPinnedRouteIdea}
                tone={showRouteIdeas ? 'amber' : 'frost'}
                onClick={() => {
                  if (!showRouteIdeas) setOpenSection(null);
                  onToggleRouteIdeas();
                }}
                className="w-full justify-between px-2.5 py-1.5 text-left"
              >
                <div>
                  <div className="text-[11px] font-bold leading-tight">Route Ideas</div>
                  <div className="text-[9px] opacity-80 leading-tight font-normal">
                    On-demand staff proposals
                  </div>
                </div>
                <span className="text-[9.5px] font-lcd font-bold uppercase tracking-wider">
                  {showRouteIdeas ? 'OPEN' : hasPinnedRouteIdea ? 'PIN' : 'VIEW'}
                </span>
              </HardSwitchKey>
            </div>
          )}
        </ConsolePlate>
      )}

      {openSection === 'legend' && (
        <ConsolePlate className="pointer-events-auto p-2.5 w-[238px]">
          <div
            className="text-[10px] font-bold uppercase tracking-wider mb-1.5"
            style={ENGRAVED_ON_GUNMETAL_STYLE}
          >
            Map Key
          </div>
          <MapKeyGrid settings={gameState.settings} />
        </ConsolePlate>
      )}
    </div>
  );
};

