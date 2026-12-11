import { DEFAULT_ROUTE_COLORS, GRID_H, GRID_W, GameState, SysMapFilter } from '../../types/game';
import { drawRouteShield } from './renderUtils';
import { simplifyGridPath, traceQuadraticSmoothPolyline } from '../regionalCurve';

export function renderSystemMapCanvas(
  canvas: HTMLCanvasElement,
  gameState: GameState,
  sysMapFilter: SysMapFilter
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = Math.max(600, canvas.clientWidth * 2);
  canvas.height = 720;

  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(0, h * 0.84, w, h * 0.16);

  const mapX = (tx: number) => 40 + (tx / (GRID_W - 1)) * (w - 80);
  const mapY = (ty: number) => 40 + (ty / (GRID_H - 1)) * (h - 80);

  const regLines = gameState.regionalLines?.length
    ? gameState.regionalLines
    : [{ id: 'main', name: 'Regional', topology: 'edge-to-edge' as const, path: gameState.regionalPath, stations: gameState.regionalStations }];

  const showRegional =
    sysMapFilter === 'all' || sysMapFilter === 'day' || sysMapFilter === 'rapid';
  if (showRegional) {
    for (const rl of regLines) {
      if (rl.path.length > 1) {
        const pinned = new Set(rl.stations.map((s) => `${s.x},${s.y}`));
        const simplified = simplifyGridPath(rl.path, pinned, 1.35);
        const pts = simplified.map((pt) => ({ x: mapX(pt.x), y: mapY(pt.y) }));
        ctx.save();
        ctx.strokeStyle =
          gameState.settings?.defaultRouteColors?.regionalRail ||
          DEFAULT_ROUTE_COLORS.regionalRail;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([12, 8]);
        traceQuadraticSmoothPolyline(ctx, pts, 32);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  const filteredRoutes = gameState.routes.filter((r) => {
    if (r.isBlueprint) return false;
    if (sysMapFilter === 'day') return r.serviceType !== 'Night';
    if (sysMapFilter === 'express') return r.serviceType === 'Express';
    if (sysMapFilter === 'night') return r.serviceType === 'Night';
    if (sysMapFilter === 'streetcar') return r.mode === 'streetcar';
    if (sysMapFilter === 'rapid') return r.mode === 'subway' || r.mode === 'lrt';
    return true;
  });

  const sysShields: { x: number; y: number }[] = [];
  filteredRoutes.forEach((route, idx) => {
    if (!route.path || route.path.length < 2) return;
    const offset = ((idx % 5) - 2) * 5;
    ctx.strokeStyle = route.color;
    ctx.lineWidth = route.mode === 'subway' ? 9 : route.mode === 'lrt' ? 7 : 4.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    route.path.forEach((pt, i) => {
      const sx = mapX(pt.x) + offset;
      const sy = mapY(pt.y) + offset;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    const shieldLabel = `${route.num}${route.branchLetter || ''}`;
    const sampleFracs = route.path.length > 36 ? [0.28, 0.72] : [0.5];
    for (const frac of sampleFracs) {
      const pIdx = Math.min(route.path.length - 1, Math.max(0, Math.floor(route.path.length * frac)));
      const pt = route.path[pIdx];
      const sx = mapX(pt.x) + offset;
      const sy = mapY(pt.y) + offset;
      if (sysShields.some((s) => Math.hypot(s.x - sx, s.y - sy) < 42)) continue;
      sysShields.push({ x: sx, y: sy });
      drawRouteShield(ctx, sx, sy, shieldLabel, route.color, 1.45);
    }
  });

  for (const st of gameState.stations) {
    if (st.isBlueprint || st.constructionState === 'draft' || st.constructionState === 'under_construction') continue;
    const sx = mapX(st.x);
    const sy = mapY(st.y);
    const isHub = st.tiers.length > 1 || st.isUnion;

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = isHub ? 4.5 : 3;
    ctx.beginPath();
    ctx.arc(sx, sy, isHub ? 12 : 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = isHub ? 'bold 18px sans-serif' : '600 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(st.name, sx + 14, sy + 5);
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 22px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${gameState.agencyName.toUpperCase()} — SYSTEM MAP`, 28, 34);
}
