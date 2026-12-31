import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { FareNotebookSnapshot, GameState, RiderGroupId } from '../../../types/game';
import { FareCustomPage } from './FareCustomPage';
import type { CustomPageSection } from './fareNotebookHelpers';

interface FareCustomBookletProps {
  gameState: GameState;
  sections: CustomPageSection[];
  initialSection?: CustomPageSection;
  orig: FareNotebookSnapshot;
  draft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  riderGroup: RiderGroupId;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onPullReceiptSlip: (slipIdx: number) => void;
  onPreviewLondonMap?: () => void;
  onPreviewZurichMap?: () => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
  onNotify?: (msg: string) => void;
  renderStampTarget: () => React.ReactNode;
  onClose: () => void;
}

/**
 * Corner-stapled staff mini-booklet overlaying only the open notebook pages.
 * Keeps the top bezel (Eraser, LCD readout, Wood Stamp) uncovered and draggable
 * so players can scrub, name, and stamp right from inside the packet.
 */
export const FareCustomBooklet: React.FC<FareCustomBookletProps> = ({
  gameState,
  sections,
  initialSection,
  orig,
  draft,
  editMode,
  flashKey,
  riderGroup,
  onUpdateDraft,
  onPullReceiptSlip,
  onPreviewLondonMap,
  onPreviewZurichMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
  onNotify,
  renderStampTarget,
  onClose,
}) => {
  const safeSections: CustomPageSection[] = sections.length > 0 ? sections : ['receipts'];
  const startIdx = initialSection ? Math.max(0, safeSections.indexOf(initialSection)) : 0;
  const [pageIdx, setPageIdx] = useState(startIdx);
  const [flipAnim, setFlipAnim] = useState<{ dir: 'next' | 'prev'; nonce: number }>({
    dir: 'next',
    nonce: 0,
  });

  useEffect(() => {
    if (pageIdx >= safeSections.length) setPageIdx(safeSections.length - 1);
  }, [pageIdx, safeSections.length]);

  useEffect(() => {
    if (initialSection) {
      const idx = safeSections.indexOf(initialSection);
      if (idx >= 0 && idx !== pageIdx) setPageIdx(idx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSection]);

  const currentSection = safeSections[Math.min(pageIdx, safeSections.length - 1)] || 'receipts';
  const fanLayers = Math.min(3, Math.max(0, safeSections.length - 1));
  const backdropDownRef = useRef(false);

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(safeSections.length - 1, nextIdx));
    if (clamped === pageIdx) return;
    setFlipAnim((prev) => ({
      dir: clamped > pageIdx ? 'next' : 'prev',
      nonce: prev.nonce + 1,
    }));
    setPageIdx(clamped);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      );
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (isTyping) return;
      if (e.key === 'ArrowLeft' && pageIdx > 0) {
        e.preventDefault();
        goTo(pageIdx - 1);
      } else if (e.key === 'ArrowRight' && pageIdx < safeSections.length - 1) {
        e.preventDefault();
        goTo(pageIdx + 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center p-1.5 sm:p-2 bg-stone-950/38 backdrop-blur-[1px] rounded-[4px]"
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === e.currentTarget) onClose();
        backdropDownRef.current = false;
      }}
      role="dialog"
      aria-label="Custom Model Staff Mini-Booklet"
    >
      {/* Fanned corner-stapled sheet stack */}
      <div
        className="relative w-full max-w-[356px] h-[98%] max-h-[446px]"
        onClick={(e) => e.stopPropagation()}
      >
        {fanLayers >= 3 && (
          <div
            className="absolute inset-0 translate-x-[7px] translate-y-[7px] rotate-[1.2deg] rounded-[3px] border border-stone-600/75 bg-[#e6dfd0] shadow-md pointer-events-none"
            aria-hidden="true"
          />
        )}
        {fanLayers >= 2 && (
          <div
            className="absolute inset-0 translate-x-[4.5px] translate-y-[4.5px] rotate-[0.7deg] rounded-[3px] border border-stone-600/80 bg-[#eee8da] shadow-sm pointer-events-none"
            aria-hidden="true"
          />
        )}
        {fanLayers >= 1 && (
          <div
            className="absolute inset-0 translate-x-[2px] translate-y-[2px] rotate-[0.3deg] rounded-[3px] border border-stone-600/85 bg-[#f4efe3] pointer-events-none"
            aria-hidden="true"
          />
        )}

        {/* Active top stapled sheet with natural folded-back staple-corner pivot */}
        <div
          key={`${currentSection}-${flipAnim.nonce}`}
          className={`relative w-full h-full rounded-[3px] border border-stone-700 px-3 pt-2 pb-1.5 flex flex-col shadow-[0_14px_28px_rgba(0,0,0,0.48)] overflow-hidden ${
            flipAnim.nonce > 0
              ? flipAnim.dir === 'next'
                ? 'animate-booklet-next'
                : 'animate-booklet-prev'
              : ''
          }`}
          style={{
            background:
              'repeating-linear-gradient(180deg, transparent 0px, transparent 21px, rgba(120,113,108,0.12) 22px), linear-gradient(180deg, #fcf9f2 0%, #f4eee1 100%)',
          }}
        >
          {/* Subtle paper crease & folded-back corner triangle formed when turning sheets around the staple */}
          <div
            className={`absolute top-0 left-0 w-[46px] h-[46px] pointer-events-none z-20 ${
              flipAnim.nonce > 0
                ? flipAnim.dir === 'next'
                  ? 'animate-booklet-fold-next'
                  : 'animate-booklet-fold-prev'
                : 'opacity-40'
            }`}
            aria-hidden="true"
          >
            {/* Soft cast crease shadow directly beneath the diagonal fold */}
            <svg viewBox="0 0 46 46" className="w-full h-full">
              <defs>
                <linearGradient id="stapleFoldBackGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#efe8d6" />
                  <stop offset="55%" stopColor="#e5dcc5" />
                  <stop offset="100%" stopColor="#d4c9ad" />
                </linearGradient>
                <linearGradient id="stapleCreaseShadow" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="rgba(41,37,36,0.28)" />
                  <stop offset="45%" stopColor="rgba(41,37,36,0.10)" />
                  <stop offset="100%" stopColor="rgba(41,37,36,0)" />
                </linearGradient>
              </defs>
              {/* Soft shadow fading southeast from diagonal staple crease */}
              <polygon points="0,34 34,0 44,0 0,44" fill="url(#stapleCreaseShadow)" />
              {/* Folded paper triangle pinned cleanly behind the staple */}
              <polygon
                points="0,0 32,0 0,32"
                fill="url(#stapleFoldBackGrad)"
                stroke="rgba(120,113,108,0.42)"
                strokeWidth="0.8"
              />
              {/* Crisp subtle highlight along the paper bend crease */}
              <line x1="1" y1="31" x2="31" y2="1" stroke="rgba(255,255,255,0.75)" strokeWidth="1" />
            </svg>
          </div>

          {/* Metallic diagonal wire staple pinned cleanly inside the top-left corner */}
          <svg
            viewBox="0 0 28 12"
            className="absolute top-[10px] left-[7px] w-6 h-2.5 -rotate-[40deg] pointer-events-none z-30 drop-shadow-[0_1px_1.2px_rgba(0,0,0,0.48)]"
            aria-hidden="true"
          >
            <rect x="2" y="4" width="24" height="3.2" rx="1.6" fill="#475569" />
            <rect x="2.5" y="4.2" width="23" height="1.6" rx="0.8" fill="#e2e8f0" />
            <circle cx="3.2" cy="5.6" r="1.4" fill="#334155" />
            <circle cx="24.8" cy="5.6" r="1.4" fill="#334155" />
          </svg>

          {/* Minimal right-aligned Back to Book action (no unnecessary header banner) */}
          <div className="flex items-center justify-end pl-9 pb-0.5 mb-0.5 shrink-0">
            <button
              type="button"
              data-allow-view-click="true"
              onClick={onClose}
              className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-[2px] border border-stone-600/80 bg-[#fffdf7] hover:bg-stone-100 text-[8px] font-extrabold uppercase tracking-wider text-stone-800 cursor-pointer"
              title="Close booklet and return to notebook without saving"
            >
              <X className="w-2.5 h-2.5" />
              <span>Back to Book</span>
            </button>
          </div>

          {/* Active worksheet body */}
          <div className="flex-1 min-h-0 flex flex-col">
            <FareCustomPage
              gameState={gameState}
              section={currentSection}
              inBooklet
              orig={orig}
              draft={draft}
              editMode={editMode}
              flashKey={flashKey}
              riderGroup={riderGroup}
              onUpdateDraft={onUpdateDraft}
              onPullReceiptSlip={onPullReceiptSlip}
              onPreviewLondonMap={onPreviewLondonMap}
              onPreviewZurichMap={onPreviewZurichMap}
              showLondonRingOverlay={showLondonRingOverlay}
              onToggleLondonRingOverlay={onToggleLondonRingOverlay}
              showZurichZoneOverlay={showZurichZoneOverlay}
              onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
              onNotify={onNotify}
            />
          </div>

          {/* Stamp approval box stays accessible inside the booklet */}
          {renderStampTarget()}

          {/* Simple sheet flipper footer */}
          <div className="pt-1.5 border-t border-stone-400/60 flex items-center justify-between gap-1.5 text-[9.5px] font-mono-num text-stone-700 select-none shrink-0">
            <button
              type="button"
              data-allow-view-click="true"
              disabled={pageIdx <= 0}
              onClick={() => goTo(pageIdx - 1)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-stone-400/80 text-stone-800 font-bold disabled:opacity-30 hover:bg-stone-900/5 cursor-pointer disabled:cursor-default"
            >
              <ChevronLeft className="w-3 h-3" />
              <span>Prev</span>
            </button>
            <span className="font-bold tracking-wider text-stone-700 whitespace-nowrap">
              Sheet {pageIdx + 1} / {safeSections.length}
            </span>
            <button
              type="button"
              data-allow-view-click="true"
              disabled={pageIdx >= safeSections.length - 1}
              onClick={() => goTo(pageIdx + 1)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-stone-400/80 text-stone-800 font-bold disabled:opacity-30 hover:bg-stone-900/5 cursor-pointer disabled:cursor-default"
            >
              <span>Next</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
