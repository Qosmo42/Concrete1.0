/**
 * CircuitLoft — Learning Studio Catalog-to-Lesson Mapper Re-export
 *
 * The canonical zero-heavy-import implementation lives in `src/core/catalog.ts`
 * so `studio-store` and `LabsModal` never statically pull the lazy `learning-studio` chunk.
 */

export { getLearningLessonIdForCatalogId } from '../catalog';
