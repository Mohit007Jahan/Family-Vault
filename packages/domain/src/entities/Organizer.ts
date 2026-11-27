import { UUID, EpochTimestamp } from '@familyvault/shared-types';

export enum CalendarEventType {
  GENERAL = 'GENERAL',
  BIRTHDAY = 'BIRTHDAY',
  ANNIVERSARY = 'ANNIVERSARY',
  FAMILY_GATHERING = 'FAMILY_GATHERING',
  MEDICAL_APPOINTMENT = 'MEDICAL_APPOINTMENT',
}

export interface CalendarEventProps {
  readonly id: UUID;
  title: string;
  description?: string;
  type: CalendarEventType;
  startTimeEpoch: EpochTimestamp;
  endTimeEpoch: EpochTimestamp;
  isAllDay: boolean;
  recurrenceRule?: string; // RRULE format
  reminderMinutesBefore?: number;
  readonly creatorUserId: UUID;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

export class CalendarEvent {
  constructor(public readonly props: CalendarEventProps) {}
  get id(): UUID { return this.props.id; }
  get title(): string { return this.props.title; }
  get type(): CalendarEventType { return this.props.type; }
  get startTimeEpoch(): EpochTimestamp { return this.props.startTimeEpoch; }
  get endTimeEpoch(): EpochTimestamp { return this.props.endTimeEpoch; }
  get updatedAt(): EpochTimestamp { return this.props.updatedAt; }
}

export interface TaskProps {
  readonly id: UUID;
  title: string;
  description?: string;
  dueDateEpoch?: EpochTimestamp;
  isCompleted: boolean;
  completedAt?: EpochTimestamp;
  completedByUserId?: UUID;
  assignedToUserId?: UUID;
  priority?: 'HIGH' | 'MED' | 'LOW' | 'low' | 'medium' | 'high';
  subtasks?: Array<{ id: string; title: string; isCompleted: boolean }>;
  recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  readonly creatorUserId: UUID;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

export class Task {
  constructor(public readonly props: TaskProps) {}
  get id(): UUID { return this.props.id; }
  get title(): string { return this.props.title; }
  get description(): string | undefined { return this.props.description; }
  get isCompleted(): boolean { return this.props.isCompleted; }
  get dueDateEpoch(): EpochTimestamp | undefined { return this.props.dueDateEpoch; }
  get priority(): string { return (this.props as any).priority || 'MED'; }
  get assignedToUserId(): UUID | undefined { return this.props.assignedToUserId; }
  get subtasks(): Array<{ id: string; title: string; isCompleted: boolean }> { return this.props.subtasks || []; }
  get recurrence(): string | undefined { return this.props.recurrence; }
  get updatedAt(): EpochTimestamp { return this.props.updatedAt; }

  toggleComplete(userId: UUID): void {
    this.props.isCompleted = !this.props.isCompleted;
    this.props.completedAt = this.props.isCompleted ? Date.now() : undefined;
    this.props.completedByUserId = this.props.isCompleted ? userId : undefined;
    this.props.updatedAt = Date.now();
  }
}

export interface ShoppingListItem {
  readonly id: string;
  name: string;
  quantity: string;
  isChecked: boolean;
  price?: number;
  category?: string;
  checkedByUserId?: UUID;
  checkedAt?: EpochTimestamp;
}

export interface ShoppingListProps {
  readonly id: UUID;
  title: string;
  items: ShoppingListItem[];
  budget?: number;
  readonly creatorUserId: UUID;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

function generateSecureItemId(): string {
  const ts = Date.now();
  let randHex = '';
  const gCrypto = typeof crypto !== 'undefined' ? crypto : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : null);
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    gCrypto.getRandomValues(bytes);
    randHex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  } else {
    randHex = ((ts ^ 0xabcdef ^ Math.floor(Math.random() * 0xffff)) & 0xffff).toString(16);
  }
  return `item-${ts}-${randHex}`;
}

export class ShoppingList {
  constructor(public readonly props: ShoppingListProps) {}
  get id(): UUID { return this.props.id; }
  get title(): string { return this.props.title; }
  get items(): readonly ShoppingListItem[] { return this.props.items; }

  addItem(name: string, quantity = '1', price?: number, category?: string): void {
    this.props.items.push({
      id: generateSecureItemId(),
      name: name.trim(),
      quantity: quantity.trim(),
      isChecked: false,
      price,
      category,
    });
    this.props.updatedAt = Date.now();
  }

  toggleItem(itemId: string, userId: UUID): void {
    const item = this.props.items.find(i => i.id === itemId);
    if (!item) return;
    const isNowChecked = !item.isChecked;
    const updated: ShoppingListItem = {
      ...item,
      isChecked: isNowChecked,
      checkedByUserId: isNowChecked ? userId : undefined,
      checkedAt: isNowChecked ? Date.now() : undefined,
    };
    const idx = this.props.items.indexOf(item);
    this.props.items[idx] = updated;
    this.props.updatedAt = Date.now();
  }

  removeItem(itemId: string): void {
    const idx = this.props.items.findIndex(i => i.id === itemId);
    if (idx !== -1) {
      this.props.items.splice(idx, 1);
      this.props.updatedAt = Date.now();
    }
  }
}

export interface SharedNoteProps {
  readonly id: UUID;
  title: string;
  body: string;
  tags: string[];
  isPinned?: boolean;
  attachmentUri?: string;
  attachmentName?: string;
  attachmentSize?: number;
  readonly creatorUserId: UUID;
  lastEditedByUserId: UUID;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

export class SharedNote {
  constructor(public readonly props: SharedNoteProps) {}
  get id(): UUID { return this.props.id; }
  get title(): string { return this.props.title; }
  get body(): string { return this.props.body; }
  get isPinned(): boolean { return !!(this.props as any).isPinned; }
  get attachmentUri(): string | undefined { return (this.props as any).attachmentUri; }
  get attachmentName(): string | undefined { return (this.props as any).attachmentName; }
  get attachmentSize(): number | undefined { return (this.props as any).attachmentSize; }
  get updatedAt(): EpochTimestamp { return this.props.updatedAt; }

  togglePinned(): void {
    (this.props as any).isPinned = !(this.props as any).isPinned;
    this.props.updatedAt = Date.now();
  }

  updateContent(title: string, body: string, editorUserId: UUID, attachment?: { uri?: string; name?: string; size?: number }): void {
    this.props.title = title.trim();
    this.props.body = body;
    this.props.lastEditedByUserId = editorUserId;
    if (attachment !== undefined) {
      (this.props as any).attachmentUri = attachment.uri;
      (this.props as any).attachmentName = attachment.name;
      (this.props as any).attachmentSize = attachment.size;
    }
    this.props.updatedAt = Date.now();
  }
}

export interface ReminderProps {
  readonly id: UUID;
  title: string;
  targetEpoch: EpochTimestamp;
  isTriggered: boolean;
  recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  priority?: 'HIGH' | 'MED' | 'LOW';
  readonly creatorUserId: UUID;
  readonly createdAt: EpochTimestamp;
  updatedAt?: EpochTimestamp;
}

export class Reminder {
  constructor(public readonly props: ReminderProps) {}
  get id(): UUID { return this.props.id; }
  get title(): string { return this.props.title; }
  get targetEpoch(): EpochTimestamp { return this.props.targetEpoch; }
  get isTriggered(): boolean { return this.props.isTriggered; }

  toggleTriggered(): void {
    (this.props as any).isTriggered = !this.props.isTriggered;
    (this.props as any).updatedAt = Date.now();
  }

  snooze(minutes = 15): void {
    (this.props as any).targetEpoch = Date.now() + minutes * 60 * 1000;
    (this.props as any).isTriggered = false;
    (this.props as any).updatedAt = Date.now();
  }
}
