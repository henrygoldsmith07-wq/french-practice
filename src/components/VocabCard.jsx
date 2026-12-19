import { useRef, useState } from 'react';
import { reviewActionFor, REVIEW_KEY_HINT, KEY_BY_RATING } from '../lib/reviewKeys';
// The AI layer (groq.js) and the vocab library are lazy chunks — import them
// dynamically so components reachable from the entry chunk don't drag them in.
const groqPromise = import('../lib/groq');
const FREQ_LABELS = { 1: 'Top 100', 2: 'Top 500', 3: 'Top 1000', 4: 'Top 5000', 5: 'Niche' };
import { contentLang } from '../lib/content/active';
import { SpeakButton, Spinner } from './ui';
import { Check, X, Bookmark, BookmarkFilled } from './icons';

// One rich vocabulary card: picture front (emoji-as-image content), full
// back (meaning, example, frequency rank, synonyms/antonyms, collocations,
// register note), TTS, one-click save, SRS ratings and the LLM sentence
// challenge.

const RATINGS = [
  ['again', 'Again', 'bg-transparent text-ink3 border-line'],
  ['hard', 'Hard', 'bg-surface2 text-ink2 border-line'],
  ['good', 'Good', 'bg-surface2 text-ink border-ink3'],
  ['easy', 'Easy', 'bg-accent text-onaccent border-accent'],
];

function ChipRow({ label, items }) {
  if (!items?.length) return null;
  return (
    <div className="flex items-baseline gap-2 flex-wrap">
      <span className="text-[10px] font-bold uppercase tracking-wider text-ink3">{label}</span>
      {items.map((s) => (
        <span key={s} lang="fr" className="px-1.5 py-0.5 rounded-md bg-surface2 text-ink2 text-xs">{s}</span>
      ))}
    </div>
  );
}

export default function VocabCard({ entry, cardDue, saved, disabled, onRate, onToggleSave, apiKey, mockMode }) {
  const [flipped, setFlipped] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const audioRef = useRef(null);
  const sentenceRef = useRef(null);

  // Reset transient state when the entry changes.
  const [lastId, setLastId] = useState(entry.id);
  if (lastId !== entry.id) {
    setLastId(entry.id);
    setFlipped(false);
    setChallenge(null);
  }

  const submitSentence = async () => {
    const sentence = challenge.sentence.trim();
    if (!sentence) return;
    setChallenge((c) => ({ ...c, checking: true }));
    try {
      const { checkSentence } = await groqPromise;
      const result = await checkSentence(apiKey, {
        card: { front: entry.fr, meaning: entry.en },
        sentence,
        mock: mockMode,
      });
      setChallenge((c) => ({ ...c, checking: false, result }));
    } catch (e) {
      const { friendlyError } = await groqPromise;
      setChallenge((c) => ({ ...c, checking: false, result: { correct: false, feedback: friendlyError(e) } }));
    }
  };

  // After an unsuccessful check, "Try again" returns to editing without
  // wiping the learner's sentence, and moves focus to the field so the next
  // action is exactly where the keyboard and screen-reader user lands.
  const retrySentence = () => {
    setChallenge((c) => ({ ...c, result: null }));
    sentenceRef.current?.focus();
  };

  // Keyboard control is scoped to this focused surface (WCAG 2.1.4): digits
  // and R work from any control inside it, while Space/Enter are left to a
  // focused button so they never shadow Save, Listen or the challenge.
  const handleKeys = (e) => {
    const action = reviewActionFor(e, {
      revealed: flipped,
      disabled,
      surfaceFocused: e.target === e.currentTarget,
    });
    if (!action) return;
    e.preventDefault();
    if (action.type === 'reveal') {
      setFlipped(true);
      setAnnouncement('Answer revealed. Rate your recall with 1 to 4.');
    } else if (action.type === 'rate') {
      onRate(action.rating);
      setAnnouncement(`Rated ${action.rating}.`);
    } else if (action.type === 'replay') {
      audioRef.current?.querySelector('button')?.click();
      setAnnouncement('Replaying the audio.');
    }
  };

  return (
    <div
      className="space-y-4"
      role="group"
      tabIndex={0}
      aria-label={`Flashcard review. ${REVIEW_KEY_HINT}`}
      onKeyDown={handleKeys}
    >
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      {/* 3D flip card */}
      <div className="flip-scene">
        <button
          className={`flip-card w-full h-72 text-left ${flipped ? 'flipped' : ''}`}
          onClick={() => setFlipped((f) => !f)}
          aria-label={flipped ? 'Flip the card (front)' : 'Flip the card (back)'}
          aria-keyshortcuts="Space Enter"
        >
          <div className="flip-face bg-gradient-to-br from-surface2 to-surface border border-line rounded-3xl grid place-items-center p-6 shadow-xl" aria-hidden={flipped}>
            {cardDue && (
              <span className="absolute top-4 right-4 px-2 py-0.5 rounded-full bg-accent text-onaccent text-[10px] font-semibold uppercase tracking-wider">
                Due
              </span>
            )}
            <span className="absolute top-4 left-4 px-2 py-0.5 rounded-md bg-surface text-ink3 text-[10px] font-semibold border border-line">
              {FREQ_LABELS[entry.freq] || 'My card'}
            </span>
            <div className="text-center">
              {entry.emoji && (
                <div className="text-6xl mb-3" role="img" aria-hidden="true">{entry.emoji}</div>
              )}
              <p className="text-3xl font-bold text-ink" lang={contentLang()}>{entry.fr}</p>
              <p className="text-xs text-ink3 mt-3">Tap to reveal · Space</p>
            </div>
          </div>
          <div className="flip-face flip-face-back bg-gradient-to-br from-surface2 to-surface border border-line rounded-3xl p-5 flex flex-col justify-center gap-2.5 shadow-xl overflow-y-auto" aria-hidden={!flipped}>
            <p className="text-lg font-bold text-ink">{entry.en}</p>
            {entry.example && <p className="text-sm text-ink italic" lang={contentLang()}>« {entry.example} »</p>}
            {entry.exampleEn && <p className="text-xs text-ink2">{entry.exampleEn}</p>}
            <ChipRow label="Syn" items={entry.syn} />
            <ChipRow label="Ant" items={entry.ant} />
            <ChipRow label="With" items={entry.coll} />
            {entry.note && <p className="text-[11px] text-ink3">{entry.note}</p>}
          </div>
        </button>
      </div>

      {/* audio + save */}
      <div ref={audioRef} className="flex items-center justify-center gap-2" title="Press R to replay the word audio">
        <SpeakButton text={entry.fr} label="Word" />
        {entry.example && <SpeakButton text={entry.example} label="Sentence" />}
        {entry.example && <SpeakButton text={entry.example} slow />}
        <button
          onClick={onToggleSave}
          aria-label={saved ? 'Remove from notebook' : 'Save to notebook'}
          aria-pressed={saved}
          className={`inline-flex items-center gap-1 px-2 py-1 min-h-8 rounded-lg text-[11px] font-medium transition-colors ${
            saved ? 'bg-accent text-onaccent' : 'bg-surface2 text-ink2 hover:bg-line'
          }`}
        >
          {saved ? <BookmarkFilled size={12} /> : <Bookmark size={12} />} {saved ? 'Saved' : 'Save'}
        </button>
      </div>

      {/* SRS ratings (revealed side only) */}
      {flipped && (
        <div className="grid grid-cols-4 gap-2 fade-in" role="group" aria-label="How well did you recall it?" aria-disabled={disabled}>
          {RATINGS.map(([key, label, cls]) => {
            const digit = KEY_BY_RATING[key];
            return (
              <button
                key={key}
                onClick={() => onRate(key)}
                disabled={disabled}
                aria-keyshortcuts={digit}
                title={`Press ${digit} to rate ${label.toLowerCase()}`}
                data-key={digit}
                className={`rating-key min-h-11 rounded-xl border text-xs font-bold ${cls} active:scale-95 transition disabled:opacity-50`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* use-it-in-a-sentence challenge */}
      <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-ink2">Challenge: use it in a sentence</h3>
        {!challenge ? (
          <button
            onClick={() => setChallenge({ sentence: '', checking: false, result: null })}
            className="w-full min-h-11 rounded-xl bg-surface2 text-ink text-sm font-semibold hover:bg-line"
          >
            Take the challenge
          </button>
        ) : (
          <div className="space-y-2 fade-in">
            <textarea
              ref={sentenceRef}
              value={challenge.sentence}
              onChange={(e) => setChallenge((c) => ({ ...c, sentence: e.target.value, result: null }))}
              rows={2}
              placeholder={`Write a sentence using “${entry.fr}”…`}
              lang="fr"
              className="w-full bg-surface2 border border-line rounded-xl px-3 py-2.5 text-sm text-ink placeholder:text-ink3 focus:outline-none focus:border-ink resize-none"
              aria-label="Your sentence"
            />
            {challenge.checking ? (
              <Spinner label="Checking…" />
            ) : challenge.result ? (
              <>
                <div className="fade-in rounded-xl px-3 py-2.5 text-sm border bg-surface2 border-line text-ink">
                  <span className="inline-flex items-baseline gap-1.5">
                    {challenge.result.correct ? <Check size={13} className="self-center" /> : <X size={13} className="self-center" />}
                    <span>{challenge.result.feedback}</span>
                  </span>
                </div>
                {!challenge.result.correct && (
                  <button
                    onClick={retrySentence}
                    className="w-full min-h-11 rounded-xl bg-surface2 text-ink text-sm font-semibold hover:bg-line"
                  >
                    Try again
                  </button>
                )}
              </>
            ) : (
              <button
                onClick={submitSentence}
                disabled={!challenge.sentence.trim()}
                className="btn btn-primary w-full min-h-11 rounded-xl text-sm"
              >
                Check my sentence
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
