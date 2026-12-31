import {
  GameState,
  TILE_SIZE,
  isConcessionRoadTier,
} from '../../types/game';
import { idxOf, inBounds, mulberry32 } from '../city/genHelpers';
import { classifyRegionalCrossings } from '../city/roadAndCrossingHelpers';
import {
  applyTimedReputationRoll,
  ensureRedevelopmentScheduled,
  isRedevelopmentFeatureEnabled,
  isRouteTouchingZoneAboveDeep,
  isTileInRect,
} from './redevScoringAndDiscount';
import { planRedevelopmentZone } from './redevZonePlanner';

export function tickDailyRedevelopments(st: GameState): string[] {
  const messages: string[] = [];

  // Prune expired post-completion move-in demand ramps
  if (st.redevelopmentDemandRamps && st.redevelopmentDemandRamps.length > 0) {
    st.redevelopmentDemandRamps = st.redevelopmentDemandRamps.filter((r) => st.day < r.endDay);
  }
  if (st.recentTrackDiscount && st.day >= st.recentTrackDiscount.expiresDay) {
    st.recentTrackDiscount = null;
  }

  ensureRedevelopmentScheduled(st);

  // Trigger a new Notice if due and enabled
  if (!st.activeRedevelopment && isRedevelopmentFeatureEnabled(st)) {
    if (st.nextRedevelopmentDay && st.day >= st.nextRedevelopmentDay) {
      const planned = planRedevelopmentZone(st);
      if (planned) {
        st.activeRedevelopment = planned;
        const noticeTitle =
          planned.kind === 'airport_expansion'
            ? 'Airport Authority Notice'
            : planned.kind === 'amusement_park'
            ? 'Regional Attraction Notice'
            : planned.kind === 'arena_district'
            ? 'Civic Venue Notice'
            : 'City Planning Notice';
        messages.push(
          `${noticeTitle}: ${planned.neighborhoodName} (${planned.w}×${planned.h}) begins Phase 1 construction in 30 days.`
        );
      }
    }
  }

  const z = st.activeRedevelopment;
  if (!z) return messages;

  // Notice -> Phase 1
  if (z.status === 'notice' && st.day >= z.phase1StartDay) {
    z.status = 'phase1';

    let pausedCount = 0;
    for (const rt of st.routes) {
      if (rt.isBlueprint) continue;
      if (isRouteTouchingZoneAboveDeep(rt, z)) {
        rt.paused = true;
        rt.cityMandatePaused = true;
        rt.cityMandateReason = `Service suspended by City of ${st.cityName} mandate during construction.`;
        rt.fleetAllocations = [];
        pausedCount++;
      }
    }

    const remainingMixed = st.tracks.filter(
      (tr) => tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, z)
    ).length;
    if (remainingMixed > 0 && !z.reputationRollApplied) {
      const roll = applyTimedReputationRoll(
        st,
        z,
        547,
        'Stood ground on mixed-traffic streetcar corridor'
      );
      if (roll) {
        messages.push(
          `City works around ${remainingMixed} existing mixed track tile(s) in ${z.neighborhoodName} (${
            roll.delta >= 0 ? '+' : ''
          }${roll.delta.toFixed(1)}% reputation over ${Math.round(roll.durationDays / 30)} mos).`
        );
      }
    }

    messages.push(
      `Phase 1 started in ${z.neighborhoodName}: ${
        pausedCount > 0
          ? `${pausedCount} surface/shallow route(s) suspended by City of ${st.cityName} mandate`
          : 'roads closed to surface transit'
      }. Deep (-2/-3) tunnels operate at 28 km/h RSZ.`
    );
    return messages;
  }

  // Phase 1 -> Phase 2 (Roads Reopen!)
  if (z.status === 'phase1' && st.day >= z.phase1EndDay) {
    z.status = 'phase2';

    const survivingMixed = new Set<number>();
    for (const tr of st.tracks) {
      if (tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, z)) {
        survivingMixed.add(idxOf(tr.x, tr.y));
      }
    }

    let appliedPatches = 0;
    for (const p of z.roadPatches) {
      const ti = idxOf(p.x, p.y);
      if (survivingMixed.has(ti) && !isConcessionRoadTier(p.prevTier)) {
        continue;
      }
      if (st.roadTierArr[ti] === 5 || st.roadTierArr[ti] === 6) continue;
      st.roadTierArr[ti] = p.nextTier;
      st.roadAxisArr[ti] = p.nextAxis;
      st.roadGradeArr[ti] = p.nextGrade;
      appliedPatches++;
    }

    if (z.kind !== 'airport_expansion') {
      for (let cy = z.y; cy < z.y + z.h; cy++) {
        for (let cx = z.x; cx < z.x + z.w; cx++) {
          if (!inBounds(cx, cy)) continue;
          const ti = idxOf(cx, cy);
          if (st.roadTierArr[ti] === 0 && (st.zoneArr[ti] === 2 || st.zoneArr[ti] === 3)) {
            st.densityArr[ti] = Math.min(3, Math.max(st.densityArr[ti], 2));
          }
        }
      }
    }

    st.regionalCrossings = classifyRegionalCrossings({
      zoneArr: st.zoneArr,
      densityArr: st.densityArr,
      roadTierArr: st.roadTierArr,
      regionalRowArr: st.regionalRowArr,
    });

    messages.push(
      `Roads reopened in ${z.neighborhoodName} (${appliedPatches} parcel updates) — Phase 2 move-in active. Suspended routes may now be verified & reopened.`
    );
    return messages;
  }

  // Phase 2 -> Complete (Begin 90-day 25% -> 100% ramp)
  if (z.status === 'phase2' && st.day >= z.phase2EndDay) {
    if (!st.redevelopmentHistory) st.redevelopmentHistory = [];
    st.redevelopmentHistory.unshift({
      id: z.id,
      neighborhoodName: z.neighborhoodName,
      completedDay: st.day,
    });
    st.redevelopmentHistory = st.redevelopmentHistory.slice(0, 12);

    if (!st.redevelopmentDemandRamps) st.redevelopmentDemandRamps = [];
    st.redevelopmentDemandRamps.push({
      x: z.x,
      y: z.y,
      w: z.w,
      h: z.h,
      startDay: z.phase2EndDay,
      endDay: z.moveInRampEndDay,
    });

    if (z.discountPct && z.discountExpiresDay && st.day < z.discountExpiresDay) {
      st.recentTrackDiscount = {
        x: z.x,
        y: z.y,
        w: z.w,
        h: z.h,
        pct: z.discountPct,
        expiresDay: z.discountExpiresDay,
      };
    }

    if (z.kind === 'airport_expansion' && z.airportExpansion && st.airportComplex) {
      const exp = z.airportExpansion;
      const existingTileSet = new Set(st.airportComplex.tiles.map((t) => idxOf(t.x, t.y)));
      for (const t of exp.newTiles) {
        const ti = idxOf(t.x, t.y);
        st.zoneArr[ti] = 6;
        st.densityArr[ti] = 3;
        if (st.roadTierArr[ti] < 5) {
          st.roadTierArr[ti] = 0;
          st.roadAxisArr[ti] = '';
          st.roadGradeArr[ti] = 0;
        }
        if (!existingTileSet.has(ti)) {
          existingTileSet.add(ti);
          st.airportComplex.tiles.push({ x: t.x, y: t.y });
        }
      }
      st.airportComplex.runwayRects = [
        ...(st.airportComplex.runwayRects ?? [st.airportComplex.runwayRect]),
        exp.newRunwayRect,
      ];
      if (exp.newTerminalRect) {
        st.airportComplex.terminalRects = [
          ...(st.airportComplex.terminalRects ?? [st.airportComplex.terminalRect]),
          exp.newTerminalRect,
        ];
      }
      if (exp.newAnchor) {
        const anchors = st.airportComplex.passengerAnchors ?? [];
        anchors.push(exp.newAnchor);
        st.airportComplex.passengerAnchors = anchors;
        st.pois.push({
          x: exp.newAnchor.x,
          y: exp.newAnchor.y,
          type: 'airport',
          name: `Concourse ${String.fromCharCode(64 + anchors.length)}`,
          icon: '✈️',
          weight: 86,
          shiftPattern: 'airport',
        });
      }
      st.airportComplex.expanded = true;
      st.regionalCrossings = classifyRegionalCrossings({
        zoneArr: st.zoneArr,
        densityArr: st.densityArr,
        roadTierArr: st.roadTierArr,
        regionalRowArr: st.regionalRowArr,
      });
    } else if (z.landmarkPlan) {
      const lp = z.landmarkPlan;
      for (let ly = lp.rect.y; ly < lp.rect.y + lp.rect.h; ly++) {
        for (let lx = lp.rect.x; lx < lp.rect.x + lp.rect.w; lx++) {
          if (!inBounds(lx, ly)) continue;
          const ti = idxOf(lx, ly);
          st.zoneArr[ti] = lp.zoneVal;
          st.densityArr[ti] = lp.densityVal;
          if (st.roadTierArr[ti] > 0 && st.roadTierArr[ti] < 5) {
            st.roadTierArr[ti] = 0;
            st.roadAxisArr[ti] = '';
            st.roadGradeArr[ti] = 0;
          }
        }
      }
      st.pois.push({
        x: Math.floor(lp.rect.x + lp.rect.w / 2),
        y: Math.floor(lp.rect.y + lp.rect.h / 2),
        rect: { ...lp.rect },
        type: lp.type,
        name: lp.name,
        icon: lp.icon,
        weight: lp.weight,
        shiftPattern: lp.shiftPattern,
      });
      st.regionalCrossings = classifyRegionalCrossings({
        zoneArr: st.zoneArr,
        densityArr: st.densityArr,
        roadTierArr: st.roadTierArr,
        regionalRowArr: st.regionalRowArr,
      });
    }

    st.redevelopmentCount = (st.redevelopmentCount || 0) + 1;
    if (
      isRedevelopmentFeatureEnabled(st) &&
      st.redevelopmentCount - (st.lastWardRedrawRedevCount ?? 0) >= 3
    ) {
      st.pendingWardRedraw = true;
    }
    st.activeRedevelopment = null;

    const rng = mulberry32((st.seed ^ (st.day * 2113) ^ st.redevelopmentCount) >>> 0);
    st.nextRedevelopmentDay = st.day + 360 + Math.floor(rng() * 181); // 360..540 days

    messages.push(
      z.kind === 'airport_expansion'
        ? `${z.neighborhoodName} completed! New runway and passenger facilities are now operational.`
        : z.kind === 'amusement_park'
        ? `${z.neighborhoodName} grand opening! New amusement midway and thrill rides are now attracting visitors.`
        : z.kind === 'arena_district'
        ? `${z.neighborhoodName} opened! New arena & entertainment district now hosts major events.`
        : `${z.neighborhoodName} redevelopment completed! Passenger traffic ramps to full baseline over the next 90 days.`
    );
  }

  return messages;
}

export function renderRedevelopmentOverlay(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  zoom: number
): void {
  const z = gameState.activeRedevelopment;
  if (!z) return;

  const px = z.x * TILE_SIZE;
  const py = z.y * TILE_SIZE;
  const pw = z.w * TILE_SIZE;
  const ph = z.h * TILE_SIZE;

  ctx.save();

  if (z.status === 'notice') {
    for (const p of z.roadPatches) {
      if (p.nextTier > 0) {
        const tx = p.x * TILE_SIZE;
        const ty = p.y * TILE_SIZE;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.lineWidth = Math.max(1.2, 2.2 / zoom);
        ctx.strokeRect(tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      }
    }

    ctx.fillStyle = 'rgba(249, 115, 22, 0.08)';
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = Math.max(2, 3.2 / zoom);
    ctx.setLineDash([10 / zoom, 6 / zoom]);
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);
  } else if (z.status === 'phase1') {
    ctx.fillStyle = 'rgba(249, 115, 22, 0.26)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = Math.max(2.2, 3.6 / zoom);
    ctx.strokeRect(px, py, pw, ph);
  } else if (z.status === 'phase2') {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = Math.max(1.8, 2.8 / zoom);
    ctx.setLineDash([8 / zoom, 5 / zoom]);
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);
  }

  if (zoom >= 0.28) {
    const label =
      z.status === 'notice'
        ? `CITY NOTICE · ${z.neighborhoodName.toUpperCase()} (${Math.max(0, z.phase1StartDay - gameState.day)}d)`
        : z.status === 'phase1'
        ? `PHASE 1 CLOSURE · ${z.neighborhoodName.toUpperCase()} (${Math.max(0, z.phase1EndDay - gameState.day)}d)`
        : `PHASE 2 MOVE-IN · ${z.neighborhoodName.toUpperCase()} (${Math.max(0, z.phase2EndDay - gameState.day)}d)`;
    const fontSize = Math.max(10, Math.round(11 / Math.max(0.45, zoom)));
    ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
    const metrics = ctx.measureText(label);
    const padX = Math.max(6, 8 / zoom);
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + 8 / Math.max(0.5, zoom);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(px, py - boxH - 2, boxW, boxH);
    ctx.strokeStyle = z.status === 'phase2' ? '#34d399' : '#f97316';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px, py - boxH - 2, boxW, boxH);
    ctx.fillStyle = z.status === 'phase2' ? '#6ee7b7' : '#fdba74';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + padX, py - boxH / 2 - 2);
  }

  ctx.restore();
}
