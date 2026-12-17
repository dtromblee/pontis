import { useEffect, useState } from 'react';
import type { CompiledSkill } from '../../content/schema';
import { useApp } from '../data/store';
import { loadSkill } from '../data/content';
import { Markdown } from '../components/Markdown';
import { Portrait } from '../components/Portrait';
import { PlayButton } from '../exercises/common';
import { go } from '../router';

export function TipsScreen({ id }: { id: string }) {
  const { ctx, profile } = useApp();
  const [skill, setSkill] = useState<CompiledSkill | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { loadSkill(profile.activeLang, id).then(setSkill, (e: Error) => setErr(e.message)); }, [id, profile.activeLang]);
  if (err) return <p>{err}</p>;
  if (!skill || !ctx) return <p className="muted" aria-busy>Loading…</p>;
  const cast = ctx.course.cast.characters;
  const lang = profile.activeLang;
  return (
    <article>
      <div className="row" style={{ marginBottom: '0.5rem' }}>
        <button className="icon-btn" onClick={() => go('/')} aria-label="Back">←</button>
        <span style={{ fontSize: '2rem' }} aria-hidden>{skill.icon}</span>
        <div><h1 style={{ margin: 0 }}>{skill.title}</h1><div className="muted">{skill.titleEn} · Tips & notes</div></div>
      </div>

      {skill.scene.length > 0 && (
        <div className="card" style={{ margin: '1rem 0' }}>
          {skill.scene.map((l, i) => (
            <div key={i} className="row" style={{ alignItems: 'flex-start', margin: '0.4rem 0' }}>
              <Portrait ch={cast.find((c) => c.id === l.speaker)} size={40} />
              <div className="spacer">
                <div className="row"><PlayButton s={{ text: l.t, audio: l.audio, lang, speaker: l.speaker }} /><span lang={lang}>{l.t}</span></div>
                <div className="muted small">{l.en}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Markdown source={skill.tips} />

      <h2 style={{ marginTop: '1.6rem' }}>Words in this skill</h2>
      <div className="word-list">
        {skill.words.map((w) => (
          <div className="w" key={w.kc}>
            <div className="row">
              <PlayButton s={{ text: w.show ?? w.lemma.replace(/#.*$/, ''), audio: w.audio, lang }} />
              <div>
                <b lang={lang}>{w.show ?? w.lemma.replace(/#.*$/, '')}</b>{w.gender && <span className="muted small"> · {w.gender}</span>}
                <div className="muted small">{w.en.join(', ')}</div>
              </div>
            </div>
            {w.table && <div className="small" style={{ marginTop: '0.3rem' }} lang={lang}>{w.table}</div>}
            {w.region && <div className="region">🗺️ {w.region}</div>}
          </div>
        ))}
      </div>
      <div className="center" style={{ marginTop: '1.5rem' }}>
        <button className="btn primary" onClick={() => go(`/lesson/${skill.id}?mode=next`)}>Start a lesson</button>
      </div>
    </article>
  );
}
