// this displays and adds parts belonging to the selected rig.
(async () => {
    const params = new URLSearchParams(window.location.search);
    const content = document.getElementById("content");
    const status = document.getElementById("status");

    try {
        status.textContent = "Loading parts…";

        const catalog = await LocalCatalog.request("/api/catalog");

        const rig = catalog.rigs.find(
            item => item.id === params.get("rig")
        );

        if (!rig) {
            throw new Error(
                "Rig not found. Return to the rigs page and choose a rig."
            );
        }

        document.getElementById("heading").textContent =
            `${rig.title} parts`;

        const home = document.createElement("a");
        home.href = "index.html";
        home.textContent = "Rigs";

        document.getElementById("breadcrumbs").replaceChildren(
            home,
            ` / ${rig.title}`
        );

        function renderParts() {
            content.replaceChildren();
            content.className = "cards";

            if (rig.parts.length === 0) {
                const empty = document.createElement("p");
                empty.className = "empty-state";
                empty.textContent = "No parts yet. Add one above.";

                content.append(empty);
                return;
            }

            rig.parts.forEach(part => {
                const scanCount = part.scans.length;

                const card = LocalCatalog.card(
                    part,
                    `interactionpg.html?rig=${encodeURIComponent(rig.id)}&part=${encodeURIComponent(part.id)}`,
                    rig.thumbnail,
                    `${scanCount} scan${scanCount === 1 ? "" : "s"} · Open viewer`
                );

                content.append(card);
            });
        }

        renderParts();
        status.textContent = "";

        const form = LocalCatalog.addForm("Part", async title => {
            const part = await LocalCatalog.request("/api/parts", {
                rig: rig.id,
                title
            });

            rig.parts.push(part);
            renderParts();
        });

        document.querySelector(".intro").after(form);

    } catch (error) {
        status.textContent = error.message;
    }
})();