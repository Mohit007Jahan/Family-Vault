$adb = "C:\Android\sdk\platform-tools\adb.exe"
Write-Host "Waiting for emulator device..."
& $adb wait-for-device

Write-Host "Waiting for sys.boot_completed..."
$booted = $false
for ($i = 0; $i -lt 60; $i++) {
    $res = & $adb shell getprop sys.boot_completed
    if ($res.Trim() -eq "1") {
        $booted = $true
        Write-Host "Boot completed successfully!"
        break
    }
    Start-Sleep -Seconds 3
}

if (-not $booted) {
    Write-Host "Emulator failed to boot in time."
    exit 1
}

Write-Host "Clearing logcat..."
& $adb logcat -c

Write-Host "Installing FamilyVault.apk..."
& $adb install -r "FamilyVault.apk"

Write-Host "Launching com.familyvault/.MainActivity..."
& $adb shell am start -W -n com.familyvault/.MainActivity

Start-Sleep -Seconds 4

Write-Host "Dumping logcat errors..."
& $adb logcat -d AndroidRuntime:E ReactNative:E *:S > crash_log.txt
Get-Content crash_log.txt
