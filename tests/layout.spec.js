import { AxeBuilder } from '@axe-core/playwright';
import { test, expect, day } from './app.js';

const PHONE = { width: 390, height: 780 };

// Each step builds on the previous one
const screens = {
    'lesson tree': () => {},
    'blitz start': () => switchTab('blitz'),
    'blitz running': () => startBlitz(),
    'blitz end': () => endBlitz(),
    'dictionary': () => switchTab('dict'),
    'sandbox': () => switchTab('sandbox'),
    'sandbox, Edit Mode with sidebar': () => { sandboxEditor.run('toggleMode'); sandboxEditor.run('sidebar'); },
    'sandbox menu': () => sandboxEditor.run('more'),
    'sandbox tool running': () => { sandboxEditor.closeMenu(); sandboxEditor.run('grab'); },
    'profile': () => { sandboxEditor.cancel(); switchTab('profile'); },
    'profile editor': () => { state.hiddenBlocks = ['streak']; toggleProfileEditing(); },
    'leaderboard': () => openProfileView('top'),
    'shop': () => { state.xp = 700; openProfileView('shop'); tryOn('frame_wire'); },
    'settings': () => { sandboxEditor.cancel(); openSettings(); },
    'bug report': () => openBugModal(),
    'language': () => { closeBugModal(); openLangModal(); },
    'question': () => { closeDialog('lang-modal'); closeDialog('settings-modal'); switchTab('tree'); launchLessonSession(MODULES[2].lessons[1]); },
    'wrong answer': () => submitAnswer('Tab'),
    'right answer': () => { handleLessonNext(); submitAnswer('I'); },
    'lesson result': () => { handleLessonNext(); ['Tab', '3', 'I', 'E'].forEach(submitAnswer); handleLessonNext(); },
    'hands-on task': () => { closeMsgModal(); launchLessonSession(MODULES[2].lessons.at(-1)); showTaskHint(); },
    'task solution': () => giveUpTask(),
    'confirm': () => { closeLessonModal(); resetProgressConfirm(); }
};

for (const lang of ['ro', 'en', 'de', 'fr']) for (const device of ['desktop', 'phone']) {
    test.describe(`${lang}, ${device}`, () => {
        test.use({ contextOptions: { reducedMotion: 'reduce' }, ...(device === 'phone' ? { viewport: PHONE, hasTouch: true, isMobile: true } : {}) });

        test(`accessibility (${lang}, ${device})`, async ({ openApp }) => {
            test.setTimeout(150_000);
            const page = await openApp({ lang, state: { completedLessons: ['m1_l1', 'm1_l2', 'm1_l3'], bugReports: [{ desc: 'test', cat: 'Bug UI' }] } });
            for (const [name, open] of Object.entries(screens)) {
                await page.evaluate(open);
                await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
                const { violations } = await new AxeBuilder({ page }).options({ preload: false }).analyze();
                expect.soft(violations.map(v => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`), name).toEqual([]);
            }
        });
    });
}

// German has the longest words. Verdana/DejaVu Sans are very wide, like the fallback when web fonts fail to load.
for (const width of [320, 360, 390, 640, 768, 1024, 1280, 1440]) for (const font of ['default', 'wide']) {
    test(`nothing is cut off at ${width}px (${font} font)`, async ({ openApp, page }) => {
        await page.setViewportSize({ width, height: 780 });
        await openApp({ lang: 'de', state: { xp: 12500, streak: 120, lastDailyDate: day(), mistakes: [] } });
        if (font === 'wide') await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
        for (const tab of ['tree', 'blitz', 'dict', 'sandbox', 'profile', 'top', 'shop', 'editor']) {
            await page.evaluate(t => { if (t === 'editor') { switchTab('profile'); toggleProfileEditing(); } else if (['top', 'shop'].includes(t)) openProfileView(t); else switchTab(t); }, tab);
            const clipped = await page.evaluate(() => [...document.querySelectorAll('header *, main *')]
                .filter(el => el.offsetParent && !el.closest('.ed-tools, .scroll-row') && el.getBoundingClientRect().right > innerWidth + 1) // these rows scroll sideways
                .map(el => `${el.tagName} ${el.textContent.trim().slice(0, 40)}`));
            expect(clipped, tab).toEqual([]);
        }
    });
}

// [width, height, phone]
for (const [width, height, isPhone] of [[360, 640, true], [390, 780, true], [768, 1024, true], [1366, 625, false], [1920, 950, false]]) {
    test.describe(`editor at ${width}x${height}`, () => {
        test.use({ viewport: { width, height }, hasTouch: isPhone, isMobile: isPhone });

        test('view and tool buttons fit on the screen, and starting a tool does not move the view', async ({ openApp }) => {
            const page = await openApp({ lang: 'de' });
            const measure = () => page.evaluate(() => {
                const ed = activeEditor(), cover = document.elementFromPoint.bind(document);
                const view = ed.canvas.getBoundingClientRect(), row = ed.toolsEl.getBoundingClientRect();
                const buttons = [...ed.toolsEl.children].map(b => b.getBoundingClientRect());
                return {
                    view: [view.x, view.y, view.width, view.height].map(Math.round), height: view.height,
                    usable: ed.toolsEl.contains(cover(row.x + 20, row.y + 20)) && buttons.every(b => b.bottom <= innerHeight),
                    reachable: Math.max(...buttons.map(b => b.right)) - row.x <= ed.toolsEl.scrollWidth + 1
                };
            });
            for (const open of [() => switchTab('sandbox'), () => launchLessonSession(PRACTICE_LESSONS.m2)]) {
                await page.evaluate(open);
                await page.waitForTimeout(400);
                const idle = await measure();
                expect(idle).toMatchObject({ usable: true, reachable: true });
                expect(idle.height).toBeGreaterThan(230);
                await page.evaluate(() => activeEditor().run('grab'));
                expect(await measure()).toMatchObject({ view: idle.view, usable: true });
                await expect(page.locator('[data-cmd="confirm"]:visible')).toBeInViewport({ ratio: 1 });
                await page.evaluate(() => activeEditor().cancel());
            }
        });
    });
}

test('all four languages have the same texts', async ({ openApp }) => {
    const page = await openApp();
    const keys = await page.evaluate(() => Object.fromEntries(Object.entries(I18N).map(([l, texts]) => [l, Object.keys(texts).sort()])));
    for (const lang of ['en', 'de', 'fr']) expect(keys[lang], lang).toEqual(keys.ro);
});

test('no Romanian text in the English interface', async ({ openApp }) => {
    const page = await openApp({ lang: 'en' });
    const text = await page.evaluate(() => document.getElementById('app-main').textContent + document.getElementById('settings-modal').textContent);
    expect(text).not.toMatch(/[ășțîâ]|comenzi|repetat|Categorii/i);
});

test.describe('phone', () => {
    test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

    test('first screen has the start button and all buttons are easy to tap', async ({ openApp }) => {
        const page = await openApp();
        const box = await page.locator('#continue-btn').boundingBox();
        expect(box.y + box.height).toBeLessThan(700);
        expect(await page.evaluate(() => [...document.querySelectorAll('button')]
            .filter(b => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => b.textContent.trim()))).toEqual([]);
    });
});
