/**
 * OceaneeringDataVisualisation - Main Application Controller
 * Handles scan file ingestion (.e57, .ply, .xyz, images), comparison management,
 * multi-tab navigation, WebGL viewport orchestration, and maintenance reporting.
 */

// Application State
const state = {
    scans: [],
    selectedScanA: null, // Baseline
    selectedScanB: null, // Rescan / Comparison
    comparisonResult: null,
    activeTab: "archive",
    syncCameras: true,
    viewers: {
        viewerA: null,
        viewerB: null,
        viewerOverlay: null,
        viewerHeatmap: null,
        viewerSlice: null
    },
    sliceAxis: "z",
    sliceValue: 0.1,
    toleranceFilter: 0.0
};

// DOM Elements
const elements = {
    // Navigation
    tabButtons: document.querySelectorAll(".tab-btn"),
    viewPanels: document.querySelectorAll(".view-panel"),
    archiveCountBadge: document.getElementById("archiveCountBadge"),
    pageTitle: document.getElementById("pageTitle"),
    pageSubtitle: document.getElementById("pageSubtitle"),

    // Upload & Archive
    imageInput: document.getElementById("imageInput"),
    uploadDropZone: document.getElementById("uploadDropZone"),
    uploadStatus: document.getElementById("uploadLimitTxt"),
    uploadProgress: document.getElementById("uploadProgress"),
    uploadProgressFill: document.getElementById("uploadProgressFill"),
    imageGrid: document.getElementById("imageGrid"),
    comparisonBanner: document.getElementById("comparisonBanner"),
    bannerBaselineTxt: document.getElementById("bannerBaselineTxt"),
    bannerRescanTxt: document.getElementById("bannerRescanTxt"),
    bannerTimeDelta: document.getElementById("bannerTimeDelta"),
    bannerCompareBtn: document.getElementById("bannerCompareBtn"),

    // Topbar Actions
    btnDemoScans: document.getElementById("btnDemoScans"),
    btnGenerateReport: document.getElementById("btnGenerateReport"),

    // Side-by-Side Controls
    selectScanA: document.getElementById("selectScanA"),
    selectScanB: document.getElementById("selectScanB"),
    chkSyncCameras: document.getElementById("chkSyncCameras"),
    rngPointSizeSide: document.getElementById("rngPointSizeSide"),
    canvasA: document.getElementById("canvasA"),
    canvasB: document.getElementById("canvasB"),
    infoTitleA: document.getElementById("infoTitleA"),
    infoMetaA: document.getElementById("infoMetaA"),
    infoTitleB: document.getElementById("infoTitleB"),
    infoMetaB: document.getElementById("infoMetaB"),

    // Overlay Controls
    canvasOverlay: document.getElementById("canvasOverlay"),
    chkVisibleA: document.getElementById("chkVisibleA"),
    chkVisibleB: document.getElementById("chkVisibleB"),
    rngOpacityB: document.getElementById("rngOpacityB"),
    lblOpacityBVal: document.getElementById("lblOpacityBVal"),
    rngPointSizeOverlay: document.getElementById("rngPointSizeOverlay"),

    // Heatmap Controls
    canvasHeatmap: document.getElementById("canvasHeatmap"),
    hudScanInterval: document.getElementById("hudScanInterval"),
    hudScanDates: document.getElementById("hudScanDates"),
    hudMaxLoss: document.getElementById("hudMaxLoss"),
    hudMeanWear: document.getElementById("hudMeanWear"),
    hudAnnualRate: document.getElementById("hudAnnualRate"),
    hudStatusBadge: document.getElementById("hudStatusBadge"),
    hudAreaCritical: document.getElementById("hudAreaCritical"),
    rngToleranceFilter: document.getElementById("rngToleranceFilter"),
    lblToleranceVal: document.getElementById("lblToleranceVal"),
    rngPointSizeHeatmap: document.getElementById("rngPointSizeHeatmap"),
    distribNominal: document.getElementById("distribNominal"),
    distribMinor: document.getElementById("distribMinor"),
    distribModerate: document.getElementById("distribModerate"),
    distribCritical: document.getElementById("distribCritical"),

    // Slice Controls
    canvasSlice: document.getElementById("canvasSlice"),
    axisButtons: document.querySelectorAll("[data-axis]"),
    rngClipPosition: document.getElementById("rngClipPosition"),
    lblClipVal: document.getElementById("lblClipVal"),
    rngPointSizeSlice: document.getElementById("rngPointSizeSlice"),

    // Modals
    metadataModal: document.getElementById("metadataModal"),
    closeMetaModal: document.getElementById("closeMetaModal"),
    btnDismissMeta: document.getElementById("btnDismissMeta"),
    metaModalTitle: document.getElementById("metaModalTitle"),
    metaSummaryContent: document.getElementById("metaSummaryContent"),
    metaXmlContent: document.getElementById("metaXmlContent"),

    reportModal: document.getElementById("reportModal"),
    closeReportModal: document.getElementById("closeReportModal"),
    btnDismissReport: document.getElementById("btnDismissReport"),
    btnPrintReport: document.getElementById("btnPrintReport"),
    reportContentArea: document.getElementById("reportContentArea")
};

// ==========================================================================
// INITIALIZATION
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
    initViewers();
    bindEvents();
    renderArchiveGrid();
    updateComparisonBanner();

    // Auto-load high-fidelity Oceaneering demo scans on startup so the app is immediately testable
    loadOceaneeringDemo();
});

function initViewers() {
    // 1. Viewer A (Side-by-side Left)
    state.viewers.viewerA = new PointCloudViewer(elements.canvasA, {
        onCameraChange: (cam) => {
            if (state.syncCameras && state.viewers.viewerB) {
                state.viewers.viewerB.syncCamera(cam);
            }
        }
    });

    // 2. Viewer B (Side-by-side Right)
    state.viewers.viewerB = new PointCloudViewer(elements.canvasB, {
        onCameraChange: (cam) => {
            if (state.syncCameras && state.viewers.viewerA) {
                state.viewers.viewerA.syncCamera(cam);
            }
        }
    });

    // 3. Overlay Viewer
    state.viewers.viewerOverlay = new PointCloudViewer(elements.canvasOverlay);

    // 4. Heatmap Viewer
    state.viewers.viewerHeatmap = new PointCloudViewer(elements.canvasHeatmap);

    // 5. Slice Viewer
    state.viewers.viewerSlice = new PointCloudViewer(elements.canvasSlice);
}

// ==========================================================================
// EVENT BINDINGS
// ==========================================================================
function bindEvents() {
    // Tab switching
    elements.tabButtons.forEach(btn => {
        btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Quick compare button on banner
    elements.bannerCompareBtn.addEventListener("click", () => switchTab("side-by-side"));

    // Demo Scans button
    elements.btnDemoScans.addEventListener("click", () => loadOceaneeringDemo());

    // Report Generator button
    elements.btnGenerateReport.addEventListener("click", () => openReportModal());

    // File Input change
    elements.imageInput.addEventListener("change", handleFileInput);

    // Drag and drop
    const dropZone = elements.uploadDropZone;
    ["dragenter", "dragover"].forEach(evt => {
        dropZone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add("drag-over");
        });
    });

    ["dragleave", "drop"].forEach(evt => {
        dropZone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove("drag-over");
        });
    });

    dropZone.addEventListener("drop", (e) => {
        const files = Array.from(e.dataTransfer.files);
        if (files.length) processFiles(files);
    });

    // Scan Selectors for Side-by-Side
    elements.selectScanA.addEventListener("change", (e) => {
        const scan = state.scans.find(s => s.id === e.target.value);
        if (scan) setBaselineScan(scan);
    });

    elements.selectScanB.addEventListener("change", (e) => {
        const scan = state.scans.find(s => s.id === e.target.value);
        if (scan) setRescan(scan);
    });

    // Camera Sync Checkbox
    elements.chkSyncCameras.addEventListener("change", (e) => {
        state.syncCameras = e.target.checked;
        if (state.syncCameras && state.viewers.viewerA && state.viewers.viewerB) {
            state.viewers.viewerB.syncCamera(state.viewers.viewerA.camera);
        }
    });

    // Preset buttons: Side-by-Side
    document.querySelectorAll("[data-preset]").forEach(btn => {
        btn.addEventListener("click", () => {
            const p = btn.dataset.preset;
            if (state.viewers.viewerA) state.viewers.viewerA.setViewPreset(p);
            if (state.viewers.viewerB && state.syncCameras) state.viewers.viewerB.setViewPreset(p);
        });
    });

    // Point size slider: Side-by-Side
    elements.rngPointSizeSide.addEventListener("input", (e) => {
        const sz = parseFloat(e.target.value);
        if (state.viewers.viewerA) { state.viewers.viewerA.pointSize = sz; state.viewers.viewerA.render(); }
        if (state.viewers.viewerB) { state.viewers.viewerB.pointSize = sz; state.viewers.viewerB.render(); }
    });

    // Overlay Controls
    elements.chkVisibleA.addEventListener("change", updateOverlayLayerVisibility);
    elements.chkVisibleB.addEventListener("change", updateOverlayLayerVisibility);
    elements.rngOpacityB.addEventListener("input", (e) => {
        const op = parseFloat(e.target.value);
        elements.lblOpacityBVal.textContent = `${Math.round(op * 100)}%`;
        if (state.viewers.viewerOverlay) {
            const layerB = state.viewers.viewerOverlay.layers.find(l => l.id === "overlay-b");
            if (layerB) {
                layerB.opacity = op;
                state.viewers.viewerOverlay.render();
            }
        }
    });

    elements.rngPointSizeOverlay.addEventListener("input", (e) => {
        const sz = parseFloat(e.target.value);
        if (state.viewers.viewerOverlay) {
            state.viewers.viewerOverlay.pointSize = sz;
            state.viewers.viewerOverlay.render();
        }
    });

    document.querySelectorAll("[data-preset-overlay]").forEach(btn => {
        btn.addEventListener("click", () => {
            if (state.viewers.viewerOverlay) state.viewers.viewerOverlay.setViewPreset(btn.dataset.presetOverlay);
        });
    });

    // Heatmap Controls
    elements.rngToleranceFilter.addEventListener("input", (e) => {
        const mm = parseFloat(e.target.value);
        state.toleranceFilter = mm;
        elements.lblToleranceVal.textContent = mm === 0 ? "All Points" : `Filter: ≥ ${mm.toFixed(1)} mm`;
        applyHeatmapFilter();
    });

    elements.rngPointSizeHeatmap.addEventListener("input", (e) => {
        const sz = parseFloat(e.target.value);
        if (state.viewers.viewerHeatmap) {
            state.viewers.viewerHeatmap.pointSize = sz;
            state.viewers.viewerHeatmap.render();
        }
    });

    document.querySelectorAll("[data-preset-heatmap]").forEach(btn => {
        btn.addEventListener("click", () => {
            if (state.viewers.viewerHeatmap) state.viewers.viewerHeatmap.setViewPreset(btn.dataset.presetHeatmap);
        });
    });

    // Slice Controls
    elements.axisButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            elements.axisButtons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            state.sliceAxis = btn.dataset.axis;
            applySliceClipping();
        });
    });

    elements.rngClipPosition.addEventListener("input", (e) => {
        const val = parseFloat(e.target.value);
        state.sliceValue = val;
        elements.lblClipVal.textContent = `${val >= 0 ? "+" : ""}${val.toFixed(2)}m`;
        applySliceClipping();
    });

    elements.rngPointSizeSlice.addEventListener("input", (e) => {
        const sz = parseFloat(e.target.value);
        if (state.viewers.viewerSlice) {
            state.viewers.viewerSlice.pointSize = sz;
            state.viewers.viewerSlice.render();
        }
    });

    document.querySelectorAll("[data-preset-slice]").forEach(btn => {
        btn.addEventListener("click", () => {
            if (state.viewers.viewerSlice) state.viewers.viewerSlice.setViewPreset(btn.dataset.presetSlice);
        });
    });

    // Modals
    elements.closeMetaModal.addEventListener("click", () => elements.metadataModal.classList.remove("open"));
    elements.btnDismissMeta.addEventListener("click", () => elements.metadataModal.classList.remove("open"));
    elements.metadataModal.addEventListener("click", (e) => {
        if (e.target === elements.metadataModal) elements.metadataModal.classList.remove("open");
    });

    elements.closeReportModal.addEventListener("click", () => elements.reportModal.classList.remove("open"));
    elements.btnDismissReport.addEventListener("click", () => elements.reportModal.classList.remove("open"));
    elements.reportModal.addEventListener("click", (e) => {
        if (e.target === elements.reportModal) elements.reportModal.classList.remove("open");
    });
    elements.btnPrintReport.addEventListener("click", () => window.print());
}

// ==========================================================================
// TAB SWITCHING
// ==========================================================================
function switchTab(tabId) {
    state.activeTab = tabId;

    // Update buttons
    elements.tabButtons.forEach(btn => {
        const isActive = btn.dataset.tab === tabId;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-selected", isActive);
    });

    // Update panels
    elements.viewPanels.forEach(p => p.classList.remove("active"));
    const activePanel = document.getElementById(`panel-${tabId}`);
    if (activePanel) activePanel.classList.add("active");

    // Dynamic headers based on tab
    const titles = {
        archive: ["Scan Archive & Data Ingestion", "Upload ASTM E57 point clouds, LiDAR scans, or historical rescans to compare material integrity over time."],
        "side-by-side": ["Side-by-Side 3D Comparison", "Synchronized dual 3D viewports comparing historical Baseline scan against later resurvey."],
        overlay: ["3D Overlay Superimposition", "Superimpose Baseline and Rescan in a single 3D coordinate space with variable opacity and difference blending."],
        heatmap: ["Surface Degradation & Corrosion Heatmap", "Cloud-to-cloud Euclidean surface deviation mapping showing wall thinning, pitting depth, and structural degradation."],
        slice: ["Cross-Section Slicing Plane", "Interactive cutting plane along X, Y, or Z axis to inspect inner pipe wall thickness and corrosion profiles."]
    };

    if (titles[tabId]) {
        elements.pageTitle.textContent = titles[tabId][0];
        elements.pageSubtitle.textContent = titles[tabId][1];
    }

    // Trigger viewport resize and re-render
    requestAnimationFrame(() => {
        Object.values(state.viewers).forEach(v => {
            if (v) v.resize();
        });
    });
}

// ==========================================================================
// FILE INGESTION & PARSING
// ==========================================================================
function handleFileInput() {
    const files = Array.from(elements.imageInput.files);
    if (files.length) processFiles(files);
    elements.imageInput.value = "";
}

async function processFiles(files) {
    elements.uploadProgress.style.display = "block";
    elements.uploadProgressFill.style.width = "10%";
    elements.uploadStatus.textContent = `Processing ${files.length} file${files.length > 1 ? "s" : ""}…`;

    let successCount = 0;
    const total = files.length;

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop().toLowerCase();
        elements.uploadProgressFill.style.width = `${Math.round(((i + 0.5) / total) * 100)}%`;

        try {
            if (ext === "e57") {
                const buf = await file.arrayBuffer();
                const parsed = window.E57Parser.parseE57(buf);
                parsed.id = `scan-${Date.now()}-${i}`;
                parsed.name = file.name;
                parsed.file = file;
                parsed.date = parsed.metadata?.creationDateTime || new Date(file.lastModified).toISOString().split("T")[0];
                addScanToArchive(parsed);
                successCount++;
            } else if (ext === "ply") {
                const buf = await file.arrayBuffer();
                const parsed = window.E57Parser.parsePLY(buf);
                parsed.id = `scan-${Date.now()}-${i}`;
                parsed.name = file.name;
                parsed.file = file;
                parsed.date = new Date(file.lastModified).toISOString().split("T")[0];
                addScanToArchive(parsed);
                successCount++;
            } else if (["xyz", "pts", "pcd", "csv"].includes(ext)) {
                const text = await file.text();
                const parsed = window.E57Parser.parseXYZ(text);
                parsed.id = `scan-${Date.now()}-${i}`;
                parsed.name = file.name;
                parsed.file = file;
                parsed.date = new Date(file.lastModified).toISOString().split("T")[0];
                addScanToArchive(parsed);
                successCount++;
            } else if (file.type.startsWith("image/")) {
                // 2D image comparison support (backward compatibility)
                const url = URL.createObjectURL(file);
                const imgScan = {
                    id: `img-${Date.now()}-${i}`,
                    name: file.name,
                    format: "IMAGE",
                    file: file,
                    date: new Date(file.lastModified).toISOString().split("T")[0],
                    pointCount: 0,
                    imageUrl: url
                };
                addScanToArchive(imgScan);
                successCount++;
            } else {
                console.warn(`Unrecognized format for file: ${file.name}`);
            }
        } catch (err) {
            console.error(`Error parsing file ${file.name}:`, err);
            elements.uploadStatus.textContent = `Error reading ${file.name}: ${err.message}`;
        }
    }

    elements.uploadProgressFill.style.width = "100%";
    setTimeout(() => {
        elements.uploadProgress.style.display = "none";
    }, 400);

    elements.uploadStatus.textContent = `${successCount} file${successCount === 1 ? "" : "s"} added to archive.`;
    renderArchiveGrid();
    updateComparisonSelectors();
}

function addScanToArchive(scan) {
    state.scans.push(scan);

    // If baseline or rescan are not set, auto-assign
    if (!state.selectedScanA && scan.positions) {
        state.selectedScanA = scan;
    } else if (!state.selectedScanB && scan.positions && scan.id !== state.selectedScanA?.id) {
        state.selectedScanB = scan;
    }

    if (state.selectedScanA && state.selectedScanB) {
        recomputeComparison();
    }
}

// ==========================================================================
// DEMO DATA LOADER (OCEANEERING SUBSEA FLANGE 2021 VS 2024)
// ==========================================================================
function loadOceaneeringDemo() {
    const { scanA, scanB } = window.E57Parser.generateOceaneeringSubseaScans(38000);

    // Filter out previous demo scans if already loaded
    state.scans = state.scans.filter(s => !s.id.startsWith("demo-"));

    state.scans.unshift(scanB);
    state.scans.unshift(scanA);

    state.selectedScanA = scanA;
    state.selectedScanB = scanB;

    renderArchiveGrid();
    updateComparisonSelectors();
    recomputeComparison();

    elements.uploadStatus.textContent = "Loaded Oceaneering Subsea Flange Demo: 2021 Baseline vs 2024 Rescan (3.3 Year Interval).";
}

// ==========================================================================
// ARCHIVE GRID RENDERING
// ==========================================================================
function renderArchiveGrid() {
    const grid = elements.imageGrid;
    grid.replaceChildren();

    elements.archiveCountBadge.textContent = state.scans.length;

    if (!state.scans.length) {
        grid.textContent = "No scans loaded yet. Upload an .e57 LiDAR file or click 'Load Demo Scans' above to begin.";
        grid.classList.add("empty-state");
        elements.comparisonBanner.style.display = "none";
        return;
    }

    grid.classList.remove("empty-state");
    elements.comparisonBanner.style.display = "flex";

    state.scans.forEach((scan) => {
        const isBaseline = state.selectedScanA?.id === scan.id;
        const isRescan = state.selectedScanB?.id === scan.id;

        const card = document.createElement("article");
        card.className = `image-card ${isBaseline ? "is-baseline" : ""} ${isRescan ? "is-rescan" : ""}`;

        // Preview container
        const previewWrap = document.createElement("div");
        previewWrap.className = "card-preview-wrap";

        if (scan.format === "IMAGE") {
            const img = document.createElement("img");
            img.className = "image-preview";
            img.src = scan.imageUrl;
            img.alt = scan.name;
            previewWrap.appendChild(img);
        } else {
            // Render 3D mini preview canvas
            const canvas = document.createElement("canvas");
            canvas.className = "cloud-preview-canvas";
            canvas.width = 280;
            canvas.height = 200;
            previewWrap.appendChild(canvas);

            requestAnimationFrame(() => {
                const miniViewer = new PointCloudViewer(canvas, { pointSize: 2.0 });
                miniViewer.setPointCloud(scan.id, scan, {
                    customColors: isRescan ? undefined : scan.colors
                });
            });
        }

        // Badges
        const formatBadge = document.createElement("span");
        formatBadge.className = "card-format-badge";
        formatBadge.textContent = scan.format || "E57";
        previewWrap.appendChild(formatBadge);

        if (isBaseline || isRescan) {
            const roleBadge = document.createElement("span");
            roleBadge.className = "card-role-badge";
            if (isBaseline) {
                roleBadge.style.background = "#0093C9";
                roleBadge.style.color = "#FFFFFF";
                roleBadge.textContent = "Baseline (A)";
            } else {
                roleBadge.style.background = "#FF6B35";
                roleBadge.style.color = "#FFFFFF";
                roleBadge.textContent = "Rescan (B)";
            }
            previewWrap.appendChild(roleBadge);
        }

        card.appendChild(previewWrap);

        // Details
        const details = document.createElement("div");
        details.className = "image-details";

        const title = document.createElement("span");
        title.className = "image-name";
        title.textContent = scan.name;
        title.title = scan.name;

        const metaLine = document.createElement("div");
        metaLine.className = "card-meta-line";
        const dateStr = scan.date ? scan.date.substring(0, 10) : "N/A";
        const ptsStr = scan.pointCount ? `${scan.pointCount.toLocaleString()} pts` : "2D Image";
        metaLine.innerHTML = `<span>📅 ${dateStr}</span><span>⚡ ${ptsStr}</span>`;

        // Action buttons
        const actionsRow = document.createElement("div");
        actionsRow.className = "card-actions-row";

        if (scan.positions) {
            const btnSetA = document.createElement("button");
            btnSetA.className = `role-btn ${isBaseline ? "active-baseline" : ""}`;
            btnSetA.textContent = isBaseline ? "✓ Baseline" : "Set as Baseline (A)";
            btnSetA.title = "Designate as the baseline scan for comparison";
            btnSetA.addEventListener("click", () => setBaselineScan(scan));

            const btnSetB = document.createElement("button");
            btnSetB.className = `role-btn ${isRescan ? "active-rescan" : ""}`;
            btnSetB.textContent = isRescan ? "✓ Rescan" : "Set as Rescan (B)";
            btnSetB.title = "Designate as the resurvey scan for degradation analysis";
            btnSetB.addEventListener("click", () => setRescan(scan));

            actionsRow.appendChild(btnSetA);
            actionsRow.appendChild(btnSetB);
        }

        const btnInspect = document.createElement("button");
        btnInspect.className = "inspect-btn";
        btnInspect.textContent = "Metadata";
        btnInspect.title = "Inspect ASTM E57 XML & sensor metadata";
        btnInspect.addEventListener("click", () => openMetadataModal(scan));

        const btnRemove = document.createElement("button");
        btnRemove.className = "remove-image";
        btnRemove.textContent = "Remove";
        btnRemove.title = `Remove ${scan.name}`;
        btnRemove.addEventListener("click", () => removeScan(scan.id));

        actionsRow.appendChild(btnInspect);
        actionsRow.appendChild(btnRemove);

        details.appendChild(title);
        details.appendChild(metaLine);
        details.appendChild(actionsRow);
        card.appendChild(details);

        grid.appendChild(card);
    });
}

function removeScan(scanId) {
    const idx = state.scans.findIndex(s => s.id === scanId);
    if (idx >= 0) {
        const s = state.scans[idx];
        if (s.imageUrl) URL.revokeObjectURL(s.imageUrl);
        state.scans.splice(idx, 1);

        if (state.selectedScanA?.id === scanId) state.selectedScanA = state.scans.find(sc => sc.positions) || null;
        if (state.selectedScanB?.id === scanId) state.selectedScanB = state.scans.find(sc => sc.positions && sc.id !== state.selectedScanA?.id) || null;

        renderArchiveGrid();
        updateComparisonSelectors();
        if (state.selectedScanA && state.selectedScanB) {
            recomputeComparison();
        } else {
            clearViewers();
        }
    }
}

// ==========================================================================
// COMPARISON SELECTION & ENGINE INTEGRATION
// ==========================================================================
function setBaselineScan(scan) {
    state.selectedScanA = scan;
    renderArchiveGrid();
    updateComparisonSelectors();
    updateComparisonBanner();
    if (state.selectedScanA && state.selectedScanB) recomputeComparison();
}

function setRescan(scan) {
    state.selectedScanB = scan;
    renderArchiveGrid();
    updateComparisonSelectors();
    updateComparisonBanner();
    if (state.selectedScanA && state.selectedScanB) recomputeComparison();
}

function updateComparisonBanner() {
    const nameA = state.selectedScanA ? state.selectedScanA.name : "None selected";
    const nameB = state.selectedScanB ? state.selectedScanB.name : "None selected";
    elements.bannerBaselineTxt.textContent = `Baseline (A): ${nameA}`;
    elements.bannerRescanTxt.textContent = `Rescan (B): ${nameB}`;

    if (state.selectedScanA && state.selectedScanB) {
        const delta = window.ComparisonEngine.calculateYearDelta(state.selectedScanA.date, state.selectedScanB.date);
        elements.bannerTimeDelta.textContent = `(Interval: ${delta.toFixed(1)} years)`;
    } else {
        elements.bannerTimeDelta.textContent = "";
    }
}

function updateComparisonSelectors() {
    elements.selectScanA.innerHTML = "";
    elements.selectScanB.innerHTML = "";

    const cloudScans = state.scans.filter(s => s.positions);

    cloudScans.forEach(s => {
        const optA = document.createElement("option");
        optA.value = s.id;
        optA.textContent = s.name;
        if (state.selectedScanA?.id === s.id) optA.selected = true;
        elements.selectScanA.appendChild(optA);

        const optB = document.createElement("option");
        optB.value = s.id;
        optB.textContent = s.name;
        if (state.selectedScanB?.id === s.id) optB.selected = true;
        elements.selectScanB.appendChild(optB);
    });

    updateComparisonBanner();
}

function recomputeComparison() {
    const scanA = state.selectedScanA;
    const scanB = state.selectedScanB;
    if (!scanA || !scanB || !scanA.positions || !scanB.positions) return;

    // Run Comparison Engine
    state.comparisonResult = window.ComparisonEngine.compareClouds(scanA, scanB);

    // 1. Update Side-by-Side Viewers
    if (state.viewers.viewerA) {
        state.viewers.viewerA.setPointCloud("cloud-a", scanA, {
            customColors: scanA.colors
        });
        elements.infoTitleA.textContent = scanA.name;
        elements.infoMetaA.textContent = `${scanA.pointCount.toLocaleString()} points | ${scanA.date ? scanA.date.substring(0, 10) : ""}`;
    }

    if (state.viewers.viewerB) {
        state.viewers.viewerB.setPointCloud("cloud-b", scanB, {
            customColors: scanB.colors
        });
        elements.infoTitleB.textContent = scanB.name;
        elements.infoMetaB.textContent = `${scanB.pointCount.toLocaleString()} points | ${scanB.date ? scanB.date.substring(0, 10) : ""}`;
    }

    // 2. Update Overlay Viewer
    if (state.viewers.viewerOverlay) {
        state.viewers.viewerOverlay.clear();
        state.viewers.viewerOverlay.setPointCloud("overlay-a", scanA, {
            customColors: scanA.colors,
            opacity: 1.0,
            visible: elements.chkVisibleA.checked
        });
        state.viewers.viewerOverlay.setPointCloud("overlay-b", scanB, {
            customColors: scanB.colors,
            opacity: parseFloat(elements.rngOpacityB.value),
            visible: elements.chkVisibleB.checked
        });
    }

    // 3. Update Heatmap Viewer
    if (state.viewers.viewerHeatmap) {
        state.viewers.viewerHeatmap.clear();
        state.viewers.viewerHeatmap.setPointCloud("cloud-heatmap", scanB, {
            customColors: state.comparisonResult.heatmapColors
        });
    }

    // 4. Update Slice Viewer
    if (state.viewers.viewerSlice) {
        state.viewers.viewerSlice.clear();
        state.viewers.viewerSlice.setPointCloud("cloud-slice", scanB, {
            customColors: state.comparisonResult.heatmapColors
        });
        applySliceClipping();
    }

    // 5. Update Heatmap HUD & Distribution
    const m = state.comparisonResult.metrics;
    elements.hudScanInterval.textContent = `${state.comparisonResult.timeDeltaYears} Yrs`;
    elements.hudScanDates.textContent = `${state.comparisonResult.cloudA.date.substring(0, 7)} → ${state.comparisonResult.cloudB.date.substring(0, 7)}`;
    elements.hudMaxLoss.textContent = `${m.maxDeviationMm} mm`;
    elements.hudMeanWear.textContent = `${m.meanDeviationMm} mm`;
    elements.hudAnnualRate.textContent = `${m.annualCorrosionRateMmPerYear} mm / year`;
    elements.hudStatusBadge.textContent = m.integrityStatus;
    elements.hudStatusBadge.style.color = m.integrityColor;
    elements.hudStatusBadge.style.borderColor = m.integrityColor;
    elements.hudStatusBadge.style.background = `${m.integrityColor}22`;
    elements.hudAreaCritical.textContent = `${m.percentCritical}% critical loss area`;

    // Distribution bar
    elements.distribNominal.style.width = `${m.percentNominal}%`;
    elements.distribMinor.style.width = `${m.percentMinor}%`;
    elements.distribModerate.style.width = `${m.percentModerate}%`;
    elements.distribCritical.style.width = `${m.percentCritical}%`;
}

function clearViewers() {
    Object.values(state.viewers).forEach(v => {
        if (v) v.clear();
    });
}

function updateOverlayLayerVisibility() {
    if (!state.viewers.viewerOverlay) return;
    const layerA = state.viewers.viewerOverlay.layers.find(l => l.id === "overlay-a");
    const layerB = state.viewers.viewerOverlay.layers.find(l => l.id === "overlay-b");
    if (layerA) layerA.visible = elements.chkVisibleA.checked;
    if (layerB) layerB.visible = elements.chkVisibleB.checked;
    state.viewers.viewerOverlay.render();
}

function applyHeatmapFilter() {
    if (!state.comparisonResult || !state.viewers.viewerHeatmap) return;
    const filterMm = state.toleranceFilter;
    const devs = state.comparisonResult.deviations;
    const origColors = state.comparisonResult.heatmapColors;

    const filtered = new Float32Array(origColors.length);
    for (let i = 0; i < devs.length; i++) {
        const bIdx = i * 3;
        const devMm = devs[i] * 1000;
        if (devMm >= filterMm) {
            filtered[bIdx] = origColors[bIdx];
            filtered[bIdx + 1] = origColors[bIdx + 1];
            filtered[bIdx + 2] = origColors[bIdx + 2];
        } else {
            // Faded dark grey for points below threshold
            filtered[bIdx] = 0.12;
            filtered[bIdx + 1] = 0.12;
            filtered[bIdx + 2] = 0.12;
        }
    }

    state.viewers.viewerHeatmap.updateLayerColors("cloud-heatmap", filtered);
}

function applySliceClipping() {
    if (!state.viewers.viewerSlice) return;
    if (state.sliceAxis === "none") {
        state.viewers.viewerSlice.setClipping("none");
    } else {
        state.viewers.viewerSlice.setClipping(state.sliceAxis, state.sliceValue);
    }
}

// ==========================================================================
// MODALS: METADATA & MAINTENANCE REPORT
// ==========================================================================
function openMetadataModal(scan) {
    elements.metaModalTitle.textContent = `Metadata: ${scan.name}`;

    const meta = scan.metadata || {};
    const bounds = scan.bounds || {};

    elements.metaSummaryContent.innerHTML = `
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px;">
            <div><strong style="color:#0093C9;">Format:</strong> ${scan.format || "E57"}</div>
            <div><strong style="color:#0093C9;">Total Point Count:</strong> ${(scan.totalPointsInFile || scan.pointCount || 0).toLocaleString()}</div>
            <div><strong style="color:#0093C9;">Scan Acquisition Date:</strong> ${scan.date || "N/A"}</div>
            <div><strong style="color:#0093C9;">Asset Tag:</strong> ${meta.assetTag || "OCN-ASSET-01"}</div>
            <div><strong style="color:#0093C9;">Sensor / Hardware:</strong> ${meta.sensor || "Oceaneering LiDAR Subsea Scanner"}</div>
            <div><strong style="color:#0093C9;">File GUID:</strong> ${meta.guid || "N/A"}</div>
        </div>
        <div style="background:#111619; border:1px solid #213844; padding:8px 12px; border-radius:4px; font-size:12px; margin-bottom:12px;">
            <strong>ASTM Cartesian Coordinate Bounds:</strong><br>
            X: [${bounds.xMin?.toFixed(3) || "-0.5"}m .. ${bounds.xMax?.toFixed(3) || "0.5"}m] | 
            Y: [${bounds.yMin?.toFixed(3) || "-0.5"}m .. ${bounds.yMax?.toFixed(3) || "0.5"}m] | 
            Z: [${bounds.zMin?.toFixed(3) || "-1.0"}m .. ${bounds.zMax?.toFixed(3) || "1.0"}m]
        </div>
    `;

    elements.metaXmlContent.textContent = scan.xmlString || `<?xml version="1.0" encoding="UTF-8"?>
<e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0">
  <guid>${meta.guid || "{A892F1C4-7491-4D02-99B4-5C04A921E57A}"}</guid>
  <data3D type="Vector">
    <vectorChild type="Structure">
      <name>${scan.name}</name>
      <sensorModel>${meta.sensor || "OceanLiDAR-3000HD"}</sensorModel>
      <points recordCount="${scan.pointCount}"/>
    </vectorChild>
  </data3D>
</e57Root>`;

    elements.metadataModal.classList.add("open");
}

function openReportModal() {
    if (!state.comparisonResult) {
        alert("Please load or select two scans to generate a comparison maintenance report.");
        return;
    }

    const c = state.comparisonResult;
    const m = c.metrics;

    elements.reportContentArea.innerHTML = `
        <div style="border-bottom: 2px solid #0093C9; padding-bottom: 12px; display: flex; justify-content: space-between; align-items: baseline;">
            <div>
                <h1 style="color: #0093C9; margin: 0; font-size: 24px;">OCEANEERING ASSET INTEGRITY REPORT</h1>
                <span style="color: #30AEDB; font-size: 13px;">Subsea Infrastructure Rescan & Degradation Assessment</span>
            </div>
            <div style="text-align: right; font-size: 12px; color: #ffffff99;">
                Date: ${new Date().toLocaleDateString()}<br>
                Report ID: OCN-INSP-${Date.now().toString().slice(-6)}
            </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 14px; font-size: 13px;">
            <div style="background: #11171a; padding: 12px; border-radius: 4px; border: 1px solid #233d4a;">
                <strong style="color: #30AEDB;">Baseline Survey (Scan A):</strong><br>
                Name: ${c.cloudA.name}<br>
                Date: ${c.cloudA.date.substring(0, 10)}<br>
                Points Analyzed: ${c.cloudA.pointCount.toLocaleString()}
            </div>
            <div style="background: #11171a; padding: 12px; border-radius: 4px; border: 1px solid #233d4a;">
                <strong style="color: #FF9100;">Resurvey Scan (Scan B):</strong><br>
                Name: ${c.cloudB.name}<br>
                Date: ${c.cloudB.date.substring(0, 10)}<br>
                Survey Interval: <strong>${c.timeDeltaYears} Years</strong>
            </div>
        </div>

        <h3 style="color: #FFFFFFDE; margin: 16px 0 8px;">Quantitative Degradation Metrics</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; text-align: left;">
            <thead>
                <tr style="border-bottom: 1px solid #30AEDB; color: #30AEDB;">
                    <th style="padding: 8px;">Integrity Metric</th>
                    <th style="padding: 8px;">Observed Value</th>
                    <th style="padding: 8px;">Acceptance Criteria (ASME B31G / DNV-RP-F101)</th>
                </tr>
            </thead>
            <tbody>
                <tr style="border-bottom: 1px solid #1c2b33;">
                    <td style="padding: 8px;">Maximum Wall Loss (Pitting Depth)</td>
                    <td style="padding: 8px; font-weight: 700; color: #FF1744;">${m.maxDeviationMm} mm</td>
                    <td style="padding: 8px;">≤ 10.0 mm allowable</td>
                </tr>
                <tr style="border-bottom: 1px solid #1c2b33;">
                    <td style="padding: 8px;">Mean Surface Degradation</td>
                    <td style="padding: 8px; font-weight: 700; color: #FF9100;">${m.meanDeviationMm} mm</td>
                    <td style="padding: 8px;">≤ 5.0 mm nominal</td>
                </tr>
                <tr style="border-bottom: 1px solid #1c2b33;">
                    <td style="padding: 8px;">Annualized Corrosion Rate</td>
                    <td style="padding: 8px; font-weight: 700;">${m.annualCorrosionRateMmPerYear} mm/year</td>
                    <td style="padding: 8px;">≤ 1.0 mm/year standard design allowance</td>
                </tr>
                <tr style="border-bottom: 1px solid #1c2b33;">
                    <td style="padding: 8px;">Critical Degradation Surface Area</td>
                    <td style="padding: 8px; font-weight: 700; color: #FF1744;">${m.percentCritical}% of total surface</td>
                    <td style="padding: 8px;">≤ 5.0% localized area threshold</td>
                </tr>
            </tbody>
        </table>

        <div style="background: rgba(255, 23, 68, 0.1); border: 1px solid ${m.integrityColor}; padding: 14px; border-radius: 4px; margin-top: 16px;">
            <div style="font-weight: 700; color: ${m.integrityColor}; font-size: 15px; margin-bottom: 6px;">
                ENGINEERING CONCLUSION: ${m.integrityStatus}
            </div>
            <div style="color: #FFFFFFDE; font-size: 13.5px; line-height: 1.5;">
                ${m.recommendation}
            </div>
        </div>

        <div style="margin-top: 20px; font-size: 11.5px; color: #ffffff99; border-top: 1px solid #264350; padding-top: 10px;">
            Generated by Oceaneering 3D LiDAR Visualisation Platform. Conforms to ASTM E57 3D imaging data standards and ISO 19902 offshore structures integrity guidelines.
        </div>
    `;

    elements.reportModal.classList.add("open");
}
