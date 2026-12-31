import React from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Map as MapIcon,
  RotateCw,
} from 'lucide-react';
import { PlatformTier } from '../../../types/game';
import { ConsoleInfoKey } from '../../console/ConsolePrimitives';
import { cutawayTierLabel } from './cutawayRules';
import { CutawayFocusTier, CutawayLayout } from './cutawayTypes';

export type CutawayPopoverId =
  | null
  | 'controls'
  | 'rules'
  | 'reset'
  | 'exit'
  | 'shops'
  | 'issues';

export interface CutawayStationIssue {
  key: string;
  level: 'block' | 'warn';
  text: string;
}

export interface CutawayAutoElevPrompt {
  targetTier: PlatformTier;
  missingTiers: (-1 | -2)[];
}

interface CutawayHeaderBarProps {
  projectStationCount: number;
  currentProjectIdx: number;
  stationName: string;
  placeholderName: string;
  isProtoName: boolean;
  focusTier: CutawayFocusTier;
  costLabel: string;
  activeLayout: CutawayLayout;
  stationIssues: CutawayStationIssue[];
  openPopover: CutawayPopoverId;
  onResetClick: () => void;
  onStepProject: (delta: -1 | 1) => void;
  onNameChange: (val: string) => void;
  onViewAllLayers: () => void;
  onSetLayout: (layout: CutawayLayout) => void;
  onRotateView45: () => void;
  onTogglePopover: (id: Exclude<CutawayPopoverId, null>) => void;
  onAttemptExit: () => void;
  onSave: () => void;
}

export const CutawayHeaderBar: React.FC<CutawayHeaderBarProps> = ({
  projectStationCount,
  currentProjectIdx,
  stationName,
  placeholderName,
  isProtoName,
  focusTier,
  costLabel,
  activeLayout,
  stationIssues,
  openPopover,
  onResetClick,
  onStepProject,
  onNameChange,
  onViewAllLayers,
  onSetLayout,
  onRotateView45,
  onTogglePopover,
  onAttemptExit,
  onSave,
}) => (
  <div className="pointer-events-none fixed top-0 inset-x-0 z-20 p-1.5 sm:p-2">
    <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-zinc-950/90 bg-gradient-to-b from-[#2a313c]/95 to-[#181d25]/95 px-1.5 py-1 shadow-[0_6px_20px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.1)] overflow-x-auto no-scrollbar">
      <button
        type="button"
        onClick={onResetClick}
        className="min-h-[30px] px-2 rounded-md border border-rose-500/45 bg-[#36161b] hover:bg-[#4a1c24] text-[10px] font-bold text-rose-200 cursor-pointer shrink-0"
      >
        Reset
      </button>

      {projectStationCount > 1 && currentProjectIdx >= 0 && (
        <div className="flex items-center rounded-md border border-zinc-900 bg-[#10151d] shrink-0">
          <button
            type="button"
            onClick={() => onStepProject(-1)}
            aria-label="Previous project station"
            className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="font-lcd text-[9.5px] font-bold text-slate-300 tabular-nums">
            {currentProjectIdx + 1}/{projectStationCount}
          </span>
          <button
            type="button"
            onClick={() => onStepProject(1)}
            aria-label="Next project station"
            className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="min-w-[84px] flex-1 max-w-[260px] flex items-center rounded-md border border-zinc-950 bg-[#0b1410] px-1.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
        <input
          type="text"
          value={stationName}
          onChange={(e) => onNameChange(e.target.value)}
          aria-label="Station name"
          className={`w-full min-w-0 bg-transparent text-center font-lcd text-[11px] sm:text-[12px] font-bold py-0.5 outline-none ${
            isProtoName ? 'text-[#fb923c]' : 'text-[#7dff9b]'
          }`}
          style={{
            textShadow: isProtoName
              ? '0 0 8px rgba(251,146,60,0.45)'
              : '0 0 8px rgba(125,255,155,0.45)',
          }}
          placeholder={placeholderName}
        />
      </div>

      <button
        type="button"
        onClick={onViewAllLayers}
        className={`min-h-[30px] md:min-h-[32px] px-1.5 md:px-2.5 rounded-md text-[10px] md:text-[11px] font-extrabold border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
          focusTier === 'all'
            ? 'bg-sky-400 text-slate-950 border-sky-200'
            : 'bg-[#1e2530] text-slate-200 border-slate-700 hover:text-white'
        }`}
        title="View All Layers (0)"
      >
        <span className="sm:hidden">All</span>
        <span className="hidden sm:inline">View All Layers</span>
      </button>

      <span
        className="inline-flex items-center rounded-md border border-zinc-950 bg-[#0b1410] px-1.5 py-1 font-lcd text-[9.5px] font-bold text-amber-300 tabular-nums whitespace-nowrap shrink-0"
        title="Estimated upgrade cost"
      >
        {costLabel}
      </span>

      <div className="flex rounded-md overflow-hidden border border-slate-700 bg-[#10151d] shrink-0">
        {(['side', 'centre'] as CutawayLayout[]).map((lay) => {
          const active = activeLayout === lay;
          return (
            <button
              key={lay}
              type="button"
              onClick={() => onSetLayout(lay)}
              className={`px-1.5 py-1 text-[9.5px] font-bold capitalize cursor-pointer ${
                active ? 'bg-slate-200 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {lay === 'centre' ? 'Ctr' : 'Side'}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onRotateView45}
        className="min-h-[30px] md:min-h-[32px] px-1.5 md:px-2 rounded-md border border-slate-700 bg-[#1e2530] hover:bg-[#2a3342] text-[10px] md:text-[11px] font-bold text-slate-200 inline-flex items-center gap-0.5 cursor-pointer shrink-0"
        title="Rotate view 45° (Q / E or right-drag)"
      >
        <RotateCw className="w-3 h-3" />
        <span className="hidden sm:inline">45°</span>
      </button>

      <button
        type="button"
        onClick={() => onTogglePopover('issues')}
        aria-label={
          stationIssues.length > 0
            ? `${stationIssues.length} station issue(s) to address`
            : 'All station checks clear'
        }
        title={
          stationIssues.length > 0
            ? `${stationIssues.length} issue(s) to address`
            : 'All station checks clear'
        }
        className={`min-h-[30px] px-1.5 rounded-md border text-[10px] font-extrabold inline-flex items-center gap-0.5 cursor-pointer shrink-0 transition-colors ${
          stationIssues.length > 0
            ? openPopover === 'issues'
              ? 'bg-sky-500 text-slate-950 border-sky-200'
              : 'bg-[#0f2438] text-sky-300 border-sky-400/70 hover:bg-[#173652]'
            : openPopover === 'issues'
              ? 'bg-emerald-500 text-slate-950 border-emerald-200'
              : 'bg-[#0f291e] text-emerald-300 border-emerald-400/65 hover:bg-[#163d2d]'
        }`}
      >
        {stationIssues.length > 0 ? (
          <>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">{stationIssues.length}</span>
          </>
        ) : (
          <Check className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>

      <ConsoleInfoKey
        open={openPopover === 'controls'}
        onClick={() => onTogglePopover('controls')}
        ariaLabel="Cutaway controls help"
        className="min-w-[28px] min-h-[28px] shrink-0"
      />

      <button
        type="button"
        onClick={onAttemptExit}
        className="min-h-[30px] md:min-h-[32px] px-1.5 md:px-2.5 rounded-md border border-slate-600 bg-[#1e2530] hover:bg-[#2a3342] text-[10px] md:text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
        title="Return to map (Esc)"
        aria-label="Return to map"
      >
        <MapIcon className="w-3 h-3" />
        <span className="hidden sm:inline">Map</span>
      </button>

      <button
        type="button"
        onClick={onSave}
        className="min-h-[30px] md:min-h-[32px] px-2 md:px-3 rounded-md border border-emerald-400/60 bg-gradient-to-b from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 text-[10.5px] md:text-[11.5px] font-extrabold text-emerald-50 shadow-[0_2px_8px_rgba(16,185,129,0.35)] cursor-pointer shrink-0"
      >
        Save
      </button>
    </div>
  </div>
);

interface CutawayToastProps {
  toastMsg: string | null;
  autoElevPrompt: CutawayAutoElevPrompt | null;
  onAutoPlaceElevators: () => void;
}

export const CutawayToast: React.FC<CutawayToastProps> = ({
  toastMsg,
  autoElevPrompt,
  onAutoPlaceElevators,
}) => {
  if (!toastMsg) return null;
  return (
    <div className="fixed top-[58px] left-1/2 -translate-x-1/2 z-30 max-w-[92vw] px-3 py-1.5 rounded-lg border border-sky-400/50 bg-[#0d1624]/95 text-[11.5px] font-bold text-sky-100 shadow-lg text-center flex flex-col items-center gap-1.5 pointer-events-auto">
      <span>{toastMsg}</span>
      {autoElevPrompt && (
        <button
          type="button"
          onClick={onAutoPlaceElevators}
          className="px-2.5 py-1 rounded-md border border-sky-300/80 bg-sky-500 hover:bg-sky-400 text-[10.5px] font-extrabold text-slate-950 cursor-pointer"
        >
          Add Elevator{autoElevPrompt.missingTiers.length > 1 ? 's' : ''} (
          {autoElevPrompt.missingTiers.map((t) => cutawayTierLabel(t)).join(' & ')}) + Platform (
          {cutawayTierLabel(autoElevPrompt.targetTier)})
        </button>
      )}
    </div>
  );
};
