<?php
/**
 * Librarian Account Profile Update Endpoint
 * POST /api/auth/updateProfile.php
 * Allows the signed-in librarian/admin to update their Full Name and Institutional Email.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';

AuthGuard::requireAdmin();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$input    = json_decode(file_get_contents('php://input'), true) ?: $_POST;
$fullName = trim($input['fullName'] ?? $input['full_name'] ?? '');
$email    = trim($input['email'] ?? '');
$userId   = (int) ($_SESSION['user_id'] ?? 0);

if ($userId <= 0) {
    http_response_code(401);
    echo json_encode(['status' => 'error', 'message' => 'Session expired. Please sign in again.']);
    exit;
}

if ($fullName === '' || $email === '') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Full name and email address are required.']);
    exit;
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Please enter a valid email address.']);
    exit;
}

try {
    $stmtDup = $pdo->prepare("SELECT id FROM admins WHERE LOWER(email) = LOWER(?) AND id <> ? LIMIT 1");
    $stmtDup->execute([$email, $userId]);
    if ($stmtDup->fetch()) {
        http_response_code(409);
        echo json_encode(['status' => 'error', 'message' => 'That email address is already used by another staff account.']);
        exit;
    }

    $stmtUpd = $pdo->prepare("UPDATE admins SET full_name = ?, email = ? WHERE id = ?");
    $stmtUpd->execute([$fullName, $email, $userId]);

    $stmtGet = $pdo->prepare("SELECT id, employee_id, full_name, email, role FROM admins WHERE id = ? LIMIT 1");
    $stmtGet->execute([$userId]);
    $updated = $stmtGet->fetch();

    if ($updated) {
        $_SESSION['full_name'] = $updated['full_name'];
        $_SESSION['admin_name'] = $updated['full_name'];
        $_SESSION['admin_email'] = $updated['email'];
    }

    try {
        $empId = $updated['employee_id'] ?? ($_SESSION['employee_id'] ?? 'ADMIN');
        $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES ('PROFILE_UPDATE', ?, 'Librarian Profile Update', ?)");
        $audit->execute([$empId, "Updated profile: {$fullName} ({$email})"]);
    } catch (Throwable $auditErr) {
        // Non-blocking audit log
    }

    echo json_encode([
        'status'  => 'success',
        'message' => 'Profile information updated successfully.',
        'data'    => [
            'id'         => (int) ($updated['id'] ?? $userId),
            'employeeId' => $updated['employee_id'] ?? ($_SESSION['employee_id'] ?? ''),
            'fullName'   => $updated['full_name'] ?? $fullName,
            'email'      => $updated['email'] ?? $email,
            'role'       => $updated['role'] ?? ($_SESSION['role'] ?? 'Head Librarian')
        ]
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Could not update profile: ' . $e->getMessage()]);
}
?>
