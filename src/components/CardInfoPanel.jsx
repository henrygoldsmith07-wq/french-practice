import { cardInfo } from '../lib/cardInfo';

// Anki's Card Info, adapted to Le Studio's plain-English review surface.
// Every number here is read from the card the scheduler already stores; no
// mastery claim, ease multiplier or missing history is invented.
export default function CardInfoPanel({ card, now, onClose }) {
  const info = cardInfo(card, now ?? Date.now());

  return (
    <section
      id="card-info-panel"
      role="region"
      aria-labelledby="card-info-title"
      className="bg-surface border border-line rounded-2xl p-4 space-y-3 text-left"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id="card-info-title" className="text-sm font-semibold text-ink">Card info</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close card info"
          className="text-xs font-semibold text-ink3 hover:text-ink px-2 py-1 rounded-lg"
        >
          Close
        </button>
      </div>

      {!info ? (
        <p className="text-xs text-ink3 leading-relaxed">
          This word hasn't been studied yet, so there's no answer history to show.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            <Fact label="Next review" value={info.due} />
            <Fact label="Last gap" value={info.interval} />
            <Fact
              label="Recall chance"
              value={info.recallPercent == null ? 'Not enough data' : `${info.recallPercent}%`}
            />
            <Fact label="Misses" value={String(info.misses)} />
            <Fact label="Reviews since last miss" value={String(info.reviews)} />
            <Fact label="Answers stored" value={String(info.answersLogged)} />
          </dl>

          <div className="border-t border-line pt-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink2 mb-1.5">
              Recent answers
            </h4>
            {info.recent.length === 0 ? (
              <p className="text-xs text-ink3">No answers logged yet.</p>
            ) : (
              <ol className="space-y-1">
                {info.recent.map((answer) => (
                  <li key={answer.key} className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-ink">{answer.rating}</span>
                    <span className="text-ink3 tabular-nums">{answer.date}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Fact({ label, value }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-ink3">{label}</dt>
      <dd className="text-sm font-semibold text-ink tabular-nums">{value}</dd>
    </div>
  );
}
