import React, { useState } from 'react';
import { ElevationKey, GameState, OverlayMode } from '../types/game';
import { getAvgDailyRiders } from '../utils/format';
import { AnalyticsIcon } from './Icons';
import { MapKeyGrid } from './LegendBox';
import { Search, Play, Pause, Layers, Plus, Minus, Maximize2 } from 'lucide-react';

interface UtilityDrawerProps {
  gameState: GameState;
  simSpeed: number;
  onSetSimSpeed: (speed: number) => void;
  activeElevationView: ElevationKey;
  onSetElevationView: (elev: ElevationKey) => void;
  overlayMode: OverlayMode;
  onSetOverlayMode: (mode: OverlayMode) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  topOffsetPx: number;
  showAllStops: boolean;
  onToggleShowAllStops: () => void;
  showStreetLabels: boolean;
  onToggleStreetLabels: () => void;
}

type ActiveUtilitySection = 'zoom' | 'speed' | 'layers' | 'analytics' | 'legend' | null;

const SPEED_OPTIONS = [0, 0.125, 0.25, 0.5, 1, 2, 4, 6];

const ELEVATION_OPTIONS: { key: ElevationKey; label: string }[] = [
  { key: 'all', label: 'ALL' },
  { key: '1', label: '+1' },
  { key: '0', label: '0' },
  { key: '-1', label: '-1' },
  { key: '-2', label: '-2' },
  { key: '-3', label: '-3' },
];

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

export const UtilityDrawer: React.FC<UtilityDrawerProps> = ({
  gameState,
  simSpeed,
  onSetSimSpeed,
  activeElevationView,
  onSetElevationView,
  overlayMode,
  onSetOverlayMode,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  topOffsetPx,
  showAllStops,
  onToggleShowAllStops,
  showStreetLabels,
  onToggleStreetLabels,
}) => {
  const [openSection, setOpenSection] = useState<ActiveUtilitySection>(null);

  const toggleSection = (sec: ActiveUtilitySection) => {
    setOpenSection((prev) => (prev === sec ? null : sec));
  };

  const modeShare = gameState.totalPotentialTrips
    ? ((gameState.dailyRidership / Math.max(1, gameState.totalPotentialTrips)) * 100).toFixed(1)
    : '0.0';
  const totalVehicles = gameState.depots.reduce((acc, d) => acc + d.vehicles.length, 0);
  const avgDailyRiders = getAvgDailyRiders(gameState);

  return (
    <div
      style={{ top: `${Math.max(54, topOffsetPx)}px` }}
      className="fixed right-2.5 sm:right-4 z-25 flex flex-col items-end gap-1.5 transition-[top] duration-150 pointer-events-none"
    >
      {/* Compact Horizontal 5-Button Pill Bar Tucked Under TopHeader */}
      <div className="pointer-events-auto flex flex-row items-center gap-1 p-1 rounded-full bg-slate-900/90 backdrop-blur-md border border-slate-700/75 shadow-lg">
        <button
          type="button"
          onClick={() => toggleSection('zoom')}
          title="Zoom Controls"
          aria-label="Zoom Controls"
          className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition ${
            openSection === 'zoom'
              ? 'bg-sky-600 text-white'
              : 'bg-slate-800/85 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => toggleSection('speed')}
          title={`Simulation Speed (${simSpeed === 0 ? 'Paused' : `${simSpeed}x`})`}
          aria-label="Simulation Speed"
          className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition relative ${
            openSection === 'speed'
              ? 'bg-sky-600 text-white'
              : simSpeed === 0
              ? 'bg-amber-950/85 border border-amber-500/40 text-amber-300'
              : 'bg-slate-800/85 hover:bg-slate-700 text-slate-200'
          }`}
        >
          {simSpeed === 0 ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => toggleSection('layers')}
          title="Map Layers & Elevation"
          aria-label="Map Layers"
          className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition ${
            openSection === 'layers' ||
            activeElevationView !== 'all' ||
            showAllStops ||
            !showStreetLabels
              ? 'bg-sky-600 text-white'
              : 'bg-slate-800/85 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => toggleSection('analytics')}
          title="Analytics & Map Overlays"
          aria-label="Analytics & Map Overlays"
          className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition ${
            openSection === 'analytics' || overlayMode !== 'none'
              ? 'bg-amber-600 text-white'
              : 'bg-slate-800/85 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <AnalyticsIcon className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => toggleSection('legend')}
          title="Map Key"
          aria-label="Map Key"
          className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition ${
            openSection === 'legend'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-800/85 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <BoxedKeyIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Downward Popover Sub-Controls */}
      {openSection === 'zoom' && (
        <div className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-xl">
          <button
            type="button"
            onClick={onZoomOut}
            className="w-[36px] h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 flex items-center justify-center"
            title="Zoom Out"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onResetZoom}
            className="min-w-[42px] h-[36px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-sky-300 flex items-center justify-center gap-1"
            title="Reset Zoom 1:1"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>1:1</span>
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            className="w-[36px] h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 flex items-center justify-center"
            title="Zoom In"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      )}

      {openSection === 'speed' && (
        <div className="pointer-events-auto grid grid-cols-4 gap-1 p-1.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-xl max-w-[232px]">
          {SPEED_OPTIONS.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => onSetSimSpeed(sp)}
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-mono font-bold transition whitespace-nowrap ${
                simSpeed === sp
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              {sp === 0 ? '❚❚' : sp === 0.125 ? '.125x' : `${sp}x`}
            </button>
          ))}
        </div>
      )}

      {openSection === 'layers' && (
        <div className="pointer-events-auto p-2.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-xl space-y-2.5 max-w-[240px]">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Elevation Tier
            </div>
            <div className="flex flex-wrap gap-1">
              {ELEVATION_OPTIONS.map((el) => (
                <button
                  key={el.key}
                  type="button"
                  onClick={() => onSetElevationView(el.key)}
                  className={`min-h-[30px] px-2 rounded-md text-[11px] font-mono font-bold transition ${
                    activeElevationView === el.key
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {el.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Map Details
            </div>
            <button
              type="button"
              onClick={onToggleShowAllStops}
              className={`w-full min-h-[30px] px-2.5 rounded-md text-[11px] font-bold transition text-left flex items-center justify-between gap-2 ${
                showAllStops
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              <span>Show All Curb Stops</span>
              <span className="font-mono text-[10px]">{showAllStops ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleStreetLabels}
              className={`w-full min-h-[30px] px-2.5 rounded-md text-[11px] font-bold transition text-left flex items-center justify-between gap-2 ${
                showStreetLabels
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              <span>Street &amp; Hwy Labels</span>
              <span className="font-mono text-[10px]">{showStreetLabels ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      )}

      {openSection === 'analytics' && (
        <div className="pointer-events-auto p-2.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-xl space-y-2.5 w-[248px]">
          <div className="grid grid-cols-2 gap-1.5 tabular-nums">
            <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
              <div className="text-[9px] font-bold uppercase text-slate-400">Daily Riders</div>
              <div className="text-xs font-mono font-extrabold text-white">
                {gameState.dailyRidership.toLocaleString()}
              </div>
              <div className="text-[9px] text-sky-400">{modeShare}% Share</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
              <div className="text-[9px] font-bold uppercase text-slate-400">30d Avg / Fleet</div>
              <div className="text-xs font-mono font-extrabold text-emerald-300">
                {avgDailyRiders.toLocaleString()}
              </div>
              <div className="text-[9px] text-slate-400">
                {gameState.activeVehicles.length}/{totalVehicles} active
              </div>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Diagnostic Layer
            </div>
            <div className="grid grid-cols-2 gap-1">
              {OVERLAY_OPTIONS.map((ov) => (
                <button
                  key={ov.key}
                  type="button"
                  onClick={() => onSetOverlayMode(ov.key)}
                  className={`min-h-[34px] px-2 py-1 rounded-md border text-left transition ${
                    overlayMode === ov.key
                      ? 'bg-amber-600 border-amber-400 text-white'
                      : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">{ov.label}</div>
                  <div className="text-[9px] opacity-80 leading-tight">{ov.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {openSection === 'legend' && (
        <div className="pointer-events-auto p-2.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-xl w-[238px]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Map Key
          </div>
          <MapKeyGrid settings={gameState.settings} />
        </div>
      )}
    </div>
  );
};
