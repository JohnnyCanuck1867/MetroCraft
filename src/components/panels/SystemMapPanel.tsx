import React, { useEffect, useRef } from 'react';
import { GameState, SysMapFilter } from '../../types/game';
import { renderSystemMapCanvas } from '../../engine/renderer';
import { Download } from 'lucide-react';
import { HardSwitchKey, LcdWell } from '../console/ConsolePrimitives';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
} from '../governance/governanceShared';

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
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={CONSOLE_SECTION_HEADER_STYLE}
          >
            Schematic Layer Filter
          </span>
          <HardSwitchKey
            compact
            tone="emerald"
            active
            onClick={handleExportPng}
            className="!min-h-[30px] !px-2.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PNG</span>
          </HardSwitchKey>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <HardSwitchKey
              key={f.key}
              compact
              tone="frost"
              active={sysMapFilter === f.key}
              onClick={() => onSetFilter(f.key)}
              className="!min-h-[32px] !px-2.5"
            >
              {f.label}
            </HardSwitchKey>
          ))}
        </div>
      </div>

      <div className="p-1.5 rounded-xl bg-[#0b1016] border border-zinc-950/95 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.07)]">
        <div className="rounded-lg overflow-hidden border border-zinc-900 bg-white">
          <canvas ref={canvasRef} className="w-full h-[260px] sm:h-[310px] block" />
        </div>
      </div>

      <LcdWell tone="neutral" className="px-3 py-2 text-[11px] font-sans leading-snug text-slate-300">
        Schematic diagram renders {gameState.regionalLines.length} closed ballasted regional corridor(s), active service routes with shields, and transfer stations.
      </LcdWell>
    </div>
  );
};
