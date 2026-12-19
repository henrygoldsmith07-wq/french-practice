import { useEffect, useMemo, useRef, useState } from 'react';
import { allEntries } from '../lib/vocab';
import { langCode as activeLangCode } from '../lib/i18n';
import { randomPoolSentence as randomSentence, toWords, diffWordsEq } from '../lib/sentences';
import { recordSkillScore, recordListeningGap, getSrs } from '../lib/storage';
import { newEncounterId } from '../lib/evidenceIdentity';
import { speak, stopSpeaking } from '../lib/tts';
import { Play, Volume, RefreshCw, Check } from './icons';
import { dictationSpeed, diacriticStrict, DICTATION_LEVELS } from '../lib/dictationProgression';
import { getMetrics, getReviewEvents } from '../lib/storage';
import { listeningDifficultyLadder } from '../lib/learningAdaptation';
import { SECTION_LABEL_SM } from '../components/classNames.js';

// An accent-stripped comparison, for the levels the header labels "lenient".
const foldAccents = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '');

// The recorded verdict in words, shared by the visible result and the
// screen-reader status region so the two can never drift apart.
function resultCopy(result) {
  if (!result) return '';
  const verdict = result.accuracy === 100
    ? 'Perfect ear.'
    : result.accuracy >= 70
      ? 'Well heard.'
      : 'Tricky one — replay and compare.';
  return `${result.accuracy} percent. ${verdict} Plus ${result.gained} XP.`;
}

// Dictée: pure listening drill. The app speaks a French sentence the learner
// cannot see; they type what they heard and get a word-level diff + accuracy
// score. Everything runs locally (TTS + diff) — no API calls.

export default function Dictation({ ttsRate, level: cefr = 'B1', onXp, onActivity, sessionMode, onDone }) {
  const level = (() => {
    try {
      return listeningDifficultyLadder({ level: cefr, srs: getSrs(), entries: allEntries(), metrics: getMetrics(), reviewEvents: getReviewEvents() }).stage;
    } catch { return 1; }
  })();
  const lvlMeta = DICTATION_LEVELS.find(l=> l.id===level) || DICTATION_LEVELS[0];
  const speed = dictationSpeed(level);
  const strict = diacriticStrict(level);
  // One arbitrary sentence from the shared pool, at EVERY level. The level
  // changes only TTS speed and accent strictness — it never changes the kind
  // of content. The labels in DICTATION_LEVELS now say exactly that, rather
  // than promising word/chunk/sentence/paragraph/authentic tiers we never
  // delivered.
  const [sentence, setSentence] = useState(() => randomSentence());
  const [input, setInput] = useState('');
  const [played, setPlayed] = useState(false);
  const [result, setResult] = useState(null); // { hits, targetTokens, accuracy, gained }

  const playRef = useRef(null);
  const inputRef = useRef(null);
  const resultRef = useRef(null);
  const focusTransitionRef = useRef({ played, result });

  // Leaving mid-playback must not keep speaking over the next screen.
  useEffect(() => () => stopSpeaking(), []);

  // Keep keyboard focus with the learner through each transition. Check
  // unmounts the textarea and its button; Next sentence unmounts the result
  // and remounts a disabled textarea. Comparing the last transition makes
  // mount replay a no-op, including React StrictMode.
  useEffect(() => {
    const previous = focusTransitionRef.current;
    if (previous.played === played && previous.result === result) return;
    focusTransitionRef.current = { played, result };
    if (result) resultRef.current?.focus();
    else if (played && !previous.played) inputRef.current?.focus();
    else if (!played && previous.played) playRef.current?.focus();
  }, [played, result]);

  const targetWords = useMemo(() => sentence.text.split(/\s+/), [sentence]);

  const play = (slow) => {
    stopSpeaking();
    const rate = slow ? Math.min(ttsRate, 0.75) : Math.min(ttsRate, speed);
    speak(sentence.text, { rate });
    setPlayed(true);
  };

  const check = () => {
    const target = toWords(sentence.text);
    // The header told the learner "accents lenient" at levels 1–3 and "accents
    // strict" from 4, but `strict` was computed and then passed NOWHERE:
    // `diffWords` compares words exactly, so a beginner typing `ca va` for
    // `ça va` lost the whole word and scored 0/3 on a sentence they had
    // correctly transcribed. Either the label was a lie or the grading was;
    // now the label is the behaviour.
    const eq = strict
      ? (a, b) => a === b
      : (a, b) => foldAccents(a) === foldAccents(b);
    const hits = diffWordsEq(target, toWords(input), eq);
    const matched = hits.filter(Boolean).length;
    const accuracy = Math.round((matched / Math.max(1, target.length)) * 100);
    const gained = Math.max(1, Math.round(accuracy / 10));
    // One dictation round = one presentation of one sentence = one encounter;
    // minted once so every store recording this attempt cites the same id.
    const encounterId = newEncounterId();
    recordListeningGap(sentence.id || sentence.text, {
      label: sentence.text,
      score: accuracy,
      source: 'dictation',
      context: { missedWords: target.filter((_, index) => !hits[index]).slice(0, 8) },
      encounterId,
      activityId: sentence.id || sentence.text,
    });
    onXp(gained);
    onActivity?.({ type: 'dictation', accuracy, score: accuracy, mode: 'dictation', label: 'Dictée', encounterId, activityId: sentence.id || sentence.text });
    recordSkillScore('listening', accuracy);
    setResult({ hits, accuracy, gained });
  };

  const next = () => {
    stopSpeaking();
    setSentence(randomSentence(sentence.text));
    setInput('');
    setPlayed(false);
    setResult(null);
  };

  // Map normalized-hit flags back onto the display words (both arrays align
  // 1:1 because toWords only strips punctuation, never merges words).
  const displayHits = useMemo(() => {
    if (!result) return null;
    let k = 0;
    return targetWords.map((w) => (toWords(w).length ? result.hits[(k += 1) - 1] : true));
  }, [result, targetWords]);

  return (
    <div className="h-full overflow-y-auto nice-scroll px-4 py-6">
      <div className="max-w-lg mx-auto space-y-5 text-center">
        <div>
          <h2 className="text-lg font-semibold text-ink">Dictée</h2>
          <p className="text-xs text-ink2 mt-1">
            Level {level} — {lvlMeta.label}: {lvlMeta.hint} · {strict ? 'accents strict' : 'accents lenient'} · {speed}×
          </p>
          <p className="text-[11px] text-ink3 mt-1">
            Every level draws one sentence from the same pool — only playback speed and accent strictness change. Audio is synthesized speech, not a human recording.
          </p>
        </div>

        {/* audio controls */}
        <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
          <div className="w-16 h-16 mx-auto grid place-items-center rounded-full bg-surface2 text-ink">
            <Volume size={26} />
          </div>
          <div className="flex justify-center gap-2">
            <button ref={playRef} onClick={() => play(false)} className="btn btn-primary min-h-11 px-5 rounded-xl text-sm">
              <Play size={13} /> {played ? 'Play again' : 'Play'}
            </button>
            <button onClick={() => play(true)} className="btn btn-secondary min-h-11 px-4 rounded-xl text-sm">
              0.75×
            </button>
          </div>
          {!played && <p className="text-[11px] text-ink3">Press play to hear your sentence</p>}
        </div>

        {/* answer */}
        <p className="sr-only" role="status" aria-live="polite">{resultCopy(result)}</p>
        {!result ? (
          <div className="space-y-2 text-left">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && played && input.trim()) {
                  e.preventDefault();
                  check();
                }
              }}
              rows={2}
              disabled={!played}
              placeholder={played ? `Type what you heard…` : 'Listen first, then type here'}
              lang={activeLangCode()}
              className="w-full bg-surface border border-line rounded-xl px-4 py-3 text-sm text-ink placeholder:text-ink3 focus:outline-none focus:border-ink resize-none disabled:opacity-50"
              aria-label="What you heard"
            />
            <button
              onClick={check}
              disabled={!played || !input.trim()}
              className="btn btn-primary w-full min-h-11 rounded-xl text-sm"
            >
              <Check size={14} /> Check
            </button>
          </div>
        ) : (
          <div ref={resultRef} tabIndex={-1} className="fade-in bg-surface border border-line rounded-2xl p-5 space-y-4 text-left">
            <div className="flex items-center justify-between">
              <span className="text-2xl font-bold text-ink tabular-nums">{result.accuracy}%</span>
              <span className="text-xs text-ink2">
                {result.accuracy === 100 ? 'Perfect ear.' : result.accuracy >= 70 ? 'Well heard.' : 'Tricky one — replay and compare.'}
                {' '}+{result.gained} XP
              </span>
            </div>
            <div>
              <h4 className={SECTION_LABEL_SM}>The sentence</h4>
              <p className="text-[15px] leading-relaxed" lang={activeLangCode()}>
                {targetWords.map((w, i) => (
                  <span key={i} className={displayHits[i] ? 'text-ink' : 'text-ink3 underline decoration-2 underline-offset-2'}>
                    {w}{' '}
                  </span>
                ))}
              </p>
              <p className="text-xs text-ink3 italic mt-1.5">{sentence.translation}</p>
            </div>
            <div>
              <h4 className={SECTION_LABEL_SM}>You wrote</h4>
              <p className="text-sm text-ink2" lang={activeLangCode()}>{input || '—'}</p>
            </div>
            {/* Session mode: the segment ends once a clean pass repairs the
                gap (recordLearningActivity fires the success on ≥80). Below
                that, keep drilling — the whole point of the segment. */}
            {sessionMode && result.accuracy >= 80 ? (
              <button onClick={onDone} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
                <Check size={14} /> Done drilling
              </button>
            ) : (
              <button onClick={next} className="btn btn-secondary w-full min-h-11 rounded-xl text-sm">
                <RefreshCw size={13} /> Next sentence
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
