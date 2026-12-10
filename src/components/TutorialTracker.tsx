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
    <div className="fixed left-2.5 sm:left-4 top-[116px] sm:top-[110px] z-20 pointer-events-auto w-[calc(100vw-1.25rem)] max-w-[300px]">
      <div className="bg-slate-900/95 backdrop-blur-md border border-sky-500/45 rounded-xl shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="px-3 py-2 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <GraduationCap className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-white truncate">
                Tutorial · {meta.title}
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                Step {Math.min(effectiveCompletedCount + (allDone ? 0 : 1), steps.length)} of {steps.length}
                {session.mode === 'all' ? ` · Module ${modIdx + 1}/4` : ''}
              </div>
            </div>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-auto" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-auto" />
            )}
          </button>

          <button
            type="button"
            onClick={onExitTutorial}
            className="w-6 h-6 rounded-md bg-slate-800 hover:bg-rose-900/70 text-slate-300 hover:text-rose-200 flex items-center justify-center shrink-0"
            title="Exit Tutorial (keep playing sandbox)"
            aria-label="Exit Tutorial"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {!collapsed && (
          <div className="p-3 space-y-2.5 max-h-[54vh] overflow-y-auto">
            {/* Sub-Module Switcher in Play All or direct jump */}
            <div className="grid grid-cols-4 gap-1">
              {TUTORIAL_MODULE_ORDER.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSwitchModule(m)}
                  className={`min-h-[26px] px-1.5 rounded text-[10px] font-bold transition whitespace-nowrap ${
                    session.currentModule === m
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'lrt' ? 'LRT' : m === 'bus' ? 'Bus' : m === 'streetcar' ? 'Tram' : 'Metro'}
                </button>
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
                        ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                        : isCurrent
                        ? 'bg-sky-950/50 border-sky-400/60 text-white'
                        : 'bg-slate-950/60 border-slate-800/80 text-slate-400'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            isCurrent ? 'text-sky-400' : 'text-slate-600'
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
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-800">
              {currentStep?.hintTile ? (
                <button
                  type="button"
                  onClick={() => onLocateTile((currentStep.hintTile as TileCoord).x, (currentStep.hintTile as TileCoord).y)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10.5px] font-bold text-sky-300 flex items-center gap-1 whitespace-nowrap"
                >
                  <Compass className="w-3 h-3" />
                  <span>{currentStep.hintActionLabel || 'Locate'}</span>
                </button>
              ) : (
                <span className="text-[10px] text-slate-500">
                  {allDone ? 'Module complete' : 'Auto-checks live'}
                </span>
              )}

              {!allDone ? (
                <button
                  type="button"
                  onClick={onSkipStep}
                  className="min-h-[30px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10.5px] font-bold text-slate-300 flex items-center gap-1 whitespace-nowrap"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Skip Step</span>
                </button>
              ) : nextModule ? (
                <button
                  type="button"
                  onClick={() => onSwitchModule(nextModule)}
                  className="min-h-[32px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Next: {TUTORIAL_MODULE_META[nextModule].modeTag}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExitTutorial}
                  className="min-h-[32px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white whitespace-nowrap"
                >
                  Finish All Tutorials
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
