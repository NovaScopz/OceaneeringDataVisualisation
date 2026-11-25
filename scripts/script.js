// main script for scan archive and side by side comparison

// store loaded scans in an array
const scans = [];
const viewportTiles = [];
const unusedViewportTiles = [];
let nextScanId = 0;
let nextScanColorIndex = 0;
let scanA = null;
let scanB = null;
let syncEnabled = true;
let viewerA = null;
let viewerB = null;

// dom elements
const fileInput = document.getElementById("fileInput");
const uploadStatus = document.getElementById("uploadStatus");
const dropZone = document.getElementById("uploadDropZone");
const scanGrid = document.getElementById("scanGrid");
const archiveCount = document.getElementById("archiveCount");

const tabArchive = document.getElementById("tabArchive");
const tabSideBySide = document.getElementById("tabSideBySide");
const panelArchive = document.getElementById("panelArchive");
const panelSideBySide = document.getElementById("panelSideBySide");

const chkSync = document.getElementById("chkSync");
const rngPointSize = document.getElementById("rngPointSize");
const btnReset = document.getElementById("btnReset");
const btnAddView = document.getElementById("btnAddView");
const viewportLimitError = document.getElementById("viewportLimitError");

const banner = document.getElementById("compareBanner");
const bannerTxtA = document.getElementById("bannerTxtA");
const bannerTxtB = document.getElementById("bannerTxtB");
const btnGoCompare = document.getElementById("btnGoCompare");
const selectA = document.getElementById("selectScanA");
const selectB = document.getElementById("selectScanB");
const canvasA = document.getElementById("canvasA");
const canvasB = document.getElementById("canvasB");
const viewportBoxA = canvasA.parentElement;
const viewportBoxB = canvasB.parentElement;
const btnRemoveA = document.getElementById("btnRemoveA");
const btnRemoveB = document.getElementById("btnRemoveB");
const viewportGrid = document.getElementById("viewportGrid");
const titleA = document.getElementById("titleA");
const titleB = document.getElementById("titleB");
const metaA = document.getElementById("metaA");
const metaB = document.getElementById("metaB");

// init when dom is ready
document.addEventListener("DOMContentLoaded", () => {
    initViewers();
    bindEvents();
    renderGrid();
});

// set up left and right viewports
function initViewers() {
    viewerA = new PointCloudViewer(canvasA, {
        onCameraChange: (cam) => {
            // sync right viewer if checkbox checked
            if (syncEnabled && viewerB) {
                viewerB.syncCamera(cam);
            }
            if (syncEnabled) viewportTiles.forEach(tile => tile.viewer.syncCamera(cam));
        }
    });
    viewerB = new PointCloudViewer(canvasB, {
        onCameraChange: (cam) => {
            // sync left viewer if checkbox checked
            if (syncEnabled && viewerA) {
                viewerA.syncCamera(cam);
            }
            if (syncEnabled) viewportTiles.forEach(tile => tile.viewer.syncCamera(cam));
        }
    });
}

// connect button clicks and inputs
function bindEvents() {
    // tab buttons
    tabArchive.addEventListener("click", () => switchTab("archive"));
    tabSideBySide.addEventListener("click", () => switchTab("side-by-side"));
    btnGoCompare.addEventListener("click", () => switchTab("side-by-side"));
    btnAddView.addEventListener("click", addViewport);
    btnRemoveA.addEventListener("click", () => removeBaseViewport("A"));
    btnRemoveB.addEventListener("click", () => removeBaseViewport("B"));

    // file input change
    fileInput.addEventListener("change", (e) => {
        const files = Array.from(e.target.files);
        if (files.length) handleFiles(files);
        fileInput.value = "";
    });

    // drag and drop over upload box
    ["dragenter", "dragover"].forEach(name => {
        dropZone.addEventListener(name, (e) => {
            e.preventDefault();
            dropZone.classList.add("drag-over");
        });
    });

    ["dragleave", "drop"].forEach(name => {
        dropZone.addEventListener(name, (e) => {
            e.preventDefault();
            dropZone.classList.remove("drag-over");
        });
    });

    dropZone.addEventListener("drop", (e) => {
        const files = Array.from(e.dataTransfer.files);
        if (files.length) handleFiles(files);
    });

    // select dropdowns
    selectA.addEventListener("change", (e) => {
        const found = scans.find(s => s.id === e.target.value);
        if (found) setLeftScan(found);
    });

    selectB.addEventListener("change", (e) => {
        const found = scans.find(s => s.id === e.target.value);
        if (found) setRightScan(found);
    });

    // sync checkbox
    chkSync.addEventListener("change", (e) => {
        syncEnabled = e.target.checked;
        if (syncEnabled && viewerA && viewerB) {
            viewerB.syncCamera(viewerA.camera);
            viewportTiles.forEach(tile => tile.viewer.syncCamera(viewerA.camera));
        }
    });

    // point size slider
    rngPointSize.addEventListener("input", (e) => {
        const sz = parseFloat(e.target.value);
        if (viewerA) { viewerA.pointSize = sz; viewerA.render(); }
        if (viewerB) { viewerB.pointSize = sz; viewerB.render(); }
        viewportTiles.forEach(tile => { tile.viewer.pointSize = sz; tile.viewer.render(); });
    });

    // reset view button
    btnReset.addEventListener("click", () => {
        if (viewerA) viewerA.resetView();
        if (viewerB) viewerB.resetView();
        viewportTiles.forEach(tile => tile.viewer.resetView());
    });
}

// switch between archive and side by side tabs
function switchTab(tab) {
    if (tab === "archive") {
        tabArchive.classList.add("active");
        tabSideBySide.classList.remove("active");
        panelArchive.classList.add("active");
        panelSideBySide.classList.remove("active");
    } else {
        tabSideBySide.classList.add("active");
        tabArchive.classList.remove("active");
        panelSideBySide.classList.add("active");
        panelArchive.classList.remove("active");

        // resize viewports after tab switch
        requestAnimationFrame(() => {
            if (viewerA) viewerA.resize();
            if (viewerB) viewerB.resize();
            viewportTiles.forEach(tile => tile.viewer.resize());
        });
    }
}

// process uploaded files
async function handleFiles(files, catalogRef = null) {
    uploadStatus.textContent = `Reading ${files.length} file${files.length > 1 ? "s" : ""}...`;
    let added = 0;

    for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const ext = f.name.split(".").pop().toLowerCase();

        try {
            if (ext === "e57") {
                const buf = await f.arrayBuffer();
                const parsed = window.E57Parser.parseE57(buf);
                parsed.id = `scan-${nextScanId++}`;
                parsed.name = f.name;
                addScan(parsed, catalogRef);
                added++;
            } else if (ext === "ply") {
                const buf = await f.arrayBuffer();
                const parsed = window.E57Parser.parsePLY(buf);
                parsed.id = `scan-${nextScanId++}`;
                parsed.name = f.name;
                addScan(parsed, catalogRef);
                added++;
            } else if (["xyz", "pts"].includes(ext)) {
                const txt = await f.text();
                const parsed = window.E57Parser.parseXYZ(txt);
                parsed.id = `scan-${nextScanId++}`;
                parsed.name = f.name;
                addScan(parsed, catalogRef);
                added++;
            } else if (f.type.startsWith("image/")) {
                //simple 2d image support
                const url = URL.createObjectURL(f);
                const imgScan = {
                    id: `img-${nextScanId++}`,
                    name: f.name,
                    format: "IMAGE",
                    url: url,
                    pointCount: 0
                };
                addScan(imgScan, catalogRef);
                added++;
            } else {
                uploadStatus.textContent = `Skipped ${f.name} (unsupported format)`;
            }
        } catch (err) {
            console.error("error loading file:", err);
            uploadStatus.textContent = `Error reading ${f.name}`;
        }
    }

    uploadStatus.textContent = `Added ${added} scan${added === 1 ? "" : "s"} to archive.`;
    renderGrid();
    updateSelectors();
    updateViewports();
    updateViewports();
}

// add scan object to array
function addScan(s, catalogRef = null) {
    if (catalogRef) s.catalogRef = catalogRef;
    if (s.positions) assignScanColor(s, nextScanColorIndex++);
    scans.push(s);
    if (!scanA && s.positions && viewportBoxA.isConnected) scanA = s;
    else if (!scanB && s.positions && s.id !== scanA?.id && viewportBoxB.isConnected) scanB = s;
}

//render cards in archive grid
function renderGrid() {
    scanGrid.replaceChildren();
    archiveCount.textContent = scans.length;

    if (!scans.length) {
        scanGrid.textContent = "No scans selected yet. Upload .e57, .ply, or .xyz files above.";
        scanGrid.classList.add("empty-state");
        banner.style.display = "none";
        return;
    }

    scanGrid.classList.remove("empty-state");
    banner.style.display = "flex";
    bannerTxtA.textContent = scanA ? scanA.name : "None";
    bannerTxtB.textContent = scanB ? scanB.name : "None";

    scans.forEach(s => {
        const card = document.createElement("article");
        const isA = scanA?.id === s.id;
        const isB = scanB?.id === s.id;
        card.className = `image-card ${isA ? "is-left" : ""} ${isB ? "is-right" : ""}`;

        // preview box
        const preview = document.createElement("div");
        preview.className = "card-preview";

        if (s.format === "IMAGE") {
            const img = document.createElement("img");
            img.src = s.url;
            img.alt = s.name;
            img.className = "card-img";
            preview.appendChild(img);
        } else {
            // small point-cloud canvas preview
            const cv = document.createElement("canvas");
            cv.width = 240;
            cv.height = 160;
            cv.className = "card-canvas";
            preview.appendChild(cv);

            renderScanPreview(cv, s);
        }

        //badge
        const badge = document.createElement("span");
        badge.className = "format-badge";
        badge.textContent = s.format || "E57";
        preview.appendChild(badge);

        card.appendChild(preview);

        // info area
        const details = document.createElement("div");
        details.className = "card-details";

        const title = document.createElement("div");
        title.className = "card-title";
        title.textContent = s.name;
        title.title = s.name;

        const meta = document.createElement("div");
        meta.className = "card-meta";
        meta.textContent = s.pointCount ? `${s.pointCount.toLocaleString()} points` : "Image file";

        // buttons row
        const btns = document.createElement("div");
        btns.className = "card-buttons";

        if (s.positions) {
            const btnA = document.createElement("button");
            btnA.className = `btn-role ${isA ? "active-left" : ""}`;
            btnA.textContent = isA ? "✓ Left (A)" : "Set Left (A)";
            btnA.addEventListener("click", () => setLeftScan(s));
            btns.appendChild(btnA);
        }

        if (s.positions) {
            const btnB = document.createElement("button");
            btnB.className = `btn-role ${isB ? "active-right" : ""}`;
            btnB.textContent = isB ? "✓ Right (B)" : "Set Right (B)";
            btnB.addEventListener("click", () => setRightScan(s));
            btns.appendChild(btnB);
        }

        const btnDel = document.createElement("button");
        btnDel.className = "remove-image";
        btnDel.textContent = "Delete";
        btnDel.addEventListener("click", async () => {
            const message = s.catalogRef
                ? `Permanently delete "${s.name}" and its file?`
                : `Remove "${s.name}" from the archive? This will only remove it from the screen.`;

            if (!window.confirm(message)) return;

            if (!s.catalogRef) {
                removeScan(s.id);
                return;
            }

            btnDel.disabled = true;

            try {
                const result = await LocalCatalog.deleteScan(s.catalogRef);

                if (result.warning) window.alert(result.warning);
                removeScan(s.id);
            } catch (error) {
                window.alert(error.message);
                btnDel.disabled = false;
            }
        });

        btns.appendChild(btnDel);

        details.appendChild(title);
        details.appendChild(meta);
        details.appendChild(btns);
        card.appendChild(details);

        scanGrid.appendChild(card);
    });
}

function renderScanPreview(canvas, scan) {
    const ctx = canvas.getContext("2d");
    if (!ctx || !scan.positions) return;

    ctx.fillStyle = "#0f1113";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const [cx, cy, cz] = scan.center || [0, 0, 0];
    const maxDim = Math.max(...(scan.size || [1, 1, 1]), 1e-6);
    const scale = Math.min(canvas.width, canvas.height) * 0.75 / (maxDim * 1.5);
    const pointCount = scan.positions.length / 3;
    const step = Math.max(1, Math.ceil(pointCount / 1200));

    ctx.fillStyle = scan.displayColor || "#0093C9";
    for (let i = 0; i < scan.positions.length; i += step * 3) {
        const x = scan.positions[i] - cx;
        const y = scan.positions[i + 1] - cy;
        const z = scan.positions[i + 2] - cz;
        const px = canvas.width / 2 + (x - z) * scale * 0.65;
        const py = canvas.height / 2 - (y - (x + z) * 0.35) * scale * 0.65;
        ctx.fillRect(px, py, 1.5, 1.5);
    }
}

//remove scan
function removeScan(id) {
    const idx = scans.findIndex(s => s.id === id);
    if (idx >= 0) {
        if (scans[idx].url) URL.revokeObjectURL(scans[idx].url);
        scans.splice(idx, 1);
        if (viewportBoxA.isConnected && scanA?.id === id) scanA = scans.find(s => s.positions) || null;
        if (viewportBoxB.isConnected && scanB?.id === id) scanB = scans.find(s => s.positions && s.id !== scanA?.id) || null;

        renderGrid();
        updateSelectors();
        updateViewports();
    }
}

function setLeftScan(scan) {
    scanA = scan || null;
    if (!viewportBoxA.isConnected) viewportGrid.prepend(viewportBoxA);
    renderGrid();
    updateSelectors();
    updateViewports();
}

function setRightScan(scan) {
    scanB = scan || null;
    if (!viewportBoxB.isConnected) viewportGrid.prepend(viewportBoxB);
    renderGrid();
    updateSelectors();
    updateViewports();
}

function removeBaseViewport(side) {
    if (side === "A") {
        scanA = null;
        viewportBoxA.remove();
        viewerA.clear();
    } else {
        scanB = null;
        viewportBoxB.remove();
        viewerB.clear();
    }
    renderGrid();
    updateSelectors();
    updateViewports();
}

// keep each viewport's file picker in sync with uploaded scans
function updateSelectors() {
    const cloudScans = scans.filter(s => s.positions);
    const baseCount = Number(viewportBoxA.isConnected) + Number(viewportBoxB.isConnected);
    updatePaneLabels();
    viewportTiles.forEach((tile, index) => {
        const current = cloudScans.find(s => s.id === tile.select.value);
        tile.scan = current || cloudScans[index + baseCount] || cloudScans[0] || null;
    });

    viewportTiles.forEach(tile => {
        tile.title.textContent = tile.scan ? tile.scan.name : `View ${getViewNumber(tile.box)}`;
        tile.meta.textContent = tile.scan ? `${tile.scan.pointCount.toLocaleString()} points` : "No scan selected";
    });
    updateScanOptionLabels();
    if (viewportTiles.length +
        Number(viewportBoxA.isConnected) + Number(viewportBoxB.isConnected) < 3) {
        viewportLimitError.hidden = true;
    }
}

function updateScanOptionLabels() {
    const cloudScans = scans.filter(s => s.positions);
    const selects = [selectA, selectB, ...viewportTiles.map(tile => tile.select)];
    const selected = [scanA?.id, scanB?.id, ...viewportTiles.map(tile => tile.scan?.id || "")];
    selects.forEach((select, index) => {
        select.replaceChildren();
        if (index >= 2) select.add(new Option("Select a scan", ""));
        cloudScans.forEach(scan => select.add(new Option(scanOptionLabel(scan), scan.id)));
        select.value = selected[index] || "";
    });
}

function scanOptionLabel(scan) {
    const panes = [];
    const viewports = [[viewportBoxA, scanA], [viewportBoxB, scanB],
        ...viewportTiles.map(tile => [tile.box, tile.scan])];
    viewports.forEach(([box, assignedScan]) => {
        if (box.isConnected && assignedScan?.id === scan.id) panes.push(`View ${getViewNumber(box)}`);
    });
    return panes.length ? `${scan.name} (${panes.join(", ")})` : scan.name;
}

function updatePaneLabels() {
    Array.from(viewportGrid.children).forEach((box, index) => {
        box.querySelector(".tool-label").textContent = `View ${index + 1}:`;
    });
}

function getViewNumber(box) {
    return Array.from(viewportGrid.children).indexOf(box) + 1;
}

function updateViewports() {
    if (scanA && viewerA) {
        viewerA.setPointCloud(scanA);
        titleA.textContent = scanA.name;
        metaA.textContent = `${scanA.pointCount.toLocaleString()} points`;
    } else if (viewerA) {
        viewerA.clear();
        titleA.textContent = `View ${getViewNumber(viewportBoxA)}`;
        metaA.textContent = "No scan selected";
    }

    if (scanB && viewerB) {
        viewerB.setPointCloud(scanB);
        titleB.textContent = scanB.name;
        metaB.textContent = `${scanB.pointCount.toLocaleString()} points`;
    } else if (viewerB) {
        viewerB.clear();
        titleB.textContent = `View ${getViewNumber(viewportBoxB)}`;
        metaB.textContent = "No scan selected";
    }

    viewportTiles.forEach(tile => {
        if (tile.scan) tile.viewer.setPointCloud(tile.scan);
        else tile.viewer.clear();
    });
}

function addViewport() {
    if (viewportTiles.length +
        Number(viewportBoxA.isConnected) + Number(viewportBoxB.isConnected) >= 3) {
        viewportLimitError.hidden = false;
        return;
    }
    viewportLimitError.hidden = true;
    const tile = unusedViewportTiles.pop() || createViewport();
    tile.select.value = "";
    tile.viewer.pointSize = parseFloat(rngPointSize.value);
    viewportTiles.push(tile);
    viewportGrid.appendChild(tile.box);
    updateSelectors();
    updateViewports();
}

function createViewport() {
    const box = viewportBoxA.cloneNode(true);
    box.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
    const label = box.querySelector(".tool-label");
    const select = box.querySelector("select");
    const remove = box.querySelector(".viewport-box-toolbar .tool-btn");
    const canvas = box.querySelector("canvas");
    const title = box.querySelector(".label-title");
    const meta = box.querySelector(".label-meta");
    label.textContent = "View 3:";
    select.classList.remove("select-left");

    const tile = { box, select, title, meta, viewer: null, scan: null };
    tile.viewer = new PointCloudViewer(canvas, {
        onCameraChange: camera => {
            if (!syncEnabled) return;
            if (viewerA) viewerA.syncCamera(camera);
            if (viewerB) viewerB.syncCamera(camera);
            viewportTiles.forEach(other => {
                if (other !== tile) other.viewer.syncCamera(camera);
            });
        }
    });
    select.addEventListener("change", () => {
        const scan = scans.find(s => s.id === select.value);
        tile.scan = scan || null;
        title.textContent = scan ? scan.name : `View ${getViewNumber(box)}`;
        meta.textContent = scan ? `${scan.pointCount.toLocaleString()} points` : "No scan selected";
        updateScanOptionLabels();
        updateViewports();
    });
    remove.addEventListener("click", () => {
        if (viewportTiles.includes(tile)) {
            viewportTiles.splice(viewportTiles.indexOf(tile), 1);
            box.remove();
            tile.viewer.clear();
            unusedViewportTiles.push(tile);
            updateSelectors();
            updateViewports();
        }
    });
    return tile;
}

function assignScanColor(scan, index) {
    const hue = index * 137.508 / 30;
    const f = n => 0.55 - 0.36 * Math.max(-1, Math.min((n + hue) % 12 - 3, 9 - (n + hue) % 12, 1));
    const rgb = [f(0), f(8), f(4)];
    scan.displayColor = `rgb(${rgb.map(value => Math.round(value * 255)).join(",")})`;
    for (let i = 0; i < scan.colors.length; i += 3) scan.colors.set(rgb, i);
}

