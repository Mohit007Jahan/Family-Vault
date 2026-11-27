import {
  IOrganizerRepository,
  IUserRepository,
  IDeviceRepository,
  ITransportPort,
  ICryptoPort,
  CalendarEvent,
  CalendarEventType,
  Task,
  ShoppingList,
  SharedNote,
  Reminder,
} from '@familyvault/domain';
import { UUID, EpochTimestamp, EncryptedPacketEnvelope } from '@familyvault/shared-types';
import { generateSecureId, bytesToBase64, base64ToBytes } from '@familyvault/crypto';

declare const NativeModules: any;

function dispatchNativeNotification(id: number, title: string, message: string): void {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    const nat = g?.NativeModules?.NativeStorageModule || (typeof NativeModules !== 'undefined' ? NativeModules?.NativeStorageModule : null);
    if (nat && typeof nat.showNotification === 'function') {
      nat.showNotification(id, title, message).catch(() => {});
    }
  } catch {}
}

export class OrganizerService {
  private changeListeners: Array<() => void> = [];
  private readonly activeTimers = new Set<any>();

  private scheduleTimer(fn: () => void, delayMs: number): void {
    const t = setTimeout(() => {
      this.activeTimers.delete(t);
      fn();
    }, delayMs);
    this.activeTimers.add(t);
  }

  dispose(): void {
    for (const t of this.activeTimers) {
      clearTimeout(t);
    }
    this.activeTimers.clear();
  }

  constructor(
    private readonly organizerRepo: IOrganizerRepository,
    private readonly userRepo: IUserRepository,
    private readonly transport?: ITransportPort,
    private readonly crypto?: ICryptoPort,
    private readonly deviceRepo?: IDeviceRepository
  ) {
    if (this.transport && typeof this.transport.onPacketReceived === 'function') {
      this.transport.onPacketReceived(this.handleInboundSyncPacket.bind(this));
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

  // =========================================================================
  // Zero-Cloud Encrypted P2P Real-Time Synchronization (FV.txt Phase 8)
  // =========================================================================

  private async broadcastOrganizerSync(subAction: string, payload: any): Promise<void> {
    if (!this.transport) return;
    try {
      let myDeviceId = 'dev-organizer';
      if (this.deviceRepo) {
        try {
          const dev = await this.deviceRepo.getCurrentDevice();
          if (dev?.id) myDeviceId = dev.id;
        } catch {}
      }

      const packetObj = {
        action: 'ORGANIZER_SYNC',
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
        const sharedKey = await this.crypto.sha256(
          new TextEncoder().encode('organizer-family-shared-sync')
        );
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
      (envelope as any).organizerSync = true;
      (envelope as any).action = 'ORGANIZER_SYNC';

      await this.transport.broadcastPacket(envelope);
    } catch (err) {
      console.warn('[OrganizerService] Sync broadcast error:', err);
    }
  }

  private async handleInboundSyncPacket(envelope: EncryptedPacketEnvelope): Promise<void> {
    try {
      if (!envelope || !envelope.ciphertext) return;
      const anyEnv = envelope as any;
      if (anyEnv.messageId || anyEnv.action === 'DELIVERY_ACK' || anyEnv.callSignal) {
        return;
      }
      if (anyEnv.action && anyEnv.action !== 'ORGANIZER_SYNC') {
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
      if (this.crypto && envelope.nonce && envelope.authTag) {
        try {
          const sharedKey = await this.crypto.sha256(
            new TextEncoder().encode('organizer-family-shared-sync')
          );
          const cipherBytes = typeof envelope.ciphertext === 'string'
            ? base64ToBytes(envelope.ciphertext)
            : envelope.ciphertext;
          const nonceBytes = typeof envelope.nonce === 'string'
            ? base64ToBytes(envelope.nonce)
            : envelope.nonce;
          const tagBytes = typeof envelope.authTag === 'string'
            ? base64ToBytes(envelope.authTag)
            : envelope.authTag;

          const decrypted = await this.crypto.decryptAesGcm(
            sharedKey,
            cipherBytes,
            nonceBytes,
            tagBytes
          );
          jsonStr = new TextDecoder().decode(decrypted);
        } catch {}
      }

      if (!jsonStr) {
        try {
          const raw = typeof envelope.ciphertext === 'string'
            ? base64ToBytes(envelope.ciphertext)
            : envelope.ciphertext;
          jsonStr = new TextDecoder().decode(raw);
        } catch {}
      }

      if (!jsonStr || !jsonStr.includes('"action":"ORGANIZER_SYNC"')) return;
      const data = JSON.parse(jsonStr);
      const subAction = data.subAction;
      const payload = data.payload;

      if (subAction === 'CALENDAR_SAVE' && payload) {
        await this.organizerRepo.saveCalendarEvent(new CalendarEvent(payload));
      } else if (subAction === 'CALENDAR_DELETE' && payload?.id) {
        await this.organizerRepo.deleteCalendarEvent(payload.id);
      } else if (subAction === 'TASK_SAVE' && payload) {
        await this.organizerRepo.saveTask(new Task(payload));
      } else if (subAction === 'TASK_DELETE' && payload?.id) {
        await this.organizerRepo.deleteTask(payload.id);
      } else if (subAction === 'SHOPPING_SAVE' && payload) {
        await this.organizerRepo.saveShoppingList(new ShoppingList(payload));
      } else if (subAction === 'SHOPPING_DELETE' && payload?.id) {
        await this.organizerRepo.deleteShoppingList(payload.id);
      } else if (subAction === 'NOTE_SAVE' && payload) {
        await this.organizerRepo.saveNote(new SharedNote(payload));
      } else if (subAction === 'NOTE_DELETE' && payload?.id) {
        await this.organizerRepo.deleteNote(payload.id);
      } else if (subAction === 'REMINDER_SAVE' && payload) {
        await this.organizerRepo.saveReminder(new Reminder(payload));
      } else if (subAction === 'REMINDER_DELETE' && payload?.id) {
        await this.organizerRepo.deleteReminder(payload.id);
      }

      this.notifyChanges();
    } catch (e) {
      console.warn('[OrganizerService] Inbound sync error:', e);
    }
  }

  // =========================================================================
  // Calendar Management
  // =========================================================================

  async getEvents(): Promise<CalendarEvent[]> {
    return this.organizerRepo.getCalendarEvents();
  }

  async createEvent(
    title: string,
    type: CalendarEventType,
    startTime: EpochTimestamp,
    endTime: EpochTimestamp,
    description?: string,
    reminderMinutesBefore?: number
  ): Promise<CalendarEvent> {
    const user = await this.userRepo.getCurrentUser();
    const event = new CalendarEvent({
      id: generateSecureId('cal'),
      title: title.trim(),
      description: description?.trim(),
      type,
      startTimeEpoch: startTime,
      endTimeEpoch: endTime,
      isAllDay: false,
      reminderMinutesBefore: reminderMinutesBefore || 15,
      creatorUserId: user?.id || 'anon',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await this.organizerRepo.saveCalendarEvent(event);

    const notifId = Math.abs(event.id.split('').reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) | 0, 0)) % 100000;
    const eventDelay = startTime - Date.now();
    if (eventDelay > 0 && eventDelay < 86400000) {
      this.scheduleTimer(() => {
        dispatchNativeNotification(
          notifId,
          `Family Event: ${title.trim()}`,
          description ? description.trim() : 'Scheduled event is starting now'
        );
      }, eventDelay);
    }

    this.notifyChanges();
    this.broadcastOrganizerSync('CALENDAR_SAVE', event.props);
    return event;
  }

  async updateCalendarEvent(
    eventId: UUID,
    title: string,
    type: CalendarEventType,
    startTime: EpochTimestamp,
    endTime: EpochTimestamp,
    description?: string,
    reminderMinutesBefore?: number
  ): Promise<CalendarEvent> {
    const events = await this.organizerRepo.getCalendarEvents();
    const existing = events.find(e => e.id === eventId);
    if (!existing) {
      throw new Error('Item not found: ' + eventId);
    }

    const updated = new CalendarEvent({
      id: existing.id,
      title: title.trim(),
      description: description?.trim(),
      type,
      startTimeEpoch: startTime,
      endTimeEpoch: endTime,
      isAllDay: existing.props.isAllDay,
      recurrenceRule: existing.props.recurrenceRule,
      reminderMinutesBefore: reminderMinutesBefore !== undefined ? reminderMinutesBefore : existing.props.reminderMinutesBefore,
      creatorUserId: existing.props.creatorUserId,
      createdAt: existing.props.createdAt,
      updatedAt: Date.now(),
    });
    await this.organizerRepo.saveCalendarEvent(updated);
    this.notifyChanges();
    this.broadcastOrganizerSync('CALENDAR_SAVE', updated.props);
    return updated;
  }

  async deleteCalendarEvent(eventId: UUID): Promise<void> {
    await this.organizerRepo.deleteCalendarEvent(eventId);
    this.notifyChanges();
    this.broadcastOrganizerSync('CALENDAR_DELETE', { id: eventId });
  }

  // =========================================================================
  // Task Management (Assignments, Priorities, Due Dates, History)
  // =========================================================================

  async getTasks(): Promise<Task[]> {
    return this.organizerRepo.getTasks();
  }

  async createTask(
    title: string,
    dueDate?: EpochTimestamp,
    description?: string,
    assignedToUserId?: UUID,
    priority: 'HIGH' | 'MED' | 'LOW' | 'medium' = 'MED',
    subtasks?: Array<{ id: string; title: string; isCompleted: boolean }>,
    recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'
  ): Promise<Task> {
    const user = await this.userRepo.getCurrentUser();
    const cleanTitle = title.trim();

    const task = new Task({
      id: generateSecureId('task'),
      title: cleanTitle,
      description: description?.trim(),
      dueDateEpoch: dueDate,
      assignedToUserId,
      priority,
      subtasks: subtasks || [],
      recurrence: recurrence || 'NONE',
      isCompleted: false,
      creatorUserId: user?.id || 'anon',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await this.organizerRepo.saveTask(task);
    this.notifyChanges();
    this.broadcastOrganizerSync('TASK_SAVE', task.props);
    return task;
  }

  async updateTask(
    taskId: UUID,
    updates: {
      title?: string;
      description?: string;
      dueDateEpoch?: EpochTimestamp;
      assignedToUserId?: UUID;
      priority?: 'HIGH' | 'MED' | 'LOW' | 'medium';
      subtasks?: Array<{ id: string; title: string; isCompleted: boolean }>;
      recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
    }
  ): Promise<Task> {
    const tasks = await this.organizerRepo.getTasks();
    const existing = tasks.find(t => t.id === taskId);
    if (!existing) {
      throw new Error('Task not found: ' + taskId);
    }

    if (updates.title !== undefined) existing.props.title = updates.title.trim();
    if (updates.description !== undefined) existing.props.description = updates.description.trim();
    if (updates.dueDateEpoch !== undefined) existing.props.dueDateEpoch = updates.dueDateEpoch;
    if (updates.assignedToUserId !== undefined) existing.props.assignedToUserId = updates.assignedToUserId;
    if (updates.priority !== undefined) existing.props.priority = updates.priority;
    if (updates.subtasks !== undefined) existing.props.subtasks = updates.subtasks;
    if (updates.recurrence !== undefined) existing.props.recurrence = updates.recurrence;
    existing.props.updatedAt = Date.now();

    await this.organizerRepo.saveTask(existing);
    this.notifyChanges();
    this.broadcastOrganizerSync('TASK_SAVE', existing.props);
    return existing;
  }

  async toggleSubtask(taskId: UUID, subtaskId: string): Promise<Task> {
    const tasks = await this.organizerRepo.getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) throw new Error('Task not found: ' + taskId);
    if (task.props.subtasks) {
      const sub = task.props.subtasks.find(s => s.id === subtaskId);
      if (sub) {
        sub.isCompleted = !sub.isCompleted;
        task.props.updatedAt = Date.now();
        await this.organizerRepo.saveTask(task);
        this.notifyChanges();
        this.broadcastOrganizerSync('TASK_SAVE', task.props);
      }
    }
    return task;
  }

  async toggleTask(taskId: UUID): Promise<void> {
    const user = await this.userRepo.getCurrentUser();
    const tasks = await this.organizerRepo.getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) {
      throw new Error('Item not found: ' + taskId);
    }

    task.toggleComplete(user?.id || 'anon');
    await this.organizerRepo.saveTask(task);
    this.notifyChanges();
    this.broadcastOrganizerSync('TASK_SAVE', task.props);
  }

  async deleteTask(taskId: UUID): Promise<void> {
    await this.organizerRepo.deleteTask(taskId);
    this.notifyChanges();
    this.broadcastOrganizerSync('TASK_DELETE', { id: taskId });
  }

  // =========================================================================
  // Shopping Lists (Multiple Lists, Item Quantities, Clear Completed)
  // =========================================================================

  async getShoppingLists(): Promise<ShoppingList[]> {
    return this.organizerRepo.getShoppingLists();
  }

  async createShoppingList(title: string, budget?: number): Promise<ShoppingList> {
    const user = await this.userRepo.getCurrentUser();
    const list = new ShoppingList({
      id: generateSecureId('shop'),
      title: title.trim(),
      items: [],
      budget,
      creatorUserId: user?.id || 'anon',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await this.organizerRepo.saveShoppingList(list);
    this.notifyChanges();
    this.broadcastOrganizerSync('SHOPPING_SAVE', list.props);
    return list;
  }

  async addShoppingItem(listId: UUID, name: string, quantity = '1', price?: number, category?: string): Promise<void> {
    const lists = await this.organizerRepo.getShoppingLists();
    const list = lists.find(l => l.id === listId);
    if (!list) {
      throw new Error('Item not found: ' + listId);
    }
    if (name.trim()) {
      list.addItem(name.trim(), quantity.trim() || '1', price, category);
      await this.organizerRepo.saveShoppingList(list);
      this.notifyChanges();
      this.broadcastOrganizerSync('SHOPPING_SAVE', list.props);
    }
  }

  async toggleShoppingItem(listId: UUID, itemId: string): Promise<void> {
    const user = await this.userRepo.getCurrentUser();
    const lists = await this.organizerRepo.getShoppingLists();
    const list = lists.find(l => l.id === listId);
    if (!list) {
      throw new Error('Item not found: ' + listId);
    }
    const item = list.props.items.find(i => i.id === itemId);
    if (!item) {
      throw new Error('Item not found: ' + itemId);
    }

    list.toggleItem(itemId, user?.id || 'anon');
    await this.organizerRepo.saveShoppingList(list);
    this.notifyChanges();
    this.broadcastOrganizerSync('SHOPPING_SAVE', list.props);
  }

  async removeShoppingItem(listId: UUID, itemId: string): Promise<void> {
    const lists = await this.organizerRepo.getShoppingLists();
    const list = lists.find(l => l.id === listId);
    if (!list) {
      throw new Error('Item not found: ' + listId);
    }
    const item = list.props.items.find(i => i.id === itemId);
    if (!item) {
      throw new Error('Item not found: ' + itemId);
    }

    list.removeItem(itemId);
    await this.organizerRepo.saveShoppingList(list);
    this.notifyChanges();
    this.broadcastOrganizerSync('SHOPPING_SAVE', list.props);
  }

  async clearCompletedShoppingItems(listId: UUID): Promise<void> {
    const lists = await this.organizerRepo.getShoppingLists();
    const list = lists.find(l => l.id === listId);
    if (!list) return;
    list.props.items = list.props.items.filter(i => !i.isChecked);
    list.props.updatedAt = Date.now();
    await this.organizerRepo.saveShoppingList(list);
    this.notifyChanges();
    this.broadcastOrganizerSync('SHOPPING_SAVE', list.props);
  }

  async deleteShoppingList(listId: UUID): Promise<void> {
    await this.organizerRepo.deleteShoppingList(listId);
    this.notifyChanges();
    this.broadcastOrganizerSync('SHOPPING_DELETE', { id: listId });
  }

  // =========================================================================
  // Shared Notes (Pinning, Attachments, Rich Content)
  // =========================================================================

  async getNotes(): Promise<SharedNote[]> {
    return this.organizerRepo.getNotes();
  }

  async createNote(
    title: string,
    body: string,
    tags: string[] = [],
    attachment?: { uri?: string; name?: string; size?: number }
  ): Promise<SharedNote> {
    const user = await this.userRepo.getCurrentUser();
    const note = new SharedNote({
      id: generateSecureId('note'),
      title: title.trim(),
      body: body.trim(),
      tags,
      isPinned: false,
      attachmentUri: attachment?.uri,
      attachmentName: attachment?.name,
      attachmentSize: attachment?.size,
      creatorUserId: user?.id || 'anon',
      lastEditedByUserId: user?.id || 'anon',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await this.organizerRepo.saveNote(note);
    this.notifyChanges();
    this.broadcastOrganizerSync('NOTE_SAVE', note.props);
    return note;
  }

  async updateNote(
    noteId: UUID,
    title: string,
    body: string,
    tags: string[] = [],
    attachment?: { uri?: string; name?: string; size?: number }
  ): Promise<void> {
    const user = await this.userRepo.getCurrentUser();
    const notes = await this.organizerRepo.getNotes();
    const note = notes.find(n => n.id === noteId);
    if (!note) {
      throw new Error('Item not found: ' + noteId);
    }

    note.updateContent(title, body, user?.id || 'anon', attachment);
    if (tags.length > 0) {
      note.props.tags = tags;
    }
    await this.organizerRepo.saveNote(note);
    this.notifyChanges();
    this.broadcastOrganizerSync('NOTE_SAVE', note.props);
  }

  async togglePinNote(noteId: UUID): Promise<boolean> {
    const notes = await this.organizerRepo.getNotes();
    const note = notes.find(n => n.id === noteId);
    if (!note) return false;
    note.togglePinned();
    await this.organizerRepo.saveNote(note);
    this.notifyChanges();
    this.broadcastOrganizerSync('NOTE_SAVE', note.props);
    return note.isPinned;
  }

  async deleteNote(noteId: UUID): Promise<void> {
    await this.organizerRepo.deleteNote(noteId);
    this.notifyChanges();
    this.broadcastOrganizerSync('NOTE_DELETE', { id: noteId });
  }

  // =========================================================================
  // Reminders (Scheduling, Native Notifications, Snooze, Toggle)
  // =========================================================================

  async getReminders(): Promise<Reminder[]> {
    return this.organizerRepo.getReminders();
  }

  async createReminder(
    title: string,
    targetEpoch: EpochTimestamp,
    recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY',
    priority?: 'HIGH' | 'MED' | 'LOW'
  ): Promise<Reminder> {
    const user = await this.userRepo.getCurrentUser();
    const reminder = new Reminder({
      id: generateSecureId('rem'),
      title: title.trim(),
      targetEpoch,
      isTriggered: false,
      recurrence: recurrence || 'NONE',
      priority: priority || 'MED',
      creatorUserId: user?.id || 'anon',
      createdAt: Date.now(),
    });

    const notifId = Math.abs(reminder.id.split('').reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) | 0, 0)) % 100000;
    const delayMs = targetEpoch - Date.now();
    if (delayMs <= 1000) {
      dispatchNativeNotification(notifId, 'Family Vault Reminder', title.trim());
    } else {
      setTimeout(() => {
        dispatchNativeNotification(notifId, 'Family Vault Reminder', title.trim());
      }, Math.min(delayMs, 86400000));
    }

    await this.organizerRepo.saveReminder(reminder);
    this.notifyChanges();
    this.broadcastOrganizerSync('REMINDER_SAVE', reminder.props);
    return reminder;
  }

  async toggleReminder(reminderId: UUID): Promise<void> {
    const reminders = await this.organizerRepo.getReminders();
    const rem = reminders.find(r => r.id === reminderId);
    if (!rem) return;
    rem.toggleTriggered();
    await this.organizerRepo.saveReminder(rem);
    this.notifyChanges();
    this.broadcastOrganizerSync('REMINDER_SAVE', rem.props);
  }

  async snoozeReminder(reminderId: UUID, minutes = 15): Promise<void> {
    const reminders = await this.organizerRepo.getReminders();
    const rem = reminders.find(r => r.id === reminderId);
    if (!rem) return;
    rem.snooze(minutes);
    const notifId = Math.abs(rem.id.split('').reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) | 0, 0)) % 100000;
    this.scheduleTimer(() => {
      dispatchNativeNotification(notifId, 'Snoozed Reminder', rem.title);
    }, minutes * 60 * 1000);

    await this.organizerRepo.saveReminder(rem);
    this.notifyChanges();
    this.broadcastOrganizerSync('REMINDER_SAVE', rem.props);
  }

  async deleteReminder(reminderId: UUID): Promise<void> {
    await this.organizerRepo.deleteReminder(reminderId);
    this.notifyChanges();
    this.broadcastOrganizerSync('REMINDER_DELETE', { id: reminderId });
  }
}
