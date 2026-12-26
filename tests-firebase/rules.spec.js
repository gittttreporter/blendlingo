import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore';

const { Progress, WEEK_SCORE } = new Function(`${readFileSync('src/profile/progress.js', 'utf8')}; return { Progress, WEEK_SCORE };`)();
const week = Progress.weekOf();
const profile = (o = {}) => ({ name: 'Ana_3D', xp: 500, weekScore: week * WEEK_SCORE + 40, streak: 3, lastDailyDate: '2026-12-26', lessons: ['m1_l1'], bosses: [], blitz: 20, equipped: { frame: 'frame_gold' }, layout: ['stats'], hidden: [], updated: serverTimestamp(), ...o });

let env, ana, ben, guest;
test.beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: 'demo-blendlingo', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
    [ana, ben, guest] = [env.authenticatedContext('ana').firestore(), env.authenticatedContext('ben').firestore(), env.unauthenticatedContext().firestore()];
});
test.beforeEach(() => env.clearFirestore());
test.afterAll(() => env.cleanup());

/** Writes without rules, as if it happened some seconds ago. */
const earlier = (path, data, seconds = 60) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), { ...data, updated: Timestamp.fromMillis(Date.now() - seconds * 1000) }));

test('private progress: only the owner', async () => {
    const save = { data: '{}', updated: serverTimestamp() };
    await assertSucceeds(setDoc(doc(ana, 'saves/ana'), save));
    await assertSucceeds(getDoc(doc(ana, 'saves/ana')));
    for (const db of [ben, guest]) {
        await assertFails(getDoc(doc(db, 'saves/ana')));
        await assertFails(setDoc(doc(db, 'saves/ana'), save));
        await assertFails(deleteDoc(doc(db, 'saves/ana')));
    }
    await assertFails(getDocs(query(collection(ana, 'saves'), limit(5))));
    await assertSucceeds(deleteDoc(doc(ana, 'saves/ana')));
});

test('private progress: nothing else and nothing huge', async () => {
    for (const bad of [{ data: 5 }, { data: 'x'.repeat(60001) }, { data: '{}', extra: 1 }, { data: '{}', updated: Timestamp.fromMillis(0) }]) {
        await assertFails(setDoc(doc(ana, 'saves/ana'), { updated: serverTimestamp(), ...bad }));
    }
});

test('profiles: everybody reads, only the owner writes', async () => {
    await assertSucceeds(setDoc(doc(ana, 'profiles/ana'), profile()));
    await assertSucceeds(getDoc(doc(guest, 'profiles/ana')));
    await assertFails(setDoc(doc(ben, 'profiles/ana'), profile()));
    await assertFails(setDoc(doc(guest, 'profiles/new'), profile()));
    await assertFails(deleteDoc(doc(ben, 'profiles/ana')));
    await assertSucceeds(deleteDoc(doc(ana, 'profiles/ana')));
});

test('leaderboard queries work for guests, but only 50 at a time', async () => {
    await earlier('profiles/ana', profile());
    await earlier('profiles/ben', profile({ xp: 900, weekScore: (week - 1) * WEEK_SCORE + 900 }));
    const all = collection(guest, 'profiles');
    const top = await assertSucceeds(getDocs(query(all, where('xp', '>', 0), orderBy('xp', 'desc'), limit(50))));
    expect(top.docs.map(d => d.id)).toEqual(['ben', 'ana']);
    const thisWeek = await assertSucceeds(getDocs(query(all, where('weekScore', '>', week * WEEK_SCORE), orderBy('weekScore', 'desc'), limit(50))));
    expect(thisWeek.docs.map(d => d.id)).toEqual(['ana']);
    await assertFails(getDocs(query(all, orderBy('xp', 'desc'), limit(51))));
    await assertFails(getDocs(all));
});

test('names: letters of any language, no HTML, 3 to 20 characters', async () => {
    for (const [i, name] of ['Ștefan 3D', 'Zoë_1', '小明明', 'a.b-c', 'x'.repeat(20)].entries()) {
        await assertSucceeds(setDoc(doc(env.authenticatedContext(`u${i}`).firestore(), `profiles/u${i}`), profile({ name })));
    }
    for (const name of ['ab', 'x'.repeat(21), '<b>hi</b>', 'a@b.ro', 'a\nbc', 7]) await assertFails(setDoc(doc(ana, 'profiles/ana'), profile({ name })));
});

test('impossible values are refused', async () => {
    for (const bad of [{ xp: -1 }, { xp: 1.5 }, { xp: '500' }, { xp: 30001 }, { weekScore: week * WEEK_SCORE + 501 }, { weekScore: (week + 1) * WEEK_SCORE }, { streak: -1 }, { lessons: 'all' }, { equipped: [] },
        { lastDailyDate: 'x'.repeat(11) }, { layout: Array(51).fill('a') }, { extra: 1 }, { updated: Timestamp.now() }]) {
        await assertFails(setDoc(doc(ana, 'profiles/ana'), profile(bad)));
    }
    const { name, ...nameless } = profile();
    await assertFails(setDoc(doc(ana, 'profiles/ana'), nameless));
});

test('cheating is slowed down: small steps, not too often', async () => {
    const ref = doc(ana, 'profiles/ana'), before = profile({ xp: 500, weekScore: week * WEEK_SCORE + 100 });
    const upd = async (o, seconds = 60) => { await earlier('profiles/ana', before, seconds); return setDoc(ref, profile(o)); };
    await assertSucceeds(upd({ xp: 3500, weekScore: week * WEEK_SCORE + 3100 }));
    await assertFails(upd({ xp: 3501, weekScore: week * WEEK_SCORE + 100 }));
    await assertFails(upd({ xp: 600, weekScore: week * WEEK_SCORE + 201 })); // more for the week than in total
    await assertFails(upd({ xp: 510, weekScore: week * WEEK_SCORE + 110 }, 3)); // too soon
    await assertSucceeds(upd({ xp: 510, weekScore: week * WEEK_SCORE + 110 }, 11));
    await assertSucceeds(upd({ xp: 0, weekScore: week * WEEK_SCORE })); // reset
});

test('a new week starts at zero', async () => {
    const ref = doc(ana, 'profiles/ana');
    await earlier('profiles/ana', profile({ xp: 500, weekScore: (week - 1) * WEEK_SCORE + 400 }));
    await assertFails(setDoc(ref, profile({ xp: 520, weekScore: week * WEEK_SCORE + 400 })));
    await assertSucceeds(setDoc(ref, profile({ xp: 520, weekScore: week * WEEK_SCORE + 20 })));
});

test('whatever the app would send is accepted', async () => {
    const random = n => Math.floor(Math.random() * n);
    for (let i = 0; i < 40; i++) {
        const old = profile({ xp: random(6000) });
        old.weekScore = (week - random(2)) * WEEK_SCORE + random(old.xp + 1);
        await earlier('profiles/ana', old);
        const xp = random(12000), state = { name: 'Ana', xp, week, weekXp: random(xp + 1), streak: 2, lastDailyDate: null, completedLessons: [], bossCleared: [], blitzHighScore: 0, equipped: {}, layout: [], hiddenBlocks: [] };
        await assertSucceeds(setDoc(doc(ana, 'profiles/ana'), { ...Progress.limitUpload(Progress.publicProfile(state), old), updated: serverTimestamp() }));
    }
});

test('everything else is closed', async () => {
    await assertFails(getDoc(doc(ana, 'other/x')));
    await assertFails(setDoc(doc(ana, 'other/ana'), { a: 1 }));
});
