
const mysql = require("mysql2/promise");

const pool = mysql.createPool({
    host: "localhost",
    port: 3306,
    user: "root",
    password: "",
    database: "parking_permit_db",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true
});

async function query(sql, params = []) {
    return pool.execute(sql, params);
}

async function testConnection() {
    let connection;

    try {
        connection = await pool.getConnection();
        await connection.ping();
        console.log("MySQL connected successfully!");
        return true;
    } catch (error) {
        console.error("MySQL connection error:", error);
        throw error;
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

async function getConnection() {
    return pool.getConnection();
}

async function closeConnection() {
    await pool.end();
    console.log("MySQL connection pool closed.");
}

module.exports = {
    query,
    testConnection,
    getConnection,
    closeConnection,
    pool
};
