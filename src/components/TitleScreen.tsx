import React, { useEffect, useRef, useState } from 'react';
import { CANADIAN_CITIES, GameMode, GameState } from '../types/game';
import { deleteSavedCity, getSavedCities, normalizeLoadedState, SaveSlotSummary } from '../utils/storage';
import { FolderOpen, BookOpen, GraduationCap, PlusCircle, Upload, Trash2, Shuffle, Info } from 'lucide-react';
import { VisualGuideContent } from './VisualGuideContent';
import { TutorialMode } from '../engine/tutorial';
import { NumericInput } from './NumericInput';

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
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStartNewCity,
  onLoadCityState,
  onStartTutorial,
}) => {
  const [tab, setTab] = useState<'new' | 'load' | 'guide'>('new');
  const [cityName, setCityName] = useState<string>(
    () => CANADIAN_CITIES[Math.floor(Math.random() * CANADIAN_CITIES.length)] || CANADIAN_CITIES[0]
  );
  const [agencyName, setAgencyName] = useState(() => `${cityName} Transit Commission`);
  const [agencyEdited, setAgencyEdited] = useState(false);
  const [mode, setMode] = useState<GameMode>('budget');
  const [enableRedevelopments, setEnableRedevelopments] = useState<boolean>(true);
  const [showEvolutionInfo, setShowEvolutionInfo] = useState<boolean>(false);
  const [showModeInfo, setShowModeInfo] = useState<boolean>(false);
  const [seed, setSeed] = useState<number>(() => Math.floor(10000 + Math.random() * 89999));
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSaves(getSavedCities());
  }, [tab]);

  useEffect(() => {
    if (!agencyEdited) {
      const clean = cityName.trim() || CANADIAN_CITIES[0];
      setAgencyName(`${clean} Transit Commission`);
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

  const engravedTextStyle: React.CSSProperties = {
    textShadow: '0 1px 0 rgba(255, 255, 255, 0.44)',
  };

  const titleEngravedStyle: React.CSSProperties = {
    color: '#112a57',
    textShadow: '0 1.5px 0 rgba(255, 255, 255, 0.65), 0 -1px 0 rgba(4, 12, 28, 0.65)',
  };

  const lcdClassName =
    'font-lcd w-full min-w-0 min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#081713] border-2 border-zinc-900 shadow-[inset_0_3px_8px_rgba(0,0,0,0.92),0_1px_0_rgba(255,255,255,0.38)] text-[15px] sm:text-base font-normal tracking-wider text-[#86efac] placeholder:text-emerald-700/70 transition-all duration-150 focus:outline-none focus:bg-[#0d2720] focus:border-emerald-400/80 focus:shadow-[inset_0_0_16px_rgba(52,211,153,0.35),0_0_14px_rgba(52,211,153,0.3)]';

  const randomButtonClassName =
    'inline-flex items-center gap-1.5 min-h-[28px] px-3 py-1 rounded-lg bg-gradient-to-b from-[#4e83b8] via-[#3c6fa3] to-[#2e5a88] hover:from-[#5a90c6] hover:via-[#4479b0] hover:to-[#356699] border border-[#8ab6e3]/45 border-b-[3px] border-b-[#19334f] text-[11px] font-bold tracking-wide text-slate-50 shadow-[0_2px_4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all duration-100 active:translate-y-[1.5px] active:border-b-[1.5px] active:shadow-[0_1px_2px_rgba(0,0,0,0.5),inset_0_1px_2px_rgba(0,0,0,0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center text-zinc-900 overflow-y-auto p-2.5 sm:p-6"
      style={{
        background: 'radial-gradient(ellipse at 50% 15%, #1e293b 0%, #0b0f17 62%, #05070b 100%)',
      }}
    >
      {/* Brushed Metallic Medium-Grey Subway Dispatch Console */}
      <div
        className="relative z-10 w-full max-w-2xl rounded-2xl border-2 border-zinc-300/65 overflow-hidden my-auto shadow-[0_26px_68px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.6),inset_0_-2px_0_rgba(0,0,0,0.45)]"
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
          className="px-6 pt-3.5 pb-2.5 sm:px-8 sm:pt-4 sm:pb-3 border-b border-zinc-800/80 shadow-[inset_0_-1px_0_rgba(255,255,255,0.32)]"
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
              className="text-[10.5px] sm:text-xs font-semibold text-zinc-900 whitespace-nowrap truncate"
              style={engravedTextStyle}
            >
              Your city. Your system. Transit your way.
            </p>
            <span
              className="text-[10.5px] sm:text-[11px] font-mono font-extrabold tracking-wider text-zinc-950 tabular-nums whitespace-nowrap shrink-0 text-right"
              style={engravedTextStyle}
            >
              β1.13.7
            </span>
          </div>
        </div>

        {/* Two-Row Interlocking Console Selector Keys */}
        <div className="px-2.5 py-2 border-b border-zinc-800/85 bg-zinc-900/90 shadow-[inset_0_2px_6px_rgba(0,0,0,0.8),0_1px_0_rgba(255,255,255,0.3)] space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTab('new')}
              className={`min-h-[38px] px-2 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                tab === 'new'
                  ? 'bg-gradient-to-b from-zinc-600 to-zinc-700 text-white border border-zinc-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_2px_6px_rgba(0,0,0,0.5)]'
                  : 'bg-zinc-950/80 text-zinc-400 border border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900'
              }`}
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>New City</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('load')}
              className={`min-h-[38px] px-2 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                tab === 'load'
                  ? 'bg-gradient-to-b from-zinc-600 to-zinc-700 text-white border border-zinc-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_2px_6px_rgba(0,0,0,0.5)]'
                  : 'bg-zinc-950/80 text-zinc-400 border border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900'
              }`}
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>Load City</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`w-full min-h-[34px] px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              tab === 'guide'
                ? 'bg-gradient-to-b from-zinc-600 to-zinc-700 text-white border border-zinc-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_2px_6px_rgba(0,0,0,0.5)]'
                : 'bg-zinc-950/80 text-zinc-400 border border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Training Manuals</span>
          </button>
        </div>

        {/* Metallic Console Faceplate Body */}
        <div className="px-4 pt-3.5 pb-5 sm:px-6 sm:pt-5 sm:pb-6 max-h-[82vh] overflow-y-auto">
          {tab === 'new' && (
            <div className="space-y-3">
              {/* Top Two-Column Console Bay */}
              <div className="grid grid-cols-[minmax(0,1fr)_144px] sm:grid-cols-[minmax(0,1fr)_172px] gap-3 sm:gap-4 items-start">
                {/* Left Column: City Name + Terrain Seed Retro Dark-Emerald LCDs */}
                <div className="space-y-2.5 min-w-0">
                  <div>
                    <label
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-1"
                      style={engravedTextStyle}
                    >
                      City Name
                    </label>
                    <input
                      type="text"
                      value={cityName}
                      onChange={(e) => setCityName(e.target.value)}
                      maxLength={36}
                      placeholder="Enter city name"
                      className={lcdClassName}
                    />
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={handleRandomCity}
                        title="Pick Random Canadian City"
                        className={randomButtonClassName}
                      >
                        <Shuffle className="w-3 h-3 shrink-0" />
                        <span>Random</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-1"
                      style={engravedTextStyle}
                    >
                      Terrain seed
                    </label>
                    <NumericInput
                      min={1}
                      max={9999999}
                      value={seed}
                      onChange={(nextVal) => setSeed(nextVal)}
                      ariaLabel="Terrain seed"
                      className={lcdClassName}
                    />
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSeed(Math.floor(10000 + Math.random() * 89999))}
                        title="Randomize Terrain Seed"
                        className={randomButtonClassName}
                      >
                        <Shuffle className="w-3 h-3 shrink-0" />
                        <span>Random</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Column: Urban Evolution (Right-Justified + Green Dial) + Launch Button */}
                <div className="flex flex-col items-stretch gap-2">
                  <div className="relative">
                    <div className="flex items-center justify-end gap-1.5 mb-1">
                      <span
                        className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 whitespace-nowrap"
                        style={engravedTextStyle}
                      >
                        Urban Evolution
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowModeInfo(false);
                          setShowEvolutionInfo((prev) => !prev);
                        }}
                        aria-label="About Urban Evolution"
                        aria-expanded={showEvolutionInfo}
                        className={`w-4 h-4 rounded-full border flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 shrink-0 ${
                          showEvolutionInfo
                            ? 'bg-sky-600 border-sky-200 text-white'
                            : 'bg-zinc-800 border-zinc-950 text-zinc-100 hover:bg-zinc-700'
                        }`}
                      >
                        <Info className="w-2.5 h-2.5" />
                      </button>
                    </div>

                    {showEvolutionInfo && (
                      <div className="absolute right-0 top-6 z-30 w-[236px] sm:w-[272px] rounded-lg bg-zinc-900/95 border border-zinc-400/60 px-3 py-2.5 shadow-2xl text-[11px] leading-relaxed text-zinc-100 text-left">
                        Controls whether neighbourhoods periodically launch construction redevelopments that alter local streets, or remain permanently fixed. Cannot be changed after launch.
                      </div>
                    )}

                    {/* Snug Recessed Dial Well (45° / 135° Detents) */}
                    <div className="relative rounded-xl bg-zinc-950 border-2 border-zinc-900 px-2 py-1.5 shadow-[inset_0_3px_10px_rgba(0,0,0,0.92),0_1px_0_rgba(255,255,255,0.36)] select-none h-[86px] sm:h-[94px]">
                      {/* 135° Upper-Left Detent Tick */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 top-[54px] sm:top-[58px] w-[32px] sm:w-[38px] h-[2px] origin-left"
                        style={{ transform: 'rotate(-135deg)' }}
                      >
                        <div
                          className={`ml-[24px] sm:ml-[28px] h-[2px] w-[8px] sm:w-[10px] rounded-full transition-colors ${
                            !enableRedevelopments
                              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                              : 'bg-zinc-600'
                          }`}
                        />
                      </div>

                      {/* 45° Upper-Right Detent Tick */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 top-[54px] sm:top-[58px] w-[32px] sm:w-[38px] h-[2px] origin-left"
                        style={{ transform: 'rotate(-45deg)' }}
                      >
                        <div
                          className={`ml-[24px] sm:ml-[28px] h-[2px] w-[8px] sm:w-[10px] rounded-full transition-colors ${
                            enableRedevelopments
                              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                              : 'bg-zinc-600'
                          }`}
                        />
                      </div>

                      {/* Centered Over 135° Tick: Dormant */}
                      <button
                        type="button"
                        onClick={() => setEnableRedevelopments(false)}
                        className={`absolute top-[6px] sm:top-[7px] left-[calc(50%-28px)] sm:left-[calc(50%-34px)] -translate-x-1/2 min-h-[24px] px-1 py-0.5 rounded text-center text-[10.5px] sm:text-xs font-bold leading-none whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                          !enableRedevelopments
                            ? 'text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Dormant
                      </button>

                      {/* Centered Over 45° Tick: Active */}
                      <button
                        type="button"
                        onClick={() => setEnableRedevelopments(true)}
                        className={`absolute top-[6px] sm:top-[7px] left-[calc(50%+28px)] sm:left-[calc(50%+34px)] -translate-x-1/2 min-h-[24px] px-1 py-0.5 rounded text-center text-[10.5px] sm:text-xs font-bold leading-none whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                          enableRedevelopments
                            ? 'text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Active
                      </button>

                      {/* Centered 3D Machined Rotary Knob */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enableRedevelopments}
                        aria-label={`Urban Evolution: ${
                          enableRedevelopments ? 'Active' : 'Dormant'
                        }`}
                        onClick={() => setEnableRedevelopments((prev) => !prev)}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            setEnableRedevelopments(false);
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            setEnableRedevelopments(true);
                          }
                        }}
                        className="group absolute left-1/2 top-[54px] sm:top-[58px] -translate-x-1/2 -translate-y-1/2 w-[50px] h-[50px] sm:w-[58px] sm:h-[58px] rounded-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className="w-[46px] h-[46px] sm:w-[54px] sm:h-[54px] rounded-full flex items-center justify-center border border-zinc-700/80 shadow-[inset_0_4px_10px_rgba(0,0,0,0.92),0_1px_0_rgba(255,255,255,0.1)]"
                          style={{
                            background:
                              'radial-gradient(circle at 50% 42%, #18181b 0%, #09090b 68%, #020408 100%)',
                          }}
                        >
                          <span
                            className="w-[36px] h-[36px] sm:w-[44px] sm:h-[44px] rounded-full flex items-center justify-center transition-transform duration-200 ease-out shadow-[0_6px_12px_rgba(0,0,0,0.9),0_2px_4px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.28)]"
                            style={{
                              transform: `rotate(${enableRedevelopments ? 45 : -45}deg)`,
                              background:
                                'conic-gradient(from 190deg, #27272a 0deg, #52525b 55deg, #27272a 120deg, #18181b 210deg, #3f3f46 295deg, #27272a 360deg)',
                              border: '1px solid rgba(161, 161, 170, 0.35)',
                            }}
                          >
                            <span
                              className="relative w-[26px] h-[26px] sm:w-[32px] sm:h-[32px] rounded-full border border-zinc-400/40 shadow-[inset_0_2px_4px_rgba(255,255,255,0.22),inset_0_-4px_6px_rgba(0,0,0,0.75)]"
                              style={{
                                background:
                                  'radial-gradient(circle at 35% 30%, #71717a 0%, #3f3f46 48%, #27272a 85%, #18181b 100%)',
                              }}
                            >
                              <span
                                className="absolute left-1/2 top-[2px] sm:top-[3px] -translate-x-1/2 w-[3.5px] sm:w-[4px] h-[8px] sm:h-[11px] rounded-full border border-black/40 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                              />
                            </span>
                          </span>
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Expanded Circular Red "Go For / Launch" Console Push-Button */}
                  <div className="flex items-center justify-center pt-0.5">
                    <div
                      className="p-1.5 rounded-full border border-zinc-300/65 shadow-[inset_0_3px_8px_rgba(0,0,0,0.92),0_1px_0_rgba(255,255,255,0.42)]"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 45%, #18181b 0%, #27272a 75%, #09090b 100%)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onStartNewCity({
                            cityName: selectedCity,
                            agencyName: agencyName.trim() || `${selectedCity} Transit Commission`,
                            mode,
                            seed,
                            enableRedevelopments,
                          })
                        }
                        aria-label={`Go For Launch in ${selectedCity}`}
                        className="w-[74px] h-[74px] sm:w-[82px] sm:h-[82px] rounded-full flex flex-col items-center justify-center text-center leading-[1.12] font-extrabold text-[11px] sm:text-xs uppercase tracking-wider text-white border border-red-300/75 shadow-[0_6px_18px_rgba(220,38,38,0.55),inset_0_3px_6px_rgba(255,255,255,0.4),inset_0_-5px_9px_rgba(127,29,29,0.92)] transition transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-200 cursor-pointer"
                        style={{
                          background:
                            'radial-gradient(circle at 35% 28%, #f87171 0%, #ef4444 26%, #dc2626 62%, #991b1b 100%)',
                        }}
                      >
                        <span>Go For</span>
                        <span>Launch</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Agency Name LCD Bay */}
              <div>
                <label
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-1"
                  style={engravedTextStyle}
                >
                  Agency name
                </label>
                <input
                  type="text"
                  value={agencyName}
                  onChange={(e) => {
                    setAgencyEdited(true);
                    setAgencyName(e.target.value);
                  }}
                  maxLength={48}
                  className={lcdClassName}
                  placeholder="e.g. Port Elgin Transit Commission"
                />
              </div>

              {/* Operating Mode Hard-Pressed Translucent Plastic Keys */}
              <div>
                <div className="relative flex items-center gap-1.5 mb-1.5">
                  <span
                    className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 whitespace-nowrap"
                    style={engravedTextStyle}
                  >
                    Operating Mode
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowEvolutionInfo(false);
                      setShowModeInfo((prev) => !prev);
                    }}
                    aria-label="About Operating Mode"
                    aria-expanded={showModeInfo}
                    className={`w-4 h-4 rounded-full border flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 shrink-0 ${
                      showModeInfo
                        ? 'bg-sky-600 border-sky-200 text-white'
                        : 'bg-zinc-800 border-zinc-950 text-zinc-100 hover:bg-zinc-700'
                    }`}
                  >
                    <Info className="w-2.5 h-2.5" />
                  </button>

                  {showModeInfo && (
                    <div className="absolute left-0 bottom-full mb-1.5 z-30 w-[268px] sm:w-[320px] rounded-lg bg-zinc-900/95 border border-zinc-400/60 px-3 py-2.5 shadow-2xl text-[11px] leading-relaxed text-zinc-100 space-y-1.5">
                      <div>
                        <span className="font-bold text-sky-300">Charter Mandate:</span> $400M to start from the City. You take it from there.
                      </div>
                      <div>
                        <span className="font-bold text-amber-300">Sandbox Playground:</span> Like a holodeck... when the safeties are working.
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-0.5">
                  {/* Ice Blue Hard-Plastic Switch: Charter Mandate */}
                  <button
                    type="button"
                    onClick={() => setMode('budget')}
                    aria-pressed={mode === 'budget'}
                    className={`w-full min-h-[56px] sm:min-h-[60px] px-2 py-2 rounded-lg flex flex-col items-center justify-center text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 cursor-pointer ${
                      mode === 'budget'
                        ? 'translate-y-[3px] border border-sky-200/75 border-b border-b-sky-900/90 text-sky-50 shadow-[0_0_0_1px_rgba(9,9,11,0.85),inset_0_2px_6px_rgba(7,89,133,0.7),inset_0_1px_0_rgba(255,255,255,0.45),0_0_16px_rgba(56,189,248,0.42)]'
                        : 'translate-y-0 border border-sky-300/20 border-b-[4px] border-b-[#071c2e] text-sky-200/60 hover:text-sky-100/85 shadow-[0_0_0_1px_rgba(9,9,11,0.75),0_4px_7px_rgba(0,0,0,0.55),inset_0_2px_1px_rgba(186,230,253,0.18)]'
                    }`}
                    style={{
                      backgroundImage:
                        mode === 'budget'
                          ? 'repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 2px, rgba(0,0,0,0.04) 2px, rgba(0,0,0,0.04) 4px), repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 2px, rgba(0,0,0,0.03) 2px, rgba(0,0,0,0.03) 4px), radial-gradient(ellipse at 50% 48%, rgba(56,189,248,0.74) 0%, rgba(14,116,144,0.9) 60%, rgba(12,74,110,0.98) 100%)'
                          : 'repeating-linear-gradient(90deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 2px, rgba(0,0,0,0.05) 2px, rgba(0,0,0,0.05) 4px), repeating-linear-gradient(0deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 2px, rgba(0,0,0,0.04) 2px, rgba(0,0,0,0.04) 4px), linear-gradient(180deg, #102a3f 0%, #0b1e2e 65%, #071420 100%)',
                      textShadow:
                        mode === 'budget'
                          ? '0 1px 3px rgba(8, 47, 73, 0.95)'
                          : '0 -1px 0 rgba(0, 0, 0, 0.75)',
                    }}
                  >
                    <span className="block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
                      Charter
                    </span>
                    <span className="block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
                      Mandate
                    </span>
                  </button>

                  {/* Goldenrod / Amber Hard-Plastic Switch: Sandbox Playground */}
                  <button
                    type="button"
                    onClick={() => setMode('sandbox')}
                    aria-pressed={mode === 'sandbox'}
                    className={`w-full min-h-[56px] sm:min-h-[60px] px-2 py-2 rounded-lg flex flex-col items-center justify-center text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 cursor-pointer ${
                      mode === 'sandbox'
                        ? 'translate-y-[3px] border border-amber-200/75 border-b border-b-amber-900/90 text-amber-50 shadow-[0_0_0_1px_rgba(9,9,11,0.85),inset_0_2px_6px_rgba(120,53,15,0.7),inset_0_1px_0_rgba(255,255,255,0.42),0_0_16px_rgba(245,158,11,0.42)]'
                        : 'translate-y-0 border border-amber-300/20 border-b-[4px] border-b-[#1f1204] text-amber-200/60 hover:text-amber-100/85 shadow-[0_0_0_1px_rgba(9,9,11,0.75),0_4px_7px_rgba(0,0,0,0.55),inset_0_2px_1px_rgba(253,230,138,0.16)]'
                    }`}
                    style={{
                      backgroundImage:
                        mode === 'sandbox'
                          ? 'repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 2px, rgba(0,0,0,0.04) 2px, rgba(0,0,0,0.04) 4px), repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 2px, rgba(0,0,0,0.03) 2px, rgba(0,0,0,0.03) 4px), radial-gradient(ellipse at 50% 48%, rgba(245,158,11,0.74) 0%, rgba(180,83,9,0.9) 60%, rgba(92,40,8,0.98) 100%)'
                          : 'repeating-linear-gradient(90deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 2px, rgba(0,0,0,0.05) 2px, rgba(0,0,0,0.05) 4px), repeating-linear-gradient(0deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 2px, rgba(0,0,0,0.04) 2px, rgba(0,0,0,0.04) 4px), linear-gradient(180deg, #2d1e09 0%, #1d1305 65%, #120b02 100%)',
                      textShadow:
                        mode === 'sandbox'
                          ? '0 1px 3px rgba(69, 26, 3, 0.95)'
                          : '0 -1px 0 rgba(0, 0, 0, 0.75)',
                    }}
                  >
                    <span className="block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
                      Sandbox
                    </span>
                    <span className="block text-xs sm:text-sm font-extrabold leading-tight tracking-wide">
                      Playground
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'load' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/70">
                <div>
                  <h3
                    className="text-sm font-extrabold text-zinc-950"
                    style={engravedTextStyle}
                  >
                    Browser Save Slots
                  </h3>
                  <p className="text-xs font-medium text-zinc-900" style={engravedTextStyle}>
                    Supports Beta 1.13.7, 1.13.6, 1.13, 1.12, and 1.11 municipal save archives.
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
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-400/40 border-b-2 border-b-zinc-950 text-xs font-bold text-sky-300 flex items-center gap-2"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import .JSON</span>
                  </button>
                </div>
              </div>

              {importError && (
                <div className="p-3 rounded-lg bg-rose-950/90 border border-rose-500/40 text-xs text-rose-200">
                  {importError}
                </div>
              )}

              {saves.length === 0 ? (
                <div className="py-10 text-center text-sm text-zinc-300 border border-dashed border-zinc-700 rounded-xl bg-zinc-950/85">
                  No saved cities found in browser storage yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {saves.map((s) => (
                    <div
                      key={s.key}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-950/92 border border-zinc-800 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)] hover:border-zinc-600"
                    >
                      <div>
                        <div className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
                          <span>{s.agencyName}</span>
                          {s.slotLabel && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                              {s.slotLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono">
                          {s.cityName} · Day {s.day} ·{' '}
                          {s.gameMode === 'sandbox' ? 'Free Play' : `$${s.treasury.toFixed(1)}M`} ·{' '}
                          {s.dailyRidership.toLocaleString()} daily pax ·{' '}
                          {new Date(s.savedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadCityState(normalizeLoadedState(s.state))}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 border border-sky-400/50 border-b-2 border-b-sky-950 text-xs font-bold text-white"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteSavedCity(s.key);
                            setSaves(getSavedCities());
                          }}
                          title="Delete Save"
                          className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-zinc-800 hover:bg-rose-900/60 border border-zinc-700 text-zinc-400 hover:text-rose-300 flex items-center justify-center"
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
