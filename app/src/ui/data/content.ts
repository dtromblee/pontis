import { buildAccentIndex, type AccentIndex } from '../../engine/typing';
/** Loads the compiled course JSON from /content (built by tools/content/build.ts). */
import type { CompiledCourse, CompiledLexicon, CompiledSkill, Lang } from '../../content/schema';
import type { CompiledStory } from './storyTypes';

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const cache = new Map<string, Promise<unknown>>();

function getJson<T>(path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(BASE + path).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
      return r.json() as Promise<T>;
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p;
}

export const loadCourse = (lang: Lang) => getJson<CompiledCourse>(`content/${lang}/course.json`);
export const loadLexicon = (lang: Lang) => getJson<CompiledLexicon>(`content/${lang}/lexicon.json`);
export const loadSkill = (lang: Lang, id: string) => getJson<CompiledSkill>(`content/${lang}/skills/${id}.json`);
export const loadStory = (lang: Lang, id: string) => getJson<CompiledStory>(`content/${lang}/stories/${id}.json`);

export function audioUrl(rel: string): string {
  return BASE + rel;
}

/** Everything the grader and generator need beyond a single skill. */
export interface LangContext {
  lang: Lang;
  course: CompiledCourse;
  lexicon: CompiledLexicon;
  realWords: Set<string>;
  properNouns: Set<string>;
  /** unaccented spelling → accented word, for smart typing */
  accents: AccentIndex;
}

const ctxCache = new Map<Lang, Promise<LangContext>>();
export function loadLangContext(lang: Lang): Promise<LangContext> {
  let p = ctxCache.get(lang);
  if (!p) {
    p = Promise.all([loadCourse(lang), loadLexicon(lang)]).then(([course, lexicon]) => {
      const realWords = new Set(Object.keys(lexicon.forms));
      const properNouns = new Set<string>([...course.cast.names, ...course.cast.characters.map((c) => c.shortName)]);
      for (const n of course.cast.names) for (const part of n.split(/[\s-]+/)) properNouns.add(part);
      const accents = buildAccentIndex(lexicon.forms, lang);
      return { lang, course, lexicon, realWords, properNouns, accents };
    });
    p.catch(() => ctxCache.delete(lang));
    ctxCache.set(lang, p);
  }
  return p;
}

/** Skills the learner has started, for cross-skill review in a lesson. */
export async function loadStartedSkills(lang: Lang, ids: string[]): Promise<CompiledSkill[]> {
  const out = await Promise.allSettled(ids.map((id) => loadSkill(lang, id)));
  return out.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}
