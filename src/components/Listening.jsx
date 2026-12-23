import { useEffect, useId, useRef, useState } from 'react';
import { LISTENING_KINDS, allListeningTracks, getTrack } from '../lib/listening';
import { recordSkillScore, recordListeningGap } from '../lib/storage';
import { newEncounterId } from '../lib/evidenceIdentity';
import { getListeningProgression } from '../lib/stores/researchStoreHeavy.js';
import { speakLines, stopSpeaking } from '../lib/tts';
import Dictation from './Dictation';
import AudioCourse from './AudioCourse';
import NumberDash from './NumberDash';
import ConditionsGym from './ConditionsGym';
import { Volume, Play, Square, ChevronLeft, ChevronRight, Check, X, RefreshCw } from './icons';
import { getSrs, getMetrics, getReviewEvents } from '../lib/storage';
import { allEntries } from '../lib/vocab';
import { listeningDifficultyLadder } from '../lib/learningAdaptation';
import { playbackFor } from '../lib/accents';
import { shuffleOptions } from '../lib/shuffleOptions';
import { STAGES } from '../lib/authenticAudio';
import { hasCapabilityNow } from '../lib/capabilities';
import { CARD_ROW, ICON_BTN_ROUND, ICON_BTN_SQUARE, TAG_PILL } from '../components/classNames.js';

// Listening hub: TTS-narrated tracks (mini-podcasts, dialogues, news,
// scenes) with listen-first transcripts, per-line highlighting, variable
// speed, and comprehension quizzes — plus the Dictée drill and the
// conditions gym (synthetic S6–S7 training). Native-recording claims are
// provenance-driven: TTS remains useful practice but separate evidence.

export default function Listening({ mode, onModeChange, ttsRate, level = 'B1', onXp, onActivity }) {
  const adaptive = (() => {
    try {
      return listeningDifficultyLadder({ level, srs: getSrs(), entries: allEntries(), metrics: getMetrics(), reviewEvents: getReviewEvents() });
    } catch { return null; }
  })();
  const ladderStage = (() => {
    try { return getListeningProgression()?.currentStage || 1; } catch { return 1; }
  })();
  if (mode === 'conditions' && hasCapabilityNow('conditions-listening')) {
    return (
      <Shell title="Conditions gym" onBack={() => onModeChange(null)}>
        <ConditionsGym ttsRate={ttsRate} onBack={() => onModeChange(null)} />
      </Shell>
    );
  }
  if (mode === 'dictation') {
    return (
      <Shell title="Dictée" onBack={() => onModeChange(null)}>
        <Dictation ttsRate={ttsRate} level={level} onXp={onXp} onActivity={onActivity} />
      </Shell>
    );
  }
  if (mode === 'course') {
    return (
      <Shell title="Cours audio" onBack={() => onModeChange(null)}>
        <AudioCourse ttsRate={ttsRate} onXp={onXp} />
      </Shell>
    );
  }
  if (mode === 'numbers' && hasCapabilityNow('number-listening')) {
    return (
      <Shell title="Les nombres" onBack={() => onModeChange(null)}>
        <NumberDash ttsRate={ttsRate} onXp={onXp} onActivity={onActivity} />
      </Shell>
    );
  }
  if (mode && getTrack(mode)) {
    return (
      <Shell title={getTrack(mode).title} onBack={() => onModeChange(null)}>
        <TrackPlayer track={getTrack(mode)} baseRate={ttsRate} level={level} onXp={onXp} onActivity={onActivity} />
      </Shell>
    );
  }

  return (
    <div className="h-full overflow-y-auto nice-scroll px-4 py-6">
      <div className="max-w-lg mx-auto space-y-5">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-ink">Listening</h2>
          <p className="text-xs text-ink2 mt-1">
            Train your ear: audio first, transcript after. Adjustable speed on everything.
          </p>
          {adaptive && <p className="text-[11px] text-ink3 mt-1">Suggested: stage {adaptive.stage} · {adaptive.rate.toFixed(2)}× · {adaptive.label} · {adaptive.accentCount} accent{adaptive.accentCount === 1 ? '' : 's'}</p>}
          <p className="text-[11px] text-ink3 mt-1">
            Listening ladder: stage {ladderStage} of 8 — {STAGES[ladderStage]?.label || 'slow supported speech'}
          </p>
        </div>

        {/* Conditions gym drills the French track corpus under synthetic
            noise/overlap conditions — capability-gated like the track library
            it is built on. */}
        {hasCapabilityNow('conditions-listening') && (
        <button
          onClick={() => onModeChange('conditions')}
          className={CARD_ROW}
        >
          <span className={ICON_BTN_SQUARE}><Volume size={18} /></span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-ink">Conditions gym — S6–S7 training</span>
            <span className="block text-xs text-ink3">Hesitations, overlapping voices, noise beds (synthetic)</span>
          </span>
          <ChevronRight size={16} className="text-ink3 shrink-0" />
        </button>
        )}

        <button
          onClick={() => onModeChange('dictation')}
          className={CARD_ROW}
        >
          <span className={ICON_BTN_SQUARE}><Volume size={18} /></span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-ink">Dictée</span>
            <span className="block text-xs text-ink3">Type what you hear, word by word</span>
          </span>
          <ChevronRight size={16} className="text-ink3 shrink-0" />
        </button>

        <button
          onClick={() => onModeChange('course')}
          className={CARD_ROW}
        >
          <span className={ICON_BTN_SQUARE}><Play size={18} /></span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-ink">Audio course — hands-free</span>
            <span className="block text-xs text-ink3">Listen, repeat aloud, learn — no taps needed</span>
          </span>
          <ChevronRight size={16} className="text-ink3 shrink-0" />
        </button>

        {/* Rapid-fire numbers speaks French number/price/time strings —
            gated until a per-language generator exists. */}
        {hasCapabilityNow('number-listening') && (
        <button
          onClick={() => onModeChange('numbers')}
          className={CARD_ROW}
        >
          <span className={ICON_BTN_SQUARE}><Volume size={18} /></span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-ink">Les nombres — rapid fire</span>
            <span className="block text-xs text-ink3">Hear numbers, prices, times & years; type the digits</span>
          </span>
          <ChevronRight size={16} className="text-ink3 shrink-0" />
        </button>
        )}

        {/* The track library (mini-podcasts, dialogues, news, scenes) is
            French-authored — capability-gated so a beta language sees the
            core listening tools (dictée, course, numbers) without a French
            track grid it cannot use. */}
        {hasCapabilityNow('listening-library') && LISTENING_KINDS.map((kind) => {
          const tracks = allListeningTracks().filter((track) => track.kind === kind.id);
          return (
          <section key={kind.id}>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2 mb-2">
              {kind.title} <span className="normal-case font-normal text-ink3">— {kind.description}</span>
            </h3>
            <div className="space-y-2">
              {kind.id === 'authentique' && tracks.length === 0 && (
                <div className="w-full bg-surface border border-line rounded-2xl px-4 py-3 text-left">
                  <span className="block text-sm font-semibold text-ink">No verified native recordings installed</span>
                  <span className="block text-xs text-ink3 mt-0.5">TTS practice remains available and is scored separately. Authentic audio appears only when its source and licence are verified.</span>
                </div>
              )}
              {tracks.map((t) => (
                <button
                  key={t.id}
                  onClick={() => onModeChange(t.id)}
                  className="w-full flex items-center gap-3.5 bg-surface border border-line rounded-2xl px-4 py-3 text-left hover:border-ink3 transition-colors"
                >
                  <span className="w-9 h-9 shrink-0 grid place-items-center rounded-lg bg-surface2 text-ink"><Play size={14} /></span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink truncate" lang="fr">{t.title}</span>
                      <span className={TAG_PILL}>{t.cefr}</span>
                    </span>
                    <span className="block text-xs text-ink3 truncate">{t.description}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
          );
        })}
      </div>
    </div>
  );
}

function Shell({ title, onBack, children }) {
  return (
    <div className="h-full overflow-y-auto nice-scroll px-4 py-5">
      <div className="max-w-md mx-auto space-y-4">
        <div className="flex items-center gap-2">
          <button onClick={onBack} aria-label="Back to listening" className={ICON_BTN_ROUND}>
            <ChevronLeft size={18} />
          </button>
          <div className="flex-1 min-w-0 text-center">
            <p className="text-[10px] text-ink3 uppercase tracking-wider">Listening</p>
            <h2 className="text-sm font-semibold text-ink truncate" lang="fr">{title}</h2>
          </div>
          <span className="w-10" aria-hidden="true" />
        </div>
        {children}
      </div>
    </div>
  );
}

export function TrackPlayer({ track, baseRate, level = 'B1', onXp, onActivity, onDone, onQuizComplete, footer }) {
  const adaptive = (() => {
    try {
      return listeningDifficultyLadder({ level, srs: getSrs(), entries: allEntries(), metrics: getMetrics(), reviewEvents: getReviewEvents() });
    } catch { return null; }
  })();
  const playback = playbackFor(adaptive?.stage || 1, track.id);
  const [rate, setRate] = useState(Math.min(1.5, Math.max(0.5, (adaptive?.rate || 1) * baseRate * (playback.rate / (adaptive?.rate || 1)))));
  const [playing, setPlaying] = useState(false);
  const [currentLine, setCurrentLine] = useState(-1);
  const [listened, setListened] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showTranslations, setShowTranslations] = useState(false);
  const transcriptId = useId();
  const [quiz, setQuiz] = useState(null); // { index, correct, picked, done }
  // Only provenance-validated pack tracks carry sourceType=recording. A bare
  // audioSrc is never enough to claim native-recording evidence.
  const [audioFailed, setAudioFailed] = useState(false);
  const [plays, setPlays] = useState(0);
  const audioRef = useRef(null);
  const questionRef = useRef(null);
  const nextRef = useRef(null);
  const scoreRef = useRef(null);
  const focusTransitionRef = useRef({ active: false, index: 0, picked: null, done: false });
  const verifiedRecording = track.sourceType === 'recording' && Boolean(track.audioSrc);
  const hasRealAudio = verifiedRecording && !audioFailed;

  // Keep keyboard focus with the learner through each quiz transition. Start
  // unmounts its own button, answering locks the focused option and mounts
  // Next, and advancing or finishing replaces the question. Comparing the
  // last transition makes StrictMode replay a no-op and unrelated player
  // state changes never steal focus.
  useEffect(() => {
    const current = {
      active: !!quiz,
      index: quiz?.index ?? 0,
      picked: quiz?.picked ?? null,
      done: !!quiz?.done,
    };
    const previous = focusTransitionRef.current;
    if (previous.active === current.active && previous.index === current.index
      && previous.picked === current.picked && previous.done === current.done) return;
    focusTransitionRef.current = current;
    if (current.done && !previous.done) scoreRef.current?.focus();
    else if (current.active && current.picked != null && previous.picked == null) nextRef.current?.focus();
    else if (current.active && current.picked == null && !current.done
      && (!previous.active || previous.picked != null || previous.done)) questionRef.current?.focus();
  }, [quiz]);

  useEffect(() => () => { stopSpeaking(); audioRef.current?.pause(); }, []);

  const play = () => {
    setPlaying(true);
    setCurrentLine(-1);
    if (hasRealAudio && audioRef.current) {
      audioRef.current.playbackRate = rate;
      audioRef.current.currentTime = 0;
      audioRef.current.play().then(() => setPlays((count) => count + 1)).catch(() => setAudioFailed(true));
      return;
    }
    setPlays((count) => count + 1);
    speakLines(track.lines, {
      rate,
      accentId: playback.accentId,
      onLine: setCurrentLine,
      onEnd: () => {
        setPlaying(false);
        setCurrentLine(-1);
        setListened(true); onDone?.();
      },
    });
  };

  const stop = () => {
    stopSpeaking();
    if (audioRef.current) audioRef.current.pause();
    setPlaying(false);
    setCurrentLine(-1);
    setListened(true); onDone?.();
  };

  // Authored questions keep the correct option at index 0 — shuffle per run
  // or the top button always scores.
  // One quiz run = one presentation = one encounter. Mint it when the run is
  // created and reuse it on the scored activity event; "Retake" calls freshQuiz
  // again, which is a new presentation and therefore a new encounter.
  const freshQuiz = () => ({
    index: 0, correct: 0, picked: null, done: false, gained: 0,
    encounterId: newEncounterId(),
    questions: track.questions.map(shuffleOptions),
  });

  const answer = (i) => {
    if (quiz.picked != null) return;
    const question = quiz.questions[quiz.index];
    const correct = i === question.answer;
    recordListeningGap(`${track.id}:${quiz.index}`, {
      label: question.q,
      score: correct ? 100 : 0,
      source: 'listening-quiz',
      context: { trackId: track.id, questionIndex: quiz.index },
      // One answer attempt per question ⇒ one encounter; the picked-guard
      // above already prevents double submission of the same presentation.
      encounterId: newEncounterId(),
      activityId: `${track.id}:q${quiz.index}`,
    });
    setQuiz({ ...quiz, picked: i, correct: quiz.correct + (correct ? 1 : 0) });
  };

  const nextQuestion = () => {
    if (quiz.index + 1 < quiz.questions.length) {
      setQuiz({ ...quiz, index: quiz.index + 1, picked: null });
    } else {
      const gained = Math.max(1, quiz.correct * 5);
      onXp(gained);
      const score = Math.round((quiz.correct / quiz.questions.length) * 100);
      const levelDifficulty = Math.min(5, Math.max(1, ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(track.cefr) + 1));
      recordSkillScore('listening', score, {
        independent: !showTranscript,
        assistance: showTranscript ? 'scaffolded' : 'none',
        trainingItem: true,
        difficulty: levelDifficulty,
        markerConfidence: 1,
        sourceReliability: verifiedRecording && !audioFailed ? 'high' : 'medium',
        sourceType: verifiedRecording && !audioFailed ? 'recording' : 'tts',
        authentic: verifiedRecording && !audioFailed,
        transcriptRevealed: showTranscript,
        replayCount: Math.max(0, plays - 1),
        stage: verifiedRecording ? track.stage ?? null : rate <= 0.75 ? 1 : 2,
        trackId: track.id,
      });
      onActivity?.({
        type: 'listening',
        trackId: track.id,
        score,
        label: track.title,
        mode: 'track',
        // Same encounter id as the rest of this quiz run, so a same-session
        // pass can count as independent recovery evidence.
        encounterId: quiz.encounterId,
        // The support label travels with the activity event, not just the skill
        // metric: this is what tells the error model a pass was scaffolded by a
        // revealed transcript rather than earned.
        assistance: showTranscript ? 'scaffolded' : 'none',
        transcriptRevealed: showTranscript,
      });
      // A caller that is administering this track as a CHECK (the follow-up
      // segment) needs the graded verdict and how much support was used, not
      // just the score: reading the transcript or replaying repeatedly means
      // the answer was scaffolded, and a check must record that honestly.
      onQuizComplete?.({
        trackId: track.id,
        score,
        correct: quiz.correct,
        total: quiz.questions.length,
        transcriptRevealed: showTranscript,
        replayCount: Math.max(0, plays - 1),
        authentic: verifiedRecording && !audioFailed,
      });
      setQuiz({ ...quiz, done: true, gained });
    }
  };

  const currentQuestion = quiz && !quiz.done ? quiz.questions[quiz.index] : null;
  // One copy source for the visible verdict and the screen-reader announcement.
  const verdict = currentQuestion && quiz.picked != null
    ? quiz.picked === currentQuestion.answer
      ? 'Correct.'
      : `Not quite. The correct answer is «${currentQuestion.options[currentQuestion.answer]}».`
    : '';

  return (
    <div className="space-y-4">
      {/* hidden native audio element for real recordings */}
      {verifiedRecording && (
        <audio
          ref={audioRef}
          src={track.audioSrc}
          preload="metadata"
          onError={() => setAudioFailed(true)}
          onEnded={() => { setPlaying(false); setListened(true); onDone?.(); }}
        />
      )}
      {/* player */}
      <div className="bg-surface border border-line rounded-2xl p-5 space-y-4">
        {verifiedRecording && (
          <p className="text-[11px] text-ink3 text-center -mb-1">
            {hasRealAudio
              ? `Verified recording${track.license ? ` · ${track.license}` : ''}`
              : 'Recording unavailable — this attempt will use TTS and will not count as native-recording evidence.'}
          </p>
        )}
        <p className="text-[11px] text-ink3 text-center">
          Stage {verifiedRecording ? (track.stage || 3) : (adaptive?.stage || 1)} · {verifiedRecording ? (track.region || track.register || 'verified source') : playback.accentLabel} · {verifiedRecording && track.speakers?.length ? `${track.speakers.length} documented speaker${track.speakers.length === 1 ? '' : 's'}` : 'TTS voice'}
        </p>
        <div className="flex items-center justify-center gap-3">
          {playing ? (
            <button onClick={stop} aria-label="Stop" className="btn btn-primary w-14 h-14 rounded-full">
              <Square size={18} />
            </button>
          ) : (
            <button onClick={play} aria-label="Play" className="btn btn-primary w-14 h-14 rounded-full">
              <Play size={18} />
            </button>
          )}
        </div>
        <label className="flex items-center justify-center gap-2 text-[11px] text-ink2">
          <span className="text-ink3">0.5×</span>
          <input
            type="range"
            min="0.5"
            max="1.5"
            step="0.1"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            disabled={playing}
            className="w-32 accent-ink"
            aria-label="Playback speed"
          />
          <span className="text-ink3">1.5×</span>
          <span className="font-mono w-9">{rate.toFixed(1)}×</span>
        </label>
        <p className="text-[11px] text-ink3 text-center">
          {playing
            ? 'Playing…'
            : listened
              ? 'Listen again at a slower speed, or check the transcript below.'
              : 'Listen once before opening the transcript — train the ear first.'}
        </p>
      </div>

      {/* transcript */}
      <div className="bg-surface border border-line rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Transcript</h3>
          <div className="flex gap-3">
            <button
              onClick={() => setShowTranscript((v) => !v)}
              aria-expanded={showTranscript}
              aria-controls={transcriptId}
              className="text-[11px] font-semibold text-ink2 hover:text-ink min-h-11 min-w-11"
            >
              {showTranscript ? 'Hide' : 'Show'}
            </button>
            {showTranscript && (
              <button
                onClick={() => setShowTranslations((v) => !v)}
                aria-expanded={showTranslations}
                aria-controls={transcriptId}
                className="text-[11px] font-semibold text-ink2 hover:text-ink min-h-11 min-w-11"
              >
                {showTranslations ? 'Hide English' : 'Translate'}
              </button>
            )}
          </div>
        </div>
        {showTranscript ? (
          <ol id={transcriptId} className="space-y-2.5">
            {track.lines.map((line, i) => (
              <li key={i} className={`text-sm leading-relaxed ${currentLine === i ? 'bg-surface2 -mx-2 px-2 py-1 rounded-lg' : ''}`}>
                <p className="text-ink" lang="fr">
                  {line.speaker && <span className="font-semibold text-ink3 mr-1.5">{line.speaker} —</span>}
                  {line.fr}
                </p>
                {showTranslations && <p className="text-xs text-ink3 italic mt-0.5">{line.en}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p id={transcriptId} className="text-xs text-ink3">
            Hidden while you listen. {listened ? 'You’ve listened — open it whenever you like.' : ''}
          </p>
        )}
      </div>

      {/* comprehension quiz */}
      <div className="bg-surface border border-line rounded-2xl p-5 space-y-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Comprehension check</h3>
        <p className="sr-only" role="status" aria-live="polite">{verdict}</p>
        {!quiz ? (
          <button
            onClick={() => setQuiz(freshQuiz())}
            disabled={!listened}
            className="btn btn-primary w-full min-h-11 rounded-xl text-sm"
          >
            {listened ? 'Start the quiz' : 'Listen first to unlock'}
          </button>
        ) : quiz.done ? (
          <div className="text-center space-y-2 fade-in">
            <p ref={scoreRef} tabIndex={-1} className="text-2xl font-bold text-ink tabular-nums">{quiz.correct}/{quiz.questions.length}</p>
            <p className="text-xs text-ink2">
              {quiz.correct === quiz.questions.length ? 'Perfect comprehension.' : 'Replay the track and listen for the details you missed.'}
              {' '}+{quiz.gained} XP
            </p>
            <button
              onClick={() => setQuiz(freshQuiz())}
              className="btn btn-secondary min-h-10 px-4 rounded-xl text-xs"
            >
              <RefreshCw size={12} /> Retake
            </button>
            {footer}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] text-ink3 tabular-nums">Question {quiz.index + 1}/{quiz.questions.length}</p>
            <p ref={questionRef} tabIndex={-1} className="text-sm text-ink">{quiz.questions[quiz.index].q}</p>
            {quiz.questions[quiz.index].options.map((opt, i) => {
              const isAnswer = i === quiz.questions[quiz.index].answer;
              let cls = 'border-line bg-surface text-ink2 hover:border-ink3';
              if (quiz.picked != null && isAnswer) cls = 'border-ink bg-surface2 text-ink font-semibold';
              else if (quiz.picked === i) cls = 'border-line text-ink3 line-through';
              return (
                <button
                  key={i}
                  onClick={() => answer(i)}
                  disabled={quiz.picked != null}
                  className={`w-full text-left px-4 py-2.5 rounded-xl border text-sm transition-colors ${cls}`}
                >
                  <span className="inline-flex items-center gap-2">
                    {quiz.picked != null && isAnswer && <Check size={13} />}
                    {quiz.picked === i && !isAnswer && <X size={13} />}
                    {opt}
                  </span>
                </button>
              );
            })}
            {quiz.picked != null && <p className="text-sm font-medium text-ink fade-in">{verdict}</p>}
            {quiz.picked != null && (
              <button ref={nextRef} onClick={nextQuestion} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
                {quiz.index + 1 < quiz.questions.length ? 'Next question' : 'See my score'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
