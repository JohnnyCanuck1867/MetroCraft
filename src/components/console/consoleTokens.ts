export const CONSOLE_TOKENS = {
  titleNavy: 'var(--mc-title-navy)',
  monogramNavy: 'var(--mc-monogram-navy)',
  gunmetal: {
    top: 'var(--mc-gunmetal-top)',
    mid: 'var(--mc-gunmetal-mid)',
    bottom: 'var(--mc-gunmetal-bottom)',
    bevel: 'var(--mc-gunmetal-bevel)',
    text: 'var(--mc-gunmetal-text)',
  },
  pill: {
    top: 'var(--mc-metal-pill-top)',
    bottom: 'var(--mc-metal-pill-bottom)',
    text: 'var(--mc-metal-pill-text)',
    creamTop: 'var(--mc-cream-pill-top)',
    creamBottom: 'var(--mc-cream-pill-bottom)',
    creamHalo: 'var(--mc-cream-halo)',
  },
  rubberKey: {
    top: 'var(--mc-teal-key-top)',
    bottom: 'var(--mc-teal-key-bottom)',
    pressed: 'var(--mc-teal-key-pressed)',
    rim: 'var(--mc-teal-key-rim)',
    legendDim: 'var(--mc-teal-legend-dim)',
    legendLit: 'var(--mc-cream-white)',
  },
  lcd: {
    bg: 'var(--mc-lcd-bg)',
    bgFocus: 'var(--mc-lcd-bg-focus)',
    text: 'var(--mc-lcd-text)',
    placeholder: 'var(--mc-lcd-placeholder)',
    focusGlow: 'var(--mc-lcd-focus-glow)',
  },
  switches: {
    frostLitTop: 'var(--mc-frost-lit-top)',
    frostLitBottom: 'var(--mc-frost-lit-bottom)',
    frostLitText: 'var(--mc-frost-lit-text)',
    frostDimTop: 'var(--mc-frost-dim-top)',
    frostDimBottom: 'var(--mc-frost-dim-bottom)',
    frostDimText: 'var(--mc-frost-dim-text)',
    sandboxLitTop: 'var(--mc-sandbox-lit-top)',
    sandboxLitBottom: 'var(--mc-sandbox-lit-bottom)',
    sandboxLitText: 'var(--mc-sandbox-lit-text)',
    sandboxDimTop: 'var(--mc-sandbox-dim-top)',
    sandboxDimBottom: 'var(--mc-sandbox-dim-bottom)',
    sandboxDimText: 'var(--mc-sandbox-dim-text)',
  },
  signals: {
    amberWarn: 'var(--mc-amber-warn)',
    amberText: 'var(--mc-amber-text)',
    redText: 'var(--mc-red-text)',
    leverHold: 'var(--mc-lever-hold)',
    leverReady: 'var(--mc-lever-ready)',
    leverRun: 'var(--mc-lever-run)',
  },
} as const;

export const GUNMETAL_PLATE_BG =
  'repeating-linear-gradient(180deg, rgba(255,255,255,0.024) 0px, rgba(255,255,255,0.024) 1px, rgba(0,0,0,0.04) 1px, rgba(0,0,0,0.04) 3px), linear-gradient(160deg, var(--mc-gunmetal-top) 0%, var(--mc-gunmetal-mid) 52%, var(--mc-gunmetal-bottom) 100%)';

export const SILVER_PLATE_BG =
  'repeating-linear-gradient(180deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 1px, rgba(0,0,0,0.025) 1px, rgba(0,0,0,0.025) 3px), linear-gradient(160deg, var(--mc-hud-silver-top) 0%, var(--mc-hud-silver-mid) 52%, var(--mc-hud-silver-bottom) 100%)';

export const ENGRAVED_ON_SILVER_STYLE = {
  color: 'var(--mc-metal-pill-text)',
  textShadow: '0 1px 0 rgba(255, 255, 255, 0.44)',
} as const;

export const ENGRAVED_ON_GUNMETAL_STYLE = {
  color: 'var(--mc-gunmetal-text)',
  textShadow: '0 -1px 0 rgba(0, 0, 0, 0.78), 0 1px 0 rgba(255, 255, 255, 0.09)',
} as const;

export const FROST_LIT_BG =
  'linear-gradient(180deg, var(--mc-frost-lit-top) 0%, var(--mc-frost-lit-bottom) 100%)';

export const FROST_DIM_BG =
  'linear-gradient(180deg, var(--mc-frost-dim-top) 0%, var(--mc-frost-dim-bottom) 100%)';

export const CHERRY_LIT_BG =
  'linear-gradient(180deg, var(--mc-cherry-lit-top) 0%, var(--mc-cherry-lit-bottom) 100%)';

export const CHERRY_DIM_BG =
  'linear-gradient(180deg, var(--mc-cherry-dim-top) 0%, var(--mc-cherry-dim-bottom) 100%)';

export const EMERALD_LIT_BG =
  'linear-gradient(180deg, var(--mc-emerald-lit-top) 0%, var(--mc-emerald-lit-bottom) 100%)';

export const EMERALD_DIM_BG =
  'linear-gradient(180deg, var(--mc-emerald-dim-top) 0%, var(--mc-emerald-dim-bottom) 100%)';

export const SANDBOX_LIT_BG =
  'linear-gradient(180deg, var(--mc-sandbox-lit-top) 0%, var(--mc-sandbox-lit-bottom) 100%)';

export const DARK_KEY_BG =
  'linear-gradient(180deg, #272e38 0%, #1a2028 100%)';

