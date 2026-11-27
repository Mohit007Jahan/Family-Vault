import { ICryptoPort } from '@familyvault/domain';
import { secureZeroBuffer } from '@familyvault/crypto';

export interface SenderKeyState {
  groupId: string;
  senderDeviceId: string;
  chainKey: Uint8Array;
  iteration: number;
}

export class SenderKeysSession {
  constructor(
    private readonly crypto: ICryptoPort,
    private state: SenderKeyState
  ) {}

  getState(): SenderKeyState {
    return this.state;
  }

  /**
   * Generates a fresh Sender Key for distribution to authorized group members
   */
  static createFreshSenderKey(crypto: ICryptoPort, groupId: string, senderDeviceId: string): SenderKeysSession {
    const chainKey = crypto.randomBytes(32);
    return new SenderKeysSession(crypto, {
      groupId,
      senderDeviceId,
      chainKey,
      iteration: 0,
    });
  }

  async encryptGroupMessage(
    plaintext: Uint8Array,
    associatedData?: Uint8Array
  ): Promise<{ ciphertext: Uint8Array; authTag: Uint8Array; iteration: number; nonce: Uint8Array }> {
    // Derive message key from chain key
    const iterBuf = this.encodeUint32(this.state.iteration);
    const messageKey = await this.crypto.sha256(this.concatBuffers(this.state.chainKey, iterBuf));
    // Advance chain key
    this.state.chainKey = await this.crypto.sha256(this.concatBuffers(this.state.chainKey, new Uint8Array([2])));

    const nonce = this.crypto.randomBytes(12);
    const iter = this.state.iteration;
    this.state.iteration++;

    const result = await this.crypto.encryptAesGcm(messageKey, plaintext, nonce, associatedData);
    secureZeroBuffer(messageKey);

    return {
      ciphertext: result.ciphertext,
      authTag: result.authTag,
      iteration: iter,
      nonce,
    };
  }

  async decryptGroupMessage(
    ciphertext: Uint8Array,
    nonce: Uint8Array,
    authTag: Uint8Array,
    iteration: number,
    associatedData?: Uint8Array
  ): Promise<Uint8Array> {
    // Catch up chain key if iteration is ahead
    while (this.state.iteration < iteration) {
      this.state.chainKey = await this.crypto.sha256(
        this.concatBuffers(this.state.chainKey, new Uint8Array([2]))
      );
      this.state.iteration++;
    }

    const iterBuf = this.encodeUint32(iteration);
    const messageKey = await this.crypto.sha256(this.concatBuffers(this.state.chainKey, iterBuf));
    this.state.chainKey = await this.crypto.sha256(
      this.concatBuffers(this.state.chainKey, new Uint8Array([2]))
    );
    this.state.iteration++;

    try {
      return await this.crypto.decryptAesGcm(messageKey, ciphertext, nonce, authTag, associatedData);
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
