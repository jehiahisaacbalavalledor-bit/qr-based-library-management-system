<?php
/**
 * Cavite State University - Imus Campus Library
 * Shared Format & Taxonomy Helper matching official Campus Library monthly report sheets.
 */
class CvsuFormatHelper
{
    public const DEFAULT_CAMPUS_LIBRARIAN = 'MARVIE JOY R. SOSTINO, RL';
    public const DEFAULT_CAMPUS_LIBRARIAN_TITLE = 'Campus Librarian';

    public const COURSE_COLUMNS = [
        'BAJOURN',
        'BECE',
        'BEE',
        'BENT',
        'BSBA',
        'BSBM',
        'BSCS',
        'BSE',
        'BSHM',
        'BSIT',
        'BSOA',
        'BSPSYC',
        'TCP',
    ];

    public const PATRON_COLUMNS = [
        'FACULTY',
        'STAFF',
        'VISITORS',
        'GRAD.SCHOOL',
    ];

    public const LCC_CLASSES = [
        'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K',
        'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'U,V,Z',
    ];

    public const TIME_SLOTS = [
        7  => '7:00-8:00',
        8  => '8:00-9:00',
        9  => '9:00-10:00',
        10 => '10:00-11:00',
        11 => '11:00-12:00',
        12 => '12:00-1:00',
        13 => '1:00-2:00',
        14 => '2:00-3:00',
        15 => '3:00-4:00',
        16 => '4:00-5:00',
        17 => '5:00-6:00',
    ];

    public const COURSE_OPTIONS = [
        'BA Journalism'                 => 'BAJOURN',
        'BECE'                          => 'BECE',
        'BEE'                           => 'BEE',
        'BS Entrepreneurship'           => 'BENT',
        'BS Business Administration'    => 'BSBA',
        'BS Business Management'        => 'BSBM',
        'BS Computer Science'           => 'BSCS',
        'BS Secondary Education'        => 'BSE',
        'BS Hospitality Management'     => 'BSHM',
        'BS Information Technology'     => 'BSIT',
        'BS Office Administration'      => 'BSOA',
        'BS Psychology'                 => 'BSPSYC',
        'Teacher Certificate Program'   => 'TCP',
        'Graduate School'               => 'GRAD.SCHOOL',
    ];

    public static function getAllCourseAndPatronColumns(): array
    {
        return array_merge(self::COURSE_COLUMNS, self::PATRON_COLUMNS);
    }

    public static function normalizePatronType(?string $patronType): string
    {
        $raw = strtolower(trim((string) $patronType));
        return match ($raw) {
            'faculty', 'teacher', 'instructor', 'professor' => 'faculty',
            'staff', 'employee', 'non-teaching', 'librarian' => 'staff',
            'visitor', 'visitors', 'guest', 'external' => 'visitor',
            'grad_school', 'grad.school', 'grad school', 'graduate', 'graduate school', 'gs' => 'grad_school',
            default => 'student',
        };
    }

    /**
     * Map any course title/code and optional patron_type onto the exact CvSU Course/Patron report column.
     */
    public static function resolveCourseOrPatronBucket(?string $course, ?string $patronType = null): string
    {
        $normPatron = self::normalizePatronType($patronType);
        if ($normPatron === 'faculty') {
            return 'FACULTY';
        }
        if ($normPatron === 'staff') {
            return 'STAFF';
        }
        if ($normPatron === 'visitor') {
            return 'VISITORS';
        }
        if ($normPatron === 'grad_school') {
            return 'GRAD.SCHOOL';
        }

        $c = strtoupper(trim((string) $course));
        $compact = preg_replace('/[^A-Z0-9]/', '', $c);

        if ($compact === '') {
            return '';
        }

        if (str_contains($c, 'FACULTY') || str_contains($c, 'INSTRUCTOR') || str_contains($c, 'PROFESSOR')) {
            return 'FACULTY';
        }
        if ($c === 'STAFF' || str_contains($c, 'LIBRARY STAFF') || str_contains($c, 'NON-TEACHING')) {
            return 'STAFF';
        }
        if (str_contains($c, 'VISITOR') || str_contains($c, 'GUEST')) {
            return 'VISITORS';
        }
        if (str_contains($c, 'GRAD') || str_contains($c, 'MASTER') || str_contains($c, 'DOCTOR') || str_contains($c, 'MAED') || $compact === 'MBA' || $compact === 'MPA') {
            return 'GRAD.SCHOOL';
        }

        $directMap = [
            'BAJOURN' => 'BAJOURN',
            'ABJOURN' => 'BAJOURN',
            'ABJOURNALISM' => 'BAJOURN',
            'BAJOURNALISM' => 'BAJOURN',
            'JOURNALISM' => 'BAJOURN',
            'BECE' => 'BECE',
            'BECED' => 'BECE',
            'EARLYCHILDHOODEDUCATION' => 'BECE',
            'BEE' => 'BEE',
            'BEED' => 'BEE',
            'ELEMENTARYEDUCATION' => 'BEE',
            'BENT' => 'BENT',
            'BSENTREP' => 'BENT',
            'BSENTREPRENEURSHIP' => 'BENT',
            'ENTREPRENEURSHIP' => 'BENT',
            'BSBA' => 'BSBA',
            'BSBUSINESSADMINISTRATION' => 'BSBA',
            'BUSINESSADMINISTRATION' => 'BSBA',
            'BSBM' => 'BSBM',
            'BSBUSINESSMANAGEMENT' => 'BSBM',
            'BUSINESSMANAGEMENT' => 'BSBM',
            'BSCS' => 'BSCS',
            'BSCOMPUTERSCIENCE' => 'BSCS',
            'COMPUTERSCIENCE' => 'BSCS',
            'BSE' => 'BSE',
            'BSED' => 'BSE',
            'BSSECONDARYEDUCATION' => 'BSE',
            'BACHELOROFSECONDARYEDUCATION' => 'BSE',
            'SECONDARYEDUCATION' => 'BSE',
            'BSHM' => 'BSHM',
            'BSHOSPITALITYMANAGEMENT' => 'BSHM',
            'HOSPITALITYMANAGEMENT' => 'BSHM',
            'BSIT' => 'BSIT',
            'BSINFORMATIONTECHNOLOGY' => 'BSIT',
            'BSININFORMATIONTECHNOLOGY' => 'BSIT',
            'INFORMATIONTECHNOLOGY' => 'BSIT',
            'BSOA' => 'BSOA',
            'BSOFFICEADMINISTRATION' => 'BSOA',
            'OFFICEADMINISTRATION' => 'BSOA',
            'BSPSYC' => 'BSPSYC',
            'BSPSYCH' => 'BSPSYC',
            'BSPSYCHOLOGY' => 'BSPSYC',
            'PSYCHOLOGY' => 'BSPSYC',
            'TCP' => 'TCP',
            'TEACHERCERTIFICATEPROGRAM' => 'TCP',
        ];
        if (isset($directMap[$compact])) {
            return $directMap[$compact];
        }

        if (str_contains($c, 'JOURNALISM')) return 'BAJOURN';
        if (str_contains($c, 'EARLY CHILDHOOD')) return 'BECE';
        if (str_contains($c, 'ELEMENTARY')) return 'BEE';
        if (str_contains($c, 'ENTREPRENEUR')) return 'BENT';
        if (str_contains($c, 'BUSINESS ADMIN')) return 'BSBA';
        if (str_contains($c, 'BUSINESS MANAGEMENT')) return 'BSBM';
        if (str_contains($c, 'COMPUTER SCIENCE')) return 'BSCS';
        if (str_contains($c, 'SECONDARY EDU')) return 'BSE';
        if (str_contains($c, 'HOSPITALITY')) return 'BSHM';
        if (str_contains($c, 'INFORMATION TECH')) return 'BSIT';
        if (str_contains($c, 'OFFICE ADMIN')) return 'BSOA';
        if (str_contains($c, 'PSYCHOLOGY')) return 'BSPSYC';
        if (str_contains($c, 'TEACHER CERT')) return 'TCP';

        return '';
    }

    public static function normalizeCollectionType(?string $type): string
    {
        $raw = strtolower(trim((string) $type));
        return match ($raw) {
            'reference', 'ref', 'r' => 'reference',
            'filipiniana', 'fil', 'f' => 'filipiniana',
            'fiction', 'fic' => 'fiction',
            'special_collection', 'special collection', 'special', 'thesis' => 'special_collection',
            'periodical', 'periodicals', 'journal', 'magazine' => 'periodical',
            default => 'circulation',
        };
    }

    /**
     * Resolve book's LCC letter ('A'..'T','U,V,Z','FICTION') and collection bucket ('R','C','F','Fic.').
     */
    public static function resolveBookLccAndCollection(array $book): array
    {
        $callNo = strtoupper(trim((string) ($book['call_number'] ?? '')));
        $category = strtoupper(trim((string) ($book['category'] ?? '')));
        $explicitCol = strtolower(trim((string) ($book['collection_type'] ?? '')));
        $isRoomOnly = !empty($book['is_room_use_only']);

        // Strip common collection prefixes on call numbers (e.g. "FIL QA 76.2 .C8", "REF Q 123")
        $strippedCall = preg_replace('/^(FILIPINIANA|FIL|REFERENCE|REF|CIRCULATION|CIRC|FICTION|FIC)\s+/i', '', $callNo);

        // Determine collection bucket: R (Reference), C (Circulation), F (Filipiniana), Fic. (Fiction)
        if ($explicitCol === 'fiction' || str_starts_with($callNo, 'FIC') || str_contains($category, 'FICTION')) {
            $collection = 'Fic.';
        } elseif ($explicitCol === 'filipiniana' || str_starts_with($callNo, 'FIL') || str_contains($category, 'FILIPINIANA')) {
            $collection = 'F';
        } elseif ($explicitCol === 'reference' || str_starts_with($callNo, 'REF') || str_contains($category, 'REFERENCE')) {
            $collection = 'R';
        } elseif ($explicitCol === 'special_collection' && $isRoomOnly) {
            $collection = str_starts_with($callNo, 'FIL') ? 'F' : 'R';
        } elseif ($explicitCol === 'circulation') {
            $collection = $isRoomOnly ? 'R' : 'C';
        } elseif ($isRoomOnly) {
            $collection = 'R';
        } else {
            $collection = 'C';
        }

        if ($collection === 'Fic.') {
            return ['lcc' => 'FICTION', 'col' => 'Fic.'];
        }

        $lcc = self::extractLccClass($strippedCall, (string) ($book['classification_number'] ?? ''), $category);
        if ($lcc === 'FICTION') {
            $collection = 'Fic.';
        }
        return ['lcc' => $lcc, 'col' => $collection];
    }

    public static function extractLccClass(string $callNumber, string $classificationNumber = '', string $category = ''): string
    {
        $clean = strtoupper(trim(preg_replace('/^(FILIPINIANA|FIL|REFERENCE|REF|CIRCULATION|CIRC|FICTION|FIC)\s+/i', '', $callNumber)));
        if (preg_match('/^([A-Z]{1,3})\b/', $clean, $m)) {
            $letter = $m[1][0];
            if (in_array($letter, ['U', 'V', 'W', 'X', 'Y', 'Z', 'I', 'O'], true)) {
                return 'U,V,Z';
            }
            if (in_array($letter, ['A','B','C','D','E','F','G','H','J','K','L','M','N','P','Q','R','S','T'], true)) {
                return $letter;
            }
        }

        // Map DDC numeric classification or category when no standard LCC letter is present
        $cls = trim($classificationNumber);
        if (preg_match('/^(\d{3})/', $cls, $dm)) {
            $ddc = (int) $dm[1];
            if ($ddc < 100) return 'Q'; // 004/005 CS & IT -> QA/Q in LCC
            if ($ddc < 300) return 'B';
            if ($ddc < 320) return 'H';
            if ($ddc < 330) return 'J';
            if ($ddc < 340) return 'H';
            if ($ddc < 350) return 'K';
            if ($ddc < 360) return 'J';
            if ($ddc < 370) return 'H';
            if ($ddc < 380) return 'L';
            if ($ddc < 390) return 'H';
            if ($ddc < 400) return 'G';
            if ($ddc < 500) return 'P';
            if ($ddc < 600) return 'Q';
            if ($ddc < 610) return 'T';
            if ($ddc < 620) return 'R';
            if ($ddc < 630) return 'T';
            if ($ddc < 640) return 'S';
            if ($ddc < 650) return 'T';
            if ($ddc < 660) return 'H';
            if ($ddc < 700) return 'T';
            if ($ddc < 780) return 'N';
            if ($ddc < 790) return 'M';
            if ($ddc < 800) return 'G';
            if ($ddc < 900) return 'P';
            return 'D';
        }

        $cat = strtoupper($category);
        if (str_contains($cat, 'COMPUTER') || str_contains($cat, 'IT') || str_contains($cat, 'NETWORK') || str_contains($cat, 'WEB') || str_contains($cat, 'SCIENCE')) {
            return 'Q';
        }
        if (str_contains($cat, 'ENGIN')) return 'T';
        if (str_contains($cat, 'BUSINESS') || str_contains($cat, 'ECON') || str_contains($cat, 'ACCOUNT')) return 'H';
        if (str_contains($cat, 'EDUC')) return 'L';
        if (str_contains($cat, 'LAW')) return 'K';
        if (str_contains($cat, 'MED') || str_contains($cat, 'NURS') || str_contains($cat, 'HEALTH')) return 'R';
        if (str_contains($cat, 'PSYCH') || str_contains($cat, 'PHIL')) return 'B';
        if (str_contains($cat, 'HIST')) return 'D';
        if (str_contains($cat, 'FICTION') || str_contains($cat, 'NOVEL')) return 'FICTION';
        if (str_contains($cat, 'LIT') || str_contains($cat, 'COMM') || str_contains($cat, 'JOURN')) return 'P';

        return 'U,V,Z';
    }

    /**
     * Build sorted list of operating dates (Mon-Thu in month + any dates that actually have activity).
     */
    public static function buildMonthlyDates(string $month, array $activeDates = []): array
    {
        if (!preg_match('/^(\d{4})-(\d{2})$/', $month, $m)) {
            $month = date('Y-m');
            preg_match('/^(\d{4})-(\d{2})$/', $month, $m);
        }
        $year = (int) $m[1];
        $mon = (int) $m[2];
        $daysInMonth = (int) date('t', strtotime("{$year}-{$mon}-01"));
        $dateSet = [];
        for ($d = 1; $d <= $daysInMonth; $d++) {
            $iso = sprintf('%04d-%02d-%02d', $year, $mon, $d);
            $dow = (int) date('N', strtotime($iso)); // 1=Mon..7=Sun
            if ($dow <= 4) {
                $dateSet[$iso] = true;
            }
        }
        foreach ($activeDates as $ad) {
            if (is_string($ad) && strpos($ad, $month . '-') === 0) {
                $dateSet[$ad] = true;
            }
        }
        $dates = array_keys($dateSet);
        sort($dates);
        return $dates;
    }

    public static function formatLongDate(string $isoDate): string
    {
        $ts = strtotime($isoDate);
        return $ts ? date('F j, Y', $ts) : $isoDate;
    }

    public static function formatMonthLabel(string $month): string
    {
        $ts = strtotime($month . '-01');
        return $ts ? date('F Y', $ts) : $month;
    }
}
