import {
  ArchivedInfraProject,
  BusTerminal,
  CapitalProject,
  GameState,
  INFRA_SPECS,
  Station,
  TrackCorridor,
  TransitMode,
} from '../../types/game';
import { TILE_METERS, sampleSubLegPolyline } from './trackCurveGeometry';

export function archiveMajorCorridorProject(
  st: GameState,
  corridor: TrackCorridor,
  specName: string
): void {
  if (!st.archivedProjects) st.archivedProjects = [];
  if (st.archivedProjects.some((p) => p.id === `arch-${corridor.id}`)) return;
  const km = +(corridor.totalLengthM / 1000).toFixed(2);
  const pts = corridor.subLegs.flatMap((l) => sampleSubLegPolyline(l, 0.8));
  const entry: ArchivedInfraProject = {
    id: `arch-${corridor.id}`,
    name: `${specName} (${km} km)`,
    mode: corridor.mode,
    completedDay: st.day,
    description: `${corridor.trackCount}-track alignment (${km} km)${
      corridor.minRadiusM ? `, min curve radius ${corridor.minRadiusM}m (${corridor.civilMaxSpeed} km/h max)` : ', tangent straightway'
    }${corridor.costBreakdown.bridgeTiles.length > 0 ? `, includes ${corridor.costBreakdown.bridgeTiles.length}-tile viaduct/bridge` : ''}${
      corridor.costBreakdown.demolishedTiles.length > 0 ? `, cleared ${corridor.costBreakdown.demolishedTiles.length} ROW parcels` : ''
    }.`,
    costBreakdown: {
      trackBoring: corridor.costBreakdown.trackBoring,
      demolition: corridor.costBreakdown.demolition,
      structures: corridor.costBreakdown.structures,
      stationsAndTerminals: 0,
      total: corridor.costBreakdown.total,
    },
    miniPathPoints: pts.slice(0, 64),
    trackCount: corridor.trackCount,
    minRadiusM: corridor.minRadiusM,
    lengthKm: km,
  };
  st.archivedProjects.unshift(entry);
}

export function archiveMajorCapitalProject(st: GameState, project: CapitalProject): void {
  if (!st.archivedProjects) st.archivedProjects = [];
  if (st.archivedProjects.some((p) => p.id === `arch-${project.id}`)) return;

  let trackBoring = 0;
  let demolition = 0;
  let structures = 0;
  let stationsAndTerminals = 0;
  let stationCount = 0;
  let minRadiusM: number | null = null;
  let lengthM = 0;
  const pts: { x: number; y: number }[] = [];

  for (const c of st.trackCorridors || []) {
    if (c.projectId === project.id) {
      trackBoring += c.costBreakdown.trackBoring;
      demolition += c.costBreakdown.demolition;
      structures += c.costBreakdown.structures;
      lengthM += c.totalLengthM;
      if (c.minRadiusM && (minRadiusM === null || c.minRadiusM < minRadiusM)) {
        minRadiusM = c.minRadiusM;
      }
      pts.push(...c.subLegs.flatMap((l) => sampleSubLegPolyline(l, 0.9)));
    }
  }
  for (const t of st.tracks) {
    if (t.projectId === project.id && !t.corridorId) {
      const sp = INFRA_SPECS[t.id];
      trackBoring += sp?.costPerTile || 1.0;
      lengthM += TILE_METERS;
      pts.push({ x: t.x + 0.5, y: t.y + 0.5 });
    }
    if (t.upgradeProjectId === project.id && t.upgradeBlueprintCost) {
      structures += t.upgradeBlueprintCost;
    }
  }
  for (const s of st.stations) {
    if (s.projectId === project.id) {
      stationCount++;
      stationsAndTerminals += (s.platforms?.length || 1) * 6.5;
      pts.push({ x: s.x + 0.5, y: s.y + 0.5 });
    }
  }
  for (const bt of st.busTerminals || []) {
    if (bt.projectId === project.id) {
      stationCount++;
      stationsAndTerminals += bt.tiles.length * (INFRA_SPECS.bus_terminal.costPerTile || 1.35);
      if (bt.tiles[0]) pts.push({ x: bt.tiles[0].x + 0.5, y: bt.tiles[0].y + 0.5 });
    }
  }

  const total = +(
    Math.max(project.estimatedCost || 0, trackBoring + demolition + structures + stationsAndTerminals)
  ).toFixed(2);
  if (total < 1.5 && stationCount === 0 && pts.length < 3) return; // Skip tiny edits

  st.archivedProjects.unshift({
    id: `arch-${project.id}`,
    name: project.name,
    mode: project.mode,
    completedDay: st.day,
    description: `${project.phases.length}-phase ${project.mode.toUpperCase()} capital project${
      stationCount > 0 ? ` featuring ${stationCount} station/terminal hub${stationCount > 1 ? 's' : ''}` : ''
    }${lengthM > 0 ? ` across ${(lengthM / 1000).toFixed(2)} km of track` : ''}.`,
    costBreakdown: {
      trackBoring: +trackBoring.toFixed(2),
      demolition: +demolition.toFixed(2),
      structures: +structures.toFixed(2),
      stationsAndTerminals: +stationsAndTerminals.toFixed(2),
      total,
    },
    miniPathPoints: pts.slice(0, 64),
    stationCount,
    minRadiusM,
    lengthKm: +(lengthM / 1000).toFixed(2),
  });
}

export function archiveCompletedBusTerminal(st: GameState, terminal: BusTerminal): void {
  if (!st.archivedProjects) st.archivedProjects = [];
  const totalCost = +(terminal.tiles.length * (INFRA_SPECS.bus_terminal.costPerTile || 1.35)).toFixed(2);
  if (terminal.tiles.length < 2) return;
  const id = `arch-term-${terminal.id}`;
  if (st.archivedProjects.some((p) => p.id === id)) return;
  st.archivedProjects.unshift({
    id,
    name: `${terminal.name} (Bus Terminal)`,
    mode: 'bus',
    completedDay: st.day,
    description: `${terminal.tiles.length}-bay off-street bus terminal${
      terminal.stationTiles?.length ? ' with enclosed rail interchange transfer' : ''
    } (${terminal.speedLimitKmh ?? st.busTerminalSpeedLimit ?? 15} km/h bay speed).`,
    costBreakdown: {
      trackBoring: 0,
      demolition: 0,
      structures: 0,
      stationsAndTerminals: totalCost,
      total: totalCost,
    },
    miniPathPoints: terminal.tiles.map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 })),
    stationCount: 1,
  });
}

export function archiveCompletedStation(st: GameState, station: Station, estCost: number): void {
  if (!st.archivedProjects) st.archivedProjects = [];
  if (estCost < 2.0) return;
  const id = `arch-stn-${station.id}`;
  if (st.archivedProjects.some((p) => p.id === id)) return;
  const platCount = station.platforms?.length || 1;
  const isSub = station.tiers.some((t) => t < 0);
  const isElev = station.tiers.some((t) => t === 1);
  const mode: TransitMode = isSub ? 'subway' : isElev ? 'lrt' : 'streetcar';
  st.archivedProjects.unshift({
    id,
    name: `${station.name} Station`,
    mode,
    completedDay: st.day,
    description: `${platCount > 1 ? 'Multi-level ' : ''}station on tiers ${station.tiers.join(', ')}${
      station.platforms?.length ? ` (${station.platforms.length}× 3×1 platforms)` : ''
    }.`,
    costBreakdown: {
      trackBoring: 0,
      demolition: 0,
      structures: 0,
      stationsAndTerminals: +estCost.toFixed(2),
      total: +estCost.toFixed(2),
    },
    miniPathPoints: station.platforms?.length
      ? station.platforms.flatMap((p) => p.tiles.map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 })))
      : [{ x: station.x + 0.5, y: station.y + 0.5 }],
    stationCount: 1,
  });
}
