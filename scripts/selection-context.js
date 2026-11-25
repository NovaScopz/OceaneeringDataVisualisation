// this loads the selected part's scans and allow new E57 files to be saved.
(() => {
    document.addEventListener("DOMContentLoaded", async () => {
        const params = new URLSearchParams(window.location.search);

        // The archive can still be opened without selecting a part.
        if (!params.has("rig") && !params.has("part")) {
            return;
        }

        let context = document.getElementById("selectionContext");

        if (!context) {
            context = document.createElement("p");
            context.id = "selectionContext";
            context.className = "intro-copy";

            document.querySelector(".intro").after(context);
        }

        context.hidden = false;

        const uploadStatus = document.getElementById("uploadStatus");

        try {
            const catalog = await LocalCatalog.request("/api/catalog");

            const rig = catalog.rigs.find(
                item => item.id === params.get("rig")
            );

            const part = rig?.parts.find(
                item => item.id === params.get("part")
            );

            if (!rig || !part) {
                throw new Error(
                    "Selected rig or part not found. Return home and select it again."
                );
            }

            context.textContent = `${rig.title} — ${part.title}`;

            if (typeof handleFiles !== "function") {
                throw new Error("The archive script.js has not loaded.");
            }

            // Create the persistent scan upload form.
            const form = document.createElement("form");
            form.className = "catalog-scan-form";

            const label = document.createElement("label");
            label.textContent = "Save E57 scans to this part";

            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".e57";
            input.multiple = true;
            input.required = true;

            label.append(input);

            const button = document.createElement("button");
            button.type = "submit";
            button.className = "catalog-save-button";
            button.textContent = "Save scans to project";

            const feedback = document.createElement("p");
            feedback.className = "catalog-feedback";
            feedback.setAttribute("role", "status");

            form.append(label, button, feedback);
            context.after(form);

            // Pass a file to the existing archive and parser.
            async function preview(file, entry) {
                await handleFiles([file], {
                    rig: rig.id,
                    part: part.id,
                    file: entry.file
                });
            }

            // Save newly selected scans to this part.
            form.addEventListener("submit", async event => {
                event.preventDefault();

                const files = Array.from(input.files);

                button.disabled = true;
                input.disabled = true;

                let saved = 0;
                const failures = [];
                const previewFailures = [];

                try {
                    for (const file of files) {
                        try {
                            feedback.textContent =
                                `Saving ${file.name}…`;

                            const entry = await LocalCatalog.uploadScan(
                                rig.id,
                                part.id,
                                file,
                                percent => {
                                    feedback.textContent =
                                        `Saving ${file.name}: ${percent}%` +
                                        (percent === 100
                                            ? " — finishing…"
                                            : "");
                                }
                            );

                            saved++;

                            feedback.textContent =
                                `${file.name} saved. Reading preview…`;

                            try {
                                await preview(file, entry);
                            } catch (error) {
                                console.error("Preview failed:", error);
                                previewFailures.push(file.name);
                            }

                        } catch (error) {
                            failures.push(
                                `${file.name}: ${error.message}`
                            );
                        }
                    }

                    feedback.textContent =
                        `${saved} scan${saved === 1 ? "" : "s"} saved in the project.`;

                    if (previewFailures.length > 0) {
                        feedback.textContent +=
                            " Saved but could not preview: " +
                            previewFailures.join(", ") + ".";
                    }

                    if (failures.length > 0) {
                        feedback.textContent +=
                            " Not saved: " + failures.join("; ");
                    }

                    input.value = "";

                } finally {
                    input.disabled = false;
                    button.disabled = false;
                }
            });

            // this reads this part's previously saved scans.
            // this processes files individually rather than fetching them all at once.
            button.disabled = true;
            input.disabled = true;

            const entries = part.scans || [];
            const failures = [];

            for (const entry of entries) {
                uploadStatus.textContent =
                    `Reading ${entry.title || entry.file}…`;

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
                            "The path returned a page instead of a scan."
                        );
                    }

                    const blob = await response.blob();

                    const filename = decodeURIComponent(
                        url.pathname.split("/").pop()
                    );

                    const file = new File([blob], filename, {
                        type: blob.type
                    });

                    await preview(file, entry);

                } catch (error) {
                    console.error(
                        "Could not open scan:",
                        entry.file,
                        error
                    );

                    failures.push(
                        `${entry.title || entry.file}: ${error.message}`
                    );
                }
            }

            if (entries.length === 0) {
                uploadStatus.textContent =
                    "No saved scans for this part. Use Save scans to project above.";
            } else {
                uploadStatus.textContent =
                    "Finished processing the listed scan files. " +
                    "Check the archive for previews and any parser errors.";
            }

            if (failures.length > 0) {
                uploadStatus.textContent +=
                    " Could not read: " + failures.join("; ");
            }

            input.disabled = false;
            button.disabled = false;

        } catch (error) {
            console.error("Could not load selected part:", error);
            context.textContent = error.message;
        }
    });
})();