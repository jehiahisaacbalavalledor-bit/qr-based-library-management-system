-- =========================================================================
-- Phase 3 Non-Destructive Database Migration
-- Adds Book Shelf Location and Soft-Archive support for Books & Students
-- Safe to run on an existing cvsu_library_db database (also auto-applied by SchemaMigrator.php)
-- =========================================================================

USE `cvsu_library_db`;

-- 1. Books: add shelf_location, archived_at, and 'archived' status
ALTER TABLE `books`
  ADD COLUMN IF NOT EXISTS `shelf_location` VARCHAR(100) DEFAULT NULL AFTER `call_number`,
  ADD COLUMN IF NOT EXISTS `archived_at` DATETIME DEFAULT NULL AFTER `status`,
  MODIFY COLUMN `status` ENUM('available', 'borrowed', 'reserved', 'maintenance', 'lost', 'archived') NOT NULL DEFAULT 'available';

-- 2. Students: add archived_at and 'archived' account_status
ALTER TABLE `students`
  ADD COLUMN IF NOT EXISTS `archived_at` DATETIME DEFAULT NULL AFTER `account_status`,
  MODIFY COLUMN `account_status` ENUM('active', 'suspended', 'graduated', 'archived') NOT NULL DEFAULT 'active';
