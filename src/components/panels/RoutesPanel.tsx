import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEPOT_SPECS,
  GameState,
  ROUTE_PALETTE,
  RouteFleetAllocation,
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
  formatDistanceKm,
  formatServiceHeadway,
  formatSpacingM,
  getDefaultColorForRoute,
  getServiceHeadwayColorClass,
  isAnyDefaultRouteColor,
} from '../../utils/format';
import { ensureRouteSchedule, formatHourClock } from '../../engine/schedule';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  GitBranch,
  Link2,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { CompactStepper } from '../CompactStepper';
import { RidershipChart } from '../RidershipChart';
import {
  FleetPeriod,
  checkVehicleCompatibilityForRoute,
  getDepotModelAvailability,
  getEffectiveRouteFleetProfile,
  getRouteAllocations,
  getRouteModelTotalAcrossDepots,
  getSortedVehicleSpecsForMode,
} from '../../engine/fleetMix';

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
  onDirtyChange?: (dirty: boolean) => void;
  closePromptToken?: number;
  onExitDrawer?: () => void;
}

interface RouteDraft {
  num: string;
  name: string;
  color: string;
  peakHeadway: number;
  offPeakHeadway: number;
  nightHeadway: number;
  divisionId: string | null;
  serviceType: RouteServiceType;
  atc: boolean;
  fleetAllocations: RouteFleetAllocation[];
}

const MODE_LABELS: { mode: TransitMode; label: string }[] = [
  { mode: 'bus', label: '+ Bus' },
  { mode: 'streetcar', label: '+ Streetcar' },
  { mode: 'lrt', label: '+ LRT' },
  { mode: 'subway', label: '+ Subway' },
];

function formatDurationHMM(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return `${hours}:${String(mins).padStart(2, '0')}`;
}

function buildDraftFromRoute(gameState: GameState, route: TransitRoute): RouteDraft {
  const normalizedAllocs = getRouteAllocations(gameState, route)
    .map((a) => ({
      depotId: a.depotId,
      specId: a.specId,
      peak: Math.max(0, Math.floor(a.peak || 0)),
      offPeak: Math.max(0, Math.floor(a.offPeak || 0)),
      night: Math.max(0, Math.floor(a.night || 0)),
    }))
    .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0)
    .sort((a, b) =>
      `${a.depotId}::${a.specId}`.localeCompare(`${b.depotId}::${b.specId}`)
    );

  return {
    num: route.num,
    name: route.name,
    color: route.color,
    peakHeadway: route.peakHeadway,
    offPeakHeadway: route.offPeakHeadway,
    nightHeadway: route.nightHeadway ?? gameState.defaultNightHeadway ?? 30,
    divisionId: route.divisionId || null,
    serviceType: route.serviceType || 'Local',
    atc: Boolean(route.atc),
    fleetAllocations: normalizedAllocs,
  };
}

function serializeDraft(d: RouteDraft | null): string {
  if (!d) return '';
  const sorted = [...d.fleetAllocations]
    .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0)
    .sort((a, b) =>
      `${a.depotId}::${a.specId}`.localeCompare(`${b.depotId}::${b.specId}`)
    );
  return JSON.stringify({
    num: d.num,
    name: d.name,
    color: d.color.toLowerCase(),
    peakHeadway: d.peakHeadway,
    offPeakHeadway: d.offPeakHeadway,
    nightHeadway: d.nightHeadway,
    divisionId: d.divisionId || null,
    serviceType: d.serviceType,
    atc: d.atc,
    fleetAllocations: sorted,
  });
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

  // Reset staged draft when switching to a different route
  useEffect(() => {
    if (prevSelectedRouteIdRef.current !== selectedRouteId) {
      prevSelectedRouteIdRef.current = selectedRouteId;
      syncSavedBaselineFromRoute(selectedRoute);
    } else if (selectedRoute && !draft) {
      syncSavedBaselineFromRoute(selectedRoute);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRouteId, Boolean(selectedRoute)]);

  // Keep draft baseline synced when clean & external schedule modal changes headways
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

  // Organize routes into trunks + child branches
  const organizedRoutes = useMemo(() => {
    const trunks = gameState.routes.filter((r) => !r.parentId);
    const branchesByParent = new Map<string, TransitRoute[]>();
    for (const r of gameState.routes) {
      if (r.parentId) {
        if (!branchesByParent.has(r.parentId)) branchesByParent.set(r.parentId, []);
        branchesByParent.get(r.parentId)!.push(r);
      }
    }
    return { trunks, branchesByParent };
  }, [gameState.routes]);

  // Build live preview route + previewGameState so headways, avg cap, and depot availability update instantaneously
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

  const peakProfile = draftRoute
    ? getEffectiveRouteFleetProfile(previewGameState, draftRoute, 'peak')
    : null;

  const offPeakProfile = draftRoute
    ? getEffectiveRouteFleetProfile(previewGameState, draftRoute, 'offPeak')
    : null;

  const nightProfile = draftRoute
    ? getEffectiveRouteFleetProfile(previewGameState, draftRoute, 'night')
    : null;

  const contributingDepots = (() => {
    if (!draftRoute) return [];
    const allocs = getRouteAllocations(previewGameState, draftRoute);
    const byDepot = new Map<
      string,
      { depotId: string; depotName: string; peak: number; offPeak: number; night: number }
    >();
    for (const a of allocs) {
      if (a.peak + a.offPeak + a.night <= 0) continue;
      const dep = gameState.depots.find((d) => d.id === a.depotId);
      const prev = byDepot.get(a.depotId);
      if (prev) {
        prev.peak += a.peak;
        prev.offPeak += a.offPeak;
        prev.night += a.night;
      } else {
        byDepot.set(a.depotId, {
          depotId: a.depotId,
          depotName: dep?.name || 'Depot',
          peak: a.peak,
          offPeak: a.offPeak,
          night: a.night,
        });
      }
    }
    return Array.from(byDepot.values());
  })();

  const isNightRoute = draftRoute?.serviceType === 'Night';
  const totalAnyAssigned = draftRoute
    ? getRouteAllocations(previewGameState, draftRoute).reduce(
        (s, a) => s + a.peak + a.offPeak + a.night,
        0
      )
    : 0;

  const units = gameState.settings?.units || 'metric';
  const activePolicyMin =
    draftRoute?.serviceType === 'Express'
      ? gameState.expressMinStopSpacingM ?? 700
      : gameState.minStopSpacingM ?? 400;
  const activePolicyMax =
    draftRoute?.serviceType === 'Express'
      ? gameState.expressMaxStopSpacingM ?? 1600
      : gameState.maxStopSpacingM ?? 765;
  const defaultModalityColor = draftRoute
    ? getDefaultColorForRoute(
        gameState.settings,
        draftRoute.mode,
        draftRoute.serviceType || 'Local'
      )
    : '#dc2626';

  const nightTargetHw = draftRoute
    ? draftRoute.nightHeadway ?? gameState.defaultNightHeadway ?? 30
    : 30;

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
    if (requested > 0 && !loopCheck?.closed) return;

    const currentAllocs = draft.fleetAllocations.map((a) => ({ ...a }));
    let entry = currentAllocs.find((a) => a.depotId === depotId && a.specId === specId);
    const currQty = entry ? entry[period] : 0;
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
          // User adjusted opposite time block -> auto-unlink cleanly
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
      {/* Create New Corridor Row */}
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Draw New Corridor
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {MODE_LABELS.map(({ mode, label }) => (
            <button
              key={mode}
              type="button"
              onClick={() => onStartDrawRoute(mode)}
              className="min-h-[40px] px-2.5 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-xs font-extrabold text-sky-200 flex items-center justify-center gap-1 transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{label.replace('+ ', '')}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Trunk & Branch List */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span>Active Routes ({gameState.routes.length})</span>
        </div>

        {gameState.routes.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-xs text-slate-400 text-center">
            No transit routes built yet. Tap a mode above to trace your first corridor on the map.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
            {organizedRoutes.trunks.map((trunk) => {
              const branches = organizedRoutes.branchesByParent.get(trunk.id) || [];
              return (
                <div key={trunk.id} className="space-y-1">
                  {[trunk, ...branches].map((route) => {
                    const isBranch = Boolean(route.parentId);
                    const isSelected = route.id === selectedRouteId;
                    const displayRoute =
                      isSelected && draftRoute ? draftRoute : route;
                    const allocs = getRouteAllocations(
                      isSelected ? previewGameState : gameState,
                      displayRoute
                    );
                    const peakN = allocs.reduce((s, a) => s + a.peak, 0);
                    const offPeakN = allocs.reduce((s, a) => s + a.offPeak, 0);
                    const nightN = allocs.reduce((s, a) => s + a.night, 0);
                    const distinctModels = new Set(
                      allocs
                        .filter((a) => a.peak + a.offPeak + a.night > 0)
                        .map((a) => a.specId)
                    ).size;
                    const fleetLabel =
                      displayRoute.serviceType === 'Night'
                        ? `${nightN}N`
                        : peakN === offPeakN
                        ? `${peakN} veh`
                        : `${peakN}P|${offPeakN}OP`;
                    const routeLoop = isRouteClosedLoop(
                      gameState,
                      route.path,
                      route.mode
                    );
                    const rowDailyRev =
                      route.lastDailyRev ??
                      ((route.dailyRevToday ?? 0) > 0
                        ? route.dailyRevToday!
                        : (route.lastHourlyRev || 0) * 16);
                    return (
                      <button
                        key={route.id}
                        type="button"
                        onClick={() => handleRequestSelectRoute(route.id)}
                        className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          isBranch ? 'ml-3 w-[calc(100%-0.75rem)]' : ''
                        } ${
                          isSelected
                            ? 'bg-slate-800 border-sky-500 text-white'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="px-2 py-0.5 rounded text-[11px] font-mono font-black text-white shrink-0"
                            style={{ backgroundColor: displayRoute.color }}
                          >
                            {displayRoute.num}
                            {route.branchLetter}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {displayRoute.name}
                              {!routeLoop.closed ? ' · Open' : ''}
                            </div>
                            <div className="text-[10px] text-slate-400 uppercase font-semibold truncate">
                              {route.mode}
                              {displayRoute.serviceType === 'Express'
                                ? ' · Express'
                                : displayRoute.serviceType === 'Night'
                                ? ' · Overnight'
                                : ''}{' '}
                              · {fleetLabel}
                              {distinctModels > 1 ? ' (Mixed)' : ''} ·{' '}
                              {(route.lastHourlyRiders || 0).toLocaleString()} pax/hr ·{' '}
                              <span className="text-emerald-400">
                                ${Math.round(rowDailyRev).toLocaleString()}/d
                              </span>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Route Inspector */}
      {selectedRoute && draft && draftRoute && metrics && (
        <div
          className={`p-3 rounded-xl bg-slate-950/85 border space-y-3 ${
            isDirty ? 'border-amber-500/65' : 'border-slate-700/80'
          }`}
        >
          {/* Unsaved Switch / Exit Confirmation Banner */}
          {(pendingSwitchRouteId || pendingExitConfirm) && isDirty && (
            <div className="p-2.5 rounded-lg bg-amber-950/80 border border-amber-500/60 space-y-2">
              <div className="text-[11px] font-bold text-amber-200">
                Save changes to Route #{draft.num}
                {selectedRoute.branchLetter} before{' '}
                {pendingSwitchRouteId ? 'switching routes' : 'closing'}?
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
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
                  className="min-h-[30px] px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save &amp; Continue</span>
                </button>
                <button
                  type="button"
                  onClick={handleDiscardAndExit}
                  className="min-h-[30px] px-2.5 rounded-md bg-rose-900/80 hover:bg-rose-800 border border-rose-500/40 text-[11px] font-bold text-rose-100"
                >
                  Exit Without Saving
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSwitchRouteId(null);
                    setPendingExitConfirm(false);
                  }}
                  className="min-h-[30px] px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Header Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <input
                type="text"
                value={draft.num}
                maxLength={5}
                onChange={(e) => setDraft({ ...draft, num: e.target.value })}
                aria-label="Route Number"
                className="w-14 min-h-[34px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono font-black text-white text-center"
              />
              <input
                type="text"
                value={draft.name}
                maxLength={34}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                aria-label="Route Name"
                className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
              />
            </div>

            {selectedRoute.path.length > 0 && (
              <button
                type="button"
                onClick={() => onLocateTile(selectedRoute.path[0].x, selectedRoute.path[0].y)}
                className="min-w-[34px] min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 flex items-center justify-center shrink-0"
                title="Locate Route on Map"
              >
                <MapPin className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Metrics Strip */}
          {(() => {
            const estDailyRev =
              selectedRoute.lastDailyRev ??
              ((selectedRoute.dailyRevToday ?? 0) > 0
                ? selectedRoute.dailyRevToday!
                : (selectedRoute.lastHourlyRev || 0) * 16);
            return (
              <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
                <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Length</div>
                  <div className="text-[11px] font-mono font-bold text-white">
                    {formatDistanceKm(metrics.oneWayKm, units)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Round trip</div>
                  <div className="text-[11px] font-mono font-bold text-white">
                    {formatDurationHMM(metrics.roundTripMin)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">
                    {isNightRoute ? 'Req Night' : 'Req P|OP'}
                  </div>
                  <div className="text-[11px] font-mono font-bold text-amber-300">
                    {isNightRoute
                      ? metrics.reqNight
                      : `${metrics.reqPeak}|${metrics.reqOffPeak}`}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Load</div>
                  <div className="text-[11px] font-mono font-bold text-emerald-300">
                    {selectedRoute.lastLoadFactor || 0}%
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[9.5px] text-slate-400">Est. Rev/d</div>
                  <div className="text-[11px] font-mono font-bold text-emerald-400">
                    ${Math.round(estDailyRev).toLocaleString()}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Interactive 24-Hour Route Ridership Curve */}
          <RidershipChart
            today={selectedRoute.hourlyPaxToday || []}
            yesterday={selectedRoute.hourlyPaxYesterday || []}
            serviceDayStartHour={gameState.serviceDayStartHour ?? 5.5}
            currentHour={gameState.hour}
            clockFormat={gameState.settings?.clockFormat}
            title={`24h Route Ridership (${(
              selectedRoute.lastDailyPax ?? Math.round(selectedRoute.dailyPaxToday || 0)
            ).toLocaleString()} pax/d)`}
            accentColor={draft.color}
            height={94}
          />

          {/* Color Swatches + Custom Color Picker + Modality Default */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Route Color
              </span>
              {draft.color.toLowerCase() !== defaultModalityColor.toLowerCase() && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, color: defaultModalityColor })}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 flex items-center gap-1"
                  title="Reset to modality default colour"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Use Default</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {ROUTE_PALETTE.slice(0, 10).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setDraft({ ...draft, color: col })}
                  className={`w-6 h-6 rounded-md border ${
                    draft.color === col ? 'border-white scale-110' : 'border-white/20'
                  }`}
                  style={{ backgroundColor: col }}
                  aria-label={`Color ${col}`}
                />
              ))}
              <input
                type="color"
                value={draft.color}
                onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                className="w-7 h-6 rounded bg-transparent border border-slate-600 cursor-pointer"
                title="Custom Color Wheel"
              />
            </div>
          </div>

          {/* Target Headways (calculates Req Fleet) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Target Headways
              </span>
              {onOpenScheduleOverview && (
                <button
                  type="button"
                  onClick={onOpenScheduleOverview}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1"
                >
                  <CalendarClock className="w-3 h-3" />
                  <span>Schedule (Wk/Sat/Sun)</span>
                </button>
              )}
            </div>
            {isNightRoute ? (
              (() => {
                const sched = ensureRouteSchedule(draftRoute, gameState).weekday;
                const clockFmt = gameState.settings?.clockFormat || '24h';
                const winLabel = `${formatHourClock(
                  sched.nightStartHour ?? gameState.serviceDayEndHour ?? 1.5,
                  clockFmt
                )}–${formatHourClock(
                  sched.nightEndHour ?? gameState.serviceDayStartHour ?? 5.5,
                  clockFmt
                )}`;
                return (
                  <div>
                    <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                      <span>Overnight Target ({winLabel})</span>
                      <span className="font-mono text-indigo-300">{nightTargetHw} min</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={60}
                      step={5}
                      value={nightTargetHw}
                      onChange={(e) =>
                        setDraft({ ...draft, nightHeadway: Number(e.target.value) })
                      }
                      className="w-full accent-indigo-400"
                    />
                  </div>
                );
              })()
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                    <span>Peak Target</span>
                    <span className="font-mono text-sky-300">{draft.peakHeadway} min</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={30}
                    value={draft.peakHeadway}
                    onChange={(e) =>
                      setDraft({ ...draft, peakHeadway: Number(e.target.value) })
                    }
                    className="w-full accent-sky-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                    <span>Off-Peak Target</span>
                    <span className="font-mono text-sky-300">{draft.offPeakHeadway} min</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={60}
                    value={draft.offPeakHeadway}
                    onChange={(e) =>
                      setDraft({ ...draft, offPeakHeadway: Number(e.target.value) })
                    }
                    className="w-full accent-sky-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Fleet Assignment Table & Multi-Division Selector */}
          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Pull Out From Division / Yard
              </label>
              <select
                value={draft.divisionId || ''}
                onChange={(e) =>
                  setDraft({ ...draft, divisionId: e.target.value || null })
                }
                className="w-full min-h-[34px] px-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-white"
              >
                <option value="">-- Select Depot / Yard --</option>
                {compatibleDepots.map((d) => {
                  const depAvails = sortedVehicles.reduce(
                    (acc, v) => {
                      const av = getDepotModelAvailability(previewGameState, d.id, v.id);
                      acc.peak += av.peakAvail;
                      acc.offPeak += av.offPeakAvail;
                      acc.night += av.nightAvail;
                      return acc;
                    },
                    { peak: 0, offPeak: 0, night: 0 }
                  );
                  const connTag = isRailRoute
                    ? connectedRailDepotIds.has(d.id)
                      ? ' · Linked'
                      : ' · Isolated'
                    : '';
                  const avTag = isNightRoute
                    ? `${depAvails.night}N av`
                    : `${depAvails.peak}P|${depAvails.offPeak}OP av`;
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name} ({avTag}
                      {connTag})
                    </option>
                  );
                })}
              </select>

              {contributingDepots.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Divisions:
                  </span>
                  {contributingDepots.map((cd) => {
                    const activeDiv = cd.depotId === draft.divisionId;
                    const tag = isNightRoute
                      ? `${cd.night}N`
                      : `${cd.peak}P|${cd.offPeak}OP`;
                    return (
                      <button
                        key={cd.depotId}
                        type="button"
                        onClick={() => setDraft({ ...draft, divisionId: cd.depotId })}
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold transition ${
                          activeDiv
                            ? 'bg-sky-600/35 border border-sky-400/70 text-sky-200'
                            : 'bg-slate-950 border border-slate-700/80 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {cd.depotName}: {tag}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3-Column Assignment Table (or 2-Column for Night) */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/75 overflow-hidden">
              <table className="w-full table-fixed border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/80 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-1.5 pl-2 pr-1 text-left font-semibold" aria-label="Vehicle" />
                    {isNightRoute ? (
                      <th className="w-[108px] py-1.5 px-1 text-center font-bold text-indigo-300">
                        <div>Overnight</div>
                        <div className="text-[9px] font-mono font-normal text-slate-400 normal-case">
                          Tgt {nightTargetHw}m
                        </div>
                      </th>
                    ) : (
                      <>
                        <th className="w-[82px] py-1.5 px-1 text-center font-bold text-slate-200">
                          <div>Peak</div>
                          <div className="text-[9px] font-mono font-normal text-slate-400 normal-case">
                            Tgt {draft.peakHeadway}m
                          </div>
                        </th>
                        <th className="w-[82px] py-1.5 px-1 text-center font-bold text-slate-200">
                          <div>Off-Peak</div>
                          <div className="text-[9px] font-mono font-normal text-slate-400 normal-case">
                            Tgt {draft.offPeakHeadway}m
                          </div>
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {/* Row 2: Dynamic Service Headways */}
                  <tr className="border-b border-slate-800/90">
                    <td className="py-2 pl-2 pr-1 align-middle">
                      <div className="text-[11px] font-bold text-slate-200 leading-tight">
                        Service Headway
                      </div>
                      <div className="text-[9px] text-slate-400 leading-tight">
                        Actual spacing
                      </div>
                    </td>
                    {isNightRoute ? (
                      <td className="py-2 px-1 text-center align-middle tabular-nums">
                        <div
                          className={`font-mono text-[13px] font-extrabold leading-tight ${getServiceHeadwayColorClass(
                            metrics.nightServiceHeadwayMin,
                            nightTargetHw,
                            metrics.nightFleetCount,
                            metrics.reqNight
                          )}`}
                        >
                          {formatServiceHeadway(metrics.nightServiceHeadwayMin)}
                        </div>
                        <div className="text-[9px] font-mono text-slate-400 leading-tight">
                          {metrics.nightFleetCount}/{metrics.reqNight} veh
                        </div>
                      </td>
                    ) : (
                      <>
                        <td className="py-2 px-1 text-center align-middle tabular-nums">
                          <div
                            className={`font-mono text-[13px] font-extrabold leading-tight ${getServiceHeadwayColorClass(
                              metrics.peakServiceHeadwayMin,
                              draft.peakHeadway,
                              metrics.peakFleetCount,
                              metrics.reqPeak
                            )}`}
                          >
                            {formatServiceHeadway(metrics.peakServiceHeadwayMin)}
                          </div>
                          <div className="text-[9px] font-mono text-slate-400 leading-tight">
                            {metrics.peakFleetCount}/{metrics.reqPeak} veh
                          </div>
                        </td>
                        <td className="py-2 px-1 text-center align-middle tabular-nums">
                          <div
                            className={`font-mono text-[13px] font-extrabold leading-tight ${getServiceHeadwayColorClass(
                              metrics.offPeakServiceHeadwayMin,
                              draft.offPeakHeadway,
                              metrics.offPeakFleetCount,
                              metrics.reqOffPeak
                            )}`}
                          >
                            {formatServiceHeadway(metrics.offPeakServiceHeadwayMin)}
                          </div>
                          <div className="text-[9px] font-mono text-slate-400 leading-tight">
                            {metrics.offPeakFleetCount}/{metrics.reqOffPeak} veh
                          </div>
                        </td>
                      </>
                    )}
                  </tr>

                  {/* Subsequent Rows: Sorted Vehicle Models */}
                  {sortedVehicles.map((vSpec) => {
                    const compat = checkVehicleCompatibilityForRoute(
                      previewGameState,
                      draftRoute,
                      vSpec.id
                    );
                    const avail = selectedDepot
                      ? getDepotModelAvailability(previewGameState, selectedDepot.id, vSpec.id)
                      : null;

                    const allocs = getRouteAllocations(previewGameState, draftRoute);
                    const selectedEntry = selectedDepot
                      ? allocs.find(
                          (a) => a.depotId === selectedDepot.id && a.specId === vSpec.id
                        )
                      : undefined;

                    const depotPeak = selectedEntry?.peak || 0;
                    const depotOffPeak = selectedEntry?.offPeak || 0;
                    const depotNight = selectedEntry?.night || 0;

                    const totalPeak = getRouteModelTotalAcrossDepots(
                      previewGameState,
                      draftRoute,
                      vSpec.id,
                      'peak'
                    );
                    const totalOffPeak = getRouteModelTotalAcrossDepots(
                      previewGameState,
                      draftRoute,
                      vSpec.id,
                      'offPeak'
                    );
                    const totalNight = getRouteModelTotalAcrossDepots(
                      previewGameState,
                      draftRoute,
                      vSpec.id,
                      'night'
                    );

                    const maxPeak = avail ? depotPeak + avail.peakAvail : 0;
                    const maxOffPeak = avail ? depotOffPeak + avail.offPeakAvail : 0;
                    const maxNight = avail ? depotNight + avail.nightAvail : 0;

                    const canEditRow = Boolean(
                      selectedDepot &&
                        loopCheck?.closed &&
                        selectedDepotConnected &&
                        compat.compatible
                    );

                    const pairKey = selectedDepot ? `${selectedDepot.id}::${vSpec.id}` : '';
                    const isAllDayLinked = Boolean(
                      selectedDepot &&
                        !isNightRoute &&
                        !savedNonZeroPairs.has(pairKey) &&
                        !unlinkedPairs.has(pairKey) &&
                        driverByPair[pairKey] &&
                        (depotPeak > 0 || depotOffPeak > 0)
                    );

                    return (
                      <tr
                        key={vSpec.id}
                        className="border-b last:border-b-0 border-slate-800/70"
                      >
                        <td className="py-2 pl-2 pr-1 align-middle">
                          <div className="text-[11px] font-bold text-white leading-tight break-words">
                            {vSpec.shortName || vSpec.name}
                          </div>
                          <div className="text-[9.5px] text-slate-400 leading-tight tabular-nums mt-0.5">
                            {vSpec.cap} cap
                            {avail && (
                              <>
                                {' · '}
                                <span
                                  className={
                                    (isNightRoute
                                      ? avail.nightAvail
                                      : avail.peakAvail + avail.offPeakAvail) > 0
                                      ? 'text-emerald-400 font-semibold'
                                      : 'text-slate-500'
                                  }
                                >
                                  {isNightRoute
                                    ? `Av ${avail.nightAvail}`
                                    : `Av ${avail.peakAvail}|${avail.offPeakAvail}`}
                                </span>
                              </>
                            )}
                          </div>
                          {isAllDayLinked && (
                            <div className="inline-flex items-center gap-0.5 mt-0.5 text-[8.5px] font-bold uppercase tracking-wide text-sky-400">
                              <Link2 className="w-2.5 h-2.5" />
                              <span>All-day link</span>
                            </div>
                          )}
                          {!compat.compatible && (
                            <div
                              className="text-[9px] text-rose-400 leading-tight mt-0.5"
                              title={compat.reason}
                            >
                              Incompatible
                            </div>
                          )}
                        </td>

                        {isNightRoute ? (
                          <td className="py-1.5 px-1 text-center align-middle">
                            <div className="flex flex-col items-center gap-0.5">
                              <CompactStepper
                                value={depotNight}
                                min={0}
                                max={maxNight}
                                disabled={!canEditRow}
                                ariaLabel={`${vSpec.shortName || vSpec.name} Overnight`}
                                inputWidthClass="w-[26px]"
                                onChange={(next) => {
                                  if (!selectedDepot) return;
                                  handleDraftAllocationChange(
                                    selectedDepot.id,
                                    vSpec.id,
                                    'night',
                                    next
                                  );
                                }}
                              />
                              <div
                                className={`text-[9.5px] font-mono tabular-nums leading-tight ${
                                  totalNight > depotNight
                                    ? 'text-sky-300 font-bold'
                                    : 'text-slate-500'
                                }`}
                              >
                                All: {totalNight}
                              </div>
                            </div>
                          </td>
                        ) : (
                          <>
                            <td className="py-1.5 px-1 text-center align-middle">
                              <div className="flex flex-col items-center gap-0.5">
                                <CompactStepper
                                  value={depotPeak}
                                  min={0}
                                  max={maxPeak}
                                  disabled={!canEditRow}
                                  ariaLabel={`${vSpec.shortName || vSpec.name} Peak`}
                                  inputWidthClass="w-[26px]"
                                  onChange={(next) => {
                                    if (!selectedDepot) return;
                                    handleDraftAllocationChange(
                                      selectedDepot.id,
                                      vSpec.id,
                                      'peak',
                                      next
                                    );
                                  }}
                                />
                                <div
                                  className={`text-[9.5px] font-mono tabular-nums leading-tight ${
                                    totalPeak > depotPeak
                                      ? 'text-sky-300 font-bold'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  All: {totalPeak}
                                </div>
                              </div>
                            </td>

                            <td className="py-1.5 px-1 text-center align-middle">
                              <div className="flex flex-col items-center gap-0.5">
                                <CompactStepper
                                  value={depotOffPeak}
                                  min={0}
                                  max={maxOffPeak}
                                  disabled={!canEditRow}
                                  ariaLabel={`${vSpec.shortName || vSpec.name} Off-Peak`}
                                  inputWidthClass="w-[26px]"
                                  onChange={(next) => {
                                    if (!selectedDepot) return;
                                    handleDraftAllocationChange(
                                      selectedDepot.id,
                                      vSpec.id,
                                      'offPeak',
                                      next
                                    );
                                  }}
                                />
                                <div
                                  className={`text-[9.5px] font-mono tabular-nums leading-tight ${
                                    totalOffPeak > depotOffPeak
                                      ? 'text-sky-300 font-bold'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  All: {totalOffPeak}
                                </div>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer Capacity & Quick Clear */}
            <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
              <div className="font-mono tabular-nums">
                {isNightRoute ? (
                  nightProfile && nightProfile.count > 0 ? (
                    <span>
                      Avg Cap:{' '}
                      <strong className="text-sky-300">
                        {Math.round(nightProfile.avgCap)}
                      </strong>{' '}
                      pax
                    </span>
                  ) : (
                    <span>No vehicles assigned</span>
                  )
                ) : (peakProfile && peakProfile.count > 0) ||
                  (offPeakProfile && offPeakProfile.count > 0) ? (
                  <span>
                    Avg Cap:{' '}
                    <strong className="text-sky-300">
                      {peakProfile && peakProfile.count > 0
                        ? Math.round(peakProfile.avgCap)
                        : '—'}
                    </strong>
                    P |{' '}
                    <strong className="text-sky-300">
                      {offPeakProfile && offPeakProfile.count > 0
                        ? Math.round(offPeakProfile.avgCap)
                        : '—'}
                    </strong>
                    OP
                  </span>
                ) : (
                  <span>No vehicles assigned</span>
                )}
              </div>
              {totalAnyAssigned > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, fleetAllocations: [] });
                    setDriverByPair({});
                    setUnlinkedPairs(new Set());
                  }}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-900/60 border border-slate-700 text-[10px] font-bold text-slate-200 transition"
                >
                  Clear All
                </button>
              )}
            </div>

            {!loopCheck?.closed && (
              <div className="text-[11px] text-amber-300 font-semibold">
                {loopCheck?.reason}
              </div>
            )}
            {isRailRoute && connectedRailDepotIds.size === 0 && (
              <div className="p-2 rounded-lg bg-amber-950/75 border border-amber-500/45 text-[11px] text-amber-200 font-semibold flex items-start gap-2 leading-snug">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Warning: No rail depot is connected to this section of track. This route will not be able to enter service until trains can reach this area!
                </span>
              </div>
            )}
            {isRailRoute &&
              connectedRailDepotIds.size > 0 &&
              draft.divisionId &&
              !selectedDepotConnected && (
                <div className="p-2 rounded-lg bg-amber-950/75 border border-amber-500/45 text-[11px] text-amber-200 font-semibold flex items-start gap-2 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Selected yard cannot reach this isolated track section. Pick a Linked depot above or link tracks.
                  </span>
                </div>
              )}
          </div>

          {/* Service Pattern (Policy-Driven Stop Spacing) */}
          {(selectedRoute.mode === 'bus' || selectedRoute.mode === 'streetcar') && (
            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Service Pattern
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Policy spacing:{' '}
                    <strong className="font-mono text-sky-300">
                      {formatSpacingM(activePolicyMin, units)}–{formatSpacingM(activePolicyMax, units)}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRegenerateStops(selectedRoute.id)}
                  className="min-h-[30px] px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Regenerate Stops</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Local', 'Express', 'Night'] as RouteServiceType[]).map((svc) => (
                  <button
                    key={svc}
                    type="button"
                    onClick={() => handleDraftServiceTypeChange(svc)}
                    className={`min-h-[34px] px-2 rounded-md border text-[11px] font-bold transition ${
                      draft.serviceType === svc
                        ? svc === 'Express'
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : svc === 'Night'
                          ? 'bg-indigo-600 border-indigo-400 text-white'
                          : 'bg-rose-600 border-rose-400 text-white'
                        : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {svc === 'Local' ? 'Local' : svc === 'Express' ? 'Express' : 'Overnight'}
                  </button>
                ))}
              </div>
              {draft.serviceType === 'Local' && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!loopCheck?.closed}
                      onClick={() => onCopyAsExpress(selectedRoute.id)}
                      title={
                        !loopCheck?.closed
                          ? 'Close and finalize the Local route loop first'
                          : 'Create an Express overlay service along this Local corridor'
                      }
                      className="w-full min-h-[34px] px-2.5 rounded-md bg-emerald-950/75 hover:bg-emerald-900/90 disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed border border-emerald-500/45 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 transition"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>Create Express Service</span>
                    </button>
                    <button
                      type="button"
                      disabled={!loopCheck?.closed}
                      onClick={() => onCopyAsOvernight(selectedRoute.id)}
                      title={
                        !loopCheck?.closed
                          ? 'Close and finalize the Local route loop first'
                          : 'Create an Overnight service along this Local corridor'
                      }
                      className="w-full min-h-[34px] px-2.5 rounded-md bg-indigo-950/75 hover:bg-indigo-900/90 disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed border border-indigo-500/45 text-xs font-bold text-indigo-200 flex items-center justify-center gap-1.5 transition"
                    >
                      <Moon className="w-3.5 h-3.5 shrink-0" />
                      <span>Create Overnight Service</span>
                    </button>
                  </div>
                  {!loopCheck?.closed && (
                    <div className="text-[10px] text-slate-400">
                      Close route loop to unlock Express &amp; Overnight service creation.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Stop Controls & Service Flags */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleShowStops(selectedRoute.id)}
              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold ${
                highlightRouteStopsId === selectedRoute.id
                  ? 'bg-amber-600 border-amber-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              Show Stops ({selectedRoute.stops.length})
            </button>
            <button
              type="button"
              onClick={() => onStartPlaceStops(selectedRoute.id)}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300"
            >
              Add / Sweep Stops
            </button>
            {selectedRoute.mode !== 'bus' && (
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 cursor-pointer ml-auto">
                <input
                  type="checkbox"
                  checked={draft.atc}
                  onChange={(e) => setDraft({ ...draft, atc: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>ATC</span>
              </label>
            )}
          </div>

          {/* In-Window Confirmation Bar (Save / Revert / Exit Without Saving) */}
          <div
            className={`p-2 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 ${
              isDirty
                ? 'bg-amber-950/35 border-amber-500/50'
                : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <button
              type="button"
              disabled={!isDirty}
              onClick={commitDraftChanges}
              className="flex-1 min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center justify-center gap-1.5 transition"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save Changes</span>
            </button>
            <button
              type="button"
              disabled={!isDirty}
              onClick={handleRevertDraft}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
              title="Revert to last saved changes"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Revert</span>
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={() => {
                  handleRevertDraft();
                  if (onExitDrawer) onExitDrawer();
                  else onSelectRoute(null);
                }}
                className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200"
                title="Discard changes and close without saving"
              >
                Exit
              </button>
            )}
          </div>

          {/* Branching & Delete */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
            {!selectedRoute.parentId ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBranchModePicker((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-purple-300 flex items-center gap-1.5"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Create Branch</span>
                </button>
                {branchModePicker && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBranchModePicker(false);
                        onStartBranchRoute(selectedRoute.id, true);
                      }}
                      className="min-h-[34px] px-2 rounded-md bg-purple-700 hover:bg-purple-600 text-[11px] font-bold text-white"
                    >
                      Keep Start
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBranchModePicker(false);
                        onStartBranchRoute(selectedRoute.id, false);
                      }}
                      className="min-h-[34px] px-2 rounded-md bg-purple-700 hover:bg-purple-600 text-[11px] font-bold text-white"
                    >
                      Keep End
                    </button>
                  </>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-purple-300 font-semibold">
                Branch {selectedRoute.branchLetter} of Trunk #{selectedRoute.num}
              </span>
            )}

            <button
              type="button"
              onClick={() => onDeleteRoute(selectedRoute.id)}
              className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/30 text-xs font-bold text-rose-300 flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
