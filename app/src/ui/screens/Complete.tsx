import { useEffect, useState } from 'react';
import type { CompleteOutput } from '../../engine/complete';
import type { GameEvent } from '../../engine/gamify';
import type { Session } from '../../engine/session';
import { useApp } from '../data/store';
import { today } from '../data/clock';

const LANG = { es: 'Spanish', fr: 'French' } as const;

export function CompleteScreen({ out, session, skillTitle, lang, onDone }: { out: CompleteOutput; session: Session; skillTitle?: string; lang: 'es' | 'fr'; onDone: () => void }) {
  const { profile } = useApp();
  const s = out.summary;
  const failed = session.status === 'failed';
  const xp = useCountUp(s.xp);
  const mins = Math.floor(s.timeMs / 60000);
  const secs = Math.round((s.timeMs % 60000) / 1000);
  const todayXp = profile.xpByDay[today()] ?? 0;
  const goalFrac = Math.min(1, todayXp / profile.dailyGoal);

  useEffect(() => {
    // ignore the Enter that finished the lesson: React can mount this screen while that key event is still bubbling
    const armedAt = performance.now();
    const h = (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.repeat && e.timeStamp > armedAt) { e.preventDefault(); onDone(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onDone]);

  const title = failed
    ? (session.lesson.kind === 'test-out' ? 'Not this time' : 'Out of hearts')
    : session.lesson.kind === 'mastery' ? (s.passed ? 'Mastered!' : 'So close') : s.perfect ? 'Perfect lesson!' : 'Lesson complete!';
  const lines = describe(out.events, skillTitle, lang);
  if (s.perfect && (session.lesson.kind === 'learn' || session.lesson.kind === 'deepen')) lines.push({ glyph: '✨', text: 'Perfect lesson · +1 coin' });
  if (s.newWords > 0) lines.push({ glyph: '🆕', text: `${s.newWords} new ${s.newWords === 1 ? 'word' : 'words'}` });

  return (
    <div className="complete">
      <h1>{title}</h1>
      {failed && <p className="muted">{session.lesson.kind === 'test-out' ? 'You can start the skill normally — your answers still taught the memory model what you know.' : 'Hearts are only on because hardcore mode is on (Settings). Try again whenever you like.'}</p>}
      {session.lesson.kind === 'mastery' && !s.passed && !failed && <p className="muted">The mastery challenge needs 90% on the first try. You got {Math.round(s.accuracy * 100)}%. Practice a little and try again — it’s free.</p>}
      <div className="tally">
        <div className="t xp"><div className="k">Total XP</div><div className="v">{xp}</div></div>
        <div className="t acc"><div className="k">Accuracy</div><div className="v">{Math.round(s.accuracy * 100)}%</div></div>
        <div className="t time"><div className="k">Time</div><div className="v">{mins}:{String(secs).padStart(2, '0')}</div></div>
      </div>
      <div className="row" style={{ gap: '1rem' }}>
        <GoalRing frac={goalFrac} />
        <div style={{ textAlign: 'left' }}>
          <b>{todayXp} / {profile.dailyGoal} XP today</b>
          <div className="muted small">{goalFrac >= 1 ? `Daily goal met · ${profile.streak.count}-day streak` : `${profile.dailyGoal - todayXp} XP to your daily goal`}</div>
        </div>
      </div>
      {lines.length > 0 && <div className="events">{lines.map((l, i) => <div className="event" key={i}><span className="glyph" aria-hidden>{l.glyph}</span>{l.text}</div>)}</div>}
      {s.wrong.length > 0 && (
        <details className="card" style={{ width: 'min(460px, 100%)', textAlign: 'left' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Review {s.wrong.length} {s.wrong.length === 1 ? 'mistake' : 'mistakes'}</summary>
          <ul className="small" style={{ paddingLeft: '1.2rem', marginTop: '0.5rem' }}>
            {s.wrong.slice(0, 8).map((w, i) => <li key={i}>{w.given ? <><s className="muted">{w.given}</s> → </> : null}<b lang={lang}>{w.best}</b></li>)}
          </ul>
        </details>
      )}
      <button className="btn primary" style={{ minWidth: 220 }} onClick={onDone} autoFocus>Continue</button>
    </div>
  );
}

function describe(events: GameEvent[], skillTitle: string | undefined, lang: 'es' | 'fr'): { glyph: string; text: string }[] {
  const out: { glyph: string; text: string }[] = [];
  for (const e of events) {
    switch (e.type) {
      case 'level-up': out.push({ glyph: '👑', text: `${skillTitle ?? 'Skill'} reached level ${e.level} · +${e.coins} coins` }); break;
      case 'mastered': out.push({ glyph: '🏅', text: `${skillTitle ?? 'Skill'} mastered — it’s gold now` }); break;
      case 'goal-met': out.push({ glyph: '🎯', text: `Daily goal met · +${e.coins} coins` }); break;
      case 'streak-extended': out.push({ glyph: '🔥', text: e.count === 1 ? 'Streak started' : `${e.count}-day streak` }); break;
      case 'streak-milestone': out.push({ glyph: '🏆', text: `${e.count}-day milestone · +${e.coins} coins` }); break;
      case 'lang-level': out.push({ glyph: '⭐', text: `${LANG[lang]} level ${e.level}` }); break;
      case 'wager-won': out.push({ glyph: '💰', text: `Double or nothing: won · +${e.coins} coins` }); break;
      case 'freeze-used': out.push({ glyph: '🧊', text: 'A streak freeze covered a missed day' }); break;
      default: break;
    }
  }
  return out;
}

function GoalRing({ frac }: { frac: number }) {
  const c = 2 * Math.PI * 26;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--line)" strokeWidth="7" />
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${frac * c} ${c}`} transform="rotate(-90 32 32)" style={{ transition: 'stroke-dasharray 0.8s ease' }} />
      <text x="32" y="37" textAnchor="middle" fontSize="15" fill="var(--ink)" fontWeight="700">{frac >= 1 ? '✓' : `${Math.round(frac * 100)}%`}</text>
    </svg>
  );
}

function useCountUp(target: number): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (target <= 0) { setV(0); return; }
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700);
      setV(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
