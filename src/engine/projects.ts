import {
  CapitalProject,
  GameState,
  INFRA_SPECS,
  ProjectConstructionState,
  TransitMode,
  isInfraOperational,
} from '../types/game';
import { computeStationBoxDeltaCost } from './stations';
import { computeBusTerminalDraftDeltaCost, TERMINAL_KR_COST } from './terminals';
import { archiveMajorCapitalProject } from './trackCurves';
import { idxOf } from './cityGenerator';

export { isInfraOperational };

export const BUILD_TIME_HOURS_TESTING = 1.0;

export function isSandboxInstantBuild(gameState: GameState): boolean {
  return (
    gameState.gameMode === 'sandbox' &&
    (gameState.settings?.sandboxInstantBuild ?? true)
  );
}

export interface InfraConstructionLike {
  isBlueprint?: boolean;
  constructionState?: ProjectConstructionState;
  projectId?: string;
  phaseIdx?: number;
}


export function isInfraUnderConstruction(item: InfraConstructionLike | null | undefined): boolean {
  if (!item) return false;
  return item.constructionState === 'under_construction';
}


export interface ProjectPhaseSummary {
  phaseIdx: number;
  itemCount: number;
  cost: number;
}

export interface ProjectCostSummary {
  itemCount: number;
  totalCost: number;
  byPhase: Record<number, ProjectPhaseSummary>;
  anchorTile: { x: number; y: number } | null;
}

export function computeProjectStats(
  gameState: GameState,
  projectId: string
): ProjectCostSummary {
  let itemCount = 0;
  let totalCost = 0;
  let anchorTile: { x: number; y: number } | null = null;
  const byPhase: Record<number, ProjectPhaseSummary> = {};

  const record = (phaseIdx: number, cost: number, x?: number, y?: number) => {
    itemCount++;
    totalCost += cost;
    if (!byPhase[phaseIdx]) {
      byPhase[phaseIdx] = { phaseIdx, itemCount: 0, cost: 0 };
    }
    byPhase[phaseIdx].itemCount++;
    byPhase[phaseIdx].cost = +(byPhase[phaseIdx].cost + cost).toFixed(2);
    if (!anchorTile && x !== undefined && y !== undefined) {
      anchorTile = { x, y };
    }
  };

  const accountedCorridors = new Set<string>();
  for (const corr of gameState.trackCorridors || []) {
    if (corr.projectId === projectId) {
      accountedCorridors.add(corr.id);
      record(
        corr.phaseIdx ?? 0,
        corr.costBreakdown.total,
        corr.tiles[0]?.x,
        corr.tiles[0]?.y
      );
    }
  }

  for (const tr of gameState.tracks) {
    if (tr.projectId === projectId) {
      if (tr.corridorId && accountedCorridors.has(tr.corridorId)) {
        if (tr.upgradeProjectId === projectId) {
          record(tr.upgradePhaseIdx ?? 0, tr.upgradeBlueprintCost || 0, tr.x, tr.y);
        }
        continue;
      }
      const c =
        (INFRA_SPECS[tr.id]?.costPerTile || 1) +
        (tr.isTailTrack ? 0.7 : 0) +
        (!tr.upgradeProjectId ? tr.upgradeBlueprintCost || 0 : 0);
      record(tr.phaseIdx ?? 0, c, tr.x, tr.y);
    }
    if (tr.upgradeProjectId === projectId) {
      record(tr.upgradePhaseIdx ?? 0, tr.upgradeBlueprintCost || 0, tr.x, tr.y);
    }
  }

  for (const por of gameState.portals) {
    if (por.projectId === projectId) {
      record(por.phaseIdx ?? 0, 4.5, por.x, por.y);
    }
  }

  for (const stn of gameState.stations) {
    if (stn.projectId === projectId) {
      const c =
        stn.platforms?.length || stn.shaftTiers?.length
          ? computeStationBoxDeltaCost(
              null,
              stn.platforms || [],
              stn.shaftTiers || [],
              stn.retailSpaces || [],
              stn.washrooms || []
            )
          : (INFRA_SPECS.station_hub.cost || 2.4) +
            (stn.retailSpaces?.length || 0) * (INFRA_SPECS.retail_bay.cost || 1.25) +
            (stn.washrooms?.length || 0) * (INFRA_SPECS.public_washroom.cost || 0.45);
      record(stn.phaseIdx ?? 0, c, stn.x, stn.y);
    } else {
      if (stn.platforms?.some((p) => p.projectId === projectId)) {
        const owned = stn.platforms.filter((p) => p.projectId === projectId);
        const existingPlats = stn.platforms.filter((p) => p.projectId !== projectId);
        const c = computeStationBoxDeltaCost(
          { ...stn, platforms: existingPlats },
          stn.platforms,
          stn.shaftTiers || []
        );
        const pIdx = owned[0]?.phaseIdx ?? 0;
        record(pIdx, c, stn.x, stn.y);
      }
      for (const r of stn.retailSpaces || []) {
        if (r.projectId === projectId) {
          record(r.phaseIdx ?? 0, INFRA_SPECS.retail_bay.cost || 1.25, stn.x, stn.y);
        }
      }
      for (const w of stn.washrooms || []) {
        if (w.projectId === projectId) {
          record(w.phaseIdx ?? 0, INFRA_SPECS.public_washroom.cost || 0.45, stn.x, stn.y);
        }
      }
    }
  }

  for (const isl of gameState.safetyIslands) {
    if (isl.projectId === projectId) {
      record(isl.phaseIdx ?? 0, INFRA_SPECS.streetcar_island.cost || 0.35, isl.x, isl.y);
    }
  }

  for (const lp of gameState.loops) {
    if (lp.projectId === projectId) {
      const c = (lp.tier ?? 0) === 1 ? 1.45 : INFRA_SPECS.loop_turn.cost || 0.85;
      record(lp.phaseIdx ?? 0, c, lp.x, lp.y);
    }
  }

  for (const pr of gameState.parkRides) {
    if (pr.projectId === projectId) {
      record(pr.phaseIdx ?? 0, INFRA_SPECS.park_ride.cost || 1.9, pr.x, pr.y);
    }
  }

  for (const kr of gameState.kissRides || []) {
    if (kr.projectId === projectId) {
      record(kr.phaseIdx ?? 0, INFRA_SPECS.kiss_ride.cost || TERMINAL_KR_COST, kr.x, kr.y);
    }
  }

  for (const bt of gameState.busTerminals || []) {
    if (bt.projectId === projectId) {
      const c =
        computeBusTerminalDraftDeltaCost(
          null,
          bt.tiles,
          bt.stationTiles || [],
          bt.kissAndRideTiles || [],
          bt.mode || 'bus'
        ) +
        (bt.hasWashroom ? INFRA_SPECS.public_washroom.cost || 0.45 : 0) +
        (bt.retailSpace ? INFRA_SPECS.retail_bay.cost || 1.25 : 0);
      record(bt.phaseIdx ?? 0, c, bt.tiles[0]?.x, bt.tiles[0]?.y);
    } else if (bt.retailSpace?.projectId === projectId) {
      record(
        bt.retailSpace.phaseIdx ?? 0,
        INFRA_SPECS.retail_bay.cost || 1.25,
        bt.tiles[0]?.x,
        bt.tiles[0]?.y
      );
    }
  }

  return {
    itemCount,
    totalCost: +totalCost.toFixed(2),
    byPhase,
    anchorTile,
  };
}

const MODE_PROJECT_NAMES: Record<TransitMode, string> = {
  bus: 'Bus Facility Project',
  streetcar: 'Streetcar Line Project',
  lrt: 'LRT Corridor Project',
  subway: 'Subway Extension',
};

export function createOrResumeDraftProject(
  gameState: GameState,
  mode: TransitMode
): CapitalProject {
  if (!gameState.projects) gameState.projects = [];
  const existing = gameState.projects.find(
    (p) => p.status === 'drafting' && p.mode === mode
  );
  if (existing) {
    gameState.activeDraftProjectId = existing.id;
    return existing;
  }

  const modeCount =
    gameState.projects.filter((p) => p.mode === mode).length + 1;
  const id = `proj_${mode}_${Date.now()}_${modeCount}`;
  const proj: CapitalProject = {
    id,
    name: `${MODE_PROJECT_NAMES[mode]} #${modeCount}`,
    mode,
    status: 'drafting',
    estimatedCost: 0,
    phases: [
      {
        id: `${id}_ph_0`,
        name: 'Phase 1',
        remainingHours: BUILD_TIME_HOURS_TESTING,
        totalHours: BUILD_TIME_HOURS_TESTING,
        status: 'queued',
      },
    ],
    createdDay: gameState.day,
  };
  gameState.projects.push(proj);
  gameState.activeDraftProjectId = proj.id;
  return proj;
}

export function addPhaseToProject(
  gameState: GameState,
  projectId: string
): number {
  const proj = (gameState.projects || []).find((p) => p.id === projectId);
  if (!proj) return 0;
  const nextIdx = proj.phases.length;
  proj.phases.push({
    id: `${projectId}_ph_${nextIdx}_${Date.now()}`,
    name: `Phase ${nextIdx + 1}`,
    remainingHours: BUILD_TIME_HOURS_TESTING,
    totalHours: BUILD_TIME_HOURS_TESTING,
    status: 'queued',
  });
  return nextIdx;
}

export type ProjectPhaseItemKind =
  | 'corridor'
  | 'track'
  | 'track_upgrade'
  | 'portal'
  | 'station'
  | 'station_platform'
  | 'station_retail'
  | 'station_washroom'
  | 'station_corridor'
  | 'island'
  | 'loop'
  | 'park_ride'
  | 'kiss_ride'
  | 'bus_terminal'
  | 'terminal_retail';

export interface ProjectPhaseItem {
  key: string;
  kind: ProjectPhaseItemKind;
  itemId: string;
  stationId?: string;
  label: string;
  sublabel?: string;
  phaseIdx: number;
  cost: number;
  x?: number;
  y?: number;
  isUpgrade?: boolean;
  warning?: string;
}

function formatEndpointNameForProject(
  gameState: GameState,
  tx: number,
  ty: number,
  tier: number
): string {
  const platStn = gameState.stations.find((s) =>
    (s.platforms || []).some(
      (p) => p.tier === tier && p.tiles.some((pt) => Math.abs(pt.x - tx) <= 1 && Math.abs(pt.y - ty) <= 1)
    )
  );
  const stn =
    platStn ||
    gameState.stations.find(
      (s) => Math.abs(s.x - tx) <= 1 && Math.abs(s.y - ty) <= 1 && s.tiers.includes(tier)
    );
  if (stn?.name) {
    return stn.name.replace(/\s+(Stn|Station)\.?$/i, '').trim() || stn.name;
  }
  const h = gameState.hStreetNames?.[ty];
  const v = gameState.vStreetNames?.[tx];
  const road = h || v || '';
  if (road) {
    return road
      .replace(/\s+(St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Pkwy|Parkway|Cres|Ln|Ct|Way|Pl|Terr|Cir)\.?$/i, '')
      .trim();
  }
  return `(${tx},${ty})`;
}

function corridorEndpointHasTurnback(
  gameState: GameState,
  tx: number,
  ty: number,
  tier: number,
  mode: string
): boolean {
  // Connected to another corridor / track continuing beyond this endpoint?
  const adjOtherCount = gameState.tracks.filter(
    (tr) =>
      tr.tier === tier &&
      Math.abs(tr.x - tx) + Math.abs(tr.y - ty) === 1
  ).length;
  if (adjOtherCount >= 2) return true;
  // Loop nearby?
  if (
    gameState.loops.some((l) => {
      if ((l.tier ?? 0) !== tier) return false;
      const lt = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      return lt.some((p) => Math.abs(p.x - tx) + Math.abs(p.y - ty) <= 1);
    })
  ) {
    return true;
  }
  // Crossover or tail track within 4 tiles along matching tier?
  return gameState.tracks.some(
    (tr) =>
      tr.tier === tier &&
      tr.mode === mode &&
      (tr.hasCrossover || tr.crossoverBlueprint || tr.isTailTrack || tr.tailBlueprint) &&
      Math.hypot(tr.x - tx, tr.y - ty) <= 4.2
  );
}

export function listProjectItems(
  gameState: GameState,
  projectId: string
): ProjectPhaseItem[] {
  const items: ProjectPhaseItem[] = [];
  const accountedCorridors = new Set<string>();

  for (const corr of gameState.trackCorridors || []) {
    if (corr.projectId === projectId) {
      accountedCorridors.add(corr.id);
      const tStart = corr.tiles[0];
      const tEnd = corr.tiles[corr.tiles.length - 1];
      const tierStr = corr.tier > 0 ? `+${corr.tier}` : `${corr.tier}`;
      const startName = tStart
        ? formatEndpointNameForProject(gameState, tStart.x, tStart.y, corr.tier)
        : '';
      const endName = tEnd
        ? formatEndpointNameForProject(gameState, tEnd.x, tEnd.y, corr.tier)
        : '';
      const label =
        startName && endName && startName !== endName
          ? `${startName} → ${endName}`
          : startName
          ? `${startName} Rail (${corr.tiles.length}t)`
          : `Rail (${corr.tiles.length}t)`;
      const shortSpec = (INFRA_SPECS[corr.specId]?.name || corr.mode.toUpperCase())
        .replace(/\s*\([^)]*\)/g, '')
        .trim();
      let warning: string | undefined;
      if ((corr.mode === 'subway' || corr.mode === 'lrt') && tStart && tEnd && corr.tiles.length >= 2) {
        const startIsOpenDeadEnd =
          gameState.tracks.filter(
            (tr) => tr.tier === corr.tier && Math.abs(tr.x - tStart.x) + Math.abs(tr.y - tStart.y) === 1
          ).length <= 1;
        const endIsOpenDeadEnd =
          gameState.tracks.filter(
            (tr) => tr.tier === corr.tier && Math.abs(tr.x - tEnd.x) + Math.abs(tr.y - tEnd.y) === 1
          ).length <= 1;
        const missStart =
          startIsOpenDeadEnd && !corridorEndpointHasTurnback(gameState, tStart.x, tStart.y, corr.tier, corr.mode);
        const missEnd =
          endIsOpenDeadEnd && !corridorEndpointHasTurnback(gameState, tEnd.x, tEnd.y, corr.tier, corr.mode);
        if (missStart || missEnd) {
          warning = 'Open end needs crossover or tail track';
        }
      }
      items.push({
        key: `corridor:${corr.id}`,
        kind: 'corridor',
        itemId: corr.id,
        label,
        sublabel: `${corr.tiles.length}t · T${tierStr} · ${shortSpec}`,
        phaseIdx: corr.phaseIdx ?? 0,
        cost: corr.costBreakdown.total,
        x: tStart?.x,
        y: tStart?.y,
        warning,
      });
    }
  }

  for (const tr of gameState.tracks) {
    if (tr.projectId === projectId && !(tr.corridorId && accountedCorridors.has(tr.corridorId))) {
      const c =
        (INFRA_SPECS[tr.id]?.costPerTile || 1) +
        (tr.isTailTrack ? 0.7 : 0) +
        (!tr.upgradeProjectId ? tr.upgradeBlueprintCost || 0 : 0);
      const specShort = (INFRA_SPECS[tr.id]?.name || tr.mode.toUpperCase())
        .replace(/\s*\([^)]*\)/g, '')
        .trim();
      const label = tr.isTailTrack || tr.tailBlueprint
        ? `Tail Track Stub`
        : tr.hasCrossover || tr.crossoverBlueprint
        ? `Crossover (✕)`
        : specShort;
      items.push({
        key: `track:${tr.id}:${tr.x},${tr.y}:${tr.tier}`,
        kind: 'track',
        itemId: `${tr.x},${tr.y}:${tr.tier}:${tr.mode}`,
        label,
        sublabel: `${formatEndpointNameForProject(gameState, tr.x, tr.y, tr.tier)} · T${
          tr.tier > 0 ? `+${tr.tier}` : tr.tier
        }`,
        phaseIdx: tr.phaseIdx ?? 0,
        cost: c,
        x: tr.x,
        y: tr.y,
      });
    }
    if (tr.upgradeProjectId === projectId) {
      const upgLabel = tr.crossoverBlueprint
        ? 'Crossover (✕)'
        : tr.tailBlueprint
        ? 'Tail Track Stub'
        : tr.upgradedTrackCountBlueprint
        ? `${tr.upgradedTrackCountBlueprint}-Track Widening`
        : 'Track Upgrade';
      items.push({
        key: `track_upgrade:${tr.x},${tr.y}:${tr.tier}:${tr.mode}`,
        kind: 'track_upgrade',
        itemId: `${tr.x},${tr.y}:${tr.tier}:${tr.mode}`,
        label: upgLabel,
        sublabel: `${formatEndpointNameForProject(gameState, tr.x, tr.y, tr.tier)} · T${
          tr.tier > 0 ? `+${tr.tier}` : tr.tier
        }`,
        phaseIdx: tr.upgradePhaseIdx ?? 0,
        cost: tr.upgradeBlueprintCost || 0,
        x: tr.x,
        y: tr.y,
        isUpgrade: true,
      });
    }
  }

  for (const por of gameState.portals) {
    if (por.projectId === projectId) {
      const porKey = `${por.x},${por.y}:${por.fromTier}:${por.toTier}`;
      items.push({
        key: `portal:${porKey}`,
        kind: 'portal',
        itemId: porKey,
        label: por.kind === 'ramp' ? 'Guideway Ramp' : 'Tunnel Portal',
        sublabel: `T${por.fromTier} ↔ T${por.toTier}`,
        phaseIdx: por.phaseIdx ?? 0,
        cost: 4.5,
        x: por.x,
        y: por.y,
      });
    }
  }

  for (const stn of gameState.stations) {
    if (stn.projectId === projectId) {
      const c =
        stn.platforms?.length || stn.shaftTiers?.length
          ? computeStationBoxDeltaCost(
              null,
              stn.platforms || [],
              stn.shaftTiers || [],
              stn.retailSpaces || [],
              stn.washrooms || []
            )
          : (INFRA_SPECS.station_hub.cost || 2.4) +
            (stn.retailSpaces?.length || 0) * (INFRA_SPECS.retail_bay.cost || 1.25) +
            (stn.washrooms?.length || 0) * (INFRA_SPECS.public_washroom.cost || 0.45);
      items.push({
        key: `station:${stn.id}`,
        kind: 'station',
        itemId: stn.id,
        label: stn.name || 'Station',
        sublabel: `${stn.platforms?.length || 0} plat`,
        phaseIdx: stn.phaseIdx ?? 0,
        cost: c,
        x: stn.x,
        y: stn.y,
      });
    } else {
      for (const pl of stn.platforms || []) {
        if (pl.projectId === projectId) {
          items.push({
            key: `station_platform:${stn.id}:${pl.id}`,
            kind: 'station_platform',
            itemId: pl.id,
            stationId: stn.id,
            label: `${stn.name} Platform`,
            sublabel: `T${pl.tier > 0 ? `+${pl.tier}` : pl.tier}`,
            phaseIdx: pl.phaseIdx ?? 0,
            cost: INFRA_SPECS.station_hub.cost || 2.4,
            x: stn.x,
            y: stn.y,
          });
        }
      }
      for (const r of stn.retailSpaces || []) {
        if (r.projectId === projectId) {
          items.push({
            key: `station_retail:${stn.id}:${r.id}`,
            kind: 'station_retail',
            itemId: r.id,
            stationId: stn.id,
            label: `${stn.name} Shop Bay`,
            sublabel: `T${r.tier > 0 ? `+${r.tier}` : r.tier}`,
            phaseIdx: r.phaseIdx ?? 0,
            cost: INFRA_SPECS.retail_bay.cost || 1.25,
            x: stn.x,
            y: stn.y,
          });
        }
      }
      for (const w of stn.washrooms || []) {
        if (w.projectId === projectId) {
          items.push({
            key: `station_washroom:${stn.id}:${w.id}`,
            kind: 'station_washroom',
            itemId: w.id,
            stationId: stn.id,
            label: `${stn.name} WC`,
            sublabel: `T${w.tier > 0 ? `+${w.tier}` : w.tier}`,
            phaseIdx: w.phaseIdx ?? 0,
            cost: INFRA_SPECS.public_washroom.cost || 0.45,
            x: stn.x,
            y: stn.y,
          });
        }
      }
      for (const cr of stn.corridors || []) {
        if (cr.projectId === projectId) {
          items.push({
            key: `station_corridor:${stn.id}:${cr.id}`,
            kind: 'station_corridor',
            itemId: cr.id,
            stationId: stn.id,
            label: `${stn.name} Corridor`,
            sublabel: `T${cr.tier > 0 ? `+${cr.tier}` : cr.tier}`,
            phaseIdx: cr.phaseIdx ?? 0,
            cost: 0.4,
            x: stn.x,
            y: stn.y,
          });
        }
      }
    }
  }

  for (const isl of gameState.safetyIslands) {
    if (isl.projectId === projectId) {
      const islKey = `${isl.x},${isl.y}:${isl.tier ?? 0}`;
      items.push({
        key: `island:${islKey}`,
        kind: 'island',
        itemId: islKey,
        label: isl.name || 'ROW Stop / Island',
        sublabel: `(${isl.x},${isl.y})`,
        phaseIdx: isl.phaseIdx ?? 0,
        cost: INFRA_SPECS.streetcar_island.cost || 0.35,
        x: isl.x,
        y: isl.y,
      });
    }
  }

  for (const lp of gameState.loops) {
    if (lp.projectId === projectId) {
      const lpKey = `${lp.x},${lp.y}:${lp.tier ?? 0}`;
      items.push({
        key: `loop:${lpKey}`,
        kind: 'loop',
        itemId: lpKey,
        label: lp.name || 'Turnaround Loop',
        sublabel: `(${lp.x},${lp.y})`,
        phaseIdx: lp.phaseIdx ?? 0,
        cost: (lp.tier ?? 0) === 1 ? 1.45 : INFRA_SPECS.loop_turn.cost || 0.85,
        x: lp.x,
        y: lp.y,
      });
    }
  }

  for (const pr of gameState.parkRides) {
    if (pr.projectId === projectId) {
      const prKey = `${pr.x},${pr.y}`;
      items.push({
        key: `park_ride:${prKey}`,
        kind: 'park_ride',
        itemId: prKey,
        label: 'Park & Ride',
        sublabel: `(${pr.x},${pr.y})`,
        phaseIdx: pr.phaseIdx ?? 0,
        cost: INFRA_SPECS.park_ride.cost || 1.9,
        x: pr.x,
        y: pr.y,
      });
    }
  }

  for (const kr of gameState.kissRides || []) {
    if (kr.projectId === projectId) {
      const krKey = `${kr.x},${kr.y}`;
      items.push({
        key: `kiss_ride:${krKey}`,
        kind: 'kiss_ride',
        itemId: krKey,
        label: 'Kiss & Ride',
        sublabel: `(${kr.x},${kr.y})`,
        phaseIdx: kr.phaseIdx ?? 0,
        cost: INFRA_SPECS.kiss_ride.cost || TERMINAL_KR_COST,
        x: kr.x,
        y: kr.y,
      });
    }
  }

  for (const bt of gameState.busTerminals || []) {
    if (bt.projectId === projectId) {
      const c =
        computeBusTerminalDraftDeltaCost(
          null,
          bt.tiles,
          bt.stationTiles || [],
          bt.kissAndRideTiles || [],
          bt.mode || 'bus'
        ) +
        (bt.hasWashroom ? INFRA_SPECS.public_washroom.cost || 0.45 : 0) +
        (bt.retailSpace ? INFRA_SPECS.retail_bay.cost || 1.25 : 0);
      items.push({
        key: `bus_terminal:${bt.id}`,
        kind: 'bus_terminal',
        itemId: bt.id,
        label: bt.name || (bt.mode === 'streetcar' ? 'Streetcar Terminal' : 'Bus Terminal'),
        sublabel: `${bt.tiles.length} bays`,
        phaseIdx: bt.phaseIdx ?? 0,
        cost: c,
        x: bt.tiles[0]?.x,
        y: bt.tiles[0]?.y,
      });
    } else if (bt.retailSpace?.projectId === projectId) {
      items.push({
        key: `terminal_retail:${bt.id}`,
        kind: 'terminal_retail',
        itemId: bt.id,
        label: `${bt.name} Retail`,
        phaseIdx: bt.retailSpace.phaseIdx ?? 0,
        cost: INFRA_SPECS.retail_bay.cost || 1.25,
        x: bt.tiles[0]?.x,
        y: bt.tiles[0]?.y,
      });
    }
  }

  return items;
}

export function moveProjectItemToPhase(
  gameState: GameState,
  projectId: string,
  kind: ProjectPhaseItemKind,
  itemId: string,
  targetPhaseIdx: number,
  stationId?: string
): boolean {
  const proj = (gameState.projects || []).find((p) => p.id === projectId);
  if (!proj || targetPhaseIdx < 0 || targetPhaseIdx >= proj.phases.length) return false;

  switch (kind) {
    case 'corridor': {
      const corr = (gameState.trackCorridors || []).find(
        (c) => c.id === itemId && c.projectId === projectId
      );
      if (!corr) return false;
      corr.phaseIdx = targetPhaseIdx;
      for (const tr of gameState.tracks) {
        if (tr.corridorId === itemId && tr.projectId === projectId) tr.phaseIdx = targetPhaseIdx;
      }
      return true;
    }
    case 'track': {
      const tr = gameState.tracks.find(
        (t) => `${t.x},${t.y}:${t.tier}:${t.mode}` === itemId && t.projectId === projectId
      );
      if (!tr) return false;
      tr.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'track_upgrade': {
      const tr = gameState.tracks.find(
        (t) => `${t.x},${t.y}:${t.tier}:${t.mode}` === itemId && t.upgradeProjectId === projectId
      );
      if (!tr) return false;
      tr.upgradePhaseIdx = targetPhaseIdx;
      return true;
    }
    case 'portal': {
      const por = gameState.portals.find(
        (p) => `${p.x},${p.y}:${p.fromTier}:${p.toTier}` === itemId && p.projectId === projectId
      );
      if (!por) return false;
      por.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'station': {
      const stn = gameState.stations.find((s) => s.id === itemId && s.projectId === projectId);
      if (!stn) return false;
      stn.phaseIdx = targetPhaseIdx;
      for (const pl of stn.platforms || []) {
        if (!pl.projectId || pl.projectId === projectId) pl.phaseIdx = targetPhaseIdx;
      }
      for (const r of stn.retailSpaces || []) {
        if (!r.projectId || r.projectId === projectId) r.phaseIdx = targetPhaseIdx;
      }
      for (const w of stn.washrooms || []) {
        if (!w.projectId || w.projectId === projectId) w.phaseIdx = targetPhaseIdx;
      }
      for (const cr of stn.corridors || []) {
        if (!cr.projectId || cr.projectId === projectId) cr.phaseIdx = targetPhaseIdx;
      }
      return true;
    }
    case 'station_platform': {
      const stn = gameState.stations.find((s) => s.id === stationId);
      const pl = stn?.platforms?.find((p) => p.id === itemId && p.projectId === projectId);
      if (!pl) return false;
      pl.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'station_retail': {
      const stn = gameState.stations.find((s) => s.id === stationId);
      const r = stn?.retailSpaces?.find((x) => x.id === itemId && x.projectId === projectId);
      if (!r) return false;
      r.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'station_washroom': {
      const stn = gameState.stations.find((s) => s.id === stationId);
      const w = stn?.washrooms?.find((x) => x.id === itemId && x.projectId === projectId);
      if (!w) return false;
      w.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'station_corridor': {
      const stn = gameState.stations.find((s) => s.id === stationId);
      const cr = stn?.corridors?.find((x) => x.id === itemId && x.projectId === projectId);
      if (!cr) return false;
      cr.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'island': {
      const isl = gameState.safetyIslands.find(
        (i) => `${i.x},${i.y}:${i.tier ?? 0}` === itemId && i.projectId === projectId
      );
      if (!isl) return false;
      isl.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'loop': {
      const lp = gameState.loops.find(
        (l) => `${l.x},${l.y}:${l.tier ?? 0}` === itemId && l.projectId === projectId
      );
      if (!lp) return false;
      lp.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'park_ride': {
      const pr = gameState.parkRides.find(
        (p) => `${p.x},${p.y}` === itemId && p.projectId === projectId
      );
      if (!pr) return false;
      pr.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'kiss_ride': {
      const kr = (gameState.kissRides || []).find(
        (k) => `${k.x},${k.y}` === itemId && k.projectId === projectId
      );
      if (!kr) return false;
      kr.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'bus_terminal': {
      const bt = (gameState.busTerminals || []).find(
        (b) => b.id === itemId && b.projectId === projectId
      );
      if (!bt) return false;
      bt.phaseIdx = targetPhaseIdx;
      return true;
    }
    case 'terminal_retail': {
      const bt = (gameState.busTerminals || []).find(
        (b) => b.id === itemId && b.retailSpace?.projectId === projectId
      );
      if (!bt?.retailSpace) return false;
      bt.retailSpace.phaseIdx = targetPhaseIdx;
      return true;
    }
  }
}

/**
 * Auto-split a single-phase project (or re-balance remaining unfinished items) into 2 sequential phases
 * based on chronological build order so players can open the first half early.
 */
export function splitProjectIntoTwoPhases(
  gameState: GameState,
  projectId: string
): boolean {
  const proj = (gameState.projects || []).find((p) => p.id === projectId);
  if (!proj || proj.status === 'complete') return false;

  const refs: { setPhase: (p: number) => void }[] = [];

  for (const tr of gameState.tracks) {
    if (tr.projectId === projectId && tr.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (tr.phaseIdx = p) });
    } else if (tr.upgradeProjectId === projectId && tr.upgradeConstructionState !== 'complete') {
      refs.push({ setPhase: (p) => (tr.upgradePhaseIdx = p) });
    }
  }
  for (const por of gameState.portals) {
    if (por.projectId === projectId && por.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (por.phaseIdx = p) });
    }
  }
  for (const stn of gameState.stations) {
    if (stn.projectId === projectId && stn.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (stn.phaseIdx = p) });
    }
    for (const pl of stn.platforms || []) {
      if (pl.projectId === projectId && pl.constructionState !== 'complete') {
        refs.push({ setPhase: (p) => (pl.phaseIdx = p) });
      }
    }
    for (const r of stn.retailSpaces || []) {
      if (r.projectId === projectId && r.constructionState !== 'complete') {
        refs.push({ setPhase: (p) => (r.phaseIdx = p) });
      }
    }
    for (const w of stn.washrooms || []) {
      if (w.projectId === projectId && w.constructionState !== 'complete') {
        refs.push({ setPhase: (p) => (w.phaseIdx = p) });
      }
    }
  }
  for (const isl of gameState.safetyIslands) {
    if (isl.projectId === projectId && isl.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (isl.phaseIdx = p) });
    }
  }
  for (const lp of gameState.loops) {
    if (lp.projectId === projectId && lp.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (lp.phaseIdx = p) });
    }
  }
  for (const pr of gameState.parkRides) {
    if (pr.projectId === projectId && pr.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (pr.phaseIdx = p) });
    }
  }
  for (const kr of gameState.kissRides || []) {
    if (kr.projectId === projectId && kr.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (kr.phaseIdx = p) });
    }
  }
  for (const bt of gameState.busTerminals || []) {
    if (bt.projectId === projectId && bt.constructionState !== 'complete') {
      refs.push({ setPhase: (p) => (bt.phaseIdx = p) });
    }
  }

  if (refs.length < 2) return false;

  if (proj.phases.length < 2) {
    proj.phases.push({
      id: `${projectId}_ph_1_${Date.now()}`,
      name: 'Phase 2',
      remainingHours: BUILD_TIME_HOURS_TESTING,
      totalHours: BUILD_TIME_HOURS_TESTING,
      status: 'queued',
    });
  }

  const splitAt = Math.ceil(refs.length / 2);
  refs.forEach((r, idx) => {
    r.setPhase(idx < splitAt ? 0 : 1);
  });

  if (proj.status === 'active' && proj.phases[0].status === 'queued') {
    proj.phases[0].status = 'building';
  }
  return true;
}

export function transitionProjectToActiveConstruction(
  gameState: GameState,
  projectId: string
): void {
  const proj = (gameState.projects || []).find((p) => p.id === projectId);
  if (!proj) return;

  const summary = computeProjectStats(gameState, projectId);
  proj.estimatedCost = summary.totalCost;

  if (isSandboxInstantBuild(gameState)) {
    proj.phases.forEach((ph, idx) => {
      ph.totalHours = 0;
      ph.remainingHours = 0;
      ph.status = 'complete';
      commitPhaseCompletion(gameState, projectId, idx);
    });
    proj.status = 'complete';
    archiveMajorCapitalProject(gameState, proj);
    if (gameState.activeDraftProjectId === projectId) {
      gameState.activeDraftProjectId = null;
    }
    return;
  }

  proj.status = 'active';

  // Ensure phases with items start building; Phase 1 starts building immediately
  const usedPhaseIdxs = Object.keys(summary.byPhase)
    .map(Number)
    .sort((a, b) => a - b);
  if (usedPhaseIdxs.length === 0) return;

  proj.phases.forEach((ph, idx) => {
    ph.totalHours = BUILD_TIME_HOURS_TESTING;
    ph.remainingHours = BUILD_TIME_HOURS_TESTING;
    if (!summary.byPhase[idx]) {
      ph.status = 'complete';
      ph.remainingHours = 0;
    } else if (idx === usedPhaseIdxs[0]) {
      ph.status = 'building';
    } else {
      ph.status = 'queued';
    }
  });

  for (const tr of gameState.tracks) {
    if (tr.projectId === projectId) {
      tr.isBlueprint = false;
      tr.constructionState = 'under_construction';
    }
    if (tr.upgradeProjectId === projectId) {
      tr.upgradeConstructionState = 'under_construction';
    }
  }
  for (const por of gameState.portals) {
    if (por.projectId === projectId) {
      por.isBlueprint = false;
      por.constructionState = 'under_construction';
    }
  }
  for (const stn of gameState.stations) {
    if (stn.projectId === projectId) {
      stn.isBlueprint = false;
      stn.constructionState = 'under_construction';
    }
    for (const pl of stn.platforms || []) {
      if (pl.projectId === projectId) {
        pl.isBlueprint = false;
        pl.constructionState = 'under_construction';
      }
    }
    for (const r of stn.retailSpaces || []) {
      if (r.projectId === projectId) {
        r.isBlueprint = false;
        r.constructionState = 'under_construction';
      }
    }
    for (const w of stn.washrooms || []) {
      if (w.projectId === projectId) {
        w.isBlueprint = false;
        w.constructionState = 'under_construction';
      }
    }
    for (const c of stn.corridors || []) {
      if (c.projectId === projectId) {
        c.isBlueprint = false;
        c.constructionState = 'under_construction';
      }
    }
  }
  for (const isl of gameState.safetyIslands) {
    if (isl.projectId === projectId) {
      isl.isBlueprint = false;
      isl.constructionState = 'under_construction';
    }
  }
  for (const lp of gameState.loops) {
    if (lp.projectId === projectId) {
      lp.isBlueprint = false;
      lp.constructionState = 'under_construction';
    }
  }
  for (const pr of gameState.parkRides) {
    if (pr.projectId === projectId) {
      pr.isBlueprint = false;
      pr.constructionState = 'under_construction';
    }
  }
  for (const kr of gameState.kissRides || []) {
    if (kr.projectId === projectId) {
      kr.isBlueprint = false;
      kr.constructionState = 'under_construction';
    }
  }
  for (const corr of gameState.trackCorridors || []) {
    if (corr.projectId === projectId) {
      corr.isBlueprint = false;
      corr.constructionState = 'under_construction';
    }
  }
  for (const bt of gameState.busTerminals || []) {
    if (bt.projectId === projectId) {
      bt.isBlueprint = false;
      bt.constructionState = 'under_construction';
    }
  }

  if (gameState.activeDraftProjectId === projectId) {
    gameState.activeDraftProjectId = null;
  }
}

export function discardDraftProject(
  gameState: GameState,
  projectId: string
): void {
  gameState.tracks = gameState.tracks
    .filter((t) => t.projectId !== projectId)
    .map((t) =>
      t.upgradeProjectId === projectId
        ? {
            ...t,
            crossoverBlueprint: undefined,
            tailBlueprint: undefined,
            upgradedTrackCountBlueprint: undefined,
            upgradeBlueprintCost: undefined,
            upgradeProjectId: undefined,
            upgradePhaseIdx: undefined,
            upgradeConstructionState: undefined,
          }
        : t
    );

  gameState.trackCorridors = (gameState.trackCorridors || []).filter(
    (c) => c.projectId !== projectId
  );
  gameState.portals = gameState.portals.filter((p) => p.projectId !== projectId);
  gameState.stations = gameState.stations
    .filter((s) => s.projectId !== projectId)
    .map((s) => ({
      ...s,
      platforms: s.platforms ? s.platforms.filter((p) => p.projectId !== projectId) : s.platforms,
      retailSpaces: s.retailSpaces
        ? s.retailSpaces.filter((r) => r.projectId !== projectId)
        : s.retailSpaces,
      washrooms: s.washrooms
        ? s.washrooms.filter((w) => w.projectId !== projectId)
        : s.washrooms,
    }));
  gameState.safetyIslands = gameState.safetyIslands.filter((i) => i.projectId !== projectId);
  gameState.loops = gameState.loops.filter((l) => l.projectId !== projectId);
  gameState.parkRides = gameState.parkRides.filter((p) => p.projectId !== projectId);
  gameState.kissRides = (gameState.kissRides || []).filter((k) => k.projectId !== projectId);
  gameState.busTerminals = (gameState.busTerminals || [])
    .filter((b) => b.projectId !== projectId)
    .map((b) =>
      b.retailSpace?.projectId === projectId ? { ...b, retailSpace: null } : b
    );

  gameState.projects = (gameState.projects || []).filter((p) => p.id !== projectId);
  if (gameState.activeDraftProjectId === projectId) {
    gameState.activeDraftProjectId = null;
  }
}

function commitPhaseCompletion(
  gameState: GameState,
  projectId: string,
  phaseIdx: number
): boolean {
  let completedBusTerminal = false;

  for (const tr of gameState.tracks) {
    if (tr.projectId === projectId && (tr.phaseIdx ?? 0) === phaseIdx) {
      tr.isBlueprint = false;
      tr.constructionState = 'complete';
    }
    if (tr.upgradeProjectId === projectId && (tr.upgradePhaseIdx ?? 0) === phaseIdx) {
      if (tr.crossoverBlueprint) {
        tr.hasCrossover = true;
        tr.crossoverBlueprint = undefined;
      }
      if (tr.tailBlueprint) {
        tr.isTailTrack = true;
        tr.hasCrossover = true;
        tr.tailBlueprint = undefined;
      }
      if (tr.upgradedTrackCountBlueprint) {
        tr.trackCount = tr.upgradedTrackCountBlueprint;
        tr.upgradedTrackCountBlueprint = undefined;
      }
      tr.upgradeBlueprintCost = undefined;
      tr.upgradeConstructionState = 'complete';
    }
  }

  for (const por of gameState.portals) {
    if (por.projectId === projectId && (por.phaseIdx ?? 0) === phaseIdx) {
      por.isBlueprint = false;
      por.constructionState = 'complete';
    }
  }

  for (const stn of gameState.stations) {
    if (stn.projectId === projectId && (stn.phaseIdx ?? 0) === phaseIdx) {
      stn.isBlueprint = false;
      stn.constructionState = 'complete';
    }
    for (const pl of stn.platforms || []) {
      if (pl.projectId === projectId && (pl.phaseIdx ?? 0) === phaseIdx) {
        pl.isBlueprint = false;
        pl.constructionState = 'complete';
      }
    }
    for (const r of stn.retailSpaces || []) {
      if (r.projectId === projectId && (r.phaseIdx ?? 0) === phaseIdx) {
        r.isBlueprint = false;
        r.constructionState = 'complete';
      }
    }
    for (const w of stn.washrooms || []) {
      if (w.projectId === projectId && (w.phaseIdx ?? 0) === phaseIdx) {
        w.isBlueprint = false;
        w.constructionState = 'complete';
      }
    }
    for (const c of stn.corridors || []) {
      if (c.projectId === projectId && (c.phaseIdx ?? 0) === phaseIdx) {
        c.isBlueprint = false;
        c.constructionState = 'complete';
      }
    }
  }

  for (const isl of gameState.safetyIslands) {
    if (isl.projectId === projectId && (isl.phaseIdx ?? 0) === phaseIdx) {
      isl.isBlueprint = false;
      isl.constructionState = 'complete';
    }
  }

  for (const lp of gameState.loops) {
    if (lp.projectId === projectId && (lp.phaseIdx ?? 0) === phaseIdx) {
      lp.isBlueprint = false;
      lp.constructionState = 'complete';
    }
  }

  for (const pr of gameState.parkRides) {
    if (pr.projectId === projectId && (pr.phaseIdx ?? 0) === phaseIdx) {
      pr.isBlueprint = false;
      pr.constructionState = 'complete';
    }
  }

  for (const kr of gameState.kissRides || []) {
    if (kr.projectId === projectId && (kr.phaseIdx ?? 0) === phaseIdx) {
      kr.isBlueprint = false;
      kr.constructionState = 'complete';
    }
  }

  for (const corr of gameState.trackCorridors || []) {
    if (corr.projectId === projectId && (corr.phaseIdx ?? 0) === phaseIdx) {
      corr.isBlueprint = false;
      corr.constructionState = 'complete';
      for (const dt of corr.costBreakdown.demolishedTiles || []) {
        const dti = idxOf(dt.x, dt.y);
        if (
          gameState.zoneArr[dti] === 2 ||
          gameState.zoneArr[dti] === 3 ||
          gameState.zoneArr[dti] === 4 ||
          gameState.zoneArr[dti] === 5
        ) {
          gameState.zoneArr[dti] = 1;
          gameState.densityArr[dti] = 0;
        }
      }
    }
  }

  for (const bt of gameState.busTerminals || []) {
    if (bt.projectId === projectId && (bt.phaseIdx ?? 0) === phaseIdx) {
      bt.isBlueprint = false;
      bt.constructionState = 'complete';
      completedBusTerminal = true;
    }
    if (bt.retailSpace?.projectId === projectId && (bt.retailSpace.phaseIdx ?? 0) === phaseIdx) {
      bt.retailSpace.isBlueprint = false;
      bt.retailSpace.constructionState = 'complete';
    }
  }

  return completedBusTerminal;
}

export interface ProjectTickResult {
  anyCompleted: boolean;
  messages: string[];
}

export function completeActiveProjectsNow(gameState: GameState): string[] {
  const messages: string[] = [];
  if (!gameState.projects || gameState.projects.length === 0) return messages;
  for (const proj of gameState.projects) {
    if (proj.status !== 'active') continue;
    let hadBusTerminal = false;
    proj.phases.forEach((ph, i) => {
      if (ph.status !== 'complete') {
        ph.status = 'complete';
        ph.remainingHours = 0;
        if (commitPhaseCompletion(gameState, proj.id, i)) {
          hadBusTerminal = true;
        }
      }
    });
    proj.status = 'complete';
    archiveMajorCapitalProject(gameState, proj);
    messages.push(
      hadBusTerminal
        ? `${proj.name} complete — Bus Terminal is now open for service.`
        : `${proj.name} construction complete and open for service!`
    );
  }
  return messages;
}

export function tickActiveProjects(
  gameState: GameState,
  dtHours: number
): ProjectTickResult {
  const messages: string[] = [];
  let anyCompleted = false;
  if (!gameState.projects || gameState.projects.length === 0) {
    return { anyCompleted: false, messages };
  }

  if (isSandboxInstantBuild(gameState)) {
    const flushed = completeActiveProjectsNow(gameState);
    if (flushed.length > 0) {
      return { anyCompleted: true, messages: flushed };
    }
  }

  for (const proj of gameState.projects) {
    if (proj.status !== 'active') continue;

    let phaseCompletedThisTick = false;
    for (let i = 0; i < proj.phases.length; i++) {
      const ph = proj.phases[i];
      if (ph.status !== 'building') continue;

      ph.remainingHours = Math.max(0, ph.remainingHours - dtHours);
      if (ph.remainingHours <= 0) {
        ph.status = 'complete';
        ph.remainingHours = 0;
        const hadBusTerminal = commitPhaseCompletion(gameState, proj.id, i);
        anyCompleted = true;
        phaseCompletedThisTick = true;

        const nextPhase = proj.phases.find((p, idx) => idx > i && p.status === 'queued');
        if (nextPhase) {
          nextPhase.status = 'building';
          messages.push(`${proj.name} — ${ph.name} complete & open! Starting ${nextPhase.name}.`);
        } else {
          proj.status = 'complete';
          archiveMajorCapitalProject(gameState, proj);
          messages.push(
            hadBusTerminal
              ? `${proj.name} complete — Bus Terminal is now open for service.`
              : `${proj.name} construction complete and open for service!`
          );
        }
      }
      break;
    }

    if (phaseCompletedThisTick && proj.phases.every((p) => p.status === 'complete')) {
      proj.status = 'complete';
      archiveMajorCapitalProject(gameState, proj);
    }
  }

  return { anyCompleted, messages };
}
