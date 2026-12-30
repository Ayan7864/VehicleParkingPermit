
const API = "/api";

// ================= FETCH JSON =================

async function fetchJSON(url) {
    const response = await fetch(url, {
        credentials: "same-origin"
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        throw new Error("Invalid response received from server.");
    }

    if (!response.ok) {
        throw new Error(
            data.message ||
            data.error ||
            "Unable to load data"
        );
    }

    return data;
}

// ================= DISPLAY MESSAGE =================

function showMessage(message, isError = false) {
    const messageBox = document.getElementById("message");

    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.style.color = isError ? "#dc2626" : "#15803d";
}

// ================= CREATE SAFE ELEMENT =================

function createElement(tag, text, className = "") {
    const element = document.createElement(tag);

    element.textContent = text == null ? "" : String(text);

    if (className) {
        element.className = className;
    }

    return element;
}

// ================= PARKING SLOT SUMMARY =================

function renderSlotSummary(summary) {
    const container = document.getElementById("slotSummary");

    if (!container) return;

    container.replaceChildren();

    if (!Array.isArray(summary) || summary.length === 0) {
        container.appendChild(
            createElement(
                "div",
                "No parking slot information available.",
                "card"
            )
        );

        return;
    }

    summary.forEach(function(item) {
        const card = document.createElement("div");
        card.className = "card";

        const total = Number(item.total_slots || 0);
        const available = Number(item.available_slots || 0);
        const occupied = Number(
            item.unavailable_slots ?? Math.max(0, total - available)
        );

        card.appendChild(
            createElement(
                "h3",
                item.vehicle_type || "Vehicle"
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Total Slots: " + total
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Available: " + available,
                "available"
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Occupied: " + occupied,
                "occupied"
            )
        );

        container.appendChild(card);
    });
}

// ================= FORMAT DATE =================

function formatDate(value) {
    if (!value) return "-";

    const text = String(value);

    // Avoid timezone shifting for MySQL DATE values.
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (match) {
        return `${match[3]}-${match[2]}-${match[1]}`;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return text;
    }

    return date.toLocaleDateString("en-IN");
}

// ================= FORMAT TIME =================

function formatTime(value) {
    if (!value) return "-";

    const text = String(value);

    // MySQL TIME values such as 09:30:00.
    const match = text.match(/^(\d{2}):(\d{2})(?::(\d{2}))?/);

    if (match) {
        let hours = Number(match[1]);
        const minutes = match[2];

        const period = hours >= 12 ? "PM" : "AM";

        hours = hours % 12 || 12;

        return `${hours}:${minutes} ${period}`;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return text;
    }

    return date.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

// ================= STATUS DISPLAY =================

function renderStatus(status) {
    const safeStatus = status || "Unknown";

    const statusClass = String(safeStatus)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "");

    return createElement(
        "span",
        safeStatus,
        "status " + statusClass
    );
}

// ================= RENDER REGISTERED PERMITS =================

function renderPermits(permits) {
    const tableBody = document.getElementById("permitTable");

    if (!tableBody) return;

    tableBody.replaceChildren();

    if (!Array.isArray(permits) || permits.length === 0) {
        const row = document.createElement("tr");

        const cell = createElement(
            "td",
            "No permit records found."
        );

        cell.colSpan = 13;

        row.appendChild(cell);
        tableBody.appendChild(row);

        return;
    }

    permits.forEach(function(permit) {
        const row = document.createElement("tr");

        const values = [
            permit.permit_number,
            permit.owner_name,
            permit.vehicle_number,
            permit.vehicle_type,
            permit.department,
            permit.parking_slot,
            formatDate(permit.permit_date),
            formatTime(permit.scheduled_entry_time),
            formatTime(permit.scheduled_exit_time),
            formatTime(permit.entry_time),
            formatTime(permit.exit_time)
        ];

        values.forEach(function(value) {
            const cell = document.createElement("td");

            cell.textContent =
                value == null || value === ""
                    ? "-"
                    : String(value);

            row.appendChild(cell);
        });

        // Status column
        const statusCell = document.createElement("td");

        statusCell.appendChild(
            renderStatus(permit.status)
        );

        row.appendChild(statusCell);

        // Print column
        const printCell = document.createElement("td");

        const printLink = document.createElement("a");

        printLink.textContent = "Print";

        printLink.href =
            "permit-print.html?id=" +
            encodeURIComponent(permit.id);

        printLink.className = "print-button";

        printCell.appendChild(printLink);

        row.appendChild(printCell);

        tableBody.appendChild(row);
    });
}

// ================= LOAD DASHBOARD DATA =================

async function loadPermitPage() {
    const refreshButton = document.getElementById("refreshButton");

    if (refreshButton) {
        refreshButton.disabled = true;
    }

    showMessage("Loading parking information...");

    try {
        const [slotData, permitData] = await Promise.all([
            fetchJSON(API + "/slots"),
            fetchJSON(API + "/permits")
        ]);

        // Parking availability
        renderSlotSummary(
            Array.isArray(slotData.summary)
                ? slotData.summary
                : []
        );

        // Support different backend response formats
        const permits = Array.isArray(permitData)
            ? permitData
            : Array.isArray(permitData.permits)
                ? permitData.permits
                : Array.isArray(permitData.data)
                    ? permitData.data
                    : [];

        renderPermits(permits);

        showMessage(
            "Parking information updated successfully."
        );

    } catch (error) {
        console.error("Dashboard error:", error);

        showMessage(
            error.message || "Unable to load dashboard.",
            true
        );

    } finally {
        if (refreshButton) {
            refreshButton.disabled = false;
        }
    }
}

// ================= REFRESH FUNCTION =================

window.loadPermitPage = loadPermitPage;

// ================= AUTOMATIC REFRESH =================

let refreshInterval = null;

function startAutomaticRefresh() {
    if (refreshInterval) {
        clearInterval(refreshInterval);
    }

    refreshInterval = setInterval(function() {
        if (!document.hidden) {
            loadPermitPage();
        }
    }, 30000);
}

// ================= INITIAL LOAD =================

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() {
        loadPermitPage();
        startAutomaticRefresh();
    });
} else {
    loadPermitPage();
    startAutomaticRefresh();
}
