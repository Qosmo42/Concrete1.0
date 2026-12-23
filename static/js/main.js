
document.addEventListener("DOMContentLoaded", () => {
    const pickup = document.getElementById("pickup");
    const customLocation = document.getElementById("custom-location");

    if (pickup && customLocation) {
        const updateLocation = () => {
            const custom = pickup.value === "Other";
            customLocation.hidden = !custom;
            customLocation.required = custom;
        };

        pickup.addEventListener("change", updateLocation);
        updateLocation();
    }

    const image = document.getElementById("image");
    const preview = document.getElementById("image-preview");
    let previewUrl = null;

    if (image && preview) {
        image.addEventListener("change", () => {
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
                previewUrl = null;
            }

            const file = image.files[0];

            if (!file) {
                preview.hidden = true;
                image.setCustomValidity("");
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                image.setCustomValidity("Image must be at most 5 MB.");
                image.reportValidity();
                preview.hidden = true;
                return;
            }

            image.setCustomValidity("");
            previewUrl = URL.createObjectURL(file);
            preview.src = previewUrl;
            preview.hidden = false;
        });
    }

    document.querySelectorAll("form[data-confirm]").forEach(form => {
        form.addEventListener("submit", event => {
            if (!window.confirm(form.dataset.confirm)) {
                event.preventDefault();
            }
        });
    });
});

document.addEventListener("DOMContentLoaded", () => {
    const pickup = document.getElementById("borrow-pickup");
    const customPickup = document.getElementById("custom-pickup");
    const same = document.getElementById("same-location");
    const returnFields = document.getElementById("return-location-fields");
    const returnLocation = document.getElementById("borrow-return");
    const customReturn = document.getElementById("custom-return");

    if (!pickup || !same || !returnLocation) return;

    const update = () => {
        customPickup.hidden = pickup.value !== "Other";
        customPickup.required = pickup.value === "Other";

        returnFields.hidden = same.checked;
        returnLocation.required = !same.checked;

        customReturn.hidden = returnLocation.value !== "Other";
        customReturn.required =
            !same.checked && returnLocation.value === "Other";
    };

    pickup.addEventListener("change", update);
    same.addEventListener("change", update);
    returnLocation.addEventListener("change", update);

    const start = document.getElementById("borrow-date");
    const end = document.getElementById("return-date");

    const updateDates = () => {
        if (!start.value) return;

        const next = new Date(start.value + "T00:00:00Z");
        next.setUTCDate(next.getUTCDate() + 1);

        end.min = next.toISOString().slice(0, 10);

        if (end.value && end.value < end.min) {
            end.value = "";
        }
    };

    start.addEventListener("change", updateDates);
    updateDates();
    update();
});
