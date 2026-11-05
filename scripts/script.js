const images = [];
const imageInput = document.getElementById("imageInput");
const uploadStatus = document.getElementById("uploadLimitTxt");
const imageGrid = document.getElementById("imageGrid");

function renderImages() {
    imageGrid.replaceChildren();

    if (!images.length) {
        imageGrid.textContent = "No images selected yet.";
        imageGrid.classList.add("empty-state");
        return;
    }

    imageGrid.classList.remove("empty-state");
    images.forEach(({ file, url }, index) => {
        const card = document.createElement("article");
        card.className = "gridElement image-card";
        card.innerHTML = `
            <img class="image-preview" src="${url}" alt="">
            <div class="image-details">
                <span class="image-name"></span>
                <button class="remove-image" type="button">Remove</button>
            </div>`;
        card.querySelector("img").alt = file.name;
        card.querySelector(".image-name").textContent = file.name;
        card.querySelector(".remove-image").setAttribute("aria-label", `Remove ${file.name}`);
        card.querySelector(".remove-image").addEventListener("click", () => {
            URL.revokeObjectURL(images[index].url);
            images.splice(index, 1);
            renderImages();
            updateStatus();
        });
        imageGrid.append(card);
    });
}

function updateStatus(message) {
    uploadStatus.textContent = message || `${images.length} image${images.length === 1 ? "" : "s"} selected.`;
}

imageInput.addEventListener("change", () => {
    const files = Array.from(imageInput.files);
    const imageFiles = files.filter(file => file.type.startsWith("image/"));

    images.push(...imageFiles.map(file => ({ file, url: URL.createObjectURL(file) })));
    renderImages();

    const skipped = files.length - imageFiles.length;
    updateStatus(skipped ? `${skipped} non-image file${skipped === 1 ? "" : "s"} skipped.` : "");
    imageInput.value = "";
});

updateStatus("Choose image files from your device.");
renderImages();
