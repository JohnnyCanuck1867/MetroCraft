import React from 'react';
import { DistrictScaleMode } from '../../types/game';
import { ENGRAVED_ON_SILVER_STYLE } from './consoleTokens';

interface WardRockerSwitchProps {
  value: DistrictScaleMode;
  onChange: (next: DistrictScaleMode) => void;
  /** True when Urban Evolution is Dormant — locks rocker flat and unlit. */
  dormant?: boolean;
  /** True when launch lever is armed / launching. */
  disabled?: boolean;
}

const OPTIONS: { value: DistrictScaleMode; label: string; desc: string }[] = [
  { value: 'high', label: 'SM', desc: 'Small districts (~20k pop)' },
  { value: 'standard', label: 'MD', desc: 'Medium districts (~30k pop)' },
  { value: 'low', label: 'LG', desc: 'Large districts (~45k pop)' },
];

export const WardRockerSwitch: React.FC<WardRockerSwitchProps> = ({
  value,
  onChange,
  dormant = false,
  disabled = false,
}) => {
  const isLocked = dormant || disabled;
  const activeIdx = Math.max(
    0,
    OPTIONS.findIndex((o) => o.value === value)
  );
  // Left pressed (SM) = left edge flush, right end lifted; right pressed (LG) = right edge flush, left end lifted
  const visualIdx = dormant ? 1 : activeIdx;
  const tiltDeg = visualIdx === 0 ? -5.5 : visualIdx === 2 ? 5.5 : 0;
  const tiltOrigin =
    visualIdx === 0 ? 'left center' : visualIdx === 2 ? 'right center' : 'center center';

  // Concave saddle gradient: center dips in shadow, both ends curve upward;
  // the pressed end stops at neutral flush olive (no black cave) while the opposite lifted end catches bright overhead light
  const rockerBg = dormant
    ? 'linear-gradient(90deg, #4b5441 0%, #373f30 16%, #262c21 50%, #373f30 84%, #4b5441 100%)'
    : visualIdx === 0
    ? 'linear-gradient(90deg, #49543c 0%, #424d36 16%, #313a28 38%, #4e5a40 66%, #707e5b 88%, #8a9973 97%, #616d4e 100%)'
    : visualIdx === 2
    ? 'linear-gradient(90deg, #616d4e 0%, #8a9973 3%, #707e5b 12%, #4e5a40 34%, #313a28 62%, #424d36 84%, #49543c 100%)'
    : 'linear-gradient(90deg, #525d42 0%, #788663 6%, #596549 20%, #343d2a 50%, #596549 80%, #788663 94%, #525d42 100%)';

  // Flush hairline on pressed edge; crisp catchlight + raised shadow on opposite lifted edge
  const rockerShadow = dormant
    ? 'inset 2px 0 3px rgba(220,232,196,0.12), inset -2px 0 3px rgba(220,232,196,0.12), inset 0 1.5px 3px rgba(0,0,0,0.42), inset 0 -2px 3px rgba(0,0,0,0.48), 0 1px 2px rgba(0,0,0,0.55)'
    : visualIdx === 0
    ? 'inset 1.5px 0 0 rgba(215,226,192,0.18), inset -2px 0 2px rgba(242,249,224,0.52), inset -7px 0 10px -5px rgba(238,246,214,0.28), inset 0 1.5px 3px rgba(0,0,0,0.24), inset 0 -2.5px 4px rgba(0,0,0,0.38), 3px 2px 6px rgba(0,0,0,0.72)'
    : visualIdx === 2
    ? 'inset -1.5px 0 0 rgba(215,226,192,0.18), inset 2px 0 2px rgba(242,249,224,0.52), inset 7px 0 10px -5px rgba(238,246,214,0.28), inset 0 1.5px 3px rgba(0,0,0,0.24), inset 0 -2.5px 4px rgba(0,0,0,0.38), -3px 2px 6px rgba(0,0,0,0.72)'
    : 'inset 2px 0 2px rgba(238,247,216,0.36), inset -2px 0 2px rgba(238,247,216,0.36), inset 0 1.5px 3px rgba(0,0,0,0.28), inset 0 -2.5px 4px rgba(0,0,0,0.4), 0 2px 5px rgba(0,0,0,0.58)';

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (e.key === 'ArrowLeft' && activeIdx > 0) {
      e.preventDefault();
      onChange(OPTIONS[activeIdx - 1].value);
    } else if (e.key === 'ArrowRight' && activeIdx < OPTIONS.length - 1) {
      e.preventDefault();
      onChange(OPTIONS[activeIdx + 1].value);
    }
  };

  // Shift subtle center-trough shadow slightly toward the flush pressed side
  const troughX = visualIdx === 0 ? '38%' : visualIdx === 2 ? '62%' : '50%';

  return (
    <div className="min-w-0">
      <div
        id="mc-district-size-label"
        className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-950 mb-0.5 sm:mb-1 whitespace-nowrap"
        style={ENGRAVED_ON_SILVER_STYLE}
      >
        District Size
      </div>

      {/* Recessed Military-Olive Housing Bezel (48px tall to sit flush with Agency Name LCD) */}
      <div
        role="radiogroup"
        aria-labelledby="mc-district-size-label"
        aria-disabled={isLocked}
        onKeyDown={handleKeyDown}
        title={
          dormant
            ? 'Locked while Urban Evolution is Dormant'
            : 'Target ward/district population size'
        }
        className="relative h-[48px] w-full rounded-lg p-[2px] border border-[#32392c] shadow-[inset_0_1px_4px_rgba(0,0,0,0.82),inset_0_0_0_1px_rgba(255,255,255,0.08),0_1px_0_rgba(255,255,255,0.44)] flex items-stretch overflow-visible select-none"
        style={{
          background: 'linear-gradient(180deg, #1b2117 0%, #11160e 100%)',
          perspective: '560px',
        }}
      >
        {/* Inner continuous concave olive rocker body */}
        <div
          className="relative w-full h-full rounded-[5px] grid grid-cols-3 border border-[#1f2519] transition-all duration-150 ease-out motion-reduce:transition-none overflow-hidden"
          style={{
            background: rockerBg,
            boxShadow: rockerShadow,
            transform: `rotateY(${tiltDeg}deg)`,
            transformStyle: 'preserve-3d',
            transformOrigin: tiltOrigin,
          }}
        >
          {/* Concave center-dip shadow giving the illusion of ends curving up into Z-space */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-all duration-150 motion-reduce:transition-none"
            style={{
              background: `radial-gradient(ellipse 44% 92% at ${troughX} 52%, rgba(8,12,6,0.46) 0%, rgba(12,16,8,0.14) 58%, rgba(255,255,255,0) 100%)`,
            }}
          />

          {/* Sculpted olive end-wall thickness exposed only on the raised unpressed end */}
          {!dormant && visualIdx !== 1 && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 w-[4px] ${
                visualIdx === 0 ? 'right-0' : 'left-0'
              }`}
              style={{
                background:
                  visualIdx === 0
                    ? 'linear-gradient(90deg, rgba(242,249,224,0.34) 0%, rgba(62,72,49,0.92) 55%, rgba(28,34,21,0.98) 100%)'
                    : 'linear-gradient(270deg, rgba(242,249,224,0.34) 0%, rgba(62,72,49,0.92) 55%, rgba(28,34,21,0.98) 100%)',
              }}
            />
          )}

          {/* Top & bottom curved lip bevel catching overhead light higher at the left/right ends */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[5px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(235,244,214,0.32) 0%, rgba(225,236,204,0.12) 22%, rgba(0,0,0,0.2) 50%, rgba(225,236,204,0.12) 78%, rgba(235,244,214,0.32) 100%)',
            }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[5px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(18,22,14,0.44) 0%, rgba(12,16,9,0.18) 22%, rgba(0,0,0,0.36) 50%, rgba(12,16,9,0.18) 78%, rgba(18,22,14,0.44) 100%)',
            }}
          />

          {/* Subtle vertical olive mold grain */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-15"
            style={{
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, rgba(0,0,0,0.06) 1px, rgba(0,0,0,0.06) 2px)',
            }}
          />

          {OPTIONS.map((opt) => {
            const selected = opt.value === value;
            const lit = !dormant && selected;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${opt.label}: ${opt.desc}`}
                title={dormant ? 'Locked while Urban Evolution is Dormant' : opt.desc}
                disabled={isLocked}
                tabIndex={isLocked ? -1 : selected ? 0 : -1}
                onClick={() => {
                  if (!isLocked) onChange(opt.value);
                }}
                className={`relative z-10 flex items-center justify-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-amber-200/80 ${
                  isLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                {/* Tight internal amber bloom directly behind the backlit etched legend */}
                {lit && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(ellipse 68% 48% at 50% 50%, rgba(254, 240, 138, 0.36) 0%, rgba(245, 198, 92, 0.14) 52%, rgba(245, 198, 92, 0) 86%)',
                    }}
                  />
                )}

                <span
                  className="relative text-[11.5px] sm:text-[12px] font-extrabold tracking-wider leading-none transition-all duration-150 motion-reduce:transition-none"
                  style={
                    lit
                      ? {
                          color: '#fffbeb',
                          textShadow:
                            '0 0 8px rgba(254, 240, 138, 0.95), 0 0 3px rgba(255, 251, 235, 0.95), 0 1px 1px rgba(0,0,0,0.65)',
                        }
                      : {
                          color: dormant
                            ? 'rgba(218, 214, 198, 0.24)'
                            : 'rgba(232, 226, 204, 0.44)',
                          textShadow: '0 -1px 0 rgba(0,0,0,0.65)',
                        }
                  }
                >
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
