# OceaneeringDataVisualisation
Year 3 Oceaneering - FridayGroup

# PROGRAM SPECS
HTML/JS LOCALLY HOSTED APPLICATION

# DEVELOPMENT OUTLINE
- Data Addition Frequency: 2-5 Years Between Rescans
- Comparison Specs: 2+ comparisons possible (side by side viewports)
- Supports .e57, .ply, and .xyz point clouds as well as images
- Interactive controls: orbit, pan, zoom, point size adjustment, camera sync
- Optional difference heatmap on a separate page (pages/heatmap.html)

# HOW TO RUN
Open `pages/interactionpg.html` in your web browser.
Upload scans or images using the upload button or drag and drop.
Open the comparison view, use Add View to choose how many scan viewports to show, and select a file in each viewport.



================================================================================
OCEANEERING DATA VISUALISATION - ARCHITECTURE & OPERATION GUIDE
================================================================================
Project: Year 3 Oceaneering Group Project (FridayGroup) - Robert Gordon University
Application Type: Local-first, zero-dependency HTML5 / JavaScript / WebGL web app.

--------------------------------------------------------------------------------
1. PAGE NAVIGATION & WORKFLOW
--------------------------------------------------------------------------------
The user journey through the application follows this structured path:

  [ index.html ] (Root entry point)
        │
        ▼ (Instant redirect)
  [ pages/index.html ] (Rigs Catalog)
        │
        ▼ (User clicks a Rig card, e.g. "Subsea Flange Spool")
  [ pages/parts.html?rig=subsea-flange-spool ] (Parts Catalog)
        │
        ▼ (User clicks a Part card, e.g. "Flange")
  [ pages/interactionpg.html?rig=...&part=... ] (3D Scan Archive & Side-by-Side Viewer)
        │
        ▲▼ (Optional navigation link in topbar)
  [ pages/heatmap.html ] (Standalone Degradation & Difference Heatmap Viewer)


--------------------------------------------------------------------------------
2. FILE-BY-FILE BREAKDOWN & HOW THEY CONNECT
--------------------------------------------------------------------------------

ROOT LEVEL:
-----------
- index.html
  * Purpose: The default entry point of the web server / local directory.
  * Operation: Contains a <meta http-equiv="refresh"> tag that immediately redirects 
    the browser to "pages/index.html".
  * Connections: Points to pages/index.html.

- README.md
  * Purpose: Project documentation, university specifications, and run instructions.

- operation.txt (This file)
  * Purpose: Architecture manual explaining file roles, connections, and redundancies.


PAGES FOLDER (pages/):
----------------------
- pages/index.html (Rigs Catalog)
  * Purpose: The visual homepage listing offshore assets/rigs.
  * How it works:
    - Sets <body data-page="index"> and creates a container <section id="content">.
    - Loads "../rigs/rigs.js" (which defines the available rigs data).
    - Loads "../scripts/catalog.js" (which dynamically creates the rig cards).
    - Contains a dedicated <style> block for cards, tiles, hover effects, and breadcrumbs.
  * Connections:
    - Scripts: ../rigs/rigs.js, ../scripts/catalog.js.
    - Stylesheet: ../style/style.css + embedded <style>.
    - Outgoing links: Generated links lead to "parts.html?rig=<id>".

- pages/parts.html (Rig Parts Catalog)
  * Purpose: Displays the individual parts belonging to the selected rig.
  * How it works:
    - Reads the rig ID from the URL query parameter (e.g. ?rig=subsea-flange-spool).
    - Loads "../rigs/rigs.js" and "../scripts/parts-catalog.js".
    - Dynamically generates breadcrumbs ("Rigs / Subsea Flange Spool") and part cards.
  * Connections:
    - Scripts: ../rigs/rigs.js, ../scripts/parts-catalog.js (which dynamically loads 
      the rig's parts.js file).
    - Stylesheet: ../style/style.css + embedded <style>.
    - Outgoing links: "interactionpg.html?rig=<rigId>&part=<partId>".

- pages/interactionpg.html (Primary 3D Scan & Comparison Workspace)
  * Purpose: The core engineering viewer for point clouds and scans.
  * How it works:
    - Provides two navigation tabs: "Scan Archive" and "Side-by-Side 3D".
    - "Scan Archive": Manual upload area (drag-and-drop or file picker) for .e57, 
      .ply, .xyz point clouds or 2D images. Displays uploaded scans as cards with 
      colored point-cloud previews.
    - "Side-by-Side 3D": A flexible set of WebGL viewports with a file selector in each, 
      synchronized camera orbit/pan/zoom, point size slider, and reset view.
  * Connections:
    - Scripts:
      * ../scripts/e57-parser.js (file decoder for .e57, .ply, .xyz)
      * ../scripts/point-cloud-viewer.js (WebGL 3D rendering engine)
      * ../scripts/script.js (UI event wiring, upload handling, viewport management)
    - Stylesheet: ../style/style.css.
    - Outgoing link: "heatmap.html" in topbar right.

- pages/heatmap.html (Standalone Surface Difference Heatmap)
  * Purpose: An isolated, easily removable page that computes and displays 
    point-cloud surface deviation / wear between two scans.
  * How it works:
    - Has two file inputs: Scan 1 (Baseline) and Scan 2 (Rescan).
    - When "Generate Heatmap" is clicked, it calculates the nearest-neighbor distance 
      from each point in Scan 2 to Scan 1.
    - Colors the points from Green (low difference) to Yellow to Red (high wear).
    - Displays a simple visual gradient legend bar at the bottom.
  * Connections:
    - Scripts: ../scripts/e57-parser.js, ../scripts/point-cloud-viewer.js, ../scripts/heatmap.js.
    - Stylesheet: ../style/style.css.
    - Outgoing link: "interactionpg.html" (← Back to Archive).


SCRIPTS FOLDER (scripts/):
--------------------------
- scripts/catalog.js
  * Purpose: Renders the rig tiles on "pages/index.html".
  * Connection: Reads "window.rigCatalog" from "rigs/rigs.js", creates <a> tags 
    with class "tile" inside "#content".

- scripts/parts-catalog.js
  * Purpose: Renders the parts tiles on "pages/parts.html".
  * Connection: Reads URL param "?rig=...", looks up the rig in "window.rigCatalog", 
    dynamically injects a <script> tag for the rig's partsFile ("parts.js"), and 
    renders part tiles linking to "interactionpg.html".

- scripts/e57-parser.js
  * Purpose: Point cloud file decoder running entirely client-side in the browser.
  * Capabilities:
    - ASTM E57: Checks 48-byte header, de-pages chunks, extracts XML metadata tree 
      (bounds, point counts), decodes binary DataPackets with safe subsampling so 
      large files don't freeze the browser.
    - PLY: Parses ASCII & binary little-endian polygon point clouds.
    - XYZ / PTS: Parses plain-text coordinate files.
  * Connection: Exposes "window.E57Parser" used by "script.js" and "heatmap.js".

- scripts/point-cloud-viewer.js
  * Purpose: Zero-dependency WebGL 1/2 point cloud rendering engine.
  * Capabilities:
    - Compiles vertex and fragment shaders.
    - Orbit camera: Left-click drag to rotate, right-click/shift-drag to pan, 
      mouse wheel to zoom.
    - Camera synchronization: onCameraChange callback mirrors camera angles between 
      active viewports.
    - Point size adjustment and reset view.
  * Connection: Exposes "PointCloudViewer" class instantiated in "script.js" for each viewport 
    and "heatmap.js" (viewer).

- scripts/script.js
  * Purpose: Main application controller for "pages/interactionpg.html".
  * Capabilities:
    - Handles file input and drag-and-drop.
    - Dispatches files to "window.E57Parser".
    - Manages the "scans" array and per-viewport file selections.
    - Renders archive cards with colored point-cloud previews.
    - Controls tab switching between Archive and Side-by-Side.
    - Creates and manages viewport tiles.

- scripts/heatmap.js
  * Purpose: Logic controller for "pages/heatmap.html".
  * Capabilities:
    - Loads two scans via "window.E57Parser".
    - Runs a spatial-grid nearest-neighbor distance algorithm between points.
    - Maps distances to an RGB color array (green -> yellow -> red).
    - Renders the resulting colored cloud in a "PointCloudViewer".

- scripts/selection-context.js  [UNUSED / ORPHANED]
  * Purpose: A 22-line helper written in an earlier commit to display a text line: 
    "Demo scans for <Rig> — <Part>" inside a "#selectionContext" element.
  * Status: Currently NOT loaded by any HTML page.


RIGS CATALOG DATA (rigs/):
--------------------------
- rigs/rigs.js
  * Purpose: Central data store defining the list of rigs.
  * Defines: "window.rigCatalog = [{ id, title, thumbnail, partsFile }]".
  * Loaded by: "pages/index.html" and "pages/parts.html".

- rigs/subsea-flange-spool/parts.js
  * Purpose: Defines the parts available under the "subsea-flange-spool" rig.
  * Defines: "window.rigParts = [{ id: 'flange', title: 'Flange' }, ...]".
  * Loaded by: "scripts/parts-catalog.js" dynamically at runtime.

- rigs/subsea-flange-spool/thumbnail.svg
  * Purpose: SVG vector thumbnail showing an offshore subsea rig/flange.
  * Displayed on: Rig card in "pages/index.html" and part cards in "pages/parts.html".


STYLE FOLDER (style/):
----------------------
- style/style.css
  * Purpose: Master CSS stylesheet for the Oceaneering project.
  * Contains: Dark theme variables (#111111), Roboto typography, Oceaneering brand blue 
    (#0093C9), secondary cyan (#30AEDB), green buttons (#00DF3C), topbar styling, 
    upload panel, viewports layout, split-view grid, toolbar controls, and heatmap layout.


SAMPLES FOLDER (samples/):
--------------------------
- samples/subsea_flange_sample.e57
  * Purpose: A valid 32 KB sample ASTM E57 point cloud file (2,500 points).
  * Status: Used for manual testing of the .e57 upload feature.

- samples/rig-thumbnail.svg  [REDUNDANT DUPLICATE]
  * Status: 100% binary identical duplicate of "rigs/subsea-flange-spool/thumbnail.svg".


--------------------------------------------------------------------------------
3. UNNECESSARY / REDUNDANT DATA IDENTIFIED
--------------------------------------------------------------------------------

1. "samples/rig-thumbnail.svg" (REDUNDANT)
   - It is an exact duplicate of "rigs/subsea-flange-spool/thumbnail.svg".
   - The catalog ("rigs/rigs.js") explicitly points to "../rigs/subsea-flange-spool/thumbnail.svg".
   - "samples/rig-thumbnail.svg" is never referenced anywhere.

2. "scripts/selection-context.js" (ORPHANED)
   - Created in an earlier commit to display "Demo scans for <rig> — <part>", but 
     no HTML file currently includes <script src=".../selection-context.js">.
   - Can either be safely deleted, or re-included in "interactionpg.html" if you 
     want to display the selected part name at the top of the viewer.

3. "samples/subsea_flange_sample.e57" (TEST DATA ONLY)
   - A lightweight sample point cloud file for testing uploads.
   - It is not required by code at runtime (code only loads what the user selects).
   - Safe to keep if you want a sample file handy for presentations/testing, or 
     can be removed if strictly no extra test assets are desired.

--------------------------------------------------------------------------------
4. GLOBAL DATA STRUCTURES & HOW MODULES COMMUNICATE
--------------------------------------------------------------------------------

- window.rigCatalog (Array of Objects)
  Created by: rigs/rigs.js
  Read by: scripts/catalog.js, scripts/parts-catalog.js
  Structure:
  [
    {
      id: "subsea-flange-spool",
      title: "Subsea Flange Spool",
      thumbnail: "../rigs/subsea-flange-spool/thumbnail.svg",
      partsFile: "../rigs/subsea-flange-spool/parts.js"
    }
  ]

- window.rigParts (Array of Objects)
  Created by: rigs/<rig-id>/parts.js
  Read by: scripts/parts-catalog.js
  Structure:
  [
    { id: "flange", title: "Flange" },
    { id: "spool", title: "Pipe spool" },
    { id: "connection", title: "Connection" }
  ]

- window.E57Parser (Object of Functions)
  Created by: scripts/e57-parser.js
  Read by: scripts/script.js, scripts/heatmap.js
  Methods:
    * parseE57(arrayBuffer, maxPoints) -> returns { name, format, pointCount, positions, colors, bounds, center, size }
    * parsePLY(bufferOrString) -> returns parsed point cloud object
    * parseXYZ(text) -> returns parsed point cloud object

- PointCloudViewer (Class)
  Created by: scripts/point-cloud-viewer.js
  Instantiated by: scripts/script.js (viewerA, viewerB) and scripts/heatmap.js (viewer)
  Methods:
    * setPointCloud(scan, customColors)
    * syncCamera(cameraObject)
    * resetView()
    * resize()
    * clear()
================================================================================

# AI Usage:

- .e57 Interpreter is cowritten with AI 

- frontend Manually written and only debuged with the use of Gemini 3.8

- commenting on ai generated code is understood with the help of AI but written and checked manually

- File handling was heavily assisted using ChatGPT-6.1 through ideas and bug fixing

================================================================================

# References:

- The following libraries was used to help me create the local server and file-handling:

https://docs.python.org/3/library/http.server.html - I used it for threadingHTTPServer, the SimpleHTTPRequestHnadler and also the GET/POST requests in server.py

https://docs.python.org/3/library/json.html - This helped with json.loads() and the json.dumps functions for reading and saving catalog.json

https://docs.python.org/3/library/pathlib.html - This was used to help constructing paths and creating the scan folders and reading/writing to local files

https://docs.python.org/3.14/library/os.html#os.replace - I used this to help me replace the catalog after writing a complete temporary file

https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch - This was used to help make the part reading the catalog, submitting rig/part details and fetching saved scans

https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/upload - this was used to help tracking the upload progress for percentage shown while saving scans

https://developer.mozilla.org/en-US/docs/Web/API/File - this helped me work through working with selected files and passing the fetched scans into the existing file handler