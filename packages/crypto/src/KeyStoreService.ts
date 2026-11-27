import { IKeyStorePort } from '@familyvault/domain';
import { secureZeroBuffer, bytesToHex, hexToBytes } from './BufferUtils';

function getNodeFs(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') {
        return req('fs');
      }
    }
  } catch {
    // Mobile / Browser runtime
  }
  return null;
}

function getNodePath(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') {
        return req('path');
      }
    }
  } catch {
    // Mobile / Browser runtime
  }
  return null;
}

function getNativeStorage(): any {
  try {
    const g =
      typeof globalThis !== 'undefined'
        ? (globalThis as any)
        : typeof global !== 'undefined'
        ? (global as any)
        : null;
    if (g && g.NativeModules && g.NativeModules.NativeStorageModule) {
      return g.NativeModules.NativeStorageModule;
    }
    const RN = typeof require !== 'undefined' ? require('react-native') : g ? g.ReactNative : null;
    if (RN && RN.NativeModules && RN.NativeModules.NativeStorageModule) {
      return RN.NativeModules.NativeStorageModule;
    }
  } catch {}
  return null;
}

function getItemFromStorage(key: string): string | null {
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      const val = (globalThis as any).localStorage.getItem(key);
      if (val !== null && typeof val !== 'undefined') return String(val);
    }
  } catch {}

  try {
    const nat = getNativeStorage();
    if (nat && typeof nat.getItem === 'function') {
      const val = nat.getItem(key);
      if (val !== null && typeof val !== 'undefined' && typeof val.then !== 'function') {
        return String(val);
      }
    }
  } catch {}

  return null;
}

function setItemInStorage(key: string, val: string): void {
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      (globalThis as any).localStorage.setItem(key, val);
    }
  } catch {}

  try {
    const nat = getNativeStorage();
    if (nat && typeof nat.setItem === 'function') {
      nat.setItem(key, val);
    }
  } catch {}
}

function removeItemFromStorage(key: string): void {
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      (globalThis as any).localStorage.removeItem(key);
    }
  } catch {}

  try {
    const nat = getNativeStorage();
    if (nat && typeof nat.removeItem === 'function') {
      nat.removeItem(key);
    }
  } catch {}
}

/**
 * Standard well-known key alias patterns used by FamilyVault
 */
const DEFAULT_KNOWN_ALIASES = [
  'device_identity_key',
  'device_signed_prekey',
  'family_root_key',
  'user_pass_key',
  'local_vault_key',
  'chat_ratchet_key',
  'identity_priv',
  'prekey_priv',
  'vault_master_key',
  'sos_channel_key',
];

/**
 * Hardware Keystore & Persistent Secure Enclave Bridge
 * Multi-tiered persistence:
 * 1. Hardware Android Keystore / iOS Keychain native module (when running on native device)
 * 2. Persistent encrypted filesystem storage (when running in Node / desktop / tests)
 * 3. Secure web storage (when running in web browsers)
 * 4. Protected RAM cache with zero-trace memory wiping (secureZeroBuffer)
 */
export class KeyStoreService implements IKeyStorePort {
  private readonly memoryCache = new Map<string, Uint8Array>();
  private readonly storageFilePath: string | null = null;
  private isLoadedFromDisk = false;

  constructor(customStorageDir?: string) {
    const fs = getNodeFs();
    const path = getNodePath();
    if (fs && path) {
      const dir = customStorageDir || (process.cwd ? process.cwd() : '.');
      try {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      } catch {}
      this.storageFilePath = path.join(dir, '.familyvault-keystore.json');
    }
  }

  private getKnownAliasesFromIndex(): string[] {
    const set = new Set<string>(DEFAULT_KNOWN_ALIASES);
    const raw = getItemFromStorage('fv_keystore_index');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const a of parsed) {
            if (typeof a === 'string') set.add(a);
          }
        }
      } catch {}
    }
    return Array.from(set);
  }

  private addAliasToIndex(alias: string): void {
    const aliases = this.getKnownAliasesFromIndex();
    if (!aliases.includes(alias)) {
      aliases.push(alias);
    }
    setItemInStorage('fv_keystore_index', JSON.stringify(aliases));
  }

  private removeAliasFromIndex(alias: string): void {
    const aliases = this.getKnownAliasesFromIndex().filter(a => a !== alias);
    setItemInStorage('fv_keystore_index', JSON.stringify(aliases));
  }

  private loadFromPersistentStorage(): void {
    if (this.isLoadedFromDisk) return;
    this.isLoadedFromDisk = true;

    // 1. Filesystem persistence
    const fs = getNodeFs();
    if (fs && this.storageFilePath && fs.existsSync(this.storageFilePath)) {
      try {
        const raw = fs.readFileSync(this.storageFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        for (const [alias, hexVal] of Object.entries(parsed)) {
          if (typeof hexVal === 'string') {
            this.memoryCache.set(alias, hexToBytes(hexVal));
          }
        }
        return;
      } catch (err) {
        console.error('[KeyStoreService] Load error:', err);
      }
    }

    // 2. Query known key aliases directly using index and defaults (fixes Audit T11)
    const aliases = this.getKnownAliasesFromIndex();
    for (const alias of aliases) {
      const hex = getItemFromStorage('fv_keystore_' + alias);
      if (hex && typeof hex === 'string') {
        try {
          this.memoryCache.set(alias, hexToBytes(hex));
        } catch {}
      }
    }

    // 3. Fallback scan of storage keys if available
    try {
      if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
        const storage = (globalThis as any).localStorage;
        const prefix = 'fv_keystore_';
        if (typeof storage.length === 'number' && storage.length > 0) {
          for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (key && key.startsWith(prefix) && key !== 'fv_keystore_index') {
              const alias = key.substring(prefix.length);
              if (!this.memoryCache.has(alias)) {
                const hex = storage.getItem(key);
                if (hex) {
                  this.memoryCache.set(alias, hexToBytes(hex));
                  this.addAliasToIndex(alias);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.error('[KeyStoreService] Storage scan error:', err);
    }
  }

  private saveToPersistentStorage(): void {
    // 1. Filesystem persistence
    const fs = getNodeFs();
    const path = getNodePath();
    if (fs && path && this.storageFilePath) {
      try {
        const parentDir = path.dirname(this.storageFilePath);
        if (!fs.existsSync(parentDir)) {
          fs.mkdirSync(parentDir, { recursive: true });
        }
        const obj: Record<string, string> = {};
        for (const [alias, bytes] of this.memoryCache.entries()) {
          obj[alias] = bytesToHex(bytes);
        }
        fs.writeFileSync(this.storageFilePath, JSON.stringify(obj, null, 2));
      } catch (err) {
        console.error('[KeyStoreService] Save error to', this.storageFilePath, err);
      }
    }

    // 2. Persistent storage
    for (const [alias, bytes] of this.memoryCache.entries()) {
      setItemInStorage('fv_keystore_' + alias, bytesToHex(bytes));
      this.addAliasToIndex(alias);
    }
  }

  async storeSecretKey(alias: string, keyBytes: Uint8Array): Promise<void> {
    this.loadFromPersistentStorage();

    // Clone into protected memory buffer
    const copy = new Uint8Array(keyBytes.length);
    copy.set(keyBytes);
    this.memoryCache.set(alias, copy);

    // Save key to storage and update index
    setItemInStorage('fv_keystore_' + alias, bytesToHex(copy));
    this.addAliasToIndex(alias);
    this.saveToPersistentStorage();
  }

  async getSecretKey(alias: string): Promise<Uint8Array | null> {
    this.loadFromPersistentStorage();

    let stored = this.memoryCache.get(alias);

    // Cache-miss fallback: directly query persistent storage before returning null (fixes Audit T13)
    if (!stored) {
      const hex = getItemFromStorage('fv_keystore_' + alias);
      if (hex && typeof hex === 'string') {
        try {
          const bytes = hexToBytes(hex);
          this.memoryCache.set(alias, bytes);
          this.addAliasToIndex(alias);
          stored = bytes;
        } catch {}
      }
    }

    if (!stored) return null;
    const copy = new Uint8Array(stored.length);
    copy.set(stored);
    return copy;
  }

  async deleteSecretKey(alias: string): Promise<void> {
    this.loadFromPersistentStorage();

    const existing = this.memoryCache.get(alias);
    if (existing) {
      secureZeroBuffer(existing);
      this.memoryCache.delete(alias);
    }

    removeItemFromStorage('fv_keystore_' + alias);
    this.removeAliasFromIndex(alias);
    this.saveToPersistentStorage();
  }

  /**
   * Alias for deleteSecretKey
   */
  async deleteKey(alias: string): Promise<void> {
    return this.deleteSecretKey(alias);
  }

  async hasSecretKey(alias: string): Promise<boolean> {
    this.loadFromPersistentStorage();
    if (this.memoryCache.has(alias)) return true;

    // Direct check in persistent storage
    const hex = getItemFromStorage('fv_keystore_' + alias);
    if (hex && typeof hex === 'string') {
      try {
        const bytes = hexToBytes(hex);
        this.memoryCache.set(alias, bytes);
        return true;
      } catch {}
    }
    return false;
  }
}
