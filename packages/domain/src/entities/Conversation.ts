import { UUID, EpochTimestamp } from '@familyvault/shared-types';

export enum ConversationType {
  DIRECT = 'DIRECT',
  GROUP = 'GROUP',
}

export interface ConversationMember {
  readonly userId: UUID;
  readonly role: 'ADMIN' | 'MEMBER';
  readonly joinedAt: EpochTimestamp;
}

export interface ConversationProps {
  readonly id: UUID;
  readonly type: ConversationType;
  title?: string;
  description?: string;
  avatarUri?: string;
  members: ConversationMember[];
  isPinned: boolean;
  isMuted: boolean;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
  lastMessageSnippet?: string;
  lastMessageAt?: EpochTimestamp;
}

export class Conversation {
  private readonly _id: UUID;
  private readonly _type: ConversationType;
  private _title?: string;
  private _description?: string;
  private _avatarUri?: string;
  private _members: ConversationMember[];
  private _isPinned: boolean;
  private _isMuted: boolean;
  private readonly _createdAt: EpochTimestamp;
  private _updatedAt: EpochTimestamp;
  private _lastMessageSnippet?: string;
  private _lastMessageAt?: EpochTimestamp;

  constructor(props: ConversationProps) {
    this._id = props.id;
    this._type = props.type;
    this._title = props.title;
    this._description = props.description;
    this._avatarUri = props.avatarUri;
    this._members = [...props.members];
    this._isPinned = props.isPinned;
    this._isMuted = props.isMuted;
    this._createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
    this._lastMessageSnippet = props.lastMessageSnippet;
    this._lastMessageAt = props.lastMessageAt;
  }

  get id(): UUID { return this._id; }
  get type(): ConversationType { return this._type; }
  get title(): string | undefined { return this._title; }
  get description(): string | undefined { return this._description; }
  get avatarUri(): string | undefined { return this._avatarUri; }
  get members(): readonly ConversationMember[] { return this._members; }
  get isPinned(): boolean { return this._isPinned; }
  get isMuted(): boolean { return this._isMuted; }
  get createdAt(): EpochTimestamp { return this._createdAt; }
  get updatedAt(): EpochTimestamp { return this._updatedAt; }
  get lastMessageSnippet(): string | undefined { return this._lastMessageSnippet; }
  get lastMessageAt(): EpochTimestamp | undefined { return this._lastMessageAt; }

  togglePin(): void {
    this._isPinned = !this._isPinned;
  }

  toggleMute(): void {
    this._isMuted = !this._isMuted;
  }

  updateDetails(title?: string, description?: string, avatarUri?: string): void {
    if (this._type !== ConversationType.GROUP) {
      throw new Error('Cannot update group title on direct 1:1 conversation');
    }
    this._title = title;
    this._description = description;
    this._avatarUri = avatarUri;
    this._updatedAt = Date.now();
  }

  addMember(userId: UUID, role: 'ADMIN' | 'MEMBER' = 'MEMBER'): void {
    if (this._members.some(m => m.userId === userId)) return;
    this._members.push({ userId, role, joinedAt: Date.now() });
    this._updatedAt = Date.now();
  }

  removeMember(userId: UUID): void {
    this._members = this._members.filter(m => m.userId !== userId);
    this._updatedAt = Date.now();
  }

  recordNewMessage(snippet: string, timestamp: EpochTimestamp): void {
    this._lastMessageSnippet = snippet;
    this._lastMessageAt = timestamp;
    this._updatedAt = timestamp;
  }
}
