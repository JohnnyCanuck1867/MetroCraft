import { useCallback, useEffect, useRef, useState } from 'react';
import { DistrictScaleMode, GameMode, GameState } from '../types/game';

export interface NewCityLaunchOpts {
  cityName: string;
  agencyName: string;
  mode: GameMode;
  seed: number;
  enableRedevelopments: boolean;
  districtScale: DistrictScaleMode;
}

export function useLaunchTransition(gameState: GameState | null) {
  const [tunnelPreviewMode, setTunnelPreviewMode] = useState<'none' | 'sequence' | 'scrub'>(() => {
    if (typeof window === 'undefined') return 'none';
    const q = new URLSearchParams(window.location.search).get('previewTunnel');
    if (q === 'scrub') return 'scrub';
    if (q === '1') return 'sequence';
    return 'none';
  });
  const [previewCovered, setPreviewCovered] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const previewHoldTimerRef = useRef<number | null>(null);

  const [launchTunnelActive, setLaunchTunnelActive] = useState<boolean>(false);
  const [launchGameReady, setLaunchGameReady] = useState<boolean>(false);
  const pendingNewCityOptsRef = useRef<NewCityLaunchOpts | null>(null);

  useEffect(() => {
    return () => {
      if (previewHoldTimerRef.current !== null) window.clearTimeout(previewHoldTimerRef.current);
    };
  }, []);

  // Signal Phase D reveal only after React & canvas paint the first frame of the newly started city
  useEffect(() => {
    if (!launchTunnelActive || !gameState || launchGameReady) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setLaunchGameReady(true);
      });
    });
    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [launchTunnelActive, gameState, launchGameReady]);

  const startIsolatedTunnelPreview = useCallback(() => {
    if (previewHoldTimerRef.current !== null) {
      window.clearTimeout(previewHoldTimerRef.current);
      previewHoldTimerRef.current = null;
    }
    setPreviewCovered(false);
    setPreviewReady(false);
    setTunnelPreviewMode('sequence');
  }, []);

  const handleLaunchNewCityWithTransition = useCallback(
    (opts: NewCityLaunchOpts) => {
      if (launchTunnelActive || tunnelPreviewMode !== 'none') return;
      pendingNewCityOptsRef.current = opts;
      setLaunchGameReady(false);
      setLaunchTunnelActive(true);
    },
    [launchTunnelActive, tunnelPreviewMode]
  );

  const consumePendingNewCityOpts = useCallback(() => {
    const opts = pendingNewCityOptsRef.current;
    pendingNewCityOptsRef.current = null;
    return opts;
  }, []);

  const finishLaunchTunnel = useCallback(() => {
    pendingNewCityOptsRef.current = null;
    setLaunchTunnelActive(false);
    setLaunchGameReady(false);
  }, []);

  const handlePreviewCovered = useCallback(() => {
    setPreviewCovered(true);
    previewHoldTimerRef.current = window.setTimeout(() => {
      previewHoldTimerRef.current = null;
      setPreviewReady(true);
    }, 140);
  }, []);

  const finishPreviewTunnel = useCallback(() => {
    if (previewHoldTimerRef.current !== null) {
      window.clearTimeout(previewHoldTimerRef.current);
      previewHoldTimerRef.current = null;
    }
    setTunnelPreviewMode('none');
    setPreviewCovered(false);
    setPreviewReady(false);
  }, []);

  return {
    tunnelPreviewMode,
    setTunnelPreviewMode,
    previewCovered,
    previewReady,
    launchTunnelActive,
    launchGameReady,
    startIsolatedTunnelPreview,
    handleLaunchNewCityWithTransition,
    consumePendingNewCityOpts,
    finishLaunchTunnel,
    handlePreviewCovered,
    finishPreviewTunnel,
  };
}
