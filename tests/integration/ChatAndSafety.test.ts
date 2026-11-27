import { ServiceContainer } from '@familyvault/core';
import { EnvelopePacker } from '@familyvault/protocol';
import { base64ToBytes } from '@familyvault/crypto';

describe('ChatService & SafetyService End-to-End Cryptographic Security', () => {
  jest.setTimeout(30000);
  let services: ServiceContainer;

  beforeEach(async () => {
    services = new ServiceContainer();
    // Register initial user and device
    await services.auth.registerInitialAccount({
      fullName: 'Alice Test',
      familyNickname: 'Alice',
      password: 'StrongMasterPassword123!',
      familyName: 'Test Family',
    });
  });

  afterEach(() => {
    try {
      services.dispose();
    } catch {}
  });

  test('ChatService sends real encrypted ciphertext with non-zero nonce', async () => {
    let capturedEnvelope: any = null;

    services.transport.onPacketReceived(env => {
      capturedEnvelope = env;
    });

    const msg = await services.chat.sendTextMessage('family-main-chat', 'Secret family recipe');

    expect(msg).toBeDefined();
    expect(msg.content).toBe('Secret family recipe');
    expect(capturedEnvelope).not.toBeNull();

    // Verify envelope is protocol version 1
    expect(capturedEnvelope.protocolVersion).toBe(1);

    // Verify nonce is NOT an all-zero dummy buffer
    const nonceBytes = base64ToBytes(capturedEnvelope.nonce);
    expect(nonceBytes.length).toBe(12);
    const isAllZero = nonceBytes.every(b => b === 0);
    expect(isAllZero).toBe(false);

    // Verify ciphertext is NOT cleartext
    const cipherBytes = base64ToBytes(capturedEnvelope.ciphertext);
    const decodedText = new TextDecoder().decode(cipherBytes);
    expect(decodedText).not.toBe('Secret family recipe');

    // Verify authTag is 16 bytes and non-zero
    const authTagBytes = base64ToBytes(capturedEnvelope.authTag);
    expect(authTagBytes.length).toBe(16);
    expect(authTagBytes.every(b => b === 0)).toBe(false);
  });

  test('SafetyService encrypts emergency SOS broadcast with non-zero nonce', async () => {
    let capturedEnvelope: any = null;

    services.transport.onPacketReceived(env => {
      capturedEnvelope = env;
    });

    const event = await services.safety.triggerEmergencySOS(
      { latitude: 23.8103, longitude: 90.4125, accuracyMeters: 5 },
      85
    );

    expect(event).toBeDefined();
    expect(event.coordinate.latitude).toBe(23.8103);
    expect(capturedEnvelope).not.toBeNull();
    expect(capturedEnvelope.recipientEphemeralId).toBe('EMERGENCY_BROADCAST');

    // Nonce must be random 12-byte buffer
    const nonceBytes = base64ToBytes(capturedEnvelope.nonce);
    expect(nonceBytes.length).toBe(12);
    expect(nonceBytes.every(b => b === 0)).toBe(false);

    // Auth tag must be non-zero
    const authTagBytes = base64ToBytes(capturedEnvelope.authTag);
    expect(authTagBytes.length).toBe(16);
    expect(authTagBytes.every(b => b === 0)).toBe(false);
  });
});
