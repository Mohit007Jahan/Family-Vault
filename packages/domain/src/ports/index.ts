import { EncryptedPacketEnvelope, TransportType } from '@familyvault/shared-types';

export interface KeyPairBytes {
  readonly publicKey: Uint8Array;
  readonly privateKey: Uint8Array;
}

export interface ICryptoPort {
  generateEd25519KeyPair(): Promise<KeyPairBytes>;
  generateX25519KeyPair(): Promise<KeyPairBytes>;
  sign(privateKey: Uint8Array, message: Uint8Array): Promise<Uint8Array>;
  verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): Promise<boolean>;
  diffieHellman(privateKey: Uint8Array, publicKey: Uint8Array): Promise<Uint8Array>;
  encryptAesGcm(key: Uint8Array, plaintext: Uint8Array, nonce: Uint8Array, associatedData?: Uint8Array): Promise<{ ciphertext: Uint8Array; authTag: Uint8Array }>;
  decryptAesGcm(key: Uint8Array, ciphertext: Uint8Array, nonce: Uint8Array, authTag: Uint8Array, associatedData?: Uint8Array): Promise<Uint8Array>;
  deriveKeyArgon2id(password: string, salt: Uint8Array): Promise<Uint8Array>;
  randomBytes(length: number): Uint8Array;
  sha256(data: Uint8Array): Promise<Uint8Array>;
}

export interface IKeyStorePort {
  storeSecretKey(alias: string, keyBytes: Uint8Array): Promise<void>;
  getSecretKey(alias: string): Promise<Uint8Array | null>;
  deleteSecretKey(alias: string): Promise<void>;
  hasSecretKey(alias: string): Promise<boolean>;
}

export interface DiscoveredPeerInfo {
  readonly peerId: string;
  readonly transport: TransportType;
  readonly addressHint?: string;
  readonly lastSeenEpoch: number;
}

export interface ITransportPort {
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  broadcastPacket(envelope: EncryptedPacketEnvelope): Promise<void>;
  sendPacket(peerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean>;
  onPacketReceived(callback: (envelope: EncryptedPacketEnvelope) => void): () => void;
  onPeerDiscovered(callback: (peer: DiscoveredPeerInfo) => void): () => void;
  getActiveTransportType(): TransportType;
  startVoiceStream?(targetIp: string, port?: number): Promise<boolean>;
  stopVoiceStream?(): Promise<boolean>;
  setMicMuted?(muted: boolean): Promise<boolean>;
  setSpeakerphoneOn?(on: boolean): Promise<boolean>;
  startVideoStream?(targetIp: string, port?: number, useFront?: boolean): Promise<boolean>;
  stopVideoStream?(): Promise<boolean>;
  flipCamera?(): Promise<boolean>;
  sendFileStream?(peerId: string, filePath: string, fileId: string): Promise<boolean>;
  onFileReceived?(callback: (event: any) => void): () => void;
  onFileTransferProgress?(callback: (event: any) => void): () => void;
  setBeaconMetadata?(
    familyId: string,
    familyName: string,
    inviteNonce: string,
    deviceId?: string,
    userId?: string,
    userName?: string,
    userNickname?: string,
    role?: string
  ): void;
}
