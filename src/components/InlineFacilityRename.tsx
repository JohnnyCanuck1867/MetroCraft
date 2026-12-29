import React, { useEffect, useRef, useState } from 'react';
import { TransitRoute } from '../types/game';
import { Check, Pencil, X } from 'lucide-react';
import { ConsolePlate, HardSwitchKey } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';
import { CONSOLE_SUBWELL_CLASS } from './governance/governanceShared';

interface InlineFacilityRenameProps {
  entityKey: string;
  value: string;
  ariaLabel: string;
  onSave: (nextName: string) => void;
  titleClassName?: string;
  buttonClassName?: string;
}

export const InlineFacilityRename: React.FC<InlineFacilityRenameProps> = ({
  entityKey,
  value,
  ariaLabel,
  onSave,
  titleClassName = 'text-xs font-extrabold text-white truncate',
  buttonClassName = 'p-1 rounded-md text-slate-400 hover:text-emerald-300 hover:bg-slate-800/80 transition shrink-0 cursor-pointer',
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEditing(false);
    setDraft(value);
  }, [entityKey, value]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const trimmed = draft.trim();
  const canSave = trimmed.length > 0;

  const commit = () => {
    if (!canSave) return;
    if (trimmed !== value.trim()) {
      onSave(trimmed);
    }
    setEditing(false);
  };

  const cancel = () => {
    setDraft(value);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1 min-w-0 flex-1">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={56}
          aria-label={ariaLabel}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[#090e14] border border-emerald-500/60 shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)] font-lcd text-[11px] font-bold text-[#7dff9b] placeholder:text-emerald-950 focus:outline-none focus:border-emerald-400"
          placeholder="Facility name..."
        />
        <HardSwitchKey
          compact
          tone="emerald"
          active={canSave}
          disabled={!canSave}
          onClick={commit}
          className="min-h-[28px] w-7 px-0 shrink-0"
          title="Save Name (Enter)"
          aria-label={`Save ${ariaLabel}`}
        >
          <Check className="w-3.5 h-3.5" />
        </HardSwitchKey>
        <HardSwitchKey
          compact
          tone="dark"
          onClick={cancel}
          className="min-h-[28px] w-7 px-0 shrink-0"
          title="Cancel Rename (Esc)"
          aria-label={`Cancel ${ariaLabel}`}
        >
          <X className="w-3.5 h-3.5" />
        </HardSwitchKey>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      <div className={titleClassName} title={value}>
        {value}
      </div>
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className={buttonClassName}
        title={`Rename (${value})`}
        aria-label={ariaLabel}
      >
        <Pencil className="w-3 h-3" />
      </button>
    </div>
  );
};

export interface LoopOrIslandOverlayData {
  kind: 'loop' | 'island';
  key: string;
  x: number;
  y: number;
  tier: number;
  name: string;
  subtitle: string;
  routes: TransitRoute[];
  clientX: number;
  clientY: number;
}

interface LoopOrIslandOverlayProps {
  popover: LoopOrIslandOverlayData | null;
  onClose: () => void;
  onRename: (target: LoopOrIslandOverlayData, nextName: string) => void;
  onSelectRoute: (routeId: string) => void;
}

export const LoopOrIslandOverlay: React.FC<LoopOrIslandOverlayProps> = ({
  popover,
  onClose,
  onRename,
  onSelectRoute,
}) => {
  if (!popover) return null;

  return (
    <div
      style={{
        left: Math.min(window.innerWidth - 294, Math.max(12, popover.clientX + 12)),
        top: Math.min(window.innerHeight - 280, Math.max(76, popover.clientY - 18)),
      }}
      className="fixed z-40 w-[280px]"
    >
      <ConsolePlate
        surface="gunmetal"
        className={`overflow-hidden ${
          popover.kind === 'loop' ? 'border-amber-400/65' : 'border-sky-400/65'
        }`}
      >
        <div className="px-3 py-2 bg-[#12171e] border-b border-zinc-950/90 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <InlineFacilityRename
              entityKey={popover.key}
              value={popover.name}
              ariaLabel={popover.kind === 'loop' ? 'Rename Turnaround Loop' : 'Rename ROW Stop'}
              onSave={(nextName) => onRename(popover, nextName)}
            />
            <div className="text-[10px]" style={ENGRAVED_ON_GUNMETAL_STYLE}>
              {popover.subtitle}
            </div>
          </div>
          <HardSwitchKey
            compact
            tone="dark"
            onClick={onClose}
            className="min-h-[28px] w-7 px-0 shrink-0"
            aria-label="Close Facility Popover"
          >
            ×
          </HardSwitchKey>
        </div>

        <div className="p-2.5 space-y-1.5 max-h-[190px] overflow-y-auto">
          <div
            className="text-[10px] font-bold uppercase tracking-wider"
            style={ENGRAVED_ON_GUNMETAL_STYLE}
          >
            Serving Routes ({popover.routes.length})
          </div>
          {popover.routes.length === 0 ? (
            <div className={`${CONSOLE_SUBWELL_CLASS} text-[10.5px] text-slate-400`}>
              {popover.kind === 'loop'
                ? 'Route streetcars, LRVs, or buses through this loop to turn back.'
                : 'Route rail or streetcar lines past this stop platform to board passengers.'}
            </div>
          ) : (
            popover.routes.map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => onSelectRoute(rt.id)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#12171e] hover:bg-[#1a222d] border border-zinc-950/90 flex items-center gap-2 text-left transition cursor-pointer"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: rt.color }}
                />
                <span className="text-[11px] font-extrabold text-white shrink-0">
                  #{rt.num}
                  {rt.branchLetter}
                </span>
                <span className="text-[10.5px] text-slate-300 truncate flex-1">{rt.name}</span>
              </button>
            ))
          )}
        </div>
      </ConsolePlate>
    </div>
  );
};
