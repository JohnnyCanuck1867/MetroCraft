import { AirportComplex, GRID_H, GRID_W, POI } from '../../types/game';
import { CityGridBuffers, idxOf, inBounds } from './genHelpers';

interface AnisoLobe {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  cosA: number;
  sinA: number;
  strength: number;
}

interface IslandSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  cosA: number;
  sinA: number;
}

export interface TerrainNoiseAndLobesContext {
  noiseSeedA: number;
  noiseSeedB: number;
  fbm2: (x: number, y: number, nSeed: number) => number;
  getBayShoreY: (x: number) => number;
  dtShoreY: number;
  riverMouthY: number;
  riverMouthX: number;
  evalLobe: (l: AnisoLobe, x: number, y: number) => number;
  downtownCoreLobe: AnisoLobe;
  innerMetroLobeA: AnisoLobe;
  innerMetroLobeB: AnisoLobe;
  midtownNorthLobe: AnisoLobe;
  harbourfrontLobe: AnisoLobe;
  riverMouthOldTownLobe: AnisoLobe;
  eastBankPocketLobe: AnisoLobe;
  suburbanLobes: AnisoLobe[];
  westIndLobe: AnisoLobe;
  eastIndLobe: AnisoLobe;
}

export interface CorridorManifestSummary {
  hArterials: { baseCoord: number }[];
  vArterials: { baseCoord: number }[];
  majorArterialYs: number[];
  majorArterialXs: number[];
}

export function createTerrainContext(
  rng: () => number,
  dtX: number,
  dtY: number
): TerrainNoiseAndLobesContext {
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

  const shoreBaseY = GRID_H - (21 + (rng() - 0.5) * 6);
  const shoreFreqA = (1.15 + rng() * 0.7) * Math.PI;
  const shorePhaseA = (rng() - 0.5) * 1.1;
  const shoreAmpA = 8 + rng() * 9;
  const shoreFreqB = 0.055 + rng() * 0.045;
  const shorePhaseB = rng() * Math.PI * 2;
  const shoreAmpB = 3 + rng() * 3.5;
  const getBayShoreY = (x: number) => {
    const raw =
      shoreBaseY +
      Math.sin((x / GRID_W) * shoreFreqA + shorePhaseA) * shoreAmpA +
      Math.cos(x * shoreFreqB + shorePhaseB) * shoreAmpB;
    return Math.max(GRID_H - 33, Math.min(GRID_H - 15, raw));
  };
  const dtShoreY = getBayShoreY(dtX);
  const riverMouthY = Math.round(getBayShoreY(Math.floor(GRID_W * 0.68)));
  const riverMouthX = Math.floor(GRID_W * 0.68) + Math.sin(riverMouthY * 0.065) * 11;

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
  // Continuous harbourfront & river-mouth lobes pushing downtown flush to the bay & river
  const harbourfrontLobe = makeLobe(
    dtX + 4 + (rng() - 0.5) * 10,
    Math.min(dtShoreY - 6, dtY + 20) + (rng() - 0.5) * 4,
    36 + rng() * 8,
    18 + rng() * 4,
    (rng() - 0.5) * 0.25,
    0.94
  );
  const riverMouthOldTownLobe = makeLobe(
    riverMouthX - 14 + (rng() - 0.5) * 6,
    riverMouthY - 10 + (rng() - 0.5) * 4,
    20 + rng() * 5,
    15 + rng() * 4,
    (rng() - 0.5) * 0.35,
    0.86
  );
  // Smaller opposing east-bank river-mouth lakeside pocket (mixed residential/corner commercial)
  const eastBankPocketLobe = makeLobe(
    riverMouthX + 12 + (rng() - 0.5) * 4,
    riverMouthY - 9 + (rng() - 0.5) * 3,
    15 + rng() * 4,
    13 + rng() * 3,
    (rng() - 0.5) * 0.4,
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

  return {
    noiseSeedA,
    noiseSeedB,
    fbm2,
    getBayShoreY,
    dtShoreY,
    riverMouthY,
    riverMouthX,
    evalLobe,
    downtownCoreLobe,
    innerMetroLobeA,
    innerMetroLobeB,
    midtownNorthLobe,
    harbourfrontLobe,
    riverMouthOldTownLobe,
    eastBankPocketLobe,
    suburbanLobes,
    westIndLobe,
    eastIndLobe,
  };
}

export function populateTerrainIslandsAndZoning(
  buf: CityGridBuffers,
  ctx: TerrainNoiseAndLobesContext,
  corridorManifest: CorridorManifestSummary
): void {
  const {
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    elevArr,
    congArr,
    islandTileSet,
  } = buf;
  const {
    noiseSeedA,
    noiseSeedB,
    fbm2,
    getBayShoreY,
    riverMouthY,
    riverMouthX,
    evalLobe,
    downtownCoreLobe,
    innerMetroLobeA,
    innerMetroLobeB,
    midtownNorthLobe,
    harbourfrontLobe,
    riverMouthOldTownLobe,
    eastBankPocketLobe,
    suburbanLobes,
    westIndLobe,
    eastIndLobe,
  } = ctx;

  const majorArterialYs = corridorManifest.majorArterialYs;
  const majorArterialXs = corridorManifest.majorArterialXs;

  // Snap river-mouth Old Downtown & east-bank riverside pocket to nearest framing arterials (includes h5/v5)
  const northArterialCandidates = corridorManifest.hArterials
    .map((a) => a.baseCoord)
    .filter((ay) => ay <= riverMouthY - 12 && ay >= riverMouthY - 42);
  const riverNorthArterialY =
    northArterialCandidates.length > 0
      ? Math.max(...northArterialCandidates)
      : Math.max(dtY + 12, riverMouthY - 34);
  const eastArterialCandidates = corridorManifest.vArterials
    .map((a) => a.baseCoord)
    .filter((ax) => ax >= riverMouthX + 12 && ax <= riverMouthX + 44);
  const eastBankArterialX =
    eastArterialCandidates.length > 0
      ? Math.min(...eastArterialCandidates)
      : Math.min(GRID_W - 24, riverMouthX + 30);

  // 1. Terrain: Great Lake waterfront, 1-3 domain-warped Harbour Islands, River Ravine & Escarpment
  const islandRoll = rng();
  const desiredIslandCount = islandRoll < 0.25 ? 1 : islandRoll < 0.75 ? 2 : 3;
  const islandSpecs: IslandSpec[] = [];
  const tryBuildIslandSpec = (
    cxMin: number,
    cxMax: number,
    rxMin: number,
    rxMax: number,
    ryMin: number,
    ryMax: number,
    minCenterSep: number
  ): IslandSpec | null => {
    for (let attempt = 0; attempt < 24; attempt++) {
      const cx = Math.round(cxMin + rng() * Math.max(1, cxMax - cxMin));
      if (islandSpecs.some((s) => Math.abs(s.cx - cx) < minCenterSep)) continue;
      const shoreAtX = getBayShoreY(cx);
      const waterTop = shoreAtX + 4.0;
      const waterBot = GRID_H - 2.5;
      const waterDepth = waterBot - waterTop;
      if (waterDepth < 5.5) continue;
      const maxFitRy = Math.max(2.3, waterDepth * 0.44);
      const ry = Math.min(maxFitRy, ryMin + rng() * (ryMax - ryMin));
      const rx = rxMin + rng() * (rxMax - rxMin);
      const cyLo = waterTop + ry + 0.5;
      const cyHi = Math.max(cyLo, waterBot - ry - 0.5);
      const cy = cyLo + rng() * (cyHi - cyLo);
      const angle = (rng() - 0.5) * 0.42;
      return { cx, cy, rx, ry, cosA: Math.cos(angle), sinA: Math.sin(angle) };
    }
    return null;
  };
  // Primary harbour island anchored within reasonable ferry reach of downtown bay
  const primarySpec =
    tryBuildIslandSpec(Math.max(58, dtX - 36), Math.min(GRID_W - 60, dtX + 24), 8.5, 13.5, 2.8, 4.4, 0) ?? {
      cx: dtX - 8,
      cy: Math.min(GRID_H - 6, Math.round(getBayShoreY(dtX - 8)) + 7),
      rx: 10.5,
      ry: 3.3,
      cosA: 1,
      sinA: 0,
    };
  islandSpecs.push(primarySpec);
  if (desiredIslandCount >= 2) {
    const preferEast = rng() < 0.5;
    const flanks: [number, number][] = preferEast
      ? [
          [Math.min(GRID_W - 58, dtX + 34), GRID_W - 36],
          [42, Math.max(48, dtX - 40)],
        ]
      : [
          [42, Math.max(48, dtX - 40)],
          [Math.min(GRID_W - 58, dtX + 34), GRID_W - 36],
        ];
    for (const [lo, hi] of flanks) {
      const s = tryBuildIslandSpec(lo, hi, 5.8, 10.2, 2.4, 3.7, 26);
      if (s) {
        islandSpecs.push(s);
        break;
      }
    }
  }
  if (desiredIslandCount >= 3) {
    const s = tryBuildIslandSpec(38, GRID_W - 34, 4.8, 8.6, 2.3, 3.4, 24);
    if (s) islandSpecs.push(s);
  }
  const islandWarpSeed = noiseSeedA + 911;

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      const shoreY = getBayShoreY(x);

      let isIsland = false;
      if (y > shoreY + 3.5 && y <= GRID_H - 2) {
        const iwX = (fbm2(x * 0.14 + 3.1, y * 0.14 + 9.4, islandWarpSeed) - 0.5) * 6.5;
        const iwY = (fbm2(x * 0.14 + 17.7, y * 0.14 + 2.8, islandWarpSeed + 71) - 0.5) * 3.0;
        const qx = x + iwX;
        const qy = y + iwY;
        for (let si = 0; si < islandSpecs.length; si++) {
          const sp = islandSpecs[si];
          const dx = qx - sp.cx;
          const dy = qy - sp.cy;
          const u = (dx * sp.cosA + dy * sp.sinA) / sp.rx;
          const v = (-dx * sp.sinA + dy * sp.cosA) / sp.ry;
          if (u * u + v * v < 1.0) {
            isIsland = true;
            break;
          }
        }
      }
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
        const harbourSignal = evalLobe(harbourfrontLobe, wx, wy);
        const riverMouthWestSignal = evalLobe(riverMouthOldTownLobe, wx, wy);
        const eastBankPocketSignal =
          x > ravineX ? evalLobe(eastBankPocketLobe, wx, wy) : 0;
        const distShore = shoreY - y;
        const inWestRiverMouthFrame =
          y >= riverNorthArterialY && distShore >= 0 && x >= dtX - 8 && x < ravineX;
        const inWestWaterfrontBand =
          inWestRiverMouthFrame ||
          (distShore >= 0 && distShore <= 24 && x >= dtX - 38 && x < ravineX);
        const inEastBankPocketBand =
          y >= riverNorthArterialY &&
          distShore >= 0 &&
          x > ravineX &&
          x <= eastBankArterialX;
        const eastBandSpanX = Math.max(10, eastBankArterialX - ravineX);
        const eastBandSpanY = Math.max(10, shoreY - riverNorthArterialY);
        const shoreEdgeBoost = inWestWaterfrontBand
          ? Math.max(0, 1 - distShore / 32) * 0.42
          : inEastBankPocketBand
          ? Math.max(0, 1 - distShore / (eastBandSpanY + 4)) * 0.24 +
            Math.max(0, 1 - (x - ravineX) / (eastBandSpanX + 4)) * 0.14
          : 0;
        const metroSignal =
          coreSignal +
          evalLobe(innerMetroLobeA, wx, wy) * 0.78 +
          evalLobe(innerMetroLobeB, wx, wy) * 0.78 +
          evalLobe(midtownNorthLobe, wx, wy) * 0.72 +
          (x < ravineX + 2
            ? harbourSignal * 0.76 + riverMouthWestSignal * 0.72
            : 0);

        let subSignal = 0;
        for (let li = 0; li < suburbanLobes.length; li++) {
          const s = evalLobe(suburbanLobes[li], wx, wy);
          if (s > subSignal) subSignal = s;
          else subSignal += s * 0.22;
        }
        if (eastBankPocketSignal > subSignal) subSignal = eastBankPocketSignal;
        else subSignal += eastBankPocketSignal * 0.35;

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
          shoreEdgeBoost +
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
        } else if (
          (inWestRiverMouthFrame ||
            (inWestWaterfrontBand &&
              distShore <= 22 &&
              (harbourSignal > 0.25 ||
                riverMouthWestSignal > 0.24 ||
                urbanPotential > 0.48)))
        ) {
          // Continuous urban harbourfront & river-mouth Old Downtown up to the framing northern arterial
          const distFrameArt = Math.abs(y - riverNorthArterialY);
          const nearFrameOrMaj = Math.min(minArtDist, distFrameArt);
          const commChance =
            nearFrameOrMaj <= 2 || distShore <= 6 ? 0.34 : 0.22;
          zoneArr[i] = rng() < commChance ? 3 : 2;
          densityArr[i] =
            (x >= dtX - 18 && x <= dtX + 20 && distShore >= 5) ||
            urbanPotential > 0.92 ||
            (inWestRiverMouthFrame && distFrameArt <= 2 && rng() < 0.35)
              ? 3
              : urbanPotential > 0.62 ||
                distShore <= 12 ||
                (inWestRiverMouthFrame && ravineX - x <= 14)
              ? 2
              : 1;
        } else if (inEastBankPocketBand) {
          // Opposing east-bank river-mouth lakeside neighbourhood expanded to framing north/east arterials (density 1-2)
          const distNorthArt = Math.abs(y - riverNorthArterialY);
          const distEastArt = Math.abs(x - eastBankArterialX);
          const nearFrameArt = Math.min(distNorthArt, distEastArt, minArtDist);
          const commChance =
            nearFrameArt <= 2 || distShore <= 4 ? 0.28 : 0.14;
          zoneArr[i] = rng() < commChance ? 3 : 2;
          densityArr[i] =
            eastBankPocketSignal > 0.46 ||
            (distShore <= 8 && x - ravineX <= 14) ||
            (nearFrameArt <= 2 && rng() < 0.35)
              ? 2
              : 1;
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

  // Remove tiny detached fBm island specks (< 10 tiles) and guarantee primary island fallback
  if (islandTileSet.size > 0) {
    const seenIsl = new Set<number>();
    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const startTi of Array.from(islandTileSet)) {
      if (seenIsl.has(startTi)) continue;
      const comp: number[] = [];
      const q: number[] = [startTi];
      seenIsl.add(startTi);
      for (let head = 0; head < q.length; head++) {
        const cur = q[head];
        comp.push(cur);
        const cx = cur % GRID_W;
        const cy = Math.floor(cur / GRID_W);
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (!seenIsl.has(ni) && islandTileSet.has(ni)) {
            seenIsl.add(ni);
            q.push(ni);
          }
        }
      }
      if (comp.length < 10) {
        for (const ti of comp) {
          islandTileSet.delete(ti);
          zoneArr[ti] = 0;
          congArr[ti] = 0;
        }
      }
    }
  }
  if (islandTileSet.size < 16) {
    const p0 = islandSpecs[0];
    const fbCy = Math.min(GRID_H - 5, Math.max(Math.round(getBayShoreY(p0.cx)) + 7, Math.round(p0.cy)));
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const tx = Math.round(p0.cx) + dx;
        const ty = fbCy + dy;
        if (!inBounds(tx, ty) || ty > GRID_H - 2 || ty <= getBayShoreY(tx) + 3.5) continue;
        if ((dx * dx) / 36 + (dy * dy) / 9 <= 1.0) {
          const ti = idxOf(tx, ty);
          islandTileSet.add(ti);
          zoneArr[ti] = 5;
          densityArr[ti] = 0;
          congArr[ti] = 0.1;
        }
      }
    }
  }
}

/**
 * Post-road Airport District Apron: clearway greenbelts, parkway hotel/commercial strips,
 * and fBm-patched outer cargo/industrial flanks around airport runways.
 */
export function applyAirportDistrictApron(
  buf: CityGridBuffers,
  airportComplex: AirportComplex | undefined,
  pois: POI[],
  fbm2: (x: number, y: number, nSeed: number) => number,
  noiseSeedB: number
): void {
  if (!airportComplex) return;
  const { zoneArr, densityArr, roadTierArr, regionalRowArr, islandTileSet } = buf;

  const midfieldSet = new Set<number>(
    (airportComplex.midfieldLoopCells || []).map((c) => idxOf(c.x, c.y))
  );
  const poiOccupied = new Set<number>();
  for (const p of pois) {
    if (p.tiles && p.tiles.length > 0) {
      for (const t of p.tiles) poiOccupied.add(idxOf(t.x, t.y));
    } else if (p.rect) {
      for (let py = p.rect.y; py < p.rect.y + p.rect.h; py++) {
        for (let px = p.rect.x; px < p.rect.x + p.rect.w; px++) {
          if (inBounds(px, py)) poiOccupied.add(idxOf(px, py));
        }
      }
    } else if (inBounds(p.x, p.y)) {
      poiOccupied.add(idxOf(p.x, p.y));
    }
  }
  const isBareApronEligible = (ti: number): boolean =>
    zoneArr[ti] === 1 &&
    roadTierArr[ti] === 0 &&
    (regionalRowArr[ti] ?? 0) === 0 &&
    !midfieldSet.has(ti) &&
    !buf.highwayBufferSet?.has(ti) &&
    !buf.airportTileSet.has(ti) &&
    !buf.universityTileSet.has(ti) &&
    !buf.portTileSet.has(ti) &&
    !islandTileSet.has(ti) &&
    !poiOccupied.has(ti);

  // 1) Clearway & approach corridor parkland greenbelts (zone = 5)
  const greenbeltSets = [buf.airportClearwaySet, buf.airportApproachSet];
  for (const gSet of greenbeltSets) {
    gSet?.forEach((ti) => {
      if (isBareApronEligible(ti)) {
        zoneArr[ti] = 5;
        densityArr[ti] = 0;
      }
    });
  }

  // 2) Low-rise hotel/commercial strips (zone = 3, density 1-2) along Airport Parkway & nearby arterials
  const parkwayOriginTiles = airportComplex.parkwayTiles || [];
  const termRects = airportComplex.terminalRects || [airportComplex.terminalRect];
  const hotelSet = new Set<number>();
  const markHotelNear = (ox: number, oy: number, radius: number, dense: boolean) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > radius) continue;
        const nx = ox + dx;
        const ny = oy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (
          buf.airportClearwaySet?.has(ni) ||
          buf.airportApproachSet?.has(ni) ||
          !isBareApronEligible(ni)
        ) {
          continue;
        }
        zoneArr[ni] = 3;
        densityArr[ni] = dense && Math.abs(dx) + Math.abs(dy) <= 1 ? 2 : 1;
        hotelSet.add(ni);
      }
    }
  };
  for (const pt of parkwayOriginTiles) {
    markHotelNear(pt.x, pt.y, 2, true);
  }
  for (const tr of termRects) {
    const rPad = 10;
    const x0 = Math.max(0, tr.x - rPad);
    const x1 = Math.min(GRID_W - 1, tr.x + tr.w - 1 + rPad);
    const y0 = Math.max(0, tr.y - rPad);
    const y1 = Math.min(GRID_H - 1, tr.y + tr.h - 1 + rPad);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const ti = idxOf(x, y);
        if (roadTierArr[ti] === 3 || roadTierArr[ti] === 4) {
          markHotelNear(x, y, 2, false);
        }
      }
    }
  }

  // 3) Light industrial / cargo pockets (zone = 4, density 1) flanking outer runway perimeter blocks
  const runwayRects = airportComplex.runwayRects || [airportComplex.runwayRect];
  for (const rr of runwayRects) {
    const pad = 8;
    const x0 = Math.max(0, rr.x - pad);
    const x1 = Math.min(GRID_W - 1, rr.x + rr.w - 1 + pad);
    const y0 = Math.max(0, rr.y - pad);
    const y1 = Math.min(GRID_H - 1, rr.y + rr.h - 1 + pad);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const ti = idxOf(x, y);
        if (
          hotelSet.has(ti) ||
          buf.airportClearwaySet?.has(ti) ||
          buf.airportApproachSet?.has(ti) ||
          !isBareApronEligible(ti)
        ) {
          continue;
        }
        const dx = Math.max(0, rr.x - x, x - (rr.x + rr.w - 1));
        const dy = Math.max(0, rr.y - y, y - (rr.y + rr.h - 1));
        const dist = Math.hypot(dx, dy);
        if (dist < 1 || dist > 8) continue;
        const cargoNoise = fbm2(x * 0.14 + 5.3, y * 0.14 + 13.7, noiseSeedB + 1237);
        const nearRoad =
          (inBounds(x + 1, y) && roadTierArr[idxOf(x + 1, y)] > 0) ||
          (inBounds(x - 1, y) && roadTierArr[idxOf(x - 1, y)] > 0) ||
          (inBounds(x, y + 1) && roadTierArr[idxOf(x, y + 1)] > 0) ||
          (inBounds(x, y - 1) && roadTierArr[idxOf(x, y - 1)] > 0);
        if (cargoNoise > (nearRoad ? 0.34 : 0.46) && dist <= (nearRoad ? 8 : 5)) {
          zoneArr[ti] = 4;
          densityArr[ti] = 1;
        }
      }
    }
  }
}
