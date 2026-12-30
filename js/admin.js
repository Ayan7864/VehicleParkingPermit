
const API_URL = "/api";

const tableBody = document.getElementById("adminPermitTable");
const messageBox = document.getElementById("message");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");

let permits = [];

// ================= MESSAGE =================

function showMessage(message, error = false) {
    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.style.color = error ? "#dc2626" : "#15803d";
}

// ================= API REQUEST =================

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(
            data.message ||
            data.error ||
            `Request failed (${response.status})`
        );
    }

    return data;
}

// ================= HTML ESCAPE =================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

// ================= DATE FORMAT =================

function formatDate(value) {
    if (!value) return "-";

    if (
        typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}/.test(value)
    ) {
        return escapeHTML(
            value.replace("T", " ").replace(/\.000Z$/, "")
        );
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return escapeHTML(value);
    }

    return escapeHTML(date.toLocaleString());
}

// ================= TIME FORMAT =================

function formatTime(value) {
    if (!value) return "-";

    const text = String(value);

    // MySQL TIME format: HH:MM:SS
    const match = text.match(/^(\d{2}):(\d{2})(?::\d{2})?/);

    if (match) {
        let hours = Number(match[1]);
        const minutes = match[2];

        const period = hours >= 12 ? "PM" : "AM";

        hours = hours % 12 || 12;

        return `${hours}:${minutes} ${period}`;
    }

    return escapeHTML(value);
}

// ================= STATUS FORMAT =================

function getStatusClass(status) {
    return String(status || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "");
}

function renderStatus(status) {
    const safeStatus = escapeHTML(status || "Unknown");
    const statusClass = getStatusClass(status);

    return `
        <span class="status ${statusClass}">
            ${safeStatus}
        </span>
    `;
}

// ================= STATISTICS =================

function updateStatistics() {
    const total = permits.length;

    const countStatus = status =>
        permits.filter(
            p => String(p.status || "").trim().toLowerCase() === status
        ).length;

    const pending = countStatus("pending");
    const approved = countStatus("approved");
    const exited = countStatus("exited");
    const expired = countStatus("expired");

    const totalElement = document.getElementById("totalPermits");
    const pendingElement = document.getElementById("pendingPermits");
    const approvedElement = document.getElementById("approvedPermits");
    const exitedElement = document.getElementById("exitedPermits");
    const expiredElement = document.getElementById("expiredPermits");

    if (totalElement) totalElement.textContent = total;
    if (pendingElement) pendingElement.textContent = pending;
    if (approvedElement) approvedElement.textContent = approved;
    if (exitedElement) exitedElement.textContent = exited;
    if (expiredElement) expiredElement.textContent = expired;
}

// ================= ACTION BUTTON =================

function createActionButton(label, action, id, className = "") {
    return `
        <button
            type="button"
            class="action ${className}"
            data-action="${action}"
            data-id="${escapeHTML(id)}">
            ${label}
        </button>
    `;
}

// ================= PERMIT ACTIONS =================

function getActions(permit) {
    let buttons = "";

    const status = String(permit.status || "")
        .trim()
        .toLowerCase();

    if (status === "pending") {
        buttons += createActionButton(
            "Approve", "approve", permit.id, "approve"
        );

        buttons += createActionButton(
            "Reject", "reject", permit.id, "reject"
        );
    }

    if (status === "approved" && !permit.entry_time) {
        buttons += createActionButton(
            "Entry", "entry", permit.id, "entry"
        );
    }

    if (
        status === "approved" &&
        permit.entry_time &&
        !permit.exit_time
    ) {
        buttons += createActionButton(
            "Exit", "exit", permit.id, "exit"
        );
    }

    buttons += createActionButton(
        "Print", "print", permit.id, "print"
    );

    // Preserve delete button. Backend decides whether deletion is allowed.
    buttons += createActionButton(
        "Delete", "delete", permit.id, "delete"
    );

    return buttons;
}

// ================= RENDER PERMITS =================

function renderPermits() {
    if (!tableBody) return;

    if (!permits.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="15">No permit records found.</td>
            </tr>
        `;

        updateStatistics();
        return;
    }

    tableBody.innerHTML = permits.map(permit => `
        <tr>
            <td>${escapeHTML(permit.permit_number)}</td>

            <td>${escapeHTML(permit.owner_name)}</td>

            <td>${escapeHTML(permit.email)}</td>

            <td>${escapeHTML(permit.phone)}</td>

            <td>${escapeHTML(permit.vehicle_number)}</td>

            <td>${escapeHTML(permit.vehicle_type)}</td>

            <td>${escapeHTML(permit.department)}</td>

            <td>${escapeHTML(permit.parking_slot)}</td>

            <td>${formatDate(permit.permit_date)}</td>

            <td>${formatTime(permit.scheduled_entry_time)}</td>

            <td>${formatTime(permit.scheduled_exit_time)}</td>

            <td>${formatTime(permit.entry_time)}</td>

            <td>${formatTime(permit.exit_time)}</td>

            <td>${renderStatus(permit.status)}</td>

            <td class="action-buttons">
                ${getActions(permit)}
            </td>
        </tr>
    `).join("");

    updateStatistics();
}

// ================= LOAD PERMITS =================

async function loadPermits() {
    try {
        showMessage("Loading permits...");

        const data = await apiRequest(`${API_URL}/admin/permits`);

        permits = Array.isArray(data)
            ? data
            : Array.isArray(data.permits)
                ? data.permits
                : [];

        renderPermits();

        showMessage("Permit records loaded successfully.");

    } catch (error) {
        showMessage(error.message, true);
    }
}

// ================= APPROVE / REJECT =================

async function updatePermitStatus(id, status) {
    try {
        await apiRequest(
            `${API_URL}/permits/${encodeURIComponent(id)}/status`,
            {
                method: "PUT",
                body: JSON.stringify({ status })
            }
        );

        showMessage(`Permit ${status.toLowerCase()} successfully.`);

        await loadPermits();

    } catch (error) {
        showMessage(error.message, true);
    }
}

// ================= ENTRY =================

async function recordEntry(id) {
    try {
        await apiRequest(
            `${API_URL}/permits/${encodeURIComponent(id)}/entry`,
            {
                method: "POST",
                body: JSON.stringify({})
            }
        );

        showMessage("Vehicle entry recorded successfully.");

        await loadPermits();

    } catch (error) {
        showMessage(error.message, true);
        await loadPermits();
    }
}

// ================= EXIT =================

async function recordExit(id) {
    try {
        await apiRequest(
            `${API_URL}/permits/${encodeURIComponent(id)}/exit`,
            {
                method: "POST",
                body: JSON.stringify({})
            }
        );

        showMessage("Vehicle exit recorded successfully.");

        await loadPermits();

    } catch (error) {
        showMessage(error.message, true);
        await loadPermits();
    }
}

// ================= DELETE PERMIT =================

async function deletePermit(id) {
    const permit = permits.find(
        p => String(p.id) === String(id)
    );

    if (!permit) {
        showMessage("Permit record not found.", true);
        return;
    }

    const confirmed = confirm(
        `Are you sure you want to delete permit ${
            permit.permit_number || id
        }?\n\nThis action cannot be undone.`
    );

    if (!confirmed) return;

    try {
        await apiRequest(
            `${API_URL}/admin/permits/${encodeURIComponent(id)}`,
            {
                method: "DELETE"
            }
        );

        showMessage("Permit deleted successfully.");

        await loadPermits();

    } catch (error) {
        showMessage("Delete failed: " + error.message, true);
    }
}

// ================= PRINT PERMIT =================

function printPermit(id) {
    const permit = permits.find(
        p => String(p.id) === String(id)
    );

    if (!permit) {
        showMessage("Permit not found.", true);
        return;
    }

    window.location.href =
        `permit-print.html?id=${encodeURIComponent(id)}`;
}

// ================= TABLE EVENTS =================

if (tableBody) {
    tableBody.addEventListener("click", async function(event) {
        const button = event.target.closest("button[data-action]");

        if (!button) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (!id) {
            showMessage("Permit ID missing.", true);
            return;
        }

        button.disabled = true;

        try {
            switch (action) {
                case "approve":
                    await updatePermitStatus(id, "Approved");
                    break;

                case "reject":
                    await updatePermitStatus(id, "Rejected");
                    break;

                case "entry":
                    await recordEntry(id);
                    break;

                case "exit":
                    await recordExit(id);
                    break;

                case "delete":
                    await deletePermit(id);
                    break;

                case "print":
                    printPermit(id);
                    break;

                default:
                    showMessage("Unknown action.", true);
            }
        } finally {
            button.disabled = false;
        }
    });
}

// ================= REFRESH =================

if (refreshButton) {
    refreshButton.addEventListener("click", loadPermits);
}

// ================= LOGOUT =================

if (logoutButton) {
    logoutButton.addEventListener("click", async function() {
        try {
            await apiRequest(`${API_URL}/admin/logout`, {
                method: "POST",
                body: JSON.stringify({})
            });

            window.location.href = "admin-login.html";

        } catch (error) {
            showMessage(error.message, true);
        }
    });
}

// ================= AUTOMATIC REFRESH =================

// Refresh the dashboard periodically so newly expired permits appear.
setInterval(loadPermits, 30000);

// ================= INITIAL LOAD =================

loadPermits();
