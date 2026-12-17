// Quick acceptance probe: tsx tools/content/probe.ts <lang> <skillId> <itemId> <t|en> "answer" ["answer" ...]
// Grades each answer against the compiled item's accepted set and prints the verdict and closest match.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileAnswers, grade } from '../../app/src/engine/grader/grade';

const [lang, skillId, itemId, dir, ...answers] = process.argv.slice(2);
if (!lang || !skillId || !itemId || (dir !== 't' && dir !== 'en') || !answers.length) {
  console.error('usage: probe.ts <lang> <skillId> <itemId> <t|en> "answer" ...');
  process.exit(2);
}
const root = join(import.meta.dirname, '../../app/public/content', lang);
const skill = JSON.parse(readFileSync(join(root, 'skills', `${skillId}.json`), 'utf8'));
const item = skill.items.find((i: { id: string }) => i.id === itemId || i.id === `${skillId}.${itemId}`);
if (!item) { console.error(`no item ${itemId}`); process.exit(2); }
const patterns: string[] = dir === 't' ? [item.t, ...item.acceptT] : [item.en, ...item.acceptEn];
const gl = dir === 't' ? (lang as 'es' | 'fr') : 'en';
const set = compileAnswers(patterns, gl);
// real word forms block "typo" leniency, exactly as in the app
const lexicon = JSON.parse(readFileSync(join(root, 'lexicon.json'), 'utf8')) as { forms: Record<string, string[]> };
const realWords = gl === 'en' ? undefined : new Set(Object.keys(lexicon.forms));
for (const a of answers) {
  const r = grade(a, set, { lang: gl, realWords });
  console.log(`${r.verdict.padEnd(7)} ${JSON.stringify(a)}  ~ ${r.best}`);
}
