<?php
/**
 * Library Announcements Management Endpoint (Admin)
 * POST /api/notifications/announcements.php
 * - action=create: posts announcement & optionally notifies all active students
 * - action=delete: deletes announcement by id
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/NotificationHelper.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase5($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$input  = json_decode(file_get_contents('php://input'), true) ?: $_POST;
$action = strtolower(trim($input['action'] ?? 'create'));

try {
    if ($action === 'delete') {
        $id = isset($input['id']) ? (int) $input['id'] : 0;
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Announcement ID is required.']);
            exit;
        }
        $stmt = $pdo->prepare("DELETE FROM library_announcements WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(['status' => 'success', 'message' => 'Announcement removed.']);
        exit;
    }

    $title     = trim($input['title'] ?? '');
    $body      = trim($input['body'] ?? $input['message'] ?? '');
    $priority  = strtolower(trim($input['priority'] ?? 'info'));
    $broadcast = !empty($input['broadcast']);
    $postedBy  = $_SESSION['full_name'] ?? 'Library Staff';

    if ($title === '' || $body === '') {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Announcement title and message are required.']);
        exit;
    }
    if (!in_array($priority, ['info', 'reminder', 'urgent'], true)) {
        $priority = 'info';
    }

    $stmt = $pdo->prepare("
        INSERT INTO library_announcements (title, body, priority, posted_by, is_active)
        VALUES (?, ?, ?, ?, 1)
    ");
    $stmt->execute([$title, $body, $priority, $postedBy]);
    $annId = (int) $pdo->lastInsertId();

    $sentCount = 0;
    if ($broadcast) {
        $stuStmt = $pdo->query("SELECT id FROM students WHERE account_status = 'active'");
        foreach ($stuStmt->fetchAll(PDO::FETCH_COLUMN) as $stuId) {
            NotificationHelper::notifyStudent(
                $pdo,
                (int) $stuId,
                'announcement',
                "Announcement: {$title}",
                $body,
                "ANN-{$annId}"
            );
            $sentCount++;
        }
    }

    try {
        $actor = $_SESSION['employee_id'] ?? 'ADMIN';
        $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES ('ANNOUNCEMENT_POST', ?, ?, ?)");
        $audit->execute([$actor, $title, "Priority: {$priority}" . ($broadcast ? " | Broadcast to {$sentCount} student(s)" : '')]);
    } catch (Throwable $auditErr) {}

    echo json_encode([
        'status'     => 'success',
        'message'    => $broadcast
            ? "Announcement posted and delivered to {$sentCount} active student(s)."
            : 'Library announcement posted.',
        'sent_count' => $sentCount
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Announcement error: ' . $e->getMessage()]);
}
?>
