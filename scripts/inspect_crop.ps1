Add-Type -AssemblyName System.Drawing
$b = [System.Drawing.Bitmap]::FromFile('Logo/FamilyVault.png')

# Let's find rows where non-dark pixels exist
$darkThreshold = 35
$minY = 1254; $maxY = 0; $minX = 1254; $maxX = 0

# Sample every 4th pixel to find bounds of the entire graphic
for ($y = 0; $y -lt 1254; $y += 2) {
    for ($x = 0; $x -lt 1254; $x += 2) {
        $c = $b.GetPixel($x, $y)
        if ($c.R -gt $darkThreshold -or $c.G -gt $darkThreshold -or $c.B -gt $darkThreshold) {
            if ($y -lt $minY) { $minY = $y }
            if ($y -gt $maxY) { $maxY = $y }
            if ($x -lt $minX) { $minX = $x }
            if ($x -gt $maxX) { $maxX = $x }
        }
    }
}
Write-Host "Overall graphic bounds: X: $minX to $maxX, Y: $minY to $maxY"

# Let's inspect brightness profile along Y to find the gap between the shield and the text "FamilyVault"
for ($y = $minY; $y -le $maxY; $y += 10) {
    $count = 0
    for ($x = $minX; $x -le $maxX; $x += 5) {
        $c = $b.GetPixel($x, $y)
        if ($c.R -gt $darkThreshold -or $c.G -gt $darkThreshold -or $c.B -gt $darkThreshold) {
            $count++
        }
    }
    Write-Host "Y=$y : count=$count"
}
$b.Dispose()
