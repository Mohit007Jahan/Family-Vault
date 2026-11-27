Add-Type -AssemblyName System.Drawing
$bmp = [System.Drawing.Bitmap]::FromFile('Logo/FamilyVault.png')
Write-Host "Image size: $($bmp.Width) x $($bmp.Height)"

$bg = $bmp.GetPixel(10, 10)
Write-Host "Background color at (10,10): $($bg.R), $($bg.G), $($bg.B)"

$minX = $bmp.Width
$maxX = 0
$minY = $bmp.Height
$maxY = 0

for ($y = 50; $y -lt 850; $y += 2) {
    for ($x = 50; $x -lt ($bmp.Width - 50); $x += 2) {
        $p = $bmp.GetPixel($x, $y)
        $diff = [Math]::Abs($p.R - $bg.R) + [Math]::Abs($p.G - $bg.G) + [Math]::Abs($p.B - $bg.B)
        if ($diff -gt 40) {
            if ($x -lt $minX) { $minX = $x }
            if ($x -gt $maxX) { $maxX = $x }
            if ($y -lt $minY) { $minY = $y }
            if ($y -gt $maxY) { $maxY = $y }
        }
    }
}

$w = $maxX - $minX
$h = $maxY - $minY
Write-Host "Shield bounding box: minX=$minX, maxX=$maxX, minY=$minY, maxY=$maxY, width=$w, height=$h"
$bmp.Dispose()
