<?php
/**
 * Send Due-Soon & Overdue Alerts to Borrowers (Admin One-Click Trigger)
 * POST /api/notifications/send_due_alerts.php
 * Scans active loans due today, due tomorrow, or overdue and sends student notifications
 * (deduplicated per loan per day so librarians can safely click multiple times).
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/FineEngine.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/NotificationHelper.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase5($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

try {
    $today = date('Y-m-d');
    $tomorrow = date('Y-m-d', strtotime('+1 day'));
    $holidays = FineEngine::getHolidays($pdo);

    $stmt = $pdo->query("
        SELECT bt.id, bt.transaction_code, bt.student_id, bt.due_date, bt.loan_type,
               s.student_number, s.full_name,
               b.title AS book_title, b.book_code
        FROM borrow_transactions bt
        JOIN students s ON bt.student_id = s.id
        JOIN books b ON bt.book_id = b.id
        WHERE bt.return_status IN ('borrowed', 'overdue')
          AND bt.due_date <= DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        ORDER BY bt.due_date ASC
    ");
    $loans = $stmt->fetchAll();

    $checkDup = $pdo->prepare("
        SELECT COUNT(*)
        FROM notifications
        WHERE student_id = ?
          AND related_ref = ?
          AND category IN ('due_reminder', 'overdue_alert')
          AND DATE(created_at) = CURDATE()
    ");

    $sentDue = 0;
    $sentOverdue = 0;
    $skippedDup = 0;

    foreach ($loans as $loan) {
        $checkDup->execute([(int) $loan['student_id'], $loan['transaction_code']]);
        if ((int) $checkDup->fetchColumn() > 0) {
            $skippedDup++;
            continue;
        }

        if ($loan['due_date'] < $today) {
            $calc = FineEngine::calculateOverdueFine($loan['due_date'], $today, $holidays);
            $fineStr = number_format((float) $calc['fine_amount'], 2);
            NotificationHelper::notifyStudent(
                $pdo,
                (int) $loan['student_id'],
                'overdue_alert',
                "Overdue Book Alert: {$loan['book_title']}",
                "Your borrowed book \"{$loan['book_title']}\" (Ref: {$loan['transaction_code']}) was due on {$loan['due_date']}. Current accrued fine: ₱{$fineStr} ({$calc['overdue_days']} chargeable day(s)). Please return it promptly at the Circulation Desk.",
                $loan['transaction_code']
            );
            $sentOverdue++;
        } else {
            $when = ($loan['due_date'] === $today) ? 'TODAY' : "TOMORROW ({$tomorrow})";
            NotificationHelper::notifyStudent(
                $pdo,
                (int) $loan['student_id'],
                'due_reminder',
                "Due Date Reminder: {$loan['book_title']}",
                "Friendly reminder: \"{$loan['book_title']}\" (Ref: {$loan['transaction_code']}) is due {$when}. Return or renew on time to avoid the ₱20.00/day overdue fine.",
                $loan['transaction_code']
            );
            $sentDue++;
        }
    }

    $totalSent = $sentDue + $sentOverdue;
    if ($totalSent > 0) {
        try {
            $actor = $_SESSION['employee_id'] ?? 'ADMIN';
            $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES ('DUE_ALERTS_SENT', ?, 'Automated Due & Overdue Reminders', ?)");
            $audit->execute([$actor, "Sent {$sentOverdue} overdue alert(s) and {$sentDue} due-soon reminder(s)"]);
        } catch (Throwable $auditErr) {}
    }

    echo json_encode([
        'status'  => 'success',
        'message' => $totalSent > 0
            ? "Sent {$sentOverdue} overdue alert(s) and {$sentDue} due-soon reminder(s)."
            : ($skippedDup > 0
                ? "All {$skippedDup} eligible borrower(s) were already notified today."
                : 'No books are currently overdue or due within 24 hours.'),
        'data'    => [
            'sent_due'     => $sentDue,
            'sent_overdue' => $sentOverdue,
            'skipped_dup'  => $skippedDup
        ]
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Failed to send alerts: ' . $e->getMessage()]);
}
?>
