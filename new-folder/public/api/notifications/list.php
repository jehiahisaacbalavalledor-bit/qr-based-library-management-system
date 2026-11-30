<?php
/**
 * Notifications & Announcements Feed Endpoint
 * GET /api/notifications/list.php
 * - Student session: returns personal notifications, unread_count, and active announcements
 * - Admin session: returns recent sent notifications, all announcements, and due/overdue alertable counts
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';

$session = AuthGuard::requireAuth(['admin', 'student']);
SchemaMigrator::ensurePhase5($pdo);

try {
    if ($session['user_type'] === 'student') {
        $studentId = (int) ($session['user_id'] ?? 0);

        $stmtNotifs = $pdo->prepare("
            SELECT id, category, title, message, related_ref, is_read, created_at
            FROM notifications
            WHERE student_id = ?
            ORDER BY id DESC
            LIMIT 50
        ");
        $stmtNotifs->execute([$studentId]);
        $notifications = $stmtNotifs->fetchAll();

        $unreadCount = 0;
        foreach ($notifications as $n) {
            if ((int) $n['is_read'] === 0) {
                $unreadCount++;
            }
        }

        $announcements = $pdo->query("
            SELECT id, title, body, priority, posted_by, created_at
            FROM library_announcements
            WHERE is_active = 1
            ORDER BY id DESC
            LIMIT 15
        ")->fetchAll();

        echo json_encode([
            'status' => 'success',
            'data'   => [
                'unread_count'  => $unreadCount,
                'notifications' => $notifications,
                'announcements' => $announcements
            ]
        ]);
        exit;
    }

    // Admin scope
    $recentNotifs = $pdo->query("
        SELECT n.id, n.category, n.title, n.message, n.related_ref, n.is_read, n.created_at,
               s.student_number, s.full_name AS student_name
        FROM notifications n
        JOIN students s ON n.student_id = s.id
        ORDER BY n.id DESC
        LIMIT 80
    ")->fetchAll();

    $announcements = $pdo->query("
        SELECT id, title, body, priority, posted_by, is_active, created_at
        FROM library_announcements
        ORDER BY id DESC
        LIMIT 30
    ")->fetchAll();

    $dueSoonCount = (int) $pdo->query("
        SELECT COUNT(*)
        FROM borrow_transactions
        WHERE return_status IN ('borrowed', 'overdue')
          AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 1 DAY)
    ")->fetchColumn();

    $overdueCount = (int) $pdo->query("
        SELECT COUNT(*)
        FROM borrow_transactions
        WHERE return_status IN ('borrowed', 'overdue')
          AND due_date < CURDATE()
    ")->fetchColumn();

    echo json_encode([
        'status' => 'success',
        'data'   => [
            'notifications'  => $recentNotifs,
            'announcements'  => $announcements,
            'due_soon_count' => $dueSoonCount,
            'overdue_count'  => $overdueCount
        ]
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Failed to load notifications: ' . $e->getMessage()]);
}
?>
