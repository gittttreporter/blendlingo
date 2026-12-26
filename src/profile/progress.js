/* ==================== PROGRESS RULES ====================
   Streak freezes, spending, weekly XP and merging two devices. No page and no network in here, so it is easy to test. */
const MAX_FREEZES = 2;
const WEEK_SCORE = 1_000_000; // weekScore = week number * WEEK_SCORE + XP earned that week, so one sorted field is enough
const MAX_XP_STEP = 3000;     // most XP the public profile may rise per upload, same number as in firestore.rules

const Progress = (() => {
    const DAY = 864e5;
    const dayNumber = text => Math.round(Date.parse(`${text}T00:00:00Z`) / DAY);
    const dayText = n => new Date(n * DAY).toISOString().slice(0, 10);

    /** Weeks since 1970, starting on Monday (UTC), the same for every player. */
    const weekOf = (ms = Date.now()) => Math.floor((Math.floor(ms / DAY) + 3) / 7);

    /** Uses freezes for the missed days since the last daily challenge. Returns how many were used. */
    function applyFreezes(s, today) {
        if (!s.streak || !s.lastDailyDate) return 0;
        const last = dayNumber(s.lastDailyDate), missed = dayNumber(today) - last - 1;
        if (missed <= 0 || missed > s.freezes) return 0; // too few freezes cannot save the streak, so none are wasted
        s.freezes -= missed;
        s.lastDailyDate = dayText(last + missed);
        return missed;
    }

    function addWeekXp(s, amount, week = weekOf()) {
        s.weekXp = (s.week === week ? s.weekXp : 0) + amount;
        s.week = week;
    }

    const xpBalance = s => Math.max(0, s.xp - s.xpSpent);

    /** Pays for something. Returns false when there is not enough. */
    function pay(s, price, currency) {
        if (currency === 'gems') {
            if (s.gems < price) return false;
            s.gems -= price;
        } else {
            if (xpBalance(s) < price) return false;
            s.xpSpent += price; // the total stays, so buying never costs a level or a place on the leaderboard
        }
        return true;
    }

    const COUNTERS = ['xp', 'xpSpent', 'gems', 'freezes'];
    const LISTS = ['completedLessons', 'bossCleared', 'mistakes', 'owned'];
    const CHOICES = ['name', 'equipped', 'layout', 'hiddenBlocks'];
    const SYNCED = [...COUNTERS, ...LISTS, ...CHOICES, 'streak', 'lastDailyDate', 'week', 'weekXp', 'blitzHighScore'];

    /**
     * Combines this device with the cloud. base is what both agreed on last time, or null on the first sign-in.
     * Changes made here since then are added on top of the cloud, so nothing earned on either device is lost.
     */
    function merge(base, local, cloud) {
        const out = { ...cloud };
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        COUNTERS.forEach(k => {
            out[k] = base ? Math.max(0, (cloud[k] || 0) + (local[k] || 0) - (base[k] || 0)) : Math.max(cloud[k] || 0, local[k] || 0);
        });
        out.freezes = Math.min(MAX_FREEZES, out.freezes);
        LISTS.forEach(k => {
            const before = base?.[k] || [], here = local[k] || [], there = cloud[k] || [];
            const added = here.filter(x => !before.includes(x) && !there.includes(x)), removed = before.filter(x => !here.includes(x));
            out[k] = [...there.filter(x => !removed.includes(x)), ...added];
        });
        CHOICES.forEach(k => {
            const changedHere = base ? !same(local[k], base[k]) : (cloud[k] === undefined || cloud[k] === '');
            if (changedHere) out[k] = local[k];
        });
        // The streak belongs to whoever did the latest daily challenge
        const cloudDay = cloud.lastDailyDate || '', localDay = local.lastDailyDate || '';
        const wasReset = base && base.lastDailyDate && !local.lastDailyDate;
        if (wasReset || localDay > cloudDay || (localDay === cloudDay && (local.streak || 0) > (cloud.streak || 0))) {
            out.streak = local.streak;
            out.lastDailyDate = local.lastDailyDate;
        }
        const week = Math.max(cloud.week || 0, local.week || 0), inWeek = s => (s?.week === week ? s.weekXp || 0 : 0);
        out.week = week;
        out.weekXp = base ? Math.max(0, inWeek(cloud) + inWeek(local) - inWeek(base)) : Math.max(inWeek(cloud), inWeek(local));
        out.blitzHighScore = base && (local.blitzHighScore || 0) < (base.blitzHighScore || 0) ? local.blitzHighScore // reset here
            : Math.max(cloud.blitzHighScore || 0, local.blitzHighScore || 0);
        return pick(out);
    }

    /** Only what belongs in the cloud: no bug reports, no keyboard setting. */
    const pick = s => Object.fromEntries(SYNCED.filter(k => s[k] !== undefined).map(k => [k, s[k]]));

    /** The public part of a profile, as stored for the leaderboard. */
    function publicProfile(s) {
        return {
            name: s.name, xp: s.xp, weekScore: s.week * WEEK_SCORE + Math.min(s.weekXp, s.xp, WEEK_SCORE - 1),
            streak: s.streak, lastDailyDate: s.lastDailyDate || '', lessons: s.completedLessons, bosses: s.bossCleared,
            blitz: s.blitzHighScore, equipped: s.equipped, layout: s.layout, hidden: s.hiddenBlocks
        };
    }

    /** Keeps an upload inside the limits of firestore.rules. The rest follows with the next uploads. */
    function limitUpload(next, before) {
        const start = before?.xp ?? 0, xp = Math.min(next.xp, start + (before ? MAX_XP_STEP : MAX_XP_STEP * 10));
        const week = Math.floor(next.weekScore / WEEK_SCORE), wanted = next.weekScore % WEEK_SCORE;
        const beforeWeek = before && Math.floor(before.weekScore / WEEK_SCORE) === week ? before.weekScore % WEEK_SCORE : 0;
        const room = before ? beforeWeek + Math.max(0, xp - start) : xp;
        return { ...next, xp, weekScore: week * WEEK_SCORE + Math.min(wanted, room, xp) };
    }

    return { dayNumber, dayText, weekOf, applyFreezes, addWeekXp, xpBalance, pay, merge, pick, publicProfile, limitUpload };
})();
