/**
 * A target-language sentence with old-Duolingo hover hints: dotted words show
 * their meaning on hover, focus or tap. Opening a hint is reported so the
 * memory model can rate the answer as "with help".
 */
import { useEffect, useRef, useState } from 'react';
import type { CompiledToken } from '../../content/schema';
import type { HintMode } from '../../engine/exercises';

export function Tokens({ tokens, text, mode, fresh, onHint }: {
  tokens?: CompiledToken[];
  text: string;
  mode: HintMode;
  /** KCs that count as new for 'new' hint mode */
  fresh?: (kc: string) => boolean;
  onHint?: () => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (open == null) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  if (!tokens?.length) return <span>{text}</span>;
  const out: React.ReactNode[] = [];
  // copy the spacing between tokens from the sentence itself (handles ¿, « », French "debout ?", elisions)
  let pos = 0;
  tokens.forEach((t, i) => {
    const at = text.indexOf(t.s, pos);
    if (at >= 0) {
      if (at > pos) out.push(text.slice(pos, at));
      pos = at + t.s.length;
    } else if (i > 0 && !t.p && !tokens[i - 1]?.j) out.push(' ');
    const hintable = !!t.g && mode !== 'none' && (mode === 'all' || !t.k || !fresh || fresh(t.k));
    if (!hintable) { out.push(<span key={i} className="tok">{t.s}</span>); return; }
    const isNew = !!t.k && !!fresh?.(t.k);
    out.push(
      <span
        key={i}
        className={`tok hintable${isNew ? ' new' : ''}`}
        tabIndex={0}
        role="button"
        aria-label={`${t.s}: ${t.g}`}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') { setOpen(i); onHint?.(); } }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setOpen((o) => (o === i ? null : o)); }}
        onClick={() => { setOpen((o) => (o === i ? null : i)); onHint?.(); }}
        onFocus={() => { setOpen(i); onHint?.(); }}
        onBlur={() => setOpen((o) => (o === i ? null : o))}
      >
        {t.s}
        {open === i && (
          <span className="tok-pop" role="tooltip">
            {t.g}
            {t.l && t.l.toLowerCase() !== t.s.toLowerCase() && <span className="lem">{t.l}</span>}
          </span>
        )}
      </span>
    );
  });
  if (pos < text.length && pos > 0) out.push(text.slice(pos));
  return <span ref={ref}>{out}</span>;
}
