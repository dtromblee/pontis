/**
 * Headless playthrough: a simulated learner plays every available skill from
 * level 0 to mastery (plus practice, review, mistakes and a test-out on a
 * fresh profile) through the real engine, over simulated days.
 *
 * Checks, per exercise: the generator's own accepted answer is accepted, the
 * exercise is well formed, and nothing throws. Writes a report and the final
 * learner state (as an app export file) to playtests/out/.
 *
 *   pnpm playtest:simulate [es|fr] [--errors 0.2] [--seed 1]
 */
import fs from 'node:fs';
import path from 'node:path';
import type { CompiledCourse, CompiledLexicon, CompiledSkill, Lang } from '../../app/src/content/schema';
import { generateLesson, type LessonRequest } from '../../app/src/engine/lesson';
import { answer, current, startSession } from '../../app/src/engine/session';
import { canonicalResponse, checkAnswer, type Exercise, type Response } from '../../app/src/engine/exercises';
import { completeLesson } from '../../app/src/engine/complete';
import { nextLesson, practiceLesson, testOutLesson, completeStory } from '../../app/src/engine/plan';
import { buildTree } from '../../app/src/engine/course';
import { dayKey } from '../../app/src/engine/gamify';
import { initSrs } from '../../app/src/engine/srs';
import { hashSeed, makeRng } from '../../app/src/engine/rng';
import { newLangProgress, newProfile, skillProgress, type LangProgress, type Profile } from '../../app/src/engine/types';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CONTENT = path.join(ROOT, 'app/public/content');
const OUT = path.join(ROOT, 'playtests/out');

const args = process.argv.slice(2);
const langs = (args.filter((a) => a === 'es' || a === 'fr') as Lang[]);
const errRate = Number(args[args.indexOf('--errors') + 1] ?? 0) || (args.includes('--errors') ? 0.2 : 0);
const seed = Number(args[args.indexOf('--seed') + 1] ?? 1) || 1;

const read = <T>(p: string): T => JSON.parse(fs.readFileSync(path.join(CONTENT, p), 'utf8')) as T;

interface Issue { lang: Lang; where: string; ex: string; kind: string; problem: string }

export async function simulate(lang: Lang, opts: { errRate: number; seed: number }) {
  await initSrs();
  const course = read<CompiledCourse>(`${lang}/course.json`);
  const lexicon = read<CompiledLexicon>(`${lang}/lexicon.json`);
  const skills: CompiledSkill[] = course.sections.flatMap((s) => s.skills).filter((s) => s.available).map((s) => read<CompiledSkill>(`${lang}/skills/${s.id}.json`));
  const realWords = new Set(Object.keys(lexicon.forms));
  const properNouns = new Set([...course.cast.names, ...course.cast.characters.map((c) => c.shortName)]);
  const rng = makeRng(opts.seed);
  const issues: Issue[] = [];
  const kinds: Record<string, Record<string, number>> = {};
  let t = Date.UTC(2026, 0, 5, 9);
  let profile: Profile = { ...newProfile(t, lang), onboarded: true };
  let lp: LangProgress = newLangProgress(lang);
  let lessons = 0, exercises = 0;

  const started = () => skills.filter((s) => { const sp = skillProgress(lp, s.id); return sp.level > 0 || sp.lessonsDone > 0; });

  function wrongFor(ex: Exercise): Response {
    switch (ex.kind) {
      case 'mark-all': return { kind: 'multi', indices: [] };
      case 'match': return { kind: 'match', mismatched: [ex.kcs[0]!] };
      case 'spot-error': return { kind: 'choice', index: (ex.wrong + 1) % ex.words.length };
      case 'intro': return { kind: 'seen' };
      default: return 'options' in ex ? { kind: 'choice', index: ((ex as { answer: number }).answer + 1) % ex.options.length } : { kind: 'text', text: 'zz' };
    }
  }

  function wellFormed(ex: Exercise): string | null {
    if ('options' in ex) {
      if (ex.options.length < 2) return 'fewer than 2 options';
      if (new Set(ex.options.map((o) => o.toLowerCase())).size !== ex.options.length) return `duplicate options: ${ex.options.join(' | ')}`;
      if ('answer' in ex && (ex.answer < 0 || ex.answer >= ex.options.length)) return 'answer index out of range';
    }
    if (ex.kind === 'mark-all' && (!ex.correct.length || ex.correct.some((c) => c < 0))) return 'mark-all without a correct option';
    if ((ex.kind === 'bank' || ex.kind === 'listen-tap') && ex.tiles.length < 3) return 'too few tiles';
    if (ex.kind === 'match' && ex.pairs.length < 3) return 'match with fewer than 3 pairs';
    if (ex.kind === 'cloze-type' && !ex.accept.length) return 'cloze with no accepted answer';
    return null;
  }

  function play(req: LessonRequest, skill: CompiledSkill | undefined, where: string, err = opts.errRate) {
    const lesson = generateLesson(req);
    let s = startSession(lesson, t, { hardcore: false });
    let guard = 0;
    while (current(s) && guard++ < 400) {
      const ex = current(s)!;
      exercises++;
      const lv = `L${req.level}:${req.kind}`;
      (kinds[lv] ??= {})[ex.kind] = ((kinds[lv] ??= {})[ex.kind] ?? 0) + 1;
      const wf = wellFormed(ex);
      if (wf) issues.push({ lang, where, ex: ex.id, kind: ex.kind, problem: wf });
      const canon = canonicalResponse(ex);
      const r = checkAnswer(ex, canon, { lang, realWords });
      if (!r.correct) issues.push({ lang, where, ex: ex.id, kind: ex.kind, problem: `own answer rejected: ${JSON.stringify(canon)} → best "${r.best}"` });
      const isRetry = /~r\d+$/.test(ex.id);
      const resp = !isRetry && rng() < err && ex.kind !== 'intro' ? wrongFor(ex) : canon;
      s = answer(s, resp, { lang, realWords }, { ms: 2000 + rng() * 6000 }).session;
      t += 9000;
    }
    if (guard >= 400) issues.push({ lang, where, ex: '-', kind: '-', problem: 'lesson did not terminate' });
    const out = completeLesson({ profile, lp, session: s, skill, now: t, today: dayKey(new Date(t)) });
    profile = out.profile; lp = out.lp; lessons++;
    return out;
  }

  const base = () => ({ lang, lp, lexicon, now: t, reviewSkills: started(), properNouns, seed: hashSeed(opts.seed, lessons, lang) });

  // fresh-profile test-out of the first skill (3 hearts, no requeue)
  {
    const saved = { profile, lp };
    const sk = skills[0]!;
    const plan = testOutLesson(sk.batches);
    play({ ...base(), kind: plan.kind, skill: sk, level: plan.level, batchesIntroduced: plan.batchesIntroduced }, sk, `${sk.id} test-out`, 0);
    if (skillProgress(lp, sk.id).level < 1) issues.push({ lang, where: `${sk.id} test-out`, ex: '-', kind: '-', problem: 'perfect test-out did not grant level 1' });
    ({ profile, lp } = saved);
  }

  // each skill: learn → deepen to 5 → mastery → practice; reviews and mistakes between
  for (const sk of skills) {
    for (let guard = 0; guard < 40; guard++) {
      const sp = skillProgress(lp, sk.id);
      if (sp.mastered) break;
      const plan = nextLesson(sp, sk.batches);
      const before = sp.level;
      const out = play({ ...base(), kind: plan.kind, skill: sk, level: plan.level, batch: plan.batch, batchesIntroduced: plan.batchesIntroduced }, sk, `${sk.id} ${plan.label}`, plan.kind === 'mastery' ? 0 : opts.errRate);
      if (plan.kind === 'mastery' && !out.summary.passed) issues.push({ lang, where: `${sk.id} mastery`, ex: '-', kind: '-', problem: `perfect mastery run failed (${out.summary.accuracy})` });
      // a day passes after each crown, two lessons a day otherwise
      t += skillProgress(lp, sk.id).level > before ? 86400000 : 4 * 3600000;
      if (lessons % 3 === 0) play({ ...base(), kind: 'review', level: 2 }, undefined, 'global review');
    }
    const sp = skillProgress(lp, sk.id);
    if (!sp.mastered) issues.push({ lang, where: sk.id, ex: '-', kind: '-', problem: `not mastered after 40 lessons (level ${sp.level})` });
    play({ ...base(), kind: 'practice', skill: sk, level: practiceLesson(sp, sk.batches).level, batchesIntroduced: sk.batches }, sk, `${sk.id} practice`);
  }
  if (lp.mistakes.length) play({ ...base(), kind: 'mistakes', level: 2, mistakeIds: lp.mistakes }, undefined, 'mistakes', 0);

  // stories
  for (const st of course.stories.filter((s) => s.available)) {
    const r = completeStory({ profile, lp, storyId: st.id, lines: 20, challengesRight: 5, challenges: 6, elapsedMs: 300000, today: dayKey(new Date(t)), now: t });
    profile = r.profile; lp = r.lp;
  }

  // tree sanity after everything
  const tree = buildTree(course, lp, t);
  const openRows = tree.find((s) => s.id === 's1')!.rows.filter((r) => r.unlocked).length;

  return { lang, lessons, exercises, issues, kinds, xp: lp.xp, streak: profile.streak.count, coins: profile.coins, openRows, profile, lp, days: Math.round((t - Date.UTC(2026, 0, 5, 9)) / 86400000) };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let bad = 0;
  for (const lang of langs.length ? langs : (['es', 'fr'] as Lang[])) {
    const r = await simulate(lang, { errRate, seed });
    const byProblem = new Map<string, number>();
    for (const i of r.issues) byProblem.set(i.problem.replace(/".*$/, ''), (byProblem.get(i.problem.replace(/".*$/, '')) ?? 0) + 1);
    console.log(`\n== ${lang}: ${r.lessons} lessons, ${r.exercises} exercises over ${r.days} days · ${r.xp} XP · streak ${r.streak} · ${r.coins} coins · ${r.openRows} rows open · ${r.issues.length} issues`);
    for (const i of r.issues.slice(0, 40)) console.log(`  ✗ ${i.where} · ${i.ex} (${i.kind}): ${i.problem}`);
    if (r.issues.length > 40) console.log(`  … and ${r.issues.length - 40} more`);
    fs.writeFileSync(path.join(OUT, `simulate-${lang}.json`), JSON.stringify({ ...r, profile: undefined, lp: undefined }, null, 1));
    // an app export file: Settings → Import backup loads a fully played course
    const other: Lang = lang === 'es' ? 'fr' : 'es';
    fs.writeFileSync(path.join(OUT, `state-${lang}.json`), JSON.stringify({ app: 'pontis', format: 1, exportedAt: new Date().toISOString(), state: { profile: r.profile, progress: { [lang]: r.lp, [other]: newLangProgress(other) } }, reports: [] }));
    bad += r.issues.length;
  }
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) void main();
