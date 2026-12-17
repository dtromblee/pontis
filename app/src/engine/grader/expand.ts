/**
 * Accepted-answer alternation syntax.
 *   {a|b|c}  one of the alternatives (alternatives may be empty: {a|} = optional)
 *   [x] (x)  optional; [a|b] = {a|b|}
 * Groups nest. Literal text is everything else.
 */
type Node =
  | { k: 'text'; v: string }
  | { k: 'alt'; opts: Node[][] };

export class PatternError extends Error {}

function parseSeq(src: string, pos: { i: number }, closers: string): Node[] {
  const out: Node[] = [];
  let buf = '';
  const flush = () => { if (buf) { out.push({ k: 'text', v: buf }); buf = ''; } };
  while (pos.i < src.length) {
    const ch = src[pos.i]!;
    if (closers.includes(ch)) break;
    if (ch === '{') {
      flush();
      pos.i++;
      const opts: Node[][] = [];
      for (;;) {
        opts.push(parseSeq(src, pos, '|}'));
        const c = src[pos.i];
        if (c === '|') { pos.i++; continue; }
        if (c === '}') { pos.i++; break; }
        throw new PatternError(`unclosed { in "${src}"`);
      }
      out.push({ k: 'alt', opts });
      continue;
    }
    if (ch === '[' || ch === '(') {
      flush();
      const close = ch === '[' ? ']' : ')';
      pos.i++;
      const opts: Node[][] = [];
      for (;;) {
        opts.push(parseSeq(src, pos, '|' + close));
        const c = src[pos.i];
        if (c === '|') { pos.i++; continue; }
        if (c === close) { pos.i++; break; }
        throw new PatternError(`unclosed ${ch} in "${src}"`);
      }
      opts.push([]);
      out.push({ k: 'alt', opts });
      continue;
    }
    if (ch === '}' || ch === ']' || ch === ')' || ch === '|') {
      throw new PatternError(`unexpected "${ch}" at ${pos.i} in "${src}"`);
    }
    buf += ch;
    pos.i++;
  }
  flush();
  return out;
}

export function parsePattern(src: string): Node[] {
  const pos = { i: 0 };
  const seq = parseSeq(src, pos, '');
  if (pos.i !== src.length) throw new PatternError(`trailing input in "${src}"`);
  return seq;
}

function expandSeq(seq: Node[], cap: number): string[] {
  let acc: string[] = [''];
  for (const n of seq) {
    if (n.k === 'text') {
      acc = acc.map((a) => a + n.v);
      continue;
    }
    const next: string[] = [];
    for (const opt of n.opts) {
      const tails = expandSeq(opt, cap);
      for (const a of acc) {
        for (const t of tails) {
          next.push(a + t);
          if (next.length >= cap) break;
        }
        if (next.length >= cap) break;
      }
      if (next.length >= cap) break;
    }
    acc = next;
  }
  return acc;
}

/** Expand a pattern into concrete strings (whitespace tidied), up to `cap`. */
export function expandPattern(src: string, cap = 4000): string[] {
  const raw = expandSeq(parsePattern(src), cap);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const t = r.replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').replace(/([¿¡])\s+/g, '$1').trim();
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  return out;
}

/** Count expansions without materializing (for build-time warnings). */
export function countExpansions(src: string): number {
  const count = (seq: Node[]): number =>
    seq.reduce((m, n) => m * (n.k === 'text' ? 1 : n.opts.reduce((s, o) => s + count(o), 0)), 1);
  return count(parsePattern(src));
}
