import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Cast, CompiledToken, Lang } from '../../content/schema';
import type { CheckResult, HintMode } from '../../engine/exercises';
import { Portrait, type Expression } from '../components/Portrait';
import { Tokens } from '../components/Tokens';
import { AccentBar } from '../components/AccentBar';
import { speak, type Speakable } from '../audio/voice';

export interface ExEnv {
  lang: Lang;
  cast: Cast;
  locked: boolean;
  result: CheckResult | null;
  hintMode: HintMode;
  fresh: (kc: string) => boolean;
  onHint: () => void;
  submit: () => void;
  autoplay: boolean;
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

/** Number keys 1–9 pick an option, as on desktop Duolingo. */
export function useNumberKeys(count: number, enabled: boolean, onPick: (i: number) => void) {
  useEffect(() => {
    if (!enabled) return;
    const h = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= Math.min(9, count)) { e.preventDefault(); onPick(n - 1); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [count, enabled, onPick]);
}

export function PlayButton({ s, slow, big, label }: { s: Speakable; slow?: boolean; big?: boolean; label?: string }) {
  return (
    <button type="button" className={`play${big ? ' big' : ''}${slow ? ' slow' : ''}`} onClick={() => void speak(s, { slow })} aria-label={label ?? (slow ? 'Play slowly' : 'Play')} title={label ?? (slow ? 'Play slowly' : 'Play')}>
      {slow ? '🐢' : '🔊'}
    </button>
  );
}

export function useAutoplay(s: Speakable | null, on: boolean) {
  const key = s ? `${s.audio ?? ''}|${s.text}` : '';
  useEffect(() => {
    if (!on || !s) return;
    const t = setTimeout(() => void speak(s), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
}

export function SpeakerBubble({ env, speaker, children, play }: { env: ExEnv; speaker?: string; children: ReactNode; play?: Speakable }) {
  const ch = env.cast.characters.find((c) => c.id === speaker);
  const expression: Expression = !env.result ? 'neutral' : env.result.correct ? 'happy' : 'thinking';
  return (
    <div className="speaker-row">
      {speaker && <Portrait ch={ch} size={84} expression={expression} />}
      <div className="bubble">
        {play && <PlayButton s={play} />}
        {children}
      </div>
    </div>
  );
}

export function TargetSentence({ env, tokens, text }: { env: ExEnv; tokens?: CompiledToken[]; text: string }) {
  return <Tokens tokens={tokens} text={text} mode={env.locked ? 'all' : env.hintMode} fresh={env.fresh} onHint={env.onHint} />;
}

/* -------------------------------------------------------------- choices */

export function ChoiceList({ options, picked, onPick, env, answer, lang, grid }: {
  options: ReactNode[];
  picked: number | null;
  onPick: (i: number) => void;
  env: ExEnv;
  /** correct index, shown once locked */
  answer?: number;
  lang?: string;
  grid?: boolean;
}) {
  useNumberKeys(options.length, !env.locked, onPick);
  return (
    <div className={`choices${grid ? ' grid2' : ''}`} role="radiogroup">
      {options.map((o, i) => {
        const state = env.locked && answer != null ? (i === answer ? ' right' : i === picked ? ' wrong' : '') : '';
        return (
          <button key={i} type="button" role="radio" aria-checked={picked === i} aria-pressed={picked === i} className={`choice${state}`} disabled={env.locked} onClick={() => onPick(i)} lang={lang}>
            <span className="key" aria-hidden>{i + 1}</span>
            <span>{o}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CheckList({ options, picked, onToggle, env, correct, lang }: {
  options: string[]; picked: number[]; onToggle: (i: number) => void; env: ExEnv; correct?: number[]; lang?: string;
}) {
  useNumberKeys(options.length, !env.locked, onToggle);
  return (
    <div className="choices" role="group">
      {options.map((o, i) => {
        const on = picked.includes(i);
        const state = env.locked && correct ? (correct.includes(i) ? ' right' : on ? ' wrong' : '') : '';
        return (
          <button key={i} type="button" role="checkbox" aria-checked={on} className={`choice${state}`} disabled={env.locked} onClick={() => onToggle(i)} lang={lang}>
            <span className="box" aria-hidden>{on ? '✓' : ''}</span>
            <span>{o}</span>
            <span className="spacer" />
            <span className="key" aria-hidden>{i + 1}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------- tile bank */

export function TileBank({ tiles, env, onText, lang, keyboardAllowed }: {
  tiles: string[];
  env: ExEnv;
  onText: (text: string | null, viaKeyboard: boolean) => void;
  lang: string;
  keyboardAllowed?: boolean;
}) {
  const [chosen, setChosen] = useState<number[]>([]);
  const [kb, setKb] = useState(false);
  const [typed, setTyped] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);

  const update = (next: number[]) => {
    setChosen(next);
    onText(next.length ? next.map((i) => tiles[i]).join(' ') : null, false);
  };
  const add = (i: number) => { if (!env.locked && !chosen.includes(i)) update([...chosen, i]); };
  const remove = (i: number) => { if (!env.locked) update(chosen.filter((c) => c !== i)); };

  // Backspace removes the last tile when not typing
  useEffect(() => {
    if (kb || env.locked) return;
    const h = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === 'Backspace' && chosen.length) { e.preventDefault(); update(chosen.slice(0, -1)); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  if (kb) {
    return (
      <div>
        <TextBox value={typed} onChange={(v) => { setTyped(v); onText(v.trim() ? v : null, true); }} env={env} lang={lang} ta={ta} placeholder={lang === 'en' ? 'Type in English' : 'Type your answer'} />
        <div className="kbd-toggle"><button type="button" className="linkish small" onClick={() => { setKb(false); setTyped(''); onText(chosen.length ? chosen.map((i) => tiles[i]).join(' ') : null, false); }}>Use the word bank</button></div>
      </div>
    );
  }
  return (
    <div>
      <div className="answer-line" aria-label="Your answer" lang={lang}>
        {chosen.map((i) => (
          <button key={i} type="button" className="tile" onClick={() => remove(i)} disabled={env.locked}>{tiles[i]}</button>
        ))}
      </div>
      <div className="answer-line" aria-hidden />
      <div className="tiles" lang={lang}>
        {tiles.map((t, i) => (
          <button key={i} type="button" className={`tile${chosen.includes(i) ? ' ghost' : ''}`} onClick={() => add(i)} disabled={env.locked || chosen.includes(i)} aria-hidden={chosen.includes(i)}>{t}</button>
        ))}
      </div>
      {keyboardAllowed && !env.locked && (
        <div className="kbd-toggle"><button type="button" className="linkish small" onClick={() => { setKb(true); onText(null, true); }}>Use keyboard</button></div>
      )}
    </div>
  );
}

/* --------------------------------------------------------- text answers */

export function TextBox({ value, onChange, env, lang, ta, placeholder, rows }: {
  value: string; onChange: (v: string) => void; env: ExEnv; lang: string; ta?: React.RefObject<HTMLTextAreaElement>; placeholder?: string; rows?: number;
}) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = ta ?? own;
  useEffect(() => { if (!env.locked) ref.current?.focus(); }, [env.locked, ref]);
  return (
    <div>
      <textarea
        ref={ref}
        className="textarea"
        value={value}
        readOnly={env.locked}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); env.submit(); } }}
        placeholder={placeholder}
        lang={lang}
        rows={rows ?? 3}
        autoCapitalize="sentences"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Your answer"
      />
      {lang !== 'en' && !env.locked && <AccentBar lang={env.lang} target={() => ref.current} />}
    </div>
  );
}

export function useTextResponse(onChange: (r: { kind: 'text'; text: string } | null) => void) {
  const [value, setValue] = useState('');
  const set = (v: string) => { setValue(v); onChange(v.trim() ? { kind: 'text', text: v } : null); };
  return [value, set] as const;
}
