
const API_URL = "http://localhost:3000/api";

function displayValue(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent =
            value === null || value === undefined || value === ""
                ? "-"
                : String(value);
    }
}

function displayDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleDateString("en-IN");
}

function displayTime(value, fallback) {
    if (!value) return fallback;

    if (typeof value === "string") {
        const match = value.match(/^(\d{2}:\d{2})(:\d{2})?/);

        if (match) {
            return match[0];
        }
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleTimeString("en-IN");
}

async function loadPermitDetails() {
    const message = document.getElementById("message");

    const params = new URLSearchParams(window.location.search);
    const permitId = params.get("id");

    if (!permitId) {
        message.textContent = "Permit ID is missing from the URL.";
        displayValue("permitNumber", "Not available");
        return;
    }

    try {
        const response = await fetch(
            API_URL + "/permits/" + encodeURIComponent(permitId),
            {
                credentials: "include",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        let result;

        try {
            result = await response.json();
        } catch {
            throw new Error("Server returned an invalid response.");
        }

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to load permit details."
            );
        }

        const permit = result.permit || result;

        displayValue("permitNumber", permit.permit_number);
        displayValue("ownerName", permit.owner_name);
        displayValue("phone", permit.phone);
        displayValue("vehicleNumber", permit.vehicle_number);
        displayValue("vehicleType", permit.vehicle_type);

        // Updated field: Department instead of Vehicle Model
        displayValue("department", permit.department);

        displayValue("parkingSlot", permit.parking_slot);
        displayValue("permitDate", displayDate(permit.permit_date));

        displayValue(
            "entryTime",
            displayTime(permit.entry_time, "Not entered")
        );

        displayValue(
            "exitTime",
            displayTime(permit.exit_time, "Not exited")
        );

        displayValue("permitStatus", permit.status);

        message.textContent = "";

    } catch (error) {
        message.textContent =
            error.message || "Something went wrong while loading the permit.";
    }
}

document.addEventListener("DOMContentLoaded", loadPermitDetails);
