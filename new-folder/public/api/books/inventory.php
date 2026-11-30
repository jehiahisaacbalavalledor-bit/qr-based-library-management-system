<?php
/**
 * Inventory Monitoring Module Endpoint
 * GET  /api/books/inventory.php?status=all|available|borrowed|returned|overdue|damaged|lost&q=...
 * POST /api/books/inventory.php -> Quick update copy condition (available, damaged, lost, room_use)
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/FineEngine.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase3($pdo);

try {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $copyId = isset($input['copy_id']) ? (int) $input['copy_id'] : (int) ($input['id'] ?? 0);
        $newStatus = trim($input['condition_status'] ?? '');
        $notes = trim($input['notes'] ?? '');

        if ($copyId <= 0 || !in_array($newStatus, ['available', 'borrowed', 'damaged', 'lost', 'room_use'], true)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Valid copy_id and condition_status are required.']);
            exit;
        }

        $stmtCopy = $pdo->prepare("
            SELECT bc.*, b.title, b.book_code
            FROM book_copies bc
            JOIN books b ON bc.book_id = b.id
            WHERE bc.id = ?
            LIMIT 1
        ");
        $stmtCopy->execute([$copyId]);
        $copy = $stmtCopy->fetch();
        if (!$copy) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'Book copy not found.']);
            exit;
        }

        $upd = $pdo->prepare("UPDATE book_copies SET condition_status = ?, notes = ? WHERE id = ?");
        $upd->execute([$newStatus, $notes !== '' ? $notes : null, $copyId]);

        try {
            $actor = $_SESSION['employee_id'] ?? 'ADMIN';
            $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES ('INVENTORY_UPDATE', ?, ?, ?)");
            $audit->execute([$actor, $copy['title'], "Copy {$copy['copy_barcode']} marked {$newStatus}" . ($notes !== '' ? " ({$notes})" : '')]);
        } catch (Throwable $auditErr) {}

        echo json_encode([
            'status'  => 'success',
            'message' => "Copy {$copy['copy_barcode']} updated to {$newStatus}."
        ]);
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        http_response_code(405);
        echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
        exit;
    }

    $statusFilter = strtolower(trim($_GET['status'] ?? 'all'));
    $search = trim($_GET['q'] ?? '');
    $today = date('Y-m-d');
    $holidays = FineEngine::getHolidays($pdo);

    // 1. Summary counts across all 6 inventory statuses
    $availableCopies = (int) $pdo->query("SELECT COALESCE(SUM(available_copies), 0) FROM books WHERE status <> 'archived'")->fetchColumn();
    $totalCopies = (int) $pdo->query("SELECT COALESCE(SUM(total_copies), 0) FROM books WHERE status <> 'archived'")->fetchColumn();
    $totalTitles = (int) $pdo->query("SELECT COUNT(*) FROM books WHERE status <> 'archived'")->fetchColumn();
    $archivedTitles = (int) $pdo->query("SELECT COUNT(*) FROM books WHERE status = 'archived'")->fetchColumn();

    $borrowedCount = (int) $pdo->query("
        SELECT COUNT(*)
        FROM borrow_transactions
        WHERE return_status IN ('borrowed', 'overdue')
          AND due_date >= CURDATE()
    ")->fetchColumn();

    $overdueCount = (int) $pdo->query("
        SELECT COUNT(*)
        FROM borrow_transactions
        WHERE return_status IN ('borrowed', 'overdue')
          AND due_date < CURDATE()
    ")->fetchColumn();

    $returnedCount = (int) $pdo->query("
        SELECT COUNT(*)
        FROM borrow_transactions
        WHERE return_status = 'returned'
    ")->fetchColumn();

    $damagedCopies = 0;
    $lostCopies = 0;
    try {
        $damagedCopies = (int) $pdo->query("SELECT COUNT(*) FROM book_copies WHERE condition_status = 'damaged'")->fetchColumn();
        $lostCopies = (int) $pdo->query("SELECT COUNT(*) FROM book_copies WHERE condition_status = 'lost'")->fetchColumn();
    } catch (Throwable $e) {
        // book_copies may not exist on older installs
    }

    $damagedTxns = (int) $pdo->query("SELECT COUNT(*) FROM borrow_transactions WHERE return_status = 'damaged' OR book_condition = 'damaged'")->fetchColumn();
    $lostTxns = (int) $pdo->query("SELECT COUNT(*) FROM borrow_transactions WHERE return_status = 'lost' OR book_condition = 'lost'")->fetchColumn();

    $summary = [
        'total_titles'     => $totalTitles,
        'total_copies'     => $totalCopies,
        'available'        => $availableCopies,
        'borrowed'         => $borrowedCount,
        'returned'         => $returnedCount,
        'overdue'          => $overdueCount,
        'damaged'          => max($damagedCopies, $damagedTxns),
        'lost'             => max($lostCopies, $lostTxns),
        'archived'         => $archivedTitles
    ];

    // 2. Per-book catalog inventory breakdown
    $booksSql = "
        SELECT
            b.id,
            b.book_code,
            b.accession_number,
            b.call_number,
            b.shelf_location,
            b.title,
            b.author,
            b.category,
            b.total_copies,
            b.available_copies,
            b.is_room_use_only,
            b.status,
            (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.book_id = b.id AND bt.return_status IN ('borrowed', 'overdue') AND bt.due_date >= CURDATE()) AS active_borrowed,
            (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.book_id = b.id AND bt.return_status IN ('borrowed', 'overdue') AND bt.due_date < CURDATE()) AS overdue_count,
            (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.book_id = b.id AND bt.return_status = 'returned') AS returned_count,
            (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.book_id = b.id AND (bt.return_status = 'damaged' OR bt.book_condition = 'damaged')) AS damaged_txns,
            (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.book_id = b.id AND (bt.return_status = 'lost' OR bt.book_condition = 'lost')) AS lost_txns
        FROM books b
        WHERE b.status <> 'archived'
        ORDER BY b.title ASC
    ";
    $catalogRows = $pdo->query($booksSql)->fetchAll();

    // Enrich with copy-level damaged/lost counts if book_copies exists
    $copyCountsByBook = [];
    try {
        $ccStmt = $pdo->query("
            SELECT book_id,
                   SUM(condition_status = 'damaged') AS damaged_copies,
                   SUM(condition_status = 'lost') AS lost_copies
            FROM book_copies
            GROUP BY book_id
        ");
        foreach ($ccStmt->fetchAll() as $cc) {
            $copyCountsByBook[(int) $cc['book_id']] = [
                'damaged_copies' => (int) $cc['damaged_copies'],
                'lost_copies'    => (int) $cc['lost_copies']
            ];
        }
    } catch (Throwable $e) {}

    foreach ($catalogRows as &$row) {
        $bid = (int) $row['id'];
        $cInfo = $copyCountsByBook[$bid] ?? ['damaged_copies' => 0, 'lost_copies' => 0];
        $row['damaged_count'] = max($cInfo['damaged_copies'], (int) $row['damaged_txns']);
        $row['lost_count'] = max($cInfo['lost_copies'], (int) $row['lost_txns']);
    }
    unset($row);

    // Filter catalogRows if searching or filtering 'available'
    if ($search !== '') {
        $q = strtolower($search);
        $catalogRows = array_values(array_filter($catalogRows, function ($r) use ($q) {
            return str_contains(strtolower((string) ($r['title'] ?? '')), $q)
                || str_contains(strtolower((string) ($r['author'] ?? '')), $q)
                || str_contains(strtolower((string) ($r['book_code'] ?? '')), $q)
                || str_contains(strtolower((string) ($r['accession_number'] ?? '')), $q)
                || str_contains(strtolower((string) ($r['shelf_location'] ?? '')), $q)
                || str_contains(strtolower((string) ($r['call_number'] ?? '')), $q)
                || str_contains(strtolower((string) ($r['category'] ?? '')), $q);
        }));
    }
    if ($statusFilter === 'available') {
        $catalogRows = array_values(array_filter($catalogRows, fn($r) => (int) $r['available_copies'] > 0));
    }

    // 3. Detailed status records for Borrowed / Overdue / Returned / Damaged / Lost
    $records = [];
    if (in_array($statusFilter, ['borrowed', 'overdue', 'returned', 'damaged', 'lost'], true)) {
        if ($statusFilter === 'borrowed') {
            $where = "bt.return_status IN ('borrowed', 'overdue') AND bt.due_date >= CURDATE()";
        } elseif ($statusFilter === 'overdue') {
            $where = "bt.return_status IN ('borrowed', 'overdue') AND bt.due_date < CURDATE()";
        } elseif ($statusFilter === 'returned') {
            $where = "bt.return_status = 'returned'";
        } elseif ($statusFilter === 'damaged') {
            $where = "(bt.return_status = 'damaged' OR bt.book_condition = 'damaged')";
        } else {
            $where = "(bt.return_status = 'lost' OR bt.book_condition = 'lost')";
        }

        $recStmt = $pdo->query("
            SELECT
                'transaction' AS record_source,
                bt.transaction_code AS ref_code,
                bt.borrow_date,
                bt.due_date,
                bt.actual_return_date,
                bt.return_status,
                bt.book_condition,
                bt.notes,
                s.student_number,
                s.full_name AS student_name,
                b.book_code,
                b.title AS book_title,
                b.call_number,
                b.shelf_location,
                f.fine_amount,
                f.payment_status,
                f.replacement_status
            FROM borrow_transactions bt
            JOIN students s ON bt.student_id = s.id
            JOIN books b ON bt.book_id = b.id
            LEFT JOIN fines f ON f.transaction_id = bt.id
            WHERE {$where}
            ORDER BY bt.updated_at DESC, bt.id DESC
            LIMIT 200
        ");
        $records = $recStmt->fetchAll();

        foreach ($records as &$rec) {
            if ($statusFilter === 'overdue') {
                $calc = FineEngine::calculateOverdueFine($rec['due_date'], $today, $holidays);
                $rec['live_fine_amount'] = $calc['fine_amount'];
                $rec['chargeable_days'] = $calc['overdue_days'];
            }
        }
        unset($rec);

        // Also append damaged / lost physical book copies from book_copies
        if ($statusFilter === 'damaged' || $statusFilter === 'lost') {
            try {
                $copyStmt = $pdo->prepare("
                    SELECT
                        'copy' AS record_source,
                        bc.id AS copy_id,
                        bc.copy_barcode AS ref_code,
                        bc.condition_status AS return_status,
                        bc.condition_status AS book_condition,
                        bc.notes,
                        bc.updated_at AS actual_return_date,
                        b.book_code,
                        b.title AS book_title,
                        b.call_number,
                        b.shelf_location
                    FROM book_copies bc
                    JOIN books b ON bc.book_id = b.id
                    WHERE bc.condition_status = ?
                    ORDER BY bc.updated_at DESC
                ");
                $copyStmt->execute([$statusFilter]);
                foreach ($copyStmt->fetchAll() as $cp) {
                    $cp['student_number'] = '';
                    $cp['student_name'] = 'Physical Copy Record';
                    $cp['borrow_date'] = null;
                    $cp['due_date'] = null;
                    $cp['fine_amount'] = null;
                    $cp['payment_status'] = null;
                    $cp['replacement_status'] = null;
                    $records[] = $cp;
                }
            } catch (Throwable $e) {}
        }

        if ($search !== '') {
            $q = strtolower($search);
            $records = array_values(array_filter($records, function ($r) use ($q) {
                return str_contains(strtolower((string) ($r['ref_code'] ?? '')), $q)
                    || str_contains(strtolower((string) ($r['book_title'] ?? '')), $q)
                    || str_contains(strtolower((string) ($r['book_code'] ?? '')), $q)
                    || str_contains(strtolower((string) ($r['student_name'] ?? '')), $q)
                    || str_contains(strtolower((string) ($r['student_number'] ?? '')), $q)
                    || str_contains(strtolower((string) ($r['shelf_location'] ?? '')), $q);
            }));
        }
    }

    echo json_encode([
        'status'  => 'success',
        'data'    => [
            'summary' => $summary,
            'filter'  => $statusFilter,
            'catalog' => $catalogRows,
            'records' => $records
        ]
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Inventory monitoring error: ' . $e->getMessage()]);
}
?>
