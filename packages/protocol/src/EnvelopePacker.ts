import { EncryptedPacketEnvelope, EpochTimestamp } from '@familyvault/shared-types';
import { bytesToBase64, base64ToBytes } from '@familyvault/crypto';

export interface UnpackedEnvelope {
  readonly protocolVersion: number;
  readonly recipientEphemeralId: string;
  readonly senderEphemeralId: string;
  readonly nonce: Uint8Array;
  readonly ciphertext: Uint8Array;
  readonly authTag: Uint8Array;
  readonly sentAtEpoch: EpochTimestamp;
}

export class EnvelopePacker {
  static readonly CURRENT_PROTOCOL_VERSION = 1;

  static pack(
    recipientEphemeralId: string,
    senderEphemeralId: string,
    nonce: Uint8Array,
    ciphertext: Uint8Array,
    authTag: Uint8Array,
    expiresAtEpoch?: EpochTimestamp
  ): EncryptedPacketEnvelope {
    return {
      protocolVersion: EnvelopePacker.CURRENT_PROTOCOL_VERSION,
      recipientEphemeralId,
      senderEphemeralId,
      nonce: bytesToBase64(nonce),
      ciphertext: bytesToBase64(ciphertext),
      authTag: bytesToBase64(authTag),
      sentAtEpoch: Date.now(),
      expiresAtEpoch,
    };
  }

  static unpack(envelope: EncryptedPacketEnvelope): UnpackedEnvelope {
    if (envelope.protocolVersion !== EnvelopePacker.CURRENT_PROTOCOL_VERSION) {
      throw new Error(`Unsupported protocol version: ${envelope.protocolVersion}`);
    }
    return {
      protocolVersion: envelope.protocolVersion,
      recipientEphemeralId: envelope.recipientEphemeralId,
      senderEphemeralId: envelope.senderEphemeralId,
      nonce: base64ToBytes(envelope.nonce),
      ciphertext: base64ToBytes(envelope.ciphertext),
      authTag: base64ToBytes(envelope.authTag),
      sentAtEpoch: envelope.sentAtEpoch,
    };
  }
}
