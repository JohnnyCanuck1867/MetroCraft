import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CANADIAN_CITIES, DistrictScaleMode, GameMode, GameState } from '../types/game';
import { deleteSavedCity, getSavedCities, normalizeLoadedState, SaveSlotSummary } from '../utils/storage';
import { FolderOpen, BookOpen, GraduationCap, PlusCircle, Upload, Trash2, Mail } from 'lucide-react';
import { VisualGuideContent } from './VisualGuideContent';
import { TutorialMode } from '../engine/tutorial';
import { APP_VERSION } from '../version';
import { CONSOLE_TOKENS, ENGRAVED_ON_SILVER_STYLE, GUNMETAL_PLATE_BG } from './console/consoleTokens';
import { GunmetalPlate, LcdPill, RubberKey } from './console/ConsolePrimitives';
import { LcdSeedInput, LcdTickerInput } from './console/LcdTickerInput';
import { OperatingModeSwitches } from './console/OperatingModeSwitches';
import { UrbanEvolutionDial } from './console/UrbanEvolutionDial';
import { WardRockerSwitch } from './console/WardRockerSwitch';
import { PushLever } from './console/PushLever';
import { InboxConsole } from './console/InboxConsole';
import { createInitialInboxMessages } from './console/inboxMessages';

interface TitleScreenProps {
  onStartNewCity: (opts: {
    cityName: string;
    agencyName: string;
    mode: GameMode;
    seed: number;
    enableRedevelopments: boolean;
    districtScale: DistrictScaleMode;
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
  const [isInboxOpen, setIsInboxOpen] = useState<boolean>(false);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [readIds, setReadIds] = useState<Record<string, boolean>>({});
  const [cityName, setCityName] = useState<string>(
    () => CANADIAN_CITIES[Math.floor(Math.random() * CANADIAN_CITIES.length)] || CANADIAN_CITIES[0]
  );
  const [agencyName, setAgencyName] = useState(() => `${cityName} Transit`);
  const [agencyEdited, setAgencyEdited] = useState(false);
  const [mode, setMode] = useState<GameMode>('budget');
  const [enableRedevelopments, setEnableRedevelopments] = useState<boolean>(true);
  const [districtScale, setDistrictScale] = useState<DistrictScaleMode>('standard');
  const [showEvolutionInfo, setShowEvolutionInfo] = useState<boolean>(false);
  const [showModeInfo, setShowModeInfo] = useState<boolean>(false);
  const [seed, setSeed] = useState<number>(() => Math.floor(1 + Math.random() * 99999));
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [leverLatch, setLeverLatch] = useState<0 | 1 | 2>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewTapsRef = useRef<number[]>([]);
  const mainPanelRef = useRef<HTMLDivElement | null>(null);
  const historyDepthRef = useRef<0 | 1 | 2>(0);
  const ignorePopCountRef = useRef<number>(0);
  const isInboxOpenRef = useRef(isInboxOpen);
  const selectedMessageIdRef = useRef(selectedMessageId);
  isInboxOpenRef.current = isInboxOpen;
  selectedMessageIdRef.current = selectedMessageId;

  const controlsLocked = leverLatch >= 1 || isLaunching;

  useEffect(() => {
    setSaves(getSavedCities());
    if (tab !== 'new') {
      setLeverLatch(0);
    }
  }, [tab]);

  useEffect(() => {
    if (!agencyEdited) {
      const clean = cityName.trim() || CANADIAN_CITIES[0];
      setAgencyName(`${clean} Transit`);
    }
  }, [cityName, agencyEdited]);

  const handleRandomCity = () => {
    if (controlsLocked) return;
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

  const inboxMessages = useMemo(
    () =>
      createInitialInboxMessages(cityName, agencyName).map((msg) => ({
        ...msg,
        read: Boolean(readIds[msg.id]),
      })),
    [cityName, agencyName, readIds]
  );

  const unreadCount = inboxMessages.filter((m) => !m.read).length;
  const msgUnread = unreadCount > 0;

  useEffect(() => {
    const el = mainPanelRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) {
      el.inert = isInboxOpen;
    }
  }, [isInboxOpen]);

  const handleOpenInbox = useCallback(() => {
    setIsInboxOpen(true);
    try {
      if (historyDepthRef.current === 0) {
        window.history.pushState({ mcInboxLevel: 'inbox' }, '');
        historyDepthRef.current = 1;
      }
    } catch {
      // Ignore history restriction
    }
  }, []);

  const handleSelectMessage = useCallback((id: string) => {
    setSelectedMessageId(id);
    setReadIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    try {
      if (historyDepthRef.current === 1) {
        window.history.pushState({ mcInboxLevel: 'letter' }, '');
        historyDepthRef.current = 2;
      }
    } catch {
      // Ignore history restriction
    }
  }, []);

  const handleBackToInbox = useCallback(() => {
    if (historyDepthRef.current === 2) {
      try {
        window.history.back();
        return;
      } catch {
        // Fallback below
      }
    }
    historyDepthRef.current = isInboxOpenRef.current ? 1 : 0;
    setSelectedMessageId(null);
  }, []);

  const handleBackToMain = useCallback(() => {
    const depth = historyDepthRef.current;
    historyDepthRef.current = 0;
    setSelectedMessageId(null);
    setIsInboxOpen(false);
    if (depth > 0) {
      try {
        ignorePopCountRef.current += 1;
        window.history.go(-depth);
      } catch {
        ignorePopCountRef.current = 0;
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (ignorePopCountRef.current > 0) {
        ignorePopCountRef.current -= 1;
        return;
      }
      if (selectedMessageIdRef.current !== null) {
        historyDepthRef.current = 1;
        setSelectedMessageId(null);
      } else if (isInboxOpenRef.current) {
        historyDepthRef.current = 0;
        setIsInboxOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isInboxOpenRef.current) {
        e.preventDefault();
        if (selectedMessageIdRef.current !== null) {
          handleBackToInbox();
        } else {
          handleBackToMain();
        }
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleBackToInbox, handleBackToMain]);

  const titleEngravedStyle: React.CSSProperties = {
    color: CONSOLE_TOKENS.titleNavy,
    textShadow: '0 1px 0 rgba(255, 255, 255, 0.34)',
  };

  return (
    <div
      className={`fixed inset-0 overflow-hidden text-zinc-900 transition-colors duration-200 motion-reduce:transition-none ${
        isLaunching ? 'z-[105] pointer-events-none' : 'z-50'
      }`}
      style={{
        background: isLaunching
          ? 'transparent'
          : 'radial-gradient(ellipse at 50% 15%, #1e293b 0%, #0b0f17 62%, #05070b 100%)',
      }}
    >
      {/* Secondary Cab & Inbox Console (pans in from right with ~5% upward drift) */}
      <InboxConsole
        messages={inboxMessages}
        selectedMessageId={selectedMessageId}
        onSelectMessage={handleSelectMessage}
        onBackToInbox={handleBackToInbox}
        onBackToMain={handleBackToMain}
        isOpen={isInboxOpen}
      />

      {/* Main Console Viewport Stage (stays mounted, inert & hidden when panned to inbox) */}
      <div
        ref={mainPanelRef}
        aria-hidden={isInboxOpen}
        className={`absolute inset-0 z-10 flex items-center justify-center overflow-y-auto p-1.5 sm:p-6 transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:duration-200 ${
          isInboxOpen
            ? '-translate-x-full translate-y-[5%] motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:opacity-0 pointer-events-none'
            : 'translate-x-0 translate-y-0 opacity-100'
        }`}
        style={{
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
              className="text-[10.5px] sm:text-[11px] font-mono font-extrabold tracking-wider text-zinc-950 tabular-nums whitespace-nowrap shrink-0 text-right cursor-pointer"
              style={ENGRAVED_ON_SILVER_STYLE}
            >
              β{APP_VERSION}
            </span>
          </div>
        </div>

        {/* Gunmetal Tab Plate & Muted-Teal Soft Rubber Keys */}
        <div className="px-2.5 pt-2 pb-0.5 sm:px-5 sm:pt-2.5">
          <GunmetalPlate className="px-5 py-3 sm:px-6 sm:py-3.5 space-y-2">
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
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 items-center">
              <RubberKey
                slim
                aria-expanded={tab === 'guide'}
                onClick={() => setTab((prev) => (prev === 'guide' ? lastMainTab : 'guide'))}
                className="whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Manuals</span>
                <span className="hidden sm:inline">Training Manuals</span>
              </RubberKey>

              {/* Envelope-only Ivory Messages Key */}
              <button
                type="button"
                onClick={handleOpenInbox}
                aria-label={msgUnread ? `Messages (${unreadCount} unread)` : 'Messages (0 unread)'}
                className="relative min-h-[34px] min-w-[40px] px-2.5 rounded-lg border border-[#d8d3c5]/80 border-b-[3px] border-b-[#8c8576] flex items-center justify-center shadow-[0_2px_5px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.8)] active:translate-y-[1.5px] active:border-b-[1.5px] cursor-pointer transition"
                style={{
                  background: 'linear-gradient(180deg, var(--mc-ivory-cap-top) 0%, var(--mc-ivory-cap-bottom) 100%)',
                  color: msgUnread ? 'var(--mc-ivory-text-unread)' : 'var(--mc-ivory-text-read)',
                }}
                title={msgUnread ? 'Unread dispatch messages' : 'Messages read'}
              >
                <Mail
                  strokeWidth={2.5}
                  className={`w-4 h-4 shrink-0 ${msgUnread ? 'animate-slow-blink text-red-700' : 'text-zinc-600'}`}
                />
              </button>

              {/* 2-Digit LCD Counter */}
              <div
                aria-label={`Unread messages: ${unreadCount}`}
                className="relative px-2 py-1 rounded bg-[#0b1410] border border-zinc-800 text-xs font-lcd font-bold text-[#7dff9b] tracking-wider text-center min-w-[36px] shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]"
              >
                <span className="absolute inset-0 flex items-center justify-center text-[#7dff9b]/15 pointer-events-none select-none">88</span>
                <span className="relative z-10">{String(unreadCount).padStart(2, '0')}</span>
              </div>
            </div>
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
                    disabled={controlsLocked}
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
                      disabled={controlsLocked}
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
                    disabled={controlsLocked}
                    onRandomize={() => setSeed(Math.floor(1 + Math.random() * 99999))}
                    randomizeAriaLabel="Randomize terrain seed"
                    randomizeTitle="Randomize Terrain Seed"
                  >
                    <LcdSeedInput
                      id="mc-terrain-seed"
                      value={seed}
                      onChange={setSeed}
                      ariaLabel="Terrain seed"
                      disabled={controlsLocked}
                    />
                  </LcdPill>
                </div>
              </div>

              {/* Row 2: District Size Olive Tilt Rocker (left) + Agency Name LCD Pill (right) + Recessed Lock LED */}
              <div className="grid grid-cols-[112px_minmax(0,1fr)] sm:grid-cols-[126px_minmax(0,1fr)] gap-2 sm:gap-3 items-end">
                <WardRockerSwitch
                  value={districtScale}
                  onChange={setDistrictScale}
                  dormant={!enableRedevelopments}
                  disabled={controlsLocked}
                />

                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5 sm:mb-1">
                    <label
                      htmlFor="mc-agency-name"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950"
                      style={ENGRAVED_ON_SILVER_STYLE}
                    >
                      Agency Name
                    </label>

                    <div
                      className="inline-flex items-center gap-1.5 select-none pr-0.5"
                      role="status"
                      aria-live="polite"
                      title={
                        controlsLocked
                          ? 'Dispatch lever armed — data fields locked'
                          : 'Data fields unlocked'
                      }
                    >
                      <span
                        className="text-[10px] font-extrabold uppercase tracking-wider"
                        style={ENGRAVED_ON_SILVER_STYLE}
                      >
                        LOCK
                      </span>
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center justify-center w-[13px] h-[13px] rounded-full bg-zinc-900/90 border border-zinc-700/85 shadow-[inset_0_1px_2px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.45)] p-[2px]"
                      >
                        <span
                          className="w-full h-full rounded-full transition-all duration-150 motion-reduce:transition-none"
                          style={
                            controlsLocked
                              ? {
                                  background:
                                    'radial-gradient(circle at 35% 32%, #fef08a 0%, #f59e0b 52%, #b45309 100%)',
                                  boxShadow:
                                    '0 0 8px rgba(245,158,11,0.95), 0 0 3px rgba(254,240,138,0.85)',
                                }
                              : {
                                  background:
                                    'radial-gradient(circle at 35% 32%, #4a3019 0%, #2a1a0d 65%, #170d06 100%)',
                                  boxShadow: 'inset 0 1px 1px rgba(0,0,0,0.85)',
                                }
                          }
                        />
                      </span>
                      <span className="sr-only">
                        {controlsLocked ? 'Data fields locked' : 'Data fields unlocked'}
                      </span>
                    </div>
                  </div>
                  <LcdPill disabled={controlsLocked}>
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
                      disabled={controlsLocked}
                    />
                  </LcdPill>
                </div>
              </div>

              {/* Lower Gunmetal Control Plate: Operating Mode Stacked Above Urban Evolution + Full-Height Push Lever */}
              <GunmetalPlate className="px-3.5 py-3.5 sm:px-4 sm:py-4" screwAngles={[-26, 42, 16, -48]}>
                <div className="grid grid-cols-[minmax(0,1fr)_126px] sm:grid-cols-[minmax(0,1fr)_164px] gap-2 sm:gap-5 items-stretch">
                  <div className="flex flex-col gap-2.5 min-w-0">
                    <OperatingModeSwitches
                      mode={mode}
                      onChangeMode={setMode}
                      showInfo={showModeInfo}
                      onToggleInfo={() => {
                        setShowEvolutionInfo(false);
                        setShowModeInfo((prev) => !prev);
                      }}
                      disabled={controlsLocked}
                    />

                    <div className="pt-2.5 border-t border-zinc-800/70">
                      <UrbanEvolutionDial
                        enableRedevelopments={enableRedevelopments}
                        onChange={setEnableRedevelopments}
                        showInfo={showEvolutionInfo}
                        onToggleInfo={() => {
                          setShowModeInfo(false);
                          setShowEvolutionInfo((prev) => !prev);
                        }}
                        disabled={controlsLocked}
                      />
                    </div>
                  </div>

                  <PushLever
                    cityName={selectedCity}
                    paused={isInboxOpen}
                    onLatchChange={setLeverLatch}
                    onLaunch={() =>
                      onStartNewCity({
                        cityName: selectedCity,
                        agencyName: agencyName.trim() || `${selectedCity} Transit`,
                        mode,
                        seed,
                        enableRedevelopments,
                        districtScale,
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
    </div>
  );
};
