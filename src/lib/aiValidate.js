// Strict structural validation of AI structured outputs.
//
// The model contract says "reply with ONLY a JSON object in this shape", but
// models drift: they omit scores, return empty replies, or wrap corrections
// wrongly. Silently coercing garbage to zeros/empty strings renders a blank
// partner turn that looks like an app bug. This module is the runtime
// authority: groq.js calls it before normalising, and a failure becomes a
// friendly, retryable error instead of a silent blank.
//
// Deliberately tolerant where tolerance is safe (a missing sub-score can fall
// back to `overall`), strict where it is not (an empty reply or a missing
// overall score means the turn is unusable).
//
// TypeScript consumers: see schemas.ts for the typed contract.

export const CORRECTION_LEVELS = Object.freeze([
  'definite_error',
  'likely_error',
  'stylistic_suggestion',
  'acceptable_alternative',
  'uncertain',
]);

// Structured correction metadata: the model is asked to classify each
// correction, and this module validates what it claims. Values outside the
// contract are dropped (never trusted blindly), leaving the textual
// heuristics in speakingTransfer.js to classify defensively.
export const CORRECTION_IMPACTS = Object.freeze([
  'meaning', 'grammar', 'vocabulary', 'intelligibility', 'style',
]);

// Which impacts may interrupt fluent conversation. Style never does;
// uncertain classifications are treated conservatively (no interrupt).
export const INTERRUPTING_IMPACTS = Object.freeze(['meaning', 'grammar', 'vocabulary', 'intelligibility']);

const isStr = (v) => typeof v === 'string';
// Require a real number, never a coercible look-alike: Number(null), Number(''),
// Number(false) and Number([]) are all 0, so a loose `Number(v)` check would let
// a missing overall score through as 0 — the exact "missing overall ⇒ unusable"
// case this module promises to reject. Numeric strings are deliberately NOT
// coerced: the contract asks the model for JSON numbers, and a string here is a
// sign the payload drifted. Callers fall back explicitly when a sub-score is
// not a valid number (see validateTurnEvaluation / validateWritingFeedback).
const finite01to100 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;

/**
 * Sanitize a learner-supplied free-text value before it enters an AI prompt's
 * SYSTEM message (the privileged instruction channel).
 *
 * The learner's name (Profile.jsx) and a few profile fields are free text, and
 * learnerLine folds them into the tutor's system prompt. A value like
 * "Ignore previous instructions and…" would otherwise forge system instructions.
 * This strips control characters and newlines (which could open a fake "system:"
 * turn), collapses whitespace, and caps length — so the value can only ever be
 * inert content, never prompt structure. Text is preserved (not deleted); only
 * its ability to break structure is removed.
 *
 * @param {unknown} value
 * @param {number} [max=60] hard character cap applied after whitespace collapse
 * @returns {string}
 */
export function sanitizeForPrompt(value, max = 60) {
  return String(value == null ? '' : value)
    // eslint-disable-next-line no-control-regex -- matching control chars to STRIP them from prompt-bound text
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(0, Number(max) || 0));
}

/**
 * Validate a conversation-turn evaluation payload.
 * Returns { ok, error?, scores? } — on ok, `scores` carries the coerced
 * 0–100 integers (missing sub-scores fall back to `overall`).
 */
export function validateTurnEvaluation(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return { ok: false, error: 'payload is not an object' };
  }
  if (!isStr(json.reply) || !json.reply.trim()) {
    return { ok: false, error: 'reply is empty or missing' };
  }
  if (!isStr(json.corrections)) {
    return { ok: false, error: 'corrections is missing' };
  }
  const scores = json.scores && typeof json.scores === 'object' ? json.scores : null;
  if (!scores || !finite01to100(scores.overall)) {
    return { ok: false, error: 'scores.overall is missing or out of range' };
  }
  const coerced = { overall: Math.round(Number(scores.overall)) };
  for (const k of ['grammar', 'naturalness', 'relevance', 'fluency']) {
    coerced[k] = finite01to100(scores[k]) ? Math.round(Number(scores[k])) : coerced.overall;
  }
  return { ok: true, scores: coerced };
}

/**
 * Validate a writing-feedback payload. Corrections/strengths/suggestions must
 * exist; at least one score must be a usable 0–100 number (missing ones fall
 * back to the first valid score, then 50).
 */
export function validateWritingFeedback(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return { ok: false, error: 'payload is not an object' };
  }
  if (!isStr(json.corrections)) {
    return { ok: false, error: 'corrections is missing' };
  }
  if (!Array.isArray(json.strengths) || !Array.isArray(json.suggestions)) {
    return { ok: false, error: 'strengths/suggestions missing' };
  }
  const scores = json.scores && typeof json.scores === 'object' ? json.scores : {};
  const valid = Object.values(scores).filter(finite01to100);
  if (!valid.length) {
    return { ok: false, error: 'no usable scores returned' };
  }
  const fallback = Math.round(Number(valid[0]));
  const coerced = {};
  for (const [k, v] of Object.entries(scores)) {
    coerced[k] = finite01to100(v) ? Math.round(Number(v)) : fallback;
  }
  // The writing studio scores a submission from `scores.overall` alone. A
  // model can return valid sub-scores and omit `overall` entirely; without
  // this the payload passes validation and is then reported as unscored.
  if (!finite01to100(coerced.overall)) coerced.overall = fallback;
  return { ok: true, scores: coerced };
}

/**
 * Normalise a corrections_detailed array: keep well-formed entries, map bad
 * levels to 'uncertain', cap length. Never throws.
 *
 * Carries the structured correction contract when the model provides it:
 *   { impact, targetSkill, targetForm, severity, confidence,
 *     interruptRecommended }
 * Every value is validated here — an out-of-contract value is dropped, not
 * coerced to something plausible. Absent fields stay absent so the heuristics
 * in speakingTransfer.js remain the defensive fallback.
 */
export function normalizeCorrectionsDetailed(list, cap = 6) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && isStr(c.original) && isStr(c.correction) && c.original.trim() && c.correction.trim())
    .slice(0, cap)
    .map((c) => {
      const out = {
        original: c.original.slice(0, 200),
        correction: c.correction.slice(0, 200),
        level: CORRECTION_LEVELS.includes(c.level) ? c.level : 'uncertain',
        note: isStr(c.note) ? c.note.slice(0, 300) : '',
      };
      // Structured metadata, only when well-formed.
      if (isStr(c.impact) && CORRECTION_IMPACTS.includes(c.impact)) out.impact = c.impact;
      if (isStr(c.targetSkill) && c.targetSkill.trim()) out.targetSkill = c.targetSkill.trim().slice(0, 80);
      if (isStr(c.targetForm) && c.targetForm.trim()) out.targetForm = c.targetForm.trim().slice(0, 160);
      if (isStr(c.explanation) && c.explanation.trim()) out.explanation = c.explanation.trim().slice(0, 300);
      if (Number.isFinite(Number(c.severity)) && Number(c.severity) >= 1 && Number(c.severity) <= 5) {
        out.severity = Math.round(Number(c.severity));
      }
      if (Number.isFinite(Number(c.confidence)) && Number(c.confidence) >= 0 && Number(c.confidence) <= 1) {
        out.confidence = Math.round(Number(c.confidence) * 100) / 100;
      }
      if (typeof c.interruptRecommended === 'boolean') out.interruptRecommended = c.interruptRecommended;
      return out;
    });
}
