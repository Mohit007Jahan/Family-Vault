const fs = require('fs');

const content = fs.readFileSync('apps/mobile/src/assets/logoBase64.ts', 'utf8');
const m = content.indexOf('base64,') + 7;
const end = content.indexOf('"', m);
const b64 = content.substring(m, end);
fs.writeFileSync('C:/Users/MOHIT JAHAN/.gemini/antigravity/brain/b550cca7-7c73-4d7f-bf8f-0ea1257c7b89/decoded_logoBase64.png', Buffer.from(b64, 'base64'));
console.log('Saved decoded_logoBase64.png, size:', fs.statSync('C:/Users/MOHIT JAHAN/.gemini/antigravity/brain/b550cca7-7c73-4d7f-bf8f-0ea1257c7b89/decoded_logoBase64.png').size);
