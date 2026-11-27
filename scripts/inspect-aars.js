const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const unzipExe = 'C:\\Program Files\\Git\\usr\\bin\\unzip.exe';

function findAars(dir) {
  let res = [];
  if (!fs.existsSync(dir)) return res;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) res = res.concat(findAars(full));
    else if (e.name.endsWith('.aar')) res.push(full);
  }
  return res;
}

const aars = findAars(path.join(process.env.USERPROFILE, '.gradle/caches/modules-2/files-2.1/com.facebook.react'));
for (const a of aars) {
  console.log('=== AAR:', path.basename(a));
  const list = execSync(`"${unzipExe}" -l "${a}"`).toString();
  const sos = list.split('\n').filter(l => l.includes('.so'));
  console.log(sos.map(s => s.trim().split(/\s+/).slice(-1)[0]).join('\n'));
}
