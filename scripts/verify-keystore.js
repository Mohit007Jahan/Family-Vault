const { KeyStoreService } = require('../packages/crypto/dist');
const fs = require('fs');
const path = require('path');

console.log('=== FAMILYVAULT KEYSTORE PERSISTENCE SUITE ===\n');

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${testName}`);
    failed++;
  }
}

async function runTests() {
  const testDir = path.join(process.cwd(), '.test-keystore-env');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const alias = 'device_identity_key_001';
  const secretBytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x42, 0x13, 0x37]);

  // Step 1: Instance A stores key
  const storeA = new KeyStoreService(testDir);
  await storeA.storeSecretKey(alias, secretBytes);
  const fetchedA = await storeA.getSecretKey(alias);
  assert(Buffer.from(fetchedA).equals(Buffer.from(secretBytes)), 'Store A successfully caches and retrieves key');

  // Step 2: Instance B (simulating app restart) loads key from persistent disk
  const storeB = new KeyStoreService(testDir);
  const fetchedB = await storeB.getSecretKey(alias);
  assert(fetchedB !== null, 'Store B (new process instance) successfully finds key on disk');
  assert(Buffer.from(fetchedB).equals(Buffer.from(secretBytes)), 'Store B retrieved identical bytes from disk persistence');

  // Step 3: Deletion survives restart
  await storeB.deleteSecretKey(alias);
  const storeC = new KeyStoreService(testDir);
  const fetchedC = await storeC.getSecretKey(alias);
  assert(fetchedC === null, 'Key remains deleted across process instances');

  // Cleanup
  const keyFile = path.join(testDir, '.familyvault-keystore.json');
  if (fs.existsSync(keyFile)) fs.unlinkSync(keyFile);
  if (fs.existsSync(testDir)) fs.rmdirSync(testDir);

  console.log(`\n=== KEYSTORE RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Keystore test fatal:', err);
  process.exit(1);
});
