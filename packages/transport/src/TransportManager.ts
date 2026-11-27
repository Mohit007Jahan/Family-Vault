import {
  EncryptedPacketEnvelope,
  TransportType,
} from '@familyvault/shared-types';
import { ITransportPort, DiscoveredPeerInfo } from '@familyvault/domain';

export interface ITransportDriver {
  readonly type: TransportType;
  isAvailable(): boolean;
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  sendPacket(peerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean>;
  broadcastPacket(envelope: EncryptedPacketEnvelope): Promise<void>;
  onPacketReceived(callback: (envelope: EncryptedPacketEnvelope) => void): () => void;
  onPeerDiscovered(callback: (peer: DiscoveredPeerInfo) => void): () => void;
}

export class MemoryLoopbackDriver implements ITransportDriver {
  readonly type = TransportType.DIRECT_LAN;
  private isDiscovering = false;
  private packetListeners: ((envelope: EncryptedPacketEnvelope) => void)[] = [];
  private peerListeners: ((peer: DiscoveredPeerInfo) => void)[] = [];

  isAvailable(): boolean {
    return true;
  }

  async startDiscovery(): Promise<void> {
    this.isDiscovering = true;
  }

  async stopDiscovery(): Promise<void> {
    this.isDiscovering = false;
  }

  async sendPacket(peerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean> {
    for (const listener of this.packetListeners) {
      listener(envelope);
    }
    return true;
  }

  async broadcastPacket(envelope: EncryptedPacketEnvelope): Promise<void> {
    for (const listener of this.packetListeners) {
      listener(envelope);
    }
  }

  onPacketReceived(callback: (envelope: EncryptedPacketEnvelope) => void): () => void {
    this.packetListeners.push(callback);
    return () => {
      this.packetListeners = this.packetListeners.filter(l => l !== callback);
    };
  }

  onPeerDiscovered(callback: (peer: DiscoveredPeerInfo) => void): () => void {
    this.peerListeners.push(callback);
    return () => {
      this.peerListeners = this.peerListeners.filter(l => l !== callback);
    };
  }

  simulatePeerDiscovery(peer: DiscoveredPeerInfo): void {
    for (const listener of this.peerListeners) {
      listener(peer);
    }
  }
}

import { LanSocketDriver, FileTransferProgressEvent, FileReceivedEvent } from './LanSocketDriver';
import { RelaySocketDriver } from './RelaySocketDriver';
import { WifiDirectFileBeam, BeamProgressEvent } from './WifiDirectTransport';

declare const NativeModules: any;

function getNativeNetwork(): any {
  try {
    if (typeof NativeModules !== 'undefined' && NativeModules?.NativeNetworkModule) {
      return NativeModules.NativeNetworkModule;
    }
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : typeof global !== 'undefined' ? (global as any) : null;
    if (g && g.NativeModules && g.NativeModules.NativeNetworkModule) {
      return g.NativeModules.NativeNetworkModule;
    }
    const RN = typeof require !== 'undefined' ? require('react-native') : g ? g.ReactNative : null;
    if (RN && RN.NativeModules && RN.NativeModules.NativeNetworkModule) {
      return RN.NativeModules.NativeNetworkModule;
    }
  } catch {}
  return null;
}

function isReactNative(): boolean {
  if (typeof navigator !== 'undefined' && (navigator as any).product === 'ReactNative') {
    return true;
  }
  if (typeof NativeModules !== 'undefined') {
    return true;
  }
  const g = typeof globalThis !== 'undefined' ? (globalThis as any) : typeof global !== 'undefined' ? (global as any) : null;
  if (g && (g.NativeModules || g.ReactNative || g.__fbBatchedBridge || g.nativeCallSyncHook)) {
    return true;
  }
  return false;
}

export interface NetworkSummary {
  transportType: TransportType;
  peerCount: number;
  hardwareType: 'WIFI' | 'CELLULAR' | 'BLUETOOTH' | 'OFFLINE';
  statusText: string;
  statusTextBn: string;
}

interface PeerEntry extends DiscoveredPeerInfo {
  lastSeenAt: number;
}

export class TransportManager implements ITransportPort {
  private drivers: Map<TransportType, ITransportDriver> = new Map();
  private activeTransportType: TransportType = TransportType.OFFLINE;
  private discoveredPeers: Map<string, PeerEntry> = new Map();
  private peerCleanupInterval: any = null;
  private relayDriver: RelaySocketDriver | null = null;

  private packetSubscribers: ((envelope: EncryptedPacketEnvelope) => void)[] = [];
  private peerSubscribers: ((peer: DiscoveredPeerInfo) => void)[] = [];

  constructor(defaultDriver?: ITransportDriver) {
    if (defaultDriver) {
      this.registerDriver(defaultDriver);
      this.activeTransportType = defaultDriver.type;
    } else {
      if (!isReactNative()) {
        // MemoryLoopbackDriver is strictly for test / Node environments, not in React Native
        const loopback = new MemoryLoopbackDriver();
        this.registerDriver(loopback);
      } else {
        const lanDriver = new LanSocketDriver();
        if (lanDriver.isAvailable()) {
          this.registerDriver(lanDriver);
        } else {
          console.warn('[TransportManager] Running in React Native environment without available network driver yet');
        }
      }

      // Initialize Zero-Knowledge Global Family Relay Driver (Worldwide)
      const relay = new RelaySocketDriver();
      if (relay.isAvailable()) {
        this.registerDriver(relay);
        this.relayDriver = relay;
      }

      this.activeTransportType = TransportType.OFFLINE;
    }

    // Cleanup interval that evicts stale peers not seen in last 60 seconds every 30 seconds
    this.peerCleanupInterval = setInterval(() => {
      this.evictStalePeers();
    }, 30000);
  }

  dispose(): void {
    if (this.peerCleanupInterval) {
      clearInterval(this.peerCleanupInterval);
      this.peerCleanupInterval = null;
    }
  }

  private evictStalePeers(): void {
    const now = Date.now();
    let changed = false;
    for (const [peerId, peer] of this.discoveredPeers.entries()) {
      const lastSeen = peer.lastSeenAt || peer.lastSeenEpoch || 0;
      if (now - lastSeen >= 60000) {
        this.discoveredPeers.delete(peerId);
        changed = true;
      }
    }
    if (changed) {
      this.updateActiveTransportType();
    }
  }

  registerDriver(driver: ITransportDriver): void {
    this.drivers.set(driver.type, driver);
    // Inbound packets received from network driver notify local subscribers
    driver.onPacketReceived(envelope => {
      for (const sub of this.packetSubscribers) {
        try {
          sub(envelope);
        } catch (err) {
          console.error('[TransportManager] Error in inbound packet subscriber callback:', err);
        }
      }
    });
    driver.onPeerDiscovered(peer => {
      const now = Date.now();
      const entry: PeerEntry = {
        ...peer,
        lastSeenEpoch: peer.lastSeenEpoch || now,
        lastSeenAt: now,
      };
      this.discoveredPeers.set(peer.peerId, entry);
      if ((peer as any).deviceId) {
        this.discoveredPeers.set((peer as any).deviceId, entry);
      }
      if ((peer as any).userId) {
        this.discoveredPeers.set((peer as any).userId, entry);
      }
      this.updateActiveTransportType();
      for (const sub of this.peerSubscribers) {
        try {
          sub(entry);
        } catch (err) {
          console.error('[TransportManager] Error in peer subscriber callback:', err);
        }
      }
    });
  }

  getActiveTransportType(): TransportType {
    this.evictStalePeers();
    if (this.discoveredPeers.size === 0) {
      const nativeNet = getNativeNetwork();
      if (nativeNet && typeof nativeNet.getDetailedNetworkType === 'function') {
        try {
          const detected = nativeNet.getDetailedNetworkType();
          if (detected === 'CELLULAR') return TransportType.DIRECT_INTERNET;
          if (detected === 'BLUETOOTH') return TransportType.BLUETOOTH;
          if (detected === 'HOTSPOT' || detected === 'WIFI' || detected === 'ETHERNET') return TransportType.DIRECT_LAN;
          if (detected === 'OFFLINE') return TransportType.OFFLINE;
        } catch {}
      }
      return TransportType.OFFLINE;
    }
    return this.activeTransportType;
  }

  getNetworkSummary(): NetworkSummary {
    this.evictStalePeers();
    const activePeers = this.getDiscoveredPeers();
    const peerCount = activePeers.length;
    let hardwareType: 'WIFI' | 'CELLULAR' | 'BLUETOOTH' | 'OFFLINE' = 'OFFLINE';
    const nativeNet = getNativeNetwork();
    if (nativeNet && typeof nativeNet.getDetailedNetworkType === 'function') {
      try {
        const detected = nativeNet.getDetailedNetworkType();
        if (detected === 'WIFI' || detected === 'HOTSPOT' || detected === 'ETHERNET') {
          hardwareType = 'WIFI';
        } else if (detected === 'CELLULAR' || detected === 'BLUETOOTH' || detected === 'OFFLINE') {
          hardwareType = detected;
        }
      } catch {}
    } else {
      hardwareType = peerCount > 0 ? 'WIFI' : 'OFFLINE';
    }

    if (peerCount > 0) {
      let lanPeers = 0;
      let relayPeers = 0;
      for (const p of activePeers) {
        if (p.transport === TransportType.RELAY) relayPeers++;
        else lanPeers++;
      }

      if (lanPeers > 0 && relayPeers > 0) {
        return {
          transportType: this.activeTransportType,
          peerCount,
          hardwareType,
          statusText: `LAN (${lanPeers}) + Relay (${relayPeers})`,
          statusTextBn: `ওয়াই-ফাই (${lanPeers}) + রিলে (${relayPeers})`,
        };
      }
      if (relayPeers > 0 && lanPeers === 0) {
        return {
          transportType: TransportType.RELAY,
          peerCount,
          hardwareType,
          statusText: `Remote City Relay (${relayPeers} peer${relayPeers > 1 ? 's' : ''})`,
          statusTextBn: `দূরবর্তী শহর রিলে (${relayPeers} ডিভাইস)`,
        };
      }
      return {
        transportType: this.activeTransportType,
        peerCount,
        hardwareType,
        statusText: `Direct LAN (${peerCount} peer${peerCount > 1 ? 's' : ''})`,
        statusTextBn: `ডিরেক্ট ওয়াই-ফাই (${peerCount} ডিভাইস)`,
      };
    }

    if (hardwareType === 'WIFI') {
      return {
        transportType: TransportType.DIRECT_LAN,
        peerCount: 0,
        hardwareType: 'WIFI',
        statusText: 'Wi-Fi (Searching Peers...)',
        statusTextBn: 'ওয়াই-ফাই (ডিভাইস খোঁজা হচ্ছে...)',
      };
    }

    if (hardwareType === 'CELLULAR') {
      return {
        transportType: TransportType.DIRECT_INTERNET,
        peerCount: 0,
        hardwareType: 'CELLULAR',
        statusText: 'Cellular Data (Standby)',
        statusTextBn: 'মোবাইল ডাটা (স্ট্যান্ডবাই)',
      };
    }

    if (hardwareType === 'BLUETOOTH') {
      return {
        transportType: TransportType.BLUETOOTH,
        peerCount: 0,
        hardwareType: 'BLUETOOTH',
        statusText: 'Bluetooth P2P (Standby)',
        statusTextBn: 'ব্লুটুথ পিয়ার (স্ট্যান্ডবাই)',
      };
    }

    return {
      transportType: TransportType.OFFLINE,
      peerCount: 0,
      hardwareType: 'OFFLINE',
      statusText: 'Offline',
      statusTextBn: 'অফলাইন',
    };
  }

  getDiscoveredPeers(): DiscoveredPeerInfo[] {
    const now = Date.now();
    const seen = new Set<string>();
    const activePeers: DiscoveredPeerInfo[] = [];
    for (const peer of this.discoveredPeers.values()) {
      if (seen.has(peer.peerId)) continue;
      const lastSeen = peer.lastSeenAt || peer.lastSeenEpoch || 0;
      if (now - lastSeen < 60000) {
        seen.add(peer.peerId);
        activePeers.push(peer);
      }
    }
    return activePeers;
  }

  setBeaconMetadata(
    familyId: string,
    familyName: string,
    inviteNonce: string,
    deviceId?: string,
    userId?: string,
    userName?: string,
    userNickname?: string,
    role?: string
  ): void {
    const lan = this.drivers.get(TransportType.DIRECT_LAN) as LanSocketDriver | undefined;
    if (lan && typeof (lan as any).setBeaconMetadata === 'function') {
      (lan as any).setBeaconMetadata(familyId, familyName, inviteNonce, deviceId, userId, userName, userNickname, role);
    }
    if (this.relayDriver) {
      this.relayDriver.setBeaconMetadata(familyId, familyName, inviteNonce, deviceId, userId, userName, userNickname, role);
    }
  }

  async startDiscovery(): Promise<void> {
    for (const driver of this.drivers.values()) {
      if (driver.isAvailable()) {
        await driver.startDiscovery();
      }
    }
  }

  async stopDiscovery(): Promise<void> {
    for (const driver of this.drivers.values()) {
      await driver.stopDiscovery();
    }
  }

  registerPeerManually(peerId: string, ip: string, port = 45679): void {
    const lan = this.drivers.get(TransportType.DIRECT_LAN) as LanSocketDriver | undefined;
    if (lan && typeof (lan as any).registerPeerManually === 'function') {
      (lan as any).registerPeerManually(peerId, ip, port);
    }
    const now = Date.now();
    const entry: PeerEntry = {
      peerId,
      transport: TransportType.DIRECT_LAN,
      addressHint: `${ip}:${port}`,
      lastSeenEpoch: now,
      lastSeenAt: now,
    };
    this.discoveredPeers.set(peerId, entry);
    this.updateActiveTransportType();
  }

  async sendPacket(peerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean> {
    // Smart Adaptive Bandwidth Queuing (suggestion.txt Step 8):
    // On metered cellular data, defer large media (> 150KB) to preserve cellular bandwidth,
    // while Emergency Alerts (Priority 1) and Chat Texts (Priority 2) are transmitted immediately.
    const summary = this.getNetworkSummary();
    const isCellular = summary.hardwareType === 'CELLULAR';
    const packetType = ((envelope as any).packetType || '').toUpperCase();
    const action = ((envelope as any).action || '').toUpperCase();

    const isEmergency = packetType.includes('EMERGENCY') || packetType.includes('PANIC') || packetType.includes('ALERT') || action.includes('EMERGENCY');
    const isLargeMedia =
      packetType.includes('IMAGE') ||
      packetType.includes('VIDEO') ||
      packetType.includes('FILE') ||
      packetType.includes('DOC') ||
      (envelope.ciphertext && envelope.ciphertext.length > 150000);

    if (isCellular && isLargeMedia && !isEmergency) {
      console.log(`[TransportManager] Deferring large media packet to Wi-Fi to preserve cellular mobile data`);
      return false;
    }

    // Dynamic routing: select best driver for target peer
    const peer = this.discoveredPeers.get(peerId);
    const targetType = peer?.transport || this.activeTransportType;
    const driver = this.drivers.get(targetType) || Array.from(this.drivers.values())[0];

    if (driver && driver.isAvailable()) {
      return await driver.sendPacket(peerId, envelope);
    }
    return false;
  }

  async broadcastPacket(envelope: EncryptedPacketEnvelope): Promise<void> {
    for (const driver of this.drivers.values()) {
      if (driver.isAvailable()) {
        await driver.broadcastPacket(envelope);
      }
    }
    // FIX self-loopback echo bug: Outbound packets are NOT echoed to local packetSubscribers.
    // Only notify local subscribers for INBOUND packets (received from the network driver).
  }

  onPacketReceived(callback: (envelope: EncryptedPacketEnvelope) => void): () => void {
    this.packetSubscribers.push(callback);
    return () => {
      this.packetSubscribers = this.packetSubscribers.filter(s => s !== callback);
    };
  }

  onPeerDiscovered(callback: (peer: DiscoveredPeerInfo) => void): () => void {
    this.peerSubscribers.push(callback);
    return () => {
      this.peerSubscribers = this.peerSubscribers.filter(s => s !== callback);
    };
  }

  private updateActiveTransportType(): void {
    if (this.discoveredPeers.size === 0) {
      this.activeTransportType = TransportType.OFFLINE;
      return;
    }
    // Priority order: LAN > Nearby > Internet P2P > Bluetooth > Relay
    const priority = [
      TransportType.DIRECT_LAN,
      TransportType.NEARBY_P2P,
      TransportType.DIRECT_INTERNET,
      TransportType.BLUETOOTH,
      TransportType.RELAY,
    ];
    for (const type of priority) {
      if (Array.from(this.discoveredPeers.values()).some(p => p.transport === type)) {
        this.activeTransportType = type;
        return;
      }
    }
  }

  async startVoiceStream(targetIp: string, port = 45682): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.startVoiceStream === 'function') {
      try {
        return await net.startVoiceStream(targetIp, port);
      } catch (err) {
        console.warn('[TransportManager] startVoiceStream error:', err);
      }
    }
    return false;
  }

  async stopVoiceStream(): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.stopVoiceStream === 'function') {
      try {
        return await net.stopVoiceStream();
      } catch (err) {
        console.warn('[TransportManager] stopVoiceStream error:', err);
      }
    }
    return false;
  }

  async setMicMuted(muted: boolean): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.setMicMuted === 'function') {
      try {
        return await net.setMicMuted(muted);
      } catch (err) {
        console.warn('[TransportManager] setMicMuted error:', err);
      }
    }
    return false;
  }

  async setSpeakerphoneOn(on: boolean): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.setSpeakerphoneOn === 'function') {
      try {
        return await net.setSpeakerphoneOn(on);
      } catch (err) {
        console.warn('[TransportManager] setSpeakerphoneOn error:', err);
      }
    }
    return false;
  }

  async startVideoStream(targetIp: string, port = 45684, useFront = true): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.startVideoStream === 'function') {
      try {
        return await net.startVideoStream(targetIp, port, useFront);
      } catch (err) {
        console.warn('[TransportManager] startVideoStream error:', err);
      }
    }
    return false;
  }

  async stopVideoStream(): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.stopVideoStream === 'function') {
      try {
        return await net.stopVideoStream();
      } catch (err) {
        console.warn('[TransportManager] stopVideoStream error:', err);
      }
    }
    return false;
  }

  async flipCamera(): Promise<boolean> {
    const net = getNativeNetwork();
    if (net && typeof net.flipCamera === 'function') {
      try {
        return await net.flipCamera();
      } catch (err) {
        console.warn('[TransportManager] flipCamera error:', err);
      }
    }
    return true;
  }

  async beamFileDirect(
    targetIp: string,
    filePath: string,
    fileId?: string,
    onProgress?: (progress: BeamProgressEvent) => void
  ): Promise<boolean> {
    const beam = new WifiDirectFileBeam();
    return beam.beamFile(targetIp, filePath, fileId, onProgress);
  }

  getRelayDriver(): RelaySocketDriver | null {
    return this.relayDriver;
  }

  setRelayConfig(url: string, enabled: boolean, familyId?: string): void {
    if (this.relayDriver) {
      this.relayDriver.setRelayConfig(url, enabled, familyId);
    }
  }

  getRelayStatus(): { url: string; enabled: boolean; isConnected: boolean } {
    return {
      url: this.relayDriver?.getRelayUrl() || '',
      enabled: this.relayDriver?.isRelayEnabled() ?? false,
      isConnected: this.relayDriver?.isRelayConnected() ?? false,
    };
  }

  getRelayHost(): string {
    return this.relayDriver?.extractRelayHost() || '';
  }

  async publishInviteToRelay(inviteNonce: string, payload: any): Promise<boolean> {
    if (this.relayDriver) {
      return await this.relayDriver.publishInvite(inviteNonce, payload);
    }
    return false;
  }

  async lookupInviteFromRelay(inviteNonce: string, timeoutMs = 4000): Promise<any | null> {
    if (this.relayDriver) {
      return await this.relayDriver.lookupInvite(inviteNonce, timeoutMs);
    }
    return null;
  }

  onRelayStatusChanged(callback: (status: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED') => void): () => void {
    if (this.relayDriver && typeof (this.relayDriver as any).onStatusChanged === 'function') {
      return (this.relayDriver as any).onStatusChanged(callback);
    }
    return () => {};
  }

  async sendFileStream(peerIdOrIp: string, filePath: string, fileId: string): Promise<boolean> {
    const lan = this.drivers.get(TransportType.DIRECT_LAN) as LanSocketDriver | undefined;
    if (!lan) return false;

    let targetIp: string | undefined = undefined;
    if (peerIdOrIp && (peerIdOrIp.includes('.') || peerIdOrIp.includes(':'))) {
      targetIp = peerIdOrIp.split(':')[0] || peerIdOrIp;
    } else {
      const peer = this.discoveredPeers.get(peerIdOrIp);
      if (peer && peer.addressHint) {
        targetIp = peer.addressHint.split(':')[0] || peer.addressHint;
      } else {
        const known = lan.getKnownPeers().find(
          p =>
            p.peerInfo.peerId === peerIdOrIp ||
            (p.peerInfo as any).deviceId === peerIdOrIp ||
            (p.peerInfo as any).userId === peerIdOrIp
        );
        if (known) targetIp = known.ip;
      }
    }

    if (!targetIp) {
      console.warn(`[TransportManager] Target peer ${peerIdOrIp} IP not found for file stream`);
      return false;
    }

    return await lan.sendFileStream(targetIp, filePath, fileId);
  }

  onFileReceived(callback: (event: FileReceivedEvent) => void): () => void {
    const lan = this.drivers.get(TransportType.DIRECT_LAN) as LanSocketDriver | undefined;
    if (lan && typeof (lan as any).onFileReceived === 'function') {
      return (lan as any).onFileReceived(callback);
    }
    return () => {};
  }

  onFileTransferProgress(callback: (event: FileTransferProgressEvent) => void): () => void {
    const lan = this.drivers.get(TransportType.DIRECT_LAN) as LanSocketDriver | undefined;
    if (lan && typeof (lan as any).onFileTransferProgress === 'function') {
      return (lan as any).onFileTransferProgress(callback);
    }
    return () => {};
  }
}

