-- =========================================================================
-- Phase 5 Non-Destructive Database Migration
-- Adds Notifications and Library Announcements tables
-- Safe to run on an existing cvsu_library_db database (also auto-applied by SchemaMigrator.php)
-- =========================================================================

USE `cvsu_library_db`;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `student_id` INT NOT NULL,
  `category` ENUM('borrow_confirmation', 'return_confirmation', 'renewal', 'due_reminder', 'overdue_alert', 'announcement', 'general') NOT NULL DEFAULT 'general',
  `title` VARCHAR(180) NOT NULL,
  `message` TEXT NOT NULL,
  `related_ref` VARCHAR(60) DEFAULT NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_notif_student` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `library_announcements` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(180) NOT NULL,
  `body` TEXT NOT NULL,
  `priority` ENUM('info', 'reminder', 'urgent') NOT NULL DEFAULT 'info',
  `posted_by` VARCHAR(120) DEFAULT 'Library Staff',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
