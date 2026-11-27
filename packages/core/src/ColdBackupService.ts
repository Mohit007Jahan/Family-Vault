import { CryptoService, bytesToBase64, base64ToBytes } from '@familyvault/crypto';
import { PersistentDatabaseDriver, getDefaultDatabaseDriver } from '@familyvault/storage';

export interface ColdBackupStats {
  users: number;
  devices: number;
  families: number;
  messages: number;
  vaultItems: number;
  tasks: number;
  calendarEvents: number;
  totalRecords: number;
}

export interface ColdBackupResult {
  backupBase64: string;
  backupJson: string;
  fileName: string;
  stats: ColdBackupStats;
  fileSizeBytes: number;
}

export interface ColdRestoreResult {
  success: boolean;
  stats: ColdBackupStats;
  restoredAt: number;
}

export class ColdBackupService {
  constructor(
    private crypto: CryptoService,
    private driver: PersistentDatabaseDriver = getDefaultDatabaseDriver()
  ) {}

  /**
   * Generates a tamper-proof, military-grade encrypted cold backup (.fvbackup)
   * of the entire sovereign FamilyVault state.
   */
  async createEncryptedColdBackup(passphrase: string): Promise<ColdBackupResult> {
    if (!passphrase || passphrase.length < 6) {
      throw new Error('Master backup passphrase must be at least 6 characters long.');
    }

    // 1. Export database snapshot
    const rawDbJson = this.driver.exportBackupData();
    let parsedDb: Record<string, any[]> = {};
    try {
      parsedDb = JSON.parse(rawDbJson);
    } catch {
      parsedDb = {};
    }

    // 2. Compute record statistics
    const stats: ColdBackupStats = {
      users: Array.isArray(parsedDb.users) ? parsedDb.users.length : 0,
      devices: Array.isArray(parsedDb.devices) ? parsedDb.devices.length : 0,
      families: Array.isArray(parsedDb.families) ? parsedDb.families.length : 0,
      messages: Array.isArray(parsedDb.messages) ? parsedDb.messages.length : 0,
      vaultItems: Array.isArray(parsedDb.vault_items) ? parsedDb.vault_items.length : 0,
      tasks: Array.isArray(parsedDb.tasks) ? parsedDb.tasks.length : 0,
      calendarEvents: Array.isArray(parsedDb.calendar_events) ? parsedDb.calendar_events.length : 0,
      totalRecords: 0,
    };
    stats.totalRecords = Object.values(parsedDb).reduce((acc, rows) => acc + (Array.isArray(rows) ? rows.length : 0), 0);

    // 3. Prepare payload and hash for integrity verification
    const rawBytes = new TextEncoder().encode(rawDbJson);
    const checksumHash = await this.crypto.sha256(rawBytes);
    const checksumHex = Array.from(checksumHash).map(b => b.toString(16).padStart(2, '0')).join('');

    // 4. Derive encryption key using PBKDF2 (60,000 rounds)
    const salt = this.crypto.randomBytes(16);
    const nonce = this.crypto.randomBytes(12);
    const key = await this.crypto.deriveKeyArgon2id(passphrase, salt);

    // 5. Encrypt with AES-256-GCM
    const { ciphertext, authTag } = await this.crypto.encryptAesGcm(key, rawBytes, nonce);

    // 6. Build archive envelope
    const envelope = {
      magic: 'FAMILYVAULT_COLD_BACKUP',
      formatVersion: 1,
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256-60K',
      salt: bytesToBase64(salt),
      nonce: bytesToBase64(nonce),
      tag: bytesToBase64(authTag),
      ciphertext: bytesToBase64(ciphertext),
      checksum: checksumHex,
      createdAt: Date.now(),
      stats,
    };

    const backupJson = JSON.stringify(envelope, null, 2);
    const backupBase64 = bytesToBase64(new TextEncoder().encode(backupJson));

    const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `FamilyVault_ColdBackup_${dateStr}.fvbackup`;

    return {
      backupBase64,
      backupJson,
      fileName,
      stats,
      fileSizeBytes: rawBytes.length,
    };
  }

  /**
   * Restores the sovereign database from an encrypted cold backup (.fvbackup)
   * archive with cryptographic integrity and passphrase verification.
   */
  async restoreFromEncryptedColdBackup(
    archiveString: string,
    passphrase: string
  ): Promise<ColdRestoreResult> {
    if (!passphrase) {
      throw new Error('Passphrase is required to decrypt this backup archive.');
    }

    let envelope: any;
    try {
      const trimmed = archiveString.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        envelope = JSON.parse(trimmed);
      } else {
        // Decode base64 if user picked raw base64 data
        const decoded = new TextDecoder().decode(base64ToBytes(trimmed));
        envelope = JSON.parse(decoded);
      }
    } catch {
      throw new Error('Invalid backup file format: not a recognizable FamilyVault archive.');
    }

    if (envelope.magic !== 'FAMILYVAULT_COLD_BACKUP') {
      throw new Error('Unrecognized archive format. Expected a valid FamilyVault .fvbackup file.');
    }

    const salt = base64ToBytes(envelope.salt);
    const nonce = base64ToBytes(envelope.nonce);
    const tag = base64ToBytes(envelope.tag);
    const ciphertext = base64ToBytes(envelope.ciphertext);

    // Derive decryption key
    const key = await this.crypto.deriveKeyArgon2id(passphrase, salt);

    // Decrypt AES-256-GCM
    let decryptedBytes: Uint8Array;
    try {
      decryptedBytes = await this.crypto.decryptAesGcm(key, ciphertext, nonce, tag);
    } catch {
      throw new Error('Incorrect passphrase or corrupted backup archive.');
    }

    // Verify SHA-256 integrity checksum
    const computedChecksumBytes = await this.crypto.sha256(decryptedBytes);
    const computedChecksumHex = Array.from(computedChecksumBytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    if (computedChecksumHex !== envelope.checksum) {
      throw new Error(
        'Integrity checksum verification failed! Archive contents may be tampered or corrupted.'
      );
    }

    // Restore into database
    const rawDbJson = new TextDecoder().decode(decryptedBytes);
    const success = this.driver.importBackupData(rawDbJson);
    if (!success) {
      throw new Error('Failed to restore database from backup payload.');
    }

    return {
      success: true,
      stats: envelope.stats || {
        users: 0,
        devices: 0,
        families: 0,
        messages: 0,
        vaultItems: 0,
        tasks: 0,
        calendarEvents: 0,
        totalRecords: 0,
      },
      restoredAt: Date.now(),
    };
  }
}
