Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Bitmap]::FromFile('Logo/FamilyVault.png')
$dest = New-Object System.Drawing.Bitmap 256, 256
$g = [System.Drawing.Graphics]::FromImage($dest)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.DrawImage($src, 0, 0, 256, 256)
$dest.Save('apps/mobile/src/assets/logo_256.png', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$dest.Dispose()
$src.Dispose()

$bytes = [System.IO.File]::ReadAllBytes('apps/mobile/src/assets/logo_256.png')
$b64 = [Convert]::ToBase64String($bytes)
$json = '{"base64":"data:image/png;base64,' + $b64 + '"}'
[System.IO.File]::WriteAllText('apps/mobile/src/assets/logo_b64.json', $json)
Write-Host "Success! Base64 length: $($b64.Length)"
