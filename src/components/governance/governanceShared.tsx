import React from 'react';
import { HelpCircle } from 'lucide-react';
import { DefaultRouteColors } from '../../types/game';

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
        className={`w-4 h-4 rounded-full inline-flex items-center justify-center transition ${
          isOpen
            ? 'text-sky-300 bg-sky-500/20'
            : 'text-slate-400 hover:text-sky-300 hover:bg-slate-800'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      <span className="pointer-events-none hidden sm:group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-40 w-60 p-2 rounded-lg bg-slate-950 border border-slate-700 shadow-xl text-[10.5px] font-normal leading-snug text-slate-200 normal-case tracking-normal">
        {text}
      </span>
    </span>
  );
};
