import React, { useEffect, useState } from 'react';
import { ChevronDown, Compass, Hammer, Keyboard, RotateCcw } from 'lucide-react';
import {
  AgencySettings,
  DEFAULT_NEIGHBOURHOOD_PALETTE,
  DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR,
  DEFAULT_ROUTE_ADVISOR_SETTINGS,
  DEFAULT_ROUTE_COLORS,
  DEFAULT_SCHEDULE_DAY_COLORS,
  DefaultRouteColors,
  GameState,
  RouteAdvisorLayoutStyle,
  RouteAdvisorLengthUnit,
  RouteAdvisorModePref,
  RouteAdvisorSettings,
  ScheduleDayColors,
} from '../../types/game';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
  MODALITY_COLOR_FIELDS,
} from './governanceShared';
import { HardSwitchKey, LcdWell, RockerSwitch, RubberKey } from '../console/ConsolePrimitives';
import {
  formatBindingLabel,
  KEYBINDING_META,
  KeybindingAction,
  keyboardEventToBinding,
  useHasDesktopOrKeyboardControls,
  useKeybindings,
} from '../../utils/keybindings';

interface SettingsTabProps {
  gameState: GameState;
  showAllStops: boolean;
  onToggleShowAllStops: () => void;
  onUpdateSettings: (patch: Partial<AgencySettings>) => void;
  onUpdateDefaultRouteColor: (key: keyof DefaultRouteColors, color: string) => void;
  onResetDefaultRouteColors: () => void;
  onRenameAgency: (name: string) => void;
  onToast: (msg: string) => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  gameState,
  showAllStops,
  onToggleShowAllStops,
  onUpdateSettings,
  onUpdateDefaultRouteColor,
  onResetDefaultRouteColors,
  onRenameAgency,
  onToast,
}) => {
  const [nameDraft, setNameDraft] = useState(gameState.agencyName);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const showDesktopControls = useHasDesktopOrKeyboardControls();
  const { bindings, updateBinding, resetAllBindings } = useKeybindings();
  const [capturingAction, setCapturingAction] = useState<KeybindingAction | null>(null);

  useEffect(() => {
    if (!capturingAction) {
      delete document.body.dataset.rebindCapture;
      return;
    }
    document.body.dataset.rebindCapture = '1';
    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        return;
      }
      const combo = keyboardEventToBinding(e);
      if (!combo) return;
      updateBinding(capturingAction, combo);
      setCapturingAction(null);
    };
    window.addEventListener('keydown', handleCapture, { capture: true });
    return () => {
      delete document.body.dataset.rebindCapture;
      window.removeEventListener('keydown', handleCapture, { capture: true });
    };
  }, [capturingAction, updateBinding]);

  const settings = gameState.settings;
  const units = settings?.units || 'metric';
  const sandboxInstant = settings?.sandboxInstantBuild ?? true;
  const regColor =
    settings?.defaultRouteColors?.regionalRail || DEFAULT_ROUTE_COLORS.regionalRail;
  const wardColorMode = settings?.neighbourhoodColorMode ?? 'four_color';
  const wardSingleColor =
    settings?.neighbourhoodSingleColor || DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR;
  const wardPalette: [string, string, string, string] =
    settings?.neighbourhoodPalette && settings.neighbourhoodPalette.length === 4
      ? settings.neighbourhoodPalette
      : [...DEFAULT_NEIGHBOURHOOD_PALETTE];
  const advisor: RouteAdvisorSettings = {
    ...DEFAULT_ROUTE_ADVISOR_SETTINGS,
    ...(settings?.routeAdvisorSettings || {}),
  };
  const updateAdvisor = (patch: Partial<RouteAdvisorSettings>) => {
    onUpdateSettings({
      routeAdvisorSettings: {
        ...advisor,
        ...patch,
      },
    });
  };
  const advisorIsImperial = units === 'imperial';
  const advisorMaxDisplay =
    advisor.maxLengthUnit === 'km'
      ? advisorIsImperial
        ? `${(advisor.maxLengthValue * 0.621371).toFixed(1)} mi`
        : `${advisor.maxLengthValue.toFixed(1)} km`
      : `${Math.round(advisor.maxLengthValue)} min`;

  return (
    <>
      {/* Agency Name */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2`} style={CONSOLE_MODULE_STYLE}>
        <label
          className="block text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Transit Agency Name
        </label>
        <div className="flex gap-2 items-center">
          <input
            type="text"
            value={nameDraft}
            maxLength={48}
            onChange={(e) => setNameDraft(e.target.value)}
            className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#0b1410] border-2 border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.1)] font-lcd text-xs font-bold text-[#7dff9b] focus:outline-none focus:border-emerald-400/75"
          />
          <RubberKey
            compact
            onClick={() => {
              onRenameAgency(nameDraft.trim() || gameState.agencyName);
              onToast('Agency name updated.');
            }}
            className="min-h-[38px] px-4 shrink-0"
          >
            Apply
          </RubberKey>
        </div>
      </div>

      {/* Sandbox Construction Pace (Sandbox mode only) */}
      {gameState.gameMode === 'sandbox' && (
        <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider"
              style={CONSOLE_SECTION_HEADER_STYLE}
            >
              <Hammer className="w-3.5 h-3.5 text-amber-300" />
              <span>Sandbox Construction Pace</span>
            </div>
            <LcdWell
              tone={sandboxInstant ? 'green' : 'amber'}
              className="px-2 py-0.5 text-[10px] font-bold uppercase"
            >
              {sandboxInstant ? 'Instant' : 'Phased 1h/ea'}
            </LcdWell>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <HardSwitchKey
              tone="emerald"
              active={sandboxInstant}
              onClick={() => {
                onUpdateSettings({ sandboxInstantBuild: true });
                onToast('Sandbox Construction Pace: Instant Build enabled.');
              }}
              className="min-h-[40px]"
            >
              Instant Build
            </HardSwitchKey>
            <HardSwitchKey
              tone="amber"
              active={!sandboxInstant}
              onClick={() => {
                onUpdateSettings({ sandboxInstantBuild: false });
                onToast('Sandbox Construction Pace: Realistic Timelines enabled.');
              }}
              className="min-h-[40px]"
            >
              Realistic Timelines
            </HardSwitchKey>
          </div>

          <p className={`${CONSOLE_SUBWELL_CLASS} text-[11px] text-slate-300 leading-relaxed`}>
            {sandboxInstant
              ? 'Drafted Capital Projects complete and open immediately on launch. Unlimited funds stay active and fares continue shaping ridership.'
              : 'Drafted Capital Projects progress through 1h/phase build timers so you can stage multi-phase openings while keeping unlimited Sandbox funds.'}
          </p>
        </div>
      )}

      {/* Collapsible Colour Palette Drawer (Route / Neighbourhood / Schedule Card) */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <button
          type="button"
          onClick={() => setPaletteOpen((v) => !v)}
          aria-expanded={paletteOpen}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={CONSOLE_SECTION_HEADER_STYLE}
          >
            Colour Palette
          </div>
          <span className="inline-flex items-center gap-2">
            {/* Compact swatch preview strip */}
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              {[
                settings?.scheduleDayColors?.weekday || DEFAULT_SCHEDULE_DAY_COLORS.weekday,
                settings?.scheduleDayColors?.saturday || DEFAULT_SCHEDULE_DAY_COLORS.saturday,
                settings?.scheduleDayColors?.sunday || DEFAULT_SCHEDULE_DAY_COLORS.sunday,
              ].map((hex, i) => (
                <span
                  key={i}
                  className="w-3 h-3 rounded-sm border border-zinc-950/90 shadow-inner"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-300 transition-transform duration-150 ${
                paletteOpen ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {paletteOpen && (
          <div className="space-y-3 pt-1 border-t border-white/[0.06]">
            {/* Default Route Colours by Modality */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-300">
                  Route Defaults
                </span>
                <HardSwitchKey
                  tone="dark"
                  compact
                  onClick={onResetDefaultRouteColors}
                  className="text-[10px]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </HardSwitchKey>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {MODALITY_COLOR_FIELDS.map(({ key, label }) => {
                  const colorVal =
                    settings?.defaultRouteColors?.[key] || DEFAULT_ROUTE_COLORS[key];
                  return (
                    <label
                      key={key}
                      className={`${CONSOLE_SUBWELL_CLASS} flex items-center gap-2 !py-1.5 cursor-pointer hover:border-slate-600 transition min-w-0`}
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
                <label
                  className={`${CONSOLE_SUBWELL_CLASS} col-span-2 flex items-center gap-2.5 !py-1.5 cursor-pointer hover:border-slate-600 transition`}
                >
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
              </div>
            </div>

            {/* Neighbourhood Overlay Colours */}
            <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-300">
                  Neighbourhood Borders
                </span>
                <HardSwitchKey
                  tone="dark"
                  compact
                  onClick={() => {
                    onUpdateSettings({
                      neighbourhoodColorMode: 'four_color',
                      neighbourhoodSingleColor: DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR,
                      neighbourhoodPalette: [...DEFAULT_NEIGHBOURHOOD_PALETTE],
                    });
                    onToast('Reset neighbourhood overlay colours.');
                  }}
                  className="text-[10px]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </HardSwitchKey>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { key: 'four_color', label: '4-Colour' },
                    { key: 'single_color', label: 'Single-Colour' },
                  ] as const
                ).map((opt) => (
                  <HardSwitchKey
                    key={opt.key}
                    compact
                    tone="frost"
                    active={wardColorMode === opt.key}
                    onClick={() => onUpdateSettings({ neighbourhoodColorMode: opt.key })}
                    className="text-[11px]"
                  >
                    {opt.label}
                  </HardSwitchKey>
                ))}
              </div>

              {wardColorMode === 'four_color' ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {wardPalette.map((hex, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2 px-2 py-1 rounded bg-slate-950/65 border border-slate-800/90 cursor-pointer hover:border-slate-600 transition min-w-0"
                    >
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) => {
                          const next: [string, string, string, string] = [...wardPalette] as [
                            string,
                            string,
                            string,
                            string,
                          ];
                          next[idx] = e.target.value;
                          onUpdateSettings({ neighbourhoodPalette: next });
                        }}
                        aria-label={`Neighbourhood Palette ${idx + 1}`}
                        className="w-5 h-5 rounded bg-transparent border border-slate-600 cursor-pointer shrink-0"
                      />
                      <span className="text-[11px] font-semibold text-slate-200 truncate">
                        Ward Tone {idx + 1}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <label className="flex items-center gap-2.5 px-2.5 py-1.5 rounded bg-slate-950/65 border border-slate-800/90 cursor-pointer hover:border-slate-600 transition">
                  <input
                    type="color"
                    value={wardSingleColor}
                    onChange={(e) =>
                      onUpdateSettings({ neighbourhoodSingleColor: e.target.value })
                    }
                    aria-label="Single-colour neighbourhood glow"
                    className="w-6 h-6 rounded bg-transparent border border-slate-600 cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] font-semibold text-slate-200">
                    Single Border &amp; Label Glow
                  </span>
                </label>
              )}
            </div>

            {/* Schedule Card Colours (Weekdays / Saturday / Sunday) */}
            <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-300">
                  Schedule Cardstock
                </span>
                <HardSwitchKey
                  tone="dark"
                  compact
                  onClick={() => {
                    onUpdateSettings({
                      scheduleDayColors: { ...DEFAULT_SCHEDULE_DAY_COLORS },
                    });
                    onToast('Reset schedule cardstock colours.');
                  }}
                  className="text-[10px]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </HardSwitchKey>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { key: 'weekday', label: 'Weekdays' },
                    { key: 'saturday', label: 'Saturday' },
                    { key: 'sunday', label: 'Sunday' },
                  ] as const
                ).map(({ key, label }) => {
                  const curr: ScheduleDayColors = {
                    ...DEFAULT_SCHEDULE_DAY_COLORS,
                    ...(settings?.scheduleDayColors || {}),
                  };
                  return (
                    <label
                      key={key}
                      className="flex flex-col items-center gap-1 px-1.5 py-1.5 rounded bg-slate-950/65 border border-slate-800/90 cursor-pointer hover:border-slate-600 transition min-w-0"
                    >
                      <input
                        type="color"
                        value={curr[key]}
                        onChange={(e) =>
                          onUpdateSettings({
                            scheduleDayColors: {
                              ...curr,
                              [key]: e.target.value,
                            },
                          })
                        }
                        aria-label={`${label} schedule colour`}
                        className="w-6 h-6 rounded bg-transparent border border-slate-600 cursor-pointer shrink-0"
                      />
                      <span className="text-[10px] font-semibold text-slate-200 truncate">
                        {label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Map & Display */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Map &amp; Display
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2 text-xs text-slate-200`}>
          <span className="font-semibold">Show Route Number Boxes on Map</span>
          <RockerSwitch
            compact
            checked={settings?.showRouteShields ?? true}
            onToggle={() =>
              onUpdateSettings({ showRouteShields: !(settings?.showRouteShields ?? true) })
            }
            ariaLabel="Show Route Number Boxes on Map"
          />
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2 text-xs text-slate-200`}>
          <span className="font-semibold">Show All Curb Stops</span>
          <RockerSwitch
            compact
            checked={showAllStops}
            onToggle={onToggleShowAllStops}
            ariaLabel="Show All Curb Stops"
          />
        </div>



        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className={CONSOLE_SUBWELL_CLASS}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Distance Units
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(['metric', 'imperial'] as const).map((u) => (
                <HardSwitchKey
                  key={u}
                  compact
                  tone="frost"
                  active={units === u}
                  onClick={() => onUpdateSettings({ units: u })}
                  className="text-[11px]"
                >
                  {u === 'metric' ? 'Metric' : 'Imperial'}
                </HardSwitchKey>
              ))}
            </div>
          </div>
          <div className={CONSOLE_SUBWELL_CLASS}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Clock Format
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(['24h', '12h'] as const).map((fmt) => (
                <HardSwitchKey
                  key={fmt}
                  compact
                  tone="frost"
                  active={(settings?.clockFormat || '24h') === fmt}
                  onClick={() => onUpdateSettings({ clockFormat: fmt })}
                  className="text-[11px]"
                >
                  {fmt === '24h' ? '24h' : '12h AM/PM'}
                </HardSwitchKey>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Workflow Preferences */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Workflow Preferences
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2 text-xs text-slate-200`}>
          <span className="font-semibold">Auto-generate stops when finishing a route</span>
          <RockerSwitch
            compact
            checked={settings?.autoGenerateStops ?? true}
            onToggle={() =>
              onUpdateSettings({ autoGenerateStops: !(settings?.autoGenerateStops ?? true) })
            }
            ariaLabel="Auto-generate stops when finishing a route"
          />
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2 text-xs text-slate-200`}>
          <span className="font-semibold">Auto-close drawer when selecting a build tool</span>
          <RockerSwitch
            compact
            checked={settings?.autoCloseDrawerOnTool ?? true}
            onToggle={() =>
              onUpdateSettings({
                autoCloseDrawerOnTool: !(settings?.autoCloseDrawerOnTool ?? true),
              })
            }
            ariaLabel="Auto-close drawer when selecting a build tool"
          />
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2 text-xs text-slate-300`}>
          <span>Urban Evolution (Set at Launch)</span>
          <LcdWell
            tone={settings?.enableRedevelopments === false ? 'amber' : 'green'}
            className="px-2 py-0.5 text-[10.5px] font-bold uppercase"
          >
            {settings?.enableRedevelopments === false ? 'Dormant' : 'Active'}
          </LcdWell>
        </div>
      </div>

      {/* Route Suggestions (Advisory Proto Routes) */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div className="flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider"
            style={CONSOLE_SECTION_HEADER_STYLE}
          >
            <Compass className="w-3.5 h-3.5 text-sky-300" />
            <span>Route Suggestions</span>
          </div>
          <LcdWell tone="green" className="px-2 py-0.5 text-[10px] font-bold uppercase">
            {advisor.proposalCount} Ideas
          </LcdWell>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={CONSOLE_SUBWELL_CLASS}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Proposals Shown
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[3, 4, 5, 6].map((n) => (
                <HardSwitchKey
                  key={n}
                  compact
                  tone="frost"
                  active={advisor.proposalCount === n}
                  onClick={() => updateAdvisor({ proposalCount: n })}
                  className="text-[11px] px-0"
                >
                  {n}
                </HardSwitchKey>
              ))}
            </div>
          </div>

          <div className={CONSOLE_SUBWELL_CLASS}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Layout Style
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { key: 'neighbourhood', label: 'Nbhd' },
                  { key: 'grid', label: 'Grid' },
                  { key: 'either', label: 'Either' },
                ] as { key: RouteAdvisorLayoutStyle; label: string }[]
              ).map((opt) => (
                <HardSwitchKey
                  key={opt.key}
                  compact
                  tone="frost"
                  active={advisor.layoutStyle === opt.key}
                  onClick={() => updateAdvisor({ layoutStyle: opt.key })}
                  className="text-[10.5px] px-1"
                  title={opt.key === 'neighbourhood' ? 'Neighbourhood' : opt.label}
                >
                  {opt.label}
                </HardSwitchKey>
              ))}
            </div>
          </div>
        </div>

        <div className={CONSOLE_SUBWELL_CLASS}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Preferred Mode
          </div>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                { key: 'auto', label: 'Auto' },
                { key: 'bus', label: 'Bus' },
                { key: 'streetcar', label: 'SC' },
                { key: 'lrt', label: 'LRT' },
                { key: 'subway', label: 'Sub' },
              ] as { key: RouteAdvisorModePref; label: string }[]
            ).map((opt) => (
              <HardSwitchKey
                key={opt.key}
                compact
                tone="amber"
                active={advisor.modePreference === opt.key}
                onClick={() => updateAdvisor({ modePreference: opt.key })}
                className="text-[10.5px] px-1"
                title={opt.key === 'streetcar' ? 'Streetcar' : opt.key === 'subway' ? 'Subway' : opt.label}
              >
                {opt.label}
              </HardSwitchKey>
            ))}
          </div>
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Max Route Length
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  { key: 'km', label: advisorIsImperial ? 'One-way mi' : 'One-way km' },
                  { key: 'min', label: 'Round-trip min' },
                ] as { key: RouteAdvisorLengthUnit; label: string }[]
              ).map((u) => (
                <HardSwitchKey
                  key={u.key}
                  compact
                  tone="frost"
                  active={advisor.maxLengthUnit === u.key}
                  onClick={() => {
                    if (advisor.maxLengthUnit === u.key) return;
                    const converted =
                      u.key === 'km'
                        ? Math.max(2, Math.min(22, Math.round((advisor.maxLengthValue / 9.5) * 2) / 2))
                        : Math.max(20, Math.min(180, Math.round((advisor.maxLengthValue * 9.5) / 5) * 5));
                    updateAdvisor({ maxLengthUnit: u.key, maxLengthValue: converted });
                  }}
                  className="text-[10px] px-1.5"
                >
                  {u.label}
                </HardSwitchKey>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={advisor.maxLengthUnit === 'km' ? 2 : 20}
              max={advisor.maxLengthUnit === 'km' ? 22 : 180}
              step={advisor.maxLengthUnit === 'km' ? 0.5 : 5}
              value={advisor.maxLengthValue}
              onChange={(e) => updateAdvisor({ maxLengthValue: Number(e.target.value) })}
              aria-label="Maximum route length"
              className="flex-1 accent-sky-400 cursor-pointer"
            />
            <LcdWell tone="neutral" className="px-2 py-0.5 text-[11px] font-bold min-w-[66px] text-center tabular-nums">
              {advisorMaxDisplay}
            </LcdWell>
          </div>

          <p className="text-[10.5px] text-slate-400 leading-snug">
            Round-trip minutes include dwell and terminal recovery; distance measures one-way corridor length. Over-ambitious staff pitches may stretch up to 10% past this cap.
          </p>
        </div>
      </div>

      {/* Keyboard & Mouse Controls (shown on Desktop / Trackpad / Bluetooth-Keyboard devices) */}
      {showDesktopControls && (
        <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider"
              style={CONSOLE_SECTION_HEADER_STYLE}
            >
              <Keyboard className="w-3.5 h-3.5 text-sky-300" />
              <span>Keyboard &amp; Mouse Controls</span>
            </div>
            <HardSwitchKey
              tone="dark"
              compact
              onClick={() => {
                setCapturingAction(null);
                resetAllBindings();
                onToast('Reset keyboard controls to defaults.');
              }}
              className="text-[10px]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Defaults</span>
            </HardSwitchKey>
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            Click any key badge below to rebind (press Esc to cancel). Hold{' '}
            <span className="text-white font-semibold">Shift + Move</span> for fast pan and{' '}
            <span className="text-white font-semibold">Ctrl + Arrows</span> to nudge an active
            station box, depot, or portal ghost.
          </p>

          {(['Navigation', 'Simulation', 'Panels & Save', 'Building'] as const).map((cat) => (
            <div key={cat} className="space-y-1.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 pt-1.5 border-t border-zinc-950/80">
                {cat}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {KEYBINDING_META.filter((m) => m.category === cat).map((meta) => {
                  const isCapturing = capturingAction === meta.action;
                  return (
                    <div
                      key={meta.action}
                      className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2 !py-1.5`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-200 truncate">
                          {meta.label}
                        </div>
                        {meta.builtInNote && (
                          <div className="text-[10px] text-slate-400 truncate">
                            {meta.builtInNote}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCapturingAction((cur) => (cur === meta.action ? null : meta.action))
                        }
                        className={`shrink-0 min-w-[74px] px-2 py-1 rounded border text-[10px] font-lcd font-bold transition cursor-pointer ${
                          isCapturing
                            ? 'bg-amber-950/70 border-amber-400 text-[#ff9f43] animate-pulse'
                            : 'bg-[#0b1410] border-zinc-950 hover:border-sky-400/70 text-[#7dff9b] shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]'
                        }`}
                      >
                        {isCapturing ? 'Press key…' : formatBindingLabel(bindings[meta.action])}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="text-[10px] text-slate-300 pt-2 border-t border-zinc-950/80 leading-relaxed">
            <span className="font-bold text-white">Mouse Extras:</span> Drag canvas to pan ·
            Scroll wheel to zoom · Right-click rotates CW (Shift + Right-click CCW) · Double-click
            confirms active placement. Tablets with a Bluetooth keyboard use touch for map taps plus{' '}
            <span className="text-white font-semibold">R</span> /{' '}
            <span className="text-white font-semibold">Enter</span> /{' '}
            <span className="text-white font-semibold">Ctrl+Arrows</span>.
          </div>
        </div>
      )}
    </>
  );
};
