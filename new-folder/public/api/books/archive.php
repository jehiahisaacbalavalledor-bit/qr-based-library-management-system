<?php
/**
 * Library Books Catalog - Archive / Restore Book Endpoint
 * POST /api/books/archive.php
 * Soft-archives a book without deleting its historical borrow transactions.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase3($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$input    = json_decode(file_get_contents('php://input'), true) ?: $_POST;
$bookId   = isset($input['id']) ? (int) $input['id'] : 0;
$bookCode = trim($input['bookCode'] ?? $input['book_code'] ?? '');
$action   = strtolower(trim($input['action'] ?? 'archive')); // 'archive' | 'restore'

if ($bookId <= 0 && $bookCode === '') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Book ID or Book Code is required.']);
    exit;
}

if (!in_array($action, ['archive', 'restore'], true)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => "Invalid action '{$action}'. Use 'archive' or 'restore'."]);
    exit;
}

try {
    if ($bookId > 0) {
        $stmtFind = $pdo->prepare("SELECT * FROM books WHERE id = ? LIMIT 1");
        $stmtFind->execute([$bookId]);
    } else {
        $stmtFind = $pdo->prepare("SELECT * FROM books WHERE book_code = ? LIMIT 1");
        $stmtFind->execute([$bookCode]);
    }
    $book = $stmtFind->fetch();

    if (!$book) {
        http_response_code(404);
        echo json_encode(['status' => 'error', 'message' => 'Book not found.']);
        exit;
    }

    if ($action === 'archive') {
        $stmtActive = $pdo->prepare("SELECT COUNT(*) FROM borrow_transactions WHERE book_id = ? AND return_status IN ('borrowed', 'overdue')");
        $stmtActive->execute([$book['id']]);
        if ((int) $stmtActive->fetchColumn() > 0) {
            http_response_code(400);
            echo json_encode([
                'status'  => 'error',
                'message' => "Cannot archive '{$book['title']}' while copies are currently borrowed."
            ]);
            exit;
        }

        $stmtUpd = $pdo->prepare("UPDATE books SET status = 'archived', archived_at = NOW() WHERE id = ?");
        $stmtUpd->execute([$book['id']]);
        $auditAction = 'BOOK_ARCHIVE';
        $message = "Book '{$book['title']}' moved to archive (transaction history preserved).";
    } else {
        $restoredStatus = ((int) $book['available_copies'] > 0) ? 'available' : 'borrowed';
        $stmtUpd = $pdo->prepare("UPDATE books SET status = ?, archived_at = NULL WHERE id = ?");
        $stmtUpd->execute([$restoredStatus, $book['id']]);
        $auditAction = 'BOOK_RESTORE';
        $message = "Book '{$book['title']}' restored to active catalog.";
    }

    try {
        $actor = $_SESSION['employee_id'] ?? 'ADMIN';
        $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES (?, ?, ?, ?)");
        $audit->execute([$auditAction, $actor, $book['title'], "Book QR {$book['book_code']} ({$action}d)"]);
    } catch (Throwable $auditErr) {
        // Non-blocking audit log
    }

    echo json_encode([
        'status'  => 'success',
        'message' => $message
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Could not update archive state: ' . $e->getMessage()]);
}
?>
