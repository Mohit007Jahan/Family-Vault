import {
  IDeviceRepository,
  ISecurityAuditRepository,
  Device,
  SecurityAuditEvent,
} from '@familyvault/domain';
import { UUID, DeviceTrustStatus } from '@familyvault/shared-types';

export interface SecurityStatusSummary {
  readonly totalDevices: number;
  readonly verifiedDevices: number;
  readonly unverifiedDevices: number;
  readonly securityScorePercent: number;
  readonly recommendations: string[];
}

export class SecurityCenterService {
  constructor(
    private readonly deviceRepo: IDeviceRepository,
    private readonly auditRepo: ISecurityAuditRepository
  ) {}

  async getTrustedDevices(): Promise<Device[]> {
    return this.deviceRepo.getAllTrustedDevices();
  }

  async verifyDevice(deviceId: UUID): Promise<void> {
    const device = await this.deviceRepo.findById(deviceId);
    if (device) {
      device.verify();
      await this.deviceRepo.save(device);
      await this.auditRepo.recordEvent({
        eventType: 'DEVICE_VERIFIED',
        severity: 'INFO',
        details: `Device ${device.deviceName} (${deviceId}) marked as VERIFIED`,
        occurredAtEpoch: Date.now(),
      });
    }
  }

  async revokeDevice(deviceId: UUID): Promise<void> {
    await this.deviceRepo.revokeDevice(deviceId);
    await this.auditRepo.recordEvent({
      eventType: 'DEVICE_REVOKED',
      severity: 'CRITICAL',
      details: `Device ${deviceId} was revoked by user`,
      occurredAtEpoch: Date.now(),
    });
  }

  async getRecentSecurityEvents(limit = 20): Promise<SecurityAuditEvent[]> {
    return this.auditRepo.getRecentEvents(limit);
  }

  async getSecurityStatusSummary(): Promise<SecurityStatusSummary> {
    const devices = await this.deviceRepo.getAllTrustedDevices();
    const verified = devices.filter(d => d.trustStatus === DeviceTrustStatus.VERIFIED).length;
    const unverified = devices.filter(d => d.trustStatus === DeviceTrustStatus.PROVISIONAL || d.trustStatus === DeviceTrustStatus.UNTRUSTED).length;

    const recommendations: string[] = [];
    if (unverified > 0) {
      recommendations.push(`You have ${unverified} unverified family device(s). Verify them using QR code scan.`);
    }
    recommendations.push('Keep biometric unlock active for your personal vault.');
    recommendations.push('Export an encrypted offline backup archive (.fvbackup) periodically.');

    const score = devices.length > 0 ? Math.round((verified / devices.length) * 100) : 100;

    return {
      totalDevices: devices.length,
      verifiedDevices: verified,
      unverifiedDevices: unverified,
      securityScorePercent: score,
      recommendations,
    };
  }
}
