@echo off
set "JAVA_HOME=C:\Program Files\Java\jdk-19"
set "PATH=C:\Program Files\Java\jdk-19\bin;%PATH%"
set _JAVA_OPTIONS=
set JAVA_TOOL_OPTIONS=
echo === Assembling Release APK with Gradle ===
cd /d "G:\GUB\FamilyVault\apps\mobile\android"
call gradlew.bat --stop
call gradlew.bat assembleRelease -x lint --console=plain
if errorlevel 1 (
    echo Gradle build failed with code %errorlevel%
    exit /b %errorlevel%
)
cd /d "G:\GUB\FamilyVault"
node -e "const fs=require('fs'); const candidates=['apps/mobile/android/app/build/outputs/apk/release/FamilyVault.apk','apps/mobile/android/app/build/outputs/apk/release/app-release.apk']; for(const c of candidates){ if(fs.existsSync(c)){ fs.copyFileSync(c, 'FamilyVault.apk'); console.log('Copied ' + c + ' to FamilyVault.apk'); break; } }"
node scripts/check_apk.js
