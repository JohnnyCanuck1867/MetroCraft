import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEPOT_SPECS,
  GameState,
  RouteServiceType,
  TransitMode,
  TransitRoute,
} from '../../types/game';
import {
  computeRouteMetrics,
  getConnectedDepotsForRoute,
  isRouteClosedLoop,
} from '../../engine/pathfinding';
import {
  compareRoutesByNumber,
  getDefaultColorForRoute,
  isAnyDefaultRouteColor,
} from '../../utils/format';
import {
  FleetPeriod,
  getDepotModelAvailability,
  getRouteAllocations,
  getSortedVehicleSpecsForMode,
} from '../../engine/fleetMix';
import {
  RouteDraft,
  buildDraftFromRoute,
  serializeDraft,
} from './routes/routeDraft';
import { RouteListSection } from './routes/RouteListSection';
import { RouteInspector } from './routes/RouteInspector';

interface RoutesPanelProps {
  gameState: GameState;
  hudPulse?: number;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  onSelectRoute: (routeId: string | null) => void;
  onStartDrawRoute: (mode: TransitMode) => void;
  onStartBranchRoute: (trunkId: string, keepStart: boolean) => void;
  onCopyAsExpress: (routeId: string) => void;
  onCopyAsOvernight: (routeId: string) => void;
  onToggleShowStops: (routeId: string) => void;
  onStartPlaceStops: (routeId: string) => void;
  onUpdateRoute: (
    routeId: string,
    patch: Partial<TransitRoute>,
    opts?: { notifySave?: boolean }
  ) => void;
  onRegenerateStops: (routeId: string) => void;
  onSetRouteAllocation: (
    routeId: string,
    depotId: string,
    specId: string,
    period: FleetPeriod,
    nextQty: number
  ) => void;
  onDispatchFleet: (routeId: string, qty?: number, specId?: string) => void;
  onReturnFleet: (routeId: string, specId?: string, qty?: number) => void;
  onDeleteRoute: (routeId: string) => void;
  onLocateTile: (x: number, y: number) => void;
  onOpenScheduleOverview?: () => void;
  onReopenMandatedRoute?: (routeId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  closePromptToken?: number;
  onExitDrawer?: () => void;
}

export const RoutesPanel: React.FC<RoutesPanelProps> = ({
  gameState,
  hudPulse,
  selectedRouteId,
  highlightRouteStopsId,
  onSelectRoute,
  onStartDrawRoute,
  onStartBranchRoute,
  onCopyAsExpress,
  onCopyAsOvernight,
  onToggleShowStops,
  onStartPlaceStops,
  onUpdateRoute,
  onRegenerateStops,
  onDeleteRoute,
  onLocateTile,
  onOpenScheduleOverview,
  onReopenMandatedRoute,
  onDirtyChange,
  closePromptToken = 0,
  onExitDrawer,
}) => {
  void hudPulse;
  const [branchModePicker, setBranchModePicker] = useState(false);

  const selectedRoute =
    gameState.routes.find((r) => r.id === selectedRouteId) || null;

  const [draft, setDraft] = useState<RouteDraft | null>(() =>
    selectedRoute ? buildDraftFromRoute(gameState, selectedRoute) : null
  );
  const [savedSnapshotStr, setSavedSnapshotStr] = useState<string>(() =>
    selectedRoute ? serializeDraft(buildDraftFromRoute(gameState, selectedRoute)) : ''
  );
  const [savedNonZeroPairs, setSavedNonZeroPairs] = useState<Set<string>>(() => {
    if (!selectedRoute) return new Set();
    const s = new Set<string>();
    for (const a of getRouteAllocations(gameState, selectedRoute)) {
      if (a.peak > 0 || a.offPeak > 0) s.add(`${a.depotId}::${a.specId}`);
    }
    return s;
  });
  const [driverByPair, setDriverByPair] = useState<Record<string, 'peak' | 'offPeak'>>({});
  const [unlinkedPairs, setUnlinkedPairs] = useState<Set<string>>(new Set());
  const [pendingSwitchRouteId, setPendingSwitchRouteId] = useState<string | null>(null);
  const [pendingExitConfirm, setPendingExitConfirm] = useState<boolean>(false);

  const prevSelectedRouteIdRef = useRef<string | null>(selectedRouteId);
  const prevCloseTokenRef = useRef<number>(closePromptToken);

  const syncSavedBaselineFromRoute = (route: TransitRoute | null) => {
    if (!route) {
      setDraft(null);
      setSavedSnapshotStr('');
      setSavedNonZeroPairs(new Set());
      setDriverByPair({});
      setUnlinkedPairs(new Set());
      setPendingSwitchRouteId(null);
      setPendingExitConfirm(false);
      return;
    }
    const fresh = buildDraftFromRoute(gameState, route);
    const nz = new Set<string>();
    for (const a of fresh.fleetAllocations) {
      if (a.peak > 0 || a.offPeak > 0) nz.add(`${a.depotId}::${a.specId}`);
    }
    setDraft(fresh);
    setSavedSnapshotStr(serializeDraft(fresh));
    setSavedNonZeroPairs(nz);
    setDriverByPair({});
    setUnlinkedPairs(new Set());
    setPendingSwitchRouteId(null);
    setPendingExitConfirm(false);
  };

  useEffect(() => {
    if (prevSelectedRouteIdRef.current !== selectedRouteId) {
      prevSelectedRouteIdRef.current = selectedRouteId;
      syncSavedBaselineFromRoute(selectedRoute);
    } else if (selectedRoute && !draft) {
      syncSavedBaselineFromRoute(selectedRoute);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRouteId, Boolean(selectedRoute)]);

  const currentSavedStr = selectedRoute
    ? serializeDraft(buildDraftFromRoute(gameState, selectedRoute))
    : '';
  const isDirty = Boolean(
    selectedRoute && draft && serializeDraft(draft) !== savedSnapshotStr
  );

  useEffect(() => {
    if (!isDirty && selectedRoute && currentSavedStr !== savedSnapshotStr) {
      syncSavedBaselineFromRoute(selectedRoute);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSavedStr, isDirty]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (closePromptToken !== prevCloseTokenRef.current) {
      prevCloseTokenRef.current = closePromptToken;
      if (isDirty) {
        setPendingExitConfirm(true);
      }
    }
  }, [closePromptToken, isDirty]);

  // Organize routes into trunks + child branches sorted numerically by route number
  const organizedRoutes = useMemo(() => {
    const trunks = gameState.routes
      .filter((r) => !r.parentId)
      .sort(compareRoutesByNumber);
    const branchesByParent = new Map<string, TransitRoute[]>();
    for (const r of gameState.routes) {
      if (r.parentId) {
        if (!branchesByParent.has(r.parentId)) branchesByParent.set(r.parentId, []);
        branchesByParent.get(r.parentId)!.push(r);
      }
    }
    return { trunks, branchesByParent };
  }, [gameState.routes]);

  const draftRoute: TransitRoute | null =
    selectedRoute && draft
      ? {
          ...selectedRoute,
          num: draft.num,
          name: draft.name,
          color: draft.color,
          peakHeadway: draft.peakHeadway,
          offPeakHeadway: draft.offPeakHeadway,
          nightHeadway: draft.nightHeadway,
          divisionId: draft.divisionId,
          serviceType: draft.serviceType,
          atc: draft.atc,
          fleetAllocations: draft.fleetAllocations,
        }
      : selectedRoute;

  const previewGameState: GameState =
    draftRoute && isDirty
      ? {
          ...gameState,
          routes: gameState.routes.map((r) =>
            r.id === draftRoute.id ? draftRoute : r
          ),
        }
      : gameState;

  const metrics = draftRoute
    ? computeRouteMetrics(previewGameState, draftRoute)
    : null;

  const loopCheck = draftRoute
    ? isRouteClosedLoop(previewGameState, draftRoute.path, draftRoute.mode)
    : null;

  const compatibleDepots = draftRoute
    ? gameState.depots.filter(
        (d) => DEPOT_SPECS[d.specId]?.category === draftRoute.mode
      )
    : [];

  const connectedRailDepotIds =
    draftRoute && draftRoute.mode !== 'bus'
      ? new Set(getConnectedDepotsForRoute(previewGameState, draftRoute).map((d) => d.id))
      : new Set<string>();

  const isRailRoute = Boolean(draftRoute && draftRoute.mode !== 'bus');
  const selectedDepotConnected =
    !isRailRoute ||
    Boolean(draftRoute?.divisionId && connectedRailDepotIds.has(draftRoute.divisionId));

  const sortedVehicles = draftRoute
    ? getSortedVehicleSpecsForMode(draftRoute.mode)
    : [];

  const selectedDepot = draftRoute?.divisionId
    ? gameState.depots.find((d) => d.id === draftRoute.divisionId) || null
    : null;

  const commitDraftChanges = () => {
    if (!selectedRoute || !draft) return;
    onUpdateRoute(
      selectedRoute.id,
      {
        num: draft.num,
        name: draft.name,
        color: draft.color,
        peakHeadway: draft.peakHeadway,
        offPeakHeadway: draft.offPeakHeadway,
        nightHeadway: draft.nightHeadway,
        divisionId: draft.divisionId,
        serviceType: draft.serviceType,
        atc: draft.atc,
        fleetAllocations: draft.fleetAllocations.map((a) => ({ ...a })),
      },
      { notifySave: true }
    );
    const savedStr = serializeDraft(draft);
    const nextNz = new Set<string>();
    for (const a of draft.fleetAllocations) {
      if (a.peak > 0 || a.offPeak > 0) nextNz.add(`${a.depotId}::${a.specId}`);
    }
    setSavedSnapshotStr(savedStr);
    setSavedNonZeroPairs(nextNz);
    setDriverByPair({});
    setUnlinkedPairs(new Set());
  };

  const handleRevertDraft = () => {
    if (!selectedRoute) return;
    syncSavedBaselineFromRoute(selectedRoute);
  };

  const handleDiscardAndExit = () => {
    handleRevertDraft();
    if (pendingSwitchRouteId) {
      const targetId = pendingSwitchRouteId;
      setPendingSwitchRouteId(null);
      setBranchModePicker(false);
      onSelectRoute(targetId);
    } else if (pendingExitConfirm && onExitDrawer) {
      setPendingExitConfirm(false);
      onExitDrawer();
    } else {
      onSelectRoute(null);
    }
  };

  const handleDraftAllocationChange = (
    depotId: string,
    specId: string,
    period: FleetPeriod,
    nextQty: number
  ) => {
    if (!draft || !draftRoute) return;
    const requested = Math.max(0, Math.floor(Number.isFinite(nextQty) ? nextQty : 0));
    if (requested > 0 && (draftRoute.paused || !loopCheck?.closed)) return;

    const currentAllocs = draft.fleetAllocations.map((a) => ({ ...a }));
    let entry = currentAllocs.find((a) => a.depotId === depotId && a.specId === specId);
    const availInfo = getDepotModelAvailability(previewGameState, depotId, specId);

    const otherPeakUsed = Math.max(0, availInfo.peakUsed - (entry?.peak || 0));
    const otherOffPeakUsed = Math.max(0, availInfo.offPeakUsed - (entry?.offPeak || 0));
    const otherNightUsed = Math.max(0, availInfo.nightUsed - (entry?.night || 0));

    const maxPeak = Math.max(0, availInfo.owned - otherPeakUsed);
    const maxOffPeak = Math.max(0, availInfo.owned - otherOffPeakUsed);
    const maxNight = Math.max(0, availInfo.owned - otherNightUsed);
    const maxPeriod =
      period === 'peak' ? maxPeak : period === 'offPeak' ? maxOffPeak : maxNight;

    const clamped = Math.min(requested, maxPeriod);

    if (!entry && clamped > 0) {
      entry = { depotId, specId, peak: 0, offPeak: 0, night: 0 };
      currentAllocs.push(entry);
    }
    if (!entry) return;

    const pairKey = `${depotId}::${specId}`;
    const isDaytimeSplit =
      draft.serviceType !== 'Night' && (period === 'peak' || period === 'offPeak');

    if (isDaytimeSplit) {
      const wasSavedZero = !savedNonZeroPairs.has(pairKey);
      const isLinked = wasSavedZero && !unlinkedPairs.has(pairKey);
      const otherPeriod: 'peak' | 'offPeak' = period === 'peak' ? 'offPeak' : 'peak';
      const maxOther = otherPeriod === 'peak' ? maxPeak : maxOffPeak;

      if (isLinked) {
        const existingDriver = driverByPair[pairKey];
        if (!existingDriver) {
          setDriverByPair((prev) => ({ ...prev, [pairKey]: period }));
          entry[period] = clamped;
          entry[otherPeriod] = Math.min(clamped, maxOther);
        } else if (existingDriver === period) {
          entry[period] = clamped;
          entry[otherPeriod] = Math.min(clamped, maxOther);
        } else {
          setUnlinkedPairs((prev) => {
            const next = new Set(prev);
            next.add(pairKey);
            return next;
          });
          entry[period] = clamped;
        }
      } else {
        entry[period] = clamped;
      }
    } else {
      entry[period] = clamped;
    }

    const cleaned = currentAllocs.filter(
      (a) => a.peak > 0 || a.offPeak > 0 || a.night > 0
    );
    setDraft({
      ...draft,
      fleetAllocations: cleaned,
    });
  };

  const handleDraftServiceTypeChange = (nextSvc: RouteServiceType) => {
    if (!draft || !draftRoute || draft.serviceType === nextSvc) return;
    const prevSvc = draft.serviceType;
    let nextColor = draft.color;
    if (
      draftRoute.mode === 'bus' ||
      draftRoute.mode === 'streetcar' ||
      draftRoute.mode === 'subway'
    ) {
      const prevDef = getDefaultColorForRoute(gameState.settings, draftRoute.mode, prevSvc);
      if (
        nextColor.toLowerCase() === prevDef.toLowerCase() ||
        isAnyDefaultRouteColor(nextColor, gameState.settings)
      ) {
        nextColor = getDefaultColorForRoute(gameState.settings, draftRoute.mode, nextSvc);
      }
    }

    let nextAllocs = draft.fleetAllocations.map((a) => ({ ...a }));
    if (nextSvc === 'Night' && prevSvc !== 'Night') {
      nextAllocs = nextAllocs
        .map((a) => {
          const targetQty = Math.max(a.offPeak || 0, a.peak || 0);
          const avail = getDepotModelAvailability(previewGameState, a.depotId, a.specId);
          const otherUsed = Math.max(0, avail.nightUsed - (a.night || 0));
          const maxAllowed = Math.max(0, avail.owned - otherUsed);
          return {
            depotId: a.depotId,
            specId: a.specId,
            peak: 0,
            offPeak: 0,
            night: Math.min(targetQty, maxAllowed),
          };
        })
        .filter((a) => a.night > 0);
    } else if (nextSvc !== 'Night' && prevSvc === 'Night') {
      nextAllocs = nextAllocs
        .map((a) => {
          const targetQty = a.night || 0;
          const avail = getDepotModelAvailability(previewGameState, a.depotId, a.specId);
          const peakOther = Math.max(0, avail.peakUsed - (a.peak || 0));
          const offPeakOther = Math.max(0, avail.offPeakUsed - (a.offPeak || 0));
          return {
            depotId: a.depotId,
            specId: a.specId,
            peak: Math.min(targetQty, Math.max(0, avail.owned - peakOther)),
            offPeak: Math.min(targetQty, Math.max(0, avail.owned - offPeakOther)),
            night: 0,
          };
        })
        .filter((a) => a.peak > 0 || a.offPeak > 0);
    }

    setDraft({
      ...draft,
      serviceType: nextSvc,
      color: nextColor,
      fleetAllocations: nextAllocs,
    });
  };

  const handleRequestSelectRoute = (targetId: string) => {
    if (targetId === selectedRouteId) return;
    if (isDirty) {
      setPendingSwitchRouteId(targetId);
      setPendingExitConfirm(false);
      return;
    }
    onSelectRoute(targetId);
    setBranchModePicker(false);
  };

  return (
    <div className="space-y-4">
      <RouteListSection
        gameState={gameState}
        previewGameState={previewGameState}
        selectedRouteId={selectedRouteId}
        draftRoute={draftRoute}
        trunks={organizedRoutes.trunks}
        branchesByParent={organizedRoutes.branchesByParent}
        onStartDrawRoute={onStartDrawRoute}
        onRequestSelectRoute={handleRequestSelectRoute}
      />

      {selectedRoute && draft && draftRoute && metrics && loopCheck && (
        <RouteInspector
          gameState={gameState}
          previewGameState={previewGameState}
          selectedRoute={selectedRoute}
          draft={draft}
          draftRoute={draftRoute}
          metrics={metrics}
          loopCheck={loopCheck}
          isDirty={isDirty}
          highlightRouteStopsId={highlightRouteStopsId}
          compatibleDepots={compatibleDepots}
          connectedRailDepotIds={connectedRailDepotIds}
          selectedDepotConnected={selectedDepotConnected}
          sortedVehicles={sortedVehicles}
          selectedDepot={selectedDepot}
          savedNonZeroPairs={savedNonZeroPairs}
          driverByPair={driverByPair}
          unlinkedPairs={unlinkedPairs}
          pendingSwitchRouteId={pendingSwitchRouteId}
          pendingExitConfirm={pendingExitConfirm}
          branchModePicker={branchModePicker}
          onSetBranchModePicker={setBranchModePicker}
          onUpdateDraft={(patch) => setDraft({ ...draft, ...patch })}
          onAllocationChange={handleDraftAllocationChange}
          onClearAllFleet={() => {
            setDraft({ ...draft, fleetAllocations: [] });
            setDriverByPair({});
            setUnlinkedPairs(new Set());
          }}
          onServiceTypeChange={handleDraftServiceTypeChange}
          onCommitDraft={commitDraftChanges}
          onRevertDraft={handleRevertDraft}
          onDiscardAndExit={handleDiscardAndExit}
          onConfirmSaveAndContinue={() => {
            const switchTarget = pendingSwitchRouteId;
            const closingDrawer = pendingExitConfirm;
            commitDraftChanges();
            setPendingSwitchRouteId(null);
            setPendingExitConfirm(false);
            if (switchTarget) {
              onSelectRoute(switchTarget);
              setBranchModePicker(false);
            } else if (closingDrawer && onExitDrawer) {
              onExitDrawer();
            }
          }}
          onCancelPendingConfirm={() => {
            setPendingSwitchRouteId(null);
            setPendingExitConfirm(false);
          }}
          onExitWithoutSaving={() => {
            handleRevertDraft();
            if (onExitDrawer) onExitDrawer();
            else onSelectRoute(null);
          }}
          onStartBranchRoute={onStartBranchRoute}
          onCopyAsExpress={onCopyAsExpress}
          onCopyAsOvernight={onCopyAsOvernight}
          onToggleShowStops={onToggleShowStops}
          onStartPlaceStops={onStartPlaceStops}
          onRegenerateStops={onRegenerateStops}
          onDeleteRoute={onDeleteRoute}
          onLocateTile={onLocateTile}
          onOpenScheduleOverview={onOpenScheduleOverview}
          onReopenMandatedRoute={onReopenMandatedRoute}
        />
      )}
    </div>
  );
};
