/**
 * Tree logic: what is unlocked, how many lessons a level needs, and skill
 * strength from the memory model. Tree-era rules:
 *  - free choice inside a row; a row opens when every skill above it (in the
 *    same section) has at least one crown
 *  - a section opens when the previous section's skills all have a crown, or its
 *    checkpoint is passed (test-out)
 *  - crowns are never taken away; weak skills "crack" instead
 */
import type { CompiledCourse, CourseSkillRef, KcId } from '../content/schema';
import { freshness } from './srs';
import { skillProgress, type LangProgress } from './types';

export const MAX_CROWNS = 5;
export const LESSONS_PER_LEVEL = 3;
export const CRACK_BELOW = 0.75;
export const BAR_THRESHOLDS = [0.55, 0.7, 0.8, 0.9] as const;

export function lessonsRequired(level: number, batches: number): number {
  if (level <= 0) return Math.max(1, batches);
  if (level < MAX_CROWNS) return LESSONS_PER_LEVEL;
  return 1; // mastery challenge
}

/** Mean schedule-relative strength (see srs.freshness) over the skill's learned KCs. */
export function skillStrength(kcs: KcId[], lp: LangProgress, now: number): number | null {
  let sum = 0;
  let n = 0;
  for (const k of kcs) {
    const st = lp.kcs[k];
    if (!st || st.card.reps === 0) continue;
    sum += freshness(st.card, now);
    n++;
  }
  return n ? sum / n : null;
}

export function strengthBars(strength: number | null): number {
  if (strength == null) return 0;
  let bars = 0;
  for (const t of BAR_THRESHOLDS) if (strength > t) bars++;
  return bars;
}

export type SkillStatus = 'locked' | 'coming-soon' | 'unbought' | 'open';

export interface SkillView {
  ref: CourseSkillRef;
  status: SkillStatus;
  level: number;
  lessonsDone: number;
  required: number;
  mastered: boolean;
  strength: number | null;
  bars: number;
  cracked: boolean;
}

export interface RowView { row: number; unlocked: boolean; skills: SkillView[] }
export interface SectionView {
  id: string;
  title: string;
  titleEn: string;
  cefr: string;
  canDo: string[];
  unlocked: boolean;
  /** all available skills have ≥1 crown */
  complete: boolean;
  checkpointId: string | null;
  checkpointPassed: boolean;
  checkpointAvailable: boolean;
  rows: RowView[];
}

const isCore = (id: string) => /^s[1-4]$/.test(id);

function sectionComplete(skills: CourseSkillRef[], lp: LangProgress): boolean {
  const avail = skills.filter((s) => s.available);
  return avail.length > 0 && avail.every((s) => skillProgress(lp, s.id).level >= 1);
}

export function checkpointId(lang: string, sectionId: string): string | null {
  const m = /^s([1-4])$/.exec(sectionId);
  return m ? `${lang}-cp${m[1]}` : null;
}

export function buildTree(course: CompiledCourse, lp: LangProgress, now: number): SectionView[] {
  const out: SectionView[] = [];
  let prevOpenAndDone = true; // gate for the next core section
  for (const sec of course.sections) {
    const cp = checkpointId(course.lang, sec.id);
    const cpPassed = cp ? lp.checkpointsPassed.includes(cp) : false;
    let unlocked: boolean;
    if (sec.id === 's0' || sec.id === 's1' || sec.id === 'bonus') unlocked = true;
    else unlocked = prevOpenAndDone;
    const complete = sectionComplete(sec.skills, lp);
    if (isCore(sec.id)) prevOpenAndDone = unlocked && (complete || cpPassed);

    const rowNums = [...new Set(sec.skills.map((s) => s.row))].sort((a, b) => a - b);
    const rows: RowView[] = [];
    let above: CourseSkillRef[] = [];
    for (const r of rowNums) {
      const skills = sec.skills.filter((s) => s.row === r);
      const rowUnlocked = unlocked && (cpPassed || above.filter((s) => s.available).every((s) => skillProgress(lp, s.id).level >= 1));
      rows.push({ row: r, unlocked: rowUnlocked, skills: skills.map((ref) => viewSkill(ref, lp, now, rowUnlocked)) });
      above = above.concat(skills);
    }
    out.push({
      id: sec.id, title: sec.title, titleEn: sec.titleEn, cefr: sec.cefr, canDo: sec.canDo,
      unlocked, complete, checkpointId: cp, checkpointPassed: cpPassed,
      // a checkpoint can always be attempted as a test-out once its section is reachable
      checkpointAvailable: !!cp && unlocked,
      rows
    });
  }
  return out;
}

function viewSkill(ref: CourseSkillRef, lp: LangProgress, now: number, rowUnlocked: boolean): SkillView {
  const sp = skillProgress(lp, ref.id);
  const strength = sp.level > 0 || sp.lessonsDone > 0 ? skillStrength(ref.kcs, lp, now) : null;
  let status: SkillStatus = 'open';
  if (!ref.available) status = 'coming-soon';
  else if (ref.bonus && !lp.purchases.includes(ref.id)) status = 'unbought';
  else if (!rowUnlocked) status = 'locked';
  return {
    ref, status, level: sp.level, lessonsDone: sp.lessonsDone,
    required: lessonsRequired(sp.level, ref.batches), mastered: sp.mastered,
    strength, bars: strengthBars(strength),
    cracked: sp.level >= 1 && strength != null && strength < CRACK_BELOW
  };
}

export function findSkill(tree: SectionView[], id: string): SkillView | undefined {
  for (const s of tree) for (const r of s.rows) for (const k of r.skills) if (k.ref.id === id) return k;
  return undefined;
}

/** Counts for the profile: learned words, crowns, golds. */
export function courseStats(course: CompiledCourse, lp: LangProgress) {
  let crowns = 0, golds = 0, maxCrowns = 0;
  for (const sec of course.sections) for (const s of sec.skills) {
    if (!s.available) continue;
    const sp = skillProgress(lp, s.id);
    crowns += sp.level;
    maxCrowns += MAX_CROWNS;
    if (sp.mastered) golds++;
  }
  let words = 0, chunks = 0, grammar = 0;
  for (const [k, st] of Object.entries(lp.kcs)) {
    if (st.card.reps === 0) continue;
    if (k.includes(':g:')) grammar++;
    else if (k.includes(':c:')) chunks++;
    else words++;
  }
  return { crowns, maxCrowns, golds, words, chunks, grammar };
}
