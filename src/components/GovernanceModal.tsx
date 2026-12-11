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
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5">
      <div
        ref={modalRef}
        style={dragStyle}
        className={`w-full ${
          activeTab === 'schedule' ? 'max-w-5xl' : 'max-w-2xl'
        } bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] transition-[max-width] duration-150`}
      >
        {/* Draggable Header */}
        <div
          {...dragHandleProps}
          className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/60 cursor-move touch-none select-none shrink-0"
          title="Drag header to move window"
        >
          <div className="flex items-center gap-2 min-w-0">
            <GripHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                Agency Operations &amp; Schedule
              </h3>
              <p className="text-[11px] text-slate-400 truncate">{gameState.agencyName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 6-Tab Switcher */}
        <div className="px-2.5 sm:px-4 pt-2 pb-2 bg-slate-950/40 border-b border-slate-800 grid grid-cols-3 sm:grid-cols-6 gap-1.5 shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[34px] px-1.5 sm:px-2 rounded-lg text-[10.5px] sm:text-[11px] font-bold flex items-center justify-center gap-1 transition truncate ${
                activeTab === t.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
              }`}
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
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="p-4 overflow-y-auto space-y-4">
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
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-400">
                  <GraduationCap className="w-3.5 h-3.5" />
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
                    <button
                      key={tut.id}
                      type="button"
                      onClick={() => onStartTutorial(tut.id)}
                      className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                        tut.id === 'all'
                          ? 'col-span-2 sm:col-span-1 bg-sky-600 hover:bg-sky-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
                      }`}
                    >
                      {tut.label}
                    </button>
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
      </div>
    </div>
  );
};
