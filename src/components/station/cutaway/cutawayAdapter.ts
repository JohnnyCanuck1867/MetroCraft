import {
  DEFAULT_ROUTE_COLORS,
  GameState,
  PlatformTier,
  RetailSpace,
  Station,
  StationCorridor,
  StationPlatform,
  StationWashroom,
  TransitMode,
} from '../../../types/game';
import { idxOf, inBounds } from '../../../engine/cityGenerator';
import { buildPlatformTiles } from '../../../engine/stations';
import { resolveStreetTierFacilityName } from '../../../engine/pathfinding';
import { formatStationLcdName } from '../../../engine/naming/facilityNaming';
import {
  CUTAWAY_CENTER,
  CUTAWAY_GRID,
  CutawayCorridor,
  CutawayDir,
  CutawayMode,
  CutawayNeighborPlatform,
  CutawayPayload,
  CutawayPlatform,
  CutawayPortal,
  CutawayRetail,
  CutawayRoadTile,
  CutawayShaft,
  CutawayTerminal,
  CutawayTrack,
  CutawayWashroom,
  CutawayWaterCell,
} from './cutawayTypes';

function toLocal(wx: number, wy: number, sx: number, sy: number): [number, number] {
  return [wx - sx + CUTAWAY_CENTER.x, wy - sy + CUTAWAY_CENTER.y];
}

function toWorld(lx: number, ly: number, sx: number, sy: number): { x: number; y: number } {
  return { x: sx + (lx - CUTAWAY_CENTER.x), y: sy + (ly - CUTAWAY_CENTER.y) };
}

function inLocal(lx: number, ly: number): boolean {
  return lx >= 0 && lx < CUTAWAY_GRID && ly >= 0 && ly < CUTAWAY_GRID;
}

function railSysToCutawayMode(sys?: string): CutawayMode {
  return sys === 'light_rail' || sys === 'lrt_sc' ? 'LRT' : 'SUB';
}

function cutawayModeToRailSys(mode: CutawayMode): 'light_rail' | 'subway' {
  return mode === 'SUB' ? 'subway' : 'light_rail';
}

function trackModeToCutawayMode(mode: TransitMode): CutawayMode | null {
  if (mode === 'subway') return 'SUB';
  if (mode === 'lrt') return 'LRT';
  if (mode === 'streetcar') return 'SC';
  return null;
}

function normalizeDir(raw?: string): CutawayDir {
  if (raw === 'S' || raw === 'south') return 'S';
  if (raw === 'E' || raw === 'east') return 'E';
  if (raw === 'W' || raw === 'west') return 'W';
  return 'N';
}

function inferPortalMode(gameState: GameState, x1: number, y1: number, x2: number, y2: number, fallback: TransitMode): TransitMode {
  for (const tr of gameState.tracks) {
    if ((tr.x === x1 && tr.y === y1) || (tr.x === x2 && tr.y === y2)) {
      if (tr.mode === 'subway' || tr.mode === 'lrt' || tr.mode === 'streetcar') return tr.mode;
    }
  }
  return fallback;
}

function buildLocalTracks(gameState: GameState, sx: number, sy: number): CutawayTrack[] {
  const byTierMode = new Map<string, Set<string>>();
  for (const tr of gameState.tracks) {
    const mode = trackModeToCutawayMode(tr.mode);
    if (!mode) continue;
    const tier = Math.max(-3, Math.min(1, tr.tier)) as PlatformTier;
    const [lx, ly] = toLocal(tr.x, tr.y, sx, sy);
    if (!inLocal(lx, ly)) continue;
    const k = `${tier}|${mode}`;
    let set = byTierMode.get(k);
    if (!set) {
      set = new Set();
      byTierMode.set(k, set);
    }
    set.add(`${lx},${ly}`);
  }

  const out: CutawayTrack[] = [];
  for (const [k, cellSet] of byTierMode.entries()) {
    const [tierStr, modeStr] = k.split('|');
    const tier = Number(tierStr) as PlatformTier;
    const mode = modeStr as CutawayMode;
    const cells = Array.from(cellSet).map((s) => s.split(',').map(Number) as [number, number]);
    const visited = new Set<string>();

    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    // Trace clean orthogonal runs so curved/rail lines read continuously in isometric
    for (const start of cells) {
      const sk = `${start[0]},${start[1]}`;
      if (visited.has(sk)) continue;
      const path: [number, number][] = [start];
      visited.add(sk);
      let curr = start;
      let prevDir: [number, number] | null = null;
      while (true) {
        let nextCell: [number, number] | null = null;
        let nextDir: [number, number] | null = null;
        const orderedDirs: [number, number][] = prevDir
          ? [prevDir, ...dirs.filter((d) => d[0] !== prevDir![0] || d[1] !== prevDir![1])]
          : dirs;
        for (const d of orderedDirs) {
          const nx = curr[0] + d[0];
          const ny = curr[1] + d[1];
          const nk = `${nx},${ny}`;
          if (cellSet.has(nk) && !visited.has(nk)) {
            nextCell = [nx, ny];
            nextDir = d;
            break;
          }
        }
        if (!nextCell) break;
        visited.add(`${nextCell[0]},${nextCell[1]}`);
        path.push(nextCell);
        curr = nextCell;
        prevDir = nextDir;
      }
      if (path.length >= 2) {
        out.push({ tier, mode, path });
      } else {
        // Lone tile still draws as short segment stub so single tiles stay visible
        out.push({ tier, mode, path: [start, [start[0], start[1]]] });
      }
    }
  }
  return out;
}

export function resolveCutawayStationName(
  gameState: GameState,
  station: Station | null,
  sx: number,
  sy: number,
  toolName?: string,
  toolNameIsAuto?: boolean
): { name: string; isProtoName: boolean } {
  const autoName = resolveStreetTierFacilityName(gameState, sx, sy, 'Stn');
  if (station) {
    const isBuilt = !(station.constructionState === 'draft' || station.isBlueprint);
    const trimmedTool = toolName?.trim();
    if (trimmedTool && trimmedTool !== station.name) {
      const isAuto = Boolean(toolNameIsAuto) && !isBuilt;
      return {
        name: isAuto ? formatStationLcdName(trimmedTool) : trimmedTool,
        isProtoName: isAuto,
      };
    }
    const isAuto = Boolean(station.nameIsAuto) && !isBuilt;
    const raw = station.name || autoName;
    return {
      name: formatStationLcdName(raw) || raw,
      isProtoName: isAuto,
    };
  }
  const trimmedTool = toolName?.trim();
  if (trimmedTool && trimmedTool !== autoName && toolNameIsAuto === false) {
    return { name: formatStationLcdName(trimmedTool) || trimmedTool, isProtoName: false };
  }
  const raw = trimmedTool || autoName;
  return { name: formatStationLcdName(raw) || raw, isProtoName: true };
}

export function buildCutawayPayloadFromGameState(
  gameState: GameState,
  station: Station | null,
  sx: number,
  sy: number,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  draftCorridors: StationCorridor[],
  draftRetail: RetailSpace[],
  draftWashrooms: StationWashroom[],
  toolName?: string,
  toolNameIsAuto?: boolean
): CutawayPayload {
  const cols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  const modeColors: Record<CutawayMode, string> = {
    LRT: cols.lrt || '#22d3ee',
    SC: cols.streetcar || '#d97706',
    SUB: cols.subway || '#facc15',
  };

  const water: CutawayWaterCell[] = [];
  const roads: CutawayRoadTile[] = [];
  const facilities: { kind: string; label: string; tiles: [number, number][] }[] = [];
  const civicTiles: [number, number][] = [];

  for (let ly = 0; ly < CUTAWAY_GRID; ly++) {
    for (let lx = 0; lx < CUTAWAY_GRID; lx++) {
      const { x: wx, y: wy } = toWorld(lx, ly, sx, sy);
      if (!inBounds(wx, wy)) continue;
      const ti = idxOf(wx, wy);
      const z = gameState.zoneArr[ti];
      if (z === 0) {
        const isRiver = wy < (gameState.gridH ?? 120) - 24;
        water.push({ x: lx, y: ly, type: isRiver ? 'river' : 'lake' });
      }
      const rt = gameState.roadTierArr[ti];
      if (rt > 0) {
        const hasE = inBounds(wx + 1, wy) && gameState.roadTierArr[idxOf(wx + 1, wy)] > 0;
        const hasW = inBounds(wx - 1, wy) && gameState.roadTierArr[idxOf(wx - 1, wy)] > 0;
        const hasN = inBounds(wx, wy - 1) && gameState.roadTierArr[idxOf(wx, wy - 1)] > 0;
        const hasS = inBounds(wx, wy + 1) && gameState.roadTierArr[idxOf(wx, wy + 1)] > 0;
        const ewCount = (hasE ? 1 : 0) + (hasW ? 1 : 0);
        const nsCount = (hasN ? 1 : 0) + (hasS ? 1 : 0);
        roads.push({
          x: lx,
          y: ly,
          roadTier: rt,
          lanes: rt >= 2 ? 2 : 1,
          dir: ewCount >= nsCount ? 'EW' : 'NS',
          isBridge: z === 0,
        });
      }
      if (z === 6 && !(wx === sx && wy === sy)) {
        civicTiles.push([lx, ly]);
      }
    }
  }
  const poiLabelForType = (poiType: string, rawName?: string): string => {
    const t = (poiType || '').toLowerCase();
    if (t.includes('airport')) return 'Airport';
    if (t.includes('zoo')) return 'Zoo';
    if (t.includes('school') || t.includes('elementary') || t.includes('high')) return 'School';
    if (t.includes('university') || t.includes('college')) return 'University';
    if (t.includes('hospital')) return 'Hospital';
    if (t.includes('port') || t.includes('harbour')) return 'Harbour';
    if (t.includes('convention')) return 'Conv. Ctr';
    if (t.includes('market')) return 'Market';
    if (t.includes('mall')) return 'Mall';
    if (t.includes('arena') || t.includes('stadium')) return 'Arena';
    if (t.includes('union')) return 'Union Hub';
    if (t.includes('park')) return 'Park';
    if (rawName) {
      if (/school|academy|collegiate/i.test(rawName)) return 'School';
      if (/hospital|clinic|medical/i.test(rawName)) return 'Hospital';
      if (/airport|airfield|field$/i.test(rawName)) return 'Airport';
      if (/zoo/i.test(rawName)) return 'Zoo';
      if (/museum/i.test(rawName)) return 'Museum';
      if (/library/i.test(rawName)) return 'Library';
      if (/stadium|arena|coliseum/i.test(rawName)) return 'Arena';
    }
    return 'Civic';
  };

  const resolveCivicLabelAt = (wx: number, wy: number): string => {
    let bestLabel = '';
    let bestDist = Infinity;
    for (const p of gameState.pois || []) {
      const dx = Math.abs(p.x - wx);
      const dy = Math.abs(p.y - wy);
      const d = Math.hypot(dx, dy);
      if (d <= 6 && d < bestDist) {
        bestDist = d;
        bestLabel = poiLabelForType(p.type, p.name);
      }
    }
    if (bestLabel) return bestLabel;
    // Check named district complexes whose footprints may extend past POI anchor radius
    if (
      gameState.universityComplex?.tiles?.some(
        (t) => Math.abs(t.x - wx) <= 1 && Math.abs(t.y - wy) <= 1
      )
    ) {
      return 'University';
    }
    if (
      gameState.airportComplex?.tiles?.some(
        (t) => Math.abs(t.x - wx) <= 1 && Math.abs(t.y - wy) <= 1
      )
    ) {
      return 'Airport';
    }
    return 'Civic';
  };

  const civicGroups = new Map<string, [number, number][]>();
  for (const [lx, ly] of civicTiles) {
    const { x: wx, y: wy } = toWorld(lx, ly, sx, sy);
    const label = resolveCivicLabelAt(wx, wy);
    const arr = civicGroups.get(label) || [];
    arr.push([lx, ly]);
    civicGroups.set(label, arr);
  }
  for (const [label, tiles] of civicGroups.entries()) {
    facilities.push({ kind: 'civic', label, tiles });
  }

  // Item 17: Adjoining Surface Bus / Streetcar Terminals within the 7x7 slice
  const adjoiningTerminals: CutawayTerminal[] = [];
  for (const bt of gameState.busTerminals || []) {
    const allTiles = [...(bt.tiles || []), ...(bt.stationTiles || [])];
    const localTiles: [number, number][] = [];
    const seen = new Set<string>();
    for (const t of allTiles) {
      const [lx, ly] = toLocal(t.x, t.y, sx, sy);
      if (!inLocal(lx, ly)) continue;
      const k = `${lx},${ly}`;
      if (!seen.has(k)) {
        seen.add(k);
        localTiles.push([lx, ly]);
      }
    }
    if (localTiles.length === 0) continue;
    const isSC = bt.mode === 'streetcar';
    const ent = bt.entrance
      ? toLocal(bt.entrance.x, bt.entrance.y, sx, sy)
      : null;
    const ext = bt.exit
      ? toLocal(bt.exit.x, bt.exit.y, sx, sy)
      : null;
    adjoiningTerminals.push({
      id: bt.id,
      mode: isSC ? 'streetcar' : 'bus',
      label: isSC ? 'SC Term.' : 'Bus Term.',
      tiles: localTiles,
      entrance:
        ent && inLocal(ent[0], ent[1])
          ? { x: ent[0], y: ent[1], dir: normalizeDir(bt.entrance?.edgeDir) }
          : undefined,
      exit:
        ext && inLocal(ext[0], ext[1])
          ? { x: ext[0], y: ext[1], dir: normalizeDir(bt.exit?.edgeDir) }
          : undefined,
    });
  }

  // Read-only portals & ramps intersecting the 7x7 window
  const portals: CutawayPortal[] = [];
  for (const por of gameState.portals || []) {
    const [x1, y1] = toLocal(por.x, por.y, sx, sy);
    const [x2, y2] = toLocal(por.x2, por.y2, sx, sy);
    if (!inLocal(x1, y1) && !inLocal(x2, y2)) continue;
    portals.push({
      x1,
      y1,
      x2,
      y2,
      fromTier: por.fromTier,
      toTier: por.toTier,
      kind: por.kind,
      mode: inferPortalMode(
        gameState,
        por.x,
        por.y,
        por.x2,
        por.y2,
        por.kind === 'ramp' ? 'lrt' : 'subway'
      ),
    });
  }

  // Neighbour platforms belonging to other stations
  const neighborPlatforms: CutawayNeighborPlatform[] = [];
  for (const other of gameState.stations) {
    if (station && other.id === station.id) continue;
    for (const pl of other.platforms || []) {
      const localTiles: [number, number][] = [];
      for (const pt of pl.tiles) {
        const [lx, ly] = toLocal(pt.x, pt.y, sx, sy);
        if (inLocal(lx, ly)) localTiles.push([lx, ly]);
      }
      if (localTiles.length > 0) {
        neighborPlatforms.push({
          tier: pl.tier,
          mode: railSysToCutawayMode(pl.railSystem),
          tiles: localTiles,
        });
      }
    }
  }

  const isStationBuilt = Boolean(
    station && !(station.constructionState === 'draft' || station.isBlueprint)
  );
  const savedPlatIds = new Set(
    isStationBuilt ? (station?.platforms || []).map((p) => p.id) : []
  );
  const savedShaftTiers = new Set<number>(
    isStationBuilt ? station?.shaftTiers || [] : []
  );
  const savedCorrIds = new Set(
    isStationBuilt ? (station?.corridors || []).map((c) => c.id) : []
  );
  const savedWcIds = new Set(
    isStationBuilt ? (station?.washrooms || []).map((w) => w.id) : []
  );
  const savedRetailIds = new Set(
    isStationBuilt ? (station?.retailSpaces || []).map((r) => r.id) : []
  );

  const mapPlatform = (p: StationPlatform, built: boolean): CutawayPlatform | null => {
    const minTile = p.tiles.reduce(
      (acc, t) => ({ x: Math.min(acc.x, t.x), y: Math.min(acc.y, t.y) }),
      { x: p.tiles[0]?.x ?? p.anchorX, y: p.tiles[0]?.y ?? p.anchorY }
    );
    const [lx, ly] = toLocal(minTile.x, minTile.y, sx, sy);
    return {
      id: p.id,
      tier: p.tier,
      mode: railSysToCutawayMode(p.railSystem),
      layout: p.layout === 'island' ? 'centre' : 'side',
      x: lx,
      y: ly,
      orientation: p.orientation,
      built,
      confirmed: true,
    };
  };

  const mappedPlats: CutawayPlatform[] = [];
  for (const p of draftPlatforms) {
    const mp = mapPlatform(p, savedPlatIds.has(p.id));
    if (mp) mappedPlats.push(mp);
  }
  const mappedShafts: CutawayShaft[] = draftShafts.map((t) => ({
    id: `shaft-${t}`,
    tier: t,
    x: CUTAWAY_CENTER.x,
    y: CUTAWAY_CENTER.y,
    built: savedShaftTiers.has(t),
    confirmed: true,
  }));
  const mappedCorridors: CutawayCorridor[] = draftCorridors.map((c) => {
    const [lx, ly] = toLocal(c.x, c.y, sx, sy);
    return {
      id: c.id,
      tier: c.tier,
      x: lx,
      y: ly,
      built: savedCorrIds.has(c.id),
      confirmed: true,
    };
  });
  const mappedWashrooms: CutawayWashroom[] = draftWashrooms.map((w) => {
    const [lx, ly] = toLocal(w.x, w.y, sx, sy);
    return {
      id: w.id,
      tier: Math.max(-3, Math.min(1, w.tier)) as PlatformTier,
      x: lx,
      y: ly,
      built: savedWcIds.has(w.id),
    };
  });
  const mappedRetail: CutawayRetail[] = draftRetail.map((r) => {
    const [lx, ly] = toLocal(r.x, r.y, sx, sy);
    return {
      id: r.id,
      slotKey: r.slotKey || `${r.tier}:${lx},${ly}`,
      tier: Math.max(-3, Math.min(1, r.tier)) as PlatformTier,
      x: lx,
      y: ly,
      label: r.isSameLevelTransfer ? 'Transfer Bay' : `L${r.tier} Shop Bay`,
      shortLabel: r.isSameLevelTransfer ? 'Xfer Shop' : 'Shop',
      isSameLevelTransfer: Boolean(r.isSameLevelTransfer),
      built: savedRetailIds.has(r.id),
    };
  });

  const { name, isProtoName } = resolveCutawayStationName(
    gameState,
    station,
    sx,
    sy,
    toolName,
    toolNameIsAuto
  );

  return {
    stationId: station?.id ?? null,
    stationName: name,
    isProtoName,
    isStationBuilt,
    sx,
    sy,
    gridSize: CUTAWAY_GRID,
    center: { ...CUTAWAY_CENTER },
    modeColors,
    surface: {
      water,
      roads,
      facilities,
      adjoiningTerminals,
    },
    portals,
    tracks: buildLocalTracks(gameState, sx, sy),
    neighborPlatforms,
    built: {
      platforms: mappedPlats.filter((p) => p.built),
      shafts: mappedShafts.filter((s) => s.built),
      corridors: mappedCorridors.filter((c) => c.built),
      washrooms: mappedWashrooms.filter((w) => w.built),
      retailSpaces: mappedRetail.filter((r) => r.built),
    },
    drafts: {
      platforms: mappedPlats,
      shafts: mappedShafts,
      corridors: mappedCorridors,
      washrooms: mappedWashrooms,
      retailSpaces: mappedRetail,
    },
  };
}

export function convertCutawayDraftsToWorld(
  sx: number,
  sy: number,
  platforms: CutawayPlatform[],
  shafts: CutawayShaft[],
  corridors: CutawayCorridor[],
  washrooms: CutawayWashroom[],
  retailSpaces: CutawayRetail[],
  existingStation: Station | null
): {
  draftPlatforms: StationPlatform[];
  draftShafts: (-1 | -2)[];
  draftCorridors: StationCorridor[];
  draftWashrooms: StationWashroom[];
  draftRetail: RetailSpace[];
} {
  const existingPlatById = new Map((existingStation?.platforms || []).map((p) => [p.id, p]));
  const existingCorrById = new Map((existingStation?.corridors || []).map((c) => [c.id, c]));
  const existingWcById = new Map((existingStation?.washrooms || []).map((w) => [w.id, w]));
  const existingRetailById = new Map((existingStation?.retailSpaces || []).map((r) => [r.id, r]));

  const draftPlatforms: StationPlatform[] = platforms.map((p) => {
    const prev = existingPlatById.get(p.id);
    if (prev && p.built) return prev;
    const midLocal = p.orientation === 'H' ? { x: p.x + 1, y: p.y } : { x: p.x, y: p.y + 1 };
    const anchor = toWorld(midLocal.x, midLocal.y, sx, sy);
    return {
      id: p.id,
      tier: p.tier,
      railSystem: cutawayModeToRailSys(p.mode),
      layout: p.layout === 'centre' ? 'island' : 'side',
      anchorX: anchor.x,
      anchorY: anchor.y,
      orientation: p.orientation,
      slide: 0,
      tiles: buildPlatformTiles(anchor.x, anchor.y, p.orientation, 0),
    };
  });

  const draftShafts: (-1 | -2)[] = Array.from(new Set(shafts.map((s) => s.tier)));

  const draftCorridors: StationCorridor[] = corridors.map((c) => {
    const prev = existingCorrById.get(c.id);
    if (prev && c.built) return prev;
    const w = toWorld(c.x, c.y, sx, sy);
    return { id: c.id, tier: c.tier, x: w.x, y: w.y };
  });

  const draftWashrooms: StationWashroom[] = washrooms.map((w) => {
    const prev = existingWcById.get(w.id);
    if (prev && w.built) return prev;
    const wp = toWorld(w.x, w.y, sx, sy);
    return { id: w.id, tier: w.tier, x: wp.x, y: wp.y };
  });

  const draftRetail: RetailSpace[] = retailSpaces.map((r) => {
    const prev = existingRetailById.get(r.id);
    if (prev && r.built) return prev;
    const rp = toWorld(r.x, r.y, sx, sy);
    return {
      id: r.id,
      slotKey: r.slotKey,
      tier: r.tier,
      x: rp.x,
      y: rp.y,
      status: 'vacant',
      aboveStreakDays: 0,
      belowStreakDays: 0,
      isSameLevelTransfer: Boolean(r.isSameLevelTransfer),
    };
  });

  return { draftPlatforms, draftShafts, draftCorridors, draftWashrooms, draftRetail };
}
