export {
  TILE_METERS,
  type TangentVec,
  type AnchorConstraint,
  computeCivilCurveSpeed,
  getVehicleCurveCompatibility,
  getAnchorConstraint,
  snapCurvedWaypointTile,
  sampleSubLegPolyline,
} from './tracks/trackCurveGeometry';

export {
  type CorridorPlanResult,
  type WideningSpanResult,
  type TrackTechSpecsInfo,
  isFreeformCurvedSpec,
  planCurvedCorridor,
  sampleCorridorPointAtDistance,
  commitCurvedCorridor,
  findTrackWideningSpan,
  inspectTrackAtTile,
} from './tracks/trackCorridorPlanning';

export {
  archiveMajorCorridorProject,
  archiveMajorCapitalProject,
  archiveCompletedBusTerminal,
  archiveCompletedStation,
} from './tracks/projectArchiving';
