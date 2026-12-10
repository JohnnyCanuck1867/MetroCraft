import {
  DEPOT_SPECS,
  GameState,
  GRID_H,
  GRID_W,
  StationPlatform,
  TileCoord,
  TransitMode,
} from '../types/game';
import { generateNewCity, idxOf, inBounds } from './cityGenerator';
import { getRouteAllocations } from './fleetMix';
import {
  getDepotReachableRailCoordSet,
  getStreetIntersectionName,
  isDepotConnectedToRoute,
  isRouteClosedLoop,
} from './pathfinding';
import {
  canPlaceDepotAt,
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
} from './simulation';
import { buildPlatformTiles } from './stations';

export type TutorialModuleId = 'bus' | 'streetcar' | 'lrt' | 'subway';
export type TutorialMode = TutorialModuleId | 'all';

export const TUTORIAL_MODULE_ORDER: TutorialModuleId[] = [
  'bus',
  'streetcar',
  'lrt',
  'subway',
];

export const TUTORIAL_MODULE_META: Record<
  TutorialModuleId,
  { title: string; subtitle: string; modeTag: string }
> = {
  bus: {
    title: 'Curbside Command',
    subtitle: 'Division, fleet, turnaround loop, local corridor & Express/Overnight overlay',
    modeTag: 'Bus',
  },
  streetcar: {
    title: 'Mixed-Traffic Rails',
    subtitle: 'Carhouse, Tier 0 yard lead track, safety islands & live streetcar route',
    modeTag: 'Streetcar',
  },
  lrt: {
    title: 'Skyway Flyer',
    subtitle: 'Tier 0 Light Rail Yard, 0 ↔ +1 viaduct ramp, +1 stations & LRV service',
    modeTag: 'Light Rail',
  },
  subway: {
    title: 'Deep Bore Academy',
    subtitle: 'Shallow (-1) tunnel, 0 ↔ -1 portal, stacked -2 station & prebuilt -2 line',
    modeTag: 'Subway',
  },
};

export interface TutorialBaseline {
  busDepots: number;
  busVehicles: number;
  busLoops: number;
  busClosedLocalRoutes: number;
  busActiveRoutes: number;
  busVariantRoutes: number;

  scDepots: number;
  scVehicles: number;
  scTracks: number;
  scStopsInfra: number;
  scActiveRoutes: number;

  lrtDepots: number;
  lrtVehicles: number;
  lrtElevTracks: number;
  lrtElevStations: number;
  lrtRamps: number;
  lrtActiveRoutes: number;

  subDepots: number;
  subVehicles: number;
  subPortals0M1: number;
  subTracksM1: number;
  subStationsM1: number;
  subActiveRoutes: number;
  subStackedStations: number;
  subTracksM2: number;
}

export interface TutorialSession {
  mode: TutorialMode;
  currentModule: TutorialModuleId;
  skippedCount: number;
  baseline: TutorialBaseline;
  prebuiltSubwayFocusTile?: TileCoord;
  prebuiltSubwayStationCoords?: TileCoord[];
}

export interface TutorialStepStatus {
  id: string;
  title: string;
  instruction: string;
  hintActionLabel?: string;
  hintTile?: TileCoord;
  completed: boolean;
}

function countVehiclesForMode(st: GameState, mode: TransitMode): number {
  let count = 0;
  for (const d of st.depots) {
    if (DEPOT_SPECS[d.specId]?.category === mode) {
      count += d.vehicles.length;
    }
  }
  return count;
}

function countActiveServicedRoutes(st: GameState, mode: TransitMode): number {
  let count = 0;
  for (const r of st.routes) {
    if (r.mode !== mode || r.isBlueprint) continue;
    const allocs = getRouteAllocations(st, r);
    const hasConnectedAlloc = allocs.some((a) => {
      if (a.peak + a.offPeak + a.night <= 0) return false;
      const dep = st.depots.find((d) => d.id === a.depotId);
      return Boolean(dep && isDepotConnectedToRoute(st, dep, r));
    });
    if (hasConnectedAlloc) {
      count++;
    }
  }
  return count;
}

export function captureTutorialBaseline(st: GameState): TutorialBaseline {
  return {
    busDepots: st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'bus').length,
    busVehicles: countVehiclesForMode(st, 'bus'),
    busLoops: st.loops.length,
    busClosedLocalRoutes: st.routes.filter(
      (r) =>
        r.mode === 'bus' &&
        (r.serviceType || 'Local') === 'Local' &&
        isRouteClosedLoop(st, r.path, 'bus').closed
    ).length,
    busActiveRoutes: countActiveServicedRoutes(st, 'bus'),
    busVariantRoutes: st.routes.filter(
      (r) =>
        r.mode === 'bus' &&
        (r.serviceType === 'Express' || r.serviceType === 'Night')
    ).length,

    scDepots: st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'streetcar').length,
    scVehicles: countVehiclesForMode(st, 'streetcar'),
    scTracks: st.tracks.filter((t) => t.mode === 'streetcar').length,
    scStopsInfra: st.safetyIslands.length + st.loops.length,
    scActiveRoutes: countActiveServicedRoutes(st, 'streetcar'),

    lrtDepots: st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'lrt').length,
    lrtVehicles: countVehiclesForMode(st, 'lrt'),
    lrtElevTracks: st.tracks.filter((t) => t.mode === 'lrt' && t.tier === 1).length,
    lrtElevStations: st.stations.filter((s) => s.tiers.includes(1)).length,
    lrtRamps: st.portals.filter((p) => p.kind === 'ramp').length,
    lrtActiveRoutes: countActiveServicedRoutes(st, 'lrt'),

    subDepots: st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'subway').length,
    subVehicles: countVehiclesForMode(st, 'subway'),
    subPortals0M1: st.portals.filter(
      (p) => (p.fromTier === 0 && p.toTier === -1) || (p.fromTier === -1 && p.toTier === 0)
    ).length,
    subTracksM1: st.tracks.filter((t) => t.mode === 'subway' && t.tier === -1).length,
    subStationsM1: st.stations.filter(
      (s) => s.platforms?.some((p) => p.tier === -1) || s.tiers.includes(-1)
    ).length,
    subActiveRoutes: countActiveServicedRoutes(st, 'subway'),
    subStackedStations: st.stations.filter(
      (s) =>
        Boolean(s.platforms?.some((p) => p.tier === -1)) &&
        Boolean(s.platforms?.some((p) => p.tier === -2))
    ).length,
    subTracksM2: st.tracks.filter((t) => t.mode === 'subway' && t.tier === -2).length,
  };
}

function findClearParcel(
  st: GameState,
  targetX: number,
  targetY: number,
  w = 1,
  h = 1
): TileCoord {
  for (let rad = 0; rad <= 8; rad++) {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const cx = targetX + dx;
        const cy = targetY + dy;
        if (w === 1 && h === 1) {
          if (!inBounds(cx, cy)) continue;
          const ti = idxOf(cx, cy);
          if (st.zoneArr[ti] !== 0 && st.roadTierArr[ti] === 0) {
            return { x: cx, y: cy };
          }
        } else if (canPlaceDepotAt(st, cx, cy, w, h).valid) {
          return { x: cx, y: cy };
        }
      }
    }
  }
  return { x: targetX, y: targetY };
}

export function seedPrebuiltSubwayScenario(st: GameState): {
  focusTile: TileCoord;
  stationCoords: TileCoord[];
} {
  // Build a clean operational Medium (-2) crosstown subway line just north of Downtown (row ~107)
  // with an Express Shaft (-1 1x1 box) at Central Interchange so the player can inspect & extend it.
  const lineY = 107;
  const yardPos = findClearParcel(st, 74, lineY - 1, 2, 2);

  const westCx = 81;
  const midCx = 128; // Near Downtown (dtX = 122), holds -2 platform + -1 Express Shaft
  const eastCx = 147;

  // Ensure station anchor tiles are clean non-road parcels
  const stationPositions = [westCx, midCx, eastCx].map((cx) => {
    const ti = idxOf(cx, lineY);
    if (st.zoneArr[ti] !== 0 && st.roadTierArr[ti] === 0) return { x: cx, y: lineY };
    return findClearParcel(st, cx, lineY, 1, 1);
  });

  // 1. Prebuilt Small Subway Yard + 2 Toronto Rocket 4-Car trains
  const yardId = 'tut_dep_sub_prebuilt';
  st.depots.push({
    id: yardId,
    specId: 'sub_sm',
    name: 'Westbound Subway Yard (Prebuilt)',
    x: yardPos.x,
    y: yardPos.y,
    w: 2,
    h: 2,
    vehicles: [
      { id: 'tut_veh_1', specId: 'tr_4car', status: 'in_service', servicingHoursLeft: 0, assignedRouteId: 'tut_rt_sub_m2' },
      { id: 'tut_veh_2', specId: 'tr_4car', status: 'in_service', servicingHoursLeft: 0, assignedRouteId: 'tut_rt_sub_m2' },
    ],
  });

  // Connect Yard (tier 0) -> 0 <-> -1 Portal -> -1 lead -> -1 <-> -2 Ramp -> West Terminal (-2)
  const portal0X = yardPos.x + 2;
  const portal0Y = lineY;
  st.portals.push({
    x: portal0X,
    y: portal0Y,
    x2: portal0X + 1,
    y2: portal0Y,
    dir: 'E',
    fromTier: 0,
    toTier: -1,
    kind: 'portal',
  });
  st.tracks.push({
    x: portal0X + 2,
    y: lineY,
    mode: 'subway',
    tier: -1,
    speed: 88,
    id: 'track_sub_1',
  });
  st.portals.push({
    x: portal0X + 3,
    y: lineY,
    x2: portal0X + 4,
    y2: lineY,
    dir: 'E',
    fromTier: -1,
    toTier: -2,
    kind: 'portal',
  });

  // Lay Medium (-2) subway tunnel from portal exit through all three stations (with Crossovers & Tail Track)
  const startTunnelX = Math.min(portal0X + 4, stationPositions[0].x - 1);
  const endTunnelX = stationPositions[2].x + 1;
  for (let x = startTunnelX; x <= endTunnelX; x++) {
    const isEastTail = x === endTunnelX;
    const isCrossoverTile =
      x === stationPositions[0].x + 1 ||
      x === stationPositions[2].x - 1 ||
      isEastTail;
    st.tracks.push({
      x,
      y: lineY,
      mode: 'subway',
      tier: -2,
      speed: 88,
      id: 'track_sub_2',
      trackCount: 2,
      hasCrossover: isCrossoverTile,
      isTailTrack: isEastTail,
    });
  }

  // Create 3 Prebuilt Stations on -2; Central station also includes a Shallow (-1) 1x1 Express Shaft
  const stationMeta = [
    { pos: stationPositions[0], name: `${getStreetIntersectionName(st, stationPositions[0].x, stationPositions[0].y)} (Prebuilt)`, hasShaft: false },
    { pos: stationPositions[1], name: 'Downtown Central (Express Shaft)', hasShaft: true },
    { pos: stationPositions[2], name: `${getStreetIntersectionName(st, stationPositions[2].x, stationPositions[2].y)} East`, hasShaft: false },
  ];

  const routePath: TileCoord[] = [];
  for (let x = stationPositions[0].x; x <= stationPositions[2].x; x++) {
    routePath.push({ x, y: lineY, tier: -2 });
  }

  stationMeta.forEach((sm, idx) => {
    const plat: StationPlatform = {
      id: `tut_plat_m2_${idx}`,
      tier: -2,
      anchorX: sm.pos.x,
      anchorY: lineY,
      orientation: 'H',
      slide: 0,
      tiles: buildPlatformTiles(sm.pos.x, lineY, 'H', 0),
    };
    st.stations.push({
      id: `tut_stn_m2_${idx}`,
      x: sm.pos.x,
      y: sm.pos.y,
      name: sm.name,
      tiers: [0, -2],
      platforms: [plat],
      shaftTiers: sm.hasShaft ? [-1] : [],
    });
  });

  // Prebuilt active Medium (-2) Subway Line
  st.routes.push({
    id: 'tut_rt_sub_m2',
    num: '2',
    branchLetter: '',
    parentId: null,
    name: 'Crosstown Medium (-2) Line',
    mode: 'subway',
    serviceType: 'Local',
    color: '#ec4899',
    divisionId: yardId,
    vehSpecId: 'tr_4car',
    fleetAllocations: [
      { depotId: yardId, specId: 'tr_4car', peak: 2, offPeak: 2, night: 0 },
    ],
    peakHeadway: 5,
    offPeakHeadway: 8,
    nightHeadway: 20,
    atc: true,
    path: routePath,
    stops: stationMeta.map((sm, idx) => ({
      id: `tut_stp_m2_${idx}`,
      x: sm.pos.x,
      y: lineY,
      tier: -2,
      name: sm.name,
      dirX: 1,
      dirY: 0,
      pathIdx: sm.pos.x - stationPositions[0].x,
    })),
  });
  st.nextRouteNum = Math.max(st.nextRouteNum, 3);

  rebuildLiveVehicles(st);
  recomputeAccessibilityAndDemand(st);

  return {
    focusTile: stationPositions[1],
    stationCoords: stationPositions,
  };
}

export function createTutorialSession(mode: TutorialMode): {
  gameState: GameState;
  session: TutorialSession;
  focusTile: TileCoord;
} {
  const st = generateNewCity('Kawartha Lakes', 'Kawartha Training Authority', 'sandbox', 42019);
  const initialModule: TutorialModuleId = mode === 'all' ? 'bus' : mode;
  let focusTile: TileCoord = {
    x: Math.floor(GRID_W * 0.48),
    y: Math.floor(GRID_H * 0.62),
  };
  let prebuiltSubwayStationCoords: TileCoord[] | undefined;

  if (mode === 'subway' || mode === 'all') {
    const seeded = seedPrebuiltSubwayScenario(st);
    prebuiltSubwayStationCoords = seeded.stationCoords;
    if (mode === 'subway') {
      focusTile = seeded.focusTile;
    }
  }

  return {
    gameState: st,
    focusTile,
    session: {
      mode,
      currentModule: initialModule,
      skippedCount: 0,
      baseline: captureTutorialBaseline(st),
      prebuiltSubwayFocusTile: prebuiltSubwayStationCoords?.[1],
      prebuiltSubwayStationCoords,
    },
  };
}

export function evaluateTutorialSteps(
  st: GameState,
  session: TutorialSession
): TutorialStepStatus[] {
  const b = session.baseline;

  if (session.currentModule === 'bus') {
    const busDepots = st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'bus').length;
    const busVeh = countVehiclesForMode(st, 'bus');
    const busClosedLocal = st.routes.filter(
      (r) =>
        r.mode === 'bus' &&
        (r.serviceType || 'Local') === 'Local' &&
        isRouteClosedLoop(st, r.path, 'bus').closed
    ).length;
    const busActive = countActiveServicedRoutes(st, 'bus');
    const busVariants = st.routes.filter(
      (r) =>
        r.mode === 'bus' &&
        (r.serviceType === 'Express' || r.serviceType === 'Night')
    ).length;

    return [
      {
        id: 'bus_depot',
        title: 'Build a Bus Division',
        instruction: 'Open Depots, pick Small Bus Division, drag onto a non-road parcel, and Confirm.',
        completed: busDepots > b.busDepots,
      },
      {
        id: 'bus_fleet',
        title: 'Purchase 4+ Buses',
        instruction: 'Select your Bus Division in Depots and buy at least 4 buses (e.g., Nova Bus LFS40).',
        completed: busVeh >= b.busVehicles + 4,
      },
      {
        id: 'bus_loop',
        title: 'Place a Turnaround Loop',
        instruction: 'Open Build → Turnaround Loop / Terminal and place it on a non-road tile along your route end.',
        completed: st.loops.length > b.busLoops,
      },
      {
        id: 'bus_route',
        title: 'Draw & Close a Local Bus Route',
        instruction: 'Open Routes → + Bus, trace waypoints along roads/loops, and close the loop (or Auto-Finish).',
        completed: busClosedLocal > b.busClosedLocalRoutes,
      },
      {
        id: 'bus_dispatch',
        title: 'Assign Buses into Service',
        instruction: 'Open your route in Routes and click Assign Vehicles to launch buses onto the street.',
        completed: busActive > b.busActiveRoutes,
      },
      {
        id: 'bus_overlay',
        title: 'Create Express or Overnight Overlay',
        instruction: 'On your closed Local route, click Create Express Service or Create Overnight Service.',
        completed: busVariants > b.busVariantRoutes,
      },
    ];
  }

  if (session.currentModule === 'streetcar') {
    const scDepotsList = st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'streetcar');
    const scVeh = countVehiclesForMode(st, 'streetcar');
    const scTracks = st.tracks.filter((t) => t.mode === 'streetcar').length;
    const yardConnectedToTrack = scDepotsList.some(
      (d) => getDepotReachableRailCoordSet(st, d, 'streetcar').size >= 4
    );
    const scInfra = st.safetyIslands.length + st.loops.length;
    const scActive = countActiveServicedRoutes(st, 'streetcar');

    return [
      {
        id: 'sc_depot',
        title: 'Build a Streetcar Carhouse',
        instruction: 'Open Depots → Small Streetcar Carhouse and place it on a non-road parcel next to a street.',
        completed: scDepotsList.length > b.scDepots,
      },
      {
        id: 'sc_fleet',
        title: 'Purchase 2+ Streetcars',
        instruction: 'Buy at least 2 streetcars (CLRV, ALRV, or Flexity Outlook) in your Carhouse.',
        completed: scVeh >= b.scVehicles + 2,
      },
      {
        id: 'sc_track',
        title: 'Lay Streetcar Track & Yard Lead',
        instruction: 'Open Build → lay 6+ Streetcar Track tiles starting adjacent to your Carhouse perimeter.',
        completed: scTracks >= b.scTracks + 6 && yardConnectedToTrack,
      },
      {
        id: 'sc_infra',
        title: 'Place a Safety Island or Loop',
        instruction: 'Add a non-road Streetcar Safety Island (speeds boarding) or Turnaround Loop at your terminal.',
        completed: scInfra > b.scStopsInfra,
      },
      {
        id: 'sc_dispatch',
        title: 'Open & Dispatch Streetcar Route',
        instruction: 'Routes → + Streetcar, trace your tracked corridor, and Assign Vehicles.',
        completed: scActive > b.scActiveRoutes,
      },
    ];
  }

  if (session.currentModule === 'lrt') {
    const lrtDepotsList = st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'lrt');
    const lrtVeh = countVehiclesForMode(st, 'lrt');
    const lrtElevTracksList = st.tracks.filter((t) => t.mode === 'lrt' && t.tier === 1);
    const lrtElevTrackKeys = new Set(lrtElevTracksList.map((t) => `${t.x},${t.y}`));
    const lrtElevStations = st.stations.filter((s) => s.tiers.includes(1)).length;
    const lrtRamps = st.portals.filter((p) => p.kind === 'ramp').length;
    const yardReachesElev = lrtDepotsList.some((d) => {
      const reach = getDepotReachableRailCoordSet(st, d, 'lrt');
      for (const k of reach) {
        if (lrtElevTrackKeys.has(k)) return true;
      }
      return false;
    });
    const lrtActive = countActiveServicedRoutes(st, 'lrt');

    return [
      {
        id: 'lrt_depot',
        title: 'Build a Light Rail Yard',
        instruction: 'Open Depots → Small Light Rail Yard and place it on a non-road parcel.',
        completed: lrtDepotsList.length > b.lrtDepots,
      },
      {
        id: 'lrt_fleet',
        title: 'Purchase 2+ Light Rail Vehicles',
        instruction: 'Buy at least 2 Flexity Freedom or Citadis Spirit LRVs in your Light Rail Yard.',
        completed: lrtVeh >= b.lrtVehicles + 2,
      },
      {
        id: 'lrt_elev',
        title: 'Build +1 Elevated Guideway & 2+ Stations',
        instruction: 'Build 6+ Elevated LRT Guideway (+1) tiles and place 2+ Elevated Station (+1) stops.',
        completed:
          lrtElevTracksList.length >= b.lrtElevTracks + 6 &&
          lrtElevStations >= b.lrtElevStations + 2,
      },
      {
        id: 'lrt_ramp',
        title: 'Connect Yard (0) to +1 Guideway via Ramp',
        instruction: 'Use At-Grade Dedicated ROW Track (0) from your Yard into a 0 ↔ +1 Viaduct Ramp onto your +1 guideway.',
        completed: lrtRamps > b.lrtRamps && yardReachesElev,
      },
      {
        id: 'lrt_dispatch',
        title: 'Certify Termini & Assign LRT Fleet',
        instruction:
          'Place a Crossover Switch (✕) between the last 2 stations (or a Tail Track stub), draw Routes → + LRT along +1 stations, then Assign Vehicles.',
        completed: lrtActive > b.lrtActiveRoutes,
      },
    ];
  }

  // Subway & 3D Jenga Tutorial
  const subDepotsList = st.depots.filter((d) => DEPOT_SPECS[d.specId]?.category === 'subway');
  const subVeh = countVehiclesForMode(st, 'subway');
  const portals0M1 = st.portals.filter(
    (p) => (p.fromTier === 0 && p.toTier === -1) || (p.fromTier === -1 && p.toTier === 0)
  ).length;
  const tracksM1 = st.tracks.filter((t) => t.mode === 'subway' && t.tier === -1).length;
  const stationsM1 = st.stations.filter(
    (s) => s.platforms?.some((p) => p.tier === -1) || s.tiers.includes(-1)
  ).length;
  const subActive = countActiveServicedRoutes(st, 'subway');
  const stackedStations = st.stations.filter(
    (s) =>
      Boolean(s.platforms?.some((p) => p.tier === -1)) &&
      Boolean(s.platforms?.some((p) => p.tier === -2))
  ).length;
  const tracksM2 = st.tracks.filter((t) => t.mode === 'subway' && t.tier === -2).length;

  // Check if player connected a -2 line or station to the prebuilt -2 network
  const prebuiltCoords = session.prebuiltSubwayStationCoords || [];
  const playerSubTracksM2Count = tracksM2 - b.subTracksM2;
  const playerExtendedPrebuilt =
    playerSubTracksM2Count >= 2 &&
    prebuiltCoords.some((pc) => {
      // Check if any player-built stacked station or new route reaches a prebuilt -2 station
      return st.routes.some(
        (r) =>
          r.id !== 'tut_rt_sub_m2' &&
          r.mode === 'subway' &&
          r.path.some((pt) => Math.abs(pt.x - pc.x) + Math.abs(pt.y - pc.y) <= 2)
      );
    });

  return [
    {
      id: 'sub_shallow',
      title: 'Build Shallow (-1) Yard, Portal & Station',
      instruction:
        'Check -1/-2 layers in Utility Rail. Build a new Subway Yard (0), 0 ↔ -1 Portal, 4+ Shallow (-1) tracks, and a -1 Underground Station.',
      hintActionLabel: session.prebuiltSubwayFocusTile ? 'Inspect Prebuilt -2' : undefined,
      hintTile: session.prebuiltSubwayFocusTile,
      completed:
        subDepotsList.length > b.subDepots &&
        portals0M1 > b.subPortals0M1 &&
        tracksM1 >= b.subTracksM1 + 4 &&
        stationsM1 >= b.subStationsM1 + 1,
    },
    {
      id: 'sub_shallow_route',
      title: 'Open Shallow (-1) Subway Service',
      instruction:
        'Place Crossover Switches (✕) or Tail Track stubs at open ends, buy trains in your Yard, draw a -1 Subway route, and Assign Vehicles.',
      completed: subVeh >= b.subVehicles + 1 && subActive > b.subActiveRoutes,
    },
    {
      id: 'sub_jenga',
      title: 'Stack -2 Platform in 3D Jenga Box',
      instruction:
        'Select Underground Subway Station, tap your -1 station, switch to -2 Medium tier, place an overlapping 3×1 platform, and Confirm.',
      completed: stackedStations > b.subStackedStations,
    },
    {
      id: 'sub_extend',
      title: 'Connect -2 Tunnel to Prebuilt Line',
      instruction:
        'Lay Medium (-2) Tunnel linking your upgraded station into the prebuilt -2 corridor (see Downtown Central Express Shaft) and run a route through it.',
      hintActionLabel: session.prebuiltSubwayFocusTile ? 'Locate -2 Corridor' : undefined,
      hintTile: session.prebuiltSubwayFocusTile,
      completed: stackedStations > b.subStackedStations && playerExtendedPrebuilt,
    },
  ];
}
