
CREATE DATABASE IF NOT EXISTS parking_permit_db;
USE parking_permit_db;

-- =========================================
-- 1. Add entry_time only if missing
-- =========================================

SET @entry_exists = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'permits'
      AND column_name = 'entry_time'
);

SET @sql = IF(
    @entry_exists = 0,
    'ALTER TABLE permits ADD COLUMN entry_time DATETIME NULL',
    'SELECT ''entry_time already exists'''
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- =========================================
-- 2. Add exit_time only if missing
-- =========================================

SET @exit_exists = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'permits'
      AND column_name = 'exit_time'
);

SET @sql = IF(
    @exit_exists = 0,
    'ALTER TABLE permits ADD COLUMN exit_time DATETIME NULL',
    'SELECT ''exit_time already exists'''
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- =========================================
-- 3. Allow Exited status
-- =========================================

ALTER TABLE permits
MODIFY status ENUM(
    'Pending',
    'Approved',
    'Rejected',
    'Exited'
) NOT NULL DEFAULT 'Pending';


-- =========================================
-- 4. Parking slots table
-- =========================================

CREATE TABLE IF NOT EXISTS parking_slots (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slot_number VARCHAR(20) NOT NULL UNIQUE,
    vehicle_type VARCHAR(50) NOT NULL,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- =========================================
-- 5. Create 10 Two Wheeler slots
-- =========================================

INSERT IGNORE INTO parking_slots
(slot_number, vehicle_type)
VALUES
('TW01','Two Wheeler'),
('TW02','Two Wheeler'),
('TW03','Two Wheeler'),
('TW04','Two Wheeler'),
('TW05','Two Wheeler'),
('TW06','Two Wheeler'),
('TW07','Two Wheeler'),
('TW08','Two Wheeler'),
('TW09','Two Wheeler'),
('TW10','Two Wheeler');


-- =========================================
-- 6. Create 8 Four Wheeler slots
-- =========================================

INSERT IGNORE INTO parking_slots
(slot_number, vehicle_type)
VALUES
('FW01','Four Wheeler'),
('FW02','Four Wheeler'),
('FW03','Four Wheeler'),
('FW04','Four Wheeler'),
('FW05','Four Wheeler'),
('FW06','Four Wheeler'),
('FW07','Four Wheeler'),
('FW08','Four Wheeler');


-- =========================================
-- 7. Create 4 Commercial Vehicle slots
-- =========================================

INSERT IGNORE INTO parking_slots
(slot_number, vehicle_type)
VALUES
('CV01','Commercial Vehicle'),
('CV02','Commercial Vehicle'),
('CV03','Commercial Vehicle'),
('CV04','Commercial Vehicle');


-- =========================================
-- 8. Create 3 Electric Vehicle slots
-- =========================================

INSERT IGNORE INTO parking_slots
(slot_number, vehicle_type)
VALUES
('EV01','Electric Vehicle'),
('EV02','Electric Vehicle'),
('EV03','Electric Vehicle');


-- =========================================
-- 9. Create indexes safely
-- =========================================

SET @idx_vehicle_exists = (
    SELECT COUNT(*)
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'permits'
      AND index_name = 'idx_vehicle_number'
);

SET @sql = IF(
    @idx_vehicle_exists = 0,
    'CREATE INDEX idx_vehicle_number ON permits(vehicle_number)',
    'SELECT ''idx_vehicle_number already exists'''
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


SET @idx_status_exists = (
    SELECT COUNT(*)
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'permits'
      AND index_name = 'idx_permit_status'
);

SET @sql = IF(
    @idx_status_exists = 0,
    'CREATE INDEX idx_permit_status ON permits(status)',
    'SELECT ''idx_permit_status already exists'''
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- =========================================
-- 10. Verify parking capacity
-- =========================================

SELECT
    vehicle_type,
    COUNT(*) AS total_slots,
    SUM(is_available = TRUE) AS available_slots,
    SUM(is_available = FALSE) AS unavailable_slots
FROM parking_slots
GROUP BY vehicle_type;

SELECT * FROM permits ORDER BY id DESC;
SELECT * FROM parking_slots ORDER BY slot_number;
