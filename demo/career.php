<?php

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception;

require 'src/Exception.php';
require 'src/PHPMailer.php';
require 'src/SMTP.php';
require_once __DIR__ . '/load-env.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Location: career.html?v=2');
    exit;
}

$postMaxSize = trim(ini_get('post_max_size'));
$postMaxBytes = (int) $postMaxSize;
$postMaxUnit = strtolower(substr($postMaxSize, -1));
if ($postMaxUnit === 'g') {
    $postMaxBytes *= 1024 * 1024 * 1024;
} elseif ($postMaxUnit === 'm') {
    $postMaxBytes *= 1024 * 1024;
} elseif ($postMaxUnit === 'k') {
    $postMaxBytes *= 1024;
}

$contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
if ($postMaxBytes > 0 && $contentLength > $postMaxBytes) {
    http_response_code(413);
    die('The upload exceeds the server request limit. CV files must be 5 MB or smaller.');
}

$name = trim($_POST['name'] ?? '');
$email = trim($_POST['email'] ?? '');
$phone = trim($_POST['phone'] ?? '');
$positionInput = $_POST['position'] ?? '';
$position = is_string($positionInput) ? trim($positionInput) : '';

if ($name === '' || $phone === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    die('Please enter your name, valid email address and phone number.');
}

if ($position === '') {
    die('Please enter the position you are applying for.');
}

if (strlen($position) > 100) {
    die('The applied position must be 100 characters or fewer.');
}

if (!isset($_FILES['cv']) || $_FILES['cv']['error'] !== UPLOAD_ERR_OK) {
    die('Please attach your CV.');
}

$cv = $_FILES['cv'];
$allowedExtensions = ['doc', 'docx', 'pdf'];
$extension = strtolower(pathinfo($cv['name'], PATHINFO_EXTENSION));
$maxSize = 5 * 1024 * 1024;

if (!in_array($extension, $allowedExtensions, true)) {
    die('Only DOC, DOCX and PDF files are allowed.');
}

if ($cv['size'] > $maxSize) {
    die('The CV must not exceed 5 MB.');
}

$mail = new PHPMailer(true);

try {
    $smtpHost = getenv('SMTP_HOST') ?: 'smtp.gmail.com';
    $smtpUsername = getenv('SMTP_USERNAME') ?: '';
    $smtpPassword = getenv('SMTP_PASSWORD') ?: '';
    $smtpPort = (int) (getenv('SMTP_PORT') ?: 587);
    $smtpEncryption = PHPMailer::ENCRYPTION_STARTTLS;

    if ($smtpUsername === '' || $smtpPassword === '') {
        throw new Exception('SMTP credentials are not configured.');
    }

    $mail->isSMTP();
    $mail->Host = $smtpHost;
    $mail->SMTPAuth = true;
    $mail->Username = $smtpUsername;
    $mail->Password = $smtpPassword;
    $mail->SMTPSecure = $smtpEncryption;
    $mail->Port = $smtpPort;

    $mail->setFrom($smtpUsername, 'DFORM Career Application');
    $mail->addReplyTo($email, $name);
    $mail->addAddress(getenv('CAREER_RECEIVER') ?: 'info@dform.co.in');
    $mail->isHTML(true);
    $mail->Subject = 'New Career Application' . ($position !== '' ? ' - ' . $position : '');
    $mail->Body = '<h2>New Career Application</h2>' .
        '<p><strong>Name:</strong> ' . htmlspecialchars($name) . '</p>' .
        '<p><strong>Email:</strong> ' . htmlspecialchars($email) . '</p>' .
        '<p><strong>Phone Number:</strong> ' . htmlspecialchars($phone) . '</p>' .
        '<p><strong>Position:</strong> ' . htmlspecialchars($position !== '' ? $position : 'Not specified') . '</p>';
    $mail->addAttachment($cv['tmp_name'], $cv['name']);
    $mail->send();

    header('Location: career.html?v=2&application=submitted#career-application');
    exit;
} catch (Exception $e) {
    http_response_code(500);
    echo 'Unable to submit the application. Please try again later.';
}
