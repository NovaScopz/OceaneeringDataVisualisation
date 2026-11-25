// this is a collection ofshared functions for reading and updating the local catalog.
window.LocalCatalog = {

    // this reads data, or send new rig/part details to the Python server.
    async request(path, data) {
        const options = {
            cache: "no-store"
        };

        if (data !== undefined) {
            options.method = "POST";

            options.headers = {
                "Content-Type": "application/json",
                "X-Local-Catalog": "1"
            };

            options.body = JSON.stringify(data);
        }

        const response = await fetch(path, options);

        let result;

        try {
            result = await response.json();
        } catch {
            throw new Error(
                "Open the website using the Python server's localhost URL."
            );
        }

        if (!response.ok) {
            throw new Error(result.error || "The request failed.");
        }

        return result;
    },

    deleteScan(scan) {
        return this.request("/api/scans/delete", scan);
    },

    // this create the name field and button for adding a rig or part.
    addForm(label, onSave) {
        const form = document.createElement("form");
        form.className = "catalog-add-form";

        const fieldLabel = document.createElement("label");
        fieldLabel.textContent = `${label} name`;

        const input = document.createElement("input");
        input.type = "text";
        input.required = true;
        input.maxLength = 80;

        fieldLabel.append(input);

        const button = document.createElement("button");
        button.type = "submit";
        button.className = "catalog-save-button";
        button.textContent = `+ Add ${label.toLowerCase()}`;

        const feedback = document.createElement("p");
        feedback.className = "catalog-feedback";
        feedback.setAttribute("role", "status");

        form.append(fieldLabel, button, feedback);

        form.addEventListener("submit", async event => {
            event.preventDefault();

            const title = input.value.trim();

            if (!title) {
                input.focus();
                return;
            }

            button.disabled = true;
            feedback.textContent = "Saving…";

            try {
                await onSave(title);

                input.value = "";
                feedback.textContent =
                    `${label} saved in the project.`;

            } catch (error) {
                feedback.textContent = error.message;

            } finally {
                button.disabled = false;
            }
        });

        return form;
    },

    // this creates a clickable rig or part card.
    card(item, href, thumbnail, description) {
        const tile = document.createElement("a");
        tile.className = "tile";
        tile.href = href;

        const image = document.createElement("img");
        image.className = "tile-picture";
        image.src = thumbnail || "../style/rig-placeholder.svg";
        image.alt = "";

        image.addEventListener("error", () => {
            image.src = "../style/rig-placeholder.svg";
        }, {
            once: true
        });

        const details = document.createElement("div");
        details.className = "tile-details";

        const title = document.createElement("h2");
        title.textContent = item.title;

        const copy = document.createElement("p");
        copy.textContent = description;

        details.append(title, copy);
        tile.append(image, details);

        return tile;
    },


    // this saves an E57 file through the Python server, showing upload progress.
    uploadScan(rig, part, file, onProgress) {
        return new Promise((resolve, reject) => {
            const query = new URLSearchParams({
                rig,
                part,
                name: file.name
            });

            const xhr = new XMLHttpRequest();

            xhr.open("POST", `/api/scans?${query}`);
            xhr.setRequestHeader("X-Local-Catalog", "1");

            xhr.upload.onprogress = event => {
                if (event.lengthComputable) {
                    const percent = Math.round(
                        event.loaded / event.total * 100
                    );

                    onProgress(percent);
                }
            };

            xhr.onerror = () => {
                reject(new Error(
                    "Upload failed. Check the Python server is running."
                ));
            };

            xhr.onload = () => {
                let result;

                try {
                    result = JSON.parse(xhr.responseText);
                } catch {
                    reject(new Error(
                        "The server returned an unexpected response."
                    ));
                    return;
                }

                if (xhr.status >= 200 && xhr.status < 300) {
                    resolve(result);
                } else {
                    reject(new Error(
                        result.error || "Could not save scan."
                    ));
                }
            };

            xhr.send(file);
        });
    }
};