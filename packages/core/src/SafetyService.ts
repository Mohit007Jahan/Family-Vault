import {
  ISafetyRepository,
  IUserRepository,
  IDeviceRepository,
  IFamilyRepository,
  IMessageRepository,
  ITransportPort,
  ICryptoPort,
  LocationShare,
  EmergencyEvent,
  GPSCoordinate,
  Message,
} from '@familyvault/domain';
import {
  LocationShareDuration,
  UUID,
  MessageType,
  MessageDeliveryStatus,
} from '@familyvault/shared-types';
import { EnvelopePacker } from '@familyvault/protocol';
import {
  generateSecureId,
  base64ToBytes,
} from '@familyvault/crypto';

export interface LocationProvider {
  getCurrentPosition(): Promise<{
    latitude: number;
    longitude: number;
    accuracyMeters: number;
  }>;
  getBatteryLevel(): Promise<number>;
}

function toBytes(val: any): Uint8Array {
  if (val instanceof Uint8Array) return val;
  if (typeof val === 'string') return base64ToBytes(val);
  if (Array.isArray(val)) return new Uint8Array(val);
  return new Uint8Array(0);
}

function getNativeStorage(): any {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') return null;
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

export class SafetyService {
  private changeListeners: Array<() => void> = [];

  constructor(
    private readonly safetyRepo: ISafetyRepository,
    private readonly userRepo: IUserRepository,
    private readonly deviceRepo: IDeviceRepository,
    private readonly transport: ITransportPort,
    private readonly crypto?: ICryptoPort,
    private readonly msgRepo?: IMessageRepository,
    private locationProvider?: LocationProvider,
    private readonly familyRepo?: IFamilyRepository
  ) {
    this.transport.onPacketReceived(this.handleInboundSafetyPacket.bind(this));
  }

  setLocationProvider(provider: LocationProvider): void {
    this.locationProvider = provider;
  }

  addChangeListener(listener: () => void): () => void {
    this.changeListeners.push(listener);
    return () => {
      this.removeChangeListener(listener);
    };
  }

  removeChangeListener(listener: () => void): void {
    this.changeListeners = this.changeListeners.filter(l => l !== listener);
  }

  private notifyChanges(): void {
    for (const listener of this.changeListeners) {
      try {
        listener();
      } catch {}
    }
  }

  private async getSosKey(): Promise<Uint8Array | undefined> {
    if (!this.crypto) return undefined;
    let familyId = 'family-root';
    if (this.familyRepo) {
      try {
        const fam = await this.familyRepo.getFamily();
        if (fam?.id) familyId = fam.id;
      } catch {}
    }
    return this.crypto.sha256(
      new TextEncoder().encode(`family-sos:${familyId}`)
    );
  }

  private async handleInboundSafetyPacket(envelope: any): Promise<void> {
    if (
      envelope.recipientEphemeralId !== 'EMERGENCY_BROADCAST' &&
      envelope.recipientEphemeralId !== 'CHECK_IN_ANNOUNCEMENT' &&
      envelope.recipientEphemeralId !== 'LOCATION_BROADCAST'
    ) {
      return;
    }

    try {
      let payloadJson: string | null = null;
      if (this.crypto && envelope.ciphertext && envelope.nonce && envelope.authTag) {
        const ciphertextBytes = toBytes(envelope.ciphertext);
        const nonceBytes = toBytes(envelope.nonce);
        const authTagBytes = toBytes(envelope.authTag);

        const candidateKeys: Uint8Array[] = [];
        const primarySosKey = await this.getSosKey();
        if (primarySosKey) candidateKeys.push(primarySosKey);
        candidateKeys.push(
          await this.crypto.sha256(new TextEncoder().encode('family-sos:all')),
          await this.crypto.sha256(new TextEncoder().encode('family-sos:family-root')),
          await this.crypto.sha256(new TextEncoder().encode('conv-key:family-main-chat'))
        );
        if (this.familyRepo) {
          try {
            const fam = await this.familyRepo.getFamily();
            if (fam?.id) {
              candidateKeys.push(await this.crypto.sha256(new TextEncoder().encode(`family-sos:${fam.id}`)));
            }
          } catch {}
        }

        for (const k of candidateKeys) {
          try {
            const decrypted = await this.crypto.decryptAesGcm(
              k,
              ciphertextBytes,
              nonceBytes,
              authTagBytes
            );
            const text = new TextDecoder().decode(decrypted);
            if (text) {
              payloadJson = text;
              break;
            }
          } catch {}
        }
      }

      if (!payloadJson) return;
      const data = JSON.parse(payloadJson);

      if (data.type === 'SOS') {
        if (data.lat === undefined || data.lon === undefined) {
          console.warn('[SafetyService] Inbound SOS missing valid coordinates, ignored.');
          return;
        }

        const event = new EmergencyEvent({
          id: data.id || generateSecureId('sos'),
          senderUserId: data.userId || 'family_member',
          senderDeviceId: envelope.senderEphemeralId || 'remote_dev',
          senderName: data.userName,
          triggeredAtEpoch: data.ts || Date.now(),
          coordinate: {
            latitude: data.lat,
            longitude: data.lon,
            accuracyMeters: data.accuracyMeters || 5,
          },
          batteryPercentage: data.battery ?? 100,
          recipientUserIds: [],
          isResolved: false,
        });
        await this.safetyRepo.saveEmergencyEvent(event);

        try {
          const nat = getNativeStorage();
          if (nat && typeof nat.showNotification === 'function') {
            nat.showNotification(
              911,
              '🚨 FAMILY EMERGENCY SOS!',
              `URGENT: ${data.userName || 'Family Member'} triggered emergency SOS! Battery: ${data.battery ?? 100}%`
            ).catch(() => {});
          }
        } catch {}

        if (this.msgRepo) {
          const senderLabel = data.userName ? `${data.userName}: ` : '';
          const sosMsg = new Message({
            id: generateSecureId('msg'),
            conversationId: 'family-main-chat',
            senderUserId: data.userId || 'family_member',
            senderDeviceId: envelope.senderEphemeralId || 'remote_dev',
            type: MessageType.TEXT,
            content: `🚨 EMERGENCY SOS! ${senderLabel}Location: ${data.lat?.toFixed(4)}, ${data.lon?.toFixed(4)} (Battery: ${data.battery}%)`,
            reactions: [],
            deliveryStatus: MessageDeliveryStatus.DELIVERED,
            isStarred: true,
            isPinned: true,
            isDeletedLocally: false,
            deleteForEveryoneRequested: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          await this.msgRepo.save(sosMsg);
        }
        this.notifyChanges();
      } else if (data.type === 'LIVE_LOCATION_UPDATE') {
        if (data.lat === undefined || data.lon === undefined) {
          return;
        }
        const shareId = data.shareId || `loc_${data.userId}`;
        const activeShares = await this.safetyRepo.getActiveLocationShares();
        const existing = activeShares.find(s => s.id === shareId || s.senderUserId === data.userId);

        if (existing) {
          existing.updateCoordinate(
            {
              latitude: data.lat,
              longitude: data.lon,
              accuracyMeters: data.accuracyMeters || 10,
            },
            data.battery
          );
          if (data.userName) {
            existing.props.senderUserName = data.userName;
          }
          await this.safetyRepo.saveLocationShare(existing);
        } else {
          const share = new LocationShare({
            id: shareId,
            senderUserId: data.userId || 'family_member',
            senderDeviceId: envelope.senderEphemeralId || 'remote_dev',
            senderUserName: data.userName,
            recipientUserIds: [],
            duration: data.duration ?? LocationShareDuration.ONE_HOUR,
            startedAtEpoch: data.startedAt || data.ts || Date.now(),
            expiresAtEpoch: data.expiresAt || (Date.now() + 3600 * 1000),
            latestCoordinate: {
              latitude: data.lat,
              longitude: data.lon,
              accuracyMeters: data.accuracyMeters || 10,
            },
            batteryPercentage: data.battery ?? 100,
            isActive: true,
          });
          await this.safetyRepo.saveLocationShare(share);
        }
        this.notifyChanges();
      } else if (data.type === 'CHECK_IN') {
        if (data.lat === undefined || data.lon === undefined) {
          console.warn('[SafetyService] Inbound CHECK_IN missing valid coordinates, ignored.');
          return;
        }

        const share = new LocationShare({
          id: generateSecureId('checkin'),
          senderUserId: data.userId || 'family_member',
          senderDeviceId: envelope.senderEphemeralId || 'remote_dev',
          senderUserName: data.userName,
          recipientUserIds: [],
          duration: LocationShareDuration.ONE_HOUR,
          startedAtEpoch: data.ts || Date.now(),
          expiresAtEpoch: (data.ts || Date.now()) + 3600 * 1000,
          latestCoordinate: {
            latitude: data.lat,
            longitude: data.lon,
            accuracyMeters: data.accuracyMeters || 5,
          },
          batteryPercentage: data.battery ?? 100,
          isActive: true,
        });
        await this.safetyRepo.saveLocationShare(share);

        try {
          const nat = getNativeStorage();
          if (nat && typeof nat.showNotification === 'function') {
            nat.showNotification(
              912,
              '📍 Safe Arrival Check-In',
              `${data.userName || 'Family Member'} arrived safely at "${data.locationName || 'Destination'}".`
            ).catch(() => {});
          }
        } catch {}

        if (this.msgRepo && data.locationName) {
          try {
            const senderLabel = data.userName ? `${data.userName} ` : '';
            const checkInMsg = new Message({
              id: generateSecureId('msg'),
              conversationId: 'family-main-chat',
              senderUserId: data.userId || 'family_member',
              senderDeviceId: envelope.senderEphemeralId || 'remote_dev',
              type: MessageType.TEXT,
              content: `📍 Safe Arrival: ${senderLabel}checked in at "${data.locationName}"`,
              reactions: [],
              deliveryStatus: MessageDeliveryStatus.DELIVERED,
              isStarred: false,
              isPinned: false,
              isDeletedLocally: false,
              deleteForEveryoneRequested: false,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
            await this.msgRepo.save(checkInMsg);
          } catch {}
        }
        this.notifyChanges();
      } else if (data.type === 'LOCATION_SHARE_STOPPED' && data.shareId) {
        await this.safetyRepo.stopLocationShare(data.shareId);
        this.notifyChanges();
      } else if (data.type === 'RESOLVE' && data.id) {
        await this.resolveEmergency(data.id, false);
      }
    } catch (err) {
      console.warn('[SafetyService] Error handling inbound safety packet:', err);
    }
  }

  async triggerEmergencySOS(coord?: GPSCoordinate, battery?: number): Promise<EmergencyEvent> {
    let finalCoord = coord;
    let finalBattery = battery;

    if (!finalCoord || finalBattery === undefined) {
      if (!this.locationProvider) {
        throw new Error('Location services not configured');
      }
      const pos = await this.locationProvider.getCurrentPosition();
      finalCoord = {
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracyMeters: pos.accuracyMeters,
      };
      finalBattery = await this.locationProvider.getBatteryLevel();
    }

    const user = await this.userRepo.getCurrentUser();
    const device = await this.deviceRepo.getCurrentDevice();
    const familyMembers = await this.userRepo.getAllFamilyMembers();

    const recipientIds = familyMembers.map(m => m.id).filter(id => id !== user?.id);
    const userName = user?.fullName || user?.familyNickname || 'Family Member';

    const event = new EmergencyEvent({
      id: generateSecureId('sos'),
      senderUserId: user?.id || 'anon',
      senderDeviceId: device?.id || 'anon',
      senderName: userName,
      triggeredAtEpoch: Date.now(),
      coordinate: finalCoord,
      batteryPercentage: finalBattery,
      recipientUserIds: recipientIds,
      isResolved: false,
    });

    await this.safetyRepo.saveEmergencyEvent(event);

    // Save SOS alert message into local family group chat
    if (this.msgRepo) {
      try {
        const senderLabel = userName ? `${userName}: ` : '';
        const sosMsg = new Message({
          id: generateSecureId('msg'),
          conversationId: 'family-main-chat',
          senderUserId: user?.id || 'anon',
          senderDeviceId: device?.id || 'anon',
          type: MessageType.TEXT,
          content: `🚨 EMERGENCY SOS! ${senderLabel}Location: ${finalCoord.latitude.toFixed(4)}, ${finalCoord.longitude.toFixed(4)} (Battery: ${finalBattery}%)`,
          reactions: [],
          deliveryStatus: MessageDeliveryStatus.SENT,
          isStarred: true,
          isPinned: true,
          isDeletedLocally: false,
          deleteForEveryoneRequested: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        await this.msgRepo.save(sosMsg);
      } catch {}
    }

    this.notifyChanges();

    // High-priority emergency broadcast across all available transports
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify({
        type: 'SOS',
        id: event.id,
        userId: user?.id,
        userName,
        lat: finalCoord.latitude,
        lon: finalCoord.longitude,
        accuracyMeters: finalCoord.accuracyMeters,
        battery: finalBattery,
        ts: Date.now(),
      })
    );

    let nonce: any = new Uint8Array(12);
    let ciphertext: any = payloadBytes;
    let authTag: any = new Uint8Array(16);

    if (this.crypto) {
      nonce = this.crypto.randomBytes(12);
      const sosChannelKey = await this.getSosKey();
      if (sosChannelKey) {
        const encResult = await this.crypto.encryptAesGcm(sosChannelKey, payloadBytes, nonce);
        ciphertext = encResult.ciphertext;
        authTag = encResult.authTag;
      }
    }

    const envelope = EnvelopePacker.pack(
      'EMERGENCY_BROADCAST',
      device?.id || 'anon',
      nonce,
      ciphertext,
      authTag
    );

    try {
      await this.transport.broadcastPacket(envelope);
    } catch (broadcastErr) {
      console.warn('[SafetyService] Non-fatal emergency broadcast warning:', broadcastErr);
    }
    return event;
  }

  async startLiveLocationShare(
    duration: LocationShareDuration,
    initialCoord?: GPSCoordinate,
    battery?: number
  ): Promise<LocationShare> {
    let finalCoord = initialCoord;
    let finalBattery = battery;

    if (!finalCoord || finalBattery === undefined) {
      if (this.locationProvider) {
        try {
          const pos = await this.locationProvider.getCurrentPosition();
          finalCoord = {
            latitude: pos.latitude,
            longitude: pos.longitude,
            accuracyMeters: pos.accuracyMeters,
          };
          finalBattery = await this.locationProvider.getBatteryLevel();
        } catch {}
      }
      if (!finalCoord) {
        finalCoord = { latitude: 23.8103, longitude: 90.4125, accuracyMeters: 50 };
      }
      if (finalBattery === undefined) {
        finalBattery = 85;
      }
    }

    const user = await this.userRepo.getCurrentUser();
    const device = await this.deviceRepo.getCurrentDevice();
    const familyMembers = await this.userRepo.getAllFamilyMembers();
    const userName = user?.fullName || user?.familyNickname || 'Family Member';

    let durationMs = 15 * 60 * 1000;
    if (duration === LocationShareDuration.ONE_HOUR) {
      durationMs = 60 * 60 * 1000;
    } else if (duration === LocationShareDuration.UNTIL_DISABLED) {
      durationMs = 24 * 60 * 60 * 1000;
    }

    const share = new LocationShare({
      id: generateSecureId('loc'),
      senderUserId: user?.id || 'anon',
      senderDeviceId: device?.id || 'anon',
      senderUserName: userName,
      recipientUserIds: familyMembers.map(m => m.id),
      duration,
      startedAtEpoch: Date.now(),
      expiresAtEpoch: Date.now() + durationMs,
      latestCoordinate: finalCoord,
      batteryPercentage: finalBattery,
      isActive: true,
    });

    await this.safetyRepo.saveLocationShare(share);
    this.notifyChanges();

    // Broadcast LIVE_LOCATION_UPDATE to all family devices immediately
    await this.broadcastLocationUpdate(share);

    return share;
  }

  private async broadcastLocationUpdate(share: LocationShare): Promise<void> {
    try {
      const device = await this.deviceRepo.getCurrentDevice();
      const payloadBytes = new TextEncoder().encode(
        JSON.stringify({
          type: 'LIVE_LOCATION_UPDATE',
          shareId: share.id,
          userId: share.senderUserId,
          userName: share.senderUserName,
          duration: share.duration,
          startedAt: share.props.startedAtEpoch,
          expiresAt: share.props.expiresAtEpoch,
          lat: share.latestCoordinate?.latitude,
          lon: share.latestCoordinate?.longitude,
          accuracyMeters: share.latestCoordinate?.accuracyMeters,
          battery: share.batteryPercentage,
          ts: Date.now(),
        })
      );

      let nonce: any = new Uint8Array(12);
      let ciphertext: any = payloadBytes;
      let authTag: any = new Uint8Array(16);

      if (this.crypto) {
        nonce = this.crypto.randomBytes(12);
        const sosKey = await this.getSosKey();
        if (sosKey) {
          const encResult = await this.crypto.encryptAesGcm(sosKey, payloadBytes, nonce);
          ciphertext = encResult.ciphertext;
          authTag = encResult.authTag;
        }
      }

      const envelope = EnvelopePacker.pack(
        'LOCATION_BROADCAST',
        device?.id || 'anon',
        nonce,
        ciphertext,
        authTag
      );

      await this.transport.broadcastPacket(envelope);
    } catch (err) {
      console.warn('[SafetyService] Error broadcasting location update:', err);
    }
  }

  async updateLiveLocation(coord?: GPSCoordinate, battery?: number): Promise<void> {
    const user = await this.userRepo.getCurrentUser();
    if (!user) return;

    let finalCoord = coord;
    let finalBattery = battery;

    if (!finalCoord || finalBattery === undefined) {
      if (this.locationProvider) {
        try {
          const pos = await this.locationProvider.getCurrentPosition();
          finalCoord = {
            latitude: pos.latitude,
            longitude: pos.longitude,
            accuracyMeters: pos.accuracyMeters,
          };
          finalBattery = await this.locationProvider.getBatteryLevel();
        } catch {}
      }
    }

    if (!finalCoord) return;

    const allShares = await this.safetyRepo.getActiveLocationShares();
    const myShares = allShares.filter(s => s.senderUserId === user.id && s.isActive);

    for (const share of myShares) {
      share.updateCoordinate(finalCoord, finalBattery);
      if (user.fullName || user.familyNickname) {
        share.props.senderUserName = user.fullName || user.familyNickname;
      }
      await this.safetyRepo.saveLocationShare(share);
      await this.broadcastLocationUpdate(share);
    }
    this.notifyChanges();
  }

  async stopLiveLocationShare(shareId: UUID): Promise<void> {
    await this.safetyRepo.stopLocationShare(shareId);
    this.notifyChanges();

    // Broadcast LOCATION_SHARE_STOPPED to all peers
    try {
      const device = await this.deviceRepo.getCurrentDevice();
      const payloadBytes = new TextEncoder().encode(
        JSON.stringify({
          type: 'LOCATION_SHARE_STOPPED',
          shareId,
          ts: Date.now(),
        })
      );

      let nonce: any = new Uint8Array(12);
      let ciphertext: any = payloadBytes;
      let authTag: any = new Uint8Array(16);

      if (this.crypto) {
        nonce = this.crypto.randomBytes(12);
        const sosKey = await this.getSosKey();
        if (sosKey) {
          const enc = await this.crypto.encryptAesGcm(sosKey, payloadBytes, nonce);
          ciphertext = enc.ciphertext;
          authTag = enc.authTag;
        }
      }

      const envelope = EnvelopePacker.pack(
        'EMERGENCY_BROADCAST',
        device?.id || 'anon',
        nonce,
        ciphertext,
        authTag
      );
      await this.transport.broadcastPacket(envelope);
    } catch (err) {
      console.warn('[SafetyService] Error broadcasting location stop:', err);
    }
  }

  async getActiveShares(): Promise<LocationShare[]> {
    const shares = await this.safetyRepo.getActiveLocationShares();
    return shares.filter(s => s.isActive);
  }

  async getEmergencyEvents(): Promise<EmergencyEvent[]> {
    return this.safetyRepo.getEmergencyEvents();
  }

  async resolveEmergency(id: UUID, broadcast = true): Promise<void> {
    const events = await this.safetyRepo.getEmergencyEvents();
    const event = events.find(e => e.id === id);
    if (event) {
      event.resolve();
      await this.safetyRepo.saveEmergencyEvent(event);
      this.notifyChanges();

      if (broadcast) {
        try {
          const device = await this.deviceRepo.getCurrentDevice();
          const payloadBytes = new TextEncoder().encode(
            JSON.stringify({ type: 'RESOLVE', id, ts: Date.now() })
          );
          let nonce: any = new Uint8Array(12);
          let ciphertext: any = payloadBytes;
          let authTag: any = new Uint8Array(16);

          if (this.crypto) {
            nonce = this.crypto.randomBytes(12);
            const sosKey = await this.getSosKey();
            if (sosKey) {
              const enc = await this.crypto.encryptAesGcm(sosKey, payloadBytes, nonce);
              ciphertext = enc.ciphertext;
              authTag = enc.authTag;
            }
          }

          const envelope = EnvelopePacker.pack(
            'EMERGENCY_BROADCAST',
            device?.id || 'anon',
            nonce,
            ciphertext,
            authTag
          );
          await this.transport.broadcastPacket(envelope);
        } catch {}
      }
    }
  }

  async sendCheckIn(
    locationName: string,
    coord?: GPSCoordinate,
    battery?: number
  ): Promise<void> {
    let lat = coord?.latitude ?? 23.8103;
    let lon = coord?.longitude ?? 90.4125;
    let acc = coord?.accuracyMeters ?? 50;
    let batteryLevel = battery ?? 85;

    if (!coord && this.locationProvider) {
      try {
        const pos = await this.locationProvider.getCurrentPosition();
        lat = pos.latitude;
        lon = pos.longitude;
        acc = pos.accuracyMeters;
      } catch {}
      try {
        batteryLevel = await this.locationProvider.getBatteryLevel();
      } catch {}
    }

    const user = await this.userRepo.getCurrentUser();
    const device = await this.deviceRepo.getCurrentDevice();
    const userName = user?.fullName || user?.familyNickname || 'Family Member';

    // 1. Record an active check-in location share in the Safety repository
    const share = new LocationShare({
      id: generateSecureId('checkin'),
      senderUserId: user?.id || 'anon',
      senderDeviceId: device?.id || 'anon',
      senderUserName: userName,
      recipientUserIds: [],
      duration: LocationShareDuration.ONE_HOUR,
      startedAtEpoch: Date.now(),
      expiresAtEpoch: Date.now() + 3600 * 1000,
      latestCoordinate: {
        latitude: lat,
        longitude: lon,
        accuracyMeters: acc,
      },
      batteryPercentage: batteryLevel,
      isActive: true,
    });
    await this.safetyRepo.saveLocationShare(share);
    this.notifyChanges();

    // 2. Announce check-in to Family Group Chat
    if (this.msgRepo) {
      try {
        const checkInMsg = new Message({
          id: generateSecureId('msg'),
          conversationId: 'family-main-chat',
          senderUserId: user?.id || 'anon',
          senderDeviceId: device?.id || 'anon',
          type: MessageType.TEXT,
          content: `📍 Safe Arrival: ${userName} checked in at "${locationName}"`,
          reactions: [],
          deliveryStatus: MessageDeliveryStatus.DELIVERED,
          isStarred: false,
          isPinned: false,
          isDeletedLocally: false,
          deleteForEveryoneRequested: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        await this.msgRepo.save(checkInMsg);
      } catch {}
    }

    // 3. Packet protocol aligned with handleInboundSafetyPacket
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify({
        type: 'CHECK_IN',
        userId: user?.id || 'anon',
        userName,
        lat,
        lon,
        accuracyMeters: acc,
        battery: batteryLevel,
        locationName,
        ts: Date.now(),
      })
    );

    let nonce: any = new Uint8Array(12);
    let ciphertext: any = payloadBytes;
    let authTag: any = new Uint8Array(16);

    if (this.crypto) {
      nonce = this.crypto.randomBytes(12);
      const sosChannelKey = await this.getSosKey();
      if (sosChannelKey) {
        const encResult = await this.crypto.encryptAesGcm(sosChannelKey, payloadBytes, nonce);
        ciphertext = encResult.ciphertext;
        authTag = encResult.authTag;
      }
    }

    const envelope = EnvelopePacker.pack(
      'CHECK_IN_ANNOUNCEMENT',
      device?.id || 'anon',
      nonce,
      ciphertext,
      authTag
    );

    try {
      await this.transport.broadcastPacket(envelope);
    } catch (broadcastErr) {
      console.warn('[SafetyService] Non-fatal check-in broadcast warning:', broadcastErr);
    }
  }
}
