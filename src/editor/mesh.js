/* ==================== 3D EDITOR: MESH GEOMETRY ====================
   Pure functions on { verts: [[x, y, z]], faces: [[i, j, k, ...]] }.
   Blender conventions: Z up, faces counter-clockwise seen from outside. */
const Mesh = (() => {
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = a => Math.hypot(a[0], a[1], a[2]);
    const norm = a => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
    const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
    const average = pts => mul(pts.reduce(add, [0, 0, 0]), 1 / Math.max(1, pts.length));

    const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
    const edgeVerts = key => key.split('_').map(Number);
    const clone = m => ({ verts: m.verts.map(v => [...v]), faces: m.faces.map(f => [...f]) });

    /** Map of edge key -> { a, b, faces: [face index] } */
    function topology(m) {
        const edges = new Map();
        m.faces.forEach((f, fi) => f.forEach((a, i) => {
            const b = f[(i + 1) % f.length], key = edgeKey(a, b);
            if (!edges.has(key)) edges.set(key, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
            edges.get(key).faces.push(fi);
        }));
        return edges;
    }

    /** Newell's method: works for any polygon, also slightly bent ones. */
    function polygonNormal(pts) {
        const n = [0, 0, 0];
        pts.forEach((p, i) => {
            const q = pts[(i + 1) % pts.length];
            n[0] += (p[1] - q[1]) * (p[2] + q[2]);
            n[1] += (p[2] - q[2]) * (p[0] + q[0]);
            n[2] += (p[0] - q[0]) * (p[1] + q[1]);
        });
        return norm(n);
    }
    const facePoints = (m, fi) => m.faces[fi].map(i => m.verts[i]);
    const faceNormal = (m, fi) => polygonNormal(facePoints(m, fi));
    const faceCenter = (m, fi) => average(facePoints(m, fi));

    /** Triangles as index triples into pts. Ear clipping, so concave polygons work too. */
    function triangulate(pts) {
        const n = pts.length;
        if (n === 3) return [[0, 1, 2]];
        const normal = polygonNormal(pts);
        const drop = [0, 1, 2].reduce((best, i) => (Math.abs(normal[i]) > Math.abs(normal[best]) ? i : best), 0);
        const [u, v] = [[1, 2], [2, 0], [0, 1]][drop];
        const flip = normal[drop] < 0 ? -1 : 1;
        const area = (a, b, c) => flip * ((pts[b][u] - pts[a][u]) * (pts[c][v] - pts[a][v]) - (pts[b][v] - pts[a][v]) * (pts[c][u] - pts[a][u]));
        const left = pts.map((_, i) => i), tris = [];
        while (left.length > 3) {
            let ear = -1;
            for (let i = 0; i < left.length && ear < 0; i++) {
                const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
                if (area(a, b, c) <= 1e-12) continue;
                if (left.every(p => p === a || p === b || p === c || area(a, b, p) < -1e-12 || area(b, c, p) < -1e-12 || area(c, a, p) < -1e-12)) ear = i;
            }
            if (ear < 0) ear = 0; // degenerate polygon
            const k = left.length;
            tris.push([left[(ear + k - 1) % k], left[ear], left[(ear + 1) % k]]);
            left.splice(ear, 1);
        }
        tris.push([...left]);
        return tris;
    }

    /** Removes repeated corners, broken faces and unused vertices. map: old vertex index -> new one. */
    function compact(m) {
        const faces = m.faces.map(f => f.filter((v, i) => v !== f[(i + 1) % f.length])).filter(f => new Set(f).size > 2);
        const map = new Map(), verts = [];
        faces.forEach(f => f.forEach(v => { if (!map.has(v)) { map.set(v, verts.length); verts.push(m.verts[v]); } }));
        return { mesh: { verts, faces: faces.map(f => f.map(v => map.get(v))) }, map };
    }

    /* ---------- Primitives (2 m, like Blender's defaults) ---------- */
    const ring = (n, r, z) => Array.from({ length: n }, (_, i) => [r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n), z]);
    const primitives = {
        plane: () => ({ verts: [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], faces: [[0, 1, 2, 3]] }),
        cube: () => ({
            verts: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
            faces: [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
        }),
        cylinder: (n = 16) => ({
            verts: [...ring(n, 1, -1), ...ring(n, 1, 1)],
            faces: [Array.from({ length: n }, (_, i) => n - 1 - i), Array.from({ length: n }, (_, i) => n + i),
                ...Array.from({ length: n }, (_, i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])]
        }),
        cone: (n = 16) => ({
            verts: [...ring(n, 1, -1), [0, 0, 1]],
            faces: [Array.from({ length: n }, (_, i) => n - 1 - i), ...Array.from({ length: n }, (_, i) => [i, (i + 1) % n, n])]
        }),
        sphere: (n = 16, rows = 8) => {
            const verts = [[0, 0, -1]], at = (r, i) => 1 + (r - 1) * n + (i % n), faces = [];
            for (let r = 1; r < rows; r++) {
                const a = -Math.PI / 2 + r * Math.PI / rows;
                verts.push(...ring(n, Math.cos(a), Math.sin(a)));
            }
            const top = verts.push([0, 0, 1]) - 1;
            for (let i = 0; i < n; i++) {
                faces.push([0, at(1, i + 1), at(1, i)], [at(rows - 1, i), at(rows - 1, i + 1), top]);
                for (let r = 1; r < rows - 1; r++) faces.push([at(r, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i)]);
            }
            return { verts, faces };
        },
        torus: (n = 24, k = 8, R = 1, r = 0.35) => {
            const verts = [], faces = [], at = (i, j) => (i % n) * k + (j % k);
            for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
                const a = i * 2 * Math.PI / n, b = j * 2 * Math.PI / k, d = R + r * Math.cos(b);
                verts.push([d * Math.cos(a), d * Math.sin(a), r * Math.sin(b)]);
                faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
            }
            return { verts, faces };
        }
    };

    /* ---------- Modeling operators. Each returns a new mesh, the input is never changed. ---------- */

    /** Extrudes a face region in place. Move the vertices in `moved` to pull it out. */
    function extrudeFaces(m, faceSet) {
        const out = clone(m), copy = new Map();
        const selected = [...faceSet];
        selected.forEach(fi => m.faces[fi].forEach(v => {
            if (!copy.has(v)) copy.set(v, out.verts.push([...m.verts[v]]) - 1);
        }));
        const touchesRest = m.faces.some((f, fi) => !faceSet.has(fi) && f.some(v => copy.has(v)));
        let open = false;
        const edges = topology(m);
        selected.forEach(fi => m.faces[fi].forEach((a, i) => {
            const b = m.faces[fi][(i + 1) % m.faces[fi].length], around = edges.get(edgeKey(a, b)).faces;
            if (around.filter(g => faceSet.has(g)).length !== 1) return; // inside the region
            if (around.length === 1) open = true;
            out.faces.push([a, b, copy.get(b), copy.get(a)]);
        }));
        // A loose sheet becomes a closed box: keep the original as its bottom
        if (open && !touchesRest) selected.forEach(fi => out.faces.push([...m.faces[fi]].reverse()));
        selected.forEach(fi => { out.faces[fi] = m.faces[fi].map(v => copy.get(v)); });
        const { mesh, map } = compact(out);
        return { mesh, moved: new Set([...copy.values()].map(v => map.get(v))), faces: new Set(selected) };
    }

    function extrudeEdges(m, edgeSet) {
        const out = clone(m), copy = new Map(), edges = topology(m), created = new Set();
        const dup = v => { if (!copy.has(v)) copy.set(v, out.verts.push([...m.verts[v]]) - 1); return copy.get(v); };
        edgeSet.forEach(key => {
            let { a, b, faces } = edges.get(key);
            const f = m.faces[faces[0]];
            if (f[(f.indexOf(a) + 1) % f.length] === b) [a, b] = [b, a]; // opposite winding to the neighbour
            out.faces.push([a, b, dup(b), dup(a)]);
            created.add(edgeKey(dup(a), dup(b)));
        });
        return { mesh: out, moved: new Set(copy.values()), edges: created };
    }

    /** Insets a face region by `amount` metres with even thickness. */
    function insetFaces(m, faceSet, amount) {
        const out = clone(m), edges = topology(m), inward = new Map(), border = [];
        let limit = Infinity;
        faceSet.forEach(fi => {
            const f = m.faces[fi], n = faceNormal(m, fi), c = faceCenter(m, fi);
            f.forEach((a, i) => {
                const b = f[(i + 1) % f.length];
                if (edges.get(edgeKey(a, b)).faces.filter(g => faceSet.has(g)).length !== 1) return;
                const dir = norm(cross(n, sub(m.verts[b], m.verts[a])));
                limit = Math.min(limit, dot(sub(c, m.verts[a]), dir));
                [a, b].forEach(v => { if (!inward.has(v)) inward.set(v, []); inward.get(v).push(dir); });
                border.push([a, b]);
            });
        });
        const d = Math.max(0, Math.min(amount, limit * 0.98)), copy = new Map();
        inward.forEach((dirs, v) => {
            const [p, q = p] = dirs;
            const move = mul(add(p, q), d / Math.max(0.15, 1 + dot(p, q)));
            copy.set(v, out.verts.push(add(m.verts[v], move)) - 1);
        });
        faceSet.forEach(fi => { out.faces[fi] = m.faces[fi].map(v => copy.get(v) ?? v); });
        border.forEach(([a, b]) => out.faces.push([a, b, copy.get(b), copy.get(a)]));
        return { mesh: out, faces: new Set(faceSet), amount: d };
    }

    /** Walks across quads from an edge. Returns the crossed edges as matching [from, to] pairs, or null. */
    function edgeRing(m, startKey) {
        const edges = topology(m), start = edges.get(startKey);
        if (!start) return null;
        const seen = new Set();
        const walk = (pair, face) => {
            const pairs = [];
            while (face !== undefined && !seen.has(face) && m.faces[face].length === 4) {
                seen.add(face);
                const f = m.faces[face], i = f.indexOf(pair[0]);
                const next = f[(i + 1) % 4] === pair[1] ? [f[(i + 3) % 4], f[(i + 2) % 4]] : [f[(i + 1) % 4], f[(i + 2) % 4]];
                pairs.push(next);
                pair = next;
                face = edges.get(edgeKey(...pair)).faces.find(g => g !== face);
            }
            return pairs;
        };
        const first = [start.a, start.b];
        const ahead = walk(first, start.faces[0]);
        const closed = ahead.length > 0 && edgeKey(...ahead[ahead.length - 1]) === startKey;
        if (closed) return { pairs: [first, ...ahead.slice(0, -1)], closed, faces: seen };
        const behind = start.faces.length > 1 ? walk(first, start.faces[1]) : [];
        const pairs = [...behind.reverse(), first, ...ahead];
        return pairs.length > 1 ? { pairs, closed, faces: seen } : null;
    }

    /** Where each cut crosses an edge, 0..1. slide moves them from -1 to 1. */
    const cutPositions = (cuts, slide = 0) => Array.from({ length: cuts }, (_, i) => {
        const t = (i + 1) / (cuts + 1);
        return Math.max(0.01, Math.min(0.99, t + slide * (slide < 0 ? t : 1 - t)));
    });

    function loopCut(m, loop, cuts = 1, slide = 0) {
        const out = clone(m), points = new Map(), at = cutPositions(cuts, slide);
        loop.pairs.forEach(([a, b]) => {
            points.set(edgeKey(a, b), { from: a, ids: at.map(t => out.verts.push(lerp(m.verts[a], m.verts[b], t)) - 1) });
        });
        const along = (a, b) => { // new vertices going from a to b
            const p = points.get(edgeKey(a, b));
            return p ? (p.from === a ? p.ids : [...p.ids].reverse()) : [];
        };
        const created = new Set();
        out.faces = m.faces.flatMap((f, fi) => {
            if (!loop.faces.has(fi)) return [f.flatMap((a, i) => [a, ...along(a, f[(i + 1) % f.length])])];
            const i = f.findIndex((a, k) => points.has(edgeKey(a, f[(k + 1) % 4])) && points.has(edgeKey(f[(k + 3) % 4], f[(k + 2) % 4])));
            const [a, b, c, d] = [0, 1, 2, 3].map(k => f[(i + k) % 4]);
            const near = [a, ...along(a, b), b], far = [d, ...along(d, c), c];
            return near.slice(1).map((v, k) => {
                if (k < cuts) created.add(edgeKey(v, far[k + 1]));
                return [near[k], v, far[k + 1], far[k]];
            });
        });
        return { mesh: out, edges: created };
    }

    /** Bevels edges with one segment. Handles corners where any number of beveled edges meet. */
    function bevelEdges(m, edgeSet, width) {
        const edges = topology(m);
        const beveled = new Set([...edgeSet].filter(k => edges.get(k)?.faces.length === 2));
        if (!beveled.size) return null;
        const corners = new Set([...beveled].flatMap(edgeVerts));
        let w = Math.max(0, width);
        edges.forEach(({ a, b }) => {
            const ends = corners.has(a) + corners.has(b);
            if (ends) w = Math.min(w, len(sub(m.verts[a], m.verts[b])) * (ends === 2 ? 0.49 : 0.98));
        });

        const verts = m.verts.map(v => [...v]), slidePoints = new Map();
        const direction = (from, to) => norm(sub(m.verts[to], m.verts[from]));
        const other = (key, v) => edgeVerts(key).find(x => x !== v);
        /** Point on a non-beveled edge next to corner v, or null when that edge does not touch a bevel. */
        const slidePoint = (key, v) => {
            const id = `${key}@${v}`;
            if (slidePoints.has(id)) return slidePoints.get(id);
            let point = null;
            for (const fi of edges.get(key).faces) {
                const f = m.faces[fi], i = f.indexOf(v), n = f.length;
                const beside = [f[(i + n - 1) % n], f[(i + 1) % n]].find(u => edgeKey(u, v) !== key);
                if (!beveled.has(edgeKey(beside, v))) continue;
                const along = direction(v, other(key, v));
                const sin = Math.max(0.3, len(cross(along, direction(v, beside))));
                point = verts.push(add(m.verts[v], mul(along, Math.min(w / sin, len(sub(m.verts[v], m.verts[other(key, v)])) * 0.49)))) - 1;
                break;
            }
            slidePoints.set(id, point);
            return point;
        };
        // What replaces corner i of a face, ordered from the previous edge to the next one
        const cornerCache = new Map();
        const cornerPoints = (fi, v) => {
            const id = `${fi}:${v}`;
            if (cornerCache.has(id)) return cornerCache.get(id);
            const f = m.faces[fi], i = f.indexOf(v), n = f.length;
            const p = f[(i + n - 1) % n], q = f[(i + 1) % n], before = edgeKey(p, v), after = edgeKey(v, q);
            let ids;
            if (!corners.has(v)) ids = [v];
            else if (beveled.has(before) && beveled.has(after)) {
                const a = direction(v, p), b = direction(v, q), sin = len(cross(a, b));
                const move = sin > 0.1 ? mul(add(a, b), w / sin) : mul(norm(cross(faceNormal(m, fi), b)), w);
                ids = [verts.push(add(m.verts[v], move)) - 1];
            } else if (beveled.has(before)) ids = [slidePoint(after, v)];
            else if (beveled.has(after)) ids = [slidePoint(before, v)];
            else {
                const a = slidePoint(before, v), b = slidePoint(after, v);
                ids = a !== null && b !== null ? [a, b] : [a, v, b].filter(x => x !== null);
            }
            cornerCache.set(id, ids);
            return ids;
        };

        const faces = m.faces.map((f, fi) => f.flatMap(v => cornerPoints(fi, v)));
        const created = [];
        beveled.forEach(key => {
            const { faces: [f, g], a, b } = edges.get(key), loop = m.faces[f];
            const [from, to] = loop[(loop.indexOf(a) + 1) % loop.length] === b ? [a, b] : [b, a];
            created.push([cornerPoints(f, to)[0], cornerPoints(f, from)[0], cornerPoints(g, from).at(-1), cornerPoints(g, to)[0]]);
        });
        // Fill the hole that is left where three or more points surround a corner
        corners.forEach(v => {
            const start = m.faces.findIndex(f => f.includes(v)), around = [];
            let fi = start;
            do {
                around.push(...cornerPoints(fi, v));
                const f = m.faces[fi], here = fi;
                fi = edges.get(edgeKey(v, f[(f.indexOf(v) + 1) % f.length])).faces.find(g => g !== here);
            } while (fi !== undefined && fi !== start);
            const cap = around.filter((p, i) => p !== around[(i + 1) % around.length]);
            if (fi === undefined || cap.length < 3) return;
            created.push(cap.reverse()); // the faces were visited in their own winding, the cap runs against it
        });
        const total = faces.length;
        const { mesh } = compact({ verts, faces: [...faces, ...created] });
        return { mesh, faces: new Set(mesh.faces.map((_, i) => i).filter(i => i >= total)), amount: w };
    }

    /** Replaces vertices using a map old index -> new index, dropping what collapses. */
    function remap(m, target) {
        const kept = compact({ verts: m.verts, faces: m.faces.map(f => f.map(v => target.get(v) ?? v)) });
        const seen = new Set();
        kept.mesh.faces = kept.mesh.faces.filter(f => {
            const id = [...f].sort((a, b) => a - b).join();
            return !seen.has(id) && seen.add(id);
        });
        return kept;
    }

    function mergeAtCenter(m, vertSet) {
        const out = clone(m), id = out.verts.push(average([...vertSet].map(v => m.verts[v]))) - 1;
        const { mesh, map } = remap(out, new Map([...vertSet].map(v => [v, id])));
        return { mesh, verts: new Set(map.has(id) ? [map.get(id)] : []) };
    }

    function mergeByDistance(m, vertSet, limit = 0.001) {
        const target = new Map(), list = [...vertSet];
        list.forEach((v, i) => {
            const near = list.slice(0, i).find(u => !target.has(u) && len(sub(m.verts[u], m.verts[v])) <= limit);
            if (near !== undefined) target.set(v, near);
        });
        const { mesh, map } = remap(m, target);
        return { mesh, removed: target.size, verts: new Set(list.filter(v => map.has(v)).map(v => map.get(v))) };
    }

    /** New face through the selected vertices, or null if there is nothing to fill. */
    function fill(m, vertSet) {
        const ids = [...vertSet];
        if (ids.length < 3) return null;
        const edges = topology(m), n0 = polygonNormal(ids.map(i => m.verts[i]));
        const c = average(ids.map(i => m.verts[i]));
        // Order the corners around the centre, in the plane that fits them best
        let normal = n0;
        for (let i = 0; i < ids.length && len(normal) < 0.5; i++) normal = norm(cross(sub(m.verts[ids[0]], c), sub(m.verts[ids[i]], c)));
        const x = norm(sub(m.verts[ids[0]], c)), y = cross(normal, x);
        const angle = i => Math.atan2(dot(sub(m.verts[i], c), y), dot(sub(m.verts[i], c), x));
        let loop = ids.sort((a, b) => angle(a) - angle(b));
        if (m.faces.some(f => f.length === loop.length && f.every(v => vertSet.has(v)))) return null;
        const clash = loop.some((a, i) => {
            const b = loop[(i + 1) % loop.length], e = edges.get(edgeKey(a, b));
            return e && e.faces.some(fi => { const f = m.faces[fi]; return f[(f.indexOf(a) + 1) % f.length] === b; });
        });
        if (clash) loop = loop.reverse();
        const out = clone(m);
        return { mesh: out, faces: new Set([out.faces.push(loop) - 1]) };
    }

    const removeFaces = (m, faceSet) => compact({ verts: m.verts, faces: m.faces.filter((_, i) => !faceSet.has(i)) }).mesh;

    /** Splits every selected face into quads around its centre. */
    function subdivideFaces(m, faceSet) {
        const out = clone(m), mids = new Map(), edges = topology(m);
        const mid = (a, b) => {
            const key = edgeKey(a, b);
            if (!mids.has(key)) mids.set(key, out.verts.push(lerp(m.verts[a], m.verts[b], 0.5)) - 1);
            return mids.get(key);
        };
        faceSet.forEach(fi => m.faces[fi].forEach((a, i, f) => mid(a, f[(i + 1) % f.length])));
        const created = new Set(), faces = [];
        m.faces.forEach((f, fi) => {
            const n = f.length;
            if (!faceSet.has(fi)) {
                faces.push(f.flatMap((a, i) => { const k = edgeKey(a, f[(i + 1) % n]); return mids.has(k) && edges.has(k) ? [a, mids.get(k)] : [a]; }));
                return;
            }
            const c = out.verts.push(faceCenter(m, fi)) - 1;
            f.forEach((a, i) => created.add(faces.push([a, mid(a, f[(i + 1) % n]), c, mid(f[(i + n - 1) % n], a)]) - 1));
        });
        out.faces = faces;
        return { mesh: out, faces: created };
    }

    /** One level of Catmull-Clark, the algorithm behind Subdivision Surface. */
    function catmullClark(m) {
        const edges = topology(m), centers = m.faces.map((_, i) => faceCenter(m, i));
        const verts = [], edgeIds = new Map(), touching = m.verts.map(() => ({ faces: [], mids: [], border: [] }));
        m.faces.forEach((f, fi) => f.forEach(v => touching[v].faces.push(centers[fi])));
        edges.forEach(({ a, b }, key) => {
            const mid = lerp(m.verts[a], m.verts[b], 0.5), border = edges.get(key).faces.length !== 2;
            [a, b].forEach(v => { touching[v].mids.push(mid); if (border) touching[v].border.push(mid); });
        });
        m.verts.forEach((p, i) => {
            const { faces, mids, border } = touching[i], n = faces.length;
            if (!n) verts.push([...p]);
            else if (border.length) verts.push(border.length === 2 ? add(mul(p, 0.5), mul(add(border[0], border[1]), 0.25)) : [...p]);
            else verts.push(mul(add(add(average(faces), mul(average(mids), 2)), mul(p, n - 3)), 1 / n));
        });
        edges.forEach(({ a, b, faces }, key) => {
            const mid = lerp(m.verts[a], m.verts[b], 0.5);
            edgeIds.set(key, verts.push(faces.length === 2 ? mul(add(add(m.verts[a], m.verts[b]), add(centers[faces[0]], centers[faces[1]])), 0.25) : mid) - 1);
        });
        const faces = [];
        m.faces.forEach((f, fi) => {
            const c = verts.push(centers[fi]) - 1, n = f.length;
            f.forEach((a, i) => faces.push([a, edgeIds.get(edgeKey(a, f[(i + 1) % n])), c, edgeIds.get(edgeKey(f[(i + n - 1) % n], a))]));
        });
        return { verts, faces };
    }

    /** True when every edge has exactly two faces that agree on their direction. */
    function isClosed(m) {
        const seen = new Set();
        for (const f of m.faces) for (let i = 0; i < f.length; i++) {
            const id = `${f[i]}>${f[(i + 1) % f.length]}`;
            if (seen.has(id)) return false;
            seen.add(id);
        }
        return [...seen].every(id => seen.has(id.split('>').reverse().join('>')));
    }

    /** Signed volume: positive when all faces point outwards. */
    const volume = m => m.faces.reduce((sum, _, fi) => {
        const p = facePoints(m, fi);
        return sum + triangulate(p).reduce((s, [a, b, c]) => s + dot(p[a], cross(p[b], p[c])) / 6, 0);
    }, 0);

    return {
        add, sub, mul, dot, cross, len, norm, lerp, average, edgeKey, edgeVerts, clone, topology, polygonNormal, faceNormal, faceCenter, facePoints,
        triangulate, compact, primitives, extrudeFaces, extrudeEdges, insetFaces, edgeRing, cutPositions, loopCut, bevelEdges, mergeAtCenter,
        mergeByDistance, fill, removeFaces, subdivideFaces, catmullClark, isClosed, volume
    };
})();
