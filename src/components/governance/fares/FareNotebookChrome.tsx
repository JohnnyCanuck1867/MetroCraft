import React from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { GameState } from '../../../types/game';
import { Batch1FareModelId, formatGameDateShort, getModelLabel } from '../../../engine/fareModels';
import { ENGRAVED_ON_GUNMETAL_STYLE, GUNMETAL_PLATE_BG } from '../../console/consoleTokens';
import { BluePenSvg, Eraser3DSvg, WoodStamp3DSvg } from './FareToolArt';
import { DragToolState, NOTEBOOK_TABS, NotebookTabId, getTabOrderIndex } from './fareNotebookHelpers';

interface FareTopBezelProps {
  editMode: boolean;
  hasUnsaved: boolean;
  stampArmed: boolean;
  dragTool: DragToolState | null;
  activeModelDisplay: string;
  pending: GameState['pendingFareChange'];
  hasProjLive: boolean;
  projRev: number;
  projPax: number;
  showSandboxTabs: boolean;
  onToggleSandboxTabs?: () => void;
  onCloseModal?: () => void;
  onStartToolDrag: (tool: 'eraser' | 'stamp', e: React.PointerEvent) => void;
  onApproveWithStamp: () => void;
}

export const FareTopBezel: React.FC<FareTopBezelProps> = ({
  editMode,
  hasUnsaved,
  stampArmed,
  dragTool,
  activeModelDisplay,
  pending,
  hasProjLive,
  projRev,
  projPax,
  showSandboxTabs,
  onToggleSandboxTabs,
  onCloseModal,
  onStartToolDrag,
  onApproveWithStamp,
}) => {
  const renderProjSpan = (val: number) => {
    if (!hasProjLive) return <span className="text-[#cbd5e1]">--%</span>;
    const color = val > 0.05 ? 'text-[#7dff9b]' : val < -0.05 ? 'text-[#fbbf24]' : 'text-[#cbd5e1]';
    return (
      <span className={color}>
        {val > 0 ? '+' : ''}
        {val.toFixed(1)}%
      </span>
    );
  };

  return (
    <div
      className="relative rounded-xl border border-zinc-950 p-1.5 shadow-[0_6px_16px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] grid grid-cols-[58px_minmax(0,1fr)_62px] sm:grid-cols-[68px_minmax(0,1fr)_72px] gap-1.5 items-stretch"
      style={{ backgroundImage: GUNMETAL_PLATE_BG }}
    >
      {/* LEFT BAY: 3/4 Beveled Pink Rubber Eraser (no label) */}
      <div className="rounded-lg bg-[#0d1218] border border-zinc-950 shadow-[inset_0_3px_6px_rgba(0,0,0,0.88)] flex items-center justify-center p-1">
        <button
          type="button"
          disabled={!editMode}
          onPointerDown={(e) => onStartToolDrag('eraser', e)}
          aria-label="Drag pink eraser across blue edits to undo, or tap to cancel draft"
          title={editMode ? 'Drag across edits to erase, or tap to cancel draft' : 'Tap blue pen in coil to edit'}
          className={`transition-all touch-none ${
            editMode
              ? 'cursor-grab active:cursor-grabbing opacity-100 hover:-translate-y-0.5'
              : 'opacity-40 cursor-default'
          } ${dragTool?.tool === 'eraser' ? 'opacity-20 scale-90' : ''}`}
        >
          <Eraser3DSvg className="w-12 h-10" />
        </button>
      </div>

      {/* CENTER BAY: Compact Tabs/Close + Two Stacked LCD Screens */}
      <div className="min-w-0 flex flex-col justify-between gap-1">
        <div className="flex items-stretch gap-1.5">
          {onToggleSandboxTabs && !showSandboxTabs && (
            <button
              type="button"
              onClick={onToggleSandboxTabs}
              aria-label="Back to modal tabs"
              title="Back to modal tabs"
              className="inline-flex items-center justify-center gap-0.5 px-1.5 sm:px-2 rounded-md border border-[#2dd4bf]/45 bg-[#115e59] hover:bg-[#0f766e] active:translate-y-px text-[#ccfbf1] text-[9px] font-extrabold uppercase tracking-wider leading-none shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(0,0,0,0.45)] cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-3 h-3 shrink-0" />
              <span>Back</span>
            </button>
          )}
          <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
            <div className="flex items-center justify-between gap-1">
              <span
                className="text-[7px] font-extrabold uppercase tracking-[0.1em] leading-none truncate pl-0.5"
                style={ENGRAVED_ON_GUNMETAL_STYLE}
              >
                Current Model:
              </span>
              {onCloseModal && !showSandboxTabs && (
                <button
                  type="button"
                  onClick={onCloseModal}
                  aria-label="Close"
                  title="Close Fare Policy (Esc)"
                  className="inline-flex items-center justify-center w-[18px] h-[16px] sm:w-[22px] sm:h-[20px] rounded border border-zinc-950 bg-[#273142] hover:bg-[#334155] text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] cursor-pointer shrink-0"
                >
                  <X className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                </button>
              )}
            </div>
            <div className="px-2 py-0.5 rounded-md bg-[#0b1410] border-2 border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.92)] flex items-center justify-between gap-1.5 min-h-[26px]">
              <span className="font-lcd text-[12.5px] font-bold tracking-wider text-[#7dff9b] truncate">
                {activeModelDisplay}
              </span>
              {pending && !hasUnsaved && !editMode && (
                <span className="font-lcd text-[8.5px] text-[#fbbf24] shrink-0 truncate max-w-[110px]">
                  →{getModelLabel(pending.patch.activeFareModel)} {formatGameDateShort(pending.effectiveDay)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-[2px]">
          <span
            className="text-[7px] font-extrabold uppercase tracking-[0.1em] pl-0.5 leading-none"
            style={ENGRAVED_ON_GUNMETAL_STYLE}
          >
            Staff Projects:
          </span>
          <div className="px-1.5 py-0.5 rounded-md bg-[#0b1410] border-2 border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.92)] flex items-center justify-center gap-1 min-h-[26px] font-lcd text-[9.5px] sm:text-[10.5px] tracking-tight whitespace-nowrap">
            {renderProjSpan(projRev)}
            <span className="text-[#cbd5e1]/80 text-[8.5px] sm:text-[9px]">Revenue</span>
            <span className="text-[#475569] px-0.5">|</span>
            {renderProjSpan(projPax)}
            <span className="text-[#cbd5e1]/80 text-[8.5px] sm:text-[9px]">Riders</span>
          </div>
        </div>
      </div>

      {/* RIGHT BAY: 3/4 Rectangular Wooden MC Stamp (no label) */}
      <div className="rounded-lg bg-[#0d1218] border border-zinc-950 shadow-[inset_0_3px_6px_rgba(0,0,0,0.88)] flex items-center justify-center p-1">
        <button
          type="button"
          disabled={!hasUnsaved}
          onPointerDown={(e) => onStartToolDrag('stamp', e)}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && hasUnsaved) {
              e.preventDefault();
              onApproveWithStamp();
            }
          }}
          aria-label="Drag wooden MC rubber stamp onto approval box to save fare changes"
          title={
            hasUnsaved
              ? 'Drag onto rectangular stamp box (or tap stamp then box) to approve'
              : 'Make edits in blue ink to unlock stamp'
          }
          className={`transition-all touch-none ${
            hasUnsaved
              ? stampArmed
                ? 'cursor-grabbing scale-105 drop-shadow-[0_0_6px_rgba(74,222,128,0.85)]'
                : 'cursor-grab active:cursor-grabbing hover:-translate-y-0.5'
              : 'opacity-40 cursor-default'
          } ${dragTool?.tool === 'stamp' ? 'opacity-20 scale-90' : ''}`}
        >
          <WoodStamp3DSvg className="w-13 h-11" />
        </button>
      </div>
    </div>
  );
};

interface FareClosedCoverProps {
  coils: number[];
  tabDirty: Partial<Record<'general' | Batch1FareModelId | 'custom', boolean>>;
  onOpenToTab: (tab: NotebookTabId, subPage?: number) => void;
}

export const FareClosedCover: React.FC<FareClosedCoverProps> = ({
  coils,
  tabDirty,
  onOpenToTab,
}) => (
  <div className="relative flex items-stretch justify-center pr-[28px] sm:pr-[32px]">
    <div className="relative w-5 shrink-0 flex flex-col justify-evenly py-3 -mr-4 z-20 pointer-events-none">
      {/* Protruding blue pen cap tip aligned neatly below the bezel while cover is closed */}
      <div className="absolute left-[calc(50%+4px)] -translate-x-1/2 -top-[14px] h-[16px] w-[20px] overflow-hidden z-10 flex items-start justify-center drop-shadow-[0_2px_3px_rgba(0,0,0,0.52)]">
        <BluePenSvg className="w-[18px] h-[430px] shrink-0" />
      </div>
      <div className="relative z-20 flex-1 flex flex-col justify-evenly">
        {coils.map((c) => (
          <div
            key={c}
            className="h-2 rounded-full border border-zinc-950"
            style={{
              background: 'linear-gradient(180deg, #e2e8f0 0%, #64748b 45%, #1e293b 100%)',
              boxShadow: '0 2px 3px rgba(0,0,0,0.6)',
            }}
          />
        ))}
      </div>
    </div>

    <button
      type="button"
      onClick={() => onOpenToTab('guide', 1)}
      aria-label="Open FareCraft — MetroCraft Official Fare Policy Manual"
      title="Tap cover or side tab to open"
      className="group relative flex-1 min-w-0 aspect-[2/3] max-h-[456px] overflow-hidden rounded-r-xl rounded-l-sm border-2 border-[#0b1220] bg-[#090d16] pl-[10px] cursor-pointer transition-transform hover:scale-[1.005] active:scale-[0.995] shadow-[0_14px_28px_rgba(0,0,0,0.68)]"
    >
      {/* Full 831×1248 cover artwork preserved at portrait ratio */}
      <img
        src="/assets/farecraft-cover.png"
        alt="FareCraft — MetroCraft Official Fare Policy Manual"
        draggable={false}
        className="w-full h-full object-cover object-center block select-none"
      />

      {/* Semi-gloss laminated diagonal light sheen */}
      <div
        className="absolute inset-0 pointer-events-none opacity-85 transition-opacity duration-200 group-hover:opacity-100"
        style={{
          background:
            'linear-gradient(122deg, rgba(255,255,255,0.21) 0%, rgba(255,255,255,0.08) 17%, rgba(255,255,255,0.015) 33%, transparent 45%, rgba(255,255,255,0.065) 64%, rgba(255,255,255,0.015) 75%, transparent 86%, rgba(255,255,255,0.05) 100%)',
        }}
      />

      {/* Soft upper-right overhead reflection */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 78% 44% at 72% 10%, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 55%, transparent 100%)',
        }}
      />

      {/* Spine shadow under coils, top gloss lip & subtle corner vignette */}
      <div
        className="absolute inset-0 pointer-events-none rounded-r-[10px]"
        style={{
          boxShadow:
            'inset 16px 0 18px -6px rgba(0,0,0,0.78), inset -2px 0 3px rgba(255,255,255,0.14), inset 0 1.5px 0 rgba(255,255,255,0.34), inset 0 -2px 8px rgba(0,0,0,0.48), inset 0 0 28px rgba(0,0,0,0.22)',
        }}
      />

      {/* Subtle vertical hinge crease next to spiral coils */}
      <div
        className="absolute top-0 bottom-0 left-[20px] w-[3px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(0,0,0,0.52) 0%, rgba(255,255,255,0.16) 50%, rgba(0,0,0,0.22) 100%)',
        }}
      />
    </button>

    <div className="absolute right-0 top-2.5 bottom-2.5 w-[28px] sm:w-[32px] flex flex-col gap-1 z-10">
      {NOTEBOOK_TABS.map((tab) => {
        const isDirty = tabDirty[tab.id as 'general' | Batch1FareModelId];
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onOpenToTab(tab.id, 1)}
            className="relative flex-1 rounded-r-md border border-l-0 border-stone-700/90 flex items-center justify-center cursor-pointer transition-transform hover:translate-x-0.5 shadow-[3px_2px_6px_rgba(0,0,0,0.45)]"
            style={{
              backgroundColor: tab.tint,
              color: tab.textColor || '#1c1917',
              writingMode: 'vertical-rl',
            }}
          >
            <span className="text-[8.5px] font-extrabold tracking-tight leading-none py-0.5">
              {tab.label}
            </span>
            {isDirty && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#1d4ed8]" />
            )}
          </button>
        );
      })}
    </div>
  </div>
);

export const FareQuickGuidePage: React.FC<{ subPage?: number }> = ({ subPage = 1 }) => {
  if (subPage === 2) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto pr-0.5">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
          <h3 className="text-[14px] font-extrabold text-stone-950 tracking-tight leading-tight">
            Pending Changes &amp; Maps
          </h3>
        </div>

        <div className="space-y-1.5 text-[10px] leading-snug text-stone-800 shrink-0">
          <div className="border-b border-stone-400/45 pb-1.5">
            <div className="font-extrabold text-stone-950">Green Ink · Scheduled Plans</div>
            <p className="text-stone-600 text-[9.2px] leading-tight">
              When a future plan is stamped, tap the box above the footer to preview upcoming values
              in <span className="font-handwriting text-[#15803d] text-[12px] font-bold">green ink</span>{' '}
              — tap again to return to current black-ink fares.
            </p>
          </div>

          <div className="border-b border-stone-400/45 pb-1.5">
            <div className="font-extrabold text-stone-950">Amending Before Launch</div>
            <p className="text-stone-600 text-[9.2px] leading-tight">
              Pick up the blue pen to revise a pending plan. Edits more than <strong>14 days</strong> out
              keep the launch date (Luxembourg too); edits inside the last 14 days add a{' '}
              <strong>+3 day</strong> delay. Switching city models restarts notice.
            </p>
          </div>

          <div className="border-b border-stone-400/45 pb-1.5">
            <div className="font-extrabold text-stone-950">Zurich Map &amp; Gold Star Stickers</div>
            <p className="text-stone-600 text-[9.2px] leading-tight">
              Use <strong>Custom (Blank)</strong> to paint neighbourhoods zone-by-zone,{' '}
              <strong>double-tap</strong> a painted ward to clear it, and drag the{' '}
              <strong>gold star sticker</strong> onto any zone to charge <strong>+1 zone</strong>.
            </p>
          </div>

          <div>
            <div className="font-extrabold text-stone-950">Receipts &amp; Play-Map Overlays</div>
            <p className="text-stone-600 text-[9.2px] leading-tight">
              Flip to each model&apos;s <strong>Examples</strong> page to pull clipped sample
              receipts. Saved
              London rings and Zurich zones can stay pinned on the play map via the manual or{' '}
              <strong>Analytics → Boundaries</strong>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto pr-0.5">
      <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
        <h3 className="text-[14.5px] font-extrabold text-stone-950 tracking-tight leading-tight">
          FareCraft Quick Guide
        </h3>
      </div>

      <div className="space-y-2 text-[10.5px] leading-snug text-stone-800 shrink-0">
        <div className="flex items-start gap-2 border-b border-stone-400/45 pb-2">
          <div className="w-8 h-7 shrink-0 rounded bg-[#1d4ed8] text-white flex items-center justify-center font-extrabold text-[12px] shadow-sm">
            ✎
          </div>
          <div>
            <div className="font-extrabold text-stone-950">1. Tap the Blue Pen (Coil) to Edit</div>
            <p className="text-stone-600 text-[9.5px] leading-tight">
              Black ink turns <strong>faded red</strong>. Write new prices in{' '}
              <span className="font-handwriting text-[#1d4ed8] text-[12.5px] font-bold">blue ink</span>{' '}
              or tick boxes. Changed labels highlight yellow.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 border-b border-stone-400/45 pb-2">
          <div className="w-8 h-7 shrink-0 flex items-center justify-center">
            <Eraser3DSvg className="w-8 h-6" />
          </div>
          <div>
            <div className="font-extrabold text-stone-950">2. Drag the Pink Eraser to Undo</div>
            <p className="text-stone-600 text-[9.5px] leading-tight">
              Scrub across a blue entry to revert that line, or drop onto{' '}
              <strong>Cancel Draft</strong> (or tap eraser) to clear all.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <div className="w-8 h-7 shrink-0 flex items-center justify-center">
            <WoodStamp3DSvg className="w-8 h-7" />
          </div>
          <div>
            <div className="font-extrabold text-stone-950">3. Drag the Wooden Stamp to Save</div>
            <p className="text-stone-600 text-[9.5px] leading-tight">
              Check <strong>Staff Projects</strong> above, then drag the rectangular stamp onto
              the green box (or tap stamp, then box).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

interface FareTopTabsProps {
  activeTab: NotebookTabId;
  tabDirty: Partial<Record<'general' | Batch1FareModelId | 'custom', boolean>>;
  onOpenToTab: (tab: NotebookTabId, subPage?: number) => void;
  closed?: boolean;
}

export const FareTopTabs: React.FC<FareTopTabsProps> = ({
  activeTab,
  tabDirty,
  onOpenToTab,
  closed = false,
}) => {
  const activeIdx = getTabOrderIndex(activeTab);

  // Fixed 10-track grid: Help & History are permanent cream bookends (#ece4d2).
  // All 8 travelling tabs occupy permanent equal-width slots so tabs never resize or shift.
  return (
    <div className="grid grid-cols-[auto_repeat(8,minmax(0,1fr))_auto] items-end gap-[2px] pl-[18px] pr-[28px] sm:pr-[32px] -mb-[1px] relative z-10 min-h-[20px]">
      {/* Anchored left Help bookend */}
      <button
        type="button"
        onClick={() => onOpenToTab('guide', 1)}
        className={`px-1.5 py-[3px] rounded-t-[4px] border border-b-0 text-[7px] sm:text-[8px] font-extrabold tracking-tight leading-none cursor-pointer transition-colors whitespace-nowrap ${
          !closed && activeTab === 'guide'
            ? 'border-stone-700 bg-[#faf6ed] text-stone-950 shadow-[0_-2px_4px_rgba(0,0,0,0.2)]'
            : 'border-stone-700/75 bg-[#ece4d2] text-stone-900 hover:bg-[#f4eee1]'
        }`}
        title="FareCraft Quick Guide"
      >
        Help
      </button>

      {/* Fixed equal-width tracks for all 8 travelling section tabs */}
      {NOTEBOOK_TABS.map((tab, i) => {
        const isParked = !closed && i < activeIdx;
        if (!isParked) {
          return <div key={tab.id} aria-hidden="true" className="h-[1px]" />;
        }
        const isDirty = tabDirty[tab.id as 'general' | Batch1FareModelId | 'custom'];
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onOpenToTab(tab.id, 1)}
            className="relative w-full min-w-0 py-[3px] px-0.5 rounded-t-[4px] border border-b-0 border-stone-700/80 text-[6.5px] sm:text-[7.5px] font-extrabold tracking-tight leading-none cursor-pointer transition-opacity opacity-95 hover:opacity-100 truncate text-center"
            style={{
              backgroundColor: tab.tint,
              color: tab.textColor || '#1c1917',
            }}
            title={tab.label}
          >
            {tab.shortLabel}
            {isDirty && (
              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#1d4ed8] ring-1 ring-white" />
            )}
          </button>
        );
      })}

      {/* Anchored right History bookend */}
      <button
        type="button"
        onClick={() => onOpenToTab('history', 1)}
        className={`px-1.5 py-[3px] rounded-t-[4px] border border-b-0 text-[7px] sm:text-[8px] font-extrabold tracking-tight leading-none cursor-pointer transition-colors whitespace-nowrap ${
          !closed && activeTab === 'history'
            ? 'border-stone-700 bg-[#faf6ed] text-stone-950 shadow-[0_-2px_4px_rgba(0,0,0,0.2)]'
            : 'border-stone-700/75 bg-[#ece4d2] text-stone-900 hover:bg-[#f4eee1]'
        }`}
        title="Fare History"
      >
        History
      </button>
    </div>
  );
};

export const FareFloatingDragTool: React.FC<{ dragTool: DragToolState }> = ({ dragTool }) => (
  <div
    className="fixed z-[120] pointer-events-none"
    style={{
      left: dragTool.x,
      top: dragTool.y,
      transform: `translate(-50%, -50%) perspective(220px) rotateX(${Math.max(
        -16,
        Math.min(16, -dragTool.dy * 0.06)
      )}deg) rotateY(${Math.max(
        -16,
        Math.min(16, dragTool.dx * 0.06)
      )}deg) scale(${dragTool.overStampTarget || dragTool.overCancelZone ? 1.12 : 1.05})`,
    }}
  >
    {dragTool.tool === 'eraser' ? (
      <Eraser3DSvg className="w-16 h-12 drop-shadow-[0_14px_18px_rgba(0,0,0,0.5)]" />
    ) : (
      <WoodStamp3DSvg className="w-20 h-[68px] drop-shadow-[0_18px_22px_rgba(0,0,0,0.6)]" />
    )}
  </div>
);

const AGENCY_SUFFIX_RE =
  /\b(TRANSIT|AUTHORITY|COMMISSION|METRO|METROPOLITAN|RAIL|RAILWAY|TRANSPORT|EXPRESS|MOBILITY|SYSTEM|LINES|BUS|REGIONAL|DISTRICT|MUNICIPAL)\b/i;

export function splitAgencyRoundelLines(rawName: string): { top: string; bottom: string } {
  const cleaned = (rawName || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!cleaned) return { top: 'METROCRAFT', bottom: 'TRANSIT' };

  const words = cleaned.split(' ');
  if (words.length === 1) return { top: words[0], bottom: '' };

  // Prefer splitting right before the first transit/agency noun after the city name
  const suffixIdx = words.findIndex((w, i) => i > 0 && AGENCY_SUFFIX_RE.test(w));
  if (suffixIdx > 0) {
    return {
      top: words.slice(0, suffixIdx).join(' '),
      bottom: words.slice(suffixIdx).join(' '),
    };
  }

  // Fallback: balanced split putting city/leading words on top
  const splitAt = Math.ceil(words.length / 2);
  return {
    top: words.slice(0, splitAt).join(' '),
    bottom: words.slice(splitAt).join(' '),
  };
}

/**
 * Faint single-ink transit roundel watermark tilted -20deg behind open notebook pages.
 * Uses an SVG mask so the ring breaks cleanly behind the crossbar and text lets lined paper show through.
 */
export const FarePageWatermark: React.FC<{ agencyName?: string }> = ({ agencyName = '' }) => {
  const { top, bottom } = splitAgencyRoundelLines(agencyName);
  const topSize = bottom
    ? Math.max(12.5, Math.min(23, Math.floor(245 / Math.max(1, top.length))))
    : Math.max(15, Math.min(27, Math.floor(265 / Math.max(1, top.length))));
  const bottomSize = bottom
    ? Math.max(9.5, Math.min(14, Math.floor(225 / Math.max(1, bottom.length))))
    : 0;

  return (
    <div
      className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 280 230"
        className="w-[82%] max-w-[260px] opacity-[0.068]"
        role="presentation"
      >
        <defs>
          <mask id="fareRoundelWatermarkMask">
            <rect width="280" height="230" fill="black" />
            <g transform="rotate(-20 140 115)">
              <circle cx="140" cy="115" r="76" fill="none" stroke="white" strokeWidth="18" />
              <rect x="8" y="80" width="264" height="70" fill="black" />
              <rect x="14" y="86" width="252" height="58" rx="4" fill="white" />
              {bottom ? (
                <>
                  <text
                    x="140"
                    y="112"
                    textAnchor="middle"
                    fill="black"
                    fontFamily="ui-sans-serif, system-ui, sans-serif"
                    fontWeight="900"
                    fontSize={topSize}
                    letterSpacing="0.06em"
                    textLength={top.length > 15 ? 232 : undefined}
                    lengthAdjust={top.length > 15 ? 'spacingAndGlyphs' : undefined}
                  >
                    {top}
                  </text>
                  <text
                    x="140"
                    y="132"
                    textAnchor="middle"
                    fill="black"
                    fontFamily="ui-sans-serif, system-ui, sans-serif"
                    fontWeight="800"
                    fontSize={bottomSize}
                    letterSpacing="0.14em"
                    textLength={bottom.length > 18 ? 226 : undefined}
                    lengthAdjust={bottom.length > 18 ? 'spacingAndGlyphs' : undefined}
                  >
                    {bottom}
                  </text>
                </>
              ) : (
                <text
                  x="140"
                  y="124"
                  textAnchor="middle"
                  fill="black"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                  fontWeight="900"
                  fontSize={topSize}
                  letterSpacing="0.07em"
                  textLength={top.length > 14 ? 232 : undefined}
                  lengthAdjust={top.length > 14 ? 'spacingAndGlyphs' : undefined}
                >
                  {top}
                </text>
              )}
            </g>
          </mask>
        </defs>
        <rect width="280" height="230" fill="#44403c" mask="url(#fareRoundelWatermarkMask)" />
      </svg>
    </div>
  );
};
