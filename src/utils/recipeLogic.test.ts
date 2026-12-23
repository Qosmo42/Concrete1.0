import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecipeMarkdown,
  countByQuantityLabel,
  extractTranscriptText,
  filterTimelineSegments,
  formatFileSize,
  formatTimestamp,
  inferQuantityLabelFromText,
  normalizeGeneratedRecipe,
  normalizeTranscriptionStatus,
  validateUploadUrl,
  validateVideoFile,
} from './recipeLogic';

test('formatTimestamp formats mm:ss and h:mm:ss cleanly', () => {
  assert.equal(formatTimestamp(0), '00:00');
  assert.equal(formatTimestamp(65), '01:05');
  assert.equal(formatTimestamp(3661), '1:01:01');
  assert.equal(formatTimestamp(-5), '00:00');
});

test('formatFileSize handles bytes, KB, and MB', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
});

test('validateVideoFile rejects non-MP4, empty, and oversized files', () => {
  assert.equal(validateVideoFile(null).valid, false);
  assert.equal(validateVideoFile({name: 'clip.mov', type: 'video/quicktime', size: 1000}).valid, false);
  assert.equal(validateVideoFile({name: 'clip.mp4', type: 'video/mp4', size: 0}).valid, false);
  assert.equal(
    validateVideoFile({name: 'huge.mp4', type: 'video/mp4', size: 600 * 1024 * 1024}).valid,
    false,
  );
  assert.equal(validateVideoFile({name: 'dadi_dal.mp4', type: 'video/mp4', size: 12 * 1024 * 1024}).valid, true);
});

test('validateUploadUrl allows only http and https schemes', () => {
  assert.equal(validateUploadUrl('https://bucket.s3.amazonaws.com/video.mp4'), true);
  assert.equal(validateUploadUrl('javascript:alert(1)'), false);
  assert.equal(validateUploadUrl('file:///etc/passwd'), false);
});

test('inferQuantityLabelFromText preserves uncertainty instead of inventing precision', () => {
  assert.equal(inferQuantityLabelFromText('thoda sa namak'), 'unknown');
  assert.equal(inferQuantityLabelFromText('ek chutki hing'), 'unknown');
  assert.equal(inferQuantityLabelFromText('approx 2 tbsp ghee'), 'estimated');
  assert.equal(inferQuantityLabelFromText('1 cup toor dal'), 'measured');
});

test('normalizeGeneratedRecipe marks no_vision_service when no visual observations were supplied', () => {
  const recipe = normalizeGeneratedRecipe(
    {
      title: 'Test Aloo Sabzi',
      ingredients: [{name: 'Salt', quantity: 'thoda sa'}],
      steps: [{title: 'Season', plain_instruction: 'Add salt to taste.', start_sec: 12, end_sec: 28}],
    },
    {
      title: 'Fallback Title',
      languageCode: 'hi-IN',
      transcript: 'thoda sa namak dal do',
      visualObservations: [],
    },
  );

  assert.equal(recipe.title, 'Test Aloo Sabzi');
  assert.equal(recipe.isDemo, false);
  assert.equal(recipe.visionServiceRan, false);
  assert.equal(recipe.ingredients[0].quantityLabel, 'unknown');
  assert.equal(recipe.steps[0].visualProvenance, 'no_vision_service');
  assert.match(recipe.steps[0].visualCue, /No vision service ran/i);
});

test('extractTranscriptText supports multiple FastAPI/Transcribe payload shapes', () => {
  assert.equal(extractTranscriptText({transcript: 'Namaste'}), 'Namaste');
  assert.equal(
    extractTranscriptText({results: {transcripts: [{transcript: 'Dal tadka'}]}}),
    'Dal tadka',
  );
  assert.equal(
    extractTranscriptText({segments: [{text: 'Pehle'}, {text: 'ghee dalo'}]}),
    'Pehle ghee dalo',
  );
});

test('normalizeTranscriptionStatus maps upstream states accurately', () => {
  assert.equal(normalizeTranscriptionStatus('COMPLETED'), 'completed');
  assert.equal(normalizeTranscriptionStatus('FAILED'), 'failed');
  assert.equal(normalizeTranscriptionStatus('IN_PROGRESS'), 'in_progress');
});

test('filterTimelineSegments and countByQuantityLabel behave deterministically', () => {
  const counts = countByQuantityLabel([
    {id: '1', name: 'Dal', quantityDisplay: '1 katori', quantityLabel: 'measured'},
    {id: '2', name: 'Ghee', quantityDisplay: 'about 2 tbsp', quantityLabel: 'estimated'},
    {id: '3', name: 'Hing', quantityDisplay: 'thoda sa', quantityLabel: 'unknown'},
  ]);
  assert.deepEqual(counts, {measured: 1, estimated: 1, unknown: 1});

  const segments = [
    {
      id: 's1',
      stepNumber: 1,
      startSec: 0,
      endSec: 15,
      speakerLabel: 'Dadi',
      originalQuoteHindi: 'Ek katori dal lo.',
      englishSummary: 'Take one katori dal.',
      visualObservation: 'No vision service ran.',
      visualProvenance: 'no_vision_service' as const,
      quantityLabel: 'measured' as const,
      hasUncertainty: false,
      cueTag: 'speech' as const,
      evidenceNote: 'Transcript only',
    },
    {
      id: 's2',
      stepNumber: 2,
      startSec: 16,
      endSec: 35,
      speakerLabel: 'Dadi',
      originalQuoteHindi: 'Thoda sa namak.',
      englishSummary: 'Add a little salt.',
      visualObservation: 'Salt added by fingers.',
      visualProvenance: 'sample_demo' as const,
      quantityLabel: 'unknown' as const,
      hasUncertainty: true,
      cueTag: 'uncertainty' as const,
      evidenceNote: 'Sample note',
    },
  ];
  assert.equal(filterTimelineSegments(segments, 'visual').length, 1);
  assert.equal(filterTimelineSegments(segments, 'uncertainty').length, 1);
  assert.equal(filterTimelineSegments(segments, 'all').length, 2);
});

test('buildRecipeMarkdown includes honest demo banner when isDemo is true', () => {
  const recipe = normalizeGeneratedRecipe(
    {title: 'Sample Khichdi', ingredients: [], steps: []},
    {title: 'Sample Khichdi', languageCode: 'hi-IN', transcript: '...', visualObservations: []},
  );
  const demo = {...recipe, isDemo: true};
  const md = buildRecipeMarkdown(demo);
  assert.match(md, /Demo Mode/i);
  assert.match(md, /Sample Khichdi/);
});
