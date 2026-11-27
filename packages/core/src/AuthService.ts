import {
  IUserRepository,
  IDeviceRepository,
  IFamilyRepository,
  ICryptoPort,
  IKeyStorePort,
  User,
  Device,
  Family,
  FamilyMembership,
} from '@familyvault/domain';
import { DeviceTrustStatus, FamilyRole, FamilyInviteTokenPayload } from '@familyvault/shared-types';
import { bytesToBase64, base64ToBytes, generateSecureId } from '@familyvault/crypto';
import { SeedDataService } from './SeedDataService';

export interface RegisterUserParams {
  fullName: string;
  familyNickname: string;
  email?: string;
  password: string;
  familyName?: string; // If creating a new family
}

function detectPlatform(): 'android' | 'ios' | 'web' | 'desktop' {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    if (g && g.Platform && g.Platform.OS) {
      return g.Platform.OS;
    }
    const RN = typeof require !== 'undefined' ? require('react-native') : null;
    if (RN && RN.Platform && RN.Platform.OS) {
      return RN.Platform.OS;
    }
  } catch {}
  return 'android';
}

export class AuthService {
  private isUnlocked = false;
  private isDuressModeState = false;
  private inviteService?: any;
  private transport?: any;

  constructor(
    private readonly userRepo: IUserRepository,
    private readonly deviceRepo: IDeviceRepository,
    private readonly familyRepo: IFamilyRepository,
    private readonly crypto: ICryptoPort,
    private readonly keyStore: IKeyStorePort,
    private readonly seedService?: SeedDataService,
    private readonly platform: 'android' | 'ios' | 'web' | 'desktop' = detectPlatform(),
    private readonly biometricAuthCallback?: () => Promise<boolean>
  ) {
    this.initLockState().catch(() => {});
  }

  private async initLockState(): Promise<void> {
    try {
      const lockBytes = await this.keyStore.getSecretKey('fv_auth_is_unlocked');
      if (lockBytes && lockBytes.length > 0 && lockBytes[0] === 1) {
        this.isUnlocked = true;
      }
    } catch {}
  }

  private async persistLockState(unlocked: boolean): Promise<void> {
    try {
      await this.keyStore.storeSecretKey(
        'fv_auth_is_unlocked',
        new Uint8Array([unlocked ? 1 : 0])
      );
    } catch {}
  }

  setInviteService(inviteService: any): void {
    this.inviteService = inviteService;
  }

  setTransport(transport: any): void {
    this.transport = transport;
    this.setupTransportListeners();
  }

  private setupTransportListeners(): void {
    if (!this.transport) return;
    if (typeof this.transport.onPacketReceived === 'function') {
      this.transport.onPacketReceived(this.handleInboundMemberPacket.bind(this));
    }
    if (typeof this.transport.onPeerDiscovered === 'function') {
      this.transport.onPeerDiscovered(this.handlePeerDiscovered.bind(this));
    }
  }

  private async handleInboundMemberPacket(envelope: any): Promise<void> {
    try {
      if (!envelope) return;
      if (envelope.messageId || envelope.action === 'DELIVERY_ACK' || envelope.callSignal || envelope.organizerSync) {
        return;
      }
      let payload: any = null;
      if (typeof envelope.ciphertext === 'string') {
        try {
          const raw = new TextDecoder().decode(base64ToBytes(envelope.ciphertext));
          if (raw.trim().startsWith('{')) payload = JSON.parse(raw);
        } catch {}
      }
      if (!payload && typeof (envelope as any).action === 'string') {
        payload = envelope;
      }
      if (!payload) return;

      if (payload.action === 'MEMBER_ANNOUNCE' || payload.action === 'MEMBER_ANNOUNCE_ACK') {
        const myFamily = await this.familyRepo.getFamily();
        if (!myFamily) return;

        const stripFv = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FV/, '');
        let joinedNonce = (myFamily as any).inviteNonce || '';
        if (!joinedNonce) {
          try {
            const raw = await this.keyStore.getSecretKey('fv_joined_invite_nonce');
            if (raw) joinedNonce = new TextDecoder().decode(raw);
          } catch {}
        }

        const isDirectMatch = payload.familyId && myFamily.id === payload.familyId;
        const payloadNonceNorm = payload.inviteNonce ? stripFv(payload.inviteNonce) : '';
        const myJoinedNonceNorm = joinedNonce ? stripFv(joinedNonce) : '';

        const isNonceMatch = Boolean(
          (payloadNonceNorm && myJoinedNonceNorm && (payloadNonceNorm === myJoinedNonceNorm || payloadNonceNorm.includes(myJoinedNonceNorm) || myJoinedNonceNorm.includes(payloadNonceNorm))) ||
          (myFamily.id.startsWith('fam-invite-') && payloadNonceNorm && myFamily.id.includes(payloadNonceNorm)) ||
          (payload.familyId && payload.familyId.startsWith('fam-invite-') && myJoinedNonceNorm && payload.familyId.includes(myJoinedNonceNorm))
        );

        let isOwnerActiveInviteMatch = false;
        if (this.inviteService && payloadNonceNorm) {
          const found = this.inviteService.getActiveInvite(payload.inviteNonce) || this.inviteService.getActiveInvite(payloadNonceNorm);
          if (found) isOwnerActiveInviteMatch = true;
        }
        if (this.inviteService && payload.familyId && payload.familyId.startsWith('fam-invite-')) {
          const pCode = stripFv(payload.familyId.replace('fam-invite-', ''));
          const found = this.inviteService.getActiveInvite(pCode);
          if (found) isOwnerActiveInviteMatch = true;
        }

        if (!isDirectMatch && !isNonceMatch && !isOwnerActiveInviteMatch) {
          return;
        }

        // If this device joined with temporary fam-invite- ID and received the real owner's family ID, adopt it!
        if (myFamily.id.startsWith('fam-invite-') && payload.familyId && !payload.familyId.startsWith('fam-invite-')) {
          const updatedFamily = new Family({
            id: payload.familyId,
            name: payload.familyName || myFamily.name,
            ownerUserId: payload.userId || myFamily.ownerUserId,
            rootPublicKey: payload.identityPublicKey || myFamily.rootPublicKey,
            createdAt: myFamily.createdAt,
          });
          (updatedFamily as any).inviteNonce = joinedNonce;
          await this.familyRepo.saveFamily(updatedFamily);
          if (this.transport && typeof (this.transport as any).setBeaconMetadata === 'function') {
            const myUser = await this.userRepo.getCurrentUser();
            const myDev = await this.deviceRepo.getCurrentDevice();
            (this.transport as any).setBeaconMetadata(
              updatedFamily.id,
              updatedFamily.name,
              joinedNonce,
              myDev?.id,
              myUser?.id,
              myUser?.fullName,
              myUser?.familyNickname,
              FamilyRole.MEMBER
            );
          }
        }

        const myUser = await this.userRepo.getCurrentUser();
        if (myUser && myUser.id === payload.userId) return;

        // Persist remote user
        const existingUser = await this.userRepo.findById(payload.userId);
        if (!existingUser) {
          const newUser = new User({
            id: payload.userId,
            fullName: payload.fullName || 'Family Member',
            familyNickname: payload.familyNickname || payload.fullName || 'Member',
            email: payload.email,
            createdAt: payload.sentAt || Date.now(),
            updatedAt: Date.now(),
          });
          await this.userRepo.save(newUser);
        }

        // Persist remote device
        if (payload.deviceId) {
          const existingDevice = await this.deviceRepo.findById(payload.deviceId);
          if (!existingDevice) {
            const newDevice = new Device({
              id: payload.deviceId,
              userId: payload.userId,
              deviceName: payload.deviceName || `${payload.fullName}'s Device`,
              platform: payload.platform || 'android',
              identityPublicKey: payload.identityPublicKey || '',
              signedPrekeyPublicKey: payload.signedPrekeyPublicKey || '',
              signedPrekeySignature: payload.signedPrekeySignature || '',
              trustStatus: DeviceTrustStatus.VERIFIED,
              enrolledAt: Date.now(),
              lastSeenAt: Date.now(),
            });
            await this.deviceRepo.save(newDevice);
          }
        }

        // Persist membership
        const existingMemberships = await this.familyRepo.getMemberships();
        if (!existingMemberships.some(m => m.userId === payload.userId)) {
          const membership = new FamilyMembership({
            id: `mem-${payload.userId}`,
            familyId: myFamily.id,
            userId: payload.userId,
            role: payload.role || FamilyRole.MEMBER,
            joinedAt: Date.now(),
            approvedByOwnerSignature: payload.approvedByOwnerSignature || 'member-announcement-sig',
          });
          await this.familyRepo.saveMembership(membership);
        }

        // If this was an initial announcement from a newly joined peer, reply with our identity
        if (payload.action === 'MEMBER_ANNOUNCE') {
          const myDevice = await this.deviceRepo.getCurrentDevice();
          if (myUser && myDevice && this.transport) {
            const ackPayload = {
              action: 'MEMBER_ANNOUNCE_ACK',
              familyId: myFamily.id,
              familyName: myFamily.name,
              inviteNonce: payload.inviteNonce || joinedNonce,
              userId: myUser.id,
              fullName: myUser.fullName,
              familyNickname: myUser.familyNickname,
              deviceId: myDevice.id,
              deviceName: myDevice.deviceName,
              identityPublicKey: myDevice.identityPublicKey,
              signedPrekeyPublicKey: myDevice.signedPrekeyPublicKey,
              signedPrekeySignature: myDevice.signedPrekeySignature,
              role: myFamily.ownerUserId === myUser.id ? FamilyRole.OWNER : FamilyRole.MEMBER,
              sentAt: Date.now(),
            };
            const jsonStr = JSON.stringify(ackPayload);
            const rawBytes = new TextEncoder().encode(jsonStr);
            const ackEnvelope = {
              protocolVersion: 1,
              recipientEphemeralId: payload.deviceId || 'broadcast',
              senderEphemeralId: myDevice.id,
              nonce: bytesToBase64(new Uint8Array(12)),
              ciphertext: bytesToBase64(rawBytes),
              authTag: bytesToBase64(new Uint8Array(16)),
              sentAtEpoch: Date.now(),
              action: 'MEMBER_ANNOUNCE_ACK',
              familyId: myFamily.id,
              inviteNonce: payload.inviteNonce || joinedNonce,
            };
            if (payload.deviceId) {
              await this.transport.sendPacket(payload.deviceId, ackEnvelope as any);
            }
            await this.transport.broadcastPacket(ackEnvelope as any);
          }
        }
      }
    } catch (e) {
      console.warn('[AuthService] handleInboundMemberPacket error:', e);
    }
  }

  private async handlePeerDiscovered(peer: any): Promise<void> {
    try {
      if (!peer) return;
      const myFamily = await this.familyRepo.getFamily();
      if (!myFamily) return;

      const stripFv = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FV/, '');
      let joinedNonce = (myFamily as any).inviteNonce || '';
      if (!joinedNonce) {
        try {
          const raw = await this.keyStore.getSecretKey('fv_joined_invite_nonce');
          if (raw) joinedNonce = new TextDecoder().decode(raw);
        } catch {}
      }

      const isDirectMatch = peer.familyId && myFamily.id === peer.familyId;
      const peerNonceNorm = peer.inviteNonce ? stripFv(peer.inviteNonce) : '';
      const myJoinedNonceNorm = joinedNonce ? stripFv(joinedNonce) : '';

      const isNonceMatch = Boolean(
        (peerNonceNorm && myJoinedNonceNorm && (peerNonceNorm === myJoinedNonceNorm || peerNonceNorm.includes(myJoinedNonceNorm) || myJoinedNonceNorm.includes(peerNonceNorm))) ||
        (myFamily.id.startsWith('fam-invite-') && peerNonceNorm && myFamily.id.includes(peerNonceNorm)) ||
        (peer.familyId && peer.familyId.startsWith('fam-invite-') && myJoinedNonceNorm && peer.familyId.includes(myJoinedNonceNorm))
      );

      let isOwnerActiveInviteMatch = false;
      if (this.inviteService && peerNonceNorm) {
        const found = this.inviteService.getActiveInvite(peer.inviteNonce) || this.inviteService.getActiveInvite(peerNonceNorm);
        if (found) isOwnerActiveInviteMatch = true;
      }
      if (this.inviteService && peer.familyId && peer.familyId.startsWith('fam-invite-')) {
        const pCode = stripFv(peer.familyId.replace('fam-invite-', ''));
        const found = this.inviteService.getActiveInvite(pCode);
        if (found) isOwnerActiveInviteMatch = true;
      }

      if (!isDirectMatch && !isNonceMatch && !isOwnerActiveInviteMatch) {
        return;
      }

      // If this device joined with temporary fam-invite- ID and discovered the real owner, adopt the owner's true family ID!
      if (myFamily.id.startsWith('fam-invite-') && peer.familyId && !peer.familyId.startsWith('fam-invite-')) {
        const updatedFamily = new Family({
          id: peer.familyId,
          name: peer.familyName || myFamily.name,
          ownerUserId: peer.userId || myFamily.ownerUserId,
          rootPublicKey: (peer as any).identityPublicKey || peer.peerId || myFamily.rootPublicKey,
          createdAt: myFamily.createdAt,
        });
        (updatedFamily as any).inviteNonce = joinedNonce;
        await this.familyRepo.saveFamily(updatedFamily);
        if (this.transport && typeof (this.transport as any).setBeaconMetadata === 'function') {
          const myUser = await this.userRepo.getCurrentUser();
          const myDev = await this.deviceRepo.getCurrentDevice();
          (this.transport as any).setBeaconMetadata(
            updatedFamily.id,
            updatedFamily.name,
            joinedNonce,
            myDev?.id,
            myUser?.id,
            myUser?.fullName,
            myUser?.familyNickname,
            FamilyRole.MEMBER
          );
        }
        this.broadcastMemberAnnounce().catch(() => {});
      }

      const myUser = await this.userRepo.getCurrentUser();
      if (myUser && myUser.id === peer.userId) return;

      if (peer.userId && peer.userName) {
        const existingUser = await this.userRepo.findById(peer.userId);
        if (!existingUser) {
          const newUser = new User({
            id: peer.userId,
            fullName: peer.userName,
            familyNickname: peer.userNickname || peer.userName,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          await this.userRepo.save(newUser);
        }

        const devId = peer.deviceId || peer.peerId;
        if (devId) {
          const existingDevice = await this.deviceRepo.findById(devId);
          if (!existingDevice) {
            const newDevice = new Device({
              id: devId,
              userId: peer.userId,
              deviceName: peer.deviceName || `${peer.userName}'s Device`,
              platform: 'android',
              identityPublicKey: (peer as any).identityPublicKey || '',
              signedPrekeyPublicKey: '',
              signedPrekeySignature: '',
              trustStatus: DeviceTrustStatus.VERIFIED,
              enrolledAt: Date.now(),
              lastSeenAt: Date.now(),
            });
            await this.deviceRepo.save(newDevice);
          }
        }

        const memberships = await this.familyRepo.getMemberships();
        if (!memberships.some(m => m.userId === peer.userId)) {
          const membership = new FamilyMembership({
            id: `mem-${peer.userId}`,
            familyId: myFamily.id,
            userId: peer.userId,
            role: peer.role || FamilyRole.MEMBER,
            joinedAt: Date.now(),
            approvedByOwnerSignature: 'beacon-discovery-sig',
          });
          await this.familyRepo.saveMembership(membership);
        }
      }
    } catch (e) {
      console.warn('[AuthService] handlePeerDiscovered error:', e);
    }
  }

  async broadcastMemberAnnounce(): Promise<void> {
    try {
      if (!this.transport) return;
      const myFamily = await this.familyRepo.getFamily();
      const myUser = await this.userRepo.getCurrentUser();
      const myDevice = await this.deviceRepo.getCurrentDevice();
      if (!myFamily || !myUser || !myDevice) return;

      let joinedNonce = (myFamily as any).inviteNonce || '';
      if (!joinedNonce) {
        try {
          const raw = await this.keyStore.getSecretKey('fv_joined_invite_nonce');
          if (raw) joinedNonce = new TextDecoder().decode(raw);
        } catch {}
      }

      if (typeof this.transport.setBeaconMetadata === 'function') {
        this.transport.setBeaconMetadata(
          myFamily.id,
          myFamily.name,
          joinedNonce,
          myDevice.id,
          myUser.id,
          myUser.fullName,
          myUser.familyNickname,
          myFamily.ownerUserId === myUser.id ? FamilyRole.OWNER : FamilyRole.MEMBER
        );
      }

      const announcePayload = {
        action: 'MEMBER_ANNOUNCE',
        familyId: myFamily.id,
        familyName: myFamily.name,
        inviteNonce: joinedNonce,
        userId: myUser.id,
        fullName: myUser.fullName,
        familyNickname: myUser.familyNickname,
        deviceId: myDevice.id,
        deviceName: myDevice.deviceName,
        identityPublicKey: myDevice.identityPublicKey,
        signedPrekeyPublicKey: myDevice.signedPrekeyPublicKey,
        signedPrekeySignature: myDevice.signedPrekeySignature,
        role: myFamily.ownerUserId === myUser.id ? FamilyRole.OWNER : FamilyRole.MEMBER,
        sentAt: Date.now(),
      };

      const jsonStr = JSON.stringify(announcePayload);
      const rawBytes = new TextEncoder().encode(jsonStr);
      const envelope = {
        protocolVersion: 1,
        recipientEphemeralId: 'broadcast',
        senderEphemeralId: myDevice.id,
        nonce: bytesToBase64(new Uint8Array(12)),
        ciphertext: bytesToBase64(rawBytes),
        authTag: bytesToBase64(new Uint8Array(16)),
        sentAtEpoch: Date.now(),
        action: 'MEMBER_ANNOUNCE',
        familyId: myFamily.id,
        inviteNonce: joinedNonce,
      };

      await this.transport.broadcastPacket(envelope as any);
    } catch (e) {
      console.warn('[AuthService] broadcastMemberAnnounce error:', e);
    }
  }

  isAppUnlocked(): boolean {
    return this.isUnlocked;
  }

  async unlockWithBiometricsOrPin(pin?: string): Promise<boolean> {
    // 1. If PIN provided, verify against stored SHA-256 PIN hash or Duress PIN hash
    if (pin !== undefined && pin !== null && pin.length > 0) {
      const pinBytes = new TextEncoder().encode(pin);
      const pinHash = await this.crypto.sha256(pinBytes);

      // Check Duress PIN match (Coercion Protection)
      const duressHash = await this.keyStore.getSecretKey('fv_auth_duress_pin_hash');
      if (duressHash && this.constantTimeEquals(pinHash, duressHash)) {
        this.isDuressModeState = true;
        this.isUnlocked = true;
        await this.persistLockState(true);
        return true;
      }

      const storedHash = await this.keyStore.getSecretKey('fv_auth_pin_hash');
      if (!storedHash) {
        // No PIN configured yet, allow unlock
        this.isDuressModeState = false;
        this.isUnlocked = true;
        await this.persistLockState(true);
        return true;
      }

      const isValid = this.constantTimeEquals(pinHash, storedHash);
      if (isValid) {
        this.isDuressModeState = false;
        this.isUnlocked = true;
        await this.persistLockState(true);
        return true;
      }
      return false;
    }

    // 2. Try biometric authentication via injected callback
    if (this.biometricAuthCallback) {
      try {
        const ok = await this.biometricAuthCallback();
        if (ok) {
          this.isUnlocked = true;
          await this.persistLockState(true);
          return true;
        }
      } catch {}
    }

    // 3. Native biometric authentication bridge if available
    try {
      const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
      const nat = g?.NativeModules?.NativeStorageModule;
      if (nat && typeof nat.authenticateWithBiometrics === 'function') {
        const ok = await nat.authenticateWithBiometrics(
          'Unlock FamilyVault',
          'Scan fingerprint or verify PIN'
        );
        if (ok) {
          this.isUnlocked = true;
          await this.persistLockState(true);
          return true;
        }
      }
    } catch {}

    // 4. Check if a PIN hash is actually set in KeyStore
    const hasPin = await this.keyStore.hasSecretKey('fv_auth_pin_hash');
    if (!hasPin) {
      // Unconfigured fresh install
      this.isUnlocked = true;
      await this.persistLockState(true);
      return true;
    }

    return false;
  }

  lockApp(): void {
    this.isUnlocked = false;
    this.isDuressModeState = false;
    this.persistLockState(false).catch(() => {});
  }

  unlockApp(): void {
    this.isUnlocked = true;
    this.persistLockState(true).catch(() => {});
  }

  async setPin(newPin: string): Promise<void> {
    if (!newPin || newPin.length < 4 || newPin.length > 6 || !/^\d+$/.test(newPin)) {
      throw new Error('PIN must be 4 to 6 numeric digits');
    }
    const pinBytes = new TextEncoder().encode(newPin);
    const pinHash = await this.crypto.sha256(pinBytes);
    await this.keyStore.storeSecretKey('fv_auth_pin_hash', pinHash);
  }

  private constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
    }
    return diff === 0;
  }

  async hasPin(): Promise<boolean> {
    const stored = await this.keyStore.getSecretKey('fv_auth_pin_hash');
    if (!stored) return false;
    const defaultHash = await this.crypto.sha256(new TextEncoder().encode('vault-default-key'));
    return !this.constantTimeEquals(stored, defaultHash);
  }

  isDuressMode(): boolean {
    return this.isDuressModeState;
  }

  setDuressMode(active: boolean): void {
    this.isDuressModeState = active;
  }

  async setDuressPin(newPin: string): Promise<void> {
    if (!newPin || newPin.length < 4 || newPin.length > 6 || !/^\d+$/.test(newPin)) {
      throw new Error('Duress PIN must be 4 to 6 numeric digits');
    }
    const realPinHash = await this.keyStore.getSecretKey('fv_auth_pin_hash');
    const pinBytes = new TextEncoder().encode(newPin);
    const pinHash = await this.crypto.sha256(pinBytes);
    if (realPinHash && this.constantTimeEquals(pinHash, realPinHash)) {
      throw new Error('Duress PIN cannot be identical to your primary security PIN');
    }
    await this.keyStore.storeSecretKey('fv_auth_duress_pin_hash', pinHash);
  }

  async hasDuressPin(): Promise<boolean> {
    const stored = await this.keyStore.getSecretKey('fv_auth_duress_pin_hash');
    return !!stored;
  }

  async removeDuressPin(): Promise<void> {
    await this.keyStore.deleteSecretKey('fv_auth_duress_pin_hash');
    this.isDuressModeState = false;
  }

  async verifyPin(pin: string): Promise<boolean> {
    const pinBytes = new TextEncoder().encode(pin);
    const pinHash = await this.crypto.sha256(pinBytes);

    // 1. Check if matches Duress PIN (Coercion Protection)
    const duressHash = await this.keyStore.getSecretKey('fv_auth_duress_pin_hash');
    if (duressHash && this.constantTimeEquals(pinHash, duressHash)) {
      this.isDuressModeState = true;
      return true;
    }

    // 2. Check Primary PIN
    const storedHash = await this.keyStore.getSecretKey('fv_auth_pin_hash');
    if (!storedHash) {
      this.isDuressModeState = false;
      return true;
    }
    const defaultHash = await this.crypto.sha256(new TextEncoder().encode('vault-default-key'));
    if (this.constantTimeEquals(storedHash, defaultHash)) {
      this.isDuressModeState = false;
      return true; // Default key never blocks verifying or setting a real PIN
    }

    const isValid = this.constantTimeEquals(pinHash, storedHash);
    if (isValid) {
      this.isDuressModeState = false;
    }
    return isValid;
  }

  async removePin(): Promise<void> {
    await this.keyStore.deleteSecretKey('fv_auth_pin_hash');
  }

  async registerInitialAccount(
    params: RegisterUserParams
  ): Promise<{ user: User; device: Device; family?: Family }> {
    const userId = generateSecureId('user');
    const deviceId = generateSecureId('dev');

    // 1. Hash password with SHA-256 and store in KeyStore for PIN/credential auth
    if (params.password) {
      const pinHash = await this.crypto.sha256(
        new TextEncoder().encode(params.password)
      );
      await this.keyStore.storeSecretKey('fv_auth_pin_hash', pinHash);
    }

    // 2. Create User
    const user = new User({
      id: userId,
      fullName: params.fullName,
      familyNickname: params.familyNickname,
      email: params.email,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await this.userRepo.save(user);

    // 3. Generate Hardware-Backed Device Identity Key (Ed25519)
    const identityKeyPair = await this.crypto.generateEd25519KeyPair();
    await this.keyStore.storeSecretKey(
      `device_ik_priv_${deviceId}`,
      identityKeyPair.privateKey
    );

    // 4. Generate Signed Prekey (X25519)
    const signedPrekeyPair = await this.crypto.generateX25519KeyPair();
    await this.keyStore.storeSecretKey(
      `device_spk_priv_${deviceId}`,
      signedPrekeyPair.privateKey
    );

    const spkSig = await this.crypto.sign(
      identityKeyPair.privateKey,
      signedPrekeyPair.publicKey
    );

    // 5. Create and persist Device
    const device = new Device({
      id: deviceId,
      userId,
      deviceName: 'Primary Mobile Device',
      platform: this.platform,
      identityPublicKey: bytesToBase64(identityKeyPair.publicKey),
      signedPrekeyPublicKey: bytesToBase64(signedPrekeyPair.publicKey),
      signedPrekeySignature: bytesToBase64(spkSig),
      trustStatus: DeviceTrustStatus.VERIFIED,
      enrolledAt: Date.now(),
      lastSeenAt: Date.now(),
    });
    await this.deviceRepo.save(device);

    let family: Family | undefined;

    // 6. If creating a new family as Owner
    if (params.familyName) {
      const familyId = generateSecureId('fam');
      family = new Family({
        id: familyId,
        name: params.familyName,
        ownerUserId: userId,
        rootPublicKey: bytesToBase64(identityKeyPair.publicKey),
        createdAt: Date.now(),
      });
      await this.familyRepo.saveFamily(family);

      const membership = new FamilyMembership({
        id: `mem-${Date.now()}`,
        familyId,
        userId,
        role: FamilyRole.OWNER,
        joinedAt: Date.now(),
        approvedByOwnerSignature: bytesToBase64(
          await this.crypto.sign(
            identityKeyPair.privateKey,
            new TextEncoder().encode(`join:${familyId}:${userId}`)
          )
        ),
      });
      await this.familyRepo.saveMembership(membership);
    }

    this.isUnlocked = true;
    await this.persistLockState(true);

    if (family && this.transport) {
      if (typeof this.transport.setBeaconMetadata === 'function') {
        this.transport.setBeaconMetadata(
          family.id,
          family.name,
          '',
          device.id,
          user.id,
          user.fullName,
          user.familyNickname,
          FamilyRole.OWNER
        );
      }
      if (typeof (this.transport as any).setRelayConfig === 'function') {
        const relayToUse = (this.transport as any).getRelayStatus?.().url || '';
        if (relayToUse) {
          (this.transport as any).setRelayConfig(relayToUse, true, family.id);
        }
      }
      this.broadcastMemberAnnounce().catch(() => {});
    }

    if (this.seedService) {
      await this.seedService.seedIfEmpty(userId, family?.id);
    }
    return { user, device, family };
  }

  /**
   * Updates the current logged-in user's profile (full name, family nickname).
   * Saves to local SQLite and updates mesh transport broadcast presence.
   */
  async updateUserProfile(
    fullName: string,
    familyNickname?: string,
    avatarUri?: string
  ): Promise<User> {
    const user = await this.userRepo.getCurrentUser();
    if (!user) {
      throw new Error('No user profile found');
    }
    const cleanName = (fullName || '').trim();
    if (!cleanName) {
      throw new Error('Name cannot be blank');
    }
    const cleanNickname = (familyNickname || user.familyNickname || cleanName).trim();
    user.updateProfile(cleanName, cleanNickname, avatarUri);
    await this.userRepo.save(user);

    // Update beacon metadata if transport is connected
    const device = await this.deviceRepo.getCurrentDevice();
    const fam = await this.familyRepo.getFamily();
    if (fam && device && this.transport) {
      let joinedNonce = (fam as any).inviteNonce || '';
      if (!joinedNonce) {
        try {
          const raw = await this.keyStore.getSecretKey('fv_joined_invite_nonce');
          if (raw) joinedNonce = new TextDecoder().decode(raw);
        } catch {}
      }
      if (typeof this.transport.setBeaconMetadata === 'function') {
        this.transport.setBeaconMetadata(
          fam.id,
          fam.name,
          joinedNonce,
          device.id,
          user.id,
          user.fullName,
          user.familyNickname,
          fam.ownerUserId === user.id ? FamilyRole.OWNER : FamilyRole.MEMBER
        );
      }
      this.broadcastMemberAnnounce().catch(() => {});
    }

    return user;
  }

  async hasEnrolledAccount(): Promise<boolean> {
    const user = await this.userRepo.getCurrentUser();
    if (!user) return false;
    const device = await this.deviceRepo.getCurrentDevice();
    if (!device) return false;
    const hasKey = await this.keyStore.hasSecretKey(
      `device_ik_priv_${device.id}`
    );
    return hasKey;
  }

  async ensureEnrolled(
    defaultName = 'Family Admin',
    defaultNickname = 'Admin',
    defaultFamily = 'Our Family'
  ): Promise<{ user: User; device: Device; family?: Family }> {
    const existing = await this.userRepo.getCurrentUser();
    const existingDevice = await this.deviceRepo.getCurrentDevice();
    if (existing && existingDevice) {
      const hasKey = await this.keyStore.hasSecretKey(
        `device_ik_priv_${existingDevice.id}`
      );
      if (!hasKey) {
        // Regenerate missing keys for existing device without wiping database
        const identityKeyPair = await this.crypto.generateEd25519KeyPair();
        await this.keyStore.storeSecretKey(
          `device_ik_priv_${existingDevice.id}`,
          identityKeyPair.privateKey
        );
        const signedPrekeyPair = await this.crypto.generateX25519KeyPair();
        await this.keyStore.storeSecretKey(
          `device_spk_priv_${existingDevice.id}`,
          signedPrekeyPair.privateKey
        );
      }
      this.isUnlocked = true;
      await this.persistLockState(true);
      const fam = await this.familyRepo.getFamily();
      if (fam && this.transport) {
        let joinedNonce = (fam as any).inviteNonce || '';
        if (!joinedNonce) {
          try {
            const raw = await this.keyStore.getSecretKey('fv_joined_invite_nonce');
            if (raw) joinedNonce = new TextDecoder().decode(raw);
          } catch {}
        }
        if (typeof this.transport.setBeaconMetadata === 'function') {
          this.transport.setBeaconMetadata(
            fam.id,
            fam.name,
            joinedNonce,
            existingDevice.id,
            existing.id,
            existing.fullName,
            existing.familyNickname,
            fam.ownerUserId === existing.id ? FamilyRole.OWNER : FamilyRole.MEMBER
          );
        }
        if (typeof (this.transport as any).setRelayConfig === 'function') {
          (this.transport as any).setRelayConfig('wss://relay.familyvault.app', true, fam.id);
        }
        this.broadcastMemberAnnounce().catch(() => {});
      }
      if (this.seedService) {
        await this.seedService.seedIfEmpty(existing.id, fam?.id);
      }
      return {
        user: existing,
        device: existingDevice,
        family: fam || undefined,
      };
    }
    // Generate a random 6-digit PIN for auto-enrollment so a real hash is stored
    const autoPin = String(Math.floor(100000 + Math.random() * 900000));
    return this.registerInitialAccount({
      fullName: defaultName,
      familyNickname: defaultNickname,
      familyName: defaultFamily,
      password: autoPin,
    });
  }

  async joinFamilyWithInvite(params: {
    fullName: string;
    familyNickname: string;
    inviteNonce: string;
    relayUrl?: string;
  }): Promise<{ user: User; device: Device; family: Family }> {
    let cleanToken = params.inviteNonce.trim();
    if (!cleanToken) {
      throw new Error('Invitation token or code is required.');
    }

    let inviteRelayUrl: string | undefined = params.relayUrl?.trim() || undefined;

    // Extract any relay URL embedded in pasted invite message
    if (!inviteRelayUrl) {
      const relayMatch = params.inviteNonce.match(/wss?:\/\/[^\s\)\"\']+/i);
      if (relayMatch) {
        inviteRelayUrl = relayMatch[0].trim();
      }
    }

    // If user pasted full share message, automatically extract fvpass:// or friendly code
    if (cleanToken.includes('fvpass://')) {
      const match = cleanToken.match(/fvpass:\/\/[A-Za-z0-9+/=_-]+/);
      if (match) cleanToken = match[0];
    } else if (cleanToken.includes('FV-') || cleanToken.includes('fv-')) {
      const match = cleanToken.match(/FV-[A-Z0-9]+-[A-Z0-9]+/i);
      if (match) cleanToken = match[0];
    }

    let familyId = '';
    let familyName = 'Family Vault';
    let ownerKey = '';

    // 1. If it is a full 1-Tap pass token (fvpass:// or base64 JSON payload), decode and verify signature
    if (cleanToken.startsWith('fvpass://') || cleanToken.length > 40) {
      try {
        const raw = cleanToken.replace('fvpass://', '').trim();
        const jsonStr = new TextDecoder().decode(base64ToBytes(raw));
        const payload: FamilyInviteTokenPayload = JSON.parse(jsonStr);
        if (payload && payload.familyId) {
          if (this.inviteService) {
            await this.inviteService.validateInvite(payload);
          }
          familyId = payload.familyId;
          familyName = payload.familyName || 'Family Vault';
          ownerKey = payload.ownerIdentityKey;
          if (payload.relayUrl) {
            inviteRelayUrl = payload.relayUrl;
          }
        }
      } catch (err: any) {
        console.warn('[AuthService] Pass token decode warning:', err.message);
      }
    }

    // 2. Validate invite with InviteService local memory / storage
    if (!familyId && this.inviteService) {
      try {
        const validated = await this.inviteService.validateInviteToken(cleanToken);
        if (validated) {
          familyId = validated.familyId;
          familyName = validated.familyName;
          ownerKey = validated.ownerIdentityKey;
        }
      } catch (err: any) {
        // If not found in local inviteService, defer to LAN discovery (code was created on remote phone)
        console.log('[AuthService] Local invite lookup deferred to LAN discovery:', err.message);
      }
    }

    // 3. Check active invite in local InviteService active map
    if (!familyId && this.inviteService) {
      const active = this.inviteService.getActiveInvite(cleanToken);
      if (active) {
        familyId = active.familyId;
        familyName = active.familyName;
        ownerKey = active.ownerIdentityKey;
      }
    }

    // 4. Check discovered LAN peers on local Wi-Fi / Hotspot
    const stripFv = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FV/, '');
    const norm = stripFv(cleanToken);
    const findPeerMatch = () => {
      if (!this.transport) return null;
      const peers = this.transport.getDiscoveredPeers() || [];
      return peers.find((p: any) => {
        if (!p.inviteNonce) return false;
        const peerNorm = stripFv(p.inviteNonce);
        return peerNorm === norm || peerNorm.includes(norm) || norm.includes(peerNorm);
      });
    };

    let match = findPeerMatch();
    if (!match && this.transport) {
      // Proactively give network discovery 1.5s to receive UDP beacons from owner device
      try {
        if (typeof this.transport.startDiscovery === 'function') {
          await this.transport.startDiscovery();
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
        match = findPeerMatch();
      } catch {}
    }

    if (match) {
      familyId = (match as any).familyId || '';
      familyName = (match as any).familyName || 'Family Vault';
      ownerKey = (match as any).identityPublicKey || match.peerId;
    }

    // 4b. Query Relay Server for cross-city / worldwide invite resolution
    if (inviteRelayUrl && this.transport && typeof (this.transport as any).setRelayConfig === 'function') {
      try {
        (this.transport as any).setRelayConfig(inviteRelayUrl, true);
        await new Promise(r => setTimeout(r, 1200));
      } catch {}
    }

    if (!familyId && this.transport && typeof (this.transport as any).lookupInviteFromRelay === 'function') {
      try {
        const relayPayload = await (this.transport as any).lookupInviteFromRelay(cleanToken, 3500);
        if (relayPayload && relayPayload.familyId) {
          if (this.inviteService) {
            await this.inviteService.validateInvite(relayPayload);
          }
          familyId = relayPayload.familyId;
          familyName = relayPayload.familyName || 'Family Vault';
          ownerKey = relayPayload.ownerIdentityKey;
          if (relayPayload.relayUrl) {
            inviteRelayUrl = relayPayload.relayUrl;
          }
        }
      } catch (err: any) {
        console.log('[AuthService] Relay invite lookup warning:', err.message);
      }
    }

    // 5. Fallback: If only 1 family is active on LAN and user entered a valid format code
    if (!familyId && this.transport) {
      const peers = this.transport.getDiscoveredPeers() || [];
      const familyPeers = peers.filter((p: any) => p.familyId);
      if (familyPeers.length > 0) {
        const first = familyPeers[0];
        familyId = (first as any).familyId;
        familyName = (first as any).familyName || 'Family Vault';
        ownerKey = (first as any).identityPublicKey || first.peerId;
      }
    }

    // 5b. Fallback: check if local device storage already knows an active family (single device test or member enrollment)
    if (!familyId && this.familyRepo) {
      try {
        const localFam = await this.familyRepo.getFamily();
        if (localFam && localFam.id) {
          familyId = localFam.id;
          familyName = localFam.name;
          ownerKey = localFam.rootPublicKey;
        }
      } catch {}
    }

    const codeClean = cleanToken.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!familyId) {
      familyId = `fam-invite-${codeClean}`;
      familyName = 'Our Family';
    }

    const userId = generateSecureId('user');
    const deviceId = generateSecureId('dev');

    const user = new User({
      id: userId,
      fullName: params.fullName,
      familyNickname: params.familyNickname,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await this.userRepo.save(user);
    if (typeof (this.userRepo as any).setCurrentUserId === 'function') {
      try { await (this.userRepo as any).setCurrentUserId(userId); } catch {}
    }

    const identityKeyPair = await this.crypto.generateEd25519KeyPair();
    await this.keyStore.storeSecretKey(
      `device_ik_priv_${deviceId}`,
      identityKeyPair.privateKey
    );

    const signedPrekeyPair = await this.crypto.generateX25519KeyPair();
    await this.keyStore.storeSecretKey(
      `device_spk_priv_${deviceId}`,
      signedPrekeyPair.privateKey
    );

    const spkSig = await this.crypto.sign(
      identityKeyPair.privateKey,
      signedPrekeyPair.publicKey
    );

    const device = new Device({
      id: deviceId,
      userId,
      deviceName: 'Member Mobile Device',
      platform: this.platform,
      identityPublicKey: bytesToBase64(identityKeyPair.publicKey),
      signedPrekeyPublicKey: bytesToBase64(signedPrekeyPair.publicKey),
      signedPrekeySignature: bytesToBase64(spkSig),
      trustStatus: DeviceTrustStatus.VERIFIED,
      enrolledAt: Date.now(),
      lastSeenAt: Date.now(),
    });
    await this.deviceRepo.save(device);
    if (typeof (this.deviceRepo as any).setCurrentDeviceId === 'function') {
      try { await (this.deviceRepo as any).setCurrentDeviceId(deviceId); } catch {}
    }

    const family = new Family({
      id: familyId,
      name: familyName,
      ownerUserId: `user-owner-${familyId.slice(0, 8)}`,
      rootPublicKey: ownerKey || bytesToBase64(identityKeyPair.publicKey),
      createdAt: Date.now(),
    });
    (family as any).inviteNonce = cleanToken;
    await this.familyRepo.saveFamily(family);
    try {
      await this.keyStore.storeSecretKey(
        'fv_joined_invite_nonce',
        new TextEncoder().encode(cleanToken)
      );
    } catch {}

    if (ownerKey) {
      const ownerUserId = `user-owner-${family.id.slice(0, 8)}`;
      const ownerUser = new User({
        id: ownerUserId,
        fullName: `${family.name} Admin`,
        familyNickname: 'Admin',
        createdAt: family.createdAt,
        updatedAt: family.createdAt,
      });
      await this.userRepo.save(ownerUser);
      // Firmly keep our newly created member user & device active
      if (typeof (this.userRepo as any).setCurrentUserId === 'function') {
        try { await (this.userRepo as any).setCurrentUserId(userId); } catch {}
      }
      if (typeof (this.deviceRepo as any).setCurrentDeviceId === 'function') {
        try { await (this.deviceRepo as any).setCurrentDeviceId(deviceId); } catch {}
      }
    }

    const joinSig = await this.crypto.sign(
      identityKeyPair.privateKey,
      new TextEncoder().encode(`join:${family.id}:${userId}`)
    );

    const membership = new FamilyMembership({
      id: `mem-${Date.now()}`,
      familyId: family.id,
      userId,
      role: FamilyRole.MEMBER,
      joinedAt: Date.now(),
      approvedByOwnerSignature: bytesToBase64(joinSig),
    });
    await this.familyRepo.saveMembership(membership);

    if (this.transport) {
      if (typeof this.transport.setBeaconMetadata === 'function') {
        this.transport.setBeaconMetadata(
          family.id,
          family.name,
          cleanToken,
          device.id,
          user.id,
          user.fullName,
          user.familyNickname,
          FamilyRole.MEMBER
        );
      }
      if (typeof (this.transport as any).setRelayConfig === 'function') {
        const relayToUse = inviteRelayUrl || (this.transport as any).getRelayStatus?.().url || '';
        if (relayToUse) {
          (this.transport as any).setRelayConfig(relayToUse, true, family.id);
        }
      }
    }

    if (this.seedService) {
      await this.seedService.seedIfEmpty(userId, family.id);
    }

    this.isUnlocked = true;
    await this.persistLockState(true);

    // Broadcast member announcement so owner and all peers immediately discover this new member
    this.broadcastMemberAnnounce().catch(() => {});
    setTimeout(() => {
      this.broadcastMemberAnnounce().catch(() => {});
    }, 1500);

    return { user, device, family };
  }
}
