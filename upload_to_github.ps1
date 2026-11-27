$ErrorActionPreference = "Continue"

Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  FamilyVault - Push to New/Existing GitHub Repo   " -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Error "Git is not installed or not in your system PATH! Install Git from https://git-scm.com/"
    exit 1
}

# 2. Prompt for Repo URL
$defaultUrl = "https://github.com/Mohit007Jahan/FamilyVault.git"
$prompt = Read-Host "Enter your GitHub Repository URL [Press Enter for default: $defaultUrl]"
$repoUrl = if ([string]::IsNullOrWhiteSpace($prompt)) { $defaultUrl } else { $prompt.Trim() }

Write-Host "`nTarget Repository: $repoUrl" -ForegroundColor Yellow

# 3. Optimize Git Buffer & Set Remote
Write-Host "`n[1/5] Configuring Git network buffer and remote URL..." -ForegroundColor Yellow
git config http.postBuffer 524288000
git config http.lowSpeedLimit 0
git config http.lowSpeedTime 999999
git branch -M main 2>$null

git remote remove origin 2>$null
git remote add origin $repoUrl

# 4. Stage
Write-Host "[2/5] Staging all project source files (git add .)..." -ForegroundColor Yellow
git add .

# 5. Commit
Write-Host "[3/5] Creating complete project commit..." -ForegroundColor Yellow
git commit -m "feat: complete sovereign FamilyVault platform, native mobile apps, and documentation" 2>$null

# 6. Push with --force to overwrite any GitHub-generated placeholder README
Write-Host "[4/5] Uploading entire project to GitHub (git push -u origin main --force)..." -ForegroundColor Yellow
git push -u origin main --force

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n===================================================" -ForegroundColor Green
    Write-Host "  SUCCESS! 100% of FamilyVault Uploaded to GitHub! " -ForegroundColor Green
    Write-Host "===================================================" -ForegroundColor Green
    Write-Host "View your repository online at:" -ForegroundColor Cyan
    Write-Host "  $repoUrl`n" -ForegroundColor Green
} else {
    Write-Host "`n[ERROR] Git push failed. If GitHub prompts for a password, enter your Personal Access Token with 'repo' scope." -ForegroundColor Red
}
