@echo off
setlocal enabledelayedexpansion

echo ===================================================
echo   FamilyVault - Push to New/Existing GitHub Repo
echo ===================================================
echo.

:: 1. Verify Git availability
where git >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Git is not installed or not in your system PATH!
    echo Please install Git for Windows from https://git-scm.com/
    pause
    exit /b 1
)

:: 2. Ask user for their GitHub Repository URL
echo Enter your GitHub Repository URL (e.g. https://github.com/YourUsername/YourRepoName.git):
set /p REPO_URL="Repository URL [Press Enter for default: https://github.com/Mohit007Jahan/FamilyVault.git]: "

if "%REPO_URL%"=="" (
    set "REPO_URL=https://github.com/Mohit007Jahan/FamilyVault.git"
)

echo.
echo Target Repository: %REPO_URL%
echo.

:: 3. Configure Git settings and remote
echo [1/5] Configuring Git network buffer and branch...
git config http.postBuffer 524288000
git config http.lowSpeedLimit 0
git config http.lowSpeedTime 999999
git branch -M main >nul 2>&1

:: Set or update origin remote
git remote remove origin >nul 2>&1
git remote add origin %REPO_URL%

:: 4. Stage all files
echo [2/5] Staging all project source files (git add .)...
git add .

:: 5. Commit all files
echo [3/5] Creating complete project commit...
git commit -m "feat: complete sovereign FamilyVault platform, native mobile apps, and documentation" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Working tree clean or already committed.
)

:: 6. Push to remote with --force to overwrite any GitHub-generated default README
echo [4/5] Uploading entire project to GitHub (git push -u origin main --force)...
git push -u origin main --force
if errorlevel 1 (
    echo.
    echo ===================================================
    echo [ERROR] Git push encountered an authentication or network error!
    echo ===================================================
    echo Common solutions:
    echo  1. If GitHub asks for a password, use a GitHub Personal Access Token (Classic)
    echo     with 'repo' permissions: https://github.com/settings/tokens
    echo  2. Ensure your GitHub account has write access to %REPO_URL%
    echo.
    pause
    exit /b 1
)

echo.
echo ===================================================
echo   SUCCESS! 100%% of FamilyVault Uploaded to GitHub!
echo ===================================================
echo View your repository now at:
echo   %REPO_URL%
echo.
pause
