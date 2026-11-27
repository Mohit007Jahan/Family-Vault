Add-Type -AssemblyName System.Drawing
$srcPath = "G:\GUB\FamilyVault\Logo\icon.png"
$srcImg = [System.Drawing.Image]::FromFile($srcPath)

Copy-Item -Path $srcPath -Destination "G:\GUB\FamilyVault\apps\mobile\src\assets\icon.png" -Force
Copy-Item -Path "G:\GUB\FamilyVault\Logo\FamilyVault.png" -Destination "G:\GUB\FamilyVault\apps\mobile\src\assets\logo.png" -Force

$sizes = @{
    "mipmap-mdpi" = 48
    "mipmap-hdpi" = 72
    "mipmap-xhdpi" = 96
    "mipmap-xxhdpi" = 144
    "mipmap-xxxhdpi" = 192
}

$baseRes = "G:\GUB\FamilyVault\apps\mobile\android\app\src\main\res"

foreach ($folder in $sizes.Keys) {
    $size = $sizes[$folder]
    $targetDir = Join-Path $baseRes $folder
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($srcImg, 0, 0, $size, $size)
    $g.Dispose()

    $launcherPath = Join-Path $targetDir "ic_launcher.png"
    $roundPath = Join-Path $targetDir "ic_launcher_round.png"
    $bmp.Save($launcherPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Save($roundPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "Generated $folder icon"
}

$srcImg.Dispose()

$anydpi = Join-Path $baseRes "mipmap-anydpi-v26"
if (Test-Path $anydpi) {
    Remove-Item -Recurse -Force $anydpi
    Write-Host "Removed mipmap-anydpi-v26"
}

$fg = Join-Path $baseRes "drawable\ic_launcher_foreground.xml"
if (Test-Path $fg) {
    Remove-Item -Force $fg
    Write-Host "Removed ic_launcher_foreground.xml"
}

Write-Host "Logo successfully restored to original!"
