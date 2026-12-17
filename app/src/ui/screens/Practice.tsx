import { useMemo } from 'react';
import { isDue } from '../../engine/srs';
import { useApp, useLp } from '../data/store';
import { now } from '../data/clock';
import { go } from '../router';

export function PracticeScreen() {
  const { ctx } = useApp();
  const lp = useLp();
  const t = now();
  const { due, studied } = useMemo(() => {
    let due = 0, studied = 0;
    for (const st of Object.values(lp.kcs)) { if (st.card.reps === 0) continue; studied++; if (isDue(st.card, t)) due++; }
    return { due, studied };
  }, [lp, t]);
  if (!ctx) return null;
  return (
    <div className="stack">
      <h1>Practice</h1>
      <p className="muted">Practice never costs anything and is never locked. Lessons already mix in about one review in five; these are for when you want more.</p>
      <PracticeCard glyph="🧠" title="Strengthen" desc={studied === 0 ? 'Finish a lesson first — there’s nothing to review yet.' : due > 0 ? `${due} of the ${studied} things you’ve studied are due. Reviewing them now is what makes them stick.` : `Nothing is due — your ${studied} items are fresh. Reviewing early helps less, but it doesn’t hurt.`} action="Start" disabled={studied === 0} onClick={() => go('/lesson/review')} />
      <PracticeCard glyph="🩹" title="Mistakes" desc={lp.mistakes.length ? `Retry the ${lp.mistakes.length} sentence${lp.mistakes.length === 1 ? '' : 's'} you missed recently. Each one leaves the list when you get it right here.` : 'No recent mistakes to retry.'} action="Start" disabled={!lp.mistakes.length} onClick={() => go('/lesson/mistakes')} />
      <PracticeCard glyph="⏱️" title="Timed practice" desc="30 seconds plus 7 per correct answer, up to 20 XP. Arrives with Section 1." action="Soon" disabled onClick={() => undefined} />
      <PracticeCard glyph="🏋️" title="Conjugation gym" desc="Verb × tense × person drills against the clock. Arrives with Section 1." action="Soon" disabled onClick={() => undefined} />
      <PracticeCard glyph="🎧" title="Dictation and commute mode" desc="Listen-and-type sprints, and an audio-only drill for when your hands are busy. Arrives with Section 1." action="Soon" disabled onClick={() => undefined} />
    </div>
  );
}

function PracticeCard({ glyph, title, desc, action, disabled, onClick }: { glyph: string; title: string; desc: string; action: string; disabled?: boolean; onClick: () => void }) {
  return (
    <div className="shop-item">
      <span className="glyph" aria-hidden>{glyph}</span>
      <div className="info"><b>{title}</b><span className="muted small">{desc}</span></div>
      <button className="btn primary sm" disabled={disabled} onClick={onClick}>{action}</button>
    </div>
  );
}
