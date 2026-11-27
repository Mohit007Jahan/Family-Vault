import {
  EncryptedPacketEnvelope,
  TransportType,
} from '@familyvault/shared-types';
import { DiscoveredPeerInfo } from '@familyvault/domain';
import { ITransportDriver } from './TransportManager';

function getWebSocketClass(): any {
  if (typeof WebSocket !== 'undefined') {
    return WebSocket;
  }
  const g = typeof globalThis !== 'undefined' ? (globalThis as any) : typeof global !== 'undefined' ? (global as any) : null;
  if (g && g.WebSocket) {
    return g.WebSocket;
  }
  return null;
}

function getSimpleStorage(): { getItem(k: string): string | null; setItem(k: string, v: string): void } | null {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    const nat = g?.NativeModules?.NativeStorageModule;
    if (nat && typeof nat.getItem === 'function') {
      return nat;
    }
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage;
    }
  } catch {}
  return null;
}

export interface RelayDriverConfig {
  relayUrl?: string;
  familyRoomId?: string;
  deviceId?: string;
  enabled?: boolean;
}

export interface RelayPeerMetadata {
  deviceId?: string;
  userId?: string;
  userName?: string;
  userNickname?: string;
  familyId?: string;
  familyName?: string;
  role?: string;
  joinedAt?: number;
}

export class RelaySocketDriver implements ITransportDriver {
  readonly type = TransportType.RELAY;

  private ws: any = null;
  private isDiscovering = false;
  private isConnected = false;
  private reconnectTimer: any = null;
  private pingTimer: any = null;
  private reconnectDelay = 2000;

  private relayUrl = '';
  private familyRoomId = 'fv-family-room-default';
  private myPeerId = 'fv-peer-' + Date.now();
  private isEnabled = true;
  private myMetadata: RelayPeerMetadata = {};

  private packetListeners: ((envelope: EncryptedPacketEnvelope) => void)[] = [];
  private peerListeners: ((peer: DiscoveredPeerInfo) => void)[] = [];
  private statusListeners: ((status: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED') => void)[] = [];
  private knownPeers: Map<string, DiscoveredPeerInfo> = new Map();

  // Pending invite lookups awaiting response from relay server
  private pendingInviteLookups: Map<string, { resolve: (val: any) => void; timeout: any }> = new Map();

  constructor(config?: RelayDriverConfig) {
    this.loadSettings();

    if (config?.relayUrl) this.relayUrl = config.relayUrl;
    if (config?.familyRoomId) this.familyRoomId = config.familyRoomId;
    if (config?.deviceId) {
      this.myPeerId = config.deviceId;
      this.myMetadata.deviceId = config.deviceId;
    }
    if (config?.enabled !== undefined) this.isEnabled = config.enabled;
  }

  private loadSettings(): void {
    const storage = getSimpleStorage();
    if (storage) {
      try {
        const savedUrl = storage.getItem('fv_relay_url');
        if (savedUrl && savedUrl.trim()) {
          this.relayUrl = savedUrl.trim();
        }
        const savedEnabled = storage.getItem('fv_relay_enabled');
        if (savedEnabled !== null) {
          this.isEnabled = savedEnabled === 'true';
        }
        const savedRoom = storage.getItem('fv_family_id');
        if (savedRoom && savedRoom.trim()) {
          this.familyRoomId = 'room-' + savedRoom.trim();
        }
      } catch {}
    }
  }

  private notifyStatus(status: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'): void {
    for (const listener of this.statusListeners) {
      try {
        listener(status);
      } catch {}
    }
  }

  onStatusChanged(callback: (status: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED') => void): () => void {
    this.statusListeners.push(callback);
    return () => {
      this.statusListeners = this.statusListeners.filter(l => l !== callback);
    };
  }

  updateFamilyRoom(familyId: string, deviceId?: string): void {
    if (familyId && familyId.trim()) {
      const newRoom = 'room-' + familyId.trim();
      const newPeerId = deviceId || this.myPeerId;
      if (this.familyRoomId !== newRoom || this.myPeerId !== newPeerId) {
        this.familyRoomId = newRoom;
        if (deviceId) {
          this.myPeerId = deviceId;
          this.myMetadata.deviceId = deviceId;
        }
        if (this.isConnected) {
          this.reconnect();
        }
      }
    }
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
    this.myMetadata = {
      ...this.myMetadata,
      familyId,
      familyName,
      deviceId: deviceId || this.myPeerId,
      userId,
      userName,
      userNickname,
      role,
    };
    if (familyId) {
      this.updateFamilyRoom(familyId, deviceId);
    }
    // Broadcast presence update over WebSocket if connected
    if (this.isConnected && this.ws) {
      try {
        this.ws.send(
          JSON.stringify({
            action: 'PRESENCE_ANNOUNCE',
            roomId: this.familyRoomId,
            peerId: this.myPeerId,
            metadata: this.myMetadata,
          })
        );
      } catch {}
    }
  }

  setRelayConfig(url: string, enabled: boolean, familyId?: string): void {
    let cleanUrl = url.trim();
    if (cleanUrl && !cleanUrl.startsWith('ws://') && !cleanUrl.startsWith('wss://')) {
      cleanUrl = 'ws://' + cleanUrl;
    }
    this.relayUrl = cleanUrl;
    this.isEnabled = enabled;
    if (familyId) {
      this.familyRoomId = 'room-' + familyId.trim();
    }
    const storage = getSimpleStorage();
    if (storage) {
      try {
        storage.setItem('fv_relay_url', this.relayUrl);
        storage.setItem('fv_relay_enabled', enabled ? 'true' : 'false');
      } catch {}
    }
    this.reconnect();
  }

  isAvailable(): boolean {
    return getWebSocketClass() !== null;
  }

  getRelayUrl(): string {
    return this.relayUrl;
  }

  /**
   * Resolves effective connection URL for the local WebSocket client.
   * If the configured relay address points to this device's own local Wi-Fi IP,
   * loopback (127.0.0.1) is used so router AP isolation cannot drop local IPC packets.
   */
  getEffectiveConnectUrl(): string {
    if (!this.relayUrl) return '';
    try {
      const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
      const nat = g?.NativeModules?.NativeNetworkModule;
      if (nat && typeof nat.getLocalIpAddress === 'function') {
        const localIp = nat.getLocalIpAddress();
        if (localIp && localIp !== '127.0.0.1' && this.relayUrl.includes(localIp)) {
          return this.relayUrl.replace(localIp, '127.0.0.1');
        }
      }
    } catch {}
    return this.relayUrl;
  }

  /**
   * Extracts clean hostname or IP without protocol, port or path
   * e.g. "ws://192.168.1.100:45679" -> "192.168.1.100"
   * e.g. "wss://relay.familyvault.app/ws" -> "relay.familyvault.app"
   */
  extractRelayHost(): string {
    if (!this.relayUrl) return '';
    const clean = this.relayUrl
      .replace(/^wss?:\/\//i, '')
      .replace(/^relay:/i, '')
      .replace(/^wss?:\/\//i, '');
    const hostWithPort = clean.split('/')[0] || '';
    return hostWithPort.split(':')[0] || '';
  }

  isRelayEnabled(): boolean {
    return this.isEnabled;
  }

  isRelayConnected(): boolean {
    return this.isConnected;
  }

  async startDiscovery(): Promise<void> {
    if (this.isDiscovering) return;
    this.isDiscovering = true;
    if (this.isEnabled) {
      this.connect();
    }
  }

  async stopDiscovery(): Promise<void> {
    this.isDiscovering = false;
    this.cleanup();
  }

  private connect(): void {
    if (!this.isEnabled) {
      this.notifyStatus('DISCONNECTED');
      return;
    }
    if (!this.relayUrl || !this.relayUrl.trim()) {
      this.notifyStatus('DISCONNECTED');
      return;
    }
    this.cleanupSocket();

    const WS = getWebSocketClass();
    if (!WS) {
      console.warn('[RelaySocketDriver] WebSocket implementation not available');
      this.notifyStatus('DISCONNECTED');
      return;
    }

    try {
      this.notifyStatus('CONNECTING');
      const targetUrl = this.getEffectiveConnectUrl();
      this.ws = new WS(targetUrl);

      this.ws.onopen = () => {
        this.isConnected = true;
        this.reconnectDelay = 2000;
        this.startPing();
        this.notifyStatus('CONNECTED');

        // Send zero-knowledge join message with blind room identifier + metadata
        try {
          this.ws.send(
            JSON.stringify({
              action: 'JOIN_ROOM',
              roomId: this.familyRoomId,
              peerId: this.myPeerId,
              metadata: this.myMetadata,
              timestamp: Date.now(),
            })
          );
        } catch (err) {
          console.warn('[RelaySocketDriver] Error sending join frame:', err);
        }
      };

      this.ws.onmessage = (event: any) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : event.data?.toString();
          if (!raw) return;
          const msg = JSON.parse(raw);
          this.handleInboundRelayMessage(msg);
        } catch (err) {
          console.warn('[RelaySocketDriver] Parse error on inbound message:', err);
        }
      };

      this.ws.onerror = (err: any) => {
        console.warn('[RelaySocketDriver] WebSocket error:', err?.message || err);
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.knownPeers.clear();
        this.stopPing();
        this.notifyStatus('DISCONNECTED');
        this.scheduleReconnect();
      };
    } catch (err) {
      console.warn('[RelaySocketDriver] Connect failure:', err);
      this.notifyStatus('DISCONNECTED');
      this.scheduleReconnect();
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.isConnected) {
        try {
          this.ws.send(JSON.stringify({ action: 'PING', timestamp: Date.now() }));
        } catch {}
      }
    }, 25000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (!this.isDiscovering || !this.isEnabled) return;
    if (this.reconnectTimer) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 30000);
      this.connect();
    }, this.reconnectDelay);
  }

  private reconnect(): void {
    this.cleanup();
    if (this.isDiscovering && this.isEnabled) {
      this.connect();
    }
  }

  private cleanupSocket(): void {
    this.stopPing();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.isConnected = false;
  }

  private cleanup(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupSocket();
    this.knownPeers.clear();
  }

  private handleInboundRelayMessage(msg: any): void {
    if (!msg || typeof msg !== 'object') return;

    switch (msg.action) {
      case 'ROOM_JOINED': {
        const peersWithMeta = Array.isArray(msg.peersWithMeta) ? msg.peersWithMeta : [];
        if (peersWithMeta.length > 0) {
          for (const item of peersWithMeta) {
            if (item.peerId && item.peerId !== this.myPeerId) {
              this.registerRemotePeer(item.peerId, item.metadata);
            }
          }
        } else {
          const peers = Array.isArray(msg.peers) ? msg.peers : [];
          for (const peerId of peers) {
            if (peerId !== this.myPeerId) {
              this.registerRemotePeer(peerId);
            }
          }
        }
        break;
      }

      case 'PEER_JOINED': {
        if (msg.peerId && msg.peerId !== this.myPeerId) {
          this.registerRemotePeer(msg.peerId, msg.metadata);
        }
        break;
      }

      case 'PRESENCE_UPDATE': {
        if (msg.peerId && msg.peerId !== this.myPeerId) {
          this.registerRemotePeer(msg.peerId, msg.metadata);
        }
        break;
      }

      case 'PEER_LEFT': {
        if (msg.peerId) {
          this.knownPeers.delete(msg.peerId);
        }
        break;
      }

      case 'ENVELOPE': {
        if (msg.envelope) {
          const env = msg.envelope as EncryptedPacketEnvelope;
          // Ignore loopback reflections of our own packets
          if (env.senderEphemeralId === this.myPeerId) return;

          // Notify all local packet listeners
          for (const listener of this.packetListeners) {
            try {
              listener(env);
            } catch (err) {
              console.error('[RelaySocketDriver] Error in listener:', err);
            }
          }
        }
        break;
      }

      case 'INVITE_RESOLVED': {
        const cleanNonce = (msg.nonce || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const pending = this.pendingInviteLookups.get(cleanNonce);
        if (pending) {
          clearTimeout(pending.timeout);
          this.pendingInviteLookups.delete(cleanNonce);
          pending.resolve(msg.payload || null);
        }
        break;
      }

      case 'INVITE_NOT_FOUND': {
        const cleanNonce = (msg.nonce || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const pending = this.pendingInviteLookups.get(cleanNonce);
        if (pending) {
          clearTimeout(pending.timeout);
          this.pendingInviteLookups.delete(cleanNonce);
          pending.resolve(null);
        }
        break;
      }

      case 'PONG':
        // Heartbeat ACK
        break;

      default:
        break;
    }
  }

  private registerRemotePeer(peerId: string, metadata?: RelayPeerMetadata): void {
    const cleanHost = this.extractRelayHost();
    const effectiveDeviceId = metadata?.deviceId || peerId;
    const peerInfo: DiscoveredPeerInfo = {
      peerId: effectiveDeviceId,
      transport: TransportType.RELAY,
      addressHint: cleanHost ? `${cleanHost}:45679` : `relay:${this.relayUrl}`,
      lastSeenEpoch: Date.now(),
      // Attach rich user / device profile for instant chat & calling
      ...(metadata?.userId ? { userId: metadata.userId } : {}),
      ...(metadata?.userName ? { userName: metadata.userName } : {}),
      ...(metadata?.userNickname ? { userNickname: metadata.userNickname } : {}),
      ...(metadata?.role ? { role: metadata.role } : {}),
      ...(metadata?.familyId ? { familyId: metadata.familyId } : {}),
      ...(metadata?.familyName ? { familyName: metadata.familyName } : {}),
    } as any;

    this.knownPeers.set(effectiveDeviceId, peerInfo);
    if (peerId !== effectiveDeviceId) {
      this.knownPeers.set(peerId, peerInfo);
    }
    if (metadata?.userId) {
      this.knownPeers.set(metadata.userId, peerInfo);
    }

    for (const listener of this.peerListeners) {
      try {
        listener(peerInfo);
      } catch (err) {
        console.error('[RelaySocketDriver] Error notifying peer listener:', err);
      }
    }
  }

  async sendPacket(peerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean> {
    if (!this.isEnabled || !this.ws || !this.isConnected) {
      return false;
    }
    try {
      this.ws.send(
        JSON.stringify({
          action: 'DIRECT_ENVELOPE',
          roomId: this.familyRoomId,
          targetPeerId: peerId,
          envelope,
        })
      );
      return true;
    } catch (err) {
      console.warn('[RelaySocketDriver] sendPacket error:', err);
      return false;
    }
  }

  async broadcastPacket(envelope: EncryptedPacketEnvelope): Promise<void> {
    if (!this.isEnabled || !this.ws || !this.isConnected) {
      return;
    }
    try {
      this.ws.send(
        JSON.stringify({
          action: 'BROADCAST_ENVELOPE',
          roomId: this.familyRoomId,
          envelope,
        })
      );
    } catch (err) {
      console.warn('[RelaySocketDriver] broadcastPacket error:', err);
    }
  }

  async publishInvite(inviteNonce: string, payload: any): Promise<boolean> {
    if (!this.ws || !this.isConnected) return false;
    try {
      this.ws.send(
        JSON.stringify({
          action: 'PUBLISH_INVITE',
          inviteNonce,
          payload,
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  async lookupInvite(inviteNonce: string, timeoutMs = 4000): Promise<any | null> {
    const cleanNonce = (inviteNonce || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanNonce) return null;

    // Proactively connect to relay if not connected
    if (!this.isConnected && this.relayUrl) {
      this.connect();
      // Wait up to 1.5s for WebSocket handshake
      await new Promise(r => setTimeout(r, 1500));
    }

    if (!this.ws || !this.isConnected) return null;

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingInviteLookups.delete(cleanNonce);
        resolve(null);
      }, timeoutMs);

      this.pendingInviteLookups.set(cleanNonce, { resolve, timeout });

      try {
        this.ws.send(
          JSON.stringify({
            action: 'LOOKUP_INVITE',
            inviteNonce: cleanNonce,
          })
        );
      } catch {
        clearTimeout(timeout);
        this.pendingInviteLookups.delete(cleanNonce);
        resolve(null);
      }
    });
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

  getKnownRelayPeers(): DiscoveredPeerInfo[] {
    return Array.from(this.knownPeers.values());
  }
}
