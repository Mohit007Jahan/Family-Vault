import { ICryptoPort } from '@familyvault/domain';
import { Base64String } from '@familyvault/shared-types';
import { base64ToBytes } from '@familyvault/crypto';

export interface PrekeyBundle {
  readonly identityKey: Base64String;       // Ed25519
  readonly signedPrekey: Base64String;      // X25519
  readonly signedPrekeySignature: Base64String;
  readonly oneTimePrekey?: Base64String;    // X25519
}

export class X3DHHandshake {
  constructor(private readonly crypto: ICryptoPort) {}

  /**
   * Alice establishes an initial shared secret with Bob using Bob's prekey bundle
   */
  async initiateHandshake(
    aliceIdentityKeyPair: { publicKey: Uint8Array; privateKey: Uint8Array },
    bobBundle: PrekeyBundle
  ): Promise<{ sharedMasterSecret: Uint8Array; ephemeralPublicKey: Uint8Array }> {
    const bobIK = base64ToBytes(bobBundle.identityKey);
    const bobSPK = base64ToBytes(bobBundle.signedPrekey);
    const bobSig = base64ToBytes(bobBundle.signedPrekeySignature);

    // 1. Verify Bob's SPK signature with Bob's IK
    const isValid = await this.crypto.verify(bobIK, bobSPK, bobSig);
    if (!isValid) {
      throw new Error('Bob signed prekey signature verification failed! Possible MITM attack.');
    }

    // 2. Generate Alice's ephemeral keypair
    const aliceEK = await this.crypto.generateX25519KeyPair();

    // 3. Compute Diffie-Hellman agreements
    const dh1 = await this.crypto.diffieHellman(aliceIdentityKeyPair.privateKey, bobSPK);
    const dh2 = await this.crypto.diffieHellman(aliceEK.privateKey, bobIK);
    const dh3 = await this.crypto.diffieHellman(aliceEK.privateKey, bobSPK);

    let dhCombinations = new Uint8Array(dh1.length + dh2.length + dh3.length);
    dhCombinations.set(dh1, 0);
    dhCombinations.set(dh2, dh1.length);
    dhCombinations.set(dh3, dh1.length + dh2.length);

    if (bobBundle.oneTimePrekey) {
      const bobOPK = base64ToBytes(bobBundle.oneTimePrekey);
      const dh4 = await this.crypto.diffieHellman(aliceEK.privateKey, bobOPK);
      const withOpk = new Uint8Array(dhCombinations.length + dh4.length);
      withOpk.set(dhCombinations, 0);
      withOpk.set(dh4, dhCombinations.length);
      dhCombinations = withOpk;
    }

    const sharedMasterSecret = await this.crypto.sha256(dhCombinations);

    return {
      sharedMasterSecret,
      ephemeralPublicKey: aliceEK.publicKey,
    };
  }
}
