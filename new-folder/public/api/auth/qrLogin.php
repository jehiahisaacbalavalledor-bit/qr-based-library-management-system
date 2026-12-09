<?php
/**
 * Unified QR Code Login API Endpoint
 * POST /api/auth/qrLogin.php
 * Verifies a Student or Staff QR Pass token against MySQL and opens the corresponding session.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/CvsuFormatHelper.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

SchemaMigrator::ensureQrLoginTokens($pdo);

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    $input = $_POST;
}

$rawQr = trim((string) ($input['qrPayload'] ?? $input['qrText'] ?? $input['payload'] ?? ''));
$directToken = trim((string) ($input['loginToken'] ?? $input['qrToken'] ?? ''));

$qrType = '';
$claimStudentNo = '';
$claimEmpId = '';
$loginToken = $directToken;

if ($rawQr !== '') {
    $decoded = json_decode($rawQr, true);
    if (is_array($decoded)) {
        $qrType = strtoupper(trim((string) ($decoded['type'] ?? '')));
        $claimStudentNo = trim((string) ($decoded['studentNo'] ?? $decoded['studentNumber'] ?? ''));
        $claimEmpId = trim((string) ($decoded['employeeId'] ?? $decoded['employee_id'] ?? ''));
        if ($loginToken === '') {
            $loginToken = trim((string) ($decoded['loginToken'] ?? $decoded['qrToken'] ?? $decoded['token'] ?? ''));
        }
    } elseif (preg_match('/^CVSU_(STAFF|STUDENT)_QR:([^|]+)\|([a-f0-9]{16,64})$/i', $rawQr, $m)) {
        $qrType = strtoupper($m[1]) === 'STAFF' ? 'CVSU_STAFF_QR' : 'CVSU_STUDENT_QR';
        if ($qrType === 'CVSU_STAFF_QR') {
            $claimEmpId = trim($m[2]);
        } else {
            $claimStudentNo = trim($m[2]);
        }
        $loginToken = trim($m[3]);
    } elseif (preg_match('/^[a-f0-9]{24,64}$/i', $rawQr)) {
        $loginToken = $rawQr;
    }
}

if ($qrType === 'CVSU_BOOK_QR' || (isset($decoded) && is_array($decoded) && !empty($decoded['bookCode']) && empty($decoded['studentNo']) && empty($decoded['employeeId']))) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'That is a Book QR Label. Scan your Student or Staff QR Pass to sign in.']);
    exit;
}

if ($qrType === 'CVSU_BORROW') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'That is a Book Borrowing Slip. Scan your Student or Staff QR Pass to sign in.']);
    exit;
}

if ($loginToken === '') {
    http_response_code(401);
    echo json_encode([
        'status' => 'error',
        'message' => 'This QR code does not contain a valid login token. Please download your latest QR Pass first.'
    ]);
    exit;
}

function normalizeQrId(string $value): string
{
    return strtolower(preg_replace('/[\s-]/', '', trim($value)));
}

function recordQrLoginAudit(PDO $pdo, string $action, string $actorId, string $name, string $details): void
{
    try {
        $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES (?, ?, ?, ?)")
            ->execute([$action, $actorId, $name, $details]);
    } catch (Throwable $e) {
        // Non-blocking audit log
    }
}

try {
    // 1. Check Staff / Admin accounts
    $stmtAdmin = $pdo->prepare("SELECT * FROM admins WHERE qr_login_token = ? LIMIT 1");
    $stmtAdmin->execute([$loginToken]);
    $admin = $stmtAdmin->fetch();

    if ($admin) {
        if ($claimEmpId !== '' && normalizeQrId($claimEmpId) !== normalizeQrId((string) $admin['employee_id'])) {
            http_response_code(401);
            echo json_encode(['status' => 'error', 'message' => 'Invalid Staff QR Pass credentials.']);
            exit;
        }
        if (isset($admin['status']) && $admin['status'] !== 'active') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'message' => 'Your staff account is currently inactive. Please contact the Head Librarian.'
            ]);
            exit;
        }

        AuthGuard::setAdminSession($admin);
        $_SESSION['admin_id'] = $admin['id'];
        $_SESSION['employee_id'] = $admin['employee_id'];
        $_SESSION['admin_name'] = $admin['full_name'];
        $_SESSION['admin_role'] = $admin['role'];
        $_SESSION['admin_email'] = $admin['email'];

        recordQrLoginAudit($pdo, 'ADMIN_QR_LOGIN', $admin['employee_id'], 'Staff QR Pass Login', 'Logged in via QR as ' . $admin['role']);

        echo json_encode([
            'status' => 'success',
            'userType' => 'admin',
            'message' => 'Staff QR authentication successful!',
            'data' => [
                'id' => $admin['id'],
                'employeeId' => $admin['employee_id'],
                'fullName' => $admin['full_name'],
                'email' => $admin['email'],
                'role' => $admin['role'],
                'qrLoginToken' => $admin['qr_login_token'],
                'campus' => 'Imus Campus'
            ]
        ]);
        exit;
    }

    // 2. Check Student accounts
    $stmtStu = $pdo->prepare("SELECT * FROM students WHERE qr_login_token = ? LIMIT 1");
    $stmtStu->execute([$loginToken]);
    $student = $stmtStu->fetch();

    if ($student) {
        if ($claimStudentNo !== '' && normalizeQrId($claimStudentNo) !== normalizeQrId((string) $student['student_number'])) {
            http_response_code(401);
            echo json_encode(['status' => 'error', 'message' => 'Invalid Student QR Pass credentials.']);
            exit;
        }
        if (isset($student['account_status']) && $student['account_status'] !== 'active') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'message' => "Your student account is currently {$student['account_status']}. Please contact the Library Desk."
            ]);
            exit;
        }

        AuthGuard::setStudentSession($student);
        $_SESSION['student_id'] = $student['id'];
        $_SESSION['student_number'] = $student['student_number'];
        $_SESSION['full_name'] = $student['full_name'];

        recordQrLoginAudit($pdo, 'STUDENT_QR_LOGIN', $student['student_number'], $student['full_name'], 'Signed in via Student QR Pass');

        // Record student QR login event for Library Log-In Monthly Report
        try {
            SchemaMigrator::ensureClientFormatsSchema($pdo);
            $pType = CvsuFormatHelper::normalizePatronType($student['patron_type'] ?? 'student');
            $cBucket = CvsuFormatHelper::resolveCourseOrPatronBucket($student['course'] ?? '', $pType) ?: 'BSIT';
            $pdo->prepare("
                INSERT INTO library_service_logs (service_type, student_id, borrower_id_no, borrower_name, patron_type, course_code, notes)
                VALUES ('library_login', ?, ?, ?, ?, ?, 'QR Pass Sign-In')
            ")->execute([(int) $student['id'], $student['student_number'], $student['full_name'], $pType, $cBucket]);
        } catch (Throwable $logEx) {
            // Non-blocking
        }

        echo json_encode([
            'status' => 'success',
            'userType' => 'student',
            'message' => 'Student QR authentication successful!',
            'data' => [
                'id' => $student['id'],
                'studentNumber' => $student['student_number'],
                'fullName' => $student['full_name'],
                'email' => $student['email'],
                'mobile' => $student['mobile_number'] ?? '',
                'course' => $student['course'] ?? 'BS Information Technology',
                'yearLevel' => $student['year_level'] ?? '1st Year',
                'qrLoginToken' => $student['qr_login_token'],
                'campus' => $student['campus'] ?? 'Imus Campus'
            ]
        ]);
        exit;
    }

    http_response_code(401);
    echo json_encode([
        'status' => 'error',
        'message' => 'Unrecognized QR Pass. QR Passes have no expiration—verify you are scanning a pass issued on this portal or sign in with ID and password.'
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'QR login failed: ' . $e->getMessage()]);
}
?>
