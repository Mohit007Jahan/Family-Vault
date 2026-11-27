import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Share,
  Image,
  ScrollView,
  Platform,
  Alert,
} from 'react-native';
import { FamilyInviteTokenPayload } from '@familyvault/shared-types';
import { useApp } from '../../app/AppProvider';
import { FamilyVaultLogo } from './FamilyVaultLogo';

interface InviteShareModalProps {
  visible: boolean;
  invitePayload: FamilyInviteTokenPayload | null;
  onClose: () => void;
  onRegenerate?: () => void;
}

export const InviteShareModal: React.FC<InviteShareModalProps> = ({
  visible,
  invitePayload,
  onClose,
  onRegenerate,
}) => {
  const { colors, services, lang } = useApp();
  const [secondsRemaining, setSecondsRemaining] = useState<number>(15 * 60);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [showCryptoDetails, setShowCryptoDetails] = useState(false);

  // Live countdown timer
  useEffect(() => {
    if (!visible || !invitePayload) return;

    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((invitePayload.expiresAt - Date.now()) / 1000));
      setSecondsRemaining(diff);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [visible, invitePayload]);

  if (!invitePayload) return null;

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const isExpired = secondsRemaining <= 0;
  const isUrgent = secondsRemaining < 180 && !isExpired; // Under 3 mins

  const formattedTime = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  const getShareMessage = () => {
    return services.invite.formatShareMessage(invitePayload, lang);
  };

  const handleShare = async () => {
    try {
      await Share.share({
        title: `FamilyVault Invite - ${invitePayload.familyName}`,
        message: getShareMessage(),
      });
    } catch (err: any) {
      console.warn('Share error:', err);
    }
  };

  const handleCopyPassToken = async () => {
    try {
      const passToken = services.invite.encodeInvitePass(invitePayload);
      const { NativeModules } = require('react-native');
      if (NativeModules.NativeStorageModule?.copyToClipboard) {
        await NativeModules.NativeStorageModule.copyToClipboard(passToken);
      }
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 3000);
    } catch (e: any) {
      Alert.alert('Copy Failed', e.message || 'Could not copy pass token');
    }
  };

  const handleQuickCopy = async () => {
    try {
      const { NativeModules } = require('react-native');
      if (NativeModules.NativeStorageModule?.copyToClipboard) {
        const copied = await NativeModules.NativeStorageModule.copyToClipboard(invitePayload.inviteNonce);
        if (copied !== false) {
          setCopiedFeedback(true);
          setTimeout(() => setCopiedFeedback(false), 3000);
        } else {
          Alert.alert('Copy Failed', 'Could not copy to clipboard');
        }
      } else {
        setCopiedFeedback(true);
        setTimeout(() => setCopiedFeedback(false), 3000);
      }
    } catch (e: any) {
      Alert.alert('Copy Failed', e.message || 'Could not copy to clipboard');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <FamilyVaultLogo size="sm" />
              <View>
                <Text style={[styles.title, { color: colors.onSurface }]}>Family Invitation</Text>
                <Text style={[styles.subTitle, { color: colors.primary }]}>
                  {invitePayload.familyName}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.surfaceVariant }]}>
              <Text style={[styles.closeBtnText, { color: colors.onSurface }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Description */}
            <Text style={[styles.description, { color: colors.onSurface }]}>
              Share this single-use, cryptographically signed invitation code to securely pair another
              family device over your private network.
            </Text>

            {/* Code Box */}
            <View
              style={[
                styles.codeCard,
                {
                  backgroundColor: colors.surfaceVariant,
                  borderColor: isExpired ? colors.error : isUrgent ? colors.outline : colors.primary,
                },
              ]}
            >
              <Text style={[styles.codeLabel, { color: colors.outline }]}>ONE-TIME PAIRING PIN</Text>
              <Text
                selectable
                style={[
                  styles.codeText,
                  {
                    color: isExpired ? colors.outline : colors.primary,
                    textDecorationLine: isExpired ? 'line-through' : 'none',
                  },
                ]}
              >
                {invitePayload.inviteNonce}
              </Text>

              {/* Countdown Pill */}
              <View
                style={[
                  styles.timerBadge,
                  {
                    backgroundColor: isExpired
                      ? colors.surfaceVariant
                      : isUrgent
                      ? colors.primaryContainer
                      : colors.primaryContainer,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.timerText,
                    {
                      color: isExpired
                        ? colors.error
                        : isUrgent
                        ? colors.onPrimaryContainer
                        : colors.onPrimaryContainer,
                    },
                  ]}
                >
                  {isExpired
                    ? '⛔ Invite Expired'
                    : `⏱️ ${formattedTime} remaining (Valid for 15m)`}
                </Text>
              </View>
            </View>

            {/* Feedback badge */}
            {copiedFeedback ? (
              <View style={[styles.feedbackBanner, { backgroundColor: colors.primaryContainer }]}>
                <Text style={[styles.feedbackText, { color: colors.onPrimaryContainer }]}>
                  ✓ Copied to clipboard / ready to share!
                </Text>
              </View>
            ) : null}

            {/* Action Buttons */}
            <View style={styles.btnStack}>
              {!isExpired ? (
                <>
                  <TouchableOpacity
                    style={[styles.primaryShareBtn, { backgroundColor: colors.primary }]}
                    onPress={handleShare}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.primaryShareBtnText, { color: colors.onPrimary }]}>
                      📤 Share via WhatsApp / SMS / Apps
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.secondaryCopyBtn,
                      { borderColor: colors.primary, backgroundColor: colors.surface },
                    ]}
                    onPress={handleCopyPassToken}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.secondaryCopyBtnText, { color: colors.primary }]}>
                      🔗 Copy 1-Tap Pass Token (fvpass://)
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.secondaryCopyBtn,
                      { borderColor: colors.outline, backgroundColor: colors.surfaceVariant },
                    ]}
                    onPress={handleQuickCopy}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.secondaryCopyBtnText, { color: colors.onSurface }]}>
                      📋 Quick Copy PIN ({invitePayload.inviteNonce})
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  style={[styles.primaryShareBtn, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    if (onRegenerate) {
                      onRegenerate();
                    } else {
                      onClose();
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.primaryShareBtnText, { color: colors.onPrimary }]}>
                    🔄 Regenerate 15-Minute Invite
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Instructions */}
            <View style={[styles.instructionsBox, { backgroundColor: colors.surfaceVariant }]}>
              <Text style={[styles.instTitle, { color: colors.onSurface }]}>How your family member joins:</Text>
              <Text style={[styles.instStep, { color: colors.onSurface }]}>
                1. Open FamilyVault on their phone.
              </Text>
              <Text style={[styles.instStep, { color: colors.onSurface }]}>
                2. Tap "Join Existing Family with Invite Code".
              </Text>
              <Text style={[styles.instStep, { color: colors.onSurface }]}>
                3. Enter PIN <Text style={{ fontWeight: 'bold' }}>{invitePayload.inviteNonce}</Text>.
              </Text>
            </View>

            {/* Cryptographic Verification Toggle */}
            <TouchableOpacity
              onPress={() => setShowCryptoDetails(!showCryptoDetails)}
              style={styles.detailsToggle}
            >
              <Text style={[styles.detailsToggleText, { color: colors.primary }]}>
                {showCryptoDetails ? '▾ Hide Security Verification' : '▸ View Cryptographic Audit Proof'}
              </Text>
            </TouchableOpacity>

            {showCryptoDetails ? (
              <View style={[styles.cryptoDetailsBox, { borderColor: colors.outline, backgroundColor: colors.surfaceVariant }]}>
                <Text style={[styles.cryptoField, { color: colors.outline }]}>
                  <Text style={[styles.cryptoLabel, { color: colors.onSurface }]}>Owner Key: </Text>
                  {invitePayload.ownerIdentityKey.slice(0, 24)}...
                </Text>
                <Text style={[styles.cryptoField, { color: colors.outline }]}>
                  <Text style={[styles.cryptoLabel, { color: colors.onSurface }]}>Ed25519 Sig: </Text>
                  {invitePayload.signature.slice(0, 24)}...
                </Text>
                <Text style={[styles.cryptoField, { color: colors.outline }]}>
                  <Text style={[styles.cryptoLabel, { color: colors.onSurface }]}>Issued: </Text>
                  {new Date(invitePayload.issuedAt).toLocaleTimeString()}
                </Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Footer Close */}
          <TouchableOpacity style={[styles.footerClose, { borderTopColor: colors.surfaceVariant }]} onPress={onClose}>
            <Text style={[styles.footerCloseText, { color: colors.onSurface }]}>Done / বন্ধ করুন</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    maxHeight: '85%',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    width: 38,
    height: 38,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  scrollContent: {
    paddingBottom: 8,
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
    opacity: 0.85,
    marginBottom: 16,
  },
  codeCard: {
    borderRadius: 18,
    borderWidth: 2,
    padding: 16,
    alignItems: 'center',
    marginBottom: 14,
  },
  codeLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  codeText: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 3,
    marginVertical: 4,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  timerBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    marginTop: 8,
  },
  timerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  feedbackBanner: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 12,
    alignItems: 'center',
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
  },
  btnStack: {
    gap: 10,
    marginBottom: 16,
  },
  primaryShareBtn: {
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryShareBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryCopyBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  secondaryCopyBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  instructionsBox: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  instTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  instStep: {
    fontSize: 12,
    lineHeight: 18,
    opacity: 0.9,
    marginVertical: 1,
  },
  detailsToggle: {
    paddingVertical: 8,
    alignItems: 'center',
    marginBottom: 8,
    minHeight: 36,
  },
  detailsToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cryptoDetailsBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 8,
  },
  cryptoField: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginVertical: 2,
  },
  cryptoLabel: {
    fontWeight: '700',
  },
  footerClose: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
    minHeight: 44,
  },
  footerCloseText: {
    fontSize: 14,
    fontWeight: '600',
    opacity: 0.8,
  },
});
