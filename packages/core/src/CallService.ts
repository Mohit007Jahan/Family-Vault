import {
  CallState,
  CallType,
  EncryptedPacketEnvelope,
  TransportType,
} from '@familyvault/shared-types';
import {
  ITransportPort,
  ICryptoPort,
  IDeviceRepository,
  IUserRepository,
  IFamilyRepository,
} from '@familyvault/domain';
import {
  generateSecureId,
  bytesToBase64,
  base64ToBytes,
} from '@familyvault/crypto';

function getNativeStorage(): any {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : typeof global !== 'undefined' ? (global as any) : null;
    if (g?.NativeModules?.NativeStorageModule) {
      return g.NativeModules.NativeStorageModule;
    }
    const RN = typeof require !== 'undefined' ? require('react-native') : null;
    if (RN?.NativeModules?.NativeStorageModule) {
      return RN.NativeModules.NativeStorageModule;
    }
  } catch {}
  return null;
}

function getNativeNetwork(): any {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : typeof global !== 'undefined' ? (global as any) : null;
    if (g?.NativeModules?.NativeNetworkModule) return g.NativeModules.NativeNetworkModule;
    const RN = typeof require !== 'undefined' ? require('react-native') : g ? g.ReactNative : null;
    return RN?.NativeModules?.NativeNetworkModule || null;
  } catch {
    return null;
  }
}

export interface ActiveCall {
  readonly callId: string;
  readonly conversationId: string;
  callType: CallType;
  readonly peerName: string;
  readonly isIncoming: boolean;
  peerIp?: string;
  state: CallState;
  durationSeconds: number;
  isMuted: boolean;
  isSpeaker: boolean;
  isVideoEnabled: boolean;
  isCameraFront: boolean;
}

export interface CallHistoryRecord {
  callId: string;
  conversationId: string;
  callType: CallType;
  peerName: string;
  isIncoming: boolean;
  status: 'COMPLETED' | 'MISSED' | 'DECLINED' | 'BUSY';
  durationSeconds: number;
  timestamp: number;
}

export class CallService {
  private currentCall: ActiveCall | null = null;
  private callListeners: ((call: ActiveCall | null) => void)[] = [];
  private callTimer: any = null;
  private callHistory: CallHistoryRecord[] = [];
  private familyId: string = 'family-default-vault';

  constructor(
    private readonly transport: ITransportPort,
    private readonly crypto: ICryptoPort,
    private readonly deviceRepo?: IDeviceRepository,
    private readonly userRepo?: IUserRepository,
    private readonly familyRepo?: IFamilyRepository
  ) {
    this.initFamily();
    this.transport.onPacketReceived(packet => {
      this.handleInboundCallPacket(packet).catch(err => {
        console.warn('[CallService] Inbound call packet error:', err);
      });
    });
  }

  private async initFamily(): Promise<void> {
    try {
      if (this.familyRepo) {
        const fam = typeof (this.familyRepo as any).getFamily === 'function'
          ? await this.familyRepo.getFamily()
          : typeof (this.familyRepo as any).getDefaultFamily === 'function'
          ? await (this.familyRepo as any).getDefaultFamily()
          : null;
        if (fam?.id) {
          this.familyId = fam.id;
        }
      }
    } catch {}
  }

  setFamilyId(familyId: string): void {
    if (familyId) this.familyId = familyId;
  }

  async getFamilyId(): Promise<string> {
    if (this.familyId && this.familyId !== 'family-default-vault') {
      return this.familyId;
    }
    if (this.familyRepo) {
      try {
        const fam = typeof (this.familyRepo as any).getFamily === 'function'
          ? await this.familyRepo.getFamily()
          : typeof (this.familyRepo as any).getDefaultFamily === 'function'
          ? await (this.familyRepo as any).getDefaultFamily()
          : null;
        if (fam?.id) {
          this.familyId = fam.id;
          return fam.id;
        }
      } catch {}
    }
    return this.familyId || 'family-default-vault';
  }

  private async getCallFamilyKey(): Promise<Uint8Array> {
    const familyId = await this.getFamilyId();
    return this.crypto.sha256(
      new TextEncoder().encode(`call-family-key:${familyId}`)
    );
  }

  async getCallHistory(): Promise<CallHistoryRecord[]> {
    if (this.callHistory.length === 0) {
      try {
        const nat = getNativeStorage();
        if (nat && typeof nat.getItem === 'function') {
          const raw = nat.getItem('fv_call_history');
          if (raw) {
            this.callHistory = JSON.parse(raw);
          }
        }
      } catch {}
    }
    return [...this.callHistory];
  }

  private async recordCall(record: CallHistoryRecord): Promise<void> {
    this.callHistory.unshift(record);
    if (this.callHistory.length > 100) {
      this.callHistory = this.callHistory.slice(0, 100);
    }
    try {
      const nat = getNativeStorage();
      if (nat && typeof nat.setItem === 'function') {
        nat.setItem('fv_call_history', JSON.stringify(this.callHistory));
      }
    } catch {}
  }

  getCurrentCall(): ActiveCall | null {
    return this.currentCall;
  }

  onCallChanged(callback: (call: ActiveCall | null) => void): () => void {
    this.callListeners.push(callback);
    return () => {
      this.callListeners = this.callListeners.filter(l => l !== callback);
    };
  }

  private notify(): void {
    const snapshot = this.currentCall ? { ...this.currentCall } : null;
    for (const listener of this.callListeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('[CallService] Listener error:', err);
      }
    }
  }

  private startDurationTimer(): void {
    this.stopDurationTimer();
    this.callTimer = setInterval(() => {
      if (this.currentCall && this.currentCall.state === CallState.CONNECTED) {
        this.currentCall.durationSeconds += 1;
        this.notify();
      }
    }, 1000);
  }

  private stopDurationTimer(): void {
    if (this.callTimer) {
      clearInterval(this.callTimer);
      this.callTimer = null;
    }
  }

  private async getCallChannelKey(myId: string, peerId: string): Promise<Uint8Array> {
    const channelTag = [myId, peerId].sort().join(':');
    return this.crypto.sha256(
      new TextEncoder().encode(`call-channel:${channelTag}`)
    );
  }

  private resolveMediaTargetHost(peerId?: string): string | undefined {
    let targetIp: string | undefined = undefined;
    if (typeof (this.transport as any).getDiscoveredPeers === 'function') {
      const peers = (this.transport as any).getDiscoveredPeers() || [];
      let match: any = null;
      if (peerId) {
        match = peers.find(
          (p: any) =>
            p.peerId === peerId ||
            p.userId === peerId ||
            (p as any).deviceId === peerId
        );
      }
      if (!match && peers.length > 0) {
        match = peers.find((p: any) => (p.transport === TransportType.DIRECT_LAN && p.ip) || p.addressHint);
        if (!match) match = peers[0];
      }

      if (match) {
        if (match.transport === TransportType.DIRECT_LAN && match.ip && /^\d+\.\d+\.\d+\.\d+$/.test(match.ip)) {
          targetIp = match.ip;
        } else if (match.addressHint) {
          const hint: string = match.addressHint;
          if (hint.startsWith('relay:') || hint.includes('ws://') || hint.includes('wss://')) {
            targetIp = (this.transport as any).getRelayHost?.() || '';
          } else {
            const extracted = hint.split(':')[0];
            targetIp = (extracted === 'relay') ? ((this.transport as any).getRelayHost?.() || '') : extracted;
          }
        }
      }
    }

    if (!targetIp || targetIp === 'relay') {
      const relayHost = (this.transport as any).getRelayHost?.();
      if (relayHost) targetIp = relayHost;
    }
    return targetIp;
  }

  startCall(
    conversationId: string,
    peerName: string,
    callType: CallType = CallType.VOICE,
    peerId?: string
  ): ActiveCall {
    const callId = generateSecureId('call');
    const targetIp = this.resolveMediaTargetHost(peerId);

    this.currentCall = {
      callId,
      conversationId,
      callType,
      peerName,
      peerIp: targetIp,
      isIncoming: false,
      state: CallState.OFFERING,
      durationSeconds: 0,
      isMuted: false,
      isSpeaker: true,
      isVideoEnabled: callType === CallType.VIDEO,
      isCameraFront: true,
    };
    (this.currentCall as any).peerEphemeralId = peerId;
    this.notify();

    let localIp = '';
    try {
      if (typeof (this.transport as any).getLocalIp === 'function') {
        localIp = (this.transport as any).getLocalIp();
      }
    } catch {}

    // Broadcast encrypted call offer packet over LAN
    this.sendSignalingPacket(
      'CALL_OFFER',
      {
        callId,
        conversationId,
        callType,
        peerName: 'Family Member',
        targetPeerId: peerId,
        senderIp: localIp,
        timestamp: Date.now(),
      },
      peerId || 'broadcast'
    );

    // 35-second unanswered call timeout (callee not reachable or did not answer)
    setTimeout(() => {
      if (
        this.currentCall &&
        this.currentCall.callId === callId &&
        (this.currentCall.state === CallState.OFFERING || this.currentCall.state === CallState.RINGING)
      ) {
        this.recordCall({
          callId,
          conversationId,
          callType,
          peerName,
          isIncoming: false,
          status: 'MISSED',
          durationSeconds: 0,
          timestamp: Date.now(),
        });
        this.currentCall.state = CallState.ENDED;
        this.notify();
        setTimeout(() => {
          if (this.currentCall?.callId === callId) {
            this.currentCall = null;
            this.notify();
          }
        }, 1500);
      }
    }, 35000);

    return this.currentCall;
  }

  acceptCall(): void {
    if (!this.currentCall || this.currentCall.state !== CallState.RINGING) return;
    getNativeStorage()?.stopRingtone();
    this.currentCall.state = CallState.CONNECTED;
    this.startDurationTimer();
    this.notify();

    let localIp = '';
    try {
      if (typeof (this.transport as any).getLocalIp === 'function') {
        localIp = (this.transport as any).getLocalIp();
      }
    } catch {}

    const peerEphemId = (this.currentCall as any).peerEphemeralId || 'broadcast';
    this.sendSignalingPacket(
      'CALL_ACCEPT',
      {
        callId: this.currentCall.callId,
        accepted: true,
        targetPeerId: peerEphemId,
        senderIp: localIp,
      },
      peerEphemId
    );

    let targetIp = this.currentCall.peerIp || this.resolveMediaTargetHost(peerEphemId);
    if (targetIp) this.currentCall.peerIp = targetIp;

    if (targetIp) {
      if (typeof (this.transport as any).startVoiceStream === 'function') {
        (this.transport as any).startVoiceStream(targetIp).catch((e: any) => {
          console.warn('[CallService] startVoiceStream error:', e);
        });
      } else {
        try { getNativeNetwork()?.startVoiceStream(targetIp, 45682); } catch {}
      }
      if (this.currentCall.callType === CallType.VIDEO) {
        if (typeof (this.transport as any).startVideoStream === 'function') {
          (this.transport as any).startVideoStream(targetIp).catch((e: any) => {
            console.warn('[CallService] startVideoStream error:', e);
          });
        } else {
          try { getNativeNetwork()?.startVideoStream(targetIp, 45684, true); } catch {}
        }
      }
    }
    if (typeof (this.transport as any).setSpeakerphoneOn === 'function') {
      (this.transport as any).setSpeakerphoneOn(true).catch(() => {});
    } else {
      try { getNativeNetwork()?.setSpeakerphoneOn(true); } catch {}
    }
  }

  rejectCall(): void {
    if (!this.currentCall) return;
    getNativeStorage()?.stopRingtone();
    if (typeof (this.transport as any).stopVoiceStream === 'function') {
      (this.transport as any).stopVoiceStream().catch(() => {});
    } else {
      try { getNativeNetwork()?.stopVoiceStream(); } catch {}
    }
    if (typeof (this.transport as any).stopVideoStream === 'function') {
      (this.transport as any).stopVideoStream().catch(() => {});
    } else {
      try { getNativeNetwork()?.stopVideoStream(); } catch {}
    }
    if (typeof (this.transport as any).setMicMuted === 'function') {
      (this.transport as any).setMicMuted(false).catch(() => {});
    } else {
      try { getNativeNetwork()?.setMicMuted(false); } catch {}
    }
    if (typeof (this.transport as any).setSpeakerphoneOn === 'function') {
      (this.transport as any).setSpeakerphoneOn(false).catch(() => {});
    } else {
      try { getNativeNetwork()?.setSpeakerphoneOn(false); } catch {}
    }
    const callId = this.currentCall.callId;
    this.currentCall.state = CallState.REJECTED;
    this.stopDurationTimer();
    this.notify();

    this.recordCall({
      callId,
      conversationId: this.currentCall.conversationId,
      callType: this.currentCall.callType,
      peerName: this.currentCall.peerName,
      isIncoming: this.currentCall.isIncoming,
      status: 'DECLINED',
      durationSeconds: 0,
      timestamp: Date.now(),
    });

    this.sendSignalingPacket('CALL_HANGUP', {
      callId,
      reason: 'REJECTED',
    });

    this.currentCall = null;
    this.notify();
  }

  endCall(): void {
    if (!this.currentCall) return;
    getNativeStorage()?.stopRingtone();
    if (typeof (this.transport as any).stopVoiceStream === 'function') {
      (this.transport as any).stopVoiceStream().catch(() => {});
    } else {
      try { getNativeNetwork()?.stopVoiceStream(); } catch {}
    }
    if (typeof (this.transport as any).stopVideoStream === 'function') {
      (this.transport as any).stopVideoStream().catch(() => {});
    } else {
      try { getNativeNetwork()?.stopVideoStream(); } catch {}
    }
    if (typeof (this.transport as any).setMicMuted === 'function') {
      (this.transport as any).setMicMuted(false).catch(() => {});
    } else {
      try { getNativeNetwork()?.setMicMuted(false); } catch {}
    }
    if (typeof (this.transport as any).setSpeakerphoneOn === 'function') {
      (this.transport as any).setSpeakerphoneOn(false).catch(() => {});
    } else {
      try { getNativeNetwork()?.setSpeakerphoneOn(false); } catch {}
    }
    const callId = this.currentCall.callId;
    const finalDuration = this.currentCall.durationSeconds;
    this.currentCall.state = CallState.ENDED;
    this.stopDurationTimer();

    this.recordCall({
      callId,
      conversationId: this.currentCall.conversationId,
      callType: this.currentCall.callType,
      peerName: this.currentCall.peerName,
      isIncoming: this.currentCall.isIncoming,
      status: finalDuration > 0 ? 'COMPLETED' : (this.currentCall.isIncoming ? 'MISSED' : 'DECLINED'),
      durationSeconds: finalDuration,
      timestamp: Date.now(),
    });

    this.sendSignalingPacket('CALL_HANGUP', {
      callId,
      reason: 'HANGUP',
    });

    this.currentCall = null;
    this.notify();
  }

  toggleMute(): boolean {
    if (!this.currentCall) return false;
    this.currentCall.isMuted = !this.currentCall.isMuted;
    this.notify();
    if (typeof (this.transport as any).setMicMuted === 'function') {
      (this.transport as any).setMicMuted(this.currentCall.isMuted).catch((e: any) => {
        console.warn('[CallService] setMicMuted error:', e);
      });
    } else {
      try { getNativeNetwork()?.setMicMuted(this.currentCall.isMuted); } catch {}
    }
    return this.currentCall.isMuted;
  }

  toggleSpeaker(): boolean {
    if (!this.currentCall) return false;
    this.currentCall.isSpeaker = !this.currentCall.isSpeaker;
    this.notify();
    if (typeof (this.transport as any).setSpeakerphoneOn === 'function') {
      (this.transport as any).setSpeakerphoneOn(this.currentCall.isSpeaker).catch((e: any) => {
        console.warn('[CallService] setSpeakerphoneOn error:', e);
      });
    } else {
      try { getNativeNetwork()?.setSpeakerphoneOn(this.currentCall.isSpeaker); } catch {}
    }
    return this.currentCall.isSpeaker;
  }

  async switchCallType(newType: CallType): Promise<void> {
    if (!this.currentCall) return;
    this.currentCall.callType = newType;
    this.currentCall.isVideoEnabled = (newType === CallType.VIDEO);
    this.notify();

    const peerEphemId = (this.currentCall as any).peerEphemeralId || 'broadcast';
    this.sendSignalingPacket(
      'CALL_SWITCH_TYPE',
      {
        callId: this.currentCall.callId,
        newCallType: newType,
        targetPeerId: peerEphemId,
      },
      peerEphemId
    );

    let targetIp = this.currentCall.peerIp || this.resolveMediaTargetHost(peerEphemId);
    if (targetIp) this.currentCall.peerIp = targetIp;

    if (newType === CallType.VIDEO) {
      if (targetIp) {
        if (typeof (this.transport as any).startVideoStream === 'function') {
          try {
            await (this.transport as any).startVideoStream(targetIp);
          } catch (e) {
            console.warn('[CallService] startVideoStream error:', e);
          }
        } else {
          try { getNativeNetwork()?.startVideoStream(targetIp, 45684, true); } catch {}
        }
      }
    } else {
      if (typeof (this.transport as any).stopVideoStream === 'function') {
        try {
          await (this.transport as any).stopVideoStream();
        } catch (e) {
          console.warn('[CallService] stopVideoStream error:', e);
        }
      } else {
        try { getNativeNetwork()?.stopVideoStream(); } catch {}
      }
    }
  }

  toggleVideo(): boolean {
    if (!this.currentCall) return false;
    const newType = this.currentCall.callType === CallType.VIDEO ? CallType.VOICE : CallType.VIDEO;
    this.switchCallType(newType).catch(err => {
      console.warn('[CallService] switchCallType error:', err);
    });
    return this.currentCall.isVideoEnabled;
  }

  flipCamera(): boolean {
    if (!this.currentCall) return true;
    this.currentCall.isCameraFront = !this.currentCall.isCameraFront;
    this.notify();
    if (typeof (this.transport as any).flipCamera === 'function') {
      (this.transport as any).flipCamera().catch((e: any) => {
        console.warn('[CallService] flipCamera error:', e);
      });
    } else {
      try { getNativeNetwork()?.flipCamera(); } catch {}
    }
    return this.currentCall.isCameraFront;
  }

  private async sendSignalingPacket(
    action: string,
    payload: any,
    targetRecipient = 'broadcast'
  ): Promise<void> {
    try {
      let myDeviceId = 'local-caller';
      let myUserId = '';
      if (this.deviceRepo) {
        const dev = await this.deviceRepo.getCurrentDevice();
        if (dev?.id) myDeviceId = dev.id;
        if (dev?.userId) myUserId = dev.userId;
      }
      if (!myUserId && this.userRepo) {
        try {
          const u = await this.userRepo.getCurrentUser();
          if (u?.id) myUserId = u.id;
        } catch {}
      }

      let localIp = '';
      try {
        if (typeof (this.transport as any).getLocalIp === 'function') {
          localIp = (this.transport as any).getLocalIp();
        }
        if (!localIp) {
          const nat = getNativeNetwork();
          if (nat && typeof nat.getLocalIpAddress === 'function') {
            localIp = nat.getLocalIpAddress();
          }
        }
      } catch {}

      const packetObj = {
        action,
        senderDeviceId: myDeviceId,
        senderUserId: myUserId,
        senderIp: localIp,
        sentAt: Date.now(),
        ...payload,
      };
      const packetStr = JSON.stringify(packetObj);
      const plaintextBytes = new TextEncoder().encode(packetStr);

      const nonce = this.crypto.randomBytes(12);
      // Primary encryption key: family call key derived from familyId
      const callKey = await this.getCallFamilyKey();

      const { ciphertext, authTag } = await this.crypto.encryptAesGcm(
        callKey,
        plaintextBytes,
        nonce
      );

      const envelope: EncryptedPacketEnvelope = {
        protocolVersion: 1,
        recipientEphemeralId: targetRecipient,
        senderEphemeralId: myDeviceId,
        nonce: bytesToBase64(nonce),
        ciphertext: bytesToBase64(ciphertext),
        authTag: bytesToBase64(authTag),
        sentAtEpoch: Date.now(),
      };
      (envelope as any).callSignal = true;
      (envelope as any).action = action;

      await this.transport.broadcastPacket(envelope);
    } catch (err) {
      console.warn('[CallService] Failed to send encrypted call signaling packet:', err);
    }
  }

  private async handleInboundCallPacket(packet: EncryptedPacketEnvelope): Promise<void> {
    try {
      if (!packet || !packet.ciphertext) return;

      // Fast-exit for non-call packets: chat messages, delivery ACKs, organizer syncs
      const anyPacket = packet as any;
      if (
        anyPacket.action === 'DELIVERY_ACK' ||
        anyPacket.messageId ||
        anyPacket.organizerSync ||
        (anyPacket.action && !anyPacket.action.startsWith('CALL_'))
      ) {
        return;
      }

      // If packet is not broadcast, not explicitly addressed to us for a call, and not tagged as call, skip
      if (
        packet.recipientEphemeralId !== 'broadcast' &&
        !anyPacket.callSignal &&
        !anyPacket.action?.startsWith('CALL_') &&
        packet.authTag !== 'call-tag'
      ) {
        return;
      }

      let myId = 'local-caller';
      let myUserId = '';
      if (this.deviceRepo) {
        const dev = await this.deviceRepo.getCurrentDevice();
        if (dev?.id) myId = dev.id;
        if (dev?.userId) myUserId = dev.userId;
      }
      if (!myUserId && this.userRepo) {
        try {
          const u = await this.userRepo.getCurrentUser();
          if (u?.id) myUserId = u.id;
        } catch {}
      }

      // Ignore self-signaling loopback collision
      if (packet.senderEphemeralId === myId) {
        return;
      }

      let jsonStr: string | null = null;

      if (packet.nonce && packet.authTag) {
        try {
          const nonceBytes = base64ToBytes(packet.nonce);
          const cipherBytes = base64ToBytes(packet.ciphertext);
          const tagBytes = base64ToBytes(packet.authTag);

          // Multi-key decryption candidate loop for 100% resilient call signaling
          const candidateKeys: Uint8Array[] = [
            await this.getCallFamilyKey(),
            await this.crypto.sha256(new TextEncoder().encode('call-family-shared-key')),
            await this.crypto.sha256(new TextEncoder().encode('call-family:family-default-vault')),
            await this.crypto.sha256(new TextEncoder().encode('call-channel:broadcast')),
            await this.getCallChannelKey(myId, packet.senderEphemeralId),
            await this.getCallChannelKey(packet.senderEphemeralId, 'broadcast'),
            await this.getCallChannelKey(myId, 'broadcast'),
          ];
          if (myUserId) {
            candidateKeys.push(await this.getCallChannelKey(myUserId, packet.senderEphemeralId));
            candidateKeys.push(await this.getCallChannelKey(packet.senderEphemeralId, myUserId));
          }
          if (packet.recipientEphemeralId && packet.recipientEphemeralId !== 'broadcast') {
            candidateKeys.push(await this.getCallChannelKey(myId, packet.recipientEphemeralId));
            candidateKeys.push(await this.getCallChannelKey(packet.senderEphemeralId, packet.recipientEphemeralId));
          }
          for (const candKey of candidateKeys) {
            try {
              const dec = await this.crypto.decryptAesGcm(
                candKey,
                cipherBytes,
                nonceBytes,
                tagBytes
              );
              const text = new TextDecoder().decode(dec);
              if (text && text.includes('"action":')) {
                jsonStr = text;
                break;
              }
            } catch {}
          }
        } catch {}
      }

      // Fallback for plaintext base64 legacy packets
      if (!jsonStr) {
        try {
          const rawBytes = base64ToBytes(packet.ciphertext);
          jsonStr = new TextDecoder().decode(rawBytes);
        } catch {}
      }

      if (!jsonStr || !jsonStr.includes('"action":')) return;
      const data = JSON.parse(jsonStr);

      if (data.action === 'CALL_OFFER') {
        // Concurrent call: if already active in a call, reply with CALL_BUSY
        if (
          this.currentCall &&
          (this.currentCall.state === CallState.RINGING ||
            this.currentCall.state === CallState.CONNECTED ||
            this.currentCall.state === CallState.OFFERING)
        ) {
          if (this.currentCall.callId !== data.callId) {
            await this.sendSignalingPacket(
              'CALL_BUSY',
              {
                callId: data.callId,
                targetPeerId: packet.senderEphemeralId,
                reason: 'BUSY',
              },
              packet.senderEphemeralId
            );
          }
          return;
        }

        let peerFromIp = (packet as any).fromIp || (packet as any).ip || data.senderIp;
        if (!peerFromIp && typeof (this.transport as any).getDiscoveredPeers === 'function') {
          const peers = (this.transport as any).getDiscoveredPeers() || [];
          const match = peers.find((p: any) =>
            p.peerId === packet.senderEphemeralId ||
            p.userId === packet.senderEphemeralId ||
            (p as any).deviceId === packet.senderEphemeralId ||
            p.peerId === data.senderDeviceId ||
            p.userId === data.senderDeviceId ||
            (p as any).deviceId === data.senderDeviceId
          );
          if (match?.ip) peerFromIp = match.ip;
          else if (match?.addressHint) peerFromIp = match.addressHint.split(':')[0];
          if (!peerFromIp && peers.length > 0) {
            const anyPeer = peers.find((p: any) => p.ip || p.addressHint);
            if (anyPeer?.ip) peerFromIp = anyPeer.ip;
            else if (anyPeer?.addressHint) peerFromIp = anyPeer.addressHint.split(':')[0];
          }
        }

        this.currentCall = {
          callId: data.callId,
          conversationId: data.conversationId,
          callType: data.callType || CallType.VOICE,
          peerName: data.peerName || 'Family Member',
          peerIp: peerFromIp,
          isIncoming: true,
          state: CallState.RINGING,
          durationSeconds: 0,
          isMuted: false,
          isSpeaker: true,
          isVideoEnabled: data.callType === CallType.VIDEO,
          isCameraFront: true,
        };
        (this.currentCall as any).peerEphemeralId = packet.senderEphemeralId;
        this.notify();
        getNativeStorage()?.startRingtone();

        // Immediately notify caller that callee device is ringing
        let localCallerIp = '';
        try {
          if (typeof (this.transport as any).getLocalIp === 'function') {
            localCallerIp = (this.transport as any).getLocalIp();
          }
        } catch {}
        this.sendSignalingPacket(
          'CALL_RINGING',
          {
            callId: data.callId,
            targetPeerId: packet.senderEphemeralId,
            senderIp: localCallerIp,
          },
          packet.senderEphemeralId
        );

        // Show native notification for incoming call so user sees it even if app is minimized
        try {
          const nat = getNativeStorage();
          if (nat && typeof nat.showNotification === 'function') {
            nat.showNotification(
              9999,
              'Incoming Family Call',
              `Incoming ${data.callType || 'Voice'} call from ${data.peerName || 'Family Member'}`
            ).catch(() => {});
          }
        } catch {}
      } else if (
        data.action === 'CALL_RINGING' &&
        this.currentCall &&
        this.currentCall.callId === data.callId
      ) {
        if (this.currentCall.state === CallState.OFFERING) {
          this.currentCall.state = CallState.RINGING;
          if (data.senderIp && !this.currentCall.peerIp) {
            this.currentCall.peerIp = data.senderIp;
          }
          this.notify();
        }
      } else if (
        data.action === 'CALL_BUSY' &&
        this.currentCall &&
        this.currentCall.callId === data.callId
      ) {
        getNativeStorage()?.stopRingtone();
        if (typeof (this.transport as any).stopVoiceStream === 'function') {
          (this.transport as any).stopVoiceStream().catch(() => {});
        }
        if (typeof (this.transport as any).stopVideoStream === 'function') {
          (this.transport as any).stopVideoStream().catch(() => {});
        }
        this.recordCall({
          callId: this.currentCall.callId,
          conversationId: this.currentCall.conversationId,
          callType: this.currentCall.callType,
          peerName: this.currentCall.peerName,
          isIncoming: false,
          status: 'BUSY',
          durationSeconds: 0,
          timestamp: Date.now(),
        });
        this.currentCall.state = CallState.REJECTED;
        this.stopDurationTimer();
        this.notify();
        setTimeout(() => {
          if (this.currentCall && this.currentCall.callId === data.callId) {
            this.currentCall = null;
            this.notify();
          }
        }, 1500);
      } else if (
        data.action === 'CALL_HANGUP' &&
        this.currentCall &&
        this.currentCall.callId === data.callId
      ) {
        getNativeStorage()?.stopRingtone();
        if (typeof (this.transport as any).stopVoiceStream === 'function') {
          (this.transport as any).stopVoiceStream().catch(() => {});
        }
        if (typeof (this.transport as any).stopVideoStream === 'function') {
          (this.transport as any).stopVideoStream().catch(() => {});
        }
        if (this.currentCall.isIncoming && this.currentCall.state === CallState.RINGING) {
          const nat = getNativeStorage();
          if (nat && typeof nat.showNotification === 'function') {
            nat.showNotification(1001, 'Missed Call', `Missed call from ${this.currentCall.peerName}`).catch(() => {});
          }
          this.recordCall({
            callId: this.currentCall.callId,
            conversationId: this.currentCall.conversationId,
            callType: this.currentCall.callType,
            peerName: this.currentCall.peerName,
            isIncoming: true,
            status: 'MISSED',
            durationSeconds: 0,
            timestamp: Date.now(),
          });
        }
        this.currentCall.state = CallState.ENDED;
        this.stopDurationTimer();
        this.notify();
        setTimeout(() => {
          if (this.currentCall && this.currentCall.callId === data.callId) {
            this.currentCall = null;
            this.notify();
          }
        }, 1200);
      } else if (
        data.action === 'CALL_SWITCH_TYPE' &&
        this.currentCall &&
        this.currentCall.callId === data.callId
      ) {
        const newType = data.newCallType as CallType;
        if (newType) {
          this.currentCall.callType = newType;
          this.currentCall.isVideoEnabled = (newType === CallType.VIDEO);
          this.notify();
          let targetIp = this.currentCall.peerIp || this.resolveMediaTargetHost(packet.senderEphemeralId || (this.currentCall as any).peerEphemeralId);
          if (targetIp) this.currentCall.peerIp = targetIp;
          if (newType === CallType.VIDEO) {
            if (targetIp) {
              if (typeof (this.transport as any).startVideoStream === 'function') {
                (this.transport as any).startVideoStream(targetIp).catch(() => {});
              } else {
                try { getNativeNetwork()?.startVideoStream(targetIp, 45684, true); } catch {}
              }
            }
          } else {
            if (typeof (this.transport as any).stopVideoStream === 'function') {
              (this.transport as any).stopVideoStream().catch(() => {});
            } else {
              try { getNativeNetwork()?.stopVideoStream(); } catch {}
            }
          }
        }
      } else if (
        (data.action === 'CALL_ANSWER' || data.action === 'CALL_ACCEPT') &&
        this.currentCall &&
        this.currentCall.callId === data.callId
      ) {
        getNativeStorage()?.stopRingtone();
        if (data.accepted !== false) {
          this.currentCall.state = CallState.CONNECTED;
          this.startDurationTimer();
          this.notify();
          const ephemId = packet.senderEphemeralId || (this.currentCall as any).peerEphemeralId;
          let targetIp = this.resolveMediaTargetHost(ephemId) || (packet as any).fromIp || (packet as any).ip || data.senderIp || this.currentCall.peerIp;
          if (targetIp) {
            this.currentCall.peerIp = targetIp;
            if (typeof (this.transport as any).startVoiceStream === 'function') {
              (this.transport as any).startVoiceStream(targetIp).catch((e: any) => {
                console.warn('[CallService] startVoiceStream error:', e);
              });
            } else {
              try { getNativeNetwork()?.startVoiceStream(targetIp, 45682); } catch {}
            }
            if (this.currentCall.callType === CallType.VIDEO) {
              if (typeof (this.transport as any).startVideoStream === 'function') {
                (this.transport as any).startVideoStream(targetIp).catch((e: any) => {
                  console.warn('[CallService] startVideoStream error:', e);
                });
              } else {
                try { getNativeNetwork()?.startVideoStream(targetIp, 45684, true); } catch {}
              }
            }
          }
          if (typeof (this.transport as any).setSpeakerphoneOn === 'function') {
            (this.transport as any).setSpeakerphoneOn(true).catch(() => {});
          } else {
            try { getNativeNetwork()?.setSpeakerphoneOn(true); } catch {}
          }
        } else {
          this.currentCall.state = CallState.REJECTED;
          this.stopDurationTimer();
          this.notify();
          setTimeout(() => {
            if (this.currentCall && this.currentCall.callId === data.callId) {
              this.currentCall = null;
              this.notify();
            }
          }, 1200);
        }
      }
    } catch (err) {
      console.warn('[CallService] Error processing inbound call packet:', err);
    }
  }

  dispose(): void {
    this.stopDurationTimer();
  }
}
