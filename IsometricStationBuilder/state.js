'use strict';

// Feature flag: keep free-hand camera drag/pan code intact while disabled
const ENABLE_FREEHAND_CAMERA_DRAG = false;
const MAX_CORRIDOR_CHAIN = 3;
const MAX_RETAIL_BAYS = 9;
const DOUBLE_TAP_MS = 380;

// =========================================================================
// 1. DATA-DRIVEN STATION CONTEXT PAYLOAD (Blank Slate Station)
// =========================================================================
const MOCK_STATION_PAYLOAD = {
  stationName: 'Riverbend Interchange',
  gridSize: 7,
  center: { x: 3, y: 3 },
  surface: {
    water: (() => {
      const list = [];
      for (let y = 0; y < 7; y++) {
        list.push({ x: 5, y, type: 'river' });
        list.push({ x: 6, y, type: 'river' });
      }
      return list;
    })(),
    roads: [
      {
        kind: 'arterial',
        lanes: 2,
        dir: 'EW',
        tiles: [
          [0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],
          [0,1],[1,1],[2,1],[3,1],[4,1],[5,1],[6,1]
        ]
      },
      {
        kind: 'street',
        lanes: 1,
        dir: 'NS',
        tiles: [[2,0],[2,1],[2,2],[2,3],[2,4],[2,5],[2,6]]
      }
    ],
    facilities: [
      {
        kind: 'civic',
        label: 'CIVIC',
        tiles: [[0,5],[1,5],[0,6],[1,6]]
      }
    ],
    adjoiningTerminals: [
      {
        id: 'term_bus_1',
        mode: 'bus',
        label: 'Bus Term.',
        tiles: [[3,2],[4,2]],
        entrance: { x: 3, y: 2, dir: 'N' },
        exit: { x: 4, y: 2, dir: 'N' }
      }
    ]
  },
  tracks: [
    {
      tier: -1,
      mode: 'LRT',
      path: [[0,3],[1,3],[2,3],[3,3],[4,3]]
    },
    {
      tier: -2,
      mode: 'SUB',
      path: [[3,0],[3,1],[3,2],[3,3],[3,4],[3,5],[3,6]]
    }
  ],
  neighborPlatforms: [],
  built: {
    platforms: [],
    shafts: [],
    corridors: [],
    washrooms: [],
    retailSpaces: []
  }
};

// =========================================================================
// 2. CONSTANTS & THEME
// =========================================================================
const GRID = 7;
const CENTER = { x: 3, y: 3 };
const RENDER_TIERS = [-3, -2, -1, 0, 1];
const MODE_COLORS = {
  LRT: '#22d3ee',
  SC:  '#d97706',
  SUB: '#facc15'
};
const DRAFT_COSTS = {
  platform: { '1': 18000000, '0': 10000000, '-1': 25000000, '-2': 38000000, '-3': 52000000 },
  corridor: 3500000,
  shaft: 6000000,
  washroom: 1200000,
  retail: 2200000
};

const TIER_META = {
  1:    { badge: '+1', name: 'Elevated', fill: 'rgba(56, 189, 248, 0.11)', bezel: 'rgba(125, 211, 252, 0.50)', activeBezel: '#7dd3fc', grid: 'rgba(125, 211, 252, 0.18)', badgeBg: '#0c4a6e', badgeFg: '#7dd3fc' },
  0:    { badge: '0',  name: 'Surface',  fill: 'rgba(161, 118, 79, 0.17)', bezel: 'rgba(214, 177, 138, 0.48)', activeBezel: '#d69e6e', grid: 'rgba(214, 177, 138, 0.18)', badgeBg: '#452b16', badgeFg: '#f5d0a9' },
  '-1': { badge: '-1', name: 'Shallow',  fill: 'rgba(59, 130, 246, 0.13)', bezel: 'rgba(96, 165, 250, 0.44)',  activeBezel: '#60a5fa', grid: 'rgba(147, 197, 253, 0.16)', badgeBg: '#1e3a8a', badgeFg: '#bfdbfe' },
  '-2': { badge: '-2', name: 'Mid',      fill: 'rgba(30, 64, 175, 0.17)',  bezel: 'rgba(59, 130, 246, 0.40)',  activeBezel: '#2563eb', grid: 'rgba(96, 165, 250, 0.15)',  badgeBg: '#172554', badgeFg: '#93c5fd' },
  '-3': { badge: '-3', name: 'Deep',     fill: 'rgba(15, 23, 66, 0.25)',   bezel: 'rgba(67, 56, 202, 0.40)',   activeBezel: '#1e40af', grid: 'rgba(99, 102, 241, 0.14)',  badgeBg: '#0f172a', badgeFg: '#818cf8' }
};

// =========================================================================
// 3. STATE
// =========================================================================
let ctxPayload = null;
let state = {
  platforms: [],
  shafts: [],
  corridors: [],
  washrooms: [],
  retailSpaces: [],
  focusTier: 'all',
  activeMode: 'LRT',
  activeLayout: 'side',
  selectedId: null,
  selectedType: null,
  shopDrawerOpen: false,
  infoOpen: false,
  nextId: 1
};

const cam = {
  yaw: Math.PI / 4,
  targetYaw: Math.PI / 4,
  pitch: 0.54,
  zoom: 1.0,
  explode: 1.0
};

let hitRegions = [];
let toastTimer = null;
let lastTapInfo = { id: null, type: null, time: 0 };

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadStationPayload(payload) {
  ctxPayload = deepClone(payload);
  if (!ctxPayload.surface) ctxPayload.surface = {};
  ctxPayload.surface.adjoiningTerminals = ctxPayload.surface.adjoiningTerminals || [];
  if (!ctxPayload.built) ctxPayload.built = {};
  ctxPayload.built.platforms = ctxPayload.built.platforms || [];
  ctxPayload.built.shafts = ctxPayload.built.shafts || [];
  ctxPayload.built.corridors = ctxPayload.built.corridors || [];
  ctxPayload.built.washrooms = ctxPayload.built.washrooms || [];
  ctxPayload.built.retailSpaces = ctxPayload.built.retailSpaces || [];

  // Migrate legacy built amenities if supplied
  if (Array.isArray(ctxPayload.built.amenities)) {
    for (const a of ctxPayload.built.amenities) {
      if (a.kind === 'WC' && !ctxPayload.built.washrooms.some(w => w.tier === a.tier)) {
        ctxPayload.built.washrooms.push({ id: a.id, tier: a.tier, x: a.x, y: a.y, built: true });
      }
    }
  }

  const nameInput = document.getElementById('stationNameInput');
  nameInput.value = ctxPayload.stationName || 'Station Cutaway';
  resetDraftState(true);
}

function resetDraftState(isInitial = false) {
  state.platforms = deepClone(ctxPayload.built.platforms).map(p => ({ ...p, built: true, confirmed: true }));
  state.shafts = deepClone(ctxPayload.built.shafts).map(s => ({ ...s, built: true, confirmed: true }));
  state.corridors = deepClone(ctxPayload.built.corridors).map(c => ({ ...c, built: true, confirmed: true }));
  state.washrooms = deepClone(ctxPayload.built.washrooms).map(w => ({ ...w, built: true }));
  state.retailSpaces = deepClone(ctxPayload.built.retailSpaces).map(r => ({ ...r, built: true }));
  state.selectedId = null;
  state.selectedType = null;
  state.shopDrawerOpen = false;
  state.nextId = 1;
  syncBaysToPlatforms(true);
  syncUI();
  showToast(isInitial ? 'Site ready — tap + Add to build' : 'Unsaved drafts cleared');
}

// =========================================================================
// 4. GRID & CONTEXT LOOKUP HELPERS
// =========================================================================
function key(x, y) { return `${x},${y}`; }
function inBounds(x, y) { return x >= 0 && x < GRID && y >= 0 && y < GRID; }

function getWaterInfo(x, y) {
  if (!ctxPayload) return null;
  return ctxPayload.surface.water.find(w => w.x === x && w.y === y) || null;
}

function getRoadAt(x, y) {
  if (!ctxPayload) return null;
  for (const r of ctxPayload.surface.roads) {
    if (r.tiles.some(t => t[0] === x && t[1] === y)) return r;
  }
  return null;
}

function getFacilityAt(x, y) {
  if (!ctxPayload) return null;
  for (const f of ctxPayload.surface.facilities) {
    if (f.tiles.some(t => t[0] === x && t[1] === y)) return f;
  }
  return null;
}

function getPlatformTiles(p) {
  return p.orientation === 'H'
    ? [[p.x, p.y], [p.x + 1, p.y], [p.x + 2, p.y]]
    : [[p.x, p.y], [p.x, p.y + 1], [p.x, p.y + 2]];
}

function tierLabel(t) {
  return t > 0 ? `+${t}` : `${t}`;
}

function getPlatformsOn(tier) {
  return state.platforms.filter(p => p.tier === tier);
}

function getShaftOn(tier) {
  return state.shafts.find(s => s.tier === tier) || null;
}

function getCorridorsOn(tier) {
  return state.corridors.filter(c => c.tier === tier);
}

function isItemLocked(item, type) {
  if (!item) return true;
  if (item.built) return true;
  if ((type === 'platform' || type === 'corridor') && item.confirmed) return true;
  return false;
}

