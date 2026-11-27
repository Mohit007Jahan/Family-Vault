@echo off
setlocal
echo ===================================================
echo   FamilyVault iOS IPA Build System (CMD)
echo ===================================================

node scripts\build_ipa.js %*
if errorlevel 1 (
    echo [ERROR] IPA build failed with code %errorlevel%!
    exit /b %errorlevel%
)
