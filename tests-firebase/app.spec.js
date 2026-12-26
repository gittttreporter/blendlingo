// The built app with the real Firebase SDK, signed in with test accounts of the Auth emulator.
import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { appPage } from '../tests/fake-firebase.js';

const CONFIG = { apiKey: 'demo', authDomain: 'localhost', projectId: 'demo-blendlingo', appId: 'demo', emulators: { auth: 'http://127.0.0.1:9099', firestore: ['127.0.0.1', 8080] } };
const test = base.extend({
    device: async ({ browser }, use) => {
        const server = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(appPage(CONFIG)); });
        await new Promise(done => server.listen(0, '127.0.0.1', done));
        const problems = [], contexts = [];
        await use(async (state = null) => {
            const context = await browser.newContext({ reducedMotion: 'reduce' });
            contexts.push(context);
            await context.route(/^https:/, route => {
                const url = route.request().url(), headers = { 'access-control-allow-origin': '*' };
                return url.startsWith('https://www.gstatic.com/firebasejs/13.5.1/')
                    ? route.fulfill({ contentType: 'text/javascript', headers, body: readFileSync(`node_modules/firebase/${url.split('/').pop()}`) })
                    : route.fulfill({ contentType: 'text/css', headers, body: '' });
            });
            const page = await context.newPage();
            page.on('pageerror', e => problems.push(e.message));
            await page.addInitScript(s => { if (localStorage.seeded) return; localStorage.seeded = '1'; localStorage.blendlingo_lang_v1 = 'en'; if (s) localStorage.blendlingo_state_v1 = JSON.stringify(s); }, state);
            await page.goto(`http://127.0.0.1:${server.address().port}/`);
            return page;
        });
        await Promise.all(contexts.map(c => c.close()));
        server.close();
        expect(problems).toEqual([]);
    }
});
test.beforeEach(async ({ request }) => {
    await request.delete('http://127.0.0.1:8080/emulator/v1/projects/demo-blendlingo/databases/(default)/documents');
    await request.delete('http://127.0.0.1:9099/emulator/v1/projects/demo-blendlingo/accounts', { headers: { authorization: 'Bearer owner' } });
});

const signIn = async (page, who) => {
    await page.evaluate(async name => {
        switchTab('profile');
        await Cloud.load();
        const { auth, session } = Cloud.sdk;
        const token = JSON.stringify({ sub: name, email: `${name}@example.com`, email_verified: true });
        await Cloud.signedIn(await auth.signInWithCredential(session, auth.GoogleAuthProvider.credential(token)));
    }, who);
    await expect(page.locator('#cl-status')).toHaveText('Progress saved to your account.');
};
const read = async (request, path) => (await request.get(`http://127.0.0.1:8080/v1/projects/demo-blendlingo/databases/(default)/documents/${path}`, { headers: { authorization: 'Bearer owner' } })).json();
const documents = async (request, col) => (await read(request, col)).documents || [];

test('sign in, sync two devices, leaderboard, delete the account', async ({ device, request }) => {
    const phone = await device({ xp: 260, completedLessons: ['m1_l1'], weekXp: 60, week: Math.floor((Math.floor(Date.now() / 864e5) + 3) / 7) });
    await signIn(phone, 'ana');
    await expect.poll(async () => (await documents(request, 'profiles')).length).toBe(1);

    const pc = await device();
    await signIn(pc, 'ana');
    expect(await pc.evaluate(() => [state.xp, state.completedLessons.join()])).toEqual([260, 'm1_l1']);
    await Promise.all([phone, pc].map((p, i) => p.evaluate(n => { addXP(n); return Cloud.sync(); }, 10 + i * 10))); // both at the same moment
    await phone.evaluate(() => Cloud.sync());
    await pc.evaluate(() => Cloud.sync());
    expect(await phone.evaluate(() => state.xp)).toBe(290);
    expect(await pc.evaluate(() => state.xp)).toBe(290);

    const guest = await device();
    await guest.evaluate(() => { switchTab('profile'); openProfileView('top'); });
    await expect(guest.locator('#tab-profile ol li')).toHaveCount(1);
    await expect(guest.locator('#tab-profile ol li')).toContainText('60 XP');
    await guest.click('#lb-all');
    await expect(guest.locator('#tab-profile ol li')).toContainText('260 XP');

    await pc.reload(); // still signed in
    await expect.poll(() => pc.evaluate(() => Cloud.status)).toBe('saved');
    await pc.evaluate(() => switchTab('profile'));
    await pc.click('#cl-delete');
    await pc.click('#msg-confirm-btn');
    await expect(pc.locator('#msg-text')).toHaveText('Your account was deleted.');
    expect(await documents(request, 'profiles')).toEqual([]);
    expect(await documents(request, 'saves')).toEqual([]);
});

test('the public profile follows after the waiting time of the rules', async ({ device, request }) => {
    const page = await device({ xp: 100 });
    await signIn(page, 'ben');
    await page.evaluate(() => addXP(35));
    await expect.poll(async () => (await documents(request, 'profiles'))[0]?.fields.xp.integerValue, { timeout: 25_000 }).toBe('135');
});
