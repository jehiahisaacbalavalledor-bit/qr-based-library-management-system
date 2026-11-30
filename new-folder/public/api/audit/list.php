<?php
/**
 * Circulation & Staff Audit Logs Endpoint
 * GET /api/audit/list.php
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';

AuthGuard::requireAdmin();

try {
    $actionType = trim($_GET['action_type'] ?? '');
    $q          = trim($_GET['q'] ?? '');
    $from       = trim($_GET['from'] ?? '');
    $to         = trim($_GET['to'] ?? '');

    $where  = [];
    $params = [];

    if ($actionType !== '') {
        $where[] = "action_type = ?";
        $params[] = $actionType;
    }
    if ($from !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) {
        $where[] = "DATE(created_at) >= ?";
        $params[] = $from;
    }
    if ($to !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) {
        $where[] = "DATE(created_at) <= ?";
        $params[] = $to;
    }
    if ($q !== '') {
        $like = '%' . $q . '%';
        $where[] = "(action_type LIKE ? OR student_number LIKE ? OR book_title LIKE ? OR details LIKE ?)";
        array_push($params, $like, $like, $like, $like);
    }

    $whereSql = !empty($where) ? ('WHERE ' . implode(' AND ', $where)) : '';
    $stmt = $pdo->prepare("
        SELECT id, action_type, student_number, book_title, details, created_at
        FROM circulation_audit_logs
        {$whereSql}
        ORDER BY id DESC
        LIMIT 200
    ");
    $stmt->execute($params);

    echo json_encode([
        'status' => 'success',
        'data'   => $stmt->fetchAll()
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Failed to load audit logs: ' . $e->getMessage()]);
}
?>
