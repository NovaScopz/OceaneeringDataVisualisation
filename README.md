# OceaneeringDataVisualisation
Year 3 Oceaneering Group Project (FridayGroup) - Robert Gordon University (RGU)

A local-first, zero-dependency HTML5/WebGL application engineered for **Oceaneering** to ingest, visualize, and quantitatively compare **ASTM E57 3D LiDAR point clouds** and rescan surveys over 2–5 year operational lifecycles.

---

## 🛠 Features & Capabilities

### 1. ASTM E57 & Multi-Format Ingestion
- **Native ASTM E57 Parser**: Decodes ASTM E57 binary containers client-side directly in the browser:
  - 48-byte header validation (`ASTM-E57` signature, versioning, physical offsets).
  - Page de-paging with CRC-32 integrity verification.
  - XML metadata tree extraction (Asset GUID, scanner hardware, sensor calibration, temperature, atmospheric pressure, Cartesian bounding coordinates).
  - Binary DataPacket decoding with intelligent level-of-detail (LOD) subsampling to guarantee smooth 60 FPS WebGL rendering without memory exhaustion.
- **Additional Point Cloud Formats**: Supports `.ply` (ASCII and Little-Endian Binary), `.xyz`, `.pts`, `.las`, `.json`, and 2D inspection images.
- **Instant Demo Dataset**: One-click **"Load Demo Scans"** loads a realistic Oceaneering Subsea Pipeline Flange Spool (2021 Baseline vs 2024 Rescan after 3.3 years subsea seabed exposure).

### 2. Multi-Scan Comparison Modes (2+ Rescan Comparisons)
- **Side-by-Side 3D Comparison**: Dual synchronized WebGL 3D viewports comparing historical Baseline (Scan A) against resurvey (Scan B) with real-time camera orbit, pan, and zoom mirroring.
- **3D Overlay & Superimposition**: Superimposes both scans in a shared 3D coordinate frame:
  - Scan A in Oceaneering Cyan (`#0093C9`), Scan B in Amber/Coral (`#FF6B35`).
  - Interactive opacity slider (0% to 100%) and individual visibility toggles for precise spatial clearance inspection.
- **Surface Degradation & Corrosion Heatmap**:
  - Accelerated 3D Spatial Grid Nearest-Neighbor Euclidean deviation algorithm (runs in <100ms for tens of thousands of points).
  - Quantitative color-coded degradation mapping:
    - **Nominal (< 2 mm)**: Blue/Cyan (`#0093C9`)
    - **Minor Wear (2 – 6 mm)**: Yellow (`#FFD600`)
    - **Moderate Loss (6 – 10 mm)**: Orange (`#FF9100`)
    - **Critical Loss (> 10 mm)**: Deep Red (`#FF1744`)
  - Interactive deviation threshold slider to filter and isolate severe pitting spots.
  - Live Integrity Metrics HUD: Max Wall Loss, Mean Surface Wear, Annualized Corrosion Rate (mm/year), and Affected Surface Area %.
- **Interactive Cross-Section Slicing Plane**:
  - Cutting planes along X, Y, or Z axis with slider positioning to slice open the pipe/flange wall and inspect inner wall thickness thinning and pitting depth.

### 3. Asset Integrity & Maintenance Scheduling Reports
- Generates an engineering maintenance assessment adhering to offshore structural standards (ASME B31G / DNV-RP-F101).
- Automatically calculates recommended actions: Nominal, Monitor, Schedule Maintenance, or Urgent Repair.
- One-click printable / PDF-exportable inspection report.

### 4. CLI Processor (`scripts/e57_processor.py`)
- Python utility for terminal-based inspection, metadata dumping, and batch verification of large terrestrial/subsea E57 files.

---

## 🚀 How to Run

1. Open `pages/interactionpg.html` in any modern web browser (Google Chrome, Microsoft Edge, Mozilla Firefox, Safari).
2. Or serve locally with any standard lightweight HTTP server:
   ```bash
   # Using Python:
   python -m http.server 8080
   # Then visit http://localhost:8080/pages/interactionpg.html
   ```
3. Click **"✦ Load Demo Scans"** to immediately test all comparison modes, or drag and drop your own `.e57` files into the upload area!

---

## 🎨 Styling Specs
- **Font**: Google Roboto (`Roboto, sans-serif`)
- **Theme**: Dark engineering background (`#111111`)
- **Branding**: Oceaneering Primary Blue (`#0093C9`), Secondary Cyan (`#30AEDB`), Action Green (`#00DF3C`), and Alert Red (`#B00020`).
