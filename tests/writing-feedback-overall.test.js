// The writing studio scores a submission from `scores.overall` only
// (resolveOverallScore). A model that returns sub-scores but omits `overall`
// used to pass validation and then render as unscored, so the learner got no
// mark for work the AI had in fact graded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWritingFeedback } from '../src/lib/aiValidate.js';

const writing = (scores) => ({ corrections: 'a', strengths: [], suggestions: [], scores });

test('validateWritingFeedback supplies overall when the model omits it', () => {
  const r = validateWritingFeedback(writing({ grammar: 72, fluency: 80 }));
  assert.equal(r.ok, true);
  assert.equal(r.scores.grammar, 72);
  assert.equal(r.scores.overall, 72, 'the first valid score is the documented fallback');
});

test('validateWritingFeedback still rejects a payload with no usable score', () => {
  assert.equal(validateWritingFeedback(writing({ grammar: null })).ok, false);
});
