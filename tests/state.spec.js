import { test, expect, getState, play } from './app.js';
import { readFileSync } from 'node:fs';

const importFile = (page, text) => page.setInputFiles('#import-file-input', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });

test('reset clears progress for good and keeps settings and reports', async ({ openApp }) => {
    const page = await openApp({ state: { osKeymap: 'mac', bugReports: [{ desc: 'keep me' }] } });
    await page.click('#continue-btn');
    await play(page);
    await page.keyboard.press('Escape');
    await page.click('#btn-settings');
    await page.click('#settings-modal button:has-text("Reset")');
    await page.click('#msg-confirm-btn');
    await expect(page.locator('#tree-progress-text')).toHaveText('0 / 18');
    await page.reload();
    expect(await getState(page)).toMatchObject({ xp: 0, gems: 50, completedLessons: [], mistakes: [], osKeymap: 'mac', bugReports: [{ desc: 'keep me' }] });
});

for (const bad of ['{"completedLessons":null}', 'not json', '[]', 'null', '{"xp":"9","completedLessons":[]}']) {
    test(`import rejects ${bad}`, async ({ openApp }) => {
        const page = await openApp({ state: { xp: 40, completedLessons: ['m1_l1'] } });
        const before = await getState(page);
        await importFile(page, bad);
        await expect(page.locator('#msg-title')).toHaveText('Import failed');
        expect(await getState(page)).toEqual(before);
    });
}

test('an exported backup can be imported again', async ({ openApp }) => {
    const page = await openApp({ state: { xp: 40, completedLessons: ['m1_l1'], streak: 2 } });
    const before = await getState(page);
    await page.click('#btn-settings');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#settings-modal button:has-text("Export")')]);
    const backup = readFileSync(await download.path(), 'utf8');
    await page.evaluate(() => { state = createDefaultState(); saveState(); });
    await importFile(page, backup);
    await expect(page.locator('#msg-title')).toHaveText('Import complete!');
    expect(await getState(page)).toEqual(before);
});

test('a damaged save does not break the app', async ({ openApp }) => {
    const page = await openApp({ state: '{"completedLessons":null,"bugReports":"x","mistakes":[null,5]}' });
    await expect(page.locator('#skill-tree-container > div')).toHaveCount(6);
});

test('mistakes saved by older versions still work', async ({ openApp }) => {
    const old = { type: 'shortcut', prompt: { ro: 'x', en: 'Grab (Move) the selected object:' }, answer: 'G', choices: ['G'] };
    const page = await openApp({ state: { mistakes: [old, { prompt: { en: '<img src=x>' }, answer: 'Q' }] } });
    expect((await getState(page)).mistakes).toEqual(['Grab (Move) the selected object:|G']);
});

test('bug reports are shown as text, never as HTML', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => openBugModal());
    await page.fill('#bug-desc', '<img src=x onerror="window.pwned=1">');
    await page.click('#bug-modal button:has-text("Save report")');
    await expect(page.locator('#bug-inbox')).toContainText('<img');
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
});

test('works when the browser blocks storage', async ({ page }) => {
    await page.route(/^https?:/, r => r.abort());
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('file://' + process.cwd() + '/dist/index.html');
    await page.click('#lang-modal button:has-text("Deutsch")');
    await expect(page.locator('#continue-label')).toHaveText('Starten: Orbit, Pan & Zoom');
    expect(errors).toEqual([]);
});
