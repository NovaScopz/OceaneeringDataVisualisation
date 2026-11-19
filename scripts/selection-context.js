const params = new URLSearchParams(window.location.search);
const context = document.getElementById("selectionContext");
if (params.has("rig") || params.has("part")) {
    const rig = window.rigCatalog.find(item => item.id === params.get("rig"));
    context.hidden = false;
    if (!rig) {
        context.textContent = "The selected rig could not be found.";
    } else {
        const partsScript = document.createElement("script");
        partsScript.src = rig.partsFile;
        partsScript.onload = () => {
            const part = window.rigParts.find(item => item.id === params.get("part"));
            context.textContent = part
                ? `Demo scans for ${rig.title} — ${part.title}`
                : "The selected part could not be found.";
        };
        partsScript.onerror = () => {
            context.textContent = `Could not load parts for ${rig.title}.`;
        };
        document.head.appendChild(partsScript);
    }
}
