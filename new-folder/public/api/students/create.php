<?php
/**
 * Student Records - Librarian Register Student Endpoint
 * POST /api/students/create.php
 * Enables librarians to register library users directly from the Admin Console.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/QrTokenHelper.php';
require_once __DIR__ . '/../../../backend/helpers/CvsuFormatHelper.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase3($pdo);
SchemaMigrator::ensureQrLoginTokens($pdo);
SchemaMigrator::ensureClientFormatsSchema($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

$studentNumber = trim($input['studentNumber'] ?? $input['student_number'] ?? '');
$fullName      = trim($input['fullName'] ?? $input['full_name'] ?? '');
$email         = trim($input['email'] ?? '');
$mobileNumber  = trim($input['mobileNumber'] ?? $input['mobile_number'] ?? '');
$course        = trim($input['course'] ?? 'BS Information Technology');
$patronType    = CvsuFormatHelper::normalizePatronType($input['patronType'] ?? $input['patron_type'] ?? (stripos($course, 'grad') !== false ? 'grad_school' : 'student'));
$yearLevel     = trim($input['yearLevel'] ?? $input['year_level'] ?? '1st Year');
$campus        = trim($input['campus'] ?? 'Imus Campus');
$dateOfBirth   = trim($input['dateOfBirth'] ?? $input['date_of_birth'] ?? '2004-01-01');
$password      = (string) ($input['password'] ?? 'Password123!');

if ($studentNumber === '' || $fullName === '' || $email === '' || $mobileNumber === '') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Student number, full name, email, and mobile number are required.']);
    exit;
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Please enter a valid email address.']);
    exit;
}

if (strlen($password) < 8) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Initial password must be at least 8 characters.']);
    exit;
}

if (!in_array($yearLevel, ['1st Year', '2nd Year', '3rd Year', '4th Year'], true)) {
    $yearLevel = '1st Year';
}

if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateOfBirth)) {
    $dateOfBirth = '2004-01-01';
}

try {
    $stmtDup = $pdo->prepare("SELECT id FROM students WHERE student_number = ? OR LOWER(email) = LOWER(?) LIMIT 1");
    $stmtDup->execute([$studentNumber, $email]);
    if ($stmtDup->fetch()) {
        http_response_code(409);
        echo json_encode(['status' => 'error', 'message' => 'A student with that Student Number or Email already exists.']);
        exit;
    }

    $passwordHash = password_hash($password, PASSWORD_BCRYPT);
    $qrLoginToken = QrTokenHelper::generateToken();

    $stmt = $pdo->prepare("
        INSERT INTO students
            (student_number, full_name, email, mobile_number, course, patron_type, year_level, campus, date_of_birth, password_hash, account_status, qr_login_token)
        VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
    ");
    $stmt->execute([
        $studentNumber,
        $fullName,
        $email,
        $mobileNumber,
        $course,
        $patronType,
        $yearLevel,
        $campus,
        $dateOfBirth,
        $passwordHash,
        $qrLoginToken
    ]);

    $newId = (int) $pdo->lastInsertId();

    try {
        $actor = $_SESSION['employee_id'] ?? 'ADMIN';
        $audit = $pdo->prepare("INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details) VALUES ('STUDENT_REGISTER', ?, 'Library User Registration', ?)");
        $audit->execute([$studentNumber, "Registered {$fullName} ({$course}) by {$actor}"]);
    } catch (Throwable $auditErr) {
        // Non-blocking audit log
    }

    echo json_encode([
        'status'  => 'success',
        'message' => "Student '{$fullName}' ({$studentNumber}) registered successfully.",
        'data'    => [
            'id'             => $newId,
            'student_number' => $studentNumber,
            'full_name'      => $fullName,
            'email'          => $email,
            'mobile_number'  => $mobileNumber,
            'course'         => $course,
            'patron_type'    => $patronType,
            'year_level'     => $yearLevel,
            'campus'         => $campus,
            'qr_login_token' => $qrLoginToken,
            'account_status' => 'active'
        ]
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Could not register student: ' . $e->getMessage()]);
}
?>
