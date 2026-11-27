import {
  UUID,
  EpochTimestamp,
  MessageType,
  MessageDeliveryStatus,
  Base64String,
} from '@familyvault/shared-types';

export interface MessageReaction {
  readonly emoji: string;
  readonly userId: UUID;
  readonly reactedAt: EpochTimestamp;
}

export interface AttachmentDescriptor {
  readonly id: UUID;
  readonly mimeType: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly contentHash: string; // SHA-256
  readonly encryptedUri: string; // Local storage file URI
  thumbnailUri?: string;
  durationSeconds?: number;      // For audio voice notes / video
  thumbnailBase64?: string;
  dataBase64?: string;
}

export interface PollOption {
  readonly id: string;
  readonly text: string;
  readonly voterUserIds: UUID[];
}

export interface PollDescriptor {
  readonly question: string;
  readonly options: PollOption[];
  readonly allowMultipleChoices: boolean;
  readonly isClosed: boolean;
  readonly expiresAt?: EpochTimestamp;
}

export interface MessageProps {
  readonly id: UUID;
  readonly conversationId: UUID;
  readonly senderUserId: UUID;
  readonly senderDeviceId: UUID;
  readonly type: MessageType;
  content: string; // Plaintext when in domain layer, encrypted before transport/db
  replyToMessageId?: UUID;
  replyToAuthorName?: string;
  replyToSnippet?: string;
  attachments?: AttachmentDescriptor[];
  poll?: PollDescriptor;
  reactions: MessageReaction[];
  deliveryStatus: MessageDeliveryStatus;
  isStarred: boolean;
  isPinned: boolean;
  isDeletedLocally: boolean;
  deleteForEveryoneRequested: boolean;
  scheduledForEpoch?: EpochTimestamp;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

export class Message {
  private readonly _id: UUID;
  private readonly _conversationId: UUID;
  private readonly _senderUserId: UUID;
  private readonly _senderDeviceId: UUID;
  private readonly _type: MessageType;
  private _content: string;
  private _replyToMessageId?: UUID;
  private _replyToAuthorName?: string;
  private _replyToSnippet?: string;
  private _attachments: AttachmentDescriptor[];
  private _poll?: PollDescriptor;
  private _reactions: MessageReaction[];
  private _deliveryStatus: MessageDeliveryStatus;
  private _isStarred: boolean;
  private _isPinned: boolean;
  private _isDeletedLocally: boolean;
  private _deleteForEveryoneRequested: boolean;
  private _scheduledForEpoch?: EpochTimestamp;
  private readonly _createdAt: EpochTimestamp;
  private _updatedAt: EpochTimestamp;

  constructor(props: MessageProps) {
    this._id = props.id;
    this._conversationId = props.conversationId;
    this._senderUserId = props.senderUserId;
    this._senderDeviceId = props.senderDeviceId;
    this._type = props.type;
    this._content = props.content;
    this._replyToMessageId = props.replyToMessageId;
    this._replyToAuthorName = props.replyToAuthorName;
    this._replyToSnippet = props.replyToSnippet;
    this._attachments = props.attachments ? [...props.attachments] : [];
    this._poll = props.poll;
    this._reactions = [...props.reactions];
    this._deliveryStatus = props.deliveryStatus;
    this._isStarred = props.isStarred;
    this._isPinned = props.isPinned;
    this._isDeletedLocally = props.isDeletedLocally;
    this._deleteForEveryoneRequested = props.deleteForEveryoneRequested;
    this._scheduledForEpoch = props.scheduledForEpoch;
    this._createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  get id(): UUID { return this._id; }
  get conversationId(): UUID { return this._conversationId; }
  get senderUserId(): UUID { return this._senderUserId; }
  get senderDeviceId(): UUID { return this._senderDeviceId; }
  get type(): MessageType { return this._type; }
  get content(): string { return this._content; }
  get replyToMessageId(): UUID | undefined { return this._replyToMessageId; }
  get replyToAuthorName(): string | undefined { return this._replyToAuthorName; }
  get replyToSnippet(): string | undefined { return this._replyToSnippet; }
  get attachments(): readonly AttachmentDescriptor[] { return this._attachments; }
  get poll(): PollDescriptor | undefined { return this._poll; }
  get reactions(): readonly MessageReaction[] { return this._reactions; }
  get deliveryStatus(): MessageDeliveryStatus { return this._deliveryStatus; }
  get isStarred(): boolean { return this._isStarred; }
  get isPinned(): boolean { return this._isPinned; }
  get isDeletedLocally(): boolean { return this._isDeletedLocally; }
  get deleteForEveryoneRequested(): boolean { return this._deleteForEveryoneRequested; }
  get scheduledForEpoch(): EpochTimestamp | undefined { return this._scheduledForEpoch; }
  get createdAt(): EpochTimestamp { return this._createdAt; }
  get updatedAt(): EpochTimestamp { return this._updatedAt; }

  setDeliveryStatus(status: MessageDeliveryStatus): void {
    this._deliveryStatus = status;
    this._updatedAt = Date.now();
  }

  toggleStar(): void {
    this._isStarred = !this._isStarred;
    this._updatedAt = Date.now();
  }

  togglePin(): void {
    this._isPinned = !this._isPinned;
    this._updatedAt = Date.now();
  }

  setPinned(pinned: boolean): void {
    this._isPinned = pinned;
    this._updatedAt = Date.now();
  }

  addReaction(userId: UUID, emoji: string): void {
    const existing = this._reactions.findIndex(r => r.userId === userId && r.emoji === emoji);
    if (existing >= 0) {
      this._reactions.splice(existing, 1); // Toggle off if already reacted
    } else {
      this._reactions.push({ userId, emoji, reactedAt: Date.now() });
    }
    this._updatedAt = Date.now();
  }

  deleteLocally(): void {
    this._isDeletedLocally = true;
    this._content = '';
    this._attachments = [];
    this._updatedAt = Date.now();
  }

  setPoll(poll: PollDescriptor): void {
    this._poll = poll;
    this._updatedAt = Date.now();
  }

  requestDeleteForEveryone(): void {
    this._deleteForEveryoneRequested = true;
    this._content = '[Message deletion requested by author]';
    this._attachments = [];
    this._updatedAt = Date.now();
  }
}
