import { UUID, EpochTimestamp, FamilyRole } from '@familyvault/shared-types';

export interface MedicalInfo {
  bloodGroup?: string;
  allergies?: string;
  medications?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyNotes?: string;
}

export interface UserProps {
  readonly id: UUID;
  fullName: string;
  familyNickname: string;
  email?: string;
  avatarUri?: string;
  medicalInfo?: MedicalInfo;
  readonly createdAt: EpochTimestamp;
  updatedAt: EpochTimestamp;
}

export class User {
  private readonly _id: UUID;
  private _fullName: string;
  private _familyNickname: string;
  private _email?: string;
  private _avatarUri?: string;
  private _medicalInfo?: MedicalInfo;
  private readonly _createdAt: EpochTimestamp;
  private _updatedAt: EpochTimestamp;

  constructor(props: UserProps) {
    if (!props.fullName.trim()) {
      throw new Error('User full name cannot be blank');
    }
    if (!props.familyNickname.trim()) {
      throw new Error('Family nickname cannot be blank');
    }
    this._id = props.id;
    this._fullName = props.fullName.trim();
    this._familyNickname = props.familyNickname.trim();
    this._email = props.email?.toLowerCase().trim();
    this._avatarUri = props.avatarUri;
    this._medicalInfo = props.medicalInfo;
    this._createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  get id(): UUID { return this._id; }
  get fullName(): string { return this._fullName; }
  get familyNickname(): string { return this._familyNickname; }
  get email(): string | undefined { return this._email; }
  get avatarUri(): string | undefined { return this._avatarUri; }
  get medicalInfo(): MedicalInfo | undefined { return this._medicalInfo; }
  get createdAt(): EpochTimestamp { return this._createdAt; }
  get updatedAt(): EpochTimestamp { return this._updatedAt; }

  updateProfile(fullName: string, nickname: string, avatarUri?: string): void {
    if (!fullName.trim() || !nickname.trim()) {
      throw new Error('Full name and nickname cannot be empty');
    }
    this._fullName = fullName.trim();
    this._familyNickname = nickname.trim();
    if (avatarUri !== undefined) {
      this._avatarUri = avatarUri;
    }
    this._updatedAt = Date.now();
  }

  updateMedicalInfo(info: MedicalInfo): void {
    this._medicalInfo = info;
    this._updatedAt = Date.now();
  }
}
