/**
 * Pure, deterministic 1990s low-resolution pseudo-3D subway tunnel renderer (Brief #4 V1).
 *
 * - Zero React or engine/ imports
 * - Zero Math.random() calls (same progress + dims always draws identical pixels)
 * - Zero per-frame allocations (reuses per-context ImageData buffer)
 * - True 3D perspective on floor (running rails, distinct sleepers, protected third rail)
 *   AND walls (converging soot-brick courses, concrete vault, blue steel arch ribs)
 * - Low adjacent-ring luminance contrast (<= 15%) fading to motion streaks before a >=0.8s daylight white-out
 */

export interface TunnelRenderOptions {
  /** Scale multiplier on architectural contrast (default 1, automatically attenuated as speed rises) */
  contrastScale?: number;
  /** Optional caller-owned ImageData buffer matching ctx.canvas.width x ctx.canvas.height */
  imageDataBuffer?: ImageData;
}

export const TUNNEL_INTERNAL_HEIGHT = 120;

/**
 * 16-colour hybrid tunnel palette:
 * soot-muted lower brickwork + poured concrete vault + blue steel arch ribs + running rails + protected 3rd rail
 */
export const TUNNEL_PALETTE = [
  '#080c12', // 0: deep bore shadow / mouth
  '#101722', // 1: solid dark ballast
  '#2e2926', // 2: distinct weathered timber/concrete sleepers
  '#2d1e1b', // 3: soot-brick far / mortar shadow
  '#3d2823', // 4: soot-brick mid
  '#4f342d', // 5: soot-brick near
  '#27303c', // 6: poured concrete far
  '#34404f', // 7: poured concrete mid
  '#425062', // 8: poured concrete near
  '#1f3047', // 9: blue steel arch rib far
  '#2b4260', // 10: blue steel arch rib mid
  '#38557a', // 11: blue steel arch rib near
  '#5e7189', // 12: steel running rail base / exposed 3rd rail steel
  '#8a9bb0', // 13: rail head sheen / 3rd rail conductor inner glint
  '#7d6a2e', // 14: continuous muted dusty-ochre 3rd-rail safety protection board
  '#dce8f7', // 15: cool daylight exit glint
] as const;

const PALETTE_RGB: ReadonlyArray<readonly [number, number, number]> = TUNNEL_PALETTE.map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]);

// 4x4 ordered Bayer matrix (values 0..15) for deterministic 90s dithering
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
] as const;

const RING_SPACING = 1.25;
const RIB_FRACTION = 0.17;
const RUSH_END_PROGRESS = 0.686; // 1.75s rush / (1.75s rush + 0.80s white-out)

const contextBufferCache = new WeakMap<CanvasRenderingContext2D, ImageData>();

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export function computeTunnelResolution(
  viewportW: number,
  viewportH: number,
  targetHeight = TUNNEL_INTERNAL_HEIGHT
): { width: number; height: number } {
  const height = Math.max(80, Math.round(targetHeight));
  const aspect = viewportW > 0 && viewportH > 0 ? viewportW / viewportH : 16 / 9;
  const width = Math.max(64, Math.min(360, Math.round(height * aspect)));
  return { width, height };
}

function getReusableImageData(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  provided?: ImageData
): ImageData {
  if (provided && provided.width === w && provided.height === h) {
    return provided;
  }
  const cached = contextBufferCache.get(ctx);
  if (cached && cached.width === w && cached.height === h) {
    return cached;
  }
  const created = ctx.createImageData(w, h);
  contextBufferCache.set(ctx, created);
  return created;
}

/**
 * Deterministic single-frame tunnel renderer.
 * @param ctx 2D context of a low-res canvas (recommended height ~120 px, CSS image-rendering: pixelated)
 * @param progress Normalized progress [0..1] covering rush (0..0.673) and radial daylight white-out (0.673..1.0)
 */
export function renderTunnelFrame(
  ctx: CanvasRenderingContext2D,
  progress: number,
  options?: TunnelRenderOptions
): void {
  const w = ctx.canvas.width | 0;
  const h = ctx.canvas.height | 0;
  if (w <= 0 || h <= 0) return;

  ctx.imageSmoothingEnabled = false;
  const p = clamp01(progress);

  // Full pure white finish once white-out completes
  if (p >= 0.999) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  const img = getReusableImageData(ctx, w, h, options?.imageDataBuffer);
  const data = img.data;

  // Ease-in acceleration along tunnel
  const rushT = clamp01(p / RUSH_END_PROGRESS);
  const camZ = 1.6 * rushT + 14.5 * rushT * rushT * rushT;

  // Photosensitivity safeguard: ring/mortar contrast softens smoothly as speed climbs
  const userContrast = options?.contrastScale ?? 1;
  const speedFade = (1 - smoothstep(0.28, 0.74, p) * 0.88) * clamp01(userContrast);
  const brickDetailFade = (1 - smoothstep(0.32, 0.72, p)) * clamp01(userContrast);

  // White-out phase (slow ease-in daylight flood from vanishing point over final ~0.8s)
  const whiteRaw = p <= RUSH_END_PROGRESS ? 0 : (p - RUSH_END_PROGRESS) / (1 - RUSH_END_PROGRESS);
  const whiteGrow = whiteRaw * whiteRaw;

  const vpX = w * 0.5;
  const vpY = h * 0.44;
  // Fit walls cleanly inside portrait phone width while keeping natural horseshoe ratio on landscape
  const rxScale = Math.min(w * 0.52, h * 0.62);
  const ryScale = h * 0.54;
  const floorSlopeRatio = 0.82;

  for (let y = 0; y < h; y++) {
    const ny = (y - vpY) / ryScale;
    const isBelowVp = ny > 0;
    const dFloor = isBelowVp ? ny / floorSlopeRatio : 0;
    const ay = isBelowVp ? 0 : -ny;
    const bayerRow = (y & 3) * 4;

    // Perspective minimum screen-pixel half-width so distant rails stay crisp to bore mouth
    const minWorldHalfW = dFloor > 0.04 ? 0.52 / (dFloor * rxScale) : 0.5;

    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) << 2;
      const nx = (x - vpX) / rxScale;
      const ax = nx < 0 ? -nx : nx;

      // Cross-section metric: flat trackbed floor, vertical lower brick walls, arched concrete vault
      const dArch = Math.hypot(ax * 0.92, (ay + 0.08) * 0.96);
      const isFloor = isBelowVp && dFloor >= ax;
      const rho = isFloor ? (dFloor > ax ? dFloor : ax) : dArch > ax ? dArch : ax;

      const bayer = (BAYER_4X4[bayerRow + (x & 3)] + 0.5) / 16;

      // Perspective depth from screen radius rho
      const safeRho = rho < 0.02 ? 0.02 : rho;
      const zRel = 1.0 / safeRho;
      const zWorld = camZ + zRel;

      // Smooth distant daylight spot at the vanishing mouth (grows during white-out)
      const mouthDist = Math.hypot(nx * 0.9, ny * 0.92);
      const baseMouthGlow = clamp01(1 - mouthDist / 0.16) * (0.22 + 0.42 * rushT);

      let palIdx = 0;

      if (rho < 0.08 && whiteRaw < 0.05) {
        palIdx = 0;
      } else {
        const ringSlot = Math.floor(zWorld / RING_SPACING);
        const ringFrac = zWorld / RING_SPACING - ringSlot;
        const depthBand = rho > 0.54 ? 2 : rho > 0.27 ? 1 : 0; // 0: far, 1: mid, 2: near

        if (isFloor) {
          // Perspective floor coordinate: xWorld in [-1..+1] across tunnel width at current depth
          const safeFloor = dFloor > 0.04 ? dFloor : 0.04;
          const xWorld = nx / safeFloor;
          const axWorld = xWorld < 0 ? -xWorld : xWorld;

          const runningRailWorldX = 0.32;
          const railDist = Math.abs(axWorld - runningRailWorldX);
          const railHalfW = Math.max(0.044, minWorldHalfW);

          // Third rail seated right next to right running rail on extended ties:
          // inner steel conductor (0.445..0.495) visibly exposed under outer/top dusty-yellow cover board (0.495..0.560)
          const thirdInnerMin = 0.445;
          const thirdMidSplit = 0.495;
          const thirdOuterMax = Math.max(0.56, thirdMidSplit + minWorldHalfW * 1.1);
          const inThirdSteel = xWorld >= thirdInnerMin && xWorld < thirdMidSplit;
          const inThirdBoard = xWorld >= thirdMidSplit && xWorld <= thirdOuterMax;

          // Distinct sleepers / ties extending across running rails and supporting the right third rail
          const tieFreq = RING_SPACING * 0.36;
          const tiePhase = zWorld / tieFreq - Math.floor(zWorld / tieFreq);
          const onTie =
            tiePhase < 0.34 &&
            xWorld >= -0.48 &&
            xWorld <= 0.62 &&
            dFloor > 0.14 &&
            speedFade > 0.2;

          if (railDist < railHalfW && dFloor > 0.1) {
            // Twin converging running rails (bright inner/top head sheen)
            palIdx = railDist < railHalfW * 0.48 && dFloor > 0.18 ? 13 : 12;
          } else if (inThirdSteel && dFloor > 0.12) {
            // Exposed steel third rail clearly visible beneath/beside the protection board
            palIdx = xWorld < thirdInnerMin + 0.024 && dFloor > 0.2 ? 13 : 12;
          } else if (inThirdBoard && dFloor > 0.12) {
            // Continuous muted dusty-ochre protection board capping top/outer side of third rail
            palIdx = 14;
          } else if (onTie) {
            palIdx = 2;
          } else {
            // Solid low-noise dark ballast darkening subtly toward wall gutters
            palIdx = axWorld > 0.76 ? 0 : 1;
          }
        } else {
          // Walls & Vault: Blue steel arch ribs, converging lower soot-brickwork, upper poured concrete
          const onRib = ringFrac < RIB_FRACTION && rho > 0.12 && speedFade > 0.14;
          const safeAx = ax > 0.08 ? ax : 0.08;
          // True wall-space height yWall = ny / ax so brick courses & top edge converge into vanishing point
          const yWall = ny / safeAx;
          const isLowerBrick = yWall > 0.06;

          if (onRib) {
            const ribLevel = speedFade < 0.35 ? 1 : depthBand;
            palIdx = 9 + ribLevel; // 9, 10, 11
          } else if (isLowerBrick) {
            // Perspective-converging soot-brick courses along lower walls
            let brickShade = depthBand;
            if (brickDetailFade > 0.16 && rho > 0.17) {
              const courseFloat = (yWall - 0.06) * 11.5;
              const courseRow = Math.floor(courseFloat);
              const courseFrac = courseFloat - courseRow;
              const brickZ = zWorld * 1.8 + (courseRow & 1) * 0.5;
              const brickJoint = brickZ - Math.floor(brickZ);
              const isMortar = courseFrac < 0.17 || brickJoint < 0.13;
              if (isMortar && brickShade > 0) {
                brickShade -= 1;
              }
            } else if (speedFade < 0.4) {
              brickShade = 1;
            }
            palIdx = 3 + brickShade; // 3, 4, 5
          } else {
            // Upper poured concrete vault with gentle dithered formwork bands
            let concBand = depthBand;
            if (speedFade > 0.28 && rho > 0.16) {
              const isSeam = ringFrac > 0.54 && ringFrac < 0.61;
              if (isSeam && concBand > 0) concBand -= 1;
            } else if (speedFade < 0.35) {
              concBand = 1;
            }
            palIdx = 6 + concBand; // 6, 7, 8
          }
        }
      }

      const [baseR, baseG, baseB] = PALETTE_RGB[palIdx];

      // Subtle distant portal daylight + smooth radial Phase C white-out
      let glowFactor = baseMouthGlow;
      if (whiteGrow > 0) {
        const bloomRadius = 0.14 + whiteGrow * 1.95;
        const radialMask = clamp01(1 - mouthDist / bloomRadius);
        const radialEase = radialMask * radialMask * (3 - 2 * radialMask);
        const edgeBoost = clamp01(whiteGrow * 1.25 - 0.25);
        glowFactor = Math.max(glowFactor, radialEase, edgeBoost);
      }

      let outR = baseR;
      let outG = baseG;
      let outB = baseB;

      if (glowFactor >= 0.97) {
        outR = 255;
        outG = 255;
        outB = 255;
      } else if (glowFactor > 0.04) {
        const stepped = Math.floor(glowFactor * 5 + (bayer - 0.5) * 0.65) / 5;
        const t = clamp01(stepped);
        const targetR = t > 0.72 ? 255 : 220;
        const targetG = t > 0.72 ? 255 : 232;
        const targetB = t > 0.72 ? 255 : 247;
        outR = Math.round(baseR + (targetR - baseR) * t);
        outG = Math.round(baseG + (targetG - baseG) * t);
        outB = Math.round(baseB + (targetB - baseB) * t);
      }

      data[idx] = outR;
      data[idx + 1] = outG;
      data[idx + 2] = outB;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
}
