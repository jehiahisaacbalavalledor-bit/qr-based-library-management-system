<?php
/**
 * Self-Service Login QR Pass Regeneration Endpoint
 * POST /api/auth/regenerateQr.php
 * Rotates qr_login_token for the currently authenticated student or admin.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/QrTokenHelper.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$session = AuthGuard::requireAuth(['admin', 'student']);
SchemaMigrator::ensureQrLoginTokens($pdo);

$userId = (int) ($session['user_id'] ?? 0);
$table = ($session['user_type'] ?? '') === 'admin' ? 'admins' : 'students';
if ($userId <= 0) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Invalid session user.']);
    exit;
}

try {
    $newToken = QrTokenHelper::generateToken();
    $stmt = $pdo->prepare("UPDATE {$table} SET qr_login_token = ? WHERE id = ?");
    $stmt->execute([$newToken, $userId]);

    $actorId = ($table === 'admins')
        ? ($session['employee_id'] ?? 'ADMIN')
        : ($session['student_number'] ?? 'STUDENT');

    try {
        $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES (?, ?, ?, ?)")
            ->execute(['QR_PASS_REGEN', $actorId, $session['full_name'] ?? $actorId, 'Generated new Login QR Pass token']);
    } catch (Throwable $auditErr) {
        // Non-blocking
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'New Login QR Pass generated. Previous QR passes will no longer sign in.',
        'data' => [
            'qrLoginToken' => $newToken
        ]
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Failed to regenerate QR Pass: ' . $e->getMessage()]);
}
?>
