import React from 'react';
import { Dices } from 'lucide-react';
import type { SampleReceiptData } from './FareSampleReceipt';
import type { CustomFareIssue } from '../../../engine/fares/customFare';

/**
 * Iconic 1902 "Ideal" bowtie bent-wire paperclip.
 * Shows only the front-facing wire gripping over the paper edge, while subtle
 * top-edge clipping, contact shadows, and a pinch dimple convey tension from
 * the hidden back half of the clip.
 */
export const IdealPaperClipSvg: React.FC<{ className?: string; idSuffix?: string }> = ({
  className = 'w-11 h-9',
  idSuffix = 's',
}) => {
  const gradId = `ideal-clip-metal-${idSuffix}`;
  return (
    <svg
      viewBox="0 8 60 50"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="28%" stopColor="#94a3b8" />
          <stop offset="55%" stopColor="#e2e8f0" />
          <stop offset="82%" stopColor="#475569" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
      </defs>

      {/* Subtle crimp / back-half pressure dimple just below the gripped edge */}
      <ellipse cx="30" cy="14" rx="19" ry="4.5" fill="rgba(28,25,23,0.12)" />

      {/* Tight shadow cast underneath the front wire loop */}
      <g
        fill="none"
        stroke="rgba(20,18,16,0.34)"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(1.8 2.4)"
      >
        <path d="M12 10 L48 10" />
        <path d="M12 10 L45 48 C48 52 44 57 39 54 L26 41" />
        <path d="M48 10 L15 48 C12 52 16 57 21 54 L34 41" />
        <path d="M12 10 L16 28 C17 34 22 39 27 42" />
        <path d="M48 10 L44 28 C43 34 38 39 33 42" />
      </g>

      {/* Visible front chrome bowtie wire wrapping over top edge */}
      <g
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="3.0"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 10 L48 10" />
        <path d="M12 10 L45 48 C48 52 44 57 39 54 L26 41" />
        <path d="M48 10 L15 48 C12 52 16 57 21 54 L34 41" />
        <path d="M12 10 L16 28 C17 34 22 39 27 42" />
        <path d="M48 10 L44 28 C43 34 38 39 33 42" />
      </g>

      {/* Bright highlight glint along the front bend and crossed legs */}
      <g
        fill="none"
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="0.9"
        strokeLinecap="round"
      >
        <path d="M14 9.6 L46 9.6" />
        <path d="M15 14 L38 40" />
        <path d="M45 14 L22 40" />
      </g>
    </svg>
  );
};

const CardstockClipBand: React.FC = () => (
  <div
    className="relative w-full h-[26px] shrink-0 rounded-[2px] border border-stone-500/80 shadow-[0_3px_5px_rgba(28,25,23,0.16),inset_0_1px_0_rgba(255,255,255,0.55)]"
    style={{
      background: 'linear-gradient(180deg, #f1e9d8 0%, #e4d9c0 100%)',
    }}
    aria-hidden="true"
  >
    {/* Subtle bottom score line along the cardstock mounting strip */}
    <div className="absolute inset-x-2 bottom-[4px] border-b border-dashed border-stone-600/35" />
  </div>
);

interface ReceiptStackColumnProps {
  slips: SampleReceiptData[];
  onPullSlip: (slipIndex: number) => void;
  offsetStart: number;
  tiltDeg?: number;
}

const ReceiptStackColumn: React.FC<ReceiptStackColumnProps> = ({
  slips,
  onPullSlip,
  offsetStart,
  tiltDeg = 0,
}) => {
  if (slips.length === 0) {
    return (
      <div className="relative flex flex-col items-center">
        <div className="relative -mt-[2px] -mb-[22px] z-30">
          <IdealPaperClipSvg idSuffix={`e-${offsetStart}`} className="w-10 h-8" />
        </div>
        <div className="w-full min-h-[112px] mt-[30px] border border-dashed border-stone-400/70 rounded-[2px] flex items-center justify-center p-2 text-center bg-stone-900/[0.02]">
          <span className="text-[8.5px] italic text-stone-500 leading-tight">
            No receipts clipped
          </span>
        </div>
      </div>
    );
  }

  // Stepped stack: bottom slip peeks furthest down so each handwritten Sharpie label stays clickable
  const reversed = [...slips].map((s, idx) => ({ slip: s, globalIdx: offsetStart + idx }));
  return (
    <div
      className="relative flex flex-col items-center"
      style={{ transform: `rotate(${tiltDeg}deg)` }}
    >
      {/* Front-half Ideal paperclip clamping top edge of cardstock band and receipt stack */}
      <div className="relative -mt-[2px] -mb-[24px] z-30">
        <IdealPaperClipSvg idSuffix={`s-${offsetStart}`} className="w-10 h-8" />
      </div>

      <div className="relative w-full">
        {reversed.map(({ slip, globalIdx }, stackPos) => {
          const isTop = stackPos === 0;
          const microTilt = ((globalIdx * 17) % 5 - 2) * 0.45;
          return (
            <button
              key={`${slip.tabLabel}-${globalIdx}`}
              type="button"
              data-allow-view-click="true"
              onClick={() => onPullSlip(globalIdx)}
              style={{
                marginTop: isTop ? 0 : -14,
                zIndex: reversed.length - stackPos,
                transform: `rotate(${microTilt}deg)`,
              }}
              className="group relative w-full text-left rounded-b-[2px] border border-stone-400/80 shadow-[0_3px_5px_rgba(0,0,0,0.18)] cursor-pointer transition-transform hover:translate-y-0.5 active:translate-y-1 overflow-hidden"
            >
              <div
                className="w-full px-2 pt-3 pb-1.5 flex items-end justify-between gap-1"
                style={{
                  background: isTop
                    ? 'linear-gradient(180deg, #faf8f2 0%, #f1ede2 100%)'
                    : 'linear-gradient(180deg, #e9e4d7 0%, #f7f4ec 75%, #eeeae0 100%)',
                }}
              >
                {isTop && (
                  <div className="w-full space-y-[2px]">
                    <div className="flex items-baseline justify-between text-[6.5px] font-mono-num uppercase text-stone-500 border-b border-dashed border-stone-400/70 pb-[2px]">
                      <span className="truncate">{slip.modelLabel}</span>
                      <span>${slip.total.toFixed(2)}</span>
                    </div>
                    <div className="flex items-baseline justify-between pt-0.5">
                      <span className="font-handwriting text-[13.5px] leading-none font-bold text-[#23201e] tracking-[0.01em] drop-shadow-[0_0.4px_0_rgba(35,32,30,0.28)]">
                        {slip.tabLabel || 'Fare'}
                      </span>
                      <span className="font-mono-num text-[7.5px] font-bold text-stone-600">
                        Pull ↗
                      </span>
                    </div>
                  </div>
                )}
                {!isTop && (
                  <div className="w-full flex items-baseline justify-between pt-2">
                    <span className="font-handwriting text-[13px] leading-none font-bold text-[#23201e] tracking-[0.01em] drop-shadow-[0_0.4px_0_rgba(35,32,30,0.28)]">
                      {slip.tabLabel || 'Fare'}
                    </span>
                    <span className="font-mono-num text-[8px] font-bold text-stone-700">
                      ${slip.total.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
              {/* Tiny serrated thermal bottom edge */}
              <div
                className="h-[3px] w-full"
                style={{
                  backgroundImage:
                    'linear-gradient(135deg, transparent 33%, rgba(120,113,108,0.26) 33%, rgba(120,113,108,0.26) 66%, transparent 66%)',
                  backgroundSize: '6px 3px',
                }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface FareClippedReceiptPageProps {
  title: string;
  isActiveOrDraft: boolean;
  slips: SampleReceiptData[];
  dualClips?: boolean;
  onPullSlip: (slipIndex: number) => void;
  // Custom scheme name & validation props (only passed on Custom tab)
  schemeName?: string;
  originalSchemeName?: string;
  editMode?: boolean;
  onChangeSchemeName?: (name: string) => void;
  onRollSchemeName?: () => void;
  blockers?: CustomFareIssue[];
  warnings?: CustomFareIssue[];
  onApplyFix?: (fixKey: NonNullable<CustomFareIssue['fixKey']>) => void;
}

/**
 * Dedicated notebook receipt sheet using Ideal (1902) paperclips gripping
 * stepped thermal receipts labelled in thick charcoal Sharpie.
 */
export const FareClippedReceiptPage: React.FC<FareClippedReceiptPageProps> = ({
  title,
  isActiveOrDraft,
  slips,
  dualClips = false,
  onPullSlip,
  schemeName,
  originalSchemeName,
  editMode = false,
  onChangeSchemeName,
  onRollSchemeName,
  blockers = [],
  warnings = [],
  onApplyFix,
}) => {
  const showNameField = typeof onChangeSchemeName === 'function';
  const origClean = (originalSchemeName || '').trim();
  const currClean = (schemeName || '').trim();
  const nameDirty = editMode && currClean !== origClean;

  const leftSlips = dualClips ? slips.slice(0, 4) : slips;
  const rightSlips = dualClips ? slips.slice(4, 8) : [];

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
      <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
        <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
          {title}
        </h3>
      </div>

      {/* Compact Conflict / Warning Margin Note */}
      {(blockers.length > 0 || warnings.length > 0) && (
        <div className="shrink-0 space-y-1">
          {blockers.slice(0, 2).map((iss) => (
            <div
              key={iss.id}
              className="flex items-center justify-between gap-1.5 px-1.5 py-[3px] border border-[#b91c1c]/70 bg-red-50/75 rounded-[2px] text-[8.5px] text-[#7f1d1d] leading-tight"
            >
              <span className="min-w-0 truncate">! {iss.message}</span>
              {iss.fixKey && editMode && onApplyFix && (
                <button
                  type="button"
                  onClick={() => onApplyFix(iss.fixKey!)}
                  className="shrink-0 px-1.5 py-[1px] border border-[#b91c1c] bg-white text-[7.5px] font-extrabold uppercase text-[#b91c1c] rounded-[2px] cursor-pointer hover:bg-red-50"
                >
                  {iss.fixLabel || 'Fix'}
                </button>
              )}
            </div>
          ))}
          {blockers.length === 0 &&
            warnings.slice(0, 1).map((iss) => (
              <div
                key={iss.id}
                className="flex items-center justify-between gap-1.5 px-1.5 py-[3px] border border-amber-700/60 bg-amber-50/75 rounded-[2px] text-[8.5px] text-amber-950 leading-tight"
              >
                <span className="min-w-0 truncate">△ {iss.message}</span>
                {iss.fixKey && editMode && onApplyFix && (
                  <button
                    type="button"
                    onClick={() => onApplyFix(iss.fixKey!)}
                    className="shrink-0 px-1.5 py-[1px] border border-amber-800 bg-white text-[7.5px] font-extrabold uppercase text-amber-900 rounded-[2px] cursor-pointer hover:bg-amber-50"
                  >
                    {iss.fixLabel || 'Fix'}
                  </button>
                )}
              </div>
            ))}
        </div>
      )}

      {/* Clipped Stepped Receipt Area anchored to a cardstock mounting band */}
      <div className="relative flex-1 min-h-0 flex flex-col pt-1 overflow-y-auto pr-0.5">
        <CardstockClipBand />
        {!isActiveOrDraft ? (
          <div className="relative flex-1 min-h-0 flex flex-col items-center -mt-[26px]">
            {dualClips ? (
              <div className="w-full grid grid-cols-2 gap-2.5 px-1">
                <div className="flex justify-center -mt-[2px]">
                  <IdealPaperClipSvg idSuffix="empty-l" className="w-10 h-8" />
                </div>
                <div className="flex justify-center -mt-[2px]">
                  <IdealPaperClipSvg idSuffix="empty-r" className="w-10 h-8" />
                </div>
              </div>
            ) : (
              <div className="flex justify-center -mt-[2px]">
                <IdealPaperClipSvg idSuffix="empty-c" className="w-10 h-8" />
              </div>
            )}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-4 pb-2 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500">
                Empty Clip
              </div>
              <p className="text-[9.5px] italic text-stone-500 leading-snug max-w-[195px]">
                Sample receipts clip here when this model is active or being drafted.
              </p>
            </div>
          </div>
        ) : dualClips ? (
          <div className="relative -mt-[26px] z-10 grid grid-cols-2 gap-2.5 items-start px-1">
            <ReceiptStackColumn slips={leftSlips} offsetStart={0} tiltDeg={-0.6} onPullSlip={onPullSlip} />
            <ReceiptStackColumn slips={rightSlips} offsetStart={4} tiltDeg={0.6} onPullSlip={onPullSlip} />
          </div>
        ) : (
          <div className="relative -mt-[26px] z-10 flex justify-center items-start">
            <div className="w-[74%] max-w-[208px]">
              <ReceiptStackColumn slips={leftSlips} offsetStart={0} tiltDeg={-0.5} onPullSlip={onPullSlip} />
            </div>
          </div>
        )}
      </div>

      {/* Required ruled Model Name line directly above Stamp Approval Box while editing */}
      {showNameField && editMode && (
        <div
          data-fare-field="custom_name"
          className="shrink-0 flex items-end gap-1.5 pt-1 border-t border-stone-400/50"
        >
          <span className="text-[8.5px] font-extrabold uppercase tracking-[0.09em] text-stone-800 whitespace-nowrap pb-[2px]">
            Model Name:
          </span>
          <div className="relative flex-1 min-w-0 flex flex-col items-stretch">
            {nameDirty && origClean && (
              <span className="text-[8px] font-mono-num text-[#b91c1c]/80 line-through leading-none truncate">
                {origClean}
              </span>
            )}
            <input
              type="text"
              maxLength={28}
              value={schemeName ?? ''}
              placeholder="Write or tap Random..."
              aria-label="Custom model name"
              onChange={(e) => onChangeSchemeName?.(e.target.value.slice(0, 28))}
              className={`w-full bg-transparent border-b-[1.5px] px-1 pb-[1px] font-handwriting text-[15px] leading-none font-bold text-[#1d4ed8] focus:outline-none select-text placeholder:text-[#b91c1c]/45 placeholder:font-sans placeholder:text-[9.5px] placeholder:font-semibold ${
                currClean ? 'border-[#1d4ed8]' : 'border-[#b91c1c] border-dashed'
              }`}
            />
          </div>
          {onRollSchemeName && (
            <button
              type="button"
              onClick={onRollSchemeName}
              title="Generate a random alliterative model name"
              className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-[3px] rounded-[2px] border border-stone-700 bg-[#fffdf7] hover:bg-amber-50 text-[8px] font-extrabold uppercase tracking-wider text-stone-900 cursor-pointer"
            >
              <Dices className="w-3 h-3 text-[#1d4ed8]" />
              <span>Random</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
