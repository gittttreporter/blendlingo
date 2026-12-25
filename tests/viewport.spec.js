import { test, expect } from './app.js';

test('every shortcut visibly changes the 3D viewport', async ({ openApp }) => {
    const page = await openApp();
    const weak = await page.evaluate(() => {
        const w = 358, h = 160;
        const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
        const snapshot = () => {
            for (let i = 0; i < 120; i++) for (const k in miniVP.cur) miniVP.cur[k] += (miniVP.tgt[k] - miniVP.cur[k]) * 0.14;
            miniVP.renderFrame(ctx, w, h);
            return ctx.getImageData(0, 0, w, h).data;
        };
        const result = [];
        for (const step of STEPS_BY_KEY.values()) {
            miniVP.prepare(step);
            miniVP.autoOrbit = false;
            for (const cmd of step.sequence || [step.vpKey || step.answer]) {
                const before = snapshot();
                miniVP.applyCommand(cmd);
                if (cmd === 'Spacebar') { miniVP.playhead = 0.6; miniVP.tgt.rz = 0.5; }
                const after = snapshot();
                let changed = 0;
                for (let i = 0; i < before.length; i += 4) {
                    if ([0, 1, 2, 3].reduce((sum, c) => sum + Math.abs(before[i + c] - after[i + c]), 0) > 40) changed++;
                }
                if (changed < 150) result.push({ cmd, changed });
            }
        }
        return result;
    });
    expect(weak).toEqual([]);
});

test('views match Blender: Z up, seen from above, Right view from the right', async ({ openApp }) => {
    const page = await openApp();
    const v = await page.evaluate(() => {
        const at = (...args) => viewProject(...args).map(n => Math.round(n * 100) / 100 + 0);
        const q = Math.PI / 2;
        return {
            front: { x: at([1, 0, 0], 0, 0), z: at([0, 0, 1], 0, 0) },
            right: { x: at([1, 0, 0], -q, 0), y: at([0, 1, 0], -q, 0) },
            top: { y: at([0, 1, 0], 0, q), z: at([0, 0, 1], 0, q) }
        };
    });
    // [screen x, screen y, depth], smaller depth = closer
    expect(v).toEqual({
        front: { x: [1, 0, 0], z: [0, 1, 0] },
        right: { x: [0, 0, -1], y: [1, 0, 0] },
        top: { y: [0, 1, 0], z: [0, 0, -1] }
    });
});

test('sandbox: Grab on Z moves the cube up', async ({ openApp }) => {
    const page = await openApp();
    await page.evaluate(() => switchTab('sandbox'));
    const center = () => page.evaluate(() => sandbox.project(sandbox.transformPoint([0, 0, 0]), 500, 400));
    const before = await center();
    await page.keyboard.press('z');
    await page.keyboard.press('g');
    const after = await center();
    expect(after[1]).toBeLessThan(before[1] - 10);
    expect(after[0]).toBeCloseTo(before[0]);
});
