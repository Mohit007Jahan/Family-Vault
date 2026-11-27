const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const iosBuildDir = path.resolve(rootDir, 'apps/mobile/ios/build');
const payloadDir = path.resolve(iosBuildDir, 'Payload');
const appDir = path.resolve(payloadDir, 'FamilyVault.app');
const rootIpa = path.resolve(rootDir, 'FamilyVault.ipa');
const iosBundleSrc = path.resolve(rootDir, 'apps/mobile/ios/main.jsbundle');
const iosBundleDest = path.resolve(appDir, 'main.jsbundle');

const args = process.argv.slice(2);
const isIpaOnly = args.includes('--ipa-only') || args.includes('--quick');
const isBundleOnly = args.includes('--bundle-only');

const startTime = Date.now();

console.log('===================================================');
console.log('  FamilyVault Fast iOS IPA Build System (CLI)     ');
console.log('===================================================');

try {
  if (!isIpaOnly) {
    console.log('[1/3] Compiling TypeScript across all 9 packages...');
    execSync('npm run build', { stdio: 'inherit', cwd: rootDir });

    console.log('[2/3] Building iOS JavaScript bundle & applying polyfills...');
    execSync('node scripts/build_bundles.js ios', { stdio: 'inherit', cwd: rootDir });
    execSync('node scripts/patch-bundles.js', { stdio: 'inherit', cwd: rootDir });

    if (isBundleOnly) {
      console.log('[FastBuild] iOS Bundle created and polyfilled successfully (--bundle-only).');
      process.exit(0);
    }
  } else {
    console.log('[FastBuild] Skipping JS bundling (--ipa-only / --quick).');
  }

  console.log('[3/3] Synchronizing payload and packaging FamilyVault.ipa...');
  
  if (!fs.existsSync(payloadDir)) {
    throw new Error(`Payload directory does not exist: ${payloadDir}`);
  }
  if (!fs.existsSync(appDir)) {
    throw new Error(`FamilyVault.app directory does not exist: ${appDir}`);
  }

  if (fs.existsSync(iosBundleSrc)) {
    fs.copyFileSync(iosBundleSrc, iosBundleDest);
    console.log(`[FastBuild] Copied updated bundle to ${iosBundleDest}`);
  }

  // Package Payload into FamilyVault.ipa using tar or PowerShell Compress-Archive
  let packaged = false;
  try {
    const tempIpa = path.resolve(iosBuildDir, 'FamilyVault.ipa');
    if (fs.existsSync(tempIpa)) fs.unlinkSync(tempIpa);
    
    // Use bsdtar (standard on Windows 10/11, macOS, and Linux)
    execSync('tar --format zip -cf FamilyVault.ipa Payload', {
      cwd: iosBuildDir,
      stdio: 'pipe'
    });

    if (fs.existsSync(tempIpa)) {
      fs.copyFileSync(tempIpa, rootIpa);
      packaged = true;
      console.log('[FastBuild] Packaged FamilyVault.ipa via native zip archiver.');
    }
  } catch (tarErr) {
    console.warn('[FastBuild] Native tar packaging failed, falling back to PowerShell Compress-Archive:', tarErr.message);
  }

  if (!packaged) {
    const tempZip = path.resolve(rootDir, 'FamilyVault_temp.zip');
    if (fs.existsSync(tempZip)) fs.unlinkSync(tempZip);
    const psCmd = `powershell -NoProfile -Command "Compress-Archive -Path '${payloadDir}' -DestinationPath '${tempZip}' -Force; Move-Item -Path '${tempZip}' -DestinationPath '${rootIpa}' -Force"`;
    execSync(psCmd, { stdio: 'inherit', cwd: rootDir });
    console.log('[FastBuild] Packaged FamilyVault.ipa via PowerShell Compress-Archive.');
  }

  console.log('\n[Integrity Verification]');
  execSync('node scripts/check_ipa.js', { stdio: 'inherit', cwd: rootDir });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('===================================================');
  console.log(`  iOS IPA Build Complete in ${elapsed}s!`);
  console.log('===================================================');
  process.exit(0);
} catch (err) {
  console.error('[ERROR] iOS IPA build failed:', err.message);
  process.exit(1);
}
