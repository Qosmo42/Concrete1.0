/**
 * CircuitLoft — Zero-Dependency Learning Studio Runtime Bridge
 *
 * Allows `learningSlice.ts` inside the eagerly-loaded workbench store to call into
 * `src/core/learning/` synchronously once loaded (by the lazy `learning-studio` chunk
 * or by Vitest setup) WITHOUT introducing a static ES import from the initial workbench
 * bundle into `learning-studio`!
 */

import type {
  ComponentLesson,
  InstrumentTutorial,
  InstrumentTutorialId,
  LearningComponentId,
  LearningControlValues,
  LessonPhysicsOutput,
} from '../../core/learning';

export interface LearningRuntimeApi {
  getComponentLesson: (id: LearningComponentId) => ComponentLesson | undefined;
  getDefaultControlsForLesson: (lesson: ComponentLesson) => LearningControlValues;
  evaluateComponentLessonPhysics: (
    lessonId: LearningComponentId,
    controls: LearningControlValues,
    prev: LessonPhysicsOutput | null,
    dtSec: number
  ) => LessonPhysicsOutput;
  getInstrumentTutorial: (id: InstrumentTutorialId) => InstrumentTutorial | undefined;
}

let registeredRuntime: LearningRuntimeApi | null = null;

export function registerLearningRuntime(api: LearningRuntimeApi): void {
  registeredRuntime = api;
}

export function getLearningRuntime(): LearningRuntimeApi | null {
  return registeredRuntime;
}
