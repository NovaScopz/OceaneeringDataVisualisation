// simple point cloud difference heatmap
// compares two scans and colors points based on distance

let viewer = null;
let scanA = null;
let scanB = null;

const fileInputA = document.getElementById("fileInputA");
const fileInputB = document.getElementById("fileInputB");
const statusA = document.getElementById("statusA");
const statusB = document.getElementById("statusB");
const btnRun = document.getElementById("btnRun");
const runStatus = document.getElementById("runStatus");
const rngPointSize = document.getElementById("rngPointSize");
const btnReset = document.getElementById("btnReset");
const canvas = document.getElementById("heatmapCanvas");

document.addEventListener("DOMContentLoaded", () => {
    viewer = new PointCloudViewer(canvas, { pointSize: 2.5 });

    // load file A
    fileInputA.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        statusA.textContent = "Loading...";
        try {
            scanA = await loadFile(file);
            statusA.textContent = `${scanA.name} (${scanA.pointCount.toLocaleString()} pts)`;
        } catch (err) {
            statusA.textContent = "Error reading file";
        }
    });

    // load file B
    fileInputB.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        statusB.textContent = "Loading...";
        try {
            scanB = await loadFile(file);
            statusB.textContent = `${scanB.name} (${scanB.pointCount.toLocaleString()} pts)`;
        } catch (err) {
            statusB.textContent = "Error reading file";
        }
    });

    // run comparison
    btnRun.addEventListener("click", () => {
        if (!scanA || !scanB) {
            runStatus.textContent = "Please select both Scan 1 and Scan 2 first.";
            return;
        }

        runStatus.textContent = "Computing differences...";
        setTimeout(() => {
            calculateHeatmap();
            runStatus.textContent = "Heatmap generated successfully.";
        }, 30);
    });

    // point size
    rngPointSize.addEventListener("input", (e) => {
        if (viewer) {
            viewer.pointSize = parseFloat(e.target.value);
            viewer.render();
        }
    });

    // reset view
    btnReset.addEventListener("click", () => {
        if (viewer) viewer.resetView();
    });
});

// helper to parse e57, ply, or xyz
async function loadFile(file) {
    const ext = file.name.split(".").pop().toLowerCase();
    if (ext === "e57") {
        const buf = await file.arrayBuffer();
        const p = window.E57Parser.parseE57(buf);
        p.name = file.name;
        return p;
    } else if (ext === "ply") {
        const buf = await file.arrayBuffer();
        const p = window.E57Parser.parsePLY(buf);
        p.name = file.name;
        return p;
    } else if (["xyz", "pts"].includes(ext)) {
        const txt = await file.text();
        const p = window.E57Parser.parseXYZ(txt);
        p.name = file.name;
        return p;
    }
    throw new Error("unsupported format");
}

// compute distance from points in scanB to nearest point in scanA
function calculateHeatmap() {
    const posA = scanA.positions;
    const posB = scanB.positions;
    const countA = posA.length / 3;
    const countB = posB.length / 3;

    // build simple spatial grid for scanA
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posA.length; i += 3) {
        const x = posA[i], y = posA[i + 1], z = posA[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }

    const diag = Math.sqrt((maxX - minX)**2 + (maxY - minY)**2 + (maxZ - minZ)**2) || 1.0;
    const cellSize = Math.max(diag / 40, 0.01);
    const invCell = 1.0 / cellSize;

    const grid = new Map();
    for (let i = 0; i < countA; i++) {
        const idx = i * 3;
        const cx = Math.floor((posA[idx] - minX) * invCell);
        const cy = Math.floor((posA[idx + 1] - minY) * invCell);
        const cz = Math.floor((posA[idx + 2] - minZ) * invCell);
        const key = `${cx},${cy},${cz}`;
        let list = grid.get(key);
        if (!list) {
            list = [];
            grid.set(key, list);
        }
        list.push(idx);
    }

    // find distance for each point in B
    const heatmapColors = new Float32Array(countB * 3);
    const distances = new Float32Array(countB);
    let maxDist = 0;

    for (let i = 0; i < countB; i++) {
        const bIdx = i * 3;
        const bx = posB[bIdx], by = posB[bIdx + 1], bz = posB[bIdx + 2];
        const cx = Math.floor((bx - minX) * invCell);
        const cy = Math.floor((by - minY) * invCell);
        const cz = Math.floor((bz - minZ) * invCell);

        let minDistSq = Infinity;
        // search neighbor cells
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dz = -1; dz <= 1; dz++) {
                    const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
                    if (list) {
                        for (let k = 0; k < list.length; k++) {
                            const aIdx = list[k];
                            const dSq = (bx - posA[aIdx])**2 + (by - posA[aIdx + 1])**2 + (bz - posA[aIdx + 2])**2;
                            if (dSq < minDistSq) minDistSq = dSq;
                        }
                    }
                }
            }
        }

        const d = Math.sqrt(minDistSq === Infinity ? 0 : minDistSq);
        distances[i] = d;
        if (d > maxDist) maxDist = d;
    }

    // normalize and color: green -> yellow -> red
    const refMax = Math.max(maxDist, 0.01);
    for (let i = 0; i < countB; i++) {
        const bIdx = i * 3;
        const val = Math.min(distances[i] / refMax, 1.0);

        if (val < 0.5) {
            // green to yellow
            const f = val / 0.5;
            heatmapColors[bIdx] = f;
            heatmapColors[bIdx + 1] = 0.85;
            heatmapColors[bIdx + 2] = 0.2 * (1 - f);
        } else {
            // yellow to red
            const f = (val - 0.5) / 0.5;
            heatmapColors[bIdx] = 1.0;
            heatmapColors[bIdx + 1] = 0.85 * (1 - f);
            heatmapColors[bIdx + 2] = 0.1 * (1 - f);
        }
    }

    // show on viewer
    viewer.setPointCloud(scanB, heatmapColors);
}
