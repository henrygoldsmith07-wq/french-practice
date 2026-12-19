import { useEffect, useMemo, useRef, useState } from 'react';
import { allEntries } from '../lib/vocab';
import { getScenarios } from '../lib/data';
import { GRAMMAR_TOPICS } from '../lib/grammar';
import { READING_TEXTS } from '../lib/reading';
import { LISTENING_TRACKS } from '../lib/listening';
import { contextLabel } from '../lib/fieldNotes';
import { featureAvailableNow, hasCapabilityNow } from '../lib/languages';
import { saveToNotebook, getNotebook, getFieldNotes } from '../lib/storage';
import { SpeakButton } from './ui';
import Mascot from './Mascot';
import { Search, X, MessageCircle, Book, BookOpen, Volume, Check, Bookmark } from './icons';
import { TAG_PILL } from '../components/classNames.js';
import useDialogFocus from '../hooks/useDialogFocus.js';

// Global search: one box over the whole studio — words, scenarios, grammar
// topics, readings, listening tracks and personal Field Notes — with deep links into each.

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const notebookHas = (entries, entry) => {
  const key = norm(entry.fr).trim();
  return entries.some((note) => norm(note.fr).trim() === key);
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export default function GlobalSearch({ open, onClose, onGo }) {
  const [q, setQ] = useState('');
  const [savedIds, setSavedIds] = useState([]);
  const [saveNotice, setSaveNotice] = useState(null);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef, { active: open, initialRef: inputRef });
  // "Jump straight to" picks are drawn once per open — Math.random() in the
  // render body re-rolled them on every keystroke and broke render purity.
  const [jump] = useState(() => ({
    scenario: pick(getScenarios()),
    grammar: pick(GRAMMAR_TOPICS),
    reading: READING_TEXTS[0],
    listening: pick(LISTENING_TRACKS),
  }));

  useEffect(() => {
    if (open) {
      setQ('');
      setSavedIds([]);
      setSaveNotice(null);
    }
  }, [open]);

  const results = useMemo(() => {
    const query = norm(q.trim());
    if (query.length < 2) return null;
    const hit = (...fields) => fields.some((f) => f && norm(f).includes(query));
    // Language honesty: French-only corpora (grammar topics) never surface
    // results — let alone deep links — for a Beta language, whatever the query.
    return {
      words: allEntries().filter((e) => hit(e.fr, e.en)).slice(0, 6),
      scenarios: getScenarios().filter((s) => hit(s.title, s.setup)).slice(0, 4),
      grammar: featureAvailableNow('grammar')
        ? GRAMMAR_TOPICS.filter((t) => hit(t.title, t.summary)).slice(0, 4)
        : [],
      // French-authored corpora (reading texts, listening tracks) never
      // surface for a beta language — same honesty as grammar above.
      reading: hasCapabilityNow('reading-library')
        ? READING_TEXTS.filter((t) => hit(t.title, t.description)).slice(0, 3)
        : [],
      listening: hasCapabilityNow('listening-library')
        ? LISTENING_TRACKS.filter((t) => hit(t.title, t.description)).slice(0, 3)
        : [],
      fieldNotes: getFieldNotes().filter((note) => hit(note.french, note.meaning, note.source, note.context)).slice(0, 4),
    };
  }, [q]);

  if (!open) return null;

  const total = results
    ? results.words.length + results.scenarios.length + results.grammar.length + results.reading.length + results.listening.length + results.fieldNotes.length
    : 0;

  const isSaved = (e) => savedIds.includes(e.id) || notebookHas(getNotebook(), e);

  const save = (e) => {
    if (notebookHas(getNotebook(), e)) {
      setSavedIds((ids) => (ids.includes(e.id) ? ids : [...ids, e.id]));
      setSaveNotice({ error: false, message: `${e.fr} is already in your notebook.` });
      return;
    }
    let saved = false;
    try {
      saveToNotebook({ id: `nb-search-${Date.now()}`, fr: e.fr, en: e.en });
      saved = notebookHas(getNotebook(), e);
    } catch {
      saved = false;
    }
    if (!saved) {
      setSaveNotice({ error: true, message: `Could not save ${e.fr}. Your search is still here; please try again.` });
      return;
    }
    setSavedIds((ids) => (ids.includes(e.id) ? ids : [...ids, e.id]));
    setSaveNotice({ error: false, message: `${e.fr} saved to your notebook.` });
  };

  const Row = ({ icon: RowIcon, title, sub, badge, onClick, trailing }) => (
    <div className="flex items-center gap-3 bg-surface border border-line rounded-xl px-3.5 py-2.5">
      <span className="w-8 h-8 shrink-0 grid place-items-center rounded-lg bg-surface2 text-ink"><RowIcon size={14} /></span>
      <button onClick={onClick} disabled={!onClick} className="flex-1 min-w-0 text-left">
        <span className="flex items-center gap-2">
          <span className="text-sm font-semibold text-ink truncate" lang="fr">{title}</span>
          {badge && <span className={TAG_PILL}>{badge}</span>}
        </span>
        {sub && <span className="block text-xs text-ink3 truncate">{sub}</span>}
      </button>
      {trailing}
    </div>
  );

  return (
    <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-[70] bg-bg flex flex-col focus:outline-none" role="dialog" aria-modal="true" aria-label="Search">
      <div className="shrink-0 border-b border-line bg-surface px-4 py-3">
        <div className="max-w-md mx-auto flex items-center gap-2">
          <Search size={16} className="text-ink3 shrink-0" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setSaveNotice(null); }}
            placeholder="Search words, scenarios, grammar, texts…"
            aria-label="Search the whole studio"
            className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink3 focus:outline-none py-2"
          />
          <button onClick={onClose} aria-label="Close search" className="min-h-11 min-w-11 w-9 h-9 grid place-items-center rounded-full text-ink2 hover:bg-surface2 hover:text-ink shrink-0">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto nice-scroll px-4 py-4">
        <p role="status" aria-live="polite" className="sr-only">
          {results ? `${total} result${total === 1 ? '' : 's'}` : ''}
        </p>
        <div className="max-w-md mx-auto space-y-4">
          {saveNotice && (
            <p
              role={saveNotice.error ? 'alert' : 'status'}
              aria-live={saveNotice.error ? 'assertive' : 'polite'}
              aria-atomic="true"
              className="text-xs text-center text-ink2"
            >
              {saveNotice.message}
            </p>
          )}
          {!results && (
            <div className="space-y-4 py-2">
              <p className="text-xs text-ink3 text-center">
                Type at least two letters — accents optional, French or English.
              </p>
              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2 mb-2">Jump straight to</h3>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ['A conversation', jump.scenario && { type: 'scenario', id: jump.scenario.id }, MessageCircle],
                    ['A grammar topic', featureAvailableNow('grammar') && jump.grammar && { type: 'grammar', id: jump.grammar.id }, Book],
                    ['Something to read', hasCapabilityNow('reading-library') && jump.reading && { type: 'reading', id: jump.reading.id }, BookOpen],
                    ['Something to hear', hasCapabilityNow('listening-library') && jump.listening && { type: 'listening', id: jump.listening.id }, Volume],
                    ['Field Notes', { type: 'field-notes' }, Bookmark],
                  ].map(([label, go, Icon]) => (
                    <button key={label} onClick={() => go && onGo(go)} disabled={!go}
                      className="flex items-center gap-2.5 bg-surface border border-line rounded-xl px-3.5 py-3 text-left hover:border-ink3 transition-colors disabled:opacity-50">
                      <span className="w-8 h-8 shrink-0 grid place-items-center rounded-lg bg-surface2 text-ink"><Icon size={15} /></span>
                      <span className="text-xs font-semibold text-ink">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-ink3 text-center">
                Try «bonjour», «subjonctif», «doctor», «fromage»…
              </p>
            </div>
          )}
          {results && total === 0 && (
            <div className="text-center py-10 space-y-2">
              <Mascot mood="rest" size={56} className="mx-auto text-ink opacity-80" aria-hidden="true" />
              <p className="text-sm text-ink2">Nothing for «{q.trim()}»</p>
              <p className="text-xs text-ink3">Try a shorter word, or search in English.</p>
            </div>
          )}
          {results && results.words.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Words</h3>
              {results.words.map((e) => {
                const saved = isSaved(e);
                return (
                  <Row key={e.id} icon={BookOpen} title={e.fr} sub={e.en}
                    trailing={
                      <span className="flex items-center gap-1 shrink-0">
                        <SpeakButton text={e.fr} label="Listen" />
                        <button
                          type="button"
                          onClick={() => save(e)}
                          disabled={saved}
                          aria-label={saved ? `${e.fr} is saved in your notebook` : `Save ${e.fr} to your notebook`}
                          className="btn btn-secondary min-h-11 min-w-11 px-2.5 rounded-lg text-[11px] disabled:opacity-50 inline-flex items-center justify-center gap-1"
                        >
                          {saved ? <><Check size={12} /><span>Saved</span></> : 'Save'}
                        </button>
                      </span>
                    }
                  />
                );
              })}
            </section>
          )}
          {results && results.scenarios.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Conversations</h3>
              {results.scenarios.map((s) => (
                <Row key={s.id} icon={MessageCircle} title={s.title} sub={s.setup} onClick={() => onGo({ type: 'scenario', id: s.id })} />
              ))}
            </section>
          )}
          {results && results.grammar.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Grammar</h3>
              {results.grammar.map((t) => (
                <Row key={t.id} icon={Book} title={t.title} sub={t.summary} badge={t.cefr} onClick={() => onGo({ type: 'grammar', id: t.id })} />
              ))}
            </section>
          )}
          {results && results.reading.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Reading</h3>
              {results.reading.map((t) => (
                <Row key={t.id} icon={BookOpen} title={t.title} sub={t.description} badge={t.cefr} onClick={() => onGo({ type: 'reading', id: t.id })} />
              ))}
            </section>
          )}
          {results && results.listening.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Listening</h3>
              {results.listening.map((t) => (
                <Row key={t.id} icon={Volume} title={t.title} sub={t.description} badge={t.cefr} onClick={() => onGo({ type: 'listening', id: t.id })} />
              ))}
            </section>
          )}
          {results && results.fieldNotes.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Your Field Notes</h3>
              {results.fieldNotes.map((note) => (
                <Row key={note.id} icon={Bookmark} title={note.french} sub={note.meaning || contextLabel(note.context)} onClick={() => onGo({ type: 'field-notes' })} />
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
