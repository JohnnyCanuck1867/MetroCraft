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
