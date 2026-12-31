import { GameState, INFRA_SPECS } from '../types/game';
import { computeStationBoxDeltaCost } from './stations';
import { computeBusTerminalDraftDeltaCost, TERMINAL_KR_COST } from './terminals';

export const BUILD_TIME_HOURS_TESTING = 1.0;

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
