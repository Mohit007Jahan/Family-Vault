const { execSync } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

console.log('===================================================');
console.log('  FamilyVault Unified Dual-Platform Build Engine   ');
console.log('  Building: Android APK + iOS IPA                  ');
console.log('===================================================');

const startTime = Date.now();

try {
  console.log('\n>>> PHASE 1: Building Android Release APK...');
  execSync('powershell -ExecutionPolicy Bypass -File fast_build.ps1', {
    stdio: 'inherit',
    cwd: rootDir
  });

  console.log('\n>>> PHASE 2: Building iOS Release IPA...');
  execSync('node scripts/build_ipa.js', {
    stdio: 'inherit',
    cwd: rootDir
  });

  const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('\n===================================================');
  console.log(`  🎉 Dual-Platform Build Completed in ${totalElapsed}s!`);
  console.log('  - Android: FamilyVault.apk');
  console.log('  - iOS:     FamilyVault.ipa');
  console.log('===================================================');
  process.exit(0);
} catch (err) {
  console.error('\n[ERROR] Dual-platform build failed:', err.message);
  process.exit(1);
}
