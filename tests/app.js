// Shared fixture: opens the built app with a chosen language and saved progress.
import { test as base, expect } from '@playwright/test';
import { appPage } from './fake-firebase.js';

export { expect };
// A made-up web address: saves behave as on the real site, a file:// page can lose them on reload
export const APP_URL = 'https://blendlingo.test/';

export const test = base.extend({
    /** openApp({ lang, state }) loads the page. Any page error or console warning fails the test. */
    openApp: async ({ page }, use) => {
        const problems = [];
        page.on('pageerror', e => problems.push(e.message));
        page.on('console', m => {
            const noise = /GL Driver Message|swiftshader/i; // comes from the test machine's software graphics
            if (['error', 'warning'].includes(m.type()) && !noise.test(m.text())) problems.push(m.text());
        });
        // Tests never touch the network: web fonts get an empty stylesheet, and the app runs without its Firebase config
        await page.route(/^https?:/, route => route.fulfill(route.request().url() === APP_URL
            ? { contentType: 'text/html', body: appPage(null) }
            : { contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: '' }));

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
        if (part === '-') return 'Minus';
        if (part === '.') return 'Period';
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

/** Canvas pixel -> page position of a 3D point in the open editor. */
export async function pointOnPage(page, world) {
    const box = await page.locator('.ed-gl:visible').boundingBox();
    const [x, y] = await page.evaluate(p => { const ed = activeEditor(); ed.updateCamera(); return ed.project(p); }, world);
    return [box.x + x, box.y + y];
}

/** Does solution steps like a person at a PC: real keys, clicks, drags and wheel. */
export async function perform(page, tokens, os = 'win') {
    const center = async () => { const b = await page.locator('.ed-gl:visible').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    for (const token of tokens) {
        if (token === 'RMB') await page.mouse.click(...await center(), { button: 'right' });
        else if (typeof token === 'string') await page.keyboard.press(toKeyPress(token, os));
        else if (token.pick) {
            if (token.extend) await page.keyboard.down('Shift');
            await page.mouse.click(...await pointOnPage(page, token.pick));
            if (token.extend) await page.keyboard.up('Shift');
        } else if (token.menu) await page.locator('.ed-menu button', { has: page.getByText(token.menu, { exact: true }) }).click();
        else if (token.color) await page.click(`[data-color="${token.color}"]`);
        else if (token.zoom) { await page.mouse.move(...await center()); await page.mouse.wheel(0, token.zoom < 1 ? -240 : 240); }
        else {
            const [x, y] = await center(), [dx, dy] = token.orbit || token.pan;
            await page.mouse.move(x, y);
            if (token.pan) await page.keyboard.down('Shift');
            await page.mouse.down({ button: 'middle' });
            await page.mouse.move(x + dx, y + dy, { steps: 5 });
            await page.mouse.up({ button: 'middle' });
            if (token.pan) await page.keyboard.up('Shift');
        }
    }
}

export const taskSolution = page => page.evaluate(() => activeLesson.steps[stepIndex].goals.flatMap(g => g.do));
const isTask = page => page.evaluate(() => activeLesson.steps[stepIndex].type === 'task');

export async function answerRight(page) {
    if (await isTask(page)) { await perform(page, await taskSolution(page)); return; }
    for (const answer of (await currentAnswers(page)).answers) await clickAnswer(page, answer);
}

export async function answerWrong(page) {
    if (await isTask(page)) { await page.click('#task-solution-btn'); return; }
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
