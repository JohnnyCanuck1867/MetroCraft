import React, { useEffect, useRef, useState } from 'react';
import { CANADIAN_CITIES, GameMode, GameState } from '../types/game';
import { deleteSavedCity, getSavedCities, normalizeLoadedState, SaveSlotSummary } from '../utils/storage';
import { FolderOpen, BookOpen, GraduationCap, PlusCircle, Upload, Trash2, Shuffle } from 'lucide-react';
import { VisualGuideContent } from './VisualGuideContent';
import { TutorialMode } from '../engine/tutorial';
import { NumericInput } from './NumericInput';

interface TitleScreenProps {
  onStartNewCity: (opts: {
    cityName: string;
    agencyName: string;
    mode: GameMode;
    seed: number;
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
  const [seed, setSeed] = useState<number>(() => Math.floor(10000 + Math.random() * 89999));
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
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

  // Animated stylized metro lines backdrop
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (t: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#060c18';
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.045)';
      ctx.lineWidth = 1;
      const step = 48;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const lines = [
        { y: h * 0.25, color: '#ef4444', speed: 0.045 },
        { y: h * 0.48, color: '#3b82f6', speed: -0.035 },
        { y: h * 0.72, color: '#eab308', speed: 0.052 },
        { y: h * 0.84, color: '#16a34a', speed: -0.028 },
      ];

      lines.forEach((ln, idx) => {
        ctx.strokeStyle = ln.color;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, ln.y);
        ctx.lineTo(w * 0.35, ln.y);
        ctx.lineTo(w * 0.55, ln.y + (idx % 2 === 0 ? 60 : -60));
        ctx.lineTo(w, ln.y + (idx % 2 === 0 ? 60 : -60));
        ctx.stroke();

        // Moving light pulse
        ctx.globalAlpha = 0.85;
        const frac = (((t * ln.speed * 0.01) % 1) + 1) % 1;
        const px = frac * w;
        const py =
          px < w * 0.35
            ? ln.y
            : px < w * 0.55
            ? ln.y + ((px - w * 0.35) / (w * 0.2)) * (idx % 2 === 0 ? 60 : -60)
            : ln.y + (idx % 2 === 0 ? 60 : -60);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950 text-slate-100 overflow-y-auto p-3 sm:p-6">
      <canvas ref={bgCanvasRef} className="fixed inset-0 w-full h-full pointer-events-none" />

      <div className="relative z-10 w-full max-w-2xl bg-slate-900/95 backdrop-blur-xl border border-slate-700/70 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header Banner */}
        <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-sky-950/60 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-block px-2 py-0.5 text-[10px] font-extrabold tracking-widest uppercase rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">
                Beta 1.13.6
              </span>
            </div>
            <h1 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              MetroCraft: Transit Authority
            </h1>
            <p className="text-xs text-slate-400">
              Your city. Your system. Transit your way.
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 border-b border-slate-800 bg-slate-950/50">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`min-h-[44px] flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
              tab === 'new'
                ? 'bg-slate-800/80 text-sky-400 border-b-2 border-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>New City</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('load')}
            className={`min-h-[44px] flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
              tab === 'load'
                ? 'bg-slate-800/80 text-sky-400 border-b-2 border-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Load City</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`min-h-[44px] flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
              tab === 'guide'
                ? 'bg-slate-800/80 text-sky-400 border-b-2 border-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Field Guide</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-5 sm:p-7 max-h-[72vh] overflow-y-auto">
          {tab === 'new' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    City Name
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={cityName}
                      onChange={(e) => setCityName(e.target.value)}
                      maxLength={36}
                      placeholder="Enter Canadian city name"
                      className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={handleRandomCity}
                      title="Pick Random Canadian City"
                      className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-1.5 text-xs font-bold text-sky-300 shrink-0"
                    >
                      <Shuffle className="w-4 h-4" />
                      <span>Random</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Waterfront & Terrain Seed
                  </label>
                  <div className="flex gap-2">
                    <NumericInput
                      min={1}
                      max={9999999}
                      value={seed}
                      onChange={(nextVal) => setSeed(nextVal)}
                      ariaLabel="Waterfront and Terrain Seed"
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setSeed(Math.floor(10000 + Math.random() * 89999))}
                      title="Randomize Seed"
                      className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-sky-300"
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Transit Agency Name
                </label>
                <input
                  type="text"
                  value={agencyName}
                  onChange={(e) => {
                    setAgencyEdited(true);
                    setAgencyName(e.target.value);
                  }}
                  maxLength={48}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-sky-500"
                  placeholder="e.g. Port Elgin Transit Commission"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Operating Mode
                </label>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setMode('budget')}
                    className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition flex flex-col justify-start ${
                      mode === 'budget'
                        ? 'bg-sky-950/50 border-sky-500 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs sm:text-sm font-extrabold">Budget Mode</span>
                      <span className="text-[11px] sm:text-xs font-mono font-bold text-emerald-400">
                        $400M
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-400 leading-snug">
                      Build with $400M and fare revenue.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('sandbox')}
                    className={`p-2.5 sm:p-3.5 rounded-xl border text-left transition flex flex-col justify-start ${
                      mode === 'sandbox'
                        ? 'bg-amber-950/40 border-amber-500 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs sm:text-sm font-extrabold">Sandbox Mode</span>
                      <span className="text-[11px] sm:text-xs font-mono font-bold text-amber-400">
                        Unlimited
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-400 leading-snug">
                      Unlimited funds, zero upkeep costs.
                    </p>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onStartNewCity({
                    cityName: selectedCity,
                    agencyName: agencyName.trim() || `${selectedCity} Transit Commission`,
                    mode,
                    seed,
                  })
                }
                className="w-full min-h-[48px] mt-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm tracking-wide shadow-lg shadow-sky-900/40 transition"
              >
                Launch Operations in {selectedCity}
              </button>

              {/* Subdivided Interactive Tutorials + Play All */}
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-400">
                    <GraduationCap className="w-4 h-4" />
                    <span>Interactive Training Tutorials</span>
                  </div>
                  <span className="text-[11px] text-slate-400">Sandbox training city</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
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
                          ? 'col-span-2 sm:col-span-1 bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
                      }`}
                    >
                      {tut.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'load' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-white">Browser Save Slots</h3>
                  <p className="text-xs text-slate-400">
                    Supports Beta 1.13.1, 1.13, 1.12, and 1.11 municipal save archives.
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
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 flex items-center gap-2"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import .JSON</span>
                  </button>
                </div>
              </div>

              {importError && (
                <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                  {importError}
                </div>
              )}

              {saves.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-800 rounded-xl">
                  No saved cities found in browser storage yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {saves.map((s) => (
                    <div
                      key={s.key}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 hover:border-slate-700"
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
                        <div className="text-xs text-slate-400 font-mono">
                          {s.cityName} · Day {s.day} ·{' '}
                          {s.gameMode === 'sandbox' ? 'Sandbox' : `$${s.treasury.toFixed(1)}M`} ·{' '}
                          {s.dailyRidership.toLocaleString()} daily pax ·{' '}
                          {new Date(s.savedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadCityState(normalizeLoadedState(s.state))}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white"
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
                          className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 flex items-center justify-center"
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

          {tab === 'guide' && <VisualGuideContent />}
        </div>
      </div>
    </div>
  );
};
