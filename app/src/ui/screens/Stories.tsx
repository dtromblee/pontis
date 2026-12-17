import { useEffect, useState } from 'react';
import { skillProgress } from '../../engine/types';
import { useApp, useLp } from '../data/store';
import { loadStory } from '../data/content';
import type { CompiledStory } from '../data/storyTypes';
import { Portrait } from '../components/Portrait';
import { go } from '../router';

export function StoriesScreen() {
  const { ctx, profile } = useApp();
  const lp = useLp();
  const [loaded, setLoaded] = useState<Record<string, CompiledStory>>({});
  const stories = ctx?.course.stories ?? [];
  useEffect(() => {
    for (const s of stories) if (s.available) loadStory(profile.activeLang, s.id).then((st) => setLoaded((m) => ({ ...m, [s.id]: st })), () => undefined);
  }, [stories, profile.activeLang]);
  if (!ctx) return null;
  const skillTitle = (id: string) => ctx.course.sections.flatMap((s) => s.skills).find((k) => k.id === id)?.title ?? id;
  const sections = [...new Set(stories.map((s) => s.section))];
  return (
    <div>
      <h1>Stories</h1>
      <p className="muted">Short voiced scenes with the cast, using what you’ve learned. Tap any dotted word for its meaning. Each new story is worth about 15 XP and counts toward your listening hours.</p>
      {sections.map((sec) => (
        <section key={sec}>
          <h2 className="section-head">{ctx.course.sections.find((s) => s.id === sec)?.title ?? sec}</h2>
          <div className="story-list">
            {stories.filter((s) => s.section === sec).map((s) => {
              const unlocked = s.available && skillProgress(lp, s.unlockAfter).level >= 1;
              const st = loaded[s.id];
              const chars = (st?.characters ?? []).map((c) => ctx.course.cast.characters.find((x) => x.id === c));
              return (
                <button key={s.id} className="story-card" disabled={!unlocked} onClick={() => go(`/story/${s.id}`)}>
                  <div className="covers">{chars.map((c, i) => <Portrait key={i} ch={c} size={52} expression={i === 0 ? 'happy' : 'neutral'} />)}</div>
                  <b lang={profile.activeLang}>{s.title}</b>
                  <span className="muted small">{s.titleEn}</span>
                  {lp.storiesDone[s.id] ? <span className="done">✓ Read</span> : unlocked ? <span className="new-badge">New</span> : <span className="muted small">🔒 After “{skillTitle(s.unlockAfter)}”</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
