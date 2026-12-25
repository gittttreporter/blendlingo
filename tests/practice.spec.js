import { test, expect, getState, next, perform, startLesson, taskSolution } from './app.js';

const goalsDone = page => page.locator('#task-goals li:has-text("✓")').count();

test('goals are ticked off one by one, then the task counts as correct', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm3_p');
    await expect(page.locator('#lesson-prompt')).toHaveText('Turn the cube into a tower.');
    await expect(page.locator('#lesson-vp-wrap')).toBeHidden();
    await perform(page, ['Tab']);
    expect(await goalsDone(page)).toBe(1);
    await perform(page, ['3', { pick: [0, 0, 1] }]);
    expect(await goalsDone(page)).toBe(2);
    await expect(page.locator('#lesson-next-btn')).toBeDisabled();
    await perform(page, ['E', '1', 'Enter']);
    expect(await goalsDone(page)).toBe(3);
    await expect(page.locator('#lesson-feedback')).toContainText('you did it in 3D');
    await page.keyboard.press('Enter');
    await expect(page.locator('#lesson-step-counter')).toHaveText('2 / 4');
});

test('the result counts, not the keys: moving with the mouse works too', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm2_p');
    const spot = p => page.evaluate(q => { taskEditor.updateCamera(); return taskEditor.project(q); }, p);
    const box = await page.locator('#lesson-editor .ed-gl').boundingBox();
    const [x0, y0] = await spot([0, 0, 0]), [x1, y1] = await spot([3, 0, 0]);
    await page.mouse.move(box.x + x0, box.y + y0);
    await perform(page, ['G', 'X']);
    await page.mouse.move(box.x + x1, box.y + y1, { steps: 5 });
    await page.mouse.click(box.x + x1, box.y + y1);
    await expect(page.locator('#lesson-feedback')).toContainText('you did it in 3D');
});

test('wrong tries are free: undo, start over and Esc never end the task', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm2_p');
    await perform(page, ['G', 'Y', '5', 'Enter', 'Ctrl+Z', 'G', 'X', '1']);
    await page.keyboard.press('Escape'); // cancels the tool
    await page.keyboard.press('Escape'); // must not close the lesson
    await expect(page.locator('#lesson-modal')).toBeVisible();
    await perform(page, ['G', 'X', '1', 'Enter']);
    await page.click('#task-restart-btn');
    expect(await page.evaluate(() => taskEditor.active.loc)).toEqual([0, 0, 0]);
    expect((await getState(page)).mistakes).toEqual([]);
    await perform(page, await taskSolution(page));
    await expect(page.locator('#lesson-next-btn')).toBeEnabled();
});

test('the navigation lesson can be done with only the left mouse button', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm1_p');
    const drag = async (selector, dx, dy) => {
        const box = await page.locator(`#lesson-editor ${selector}`).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 5 });
        await page.mouse.up();
    };
    await drag('.ed-gl', 120, 20);
    expect(await goalsDone(page)).toBe(1);
    await page.click('#task-hint-btn');
    await expect(page.locator('#task-hint')).toContainText('drag the hand icon');
    await page.click('[data-nav="pan"]');
    await expect(page.locator('.ed-status')).toHaveText('Hold the button and drag.');
    expect(await goalsDone(page)).toBe(1);
    const target = await page.evaluate(() => taskEditor.view.target);
    await drag('[data-nav="pan"]', -80, 20);
    expect(await goalsDone(page)).toBe(2);
    expect(await page.evaluate(() => taskEditor.view.target)).not.toEqual(target);
    const dist = await page.evaluate(() => taskEditor.view.dist);
    await drag('[data-nav="zoom"]', 0, -60);
    expect(await page.evaluate(() => taskEditor.view.dist)).toBeLessThan(dist * 0.7);
    await expect(page.locator('#lesson-feedback')).toContainText('you did it in 3D');
});

test('hint shows the keys for the current goal', async ({ openApp }) => {
    const page = await openApp();
    await startLesson(page, 'm2_p');
    await expect(page.locator('#task-hint')).toHaveCount(0);
    await page.click('#task-hint-btn');
    await expect(page.locator('#task-hint')).toHaveText('G → X → 3 → Enter');
    expect((await getState(page)).mistakes).toEqual([]);
});

test('Show solution counts as a mistake, plays the solution, and fixing it later pays 25 XP', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => launchLessonSession({ ...PRACTICE_LESSONS.m2, steps: PRACTICE_LESSONS.m2.steps.slice(0, 1) }));
    await page.click('#task-solution-btn');
    await expect(page.locator('#lesson-feedback')).toContainText('Solution: G → X → 3 → Enter');
    await expect(page.locator('#lesson-feedback')).toContainText('Saved to Review Mistakes');
    await expect.poll(() => page.evaluate(() => taskEditor.onGhost(0)), { timeout: 8000 }).toBe(true);
    await next(page);
    await expect(page.locator('#msg-text')).toContainText('0 of 1 correct. You earned +0 XP.');
    await page.click('#msg-action-btn');
    await perform(page, await taskSolution(page));
    await expect(page.locator('#lesson-feedback')).toContainText('Mistake fixed! +25 XP');
    expect(await getState(page)).toMatchObject({ xp: 25, mistakes: [] });
});

test('every solution also works as the automatic demo', async ({ openApp }) => {
    test.setTimeout(120_000);
    const page = await openApp();
    const failed = await page.evaluate(async () => {
        const bad = [];
        for (const lesson of Object.values(PRACTICE_LESSONS)) for (const [i, step] of lesson.steps.entries()) {
            launchLessonSession({ ...lesson, steps: [step] });
            let goal = 0;
            const ed = taskEditor;
            ed.onChange = e => { while (goal < step.goals.length && step.goals[goal].done(e)) goal++; };
            await ed.play(step.goals.flatMap(g => g.do), 15);
            if (goal < step.goals.length) bad.push(`${lesson.id} #${i + 1}: goal ${goal + 1}`);
            closeLessonModal();
        }
        return bad;
    });
    expect(failed).toEqual([]);
});

for (const [width, height] of [[1366, 625], [1920, 950], [390, 780], [360, 640]]) {
    test(`all objects and green targets are in view at the start (${width}x${height})`, async ({ openApp, page }) => {
        await page.setViewportSize({ width, height });
        await openApp();
        const hidden = await page.evaluate(() => Object.values(PRACTICE_LESSONS).flatMap(lesson => lesson.steps.filter(step => {
            launchLessonSession({ ...lesson, steps: [step] });
            const ed = taskEditor, { w, h } = ed.updateCamera();
            const cut = [...ed.objects, ...ed.ghosts].flatMap(o => ed.worldVerts(o)).some(p => { const [x, y] = ed.project(p); return x < 0 || x > w || y < 0 || y > h - 28; });
            closeLessonModal();
            return cut;
        }).map(step => step.prompt.en)));
        expect(hidden).toEqual([]);
    });
}

test('no task starts solved', async ({ openApp }) => {
    const page = await openApp();
    const solved = await page.evaluate(() => Object.values(PRACTICE_LESSONS).flatMap(lesson => lesson.steps.filter(step => {
        launchLessonSession({ ...lesson, steps: [step] });
        const done = step.goals[0].done(taskEditor);
        closeLessonModal();
        return done;
    }).map(step => step.prompt.en)));
    expect(solved).toEqual([]);
});

test('every module has a hands-on lesson in all four languages, and long projects stay out of quick sessions', async ({ openApp }) => {
    const page = await openApp();
    const report = await page.evaluate(() => {
        const texts = Object.values(PRACTICE_LESSONS).flatMap(l => [l.title, ...l.steps.flatMap(s => [s.prompt, ...s.goals.map(g => g.text)])]);
        return {
            modules: MODULES.filter(m => m.lessons.some(l => l.id === `${m.id}_p` && l.main)).length,
            missing: texts.filter(x => !['ro', 'en', 'de', 'fr'].every(lang => x[lang])).length,
            long: Array.from({ length: 100 }, () => pickSteps(ALL_LESSONS, 5)).flat().filter(s => s.long).length
        };
    });
    expect(report).toEqual({ modules: 6, missing: 0, long: 0 });
});

test('editors are cleaned up, however many tasks are played', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => { for (let i = 0; i < 30; i++) launchAndClose(); function launchAndClose() { launchLessonSession(PRACTICE_LESSONS.m1); closeLessonModal(); } });
    await startLesson(page, 'm1_p');
    expect(await page.evaluate(() => [document.querySelectorAll('.ed-gl').length, taskEditor.renderer.gl?.isContextLost()])).toEqual([1, false]);
});

test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

    test('every command needed in the lessons has a button or menu entry', async ({ openApp }) => {
        const page = await openApp();
        const missing = await page.evaluate(() => {
            const out = new Set();
            for (const lesson of Object.values(PRACTICE_LESSONS)) for (const step of lesson.steps) {
                launchLessonSession({ ...lesson, steps: [step] });
                const ed = taskEditor, offered = {};
                for (const mode of ['OBJECT', 'EDIT']) {
                    if (ed.mode !== mode) ed.run('toggleMode');
                    offered[mode] = new Set([...ed.host.querySelectorAll('[data-cmd]')].map(b => b.dataset.cmd));
                    for (const menu of ['more', 'shading', 'views']) { ed.run(menu); ed.menuItems().forEach(i => offered[mode].add(i.label)); ed.closeMenu(); }
                }
                const keys = step.goals.flatMap(g => g.do).filter(k => typeof k === 'string' && !/^([-\d.XYZ]|Enter|RMB)$/.test(k));
                for (const key of keys) {
                    const ids = Object.entries(ED_COMMANDS).filter(([, c]) => [c.key, c.key2].flat().includes(key)).map(([id]) => id);
                    if (!ids.some(id => Object.values(offered).some(o => o.has(id) || o.has(ED_COMMANDS[id].name)))) out.add(`${key} (${ids})`);
                }
                closeLessonModal();
            }
            return [...out];
        });
        expect(missing).toEqual([]);
    });

    test('a task can be done with the on-screen buttons only', async ({ openApp }) => {
        const page = await openApp();
        await startLesson(page, 'm3_p');
        const tap = name => page.tap(`#lesson-editor button:has-text("${name}")`);
        await tap('Object Mode');
        await tap('Face');
        const spot = await page.evaluate(() => { taskEditor.updateCamera(); return taskEditor.project([0, 0, 1]); });
        const box = await page.locator('#lesson-editor .ed-gl').boundingBox();
        await page.touchscreen.tap(box.x + spot[0], box.y + spot[1]);
        expect(await goalsDone(page)).toBe(2);
        await tap('Extrude');
        const cdp = await page.context().newCDPSession(page), x = box.x + spot[0], y = box.y + spot[1];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let i = 1; i < 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 12 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await tap('Confirm');
        await expect(page.locator('#lesson-feedback')).toContainText('you did it in 3D');
    });
});
