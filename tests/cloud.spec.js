import { test as base, expect, day, getState, answerRight, next, startLesson } from './app.js';
import { APP, FakeServer } from './fake-firebase.js';

const test = base.extend({
    server: async ({}, use) => { await use(new FakeServer()); },
    /** Opens the app on one more device. Any page error fails the test. */
    device: async ({ browser, server }, use) => {
        const problems = [], pages = [];
        await use(async options => { const p = await server.device(browser, { ...options, problems }); pages.push(p); return p; });
        await Promise.all(pages.map(p => p.context().close()));
        expect(problems).toEqual([]);
    }
});
const openProfile = page => page.evaluate(() => switchTab('profile'));
const signIn = async page => { await openProfile(page); await page.click('#cl-signin'); await expect(page.locator('#cl-status')).toHaveText('Progress saved to your account.'); };
const syncNow = page => page.evaluate(() => Cloud.sync());
const player = (o = {}) => ({ name: 'Mia', xp: 500, weekScore: 0, streak: 3, lastDailyDate: day(), lessons: ['m1_l1'], bosses: [], blitz: 10, equipped: {}, layout: [], hidden: [], ...o });
const weekScore = xp => (Math.floor((Math.floor(Date.now() / 864e5) + 3) / 7)) * 1e6 + xp;

test('Firebase is not loaded on the lesson page for people without an account', async ({ device, server }) => {
    const page = await device();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => !!Cloud.sdk)).toBe(false);
    expect(server.calls).toEqual([]);
});

test('signing in saves the progress and creates a public profile without Google data', async ({ device, server }) => {
    const page = await device({ state: { xp: 240, completedLessons: ['m1_l1'], gems: 70, bugReports: [{ desc: 'secret note' }] } });
    await signIn(page);
    await expect.poll(() => server.get('profiles/ana')?.xp).toBe(240);
    expect(server.save('ana')).toMatchObject({ xp: 240, gems: 70, completedLessons: ['m1_l1'] });
    const everything = JSON.stringify([...server.docs]);
    expect(everything).not.toContain('example.com');
    expect(everything).not.toContain('secret note');
    expect(server.get('profiles/ana').name).toMatch(/^Cube\d{4}$/);
});

test('a second device gets the progress, and both can go on', async ({ device, server }) => {
    const phone = await device({ state: { xp: 100, completedLessons: ['m1_l1'] } });
    await signIn(phone);
    const pc = await device();
    await signIn(pc);
    expect(await getState(pc)).toMatchObject({ xp: 100, completedLessons: ['m1_l1'] });
    // both earn something without knowing about each other
    await phone.evaluate(() => { addXP(30); state.completedLessons.push('m1_l2'); saveState(); });
    await pc.evaluate(() => { addXP(50); state.completedLessons.push('m1_l3'); saveState(); });
    await syncNow(phone); await syncNow(pc); await syncNow(phone);
    for (const page of [phone, pc]) {
        const s = await getState(page);
        expect(s.xp).toBe(180);
        expect([...s.completedLessons].sort()).toEqual(['m1_l1', 'm1_l2', 'm1_l3']);
    }
    expect(server.save('ana').xp).toBe(180);
});

test('a finished lesson is sent by itself, and a reload stays signed in', async ({ device, server }) => {
    const page = await device();
    await signIn(page);
    await startLesson(page, 'm1_l1');
    while (await page.evaluate(() => !!activeLesson)) { await answerRight(page); await next(page); }
    await expect.poll(() => server.save('ana').completedLessons, { timeout: 8000 }).toEqual(['m1_l1']);
    server.docs.set('saves/ana', { data: JSON.stringify({ ...server.save('ana'), xp: 999 }) }); // another device
    await page.reload();
    await expect(page.locator('#stat-xp')).toHaveText('999');
});

test('the automatic nickname stays the same after a reload', async ({ device, server }) => {
    const page = await device({ state: { xp: 100 } });
    await signIn(page);
    const { name } = server.save('ana');
    expect(name).toMatch(/^Cube\d{4}$/);
    for (let i = 0; i < 2; i++) {
        await page.reload();
        await expect.poll(() => page.evaluate(() => Cloud.status)).toBe('saved');
        expect([(await getState(page)).name, server.save('ana').name]).toEqual([name, name]);
    }
    await page.evaluate(() => { localStorage.blendlingo_state_v1 = JSON.stringify({ ...state, name: '' }); }); // left behind by the first version
    await page.reload();
    await expect.poll(() => page.evaluate(() => Cloud.status)).toBe('saved');
    expect(server.save('ana').name).toBe(name);
});

test('what happens while a sync is on its way is not lost', async ({ device }) => {
    const page = await device({ state: { xp: 10 } });
    await signIn(page);
    await page.evaluate(async () => { const s = Cloud.sync(); addXP(5); await s; await Cloud.sync(); });
    expect((await getState(page)).xp).toBe(15);
    expect(await page.evaluate(async () => { await Cloud.sync(); return JSON.parse(localStorage.blendlingo_cloud_v1).base.xp; })).toBe(15);
});

test('without a connection everything keeps working and is sent later', async ({ device, server }) => {
    const page = await device({ state: { xp: 10 } });
    await signIn(page);
    server.offline = true;
    await page.evaluate(() => { addXP(40); return Cloud.sync(); });
    await expect(page.locator('#cl-status')).toContainText('No connection');
    await page.reload(); // Firebase itself cannot be loaded now
    expect((await getState(page)).xp).toBe(50);
    server.offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => server.save('ana').xp).toBe(50);
});

test('two people on one device never get mixed up', async ({ device, server }) => {
    const page = await device({ state: { xp: 300, completedLessons: ['m1_l1'], owned: ['avatar_cone'] } });
    await signIn(page);
    await page.click('#cl-signout');
    await expect(page.locator('#cl-signin')).toBeVisible();
    server.user = { uid: 'ben', email: 'ben@example.com' };
    await signIn(page);
    expect(await getState(page)).toMatchObject({ xp: 0, completedLessons: [], owned: [] });
    expect(server.save('ana').xp).toBe(300);
    expect(server.save('ben').xp).toBe(0);
});

test('signing out and in again does not double anything', async ({ device, server }) => {
    const page = await device({ state: { xp: 300, gems: 80 } });
    await signIn(page);
    await page.click('#cl-signout');
    await expect(page.locator('#cl-signin')).toBeVisible();
    await page.evaluate(() => addXP(20));
    await signIn(page);
    expect(await getState(page)).toMatchObject({ xp: 320, gems: 80 });
    expect(server.save('ana')).toMatchObject({ xp: 320, gems: 80 });
});

test('resetting the progress also resets the account', async ({ device, server }) => {
    const page = await device({ state: { xp: 300, completedLessons: ['m1_l1'], owned: ['avatar_cone'] } });
    await signIn(page);
    await page.evaluate(() => resetProgressConfirm());
    await page.click('#msg-confirm-btn');
    await syncNow(page);
    expect(await getState(page)).toMatchObject({ xp: 0, completedLessons: [], owned: [] });
    expect(server.save('ana')).toMatchObject({ xp: 0, completedLessons: [], owned: [] });
});

test('a freeze is not wasted when another device kept the streak', async ({ device, server }) => {
    const page = await device({ state: { xp: 100 } });
    await signIn(page);
    await page.evaluate(d => { // this device was last used two days ago
        const old = { streak: 4, lastDailyDate: d, freezes: 1 }, link = JSON.parse(localStorage.blendlingo_cloud_v1);
        localStorage.blendlingo_state_v1 = JSON.stringify({ ...JSON.parse(localStorage.blendlingo_state_v1), ...old });
        localStorage.blendlingo_cloud_v1 = JSON.stringify({ ...link, base: { ...link.base, ...old } });
    }, day(-2));
    server.docs.set('saves/ana', { data: JSON.stringify({ ...server.save('ana'), streak: 6, lastDailyDate: day(), freezes: 1 }) });
    await page.reload();
    await expect(page.locator('#stat-streak')).toHaveText('6');
    await page.waitForTimeout(300);
    expect(await getState(page)).toMatchObject({ streak: 6, freezes: 1 });
});

test('deleting the account removes everything online and nothing on the device', async ({ device, server }) => {
    const page = await device({ state: { xp: 300 } });
    await signIn(page);
    await expect.poll(() => server.docs.size).toBe(2);
    await page.click('#cl-delete');
    await page.click('#msg-confirm-btn');
    await expect(page.locator('#msg-text')).toHaveText('Your account was deleted.');
    expect(server.calls.slice(-2)).toEqual(['deleteAll', 'deleteUser']); // data goes first, while it is still allowed
    await page.evaluate(() => { addXP(10); return Cloud.sync(); });
    expect(server.docs.size).toBe(0);
    expect((await getState(page)).xp).toBe(310);
});

test('deleting after an old sign-in goes through Google and asks once more', async ({ device, server }) => {
    const page = await device({ state: { xp: 300 } });
    await signIn(page);
    await expect.poll(() => server.docs.size).toBe(2);
    await page.evaluate(() => { localStorage.oldSignIn = '1'; });
    await page.reload();
    await openProfile(page);
    await page.click('#cl-delete');
    await page.click('#msg-confirm-btn');
    await page.waitForURL(APP);
    await expect.poll(() => server.calls.includes('reauth')).toBe(true);
    expect(server.asked.login_hint).toBe('ana@example.com');
    await expect(page.locator('#msg-confirm-btn')).toBeVisible();
    expect(server.docs.size).toBe(2); // nothing is gone before the second yes
    await page.click('#msg-confirm-btn');
    await expect(page.locator('#msg-text')).toHaveText('Your account was deleted.');
    expect(server.docs.size).toBe(0);
});

test('signing in never needs a second window', async ({ device, server }) => {
    const page = await device({ state: { xp: 40 } });
    await page.evaluate(() => { window.open = () => { throw new Error('pop-up'); }; });
    await signIn(page);
    expect(page.context().pages().length).toBe(1);
    expect(page.url()).toBe(APP); // the token is gone from the address
    expect(await page.evaluate(() => localStorage.blendlingo_signin_v1)).toBe('');
    expect(server.asked).toMatchObject({ client_id: 'fake-client', redirect_uri: APP, response_type: 'id_token', prompt: 'select_account', hl: 'en' });
    await expect(page.locator('#nav-profile')).toHaveAttribute('aria-current', 'page');
});

test('sign-in problems are explained, pressing Cancel at Google is not one', async ({ device, server }) => {
    const page = await device();
    for (const [code, text] of [['auth/network-request-failed', 'internet connection'], ['auth/unauthorized-domain', 'unauthorized-domain']]) {
        server.signInError = code;
        await openProfile(page);
        await page.click('#cl-signin');
        await expect(page.locator('#msg-text')).toContainText(text);
        await page.click('#msg-actions button');
        await expect(page.locator('#cl-signin')).toBeVisible();
    }
    Object.assign(server, { signInError: null, cancel: true });
    await page.click('#cl-signin');
    await page.waitForURL(APP);
    await expect(page.locator('#cl-signin')).toBeVisible();
    await expect(page.locator('#msg-modal')).toBeHidden();
    server.cancel = false;
    await signIn(page);
});

test('an answer this device did not ask for is refused', async ({ device, server }) => {
    const page = await device();
    for (const changes of [{ answer: { state: 'other' } }, { claims: { nonce: 'other' } }, { answer: { id_token: 'damaged' } }]) {
        server.googleChanges = changes;
        await openProfile(page);
        await page.click('#cl-signin');
        await expect(page.locator('#msg-text')).toContainText('expired');
        await page.click('#msg-actions button');
    }
    await page.goto(`${APP}empty`);
    await page.goto(`${APP}#state=1&id_token=a.b.c`); // a link somebody sent
    await expect(page.locator('#msg-text')).toContainText('expired');
    expect(page.url()).not.toContain('id_token');
    expect(server.calls).not.toContain('signIn');
});

test('a refused public profile does not stop the progress from being saved', async ({ device, server }) => {
    server.refusePublish = true;
    const page = await device({ state: { xp: 77 } });
    await signIn(page);
    expect(server.save('ana').xp).toBe(77);
});

test('leaderboard: order, ties, own place, week and all time', async ({ device, server }) => {
    server.docs.set('profiles/a', player({ name: 'Mia', xp: 900, weekScore: weekScore(20) }));
    server.docs.set('profiles/b', player({ name: 'Leo', xp: 300, weekScore: weekScore(80) }));
    server.docs.set('profiles/c', player({ name: 'Ina', xp: 300, weekScore: weekScore(0) - 1e6 + 90 })); // last week
    const page = await device({ state: { xp: 300 } });
    await signIn(page);
    await page.evaluate(() => { state.name = 'Me'; addXP(50); });
    await page.click('#pf-nav-top');
    const rows = async () => (await page.locator('#tab-profile ol li').allInnerTexts()).map(r => r.replace(/\s+/g, ' ').trim());
    await expect(page.locator('#tab-profile ol li')).toHaveCount(3);
    expect(await rows()).toEqual([expect.stringMatching(/^1 Leo .*80 XP$/), expect.stringMatching(/^2 Me You • .*50 XP$/), expect.stringMatching(/^3 Mia .*20 XP$/)]);
    const avatar = await page.locator('#tab-profile ol li [data-part="avatar"] svg').first().boundingBox();
    expect(Math.min(avatar.width, avatar.height)).toBeGreaterThan(30);
    await page.click('#lb-all');
    await expect(page.locator('#tab-profile ol li')).toHaveCount(4);
    expect(await rows()).toEqual([expect.stringMatching(/^1 Mia .*900 XP$/), expect.stringMatching(/^2 Me .*350 XP$/), expect.stringMatching(/^3 .*300 XP$/), expect.stringMatching(/^3 .*300 XP$/)]);
});

test('everybody can look at the leaderboard and open profiles, with the look of that player', async ({ device, server }) => {
    server.docs.set('profiles/a', player({ equipped: { avatar: 'avatar_robot', frame: 'from_a_newer_version' }, layout: ['badges', 'trophies', 'stats'], hidden: ['mastery'], bosses: ['m1'] }));
    const page = await device();
    await openProfile(page);
    await page.click('#pf-nav-top');
    await page.click('#lb-all');
    await page.click('#tab-profile ol button');
    await expect(page.locator('#tab-profile h1')).toHaveText('Mia');
    expect(await page.evaluate(() => document.querySelector('[data-part="avatar"]').innerHTML === new DOMParser().parseFromString(COSMETICS_BY_ID.get('avatar_robot').svg, 'text/html').body.innerHTML)).toBe(true);
    expect(await page.locator('[data-block]').evaluateAll(els => els.map(e => e.dataset.block))).toEqual(['badges', 'trophies', 'stats', 'streak']);
    await expect(page.locator('#pf-edit')).toHaveCount(0);
});

test('a manipulated profile cannot run code or break the page', async ({ device, server }) => {
    const bad = '<img src=x onerror="window.hacked=1">';
    server.docs.set('profiles/x', player({ name: bad, equipped: { avatar: bad, [bad]: 'x' }, layout: [bad, 5, null], hidden: 'no', lessons: { a: 1 }, bosses: [bad], lastDailyDate: bad, blitz: bad, streak: bad }));
    server.docs.set('profiles/y', player({ name: 'Ok', equipped: null, layout: null, hidden: null, lessons: null, bosses: null, xp: 400.7 }));
    const page = await device();
    await openProfile(page);
    await page.click('#pf-nav-top');
    await page.click('#lb-all');
    await expect(page.locator('#tab-profile ol li')).toHaveCount(2);
    await page.locator('#tab-profile ol button').first().click();
    await expect(page.locator('#tab-profile h1')).toHaveText('?');
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('leaderboard without a connection can be tried again', async ({ device, server }) => {
    const page = await device();
    server.offline = true;
    await openProfile(page);
    await page.click('#pf-nav-top');
    await expect(page.locator('#tab-profile')).toContainText('could not be loaded');
    server.offline = false;
    await page.click('text=Try again');
    await expect(page.locator('#tab-profile')).toContainText('Nobody yet');
});
