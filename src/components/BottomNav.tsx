import React from 'react';
import { DrawerKey } from '../types/game';
import {
  BuildNetworkIcon,
  DepotsIcon,
  RoutesIcon,
  SystemMapIcon,
} from './Icons';
import { ConsolePlate } from './console/ConsolePrimitives';
import { DARK_KEY_BG, FROST_LIT_BG } from './console/consoleTokens';

interface BottomNavProps {
  activeDrawer: DrawerKey;
  onSelectDrawer: (drawer: Exclude<DrawerKey, null>) => void;
}

const NAV_ITEMS: {
  key: Exclude<DrawerKey, null>;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { key: 'routes', label: 'Routes', Icon: RoutesIcon },
  { key: 'infra', label: 'Transit Infrastructure', Icon: BuildNetworkIcon },
  { key: 'depots', label: 'Depots', Icon: DepotsIcon },
  { key: 'sysmap', label: 'System Map', Icon: SystemMapIcon },
];

export const BottomNav: React.FC<BottomNavProps> = ({ activeDrawer, onSelectDrawer }) => {
  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 left-0 right-0 z-30 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 pointer-events-none"
    >
      <ConsolePlate
        surface="silver"
        className="pointer-events-auto mx-auto max-w-xl p-1.5 grid grid-cols-4 gap-1.5"
      >
        {NAV_ITEMS.map(({ key, label, Icon }) => {
          const active = activeDrawer === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDrawer(key)}
              aria-pressed={active}
              className={`min-h-[52px] px-1 py-1.5 rounded-lg flex flex-col items-center justify-center gap-0.5 transition-all duration-100 motion-reduce:transition-none overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
                active
                  ? 'translate-y-[1px] border border-sky-200/90 border-b border-b-sky-900 shadow-[inset_0_1px_4px_rgba(9,27,46,0.38),0_0_10px_rgba(137,201,248,0.35)]'
                  : 'border border-zinc-900/90 border-b-[3px] border-b-zinc-950 shadow-[0_2px_4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)] hover:brightness-110 active:translate-y-[1px] active:border-b-[1.5px]'
              }`}
              style={{
                background: active ? FROST_LIT_BG : DARK_KEY_BG,
                color: active ? 'var(--mc-frost-lit-text)' : '#d0dae5',
              }}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[9px] sm:text-[10.5px] font-bold leading-tight text-center whitespace-normal break-normal max-w-full">
                {label}
              </span>
            </button>
          );
        })}
      </ConsolePlate>
    </nav>
  );
};

