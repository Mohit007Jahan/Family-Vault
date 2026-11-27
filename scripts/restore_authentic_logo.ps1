Add-Type -AssemblyName System.Drawing

$srcPath = 'Logo/FamilyVault.png'
$src = [System.Drawing.Bitmap]::FromFile($srcPath)
Write-Host "Source Logo: $($src.Width)x$($src.Height)"

# 1. Copy exact original file to mobile assets
$assetLogo = 'apps/mobile/src/assets/logo.png'
Copy-Item -Path $srcPath -Destination $assetLogo -Force
Copy-Item -Path $srcPath -Destination 'apps/mobile/src/assets/logo_256.png' -Force
Write-Host "Copied authentic logo directly to apps/mobile/src/assets/logo.png"

# 2. Update logoBase64.ts with the authentic logo
$bytes = [System.IO.File]::ReadAllBytes($assetLogo)
$b64 = [Convert]::ToBase64String($bytes)
$tsContent = "export const FAMILY_VAULT_LOGO_URI = `"data:image/png;base64,$b64`";`n"
[System.IO.File]::WriteAllText('apps/mobile/src/assets/logoBase64.ts', $tsContent)
Write-Host "Updated apps/mobile/src/assets/logoBase64.ts"

# 3. Generate Android mipmap and drawable launcher icons directly from authentic logo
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
    $ig.Clear([System.Drawing.Color]::Transparent)
    
    # Draw original image scaled proportionally to fit square
    $ig.DrawImage($src, 0, 0, $s, $s)
    $ig.Dispose()

    $targetDir = Join-Path $baseRes $folder
    if (-not (Test-Path $targetDir)) {
        New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
    }

    if ($folder -like "mipmap*") {
        $iconBmp.Save((Join-Path $targetDir "ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        $iconBmp.Save((Join-Path $targetDir "ic_launcher_round.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        $iconBmp.Save((Join-Path $targetDir "ic_launcher_foreground.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        Write-Host "Saved authentic $folder mipmaps ($s x $s)"
    } else {
        foreach ($name in $drawableNames) {
            $iconBmp.Save((Join-Path $targetDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
        }
        Write-Host "Saved authentic $folder drawables ($s x $s)"
    }
    $iconBmp.Dispose()
}

$src.Dispose()
Write-Host "Authentic Logo Assets Restored 100%!"
