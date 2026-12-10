import {
  DIRS_4,
  GameState,
  KM_PER_TILE,
  TrackSubLeg,
  TransitMode,
  VehicleSpec,
} from '../../types/game';
import { isTrackCompatibleWithMode } from '../railConnectivity';

export const TILE_METERS = KM_PER_TILE * 1000; // 85m per tile

export interface TangentVec {
  dx: number;
  dy: number;
}

export interface AnchorConstraint {
  x: number;
  y: number;
  tangent?: TangentVec; // unit direction pointing INTO open track if start, or bidirectional axis if station/branch
  bidirectional?: boolean;
  isStationEnd?: boolean;
  isBranchJoint?: boolean;
  stationName?: string;
}

export function computeCivilCurveSpeed(
  radiusM: number | null | undefined,
  baseTrackSpeed: number
): number {
  if (!radiusM || !Number.isFinite(radiusM) || radiusM <= 0) return baseTrackSpeed;
  // v = 3.6 * sqrt(R * a_lat), standard transit lateral comfort/cant limit ~0.88 m/s^2
  const vCurve = 3.6 * Math.sqrt(radiusM * 0.88);
  return Math.max(15, Math.min(baseTrackSpeed, Math.round(vCurve)));
}

export function getVehicleCurveCompatibility(
  minRadiusM: number | null | undefined,
  spec: VehicleSpec
): { allowed: boolean; maxCurveSpeed: number; note: string } {
  if (!minRadiusM || !Number.isFinite(minRadiusM)) {
    return { allowed: true, maxCurveSpeed: spec.maxSpeed, note: 'Tangent / full speed' };
  }
  const hardMin = spec.minCurveRadiusM ?? (spec.mode === 'subway' ? 75 : spec.mode === 'lrt' ? 25 : 11);
  if (minRadiusM + 0.5 < hardMin) {
    return {
      allowed: false,
      maxCurveSpeed: 0,
      note: `Too tight (${Math.round(minRadiusM)}m < ${hardMin}m min)`,
    };
  }
  const civilCap = computeCivilCurveSpeed(minRadiusM, spec.maxSpeed);
  const comfortR = spec.comfortCurveRadiusM ?? hardMin * 3;
  if (minRadiusM < comfortR) {
    return {
      allowed: true,
      maxCurveSpeed: civilCap,
      note: `Speed restricted (${civilCap} km/h)`,
    };
  }
  return {
    allowed: true,
    maxCurveSpeed: Math.min(spec.maxSpeed, civilCap),
    note: civilCap < spec.maxSpeed ? `${civilCap} km/h civil limit` : 'Full speed',
  };
}

function normalizeVec(dx: number, dy: number): TangentVec {
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return { dx: 1, dy: 0 };
  return { dx: dx / len, dy: dy / len };
}

export function normAngleDiff(a: number, b: number, ccw: boolean): number {
  let d = b - a;
  if (ccw) {
    while (d < 0) d += Math.PI * 2;
    while (d >= Math.PI * 2) d -= Math.PI * 2;
  } else {
    while (d > 0) d -= Math.PI * 2;
    while (d <= -Math.PI * 2) d += Math.PI * 2;
  }
  return d;
}

/**
 * Inspect nearby stations, portals, tail tracks, open stubs, or mid-leg track corridors
 * at (tx, ty) on `tier` to derive tangent lock and structural connection status.
 */
export function getAnchorConstraint(
  gameState: GameState,
  tx: number,
  ty: number,
  tier: number,
  mode: TransitMode
): AnchorConstraint | null {
  // 1. Check 3x1 Underground Station Platform ends at negative tiers
  if (tier < 0) {
    for (const stn of gameState.stations) {
      for (const plat of stn.platforms || []) {
        if (plat.tier !== tier) continue;
        const idx = plat.tiles.findIndex((t) => t.x === tx && t.y === ty);
        if (idx >= 0 && plat.tiles.length >= 2) {
          const mid = plat.tiles[Math.floor(plat.tiles.length / 2)];
          const isEnd = idx === 0 || idx === plat.tiles.length - 1;
          const axisDx = plat.orientation === 'H' ? 1 : 0;
          const axisDy = plat.orientation === 'V' ? 1 : 0;
          if (isEnd) {
            const outDx = Math.sign(tx - mid.x);
            const outDy = Math.sign(ty - mid.y);
            return {
              x: tx,
              y: ty,
              tangent: normalizeVec(outDx, outDy),
              bidirectional: false,
              isStationEnd: true,
              stationName: stn.name,
            };
          }
          return {
            x: tx,
            y: ty,
            tangent: { dx: axisDx, dy: axisDy },
            bidirectional: true,
            isStationEnd: true,
            stationName: stn.name,
          };
        }
      }
      // Legacy 1x1 station marker at tier
      if (stn.x === tx && stn.y === ty && stn.tiers.includes(tier) && (!stn.platforms || stn.platforms.length === 0)) {
        const adj = gameState.tracks.find(
          (tr) => tr.tier === tier && Math.abs(tr.x - tx) + Math.abs(tr.y - ty) === 1
        );
        if (adj) {
          return {
            x: tx,
            y: ty,
            tangent: normalizeVec(tx - adj.x, ty - adj.y),
            bidirectional: false,
            isStationEnd: true,
            stationName: stn.name,
          };
        }
        return { x: tx, y: ty, isStationEnd: true, stationName: stn.name };
      }
    }
  } else {
    // Surface or Elevated Station: align smoothly if an existing track already touches it
    const stn = gameState.stations.find((s) => s.x === tx && s.y === ty && s.tiers.includes(tier));
    if (stn) {
      const adj = gameState.tracks.find(
        (tr) => tr.tier === tier && Math.abs(tr.x - tx) + Math.abs(tr.y - ty) === 1
      );
      if (adj) {
        return {
          x: tx,
          y: ty,
          tangent: normalizeVec(tx - adj.x, ty - adj.y),
          bidirectional: false,
          isStationEnd: true,
          stationName: stn.name,
        };
      }
      return { x: tx, y: ty, isStationEnd: true, stationName: stn.name };
    }
  }

  // 2. Portals / Ramps connecting into this tier
  for (const p of gameState.portals) {
    const dirObj = DIRS_4.find((d) => d.key === p.dir);
    if (!dirObj) continue;
    if (p.toTier === tier && p.x2 === tx && p.y2 === ty) {
      return {
        x: tx,
        y: ty,
        tangent: { dx: dirObj.dx, dy: dirObj.dy },
        bidirectional: false,
        isBranchJoint: true,
      };
    }
    if (p.fromTier === tier && p.x === tx && p.y === ty) {
      return {
        x: tx,
        y: ty,
        tangent: { dx: -dirObj.dx, dy: -dirObj.dy },
        bidirectional: false,
        isBranchJoint: true,
      };
    }
  }

  // 3. Existing track open stub, tail track, or mid-leg branch turnout
  const existingTrack = gameState.tracks.find(
    (tr) => tr.x === tx && tr.y === ty && tr.tier === tier && isTrackCompatibleWithMode(tr, mode)
  );
  if (existingTrack) {
    // Prefer exact corridor tangent if belonging to a TrackCorridor
    if (existingTrack.corridorId) {
      const corr = (gameState.trackCorridors || []).find((c) => c.id === existingTrack.corridorId);
      if (corr && corr.tiles.length >= 2) {
        const tIdx = corr.tiles.findIndex((t) => t.x === tx && t.y === ty);
        if (tIdx >= 0) {
          const prev = tIdx > 0 ? corr.tiles[tIdx - 1] : null;
          const next = tIdx + 1 < corr.tiles.length ? corr.tiles[tIdx + 1] : null;
          if (prev && !next) {
            return {
              x: tx,
              y: ty,
              tangent: normalizeVec(tx - prev.x, ty - prev.y),
              bidirectional: false,
              isBranchJoint: true,
            };
          }
          if (!prev && next) {
            return {
              x: tx,
              y: ty,
              tangent: normalizeVec(tx - next.x, ty - next.y),
              bidirectional: false,
              isBranchJoint: true,
            };
          }
          if (prev && next) {
            return {
              x: tx,
              y: ty,
              tangent: normalizeVec(next.x - prev.x, next.y - prev.y),
              bidirectional: true,
              isBranchJoint: true,
            };
          }
        }
      }
    }

    const neighbors = gameState.tracks.filter(
      (tr) => tr.tier === tier && Math.abs(tr.x - tx) + Math.abs(tr.y - ty) === 1
    );
    if (neighbors.length === 1) {
      const n = neighbors[0];
      return {
        x: tx,
        y: ty,
        tangent: normalizeVec(tx - n.x, ty - n.y),
        bidirectional: false,
        isBranchJoint: true,
      };
    }
    if (neighbors.length >= 2) {
      const dx = neighbors[1].x - neighbors[0].x;
      const dy = neighbors[1].y - neighbors[0].y;
      if (dx !== 0 || dy !== 0) {
        return {
          x: tx,
          y: ty,
          tangent: normalizeVec(dx, dy),
          bidirectional: true,
          isBranchJoint: true,
        };
      }
    }
    return { x: tx, y: ty, isBranchJoint: true };
  }

  return null;
}

/**
 * Resolve oriented heading (unit vector) at a constrained anchor toward a reference target.
 */
function resolveHeadingToward(
  anchor: AnchorConstraint | null,
  fromPt: { x: number; y: number },
  targetPt: { x: number; y: number },
  isStart: boolean
): TangentVec | null {
  if (!anchor?.tangent) return null;
  const toTarget = normalizeVec(targetPt.x - fromPt.x, targetPt.y - fromPt.y);
  const t = anchor.tangent;
  if (anchor.bidirectional) {
    const dot = t.dx * toTarget.dx + t.dy * toTarget.dy;
    if (isStart) {
      return dot >= 0 ? t : { dx: -t.dx, dy: -t.dy };
    }
    // For end anchor heading INTO station/joint, oppose outward vector to target
    return dot >= 0 ? { dx: -t.dx, dy: -t.dy } : t;
  }
  return isStart ? t : { dx: -t.dx, dy: -t.dy };
}

/**
 * Analytical G1 Arc + Tangent solver from (P0, T0) to free endpoint P1,
 * maximizing curve radius R up to MAX_COMFORT_RADIUS_TILES.
 */
function solveTangentStartToPoint(
  p0: { x: number; y: number },
  t0: TangentVec,
  p1: { x: number; y: number },
  baseSpeed: number,
  legPrefix: string
): TrackSubLeg[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 0.05) return [];

  const u = dx * t0.dx + dy * t0.dy;
  const perpVec = { dx: -t0.dy, dy: t0.dx };
  const vSigned = dx * perpVec.dx + dy * perpVec.dy;

  if (Math.abs(vSigned) < 0.08 && u > 0) {
    return [
      {
        id: `${legPrefix}-0`,
        kind: 'tangent',
        p0,
        p1,
        lengthM: +(chord * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      },
    ];
  }

  const sideSign = vSigned >= 0 ? 1 : -1;
  const n0 = { dx: perpVec.dx * sideSign, dy: perpVec.dy * sideSign };
  const v = Math.abs(vSigned);

  // Max analytical radius where D(C, P1) >= R: R_limit = (u^2 + v^2) / (2 * v)
  const rLimit = (u * u + v * v) / Math.max(0.05, 2 * v);
  const rChosen = Math.max(0.45, Math.min(9.0, rLimit));

  const cx = p0.x + n0.dx * rChosen;
  const cy = p0.y + n0.dy * rChosen;
  const distToCenter = Math.hypot(p1.x - cx, p1.y - cy);

  if (distToCenter < rChosen - 1e-4) {
    // Fallback straight tangent if geometry is degenerate
    return [
      {
        id: `${legPrefix}-0`,
        kind: 'tangent',
        p0,
        p1,
        lengthM: +(chord * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      },
    ];
  }

  // Circle (C, R) tangent point toward P1
  const crossZ = t0.dx * n0.dy - t0.dy * n0.dx;
  // Wait: screen coords (y down): crossZ > 0 means center is clockwise (+angle = clockwise in screen Y-down)
  const ccw = crossZ < 0;
  const startAngle = Math.atan2(p0.y - cy, p0.x - cx);
  const alphaCenterToP1 = Math.atan2(p1.y - cy, p1.x - cx);
  const beta = Math.acos(Math.max(-1, Math.min(1, rChosen / Math.max(distToCenter, rChosen))));
  // Offset tangent angle so outgoing circle tangent points toward P1
  const endAngle = ccw ? alphaCenterToP1 + beta : alphaCenterToP1 - beta;
  const deltaAng = Math.abs(normAngleDiff(startAngle, endAngle, ccw));

  // Guard against >220 deg wraparound
  if (deltaAng > Math.PI * 1.25) {
    return [
      {
        id: `${legPrefix}-0`,
        kind: 'tangent',
        p0,
        p1,
        lengthM: +(chord * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      },
    ];
  }

  const txPt = {
    x: cx + rChosen * Math.cos(endAngle),
    y: cy + rChosen * Math.sin(endAngle),
  };
  const arcLenTiles = rChosen * deltaAng;
  const arcRadiusM = +(rChosen * TILE_METERS).toFixed(1);
  const legs: TrackSubLeg[] = [];

  if (arcLenTiles > 0.08) {
    legs.push({
      id: `${legPrefix}-arc`,
      kind: 'arc',
      p0,
      p1: txPt,
      cx,
      cy,
      radiusTiles: rChosen,
      radiusM: arcRadiusM,
      startAngle,
      endAngle,
      ccw,
      lengthM: +(arcLenTiles * TILE_METERS).toFixed(1),
      civilMaxSpeed: computeCivilCurveSpeed(arcRadiusM, baseSpeed),
      tiles: [],
    });
  }

  const remDist = Math.hypot(p1.x - txPt.x, p1.y - txPt.y);
  if (remDist > 0.08) {
    legs.push({
      id: `${legPrefix}-tan`,
      kind: 'tangent',
      p0: arcLenTiles > 0.08 ? txPt : p0,
      p1,
      lengthM: +(remDist * TILE_METERS).toFixed(1),
      civilMaxSpeed: baseSpeed,
      tiles: [],
    });
  }

  return legs.length > 0
    ? legs
    : [
        {
          id: `${legPrefix}-0`,
          kind: 'tangent',
          p0,
          p1,
          lengthM: +(chord * TILE_METERS).toFixed(1),
          civilMaxSpeed: baseSpeed,
          tiles: [],
        },
      ];
}

/**
 * Build Dubins (LSL/RSR/LSR/RSL) for fixed start & end headings at radius R.
 */
function buildDubinsWithRadius(
  p0: { x: number; y: number },
  t0: TangentVec,
  p1: { x: number; y: number },
  t1: TangentVec,
  R: number,
  baseSpeed: number,
  legPrefix: string
): { legs: TrackSubLeg[]; totalLength: number } | null {
  const candidates: { legs: TrackSubLeg[]; totalLength: number }[] = [];
  const turnModes: [1 | -1, 1 | -1][] = [
    [1, 1],   // +90 (screen CW) -> +90
    [-1, -1], // -90 (screen CCW) -> -90
    [1, -1],
    [-1, 1],
  ];

  for (const [s0, s1] of turnModes) {
    const n0 = { dx: -t0.dy * s0, dy: t0.dx * s0 };
    const n1 = { dx: -t1.dy * s1, dy: t1.dx * s1 };
    const c0 = { x: p0.x + n0.dx * R, y: p0.y + n0.dy * R };
    const c1 = { x: p1.x + n1.dx * R, y: p1.y + n1.dy * R };
    const dx = c1.x - c0.x;
    const dy = c1.y - c0.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-4) continue;

    let tp0: { x: number; y: number };
    let tp1: { x: number; y: number };
    let tanAngle: number;

    if (s0 === s1) {
      // External bitangent between equal-radius circles (LSL or RSR)
      const baseAng = Math.atan2(dy, dx);
      // Normal angle depends on turning side s0
      const nx = Math.cos(baseAng - (s0 * Math.PI) / 2);
      const ny = Math.sin(baseAng - (s0 * Math.PI) / 2);
      tp0 = { x: c0.x + R * nx, y: c0.y + R * ny };
      tp1 = { x: c1.x + R * nx, y: c1.y + R * ny };
      tanAngle = baseAng;
    } else {
      // Internal bitangent (requires d >= 2*R)
      if (d < 2 * R + 1e-4) continue;
      const baseAng = Math.atan2(dy, dx);
      const phi = Math.acos((2 * R) / d);
      const radDirAngle = s0 === 1 ? baseAng - phi : baseAng + phi;
      tp0 = { x: c0.x + R * Math.cos(radDirAngle), y: c0.y + R * Math.sin(radDirAngle) };
      tp1 = { x: c1.x - R * Math.cos(radDirAngle), y: c1.y - R * Math.sin(radDirAngle) };
      tanAngle = Math.atan2(tp1.y - tp0.y, tp1.x - tp0.x);
    }

    // Screen coords Y-down: turning +90 (s = +1) increases atan2 angle -> ccw=true in [0, 2pi) positive sweep!
    const ccw0 = s0 === 1;
    const ccw1 = s1 === 1;
    const a0Start = Math.atan2(p0.y - c0.y, p0.x - c0.x);
    const a0End = Math.atan2(tp0.y - c0.y, tp0.x - c0.x);
    const sweep0 = Math.abs(normAngleDiff(a0Start, a0End, ccw0));

    const a1Start = Math.atan2(tp1.y - c1.y, tp1.x - c1.x);
    const a1End = Math.atan2(p1.y - c1.y, p1.x - c1.x);
    const sweep1 = Math.abs(normAngleDiff(a1Start, a1End, ccw1));

    if (sweep0 > Math.PI * 1.15 || sweep1 > Math.PI * 1.15) continue;

    const midLen = Math.hypot(tp1.x - tp0.x, tp1.y - tp0.y);
    // Verify mid tangent alignment
    if (midLen > 0.05) {
      const mDx = (tp1.x - tp0.x) / midLen;
      const mDy = (tp1.y - tp0.y) / midLen;
      if (Math.hypot(mDx - Math.cos(tanAngle), mDy - Math.sin(tanAngle)) > 0.35 && s0 === s1) {
        continue;
      }
    }

    const rM = +(R * TILE_METERS).toFixed(1);
    const civilArc = computeCivilCurveSpeed(rM, baseSpeed);
    const legs: TrackSubLeg[] = [];

    if (sweep0 * R > 0.08) {
      legs.push({
        id: `${legPrefix}-a0`,
        kind: 'arc',
        p0,
        p1: tp0,
        cx: c0.x,
        cy: c0.y,
        radiusTiles: R,
        radiusM: rM,
        startAngle: a0Start,
        endAngle: a0End,
        ccw: ccw0,
        lengthM: +(sweep0 * R * TILE_METERS).toFixed(1),
        civilMaxSpeed: civilArc,
        tiles: [],
      });
    }
    if (midLen > 0.08) {
      legs.push({
        id: `${legPrefix}-m`,
        kind: 'tangent',
        p0: tp0,
        p1: tp1,
        lengthM: +(midLen * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      });
    }
    if (sweep1 * R > 0.08) {
      legs.push({
        id: `${legPrefix}-a1`,
        kind: 'arc',
        p0: tp1,
        p1,
        cx: c1.x,
        cy: c1.y,
        radiusTiles: R,
        radiusM: rM,
        startAngle: a1Start,
        endAngle: a1End,
        ccw: ccw1,
        lengthM: +(sweep1 * R * TILE_METERS).toFixed(1),
        civilMaxSpeed: civilArc,
        tiles: [],
      });
    }

    const totalLen = sweep0 * R + midLen + sweep1 * R;
    candidates.push({ legs, totalLength: totalLen });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.totalLength - b.totalLength);
  return candidates[0];
}

function solveTangentPairSpan(
  p0: { x: number; y: number },
  t0: TangentVec,
  p1: { x: number; y: number },
  t1: TangentVec,
  baseSpeed: number,
  legPrefix: string
): TrackSubLeg[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return [];
  const chordDir = { dx: dx / dist, dy: dy / dist };

  // Check if already straight & aligned
  const align0 = t0.dx * chordDir.dx + t0.dy * chordDir.dy;
  const align1 = t1.dx * chordDir.dx + t1.dy * chordDir.dy;
  if (align0 > 0.996 && align1 > 0.996) {
    return [
      {
        id: `${legPrefix}-0`,
        kind: 'tangent',
        p0,
        p1,
        lengthM: +(dist * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      },
    ];
  }

  // Binary search largest feasible Dubins radius R in [0.45, Math.min(8.5, dist * 1.6)]
  let lo = 0.45;
  let hi = Math.max(1.2, Math.min(8.5, dist * 1.4));
  let best: { legs: TrackSubLeg[]; totalLength: number } | null = null;

  for (let iter = 0; iter < 16; iter++) {
    const mid = (lo + hi) * 0.5;
    const sol = buildDubinsWithRadius(p0, t0, p1, t1, mid, baseSpeed, legPrefix);
    if (sol && sol.totalLength <= dist * 2.2 + 4) {
      best = sol;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  if (best && best.legs.length > 0) {
    return best.legs;
  }

  // Fallback to start-tangent solver
  return solveTangentStartToPoint(p0, t0, p1, baseSpeed, legPrefix);
}

/**
 * Multi-waypoint solver generating G1 tangent + circular-arc sub-legs.
 * Respects start & end anchor tangents when present, and fillets interior corners
 * cleanly with maximum comfort radii.
 */
export function buildSubLegsFromWaypoints(
  waypoints: { x: number; y: number }[],
  startAnchor: AnchorConstraint | null,
  endAnchor: AnchorConstraint | null,
  baseSpeed: number
): TrackSubLeg[] {
  if (waypoints.length < 2) return [];
  const pts = waypoints.map((w) => ({ x: w.x + 0.5, y: w.y + 0.5 }));
  const n = pts.length;

  if (n === 2) {
    const t0 = resolveHeadingToward(startAnchor, pts[0], pts[1], true);
    const t1 = resolveHeadingToward(endAnchor, pts[1], pts[0], false);
    if (t0 && t1) {
      return solveTangentPairSpan(pts[0], t0, pts[1], t1, baseSpeed, 'leg0');
    }
    if (t0) {
      return solveTangentStartToPoint(pts[0], t0, pts[1], baseSpeed, 'leg0');
    }
    if (t1) {
      // Reverse solve end tangent -> start point, then reverse sub-legs
      const rev = solveTangentStartToPoint(
        pts[1],
        { dx: -t1.dx, dy: -t1.dy },
        pts[0],
        baseSpeed,
        'leg0'
      );
      return rev
        .slice()
        .reverse()
        .map((sl, i) =>
          sl.kind === 'arc'
            ? {
                ...sl,
                id: `leg0-r${i}`,
                p0: sl.p1,
                p1: sl.p0,
                startAngle: sl.endAngle,
                endAngle: sl.startAngle,
                ccw: !sl.ccw,
              }
            : {
                ...sl,
                id: `leg0-r${i}`,
                p0: sl.p1,
                p1: sl.p0,
              }
        );
    }
    const len = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    return [
      {
        id: 'leg0-0',
        kind: 'tangent',
        p0: pts[0],
        p1: pts[1],
        lengthM: +(len * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      },
    ];
  }

  // >= 3 waypoints: first adjust interior corners by replacing corners with max circular fillets,
  // while leaving any locked start/end tangent to bend smoothly toward first/last fillet anchor.
  const cornerFillets: ({
    entry: { x: number; y: number };
    exit: { x: number; y: number };
    cx: number;
    cy: number;
    R: number;
    a0: number;
    a1: number;
    ccw: boolean;
  } | null)[] = new Array(n).fill(null);

  for (let i = 1; i < n - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const vIn = { x: b.x - a.x, y: b.y - a.y };
    const vOut = { x: c.x - b.x, y: c.y - b.y };
    const lIn = Math.hypot(vIn.x, vIn.y);
    const lOut = Math.hypot(vOut.x, vOut.y);
    if (lIn < 0.5 || lOut < 0.5) continue;

    const uIn = { x: vIn.x / lIn, y: vIn.y / lIn };
    const uOut = { x: vOut.x / lOut, y: vOut.y / lOut };
    const dot = Math.max(-0.999, Math.min(0.999, uIn.x * uOut.x + uIn.y * uOut.y));
    const turnAngle = Math.acos(dot); // 0 = straight, pi = 180 u-turn
    if (turnAngle < 0.06 || turnAngle > Math.PI * 0.94) continue;

    const maxSetback = Math.min(lIn * 0.44, lOut * 0.44);
    const tanHalf = Math.tan(turnAngle / 2);
    const idealR = maxSetback / Math.max(0.05, tanHalf);
    const R = Math.min(9.0, idealR);
    const setback = R * tanHalf;
    if (setback < 0.15) continue;

    const entry = { x: b.x - uIn.x * setback, y: b.y - uIn.y * setback };
    const exit = { x: b.x + uOut.x * setback, y: b.y + uOut.y * setback };
    const cross = uIn.x * uOut.y - uIn.y * uOut.x;
    const ccw = cross > 0;
    const nIn = ccw ? { x: -uIn.y, y: uIn.x } : { x: uIn.y, y: -uIn.x };
    const cx = entry.x + nIn.x * R;
    const cy = entry.y + nIn.y * R;
    const a0 = Math.atan2(entry.y - cy, entry.x - cx);
    const a1 = Math.atan2(exit.y - cy, exit.x - cx);
    cornerFillets[i] = { entry, exit, cx, cy, R, a0, a1, ccw };
  }

  const allLegs: TrackSubLeg[] = [];
  let cursor = pts[0];

  for (let i = 1; i < n; i++) {
    const targetPt = cornerFillets[i] ? cornerFillets[i]!.entry : pts[i];
    if (i === 1 && startAnchor?.tangent) {
      const t0 = resolveHeadingToward(startAnchor, cursor, targetPt, true);
      if (t0) {
        allLegs.push(...solveTangentStartToPoint(cursor, t0, targetPt, baseSpeed, `s${i}`));
      }
    } else if (i === n - 1 && endAnchor?.tangent) {
      const t1 = resolveHeadingToward(endAnchor, targetPt, cursor, false);
      if (t1) {
        const rev = solveTangentStartToPoint(
          targetPt,
          { dx: -t1.dx, dy: -t1.dy },
          cursor,
          baseSpeed,
          `e${i}`
        );
        for (const sl of rev.slice().reverse()) {
          allLegs.push(
            sl.kind === 'arc'
              ? {
                  ...sl,
                  id: `e${i}-${allLegs.length}`,
                  p0: sl.p1,
                  p1: sl.p0,
                  startAngle: sl.endAngle,
                  endAngle: sl.startAngle,
                  ccw: !sl.ccw,
                }
              : { ...sl, id: `e${i}-${allLegs.length}`, p0: sl.p1, p1: sl.p0 }
          );
        }
      }
    } else {
      const len = Math.hypot(targetPt.x - cursor.x, targetPt.y - cursor.y);
      if (len > 0.08) {
        allLegs.push({
          id: `t-${i}-${allLegs.length}`,
          kind: 'tangent',
          p0: cursor,
          p1: targetPt,
          lengthM: +(len * TILE_METERS).toFixed(1),
          civilMaxSpeed: baseSpeed,
          tiles: [],
        });
      }
    }

    const fillet = cornerFillets[i];
    if (fillet) {
      const sweep = Math.abs(normAngleDiff(fillet.a0, fillet.a1, fillet.ccw));
      const rM = +(fillet.R * TILE_METERS).toFixed(1);
      allLegs.push({
        id: `f-${i}-${allLegs.length}`,
        kind: 'arc',
        p0: fillet.entry,
        p1: fillet.exit,
        cx: fillet.cx,
        cy: fillet.cy,
        radiusTiles: fillet.R,
        radiusM: rM,
        startAngle: fillet.a0,
        endAngle: fillet.a1,
        ccw: fillet.ccw,
        lengthM: +(sweep * fillet.R * TILE_METERS).toFixed(1),
        civilMaxSpeed: computeCivilCurveSpeed(rM, baseSpeed),
        tiles: [],
      });
      cursor = fillet.exit;
    } else {
      cursor = pts[i];
    }
  }

  return allLegs;
}

/**
 * Sample continuous points along a single TrackSubLeg for rendering & rasterization.
 */
export function sampleSubLegPolyline(leg: TrackSubLeg, stepTiles = 0.2): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  if (leg.kind === 'tangent' || leg.cx === undefined || leg.cy === undefined || leg.radiusTiles === undefined) {
    const dist = Math.hypot(leg.p1.x - leg.p0.x, leg.p1.y - leg.p0.y);
    const steps = Math.max(1, Math.ceil(dist / stepTiles));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      pts.push({
        x: leg.p0.x + (leg.p1.x - leg.p0.x) * f,
        y: leg.p0.y + (leg.p1.y - leg.p0.y) * f,
      });
    }
    return pts;
  }

  const a0 = leg.startAngle ?? 0;
  const a1 = leg.endAngle ?? 0;
  const ccw = leg.ccw ?? true;
  const dAng = normAngleDiff(a0, a1, ccw);
  const arcLen = Math.abs(dAng) * leg.radiusTiles;
  const steps = Math.max(2, Math.ceil(arcLen / stepTiles));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (dAng * i) / steps;
    pts.push({
      x: leg.cx + leg.radiusTiles * Math.cos(a),
      y: leg.cy + leg.radiusTiles * Math.sin(a),
    });
  }
  return pts;
}
