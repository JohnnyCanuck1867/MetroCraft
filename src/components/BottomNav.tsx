import React from 'react';
import { DrawerKey } from '../types/game';
import {
  BuildNetworkIcon,
  DepotsIcon,
  RoutesIcon,
  SystemMapIcon,
} from './Icons';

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
      className="fixed bottom-0 left-0 right-0 z-30 px-2 pb-2 pt-1 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 rounded-2xl shadow-2xl p-1 grid grid-cols-4 gap-1">
        {NAV_ITEMS.map(({ key, label, Icon }) => {
          const active = activeDrawer === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDrawer(key)}
              className={`min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition overflow-hidden ${
                active
                  ? 'bg-sky-600 text-white shadow-md shadow-sky-900/40'
                  : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[9px] sm:text-[10.5px] font-bold leading-tight text-center whitespace-normal break-normal max-w-full">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
