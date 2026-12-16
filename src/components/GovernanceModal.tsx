import React, { useRef, useState } from 'react';
import {
  AgencySettings,
  DefaultRouteColors,
  GameState,
  RouteScheduleByDay,
  TransitRoute,
} from '../types/game';
import {
  BookOpen,
  CalendarClock,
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
}) => {
  const [activeTab, setActiveTab] = useState<GovernanceTab>(initialTab);
  const [openHelpKey, setOpenHelpKey] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const { dragStyle, dragHandleProps } = useDraggableWindow(modalRef, true);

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
    { id: 'fares', label: 'Fares', icon: <CreditCard className="w-3.5 h-3.5 shrink-0" /> },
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
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5">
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
          {/* Draggable Bolted Header */}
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
            <HardSwitchKey
              tone="dark"
              compact
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] !px-2 shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </HardSwitchKey>
          </div>

          {/* 6-Tab Switcher Recessed Bay */}
          <div className="px-2.5 sm:px-4 py-2 bg-[#0d1218] border-b border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)] grid grid-cols-3 sm:grid-cols-6 gap-1.5 shrink-0">
            {tabs.map((t) => (
              <HardSwitchKey
                key={t.id}
                compact
                tone="frost"
                active={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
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

          {/* Tab Body */}
          <div className="p-3.5 sm:p-4 overflow-y-auto space-y-3.5 bg-[#151a22]">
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
              <FaresTab gameState={gameState} onUpdatePolicies={onUpdatePolicies} />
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
    </div>
  );
};
