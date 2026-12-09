<?php
/**
 * Library Desk Services & Inside-Reading Logger Endpoint
 * GET  /api/services/logs.php?month=YYYY-MM&service_type=...
 * POST /api/services/logs.php (log service entry / batch count)
 * DELETE /api/services/logs.php?id=...
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/CvsuFormatHelper.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensureClientFormatsSchema($pdo);

$validServiceTypes = [
    'inside_reading_books',
    'inside_reading_special',
    'e_library',
    'periodical_usage',
    'library_referral',
    'school_id_validation',
    'library_card_application',
    'library_login',
];

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    if ($method === 'GET') {
        $month = trim($_GET['month'] ?? date('Y-m'));
        $serviceType = trim($_GET['service_type'] ?? '');
        $limit = min(200, max(10, (int) ($_GET['limit'] ?? 80)));

        $where = [];
        $params = [];
        if (preg_match('/^\d{4}-\d{2}$/', $month)) {
            $where[] = "DATE_FORMAT(l.logged_at, '%Y-%m') = ?";
            $params[] = $month;
        }
        if ($serviceType !== '' && in_array($serviceType, $validServiceTypes, true)) {
            $where[] = "l.service_type = ?";
            $params[] = $serviceType;
        }
        $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

        $stmt = $pdo->prepare("
            SELECT l.*, b.title AS book_title, b.call_number AS book_call_number,
                   COALESCE(a.full_name, 'Library Staff') AS staff_name
            FROM library_service_logs l
            LEFT JOIN books b ON l.book_id = b.id
            LEFT JOIN admins a ON l.logged_by = a.id
            {$whereSql}
            ORDER BY l.logged_at DESC, l.id DESC
            LIMIT {$limit}
        ");
        $stmt->execute($params);
        $logs = $stmt->fetchAll();

        // Monthly breakdown counts across all 8 service types
        $counts = array_fill_keys($validServiceTypes, 0);
        if (preg_match('/^\d{4}-\d{2}$/', $month)) {
            $cStmt = $pdo->prepare("
                SELECT service_type, COUNT(*) AS cnt
                FROM library_service_logs
                WHERE DATE_FORMAT(logged_at, '%Y-%m') = ?
                GROUP BY service_type
            ");
            $cStmt->execute([$month]);
            foreach ($cStmt->fetchAll() as $row) {
                $counts[$row['service_type']] = (int) $row['cnt'];
            }
        }

        echo json_encode([
            'status' => 'success',
            'data'   => $logs,
            'counts' => $counts,
        ]);
        exit;
    }

    if ($method === 'POST') {
        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) {
            $input = $_POST;
        }

        // Allow DELETE action via POST fallback
        if (($input['_method'] ?? '') === 'DELETE' && !empty($input['id'])) {
            $delStmt = $pdo->prepare("DELETE FROM library_service_logs WHERE id = ?");
            $delStmt->execute([(int) $input['id']]);
            echo json_encode(['status' => 'success', 'message' => 'Service log entry removed.']);
            exit;
        }

        $serviceType = trim((string) ($input['serviceType'] ?? $input['service_type'] ?? ''));
        if (!in_array($serviceType, $validServiceTypes, true)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Please choose a valid Library Service type.']);
            exit;
        }

        $borrowerIdNo = trim((string) ($input['borrowerIdNo'] ?? $input['borrower_id_no'] ?? $input['studentNumber'] ?? ''));
        $borrowerName = trim((string) ($input['borrowerName'] ?? $input['borrower_name'] ?? ''));
        $patronType   = CvsuFormatHelper::normalizePatronType($input['patronType'] ?? $input['patron_type'] ?? 'student');
        $rawCourse    = trim((string) ($input['courseCode'] ?? $input['course_code'] ?? $input['course'] ?? ''));
        $bookCode     = trim((string) ($input['bookCode'] ?? $input['book_code'] ?? ''));
        $lccClass     = trim((string) ($input['lccClass'] ?? $input['lcc_class'] ?? ''));
        $collectionType = trim((string) ($input['collectionType'] ?? $input['collection_type'] ?? ''));
        $notes        = trim((string) ($input['notes'] ?? ''));
        $quantity     = max(1, min(50, (int) ($input['quantity'] ?? 1)));

        $loggedAtRaw = trim((string) ($input['loggedAt'] ?? $input['logged_at'] ?? ''));
        $loggedAt = date('Y-m-d H:i:s');
        if ($loggedAtRaw !== '') {
            $normalizedTs = str_replace('T', ' ', $loggedAtRaw);
            $ts = strtotime($normalizedTs);
            if ($ts !== false) {
                $loggedAt = date('Y-m-d H:i:s', $ts);
            }
        }

        $studentId = null;
        if ($borrowerIdNo !== '') {
            $cleanId = preg_replace('/[\s-]/', '', $borrowerIdNo);
            $sStmt = $pdo->prepare("
                SELECT id, student_number, full_name, course, patron_type
                FROM students
                WHERE REPLACE(REPLACE(student_number, '-', ''), ' ', '') = ?
                LIMIT 1
            ");
            $sStmt->execute([$cleanId]);
            if ($stu = $sStmt->fetch()) {
                $studentId = (int) $stu['id'];
                $borrowerIdNo = $stu['student_number'];
                if ($borrowerName === '') {
                    $borrowerName = $stu['full_name'];
                }
                if (empty($input['patronType']) && empty($input['patron_type'])) {
                    $patronType = CvsuFormatHelper::normalizePatronType($stu['patron_type'] ?? 'student');
                }
                if ($rawCourse === '') {
                    $rawCourse = $stu['course'];
                }
            }
        }

        $courseCode = CvsuFormatHelper::resolveCourseOrPatronBucket($rawCourse, $patronType);
        if ($courseCode === '') {
            $courseCode = 'BSIT';
        }

        $bookId = null;
        if ($bookCode !== '') {
            $bStmt = $pdo->prepare("
                SELECT id, book_code, title, call_number, classification_number, category, collection_type, is_room_use_only
                FROM books
                WHERE book_code = ?
                LIMIT 1
            ");
            $bStmt->execute([$bookCode]);
            if ($book = $bStmt->fetch()) {
                $bookId = (int) $book['id'];
                $bookCode = $book['book_code'];
                $resolved = CvsuFormatHelper::resolveBookLccAndCollection($book);
                if ($lccClass === '') {
                    $lccClass = $resolved['lcc'];
                }
                if ($collectionType === '') {
                    $collectionType = $resolved['col'];
                }
            }
        }

        if ($serviceType === 'inside_reading_books') {
            if ($lccClass === '') {
                $lccClass = 'Q';
            }
            if ($collectionType === '') {
                $collectionType = 'R';
            }
        } elseif ($serviceType === 'inside_reading_special') {
            if ($collectionType === '') {
                $collectionType = 'F';
            }
        }

        $staffId = !empty($_SESSION['user_id']) ? (int) $_SESSION['user_id'] : null;

        $insStmt = $pdo->prepare("
            INSERT INTO library_service_logs
                (service_type, student_id, borrower_id_no, borrower_name, patron_type, course_code, book_id, book_code, lcc_class, collection_type, logged_by, notes, logged_at)
            VALUES
                (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");

        for ($i = 0; $i < $quantity; $i++) {
            $insStmt->execute([
                $serviceType,
                $studentId,
                $borrowerIdNo !== '' ? $borrowerIdNo : null,
                $borrowerName !== '' ? $borrowerName : null,
                $patronType,
                $courseCode,
                $bookId,
                $bookCode !== '' ? $bookCode : null,
                $lccClass !== '' ? $lccClass : null,
                $collectionType !== '' ? $collectionType : null,
                $staffId,
                $notes !== '' ? $notes : null,
                $loggedAt,
            ]);
        }

        echo json_encode([
            'status'  => 'success',
            'message' => $quantity > 1
                ? "Logged {$quantity} service entries ({$courseCode})."
                : "Library service logged ({$courseCode}).",
            'count'   => $quantity,
        ]);
        exit;
    }

    if ($method === 'DELETE') {
        $id = (int) ($_GET['id'] ?? 0);
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Log ID is required.']);
            exit;
        }
        $pdo->prepare("DELETE FROM library_service_logs WHERE id = ?")->execute([$id]);
        echo json_encode(['status' => 'success', 'message' => 'Service log entry removed.']);
        exit;
    }

    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Service log error: ' . $e->getMessage()]);
}
