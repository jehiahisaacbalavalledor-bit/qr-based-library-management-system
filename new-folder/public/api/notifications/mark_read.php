<?php
/**
 * Mark Student Notifications as Read
 * POST /api/notifications/mark_read.php
 * Body: { id: 12 } OR { mark_all: true }
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';

$session = AuthGuard::requireAuth(['student']);
SchemaMigrator::ensurePhase5($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
$studentId = (int) ($session['user_id'] ?? 0);
$markAll = !empty($input['mark_all']) || !empty($input['markAll']);
$notifId = isset($input['id']) ? (int) $input['id'] : 0;

try {
    if ($markAll) {
        $stmt = $pdo->prepare("UPDATE notifications SET is_read = 1 WHERE student_id = ? AND is_read = 0");
        $stmt->execute([$studentId]);
        echo json_encode(['status' => 'success', 'message' => 'All notifications marked as read.']);
        exit;
    }

    if ($notifId <= 0) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Notification id or mark_all is required.']);
        exit;
    }

    $stmt = $pdo->prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND student_id = ?");
    $stmt->execute([$notifId, $studentId]);

    echo json_encode(['status' => 'success', 'message' => 'Notification marked as read.']);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Could not update notification: ' . $e->getMessage()]);
}
?>
