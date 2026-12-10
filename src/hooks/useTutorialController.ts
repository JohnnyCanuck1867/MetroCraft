import React, { useCallback, useState } from 'react';
import { GameState, TILE_SIZE } from '../types/game';
import { CameraState } from '../engine/renderer';
import {
  captureTutorialBaseline,
  createTutorialSession,
  seedPrebuiltSubwayScenario,
  TutorialMode,
  TutorialModuleId,
  TutorialSession,
} from '../engine/tutorial';
import { GovernanceTab } from '../components/GovernanceModal';

interface UseTutorialControllerDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  camRef: React.MutableRefObject<CameraState>;
  initCitySession: (state: GameState) => void;
  setGovernanceTab: React.Dispatch<React.SetStateAction<GovernanceTab | null>>;
  setShowAllStops: React.Dispatch<React.SetStateAction<boolean>>;
  syncHud: () => void;
  showToast: (msg: string) => void;
}

export function useTutorialController({
  gameStateRef,
  camRef,
  initCitySession,
  setGovernanceTab,
  setShowAllStops,
  syncHud,
  showToast,
}: UseTutorialControllerDeps) {
  const [tutorialSession, setTutorialSession] = useState<TutorialSession | null>(null);

  const handleStartTutorial = useCallback(
    (mode: TutorialMode) => {
      const { gameState: tutState, session, focusTile } = createTutorialSession(mode);
      setGovernanceTab(null);
      initCitySession(tutState);
      setTutorialSession(session);
      setShowAllStops(true);
      camRef.current.x = (focusTile.x + 0.5) * TILE_SIZE;
      camRef.current.y = (focusTile.y + 0.5) * TILE_SIZE;
      camRef.current.zoom = window.innerWidth < 640 ? 0.68 : 0.92;
      showToast(
        `Started ${mode === 'all' ? 'Full 4-Mode' : mode.toUpperCase()} Training Tutorial.`
      );
    },
    [camRef, initCitySession, setGovernanceTab, setShowAllStops, showToast]
  );

  const handleSwitchTutorialModule = useCallback(
    (mod: TutorialModuleId) => {
      const st = gameStateRef.current;
      setTutorialSession((prev) => {
        if (!prev) return prev;
        let nextBaseline = prev.baseline;
        let nextFocus = prev.prebuiltSubwayFocusTile;
        let nextStations = prev.prebuiltSubwayStationCoords;
        if (st && mod === 'subway' && !prev.prebuiltSubwayFocusTile) {
          const seeded = seedPrebuiltSubwayScenario(st);
          nextFocus = seeded.focusTile;
          nextStations = seeded.stationCoords;
          nextBaseline = captureTutorialBaseline(st);
          syncHud();
        }
        if (mod === 'subway' && nextFocus) {
          camRef.current.x = (nextFocus.x + 0.5) * TILE_SIZE;
          camRef.current.y = (nextFocus.y + 0.5) * TILE_SIZE;
          if (camRef.current.zoom < 0.85) camRef.current.zoom = 0.95;
        }
        return {
          ...prev,
          currentModule: mod,
          skippedCount: 0,
          baseline: nextBaseline,
          prebuiltSubwayFocusTile: nextFocus,
          prebuiltSubwayStationCoords: nextStations,
        };
      });
    },
    [camRef, gameStateRef, syncHud]
  );

  const handleSkipTutorialStep = useCallback(() => {
    setTutorialSession((prev) =>
      prev ? { ...prev, skippedCount: prev.skippedCount + 1 } : prev
    );
  }, []);

  const handleExitTutorial = useCallback(() => {
    setTutorialSession(null);
    showToast('Exited Tutorial Tracker — keep building freely in sandbox.');
  }, [showToast]);

  return {
    tutorialSession,
    setTutorialSession,
    handleStartTutorial,
    handleSwitchTutorialModule,
    handleSkipTutorialStep,
    handleExitTutorial,
  };
}
