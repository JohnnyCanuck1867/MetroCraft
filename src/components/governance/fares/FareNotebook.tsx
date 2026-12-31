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
  isLuxNoticeLocked,
  isZurichCoFareLocked,
  normalizeLondonRadii,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
  projectFareImpact,
  resolveModelPricing,
  snapshotFromGameState,
  summarizeDraftChanges,
  validateCustomFareScheme,
} from '../../../engine/fareModels';
import { FareCustomBooklet } from './FareCustomBooklet';
import { FarePageFooter, PendingPreviewContext } from './FareInkFields';
import { FaresPolicyPatch } from '../FaresTab';
import {
  CustomPageSection,
  DragToolState,
  NotebookTabId,
  activateCityModelOnDraft,
  buildBookPages,
  getBookPageForCustomSection,
  getBookPageForTab,
  getCustomWorksheetSections,
  revertFareSnapshotField,
} from './fareNotebookHelpers';
import {
  FareClosedCover,
  FareFloatingDragTool,
  FarePageWatermark,
  FareTopBezel,
  FareTopTabs,
} from './FareNotebookChrome';
import {
  FareCancelDropStrip,
  FareNotebookCoilSpine,
  FareNotebookPageContent,
  FareRightEdgeTabs,
  FareStampApprovalBox,
  FareUnsavedDraftModal,
} from './FareNotebookPages';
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
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      );

      if (e.key === 'Escape') {
        if (showReceipt) {
          e.preventDefault();
          e.stopPropagation();
          setShowReceipt(false);
          return;
        }
        if (customBookletOpen) return;
        if (showCancelConfirm) {
          e.preventDefault();
          e.stopPropagation();
          setShowCancelConfirm(false);
          return;
        }
        if (editMode) {
          e.preventDefault();
          e.stopPropagation();
          if (hasUnsaved) setShowCancelConfirm(true);
          else setEditMode(false);
        }
        return;
      }

      if (!isOpen || isTyping || customBookletOpen || showReceipt || showCancelConfirm) return;
      if (e.key === 'ArrowLeft') {
        if (safeBookPage > 1) {
          e.preventDefault();
          setBookPage((p) => Math.max(1, p - 1));
        }
      } else if (e.key === 'ArrowRight') {
        if (safeBookPage < maxBookPage) {
          e.preventDefault();
          setBookPage((p) => Math.min(maxBookPage, p + 1));
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [customBookletOpen, editMode, hasUnsaved, isOpen, maxBookPage, safeBookPage, showCancelConfirm, showReceipt]);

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

  const renderStampTarget = () => (
    <FareStampApprovalBox
      editMode={editMode}
      hasUnsaved={hasUnsaved}
      stampArmed={stampArmed}
      pending={pending}
      showPendingPreview={showPendingPreview}
      stampedMark={stampedMark}
      effectiveDayPreview={effPreview.effectiveDay}
      onApproveWithStamp={approveWithStamp}
      onTogglePendingPreview={() => setShowPendingPreview((v) => !v)}
    />
  );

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

  const renderPageContent = () => (
    <FareNotebookPageContent
      gameState={gameState}
      activeTab={activeTab}
      activeSubPage={activeSubPage}
      currentSlot={currentSlot}
      orig={orig}
      displayDraft={displayDraft}
      editMode={editMode}
      flashKey={flashKey}
      customPrepared={customPrepared}
      customWorksheetSections={customWorksheetSections}
      receiptRiderGroup={receiptRiderGroup}
      showLondonRingOverlay={showLondonRingOverlay}
      showZurichZoneOverlay={showZurichZoneOverlay}
      onUpdatePolicies={onUpdatePolicies}
      onToast={onToast}
      onSetOrig={setOrig}
      onSetDraft={setDraft}
      onSetEditMode={setEditMode}
      onSetShowPendingPreview={setShowPendingPreview}
      onSetStampArmed={setStampArmed}
      onSetShowCancelConfirm={setShowCancelConfirm}
      onSetBookPage={setBookPage}
      onSetCustomPrepared={setCustomPrepared}
      onSetCustomBookletOpen={setCustomBookletOpen}
      onSetBookletInitialSection={setBookletInitialSection}
      onOpenSampleReceipt={openSampleReceipt}
      onActivateCityModel={handleActivateCityModel}
      onBuildLondonPreview={buildLondonPreview}
      onBuildZurichPreview={buildZurichPreview}
      onToggleLondonRingOverlay={onToggleLondonRingOverlay}
      onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
    />
  );

  const coils = Array.from({ length: 12 }, (_, i) => i);

  return (
    <div className="relative w-full max-w-[440px] md:max-w-[468px] mx-auto space-y-2 select-none">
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
        <FareCancelDropStrip overCancelZone={dragTool.overCancelZone} />
      )}

      {/* NOTEBOOK BODY: Closed Cover OR Open Coiled Pages */}
      {!isOpen ? (
        <div className="pt-2.5 mx-auto w-full max-w-[356px] md:max-w-[372px]">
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
        <div className="pt-2.5">
          <FareTopTabs
            activeTab={activeTab}
            tabDirty={summary.tabDirty}
            onOpenToTab={openToTab}
          />
          <div className="relative flex items-stretch pr-[27px] sm:pr-[31px]">
            <FareNotebookCoilSpine
              coils={coils}
              leftStackWidthPx={leftStackWidthPx}
              editMode={editMode}
              hasPending={Boolean(pending)}
              penJiggle={penJiggle}
              onTogglePen={handleTogglePen}
            />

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
                  className="text-[8.5px] sm:text-[9px] font-mono-num uppercase tracking-wider text-stone-500 hover:text-stone-900 underline whitespace-nowrap cursor-pointer"
                  title="Close to notebook cover"
                >
                  Cover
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
                <FareUnsavedDraftModal
                  changedCount={summary.changedKeys.length}
                  onKeepEditing={() => setShowCancelConfirm(false)}
                  onDiscard={discardDraftAndExitEdit}
                />
              )}
            </div>

            {/* RIGHT-EDGE PROTRUDING VERTICAL TABS (7 fixed physical slots; flipped-past slots stay empty) */}
            <FareRightEdgeTabs
              activeTab={activeTab}
              tabDirty={summary.tabDirty}
              onOpenToTab={openToTab}
            />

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
