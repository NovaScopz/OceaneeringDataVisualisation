const params = new URLSearchParams(window.location.search);
const rig = window.rigCatalog.find(item => item.id === params.get("rig"));
const content = document.getElementById("content");
const status = document.getElementById("status");

function renderParts() {
    const parts = window.rigParts;
    if (!Array.isArray(parts)) {
        status.textContent = "Could not load this rig's parts.";
        return;
    }

    status.textContent = "";
    content.className = "cards";
    parts.forEach(part => {
        const tile = document.createElement("a");
        tile.className = "tile";
        tile.href = `interactionpg.html?rig=${encodeURIComponent(rig.id)}&part=${encodeURIComponent(part.id)}`;

        const image = document.createElement("img");
        image.className = "tile-picture";
        image.src = rig.thumbnail;
        image.alt = "";

        const details = document.createElement("div");
        details.className = "tile-details";
        const title = document.createElement("h2");
        title.textContent = part.title;
        const description = document.createElement("p");
        description.textContent = "Open demo viewer";
        details.append(title, description);
        tile.append(image, details);
        content.appendChild(tile);
    });
}

if (!rig) {
    status.textContent = "Rig not found. Return to the rigs page and select a rig.";
} else {
    document.getElementById("heading").textContent = `${rig.title} parts`;
    const home = document.createElement("a");
    home.href = "index.html";
    home.textContent = "Rigs";
    document.getElementById("breadcrumbs").append(home, ` / ${rig.title}`);
    status.textContent = "Loading parts…";

    const partsScript = document.createElement("script");
    partsScript.src = rig.partsFile;
    partsScript.onload = renderParts;
    partsScript.onerror = () => {
        status.textContent = `Could not load parts for ${rig.title}.`;
    };
    document.head.appendChild(partsScript);
}
