import type { StoredCard } from './srs';
import type { Lang } from '../content/schema';

export type DayKey = string; // YYYY-MM-DD in the learner's local time

export interface KcState {
  card: StoredCard;
  seen: number;
  wrong: number;
  introducedAt: number;
}

export interface SkillProgress {
  /** crowns 0..5 */
  level: number;
  /** lessons finished toward the next level */
  lessonsDone: number;
  /** highest batch introduced at level 0 */
  batchesIntroduced: number;
  mastered: boolean;
  testedOut?: boolean;
  lastPracticedAt?: number;
}

export interface LangProgress {
  lang: Lang;
  skills: Record<string, SkillProgress>;
  kcs: Record<string, KcState>;
  xp: number;
  xpByDay: Record<DayKey, number>;
  storiesDone: Record<string, number>;
  checkpointsPassed: string[];
  /** recent item ids answered wrong (for the Mistakes practice) */
  mistakes: string[];
  /** minutes of listening/reading input (stories, podcasts) */
  inputMinutes: number;
  /** bonus skills bought */
  purchases: string[];
  lessonsCompleted: number;
  perfectLessons: number;
}

export interface StreakState {
  count: number;
  best: number;
  /** last day the daily goal was met (or covered by a freeze) */
  lastDay: DayKey | null;
  freezes: number;
  frozenDays: DayKey[];
  wager: { startCount: number; startedOn: DayKey } | null;
}

export type DailyGoal = 10 | 20 | 30 | 50;

export interface Settings {
  sound: boolean;
  strictAccents: boolean;
  hardcore: boolean;
  speechRecognition: boolean;
  reducedMotion: boolean;
  listenOffUntil: number;
  speakOffUntil: number;
  reminderTime: string | null;
  theme: 'light' | 'dark' | 'system';
  /** language-aware fixes while typing: accents, ¿ ¡, French spacing and « » */
  smartTyping: boolean;
}

export interface Profile {
  version: 1;
  createdAt: number;
  name: string;
  activeLang: Lang;
  dailyGoal: DailyGoal;
  /** XP per day across all languages */
  xpByDay: Record<DayKey, number>;
  /** days the goal has been credited (avoid double coins) */
  goalDays: DayKey[];
  streak: StreakState;
  coins: number;
  cosmetics: string[];
  achievements: Record<string, number>;
  settings: Settings;
  onboarded: boolean;
}

export function defaultSettings(): Settings {
  return {
    sound: true, strictAccents: false, hardcore: false, speechRecognition: false, reducedMotion: false,
    listenOffUntil: 0, speakOffUntil: 0, reminderTime: null, theme: 'system', smartTyping: true
  };
}

export function newProfile(now: number, lang: Lang = 'es'): Profile {
  return {
    version: 1, createdAt: now, name: '', activeLang: lang, dailyGoal: 20, xpByDay: {}, goalDays: [],
    streak: { count: 0, best: 0, lastDay: null, freezes: 0, frozenDays: [], wager: null },
    coins: 0, cosmetics: [], achievements: {}, settings: defaultSettings(), onboarded: false
  };
}

export function newLangProgress(lang: Lang): LangProgress {
  return {
    lang, skills: {}, kcs: {}, xp: 0, xpByDay: {}, storiesDone: {}, checkpointsPassed: [], mistakes: [],
    inputMinutes: 0, purchases: [], lessonsCompleted: 0, perfectLessons: 0
  };
}

export function skillProgress(p: LangProgress, id: string): SkillProgress {
  return p.skills[id] ?? { level: 0, lessonsDone: 0, batchesIntroduced: 0, mastered: false };
}
