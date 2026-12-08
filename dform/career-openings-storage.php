<?php

function dform_read_career_openings()
{
    $directory = __DIR__ . '/data';
    $path = $directory . '/career-openings.json';
    if (!is_file($path)) {
        return [];
    }

    $lock = fopen($directory . '/career-openings.lock', 'r');
    if ($lock === false) {
        throw new RuntimeException('Unable to lock career openings storage.');
    }

    try {
        if (!flock($lock, LOCK_SH)) {
            throw new RuntimeException('Unable to lock career openings storage.');
        }
        if (!is_file($path)) {
            return [];
        }

        $contents = file_get_contents($path);
        if ($contents === false) {
            throw new RuntimeException('Unable to read career openings.');
        }

        $openings = json_decode($contents, true);
        if (json_last_error() !== JSON_ERROR_NONE || !is_array($openings)) {
            throw new RuntimeException('Career openings data is invalid.');
        }

        foreach ($openings as $opening) {
            if (!is_array($opening)) {
                throw new RuntimeException('Career openings data is invalid.');
            }
        }

        return array_values($openings);
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function dform_write_career_openings(array $openings)
{
    $directory = __DIR__ . '/data';
    if (!is_dir($directory) && !mkdir($directory, 0750, true) && !is_dir($directory)) {
        throw new RuntimeException('Unable to create career openings storage.');
    }

    $path = $directory . '/career-openings.json';
    $lock = fopen($directory . '/career-openings.lock', 'c');
    if ($lock === false) {
        throw new RuntimeException('Unable to lock career openings storage.');
    }

    $dataFile = false;
    try {
        if (!flock($lock, LOCK_EX)) {
            throw new RuntimeException('Unable to lock career openings storage.');
        }

        $json = json_encode($openings, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($json === false) {
            throw new RuntimeException('Unable to encode career openings.');
        }

        $dataFile = fopen($path, 'c');
        if ($dataFile === false) {
            throw new RuntimeException('Unable to open career openings storage.');
        }
        $contents = $json . PHP_EOL;
        if (!ftruncate($dataFile, 0) || !rewind($dataFile)) {
            throw new RuntimeException('Unable to prepare career openings storage.');
        }

        $written = 0;
        $length = strlen($contents);
        while ($written < $length) {
            $bytesWritten = fwrite($dataFile, substr($contents, $written));
            if ($bytesWritten === false || $bytesWritten === 0) {
                throw new RuntimeException('Unable to save career openings.');
            }
            $written += $bytesWritten;
        }
        if (!fflush($dataFile)) {
            throw new RuntimeException('Unable to save career openings.');
        }
    } finally {
        if ($dataFile !== false) {
            fclose($dataFile);
        }
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}
