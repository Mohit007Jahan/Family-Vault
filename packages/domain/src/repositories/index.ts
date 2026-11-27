import { UUID } from '@familyvault/shared-types';
import { User } from '../entities/User';
import { Device } from '../entities/Device';
import { Family, FamilyMembership } from '../entities/Family';
import { Conversation } from '../entities/Conversation';
import { Message } from '../entities/Message';
import { CalendarEvent, Task, ShoppingList, SharedNote, Reminder } from '../entities/Organizer';
import { LocationShare, EmergencyEvent } from '../entities/Safety';
import { VaultItem, TimelinePost, Album } from '../entities/Memory';

export interface IUserRepository {
  findById(id: UUID): Promise<User | null>;
  getCurrentUser(): Promise<User | null>;
  save(user: User): Promise<void>;
  getAllFamilyMembers(): Promise<User[]>;
}

export interface IFamilyRepository {
  getFamily(): Promise<Family | null>;
  saveFamily(family: Family): Promise<void>;
  getMemberships(): Promise<FamilyMembership[]>;
  saveMembership(membership: FamilyMembership): Promise<void>;
  revokeMembership(userId: UUID): Promise<void>;
}

export interface IDeviceRepository {
  findById(id: UUID): Promise<Device | null>;
  getCurrentDevice(): Promise<Device | null>;
  getDevicesForUser(userId: UUID): Promise<Device[]>;
  getAllTrustedDevices(): Promise<Device[]>;
  save(device: Device): Promise<void>;
  revokeDevice(deviceId: UUID): Promise<void>;
}

export interface IConversationRepository {
  findById(id: UUID): Promise<Conversation | null>;
  getAll(): Promise<Conversation[]>;
  save(conversation: Conversation): Promise<void>;
  delete(id: UUID): Promise<void>;
}

export interface IMessageRepository {
  findById(id: UUID): Promise<Message | null>;
  getByConversation(conversationId: UUID, limit?: number, beforeEpoch?: number): Promise<Message[]>;
  save(message: Message): Promise<void>;
  delete(id: UUID): Promise<void>;
  search(query: string, conversationId?: UUID): Promise<Message[]>;
  getPendingOutboxMessages(): Promise<Message[]>;
}

export interface IOrganizerRepository {
  getCalendarEvents(): Promise<CalendarEvent[]>;
  saveCalendarEvent(event: CalendarEvent): Promise<void>;
  deleteCalendarEvent(id: UUID): Promise<void>;

  getTasks(): Promise<Task[]>;
  saveTask(task: Task): Promise<void>;
  deleteTask(id: UUID): Promise<void>;

  getShoppingLists(): Promise<ShoppingList[]>;
  saveShoppingList(list: ShoppingList): Promise<void>;
  deleteShoppingList(id: UUID): Promise<void>;

  getNotes(): Promise<SharedNote[]>;
  saveNote(note: SharedNote): Promise<void>;
  deleteNote(id: UUID): Promise<void>;

  getReminders(): Promise<Reminder[]>;
  saveReminder(reminder: Reminder): Promise<void>;
  deleteReminder(id: UUID): Promise<void>;
}

export interface ISafetyRepository {
  getActiveLocationShares(): Promise<LocationShare[]>;
  saveLocationShare(share: LocationShare): Promise<void>;
  stopLocationShare(id: UUID): Promise<void>;

  getEmergencyEvents(): Promise<EmergencyEvent[]>;
  saveEmergencyEvent(event: EmergencyEvent): Promise<void>;
}

export interface IVaultRepository {
  getItems(isPersonalOnly: boolean): Promise<VaultItem[]>;
  getItemById(id: UUID): Promise<VaultItem | null>;
  saveItem(item: VaultItem): Promise<void>;
  deleteItem(id: UUID): Promise<void>;
}

export interface SecurityAuditEvent {
  readonly id: UUID;
  readonly eventType: string;
  readonly severity: 'INFO' | 'WARN' | 'CRITICAL';
  readonly details: string;
  readonly occurredAtEpoch: number;
}

export interface ISecurityAuditRepository {
  recordEvent(event: Omit<SecurityAuditEvent, 'id'>): Promise<void>;
  getRecentEvents(limit?: number): Promise<SecurityAuditEvent[]>;
}

export interface IMemoryRepository {
  getTimelinePosts(): Promise<TimelinePost[]>;
  saveTimelinePost(post: TimelinePost): Promise<void>;
  deleteTimelinePost(id: UUID): Promise<void>;
  getAlbums(): Promise<Album[]>;
  saveAlbum(album: Album): Promise<void>;
  deleteAlbum(id: UUID): Promise<void>;
}
