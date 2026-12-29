import React from 'react';
import {
  ActiveTool,
  DEFAULT_ROUTE_COLORS,
  DefaultRouteColors,
  INFRA_SPECS,
  PlatformLayoutType,
  PlatformTier,
  RetailSpace,
  STATION_TIER_COSTS,
  StationPlatform,
  StationWashroom,
  TileCoord,
  getRetailThreshold,
} from '../../types/game';
import { isLightHexColor } from '../../utils/format';
import {
  computeStationRetailSlotSpecs,
  getMaxPlatformsForTier,
} from '../../engine/stations';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  RotateCw,
  Store,
  Toilet,
  Trash2,
  X,
} from 'lucide-react';
import { ConsolePlate, HardSwitchKey, LcdWell } from '../console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from '../console/consoleTokens';
import { CONSOLE_SUBWELL_CLASS } from '../governance/governanceShared';

export type EditBoxTool = Extract<ActiveTool, { kind: 'edit_station_box' }>;
export type NudgeResult = {
  valid: boolean;
  tiles: TileCoord[];
  reason?: string;
  anchorX?: number;
  anchorY?: number;
  slide?: -1 | 0 | 1;
} | null;

const TIERS: PlatformTier[] = [1, 0, -1, -2, -3];

interface StationBoxTopPodProps {
  topOffsetPx?: number;
  stationNameValue: string;
  isSandbox: boolean;
  deltaCost: number;
  hasChanges: boolean;
  hasAtLeastOnePlatform: boolean;
  isDrafting: boolean;
  statusTone: string;
  statusText?: string;
  railSystem: EditBoxTool['railSystem'];
  defaultRouteColors?: DefaultRouteColors;
  onNameChange: (nextName: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const StationBoxTopPod: React.FC<StationBoxTopPodProps> = ({
  topOffsetPx,
  stationNameValue,
  isSandbox,
  deltaCost,
  hasChanges,
  hasAtLeastOnePlatform,
  isDrafting,
  statusTone,
  statusText,
  railSystem,
  defaultRouteColors,
  onNameChange,
  onCancel,
  onConfirm,
}) => {
  const cols = defaultRouteColors || DEFAULT_ROUTE_COLORS;
  const isLrtTool = railSystem === 'lrt_sc';
  const activeCol = isLrtTool ? cols.lrt : cols.subway;
  const lightInk = isLightHexColor(activeCol);
  return (
  <div
    style={{ ['--station-top' as string]: `${topOffsetPx ?? 74}px` }}
    className="fixed left-1/2 -translate-x-1/2 top-[calc(var(--station-top)+44px)] sm:top-[var(--station-top)] z-30 w-[calc(100vw-1rem)] max-w-[468px] pointer-events-auto"
  >
    <ConsolePlate
      surface="gunmetal"
      className="px-2.5 py-2 space-y-1.5 border-2"
      style={{ borderColor: activeCol }}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={`px-1.5 py-1 rounded text-[9.5px] font-extrabold uppercase tracking-wider shrink-0 leading-none ${
            lightInk ? 'text-slate-950' : 'text-white'
          }`}
          style={{
            background: `linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 50%, rgba(0,0,0,0.14) 100%), ${activeCol}`,
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.42), 0 1px 3px rgba(0,0,0,0.5)',
          }}
        >
          {isLrtTool ? 'LRT' : 'SUB'}
        </span>
        <Layers className="w-4 h-4 text-sky-300 shrink-0 hidden sm:block" />
        <input
          type="text"
          value={stationNameValue}
          onChange={(e) => onNameChange(e.target.value)}
          aria-label="Station Name"
          placeholder="Station Name"
          className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_5px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)] font-lcd text-xs text-[#7dff9b] placeholder:text-emerald-900 focus:outline-none focus:border-emerald-400/75"
        />
        {isSandbox ? (
          <LcdWell tone="amber" className="px-2 py-1 text-[10px] shrink-0">
            SANDBOX
          </LcdWell>
        ) : (
          <LcdWell className="px-2 py-1 text-[11px] shrink-0">
            ${deltaCost.toFixed(2)}M
          </LcdWell>
        )}
        <HardSwitchKey
          compact
          tone="dark"
          onClick={onCancel}
          aria-label="Cancel Station Editor"
          title="Cancel"
          className="shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Cancel</span>
        </HardSwitchKey>
        <HardSwitchKey
          compact
          tone="emerald"
          active={hasChanges && hasAtLeastOnePlatform}
          disabled={!hasChanges || !hasAtLeastOnePlatform}
          onClick={onConfirm}
          className="shrink-0"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{isDrafting ? 'Add' : 'Done'}</span>
        </HardSwitchKey>
      </div>

      <div
        className={`px-2 py-1 rounded-md bg-[#0b1016] border border-zinc-950/90 text-[10.5px] font-medium truncate ${statusTone}`}
        title={statusText}
      >
        {statusText}
      </div>
    </ConsolePlate>
  </div>
  );
};

interface StationBoxBottomLeftPodProps {
  tool: EditBoxTool;
  tier: PlatformTier;
  spec: (typeof STATION_TIER_COSTS)[PlatformTier];
  tierPlats: StationPlatform[];
  savedPlatIds: Set<string>;
  selectedDraftPlat: StationPlatform | null;
  defaultRouteColors?: DefaultRouteColors;
  hasShaftHere: boolean;
  wasSavedShaft: boolean;
  maxAllowed: number;
  showDPad: boolean;
  canUpgradeShaftToPlatform: boolean;
  validationValid: boolean;
  isSandbox: boolean;
  targetOri: 'H' | 'V';
  targetAnchorX: number;
  targetAnchorY: number;
  newAboveGroundLayout: PlatformLayoutType;
  nudgeUp: NudgeResult;
  nudgeDown: NudgeResult;
  nudgeLeft: NudgeResult;
  nudgeRight: NudgeResult;
  rotateRes: { valid: boolean; reason?: string } | null;
  onSelectTier: (t: PlatformTier) => void;
  onSelectDraftPlatform: (plat: StationPlatform) => void;
  onRemoveDraftPlatform: (platId: string) => void;
  onRemoveDraftShaft: (shTier: -1 | -2) => void;
  onNudge: (res: NudgeResult) => void;
  onRotate: () => void;
  onSetLayout: (lay: PlatformLayoutType) => void;
  onAddPlatform: (fromShaftUpgrade: boolean) => void;
  onReserveShaft: () => void;
  onStartSecondPlatform: () => void;
}

export const StationBoxBottomLeftPod: React.FC<StationBoxBottomLeftPodProps> = ({
  tool,
  tier,
  spec,
  tierPlats,
  savedPlatIds,
  selectedDraftPlat,
  defaultRouteColors,
  hasShaftHere,
  wasSavedShaft,
  maxAllowed,
  showDPad,
  canUpgradeShaftToPlatform,
  validationValid,
  isSandbox,
  targetOri,
  targetAnchorX,
  targetAnchorY,
  newAboveGroundLayout,
  nudgeUp,
  nudgeDown,
  nudgeLeft,
  nudgeRight,
  rotateRes,
  onSelectTier,
  onSelectDraftPlatform,
  onRemoveDraftPlatform,
  onRemoveDraftShaft,
  onNudge,
  onRotate,
  onSetLayout,
  onAddPlatform,
  onReserveShaft,
  onStartSecondPlatform,
}) => (
  <div className="fixed left-2.5 sm:left-4 bottom-[62px] sm:bottom-3.5 z-30 w-[calc(100vw-1.25rem)] max-w-[356px] pointer-events-auto">
    <ConsolePlate surface="gunmetal" className="p-2.5 space-y-2">
      {/* Depth Strip (+1 / 0 / -1 / -2 / -3) */}
      <div className="grid grid-cols-5 gap-1">
        {TIERS.map((t) => {
          const count = tool.draftPlatforms.filter((p) => p.tier === t).length;
          const isShaft = (t === -1 || t === -2) && tool.draftShafts.includes(t);
          const maxTierCount = getMaxPlatformsForTier(tool.draftPlatforms, tool.draftShafts, t);
          const isSelected = tier === t;
          const shortTag = t > 0 ? `+${t}` : `${t}`;
          return (
            <HardSwitchKey
              key={t}
              compact
              tone={isSelected ? 'frost' : 'dark'}
              active={isSelected}
              onClick={() => onSelectTier(t)}
              className="flex-col min-h-[42px] py-1 px-1 gap-0.5 leading-none"
              title={STATION_TIER_COSTS[t].label}
            >
              <span className="text-[11px] font-extrabold">{shortTag}</span>
              <span
                className={`font-lcd text-[9px] ${
                  isSelected
                    ? 'text-slate-900 font-bold'
                    : count > 0
                    ? 'text-emerald-300'
                    : isShaft
                    ? 'text-cyan-300'
                    : 'text-slate-400'
                }`}
              >
                {isShaft ? '1×1 E' : `${count}/${Math.max(1, maxTierCount)}`}
              </span>
            </HardSwitchKey>
          );
        })}
      </div>

      {/* Existing / Drafted Platforms & Shafts on Selected Tier (Enamel LRT | Subway Columns) */}
      {(tierPlats.length > 0 || hasShaftHere) && (
        <div className="space-y-1.5 max-h-[112px] overflow-y-auto">
          {tierPlats.length > 0 &&
            (() => {
              const cols = defaultRouteColors || DEFAULT_ROUTE_COLORS;
              const columns = [
                {
                  key: 'lrt',
                  label: 'LRT / SC',
                  color: cols.lrt,
                  items: tierPlats
                    .map((p, idx) => ({ p, idx }))
                    .filter(({ p }) => p.railSystem === 'light_rail'),
                },
                {
                  key: 'subway',
                  label: 'Subway',
                  color: cols.subway,
                  items: tierPlats
                    .map((p, idx) => ({ p, idx }))
                    .filter(({ p }) => p.railSystem !== 'light_rail'),
                },
              ];
              return (
                <div className="grid grid-cols-2 gap-1.5">
                  {columns.map((col) => {
                    const lightInk = isLightHexColor(col.color);
                    return (
                      <div
                        key={col.key}
                        className="rounded-lg border-2 overflow-hidden bg-[#0c1117] flex flex-col"
                        style={{
                          borderColor: col.color,
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 5px rgba(0,0,0,0.45)',
                        }}
                      >
                        <div
                          className={`px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider flex items-center justify-between ${
                            lightInk ? 'text-slate-950' : 'text-white'
                          }`}
                          style={{
                            background: `linear-gradient(180deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.14) 100%), ${col.color}`,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.38)',
                          }}
                        >
                          <span>{col.label}</span>
                          <span className="font-lcd text-[8.5px] opacity-85">
                            {col.items.length}
                          </span>
                        </div>
                        <div className="p-1 space-y-1 flex-1">
                          {col.items.length === 0 ? (
                            <div className="py-1 text-center text-[9px] text-slate-500">None</div>
                          ) : (
                            col.items.map(({ p, idx }) => {
                              const isSaved = savedPlatIds.has(p.id);
                              const isActive = selectedDraftPlat?.id === p.id;
                              return (
                                <div
                                  key={p.id}
                                  className={`px-1.5 py-1 rounded border flex items-center justify-between gap-1 text-[9.5px] transition ${
                                    isActive
                                      ? 'bg-[#1a293a] border-white/80 text-white'
                                      : 'bg-[#141b24] border-zinc-950/90 text-slate-300'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={isSaved}
                                    onClick={() => !isSaved && onSelectDraftPlatform(p)}
                                    className="flex-1 min-w-0 text-left truncate disabled:cursor-default"
                                  >
                                    #{idx + 1} {p.orientation === 'H' ? '3×1' : '1×3'}{' '}
                                    {isSaved ? '· Built' : isActive ? '· Edit' : '· Tap'}
                                  </button>
                                  {!isSaved && (
                                    <button
                                      type="button"
                                      onClick={() => onRemoveDraftPlatform(p.id)}
                                      className="text-rose-400 hover:text-rose-300 p-0.5 shrink-0"
                                      title="Remove draft platform"
                                      aria-label="Remove draft platform"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

          {hasShaftHere && (
            <div className="px-2 py-1 rounded-lg bg-[#0e2026] border border-cyan-500/45 flex items-center justify-between gap-1.5 text-[10.5px] text-cyan-200">
              <span className="truncate">
                1×1 Shaft ({wasSavedShaft ? 'Roughed-In · 60%' : 'Draft'})
              </span>
              {!wasSavedShaft && (tier === -1 || tier === -2) && (
                <button
                  type="button"
                  onClick={() => onRemoveDraftShaft(tier)}
                  className="text-rose-400 hover:text-rose-300 p-0.5 shrink-0"
                  title="Remove draft shaft"
                  aria-label="Remove draft shaft"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 44px 4-Way D-Pad + Center Rotate + Platform Controls */}
      {showDPad && (
        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center gap-2.5`}>
          {/* 44px D-Pad */}
          <div className="grid grid-cols-3 gap-1 shrink-0">
            <div />
            <HardSwitchKey
              tone={nudgeUp?.valid ? 'dark' : 'dark'}
              disabled={!nudgeUp?.valid}
              onClick={() => onNudge(nudgeUp)}
              className="w-[44px] h-[44px] min-h-[44px] p-0"
              title={nudgeUp?.valid ? 'Shift North (↑)' : nudgeUp?.reason}
              aria-label="Shift platform North"
            >
              <ArrowUp className="w-4 h-4" />
            </HardSwitchKey>
            <div />

            <HardSwitchKey
              tone="dark"
              disabled={!nudgeLeft?.valid}
              onClick={() => onNudge(nudgeLeft)}
              className="w-[44px] h-[44px] min-h-[44px] p-0"
              title={nudgeLeft?.valid ? 'Shift West (←)' : nudgeLeft?.reason}
              aria-label="Shift platform West"
            >
              <ArrowLeft className="w-4 h-4" />
            </HardSwitchKey>
            <HardSwitchKey
              tone="frost"
              active={Boolean(rotateRes?.valid)}
              disabled={!rotateRes?.valid}
              onClick={onRotate}
              className="w-[44px] h-[44px] min-h-[44px] p-0"
              title={rotateRes?.valid ? 'Rotate 90° (3×1 ↔ 1×3)' : rotateRes?.reason}
              aria-label="Rotate platform 90 degrees"
            >
              <RotateCw className="w-4 h-4" />
            </HardSwitchKey>
            <HardSwitchKey
              tone="dark"
              disabled={!nudgeRight?.valid}
              onClick={() => onNudge(nudgeRight)}
              className="w-[44px] h-[44px] min-h-[44px] p-0"
              title={nudgeRight?.valid ? 'Shift East (→)' : nudgeRight?.reason}
              aria-label="Shift platform East"
            >
              <ArrowRight className="w-4 h-4" />
            </HardSwitchKey>

            <div />
            <HardSwitchKey
              tone="dark"
              disabled={!nudgeDown?.valid}
              onClick={() => onNudge(nudgeDown)}
              className="w-[44px] h-[44px] min-h-[44px] p-0"
              title={nudgeDown?.valid ? 'Shift South (↓)' : nudgeDown?.reason}
              aria-label="Shift platform South"
            >
              <ArrowDown className="w-4 h-4" />
            </HardSwitchKey>
            <div />
          </div>

          {/* Right Info & Action Stack */}
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={ENGRAVED_ON_GUNMETAL_STYLE}>
              {selectedDraftPlat ? 'Move Platform' : 'New Platform'}
            </div>
            <div className="font-lcd text-[10.5px] text-slate-300 truncate">
              {targetOri === 'H' ? 'Horiz 3×1' : 'Vert 1×3'} · ({targetAnchorX},{targetAnchorY})
            </div>

            {tier >= 0 && (
              <div className="grid grid-cols-2 gap-1">
                {(['island', 'side'] as const).map((lay) => {
                  const activeLayout = selectedDraftPlat
                    ? (selectedDraftPlat.layout || 'island') === lay
                    : newAboveGroundLayout === lay;
                  return (
                    <HardSwitchKey
                      key={lay}
                      compact
                      tone={activeLayout ? 'emerald' : 'dark'}
                      active={activeLayout}
                      onClick={() => onSetLayout(lay)}
                      className="text-[10px] px-1.5"
                    >
                      {lay === 'island' ? 'Island' : 'Side'}
                    </HardSwitchKey>
                  );
                })}
              </div>
            )}

            {!selectedDraftPlat && (
              <div className="space-y-1">
                {canUpgradeShaftToPlatform ? (
                  <HardSwitchKey
                    compact
                    tone="amber"
                    active={validationValid}
                    disabled={!validationValid}
                    onClick={() => onAddPlatform(true)}
                    className="w-full"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Upgrade Shaft
                      {isSandbox
                        ? ''
                        : ` ($${(wasSavedShaft
                            ? spec.upgradeShaftCost
                            : spec.firstPlatformCost
                          ).toFixed(2)}M)`}
                    </span>
                  </HardSwitchKey>
                ) : (
                  <HardSwitchKey
                    compact
                    tone="frost"
                    active={validationValid}
                    disabled={!validationValid}
                    onClick={() => onAddPlatform(false)}
                    className="w-full"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Add {tierPlats.length === 1 ? '2nd ' : ''}3×1
                      {isSandbox
                        ? ''
                        : ` ($${(tierPlats.length === 0
                            ? spec.firstPlatformCost
                            : spec.secondPlatformCost
                          ).toFixed(2)}M)`}
                    </span>
                  </HardSwitchKey>
                )}

                {(tier === -1 || tier === -2) && tierPlats.length === 0 && !hasShaftHere && (
                  <HardSwitchKey
                    compact
                    tone="dark"
                    onClick={onReserveShaft}
                    className="w-full text-cyan-300"
                    title="Roughed-in 1×1 elevator shaft to unlock deeper tiers"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                    <span>1×1 Shaft{isSandbox ? '' : ` ($${spec.shaftCost.toFixed(1)}M)`}</span>
                  </HardSwitchKey>
                )}
              </div>
            )}

            {selectedDraftPlat && tierPlats.length < maxAllowed && (
              <HardSwitchKey
                compact
                tone="frost"
                active
                onClick={onStartSecondPlatform}
                className="w-full"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>2nd 3×1</span>
              </HardSwitchKey>
            )}
          </div>
        </div>
      )}

      {!showDPad && selectedDraftPlat && tierPlats.length < maxAllowed && (
        <HardSwitchKey
          compact
          tone="frost"
          active
          onClick={onStartSecondPlatform}
          className="w-full"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add 2nd 3×1 Platform on {spec.label}</span>
        </HardSwitchKey>
      )}
    </ConsolePlate>
  </div>
);

interface StationBoxAmenitiesPodProps {
  amenitiesOpen: boolean;
  isSandbox: boolean;
  draftWashrooms: StationWashroom[];
  draftRetail: RetailSpace[];
  savedWcIds: Set<string>;
  savedRetailIds: Set<string>;
  wcTierChoices: PlatformTier[];
  retailChoices: ReturnType<typeof computeStationRetailSlotSpecs>;
  onToggleOpen: (open: boolean) => void;
  onToggleWashroom: (wcTier: PlatformTier) => void;
  onToggleRetail: (slot: ReturnType<typeof computeStationRetailSlotSpecs>[number]) => void;
}

export const StationBoxAmenitiesPod: React.FC<StationBoxAmenitiesPodProps> = ({
  amenitiesOpen,
  isSandbox,
  draftWashrooms,
  draftRetail,
  savedWcIds,
  savedRetailIds,
  wcTierChoices,
  retailChoices,
  onToggleOpen,
  onToggleWashroom,
  onToggleRetail,
}) => (
  <div className="fixed right-2.5 sm:right-4 bottom-2.5 sm:bottom-3.5 z-30 pointer-events-auto flex items-end justify-end">
    {!amenitiesOpen ? (
      <ConsolePlate surface="gunmetal" className="p-1 flex items-center gap-1">
        <HardSwitchKey
          tone="dark"
          onClick={() => onToggleOpen(true)}
          aria-expanded={false}
          aria-label="Open station amenities pullout"
          className="min-h-[40px] px-2.5 gap-1.5"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-sky-300" />
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-200">
            Amenities
          </span>
          <LcdWell tone="amber" className="px-1.5 py-0.5 text-[10px]">
            {draftWashrooms.length} WC · {draftRetail.length}/9
          </LcdWell>
        </HardSwitchKey>
      </ConsolePlate>
    ) : (
      <ConsolePlate
        surface="gunmetal"
        className="p-2.5 w-[min(calc(100vw-1.25rem),384px)] space-y-2 transition-all duration-150"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="text-[10.5px] font-extrabold uppercase tracking-wider truncate"
              style={ENGRAVED_ON_GUNMETAL_STYLE}
            >
              Amenities · WC &amp; Shop
            </span>
            <LcdWell tone="amber" className="px-1.5 py-0.5 text-[10px] shrink-0">
              {draftWashrooms.length} WC · {draftRetail.length}/9
            </LcdWell>
          </div>
          <HardSwitchKey
            compact
            tone="dark"
            onClick={() => onToggleOpen(false)}
            aria-expanded={true}
            aria-label="Collapse station amenities pullout"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </HardSwitchKey>
        </div>

        {/* WC Row */}
        <div className="flex flex-wrap gap-1">
          {wcTierChoices.map((wcT) => {
            const wcHere = draftWashrooms.find((w) => w.tier === wcT);
            const locked = Boolean(wcHere && savedWcIds.has(wcHere.id));
            return (
              <HardSwitchKey
                key={wcT}
                compact
                tone={wcHere ? 'frost' : 'dark'}
                active={Boolean(wcHere)}
                disabled={locked}
                onClick={() => onToggleWashroom(wcT)}
                className="text-[10px]"
              >
                <Toilet className="w-3 h-3 shrink-0" />
                <span>
                  {wcHere ? '✓ ' : '+ '}
                  {wcT === 0 ? 'L0 WC' : `${wcT > 0 ? `+${wcT}` : wcT} WC`}
                  {locked
                    ? ' (Built)'
                    : isSandbox
                    ? ''
                    : ` ($${(INFRA_SPECS.public_washroom.cost ?? 0.45).toFixed(2)}M)`}
                </span>
              </HardSwitchKey>
            );
          })}
        </div>

        {/* Retail Bays Row */}
        <div className="flex flex-wrap gap-1 max-h-[80px] overflow-y-auto">
          {retailChoices.map((slot) => {
            const built = draftRetail.find((r) => r.slotKey === slot.slotKey);
            const locked = Boolean(built && savedRetailIds.has(built.id));
            const nextThresh = getRetailThreshold(draftRetail.length);
            return (
              <HardSwitchKey
                key={slot.slotKey}
                compact
                tone={built ? 'amber' : 'dark'}
                active={Boolean(built)}
                disabled={locked || (!built && draftRetail.length >= 9)}
                onClick={() => onToggleRetail(slot)}
                title={`Opens at ${nextThresh.toLocaleString()} pax/day (30d streak)`}
                className="text-[10px]"
              >
                <Store className="w-3 h-3 shrink-0" />
                <span>
                  {built ? (built.status === 'active' ? '★ ' : '○ ') : '+ '}
                  {slot.isSameLevelTransfer
                    ? 'Xfer Shop'
                    : slot.tier === 0
                    ? 'L0 Shop'
                    : `${slot.tier} Shop`}
                </span>
              </HardSwitchKey>
            );
          })}
        </div>
      </ConsolePlate>
    )}
  </div>
);
