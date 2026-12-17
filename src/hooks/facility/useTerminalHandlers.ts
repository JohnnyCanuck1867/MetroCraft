import React, { useCallback } from 'react';
import {
  ActiveTool,
  BusTerminal,
  DrawerKey,
  GameState,
  INFRA_SPECS,
} from '../../types/game';
import { resolveStreetTierFacilityName } from '../../engine/pathfinding';
import { recomputeAccessibilityAndDemand } from '../../engine/simulation';
import {
  areTiles8Contiguous,
  computeBusTerminalDraftDeltaCost,
  getSlotsPerBayTile,
  getStationAnchorAt,
  tileKey,
} from '../../engine/terminals';
import { archiveCompletedBusTerminal } from '../../engine/trackCurves';
import { TerminalOverlayData } from '../../components/TerminalOverlays';

export interface TerminalHandlerDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  activeDraftPhaseIdx: number;
  setActiveDrawer: React.Dispatch<React.SetStateAction<DrawerKey>>;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setDragBuildEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setHoveredTerminal: React.Dispatch<React.SetStateAction<TerminalOverlayData | null>>;
  setTerminalPopover: React.Dispatch<React.SetStateAction<TerminalOverlayData | null>>;
  chargeCapital: (
    st: GameState,
    costM: number,
    category: 'infra' | 'vehicles',
    label: string
  ) => boolean;
  showToast: (msg: string) => void;
  syncHud: () => void;
}

export function useTerminalHandlers({
  gameStateRef,
  activeToolRef,
  activeDraftPhaseIdx,
  setActiveDrawer,
  setActiveTool,
  setDragBuildEnabled,
  setHoveredTerminal,
  setTerminalPopover,
  chargeCapital,
  showToast,
  syncHud,
}: TerminalHandlerDeps) {
  const handleUndoBusTerminalTile = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_bus_terminal') return;
    const existingTerm = tool.expandTerminalId
      ? st.busTerminals.find((b) => b.id === tool.expandTerminalId) || null
      : null;
    if (tool.draftTiles.length <= (existingTerm?.tiles.length || 0)) return;
    const removed = tool.draftTiles[tool.draftTiles.length - 1];
    const rk = tileKey(removed.x, removed.y);
    setActiveTool({
      ...tool,
      draftTiles: tool.draftTiles.slice(0, -1),
      draftStationTiles: tool.draftStationTiles.filter((t) => tileKey(t.x, t.y) !== rk),
      draftKissRideTiles: tool.draftKissRideTiles.filter((t) => tileKey(t.x, t.y) !== rk),
      draftEntrance:
        tool.draftEntrance && tool.draftEntrance.x === removed.x && tool.draftEntrance.y === removed.y
          ? undefined
          : tool.draftEntrance,
      draftExit:
        tool.draftExit && tool.draftExit.x === removed.x && tool.draftExit.y === removed.y
          ? undefined
          : tool.draftExit,
    });
  }, [activeToolRef, gameStateRef, setActiveTool]);

  const handleConfirmBusTerminal = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_bus_terminal') return;

    const existing = tool.expandTerminalId
      ? st.busTerminals.find((b) => b.id === tool.expandTerminalId) || null
      : null;
    const stSet = new Set(tool.draftStationTiles.map((t) => tileKey(t.x, t.y)));
    const krSet = new Set(tool.draftKissRideTiles.map((t) => tileKey(t.x, t.y)));
    const bayCount = tool.draftTiles.filter(
      (t) => !stSet.has(tileKey(t.x, t.y)) && !krSet.has(tileKey(t.x, t.y))
    ).length;

    const termMode: 'bus' | 'streetcar' =
      existing?.mode || tool.terminalMode || 'bus';
    const isStreetcarTerm = termMode === 'streetcar';
    if (bayCount < 1) {
      showToast(
        `Include at least 1 ${isStreetcarTerm ? 'Streetcar' : 'Bus'} Bay tile before confirming.`
      );
      return;
    }
    if (!areTiles8Contiguous(tool.draftTiles)) {
      showToast('Terminal tiles must be contiguous (orthogonal or diagonal).');
      return;
    }
    if (!tool.draftEntrance || !tool.draftExit) {
      showToast(
        isStreetcarTerm
          ? 'Lock both Entrance (IN) and Exit (OUT) street/track edges first.'
          : 'Lock both Entrance (IN) and Exit (OUT) street edges first.'
      );
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const deltaCost = computeBusTerminalDraftDeltaCost(
      existing,
      tool.draftTiles,
      tool.draftStationTiles,
      tool.draftKissRideTiles,
      termMode
    );
    const existingIsDraft = Boolean(
      existing && (existing.constructionState === 'draft' || existing.isBlueprint)
    );
    const shouldChargeNow = existing ? !existingIsDraft : !draftProj;

    const slotCount = bayCount * getSlotsPerBayTile(termMode);
    if (shouldChargeNow && deltaCost > 0) {
      if (
        !chargeCapital(
          st,
          deltaCost,
          'infra',
          existing
            ? `Expand ${existing.name}`
            : `Build ${isStreetcarTerm ? 'Streetcar' : 'Bus'} Terminal (${slotCount} slots)`
        )
      ) {
        return;
      }
    }

    const abuttingPartners = (st.busTerminals || []).filter(
      (bt) =>
        bt.id !== existing?.id &&
        !bt.incomplete &&
        tool.draftTiles.some((dt) =>
          bt.tiles.some((pt) => Math.max(Math.abs(dt.x - pt.x), Math.abs(dt.y - pt.y)) <= 1)
        )
    );
    const linkMsg =
      abuttingPartners.length > 0
        ? ` · Linked hub w/ ${abuttingPartners.map((p) => p.name).join(', ')}`
        : '';

    if (existing) {
      existing.mode = termMode;
      existing.tiles = [...tool.draftTiles];
      existing.stationTiles = [...tool.draftStationTiles];
      existing.kissAndRideTiles = [...tool.draftKissRideTiles];
      existing.entrance = tool.draftEntrance;
      existing.exit = tool.draftExit;
      existing.incomplete = false;
      showToast(`Updated ${existing.name} (${slotCount} slots)${linkMsg}.`);
    } else {
      const firstLinkedName = tool.draftStationTiles
        .map((t) => getStationAnchorAt(st, t.x, t.y)?.name)
        .find(Boolean);
      const anchorPt = tool.draftTiles[0];
      const suffix = isStreetcarTerm ? 'Streetcar Terminal' : 'Terminal';
      const baseName = firstLinkedName
        ? `${firstLinkedName} ${suffix}`
        : resolveStreetTierFacilityName(st, anchorPt.x, anchorPt.y, suffix);
      const newTerm: BusTerminal = {
        id: `bt_${Date.now()}_${anchorPt.x}_${anchorPt.y}`,
        name: baseName,
        mode: termMode,
        tiles: [...tool.draftTiles],
        stationTiles: [...tool.draftStationTiles],
        kissAndRideTiles: [...tool.draftKissRideTiles],
        entrance: tool.draftEntrance,
        exit: tool.draftExit,
        incomplete: false,
        isBlueprint: false,
        constructionState: draftProj ? 'draft' : 'complete',
        projectId: draftProj?.id,
        phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
      };
      if (!st.busTerminals) st.busTerminals = [];
      st.busTerminals.push(newTerm);
      if (!draftProj) {
        archiveCompletedBusTerminal(st, newTerm);
      }
      showToast(
        `${baseName} ${draftProj ? 'drafted in project' : 'built'} (${slotCount} slots · $${deltaCost.toFixed(2)}M)${linkMsg}.`
      );
    }

    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleStartExpandTerminal = useCallback(
    (term: BusTerminal) => {
      setTerminalPopover(null);
      setHoveredTerminal(null);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      const nextStep = !term.entrance
        ? 'pick_entrance'
        : !term.exit
        ? 'pick_exit'
        : 'draw_tiles';
      setActiveTool({
        kind: 'build_bus_terminal',
        terminalMode: term.mode || 'bus',
        step: nextStep,
        expandTerminalId: term.id,
        draftTiles: [...term.tiles],
        draftStationTiles: [...(term.stationTiles || [])],
        draftKissRideTiles: [...(term.kissAndRideTiles || [])],
        draftEntrance: term.entrance,
        draftExit: term.exit,
        drawPaintMode: 'bay',
      });
      showToast(
        term.incomplete
          ? `Rebuilding thresholds for ${term.name}.`
          : `Expanding ${term.name} — tap contiguous parcels or adjacent stations.`
      );
    },
    [setActiveDrawer, setActiveTool, setDragBuildEnabled, setHoveredTerminal, setTerminalPopover, showToast]
  );

  const handleRenameTerminal = useCallback(
    (terminalId: string, name: string) => {
      const st = gameStateRef.current;
      const cleanName = name.trim();
      if (!st || !cleanName) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term) return;
      term.name = cleanName;
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId
          ? { ...prev, terminal: { ...term } }
          : prev
      );
      setHoveredTerminal((prev) =>
        prev && prev.terminal.id === terminalId
          ? { ...prev, terminal: { ...term } }
          : prev
      );
      syncHud();
      showToast(`Renamed terminal to "${cleanName}".`);
    },
    [gameStateRef, setHoveredTerminal, setTerminalPopover, showToast, syncHud]
  );

  const handleUpdateTerminalSpeedLimit = useCallback(
    (terminalId: string, speedLimitKmh: number | undefined) => {
      const st = gameStateRef.current;
      if (!st) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term) return;
      term.speedLimitKmh = speedLimitKmh;
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId
          ? { ...prev, terminal: { ...term } }
          : prev
      );
      syncHud();
    },
    [gameStateRef, setTerminalPopover, syncHud]
  );

  const handleBuyTerminalWashroom = useCallback(
    (terminalId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term || term.hasWashroom) return;
      const cost = INFRA_SPECS.public_washroom.cost ?? 0.45;
      if (!chargeCapital(st, cost, 'infra', `Public Washroom (${term.name})`)) return;
      term.hasWashroom = true;
      term.washroomTile = term.tiles[0] ? { ...term.tiles[0] } : undefined;
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId ? { ...prev, terminal: { ...term } } : prev
      );
      syncHud();
      showToast(`Opened public washroom (WC) at ${term.name}.`);
    },
    [chargeCapital, gameStateRef, setTerminalPopover, showToast, syncHud]
  );

  const handleBuyTerminalRetail = useCallback(
    (terminalId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term || term.retailSpace) return;
      const cost = INFRA_SPECS.retail_bay.cost ?? 1.25;
      if (!chargeCapital(st, cost, 'infra', `Commercial Retail Bay (${term.name})`)) return;
      const tilePt = term.tiles[0] || { x: 0, y: 0 };
      term.retailSpace = {
        id: `ret_term_${Date.now()}`,
        tier: 0,
        slotKey: 'term_0',
        x: tilePt.x,
        y: tilePt.y,
        status: 'vacant',
        aboveStreakDays: 0,
        belowStreakDays: 0,
        isBlueprint: false,
        constructionState: 'complete',
      };
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId ? { ...prev, terminal: { ...term } } : prev
      );
      syncHud();
      showToast(`Built leasable retail bay at ${term.name} (opens after 30d ≥2,000 pax/day).`);
    },
    [chargeCapital, gameStateRef, setTerminalPopover, showToast, syncHud]
  );

  return {
    handleUndoBusTerminalTile,
    handleConfirmBusTerminal,
    handleStartExpandTerminal,
    handleRenameTerminal,
    handleUpdateTerminalSpeedLimit,
    handleBuyTerminalWashroom,
    handleBuyTerminalRetail,
  };
}
