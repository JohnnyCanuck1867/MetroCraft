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
    </>
  );
};
