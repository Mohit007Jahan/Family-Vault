import {
  IFamilyRepository,
  IDeviceRepository,
  ICryptoPort,
  IKeyStorePort,
} from '@familyvault/domain';
import { FamilyInviteTokenPayload } from '@familyvault/shared-types';
import {
  bytesToBase64,
  base64ToBytes,
  generateFriendlyInviteCode,
  normalizeInviteCode,
} from '@familyvault/crypto';

interface ISimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): ISimpleStorage {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    const nat = g?.NativeModules?.NativeStorageModule;
    if (nat && typeof nat.getItem === 'function' && typeof nat.setItem === 'function') {
      return {
        getItem: (k: string) => {
          try {
            return nat.getItem(k);
          } catch {
            return null;
          }
        },
        setItem: (k: string, v: string) => {
          try {
            nat.setItem(k, v);
          } catch {}
        },
      };
    }
    if (typeof localStorage !== 'undefined' && typeof (localStorage as any).getItem === 'function') {
      return localStorage;
    }
  } catch {}
  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) || null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
}

export class InviteService {
  private redeemedNonces = new Set<string>();
  private activeInvites = new Map<string, FamilyInviteTokenPayload>();

  constructor(
    private readonly familyRepo: IFamilyRepository,
    private readonly deviceRepo: IDeviceRepository,
    private readonly crypto: ICryptoPort,
    private readonly keyStore: IKeyStorePort,
    private readonly storage: ISimpleStorage = getDefaultStorage(),
    private readonly beaconBroadcastCallback?: (
      familyId: string,
      familyName: string,
      nonce: string
    ) => void,
    private readonly relayPublishCallback?: (
      nonce: string,
      payload: FamilyInviteTokenPayload
    ) => void,
    private readonly getRelayUrlCallback?: () => string
  ) {
    this.loadPersistedState();
  }

  private loadPersistedState(): void {
    try {
      const rawNonces = this.storage.getItem('fv_redeemed_nonces');
      if (rawNonces) {
        const arr = JSON.parse(rawNonces);
        if (Array.isArray(arr)) {
          for (const n of arr) {
            if (typeof n === 'string') this.redeemedNonces.add(n);
          }
        }
      }

      const rawActive = this.storage.getItem('fv_active_invite');
      if (rawActive) {
        const payload: FamilyInviteTokenPayload = JSON.parse(rawActive);
        if (payload && payload.expiresAt && Date.now() < payload.expiresAt) {
          this.activeInvites.set(payload.inviteNonce, payload);
          this.activeInvites.set(normalizeInviteCode(payload.inviteNonce), payload);
          if (this.beaconBroadcastCallback) {
            try {
              this.beaconBroadcastCallback(payload.familyId, payload.familyName, payload.inviteNonce);
            } catch {}
          }
        }
      }
    } catch (err) {
      console.warn('[InviteService] Error loading persisted invite state:', err);
    }
  }

  /**
   * Retrieves the current unexpired family invitation payload if one exists.
   * Checks both in-memory cache and persistent disk storage.
   */
  getCurrentActiveInvite(): FamilyInviteTokenPayload | null {
    // 1. Check in-memory active invites first
    for (const [_, payload] of this.activeInvites) {
      if (payload && payload.expiresAt && Date.now() < payload.expiresAt) {
        return payload;
      }
    }

    // 2. Check persistent storage
    try {
      const rawActive = this.storage.getItem('fv_active_invite');
      if (rawActive) {
        const payload: FamilyInviteTokenPayload = JSON.parse(rawActive);
        if (payload && payload.expiresAt && Date.now() < payload.expiresAt) {
          this.activeInvites.set(payload.inviteNonce, payload);
          this.activeInvites.set(normalizeInviteCode(payload.inviteNonce), payload);
          return payload;
        } else if (payload && payload.expiresAt && Date.now() >= payload.expiresAt) {
          this.storage.setItem('fv_active_invite', '');
        }
      }
    } catch {}

    return null;
  }

  /**
   * Clears and revokes the active family invite.
   */
  revokeActiveInvite(): void {
    this.activeInvites.clear();
    try {
      this.storage.setItem('fv_active_invite', '');
    } catch {}
  }

  /**
   * Generates or retrieves a 15-minute cryptographically signed, human-friendly invite payload (e.g. FV-8K2-4M9).
   * If an active unexpired invite already exists (>30s remaining) and forceRegenerate is false,
   * returns the existing active invite to preserve pairing continuity across screen switches.
   */
  async generateInviteToken(forceRegenerate = false): Promise<FamilyInviteTokenPayload> {
    if (!forceRegenerate) {
      const current = this.getCurrentActiveInvite();
      if (current && current.expiresAt - Date.now() > 30 * 1000) {
        return current;
      }
    }

    const family = await this.familyRepo.getFamily();
    const currentDevice = await this.deviceRepo.getCurrentDevice();
    if (!family || !currentDevice) {
      throw new Error('Active family and device required to generate invite');
    }

    const privKey = await this.keyStore.getSecretKey(`device_ik_priv_${currentDevice.id}`);
    if (!privKey) {
      throw new Error('Device identity private key not found');
    }

    const nonce = generateFriendlyInviteCode();
    const issuedAt = Date.now();
    const expiresAt = issuedAt + 15 * 60 * 1000; // 15-minute expiration

    const messageToSign = new TextEncoder().encode(
      `invite:${family.id}:${family.name}:${nonce}:${issuedAt}:${expiresAt}`
    );
    const signature = await this.crypto.sign(privKey, messageToSign);

    let configuredRelayUrl: string | undefined = undefined;
    if (this.getRelayUrlCallback) {
      try {
        const u = this.getRelayUrlCallback();
        if (u && u.trim()) configuredRelayUrl = u.trim();
      } catch {}
    }
    if (!configuredRelayUrl) {
      try {
        const savedRelay = this.storage.getItem('fv_relay_url');
        if (savedRelay && savedRelay.trim()) {
          configuredRelayUrl = savedRelay.trim();
        }
      } catch {}
    }

    const payload: FamilyInviteTokenPayload = {
      familyId: family.id,
      familyName: family.name,
      inviteNonce: nonce,
      issuedAt,
      expiresAt,
      ownerIdentityKey: currentDevice.identityPublicKey,
      signature: bytesToBase64(signature),
      ...(configuredRelayUrl ? { relayUrl: configuredRelayUrl } : {}),
    };

    this.activeInvites.set(nonce, payload);
    this.activeInvites.set(normalizeInviteCode(nonce), payload);

    // Persist active invite to disk/keystore so app minimize/restart does not lose it
    try {
      this.storage.setItem('fv_active_invite', JSON.stringify(payload));
    } catch {}

    // Broadcast invitation over LAN UDP discovery beacons for immediate zero-config pairing
    if (this.beaconBroadcastCallback) {
      try {
        this.beaconBroadcastCallback(family.id, family.name, nonce);
      } catch {}
    } else {
      try {
        const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
        const nat = g?.NativeModules?.NativeNetworkModule;
        if (nat && typeof nat.setBeaconMetadata === 'function') {
          nat.setBeaconMetadata(family.id, family.name, nonce);
        }
      } catch {}
    }

    // Publish active invite to Relay server for instant cross-city / international pairing
    if (this.relayPublishCallback) {
      try {
        this.relayPublishCallback(nonce, payload);
      } catch {}
    }

    return payload;
  }

  getActiveInvite(code: string): FamilyInviteTokenPayload | undefined {
    const normalized = normalizeInviteCode(code);
    const found = this.activeInvites.get(normalized) || this.activeInvites.get(code);
    if (!found) return undefined;
    if (Date.now() > found.expiresAt) {
      this.activeInvites.delete(normalized);
      this.activeInvites.delete(code);
      return undefined;
    }
    return found;
  }

  encodeInvitePass(payload: FamilyInviteTokenPayload): string {
    const jsonStr = JSON.stringify(payload);
    const b64 = bytesToBase64(new TextEncoder().encode(jsonStr));
    return `fvpass://${b64}`;
  }

  decodeInvitePass(token: string): FamilyInviteTokenPayload | null {
    try {
      const clean = token.replace('fvpass://', '').trim();
      const bytes = base64ToBytes(clean);
      const jsonStr = new TextDecoder().decode(bytes);
      return JSON.parse(jsonStr);
    } catch {
      return null;
    }
  }

  formatShareMessage(payload: FamilyInviteTokenPayload, lang: 'en' | 'bn' = 'en'): string {
    const timeStr = new Date(payload.expiresAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    const passToken = this.encodeInvitePass(payload);
    const relayNoticeBn = payload.relayUrl ? `\n🌐 গ্লোবাল রিলে: ${payload.relayUrl}` : '';
    const relayNoticeEn = payload.relayUrl ? `\n🌐 Global Relay: ${payload.relayUrl}` : '';

    if (lang === 'bn') {
      return `🛡️ ফ্যামিলিভল্ট পারিবারিক আমন্ত্রণ\n\nআপনাকে "${payload.familyName}" পরিবারে যুক্ত হওয়ার আমন্ত্রণ জানানো হয়েছে।\n\n🎟️ ওয়ান-টাইম আমন্ত্রণ কোড:\n${payload.inviteNonce}${relayNoticeBn}\n\n⏱️ মেয়াদ: ১৫ মিনিট (${timeStr} পর্যন্ত বৈধ)\n\n📱 যুক্ত হওয়ার নিয়ম:\n১. FamilyVault অ্যাপ খুলুন\n২. 'আমন্ত্রণ কোড দিয়ে পরিবারে যোগ দিন' সিলেক্ট করুন\n৩. পুরো আমন্ত্রণ টেক্সট বা কোড পেস্ট করুন\n\n🔗 ১-ট্যাপ সিকিউর পাস টোকেন:\n${passToken}\n\n🔒 জিরো-ক্লাউড ও লোকাল হার্ডওয়্যার এনক্রিপশনে সুরক্ষিত।`;
    }
    return `🛡️ FamilyVault Private Invitation\n\nYou are invited to join the private "${payload.familyName}" network!\n\n🎟️ Single-Use Invite Code:\n${payload.inviteNonce}${relayNoticeEn}\n\n⏱️ Valid for 15 minutes (Expires at ${timeStr})\n\n📱 How to join:\n1. Open FamilyVault app\n2. Select 'Join Family with Invite Code'\n3. Paste the full invite message or code\n\n🔗 1-Tap Secure Pass Token:\n${passToken}\n\n🔒 End-to-end encrypted • Zero-cloud • Local-first privacy.`;
  }

  /**
   * Validates an invite payload against expiration, anti-replay, and Ed25519 signature
   */
  async validateInvite(payload: FamilyInviteTokenPayload): Promise<boolean> {
    const normalized = normalizeInviteCode(payload.inviteNonce);

    // 1. Expiration check
    if (Date.now() > payload.expiresAt) {
      throw new Error('Invitation has expired. Please request a new invite.');
    }

    // 2. Anti-replay check
    if (this.redeemedNonces.has(normalized) || this.redeemedNonces.has(payload.inviteNonce)) {
      throw new Error('Invitation code has already been redeemed.');
    }

    // 3. Cryptographic signature check
    const ownerPubBytes = base64ToBytes(payload.ownerIdentityKey);
    const sigBytes = base64ToBytes(payload.signature);
    const messageToVerify = new TextEncoder().encode(
      `invite:${payload.familyId}:${payload.familyName}:${payload.inviteNonce}:${payload.issuedAt}:${payload.expiresAt}`
    );

    const isValid = await this.crypto.verify(ownerPubBytes, messageToVerify, sigBytes);
    if (!isValid) {
      throw new Error('Invalid invite signature. Possible forgery attempt.');
    }

    this.redeemedNonces.add(normalized);
    this.redeemedNonces.add(payload.inviteNonce);

    // Persist redeemed nonces to disk
    try {
      this.storage.setItem('fv_redeemed_nonces', JSON.stringify([...this.redeemedNonces]));
    } catch {}

    return true;
  }

  /**
   * Validates an invite from raw string (pass token fvpass://, JSON base64, or friendly code)
   */
  async validateInviteToken(token: string): Promise<FamilyInviteTokenPayload> {
    const clean = token.trim();
    let payload = this.decodeInvitePass(clean);

    if (!payload) {
      payload = this.getActiveInvite(clean) || null;
    }

    if (!payload) {
      try {
        const rawStored = this.storage.getItem('fv_active_invite');
        if (rawStored) {
          const storedPayload: FamilyInviteTokenPayload = JSON.parse(rawStored);
          const normClean = normalizeInviteCode(clean);
          const normStored = normalizeInviteCode(storedPayload.inviteNonce);
          if (normClean === normStored || clean === storedPayload.inviteNonce) {
            payload = storedPayload;
          }
        }
      } catch {}
    }

    if (!payload) {
      throw new Error(`Invitation code "${clean}" not found or expired.`);
    }

    await this.validateInvite(payload);
    return payload;
  }
}
