<?php
/**
 * QR Login Token Helper
 * Generates and ensures per-account random QR authentication tokens
 * for both staff (admins) and students without duplicating SQL/token logic.
 */
class QrTokenHelper
{
    public static function generateToken(): string
    {
        return bin2hex(random_bytes(16));
    }

    public static function ensureRowToken(PDO $pdo, string $table, int $id, ?string $existing): string
    {
        if (!in_array($table, ['admins', 'students'], true) || $id <= 0) {
            return (string) ($existing ?? '');
        }
        $trimmed = trim((string) ($existing ?? ''));
        if ($trimmed !== '') {
            return $trimmed;
        }
        $token = self::generateToken();
        $stmt = $pdo->prepare("UPDATE {$table} SET qr_login_token = ? WHERE id = ? AND (qr_login_token IS NULL OR qr_login_token = '')");
        $stmt->execute([$token, $id]);

        $recheck = $pdo->prepare("SELECT qr_login_token FROM {$table} WHERE id = ? LIMIT 1");
        $recheck->execute([$id]);
        $row = $recheck->fetch();
        return trim((string) ($row['qr_login_token'] ?? $token));
    }

    public static function backfillMissingTokens(PDO $pdo, string $table): void
    {
        if (!in_array($table, ['admins', 'students'], true)) {
            return;
        }
        $stmt = $pdo->query("SELECT id FROM {$table} WHERE qr_login_token IS NULL OR qr_login_token = ''");
        $rows = $stmt ? $stmt->fetchAll() : [];
        if (!$rows) {
            return;
        }
        $upd = $pdo->prepare("UPDATE {$table} SET qr_login_token = ? WHERE id = ?");
        foreach ($rows as $row) {
            $upd->execute([self::generateToken(), (int) $row['id']]);
        }
    }
}
?>
