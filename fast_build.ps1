param (
    [switch]$ApkOnly,
    [switch]$Quick,
    [switch]$BundleOnly,
    [switch]$Ipa,
    [switch]$All
)

$ErrorActionPreference = "Stop"

if ($Ipa) {
    node scripts\build_ipa.js
    exit $LASTEXITCODE
}

if ($All) {
    node scripts\build_all.js
    exit $LASTEXITCODE
}
$startTime = Get-Date

Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  FamilyVault Fast Incremental Build System (PS)  " -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan

$env:JAVA_HOME = "C:\Program Files\Java\jdk-19"
$env:PATH = "C:\Program Files\Java\jdk-19\bin;" + $env:PATH
$env:_JAVA_OPTIONS = ""
$env:JAVA_TOOL_OPTIONS = ""

$skipBundle = $ApkOnly -or $Quick

if (-not $skipBundle) {
    Write-Host "[1/3] Compiling TypeScript across all 9 packages..." -ForegroundColor Yellow
    npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Error "TypeScript compilation failed!"
        exit $LASTEXITCODE
    }

    Write-Host "[2/3] Building Android JS bundle & applying polyfills..." -ForegroundColor Yellow
    node scripts\build_bundles.js android
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Metro bundling failed!"
        exit $LASTEXITCODE
    }

    node scripts\patch-bundles.js
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Polyfill patching failed!"
        exit $LASTEXITCODE
    }

    if ($BundleOnly) {
        Write-Host "[FastBuild] Bundle generated and patched successfully (--BundleOnly)." -ForegroundColor Green
        return
    }
} else {
    Write-Host "[FastBuild] Skipping JS bundling (-ApkOnly / -Quick)." -ForegroundColor Green
}

Write-Host "[3/3] Compiling Release APK with warm Gradle daemon..." -ForegroundColor Yellow
$androidDir = "G:\GUB\FamilyVault\apps\mobile\android"
Set-Location $androidDir

& .\gradlew.bat assembleRelease -x lint --daemon --console=plain
if ($LASTEXITCODE -ne 0) {
    Set-Location "G:\GUB\FamilyVault"
    Write-Error "Gradle build failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

Set-Location "G:\GUB\FamilyVault"

$possibleApks = @(
    "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk\release\FamilyVault.apk",
    "G:\GUB\FamilyVault\apps\mobile\android\app\build\outputs\apk\release\app-release.apk"
)

$foundApk = $null
foreach ($apk in $possibleApks) {
    if (Test-Path $apk) {
        $foundApk = $apk
        break
    }
}

if ($foundApk) {
    $dest = "G:\GUB\FamilyVault\FamilyVault.apk"
    Copy-Item -Path $foundApk -Destination $dest -Force
    node scripts\check_apk.js
} else {
    Write-Error "Could not find assembled APK in outputs directory!"
}

$elapsed = (Get-Date) - $startTime
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  Fast Build Complete in $($elapsed.ToString('mm\:ss'))!" -ForegroundColor Green
Write-Host "===================================================" -ForegroundColor Cyan
