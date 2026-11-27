import { CryptoService, KeyStoreService, bytesToBase64 } from '@familyvault/crypto';
import { LocalFamilyRepository, LocalDeviceRepository } from '@familyvault/storage';
import { InviteService } from '@familyvault/core';
import { Family, Device } from '@familyvault/domain';
import { DeviceTrustStatus } from '@familyvault/shared-types';

describe('Family Invitation Security & Anti-Replay Test Suite', () => {
  let crypto: CryptoService;
  let keyStore: KeyStoreService;
  let familyRepo: LocalFamilyRepository;
  let deviceRepo: LocalDeviceRepository;
  let inviteService: InviteService;

  beforeEach(async () => {
    crypto = new CryptoService();
    keyStore = new KeyStoreService();
    familyRepo = new LocalFamilyRepository();
    deviceRepo = new LocalDeviceRepository();
    inviteService = new InviteService(familyRepo, deviceRepo, crypto, keyStore);

    // Setup Owner device & Family
    const ownerId = 'owner-123';
    const deviceId = 'dev-owner-1';
    const ikPair = await crypto.generateEd25519KeyPair();
    await keyStore.storeSecretKey(`device_ik_priv_${deviceId}`, ikPair.privateKey);

    const family = new Family({
      id: 'family-abc',
      name: 'Khan Family',
      ownerUserId: ownerId,
      rootPublicKey: bytesToBase64(ikPair.publicKey),
      createdAt: Date.now(),
    });
    await familyRepo.saveFamily(family);

    const device = new Device({
      id: deviceId,
      userId: ownerId,
      deviceName: 'Owner Phone',
      platform: 'android',
      identityPublicKey: bytesToBase64(ikPair.publicKey),
      signedPrekeyPublicKey: 'dummy-spk',
      signedPrekeySignature: 'dummy-sig',
      trustStatus: DeviceTrustStatus.VERIFIED,
      enrolledAt: Date.now(),
      lastSeenAt: Date.now(),
    });
    await deviceRepo.save(device);
    await deviceRepo.setCurrentDeviceId(deviceId);
  });

  test('Successfully validates legitimate, freshly generated 15-minute invite', async () => {
    const invite = await inviteService.generateInviteToken();
    const isValid = await inviteService.validateInvite(invite);
    expect(isValid).toBe(true);
  });

  test('Strictly rejects replayed invite token (Anti-Replay Defense)', async () => {
    const invite = await inviteService.generateInviteToken();
    // First redemption succeeds
    await inviteService.validateInvite(invite);

    // Second redemption attempt with same nonce MUST fail
    await expect(inviteService.validateInvite(invite)).rejects.toThrow(
      'Invitation code has already been redeemed.'
    );
  });

  test('Strictly rejects expired invite tokens', async () => {
    const invite = await inviteService.generateInviteToken();
    const expiredInvite = {
      ...invite,
      expiresAt: Date.now() - 1000, // Expired 1 second ago
    };

    await expect(inviteService.validateInvite(expiredInvite)).rejects.toThrow(
      'Invitation has expired. Please request a new invite.'
    );
  });

  test('Strictly rejects forged invite signatures', async () => {
    const invite = await inviteService.generateInviteToken();
    const forgedInvite = {
      ...invite,
      familyName: 'Hacked Family Name', // Tampered payload without matching signature
    };

    await expect(inviteService.validateInvite(forgedInvite)).rejects.toThrow(
      'Invalid invite signature. Possible forgery attempt.'
    );
  });
});
