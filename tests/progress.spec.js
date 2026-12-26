// Streak freezes, spending and syncing, without a browser.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const { Progress, WEEK_SCORE, MAX_XP_STEP } = new Function(`${readFileSync('src/profile/progress.js', 'utf8')}; return { Progress, WEEK_SCORE, MAX_XP_STEP };`)();
const save = (o = {}) => ({ xp: 0, xpSpent: 0, gems: 50, freezes: 0, streak: 0, lastDailyDate: null, completedLessons: [], bossCleared: [], mistakes: [], owned: [], name: 'Ana', equipped: {}, layout: [], hiddenBlocks: [], week: 0, weekXp: 0, blitzHighScore: 0, ...o });

test('a freeze covers a missed day', () => {
    const s = save({ streak: 7, lastDailyDate: '2026-12-24', freezes: 2 });
    expect(Progress.applyFreezes(s, '2026-12-26')).toBe(1);
    expect(s).toMatchObject({ streak: 7, lastDailyDate: '2026-12-25', freezes: 1 });
    expect(Progress.applyFreezes(s, '2026-12-26')).toBe(0); // only once per day
});

test('no freeze is used when it is not needed or cannot help', () => {
    for (const [last, today, freezes, streak] of [['2026-12-26', '2026-12-26', 2, 5], ['2026-12-25', '2026-12-26', 2, 5], ['2026-12-20', '2026-12-26', 2, 5], ['2026-12-24', '2026-12-26', 0, 5], ['2026-12-30', '2026-12-26', 2, 5], ['2026-12-24', '2026-12-26', 2, 0]]) {
        const s = save({ streak, lastDailyDate: last, freezes });
        expect(Progress.applyFreezes(s, today)).toBe(0);
        expect(s).toMatchObject({ lastDailyDate: last, freezes });
    }
});

test('freezes work across month, year and clock changes', () => {
    for (const [last, today] of [['2026-12-31', '2027-01-02'], ['2028-02-28', '2028-03-01'], ['2026-03-28', '2026-03-30'], ['2026-10-24', '2026-10-26']]) {
        expect(Progress.applyFreezes(save({ streak: 3, lastDailyDate: last, freezes: 1 }), today)).toBe(1);
    }
});

test('the week starts on Monday', () => {
    const at = text => Progress.weekOf(Date.parse(text));
    expect(at('2026-12-21T00:00:00Z')).toBe(at('2026-12-27T23:59:59Z'));
    expect(at('2026-12-28T00:00:00Z')).toBe(at('2026-12-27T23:59:59Z') + 1);
    const s = save();
    Progress.addWeekXp(s, 30, 10); Progress.addWeekXp(s, 20, 10);
    expect(s.weekXp).toBe(50);
    Progress.addWeekXp(s, 5, 11);
    expect(s).toMatchObject({ week: 11, weekXp: 5 });
});

test('spending XP leaves the total alone, and nobody can overspend', () => {
    const s = save({ xp: 300, gems: 40 });
    expect(Progress.pay(s, 250, 'xp')).toBe(true);
    expect([s.xp, Progress.xpBalance(s)]).toEqual([300, 50]);
    expect(Progress.pay(s, 51, 'xp')).toBe(false);
    expect(Progress.pay(s, 50, 'gems')).toBe(false);
    expect(Progress.pay(s, 40, 'gems')).toBe(true);
    expect(s).toMatchObject({ gems: 0, xpSpent: 250 });
});

test('two devices: what both earned is added up', () => {
    const base = save({ xp: 100, gems: 60, completedLessons: ['a'], mistakes: ['m1', 'm2'], week: 9, weekXp: 40 });
    const phone = save({ ...base, xp: 150, gems: 65, completedLessons: ['a', 'b'], mistakes: ['m2'], weekXp: 90 });
    const cloud = save({ ...base, xp: 130, gems: 10, completedLessons: ['a', 'c'], mistakes: ['m1', 'm2', 'm3'], owned: ['x'], xpSpent: 20, weekXp: 70 });
    expect(Progress.merge(base, phone, cloud)).toMatchObject({ xp: 180, gems: 15, completedLessons: ['a', 'c', 'b'], mistakes: ['m2', 'm3'], owned: ['x'], xpSpent: 20, weekXp: 120 });
});

test('first sign-in keeps the better progress and does not add it twice', () => {
    const local = save({ xp: 100, completedLessons: ['a'], name: '' }), cloud = save({ xp: 400, completedLessons: ['b'], name: 'Mia', equipped: { frame: 'gold' } });
    expect(Progress.merge(null, local, cloud)).toMatchObject({ xp: 400, completedLessons: ['b', 'a'], name: 'Mia', equipped: { frame: 'gold' } });
    expect(Progress.merge(null, local, {})).toMatchObject({ xp: 100, completedLessons: ['a'] });
});

test('syncing without changes changes nothing, whoever starts', () => {
    const s = save({ xp: 90, xpSpent: 20, freezes: 2, streak: 4, lastDailyDate: '2026-12-25', owned: ['a'], completedLessons: ['l'], week: 3, weekXp: 12, blitzHighScore: 70 });
    expect(Progress.merge(s, s, s)).toEqual(Progress.pick(s));
    expect(Progress.merge(null, s, s)).toEqual(Progress.pick(s));
});

test('settings: the device that changed them wins', () => {
    const base = save(), cloud = save({ name: 'Cloud', layout: ['x'] });
    expect(Progress.merge(base, save({ equipped: { a: 'b' } }), cloud)).toMatchObject({ name: 'Cloud', layout: ['x'], equipped: { a: 'b' } });
    expect(Progress.merge(base, save({ name: 'Here' }), cloud).name).toBe('Here');
});

test('the latest daily challenge decides the streak', () => {
    const base = save({ streak: 3, lastDailyDate: '2026-12-24' });
    const today = save({ ...base, streak: 5, lastDailyDate: '2026-12-26' });
    expect(Progress.merge(base, base, today)).toMatchObject({ streak: 5, lastDailyDate: '2026-12-26' });
    expect(Progress.merge(base, today, base)).toMatchObject({ streak: 5, lastDailyDate: '2026-12-26' });
});

test('resetting progress on one device resets the cloud', () => {
    const base = save({ xp: 500, xpSpent: 100, streak: 9, lastDailyDate: '2026-12-25', completedLessons: ['a', 'b'], owned: ['x'], week: 8, weekXp: 60, blitzHighScore: 90 });
    expect(Progress.merge(base, save(), base)).toEqual(Progress.pick(save({ week: 8 })));
});

test('uploads stay inside the limits of the security rules', () => {
    const next = Progress.publicProfile(save({ xp: 9000, week: 5, weekXp: 4000 })), before = { xp: 1000, weekScore: 5 * WEEK_SCORE + 100 };
    expect(Progress.limitUpload(next, before)).toMatchObject({ xp: 1000 + MAX_XP_STEP, weekScore: 5 * WEEK_SCORE + 100 + MAX_XP_STEP });
    expect(Progress.limitUpload(next, { xp: 8990, weekScore: 4 * WEEK_SCORE + 900 })).toMatchObject({ xp: 9000, weekScore: 5 * WEEK_SCORE + 10 });
    expect(Progress.limitUpload(next, null)).toMatchObject({ xp: 9000, weekScore: 5 * WEEK_SCORE + 4000 });
    expect(Progress.limitUpload(Progress.publicProfile(save({ week: 5 })), { xp: 800, weekScore: 5 * WEEK_SCORE + 700 })).toMatchObject({ xp: 0, weekScore: 5 * WEEK_SCORE }); // reset
});
