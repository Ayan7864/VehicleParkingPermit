
const express = require("express");
const session = require("express-session");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;
const ENTRY_GRACE_MINUTES = 5;

const VALID_VEHICLE_TYPES = [
    "Two Wheeler",
    "Four Wheeler",
    "Commercial Vehicle",
    "Electric Vehicle"
];

const VALID_DEPARTMENTS = [
    "Staff",
    "Computer Application",
    "CS",
    "Civil Engineering",
    "Mechanical Engineering",
    "MBA",
    "BBA",
    "E & C",
    "EEE"
];

// =====================================================
// MIDDLEWARE
// =====================================================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET || "parking-demo-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        maxAge: 30 * 60 * 1000
    }
}));

app.use(express.static(path.join(__dirname, "..")));

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "..", "index.html"));
});

// =====================================================
// COMMON HELPERS
// =====================================================

function sendError(res, message, status = 500) {
    return res.status(status).json({
        success: false,
        message
    });
}

function requireAdmin(req, res, next) {
    if (!req.session || !req.session.isAdmin) {
        return sendError(res, "Admin login required", 401);
    }
    next();
}

function isValidId(id) {
    return /^\d+$/.test(String(id)) &&
        Number.isSafeInteger(Number(id)) &&
        Number(id) > 0;
}

function generatePermitNumber() {
    return "VP-" + Date.now() + "-" +
        crypto.randomBytes(3).toString("hex").toUpperCase();
}

// =====================================================
// DATE NORMALIZATION
// Supports YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY,
// and ISO date-time strings.
// =====================================================

function normalizePermitDate(value) {
    if (value === null || value === undefined) {
        return null;
    }

    const dateString = String(value).trim();

    if (!dateString) {
        return null;
    }

    let year;
    let month;
    let day;
    let match;

    match = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(dateString);

    if (match) {
        year = Number(match[1]);
        month = Number(match[2]);
        day = Number(match[3]);
    } else {
        match = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(dateString);

        if (!match) {
            return null;
        }

        day = Number(match[1]);
        month = Number(match[2]);
        year = Number(match[3]);
    }

    if (
        year < 1000 ||
        year > 9999 ||
        month < 1 ||
        month > 12
    ) {
        return null;
    }

    const leapYear =
        (year % 4 === 0 && year % 100 !== 0) ||
        year % 400 === 0;

    const daysInMonth = [
        31,
        leapYear ? 29 : 28,
        31, 30, 31, 30,
        31, 31, 30, 31, 30, 31
    ];

    if (day < 1 || day > daysInMonth[month - 1]) {
        return null;
    }

    return (
        String(year).padStart(4, "0") + "-" +
        String(month).padStart(2, "0") + "-" +
        String(day).padStart(2, "0")
    );
}

// =====================================================
// TIME AND FIELD VALIDATION
// =====================================================

function normalizeTime(value) {
    return String(value || "").trim();
}

function isValidTime(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(
        normalizeTime(value)
    );
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone) {
    return /^\d{10}$/.test(phone);
}

function isValidVehicleNumber(number) {
    return /^[A-Z0-9 -]{5,20}$/.test(number);
}

// =====================================================
// DATABASE DATE AND TIME
// =====================================================

async function getDatabaseDateTime() {
    const [rows] = await db.query(`
        SELECT
            DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS db_date,
            DATE_FORMAT(CURTIME(), '%H:%i') AS db_time,
            DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS db_datetime
    `);

    if (!rows || rows.length === 0) {
        throw new Error("Unable to get MySQL date and time.");
    }

    return rows[0];
}

// =====================================================
// RELEASE SLOT IF NO ACTIVE PERMIT USES IT
// =====================================================

async function releaseSlotIfUnused(connection, slotNumber) {
    if (!slotNumber) {
        return;
    }

    const [activePermits] = await connection.query(`
        SELECT id
        FROM permits
        WHERE parking_slot = ?
          AND status IN ('Pending', 'Approved')
        LIMIT 1
    `, [slotNumber]);

    if (activePermits.length === 0) {
        await connection.query(`
            UPDATE parking_slots
            SET is_available = 1
            WHERE slot_number = ?
        `, [slotNumber]);
    }
}

// =====================================================
// AUTOMATIC PERMIT EXPIRY
// =====================================================

async function expireOverduePermits() {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [permits] = await connection.query(`
            SELECT
                id,
                permit_number,
                parking_slot
            FROM permits
            WHERE status IN ('Pending', 'Approved')
              AND entry_time IS NULL
              AND scheduled_entry_time IS NOT NULL
              AND DATE_ADD(
                    TIMESTAMP(permit_date, scheduled_entry_time),
                    INTERVAL ${ENTRY_GRACE_MINUTES} MINUTE
                  ) < NOW()
            FOR UPDATE
        `);

        for (const permit of permits) {
            await connection.query(`
                UPDATE permits
                SET status = 'Expired'
                WHERE id = ?
                  AND status IN ('Pending', 'Approved')
                  AND entry_time IS NULL
            `, [permit.id]);

            await releaseSlotIfUnused(
                connection,
                permit.parking_slot
            );

            console.log(
                "Permit expired:",
                permit.permit_number || permit.id
            );
        }

        await connection.commit();
        return permits.length;

    } catch (error) {
        try {
            await connection.rollback();
        } catch (rollbackError) {
            console.error("Expiry rollback error:", rollbackError);
        }

        console.error("Permit expiry error:", error);
        throw error;

    } finally {
        connection.release();
    }
}

// =====================================================
// DATABASE TEST
// =====================================================

app.get("/api/test-db", async (req, res) => {
    try {
        const [rows] = await db.query("SELECT 1 AS test");

        return res.json({
            success: true,
            message: "MySQL connected successfully",
            result: rows[0]
        });

    } catch (error) {
        console.error("Database test error:", error);

        return res.status(500).json({
            success: false,
            message: "Database test failed",
            error: error.message,
            code: error.code || null,
            sqlMessage: error.sqlMessage || null
        });
    }
});

// =====================================================
// DATE TEST
// =====================================================

app.get("/api/test-date", async (req, res) => {
    try {
        const receivedDate = req.query.date;
        const normalizedDate = normalizePermitDate(receivedDate);

        if (!normalizedDate) {
            return res.status(400).json({
                success: false,
                receivedDate: receivedDate || null,
                normalizedDate: null,
                message: "Invalid date. Use YYYY-MM-DD or DD-MM-YYYY."
            });
        }

        const databaseTime = await getDatabaseDateTime();

        return res.json({
            success: true,
            receivedDate,
            normalizedDate,
            currentDatabaseDate: databaseTime.db_date,
            currentDatabaseTime: databaseTime.db_time,
            message: "Date validation successful"
        });

    } catch (error) {
        console.error("Date test error:", error);

        return res.status(500).json({
            success: false,
            message: "Date test failed",
            error: error.message,
            code: error.code || null,
            sqlMessage: error.sqlMessage || null
        });
    }
});

// =====================================================
// PARKING SLOT API
// =====================================================

app.get("/api/slots", async (req, res) => {
    try {
        await expireOverduePermits();

        const [slots] = await db.query(`
            SELECT
                slot_number,
                vehicle_type,
                is_available
            FROM parking_slots
            ORDER BY slot_number
        `);

        const vehicleTypes = [
            ...new Set(slots.map(slot => slot.vehicle_type))
        ];

        const summary = vehicleTypes.map(type => {
            const matching = slots.filter(
                slot => slot.vehicle_type === type
            );

            const available = matching.filter(
                slot => Number(slot.is_available) === 1
            ).length;

            return {
                vehicle_type: type,
                total_slots: matching.length,
                available_slots: available,
                unavailable_slots: matching.length - available
            };
        });

        return res.json({
            success: true,
            slots,
            summary
        });

    } catch (error) {
        console.error("Slots API error:", error);
        return sendError(
            res,
            "Unable to load parking slots: " + error.message
        );
    }
});

// =====================================================
// REGISTER NEW PERMIT
// =====================================================

app.post("/api/permits", async (req, res) => {
    let connection;

    try {
        const {
            owner_name,
            email,
            phone,
            vehicle_number,
            vehicle_type,
            department,
            parking_slot,
            permit_date,
            scheduled_entry_time,
            scheduled_exit_time
        } = req.body;

        if (
            !owner_name ||
            !email ||
            !phone ||
            !vehicle_number ||
            !vehicle_type ||
            !department ||
            !parking_slot ||
            !permit_date ||
            !scheduled_entry_time ||
            !scheduled_exit_time
        ) {
            return sendError(res, "Please fill all required fields", 400);
        }

        const cleanOwnerName = String(owner_name).trim();
        const cleanEmail = String(email).trim().toLowerCase();
        const cleanPhone = String(phone).trim();
        const cleanVehicleNumber = String(vehicle_number)
            .trim()
            .toUpperCase();
        const cleanVehicleType = String(vehicle_type).trim();
        const cleanDepartment = String(department).trim();
        const cleanParkingSlot = String(parking_slot).trim();

        if (cleanOwnerName.length < 2 || cleanOwnerName.length > 100) {
            return sendError(res, "Enter a valid owner name", 400);
        }

        if (!isValidEmail(cleanEmail)) {
            return sendError(res, "Enter a valid email address", 400);
        }

        if (!isValidPhone(cleanPhone)) {
            return sendError(
                res,
                "Phone number must contain exactly 10 digits",
                400
            );
        }

        if (!isValidVehicleNumber(cleanVehicleNumber)) {
            return sendError(res, "Enter a valid vehicle number", 400);
        }

        if (!VALID_VEHICLE_TYPES.includes(cleanVehicleType)) {
            return sendError(res, "Invalid vehicle type", 400);
        }

        if (!VALID_DEPARTMENTS.includes(cleanDepartment)) {
            return sendError(res, "Invalid department", 400);
        }

        const normalizedDate = normalizePermitDate(permit_date);

        if (!normalizedDate) {
            return sendError(
                res,
                "Invalid permit date. Received: " + String(permit_date),
                400
            );
        }

        const entryTime = normalizeTime(scheduled_entry_time);
        const exitTime = normalizeTime(scheduled_exit_time);

        if (!isValidTime(entryTime)) {
            return sendError(res, "Invalid scheduled entry time", 400);
        }

        if (!isValidTime(exitTime)) {
            return sendError(res, "Invalid scheduled exit time", 400);
        }

        if (exitTime <= entryTime) {
            return sendError(
                res,
                "Scheduled exit time must be later than entry time",
                400
            );
        }

        const databaseTime = await getDatabaseDateTime();

        if (normalizedDate < databaseTime.db_date) {
            return sendError(res, "Permit date cannot be in the past", 400);
        }

        if (
            normalizedDate === databaseTime.db_date &&
            entryTime <= databaseTime.db_time
        ) {
            return sendError(
                res,
                "Scheduled entry time must be later than the current time",
                400
            );
        }

        await expireOverduePermits();

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [slots] = await connection.query(`
            SELECT
                slot_number,
                vehicle_type,
                is_available
            FROM parking_slots
            WHERE slot_number = ?
            FOR UPDATE
        `, [cleanParkingSlot]);

        if (slots.length === 0) {
            await connection.rollback();
            return sendError(
                res,
                "Selected parking slot does not exist",
                400
            );
        }

        const selectedSlot = slots[0];

        if (selectedSlot.vehicle_type !== cleanVehicleType) {
            await connection.rollback();
            return sendError(
                res,
                "Selected slot does not match vehicle type",
                400
            );
        }

        if (Number(selectedSlot.is_available) !== 1) {
            await connection.rollback();
            return sendError(
                res,
                "Selected parking slot is not available",
                400
            );
        }

        const [existingPermits] = await connection.query(`
            SELECT id
            FROM permits
            WHERE vehicle_number = ?
              AND status IN ('Pending', 'Approved')
            LIMIT 1
            FOR UPDATE
        `, [cleanVehicleNumber]);

        if (existingPermits.length > 0) {
            await connection.rollback();
            return sendError(
                res,
                "This vehicle already has an active permit",
                400
            );
        }

        await connection.query(`
            UPDATE parking_slots
            SET is_available = 0
            WHERE slot_number = ?
        `, [cleanParkingSlot]);

        const permitNumber = generatePermitNumber();

        const [result] = await connection.query(`
            INSERT INTO permits (
                permit_number,
                owner_name,
                email,
                phone,
                vehicle_number,
                vehicle_type,
                department,
                parking_slot,
                permit_date,
                scheduled_entry_time,
                scheduled_exit_time,
                status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
        `, [
            permitNumber,
            cleanOwnerName,
            cleanEmail,
            cleanPhone,
            cleanVehicleNumber,
            cleanVehicleType,
            cleanDepartment,
            cleanParkingSlot,
            normalizedDate,
            entryTime,
            exitTime
        ]);

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: "Permit registered successfully",
            permitId: result.insertId,
            permit_number: permitNumber
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Registration rollback error:", rollbackError);
            }
        }

        console.error("Permit registration error:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return sendError(res, "Duplicate permit information", 400);
        }

        return res.status(500).json({
            success: false,
            message: error.message || "Unable to register permit",
            code: error.code || null,
            sqlMessage: error.sqlMessage || null
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// =====================================================
// GET ALL PUBLIC PERMITS
// =====================================================

app.get("/api/permits", async (req, res) => {
    try {
        await expireOverduePermits();

        const [permits] = await db.query(`
            SELECT *
            FROM permits
            ORDER BY created_at DESC
        `);

        return res.json({
            success: true,
            permits
        });

    } catch (error) {
        console.error("Get permits error:", error);
        return sendError(res, "Unable to load permits: " + error.message);
    }
});

// =====================================================
// GET SINGLE PERMIT
// =====================================================

app.get("/api/permits/:id", async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            return sendError(res, "Invalid permit ID", 400);
        }

        await expireOverduePermits();

        const [permits] = await db.query(`
            SELECT *
            FROM permits
            WHERE id = ?
        `, [req.params.id]);

        if (permits.length === 0) {
            return sendError(res, "Permit not found", 404);
        }

        return res.json({
            success: true,
            permit: permits[0]
        });

    } catch (error) {
        console.error("Single permit error:", error);
        return sendError(res, "Unable to load permit: " + error.message);
    }
});

// =====================================================
// ADMIN LOGIN
// =====================================================

app.post("/api/admin/login", (req, res) => {
    const { username, password } = req.body;

    const adminUsername = process.env.ADMIN_USERNAME || "admin";
    const adminPassword = process.env.ADMIN_PASSWORD || "Admin@123";

    if (
        username !== adminUsername ||
        password !== adminPassword
    ) {
        return sendError(res, "Invalid username or password", 401);
    }

    req.session.regenerate(error => {
        if (error) {
            console.error("Session error:", error);
            return sendError(res, "Unable to create admin session");
        }

        req.session.isAdmin = true;
        req.session.adminUsername = adminUsername;

        req.session.save(saveError => {
            if (saveError) {
                console.error("Session save error:", saveError);
                return sendError(res, "Unable to save admin session");
            }

            return res.json({
                success: true,
                message: "Admin login successful"
            });
        });
    });
});

// =====================================================
// CHECK ADMIN SESSION
// =====================================================

app.get("/api/admin/check", requireAdmin, (req, res) => {
    return res.json({
        success: true,
        isAdmin: true,
        username: req.session.adminUsername
    });
});

// =====================================================
// GET ADMIN PERMITS AND STATISTICS
// =====================================================

app.get("/api/admin/permits", requireAdmin, async (req, res) => {
    try {
        await expireOverduePermits();

        const [permits] = await db.query(`
            SELECT *
            FROM permits
            ORDER BY created_at DESC
        `);

        const [stats] = await db.query(`
            SELECT
                COUNT(*) AS total,
                COALESCE(SUM(status = 'Pending'), 0) AS pending,
                COALESCE(SUM(status = 'Approved'), 0) AS approved,
                COALESCE(SUM(status = 'Rejected'), 0) AS rejected,
                COALESCE(SUM(status = 'Exited'), 0) AS exited,
                COALESCE(SUM(status = 'Expired'), 0) AS expired
            FROM permits
        `);

        return res.json({
            success: true,
            permits,
            stats: stats[0]
        });

    } catch (error) {
        console.error("Admin permits error:", error);
        return sendError(
            res,
            "Unable to load admin permits: " + error.message
        );
    }
});

// =====================================================
// APPROVE OR REJECT PERMIT
// =====================================================

app.put("/api/permits/:id/status", requireAdmin, async (req, res) => {
    let connection;

    try {
        const permitId = req.params.id;
        const status = String(req.body.status || "").trim();

        if (!isValidId(permitId)) {
            return sendError(res, "Invalid permit ID", 400);
        }

        if (!["Approved", "Rejected"].includes(status)) {
            return sendError(
                res,
                "Status must be Approved or Rejected",
                400
            );
        }

        await expireOverduePermits();

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [permits] = await connection.query(`
            SELECT *
            FROM permits
            WHERE id = ?
            FOR UPDATE
        `, [permitId]);

        if (permits.length === 0) {
            await connection.rollback();
            return sendError(res, "Permit not found", 404);
        }

        const permit = permits[0];

        if (permit.status !== "Pending") {
            await connection.rollback();
            return sendError(
                res,
                "Only Pending permits can be approved or rejected",
                400
            );
        }

        await connection.query(`
            UPDATE permits
            SET status = ?
            WHERE id = ?
        `, [status, permitId]);

        if (status === "Rejected") {
            await releaseSlotIfUnused(connection, permit.parking_slot);
        }

        await connection.commit();

        return res.json({
            success: true,
            message: "Permit " + status.toLowerCase() + " successfully",
            status
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Status rollback error:", rollbackError);
            }
        }

        console.error("Permit status error:", error);
        return sendError(
            res,
            "Unable to update permit status: " + error.message
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// =====================================================
// RECORD VEHICLE ENTRY
// =====================================================

app.post("/api/permits/:id/entry", requireAdmin, async (req, res) => {
    let connection;

    try {
        const permitId = req.params.id;

        if (!isValidId(permitId)) {
            return sendError(res, "Invalid permit ID", 400);
        }

        await expireOverduePermits();

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [permits] = await connection.query(`
            SELECT
                id,
                parking_slot,
                scheduled_entry_time,
                entry_time,
                status,
                (
                    NOW() > DATE_ADD(
                        TIMESTAMP(permit_date, scheduled_entry_time),
                        INTERVAL ${ENTRY_GRACE_MINUTES} MINUTE
                    )
                ) AS deadline_passed
            FROM permits
            WHERE id = ?
            FOR UPDATE
        `, [permitId]);

        if (permits.length === 0) {
            await connection.rollback();
            return sendError(res, "Permit not found", 404);
        }

        const permit = permits[0];

        if (permit.status !== "Approved") {
            await connection.rollback();
            return sendError(
                res,
                "Only Approved permits can record entry",
                400
            );
        }

        if (permit.entry_time !== null) {
            await connection.rollback();
            return sendError(
                res,
                "Vehicle entry has already been recorded",
                400
            );
        }

        if (!permit.scheduled_entry_time) {
            await connection.rollback();
            return sendError(
                res,
                "Scheduled entry time is missing",
                400
            );
        }

        if (Number(permit.deadline_passed) === 1) {
            await connection.query(`
                UPDATE permits
                SET status = 'Expired'
                WHERE id = ?
            `, [permitId]);

            await releaseSlotIfUnused(connection, permit.parking_slot);
            await connection.commit();

            return sendError(
                res,
                "Entry time has expired. Permit marked as Expired.",
                400
            );
        }

        await connection.query(`
            UPDATE permits
            SET entry_time = NOW()
            WHERE id = ?
        `, [permitId]);

        await connection.commit();

        return res.json({
            success: true,
            message: "Vehicle entry recorded successfully"
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Entry rollback error:", rollbackError);
            }
        }

        console.error("Entry error:", error);
        return sendError(
            res,
            "Unable to record vehicle entry: " + error.message
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// =====================================================
// RECORD VEHICLE EXIT
// =====================================================

app.post("/api/permits/:id/exit", requireAdmin, async (req, res) => {
    let connection;

    try {
        const permitId = req.params.id;

        if (!isValidId(permitId)) {
            return sendError(res, "Invalid permit ID", 400);
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [permits] = await connection.query(`
            SELECT *
            FROM permits
            WHERE id = ?
            FOR UPDATE
        `, [permitId]);

        if (permits.length === 0) {
            await connection.rollback();
            return sendError(res, "Permit not found", 404);
        }

        const permit = permits[0];

        if (permit.status !== "Approved") {
            await connection.rollback();
            return sendError(
                res,
                "Only Approved permits can record exit",
                400
            );
        }

        if (!permit.entry_time) {
            await connection.rollback();
            return sendError(
                res,
                "Vehicle entry must be recorded before exit",
                400
            );
        }

        await connection.query(`
            UPDATE permits
            SET
                exit_time = NOW(),
                status = 'Exited'
            WHERE id = ?
        `, [permitId]);

        await releaseSlotIfUnused(connection, permit.parking_slot);
        await connection.commit();

        return res.json({
            success: true,
            message: "Vehicle exit recorded successfully"
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Exit rollback error:", rollbackError);
            }
        }

        console.error("Exit error:", error);
        return sendError(
            res,
            "Unable to record vehicle exit: " + error.message
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// =====================================================
// DELETE PERMIT
// Only Pending and Rejected permits can be deleted.
// =====================================================

app.delete("/api/admin/permits/:id", requireAdmin, async (req, res) => {
    let connection;

    try {
        const permitId = req.params.id;

        if (!isValidId(permitId)) {
            return sendError(res, "Invalid permit ID", 400);
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [permits] = await connection.query(`
            SELECT *
            FROM permits
            WHERE id = ?
            FOR UPDATE
        `, [permitId]);

        if (permits.length === 0) {
            await connection.rollback();
            return sendError(res, "Permit not found", 404);
        }

        const permit = permits[0];

        if (!["Pending", "Rejected"].includes(permit.status)) {
            await connection.rollback();
            return sendError(
                res,
                "Only Pending and Rejected permits can be deleted",
                400
            );
        }

        await connection.query(`
            DELETE FROM permits
            WHERE id = ?
        `, [permitId]);

        await releaseSlotIfUnused(connection, permit.parking_slot);
        await connection.commit();

        return res.json({
            success: true,
            message: "Permit deleted successfully"
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Delete rollback error:", rollbackError);
            }
        }

        console.error("Delete permit error:", error);
        return sendError(
            res,
            "Unable to delete permit: " + error.message
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// =====================================================
// ADMIN LOGOUT
// =====================================================

app.post("/api/admin/logout", (req, res) => {
    if (!req.session) {
        return res.json({
            success: true,
            message: "Logged out successfully"
        });
    }

    req.session.destroy(error => {
        if (error) {
            console.error("Logout error:", error);
            return sendError(res, "Unable to logout");
        }

        res.clearCookie("connect.sid");

        return res.json({
            success: true,
            message: "Logged out successfully"
        });
    });
});

// =====================================================
// API NOT FOUND
// =====================================================

app.use("/api", (req, res) => {
    return res.status(404).json({
        success: false,
        message: "API route not found",
        url: req.originalUrl
    });
});

// =====================================================
// GENERAL ERROR HANDLER
// =====================================================

app.use((error, req, res, next) => {
    console.error("Server error:", error);

    if (res.headersSent) {
        return next(error);
    }

    return res.status(500).json({
        success: false,
        message: "Internal server error",
        error: error.message
    });
});

// =====================================================
// START SERVER
// =====================================================

async function startServer() {
    try {
        await db.testConnection();

        await expireOverduePermits();

        setInterval(async () => {
            try {
                await expireOverduePermits();
            } catch (error) {
                console.error(
                    "Automatic expiry checker error:",
                    error.message
                );
            }
        }, 30000);

        app.listen(PORT, "0.0.0.0", () => {
            console.log("--------------------------------------");
            console.log("Vehicle Parking Permit Server Started");
            console.log("--------------------------------------");
            console.log("Local URL: http://localhost:" + PORT);
            console.log("Port:", PORT);
            console.log("Admin username:", process.env.ADMIN_USERNAME || "admin");
            console.log("MySQL connected successfully");
            console.log("Automatic permit expiry enabled");
            console.log("Entry grace period:", ENTRY_GRACE_MINUTES, "minutes");
            console.log("Date validation enabled");
            console.log("--------------------------------------");
        });

    } catch (error) {
        console.error("Unable to start server:", error);
        process.exit(1);
    }
}

startServer();
