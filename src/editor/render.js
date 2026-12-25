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

    /** Fallback: paints from far to near instead of using a depth buffer. */
    render2D(batches, width, height, dpr, background) {
        const { ctx } = this, S = TriangleRenderer.STRIDE;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = `rgb(${background.map(v => v * 255).join()})`;
        ctx.fillRect(0, 0, width, height);
        const paint = ({ data, i, solid }) => {
            const [r, g, b, a] = [3, 4, 5, 6].map(k => (data[i + k] + data[i + S + k] + data[i + 2 * S + k]) / 3);
            ctx.fillStyle = ctx.strokeStyle = `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},${a})`;
            ctx.beginPath();
            ctx.moveTo(data[i], data[i + 1]);
            ctx.lineTo(data[i + S], data[i + S + 1]);
            ctx.lineTo(data[i + 2 * S], data[i + 2 * S + 1]);
            ctx.closePath();
            ctx.fill();
            if (solid) { ctx.lineWidth = 0.6; ctx.stroke(); } // closes hairline gaps
        };
        const pending = [];
        for (const { data, depth, write } of batches) {
            for (let i = 0; i < data.length; i += 3 * S) {
                const item = { data, i, solid: write, z: (data[i + 2] + data[i + S + 2] + data[i + 2 * S + 2]) / 3 };
                if (depth) pending.push(item);
                else { pending.sort((p, q) => q.z - p.z).splice(0).forEach(paint); paint(item); }
            }
        }
        pending.sort((p, q) => q.z - p.z).forEach(paint);
    }

    dispose() {
        this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
}
