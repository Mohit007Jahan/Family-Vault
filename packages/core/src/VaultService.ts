import {
  IVaultRepository,
  IUserRepository,
  IDeviceRepository,
  ICryptoPort,
  IKeyStorePort,
  ITransportPort,
  IFamilyRepository,
  VaultItem,
  VaultItemCategory,
} from '@familyvault/domain';
import { UUID, EncryptedPacketEnvelope } from '@familyvault/shared-types';
import {
  generateSecureId,
  bytesToBase64,
  base64ToBytes,
  bytesToHex,
} from '@familyvault/crypto';

export class VaultService {
  private isVaultUnlockedState = false;
  private duressModeState = false;
  private changeListeners: Array<() => void> = [];
  private familyIdCache?: string;

  constructor(
    private readonly vaultRepo: IVaultRepository,
    private readonly userRepo: IUserRepository,
    private readonly crypto: ICryptoPort,
    private readonly keyStore?: IKeyStorePort,
    private readonly deviceRepo?: IDeviceRepository,
    private readonly biometricAuthCallback?: () => Promise<boolean>,
    private readonly transport?: ITransportPort,
    private readonly familyRepo?: IFamilyRepository
  ) {
    if (this.transport && typeof this.transport.onPacketReceived === 'function') {
      this.transport.onPacketReceived(this.handleInboundSyncPacket.bind(this));
    }
    if (this.transport && typeof (this.transport as any).onPeerDiscovered === 'function') {
      (this.transport as any).onPeerDiscovered(() => {
        this.syncSharedVaultToPeers().catch(() => {});
      });
    }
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

  isVaultUnlocked(): boolean {
    return this.isVaultUnlockedState;
  }

  isUnlocked(): boolean {
    return this.isVaultUnlockedState;
  }

  isDuressMode(): boolean {
    return this.duressModeState;
  }

  setDuressMode(enabled: boolean): void {
    this.duressModeState = enabled;
    this.notifyChanges();
  }

  async unlockVaultWithBiometrics(pin?: string): Promise<boolean> {
    // 1. Injected biometric callback
    if (this.biometricAuthCallback) {
      try {
        const ok = await this.biometricAuthCallback();
        if (ok) {
          this.duressModeState = false;
          this.isVaultUnlockedState = true;
          this.notifyChanges();
          return true;
        }
      } catch {}
    }

    // 2. Native biometric bridge
    try {
      const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
      const nat = g?.NativeModules?.NativeStorageModule;
      if (nat && typeof nat.authenticateWithBiometrics === 'function') {
        const ok = await nat.authenticateWithBiometrics(
          'Unlock Personal Vault',
          'Verify fingerprint or PIN to access private vault'
        );
        if (ok) {
          this.duressModeState = false;
          this.isVaultUnlockedState = true;
          this.notifyChanges();
          return true;
        }
      }
    } catch {}

    // 3. Fallback to PIN verification if provided
    if (pin && this.keyStore) {
      const pinBytes = new TextEncoder().encode(pin);
      const computedHash = await this.crypto.sha256(pinBytes);

      // Check Duress PIN (Coercion Protection)
      const duressHash = await this.keyStore.getSecretKey('fv_auth_duress_pin_hash');
      if (
        duressHash &&
        computedHash.length === duressHash.length &&
        computedHash.every((b, i) => b === duressHash[i])
      ) {
        this.duressModeState = true;
        this.isVaultUnlockedState = true;
        this.notifyChanges();
        return true;
      }

      const storedHash = await this.keyStore.getSecretKey('fv_auth_pin_hash');
      if (storedHash) {
        const match =
          computedHash.length === storedHash.length &&
          computedHash.every((b, i) => b === storedHash[i]);
        if (match) {
          this.duressModeState = false;
          this.isVaultUnlockedState = true;
          this.notifyChanges();
          return true;
        }
      }
    }

    // 4. Initial run when no PIN has been set
    if (this.keyStore) {
      const hasPin = await this.keyStore.hasSecretKey('fv_auth_pin_hash');
      if (!hasPin) {
        this.duressModeState = false;
        this.isVaultUnlockedState = true;
        this.notifyChanges();
        return true;
      }
    }

    return false;
  }

  lockVault(): void {
    this.isVaultUnlockedState = false;
    this.duressModeState = false;
    this.notifyChanges();
  }

  async getVaultItems(isPersonalOnly = true): Promise<VaultItem[]> {
    if (this.duressModeState) {
      return this.getDecoyVaultItems();
    }
    if (isPersonalOnly && !this.isVaultUnlockedState) {
      throw new Error('Personal Vault must be unlocked before accessing sensitive records');
    }
    return this.vaultRepo.getItems(isPersonalOnly);
  }

  getDecoyVaultItems(): VaultItem[] {
    return [
      new VaultItem({
        id: 'decoy_wifi_pass',
        ownerUserId: 'decoy',
        title: 'Home & Coffee Wi-Fi',
        category: VaultItemCategory.FINANCIAL_LEGAL,
        fileName: 'login.vault',
        mimeType: 'application/x-vault-login',
        fileSizeBytes: 180,
        encryptedBlobUri: 'Home Wi-Fi',
        encryptedData: JSON.stringify({
          vaultType: 'LOGIN',
          username: 'HomeGuest_5G',
          password: 'SummerFamily2024!',
          url: '192.168.1.1',
          notes: 'Guest Wi-Fi network password',
        }),
        contentHash: 'decoy_hash_wifi',
        isPersonalOnly: true,
        createdAt: Date.now() - 86400000 * 30,
        updatedAt: Date.now() - 86400000 * 10,
        folderId: 'general',
        accessScope: 'ALL',
      }),
      new VaultItem({
        id: 'decoy_groceries_list',
        ownerUserId: 'decoy',
        title: 'Weekly Grocery & Supplies',
        category: VaultItemCategory.PRIVATE_MEDIA,
        fileName: 'note.vault',
        mimeType: 'application/x-vault-note',
        fileSizeBytes: 240,
        encryptedBlobUri: 'Groceries List',
        encryptedData: JSON.stringify({
          vaultType: 'NOTE',
          content:
            '1. Whole milk (2 gallons)\n2. Brown eggs\n3. Olive oil\n4. Fresh vegetables\n5. Laundry detergent\n6. Coffee beans',
          tags: 'home, groceries, weekly',
        }),
        contentHash: 'decoy_hash_groceries',
        isPersonalOnly: true,
        createdAt: Date.now() - 86400000 * 15,
        updatedAt: Date.now() - 86400000 * 2,
        folderId: 'general',
        accessScope: 'ALL',
      }),
      new VaultItem({
        id: 'decoy_gym_membership',
        ownerUserId: 'decoy',
        title: 'Community Gym Pass',
        category: VaultItemCategory.FINANCIAL_LEGAL,
        fileName: 'card.vault',
        mimeType: 'application/x-vault-card',
        fileSizeBytes: 210,
        encryptedBlobUri: 'Gym Card',
        encryptedData: JSON.stringify({
          vaultType: 'CARD',
          cardholder: 'Family Member',
          cardNumber: '6011 4829 1048 2910',
          expiry: '12/28',
          cvv: '102',
          bankName: 'City Fitness Club',
          cardBrand: 'MEMBERSHIP',
          notes: 'Standard family gym access card #GYM-84920',
        }),
        contentHash: 'decoy_hash_gym',
        isPersonalOnly: true,
        createdAt: Date.now() - 86400000 * 45,
        updatedAt: Date.now() - 86400000 * 45,
        folderId: 'general',
        accessScope: 'ALL',
      }),
      new VaultItem({
        id: 'decoy_library_card',
        ownerUserId: 'decoy',
        title: 'Public Library Card',
        category: VaultItemCategory.PASSPORT_ID,
        fileName: 'identity.vault',
        mimeType: 'application/x-vault-identity',
        fileSizeBytes: 220,
        encryptedBlobUri: 'Library ID',
        encryptedData: JSON.stringify({
          vaultType: 'IDENTITY',
          idType: 'OTHER',
          fullName: 'Family Library Account',
          idNumber: 'LIB-940281-B',
          issueDate: '2023-01-15',
          expiryDate: '2028-01-15',
          country: 'Local City',
          notes: 'City central library book borrowing card',
        }),
        contentHash: 'decoy_hash_library',
        isPersonalOnly: true,
        createdAt: Date.now() - 86400000 * 60,
        updatedAt: Date.now() - 86400000 * 60,
        folderId: 'general',
        accessScope: 'ALL',
      }),
    ];
  }

  private async getLegacyVaultKey(): Promise<Uint8Array> {
    let pinHashStr = 'fv-default-vault-entropy';
    if (this.keyStore) {
      const stored = await this.keyStore.getSecretKey('fv_auth_pin_hash');
      if (stored) {
        pinHashStr = bytesToHex(stored);
      }
    }
    let deviceId = 'local-device';
    if (this.deviceRepo) {
      const dev = await this.deviceRepo.getCurrentDevice();
      if (dev?.id) {
        deviceId = dev.id;
      }
    }
    return this.crypto.sha256(
      new TextEncoder().encode(pinHashStr + deviceId + 'fv-vault-v2')
    );
  }

  private async getVaultKey(): Promise<Uint8Array> {
    if (this.keyStore) {
      const existingMaster = await this.keyStore.getSecretKey('vault_master_key');
      if (existingMaster && existingMaster.length === 32) {
        return existingMaster;
      }
    }

    // Seamless migration: derive the stable legacy key and persist as vault_master_key
    const masterKey = await this.getLegacyVaultKey();
    if (this.keyStore) {
      try {
        await this.keyStore.storeSecretKey('vault_master_key', masterKey);
      } catch {}
    }
    return masterKey;
  }

  private async getFamilyId(): Promise<string> {
    if (this.familyIdCache) return this.familyIdCache;
    if (this.familyRepo) {
      try {
        const fam = (await (this.familyRepo as any).getFamily?.()) || (await (this.familyRepo as any).getCurrentFamily?.());
        if (fam?.id) {
          this.familyIdCache = String(fam.id);
          return this.familyIdCache;
        }
      } catch {}
    }
    return 'family-default-vault';
  }

  private async getSharedFamilyVaultKey(): Promise<Uint8Array> {
    const familyId = await this.getFamilyId();
    return this.crypto.sha256(
      new TextEncoder().encode(`family-shared-vault-key:${familyId}`)
    );
  }

  // =========================================================================
  // Zero-Cloud Encrypted P2P Shared Vault Synchronization
  // =========================================================================

  private async broadcastVaultSync(subAction: string, payload: any): Promise<void> {
    if (!this.transport) return;
    try {
      let myDeviceId = 'dev-vault';
      if (this.deviceRepo) {
        try {
          const dev = await this.deviceRepo.getCurrentDevice();
          if (dev?.id) myDeviceId = dev.id;
        } catch {}
      }

      const packetObj = {
        action: 'VAULT_SYNC',
        subAction,
        senderDeviceId: myDeviceId,
        sentAt: Date.now(),
        payload,
      };
      const rawStr = JSON.stringify(packetObj);

      let nonce: any = new Uint8Array(12);
      let ciphertext: any = new TextEncoder().encode(rawStr);
      let authTag: any = new Uint8Array(16);

      if (this.crypto) {
        nonce = this.crypto.randomBytes(12);
        const sharedKey = await this.getSharedFamilyVaultKey();
        const encResult = await this.crypto.encryptAesGcm(
          sharedKey,
          new TextEncoder().encode(rawStr),
          nonce
        );
        ciphertext = encResult.ciphertext;
        authTag = encResult.authTag;
      }

      const envelope: EncryptedPacketEnvelope = {
        protocolVersion: 1,
        recipientEphemeralId: 'broadcast',
        senderEphemeralId: myDeviceId,
        authTag: typeof authTag === 'string' ? authTag : bytesToBase64(authTag),
        nonce: typeof nonce === 'string' ? nonce : bytesToBase64(nonce),
        ciphertext: typeof ciphertext === 'string' ? ciphertext : bytesToBase64(ciphertext),
        sentAtEpoch: Date.now(),
      };
      (envelope as any).vaultSync = true;
      (envelope as any).action = 'VAULT_SYNC';

      await this.transport.broadcastPacket(envelope);
    } catch (err) {
      console.warn('[VaultService] Vault sync broadcast error:', err);
    }
  }

  private async handleInboundSyncPacket(envelope: EncryptedPacketEnvelope): Promise<void> {
    try {
      if (!envelope || !envelope.ciphertext) return;
      const anyEnv = envelope as any;
      if (
        anyEnv.messageId ||
        anyEnv.action === 'DELIVERY_ACK' ||
        anyEnv.callSignal ||
        anyEnv.action === 'ORGANIZER_SYNC'
      ) {
        return;
      }
      if (anyEnv.action && anyEnv.action !== 'VAULT_SYNC' && !anyEnv.vaultSync) {
        return;
      }
      let myDeviceId = '';
      if (this.deviceRepo) {
        try {
          const dev = await this.deviceRepo.getCurrentDevice();
          if (dev?.id) myDeviceId = dev.id;
        } catch {}
      }
      if (myDeviceId && envelope.senderEphemeralId === myDeviceId) {
        return; // Loopback echo
      }

      let jsonStr = '';
      if (this.crypto && envelope.authTag && envelope.nonce) {
        try {
          const sharedKey = await this.getSharedFamilyVaultKey();
          const nonce = typeof envelope.nonce === 'string' ? base64ToBytes(envelope.nonce) : envelope.nonce;
          const ciphertext =
            typeof envelope.ciphertext === 'string'
              ? base64ToBytes(envelope.ciphertext)
              : envelope.ciphertext;
          const authTag =
            typeof envelope.authTag === 'string'
              ? base64ToBytes(envelope.authTag)
              : envelope.authTag;
          const decrypted = await this.crypto.decryptAesGcm(sharedKey, ciphertext, nonce, authTag);
          jsonStr = new TextDecoder().decode(decrypted);
        } catch {
          // Not intended for this vault or key mismatch
          return;
        }
      } else {
        const rawBytes =
          typeof envelope.ciphertext === 'string'
            ? base64ToBytes(envelope.ciphertext)
            : envelope.ciphertext;
        jsonStr = new TextDecoder().decode(rawBytes);
      }

      const packet = JSON.parse(jsonStr);
      if (packet.action !== 'VAULT_SYNC') return;

      if (packet.subAction === 'UPSERT' && packet.payload) {
        const itemProps = packet.payload;
        // Enforce shared vault constraint
        itemProps.isPersonalOnly = false;
        const item = new VaultItem(itemProps);
        await this.vaultRepo.saveItem(item);
        this.notifyChanges();
      } else if (packet.subAction === 'FULL_SYNC' && Array.isArray(packet.payload)) {
        let changed = false;
        for (const itemProps of packet.payload) {
          if (!itemProps.isPersonalOnly) {
            const item = new VaultItem(itemProps);
            await this.vaultRepo.saveItem(item);
            changed = true;
          }
        }
        if (changed) {
          this.notifyChanges();
        }
      } else if (packet.subAction === 'DELETE' && packet.payload?.id) {
        await this.vaultRepo.deleteItem(packet.payload.id);
        this.notifyChanges();
      }
    } catch (err) {
      console.warn('[VaultService] Inbound vault sync error:', err);
    }
  }

  async syncSharedVault(): Promise<void> {
    await this.syncSharedVaultToPeers();
  }

  async syncSharedVaultToPeers(): Promise<void> {
    if (!this.transport) return;
    try {
      const items = await this.vaultRepo.getItems(false);
      if (items.length > 0) {
        const payloads = items.map(it => it.props);
        await this.broadcastVaultSync('FULL_SYNC', payloads);
      }
    } catch (err) {
      console.warn('[VaultService] syncSharedVaultToPeers error:', err);
    }
  }

  async importVaultFile(
    title: string,
    category: VaultItemCategory,
    fileName: string,
    mimeType: string,
    fileBytes: Uint8Array,
    isPersonalOnly = true,
    folderId?: string,
    accessScope?: 'ALL' | 'PARENTS_ONLY'
  ): Promise<VaultItem> {
    if (isPersonalOnly && !this.isVaultUnlockedState) {
      throw new Error('Unlock vault before adding documents');
    }
    const user = await this.userRepo.getCurrentUser();
    const hash = await this.crypto.sha256(fileBytes);
    const contentHashHex = Array.from(hash).map(b => b.toString(16).padStart(2, '0')).join('');

    // Encrypt fileBytes with AES-256-GCM using unique per-device+PIN vault key for personal items,
    // or shared family vault key for shared items so all family members can decrypt!
    const key = isPersonalOnly ? await this.getVaultKey() : await this.getSharedFamilyVaultKey();
    const nonce = this.crypto.randomBytes(12);
    const { ciphertext, authTag } = await this.crypto.encryptAesGcm(key, fileBytes, nonce);

    // Compact base64 representation prevents mobile JS heap OOM
    const encryptedData = JSON.stringify({
      c: bytesToBase64(ciphertext),
      n: bytesToBase64(nonce),
      t: bytesToBase64(authTag),
      v: 2,
    });

    const item = new VaultItem({
      id: generateSecureId('vault'),
      ownerUserId: user?.id || 'anon',
      title,
      category,
      fileName,
      mimeType,
      fileSizeBytes: fileBytes.length,
      encryptedBlobUri: title,
      encryptedData,
      contentHash: contentHashHex,
      isPersonalOnly,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      folderId,
      accessScope: accessScope || 'ALL',
    });

    await this.vaultRepo.saveItem(item);
    if (!isPersonalOnly) {
      this.broadcastVaultSync('UPSERT', item.props).catch(() => {});
    }
    this.notifyChanges();
    return item;
  }

  async createCustomSecret(
    title: string,
    category: VaultItemCategory,
    secretText: string,
    isPersonalOnly = true,
    fileName?: string,
    mimeType?: string,
    folderId?: string,
    accessScope?: 'ALL' | 'PARENTS_ONLY'
  ): Promise<VaultItem> {
    const payloadBytes = new TextEncoder().encode(secretText);
    const resolvedFileName = fileName || `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}.enc`;
    return this.importVaultFile(
      title,
      category,
      resolvedFileName,
      mimeType || 'text/plain',
      payloadBytes,
      isPersonalOnly,
      folderId,
      accessScope
    );
  }

  async getDecryptedSecret(item: VaultItem): Promise<string> {
    if (item.isPersonalOnly && !this.isVaultUnlockedState) {
      throw new Error('Unlock vault to view this item');
    }
    if (!item.encryptedData) {
      return '(No encrypted payload stored for this record)';
    }
    if (item.id.startsWith('decoy_')) {
      return item.encryptedData;
    }

    try {
      const parsed = JSON.parse(item.encryptedData);
      const vaultKey = await this.getVaultKey();

      let ciphertext: Uint8Array;
      let nonce: Uint8Array;
      let authTag: Uint8Array;

      // Handle both compact Base64 encoding (v2) and legacy array representation (v1)
      if (typeof parsed.c === 'string') {
        ciphertext = base64ToBytes(parsed.c);
      } else if (Array.isArray(parsed.c)) {
        ciphertext = new Uint8Array(parsed.c);
      } else {
        throw new Error('Unrecognized ciphertext format');
      }

      if (typeof parsed.n === 'string') {
        nonce = base64ToBytes(parsed.n);
      } else if (Array.isArray(parsed.n)) {
        nonce = new Uint8Array(parsed.n);
      } else {
        throw new Error('Unrecognized nonce format');
      }

      if (typeof parsed.t === 'string') {
        authTag = base64ToBytes(parsed.t);
      } else if (Array.isArray(parsed.t)) {
        authTag = new Uint8Array(parsed.t);
      } else {
        throw new Error('Unrecognized authTag format');
      }

      let decrypted: Uint8Array | null = null;
      if (!item.isPersonalOnly) {
        // Shared Family Vault: Attempt decryption using Shared Family Key
        try {
          const sharedKey = await this.getSharedFamilyVaultKey();
          decrypted = await this.crypto.decryptAesGcm(sharedKey, ciphertext, nonce, authTag);
        } catch {
          // Fallback: try per-device vaultKey or legacyKey if record was saved prior to shared key derivation
          try {
            const vaultKey = await this.getVaultKey();
            decrypted = await this.crypto.decryptAesGcm(vaultKey, ciphertext, nonce, authTag);
          } catch {
            const legacyKey = await this.getLegacyVaultKey();
            decrypted = await this.crypto.decryptAesGcm(legacyKey, ciphertext, nonce, authTag);
          }
        }
      } else {
        // Personal Vault: Decrypt with device + PIN vaultKey
        try {
          const vaultKey = await this.getVaultKey();
          decrypted = await this.crypto.decryptAesGcm(vaultKey, ciphertext, nonce, authTag);
        } catch {
          const legacyKey = await this.getLegacyVaultKey();
          decrypted = await this.crypto.decryptAesGcm(legacyKey, ciphertext, nonce, authTag);
        }
      }
      return new TextDecoder().decode(decrypted);
    } catch (err: any) {
      return `[Decryption Failed: ${err.message}]`;
    }
  }

  async updateVaultSecret(
    id: UUID,
    title: string,
    category: VaultItemCategory,
    secretText: string,
    isPersonalOnly?: boolean,
    fileName?: string,
    mimeType?: string,
    folderId?: string,
    accessScope?: 'ALL' | 'PARENTS_ONLY'
  ): Promise<VaultItem> {
    const existing = await this.vaultRepo.getItemById(id);
    if (!existing) {
      throw new Error('Vault item not found');
    }

    const payloadBytes = new TextEncoder().encode(secretText);
    const hash = await this.crypto.sha256(payloadBytes);
    const contentHashHex = Array.from(hash).map(b => b.toString(16).padStart(2, '0')).join('');

    const targetIsPersonal = isPersonalOnly !== undefined ? isPersonalOnly : existing.isPersonalOnly;
    const key = targetIsPersonal ? await this.getVaultKey() : await this.getSharedFamilyVaultKey();
    const nonce = this.crypto.randomBytes(12);
    const { ciphertext, authTag } = await this.crypto.encryptAesGcm(key, payloadBytes, nonce);

    const encryptedData = JSON.stringify({
      c: bytesToBase64(ciphertext),
      n: bytesToBase64(nonce),
      t: bytesToBase64(authTag),
      v: 2,
    });

    const updated = new VaultItem({
      id: existing.id,
      ownerUserId: existing.ownerUserId,
      title: title.trim(),
      category,
      fileName: fileName || existing.fileName,
      mimeType: mimeType || existing.mimeType,
      fileSizeBytes: payloadBytes.length,
      encryptedBlobUri: title.trim(),
      encryptedData,
      contentHash: contentHashHex,
      isPersonalOnly: targetIsPersonal,
      createdAt: existing.props.createdAt,
      updatedAt: Date.now(),
      folderId: folderId !== undefined ? folderId : existing.folderId,
      accessScope: accessScope !== undefined ? accessScope : (existing.accessScope || 'ALL'),
    });

    await this.vaultRepo.saveItem(updated);
    if (!targetIsPersonal) {
      this.broadcastVaultSync('UPSERT', updated.props).catch(() => {});
    }
    this.notifyChanges();
    return updated;
  }

  getStandardFamilyFolders(): Array<{ id: string; name: string; nameBn: string; icon: string; defaultScope: 'ALL' | 'PARENTS_ONLY' }> {
    return [
      { id: 'general', name: 'General Family', nameBn: 'পারিবারিক সাধারণ', icon: '📁', defaultScope: 'ALL' },
      { id: 'medical', name: 'Medical Records', nameBn: 'মেডিকেল রেকর্ড', icon: '🏥', defaultScope: 'ALL' },
      { id: 'property', name: 'Property Deeds', nameBn: 'সম্পত্তির দলিল', icon: '🏠', defaultScope: 'PARENTS_ONLY' },
      { id: 'school', name: 'School Reports', nameBn: 'স্কুল ও পরীক্ষার রেজাল্ট', icon: '🎓', defaultScope: 'ALL' },
      { id: 'financial', name: 'Financial & Legal', nameBn: 'আর্থিক ও আইনি নথি', icon: '💼', defaultScope: 'PARENTS_ONLY' },
    ];
  }

  canUserAccessItem(item: VaultItem, currentUserRole?: string, currentUserId?: string): boolean {
    if (item.isPersonalOnly) return true;
    if (!item.accessScope || item.accessScope === 'ALL') return true;
    if (currentUserId && item.ownerUserId === currentUserId) return true;
    const role = (currentUserRole || '').toUpperCase();
    return (
      role === 'OWNER' ||
      role === 'FAMILY_ADMIN' ||
      role === 'VAULT_OWNER' ||
      role === 'ADMIN'
    );
  }

  async getVaultItemById(id: UUID): Promise<VaultItem | null> {
    return this.vaultRepo.getItemById(id);
  }

  async deleteVaultItem(id: UUID): Promise<void> {
    const existing = await this.vaultRepo.getItemById(id);
    await this.vaultRepo.deleteItem(id);
    if (existing && !existing.isPersonalOnly) {
      this.broadcastVaultSync('DELETE', { id }).catch(() => {});
    }
    this.notifyChanges();
  }
}
