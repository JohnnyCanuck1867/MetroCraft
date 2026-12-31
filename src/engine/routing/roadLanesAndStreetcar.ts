import {
  DEPOT_SPECS,
  GRID_H,
  GRID_W,
  GameState,
  TileCoord,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isInfraOperational,
  isStreetcarForbiddenRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { isAtGradeRegionalCrossingTile } from '../city/roadAndCrossingHelpers';
import { EDGE_DELTAS } from '../terminals';

/**
 * True when moving by (dx, dy) travels ALONG the upper surface road deck of a highway overpass
 * (grade === 1: East-West surface road over V highway; grade === 2: North-South surface road over H highway).
 */
export function isOverpassSurfaceTraversal(grade: number, dx: number, dy: number): boolean {
  if (grade === 1) return dx !== 0 && dy === 0;
  if (grade === 2) return dy !== 0 && dx === 0;
  return false;
}

/**
 * Look up the crossing surface road tier (1..4, 7, 8) carried by a highway overpass deck (roadTier === 5, grade 1 or 2).
 */
export function getOverpassCrossingRoadTier(
  gameState: GameState,
  x: number,
  y: number
): number {
  if (!inBounds(x, y)) return 0;
  const ti = idxOf(x, y);
  if (gameState.roadTierArr[ti] !== 5) return 0;
  const grade = gameState.roadGradeArr[ti];
  if (grade !== 1 && grade !== 2) return 0;

  const dx = grade === 1 ? 1 : 0;
  const dy = grade === 2 ? 1 : 0;
  for (let dist = 1; dist <= 5; dist++) {
    for (const sign of [-1, 1]) {
      const nx = x + dx * dist * sign;
      const ny = y + dy * dist * sign;
      if (!inBounds(nx, ny)) continue;
      const nt = gameState.roadTierArr[idxOf(nx, ny)];
      if (isSurfaceRoadTier(nt)) return nt;
    }
  }
  return 2;
}

/**
 * Effective road tier at (x, y) given travel vector (stepDx, stepDy).
 * On a highway overpass (tier 5, grade 1/2), crossing along the surface overpass axis
 * returns the crossing street's tier (e.g. 30-60 km/h) instead of Highway 100 km/h;
 * if stepDx === 0 && stepDy === 0 in surface-deck context, resolves the crossing road tier.
 */
export function getEffectiveSurfaceRoadTierAt(
  gameState: GameState,
  x: number,
  y: number,
  stepDx = 0,
  stepDy = 0
): number {
  if (!inBounds(x, y)) return 0;
  const ti = idxOf(x, y);
  const rt = gameState.roadTierArr[ti];
  if (rt !== 5) return rt;
  const grade = gameState.roadGradeArr[ti];
  if (grade !== 1 && grade !== 2) return 5;
  if ((stepDx === 0 && stepDy === 0) || isOverpassSurfaceTraversal(grade, stepDx, stepDy)) {
    return getOverpassCrossingRoadTier(gameState, x, y);
  }
  return 5;
}

export function getStreetIntersectionName(gameState: GameState, tx: number, ty: number): string {
  const h = gameState.hStreetNames[ty] || 'Main St';
  const v = gameState.vStreetNames[tx] || 'Centre Ave';
  return `${h} & ${v}`;
}

export function getRoadDisplayName(gameState: GameState, tx: number, ty: number): string {
  const ti = idxOf(tx, ty);
  const rTier = gameState.roadTierArr[ti];
  if (rTier === 5) {
    return (
      gameState.highwayNames[`H:${ty}`] ||
      gameState.highwayNames[`V:${tx}`] ||
      'Provincial Highway'
    );
  }
  if (isConcessionRoadTier(rTier)) {
    return `${getStreetIntersectionName(gameState, tx, ty)} (${
      rTier === 8 ? 'County Hwy' : 'County Rd'
    })`;
  }
  return getStreetIntersectionName(gameState, tx, ty);
}

/**
 * Returns true if (x, y) is a surface road tile (tiers 1..4) directly abutting an operational
 * Bus/Streetcar Terminal's Entrance or Exit gate, OR its paired twin carriageway tile across
 * a divided arterial's yellow median (allowing legal left turns across the median into/out of terminals).
 */
export function isTerminalDrivewayRoadTile(
  gameState: GameState,
  x: number,
  y: number
): boolean {
  if (!inBounds(x, y)) return false;
  const ti = idxOf(x, y);
  const tier = gameState.roadTierArr[ti];
  if (!isSurfaceRoadTier(tier)) return false;

  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt) || bt.incomplete) continue;
    const gates = [bt.entrance, bt.exit];
    for (const gate of gates) {
      if (!gate) continue;
      const d = EDGE_DELTAS[gate.edgeDir];
      const rx = gate.x + d.dx;
      const ry = gate.y + d.dy;
      if (!inBounds(rx, ry)) continue;
      const rTier = gameState.roadTierArr[idxOf(rx, ry)];
      if (!isSurfaceRoadTier(rTier)) continue;
      if (rx === x && ry === y) return true;
      if (isDividedTwoTileRoadTier(rTier)) {
        const twin = getArterialTwinTile(gameState, rx, ry);
        if (twin && twin.x === x && twin.y === y) return true;
      }
    }
  }
  return false;
}

export function isSurfaceIntersectionTile(
  gameState: GameState,
  x: number,
  y: number
): boolean {
  if (!inBounds(x, y)) return false;
  const ti = idxOf(x, y);
  const tier = gameState.roadTierArr[ti];
  if (!isSurfaceRoadTier(tier)) return false;
  if (isTerminalDrivewayRoadTile(gameState, x, y)) return true;
  const isSurfV = (nx: number, ny: number) => {
    if (!inBounds(nx, ny)) return false;
    const nti = idxOf(nx, ny);
    const nt = gameState.roadTierArr[nti];
    if (isSurfaceRoadTier(nt)) {
      const na = gameState.roadAxisArr[nti];
      return na === 'V' || na === 'X' || na === '';
    }
    return nt === 5 && gameState.roadGradeArr[nti] === 2;
  };
  const isSurfH = (nx: number, ny: number) => {
    if (!inBounds(nx, ny)) return false;
    const nti = idxOf(nx, ny);
    const nt = gameState.roadTierArr[nti];
    if (isSurfaceRoadTier(nt)) {
      const na = gameState.roadAxisArr[nti];
      return na === 'H' || na === 'X' || na === '';
    }
    return nt === 5 && gameState.roadGradeArr[nti] === 1;
  };
  const nV = isSurfV(x, y - 1);
  const sV = isSurfV(x, y + 1);
  const wH = isSurfH(x - 1, y);
  const eH = isSurfH(x + 1, y);
  const hasPerpV = nV || sV;
  const hasPerpH = wH || eH;
  if (!hasPerpV || !hasPerpH) return false;
  if (!isDividedTwoTileRoadTier(tier)) {
    const armCount = (nV ? 1 : 0) + (sV ? 1 : 0) + (wH ? 1 : 0) + (eH ? 1 : 0);
    if (armCount <= 2) return false;
  }
  return true;
}

/**
 * Determine one-way North American right-hand carriageway directions for 3-tile highways:
 * - Horizontal highway: Top row = Westbound (dx = -1), Middle row = Median (blocked), Bottom row = Eastbound (dx = +1)
 * - Vertical highway: Left col = Southbound (dy = +1), Middle col = Median (blocked), Right col = Northbound (dy = -1)
 */
export function getHighwayCarriagewayDirs(
  gameState: GameState,
  x: number,
  y: number
): { allowedDx: -1 | 0 | 1; allowedDy: -1 | 0 | 1 } {
  const ti = idxOf(x, y);
  if (gameState.roadTierArr[ti] !== 5) return { allowedDx: 0, allowedDy: 0 };

  const segAxis = gameState.roadAxisArr[ti];
  const grade = gameState.roadGradeArr[ti];
  if (grade !== 3 && (segAxis === 'NW' || segAxis === 'NE')) {
    const nIs5 = y > 0 && gameState.roadTierArr[idxOf(x, y - 1)] === 5;
    const sIs5 = y + 1 < GRID_H && gameState.roadTierArr[idxOf(x, y + 1)] === 5;
    const wIs5 = x > 0 && gameState.roadTierArr[idxOf(x - 1, y)] === 5;
    const eIs5 = x + 1 < GRID_W && gameState.roadTierArr[idxOf(x + 1, y)] === 5;
    if (segAxis === 'NW') {
      if ((sIs5 && !nIs5) || (wIs5 && !eIs5)) return { allowedDx: -1, allowedDy: -1 };
      if ((nIs5 && !sIs5) || (eIs5 && !wIs5)) return { allowedDx: 1, allowedDy: 1 };
      return { allowedDx: 0, allowedDy: 0 };
    }
    if ((sIs5 && !nIs5) || (eIs5 && !wIs5)) return { allowedDx: -1, allowedDy: 1 };
    if ((nIs5 && !sIs5) || (wIs5 && !eIs5)) return { allowedDx: 1, allowedDy: -1 };
    return { allowedDx: 0, allowedDy: 0 };
  }

  let allowedDx: -1 | 0 | 1 = 0;
  let allowedDy: -1 | 0 | 1 = 0;

  let sampleX = x;
  if (gameState.roadGradeArr[ti] === 3) {
    if (x - 3 >= 0 && gameState.roadTierArr[idxOf(x - 3, y)] === 5) sampleX = x - 3;
    else if (x + 3 < GRID_W && gameState.roadTierArr[idxOf(x + 3, y)] === 5) sampleX = x + 3;
  }
  if (
    gameState.roadGradeArr[ti] === 0 ||
    gameState.roadGradeArr[ti] === 2 ||
    gameState.roadGradeArr[ti] === 3
  ) {
    const nIs5 = y > 0 && gameState.roadTierArr[idxOf(sampleX, y - 1)] === 5;
    const sIs5 = y + 1 < GRID_H && gameState.roadTierArr[idxOf(sampleX, y + 1)] === 5;
    const isHBand =
      gameState.roadAxisArr[idxOf(sampleX, y)] === 'H' ||
      gameState.roadGradeArr[idxOf(sampleX, y)] === 2 ||
      gameState.roadGradeArr[ti] === 3;
    if (isHBand) {
      if (sIs5 && !nIs5) allowedDx = -1;
      else if (nIs5 && !sIs5) allowedDx = 1;
    }
  }

  let sampleY = y;
  if (gameState.roadGradeArr[ti] === 3) {
    if (y - 3 >= 0 && gameState.roadTierArr[idxOf(x, y - 3)] === 5) sampleY = y - 3;
    else if (y + 3 < GRID_H && gameState.roadTierArr[idxOf(x, y + 3)] === 5) sampleY = y + 3;
  }
  if (
    gameState.roadGradeArr[ti] === 0 ||
    gameState.roadGradeArr[ti] === 1 ||
    gameState.roadGradeArr[ti] === 3
  ) {
    const wIs5 = x > 0 && gameState.roadTierArr[idxOf(x - 1, sampleY)] === 5;
    const eIs5 = x + 1 < GRID_W && gameState.roadTierArr[idxOf(x + 1, sampleY)] === 5;
    const isVBand =
      gameState.roadAxisArr[idxOf(x, sampleY)] === 'V' ||
      gameState.roadGradeArr[idxOf(x, sampleY)] === 1 ||
      gameState.roadGradeArr[ti] === 3;
    if (isVBand) {
      if (eIs5 && !wIs5) allowedDy = 1;
      else if (wIs5 && !eIs5) allowedDy = -1;
    }
  }

  return { allowedDx, allowedDy };
}

function isAirportSeamFenced(
  gameState: GameState,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): boolean {
  const fences = gameState.airportFenceEdges;
  if (!fences || fences.length === 0) return false;
  if (x1 === x2) {
    const seamY = Math.max(y1, y2);
    return fences.some((fe) => fe.axis === 'H' && fe.x1 === x1 && fe.y1 === seamY);
  }
  const seamX = Math.max(x1, x2);
  return fences.some((fe) => fe.axis === 'V' && fe.y1 === y1 && fe.x1 === seamX);
}

/**
 * Returns true when a divided arterial tile (or its twin carriageway across the yellow median)
 * directly borders an unfenced parallel airport service-road opening, letting buses make legal
 * left turns across the median without rendering full intersection crosswalk graphics.
 */
export function isUnfencedAirportServiceOpening(
  gameState: GameState,
  x: number,
  y: number
): boolean {
  const pwTiles = gameState.airportComplex?.parkwayTiles;
  if (!pwTiles || pwTiles.length === 0) return false;
  if (!inBounds(x, y)) return false;

  const ti = idxOf(x, y);
  const axis = gameState.roadAxisArr[ti];
  if (axis !== 'H' && axis !== 'V') return false;

  const checks: { cx: number; cy: number; nx: number; ny: number }[] = [];
  const pushAdj = (cx: number, cy: number) => {
    if (axis === 'H') {
      checks.push({ cx, cy, nx: cx, ny: cy - 1 });
      checks.push({ cx, cy, nx: cx, ny: cy + 1 });
    } else {
      checks.push({ cx, cy, nx: cx - 1, ny: cy });
      checks.push({ cx, cy, nx: cx + 1, ny: cy });
    }
  };

  pushAdj(x, y);
  // Check the paired twin tile across the yellow median so far-side buses can also turn left
  const twin = getArterialTwinTile(gameState, x, y);
  if (twin) pushAdj(twin.x, twin.y);

  for (const c of checks) {
    if (!inBounds(c.nx, c.ny)) continue;
    const isPw = pwTiles.some((t) => t.x === c.nx && t.y === c.ny);
    if (!isPw) continue;
    const nTier = gameState.roadTierArr[idxOf(c.nx, c.ny)];
    if (!isSurfaceRoadTier(nTier)) continue;
    if (!isAirportSeamFenced(gameState, c.cx, c.cy, c.nx, c.ny)) {
      return true;
    }
  }
  return false;
}

/**
 * Determine one-way North American right-hand carriageway directions for 2-tile divided roads (tiers 3, 4, 7, 8):
 * - Horizontal: Top row = Westbound (dx = -1), Bottom row = Eastbound (dx = +1)
 * - Vertical: Left col = Southbound (dy = +1), Right col = Northbound (dy = -1)
 * Returns { 0, 0 } on intersections and unfenced airport service-road openings so merges/turns stay legal.
 */
export function getArterialCarriagewayDirs(
  gameState: GameState,
  x: number,
  y: number
): { allowedDx: -1 | 0 | 1; allowedDy: -1 | 0 | 1 } {
  if (!inBounds(x, y)) return { allowedDx: 0, allowedDy: 0 };
  const ti = idxOf(x, y);
  const rawTier = gameState.roadTierArr[ti];
  const rawGrade = gameState.roadGradeArr[ti];
  const isOverpassDeck = rawTier === 5 && (rawGrade === 1 || rawGrade === 2);
  const rTier = isOverpassDeck ? getOverpassCrossingRoadTier(gameState, x, y) : rawTier;
  if (!isDividedTwoTileRoadTier(rTier)) return { allowedDx: 0, allowedDy: 0 };
  if (
    !isOverpassDeck &&
    (isSurfaceIntersectionTile(gameState, x, y) || isUnfencedAirportServiceOpening(gameState, x, y))
  ) {
    return { allowedDx: 0, allowedDy: 0 };
  }

  const isDivTileAt = (tx: number, ty: number) => {
    if (!inBounds(tx, ty)) return false;
    const eff = getEffectiveSurfaceRoadTierAt(gameState, tx, ty);
    return isDividedTwoTileRoadTier(eff);
  };

  const axis = isOverpassDeck
    ? rawGrade === 1
      ? 'H'
      : 'V'
    : gameState.roadAxisArr[ti];
  if (axis === 'H') {
    const nIsArt = isDivTileAt(x, y - 1);
    const sIsArt = isDivTileAt(x, y + 1);
    if (sIsArt && !nIsArt) return { allowedDx: -1, allowedDy: 0 };
    if (nIsArt && !sIsArt) return { allowedDx: 1, allowedDy: 0 };
  } else if (axis === 'V') {
    const wIsArt = isDivTileAt(x - 1, y);
    const eIsArt = isDivTileAt(x + 1, y);
    if (eIsArt && !wIsArt) return { allowedDx: 0, allowedDy: 1 };
    if (wIsArt && !eIsArt) return { allowedDx: 0, allowedDy: -1 };
  }

  return { allowedDx: 0, allowedDy: 0 };
}

/**
 * Find the paired twin carriageway tile across the yellow median on a 2-tile divided road (tiers 3, 4, 8),
 * including highway overpass bridge decks carrying a divided surface arterial.
 * Optional travelDx/travelDy disambiguates 2x2 arterial-meets-arterial intersections using RHT lane geometry.
 */
export function getArterialTwinTile(
  gameState: GameState,
  x: number,
  y: number,
  travelDx = 0,
  travelDy = 0
): { x: number; y: number; axis: 'H' | 'V'; isPositiveSide: boolean } | null {
  if (!inBounds(x, y)) return null;
  const ti = idxOf(x, y);
  const rawTier = gameState.roadTierArr[ti];
  const rawGrade = gameState.roadGradeArr[ti];
  const isOverpassDeck = rawTier === 5 && (rawGrade === 1 || rawGrade === 2);
  const rTier = isOverpassDeck ? getOverpassCrossingRoadTier(gameState, x, y) : rawTier;
  if (!isDividedTwoTileRoadTier(rTier)) return null;

  const isArtTile = (tx: number, ty: number) => {
    if (!inBounds(tx, ty)) return false;
    return isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, tx, ty));
  };

  let axis = isOverpassDeck
    ? rawGrade === 1
      ? 'H'
      : 'V'
    : gameState.roadAxisArr[ti];
  if (axis === 'X') {
    const hasHorizArtNeighbor =
      (x > 0 && isArtTile(x - 1, y) && gameState.roadAxisArr[idxOf(x - 1, y)] === 'H') ||
      (x + 1 < GRID_W && isArtTile(x + 1, y) && gameState.roadAxisArr[idxOf(x + 1, y)] === 'H');
    const hasVertArtNeighbor =
      (y > 0 && isArtTile(x, y - 1) && gameState.roadAxisArr[idxOf(x, y - 1)] === 'V') ||
      (y + 1 < GRID_H && isArtTile(x, y + 1) && gameState.roadAxisArr[idxOf(x, y + 1)] === 'V');
    if (hasHorizArtNeighbor && !hasVertArtNeighbor) axis = 'H';
    else if (hasVertArtNeighbor && !hasHorizArtNeighbor) axis = 'V';
    else if (travelDx !== 0 && travelDy === 0) axis = 'H';
    else if (travelDy !== 0 && travelDx === 0) axis = 'V';
    else return null;
  }

  if (axis === 'H') {
    const nIsArt = isArtTile(x, y - 1);
    const sIsArt = isArtTile(x, y + 1);
    if (sIsArt && !nIsArt) return { x, y: y + 1, axis: 'H', isPositiveSide: false };
    if (nIsArt && !sIsArt) return { x, y: y - 1, axis: 'H', isPositiveSide: true };
    if (nIsArt && sIsArt && travelDx !== 0) {
      const ty = y - travelDx; // Eastbound (+1) -> y-1; Westbound (-1) -> y+1
      if (isArtTile(x, ty)) {
        return { x, y: ty, axis: 'H', isPositiveSide: travelDx > 0 };
      }
    }
  } else if (axis === 'V') {
    const wIsArt = isArtTile(x - 1, y);
    const eIsArt = isArtTile(x + 1, y);
    if (eIsArt && !wIsArt) return { x: x + 1, y, axis: 'V', isPositiveSide: false };
    if (wIsArt && !eIsArt) return { x: x - 1, y, axis: 'V', isPositiveSide: true };
    if (wIsArt && eIsArt && travelDy !== 0) {
      const tx = x + travelDy; // Southbound (+1) -> x+1; Northbound (-1) -> x-1
      if (isArtTile(tx, y)) {
        return { x: tx, y, axis: 'V', isPositiveSide: travelDy < 0 };
      }
    }
  }

  return null;
}

/**
 * Checks whether a < 70 km/h surface cross street meets a Concession Highway tile (tier 7 or 8)
 * along the Horizontal ('H') or Vertical ('V') axis, enabling straight cross-street streetcar continuation
 * without allowing turns onto the >= 70 km/h highway lanes.
 */
export function getConcessionCrossStreetAxes(
  gameState: GameState,
  tx: number,
  ty: number
): { allowH: boolean; allowV: boolean } {
  if (!inBounds(tx, ty)) return { allowH: false, allowV: false };
  const isStreetcarLegalApproach = (nx: number, ny: number, axis: 'H' | 'V'): boolean => {
    if (!inBounds(nx, ny)) return false;
    const nti = idxOf(nx, ny);
    const nt = gameState.roadTierArr[nti];
    if (nt === 5) {
      const grade = gameState.roadGradeArr[nti];
      if ((axis === 'H' && grade === 1) || (axis === 'V' && grade === 2)) {
        const crossTier = getOverpassCrossingRoadTier(gameState, nx, ny);
        return crossTier > 0 && !isStreetcarForbiddenRoadTier(crossTier);
      }
      return false;
    }
    return isSurfaceRoadTier(nt) && !isStreetcarForbiddenRoadTier(nt);
  };

  const scanAxisForCrossStreet = (dx: number, dy: number, axis: 'H' | 'V'): boolean => {
    for (const sign of [-1, 1]) {
      for (let step = 1; step <= 3; step++) {
        const nx = tx + dx * step * sign;
        const ny = ty + dy * step * sign;
        if (!inBounds(nx, ny)) break;
        const nt = gameState.roadTierArr[idxOf(nx, ny)];
        if (nt === 0) break;
        if (isStreetcarLegalApproach(nx, ny, axis)) return true;
        if (!isConcessionRoadTier(nt)) break;
      }
    }
    return false;
  };

  return {
    allowH: scanAxisForCrossStreet(1, 0, 'H'),
    allowV: scanAxisForCrossStreet(0, 1, 'V'),
  };
}

export function isMixedStreetcarCrossingAllowedAtConcession(
  gameState: GameState,
  tx: number,
  ty: number
): boolean {
  if (!inBounds(tx, ty)) return false;
  const ti = idxOf(tx, ty);
  const rt = gameState.roadTierArr[ti];
  if (!isConcessionRoadTier(rt)) return false;
  const { allowH, allowV } = getConcessionCrossStreetAxes(gameState, tx, ty);
  return allowH || allowV;
}

/**
 * Mixed-traffic streetcar tracks (track_sc_mixed) must stay on surface roads < 70 km/h (tiers 1..4),
 * or cross Concession Highways (tiers 7..8) perpendicularly at signalized intersections,
 * or sit directly adjacent to / connecting a Loop, Streetcar Terminal, Surface Station (0),
 * Streetcar Carhouse perimeter, or Dedicated ROW streetcar track (track_sc_row).
 */
export function canPlaceMixedStreetcarAt(
  gameState: GameState,
  tx: number,
  ty: number
): boolean {
  if (!inBounds(tx, ty)) return false;
  const ti = idxOf(tx, ty);
  if (gameState.zoneArr[ti] === 0) return false;
  if (isAtGradeRegionalCrossingTile(gameState, tx, ty)) return false;
  const rt = gameState.roadTierArr[ti];
  if (rt > 0) {
    if (!isStreetcarForbiddenRoadTier(rt)) return true;
    if (rt === 5) {
      const grade = gameState.roadGradeArr[ti];
      if (grade === 1 || grade === 2) {
        const crossTier = getOverpassCrossingRoadTier(gameState, tx, ty);
        return crossTier > 0 && !isStreetcarForbiddenRoadTier(crossTier);
      }
      return false;
    }
    if (rt === 6) return false;
    if (isMixedStreetcarCrossingAllowedAtConcession(gameState, tx, ty)) return true;
    // Allow abutting off-street loops, terminals, carhouses, or dedicated ROW links
    for (const tr of gameState.tracks) {
      if (tr.tier === 0 && tr.id === 'track_sc_row' && Math.abs(tr.x - tx) + Math.abs(tr.y - ty) <= 1) {
        return true;
      }
    }
    return false;
  }

  // Adjacent or on a tier-0 Turnaround Loop
  for (const l of gameState.loops) {
    if ((l.tier ?? 0) !== 0) continue;
    const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
    if (lTiles.some((lt) => Math.abs(lt.x - tx) + Math.abs(lt.y - ty) <= 1)) {
      return true;
    }
  }

  // Adjacent or on a Streetcar Terminal
  for (const bt of gameState.busTerminals || []) {
    if (bt.mode !== 'streetcar') continue;
    if (bt.tiles.some((t) => Math.abs(t.x - tx) + Math.abs(t.y - ty) <= 1)) {
      return true;
    }
  }

  // Adjacent or on a Surface Station (0)
  for (const stn of gameState.stations) {
    if (!stn.tiers.includes(0)) continue;
    if (Math.abs(stn.x - tx) + Math.abs(stn.y - ty) <= 1) return true;
  }

  // Inside or adjacent to Streetcar Carhouse perimeter (allows explicit lead-in rail into depot footprint)
  for (const d of gameState.depots) {
    if (DEPOT_SPECS[d.specId]?.category !== 'streetcar') continue;
    const adjX = tx >= d.x - 1 && tx <= d.x + d.w;
    const adjY = ty >= d.y - 1 && ty <= d.y + d.h;
    if (adjX && adjY) return true;
  }

  // Adjacent or on Dedicated ROW track (track_sc_row)
  for (const tr of gameState.tracks) {
    if (tr.tier === 0 && tr.id === 'track_sc_row') {
      if (Math.abs(tr.x - tx) + Math.abs(tr.y - ty) <= 1) return true;
    }
  }

  return false;
}

/**
 * Shortest legal 4-neighbor track stretch path between start and end for tile-by-tile track building.
 */
export function computeStreetcarStretchPath(
  gameState: GameState,
  start: TileCoord,
  end: TileCoord,
  specId: string
): TileCoord[] {
  if (!inBounds(start.x, start.y) || !inBounds(end.x, end.y)) return [];
  const isLegal = (x: number, y: number): boolean => {
    if (!inBounds(x, y)) return false;
    const ti = idxOf(x, y);
    if (gameState.zoneArr[ti] === 0) return false;
    if (
      gameState.depots.some(
        (d) =>
          d.specId.startsWith('bus') &&
          x >= d.x &&
          x < d.x + d.w &&
          y >= d.y &&
          y < d.y + d.h
      )
    ) {
      return false;
    }
    if (specId === 'track_sc_mixed') {
      return canPlaceMixedStreetcarAt(gameState, x, y);
    }
    if (
      specId === 'track_sc_row' &&
      gameState.roadTierArr[ti] > 0 &&
      isAtGradeRegionalCrossingTile(gameState, x, y)
    ) {
      return false;
    }
    return true;
  };

  if (!isLegal(start.x, start.y) || !isLegal(end.x, end.y)) return [];
  if (start.x === end.x && start.y === end.y) return [{ x: start.x, y: start.y, tier: 0 }];

  interface StretchNode {
    x: number;
    y: number;
    dx: number;
    dy: number;
    g: number;
    f: number;
    parent: StretchNode | null;
  }

  const open: StretchNode[] = [
    {
      x: start.x,
      y: start.y,
      dx: 0,
      dy: 0,
      g: 0,
      f: Math.hypot(end.x - start.x, end.y - start.y),
      parent: null,
    },
  ];
  const visited = new Map<string, number>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let iter = 0;
  while (open.length > 0 && iter < 12000) {
    iter++;
    let bi = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bi].f) bi = i;
    }
    const curr = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();

    if (curr.x === end.x && curr.y === end.y) {
      const out: TileCoord[] = [];
      let p: StretchNode | null = curr;
      while (p) {
        out.unshift({ x: p.x, y: p.y, tier: 0 });
        p = p.parent;
      }
      return out;
    }

    for (const [dx, dy] of dirs) {
      const nx = curr.x + dx;
      const ny = curr.y + dy;
      if (!isLegal(nx, ny)) continue;
      if (specId === 'track_sc_mixed') {
        const currTi = idxOf(curr.x, curr.y);
        const nextTi = idxOf(nx, ny);
        const currRT = gameState.roadTierArr[currTi];
        const nextRT = gameState.roadTierArr[nextTi];
        const currGrade = gameState.roadGradeArr[currTi];
        const nextGrade = gameState.roadGradeArr[nextTi];
        if (currRT === 5 && !isOverpassSurfaceTraversal(currGrade, dx, dy)) continue;
        if (nextRT === 5 && !isOverpassSurfaceTraversal(nextGrade, dx, dy)) continue;
        const moveAxis: 'H' | 'V' = dx !== 0 ? 'H' : 'V';
        if (isConcessionRoadTier(currRT)) {
          const currCross = getConcessionCrossStreetAxes(gameState, curr.x, curr.y);
          if (!(moveAxis === 'H' ? currCross.allowH : currCross.allowV)) continue;
        }
        if (isConcessionRoadTier(nextRT)) {
          const nextCross = getConcessionCrossStreetAxes(gameState, nx, ny);
          if (!(moveAxis === 'H' ? nextCross.allowH : nextCross.allowV)) continue;
        }
      }
      const isTurn = (curr.dx !== 0 || curr.dy !== 0) && (dx !== curr.dx || dy !== curr.dy);
      const roadBoost = gameState.roadTierArr[idxOf(nx, ny)] > 0 ? 0 : 0.35;
      const ng = curr.g + 1 + (isTurn ? 0.12 : 0) + roadBoost;
      const k = `${nx},${ny},${dx},${dy}`;
      if ((visited.get(k) ?? Infinity) <= ng) continue;
      visited.set(k, ng);
      open.push({
        x: nx,
        y: ny,
        dx,
        dy,
        g: ng,
        f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.02,
        parent: curr,
      });
    }
  }

  return [];
}
