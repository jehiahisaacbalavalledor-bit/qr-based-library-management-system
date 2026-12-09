<?php
/**
 * Cavite State University - Imus Campus Library
 * Official Monthly Statistical Report Builder (Matches Client PDF / Excel Formats)
 */
require_once __DIR__ . '/CvsuFormatHelper.php';
require_once __DIR__ . '/SchemaMigrator.php';

class CvsuReportBuilder
{
    private const REPORT_CONFIGS = [
        'cvsu_book_borrowing' => [
            'title'     => 'BOOK BORROWING MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL BOOKS BORROWED',
            'modes'     => ['summary', 'course', 'lcc', 'time'],
            'summaryStyle' => 'full_lcc',
        ],
        'cvsu_book_returning' => [
            'title'     => 'BOOK RETURNING MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL BOOKS RETURNED',
            'modes'     => ['course', 'summary'],
            'summaryStyle' => 'course_only',
        ],
        'cvsu_inside_reading_books' => [
            'title'     => 'INSIDE READING (BOOKS) MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL BOOKS READ INSIDE',
            'modes'     => ['summary', 'course', 'lcc', 'time'],
            'summaryStyle' => 'full_lcc',
        ],
        'cvsu_inside_reading_special' => [
            'title'     => 'INSIDE READING (SPECIAL COLLECTION) MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL SPECIAL COLLECTION READ',
            'modes'     => ['summary', 'course', 'time'],
            'summaryStyle' => 'course_time',
        ],
        'cvsu_elibrary_usage' => [
            'title'     => 'E-LIBRARY USAGE MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL E-LIBRARY USERS',
            'modes'     => ['summary', 'course', 'time'],
            'summaryStyle' => 'course_time',
        ],
        'cvsu_periodical_usage' => [
            'title'     => 'PERIODICAL USAGE MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL PERIODICAL USERS',
            'modes'     => ['course', 'summary'],
            'summaryStyle' => 'course_only',
        ],
        'cvsu_library_referral' => [
            'title'     => 'LIBRARY REFERRAL MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL REFERRALS ISSUED',
            'modes'     => ['course', 'summary'],
            'summaryStyle' => 'course_only',
        ],
        'cvsu_school_id_validation' => [
            'title'     => 'VALIDATION OF SCHOOL ID (FOR LIBRARY USE) MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL ID VALIDATIONS',
            'modes'     => ['summary', 'course'],
            'summaryStyle' => 'course_time',
        ],
        'cvsu_library_card' => [
            'title'     => 'LIBRARY CARD APPLICATION MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL LIBRARY CARD APPLICATIONS',
            'modes'     => ['course', 'summary'],
            'summaryStyle' => 'course_only',
        ],
        'cvsu_library_login' => [
            'title'     => 'LIBRARY LOG-IN MONTHLY REPORT',
            'kpiTotal'  => 'TOTAL LIBRARY LOG-INS',
            'modes'     => ['yearly'],
            'summaryStyle' => 'yearly',
        ],
    ];

    public static function supports(string $type): bool
    {
        return isset(self::REPORT_CONFIGS[$type]);
    }

    public static function build(PDO $pdo, string $type, string $breakdown, string $month, int $year): array
    {
        SchemaMigrator::ensureClientFormatsSchema($pdo);
        $cfg = self::REPORT_CONFIGS[$type];
        if (!in_array($breakdown, $cfg['modes'], true)) {
            $breakdown = $cfg['modes'][0];
        }

        if ($type === 'cvsu_library_login') {
            return self::buildYearlyLoginReport($pdo, $cfg, $year);
        }

        $events = self::fetchMonthlyEvents($pdo, $type, $month);
        $activeDates = [];
        foreach ($events as $ev) {
            if (!empty($ev['date'])) {
                $activeDates[] = $ev['date'];
            }
        }
        $dates = CvsuFormatHelper::buildMonthlyDates($month, $activeDates);
        $monthLabel = CvsuFormatHelper::formatMonthLabel($month);

        return match ($breakdown) {
            'lcc'     => self::formatLccReport($cfg, $monthLabel, $dates, $events),
            'time'    => self::formatTimeReport($cfg, $monthLabel, $dates, $events),
            'summary' => self::formatSummaryReport($cfg, $monthLabel, $events),
            default   => self::formatCourseReport($cfg, $monthLabel, $dates, $events),
        };
    }

    private static function fetchMonthlyEvents(PDO $pdo, string $type, string $month): array
    {
        $events = [];

        if ($type === 'cvsu_book_borrowing') {
            $stmt = $pdo->prepare("
                SELECT bt.borrow_date AS ev_date,
                       HOUR(bt.created_at) AS ev_hour,
                       s.course, s.patron_type,
                       b.call_number, b.classification_number, b.category, b.collection_type, b.is_room_use_only
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                JOIN books b ON bt.book_id = b.id
                WHERE DATE_FORMAT(bt.borrow_date, '%Y-%m') = ?
                ORDER BY bt.borrow_date ASC, bt.id ASC
            ");
            $stmt->execute([$month]);
            foreach ($stmt->fetchAll() as $r) {
                $lccCol = CvsuFormatHelper::resolveBookLccAndCollection($r);
                $events[] = [
                    'date'   => $r['ev_date'],
                    'hour'   => (int) $r['ev_hour'],
                    'bucket' => CvsuFormatHelper::resolveCourseOrPatronBucket($r['course'], $r['patron_type'] ?? 'student'),
                    'lcc'    => $lccCol['lcc'],
                    'col'    => $lccCol['col'],
                ];
            }
            return $events;
        }

        if ($type === 'cvsu_book_returning') {
            $stmt = $pdo->prepare("
                SELECT bt.actual_return_date AS ev_date,
                       HOUR(COALESCE(bt.returned_at, bt.updated_at)) AS ev_hour,
                       s.course, s.patron_type
                FROM borrow_transactions bt
                JOIN students s ON bt.student_id = s.id
                WHERE bt.actual_return_date IS NOT NULL
                  AND DATE_FORMAT(bt.actual_return_date, '%Y-%m') = ?
                ORDER BY bt.actual_return_date ASC, bt.id ASC
            ");
            $stmt->execute([$month]);
            foreach ($stmt->fetchAll() as $r) {
                $events[] = [
                    'date'   => $r['ev_date'],
                    'hour'   => (int) $r['ev_hour'],
                    'bucket' => CvsuFormatHelper::resolveCourseOrPatronBucket($r['course'], $r['patron_type'] ?? 'student'),
                    'lcc'    => '',
                    'col'    => '',
                ];
            }
            return $events;
        }

        if ($type === 'cvsu_library_card') {
            $sStmt = $pdo->prepare("
                SELECT DATE(created_at) AS ev_date, HOUR(created_at) AS ev_hour, course, patron_type
                FROM students
                WHERE DATE_FORMAT(created_at, '%Y-%m') = ?
            ");
            $sStmt->execute([$month]);
            foreach ($sStmt->fetchAll() as $r) {
                $events[] = [
                    'date'   => $r['ev_date'],
                    'hour'   => (int) $r['ev_hour'],
                    'bucket' => CvsuFormatHelper::resolveCourseOrPatronBucket($r['course'], $r['patron_type'] ?? 'student'),
                    'lcc'    => '',
                    'col'    => '',
                ];
            }
            $lStmt = $pdo->prepare("
                SELECT DATE(logged_at) AS ev_date, HOUR(logged_at) AS ev_hour, course_code, patron_type
                FROM library_service_logs
                WHERE service_type = 'library_card_application'
                  AND DATE_FORMAT(logged_at, '%Y-%m') = ?
            ");
            $lStmt->execute([$month]);
            foreach ($lStmt->fetchAll() as $r) {
                $events[] = [
                    'date'   => $r['ev_date'],
                    'hour'   => (int) $r['ev_hour'],
                    'bucket' => CvsuFormatHelper::resolveCourseOrPatronBucket($r['course_code'], $r['patron_type'] ?? 'student'),
                    'lcc'    => '',
                    'col'    => '',
                ];
            }
            return $events;
        }

        $svcMap = [
            'cvsu_inside_reading_books'   => 'inside_reading_books',
            'cvsu_inside_reading_special' => 'inside_reading_special',
            'cvsu_elibrary_usage'         => 'e_library',
            'cvsu_periodical_usage'       => 'periodical_usage',
            'cvsu_library_referral'       => 'library_referral',
            'cvsu_school_id_validation'   => 'school_id_validation',
        ];
        $svcType = $svcMap[$type];

        $stmt = $pdo->prepare("
            SELECT DATE(l.logged_at) AS ev_date,
                   HOUR(l.logged_at) AS ev_hour,
                   l.course_code, l.patron_type,
                   l.lcc_class, l.collection_type AS log_col,
                   b.call_number, b.classification_number, b.category,
                   b.collection_type AS book_col, b.is_room_use_only
            FROM library_service_logs l
            LEFT JOIN books b ON l.book_id = b.id
            WHERE l.service_type = ?
              AND DATE_FORMAT(l.logged_at, '%Y-%m') = ?
            ORDER BY l.logged_at ASC, l.id ASC
        ");
        $stmt->execute([$svcType, $month]);
        foreach ($stmt->fetchAll() as $r) {
            $lcc = trim((string) ($r['lcc_class'] ?? ''));
            $col = trim((string) ($r['log_col'] ?? ''));
            if ($lcc === '' || $col === '') {
                $resolved = CvsuFormatHelper::resolveBookLccAndCollection([
                    'call_number' => $r['call_number'] ?? '',
                    'classification_number' => $r['classification_number'] ?? '',
                    'category' => $r['category'] ?? '',
                    'collection_type' => $r['book_col'] ?? '',
                    'is_room_use_only' => $r['is_room_use_only'] ?? 0,
                ]);
                if ($lcc === '') $lcc = $resolved['lcc'];
                if ($col === '') $col = $resolved['col'];
            }
            $events[] = [
                'date'   => $r['ev_date'],
                'hour'   => (int) $r['ev_hour'],
                'bucket' => CvsuFormatHelper::resolveCourseOrPatronBucket($r['course_code'], $r['patron_type'] ?? 'student'),
                'lcc'    => $lcc,
                'col'    => $col,
            ];
        }
        return $events;
    }

    private static function formatCourseReport(array $cfg, string $monthLabel, array $dates, array $events): array
    {
        $allCols = CvsuFormatHelper::getAllCourseAndPatronColumns();
        $grid = [];
        foreach ($dates as $d) {
            $grid[$d] = array_fill_keys($allCols, 0);
            $grid[$d]['TOTAL'] = 0;
        }
        $subTotals = array_fill_keys($allCols, 0);
        $grandTotal = 0;

        foreach ($events as $ev) {
            $d = $ev['date'];
            if (!isset($grid[$d])) {
                continue;
            }
            $b = $ev['bucket'];
            if ($b !== '' && isset($grid[$d][$b])) {
                $grid[$d][$b]++;
                $subTotals[$b]++;
            }
            $grid[$d]['TOTAL']++;
            $grandTotal++;
        }

        $courseSubTotal = 0;
        foreach (CvsuFormatHelper::COURSE_COLUMNS as $cc) {
            $courseSubTotal += $subTotals[$cc];
        }

        $csvCols = array_merge(['DATE'], $allCols, ['TOTAL']);
        $csvRows = [];
        $dateRows = [];
        foreach ($dates as $d) {
            $label = CvsuFormatHelper::formatLongDate($d);
            $rowVals = [];
            $csvRow = [$label];
            foreach ($allCols as $c) {
                $v = $grid[$d][$c];
                $rowVals[$c] = $v;
                $csvRow[] = $v === 0 ? '' : $v;
            }
            $rowTotal = $grid[$d]['TOTAL'];
            $csvRow[] = $rowTotal;
            $csvRows[] = $csvRow;
            $dateRows[] = [
                'date'   => $d,
                'label'  => $label,
                'counts' => $rowVals,
                'total'  => $rowTotal,
            ];
        }

        $subCsv = ['Sub-Total'];
        foreach ($allCols as $c) {
            $subCsv[] = $subTotals[$c];
        }
        $subCsv[] = $grandTotal;
        $csvRows[] = $subCsv;

        return [
            'title'    => $cfg['title'],
            'subtitle' => "According to COURSE | Month: {$monthLabel}",
            'columns'  => $csvCols,
            'rows'     => $csvRows,
            'sheet'    => [
                'layout'         => 'course',
                'reportTitle'    => $cfg['title'],
                'reportSubtitle' => 'According to COURSE',
                'periodLabel'    => 'MONTH:',
                'periodValue'    => $monthLabel,
                'courses'        => CvsuFormatHelper::COURSE_COLUMNS,
                'patrons'        => CvsuFormatHelper::PATRON_COLUMNS,
                'dateRows'       => $dateRows,
                'subTotals'      => $subTotals,
                'courseSubTotal' => $courseSubTotal,
                'grandTotal'     => $grandTotal,
            ],
        ];
    }

    private static function formatLccReport(array $cfg, string $monthLabel, array $dates, array $events): array
    {
        $lccList = CvsuFormatHelper::LCC_CLASSES;
        $grid = [];
        foreach ($dates as $d) {
            $grid[$d] = [];
            foreach ($lccList as $lcc) {
                $grid[$d][$lcc] = ['R' => 0, 'C' => 0, 'F' => 0];
            }
            $grid[$d]['Fic.'] = 0;
            $grid[$d]['subR'] = 0;
            $grid[$d]['subC'] = 0;
            $grid[$d]['subF'] = 0;
            $grid[$d]['total'] = 0;
        }

        $colSubTotals = [];
        $classTotals = [];
        foreach ($lccList as $lcc) {
            $colSubTotals[$lcc] = ['R' => 0, 'C' => 0, 'F' => 0];
            $classTotals[$lcc] = 0;
        }
        $ficTotal = 0;
        $subRefTotal = 0;
        $subCircTotal = 0;
        $subFilTotal = 0;
        $grandTotal = 0;

        foreach ($events as $ev) {
            $d = $ev['date'];
            if (!isset($grid[$d])) {
                continue;
            }
            if ($ev['col'] === 'Fic.' || $ev['lcc'] === 'FICTION') {
                $grid[$d]['Fic.']++;
                $ficTotal++;
            } else {
                $lcc = isset($grid[$d][$ev['lcc']]) ? $ev['lcc'] : 'U,V,Z';
                $sec = in_array($ev['col'], ['R', 'C', 'F'], true) ? $ev['col'] : 'C';
                $grid[$d][$lcc][$sec]++;
                $colSubTotals[$lcc][$sec]++;
                $classTotals[$lcc]++;
                if ($sec === 'R') {
                    $grid[$d]['subR']++;
                    $subRefTotal++;
                } elseif ($sec === 'F') {
                    $grid[$d]['subF']++;
                    $subFilTotal++;
                } else {
                    $grid[$d]['subC']++;
                    $subCircTotal++;
                }
            }
            $grid[$d]['total']++;
            $grandTotal++;
        }

        // CSV columns & rows
        $csvCols = ['DATE'];
        foreach ($lccList as $lcc) {
            $csvCols[] = "{$lcc} (R)";
            $csvCols[] = "{$lcc} (C)";
            $csvCols[] = "{$lcc} (F)";
        }
        $csvCols[] = 'FICTION (Fic.)';
        $csvCols[] = 'Sub-Total Reference';
        $csvCols[] = 'Sub-Total Circulation';
        $csvCols[] = 'Sub-Total Filipiniana';
        $csvCols[] = 'TOTAL';

        $csvRows = [];
        $dateRows = [];
        foreach ($dates as $d) {
            $label = CvsuFormatHelper::formatLongDate($d);
            $csvRow = [$label];
            foreach ($lccList as $lcc) {
                $csvRow[] = $grid[$d][$lcc]['R'] ?: '';
                $csvRow[] = $grid[$d][$lcc]['C'] ?: '';
                $csvRow[] = $grid[$d][$lcc]['F'] ?: '';
            }
            $csvRow[] = $grid[$d]['Fic.'] ?: '';
            $csvRow[] = $grid[$d]['subR'];
            $csvRow[] = $grid[$d]['subC'];
            $csvRow[] = $grid[$d]['subF'];
            $csvRow[] = $grid[$d]['total'];
            $csvRows[] = $csvRow;
            $dateRows[] = [
                'date'  => $d,
                'label' => $label,
                'cells' => $grid[$d],
            ];
        }

        $subCsv = ['Sub-Total:'];
        foreach ($lccList as $lcc) {
            $subCsv[] = $colSubTotals[$lcc]['R'];
            $subCsv[] = $colSubTotals[$lcc]['C'];
            $subCsv[] = $colSubTotals[$lcc]['F'];
        }
        array_push($subCsv, $ficTotal, $subRefTotal, $subCircTotal, $subFilTotal, $grandTotal);
        $csvRows[] = $subCsv;

        return [
            'title'    => $cfg['title'],
            'subtitle' => "According to Library of Congress Classification (LCC) | Month: {$monthLabel}",
            'columns'  => $csvCols,
            'rows'     => $csvRows,
            'sheet'    => [
                'layout'         => 'lcc',
                'reportTitle'    => $cfg['title'],
                'reportSubtitle' => 'According to Library of Congress Classification (LCC)',
                'periodLabel'    => 'MONTH:',
                'periodValue'    => $monthLabel,
                'lccClasses'     => $lccList,
                'dateRows'       => $dateRows,
                'colSubTotals'   => $colSubTotals,
                'classTotals'    => $classTotals,
                'ficTotal'       => $ficTotal,
                'subRefTotal'    => $subRefTotal,
                'subCircTotal'   => $subCircTotal,
                'subFilTotal'    => $subFilTotal,
                'grandTotal'     => $grandTotal,
            ],
        ];
    }

    private static function formatTimeReport(array $cfg, string $monthLabel, array $dates, array $events): array
    {
        $slots = CvsuFormatHelper::TIME_SLOTS;
        $slotKeys = array_keys($slots);
        $grid = [];
        foreach ($dates as $d) {
            $grid[$d] = array_fill_keys($slotKeys, 0);
            $grid[$d]['TOTAL'] = 0;
        }
        $slotTotals = array_fill_keys($slotKeys, 0);
        $grandTotal = 0;
        $outsideHours = 0;

        foreach ($events as $ev) {
            $d = $ev['date'];
            if (!isset($grid[$d])) {
                continue;
            }
            $h = (int) $ev['hour'];
            if (isset($grid[$d][$h])) {
                $grid[$d][$h]++;
                $slotTotals[$h]++;
                $grid[$d]['TOTAL']++;
                $grandTotal++;
            } else {
                $outsideHours++;
            }
        }

        $csvCols = array_merge(['DATE'], array_values($slots), ['TOTAL']);
        $csvRows = [];
        $dateRows = [];
        foreach ($dates as $d) {
            $label = CvsuFormatHelper::formatLongDate($d);
            $csvRow = [$label];
            $counts = [];
            foreach ($slotKeys as $hk) {
                $v = $grid[$d][$hk];
                $counts[$hk] = $v;
                $csvRow[] = $v ?: '';
            }
            $csvRow[] = $grid[$d]['TOTAL'];
            $csvRows[] = $csvRow;
            $dateRows[] = [
                'date'   => $d,
                'label'  => $label,
                'counts' => $counts,
                'total'  => $grid[$d]['TOTAL'],
            ];
        }

        $totCsv = ['TOTAL:'];
        foreach ($slotKeys as $hk) {
            $totCsv[] = $slotTotals[$hk];
        }
        $totCsv[] = $grandTotal;
        $csvRows[] = $totCsv;

        $note = $outsideHours > 0 ? " ({$outsideHours} event(s) logged outside 7:00 AM–6:00 PM)" : '';

        return [
            'title'    => $cfg['title'],
            'subtitle' => "According to TIME | Month: {$monthLabel}{$note}",
            'columns'  => $csvCols,
            'rows'     => $csvRows,
            'sheet'    => [
                'layout'         => 'time',
                'reportTitle'    => $cfg['title'],
                'reportSubtitle' => 'According to TIME',
                'periodLabel'    => 'MONTH:',
                'periodValue'    => $monthLabel,
                'timeSlots'      => $slots,
                'dateRows'       => $dateRows,
                'slotTotals'     => $slotTotals,
                'grandTotal'     => $grandTotal,
                'outsideHours'   => $outsideHours,
            ],
        ];
    }

    private static function formatSummaryReport(array $cfg, string $monthLabel, array $events): array
    {
        $lccList = CvsuFormatHelper::LCC_CLASSES;
        $slots = CvsuFormatHelper::TIME_SLOTS;
        $allCoursePatrons = CvsuFormatHelper::getAllCourseAndPatronColumns();

        $lccRows = [];
        foreach ($lccList as $lcc) {
            $lccRows[$lcc] = ['R' => 0, 'C' => 0, 'F' => 0, 'TOTAL' => 0];
        }
        $totR = 0;
        $totC = 0;
        $totF = 0;
        $totFic = 0;
        $timeTotals = array_fill_keys(array_keys($slots), 0);
        $timeGrand = 0;
        $courseTotals = array_fill_keys($allCoursePatrons, 0);
        $courseGrand = 0;
        $outsideHours = 0;

        foreach ($events as $ev) {
            if ($cfg['summaryStyle'] === 'full_lcc') {
                if ($ev['col'] === 'Fic.' || $ev['lcc'] === 'FICTION') {
                    $totFic++;
                } else {
                    $lcc = isset($lccRows[$ev['lcc']]) ? $ev['lcc'] : 'U,V,Z';
                    $sec = in_array($ev['col'], ['R', 'C', 'F'], true) ? $ev['col'] : 'C';
                    $lccRows[$lcc][$sec]++;
                    $lccRows[$lcc]['TOTAL']++;
                    if ($sec === 'R') $totR++;
                    elseif ($sec === 'F') $totF++;
                    else $totC++;
                }
            }

            $h = (int) $ev['hour'];
            if (isset($timeTotals[$h])) {
                $timeTotals[$h]++;
                $timeGrand++;
            } else {
                $outsideHours++;
            }

            $b = $ev['bucket'];
            if ($b !== '' && isset($courseTotals[$b])) {
                $courseTotals[$b]++;
            }
            $courseGrand++;
        }

        $totalRecords = count($events);

        // Flat CSV representation of Summary metrics
        $csvCols = ['Section', 'Item / Code', 'Reference (R)', 'Circulation (C)', 'Filipiniana (F)', 'Fiction', 'Total'];
        $csvRows = [];
        if ($cfg['summaryStyle'] === 'full_lcc') {
            foreach ($lccList as $lcc) {
                $r = $lccRows[$lcc];
                $csvRows[] = ['LCC Classification', $lcc, $r['R'], $r['C'], $r['F'], $lcc === 'A' ? $totFic : '', $r['TOTAL']];
            }
            $csvRows[] = ['LCC Classification', 'TOTAL', $totR, $totC, $totF, $totFic, $totalRecords];
        }
        foreach ($slots as $hk => $label) {
            $csvRows[] = ['TIME', $label, '', '', '', '', $timeTotals[$hk]];
        }
        $csvRows[] = ['TIME', 'TOTAL', '', '', '', '', $timeGrand];
        foreach ($allCoursePatrons as $cp) {
            $csvRows[] = ['COURSE', $cp, '', '', '', '', $courseTotals[$cp]];
        }
        $csvRows[] = ['COURSE', 'TOTAL', '', '', '', '', $courseGrand];

        return [
            'title'    => $cfg['title'] . ' SUMMARY',
            'subtitle' => "Month: {$monthLabel}",
            'columns'  => $csvCols,
            'rows'     => $csvRows,
            'sheet'    => [
                'layout'         => 'summary',
                'summaryStyle'   => $cfg['summaryStyle'],
                'reportTitle'    => $cfg['title'] . ($cfg['summaryStyle'] === 'full_lcc' && str_contains($cfg['title'], 'BORROWING') ? ' SUMMARY' : ''),
                'reportSubtitle' => '',
                'periodLabel'    => 'MONTH:',
                'periodValue'    => $monthLabel,
                'kpiTotalLabel'  => $cfg['kpiTotal'],
                'totalCount'     => $totalRecords,
                'refTotal'       => $totR,
                'circTotal'      => $totC,
                'filTotal'       => $totF,
                'ficTotal'       => $totFic,
                'lccClasses'     => $lccList,
                'lccRows'        => $lccRows,
                'timeSlots'      => $slots,
                'timeTotals'     => $timeTotals,
                'timeGrand'      => $timeGrand,
                'courseLabels'   => $allCoursePatrons,
                'courseTotals'   => $courseTotals,
                'courseGrand'    => $courseGrand,
                'outsideHours'   => $outsideHours,
            ],
        ];
    }

    private static function buildYearlyLoginReport(PDO $pdo, array $cfg, int $year): array
    {
        $allCols = CvsuFormatHelper::getAllCourseAndPatronColumns();
        $months = [
            1 => 'January', 2 => 'February', 3 => 'March', 4 => 'April',
            5 => 'May', 6 => 'June', 7 => 'July', 8 => 'August',
            9 => 'September', 10 => 'October', 11 => 'November', 12 => 'December',
        ];
        $grid = [];
        foreach ($months as $mNum => $mName) {
            $grid[$mNum] = array_fill_keys($allCols, 0);
            $grid[$mNum]['TOTAL'] = 0;
        }
        $subTotals = array_fill_keys($allCols, 0);
        $grandTotal = 0;

        $stmt = $pdo->prepare("
            SELECT MONTH(logged_at) AS ev_month, course_code, patron_type
            FROM library_service_logs
            WHERE service_type = 'library_login'
              AND YEAR(logged_at) = ?
        ");
        $stmt->execute([$year]);
        foreach ($stmt->fetchAll() as $r) {
            $mNum = (int) $r['ev_month'];
            if (!isset($grid[$mNum])) {
                continue;
            }
            $bucket = CvsuFormatHelper::resolveCourseOrPatronBucket($r['course_code'], $r['patron_type'] ?? 'student');
            if ($bucket !== '' && isset($grid[$mNum][$bucket])) {
                $grid[$mNum][$bucket]++;
                $subTotals[$bucket]++;
            }
            $grid[$mNum]['TOTAL']++;
            $grandTotal++;
        }

        $courseSubTotal = 0;
        foreach (CvsuFormatHelper::COURSE_COLUMNS as $cc) {
            $courseSubTotal += $subTotals[$cc];
        }

        $csvCols = array_merge(['MONTH'], $allCols, ['TOTAL']);
        $csvRows = [];
        $monthRows = [];
        foreach ($months as $mNum => $mName) {
            $csvRow = [$mName];
            foreach ($allCols as $c) {
                $csvRow[] = $grid[$mNum][$c] ?: '';
            }
            $csvRow[] = $grid[$mNum]['TOTAL'];
            $csvRows[] = $csvRow;
            $monthRows[] = [
                'month'  => $mNum,
                'label'  => $mName,
                'counts' => $grid[$mNum],
                'total'  => $grid[$mNum]['TOTAL'],
            ];
        }
        $subCsv = ['Sub-Total'];
        foreach ($allCols as $c) {
            $subCsv[] = $subTotals[$c];
        }
        $subCsv[] = $grandTotal;
        $csvRows[] = $subCsv;

        return [
            'title'    => $cfg['title'],
            'subtitle' => "Year {$year}",
            'columns'  => $csvCols,
            'rows'     => $csvRows,
            'sheet'    => [
                'layout'         => 'course',
                'isYearly'       => true,
                'firstColLabel'  => 'MONTH',
                'reportTitle'    => $cfg['title'],
                'reportSubtitle' => "Year {$year}",
                'periodLabel'    => '',
                'periodValue'    => '',
                'courses'        => CvsuFormatHelper::COURSE_COLUMNS,
                'patrons'        => CvsuFormatHelper::PATRON_COLUMNS,
                'dateRows'       => $monthRows,
                'subTotals'      => $subTotals,
                'courseSubTotal' => $courseSubTotal,
                'grandTotal'     => $grandTotal,
            ],
        ];
    }
}
