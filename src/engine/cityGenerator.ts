import {
  CANADIAN_STREETS,
  DEFAULT_AGENCY_SETTINGS,
  DEFAULT_NEIGHBOURHOOD_PALETTE,
  DEFAULT_ROUTE_COLORS,
  DistrictScaleMode,
  GameMode,
  GameState,
  GRID_H,
  GRID_W,
  POI,
  TOTAL_TILES,
} from '../types/game';
import { APP_VERSION } from '../version';
import { createDefaultServiceScheduleByDay } from './schedule';
import {
  placeAirportComplex,
  placeAirportConventionCentreOnParkway,
  placeCivicPoisAndSchools,
  placeFerryTerminalsAndRoute,
  placePortComplex,
  placeUnionHub,
  placeUniversityComplex,
} from './city/campusAndPoiGen';
import { finalizeSingleRunwayServiceFences } from './city/airportParkwayStubs';
import { createCorridorManifest, realizeCorridorManifest } from './city/corridorManifest';
import {
  CityGridBuffers,
  computeCityPopulation,
  computeWaterFerryPath,
  idxOf,
  inBounds,
  mulberry32,
} from './city/genHelpers';
import { classifyRegionalCrossings } from './city/roadAndCrossingHelpers';
import {
  placeBeachesMarinaAndIslandLife,
  placeLakeshoreMarina,
} from './city/islandAndBeachGen';
import { createReservationMask } from './city/macroReservation';
import { alignPortInternalSpurs } from './city/portGen';
import { generateRegionalRailLines } from './city/regionalRailGen';
import { finalizeRoadAndRailNetwork } from './city/roadGridGen';
import { placePhase1BSuperParcels } from './city/superParcelGen';
import { subdivideSuperblocksAndConnectStubs } from './city/superblockSubdiv';
import {
  applyAirportDistrictApron,
  createTerrainContext,
  populateTerrainIslandsAndZoning,
} from './city/terrainAndZoningGen';
import {
  generateCityNeighbourhoods,
  getNeighbourhoodAtTile,
} from './city/neighbourhoodGen';

export { idxOf, inBounds, mulberry32, computeCityPopulation, computeWaterFerryPath };

export function generateNewCity(
  cityName: string,
  agencyName: string,
  gameMode: GameMode,
  seed: number,
  options?: { enableRedevelopments?: boolean; districtScale?: DistrictScaleMode }
): GameState {
  const rng = mulberry32(Number(seed) || 195403);
  const enableRedevelopments = options?.enableRedevelopments ?? true;
  const districtScale: DistrictScaleMode = options?.districtScale ?? 'standard';

  const zoneArr = new Array<number>(TOTAL_TILES).fill(1);
  const densityArr = new Array<number>(TOTAL_TILES).fill(0);
  const roadTierArr = new Array<number>(TOTAL_TILES).fill(0);
  const roadGradeArr = new Array<number>(TOTAL_TILES).fill(0);
  const roadAxisArr = new Array<string>(TOTAL_TILES).fill('');
  const regionalRowArr = new Array<number>(TOTAL_TILES).fill(0);
  const elevArr = new Array<number>(TOTAL_TILES).fill(12);
  const demandArr = new Array<number>(TOTAL_TILES).fill(0);
  const congArr = new Array<number>(TOTAL_TILES).fill(0.1);
  const accArr = new Array<number>(TOTAL_TILES).fill(0);
  const todArr = new Array<number>(TOTAL_TILES).fill(0);

  const hStreetNames = new Array<string>(GRID_H).fill('');
  const vStreetNames = new Array<string>(GRID_W).fill('');
  const highwayNames: Record<string, string> = {};

  const uniqueStreets = Array.from(new Set(CANADIAN_STREETS));
  const shuffledStreets = [...uniqueStreets].sort(() => rng() - 0.5);
  for (let y = 0; y < GRID_H; y++) {
    const base = shuffledStreets[y % shuffledStreets.length];
    hStreetNames[y] = `${base}${y % 3 === 0 ? ' Ave' : ' St'}`;
  }
  for (let x = 0; x < GRID_W; x++) {
    const base = shuffledStreets[(x + Math.floor(shuffledStreets.length / 2)) % shuffledStreets.length];
    vStreetNames[x] = `${base}${x % 2 === 0 ? ' St' : ' Rd'}`;
  }

  const dtX = Math.floor(GRID_W * 0.48);
  const dtY = Math.floor(GRID_H * 0.62);
  const bridges: { x: number; y: number; axis: string; tier: number }[] = [];

  const terrainCtx = createTerrainContext(rng, dtX, dtY);

  const islandTileSet = new Set<number>();
  const buf: CityGridBuffers = {
    cityName,
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr,
    elevArr,
    demandArr,
    congArr,
    accArr,
    todArr,
    islandTileSet,
    airportTileSet: new Set<number>(),
    airportClearwaySet: new Set<number>(),
    airportApproachSet: new Set<number>(),
    universityTileSet: new Set<number>(),
    portTileSet: new Set<number>(),
    airportFrontageSet: new Set<number>(),
    portFrontageSet: new Set<number>(),
    highwayBufferSet: new Set<number>(),
    midfieldLoopCellSet: new Set<number>(),
    oneWayRoadDirs: {},
    airportFenceEdges: [],
    bridges,
    hStreetNames,
    vStreetNames,
    highwayNames,
    shuffledStreets,
    getBayShoreY: terrainCtx.getBayShoreY,
  };

  // Sync CorridorManifest early so zoning corridorBoost aligns with planned arterials & highways
  const corridorManifest = createCorridorManifest(buf);
  buf.plannedHighways = {
    hY: corridorManifest.hHighway.coord,
    vX: corridorManifest.vHighway.coord,
    vMaxY: corridorManifest.southHighwayTerminusY - 1,
    rampXs: corridorManifest.rampXs,
    rampYs: corridorManifest.rampYs,
    hYByX: corridorManifest.hHighway.coordByPos,
    vXByY: corridorManifest.vHighway.coordByPos,
  };
  buf.plannedArterials = {
    hYs: corridorManifest.hArterials.map((a) => a.baseCoord),
    vXs: corridorManifest.vArterials.map((a) => a.baseCoord),
  };

  populateTerrainIslandsAndZoning(buf, terrainCtx, corridorManifest);

  // Initialize reservation mask & stub registry for Reserve -> Rail First -> Skeleton -> Subdivide pipeline
  buf.reservationMask = createReservationMask(zoneArr, islandTileSet);
  buf.connectorStubs = [];
  buf.isPreRoadPhase = true;

  // Phase 1A: Regional Rail & Union Hub FIRST, followed by Macro Facilities & Shoreline Docks
  const pois: POI[] = [];
  const unionInfo = placeUnionHub(buf, pois);
  const regionalLines = generateRegionalRailLines(buf, unionInfo);
  const { airportComplex, airportAnchor } = placeAirportComplex(buf);
  placeAirportConventionCentreOnParkway(buf, pois, airportComplex);
  const { universityComplex, universityAnchor } = placeUniversityComplex(buf);
  const { ferryTerminals, ferryCalc, ferryRoutes } = placeFerryTerminalsAndRoute(buf, pois);
  placeLakeshoreMarina(buf, pois);
  buf.isPreRoadPhase = false;

  // Phase 2: Realize Arterial/Highway Skeleton + Shared River Bridges + High-Tier Portal Connectors
  realizeCorridorManifest(buf, corridorManifest);

  // Phase 1B: Reserve > 4x4 Super-Parcels (Anchor Major Parks, Metro Zoo, Exhibition, Malls)
  const anchorParks = placePhase1BSuperParcels(buf, pois);

  // Phase 3: Subdivide bounded superblocks into Collectors/Locals & connect remaining ConnectorStubs
  subdivideSuperblocksAndConnectStubs(buf, corridorManifest);
  const portComplex = placePortComplex(buf);
  alignPortInternalSpurs(buf, portComplex);

  // Phase 4: Fit <= 4x4 Civic POIs/Schools/Pocket Parks, run Single Finalize Pass, classify crossings & beaches
  const schools = placeCivicPoisAndSchools(
    buf,
    pois,
    anchorParks,
    airportComplex,
    airportAnchor,
    universityComplex,
    universityAnchor,
    portComplex
  );

  finalizeRoadAndRailNetwork(buf, {
    manifest: corridorManifest,
    airportComplex,
    universityComplex,
    portComplex,
    unionSpot: unionInfo.unionSpot,
    regionalLines,
  });
  finalizeSingleRunwayServiceFences(buf, airportComplex);

  // Enforce city-wide unique street base names across all realized H and V road lines
  // so no two streets share a base name (prevents crossing duplicates like Greenwood St x Greenwood St).
  {
    const hasRoadH = new Array<boolean>(GRID_H).fill(false);
    const hasRoadV = new Array<boolean>(GRID_W).fill(false);
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) {
        const ti = idxOf(x, y);
        const rt = roadTierArr[ti];
        if (rt <= 0 || rt === 5 || rt === 6) continue;
        const ax = roadAxisArr[ti];
        if (ax === 'H') hasRoadH[y] = true;
        else if (ax === 'V') hasRoadV[x] = true;
      }
    }
    const baseOf = (raw: string) =>
      raw
        .replace(/\s+(St|Ave|Rd|Blvd|Dr|Pkwy|Cres|Ln|Ct|Way|Pl|Terr|Cir|East|West|North|South|E|W|N|S)\.?$/i, '')
        .trim()
        .toLowerCase();
    const suffixOf = (raw: string, fallback: string) => {
      const m = raw.match(/\s+(St|Ave|Rd|Blvd|Dr|Pkwy|Cres|Ln|Ct|Way|Pl|Terr|Cir)\.?$/i);
      return m ? m[0] : fallback;
    };
    const usedBases = new Set<string>();
    const pool = [...shuffledStreets];
    const dirs = ['North', 'South', 'East', 'West'];
    let poolCursor = 0;
    const claimUnique = (raw: string, fallbackSuffix: string): string => {
      const curBase = baseOf(raw);
      if (curBase && !usedBases.has(curBase)) {
        usedBases.add(curBase);
        return raw;
      }
      const suf = suffixOf(raw, fallbackSuffix);
      while (poolCursor < pool.length) {
        const cand = pool[poolCursor++];
        const cb = cand.toLowerCase();
        if (!usedBases.has(cb)) {
          usedBases.add(cb);
          return `${cand}${suf}`;
        }
      }
      // Only reached if a city realizes more distinct streets than CANADIAN_STREETS
      for (let round = 0; round < dirs.length; round++) {
        const d = dirs[round];
        for (const cand of pool) {
          const qualified = `${cand} ${d}`;
          const qb = qualified.toLowerCase();
          if (!usedBases.has(qb)) {
            usedBases.add(qb);
            return `${qualified}${suf}`;
          }
        }
      }
      return raw;
    };
    for (let y = 0; y < GRID_H; y++) {
      if (!hasRoadH[y]) continue;
      hStreetNames[y] = claimUnique(hStreetNames[y] || '', y % 3 === 0 ? ' Ave' : ' St');
    }
    for (let x = 0; x < GRID_W; x++) {
      if (!hasRoadV[x]) continue;
      vStreetNames[x] = claimUnique(vStreetNames[x] || '', x % 2 === 0 ? ' St' : ' Rd');
    }
  }

  // Name secondary separate 1-runway airport after the highest-tier named city arterial within 15 tiles
  // (explicitly skipping provincial highways/ramps and self-referential "Airport"/"Airfield" names).
  if (airportComplex?.secondaryAnchor) {
    const sa = airportComplex.secondaryAnchor;
    let bestTier = 0;
    let bestDist = Infinity;
    let bestRoadName = '';
    const rMax = 15;
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist > rMax) continue;
        const nx = sa.x + dx;
        const ny = sa.y + dy;
        if (!inBounds(nx, ny)) continue;
        const ti = idxOf(nx, ny);
        const tier = roadTierArr[ti];
        if (tier < 1 || tier > 4) continue; // city roads only — skip highways (5) & ramps (6)
        const ax = roadAxisArr[ti];
        const rawName =
          ax === 'V'
            ? vStreetNames[nx] || hStreetNames[ny] || ''
            : hStreetNames[ny] || vStreetNames[nx] || '';
        if (!rawName) continue;
        if (/airport|airfield|concourse|regional|municipal/i.test(rawName)) continue;
        if (tier > bestTier || (tier === bestTier && dist < bestDist)) {
          bestTier = tier;
          bestDist = dist;
          bestRoadName = rawName;
        }
      }
    }
    if (bestRoadName) {
      const rootName = bestRoadName
        .replace(/\s+(St|Ave|Rd|Blvd|Dr|Pkwy|Cres|Ln|Ct|Way|Pl|Terr|Cir|East|West|North|South|E|W|N|S)\.?$/i, '')
        .trim();
      const suffix = rng() < 0.5 ? 'Airfield' : 'Field';
      const finalName = `${rootName || bestRoadName} ${suffix}`;
      airportComplex.secondaryName = finalName;
      const secPoi = pois.find(
        (p) => p.type === 'airport' && p.x === sa.x && p.y === sa.y
      );
      if (secPoi) secPoi.name = finalName;
    }
  }

  const regionalCrossings = classifyRegionalCrossings({
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    dtX,
    dtY,
  });

  const mainlinePath = regionalLines[0]?.path || [];
  const allRegionalStations: { x: number; y: number; name: string; isUnion?: boolean }[] = [];
  const seenRegStn = new Set<string>();
  for (const rl of regionalLines) {
    for (const rs of rl.stations) {
      const k = `${rs.x},${rs.y}`;
      if (!seenRegStn.has(k)) {
        seenRegStn.add(k);
        allRegionalStations.push(rs);
      }
    }
  }

  const { beachTiles, islandTiles, footpathPolylines } = placeBeachesMarinaAndIslandLife(
    buf,
    pois,
    ferryTerminals,
    anchorParks
  );

  const initialStations = [
    {
      id: 'st_union',
      x: unionInfo.unionSpot.x,
      y: unionInfo.unionSpot.y,
      name: unionInfo.unionName,
      tiers: [0],
      isUnion: true,
    },
  ];

  if (buf.highwayBufferSet) {
    buf.highwayBufferSet.forEach((ti) => {
      if (zoneArr[ti] !== 0 && roadTierArr[ti] === 0) {
        zoneArr[ti] = 1;
        densityArr[ti] = 0;
      }
    });
  }
  if (airportComplex?.midfieldLoopCells) {
    for (const ct of airportComplex.midfieldLoopCells) {
      if (!inBounds(ct.x, ct.y)) continue;
      const ti = idxOf(ct.x, ct.y);
      if (zoneArr[ti] !== 0 && roadTierArr[ti] === 0) {
        zoneArr[ti] = 1;
        densityArr[ti] = 0;
      }
    }
  }

  applyAirportDistrictApron(buf, airportComplex, pois, terrainCtx.fbm2, terrainCtx.noiseSeedB);

  const protectedTileSet = new Set<number>();
  if (buf.airportClearwaySet) {
    for (const ti of buf.airportClearwaySet) protectedTileSet.add(ti);
  }
  if (buf.airportApproachSet) {
    for (const ti of buf.airportApproachSet) protectedTileSet.add(ti);
  }
  if (airportComplex) {
    const addRectPad = (r?: { x: number; y: number; w: number; h: number }) => {
      if (!r) return;
      for (let py = r.y - 1; py <= r.y + r.h; py++) {
        for (let px = r.x - 1; px <= r.x + r.w; px++) {
          if (inBounds(px, py)) protectedTileSet.add(idxOf(px, py));
        }
      }
    };
    addRectPad(airportComplex.runwayRect);
    addRectPad(airportComplex.terminalRect);
    for (const r of airportComplex.runwayRects || []) addRectPad(r);
    for (const r of airportComplex.terminalRects || []) addRectPad(r);
    for (const t of airportComplex.tiles || []) {
      if (inBounds(t.x, t.y)) protectedTileSet.add(idxOf(t.x, t.y));
    }
  }

  const { neighbourhoods, neighbourhoodArr } = generateCityNeighbourhoods({
    seed,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    regionalRowArr,
    regionalLines,
    portComplex,
    ferryTerminals,
    pois,
    majorParks: anchorParks.map((ap) => ({
      rect: { x: ap.x, y: ap.y, w: ap.w, h: ap.h },
    })),
    universityComplex,
    protectedTileSet,
    scale: districtScale,
  });

  // Prioritize the enclosing neighbourhood name (normal regional name) for any secondary separate airfield
  if (airportComplex?.secondaryAnchor) {
    const sa = airportComplex.secondaryAnchor;
    const enclosingWard = getNeighbourhoodAtTile(
      { neighbourhoods, neighbourhoodArr },
      sa.x,
      sa.y
    );
    if (
      enclosingWard?.name &&
      !/airport|airfield|concourse|regional|municipal/i.test(enclosingWard.name)
    ) {
      const existingSuffix =
        airportComplex.secondaryName && /\bField$/i.test(airportComplex.secondaryName)
          ? 'Field'
          : 'Airfield';
      const finalName = `${enclosingWard.name} ${existingSuffix}`;
      airportComplex.secondaryName = finalName;
      const secPoi = pois.find(
        (p) => p.type === 'airport' && p.x === sa.x && p.y === sa.y
      );
      if (secPoi) secPoi.name = finalName;
    }
  }

  const cityPopulation = computeCityPopulation(zoneArr, densityArr);

  return {
    version: APP_VERSION,
    gridW: GRID_W,
    gridH: GRID_H,
    cityName,
    agencyName,
    unionHubName: unionInfo.unionName,
    gameMode,
    seed,
    treasury: gameMode === 'sandbox' ? 999999 : 400.0,
    day: 1,
    hour: 7.0,
    lastPopUpdateYear: 1,
    cityPopulation,
    baseFare: 3.35,
    transferPolicy: 'timed2h',
    regionalCoFare: true,
    paymentMethods: { cash: true, smartcard: true, tapCard: true },
    passPolicy: 'both',
    weeklyPassPrice: 36,
    monthlyPassPrice: 148,
    fareCapMode: 'none',
    fareCapValue: 40,
    serviceDayStartHour: 5.5,
    serviceDayEndHour: 1.5,
    amPeakStartHour: 7.0,
    amPeakEndHour: 9.5,
    pmPeakStartHour: 15.5,
    pmPeakEndHour: 18.5,
    serviceScheduleByDay: createDefaultServiceScheduleByDay(),
    masterSyncDayService: true,
    masterSyncPeaks: true,
    masterSyncNightService: true,
    maintenanceSpendPct: 100,
    layoverMinutes: 6,
    busTerminalSpeedLimit: 15,
    washroomFee: 0,
    buskerPermitFee: 75,
    systemCrowdingIndex: 0,
    minStopSpacingM: 400,
    maxStopSpacingM: 765,
    expressMinStopSpacingM: 700,
    expressMaxStopSpacingM: 1600,
    defaultPeakHeadway: 10,
    defaultOffPeakHeadway: 20,
    defaultNightHeadway: 30,
    reputation: Math.floor(35 + rng() * 31),
    dailyRidership: 0,
    dailyBoardingsToday: 0,
    dailyRevToday: 0,
    lastDailyRev: 0,
    hourlyBoardingsToday: new Array(24).fill(0),
    hourlyBoardingsYesterday: new Array(24).fill(0),
    hourlyRevToday: new Array(24).fill(0),
    hourlyRevYesterday: new Array(24).fill(0),
    ridershipHistory: [],
    totalPotentialTrips: Math.round(cityPopulation * 0.45),
    settings: {
      ...DEFAULT_AGENCY_SETTINGS,
      enableRedevelopments,
      defaultRouteColors: { ...DEFAULT_ROUTE_COLORS },
      neighbourhoodPalette: [...DEFAULT_NEIGHBOURHOOD_PALETTE],
    },
    hStreetNames,
    vStreetNames,
    highwayNames,
    highwayPolylines: corridorManifest.highwayPolylines,
    oneWayRoadDirs:
      buf.oneWayRoadDirs && Object.keys(buf.oneWayRoadDirs).length > 0
        ? buf.oneWayRoadDirs
        : undefined,
    airportFenceEdges:
      buf.airportFenceEdges && buf.airportFenceEdges.length > 0
        ? buf.airportFenceEdges
        : undefined,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr,
    regionalCrossings,
    elevArr,
    demandArr,
    congArr,
    accArr,
    todArr,
    bridges,
    safetyIslands: [],
    loops: [],
    parkRides: [],
    kissRides: [],
    busTerminals: [],
    projects: [],
    activeDraftProjectId: null,
    pois,
    majorParks: anchorParks.map((ap) => ({
      name: ap.name,
      rect: { x: ap.x, y: ap.y, w: ap.w, h: ap.h },
    })),
    airportComplex,
    universityComplex,
    portComplex,
    schools,
    regionalLines,
    regionalPath: mainlinePath,
    regionalStations: allRegionalStations,
    regionalFreqPerHr: 2,
    ferryRoute: ferryRoutes[0] || {
      id: 'ferry_1',
      name: ferryCalc.isSightseeingLoop ? 'Harbour Sightseeing Loop' : 'Harbour–Island Ferry',
      isSightseeingLoop: ferryCalc.isSightseeingLoop,
      terminals: ferryTerminals,
      waterPath: ferryCalc.path,
    },
    ferryRoutes,
    ferryTerminals,
    ferryWaterPath: ferryCalc.path,
    beachTiles,
    islandTiles,
    footpathPolylines,
    tracks: [],
    trackCorridors: [],
    portals: [],
    stations: initialStations,
    depots: [],
    routes: [],
    activeVehicles: [],
    archivedProjects: [],
    ledgerEntries: [
      { day: 1, category: 'bonus', label: 'Initial Provincial Transit Capital Grant', amount: 400.0 },
    ],
    nextRouteNum: 10,
    reputationModifiers: [],
    activeRedevelopment: null,
    nextRedevelopmentDay: enableRedevelopments ? 90 + Math.floor(rng() * 91) : undefined,
    redevelopmentHistory: [],
    redevelopmentCount: 0,
    redevelopmentDemandRamps: [],
    recentTrackDiscount: null,
    neighbourhoods,
    neighbourhoodArr,
    districtScale,
    lastWardRedrawYear: 1,
    lastWardRedrawRedevCount: 0,
    pendingWardRedraw: false,
  };
}
