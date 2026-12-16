import React, { useMemo, useState } from 'react';
import { GameState, TileCoord } from '../types/game';
import {
  evaluateTutorialSteps,
  TUTORIAL_MODULE_META,
  TUTORIAL_MODULE_ORDER,
  TutorialModuleId,
  TutorialSession,
} from '../engine/tutorial';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Compass,
  GraduationCap,
  SkipForward,
  X,
} from 'lucide-react';
import { ConsolePlate, HardSwitchKey, RubberKey } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';

interface TutorialTrackerProps {
  gameState: GameState;
  session: TutorialSession;
  onLocateTile: (x: number, y: number) => void;
  onSwitchModule: (mod: TutorialModuleId) => void;
  onSkipStep: () => void;
  onExitTutorial: () => void;
}

export const TutorialTracker: React.FC<TutorialTrackerProps> = ({
  gameState,
  session,
  onLocateTile,
  onSwitchModule,
  onSkipStep,
  onExitTutorial,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const steps = useMemo(
    () => evaluateTutorialSteps(gameState, session),
    [gameState, session]
  );

  const effectiveCompletedCount = useMemo(() => {
    let done = 0;
    steps.forEach((s, idx) => {
      if (s.completed || idx < session.skippedCount) done++;
    });
    return done;
  }, [steps, session.skippedCount]);

  const activeStepIdx = useMemo(() => {
    const firstIncomplete = steps.findIndex(
      (s, idx) => !s.completed && idx >= session.skippedCount
    );
    return firstIncomplete;
  }, [steps, session.skippedCount]);

  const allDone = activeStepIdx === -1;
  const currentStep = activeStepIdx >= 0 ? steps[activeStepIdx] : null;
  const meta = TUTORIAL_MODULE_META[session.currentModule];
  const modIdx = TUTORIAL_MODULE_ORDER.indexOf(session.currentModule);
  const nextModule =
    modIdx >= 0 && modIdx + 1 < TUTORIAL_MODULE_ORDER.length
      ? TUTORIAL_MODULE_ORDER[modIdx + 1]
      : null;

  return (
    <div className="fixed left-2.5 sm:left-4 top-[116px] sm:top-[110px] z-20 pointer-events-auto w-[calc(100vw-1.25rem)] max-w-[304px]">
      <ConsolePlate surface="gunmetal" className="overflow-hidden border-sky-400/55">
        {/* Header Bar */}
        <div className="px-3 py-2 bg-[#12171e] border-b border-zinc-950/90 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            <GraduationCap className="w-4 h-4 text-sky-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-white truncate">
                Tutorial · {meta.title}
              </div>
              <div className="text-[10px] font-lcd" style={ENGRAVED_ON_GUNMETAL_STYLE}>
                Step {Math.min(effectiveCompletedCount + (allDone ? 0 : 1), steps.length)} of {steps.length}
                {session.mode === 'all' ? ` · Mod ${modIdx + 1}/4` : ''}
              </div>
            </div>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-300 shrink-0 ml-auto" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-300 shrink-0 ml-auto" />
            )}
          </button>

          <HardSwitchKey
            compact
            tone="cherry"
            onClick={onExitTutorial}
            className="min-h-[28px] w-7 px-0 shrink-0"
            title="Exit Tutorial (keep playing sandbox)"
            aria-label="Exit Tutorial"
          >
            <X className="w-3.5 h-3.5" />
          </HardSwitchKey>
        </div>

        {!collapsed && (
          <div className="p-2.5 space-y-2.5 max-h-[54vh] overflow-y-auto">
            {/* Sub-Module Switcher */}
            <div className="p-1 rounded-xl bg-[#0e1319] border border-zinc-950/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.75)] grid grid-cols-4 gap-1">
              {TUTORIAL_MODULE_ORDER.map((m) => (
                <RubberKey
                  key={m}
                  compact
                  active={session.currentModule === m}
                  onClick={() => onSwitchModule(m)}
                  className="min-h-[30px] px-1 text-[10px]"
                >
                  {m === 'lrt' ? 'LRT' : m === 'bus' ? 'Bus' : m === 'streetcar' ? 'Tram' : 'Metro'}
                </RubberKey>
              ))}
            </div>

            {/* Step Progress Checklist */}
            <div className="space-y-1.5">
              {steps.map((step, idx) => {
                const isDone = step.completed || idx < session.skippedCount;
                const isCurrent = idx === activeStepIdx;
                return (
                  <div
                    key={step.id}
                    className={`p-2 rounded-lg border transition ${
                      isDone
                        ? 'bg-[#0b1912] border-emerald-500/40 text-emerald-200'
                        : isCurrent
                        ? 'bg-[#12202d] border-sky-400/70 text-white shadow-[0_0_8px_rgba(56,189,248,0.16)]'
                        : 'bg-[#12171e] border-zinc-950/90 text-slate-400'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            isCurrent ? 'text-sky-300' : 'text-slate-600'
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold leading-snug">
                          {idx + 1}. {step.title}
                        </div>
                        {isCurrent && (
                          <p className="mt-1 text-[10.5px] text-slate-300 leading-snug">
                            {step.instruction}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Step Hint / Skip / Module Advance Actions */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-zinc-950/90">
              {currentStep?.hintTile ? (
                <HardSwitchKey
                  compact
                  tone="frost"
                  active
                  onClick={() =>
                    onLocateTile(
                      (currentStep.hintTile as TileCoord).x,
                      (currentStep.hintTile as TileCoord).y
                    )
                  }
                  className="text-[10.5px] whitespace-nowrap"
                >
                  <Compass className="w-3 h-3" />
                  <span>{currentStep.hintActionLabel || 'Locate'}</span>
                </HardSwitchKey>
              ) : (
                <span className="text-[10px] font-lcd text-slate-400">
                  {allDone ? 'Module complete' : 'Auto-checks live'}
                </span>
              )}

              {!allDone ? (
                <HardSwitchKey
                  compact
                  tone="dark"
                  onClick={onSkipStep}
                  className="text-[10.5px] whitespace-nowrap"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Skip Step</span>
                </HardSwitchKey>
              ) : nextModule ? (
                <HardSwitchKey
                  compact
                  tone="emerald"
                  active
                  onClick={() => onSwitchModule(nextModule)}
                  className="text-[11px] whitespace-nowrap"
                >
                  <span>Next: {TUTORIAL_MODULE_META[nextModule].modeTag}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </HardSwitchKey>
              ) : (
                <HardSwitchKey
                  compact
                  tone="emerald"
                  active
                  onClick={onExitTutorial}
                  className="text-[11px] whitespace-nowrap"
                >
                  Finish All Tutorials
                </HardSwitchKey>
              )}
            </div>
          </div>
        )}
      </ConsolePlate>
    </div>
  );
};
