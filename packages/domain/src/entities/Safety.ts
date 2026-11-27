import { UUID, EpochTimestamp, LocationShareDuration } from '@familyvault/shared-types';

export interface GPSCoordinate {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMeters: number;
  readonly altitudeMeters?: number;
  readonly speedMetersPerSec?: number;
  readonly headingDegrees?: number;
}

export interface LocationShareProps {
  readonly id: UUID;
  readonly senderUserId: UUID;
  readonly senderDeviceId: UUID;
  senderUserName?: string;
  readonly recipientUserIds: UUID[];
  readonly duration: LocationShareDuration;
  readonly startedAtEpoch: EpochTimestamp;
  readonly expiresAtEpoch: EpochTimestamp;
  latestCoordinate?: GPSCoordinate;
  batteryPercentage?: number;
  isActive: boolean;
  revokedAtEpoch?: EpochTimestamp;
}

export class LocationShare {
  constructor(public readonly props: LocationShareProps) {}

  get id(): UUID { return this.props.id; }
  get senderUserId(): UUID { return this.props.senderUserId; }
  get senderUserName(): string | undefined { return this.props.senderUserName; }
  get duration(): LocationShareDuration { return this.props.duration; }
  get latestCoordinate(): GPSCoordinate | undefined { return this.props.latestCoordinate; }
  get batteryPercentage(): number | undefined { return this.props.batteryPercentage; }
  get isActive(): boolean {
    if (!this.props.isActive) return false;
    if (this.props.duration !== LocationShareDuration.UNTIL_DISABLED) {
      return Date.now() < this.props.expiresAtEpoch;
    }
    return true;
  }

  updateCoordinate(coord: GPSCoordinate, battery?: number): void {
    if (!this.isActive) {
      throw new Error('Cannot update coordinates on an inactive location share');
    }
    this.props.latestCoordinate = coord;
    this.props.batteryPercentage = battery;
  }

  stop(): void {
    this.props.isActive = false;
    this.props.revokedAtEpoch = Date.now();
  }
}

export interface EmergencyEventProps {
  readonly id: UUID;
  readonly senderUserId: UUID;
  readonly senderDeviceId: UUID;
  senderName?: string;
  readonly triggeredAtEpoch: EpochTimestamp;
  readonly coordinate: GPSCoordinate;
  readonly batteryPercentage: number;
  readonly recipientUserIds: UUID[];
  isResolved: boolean;
  resolvedAtEpoch?: EpochTimestamp;
}

export class EmergencyEvent {
  constructor(public readonly props: EmergencyEventProps) {}

  get id(): UUID { return this.props.id; }
  get senderUserId(): UUID { return this.props.senderUserId; }
  get senderDeviceId(): UUID { return this.props.senderDeviceId; }
  get senderName(): string | undefined { return this.props.senderName; }
  get triggeredAtEpoch(): EpochTimestamp { return this.props.triggeredAtEpoch; }
  get coordinate(): GPSCoordinate { return this.props.coordinate; }
  get batteryPercentage(): number { return this.props.batteryPercentage; }
  get recipientUserIds(): readonly UUID[] { return this.props.recipientUserIds; }
  get isResolved(): boolean { return this.props.isResolved; }

  resolve(): void {
    this.props.isResolved = true;
    this.props.resolvedAtEpoch = Date.now();
  }
}
