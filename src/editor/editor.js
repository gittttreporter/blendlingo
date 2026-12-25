/* ==================== 3D EDITOR ====================
   A small mesh editor with Blender's shortcuts. The same class runs the sandbox and the hands-on lessons.
   Objects: { name, mesh, loc, rot (3x3 rows), scale, subsurf, smooth, hidden, color, sel (selected vertices) } */
const Rot = {
    identity: () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    apply: (R, v) => R.map(row => Mesh.dot(row, v)),
    unapply: (R, v) => [0, 1, 2].map(c => R[0][c] * v[0] + R[1][c] * v[1] + R[2][c] * v[2]),
    multiply: (A, B) => A.map(row => [0, 1, 2].map(c => row[0] * B[0][c] + row[1] * B[1][c] + row[2] * B[2][c])),
    around([x, y, z], a) {
        const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
        return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]];
    },
    fromEuler: d => {
        const [x, y, z] = d.map(v => v * Math.PI / 180);
        return Rot.multiply(Rot.around([0, 0, 1], z), Rot.multiply(Rot.around([0, 1, 0], y), Rot.around([1, 0, 0], x)));
    },
    toEuler: R => [Math.atan2(R[2][1], R[2][2]), -Math.asin(Math.max(-1, Math.min(1, R[2][0]))), Math.atan2(R[1][0], R[0][0])].map(v => v * 180 / Math.PI + 0)
};

const ED_AXES = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
const ED_AXIS_COLORS = { X: [0.95, 0.33, 0.38], Y: [0.52, 0.8, 0.18], Z: [0.3, 0.58, 1] };
const ED_COLORS = ['#c8c8c8', '#ea7600', '#e5484d', '#58cc02', '#3b82f6', '#ffc800', '#ce82ff', '#8b5e3c'];
const ED_SHAPES = { Plane: 'plane', Cube: 'cube', 'UV Sphere': 'sphere', Cylinder: 'cylinder', Cone: 'cone', Torus: 'torus' };
const ED_VIEWS = {
    front: [0, 0, 'Front'], back: [Math.PI, 0, 'Back'], right: [-Math.PI / 2, 0, 'Right'], left: [Math.PI / 2, 0, 'Left'],
    top: [0, Math.PI / 2, 'Top'], bottom: [0, -Math.PI / 2, 'Bottom']
};
const ED_CAMERA = { yaw: -0.815, pitch: 0.455, dist: 10, target: [0, 0, 0] };

/** Every command: menu name, shortcut and the mode it needs. Methods are cmd_<id>. */
const ED_COMMANDS = {
    toggleMode: { name: 'Object / Edit Mode', key: 'Tab' },
    verts: { name: 'Vertex Select', key: '1', mode: 'EDIT' },
    edges: { name: 'Edge Select', key: '2', mode: 'EDIT' },
    faces: { name: 'Face Select', key: '3', mode: 'EDIT' },
    add: { name: 'Add', key: 'Shift+A' },
    grab: { name: 'Grab', key: 'G' },
    rotate: { name: 'Rotate', key: 'R' },
    scale: { name: 'Scale', key: 'S' },
    extrude: { name: 'Extrude', key: 'E', mode: 'EDIT' },
    inset: { name: 'Inset', key: 'I', mode: 'EDIT' },
    loopCut: { name: 'Loop Cut', key: 'Ctrl+R', mode: 'EDIT' },
    bevel: { name: 'Bevel', key: 'Ctrl+B', mode: 'EDIT' },
    fill: { name: 'Fill', key: 'F', mode: 'EDIT' },
    merge: { name: 'Merge', key: 'M', mode: 'EDIT' },
    separate: { name: 'Separate', key: 'P', mode: 'EDIT' },
    subdivide: { name: 'Subdivide', mode: 'EDIT' },
    duplicate: { name: 'Duplicate', key: 'Shift+D' },
    delete: { name: 'Delete', key: 'X' },
    join: { name: 'Join', key: 'Ctrl+J', mode: 'OBJECT' },
    hide: { name: 'Hide', key: 'H', mode: 'OBJECT' },
    unhide: { name: 'Show Hidden', key: 'Alt+H', mode: 'OBJECT' },
    apply: { name: 'Apply', key: 'Ctrl+A', mode: 'OBJECT' },
    clearLocation: { name: 'Clear Location', key: 'Alt+G', mode: 'OBJECT' },
    clearRotation: { name: 'Clear Rotation', key: 'Alt+R', mode: 'OBJECT' },
    clearScale: { name: 'Clear Scale', key: 'Alt+S', mode: 'OBJECT' },
    subsurf0: { name: 'Remove Subdivision', key: 'Ctrl+0' },
    subsurf1: { name: 'Subdivision Level 1', key: 'Ctrl+1' },
    subsurf2: { name: 'Subdivision Level 2', key: 'Ctrl+2' },
    subsurf3: { name: 'Subdivision Level 3', key: 'Ctrl+3' },
    smooth: { name: 'Shade Smooth', mode: 'OBJECT' },
    flat: { name: 'Shade Flat', mode: 'OBJECT' },
    selectAll: { name: 'Select All', key: 'A' },
    selectNone: { name: 'Select None', key: 'Alt+A' },
    invert: { name: 'Invert Selection', key: 'Ctrl+I' },
    box: { name: 'Box Select', key: 'B' },
    undo: { name: 'Undo', key: 'Ctrl+Z' },
    redo: { name: 'Redo', key: 'Ctrl+Shift+Z' },
    shading: { name: 'Shading', key: 'Z', view: true },
    xray: { name: 'Toggle X-Ray', key: 'Alt+Z', view: true },
    wire: { name: 'Toggle Wireframe', key: 'Shift+Z', view: true },
    front: { name: 'View Front', key: 'Numpad 1', view: true },
    right: { name: 'View Right', key: 'Numpad 3', view: true },
    top: { name: 'View Top', key: 'Numpad 7', view: true },
    back: { name: 'View Back', key: 'Ctrl+Numpad 1', view: true },
    left: { name: 'View Left', key: 'Ctrl+Numpad 3', view: true },
    bottom: { name: 'View Bottom', key: 'Ctrl+Numpad 7', view: true },
    ortho: { name: 'Perspective / Orthographic', key: 'Numpad 5', view: true },
    camera: { name: 'View Camera', key: 'Numpad 0', view: true },
    frameSelected: { name: 'Frame Selected', key: 'Numpad .', view: true },
    frameAll: { name: 'Frame All', key: 'Home', view: true },
    orbitLeft: { name: 'Orbit Left', key: 'Numpad 4', view: true },
    orbitRight: { name: 'Orbit Right', key: 'Numpad 6', view: true },
    orbitUp: { name: 'Orbit Up', key: 'Numpad 8', view: true },
    orbitDown: { name: 'Orbit Down', key: 'Numpad 2', view: true },
    panLeft: { name: 'Pan Left', key: 'Ctrl+Numpad 4', view: true },
    panRight: { name: 'Pan Right', key: 'Ctrl+Numpad 6', view: true },
    panUp: { name: 'Pan Up', key: 'Ctrl+Numpad 8', view: true },
    panDown: { name: 'Pan Down', key: 'Ctrl+Numpad 2', view: true },
    sidebar: { name: 'Sidebar', key: 'N', view: true },
    toolbar: { name: 'Toolbar', key: 'T', view: true },
    search: { name: 'Search', key: 'F3', view: true },
    render: { name: 'Render Image', key: 'F12', view: true },
    more: { name: 'More' },
    views: { name: 'View', view: true }
};
const ED_KEYS = Object.fromEntries(Object.entries(ED_COMMANDS).filter(([, c]) => c.key).map(([id, c]) => [c.key, id]));
Object.assign(ED_KEYS, { Delete: 'delete', '+': 'zoomIn', '-': 'zoomOut' });

class Editor {
    /**
     * host: element to fill. scene: see setScene(). onChange(ed): called after every finished action.
     */
    constructor(host, { scene = null, onChange = () => {}, label = '3D editor' } = {}) {
        this.host = host;
        this.onChange = onChange;
        host.innerHTML = `
            <div class="flex flex-col gap-2 h-full min-h-0">
                <div class="ed-view relative flex-1 min-h-0 rounded-2xl overflow-hidden border border-[#3b3b42] bg-[#393939] select-none">
                    <canvas class="ed-gl absolute inset-0 w-full h-full touch-none" tabindex="0" role="application" aria-label="${esc(label)}"></canvas>
                    <canvas class="ed-2d absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true"></canvas>
                    <div class="ed-modes absolute top-2 left-2 right-24 flex flex-wrap gap-1.5 pointer-events-none"></div>
                    <div class="ed-readout hidden absolute left-2 bottom-11 sm:bottom-9 px-2.5 py-1 rounded-lg bg-[#161618] border border-[#ea7600]/60 text-[#ffb060] text-xs font-mono font-extrabold pointer-events-none"></div>
                    <div class="ed-nav absolute right-2 top-[94px] flex gap-1.5">${[['pan', 'hand'], ['zoom', 'zoom-in']].map(([nav, icon]) => `<button type="button" data-nav="${nav}" title="${esc(t(`ed_nav_${nav}`))}" aria-label="${esc(t(`ed_nav_${nav}`))}" class="touch-none w-9 h-9 rounded-full flex items-center justify-center bg-[#232327]/85 hover:bg-[#3b3b44] border border-[#55555e] text-gray-100 ${nav === 'pan' ? 'cursor-grab' : 'cursor-ns-resize'}">${iconHtml(icon, 'w-4 h-4')}</button>`).join('')}</div>
                    <div class="ed-panel hidden absolute right-2 top-28 w-48 max-h-[calc(100%-9.5rem)] overflow-y-auto rounded-xl bg-[#232327] border border-[#55555e] p-3 text-xs text-gray-200 shadow-xl"></div>
                    <div class="ed-menu hidden absolute z-10 min-w-[190px] max-h-full overflow-y-auto rounded-xl bg-[#1d1d20] border border-[#55555e] shadow-2xl p-1.5"></div>
                    <div class="ed-status absolute bottom-0 inset-x-0 px-3 py-1.5 bg-[#1d1d20] text-[11px] leading-snug font-bold text-gray-200 pointer-events-none"></div>
                </div>
                <div class="ed-tools shrink-0 flex sm:flex-wrap gap-1.5 overflow-x-auto sm:overflow-visible pb-1 [&>button]:shrink-0"></div>
            </div>`;
        const $ = name => host.querySelector(`.ed-${name}`);
        [this.canvas, this.overlay, this.modesEl, this.readoutEl, this.panelEl, this.menuEl, this.statusEl, this.toolsEl, this.navEl] =
            ['gl', '2d', 'modes', 'readout', 'panel', 'menu', 'status', 'tools', 'nav'].map($);
        this.renderer = new TriangleRenderer(this.canvas);
        this.renderer.onRestore = () => this.request();
        this.touch = window.matchMedia('(pointer: coarse)').matches;
        this.pointers = new Map();
        this.mouse = null; // last mouse position inside the canvas
        this.pointer = null; // last mouse position anywhere; tools measure from here
        this.showTools = true;
        this.showPanel = false;
        this.locked = false; // true: only looking around is allowed
        this.setScene(scene);
        this.bind();
        this.resizer = new ResizeObserver(() => this.request());
        this.resizer.observe(this.canvas);
    }

    destroy() {
        this.dead = true;
        this.abort.abort();
        this.resizer.disconnect();
        cancelAnimationFrame(this.frame);
        this.renderer.dispose();
        this.host.innerHTML = '';
    }

    /* ==================== SCENE ==================== */

    makeObject({ type = 'cube', name, mesh, loc = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], subsurf = 0, smooth = false, hidden = false, color = ED_COLORS[0], sel } = {}) {
        const shape = mesh || Mesh.primitives[type]();
        return {
            name: name || this.freeName(Object.keys(ED_SHAPES).find(k => ED_SHAPES[k] === type) || 'Mesh'),
            mesh: shape, loc: [...loc], rot: Array.isArray(rot[0]) ? rot : Rot.fromEuler(rot), scale: [...scale], subsurf, smooth, hidden, color,
            sel: sel || shape.verts.map((_, i) => i)
        };
    }

    freeName(base) {
        const used = new Set((this.objects || []).map(o => o.name)), root = base.replace(/\.\d+$/, '');
        for (let i = 0; ; i++) {
            const name = i ? `${root}.${String(i).padStart(3, '0')}` : root;
            if (!used.has(name)) return name;
        }
    }

    /** scene: { objects: [{ type, loc, rot (degrees), scale, ... }], ghosts, mode, select, selected: [index], view } */
    setScene(scene) {
        const s = scene || { objects: [{ type: 'cube' }] };
        this.objects = [];
        (s.objects || []).forEach(o => this.objects.push(this.makeObject(o)));
        this.ghosts = (s.ghosts || []).map(g => this.makeObject(g));
        this.selected = new Set((s.selected || [this.objects.length - 1]).map(i => this.objects[i]).filter(Boolean));
        this.active = [...this.selected].at(-1) || null;
        this.mode = 'OBJECT';
        this.select = s.select || 'VERT';
        this.sel = new Set(); // selected vertices, edges or faces in Edit Mode
        this.modal = null;
        this.log = []; // finished actions, used to check lesson goals
        this.undoStack = [];
        this.redoStack = [];
        this.shading = 'SOLID';
        this.xray = false;
        this.rendering = false;
        this.view = { yaw: -0.7, pitch: 0.45, dist: 9, target: [0, 0, 0], ortho: false, name: 'User', ...s.view };
        this.tween = null;
        this.closeMenu();
        if (s.mode === 'EDIT') this.enterEdit();
        this.refresh();
        if (!s.view) this.fitView(s.room);
    }

    /** Moves back just far enough to see all objects and green targets. room: further points to keep in view. */
    fitView(room = []) {
        const points = [...this.objects, ...this.ghosts].flatMap(o => this.worldVerts(o)).concat(room);
        if (!points.length) return;
        const range = i => [Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i]))];
        this.view.target = [0, 1, 2].map(range).map(([lo, hi]) => (lo + hi) / 2);
        // Clear of the mode buttons at the top and the status line at the bottom
        const fits = () => { const c = this.updateCamera(); return points.every(p => { const [x, y] = this.project(p); return x > 16 && x < c.w - 16 && y > 48 && y < c.h - 44; }); };
        while (!fits() && this.view.dist < 40) this.view.dist *= 1.06;
        this.request();
    }

    /** Plain data for saving. */
    exportScene() {
        return { objects: this.objects.map(o => ({ ...o, sel: undefined })), selected: [...this.selected].map(o => this.objects.indexOf(o)) };
    }

    snapshot() {
        return JSON.stringify({
            objects: this.objects, selected: [...this.selected].map(o => this.objects.indexOf(o)), active: this.objects.indexOf(this.active),
            mode: this.mode, select: this.select, sel: [...this.sel], log: this.log
        });
    }

    restore(text) {
        const s = JSON.parse(text);
        this.objects = s.objects;
        this.selected = new Set(s.selected.map(i => this.objects[i]));
        this.active = this.objects[s.active] || null;
        Object.assign(this, { mode: s.mode, select: s.select, sel: new Set(s.sel), log: s.log });
    }

    /** Runs an action as one undo step. */
    commit(op, action, detail = {}) {
        const before = this.snapshot();
        if (action() === false) return;
        this.finish(before, op, detail);
    }

    finish(before, op, detail = {}) {
        this.undoStack.push(before);
        if (this.undoStack.length > 60) this.undoStack.shift();
        this.redoStack = [];
        this.note(op, detail);
    }

    note(op, detail = {}) {
        this.log.push({ op, ...detail });
        this.refresh();
        this.onChange(this);
    }

    /** Has this action been done (and not undone)? */
    did(op, test = () => true) {
        return this.log.some(entry => entry.op === op && test(entry));
    }

    toWorld(o, p) {
        return Mesh.add(Rot.apply(o.rot, [p[0] * o.scale[0], p[1] * o.scale[1], p[2] * o.scale[2]]), o.loc);
    }

    toLocal(o, p) {
        const q = Rot.unapply(o.rot, Mesh.sub(p, o.loc));
        return q.map((v, i) => v / (Math.abs(o.scale[i]) < 1e-6 ? 1e-6 : o.scale[i]));
    }

    worldVerts(o) { return o.mesh.verts.map(v => this.toWorld(o, v)); }

    /** Does some object sit on ghost i? Compares corners, so symmetric rotations count too. */
    onGhost(i, tolerance = 0.25) {
        const goal = this.worldVerts(this.ghosts[i]);
        return this.objects.some(o => {
            if (o.hidden || o.mesh.verts.length < goal.length) return false;
            const verts = this.worldVerts(o);
            return goal.every(g => verts.some(v => Mesh.len(Mesh.sub(v, g)) < tolerance));
        });
    }

    /* ==================== SELECTION ==================== */

    get mesh() { return this.active.mesh; }

    selectedVerts() {
        if (this.select === 'VERT') return new Set(this.sel);
        if (this.select === 'EDGE') return new Set([...this.sel].flatMap(Mesh.edgeVerts));
        return new Set([...this.sel].flatMap(f => this.mesh.faces[f] || []));
    }

    selectedFaces() {
        if (this.select === 'FACE') return new Set(this.sel);
        const verts = this.selectedVerts();
        return new Set(this.mesh.faces.map((_, i) => i).filter(i => this.mesh.faces[i].every(v => verts.has(v))));
    }

    selectedEdges() {
        if (this.select === 'EDGE') return new Set(this.sel);
        const verts = this.selectedVerts(), faces = this.selectedFaces();
        return new Set([...Mesh.topology(this.mesh)].filter(([, e]) => (this.select === 'FACE' ? e.faces.some(f => faces.has(f)) : verts.has(e.a) && verts.has(e.b))).map(([k]) => k));
    }

    /** Selects elements given as vertices, in the current select mode. */
    selectVerts(verts) {
        this.sel = new Set(verts);
        const mode = this.select;
        this.select = 'VERT';
        if (mode === 'FACE') this.sel = this.selectedFaces();
        if (mode === 'EDGE') this.sel = this.selectedEdges();
        this.select = mode;
    }

    setSelectMode(mode) {
        const verts = this.selectedVerts();
        this.select = mode;
        this.selectVerts(verts);
    }

    enterEdit() {
        if (!this.active) return this.say('ed_need_sel');
        this.selected = new Set([this.active]);
        this.mode = 'EDIT';
        this.selectVerts(this.active.sel || []);
    }

    leaveEdit() {
        this.active.sel = [...this.selectedVerts()];
        this.mode = 'OBJECT';
    }

    /** Puts a new mesh on the active object and selects the given vertices or faces. */
    replaceMesh(mesh, { verts, faces }) {
        this.active.mesh = mesh;
        this.selectVerts(faces ? [...faces].flatMap(f => mesh.faces[f]) : verts || []);
        if (faces && this.select === 'FACE') this.sel = new Set(faces);
    }

    /* ==================== CAMERA ==================== */

    get size() { return { w: this.canvas.clientWidth || 1, h: this.canvas.clientHeight || 1 }; }

    updateCamera() {
        const { yaw, pitch, dist, target } = this.view, { w, h } = this.size;
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        this.cam = {
            right: [cy, -sy, 0], up: [sy * sp, cy * sp, cp], back: [-sy * cp, -cy * cp, sp],
            focal: Math.min(w, h * 1.4) * 1.25, w, h, dist, target, ortho: this.view.ortho
        };
        this.cam.eye = Mesh.add(target, Mesh.mul(this.cam.back, dist));
        return this.cam;
    }

    /** World point -> [right, up, distance] as seen from the camera. */
    toCamera(p) {
        const c = this.cam, d = Mesh.sub(p, c.target);
        return [Mesh.dot(d, c.right), Mesh.dot(d, c.up), c.dist - Mesh.dot(d, c.back)];
    }

    toScreen([x, y, z]) {
        const c = this.cam, k = c.focal / (c.ortho ? c.dist : Math.max(0.1, z));
        return [c.w / 2 + x * k, c.h / 2 - y * k, z];
    }

    /** World point -> [x, y] in canvas pixels, plus its distance. */
    project(p) { return this.toScreen(this.toCamera(p)); }

    metresPerPixel(p) {
        const c = this.cam;
        return (c.ortho ? c.dist : Math.max(0.1, this.toCamera(p)[2])) / c.focal;
    }

    moveView(to, name = 'User') {
        const from = { ...this.view }, turns = Math.round((from.yaw - (to.yaw ?? from.yaw)) / (2 * Math.PI)) * 2 * Math.PI;
        const goal = { ...from, ...to, name };
        goal.yaw = (to.yaw ?? from.yaw) + (to.yaw === undefined ? 0 : turns);
        this.view.ortho = goal.ortho;
        this.view.name = name;
        if (prefersReducedMotion()) { this.view = goal; return this.request(); }
        this.tween = { from, goal, start: performance.now() };
        this.request();
    }

    stepTween() {
        const { from, goal, start } = this.tween, t = Math.min(1, (performance.now() - start) / 200), k = t * t * (3 - 2 * t);
        ['yaw', 'pitch', 'dist'].forEach(key => { this.view[key] = from[key] + (goal[key] - from[key]) * k; });
        this.view.target = Mesh.lerp(from.target, goal.target, k);
        if (t >= 1) { this.view = goal; this.tween = null; }
    }

    orbit(dx, dy) {
        this.tween = null;
        const v = this.view;
        if (v.name !== 'User') { v.name = 'User'; v.ortho = v.userOrtho || false; }
        v.yaw += dx * 0.009;
        v.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, v.pitch + dy * 0.009));
        this.request();
    }

    pan(dx, dy) {
        this.tween = null;
        this.updateCamera();
        const k = this.metresPerPixel(this.view.target);
        this.view.target = Mesh.add(this.view.target, Mesh.add(Mesh.mul(this.cam.right, -dx * k), Mesh.mul(this.cam.up, dy * k)));
        this.request();
    }

    zoom(factor) {
        this.tween = null;
        this.view.dist = Math.max(1, Math.min(80, this.view.dist * factor));
        this.request();
    }

    frame3D(points) {
        if (!points.length) return;
        const lo = [0, 1, 2].map(i => Math.min(...points.map(p => p[i]))), hi = [0, 1, 2].map(i => Math.max(...points.map(p => p[i])));
        const radius = Math.max(0.5, Mesh.len(Mesh.sub(hi, lo)) / 2);
        this.updateCamera();
        this.moveView({ target: Mesh.lerp(lo, hi, 0.5), dist: Math.max(1.5, radius * 2.6 * this.cam.focal / Math.min(this.cam.w, this.cam.h) + radius * 0.4) }, this.view.name);
    }

    /* ==================== PICKING ==================== */

    /** Nearest face under a canvas point: { object, face, z }, or null. */
    pickFace(x, y, objects = this.objects) {
        let best = null;
        objects.filter(o => !o.hidden).forEach(o => {
            const pts = this.worldVerts(o).map(p => this.project(p));
            o.mesh.faces.forEach((f, face) => {
                const poly = f.map(i => pts[i]);
                if (!this.view.ortho && poly.some(p => p[2] < 0.1)) return;
                const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
                if (x < Math.min(...xs) || x > Math.max(...xs) || y < Math.min(...ys) || y > Math.max(...ys)) return;
                Mesh.triangulate(f.map(i => o.mesh.verts[i])).forEach(t => {
                    const [a, b, c] = t.map(i => poly[i]);
                    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
                    if (Math.abs(area) < 1e-6) return;
                    const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
                    if (u < 0 || v < 0 || u + v > 1) return;
                    const z = this.view.ortho ? a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]) : 1 / (1 / a[2] + u * (1 / b[2] - 1 / a[2]) + v * (1 / c[2] - 1 / a[2]));
                    if (!best || z < best.z) best = { object: o, face, z };
                });
            });
        });
        return best;
    }

    seesThrough() { return this.xray || this.shading === 'WIREFRAME'; }

    /** Nearest vertex or edge of the edited mesh, skipping what is hidden behind faces. */
    pickElement(x, y, kind, reach = this.touch ? 30 : 16) {
        const pts = this.worldVerts(this.active).map(p => this.project(p));
        const front = this.seesThrough() ? null : this.pickFace(x, y, [this.active]);
        const visible = z => !front || z <= front.z + this.view.dist * 0.03;
        let best = null;
        const offer = (id, distance, z) => { if (distance < reach && visible(z) && (!best || distance < best.distance)) best = { id, distance }; };
        if (kind === 'VERT') pts.forEach((p, i) => offer(i, Math.hypot(p[0] - x, p[1] - y), p[2]));
        else Mesh.topology(this.mesh).forEach(({ a, b }, key) => {
            const p = pts[a], q = pts[b], dx = q[0] - p[0], dy = q[1] - p[1];
            const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
            offer(key, Math.hypot(p[0] + t * dx - x, p[1] + t * dy - y), p[2] + t * (q[2] - p[2]));
        });
        return best ? best.id : null;
    }

    /** A plain click: selects what is under the pointer, or nothing. */
    click(x, y, extend = false) {
        this.updateCamera();
        if (this.mode === 'OBJECT') {
            const hit = this.pickFace(x, y)?.object || null;
            this.commit('select', () => {
                if (!extend) this.selected.clear();
                if (hit) {
                    if (extend && this.selected.has(hit) && this.active === hit) this.selected.delete(hit);
                    else this.selected.add(hit);
                    this.active = this.selected.has(hit) ? hit : [...this.selected].at(-1) || null;
                } else if (!extend) this.active = null;
            });
            return;
        }
        const id = this.select === 'FACE' ? this.pickFace(x, y, [this.active])?.face ?? null : this.pickElement(x, y, this.select);
        this.commit('select', () => {
            if (id === null) { if (!extend) this.sel.clear(); }
            else if (extend) { if (!this.sel.delete(id)) this.sel.add(id); }
            else this.sel = new Set([id]);
        });
    }

    selectBox(x0, y0, x1, y1) {
        this.updateCamera();
        const inside = p => p[0] >= Math.min(x0, x1) && p[0] <= Math.max(x0, x1) && p[1] >= Math.min(y0, y1) && p[1] <= Math.max(y0, y1);
        this.commit('box', () => {
            if (this.mode === 'OBJECT') {
                this.objects.filter(o => !o.hidden && this.worldVerts(o).some(v => inside(this.project(v)))).forEach(o => { this.selected.add(o); this.active = o; });
                return;
            }
            const world = this.worldVerts(this.active), shown = this.seesThrough() ? null : this.frontFacing(this.active);
            const verts = new Set(world.map((_, i) => i).filter(i => inside(this.project(world[i])) && (!shown || shown.has(i))));
            this.selectVerts([...this.selectedVerts(), ...verts]);
        });
    }

    /** Vertices that belong to at least one face turned towards the camera. */
    frontFacing(o) {
        const world = this.worldVerts(o), out = new Set();
        o.mesh.faces.forEach(f => {
            const pts = f.map(i => world[i]), n = Mesh.polygonNormal(pts);
            const towards = this.view.ortho ? this.cam.back : Mesh.sub(this.cam.eye, pts[0]);
            if (Mesh.dot(n, towards) > 0) f.forEach(i => out.add(i));
        });
        return out;
    }

    /* ==================== MODAL TOOLS (follow the mouse until confirmed) ==================== */

    /** Common setup. update(modal) recomputes the scene from the state saved in modal. */
    startModal(op, options) {
        this.updateCamera();
        this.closeMenu();
        this.modal = { op, before: this.snapshot(), num: '', axis: null, local: false, exclude: false, dx: 0, dy: 0, angle: 0, factor: 1, radial: 0, last: this.pointer, ...options };
        this.modal.update();
        this.refresh();
    }

    pivotPoint() {
        if (this.mode === 'EDIT') return Mesh.average([...this.selectedVerts()].map(i => this.toWorld(this.active, this.mesh.verts[i])));
        return Mesh.average([...this.selected].map(o => o.loc));
    }

    hasSelection() {
        if (this.mode === 'EDIT' ? this.sel.size : this.selected.size) return true;
        this.say('ed_need_sel');
        return false;
    }

    startTransform(op, { name = op, before, normal = null } = {}) {
        if (!this.hasSelection()) return;
        const pivot = this.pivotPoint(), edit = this.mode === 'EDIT';
        const items = edit
            ? [...this.selectedVerts()].map(i => ({ i, world: this.toWorld(this.active, this.mesh.verts[i]) }))
            : [...this.selected].map(o => ({ o, loc: [...o.loc], rot: o.rot, scale: [...o.scale] }));
        const base = edit ? this.mesh : null;
        this.startModal(op, {
            name, pivot, normal, ...(before && { before }),
            update: () => {
                const m = this.modal, map = this.transformFor(m);
                if (edit) {
                    const verts = base.verts.map(v => v);
                    items.forEach(({ i, world }) => { verts[i] = this.toLocal(this.active, map.point(world)); });
                    this.active.mesh = { verts, faces: base.faces };
                } else {
                    items.forEach(({ o, loc, rot, scale }) => {
                        o.loc = map.point(loc);
                        o.rot = map.rot ? Rot.multiply(map.rot, rot) : rot;
                        o.scale = map.scale ? scale.map((s, i) => s * map.scale[i]) : scale;
                    });
                }
            }
        });
    }

    axisVector(m) {
        if (m.axis) return m.local && this.active ? Rot.apply(this.active.rot, ED_AXES[m.axis]) : ED_AXES[m.axis];
        return m.normal;
    }

    typed(m) {
        const v = parseFloat(m.num);
        return m.num && Number.isFinite(v) ? v : null;
    }

    /** Pixels moved -> metres along a direction, following it on screen. */
    along(m, dir) {
        const a = this.project(m.pivot), b = this.project(Mesh.add(m.pivot, Mesh.mul(dir, 0.01)));
        const ax = (b[0] - a[0]) * 100, ay = (b[1] - a[1]) * 100, l2 = ax * ax + ay * ay;
        const k = this.metresPerPixel(m.pivot);
        if (l2 * k * k < 0.02) return -m.dy * k; // pointing at the camera: use up/down
        const s = (m.dx * ax + m.dy * ay) / l2;
        // Perspective: things further away move fewer pixels per metre
        const depth = this.toCamera(m.pivot)[2], perMetre = this.cam.ortho ? 0 : -Mesh.dot(dir, this.cam.back) / depth;
        return s / Math.max(0.15, 1 - s * perMetre);
    }

    transformFor(m) {
        const number = this.typed(m), dir = this.axisVector(m), { right, up, back } = this.cam;
        const snap = (v, step) => (m.snap ? Math.round(v / step) * step : v);
        if (m.op === 'grab') {
            let move;
            if (dir && !m.exclude) {
                m.value = number ?? snap(this.along(m, dir), 1);
                move = Mesh.mul(dir, m.value);
            } else if (number !== null) {
                m.value = number;
                move = Mesh.mul(ED_AXES[m.axis === 'X' ? 'Y' : 'X'], number);
            } else {
                const k = this.metresPerPixel(m.pivot);
                move = Mesh.add(Mesh.mul(right, m.dx * k), Mesh.mul(up, -m.dy * k));
                if (m.exclude) {
                    // Slide on the plane under the pointer: follow the line of sight down to the plane
                    const ray = this.cam.ortho ? back : Mesh.norm(Mesh.sub(this.cam.eye, Mesh.add(m.pivot, move)));
                    const facing = Mesh.dot(ray, dir);
                    if (Math.abs(facing) > 0.12) move = Mesh.sub(move, Mesh.mul(ray, Mesh.dot(move, dir) / facing));
                    move = Mesh.sub(move, Mesh.mul(dir, Mesh.dot(move, dir)));
                }
                move = move.map(v => snap(v, 1));
                m.value = Mesh.len(move);
            }
            m.text = dir && !m.exclude ? `${m.value.toFixed(2)} m` : move.map(v => v.toFixed(2)).join(', ') + ' m';
            return { point: p => Mesh.add(p, move) };
        }
        if (m.op === 'rotate') {
            const axis = dir || back;
            const angle = number ?? snap((Mesh.dot(axis, back) < 0 ? -1 : 1) * m.angle * 180 / Math.PI, 5);
            m.value = angle;
            m.text = `${angle.toFixed(1)}°`;
            const R = Rot.around(Mesh.norm(axis), angle * Math.PI / 180);
            return { point: p => Mesh.add(m.pivot, Rot.apply(R, Mesh.sub(p, m.pivot))), rot: R };
        }
        const f = number ?? snap(m.factor, 0.1);
        m.value = f;
        m.text = f.toFixed(3);
        const factors = ['X', 'Y', 'Z'].map(a => (!m.axis || (a === m.axis) !== m.exclude ? f : 1));
        const R = m.local && this.active ? this.active.rot : Rot.identity();
        return {
            point: p => Mesh.add(m.pivot, Rot.apply(R, Rot.unapply(R, Mesh.sub(p, m.pivot)).map((v, i) => v * factors[i]))),
            scale: factors
        };
    }

    startAmount(op, name, compute) {
        const base = this.mesh, pivot = this.pivotPoint();
        const size = this.active.scale.reduce((sum, v) => sum + Math.abs(v), 0) / 3 || 1; // widths are typed in metres
        this.startModal(op, {
            name, pivot,
            update: () => {
                const m = this.modal, pixels = op === 'inset' ? -m.radial : m.radial;
                const wanted = Math.max(0, this.typed(m) ?? pixels * this.metresPerPixel(pivot));
                const result = compute(base, wanted / size);
                m.value = (result?.amount ?? 0) * size;
                m.text = `${m.value.toFixed(3)} m`;
                if (result) this.replaceMesh(result.mesh, result);
            }
        });
    }

    startLoopCut() {
        this.startModal('loopCut', {
            name: 'Loop Cut', stage: 'pick', cuts: 1, ring: null, slide: 0, base: this.mesh, pivot: this.active.loc,
            update: () => {
                const m = this.modal;
                m.text = `${m.cuts} ×${m.stage === 'slide' ? ` · ${m.slide.toFixed(2)}` : ''}`;
                if (m.stage !== 'slide') return;
                m.slide = Math.max(-1, Math.min(1, this.typed(m) ?? m.slide));
                m.value = m.slide;
                const { mesh, edges } = Mesh.loopCut(m.base, m.ring, m.cuts, m.slide);
                this.active.mesh = mesh;
                this.sel = new Set(edges);
                this.select = 'EDGE';
            }
        });
        if (this.mouse) this.hoverRing(...this.mouse);
    }

    hoverRing(x, y) {
        const m = this.modal;
        const key = this.pickElement(x, y, 'EDGE', 60);
        m.edge = key ? Mesh.edgeVerts(key) : null;
        m.ring = key ? Mesh.edgeRing(m.base, key) : null;
        if (m.ring) m.edge = m.ring.pairs.find(p => Mesh.edgeKey(...p) === key);
        this.request();
    }

    pointerInModal(x, y, e = {}) {
        const m = this.modal;
        m.snap = !!e.ctrlKey;
        if (m.stage === 'pick') { this.hoverRing(x, y); return; }
        if (m.last) {
            const fine = e.shiftKey ? 0.1 : 1, dx = (x - m.last[0]) * fine, dy = (y - m.last[1]) * fine;
            m.dx += dx;
            m.dy += dy;
            const c = this.project(m.pivot), px = m.last[0] - c[0], py = m.last[1] - c[1];
            const r0 = Math.max(8, Math.hypot(px, py)), r1 = Math.max(8, Math.hypot(px + dx, py + dy));
            let turn = Math.atan2(-(py + dy), px + dx) - Math.atan2(-py, px);
            if (turn > Math.PI) turn -= 2 * Math.PI;
            if (turn < -Math.PI) turn += 2 * Math.PI;
            m.angle += turn;
            m.factor *= r1 / r0;
            m.radial += r1 - r0;
            if (m.stage === 'slide') {
                const [a, b] = m.edge.map(i => this.project(this.toWorld(this.active, m.base.verts[i])));
                const ex = b[0] - a[0], ey = b[1] - a[1];
                m.slide += 2 * (dx * ex + dy * ey) / (ex * ex + ey * ey || 1);
            }
        }
        m.last = [x, y];
        m.update();
        this.showReadout();
        this.request();
    }

    confirm() {
        const m = this.modal;
        if (!m) return;
        if (m.stage === 'pick') {
            if (!m.ring) { this.say('ed_need_quad'); return; }
            m.stage = 'slide';
            m.num = '';
            m.last = this.pointer;
            m.update();
            this.refresh();
            return;
        }
        this.modal = null;
        this.finish(m.before, m.op === 'grab' && m.name !== 'Grab' ? m.name.toLowerCase() : m.op, {
            value: m.value, axis: m.axis, exclude: m.exclude, cuts: m.cuts, normal: m.normal || undefined
        });
    }

    cancel() {
        const m = this.modal;
        if (!m) return;
        this.modal = null;
        this.restore(m.before);
        this.refresh();
    }

    setAxis(axis, exclude) {
        const m = this.modal;
        if (!m || !['grab', 'rotate', 'scale'].includes(m.op)) return;
        // First press: global axis, second: local axis, third: free again
        if (m.axis === axis && m.exclude === exclude) {
            if (m.local) Object.assign(m, { axis: null, local: false, exclude: false });
            else m.local = true;
        } else Object.assign(m, { axis, local: false, exclude });
        m.update();
        this.refresh();
    }

    setCuts(n) {
        this.modal.cuts = Math.max(1, Math.min(12, n));
        this.modal.update();
        this.refresh();
    }

    modalKey(k) {
        const m = this.modal;
        const digit = /^Numpad (\d|\.)$/.exec(k)?.[1] ?? (/^[\d.]$/.test(k) ? k : k === ',' ? '.' : null);
        const axis = /^(Shift\+)?([XYZ])$/.exec(k);
        if (k === 'Enter' || k === 'Spacebar') this.confirm();
        else if (k === 'Escape') this.cancel();
        else if (axis) this.setAxis(axis[2], !!axis[1]);
        else if (m.stage === 'pick' && /^[1-9]$/.test(digit)) this.setCuts(Number(digit));
        else if (digit !== null || k === '-' || k === 'Backspace') {
            if (k === '-') m.num = m.num.startsWith('-') ? m.num.slice(1) : `-${m.num}`;
            else if (k === 'Backspace') m.num = m.num.slice(0, -1);
            else if (digit !== '.' || !m.num.includes('.')) m.num += digit;
            m.update();
            this.refresh();
        }
    }

    /* ==================== COMMANDS ==================== */

    run(id) {
        const c = ED_COMMANDS[id];
        if (id === 'zoomIn' || id === 'zoomOut') { this.zoom(id === 'zoomIn' ? 0.85 : 1.18); this.note('zoom'); return; }
        if (!c || (this.locked && !c.view)) return;
        if (c.mode && c.mode !== this.mode) { this.say(c.mode === 'EDIT' ? 'ed_need_edit' : 'ed_need_object'); return; }
        this[`cmd_${id}`]();
        this.request();
    }

    cmd_toggleMode() {
        if (!this.active) { this.say('ed_need_sel'); return; }
        this.commit('mode', () => (this.mode === 'EDIT' ? this.leaveEdit() : this.enterEdit()));
    }
    cmd_verts() { this.commit('selectMode', () => this.setSelectMode('VERT')); }
    cmd_edges() { this.commit('selectMode', () => this.setSelectMode('EDGE')); }
    cmd_faces() { this.commit('selectMode', () => this.setSelectMode('FACE')); }

    cmd_add() {
        this.openMenu('Add', Object.entries(ED_SHAPES).map(([label, type]) => ({ label, run: () => this.addShape(type) })));
    }

    addShape(type) {
        this.commit('add', () => {
            if (this.mode === 'EDIT') {
                const extra = Mesh.primitives[type](), n = this.mesh.verts.length;
                this.active.mesh = { verts: [...this.mesh.verts, ...extra.verts], faces: [...this.mesh.faces, ...extra.faces.map(f => f.map(v => v + n))] };
                this.selectVerts(extra.verts.map((_, i) => n + i));
                return;
            }
            const o = this.makeObject({ type });
            this.objects.push(o);
            this.selected = new Set([o]);
            this.active = o;
        }, { type });
    }

    cmd_grab() { this.startTransform('grab', { name: 'Grab' }); }
    cmd_rotate() { this.startTransform('rotate', { name: 'Rotate' }); }
    cmd_scale() { this.startTransform('scale', { name: 'Scale' }); }

    cmd_extrude() {
        if (!this.hasSelection()) return;
        const before = this.snapshot(), faces = this.selectedFaces(), edges = this.selectedEdges();
        let normal = null;
        if (faces.size) {
            const out = Rot.apply(this.active.rot, Mesh.norm(Mesh.average([...faces].map(f => Mesh.faceNormal(this.mesh, f))).map((v, i) => v / this.active.scale[i])));
            normal = Mesh.len(out) > 0.5 ? Mesh.norm(out) : null;
            const r = Mesh.extrudeFaces(this.mesh, faces);
            this.replaceMesh(r.mesh, this.select === 'FACE' ? { faces: r.faces } : { verts: r.moved });
        } else if (edges.size) {
            const r = Mesh.extrudeEdges(this.mesh, edges);
            this.replaceMesh(r.mesh, { verts: r.moved });
            if (this.select === 'EDGE') this.sel = r.edges;
        } else { this.say('ed_need_face'); return; }
        this.startTransform('grab', { name: 'Extrude', before, normal });
    }

    cmd_inset() {
        const faces = this.selectedFaces();
        if (!faces.size) { this.say('ed_need_face'); return; }
        this.startAmount('inset', 'Inset', (base, w) => Mesh.insetFaces(base, faces, w));
    }

    cmd_bevel() {
        const edges = this.selectedEdges();
        if (!edges.size) { this.say('ed_need_edge'); return; }
        this.startAmount('bevel', 'Bevel', (base, w) => (w > 0.0005 ? Mesh.bevelEdges(base, edges, w) : { mesh: base, verts: [...edges].flatMap(Mesh.edgeVerts), amount: 0 }));
    }

    cmd_loopCut() { this.startLoopCut(); }

    cmd_fill() {
        const r = Mesh.fill(this.mesh, this.selectedVerts());
        if (!r) { this.say('ed_need_fill'); return; }
        this.commit('fill', () => this.replaceMesh(r.mesh, r));
    }

    cmd_merge() {
        if (!this.hasSelection()) return;
        this.openMenu('Merge', [
            { label: 'At Center', run: () => this.commit('merge', () => { const r = Mesh.mergeAtCenter(this.mesh, this.selectedVerts()); this.replaceMesh(r.mesh, r); }, { type: 'center' }) },
            { label: 'By Distance', run: () => {
                const r = Mesh.mergeByDistance(this.mesh, this.selectedVerts());
                this.commit('merge', () => this.replaceMesh(r.mesh, r), { type: 'distance', removed: r.removed });
                this.say('ed_merged', { n: r.removed });
            } }
        ]);
    }

    cmd_separate() {
        const faces = this.selectedFaces();
        if (!faces.size || faces.size === this.mesh.faces.length) { this.say('ed_need_face'); return; }
        this.commit('separate', () => {
            const o = this.active, rest = new Set(o.mesh.faces.map((_, i) => i).filter(i => !faces.has(i)));
            this.objects.push(this.makeObject({ ...o, name: this.freeName(o.name), mesh: Mesh.removeFaces(o.mesh, rest), sel: undefined }));
            this.replaceMesh(Mesh.removeFaces(o.mesh, faces), {});
        });
    }

    cmd_subdivide() {
        const faces = this.selectedFaces();
        if (!faces.size) { this.say('ed_need_face'); return; }
        this.commit('subdivide', () => { const r = Mesh.subdivideFaces(this.mesh, faces); this.replaceMesh(r.mesh, r); });
    }

    cmd_duplicate() {
        if (!this.hasSelection()) return;
        const before = this.snapshot();
        if (this.mode === 'EDIT') {
            const faces = this.selectedFaces();
            if (!faces.size) { this.say('ed_need_face'); return; }
            const part = Mesh.compact({ verts: this.mesh.verts, faces: [...faces].map(f => this.mesh.faces[f]) }).mesh, n = this.mesh.verts.length;
            this.active.mesh = { verts: [...this.mesh.verts, ...part.verts.map(v => [...v])], faces: [...this.mesh.faces, ...part.faces.map(f => f.map(v => v + n))] };
            this.selectVerts(part.verts.map((_, i) => n + i));
        } else {
            const copies = [...this.selected].map(o => {
                const copy = this.makeObject({ ...o, name: this.freeName(o.name), mesh: Mesh.clone(o.mesh) });
                this.objects.push(copy);
                return copy;
            });
            this.selected = new Set(copies);
            this.active = copies.at(-1);
        }
        this.startTransform('grab', { name: 'Duplicate', before });
    }

    cmd_delete() {
        if (!this.hasSelection()) return;
        if (this.mode === 'OBJECT') {
            this.openMenu('Delete', [{ label: 'Delete', run: () => this.commit('delete', () => {
                this.objects = this.objects.filter(o => !this.selected.has(o));
                this.selected.clear();
                this.active = null;
            }) }]);
            return;
        }
        const remove = (type, touches) => this.commit('delete', () => {
            const verts = this.selectedVerts(), edges = this.selectedEdges(), faces = this.selectedFaces();
            const gone = new Set(this.mesh.faces.map((_, i) => i).filter(i => touches(this.mesh.faces[i], i, { verts, edges, faces })));
            this.replaceMesh(Mesh.removeFaces(this.mesh, gone), {});
        }, { type });
        this.openMenu('Delete', [
            { label: 'Vertices', run: () => remove('verts', (f, i, s) => f.some(v => s.verts.has(v))) },
            { label: 'Edges', run: () => remove('edges', (f, i, s) => f.some((v, k) => s.edges.has(Mesh.edgeKey(v, f[(k + 1) % f.length])))) },
            { label: 'Faces', run: () => remove('faces', (f, i, s) => s.faces.has(i)) }
        ]);
    }

    cmd_join() {
        if (this.selected.size < 2 || !this.active) { this.say('ed_need_two'); return; }
        this.commit('join', () => {
            const o = this.active, verts = [...o.mesh.verts], faces = [...o.mesh.faces];
            this.selected.forEach(other => {
                if (other === o) return;
                const n = verts.length;
                this.worldVerts(other).forEach(v => verts.push(this.toLocal(o, v)));
                other.mesh.faces.forEach(f => faces.push(f.map(v => v + n)));
            });
            this.objects = this.objects.filter(x => x === o || !this.selected.has(x));
            Object.assign(o, { mesh: { verts, faces }, sel: [] });
            this.selected = new Set([o]);
        });
    }

    cmd_hide() {
        if (!this.hasSelection()) return;
        this.commit('hide', () => { this.selected.forEach(o => { o.hidden = true; }); this.selected.clear(); this.active = null; });
    }
    cmd_unhide() {
        this.commit('unhide', () => { this.selected = new Set(this.objects.filter(o => o.hidden)); this.selected.forEach(o => { o.hidden = false; this.active = o; }); });
    }

    cmd_apply() {
        if (!this.hasSelection()) return;
        const bake = (loc, rot, scale) => this.commit('apply', () => this.selected.forEach(o => {
            const world = this.worldVerts(o);
            if (loc) o.loc = [0, 0, 0];
            if (rot) o.rot = Rot.identity();
            if (scale) o.scale = [1, 1, 1];
            o.mesh = { verts: world.map(p => this.toLocal(o, p)), faces: o.mesh.faces };
        }), { loc, rot, scale });
        this.openMenu('Apply', [
            { label: 'Location', run: () => bake(true, false, false) }, { label: 'Rotation', run: () => bake(false, true, false) },
            { label: 'Scale', run: () => bake(false, false, true) }, { label: 'All Transforms', run: () => bake(true, true, true) }
        ]);
    }

    clear(op, reset) {
        if (this.hasSelection()) this.commit(op, () => this.selected.forEach(reset));
    }
    cmd_clearLocation() { this.clear('clearLocation', o => { o.loc = [0, 0, 0]; }); }
    cmd_clearRotation() { this.clear('clearRotation', o => { o.rot = Rot.identity(); }); }
    cmd_clearScale() { this.clear('clearScale', o => { o.scale = [1, 1, 1]; }); }

    setSubsurf(level) {
        const targets = this.mode === 'EDIT' ? [this.active] : [...this.selected];
        if (!targets.length) { this.say('ed_need_sel'); return; }
        this.commit('subsurf', () => targets.forEach(o => { o.subsurf = level; }), { level });
    }
    cmd_subsurf0() { this.setSubsurf(0); }
    cmd_subsurf1() { this.setSubsurf(1); }
    cmd_subsurf2() { this.setSubsurf(2); }
    cmd_subsurf3() { this.setSubsurf(3); }
    cmd_smooth() { this.clear('smooth', o => { o.smooth = true; }); }
    cmd_flat() { this.clear('flat', o => { o.smooth = false; }); }

    selectBy(op, wanted) {
        this.commit(op, () => {
            if (this.mode === 'OBJECT') {
                this.selected = new Set(this.objects.filter(o => !o.hidden && wanted(this.selected.has(o))));
                if (!this.selected.has(this.active)) this.active = [...this.selected].at(-1) || null;
                return;
            }
            const all = this.select === 'VERT' ? this.mesh.verts.map((_, i) => i) : this.select === 'FACE' ? this.mesh.faces.map((_, i) => i) : [...Mesh.topology(this.mesh).keys()];
            this.sel = new Set(all.filter(id => wanted(this.sel.has(id))));
        });
    }
    cmd_selectAll() { this.selectBy('selectAll', () => true); }
    cmd_selectNone() { this.selectBy('selectNone', () => false); }
    cmd_invert() { this.selectBy('invert', on => !on); }

    cmd_box() { this.boxing = { from: null }; this.refresh(); }

    cmd_undo() {
        if (!this.undoStack.length) { this.say('ed_no_undo'); return; }
        this.redoStack.push(this.snapshot());
        this.restore(this.undoStack.pop());
        this.refresh();
        this.onChange(this);
    }
    cmd_redo() {
        if (!this.redoStack.length) return;
        this.undoStack.push(this.snapshot());
        this.restore(this.redoStack.pop());
        this.refresh();
        this.onChange(this);
    }

    /** Like in Blender, Solid view stays grey, so a message confirms the colour. */
    paint(color) {
        this.commit('color', () => (this.mode === 'EDIT' ? [this.active] : [...this.selected]).forEach(o => { o.color = color; }), { color });
        this.say('ed_color_applied');
    }

    setShading(mode) { this.shading = mode; this.note('shading', { mode }); }
    cmd_shading() {
        this.openMenu('Shading', [['Wireframe', 'WIREFRAME'], ['Solid', 'SOLID'], ['Material Preview', 'MATERIAL'], ['Rendered', 'RENDERED']]
            .map(([label, mode]) => ({ label, run: () => this.setShading(mode) })));
    }
    cmd_xray() { this.xray = !this.xray; this.note('xray', { on: this.xray }); }
    cmd_wire() { this.setShading(this.shading === 'WIREFRAME' ? 'SOLID' : 'WIREFRAME'); }

    lookFrom(id) {
        const [yaw, pitch, name] = ED_VIEWS[id];
        if (this.view.name === 'User') this.view.userOrtho = this.view.ortho;
        this.moveView({ yaw, pitch, ortho: true }, name);
        this.note('view', { from: id });
    }
    cmd_front() { this.lookFrom('front'); }
    cmd_back() { this.lookFrom('back'); }
    cmd_right() { this.lookFrom('right'); }
    cmd_left() { this.lookFrom('left'); }
    cmd_top() { this.lookFrom('top'); }
    cmd_bottom() { this.lookFrom('bottom'); }
    cmd_ortho() { this.view.ortho = !this.view.ortho; this.note('ortho', { on: this.view.ortho }); }
    cmd_camera() { this.moveView({ ...ED_CAMERA, ortho: false }, 'Camera'); this.note('view', { from: 'camera' }); }

    selectionPoints() {
        if (this.mode === 'EDIT' && this.sel.size) return [...this.selectedVerts()].map(i => this.toWorld(this.active, this.mesh.verts[i]));
        return [...this.selected].flatMap(o => this.worldVerts(o));
    }
    cmd_frameSelected() {
        const pts = this.selectionPoints();
        if (!pts.length) { this.say('ed_need_sel'); return; }
        this.frame3D(pts);
        this.note('frameSelected');
    }
    cmd_frameAll() { this.frame3D(this.objects.filter(o => !o.hidden).flatMap(o => this.worldVerts(o))); this.note('frameAll'); }
    turn(dx, dy) { this.orbit(dx * 29, dy * 29); this.note('orbit'); }
    cmd_orbitLeft() { this.turn(1, 0); }
    cmd_orbitRight() { this.turn(-1, 0); }
    cmd_orbitUp() { this.turn(0, 1); }
    cmd_orbitDown() { this.turn(0, -1); }
    slide(dx, dy) { this.pan(dx * 40, dy * 40); this.note('pan'); }
    cmd_panLeft() { this.slide(1, 0); }
    cmd_panRight() { this.slide(-1, 0); }
    cmd_panUp() { this.slide(0, 1); }
    cmd_panDown() { this.slide(0, -1); }

    cmd_sidebar() { this.showPanel = !this.showPanel; this.note('sidebar'); }
    cmd_toolbar() { this.showTools = !this.showTools; this.note('toolbar'); }

    cmd_render() {
        this.beforeRender = { view: { ...this.view } };
        this.rendering = true;
        this.view = { ...ED_CAMERA, ortho: false, name: 'Camera' };
        this.tween = null;
        this.note('render');
    }
    endRender() {
        this.rendering = false;
        this.view = this.beforeRender.view;
        this.refresh();
    }

    cmd_search() {
        this.openMenu('Search', Object.entries(ED_COMMANDS).filter(([id, c]) => !['more', 'views', 'search'].includes(id) && (!c.mode || c.mode === this.mode))
            .map(([id, c]) => ({ label: c.name, key: c.key, run: () => this.run(id) })), { search: true });
    }

    commandItems(ids) { return ids.map(id => ({ label: ED_COMMANDS[id].name, key: ED_COMMANDS[id].key, run: () => this.run(id) })); }
    cmd_views() {
        this.openMenu('View', this.commandItems(['front', 'right', 'top', 'camera', 'ortho', 'frameSelected', 'frameAll', 'xray', 'render', 'sidebar']));
    }
    cmd_more() {
        this.openMenu(this.mode === 'EDIT' ? 'Mesh' : 'Object', this.commandItems(this.mode === 'EDIT'
            ? ['subdivide', 'fill', 'merge', 'separate', 'duplicate', 'subsurf2', 'subsurf0', 'box', 'selectAll', 'invert', 'delete']
            : ['smooth', 'flat', 'duplicate', 'join', 'apply', 'subsurf2', 'subsurf0', 'clearLocation', 'clearRotation', 'clearScale', 'hide', 'unhide', 'selectAll', 'box', 'delete']));
    }

    /** Wavefront .obj text, which Blender can import. */
    toObj() {
        let n = 1;
        return this.objects.filter(o => !o.hidden).map(o => {
            const mesh = this.evaluated(o), first = n;
            n += mesh.verts.length;
            return [`o ${o.name.replace(/\s/g, '_')}`,
                ...mesh.verts.map(v => `v ${this.toWorld(o, v).map(c => c.toFixed(5)).join(' ')}`),
                `s ${o.smooth ? 1 : 'off'}`,
                ...mesh.faces.map(f => `f ${f.map(i => i + first).join(' ')}`)].join('\n');
        }).join('\n') + '\n';
    }

    /* ==================== KEYBOARD ==================== */

    /** True while Escape means "cancel" in here. */
    wantsEscape() { return !!(this.modal || this.menu || this.boxing || this.rendering); }

    /** k: shortcut like "Ctrl+R", or the plain key ("Enter", "-"). Returns true when it was used. */
    key(k) {
        if (this.demo) return true;
        return this.handleKey(k);
    }

    handleKey(k) {
        if (this.rendering) {
            if (k === 'Escape' || k === 'F12') this.endRender();
            return true;
        }
        if (this.menu) return this.menuKey(k);
        if (this.modal) { this.modalKey(k); return true; }
        if (k === 'Escape' && this.boxing) { this.boxing = null; this.refresh(); return true; }
        const id = ED_KEYS[k];
        if (!id) return k === 'Spacebar';
        this.run(id);
        return true;
    }

    /* ---------- Menus ---------- */

    openMenu(title, items, { search = false } = {}) {
        this.menu = { title, items, index: 0, query: '', search };
        this.renderMenu();
        this.refresh();
    }

    closeMenu() {
        this.menu = null;
        this.menuEl.classList.add('hidden');
        this.menuEl.innerHTML = '';
    }

    menuItems() {
        const q = this.menu.query.toLowerCase();
        return this.menu.items.filter(i => i.label.toLowerCase().includes(q));
    }

    renderMenu() {
        const { title, index, query, search } = this.menu;
        this.menuEl.innerHTML = `
            <div class="px-2.5 py-1.5 text-[11px] font-extrabold text-[#ffb060]">${esc(title)}${search ? `: <span class="text-white">${esc(query)}▏</span>` : ''}</div>
            ${this.menuItems().map((it, i) => `<button type="button" data-item="${i}" class="w-full flex items-center justify-between gap-4 px-2.5 py-1.5 rounded-lg text-left text-xs font-bold text-white hover:bg-[#1d4ed8] ${i === index ? 'bg-[#1e3a8a]' : ''}">
                <span>${esc(it.label)}</span>${it.key ? `<span class="font-mono text-[11px] text-gray-300">${esc(fmtKey(it.key))}</span>` : ''}</button>`).join('')}`;
        this.menuEl.classList.remove('hidden');
        // Next to the pointer, but always fully visible
        const { w, h } = this.size, [x, y] = this.mouse && !this.touch ? this.mouse : [w / 2 - 95, 48];
        this.menuEl.style.left = `${Math.max(4, Math.min(x, w - this.menuEl.offsetWidth - 4))}px`;
        this.menuEl.style.top = `${Math.max(4, Math.min(y, h - this.menuEl.offsetHeight - 4))}px`;
    }

    chooseMenu(item) {
        this.closeMenu();
        this.refresh();
        item?.run();
    }

    menuKey(k) {
        const items = this.menuItems(), m = this.menu;
        if (k === 'Escape') { this.closeMenu(); this.refresh(); }
        else if (k === 'Enter') this.chooseMenu(items[m.index]);
        else if (k === 'ArrowDown' || k === 'ArrowUp') { m.index = (m.index + (k === 'ArrowDown' ? 1 : items.length - 1)) % Math.max(1, items.length); this.renderMenu(); this.menuEl.querySelector(`[data-item="${m.index}"]`)?.scrollIntoView({ block: 'nearest' }); }
        else if (m.search && (/^[A-Z0-9]$/.test(k) || k === 'Backspace' || k === 'Spacebar')) {
            m.query = k === 'Backspace' ? m.query.slice(0, -1) : m.query + (k === 'Spacebar' ? ' ' : k.toLowerCase());
            m.index = 0;
            this.renderMenu();
        } else if (!m.search && /^[A-Z]$/.test(k)) {
            const starts = items.filter(i => i.label.toUpperCase().startsWith(k));
            if (starts.length === 1) this.chooseMenu(starts[0]);
            else if (starts.length) { m.index = items.indexOf(starts[0]); this.renderMenu(); }
        }
        return true;
    }

    /* ==================== MOUSE AND TOUCH ==================== */

    bind() {
        this.abort = new AbortController();
        const signal = this.abort.signal, on = (el, type, fn, opts = {}) => el.addEventListener(type, fn, { signal, ...opts });
        const at = e => { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
        on(this.canvas, 'pointerdown', e => this.pointerDown(e, ...at(e)));
        on(window, 'pointermove', e => this.pointerMove(e, ...at(e)));
        on(window, 'pointerup', e => this.pointerUp(e, ...at(e)));
        on(window, 'pointercancel', e => { this.pointers.delete(e.pointerId); this.drag = null; });
        // Without these the browser opens its own menu, scrolls, or starts middle-button scrolling
        on(this.canvas, 'contextmenu', e => e.preventDefault());
        on(this.canvas, 'mousedown', e => { if (e.button === 1) e.preventDefault(); });
        on(this.canvas, 'auxclick', e => e.preventDefault());
        on(this.canvas, 'wheel', e => this.wheel(e), { passive: false });
        // A quick flick would otherwise count as a browser scroll and swallow the next tap on a button
        on(this.canvas, 'touchstart', e => e.preventDefault(), { passive: false });
        on(this.canvas, 'pointerleave', () => { if (!this.modal) this.mouse = null; });
        on(this.host, 'click', e => {
            const button = e.target.closest('button');
            if (!button || this.demo) return;
            const { cmd, axis, item, cuts, color, nav } = button.dataset;
            if (nav) return; // see bindNavButtons
            if (item !== undefined) this.chooseMenu(this.menuItems()[item]);
            else if (axis) this.setAxis(axis, false);
            else if (cuts) this.setCuts(this.modal.cuts + Number(cuts));
            else if (color) { if (!this.locked) this.paint(color); }
            else if (cmd === 'confirm') this.confirm();
            else if (cmd === 'cancel') { if (this.modal) this.cancel(); else { this.boxing = null; if (this.rendering) this.endRender(); this.refresh(); } }
            else if (cmd) { this.closeMenu(); this.run(cmd); }
            this.focus();
        });
        this.bindNavButtons(on);
        on(this.panelEl, 'change', e => this.panelChange(e.target));
    }

    /** Hand and magnifier next to the axis gizmo: drag them to pan and zoom without a middle button or a second finger. */
    bindNavButtons(on) {
        this.navEl.querySelectorAll('button').forEach(button => {
            const { nav } = button.dataset;
            let last = null, moved = 0;
            on(button, 'pointerdown', e => {
                if (e.button || this.demo || this.modal || this.rendering) return;
                e.preventDefault();
                button.setPointerCapture?.(e.pointerId);
                last = [e.clientX, e.clientY];
                moved = 0;
            });
            on(button, 'pointermove', e => {
                if (!last) return;
                const dx = e.clientX - last[0], dy = e.clientY - last[1];
                last = [e.clientX, e.clientY];
                moved += Math.abs(dx) + Math.abs(dy);
                if (nav === 'pan') this.pan(dx, dy);
                else this.zoom(Math.exp(dy * 0.01));
            });
            on(button, 'pointerup', () => {
                if (last && moved > 20) this.note(nav);
                last = null;
            });
            on(button, 'pointercancel', () => { last = null; });
            on(button, 'touchstart', e => e.preventDefault(), { passive: false });
            on(button, 'click', () => { if (moved <= 20) this.say('ed_nav_tip'); });
        });
    }

    focus() { this.canvas.focus({ preventScroll: true }); }

    wheel(e) {
        e.preventDefault();
        if (this.demo) return;
        const step = e.deltaY * (e.deltaMode === 1 ? 30 : 1);
        if (this.modal?.op === 'loopCut') { if (this.modal.stage === 'pick' && step) this.setCuts(this.modal.cuts + (step < 0 ? 1 : -1)); return; }
        if (this.modal || this.rendering) return;
        this.zoom(Math.exp(Math.max(-120, Math.min(120, step)) * (e.ctrlKey ? 0.008 : 0.0015)));
        if (this.log.at(-1)?.op !== 'zoom') this.note('zoom');
    }

    pointerDown(e, x, y) {
        this.focus();
        if (this.demo) return;
        if (this.rendering) { this.endRender(); return; }
        if (this.menu) { this.closeMenu(); this.refresh(); return; }
        this.canvas.setPointerCapture?.(e.pointerId);
        this.pointers.set(e.pointerId, [x, y]);
        const mouse = e.pointerType === 'mouse';
        if (this.pointers.size === 2) { this.drag = { kind: 'pinch' }; if (this.modal) this.modal.last = null; return; }
        if (this.modal) {
            if (mouse) {
                if (e.button === 0) { if (this.modal.stage === 'pick') this.hoverRing(x, y); this.confirm(); }
                else if (e.button === 2) this.cancel();
            } else {
                if (this.modal.stage === 'pick') this.hoverRing(x, y);
                this.modal.last = [x, y];
                this.drag = { kind: 'modal' };
            }
            return;
        }
        if (this.boxing) {
            if (e.button === 0) this.boxing = { from: [x, y], to: [x, y] };
            return;
        }
        const kind = e.button === 1 ? (e.shiftKey ? 'pan' : e.ctrlKey ? 'zoom' : 'orbit') : e.button === 2 ? 'menu' : 'click';
        this.drag = { kind, x, y, moved: 0, gizmo: kind === 'click' ? this.gizmoAt(x, y) : null };
    }

    pointerMove(e, x, y) {
        const before = this.pointers.get(e.pointerId);
        if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, [x, y]);
        this.pointer = e.pointerType === 'mouse' ? [x, y] : null;
        if (e.pointerType === 'mouse' && (e.target === this.canvas || this.modal)) this.mouse = [x, y];
        if (this.demo) return;
        if (this.drag?.kind === 'pinch' && before && this.pointers.size === 2) {
            const other = [...this.pointers].find(([id]) => id !== e.pointerId)[1];
            const gap = p => Math.max(10, Math.hypot(p[0] - other[0], p[1] - other[1]));
            this.zoom(gap(before) / gap([x, y]));
            this.pan((x - before[0]) / 2, (y - before[1]) / 2);
            this.drag.used = true;
            return;
        }
        if (this.modal) {
            if (e.pointerType === 'mouse' || this.drag?.kind === 'modal') this.pointerInModal(x, y, e);
            return;
        }
        if (this.boxing?.from) { this.boxing.to = [x, y]; this.request(); return; }
        const d = this.drag;
        if (!d || !before) return;
        const dx = x - before[0], dy = y - before[1];
        d.moved += Math.abs(dx) + Math.abs(dy);
        // Left drag looks around too, for touchpads and touch screens without a middle button
        if (d.kind === 'click' && d.moved > (this.touch ? 10 : 4)) d.kind = e.shiftKey ? 'pan' : 'orbit';
        if (d.kind === 'orbit') this.orbit(dx, dy);
        else if (d.kind === 'pan') this.pan(dx, dy);
        else if (d.kind === 'zoom') this.zoom(Math.exp(dy * 0.01));
    }

    pointerUp(e, x, y) {
        if (!this.pointers.delete(e.pointerId)) return;
        const d = this.drag;
        if (this.boxing?.from) {
            const [x0, y0] = this.boxing.from;
            this.boxing = null;
            this.selectBox(x0, y0, x, y);
            return;
        }
        if (d?.kind === 'pinch') {
            if (this.pointers.size === 0) { this.drag = null; if (d.used) { this.note('zoom'); this.note('pan'); } }
            return;
        }
        this.drag = null;
        if (this.modal) {
            this.modal.last = null;
            if (this.modal.stage === 'pick' && this.modal.ring) this.confirm(); // a tap picks the edge
            return;
        }
        if (!d) return;
        if (d.kind === 'click') {
            if (d.gizmo) this.run(d.gizmo);
            else if (!this.locked) this.click(x, y, e.shiftKey);
        } else if (d.kind === 'menu') { if (!this.locked) { this.mouse = [x, y]; this.cmd_more(); } }
        else if (d.moved > 20) this.note(d.kind);
        this.request();
    }

    /* ==================== DEMO (plays a solution) ==================== */

    /** tokens: shortcuts, { pick: [x, y, z] }, { menu: 'Cube' } or { orbit | pan: [dx, dy] }, { zoom: factor } */
    async play(tokens, pause = 550) {
        const run = this.demo = Symbol('demo');
        for (const token of tokens) {
            await new Promise(done => setTimeout(done, pause));
            if (this.dead || this.demo !== run) return;
            this.feed(token);
            this.request();
        }
        this.demo = null;
        this.locked = true;
        this.refresh();
    }

    feed(token) {
        if (token === 'RMB') this.cmd_more();
        else if (typeof token === 'string') this.handleKey(token);
        else if (token.pick) {
            this.updateCamera();
            const [x, y] = this.project(token.pick);
            this.pointerMark = [x, y];
            if (this.modal) { this.hoverRing(x, y); this.confirm(); } else this.click(x, y, !!token.extend);
        } else if (token.menu) this.chooseMenu(this.menu?.items.find(i => i.label === token.menu));
        else if (token.orbit) { this.orbit(...token.orbit); this.note('orbit'); }
        else if (token.pan) { this.pan(...token.pan); this.note('pan'); }
        else if (token.zoom) { this.zoom(token.zoom); this.note('zoom'); }
        else if (token.color) this.paint(token.color);
    }

    /* ==================== HTML PARTS ==================== */

    refresh() {
        this.renderModes();
        this.renderTools();
        this.renderPanel();
        this.showReadout();
        this.statusEl.textContent = this.statusText();
        this.request();
    }

    say(key, vars) {
        this.message = { text: t(key, vars), until: performance.now() + 2600 };
        this.statusEl.textContent = this.message.text;
        announce(this.message.text);
        clearTimeout(this.messageTimer);
        this.messageTimer = setTimeout(() => { if (!this.dead) this.statusEl.textContent = this.statusText(); }, 2600);
    }

    statusText() {
        if (this.message && performance.now() < this.message.until) return this.message.text;
        if (this.demo) return t('ed_demo');
        if (this.rendering) return t('ed_render');
        const m = this.modal;
        if (m?.stage === 'pick') return t(this.touch ? 'ed_loop_touch' : 'ed_loop_pick');
        if (m) return t(this.touch ? 'ed_modal_touch' : ['inset', 'bevel', 'loopCut'].includes(m.op) ? 'ed_amount' : 'ed_modal');
        if (this.boxing) return t('ed_box');
        return t(this.touch ? 'ed_idle_touch' : 'ed_idle');
    }

    showReadout() {
        const m = this.modal;
        this.readoutEl.classList.toggle('hidden', !m);
        if (!m) return;
        const axis = m.axis ? ` ${m.exclude ? 'XYZ'.replace(m.axis, '') : m.axis}${m.local ? ' (Local)' : ''}` : m.normal ? ' (Normal)' : '';
        this.readoutEl.textContent = `${m.name}${axis}: ${m.num ? `[${m.num}▏] ` : ''}${m.text || ''}`;
    }

    renderModes() {
        const btn = (cmd, label, on, title) => `<button type="button" data-cmd="${cmd}" title="${esc(title)}" aria-label="${esc(title)}" ${on === null ? '' : `aria-pressed="${on}"`} class="pointer-events-auto h-8 px-2.5 rounded-lg border text-[11px] font-extrabold ${on ? 'bg-[#1e3a8a] border-[#60a5fa] text-white' : 'bg-[#232327] border-[#55555e] text-gray-200 hover:bg-[#3b3b44]'}">${label}</button>`;
        const edit = this.mode === 'EDIT';
        this.modesEl.innerHTML = btn('toggleMode', edit ? 'Edit Mode' : 'Object Mode', null, `${edit ? 'Edit Mode' : 'Object Mode'} (Tab)`)
            + (edit ? [['verts', 'VERT', 'Vertex', 1], ['edges', 'EDGE', 'Edge', 2], ['faces', 'FACE', 'Face', 3]].map(([cmd, mode, label, k]) => btn(cmd, label, this.select === mode, `${label} (${k})`)).join('') : '');
    }

    renderTools() {
        const cls = 'btn-3d h-9 px-2.5 rounded-lg border text-[11px] font-extrabold flex items-center gap-1.5';
        const btn = (cmd, label = ED_COMMANDS[cmd].name) => `<button type="button" data-cmd="${cmd}" class="${cls} bg-[#2f2f36] hover:bg-[#3c3c46] border-[#42424b] text-white">${ED_COMMANDS[cmd].key ? `<kbd class="font-mono text-[#ffb060]">${esc(fmtKey(ED_COMMANDS[cmd].key))}</kbd>` : ''}${label}</button>`;
        const running = this.modal || this.boxing || this.rendering;
        // Same height while a tool runs, so the view does not jump
        this.toolsEl.style.minHeight = running ? this.toolsEl.style.minHeight || `${this.toolsEl.offsetHeight}px` : '';
        if (running) {
            const m = this.modal;
            this.toolsEl.innerHTML = (m && ['grab', 'rotate', 'scale'].includes(m.op) ? ['X', 'Y', 'Z'].map(a => `<button type="button" data-axis="${a}" aria-pressed="${m.axis === a}" class="${cls} min-w-[44px] justify-center font-mono border-[#42424b] ${m.axis === a ? 'bg-[#1e3a8a]' : 'bg-[#2f2f36] hover:bg-[#3c3c46]'} ${{ X: 'text-red-300', Y: 'text-green-300', Z: 'text-blue-300' }[a]}">${a}</button>`).join('') : '')
                + (m?.stage === 'pick' ? [[-1, '−'], [1, '+']].map(([n, s]) => `<button type="button" data-cuts="${n}" aria-label="${n > 0 ? 'More cuts' : 'Fewer cuts'}" class="${cls} min-w-[44px] justify-center bg-[#2f2f36] border-[#42424b] text-white">${s}</button>`).join('') : '')
                + (m ? `<button type="button" data-cmd="confirm" class="${cls} bg-[#58cc02] border-[#46a302] text-[#142600]">✓ ${t('ed_confirm')}</button>` : '')
                + `<button type="button" data-cmd="cancel" class="${cls} bg-[#2f2f36] border-[#42424b] text-red-300">✗ ${t('cancel_btn')}</button>`;
            return;
        }
        const ids = this.mode === 'EDIT'
            ? ['grab', 'rotate', 'scale', 'extrude', 'inset', 'loopCut', 'bevel', 'delete']
            : ['add', 'grab', 'rotate', 'scale', 'duplicate', 'delete'];
        this.toolsEl.innerHTML = this.showTools ? [...ids, 'more', 'shading', 'views', 'undo', 'redo'].map(id => btn(id)).join('') : btn('toolbar');
    }

    renderPanel() {
        this.panelEl.classList.toggle('hidden', !this.showPanel || this.rendering);
        this.navEl.classList.toggle('hidden', this.rendering);
        this.navEl.classList.toggle('right-2', !this.showPanel);
        this.navEl.classList.toggle('right-[13rem]', this.showPanel); // left of the sidebar
        if (!this.showPanel) return;
        const o = this.active;
        if (!o) { this.panelEl.textContent = t('ed_need_sel'); return; }
        const rows = { loc: ['Location', o.loc, 'm'], rot: ['Rotation', Rot.toEuler(o.rot), '°'], scale: ['Scale', o.scale, ''] };
        this.panelEl.innerHTML = `<div class="font-extrabold text-[#ffb060] mb-2 truncate">${esc(o.name)}</div>`
            + Object.entries(rows).map(([field, [label, v]]) => `<div class="mb-2"><div class="font-bold mb-1">${label}</div><div class="grid grid-cols-3 gap-1">${v.map((n, i) => `<input type="number" step="any" data-field="${field}" data-i="${i}" aria-label="${label} ${'XYZ'[i]}" value="${Number(n.toFixed(3)) + 0}" class="w-full min-w-0 bg-[#161618] border border-[#55555e] rounded px-1 py-1 text-[11px] text-white font-mono">`).join('')}</div></div>`).join('')
            + `<div class="font-bold mb-1">Color</div><div class="grid grid-cols-4 gap-1 mb-2">${ED_COLORS.map(c => `<button type="button" data-color="${c}" aria-label="${c}" aria-pressed="${o.color === c}" class="h-6 !min-h-[24px] !min-w-0 rounded border-2 ${o.color === c ? 'border-white' : 'border-transparent'}" style="background:${c}"></button>`).join('')}</div>`
            + `<div class="text-gray-300 font-mono text-[11px]">Verts ${o.mesh.verts.length} · Faces ${o.mesh.faces.length}</div>`;
    }

    panelChange(input) {
        const { field, i } = input.dataset, value = parseFloat(input.value);
        if (!field || !Number.isFinite(value) || this.locked || (field === 'scale' && value === 0)) { this.renderPanel(); return; }
        this.commit('panel', () => {
            if (field === 'rot') { const e = Rot.toEuler(this.active.rot); e[i] = value; this.active.rot = Rot.fromEuler(e); }
            else this.active[field][i] = value;
        }, { field });
    }

    /* ==================== DRAWING ==================== */

    /** Asks for one redraw. Nothing is drawn while nothing changes. */
    request() {
        if (this.dead || this.frame) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            if (this.dead) return;
            if (this.tween) this.stepTween();
            if (this.canvas.clientWidth) this.draw();
            if (this.tween) this.request();
        });
    }

    /** The mesh as shown, with Subdivision Surface. Cached until the mesh changes. */
    evaluated(o) {
        if (!o.subsurf) return o.mesh;
        this.cache ||= new WeakMap();
        const known = this.cache.get(o.mesh);
        if (known?.level === o.subsurf) return known.mesh;
        let mesh = o.mesh;
        for (let i = 0; i < o.subsurf && mesh.faces.length < 6000; i++) mesh = Mesh.catmullClark(mesh);
        this.cache.set(o.mesh, { level: o.subsurf, mesh });
        return mesh;
    }

    topologyOf(mesh) {
        this.edgeCache ||= new WeakMap();
        if (!this.edgeCache.has(mesh.faces)) this.edgeCache.set(mesh.faces, Mesh.topology(mesh));
        return this.edgeCache.get(mesh.faces);
    }

    depthOf(z) {
        if (this.cam.ortho) return Math.max(0, Math.min(1, (z + 200) / 500));
        const near = 0.1, far = 400;
        return Math.max(0, Math.min(1, (1 / near - 1 / z) / (1 / near - 1 / far)));
    }

    /** Adds a convex polygon of [x, y, z, r, g, b, a] in camera space, cut off at the camera. */
    pushPolygon(out, poly, bias = 0) {
        if (!this.cam.ortho && poly.some(p => p[2] < 0.1)) {
            poly = poly.flatMap((p, i) => {
                const q = poly[(i + 1) % poly.length], keep = p[2] >= 0.1 ? [p] : [];
                if ((p[2] >= 0.1) !== (q[2] >= 0.1)) { const t = (0.1 - p[2]) / (q[2] - p[2]); keep.push(p.map((v, k) => v + (q[k] - v) * t)); }
                return keep;
            });
            if (poly.length < 3) return;
        }
        const pts = poly.map(p => { const s = this.toScreen(p); return [s[0], s[1], this.depthOf(p[2] - bias * (this.cam.ortho ? this.cam.dist : p[2])), p[3], p[4], p[5], p[6]]; });
        for (let i = 2; i < pts.length; i++) out.push(...pts[0], ...pts[i - 1], ...pts[i]);
    }

    /** Line between world points, `width` pixels wide. */
    pushLine(out, a, b, width, color, bias = 0.003, colorB = color) {
        let p = this.toCamera(a), q = this.toCamera(b);
        if (!this.cam.ortho) {
            if (p[2] < 0.1 && q[2] < 0.1) return;
            const cut = (u, v) => Mesh.lerp(u, v, (0.1 - u[2]) / (v[2] - u[2]));
            if (p[2] < 0.1) p = cut(p, q); else if (q[2] < 0.1) q = cut(q, p);
        }
        const s = this.toScreen(p), e = this.toScreen(q), dx = e[0] - s[0], dy = e[1] - s[1], l = Math.hypot(dx, dy) || 1;
        const nx = -dy / l * width / 2, ny = dx / l * width / 2, k = this.cam.ortho ? this.cam.dist : 1;
        const zs = this.depthOf(p[2] - bias * (this.cam.ortho ? k : p[2])), ze = this.depthOf(q[2] - bias * (this.cam.ortho ? k : q[2]));
        const A = [s[0] + nx, s[1] + ny, zs, ...color], B = [s[0] - nx, s[1] - ny, zs, ...color], C = [e[0] + nx, e[1] + ny, ze, ...colorB], D = [e[0] - nx, e[1] - ny, ze, ...colorB];
        out.push(...A, ...B, ...C, ...C, ...B, ...D);
    }

    pushDot(out, p, size, color) {
        const c = this.toCamera(p);
        if (!this.cam.ortho && c[2] < 0.1) return;
        const [x, y] = this.toScreen(c), z = this.depthOf(c[2] - 0.006 * (this.cam.ortho ? this.cam.dist : c[2])), r = size / 2;
        const v = (dx, dy) => [x + dx * r, y + dy * r, z, ...color];
        out.push(...v(-1, -1), ...v(1, -1), ...v(1, 1), ...v(-1, -1), ...v(1, 1), ...v(-1, 1));
    }

    shade(normal, base, rendered) {
        if (rendered) {
            const sun = Math.max(0, Mesh.dot(normal, [0.45, -0.55, 0.7])), sky = 0.5 + 0.5 * normal[2];
            return base.map((c, i) => Math.min(1, c * ([1.0, 0.94, 0.84][i] * sun * 0.95 + [0.3, 0.35, 0.44][i] * sky + 0.1)));
        }
        // Studio light that moves with the camera, both sides visible
        const { right, up, back } = this.cam;
        let n = [Mesh.dot(normal, right), Mesh.dot(normal, up), Mesh.dot(normal, back)];
        if (n[2] < 0) n = Mesh.mul(n, -1);
        const light = 0.32 + 0.62 * Math.max(0, n[0] * -0.35 + n[1] * 0.55 + n[2] * 0.75) + 0.08 * n[0];
        return base.map(c => Math.min(1, c * light));
    }

    pushFaces(out, o, mesh, world, style) {
        const hex = /^#(..)(..)(..)$/.exec(o.color) || [0, 'c8', 'c8', 'c8'];
        const base = style.plain ? [0.8, 0.8, 0.8] : hex.slice(1).map(v => parseInt(v, 16) / 255);
        const cams = world.map(p => this.toCamera(p));
        const normals = mesh.faces.map(f => Mesh.polygonNormal(f.map(i => world[i])));
        let smooth = null;
        if (o.smooth) {
            smooth = world.map(() => [0, 0, 0]);
            mesh.faces.forEach((f, fi) => f.forEach(i => { smooth[i] = Mesh.add(smooth[i], normals[fi]); }));
            smooth = smooth.map(n => this.shade(Mesh.norm(n), base, style.rendered));
        }
        mesh.faces.forEach((f, fi) => {
            const flat = smooth ? null : this.shade(normals[fi], base, style.rendered);
            const corner = i => [...cams[i], ...(smooth ? smooth[i] : flat), style.alpha];
            if (f.length <= 4 && !style.concaveQuads) this.pushPolygon(out, f.map(corner));
            else Mesh.triangulate(f.map(i => mesh.verts[i])).forEach(tri => this.pushPolygon(out, tri.map(k => corner(f[k]))));
        });
    }

    /** Edges where the surface turns away from the camera. */
    outline(mesh, world) {
        const front = mesh.faces.map(f => {
            const pts = f.map(i => world[i]);
            return Mesh.dot(Mesh.polygonNormal(pts), this.cam.ortho ? this.cam.back : Mesh.sub(this.cam.eye, pts[0])) > 0;
        });
        return [...this.topologyOf(mesh).values()].filter(e => e.faces.length !== 2 || front[e.faces[0]] !== front[e.faces[1]]);
    }

    draw() {
        const cam = this.updateCamera();
        const rendered = this.rendering || this.shading === 'RENDERED', wire = this.shading === 'WIREFRAME' && !this.rendering;
        const xray = this.xray && !this.rendering, plain = this.shading === 'SOLID' && !this.rendering;
        const batch = (depth, write) => ({ data: [], depth, write });
        const sky = batch(false, false), solid = batch(true, true), glass = batch(false, false), floor = batch(true, false), lines = batch(!(xray || wire), false), marks = batch(!(xray || wire), false), top = batch(false, false);

        if (rendered) this.drawSky(sky.data, cam);
        else this.drawGrid(floor.data);

        this.objects.filter(o => !o.hidden).forEach(o => {
            const mesh = this.evaluated(o), world = mesh.verts.map(v => this.toWorld(o, v));
            const editing = this.mode === 'EDIT' && o === this.active && !this.rendering, selected = this.selected.has(o) && !this.rendering;
            if (!wire) this.pushFaces(xray ? glass.data : solid.data, o, mesh, world, { rendered, plain, alpha: xray ? 0.45 : 1 });
            if (rendered) this.pushShadow(sky.data, mesh, world);
            if (editing) return;
            const tone = selected ? (o === this.active ? [1, 0.63, 0.16, 1] : [0.93, 0.34, 0, 1]) : wire ? [0.05, 0.05, 0.05, 1] : [0, 0, 0, 0.55];
            if (wire) this.topologyOf(mesh).forEach(e => this.pushLine(lines.data, world[e.a], world[e.b], 1.3, tone));
            else if (!rendered || selected) this.outline(mesh, world).forEach(e => this.pushLine(lines.data, world[e.a], world[e.b], selected ? 2.6 : 1.2, tone));
        });

        if (!this.rendering) {
            this.ghosts.forEach((g, i) => this.drawGhost(top.data, floor.data, g, this.onGhost(i)));
            if (this.mode === 'EDIT') this.drawCage(lines.data, marks.data, top.data);
            this.drawModalGuides(top.data);
        }
        this.renderer.render([sky, solid, glass, floor, lines, marks, top], cam.w, cam.h, rendered ? [0.16, 0.18, 0.22] : [0.224, 0.224, 0.224]);
        this.drawOverlay();
    }

    drawSky(out, { w, h }) {
        const hi = [0.2, 0.27, 0.4, 1], lo = [0.62, 0.52, 0.47, 1];
        out.push(0, 0, 1, ...hi, w, 0, 1, ...hi, w, h, 1, ...lo, 0, 0, 1, ...hi, w, h, 1, ...lo, 0, h, 1, ...lo);
    }

    /** Soft-looking ground shadow: the mesh flattened along the sun direction. */
    pushShadow(out, mesh, world) {
        const floor = Math.min(...this.objects.filter(o => !o.hidden).flatMap(o => this.worldVerts(o).map(v => v[2])));
        const flat = world.map(p => { const d = p[2] - floor; return this.toCamera([p[0] - d * 0.64, p[1] + d * 0.78, floor]); });
        mesh.faces.forEach(f => this.pushPolygon(out, f.map(i => [...flat[i], 0.13, 0.13, 0.17, 1])));
    }

    drawGrid(out) {
        const { name, ortho } = this.view, plane = ortho && ['Front', 'Back'].includes(name) ? [0, 2] : ortho && ['Right', 'Left'].includes(name) ? [1, 2] : [0, 1];
        const step = this.view.dist > 35 ? 10 : 1, n = 16, at = (u, v) => { const p = [0, 0, 0]; p[plane[0]] = u; p[plane[1]] = v; return p; };
        const grey = f => [0.36, 0.36, 0.36, f], axis = i => [...ED_AXIS_COLORS['XYZ'[plane[i]]], 0.9];
        for (let i = -n; i <= n; i++) {
            const fade = 1 - Math.abs(i) / (n + 1);
            for (let k = -n; k < n; k += 4) { // in pieces, so it fades out at the ends
                const f = j => fade * (1 - Math.abs(j) / (n + 1));
                const across = i === 0 ? axis(0) : null, upright = i === 0 ? axis(1) : null;
                this.pushLine(out, at(k * step, i * step), at((k + 4) * step, i * step), across ? 1.6 : 1, across || grey(f(k)), 0, across || grey(f(k + 4)));
                this.pushLine(out, at(i * step, k * step), at(i * step, (k + 4) * step), upright ? 1.6 : 1, upright || grey(f(k)), 0, upright || grey(f(k + 4)));
            }
        }
    }

    drawGhost(faces, edges, g, reached) {
        const world = this.worldVerts(g), color = reached ? [0.35, 0.9, 0.1] : [0.25, 0.9, 0.55];
        g.mesh.faces.forEach(f => this.pushPolygon(faces, f.map(i => [...this.toCamera(world[i]), ...color, 0.07])));
        this.topologyOf(g.mesh).forEach(e => { this.pushLine(faces, world[e.a], world[e.b], 1.4, [...color, 0.55]); this.pushLine(edges, world[e.a], world[e.b], 2.2, [...color, 0.9]); });
    }

    /** Edit Mode: edges, selected faces and vertex dots of the real mesh. */
    drawCage(lines, marks, top) {
        const o = this.active, world = this.worldVerts(o), verts = this.selectedVerts(), faces = this.selectedFaces(), edges = this.selectedEdges();
        const orange = [1, 0.55, 0.1], dark = [0.04, 0.04, 0.04];
        faces.forEach(fi => {
            const f = o.mesh.faces[fi];
            Mesh.triangulate(f.map(i => o.mesh.verts[i])).forEach(tri => this.pushPolygon(lines, tri.map(k => [...this.toCamera(world[f[k]]), ...orange, 0.4]), 0.002));
        });
        Mesh.topology(o.mesh).forEach((e, key) => this.pushLine(marks, world[e.a], world[e.b], edges.has(key) ? 2.4 : 1.3, [...(edges.has(key) ? orange : dark), 1]));
        if (this.select === 'VERT') world.forEach((p, i) => this.pushDot(marks, p, verts.has(i) ? 7 : 5, [...(verts.has(i) ? [1, 0.7, 0.25] : dark), 1]));
        if (this.select === 'FACE') o.mesh.faces.forEach((f, i) => this.pushDot(marks, Mesh.average(f.map(v => world[v])), faces.has(i) ? 6 : 4, [...(faces.has(i) ? [1, 0.7, 0.25] : dark), 1]));
        const m = this.modal;
        if (m?.stage === 'pick' && m.ring) {
            Mesh.cutPositions(m.cuts).forEach(t => {
                const pts = m.ring.pairs.map(([a, b]) => Mesh.lerp(world[a], world[b], t)), n = pts.length;
                for (let i = 0; i < (m.ring.closed ? n : n - 1); i++) this.pushLine(top, pts[i], pts[(i + 1) % n], 2.4, [1, 0.9, 0.1, 1]);
            });
        }
    }

    drawModalGuides(out) {
        const m = this.modal;
        if (!m || !['grab', 'rotate', 'scale'].includes(m.op)) return;
        const dir = this.axisVector(m);
        if (!dir) return;
        const axes = !m.axis ? [[dir, [1, 1, 1]]] : Object.keys(ED_AXES).filter(a => (a === m.axis) !== m.exclude)
            .map(a => [m.local ? Rot.apply(this.active.rot, ED_AXES[a]) : ED_AXES[a], ED_AXIS_COLORS[a]]);
        axes.forEach(([d, color]) => this.pushLine(out, Mesh.add(m.pivot, Mesh.mul(d, -60)), Mesh.add(m.pivot, Mesh.mul(d, 60)), 1.6, [...color, 0.9]));
    }

    gizmoBalls() {
        const { w, right, up, back } = this.cam, c = [w - 46, 50], r = 30;
        const ids = { X: ['right', 'left'], Y: ['back', 'front'], Z: ['top', 'bottom'] };
        return Object.entries(ED_AXES).flatMap(([name, a]) => [1, -1].map((sign, i) => {
            const d = Mesh.mul(a, sign);
            return { name, main: sign > 0, id: ids[name][i], x: c[0] + Mesh.dot(d, right) * r, y: c[1] - Mesh.dot(d, up) * r, z: Mesh.dot(d, back), c };
        })).sort((a, b) => a.z - b.z);
    }

    gizmoAt(x, y) {
        this.updateCamera();
        return [...this.gizmoBalls()].reverse().find(b => Math.hypot(b.x - x, b.y - y) < (this.touch ? 14 : 10))?.id || null;
    }

    /** Text, axis gizmo and box selection, on a normal 2D canvas above the scene. */
    drawOverlay() {
        const { w, h } = this.cam, dpr = Math.min(3, window.devicePixelRatio || 1), ctx = this.overlay.getContext('2d');
        if (this.overlay.width !== Math.round(w * dpr) || this.overlay.height !== Math.round(h * dpr)) { this.overlay.width = Math.round(w * dpr); this.overlay.height = Math.round(h * dpr); }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.textBaseline = 'middle';
        const css = (c, a = 1) => `rgba(${c.map(v => Math.round(v * 255)).join()},${a})`;
        if (this.view.name === 'Camera') {
            const fh = Math.min(h * 0.86, w * 0.86 * 9 / 16), fw = fh * 16 / 9;
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.rect(0, 0, w, h);
            ctx.rect((w + fw) / 2, (h - fh) / 2, -fw, fh);
            ctx.fill('evenodd');
            ctx.strokeStyle = this.rendering ? '#111' : '#ffb060';
            ctx.strokeRect((w - fw) / 2, (h - fh) / 2, fw, fh);
        }
        if (this.rendering) return;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#e5e7eb';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 3;
        ctx.fillText(`${this.view.name} ${this.view.name === 'Camera' ? 'View' : this.view.ortho ? 'Orthographic' : 'Perspective'}`, 10, this.modesEl.offsetHeight + 20);
        if (this.active) ctx.fillText(this.active.name, 10, this.modesEl.offsetHeight + 35);
        ctx.shadowBlur = 0;

        ctx.textAlign = 'center';
        this.gizmoBalls().forEach(b => {
            const color = css(ED_AXIS_COLORS[b.name]);
            if (b.main) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(...b.c); ctx.lineTo(b.x, b.y); ctx.stroke(); }
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.main ? 9 : 7, 0, Math.PI * 2);
            ctx.fillStyle = b.main ? color : css(ED_AXIS_COLORS[b.name].map(v => v * 0.45));
            ctx.fill();
            if (b.main) { ctx.fillStyle = '#111'; ctx.fillText(b.name, b.x, b.y + 0.5); }
        });

        const m = this.modal;
        if (m && this.mouse && ['rotate', 'scale', 'inset', 'bevel'].includes(m.op)) {
            const [x, y] = this.project(m.pivot);
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(255,255,255,0.6)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(...this.mouse); ctx.stroke();
            ctx.setLineDash([]);
        }
        if (this.boxing?.from) {
            const { from, to } = this.boxing;
            ctx.fillStyle = 'rgba(255,255,255,0.1)';
            ctx.strokeStyle = '#ffffff';
            ctx.setLineDash([4, 3]);
            ctx.fillRect(...from, to[0] - from[0], to[1] - from[1]);
            ctx.strokeRect(...from, to[0] - from[0], to[1] - from[1]);
            ctx.setLineDash([]);
        }
        if (this.demo && this.pointerMark) {
            ctx.strokeStyle = '#ffc800';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(...this.pointerMark, 11, 0, Math.PI * 2); ctx.stroke();
        }
    }
}
