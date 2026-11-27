const fs = require('fs');
const content = fs.readFileSync('apps/mobile/src/assets/logoBase64.ts', 'utf8');
const match = content.match(/data:image\/png;base64,([^"']+)/);
if (match) {
  const buf = Buffer.from(match[1], 'base64');
  fs.writeFileSync('C:/Users/MOHIT JAHAN/.gemini/antigravity/brain/b550cca7-7c73-4d7f-bf8f-0ea1257c7b89/logoBase64_inspect.png', buf);
  console.log('Saved logoBase64_inspect.png, bytes:', buf.length);
}
