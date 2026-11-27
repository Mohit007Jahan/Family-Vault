import { UUID, EpochTimestamp, DeviceTrustStatus, Base64String } from '@familyvault/shared-types';

export interface DeviceProps {
  readonly id: UUID;
  readonly userId: UUID;
  deviceName: string;
  platform: 'android' | 'ios' | 'desktop' | 'web';
  readonly identityPublicKey: Base64String; // Ed25519 Public Key
  signedPrekeyPublicKey: Base64String;      // X25519 Public Key
  signedPrekeySignature: Base64String;      // Signature over SPK
  trustStatus: DeviceTrustStatus;
  readonly enrolledAt: EpochTimestamp;
  lastSeenAt: EpochTimestamp;
  revokedAt?: EpochTimestamp;
}

export class Device {
  private readonly _id: UUID;
  private readonly _userId: UUID;
  private _deviceName: string;
  private _platform: 'android' | 'ios' | 'desktop' | 'web';
  private readonly _identityPublicKey: Base64String;
  private _signedPrekeyPublicKey: Base64String;
  private _signedPrekeySignature: Base64String;
  private _trustStatus: DeviceTrustStatus;
  private readonly _enrolledAt: EpochTimestamp;
  private _lastSeenAt: EpochTimestamp;
  private _revokedAt?: EpochTimestamp;

  constructor(props: DeviceProps) {
    this._id = props.id;
    this._userId = props.userId;
    this._deviceName = props.deviceName;
    this._platform = props.platform;
    this._identityPublicKey = props.identityPublicKey;
    this._signedPrekeyPublicKey = props.signedPrekeyPublicKey;
    this._signedPrekeySignature = props.signedPrekeySignature;
    this._trustStatus = props.trustStatus;
    this._enrolledAt = props.enrolledAt;
    this._lastSeenAt = props.lastSeenAt;
    this._revokedAt = props.revokedAt;
  }

  get id(): UUID { return this._id; }
  get userId(): UUID { return this._userId; }
  get deviceName(): string { return this._deviceName; }
  get platform(): string { return this._platform; }
  get identityPublicKey(): Base64String { return this._identityPublicKey; }
  get signedPrekeyPublicKey(): Base64String { return this._signedPrekeyPublicKey; }
  get signedPrekeySignature(): Base64String { return this._signedPrekeySignature; }
  get trustStatus(): DeviceTrustStatus { return this._trustStatus; }
  get enrolledAt(): EpochTimestamp { return this._enrolledAt; }
  get lastSeenAt(): EpochTimestamp { return this._lastSeenAt; }
  get revokedAt(): EpochTimestamp | undefined { return this._revokedAt; }

  verify(): void {
    if (this._trustStatus === DeviceTrustStatus.REVOKED) {
      throw new Error('Cannot verify a revoked device');
    }
    this._trustStatus = DeviceTrustStatus.VERIFIED;
    this._lastSeenAt = Date.now();
  }

  revoke(): void {
    this._trustStatus = DeviceTrustStatus.REVOKED;
    this._revokedAt = Date.now();
  }

  updateLastSeen(): void {
    this._lastSeenAt = Date.now();
  }

  updateSignedPrekey(spk: Base64String, sig: Base64String): void {
    if (this._trustStatus === DeviceTrustStatus.REVOKED) {
      throw new Error('Revoked devices cannot rotate prekeys');
    }
    this._signedPrekeyPublicKey = spk;
    this._signedPrekeySignature = sig;
    this._lastSeenAt = Date.now();
  }
}
