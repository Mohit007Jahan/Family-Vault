import { UUID, MessageDeliveryStatus } from '@familyvault/shared-types';
import {
  User,
  Device,
  Family,
  FamilyMembership,
  Conversation,
  Message,
  CalendarEvent,
  Task,
  ShoppingList,
  SharedNote,
  Reminder,
  LocationShare,
  EmergencyEvent,
  VaultItem,
  TimelinePost,
  Album,
  IUserRepository,
  IFamilyRepository,
  IDeviceRepository,
  IConversationRepository,
  IMessageRepository,
  IOrganizerRepository,
  ISafetyRepository,
  IVaultRepository,
  ISecurityAuditRepository,
  IMemoryRepository,
  SecurityAuditEvent,
} from '@familyvault/domain';
import { IDatabaseDriver, PersistentDatabaseDriver } from './DatabaseEngine';

let defaultDriverInstance: PersistentDatabaseDriver | null = null;

export function getDefaultDatabaseDriver(storageDir?: string): PersistentDatabaseDriver {
  if (!defaultDriverInstance || storageDir) {
    defaultDriverInstance = new PersistentDatabaseDriver(storageDir);
  }
  return defaultDriverInstance;
}

function generateSecureAuditId(): string {
  const ts = Date.now();
  let randHex = '';
  const gCrypto = typeof crypto !== 'undefined' ? crypto : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : null);
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    gCrypto.getRandomValues(bytes);
    randHex = Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  } else {
    randHex = ((ts ^ 0xabcdef ^ Math.floor(Math.random() * 0xffffff)) & 0xffffff).toString(16);
  }
  return `audit-${ts}-${randHex}`;
}

export class LocalUserRepository implements IUserRepository {
  private users = new Map<UUID, User>();
  private currentUserId: UUID | null = null;
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrateFromDriver();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrateFromDriver(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }

    try {
      const rows = await this.driver.queryTable<any>('users');
      for (const r of rows) {
        if (r && r.id) {
          try {
            const user = new User({
              id: r.id,
              fullName: r.fullName || r._fullName,
              familyNickname: r.familyNickname || r._familyNickname,
              email: r.email || r._email,
              avatarUri: r.avatarUri || r._avatarUri,
              medicalInfo: r.medicalInfo || r._medicalInfo,
              createdAt: r.createdAt || r._createdAt || Date.now(),
              updatedAt: r.updatedAt || r._updatedAt || Date.now(),
            });
            this.users.set(user.id, user);
          } catch {}
        }
      }
    } catch (err) {
      console.error('[LocalUserRepository] User hydration error:', err);
    }

    try {
      const row = await this.driver.findById<any>('_meta', 'current_user');
      if (row && row.userId) {
        this.currentUserId = row.userId;
      } else if (this.users.size > 0 && !this.currentUserId) {
        // Fallback: the existing single user is the active account
        this.currentUserId = Array.from(this.users.keys())[0]!;
      }
    } catch (err) {
      console.error('[LocalUserRepository] Meta hydration error:', err);
    }
  }

  async findById(id: UUID): Promise<User | null> {
    await this.ready();
    const cached = this.users.get(id);
    if (cached) return cached;
    const r = await this.driver.findById<any>('users', id);
    if (!r) return null;
    const user = new User({
      id: r.id,
      fullName: r.fullName || r._fullName,
      familyNickname: r.familyNickname || r._familyNickname,
      email: r.email || r._email,
      avatarUri: r.avatarUri || r._avatarUri,
      medicalInfo: r.medicalInfo || r._medicalInfo,
      createdAt: r.createdAt || r._createdAt || Date.now(),
      updatedAt: r.updatedAt || r._updatedAt || Date.now(),
    });
    this.users.set(user.id, user);
    return user;
  }

  async getCurrentUser(): Promise<User | null> {
    await this.ready();
    if (!this.currentUserId) {
      const meta = await this.driver.findById<any>('_meta', 'current_user');
      if (meta && meta.userId) {
        this.currentUserId = meta.userId;
      } else if (this.users.size > 0) {
        this.currentUserId = Array.from(this.users.keys())[0]!;
      }
    }
    if (!this.currentUserId) return null;
    return this.findById(this.currentUserId);
  }

  async setCurrentUserId(id: UUID): Promise<void> {
    await this.ready();
    this.currentUserId = id;
    await this.driver.insert('_meta', { id: 'current_user', userId: id });
  }

  async save(user: User): Promise<void> {
    await this.ready();
    this.users.set(user.id, user);
    if (!this.currentUserId) {
      this.currentUserId = user.id;
      await this.driver.insert('_meta', { id: 'current_user', userId: user.id });
    }
    await this.driver.insert('users', {
      id: user.id,
      fullName: user.fullName,
      familyNickname: user.familyNickname,
      email: user.email,
      avatarUri: user.avatarUri,
      medicalInfo: user.medicalInfo,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  }

  async getAllFamilyMembers(): Promise<User[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>('users');
    const result: User[] = [];
    for (const r of rows) {
      try {
        result.push(
          new User({
            id: r.id,
            fullName: r.fullName || r._fullName,
            familyNickname: r.familyNickname || r._familyNickname,
            email: r.email || r._email,
            avatarUri: r.avatarUri || r._avatarUri,
            createdAt: r.createdAt || r._createdAt || Date.now(),
            updatedAt: r.updatedAt || r._updatedAt || Date.now(),
          })
        );
      } catch {}
    }
    return result.length > 0 ? result : Array.from(this.users.values());
  }
}

export class LocalFamilyRepository implements IFamilyRepository {
  private family: Family | null = null;
  private memberships = new Map<UUID, FamilyMembership>();
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }

    try {
      const rows = await this.driver.queryTable<any>('families');
      if (rows.length > 0 && rows[0]) {
        const r = rows[0];
        this.family = new Family({
          id: r.id,
          name: r.name || r._name,
          ownerUserId: r.ownerUserId || r._ownerUserId,
          rootPublicKey: r.rootPublicKey || r._rootPublicKey,
          createdAt: r.createdAt || r._createdAt || Date.now(),
        });
      }
    } catch (err) {
      console.error('[LocalFamilyRepository] Family hydration error:', err);
    }

    try {
      const rows = await this.driver.queryTable<any>('family_memberships');
      for (const r of rows) {
        if (r && r.userId) {
          const m = new FamilyMembership({
            id: r.id,
            familyId: r.familyId,
            userId: r.userId,
            role: r.role,
            joinedAt: r.joinedAt,
            approvedByOwnerSignature: r.approvedByOwnerSignature,
          });
          this.memberships.set(r.userId, m);
        }
      }
    } catch (err) {
      console.error('[LocalFamilyRepository] Memberships hydration error:', err);
    }
  }

  async getFamily(): Promise<Family | null> {
    await this.ready();
    if (this.family) return this.family;
    const rows = await this.driver.queryTable<any>('families');
    if (rows.length > 0 && rows[0]) {
      const r = rows[0];
      this.family = new Family({
        id: r.id,
        name: r.name || r._name,
        ownerUserId: r.ownerUserId || r._ownerUserId,
        rootPublicKey: r.rootPublicKey || r._rootPublicKey,
        createdAt: r.createdAt || r._createdAt || Date.now(),
      });
      return this.family;
    }
    return null;
  }

  async saveFamily(family: Family): Promise<void> {
    await this.ready();
    this.family = family;
    await this.driver.insert('families', {
      id: family.id,
      name: family.name,
      ownerUserId: family.ownerUserId,
      rootPublicKey: family.rootPublicKey,
      createdAt: family.createdAt,
    });
  }

  async getMemberships(): Promise<FamilyMembership[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>('family_memberships');
    if (rows.length > 0) {
      return rows.map(
        r =>
          new FamilyMembership({
            id: r.id,
            familyId: r.familyId,
            userId: r.userId,
            role: r.role,
            joinedAt: r.joinedAt,
            approvedByOwnerSignature: r.approvedByOwnerSignature,
          })
      );
    }
    return Array.from(this.memberships.values());
  }

  async saveMembership(membership: FamilyMembership): Promise<void> {
    await this.ready();
    this.memberships.set(membership.userId, membership);
    await this.driver.insert('family_memberships', {
      id: membership.id,
      familyId: membership.familyId,
      userId: membership.userId,
      role: membership.role,
      joinedAt: membership.joinedAt,
      approvedByOwnerSignature: membership.approvedByOwnerSignature,
    });
  }

  /**
   * Fixes Audit T8: Delete membership by membership.id rather than userId.
   */
  async revokeMembership(userId: UUID): Promise<void> {
    await this.ready();
    const membership = this.memberships.get(userId);
    this.memberships.delete(userId);

    if (membership && membership.id) {
      await this.driver.delete('family_memberships', membership.id);
    } else {
      // Find in database by userId and delete by primary key (id)
      const rows = await this.driver.queryTable<any>(
        'family_memberships',
        m => m && m.userId === userId
      );
      for (const r of rows) {
        if (r && r.id) {
          await this.driver.delete('family_memberships', r.id);
        }
      }
    }
  }
}

export class LocalDeviceRepository implements IDeviceRepository {
  private devices = new Map<UUID, Device>();
  private currentDeviceId: UUID | null = null;
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }

    try {
      const rows = await this.driver.queryTable<any>('devices');
      for (const r of rows) {
        if (r && r.id) {
          try {
            const d = new Device({
              id: r.id,
              userId: r.userId || r._userId,
              deviceName: r.deviceName || r._deviceName,
              platform: r.platform || r._platform,
              identityPublicKey: r.identityPublicKey || r._identityPublicKey,
              signedPrekeyPublicKey: r.signedPrekeyPublicKey || r._signedPrekeyPublicKey,
              signedPrekeySignature: r.signedPrekeySignature || r._signedPrekeySignature,
              trustStatus: r.trustStatus || r._trustStatus,
              enrolledAt: r.enrolledAt || r._enrolledAt || Date.now(),
              lastSeenAt: r.lastSeenAt || r._lastSeenAt || Date.now(),
              revokedAt: r.revokedAt || r._revokedAt,
            });
            this.devices.set(d.id, d);
          } catch {}
        }
      }
    } catch (err) {
      console.error('[LocalDeviceRepository] Device hydration error:', err);
    }

    try {
      const row = await this.driver.findById<any>('_meta', 'current_device');
      if (row && row.deviceId) {
        this.currentDeviceId = row.deviceId;
      } else if (this.devices.size > 0 && !this.currentDeviceId) {
        this.currentDeviceId = Array.from(this.devices.keys())[0]!;
      }
    } catch (err) {
      console.error('[LocalDeviceRepository] Meta hydration error:', err);
    }
  }

  async findById(id: UUID): Promise<Device | null> {
    await this.ready();
    const cached = this.devices.get(id);
    if (cached) return cached;
    const r = await this.driver.findById<any>('devices', id);
    if (!r) return null;
    const d = new Device({
      id: r.id,
      userId: r.userId || r._userId,
      deviceName: r.deviceName || r._deviceName,
      platform: r.platform || r._platform,
      identityPublicKey: r.identityPublicKey || r._identityPublicKey,
      signedPrekeyPublicKey: r.signedPrekeyPublicKey || r._signedPrekeyPublicKey,
      signedPrekeySignature: r.signedPrekeySignature || r._signedPrekeySignature,
      trustStatus: r.trustStatus || r._trustStatus,
      enrolledAt: r.enrolledAt || r._enrolledAt || Date.now(),
      lastSeenAt: r.lastSeenAt || r._lastSeenAt || Date.now(),
      revokedAt: r.revokedAt || r._revokedAt,
    });
    this.devices.set(d.id, d);
    return d;
  }

  async getCurrentDevice(): Promise<Device | null> {
    await this.ready();
    if (!this.currentDeviceId) {
      const meta = await this.driver.findById<any>('_meta', 'current_device');
      if (meta && meta.deviceId) {
        this.currentDeviceId = meta.deviceId;
      } else if (this.devices.size > 0) {
        this.currentDeviceId = Array.from(this.devices.keys())[0]!;
      }
    }
    if (!this.currentDeviceId) return null;
    return this.findById(this.currentDeviceId);
  }

  async setCurrentDeviceId(id: UUID): Promise<void> {
    await this.ready();
    this.currentDeviceId = id;
    await this.driver.insert('_meta', { id: 'current_device', deviceId: id });
  }

  async getDevicesForUser(userId: UUID): Promise<Device[]> {
    await this.ready();
    const all = await this.getAllTrustedDevices();
    return all.filter(d => d.userId === userId);
  }

  async getAllTrustedDevices(): Promise<Device[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>('devices');
    const list: Device[] = [];
    for (const r of rows) {
      try {
        list.push(
          new Device({
            id: r.id,
            userId: r.userId || r._userId,
            deviceName: r.deviceName || r._deviceName,
            platform: r.platform || r._platform,
            identityPublicKey: r.identityPublicKey || r._identityPublicKey,
            signedPrekeyPublicKey: r.signedPrekeyPublicKey || r._signedPrekeyPublicKey,
            signedPrekeySignature: r.signedPrekeySignature || r._signedPrekeySignature,
            trustStatus: r.trustStatus || r._trustStatus,
            enrolledAt: r.enrolledAt || r._enrolledAt || Date.now(),
            lastSeenAt: r.lastSeenAt || r._lastSeenAt || Date.now(),
            revokedAt: r.revokedAt || r._revokedAt,
          })
        );
      } catch {}
    }
    return list.length > 0 ? list : Array.from(this.devices.values());
  }

  async save(device: Device): Promise<void> {
    await this.ready();
    this.devices.set(device.id, device);
    if (!this.currentDeviceId || this.devices.size === 1) {
      this.currentDeviceId = device.id;
      await this.driver.insert('_meta', { id: 'current_device', deviceId: device.id });
    }
    await this.driver.insert('devices', {
      id: device.id,
      userId: device.userId,
      deviceName: device.deviceName,
      platform: device.platform,
      identityPublicKey: device.identityPublicKey,
      signedPrekeyPublicKey: device.signedPrekeyPublicKey,
      signedPrekeySignature: device.signedPrekeySignature,
      trustStatus: device.trustStatus,
      enrolledAt: device.enrolledAt,
      lastSeenAt: device.lastSeenAt,
      revokedAt: device.revokedAt,
    });
  }

  async revokeDevice(deviceId: UUID): Promise<void> {
    await this.ready();
    const device = await this.findById(deviceId);
    if (device) {
      device.revoke();
      await this.save(device);
    }
  }
}

export class LocalConversationRepository implements IConversationRepository {
  private conversations = new Map<UUID, Conversation>();
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }

    try {
      const rows = await this.driver.queryTable<any>('conversations');
      for (const r of rows) {
        if (r && r.id) {
          const c = new Conversation({
            id: r.id,
            type: r.type,
            members: r.members || [],
            title: r.title,
            description: r.description,
            avatarUri: r.avatarUri,
            isPinned: !!r.isPinned,
            isMuted: !!r.isMuted,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
            lastMessageSnippet: r.lastMessageSnippet,
            lastMessageAt: r.lastMessageAt,
          });
          this.conversations.set(c.id, c);
        }
      }
    } catch (err) {
      console.error('[LocalConversationRepository] Hydration error:', err);
    }
  }

  async findById(id: UUID): Promise<Conversation | null> {
    await this.ready();
    const cached = this.conversations.get(id);
    if (cached) return cached;
    const r = await this.driver.findById<any>('conversations', id);
    if (!r) return null;
    const c = new Conversation({
      id: r.id,
      type: r.type,
      members: r.members || [],
      title: r.title,
      description: r.description,
      avatarUri: r.avatarUri,
      isPinned: !!r.isPinned,
      isMuted: !!r.isMuted,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      lastMessageSnippet: r.lastMessageSnippet,
      lastMessageAt: r.lastMessageAt,
    });
    this.conversations.set(c.id, c);
    return c;
  }

  async getAll(): Promise<Conversation[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>('conversations');
    const list: Conversation[] = rows.map(
      r =>
        new Conversation({
          id: r.id,
          type: r.type,
          members: r.members || [],
          title: r.title,
          description: r.description,
          avatarUri: r.avatarUri,
          isPinned: !!r.isPinned,
          isMuted: !!r.isMuted,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          lastMessageSnippet: r.lastMessageSnippet,
          lastMessageAt: r.lastMessageAt,
        })
    );
    list.sort((a, b) => (b.lastMessageAt || b.createdAt) - (a.lastMessageAt || a.createdAt));
    return list;
  }

  async save(conversation: Conversation): Promise<void> {
    await this.ready();
    this.conversations.set(conversation.id, conversation);
    await this.driver.insert('conversations', {
      id: conversation.id,
      type: conversation.type,
      members: conversation.members,
      title: conversation.title,
      description: conversation.description,
      avatarUri: conversation.avatarUri,
      isPinned: conversation.isPinned ? 1 : 0,
      isMuted: conversation.isMuted ? 1 : 0,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      lastMessageSnippet: conversation.lastMessageSnippet,
      lastMessageAt: conversation.lastMessageAt,
    });
  }

  async delete(id: UUID): Promise<void> {
    await this.ready();
    this.conversations.delete(id);
    await this.driver.delete('conversations', id);
  }
}

export class LocalMessageRepository implements IMessageRepository {
  private messages = new Map<UUID, Message>();
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }
  }

  private mapRowToMessage(r: any): Message {
    return new Message({
      id: r.id,
      conversationId: r.conversationId,
      senderUserId: r.senderUserId,
      senderDeviceId: r.senderDeviceId,
      type: r.type,
      content: r.content,
      replyToMessageId: r.replyToMessageId,
      replyToAuthorName: r.replyToAuthorName,
      replyToSnippet: r.replyToSnippet,
      attachments: r.attachments || [],
      poll: r.poll,
      reactions: r.reactions || [],
      deliveryStatus: r.deliveryStatus,
      isStarred: !!r.isStarred,
      isPinned: !!r.isPinned,
      isDeletedLocally: !!r.isDeletedLocally,
      deleteForEveryoneRequested: !!r.deleteForEveryoneRequested,
      scheduledForEpoch: r.scheduledForEpoch,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    });
  }

  async findById(id: UUID): Promise<Message | null> {
    await this.ready();
    const cached = this.messages.get(id);
    if (cached) return cached;
    const r = await this.driver.findById<any>('messages', id);
    if (!r) return null;
    const msg = this.mapRowToMessage(r);
    this.messages.set(msg.id, msg);
    return msg;
  }

  async getByConversation(conversationId: UUID, limit = 50, beforeEpoch?: number): Promise<Message[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'messages',
      m => m && m.conversationId === conversationId && !m.isDeletedLocally && (!beforeEpoch || m.createdAt < beforeEpoch),
      (a, b) => b.createdAt - a.createdAt,
      limit
    );
    return rows.map(r => this.mapRowToMessage(r));
  }

  async save(message: Message): Promise<void> {
    await this.ready();
    this.messages.set(message.id, message);
    await this.driver.insert('messages', {
      id: message.id,
      conversationId: message.conversationId,
      senderUserId: message.senderUserId,
      senderDeviceId: message.senderDeviceId,
      type: message.type,
      content: message.content,
      replyToMessageId: message.replyToMessageId,
      replyToAuthorName: message.replyToAuthorName,
      replyToSnippet: message.replyToSnippet,
      deliveryStatus: message.deliveryStatus,
      isStarred: message.isStarred ? 1 : 0,
      isPinned: message.isPinned ? 1 : 0,
      isDeletedLocally: message.isDeletedLocally ? 1 : 0,
      deleteForEveryoneRequested: message.deleteForEveryoneRequested ? 1 : 0,
      scheduledForEpoch: message.scheduledForEpoch,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      reactions: message.reactions,
      attachments: message.attachments,
      poll: message.poll,
    });
  }

  async delete(id: UUID): Promise<void> {
    await this.ready();
    const msg = await this.findById(id);
    if (msg) {
      msg.deleteLocally();
      await this.save(msg);
    }
  }

  async search(query: string, conversationId?: UUID): Promise<Message[]> {
    await this.ready();
    const q = query.toLowerCase();
    const rows = await this.driver.queryTable<any>(
      'messages',
      m =>
        m &&
        (!conversationId || m.conversationId === conversationId) &&
        !m.isDeletedLocally &&
        (m.content || '').toLowerCase().includes(q)
    );
    return rows.map(r => this.mapRowToMessage(r));
  }

  async getPendingOutboxMessages(): Promise<Message[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'messages',
      m =>
        m &&
        (m.deliveryStatus === MessageDeliveryStatus.QUEUED ||
          m.deliveryStatus === MessageDeliveryStatus.SENDING)
    );
    return rows.map(r => this.mapRowToMessage(r));
  }
}

export class LocalOrganizerRepository implements IOrganizerRepository {
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }
  }

  async getCalendarEvents(): Promise<CalendarEvent[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'calendar_events',
      undefined,
      (a, b) => a.startTimeEpoch - b.startTimeEpoch
    );
    return rows.map(r => new CalendarEvent(r));
  }
  async saveCalendarEvent(event: CalendarEvent): Promise<void> {
    await this.ready();
    await this.driver.insert('calendar_events', {
      id: event.id,
      title: event.title,
      description: event.props.description,
      type: event.type,
      startTimeEpoch: event.startTimeEpoch,
      endTimeEpoch: event.endTimeEpoch,
      isAllDay: event.props.isAllDay ? 1 : 0,
      recurrenceRule: event.props.recurrenceRule,
      reminderMinutesBefore: event.props.reminderMinutesBefore,
      creatorUserId: event.props.creatorUserId,
      createdAt: event.props.createdAt,
      updatedAt: event.updatedAt,
    });
  }
  async deleteCalendarEvent(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('calendar_events', id);
  }

  async getTasks(): Promise<Task[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'tasks',
      undefined,
      (a, b) => (a.dueDateEpoch || 0) - (b.dueDateEpoch || 0)
    );
    return rows.map(r => new Task(r));
  }
  async saveTask(task: Task): Promise<void> {
    await this.ready();
    await this.driver.insert('tasks', {
      id: task.id,
      title: task.title,
      description: task.props.description,
      dueDateEpoch: task.dueDateEpoch,
      isCompleted: task.isCompleted ? 1 : 0,
      completedAt: task.props.completedAt,
      completedByUserId: task.props.completedByUserId,
      assignedToUserId: task.props.assignedToUserId,
      creatorUserId: task.props.creatorUserId,
      createdAt: task.props.createdAt,
      updatedAt: task.updatedAt,
    });
  }
  async deleteTask(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('tasks', id);
  }

  async getShoppingLists(): Promise<ShoppingList[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>('shopping_lists');
    return rows.map(r => new ShoppingList(r));
  }
  async saveShoppingList(list: ShoppingList): Promise<void> {
    await this.ready();
    await this.driver.insert('shopping_lists', {
      id: list.id,
      title: list.title,
      items: [...list.items],
      creatorUserId: list.props.creatorUserId,
      createdAt: list.props.createdAt,
      updatedAt: list.props.updatedAt,
    });
  }
  async deleteShoppingList(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('shopping_lists', id);
  }

  async getNotes(): Promise<SharedNote[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'shared_notes',
      undefined,
      (a, b) => b.updatedAt - a.updatedAt
    );
    return rows.map(r => new SharedNote(r));
  }
  async saveNote(note: SharedNote): Promise<void> {
    await this.ready();
    await this.driver.insert('shared_notes', {
      id: note.id,
      title: note.title,
      body: note.body,
      tags: note.props.tags,
      creatorUserId: note.props.creatorUserId,
      lastEditedByUserId: note.props.lastEditedByUserId,
      createdAt: note.props.createdAt,
      updatedAt: note.updatedAt,
    });
  }
  async deleteNote(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('shared_notes', id);
  }

  async getReminders(): Promise<Reminder[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'reminders',
      undefined,
      (a, b) => a.targetEpoch - b.targetEpoch
    );
    return rows.map(r => new Reminder(r));
  }
  async saveReminder(reminder: Reminder): Promise<void> {
    await this.ready();
    await this.driver.insert('reminders', {
      id: reminder.id,
      title: reminder.title,
      targetEpoch: reminder.targetEpoch,
      isTriggered: reminder.isTriggered ? 1 : 0,
      creatorUserId: reminder.props.creatorUserId,
      createdAt: reminder.props.createdAt,
    });
  }
  async deleteReminder(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('reminders', id);
  }
}

export class LocalSafetyRepository implements ISafetyRepository {
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }
  }

  async getActiveLocationShares(): Promise<LocationShare[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>('location_shares', s => s && !!s.isActive);
    return rows.map(r => new LocationShare(r));
  }
  async saveLocationShare(share: LocationShare): Promise<void> {
    await this.ready();
    await this.driver.insert('location_shares', {
      id: share.id,
      senderUserId: share.senderUserId,
      senderDeviceId: share.props.senderDeviceId,
      recipientUserIds: share.props.recipientUserIds,
      duration: share.duration,
      startedAtEpoch: share.props.startedAtEpoch,
      expiresAtEpoch: share.props.expiresAtEpoch,
      latestCoordinate: share.props.latestCoordinate,
      batteryPercentage: share.props.batteryPercentage,
      isActive: share.props.isActive ? 1 : 0,
      revokedAtEpoch: share.props.revokedAtEpoch,
    });
  }
  async stopLocationShare(id: UUID): Promise<void> {
    await this.ready();
    const row = await this.driver.findById<any>('location_shares', id);
    if (row) {
      const share = new LocationShare(row);
      share.stop();
      await this.saveLocationShare(share);
    }
  }

  async getEmergencyEvents(): Promise<EmergencyEvent[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'emergency_events',
      undefined,
      (a, b) => b.triggeredAtEpoch - a.triggeredAtEpoch
    );
    return rows.map(r => new EmergencyEvent(r));
  }
  async saveEmergencyEvent(event: EmergencyEvent): Promise<void> {
    await this.ready();
    await this.driver.insert('emergency_events', {
      id: event.id,
      senderUserId: event.senderUserId,
      senderDeviceId: event.senderDeviceId,
      triggeredAtEpoch: event.triggeredAtEpoch,
      coordinate: event.props.coordinate,
      batteryPercentage: event.batteryPercentage,
      recipientUserIds: event.props.recipientUserIds,
      isResolved: event.isResolved ? 1 : 0,
      resolvedAtEpoch: event.props.resolvedAtEpoch,
    });
  }
}

export class LocalVaultRepository implements IVaultRepository {
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }
  }

  async getItems(isPersonalOnly: boolean): Promise<VaultItem[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'vault_items',
      i => i && !!i.isPersonalOnly === isPersonalOnly
    );
    return rows.map(r => new VaultItem({
      ...r,
      isPersonalOnly: !!r.isPersonalOnly,
      folderId: r.folderId || undefined,
      accessScope: r.accessScope || 'ALL',
    }));
  }
  async getItemById(id: UUID): Promise<VaultItem | null> {
    await this.ready();
    const r = await this.driver.findById<any>('vault_items', id);
    return r ? new VaultItem({
      ...r,
      isPersonalOnly: !!r.isPersonalOnly,
      folderId: r.folderId || undefined,
      accessScope: r.accessScope || 'ALL',
    }) : null;
  }
  async saveItem(item: VaultItem): Promise<void> {
    await this.ready();
    await this.driver.insert('vault_items', {
      id: item.id,
      ownerUserId: item.ownerUserId,
      title: item.title,
      category: item.category,
      fileName: item.fileName,
      mimeType: item.mimeType,
      fileSizeBytes: item.fileSizeBytes,
      encryptedBlobUri: item.encryptedBlobUri,
      encryptedData: item.encryptedData,
      contentHash: item.contentHash,
      isPersonalOnly: !!item.isPersonalOnly,
      createdAt: item.props.createdAt,
      updatedAt: item.props.updatedAt,
      folderId: item.folderId || null,
      accessScope: item.accessScope || 'ALL',
    });
  }
  async deleteItem(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('vault_items', id);
  }
}

export class LocalSecurityAuditRepository implements ISecurityAuditRepository {
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }
  }

  async recordEvent(event: Omit<SecurityAuditEvent, 'id'>): Promise<void> {
    await this.ready();
    const id = generateSecureAuditId();
    await this.driver.insert('security_audit_events', {
      id,
      ...event,
    });
  }

  async getRecentEvents(limit = 50): Promise<SecurityAuditEvent[]> {
    await this.ready();
    const rows = await this.driver.queryTable<SecurityAuditEvent>(
      'security_audit_events',
      undefined,
      (a, b) => b.occurredAtEpoch - a.occurredAtEpoch,
      limit
    );
    return rows;
  }
}

export class LocalMemoryRepository implements IMemoryRepository {
  private readonly driver: IDatabaseDriver;
  private readonly readyPromise: Promise<void>;

  constructor(driverOrDir?: IDatabaseDriver | string) {
    if (typeof driverOrDir === 'string') {
      this.driver = getDefaultDatabaseDriver(driverOrDir);
    } else if (driverOrDir) {
      this.driver = driverOrDir;
    } else {
      this.driver = getDefaultDatabaseDriver();
    }
    this.readyPromise = this.hydrate();
  }

  async ready(): Promise<void> {
    await this.readyPromise;
  }

  get isReady(): Promise<void> {
    return this.readyPromise;
  }

  private async hydrate(): Promise<void> {
    if (typeof this.driver.ready === 'function') {
      await this.driver.ready();
    } else if (typeof this.driver.load === 'function') {
      await this.driver.load();
    }
  }

  async getTimelinePosts(): Promise<TimelinePost[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'timeline_posts',
      undefined,
      (a, b) => b.createdAt - a.createdAt
    );
    return rows.map(
      r =>
        new TimelinePost({
          id: r.id,
          authorUserId: r.authorUserId,
          caption: r.caption,
          mediaUris: r.mediaUris || [],
          albumId: r.albumId,
          reactionCounts: r.reactionCounts || {},
          commentCount: r.commentCount || (r.comments?.length || 0),
          comments: r.comments || [],
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        })
    );
  }

  async saveTimelinePost(post: TimelinePost): Promise<void> {
    await this.ready();
    await this.driver.insert('timeline_posts', {
      id: post.id,
      authorUserId: post.authorUserId,
      caption: post.caption,
      mediaUris: [...post.mediaUris],
      albumId: post.albumId,
      reactionCounts: { ...post.reactionCounts },
      commentCount: post.commentCount,
      comments: [...post.comments],
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    });
  }

  async deleteTimelinePost(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('timeline_posts', id);
  }

  async getAlbums(): Promise<Album[]> {
    await this.ready();
    const rows = await this.driver.queryTable<any>(
      'albums',
      undefined,
      (a, b) => b.createdAt - a.createdAt
    );
    return rows.map(
      r =>
        new Album({
          id: r.id,
          title: r.title,
          description: r.description,
          coverMediaUri: r.coverMediaUri,
          mediaCount: r.mediaCount || 0,
          creatorUserId: r.creatorUserId,
          createdAt: r.createdAt,
        })
    );
  }

  async saveAlbum(album: Album): Promise<void> {
    await this.ready();
    await this.driver.insert('albums', {
      id: album.id,
      title: album.title,
      description: album.description,
      coverMediaUri: album.coverMediaUri,
      mediaCount: album.mediaCount,
      creatorUserId: album.creatorUserId,
      createdAt: album.createdAt,
    });
  }

  async deleteAlbum(id: UUID): Promise<void> {
    await this.ready();
    await this.driver.delete('albums', id);
  }
}
