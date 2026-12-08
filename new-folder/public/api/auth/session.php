<?php
/**
 * Current Auth Session Status Endpoint
 * GET /api/auth/session.php
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';

$session = AuthGuard::currentSession();

if (!empty($session['authenticated']) && ($session['user_type'] ?? '') === 'admin' && !empty($session['user_id'])) {
    try {
        require_once __DIR__ . '/../../../backend/config/db.php';
        require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
        require_once __DIR__ . '/../../../backend/helpers/QrTokenHelper.php';
        SchemaMigrator::ensureQrLoginTokens($pdo);
        $stmt = $pdo->prepare("SELECT id, employee_id, full_name, email, role, status, qr_login_token FROM admins WHERE id = ? LIMIT 1");
        $stmt->execute([(int) $session['user_id']]);
        if ($adm = $stmt->fetch()) {
            $session['employee_id'] = $adm['employee_id'];
            $session['full_name'] = $adm['full_name'];
            $session['email'] = $adm['email'];
            $session['role'] = $adm['role'];
            $session['status'] = $adm['status'];
            $session['qrLoginToken'] = QrTokenHelper::ensureRowToken($pdo, 'admins', (int) $adm['id'], $adm['qr_login_token'] ?? null);
        }
    } catch (Throwable $e) {
        // Keep base session payload if DB lookup fails
    }
}

if (!empty($session['authenticated']) && ($session['user_type'] ?? '') === 'student' && !empty($session['user_id'])) {
    try {
        require_once __DIR__ . '/../../../backend/config/db.php';
        require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
        require_once __DIR__ . '/../../../backend/helpers/QrTokenHelper.php';
        SchemaMigrator::ensureQrLoginTokens($pdo);
        $stmt = $pdo->prepare("SELECT id, student_number, full_name, email, mobile_number, course, year_level, campus, qr_login_token FROM students WHERE id = ? LIMIT 1");
        $stmt->execute([(int) $session['user_id']]);
        if ($stu = $stmt->fetch()) {
            $session['student_number'] = $stu['student_number'];
            $session['full_name'] = $stu['full_name'];
            $session['email'] = $stu['email'];
            $session['mobile'] = $stu['mobile_number'];
            $session['course'] = $stu['course'];
            $session['yearLevel'] = $stu['year_level'];
            $session['campus'] = $stu['campus'];
            $session['qrLoginToken'] = QrTokenHelper::ensureRowToken($pdo, 'students', (int) $stu['id'], $stu['qr_login_token'] ?? null);
        }
    } catch (Throwable $e) {
        // Keep base session payload if DB lookup fails
    }
}

echo json_encode([
    'status' => 'success',
    'data'   => $session
]);
