import {
  LocalUserRepository,
  LocalFamilyRepository,
  LocalDeviceRepository,
  LocalConversationRepository,
  LocalMessageRepository,
  LocalOrganizerRepository,
  LocalSafetyRepository,
  LocalVaultRepository,
  LocalSecurityAuditRepository,
  LocalMemoryRepository,
  getDefaultDatabaseDriver,
} from '@familyvault/storage';
import { CryptoService, KeyStoreService } from '@familyvault/crypto';
import { TransportManager } from '@familyvault/transport';
import { SyncEngine } from '@familyvault/sync';

import { AuthService } from './AuthService';
import { InviteService } from './InviteService';
import { ChatService } from './ChatService';
import { OrganizerService } from './OrganizerService';
import { SafetyService } from './SafetyService';
import { VaultService } from './VaultService';
import { SecurityCenterService } from './SecurityCenterService';
import { ThemeService } from './ThemeService';
import { LocalizationService } from './LocalizationService';
import { MemoriesService } from './MemoriesService';
import { SeedDataService } from './SeedDataService';
import { CallService } from './CallService';
import { ColdBackupService } from './ColdBackupService';

export class ServiceContainer {
  // Infrastructure & Ports
  readonly crypto: CryptoService;
  readonly keyStore: KeyStoreService;
  readonly transport: TransportManager;
  readonly sync: SyncEngine;

  // Repositories
  readonly userRepo: LocalUserRepository;
  readonly familyRepo: LocalFamilyRepository;
  readonly deviceRepo: LocalDeviceRepository;
  readonly convRepo: LocalConversationRepository;
  readonly msgRepo: LocalMessageRepository;
  readonly organizerRepo: LocalOrganizerRepository;
  readonly safetyRepo: LocalSafetyRepository;
  readonly vaultRepo: LocalVaultRepository;
  readonly auditRepo: LocalSecurityAuditRepository;
  readonly memoryRepo: LocalMemoryRepository;

  // Application Services
  readonly auth: AuthService;
  readonly invite: InviteService;
  readonly chat: ChatService;
  readonly organizer: OrganizerService;
  readonly safety: SafetyService;
  readonly vault: VaultService;
  readonly securityCenter: SecurityCenterService;
  readonly memories: MemoriesService;
  readonly theme: ThemeService;
  readonly localization: LocalizationService;
  readonly seed: SeedDataService;
  readonly call: CallService;
  readonly coldBackup: ColdBackupService;

  private initPromise: Promise<this> | null = null;
  private isInitialized = false;

  constructor(storageDirOrDriver?: any) {
    // 1. Initialize Crypto & Keyring
    this.crypto = new CryptoService();
    this.keyStore = new KeyStoreService();

    // 2. Initialize Transport & Sync
    this.transport = new TransportManager();
    this.sync = new SyncEngine(this.transport, this.crypto);

    // 3. Initialize Storage Repositories
    this.userRepo = new LocalUserRepository(storageDirOrDriver);
    this.familyRepo = new LocalFamilyRepository(storageDirOrDriver);
    this.deviceRepo = new LocalDeviceRepository(storageDirOrDriver);
    this.convRepo = new LocalConversationRepository(storageDirOrDriver);
    this.msgRepo = new LocalMessageRepository(storageDirOrDriver);
    this.organizerRepo = new LocalOrganizerRepository(storageDirOrDriver);
    this.safetyRepo = new LocalSafetyRepository(storageDirOrDriver);
    this.vaultRepo = new LocalVaultRepository(storageDirOrDriver);
    this.auditRepo = new LocalSecurityAuditRepository(storageDirOrDriver);
    this.memoryRepo = new LocalMemoryRepository(storageDirOrDriver);

    // 4. Initialize Core Application Services
    this.seed = new SeedDataService(
      this.userRepo,
      this.deviceRepo,
      this.familyRepo,
      this.convRepo,
      this.msgRepo,
      this.organizerRepo,
      this.safetyRepo,
      this.vaultRepo,
      this.memoryRepo,
      this.auditRepo,
      this.crypto
    );

    this.auth = new AuthService(
      this.userRepo,
      this.deviceRepo,
      this.familyRepo,
      this.crypto,
      this.keyStore,
      this.seed
    );

    this.invite = new InviteService(
      this.familyRepo,
      this.deviceRepo,
      this.crypto,
      this.keyStore,
      undefined,
      (familyId: string, familyName: string, nonce: string) => {
        if (typeof (this.transport as any).setBeaconMetadata === 'function') {
          (this.transport as any).setBeaconMetadata(familyId, familyName, nonce);
        }
      },
      (nonce: string, payload: any) => {
        if (typeof (this.transport as any).publishInviteToRelay === 'function') {
          (this.transport as any).publishInviteToRelay(nonce, payload);
        }
      },
      () => {
        return (this.transport as any).getRelayStatus?.().url || '';
      }
    );

    this.auth.setInviteService(this.invite);
    this.auth.setTransport(this.transport);

    this.chat = new ChatService(
      this.convRepo,
      this.msgRepo,
      this.deviceRepo,
      this.userRepo,
      this.transport,
      this.crypto,
      this.familyRepo
    );

    this.organizer = new OrganizerService(
      this.organizerRepo,
      this.userRepo,
      this.transport,
      this.crypto,
      this.deviceRepo
    );

    const defaultLocationProvider = {
      async getCurrentPosition() {
        try {
          const g = typeof globalThis !== 'undefined' ? (globalThis as any) : {};
          if (g.NativeModules?.NativeStorageModule?.getCurrentLocation) {
            const loc = await g.NativeModules.NativeStorageModule.getCurrentLocation();
            if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
              return {
                latitude: loc.latitude,
                longitude: loc.longitude,
                accuracyMeters: loc.accuracy || 20,
              };
            }
          }
          const geo = g.navigator?.geolocation;
          if (geo && typeof geo.getCurrentPosition === 'function') {
            return new Promise<{ latitude: number; longitude: number; accuracyMeters: number }>(resolve => {
              geo.getCurrentPosition(
                (pos: any) => {
                  resolve({
                    latitude: pos.coords.latitude,
                    longitude: pos.coords.longitude,
                    accuracyMeters: pos.coords.accuracy || 10,
                  });
                },
                () => {
                  resolve({ latitude: 23.8103, longitude: 90.4125, accuracyMeters: 50 });
                },
                { timeout: 3000, maximumAge: 30000 }
              );
            });
          }
        } catch {}
        return { latitude: 23.8103, longitude: 90.4125, accuracyMeters: 50 };
      },
      async getBatteryLevel() {
        return 85;
      },
    };

    this.safety = new SafetyService(
      this.safetyRepo,
      this.userRepo,
      this.deviceRepo,
      this.transport,
      this.crypto,
      this.msgRepo,
      defaultLocationProvider,
      this.familyRepo
    );

    this.vault = new VaultService(
      this.vaultRepo,
      this.userRepo,
      this.crypto,
      this.keyStore,
      this.deviceRepo,
      undefined,
      this.transport,
      this.familyRepo
    );

    this.securityCenter = new SecurityCenterService(
      this.deviceRepo,
      this.auditRepo
    );

    this.memories = new MemoriesService(
      this.memoryRepo,
      this.userRepo
    );

    this.theme = new ThemeService();
    this.localization = new LocalizationService();
    this.call = new CallService(
      this.transport,
      this.crypto,
      this.deviceRepo,
      this.userRepo,
      this.familyRepo
    );

    this.coldBackup = new ColdBackupService(
      this.crypto,
      getDefaultDatabaseDriver(storageDirOrDriver)
    );

    // Wire SyncEngine to all application services
    this.wireSyncEngine();
  }

  /**
   * Connects SyncEngine and transport to application services
   */
  private wireSyncEngine(): void {
    const services = [
      this.chat,
      this.organizer,
      this.vault,
      this.memories,
      this.securityCenter,
      this.auth,
      this.safety,
    ];

    for (const s of services) {
      if (!s) continue;
      if (typeof (s as any).setSyncEngine === 'function') {
        try {
          (s as any).setSyncEngine(this.sync);
        } catch {}
      } else {
        (s as any).sync = this.sync;
      }

      if (
        typeof (s as any).setTransport === 'function' &&
        s !== this.auth &&
        s !== this.chat &&
        s !== this.safety
      ) {
        try {
          (s as any).setTransport(this.transport);
        } catch {}
      }
    }
  }

  /**
   * Asynchronously initializes and awaits readiness across all underlying database repositories
   * and storage drivers. Guarantees that getCurrentUser() and data queries never encounter
   * unhydrated empty stores.
   */
  async init(): Promise<this> {
    if (this.isInitialized) return this;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      // 1. Await database driver readiness if available
      try {
        const defaultDriver = (this.userRepo as any).driver;
        if (defaultDriver && typeof defaultDriver.ready === 'function') {
          await defaultDriver.ready();
        } else if (defaultDriver && typeof defaultDriver.load === 'function') {
          await defaultDriver.load();
        }
      } catch (err) {
        console.warn('[ServiceContainer] Database driver ready warning:', err);
      }

      // 2. Await all repositories hydration
      await Promise.all([
        this.userRepo.ready(),
        this.familyRepo.ready(),
        this.deviceRepo.ready(),
        this.convRepo.ready(),
        this.msgRepo.ready(),
        this.organizerRepo.ready(),
        this.safetyRepo.ready(),
        this.vaultRepo.ready(),
        this.auditRepo.ready(),
        this.memoryRepo.ready(),
      ]);

      // 3. Ensure SyncEngine is wired
      this.wireSyncEngine();

      this.isInitialized = true;
      return this;
    })();

    return this.initPromise;
  }

  /**
   * Export all database tables to an encrypted JSON backup payload
   */
  exportBackupData(): string {
    return getDefaultDatabaseDriver().exportBackupData();
  }

  /**
   * Import database tables from a JSON backup payload and re-hydrate all repositories
   */
  async importBackupData(jsonString: string): Promise<boolean> {
    const success = getDefaultDatabaseDriver().importBackupData(jsonString);
    if (success) {
      this.isInitialized = false;
      this.initPromise = null;
      await this.init();
    }
    return success;
  }

  /**
   * Cleanly disposes network listeners, transports, and timers
   */
  dispose(): void {
    try {
      this.chat.dispose();
      this.call.dispose();
      this.organizer.dispose();
      this.transport.dispose();
      this.transport.stopDiscovery().catch(() => {});
    } catch {}
  }
}

let defaultContainerInstance: ServiceContainer | null = null;

export function getServiceContainer(): ServiceContainer {
  if (!defaultContainerInstance) {
    defaultContainerInstance = new ServiceContainer();
  }
  return defaultContainerInstance;
}

/**
 * Convenience helper to initialize a ServiceContainer instance, ensuring all repositories
 * are fully hydrated before use.
 */
export async function init(container?: ServiceContainer): Promise<ServiceContainer> {
  const target = container || getServiceContainer();
  return target.init();
}
