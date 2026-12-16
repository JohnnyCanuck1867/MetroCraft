/**
 * Procedural heavy mechanical rumble audio + synced mobile rail-joint haptics
 * for the LaunchTunnel transition (`Beta 1.13.7`).
 *
 * - Zero external audio assets (100% Web Audio API synthesis)
 * - Synced timestamps between Android `navigator.vibrate` axle pulses and audio rail-joint thuds
 * - Gesture-safe shared AudioContext primed inside `PushLever` pointer/keyboard events
 */

const PAN_UP_S = 0.75;
const RUSH_S = 1.75;
const WHITE_OUT_S = 0.8;
const TOTAL_AUDIO_S = PAN_UP_S + RUSH_S + WHITE_OUT_S; // 3.30s

// Accelerating bogie rail-joint timestamps (ms from lever RUN release) synced to tunnel camZ cubic curve
const RAIL_JOINT_OFFSETS_MS = [
  320, 680, 1000, 1280, 1525, 1740, 1930, 2100, 2255, 2395,
] as const;

interface ActiveAudioSession {
  id: number;
  ctx: AudioContext;
  masterGain: GainNode;
  stopTimers: number[];
  stopAt: (whenSec: number) => void;
  cleanup: () => void;
}

let sharedCtx: AudioContext | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;
let activeAudio: ActiveAudioSession | null = null;
let nextSessionId = 1;
let lastLaunchStartedAt = 0;

function getAudioConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function getSharedContext(): AudioContext | null {
  const Ctor = getAudioConstructor();
  if (!Ctor) return null;

  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
    sharedNoiseBuffer = null;
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function getBrownNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }

  // 1.5s loopable warm low-weighted mechanical/tunnel noise
  const length = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let lastOut = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.045 * white) / 1.045;
    data[i] = Math.max(-1, Math.min(1, lastOut * 3.1 + white * 0.22));
  }

  // Crossfade seam so looping produces zero clicks
  const fadeSamples = Math.min(512, Math.floor(length * 0.04));
  for (let i = 0; i < fadeSamples; i += 1) {
    const t = i / fadeSamples;
    data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
  }

  sharedNoiseBuffer = buffer;
  return buffer;
}

function buildLaunchHapticPattern(): number[] {
  // Start with the 35ms RUN lever detent lock pulse, followed by double-axle rail-joint clacks
  const pattern: number[] = [35];
  let cursorMs = 35;

  for (let i = 0; i < RAIL_JOINT_OFFSETS_MS.length; i += 1) {
    const jointMs = RAIL_JOINT_OFFSETS_MS[i];
    const gapBefore = Math.max(40, jointMs - cursorMs);
    const axle1Ms = Math.max(14, Math.round(24 - i * 1.0));
    const interAxleMs = Math.max(34, Math.round(74 - i * 3.5));
    const axle2Ms = Math.max(12, axle1Ms - 3);

    pattern.push(gapBefore, axle1Ms, interAxleMs, axle2Ms);
    cursorMs = jointMs + axle1Ms + interAxleMs + axle2Ms;
  }

  return pattern;
}

function triggerHaptics(reducedMotion: boolean): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (reducedMotion) {
      navigator.vibrate(35);
      return;
    }
    navigator.vibrate(buildLaunchHapticPattern());
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}

export function cancelLaunchTunnelHaptics(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // Ignore vibration errors
  }
}

/**
 * Call inside synchronous user gesture handlers (`pointerdown` / `keydown`) on PushLever
 * so iOS Safari and mobile Chrome unlock the shared Web Audio context before launch.
 */
export function primeLaunchTunnelAudio(): void {
  try {
    getSharedContext();
  } catch {
    // Ignore browser audio restrictions
  }
}

function startMechanicalRumbleAudio(): void {
  try {
    const ctx = getSharedContext();
    if (!ctx) return;

    // Stop any previous launch audio cleanly
    if (activeAudio) {
      const prev = activeAudio;
      activeAudio = null;
      prev.cleanup();
    }

    const sessionId = nextSessionId++;
    const now = ctx.currentTime + 0.015;
    const nodesToDisconnect: AudioNode[] = [];
    const scheduledSources: Array<OscillatorNode | AudioBufferSourceNode> = [];
    const stopTimers: number[] = [];

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, now);
    compressor.knee.setValueAtTime(14, now);
    compressor.ratio.setValueAtTime(4, now);
    compressor.attack.setValueAtTime(0.006, now);
    compressor.release.setValueAtTime(0.14, now);
    compressor.connect(ctx.destination);
    nodesToDisconnect.push(compressor);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.58, now + 0.24);
    masterGain.gain.setValueAtTime(0.58, now + PAN_UP_S + RUSH_S - 0.1);
    masterGain.gain.exponentialRampToValueAtTime(0.0008, now + TOTAL_AUDIO_S - 0.04);
    masterGain.connect(compressor);
    nodesToDisconnect.push(masterGain);

    // --- LAYER 1: HEAVY BOGIE / DRIVETRAIN RUMBLE ---
    const drivetrainLP = ctx.createBiquadFilter();
    drivetrainLP.type = 'lowpass';
    drivetrainLP.Q.setValueAtTime(2.3, now);
    drivetrainLP.frequency.setValueAtTime(125, now);
    drivetrainLP.frequency.exponentialRampToValueAtTime(210, now + PAN_UP_S);
    drivetrainLP.frequency.exponentialRampToValueAtTime(420, now + PAN_UP_S + RUSH_S);
    drivetrainLP.frequency.exponentialRampToValueAtTime(215, now + TOTAL_AUDIO_S);

    const drivetrainGain = ctx.createGain();
    drivetrainGain.gain.setValueAtTime(0.001, now);
    drivetrainGain.gain.linearRampToValueAtTime(0.24, now + PAN_UP_S);
    drivetrainGain.gain.linearRampToValueAtTime(0.42, now + PAN_UP_S + RUSH_S * 0.88);
    drivetrainGain.gain.exponentialRampToValueAtTime(0.001, now + TOTAL_AUDIO_S - 0.05);

    drivetrainLP.connect(drivetrainGain);
    drivetrainGain.connect(masterGain);
    nodesToDisconnect.push(drivetrainLP, drivetrainGain);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.setValueAtTime(34, now);
    oscSub.frequency.exponentialRampToValueAtTime(48, now + PAN_UP_S);
    oscSub.frequency.exponentialRampToValueAtTime(86, now + PAN_UP_S + RUSH_S);
    oscSub.frequency.linearRampToValueAtTime(74, now + TOTAL_AUDIO_S);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.65, now);
    oscSub.connect(subGain);
    subGain.connect(drivetrainLP);

    const oscGrowl = ctx.createOscillator();
    oscGrowl.type = 'sawtooth';
    oscGrowl.frequency.setValueAtTime(50, now);
    oscGrowl.frequency.exponentialRampToValueAtTime(72, now + PAN_UP_S);
    oscGrowl.frequency.exponentialRampToValueAtTime(132, now + PAN_UP_S + RUSH_S);
    oscGrowl.frequency.linearRampToValueAtTime(114, now + TOTAL_AUDIO_S);
    const growlGain = ctx.createGain();
    growlGain.gain.setValueAtTime(0.26, now);
    oscGrowl.connect(growlGain);
    growlGain.connect(drivetrainLP);

    const oscGear = ctx.createOscillator();
    oscGear.type = 'triangle';
    oscGear.frequency.setValueAtTime(74, now);
    oscGear.frequency.exponentialRampToValueAtTime(110, now + PAN_UP_S);
    oscGear.frequency.exponentialRampToValueAtTime(196, now + PAN_UP_S + RUSH_S);
    oscGear.frequency.linearRampToValueAtTime(168, now + TOTAL_AUDIO_S);
    const gearGain = ctx.createGain();
    gearGain.gain.setValueAtTime(0.18, now);
    oscGear.connect(gearGain);
    gearGain.connect(drivetrainLP);

    // Subtle mechanical wheel chug LFO modulating drivetrain low-pass cutoff
    const chugLfo = ctx.createOscillator();
    chugLfo.type = 'sine';
    chugLfo.frequency.setValueAtTime(7.5, now);
    chugLfo.frequency.linearRampToValueAtTime(22, now + PAN_UP_S + RUSH_S);
    const chugDepth = ctx.createGain();
    chugDepth.gain.setValueAtTime(28, now);
    chugLfo.connect(chugDepth);
    chugDepth.connect(drivetrainLP.frequency);

    nodesToDisconnect.push(subGain, growlGain, gearGain, chugDepth);
    scheduledSources.push(oscSub, oscGrowl, oscGear, chugLfo);

    // --- LAYER 2: TUNNEL BORE WIND & CONCRETE ROAR ---
    const noiseBuffer = getBrownNoiseBuffer(ctx);
    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;

    const windLowFilter = ctx.createBiquadFilter();
    windLowFilter.type = 'lowpass';
    windLowFilter.Q.setValueAtTime(0.9, now);
    windLowFilter.frequency.setValueAtTime(165, now);
    windLowFilter.frequency.exponentialRampToValueAtTime(520, now + PAN_UP_S + RUSH_S);
    windLowFilter.frequency.exponentialRampToValueAtTime(280, now + TOTAL_AUDIO_S);

    const windLowGain = ctx.createGain();
    windLowGain.gain.setValueAtTime(0.001, now);
    windLowGain.gain.linearRampToValueAtTime(0.28, now + PAN_UP_S);
    windLowGain.gain.linearRampToValueAtTime(0.46, now + PAN_UP_S + RUSH_S * 0.92);
    windLowGain.gain.exponentialRampToValueAtTime(0.001, now + TOTAL_AUDIO_S - 0.04);

    const windCavityFilter = ctx.createBiquadFilter();
    windCavityFilter.type = 'bandpass';
    windCavityFilter.Q.setValueAtTime(1.6, now);
    windCavityFilter.frequency.setValueAtTime(240, now);
    windCavityFilter.frequency.exponentialRampToValueAtTime(580, now + PAN_UP_S + RUSH_S);
    windCavityFilter.frequency.exponentialRampToValueAtTime(340, now + TOTAL_AUDIO_S);

    const windCavityGain = ctx.createGain();
    windCavityGain.gain.setValueAtTime(0.001, now);
    windCavityGain.gain.linearRampToValueAtTime(0.14, now + PAN_UP_S);
    windCavityGain.gain.linearRampToValueAtTime(0.27, now + PAN_UP_S + RUSH_S * 0.9);
    windCavityGain.gain.exponentialRampToValueAtTime(0.001, now + TOTAL_AUDIO_S - 0.08);

    windSource.connect(windLowFilter);
    windLowFilter.connect(windLowGain);
    windLowGain.connect(masterGain);

    windSource.connect(windCavityFilter);
    windCavityFilter.connect(windCavityGain);
    windCavityGain.connect(masterGain);

    nodesToDisconnect.push(windLowFilter, windLowGain, windCavityFilter, windCavityGain);
    scheduledSources.push(windSource);

    // --- LAYER 3: SYNCED RAIL-JOINT DOUBLE-AXLE CLACKS ---
    const scheduleAxleThud = (startSec: number, idx: number, isSecondAxle: boolean) => {
      const thudOsc = ctx.createOscillator();
      thudOsc.type = 'triangle';
      const startFreq = (isSecondAxle ? 116 : 132) + Math.min(24, idx * 2);
      thudOsc.frequency.setValueAtTime(startFreq, startSec);
      thudOsc.frequency.exponentialRampToValueAtTime(42, startSec + 0.052);

      const thudGain = ctx.createGain();
      const peak = isSecondAxle ? 0.22 : 0.27;
      thudGain.gain.setValueAtTime(0.0008, startSec);
      thudGain.gain.linearRampToValueAtTime(peak, startSec + 0.005);
      thudGain.gain.exponentialRampToValueAtTime(0.0008, startSec + 0.062);

      thudOsc.connect(thudGain);
      thudGain.connect(masterGain);

      // Brief metallic flange transient
      const clackBurst = ctx.createBufferSource();
      clackBurst.buffer = noiseBuffer;
      const clackFilter = ctx.createBiquadFilter();
      clackFilter.type = 'bandpass';
      clackFilter.frequency.setValueAtTime(isSecondAxle ? 310 : 360, startSec);
      clackFilter.Q.setValueAtTime(2.0, startSec);

      const clackGain = ctx.createGain();
      clackGain.gain.setValueAtTime(0.0008, startSec);
      clackGain.gain.linearRampToValueAtTime(isSecondAxle ? 0.14 : 0.18, startSec + 0.003);
      clackGain.gain.exponentialRampToValueAtTime(0.0008, startSec + 0.036);

      clackBurst.connect(clackFilter);
      clackFilter.connect(clackGain);
      clackGain.connect(masterGain);

      thudOsc.start(startSec);
      thudOsc.stop(startSec + 0.07);
      clackBurst.start(startSec, (idx * 0.13) % 0.8, 0.045);

      nodesToDisconnect.push(thudGain, clackFilter, clackGain);
      scheduledSources.push(thudOsc, clackBurst);
    };

    for (let i = 0; i < RAIL_JOINT_OFFSETS_MS.length; i += 1) {
      const jointSec = now + RAIL_JOINT_OFFSETS_MS[i] / 1000;
      const axle1DurMs = Math.max(14, Math.round(24 - i * 1.0));
      const interAxleMs = Math.max(34, Math.round(74 - i * 3.5));
      const secondAxleSec = jointSec + (axle1DurMs + interAxleMs) / 1000;
      scheduleAxleThud(jointSec, i, false);
      scheduleAxleThud(secondAxleSec, i, true);
    }

    // Start continuous sources
    const stopSec = now + TOTAL_AUDIO_S + 0.06;
    oscSub.start(now);
    oscGrowl.start(now);
    oscGear.start(now);
    chugLfo.start(now);
    windSource.start(now);

    oscSub.stop(stopSec);
    oscGrowl.stop(stopSec);
    oscGear.stop(stopSec);
    chugLfo.stop(stopSec);
    windSource.stop(stopSec);

    const cleanup = () => {
      for (const id of stopTimers) {
        window.clearTimeout(id);
      }
      stopTimers.length = 0;

      for (const src of scheduledSources) {
        try {
          src.stop();
        } catch {
          // Already stopped
        }
        try {
          src.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }
      for (const node of nodesToDisconnect) {
        try {
          node.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }
      if (activeAudio?.id === sessionId) {
        activeAudio = null;
      }
    };

    const stopAt = (fadeDurationSec: number) => {
      const t = ctx.currentTime;
      try {
        masterGain.gain.cancelScheduledValues(t);
        const currentVal = Math.max(0.0008, masterGain.gain.value || 0.0008);
        masterGain.gain.setValueAtTime(currentVal, t);
        masterGain.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.03, fadeDurationSec));
      } catch {
        // Ignore ramp failures
      }
      const timerId = window.setTimeout(cleanup, Math.ceil(fadeDurationSec * 1000) + 45);
      stopTimers.push(timerId);
    };

    const autoCleanupTimer = window.setTimeout(cleanup, Math.ceil((TOTAL_AUDIO_S + 0.15) * 1000));
    stopTimers.push(autoCleanupTimer);

    activeAudio = {
      id: sessionId,
      ctx,
      masterGain,
      stopTimers,
      stopAt,
      cleanup,
    };
  } catch {
    // Never let audio synthesis errors block city launch
  }
}

/**
 * Fires synced rail-joint mobile haptics and heavy mechanical tunnel rumble audio.
 * Safe to call synchronously from `PushLever` RUN release AND as a fallback from `LaunchTunnel` mount.
 */
export function startLaunchTunnelFeedback(options?: { reducedMotion?: boolean }): void {
  const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Deduplicate when PushLever triggerRun() fires right before LaunchTunnel mounts
  if (nowPerf - lastLaunchStartedAt < 450) {
    return;
  }
  lastLaunchStartedAt = nowPerf;

  const reducedMotion = Boolean(options?.reducedMotion);
  triggerHaptics(reducedMotion);
  if (!reducedMotion) {
    startMechanicalRumbleAudio();
  }
}

/**
 * Cancels remaining mobile vibration pulses and smoothly fades out tunnel audio
 * (e.g., on tap/key skip into white-out or when the transition completes/unmounts).
 */
export function stopLaunchTunnelFeedback(fadeMs = 170): void {
  cancelLaunchTunnelHaptics();
  lastLaunchStartedAt = 0;

  if (activeAudio) {
    const session = activeAudio;
    activeAudio = null;
    session.stopAt(Math.max(0.03, fadeMs / 1000));
  }
}
