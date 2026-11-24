// webgl point cloud renderer with orbit controls

// basic matrix operations
const Mat4 = {
    create() {
        const out = new Float32Array(16);
        out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
        return out;
    },
    perspective(out, fovy, aspect, near, far) {
        const f = 1.0 / Math.tan(fovy / 2);
        out.fill(0);
        out[0] = f / aspect;
        out[5] = f;
        out[10] = (far + near) / (near - far);
        out[11] = -1;
        out[14] = (2 * far * near) / (near - far);
        return out;
    },
    lookAt(out, eye, target, up) {
        let z0 = eye[0] - target[0], z1 = eye[1] - target[1], z2 = eye[2] - target[2];
        let len = Math.hypot(z0, z1, z2) || 1;
        z0 /= len; z1 /= len; z2 /= len;

        let x0 = up[1] * z2 - up[2] * z1;
        let x1 = up[2] * z0 - up[0] * z2;
        let x2 = up[0] * z1 - up[1] * z0;
        len = Math.hypot(x0, x1, x2) || 1;
        x0 /= len; x1 /= len; x2 /= len;

        const y0 = z1 * x2 - z2 * x1;
        const y1 = z2 * x0 - z0 * x2;
        const y2 = z0 * x1 - z1 * x0;

        out[0] = x0; out[1] = y0; out[2] = z0; out[3] = 0;
        out[4] = x1; out[5] = y1; out[6] = z1; out[7] = 0;
        out[8] = x2; out[9] = y2; out[10] = z2; out[11] = 0;
        out[12] = -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]);
        out[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
        out[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
        out[15] = 1;
        return out;
    },
    multiply(out, a, b) {
        const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
        const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
        const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
        const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

        for (let i = 0; i < 4; i++) {
            const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
            out[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
            out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
            out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
            out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
        }
        return out;
    }
};

// simple vertex and fragment shader
const VS_SRC = `
attribute vec3 a_pos;
attribute vec3 a_col;
uniform mat4 u_mvp;
uniform float u_size;
varying vec3 v_col;

void main() {
    v_col = a_col;
    gl_Position = u_mvp * vec4(a_pos, 1.0);
    gl_PointSize = u_size;
}
`;

const FS_SRC = `
precision mediump float;
varying vec3 v_col;

void main() {
    gl_FragColor = vec4(v_col, 1.0);
}
`;

class PointCloudViewer {
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
        if (!this.gl) {
            console.error("webgl not supported");
            return;
        }

        // camera settings
        this.camera = {
            target: [0, 0, 0],
            distance: 2.2,
            azimuth: Math.PI / 4,
            elevation: Math.PI / 6,
            fov: 45 * Math.PI / 180
        };

        this.pointSize = options.pointSize || 2.5;
        this.pointCount = 0;
        this.posBuffer = null;
        this.colBuffer = null;

        // sync callback
        this.onCameraChange = options.onCameraChange || null;

        this.isDragging = false;
        this.isPanning = false;
        this.lastX = 0;
        this.lastY = 0;

        this.initShaders();
        this.initEvents();
        this.render();
    }

    initShaders() {
        const gl = this.gl;
        gl.clearColor(0.06, 0.07, 0.08, 1.0);
        gl.enable(gl.DEPTH_TEST);

        // compile vertex shader
        const vs = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(vs, VS_SRC);
        gl.compileShader(vs);

        // compile fragment shader
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(fs, FS_SRC);
        gl.compileShader(fs);

        this.program = gl.createProgram();
        gl.attachShader(this.program, vs);
        gl.attachShader(this.program, fs);
        gl.linkProgram(this.program);

        this.attribs = {
            pos: gl.getAttribLocation(this.program, "a_pos"),
            col: gl.getAttribLocation(this.program, "a_col")
        };
        this.uniforms = {
            mvp: gl.getUniformLocation(this.program, "u_mvp"),
            size: gl.getUniformLocation(this.program, "u_size")
        };
    }

    // set point cloud to display
    setPointCloud(scan, customColors = null) {
        if (!scan || !scan.positions) return;
        const gl = this.gl;

        // center points so camera views it nicely
        let pts = scan.positions;
        if (scan.center) {
            pts = new Float32Array(scan.positions.length);
            const [cx, cy, cz] = scan.center;
            for (let i = 0; i < scan.positions.length; i += 3) {
                pts[i] = scan.positions[i] - cx;
                pts[i + 1] = scan.positions[i + 1] - cy;
                pts[i + 2] = scan.positions[i + 2] - cz;
            }
        }

        // position buffer
        if (!this.posBuffer) this.posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);

        // color buffer
        const cols = customColors || scan.colors;
        if (!this.colBuffer) this.colBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.colBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, cols, gl.STATIC_DRAW);

        this.pointCount = pts.length / 3;

        // adjust camera distance to fit size
        if (scan.size) {
            const maxDim = Math.max(scan.size[0], scan.size[1], scan.size[2]) || 1.0;
            this.camera.distance = maxDim * 1.8;
        }

        this.render();
    }

    // clear current view
    clear() {
        this.pointCount = 0;
        this.render();
    }

    // reset camera
    resetView() {
        this.camera.target = [0, 0, 0];
        this.camera.azimuth = Math.PI / 4;
        this.camera.elevation = Math.PI / 6;
        if (this.onCameraChange) this.onCameraChange(this.camera);
        this.render();
    }

    //sync camera from partner viewport
    syncCamera(otherCam) {
        this.camera.distance = otherCam.distance;
        this.camera.azimuth = otherCam.azimuth;
        this.camera.elevation = otherCam.elevation;
        this.camera.target = [...otherCam.target];
        this.render();
    }

    initEvents() {
        const c = this.canvas;

        c.addEventListener("mousedown", (e) => {
            e.preventDefault();
            this.isDragging = true;
            this.isPanning = e.button === 2 || e.shiftKey;
            this.lastX = e.clientX;
            this.lastY = e.clientY;
        });

        window.addEventListener("mousemove", (e) => {
            if (!this.isDragging) return;
            const dx = e.clientX - this.lastX;
            const dy = e.clientY - this.lastY;
            this.lastX = e.clientX;
            this.lastY = e.clientY;

            if (this.isPanning) {
                // pan target
                const speed = this.camera.distance * 0.0015;
                const sinA = Math.sin(this.camera.azimuth);
                const cosA = Math.cos(this.camera.azimuth);
                this.camera.target[0] -= (cosA * dx - sinA * dy) * speed;
                this.camera.target[1] += dy * speed;
                this.camera.target[2] -= (sinA * dx + cosA * dy) * speed;
            } else {
                // orbit around
                this.camera.azimuth -= dx * 0.008;
                this.camera.elevation += dy * 0.008;
                const maxEl = Math.PI / 2 - 0.03;
                this.camera.elevation = Math.max(-maxEl, Math.min(maxEl, this.camera.elevation));
            }

            if (this.onCameraChange) this.onCameraChange(this.camera);
            this.render();
        });

        window.addEventListener("mouseup", () => {
            this.isDragging = false;
        });

        c.addEventListener("wheel", (e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 0.9 : 1.1;
            this.camera.distance = Math.max(0.1, Math.min(10000.0, this.camera.distance * factor));
            if (this.onCameraChange) this.onCameraChange(this.camera);
            this.render();
        }, { passive: false });

        c.addEventListener("contextmenu", (e) => e.preventDefault());

        // resize observer
        const ro = new ResizeObserver(() => this.resize());
        ro.observe(c);
    }

    resize() {
        const w = this.canvas.clientWidth || 300;
        const h = this.canvas.clientHeight || 200;
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
            this.gl.viewport(0, 0, w, h);
            this.render();
        }
    }

    render() {
        const gl = this.gl;
        if (!gl || !this.program) return;

        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (this.pointCount === 0) return;

        const aspect = (this.canvas.width || 1) / (this.canvas.height || 1);
        const proj = Mat4.perspective(
            Mat4.create(),
            this.camera.fov,
            aspect,
            0.01,
            Math.max(50.0, this.camera.distance * 2)
        );

        // compute eye position from spherical angles
        const d = this.camera.distance;
        const cosEl = Math.cos(this.camera.elevation);
        const eyeX = this.camera.target[0] + d * cosEl * Math.sin(this.camera.azimuth);
        const eyeY = this.camera.target[1] + d * Math.sin(this.camera.elevation);
        const eyeZ = this.camera.target[2] + d * cosEl * Math.cos(this.camera.azimuth);

        const view = Mat4.lookAt(Mat4.create(), [eyeX, eyeY, eyeZ], this.camera.target, [0, 1, 0]);
        const mvp = Mat4.multiply(Mat4.create(), proj, view);

        gl.useProgram(this.program);
        gl.uniformMatrix4fv(this.uniforms.mvp, false, mvp);
        gl.uniform1f(this.uniforms.size, this.pointSize);

        // draw points
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.enableVertexAttribArray(this.attribs.pos);
        gl.vertexAttribPointer(this.attribs.pos, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.colBuffer);
        gl.enableVertexAttribArray(this.attribs.col);
        gl.vertexAttribPointer(this.attribs.col, 3, gl.FLOAT, false, 0, 0);

        gl.drawArrays(gl.POINTS, 0, this.pointCount);
    }
}

if (typeof window !== "undefined") {
    window.PointCloudViewer = PointCloudViewer;
}
