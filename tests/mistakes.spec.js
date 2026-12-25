import { test, expect, answerRight, answerWrong, currentAnswers, getState, next, play, startLesson, toKeyPress } from './app.js';

test('a wrong answer shows the right one, is saved and cannot be retried', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm2_l1');
    await answerWrong(page);

    await expect(page.locator('#lesson-feedback')).toContainText('Correct answer: G');
    await expect(page.locator('#lesson-feedback')).toContainText('Saved to Review Mistakes');
    await expect(page.locator('#lesson-body .answer-right')).toHaveText('G');
    await expect(page.locator('#lesson-body .answer-wrong')).toHaveCount(1);
    for (const button of await page.locator('#lesson-body button').all()) await expect(button).toBeDisabled();

    // The right key no longer counts for this question
    await page.keyboard.press('g');
    await expect(page.locator('#lesson-step-counter')).toHaveText('1 / 3');
    expect((await getState(page)).mistakes).toHaveLength(1);

    await page.keyboard.press('Enter');
    await expect(page.locator('#lesson-step-counter')).toHaveText('2 / 3');
});

test('missed questions pay nothing in the lesson, but the lesson still completes', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm1_l2'); // 30 XP, 3 questions
    await play(page, [true, false, true]);
    await expect(page.locator('#msg-text')).toHaveText('2 of 3 correct. You earned +20 XP. Saved to Review Mistakes: 1. Fix them for +25 XP each.');
    const state = await getState(page);
    expect(state.xp).toBe(20);
    expect(state.completedLessons).toEqual(['m1_l2']);
    expect(state.mistakes).toHaveLength(1);
});

test('a wrong key in a workflow ends it and reveals the order', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm3_l2');
    await answerRight(page); await next(page);
    await answerRight(page); await next(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('e');
    await expect(page.locator('#lesson-feedback')).toContainText('Correct answer: Tab → 3 → I → E');
    await expect(page.locator('#lesson-workflow-pills')).toContainText('4. E');
    expect((await getState(page)).mistakes).toHaveLength(1);
});

test('a fixed mistake pays more than any lesson question', async ({ openApp }) => {
    const page = await openApp();
    const { reward, best } = await page.evaluate(() => ({
        reward: XP_PER_FIXED_MISTAKE,
        best: Math.max(...ALL_LESSONS.map(l => l.xp / l.steps.length), 50 / 5, 60 / 5, 25 / 4)
    }));
    expect(reward).toBeGreaterThan(best);
});

test('review pays per fixed mistake and keeps the ones missed again', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm2_l1');
    await play(page, [false, false, false]);
    expect((await getState(page)).xp).toBe(0);

    await page.click('#msg-action-btn'); // "Review now"
    await expect(page.locator('#lesson-modal-title')).toHaveText('Review Mistakes');
    await expect(page.locator('#lesson-xp-badge')).toHaveText('3 × 25 XP');

    await answerRight(page);
    await expect(page.locator('#lesson-feedback')).toContainText('Mistake fixed! +25 XP');
    await expect(page.locator('#stat-xp')).toHaveText('25');
    await next(page);
    await answerWrong(page);
    await expect(page.locator('#lesson-feedback')).toContainText('It stays in Review Mistakes');
    await next(page);
    await answerRight(page);
    await next(page);

    await expect(page.locator('#msg-text')).toHaveText('Mistakes fixed: 2 of 3. You earned +50 XP. Still to review: 1.');
    const state = await getState(page);
    expect(state.xp).toBe(50);
    expect(state.mistakes).toHaveLength(1);
});

test('leaving the review early keeps the XP already earned', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm2_l1');
    await play(page, [false, false, true]);
    await page.click('#msg-action-btn');
    const { answers } = await currentAnswers(page);
    await page.keyboard.press(toKeyPress(answers[0]));
    await page.keyboard.press('Escape');
    await page.reload();
    const state = await getState(page);
    expect(state.xp).toBe(10 + 25);
    expect(state.mistakes).toHaveLength(1);
    await expect(page.locator('#mistakes-count-text')).toHaveText('1 to review • +25 XP each');
});

test('no mistake is dropped, and long lists are reviewed 10 at a time', async ({ openApp }) => {
    const page = await openApp();
    const total = await page.evaluate(() => { [...STEPS_BY_KEY.values()].forEach(recordMistake); return STEPS_BY_KEY.size; });
    expect(total).toBeGreaterThan(20);
    expect((await getState(page)).mistakes).toHaveLength(total);
    await page.click('#btn-mistakes-start');
    await expect(page.locator('#lesson-step-counter')).toHaveText('1 / 10');
});

test('the same mistake is only listed once', async ({ openApp }) => {
    const page = await openApp();
    for (let i = 0; i < 2; i++) {
        await startLesson(page, 'm2_l1');
        await play(page, [false, true, true]);
        await page.keyboard.press('Escape');
    }
    expect((await getState(page)).mistakes).toHaveLength(1);
});
