param (
    [switch]$IpaOnly,
    [switch]$Quick,
    [switch]$BundleOnly
)

$ErrorActionPreference = "Stop"

$argsList = @()
if ($IpaOnly) { $argsList += "--ipa-only" }
if ($Quick) { $argsList += "--quick" }
if ($BundleOnly) { $argsList += "--bundle-only" }

node scripts\build_ipa.js $argsList
if ($LASTEXITCODE -ne 0) {
    Write-Error "iOS IPA build failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}
