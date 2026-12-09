<?php
/**
 * Database Connection Configuration (MySQL / PDO)
 * Reads environment variables (CVSU_DB_* or Railway MYSQL*) or backend/config/.env.php,
 * falling back cleanly to default XAMPP / local MySQL settings.
 */
header('Content-Type: application/json; charset=utf-8');

$envOverrides = [];
$envFile = __DIR__ . '/.env.php';
if (is_file($envFile)) {
    $loaded = include $envFile;
    if (is_array($loaded)) {
        $envOverrides = $loaded;
    }
}

if (!function_exists('cvsuEnvConfig')) {
    function cvsuEnvConfig(string $primaryKey, ?string $cloudFallbackKey, array $overrides, string $default): string
    {
        $val = getenv($primaryKey);
        if ($val !== false && $val !== '') {
            return $val;
        }
        if ($cloudFallbackKey !== null) {
            $cloudVal = getenv($cloudFallbackKey);
            if ($cloudVal !== false && $cloudVal !== '') {
                return $cloudVal;
            }
        }
        if (array_key_exists($primaryKey, $overrides) && $overrides[$primaryKey] !== '') {
            return (string) $overrides[$primaryKey];
        }
        return $default;
    }
}

$host     = cvsuEnvConfig('CVSU_DB_HOST', 'MYSQLHOST', $envOverrides, 'localhost');
$port     = cvsuEnvConfig('CVSU_DB_PORT', 'MYSQLPORT', $envOverrides, '3306');
$dbname   = cvsuEnvConfig('CVSU_DB_NAME', 'MYSQLDATABASE', $envOverrides, 'cvsu_library_db');
$username = cvsuEnvConfig('CVSU_DB_USER', 'MYSQLUSER', $envOverrides, 'root');
$password = getenv('CVSU_DB_PASS');
if ($password === false) {
    $cloudPass = getenv('MYSQLPASSWORD');
    $password = ($cloudPass !== false) ? $cloudPass : ($envOverrides['CVSU_DB_PASS'] ?? '');
}

try {
    $pdo = new PDO("mysql:host={$host};port={$port};dbname={$dbname};charset=utf8mb4", $username, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    try {
        // Align MySQL NOW()/CURRENT_TIMESTAMP/HOUR() with Asia/Manila (UTC+8) for library schedule reports
        $pdo->exec("SET time_zone = '+08:00'");
    } catch (Throwable $tzEx) {
        // Ignore if database user lacks timezone privilege
    }
    require_once __DIR__ . '/../helpers/SchemaMigrator.php';
    SchemaMigrator::ensureBaseSchema($pdo);
} catch (PDOException $e) {
    // Fail gracefully with JSON message if MySQL is unreachable
    echo json_encode([
        'status' => 'error',
        'message' => 'Database connection failed: ' . $e->getMessage()
    ]);
    exit;
}
