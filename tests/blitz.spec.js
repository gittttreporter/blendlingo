import { test, expect, getState, toKeyPress } from './app.js';

const target = (page, key) => page.evaluate(k => { blitzTarget = BLITZ_COMMANDS.find(c => c.key === k); }, key);
const streak = page => page.evaluate(() => blitzStreak);

test('every command keeps the streak, a wrong key resets it', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => { switchTab('blitz'); startBlitz(); });
    const keys = await page.evaluate(() => BLITZ_COMMANDS.map(c => c.key));
    for (const [i, key] of keys.entries()) {
        await target(page, key);
        await page.keyboard.press(toKeyPress(key));
        expect(await streak(page), key).toBe(i + 1);
    }
    await page.keyboard.press('Shift');
    await page.keyboard.press('ArrowDown');
    expect(await streak(page)).toBe(keys.length);

    await target(page, 'G');
    await page.keyboard.press('q');
    expect(await streak(page)).toBe(0);
    await expect(page.locator('#blitz-feedback')).toContainText('Expected: G');
});

test('typing in a dialog pauses the round and does not count', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => { switchTab('blitz'); startBlitz(); blitzStreak = 5; openBugModal(); });
    const before = await page.evaluate(() => blitzTime);
    await page.keyboard.type('grs hello');
    await page.waitForTimeout(1300);
    expect(await page.evaluate(() => [blitzStreak, blitzTime])).toEqual([5, before]);
    await expect(page.locator('#bug-desc')).toHaveValue('grs hello');
});

test('a round without points pays no XP and targets never repeat', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => { startBlitz(); endBlitz(); });
    expect((await getState(page)).xp).toBe(0);
    expect(await page.evaluate(() => Array.from({ length: 300 }, () => {
        const old = blitzTarget;
        pickBlitzCommand();
        return old !== blitzTarget;
    }).every(Boolean))).toBe(true);
});
