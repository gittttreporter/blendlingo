import { test, expect, answerRight, day, getState, lessonIds, play, startLesson } from './app.js';

test('every lesson can be finished by clicking', async ({ openApp }) => {
    test.setTimeout(240_000);
    const page = await openApp();
    for (const id of await lessonIds(page)) {
        await startLesson(page, id);
        await play(page);
        await expect(page.locator('#msg-title'), id).toHaveText('Lesson Complete!');
        await expect(page.locator('#msg-text'), id).toContainText(/earned \+\d+ XP/);
        await expect(page.locator('#lesson-modal')).toBeHidden();
        await page.keyboard.press('Escape');
    }
    await expect(page.locator('#tree-progress-text')).toHaveText('24 / 24');
    await expect(page.locator('#continue-btn')).toBeHidden();
});

test('a perfect lesson pays its full XP and unlocks the next one', async ({ openApp }) => {
    const page = await openApp();
    await page.click('#continue-btn');
    await play(page);
    const state = await getState(page);
    expect(state.xp).toBe(25);
    expect(state.completedLessons).toEqual(['m1_l1']);
    await expect(page.locator('#continue-label')).toHaveText('Continue: Numpad Views 1/3/7/5/0');
});

test('answers are shuffled and workflows do not give away the order', async ({ openApp }) => {
    const page = await openApp();
    const result = await page.evaluate(() => {
        let first = 0, shortcuts = 0, ordered = 0, revealed = 0;
        document.getElementById('lesson-modal').classList.remove('hidden');
        for (let round = 0; round < 20; round++) for (const lesson of ALL_LESSONS) {
            activeLesson = lesson;
            lesson.steps.forEach((step, i) => {
                if (step.type === 'task') return;
                stepIndex = i;
                renderLessonStep();
                if (step.type === 'shortcut') { shortcuts++; if (stepButtons[0] === step.answer) first++; }
                if (step.type === 'workflow') {
                    if (stepButtons.join() === [...new Set(step.sequence)].join()) ordered++;
                    if (!document.getElementById('lesson-workflow-pills').textContent.startsWith('1. ?')) revealed++;
                }
            });
        }
        activeLesson = null;
        return { share: first / shortcuts, ordered, revealed };
    });
    expect(result.share).toBeGreaterThan(0.18);
    expect(result.share).toBeLessThan(0.32);
    expect(result).toMatchObject({ ordered: 0, revealed: 0 });
});

test('mixed sessions never repeat a question', async ({ openApp }) => {
    const page = await openApp();
    expect(await page.evaluate(() => Array.from({ length: 200 }, () => new Set(pickSteps(ALL_LESSONS, 5).map(stepKey)).size)
        .every(size => size === 5))).toBe(true);
});

for (const { last, streak, shown, after } of [
    { last: -1, streak: 7, shown: '7', after: '8' },
    { last: 0, streak: 7, shown: '7', after: '7' },
    { last: -2, streak: 7, shown: '0', after: '1' }
]) {
    test(`daily streak: last played ${-last} day(s) ago goes from ${shown} to ${after}`, async ({ openApp }) => {
        const page = await openApp({ state: { streak, lastDailyDate: day(last) } });
        await expect(page.locator('#stat-streak')).toHaveText(shown);
        await page.click('#btn-daily-start');
        await play(page);
        await expect(page.locator('#stat-streak')).toHaveText(after);
    });
}

test('a boss is cleared with 4 of 5, not with 3 of 5', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => startModuleBoss('m1'));
    await play(page, [true, false, true, false, true]);
    await expect(page.locator('#msg-text')).toContainText('You need 4 of 5');
    expect((await getState(page)).bossCleared).toEqual([]);
    await page.keyboard.press('Escape');

    await page.evaluate(() => startModuleBoss('m1'));
    await play(page, [true, true, false, true, true]);
    expect((await getState(page)).bossCleared).toEqual(['m1']);
});

test('dialogs trap focus, close with Escape and give focus back', async ({ openApp }) => {
    const page = await openApp();
    await page.click('#continue-btn');
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.getElementById('lesson-modal').contains(document.activeElement))).toBe(true);
    await answerRight(page);
    await expect(page.locator('#lesson-next-btn')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#lesson-modal')).toBeHidden();
    await expect(page.locator('#continue-btn')).toBeFocused();
});
