import React from 'react';
import {
  FareNotebookSnapshot,
  GameState,
  PendingFareChange,
  RiderGroupId,
} from '../../../types/game';
import {
  Batch1FareModelId,
  cloneSnapshot,
  formatGameDateShort,
  getModelLabel,
  hasAnyConcessionEnabled,
  resolveConcessionSettings,
  snapshotFromGameState,
} from '../../../engine/fareModels';
import { FareGeneralPage } from './FareGeneralPage';
import { FareCityPage, renderRectangularStampImprint } from './FareCityPage';
import { FareCustomPage } from './FareCustomPage';
import { FareClippedReceiptPage } from './FareIdealClipReceipts';
import { FareHistoryCheckoutCard } from './FareHistoryCheckoutCard';
import { BluePenSvg } from './FareToolArt';
import { FaresPolicyPatch } from '../FaresTab';
import {
  BookPageSlot,
  CustomPageSection,
  NOTEBOOK_TABS,
  NotebookTabId,
  buildBookPages,
  getBookPageForTab,
  getTabOrderIndex,
} from './fareNotebookHelpers';
import { FareQuickGuidePage } from './FareNotebookChrome';
import { computeSampleReceipt } from './FareSampleReceipt';

interface FareStampApprovalBoxProps {
  editMode: boolean;
  hasUnsaved: boolean;
  stampArmed: boolean;
  pending: PendingFareChange | null | undefined;
  showPendingPreview: boolean;
  stampedMark: { day: number; label: string; effectiveDay: number } | null;
  effectiveDayPreview: number;
  onApproveWithStamp: () => void;
  onTogglePendingPreview: () => void;
}

export const FareStampApprovalBox: React.FC<FareStampApprovalBoxProps> = ({
  editMode,
  hasUnsaved,
  stampArmed,
  pending,
  showPendingPreview,
  stampedMark,
  effectiveDayPreview,
  onApproveWithStamp,
  onTogglePendingPreview,
}) => {
  const canTogglePending = !editMode && Boolean(pending);
  return (
    <div className="pt-1 pb-1 flex justify-center shrink-0">
      <button
        type="button"
        data-stamp-target="true"
        disabled={!hasUnsaved && !canTogglePending}
        onClick={() => {
          if (editMode && hasUnsaved) {
            onApproveWithStamp();
          } else if (canTogglePending) {
            onTogglePendingPreview();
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
            Stamp Here · Eff. {formatGameDateShort(effectiveDayPreview)}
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

interface FareNotebookPageContentProps {
  gameState: GameState;
  activeTab: NotebookTabId;
  activeSubPage: number;
  currentSlot: BookPageSlot;
  orig: FareNotebookSnapshot;
  displayDraft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  customPrepared: boolean;
  customWorksheetSections: CustomPageSection[];
  receiptRiderGroup: RiderGroupId;
  showLondonRingOverlay?: boolean;
  showZurichZoneOverlay?: boolean;
  onUpdatePolicies: (patch: FaresPolicyPatch) => void;
  onToast?: (msg: string) => void;
  onSetOrig: (s: FareNotebookSnapshot) => void;
  onSetDraft: React.Dispatch<React.SetStateAction<FareNotebookSnapshot>>;
  onSetEditMode: (v: boolean) => void;
  onSetShowPendingPreview: (v: boolean) => void;
  onSetStampArmed: (v: boolean) => void;
  onSetShowCancelConfirm: (v: boolean) => void;
  onSetBookPage: (bp: number) => void;
  onSetCustomPrepared: (v: boolean) => void;
  onSetCustomBookletOpen: (v: boolean) => void;
  onSetBookletInitialSection: (s: CustomPageSection | undefined) => void;
  onOpenSampleReceipt: (tripIdx?: number) => void;
  onActivateCityModel: (id: Batch1FareModelId) => void;
  onBuildLondonPreview: () => void;
  onBuildZurichPreview: () => void;
  onToggleLondonRingOverlay?: () => void;
  onToggleZurichZoneOverlay?: () => void;
}

export const FareNotebookPageContent: React.FC<FareNotebookPageContentProps> = ({
  gameState,
  activeTab,
  activeSubPage,
  currentSlot,
  orig,
  displayDraft,
  editMode,
  flashKey,
  customPrepared,
  customWorksheetSections,
  receiptRiderGroup,
  showLondonRingOverlay,
  showZurichZoneOverlay,
  onUpdatePolicies,
  onToast,
  onSetOrig,
  onSetDraft,
  onSetEditMode,
  onSetShowPendingPreview,
  onSetStampArmed,
  onSetShowCancelConfirm,
  onSetBookPage,
  onSetCustomPrepared,
  onSetCustomBookletOpen,
  onSetBookletInitialSection,
  onOpenSampleReceipt,
  onActivateCityModel,
  onBuildLondonPreview,
  onBuildZurichPreview,
  onToggleLondonRingOverlay,
  onToggleZurichZoneOverlay,
}) => {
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
          onSetShowPendingPreview(false);
          onUpdatePolicies({});
          onToast?.('Scheduled fare change voided.');
        }}
        onLoadSnapshotIntoDraft={(snapshot, entry) => {
          const fresh = snapshotFromGameState(gameState);
          const cloned = cloneSnapshot(snapshot);
          if (!editMode) onSetOrig(fresh);
          onSetDraft(cloned);
          onSetEditMode(true);
          onSetShowPendingPreview(false);
          onSetStampArmed(false);
          onSetShowCancelConfirm(false);
          const nextPages = buildBookPages(cloned);
          onSetBookPage(getBookPageForTab(cloned.activeFareModel, 1, nextPages));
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
        onUpdateDraft={(fn) => onSetDraft(fn)}
        onCancelPending={() => {
          gameState.pendingFareChange = null;
          onSetShowPendingPreview(false);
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
            onSetCustomPrepared(true);
            onSetBookletInitialSection(customWorksheetSections[0] || 'receipts');
            onSetCustomBookletOpen(true);
            onToast?.('Staff prepped your stapled model booklet.');
          } else {
            onSetCustomPrepared(false);
            onSetCustomBookletOpen(false);
          }
        }}
        onOpenBooklet={() => {
          onSetCustomPrepared(true);
          onSetBookletInitialSection(customWorksheetSections[0] || 'receipts');
          onSetCustomBookletOpen(true);
        }}
        orig={orig}
        draft={displayDraft}
        editMode={editMode}
        flashKey={flashKey}
        riderGroup={receiptRiderGroup}
        onUpdateDraft={(fn) => onSetDraft(fn)}
        onPullReceiptSlip={(idx) => onOpenSampleReceipt(idx)}
        onPreviewLondonMap={onBuildLondonPreview}
        onPreviewZurichMap={onBuildZurichPreview}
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
        onActivateModel={onActivateCityModel}
        onUpdateDraft={(fn) => onSetDraft(fn)}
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
        onPullSlip={(idx) => onOpenSampleReceipt(idx)}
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
      onActivateModel={onActivateCityModel}
      onUpdateDraft={(fn) => onSetDraft(fn)}
      onPreviewLondonMap={onBuildLondonPreview}
      onPreviewZurichMap={onBuildZurichPreview}
      showLondonRingOverlay={showLondonRingOverlay}
      onToggleLondonRingOverlay={onToggleLondonRingOverlay}
      showZurichZoneOverlay={showZurichZoneOverlay}
      onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
      onNotify={onToast}
    />
  );
};

interface FareRightEdgeTabsProps {
  activeTab: NotebookTabId;
  tabDirty: Record<'general' | Batch1FareModelId | 'custom', boolean>;
  onOpenToTab: (tab: NotebookTabId, subPage?: number) => void;
}

export const FareRightEdgeTabs: React.FC<FareRightEdgeTabsProps> = ({
  activeTab,
  tabDirty,
  onOpenToTab,
}) => (
  <div className="absolute right-0 top-2 bottom-2 w-[27px] sm:w-[31px] flex flex-col gap-1 z-20 pointer-events-none">
    {NOTEBOOK_TABS.map((tab, i) => {
      if (i < getTabOrderIndex(activeTab)) {
        return <div key={tab.id} className="flex-1" aria-hidden="true" />;
      }
      const isActive = tab.id === activeTab;
      const isDirty = tabDirty[tab.id as 'general' | Batch1FareModelId | 'custom'];
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onOpenToTab(tab.id, 1)}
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
          {isDirty && (
            <span
              className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#1d4ed8] ring-1 ring-white"
              title="Unsaved changes on this tab"
            />
          )}
        </button>
      );
    })}
  </div>
);

interface FareUnsavedDraftModalProps {
  changedCount: number;
  onKeepEditing: () => void;
  onDiscard: () => void;
}

export const FareUnsavedDraftModal: React.FC<FareUnsavedDraftModalProps> = ({
  changedCount,
  onKeepEditing,
  onDiscard,
}) => (
  <div className="absolute inset-0 bg-stone-950/45 flex items-center justify-center p-4 rounded-r-[4px] z-30">
    <div className="w-full max-w-[250px] bg-[#faf6ed] border-2 border-stone-900 shadow-[0_12px_28px_rgba(0,0,0,0.5)] p-3 space-y-2 text-stone-900">
      <div className="text-[10.5px] font-extrabold uppercase tracking-wider border-b border-stone-700 pb-1">
        Unsaved Blue-Ink Draft
      </div>
      <p className="text-[10.5px] leading-snug text-stone-700">
        You have <strong>{changedCount}</strong> unapproved edit
        {changedCount === 1 ? '' : 's'}. Keep editing or discard?
      </p>
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <button
          type="button"
          onClick={onKeepEditing}
          className="py-1 border border-stone-800 bg-white text-[10px] font-extrabold uppercase cursor-pointer hover:bg-stone-100"
        >
          Keep Editing
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="py-1 border border-[#b91c1c] bg-[#b91c1c] text-white text-[10px] font-extrabold uppercase cursor-pointer hover:bg-[#991b1b]"
        >
          Discard
        </button>
      </div>
    </div>
  </div>
);

interface FareCancelDropStripProps {
  overCancelZone: boolean;
}

export const FareCancelDropStrip: React.FC<FareCancelDropStripProps> = ({ overCancelZone }) => (
  <div
    data-cancel-drop="true"
    className={`rounded-lg border-2 border-dashed py-1 text-center text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
      overCancelZone
        ? 'border-pink-400 bg-pink-500/30 text-pink-100'
        : 'border-pink-300/60 bg-slate-900/80 text-pink-200'
    }`}
  >
    Drop Eraser Here to Cancel Draft
  </div>
);

interface FareNotebookCoilSpineProps {
  coils: number[];
  leftStackWidthPx: number;
  editMode: boolean;
  hasPending: boolean;
  penJiggle: { level: 0 | 1 | 2 | 3; nonce: number };
  onTogglePen: () => void;
}

export const FareNotebookCoilSpine: React.FC<FareNotebookCoilSpineProps> = ({
  coils,
  leftStackWidthPx,
  editMode,
  hasPending,
  penJiggle,
  onTogglePen,
}) => (
  <>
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
          onClick={onTogglePen}
          aria-label="Pick up blue pen to edit fare book"
          title={hasPending ? 'Tap pen to amend the pending fare plan' : 'Tap pen to amend fares'}
          className={`absolute left-1/2 -translate-x-1/2 -top-[15px] bottom-3 w-[20px] z-10 flex items-stretch justify-center cursor-pointer drop-shadow-[0_3px_5px_rgba(0,0,0,0.58)] ${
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
          onClick={onTogglePen}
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
  </>
);
