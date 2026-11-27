const { execSync } = require('child_process');
const fs = require('fs');

const javap = 'C:\\Program Files\\Java\\jdk-19\\bin\\javap.exe';
const out = execSync(`"${javap}" -p temp_aar/classes.jar com.facebook.react.config.ReactFeatureFlags`).toString();
fs.writeFileSync('temp_featureflags.txt', out);
console.log('Wrote temp_featureflags.txt');
