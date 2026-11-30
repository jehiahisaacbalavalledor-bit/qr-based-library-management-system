<?php
/**
 * Library Notification Helper
 * Sends persistent in-app notifications to students on borrow, return, renewal,
 * due/overdue reminders, and library announcements.
 */
require_once __DIR__ . '/SchemaMigrator.php';

class NotificationHelper
{
    public static function notifyStudent(
        PDO $pdo,
        int $studentId,
        string $category,
        string $title,
        string $message,
        ?string $relatedRef = null
    ): void {
        if ($studentId <= 0) {
            return;
        }
        try {
            SchemaMigrator::ensurePhase5($pdo);
            $stmt = $pdo->prepare("
                INSERT INTO notifications (student_id, category, title, message, related_ref, is_read)
                VALUES (?, ?, ?, ?, ?, 0)
            ");
            $stmt->execute([$studentId, $category, $title, $message, $relatedRef]);
        } catch (Throwable $e) {
            // Non-blocking so core circulation never fails due to notifications
        }
    }
}
?>
