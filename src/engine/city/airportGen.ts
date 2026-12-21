import {
  AirportComplex,
  TileCoord,
  TileRect,
} from '../../types/game';
import {
  AirportCandidate,
  AirportLayoutKind,
  scanAirportCandidates,
} from './airportLayoutScan';
import { stampAirportCandidate } from './airportStamp';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';

export type {
  AirportClearwayCheckOptions,
  AirportClearwayResult,
  AirportTransitBuildKind,
} from './airportClearway';
export {
  checkAirportClearway,
  getAirportClearwayZoneAt,
} from './airportClearway';
export { findAirportExpansionPlan } from './airportExpansion';

export function placeAirportComplex(buf: CityGridBuffers): {
  airportComplex?: AirportComplex;
  airportAnchor: TileCoord;
} {
  const {
    cityName,
    rng,
    zoneArr,
    roadTierArr,
    roadAxisArr,
    airportClearwaySet,
    airportFrontageSet,
  } = buf;

  let airportAnchor: TileCoord = { x: 25, y: 122 };
  const orientation: 'H' | 'V' = rng() < 0.5 ? 'H' : 'V';
  const otherOri: 'H' | 'V' = orientation === 'H' ? 'V' : 'H';

  // Explicit dice-roll tree:
  // 1) 1 runway (55%) vs 2 runways (45%)
  // 2) If 2 runways: 1 unified midfield terminal (45%) vs 2 separate terminals (55%)
  // 3) If 2 terminals: adjacent midfield pair (65%) vs separate 2nd 1-runway site (35%)
  // 4) If adjacent pair: fixed 1-tile Tier 2 (45%) vs 2-tile Tier 3 (55%) full-length road
  const runwayCount: 1 | 2 = rng() < 0.45 ? 2 : 1;
  let desiredKind: AirportLayoutKind = 'single';
  let midfieldRoadWidth: 1 | 2 = 1;
  if (runwayCount === 2) {
    const unified = rng() < 0.45;
    if (unified) {
      desiredKind = 'midfield_unified';
    } else {
      const adjacent = rng() < 0.65;
      if (adjacent) {
        desiredKind = 'midfield_pair';
        midfieldRoadWidth = rng() < 0.55 ? 2 : 1;
      } else {
        desiredKind = 'separate_pair';
      }
    }
  }

  const singleSide = rng() < 0.5 ? -1 : 1;
  const secondSide = rng() < 0.5 ? -1 : 1;
  const secondOri: 'H' | 'V' = rng() < 0.5 ? orientation : otherOri;
  const staggered = desiredKind === 'midfield_pair' && rng() < 0.4;
  const staggerDelta = staggered ? (rng() < 0.5 ? 2 : -2) : 0;
  const pairGapOptions = midfieldRoadWidth === 2 ? [6, 7, 8] : [5, 6, 7];
  const pairGap = pairGapOptions[Math.floor(rng() * pairGapOptions.length)];
  const unifiedGap = rng() < 0.5 ? 7 : 6;
  const wantsCurbLoop = rng() < 0.5;
  const shapeRandSeed = Math.floor(rng() * 100000);
  const preRoadMode = Boolean(buf.reservationMask);

  const scan = (
    scanOri: 'H' | 'V',
    kind: AirportLayoutKind,
    scanGap: number,
    scanStg: number,
    roadW: 1 | 2,
    sideSign: number,
    seedXor: number,
    minUndevRatio: number,
    minDtDist: number,
    avoidPt?: { x: number; y: number; minDist: number }
  ) =>
    scanAirportCandidates(
      buf,
      shapeRandSeed,
      preRoadMode,
      scanOri,
      kind,
      scanGap,
      scanStg,
      roadW,
      sideSign,
      seedXor,
      minUndevRatio,
      minDtDist,
      avoidPt
    );

  let bestCandidate: AirportCandidate | null = null;
  let actualKind: AirportLayoutKind = desiredKind;

  if (desiredKind === 'midfield_unified') {
    bestCandidate =
      scan(orientation, 'midfield_unified', unifiedGap, 0, 1, 1, 0x9e3779b9, 0.45, 42) ??
      scan(otherOri, 'midfield_unified', unifiedGap, 0, 1, 1, 0x9e3779b9, 0.45, 42) ??
      scan(orientation, 'midfield_unified', 6, 0, 1, 1, 0x9e3779b9, 0.35, 38) ??
      scan(otherOri, 'midfield_unified', 6, 0, 1, 1, 0x9e3779b9, 0.35, 38);
    if (!bestCandidate) {
      actualKind = 'midfield_pair';
      bestCandidate =
        scan(orientation, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.38, 40) ??
        scan(otherOri, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.38, 40);
    }
  } else if (desiredKind === 'midfield_pair') {
    bestCandidate =
      scan(orientation, 'midfield_pair', pairGap, staggerDelta, midfieldRoadWidth, 1, 0x9e3779b9, 0.45, 44) ??
      scan(otherOri, 'midfield_pair', pairGap, 0, midfieldRoadWidth, 1, 0x9e3779b9, 0.4, 42) ??
      scan(orientation, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.35, 40) ??
      scan(otherOri, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.35, 40);
  } else {
    bestCandidate =
      scan(orientation, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.5, 46) ??
      scan(otherOri, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.4, 44);
  }

  if (!bestCandidate) {
    actualKind = 'single';
    bestCandidate =
      scan(orientation, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.15, 34) ??
      scan(otherOri, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.15, 34);
  }

  if (!bestCandidate) return { airportComplex: undefined, airportAnchor };

  const parkwayTiles: TileCoord[] = [];
  const curbLoopTiles: TileCoord[] = [];
  const midfieldStemTiles: TileCoord[] = [];
  const midfieldLoopCells: TileCoord[] = [];
  const parkwaySet = new Set<number>();

  const addParkwayTile = (x: number, y: number) => {
    const pi = idxOf(x, y);
    if (!parkwaySet.has(pi)) {
      parkwaySet.add(pi);
      parkwayTiles.push({ x, y });
    }
    airportFrontageSet.add(pi);
    airportClearwaySet?.delete(pi);
  };

  const stampCtx = {
    preRoadMode,
    wantsCurbLoop,
    parkwayTiles,
    parkwaySet,
    curbLoopTiles,
    midfieldStemTiles,
    midfieldLoopCells,
    addParkwayTile,
  };

  stampAirportCandidate(buf, stampCtx, bestCandidate, 'airport_parkway');

  // If rolled 'separate_pair', place a second independent 1-runway airport elsewhere on the map
  const allRunwayRects: TileRect[] = [...bestCandidate.runwayRects];
  const allTerminalRects: TileRect[] = [...bestCandidate.terminalRects];
  const allTiles: TileCoord[] = [...bestCandidate.tiles];
  const allAnchors: TileCoord[] = [...bestCandidate.passengerAnchors];
  let secondaryName: string | undefined;
  let secondaryAnchor: TileCoord | undefined;

  if (desiredKind === 'separate_pair') {
    const avoid = { x: bestCandidate.centerX, y: bestCandidate.centerY, minDist: 42 };
    const secondCand =
      scan(secondOri, 'single', 0, 0, 1, secondSide, 0x517cc1b7, 0.4, 38, avoid) ??
      scan(
        secondOri === 'H' ? 'V' : 'H',
        'single',
        0,
        0,
        1,
        secondSide,
        0x517cc1b7,
        0.25,
        34,
        avoid
      );
    if (secondCand) {
      actualKind = 'separate_pair';
      // Ensure stub IDs don't collide with primary airport stubs
      const stubLenBefore = buf.connectorStubs?.length ?? 0;
      stampAirportCandidate(buf, stampCtx, secondCand, 'airport2_parkway');
      if (buf.connectorStubs) {
        for (let i = stubLenBefore; i < buf.connectorStubs.length; i++) {
          buf.connectorStubs[i].id = `airport2_${buf.connectorStubs[i].id}`;
        }
      }
      allRunwayRects.push(...secondCand.runwayRects);
      allTerminalRects.push(...secondCand.terminalRects);
      allTiles.push(...secondCand.tiles);
      secondaryAnchor = secondCand.passengerAnchors[0];
      if (secondaryAnchor) allAnchors.push(secondaryAnchor);
      secondaryName = `${cityName} Airfield`;
    } else {
      actualKind = 'single';
    }
  }

  // Fallback legacy curb-loop for non-preRoad mode only
  if (!preRoadMode && wantsCurbLoop && actualKind !== 'midfield_unified') {
    const facilitySet = new Set(bestCandidate.facilityTiles.map((t) => idxOf(t.x, t.y)));
    const loopCandidates: { x: number; y: number; axis: 'H' | 'V' }[] = [];
    for (const ft of bestCandidate.facilityTiles) {
      for (const [dx, dy] of BFS_DIRS) {
        const sx = ft.x + dx;
        const sy = ft.y + dy;
        if (!inBounds(sx, sy)) continue;
        const si = idxOf(sx, sy);
        if (zoneArr[si] === 0 || zoneArr[si] === 5 || roadTierArr[si] >= 2 || parkwaySet.has(si) || airportClearwaySet?.has(si)) continue;
        const touchHoriz =
          (inBounds(sx, sy - 1) && facilitySet.has(idxOf(sx, sy - 1))) ||
          (inBounds(sx, sy + 1) && facilitySet.has(idxOf(sx, sy + 1)));
        loopCandidates.push({ x: sx, y: sy, axis: touchHoriz ? 'H' : 'V' });
      }
    }
    for (const lc of loopCandidates) {
      const li = idxOf(lc.x, lc.y);
      if (roadTierArr[li] === 0 && !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, lc.x, lc.y, lc.axis)) {
        roadTierArr[li] = 1;
        markAxis(roadAxisArr, li, lc.axis);
        airportFrontageSet.add(li);
        airportClearwaySet?.delete(li);
        curbLoopTiles.push({ x: lc.x, y: lc.y });
      }
    }
  }

  const primaryTerminal = allTerminalRects[0];
  airportAnchor =
    allAnchors[0] ?? {
      x: primaryTerminal.x + Math.floor(primaryTerminal.w / 2),
      y: primaryTerminal.y + Math.floor(primaryTerminal.h / 2),
    };

  return {
    airportComplex: {
      name: `${cityName} Intl. Airport`,
      secondaryName,
      secondaryAnchor,
      runwayRect: allRunwayRects[0],
      terminalRect: primaryTerminal,
      tiles: allTiles,
      orientation: bestCandidate.orientation,
      archetype: actualKind === 'midfield_unified' || actualKind === 'midfield_pair' ? 'midfield_parkway' : 'outer_edge',
      layoutKind: actualKind,
      runwayRects: allRunwayRects,
      terminalRects: allTerminalRects,
      parkwayTiles,
      curbLoopTiles,
      midfieldLoopCells: midfieldLoopCells.length > 0 ? midfieldLoopCells : undefined,
      midfieldStemTiles: midfieldStemTiles.length > 0 ? midfieldStemTiles : undefined,
      passengerAnchors: allAnchors,
      expanded: false,
    },
    airportAnchor,
  };
}
