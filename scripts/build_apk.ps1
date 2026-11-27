$ErrorActionPreference = "Stop"

Write-Host "=== Setting up Build Environment ==="
$env:JAVA_HOME = "C:\Program Files\Java\jdk-19"
$env:PATH = "C:\Program Files\Java\jdk-19\bin;" + $env:PATH
$env:_JAVA_OPTIONS = "-Xmx1024m -Xms128m -XX:+UseSerialGC"

Write-Host "Java version:"
& java -version

$androidDir = "G:\GUB\FamilyVault\apps\mobile\android"
Set-Location $androidDir

Write-Host "=== Assembling Release APK with Gradle ==="
& .\gradlew.bat assembleRelease -x lint --no-daemon --console=plain
if ($LASTEXITCODE -ne 0) {
    Write-Error "Gradle assembleRelease failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

$possibleApks = @(
    "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk\release\app-release.apk",
    "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk\release\FamilyVault.apk",
    "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk\release\FamilyVault-release.apk",
    "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk\release\app-release-unsigned.apk"
)

$foundApk = $null
foreach ($apk in $possibleApks) {
    if (Test-Path $apk) {
        $foundApk = $apk
        break
    }
}

if (-not $foundApk) {
    # Search recursively for newly built apk
    $built = Get-ChildItem -Path "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk" -Filter "*.apk" -Recurse | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($built) {
        $foundApk = $built.FullName
    }
}

if ($foundApk) {
    $dest = "G:\GUB\FamilyVault\FamilyVault.apk"
    Copy-Item -Path $foundApk -Destination $dest -Force
    $fileItem = Get-Item $dest
    $hash = Get-FileHash -Path $dest -Algorithm SHA256
    Write-Host "========================================="
    Write-Host "SUCCESS! Release APK successfully generated!"
    Write-Host "Output: $dest"
    Write-Host "Size: $([math]::Round($fileItem.Length / 1MB, 2)) MB ($($fileItem.Length) bytes)"
    Write-Host "SHA256: $($hash.Hash)"
    Write-Host "========================================="
} else {
    Write-Error "Could not find assembled APK in outputs directory!"
}
