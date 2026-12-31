import {
  GRID_H,
  GRID_W,
  GameState,
  TrackSubLeg,
  TransitMode,
} from '../../types/game';
import { isRailSystemCompatibleWithMode, isTrackCompatibleWithMode } from '../railConnectivity';
import {
  AnchorConstraint,
  TILE_METERS,
  computeCivilCurveSpeed,
  normAngleDiff,
  resolveHeadingToward,
  solveTangentPairSpan,
  solveTangentStartToPoint,
} from './trackCurveGeometry';

export interface StationPassThrough {
  key: string;
  tiles: { x: number; y: number }[];
  endA: { x: number; y: number };
  endB: { x: number; y: number };
  axisDx: number;
  axisDy: number;
  stationName?: string;
}

/**
 * Find a compatible multi-tile station platform (e.g. 3x1) covered or short-edge-abutted by (tx, ty)
 * so chained waypoints can enter tangentially via one half-tile stub, run straight through, and exit via the opposite stub.
 */
export function findStationPassThroughAt(
  gameState: GameState,
  tx: number,
  ty: number,
  tier: number,
  mode: TransitMode
): StationPassThrough | null {
  for (const stn of gameState.stations) {
    for (const plat of stn.platforms || []) {
      if (plat.tier !== tier || plat.tiles.length < 2) continue;
      if (!isRailSystemCompatibleWithMode(plat.railSystem, mode, stn.mode, stn.isUnion)) continue;
      const endA = plat.tiles[0];
      const endB = plat.tiles[plat.tiles.length - 1];
      const rawDx = endB.x - endA.x;
      const rawDy = endB.y - endA.y;
      const len = Math.hypot(rawDx, rawDy);
      if (len < 1e-4) continue;
      const axisDx = Math.round(rawDx / len);
      const axisDy = Math.round(rawDy / len);

      const onPlat = plat.tiles.some((pt) => pt.x === tx && pt.y === ty);
      const abutA = tx === endA.x - axisDx && ty === endA.y - axisDy;
      const abutB = tx === endB.x + axisDx && ty === endB.y + axisDy;
      if (onPlat || abutA || abutB) {
        return {
          key: `${stn.id}:${plat.tier}:${endA.x},${endA.y}:${endB.x},${endB.y}`,
          tiles: plat.tiles.map((pt) => ({ x: pt.x, y: pt.y })),
          endA: { x: endA.x, y: endA.y },
          endB: { x: endB.x, y: endB.y },
          axisDx,
          axisDy,
          stationName: stn.name,
        };
      }
    }
  }
  return null;
}

/**
 * Snap a curved-corridor tap/drag coordinate within 1 tile of compatible anchors:
 * station short ends/abutting tiles, portal endpoints, open stubs, or trunk branch tiles.
 */
export function snapCurvedWaypointTile(
  gameState: GameState,
  rawX: number,
  rawY: number,
  tier: number,
  mode: TransitMode
): { x: number; y: number } {
  const inGrid = (qx: number, qy: number) =>
    qx >= 0 && qx < GRID_W && qy >= 0 && qy < GRID_H;

  const trackKeys = new Set<string>();
  const compatTracks: typeof gameState.tracks = [];
  for (const tr of gameState.tracks) {
    if (tr.tier === tier && isTrackCompatibleWithMode(tr, mode)) {
      trackKeys.add(`${tr.x},${tr.y}`);
      compatTracks.push(tr);
    }
  }

  // 1. Exact hits on existing compatible tracks or portal endpoints return immediately
  if (trackKeys.has(`${rawX},${rawY}`)) {
    return { x: rawX, y: rawY };
  }
  for (const por of gameState.portals) {
    if (
      (por.fromTier === tier && por.x === rawX && por.y === rawY) ||
      (por.toTier === tier && por.x2 === rawX && por.y2 === rawY)
    ) {
      return { x: rawX, y: rawY };
    }
  }
  for (const stn of gameState.stations) {
    for (const plat of stn.platforms || []) {
      if (plat.tier !== tier || plat.tiles.length < 2) continue;
      if (!isRailSystemCompatibleWithMode(plat.railSystem, mode, stn.mode, stn.isUnion)) continue;
      const mid = plat.tiles[Math.floor(plat.tiles.length / 2)];
      for (const endIdx of [0, plat.tiles.length - 1]) {
        const endTile = plat.tiles[endIdx];
        const abutX = endTile.x + Math.sign(endTile.x - mid.x);
        const abutY = endTile.y + Math.sign(endTile.y - mid.y);
        if ((rawX === endTile.x && rawY === endTile.y) || (rawX === abutX && rawY === abutY)) {
          return { x: rawX, y: rawY };
        }
      }
    }
  }

  // 2. Otherwise 1-tile snap prioritizing abutting station short edge -> station end -> portal -> stub -> trunk
  type SnapCandidate = { x: number; y: number; score: number };
  let best: SnapCandidate | null = null;
  const consider = (qx: number, qy: number, penalty: number) => {
    if (!inGrid(qx, qy)) return;
    const d = Math.abs(rawX - qx) + Math.abs(rawY - qy);
    if (d <= 1) {
      const score = d + penalty;
      if (!best || score < best.score) {
        best = { x: qx, y: qy, score };
      }
    }
  };

  for (const stn of gameState.stations) {
    for (const plat of stn.platforms || []) {
      if (plat.tier !== tier || plat.tiles.length < 2) continue;
      if (!isRailSystemCompatibleWithMode(plat.railSystem, mode, stn.mode, stn.isUnion)) continue;
      const mid = plat.tiles[Math.floor(plat.tiles.length / 2)];
      for (const endIdx of [0, plat.tiles.length - 1]) {
        const endTile = plat.tiles[endIdx];
        const abutX = endTile.x + Math.sign(endTile.x - mid.x);
        const abutY = endTile.y + Math.sign(endTile.y - mid.y);
        consider(abutX, abutY, 0);
        consider(endTile.x, endTile.y, 0.2);
      }
    }
  }

  for (const por of gameState.portals) {
    if (por.fromTier === tier) consider(por.x, por.y, 0.28);
    if (por.toTier === tier) consider(por.x2, por.y2, 0.28);
  }

  for (const tr of compatTracks) {
    const d = Math.abs(rawX - tr.x) + Math.abs(rawY - tr.y);
    if (d > 1) continue;
    let nbrs = 0;
    if (trackKeys.has(`${tr.x - 1},${tr.y}`)) nbrs++;
    if (trackKeys.has(`${tr.x + 1},${tr.y}`)) nbrs++;
    if (trackKeys.has(`${tr.x},${tr.y - 1}`)) nbrs++;
    if (trackKeys.has(`${tr.x},${tr.y + 1}`)) nbrs++;
    consider(tr.x, tr.y, nbrs <= 1 || tr.isTailTrack ? 0.35 : 0.52);
  }

  const picked = best as SnapCandidate | null;
  return picked ? { x: picked.x, y: picked.y } : { x: rawX, y: rawY };
}

/**
 * Multi-waypoint solver generating G1 tangent + circular-arc sub-legs.
 * Respects start & end anchor tangents, enforces half-tile straight station exit stubs,
 * fillets interior corners cleanly, and routes intermediate station waypoints straight
 * from incoming stub end -> station body -> outgoing stub end before curving off.
 */
function buildSingleSpanSubLegs(
  waypoints: { x: number; y: number }[],
  startAnchor: AnchorConstraint | null,
  endAnchor: AnchorConstraint | null,
  baseSpeed: number,
  legTag = ''
): TrackSubLeg[] {
  if (waypoints.length < 2) return [];
  const pts = waypoints.map((w) => ({ x: w.x + 0.5, y: w.y + 0.5 }));

  let prefixThroatLeg: TrackSubLeg | null = null;
  let suffixThroatLeg: TrackSubLeg | null = null;

  if (
    startAnchor?.isStationEnd &&
    startAnchor.affixEdgePt &&
    startAnchor.throatPt &&
    startAnchor.tangent
  ) {
    const fwd =
      (pts[1].x - startAnchor.affixEdgePt.x) * startAnchor.tangent.dx +
      (pts[1].y - startAnchor.affixEdgePt.y) * startAnchor.tangent.dy;
    if (fwd > -0.25) {
      const throatLen = Math.hypot(
        startAnchor.throatPt.x - startAnchor.affixEdgePt.x,
        startAnchor.throatPt.y - startAnchor.affixEdgePt.y
      );
      prefixThroatLeg = {
        id: `${legTag}throat-start`,
        kind: 'tangent',
        p0: startAnchor.affixEdgePt,
        p1: startAnchor.throatPt,
        lengthM: +(throatLen * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      };
      pts[0] = startAnchor.throatPt;
      // Collapse redundant abutting-tile waypoint right on top of the stub end to avoid a kink
      while (
        pts.length >= 3 &&
        Math.hypot(pts[1].x - startAnchor.throatPt.x, pts[1].y - startAnchor.throatPt.y) < 0.15
      ) {
        pts.splice(1, 1);
      }
    }
  }

  if (
    endAnchor?.isStationEnd &&
    endAnchor.affixEdgePt &&
    endAnchor.throatPt &&
    endAnchor.tangent
  ) {
    const prevRef = pts[pts.length - 2];
    const fwdEnd =
      (prevRef.x - endAnchor.affixEdgePt.x) * endAnchor.tangent.dx +
      (prevRef.y - endAnchor.affixEdgePt.y) * endAnchor.tangent.dy;
    if (fwdEnd > -0.25) {
      const throatLen = Math.hypot(
        endAnchor.affixEdgePt.x - endAnchor.throatPt.x,
        endAnchor.affixEdgePt.y - endAnchor.throatPt.y
      );
      suffixThroatLeg = {
        id: `${legTag}throat-end`,
        kind: 'tangent',
        p0: endAnchor.throatPt,
        p1: endAnchor.affixEdgePt,
        lengthM: +(throatLen * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      };
      pts[pts.length - 1] = endAnchor.throatPt;
      while (
        pts.length >= 3 &&
        Math.hypot(
          pts[pts.length - 2].x - endAnchor.throatPt.x,
          pts[pts.length - 2].y - endAnchor.throatPt.y
        ) < 0.15
      ) {
        pts.splice(pts.length - 2, 1);
      }
    }
  }

  const n = pts.length;
  const wrapWithThroats = (innerLegs: TrackSubLeg[]): TrackSubLeg[] => {
    const out: TrackSubLeg[] = [];
    if (prefixThroatLeg) out.push(prefixThroatLeg);
    out.push(...innerLegs);
    if (suffixThroatLeg) out.push(suffixThroatLeg);
    return out;
  };

  if (n === 2) {
    const spanDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (spanDist < 0.08 && (prefixThroatLeg || suffixThroatLeg)) {
      if (prefixThroatLeg && suffixThroatLeg) {
        return wrapWithThroats([]);
      }
      const pStart = prefixThroatLeg ? prefixThroatLeg.p0 : pts[0];
      const pEnd = suffixThroatLeg ? suffixThroatLeg.p1 : pts[1];
      const dDirect = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
      return dDirect > 0.05
        ? [
            {
              id: `${legTag}leg0-0`,
              kind: 'tangent',
              p0: pStart,
              p1: pEnd,
              lengthM: +(dDirect * TILE_METERS).toFixed(1),
              civilMaxSpeed: baseSpeed,
              tiles: [],
            },
          ]
        : [];
    }
    const t0 = resolveHeadingToward(startAnchor, pts[0], pts[1], true);
    const t1 = resolveHeadingToward(endAnchor, pts[1], pts[0], false);
    if (t0 && t1) {
      return wrapWithThroats(solveTangentPairSpan(pts[0], t0, pts[1], t1, baseSpeed, 'leg0'));
    }
    if (t0) {
      return wrapWithThroats(solveTangentStartToPoint(pts[0], t0, pts[1], baseSpeed, 'leg0'));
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
      return wrapWithThroats(
        rev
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
          )
      );
    }
    const len = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    return wrapWithThroats([
      {
        id: 'leg0-0',
        kind: 'tangent',
        p0: pts[0],
        p1: pts[1],
        lengthM: +(len * TILE_METERS).toFixed(1),
        civilMaxSpeed: baseSpeed,
        tiles: [],
      },
    ]);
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

  return wrapWithThroats(allLegs);
}

/**
 * Public multi-waypoint solver that splits chained corridors across intermediate 3x1 stations
 * so tracks meet the incoming half-tile stub tangentially, run straight through the station,
 * and leave straight along the opposite half-tile stub before curving off.
 */
export function buildSubLegsFromWaypoints(
  waypoints: { x: number; y: number }[],
  startAnchor: AnchorConstraint | null,
  endAnchor: AnchorConstraint | null,
  baseSpeed: number,
  gameState?: GameState,
  tier?: number,
  mode?: TransitMode
): TrackSubLeg[] {
  if (waypoints.length < 2) return [];
  if (!gameState || tier === undefined || !mode || waypoints.length < 3) {
    return buildSingleSpanSubLegs(waypoints, startAnchor, endAnchor, baseSpeed);
  }

  // Locate interior station pass-through groups (ignoring the start/end stations already handled by anchors)
  const startPass = findStationPassThroughAt(gameState, waypoints[0].x, waypoints[0].y, tier, mode);
  const endPass = findStationPassThroughAt(
    gameState,
    waypoints[waypoints.length - 1].x,
    waypoints[waypoints.length - 1].y,
    tier,
    mode
  );

  type PassGroup = { startIdx: number; endIdx: number; pass: StationPassThrough };
  const groups: PassGroup[] = [];
  for (let i = 1; i < waypoints.length - 1; i++) {
    const pass = findStationPassThroughAt(gameState, waypoints[i].x, waypoints[i].y, tier, mode);
    if (!pass) continue;
    if (startPass && pass.key === startPass.key) continue;
    if (endPass && pass.key === endPass.key) continue;
    const prevGrp = groups[groups.length - 1];
    if (prevGrp && prevGrp.pass.key === pass.key && prevGrp.endIdx === i - 1) {
      prevGrp.endIdx = i;
    } else {
      groups.push({ startIdx: i, endIdx: i, pass });
    }
  }

  if (groups.length === 0) {
    return buildSingleSpanSubLegs(waypoints, startAnchor, endAnchor, baseSpeed);
  }

  const combined: TrackSubLeg[] = [];
  let segStartIdx = 0;
  let curStartAnchor: AnchorConstraint | null = startAnchor;
  let curStartWp: { x: number; y: number } | null = null;

  groups.forEach((grp, gIdx) => {
    const prevWp = waypoints[Math.max(0, grp.startIdx - 1)];
    const nextWp = waypoints[Math.min(waypoints.length - 1, grp.endIdx + 1)];
    const dot =
      (nextWp.x - prevWp.x) * grp.pass.axisDx + (nextWp.y - prevWp.y) * grp.pass.axisDy;
    const forward = dot >= 0;
    const dir = forward
      ? { dx: grp.pass.axisDx, dy: grp.pass.axisDy }
      : { dx: -grp.pass.axisDx, dy: -grp.pass.axisDy };
    const inEnd = forward ? grp.pass.endA : grp.pass.endB;
    const outEnd = forward ? grp.pass.endB : grp.pass.endA;

    const inAffix = { x: inEnd.x + 0.5 - dir.dx * 0.44, y: inEnd.y + 0.5 - dir.dy * 0.44 };
    const inThroat = { x: inEnd.x + 0.5 - dir.dx * 0.95, y: inEnd.y + 0.5 - dir.dy * 0.95 };
    const outAffix = { x: outEnd.x + 0.5 + dir.dx * 0.44, y: outEnd.y + 0.5 + dir.dy * 0.44 };
    const outThroat = { x: outEnd.x + 0.5 + dir.dx * 0.95, y: outEnd.y + 0.5 + dir.dy * 0.95 };

    const inAnchor: AnchorConstraint = {
      x: inEnd.x,
      y: inEnd.y,
      tangent: { dx: -dir.dx, dy: -dir.dy },
      bidirectional: false,
      isStationEnd: true,
      attachedPlatTile: { x: inEnd.x, y: inEnd.y },
      affixEdgePt: inAffix,
      throatPt: inThroat,
      stationName: grp.pass.stationName,
    };
    const outAnchor: AnchorConstraint = {
      x: outEnd.x,
      y: outEnd.y,
      tangent: { dx: dir.dx, dy: dir.dy },
      bidirectional: false,
      isStationEnd: true,
      attachedPlatTile: { x: outEnd.x, y: outEnd.y },
      affixEdgePt: outAffix,
      throatPt: outThroat,
      stationName: grp.pass.stationName,
    };

    const leftSlice = curStartWp
      ? [curStartWp, ...waypoints.slice(segStartIdx, grp.startIdx), inEnd]
      : [...waypoints.slice(segStartIdx, grp.startIdx), inEnd];
    combined.push(
      ...buildSingleSpanSubLegs(leftSlice, curStartAnchor, inAnchor, baseSpeed, `p${gIdx}-`)
    );

    const passLen = Math.hypot(outAffix.x - inAffix.x, outAffix.y - inAffix.y);
    combined.push({
      id: `pass-stn-${gIdx}`,
      kind: 'tangent',
      p0: inAffix,
      p1: outAffix,
      lengthM: +(passLen * TILE_METERS).toFixed(1),
      civilMaxSpeed: baseSpeed,
      tiles: [],
    });

    curStartAnchor = outAnchor;
    curStartWp = outEnd;
    segStartIdx = grp.endIdx + 1;
  });

  const rightSlice = curStartWp
    ? [curStartWp, ...waypoints.slice(segStartIdx)]
    : waypoints.slice(segStartIdx);
  combined.push(
    ...buildSingleSpanSubLegs(rightSlice, curStartAnchor, endAnchor, baseSpeed, `p${groups.length}-`)
  );
  return combined;
}
