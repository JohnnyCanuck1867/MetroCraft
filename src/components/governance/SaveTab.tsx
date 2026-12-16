import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  LogOut,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { GameState } from '../../types/game';
import {
  deleteSavedCity,
  exportCityAsJsonFile,
  getDefaultSaveSlotKey,
  getSavedCities,
  saveCityToLocalStorage,
  SaveSlotResult,
  SaveSlotSummary,
} from '../../utils/storage';
import { ConsolePlate, HardSwitchKey, LcdWell, RubberKey } from '../console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE, GUNMETAL_PLATE_BG } from '../console/consoleTokens';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
} from './governanceShared';

interface SaveTabProps {
  gameState: GameState;
  onExitToTitle: () => void;
  onToast: (msg: string) => void;
}

export const SaveTab: React.FC<SaveTabProps> = ({
  gameState,
  onExitToTitle,
  onToast,
}) => {
  const [savedSlots, setSavedSlots] = useState<SaveSlotSummary[]>(() => getSavedCities());
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>(() =>
    getDefaultSaveSlotKey(gameState)
  );
  const [customSlotName, setCustomSlotName] = useState<string>('');
  const [saveConfirmResult, setSaveConfirmResult] = useState<SaveSlotResult | null>(null);

  return (
    <>
      <div className="space-y-3">
        <LcdWell className="p-3 text-xs space-y-1">
          <div>
            <span className="text-slate-400">City: </span>
            <strong className="text-[#7dff9b]">{gameState.cityName}</strong>
          </div>
          <div>
            <span className="text-slate-400">Agency: </span>
            <strong className="text-slate-100">{gameState.agencyName}</strong>
          </div>
          <div>
            <span className="text-slate-400">Mode / Day: </span>
            <strong className="text-[#ff9f43]">
              {gameState.gameMode === 'sandbox' ? 'SANDBOX' : 'BUDGET'} · DAY {gameState.day}
            </strong>
          </div>
        </LcdWell>

        <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
          <div className="flex items-center justify-between gap-2">
            <div
              className="text-[11px] font-extrabold uppercase tracking-wider"
              style={CONSOLE_SECTION_HEADER_STYLE}
            >
              Browser Save Slots
            </div>
            <LcdWell className="px-2 py-0.5 text-[10.5px] font-bold">
              {savedSlots.length} stored
            </LcdWell>
          </div>

          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
            <button
              type="button"
              onClick={() => setSelectedSlotKey(getDefaultSaveSlotKey(gameState))}
              className={`w-full px-2.5 py-2 rounded-lg border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                selectedSlotKey === getDefaultSaveSlotKey(gameState)
                  ? 'bg-[#0b1f16] border-emerald-400/80 text-white shadow-[inset_0_0_12px_rgba(34,197,94,0.2)]'
                  : 'bg-[#12171e] border-zinc-950 text-slate-300 hover:border-slate-600'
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
              <LcdWell className="px-1.5 py-0.5 text-[9.5px] font-bold shrink-0">DEFAULT</LcdWell>
            </button>

            {savedSlots
              .filter((s) => s.key !== getDefaultSaveSlotKey(gameState))
              .map((slot) => (
                <div
                  key={slot.key}
                  className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 transition ${
                    selectedSlotKey === slot.key
                      ? 'bg-[#0b1f16] border-emerald-400/80 text-white shadow-[inset_0_0_12px_rgba(34,197,94,0.2)]'
                      : 'bg-[#12171e] border-zinc-950 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlotKey(slot.key);
                      if (slot.slotLabel) setCustomSlotName(slot.slotLabel);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-bold truncate">
                      {slot.slotLabel || `${slot.cityName} — ${slot.agencyName}`}
                    </div>
                    <div className="text-[10px] font-lcd text-slate-400 truncate">
                      Day {slot.day} · {new Date(slot.savedAt).toLocaleString()}
                      {slot.sizeKb ? ` · ${slot.sizeKb} KB` : ''}
                    </div>
                  </button>
                  <HardSwitchKey
                    tone="cherry"
                    compact
                    onClick={() => {
                      deleteSavedCity(slot.key);
                      setSavedSlots(getSavedCities());
                      if (selectedSlotKey === slot.key) {
                        setSelectedSlotKey(getDefaultSaveSlotKey(gameState));
                      }
                    }}
                    title="Delete slot"
                    aria-label="Delete save slot"
                    className="min-h-[30px] !px-2 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </HardSwitchKey>
                </div>
              ))}
          </div>

          <div className="flex items-center gap-1.5 pt-1 border-t border-zinc-950/90">
            <input
              type="text"
              value={customSlotName}
              maxLength={40}
              onChange={(e) => setCustomSlotName(e.target.value)}
              placeholder="New slot name (e.g. Pre-Subway Phase 2)"
              className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-[#0b1410] border-2 border-zinc-950 shadow-[inset_0_2px_5px_rgba(0,0,0,0.85)] font-lcd text-xs text-[#7dff9b] placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/75"
              aria-label="New Save Slot Name"
            />
            <HardSwitchKey
              tone="frost"
              active={Boolean(customSlotName.trim())}
              compact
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
              className="min-h-[36px] !px-3 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save New Slot</span>
            </HardSwitchKey>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <HardSwitchKey
            tone="emerald"
            active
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
            className="min-h-[44px] w-full text-xs"
          >
            <Save className="w-4 h-4" />
            <span>
              Save to{' '}
              {savedSlots.find((s) => s.key === selectedSlotKey)?.slotLabel ||
                (selectedSlotKey === getDefaultSaveSlotKey(gameState)
                  ? `Default (${gameState.cityName})`
                  : 'Selected Slot')}
            </span>
          </HardSwitchKey>

          <RubberKey
            onClick={() => {
              exportCityAsJsonFile(gameState);
              onToast('Exported .JSON municipal archive.');
            }}
            className="min-h-[44px] w-full text-xs"
          >
            <Download className="w-4 h-4" />
            <span>Export City (.JSON)</span>
          </RubberKey>

          <HardSwitchKey
            tone="cherry"
            onClick={onExitToTitle}
            className="min-h-[44px] w-full text-xs"
          >
            <LogOut className="w-4 h-4" />
            <span>Return to Title Screen</span>
          </HardSwitchKey>
        </div>
      </div>

      {saveConfirmResult && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSaveConfirmResult(null)}
        >
          <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <ConsolePlate
              surface="gunmetal"
              className="overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
            >
              <div
                className="px-4 py-3 border-b border-zinc-950 flex items-center justify-between gap-2"
                style={{ backgroundImage: GUNMETAL_PLATE_BG }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {saveConfirmResult.ok ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                  )}
                  <h4
                    className="text-sm font-extrabold truncate"
                    style={ENGRAVED_ON_GUNMETAL_STYLE}
                  >
                    {saveConfirmResult.ok ? 'City Saved to Browser' : 'Browser Save Failed'}
                  </h4>
                </div>
                <HardSwitchKey
                  tone="dark"
                  compact
                  onClick={() => setSaveConfirmResult(null)}
                  className="min-w-[32px] min-h-[32px] !px-1.5"
                  aria-label="Close save confirmation"
                >
                  <X className="w-4 h-4" />
                </HardSwitchKey>
              </div>

              <div className="p-4 space-y-3 bg-[#151a22]">
                {saveConfirmResult.ok && saveConfirmResult.summary ? (
                  <LcdWell className="p-3 text-xs space-y-1">
                    <div>
                      <span className="text-slate-400">Slot: </span>
                      <strong className="text-[#7dff9b]">
                        {saveConfirmResult.summary.slotLabel ||
                          `Default (${saveConfirmResult.summary.cityName})`}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Progress: </span>
                      <span className="text-slate-100">
                        Day {saveConfirmResult.summary.day} ·{' '}
                        {saveConfirmResult.summary.dailyRidership.toLocaleString()} daily pax
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Saved: </span>
                      <span className="text-slate-200">
                        {new Date(saveConfirmResult.summary.savedAt).toLocaleTimeString()}
                        {saveConfirmResult.sizeKb ? ` (${saveConfirmResult.sizeKb} KB)` : ''}
                      </span>
                    </div>
                  </LcdWell>
                ) : (
                  <div className="space-y-2">
                    <p className={`${CONSOLE_SUBWELL_CLASS} text-xs text-rose-200 leading-relaxed`}>
                      {saveConfirmResult.error || 'Unable to write save to browser storage.'}
                    </p>
                    <HardSwitchKey
                      tone="frost"
                      active
                      onClick={() => {
                        exportCityAsJsonFile(gameState);
                        setSaveConfirmResult(null);
                        onToast('Exported .JSON municipal archive.');
                      }}
                      className="w-full min-h-[38px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export .JSON Backup Instead</span>
                    </HardSwitchKey>
                  </div>
                )}

                <HardSwitchKey
                  tone="emerald"
                  active
                  onClick={() => setSaveConfirmResult(null)}
                  className="w-full min-h-[38px]"
                >
                  OK
                </HardSwitchKey>
              </div>
            </ConsolePlate>
          </div>
        </div>
      )}
    </>
  );
};
