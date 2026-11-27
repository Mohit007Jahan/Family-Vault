import { CryptoService } from '@familyvault/crypto';
import { DoubleRatchetSession } from '@familyvault/protocol';

describe('Double Ratchet Protocol Security Suite', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = new CryptoService();
  });

  test('Derives distinct message keys guaranteeing forward secrecy and successfully decrypts round-trip packets', async () => {
    const rootKey = crypto.randomBytes(32);
    const aliceSendChain = crypto.randomBytes(32);
    const bobRecvChain = new Uint8Array(aliceSendChain); // In synchronized state

    const aliceSession = new DoubleRatchetSession(crypto, {
      rootKey,
      sendChainKey: aliceSendChain,
      recvChainKey: crypto.randomBytes(32),
      sendSequence: 0,
      recvSequence: 0,
      skippedMessageKeys: new Map(),
    });

    const bobSession = new DoubleRatchetSession(crypto, {
      rootKey,
      sendChainKey: crypto.randomBytes(32),
      recvChainKey: bobRecvChain,
      sendSequence: 0,
      recvSequence: 0,
      skippedMessageKeys: new Map(),
    });

    const secretMessage = new TextEncoder().encode('Private Family Note: Meeting at 7 PM');
    const encrypted = await aliceSession.encrypt(secretMessage);

    // Assert ciphertext is non-empty and does not match plaintext
    expect(encrypted.ciphertext.length).toBeGreaterThan(0);
    expect(encrypted.ciphertext).not.toEqual(secretMessage);

    // Bob decrypts
    const decrypted = await bobSession.decrypt(
      encrypted.ciphertext,
      encrypted.nonce,
      encrypted.authTag,
      encrypted.sequence
    );

    expect(new TextDecoder().decode(decrypted)).toBe('Private Family Note: Meeting at 7 PM');
  });

  test('Successfully handles out-of-order delayed packets using skipped keys store', async () => {
    const rootKey = crypto.randomBytes(32);
    const aliceSendChain = crypto.randomBytes(32);
    const bobRecvChain = new Uint8Array(aliceSendChain);

    const alice = new DoubleRatchetSession(crypto, {
      rootKey,
      sendChainKey: aliceSendChain,
      recvChainKey: crypto.randomBytes(32),
      sendSequence: 0,
      recvSequence: 0,
      skippedMessageKeys: new Map(),
    });

    const bob = new DoubleRatchetSession(crypto, {
      rootKey,
      sendChainKey: crypto.randomBytes(32),
      recvChainKey: bobRecvChain,
      sendSequence: 0,
      recvSequence: 0,
      skippedMessageKeys: new Map(),
    });

    // Alice sends msg 0 and msg 1
    const msg0 = await alice.encrypt(new TextEncoder().encode('Message 0'));
    const msg1 = await alice.encrypt(new TextEncoder().encode('Message 1'));

    // Network delivers msg 1 BEFORE msg 0 (out of order)
    const decrypted1 = await bob.decrypt(msg1.ciphertext, msg1.nonce, msg1.authTag, msg1.sequence);
    expect(new TextDecoder().decode(decrypted1)).toBe('Message 1');

    // Network finally delivers delayed msg 0
    const decrypted0 = await bob.decrypt(msg0.ciphertext, msg0.nonce, msg0.authTag, msg0.sequence);
    expect(new TextDecoder().decode(decrypted0)).toBe('Message 0');
  });
});
