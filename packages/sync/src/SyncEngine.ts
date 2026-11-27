import { ITransportPort, DiscoveredPeerInfo, ICryptoPort } from '@familyvault/domain';
import { EncryptedPacketEnvelope } from '@familyvault/shared-types';
import { bytesToBase64, CryptoService } from '@familyvault/crypto';
import { OfflineMessageQueue } from './OfflineQueue';

export interface SyncCheckpoint {
  readonly deviceId: string;
  readonly lastSyncedLamport: number;
  readonly updatedAtEpoch: number;
}

function getNativeStorage(): any {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    if (g?.NativeModules?.NativeStorageModule) return g.NativeModules.NativeStorageModule;
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') return null;
    if (typeof require !== 'undefined') {
      try {
        const RN = require('react-native');
        if (RN?.NativeModules?.NativeStorageModule) return RN.NativeModules.NativeStorageModule;
      } catch {}
    }
  } catch {}
  return null;
}

export class SyncEngine {
  private checkpoints: Map<string, SyncCheckpoint> = new Map();
  private processedEnvelopeIds: Set<string> = new Set();
  private currentLamportClock = 0;
  private isDraining = false;
  private familyId = 'family-vault-default';
  readonly offlineQueue: OfflineMessageQueue;
  private readonly crypto: ICryptoPort;

  private syncListeners: ((peerId: string, count: number) => void)[] = [];
  private persistTimer: any = null;

  constructor(
    private readonly transport: ITransportPort,
    cryptoOrDir?: ICryptoPort | string,
    customStorageDir?: string
  ) {
    if (typeof cryptoOrDir === 'string') {
      this.crypto = new CryptoService();
      this.offlineQueue = new OfflineMessageQueue(cryptoOrDir);
    } else {
      this.crypto = cryptoOrDir || new CryptoService();
      this.offlineQueue = new OfflineMessageQueue(customStorageDir);
    }

    this.loadPersistedState();

    // 1. Inbound packet listener
    this.transport.onPacketReceived(this.handleInboundEnvelope.bind(this));

    // 2. Peer discovery listener: automatically drain queued messages upon peer connection
    this.transport.onPeerDiscovered(this.handlePeerDiscovered.bind(this));
  }

  setFamilyId(familyId: string): void {
    this.familyId = familyId;
  }

  getLamportClock(): number {
    return this.currentLamportClock;
  }

  advanceLamportClock(inboundClock?: number): number {
    if (typeof inboundClock === 'number') {
      this.currentLamportClock = Math.max(this.currentLamportClock, inboundClock) + 1;
    } else {
      this.currentLamportClock++;
    }
    this.schedulePersist();
    return this.currentLamportClock;
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistLamportClock();
      this.persistProcessedEnvelopeIds();
    }, 3000);
  }

  private loadPersistedState(): void {
    // 1. Android Native Storage
    try {
      const nat = getNativeStorage();
      if (nat && typeof nat.getItem === 'function') {
        const savedClock = nat.getItem('fv_sync_lamport');
        if (savedClock) {
          const parsed = parseInt(savedClock, 10);
          if (!isNaN(parsed) && parsed > 0) {
            this.currentLamportClock = parsed;
          }
        }
        const savedProcessed = nat.getItem('fv_sync_processed');
        if (savedProcessed) {
          const parsed = JSON.parse(savedProcessed);
          if (Array.isArray(parsed)) {
            this.processedEnvelopeIds = new Set(parsed.slice(-1000));
          }
        }
      }
    } catch {}

    // 2. Web localStorage fallback
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        const savedClock = (globalThis as any).localStorage.getItem('fv_sync_lamport');
        if (savedClock) {
          const parsed = parseInt(savedClock, 10);
          if (!isNaN(parsed) && parsed > 0) {
            this.currentLamportClock = parsed;
          }
        }
      } catch {}

      try {
        const savedProcessed = (globalThis as any).localStorage.getItem('fv_sync_processed');
        if (savedProcessed) {
          const parsed = JSON.parse(savedProcessed);
          if (Array.isArray(parsed)) {
            // Keep last 1000
            this.processedEnvelopeIds = new Set(parsed.slice(-1000));
          }
        }
      } catch {}
    }
  }

  private persistLamportClock(): void {
    // 1. Android Native Storage
    try {
      const nat = getNativeStorage();
      if (nat && typeof nat.setItem === 'function') {
        nat.setItem('fv_sync_lamport', this.currentLamportClock.toString());
      }
    } catch {}

    // 2. Web localStorage fallback
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        (globalThis as any).localStorage.setItem(
          'fv_sync_lamport',
          this.currentLamportClock.toString()
        );
      } catch {}
    }
  }

  private persistProcessedEnvelopeIds(): void {
    const items = Array.from(this.processedEnvelopeIds).slice(-1000);
    const json = JSON.stringify(items);

    // 1. Android Native Storage
    try {
      const nat = getNativeStorage();
      if (nat && typeof nat.setItem === 'function') {
        nat.setItem('fv_sync_processed', json);
      }
    } catch {}

    // 2. Web localStorage fallback
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        (globalThis as any).localStorage.setItem('fv_sync_processed', json);
      } catch {}
    }
  }

  private handleInboundEnvelope(envelope: EncryptedPacketEnvelope): void {
    const envelopeId = `${envelope.senderEphemeralId}:${envelope.sentAtEpoch}`;
    // Deduplication check
    if (this.processedEnvelopeIds.has(envelopeId)) {
      return;
    }
    this.processedEnvelopeIds.add(envelopeId);
    this.advanceLamportClock();

    // Capped set: keep last 1000
    while (this.processedEnvelopeIds.size > 1000) {
      const firstKey = this.processedEnvelopeIds.values().next().value;
      if (firstKey) this.processedEnvelopeIds.delete(firstKey);
      else break;
    }
    this.schedulePersist();
  }

  private async handlePeerDiscovered(peer: DiscoveredPeerInfo): Promise<void> {
    // FIX concurrent drain race: guard with isDraining
    if (this.isDraining) return;
    this.isDraining = true;
    try {
      // Automatically drain pending offline messages for this newly discovered peer
      const drained = await this.offlineQueue.drain(peer.peerId, this.transport);
      if (drained > 0) {
        for (const listener of this.syncListeners) {
          try {
            listener(peer.peerId, drained);
          } catch (err) {
            console.error('[SyncEngine] Sync listener error:', err);
          }
        }
      }
    } finally {
      this.isDraining = false;
    }
  }

  async sendOrQueue(targetPeerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean> {
    this.advanceLamportClock();
    // Try sending directly first
    const delivered = await this.transport.sendPacket(targetPeerId, envelope);
    if (!delivered) {
      // Peer offline or unreachable: queue for automatic dispatch upon reconnection
      await this.offlineQueue.enqueue(targetPeerId, envelope);
      return false;
    }
    return true;
  }

  getCheckpoint(deviceId: string): SyncCheckpoint | null {
    return this.checkpoints.get(deviceId) || null;
  }

  updateCheckpoint(deviceId: string, lamport: number): void {
    this.checkpoints.set(deviceId, {
      deviceId,
      lastSyncedLamport: lamport,
      updatedAtEpoch: Date.now(),
    });
  }

  private generateNonce(): Uint8Array {
    if (typeof (this.crypto as any).generateNonce === 'function') {
      return (this.crypto as any).generateNonce();
    }
    return this.crypto.randomBytes(12);
  }

  private async encryptPayload(
    payload: Uint8Array,
    key: Uint8Array
  ): Promise<{ ciphertext: Uint8Array; nonce: Uint8Array; authTag: Uint8Array }> {
    if (typeof (this.crypto as any).encrypt === 'function') {
      return await (this.crypto as any).encrypt(payload, key);
    }
    const nonce = this.generateNonce();
    const { ciphertext, authTag } = await this.crypto.encryptAesGcm(key, payload, nonce);
    return { ciphertext, nonce, authTag };
  }

  async triggerSync(targetDeviceId: string, familyId?: string): Promise<void> {
    const famId = familyId || this.familyId;
    const cp = this.getCheckpoint(targetDeviceId);
    const lastLamport = cp ? cp.lastSyncedLamport : 0;
    const syncPayload = new TextEncoder().encode(
      JSON.stringify({
        type: 'SYNC_CHECKPOINT_REQUEST',
        targetDeviceId,
        lastSyncedLamport: lastLamport,
        lamportClock: this.currentLamportClock,
        requestedAt: Date.now(),
      })
    );

    // FIX plaintext sync packets: derive syncKey from family ID sha256('sync:' + familyId)
    // and encrypt payload with AES-GCM
    const syncKey = await this.crypto.sha256(
      new TextEncoder().encode('sync:' + famId)
    );
    const { ciphertext, nonce, authTag } = await this.encryptPayload(syncPayload, syncKey);

    const envelope: EncryptedPacketEnvelope = {
      protocolVersion: 1,
      recipientEphemeralId: targetDeviceId,
      senderEphemeralId: 'local-sync-engine',
      nonce: bytesToBase64(nonce),
      ciphertext: bytesToBase64(ciphertext),
      authTag: bytesToBase64(authTag),
      sentAtEpoch: Date.now(),
    };
    await this.transport.broadcastPacket(envelope);
  }

  onSyncCompleted(callback: (peerId: string, count: number) => void): () => void {
    this.syncListeners.push(callback);
    return () => {
      this.syncListeners = this.syncListeners.filter(l => l !== callback);
    };
  }
}
