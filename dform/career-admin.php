<?php

require_once __DIR__ . '/load-env.php';
require_once __DIR__ . '/career-openings-storage.php';

session_name('DFORMCAREERSESSID');
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

$configuredUsername = getenv('CAREER_ADMIN_USERNAME') ?: '';
$configuredPassword = getenv('CAREER_ADMIN_PASSWORD') ?: '';
$isConfigured = $configuredUsername !== '' && $configuredPassword !== '';
$isAuthenticated = $isConfigured && !empty($_SESSION['career_admin']);
$errorMessage = '';

if (empty($_SESSION['career_admin_csrf'])) {
    $_SESSION['career_admin_csrf'] = bin2hex(random_bytes(32));
}

function career_admin_escape($value)
{
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $submittedToken = $_POST['csrf_token'] ?? '';
    if (!is_string($submittedToken) || !hash_equals($_SESSION['career_admin_csrf'], $submittedToken)) {
        http_response_code(400);
        $errorMessage = 'Your session expired. Refresh the page and try again.';
    } else {
        $action = $_POST['action'] ?? '';
        if ($action === 'login') {
            $username = $_POST['username'] ?? '';
            $password = $_POST['password'] ?? '';
            if (!$isConfigured) {
                $errorMessage = 'Admin login is not configured. Add CAREER_ADMIN_USERNAME and CAREER_ADMIN_PASSWORD to the server .env file.';
            } elseif (
                is_string($username) &&
                is_string($password) &&
                hash_equals($configuredUsername, $username) &&
                hash_equals($configuredPassword, $password)
            ) {
                session_regenerate_id(true);
                $_SESSION['career_admin'] = true;
                $_SESSION['career_admin_csrf'] = bin2hex(random_bytes(32));
                header('Location: career-admin.php');
                exit;
            } else {
                $errorMessage = 'The username or password is incorrect.';
            }
        } elseif ($action === 'logout' && $isAuthenticated) {
            $_SESSION = [];
            session_regenerate_id(true);
            header('Location: career-admin.php');
            exit;
        } elseif (!$isAuthenticated) {
            http_response_code(403);
            $errorMessage = 'Please sign in to manage job openings.';
        } elseif ($action === 'save') {
            $id = $_POST['id'] ?? '';
            $title = trim(is_string($_POST['title'] ?? null) ? $_POST['title'] : '');
            $location = trim(is_string($_POST['location'] ?? null) ? $_POST['location'] : '');
            $employmentType = trim(is_string($_POST['employment_type'] ?? null) ? $_POST['employment_type'] : '');
            $description = trim(is_string($_POST['description'] ?? null) ? $_POST['description'] : '');
            $active = isset($_POST['active']);

            if (!is_string($id) || ($id !== '' && !preg_match('/\A[a-f0-9]{32}\z/', $id))) {
                $errorMessage = 'The opening identifier is invalid.';
            } elseif ($title === '' || strlen($title) > 100) {
                $errorMessage = 'Enter a job title of up to 100 characters.';
            } elseif ($location === '' || strlen($location) > 120) {
                $errorMessage = 'Enter a location of up to 120 characters.';
            } elseif ($employmentType === '' || strlen($employmentType) > 60) {
                $errorMessage = 'Enter an employment type of up to 60 characters.';
            } elseif ($description === '' || strlen($description) > 5000) {
                $errorMessage = 'Enter a description of up to 5,000 characters.';
            } else {
                try {
                    $openings = dform_read_career_openings();
                    $existingIndex = null;
                    if ($id !== '') {
                        foreach ($openings as $index => $opening) {
                            if (($opening['id'] ?? '') === $id) {
                                $existingIndex = $index;
                                break;
                            }
                        }
                        if ($existingIndex === null) {
                            throw new RuntimeException('The opening to edit could not be found.');
                        }
                    } else {
                        $id = bin2hex(random_bytes(16));
                    }

                    $record = [
                        'id' => $id,
                        'title' => $title,
                        'location' => $location,
                        'employment_type' => $employmentType,
                        'description' => $description,
                        'active' => $active,
                        'created_at' => $existingIndex === null
                            ? gmdate('c')
                            : ($openings[$existingIndex]['created_at'] ?? gmdate('c')),
                    ];
                    if ($existingIndex === null) {
                        array_unshift($openings, $record);
                    } else {
                        $openings[$existingIndex] = $record;
                    }
                    dform_write_career_openings(array_values($openings));
                    header('Location: career-admin.php?saved=1');
                    exit;
                } catch (RuntimeException $exception) {
                    error_log($exception->getMessage());
                    $errorMessage = 'Unable to save this opening. Check that the server can write to the data folder.';
                }
            }
        } elseif ($action === 'delete') {
            $id = $_POST['id'] ?? '';
            if (!is_string($id) || !preg_match('/\A[a-f0-9]{32}\z/', $id)) {
                $errorMessage = 'The opening identifier is invalid.';
            } else {
                try {
                    $openings = dform_read_career_openings();
                    $remainingOpenings = array_values(array_filter($openings, function ($opening) use ($id) {
                        return ($opening['id'] ?? '') !== $id;
                    }));
                    if (count($remainingOpenings) === count($openings)) {
                        $errorMessage = 'The opening could not be found.';
                    } else {
                        dform_write_career_openings($remainingOpenings);
                        header('Location: career-admin.php?deleted=1');
                        exit;
                    }
                } catch (RuntimeException $exception) {
                    error_log($exception->getMessage());
                    $errorMessage = 'Unable to delete this opening.';
                }
            }
        } else {
            http_response_code(400);
            $errorMessage = 'The requested action is not supported.';
        }
    }
}

$openings = [];
$formValues = [
    'id' => '',
    'title' => '',
    'location' => '',
    'employment_type' => 'Full-time',
    'description' => '',
    'active' => true,
];

if ($isAuthenticated) {
    try {
        $openings = dform_read_career_openings();
    } catch (RuntimeException $exception) {
        error_log($exception->getMessage());
        $errorMessage = 'Unable to read openings. Check the data folder and its permissions.';
    }

    $editId = $_GET['edit'] ?? '';
    if (is_string($editId) && $editId !== '') {
        foreach ($openings as $opening) {
            if (($opening['id'] ?? '') === $editId) {
                $formValues = array_merge($formValues, $opening);
                break;
            }
        }
        if ($formValues['id'] === '') {
            $errorMessage = 'The opening to edit could not be found.';
        }
    } elseif ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['action'] ?? '') === 'save' && $errorMessage !== '') {
        $formValues['id'] = is_string($_POST['id'] ?? null) ? $_POST['id'] : '';
        $formValues['title'] = is_string($_POST['title'] ?? null) ? $_POST['title'] : '';
        $formValues['location'] = is_string($_POST['location'] ?? null) ? $_POST['location'] : '';
        $formValues['employment_type'] = is_string($_POST['employment_type'] ?? null) ? $_POST['employment_type'] : '';
        $formValues['description'] = is_string($_POST['description'] ?? null) ? $_POST['description'] : '';
        $formValues['active'] = isset($_POST['active']);
    }
}

$csrfToken = career_admin_escape($_SESSION['career_admin_csrf']);
$pageNotice = isset($_GET['saved']) ? 'Opening saved.' : (isset($_GET['deleted']) ? 'Opening deleted.' : '');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Manage Career Openings - DFORM</title>
    <link href="css/bootstrap.min.css" rel="stylesheet">
    <link href="css/style.css?v=6" rel="stylesheet">
</head>
<body>
    <main class="container py-5">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
            <div>
                <h1 class="mb-1">Career Openings</h1>
                <p class="mb-0">Manage the roles displayed on the public Career page.</p>
            </div>
            <a class="btn btn-outline-primary" href="career.html?v=2">View Career page</a>
        </div>

        <?php if ($pageNotice !== ''): ?>
            <div class="alert alert-success" role="status"><?= career_admin_escape($pageNotice) ?></div>
        <?php endif; ?>
        <?php if ($errorMessage !== ''): ?>
            <div class="alert alert-danger" role="alert"><?= career_admin_escape($errorMessage) ?></div>
        <?php endif; ?>

        <?php if (!$isConfigured): ?>
            <div class="alert alert-warning" role="alert">
                Add <code>CAREER_ADMIN_USERNAME</code> and <code>CAREER_ADMIN_PASSWORD</code> to the server's private
                <code>.env</code> file before signing in.
            </div>
        <?php elseif (!$isAuthenticated): ?>
            <div class="row justify-content-center">
                <div class="col-md-6 col-lg-5">
                    <form class="bg-light p-4" method="post" action="career-admin.php">
                        <input type="hidden" name="csrf_token" value="<?= $csrfToken ?>">
                        <input type="hidden" name="action" value="login">
                        <div class="mb-3">
                            <label class="form-label" for="username">Username</label>
                            <input class="form-control" id="username" name="username" type="text" autocomplete="username" required>
                        </div>
                        <div class="mb-3">
                            <label class="form-label" for="password">Password</label>
                            <input class="form-control" id="password" name="password" type="password" autocomplete="current-password" required>
                        </div>
                        <button class="btn btn-primary w-100" type="submit">Sign in</button>
                    </form>
                </div>
            </div>
        <?php else: ?>
            <div class="d-flex justify-content-end mb-4">
                <form method="post" action="career-admin.php">
                    <input type="hidden" name="csrf_token" value="<?= $csrfToken ?>">
                    <input type="hidden" name="action" value="logout">
                    <button class="btn btn-outline-secondary" type="submit">Sign out</button>
                </form>
            </div>

            <section class="bg-light p-4 p-lg-5 mb-5">
                <h2 class="h3 mb-4"><?= $formValues['id'] !== '' ? 'Edit opening' : 'Add an opening' ?></h2>
                <form method="post" action="career-admin.php">
                    <input type="hidden" name="csrf_token" value="<?= $csrfToken ?>">
                    <input type="hidden" name="action" value="save">
                    <input type="hidden" name="id" value="<?= career_admin_escape($formValues['id']) ?>">
                    <div class="row g-3">
                        <div class="col-md-6">
                            <label class="form-label" for="title">Job title</label>
                            <input class="form-control" id="title" name="title" maxlength="100" required value="<?= career_admin_escape($formValues['title']) ?>">
                        </div>
                        <div class="col-md-6">
                            <label class="form-label" for="location">Location</label>
                            <input class="form-control" id="location" name="location" maxlength="120" required value="<?= career_admin_escape($formValues['location']) ?>">
                        </div>
                        <div class="col-md-6">
                            <label class="form-label" for="employment_type">Employment type</label>
                            <input class="form-control" id="employment_type" name="employment_type" maxlength="60" required value="<?= career_admin_escape($formValues['employment_type']) ?>">
                        </div>
                        <div class="col-12">
                            <label class="form-label" for="description">Requirements and details</label>
                            <textarea class="form-control" id="description" name="description" rows="6" maxlength="5000" required><?= career_admin_escape($formValues['description']) ?></textarea>
                        </div>
                        <div class="col-12">
                            <div class="form-check">
                                <input class="form-check-input" id="active" name="active" type="checkbox" value="1" <?= !empty($formValues['active']) ? 'checked' : '' ?>>
                                <label class="form-check-label" for="active">Publish this opening on the Career page</label>
                            </div>
                        </div>
                        <div class="col-12 d-flex flex-wrap gap-2">
                            <button class="btn btn-primary" type="submit"><?= $formValues['id'] !== '' ? 'Save changes' : 'Publish opening' ?></button>
                            <?php if ($formValues['id'] !== ''): ?>
                                <a class="btn btn-outline-secondary" href="career-admin.php">Cancel editing</a>
                            <?php endif; ?>
                        </div>
                    </div>
                </form>
            </section>

            <section>
                <h2 class="h3 mb-3">Current and unpublished openings</h2>
                <?php if (count($openings) === 0): ?>
                    <p>No openings have been added yet.</p>
                <?php else: ?>
                    <div class="table-responsive">
                        <table class="table table-bordered align-middle">
                            <thead>
                                <tr>
                                    <th scope="col">Position</th>
                                    <th scope="col">Location</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                <?php foreach ($openings as $opening): ?>
                                    <tr>
                                        <td><?= career_admin_escape($opening['title'] ?? '') ?></td>
                                        <td><?= career_admin_escape($opening['location'] ?? '') ?></td>
                                        <td><?= !empty($opening['active']) ? 'Published' : 'Unpublished' ?></td>
                                        <td>
                                            <div class="d-flex flex-wrap gap-2">
                                                <a class="btn btn-sm btn-outline-primary" href="career-admin.php?edit=<?= rawurlencode((string) ($opening['id'] ?? '')) ?>">Edit</a>
                                                <form method="post" action="career-admin.php" onsubmit="return confirm('Delete this opening?');">
                                                    <input type="hidden" name="csrf_token" value="<?= $csrfToken ?>">
                                                    <input type="hidden" name="action" value="delete">
                                                    <input type="hidden" name="id" value="<?= career_admin_escape($opening['id'] ?? '') ?>">
                                                    <button class="btn btn-sm btn-outline-danger" type="submit">Delete</button>
                                                </form>
                                            </div>
                                        </td>
                                    </tr>
                                <?php endforeach; ?>
                            </tbody>
                        </table>
                    </div>
                <?php endif; ?>
            </section>
        <?php endif; ?>
    </main>
</body>
</html>
