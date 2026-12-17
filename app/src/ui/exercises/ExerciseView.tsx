/**
 * One component per exercise kind. Each reports the learner's current answer
 * through onChange (null = nothing to check yet); the lesson screen checks it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BankEx, ChatEx, ClozeChooseEx, ClozeTypeEx, DictationEx, Exercise, IntroEx, ListenTapEx, MarkAllEx, MatchEx,
  MinimalPairEx, RegisterEx, Response, SelectEx, SelectWordEx, SpotErrorEx, TransformEx, TypeEx
} from '../../engine/exercises';
import { speak } from '../audio/voice';
import { sfx } from '../audio/sfx';
import { AccentBar } from '../components/AccentBar';
import { Portrait } from '../components/Portrait';
import {
  CheckList, ChoiceList, PlayButton, SpeakerBubble, TargetSentence, TextBox, TileBank, useAutoplay, useNumberKeys, useTextResponse, type ExEnv
} from './common';

export type OnChange = (r: Response | null) => void;
interface P<E> { ex: E; env: ExEnv; onChange: OnChange }

const LANG_NAME = { es: 'Spanish', fr: 'French' } as const;

export function ExerciseView({ ex, env, onChange }: P<Exercise>) {
  switch (ex.kind) {
    case 'intro': return <Intro ex={ex} env={env} onChange={onChange} />;
    case 'select-word': return <SelectWord ex={ex} env={env} onChange={onChange} />;
    case 'match': return <Match ex={ex} env={env} onChange={onChange} />;
    case 'select': return <Select ex={ex} env={env} onChange={onChange} />;
    case 'mark-all': return <MarkAll ex={ex} env={env} onChange={onChange} />;
    case 'bank': return <Bank ex={ex} env={env} onChange={onChange} />;
    case 'listen-tap': return <ListenTap ex={ex} env={env} onChange={onChange} />;
    case 'type': return <Type ex={ex} env={env} onChange={onChange} />;
    case 'dictation': return <Dictation ex={ex} env={env} onChange={onChange} />;
    case 'cloze-choose': return <ClozeChoose ex={ex} env={env} onChange={onChange} />;
    case 'cloze-type': return <ClozeType ex={ex} env={env} onChange={onChange} />;
    case 'chat': return <Chat ex={ex} env={env} onChange={onChange} />;
    case 'transform': return <Transform ex={ex} env={env} onChange={onChange} />;
    case 'spot-error': return <SpotError ex={ex} env={env} onChange={onChange} />;
    case 'minimal-pair': return <MinimalPair ex={ex} env={env} onChange={onChange} />;
    case 'register': return <Register ex={ex} env={env} onChange={onChange} />;
  }
}

function Title({ children, review }: { children: React.ReactNode; review?: boolean }) {
  return (
    <>
      {review && <div className="review-tag" title="A sentence from an earlier skill, due for review">Review</div>}
      <h1 className="ex-title">{children}</h1>
    </>
  );
}

/* ---------------------------------------------------------------- intro */

function Intro({ ex, env, onChange }: P<IntroEx>) {
  useEffect(() => { onChange({ kind: 'seen' }); }, [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = { audio: ex.audio, text: ex.word, lang: env.lang };
  useAutoplay(s, env.autoplay);
  const gender = ex.gender === 'm' ? 'masculine' : ex.gender === 'f' ? 'feminine' : ex.gender === 'mf' ? 'masculine or feminine' : null;
  return (
    <div className="intro">
      <span className="new-badge">New word</span>
      <div className="row" style={{ justifyContent: 'center', marginTop: '0.8rem' }}>
        <PlayButton s={s} />
        <div className="word" lang={env.lang}>{ex.word}</div>
      </div>
      {gender && <div className="gender">{gender}</div>}
      <div className="gloss">{ex.en.join(' · ')}</div>
      {ex.region && <div className="region">🗺️ {ex.region}</div>}
      {ex.example && (
        <div>
          <div className="example">
            <div className="row"><PlayButton s={{ text: ex.example, lang: env.lang }} /><span lang={env.lang}>{ex.example}</span></div>
            {ex.exampleEn && <div className="muted small" style={{ marginTop: '0.3rem' }}>{ex.exampleEn}</div>}
          </div>
        </div>
      )}
      {ex.mem && <div className="mem">💭 {ex.mem}</div>}
    </div>
  );
}

/* ---------------------------------------------------------- select word */

function SelectWord({ ex, env, onChange }: P<SelectWordEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  const s = { audio: ex.audio, text: ex.word, lang: env.lang };
  useAutoplay(s, env.autoplay);
  return (
    <div>
      <Title>What does this mean?</Title>
      <div className="row" style={{ marginBottom: '1.2rem' }}>
        <PlayButton s={s} />
        <span lang={env.lang} style={{ fontFamily: 'var(--serif)', fontSize: '1.8rem', fontWeight: 700 }}>{ex.word}</span>
      </div>
      <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} />
    </div>
  );
}

/* --------------------------------------------------------------- match */

function Match({ ex, env, onChange }: P<MatchEx>) {
  const left = useMemo(() => shuffleStable(ex.pairs.map((_, i) => i), ex.id + 'L'), [ex]);
  const right = useMemo(() => shuffleStable(ex.pairs.map((_, i) => i), ex.id + 'R'), [ex]);
  const [sel, setSel] = useState<{ side: 'L' | 'R'; i: number } | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const missed = useRef(new Set<string>());

  const tryPair = (a: number, b: number) => {
    if (a === b) {
      const next = [...done, a];
      setDone(next);
      setSel(null);
      sfx.tap();
      void speak({ audio: ex.pairs[a]!.audio, text: ex.pairs[a]!.t, lang: env.lang });
      if (next.length === ex.pairs.length) {
        onChange({ kind: 'match', mismatched: [...missed.current] });
        setTimeout(() => env.submit(), 350);
      }
    } else {
      missed.current.add(ex.pairs[a]!.kc);
      missed.current.add(ex.pairs[b]!.kc);
      setFlash(`${a}-${b}`);
      setSel(null);
      setTimeout(() => setFlash(null), 350);
    }
  };
  const click = (side: 'L' | 'R', i: number) => {
    if (done.includes(i) || env.locked) return;
    if (side === 'L') void speak({ audio: ex.pairs[i]!.audio, text: ex.pairs[i]!.t, lang: env.lang });
    if (!sel || sel.side === side) { setSel({ side, i }); return; }
    if (side === 'L') tryPair(i, sel.i); else tryPair(sel.i, i);
  };
  // keys: 1–5 left column, 6–0 right column
  useEffect(() => {
    if (env.locked) return;
    const h = (e: KeyboardEvent) => {
      const map: Record<string, ['L' | 'R', number]> = {};
      left.forEach((p, k) => { map[String(k + 1)] = ['L', p]; });
      right.forEach((p, k) => { map[String((k + 6) % 10)] = ['R', p]; });
      const m = map[e.key];
      if (m) { e.preventDefault(); click(m[0], m[1]); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  const cls = (side: 'L' | 'R', i: number) => {
    let c = 'choice';
    if (done.includes(i)) c += ' done';
    if (flash && flash.split('-').includes(String(i)) && sel == null) c += ' flash';
    return c;
  };
  return (
    <div>
      <Title>Tap the matching pairs</Title>
      <div className="match">
        <div className="col" lang={env.lang}>
          {left.map((i, k) => (
            <button key={i} type="button" className={cls('L', i)} aria-pressed={sel?.side === 'L' && sel.i === i} disabled={done.includes(i)} onClick={() => click('L', i)}>
              <span className="key" aria-hidden>{k + 1}</span>{ex.pairs[i]!.t}
            </button>
          ))}
        </div>
        <div className="col">
          {right.map((i, k) => (
            <button key={i} type="button" className={cls('R', i)} aria-pressed={sel?.side === 'R' && sel.i === i} disabled={done.includes(i)} onClick={() => click('R', i)}>
              <span className="key" aria-hidden>{(k + 6) % 10}</span>{ex.pairs[i]!.en}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- select */

function Select({ ex, env, onChange }: P<SelectEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  const s = ex.dir === 't2e' ? { audio: ex.audio, text: ex.prompt, lang: env.lang, speaker: ex.speaker } : null;
  useAutoplay(s, env.autoplay);
  if (ex.dir === 't2e') {
    return (
      <div>
        <Title review={ex.review}>Select the correct meaning</Title>
        <SpeakerBubble env={env} speaker={ex.speaker} play={s!}><span lang={env.lang}><TargetSentence env={env} tokens={ex.tokens} text={ex.prompt} /></span></SpeakerBubble>
        <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} />
      </div>
    );
  }
  return (
    <div>
      <Title review={ex.review}>How do you say “{ex.prompt}”?</Title>
      <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} lang={env.lang} />
    </div>
  );
}

/* ------------------------------------------------------------ mark all */

function MarkAll({ ex, env, onChange }: P<MarkAllEx>) {
  const [picked, setPicked] = useState<number[]>([]);
  const toggle = useCallback((i: number) => {
    setPicked((p) => {
      const next = p.includes(i) ? p.filter((x) => x !== i) : [...p, i];
      onChange(next.length ? { kind: 'multi', indices: next } : null);
      return next;
    });
  }, [onChange]);
  return (
    <div>
      <Title review={ex.review}>Mark all correct translations</Title>
      <p className="bubble" style={{ display: 'inline-block', marginBottom: '1rem' }}>{ex.prompt}</p>
      <CheckList options={ex.options} picked={picked} onToggle={toggle} env={env} correct={ex.correct} lang={env.lang} />
    </div>
  );
}

/* ---------------------------------------------------------------- bank */

function Bank({ ex, env, onChange }: P<BankEx>) {
  const s = ex.dir === 't2e' ? { audio: ex.audio, text: ex.prompt, lang: env.lang, speaker: ex.speaker } : null;
  useAutoplay(s, env.autoplay);
  const onText = (text: string | null, viaKeyboard: boolean) => onChange(text ? { kind: 'text', text, viaKeyboard } : null);
  return (
    <div>
      <Title review={ex.review}>{ex.dir === 't2e' ? 'Write this in English' : `Write this in ${LANG_NAME[env.lang]}`}</Title>
      {ex.dir === 't2e'
        ? <SpeakerBubble env={env} speaker={ex.speaker} play={s!}><span lang={env.lang}><TargetSentence env={env} tokens={ex.tokens} text={ex.prompt} /></span></SpeakerBubble>
        : <SpeakerBubble env={env} speaker={ex.speaker}>{ex.prompt}</SpeakerBubble>}
      <TileBank key={ex.id} tiles={ex.tiles} env={env} onText={onText} lang={ex.dir === 't2e' ? 'en' : env.lang} keyboardAllowed={ex.keyboardAllowed} />
    </div>
  );
}

/* ---------------------------------------------------------- listen-tap */

function ListenTap({ ex, env, onChange }: P<ListenTapEx>) {
  const s = { audio: ex.audio, text: ex.text, lang: env.lang, speaker: ex.speaker };
  useAutoplay(s, env.autoplay);
  return (
    <div>
      <Title review={ex.review}>Tap what you hear</Title>
      <div className="listen-row"><PlayButton s={s} big /><PlayButton s={s} big slow /></div>
      <TileBank key={ex.id} tiles={ex.tiles} env={env} onText={(t) => onChange(t ? { kind: 'text', text: t } : null)} lang={env.lang} />
    </div>
  );
}

/* ---------------------------------------------------------------- type */

function Type({ ex, env, onChange }: P<TypeEx>) {
  const [value, set] = useTextResponse(onChange);
  const s = ex.dir === 't2e' ? { audio: ex.audio, text: ex.prompt, lang: env.lang, speaker: ex.speaker } : null;
  useAutoplay(s, env.autoplay);
  return (
    <div>
      <Title review={ex.review}>{ex.dir === 't2e' ? 'Write this in English' : `Write this in ${LANG_NAME[env.lang]}`}</Title>
      {ex.dir === 't2e'
        ? <SpeakerBubble env={env} speaker={ex.speaker} play={s!}><span lang={env.lang}><TargetSentence env={env} tokens={ex.tokens} text={ex.prompt} /></span></SpeakerBubble>
        : <SpeakerBubble env={env} speaker={ex.speaker}>{ex.prompt}</SpeakerBubble>}
      <TextBox value={value} onChange={set} env={env} lang={ex.dir === 't2e' ? 'en' : env.lang} placeholder={ex.dir === 't2e' ? 'Type in English' : `Type in ${LANG_NAME[env.lang]}`} />
    </div>
  );
}

/* ----------------------------------------------------------- dictation */

function Dictation({ ex, env, onChange }: P<DictationEx>) {
  const [value, set] = useTextResponse(onChange);
  const s = { audio: ex.audio, text: ex.text, lang: env.lang, speaker: ex.speaker };
  useAutoplay(s, env.autoplay);
  return (
    <div>
      <Title review={ex.review}>Type what you hear</Title>
      <div className="listen-row"><PlayButton s={s} big /><PlayButton s={s} big slow /></div>
      <TextBox value={value} onChange={set} env={env} lang={env.lang} placeholder={`Type in ${LANG_NAME[env.lang]}`} rows={2} />
      {env.locked && <p className="en-gloss">“{ex.en}”</p>}
    </div>
  );
}

/* --------------------------------------------------------------- cloze */

function ClozeChoose({ ex, env, onChange }: P<ClozeChooseEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  return (
    <div>
      <Title review={ex.review}>Choose the right word</Title>
      <p className="cloze-sentence" lang={env.lang}>
        {ex.before}<span className="cloze-blank">{picked != null ? ex.options[picked] : '\u00a0'}</span>{ex.after}
      </p>
      <p className="en-gloss">“{ex.en}”</p>
      <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} lang={env.lang} grid />
    </div>
  );
}

function ClozeType({ ex, env, onChange }: P<ClozeTypeEx>) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!env.locked) ref.current?.focus(); }, [env.locked]);
  const set = (v: string) => { setValue(v); onChange(v.trim() ? { kind: 'text', text: v } : null); };
  return (
    <div>
      <Title review={ex.review}>Fill in the blank</Title>
      <p className="cloze-sentence" lang={env.lang}>
        {ex.before}
        <input
          ref={ref}
          className="inline-input"
          value={value}
          readOnly={env.locked}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); env.submit(); } }}
          placeholder={ex.firstLetter ? `${ex.firstLetter}…` : ''}
          aria-label="Missing word"
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          style={{ width: `${Math.max(5, (ex.full.length - ex.before.length - ex.after.length) + 2)}ch` }}
        />
        {ex.after}
      </p>
      <p className="en-gloss">“{ex.en}”</p>
      {!env.locked && <AccentBar lang={env.lang} target={() => ref.current} />}
    </div>
  );
}

/* ---------------------------------------------------------------- chat */

function Chat({ ex, env, onChange }: P<ChatEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const [showEn, setShowEn] = useState(false);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  const s = { audio: ex.audio, text: ex.prompt, lang: env.lang, speaker: ex.speaker };
  useAutoplay(s, env.autoplay);
  return (
    <div>
      <Title review={ex.review}>Complete the chat</Title>
      <SpeakerBubble env={env} speaker={ex.speaker} play={s}>
        <span lang={env.lang}>{ex.prompt}</span>
        {(showEn || env.locked) ? <div className="muted small">{ex.promptEn}</div> : <div><button type="button" className="linkish small" onClick={() => { setShowEn(true); env.onHint(); }}>Show translation</button></div>}
      </SpeakerBubble>
      <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} lang={env.lang} />
    </div>
  );
}

/* ----------------------------------------------------------- transform */

function Transform({ ex, env, onChange }: P<TransformEx>) {
  const [value, set] = useTextResponse(onChange);
  return (
    <div>
      <Title review={ex.review}>{ex.instruction}</Title>
      <SpeakerBubble env={env} speaker={ex.speaker} play={{ text: ex.from, lang: env.lang, speaker: ex.speaker }}><span lang={env.lang}>{ex.from}</span></SpeakerBubble>
      <TextBox value={value} onChange={set} env={env} lang={env.lang} placeholder="Rewrite the sentence" rows={2} />
    </div>
  );
}

/* ---------------------------------------------------------- spot error */

function SpotError({ ex, env, onChange }: P<SpotErrorEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  useNumberKeys(ex.words.length, !env.locked, pick);
  return (
    <div>
      <Title review={ex.review}>Tap the word that’s wrong</Title>
      <div className="spot" lang={env.lang}>
        {ex.words.map((w, i) => {
          const cls = env.locked ? (i === ex.wrong ? 'choice right' : i === picked ? 'choice wrong' : '') : '';
          return (
            <button key={i} type="button" className={cls} aria-pressed={picked === i} disabled={env.locked} onClick={() => pick(i)}
              style={picked === i && !env.locked ? { borderColor: 'var(--hint)', background: 'color-mix(in srgb, var(--hint) 10%, var(--card))' } : undefined}>{w}</button>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------- minimal pair */

function MinimalPair({ ex, env, onChange }: P<MinimalPairEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  const s = { audio: ex.audio, text: ex.say, lang: env.lang, speaker: 'narrator' };
  useAutoplay(s, env.autoplay);
  return (
    <div>
      <Title review={ex.review}>Which one do you hear?</Title>
      <div className="listen-row"><PlayButton s={s} big /><PlayButton s={s} big slow /></div>
      <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} lang={env.lang} grid />
    </div>
  );
}

/* ------------------------------------------------------------ register */

function Register({ ex, env, onChange }: P<RegisterEx>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback((i: number) => { setPicked(i); onChange({ kind: 'choice', index: i }); }, [onChange]);
  const ch = env.cast.characters.find((c) => c.id === ex.speaker);
  return (
    <div>
      <Title review={ex.review}>{ex.instruction}</Title>
      {ch && <div style={{ marginBottom: '0.8rem' }}><Portrait ch={ch} size={72} expression={!env.result ? 'neutral' : env.result.correct ? 'happy' : 'thinking'} /></div>}
      <ChoiceList options={ex.options} picked={picked} onPick={pick} env={env} answer={ex.answer} lang={env.lang} />
    </div>
  );
}

/* --------------------------------------------------------------- utils */

function shuffleStable<T>(arr: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
