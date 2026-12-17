/**
 * Plays a story one step at a time: lines are voiced and revealed in order,
 * challenges block until answered (wrong answers can be retried, as in the
 * old Stories tab).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { completeStory, type StoryResult } from '../../engine/plan';
import { useApp, useLp } from '../data/store';
import { loadStory } from '../data/content';
import type { CompiledStory, CompiledStoryLine, StoryChallenge } from '../data/storyTypes';
import { now, today } from '../data/clock';
import { go } from '../router';
import { Portrait } from '../components/Portrait';
import { Tokens } from '../components/Tokens';
import { speak, stopAudio } from '../audio/voice';
import { sfx } from '../audio/sfx';
import { PlayButton } from '../exercises/common';

export function StoryPlayer({ id }: { id: string }) {
  const { ctx, profile, commit } = useApp();
  const lp = useLp();
  const lang = profile.activeLang;
  const [story, setStory] = useState<CompiledStory | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [solved, setSolved] = useState<Record<number, boolean>>({});
  const [firstTry, setFirstTry] = useState<Record<number, boolean>>({});
  const [showEn, setShowEn] = useState(false);
  const [result, setResult] = useState<StoryResult | null>(null);
  const started = useRef(now());
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => { loadStory(lang, id).then(setStory, (e: Error) => setErr(e.message)); return () => stopAudio(); }, [lang, id]);

  const lines = useMemo(() => (story?.steps ?? []).flatMap((s) => ('line' in s ? [s.line] : [])), [story]);
  const cur = story?.steps[step];
  const blocked = !!cur && 'challenge' in cur && !solved[step];

  // voice each line as it appears
  useEffect(() => {
    if (cur && 'line' in cur) void speak({ text: cur.line.t, audio: cur.line.audio, lang, speaker: cur.line.speaker });
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [step, cur, lang]);

  const next = useCallback(() => {
    if (!story || blocked) return;
    if (step + 1 < story.steps.length) { setStep(step + 1); return; }
    // finished
    const challenges = story.steps.filter((s) => 'challenge' in s).length;
    const right = Object.values(firstTry).filter(Boolean).length;
    const r = completeStory({ profile: useApp.getState().profile, lp: useApp.getState().progress[lang], storyId: story.id, lines: lines.length, challengesRight: right, challenges, elapsedMs: now() - started.current, today: today(), now: now() });
    commit(r.profile, r.lp);
    sfx.complete();
    setResult(r);
  }, [story, blocked, step, firstTry, lines.length, lang, commit]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === 'Enter' && t?.tagName !== 'BUTTON') { e.preventDefault(); if (result) go('/stories'); else next(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [next, result]);

  if (err) return <div className="complete"><p>{err}</p><button className="btn" onClick={() => go('/stories')}>Back</button></div>;
  if (!story || !ctx) return <div className="complete muted" aria-busy>Loading…</div>;
  const cast = ctx.course.cast.characters;

  if (result) {
    return (
      <div className="complete">
        <h1>Story complete!</h1>
        <p lang={lang} style={{ fontFamily: 'var(--serif)', fontSize: '1.3rem' }}>{story.title}</p>
        <div className="tally" style={{ gridTemplateColumns: 'repeat(2, minmax(110px, 1fr))', width: 'min(320px, 100%)' }}>
          <div className="t xp"><div className="k">XP</div><div className="v">+{result.xp}</div></div>
          <div className="t acc"><div className="k">First try</div><div className="v">{Object.values(firstTry).filter(Boolean).length}/{story.steps.filter((s) => 'challenge' in s).length}</div></div>
        </div>
        {!result.firstTime && <p className="muted small">Replays earn a little XP — the story itself is the reward the second time.</p>}
        <p className="muted small">Listening and reading time so far: {formatMinutes(lp.inputMinutes)}</p>
        <button className="btn primary" onClick={() => go('/stories')} autoFocus>Continue</button>
      </div>
    );
  }

  let lineNo = -1;
  return (
    <div className="lesson">
      <div className="lesson-top">
        <button className="icon-btn" onClick={() => { stopAudio(); go('/stories'); }} aria-label="Leave story">✕</button>
        <div className="progress"><i style={{ width: `${((step + 1) / story.steps.length) * 100}%` }} /></div>
        <button className="btn sm" aria-pressed={showEn} onClick={() => setShowEn((v) => !v)} title="Show English under each line">{showEn ? 'Hide' : 'Show'} English</button>
      </div>
      <div className="story">
        <h1 lang={lang} style={{ marginTop: '0.5rem' }}>{story.title}</h1>
        {story.steps.slice(0, step + 1).map((s, i) => {
          if ('line' in s) {
            lineNo++;
            return <Line key={i} line={s.line} ch={cast.find((c) => c.id === s.line.speaker)} lang={lang} showEn={showEn} />;
          }
          return (
            <Challenge key={i} c={s.challenge} lines={lines} lang={lang} solved={!!solved[i]} onSolved={(first) => { setSolved((m) => ({ ...m, [i]: true })); setFirstTry((m) => ({ ...m, [i]: first })); }} />
          );
        })}
        <div ref={bottom} />
      </div>
      <div className="story-foot">
        <div className="inner">
          <span className="spacer" />
          <button className="btn primary" disabled={blocked} onClick={next} style={{ minWidth: 180 }}>{step + 1 >= story.steps.length ? 'Finish' : 'Continue'}</button>
        </div>
      </div>
    </div>
  );
}

function Line({ line, ch, lang, showEn }: { line: CompiledStoryLine; ch?: ReturnType<typeof Array.prototype.find>; lang: 'es' | 'fr'; showEn: boolean }) {
  const [en, setEn] = useState(false);
  const narration = !line.speaker || line.speaker === 'narrator';
  return (
    <div className={`story-line${narration ? ' narration' : ''}`}>
      <Portrait ch={ch as never} size={48} />
      <div className="spacer">
        {!narration && <div className="who">{(ch as { shortName?: string } | undefined)?.shortName}</div>}
        <div className="bubble" style={{ display: 'inline-block' }}>
          <PlayButton s={{ text: line.t, audio: line.audio, lang, speaker: line.speaker }} />
          <span lang={lang}><Tokens tokens={line.tokens} text={line.t} mode="all" /></span>
        </div>
        {(showEn || en) ? <div className="en">{line.en}</div> : <div><button className="linkish small" onClick={() => setEn(true)}>English</button></div>}
      </div>
    </div>
  );
}

function Challenge({ c, lines, lang, solved, onSolved }: { c: StoryChallenge; lines: CompiledStoryLine[]; lang: 'es' | 'fr'; solved: boolean; onSolved: (firstTry: boolean) => void }) {
  const [tries, setTries] = useState(0);
  const [wrong, setWrong] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const miss = () => { setTries((t) => t + 1); sfx.wrong(); };
  const hit = () => { sfx.correct(); onSolved(tries === 0); };

  if (c.kind === 'mcq' || c.kind === 'what-next') {
    return (
      <div className="story-challenge">
        <b>{c.kind === 'what-next' ? '🔮 ' : '❓ '}{c.prompt}</b>
        <div className="choices" style={{ marginTop: '0.7rem' }}>
          {c.options.map((o, i) => {
            const state = solved && i === c.answer ? ' right' : wrong.includes(i) ? ' wrong' : '';
            return <button key={i} className={`choice${state}`} disabled={solved || wrong.includes(i)} onClick={() => { setPicked(i); if (i === c.answer) hit(); else { setWrong((w) => [...w, i]); miss(); } }}><span className="key">{i + 1}</span>{o}</button>;
          })}
        </div>
        {solved && c.kind === 'mcq' && c.explain && <p className="small" style={{ marginTop: '0.6rem' }}>💡 {c.explain}</p>}
        {picked != null && !solved && <p className="small muted" style={{ marginTop: '0.4rem' }}>Not quite — try another.</p>}
      </div>
    );
  }
  if (c.kind === 'tap-heard') return <TapHeard c={c} line={lines[c.line]} lang={lang} solved={solved} onHit={hit} onMiss={miss} />;
  return <StoryMatch pairs={c.pairs} lang={lang} solved={solved} onDone={(clean) => onSolved(clean)} />;
}

function TapHeard({ c, line, lang, solved, onHit, onMiss }: { c: Extract<StoryChallenge, { kind: 'tap-heard' }>; line?: CompiledStoryLine; lang: 'es' | 'fr'; solved: boolean; onHit: () => void; onMiss: () => void }) {
  const tiles = useMemo(() => [...c.words, ...c.distractors].sort((a, b) => a.localeCompare(b, lang)), [c, lang]);
  const [got, setGot] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  if (!line) return null;
  // the line with the missing words blanked out, in order
  let k = 0;
  const shown = line.tokens.map((t) => {
    if (k < c.words.length && t.s.toLocaleLowerCase(lang) === c.words[k]!.toLocaleLowerCase(lang)) {
      const filled = got[k];
      k++;
      return filled ? filled : '____';
    }
    return t.s;
  });
  const tap = (w: string) => {
    if (solved) return;
    const want = c.words[got.length]!;
    if (w.toLocaleLowerCase(lang) === want.toLocaleLowerCase(lang)) {
      const next = [...got, w];
      setGot(next);
      if (next.length === c.words.length) onHit();
    } else { setFlash(w); setTimeout(() => setFlash(null), 350); onMiss(); }
  };
  return (
    <div className="story-challenge">
      <div className="row"><b>👂 Tap the missing words</b><span className="spacer" /><PlayButton s={{ text: line.t, audio: line.audio, lang, speaker: line.speaker }} /><PlayButton s={{ text: line.t, audio: line.audio, lang, speaker: line.speaker }} slow /></div>
      <p lang={lang} style={{ fontSize: '1.15rem', margin: '0.7rem 0' }}>{joinTokens(shown, line.tokens)}</p>
      <div className="tiles" lang={lang}>
        {tiles.map((w, i) => <button key={i} className={`tile${flash === w ? ' wrong' : ''}`} disabled={solved || got.includes(w)} onClick={() => tap(w)} style={flash === w ? { borderColor: 'var(--bad)' } : undefined}>{w}</button>)}
      </div>
    </div>
  );
}

function StoryMatch({ pairs, lang, solved, onDone }: { pairs: [string, string][]; lang: 'es' | 'fr'; solved: boolean; onDone: (clean: boolean) => void }) {
  const right = useMemo(() => pairs.map((_, i) => i).sort((a, b) => pairs[a]![1].localeCompare(pairs[b]![1])), [pairs]);
  const [sel, setSel] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [misses, setMisses] = useState(0);
  const pickRight = (i: number) => {
    if (sel == null || solved) return;
    if (sel === i) {
      const next = [...done, i];
      setDone(next); setSel(null); sfx.tap();
      if (next.length === pairs.length) { sfx.correct(); onDone(misses === 0); }
    } else { setMisses((m) => m + 1); setSel(null); sfx.wrong(); }
  };
  return (
    <div className="story-challenge">
      <b>🔗 Match the pairs</b>
      <div className="match" style={{ marginTop: '0.7rem' }}>
        <div className="col" lang={lang}>{pairs.map((p, i) => <button key={i} className={`choice${done.includes(i) || solved ? ' done' : ''}`} aria-pressed={sel === i} disabled={done.includes(i) || solved} onClick={() => { setSel(i); void speak({ text: p[0], lang }); }}>{p[0]}</button>)}</div>
        <div className="col">{right.map((i) => <button key={i} className={`choice${done.includes(i) || solved ? ' done' : ''}`} disabled={done.includes(i) || solved} onClick={() => pickRight(i)}>{pairs[i]![1]}</button>)}</div>
      </div>
    </div>
  );
}

function joinTokens(shown: string[], tokens: CompiledStoryLine['tokens']): string {
  let out = '';
  shown.forEach((s, i) => {
    const t = tokens[i]!;
    const prev = tokens[i - 1];
    if (i > 0 && !(t.p && !/^[¿¡«“(]/.test(t.s)) && !prev?.j) out += ' ';
    out += s;
  });
  return out;
}

function formatMinutes(m: number): string {
  if (m < 60) return `${Math.round(m)} min`;
  return `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`;
}
