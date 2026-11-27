import { UUID, EpochTimestamp, Base64String } from '@familyvault/shared-types';

export interface MemoryComment {
  readonly id: UUID;
  readonly authorUserId: UUID;
  readonly authorName: string;
  readonly text: string;
  readonly createdAt: EpochTimestamp;
}

export interface TimelinePostProps {
  readonly id: UUID;
  readonly authorUserId: UUID;
  caption: string;
  mediaUris: string[];
  albumId?: UUID;
  reactionCounts: Record<string, number>;
  commentCount: number;
  comments?: MemoryComment[];
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

export class TimelinePost {
  constructor(public readonly props: TimelinePostProps) {}
  get id(): UUID { return this.props.id; }
  get authorUserId(): UUID { return this.props.authorUserId; }
  get caption(): string { return this.props.caption; }
  get mediaUris(): readonly string[] { return this.props.mediaUris; }
  get albumId(): UUID | undefined { return this.props.albumId; }
  get reactionCounts(): Record<string, number> { return this.props.reactionCounts || {}; }
  get commentCount(): number { return this.props.commentCount || (this.props.comments?.length || 0); }
  get comments(): readonly MemoryComment[] { return this.props.comments || []; }
  get createdAt(): EpochTimestamp { return this.props.createdAt; }
  get updatedAt(): EpochTimestamp { return this.props.updatedAt; }

  addReaction(emoji: string): void {
    if (!this.props.reactionCounts) {
      this.props.reactionCounts = {};
    }
    this.props.reactionCounts[emoji] = (this.props.reactionCounts[emoji] || 0) + 1;
    this.props.updatedAt = Date.now();
  }

  removeReaction(emoji: string): void {
    if (!this.props.reactionCounts) return;
    const current = this.props.reactionCounts[emoji] || 0;
    if (current <= 1) {
      delete this.props.reactionCounts[emoji];
    } else {
      this.props.reactionCounts[emoji] = current - 1;
    }
    this.props.updatedAt = Date.now();
  }

  addComment(comment: MemoryComment): void {
    if (!this.props.comments) {
      this.props.comments = [];
    }
    this.props.comments.push(comment);
    this.props.commentCount = this.props.comments.length;
    this.props.updatedAt = Date.now();
  }

  deleteComment(commentId: UUID): void {
    if (!this.props.comments) return;
    this.props.comments = this.props.comments.filter(c => c.id !== commentId);
    this.props.commentCount = this.props.comments.length;
    this.props.updatedAt = Date.now();
  }
}

export interface AlbumProps {
  readonly id: UUID;
  title: string;
  description?: string;
  coverMediaUri?: string;
  mediaCount: number;
  readonly creatorUserId: UUID;
  readonly createdAt: EpochTimestamp;
}

export class Album {
  constructor(public readonly props: AlbumProps) {}
  get id(): UUID { return this.props.id; }
  get title(): string { return this.props.title; }
  get description(): string | undefined { return this.props.description; }
  get coverMediaUri(): string | undefined { return this.props.coverMediaUri; }
  get mediaCount(): number { return this.props.mediaCount; }
  get creatorUserId(): UUID { return this.props.creatorUserId; }
  get createdAt(): EpochTimestamp { return this.props.createdAt; }
}

export enum VaultItemCategory {
  DOCUMENT = 'DOCUMENT',
  PASSPORT_ID = 'PASSPORT_ID',
  MEDICAL_RECORD = 'MEDICAL_RECORD',
  FINANCIAL_LEGAL = 'FINANCIAL_LEGAL',
  PRIVATE_MEDIA = 'PRIVATE_MEDIA',
  PROPERTY_DEEDS = 'PROPERTY_DEEDS',
  SCHOOL_REPORTS = 'SCHOOL_REPORTS',
}

export interface VaultItemProps {
  readonly id: UUID;
  readonly ownerUserId: UUID;
  title: string;
  category: VaultItemCategory;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  encryptedBlobUri: string;
  encryptedData?: string;       // Base64 or JSON containing AES-256-GCM ciphertext + nonce + authTag
  readonly contentHash: string; // SHA-256
  isPersonalOnly: boolean;      // True = personal vault; False = shared family vault
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
  folderId?: string;
  accessScope?: 'ALL' | 'PARENTS_ONLY';
}

export class VaultItem {
  constructor(public readonly props: VaultItemProps) {}
  get id(): UUID { return this.props.id; }
  get ownerUserId(): UUID { return this.props.ownerUserId; }
  get title(): string { return this.props.title; }
  get category(): VaultItemCategory { return this.props.category; }
  get fileName(): string { return this.props.fileName; }
  get mimeType(): string { return this.props.mimeType; }
  get fileSizeBytes(): number { return this.props.fileSizeBytes; }
  get contentHash(): string { return this.props.contentHash; }
  get isPersonalOnly(): boolean { return this.props.isPersonalOnly; }
  get encryptedBlobUri(): string { return this.props.encryptedBlobUri; }
  get encryptedData(): string | undefined { return this.props.encryptedData; }
  get folderId(): string | undefined { return this.props.folderId; }
  get accessScope(): 'ALL' | 'PARENTS_ONLY' { return this.props.accessScope || 'ALL'; }
}
