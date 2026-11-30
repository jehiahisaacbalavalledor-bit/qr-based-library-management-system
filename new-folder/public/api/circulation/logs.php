<?php
/**
 * Admin Transaction Logs Endpoint (Searchable, Date-Range & Status Filterable)
 * GET /api/circulation/logs.php?q=...&status=all|borrowed|returned|overdue|damaged|lost&from=YYYY-MM-DD&to=YYYY-MM-DD&limit=200
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/FineEngine.php';

AuthGuard::requireAdmin();

try {
    $q      = trim($_GET['q'] ?? '');
    $status = strtolower(trim($_GET['status'] ?? 'all'));
    $from   = trim($_GET['from'] ?? '');
    $to     = trim($_GET['to'] ?? '');
    $limit  = isset($_GET['limit']) ? (int) $_GET['limit'] : 200;
    $limit  = max(1, min(500, $limit));

    $where  = [];
    $params = [];

    if ($status === 'overdue') {
        $where[] = "bt.return_status IN ('borrowed', 'overdue') AND bt.due_date < CURDATE()";
    } elseif ($status === 'borrowed') {
        $where[] = "bt.return_status = 'borrowed' AND bt.due_date >= CURDATE()";
    } elseif (in_array($status, ['returned', 'damaged', 'lost'], true)) {
        $where[] = "bt.return_status = ?";
        $params[] = $status;
    }

    if ($from !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) {
        $where[] = "bt.borrow_date >= ?";
        $params[] = $from;
    }

    if ($to !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) {
        $where[] = "bt.borrow_date <= ?";
        $params[] = $to;
    }

    if ($q !== '') {
        $like = '%' . $q . '%';
        $where[] = "(bt.transaction_code LIKE ? OR s.student_number LIKE ? OR s.full_name LIKE ? OR b.book_code LIKE ? OR b.title LIKE ? OR bt.notes LIKE ? OR COALESCE(a1.full_name, '') LIKE ?)";
        array_push($params, $like, $like, $like, $like, $like, $like, $like);
    }

    $whereSql = !empty($where) ? ('WHERE ' . implode(' AND ', $where)) : '';

    $sql = "
        SELECT
            bt.id,
            bt.transaction_code,
            bt.borrow_date,
            bt.due_date,
            bt.actual_return_date,
            bt.loan_type,
            bt.renewal_count,
            bt.return_status,
            bt.book_condition,
            bt.notes,
            bt.created_at,
            bt.updated_at,
            s.student_number,
            s.full_name AS student_name,
            s.course,
            b.book_code,
            b.title AS book_title,
            b.call_number,
            COALESCE(a1.full_name, 'Library Staff') AS librarian_name,
            COALESCE(a2.full_name, '') AS return_librarian_name,
            COALESCE(f.fine_amount, 0) AS recorded_fine,
            COALESCE(f.payment_status, '') AS payment_status,
            COALESCE(f.replacement_status, 'none') AS replacement_status
        FROM borrow_transactions bt
        JOIN students s ON bt.student_id = s.id
        JOIN books b ON bt.book_id = b.id
        LEFT JOIN admins a1 ON bt.librarian_id = a1.id
        LEFT JOIN admins a2 ON bt.return_librarian_id = a2.id
        LEFT JOIN fines f ON f.transaction_id = bt.id
        {$whereSql}
        ORDER BY bt.updated_at DESC, bt.id DESC
        LIMIT {$limit}
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $today = date('Y-m-d');
    $holidays = FineEngine::getHolidays($pdo);

    foreach ($rows as &$r) {
        $isActive = in_array($r['return_status'], ['borrowed', 'overdue'], true);
        if ($isActive && $r['due_date'] < $today) {
            $r['effective_status'] = 'overdue';
            $calc = FineEngine::calculateOverdueFine($r['due_date'], $today, $holidays);
            $r['effective_fine'] = $calc['fine_amount'];
        } else {
            $r['effective_status'] = $r['return_status'];
            $r['effective_fine'] = (float) $r['recorded_fine'];
        }
    }
    unset($r);

    echo json_encode([
        'status' => 'success',
        'count'  => count($rows),
        'data'   => $rows
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Failed to load transaction logs: ' . $e->getMessage()]);
}
?>
