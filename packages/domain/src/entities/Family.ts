import { UUID, EpochTimestamp, FamilyRole, Base64String } from '@familyvault/shared-types';

export interface FamilyMembershipProps {
  readonly id: UUID;
  readonly familyId: UUID;
  readonly userId: UUID;
  role: FamilyRole;
  readonly joinedAt: EpochTimestamp;
  approvedByOwnerSignature: Base64String;
}

export class FamilyMembership {
  constructor(private readonly props: FamilyMembershipProps) {}

  get id(): UUID { return this.props.id; }
  get familyId(): UUID { return this.props.familyId; }
  get userId(): UUID { return this.props.userId; }
  get role(): FamilyRole { return this.props.role; }
  get joinedAt(): EpochTimestamp { return this.props.joinedAt; }
  get approvedByOwnerSignature(): Base64String { return this.props.approvedByOwnerSignature; }

  updateRole(newRole: FamilyRole): void {
    if (this.props.role === FamilyRole.OWNER && newRole !== FamilyRole.OWNER) {
      throw new Error('Cannot demote Family Owner without ownership transfer');
    }
    this.props.role = newRole;
  }
}

export interface FamilyProps {
  readonly id: UUID;
  name: string;
  readonly ownerUserId: UUID;
  readonly rootPublicKey: Base64String; // Ed25519 Root Key
  readonly createdAt: EpochTimestamp;
}

export class Family {
  private readonly _id: UUID;
  private _name: string;
  private readonly _ownerUserId: UUID;
  private readonly _rootPublicKey: Base64String;
  private readonly _createdAt: EpochTimestamp;

  constructor(props: FamilyProps) {
    if (!props.name.trim()) {
      throw new Error('Family name cannot be blank');
    }
    this._id = props.id;
    this._name = props.name.trim();
    this._ownerUserId = props.ownerUserId;
    this._rootPublicKey = props.rootPublicKey;
    this._createdAt = props.createdAt;
  }

  get id(): UUID { return this._id; }
  get name(): string { return this._name; }
  get ownerUserId(): UUID { return this._ownerUserId; }
  get rootPublicKey(): Base64String { return this._rootPublicKey; }
  get createdAt(): EpochTimestamp { return this._createdAt; }

  rename(newName: string): void {
    if (!newName.trim()) {
      throw new Error('Family name cannot be empty');
    }
    this._name = newName.trim();
  }
}
