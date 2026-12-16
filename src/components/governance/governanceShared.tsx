import React from 'react';
import { HelpCircle } from 'lucide-react';
import { DefaultRouteColors } from '../../types/game';
import { ENGRAVED_ON_GUNMETAL_STYLE, GUNMETAL_PLATE_BG } from '../console/consoleTokens';

export const MODALITY_COLOR_FIELDS: { key: keyof DefaultRouteColors; label: string }[] = [
  { key: 'busLocal', label: 'Bus - Local' },
  { key: 'busExpress', label: 'Bus - Express' },
  { key: 'busNight', label: 'Bus - Overnight' },
  { key: 'streetcar', label: 'Streetcar' },
  { key: 'streetcarNight', label: 'Streetcar - Overnight' },
  { key: 'lrt', label: 'Light Rail' },
  { key: 'subway', label: 'Subway - Local' },
  { key: 'subwayExpress', label: 'Subway - Express' },
];

export const HOUR_STEPS: number[] = [];
for (let h = 0; h < 24; h += 0.5) {
  HOUR_STEPS.push(h);
}

export const CONSOLE_MODULE_CLASS =
  'p-3.5 rounded-xl border border-zinc-950/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_3px_10px_rgba(0,0,0,0.45)]';

export const CONSOLE_SUBWELL_CLASS =
  'p-2.5 rounded-lg bg-[#12171e] border border-zinc-950/90 shadow-[inset_0_1px_4px_rgba(0,0,0,0.65),0_1px_0_rgba(255,255,255,0.05)]';

export const CONSOLE_SELECT_CLASS =
  'min-h-[34px] px-2 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] text-xs font-lcd text-[#7dff9b] focus:outline-none focus:border-sky-400/70';

export const CONSOLE_SECTION_HEADER_STYLE = ENGRAVED_ON_GUNMETAL_STYLE;
export const CONSOLE_MODULE_STYLE = { backgroundImage: GUNMETAL_PLATE_BG } as const;

export const PolicyHelpTip: React.FC<{
  id: string;
  text: string;
  openKey: string | null;
  onToggle: (id: string) => void;
}> = ({ id, text, openKey, onToggle }) => {
  const isOpen = openKey === id;
  return (
    <span className="relative inline-flex items-center group">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle(id);
        }}
        title={text}
        aria-label="Policy details"
        aria-expanded={isOpen}
        className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-all border cursor-pointer ${
          isOpen
            ? 'translate-y-[0.5px] bg-[#163d42] border-[#12373b] text-[#fff1d0] shadow-[inset_0_1px_3px_rgba(0,0,0,0.65),0_0_8px_rgba(255,241,208,0.22)]'
            : 'bg-[#212934] border-zinc-950/80 border-b-2 text-slate-300 hover:text-sky-200 shadow-[0_1px_2px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.12)]'
        }`}
      >
        <HelpCircle className="w-3 h-3" />
      </button>
      <span className="pointer-events-none hidden sm:group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-40 w-60 p-2 rounded-lg bg-[#0d1218] border border-slate-600/80 shadow-2xl text-[10.5px] font-normal leading-snug text-slate-200 normal-case tracking-normal">
        {text}
      </span>
    </span>
  );
};
