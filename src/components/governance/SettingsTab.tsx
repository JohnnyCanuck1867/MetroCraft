import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import {
  AgencySettings,
  DEFAULT_ROUTE_COLORS,
  DefaultRouteColors,
  GameState,
} from '../../types/game';
import { MODALITY_COLOR_FIELDS } from './governanceShared';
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
  const regColor =
    settings?.defaultRouteColors?.regionalRail || DEFAULT_ROUTE_COLORS.regionalRail;

  return (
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

        <div className="flex items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
          <span>Urban Evolution (Set at Launch)</span>
          <span
            className={`text-[11px] font-bold ${
              settings?.enableRedevelopments === false ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {settings?.enableRedevelopments === false ? 'Dormant' : 'Active'}
          </span>
        </div>
      </div>

      {/* Keyboard & Mouse Controls (shown on Desktop / Trackpad / Bluetooth-Keyboard devices) */}
      {showDesktopControls && (
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Keyboard className="w-3.5 h-3.5 text-sky-400" />
              <span>Keyboard &amp; Mouse Controls</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCapturingAction(null);
                resetAllBindings();
                onToast('Reset keyboard controls to defaults.');
              }}
              className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Click any key badge below to rebind (press Esc to cancel). Hold{' '}
            <span className="text-slate-200 font-semibold">Shift + Move</span> for fast pan and{' '}
            <span className="text-slate-200 font-semibold">Ctrl + Arrows</span> to nudge an active
            station box, depot, or portal ghost.
          </p>

          {(['Navigation', 'Simulation', 'Panels & Save', 'Building'] as const).map((cat) => (
            <div key={cat} className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400/90 pt-1 border-t border-slate-800/80">
                {cat}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {KEYBINDING_META.filter((m) => m.category === cat).map((meta) => {
                  const isCapturing = capturingAction === meta.action;
                  return (
                    <div
                      key={meta.action}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-200 truncate">
                          {meta.label}
                        </div>
                        {meta.builtInNote && (
                          <div className="text-[10px] text-slate-500 truncate">
                            {meta.builtInNote}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCapturingAction((cur) => (cur === meta.action ? null : meta.action))
                        }
                        className={`shrink-0 min-w-[74px] px-2 py-1 rounded border text-[10px] font-mono font-bold transition ${
                          isCapturing
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse'
                            : 'bg-slate-950 border-slate-700 hover:border-sky-500 text-sky-300'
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

          <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-800/80 leading-relaxed">
            <span className="font-bold text-slate-300">Mouse Extras:</span> Drag canvas to pan ·
            Scroll wheel to zoom · Right-click rotates CW (Shift + Right-click CCW) · Double-click
            confirms active placement. Tablets with a Bluetooth keyboard use touch for map taps plus{' '}
            <span className="text-slate-200 font-semibold">R</span> /{' '}
            <span className="text-slate-200 font-semibold">Enter</span> /{' '}
            <span className="text-slate-200 font-semibold">Ctrl+Arrows</span>.
          </div>
        </div>
      )}
    </>
  );
};
