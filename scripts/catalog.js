const content = document.getElementById("content");
const status = document.getElementById("status");
const rigs = window.rigCatalog;

if (!Array.isArray(rigs)) {
    status.textContent = "Could not load the rig catalog.";
} else if (rigs.length === 0) {
    content.innerHTML = '<p class="empty-state">No rigs are available.</p>';
} else {
    content.replaceChildren();
    content.className = "cards";
    rigs.forEach(rig => {
        const tile = document.createElement("a");
        tile.className = "tile";
        tile.href = `parts.html?rig=${encodeURIComponent(rig.id)}`;

        const image = document.createElement("img");
        image.className = "tile-picture";
        image.src = rig.thumbnail;
        image.alt = "";

        const details = document.createElement("div");
        details.className = "tile-details";
        const title = document.createElement("h2");
        title.textContent = rig.title;
        const description = document.createElement("p");
        description.textContent = "Select to view parts";
        details.append(title, description);
        tile.append(image, details);
        content.appendChild(tile);
    });
}
