param (
    [string]$SourceLogo = "g:\GUB\FamilyVault\Logo\FamilyVault.png",
    [string]$AndroidRes = "g:\GUB\FamilyVault\apps\mobile\android\app\src\main\res",
    [string]$IosDir = "g:\GUB\FamilyVault\apps\mobile\ios\FamilyVault\Images.xcassets\AppIcon.appiconset"
)

Add-Type -AssemblyName System.Drawing

$srcImg = [System.Drawing.Bitmap]::FromFile($SourceLogo)
Write-Host "Source image loaded: $($srcImg.Width)x$($srcImg.Height)"

function Resize-Image {
    param(
        [System.Drawing.Bitmap]$img,
        [int]$width,
        [int]$height,
        [string]$destPath
    )
    $dir = [System.IO.Path]::GetDirectoryName($destPath)
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    
    $destBitmap = New-Object System.Drawing.Bitmap $width, $height
    $graphics = [System.Drawing.Graphics]::FromImage($destBitmap)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    
    $graphics.DrawImage($img, 0, 0, $width, $height)
    $destBitmap.Save($destPath, [System.Drawing.Imaging.ImageFormat]::Png)
    
    $graphics.Dispose()
    $destBitmap.Dispose()
    Write-Host "Generated: $destPath ($width x $height)"
}

# Android Icons
$androidDensities = @{
    "mipmap-mdpi" = 48
    "mipmap-hdpi" = 72
    "mipmap-xhdpi" = 96
    "mipmap-xxhdpi" = 144
    "mipmap-xxxhdpi" = 192
}

foreach ($density in $androidDensities.Keys) {
    $size = $androidDensities[$density]
    $outPath = Join-Path $AndroidRes "$density\ic_launcher.png"
    $outRoundPath = Join-Path $AndroidRes "$density\ic_launcher_round.png"
    Resize-Image -img $srcImg -width $size -height $size -destPath $outPath
    Resize-Image -img $srcImg -width $size -height $size -destPath $outRoundPath
}

# Android Store Icon (512x512)
$playStoreIcon = Join-Path $AndroidRes "drawable\ic_launcher_store.png"
Resize-Image -img $srcImg -width 512 -height 512 -destPath $playStoreIcon

# iOS Icons
$iosIcons = @{
    "icon-20@2x.png" = 40
    "icon-20@3x.png" = 60
    "icon-29@2x.png" = 58
    "icon-29@3x.png" = 87
    "icon-40@2x.png" = 80
    "icon-40@3x.png" = 120
    "icon-60@2x.png" = 120
    "icon-60@3x.png" = 180
    "icon-1024.png"  = 1024
}

foreach ($filename in $iosIcons.Keys) {
    $size = $iosIcons[$filename]
    $outPath = Join-Path $IosDir $filename
    Resize-Image -img $srcImg -width $size -height $size -destPath $outPath
}

$srcImg.Dispose()
Write-Host "All Android and iOS icons successfully generated from FamilyVault.png!"
