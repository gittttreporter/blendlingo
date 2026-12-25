// Geometry tests. They need no browser: the file is a plain script, so it runs in Node.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const Mesh = new Function(`${readFileSync('src/editor/mesh.js', 'utf8')}; return Mesh;`)();
const P = Mesh.primitives;
const TOP = new Set([1]); // the cube's top face
const allEdges = m => new Set(Mesh.topology(m).keys());

/** Closed, facing outwards, and Euler's V - E + F as expected. */
function expectSolid(m, euler = 2) {
    expect(Mesh.isClosed(m)).toBe(true);
    expect(Mesh.volume(m)).toBeGreaterThan(0);
    expect(m.verts.length - Mesh.topology(m).size + m.faces.length).toBe(euler);
}

test('primitives are closed solids with the right size', () => {
    for (const name of ['cube', 'cylinder', 'cone', 'sphere']) expectSolid(P[name]());
    expectSolid(P.torus(), 0);
    expect(Mesh.volume(P.cube())).toBeCloseTo(8);
});

test('extrude pulls the region out and adds sides', () => {
    const { mesh, moved } = Mesh.extrudeFaces(P.cube(), TOP);
    moved.forEach(v => { mesh.verts[v][2] += 1; });
    expectSolid(mesh);
    expect(mesh.faces).toHaveLength(10);
    expect(Mesh.volume(mesh)).toBeCloseTo(12);
});

test('extruding two neighbouring faces moves them together', () => {
    const { mesh, moved } = Mesh.extrudeFaces(P.cube(), new Set([1, 3]));
    moved.forEach(v => { mesh.verts[v][0] += 1; mesh.verts[v][2] += 1; });
    expectSolid(mesh);
    expect(mesh.faces).toHaveLength(6 + 6);
});

test('extruding a plane makes a closed box', () => {
    const { mesh, moved } = Mesh.extrudeFaces(P.plane(), new Set([0]));
    moved.forEach(v => { mesh.verts[v][2] += 1; });
    expectSolid(mesh);
    expect(mesh.faces).toHaveLength(6);
});

test('extruding an edge adds a face that agrees with its neighbour', () => {
    const { mesh, moved } = Mesh.extrudeEdges(P.plane(), new Set(['0_1']));
    moved.forEach(v => { mesh.verts[v][1] -= 1; });
    expect(mesh.faces).toHaveLength(2);
    expect(Mesh.faceNormal(mesh, 1)).toEqual([0, 0, 1]);
});

test('inset has even thickness and cannot turn inside out', () => {
    const { mesh } = Mesh.insetFaces(P.cube(), TOP, 0.3);
    expectSolid(mesh);
    expect(mesh.faces).toHaveLength(10);
    expect(Math.max(...Mesh.facePoints(mesh, 1).map(p => Math.abs(p[0])))).toBeCloseTo(0.7);
    const huge = Mesh.insetFaces(P.cube(), TOP, 50);
    expect(huge.amount).toBeLessThan(1);
    expect(Mesh.faceNormal(huge.mesh, 1)[2]).toBeCloseTo(1);
});

test('loop cut goes all the way around, with any number of cuts', () => {
    for (const cuts of [1, 3]) {
        const ring = Mesh.edgeRing(P.cube(), '0_4');
        expect(ring.closed).toBe(true);
        const { mesh, edges } = Mesh.loopCut(P.cube(), ring, cuts);
        expectSolid(mesh);
        expect(mesh.faces).toHaveLength(2 + 4 * (cuts + 1));
        expect(edges.size).toBe(4 * cuts);
        expect(Mesh.volume(mesh)).toBeCloseTo(8);
    }
});

test('a slid loop cut stays on its edge', () => {
    const { mesh, edges } = Mesh.loopCut(P.cube(), Mesh.edgeRing(P.cube(), '0_4'), 1, 0.8);
    const heights = [...edges].flatMap(Mesh.edgeVerts).map(v => mesh.verts[v][2]);
    heights.forEach(z => expect(z).toBeCloseTo(0.8));
});

test('a loop cut that ends at a fan leaves no gap', () => {
    const cyl = P.cylinder(8); // vertical cut: runs around the side, caps are 8-gons
    const { mesh } = Mesh.loopCut(cyl, Mesh.edgeRing(cyl, '0_8'));
    expectSolid(mesh);
    const across = Mesh.edgeRing(cyl, '0_1'); // crosses one side quad, ends at both caps
    expectSolid(Mesh.loopCut(cyl, across).mesh);
});

test('bevel works for one edge, a face loop and the whole cube', () => {
    const cube = P.cube();
    const one = Mesh.bevelEdges(cube, new Set(['4_5']), 0.2);
    expectSolid(one.mesh);
    expect(one.mesh.faces).toHaveLength(7);
    expect(Mesh.volume(one.mesh)).toBeCloseTo(8 - 0.2 * 0.2 / 2 * 2);

    const loop = Mesh.bevelEdges(cube, new Set(['4_5', '5_6', '6_7', '4_7']), 0.2);
    expectSolid(loop.mesh);
    expect(loop.mesh.faces).toHaveLength(10);

    const all = Mesh.bevelEdges(cube, allEdges(cube), 0.2);
    expectSolid(all.mesh);
    expect(all.mesh.faces).toHaveLength(6 + 12 + 8);
});

test('bevel keeps other shapes closed too, and clamps its width', () => {
    for (const name of ['cylinder', 'cone', 'sphere', 'torus']) {
        const m = P[name]();
        const { mesh } = Mesh.bevelEdges(m, allEdges(m), 0.02);
        expectSolid(mesh, name === 'torus' ? 0 : 2);
        for (const key of [...allEdges(m)].slice(0, 40)) expect(Mesh.isClosed(Mesh.bevelEdges(m, new Set([key]), 0.02).mesh), `${name} ${key}`).toBe(true);
    }
    expect(Mesh.bevelEdges(P.cube(), allEdges(P.cube()), 99).amount).toBeCloseTo(0.98);
});

test('merge, fill and delete', () => {
    const pyramid = Mesh.mergeAtCenter(P.cube(), new Set([4, 5, 6, 7])).mesh;
    expectSolid(pyramid);
    expect(pyramid.faces).toHaveLength(5);

    const open = Mesh.removeFaces(P.cube(), TOP);
    expect(Mesh.isClosed(open)).toBe(false);
    const rim = new Set(open.verts.map((v, i) => i).filter(i => open.verts[i][2] > 0));
    expectSolid(Mesh.fill(open, rim).mesh);
    expect(Mesh.fill(P.cube(), new Set([4, 5, 6, 7]))).toBeNull(); // already there

    const doubled = { verts: [...P.plane().verts, [1, -1, 0], [3, -1, 0], [3, 1, 0], [1, 1, 0]], faces: [[0, 1, 2, 3], [4, 5, 6, 7]] };
    expect(Mesh.mergeByDistance(doubled, new Set(doubled.verts.keys()))).toMatchObject({ removed: 2 });
});

test('subdivide and Subdivision Surface', () => {
    expectSolid(Mesh.subdivideFaces(P.cube(), TOP).mesh);
    let m = P.cube();
    for (const faces of [24, 96, 384]) {
        m = Mesh.catmullClark(m);
        expectSolid(m);
        expect(m.faces).toHaveLength(faces);
    }
    const sizes = m.verts.map(Mesh.len);
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(1.15); // nearly a ball
});

test('operators can be chained like in a real model', () => {
    let m = P.cylinder(12);
    m = Mesh.insetFaces(m, TOP, 0.15).mesh;
    const cup = Mesh.extrudeFaces(m, TOP);
    cup.moved.forEach(v => { cup.mesh.verts[v][2] -= 1.6; });
    expectSolid(cup.mesh);
    expect(Mesh.volume(cup.mesh)).toBeLessThan(Mesh.volume(P.cylinder(12)) * 0.6);
    expectSolid(Mesh.catmullClark(cup.mesh));
});

test('concave polygons are triangulated correctly', () => {
    const L = [[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]];
    const area = Mesh.triangulate(L).reduce((s, [a, b, c]) => s + Mesh.len(Mesh.cross(Mesh.sub(L[b], L[a]), Mesh.sub(L[c], L[a]))) / 2, 0);
    expect(area).toBeCloseTo(3);
});
