const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dest = path.resolve(__dirname, '../FamilyVault.ipa');
const outInfo = path.resolve(__dirname, '../ipa_info.json');

try {
  if (fs.existsSync(dest)) {
    const destStat = fs.statSync(dest);
    const buf = fs.readFileSync(dest);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    const info = {
      status: 'SUCCESS',
      target: 'iOS Application Package (.ipa)',
      dest: dest,
      sizeBytes: destStat.size,
      sizeMB: (destStat.size / (1024 * 1024)).toFixed(2),
      sha256: hash,
      modified: destStat.mtime.toISOString(),
      bundleId: 'com.familyvault.app',
      platform: 'ios',
      minIOSVersion: '15.1'
    };
    fs.writeFileSync(outInfo, JSON.stringify(info, null, 2));
    console.log(JSON.stringify(info, null, 2));
  } else {
    fs.writeFileSync(outInfo, JSON.stringify({ status: 'NOT_FOUND', path: dest }, null, 2));
    console.log('Target IPA not found:', dest);
  }
} catch (err) {
  fs.writeFileSync(outInfo, JSON.stringify({ status: 'ERROR', message: err.message }, null, 2));
  console.error('Error checking IPA:', err);
}
