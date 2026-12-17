import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { z } from 'zod';
import {
  Cast, Inventory, Lemma, Skill, Story, type Lang
} from '../../app/src/content/schema.ts';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
export const CONTENT = path.join(ROOT, 'content');
export const LANGS: Lang[] = ['es', 'fr'];

export class ContentError extends Error {}

export function readYaml(file: string): unknown {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return YAML.parse(text, { prettyErrors: true });
  } catch (e) {
    throw new ContentError(`${path.relative(ROOT, file)}: YAML error: ${(e as Error).message}`);
  }
}

export function parseWith<T extends z.ZodTypeAny>(schema: T, data: unknown, file: string): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issues = r.error.issues
      .slice(0, 12)
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new ContentError(`${path.relative(ROOT, file)}: schema errors\n${issues}`);
  }
  return r.data;
}

export function loadCast(lang: Lang) {
  const f = path.join(CONTENT, 'cast', `${lang}.yaml`);
  return parseWith(Cast, readYaml(f), f);
}

export function loadInventory(lang: Lang) {
  const f = path.join(CONTENT, 'curriculum', lang, 'inventory.yaml');
  return parseWith(Inventory, readYaml(f), f);
}

export function loadLexicon(lang: Lang): z.infer<typeof Lemma>[] {
  const f = path.join(CONTENT, 'lexicon', lang, 'lemmas.yaml');
  if (!fs.existsSync(f)) return [];
  const data = readYaml(f) as unknown[];
  return data.map((d, i) => parseWith(Lemma, d, `${f}#${i}`));
}

export function listYaml(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort().map((f) => path.join(dir, f));
}

/** Expand $NAME macros (longest names first) in answer patterns. */
export function expandMacros(s: string, macros: Record<string, string>): string {
  const names = Object.keys(macros).sort((a, b) => b.length - a.length);
  let out = s;
  for (const n of names) out = out.split(`$${n}`).join(macros[n]!);
  if (/\$[A-Z_]+/.test(out)) throw new ContentError(`unknown macro in "${s}"`);
  return out;
}

export function loadSkills(lang: Lang) {
  return listYaml(path.join(CONTENT, 'skills', lang)).map((f) => {
    const skill = parseWith(Skill, readYaml(f), f);
    const m = skill.macros;
    try {
      for (const it of skill.items) {
        it.acceptT = it.acceptT.map((x) => expandMacros(x, m));
        it.acceptEn = it.acceptEn.map((x) => expandMacros(x, m));
      }
      for (const d of skill.drills) if (d.type === 'transform') d.to = d.to.map((x) => expandMacros(x, m));
    } catch (e) {
      throw new ContentError(`${path.relative(ROOT, f)}: ${(e as Error).message}`);
    }
    return { file: f, skill };
  });
}

export function loadStories(lang: Lang) {
  return listYaml(path.join(CONTENT, 'stories', lang)).map((f) => ({ file: f, story: parseWith(Story, readYaml(f), f) }));
}
