import React from 'react';
import {
  DEFAULT_ROUTE_COLORS,
  DefaultRouteColors,
  GameState,
  LondonRingPreview,
  RouteScheduleByDay,
  TransitRoute,
  ZurichZonePreview,
} from '../types/game';
import { TutorialMode } from '../engine/tutorial';
import { getDefaultColorForRoute, mergeAgencySettings } from '../utils/format';
import { rebuildLiveVehicles, recomputeAccessibilityAndDemand } from '../engine/simulation';
import { clearRemainingMixedTracksDuringNotice } from '../engine/redevelopment';
import { completeActiveProjectsNow } from '../engine/projects';
import { ensureRouteSchedule } from '../engine/schedule';
import { LedgerModal } from './Modals';
import { RedevelopmentModal } from './RedevelopmentModal';
import { GovernanceModal, GovernanceTab } from './GovernanceModal';
import { LaunchTunnel } from './transitions/LaunchTunnel';

interface AppModalsProps {
  gameState: GameState;
  showLedgerModal: boolean;
  setShowLedgerModal: (v: boolean) => void;
  showRedevelopmentModal: boolean;
  setShowRedevelopmentModal: (v: boolean) => void;
  governanceTab: GovernanceTab | null;
  setGovernanceTab: (t: GovernanceTab | null) => void;
  showAllStops: boolean;
  setShowAllStops: React.Dispatch<React.SetStateAction<boolean>>;
  londonRingPreview: LondonRingPreview | null;
  setLondonRingPreview: (p: LondonRingPreview | null) => void;
  zurichZonePreview: ZurichZonePreview | null;
  setZurichZonePreview: (p: ZurichZonePreview | null) => void;
  showLondonRingOverlay: boolean;
  setShowLondonRingOverlay: React.Dispatch<React.SetStateAction<boolean>>;
  showZurichZoneOverlay: boolean;
  setShowZurichZoneOverlay: React.Dispatch<React.SetStateAction<boolean>>;
  onLocateTile: (tx: number, ty: number) => void;
  onStartTutorial: (mode: TutorialMode) => void;
  onExitToTitle: () => void;
  syncHud: () => void;
  showToast: (msg: string) => void;
}

export const AppModals: React.FC<AppModalsProps> = ({
  gameState,
  showLedgerModal,
  setShowLedgerModal,
  showRedevelopmentModal,
  setShowRedevelopmentModal,
  governanceTab,
  setGovernanceTab,
  showAllStops,
  setShowAllStops,
  londonRingPreview,
  setLondonRingPreview,
  zurichZonePreview,
  setZurichZonePreview,
  showLondonRingOverlay,
  setShowLondonRingOverlay,
  showZurichZoneOverlay,
  setShowZurichZoneOverlay,
  onLocateTile,
  onStartTutorial,
  onExitToTitle,
  syncHud,
  showToast,
}) => (
  <>
    {showLedgerModal && (
      <LedgerModal gameState={gameState} onClose={() => setShowLedgerModal(false)} />
    )}

    {showRedevelopmentModal && gameState.activeRedevelopment && (
      <RedevelopmentModal
        gameState={gameState}
        onLocateZone={() => {
          const z = gameState.activeRedevelopment;
          if (z) {
            onLocateTile(Math.floor(z.x + z.w / 2), Math.floor(z.y + z.h / 2));
          }
        }}
        onClearMixedTracks={() => {
          const res = clearRemainingMixedTracksDuringNotice(gameState);
          if (res.removedCount > 0) {
            recomputeAccessibilityAndDemand(gameState);
            syncHud();
            const repStr =
              res.repDelta !== null
                ? ` · Rep modifier ${res.repDelta >= 0 ? '+' : ''}${res.repDelta.toFixed(1)}%`
                : '';
            showToast(
              `Cleared ${res.removedCount} mixed track tile(s) (+$${res.refundTotal.toFixed(2)}M${
                res.discountPct > 0 ? ` · ${res.discountPct}% zone rebuild discount` : ''
              }${repStr}).`
            );
          }
        }}
        onClose={() => setShowRedevelopmentModal(false)}
      />
    )}

    {governanceTab && (
      <GovernanceModal
        gameState={gameState}
        initialTab={governanceTab}
        showAllStops={showAllStops}
        hiddenForMapPreview={Boolean(londonRingPreview || zurichZonePreview)}
        onPreviewLondonMap={(preview) => setLondonRingPreview(preview)}
        onPreviewZurichMap={(preview) => setZurichZonePreview(preview)}
        showLondonRingOverlay={showLondonRingOverlay}
        onToggleLondonRingOverlay={() => {
          setShowLondonRingOverlay((v) => {
            const next = !v;
            showToast(next ? 'London fare rings pinned on play map.' : 'London fare rings hidden.');
            return next;
          });
        }}
        showZurichZoneOverlay={showZurichZoneOverlay}
        onToggleZurichZoneOverlay={() => {
          setShowZurichZoneOverlay((v) => {
            const next = !v;
            showToast(next ? 'Zurich fare zones pinned on play map.' : 'Zurich fare zones hidden.');
            return next;
          });
        }}
        onToggleShowAllStops={() => setShowAllStops((v) => !v)}
        onUpdatePolicies={(patch) => {
          Object.assign(gameState, patch);
          recomputeAccessibilityAndDemand(gameState);
          rebuildLiveVehicles(gameState);
          syncHud();
        }}
        onUpdateRouteSchedule={(routeId: string, nextSchedule: RouteScheduleByDay, syncFields) => {
          const rt = gameState.routes.find((r) => r.id === routeId);
          if (!rt) return;
          rt.schedule = nextSchedule;
          if (syncFields) {
            Object.assign(rt, syncFields);
          } else {
            const norm = ensureRouteSchedule(rt, gameState);
            rt.peakHeadway = norm.weekday.peakHeadway;
            rt.offPeakHeadway = norm.weekday.offPeakHeadway;
            if (rt.serviceType === 'Night') {
              rt.nightHeadway = norm.weekday.offPeakHeadway;
            }
          }
          rebuildLiveVehicles(gameState);
          recomputeAccessibilityAndDemand(gameState);
          syncHud();
        }}
        onUpdateSettings={(patch) => {
          gameState.settings = mergeAgencySettings({
            ...gameState.settings,
            ...patch,
          });
          if (patch.sandboxInstantBuild && gameState.gameMode === 'sandbox') {
            const completedMsgs = completeActiveProjectsNow(gameState);
            if (completedMsgs.length > 0) {
              recomputeAccessibilityAndDemand(gameState);
              rebuildLiveVehicles(gameState);
              showToast(completedMsgs[0]);
            }
          }
          syncHud();
        }}
        onUpdateDefaultRouteColor={(key: keyof DefaultRouteColors, newColor: string) => {
          const currentSettings = mergeAgencySettings(gameState.settings);
          const prevColor = currentSettings.defaultRouteColors[key];
          currentSettings.defaultRouteColors[key] = newColor;
          gameState.settings = currentSettings;

          const routeMatchesKey = (r: TransitRoute) => {
            const svc = r.serviceType || 'Local';
            if (key === 'busLocal') return r.mode === 'bus' && svc === 'Local';
            if (key === 'busExpress') return r.mode === 'bus' && svc === 'Express';
            if (key === 'busNight') return r.mode === 'bus' && svc === 'Night';
            if (key === 'streetcar') return r.mode === 'streetcar' && svc !== 'Night';
            if (key === 'streetcarNight') return r.mode === 'streetcar' && svc === 'Night';
            if (key === 'lrt') return r.mode === 'lrt';
            if (key === 'subwayExpress') return r.mode === 'subway' && svc === 'Express';
            if (key === 'subway') return r.mode === 'subway' && svc !== 'Express';
            return false;
          };

          for (const rt of gameState.routes) {
            if (routeMatchesKey(rt) && rt.color.toLowerCase() === prevColor.toLowerCase()) {
              rt.color = newColor;
            }
          }
          rebuildLiveVehicles(gameState);
          syncHud();
        }}
        onResetDefaultRouteColors={() => {
          const currentSettings = mergeAgencySettings(gameState.settings);
          const prevColors = { ...currentSettings.defaultRouteColors };
          currentSettings.defaultRouteColors = { ...DEFAULT_ROUTE_COLORS };
          gameState.settings = currentSettings;

          for (const rt of gameState.routes) {
            const svc = rt.serviceType || 'Local';
            const nextDefault = getDefaultColorForRoute(currentSettings, rt.mode, svc);
            const prevDefault = getDefaultColorForRoute(
              { ...currentSettings, defaultRouteColors: prevColors },
              rt.mode,
              svc
            );
            if (rt.color.toLowerCase() === prevDefault.toLowerCase()) {
              rt.color = nextDefault;
            }
          }
          rebuildLiveVehicles(gameState);
          syncHud();
          showToast('Reset default modality route colours.');
        }}
        onRenameAgency={(name) => {
          gameState.agencyName = name;
          syncHud();
        }}
        onStartTutorial={onStartTutorial}
        onExitToTitle={onExitToTitle}
        onClose={() => {
          setLondonRingPreview(null);
          setZurichZonePreview(null);
          setGovernanceTab(null);
        }}
        onToast={showToast}
      />
    )}

    {londonRingPreview && (
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-950/90 border border-slate-300/60 shadow-[0_8px_24px_rgba(0,0,0,0.55)] backdrop-blur-sm text-[11px] font-semibold text-slate-100 whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-0 border-t-2 border-dashed border-[#ef4444]" />
          <span>Live</span>
        </span>
        {londonRingPreview.draftRadii.some(
          (r, i) => Math.abs(r - (londonRingPreview.liveRadii[i] ?? r)) > 0
        ) || londonRingPreview.draftRadii.length !== londonRingPreview.liveRadii.length ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-0 border-t-2 border-[#3b82f6]" />
            <span>Draft</span>
          </span>
        ) : null}
        <span className="w-px h-3.5 bg-slate-600" />
        <button
          type="button"
          onClick={() => setLondonRingPreview(null)}
          className="px-2.5 py-0.5 rounded-full bg-[#faf6ed] hover:bg-white text-stone-950 font-extrabold text-[11px] cursor-pointer shadow-sm"
        >
          ← Back to Fare Policy
        </button>
      </div>
    )}

    {zurichZonePreview && (
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-950/90 border border-slate-300/60 shadow-[0_8px_24px_rgba(0,0,0,0.55)] backdrop-blur-sm text-[11px] font-semibold text-slate-100 whitespace-nowrap">
        <span className="text-teal-200 font-bold">
          {zurichZonePreview.zoneCount} Zones
          {zurichZonePreview.premiumZones?.length > 0
            ? ` · ${zurichZonePreview.premiumZones.length} ★ (+1)`
            : ''}
        </span>
        {Object.keys(zurichZonePreview.draftAssignments).some(
          (k) => zurichZonePreview.draftAssignments[k] !== zurichZonePreview.liveAssignments[k]
        ) ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-0 border-t-2 border-dashed border-[#ef4444]" />
            <span>Changed</span>
          </span>
        ) : null}
        <span className="w-px h-3.5 bg-slate-600" />
        <button
          type="button"
          onClick={() => setZurichZonePreview(null)}
          className="px-2.5 py-0.5 rounded-full bg-[#faf6ed] hover:bg-white text-stone-950 font-extrabold text-[11px] cursor-pointer shadow-sm"
        >
          ← Back to Fare Policy
        </button>
      </div>
    )}
  </>
);

interface AppLaunchTunnelProps {
  launchTunnelActive: boolean;
  launchGameReady: boolean;
  tunnelPreviewMode: 'none' | 'sequence' | 'scrub';
  hasGameState: boolean;
  previewReady: boolean;
  onLaunchCovered: () => void;
  onLaunchDone: () => void;
  onPreviewCovered: () => void;
  onPreviewDone: () => void;
}

export const AppLaunchTunnel: React.FC<AppLaunchTunnelProps> = ({
  launchTunnelActive,
  launchGameReady,
  tunnelPreviewMode,
  hasGameState,
  previewReady,
  onLaunchCovered,
  onLaunchDone,
  onPreviewCovered,
  onPreviewDone,
}) => {
  if (launchTunnelActive) {
    return (
      <LaunchTunnel
        key="mc-launch-tunnel"
        active
        isGameReady={launchGameReady}
        onCovered={onLaunchCovered}
        onDone={onLaunchDone}
      />
    );
  }
  if (tunnelPreviewMode === 'sequence' && !hasGameState) {
    return (
      <LaunchTunnel
        key="mc-preview-tunnel"
        active
        isGameReady={previewReady}
        onCovered={onPreviewCovered}
        onDone={onPreviewDone}
      />
    );
  }
  return null;
};
