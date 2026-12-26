import { test, expect, day, getState, answerRight, next, startLesson } from './app.js';

const open = async (openApp, options, view) => {
    const page = await openApp(options);
    await page.evaluate(() => switchTab('profile'));
    if (view) await page.click(`#pf-nav-${view}`);
    return page;
};
const blocks = page => page.locator('[data-block]').evaluateAll(els => els.map(e => e.dataset.block));
const noSlow = page => expect(page.locator('#msg-modal')).toBeHidden();

test('without Firebase the profile and the shop work, accounts are announced', async ({ openApp }) => {
    const page = await open(openApp, { state: { xp: 250 } });
    await expect(page.locator('#pf-account')).toContainText('coming soon');
    await expect(page.locator('#tab-profile h1')).toHaveText('New player');
    await page.click('#pf-nav-top');
    await expect(page.locator('#tab-profile')).toContainText('coming soon');
});

test('buying a cosmetic: try on, pay, wear, keep the level', async ({ openApp }) => {
    const page = await open(openApp, { state: { xp: 250 } }, 'shop');
    await page.click('#sh-frame_wire');
    expect((await getState(page)).equipped).toEqual({}); // only trying on
    await page.click('#sh-buy-frame_wire');
    expect(await getState(page)).toMatchObject({ xp: 250, xpSpent: 120, owned: ['frame_wire'], equipped: { frame: 'frame_wire' } });
    await expect(page.locator('#sh-balance')).toHaveText('130');
    await expect(page.locator('#sh-preview button')).toHaveText('In use');
    await page.click('#pf-nav-me');
    await expect(page.locator('#tab-profile [data-part="frame"]').first()).toHaveCSS('background-image', /repeating-linear-gradient/);
    await expect(page.locator('#tab-profile')).toContainText('Level 3');
    await page.reload();
    await page.evaluate(() => switchTab('profile'));
    await expect(page.locator('#tab-profile [data-part="frame"]').first()).toHaveCSS('background-image', /repeating-linear-gradient/);
});

test('too expensive items show what is missing and cannot be bought, not even by calling the function', async ({ openApp }) => {
    const page = await open(openApp, { state: { xp: 250 } }, 'shop');
    await page.click('#sh-frame_axes');
    await expect(page.locator('#sh-preview button')).toHaveText('You need 350 XP more');
    await expect(page.locator('#sh-preview button')).toBeDisabled();
    await page.evaluate(() => { buyCosmetic('frame_axes'); equip('frame', 'frame_axes'); buyBlock('trophies'); buyBlock('trophies'); });
    expect(await getState(page)).toMatchObject({ xpSpent: 150, owned: ['trophies'], equipped: {} });
});

test('owned items can be changed for free, in the shop and in the editor', async ({ openApp }) => {
    const page = await open(openApp, { state: { xp: 500, xpSpent: 100, owned: ['avatar_cone'], equipped: { avatar: 'avatar_cone' } } }, 'shop');
    await page.click('#sh-avatar_ball');
    await page.click('#sh-equip');
    expect((await getState(page)).equipped.avatar).toBe('avatar_ball');
    await page.click('#pf-nav-me');
    await page.click('#pf-edit');
    await expect(page.locator('#pf-slot-avatar option')).toHaveText(['Cube', 'Sphere', 'Traffic cone']);
    await page.selectOption('#pf-slot-avatar', 'avatar_cone');
    expect(await getState(page)).toMatchObject({ xpSpent: 100, equipped: { avatar: 'avatar_cone' } });
});

test('streak freezes cost gems and stop at the maximum', async ({ openApp }) => {
    const page = await open(openApp, { state: { gems: 170 } }, 'shop');
    await page.click('#sh-buy-freeze');
    await page.click('#sh-buy-freeze');
    expect(await getState(page)).toMatchObject({ gems: 70, freezes: 2, xpSpent: 0 });
    await expect(page.getByText('You have the maximum (2)')).toBeDisabled();
    await page.evaluate(() => buySupply('freeze'));
    expect(await getState(page)).toMatchObject({ gems: 70, freezes: 2 });
});

test('a missed day: the freeze saves the streak, says so, and the streak goes on', async ({ openApp }) => {
    const page = await openApp({ state: { streak: 5, lastDailyDate: day(-2), freezes: 1 } });
    await expect(page.locator('#msg-text')).toHaveText('Streak Freezes used: 1. Your 5-day streak goes on. Do today’s challenge to extend it.');
    await page.click('#msg-actions button');
    await expect(page.locator('#stat-streak')).toHaveText('5');
    await page.evaluate(() => startDailyChallenge());
    while (await page.evaluate(() => !!activeLesson)) { await answerRight(page); await next(page); }
    expect(await getState(page)).toMatchObject({ streak: 6, freezes: 0, lastDailyDate: day() });
    await page.reload();
    await noSlow(page);
});

test('without a freeze a missed day still ends the streak', async ({ openApp }) => {
    const page = await openApp({ state: { streak: 5, lastDailyDate: day(-2) } });
    await expect(page.locator('#stat-streak')).toHaveText('0');
    await noSlow(page);
});

test('XP from lessons counts for the week', async ({ openApp }) => {
    const page = await openApp({ state: { xp: 100 } });
    await startLesson(page, 'm1_l1');
    while (await page.evaluate(() => !!activeLesson)) { await answerRight(page); await next(page); }
    expect(await getState(page)).toMatchObject({ xp: 125, weekXp: 25 });
});

test('blocks can be moved, hidden and shown, also with the keyboard', async ({ openApp }) => {
    const page = await open(openApp);
    expect(await blocks(page)).toEqual(['stats', 'streak', 'badges', 'mastery']);
    await page.click('#pf-edit');
    await expect(page.locator('#pf-up-stats')).toBeDisabled();
    await page.focus('#pf-up-mastery');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // the focus stays on the button
    expect(await blocks(page)).toEqual(['stats', 'mastery', 'streak', 'badges']);
    await page.click('#pf-hide-streak');
    await expect(page.locator('#pf-show-streak')).toBeFocused();
    expect(await blocks(page)).toEqual(['stats', 'mastery', 'badges']);
    await page.reload();
    await page.evaluate(() => switchTab('profile'));
    expect(await blocks(page)).toEqual(['stats', 'mastery', 'badges']);
    await page.click('#pf-edit');
    await page.click('#pf-show-streak');
    expect(await blocks(page)).toHaveLength(4);
});

test('a bought block appears on the profile and survives hiding and moving', async ({ openApp }) => {
    const page = await open(openApp, { state: { xp: 200, bossCleared: ['m2'] } }, 'shop');
    await page.click('#sh-buy-trophies');
    await page.click('#pf-nav-me');
    expect(await blocks(page)).toEqual(['stats', 'streak', 'badges', 'mastery', 'trophies']);
    await page.click('#pf-edit');
    await page.click('#pf-hide-trophies');
    await page.click('#pf-down-stats');
    await page.click('#pf-show-trophies');
    expect((await blocks(page)).sort()).toEqual(['badges', 'mastery', 'stats', 'streak', 'trophies']);
});

test('nickname: rules, trimming, no HTML', async ({ openApp }) => {
    const page = await open(openApp);
    await page.click('#pf-edit');
    for (const bad of ['ab', '<b>x</b>', '   ', 'a@b.ro']) {
        await page.fill('#pf-name-input', bad);
        await page.keyboard.press('Enter');
        await expect(page.locator('#msg-text')).toContainText('3-20 characters');
        await page.click('#msg-actions button');
    }
    await page.fill('#pf-name-input', '  Ștefan   3D ');
    await page.keyboard.press('Enter');
    await expect(page.locator('#tab-profile h1')).toHaveText('Ștefan 3D');
    expect((await getState(page)).name).toBe('Ștefan 3D');
});

test('the lists are complete: every item has all it needs', async ({ openApp }) => {
    const page = await openApp();
    const report = await page.evaluate(() => {
        const problems = [], langs = ['ro', 'en', 'de', 'fr'], needs = { avatar: 'svg', frame: 'css', banner: 'css', theme: 'color' };
        const all = [...COSMETICS, ...SUPPLIES, ...PROFILE_BLOCKS], ids = all.map(i => i.id);
        if (new Set(ids).size !== ids.length) problems.push('double id');
        all.forEach(i => { if (!langs.every(l => (i.name || i.title)[l])) problems.push(`${i.id}: name`); if (!/^\w{1,40}$/.test(i.id)) problems.push(`${i.id}: id`); });
        COSMETICS.forEach(c => {
            if (!COSMETIC_SLOTS[c.slot]) problems.push(`${c.id}: slot`);
            if (needs[c.slot] && !c[needs[c.slot]]) problems.push(`${c.id}: ${needs[c.slot]}`);
            if (c.slot === 'nameStyle' && !c.color && !c.gradient) problems.push(`${c.id}: color`);
            if (!Number.isInteger(c.price) || c.price < 0) problems.push(`${c.id}: price`);
        });
        Object.entries(COSMETIC_SLOTS).forEach(([slot, def]) => { const b = COSMETICS_BY_ID.get(def.base); if (b?.slot !== slot || b.price !== 0) problems.push(`${slot}: base`); if (!langs.every(l => def.label[l])) problems.push(`${slot}: label`); });
        if (!Object.values(PROFILE_TEXTS).every(t => t.length === 4 && t.every(Boolean))) problems.push('texts');
        return problems;
    });
    expect(report).toEqual([]);
});

test('modular: one new list entry is enough for a new item, a new slot and a new block', async ({ openApp }) => {
    const page = await openApp({ state: { xp: 500 } });
    await page.evaluate(() => {
        const name = L('Nou', 'Brand new', 'Neu', 'Neuf');
        COSMETIC_SLOTS.sticker = { label: name, base: 'sticker_none', apply(root, item) { root.dataset.sticker = item.text; } };
        const items = [{ id: 'sticker_none', slot: 'sticker', price: 0, name, text: '' }, { id: 'sticker_star', slot: 'sticker', price: 70, name, text: 'star' }, { id: 'frame_new', slot: 'frame', price: 30, currency: 'gems', name, css: '#123456' }];
        items.forEach(i => { COSMETICS.push(i); COSMETICS_BY_ID.set(i.id, i); });
        const block = { id: 'hello', icon: 'user', title: name, render: () => '<p>Hello block</p>' };
        PROFILE_BLOCKS.push(block); BLOCKS_BY_ID.set(block.id, block);
        switchTab('profile');
    });
    await expect(page.locator('[data-block="hello"]')).toContainText('Hello block');
    await page.click('#pf-nav-shop');
    await page.click('#sh-sticker_star');
    await page.click('#sh-buy-sticker_star');
    await page.click('#sh-frame_new');
    await page.click('#sh-buy-frame_new');
    expect(await getState(page)).toMatchObject({ xpSpent: 70, gems: 20, equipped: { sticker: 'sticker_star', frame: 'frame_new' } });
    await page.click('#pf-nav-me');
    expect(await page.locator('[data-dress="me"]').first().getAttribute('data-sticker')).toBe('star');
});

test('damaged saves open with sensible values', async ({ openApp }) => {
    const page = await open(openApp, { state: { xp: 100, xpSpent: 900, freezes: 99, owned: ['avatar_cone', 5, '<b>'], equipped: ['x'], layout: 'stats', hiddenBlocks: null, name: '<i>', weekXp: -5 } }, 'shop');
    expect(await getState(page)).toMatchObject({ freezes: 2, owned: ['avatar_cone'], equipped: {}, layout: [], hiddenBlocks: [], name: '', weekXp: 0 });
    await expect(page.locator('#sh-balance')).toHaveText('0');
});

test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    test('the preview stays visible and the rows stay where they are while trying things on', async ({ openApp }) => {
        const page = await open(openApp, { state: { xp: 900 } }, 'shop');
        for (const id of ['avatar_robot', 'banner_lava', 'name_axes', 'theme_purple']) {
            await page.locator(`#sh-${id}`).scrollIntoViewIfNeeded();
            const y = await page.evaluate(() => scrollY), x = await page.evaluate(i => document.getElementById(`sh-${i}`).closest('[data-row]').scrollLeft, id);
            await page.locator(`#sh-${id}`).evaluate(el => el.click());
            expect(await page.evaluate(i => document.getElementById(`sh-${i}`).closest('[data-row]').scrollLeft, id)).toBe(x);
            expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(3);
            await expect(page.locator(`#sh-buy-${id}`)).toBeInViewport({ ratio: 1 });
        }
    });
});
