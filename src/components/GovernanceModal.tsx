import React, { useRef, useState } from 'react';
import {
  AgencySettings,
  DEFAULT_ROUTE_COLORS,
  DefaultRouteColors,
  FareCapMode,
  GameState,
  PassPolicy,
  PaymentMethodsPolicy,
  RouteScheduleByDay,
  TransitRoute,
} from '../types/game';
import {
  deleteSavedCity,
  exportCityAsJsonFile,
  getDefaultSaveSlotKey,
  getSavedCities,
  saveCityToLocalStorage,
  SaveSlotResult,
  SaveSlotSummary,
} from '../utils/storage';
import { formatSpacingM } from '../utils/format';
import { formatHourClock } from '../engine/schedule';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  GraduationCap,
  GripHorizontal,
  HelpCircle,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { VisualGuideContent } from './VisualGuideContent';
import { ScheduleOverviewTab } from './ScheduleOverviewTab';
import { TutorialMode } from '../engine/tutorial';
import { NumericInput } from './NumericInput';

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
  onUpdatePolicies: (patch: {
    baseFare?: number;
    transferPolicy?: 'timed2h' | 'per_board';
    regionalCoFare?: boolean;
    paymentMethods?: PaymentMethodsPolicy;
    passPolicy?: PassPolicy;
    weeklyPassPrice?: number;
    monthlyPassPrice?: number;
    fareCapMode?: FareCapMode;
    fareCapValue?: number;
    serviceDayStartHour?: number;
    serviceDayEndHour?: number;
    amPeakStartHour?: number;
    amPeakEndHour?: number;
    pmPeakStartHour?: number;
    pmPeakEndHour?: number;
    maintenanceSpendPct?: number;
    layoverMinutes?: number;
    minStopSpacingM?: number;
    maxStopSpacingM?: number;
    expressMinStopSpacingM?: number;
    expressMaxStopSpacingM?: number;
    defaultPeakHeadway?: number;
    defaultOffPeakHeadway?: number;
    defaultNightHeadway?: number;
    busTerminalSpeedLimit?: number;
    washroomFee?: number;
    buskerPermitFee?: 0 | 75 | 250;
  }) => void;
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

const MODALITY_COLOR_FIELDS: { key: keyof DefaultRouteColors; label: string }[] = [
  { key: 'busLocal', label: 'Bus - Local' },
  { key: 'busExpress', label: 'Bus - Express' },
  { key: 'busNight', label: 'Bus - Overnight' },
  { key: 'streetcar', label: 'Streetcar' },
  { key: 'streetcarNight', label: 'Streetcar - Overnight' },
  { key: 'lrt', label: 'Light Rail' },
  { key: 'subway', label: 'Subway - Local' },
  { key: 'subwayExpress', label: 'Subway - Express' },
];

const HOUR_STEPS: number[] = [];
for (let h = 0; h < 24; h += 0.5) {
  HOUR_STEPS.push(h);
}

const PolicyHelpTip: React.FC<{
  id: string;
  text: string;
  openKey: string | null;
  onToggle: (id: string) => void;
}> = ({ id, text, openKey, onToggle }) => {
  const isOpen = openKey === id;
  return (
    <span className="relative inline-flex items-center group">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle(id);
        }}
        title={text}
        aria-label="Policy details"
        aria-expanded={isOpen}
        className={`w-4 h-4 rounded-full inline-flex items-center justify-center transition ${
          isOpen
            ? 'text-sky-300 bg-sky-500/20'
            : 'text-slate-400 hover:text-sky-300 hover:bg-slate-800'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      <span className="pointer-events-none hidden sm:group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-40 w-60 p-2 rounded-lg bg-slate-950 border border-slate-700 shadow-xl text-[10.5px] font-normal leading-snug text-slate-200 normal-case tracking-normal">
        {text}
      </span>
    </span>
  );
};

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
  const [nameDraft, setNameDraft] = useState(gameState.agencyName);
  const [savedSlots, setSavedSlots] = useState<SaveSlotSummary[]>(() => getSavedCities());
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>(() =>
    getDefaultSaveSlotKey(gameState)
  );
  const [customSlotName, setCustomSlotName] = useState<string>('');
  const [saveConfirmResult, setSaveConfirmResult] = useState<SaveSlotResult | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const { dragStyle, dragHandleProps } = useDraggableWindow(modalRef, true);

  const settings = gameState.settings;
  const units = settings?.units || 'metric';
  const clockFmt = settings?.clockFormat || '24h';
  const minSpacing = gameState.minStopSpacingM ?? 400;
  const maxSpacing = Math.max(minSpacing + 50, gameState.maxStopSpacingM ?? 765);
  const expMinSpacing = gameState.expressMinStopSpacingM ?? 700;
  const expMaxSpacing = Math.max(expMinSpacing + 100, gameState.expressMaxStopSpacingM ?? 1600);
  const defaultPeak = gameState.defaultPeakHeadway ?? 10;
  const defaultOffPeak = gameState.defaultOffPeakHeadway ?? 20;
  const defaultNight = gameState.defaultNightHeadway ?? 30;
  const maintPct = gameState.maintenanceSpendPct ?? 100;
  const layoverMin = gameState.layoverMinutes ?? 6;
  const busTermSpeed = gameState.busTerminalSpeedLimit ?? 15;
  const crowdingIdx = gameState.systemCrowdingIndex ?? 0;

  const paymentMethods: PaymentMethodsPolicy = gameState.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const passPolicy = gameState.passPolicy || 'both';
  const fareCapMode = gameState.fareCapMode || 'none';
  const [openHelpKey, setOpenHelpKey] = useState<string | null>(null);
  const toggleHelp = (key: string) =>
    setOpenHelpKey((prev) => (prev === key ? null : key));
  const hasWeeklyPass = passPolicy === 'weekly' || passPolicy === 'both';
  const hasMonthlyPass = passPolicy === 'monthly' || passPolicy === 'both';
  const updatePassToggles = (nextWeekly: boolean, nextMonthly: boolean) => {
    const nextPolicy: PassPolicy =
      nextWeekly && nextMonthly
        ? 'both'
        : nextWeekly
        ? 'weekly'
        : nextMonthly
        ? 'monthly'
        : 'none';
    onUpdatePolicies({ passPolicy: nextPolicy });
  };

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
            <>
              {/* Service Day & Peak Hour Clocks */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Service Day &amp; Peak Hour Windows
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Peak hours apply across Weekdays, Sat &amp; Sun
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">
                      Day Service Starts
                    </label>
                    <select
                      value={gameState.serviceDayStartHour ?? 5.5}
                      onChange={(e) =>
                        onUpdatePolicies({ serviceDayStartHour: Number(e.target.value) })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                    >
                      {HOUR_STEPS.map((h) => (
                        <option key={`ds-${h}`} value={h}>
                          {formatHourClock(h, clockFmt)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">
                      Day Ends / Overnight Starts
                    </label>
                    <select
                      value={gameState.serviceDayEndHour ?? 1.5}
                      onChange={(e) =>
                        onUpdatePolicies({ serviceDayEndHour: Number(e.target.value) })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                    >
                      {HOUR_STEPS.map((h) => (
                        <option key={`de-${h}`} value={h}>
                          {formatHourClock(h, clockFmt)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-end">
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[10.5px] text-slate-300">
                      Agency Overnight:{' '}
                      <strong className="font-mono text-indigo-300">
                        {formatHourClock(gameState.serviceDayEndHour ?? 1.5, clockFmt)}–
                        {formatHourClock(gameState.serviceDayStartHour ?? 5.5, clockFmt)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase text-amber-300">
                      AM Peak Window
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={gameState.amPeakStartHour ?? 7}
                        onChange={(e) =>
                          onUpdatePolicies({ amPeakStartHour: Number(e.target.value) })
                        }
                        className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                      >
                        {HOUR_STEPS.map((h) => (
                          <option key={`ams-${h}`} value={h}>
                            {formatHourClock(h, clockFmt)}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-slate-400">to</span>
                      <select
                        value={gameState.amPeakEndHour ?? 9.5}
                        onChange={(e) =>
                          onUpdatePolicies({ amPeakEndHour: Number(e.target.value) })
                        }
                        className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                      >
                        {HOUR_STEPS.map((h) => (
                          <option key={`ame-${h}`} value={h}>
                            {formatHourClock(h, clockFmt)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase text-amber-300">
                      PM Peak Window
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={gameState.pmPeakStartHour ?? 15.5}
                        onChange={(e) =>
                          onUpdatePolicies({ pmPeakStartHour: Number(e.target.value) })
                        }
                        className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                      >
                        {HOUR_STEPS.map((h) => (
                          <option key={`pms-${h}`} value={h}>
                            {formatHourClock(h, clockFmt)}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-slate-400">to</span>
                      <select
                        value={gameState.pmPeakEndHour ?? 18.5}
                        onChange={(e) =>
                          onUpdatePolicies({ pmPeakEndHour: Number(e.target.value) })
                        }
                        className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                      >
                        {HOUR_STEPS.map((h) => (
                          <option key={`pme-${h}`} value={h}>
                            {formatHourClock(h, clockFmt)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Maintenance, Layover & Weighted System Crowding Diagnostic */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Fleet Upkeep, Terminal Layover &amp; Service Quality
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                    <div className="flex justify-between items-center text-xs font-bold text-slate-200 mb-1 gap-1.5">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span className="truncate">Maintenance &amp; Cleaning Budget</span>
                        <PolicyHelpTip
                          id="maint"
                          text="Under-funding below 90% leaves stations & fleet grimy, hurting public reputation."
                          openKey={openHelpKey}
                          onToggle={toggleHelp}
                        />
                      </span>
                      <span
                        className={`font-mono shrink-0 ${
                          maintPct < 90
                            ? 'text-rose-400'
                            : maintPct > 105
                            ? 'text-emerald-400'
                            : 'text-sky-300'
                        }`}
                      >
                        {maintPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={150}
                      step={5}
                      value={maintPct}
                      onChange={(e) =>
                        onUpdatePolicies({ maintenanceSpendPct: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                    {openHelpKey === 'maint' && (
                      <div className="mt-1.5 px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                        Under-funding below 90% leaves stations &amp; fleet grimy, hurting public reputation.
                      </div>
                    )}
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                    <div className="flex justify-between items-center text-xs font-bold text-slate-200 mb-1 gap-1.5">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span className="truncate">Terminal Layover Cushion</span>
                        <PolicyHelpTip
                          id="layover"
                          text="Adequate operator recovery time improves schedule adherence & service quality."
                          openKey={openHelpKey}
                          onToggle={toggleHelp}
                        />
                      </span>
                      <span
                        className={`font-mono shrink-0 ${
                          layoverMin < 5 ? 'text-amber-300' : 'text-emerald-400'
                        }`}
                      >
                        {layoverMin} min
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={15}
                      step={1}
                      value={layoverMin}
                      onChange={(e) =>
                        onUpdatePolicies({ layoverMinutes: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-500"
                    />
                    {openHelpKey === 'layover' && (
                      <div className="mt-1.5 px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                        Adequate operator recovery time improves schedule adherence &amp; service quality.
                      </div>
                    )}
                  </div>
                </div>

                {/* Bus Terminal Speed Limit */}
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1.5">
                  <div className="flex justify-between items-center text-xs font-bold text-slate-200 gap-2">
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <span className="truncate">Bus Terminal Bay Speed Limit</span>
                      <PolicyHelpTip
                        id="bus_term_spd"
                        text="Controls coach speed inside off-street bus terminal bays (can be overridden per terminal)."
                        openKey={openHelpKey}
                        onToggle={toggleHelp}
                      />
                    </span>
                    <span className="font-mono text-sky-300 shrink-0">
                      {units === 'imperial'
                        ? `${Math.round(busTermSpeed * 0.621371)} mph`
                        : `${busTermSpeed} km/h`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={30}
                    step={5}
                    value={busTermSpeed}
                    onChange={(e) =>
                      onUpdatePolicies({ busTerminalSpeedLimit: Number(e.target.value) })
                    }
                    className="w-full accent-sky-500"
                  />
                  {openHelpKey === 'bus_term_spd' && (
                    <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                      Controls coach speed inside off-street bus terminal bays (can be overridden per terminal).
                    </div>
                  )}
                </div>

                {/* Public Washroom Fee Policy */}
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 min-w-0">
                      <span className="text-xs font-bold text-slate-200 truncate">
                        Public Washroom Fee (WC)
                      </span>
                      <PolicyHelpTip
                        id="wc_fee"
                        text="Free washrooms improve rider comfort & reputation ($450/day cleaning upkeep each). Paid turnstiles offset upkeep at a reputation cost."
                        openKey={openHelpKey}
                        onToggle={toggleHelp}
                      />
                    </div>
                    <span className="font-mono text-xs font-extrabold text-sky-300 shrink-0">
                      {(gameState.washroomFee ?? 0) <= 0.005
                        ? 'FREE ($0.00)'
                        : `$${(gameState.washroomFee ?? 0).toFixed(2)}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={Math.min(2, Math.max(0, gameState.washroomFee ?? 0))}
                      onChange={(e) =>
                        onUpdatePolicies({ washroomFee: +Number(e.target.value).toFixed(2) })
                      }
                      aria-label="Public Washroom Fee Slider"
                      className="flex-1 min-w-0 accent-sky-500"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs font-mono text-emerald-400">$</span>
                      <NumericInput
                        value={+(gameState.washroomFee ?? 0).toFixed(2)}
                        min={0}
                        max={2}
                        allowDecimal
                        decimals={2}
                        ariaLabel="Public Washroom Fee"
                        onChange={(nextVal) =>
                          onUpdatePolicies({ washroomFee: +Math.max(0, Math.min(2, nextVal)).toFixed(2) })
                        }
                        className="w-16 min-h-[32px] px-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
                      />
                    </div>
                  </div>
                  {openHelpKey === 'wc_fee' && (
                    <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                      Free washrooms improve rider comfort &amp; reputation ($450/day cleaning upkeep each). Paid turnstiles offset upkeep at a reputation cost.
                    </div>
                  )}
                </div>

                {/* Licensed Busking Zone Permit Fee Policy */}
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 min-w-0">
                      <span className="text-xs font-bold text-slate-200 truncate">
                        Licensed Busking Zone Permit Fee
                      </span>
                      <PolicyHelpTip
                        id="busker_fee"
                        text="Busking unlocks at stations hitting ≥1,500 pax/day for 30 days (off by default). Permit pricing shapes performer variety vs quality."
                        openKey={openHelpKey}
                        onToggle={toggleHelp}
                      />
                    </div>
                    <span className="font-mono text-xs font-extrabold text-amber-300 shrink-0">
                      {(gameState.buskerPermitFee ?? 75) === 0
                        ? '$0/mo'
                        : `$${gameState.buskerPermitFee ?? 75}/mo`}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { fee: 0 as const, label: '$0 Open Stage', hint: 'High Variety' },
                        { fee: 75 as const, label: '$75/mo Standard', hint: 'Balanced' },
                        { fee: 250 as const, label: '$250/mo Jury', hint: 'High Quality' },
                      ] as const
                    ).map((opt) => {
                      const active = (gameState.buskerPermitFee ?? 75) === opt.fee;
                      return (
                        <button
                          key={opt.fee}
                          type="button"
                          onClick={() => onUpdatePolicies({ buskerPermitFee: opt.fee })}
                          className={`min-h-[38px] px-2 py-1 rounded-lg border text-left transition ${
                            active
                              ? 'bg-amber-600/25 border-amber-400 text-white'
                              : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                          <div className="text-[9.5px] text-slate-400 leading-tight mt-0.5">{opt.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                  {openHelpKey === 'busker_fee' && (
                    <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                      Busking unlocks at stations hitting ≥1,500 pax/day for 30 days (off by default). Permit pricing shapes performer variety vs quality.
                    </div>
                  )}
                </div>

                {/* Read-only under-the-hood Weighted System Crowding Index */}
                <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 min-w-0">
                      <span className="text-xs font-bold text-slate-200">
                        Weighted System Crowding Index (Read-Only)
                      </span>
                      <PolicyHelpTip
                        id="crowding"
                        text="Weighted by passenger-km across active routes · High crowding depresses reputation and ridership."
                        openKey={openHelpKey}
                        onToggle={toggleHelp}
                      />
                    </div>
                    <div
                      className={`px-3 py-1 rounded-lg border font-mono text-sm font-extrabold tabular-nums ${
                        crowdingIdx > 100
                          ? 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                          : crowdingIdx > 85
                          ? 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                          : 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {crowdingIdx}%
                    </div>
                  </div>
                  {openHelpKey === 'crowding' && (
                    <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                      Weighted by passenger-km across active routes · High crowding depresses reputation and ridership.
                    </div>
                  )}
                </div>
              </div>

              {/* Auto-Stop Spacing Policy */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Auto-Stop Spacing Policy
                  </div>
                  <PolicyHelpTip
                    id="walk_sheds"
                    text="Walk sheds: 4t (~340m) Day Local Bus · 5t (~425m) Express Bus & Surface Rail · 7t (~595m) Overnight"
                    openKey={openHelpKey}
                    onToggle={toggleHelp}
                  />
                </div>
                {openHelpKey === 'walk_sheds' && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                    Walk sheds: <strong className="text-white">4t (~340m)</strong> Day Local Bus ·{' '}
                    <strong className="text-white">5t (~425m)</strong> Express Bus &amp; Surface Rail ·{' '}
                    <strong className="text-white">7t (~595m)</strong> Overnight
                  </div>
                )}

                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/90 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    Standard / Local &amp; Overnight Routes
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                        <span>Min Distance</span>
                        <span className="font-mono text-sky-300">
                          {formatSpacingM(minSpacing, units)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={150}
                        max={600}
                        step={25}
                        value={minSpacing}
                        onChange={(e) => {
                          const nextMin = Number(e.target.value);
                          onUpdatePolicies({
                            minStopSpacingM: nextMin,
                            maxStopSpacingM: Math.max(nextMin + 50, maxSpacing),
                          });
                        }}
                        className="w-full accent-sky-500"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                        <span>Max Distance</span>
                        <span className="font-mono text-sky-300">
                          {formatSpacingM(maxSpacing, units)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={Math.max(400, minSpacing + 50)}
                        max={1200}
                        step={5}
                        value={maxSpacing}
                        onChange={(e) =>
                          onUpdatePolicies({
                            maxStopSpacingM: Number(e.target.value),
                          })
                        }
                        className="w-full accent-sky-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/90 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Express Routes
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                        <span>Min Distance</span>
                        <span className="font-mono text-amber-300">
                          {formatSpacingM(expMinSpacing, units)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={400}
                        max={1600}
                        step={50}
                        value={expMinSpacing}
                        onChange={(e) => {
                          const nextMin = Number(e.target.value);
                          onUpdatePolicies({
                            expressMinStopSpacingM: nextMin,
                            expressMaxStopSpacingM: Math.max(nextMin + 100, expMaxSpacing),
                          });
                        }}
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                        <span>Max Distance</span>
                        <span className="font-mono text-amber-300">
                          {formatSpacingM(expMaxSpacing, units)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={Math.max(700, expMinSpacing + 100)}
                        max={2800}
                        step={100}
                        value={expMaxSpacing}
                        onChange={(e) =>
                          onUpdatePolicies({
                            expressMaxStopSpacingM: Number(e.target.value),
                          })
                        }
                        className="w-full accent-amber-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Default Route Headways */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Default Route Headways (New Corridors)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                      <span>Peak</span>
                      <span className="font-mono text-sky-300">{defaultPeak} min</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={30}
                      value={defaultPeak}
                      onChange={(e) =>
                        onUpdatePolicies({ defaultPeakHeadway: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                      <span>Off-Peak</span>
                      <span className="font-mono text-sky-300">{defaultOffPeak} min</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={60}
                      value={defaultOffPeak}
                      onChange={(e) =>
                        onUpdatePolicies({ defaultOffPeakHeadway: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                      <span>Overnight</span>
                      <span className="font-mono text-indigo-300">{defaultNight} min</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={60}
                      step={5}
                      value={defaultNight}
                      onChange={(e) =>
                        onUpdatePolicies({ defaultNightHeadway: Number(e.target.value) })
                      }
                      className="w-full accent-indigo-400"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'fares' && (
            <>
              {/* Base Fare & Transfer Rules */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Single-Ride Fare &amp; Transfers
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label className="text-xs font-bold text-slate-200">Adult Base Fare</label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-mono text-emerald-400">$</span>
                    <NumericInput
                      value={gameState.baseFare}
                      min={0.5}
                      max={10}
                      allowDecimal
                      decimals={2}
                      ariaLabel="Adult Base Fare"
                      onChange={(nextVal) => onUpdatePolicies({ baseFare: nextVal })}
                      className="w-20 min-h-[36px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdatePolicies({ transferPolicy: 'timed2h' })}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                      gameState.transferPolicy === 'timed2h'
                        ? 'bg-sky-600 border-sky-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    2-Hour Timed Unlimited
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdatePolicies({ transferPolicy: 'per_board' })}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                      gameState.transferPolicy === 'per_board'
                        ? 'bg-sky-600 border-sky-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    Pay-Per-Boarding
                  </button>
                </div>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                  <span>Regional Rail Co-Fare Integration</span>
                  <input
                    type="checkbox"
                    checked={gameState.regionalCoFare}
                    onChange={(e) => onUpdatePolicies({ regionalCoFare: e.target.checked })}
                    className="accent-sky-500 w-4 h-4"
                  />
                </label>
              </div>

              {/* Payment Acceptance Options */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Accepted Payment Methods
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        key: 'cash',
                        label: 'Cash / Tokens',
                        desc: 'Slowest boarding if primary',
                      },
                      {
                        key: 'smartcard',
                        label: 'Transit Smartcard',
                        desc: 'Fast tap & pass support',
                      },
                      {
                        key: 'tapCard',
                        label: 'Credit / Debit Tap',
                        desc: '+4% riders · 2.2% fee',
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.key}
                      className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-200">{opt.label}</div>
                        <div className="text-[10px] text-slate-400">{opt.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={paymentMethods[opt.key]}
                        onChange={(e) => {
                          const next = { ...paymentMethods, [opt.key]: e.target.checked };
                          if (!next.cash && !next.smartcard && !next.tapCard) {
                            next.cash = true;
                          }
                          onUpdatePolicies({ paymentMethods: next });
                        }}
                        className="accent-sky-500 w-4 h-4 mt-0.5 shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Passes & Fare Capping */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Passes &amp; Fare Capping
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    Unlimited Ride Passes
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {/* Weekly Pass */}
                    <div
                      className={`min-w-0 p-2.5 rounded-lg border transition flex flex-col gap-2 ${
                        hasWeeklyPass
                          ? 'bg-slate-900/90 border-sky-500/45'
                          : 'bg-slate-900/45 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-200 truncate">
                          Weekly
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs font-mono text-emerald-400">$</span>
                          <NumericInput
                            value={gameState.weeklyPassPrice ?? 42}
                            min={10}
                            max={150}
                            ariaLabel="Weekly Pass Price"
                            onChange={(nextVal) => onUpdatePolicies({ weeklyPassPrice: nextVal })}
                            className="w-14 min-w-0 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={hasWeeklyPass}
                        aria-label="Toggle Weekly Pass"
                        onClick={() => updatePassToggles(!hasWeeklyPass, hasMonthlyPass)}
                        className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 cursor-pointer"
                      >
                        <span
                          className={`text-[10.5px] font-bold ${
                            hasWeeklyPass ? 'text-sky-300' : 'text-slate-500'
                          }`}
                        >
                          {hasWeeklyPass ? 'Offered' : 'Off'}
                        </span>
                        <span
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                            hasWeeklyPass
                              ? 'bg-sky-600 border-sky-400'
                              : 'bg-slate-800 border-slate-600'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                              hasWeeklyPass ? 'translate-x-4' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    </div>

                    {/* Monthly Pass */}
                    <div
                      className={`min-w-0 p-2.5 rounded-lg border transition flex flex-col gap-2 ${
                        hasMonthlyPass
                          ? 'bg-slate-900/90 border-sky-500/45'
                          : 'bg-slate-900/45 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-200 truncate">
                          Monthly
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs font-mono text-emerald-400">$</span>
                          <NumericInput
                            value={gameState.monthlyPassPrice ?? 148}
                            min={40}
                            max={400}
                            ariaLabel="Monthly Pass Price"
                            onChange={(nextVal) => onUpdatePolicies({ monthlyPassPrice: nextVal })}
                            className="w-14 min-w-0 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={hasMonthlyPass}
                        aria-label="Toggle Monthly Pass"
                        onClick={() => updatePassToggles(hasWeeklyPass, !hasMonthlyPass)}
                        className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 cursor-pointer"
                      >
                        <span
                          className={`text-[10.5px] font-bold ${
                            hasMonthlyPass ? 'text-sky-300' : 'text-slate-500'
                          }`}
                        >
                          {hasMonthlyPass ? 'Offered' : 'Off'}
                        </span>
                        <span
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                            hasMonthlyPass
                              ? 'bg-sky-600 border-sky-400'
                              : 'bg-slate-800 border-slate-600'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                              hasMonthlyPass ? 'translate-x-4' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    Automatic Fare Capping
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'No Cap', defaultVal: 0 },
                        { id: 'weekly_rides', label: 'Weekly # Rides', defaultVal: 12 },
                        { id: 'weekly_spend', label: 'Weekly $ Cap', defaultVal: 40 },
                        { id: 'monthly_spend', label: 'Monthly $ Cap', defaultVal: 145 },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          onUpdatePolicies({
                            fareCapMode: c.id as FareCapMode,
                            fareCapValue: c.id === fareCapMode ? gameState.fareCapValue : c.defaultVal,
                          })
                        }
                        className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-bold ${
                          fareCapMode === c.id
                            ? 'bg-emerald-600 border-emerald-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                {fareCapMode !== 'none' && (
                  <div className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg bg-slate-900/80 border border-slate-800">
                    <span className="text-xs font-bold text-slate-200">
                      {fareCapMode === 'weekly_rides'
                        ? 'Paid Rides per Week Before Free'
                        : fareCapMode === 'weekly_spend'
                        ? 'Maximum Weekly Spend ($)'
                        : 'Maximum Monthly Spend ($)'}
                    </span>
                    <NumericInput
                      value={gameState.fareCapValue ?? 12}
                      min={fareCapMode === 'weekly_rides' ? 4 : 15}
                      max={fareCapMode === 'monthly_spend' ? 400 : 200}
                      ariaLabel="Fare Cap Value"
                      onChange={(nextVal) => onUpdatePolicies({ fareCapValue: nextVal })}
                      className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right"
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'schedule' && (
            <ScheduleOverviewTab
              gameState={gameState}
              onUpdateRouteSchedule={onUpdateRouteSchedule}
            />
          )}

          {activeTab === 'settings' && (
            <>
              {/* Agency Name */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Transit Agency Name
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={nameDraft}
                    maxLength={48}
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="flex-1 min-h-[38px] px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onRenameAgency(nameDraft.trim() || gameState.agencyName);
                      onToast('Agency name updated.');
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white"
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* Default Route Colours by Modality */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Default Route Colours by Modality
                  </div>
                  <button
                    type="button"
                    onClick={onResetDefaultRouteColors}
                    className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Defaults</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {MODALITY_COLOR_FIELDS.map(({ key, label }) => {
                    const colorVal =
                      settings?.defaultRouteColors?.[key] || DEFAULT_ROUTE_COLORS[key];
                    return (
                      <label
                        key={key}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 cursor-pointer hover:border-slate-700 transition min-w-0"
                      >
                        <input
                          type="color"
                          value={colorVal}
                          onChange={(e) => onUpdateDefaultRouteColor(key, e.target.value)}
                          aria-label={`${label} default colour`}
                          className="w-6 h-6 rounded bg-transparent border border-slate-600 cursor-pointer shrink-0"
                        />
                        <span className="text-[11px] sm:text-xs font-semibold text-slate-200 leading-tight truncate">
                          {label}
                        </span>
                      </label>
                    );
                  })}
                  {(() => {
                    const regColor =
                      settings?.defaultRouteColors?.regionalRail || DEFAULT_ROUTE_COLORS.regionalRail;
                    return (
                      <label className="col-span-2 flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                        <input
                          type="color"
                          value={regColor}
                          onChange={(e) =>
                            onUpdateDefaultRouteColor('regionalRail', e.target.value)
                          }
                          aria-label="Regional Rail default colour"
                          className="w-6 h-6 rounded bg-transparent border border-slate-600 cursor-pointer shrink-0"
                        />
                        <span className="text-[11px] sm:text-xs font-semibold text-slate-200 leading-tight">
                          Regional Rail
                        </span>
                      </label>
                    );
                  })()}
                </div>
              </div>

              {/* Map & Display */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Map &amp; Display
                </div>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                  <span>Show Route Number Boxes on Map</span>
                  <input
                    type="checkbox"
                    checked={settings?.showRouteShields ?? true}
                    onChange={(e) => onUpdateSettings({ showRouteShields: e.target.checked })}
                    className="accent-sky-500 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                  <span>Show All Curb Stops</span>
                  <input
                    type="checkbox"
                    checked={showAllStops}
                    onChange={onToggleShowAllStops}
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Distance Units
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(['metric', 'imperial'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => onUpdateSettings({ units: u })}
                          className={`min-h-[32px] px-2 rounded-md border text-[11px] font-bold ${
                            units === u
                              ? 'bg-sky-600 border-sky-400 text-white'
                              : 'bg-slate-900 border-slate-700 text-slate-300'
                          }`}
                        >
                          {u === 'metric' ? 'Metric' : 'Imperial'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Clock Format
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(['24h', '12h'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => onUpdateSettings({ clockFormat: fmt })}
                          className={`min-h-[32px] px-2 rounded-md border text-[11px] font-bold ${
                            (settings?.clockFormat || '24h') === fmt
                              ? 'bg-sky-600 border-sky-400 text-white'
                              : 'bg-slate-900 border-slate-700 text-slate-300'
                          }`}
                        >
                          {fmt === '24h' ? '24h' : '12h AM/PM'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Workflow Preferences */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Workflow Preferences
                </div>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                  <span>Auto-generate stops when finishing a route</span>
                  <input
                    type="checkbox"
                    checked={settings?.autoGenerateStops ?? true}
                    onChange={(e) => onUpdateSettings({ autoGenerateStops: e.target.checked })}
                    className="accent-sky-500 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                  <span>Auto-close drawer when selecting a build tool</span>
                  <input
                    type="checkbox"
                    checked={settings?.autoCloseDrawerOnTool ?? true}
                    onChange={(e) =>
                      onUpdateSettings({ autoCloseDrawerOnTool: e.target.checked })
                    }
                    className="accent-sky-500 w-4 h-4"
                  />
                </label>
              </div>
            </>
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
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 space-y-1">
                <div>
                  <span className="text-slate-400">City: </span>
                  <strong className="text-white">{gameState.cityName}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Agency: </span>
                  <strong className="text-white">{gameState.agencyName}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Mode / Day: </span>
                  <strong className="text-sky-300">
                    {gameState.gameMode === 'sandbox' ? 'Sandbox' : 'Budget'} · Day {gameState.day}
                  </strong>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Browser Save Slots
                  </div>
                  <span className="text-[10.5px] font-mono text-slate-400">
                    {savedSlots.length} stored
                  </span>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedSlotKey(getDefaultSaveSlotKey(gameState))}
                    className={`w-full px-2.5 py-2 rounded-lg border text-left transition flex items-center justify-between gap-2 ${
                      selectedSlotKey === getDefaultSaveSlotKey(gameState)
                        ? 'bg-emerald-600/20 border-emerald-400 text-white'
                        : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        Default Slot ({gameState.cityName})
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Main browser slot for this city &amp; agency
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-300 shrink-0">DEFAULT</span>
                  </button>

                  {savedSlots
                    .filter((s) => s.key !== getDefaultSaveSlotKey(gameState))
                    .map((slot) => (
                      <div
                        key={slot.key}
                        className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 transition ${
                          selectedSlotKey === slot.key
                            ? 'bg-emerald-600/20 border-emerald-400 text-white'
                            : 'bg-slate-900/80 border-slate-800 text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSlotKey(slot.key);
                            if (slot.slotLabel) setCustomSlotName(slot.slotLabel);
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="text-xs font-bold truncate">
                            {slot.slotLabel || `${slot.cityName} — ${slot.agencyName}`}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            Day {slot.day} · {new Date(slot.savedAt).toLocaleString()}
                            {slot.sizeKb ? ` · ${slot.sizeKb} KB` : ''}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteSavedCity(slot.key);
                            setSavedSlots(getSavedCities());
                            if (selectedSlotKey === slot.key) {
                              setSelectedSlotKey(getDefaultSaveSlotKey(gameState));
                            }
                          }}
                          title="Delete slot"
                          className="p-1.5 rounded bg-slate-800 hover:bg-rose-900/70 text-slate-400 hover:text-rose-200 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/80">
                  <input
                    type="text"
                    value={customSlotName}
                    maxLength={40}
                    onChange={(e) => setCustomSlotName(e.target.value)}
                    placeholder="New slot name (e.g. Pre-Subway Phase 2)"
                    className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500"
                    aria-label="New Save Slot Name"
                  />
                  <button
                    type="button"
                    disabled={!customSlotName.trim()}
                    onClick={() => {
                      const label = customSlotName.trim();
                      const res = saveCityToLocalStorage(gameState, { slotLabel: label });
                      setSavedSlots(getSavedCities());
                      setSaveConfirmResult(res);
                      if (res.ok && res.summary) {
                        setSelectedSlotKey(res.summary.key);
                        setCustomSlotName('');
                        onToast(`Saved "${label}" to browser storage.`);
                      }
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[11px] font-extrabold text-white flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save New Slot</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const existing = savedSlots.find((s) => s.key === selectedSlotKey);
                    const res = saveCityToLocalStorage(gameState, {
                      slotKey: selectedSlotKey,
                      slotLabel: existing?.slotLabel,
                    });
                    setSavedSlots(getSavedCities());
                    setSaveConfirmResult(res);
                    if (res.ok) {
                      onToast(
                        `Saved "${existing?.slotLabel || gameState.cityName}" to browser storage.`
                      );
                    }
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    Save to{' '}
                    {savedSlots.find((s) => s.key === selectedSlotKey)?.slotLabel ||
                      (selectedSlotKey === getDefaultSaveSlotKey(gameState)
                        ? `Default (${gameState.cityName})`
                        : 'Selected Slot')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportCityAsJsonFile(gameState);
                    onToast('Exported .JSON municipal archive.');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Export City (.JSON)</span>
                </button>

                <button
                  type="button"
                  onClick={onExitToTitle}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Return to Title Screen</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {saveConfirmResult && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSaveConfirmResult(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                {saveConfirmResult.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                )}
                <h4 className="text-sm font-extrabold text-white">
                  {saveConfirmResult.ok ? 'City Saved to Browser' : 'Browser Save Failed'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSaveConfirmResult(null)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {saveConfirmResult.ok && saveConfirmResult.summary ? (
              <div className="p-3 rounded-xl bg-slate-950/80 border border-emerald-500/30 text-xs text-slate-200 space-y-1">
                <div>
                  <span className="text-slate-400">Slot: </span>
                  <strong className="text-emerald-300">
                    {saveConfirmResult.summary.slotLabel ||
                      `Default (${saveConfirmResult.summary.cityName})`}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400">Progress: </span>
                  <span className="font-mono">
                    Day {saveConfirmResult.summary.day} ·{' '}
                    {saveConfirmResult.summary.dailyRidership.toLocaleString()} daily pax
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Saved: </span>
                  <span className="font-mono">
                    {new Date(saveConfirmResult.summary.savedAt).toLocaleTimeString()}
                    {saveConfirmResult.sizeKb ? ` (${saveConfirmResult.sizeKb} KB)` : ''}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-rose-200 leading-relaxed">
                  {saveConfirmResult.error || 'Unable to write save to browser storage.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    exportCityAsJsonFile(gameState);
                    setSaveConfirmResult(null);
                    onToast('Exported .JSON municipal archive.');
                  }}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .JSON Backup Instead</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSaveConfirmResult(null)}
              className="w-full min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
