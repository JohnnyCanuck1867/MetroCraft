import { GRID_H, GRID_W, RegionalLine, TileCoord } from '../../types/game';
import { sampleRegionalCurveTileCenters } from '../regionalCurve';
import { CityGridBuffers } from './genHelpers';
import { createRegionalRailHazardContext } from './regionalRailHazards';
import {
  buildCleanRegionalRailPath,
  findClearRegionalParcel,
  stampRegionalRowAndVillages,
} from './regionalRailCurveSolver';

export interface UnionPlacementInfo {
  unionName: string;
  unionRect: { x: number; y: number; w: number; h: number };
  unionSpot: TileCoord;
  unionWestTile: TileCoord;
  unionEastTile: TileCoord;
  westThroat: TileCoord;
  eastThroat: TileCoord;
}

export function generateRegionalRailLines(
  buf: CityGridBuffers,
  union: UnionPlacementInfo
): RegionalLine[] {
  const { cityName, rng } = buf;
  const {
    unionName,
    unionRect,
    unionSpot,
    unionWestTile,
    unionEastTile,
    westThroat,
    eastThroat,
  } = union;

  const hazards = createRegionalRailHazardContext(buf);

  type BearingKey = 'W' | 'NW' | 'N' | 'NE' | 'E' | 'WNW' | 'ENE';
  const clampLandEdgeCoord = (x: number, y: number): TileCoord =>
    hazards.nudgeOffRoad(
      {
        x: Math.max(0, Math.min(GRID_W - 1, Math.round(x))),
        y: Math.max(0, Math.min(GRID_H - 36, Math.round(y))),
      },
      4
    );

  const safeWestThroat = { x: westThroat.x, y: unionSpot.y };
  const safeEastThroat = { x: eastThroat.x, y: unionSpot.y };

  const jitter = (span: number) => Math.round((rng() - 0.5) * 2 * span);
  const wingBlueprints: Record<
    BearingKey,
    {
      edge: TileCoord;
      outer: TileCoord;
      inner: TileCoord;
      outerName: string;
      innerName: string;
      opposite: BearingKey[];
      lineLabel: string;
    }
  > = {
    W: {
      edge: clampLandEdgeCoord(0, unionSpot.y + 4 + jitter(10)),
      outer: { x: 26 + jitter(4), y: unionSpot.y + 3 + jitter(8) },
      inner: { x: 70 + jitter(5), y: unionSpot.y + 2 + jitter(5) },
      outerName: 'Westbrook Regional',
      innerName: 'Junction Regional',
      opposite: ['E', 'NE', 'ENE'],
      lineLabel: 'Lakeshore West',
    },
    WNW: {
      edge: clampLandEdgeCoord(0, 66 + jitter(12)),
      outer: { x: 28 + jitter(4), y: 74 + jitter(8) },
      inner: { x: 78 + jitter(5), y: 94 + jitter(6) },
      outerName: 'Brampton West Regional',
      innerName: 'Weston Regional',
      opposite: ['E', 'ENE'],
      lineLabel: 'Kitchener–Weston',
    },
    NW: {
      edge: clampLandEdgeCoord(Math.max(54, 64 + jitter(10)), 0),
      outer: { x: Math.max(58, 70 + jitter(6)), y: 25 + jitter(4) },
      inner: { x: 94 + jitter(6), y: 74 + jitter(6) },
      outerName: 'Maple Regional',
      innerName: 'Downsview Regional',
      opposite: ['E', 'ENE'],
      lineLabel: 'Barrie–Midtown',
    },
    N: {
      edge: clampLandEdgeCoord(unionSpot.x - 10 + jitter(14), 0),
      outer: { x: unionSpot.x - 10 + jitter(6), y: 24 + jitter(4) },
      inner: { x: Math.min(unionSpot.x - 4, unionSpot.x - 7 + jitter(4)), y: 72 + jitter(6) },
      outerName: 'York Mills Regional',
      innerName: 'Northgate Regional',
      opposite: ['E', 'W'],
      lineLabel: 'North Radial',
    },
    NE: {
      edge: clampLandEdgeCoord(198 + jitter(12), 0),
      outer: { x: 204 + jitter(6), y: 25 + jitter(4) },
      inner: { x: 148 + jitter(5), y: 74 + jitter(6) },
      outerName: 'Markham Regional',
      innerName: 'Agincourt Regional',
      opposite: ['W', 'WNW'],
      lineLabel: 'Stouffville',
    },
    ENE: {
      edge: clampLandEdgeCoord(GRID_W - 1, 56 + jitter(12)),
      outer: { x: 228 + jitter(5), y: 66 + jitter(8) },
      inner: { x: 192 + jitter(4), y: 92 + jitter(6) },
      outerName: 'Rouge Hill Regional',
      innerName: 'Don Valley Regional',
      opposite: ['W', 'WNW', 'NW'],
      lineLabel: 'Don–Rouge',
    },
    E: {
      edge: clampLandEdgeCoord(GRID_W - 1, unionSpot.y - 24 + jitter(14)),
      outer: { x: 230 + jitter(4), y: unionSpot.y - 22 + jitter(10) },
      inner: { x: 194 + jitter(4), y: unionSpot.y - 10 + jitter(6) },
      outerName: 'Meadowvale Regional',
      innerName: 'Guildwood Regional',
      opposite: ['W', 'WNW', 'NW'],
      lineLabel: 'Lakeshore East',
    },
  };

  const allRegionalStationCoords: { x: number; y: number }[] = [];
  for (let dy = 0; dy < unionRect.h; dy++) {
    for (let dx = 0; dx < unionRect.w; dx++) {
      allRegionalStationCoords.push({ x: unionRect.x + dx, y: unionRect.y + dy });
    }
  }

  const resolveWingStations = (b: BearingKey) => {
    const spec = wingBlueprints[b];
    const outerSt = findClearRegionalParcel(
      buf,
      hazards,
      spec.outer.x,
      spec.outer.y,
      allRegionalStationCoords,
      10
    );
    allRegionalStationCoords.push(outerSt);
    const innerSt = findClearRegionalParcel(
      buf,
      hazards,
      spec.inner.x,
      spec.inner.y,
      allRegionalStationCoords,
      10
    );
    allRegionalStationCoords.push(innerSt);
    return {
      edge: spec.edge,
      outer: { x: outerSt.x, y: outerSt.y, name: spec.outerName },
      inner: { x: innerSt.x, y: innerSt.y, name: spec.innerName },
      lineLabel: spec.lineLabel,
    };
  };

  const westChoices: BearingKey[] = ['W', 'WNW', 'NW'];
  const primaryIn = westChoices[Math.floor(rng() * westChoices.length)];
  const oppList = wingBlueprints[primaryIn].opposite;
  const primaryOut = oppList[Math.floor(rng() * oppList.length)];

  const usedBearings = new Set<BearingKey>([primaryIn, primaryOut]);
  const wPrimaryIn = resolveWingStations(primaryIn);
  const wPrimaryOut = resolveWingStations(primaryOut);

  const regionalLines: RegionalLine[] = [];
  const unionStationObj = { x: unionSpot.x, y: unionSpot.y, name: unionName, isUnion: true };

  const buildUnionThroatWaypoints = (
    inInner: TileCoord,
    outTarget?: TileCoord
  ): TileCoord[] => {
    if (!outTarget) {
      return inInner.x <= unionSpot.x
        ? [safeWestThroat, unionWestTile, unionSpot]
        : [safeEastThroat, unionEastTile, unionSpot];
    }
    return inInner.x <= outTarget.x
      ? [safeWestThroat, unionWestTile, unionSpot, unionEastTile, safeEastThroat]
      : [safeEastThroat, unionEastTile, unionSpot, unionWestTile, safeWestThroat];
  };

  const buildCleanRailPath = (
    rawWaypoints: TileCoord[],
    stations: { x: number; y: number }[]
  ): TileCoord[] =>
    buildCleanRegionalRailPath(
      buf,
      hazards,
      unionSpot,
      safeWestThroat,
      safeEastThroat,
      rawWaypoints,
      stations
    );

  const THROAT_CLEAR_TILES = 10;
  const MIN_ARM_ANGLE_DEG = 38;
  const MIN_POST_THROAT_SEP_TILES = 5.5;

  const armAngleRad = (pt: TileCoord): number =>
    Math.atan2(pt.y - unionSpot.y, pt.x - unionSpot.x);
  const angleDiffDeg = (aRad: number, bRad: number): number => {
    let diff = Math.abs(aRad - bRad);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    return (diff * 180) / Math.PI;
  };

  const committedArmAngles: number[] = [];
  const committedPostThroatSamples: { x: number; y: number }[][] = [];

  const isAngleSeparated = (rad: number, extraDeg = 0): boolean =>
    committedArmAngles.every((a) => angleDiffDeg(rad, a) >= MIN_ARM_ANGLE_DEG + extraDeg);

  const extractPostThroatSamples = (
    path: TileCoord[],
    stations: { x: number; y: number }[]
  ): { x: number; y: number }[] =>
    sampleRegionalCurveTileCenters(path, stations, 5.5, 0.45).filter(
      (s) => Math.hypot(s.x - unionSpot.x, s.y - unionSpot.y) > THROAT_CLEAR_TILES
    );

  const hasPostThroatSeparation = (postSamples: { x: number; y: number }[]): boolean => {
    for (const prevLine of committedPostThroatSamples) {
      for (let i = 0; i < postSamples.length; i++) {
        const a = postSamples[i];
        for (let j = 0; j < prevLine.length; j++) {
          const b = prevLine[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) < MIN_POST_THROAT_SEP_TILES) {
            return false;
          }
        }
      }
    }
    return true;
  };

  const line1Stations = [
    wPrimaryIn.outer,
    wPrimaryIn.inner,
    unionStationObj,
    wPrimaryOut.inner,
    wPrimaryOut.outer,
  ];
  const line1Path = buildCleanRailPath(
    [
      wPrimaryIn.edge,
      wPrimaryIn.outer,
      wPrimaryIn.inner,
      ...buildUnionThroatWaypoints(wPrimaryIn.inner, wPrimaryOut.inner),
      wPrimaryOut.inner,
      wPrimaryOut.outer,
      wPrimaryOut.edge,
    ],
    line1Stations
  );
  regionalLines.push({
    id: 'reg_1',
    name: `${cityName} ${wPrimaryIn.lineLabel}–${wPrimaryOut.lineLabel}`,
    topology: 'edge-to-edge',
    path: line1Path,
    stations: line1Stations,
  });
  committedArmAngles.push(armAngleRad(wPrimaryIn.inner), armAngleRad(wPrimaryOut.inner));
  committedPostThroatSamples.push(extractPostThroatSamples(line1Path, line1Stations));

  const desiredLineCount = 1 + Math.floor(rng() * 4);
  const candidateWings: BearingKey[] = (['N', 'NE', 'NW', 'WNW', 'ENE', 'W', 'E'] as BearingKey[])
    .filter((b) => !usedBearings.has(b))
    .sort(() => rng() - 0.5);

  while (regionalLines.length < desiredLineCount && candidateWings.length > 0) {
    const entryBearing = candidateWings.shift()!;
    if (!isAngleSeparated(armAngleRad(wingBlueprints[entryBearing].inner))) continue;

    const wIn = resolveWingStations(entryBearing);
    const inAngle = armAngleRad(wIn.inner);
    if (!isAngleSeparated(inAngle, -3)) continue;
    usedBearings.add(entryBearing);

    const roll = rng();
    const validThroughTargets = wingBlueprints[entryBearing].opposite.filter(
      (b) =>
        !usedBearings.has(b) &&
        isAngleSeparated(armAngleRad(wingBlueprints[b].inner)) &&
        angleDiffDeg(inAngle, armAngleRad(wingBlueprints[b].inner)) >= 75
    );

    let committed = false;

    if (regionalLines.length === 1 && roll < 0.38 && validThroughTargets.length > 0) {
      for (const exitBearing of validThroughTargets) {
        const wOut = resolveWingStations(exitBearing);
        const outAngle = armAngleRad(wOut.inner);
        if (!isAngleSeparated(outAngle, -3) || angleDiffDeg(inAngle, outAngle) < 70) continue;
        const throughStations = [wIn.outer, wIn.inner, unionStationObj, wOut.inner, wOut.outer];
        const candidatePath = buildCleanRailPath(
          [
            wIn.edge,
            wIn.outer,
            wIn.inner,
            ...buildUnionThroatWaypoints(wIn.inner, wOut.inner),
            wOut.inner,
            wOut.outer,
            wOut.edge,
          ],
          throughStations
        );
        const postSamples = extractPostThroatSamples(candidatePath, throughStations);
        if (hasPostThroatSeparation(postSamples)) {
          usedBearings.add(exitBearing);
          const cIdx = candidateWings.indexOf(exitBearing);
          if (cIdx >= 0) candidateWings.splice(cIdx, 1);
          regionalLines.push({
            id: `reg_${regionalLines.length + 1}`,
            name: `${cityName} ${wIn.lineLabel}–${wOut.lineLabel}`,
            topology: 'edge-to-edge',
            path: candidatePath,
            stations: throughStations,
          });
          committedArmAngles.push(inAngle, outAngle);
          committedPostThroatSamples.push(postSamples);
          committed = true;
          break;
        }
      }
    }

    if (!committed && roll < 0.74 && validThroughTargets.length > 0) {
      for (const oppKey of validThroughTargets) {
        const pastSpec = wingBlueprints[oppKey];
        const stubPast1 = findClearRegionalParcel(
          buf,
          hazards,
          Math.round(unionSpot.x + (pastSpec.inner.x - unionSpot.x) * 0.68),
          Math.round(unionSpot.y + (pastSpec.inner.y - unionSpot.y) * 0.68),
          allRegionalStationCoords,
          9
        );
        const pastAngle = armAngleRad(stubPast1);
        if (
          Math.hypot(stubPast1.x - unionSpot.x, stubPast1.y - unionSpot.y) <= THROAT_CLEAR_TILES + 8 ||
          !isAngleSeparated(pastAngle, -3) ||
          angleDiffDeg(inAngle, pastAngle) < 70
        ) {
          continue;
        }
        const pastStations = [
          {
            x: stubPast1.x,
            y: stubPast1.y,
            name: `${pastSpec.innerName.replace(' Regional', '')} Park Regional`,
          },
        ];
        const pastWaypoints: TileCoord[] = [stubPast1];
        if (rng() < 0.5) {
          const stubPast2 = findClearRegionalParcel(
            buf,
            hazards,
            pastSpec.inner.x + jitter(4),
            pastSpec.inner.y + jitter(4),
            [...allRegionalStationCoords, stubPast1],
            10
          );
          if (
            Math.hypot(stubPast2.x - unionSpot.x, stubPast2.y - unionSpot.y) >
            Math.hypot(stubPast1.x - unionSpot.x, stubPast1.y - unionSpot.y) + 8
          ) {
            pastStations.push({
              x: stubPast2.x,
              y: stubPast2.y,
              name: `${pastSpec.outerName.replace(' Regional', '')} Yard Regional`,
            });
            pastWaypoints.push(stubPast2);
          }
        }
        const branchStations = [wIn.outer, wIn.inner, unionStationObj, ...pastStations];
        const candidatePath = buildCleanRailPath(
          [
            wIn.edge,
            wIn.outer,
            wIn.inner,
            ...buildUnionThroatWaypoints(wIn.inner, pastWaypoints[0]),
            ...pastWaypoints,
          ],
          branchStations
        );
        const postSamples = extractPostThroatSamples(candidatePath, branchStations);
        if (hasPostThroatSeparation(postSamples)) {
          allRegionalStationCoords.push(...pastWaypoints);
          usedBearings.add(oppKey);
          const cIdx = candidateWings.indexOf(oppKey);
          if (cIdx >= 0) candidateWings.splice(cIdx, 1);
          regionalLines.push({
            id: `reg_${regionalLines.length + 1}`,
            name: `${cityName} ${wIn.lineLabel} Through-Line`,
            topology: 'radial-branch',
            path: candidatePath,
            stations: branchStations,
          });
          committedArmAngles.push(inAngle, pastAngle);
          committedPostThroatSamples.push(postSamples);
          committed = true;
          break;
        }
      }
    }

    if (!committed) {
      const stubStations = [wIn.outer, wIn.inner, unionStationObj];
      const candidatePath = buildCleanRailPath(
        [wIn.edge, wIn.outer, wIn.inner, ...buildUnionThroatWaypoints(wIn.inner)],
        stubStations
      );
      const postSamples = extractPostThroatSamples(candidatePath, stubStations);
      if (hasPostThroatSeparation(postSamples)) {
        regionalLines.push({
          id: `reg_${regionalLines.length + 1}`,
          name: `${cityName} ${wIn.lineLabel} Line`,
          topology: 'union-stub',
          path: candidatePath,
          stations: stubStations,
        });
        committedArmAngles.push(inAngle);
        committedPostThroatSamples.push(postSamples);
      }
    }
  }

  stampRegionalRowAndVillages(buf, unionSpot, regionalLines);

  return regionalLines;
}
