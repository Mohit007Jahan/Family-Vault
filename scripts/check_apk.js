const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const src = path.resolve(__dirname, '../apps/mobile/android/app/build/outputs/apk/release/FamilyVault.apk');
const dest = path.resolve(__dirname, '../FamilyVault.apk');
const outInfo = path.resolve(__dirname, '../apk_info.json');

try {
  if (fs.existsSync(src)) {
    const srcStat = fs.statSync(src);
    fs.copyFileSync(src, dest);
    const destStat = fs.statSync(dest);
    const buf = fs.readFileSync(dest);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    const info = {
      status: 'SUCCESS',
      source: src,
      dest: dest,
      sizeBytes: destStat.size,
      sizeMB: (destStat.size / (1024 * 1024)).toFixed(2),
      sha256: hash,
      modified: destStat.mtime.toISOString()
    };
    fs.writeFileSync(outInfo, JSON.stringify(info, null, 2));
    console.log(JSON.stringify(info, null, 2));
  } else {
    fs.writeFileSync(outInfo, JSON.stringify({ status: 'NOT_FOUND', path: src }, null, 2));
    console.log('Source APK not found yet:', src);
  }
} catch (err) {
  fs.writeFileSync(outInfo, JSON.stringify({ status: 'ERROR', message: err.message }, null, 2));
  console.error('Error checking APK:', err);
}
