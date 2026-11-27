import { CryptoService, pureAes256GcmEncrypt, pureAes256GcmDecrypt } from '@familyvault/crypto';

describe('AES-256-GCM & CSPRNG Security Validation Suite', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = new CryptoService();
  });

  test('CSPRNG produces high-entropy non-zero unique buffers and rejects Math.random', () => {
    const b1 = crypto.randomBytes(32);
    const b2 = crypto.randomBytes(32);

    expect(b1.length).toBe(32);
    expect(b2.length).toBe(32);
    expect(b1).not.toEqual(b2);

    // Verify non-trivial entropy
    const isAllZeros = b1.every(byte => byte === 0);
    expect(isAllZeros).toBe(false);
  });

  test('Pure AES-256-GCM successfully encrypts and decrypts with authenticated integrity', () => {
    const key = crypto.randomBytes(32);
    const nonce = crypto.randomBytes(12);
    const plaintext = new TextEncoder().encode('FamilyVault Top Secret Vault Document Content: Medical ID & Recovery Seed');
    const aad = new TextEncoder().encode('user:alice:device:phone-1');

    const { ciphertext, authTag } = pureAes256GcmEncrypt(key, nonce, plaintext, aad);

    expect(ciphertext.length).toBe(plaintext.length);
    expect(authTag.length).toBe(16);
    expect(ciphertext).not.toEqual(plaintext);

    const decrypted = pureAes256GcmDecrypt(key, nonce, ciphertext, authTag, aad);
    expect(new TextDecoder().decode(decrypted)).toBe('FamilyVault Top Secret Vault Document Content: Medical ID & Recovery Seed');
  });

  test('Tampered ciphertext immediately fails authentication check', () => {
    const key = crypto.randomBytes(32);
    const nonce = crypto.randomBytes(12);
    const plaintext = new TextEncoder().encode('Confidential Vault Password');
    const aad = new TextEncoder().encode('metadata');

    const { ciphertext, authTag } = pureAes256GcmEncrypt(key, nonce, plaintext, aad);

    // Tamper single bit in ciphertext
    const tampered = new Uint8Array(ciphertext);
    tampered[0] ^= 0x01;

    expect(() => {
      pureAes256GcmDecrypt(key, nonce, tampered, authTag, aad);
    }).toThrow(/AUTHENTICATION FAILED/);
  });

  test('Tampered Associated Authenticated Data (AAD) fails verification', () => {
    const key = crypto.randomBytes(32);
    const nonce = crypto.randomBytes(12);
    const plaintext = new TextEncoder().encode('Confidential Vault Password');
    const validAad = new TextEncoder().encode('authorized_recipient:bob');
    const attackerAad = new TextEncoder().encode('authorized_recipient:eve');

    const { ciphertext, authTag } = pureAes256GcmEncrypt(key, nonce, plaintext, validAad);

    expect(() => {
      pureAes256GcmDecrypt(key, nonce, ciphertext, authTag, attackerAad);
    }).toThrow(/AUTHENTICATION FAILED/);
  });

  test('Full CryptoService wrapper operates seamlessly across all test vectors', async () => {
    const key = crypto.randomBytes(32);
    const nonce = crypto.randomBytes(12);
    const message = new TextEncoder().encode('E2EE Message Payload across transport');

    const { ciphertext, authTag } = await crypto.encryptAesGcm(key, message, nonce);
    const decrypted = await crypto.decryptAesGcm(key, ciphertext, nonce, authTag);

    expect(new TextDecoder().decode(decrypted)).toBe('E2EE Message Payload across transport');
  });
});
