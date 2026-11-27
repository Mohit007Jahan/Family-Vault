@echo off
set "JAVA_HOME=C:\Program Files\Java\jdk-19"
set "PATH=C:\Program Files\Java\jdk-19\bin;%PATH%"
set _JAVA_OPTIONS=
set JAVA_TOOL_OPTIONS=

echo ===================================================
echo   FamilyVault Fast Incremental Build System
echo ===================================================

set "ARG=%~1"

if "%ARG%"=="--ipa" (
    call node scripts\build_ipa.js %2 %3
    exit /b %errorlevel%
)
if "%ARG%"=="--all" (
    call node scripts\build_all.js
    exit /b %errorlevel%
)

if "%ARG%"=="--apk-only" goto :BUILD_APK
if "%ARG%"=="--quick" goto :BUILD_APK

echo [1/3] Compiling TypeScript across all 9 packages...
call npm run build
if errorlevel 1 (
    echo [ERROR] TypeScript compilation failed!
    exit /b 1
)

echo [2/3] Building Android JS bundle and applying polyfills...
call node scripts\build_bundles.js android
if errorlevel 1 (
    echo [ERROR] Metro bundling failed!
    exit /b 1
)

call node scripts\patch-bundles.js
if errorlevel 1 (
    echo [ERROR] Polyfill patching failed!
    exit /b 1
)

if "%ARG%"=="--bundle-only" (
    echo [FastBuild] Bundle generated and patched successfully.
    goto :DONE
)

:BUILD_APK
echo [3/3] Compiling Release APK with warm Gradle daemon...
cd /d "G:\GUB\FamilyVault\apps\mobile\android"
call gradlew.bat assembleRelease -x lint --daemon --console=plain
if errorlevel 1 (
    echo [ERROR] Gradle build failed with code %errorlevel%!
    cd /d "G:\GUB\FamilyVault"
    exit /b %errorlevel%
)

cd /d "G:\GUB\FamilyVault"
node -e "const fs=require('fs'); const p='apps/mobile/android/app/build/outputs/apk/release/FamilyVault.apk'; if(fs.existsSync(p)){ fs.copyFileSync(p, 'FamilyVault.apk'); console.log('[FastBuild] Copied ' + p + ' -^> FamilyVault.apk'); }"
node scripts\check_apk.js

:DONE
echo ===================================================
echo   Fast Build Complete!
echo ===================================================
