import React from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { cutawayTierLabel } from './cutawayRules';
import {
  CutawayRetailSlot,
  CutawayState,
  MAX_CORRIDOR_CHAIN,
  MAX_RETAIL_BAYS,
} from './cutawayTypes';
import { CutawayPopoverId, CutawayStationIssue } from './cutawayEditorHeader';

interface CutawayPopoversProps {
  openPopover: CutawayPopoverId;
  resetPromptText: string;
  newDraftCount: number;
  stationIssues: CutawayStationIssue[];
  retailSpaces: CutawayState['retailSpaces'];
  retailSlots: CutawayRetailSlot[];
  onClose: () => void;
  onResetConfirm: () => void;
  onCancelExit: () => void;
  onToggleRetail: (slotKey: string) => void;
}

export const CutawayPopovers: React.FC<CutawayPopoversProps> = ({
  openPopover,
  resetPromptText,
  newDraftCount,
  stationIssues,
  retailSpaces,
  retailSlots,
  onClose,
  onResetConfirm,
  onCancelExit,
  onToggleRetail,
}) => (
  <>
    {openPopover === 'reset' && (
      <div className="fixed top-[62px] left-3 z-40 w-[290px] max-w-[92vw] rounded-xl border border-rose-400/55 bg-[#181318]/98 p-3 shadow-2xl space-y-2.5">
        <p className="text-[12px] leading-snug text-rose-100 font-medium">{resetPromptText}</p>
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-md border border-slate-600 bg-[#1e2530] text-[11px] font-bold text-slate-200 cursor-pointer"
          >
            Keep editing
          </button>
          <button
            type="button"
            onClick={onResetConfirm}
            className="px-2.5 py-1 rounded-md border border-rose-400/70 bg-rose-600 hover:bg-rose-500 text-[11px] font-extrabold text-white cursor-pointer"
          >
            Reset draft
          </button>
        </div>
      </div>
    )}

    {openPopover === 'exit' && (
      <div className="fixed top-[98px] right-3 z-40 w-[280px] max-w-[92vw] rounded-xl border border-amber-400/55 bg-[#1a1812]/98 p-3 shadow-2xl space-y-2.5">
        <p className="text-[12px] leading-snug text-amber-100 font-medium">
          Leave without saving {newDraftCount} draft change
          {newDraftCount === 1 ? '' : 's'}?
        </p>
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-md border border-slate-600 bg-[#1e2530] text-[11px] font-bold text-slate-200 cursor-pointer"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={onCancelExit}
            className="px-2.5 py-1 rounded-md border border-rose-400/70 bg-rose-600 hover:bg-rose-500 text-[11px] font-extrabold text-white cursor-pointer"
          >
            Discard &amp; Map
          </button>
        </div>
      </div>
    )}

    {openPopover === 'issues' && (
      <div className="fixed top-[54px] right-3 z-40 w-[300px] max-w-[92vw] rounded-xl border border-sky-400/50 bg-[#0d1824]/98 p-3 shadow-2xl space-y-2 text-[11px] text-slate-200">
        <div className="flex items-center justify-between font-extrabold">
          <span className={stationIssues.length > 0 ? 'text-sky-300' : 'text-emerald-300'}>
            {stationIssues.length > 0
              ? `Checklist (${stationIssues.length} to address)`
              : 'Station Checks Clear'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
        {stationIssues.length === 0 ? (
          <div className="flex items-center gap-1.5 text-emerald-200">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>All drafts placed, aligned, and shaft-supported. Ready to save!</span>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {stationIssues.map((iss) => (
              <li
                key={iss.key}
                className="flex items-start gap-1.5 rounded-lg border border-sky-500/25 bg-slate-950/60 px-2 py-1.5 text-[10.5px] leading-snug"
              >
                <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>{iss.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    )}

    {openPopover === 'controls' && (
      <div className="fixed top-[98px] right-3 z-40 w-[290px] max-w-[92vw] rounded-xl border border-teal-400/50 bg-[#0e1a1e]/98 p-3 shadow-2xl space-y-1.5 text-[11px] text-slate-200">
        <div className="flex items-center justify-between font-extrabold text-teal-300">
          <span>Controls</span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
        <p>Tap a left-edge tier badge to focus a level, or <strong>View All Layers</strong> to reset.</p>
        <p>Use the compass D-pad (cyan arrow = North) or tap an empty tile to shift an unlocked draft.</p>
        <p>Tap <strong>✓ Place</strong> to lock a draft; double-tap a placed draft to unlock it.</p>
        <p>Pinch or scroll to zoom; slide the right rail (or <strong>Shift+Scroll</strong>) for tier spacing.</p>
        <p className="text-teal-200/90"><strong>PC:</strong> Right-drag or <strong>Q/E</strong> orbit · <strong>WASD/Arrows</strong> nudge · <strong>R</strong> rotate · <strong>Del</strong> remove · <strong>Enter</strong> place · <strong>0 / 1–5</strong> layers · <strong>Esc</strong> back.</p>
      </div>
    )}

    {openPopover === 'rules' && (
      <div className="fixed bottom-[98px] left-1/2 -translate-x-1/2 z-40 w-[310px] max-w-[92vw] rounded-xl border border-teal-400/50 bg-[#0e1a1e]/98 p-3 shadow-2xl space-y-1.5 text-[11px] text-slate-200">
        <div className="flex items-center justify-between font-extrabold text-teal-300">
          <span>Layout Rules</span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
        <p>Each tier needs an anchor overlap from the core (3,3), a shaft, a platform, or a corridor.</p>
        <p>Corridors chain up to {MAX_CORRIDOR_CHAIN} orthogonal tiles per tier.</p>
        <p>Shallow (-1) platforms, corridors, and bays cannot sit under water; portals and ramps are locked.</p>
        <p>Built platforms stay locked in this version.</p>
      </div>
    )}

    {openPopover === 'shops' && (
      <div className="fixed bottom-[98px] left-1/2 -translate-x-1/2 z-40 w-[330px] max-w-[94vw] rounded-xl border border-amber-400/50 bg-[#1a1610]/98 p-3 shadow-2xl space-y-2">
        <div className="flex items-center justify-between text-[11px] font-extrabold text-amber-300">
          <span>
            Shop Bays ({retailSpaces.length}/{MAX_RETAIL_BAYS})
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {retailSlots.map((slot) => {
            const placed = retailSpaces.find((r) => r.slotKey === slot.slotKey);
            return (
              <button
                key={slot.slotKey}
                type="button"
                onClick={() => onToggleRetail(slot.slotKey)}
                className={`px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                  placed
                    ? placed.built
                      ? 'bg-amber-800/80 text-amber-100 border-slate-200/70'
                      : 'bg-amber-500 text-slate-950 border-amber-200'
                    : slot.blocked
                      ? 'bg-[#2a1515] text-rose-300 border-rose-500/45'
                      : 'bg-[#1c1a15] text-amber-200 border-amber-500/35 hover:bg-[#2a251b]'
                }`}
              >
                {slot.shortLabel} ({cutawayTierLabel(slot.tier)})
              </button>
            );
          })}
        </div>
      </div>
    )}
  </>
);
