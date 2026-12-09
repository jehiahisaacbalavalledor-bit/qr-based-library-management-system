<?php
/**
 * Library Reports Generator Endpoint
 * GET /api/reports/generate.php?type=daily_borrowing|daily_return|monthly_transactions|overdue_books|book_inventory|student_borrowing
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/config/db.php';
require_once __DIR__ . '/../../../backend/helpers/FineEngine.php';
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';
require_once __DIR__ . '/../../../backend/helpers/SchemaMigrator.php';
require_once __DIR__ . '/../../../backend/helpers/CvsuReportBuilder.php';

AuthGuard::requireAdmin();
SchemaMigrator::ensurePhase3($pdo);
SchemaMigrator::ensureClientFormatsSchema($pdo);

$type      = trim($_GET['type'] ?? 'daily_borrowing');
$breakdown = strtolower(trim($_GET['breakdown'] ?? 'summary'));
$date      = trim($_GET['date'] ?? date('Y-m-d'));
$month     = trim($_GET['month'] ?? date('Y-m'));
$yearRaw   = (int) ($_GET['year'] ?? date('Y'));
$year      = ($yearRaw >= 2020 && $yearRaw <= 2099) ? $yearRaw : (int) date('Y');
$from      = trim($_GET['from'] ?? date('Y-m-01'));
$to        = trim($_GET['to'] ?? date('Y-m-d'));
$student   = trim($_GET['student'] ?? '');

if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
    $date = date('Y-m-d');
}
if (!preg_match('/^\d{4}-\d{2}$/', $month)) {
    $month = date('Y-m');
}
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) {
    $from = date('Y-m-01');
}
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) {
    $to = date('Y-m-d');
}

try {
    if (CvsuReportBuilder::supports($type)) {
        $built = CvsuReportBuilder::build($pdo, $type, $breakdown, $month, $year);
        echo json_encode([
            'status'   => 'success',
            'title'    => $built['title'],
            'subtitle' => $built['subtitle'],
            'columns'  => $built['columns'],
            'rows'     => $built['rows'],
            'sheet'    => $built['sheet'],
        ]);
        exit;
    }

    $holidays = FineEngine::getHolidays($pdo);
    $columns = [];
    $rows = [];
    $title = '';
    $subtitle = '';

    switch ($type) {
        case 'daily_borrowing':
            $title = 'Daily Borrowing Report';
            $subtitle = "Date: {$date}";
            $columns = ['Transaction Code', 'Student No.', 'Student Name', 'Book Code', 'Book Title', 'Loan Type', 'Borrow Date', 'Due Date', 'Librarian In Charge', 'Status'];
            $stmt = $pdo->prepare("
                SELECT bt.transaction_code, s.student_number, s.full_name, b.book_code, b.title,
                       bt.loan_type, bt.borrow_date, bt.due_date, bt.return_status,
                       COALESCE(a1.full_name, 'Library Staff') AS librarian_name
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                LEFT JOIN admins a1 ON bt.librarian_id = a1.id
                WHERE bt.borrow_date = ?
                ORDER BY bt.id DESC
            ");
            $stmt->execute([$date]);
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['transaction_code'], $r['student_number'], $r['full_name'],
                    $r['book_code'], $r['title'], $r['loan_type'],
                    $r['borrow_date'], $r['due_date'], $r['librarian_name'], strtoupper($r['return_status'])
                ];
            }
            break;

        case 'daily_return':
            $title = 'Daily Return Report';
            $subtitle = "Return Date: {$date}";
            $columns = ['Transaction Code', 'Student No.', 'Student Name', 'Book Title', 'Borrow Date', 'Due Date', 'Actual Return', 'Condition', 'Receiving Staff', 'Status'];
            $stmt = $pdo->prepare("
                SELECT bt.transaction_code, s.student_number, s.full_name, b.title,
                       bt.borrow_date, bt.due_date, bt.actual_return_date, bt.book_condition, bt.return_status,
                       COALESCE(a2.full_name, COALESCE(a1.full_name, 'Library Staff')) AS return_librarian
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                LEFT JOIN admins a1 ON bt.librarian_id = a1.id
                LEFT JOIN admins a2 ON bt.return_librarian_id = a2.id
                WHERE bt.actual_return_date = ?
                ORDER BY bt.id DESC
            ");
            $stmt->execute([$date]);
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['transaction_code'], $r['student_number'], $r['full_name'],
                    $r['title'], $r['borrow_date'], $r['due_date'],
                    $r['actual_return_date'], strtoupper($r['book_condition']), $r['return_librarian'], strtoupper($r['return_status'])
                ];
            }
            break;

        case 'monthly_transactions':
            $title = 'Monthly Transaction Report';
            $subtitle = "Month: {$month}";
            $columns = ['Transaction Code', 'Student No.', 'Student Name', 'Book Title', 'Borrow Date', 'Due Date', 'Return Date', 'Librarian In Charge', 'Renewals', 'Status'];
            $stmt = $pdo->prepare("
                SELECT bt.transaction_code, s.student_number, s.full_name, b.title,
                       bt.borrow_date, bt.due_date, bt.actual_return_date, bt.renewal_count, bt.return_status,
                       COALESCE(a1.full_name, 'Library Staff') AS librarian_name
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                LEFT JOIN admins a1 ON bt.librarian_id = a1.id
                WHERE DATE_FORMAT(bt.borrow_date, '%Y-%m') = ?
                ORDER BY bt.borrow_date DESC, bt.id DESC
            ");
            $stmt->execute([$month]);
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['transaction_code'], $r['student_number'], $r['full_name'],
                    $r['title'], $r['borrow_date'], $r['due_date'],
                    $r['actual_return_date'] ?: '—', $r['librarian_name'], (int) ($r['renewal_count'] ?? 0), strtoupper($r['return_status'])
                ];
            }
            break;

        case 'overdue_books':
            $title = 'Overdue Books & Accrued Fines Report';
            $subtitle = "As of: {$date} (₱20.00/day excluding Fri–Sun & Holidays)";
            $columns = ['Transaction Code', 'Student No.', 'Student Name', 'Book Title', 'Due Date', 'Chargeable Days', 'Skipped Days', 'Accrued Fine (PHP)'];
            $stmt = $pdo->prepare("
                SELECT bt.transaction_code, s.student_number, s.full_name, b.title, bt.due_date
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                WHERE bt.return_status IN ('borrowed', 'overdue') AND bt.due_date < ?
                ORDER BY bt.due_date ASC
            ");
            $stmt->execute([$date]);
            foreach ($stmt->fetchAll() as $r) {
                $calc = FineEngine::calculateOverdueFine($r['due_date'], $date, $holidays);
                $rows[] = [
                    $r['transaction_code'], $r['student_number'], $r['full_name'],
                    $r['title'], $r['due_date'], $calc['overdue_days'],
                    $calc['skipped_days'], number_format((float) $calc['fine_amount'], 2)
                ];
            }
            break;

        case 'book_inventory':
            $title = 'Book Inventory Report';
            $subtitle = "Generated on: " . date('Y-m-d H:i');
            $columns = ['Book Code', 'Accession No.', 'Classification', 'ISBN', 'Title', 'Author', 'Publisher', 'Year', 'Category', 'Call No.', 'Shelf Location', 'Available', 'Total', 'Room Use', 'Status'];
            $stmt = $pdo->query("SELECT * FROM books ORDER BY id ASC");
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['book_code'], $r['accession_number'] ?: 'N/A', $r['classification_number'] ?: '—',
                    $r['isbn'] ?: 'N/A', $r['title'], $r['author'],
                    $r['publisher'] ?: 'N/A', $r['publication_year'] ?: '—',
                    $r['category'], $r['call_number'], $r['shelf_location'] ?: '—',
                    (int) $r['available_copies'], (int) $r['total_copies'],
                    !empty($r['is_room_use_only']) ? 'YES' : 'NO',
                    strtoupper((string) ($r['status'] ?? 'available'))
                ];
            }
            break;

        case 'date_range_transactions':
            $title = 'Date-Range Borrowing & Return Summary';
            $subtitle = "Range: {$from} to {$to}";
            $columns = ['Transaction Code', 'Student No.', 'Student Name', 'Book Code', 'Book Title', 'Borrow Date', 'Due Date', 'Return Date', 'Condition', 'Fine (PHP)', 'Librarian', 'Status'];
            $stmt = $pdo->prepare("
                SELECT bt.transaction_code, s.student_number, s.full_name, b.book_code, b.title,
                       bt.borrow_date, bt.due_date, bt.actual_return_date, bt.book_condition, bt.return_status,
                       COALESCE(a1.full_name, 'Library Staff') AS librarian_name,
                       COALESCE(f.fine_amount, 0) AS fine_amount
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                LEFT JOIN admins a1 ON bt.librarian_id = a1.id
                LEFT JOIN fines f ON f.transaction_id = bt.id
                WHERE bt.borrow_date BETWEEN ? AND ?
                ORDER BY bt.borrow_date DESC, bt.id DESC
            ");
            $stmt->execute([$from, $to]);
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['transaction_code'], $r['student_number'], $r['full_name'],
                    $r['book_code'], $r['title'], $r['borrow_date'], $r['due_date'],
                    $r['actual_return_date'] ?: '—', strtoupper($r['book_condition']),
                    number_format((float) $r['fine_amount'], 2), $r['librarian_name'], strtoupper($r['return_status'])
                ];
            }
            break;

        case 'borrower_history':
            $title = 'Borrower Transaction History Report';
            $subtitle = ($student !== '' ? "Borrower Filter: {$student} | " : 'All Borrowers | ') . "Period: {$from} to {$to}";
            $columns = ['Student No.', 'Student Name', 'Course', 'Transaction Code', 'Book Code', 'Book Title', 'Borrow Date', 'Due Date', 'Return Date', 'Status', 'Fine (PHP)', 'Payment'];
            $sql = "
                SELECT s.student_number, s.full_name, s.course, bt.transaction_code, b.book_code, b.title,
                       bt.borrow_date, bt.due_date, bt.actual_return_date, bt.return_status,
                       COALESCE(f.fine_amount, 0) AS fine_amount, COALESCE(f.payment_status, '—') AS payment_status
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                LEFT JOIN fines f ON f.transaction_id = bt.id
                WHERE bt.borrow_date BETWEEN ? AND ?
            ";
            $params = [$from, $to];
            if ($student !== '') {
                $sql .= " AND (s.student_number LIKE ? OR s.full_name LIKE ?)";
                $like = '%' . $student . '%';
                $params[] = $like;
                $params[] = $like;
            }
            $sql .= " ORDER BY bt.borrow_date DESC, bt.id DESC";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['student_number'], $r['full_name'], $r['course'], $r['transaction_code'],
                    $r['book_code'], $r['title'], $r['borrow_date'], $r['due_date'],
                    $r['actual_return_date'] ?: '—', strtoupper($r['return_status']),
                    number_format((float) $r['fine_amount'], 2), strtoupper((string) $r['payment_status'])
                ];
            }
            break;

        case 'damaged_lost_inventory':
            $title = 'Damaged & Lost Library Materials Report';
            $subtitle = "Generated on: " . date('Y-m-d H:i');
            $columns = ['Source', 'Ref / Copy Barcode', 'Book Code', 'Book Title', 'Shelf Location', 'Borrower', 'Condition', 'Replacement Status', 'Fine (PHP)', 'Date / Notes'];
            $stmt = $pdo->query("
                SELECT bt.transaction_code, b.book_code, b.title, b.shelf_location,
                       CONCAT(s.full_name, ' (', s.student_number, ')') AS borrower,
                       bt.book_condition, COALESCE(f.replacement_status, 'pending_replacement') AS replacement_status,
                       COALESCE(f.fine_amount, 0) AS fine_amount,
                       COALESCE(bt.actual_return_date, bt.due_date) AS event_date
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                LEFT JOIN fines f ON f.transaction_id = bt.id
                WHERE bt.return_status IN ('damaged', 'lost') OR bt.book_condition IN ('damaged', 'lost')
                ORDER BY bt.updated_at DESC
            ");
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    'TRANSACTION', $r['transaction_code'], $r['book_code'], $r['title'],
                    $r['shelf_location'] ?: '—', $r['borrower'], strtoupper($r['book_condition']),
                    strtoupper((string) $r['replacement_status']), number_format((float) $r['fine_amount'], 2),
                    $r['event_date']
                ];
            }
            try {
                $cStmt = $pdo->query("
                    SELECT bc.copy_barcode, b.book_code, b.title, b.shelf_location, bc.condition_status, bc.notes, bc.updated_at
                    FROM book_copies bc
                    JOIN books b ON bc.book_id = b.id
                    WHERE bc.condition_status IN ('damaged', 'lost')
                    ORDER BY bc.updated_at DESC
                ");
                foreach ($cStmt->fetchAll() as $c) {
                    $rows[] = [
                        'PHYSICAL COPY', $c['copy_barcode'], $c['book_code'], $c['title'],
                        $c['shelf_location'] ?: '—', 'Inventory Inspection', strtoupper($c['condition_status']),
                        'NEEDS ATTENTION', '0.00', trim(substr((string) $c['updated_at'], 0, 10) . ' ' . ($c['notes'] ?? ''))
                    ];
                }
            } catch (Throwable $e) {}
            break;

        case 'student_borrowing':
            $title = 'Student Borrowing Summary Report';
            $subtitle = "Generated on: " . date('Y-m-d H:i');
            $columns = ['Student No.', 'Full Name', 'Course', 'Year Level', 'Active Loans', 'Total Borrowed', 'Unpaid Fines (PHP)', 'Status'];
            $stmt = $pdo->query("
                SELECT
                    s.student_number, s.full_name, s.course, s.year_level, s.account_status,
                    (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.student_id = s.id AND bt.return_status IN ('borrowed', 'overdue')) AS active_loans,
                    (SELECT COUNT(*) FROM borrow_transactions bt WHERE bt.student_id = s.id) AS total_loans,
                    (SELECT COALESCE(SUM(f.fine_amount), 0) FROM fines f WHERE f.student_id = s.id AND f.payment_status = 'unpaid') AS unpaid_fines
                FROM students s
                ORDER BY s.student_number ASC
            ");
            foreach ($stmt->fetchAll() as $r) {
                $rows[] = [
                    $r['student_number'], $r['full_name'], $r['course'], $r['year_level'],
                    (int) $r['active_loans'], (int) $r['total_loans'],
                    number_format((float) $r['unpaid_fines'], 2), strtoupper($r['account_status'])
                ];
            }
            break;

        default:
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Unknown report type.']);
            exit;
    }

    echo json_encode([
        'status'   => 'success',
        'title'    => $title,
        'subtitle' => $subtitle,
        'columns'  => $columns,
        'rows'     => $rows
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Report generation failed: ' . $e->getMessage()]);
}
?>
