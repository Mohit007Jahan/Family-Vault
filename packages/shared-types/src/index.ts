/**
 * FamilyVault Canonical Shared Types & DTO Definitions
 */

export type UUID = string;
export type EpochTimestamp = number; // Milliseconds since UNIX epoch
export type Base64String = string;
export type HexString = string;

/**
 * 1. Data Sensitivity Classification
 */
export enum DataClassification {
  PUBLIC = 'PUBLIC',
  INTERNAL = 'INTERNAL',
  PRIVATE = 'PRIVATE',
  HIGHLY_PRIVATE = 'HIGHLY_PRIVATE',
  SECRET = 'SECRET',
}

/**
 * 2. Cryptographic Role Definitions
 */
export enum FamilyRole {
  OWNER = 'OWNER',
  FAMILY_ADMIN = 'FAMILY_ADMIN',
  MEMBER = 'MEMBER',
  GROUP_ADMIN = 'GROUP_ADMIN',
  VAULT_OWNER = 'VAULT_OWNER',
}

/**
 * 3. Device Cryptographic Trust State
 */
export enum DeviceTrustStatus {
  UNTRUSTED = 'UNTRUSTED',
  PROVISIONAL = 'PROVISIONAL',
  VERIFIED = 'VERIFIED',
  REVOKED = 'REVOKED',
}

/**
 * 4. Multi-Transport Network Tiers
 */
export enum TransportType {
  DIRECT_LAN = 'DIRECT_LAN',
  NEARBY_P2P = 'NEARBY_P2P',
  BLUETOOTH = 'BLUETOOTH',
  DIRECT_INTERNET = 'DIRECT_INTERNET',
  RELAY = 'RELAY',
  OFFLINE = 'OFFLINE',
}

/**
 * 5. Message Delivery & Read Lifecycle
 */
export enum MessageDeliveryStatus {
  QUEUED = 'QUEUED',
  SENDING = 'SENDING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
}

/**
 * 6. Message Categories & Types
 */
export enum MessageType {
  TEXT = 'TEXT',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  AUDIO_VOICE_NOTE = 'AUDIO_VOICE_NOTE',
  DOCUMENT = 'DOCUMENT',
  POLL = 'POLL',
  LOCATION_EMERGENCY = 'LOCATION_EMERGENCY',
  SYSTEM_SECURITY = 'SYSTEM_SECURITY',
}

/**
 * 7. Bangladesh Six-Season + Core Themes
 */
export enum ThemeId {
  AUTO = 'AUTO',           // Follow Device System Mode (Light/Dark automatically)
  GRISHSHO = 'GRISHSHO',   // Summer (Grishto - terracotta/ochre)
  BORSHA = 'BORSHA',       // Monsoon (Borsha - indigo/emerald/raincloud)
  SHOROT = 'SHOROT',       // Autumn (Shorot - kashful white/azure)
  HEMONTO = 'HEMONTO',     // Late Autumn (Hemonto - harvest amber/olive)
  SHEET = 'SHEET',         // Winter (Sheet - frosted eucalyptus/fog pearl)
  BOSHONTO = 'BOSHONTO',   // Spring (Boshonto - palash flame/marigold)
  LIGHT = 'LIGHT',         // Clean Neutral Light
  DARK = 'DARK',           // Neutral Dark
  AMOLED = 'AMOLED',       // True Pitch Black (0% OLED pixel power)
}

/**
 * 8. Localization Languages
 */
export type SupportedLanguage = 'en' | 'bn';

/**
 * 9. Audio & Video Call Lifecycle
 */
export enum CallState {
  IDLE = 'IDLE',
  OFFERING = 'OFFERING',
  RINGING = 'RINGING',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ENDED = 'ENDED',
  REJECTED = 'REJECTED',
  BUSY = 'BUSY',
  FAILED = 'FAILED',
}

export enum CallType {
  VOICE = 'VOICE',
  VIDEO = 'VIDEO',
}

/**
 * 10. Live Location Sharing Durations
 */
export enum LocationShareDuration {
  FIFTEEN_MINUTES = 'FIFTEEN_MINUTES',
  ONE_HOUR = 'ONE_HOUR',
  UNTIL_DISABLED = 'UNTIL_DISABLED',
}

/**
 * 11. Causal Header & Vector Clock Architecture
 */
export type VectorClock = Record<string, number>; // { [deviceId: string]: counter }

export interface CausalHeader {
  readonly entityId: UUID;
  readonly entityType: string;
  readonly version: number;
  readonly vectorClock: VectorClock;
  readonly lamportTimestamp: number;
  readonly authorDeviceId: string;
  readonly contentHash: string; // SHA-256
  readonly parentHash?: string;
}

/**
 * 12. Encrypted Transport Envelope
 */
export interface EncryptedPacketEnvelope {
  readonly protocolVersion: number;
  readonly recipientEphemeralId: string;
  readonly senderEphemeralId: string;
  readonly nonce: Base64String; // 96-bit AEAD nonce
  readonly ciphertext: Base64String;
  readonly authTag: Base64String; // 128-bit Poly1305 / GCM tag
  readonly sentAtEpoch: EpochTimestamp;
  readonly expiresAtEpoch?: EpochTimestamp;
}

/**
 * 13. Family Invitation Payload (QR / Out-of-Band)
 */
export interface FamilyInviteTokenPayload {
  readonly familyId: UUID;
  readonly familyName: string;
  readonly inviteNonce: string; // Single-use 128-bit random token
  readonly issuedAt: EpochTimestamp;
  readonly expiresAt: EpochTimestamp; // 15-minute validity
  readonly ownerIdentityKey: Base64String; // Ed25519 public key
  readonly targetPublicKey?: Base64String; // Optional recipient binding
  readonly signature: Base64String; // Ed25519 signature from Family Owner
  readonly relayUrl?: string; // Optional Relay Server URL for cross-city / worldwide pairing
}
