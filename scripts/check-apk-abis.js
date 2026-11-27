const { execSync } = require('child_process');
const path = require('path');

const apk = path.resolve(__dirname, '../apps/mobile/android/app/build/outputs/apk/release/FamilyVault.apk');
const unzip = 'C:\\Program Files\\Git\\usr\\bin\\unzip.exe';

const out = execSync(`"${unzip}" -l "${apk}"`).toString();
const lines = out.split('\n');

const abis = {};
for (const line of lines) {
  const m = line.match(/lib\/([^\/]+)\/([^\s]+)/);
  if (m) {
    const abi = m[1];
    const file = m[2];
    if (!abis[abi]) abis[abi] = [];
    abis[abi].push(file);
  }
}

console.log('=== APK NATIVE LIBRARIES AUDIT ===');
for (const [abi, files] of Object.entries(abis)) {
  console.log(`\nABI: ${abi} (${files.length} native libraries)`);
  const hasHermes = files.includes('libhermes.so');
  const hasHermesExec = files.includes('libhermes_executor.so');
  const hasJSC = files.includes('libjsc.so') || files.includes('libjscexecutor.so');
  const hasRN = files.includes('libreactnativejni.so');
  console.log(`  libhermes.so: ${hasHermes}`);
  console.log(`  libhermes_executor.so: ${hasHermesExec}`);
  console.log(`  libjsc/jscexecutor.so: ${hasJSC}`);
  console.log(`  libreactnativejni.so: ${hasRN}`);
}
