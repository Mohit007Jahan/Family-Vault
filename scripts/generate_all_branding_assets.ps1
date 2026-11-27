Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Bitmap]::FromFile('Logo/FamilyVault.png')

# Clean shield crop coordinates (180, 40, 1030, 770)
$shieldX = 180
$shieldY = 40
$shieldW = 1030
$shieldH = 770

# 512x512 Master Emblem
$dest512 = New-Object System.Drawing.Bitmap 512, 512
$g = [System.Drawing.Graphics]::FromImage($dest512)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

$bgColor = [System.Drawing.Color]::FromArgb(255, 4, 8, 20)
$g.Clear($bgColor)

$availSize = 512 - 32
$scale = [Math]::Min($availSize / $shieldW, $availSize / $shieldH)
$drawW = [int]($shieldW * $scale)
$drawH = [int]($shieldH * $scale)
$drawX = [int]((512 - $drawW) / 2)
$drawY = [int]((512 - $drawH) / 2)

$srcRect = New-Object System.Drawing.Rectangle $shieldX, $shieldY, $shieldW, $shieldH
$destRect = New-Object System.Drawing.Rectangle $drawX, $drawY, $drawW, $drawH
$g.DrawImage($src, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)

$emblemPath = 'apps/mobile/src/assets/logo.png'
$dest512.Save($emblemPath, [System.Drawing.Imaging.ImageFormat]::Png)
$dest512.Save('apps/mobile/src/assets/logo_256.png', [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved 512x512 pure emblem to $emblemPath"

# Save base64
$bytes = [System.IO.File]::ReadAllBytes($emblemPath)
$b64 = [Convert]::ToBase64String($bytes)
$tsContent = "export const FAMILY_VAULT_LOGO_URI = `"data:image/png;base64,$b64`";`n"
[System.IO.File]::WriteAllText('apps/mobile/src/assets/logoBase64.ts', $tsContent)
Write-Host "Updated apps/mobile/src/assets/logoBase64.ts ($($bytes.Length) bytes)"

$densities = @{
    "drawable" = 512
    "drawable-mdpi" = 48
    "drawable-hdpi" = 72
    "drawable-xhdpi" = 96
    "drawable-xxhdpi" = 144
    "drawable-xxxhdpi" = 192
    "mipmap-mdpi" = 48
    "mipmap-hdpi" = 72
    "mipmap-xhdpi" = 96
    "mipmap-xxhdpi" = 144
    "mipmap-xxxhdpi" = 192
}
$baseRes = "apps/mobile/android/app/src/main/res"

$drawableNames = @("logo.png", "assets_logo.png", "src_assets_logo.png", "icon.png", "assets_icon.png", "src_assets_icon.png")

foreach ($folder in $densities.Keys) {
    $s = $densities[$folder]
    $iconBmp = New-Object System.Drawing.Bitmap $s, $s
    $ig = [System.Drawing.Graphics]::FromImage($iconBmp)
    $ig.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $ig.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $ig.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $ig.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $ig.Clear($bgColor)
    $ig.DrawImage($dest512, 0, 0, $s, $s)
    $ig.Dispose()

    $targetDir = Join-Path $baseRes $folder
    if (-not (Test-Path $targetDir)) {
        New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
    }

    if ($folder -like "mipmap*") {
        $iconBmp.Save((Join-Path $targetDir "ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        $iconBmp.Save((Join-Path $targetDir "ic_launcher_round.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        $iconBmp.Save((Join-Path $targetDir "ic_launcher_foreground.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        Write-Host "Updated $folder mipmaps ($s x $s)"
    } else {
        foreach ($name in $drawableNames) {
            $iconBmp.Save((Join-Path $targetDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
        }
        Write-Host "Updated $folder drawables ($s x $s)"
    }
    $iconBmp.Dispose()
}

$g.Dispose()
$dest512.Dispose()
$src.Dispose()
Write-Host "ALL Branding & Launcher Assets Synchronized 100%!"
