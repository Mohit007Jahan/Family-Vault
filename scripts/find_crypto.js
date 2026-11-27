const fs = require('fs');
const path = require('path');

function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      if (f !== 'node_modules' && f !== 'dist' && f !== '.git' && f !== 'android' && f !== 'ios') {
        walk(full);
      }
    } else if (f.endsWith('.ts') || f.endsWith('.tsx') || f.endsWith('.js')) {
      const content = fs.readFileSync(full, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        if (/require\s*\(\s*['"]crypto['"]\s*\)/.test(line) ||
            /require\s*\(\s*['"]node:crypto['"]\s*\)/.test(line) ||
            /import\s+.*from\s+['"]crypto['"]/.test(line) ||
            /import\s+.*from\s+['"]node:crypto['"]/.test(line) ||
            /\(['"]crypto['"]\)/.test(line)) {
          console.log(`${full}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
  }
}

walk(path.resolve(__dirname, '../packages'));
walk(path.resolve(__dirname, '../apps/mobile/src'));
