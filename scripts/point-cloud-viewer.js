/**
 * OceaneeringDataVisualisation - High-Performance WebGL Point Cloud Viewer
 * Provides zero-dependency 3D point cloud rendering, interactive orbit/pan/zoom controls,
 * dual-viewport camera synchronization, overlay blending, and cross-section clipping.
 */

// Basic 4x4 Matrix Mathematics
const Mat4 = {
    create() {
        const out = new Float32Array(16);
        out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
        return out;
    },
    perspective(out, fovyRad, aspect, near, far) {
        const f = 1.0 / Math.tan(fovyRad / 2);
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

        let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
        out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

        b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
        out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

        b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
        out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

        b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
        out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        out[13] = b0 * a01 + b1 * a10 + b2 * a20 + b3 * a30;
        out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
        return out;
    }
};

const VS_SOURCE = `
attribute vec3 a_position;
attribute vec3 a_color;

uniform mat4 u_mvp;
uniform float u_pointSize;
uniform vec4 u_clipPlane;

varying vec3 v_color;
varying float v_clipDist;

void main() {
    v_color = a_color;
    v_clipDist = dot(u_clipPlane.xyz, a_position) + u_clipPlane.w;
    gl_Position = u_mvp * vec4(a_position, 1.0);
    gl_PointSize = u_pointSize;
}
`;

const FS_SOURCE = `
precision mediump float;
varying vec3 v_color;
varying float v_clipDist;
uniform float u_opacity;

void main() {
    if (v_clipDist < 0.0) discard;
    gl_FragColor = vec4(v_color, u_opacity);
}
`;

class PointCloudViewer {
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.options = options;
        this.gl = canvas.getContext("webgl", { antialias: true, alpha: false }) ||
                  canvas.getContext("experimental-webgl");

        if (!this.gl) {
            console.error("WebGL not supported on this browser.");
            return;
        }

        // Camera state
        this.camera = {
            target: [0, 0, 0],
            distance: 2.2,
            azimuth: Math.PI / 4,
            elevation: Math.PI / 6,
            fov: 45 * Math.PI / 180,
            near: 0.01,
            far: 50.0
        };

        // Render parameters
        this.pointSize = options.pointSize || 2.5;
        this.clipPlane = [0, 0, 0, 1.0]; // no clipping by default
        this.opacity = 1.0;

        // Point clouds loaded into viewer: list of { id, posBuf, colBuf, count, colorMode, opacity, visible }
        this.layers = [];

        // Interaction state
        this.isDragging = false;
        this.isPanning = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;

        // Callback for synchronizing partner viewers
        this.onCameraChange = options.onCameraChange || null;

        this.initGL();
        this.setupEvents();
        this.render();
    }

    initGL() {
        const gl = this.gl;
        gl.clearColor(0.07, 0.07, 0.07, 1.0); // #111111
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        // Compile shaders
        const vs = this.createShader(gl.VERTEX_SHADER, VS_SOURCE);
        const fs = this.createShader(gl.FRAGMENT_SHADER, FS_SOURCE);

        this.program = gl.createProgram();
        gl.attachShader(this.program, vs);
        gl.attachShader(this.program, fs);
        gl.linkProgram(this.program);

        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
            console.error("Shader Program Error:", gl.getProgramInfoLog(this.program));
        }

        this.attribs = {
            position: gl.getAttribLocation(this.program, "a_position"),
            color: gl.getAttribLocation(this.program, "a_color")
        };

        this.uniforms = {
            mvp: gl.getUniformLocation(this.program, "u_mvp"),
            pointSize: gl.getUniformLocation(this.program, "u_pointSize"),
            clipPlane: gl.getUniformLocation(this.program, "u_clipPlane"),
            opacity: gl.getUniformLocation(this.program, "u_opacity")
        };
    }

    createShader(type, src) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error("Shader Compile Error:", gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    /**
     * Adds or replaces a point cloud layer.
     */
    setPointCloud(id, pointData, options = {}) {
        const gl = this.gl;
        const existingIdx = this.layers.findIndex(l => l.id === id);

        // Center cloud at origin for camera framing
        let positions = pointData.positions;
        if (pointData.center) {
            positions = new Float32Array(pointData.positions.length);
            const [cx, cy, cz] = pointData.center;
            for (let i = 0; i < pointData.positions.length; i += 3) {
                positions[i] = pointData.positions[i] - cx;
                positions[i + 1] = pointData.positions[i + 1] - cy;
                positions[i + 2] = pointData.positions[i + 2] - cz;
            }
        }

        // Pos buffer
        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

        // Color buffer
        const colors = options.customColors || pointData.colors;
        const colBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);

        const layer = {
            id: id,
            posBuf: posBuf,
            colBuf: colBuf,
            count: positions.length / 3,
            opacity: options.opacity !== undefined ? options.opacity : 1.0,
            visible: options.visible !== undefined ? options.visible : true,
            colorMode: options.colorMode || "default"
        };

        if (existingIdx >= 0) {
            // Cleanup previous buffers
            gl.deleteBuffer(this.layers[existingIdx].posBuf);
            gl.deleteBuffer(this.layers[existingIdx].colBuf);
            this.layers[existingIdx] = layer;
        } else {
            this.layers.push(layer);
        }

        // Frame scene bounds to fit camera
        if (pointData.size) {
            const maxDim = Math.max(pointData.size[0], pointData.size[1], pointData.size[2]) || 1.0;
            this.camera.distance = maxDim * 1.8;
        }

        this.render();
    }

    /**
     * Removes all layers.
     */
    clear() {
        const gl = this.gl;
        this.layers.forEach(l => {
            gl.deleteBuffer(l.posBuf);
            gl.deleteBuffer(l.colBuf);
        });
        this.layers = [];
        this.render();
    }

    /**
     * Updates colors of an existing layer (e.g. for Heatmap toggle).
     */
    updateLayerColors(id, newColors) {
        const layer = this.layers.find(l => l.id === id);
        if (!layer) return;
        const gl = this.gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, layer.colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, newColors, gl.STATIC_DRAW);
        this.render();
    }

    /**
     * Sets clipping plane for cross-section analysis.
     * @param {string} axis - "x", "y", "z", or "none"
     * @param {number} value - plane cutoff coordinate
     */
    setClipping(axis, value = 0) {
        if (axis === "x") {
            this.clipPlane = [-1, 0, 0, value];
        } else if (axis === "y") {
            this.clipPlane = [0, -1, 0, value];
        } else if (axis === "z") {
            this.clipPlane = [0, 0, -1, value];
        } else {
            this.clipPlane = [0, 0, 0, 1.0]; // disabled
        }
        this.render();
    }

    /**
     * Sets camera viewpoint presets.
     */
    setViewPreset(preset) {
        if (preset === "iso") {
            this.camera.azimuth = Math.PI / 4;
            this.camera.elevation = Math.PI / 6;
        } else if (preset === "top") {
            this.camera.azimuth = 0;
            this.camera.elevation = Math.PI / 2 - 0.001;
        } else if (preset === "front") {
            this.camera.azimuth = 0;
            this.camera.elevation = 0;
        } else if (preset === "side") {
            this.camera.azimuth = Math.PI / 2;
            this.camera.elevation = 0;
        } else if (preset === "reset") {
            this.camera.target = [0, 0, 0];
            this.camera.azimuth = Math.PI / 4;
            this.camera.elevation = Math.PI / 6;
        }
        this.notifyCameraChange();
        this.render();
    }

    /**
     * Sync camera from an external viewer.
     */
    syncCamera(camState) {
        this.camera.distance = camState.distance;
        this.camera.azimuth = camState.azimuth;
        this.camera.elevation = camState.elevation;
        this.camera.target = [...camState.target];
        this.render();
    }

    notifyCameraChange() {
        if (this.onCameraChange) {
            this.onCameraChange({
                distance: this.camera.distance,
                azimuth: this.camera.azimuth,
                elevation: this.camera.elevation,
                target: [...this.camera.target]
            });
        }
    }

    setupEvents() {
        const c = this.canvas;

        const onMouseDown = (e) => {
            e.preventDefault();
            this.isDragging = true;
            this.isPanning = e.button === 2 || e.shiftKey;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
        };

        const onMouseMove = (e) => {
            if (!this.isDragging) return;
            const dx = e.clientX - this.lastMouseX;
            const dy = e.clientY - this.lastMouseY;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;

            if (this.isPanning) {
                // Pan camera target in plane
                const panSpeed = this.camera.distance * 0.0015;
                const sinA = Math.sin(this.camera.azimuth);
                const cosA = Math.cos(this.camera.azimuth);

                this.camera.target[0] -= (cosA * dx - sinA * dy) * panSpeed;
                this.camera.target[1] += dy * panSpeed;
                this.camera.target[2] -= (sinA * dx + cosA * dy) * panSpeed;
            } else {
                // Orbit azimuth and elevation
                this.camera.azimuth -= dx * 0.008;
                this.camera.elevation += dy * 0.008;
                const maxEl = Math.PI / 2 - 0.02;
                this.camera.elevation = Math.max(-maxEl, Math.min(maxEl, this.camera.elevation));
            }

            this.notifyCameraChange();
            this.render();
        };

        const onMouseUp = () => {
            this.isDragging = false;
        };

        const onWheel = (e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 0.9 : 1.1;
            this.camera.distance = Math.max(0.1, Math.min(30.0, this.camera.distance * factor));
            this.notifyCameraChange();
            this.render();
        };

        c.addEventListener("mousedown", onMouseDown);
        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);
        c.addEventListener("wheel", onWheel, { passive: false });
        c.addEventListener("contextmenu", (e) => e.preventDefault());

        // Touch support for tablets/laptops
        let lastTouchDist = 0;
        c.addEventListener("touchstart", (e) => {
            if (e.touches.length === 1) {
                this.isDragging = true;
                this.isPanning = false;
                this.lastMouseX = e.touches[0].clientX;
                this.lastMouseY = e.touches[0].clientY;
            } else if (e.touches.length === 2) {
                lastTouchDist = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY
                );
            }
        });

        c.addEventListener("touchmove", (e) => {
            if (e.touches.length === 1 && this.isDragging) {
                const dx = e.touches[0].clientX - this.lastMouseX;
                const dy = e.touches[0].clientY - this.lastMouseY;
                this.lastMouseX = e.touches[0].clientX;
                this.lastMouseY = e.touches[0].clientY;

                this.camera.azimuth -= dx * 0.008;
                this.camera.elevation += dy * 0.008;
                this.notifyCameraChange();
                this.render();
            } else if (e.touches.length === 2) {
                const dist = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY
                );
                if (lastTouchDist > 0) {
                    const factor = dist > lastTouchDist ? 0.95 : 1.05;
                    this.camera.distance = Math.max(0.1, Math.min(30.0, this.camera.distance * factor));
                    this.notifyCameraChange();
                    this.render();
                }
                lastTouchDist = dist;
            }
        });

        c.addEventListener("touchend", () => {
            this.isDragging = false;
            lastTouchDist = 0;
        });

        // Resize observer
        const ro = new ResizeObserver(() => this.resize());
        ro.observe(c);
    }

    resize() {
        const c = this.canvas;
        const w = c.clientWidth || 300;
        const h = c.clientHeight || 200;
        if (c.width !== w || c.height !== h) {
            c.width = w;
            c.height = h;
            this.gl.viewport(0, 0, w, h);
            this.render();
        }
    }

    render() {
        const gl = this.gl;
        if (!gl || !this.program) return;

        // Viewport and projection
        const aspect = (this.canvas.width || 1) / (this.canvas.height || 1);
        const proj = Mat4.perspective(Mat4.create(), this.camera.fov, aspect, this.camera.near, this.camera.far);

        // Eye coordinate from spherical orbit
        const d = this.camera.distance;
        const cosEl = Math.cos(this.camera.elevation);
        const eyeX = this.camera.target[0] + d * cosEl * Math.sin(this.camera.azimuth);
        const eyeY = this.camera.target[1] + d * Math.sin(this.camera.elevation);
        const eyeZ = this.camera.target[2] + d * cosEl * Math.cos(this.camera.azimuth);

        const view = Mat4.lookAt(Mat4.create(), [eyeX, eyeY, eyeZ], this.camera.target, [0, 1, 0]);
        const mvp = Mat4.multiply(Mat4.create(), proj, view);

        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.program);

        gl.uniformMatrix4fv(this.uniforms.mvp, false, mvp);
        gl.uniform1f(this.uniforms.pointSize, this.pointSize);
        gl.uniform4fv(this.uniforms.clipPlane, this.clipPlane);

        // Draw each layer
        for (const layer of this.layers) {
            if (!layer.visible || layer.count === 0) continue;

            gl.uniform1f(this.uniforms.opacity, layer.opacity);

            // Bind Position
            gl.bindBuffer(gl.ARRAY_BUFFER, layer.posBuf);
            gl.enableVertexAttribArray(this.attribs.position);
            gl.vertexAttribPointer(this.attribs.position, 3, gl.FLOAT, false, 0, 0);

            // Bind Color
            gl.bindBuffer(gl.ARRAY_BUFFER, layer.colBuf);
            gl.enableVertexAttribArray(this.attribs.color);
            gl.vertexAttribPointer(this.attribs.color, 3, gl.FLOAT, false, 0, 0);

            gl.drawArrays(gl.POINTS, 0, layer.count);
        }
    }
}

if (typeof window !== "undefined") {
    window.PointCloudViewer = PointCloudViewer;
}
if (typeof module !== "undefined" && module.exports) {
    module.exports = PointCloudViewer;
}
