<?php
/**
 * Student Records - Archive / Restore Student Endpoint
 * POST /api/students/archive.php
 * Soft-archives a student record without deleting borrowing history.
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

$input         = json_decode(file_get_contents('php://input'), true) ?: $_POST;
$studentId     = isset($input['id']) ? (int) $input['id'] : 0;
$studentNumber = trim($input['studentNumber'] ?? $input['student_number'] ?? '');
$action        = strtolower(trim($input['action'] ?? 'archive')); // 'archive' | 'restore'

if ($studentId <= 0 && $studentNumber === '') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Student ID or Student Number is required.']);
    exit;
}

if (!in_array($action, ['archive', 'restore'], true)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => "Invalid action '{$action}'. Use 'archive' or 'restore'."]);
    exit;
}

try {
    if ($studentId > 0) {
        $stmtFind = $pdo->prepare("SELECT * FROM students WHERE id = ? LIMIT 1");
        $stmtFind->execute([$studentId]);
    } else {
        $stmtFind = $pdo->prepare("SELECT * FROM students WHERE student_number = ? LIMIT 1");
        $stmtFind->execute([$studentNumber]);
    }
    $student = $stmtFind->fetch();

    if (!$student) {
        http_response_code(404);
        echo json_encode(['status' => 'error', 'message' => 'Student record not found.']);
        exit;
    }

    if ($action === 'archive') {
        $stmtActive = $pdo->prepare("SELECT COUNT(*) FROM borrow_transactions WHERE student_id = ? AND return_status IN ('borrowed', 'overdue')");
        $stmtActive->execute([$student['id']]);
        if ((int) $stmtActive->fetchColumn() > 0) {
            http_response_code(400);
            echo json_encode([
                'status'  => 'error',
                'message' => "Cannot archive '{$student['full_name']}' while they still have active borrowed books."
            ]);
            exit;
        }

        $stmtUpd = $pdo->prepare("UPDATE students SET account_status = 'archived', archived_at = NOW() WHERE id = ?");
        $stmtUpd->execute([$student['id']]);
        $auditAction = 'STUDENT_ARCHIVE';
        $message = "Student '{$student['full_name']}' archived (transaction history preserved).";
    } else {
        $stmtUpd = $pdo->prepare("UPDATE students SET account_status = 'active', archived_at = NULL WHERE id = ?");
        $stmtUpd->execute([$student['id']]);
        $auditAction = 'STUDENT_RESTORE';
        $message = "Student '{$student['full_name']}' restored to active borrowers.";
    }

    try {
        $actor = $_SESSION['employee_id'] ?? 'ADMIN';
        $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES (?, ?, 'Student Account Status', ?)");
        $audit->execute([$auditAction, $student['student_number'], "{$student['full_name']} {$action}d by {$actor}"]);
    } catch (Throwable $auditErr) {
        // Non-blocking audit log
    }

    echo json_encode([
        'status'  => 'success',
        'message' => $message
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Could not update student archive state: ' . $e->getMessage()]);
}
?>
