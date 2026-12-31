import React, { useContext, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** True when viewing a scheduled future fare plan ("Show changes as of [date]") in green ink. */
export const PendingPreviewContext = React.createContext<boolean>(false);

interface FarePaperNumberFieldProps {
  fieldKey: string;
  label: string;
  sublabel?: string;
  prefix?: string;
  suffix?: string;
  value: number;
  originalValue: number;
  editMode: boolean;
  min: number;
  max: number;
  step?: number;
  decimals?: number;
  disabled?: boolean;
  scrubFlash?: boolean;
  compact?: boolean;
  onChange: (nextVal: number) => void;
}

function formatNum(v: number, decimals: number): string {
  return Number.isFinite(v) ? v.toFixed(decimals) : (0).toFixed(decimals);
}

/**
 * Deterministic ~20% extra handwritten unevenness seeded by fieldKey so edited
 * figures look scribbled by hand without wobbling while typing.
 */
function handJitterStyle(key: string): React.CSSProperties {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0;
  const abs = Math.abs(h);
  const deg = (((abs % 11) - 5) * 0.48).toFixed(2); // -2.4deg .. +2.4deg
  const dy = (((abs % 5) - 2) * 0.55).toFixed(2); // -1.1px .. +1.1px
  const skew = (((abs % 7) - 3) * 0.85).toFixed(2); // -2.5deg .. +2.5deg
  return {
    display: 'inline-block',
    transform: `rotate(${deg}deg) translateY(${dy}px) skewX(${skew}deg)`,
    letterSpacing: '0.015em',
  };
}

/**
 * Printed black-and-white numeric field supporting the full ink lifecycle:
 * - View Mode: crisp typed black ink
 * - Edit Mode (untouched): faded red typed text sitting snugly on the blank line
 * - Edit Mode (modified): handwritten blue ink with tiny struck-through red
 *   original floating above the baseline and soft yellow highlighter on label
 */
export const FarePaperNumberField: React.FC<FarePaperNumberFieldProps> = ({
  fieldKey,
  label,
  sublabel,
  prefix = '',
  suffix = '',
  value,
  originalValue,
  editMode,
  min,
  max,
  step = 0.05,
  decimals = 2,
  disabled = false,
  scrubFlash = false,
  compact = false,
  onChange,
}) => {
  const previewGreen = useContext(PendingPreviewContext);
  const isDirty = Math.abs(value - originalValue) > 0.001;
  const [text, setText] = useState<string>(() => (isDirty ? formatNum(value, decimals) : ''));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(isDirty ? formatNum(value, decimals) : '');
    }
  }, [value, isDirty, decimals, focused]);

  const commitText = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange(originalValue);
      setText('');
      return;
    }
    const parsed = parseFloat(trimmed);
    if (!Number.isFinite(parsed)) {
      setText(isDirty ? formatNum(value, decimals) : '');
      return;
    }
    const clamped = Math.max(
      min,
      Math.min(max, Math.round(parsed * Math.pow(10, decimals)) / Math.pow(10, decimals))
    );
    onChange(clamped);
    setText(Math.abs(clamped - originalValue) > 0.001 ? formatNum(clamped, decimals) : '');
  };

  const displayStr = focused ? text : isDirty ? formatNum(value, decimals) : '';
  const widthChars = Math.max(4, Math.max(displayStr.length, formatNum(originalValue, decimals).length));
  const suffixGap = /^[a-zA-Z]/.test(suffix.trim()) ? 'ml-1.5' : 'ml-[1px]';

  return (
    <div
      data-fare-field={fieldKey}
      className={`flex items-center justify-between gap-1.5 ${compact ? 'py-0.5' : 'py-1'} px-0.5 rounded-sm transition-colors ${
        scrubFlash ? 'bg-pink-200/70' : ''
      } ${disabled ? 'opacity-45' : ''}`}
    >
      <div className="min-w-0 flex-1 pr-1">
        <span
          className={`inline text-[11.5px] leading-tight font-semibold text-stone-900 whitespace-nowrap px-0.5 rounded-[2px] ${
            editMode && isDirty ? 'bg-[#fef08a]/85 shadow-[0_0_0_1px_rgba(254,240,138,0.5)]' : ''
          }`}
        >
          {label}
        </span>
        {sublabel && (
          <div className="text-[9px] leading-tight text-stone-500">{sublabel}</div>
        )}
      </div>

      {/* Snug right-aligned number slot so $ hugs the digits */}
      <div className={`relative shrink-0 flex flex-col items-end justify-end ${(editMode || previewGreen) && isDirty ? 'pt-2.5' : 'pt-0.5'}`}>
        {(editMode || previewGreen) && isDirty && (
          <span
            style={editMode ? { transform: `rotate(${(((fieldKey.length % 5) - 2) * 1.1).toFixed(1)}deg)` } : undefined}
            className={`absolute top-0 right-0 text-[9px] font-mono-num line-through decoration-[1.5px] leading-none pointer-events-none select-none whitespace-nowrap ${
              editMode ? 'text-[#b91c1c]/80' : 'text-stone-500/80'
            }`}
          >
            {prefix}
            {formatNum(originalValue, decimals)}
            {suffix}
          </span>
        )}

        {!editMode ? (
          <div
            className={`text-right text-[12px] font-mono-num font-bold border-b pb-[1px] px-0.5 whitespace-nowrap ${
              previewGreen && isDirty
                ? 'text-[#15803d] border-[#15803d]/70'
                : 'text-stone-900 border-stone-400/70'
            }`}
          >
            {prefix}
            {formatNum(previewGreen && isDirty ? value : originalValue, decimals)}
            {suffix}
          </div>
        ) : (
          <label
            className={`relative flex items-baseline justify-end border-b-[1.5px] pb-[1px] px-0.5 cursor-text ${
              focused
                ? 'border-[#1d4ed8]'
                : isDirty
                ? 'border-[#1d4ed8]/80'
                : 'border-[#b91c1c]/55 border-dashed'
            }`}
          >
            {prefix && (
              <span
                className={`text-[11px] leading-none select-none ${
                  isDirty || focused
                    ? 'font-handwriting text-[#1d4ed8] text-[14px]'
                    : 'font-mono-num text-[#b91c1c]/45 font-bold'
                }`}
              >
                {prefix}
              </span>
            )}
            <input
              type="text"
              inputMode="decimal"
              disabled={disabled}
              value={displayStr}
              placeholder={formatNum(originalValue, decimals)}
              step={step}
              size={widthChars}
              style={{
                width: `${Math.max(2.6, widthChars * 0.62)}em`,
                ...(isDirty || focused ? handJitterStyle(fieldKey) : undefined),
              }}
              aria-label={label}
              onFocus={() => {
                setFocused(true);
                setText(isDirty ? formatNum(value, decimals) : '');
              }}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                setText(cleaned);
                const parsed = parseFloat(cleaned);
                if (cleaned === '') {
                  onChange(originalValue);
                } else if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
                  onChange(parsed);
                }
              }}
              onBlur={() => {
                setFocused(false);
                commitText(text);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setText('');
                  onChange(originalValue);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="bg-transparent text-right pr-[2px] focus:outline-none select-text font-handwriting text-[16px] leading-[1.05] text-[#1d4ed8] font-bold placeholder:font-mono-num placeholder:text-[11.5px] placeholder:font-bold placeholder:text-[#b91c1c]/40"
            />
            {suffix && (
              <span
                className={`text-[10px] leading-none ${suffixGap} select-none whitespace-nowrap ${
                  isDirty || focused
                    ? 'font-handwriting text-[#1d4ed8] text-[13px]'
                    : 'font-mono-num text-[#b91c1c]/45 font-bold'
                }`}
              >
                {suffix.trim()}
              </span>
            )}
          </label>
        )}
      </div>
    </div>
  );
};

interface FarePaperTextFieldProps {
  fieldKey: string;
  label: string;
  value: string;
  originalValue: string;
  editMode: boolean;
  maxLength?: number;
  scrubFlash?: boolean;
  onChange: (nextVal: string) => void;
}

/**
 * Compact handwritten-ink text field (used for naming the agency smartcard/farecard)
 * following the exact same black -> faded red -> royal blue handwriting lifecycle.
 */
export const FarePaperTextField: React.FC<FarePaperTextFieldProps> = ({
  fieldKey,
  label,
  value,
  originalValue,
  editMode,
  maxLength = 18,
  scrubFlash = false,
  onChange,
}) => {
  const previewGreen = useContext(PendingPreviewContext);
  const safeOrig = originalValue.trim() || 'Smartcard';
  const currentCommitted = value ?? safeOrig;
  const isDirty = currentCommitted.trim() !== '' && currentCommitted.trim() !== safeOrig;
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState<string>(() => (isDirty ? currentCommitted : ''));

  useEffect(() => {
    if (!focused) {
      setText(isDirty ? currentCommitted : '');
    }
  }, [currentCommitted, isDirty, focused]);

  const showBlueState = focused ? text.length > 0 : isDirty;

  return (
    <div
      data-fare-field={fieldKey}
      className={`flex items-center justify-between gap-2 pl-5 pr-0.5 py-[2px] rounded-sm transition-colors ${
        scrubFlash ? 'bg-pink-200/70' : ''
      }`}
    >
      <span
        className={`text-[10px] font-semibold text-stone-700 whitespace-nowrap px-0.5 rounded-[2px] ${
          editMode && isDirty ? 'bg-[#fef08a]/85 shadow-[0_0_0_1px_rgba(254,240,138,0.5)]' : ''
        }`}
      >
        {label}
      </span>

      <div className={`relative min-w-0 flex-1 max-w-[160px] flex flex-col items-end ${(editMode || previewGreen) && isDirty ? 'pt-2' : ''}`}>
        {(editMode || previewGreen) && isDirty && (
          <span
            className={`absolute top-0 right-0 text-[8.5px] font-mono-num line-through leading-none pointer-events-none select-none truncate max-w-full ${
              editMode ? 'text-[#b91c1c]/80' : 'text-stone-500/80'
            }`}
          >
            {safeOrig}
          </span>
        )}
        {!editMode ? (
          <div
            className={`w-full text-right text-[11px] font-semibold border-b pb-[1px] px-0.5 truncate ${
              previewGreen && isDirty
                ? 'text-[#15803d] border-[#15803d]/70'
                : 'text-stone-900 border-stone-400/70'
            }`}
          >
            {previewGreen && isDirty ? currentCommitted : safeOrig}
          </div>
        ) : (
          <input
            type="text"
            maxLength={maxLength}
            value={focused ? text : isDirty ? currentCommitted : ''}
            placeholder={safeOrig}
            aria-label={label}
            onFocus={() => {
              setFocused(true);
              setText(isDirty ? currentCommitted : '');
            }}
            onChange={(e) => {
              const raw = e.target.value.slice(0, maxLength);
              setText(raw);
              onChange(raw.trim() ? raw : safeOrig);
            }}
            onBlur={() => {
              setFocused(false);
              const cleaned = text.trim();
              if (!cleaned) {
                setText('');
                onChange(safeOrig);
              } else {
                const clipped = cleaned.slice(0, maxLength);
                setText(clipped === safeOrig ? '' : clipped);
                onChange(clipped);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              else if (e.key === 'Escape') {
                setText('');
                onChange(safeOrig);
                (e.target as HTMLInputElement).blur();
              }
            }}
            className={`w-full bg-transparent text-right focus:outline-none select-text border-b-[1.5px] pb-[1px] px-0.5 font-handwriting text-[14.5px] leading-[1.05] text-[#1d4ed8] font-bold placeholder:font-sans placeholder:text-[10.5px] placeholder:font-semibold placeholder:text-[#b91c1c]/40 ${
              focused
                ? 'border-[#1d4ed8]'
                : showBlueState
                ? 'border-[#1d4ed8]/80'
                : 'border-[#b91c1c]/55 border-dashed'
            }`}
          />
        )}
      </div>
    </div>
  );
};

interface FarePaperDurationFieldProps {
  fieldKey: string;
  label: string;
  sublabel?: string;
  minutes: number;
  originalMinutes: number;
  editMode: boolean;
  scrubFlash?: boolean;
  formatFn: (mins: number) => string;
  parseFn: (raw: string) => number | null;
  onChange: (nextMinutes: number) => void;
}

/**
 * Compact H:MM duration input (used for the editable transfer window, 0:30–4:00)
 * using the same black -> faded red -> royal blue handwriting lifecycle.
 */
export const FarePaperDurationField: React.FC<FarePaperDurationFieldProps> = ({
  fieldKey,
  label,
  sublabel,
  minutes,
  originalMinutes,
  editMode,
  scrubFlash = false,
  formatFn,
  parseFn,
  onChange,
}) => {
  const previewGreen = useContext(PendingPreviewContext);
  const safeOrig = Math.max(30, Math.min(240, Math.round(originalMinutes)));
  const safeVal = Math.max(30, Math.min(240, Math.round(minutes)));
  const isDirty = safeVal !== safeOrig;
  const origLabel = formatFn(safeOrig);
  const valLabel = formatFn(safeVal);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState<string>(() => (isDirty ? valLabel : ''));

  useEffect(() => {
    if (!focused) {
      setText(isDirty ? valLabel : '');
    }
  }, [valLabel, isDirty, focused]);

  const showBlueState = focused ? text.length > 0 : isDirty;

  return (
    <div
      data-fare-field={fieldKey}
      className={`flex items-center justify-between gap-2 pl-5 pr-0.5 py-[1px] rounded-sm transition-colors ${
        scrubFlash ? 'bg-pink-200/70' : ''
      }`}
    >
      <div className="min-w-0 flex items-baseline gap-1.5">
        <span
          className={`text-[10px] font-semibold text-stone-700 whitespace-nowrap px-0.5 rounded-[2px] ${
            editMode && isDirty ? 'bg-[#fef08a]/85 shadow-[0_0_0_1px_rgba(254,240,138,0.5)]' : ''
          }`}
        >
          {label}
        </span>
        {sublabel && (
          <span className="text-[8.5px] text-stone-500 whitespace-nowrap">{sublabel}</span>
        )}
      </div>

      <div className={`relative shrink-0 flex flex-col items-end ${(editMode || previewGreen) && isDirty ? 'pt-2' : ''}`}>
        {(editMode || previewGreen) && isDirty && (
          <span
            className={`absolute top-0 right-0 text-[8.5px] font-mono-num line-through leading-none pointer-events-none select-none ${
              editMode ? 'text-[#b91c1c]/80' : 'text-stone-500/80'
            }`}
          >
            {origLabel}
          </span>
        )}
        {!editMode ? (
          <div
            className={`text-right text-[11px] font-mono-num font-bold border-b pb-[1px] px-0.5 whitespace-nowrap ${
              previewGreen && isDirty
                ? 'text-[#15803d] border-[#15803d]/70'
                : 'text-stone-900 border-stone-400/70'
            }`}
          >
            {previewGreen && isDirty ? valLabel : origLabel}
          </div>
        ) : (
          <input
            type="text"
            inputMode="text"
            maxLength={5}
            value={focused ? text : isDirty ? valLabel : ''}
            placeholder={origLabel}
            aria-label={label}
            onFocus={() => {
              setFocused(true);
              setText(isDirty ? valLabel : '');
            }}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^0-9:.]/g, '').slice(0, 5);
              setText(cleaned);
              if (cleaned === '') {
                onChange(safeOrig);
                return;
              }
              const parsed = parseFn(cleaned);
              if (parsed !== null && cleaned.includes(':')) {
                onChange(parsed);
              }
            }}
            onBlur={() => {
              setFocused(false);
              const parsed = parseFn(text);
              if (parsed === null) {
                setText('');
                onChange(safeOrig);
              } else {
                setText(parsed === safeOrig ? '' : formatFn(parsed));
                onChange(parsed);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              else if (e.key === 'Escape') {
                setText('');
                onChange(safeOrig);
                (e.target as HTMLInputElement).blur();
              }
            }}
            style={{ width: '4.2em' }}
            className={`bg-transparent text-right focus:outline-none select-text border-b-[1.5px] pb-[1px] px-0.5 font-handwriting text-[14.5px] leading-[1.05] text-[#1d4ed8] font-bold placeholder:font-mono-num placeholder:text-[10.5px] placeholder:font-bold placeholder:text-[#b91c1c]/40 ${
              focused
                ? 'border-[#1d4ed8]'
                : showBlueState
                ? 'border-[#1d4ed8]/80'
                : 'border-[#b91c1c]/55 border-dashed'
            }`}
          />
        )}
      </div>
    </div>
  );
};

/**
 * Thick, slightly crooked hand-sketched blue ballpoint X that overflows past
 * checkbox/radio edges to make crossed-out selections unmistakable.
 */
export const ScribblyBlueX: React.FC<{ className?: string }> = ({
  className = 'w-[23px] h-[23px]',
}) => (
  <svg
    viewBox="0 0 24 24"
    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[5deg] text-[#1d4ed8] pointer-events-none overflow-visible drop-shadow-[0_0.5px_0.5px_rgba(29,78,216,0.22)] ${className}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="3.5"
    strokeLinecap="round"
  >
    <path d="M2.2 3.1C7.6 8.8 14.9 14.7 21.8 20.6" />
    <path d="M21.4 2.4C15.8 9.2 8.9 15.1 2.4 21.4" />
  </svg>
);

interface FareInkCheckboxProps {
  fieldKey: string;
  label: string;
  sublabel?: string;
  inlineSublabel?: boolean;
  checked: boolean;
  originalChecked: boolean;
  editMode: boolean;
  disabled?: boolean;
  scrubFlash?: boolean;
  onToggle: () => void;
}

/**
 * Printed ballot square checkbox:
 * - View Mode: black checkmark or blank
 * - Edit Mode unchanged ON: red checkmark
 * - Edit Mode OFF -> ON: handwritten blue checkmark
 * - Edit Mode ON -> OFF: thick blue X crossed over faded red checkmark
 */
export const FareInkCheckbox: React.FC<FareInkCheckboxProps> = ({
  fieldKey,
  label,
  sublabel,
  inlineSublabel = false,
  checked,
  originalChecked,
  editMode,
  disabled = false,
  scrubFlash = false,
  onToggle,
}) => {
  const previewGreen = useContext(PendingPreviewContext);
  const isDirty = checked !== originalChecked;

  return (
    <button
      type="button"
      data-fare-field={fieldKey}
      disabled={!editMode || disabled}
      onClick={onToggle}
      aria-pressed={checked}
      className={`w-full text-left flex items-start gap-1.5 py-[3px] px-0.5 rounded-sm transition-colors ${
        scrubFlash ? 'bg-pink-200/70' : ''
      } ${editMode && !disabled ? 'cursor-pointer hover:bg-stone-900/[0.04]' : 'cursor-default'} ${
        disabled ? 'opacity-45' : ''
      }`}
    >
      <span
        className={`relative mt-[1px] w-[15px] h-[15px] shrink-0 rounded-[2px] border-[1.5px] bg-[#fdfbf6] flex items-center justify-center overflow-visible ${
          editMode && !disabled ? 'border-stone-800 shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)]' : 'border-stone-600'
        }`}
      >
        {!editMode && !previewGreen && originalChecked && (
          <svg viewBox="0 0 18 18" className="w-3 h-3 text-stone-900" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 9.5L7.3 13.3L14.5 5" />
          </svg>
        )}

        {!editMode && previewGreen && originalChecked && !isDirty && (
          <svg viewBox="0 0 18 18" className="w-3 h-3 text-stone-900" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 9.5L7.3 13.3L14.5 5" />
          </svg>
        )}

        {!editMode && previewGreen && !originalChecked && checked && (
          <svg viewBox="0 0 18 18" className="w-3.5 h-3.5 text-[#15803d]" fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 10L7.1 13.8L15 4.2" />
          </svg>
        )}

        {!editMode && previewGreen && originalChecked && !checked && (
          <svg viewBox="0 0 18 18" className="w-3 h-3 text-[#15803d]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <path d="M3.5 3.5L14.5 14.5M14.5 3.5L3.5 14.5" />
          </svg>
        )}

        {editMode && originalChecked && !isDirty && (
          <svg viewBox="0 0 18 18" className="w-3 h-3 text-[#b91c1c]" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 9.5L7.3 13.3L14.5 5" />
          </svg>
        )}

        {editMode && !originalChecked && checked && (
          <svg viewBox="0 0 18 18" className="w-3.5 h-3.5 text-[#1d4ed8]" fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 10L7.1 13.8L15 4.2" />
          </svg>
        )}

        {editMode && originalChecked && !checked && (
          <>
            <svg viewBox="0 0 18 18" className="absolute inset-0 w-3 h-3 m-auto text-[#b91c1c]/35" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 9.5L7.3 13.3L14.5 5" />
            </svg>
            <ScribblyBlueX />
          </>
        )}
      </span>

      <span className="min-w-0 flex-1 leading-tight">
        <span
          className={`inline text-[11.5px] font-semibold text-stone-900 px-0.5 rounded-[2px] ${
            editMode && isDirty ? 'bg-[#fef08a]/85 shadow-[0_0_0_1px_rgba(254,240,138,0.5)]' : ''
          }`}
        >
          {label}
        </span>
        {sublabel && inlineSublabel && (
          <span className="text-[9.5px] text-stone-500 ml-1">— {sublabel}</span>
        )}
        {sublabel && !inlineSublabel && (
          <span className="block text-[9px] text-stone-500 mt-[1px]">{sublabel}</span>
        )}
      </span>
    </button>
  );
};

export const FarePaperSectionTitle: React.FC<{ children: React.ReactNode; note?: string }> = ({
  children,
  note,
}) => (
  <div className="border-b-[1.5px] border-stone-800 pb-[2px] mb-1">
    <h4 className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-stone-900 leading-tight whitespace-nowrap">
      {children}
    </h4>
    {note && <div className="text-[9px] font-mono-num text-stone-500 leading-tight">{note}</div>}
  </div>
);

export const FarePageFooter: React.FC<{
  bookPage: number;
  maxPage: number;
  nextLabel?: string;
  onPrev: () => void;
  onNext: () => void;
}> = ({ bookPage, maxPage, nextLabel = 'Next', onPrev, onNext }) => (
  <div className="pt-1.5 border-t border-stone-400/60 flex items-center justify-between gap-1.5 text-[9.5px] font-mono-num text-stone-600 select-none shrink-0">
    <button
      type="button"
      data-allow-view-click="true"
      disabled={bookPage <= 1}
      onClick={onPrev}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-stone-400/80 text-stone-800 font-bold whitespace-nowrap disabled:opacity-30 hover:bg-stone-900/5 active:translate-y-px cursor-pointer disabled:cursor-default shrink-0"
    >
      <ChevronLeft className="w-3 h-3" />
      <span>Prev</span>
    </button>
    <span className="font-bold tracking-wider text-stone-700 whitespace-nowrap shrink-0">
      Page {String(bookPage).padStart(2, '0')}
    </span>
    <button
      type="button"
      data-allow-view-click="true"
      disabled={bookPage >= maxPage}
      onClick={onNext}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-stone-400/80 text-stone-800 font-bold whitespace-nowrap disabled:opacity-30 hover:bg-stone-900/5 active:translate-y-px cursor-pointer disabled:cursor-default shrink-0"
    >
      <span>{nextLabel}</span>
      <ChevronRight className="w-3 h-3" />
    </button>
  </div>
);
