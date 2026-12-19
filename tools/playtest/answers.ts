/**
 * Runs the answer cases in playtests/regressions/<lang>.yaml through the real grader,
 * against the built items' accepted answers. Fails on any case that comes out the wrong way.
 *
 *   pnpm content:build && pnpm playtest:answers
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { compileAnswers, grade } from '../../app/src/engine/grader/index.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
interface Case { id: string; dir: 't' | 'en'; answer: string; accept: boolean }
interface Item { id: string; t: string; en: string; acceptT?: string[]; acceptEn?: string[] }

let bad = 0;
let total = 0;
for (const lang of ['es', 'fr'] as const) {
  const file = path.join(ROOT, `playtests/regressions/${lang}.yaml`);
  if (!fs.existsSync(file)) continue;
  const cases = parse(fs.readFileSync(file, 'utf8')) as Case[];
  const dir = path.join(ROOT, `app/public/content/${lang}`);
  const items = new Map<string, Item>();
  for (const f of fs.readdirSync(path.join(dir, 'skills'))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'skills', f), 'utf8')) as { items: Item[] };
    for (const it of d.items) items.set(it.id, it);
  }
  const lex = JSON.parse(fs.readFileSync(path.join(dir, 'lexicon.json'), 'utf8')) as { forms: Record<string, unknown> };
  const realWords = new Set(Object.keys(lex.forms));
  for (const c of cases) {
    total++;
    const it = items.get(c.id);
    if (!it) { bad++; console.log(`✗ ${lang} ${c.id}: no such item`); continue; }
    const g = c.dir === 't' ? lang : 'en';
    const patterns = c.dir === 't' ? (it.acceptT?.length ? it.acceptT : [it.t]) : (it.acceptEn?.length ? it.acceptEn : [it.en]);
    const res = grade(c.answer, compileAnswers(patterns, g), { lang: g, realWords: c.dir === 't' ? realWords : undefined });
    const accepted = res.verdict !== 'wrong';
    if (accepted !== c.accept) {
      bad++;
      console.log(`✗ ${lang} ${c.id} [${c.dir}] "${c.answer}" → ${res.verdict} (want ${c.accept ? 'accepted' : 'rejected'}; closest "${res.best}")`);
    }
  }
}
console.log(`${total - bad}/${total} answer cases behave as expected`);
process.exitCode = bad ? 1 : 0;
