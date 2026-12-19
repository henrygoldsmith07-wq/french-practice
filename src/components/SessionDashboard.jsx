import { useEffect, useRef, useState } from 'react';
import { Modal, Spinner } from './ui';
import Quiz from './Quiz';
import { ProgressRing, RadarChart, TrendChart, renderShareCard } from './charts';
import { sessionReport, quizFromConversation, friendlyError } from '../lib/groq';
import { sessionScores } from '../lib/score';
import { takeawayPhrase } from '../lib/takeaway';
import { saveSession, getSessions, getStreak } from '../lib/storage';
import { spokenProduction } from '../lib/speakingTime';
import { activeLanguage } from '../lib/i18n';
import { Flame, Share as ShareIcon, Download as DownloadIcon, X as XIcon, Target } from './icons';
import FluencyDebrief from './FluencyDebrief';

// "Terminer la Session" overlay: report card + rings + radar + trends + share.

const RADAR_AXES = ['Grammar', 'Fluency', 'Vocabulary', 'Pronunciation', 'Speed'];

function radarValues(avg, history) {
  // Vocabulary/pronunciation/speed are derived proxies from what we measure.
  const words = history.flatMap((t) => t.userText.split(/\s+/));
  const unique = new Set(words.map((w) => w.toLowerCase().replace(/[^a-zà-ÿ'-]/g, ''))).size;
  const vocab = Math.min(100, Math.round((unique / Math.max(1, words.length)) * 130));
  return [
    avg.grammar,
    avg.fluency,
    vocab,
    Math.round((avg.fluency + avg.naturalness) / 2), // pronunciation proxy
    Math.min(100, Math.round(avg.relevance * 0.6 + avg.fluency * 0.4)), // speed proxy
  ];
}

export default function SessionDashboard({ open, onClose, apiKey, mockMode, scenario, history, level, onXp, onSessionSaved, fluencyReview, fluencyPending }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [shareUrl, setShareUrl] = useState(null);
  const [quiz, setQuiz] = useState(null); // { loading, exercises, error }
  const quizHeadingRef = useRef(null);
  const quizTriggerRef = useRef(null);
  const quizRetryRef = useRef(null);
  const quizOpenRef = useRef(false);
  const streak = getStreak();
  const pastSessions = getSessions();
  const targetLang = activeLanguage().id;

  useEffect(() => {
    if (!open || report) return;
    let cancelled = false;
    (async () => {
      // Spoken production summed from the turns themselves: voiced
      // milliseconds per recording, deduped per presentation. Silence and
      // the partner's playback never contributed in the first place.
      const spoken = spokenProduction(history.map((t, i) => ({
        voicedMs: t.voicedMs,
        encounterId: t.encounterId || `turn-${i}`,
        sessionId: t.sessionId,
        at: t.at,
      })));
      // The SCORES are ours: computed from the turns this app already graded,
      // never from the report model. Everything the learner actually did is
      // already on hand, so the checkpoint, the streak and the history are
      // saved whether or not the tutor answers.
      const scores = sessionScores(history);

      let r;
      try {
        r = await sessionReport(apiKey, { scenario, history, level, mock: mockMode });
      } catch (e) {
        // A failed report costs the NARRATIVE only. It used to cost everything:
        // saveSession and onSessionSaved (→ bumpStreak) sat inside this try, so
        // one flaky request on a 12-turn conversation that graded fine on every
        // turn showed "couldn't reach the tutor" and recorded no session, no
        // streak and no speaking time — the learner watched their streak freeze
        // while the AI was demonstrably working a moment earlier.
        r = {
          session_grade: '—',
          average_scores: scores,
          strengths: [],
          stubborn_habits: [],
          tomorrow_focus: '',
          offline: true,
        };
      }
      if (cancelled) return;
      setReport(r);
      saveSession({
        scenarioId: scenario.id, turns: history.length, report: r,
        speakingSeconds: spoken.seconds,
      });
      onSessionSaved?.(r, spoken.seconds);
    })();
    return () => { cancelled = true; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The quiz trigger unmounts while its request is in flight. Keep focus in
  // the persistent section, then hand it to Retry, the quiz itself, or the
  // restored trigger when Done closes the runner.
  useEffect(() => {
    if (quiz) {
      quizOpenRef.current = true;
      if (quiz.error) quizRetryRef.current?.focus();
      return;
    }
    if (quizOpenRef.current) {
      quizOpenRef.current = false;
      quizTriggerRef.current?.focus();
    }
  }, [quiz]);

  const close = () => {
    setReport(null);
    setError(null);
    setShareUrl(null);
    setQuiz(null);
    onClose();
  };

  const startQuiz = async () => {
    if (quiz?.loading) return;
    quizHeadingRef.current?.focus();
    setQuiz({ loading: true });
    try {
      const exercises = await quizFromConversation(apiKey, { history, level, mock: mockMode });
      setQuiz({ exercises });
    } catch (e) {
      setQuiz({ error: friendlyError(e) });
    }
  };

  const share = async () => {
    const url = renderShareCard({
      grade: report.session_grade,
      scores: report.average_scores,
      streak: getStreak().count,
      scenarioTitle: scenario.title,
    });
    setShareUrl(url);
    // Native share where available (mobile), otherwise the preview + download shows.
    if (navigator.share && navigator.canShare) {
      try {
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], 'french-progress.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
      } catch { /* user cancelled */ }
    }
  };

  return (
    <Modal open={open} onClose={close} wide>
      <div className="p-6 space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold text-ink">Session Report</h2>
            <p className="text-xs text-ink2 mt-0.5">{scenario.title} · {history.length} turn{history.length > 1 ? 's' : ''}</p>
          </div>
          <button onClick={close} aria-label="Close" className="w-9 h-9 grid place-items-center rounded-full text-ink2 hover:bg-surface2"><XIcon size={16} /></button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-ink bg-surface2 border border-line rounded-xl px-4 py-3">{error}</p>
        )}
        {!report && !error && (
          <div className="py-16 text-center"><Spinner label="Your teacher is writing the report…" /></div>
        )}

        {report && (
          <div className="space-y-6 fade-in">
            {/* Fluency-mode debrief: the 2–3 highest-value corrections from
                an uninterrupted run, already fed into the mistake graph. */}
            {(fluencyReview || fluencyPending) && (
              <FluencyDebrief review={fluencyReview} pending={fluencyPending} />
            )}
            {/* The end-of-session line: what you can now SAY — never an XP number. */}
            {(() => {
              const takeaway = takeawayPhrase(history, scenario);
              return takeaway ? (
                <p className="text-center text-[15px] text-ink leading-relaxed bg-surface2 border border-line rounded-2xl px-5 py-4">
                  You can now say <span className="font-bold" lang={targetLang}>«{takeaway}»</span>
                </p>
              ) : null;
            })()}
            {/* grade + streak + rings */}
            <div className="flex flex-wrap items-center gap-6">
              <div className="text-center">
                <div className="text-6xl font-bold text-ink">{report.session_grade}</div>
                <div className="text-[11px] text-ink3 mt-1">Overall grade</div>
              </div>
              <div className="text-center">
                <div className="flex items-center justify-center gap-1.5 text-4xl font-bold text-ink"><Flame size={26} />{streak.count}</div>
                <div className="text-[11px] text-ink3 mt-1">Day streak</div>
              </div>
              <div className="flex flex-wrap gap-3 ml-auto">
                <ProgressRing value={report.average_scores.overall} label="Overall" />
                <ProgressRing value={report.average_scores.grammar} label="Grammar" size={70} />
                <ProgressRing value={report.average_scores.fluency} label="Fluency" size={70} />
              </div>
            </div>
            <p className="text-[11px] text-ink3 leading-relaxed">
              Overall is 30% grammar + 30% naturalness + 20% relevance + 20% fluency.
              Grammar = endings and agreement; naturalness = what a native would actually say.
            </p>

            {/* radar + written feedback */}
            <div className="grid sm:grid-cols-2 gap-6 items-center">
              <div className="flex justify-center">
                <RadarChart axes={RADAR_AXES} values={radarValues(report.average_scores, history)} />
              </div>
              <div className="space-y-4 text-sm">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink mb-1.5">Strengths</h3>
                  <ul className="space-y-1 text-ink">
                    {report.strengths.map((s, i) => <li key={i} className="flex gap-2"><span className="text-ink2">•</span>{s}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink mb-1.5">Stubborn habits</h3>
                  <ul className="space-y-1 text-ink">
                    {report.stubborn_habits.map((s, i) => <li key={i} className="flex gap-2"><span className="text-ink2">•</span>{s}</li>)}
                  </ul>
                </div>
                <div className="bg-surface2 border border-line rounded-xl px-4 py-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink2 mb-1">Tomorrow's focus</h3>
                  <p className="text-ink">{report.tomorrow_focus}</p>
                </div>
              </div>
            </div>

            {/* trend over the complete saved session history */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink2 mb-2">
                Progress ({pastSessions.length} saved session{pastSessions.length > 1 ? 's' : ''})
              </h3>
              <TrendChart sessions={pastSessions} />
            </div>

            {/* quiz built from what was just said */}
            <div className="pt-2 border-t border-line">
              <h3 ref={quizHeadingRef} tabIndex={-1} className="text-xs font-bold uppercase tracking-wider text-ink2 mb-2">Lock it in</h3>
              <p className="sr-only" role="status" aria-live="polite">
                {quiz?.loading ? 'Building your quiz from the conversation.' : quiz?.exercises ? 'Your conversation quiz is ready.' : ''}
              </p>
              {!quiz ? (
                <button ref={quizTriggerRef} onClick={startQuiz} className="btn btn-secondary min-h-11 px-5 rounded-xl text-sm">
                  <Target size={14} /> Quiz me on this chat
                </button>
              ) : quiz.loading ? (
                <div className="py-6 text-center"><Spinner label="Building your quiz from the conversation…" /></div>
              ) : quiz.error ? (
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-ink bg-surface2 border border-line rounded-xl px-4 py-3">{quiz.error}</p>
                  <button ref={quizRetryRef} onClick={startQuiz} className="btn btn-secondary min-h-10 px-4 rounded-xl text-xs">Try again</button>
                </div>
              ) : (
                <Quiz
                  exercises={quiz.exercises}
                  onXp={(n) => onXp?.(n)}
                  focusOnMount
                  footer={<button onClick={() => setQuiz(null)} className="btn btn-secondary min-h-10 px-4 rounded-xl text-xs">Done</button>}
                />
              )}
            </div>

            {/* share card */}
            <div className="flex flex-col items-center gap-3 pt-2 border-t border-line">
              {shareUrl && (
                <img src={shareUrl} alt="Shareable progress card" className="rounded-xl max-w-full sm:max-w-md border border-line" />
              )}
              <div className="flex gap-3">
                <button
                  onClick={share}
                  className="btn btn-primary min-h-11 px-5 rounded-xl text-sm"
                >
                  <ShareIcon size={14} /> Progress card
                </button>
                {shareUrl && (
                  <a
                    href={shareUrl}
                    download="french-progress.png"
                    className="btn btn-secondary min-h-11 px-5 rounded-xl text-sm"
                  >
                    <DownloadIcon size={14} /> Download
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
