import React, { useEffect, useRef, useState } from 'react';
import { CANADIAN_CITIES, GameMode, GameState } from '../types/game';
import { deleteSavedCity, getSavedCities, normalizeLoadedState, SaveSlotSummary } from '../utils/storage';
import { FolderOpen, BookOpen, GraduationCap, PlusCircle, Upload, Trash2 } from 'lucide-react';
import { VisualGuideContent } from './VisualGuideContent';
import { TutorialMode } from '../engine/tutorial';
import { APP_VERSION } from '../version';
import { CONSOLE_TOKENS, ENGRAVED_ON_SILVER_STYLE, GUNMETAL_PLATE_BG } from './console/consoleTokens';
import { GunmetalPlate, LcdPill, RubberKey } from './console/ConsolePrimitives';
import { LcdSeedInput, LcdTickerInput } from './console/LcdTickerInput';
import { OperatingModeSwitches } from './console/OperatingModeSwitches';
import { UrbanEvolutionDial } from './console/UrbanEvolutionDial';
import { PushLever } from './console/PushLever';

interface TitleScreenProps {
  onStartNewCity: (opts: {
    cityName: string;
    agencyName: string;
    mode: GameMode;
    seed: number;
    enableRedevelopments: boolean;
  }) => void;
  onLoadCityState: (state: GameState) => void;
  onStartTutorial: (mode: TutorialMode) => void;
  onTriggerTunnelPreview?: () => void;
  isLaunching?: boolean;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStartNewCity,
  onLoadCityState,
  onStartTutorial,
  onTriggerTunnelPreview,
  isLaunching = false,
}) => {
  const [tab, setTab] = useState<'new' | 'load' | 'guide'>('new');
  const [lastMainTab, setLastMainTab] = useState<'new' | 'load'>('new');
  const [cityName, setCityName] = useState<string>(
    () => CANADIAN_CITIES[Math.floor(Math.random() * CANADIAN_CITIES.length)] || CANADIAN_CITIES[0]
  );
  const [agencyName, setAgencyName] = useState(() => `${cityName} Transit`);
  const [agencyEdited, setAgencyEdited] = useState(false);
  const [mode, setMode] = useState<GameMode>('budget');
  const [enableRedevelopments, setEnableRedevelopments] = useState<boolean>(true);
  const [showEvolutionInfo, setShowEvolutionInfo] = useState<boolean>(false);
  const [showModeInfo, setShowModeInfo] = useState<boolean>(false);
  const [seed, setSeed] = useState<number>(() => Math.floor(1 + Math.random() * 99999));
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewTapsRef = useRef<number[]>([]);

  useEffect(() => {
    setSaves(getSavedCities());
  }, [tab]);

  useEffect(() => {
    if (!agencyEdited) {
      const clean = cityName.trim() || CANADIAN_CITIES[0];
      setAgencyName(`${clean} Transit`);
    }
  }, [cityName, agencyEdited]);

  const handleRandomCity = () => {
    const pool = CANADIAN_CITIES.filter(
      (c) => c.toLowerCase() !== cityName.trim().toLowerCase()
    );
    const pick = pool[Math.floor(Math.random() * pool.length)] || CANADIAN_CITIES[0];
    setCityName(pick);
  };

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const normalized = normalizeLoadedState(parsed);
        onLoadCityState(normalized);
      } catch {
        setImportError('Invalid city JSON save file. Please select a valid MetroCraft export.');
      }
    };
    reader.readAsText(file);
  };

  const selectedCity = cityName.trim() || CANADIAN_CITIES[0];

  const titleEngravedStyle: React.CSSProperties = {
    color: CONSOLE_TOKENS.titleNavy,
    textShadow: '0 1px 0 rgba(255, 255, 255, 0.34)',
  };

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center text-zinc-900 overflow-y-auto p-1.5 sm:p-6 transition-colors duration-200 motion-reduce:transition-none ${
        isLaunching ? 'z-[105] pointer-events-none overflow-hidden' : 'z-50'
      }`}
      style={{
        background: isLaunching
          ? 'transparent'
          : 'radial-gradient(ellipse at 50% 15%, #1e293b 0%, #0b0f17 62%, #05070b 100%)',
        paddingTop: 'max(0.375rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Brushed Metallic Medium-Grey Subway Dispatch Console */}
      <div
        className={`relative z-10 w-full max-w-2xl rounded-2xl border-2 border-zinc-300/65 overflow-hidden my-auto shadow-[0_26px_68px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.6),inset_0_-2px_0_rgba(0,0,0,0.45)] transition-all duration-[750ms] ease-in motion-reduce:transition-none ${
          isLaunching ? 'translate-y-[115%] opacity-0' : 'translate-y-0 opacity-100'
        }`}
        style={{
          backgroundImage:
            'repeating-linear-gradient(180deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 1px, rgba(0,0,0,0.025) 1px, rgba(0,0,0,0.025) 3px), linear-gradient(155deg, #9aa3b2 0%, #7d8796 24%, #8d97a6 48%, #707a8a 78%, #656e7d 100%)',
        }}
      >
        {/* Corner Fasteners Outside Text Safe Zone */}
        {(
          [
            'top-2 left-2 rotate-12',
            'top-2 right-2 -rotate-45',
            'bottom-2 left-2 rotate-45',
            'bottom-2 right-2 -rotate-12',
          ] as const
        ).map((pos, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`pointer-events-none absolute ${pos} z-20 w-2.5 h-2.5 rounded-full bg-zinc-300 border border-zinc-700/90 shadow-[inset_0_1px_2px_rgba(255,255,255,0.85),0_1px_1px_rgba(0,0,0,0.55)] flex items-center justify-center`}
          >
            <span className="w-1.5 h-[1px] bg-zinc-800/85" />
          </span>
        ))}

        {/* Engraved Console Header Plate */}
        <div
          className="px-5 pt-2.5 pb-2 sm:px-8 sm:pt-3.5 sm:pb-2.5 border-b border-zinc-800/80 shadow-[inset_0_-1px_0_rgba(255,255,255,0.32)]"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.05) 55%, rgba(0,0,0,0.11) 100%)',
          }}
        >
          <h1
            className="text-[17px] sm:text-2xl font-extrabold tracking-tight whitespace-nowrap"
            style={titleEngravedStyle}
          >
            MetroCraft: Transit Authority
          </h1>
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <p
              className="text-[10.5px] sm:text-xs font-bold text-zinc-950 whitespace-nowrap truncate"
              style={ENGRAVED_ON_SILVER_STYLE}
            >
              Your city. Your system. Transit your way.
            </p>
            <span
              onClick={() => {
                if (!onTriggerTunnelPreview) return;
                const now = performance.now();
                const recent = previewTapsRef.current.filter((t) => now - t <= 1200);
                recent.push(now);
                previewTapsRef.current = recent;
                if (recent.length >= 3) {
                  previewTapsRef.current = [];
                  onTriggerTunnelPreview();
                }
              }}
              className="text-[10.5px] sm:text-[11px] font-mono font-extrabold tracking-wider text-zinc-950 tabular-nums whitespace-nowrap shrink-0 text-right"
              style={ENGRAVED_ON_SILVER_STYLE}
            >
              β{APP_VERSION}
            </span>
          </div>
        </div>

        {/* Gunmetal Tab Plate & Muted-Teal Soft Rubber Keys */}
        <div className="px-2.5 pt-2 pb-0.5 sm:px-5 sm:pt-2.5">
          <GunmetalPlate className="px-3.5 py-2 sm:px-5 sm:py-3 space-y-0.5">
            <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Console mode">
              <RubberKey
                role="tab"
                aria-selected={tab === 'new'}
                active={tab === 'new'}
                onClick={() => {
                  setLastMainTab('new');
                  setTab('new');
                }}
                className="whitespace-nowrap"
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span>New City</span>
              </RubberKey>
              <RubberKey
                role="tab"
                aria-selected={tab === 'load'}
                active={tab === 'load'}
                onClick={() => {
                  setLastMainTab('load');
                  setTab('load');
                }}
                className="whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span>Load City</span>
              </RubberKey>
            </div>
            <RubberKey
              slim
              aria-expanded={tab === 'guide'}
              onClick={() => setTab((prev) => (prev === 'guide' ? lastMainTab : 'guide'))}
              className="whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Training Manuals</span>
            </RubberKey>
          </GunmetalPlate>
        </div>

        {/* Metallic Console Faceplate Body */}
        <div className="px-2.5 pt-2 pb-5 sm:px-5 sm:pt-3.5 sm:pb-6">
          {tab === 'new' && (
            <div className="space-y-2 sm:space-y-3">
              {/* Row 1: City Name (remaining width) + Terrain Seed (5-digit numeric) */}
              <div className="grid grid-cols-[minmax(0,1fr)_112px] sm:grid-cols-[minmax(0,1fr)_126px] gap-2 sm:gap-3 items-end">
                <div className="min-w-0">
                  <label
                    htmlFor="mc-city-name"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-0.5 sm:mb-1"
                    style={ENGRAVED_ON_SILVER_STYLE}
                  >
                    City Name
                  </label>
                  <LcdPill
                    onRandomize={handleRandomCity}
                    randomizeAriaLabel="Randomize city name"
                    randomizeTitle="Pick Random Canadian City"
                  >
                    <LcdTickerInput
                      id="mc-city-name"
                      value={cityName}
                      onChange={setCityName}
                      maxLength={24}
                      placeholder="Enter city name"
                      ariaLabel="City name"
                    />
                  </LcdPill>
                </div>

                <div>
                  <label
                    htmlFor="mc-terrain-seed"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-0.5 sm:mb-1 whitespace-nowrap"
                    style={ENGRAVED_ON_SILVER_STYLE}
                  >
                    Terrain Seed
                  </label>
                  <LcdPill
                    onRandomize={() => setSeed(Math.floor(1 + Math.random() * 99999))}
                    randomizeAriaLabel="Randomize terrain seed"
                    randomizeTitle="Randomize Terrain Seed"
                  >
                    <LcdSeedInput
                      id="mc-terrain-seed"
                      value={seed}
                      onChange={setSeed}
                      ariaLabel="Terrain seed"
                    />
                  </LcdPill>
                </div>
              </div>

              {/* Row 2: Agency Name (full-width LCD pill, no die cap) */}
              <div>
                <label
                  htmlFor="mc-agency-name"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-0.5 sm:mb-1"
                  style={ENGRAVED_ON_SILVER_STYLE}
                >
                  Agency Name
                </label>
                <LcdPill>
                  <LcdTickerInput
                    id="mc-agency-name"
                    value={agencyName}
                    onChange={(next) => {
                      setAgencyEdited(true);
                      setAgencyName(next);
                    }}
                    maxLength={48}
                    placeholder="e.g. Port Elgin Transit"
                    ariaLabel="Agency name"
                  />
                </LcdPill>
              </div>

              {/* Row 3: Operating Mode Interlocked Hard-Plastic Switches */}
              <OperatingModeSwitches
                mode={mode}
                onChangeMode={setMode}
                showInfo={showModeInfo}
                onToggleInfo={() => {
                  setShowEvolutionInfo(false);
                  setShowModeInfo((prev) => !prev);
                }}
              />

              {/* Row 4: Full-Width Gunmetal Control Plate (Urban Evolution Dial + Push Lever) */}
              <GunmetalPlate className="px-3 py-2 sm:px-4 sm:py-2.5" screwAngles={[-26, 42, 16, -48]}>
                <div className="grid grid-cols-[minmax(0,1fr)_124px] sm:grid-cols-[minmax(0,1fr)_144px] gap-3 sm:gap-5 items-center">
                  <UrbanEvolutionDial
                    enableRedevelopments={enableRedevelopments}
                    onChange={setEnableRedevelopments}
                    showInfo={showEvolutionInfo}
                    onToggleInfo={() => {
                      setShowModeInfo(false);
                      setShowEvolutionInfo((prev) => !prev);
                    }}
                  />

                  <PushLever
                    cityName={selectedCity}
                    onLaunch={() =>
                      onStartNewCity({
                        cityName: selectedCity,
                        agencyName: agencyName.trim() || `${selectedCity} Transit`,
                        mode,
                        seed,
                        enableRedevelopments,
                      })
                    }
                  />
                </div>
              </GunmetalPlate>
            </div>
          )}

          {tab === 'load' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/70">
                <div>
                  <h3
                    className="text-sm font-extrabold text-zinc-950"
                    style={ENGRAVED_ON_SILVER_STYLE}
                  >
                    Browser Save Slots
                  </h3>
                  <p className="text-xs font-medium text-zinc-900" style={ENGRAVED_ON_SILVER_STYLE}>
                    Supports Beta {APP_VERSION}, 1.13.6, 1.13, 1.12, and 1.11 municipal save archives.
                  </p>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleJsonImport}
                    className="hidden"
                  />
                  <RubberKey onClick={() => fileInputRef.current?.click()}>
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Import .JSON</span>
                  </RubberKey>
                </div>
              </div>

              {importError && (
                <div className="p-3 rounded-lg bg-[#3b1214] border border-red-400/50 text-xs font-medium text-red-100">
                  {importError}
                </div>
              )}

              {saves.length === 0 ? (
                <div
                  className="py-10 text-center text-sm font-medium text-zinc-200 border border-zinc-950/85 rounded-xl shadow-[inset_0_2px_8px_rgba(0,0,0,0.75)]"
                  style={{ backgroundImage: GUNMETAL_PLATE_BG }}
                >
                  No saved cities found in browser storage yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {saves.map((s) => (
                    <div
                      key={s.key}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-950/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_3px_10px_rgba(0,0,0,0.45)]"
                      style={{ backgroundImage: GUNMETAL_PLATE_BG }}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
                          <span>{s.agencyName}</span>
                          {s.slotLabel && (
                            <>
                              <span aria-hidden="true" className="text-zinc-500">
                                ·
                              </span>
                              <span
                                className="font-lcd text-xs font-normal tracking-wider"
                                style={{ color: 'var(--mc-lcd-text)' }}
                              >
                                {s.slotLabel}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-300 font-mono tabular-nums">
                          {s.cityName} · Day {s.day} ·{' '}
                          {s.gameMode === 'sandbox' ? 'Free Play' : `$${s.treasury.toFixed(1)}M`} ·{' '}
                          {s.dailyRidership.toLocaleString()} daily pax ·{' '}
                          {new Date(s.savedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLoadCityState(normalizeLoadedState(s.state))}
                          className="min-h-[44px] px-4 py-1.5 rounded-lg border border-sky-200/80 border-b-[3px] border-b-[#19537d] text-xs font-extrabold tracking-wide shadow-[0_2px_5px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.65)] transition-all duration-100 motion-reduce:transition-none active:translate-y-[1.5px] active:border-b-[1.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer"
                          style={{
                            background:
                              'linear-gradient(180deg, var(--mc-frost-lit-top) 0%, var(--mc-frost-lit-bottom) 100%)',
                            color: 'var(--mc-frost-lit-text)',
                          }}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteSavedCity(s.key);
                            setSaves(getSavedCities());
                          }}
                          aria-label={`Delete ${s.agencyName}`}
                          title="Delete Save"
                          className="min-h-[44px] min-w-[44px] p-2 rounded-lg bg-gradient-to-b from-[#b91c1c] to-[#881313] hover:from-[#dc2626] hover:to-[#991b1b] border border-red-300/40 border-b-[3px] border-b-[#450a0a] text-red-50 shadow-[0_2px_4px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-100 motion-reduce:transition-none active:translate-y-[1.5px] active:border-b-[1.5px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'guide' && (
            <div className="space-y-4">
              {/* Interactive Training Tutorials Relocated Here */}
              <div className="rounded-xl bg-zinc-950/92 border-2 border-zinc-900 p-3.5 shadow-[inset_0_2px_8px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.3)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    <GraduationCap className="w-4 h-4" />
                    <span>Interactive Training Tutorials</span>
                  </div>
                  <span className="text-[11px] text-zinc-400">Free Play training city</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 sm:gap-2">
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
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                        tut.id === 'all'
                          ? 'col-span-2 sm:col-span-1 bg-emerald-700 hover:bg-emerald-600 border border-emerald-400/60 border-b-2 border-b-emerald-950 text-white'
                          : 'bg-zinc-800 hover:bg-zinc-700 border border-zinc-500/40 border-b-2 border-b-zinc-950 text-zinc-100'
                      }`}
                    >
                      {tut.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-zinc-950/92 border-2 border-zinc-900 p-3.5 sm:p-4 shadow-[inset_0_2px_8px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.3)]">
                <VisualGuideContent />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
