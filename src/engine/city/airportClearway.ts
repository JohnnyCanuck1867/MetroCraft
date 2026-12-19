import {
  AirportComplex,
  GameState,
  TileRect,
} from '../../types/game';
import { idxOf, inBounds } from './genHelpers';

export type AirportTransitBuildKind =
  | 'track'
  | 'station'
  | 'depot'
  | 'terminal'
  | 'portal'
  | 'facility';

export interface AirportClearwayCheckOptions {
  tier: number;
  kind: AirportTransitBuildKind;
}

export interface AirportClearwayResult {
  blocked: boolean;
  zone?: 'footprint' | 'clearway_1_3' | 'clearway_4_5';
  reason?: string;
}

export function getRunwayRects(airport: AirportComplex): TileRect[] {
  return airport.runwayRects && airport.runwayRects.length > 0
    ? airport.runwayRects
    : [airport.runwayRect];
}

export function getTerminalRects(airport: AirportComplex): TileRect[] {
  return airport.terminalRects && airport.terminalRects.length > 0
    ? airport.terminalRects
    : [airport.terminalRect];
}

export function isTileInRect(tx: number, ty: number, r: TileRect): boolean {
  return tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
}

/**
 * Computes graded runway clearway zone at tile `(tx, ty)`:
 * - `'footprint'`: inside runway/terminal complex tiles
 * - `'clearway_1_3'`: 1..3 tiles laterally off runway sides OR 1..3 tiles off runway ends
 * - `'clearway_4_5'`: 4..5 tiles beyond runway ends (approach/departure path)
 */
export function getAirportClearwayZoneAt(
  airport: AirportComplex | undefined,
  tx: number,
  ty: number
): 'footprint' | 'clearway_1_3' | 'clearway_4_5' | null {
  if (!airport) return null;

  if (airport.tiles.some((t) => t.x === tx && t.y === ty)) {
    return 'footprint';
  }

  // Airport terminals, parkway, and curb loops are exempt from side-clearway blocks
  // so players can build surface/streetcar/station access along the terminal frontage.
  for (const tr of getTerminalRects(airport)) {
    if (isTileInRect(tx, ty, tr)) return 'footprint';
  }
  if (airport.parkwayTiles?.some((t) => t.x === tx && t.y === ty)) {
    return null;
  }
  if (airport.curbLoopTiles?.some((t) => t.x === tx && t.y === ty)) {
    return null;
  }
  if (airport.midfieldLoopCells?.some((t) => t.x === tx && t.y === ty)) {
    return null;
  }

  let bestZone: 'clearway_1_3' | 'clearway_4_5' | null = null;

  for (const r of getRunwayRects(airport)) {
    const isHoriz = r.w >= r.h;
    const dx = tx < r.x ? r.x - tx : tx >= r.x + r.w ? tx - (r.x + r.w - 1) : 0;
    const dy = ty < r.y ? r.y - ty : ty >= r.y + r.h ? ty - (r.y + r.h - 1) : 0;

    if (isHoriz) {
      // Approach / departure ends (1..5 tiles off east/west ends across runway width)
      if (dx >= 1 && dx <= 5 && dy === 0) {
        if (dx <= 3) return 'clearway_1_3';
        bestZone = 'clearway_4_5';
        continue;
      }
      // Lateral clearway (1..3 tiles north/south of runway) & 1..3 end shoulders
      if (dx <= 3 && dy <= 3 && Math.max(dx, dy) >= 1) {
        if (dy <= 1 || dx === 0) {
          return 'clearway_1_3';
        }
      }
    } else {
      // Vertical runway: approach / departure ends (1..5 tiles off north/south ends)
      if (dy >= 1 && dy <= 5 && dx === 0) {
        if (dy <= 3) return 'clearway_1_3';
        bestZone = 'clearway_4_5';
        continue;
      }
      // Lateral clearway (1..3 tiles east/west of runway) & 1..3 end shoulders
      if (dy <= 3 && dx <= 3 && Math.max(dx, dy) >= 1) {
        if (dx <= 1 || dy === 0) {
          return 'clearway_1_3';
        }
      }
    }
  }

  return bestZone;
}

/**
 * Enforces graded airport runway clearway exclusion rules:
 * - Underground (`tier < 0`): permitted everywhere (runways, terminals, clearways 1..5).
 * - Complex footprint & Clearway Zones `1-3`: blocks all surface and elevated transit.
 * - Approach Clearway Zones `4-5` (off runway ends): allows surface (`tier === 0`) ROW track guideways,
 *   while blocking elevated (`>= +1`) guideways, portals, depots, terminals, facilities, and stations.
 */
export function checkAirportClearway(
  gameState: GameState,
  tx: number,
  ty: number,
  opts: AirportClearwayCheckOptions
): AirportClearwayResult {
  if (opts.tier < 0) return { blocked: false };
  const zone = getAirportClearwayZoneAt(gameState.airportComplex, tx, ty);
  if (!zone) return { blocked: false };

  if (zone === 'footprint') {
    return {
      blocked: true,
      zone,
      reason:
        'Surface/elevated transit cannot overlap airport runway or terminal grounds (build underground -1/-2/-3).',
    };
  }

  if (zone === 'clearway_1_3') {
    return {
      blocked: true,
      zone,
      reason:
        'Blocked by Airport Runway Clearway (Zones 1–3 prohibit surface & elevated transit; tunnel underground).',
    };
  }

  // zone === 'clearway_4_5'
  if (opts.kind === 'track' && opts.tier === 0) {
    return { blocked: false, zone };
  }

  return {
    blocked: true,
    zone,
    reason:
      'Airport Approach Clearway (Zones 4–5): elevated structures, portals, depots, and stations prohibited (surface ROW track or underground tunnel only).',
  };
}

export function collectClearwayIndicesForRunways(
  runwayRects: TileRect[],
  exemptSet: Set<number>
): { roadClearway: Set<number>; approachZoneClearway: Set<number> } {
  const roadClearway = new Set<number>();
  const approachZoneClearway = new Set<number>();
  for (const r of runwayRects) {
    const isHoriz = r.w >= r.h;
    const padX = isHoriz ? 5 : 3;
    const padY = isHoriz ? 3 : 5;
    for (let y = r.y - padY; y <= r.y + r.h + padY - 1; y++) {
      for (let x = r.x - padX; x <= r.x + r.w + padX - 1; x++) {
        if (!inBounds(x, y)) continue;
        const ti = idxOf(x, y);
        if (exemptSet.has(ti)) continue;
        const dx = x < r.x ? r.x - x : x >= r.x + r.w ? x - (r.x + r.w - 1) : 0;
        const dy = y < r.y ? r.y - y : y >= r.y + r.h ? y - (r.y + r.h - 1) : 0;
        // Road exclusion: 2 blank tiles off runway ends (roads allowed on tile 3+, so 2-tile roads land on 3-4),
        // plus 1-tile lateral clearway beside runways so parallel concessions stay close and continuous.
        const inRoadClearway = isHoriz
          ? (dx >= 1 && dx <= 2 && dy <= 1) || (dx === 0 && dy === 1)
          : (dy >= 1 && dy <= 2 && dx <= 1) || (dy === 0 && dx === 1);
        if (inRoadClearway) roadClearway.add(ti);
        // Zone exclusion: keep full 1..5 tile landing/takeoff approach path clear of buildings.
        const inApproachZone = isHoriz
          ? dx >= 1 && dx <= 5 && dy === 0
          : dy >= 1 && dy <= 5 && dx === 0;
        if (inApproachZone) approachZoneClearway.add(ti);
      }
    }
  }
  return { roadClearway, approachZoneClearway };
}

export function buildRandomWingRects(
  rng: () => number,
  x0: number,
  y0: number,
  wAvail: number,
  hAvail: number,
  isHoriz: boolean,
  abutEdge: 'min' | 'max' | 'both'
): TileRect[] {
  const rects: TileRect[] = [];
  if (wAvail < 2 || hAvail < 2) return rects;

  if (isHoriz) {
    const mainW = Math.max(4, Math.min(wAvail, 4 + Math.floor(rng() * Math.max(1, wAvail - 4))));
    const mainX = x0 + Math.floor((wAvail - mainW) / 2);

    if (abutEdge === 'both') {
      // Unified midfield between N and S runways: bridge across full gap + staggered side wings abutting N & S
      const coreW = Math.max(3, Math.min(mainW, 3 + Math.floor(rng() * 3)));
      const coreX = x0 + Math.floor((wAvail - coreW) / 2);
      rects.push({ x: coreX, y: y0, w: coreW, h: hAvail });
      const topW = Math.max(4, Math.min(wAvail, mainW));
      const topX = Math.max(x0, Math.min(x0 + wAvail - topW, coreX - Math.floor(rng() * 3)));
      rects.push({ x: topX, y: y0, w: topW, h: Math.min(hAvail, 2) });
      const botW = Math.max(4, Math.min(wAvail, 4 + Math.floor(rng() * Math.max(1, wAvail - 4))));
      const botX = Math.max(x0, Math.min(x0 + wAvail - botW, coreX + coreW - botW + Math.floor(rng() * 3)));
      const botH = Math.min(hAvail, 2);
      rects.push({ x: botX, y: y0 + hAvail - botH, w: botW, h: botH });
      return rects;
    }

    const mainH = Math.max(2, Math.min(hAvail, 2 + Math.floor(rng() * Math.max(1, hAvail - 2))));
    const mainY = abutEdge === 'min' ? y0 : y0 + hAvail - mainH;
    rects.push({ x: mainX, y: mainY, w: mainW, h: mainH });

    if (hAvail >= 3) {
      const extW = Math.max(2, Math.min(mainW - 1, 2 + Math.floor(rng() * 3)));
      const extX = rng() < 0.5 ? mainX : mainX + mainW - extW;
      rects.push({ x: extX, y: y0, w: extW, h: hAvail });
    }
    if (wAvail >= 7 && rng() < 0.75) {
      const wingW = Math.max(2, Math.min(4, Math.floor(wAvail / 3)));
      const wingH = Math.max(2, Math.min(hAvail, 2 + Math.floor(rng() * Math.max(1, hAvail - 1))));
      const wingX = rng() < 0.5 ? Math.max(x0, mainX - 2) : Math.min(x0 + wAvail - wingW, mainX + mainW - 1);
      const wingY = abutEdge === 'min' ? y0 : y0 + hAvail - wingH;
      rects.push({ x: wingX, y: wingY, w: wingW, h: wingH });
    }
  } else {
    const mainH = Math.max(4, Math.min(hAvail, 4 + Math.floor(rng() * Math.max(1, hAvail - 4))));
    const mainY = y0 + Math.floor((hAvail - mainH) / 2);

    if (abutEdge === 'both') {
      const coreH = Math.max(3, Math.min(mainH, 3 + Math.floor(rng() * 3)));
      const coreY = y0 + Math.floor((hAvail - coreH) / 2);
      rects.push({ x: x0, y: coreY, w: wAvail, h: coreH });
      const leftH = Math.max(4, Math.min(hAvail, mainH));
      const leftY = Math.max(y0, Math.min(y0 + hAvail - leftH, coreY - Math.floor(rng() * 3)));
      rects.push({ x: x0, y: leftY, w: Math.min(wAvail, 2), h: leftH });
      const rightH = Math.max(4, Math.min(hAvail, 4 + Math.floor(rng() * Math.max(1, hAvail - 4))));
      const rightY = Math.max(y0, Math.min(y0 + hAvail - rightH, coreY + coreH - rightH + Math.floor(rng() * 3)));
      const rightW = Math.min(wAvail, 2);
      rects.push({ x: x0 + wAvail - rightW, y: rightY, w: rightW, h: rightH });
      return rects;
    }

    const mainW = Math.max(2, Math.min(wAvail, 2 + Math.floor(rng() * Math.max(1, wAvail - 2))));
    const mainX = abutEdge === 'min' ? x0 : x0 + wAvail - mainW;
    rects.push({ x: mainX, y: mainY, w: mainW, h: mainH });

    if (wAvail >= 3) {
      const extH = Math.max(2, Math.min(mainH - 1, 2 + Math.floor(rng() * 3)));
      const extY = rng() < 0.5 ? mainY : mainY + mainH - extH;
      rects.push({ x: x0, y: extY, w: wAvail, h: extH });
    }
    if (hAvail >= 7 && rng() < 0.75) {
      const wingH = Math.max(2, Math.min(4, Math.floor(hAvail / 3)));
      const wingW = Math.max(2, Math.min(wAvail, 2 + Math.floor(rng() * Math.max(1, wAvail - 1))));
      const wingY = rng() < 0.5 ? Math.max(y0, mainY - 2) : Math.min(y0 + hAvail - wingH, mainY + mainH - 1);
      const wingX = abutEdge === 'min' ? x0 : x0 + wAvail - wingW;
      rects.push({ x: wingX, y: wingY, w: wingW, h: wingH });
    }
  }

  return rects;
}
