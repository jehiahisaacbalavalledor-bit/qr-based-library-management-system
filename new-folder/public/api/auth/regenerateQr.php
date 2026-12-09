<?php
/**
 * QR Pass Regeneration Disabled Endpoint
 * QR Passes are permanent with no expiration so printed passes stay valid indefinitely.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../../../backend/helpers/AuthGuard.php';

AuthGuard::requireAuth(['admin', 'student']);

http_response_code(410);
echo json_encode([
    'status'  => 'error',
    'message' => 'QR Passes are permanent and have no expiration; regeneration is disabled.'
]);
