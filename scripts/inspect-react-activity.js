const { execSync } = require('child_process');
const javap = 'C:\\Program Files\\Java\\jdk-19\\bin\\javap.exe';

const out = execSync(`"${javap}" -p -cp temp_aar/classes.jar com.facebook.react.ReactActivity`).toString();
console.log(out);
