/**
 * The small Markdown dialect used by Tips & Notes: ## headings, paragraphs,
 * **bold**, *italic*, `code`, lists, pipe tables and ::: callouts. Written by
 * hand so Tips render offline with no dependency and no raw HTML.
 */
import type { ReactNode } from 'react';

type Block =
  | { t: 'h'; level: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'ul' | 'ol'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'callout'; kind: string; title: string; body: Block[] };

const CALLOUT_ICON: Record<string, string> = { tip: '💡', note: '📝', warn: '⚠️', culture: '🌎', region: '🗺️' };

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r/g, '').split('\n');
  const out: Block[] = [];
  let i = 0;
  const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const callout = /^:::\s*(\w+)\s*(.*)$/.exec(line.trim());
    if (callout) {
      const body: string[] = [];
      i++;
      while (i < lines.length && lines[i]!.trim() !== ':::') body.push(lines[i++]!);
      i++;
      out.push({ t: 'callout', kind: callout[1]!, title: callout[2] ?? '', body: parseBlocks(body.join('\n')) });
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { out.push({ t: 'h', level: h[1]!.length, text: h[2]! }); i++; continue; }
    if (isTableRow(line)) {
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i]!)) {
        const cells = lines[i]!.trim().slice(1, -1).split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) rows.push(cells);
        else if (rows.length === 0) rows.push([]);
        i++;
      }
      const [head = [], ...rest] = rows;
      out.push({ t: 'table', head, rows: rest });
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/).test(lines[i]!)) {
        let item = lines[i]!.replace(ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, '');
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]!) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i]!)) item += ' ' + lines[i++]!.trim();
        items.push(item);
      }
      out.push({ t: ordered ? 'ol' : 'ul', items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|:::|\s*\||\s*[-*]\s|\s*\d+\.\s)/.test(lines[i]!)) para.push(lines[i++]!.trim());
    out.push({ t: 'p', text: para.join(' ') });
  }
  return out;
}

/** Inline **bold**, *italic*, `code`, nested either way. Unclosed markers stay literal. */
export function inline(src: string, keyBase = 'i'): ReactNode[] {
  const parts = src.split(/(\*\*|\*|`)/).filter((p) => p !== '');
  type Frame = { marker: string; children: ReactNode[] };
  const stack: Frame[] = [{ marker: '', children: [] }];
  let k = 0;
  let inCode = false;
  for (const p of parts) {
    if (inCode) {
      if (p === '`') { const f = stack.pop()!; stack[stack.length - 1]!.children.push(<code key={`${keyBase}${k++}`}>{f.children}</code>); inCode = false; }
      else stack[stack.length - 1]!.children.push(p);
      continue;
    }
    if (p === '`') { stack.push({ marker: '`', children: [] }); inCode = true; continue; }
    if (p === '**' || p === '*') {
      const top = stack[stack.length - 1]!;
      if (top.marker === p) {
        stack.pop();
        const el = p === '**' ? <strong key={`${keyBase}${k++}`}>{top.children}</strong> : <em key={`${keyBase}${k++}`}>{top.children}</em>;
        stack[stack.length - 1]!.children.push(el);
      } else stack.push({ marker: p, children: [] });
      continue;
    }
    stack[stack.length - 1]!.children.push(p);
  }
  // unwind anything left open as literal text
  while (stack.length > 1) {
    const f = stack.pop()!;
    stack[stack.length - 1]!.children.push(f.marker, ...f.children);
  }
  return stack[0]!.children;
}

function renderBlocks(blocks: Block[], key = 'b'): ReactNode[] {
  return blocks.map((b, i) => {
    const k = `${key}${i}`;
    switch (b.t) {
      case 'h': {
        const level = Math.min(4, b.level + 1);
        const Tag = (`h${level}`) as 'h2' | 'h3' | 'h4';
        return <Tag key={k}>{inline(b.text, k)}</Tag>;
      }
      case 'p': return <p key={k}>{inline(b.text, k)}</p>;
      case 'ul': return <ul key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</ul>;
      case 'ol': return <ol key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</ol>;
      case 'table':
        return (
          <div key={k} style={{ overflowX: 'auto' }}>
            <table>
              {b.head.some(Boolean) && <thead><tr>{b.head.map((c, j) => <th key={j}>{inline(c, `${k}h${j}`)}</th>)}</tr></thead>}
              <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, m) => <td key={m}>{inline(c, `${k}-${j}-${m}`)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      case 'callout':
        return (
          <aside key={k} className={`callout ${b.kind}`}>
            {(b.title || CALLOUT_ICON[b.kind]) && <div className="ct"><span aria-hidden>{CALLOUT_ICON[b.kind] ?? '•'}</span>{inline(b.title || b.kind, `${k}t`)}</div>}
            {renderBlocks(b.body, `${k}-`)}
          </aside>
        );
    }
  });
}

export function Markdown({ source }: { source: string }) {
  return <div className="md">{renderBlocks(parseBlocks(source))}</div>;
}
