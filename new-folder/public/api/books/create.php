<?php
/**
 * Library Books Catalog - Create Book Endpoint
 * POST /api/books/create.php
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/CvsuFormatHelper.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase3($pdo);
SchemaMigrator::ensureClientFormatsSchema($pdo);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed.']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true) ?: $_POST;

$bookCode      = trim($input['bookCode'] ?? $input['book_code'] ?? '');
$title         = trim($input['title'] ?? '');
$author        = trim($input['author'] ?? '');
$category      = trim($input['category'] ?? 'Computer Science & IT');
$callNo        = trim($input['callNumber'] ?? $input['call_number'] ?? ('QA ' . random_int(100, 999) . ' .CVSU'));
$shelfLocation = trim($input['shelfLocation'] ?? $input['shelf_location'] ?? '');
$publisher     = trim($input['publisher'] ?? '');
$pubYearRaw    = trim((string) ($input['publicationYear'] ?? $input['publication_year'] ?? ''));
$pubYear       = preg_match('/^\d{4}$/', $pubYearRaw) ? (int) $pubYearRaw : null;
$copies        = max(1, (int) ($input['totalCopies'] ?? $input['total_copies'] ?? 1));
$isRoomUseOnly = !empty($input['isRoomUseOnly']) ? 1 : 0;
$rawColType    = $input['collectionType'] ?? $input['collection_type'] ?? ($isRoomUseOnly ? 'reference' : 'circulation');
$collectionType = CvsuFormatHelper::normalizeCollectionType($rawColType);

if (empty($title) || empty($author)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Book title and author are required.']);
    exit;
}

/**
 * Generate a collision-free random Book QR Code (e.g. BK-2026-A7F3C9).
 */
function generateUniqueBookCode(PDO $pdo): string
{
    $year = date('Y');
    $checkStmt = $pdo->prepare("SELECT COUNT(*) FROM books WHERE book_code = ?");
    for ($attempt = 0; $attempt < 10; $attempt++) {
        $randHex = strtoupper(bin2hex(random_bytes(3)));
        $candidate = "BK-{$year}-{$randHex}";
        $checkStmt->execute([$candidate]);
        if ((int) $checkStmt->fetchColumn() === 0) {
            return $candidate;
        }
    }
    return 'BK-' . $year . '-' . strtoupper(bin2hex(random_bytes(4)));
}

/**
 * Generate a collision-free random Accession Number (e.g. ACC-2026-48291).
 */
function generateUniqueAccessionNo(PDO $pdo): string
{
    $year = date('Y');
    $checkStmt = $pdo->prepare("SELECT COUNT(*) FROM books WHERE accession_number = ?");
    for ($attempt = 0; $attempt < 10; $attempt++) {
        $candidate = 'ACC-' . $year . '-' . random_int(10000, 99999);
        $checkStmt->execute([$candidate]);
        if ((int) $checkStmt->fetchColumn() === 0) {
            return $candidate;
        }
    }
    return 'ACC-' . $year . '-' . strtoupper(bin2hex(random_bytes(3)));
}

try {
    if ($bookCode === '') {
        $bookCode = generateUniqueBookCode($pdo);
    }
    $accessionNo = trim($input['accessionNumber'] ?? $input['accession_number'] ?? '') ?: generateUniqueAccessionNo($pdo);
    $isbn = trim($input['isbn'] ?? '') ?: ('978-' . random_int(1000000000, 9999999999));
    $classification = trim($input['classification'] ?? '005.1');
    $marcInput = $input['marcTags'] ?? $input['marc_tags'] ?? null;
    $marcObj = is_array($marcInput) ? $marcInput : [
        '020' => $isbn,
        '082' => $classification,
        '100' => $author,
        '245' => $title,
        '264' => trim(($publisher !== '' ? $publisher : 'CvSU Press') . ($pubYear ? ", {$pubYear}" : '')),
        '650' => $category,
        '852' => $callNo
    ];
    $marcJson = is_string($marcInput) && trim($marcInput) !== '' ? trim($marcInput) : json_encode($marcObj, JSON_UNESCAPED_UNICODE);

    $stmt = $pdo->prepare("
        INSERT INTO books
            (book_code, accession_number, call_number, shelf_location, classification_number, isbn, title, author, category, collection_type, publisher, publication_year, marc_tags, total_copies, available_copies, is_room_use_only, status)
        VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')
    ");
    $stmt->execute([
        $bookCode,
        $accessionNo,
        $callNo,
        $shelfLocation !== '' ? $shelfLocation : null,
        $classification,
        $isbn,
        $title,
        $author,
        $category,
        $collectionType,
        $publisher !== '' ? $publisher : null,
        $pubYear,
        $marcJson,
        $copies,
        $copies,
        $isRoomUseOnly
    ]);

    $newBookId = (int) $pdo->lastInsertId();
    try {
        $copyIns = $pdo->prepare("INSERT IGNORE INTO book_copies (book_id, copy_number, copy_barcode, condition_status) VALUES (?, ?, ?, ?)");
        $copyStatus = $isRoomUseOnly ? 'room_use' : 'available';
        for ($c = 1; $c <= $copies; $c++) {
            $copyIns->execute([$newBookId, $c, "{$bookCode}-C{$c}", $copyStatus]);
        }
    } catch (Exception $copyErr) {
        // Non-blocking if book_copies hasn't been initialized yet
    }

    try {
        $actor = $_SESSION['employee_id'] ?? 'ADMIN';
        $auditStmt = $pdo->prepare("
            INSERT INTO circulation_audit_logs (action_type, student_number, book_title, details)
            VALUES ('BOOK_REGISTER', ?, ?, ?)
        ");
        $auditStmt->execute([$actor, $title, "Registered book QR {$bookCode} | Acc: {$accessionNo} | Copies: {$copies}"]);
    } catch (Exception $auditErr) {
        // Non-blocking audit log
    }

    echo json_encode([
        'status'  => 'success',
        'message' => "Book '{$title}' added to MySQL catalog.",
        'data'    => [
            'id'               => $newBookId,
            'book_code'        => $bookCode,
            'accession_number' => $accessionNo,
            'call_number'      => $callNo,
            'shelf_location'   => $shelfLocation !== '' ? $shelfLocation : null,
            'classification_number' => $classification,
            'isbn'             => $isbn,
            'title'            => $title,
            'author'           => $author,
            'category'         => $category,
            'collection_type'  => $collectionType,
            'publisher'        => $publisher !== '' ? $publisher : null,
            'publication_year' => $pubYear,
            'total_copies'     => $copies,
            'available_copies' => $copies,
            'is_room_use_only' => $isRoomUseOnly
        ]
    ]);
} catch (PDOException $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Could not add book: ' . $e->getMessage()]);
}
?>
