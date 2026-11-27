const { execSync } = require('child_process');
const javap = 'C:\\Program Files\\Java\\jdk-19\\bin\\javap.exe';
try {
  const out = execSync(`"${javap}" -c -p -cp temp_aar/classes.jar com.facebook.hermes.reactexecutor.HermesExecutor`).toString();
  console.log(out);
} catch (e) {
  console.error(e.message);
}
