import {
  ActiveTool,
  GameState,
  RetailSpace,
  Station,
  StationCorridor,
  StationPlatform,
  StationWashroom,
} from '../../../types/game';
import {
  CUTAWAY_CENTER,
  CutawayCamera,
  CutawayHitRegion,
  CutawayItemType,
  CutawayPayload,
  CutawayPoint,
  CutawayState,
} from './cutawayTypes';

export const RESET_CONFIRM_LINES = [
  'Scrap these unsigned blueprints? Are you just going to let the engineers enjoy their coffee in peace?',
  'Toss the whole draft in the shredder? Bold move – the tunnel boring machine was just stretching.',
  "Wipe all unsaved changes? The clipboard's feelings are about to be hurt.",
  'Cancel everything on the drawing board? Somewhere, a transit planner just sighed softly.',
] as const;

export function pickResetLine(): string {
  return RESET_CONFIRM_LINES[Math.floor(Math.random() * RESET_CONFIRM_LINES.length)];
}

export function createInitialCutawayState(payload: CutawayPayload): CutawayState {
  const platforms = payload.drafts.platforms.map((p) => ({ ...p }));
  const shafts = payload.drafts.shafts.map((s) => ({ ...s }));
  const corridors = payload.drafts.corridors.map((c) => ({ ...c }));
  const washrooms = payload.drafts.washrooms.map((w) => ({ ...w }));
  const retailSpaces = payload.drafts.retailSpaces.map((r) => ({ ...r }));

  const firstMode = platforms[0]?.mode;
  const trackMode = payload.tracks[0]?.mode;
  const activeMode =
    firstMode === 'LRT' || firstMode === 'SUB'
      ? firstMode
      : trackMode === 'LRT' || trackMode === 'SUB'
        ? trackMode
        : 'SUB';

  return {
    platforms,
    shafts,
    corridors,
    washrooms,
    retailSpaces,
    focusTier: 'all',
    activeMode,
    activeLayout: platforms[0]?.layout || 'side',
    selectedId: null,
    selectedType: null,
    nextId: 100,
  };
}

export function getSelectedItem(state: CutawayState) {
  if (!state.selectedId) return null;
  if (state.selectedType === 'platform') {
    return state.platforms.find((p) => p.id === state.selectedId) || null;
  }
  if (state.selectedType === 'shaft') {
    return state.shafts.find((s) => s.id === state.selectedId) || null;
  }
  if (state.selectedType === 'corridor') {
    return state.corridors.find((c) => c.id === state.selectedId) || null;
  }
  if (state.selectedType === 'washroom') {
    return state.washrooms.find((w) => w.id === state.selectedId) || null;
  }
  if (state.selectedType === 'retail') {
    return state.retailSpaces.find((r) => r.id === state.selectedId) || null;
  }
  return null;
}

export function getScreenArrowVector(
  cam: CutawayCamera,
  dir: 'up' | 'down' | 'left' | 'right'
): { dx: number; dy: number } {
  const target =
    dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : dir === 'left' ? [-1, 0] : [1, 0];
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  const cardinals = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
  ];
  let best = cardinals[0];
  let bestDot = -Infinity;
  for (const c of cardinals) {
    const sx = c.dx * cosY - c.dy * sinY;
    const sy = c.dx * sinY + c.dy * cosY;
    const dot = sx * target[0] + sy * target[1];
    if (dot > bestDot) {
      bestDot = dot;
      best = c;
    }
  }
  return best;
}

export function pointInPoly(pt: CutawayPoint, poly: CutawayPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function hitTestRegions(
  hitRegions: CutawayHitRegion[],
  x: number,
  y: number
): CutawayHitRegion | null {
  const pt = { x, y };
  for (let i = hitRegions.length - 1; i >= 0; i--) {
    const r = hitRegions[i];
    if (pointInPoly(pt, r.poly)) return r;
  }
  return null;
}

export function getProjectDraftStations(gameState: GameState): Station[] {
  const pid = gameState.activeDraftProjectId;
  if (!pid) return [];
  return gameState.stations.filter(
    (s) => s.projectId === pid && (s.constructionState === 'draft' || s.isBlueprint) && !s.isUnion
  );
}

export interface CutawayCommitPayload {
  draftPlatforms: StationPlatform[];
  draftShafts: (-1 | -2)[];
  draftCorridors: StationCorridor[];
  draftWashrooms: StationWashroom[];
  draftRetail: RetailSpace[];
  stationName: string;
  nameIsAuto: boolean;
  newCount: number;
  costLabel: string;
  closeAfterSave: boolean;
}

export function isItemUnlockable(
  selectedType: CutawayItemType | null,
  item: { built?: boolean; confirmed?: boolean } | null
): boolean {
  return Boolean(
    item &&
      (selectedType === 'platform' || selectedType === 'corridor') &&
      !item.built &&
      item.confirmed
  );
}

export function clampLocalCenter(x: number, y: number): { x: number; y: number } {
  return {
    x: Number.isFinite(x) ? x : CUTAWAY_CENTER.x,
    y: Number.isFinite(y) ? y : CUTAWAY_CENTER.y,
  };
}

export function isCutawayEditTool(
  gameState: GameState,
  tool: ActiveTool
): tool is Extract<ActiveTool, { kind: 'edit_station_box' }> {
  if (!tool || tool.kind !== 'edit_station_box') return false;
  if (gameState.gameMode !== 'sandbox') return false;
  const stn = tool.stationId ? gameState.stations.find((s) => s.id === tool.stationId) : null;
  return !stn?.isUnion;
}
