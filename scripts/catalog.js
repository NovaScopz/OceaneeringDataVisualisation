// this displays saved rigs and allow new rigs to be added.
(async () => {
    const content = document.getElementById("content");
    const status = document.getElementById("status");

    let rigs = [];

    function renderRigs() {
        content.replaceChildren();
        content.className = "cards";

        if (rigs.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = "No rigs yet. Add one above.";

            content.append(empty);
            return;
        }

        rigs.forEach(rig => {
            const card = LocalCatalog.card(
                rig,
                `parts.html?rig=${encodeURIComponent(rig.id)}`,
                rig.thumbnail,
                "Select to view parts"
            );

            content.append(card);
        });
    }

    try {
        status.textContent = "Loading rigs…";

        const catalog = await LocalCatalog.request("/api/catalog");

        rigs = catalog.rigs;
        renderRigs();

        status.textContent = "";

        const form = LocalCatalog.addForm("Rig", async title => {
            const rig = await LocalCatalog.request("/api/rigs", {
                title
            });

            rigs.push(rig);
            renderRigs();
        });

        document.querySelector(".intro").after(form);

    } catch (error) {
        content.replaceChildren();
        status.textContent = error.message;
    }
})();