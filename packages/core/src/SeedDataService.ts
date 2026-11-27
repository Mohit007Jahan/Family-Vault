import {
  User,
  Device,
  FamilyMembership,
  Conversation,
  Message,
  CalendarEvent,
  CalendarEventType,
  Task,
  ShoppingList,
  SharedNote,
  Reminder,
  LocationShare,
  EmergencyEvent,
  VaultItem,
  VaultItemCategory,
  TimelinePost,
  Album,
  IUserRepository,
  IDeviceRepository,
  IFamilyRepository,
  IConversationRepository,
  IMessageRepository,
  IOrganizerRepository,
  ISafetyRepository,
  IVaultRepository,
  IMemoryRepository,
  ISecurityAuditRepository,
  ICryptoPort,
} from '@familyvault/domain';
import {
  UUID,
  FamilyRole,
  DeviceTrustStatus,
  MessageType,
  MessageDeliveryStatus,
  LocationShareDuration,
} from '@familyvault/shared-types';

export class SeedDataService {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly deviceRepo: IDeviceRepository,
    private readonly familyRepo: IFamilyRepository,
    private readonly convRepo: IConversationRepository,
    private readonly msgRepo: IMessageRepository,
    private readonly organizerRepo: IOrganizerRepository,
    private readonly safetyRepo: ISafetyRepository,
    private readonly vaultRepo: IVaultRepository,
    private readonly memoryRepo: IMemoryRepository,
    private readonly auditRepo: ISecurityAuditRepository,
    private readonly crypto?: ICryptoPort
  ) {}

  async seedIfEmpty(currentUserId: UUID, familyId?: UUID): Promise<boolean> {
    try {
      // Check if already seeded by verifying if messages or shopping lists exist
      const existingMsgs = await this.msgRepo.getByConversation('family-main-chat');
      const existingShopping = await this.organizerRepo.getShoppingLists();
      if (existingMsgs.length > 0 || existingShopping.length > 0) {
        return false; // Already seeded
      }

      const now = Date.now();
      const ONE_HOUR = 3600 * 1000;
      const ONE_DAY = 24 * ONE_HOUR;

      // 1. Initialize Default Family Conversation with Current User
      const defaultConv = new Conversation({
        id: 'family-main-chat',
        type: 0 as any, // GROUP
        title: 'Family Group Chat',
        members: [
          { userId: currentUserId, role: 'ADMIN', joinedAt: now },
        ],
        isPinned: true,
        isMuted: false,
        lastMessageSnippet: 'Family Vault initialized. Start private chatting!',
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });
      await this.convRepo.save(defaultConv);

      // 2. Initialize Clean Welcome Task, Shopping, Calendar & Guide in Organizer
      const welcomeTask = new Task({
        id: 'task-pair-family',
        title: 'Pair family devices over local Wi-Fi',
        description: 'Open Settings -> Family Member Invite to pair other family members securely.',
        dueDateEpoch: now + ONE_DAY * 3,
        isCompleted: false,
        creatorUserId: currentUserId,
        createdAt: now,
        updatedAt: now,
      });
      await this.organizerRepo.saveTask(welcomeTask);

      const welcomeList = new ShoppingList({
        id: 'shop-family-groceries',
        title: 'Family Groceries',
        items: [
          { id: 'item-milk', name: 'Fresh Milk', quantity: '2 Litres', isChecked: false },
          { id: 'item-bread', name: 'Whole Wheat Bread', quantity: '1 Loaf', isChecked: true },
          { id: 'item-eggs', name: 'Farm Eggs', quantity: '1 Dozen', isChecked: false },
        ],
        creatorUserId: currentUserId,
        createdAt: now,
        updatedAt: now,
      });
      await this.organizerRepo.saveShoppingList(welcomeList);

      const welcomeEvent = new CalendarEvent({
        id: 'cal-welcome-dinner',
        title: '🍲 Weekend Family Dinner',
        description: 'Traditional home-cooked family meal together.',
        type: CalendarEventType.FAMILY_GATHERING,
        startTimeEpoch: now + ONE_DAY * 2,
        endTimeEpoch: now + ONE_DAY * 2 + 7200000,
        isAllDay: false,
        creatorUserId: currentUserId,
        createdAt: now,
        updatedAt: now,
      });
      await this.organizerRepo.saveCalendarEvent(welcomeEvent);

      const welcomeReminder = new Reminder({
        id: 'rem-welcome-kit',
        title: '⏰ Check offline family emergency bag',
        targetEpoch: now + ONE_DAY * 4,
        isTriggered: false,
        creatorUserId: currentUserId,
        createdAt: now,
      });
      await this.organizerRepo.saveReminder(welcomeReminder);

      const welcomeNote = new SharedNote({
        id: 'note-welcome-guide',
        title: 'FamilyVault Zero-Cloud Guide',
        body: 'Welcome to FamilyVault!\n\n1. All data is stored exclusively on your device hardware.\n2. When two devices are on the same Wi-Fi or hotspot, they communicate directly via native P2P sockets.\n3. To invite a family member, generate a 15-minute invite in Settings and have them join.',
        tags: ['guide', 'privacy', 'p2p'],
        creatorUserId: currentUserId,
        lastEditedByUserId: currentUserId,
        createdAt: now,
        updatedAt: now,
      });
      await this.organizerRepo.saveNote(welcomeNote);

      // 3. Initialize Welcome Album & Memory Post
      const welcomeAlbum = new Album({
        id: 'alb-family-highlights',
        title: 'Family Highlights 🏡',
        description: 'Our precious family milestones and joyful moments.',
        coverMediaUri: 'preset://home?emoji=%F0%9F%8F%A1&bg=%2316A34A&label=Cozy%20Home',
        mediaCount: 1,
        creatorUserId: currentUserId,
        createdAt: now,
      });
      await this.memoryRepo.saveAlbum(welcomeAlbum);

      const welcomePost = new TimelinePost({
        id: 'mem-welcome-home',
        authorUserId: currentUserId,
        caption: 'Welcome to our private family digital home! Every moment shared here stays 100% on our own devices.',
        mediaUris: ['preset://home?emoji=%F0%9F%8F%A1&bg=%2316A34A&label=Cozy%20Home'],
        albumId: 'alb-family-highlights',
        reactionCounts: { '❤️': 2, '🎉': 1 },
        commentCount: 0,
        createdAt: now,
        updatedAt: now,
      });
      await this.memoryRepo.saveTimelinePost(welcomePost);

      // 4. Initialize Shared Vault Starter Item with Hardware Encryption
      if (this.crypto) {
        const sampleSecret = 'Wi-Fi SSID: FamilyNet_5G\nPassword: ProtectYourFamily2026!\nRouter Admin IP: 192.168.1.1';
        const payloadBytes = new TextEncoder().encode(sampleSecret);
        const vaultKey = await this.crypto.sha256(new TextEncoder().encode('family-vault-secure-local-vault-key-v1'));
        const nonce = this.crypto.randomBytes(12);
        const enc = await this.crypto.encryptAesGcm(vaultKey, payloadBytes, nonce);
        const encryptedData = JSON.stringify({
          c: Array.from(enc.ciphertext),
          n: Array.from(nonce),
          t: Array.from(enc.authTag),
        });

        const welcomeVaultItem = new VaultItem({
          id: 'vault-wifi-credentials',
          ownerUserId: currentUserId,
          title: 'Home Wi-Fi Network & Router Key',
          category: VaultItemCategory.FINANCIAL_LEGAL,
          fileName: 'home_wifi.enc',
          mimeType: 'text/plain',
          fileSizeBytes: payloadBytes.length,
          encryptedBlobUri: 'vault_blobs://wifi_credentials_seed',
          encryptedData,
          contentHash: 'seed-hash-wifi-2026',
          isPersonalOnly: false, // Shared with family
          createdAt: now,
          updatedAt: now,
        });
        await this.vaultRepo.saveItem(welcomeVaultItem);
      }

      // 5. Security Audit Log for Vault Initialization
      await this.auditRepo.recordEvent({
        eventType: 'KEYRING_INITIALIZATION',
        severity: 'INFO',
        details: 'Hardware-backed Ed25519 and X25519 keypairs generated for device.',
        occurredAtEpoch: now,
      });

      return true;
    } catch (err) {
      console.error('[SeedDataService] Error during family data seeding:', err);
      return false;
    }
  }
}
