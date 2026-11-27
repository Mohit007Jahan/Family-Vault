const path = require('path');
const fs = require('fs');
const Metro = require('metro');

async function buildBundle(platform, finalOutPath) {
  console.log(`[Metro] Building ${platform.toUpperCase()} production bundle...`);
  const projectRoot = path.resolve(__dirname, '../apps/mobile');
  const metroConfigPath = path.resolve(projectRoot, 'metro.config.js');

  const config = await Metro.loadConfig({ config: metroConfigPath });
  config.maxWorkers = 2;

  const outDir = path.dirname(finalOutPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  await Metro.runBuild(config, {
    entry: path.resolve(projectRoot, 'index.js'),
    out: finalOutPath,
    platform,
    minify: process.env.MINIFY === 'true',
    dev: false,
    sourceMap: false,
  });

  // Metro appends .js if not present
  const generatedPath = finalOutPath.endsWith('.js') ? finalOutPath : `${finalOutPath}.js`;
  if (fs.existsSync(generatedPath) && generatedPath !== finalOutPath) {
    fs.copyFileSync(generatedPath, finalOutPath);
  }

  const targetPath = fs.existsSync(finalOutPath) ? finalOutPath : generatedPath;
  const stats = fs.statSync(targetPath);
  console.log(`[Metro] ${platform.toUpperCase()} bundle created: ${targetPath} (${(stats.size / 1024).toFixed(1)} KB)`);
}

async function main() {
  const target = process.argv[2] || 'all';
  const androidBundle = path.resolve(__dirname, '../apps/mobile/android/app/src/main/assets/index.android.bundle');
  const iosBundle = path.resolve(__dirname, '../apps/mobile/ios/main.jsbundle');

  if (target === 'android' || target === 'all') {
    await buildBundle('android', androidBundle);
  }
  if (target === 'ios' || target === 'all') {
    await buildBundle('ios', iosBundle);
  }
  console.log('[Metro] Production bundling completed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error('[Metro] Build failed:', err);
  process.exit(1);
});
