import { useMemo, useState } from 'react';
import { buildTree, lessonsRequired, MAX_CROWNS, type SectionView, type SkillView } from '../../engine/course';
import { nextLesson } from '../../engine/plan';
import { skillProgress } from '../../engine/types';
import { useApp, useLp } from '../data/store';
import { now } from '../data/clock';
import { go } from '../router';
import { Portrait } from '../components/Portrait';

export function TreeScreen() {
  const { ctx } = useApp();
  const lp = useLp();
  const tree = useMemo(() => (ctx ? buildTree(ctx.course, lp, now()) : []), [ctx, lp]);
  const [open, setOpen] = useState<string | null>(null);
  if (!ctx) return null;
  const firstCore = tree.findIndex((s) => /^s[1-4]$/.test(s.id));
  const openSkill = open ? tree.flatMap((s) => s.rows.flatMap((r) => r.skills)).find((k) => k.ref.id === open) : undefined;

  return (
    <div>
      {tree.map((sec, i) => {
        const available = sec.rows.some((r) => r.skills.some((k) => k.ref.available));
        if (sec.id === 'bonus') return <BonusTeaser key={sec.id} sec={sec} />;
        if (sec.id === 's0' && !available) return null;
        if (!available || (i > firstCore && !sec.unlocked && !available)) return <SectionTeaser key={sec.id} sec={sec} />;
        return <Section key={sec.id} sec={sec} onOpen={setOpen} />;
      })}
      {openSkill && <SkillSheet sk={openSkill} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Section({ sec, onOpen }: { sec: SectionView; onOpen: (id: string) => void }) {
  const [showCanDo, setShowCanDo] = useState(false);
  return (
    <section aria-labelledby={`sec-${sec.id}`}>
      <div className="section-head">
        <h2 id={`sec-${sec.id}`}>{sec.title}</h2>
        <span className="muted">{sec.titleEn}</span>
        <span className="cefr">{sec.cefr}</span>
        <span className="spacer" />
        {sec.canDo.length > 0 && <button className="linkish small" onClick={() => setShowCanDo((v) => !v)} aria-expanded={showCanDo}>What you'll be able to do</button>}
      </div>
      {showCanDo && <ul className="card small" style={{ margin: '0 0 1rem', paddingLeft: '2rem' }}>{sec.canDo.map((c) => <li key={c}>{c}</li>)}</ul>}
      {!sec.unlocked && <p className="locked-note">Finish the section above, or pass its checkpoint, to open this one.</p>}
      {sec.rows.map((r) => (
        <div className="tree-row" key={r.row}>
          {r.skills.map((k) => <Node key={k.ref.id} sk={k} onOpen={onOpen} />)}
        </div>
      ))}
      {sec.checkpointId && (
        <div className="checkpoint">
          <div className="gate">{sec.checkpointPassed ? '✓ ' : ''}Checkpoint {sec.id.slice(1)}</div>
          <span className="muted small">{sec.checkpointPassed ? 'Passed' : sec.complete ? 'Ready when you are — checkpoint exams arrive with the full section.' : 'Finish every skill above, or test out with the checkpoint exam (coming with the full section).'}</span>
        </div>
      )}
    </section>
  );
}

function SectionTeaser({ sec }: { sec: SectionView }) {
  return (
    <section className="card" style={{ margin: '1.4rem 0', opacity: 0.8 }}>
      <div className="row"><h2 style={{ margin: 0 }}>{sec.title}</h2><span className="muted">{sec.titleEn}</span><span className="cefr">{sec.cefr}</span></div>
      <p className="muted small" style={{ margin: '0.4rem 0 0' }}>{sec.rows.reduce((n, r) => n + r.skills.length, 0)} skills · being written. {sec.canDo[0] ? `You'll be able to: ${sec.canDo.slice(0, 2).join('; ').toLowerCase()}…` : ''}</p>
    </section>
  );
}

function BonusTeaser({ sec }: { sec: SectionView }) {
  const n = sec.rows.reduce((a, r) => a + r.skills.length, 0);
  return (
    <section className="card row" style={{ margin: '1.4rem 0' }}>
      <span style={{ fontSize: '1.8rem' }} aria-hidden>🎁</span>
      <div className="spacer"><b>{n} bonus skills</b><div className="muted small">Slang, regional varieties, fiestas and more — bought with coins in the shop.</div></div>
      <a className="btn sm" href="#/shop">Shop</a>
    </section>
  );
}

function Node({ sk, onOpen }: { sk: SkillView; onOpen: (id: string) => void }) {
  const disabled = sk.status === 'coming-soon';
  const discCls = sk.status === 'coming-soon' ? 'soon' : sk.status === 'locked' ? 'locked' : sk.mastered ? 'gold' : sk.level === 0 ? 'lvl-0' : '';
  const frac = sk.status === 'open' && sk.level < MAX_CROWNS ? sk.lessonsDone / Math.max(1, sk.required) : 0;
  const label = `${sk.ref.title} (${sk.ref.titleEn}). ${sk.status === 'coming-soon' ? 'Coming soon.' : sk.status === 'locked' ? 'Locked.' : `Level ${sk.level} of ${MAX_CROWNS}${sk.cracked ? ', needs practice' : ''}.`}`;
  return (
    <button className="node" onClick={() => onOpen(sk.ref.id)} disabled={disabled} aria-label={label} title={disabled ? 'Coming soon' : undefined}>
      <span className={`disc ${discCls}`}>
        {frac > 0 && (
          <svg className="ring" viewBox="0 0 102 102" aria-hidden>
            <circle cx="51" cy="51" r="47" fill="none" stroke="var(--line)" strokeWidth="5" />
            <circle cx="51" cy="51" r="47" fill="none" stroke="var(--gold)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${frac * 295.3} 295.3`} transform="rotate(-90 51 51)" />
          </svg>
        )}
        <span aria-hidden>{sk.ref.icon}</span>
        {sk.status === 'open' && sk.level > 0 && <span className="crown" aria-hidden>♛{sk.level}</span>}
        {sk.cracked && (
          <svg className="crack" viewBox="0 0 84 84" aria-hidden>
            <path d="M20 14 L 34 34 L 28 44 L 44 58 L 40 70" fill="none" stroke="var(--paper)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className="name">{sk.ref.title}</span>
      {sk.level > 0 && <Bars n={sk.bars} cracked={sk.cracked} />}
    </button>
  );
}

export function Bars({ n, cracked }: { n: number; cracked?: boolean }) {
  return (
    <span className={`bars${cracked ? ' cracked' : ''}`} aria-label={`Strength ${n} of 4`}>
      {[0, 1, 2, 3].map((i) => <i key={i} className={i < n ? 'on' : ''} />)}
    </span>
  );
}

function SkillSheet({ sk, onClose }: { sk: SkillView; onClose: () => void }) {
  const { ctx } = useApp();
  const lp = useLp();
  const sp = skillProgress(lp, sk.ref.id);
  const plan = nextLesson(sp, sk.ref.batches);
  const locked = sk.status === 'locked';
  const unbought = sk.status === 'unbought';
  const required = lessonsRequired(sk.level, sk.ref.batches);
  const cast = ctx?.course.cast.characters ?? [];
  const started = sk.level > 0 || sp.lessonsDone > 0;
  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="title">
          <span className="em" aria-hidden>{sk.ref.icon}</span>
          <div className="spacer">
            <h2 id="sheet-title" style={{ margin: 0 }}>{sk.ref.title}</h2>
            <div className="muted">{sk.ref.titleEn}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close" autoFocus>✕</button>
        </div>
        {locked ? (
          <p className="muted">Earn a crown in every skill above this row to unlock it — or test out of it now.</p>
        ) : unbought ? (
          <p className="muted">A bonus skill. Buy it in the shop.</p>
        ) : (
          <>
            <div className="row small" style={{ justifyContent: 'space-between', marginBottom: '0.3rem' }}>
              <b>{sk.mastered ? '🏅 Mastered' : `Level ${sk.level} of ${MAX_CROWNS}`}</b>
              <span className="muted">{sk.level < MAX_CROWNS ? `${sk.lessonsDone}/${required} lessons` : sk.mastered ? 'Gold' : 'Mastery challenge'}</span>
            </div>
            <div className="levelbar" aria-hidden><i style={{ width: `${sk.level >= MAX_CROWNS ? 100 : (sk.lessonsDone / Math.max(1, required)) * 100}%` }} /></div>
            {sk.level > 0 && (
              <div className="row small" style={{ marginTop: '0.6rem' }}>
                <Bars n={sk.bars} cracked={sk.cracked} />
                <span className="muted">{sk.cracked ? 'Some of this is fading. A practice session will restore it.' : sk.bars === 4 ? 'Strong' : 'Strength builds as you review over days, not minutes.'}</span>
              </div>
            )}
          </>
        )}
        <div className="row" style={{ marginTop: '0.8rem' }}>
          {sk.ref.characters.map((c) => <Portrait key={c} ch={cast.find((x) => x.id === c)} size={40} />)}
          <span className="muted small">{sk.ref.wordCount} words</span>
        </div>
        <div className="actions">
          {!locked && !unbought && (
            <button className={`btn wide ${plan.kind === 'mastery' ? 'gold' : 'primary'}`} onClick={() => go(`/lesson/${sk.ref.id}?mode=next`)}>
              {plan.kind === 'learn' ? (started ? 'Continue' : 'Start') : plan.kind === 'deepen' ? 'Level up' : plan.kind === 'mastery' ? 'Mastery challenge' : 'Practice'} · {plan.label}
            </button>
          )}
          <div className="two">
            <button className="btn" onClick={() => go(`/tips/${sk.ref.id}`)}>📘 Tips</button>
            {started && !locked ? (
              <button className="btn" onClick={() => go(`/lesson/${sk.ref.id}?mode=practice`)} title="Strengthen without leveling up">🏋️ Practice</button>
            ) : (
              <button className="btn" onClick={() => go(`/lesson/${sk.ref.id}?mode=testout`)} title="Skip to Level 1 with a 3-heart test">⏭️ Test out</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
