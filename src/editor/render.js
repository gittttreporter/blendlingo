/* ==================== 3D EDITOR: RENDERER ====================
   Draws lists of already projected triangles. Lines and dots arrive as thin triangles.
   Uses WebGL, or plain 2D canvas when the graphics card is not available. */
class TriangleRenderer {
    static STRIDE = 7; // x, y in pixels, z from 0 (near) to 1 (far), r, g, b, a

    constructor(canvas) {
        this.canvas = canvas;
        const options = { antialias: true, alpha: false, depth: true };
        this.gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
        if (this.gl) {
            canvas.addEventListener('webglcontextlost', e => e.preventDefault());
            canvas.addEventListener('webglcontextrestored', () => { this.setup(); this.onRestore?.(); });
            this.setup();
        } else {
            this.ctx = canvas.getContext('2d');
        }
    }

    setup() {
        const gl = this.gl, program = gl.createProgram();
        const shader = (type, source) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, source);
            gl.compileShader(s);
            gl.attachShader(program, s);
        };
        shader(gl.VERTEX_SHADER, `attribute vec3 p; attribute vec4 c; uniform vec2 size; varying vec4 color;
            void main() { color = c; gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, p.z * 2.0 - 1.0, 1.0); }`);
        shader(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 color; void main() { gl_FragColor = vec4(color.rgb * color.a, color.a); }');
        gl.linkProgram(program);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        [['p', 3, 0], ['c', 4, 12]].forEach(([name, size, offset]) => {
            const at = gl.getAttribLocation(program, name);
            gl.enableVertexAttribArray(at);
            gl.vertexAttribPointer(at, size, gl.FLOAT, false, TriangleRenderer.STRIDE * 4, offset);
        });
        this.size = gl.getUniformLocation(program, 'size');
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthFunc(gl.LEQUAL);
    }

    /** batches: [{ data: number[], depth: hidden by closer things, write: hides farther things }] */
    render(batches, width, height, background) {
        const dpr = Math.min(3, window.devicePixelRatio || 1), W = Math.round(width * dpr), H = Math.round(height * dpr);
        if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
        if (!this.gl) return this.render2D(batches, width, height, dpr, background);
        const gl = this.gl;
        gl.viewport(0, 0, W, H);
        gl.depthMask(true);
        gl.clearColor(...background, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform2f(this.size, width, height);
        for (const { data, depth, write } of batches) {
            if (!data.length) continue;
            gl[depth ? 'enable' : 'disable'](gl.DEPTH_TEST);
            gl.depthMask(!!write);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
            gl.drawArrays(gl.TRIANGLES, 0, data.length / TriangleRenderer.STRIDE);
        }
    }

    /** Fallback without a graphics card: fills the pixels one by one, with the same depth rules as WebGL. */
    render2D(batches, width, height, dpr, background) {
        const { ctx } = this, S = TriangleRenderer.STRIDE;
        const fine = width * height * 4 < 2.6e6 ? 2 : 1; // twice the resolution, scaled down for smooth edges
        const W = Math.max(1, Math.round(width * fine)), H = Math.max(1, Math.round(height * fine));
        if (this.buffer?.width !== W || this.buffer?.height !== H) {
            this.buffer = Object.assign(document.createElement('canvas'), { width: W, height: H });
            this.image = this.buffer.getContext('2d').createImageData(W, H);
            this.depths = new Float32Array(W * H);
        }
        const px = this.image.data, depths = this.depths, bg = background.map(v => Math.round(v * 255));
        new Uint32Array(px.buffer).fill((255 << 24 | bg[2] << 16 | bg[1] << 8 | bg[0]) >>> 0);
        depths.fill(1);
        for (const { data, depth, write } of batches) {
            for (let i = 0; i < data.length; i += 3 * S) {
                const ax = data[i] * fine, ay = data[i + 1] * fine;
                const bx = data[i + S] * fine, by = data[i + S + 1] * fine, cx = data[i + 2 * S] * fine, cy = data[i + 2 * S + 1] * fine;
                const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
                if (!area) continue;
                // z and colour change evenly across the triangle: value = start + x * perX + y * perY
                const start = [], perX = [], perY = [];
                for (let k = 0; k < 5; k++) {
                    const a = data[i + 2 + k], b = data[i + S + 2 + k] - a, c = data[i + 2 * S + 2 + k] - a;
                    perX[k] = (b * (cy - ay) - c * (by - ay)) / area;
                    perY[k] = (c * (bx - ax) - b * (cx - ax)) / area;
                    start[k] = a - ax * perX[k] - ay * perY[k];
                }
                const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), bottom = Math.min(H, Math.ceil(Math.max(ay, by, cy) - 0.5));
                for (let y = top; y < bottom; y++) {
                    const yc = y + 0.5;
                    let from = Infinity, to = -Infinity;
                    const cross = (x0, y0, x1, y1) => {
                        if ((y0 <= yc) === (y1 <= yc)) return;
                        const x = x0 + (yc - y0) / (y1 - y0) * (x1 - x0);
                        if (x < from) from = x;
                        if (x > to) to = x;
                    };
                    cross(ax, ay, bx, by); cross(bx, by, cx, cy); cross(cx, cy, ax, ay);
                    const end = Math.min(W, Math.ceil(to - 0.5));
                    for (let x = Math.max(0, Math.ceil(from - 0.5)); x < end; x++) {
                        const xc = x + 0.5, at = y * W + x, z = Math.fround(start[0] + xc * perX[0] + yc * perY[0]);
                        if (z < 0 || z > 1 || (depth && z > depths[at])) continue;
                        if (depth && write) depths[at] = z;
                        const alpha = start[4] + xc * perX[4] + yc * perY[4], o = at * 4;
                        for (let k = 0; k < 3; k++) px[o + k] = (start[k + 1] + xc * perX[k + 1] + yc * perY[k + 1]) * 255 * alpha + px[o + k] * (1 - alpha);
                    }
                }
            }
        }
        this.buffer.getContext('2d').putImageData(this.image, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this.buffer, 0, 0, this.canvas.width, this.canvas.height);
    }

    dispose() {
        this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
}
