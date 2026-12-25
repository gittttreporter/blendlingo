import { test, expect, APP_URL, answerRight, currentAnswers, lessonIds, startLesson, toKeyPress } from './app.js';

for (const os of ['win', 'mac']) {
    test(`every shortcut works with real key presses (${os})`, async ({ openApp }) => {
        test.setTimeout(240_000);
        const page = await openApp({ state: { osKeymap: os } });
        for (const id of await lessonIds(page)) {
            await startLesson(page, id);
            const count = await page.evaluate(() => activeLesson.steps.length);
            for (let i = 0; i < count; i++) {
                const { type, answers } = await currentAnswers(page);
                if (type === 'task') await answerRight(page);
                else if (type === 'mcq' || answers[0].includes('MMB')) await page.evaluate(a => submitAnswer(a), answers[0]);
                else for (const answer of answers) await page.keyboard.press(toKeyPress(answer, os));
                expect(await page.evaluate(() => stepCompleted && correctCount === stepIndex + 1), `${id}: ${answers}`).toBe(true);
                await page.keyboard.press('Enter');
            }
            await page.keyboard.press('Escape');
        }
        expect(page.url()).toBe(APP_URL);
    });
}

// Events that a US keyboard in a test browser cannot produce
const layouts = [
    ['Option+S on a Mac types ß', 'Alt+S', { key: 'ß', code: 'KeyS', altKey: true }, 'mac'],
    ['numpad with NumLock off', 'Numpad 7', { key: 'Home', code: 'Numpad7', location: 3 }],
    ['numpad decimal as Delete', 'Numpad .', { key: 'Delete', code: 'NumpadDecimal' }],
    ['German keyboard, Z on the Y key', 'Alt+Z', { key: 'z', code: 'KeyY', altKey: true }],
    ['French keyboard, 3 without Shift', '3', { key: '"', code: 'Digit3' }],
    ['Cyrillic keyboard', 'G', { key: 'п', code: 'KeyG' }],
    ['F3 instead of browser search', 'F3', { key: 'F3', code: 'F3' }],
    ['F12 instead of DevTools', 'F12', { key: 'F12', code: 'F12' }],
    ['Cmd+R instead of reload', 'Ctrl+R', { key: 'r', code: 'KeyR', metaKey: true }, 'mac']
];
for (const [name, answer, event, os = 'win'] of layouts) {
    test(`keyboard: ${name}`, async ({ openApp }) => {
        const page = await openApp({ state: { osKeymap: os } });
        const result = await page.evaluate(([a, init]) => {
            keyboardLayout = null;
            const step = ALL_LESSONS.flatMap(l => l.steps).find(s => s.type === 'shortcut' && s.answer === a);
            launchLessonSession({ id: 'quick_practice', xp: 1, title: { ro: 'x' }, steps: [step] });
            const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
            document.body.dispatchEvent(e);
            return { correct: correctCount === 1, browserDefaultBlocked: e.defaultPrevented };
        }, [answer, event]);
        expect(result).toEqual({ correct: true, browserDefaultBlocked: true });
    });
}
