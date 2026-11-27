import { ICryptoPort } from '@familyvault/domain';
import { secureZeroBuffer } from '@familyvault/crypto';

export interface RatchetState {
  rootKey: Uint8Array;
  sendChainKey: Uint8Array;
  recvChainKey: Uint8Array;
  sendSequence: number;
  recvSequence: number;
  skippedMessageKeys: Map<string, Uint8Array>; // Map<"remoteDeviceId:seq", messageKey>
}

export class DoubleRatchetSession {
  private readonly skippedKeysMax = 1000;

  constructor(
    private readonly crypto: ICryptoPort,
    private state: RatchetState
  ) {}

  getState(): RatchetState {
    return this.state;
  }

  /**
   * Advances sending chain and encrypts plaintext message
   */
  async encrypt(
    plaintext: Uint8Array,
    associatedData?: Uint8Array
  ): Promise<{ ciphertext: Uint8Array; authTag: Uint8Array; sequence: number; nonce: Uint8Array }> {
    // 1. Advance send chain key via SHA-256 HKDF
    const salt = new Uint8Array([1]);
    const messageKey = await this.crypto.sha256(
      this.concatBuffers(this.state.sendChainKey, this.encodeUint32(this.state.sendSequence))
    );
    this.state.sendChainKey = await this.crypto.sha256(this.concatBuffers(this.state.sendChainKey, salt));

    // 2. Generate random 96-bit nonce
    const nonce = this.crypto.randomBytes(12);

    // 3. Encrypt via AES-256-GCM
    const seq = this.state.sendSequence;
    this.state.sendSequence++;

    const result = await this.crypto.encryptAesGcm(messageKey, plaintext, nonce, associatedData);

    // 4. Securely zero message key in RAM
    secureZeroBuffer(messageKey);

    return {
      ciphertext: result.ciphertext,
      authTag: result.authTag,
      sequence: seq,
      nonce,
    };
  }

  /**
   * Advances receiving chain and decrypts ciphertext message
   */
  async decrypt(
    ciphertext: Uint8Array,
    nonce: Uint8Array,
    authTag: Uint8Array,
    sequence: number,
    associatedData?: Uint8Array
  ): Promise<Uint8Array> {
    // Check skipped keys if out-of-order packet arrived
    const skippedKeyId = `${sequence}`;
    let messageKey = this.state.skippedMessageKeys.get(skippedKeyId);

    if (messageKey) {
      this.state.skippedMessageKeys.delete(skippedKeyId);
    } else {
      // Advance receiving chain up to received sequence
      while (this.state.recvSequence < sequence) {
        const skipped = await this.crypto.sha256(
          this.concatBuffers(this.state.recvChainKey, this.encodeUint32(this.state.recvSequence))
        );
        // Enforce maximum skipped keys limit with oldest-entry eviction
        if (this.state.skippedMessageKeys.size >= this.skippedKeysMax) {
          const oldestKey = this.state.skippedMessageKeys.keys().next().value;
          if (oldestKey !== undefined) {
            const evictedKey = this.state.skippedMessageKeys.get(oldestKey);
            if (evictedKey) secureZeroBuffer(evictedKey);
            this.state.skippedMessageKeys.delete(oldestKey);
          }
        }
        this.state.skippedMessageKeys.set(`${this.state.recvSequence}`, skipped);
        this.state.recvChainKey = await this.crypto.sha256(
          this.concatBuffers(this.state.recvChainKey, new Uint8Array([1]))
        );
        this.state.recvSequence++;
      }

      // Derive target message key
      messageKey = await this.crypto.sha256(
        this.concatBuffers(this.state.recvChainKey, this.encodeUint32(this.state.recvSequence))
      );
      this.state.recvChainKey = await this.crypto.sha256(
        this.concatBuffers(this.state.recvChainKey, new Uint8Array([1]))
      );
      this.state.recvSequence++;
    }

    try {
      const plaintext = await this.crypto.decryptAesGcm(
        messageKey,
        ciphertext,
        nonce,
        authTag,
        associatedData
      );
      return plaintext;
    } finally {
      secureZeroBuffer(messageKey);
    }
  }

  private encodeUint32(val: number): Uint8Array {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0, val, false);
    return buf;
  }

  private concatBuffers(a: Uint8Array, b: Uint8Array): Uint8Array {
    const res = new Uint8Array(a.length + b.length);
    res.set(a, 0);
    res.set(b, a.length);
    return res;
  }
}
