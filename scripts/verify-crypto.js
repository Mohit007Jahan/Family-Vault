const { CryptoService, pureAes256GcmEncrypt, pureAes256GcmDecrypt } = require('../packages/crypto/dist');

console.log('=== FAMILYVAULT CRYPTOGRAPHIC VALIDATION SUITE ===\n');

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
  const crypto = new CryptoService();

  // Test 1: CSPRNG Entropy & Insecure PRNG Rejection
  const b1 = crypto.randomBytes(32);
  const b2 = crypto.randomBytes(32);
  assert(b1.length === 32, 'CSPRNG returns correct 32 bytes length');
  assert(b1.some(b => b !== 0), 'CSPRNG returns non-zero high-entropy data');
  assert(Buffer.from(b1).toString('hex') !== Buffer.from(b2).toString('hex'), 'CSPRNG generates distinct unique buffers');

  // Test 2: Pure AES-256-GCM Roundtrip
  const key = crypto.randomBytes(32);
  const nonce = crypto.randomBytes(12);
  const plaintext = Buffer.from('FamilyVault Top Secret Vault Document Content: Medical ID & Recovery Seed');
  const aad = Buffer.from('user:alice:device:phone-1');

  const { ciphertext, authTag } = pureAes256GcmEncrypt(key, nonce, plaintext, aad);
  assert(ciphertext.length === plaintext.length, 'Pure AES-256-GCM ciphertext length equals plaintext length');
  assert(authTag.length === 16, 'Pure AES-256-GCM produces valid 16-byte (128-bit) authentication tag');

  const decrypted = pureAes256GcmDecrypt(key, nonce, ciphertext, authTag, aad);
  assert(Buffer.from(decrypted).toString() === plaintext.toString(), 'Pure AES-256-GCM successfully decrypts to exact plaintext');

  // Test 3: Tampered Ciphertext Detection
  let tamperCaught = false;
  try {
    const tampered = new Uint8Array(ciphertext);
    tampered[0] ^= 0x01;
    pureAes256GcmDecrypt(key, nonce, tampered, authTag, aad);
  } catch (err) {
    tamperCaught = true;
  }
  assert(tamperCaught, 'Tampered ciphertext is detected and rejected with authentication failure');

  // Test 4: Tampered AAD Detection
  let aadTamperCaught = false;
  try {
    const attackerAad = Buffer.from('user:eve:device:attacker');
    pureAes256GcmDecrypt(key, nonce, ciphertext, authTag, attackerAad);
  } catch (err) {
    aadTamperCaught = true;
  }
  assert(aadTamperCaught, 'Tampered associated data is detected and rejected');

  // Test 5: Full CryptoService Wrapper Roundtrip
  const message = Buffer.from('Encrypted packet transmitted across P2P transport');
  const { ciphertext: wrapperCipher, authTag: wrapperTag } = await crypto.encryptAesGcm(key, message, nonce, aad);
  const wrapperDecrypted = await crypto.decryptAesGcm(key, wrapperCipher, nonce, wrapperTag, aad);
  assert(Buffer.from(wrapperDecrypted).toString() === message.toString(), 'CryptoService wrapper roundtrip executes seamlessly');

  // Test 6: Ed25519 Sign and Verify
  const edKey = await crypto.generateEd25519KeyPair();
  const signature = await crypto.sign(edKey.privateKey, message);
  const validSig = await crypto.verify(edKey.publicKey, message, signature);
  assert(validSig === true, 'Ed25519 signature successfully validates with public key');

  // Test 7: X25519 Diffie-Hellman Key Agreement
  const aliceX = await crypto.generateX25519KeyPair();
  const bobX = await crypto.generateX25519KeyPair();
  const sharedAlice = await crypto.diffieHellman(aliceX.privateKey, bobX.publicKey);
  const sharedBob = await crypto.diffieHellman(bobX.privateKey, aliceX.publicKey);
  assert(
    Buffer.from(sharedAlice).toString('hex') === Buffer.from(sharedBob).toString('hex'),
    'X25519 Diffie-Hellman generates identical shared secrets for Alice and Bob'
  );

  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
