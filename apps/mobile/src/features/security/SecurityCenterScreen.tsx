import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { Device, SecurityAuditEvent } from '@familyvault/domain';
import { SecurityStatusSummary } from '@familyvault/core';
import { DeviceTrustStatus, FamilyInviteTokenPayload } from '@familyvault/shared-types';
import { InviteShareModal } from '../../shared/components/InviteShareModal';

export const SecurityCenterScreen: React.FC = () => {
  const { services, colors, lang } = useApp();

  const [devices, setDevices] = useState<Device[]>([]);
  const [summary, setSummary] = useState<SecurityStatusSummary | null>(null);
  const [auditEvents, setAuditEvents] = useState<SecurityAuditEvent[]>([]);
  const [invitePayload, setInvitePayload] = useState<FamilyInviteTokenPayload | null>(null);
  const [isInviteShareModalVisible, setIsInviteShareModalVisible] = useState(false);

  // Join family modal
  const [isJoinModalVisible, setIsJoinModalVisible] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  const loadSecurityState = async () => {
    try {
      const [devList, sum, audits] = await Promise.all([
        services.securityCenter.getTrustedDevices(),
        services.securityCenter.getSecurityStatusSummary(),
        services.securityCenter.getRecentSecurityEvents(10),
      ]);
      setDevices(devList || []);
      setSummary(sum || null);
      setAuditEvents(audits || []);
    } catch (e: any) {
      console.warn('Load security state error:', e.message);
    }
  };

  useEffect(() => {
    loadSecurityState();
    // Load and restore any active unexpired 15-minute family invite across screens
    try {
      const active = (services.invite as any)?.getCurrentActiveInvite?.();
      if (active && Date.now() < active.expiresAt) {
        setInvitePayload(active);
      }
    } catch {}
    let unsub: (() => void) | undefined;
    if (typeof (services.securityCenter as any).addChangeListener === 'function') {
      unsub = (services.securityCenter as any).addChangeListener(() => {
        loadSecurityState();
      });
    }
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [services.securityCenter]);

  const handleVerifyDevice = (device: Device) => {
    const fingerprint = (device.id || 'unknown').slice(0, 16);
    Alert.alert(
      'Verify Device Identity',
      `Device: ${device.deviceName}\nKey Fingerprint:\n${fingerprint}...\n\nHave you verified this security fingerprint in person or via telephone with the device owner?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm & Trust',
          onPress: async () => {
            try {
              await services.securityCenter.verifyDevice(device.id);
              await loadSecurityState();
              Alert.alert('Device Verified', 'Cryptographic fingerprint confirmed.');
            } catch (e: any) {
              Alert.alert('Verify Error', e.message);
            }
          },
        },
      ]
    );
  };

  const handleRevokeDevice = async (deviceId: string) => {
    Alert.alert(
      'Revoke Device',
      'Revoking this device will rotate all group encryption keys immediately. The device will be permanently barred.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await services.securityCenter.revokeDevice(deviceId);
              await loadSecurityState();
            } catch (e: any) {
              Alert.alert('Revoke Error', e.message);
            }
          },
        },
      ]
    );
  };

  const handleGenerateInvite = async (forceRegenerate = false) => {
    try {
      const invite = await services.invite.generateInviteToken(forceRegenerate);
      setInvitePayload(invite);
      setIsInviteShareModalVisible(true);
    } catch (e: any) {
      Alert.alert('Invite Error', e.message);
    }
  };

  const handleJoinFamily = async () => {
    const trimmed = joinCodeInput.trim();
    if (!trimmed) {
      Alert.alert('Code Required', 'Please enter a 15-minute family invite PIN (e.g. FV-8K2-4M9).');
      return;
    }
    try {
      const user = await services.userRepo.getCurrentUser();
      await services.auth.joinFamilyWithInvite({
        fullName: user?.fullName || 'Family Member',
        familyNickname: user?.familyNickname || 'Member',
        inviteNonce: trimmed,
      });
      setIsJoinModalVisible(false);
      setJoinCodeInput('');
      await loadSecurityState();
      Alert.alert('Joined Family', 'Your device is now securely paired with the family network.');
    } catch (e: any) {
      Alert.alert('Join Error', e.message || 'Invalid or expired invite PIN.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <FlatList
        data={devices}
        keyExtractor={item => item.id}
        ListHeaderComponent={
          <>
            {/* Security Score Banner */}
            <View style={[styles.scoreCard, { backgroundColor: colors.surface }]}>
              <View style={styles.scoreRow}>
                <View>
                  <Text style={[styles.scoreTitle, { color: colors.onSurface }]}>Security Health</Text>
                  <Text style={[styles.scoreSubtitle, { color: colors.outline }]}>
                    {summary?.verifiedDevices || 0} of {summary?.totalDevices || 0} devices verified
                  </Text>
                </View>
                <View style={[styles.scoreBadge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.scoreNumber, { color: colors.onPrimary }]}>
                    {summary?.securityScorePercent ?? 0}%
                  </Text>
                </View>
              </View>

              {/* Action Buttons Row: Generate Invite & Join Family */}
              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  style={[styles.inviteBtn, { backgroundColor: colors.primaryContainer }]}
                  onPress={() => handleGenerateInvite(false)}
                >
                  <Text style={[styles.inviteBtnText, { color: colors.onPrimaryContainer }]}>
                    🎟️ {lang === 'bn' ? 'আমন্ত্রণ কোড তৈরি' : 'Generate Invite'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.inviteBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => setIsJoinModalVisible(true)}
                >
                  <Text style={[styles.inviteBtnText, { color: colors.onSurface }]}>
                    🔗 {lang === 'bn' ? 'কোড দিয়ে যোগ দিন' : 'Join with Code'}
                  </Text>
                </TouchableOpacity>
              </View>

              {invitePayload ? (
                <TouchableOpacity
                  style={[styles.inviteDisplay, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => setIsInviteShareModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.inviteTokenTitle, { color: colors.onSurface }]}>
                    🎟️ {lang === 'bn' ? 'সক্রিয় আমন্ত্রণ কোড (শেয়ার করতে ট্যাপ করুন)' : 'Active Invite PIN (Tap to Share)'}
                  </Text>
                  <Text style={[styles.inviteTokenCode, { color: colors.primary }]}>
                    {invitePayload.inviteNonce}
                  </Text>
                  <Text style={[styles.inviteTokenSub, { color: colors.outline }]}>
                    {lang === 'bn'
                      ? 'হোয়াটসঅ্যাপ, এসএমএস অথবা কিউআর কোডে শেয়ার করতে ট্যাপ করুন।'
                      : 'Tap here to open 1-click WhatsApp/SMS share sheet.'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Trusted Devices Section Header */}
            <Text style={[styles.sectionHeader, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'পারিবারিক বিশ্বস্ত ডিভাইসসমূহ' : 'Trusted Family Devices'}
            </Text>
          </>
        }
        renderItem={({ item }) => (
          <View style={[styles.deviceCard, { backgroundColor: colors.surface }]}>
            <Text style={styles.deviceIcon}>📱</Text>
            <View style={styles.deviceInfo}>
              <Text style={[styles.deviceName, { color: colors.onSurface }]}>{item.deviceName}</Text>
              <Text style={[styles.deviceFingerprint, { color: colors.outline }]}>
                ID: {item.id?.slice(0, 12) ?? 'Unknown'}... • {item.platform}
              </Text>
              <Text
                style={[
                  styles.trustBadge,
                  item.trustStatus === DeviceTrustStatus.VERIFIED
                    ? { color: colors.primary, backgroundColor: colors.primaryContainer }
                    : { color: colors.outline, backgroundColor: colors.surfaceVariant },
                ]}
              >
                {item.trustStatus}
              </Text>
            </View>

            <View style={styles.actionCol}>
              {item.trustStatus !== DeviceTrustStatus.VERIFIED && item.trustStatus !== DeviceTrustStatus.REVOKED ? (
                <TouchableOpacity
                  style={[styles.verifyBtn, { backgroundColor: colors.primary }]}
                  onPress={() => handleVerifyDevice(item)}
                >
                  <Text style={[styles.verifyBtnText, { color: colors.onPrimary }]}>Verify</Text>
                </TouchableOpacity>
              ) : null}
              {item.trustStatus !== DeviceTrustStatus.REVOKED ? (
                <TouchableOpacity
                  style={[styles.revokeBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => handleRevokeDevice(item.id)}
                >
                  <Text style={[styles.revokeBtnText, { color: colors.error }]}>Revoke</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyDeviceContainer}>
            <Text style={[styles.emptyDeviceText, { color: colors.outline }]}>
              {lang === 'bn' ? 'কোনো বিশ্বস্ত ডিভাইস তালিকাভুক্ত নেই' : 'No trusted devices paired yet'}
            </Text>
          </View>
        }
        ListFooterComponent={
          <View style={styles.auditContainer}>
            <Text style={[styles.sectionHeader, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'নিরাপত্তা নিরীক্ষা লগ' : 'Recent Security Audit Events'}
            </Text>
            {!auditEvents || auditEvents.length === 0 ? (
              <Text style={[styles.emptyAuditText, { color: colors.outline }]}>No audit events recorded</Text>
            ) : (
              auditEvents.map(ev => (
                <View key={ev?.id || Math.random().toString()} style={[styles.auditRow, { backgroundColor: colors.surface }]}>
                  <Text style={[styles.auditEvent, { color: colors.onSurface }]}>{ev?.eventType || 'Event'}</Text>
                  <Text style={[styles.auditDetail, { color: colors.outline }]}>{ev?.details || ''}</Text>
                  <Text style={[styles.auditTime, { color: colors.outline }]}>
                    {ev?.occurredAtEpoch ? new Date(ev.occurredAtEpoch).toLocaleTimeString() : 'Unknown time'}
                  </Text>
                </View>
              ))
            )}
          </View>
        }
      />

      {/* Join Family Modal */}
      <Modal visible={isJoinModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              🔗 {lang === 'bn' ? 'পারিবারিক নেটওয়ার্কে যোগ দিন' : 'Join Existing Family'}
            </Text>
            <Text style={[styles.modalSub, { color: colors.outline }]}>
              {lang === 'bn'
                ? 'পরিবারের সদস্যের দেওয়া ১৫ মিনিটের ওয়ান-টাইম আমন্ত্রণ পিন কোডটি নিচে লিখুন।'
                : 'Enter the 15-minute single-use invite PIN (e.g. FV-8K2-4M9) generated by a family device.'}
            </Text>

            <TextInput
              style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
              placeholder="e.g. FV-8K2-4M9"
              placeholderTextColor={colors.outline}
              value={joinCodeInput}
              onChangeText={setJoinCodeInput}
              autoCapitalize="characters"
              autoCorrect={false}
            />

            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsJoinModalVisible(false)}
              >
                <Text style={[styles.cancelBtnText, { color: colors.outline }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, { backgroundColor: colors.primary }]}
                onPress={handleJoinFamily}
              >
                <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>Join Family</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modern 1-Tap Invite Share Sheet */}
      <InviteShareModal
        visible={isInviteShareModalVisible}
        invitePayload={invitePayload}
        onClose={() => setIsInviteShareModalVisible(false)}
        onRegenerate={() => handleGenerateInvite(true)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 14,
  },
  scoreCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderTopWidth: 4,
    marginBottom: 16,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  scoreTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  scoreSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  scoreBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNumber: {
    fontWeight: '800',
    fontSize: 15,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inviteBtn: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  inviteBtnText: {
    fontWeight: '700',
    fontSize: 12,
  },
  inviteDisplay: {
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  inviteTokenTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  inviteTokenCode: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
    marginVertical: 4,
  },
  inviteTokenSub: {
    fontSize: 10,
    textAlign: 'center',
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
    marginTop: 6,
  },
  deviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderTopWidth: 2.5,
    marginBottom: 8,
    minHeight: 64,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  deviceIcon: {
    fontSize: 24,
    marginRight: 10,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 14,
    fontWeight: '600',
  },
  deviceFingerprint: {
    fontSize: 11,
    marginTop: 2,
  },
  trustBadge: {
    fontSize: 9,
    fontWeight: '700',
    marginTop: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  actionCol: {
    gap: 6,
  },
  verifyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  verifyBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  revokeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  revokeBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyDeviceContainer: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyDeviceText: {
    fontSize: 13,
  },
  auditContainer: {
    marginTop: 16,
    marginBottom: 30,
  },
  emptyAuditText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  auditRow: {
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
  },
  auditEvent: {
    fontSize: 12,
    fontWeight: '700',
  },
  auditDetail: {
    fontSize: 11,
    marginTop: 2,
  },
  auditTime: {
    fontSize: 10,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  modalSub: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 16,
    minHeight: 44,
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontWeight: '700',
  },
  submitBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  submitBtnText: {
    fontWeight: '700',
  },
});
