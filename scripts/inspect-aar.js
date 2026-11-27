const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function findAar(dir) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findAar(full);
      if (found) return found;
    } else if (entry.name.includes('react-android') && entry.name.endsWith('.aar')) {
      return full;
    }
  }
  return null;
}

const cacheDir = path.join(process.env.USERPROFILE, '.gradle', 'caches', 'modules-2', 'files-2.1', 'com.facebook.react', 'react-android', '0.75.5');
const aar = findAar(cacheDir);
console.log('Found AAR:', aar);
if (aar) {
  const unzipExe = 'C:\\Program Files\\Git\\usr\\bin\\unzip.exe';
  fs.mkdirSync('temp_aar', { recursive: true });
  execSync(`"${unzipExe}" -o "${aar}" classes.jar -d temp_aar`);
  console.log('Extracted classes.jar');
  
  // Now list files inside classes.jar
  const list = execSync(`"${unzipExe}" -l temp_aar/classes.jar`).toString();
  const reactApp = list.split('\n').filter(l => l.includes('ReactApplication') || l.includes('DefaultReact') || l.includes('ReactNativeHost'));
  console.log('Matching classes:\n', reactApp.join('\n'));
}
