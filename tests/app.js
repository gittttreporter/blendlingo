// Shared fixture: opens the built app with a chosen language and saved progress.
import { test as base, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';

export { expect };
export const APP_URL = pathToFileURL('dist/index.html').href;

export const test = base.extend({
    /** openApp({ lang, state }) loads the page. Any page error or console warning fails the test. */
    openApp: async ({ page }, use) => {
        const problems = [];
        page.on('pageerror', e => problems.push(e.message));
        page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
        // Tests never touch the network: web fonts get an empty stylesheet
        await page.route(/^https?:/, route => route.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: '' }));

        await use(async ({ lang = 'en', state = null } = {}) => {
            await page.addInitScript(([l, s]) => {
                if (sessionStorage.seeded) return; // keep progress across reloads
                sessionStorage.seeded = '1';
                if (l) localStorage.setItem('blendlingo_lang_v1', l);
                if (s) localStorage.setItem('blendlingo_state_v1', s);
            }, [lang, state && (typeof state === 'string' ? state : JSON.stringify(state))]);
            await page.goto(APP_URL);
            return page;
        });
        expect(problems, 'page errors and console warnings').toEqual([]);
    }
});

/** Local calendar day as YYYY-MM-DD, offset in days. */
export function day(offset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Turns the app's notation ("Ctrl+B", "Numpad 7") into a Playwright key press. */
export function toKeyPress(shortcut, os = 'win') {
    return shortcut.split('+').map(part => {
        if (part === 'Ctrl') return os === 'mac' ? 'Meta' : 'Control';
        if (part === 'Spacebar') return 'Space';
        if (part === 'Numpad .') return 'NumpadDecimal';
        if (part.startsWith('Numpad ')) return part.replace(' ', '');
        if (/^[A-Z]$/.test(part)) return `Key${part}`;
        if (/^\d$/.test(part)) return `Digit${part}`;
        return part;
    }).join('+');
}

export const getState = page => page.evaluate(() => JSON.parse(JSON.stringify(state)));
export const startLesson = (page, id) => page.evaluate(i => launchLessonSession(ALL_LESSONS.find(l => l.id === i)), id);
export const lessonIds = page => page.evaluate(() => ALL_LESSONS.map(l => l.id));

/** The keys (or option) that answer the current question. */
export const currentAnswers = page => page.evaluate(() => {
    const step = activeLesson.steps[stepIndex];
    return { type: step.type, answers: step.sequence || [step.answer] };
});

async function clickAnswer(page, answer) {
    const index = await page.evaluate(a => stepButtons.indexOf(a), answer);
    await page.locator('#lesson-body button').nth(index).click();
}

export async function answerRight(page) {
    for (const answer of (await currentAnswers(page)).answers) await clickAnswer(page, answer);
}

export async function answerWrong(page) {
    const wrong = await page.evaluate(() => {
        const step = activeLesson.steps[stepIndex];
        return stepButtons.find(b => b !== (step.sequence ? step.sequence[0] : step.answer));
    });
    await clickAnswer(page, wrong);
}

export const next = page => page.click('#lesson-next-btn');

/** Plays the open lesson to the end. results: one boolean per question, true = answer correctly. */
export async function play(page, results = null) {
    const count = await page.evaluate(() => activeLesson.steps.length);
    for (let i = 0; i < count; i++) {
        await (results && !results[i] ? answerWrong(page) : answerRight(page));
        await next(page);
    }
}
