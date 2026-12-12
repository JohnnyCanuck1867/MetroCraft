import {
  BusTerminal,
  CardinalEdge,
  GameState,
  Station,
  TileCoord,
  TransitRoute,
  isInfraOperational,
  isStreetcarForbiddenRoadTier,
  isSurfaceRoadTier,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';
import { getEffectiveRouteFleetProfile } from './fleetMix';

export const BUS_SLOTS_PER_BAY_TILE = 4;
export const STREETCAR_SLOTS_PER_BAY_TILE = 2;
export const THROUGH_ROUTE_SLOT_WEIGHT = 0.875;

export function getSlotsPerBayTile(mode?: 'bus' | 'streetcar'): number {
  return mode === 'streetcar' ? STREETCAR_SLOTS_PER_BAY_TILE : BUS_SLOTS_PER_BAY_TILE;
}

export const TERMINAL_BAY_COST = 1.35; // $M per regular bus bay tile
export const STREETCAR_TERMINAL_BAY_COST = 1.85; // $M per off-street streetcar bay tile
export const TERMINAL_STATION_LINK_COST = 0.45; // $M direct concourse transfer link
export const TERMINAL_KR_COST = 0.75; // $M per Kiss-and-Ride drop-off square

export const TERMINAL_BAY_MAINT_DAILY = 0.008; // $M/day per bay tile
export const TERMINAL_AUX_MAINT_DAILY = 0.002; // $M/day per linked station or K&R square

export const EDGE_DELTAS: Record<CardinalEdge, { dx: number; dy: number; label: string }> = {
  N: { dx: 0, dy: -1, label: 'North' },
  S: { dx: 0, dy: 1, label: 'South' },
  E: { dx: 1, dy: 0, label: 'East' },
  W: { dx: -1, dy: 0, label: 'West' },
};

export interface StationAnchorHit {
  kind: 'player' | 'regional';
  name: string;
  tiers: number[];
  isUnion?: boolean;
  playerStation?: Station;
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function areTiles8Contiguous(tiles: TileCoord[]): boolean {
  if (tiles.length <= 1) return true;
  const set = new Map<string, TileCoord>();
  for (const t of tiles) set.set(tileKey(t.x, t.y), t);

  const visited = new Set<string>();
  const queue: TileCoord[] = [tiles[0]];
  visited.add(tileKey(tiles[0].x, tiles[0].y));

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const k = tileKey(cur.x + dx, cur.y + dy);
        const nxt = set.get(k);
        if (nxt && !visited.has(k)) {
          visited.add(k);
          queue.push(nxt);
        }
      }
    }
  }
  return visited.size === set.size;
}

export function isAdjacent8ToAny(tx: number, ty: number, tiles: TileCoord[]): boolean {
  return tiles.some((t) => Math.max(Math.abs(t.x - tx), Math.abs(t.y - ty)) <= 1);
}

/**
 * Detect any existing rail/rapid-transit station anchor at surface tile (x, y)
 * eligible to attach to a Bus Terminal:
 * - Player-built Station headhouse or surface/elevated station tile (0, +1, or 3D Jenga underground complex)
 * - Regional Rail Station tile (e.g., Dominion Union or suburban GO/regional stops)
 */
export function getStationAnchorAt(
  gameState: GameState,
  x: number,
  y: number
): StationAnchorHit | null {
  const regHit = gameState.regionalStations.find((rs) => rs.x === x && rs.y === y);
  if (regHit) {
    return {
      kind: 'regional',
      name: regHit.name,
      tiers: [0],
      isUnion: regHit.isUnion,
    };
  }

  const playerHead = gameState.stations.find((s) => s.x === x && s.y === y);
  if (playerHead) {
    return {
      kind: 'player',
      name: playerHead.name,
      tiers: playerHead.tiers,
      isUnion: playerHead.isUnion,
      playerStation: playerHead,
    };
  }

  const unionPoi = gameState.pois?.find(
    (p) =>
      p.type === 'union_hub' &&
      p.rect &&
      x >= p.rect.x &&
      x < p.rect.x + p.rect.w &&
      y >= p.rect.y &&
      y < p.rect.y + p.rect.h
  );
  if (unionPoi) {
    const unionPlayer = gameState.stations.find((s) => s.isUnion);
    if (unionPlayer) {
      return {
        kind: 'player',
        name: unionPlayer.name,
        tiers: unionPlayer.tiers,
        isUnion: true,
        playerStation: unionPlayer,
      };
    }
    return {
      kind: 'regional',
      name: unionPoi.name,
      tiers: [0],
      isUnion: true,
    };
  }

  return null;
}

export function isValidBusTerminalTile(
  gameState: GameState,
  x: number,
  y: number,
  role: 'bay' | 'station' | 'kiss_ride',
  ignoreTerminalId?: string | null,
  terminalMode: 'bus' | 'streetcar' = 'bus'
): { valid: boolean; reason?: string } {
  if (!inBounds(x, y)) return { valid: false, reason: 'Outside map boundary.' };
  const ti = idxOf(x, y);

  if (gameState.zoneArr[ti] === 0) {
    return {
      valid: false,
      reason:
        terminalMode === 'streetcar'
          ? 'Streetcar terminals cannot be built on water.'
          : 'Bus terminals cannot be built on water.',
    };
  }
  if (gameState.roadTierArr[ti] > 0) {
    return {
      valid: false,
      reason:
        terminalMode === 'streetcar'
          ? 'Terminal footprint must sit off-road adjacent to streets or surface tracks.'
          : 'Terminal footprint must sit off-road adjacent to surface streets.',
    };
  }

  // Overlap checks against other terminals
  for (const term of gameState.busTerminals || []) {
    if (ignoreTerminalId && term.id === ignoreTerminalId) continue;
    if (term.tiles.some((t) => t.x === x && t.y === y)) {
      return {
        valid: false,
        reason: 'Tile belongs to another Terminal — place adjacent parcels to auto-link as one intermodal hub.',
      };
    }
  }

  if (role === 'station') {
    const anchor = getStationAnchorAt(gameState, x, y);
    if (!anchor) {
      return { valid: false, reason: 'No Subway, LRT, or Regional Rail station at this tile.' };
    }
    return { valid: true };
  }

  // Bay tiles and K&R tiles respect parkland & major campus/airport/school parcels
  if (gameState.zoneArr[ti] === 5) {
    return { valid: false, reason: 'Cannot pave over designated parkland.' };
  }
  if (gameState.regionalRowArr && gameState.regionalRowArr[ti] > 0) {
    return { valid: false, reason: 'Cannot pave over Regional Rail right-of-way (link its station tile instead).' };
  }
  if (gameState.airportComplex?.tiles.some((t) => t.x === x && t.y === y)) {
    return { valid: false, reason: 'Cannot build inside airport runway/apron zone.' };
  }
  if (gameState.universityComplex?.tiles.some((t) => t.x === x && t.y === y)) {
    return { valid: false, reason: 'Cannot build inside university campus grounds.' };
  }
  if (
    gameState.schools?.some(
      (s) =>
        x >= s.rect.x &&
        x < s.rect.x + s.rect.w &&
        y >= s.rect.y &&
        y < s.rect.y + s.rect.h
    )
  ) {
    return { valid: false, reason: 'Cannot pave over school grounds.' };
  }
  if (
    gameState.depots.some((d) => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h)
  ) {
    return { valid: false, reason: 'Overlaps an existing Depot / Yard.' };
  }
  if (gameState.loops.some((l) => (l.tier ?? 0) === 0 && l.x === x && l.y === y)) {
    return { valid: false, reason: 'Overlaps a surface Turnaround Loop.' };
  }
  if (gameState.parkRides.some((p) => p.x === x && p.y === y)) {
    return { valid: false, reason: 'Overlaps a Park-and-Ride lot.' };
  }
  if ((gameState.kissRides || []).some((k) => k.x === x && k.y === y)) {
    return { valid: false, reason: 'Overlaps a standalone Kiss-and-Ride square.' };
  }
  if (gameState.safetyIslands.some((isl) => isl.x === x && isl.y === y)) {
    return { valid: false, reason: 'Overlaps a Streetcar Safety Island.' };
  }
  // Surface rail tracks at tier 0: heavy rail blocks any terminal; bus bays also yield to streetcar tracks
  const tier0Tracks = gameState.tracks.filter((tr) => tr.tier === 0 && tr.x === x && tr.y === y);
  if (
    tier0Tracks.some((tr) =>
      terminalMode === 'streetcar'
        ? tr.mode === 'subway'
        : true
    )
  ) {
    return {
      valid: false,
      reason:
        terminalMode === 'streetcar'
          ? 'Heavy-rail subway track occupies tier 0 here.'
          : 'Surface rail track occupies tier 0 here (build at a station or span overhead at +1 / below at -1).',
    };
  }

  if (role === 'kiss_ride' && getRoadAbuttingEdges(gameState, x, y).length === 0) {
    return {
      valid: false,
      reason: 'Kiss-and-Ride squares must touch a surface road (tiers 1–4, 7–8).',
    };
  }

  return { valid: true };
}

export function getRoadAbuttingEdges(
  gameState: GameState,
  x: number,
  y: number
): CardinalEdge[] {
  const edges: CardinalEdge[] = [];
  for (const edge of ['N', 'S', 'E', 'W'] as CardinalEdge[]) {
    const nx = x + EDGE_DELTAS[edge].dx;
    const ny = y + EDGE_DELTAS[edge].dy;
    if (!inBounds(nx, ny)) continue;
    const rt = gameState.roadTierArr[idxOf(nx, ny)];
    if (isSurfaceRoadTier(rt)) edges.push(edge);
  }
  return edges;
}

export function getTerminalAbuttingEdges(
  gameState: GameState,
  x: number,
  y: number,
  terminalMode: 'bus' | 'streetcar' = 'bus'
): CardinalEdge[] {
  const edges: CardinalEdge[] = [];
  for (const edge of ['N', 'S', 'E', 'W'] as CardinalEdge[]) {
    const nx = x + EDGE_DELTAS[edge].dx;
    const ny = y + EDGE_DELTAS[edge].dy;
    if (!inBounds(nx, ny)) continue;
    const rt = gameState.roadTierArr[idxOf(nx, ny)];
    if (
      isSurfaceRoadTier(rt) &&
      (terminalMode !== 'streetcar' || !isStreetcarForbiddenRoadTier(rt))
    ) {
      edges.push(edge);
      continue;
    }
    if (
      terminalMode === 'streetcar' &&
      gameState.tracks.some(
        (tr) =>
          tr.tier === 0 &&
          tr.x === nx &&
          tr.y === ny &&
          (tr.id === 'track_sc_mixed' || tr.id === 'track_sc_row')
      )
    ) {
      edges.push(edge);
    }
  }
  return edges;
}

export function getTerminalBayTiles(term: Pick<BusTerminal, 'tiles' | 'stationTiles' | 'kissAndRideTiles'>): TileCoord[] {
  const stationKeys = new Set((term.stationTiles || []).map((t) => tileKey(t.x, t.y)));
  const krKeys = new Set((term.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
  return term.tiles.filter((t) => {
    const k = tileKey(t.x, t.y);
    return !stationKeys.has(k) && !krKeys.has(k);
  });
}

export function getTerminalMaxBusSlots(
  term: Pick<BusTerminal, 'mode' | 'tiles' | 'stationTiles' | 'kissAndRideTiles'>
): number {
  return getTerminalBayTiles(term).length * getSlotsPerBayTile(term.mode);
}

export function getBusTerminalAtTile(
  gameState: GameState,
  x: number,
  y: number
): BusTerminal | null {
  for (const term of gameState.busTerminals || []) {
    if (term.tiles.some((t) => t.x === x && t.y === y)) return term;
  }
  return null;
}

/**
 * Finds all operational Bus & Streetcar Terminals directly abutting this terminal
 * (8-neighbor parcel adjacency or shared rail station concourse tiles) so they operate
 * as one combined intermodal station complex.
 */
export function getConnectedIntermodalTerminals(
  gameState: GameState,
  term: BusTerminal,
  includeIncomplete = false
): BusTerminal[] {
  if (!isInfraOperational(term) || (!includeIncomplete && term.incomplete)) return [];
  const all = (gameState.busTerminals || []).filter(
    (bt) => isInfraOperational(bt) && (includeIncomplete || !bt.incomplete)
  );

  const areTerminalsConnected = (a: BusTerminal, b: BusTerminal): boolean => {
    const aStn = new Set((a.stationTiles || []).map((t) => tileKey(t.x, t.y)));
    if ((b.stationTiles || []).some((t) => aStn.has(tileKey(t.x, t.y)))) return true;
    return a.tiles.some((ta) =>
      b.tiles.some((tb) => Math.max(Math.abs(ta.x - tb.x), Math.abs(ta.y - tb.y)) <= 1)
    );
  };

  const visited = new Set<string>([term.id]);
  const queue: BusTerminal[] = [term];
  const partners: BusTerminal[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const cand of all) {
      if (visited.has(cand.id)) continue;
      if (areTerminalsConnected(cur, cand)) {
        visited.add(cand.id);
        queue.push(cand);
        partners.push(cand);
      }
    }
  }
  return partners;
}

export interface TerminalRouteUsageEntry {
  route: TransitRoute;
  usageType: 'terminating' | 'through';
  slotWeight: number;
}

export interface TerminalCapacityStats {
  bayTileCount: number;
  stationTileCount: number;
  pendingStationTileCount: number;
  kissAndRideCount: number;
  maxSlots: number;
  usedSlots: number;
  slotRatio: number;
  assignedRoutes: TerminalRouteUsageEntry[];
  hourlyPaxLoad: number;
  maxPaxCap: number;
  paxRatio: number;
  canopyColor: string;
  linkedTerminalIds: string[];
  linkedTerminalNames: string[];
  hubStationNames: string[];
  isIntermodalHub: boolean;
}

/**
 * 7-Step Canopy Roof Fill Gradient:
 * Bright Green -> Lime -> Yellow -> Amber -> Orange -> Red -> Dark Red
 */
export function getTerminalCanopyColor(slotRatio: number, paxRatio = 0): string {
  const ratio = Math.max(slotRatio, paxRatio);
  if (ratio <= 0.25) return '#22c55e'; // Bright Green
  if (ratio <= 0.45) return '#84cc16'; // Lime Green
  if (ratio <= 0.65) return '#eab308'; // Yellow
  if (ratio <= 0.85) return '#f59e0b'; // Amber
  if (ratio <= 1.0) return '#f97316'; // Orange
  if (ratio <= 1.25) return '#ef4444'; // Red
  return '#991b1b'; // Dark Red
}

export function computeBusTerminalStats(
  gameState: GameState,
  term: BusTerminal
): TerminalCapacityStats {
  const bayTileCount = getTerminalBayTiles(term).length;
  const kissAndRideCount = (term.kissAndRideTiles || []).length;
  const maxSlots = bayTileCount * getSlotsPerBayTile(term.mode);

  const termKeys = new Set(term.tiles.map((t) => tileKey(t.x, t.y)));

  const assignedRoutes: TerminalRouteUsageEntry[] = [];
  let usedSlots = 0;
  let hourlyPaxLoad = 0;

  const targetMode = term.mode === 'streetcar' ? 'streetcar' : 'bus';
  for (const route of gameState.routes) {
    if (route.mode !== targetMode || !route.path || route.path.length === 0) continue;
    const touchesInside = route.path.some((p) => termKeys.has(tileKey(p.x, p.y)));
    if (!touchesInside) continue;

    const first = route.path[0];
    const last = route.path[route.path.length - 1];
    const startsHere = termKeys.has(tileKey(first.x, first.y));
    const endsHere = termKeys.has(tileKey(last.x, last.y));

    const specSlots = getEffectiveRouteFleetProfile(
      gameState,
      route,
      route.serviceType === 'Night' ? 'night' : 'peak'
    ).avgSlots;
    const isThrough = !startsHere && !endsHere;
    const slotWeight = +(specSlots * (isThrough ? THROUGH_ROUTE_SLOT_WEIGHT : 1.0)).toFixed(3);

    usedSlots += slotWeight;
    assignedRoutes.push({
      route,
      usageType: isThrough ? 'through' : 'terminating',
      slotWeight,
    });

    // Estimate terminal passenger throughput from connected routes
    const routePax = route.lastHourlyRiders || 0;
    hourlyPaxLoad += Math.round(routePax * (isThrough ? 0.28 : 0.48));
  }

  // Linked abutting Bus/Streetcar terminals form one combined intermodal complex
  const partnerTerminals = getConnectedIntermodalTerminals(gameState, term);
  for (const partner of partnerTerminals) {
    const pKeys = new Set(partner.tiles.map((t) => tileKey(t.x, t.y)));
    const pMode = partner.mode === 'streetcar' ? 'streetcar' : 'bus';
    for (const route of gameState.routes) {
      if (route.mode !== pMode || !route.path || route.path.length === 0) continue;
      if (route.path.some((p) => pKeys.has(tileKey(p.x, p.y)))) {
        hourlyPaxLoad += Math.round((route.lastHourlyRiders || 0) * 0.15);
      }
    }
  }

  // Collect direct and inherited rail station links across the combined complex (deduped by station tile)
  const seenStationKeys = new Set<string>();
  const hubStationNames: string[] = [];
  let activeStationLinkCount = 0;
  let pendingStationLinkCount = 0;

  for (const hubTerm of [term, ...partnerTerminals]) {
    for (const stTile of hubTerm.stationTiles || []) {
      const sk = tileKey(stTile.x, stTile.y);
      if (seenStationKeys.has(sk)) continue;
      seenStationKeys.add(sk);

      const pStn = gameState.stations.find((s) => s.x === stTile.x && s.y === stTile.y);
      if (pStn) {
        if (isInfraOperational(pStn)) {
          activeStationLinkCount++;
          hubStationNames.push(pStn.name);
          const stCrowd = computeStationCrowding(gameState, pStn);
          hourlyPaxLoad += Math.round(stCrowd.hourlyPaxLoad * 0.22);
        } else {
          pendingStationLinkCount++;
        }
      } else {
        const rsHit = gameState.regionalStations.find(
          (rs) => rs.x === stTile.x && rs.y === stTile.y
        );
        if (rsHit) {
          activeStationLinkCount++;
          hubStationNames.push(rsHit.name);
          hourlyPaxLoad += Math.round((gameState.regionalFreqPerHr || 2) * 180);
        }
      }
    }
  }

  const maxPaxCap = Math.max(
    900,
    bayTileCount * 950 +
      activeStationLinkCount * 1200 +
      partnerTerminals.length * 650 +
      kissAndRideCount * 350
  );
  const slotRatio = maxSlots > 0 ? usedSlots / maxSlots : usedSlots > 0 ? 1.5 : 0;
  const paxRatio = hourlyPaxLoad / maxPaxCap;
  const isIntermodalHub = activeStationLinkCount > 0 || partnerTerminals.length > 0;

  return {
    bayTileCount,
    stationTileCount: activeStationLinkCount,
    pendingStationTileCount: pendingStationLinkCount,
    kissAndRideCount,
    maxSlots,
    usedSlots: +usedSlots.toFixed(2),
    slotRatio,
    assignedRoutes,
    hourlyPaxLoad,
    maxPaxCap,
    paxRatio,
    canopyColor: term.incomplete ? '#64748b' : getTerminalCanopyColor(slotRatio, paxRatio),
    linkedTerminalIds: partnerTerminals.map((p) => p.id),
    linkedTerminalNames: partnerTerminals.map((p) => p.name),
    hubStationNames: Array.from(new Set(hubStationNames)),
    isIntermodalHub,
  };
}

export interface StationCrowdingStats {
  hourlyPaxLoad: number;
  maxPaxCap: number;
  ratio: number;
  statusLabel: 'Fluid' | 'Busy' | 'Crowded' | 'Severe Overcrowding';
}

export function computeStationCrowding(
  gameState: GameState,
  station: Station
): StationCrowdingStats {
  const surfCap = station.tiers.some((t) => t >= 0) ? 3200 : 0;
  const platCap = (station.platforms || []).reduce((sum, p) => {
    if (!isInfraOperational(p)) return sum;
    return sum + (p.tier === -1 ? 7500 : 9000);
  }, 0);
  const hasBusLink = (gameState.busTerminals || []).some(
    (bt) =>
      isInfraOperational(bt) &&
      !bt.incomplete &&
      bt.stationTiles.some(
        (st) =>
          (st.x === station.x && st.y === station.y) ||
          (station.platforms || []).some((p) =>
            p.tiles.some((pt) => pt.x === st.x && pt.y === st.y)
          )
      )
  );
  const maxTrackCount = Math.max(
    2,
    ...gameState.tracks
      .filter((tr) => tr.x === station.x && tr.y === station.y)
      .map((tr) => tr.trackCount ?? 2)
  );
  const trackBonusMult = maxTrackCount === 4 ? 1.45 : maxTrackCount === 3 ? 1.25 : 1.0;

  const baseCap = Math.max(
    3200,
    (surfCap + platCap + (station.isUnion ? 4500 : 0) + (hasBusLink ? 2400 : 0)) * trackBonusMult
  );
  const maxPaxCap = Math.round(baseCap);

  let hourlyPaxLoad = 0;
  const stTileKeys = new Set<string>([tileKey(station.x, station.y)]);
  for (const p of station.platforms || []) {
    for (const pt of p.tiles) stTileKeys.add(tileKey(pt.x, pt.y));
  }

  for (const route of gameState.routes) {
    if (route.isBlueprint || !route.path.length) continue;
    const hits = route.path.some((pt) => stTileKeys.has(tileKey(pt.x, pt.y)));
    if (hits) {
      const share = route.mode === 'subway' ? 0.34 : route.mode === 'lrt' ? 0.38 : 0.42;
      hourlyPaxLoad += Math.round((route.lastHourlyRiders || 0) * share);
    }
  }

  if (station.isUnion) {
    hourlyPaxLoad += Math.round((gameState.regionalFreqPerHr || 2) * 320);
  }

  const ratio = hourlyPaxLoad / Math.max(1, maxPaxCap);
  const statusLabel =
    ratio > 1.25
      ? 'Severe Overcrowding'
      : ratio > 1.0
      ? 'Crowded'
      : ratio > 0.72
      ? 'Busy'
      : 'Fluid';

  return { hourlyPaxLoad, maxPaxCap, ratio, statusLabel };
}

export function computeBusTerminalDraftDeltaCost(
  existingTerm: BusTerminal | null,
  draftTiles: TileCoord[],
  draftStationTiles: TileCoord[],
  draftKissRideTiles: TileCoord[],
  terminalMode: 'bus' | 'streetcar' = 'bus'
): number {
  const prevTileKeys = new Set((existingTerm?.tiles || []).map((t) => tileKey(t.x, t.y)));
  const stationSet = new Set(draftStationTiles.map((t) => tileKey(t.x, t.y)));
  const krSet = new Set(draftKissRideTiles.map((t) => tileKey(t.x, t.y)));
  const resolvedMode = existingTerm?.mode || terminalMode;
  const bayCost = resolvedMode === 'streetcar' ? STREETCAR_TERMINAL_BAY_COST : TERMINAL_BAY_COST;

  let addedCost = 0;
  for (const t of draftTiles) {
    const k = tileKey(t.x, t.y);
    if (prevTileKeys.has(k)) continue;
    if (stationSet.has(k)) addedCost += TERMINAL_STATION_LINK_COST;
    else if (krSet.has(k)) addedCost += TERMINAL_KR_COST;
    else addedCost += bayCost;
  }
  return +addedCost.toFixed(2);
}
