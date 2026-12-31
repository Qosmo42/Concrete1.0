export * from './types';
export * from './catalogMapper';
export * from './componentLessons';
export * from './lessonPhysics';
export * from './instrumentLessons';
export * from './subModelCatalog';
export * from './advancedGuidesExtended';

import { registerLearningRuntime } from '../../store/helpers/learningBridge';
import { getComponentLesson, getDefaultControlsForLesson } from './componentLessons';
import { evaluateComponentLessonPhysics } from './lessonPhysics';
import { getInstrumentTutorial } from './instrumentLessons';

// Register synchronously whenever the lazy `learning-studio` chunk (or Vitest) loads this module
registerLearningRuntime({
  getComponentLesson,
  getDefaultControlsForLesson,
  evaluateComponentLessonPhysics,
  getInstrumentTutorial,
});
