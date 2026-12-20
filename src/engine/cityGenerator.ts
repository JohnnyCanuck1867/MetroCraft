import {
  CANADIAN_STREETS,
  DEFAULT_AGENCY_SETTINGS,
  DEFAULT_ROUTE_COLORS,
  GameMode,
  GameState,
  GRID_H,
  GRID_W,
  POI,
  TOTAL_TILES,
} from '../types/game';
import { APP_VERSION } from '../version';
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
  classifyRegionalCrossings,
  computeCityPopulation,
  computeWaterFerryPath,
  idxOf,
  inBounds,
  mulberry32,
} from './city/genHelpers';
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

export { idxOf, inBounds, mulberry32, computeCityPopulation, computeWaterFerryPath };

export function generateNewCity(
  cityName: string,
  agencyName: string,
  gameMode: GameMode,
  seed: number,
  options?: { enableRedevelopments?: boolean }
): GameState {
  const rng = mulberry32(Number(seed) || 195403);
  const enableRedevelopments = options?.enableRedevelopments ?? true;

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

  const shuffledStreets = [...CANADIAN_STREETS].sort(() => rng() - 0.5);
  for (let y = 0; y < GRID_H; y++) {
    const base = shuffledStreets[y % shuffledStreets.length];
    hStreetNames[y] = `${base}${y % 3 === 0 ? ' Ave' : ' St'}`;
  }
  for (let x = 0; x < GRID_W; x++) {
    const base = shuffledStreets[(x + 29) % shuffledStreets.length];
    vStreetNames[x] = `${base}${x % 2 === 0 ? ' St' : ' Rd'}`;
  }

  const dtX = Math.floor(GRID_W * 0.48);
  const dtY = Math.floor(GRID_H * 0.62);
  const bridges: { x: number; y: number; axis: string; tier: number }[] = [];

  // Seeded 2D smooth value noise + fBm for organic terrain & non-circular urban districts
  const noiseSeedA = Math.floor(rng() * 1e9);
  const noiseSeedB = Math.floor(rng() * 1e9);
  const hash2 = (ix: number, iy: number, nSeed: number): number => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(nSeed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const valueNoise2 = (nx: number, ny: number, nSeed: number): number => {
    const x0 = Math.floor(nx);
    const y0 = Math.floor(ny);
    const fx = nx - x0;
    const fy = ny - y0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(x0, y0, nSeed);
    const b = hash2(x0 + 1, y0, nSeed);
    const c = hash2(x0, y0 + 1, nSeed);
    const d = hash2(x0 + 1, y0 + 1, nSeed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm2 = (x: number, y: number, nSeed: number): number =>
    valueNoise2(x, y, nSeed) * 0.62 +
    valueNoise2(x * 2.07 + 13.7, y * 2.07 + 7.3, nSeed + 97) * 0.28 +
    valueNoise2(x * 4.19 + 29.1, y * 4.19 + 19.4, nSeed + 193) * 0.1;

  interface AnisoLobe {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    cosA: number;
    sinA: number;
    strength: number;
  }
  const makeLobe = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    angleRad: number,
    strength: number
  ): AnisoLobe => ({
    cx,
    cy,
    rx,
    ry,
    cosA: Math.cos(angleRad),
    sinA: Math.sin(angleRad),
    strength,
  });
  const evalLobe = (l: AnisoLobe, x: number, y: number): number => {
    const dx = x - l.cx;
    const dy = y - l.cy;
    const u = (dx * l.cosA + dy * l.sinA) / l.rx;
    const v = (-dx * l.sinA + dy * l.cosA) / l.ry;
    const dSq = u * u + v * v;
    return dSq >= 2.6 ? 0 : l.strength * Math.exp(-dSq * 1.45);
  };

  // Seed-varied elongated, rotated district lobes (never stamped circles)
  const dtAngle = (rng() - 0.5) * 0.65;
  const downtownCoreLobe = makeLobe(
    dtX + (rng() - 0.5) * 4,
    dtY + (rng() - 0.5) * 4,
    24 + rng() * 6,
    16 + rng() * 5,
    dtAngle,
    1.15
  );
  const innerMetroLobeA = makeLobe(
    dtX - 18 + (rng() - 0.5) * 10,
    dtY - 12 + (rng() - 0.5) * 8,
    30 + rng() * 8,
    19 + rng() * 5,
    (rng() - 0.5) * 1.4,
    0.85
  );
  const innerMetroLobeB = makeLobe(
    dtX + 18 + (rng() - 0.5) * 10,
    dtY - 14 + (rng() - 0.5) * 8,
    28 + rng() * 8,
    18 + rng() * 5,
    (rng() - 0.5) * 1.4,
    0.82
  );
  const midtownNorthLobe = makeLobe(
    dtX + (rng() - 0.5) * 12,
    dtY - 30 + (rng() - 0.5) * 8,
    19 + rng() * 5,
    28 + rng() * 7,
    (rng() - 0.5) * 0.7,
    0.78
  );
  const suburbanLobes: AnisoLobe[] = [
    // West suburban town center (near hospital & arterial crossroads)
    makeLobe(
      62 + (rng() - 0.5) * 8,
      68 + (rng() - 0.5) * 8,
      23 + rng() * 6,
      14 + rng() * 5,
      (rng() - 0.5) * Math.PI,
      0.86
    ),
    // East suburban town center
    makeLobe(
      196 + (rng() - 0.5) * 8,
      74 + (rng() - 0.5) * 8,
      22 + rng() * 7,
      14 + rng() * 5,
      (rng() - 0.5) * Math.PI,
      0.84
    ),
    // North corridor village / suburban ridge
    makeLobe(
      126 + (rng() - 0.5) * 28,
      36 + (rng() - 0.5) * 12,
      24 + rng() * 7,
      12 + rng() * 4,
      (rng() - 0.5) * 0.9,
      0.68
    ),
    // Northwest commuter pocket
    makeLobe(
      46 + (rng() - 0.5) * 16,
      38 + (rng() - 0.5) * 14,
      19 + rng() * 6,
      11 + rng() * 4,
      (rng() - 0.5) * Math.PI,
      0.64
    ),
    // Far-east suburban ribbon
    makeLobe(
      214 + (rng() - 0.5) * 14,
      118 + (rng() - 0.5) * 14,
      20 + rng() * 6,
      13 + rng() * 4,
      (rng() - 0.5) * Math.PI,
      0.68
    ),
    // West lakeshore townlet
    makeLobe(
      82 + (rng() - 0.5) * 14,
      132 + (rng() - 0.5) * 10,
      21 + rng() * 6,
      11 + rng() * 4,
      (rng() - 0.5) * 0.8,
      0.7
    ),
  ];

  const westIndLobe = makeLobe(
    40 + (rng() - 0.5) * 5,
    124 + (rng() - 0.5) * 6,
    16 + rng() * 4,
    20 + rng() * 5,
    (rng() - 0.5) * 0.8,
    1.0
  );
  const eastIndLobe = makeLobe(
    220 + (rng() - 0.5) * 6,
    83 + (rng() - 0.5) * 6,
    18 + rng() * 4,
    21 + rng() * 5,
    (rng() - 0.5) * 0.8,
    1.0
  );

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
  const majorArterialYs = corridorManifest.majorArterialYs;
  const majorArterialXs = corridorManifest.majorArterialXs;

  // 1. Terrain: Great Lake waterfront, Harbour Island(s), River Ravine & Escarpment
  const getBayShoreY = (x: number) =>
    GRID_H - 22 + Math.sin((x / GRID_W) * Math.PI * 1.5) * 14 + Math.cos(x * 0.08) * 5;
  const islandX = Math.max(88, Math.min(148, dtX - 10 + Math.round((rng() - 0.5) * 16)));
  const islandY = Math.min(
    GRID_H - 5,
    Math.max(Math.round(getBayShoreY(islandX)) + 7, GRID_H - 7)
  );
  const islandRx = 9.8 + rng() * 3.0;
  const islandRy = 3.2 + rng() * 0.8;

  const hasSecondIsland = rng() < 0.55;
  const island2X = Math.min(162, dtX + 24 + Math.round(rng() * 12));
  const island2Y = Math.min(
    GRID_H - 5,
    Math.max(Math.round(getBayShoreY(island2X)) + 7, GRID_H - 6)
  );
  const island2Rx = 6.2 + rng() * 2.2;
  const island2Ry = 2.6 + rng() * 0.6;

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      const shoreY = getBayShoreY(x);

      const inMainIsland =
        y > shoreY + 3.8 &&
        y <= GRID_H - 2 &&
        Math.hypot((x - islandX) / islandRx, (y - islandY) / islandRy) < 1.0;
      const inSecondIsland =
        hasSecondIsland &&
        y > shoreY + 3.8 &&
        y <= GRID_H - 2 &&
        Math.hypot((x - island2X) / island2Rx, (y - island2Y) / island2Ry) < 1.0;
      const isIsland = inMainIsland || inSecondIsland;
      if (isIsland) islandTileSet.add(i);

      const ravineX = Math.floor(GRID_W * 0.68) + Math.sin(y * 0.065) * 11;
      const distRavine = Math.abs(x - ravineX);

      let isWater = y > shoreY && !isIsland;
      if (!isWater && distRavine < 2.1) {
        isWater = true;
      }

      let elev = Math.max(2, Math.round((GRID_H - y) * 0.25 + (rng() - 0.4) * 3));
      if (distRavine < 7) elev = Math.max(1, elev - 5);
      if (x < 55 && y < 48) elev += 7;
      elevArr[i] = elev;

      if (isWater) {
        zoneArr[i] = 0;
        congArr[i] = 0;
      } else if (isIsland) {
        zoneArr[i] = 5;
        densityArr[i] = 0;
      } else {
        // Domain-warped coordinates break up geometric circles and create organic neighbourhood fingers
        const warpNoiseX = fbm2(x * 0.045, y * 0.045, noiseSeedA) - 0.5;
        const warpNoiseY = fbm2(x * 0.045 + 37.2, y * 0.045 + 19.8, noiseSeedB) - 0.5;
        const detailWarpX = fbm2(x * 0.11 + 7.1, y * 0.11 + 3.9, noiseSeedB) - 0.5;
        const detailWarpY = fbm2(x * 0.11 + 21.4, y * 0.11 + 11.7, noiseSeedA) - 0.5;
        const wx = x + warpNoiseX * 24 + detailWarpX * 8;
        const wy = y + warpNoiseY * 22 + detailWarpY * 8;

        const coreSignal = evalLobe(downtownCoreLobe, wx, wy);
        const metroSignal =
          coreSignal +
          evalLobe(innerMetroLobeA, wx, wy) * 0.78 +
          evalLobe(innerMetroLobeB, wx, wy) * 0.78 +
          evalLobe(midtownNorthLobe, wx, wy) * 0.72;

        let subSignal = 0;
        for (let li = 0; li < suburbanLobes.length; li++) {
          const s = evalLobe(suburbanLobes[li], wx, wy);
          if (s > subSignal) subSignal = s;
          else subSignal += s * 0.22;
        }

        // Arterial corridor affinity (ribbons of townhouses/mid-rise clustering near major roads)
        let minArtDist = 99;
        for (const ay of majorArterialYs) {
          const d = Math.abs(y - ay);
          if (d < minArtDist) minArtDist = d;
        }
        for (const ax of majorArterialXs) {
          const d = Math.abs(x - ax);
          if (d < minArtDist) minArtDist = d;
        }
        const corridorBoost =
          Math.exp(-minArtDist / 5.5) *
          (0.16 + 0.18 * fbm2(x * 0.075, y * 0.075, noiseSeedA + 311));

        // Multi-scale organic settlement noise so outer towns fray naturally instead of rubber stamps
        const organicPatch = fbm2(x * 0.068 + 11.3, y * 0.068 + 5.7, noiseSeedB + 509);
        const fineJitter = fbm2(x * 0.16, y * 0.16, noiseSeedA + 733) - 0.5;

        const urbanPotential =
          metroSignal +
          subSignal +
          corridorBoost +
          (organicPatch - 0.48) * 0.42 +
          fineJitter * 0.14;

        const indSignal =
          Math.max(evalLobe(westIndLobe, wx, wy), evalLobe(eastIndLobe, wx, wy)) +
          (organicPatch - 0.5) * 0.18;

        const distDtRaw = Math.hypot(x - dtX, y - dtY);
        if (coreSignal > 0.62 || (distDtRaw < 11 && urbanPotential > 0.75)) {
          // Downtown high-density commercial & residential spine
          const commBias = coreSignal > 0.86 || minArtDist <= 3 ? 0.58 : 0.46;
          zoneArr[i] = rng() < commBias ? 3 : 2;
          densityArr[i] = coreSignal > 0.9 || distDtRaw < 9 ? 3 : 2;
        } else if (indSignal > 0.52 && urbanPotential < 0.78) {
          // Organic employment / industrial zones
          if (rng() < 0.76) {
            zoneArr[i] = 4;
            densityArr[i] = indSignal > 0.72 || rng() < 0.35 ? 2 : 1;
          } else {
            zoneArr[i] = 1;
            densityArr[i] = 0;
          }
        } else if (urbanPotential > 0.58) {
          // Inner-ring & major arterial commercial/residential neighbourhoods
          if (rng() < 0.88) {
            const commChance = minArtDist <= 2 ? 0.3 : 0.2;
            zoneArr[i] = rng() < commChance ? 3 : 2;
            densityArr[i] = urbanPotential > 0.82 ? 2 : 1;
          } else {
            zoneArr[i] = 1;
            densityArr[i] = 0;
          }
        } else if (urbanPotential > 0.37) {
          // Organic suburban pockets & village edges fading softly into undeveloped countryside
          const edgeKeepProb = Math.min(0.84, 0.35 + (urbanPotential - 0.37) * 2.3);
          if (rng() < edgeKeepProb) {
            zoneArr[i] = minArtDist <= 1 && rng() < 0.16 ? 3 : 2;
            densityArr[i] = 1;
          } else {
            zoneArr[i] = 1;
            densityArr[i] = 0;
          }
        } else {
          zoneArr[i] = 1;
          densityArr[i] = 0;
        }
      }
    }
  }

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
  const { ferryTerminals, ferryCalc } = placeFerryTerminalsAndRoute(buf, pois);
  placeLakeshoreMarina(buf, pois);
  buf.isPreRoadPhase = false;

  // Phase 2: Realize Arterial/Highway Skeleton + Shared River Bridges + High-Tier Portal Connectors
  realizeCorridorManifest(buf, corridorManifest);
  finalizeSingleRunwayServiceFences(buf, airportComplex);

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
    ferryRoute: {
      id: 'ferry_1',
      name: ferryCalc.isSightseeingLoop ? 'Harbour Sightseeing Loop' : 'Harbour–Island Ferry',
      isSightseeingLoop: ferryCalc.isSightseeingLoop,
      terminals: ferryTerminals,
      waterPath: ferryCalc.path,
    },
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
  };
}
