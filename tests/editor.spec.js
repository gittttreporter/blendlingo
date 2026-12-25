// The 3D sandbox, used like on a PC: real mouse, wheel and keyboard.
import { test, expect, perform, pointOnPage } from './app.js';
import { readFileSync } from 'node:fs';

/** Opens the sandbox and returns helpers for it. */
async function sandbox(openApp, options) {
    const page = await openApp(options);
    await page.evaluate(() => switchTab('sandbox'));
    const get = fn => page.evaluate(fn);
    return { page, get, does: (...tokens) => perform(page, tokens), at: p => pointOnPage(page, p) };
}
const activeLoc = () => sandboxEditor.active.loc.map(v => Math.round(v * 100) / 100 + 0);
const counts = () => [sandboxEditor.active.mesh.verts.length, sandboxEditor.active.mesh.faces.length];
const solid = () => Mesh.isClosed(sandboxEditor.active.mesh);

test('G follows the mouse until a click confirms it', async ({ openApp }) => {
    const { page, get, at } = await sandbox(openApp);
    const [x, y] = await at([0, 0, 0]);
    await page.mouse.move(x, y);
    await page.keyboard.press('g');
    await page.mouse.move(x + 160, y - 40, { steps: 4 });
    const [cx, cy] = await at(await get(() => sandboxEditor.active.loc));
    expect(Math.hypot(cx - x - 160, cy - y + 40)).toBeLessThan(3); // the cube is under the pointer
    await page.mouse.click(x + 160, y - 40);
    expect(await get(() => [sandboxEditor.modal, sandboxEditor.log.at(-1).op])).toEqual([null, 'grab']);
});

test('G keeps following outside the viewport, and right-click or Esc puts everything back', async ({ openApp }) => {
    const { page, get, at } = await sandbox(openApp);
    const [x, y] = await at([0, 0, 0]);
    for (const undo of ['right', 'Escape']) {
        await page.mouse.move(x, y);
        await page.keyboard.press('g');
        await page.mouse.move(x, 5, { steps: 3 });
        expect((await get(activeLoc))[2]).toBeGreaterThan(1);
        if (undo === 'right') await page.mouse.click(x, y, { button: 'right' });
        else await page.keyboard.press('Escape');
        expect(await get(activeLoc)).toEqual([0, 0, 0]);
        expect(await get(() => [sandboxEditor.modal, sandboxEditor.menu, sandboxEditor.undoStack.length])).toEqual([null, null, 0]);
    }
});

test('the wheel zooms the view and does not scroll the page', async ({ openApp, page }) => {
    await page.setViewportSize({ width: 1280, height: 600 }); // short enough to scroll
    const { get, at } = await sandbox(openApp);
    const before = await get(() => sandboxEditor.view.dist);
    await page.mouse.move(...await at([0, 0, 0]));
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(150);
    expect(await get(() => sandboxEditor.view.dist)).toBeGreaterThan(before);
    expect(await get(() => scrollY)).toBe(0);
});

test('middle button orbits, Shift + middle button pans, left drag orbits for touchpads', async ({ openApp }) => {
    const { page, get, does, at } = await sandbox(openApp);
    const view = () => get(() => ({ yaw: sandboxEditor.view.yaw, target: sandboxEditor.view.target }));
    const start = await view();
    await does({ orbit: [100, 0] });
    const orbited = await view();
    expect(orbited.yaw - start.yaw).toBeCloseTo(0.9, 1);
    await does({ pan: [100, 0] });
    expect((await view()).target).not.toEqual(orbited.target);
    const [x, y] = await at([0, 0, 0]);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 100, y, { steps: 4 });
    await page.mouse.up();
    expect((await view()).yaw).toBeCloseTo(start.yaw, 1);
    expect(await get(() => sandboxEditor.log.map(l => l.op))).toEqual(['orbit', 'pan', 'orbit']); // nothing got selected by accident
});

test('right-click opens our menu instead of the browser menu, and never sticks', async ({ openApp }) => {
    const { page, get, at } = await sandbox(openApp);
    const blocked = await get(() => ['mousedown', 'contextmenu'].map(type => !sandboxEditor.canvas.dispatchEvent(new MouseEvent(type, { button: 1, cancelable: true, bubbles: true }))));
    expect(blocked).toEqual([true, true]);
    const [x, y] = await at([0, 0, 0]), yaw = await get(() => sandboxEditor.view.yaw);
    await page.mouse.click(x, y, { button: 'right' });
    await expect(page.locator('.ed-menu')).toContainText('Shade Smooth');
    await page.mouse.move(x + 200, y);
    expect(await get(() => sandboxEditor.view.yaw)).toBe(yaw);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ed-menu')).toBeHidden();
});

test('keys work right after opening the tab and after clicking a button', async ({ openApp }) => {
    const { page, get, does } = await sandbox(openApp);
    await does('Tab');
    expect(await get(() => sandboxEditor.mode)).toBe('EDIT');
    await page.click('.ed-modes button:has-text("Face")');
    await does('A', 'Tab');
    expect(await get(() => [sandboxEditor.mode, sandboxEditor.select])).toEqual(['OBJECT', 'FACE']);
    await page.keyboard.press('Shift+Tab'); // the way out for keyboard users
    expect(await get(() => document.activeElement === sandboxEditor.canvas)).toBe(false);
});

test('axes, planes, local axes, typed numbers and steps', async ({ openApp }) => {
    const { page, get, does, at } = await sandbox(openApp);
    await does('G', 'X', '-', '2', '.', '5', 'Enter');
    expect(await get(activeLoc)).toEqual([-2.5, 0, 0]);
    await does('Alt+G', 'R', 'Z', '9', '0', 'Enter', 'G', 'X', 'X', '2', 'Enter'); // X twice = local X
    expect(await get(activeLoc)).toEqual([0, 2, 0]);
    await does('Alt+G', 'Alt+R', 'S', 'Shift+Z', '2', 'Enter');
    expect(await get(() => sandboxEditor.active.scale)).toEqual([2, 2, 1]);

    const [x, y] = await at([0, 0, 0]);
    await page.mouse.move(x, y);
    await does('G', 'Shift+Z');
    await page.mouse.move(x + 90, y + 70, { steps: 3 });
    const loc = await get(activeLoc);
    expect(loc[2]).toBe(0);
    expect(Math.abs(loc[0]) + Math.abs(loc[1])).toBeGreaterThan(0.5);
    await page.keyboard.press('Escape');

    await does('G', 'Z');
    await page.keyboard.down('Control');
    await page.mouse.move(x + 90, y - 100, { steps: 3 });
    expect((await get(activeLoc))[2] % 1).toBeCloseTo(0);
    await page.keyboard.up('Control');
    await page.keyboard.press('Enter');
});

test('the mouse rotates and scales around the object', async ({ openApp }) => {
    const { page, get, does, at } = await sandbox(openApp);
    const [x, y] = await at([0, 0, 0]);
    await does('Numpad 7');
    await page.waitForTimeout(300);
    await page.mouse.move(x + 100, y);
    await does('R');
    await page.mouse.move(x + 71, y - 71, { steps: 6 });
    await page.mouse.move(x, y - 100, { steps: 6 });
    expect(await get(() => Rot.toEuler(sandboxEditor.active.rot)[2])).toBeCloseTo(90, 0); // counter-clockwise, like the pointer
    await page.keyboard.press('Enter');
    await does('S');
    await page.mouse.move(x, y - 200, { steps: 6 });
    expect(await get(() => sandboxEditor.active.scale[0])).toBeCloseTo(2, 1);
});

test('selecting: click, Shift+click, empty space, box, all, invert', async ({ openApp }) => {
    const { page, get, does, at } = await sandbox(openApp);
    await does('Shift+D', 'X', '4', 'Enter');
    const names = () => get(() => [...sandboxEditor.selected].map(o => o.name).sort());
    expect(await names()).toEqual(['Cube.001']);
    await page.mouse.click(...await at([0, 0, 0]));
    expect(await names()).toEqual(['Cube']);
    await does({ pick: [4, 0, 0], extend: true });
    expect(await names()).toEqual(['Cube', 'Cube.001']);
    await page.mouse.click(...await at([-4, 0, 0]));
    expect(await names()).toEqual([]);
    const [x0, y0] = await at([-1.6, 0, 2]), [x1, y1] = await at([1.6, 0, -2]);
    await does('B');
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 4 });
    await page.mouse.up();
    expect(await names()).toEqual(['Cube']);
    await does('Ctrl+I');
    expect(await names()).toEqual(['Cube.001']);
    await does('A');
    expect(await names()).toHaveLength(2);
});

test('elements hidden behind faces are only selected with X-Ray', async ({ openApp }) => {
    const { page, get, does, at } = await sandbox(openApp);
    await does('Tab', 'Alt+A');
    const back = [-1, 1, -1], isBack = () => [...sandboxEditor.sel].some(i => sandboxEditor.mesh.verts[i].join() === '-1,1,-1');
    await page.mouse.click(...await at(back));
    expect(await get(isBack)).toBe(false);
    await does('Alt+Z');
    await page.mouse.click(...await at(back));
    expect(await get(isBack)).toBe(true);
});

test('modeling with the mouse: extrude, inset, loop cut, bevel', async ({ openApp }) => {
    const { page, get, does, at } = await sandbox(openApp);
    await does('Tab', '3', { pick: [0, 0, 1] });
    const [x, y] = await at([0, 0, 1]);
    await does('E');
    await page.mouse.move(x, y - 80, { steps: 4 });
    await page.mouse.click(x, y - 80);
    expect(await get(counts)).toEqual([12, 10]);
    expect(await get(() => Math.max(...sandboxEditor.mesh.verts.map(v => v[2])))).toBeGreaterThan(1.4);
    expect(await get(() => sandboxEditor.mesh.verts.every(v => Math.abs(v[0]) === 1 && Math.abs(v[1]) === 1))).toBe(true); // straight along the normal

    await does('I');
    await page.mouse.move(x, y - 60, { steps: 3 });
    await page.keyboard.press('Escape');
    expect(await get(counts)).toEqual([12, 10]);
    await does('I', '0', '.', '4', 'Enter');
    expect(await get(counts)).toEqual([16, 14]);

    const edge = await at([1, -1, 0]);
    await does('Ctrl+R');
    await page.mouse.move(...edge);
    await page.mouse.wheel(0, -100); // one more cut
    expect(await get(() => sandboxEditor.modal.cuts)).toBe(2);
    await page.mouse.click(...edge);
    await page.mouse.click(...edge);
    expect(await get(counts)).toEqual([24, 22]);

    await does('A', 'Ctrl+B', '0', '.', '0', '5', 'Enter');
    expect(await get(solid)).toBe(true);
    expect(await get(() => sandboxEditor.mesh.faces.length)).toBeGreaterThan(60);
});

test('fill, merge, separate, join, subdivide and delete', async ({ openApp }) => {
    const { get, does } = await sandbox(openApp);
    await does('Tab', '3', { pick: [0, 0, 1] }, 'X', { menu: 'Faces' });
    expect(await get(solid)).toBe(false);
    await does('2', { pick: [1, 0, 1] }, { pick: [0, -1, 1], extend: true }, { pick: [-1, 0, 1], extend: true }, 'F');
    expect(await get(solid)).toBe(true);
    await does('3', { pick: [0, 0, 1] }, 'M', { menu: 'At Center' });
    expect(await get(counts)).toEqual([5, 5]);
    await does('Ctrl+Z', '3', { pick: [0, 0, 1] }, 'RMB', { menu: 'Subdivide' });
    expect(await get(counts)).toEqual([13, 9]);
    await does('P');
    expect(await get(() => sandboxEditor.objects.length)).toBe(2);
    await does('Tab', 'A', 'Ctrl+J');
    expect(await get(() => [sandboxEditor.objects.length, sandboxEditor.active.mesh.faces.length])).toEqual([1, 9]);
    await does('Tab', 'A', 'M', { menu: 'By Distance' }); // closes the seam again
    expect(await get(solid)).toBe(true);
    await does('Tab', 'X', 'Enter');
    expect(await get(() => sandboxEditor.objects.length)).toBe(0);
});

test('undo and redo go through every step', async ({ openApp }) => {
    const { get, does } = await sandbox(openApp);
    const shot = () => get(() => JSON.stringify(sandboxEditor.objects));
    const states = [await shot()];
    for (const step of [['G', 'X', '2', 'Enter'], ['Ctrl+2'], ['Shift+A', { menu: 'Cone' }], ['S', '2', 'Enter']]) { await does(...step); states.push(await shot()); }
    for (let i = states.length - 2; i >= 0; i--) { await does('Ctrl+Z'); expect(await shot()).toBe(states[i]); }
    for (let i = 1; i < states.length; i++) { await does('Ctrl+Shift+Z'); expect(await shot()).toBe(states[i]); }
});

test('views: numpad, axis gizmo, frame, orthographic, camera and render', async ({ openApp }) => {
    const { page, get, does } = await sandbox(openApp);
    for (const [key, name] of [['Numpad 1', 'Front'], ['Numpad 3', 'Right'], ['Numpad 7', 'Top'], ['Ctrl+Numpad 7', 'Bottom'], ['Numpad 0', 'Camera']]) {
        await does(key);
        expect(await get(() => sandboxEditor.view.name)).toBe(name);
    }
    const ball = await get(() => { sandboxEditor.updateCamera(); const b = sandboxEditor.gizmoBalls().find(x => x.name === 'Z' && x.main); return [b.x, b.y]; });
    const box = await page.locator('.ed-gl:visible').boundingBox();
    await page.waitForTimeout(300);
    const now = await get(() => { sandboxEditor.updateCamera(); const b = sandboxEditor.gizmoBalls().find(x => x.name === 'Z' && x.main); return [b.x, b.y]; });
    expect(ball).toHaveLength(2);
    await page.mouse.click(box.x + now[0], box.y + now[1]);
    expect(await get(() => [sandboxEditor.view.name, sandboxEditor.view.ortho])).toEqual(['Top', true]);
    await does('F12');
    expect(await get(() => sandboxEditor.rendering)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await get(() => [sandboxEditor.rendering, sandboxEditor.view.name])).toEqual([false, 'Top']);
});

test('search finds and runs any command', async ({ openApp }) => {
    const { page, get, does } = await sandbox(openApp);
    await does('F3');
    await page.keyboard.type('level 3');
    await page.keyboard.press('Enter');
    expect(await get(() => sandboxEditor.active.subsurf)).toBe(3);
});

test('the sidebar edits exact values', async ({ openApp }) => {
    const { page, get, does } = await sandbox(openApp);
    await does('N');
    await page.fill('[aria-label="Location Z"]', '1.5');
    await page.keyboard.press('Enter');
    await page.fill('[aria-label="Rotation X"]', '30');
    await page.keyboard.press('Enter');
    expect(await get(activeLoc)).toEqual([0, 0, 1.5]);
    expect(await get(() => Rot.toEuler(sandboxEditor.active.rot).map(Math.round))).toEqual([30, 0, 0]);
});

test('commands in the wrong mode explain what to do', async ({ openApp }) => {
    const { page, does } = await sandbox(openApp);
    await does('E');
    await expect(page.locator('.ed-status')).toHaveText('Only works in Edit Mode. Press Tab.');
    await does('Alt+A', 'G');
    await expect(page.locator('.ed-status')).toHaveText('Select something first.');
});

test('the scene survives a reload, New scene can be undone', async ({ openApp }) => {
    const { page, get, does } = await sandbox(openApp);
    await does('G', 'X', '3', 'Enter', 'Shift+A', { menu: 'Torus' });
    await page.reload();
    await page.evaluate(() => switchTab('sandbox'));
    const names = () => get(() => sandboxEditor.objects.map(o => `${o.name} ${o.loc[0]}`));
    expect(await names()).toEqual(['Cube 3', 'Torus 0']);
    await page.click('#tab-sandbox button:has-text("New scene")');
    expect(await names()).toEqual(['Cube 0']);
    await does('Ctrl+Z');
    expect(await names()).toEqual(['Cube 3', 'Torus 0']);
});

test('a damaged saved scene opens as a new one', async ({ openApp, page }) => {
    await page.addInitScript(() => localStorage.setItem('blendlingo_scene_v1', '{"objects":[{"mesh":{"verts":5}}]}'));
    const { get } = await sandbox(openApp);
    expect(await get(() => sandboxEditor.objects.map(o => o.name))).toEqual(['Cube']);
});

test('exports a valid .obj file', async ({ openApp }) => {
    const { page, does } = await sandbox(openApp);
    await does('G', 'Z', '1', 'Enter', 'Shift+A', { menu: 'Cone' });
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#tab-sandbox button:has-text("Export .obj")')]);
    const lines = readFileSync(await download.path(), 'utf8').trim().split('\n');
    const verts = lines.filter(l => l.startsWith('v ')), faces = lines.filter(l => l.startsWith('f '));
    expect(lines.filter(l => l.startsWith('o '))).toEqual(['o Cube', 'o Cone']);
    expect([verts.length, faces.length]).toEqual([8 + 17, 6 + 17]);
    expect(Math.max(...faces.flatMap(l => l.split(' ').slice(1).map(Number)))).toBe(verts.length); // 1-based, across objects
    expect(Math.max(...verts.slice(0, 8).map(l => Number(l.split(' ')[3])))).toBe(2);
});

/** Reads the picture on screen: how many clearly different colours are in the middle of the viewport. */
async function visibleTones(page) {
    const png = await page.locator('.ed-view:visible').screenshot();
    return page.evaluate(async src => {
        const img = await createImageBitmap(await (await fetch(src)).blob());
        const ctx = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(img.width * 0.35, img.height * 0.2, img.width * 0.3, img.height * 0.5), tones = new Map();
        for (let i = 0; i < data.length; i += 4) { const k = [data[i], data[i + 1], data[i + 2]].map(v => v >> 4).join(); tones.set(k, (tones.get(k) || 0) + 1); }
        return [...tones.values()].filter(n => n > 1500).length;
    }, `data:image/png;base64,${png.toString('base64')}`);
}

for (const gpu of [true, false]) {
    test(`the cube is drawn ${gpu ? 'with WebGL' : 'without a graphics card'}`, async ({ openApp, page }) => {
        if (!gpu) await page.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type.startsWith('webgl') ? null : original.call(this, type, ...rest); };
        });
        const { get } = await sandbox(openApp);
        await page.waitForTimeout(200);
        expect(await get(() => !!sandboxEditor.renderer.gl)).toBe(gpu);
        expect(await visibleTones(page)).toBeGreaterThanOrEqual(4); // background and three differently lit sides
    });
}

test('without a graphics card the picture is the same, from every side and fast enough', async ({ openApp }) => {
    const { page } = await sandbox(openApp);
    const result = await page.evaluate(async () => {
        const make = noGpu => {
            const host = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;width:900px;height:600px' }));
            const original = HTMLCanvasElement.prototype.getContext;
            if (noGpu) HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type.startsWith('webgl') ? null : original.call(this, type, ...rest); };
            const ed = new Editor(host, { scene: { objects: [{ type: 'cube' }, { type: 'torus', loc: [2.4, 0, 0] }, { type: 'cone', loc: [-0.5, 2, 0.6], rot: [40, 0, 0] }] } });
            HTMLCanvasElement.prototype.getContext = original;
            return ed;
        };
        const gpu = make(false), soft = make(true), pixels = ed => {
            ed.draw();
            const c = Object.assign(document.createElement('canvas'), { width: 450, height: 250 }).getContext('2d');
            c.drawImage(ed.canvas, 0, 0, 450, 250);
            return c.getImageData(0, 0, 450, 250).data;
        };
        const different = [];
        let slowest = 0;
        for (let i = 0; i < 12; i++) {
            [gpu, soft].forEach(ed => { ed.view.yaw = i * 0.55; ed.view.pitch = Math.sin(i) * 0.9; });
            const a = pixels(gpu), start = performance.now(), b = pixels(soft);
            slowest = Math.max(slowest, performance.now() - start);
            let n = 0;
            for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 90) n++;
            different.push(n / (a.length / 4));
        }
        [gpu, soft].forEach(ed => { const { host } = ed; ed.destroy(); host.remove(); });
        return { gpuUsed: !!gpu.renderer.gl, softUsed: !soft.renderer.gl, worst: Math.max(...different), slowest };
    });
    console.log(`worst difference ${(result.worst * 100).toFixed(2)}%, slowest picture ${result.slowest.toFixed(0)} ms`);
    expect(result).toMatchObject({ gpuUsed: true, softUsed: true });
    expect(result.worst).toBeLessThan(0.002); // sorting whole triangles instead of pixels gives 0.009
    expect(result.slowest).toBeLessThan(400);
});

test('Ctrl + numpad pans, and the sidebar does not cover the pan and zoom buttons', async ({ openApp }) => {
    const { page, get, does } = await sandbox(openApp);
    await does('Ctrl+Numpad 4');
    expect(await get(() => [sandboxEditor.log.at(-1).op, Mesh.len(sandboxEditor.view.target) > 0.2])).toEqual(['pan', true]);
    await does('N');
    const nav = await page.locator('#sandbox-editor .ed-nav').boundingBox(), panel = await page.locator('#sandbox-editor .ed-panel').boundingBox();
    expect(nav.x + nav.width).toBeLessThanOrEqual(panel.x);
});

test('nothing is redrawn while nothing changes', async ({ openApp }) => {
    const { page, get } = await sandbox(openApp);
    await page.waitForTimeout(400);
    await get(() => { window.draws = 0; const draw = sandboxEditor.draw; sandboxEditor.draw = function () { window.draws++; return draw.call(this); }; });
    await page.waitForTimeout(400);
    expect(await get(() => window.draws)).toBe(0);
});

test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

    test('picking a colour says it was applied, and the view stays Solid like in Blender', async ({ openApp }) => {
        const { page, get } = await sandbox(openApp);
        await page.tap('.ed-tools button:has-text("View")');
        await page.tap('.ed-menu button:has-text("Sidebar")');
        await page.tap('[data-color="#ea7600"]');
        await expect(page.locator('.ed-status')).toHaveText('Color applied.');
        await expect(page.locator('.ed-status')).toBeInViewport({ ratio: 1 });
        expect(await get(() => [sandboxEditor.active.color, sandboxEditor.shading])).toEqual(['#ea7600', 'SOLID']);
        await expect(page.locator('.ed-status')).toContainText('Tap: select', { timeout: 5000 }); // goes away again
    });

    test('buttons, one-finger orbit, dragging a tool and pinch zoom', async ({ openApp }) => {
        const { page, get } = await sandbox(openApp);
        const box = await page.locator('.ed-gl:visible').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        const cdp = await page.context().newCDPSession(page);
        const touch = async (...path) => {
            for (const [i, points] of path.entries()) await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        };
        const slide = (dx, dy) => Array.from({ length: 6 }, (_, i) => [[cx + dx * i / 5, cy + dy * i / 5]]);
        const yaw = await get(() => sandboxEditor.view.yaw);
        await touch(...slide(100, 10));
        expect(await get(() => sandboxEditor.view.yaw)).toBeGreaterThan(yaw + 0.6);

        await page.tap('.ed-tools button:has-text("Grab")');
        await page.tap('.ed-tools [data-axis="Z"]');
        await touch(...slide(0, -80));
        await page.tap('.ed-tools button:has-text("Confirm")');
        const loc = await get(activeLoc);
        expect(loc[2]).toBeGreaterThan(0.8);
        expect(loc.slice(0, 2)).toEqual([0, 0]);

        const dist = await get(() => sandboxEditor.view.dist);
        await touch(...[40, 60, 80, 100].map(d => [[cx - d, cy], [cx + d, cy]]));
        expect(await get(() => sandboxEditor.view.dist)).toBeLessThan(dist * 0.6);
        expect(await get(() => scrollY)).toBe(0);
    });
});
