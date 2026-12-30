
document.addEventListener("DOMContentLoaded", function () {

    // ==================================================
    // ELEMENTS
    // ==================================================

    const form = document.getElementById("permitForm");
    const vehicleType = document.getElementById("vehicle_type");
    const parkingSlot = document.getElementById("parking_slot");
    const availability = document.getElementById("availability");
    const message = document.getElementById("message");
    const submitButton = document.getElementById("submitButton");

    const permitDate = document.getElementById("permit_date");
    const entryTime = document.getElementById("scheduled_entry_time");
    const exitTime = document.getElementById("scheduled_exit_time");

    let allSlots = [];

    // ==================================================
    // CHECK REQUIRED ELEMENTS
    // ==================================================

    if (
        !form || !vehicleType || !parkingSlot ||
        !availability || !message || !submitButton ||
        !permitDate || !entryTime || !exitTime
    ) {
        console.error("Registration form elements are missing.");
        return;
    }

    // ==================================================
    // LOCAL DATE
    // ==================================================

    function getLocalDate() {
        const now = new Date();

        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    // ==================================================
    // NORMALIZE DATE
    // Supports YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY
    // ==================================================

    function normalizeDate(value) {

        if (!value) {
            return "";
        }

        const date = String(value).trim();

        let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);

        if (match) {
            return date;
        }

        match = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(date);

        if (match) {
            return `${match[3]}-${match[2]}-${match[1]}`;
        }

        return "";
    }

    // ==================================================
    // VALIDATE DATE
    // ==================================================

    function isValidDate(value) {

        const normalized = normalizeDate(value);

        if (!normalized) {
            return false;
        }

        const parts = normalized.split("-");

        const year = Number(parts[0]);
        const month = Number(parts[1]);
        const day = Number(parts[2]);

        if (
            year < 1000 ||
            year > 9999 ||
            month < 1 ||
            month > 12 ||
            day < 1 ||
            day > 31
        ) {
            return false;
        }

        const date = new Date(Date.UTC(year, month - 1, day));

        return (
            date.getUTCFullYear() === year &&
            date.getUTCMonth() === month - 1 &&
            date.getUTCDate() === day
        );
    }

    // ==================================================
    // TIME VALIDATION
    // ==================================================

    function isValidTime(value) {
        return typeof value === "string" &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    }

    function convertTimeToMinutes(value) {
        const parts = value.split(":");

        return Number(parts[0]) * 60 + Number(parts[1]);
    }

    // ==================================================
    // DISPLAY MESSAGE
    // ==================================================

    function showMessage(text, success = false) {
        message.style.color = success ? "#15803d" : "#b91c1c";
        message.textContent = text;
    }

    // ==================================================
    // CHECK SLOT AVAILABILITY
    // ==================================================

    function isAvailable(slot) {

        const value = slot.is_available;

        return (
            value == 1 ||
            value === true ||
            String(value).trim().toLowerCase() === "true" ||
            String(value).trim().toLowerCase() === "available"
        );
    }

    // ==================================================
    // EXTRACT SLOTS FROM API RESPONSE
    // ==================================================

    function extractSlots(result) {

        if (Array.isArray(result)) {
            return result;
        }

        if (result && Array.isArray(result.slots)) {
            return result.slots;
        }

        if (result && Array.isArray(result.data)) {
            return result.data;
        }

        return [];
    }

    // ==================================================
    // READ API RESPONSE SAFELY
    // ==================================================

    async function readResponse(response) {

        const text = await response.text();

        let result;

        try {
            result = text ? JSON.parse(text) : {};
        } catch (error) {
            throw new Error(
                "Server returned an invalid response. Check server.js."
            );
        }

        if (!response.ok || result.success === false) {
            throw new Error(
                result.message ||
                result.error ||
                `Server error: ${response.status}`
            );
        }

        return result;
    }

    // ==================================================
    // LOAD PARKING SLOTS
    // ==================================================

    async function loadSlots() {

        try {

            availability.textContent = "Loading parking availability...";

            const response = await fetch("/api/slots");

            const result = await readResponse(response);

            allSlots = extractSlots(result);

            updateSlotDropdown();

        } catch (error) {

            console.error("Slot loading error:", error);

            parkingSlot.innerHTML =
                '<option value="">Unable to load slots</option>';

            availability.textContent = error.message;
        }
    }

    // ==================================================
    // UPDATE SLOT DROPDOWN
    // ==================================================

    function updateSlotDropdown() {

        const selectedType = vehicleType.value;

        parkingSlot.innerHTML =
            '<option value="">Select available parking slot</option>';

        if (!selectedType) {

            availability.textContent =
                "Select vehicle type to check parking availability.";

            return;
        }

        const matchingSlots = allSlots.filter(function (slot) {

            return String(slot.vehicle_type).trim().toLowerCase() ===
                selectedType.trim().toLowerCase();

        });

        const freeSlots = matchingSlots.filter(isAvailable);

        const occupiedSlots = matchingSlots.length - freeSlots.length;

        availability.textContent =
            "Total Slots: " + matchingSlots.length +
            " | Available: " + freeSlots.length +
            " | Occupied: " + occupiedSlots;

        if (freeSlots.length === 0) {

            parkingSlot.innerHTML =
                '<option value="">No available slots for this vehicle</option>';

            return;
        }

        freeSlots.forEach(function (slot) {

            const option = document.createElement("option");

            option.value = slot.slot_number;

            option.textContent = slot.slot_number + " - Available";

            parkingSlot.appendChild(option);
        });
    }

    // ==================================================
    // DATE SETUP
    // ==================================================

    permitDate.min = getLocalDate();

    // ==================================================
    // VALIDATE DATE AND TIMES
    // ==================================================

    function validateScheduledTimes() {

        const selectedDate = normalizeDate(permitDate.value);

        const selectedEntry = entryTime.value;
        const selectedExit = exitTime.value;

        if (!selectedDate) {
            return "Please select permit date.";
        }

        if (!isValidDate(selectedDate)) {
            return "Invalid permit date. Please select the date again.";
        }

        if (selectedDate < getLocalDate()) {
            return "Past permit dates are not allowed.";
        }

        if (!selectedEntry || !selectedExit) {
            return "Please select scheduled entry and exit times.";
        }

        if (
            !isValidTime(selectedEntry) ||
            !isValidTime(selectedExit)
        ) {
            return "Please enter valid scheduled times.";
        }

        if (
            convertTimeToMinutes(selectedExit) <=
            convertTimeToMinutes(selectedEntry)
        ) {
            return "Scheduled exit time must be later than scheduled entry time.";
        }

        if (selectedDate === getLocalDate()) {

            const now = new Date();

            const currentMinutes =
                now.getHours() * 60 + now.getMinutes();

            const entryMinutes =
                convertTimeToMinutes(selectedEntry);

            if (entryMinutes <= currentMinutes) {
                return "Scheduled entry time must be in the future.";
            }
        }

        return null;
    }

    // ==================================================
    // DATE CHANGE
    // ==================================================

    permitDate.addEventListener("change", function () {

        const selectedDate = normalizeDate(permitDate.value);

        if (!selectedDate || !isValidDate(selectedDate)) {

            showMessage("Invalid permit date. Please select again.");

            return;
        }

        if (selectedDate < getLocalDate()) {

            showMessage("Past dates are not allowed.");

            permitDate.value = "";

            return;
        }

        message.textContent = "";
    });

    // ==================================================
    // VEHICLE TYPE CHANGE
    // ==================================================

    vehicleType.addEventListener("change", function () {

        updateSlotDropdown();

        message.textContent = "";
    });

    // ==================================================
    // INITIAL LOAD
    // ==================================================

    loadSlots();

    // ==================================================
    // FORM SUBMISSION
    // ==================================================

    form.addEventListener("submit", async function (event) {

        event.preventDefault();

        if (submitButton.disabled) {
            return;
        }

        message.textContent = "";

        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }

        const timeError = validateScheduledTimes();

        if (timeError) {
            showMessage(timeError);
            return;
        }

        const chosenSlot = parkingSlot.value;

        if (!chosenSlot) {
            showMessage("Please select an available parking slot.");
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Registering...";

        try {

            // VERIFY SLOT AVAILABILITY

            const slotResponse = await fetch("/api/slots");

            const slotResult = await readResponse(slotResponse);

            allSlots = extractSlots(slotResult);

            const stillAvailable = allSlots.some(function (slot) {

                return (
                    String(slot.slot_number).trim() ===
                    String(chosenSlot).trim() &&

                    String(slot.vehicle_type).trim().toLowerCase() ===
                    vehicleType.value.trim().toLowerCase() &&

                    isAvailable(slot)
                );

            });

            if (!stillAvailable) {

                showMessage(
                    "Selected slot is no longer available. Please choose another slot."
                );

                updateSlotDropdown();

                return;
            }

            // NORMALIZE PERMIT DATE

            const selectedPermitDate = normalizeDate(permitDate.value);

            console.log("Original permit date:", permitDate.value);
            console.log("Normalized permit date:", selectedPermitDate);

            if (
                !selectedPermitDate ||
                !isValidDate(selectedPermitDate)
            ) {
                throw new Error(
                    "Invalid permit date. Please select the date again."
                );
            }

            // COLLECT FORM DATA

            const permitData = {

                owner_name:
                    document.getElementById("owner_name").value.trim(),

                email:
                    document.getElementById("email").value.trim(),

                phone:
                    document.getElementById("phone").value.trim(),

                vehicle_number:
                    document.getElementById("vehicle_number")
                        .value.trim().toUpperCase(),

                vehicle_type:
                    vehicleType.value,

                department:
                    document.getElementById("department").value,

                parking_slot:
                    chosenSlot,

                permit_date:
                    selectedPermitDate,

                scheduled_entry_time:
                    entryTime.value,

                scheduled_exit_time:
                    exitTime.value
            };

            console.log("Permit registration data:", permitData);

            // SEND DATA TO SERVER

            const response = await fetch("/api/permits", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(permitData)

            });

            const result = await readResponse(response);

            // REGISTRATION SUCCESS

            const permitNumber =
                result.permit_number ||
                (result.permit && result.permit.permit_number) ||
                "Created";

            showMessage(
                "Registration successful! Permit: " +
                permitNumber +
                " | Parking Slot: " +
                chosenSlot,
                true
            );

            // RESET FORM

            form.reset();

            permitDate.min = getLocalDate();

            parkingSlot.innerHTML =
                '<option value="">Select vehicle type first</option>';

            availability.textContent =
                "Select a vehicle type to check parking availability.";

            await loadSlots();

        } catch (error) {

            console.error("Registration error:", error);

            showMessage(error.message || "Unable to register permit.");

        } finally {

            submitButton.disabled = false;

            submitButton.textContent = "Register Parking Permit";
        }

    });

});
