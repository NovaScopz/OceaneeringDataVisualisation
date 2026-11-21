// main script for scan archive and side by side comparison

// store loaded scans in an array
const scans = [];
let scanA = null; // left scan
let scanB = null; // right scan

// viewports
let viewerA = null;
let viewerB = null;
let syncEnabled = true;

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

const selectA = document.getElementById("selectScanA");
const selectB = document.getElementById("selectScanB");
const chkSync = document.getElementById("chkSync");
const rngPointSize = document.getElementById("rngPointSize");
const btnReset = document.getElementById("btnReset");

const banner = document.getElementById("compareBanner");
const bannerTxtA = document.getElementById("bannerTxtA");
const bannerTxtB = document.getElementById("bannerTxtB");
const btnGoCompare = document.getElementById("btnGoCompare");

const canvasA = document.getElementById("canvasA");
const canvasB = document.getElementById("canvasB");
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

// setup left and right 3d viewports
function initViewers() {
    viewerA = new PointCloudViewer(canvasA, {
        onCameraChange: (cam) => {
            // sync right viewer if checkbox checked
            if (syncEnabled && viewerB) {
                viewerB.syncCamera(cam);
            }
        }
    });

    viewerB = new PointCloudViewer(canvasB, {
        onCameraChange: (cam) => {
            // sync left viewer if checkbox checked
            if (syncEnabled && viewerA) {
                viewerA.syncCamera(cam);
            }
        }
    });
}

// connect button clicks and inputs
function bindEvents() {
    // tab buttons
    tabArchive.addEventListener("click", () => switchTab("archive"));
    tabSideBySide.addEventListener("click", () => switchTab("side-by-side"));
    btnGoCompare.addEventListener("click", () => switchTab("side-by-side"));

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
        }
    });

    // point size slider
    rngPointSize.addEventListener("input", (e) => {
        const sz = parseFloat(e.target.value);
        if (viewerA) { viewerA.pointSize = sz; viewerA.render(); }
        if (viewerB) { viewerB.pointSize = sz; viewerB.render(); }
    });

    // reset view button
    btnReset.addEventListener("click", () => {
        if (viewerA) viewerA.resetView();
        if (viewerB) viewerB.resetView();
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
        });
    }
}

// process uploaded files
async function handleFiles(files) {
    uploadStatus.textContent = `Reading ${files.length} file${files.length > 1 ? "s" : ""}...`;
    let added = 0;

    for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const ext = f.name.split(".").pop().toLowerCase();

        try {
            if (ext === "e57") {
                const buf = await f.arrayBuffer();
                const parsed = window.E57Parser.parseE57(buf);
                parsed.id = `scan-${Date.now()}-${i}`;
                parsed.name = f.name;
                addScan(parsed);
                added++;
            } else if (ext === "ply") {
                const buf = await f.arrayBuffer();
                const parsed = window.E57Parser.parsePLY(buf);
                parsed.id = `scan-${Date.now()}-${i}`;
                parsed.name = f.name;
                addScan(parsed);
                added++;
            } else if (["xyz", "pts"].includes(ext)) {
                const txt = await f.text();
                const parsed = window.E57Parser.parseXYZ(txt);
                parsed.id = `scan-${Date.now()}-${i}`;
                parsed.name = f.name;
                addScan(parsed);
                added++;
            } else if (f.type.startsWith("image/")) {
                // simple 2d image support
                const url = URL.createObjectURL(f);
                const imgScan = {
                    id: `img-${Date.now()}-${i}`,
                    name: f.name,
                    format: "IMAGE",
                    url: url,
                    pointCount: 0
                };
                addScan(imgScan);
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
}

// add scan object to array
function addScan(s) {
    scans.push(s);

    // auto assign if not chosen yet
    if (!scanA && s.positions) {
        scanA = s;
    } else if (!scanB && s.positions && s.id !== scanA?.id) {
        scanB = s;
    }

    if (scanA && scanB) {
        updateViewports();
    }
}

// render cards in archive grid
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

    // update banner text
    bannerTxtA.textContent = scanA ? scanA.name : "None";
    bannerTxtB.textContent = scanB ? scanB.name : "None";

    scans.forEach(s => {
        const isA = scanA?.id === s.id;
        const isB = scanB?.id === s.id;

        const card = document.createElement("article");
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
            // small 3d canvas preview
            const cv = document.createElement("canvas");
            cv.width = 240;
            cv.height = 160;
            cv.className = "card-canvas";
            preview.appendChild(cv);

            requestAnimationFrame(() => {
                const mini = new PointCloudViewer(cv, { pointSize: 2.0 });
                mini.setPointCloud(s);
            });
        }

        // badge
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

            const btnB = document.createElement("button");
            btnB.className = `btn-role ${isB ? "active-right" : ""}`;
            btnB.textContent = isB ? "✓ Right (B)" : "Set Right (B)";
            btnB.addEventListener("click", () => setRightScan(s));

            btns.appendChild(btnA);
            btns.appendChild(btnB);
        }

        const btnDel = document.createElement("button");
        btnDel.className = "remove-image";
        btnDel.textContent = "Remove";
        btnDel.addEventListener("click", () => removeScan(s.id));

        btns.appendChild(btnDel);

        details.appendChild(title);
        details.appendChild(meta);
        details.appendChild(btns);
        card.appendChild(details);

        scanGrid.appendChild(card);
    });
}

// set left scan
function setLeftScan(s) {
    scanA = s;
    renderGrid();
    updateSelectors();
    updateViewports();
}

// set right scan
function setRightScan(s) {
    scanB = s;
    renderGrid();
    updateSelectors();
    updateViewports();
}

// remove scan
function removeScan(id) {
    const idx = scans.findIndex(s => s.id === id);
    if (idx >= 0) {
        if (scans[idx].url) URL.revokeObjectURL(scans[idx].url);
        scans.splice(idx, 1);

        if (scanA?.id === id) scanA = scans.find(s => s.positions) || null;
        if (scanB?.id === id) scanB = scans.find(s => s.positions && s.id !== scanA?.id) || null;

        renderGrid();
        updateSelectors();
        updateViewports();
    }
}

// update dropdown choices
function updateSelectors() {
    selectA.innerHTML = "";
    selectB.innerHTML = "";

    const cloudScans = scans.filter(s => s.positions);

    cloudScans.forEach(s => {
        const optA = document.createElement("option");
        optA.value = s.id;
        optA.textContent = s.name;
        if (scanA?.id === s.id) optA.selected = true;
        selectA.appendChild(optA);

        const optB = document.createElement("option");
        optB.value = s.id;
        optB.textContent = s.name;
        if (scanB?.id === s.id) optB.selected = true;
        selectB.appendChild(optB);
    });
}

// update left and right 3d viewports
function updateViewports() {
    if (scanA && viewerA) {
        viewerA.setPointCloud(scanA);
        titleA.textContent = scanA.name;
        metaA.textContent = `${scanA.pointCount.toLocaleString()} points`;
    } else if (viewerA) {
        viewerA.clear();
        titleA.textContent = "Left Viewport";
        metaA.textContent = "No scan selected";
    }

    if (scanB && viewerB) {
        viewerB.setPointCloud(scanB);
        titleB.textContent = scanB.name;
        metaB.textContent = `${scanB.pointCount.toLocaleString()} points`;
    } else if (viewerB) {
        viewerB.clear();
        titleB.textContent = "Right Viewport";
        metaB.textContent = "No scan selected";
    }
}
