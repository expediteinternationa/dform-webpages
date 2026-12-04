<?php

require_once __DIR__ . '/career-openings-storage.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    header('Allow: GET');
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

try {
    $openings = array_values(array_map(function ($opening) {
        return [
            'id' => (string) ($opening['id'] ?? ''),
            'title' => (string) ($opening['title'] ?? ''),
            'location' => (string) ($opening['location'] ?? ''),
            'employment_type' => (string) ($opening['employment_type'] ?? ''),
            'description' => (string) ($opening['description'] ?? ''),
        ];
    }, array_filter(dform_read_career_openings(), function ($opening) {
        return !empty($opening['active']);
    })));

    echo json_encode(['openings' => $openings], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
} catch (RuntimeException $exception) {
    error_log($exception->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Career openings are temporarily unavailable.']);
}
