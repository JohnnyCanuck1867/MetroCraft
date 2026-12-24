import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FareNotebookSnapshot, GameState, LondonRingPreview } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  applyFareSnapshotToGameState,
  buildPendingFareChange,
  cloneSnapshot,
  computeEffectiveFareDay,
  formatGameDateShort,
  getLondonZoneCenter,
  getModelLabel,
  isLuxNoticeLocked,
  normalizeLondonRadii,
  projectFareImpact,
  resolveModelPricing,
  snapshotFromGameState,
  summarizeDraftChanges,
} from '../../../engine/fareModels';
import { ENGRAVED_ON_GUNMETAL_STYLE, GUNMETAL_PLATE_BG } from '../../console/consoleTokens';
import { FareGeneralPage } from './FareGeneralPage';
import { FareCityPage, renderRectangularStampImprint } from './FareCityPage';
import { Eraser3DSvg, WoodStamp3DSvg } from './FareToolArt';
import { FarePageFooter } from './FareInkFields';
import { FaresPolicyPatch } from '../FaresTab';

import { ChevronLeft, X } from 'lucide-react';

export type NotebookTabId = 'guide' | 'general' | Batch1FareModelId;

interface FareNotebookProps {
  gameState: GameState;
  onUpdatePolicies: (patch: FaresPolicyPatch) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onToast?: (msg: string) => void;
  showSandboxTabs?: boolean;
  onToggleSandboxTabs?: () => void;
  onCloseModal?: () => void;
  onPreviewLondonMap?: (preview: LondonRingPreview) => void;
}

interface DragToolState {
  tool: 'eraser' | 'stamp';
  x: number;
  y: number;
  dx: number;
  dy: number;
  overStampTarget: boolean;
  overCancelZone: boolean;
}

const BOOK_PAGES: { tab: NotebookTabId; subPage: number; nextLabel: string }[] = [
  { tab: 'guide', subPage: 1, nextLabel: 'Next – General' },      // Page 01
  { tab: 'general', subPage: 1, nextLabel: 'Cont.' },             // Page 02
  { tab: 'general', subPage: 2, nextLabel: 'Cont.' },             // Page 03
  { tab: 'general', subPage: 3, nextLabel: 'Next – Toronto' },    // Page 04
  { tab: 'toronto', subPage: 1, nextLabel: 'Cont.' },             // Page 05
  { tab: 'toronto', subPage: 2, nextLabel: 'Next – Sydney' },     // Page 06
  { tab: 'sydney', subPage: 1, nextLabel: 'Cont.' },              // Page 07
  { tab: 'sydney', subPage: 2, nextLabel: 'Next – DC' },          // Page 08
  { tab: 'dc', subPage: 1, nextLabel: 'Cont.' },                  // Page 09
  { tab: 'dc', subPage: 2, nextLabel: 'Next – Luxembourg' },      // Page 10
  { tab: 'luxembourg', subPage: 1, nextLabel: 'Cont.' },          // Page 11
  { tab: 'luxembourg', subPage: 2, nextLabel: 'Next – London' },  // Page 12
  { tab: 'london', subPage: 1, nextLabel: 'Cont.' },              // Page 13
  { tab: 'london', subPage: 2, nextLabel: 'Cont.' },              // Page 14
  { tab: 'london', subPage: 3, nextLabel: 'End' },                // Page 15
];

const MAX_BOOK_PAGE = BOOK_PAGES.length;

function getBookPageForTab(tab: NotebookTabId, subPage = 1): number {
  const idx = BOOK_PAGES.findIndex((p) => p.tab === tab && p.subPage === subPage);
  return idx >= 0 ? idx + 1 : 1;
}

const NOTEBOOK_TABS: { id: NotebookTabId; label: string; tint: string }[] = [
  { id: 'general', label: 'General', tint: '#f1eee4' },
  { id: 'toronto', label: FARE_MODEL_PRESETS.toronto.tabLabel, tint: FARE_MODEL_PRESETS.toronto.tabTint },
  { id: 'sydney', label: FARE_MODEL_PRESETS.sydney.tabLabel, tint: FARE_MODEL_PRESETS.sydney.tabTint },
  { id: 'dc', label: FARE_MODEL_PRESETS.dc.tabLabel, tint: FARE_MODEL_PRESETS.dc.tabTint },
  { id: 'luxembourg', label: FARE_MODEL_PRESETS.luxembourg.tabLabel, tint: FARE_MODEL_PRESETS.luxembourg.tabTint },
  { id: 'london', label: FARE_MODEL_PRESETS.london.tabLabel, tint: FARE_MODEL_PRESETS.london.tabTint },
];

export const FareNotebook: React.FC<FareNotebookProps> = ({
  gameState,
  onUpdatePolicies,
  onDirtyChange,
  onToast,
  showSandboxTabs = false,
  onToggleSandboxTabs,
  onCloseModal,
  onPreviewLondonMap,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [bookPage, setBookPage] = useState(1);

  const currentSlot = BOOK_PAGES[Math.max(0, Math.min(MAX_BOOK_PAGE - 1, bookPage - 1))];
  const activeTab = currentSlot.tab;
  const activeSubPage = currentSlot.subPage;

  const [editMode, setEditMode] = useState(false);
  const [orig, setOrig] = useState<FareNotebookSnapshot>(() => snapshotFromGameState(gameState));
  const [draft, setDraft] = useState<FareNotebookSnapshot>(() => snapshotFromGameState(gameState));
  const [dragTool, setDragTool] = useState<DragToolState | null>(null);
  const [stampArmed, setStampArmed] = useState(false);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [stampedMark, setStampedMark] = useState<{ day: number; label: string; effectiveDay: number } | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const lastScrubKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!editMode) {
      const fresh = snapshotFromGameState(gameState);
      setOrig(fresh);
      setDraft(cloneSnapshot(fresh));
    }
  }, [
    editMode,
    gameState.activeFareModel,
    gameState.baseFare,
    gameState.transferPolicy,
    gameState.regionalCoFare,
    gameState.dayPassEnabled,
    gameState.dayPassPrice,
    gameState.weeklyPassPrice,
    gameState.monthlyPassPrice,
    gameState.passPolicy,
    gameState.fareCapMode,
    gameState.fareCapValue,
    gameState.fareTransitionNotice,
    gameState.paymentMethods?.cash,
    gameState.paymentMethods?.smartcard,
    gameState.paymentMethods?.tapCard,
    gameState.smartcardName,
  ]);

  const summary = useMemo(() => summarizeDraftChanges(orig, draft), [orig, draft]);
  const hasUnsaved = summary.changedKeys.length > 0;
  const projection = useMemo(() => projectFareImpact(orig, draft), [orig, draft]);

  useEffect(() => {
    onDirtyChange?.(hasUnsaved);
    return () => {
      onDirtyChange?.(false);
    };
  }, [hasUnsaved, onDirtyChange]);

  const triggerFlash = (key: string) => {
    setFlashKey(key);
    window.setTimeout(() => {
      setFlashKey((curr) => (curr === key ? null : curr));
    }, 360);
  };

  const revertSingleField = (fieldKey: string) => {
    setDraft((prev) => {
      const next = cloneSnapshot(prev);
      if (fieldKey === 'pay_cash') next.paymentMethods.cash = orig.paymentMethods.cash;
      else if (fieldKey === 'pay_smartcard') next.paymentMethods.smartcard = orig.paymentMethods.smartcard;
      else if (fieldKey === 'smartcard_name') next.smartcardName = orig.smartcardName;
      else if (fieldKey === 'pay_tap') next.paymentMethods.tapCard = orig.paymentMethods.tapCard;
      else if (fieldKey === 'regional_cofare') next.regionalCoFare = orig.regionalCoFare;
      else if (fieldKey === 'transfer_policy') next.transferPolicy = orig.transferPolicy;
      else if (fieldKey === 'pass_day') next.dayPassEnabled = orig.dayPassEnabled;
      else if (fieldKey === 'pass_policy') next.passPolicy = orig.passPolicy;
      else if (fieldKey === 'cap_mode') next.fareCapMode = orig.fareCapMode;
      else if (fieldKey === 'notice_period') next.fareTransitionNotice = orig.fareTransitionNotice;
      else if (fieldKey.startsWith('model_')) {
        next.activeFareModel = orig.activeFareModel;
      } else if (fieldKey.endsWith('_base')) {
        next.baseFare = orig.baseFare;
        const id = fieldKey.replace('_base', '') as Batch1FareModelId;
        if (next.fareModelPricing[id]) next.fareModelPricing[id]!.baseFare = resolveModelPricing(orig, id).baseFare;
      } else if (fieldKey.endsWith('_day')) {
        next.dayPassPrice = orig.dayPassPrice;
        const id = fieldKey.replace('_day', '') as Batch1FareModelId;
        if (next.fareModelPricing[id]) next.fareModelPricing[id]!.dayPassPrice = resolveModelPricing(orig, id).dayPassPrice;
      } else if (fieldKey.endsWith('_weekly')) {
        next.weeklyPassPrice = orig.weeklyPassPrice;
        const id = fieldKey.replace('_weekly', '') as Batch1FareModelId;
        if (next.fareModelPricing[id]) next.fareModelPricing[id]!.weeklyPassPrice = resolveModelPricing(orig, id).weeklyPassPrice;
      } else if (fieldKey.endsWith('_monthly')) {
        next.monthlyPassPrice = orig.monthlyPassPrice;
        const id = fieldKey.replace('_monthly', '') as Batch1FareModelId;
        if (next.fareModelPricing[id]) next.fareModelPricing[id]!.monthlyPassPrice = resolveModelPricing(orig, id).monthlyPassPrice;
      } else if (fieldKey.endsWith('_cap')) {
        next.fareCapValue = orig.fareCapValue;
        const id = fieldKey.replace('_cap', '') as Batch1FareModelId;
        if (next.fareModelPricing[id]) next.fareModelPricing[id]!.fareCapValue = resolveModelPricing(orig, id).fareCapValue;
      } else if (fieldKey.startsWith('sydney_')) {
        const k = fieldKey.replace('sydney_', '') as 'busMultiplier' | 'streetcarMultiplier' | 'lrtMultiplier' | 'subwayMultiplier';
        next.fareModelPricing.sydney = {
          ...resolveModelPricing(next, 'sydney'),
          [k]: resolveModelPricing(orig, 'sydney')[k],
        };
      } else if (fieldKey.startsWith('dc_')) {
        const k = fieldKey.replace('dc_', '') as 'perTileRate' | 'peakSurchargePct' | 'offPeakDiscountPct';
        next.fareModelPricing.dc = {
          ...resolveModelPricing(next, 'dc'),
          [k]: resolveModelPricing(orig, 'dc')[k],
        };
      } else if (fieldKey === 'london_londonZoneCount' || fieldKey === 'london_londonZoneRadii') {
        const origLon = resolveModelPricing(orig, 'london');
        next.fareModelPricing.london = {
          ...resolveModelPricing(next, 'london'),
          londonZoneCount: origLon.londonZoneCount,
          londonZoneRadii: origLon.londonZoneRadii ? [...origLon.londonZoneRadii] : undefined,
        };
      } else if (fieldKey === 'london_londonExtraZoneFee') {
        next.fareModelPricing.london = {
          ...resolveModelPricing(next, 'london'),
          londonExtraZoneFee: resolveModelPricing(orig, 'london').londonExtraZoneFee,
        };
      } else if (fieldKey === 'london_londonFlatBusFare') {
        next.fareModelPricing.london = {
          ...resolveModelPricing(next, 'london'),
          londonFlatBusFare: resolveModelPricing(orig, 'london').londonFlatBusFare,
        };
      }
      return next;
    });
    triggerFlash(fieldKey);
  };

  const handleTogglePen = () => {
    if (!isOpen) {
      setIsOpen(true);
      setBookPage(getBookPageForTab('general', 1));
    }
    if (!editMode) {
      const fresh = snapshotFromGameState(gameState);
      setOrig(fresh);
      setDraft(cloneSnapshot(fresh));
      setEditMode(true);
      setStampArmed(false);
      setShowCancelConfirm(false);
    } else if (hasUnsaved) {
      setShowCancelConfirm(true);
    } else {
      setEditMode(false);
      setStampArmed(false);
    }
  };

  const discardDraftAndExitEdit = () => {
    const fresh = snapshotFromGameState(gameState);
    setOrig(fresh);
    setDraft(cloneSnapshot(fresh));
    setEditMode(false);
    setStampArmed(false);
    setShowCancelConfirm(false);
    onToast?.('Fare draft erased — pen returned to coil.');
  };

  const approveWithStamp = () => {
    if (!hasUnsaved) return;
    const clampedDraft =
      orig.activeFareModel !== 'luxembourg' &&
      draft.activeFareModel === 'luxembourg' &&
      isLuxNoticeLocked(draft.fareTransitionNotice)
        ? { ...draft, fareTransitionNotice: '2m' as const }
        : draft;
    const eff = computeEffectiveFareDay(gameState.day, clampedDraft.fareTransitionNotice);
    const proj = projectFareImpact(orig, clampedDraft);
    const sum = summarizeDraftChanges(orig, clampedDraft);

    if (clampedDraft.fareTransitionNotice === 'instant' || eff.effectiveDay <= Math.floor(gameState.day)) {
      applyFareSnapshotToGameState(gameState, clampedDraft, {
        label: sum.label,
        revDeltaPct: proj.revDeltaPct,
        paxDeltaPct: proj.paxDeltaPct,
        rushed: eff.rushed,
        applyRepPenalty: true,
      });
      onUpdatePolicies({ baseFare: gameState.baseFare });
      const fresh = snapshotFromGameState(gameState);
      setOrig(fresh);
      setDraft(cloneSnapshot(fresh));
      setStampedMark({ day: Math.floor(gameState.day), label: sum.label, effectiveDay: eff.effectiveDay });
      onToast?.(`Approved: ${sum.label} (effective immediately).`);
    } else {
      const pending = buildPendingFareChange(gameState.day, orig, clampedDraft);
      gameState.pendingFareChange = pending;
      onUpdatePolicies({});
      setOrig(cloneSnapshot(clampedDraft));
      setDraft(cloneSnapshot(clampedDraft));
      setStampedMark({ day: Math.floor(gameState.day), label: pending.label, effectiveDay: pending.effectiveDay });
      onToast?.(`Approved: ${pending.label} — takes effect ${formatGameDateShort(pending.effectiveDay)}.`);
    }
    setEditMode(false);
    setStampArmed(false);
    setShowCancelConfirm(false);
  };

  const handleActivateCityModel = (id: Batch1FareModelId) => {
    setDraft((prev) => {
      if (prev.activeFareModel === id) {
        return { ...prev, activeFareModel: orig.activeFareModel };
      }
      const mp = resolveModelPricing(prev, id);
      const bumpNotice =
        id === 'luxembourg' &&
        orig.activeFareModel !== 'luxembourg' &&
        isLuxNoticeLocked(prev.fareTransitionNotice);
      return {
        ...prev,
        activeFareModel: id,
        baseFare: id === 'luxembourg' ? 0 : mp.baseFare,
        dayPassPrice: id === 'luxembourg' ? 0 : mp.dayPassPrice,
        weeklyPassPrice: id === 'luxembourg' ? 0 : mp.weeklyPassPrice,
        monthlyPassPrice: id === 'luxembourg' ? 0 : mp.monthlyPassPrice,
        fareCapValue: id === 'luxembourg' ? 0 : mp.fareCapValue,
        ...(bumpNotice ? { fareTransitionNotice: '2m' as const } : {}),
        ...(id === 'london'
          ? {
              fareModelPricing: {
                ...prev.fareModelPricing,
                london: {
                  ...mp,
                  londonZoneCount: mp.londonZoneCount ?? 4,
                  londonZoneRadii: normalizeLondonRadii(mp.londonZoneRadii, mp.londonZoneCount ?? 4),
                  londonExtraZoneFee: mp.londonExtraZoneFee ?? 1.25,
                  londonFlatBusFare: mp.londonFlatBusFare ?? true,
                },
              },
            }
          : {}),
      };
    });
  };

  useEffect(() => {
    if (!dragTool) return;

    const handleMove = (e: PointerEvent) => {
      const start = dragStartRef.current;
      const dx = start ? e.clientX - start.x : 0;
      const dy = start ? e.clientY - start.y : 0;
      if (start && Math.hypot(dx, dy) > 6) start.moved = true;

      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const overStamp = Boolean(el?.closest?.('[data-stamp-target="true"]'));
      const overCancel = Boolean(el?.closest?.('[data-cancel-drop="true"]'));

      if (dragTool.tool === 'eraser') {
        const fieldEl = el?.closest?.('[data-fare-field]') as HTMLElement | null;
        const fk = fieldEl?.getAttribute('data-fare-field');
        if (fk && fk !== lastScrubKeyRef.current) {
          lastScrubKeyRef.current = fk;
          revertSingleField(fk);
        } else if (!fk) {
          lastScrubKeyRef.current = null;
        }
      }

      setDragTool((prev) =>
        prev
          ? { ...prev, x: e.clientX, y: e.clientY, dx, dy, overStampTarget: overStamp, overCancelZone: overCancel }
          : null
      );
    };

    const handleUp = (e: PointerEvent) => {
      const moved = dragStartRef.current?.moved ?? false;
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const droppedOnStamp = Boolean(el?.closest?.('[data-stamp-target="true"]'));
      const droppedOnCancel = Boolean(el?.closest?.('[data-cancel-drop="true"]'));

      if (dragTool.tool === 'stamp') {
        if (moved && droppedOnStamp && hasUnsaved) approveWithStamp();
        else if (!moved && hasUnsaved) setStampArmed((v) => !v);
      } else if (dragTool.tool === 'eraser') {
        if (moved && droppedOnCancel) discardDraftAndExitEdit();
        else if (!moved && editMode) {
          if (hasUnsaved) setShowCancelConfirm(true);
          else setEditMode(false);
        }
      }

      lastScrubKeyRef.current = null;
      dragStartRef.current = null;
      setDragTool(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragTool, hasUnsaved, editMode, draft, orig]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editMode) {
        if (hasUnsaved) setShowCancelConfirm(true);
        else setEditMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode, hasUnsaved]);

  const startToolDrag = (tool: 'eraser' | 'stamp', e: React.PointerEvent) => {
    if (tool === 'stamp' && !hasUnsaved) return;
    if (tool === 'eraser' && !editMode) return;
    e.preventDefault();
    dragStartRef.current = { x: e.clientX, y: e.clientY, moved: false };
    lastScrubKeyRef.current = null;
    setDragTool({
      tool,
      x: e.clientX,
      y: e.clientY,
      dx: 0,
      dy: 0,
      overStampTarget: false,
      overCancelZone: false,
    });
  };

  const pending = gameState.pendingFareChange;
  const activeModelDisplay = getModelLabel(orig.activeFareModel);
  const hasProjLive = hasUnsaved || Boolean(pending);
  const projRev = hasUnsaved ? projection.revDeltaPct : pending ? pending.projectedRevPct : 0;
  const projPax = hasUnsaved ? projection.paxDeltaPct : pending ? pending.projectedPaxPct : 0;
  const effPreview = computeEffectiveFareDay(gameState.day, draft.fareTransitionNotice);

  const openToTab = (tab: NotebookTabId, subPage = 1) => {
    setIsOpen(true);
    setBookPage(getBookPageForTab(tab, subPage));
  };

  const goToBookPage = (bp: number) => {
    setBookPage(Math.max(1, Math.min(MAX_BOOK_PAGE, bp)));
  };

  // Dynamic open-book left page stack thickness: grows thicker deeper in the book (2px -> 14px)
  const leftStackWidthPx = Math.round(2 + ((bookPage - 1) / Math.max(1, MAX_BOOK_PAGE - 1)) * 12);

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

  // Fixed-size rectangular approval box matching the wooden stamp's stamping face
  const renderStampTarget = () => (
    <div className="pt-1 pb-1 flex justify-center shrink-0">
      <button
        type="button"
        data-stamp-target="true"
        disabled={!hasUnsaved}
        onClick={() => {
          if (hasUnsaved) approveWithStamp();
        }}
        className={`relative w-[192px] h-[34px] px-2 border-2 border-dashed rounded-[2px] flex items-center justify-center gap-2 transition-all ${
          stampArmed && hasUnsaved
            ? 'border-[#15803d] bg-[#dcfce7]/85 ring-2 ring-[#15803d]/40 cursor-pointer'
            : hasUnsaved
            ? 'border-[#15803d]/85 bg-[#f0fdf4]/65 hover:bg-[#dcfce7]/70 cursor-pointer'
            : 'border-stone-400/65 bg-transparent cursor-default'
        }`}
      >
        {stampedMark && !hasUnsaved ? (
          renderRectangularStampImprint(stampedMark.effectiveDay)
        ) : hasUnsaved ? (
          <span className="text-[8.5px] font-extrabold uppercase tracking-[0.11em] text-[#166534] whitespace-nowrap">
            Stamp Here · Eff. {formatGameDateShort(effPreview.effectiveDay)}
          </span>
        ) : (
          <span className="text-[8px] font-extrabold uppercase tracking-[0.14em] text-stone-400 whitespace-nowrap">
            Stamp Approval Box
          </span>
        )}
      </button>
    </div>
  );

  const renderPageContent = () => {
    if (activeTab === 'guide') {
      return (
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
          <div className="border-b-2 border-stone-900 pb-0.5 pr-16 shrink-0">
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
    }

    if (activeTab === 'general') {
      return (
        <FareGeneralPage
          page={activeSubPage}
          currentDay={gameState.day}
          orig={orig}
          draft={draft}
          editMode={editMode}
          flashKey={flashKey}
          pendingFareChange={gameState.pendingFareChange}
          fareChangeLog={gameState.fareChangeLog}
          onUpdateDraft={(fn) => setDraft(fn)}
          onCancelPending={() => {
            gameState.pendingFareChange = null;
            onUpdatePolicies({});
            onToast?.('Scheduled fare change voided.');
          }}
        />
      );
    }

    return (
      <FareCityPage
        gameState={gameState}
        modelId={activeTab}
        page={activeSubPage}
        orig={orig}
        draft={draft}
        editMode={editMode}
        flashKey={flashKey}
        onActivateModel={handleActivateCityModel}
        onUpdateDraft={(fn) => setDraft(fn)}
        onPreviewLondonMap={() => {
          const origLon = resolveModelPricing(orig, 'london');
          const draftLon = resolveModelPricing(draft, 'london');
          const zoneCount = draftLon.londonZoneCount ?? 4;
          const center = getLondonZoneCenter(gameState);
          onPreviewLondonMap?.({
            centerX: center.x,
            centerY: center.y,
            zoneCount,
            liveRadii: normalizeLondonRadii(origLon.londonZoneRadii, origLon.londonZoneCount ?? 4),
            draftRadii: normalizeLondonRadii(draftLon.londonZoneRadii, zoneCount),
          });
        }}
      />
    );
  };

  const coils = Array.from({ length: 12 }, (_, i) => i);

  return (
    <div className="relative space-y-2 select-none">
      {/* SLEEK TOP GUNMETAL BEZEL: [3/4 Pink Eraser] [Stacked LCDs] [3/4 Wooden Rectangular Stamp] */}
      <div
        className="relative rounded-xl border border-zinc-950 p-1.5 shadow-[0_6px_16px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] grid grid-cols-[58px_minmax(0,1fr)_62px] sm:grid-cols-[68px_minmax(0,1fr)_72px] gap-1.5 items-stretch"
        style={{ backgroundImage: GUNMETAL_PLATE_BG }}
      >
        {/* LEFT BAY: 3/4 Beveled Pink Rubber Eraser (no label) */}
        <div className="rounded-lg bg-[#0d1218] border border-zinc-950 shadow-[inset_0_3px_6px_rgba(0,0,0,0.88)] flex items-center justify-center p-1">
          <button
            type="button"
            disabled={!editMode}
            onPointerDown={(e) => startToolDrag('eraser', e)}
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
                  Current Fare Model:
                </span>
                {onCloseModal && !showSandboxTabs && (
                  <button
                    type="button"
                    onClick={onCloseModal}
                    aria-label="Close"
                    title="Close Fare Policy"
                    className="inline-flex items-center justify-center w-[18px] h-[16px] rounded border border-zinc-950 bg-[#273142] hover:bg-[#334155] text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] cursor-pointer shrink-0"
                  >
                    <X className="w-2.5 h-2.5" />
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
            onPointerDown={(e) => startToolDrag('stamp', e)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && hasUnsaved) {
                e.preventDefault();
                approveWithStamp();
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

      {/* Cancel-draft drop strip (visible while dragging eraser) */}
      {dragTool?.tool === 'eraser' && (
        <div
          data-cancel-drop="true"
          className={`rounded-lg border-2 border-dashed py-1 text-center text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
            dragTool.overCancelZone
              ? 'border-pink-400 bg-pink-500/30 text-pink-100'
              : 'border-pink-300/60 bg-slate-900/80 text-pink-200'
          }`}
        >
          Drop Eraser Here to Cancel Draft
        </div>
      )}

      {/* NOTEBOOK BODY: Closed Cover OR Open Coiled Pages */}
      {!isOpen ? (
        <div className="relative flex items-stretch justify-center pr-[28px] sm:pr-[32px]">
          <div className="w-5 shrink-0 flex flex-col justify-evenly py-3 -mr-2.5 z-20 pointer-events-none">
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

          <button
            type="button"
            onClick={() => openToTab('guide', 1)}
            className="relative flex-1 h-[456px] rounded-r-xl rounded-l-sm border-2 border-[#0b1220] text-left p-4 pl-6 flex flex-col justify-between cursor-pointer transition-transform hover:scale-[1.005] active:scale-[0.995] shadow-[0_14px_28px_rgba(0,0,0,0.62)]"
            style={{
              background:
                'repeating-linear-gradient(45deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 2px, transparent 2px, transparent 5px), linear-gradient(145deg, #25344d 0%, #172235 55%, #101827 100%)',
            }}
          >
            <div className="border border-[#d8c89e]/35 rounded-md p-3.5 h-full flex flex-col justify-between">
              <div className="text-[9px] font-mono-num uppercase tracking-[0.22em] text-[#d8c89e]/75">
                MetroCraft Authority · Sandbox
              </div>
              <div className="my-auto py-3 text-center space-y-2">
                <div className="mx-auto w-12 h-12 rounded-full border-2 border-[#d8c89e]/55 flex items-center justify-center font-display font-extrabold text-lg tracking-tighter text-[#e7dcc0]/90 shadow-inner">
                  MC
                </div>
                <div className="font-display font-extrabold text-base sm:text-lg tracking-tight text-[#f1e9d2]">
                  Fare Tariff &amp; Policy Guide
                </div>
                <div className="text-[9.5px] font-mono-num uppercase tracking-[0.16em] text-[#d8c89e]/65">
                  Tap Cover or Side Tab to Open
                </div>
              </div>
              <div className="flex items-center justify-between text-[8.5px] font-mono-num text-[#d8c89e]/55">
                <span>VOL. I · SANDBOX</span>
                <span>COVER ART TBD</span>
              </div>
            </div>
          </button>

          <div className="absolute right-0 top-2.5 bottom-2.5 w-[28px] sm:w-[32px] flex flex-col gap-1 z-10">
            {NOTEBOOK_TABS.map((tab) => {
              const tabDirty = summary.tabDirty[tab.id as 'general' | Batch1FareModelId];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => openToTab(tab.id, 1)}
                  className="relative flex-1 rounded-r-md border border-l-0 border-stone-700/90 flex items-center justify-center cursor-pointer transition-transform hover:translate-x-0.5 shadow-[3px_2px_6px_rgba(0,0,0,0.45)]"
                  style={{ backgroundColor: tab.tint, writingMode: 'vertical-rl' }}
                >
                  <span className="text-[9.5px] font-extrabold tracking-tight text-stone-900 leading-none py-1">
                    {tab.label}
                  </span>
                  {tabDirty && (
                    <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#1d4ed8]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="relative flex items-stretch pr-[27px] sm:pr-[31px]">
          {/* LEFT OPEN-BOOK BACKSIDE PAGE STACK (grows progressively thicker deeper in book) */}
          <div
            className="shrink-0 rounded-l-[3px] border border-r-0 border-stone-700/90 shadow-[-3px_6px_12px_rgba(0,0,0,0.4)] transition-[width] duration-200"
            style={{
              width: `${leftStackWidthPx}px`,
              background:
                'repeating-linear-gradient(90deg, #e7e1d3 0px, #e7e1d3 1px, #cdc5b4 2px), linear-gradient(90deg, #d8d1c2 0%, #f1ece0 100%)',
            }}
            aria-hidden="true"
          />

          {/* LEFT SPIRAL COIL + Blue BIC Pen slid BEHIND coils (disappears while editing!) */}
          <div className="relative w-5 shrink-0 -mx-2 z-20 flex flex-col justify-evenly py-2.5">
            {/* Pen barrel sits behind coils (z-10) & disappears when picked up */}
            {!editMode ? (
              <button
                type="button"
                onClick={handleTogglePen}
                aria-label="Pick up blue pen to edit fare book"
                title="Tap blue pen to amend fares"
                className="absolute left-1/2 -translate-x-1/2 top-2 bottom-3 w-[11px] z-10 rounded-full cursor-pointer transition-transform hover:-translate-y-1 shadow-[0_4px_8px_rgba(0,0,0,0.55)]"
                style={{
                  background: 'linear-gradient(90deg, #172554 0%, #2563eb 42%, #1d4ed8 72%, #0f172a 100%)',
                }}
              >
                {/* Cap & BIC-style clip hooked over the top coil ring */}
                <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-[11px] h-8 rounded-t-full bg-gradient-to-r from-[#1d4ed8] via-[#3b82f6] to-[#172554]" />
                <span className="absolute top-0 -right-[3px] w-[3px] h-9 rounded-full bg-gradient-to-b from-slate-100 to-slate-400 border border-slate-600/50 z-30" />
                {/* Nib cone */}
                <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-2 h-3 rounded-b-full bg-gradient-to-b from-slate-200 to-slate-500 border border-slate-700" />
              </button>
            ) : (
              /* Subtle empty clip slot so players can tap coil top to return pen */
              <button
                type="button"
                onClick={handleTogglePen}
                aria-label="Put blue pen back in coil"
                title="Tap here to return pen & exit edit mode"
                className="absolute left-1/2 -translate-x-1/2 top-1 w-4 h-7 z-30 rounded-sm border border-dashed border-[#60a5fa]/85 bg-[#1d4ed8]/25 cursor-pointer hover:bg-[#1d4ed8]/40"
              />
            )}

            {/* Metal wire coil rings crossing IN FRONT of pen barrel (z-20) */}
            <div className="relative z-20 flex-1 flex flex-col justify-evenly pointer-events-none">
              {coils.map((c) => (
                <div
                  key={c}
                  className="h-[7px] rounded-full border border-zinc-950"
                  style={{
                    background: 'linear-gradient(180deg, #f1f5f9 0%, #64748b 48%, #1e293b 100%)',
                    boxShadow: '0 2px 3px rgba(0,0,0,0.58)',
                  }}
                />
              ))}
            </div>
          </div>

          {/* RIGHT OPEN PRINTED PAPER SHEET — strictly fixed height, zero resizing */}
          <div
            className="relative flex-1 min-w-0 h-[456px] overflow-hidden rounded-r-[4px] border border-stone-700 pl-4 pr-2.5 py-2.5 flex flex-col shadow-[0_10px_22px_rgba(0,0,0,0.52),inset_6px_0_10px_rgba(0,0,0,0.1)]"
            style={{
              background:
                'repeating-linear-gradient(180deg, transparent 0px, transparent 21px, rgba(120,113,108,0.13) 22px), linear-gradient(180deg, #faf6ed 0%, #f3eee1 100%)',
            }}
          >
            {/* Clean top-right Close Book action */}
            <button
              type="button"
              onClick={() => {
                if (hasUnsaved) setShowCancelConfirm(true);
                else {
                  setEditMode(false);
                  setIsOpen(false);
                }
              }}
              className="absolute top-2 right-2.5 z-10 text-[8.5px] font-mono-num uppercase tracking-wider text-stone-500 hover:text-stone-900 underline whitespace-nowrap cursor-pointer"
            >
              Close Book
            </button>

            {renderPageContent()}

            {/* Fixed-position Stamp Approval Box ALWAYS above the footer */}
            {renderStampTarget()}

            {/* Continuous Page XX footer with Cont. / Next – Section labels */}
            <FarePageFooter
              bookPage={bookPage}
              maxPage={MAX_BOOK_PAGE}
              nextLabel={currentSlot.nextLabel}
              onPrev={() => goToBookPage(bookPage - 1)}
              onNext={() => goToBookPage(bookPage + 1)}
            />

            {/* Unsaved draft confirmation slip */}
            {showCancelConfirm && (
              <div className="absolute inset-0 bg-stone-950/45 flex items-center justify-center p-4 rounded-r-[4px] z-30">
                <div className="w-full max-w-[250px] bg-[#faf6ed] border-2 border-stone-900 shadow-[0_12px_28px_rgba(0,0,0,0.5)] p-3 space-y-2 text-stone-900">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider border-b border-stone-700 pb-1">
                    Unsaved Blue-Ink Draft
                  </div>
                  <p className="text-[10.5px] leading-snug text-stone-700">
                    You have <strong>{summary.changedKeys.length}</strong> unapproved edit
                    {summary.changedKeys.length === 1 ? '' : 's'}. Keep editing or discard?
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(false)}
                      className="py-1 border border-stone-800 bg-white text-[10px] font-extrabold uppercase cursor-pointer hover:bg-stone-100"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={discardDraftAndExitEdit}
                      className="py-1 border border-[#b91c1c] bg-[#b91c1c] text-white text-[10px] font-extrabold uppercase cursor-pointer hover:bg-[#991b1b]"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT-EDGE PROTRUDING VERTICAL EAST-UP TABS (die-cut seamless active tab) */}
          <div className="absolute right-0 top-2 bottom-2 w-[27px] sm:w-[31px] flex flex-col gap-1 z-20">
            {NOTEBOOK_TABS.map((tab) => {
              const isAct = activeTab === tab.id;
              const tabDirty = summary.tabDirty[tab.id as 'general' | Batch1FareModelId];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => openToTab(tab.id, 1)}
                  className={`relative flex-1 rounded-r-md flex items-center justify-center cursor-pointer transition-transform ${
                    isAct
                      ? 'border border-l-0 border-stone-700 -ml-[1px] z-30 shadow-[3px_2px_6px_rgba(0,0,0,0.32)]'
                      : 'border border-l-0 border-stone-700/75 opacity-85 hover:opacity-100 hover:translate-x-0.5 shadow-[2px_2px_5px_rgba(0,0,0,0.4)]'
                  }`}
                  style={{
                    background: isAct
                      ? `linear-gradient(90deg, #f3eee1 0%, ${tab.tint} 28%)`
                      : tab.tint,
                    writingMode: 'vertical-rl',
                  }}
                >
                  <span className="text-[9.5px] font-extrabold tracking-tight text-stone-900 leading-none py-1">
                    {tab.label}
                  </span>
                  {tabDirty && (
                    <span
                      className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#1d4ed8] ring-1 ring-white"
                      title="Unsaved changes on this tab"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* POINTER-FOLLOWING 3D FLOATING ERASER / WOODEN RECTANGULAR STAMP */}
      {dragTool && (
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
      )}
    </div>
  );
};
