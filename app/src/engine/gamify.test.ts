import { describe, expect, it } from 'vitest';
import { addDays, awardXp, buyFreeze, dayKey, dayNumber, levelInfo, reconcileStreak, startWager, xpForLevel } from './gamify';
import { newLangProgress, newProfile, type Profile } from './types';

const P = (): Profile => ({ ...newProfile(0), dailyGoal: 10 });
const L = () => newLangProgress('es');

function playDays(p: Profile, days: string[], xp = 10) {
  let lp = L();
  for (const d of days) ({ profile: p, lang: lp } = awardXp(p, lp, xp, d));
  return { p, lp };
}

describe('levels', () => {
  it('follows 40·(L−1)²', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(40);
    expect(xpForLevel(10)).toBe(3240);
    expect(xpForLevel(25)).toBe(23040);
    expect(levelInfo(0).level).toBe(1);
    expect(levelInfo(39).level).toBe(1);
    expect(levelInfo(40).level).toBe(2);
    expect(levelInfo(1_000_000).level).toBe(25);
    expect(levelInfo(1_000_000).next).toBeNull();
  });
});

describe('days', () => {
  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // US DST start
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26'); // EU DST end
    expect(dayNumber('2026-03-01') - dayNumber('2026-02-28')).toBe(1);
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('streak', () => {
  it('extends once per day when the goal is met and pays coins once', () => {
    let p = P();
    let lp = L();
    let r = awardXp(p, lp, 5, '2026-05-01');
    expect(r.profile.streak.count).toBe(0);
    r = awardXp(r.profile, r.lang, 5, '2026-05-01');
    expect(r.profile.streak.count).toBe(1);
    expect(r.profile.coins).toBe(2);
    expect(r.events.some((e) => e.type === 'goal-met')).toBe(true);
    r = awardXp(r.profile, r.lang, 10, '2026-05-01');
    expect(r.profile.streak.count).toBe(1);
    expect(r.profile.coins).toBe(2);
    p = r.profile; lp = r.lang;
    r = awardXp(p, lp, 10, '2026-05-02');
    expect(r.profile.streak.count).toBe(2);
    expect(r.lang.xp).toBe(30);
  });

  it('resets after a missed day without a freeze', () => {
    const { p } = playDays(P(), ['2026-05-01', '2026-05-02', '2026-05-03']);
    expect(p.streak.count).toBe(3);
    const rec = reconcileStreak(p, '2026-05-05');
    expect(rec.profile.streak.count).toBe(0);
    expect(rec.events[0]).toEqual({ type: 'streak-lost', was: 3 });
    expect(rec.profile.streak.best).toBe(3);
  });

  it('does not touch a streak when only today is still open', () => {
    const { p } = playDays(P(), ['2026-05-01', '2026-05-02']);
    expect(reconcileStreak(p, '2026-05-03').profile.streak.count).toBe(2);
  });

  it('uses one freeze per missed day', () => {
    let { p } = playDays(P(), ['2026-05-01', '2026-05-02']);
    p = { ...p, streak: { ...p.streak, freezes: 2 } };
    const rec = reconcileStreak(p, '2026-05-05'); // missed 3rd and 4th
    expect(rec.profile.streak.count).toBe(2);
    expect(rec.profile.streak.freezes).toBe(0);
    expect(rec.profile.streak.frozenDays).toEqual(['2026-05-03', '2026-05-04']);
    const r = awardXp(rec.profile, L(), 10, '2026-05-05');
    expect(r.profile.streak.count).toBe(3);
  });

  it('loses the streak when freezes run out mid-gap', () => {
    let { p } = playDays(P(), ['2026-05-01']);
    p = { ...p, streak: { ...p.streak, freezes: 1 } };
    const rec = reconcileStreak(p, '2026-05-05');
    expect(rec.profile.streak.count).toBe(0);
    expect(rec.events.map((e) => e.type)).toEqual(['freeze-used', 'streak-lost']);
  });

  it('pays milestones', () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays('2026-06-01', i));
    const { p } = playDays(P(), days);
    expect(p.streak.count).toBe(7);
    expect(p.coins).toBe(7 * 2 + 5);
  });
});

describe('shop', () => {
  it('caps freezes at two and checks coins', () => {
    let p = { ...P(), coins: 100 };
    let r = buyFreeze(p);
    expect(r.ok).toBe(true);
    if (r.ok) p = r.profile;
    r = buyFreeze(p);
    if (r.ok) p = r.profile;
    expect(p.streak.freezes).toBe(2);
    expect(p.coins).toBe(80);
    expect(buyFreeze(p).ok).toBe(false);
    expect(buyFreeze({ ...P(), coins: 5 }).ok).toBe(false);
  });

  it('wager pays 10 after 7 more days and is lost on a break', () => {
    let { p } = playDays({ ...P(), coins: 5 }, ['2026-07-01']);
    const w = startWager(p, '2026-07-01');
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    p = w.profile;
    expect(p.coins).toBe(2);
    const days = Array.from({ length: 7 }, (_, i) => addDays('2026-07-02', i));
    const won = playDays(p, days).p;
    expect(won.streak.wager).toBeNull();
    expect(won.coins).toBe(2 + 7 * 2 + 5 /* 7-day milestone */ + 10);

    const lost = reconcileStreak(playDays(p, ['2026-07-02']).p, '2026-07-05');
    expect(lost.events.some((e) => e.type === 'wager-lost')).toBe(true);
    expect(lost.profile.streak.wager).toBeNull();
  });
});
