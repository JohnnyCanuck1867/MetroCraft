import React, { useEffect, useRef } from 'react';
import { GameState, SysMapFilter } from '../../types/game';
import { renderSystemMapCanvas } from '../../engine/renderer';
import { Download } from 'lucide-react';

interface SystemMapPanelProps {
  gameState: GameState;
  sysMapFilter: SysMapFilter;
  onSetFilter: (f: SysMapFilter) => void;
}

const FILTERS: { key: SysMapFilter; label: string }[] = [
  { key: 'all', label: 'Full System Map' },
  { key: 'day', label: 'Day Service' },
  { key: 'express', label: 'Express' },
  { key: 'night', label: 'Overnight' },
  { key: 'streetcar', label: 'Streetcars' },
  { key: 'rapid', label: 'Rapid Transit' },
];

export const SystemMapPanel: React.FC<SystemMapPanelProps> = ({
  gameState,
  sysMapFilter,
  onSetFilter,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const regionalRailColor = gameState.settings?.defaultRouteColors?.regionalRail || '';
  const routeColorsKey = gameState.routes.map((r) => `${r.id}:${r.color}`).join('|');

  useEffect(() => {
    if (canvasRef.current) {
      renderSystemMapCanvas(canvasRef.current, gameState, sysMapFilter);
    }
  }, [
    gameState,
    sysMapFilter,
    gameState.routes.length,
    gameState.stations.length,
    regionalRailColor,
    routeColorsKey,
  ]);

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${gameState.cityName.toLowerCase().replace(/\s+/g, '_')}_system_map.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => onSetFilter(f.key)}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold transition ${
                sysMapFilter === f.key
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleExportPng}
          className="min-h-[32px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export PNG</span>
        </button>
      </div>

      <div className="rounded-xl overflow-hidden border border-slate-700 bg-white">
        <canvas ref={canvasRef} className="w-full h-[260px] sm:h-[310px] block" />
      </div>

      <div className="text-[11px] text-slate-400">
        Schematic diagram renders {gameState.regionalLines.length} closed ballasted regional corridor(s), active service routes with shields, and transfer stations.
      </div>
    </div>
  );
};
