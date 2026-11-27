import {
  EncryptedPacketEnvelope,
  TransportType,
} from '@familyvault/shared-types';
import { DiscoveredPeerInfo } from '@familyvault/domain';
import { ITransportDriver } from './TransportManager';

declare const NativeModules: any;

function getReactNativeBridge(): { nativeNet: any; eventEmitter: any } | null {
  try {
    if (typeof NativeModules !== 'undefined' && NativeModules?.NativeNetworkModule) {
      const RN = typeof require !== 'undefined' ? require('react-native') : (globalThis as any).ReactNative;
      return {
        nativeNet: NativeModules.NativeNetworkModule,
        eventEmitter: RN?.DeviceEventEmitter || (globalThis as any).DeviceEventEmitter,
      };
    }
    const RN = typeof require !== 'undefined' ? require('react-native') : (globalThis as any).ReactNative;
    if (RN && RN.NativeModules && RN.NativeModules.NativeNetworkModule) {
      return {
        nativeNet: RN.NativeModules.NativeNetworkModule,
        eventEmitter: RN.DeviceEventEmitter,
      };
    }
  } catch {}
  return null;
}

function getNodeDgram(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') return req('dgram');
    }
  } catch {}
  return null;
}

function getNodeNet(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') return req('net');
    }
  } catch {}
  return null;
}

interface PeerSocketLocation {
  readonly ip: string;
  readonly tcpPort: number;
  readonly peerInfo: DiscoveredPeerInfo;
}

function generateSecurePeerId(): string {
  const ts = Date.now();
  let randHex = '';
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : null);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    cryptoObj.getRandomValues(bytes);
    randHex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  } else {
    const fallbackBytes = new Uint8Array(8);
    for (let i = 0; i < 8; i++) {
      fallbackBytes[i] = Math.floor(Math.random() * 256);
    }
    randHex = Array.from(fallbackBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return `peer_${ts}_${randHex}`;
}

export interface FileTransferProgressEvent {
  fileId: string;
  bytesTransferred: number;
  totalBytes: number;
  percent: number;
  direction: 'INCOMING' | 'OUTGOING';
}

export interface FileReceivedEvent {
  fileId: string;
  fileName: string;
  uri: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
}

export class LanSocketDriver implements ITransportDriver {
  readonly type = TransportType.DIRECT_LAN;
  private readonly localPeerId: string;
  private tcpPort: number;
  private readonly udpDiscoveryPort: number;

  private tcpServer: any = null;
  private udpSocket: any = null;
  private discoveryTimer: any = null;
  private isDiscovering = false;

  private nativeSubscriptions: any[] = [];
  private readonly knownPeers = new Map<string, PeerSocketLocation>();
  private packetListeners: ((envelope: EncryptedPacketEnvelope) => void)[] = [];
  private peerListeners: ((peer: DiscoveredPeerInfo) => void)[] = [];
  private fileReceivedListeners: ((event: FileReceivedEvent) => void)[] = [];
  private fileProgressListeners: ((event: FileTransferProgressEvent) => void)[] = [];

  constructor(options?: { localPeerId?: string; tcpPort?: number; udpPort?: number }) {
    this.localPeerId = options?.localPeerId || generateSecurePeerId();
    this.tcpPort = options?.tcpPort ?? 45679;
    this.udpDiscoveryPort = options?.udpPort ?? 45678;
  }

  isAvailable(): boolean {
    if (getReactNativeBridge() !== null) return true;
    const net = getNodeNet();
    const dgram = getNodeDgram();
    return !!(net && dgram);
  }

  getListeningTcpPort(): number {
    return this.tcpPort;
  }

  getLocalPeerId(): string {
    return this.localPeerId;
  }

  getKnownPeers(): PeerSocketLocation[] {
    return Array.from(this.knownPeers.values());
  }

  async startDiscovery(): Promise<void> {
    // FIX listener leak: verify if already running
    if (this.isDiscovering) {
      console.log('[LanSocketDriver] Discovery already started, ignoring redundant call');
      return;
    }

    // Clean up any existing listeners first before registering new ones
    for (const sub of this.nativeSubscriptions) {
      try {
        if (typeof sub?.remove === 'function') {
          sub.remove();
        }
      } catch {}
    }
    this.nativeSubscriptions = [];

    this.isDiscovering = true;

    // 1. Android / iOS Native Socket Module
    const bridge = getReactNativeBridge();
    if (bridge) {
      try {
        const { nativeNet, eventEmitter } = bridge;
        
        // Listen to native inbound TCP packets
        const packetSub = eventEmitter.addListener('onPacketReceived', (event: any) => {
          try {
            if (event && event.rawJson) {
              const envelope = JSON.parse(event.rawJson) as EncryptedPacketEnvelope;
              (envelope as any).fromIp = event.fromIp;
              (envelope as any).fromPort = event.fromPort;
              for (const listener of this.packetListeners) {
                listener(envelope);
              }
            }
          } catch (err) {
            console.warn('[LanSocketDriver] Inbound packet parse error:', err);
          }
        });
        this.nativeSubscriptions.push(packetSub);

        // Listen to native UDP discovery beacons
        const peerSub = eventEmitter.addListener('onPeerDiscovered', (peer: any) => {
          if (peer && peer.peerId && peer.peerId !== this.localPeerId) {
            const peerInfo: DiscoveredPeerInfo = {
              peerId: peer.peerId,
              transport: TransportType.DIRECT_LAN,
              addressHint: `${peer.ip}:${peer.tcpPort}`,
              lastSeenEpoch: Date.now(),
            };
            (peerInfo as any).ip = peer.ip;
            (peerInfo as any).tcpPort = peer.tcpPort || 45679;
            (peerInfo as any).familyId = peer.familyId || '';
            (peerInfo as any).familyName = peer.familyName || '';
            (peerInfo as any).inviteNonce = peer.inviteNonce || '';
            (peerInfo as any).deviceId = peer.deviceId || peer.peerId;
            (peerInfo as any).userId = peer.userId || '';
            (peerInfo as any).userName = peer.userName || peer.deviceName || '';
            (peerInfo as any).userNickname = peer.userNickname || '';
            (peerInfo as any).role = peer.role || 'MEMBER';

            const loc = {
              ip: peer.ip,
              tcpPort: peer.tcpPort || 45679,
              peerInfo,
            };

            this.knownPeers.set(peer.peerId, loc);
            if (peer.deviceId) {
              this.knownPeers.set(peer.deviceId, loc);
            }
            if (peer.userId) {
              this.knownPeers.set(peer.userId, loc);
            }

            for (const listener of this.peerListeners) {
              listener(peerInfo);
            }
          }
        });
        this.nativeSubscriptions.push(peerSub);

        // Listen to native file streaming events (FV.txt Section 42 & 32)
        const fileRecSub = eventEmitter.addListener('onFileReceived', (fileEvent: any) => {
          if (fileEvent && fileEvent.fileId) {
            for (const listener of this.fileReceivedListeners) {
              try {
                listener(fileEvent as FileReceivedEvent);
              } catch (e) {
                console.warn('[LanSocketDriver] onFileReceived listener error:', e);
              }
            }
          }
        });
        this.nativeSubscriptions.push(fileRecSub);

        const fileProgSub = eventEmitter.addListener('onFileTransferProgress', (progEvent: any) => {
          if (progEvent && progEvent.fileId) {
            for (const listener of this.fileProgressListeners) {
              try {
                listener(progEvent as FileTransferProgressEvent);
              } catch (e) {
                console.warn('[LanSocketDriver] onFileTransferProgress listener error:', e);
              }
            }
          }
        });
        this.nativeSubscriptions.push(fileProgSub);

        const status = await nativeNet.startP2P(this.localPeerId, this.tcpPort);
        if (status && status.tcpPort) {
          this.tcpPort = status.tcpPort;
        }
        console.log('[LanSocketDriver] Native P2P running on:', status);
        return;
      } catch (err) {
        console.warn('[LanSocketDriver] Native P2P start error:', err);
      }
    }

    // 2. Node.js fallback (Desktop / Tests)
    const net = getNodeNet();
    const dgram = getNodeDgram();
    if (!net || !dgram) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      try {
        this.tcpServer = net.createServer((socket: any) => {
          let buffer = '';
          socket.on('data', (chunk: any) => {
            buffer += chunk.toString('utf8');
            let newlineIdx: number;
            while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
              const line = buffer.substring(0, newlineIdx).trim();
              buffer = buffer.substring(newlineIdx + 1);
              if (line) {
                try {
                  const envelope = JSON.parse(line) as EncryptedPacketEnvelope;
                  (envelope as any).fromIp = socket.remoteAddress;
                  (envelope as any).fromPort = socket.remotePort;
                  for (const listener of this.packetListeners) {
                    listener(envelope);
                  }
                } catch (parseErr) {
                  console.error('[LanSocketDriver] Received malformed envelope:', parseErr);
                }
              }
            }
          });
          socket.on('error', () => {});
        });

        this.tcpServer.listen(this.tcpPort, '0.0.0.0', () => {
          const addr = this.tcpServer.address();
          if (addr && typeof addr === 'object') {
            this.tcpPort = addr.port;
          }
          resolve();
        });

        this.tcpServer.on('error', (err: any) => {
          reject(err);
        });
      } catch (err) {
        reject(err);
      }
    });

    await new Promise<void>(resolve => {
      try {
        this.udpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        this.udpSocket.on('message', (msg: any, rinfo: any) => {
          try {
            const data = JSON.parse(msg.toString('utf8'));
            if (data && data.type === 'FV_DISCOVERY_BEACON' && data.peerId !== this.localPeerId) {
              const peerInfo: DiscoveredPeerInfo = {
                peerId: data.peerId,
                transport: TransportType.DIRECT_LAN,
                addressHint: `${rinfo.address}:${data.tcpPort}`,
                lastSeenEpoch: Date.now(),
              };

              this.knownPeers.set(data.peerId, {
                ip: rinfo.address,
                tcpPort: data.tcpPort,
                peerInfo,
              });

              for (const listener of this.peerListeners) {
                listener(peerInfo);
              }
            }
          } catch {}
        });

        this.udpSocket.on('error', () => {});
        this.udpSocket.bind(this.udpDiscoveryPort, () => {
          try {
            this.udpSocket.setBroadcast(true);
          } catch {}
          resolve();
        });
      } catch {
        resolve();
      }
    });

    this.broadcastBeacon();
    this.discoveryTimer = setInterval(() => {
      this.broadcastBeacon();
    }, 3000);
  }

  private broadcastBeacon(): void {
    if (!this.udpSocket || !this.isDiscovering) return;
    try {
      const beaconPayload = JSON.stringify({
        type: 'FV_DISCOVERY_BEACON',
        peerId: this.localPeerId,
        tcpPort: this.tcpPort,
        timestamp: Date.now(),
      });
      const buffer = Buffer.from(beaconPayload, 'utf8');
      this.udpSocket.send(buffer, 0, buffer.length, this.udpDiscoveryPort, '255.255.255.255', () => {});
    } catch {}
  }

  // Allow manual peer registration for local loop/mesh networks
  registerPeerManually(peerId: string, ip: string, tcpPort: number): void {
    const peerInfo: DiscoveredPeerInfo = {
      peerId,
      transport: TransportType.DIRECT_LAN,
      addressHint: `${ip}:${tcpPort}`,
      lastSeenEpoch: Date.now(),
    };
    this.knownPeers.set(peerId, { ip, tcpPort, peerInfo });

    const bridge = getReactNativeBridge();
    if (bridge) {
      bridge.nativeNet.registerPeerManually(peerId, ip, tcpPort).catch(() => {});
    }

    for (const listener of this.peerListeners) {
      listener(peerInfo);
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
    const bridge = getReactNativeBridge();
    if (bridge) {
      if (typeof bridge.nativeNet.setBeaconMetadata === 'function') {
        bridge.nativeNet.setBeaconMetadata(familyId, familyName, inviteNonce).catch(() => {});
      }
      if (typeof bridge.nativeNet.setDeviceMetadata === 'function' && deviceId && userId) {
        bridge.nativeNet.setDeviceMetadata(
          deviceId,
          userId,
          userName || '',
          userNickname || '',
          role || 'MEMBER'
        ).catch(() => {});
      }
    }
  }

  async stopDiscovery(): Promise<void> {
    this.isDiscovering = false;

    for (const sub of this.nativeSubscriptions) {
      try {
        if (typeof sub?.remove === 'function') sub.remove();
      } catch {}
    }
    this.nativeSubscriptions = [];

    const bridge = getReactNativeBridge();
    if (bridge) {
      try {
        await bridge.nativeNet.stopP2P();
      } catch {}
    }

    if (this.discoveryTimer) {
      clearInterval(this.discoveryTimer);
      this.discoveryTimer = null;
    }
    if (this.udpSocket) {
      try { this.udpSocket.close(); } catch {}
      this.udpSocket = null;
    }
    if (this.tcpServer) {
      try { this.tcpServer.close(); } catch {}
      this.tcpServer = null;
    }
    this.knownPeers.clear();
  }

  getLocalIp(): string {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet?.getLocalIpAddress === 'function') {
      try {
        return bridge.nativeNet.getLocalIpAddress() || '';
      } catch {}
    }
    return '';
  }

  async sendPacket(peerId: string, envelope: EncryptedPacketEnvelope): Promise<boolean> {
    let targetIp: string | null = null;
    let targetPort = this.tcpPort;

    if (peerId.includes('.')) {
      targetIp = peerId;
    } else {
      const target = this.knownPeers.get(peerId);
      if (target) {
        targetIp = target.ip;
        targetPort = target.tcpPort;
      }
    }

    if (!targetIp) {
      for (const loc of this.knownPeers.values()) {
        if (
          loc.peerInfo.peerId === peerId ||
          (loc.peerInfo as any).deviceId === peerId ||
          (loc.peerInfo as any).userId === peerId
        ) {
          targetIp = loc.ip;
          targetPort = loc.tcpPort;
          break;
        }
      }
    }

    if (!targetIp) {
      return false;
    }

    const bridge = getReactNativeBridge();
    if (bridge) {
      try {
        const payloadStr = JSON.stringify(envelope);
        return await bridge.nativeNet.sendTcpPacket(targetIp, targetPort, payloadStr);
      } catch (err) {
        console.warn('[LanSocketDriver] sendTcpPacket error:', err);
        return false;
      }
    }

    const net = getNodeNet();
    if (!net) return false;

    return new Promise<boolean>(resolve => {
      try {
        const client = net.createConnection({ host: targetIp, port: targetPort }, () => {
          const payload = JSON.stringify(envelope) + '\n';
          client.write(payload, 'utf8', () => {
            client.end();
            resolve(true);
          });
        });

        client.on('error', () => {
          resolve(false);
        });

        client.setTimeout(2000, () => {
          client.destroy();
          resolve(false);
        });
      } catch {
        resolve(false);
      }
    });
  }

  async broadcastPacket(envelope: EncryptedPacketEnvelope): Promise<void> {
    // 1. TCP unicast to unique target addresses (deduplicate multiple keys pointing to same IP:port)
    const uniqueTargets = new Map<string, { ip: string; tcpPort: number }>();
    for (const loc of this.knownPeers.values()) {
      if (loc && loc.ip && (loc.ip !== '127.0.0.1' || loc.tcpPort !== this.tcpPort)) {
        const key = `${loc.ip}:${loc.tcpPort}`;
        if (!uniqueTargets.has(key)) {
          uniqueTargets.set(key, { ip: loc.ip, tcpPort: loc.tcpPort });
        }
      }
    }

    const bridge = getReactNativeBridge();
    const payloadStr = JSON.stringify(envelope);

    // 1. Dual-channel UDP broadcast FIRST so signaling and messages reach all LAN peers in <5ms
    if (bridge && typeof bridge.nativeNet.broadcastUdpPacket === 'function') {
      try {
        if (payloadStr.length < 60000) {
          bridge.nativeNet.broadcastUdpPacket(payloadStr, this.udpDiscoveryPort).catch(() => {});
        }
      } catch {}
    }

    // 2. TCP unicast to unique target addresses in background without blocking UI event loop
    const promises: Promise<boolean>[] = [];
    for (const target of uniqueTargets.values()) {
      if (bridge) {
        promises.push(
          bridge.nativeNet.sendTcpPacket(target.ip, target.tcpPort, payloadStr).catch(() => false)
        );
      } else {
        const net = getNodeNet();
        if (net) {
          promises.push(
            new Promise<boolean>(resolve => {
              try {
                const client = net.createConnection({ host: target.ip, port: target.tcpPort }, () => {
                  client.write(payloadStr + '\n', 'utf8', () => {
                    client.end();
                    resolve(true);
                  });
                });
                client.on('error', () => resolve(false));
                client.setTimeout(1000, () => {
                  client.destroy();
                  resolve(false);
                });
              } catch {
                resolve(false);
              }
            })
          );
        }
      }
    }

    // Do not freeze Hermes JS thread waiting for slow/dead TCP sockets
    Promise.all(promises).catch(() => {});
  }

  async startVoiceStream(targetIp: string, port = 45682): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.startVoiceStream === 'function') {
      try {
        return await bridge.nativeNet.startVoiceStream(targetIp, port);
      } catch (e) {
        console.warn('[LanSocketDriver] startVoiceStream error:', e);
      }
    }
    return false;
  }

  async stopVoiceStream(): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.stopVoiceStream === 'function') {
      try {
        return await bridge.nativeNet.stopVoiceStream();
      } catch (e) {
        console.warn('[LanSocketDriver] stopVoiceStream error:', e);
      }
    }
    return false;
  }

  async setMicMuted(muted: boolean): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.setMicMuted === 'function') {
      try {
        return await bridge.nativeNet.setMicMuted(muted);
      } catch (e) {
        console.warn('[LanSocketDriver] setMicMuted error:', e);
      }
    }
    return false;
  }

  async setSpeakerphoneOn(on: boolean): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.setSpeakerphoneOn === 'function') {
      try {
        return await bridge.nativeNet.setSpeakerphoneOn(on);
      } catch (e) {
        console.warn('[LanSocketDriver] setSpeakerphoneOn error:', e);
      }
    }
    return false;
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

  async sendFileStream(targetIp: string, filePath: string, fileId: string, port = 45680): Promise<boolean> {
    let resolvedIp = targetIp;
    if (resolvedIp.includes(':')) {
      resolvedIp = resolvedIp.split(':')[0] || resolvedIp;
    }
    if (!resolvedIp.includes('.')) {
      const match = this.knownPeers.get(targetIp);
      if (match?.ip) {
        resolvedIp = match.ip;
      } else {
        for (const loc of this.knownPeers.values()) {
          if (
            loc.peerInfo.peerId === targetIp ||
            (loc.peerInfo as any).deviceId === targetIp ||
            (loc.peerInfo as any).userId === targetIp
          ) {
            resolvedIp = loc.ip;
            break;
          }
        }
      }
    }
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.sendFileStream === 'function') {
      try {
        return await bridge.nativeNet.sendFileStream(resolvedIp, port, filePath, fileId);
      } catch (err) {
        console.warn('[LanSocketDriver] sendFileStream error:', err);
        return false;
      }
    }
    return false;
  }

  onFileReceived(callback: (event: FileReceivedEvent) => void): () => void {
    this.fileReceivedListeners.push(callback);
    return () => {
      this.fileReceivedListeners = this.fileReceivedListeners.filter(l => l !== callback);
    };
  }

  async startVideoStream(targetIp: string, port = 45684, useFront = true): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.startVideoStream === 'function') {
      try {
        return await bridge.nativeNet.startVideoStream(targetIp, port, useFront);
      } catch (e) {
        console.warn('[LanSocketDriver] startVideoStream error:', e);
      }
    }
    return false;
  }

  async stopVideoStream(): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.stopVideoStream === 'function') {
      try {
        return await bridge.nativeNet.stopVideoStream();
      } catch (e) {
        console.warn('[LanSocketDriver] stopVideoStream error:', e);
      }
    }
    return false;
  }

  async flipCamera(): Promise<boolean> {
    const bridge = getReactNativeBridge();
    if (bridge && typeof bridge.nativeNet.flipCamera === 'function') {
      try {
        return await bridge.nativeNet.flipCamera();
      } catch (e) {
        console.warn('[LanSocketDriver] flipCamera error:', e);
      }
    }
    return true;
  }
}
