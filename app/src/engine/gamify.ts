/**
 * XP, language levels, daily goal, streak (with freezes and the double-or-nothing
 * wager) and coins. Pure functions: callers pass "today" so tests can time-travel.
 *
 * Rules (docs/design.md §4):
 *  - XP: lesson 10 (+2 perfect), story 14–18, practice 10, timed 1/correct (max 20),
 *    test-out/checkpoint 20, mastery 20. Nothing multiplies XP and nothing sells it.
 *  - The streak extends on a day the daily goal is met.
 *  - Up to 2 freezes held; one is consumed automatically per missed day.
 *  - Wager: 5 coins in, 10 back after 7 more consecutive days; lost if the streak breaks.
 *  - Coins: +5 skill level-up, +2 daily goal, +1 perfect lesson, streak milestones.
 */
import type { DailyGoal, DayKey, LangProgress, Profile } from './types';

export const XP = {
  lesson: 10,
  perfectBonus: 2,
  practice: 10,
  testOut: 20,
  checkpoint: 20,
  mastery: 20,
  timedMax: 20,
  story: (lines: number) => Math.max(14, Math.min(18, 12 + Math.round(lines / 8)))
} as const;

export const COINS = { levelUp: 5, dailyGoal: 2, perfect: 1, wagerCost: 5, wagerWin: 10 } as const;
export const STREAK_MILESTONES: Record<number, number> = { 7: 5, 14: 5, 30: 10, 50: 10, 100: 20, 365: 50 };
export const MAX_FREEZES = 2;
export const PRICES = { freeze: 10, wager: 5 } as const;
export const MAX_LEVEL = 25;
export const DAILY_GOALS: { goal: DailyGoal; label: string }[] = [
  { goal: 10, label: 'Casual' }, { goal: 20, label: 'Regular' }, { goal: 30, label: 'Serious' }, { goal: 50, label: 'Intense' }
];

/* ------------------------------------------------------------ language level */

export function xpForLevel(level: number): number {
  return 40 * (level - 1) ** 2;
}

export function levelInfo(xp: number): { level: number; floor: number; next: number | null; progress: number } {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpForLevel(level + 1)) level++;
  const floor = xpForLevel(level);
  const next = level < MAX_LEVEL ? xpForLevel(level + 1) : null;
  return { level, floor, next, progress: next ? (xp - floor) / (next - floor) : 1 };
}

/* ------------------------------------------------------------------- days */

export function dayKey(d: Date): DayKey {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dayNumber(k: DayKey): number {
  const [y, m, d] = k.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function addDays(k: DayKey, n: number): DayKey {
  const t = new Date((dayNumber(k) + n) * 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/* ----------------------------------------------------------------- events */

export type GameEvent =
  | { type: 'xp'; amount: number }
  | { type: 'goal-met'; coins: number }
  | { type: 'streak-extended'; count: number }
  | { type: 'streak-milestone'; count: number; coins: number }
  | { type: 'freeze-used'; day: DayKey }
  | { type: 'streak-lost'; was: number }
  | { type: 'wager-won'; coins: number }
  | { type: 'wager-lost' }
  | { type: 'level-up'; skill: string; level: number; coins: number }
  | { type: 'mastered'; skill: string }
  | { type: 'lang-level'; level: number }
  | { type: 'coins'; amount: number; reason: string };

/**
 * Bring the streak up to date for `today`: consume freezes for missed days, or
 * reset. Call on app open and before awarding XP.
 */
export function reconcileStreak(p: Profile, today: DayKey): { profile: Profile; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const st = { ...p.streak, frozenDays: [...p.streak.frozenDays] };
  if (!st.lastDay || st.count === 0) return { profile: { ...p, streak: st }, events };
  let gap = dayNumber(today) - dayNumber(st.lastDay) - 1; // whole days missed before today
  let cursor = st.lastDay;
  while (gap > 0) {
    cursor = addDays(cursor, 1);
    if (st.freezes > 0) {
      st.freezes--;
      st.frozenDays.push(cursor);
      st.lastDay = cursor;
      events.push({ type: 'freeze-used', day: cursor });
      gap--;
    } else {
      events.push({ type: 'streak-lost', was: st.count });
      if (st.wager) events.push({ type: 'wager-lost' });
      st.count = 0;
      st.wager = null;
      st.lastDay = null;
      break;
    }
  }
  return { profile: { ...p, streak: st }, events };
}

/**
 * Credit XP earned now. Updates global and per-language daily XP, and if the
 * daily goal is crossed today, extends the streak and pays coins.
 */
export function awardXp(
  p: Profile,
  lp: LangProgress,
  amount: number,
  today: DayKey
): { profile: Profile; lang: LangProgress; events: GameEvent[] } {
  const rec = reconcileStreak(p, today);
  const events: GameEvent[] = [...rec.events];
  let profile = rec.profile;
  if (amount <= 0) return { profile, lang: lp, events };
  const beforeLevel = levelInfo(lp.xp).level;
  const lang: LangProgress = {
    ...lp,
    xp: lp.xp + amount,
    xpByDay: { ...lp.xpByDay, [today]: (lp.xpByDay[today] ?? 0) + amount }
  };
  const todayXp = (profile.xpByDay[today] ?? 0) + amount;
  profile = { ...profile, xpByDay: { ...profile.xpByDay, [today]: todayXp } };
  events.push({ type: 'xp', amount });
  const afterLevel = levelInfo(lang.xp).level;
  if (afterLevel > beforeLevel) events.push({ type: 'lang-level', level: afterLevel });

  if (todayXp >= profile.dailyGoal && !profile.goalDays.includes(today)) {
    const st = { ...profile.streak };
    let coins = COINS.dailyGoal;
    events.push({ type: 'goal-met', coins: COINS.dailyGoal });
    if (st.lastDay !== today) {
      st.count = st.lastDay === addDays(today, -1) ? st.count + 1 : 1;
      st.lastDay = today;
      st.best = Math.max(st.best, st.count);
      events.push({ type: 'streak-extended', count: st.count });
      const bonus = STREAK_MILESTONES[st.count];
      if (bonus) { coins += bonus; events.push({ type: 'streak-milestone', count: st.count, coins: bonus }); }
      if (st.wager && st.count >= st.wager.startCount + 7) {
        coins += COINS.wagerWin;
        events.push({ type: 'wager-won', coins: COINS.wagerWin });
        st.wager = null;
      }
    }
    profile = { ...profile, streak: st, coins: profile.coins + coins, goalDays: [...profile.goalDays.slice(-400), today] };
  }
  return { profile, lang, events };
}

/* ------------------------------------------------------------------- shop */

export type ShopResult = { ok: true; profile: Profile } | { ok: false; reason: string };

export function buyFreeze(p: Profile): ShopResult {
  if (p.streak.freezes >= MAX_FREEZES) return { ok: false, reason: `You can hold at most ${MAX_FREEZES} streak freezes.` };
  if (p.coins < PRICES.freeze) return { ok: false, reason: 'Not enough coins.' };
  return { ok: true, profile: { ...p, coins: p.coins - PRICES.freeze, streak: { ...p.streak, freezes: p.streak.freezes + 1 } } };
}

export function startWager(p: Profile, today: DayKey): ShopResult {
  if (p.streak.wager) return { ok: false, reason: 'A wager is already running.' };
  if (p.coins < PRICES.wager) return { ok: false, reason: 'Not enough coins.' };
  return {
    ok: true,
    profile: { ...p, coins: p.coins - PRICES.wager, streak: { ...p.streak, wager: { startCount: p.streak.count, startedOn: today } } }
  };
}

export function buyItem(p: Profile, lp: LangProgress, itemId: string, price: number): { ok: true; profile: Profile; lang: LangProgress } | { ok: false; reason: string } {
  if (lp.purchases.includes(itemId) || p.cosmetics.includes(itemId)) return { ok: false, reason: 'Already owned.' };
  if (p.coins < price) return { ok: false, reason: 'Not enough coins.' };
  const isSkill = /^[a-z]{2}-b\d{2}$/.test(itemId);
  return {
    ok: true,
    profile: { ...p, coins: p.coins - price, cosmetics: isSkill ? p.cosmetics : [...p.cosmetics, itemId] },
    lang: isSkill ? { ...lp, purchases: [...lp.purchases, itemId] } : lp
  };
}

/** Days in the current streak window that were covered by a freeze (for the calendar). */
export function goalMetOn(p: Profile, day: DayKey): 'met' | 'frozen' | 'none' {
  if (p.goalDays.includes(day)) return 'met';
  if (p.streak.frozenDays.includes(day)) return 'frozen';
  return 'none';
}
