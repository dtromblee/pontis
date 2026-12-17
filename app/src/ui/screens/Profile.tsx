import { useMemo } from 'react';
import { courseStats } from '../../engine/course';
import { addDays, DAILY_GOALS, goalMetOn, levelInfo } from '../../engine/gamify';
import { useApp, useLp } from '../data/store';
import { today } from '../data/clock';

const LANG = { es: 'Spanish', fr: 'French' } as const;

export function ProfileScreen() {
  const { ctx, profile, progress, updateProfile } = useApp();
  const lp = useLp();
  const stats = useMemo(() => (ctx ? courseStats(ctx.course, lp) : null), [ctx, lp]);
  if (!ctx || !stats) return null;
  const lvl = levelInfo(lp.xp);
  const t = today();
  // five weeks ending this week (Mon–Sun rows)
  const dow = (new Date(t + 'T12:00').getDay() + 6) % 7;
  const start = addDays(t, -dow - 28);
  const days = Array.from({ length: 35 }, (_, i) => addDays(start, i));
  const totalXp = progress.es.xp + progress.fr.xp;

  return (
    <div className="stack">
      <div className="row">
        <div className="spacer">
          <h1 style={{ margin: 0 }}>{profile.name || 'Your profile'}</h1>
          <div className="muted small">Learning since {new Date(profile.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <b>{LANG[profile.activeLang]} · level {lvl.level}</b>
          <span className="muted small">{lp.xp} XP{lvl.next ? ` · ${lvl.next - lp.xp} to level ${lvl.level + 1}` : ' · top level'}</span>
        </div>
        <div className="levelbar" style={{ marginTop: '0.5rem' }}><i style={{ width: `${lvl.progress * 100}%` }} /></div>
      </div>

      <div className="stat-grid">
        <Stat glyph="🔥" v={profile.streak.count} k={`day streak · best ${profile.streak.best}`} />
        <Stat glyph="⚡" v={totalXp} k="total XP" />
        <Stat glyph="👑" v={`${stats.crowns}/${stats.maxCrowns}`} k="crowns" />
        <Stat glyph="🏅" v={stats.golds} k="mastered skills" />
        <Stat glyph="🔤" v={stats.words} k="words studied" />
        <Stat glyph="🧩" v={stats.chunks + stats.grammar} k="phrases & grammar points" />
        <Stat glyph="📖" v={Object.keys(lp.storiesDone).length} k="stories read" />
        <Stat glyph="🎧" v={`${Math.round(lp.inputMinutes)} min`} k="listening & reading" />
        <Stat glyph="✅" v={lp.lessonsCompleted} k={`lessons · ${lp.perfectLessons} perfect`} />
      </div>

      <div className="card">
        <h2>Daily goal</h2>
        <div className="seg" role="group" aria-label="Daily goal">
          {DAILY_GOALS.map((g) => <button key={g.goal} aria-pressed={profile.dailyGoal === g.goal} onClick={() => updateProfile((p) => ({ ...p, dailyGoal: g.goal }))}>{g.label} · {g.goal}</button>)}
        </div>
        <h3 style={{ marginTop: '1.2rem' }}>Last five weeks</h3>
        <div className="heat" role="img" aria-label="Calendar of days the daily goal was met">
          {days.map((d) => {
            const s = goalMetOn(profile, d);
            const part = s === 'none' && (profile.xpByDay[d] ?? 0) > 0;
            return <i key={d} title={`${d}: ${profile.xpByDay[d] ?? 0} XP${s === 'frozen' ? ' (freeze)' : ''}`} className={[s === 'met' ? 'met' : s === 'frozen' ? 'frozen' : part ? 'part' : '', d === t ? 'today' : ''].join(' ')} />;
          })}
        </div>
        <p className="muted small" style={{ marginTop: '0.6rem' }}>Filled: goal met · light: some practice · blue: a streak freeze covered it.</p>
      </div>

      <div className="card">
        <h2>How far along am I?</h2>
        <p className="small">The course aims to take you from about <b>A1</b> to <b>B1+/low B2</b>. A section’s checkpoint gives an honest estimate per area once it’s passed. Reaching B2 also takes outside listening and reading: aim for a few hundred hours of real input (podcasts, series, books). Stories and podcasts here count toward it.</p>
      </div>
    </div>
  );
}

function Stat({ glyph, v, k }: { glyph: string; v: number | string; k: string }) {
  return (
    <div className="stat-card"><span className="glyph" aria-hidden>{glyph}</span><div><div className="v">{v}</div><div className="k">{k}</div></div></div>
  );
}
