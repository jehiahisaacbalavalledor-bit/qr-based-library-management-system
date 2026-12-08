<?php
/**
 * Non-Destructive Runtime Schema Migrator
 * Safely upgrades existing XAMPP MySQL databases without losing records.
 */
class SchemaMigrator
{
    private static bool $baseSchemaChecked = false;
    private static bool $phase3Checked = false;
    private static bool $phase5Checked = false;
    private static bool $qrTokensChecked = false;

    public static function ensureBaseSchema(PDO $pdo): void
    {
        if (self::$baseSchemaChecked) {
            return;
        }
        self::$baseSchemaChecked = true;

        try {
            $hasAdmins = $pdo->query("SHOW TABLES LIKE 'admins'")->fetch();
            if ($hasAdmins) {
                return;
            }

            $schemaPath = __DIR__ . '/../../database/schema.sql';
            if (!is_file($schemaPath)) {
                return;
            }

            $rawSql = (string) file_get_contents($schemaPath);
            $lines = preg_split('/\r?\n/', $rawSql);
            $cleanLines = [];
            foreach ($lines as $line) {
                if (preg_match('/^\s*--/', $line)) {
                    continue;
                }
                $cleanLines[] = $line;
            }
            $statements = preg_split('/;\s*(?:\r?\n|$)/', implode("\n", $cleanLines));
            foreach ($statements as $stmtSql) {
                $stmtSql = trim($stmtSql);
                if ($stmtSql === '') {
                    continue;
                }
                if (preg_match('/^(CREATE\s+DATABASE|USE|DROP\s+TABLE|SET\s+FOREIGN_KEY_CHECKS)\b/i', $stmtSql)) {
                    continue;
                }
                $pdo->exec($stmtSql);
            }

            self::ensurePhase3($pdo);
            self::ensurePhase5($pdo);
            self::ensureQrLoginTokens($pdo);
        } catch (Throwable $e) {
            // Non-fatal fallback if schema bootstrap fails or runs concurrently
        }
    }

    public static function ensureQrLoginTokens(PDO $pdo): void
    {
        if (self::$qrTokensChecked) {
            return;
        }
        self::$qrTokensChecked = true;

        try {
            foreach (['admins' => 'status', 'students' => 'account_status'] as $table => $afterCol) {
                $cols = [];
                $stmt = $pdo->query("SHOW COLUMNS FROM {$table}");
                foreach ($stmt->fetchAll() as $col) {
                    $cols[$col['Field']] = true;
                }
                if (!isset($cols['qr_login_token'])) {
                    $pdo->exec("ALTER TABLE {$table} ADD COLUMN qr_login_token VARCHAR(64) NULL UNIQUE AFTER {$afterCol}");
                }
            }
            require_once __DIR__ . '/QrTokenHelper.php';
            QrTokenHelper::backfillMissingTokens($pdo, 'admins');
            QrTokenHelper::backfillMissingTokens($pdo, 'students');
        } catch (Throwable $e) {
            // Non-fatal fallback
        }
    }

    public static function ensurePhase5(PDO $pdo): void
    {
        if (self::$phase5Checked) {
            return;
        }
        self::$phase5Checked = true;

        try {
            $pdo->exec("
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
                ) ENGINE=InnoDB
            ");
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS `library_announcements` (
                  `id` INT AUTO_INCREMENT PRIMARY KEY,
                  `title` VARCHAR(180) NOT NULL,
                  `body` TEXT NOT NULL,
                  `priority` ENUM('info', 'reminder', 'urgent') NOT NULL DEFAULT 'info',
                  `posted_by` VARCHAR(120) DEFAULT 'Library Staff',
                  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB
            ");
        } catch (Throwable $e) {
            // Non-fatal fallback
        }
    }

    public static function ensurePhase3(PDO $pdo): void
    {
        if (self::$phase3Checked) {
            return;
        }
        self::$phase3Checked = true;

        try {
            // 1. Check books columns
            $bookCols = [];
            $stmt = $pdo->query("SHOW COLUMNS FROM books");
            foreach ($stmt->fetchAll() as $col) {
                $bookCols[$col['Field']] = $col;
            }

            if (!isset($bookCols['shelf_location'])) {
                $pdo->exec("ALTER TABLE books ADD COLUMN shelf_location VARCHAR(100) DEFAULT NULL AFTER call_number");
            }
            if (!isset($bookCols['archived_at'])) {
                $pdo->exec("ALTER TABLE books ADD COLUMN archived_at DATETIME DEFAULT NULL AFTER status");
            }
            if (isset($bookCols['status']) && stripos((string) $bookCols['status']['Type'], "'archived'") === false) {
                $pdo->exec("ALTER TABLE books MODIFY COLUMN status ENUM('available', 'borrowed', 'reserved', 'maintenance', 'lost', 'archived') NOT NULL DEFAULT 'available'");
            }

            // 2. Check students columns
            $stuCols = [];
            $stmtStu = $pdo->query("SHOW COLUMNS FROM students");
            foreach ($stmtStu->fetchAll() as $col) {
                $stuCols[$col['Field']] = $col;
            }

            if (!isset($stuCols['archived_at'])) {
                $pdo->exec("ALTER TABLE students ADD COLUMN archived_at DATETIME DEFAULT NULL AFTER account_status");
            }
            if (isset($stuCols['account_status']) && stripos((string) $stuCols['account_status']['Type'], "'archived'") === false) {
                $pdo->exec("ALTER TABLE students MODIFY COLUMN account_status ENUM('active', 'suspended', 'graduated', 'archived') NOT NULL DEFAULT 'active'");
            }
        } catch (Throwable $e) {
            // Non-fatal if DB user lacks ALTER privileges; schema.sql / migrate_phase3.sql covers manual migration.
        }
    }
}
?>
