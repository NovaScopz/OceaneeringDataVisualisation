// Load the scan files listed for the selected rig and part.
(() => {
    document.addEventListener("DOMContentLoaded", async () => {
        const params = new URLSearchParams(window.location.search);
        const context = document.getElementById("selectionContext");
        const uploadStatus = document.getElementById("uploadStatus");

        if (!params.has("rig") && !params.has("part")) {
            return;
        }

        context.hidden = false;

        const rig = window.rigCatalog?.find(
            item => item.id === params.get("rig")
        );

        if (!rig) {
            context.textContent =
                "Rig not found. Return to the rigs page.";
            return;
        }

        context.textContent = `Loading parts for ${rig.title}…`;

        try {
            // Load the selected rig's parts.js file.
            await new Promise((resolve, reject) => {
                const script = document.createElement("script");

                script.src = rig.partsFile;
                script.onload = resolve;
                script.onerror = () => reject(
                    new Error(`Could not load parts for ${rig.title}.`)
                );

                document.head.appendChild(script);
            });

            if (!Array.isArray(window.rigParts)) {
                throw new Error("The parts catalog is missing or invalid.");
            }

            const part = window.rigParts.find(
                item => item.id === params.get("part")
            );

            if (!part) {
                throw new Error("The selected part could not be found.");
            }

            context.textContent = `${rig.title} — ${part.title}`;

            const entries = part.scans || [];

            if (entries.length === 0) {
                uploadStatus.textContent =
                    "No scan files are listed for this part.";
                return;
            }

            let fetched = 0;
            const failures = [];

            // Load one file at a time to limit peak memory use.
            for (const entry of entries) {
                uploadStatus.textContent =
                    `Loading ${entry.title || entry.file}…`;

                try {
                    const url = new URL(
                        entry.file,
                        window.location.href
                    );

                    const response = await fetch(url);

                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }

                    const contentType =
                        response.headers.get("content-type") || "";

                    if (contentType.includes("text/html")) {
                        throw new Error(
                            "The server returned HTML instead of a scan."
                        );
                    }

                    const blob = await response.blob();
                    const filename = decodeURIComponent(
                        url.pathname.split("/").pop()
                    );

                    const file = new File([blob], filename, {
                        type: blob.type
                    });

                    // Use the existing archive/parser functionality.
                    await handleFiles([file]);
                    fetched++;
                } catch (error) {
                    console.error(
                        "Could not load scan:",
                        entry.file,
                        error
                    );

                    failures.push(entry.title || entry.file);
                }
            }

            if (failures.length > 0) {
                uploadStatus.textContent +=
                    ` Could not load: ${failures.join(", ")}.`;
            } else if (fetched > 0) {
                uploadStatus.textContent +=
                    " Finished reading the listed files.";
            }
        } catch (error) {
            console.error("Could not load selected part:", error);
            context.textContent = error.message;
        }
    });
})();