import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FareNotebookSnapshot, GameState, LondonRingPreview, RiderGroupId, ZurichZonePreview } from '../../../types/game';
import {
  Batch1FareModelId,
  applyFareSnapshotToGameState,
  buildCustomReceiptDeck,
  buildPendingFareChange,
  clampZurichZoneCount,
  cloneSnapshot,
  computeEffectiveFareDay,
  countUnassignedZurichWards,
  formatGameDateShort,
  getLondonZoneCenter,
  getModelLabel,
  getZurichCoreWardId,
  hasAnyConcessionEnabled,
  isLuxNoticeLocked,
  isZurichCoFareLocked,
  normalizeLondonRadii,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
  projectFareImpact,
  resolveConcessionSettings,
  resolveModelPricing,
  snapshotFromGameState,
  summarizeDraftChanges,
  validateCustomFareScheme,
} from '../../../engine/fareModels';
import { FareGeneralPage } from './FareGeneralPage';
import { FareCityPage, renderRectangularStampImprint } from './FareCityPage';
import { FareCustomPage } from './FareCustomPage';
import { FareCustomBooklet } from './FareCustomBooklet';
import { FareClippedReceiptPage } from './FareIdealClipReceipts';
import { FareHistoryCheckoutCard } from './FareHistoryCheckoutCard';
import { BluePenSvg } from './FareToolArt';
import { FarePageFooter, PendingPreviewContext } from './FareInkFields';
import { FaresPolicyPatch } from '../FaresTab';
import {
  CustomPageSection,
  DragToolState,
  NOTEBOOK_TABS,
  NotebookTabId,
  activateCityModelOnDraft,
  buildBookPages,
  getBookPageForCustomSection,
  getBookPageForTab,
  getCustomWorksheetSections,
  getTabOrderIndex,
  revertFareSnapshotField,
} from './fareNotebookHelpers';
import {
  FareClosedCover,
  FareFloatingDragTool,
  FarePageWatermark,
  FareQuickGuidePage,
  FareTopBezel,
  FareTopTabs,
} from './FareNotebookChrome';
import {
  FareSampleReceiptOverlay,
  computeSampleReceipt,
  generateReceiptSerial,
} from './FareSampleReceipt';

export type { NotebookTabId };

interface FareNotebookProps {
  gameState: GameState;
  onUpdatePolicies: (patch: FaresPolicyPatch) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onToast?: (msg: string) => void;
  showSandboxTabs?: boolean;
  onToggleSandboxTabs?: () => void;
  onCloseModal?: () => void;
  onPreviewLondonMap?: (preview: LondonRingPreview) => void;
  onPreviewZurichMap?: (preview: ZurichZonePreview) => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
}

export const FareNotebook: React.FC<FareNotebookProps> = ({
  gameState,
  onUpdatePolicies,
  onDirtyChange,
  onToast,
  showSandboxTabs = false,
  onToggleSandboxTabs,
  onCloseModal,
  onPreviewLondonMap,
  onPreviewZurichMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [bookPage, setBookPage] = useState(1);

  const [editMode, setEditMode] = useState(false);
  const [orig, setOrig] = useState<FareNotebookSnapshot>(() => snapshotFromGameState(gameState));
  const [draft, setDraft] = useState<FareNotebookSnapshot>(() => snapshotFromGameState(gameState));
  const [dragTool, setDragTool] = useState<DragToolState | null>(null);
  const [stampArmed, setStampArmed] = useState(false);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [stampedMark, setStampedMark] = useState<{ day: number; label: string; effectiveDay: number } | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showPendingPreview, setShowPendingPreview] = useState(false);
  const [customPrepared, setCustomPrepared] = useState(false);
  const [customBookletOpen, setCustomBookletOpen] = useState(false);
  const [bookletInitialSection, setBookletInitialSection] = useState<CustomPageSection | undefined>(undefined);

  const pending = gameState.pendingFareChange;
  const pendingPreviewActive = !editMode && showPendingPreview && Boolean(pending);
  const displayDraft = pendingPreviewActive && pending ? pending.patch : draft;
  const customWorksheetSections = useMemo(
    () => getCustomWorksheetSections(displayDraft),
    [displayDraft]
  );
  const bookPages = useMemo(
    () => buildBookPages(displayDraft, orig.activeFareModel),
    [displayDraft, orig.activeFareModel]
  );
  const maxBookPage = bookPages.length;
  const safeBookPage = Math.max(1, Math.min(maxBookPage, bookPage));
  const currentSlot = bookPages[safeBookPage - 1];
  const activeTab = currentSlot.tab;
  const activeSubPage = currentSlot.subPage;

  useEffect(() => {
    if (bookPage > maxBookPage) setBookPage(maxBookPage);
  }, [bookPage, maxBookPage]);
  const [showReceipt, setShowReceipt] = useState(false);
  const [receiptTripIdx, setReceiptTripIdx] = useState(0);
  const [receiptRiderGroup, setReceiptRiderGroup] = useState<RiderGroupId>('adult');
  const [receiptSerial, setReceiptSerial] = useState(() => generateReceiptSerial());
  const [penJiggle, setPenJiggle] = useState<{ level: 0 | 1 | 2 | 3; nonce: number }>({
    level: 0,
    nonce: 0,
  });

  const dragStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const lastScrubKeyRef = useRef<string | null>(null);
  const penTapRef = useRef<{ count: number; lastMs: number }>({ count: 0, lastMs: 0 });
  const penJiggleTimerRef = useRef<number | null>(null);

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
    gameState.transferWindowMinutes,
    gameState.maxFreeTransfers,
    gameState.transferCountExpiryMode,
    gameState.transferCountExpiryHours,
    gameState.regionalCoFare,
    gameState.dayPassEnabled,
    gameState.annualPassEnabled,
    gameState.dayPassPrice,
    gameState.weeklyPassPrice,
    gameState.monthlyPassPrice,
    gameState.annualPassPrice,
    gameState.passPolicy,
    gameState.fareCapMode,
    gameState.fareCapValue,
    gameState.tier1SpendThreshold,
    gameState.tier1DiscountPct,
    gameState.tier2SpendThreshold,
    gameState.tier2DiscountPct,
    gameState.fareTransitionNotice,
    gameState.paymentMethods?.cash,
    gameState.paymentMethods?.smartcard,
    gameState.paymentMethods?.tapCard,
    gameState.smartcardName,
    gameState.concessionSettings,
  ]);

  const summary = useMemo(() => summarizeDraftChanges(orig, draft), [orig, draft]);
  const hasUnsaved = summary.changedKeys.length > 0;
  const projection = useMemo(() => projectFareImpact(orig, draft, gameState), [orig, draft, gameState]);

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

  useEffect(() => {
    return () => {
      if (penJiggleTimerRef.current !== null) window.clearTimeout(penJiggleTimerRef.current);
    };
  }, []);

  const triggerPenJiggle = () => {
    const now = performance.now();
    const within = now - penTapRef.current.lastMs < 1500;
    const nextCount = within ? penTapRef.current.count + 1 : 1;
    penTapRef.current = { count: nextCount, lastMs: now };
    const level: 1 | 2 | 3 = nextCount >= 4 ? 3 : nextCount >= 2 ? 2 : 1;
    setPenJiggle((prev) => ({ level, nonce: prev.nonce + 1 }));
    if (penJiggleTimerRef.current !== null) window.clearTimeout(penJiggleTimerRef.current);
    penJiggleTimerRef.current = window.setTimeout(() => {
      penJiggleTimerRef.current = null;
      setPenJiggle((prev) => ({ level: 0, nonce: prev.nonce }));
    }, 520);
  };

  const handlePaperClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (editMode) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-stamp-target="true"], [data-allow-view-click="true"]')) return;
    if (target.closest('[data-fare-field], input, select, label, button')) {
      triggerPenJiggle();
    }
  };

  const openSampleReceipt = (tripIdx = receiptTripIdx) => {
    setReceiptTripIdx(tripIdx);
    setReceiptSerial(generateReceiptSerial());
    setShowReceipt(true);
  };

  const revertSingleField = (fieldKey: string) => {
    setDraft((prev) => revertFareSnapshotField(prev, orig, fieldKey));
    triggerFlash(fieldKey);
  };

  const handleTogglePen = () => {
    if (!isOpen) {
      setIsOpen(true);
      setBookPage(getBookPageForTab('general', 1, bookPages));
    }
    if (!editMode) {
      const fresh = snapshotFromGameState(gameState);
      setOrig(fresh);
      const pendingPlan = gameState.pendingFareChange;
      if (pendingPlan?.patch) {
        setDraft(cloneSnapshot(pendingPlan.patch));
        onToast?.(
          `Amending pending plan (${formatGameDateShort(pendingPlan.effectiveDay)}).`
        );
      } else {
        setDraft(cloneSnapshot(fresh));
      }
      setShowPendingPreview(false);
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
    setCustomPrepared(false);
    setCustomBookletOpen(false);
    setBookletInitialSection(undefined);
    onToast?.('Fare draft erased — pen returned to coil.');
  };

  const approveWithStamp = () => {
    if (!hasUnsaved) return;
    const clampedDraftBase =
      orig.activeFareModel !== 'luxembourg' &&
      draft.activeFareModel === 'luxembourg' &&
      isLuxNoticeLocked(draft.fareTransitionNotice)
        ? { ...draft, fareTransitionNotice: '2m' as const }
        : draft;
    const clampedDraft = isZurichCoFareLocked(clampedDraftBase.activeFareModel)
      ? { ...clampedDraftBase, regionalCoFare: true }
      : clampedDraftBase;
    if (clampedDraft.activeFareModel === 'zurich') {
      const rawAssign = clampedDraft.fareModelPricing.zurich?.zurichZoneAssignments;
      const unassigned = rawAssign
        ? countUnassignedZurichWards(rawAssign, gameState.neighbourhoods || [])
        : 0;
      if (unassigned > 0) {
        onToast?.('Assign remaining neighbourhoods (or tap Done) before stamping.');
        setBookPage(getBookPageForTab('zurich', 2, buildBookPages(clampedDraft)));
        setStampArmed(false);
        return;
      }
    }
    if (clampedDraft.activeFareModel === 'custom') {
      const { blockers } = validateCustomFareScheme(clampedDraft, gameState);
      if (blockers.length > 0) {
        onToast?.(blockers[0].message);
        if (customBookletOpen) {
          setBookletInitialSection('receipts');
        } else {
          const nextPages = buildBookPages(clampedDraft, orig.activeFareModel);
          setBookPage(getBookPageForCustomSection('receipts', nextPages));
        }
        setStampArmed(false);
        return;
      }
    }
    const eff = computeEffectiveFareDay(gameState.day, clampedDraft.fareTransitionNotice);
    const proj = projectFareImpact(orig, clampedDraft, gameState);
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
      const existingPending = gameState.pendingFareChange;
      const pending = buildPendingFareChange(gameState.day, orig, clampedDraft);
      let delayedLateEdit = false;
      let keptOriginalDate = false;
      const today = Math.floor(gameState.day);

      if (
        existingPending &&
        existingPending.patch.activeFareModel === clampedDraft.activeFareModel &&
        existingPending.noticePeriod === clampedDraft.fareTransitionNotice
      ) {
        const daysLeft = existingPending.effectiveDay - today;
        if (daysLeft <= 14 && clampedDraft.activeFareModel !== 'luxembourg') {
          pending.effectiveDay = Math.max(today + 3, existingPending.effectiveDay + 3);
          delayedLateEdit = true;
        } else {
          pending.effectiveDay = existingPending.effectiveDay;
          keptOriginalDate = true;
        }
      }

      gameState.pendingFareChange = pending;
      onUpdatePolicies({});
      setOrig(cloneSnapshot(orig));
      setDraft(cloneSnapshot(clampedDraft));
      setStampedMark({ day: today, label: pending.label, effectiveDay: pending.effectiveDay });
      setShowPendingPreview(false);
      if (delayedLateEdit) {
        onToast?.(
          `Amended: ${pending.label} — last-minute edit (+3d), now ${formatGameDateShort(pending.effectiveDay)}.`
        );
      } else if (keptOriginalDate) {
        onToast?.(
          `Amended: ${pending.label} — still takes effect ${formatGameDateShort(pending.effectiveDay)}.`
        );
      } else {
        onToast?.(`Approved: ${pending.label} — takes effect ${formatGameDateShort(pending.effectiveDay)}.`);
      }
    }
    setEditMode(false);
    setStampArmed(false);
    setShowCancelConfirm(false);
    setCustomPrepared(false);
    setCustomBookletOpen(false);
    setBookletInitialSection(undefined);
  };

  const handleActivateCityModel = (id: Batch1FareModelId) => {
    setDraft((prev) => activateCityModelOnDraft(prev, orig, id, gameState));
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

  const activeModelDisplay =
    orig.activeFareModel === 'custom'
      ? (orig.fareModelPricing.custom?.customConfig?.name || 'Custom').toUpperCase()
      : getModelLabel(orig.activeFareModel);
  const hasProjLive = hasUnsaved || Boolean(pending);
  const projRev = hasUnsaved ? projection.revDeltaPct : pending ? pending.projectedRevPct : 0;
  const projPax = hasUnsaved ? projection.paxDeltaPct : pending ? pending.projectedPaxPct : 0;
  const effPreview = computeEffectiveFareDay(gameState.day, draft.fareTransitionNotice);

  const openToTab = (tab: NotebookTabId, subPage = 1) => {
    if (tab !== 'custom') setCustomBookletOpen(false);
    setIsOpen(true);
    setBookPage(getBookPageForTab(tab, subPage, bookPages));
  };

  const goToBookPage = (bp: number) => {
    setCustomBookletOpen(false);
    setBookPage(Math.max(1, Math.min(maxBookPage, bp)));
  };

  // Dynamic open-book left page stack thickness: grows thicker deeper in the book (2px -> 14px)
  const leftStackWidthPx = Math.round(2 + ((safeBookPage - 1) / Math.max(1, maxBookPage - 1)) * 12);

  // Fixed-size rectangular approval box matching the wooden stamp's stamping face
  // When a future plan is pending in view mode, acts as "Show changes as of [date]" / "Back to current fares" toggle
  const renderStampTarget = () => {
    const canTogglePending = !editMode && Boolean(pending);
    return (
      <div className="pt-1 pb-1 flex justify-center shrink-0">
        <button
          type="button"
          data-stamp-target="true"
          disabled={!hasUnsaved && !canTogglePending}
          onClick={() => {
            if (editMode && hasUnsaved) {
              approveWithStamp();
            } else if (canTogglePending) {
              setShowPendingPreview((v) => !v);
            }
          }}
          className={`relative w-[206px] h-[34px] px-2 border-2 rounded-[2px] flex flex-col items-center justify-center leading-none transition-all ${
            canTogglePending && showPendingPreview
              ? 'border-[#15803d] bg-[#15803d] text-[#f0fdf4] cursor-pointer hover:bg-[#166534]'
              : canTogglePending
              ? 'border-[#15803d] border-dashed bg-[#f0fdf4]/75 hover:bg-[#dcfce7]/85 text-[#166534] cursor-pointer'
              : stampArmed && hasUnsaved
              ? 'border-[#15803d] border-dashed bg-[#dcfce7]/85 ring-2 ring-[#15803d]/40 cursor-pointer'
              : hasUnsaved
              ? 'border-[#15803d]/85 border-dashed bg-[#f0fdf4]/65 hover:bg-[#dcfce7]/70 cursor-pointer'
              : 'border-stone-400/65 border-dashed bg-transparent cursor-default'
          }`}
        >
          {canTogglePending && showPendingPreview ? (
            <span className="text-[8.5px] font-extrabold uppercase tracking-[0.09em] whitespace-nowrap">
              Back to current fares
            </span>
          ) : canTogglePending && pending ? (
            <>
              <span className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] whitespace-nowrap">
                Show changes as of {formatGameDateShort(pending.effectiveDay)}
              </span>
              <span className="text-[6.8px] font-bold opacity-80 mt-[2px] whitespace-nowrap">
                Green ink preview · tap pen to amend
              </span>
            </>
          ) : stampedMark && !hasUnsaved ? (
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
  };

  const buildLondonPreview = () => {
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
  };

  const buildZurichPreview = () => {
    const origZh = resolveModelPricing(orig, 'zurich');
    const draftZh = resolveModelPricing(draft, 'zurich');
    const zoneCount = clampZurichZoneCount(draftZh.zurichZoneCount ?? 4);
    const prem = normalizeZurichPremiumZones(
      draftZh.zurichPremiumZones,
      draftZh.zurichDoubleCore,
      zoneCount
    );
    onPreviewZurichMap?.({
      zoneCount,
      coreWardId: draftZh.zurichCoreWardId || getZurichCoreWardId(gameState),
      doubleCore: prem.length > 0,
      premiumZones: prem,
      liveAssignments: normalizeZurichAssignments(
        origZh.zurichZoneAssignments,
        gameState,
        clampZurichZoneCount(origZh.zurichZoneCount ?? 4),
        false
      ),
      draftAssignments: normalizeZurichAssignments(
        draftZh.zurichZoneAssignments,
        gameState,
        zoneCount,
        true
      ),
    });
  };

  const renderPageContent = () => {
    if (activeTab === 'guide') return <FareQuickGuidePage subPage={activeSubPage} />;

    if (activeTab === 'history') {
      return (
        <FareHistoryCheckoutCard
          agencyName={gameState.agencyName}
          currentDay={gameState.day}
          currentSnapshot={orig}
          pendingFareChange={gameState.pendingFareChange}
          fareChangeLog={gameState.fareChangeLog}
          onCancelPending={() => {
            gameState.pendingFareChange = null;
            setShowPendingPreview(false);
            onUpdatePolicies({});
            onToast?.('Scheduled fare change voided.');
          }}
          onLoadSnapshotIntoDraft={(snapshot, entry) => {
            const fresh = snapshotFromGameState(gameState);
            const cloned = cloneSnapshot(snapshot);
            if (!editMode) setOrig(fresh);
            setDraft(cloned);
            setEditMode(true);
            setShowPendingPreview(false);
            setStampArmed(false);
            setShowCancelConfirm(false);
            const nextPages = buildBookPages(cloned);
            setBookPage(getBookPageForTab(cloned.activeFareModel, 1, nextPages));
            const label = entry.customName || getModelLabel(entry.modelId);
            onToast?.(`Loaded "${label}" into draft — review & stamp to apply.`);
          }}
        />
      );
    }

    if (activeTab === 'general') {
      return (
        <FareGeneralPage
          page={activeSubPage}
          currentDay={gameState.day}
          orig={orig}
          draft={displayDraft}
          editMode={editMode}
          flashKey={flashKey}
          pendingFareChange={gameState.pendingFareChange}
          fareChangeLog={gameState.fareChangeLog}
          onUpdateDraft={(fn) => setDraft(fn)}
          onCancelPending={() => {
            gameState.pendingFareChange = null;
            setShowPendingPreview(false);
            onUpdatePolicies({});
            onToast?.('Scheduled fare change voided.');
          }}
        />
      );
    }

    if (activeTab === 'custom') {
      return (
        <FareCustomPage
          gameState={gameState}
          section={currentSlot.customSection || 'checklist'}
          modelPrepared={customPrepared}
          bookletSheetCount={customWorksheetSections.length}
          onTogglePrepare={() => {
            if (!customPrepared) {
              setCustomPrepared(true);
              setBookletInitialSection(customWorksheetSections[0] || 'receipts');
              setCustomBookletOpen(true);
              onToast?.('Staff prepped your stapled model booklet.');
            } else {
              setCustomPrepared(false);
              setCustomBookletOpen(false);
            }
          }}
          onOpenBooklet={() => {
            setCustomPrepared(true);
            setBookletInitialSection(customWorksheetSections[0] || 'receipts');
            setCustomBookletOpen(true);
          }}
          orig={orig}
          draft={displayDraft}
          editMode={editMode}
          flashKey={flashKey}
          riderGroup={receiptRiderGroup}
          onUpdateDraft={(fn) => setDraft(fn)}
          onPullReceiptSlip={(idx) => openSampleReceipt(idx)}
          onPreviewLondonMap={buildLondonPreview}
          onPreviewZurichMap={buildZurichPreview}
          showLondonRingOverlay={showLondonRingOverlay}
          onToggleLondonRingOverlay={onToggleLondonRingOverlay}
          showZurichZoneOverlay={showZurichZoneOverlay}
          onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
          onNotify={onToast}
        />
      );
    }

    // Dynamic Concessions + Ideal-clip receipt sheets for every paid city tab
    const concOn = hasAnyConcessionEnabled(resolveConcessionSettings(displayDraft.concessionSettings));
    const hasMap = activeTab === 'london' || activeTab === 'zurich';
    const concSubPage = concOn ? (hasMap ? 4 : 3) : -1;
    const citySlipSubPage = (hasMap ? 4 : 3) + (concOn ? 1 : 0);

    if (activeTab !== 'luxembourg' && activeSubPage === concSubPage) {
      return (
        <FareCityPage
          gameState={gameState}
          modelId={activeTab}
          page={activeSubPage}
          concessionsOnly
          orig={orig}
          draft={displayDraft}
          editMode={editMode}
          flashKey={flashKey}
          onActivateModel={handleActivateCityModel}
          onUpdateDraft={(fn) => setDraft(fn)}
          onNotify={onToast}
        />
      );
    }

    if (activeTab !== 'luxembourg' && activeSubPage === citySlipSubPage) {
      const isActiveOrDraft =
        editMode || orig.activeFareModel === activeTab || displayDraft.activeFareModel === activeTab;
      const slips = isActiveOrDraft
        ? [0, 1, 2].map((i) => {
            const s = computeSampleReceipt(displayDraft, gameState, i, activeTab, receiptRiderGroup);
            return { ...s, tabLabel: s.tabLabel || s.tripLabels[i] || `Trip ${i + 1}` };
          })
        : [];
      return (
        <FareClippedReceiptPage
          title={`${getModelLabel(activeTab)} · Sample Receipts`}
          isActiveOrDraft={isActiveOrDraft}
          slips={slips}
          editMode={editMode}
          onPullSlip={(idx) => openSampleReceipt(idx)}
        />
      );
    }

    return (
      <FareCityPage
        gameState={gameState}
        modelId={activeTab}
        page={activeSubPage}
        orig={orig}
        draft={displayDraft}
        editMode={editMode}
        flashKey={flashKey}
        onActivateModel={handleActivateCityModel}
        onUpdateDraft={(fn) => setDraft(fn)}
        onPreviewLondonMap={buildLondonPreview}
        onPreviewZurichMap={buildZurichPreview}
        showLondonRingOverlay={showLondonRingOverlay}
        onToggleLondonRingOverlay={onToggleLondonRingOverlay}
        showZurichZoneOverlay={showZurichZoneOverlay}
        onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
        onNotify={onToast}
      />
    );
  };

  const coils = Array.from({ length: 12 }, (_, i) => i);

  return (
    <div className="relative space-y-2 select-none">
      <FareTopBezel
        editMode={editMode}
        hasUnsaved={hasUnsaved}
        stampArmed={stampArmed}
        dragTool={dragTool}
        activeModelDisplay={activeModelDisplay}
        pending={pending}
        hasProjLive={hasProjLive}
        projRev={projRev}
        projPax={projPax}
        showSandboxTabs={showSandboxTabs}
        onToggleSandboxTabs={onToggleSandboxTabs}
        onCloseModal={onCloseModal}
        onStartToolDrag={startToolDrag}
        onApproveWithStamp={approveWithStamp}
      />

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
        <div className="pt-1">
          <FareTopTabs
            closed
            activeTab={activeTab}
            tabDirty={summary.tabDirty}
            onOpenToTab={openToTab}
          />
          <FareClosedCover
            coils={coils}
            tabDirty={summary.tabDirty}
            onOpenToTab={openToTab}
          />
        </div>
      ) : (
        <div className="pt-1">
          <FareTopTabs
            activeTab={activeTab}
            tabDirty={summary.tabDirty}
            onOpenToTab={openToTab}
          />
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
              {!editMode ? (
                <button
                  key={`pen-${penJiggle.nonce}`}
                  type="button"
                  onClick={handleTogglePen}
                  aria-label="Pick up blue pen to edit fare book"
                  title={
                    pending
                      ? 'Tap pen to amend the pending fare plan'
                      : 'Tap pen to amend fares'
                  }
                  className={`absolute left-1/2 -translate-x-1/2 -top-[22px] bottom-3 w-[20px] z-10 flex items-stretch justify-center cursor-pointer drop-shadow-[0_3px_5px_rgba(0,0,0,0.58)] ${
                    penJiggle.level > 0
                      ? `animate-pen-jiggle-${penJiggle.level}`
                      : 'transition-transform hover:-translate-y-1'
                  }`}
                >
                  <BluePenSvg className="w-[18px] h-full" />
                </button>
              ) : (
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
              onClickCapture={handlePaperClickCapture}
              className="relative flex-1 min-w-0 h-[456px] overflow-hidden rounded-r-[4px] border border-stone-700 pl-4 pr-2.5 py-2.5 flex flex-col shadow-[0_10px_22px_rgba(0,0,0,0.52),inset_6px_0_10px_rgba(0,0,0,0.1)]"
              style={{
                background:
                  'repeating-linear-gradient(180deg, transparent 0px, transparent 21px, rgba(120,113,108,0.13) 22px), linear-gradient(180deg, #faf6ed 0%, #f3eee1 100%)',
              }}
            >
              {/* Faint -20deg agency transit roundel watermark printed onto the paper stock */}
              <FarePageWatermark agencyName={gameState.agencyName} />

              {/* Clean top-right Close action */}
              <div className="absolute top-2 right-2.5 z-10 flex items-center gap-1.5">
                <button
                  type="button"
                  data-allow-view-click="true"
                  onClick={() => {
                    if (hasUnsaved) setShowCancelConfirm(true);
                    else {
                      setEditMode(false);
                      setShowReceipt(false);
                      setCustomBookletOpen(false);
                      setIsOpen(false);
                    }
                  }}
                  className="text-[8.5px] font-mono-num uppercase tracking-wider text-stone-500 hover:text-stone-900 underline whitespace-nowrap cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="relative z-[1] flex-1 min-h-0 flex flex-col">
                <PendingPreviewContext.Provider value={pendingPreviewActive}>
                  {renderPageContent()}
                </PendingPreviewContext.Provider>

                {/* Fixed-position Stamp Approval Box ALWAYS above the footer */}
                {renderStampTarget()}

                {/* Chapter overview Continue hint placed below the stamp box, directly above footer */}
                {activeSubPage === 1 &&
                  activeTab !== 'guide' &&
                  activeTab !== 'general' &&
                  activeTab !== 'history' &&
                  activeTab !== 'custom' && (
                    <div className="text-[9px] font-semibold text-stone-600 text-right leading-none pt-1 pb-0.5 shrink-0">
                      {activeTab === 'luxembourg'
                        ? 'Continue to view subsidies'
                        : activeTab === 'london' || activeTab === 'zurich'
                        ? 'Continue to view zone map'
                        : 'Continue to view rates'}
                    </div>
                  )}

                {/* Continuous Page XX footer with Cont. / Next – Section labels */}
                <FarePageFooter
                  bookPage={safeBookPage}
                  maxPage={maxBookPage}
                  nextLabel={currentSlot.nextLabel}
                  onPrev={() => goToBookPage(safeBookPage - 1)}
                  onNext={() => goToBookPage(safeBookPage + 1)}
                />
              </div>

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

            {/* RIGHT-EDGE PROTRUDING VERTICAL TABS (7 fixed physical slots; flipped-past slots stay empty) */}
            <div className="absolute right-0 top-2 bottom-2 w-[27px] sm:w-[31px] flex flex-col gap-1 z-20 pointer-events-none">
              {NOTEBOOK_TABS.map((tab, i) => {
                if (i < getTabOrderIndex(activeTab)) {
                  return <div key={tab.id} className="flex-1" aria-hidden="true" />;
                }
                const isActive = tab.id === activeTab;
                const tabDirty = summary.tabDirty[tab.id as 'general' | Batch1FareModelId | 'custom'];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => openToTab(tab.id, 1)}
                    className={`pointer-events-auto relative flex-1 rounded-r-md border border-l-0 flex items-center justify-center cursor-pointer transition-transform ${
                      isActive
                        ? 'border-stone-800 opacity-100 -ml-[1px] shadow-[3px_2px_6px_rgba(0,0,0,0.48)] z-10'
                        : 'border-stone-700/80 opacity-90 hover:opacity-100 hover:translate-x-0.5 shadow-[2px_2px_5px_rgba(0,0,0,0.4)]'
                    }`}
                    style={{
                      background: tab.tint,
                      color: tab.textColor || '#1c1917',
                      writingMode: 'vertical-rl',
                    }}
                  >
                    <span className="text-[8.5px] font-extrabold tracking-tight leading-none py-0.5">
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

            {/* Separate corner-stapled Custom mini-booklet overlaying ONLY the open notebook body */}
            {customBookletOpen && (
              <FareCustomBooklet
                gameState={gameState}
                sections={[...customWorksheetSections, 'receipts']}
                initialSection={bookletInitialSection}
                orig={orig}
                draft={displayDraft}
                editMode={editMode}
                flashKey={flashKey}
                riderGroup={receiptRiderGroup}
                onUpdateDraft={(fn) => setDraft(fn)}
                onPullReceiptSlip={(idx) => openSampleReceipt(idx)}
                onPreviewLondonMap={buildLondonPreview}
                onPreviewZurichMap={buildZurichPreview}
                showLondonRingOverlay={showLondonRingOverlay}
                onToggleLondonRingOverlay={onToggleLondonRingOverlay}
                showZurichZoneOverlay={showZurichZoneOverlay}
                onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
                onNotify={onToast}
                renderStampTarget={renderStampTarget}
                onClose={() => {
                  setCustomBookletOpen(false);
                  setBookletInitialSection(undefined);
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* Torn Thermal Sample Receipt Popup */}
      {showReceipt && (
        <FareSampleReceiptOverlay
          data={
            activeTab === 'custom'
              ? (() => {
                  const deck = buildCustomReceiptDeck(displayDraft, gameState, receiptRiderGroup);
                  return deck[Math.max(0, Math.min(deck.length - 1, receiptTripIdx))] || deck[0];
                })()
              : computeSampleReceipt(
                  displayDraft,
                  gameState,
                  receiptTripIdx,
                  activeTab !== 'guide' && activeTab !== 'general' && activeTab !== 'history'
                    ? activeTab
                    : undefined,
                  receiptRiderGroup
                )
          }
          agencyName={gameState.agencyName}
          serial={receiptSerial}
          onSelectTrip={(idx) => openSampleReceipt(idx)}
          onSelectRiderGroup={(g) => setReceiptRiderGroup(g)}
          onClose={() => setShowReceipt(false)}
        />
      )}

      {/* POINTER-FOLLOWING 3D FLOATING ERASER / WOODEN RECTANGULAR STAMP */}
      {dragTool && <FareFloatingDragTool dragTool={dragTool} />}
    </div>
  );
};
