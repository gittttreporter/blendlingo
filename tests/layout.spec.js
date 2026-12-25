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
    'settings': () => openSettings(),
    'bug report': () => openBugModal(),
    'language': () => { closeBugModal(); openLangModal(); },
    'question': () => { closeDialog('lang-modal'); closeDialog('settings-modal'); switchTab('tree'); launchLessonSession(MODULES[2].lessons[1]); },
    'wrong answer': () => submitAnswer('Tab'),
    'right answer': () => { handleLessonNext(); submitAnswer('I'); },
    'lesson result': () => { handleLessonNext(); ['Tab', '3', 'I', 'E'].forEach(submitAnswer); handleLessonNext(); },
    'confirm': () => { closeMsgModal(); resetProgressConfirm(); }
};

for (const lang of ['ro', 'en', 'de', 'fr']) for (const device of ['desktop', 'phone']) {
    test.describe(`${lang}, ${device}`, () => {
        test.use({ contextOptions: { reducedMotion: 'reduce' }, ...(device === 'phone' ? { viewport: PHONE, hasTouch: true, isMobile: true } : {}) });

        test(`accessibility (${lang}, ${device})`, async ({ openApp }) => {
            test.setTimeout(90_000);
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
        for (const tab of ['tree', 'blitz', 'dict', 'sandbox']) {
            await page.evaluate(t => switchTab(t), tab);
            const clipped = await page.evaluate(() => [...document.querySelectorAll('header *, main *')]
                .filter(el => el.offsetParent && el.getBoundingClientRect().right > innerWidth + 1)
                .map(el => `${el.tagName} ${el.textContent.trim().slice(0, 40)}`));
            expect(clipped, tab).toEqual([]);
        }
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

    test('dragging in the sandbox rotates it without scrolling the page', async ({ openApp }) => {
        const page = await openApp();
        await page.evaluate(() => switchTab('sandbox'));
        const yaw = await page.evaluate(() => sandbox.yaw);
        const { x, y } = await page.locator('#sandbox-canvas').boundingBox();
        const touch = await page.context().newCDPSession(page);
        const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
        await send('touchStart', [{ x: x + 100, y: y + 100 }]);
        for (let i = 1; i < 9; i++) await send('touchMove', [{ x: x + 100 + i * 10, y: y + 100 + i * 8 }]);
        await send('touchEnd', []);
        const after = await page.evaluate(() => ({ yaw: sandbox.yaw, scroll: scrollY, dragging: sandbox.dragging }));
        expect(after.yaw - yaw).toBeGreaterThan(0.6);
        expect(after).toMatchObject({ scroll: 0, dragging: false });
    });
});
