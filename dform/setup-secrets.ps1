
$ErrorActionPreference = "Stop"

# ==========================================
# DFORM - Cloudflare Worker Secret Setup
# ==========================================

$Worker = "dform-webpages"

Write-Host "Generating secure session secret..." -ForegroundColor Cyan

# Generate cryptographically secure 64-byte secret
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 64
$rng.GetBytes($bytes)
$rng.Dispose()

$SessionSecret = [BitConverter]::ToString($bytes).Replace("-", "").ToLower()

# ==========================================
# CONFIGURATION
# Replace placeholders with NEW credentials
# ==========================================

$Secrets = [ordered]@{
    SMTP_HOST             = "smtp.gmail.com"
    SMTP_PORT             = "587"
    SMTP_USERNAME         = "dform.arch@gmail.com"
    SMTP_PASSWORD         = "ntpm atsy lqhf crbc"

    CONTACT_RECEIVER      = "dform.arch@gmail.com"
    APPOINTMENT_RECEIVER  = "dform.arch@gmail.com"
    CAREER_RECEIVER       = "dform.arch@gmail.com"

    CAREER_ADMIN_USERNAME = "dform.arch@gmail.com"
    CAREER_ADMIN_PASSWORD = "Dform@123"

    SESSION_SECRET        = $SessionSecret
}

# ==========================================
# VALIDATE CONFIGURATION
# ==========================================

foreach ($name in $Secrets.Keys) {
    if ([string]::IsNullOrWhiteSpace($Secrets[$name])) {
        throw "Missing value for $name"
    }
}

if ($Secrets.SMTP_PASSWORD -eq "PASTE_NEW_GMAIL_APP_PASSWORD" -or
    $Secrets.CAREER_ADMIN_PASSWORD -eq "PASTE_NEW_ADMIN_PASSWORD") {
    throw "Replace the password placeholders before running."
}

# ==========================================
# UPLOAD SECRETS TO CLOUDFLARE
# ==========================================

Write-Host "`nUploading secrets to Cloudflare..." -ForegroundColor Yellow

foreach ($name in $Secrets.Keys) {

    Write-Host "Uploading: $name" -ForegroundColor Cyan

    $value = [string]$Secrets[$name]

    $value | npx wrangler secret put $name --name $Worker

    if ($LASTEXITCODE -ne 0) {
        throw "Failed uploading secret: $name"
    }
}

# ==========================================
# VERIFY SECRET NAMES
# ==========================================

Write-Host "`nVerifying Cloudflare secrets..." -ForegroundColor Yellow

npx wrangler secret list --name $Worker

if ($LASTEXITCODE -ne 0) {
    throw "Unable to list Worker secrets."
}

# ==========================================
# DEPLOY WORKER
# ==========================================

Write-Host "`nDeploying DFORM Worker..." -ForegroundColor Yellow

npx wrangler deploy

if ($LASTEXITCODE -ne 0) {
    throw "Worker deployment failed."
}

Write-Host "`n====================================" -ForegroundColor Green
Write-Host "DFORM Worker deployment successful!" -ForegroundColor Green
Write-Host "Worker: $Worker" -ForegroundColor Green
Write-Host "URL: https://www.dform.co.in" -ForegroundColor Green
Write-Host "Admin: https://www.dform.co.in/career-admin/" -ForegroundColor Green
Write-Host "====================================" -ForegroundColor Green
