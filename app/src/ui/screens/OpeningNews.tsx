import { useApp } from '../data/store';

/** Streak news from the time away: told plainly, once, without guilt. */
export function OpeningNews() {
  const { openingEvents, dismissOpening } = useApp();
  if (!openingEvents.length) return null;
  const lines = openingEvents.flatMap((e) => {
    if (e.type === 'freeze-used') return [`🧊 A streak freeze covered ${new Date(e.day + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}.`];
    if (e.type === 'streak-lost') return [`Your ${e.was}-day streak has reset. Welcome back — one lesson starts a new one.`];
    if (e.type === 'wager-lost') return ['The double-or-nothing wager ended with the streak.'];
    return [];
  });
  if (!lines.length) return null;
  return (
    <div className="main" style={{ paddingBottom: 0 }}>
      <div className="card row" role="status">
        <div className="spacer">{lines.map((l) => <div key={l}>{l}</div>)}</div>
        <button className="btn sm" onClick={dismissOpening}>OK</button>
      </div>
    </div>
  );
}
