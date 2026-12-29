import { PlatformTier, TransitMode } from '../../../types/game';

export const CUTAWAY_GRID = 7;
export const CUTAWAY_CENTER = { x: 3, y: 3 };
export const CUTAWAY_RENDER_TIERS: PlatformTier[] = [-3, -2, -1, 0, 1];
export const MAX_CORRIDOR_CHAIN = 3;
export const MAX_RETAIL_BAYS = 9;
export const DOUBLE_TAP_MS = 380;
export const ENABLE_FREEHAND_CAMERA_DRAG = false;

export type CutawayMode = 'LRT' | 'SC' | 'SUB';
export type CutawayLayout = 'side' | 'centre';
export type CutawayItemType = 'platform' | 'shaft' | 'corridor' | 'washroom' | 'retail';
export type CutawayFocusTier = 'all' | PlatformTier;
export type CutawayDir = 'N' | 'S' | 'E' | 'W';

export const CUTAWAY_DRAFT_COSTS = {
  platform: {
    '1': 18000000,
    '0': 10000000,
    '-1': 25000000,
    '-2': 38000000,
    '-3': 52000000,
  } as Record<string, number>,
  corridor: 3500000,
  shaft: 6000000,
  washroom: 1200000,
  retail: 2200000,
};

export interface CutawayTierMeta {
  badge: string;
  name: string;
  fill: string;
  bezel: string;
  activeBezel: string;
  grid: string;
  badgeBg: string;
  badgeFg: string;
}

export const CUTAWAY_TIER_META: Record<string, CutawayTierMeta> = {
  '1': {
    badge: '+1',
    name: 'Elevated',
    fill: 'rgba(56, 189, 248, 0.11)',
    bezel: 'rgba(125, 211, 252, 0.50)',
    activeBezel: '#7dd3fc',
    grid: 'rgba(125, 211, 252, 0.18)',
    badgeBg: '#0c4a6e',
    badgeFg: '#7dd3fc',
  },
  '0': {
    badge: '0',
    name: 'Surface',
    fill: 'rgba(161, 118, 79, 0.17)',
    bezel: 'rgba(214, 177, 138, 0.48)',
    activeBezel: '#d69e6e',
    grid: 'rgba(214, 177, 138, 0.18)',
    badgeBg: '#452b16',
    badgeFg: '#f5d0a9',
  },
  '-1': {
    badge: '-1',
    name: 'Shallow',
    fill: 'rgba(59, 130, 246, 0.13)',
    bezel: 'rgba(96, 165, 250, 0.44)',
    activeBezel: '#60a5fa',
    grid: 'rgba(147, 197, 253, 0.16)',
    badgeBg: '#1e3a8a',
    badgeFg: '#bfdbfe',
  },
  '-2': {
    badge: '-2',
    name: 'Mid',
    fill: 'rgba(30, 64, 175, 0.17)',
    bezel: 'rgba(59, 130, 246, 0.40)',
    activeBezel: '#2563eb',
    grid: 'rgba(96, 165, 250, 0.15)',
    badgeBg: '#172554',
    badgeFg: '#93c5fd',
  },
  '-3': {
    badge: '-3',
    name: 'Deep',
    fill: 'rgba(15, 23, 66, 0.25)',
    bezel: 'rgba(67, 56, 202, 0.40)',
    activeBezel: '#1e40af',
    grid: 'rgba(99, 102, 241, 0.14)',
    badgeBg: '#0f172a',
    badgeFg: '#818cf8',
  },
};

export interface CutawayWaterCell {
  x: number;
  y: number;
  type: 'river' | 'lake';
}

export interface CutawayRoadTile {
  x: number;
  y: number;
  roadTier: number;
  lanes: number;
  dir: 'EW' | 'NS';
  isBridge: boolean;
}

export interface CutawayFacility {
  kind: string;
  label: string;
  tiles: [number, number][];
}

export interface CutawayTerminalThreshold {
  x: number;
  y: number;
  dir: CutawayDir;
}

export interface CutawayTerminal {
  id: string;
  mode: 'bus' | 'streetcar';
  label: string;
  tiles: [number, number][];
  entrance?: CutawayTerminalThreshold;
  exit?: CutawayTerminalThreshold;
}

export interface CutawayPortal {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fromTier: number;
  toTier: number;
  kind: 'portal' | 'ramp';
  mode: TransitMode;
}

export interface CutawayTrack {
  tier: PlatformTier;
  mode: CutawayMode;
  path: [number, number][];
}

export interface CutawayNeighborPlatform {
  tier: PlatformTier;
  mode: CutawayMode;
  tiles: [number, number][];
}

export interface CutawayPlatform {
  id: string;
  tier: PlatformTier;
  mode: CutawayMode;
  layout: CutawayLayout;
  x: number;
  y: number;
  orientation: 'H' | 'V';
  built: boolean;
  confirmed: boolean;
}

export interface CutawayShaft {
  id: string;
  tier: -1 | -2;
  x: number;
  y: number;
  built: boolean;
  confirmed: boolean;
}

export interface CutawayCorridor {
  id: string;
  tier: PlatformTier;
  x: number;
  y: number;
  built: boolean;
  confirmed: boolean;
}

export interface CutawayWashroom {
  id: string;
  tier: PlatformTier;
  x: number;
  y: number;
  built: boolean;
}

export interface CutawayRetail {
  id: string;
  slotKey: string;
  tier: PlatformTier;
  x: number;
  y: number;
  label: string;
  shortLabel: string;
  isSameLevelTransfer?: boolean;
  built: boolean;
}

export interface CutawayRetailSlot {
  slotKey: string;
  tier: PlatformTier;
  x: number;
  y: number;
  rawX: number;
  rawY: number;
  label: string;
  shortLabel: string;
  isSameLevelTransfer: boolean;
  blocked: boolean;
  blockReason: string;
}

export interface CutawayWcSlot {
  tier: PlatformTier;
  x: number;
  y: number;
  label: string;
}

export interface CutawayPayload {
  stationId: string | null;
  stationName: string;
  isProtoName: boolean;
  isStationBuilt: boolean;
  sx: number;
  sy: number;
  gridSize: number;
  center: { x: number; y: number };
  modeColors: Record<CutawayMode, string>;
  surface: {
    water: CutawayWaterCell[];
    roads: CutawayRoadTile[];
    facilities: CutawayFacility[];
    adjoiningTerminals: CutawayTerminal[];
  };
  portals: CutawayPortal[];
  tracks: CutawayTrack[];
  neighborPlatforms: CutawayNeighborPlatform[];
  built: {
    platforms: CutawayPlatform[];
    shafts: CutawayShaft[];
    corridors: CutawayCorridor[];
    washrooms: CutawayWashroom[];
    retailSpaces: CutawayRetail[];
  };
  drafts: {
    platforms: CutawayPlatform[];
    shafts: CutawayShaft[];
    corridors: CutawayCorridor[];
    washrooms: CutawayWashroom[];
    retailSpaces: CutawayRetail[];
  };
}

export interface CutawayState {
  platforms: CutawayPlatform[];
  shafts: CutawayShaft[];
  corridors: CutawayCorridor[];
  washrooms: CutawayWashroom[];
  retailSpaces: CutawayRetail[];
  focusTier: CutawayFocusTier;
  activeMode: CutawayMode;
  activeLayout: CutawayLayout;
  selectedId: string | null;
  selectedType: CutawayItemType | null;
  nextId: number;
}

export interface CutawayCamera {
  yaw: number;
  targetYaw: number;
  pitch: number;
  zoom: number;
  explode: number;
}

export interface CutawayPoint {
  x: number;
  y: number;
}

export interface CutawayHitRegion {
  type: 'badge' | 'ghost-retail' | 'ghost-wc' | CutawayItemType;
  id?: string;
  tier: PlatformTier;
  slotKey?: string;
  poly: CutawayPoint[];
}

export interface CutawayAnchorMatch {
  from: { tier: PlatformTier; x: number; y: number };
  to: { tier: PlatformTier; x: number; y: number };
}

export interface CutawayValidation {
  valid: boolean;
  reason?: string;
  anchorMatches: CutawayAnchorMatch[];
  aligned: boolean;
}

export interface CutawayCorridorValidation {
  valid: boolean;
  reason: string;
  dist: number | null;
}
