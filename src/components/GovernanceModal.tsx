import React, { useRef, useState } from 'react';
import {
  AgencySettings,
  DefaultRouteColors,
  GameState,
  LondonRingPreview,
  RouteScheduleByDay,
  TransitRoute,
  ZurichZonePreview,
} from '../types/game';
import {
  BookOpen,
  CalendarClock,
  ChevronLeft,
  CreditCard,
  GraduationCap,
  GripHorizontal,
  Save,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { VisualGuideContent } from './VisualGuideContent';
import { ScheduleOverviewTab } from './ScheduleOverviewTab';
import { TutorialMode } from '../engine/tutorial';
import { OperationsPolicyPatch, OperationsTab } from './governance/OperationsTab';
import { FaresPolicyPatch, FaresTab } from './governance/FaresTab';
import { SettingsTab } from './governance/SettingsTab';
import { SaveTab } from './governance/SaveTab';
import { ConsolePlate, HardSwitchKey, LcdWell, Screw } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE, GUNMETAL_PLATE_BG } from './console/consoleTokens';
import { CONSOLE_MODULE_CLASS, CONSOLE_MODULE_STYLE } from './governance/governanceShared';

export type GovernanceTab =
  | 'operations'
  | 'fares'
  | 'schedule'
  | 'settings'
  | 'guide'
  | 'save';

interface GovernanceModalProps {
  gameState: GameState;
  initialTab: GovernanceTab;
  showAllStops: boolean;
  onToggleShowAllStops: () => void;
  onUpdatePolicies: (patch: OperationsPolicyPatch & FaresPolicyPatch) => void;
  onUpdateRouteSchedule: (
    routeId: string,
    nextSchedule: RouteScheduleByDay,
    syncFields?: Partial<Pick<TransitRoute, 'peakHeadway' | 'offPeakHeadway' | 'nightHeadway'>>
  ) => void;
  onUpdateSettings: (patch: Partial<AgencySettings>) => void;
  onUpdateDefaultRouteColor: (key: keyof DefaultRouteColors, color: string) => void;
  onResetDefaultRouteColors: () => void;
  onRenameAgency: (name: string) => void;
  onStartTutorial: (mode: TutorialMode) => void;
  onExitToTitle: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
  hiddenForMapPreview?: boolean;
  onPreviewLondonMap?: (preview: LondonRingPreview) => void;
  onPreviewZurichMap?: (preview: ZurichZonePreview) => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
}

export const GovernanceModal: React.FC<GovernanceModalProps> = ({
  gameState,
  initialTab,
  showAllStops,
  onToggleShowAllStops,
  onUpdatePolicies,
  onUpdateRouteSchedule,
  onUpdateSettings,
  onUpdateDefaultRouteColor,
  onResetDefaultRouteColors,
  onRenameAgency,
  onStartTutorial,
  onExitToTitle,
  onClose,
  onToast,
  hiddenForMapPreview = false,
  onPreviewLondonMap,
  onPreviewZurichMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
}) => {
  const [activeTab, setActiveTab] = useState<GovernanceTab>(initialTab);
  const [openHelpKey, setOpenHelpKey] = useState<string | null>(null);
  const [fareDraftDirty, setFareDraftDirty] = useState(false);
  const [showSandboxFareTabs, setShowSandboxFareTabs] = useState(false);
  const [pendingNavAction, setPendingNavAction] = useState<'close' | GovernanceTab | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const { dragStyle, dragHandleProps } = useDraggableWindow(modalRef, true);
  const isCompactSandboxFares = activeTab === 'fares' && gameState.gameMode === 'sandbox';

  const requestClose = () => {
    if (activeTab === 'fares' && fareDraftDirty && gameState.gameMode === 'sandbox') {
      setPendingNavAction('close');
      return;
    }
    onClose();
  };

  const requestTabChange = (next: GovernanceTab) => {
    if (next === activeTab) return;
    if (activeTab === 'fares' && fareDraftDirty && gameState.gameMode === 'sandbox') {
      setPendingNavAction(next);
      return;
    }
    setShowSandboxFareTabs(false);
    setActiveTab(next);
  };

  const units = gameState.settings?.units || 'metric';
  const clockFmt = gameState.settings?.clockFormat || '24h';
  const toggleHelp = (key: string) =>
    setOpenHelpKey((prev) => (prev === key ? null : key));

  const tabs: {
    id: GovernanceTab;
    label: string;
    shortLabel?: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'operations',
      label: 'General Operations',
      shortLabel: 'General Ops',
      icon: <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />,
    },
    { id: 'fares', label: 'Fare Policy', icon: <CreditCard className="w-3.5 h-3.5 shrink-0" /> },
    {
      id: 'schedule',
      label: 'Schedule Overview',
      shortLabel: 'Schedule',
      icon: <CalendarClock className="w-3.5 h-3.5 shrink-0" />,
    },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'guide', label: 'Guide', icon: <BookOpen className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'save', label: 'Save', icon: <Save className="w-3.5 h-3.5 shrink-0" /> },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 ${
        hiddenForMapPreview ? 'hidden' : ''
      }`}
    >
      <div
        ref={modalRef}
        style={dragStyle}
        className={`w-full ${
          activeTab === 'schedule' ? 'max-w-5xl' : 'max-w-2xl'
        } transition-[max-width] duration-150`}
      >
        <ConsolePlate
          surface="gunmetal"
          className="overflow-hidden flex flex-col max-h-[92vh] shadow-[0_24px_60px_rgba(0,0,0,0.78),inset_0_1px_0_var(--mc-gunmetal-bevel)]"
        >
          {/* Draggable Bolted Header (hidden in Sandbox Fares when tab bar collapsed so tool bezel + notebook fill screen) */}
          {(!isCompactSandboxFares || showSandboxFareTabs) && (
            <div
              {...dragHandleProps}
              className="relative px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-zinc-950 flex items-center justify-between gap-2 cursor-move touch-none select-none shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              style={{ backgroundImage: GUNMETAL_PLATE_BG }}
              title="Drag header to move window"
            >
              <Screw angleDeg={14} size="sm" className="hidden sm:inline-flex" />
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <h3
                    className="text-sm sm:text-base font-extrabold tracking-tight truncate"
                    style={ENGRAVED_ON_GUNMETAL_STYLE}
                  >
                    Agency Operations &amp; Schedule
                  </h3>
                  <div className="mt-0.5 flex items-center gap-2 min-w-0">
                    <LcdWell className="px-2 py-0.5 text-[10.5px] font-bold truncate max-w-full">
                      {gameState.agencyName}
                    </LcdWell>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isCompactSandboxFares && (
                  <HardSwitchKey
                    tone="dark"
                    compact
                    active={showSandboxFareTabs}
                    onClick={() => setShowSandboxFareTabs((v) => !v)}
                    className="min-h-[34px] !px-2 text-[10.5px] whitespace-nowrap"
                    aria-label="Hide modal tabs"
                    title="Hide modal tabs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Tabs</span>
                  </HardSwitchKey>
                )}
                <HardSwitchKey
                  tone="dark"
                  compact
                  onClick={requestClose}
                  className="min-w-[36px] min-h-[36px] !px-2 shrink-0"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </HardSwitchKey>
              </div>
            </div>
          )}

          {/* 6-Tab Switcher Recessed Bay (collapsed by default in Sandbox Fares for full-height notebook) */}
          {(!isCompactSandboxFares || showSandboxFareTabs) && (
            <div className="px-2.5 sm:px-4 py-2 bg-[#0d1218] border-b border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)] grid grid-cols-3 sm:grid-cols-6 gap-1.5 shrink-0">
              {tabs.map((t) => (
                <HardSwitchKey
                  key={t.id}
                  compact
                  tone="frost"
                  active={activeTab === t.id}
                  onClick={() => requestTabChange(t.id)}
                  className="min-h-[34px] !px-1.5 sm:!px-2 text-[10.5px] sm:text-[11px] truncate"
                  title={t.label}
                >
                  {t.icon}
                  {t.shortLabel ? (
                    <>
                      <span className="sm:hidden truncate">{t.shortLabel}</span>
                      <span className="hidden sm:inline truncate">{t.label}</span>
                    </>
                  ) : (
                    <span className="truncate">{t.label}</span>
                  )}
                </HardSwitchKey>
              ))}
            </div>
          )}

          {/* Tab Body */}
          <div
            className={`${
              isCompactSandboxFares
                ? 'p-2 sm:p-2.5 overflow-y-auto space-y-2'
                : 'p-3.5 sm:p-4 overflow-y-auto space-y-3.5'
            } bg-[#151a22]`}
          >
            {activeTab === 'operations' && (
              <OperationsTab
                gameState={gameState}
                units={units}
                clockFmt={clockFmt}
                openHelpKey={openHelpKey}
                onToggleHelp={toggleHelp}
                onUpdatePolicies={onUpdatePolicies}
              />
            )}

            {activeTab === 'fares' && (
              <FaresTab
                gameState={gameState}
                onUpdatePolicies={onUpdatePolicies}
                onDirtyChange={setFareDraftDirty}
                onToast={onToast}
                showSandboxTabs={showSandboxFareTabs}
                onToggleSandboxTabs={() => setShowSandboxFareTabs((v) => !v)}
                onCloseModal={requestClose}
                onPreviewLondonMap={onPreviewLondonMap}
                onPreviewZurichMap={onPreviewZurichMap}
                showLondonRingOverlay={showLondonRingOverlay}
                onToggleLondonRingOverlay={onToggleLondonRingOverlay}
                showZurichZoneOverlay={showZurichZoneOverlay}
                onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
              />
            )}

            {activeTab === 'schedule' && (
              <ScheduleOverviewTab
                gameState={gameState}
                onUpdateRouteSchedule={onUpdateRouteSchedule}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsTab
                gameState={gameState}
                showAllStops={showAllStops}
                onToggleShowAllStops={onToggleShowAllStops}
                onUpdateSettings={onUpdateSettings}
                onUpdateDefaultRouteColor={onUpdateDefaultRouteColor}
                onResetDefaultRouteColors={onResetDefaultRouteColors}
                onRenameAgency={onRenameAgency}
                onToast={onToast}
              />
            )}

            {activeTab === 'guide' && (
              <div className="space-y-4">
                <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider"
                    style={ENGRAVED_ON_GUNMETAL_STYLE}
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-sky-300" />
                    <span>Interactive Training Sandbox</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {(
                      [
                        { id: 'bus', label: 'Bus' },
                        { id: 'streetcar', label: 'Streetcar' },
                        { id: 'lrt', label: 'Light Rail' },
                        { id: 'subway', label: 'Subway' },
                        { id: 'all', label: 'Play All' },
                      ] as const
                    ).map((tut) => (
                      <HardSwitchKey
                        key={tut.id}
                        compact
                        tone={tut.id === 'all' ? 'emerald' : 'frost'}
                        active={tut.id === 'all'}
                        onClick={() => onStartTutorial(tut.id)}
                        className={`min-h-[34px] whitespace-nowrap ${
                          tut.id === 'all' ? 'col-span-2 sm:col-span-1' : ''
                        }`}
                      >
                        {tut.label}
                      </HardSwitchKey>
                    ))}
                  </div>
                </div>
                <VisualGuideContent />
              </div>
            )}

            {activeTab === 'save' && (
              <SaveTab
                gameState={gameState}
                onExitToTitle={onExitToTitle}
                onToast={onToast}
              />
            )}
          </div>
        </ConsolePlate>
      </div>

      {/* Unsaved Sandbox Fare Draft confirmation slip */}
      {pendingNavAction && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-[300px] bg-[#faf6ed] border-2 border-stone-900 shadow-[0_18px_40px_rgba(0,0,0,0.65)] p-4 space-y-3 text-stone-900">
            <div className="text-[11px] font-extrabold uppercase tracking-wider border-b border-stone-700 pb-1">
              Unsaved Fare Amendments
            </div>
            <p className="text-[12px] leading-snug text-stone-700">
              You have unstamped blue-ink edits in the Fare Tariff Guide. Leave and discard them?
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingNavAction(null)}
                className="py-1.5 border border-stone-800 bg-white text-[11px] font-extrabold uppercase cursor-pointer hover:bg-stone-100"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingNavAction;
                  setPendingNavAction(null);
                  setFareDraftDirty(false);
                  setShowSandboxFareTabs(false);
                  if (target === 'close') onClose();
                  else setActiveTab(target);
                }}
                className="py-1.5 border border-[#b91c1c] bg-[#b91c1c] text-white text-[11px] font-extrabold uppercase cursor-pointer hover:bg-[#991b1b]"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
