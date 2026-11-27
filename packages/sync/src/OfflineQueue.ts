import { EncryptedPacketEnvelope } from '@familyvault/shared-types';
import { ITransportPort } from '@familyvault/domain';

function getNodeFs(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') return req('fs');
    }
  } catch {}
  return null;
}

function getNodePath(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') return req('path');
    }
  } catch {}
  return null;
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

export enum PacketPriority {
  EMERGENCY = 1,   // Emergency Alerts, Panic, SOS (Highest)
  TEXT_POLL = 2,   // Chat Texts, Polls, Reactions, Delivery ACKs
  VOICE_NOTE = 3,  // Audio voice recordings
  MEDIA = 4,       // Photos, Videos, Documents, Vault Files (Lowest)
}

export function inferPacketPriority(envelope: EncryptedPacketEnvelope): PacketPriority {
  const pType = ((envelope as any).packetType || '').toUpperCase();
  const action = ((envelope as any).action || '').toUpperCase();

  if (pType.includes('EMERGENCY') || pType.includes('PANIC') || pType.includes('ALERT') || action.includes('EMERGENCY')) {
    return PacketPriority.EMERGENCY;
  }
  if (pType.includes('VOICE') || pType.includes('AUDIO') || action.includes('VOICE')) {
    return PacketPriority.VOICE_NOTE;
  }
  if (
    pType.includes('IMAGE') ||
    pType.includes('VIDEO') ||
    pType.includes('FILE') ||
    pType.includes('DOC') ||
    pType.includes('VAULT') ||
    (envelope.ciphertext && envelope.ciphertext.length > 80000)
  ) {
    return PacketPriority.MEDIA;
  }
  return PacketPriority.TEXT_POLL;
}

function getHardwareNetworkType(): 'WIFI' | 'CELLULAR' | 'BLUETOOTH' | 'OFFLINE' {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    const net = g?.NativeModules?.NativeNetworkModule;
    if (net && typeof net.getDetailedNetworkType === 'function') {
      const detected = net.getDetailedNetworkType();
      if (detected === 'WIFI' || detected === 'HOTSPOT' || detected === 'ETHERNET') return 'WIFI';
      if (detected === 'CELLULAR') return 'CELLULAR';
      if (detected === 'BLUETOOTH') return 'BLUETOOTH';
      if (detected === 'OFFLINE') return 'OFFLINE';
    }
  } catch {}
  return 'WIFI';
}

export interface QueuedPacket {
  readonly id: string;
  readonly targetPeerId: string;
  readonly envelope: EncryptedPacketEnvelope;
  readonly queuedAtEpoch: number;
  attempts: number;
  priority?: PacketPriority;
  payloadSizeBytes?: number;
}

export class OfflineMessageQueue {
  private queue: QueuedPacket[] = [];
  private readonly storageFilePath: string | null = null;
  private isLoaded = false;
  private isDraining = false;
  private readonly MAX_QUEUE_SIZE = 200;

  constructor(customStorageDir?: string) {
    const fs = getNodeFs();
    const path = getNodePath();
    if (fs && path) {
      const dir = customStorageDir || process.cwd();
      this.storageFilePath = path.join(dir, 'familyvault-offline-queue.json');
    }
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (this.isLoaded) return;
    this.isLoaded = true;

    const fs = getNodeFs();
    if (fs && this.storageFilePath && fs.existsSync(this.storageFilePath)) {
      try {
        const raw = fs.readFileSync(this.storageFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.queue = parsed.slice(-this.MAX_QUEUE_SIZE);
        }
        return;
      } catch (err) {
        console.error('[OfflineMessageQueue] Load error:', err);
      }
    }

    // 2. Android Native Storage
    try {
      const nat = getNativeStorage();
      if (nat && typeof nat.getItem === 'function') {
        const raw = nat.getItem('fv_offline_queue');
        if (raw && typeof raw === 'string') {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.queue = parsed.slice(-this.MAX_QUEUE_SIZE);
            return;
          }
        }
      }
    } catch {}

    // 3. Web localStorage fallback
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        const raw = (globalThis as any).localStorage.getItem('fv_offline_queue');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.queue = parsed.slice(-this.MAX_QUEUE_SIZE);
          }
        }
      } catch {}
    }
  }

  private saveToDisk(): void {
    const fs = getNodeFs();
    if (fs && this.storageFilePath) {
      try {
        fs.writeFileSync(this.storageFilePath, JSON.stringify(this.queue, null, 2), 'utf8');
      } catch (err) {
        console.error('[OfflineMessageQueue] Save error:', err);
      }
    }

    // 2. Android Native Storage
    try {
      const nat = getNativeStorage();
      if (nat && typeof nat.setItem === 'function') {
        nat.setItem('fv_offline_queue', JSON.stringify(this.queue));
      }
    } catch {}

    // 3. Web localStorage fallback
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        (globalThis as any).localStorage.setItem('fv_offline_queue', JSON.stringify(this.queue));
      } catch {}
    }
  }

  async enqueue(
    targetPeerId: string,
    envelope: EncryptedPacketEnvelope,
    priority?: PacketPriority,
    payloadSizeBytes?: number
  ): Promise<void> {
    this.loadFromDisk();

    // Priority-aware queue cap: drop lowest priority, oldest item first when full
    while (this.queue.length >= this.MAX_QUEUE_SIZE) {
      let lowestIdx = -1;
      let lowestPriority = -1;
      for (let i = 0; i < this.queue.length; i++) {
        const itemAtI = this.queue[i];
        if (itemAtI) {
          const p = itemAtI.priority ?? PacketPriority.TEXT_POLL;
          if (p > lowestPriority) {
            lowestPriority = p;
            lowestIdx = i;
          }
        }
      }
      const idxToRemove = lowestIdx >= 0 ? lowestIdx : 0;
      const dropped = this.queue.splice(idxToRemove, 1)[0];
      console.warn(
        `[OfflineMessageQueue] Queue capacity (${this.MAX_QUEUE_SIZE}) exceeded, dropping packet ${dropped?.id} (priority ${dropped?.priority})`
      );
    }

    const resolvedPriority = priority || inferPacketPriority(envelope);
    const size = payloadSizeBytes || (envelope.ciphertext ? envelope.ciphertext.length : 100);

    const item: QueuedPacket = {
      id: `queue_${Date.now()}_${this.queue.length}`,
      targetPeerId,
      envelope,
      queuedAtEpoch: Date.now(),
      attempts: 0,
      priority: resolvedPriority,
      payloadSizeBytes: size,
    };
    this.queue.push(item);
    this.saveToDisk();
  }

  async drain(
    peerId: string,
    transport: ITransportPort,
    currentHardwareType?: 'WIFI' | 'CELLULAR' | 'BLUETOOTH' | 'OFFLINE'
  ): Promise<number> {
    if (this.isDraining) return 0;
    this.isDraining = true;

    try {
      this.loadFromDisk();
      const hardwareType = currentHardwareType || getHardwareNetworkType();
      const isCellular = hardwareType === 'CELLULAR';

      // 1. Filter items for this peer
      const pending = this.queue.filter(q => q.targetPeerId === peerId);

      // 2. Sort by Smart Priority: Emergency (1) > Texts/Polls (2) > Voice (3) > Media (4)
      pending.sort((a, b) => {
        const pA = a.priority ?? PacketPriority.TEXT_POLL;
        const pB = b.priority ?? PacketPriority.TEXT_POLL;
        if (pA !== pB) return pA - pB;
        return a.queuedAtEpoch - b.queuedAtEpoch;
      });

      let deliveredCount = 0;
      let stateChanged = false;

      for (const item of pending) {
        const prio = item.priority ?? PacketPriority.TEXT_POLL;

        // Smart Adaptive Bandwidth Rule:
        // On cellular data, pause large media uploads (> 100KB or priority MEDIA) until home Wi-Fi connects
        if (isCellular && (prio === PacketPriority.MEDIA || (item.payloadSizeBytes && item.payloadSizeBytes > 102400))) {
          // Leave queued without incrementing attempts, preserve metered cellular data
          continue;
        }

        item.attempts++;
        const delivered = await transport.sendPacket(item.targetPeerId, item.envelope);
        if (delivered) {
          this.queue = this.queue.filter(q => q.id !== item.id);
          deliveredCount++;
          stateChanged = true;
        } else if (item.attempts >= 5) {
          console.warn(
            `[OfflineMessageQueue] Packet ${item.id} exceeded max retries (${item.attempts}). Dropping from queue.`
          );
          this.queue = this.queue.filter(q => q.id !== item.id);
          stateChanged = true;
        }
      }

      if (stateChanged) {
        this.saveToDisk();
      }
      return deliveredCount;
    } finally {
      this.isDraining = false;
    }
  }

  size(): number {
    this.loadFromDisk();
    return this.queue.length;
  }

  getPendingForPeer(peerId: string): QueuedPacket[] {
    this.loadFromDisk();
    return this.queue.filter(q => q.targetPeerId === peerId);
  }

  clear(): void {
    this.queue = [];
    this.saveToDisk();
  }
}
