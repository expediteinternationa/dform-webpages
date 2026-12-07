<?php

$envFile = __DIR__ . '/.env';

if (!is_file($envFile)) {
    return;
}

$lines = file($envFile, FILE_IGNORE_NEW_LINES);
if ($lines === false) {
    throw new RuntimeException('Unable to read the local .env file.');
}

foreach ($lines as $line) {
    $line = trim($line);
    if ($line === '' || $line[0] === '#') {
        continue;
    }

    $separator = strpos($line, '=');
    if ($separator === false) {
        throw new RuntimeException('Invalid entry in the local .env file.');
    }

    $name = trim(substr($line, 0, $separator));
    $value = trim(substr($line, $separator + 1));

    if (!preg_match('/\A[A-Za-z_][A-Za-z0-9_]*\z/', $name)) {
        throw new RuntimeException('Invalid variable name in the local .env file.');
    }

    if (strlen($value) >= 2 &&
        (($value[0] === '"' && substr($value, -1) === '"') ||
        ($value[0] === "'" && substr($value, -1) === "'"))) {
        $value = substr($value, 1, -1);
    }

    if (getenv($name) === false) {
        putenv($name . '=' . $value);
        $_ENV[$name] = $value;
    }
}
