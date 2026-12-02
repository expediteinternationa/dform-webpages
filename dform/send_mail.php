<?php
use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception;

require 'src/Exception.php';
require 'src/PHPMailer.php';
require 'src/SMTP.php';
require_once __DIR__ . '/load-env.php';

if ($_SERVER["REQUEST_METHOD"] == "POST") {

    $name    = strip_tags(trim($_POST["name"]));
    $email   = filter_var(trim($_POST["email"]), FILTER_SANITIZE_EMAIL);
    $subject = strip_tags(trim($_POST["subject"]));
    $message = trim($_POST["message"]);

    if (empty($name) || empty($message) || !filter_var($email, FILTER_VALIDATE_EMAIL) || empty($subject)) {
        http_response_code(400);
        echo "Please fill in all fields correctly.";
        exit;
    }

    $mail = new PHPMailer(true);
    $mail->SMTPDebug = 0;   // 0 = no output, 1 = errors only, 2 = full debug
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
        $mail->Host       = $smtpHost;
        $mail->SMTPAuth   = true;
        $mail->Username   = $smtpUsername;
        $mail->Password   = $smtpPassword;
        $mail->SMTPSecure = $smtpEncryption;
        $mail->Port       = $smtpPort;

        // Recipients
        $mail->setFrom($smtpUsername, 'DFORM Website');
        $mail->addReplyTo($email, $name);
        $mail->addAddress(getenv('CONTACT_RECEIVER') ?: $smtpUsername);

        // Content
        $mail->isHTML(false);
        $mail->Subject = "New contact from $name: $subject";
        $mail->Body    = "Name: $name\nEmail: $email\nSubject: $subject\n\nMessage:\n$message";

        $mail->send();
        http_response_code(200);
        // echo "Thank you! Your message has been sent.";

        echo '
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta http-equiv="refresh" content="3;url=contact.html">
            <title>Success</title>
        </head>
        <body style="font-family:Arial;text-align:center;margin-top:100px;">
            <h2>Thank you! Your message has been sent.</h2>
            <p>Redirecting to the contact page...</p>
        </body>
        </html>';
        exit;
        
    } catch (Exception $e) {
        http_response_code(500);
        echo "Message could not be sent. Error: {$mail->ErrorInfo}";
    }
} else {
    http_response_code(403);
    echo "There was a problem with your submission.";
}
?>