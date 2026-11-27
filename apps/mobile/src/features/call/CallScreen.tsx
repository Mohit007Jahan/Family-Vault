import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  SafeAreaView,
  Animated,
  Vibration,
  StatusBar,
  ScrollView,
  Platform,
  Image,
  NativeModules,
  NativeEventEmitter,
  requireNativeComponent,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { CallState, CallType } from '@familyvault/shared-types';
import { ActiveCall, CallHistoryRecord } from '@familyvault/core';
import { SeasonalBackground } from '../../shared/components/SeasonalBackground';

// Animated waveform bar component for audio calls
const WaveBar: React.FC<{ delay: number; color: string }> = ({ delay, color }) => {
  const anim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 500 + delay * 100,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0.2,
          duration: 400 + delay * 80,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim, delay]);

  return (
    <Animated.View
      style={[
        styles.waveBar,
        { backgroundColor: color, transform: [{ scaleY: anim }] },
      ]}
    />
  );
};

// Pulsing ring animation for incoming calls
const PulseRing: React.FC<{ color: string }> = ({ color }) => {
  const pulse = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.timing(pulse, {
          toValue: 1.5,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 1200,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, opacity]);

  return (
    <Animated.View
      style={[
        styles.pulseRing,
        {
          borderColor: color,
          transform: [{ scale: pulse }],
          opacity,
        },
      ]}
    />
  );
};

const NativeVideoView = requireNativeComponent<any>('NativeVideoView');

// Pure Hardware-Accelerated Video Display (Zero Base64, 0% Flicker, 30 FPS)
const RemoteVideoDisplay: React.FC<{
  peerInitial: string;
  peerName: string;
  lang: string;
}> = React.memo(({ peerInitial, peerName, lang }) => {
  return (
    <View style={styles.remoteVideoBox}>
      {Platform.OS === 'android' ? (
        <NativeVideoView
          streamType="remote"
          style={StyleSheet.absoluteFillObject}
        />
      ) : null}
      <View
        style={{
          position: 'absolute',
          bottom: 14,
          left: 14,
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 12,
        }}
      >
        <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600' }}>
          📹 {peerName || (lang === 'bn' ? 'দূরবর্তী ভিডিও' : 'Remote Video')}
        </Text>
      </View>
    </View>
  );
});

// Pure Hardware-Accelerated PiP Display (Zero Base64, 0% Flicker)
const LocalPipDisplay: React.FC<{
  isCameraFront: boolean;
  onFlip: () => void;
  lang: string;
}> = React.memo(({ isCameraFront, onFlip, lang }) => {
  return (
    <TouchableOpacity
      style={styles.pipBox}
      activeOpacity={0.85}
      onPress={onFlip}
      accessibilityRole="button"
      accessibilityLabel="Flip camera"
    >
      {Platform.OS === 'android' ? (
        <NativeVideoView
          streamType="local"
          style={StyleSheet.absoluteFillObject}
        />
      ) : null}
      <View style={styles.pipFlipBadge}>
        <Text style={styles.pipFlipBadgeText}>🔄</Text>
      </View>
    </TouchableOpacity>
  );
});

export const CallScreen: React.FC = () => {
  const { services, lang, colors } = useApp();
  const [call, setCall] = useState<ActiveCall | null>(() => services.call.getCurrentCall());
  const [isHistoryModalVisible, setIsHistoryModalVisible] = useState(false);
  const [historyList, setHistoryList] = useState<CallHistoryRecord[]>([]);
  const isSwitchingVideoRef = useRef(false);
  const isFlippingCameraRef = useRef(false);

  const handleToggleVideo = useCallback(async () => {
    if (isSwitchingVideoRef.current) return;
    isSwitchingVideoRef.current = true;
    try {
      await services.call.toggleVideo();
    } finally {
      setTimeout(() => {
        isSwitchingVideoRef.current = false;
      }, 400);
    }
  }, [services]);

  const handleFlipCamera = useCallback(async () => {
    if (isFlippingCameraRef.current) return;
    isFlippingCameraRef.current = true;
    try {
      await services.call.flipCamera();
    } finally {
      setTimeout(() => {
        isFlippingCameraRef.current = false;
      }, 500);
    }
  }, [services]);

  const handleOpenHistory = useCallback(async () => {
    try {
      const h = await services.call.getCallHistory();
      setHistoryList(h);
      setIsHistoryModalVisible(true);
    } catch (e) {
      console.warn('[CallScreen] Error loading call history:', e);
    }
  }, [services]);

  useEffect(() => {
    const unsub = services.call.onCallChanged(c => {
      setCall(c);
    });
    return unsub;
  }, [services]);

  // Vibrate on incoming call
  useEffect(() => {
    if (call?.isIncoming && call.state === CallState.RINGING) {
      const pattern = [0, 500, 300, 500, 300, 500];
      Vibration.vibrate(pattern, true);
    } else {
      Vibration.cancel();
    }
    return () => Vibration.cancel();
  }, [call?.isIncoming, call?.state]);

  const handleAccept = useCallback(async () => {
    try {
      Vibration.cancel();
      await services.call.acceptCall();
    } catch (e) {
      console.warn('[CallScreen] Accept error:', e);
    }
  }, [services]);

  const handleDecline = useCallback(async () => {
    try {
      Vibration.cancel();
      await services.call.rejectCall();
    } catch (e) {
      console.warn('[CallScreen] Reject error:', e);
    }
  }, [services]);

  const handleEnd = useCallback(async () => {
    try {
      Vibration.cancel();
      setCall(null);
      await services.call.endCall();
    } catch (e) {
      console.warn('[CallScreen] End call error:', e);
      setCall(null);
    }
  }, [services]);

  const renderHistoryModal = () => (
    <Modal
      visible={isHistoryModalVisible}
      transparent={true}
      animationType="fade"
      onRequestClose={() => setIsHistoryModalVisible(false)}
    >
      <View style={styles.historyModalBackdrop}>
        <View style={[styles.historyModalCard, { backgroundColor: colors.surface }]}>
          <View style={styles.historyModalHeader}>
            <Text style={[styles.historyModalTitle, { color: colors.onSurface }]}>
              {lang === 'bn' ? '📋 কল ইতিহাস (লগ)' : '📋 Encrypted Call Logs'}
            </Text>
            <TouchableOpacity
              onPress={() => setIsHistoryModalVisible(false)}
              style={styles.historyCloseBtn}
            >
              <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 380 }}>
            {historyList.length === 0 ? (
              <View style={{ padding: 24, alignItems: 'center' }}>
                <Text style={{ color: colors.outline, fontSize: 14 }}>
                  {lang === 'bn' ? 'কোনো পূর্ববর্তী কল রেকর্ড নেই।' : 'No recent call records found.'}
                </Text>
              </View>
            ) : (
              historyList.map((h, idx) => (
                <View key={h.callId + '_' + idx} style={[styles.historyRow, { borderBottomColor: colors.outline }]}>
                  <Text style={styles.historyCallTypeIcon}>
                    {h.callType === CallType.VIDEO ? '📹' : '📞'}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.historyPeerName, { color: colors.onSurface }]}>
                      {h.peerName || 'Family Member'}
                    </Text>
                    <Text style={[styles.historyMetaText, { color: colors.outline }]}>
                      {new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {Math.floor(h.durationSeconds / 60)}m {h.durationSeconds % 60}s
                    </Text>
                  </View>
                  <View style={[
                    styles.historyStatusBadge,
                    {
                      backgroundColor:
                        h.status === 'COMPLETED' ? 'rgba(52, 211, 153, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                    }
                  ]}>
                    <Text style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: h.status === 'COMPLETED' ? '#34D399' : '#F87171'
                    }}>
                      {h.status}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
          <TouchableOpacity
            style={[styles.historyDoneBtn, { backgroundColor: colors.primary }]}
            onPress={() => setIsHistoryModalVisible(false)}
          >
            <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>
              {lang === 'bn' ? 'বন্ধ করুন' : 'Done'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  if (!call) return isHistoryModalVisible ? renderHistoryModal() : null;

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isVideo = call.callType === CallType.VIDEO;
  const isIncoming = call.isIncoming && call.state === CallState.RINGING;
  const isConnected = call.state === CallState.CONNECTED;
  const isEnding = call.state === CallState.ENDED || call.state === CallState.REJECTED;

  const peerInitial = call.peerName ? call.peerName.charAt(0).toUpperCase() : 'F';

  let statusText = '';
  let statusColor = '#94A3B8';
  switch (call.state) {
    case CallState.OFFERING:
      statusText = lang === 'bn' ? 'সংযোগ স্থাপন হচ্ছে...' : 'Connecting...';
      statusColor = '#FCD34D';
      break;
    case CallState.RINGING:
      statusText = call.isIncoming
        ? (lang === 'bn' ? '📲 ইনকামিং কল...' : '📲 Incoming Call...')
        : (lang === 'bn' ? '🔔 রিং হচ্ছে...' : '🔔 Ringing...');
      statusColor = '#60A5FA';
      break;
    case CallState.CONNECTED:
      statusText = formatDuration(call.durationSeconds);
      statusColor = '#34D399';
      break;
    case CallState.ENDED:
      statusText = lang === 'bn' ? 'কল সমাপ্ত' : 'Call Ended';
      statusColor = '#F87171';
      break;
    case CallState.REJECTED:
      statusText = lang === 'bn' ? 'কল বাতিল হয়েছে' : 'Call Declined';
      statusColor = '#F87171';
      break;
    default:
      statusText = '';
  }

  return (
    <Modal visible={!!call} animationType="slide" transparent={false} onRequestClose={handleEnd}>
      <StatusBar backgroundColor={colors.surface} barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <SeasonalBackground style={{ flex: 1 }} hideAtmosphere={true}>
        <SafeAreaView style={[styles.container, { backgroundColor: 'transparent' }]}>

          {/* Top Security Badge, History & Close Button */}
          <View style={styles.topBar}>
            <View style={styles.securityBadge}>
              <Text style={styles.securityBadgeText}>
                🔒 {isVideo ? 'E2EE Video' : 'E2EE Voice'} • P2P LAN
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                style={[
                  styles.historyTopBtn,
                  { backgroundColor: colors.isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)' },
                ]}
                onPress={handleOpenHistory}
                accessibilityRole="button"
                accessibilityLabel="Call history"
              >
                <Text style={styles.historyTopBtnText}>📋</Text>
              </TouchableOpacity>
              {isConnected ? (
                <View style={styles.timerBadge}>
                  <Text style={styles.timerBadgeText}>{formatDuration(call.durationSeconds)}</Text>
                </View>
              ) : null}
              <TouchableOpacity
                style={[
                  styles.closeCallBtn,
                  { backgroundColor: colors.isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)' },
                ]}
                onPress={handleEnd}
                accessibilityRole="button"
                accessibilityLabel="Dismiss call"
              >
                <Text style={[styles.closeCallBtnText, { color: colors.onSurface }]}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>

        {/* Main Content Area */}
        <View style={styles.mainArea}>
          {isVideo && isConnected ? (
            /* Video call layout */
            <View style={styles.videoArea}>
              {/* Isolated remote video display with 0ms fadeDuration */}
              <RemoteVideoDisplay
                peerInitial={peerInitial}
                peerName={call.peerName}
                lang={lang}
              />

              {/* Isolated local PiP with touch to flip */}
              <LocalPipDisplay
                isCameraFront={call.isCameraFront}
                onFlip={handleFlipCamera}
                lang={lang}
              />
            </View>
          ) : (
            /* Voice call / non-connected video */
            <View style={styles.voiceCenter}>
              {/* Avatar with pulse ring for incoming */}
              <View style={styles.avatarWrapper}>
                {isIncoming ? <PulseRing color="#60A5FA" /> : null}
                {isIncoming ? (
                  <Animated.View style={[styles.pulseRing, { borderColor: '#60A5FA', opacity: 0.3, transform: [{ scale: 1.2 }] }]} />
                ) : null}
                <View style={[styles.avatarCircle, { borderColor: isConnected ? '#34D399' : '#60A5FA' }]}>
                  <Text style={styles.avatarText}>{peerInitial}</Text>
                </View>
              </View>

              <Text style={[styles.peerName, { color: colors.isDark ? '#F1F5F9' : '#0F172A' }]}>
                {call.peerName || (lang === 'bn' ? 'পরিবারের সদস্য' : 'Family Member')}
              </Text>

              <Text style={[styles.statusText, { color: colors.isDark ? statusColor : (call.state === CallState.RINGING ? '#1D4ED8' : statusColor) }]}>
                {statusText}
              </Text>

              <Text style={[styles.encryptionLabel, { color: colors.outline }]}>
                🛡️ {lang === 'bn' ? 'এন্ড-টু-এন্ড এনক্রিপ্টেড • কোনো ক্লাউড নেই' : 'End-to-End Encrypted • Zero Cloud'}
              </Text>

              {/* Decorative Cultural Ribbon */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 10, opacity: 0.75 }}>
                <Text style={{ fontSize: 10, color: colors.primary + '80', letterSpacing: 2 }}>
                  {`~ ৹ ~ ${colors.seasonalFlowerSymbol || '🌸'} ~ ৹ ~ ${colors.seasonalSymbol || '☀️'} ~ ৹ ~ ${colors.seasonalFruitSymbol || '🥭'} ~ ৹ ~`}
                </Text>
              </View>

              {/* Live LAN Signaling State */}
              {call.state === CallState.RINGING && !call.isIncoming ? (
                <View style={{ alignItems: 'center', marginTop: 16, paddingHorizontal: 20 }}>
                  <Text style={{ fontSize: 13, color: colors.outline, textAlign: 'center', lineHeight: 18 }}>
                    {lang === 'bn'
                      ? '📡 পরিবারের ডিভাইসে P2P কল রিং হচ্ছে... অপর প্রান্ত উত্তর দিলে লাইভ অডিও সংযুক্ত হবে।'
                      : '📡 Ringing family device over secure LAN... Live audio connects once answered.'}
                  </Text>
                </View>
              ) : null}

              {/* Waveform for connected calls */}
              {isConnected && !call.isMuted ? (
                <View style={styles.waveformRow}>
                  {[0, 1, 2, 3, 4, 5, 6].map(i => (
                    <WaveBar key={i} delay={i} color={i % 2 === 0 ? '#34D399' : '#60A5FA'} />
                  ))}
                </View>
              ) : null}
              {isConnected && call.isMuted ? (
                <View style={styles.mutedBadge}>
                  <Text style={styles.mutedBadgeText}>🔇 {lang === 'bn' ? 'নীরব' : 'Muted'}</Text>
                </View>
              ) : null}
            </View>
          )}
        </View>

        {/* Call Controls */}
        <View style={styles.controlsArea}>
          {isIncoming ? (
            /* Incoming call actions */
            <View style={styles.incomingRow}>
              <View style={styles.incomingBtnWrapper}>
                <TouchableOpacity style={[styles.bigCallBtn, styles.declineCallBtn]} onPress={handleDecline} activeOpacity={0.8}>
                  <Text style={styles.bigCallBtnIcon}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.bigCallBtnLabel}>{lang === 'bn' ? 'বাতিল' : 'Decline'}</Text>
              </View>

              <View style={styles.incomingBtnWrapper}>
                <TouchableOpacity style={[styles.bigCallBtn, styles.acceptCallBtn]} onPress={handleAccept} activeOpacity={0.8}>
                  <Text style={styles.bigCallBtnIcon}>✆</Text>
                </TouchableOpacity>
                <Text style={styles.bigCallBtnLabel}>{lang === 'bn' ? 'গ্রহণ' : 'Accept'}</Text>
              </View>
            </View>
          ) : (
            <>
              {/* In-call action row */}
              {!isEnding && (
                <View style={styles.actionRow}>
                  <View style={styles.actionBtnWrapper}>
                    <TouchableOpacity
                      style={[
                        styles.circleBtn,
                        {
                          backgroundColor: colors.surfaceVariant,
                          borderColor: colors.outline,
                        },
                        call.isMuted && {
                          backgroundColor: colors.primary,
                          borderColor: colors.primaryContainer,
                        },
                      ]}
                      onPress={() => services.call.toggleMute()}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.circleBtnIcon}>{call.isMuted ? '🔇' : '🎙️'}</Text>
                    </TouchableOpacity>
                    <Text style={[styles.circleBtnLabel, { color: colors.onSurface }]}>
                      {call.isMuted ? (lang === 'bn' ? 'চালু' : 'Unmute') : (lang === 'bn' ? 'নীরব' : 'Mute')}
                    </Text>
                  </View>

                  <View style={styles.actionBtnWrapper}>
                    <TouchableOpacity
                      style={[
                        styles.circleBtn,
                        {
                          backgroundColor: colors.surfaceVariant,
                          borderColor: colors.outline,
                        },
                        call.isSpeaker && {
                          backgroundColor: colors.primary,
                          borderColor: colors.primaryContainer,
                        },
                      ]}
                      onPress={() => services.call.toggleSpeaker()}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.circleBtnIcon}>{call.isSpeaker ? '🔊' : '🔈'}</Text>
                    </TouchableOpacity>
                    <Text style={[styles.circleBtnLabel, { color: colors.onSurface }]}>{lang === 'bn' ? 'স্পিকার' : 'Speaker'}</Text>
                  </View>

                  <View style={styles.actionBtnWrapper}>
                    <TouchableOpacity
                      style={[
                        styles.circleBtn,
                        {
                          backgroundColor: colors.surfaceVariant,
                          borderColor: colors.outline,
                        },
                        call.isVideoEnabled && {
                          backgroundColor: colors.primary,
                          borderColor: colors.primaryContainer,
                        },
                      ]}
                      onPress={handleToggleVideo}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.circleBtnIcon}>{call.isVideoEnabled ? '📹' : '📵'}</Text>
                    </TouchableOpacity>
                    <Text style={[styles.circleBtnLabel, { color: colors.onSurface }]}>{lang === 'bn' ? 'ভিডিও' : 'Video'}</Text>
                  </View>

                  {call.isVideoEnabled ? (
                    <View style={styles.actionBtnWrapper}>
                      <TouchableOpacity
                        style={[
                          styles.circleBtn,
                          {
                            backgroundColor: colors.surfaceVariant,
                            borderColor: colors.outline,
                          },
                        ]}
                        onPress={handleFlipCamera}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.circleBtnIcon}>🔄</Text>
                      </TouchableOpacity>
                      <Text style={[styles.circleBtnLabel, { color: colors.onSurface }]}>{lang === 'bn' ? 'ফ্লিপ' : 'Flip'}</Text>
                    </View>
                  ) : null}
                </View>
              )}

              {/* End Call */}
              <TouchableOpacity
                style={[styles.endCallBtn, isEnding && styles.endCallBtnDisabled]}
                onPress={handleEnd}
                disabled={isEnding}
                activeOpacity={0.85}
              >
                <Text style={styles.endCallIcon}>✆</Text>
                <Text style={styles.endCallLabel}>
                  {isEnding
                    ? (lang === 'bn' ? 'সমাপ্ত হচ্ছে...' : 'Ending...')
                    : (lang === 'bn' ? 'কল শেষ করুন' : 'End Call')}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </SafeAreaView>
      </SeasonalBackground>
      {renderHistoryModal()}
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#050D1A',
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  securityBadge: {
    backgroundColor: 'rgba(3, 105, 161, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  securityBadgeText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  timerBadge: {
    backgroundColor: 'rgba(52, 211, 153, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  timerBadgeText: {
    color: '#34D399',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  mainArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  voiceCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingHorizontal: 24,
  },
  avatarWrapper: {
    position: 'relative',
    width: 140,
    height: 140,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  pulseRing: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
  },
  avatarCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#1D4ED8',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    elevation: 12,
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 52,
    fontWeight: '900',
    includeFontPadding: false,
  },
  peerName: {
    color: '#F1F5F9',
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  statusText: {
    fontSize: 17,
    fontWeight: '600',
    marginBottom: 12,
    letterSpacing: 0.2,
  },
  encryptionLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 24,
    textAlign: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    gap: 5,
    marginTop: 8,
  },
  waveBar: {
    width: 5,
    height: 32,
    borderRadius: 3,
  },
  mutedBadge: {
    backgroundColor: 'rgba(220, 38, 38, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.4)',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
    marginTop: 12,
  },
  mutedBadgeText: {
    color: '#F87171',
    fontSize: 13,
    fontWeight: '700',
  },

  /* Video area */
  videoArea: {
    flex: 1,
    width: '100%',
    position: 'relative',
    marginVertical: 8,
    paddingHorizontal: 16,
  },
  remoteVideoBox: {
    flex: 1,
    backgroundColor: '#0F172A',
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  remoteAvatarInVideo: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#1D4ED8',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  remoteAvatarTextLarge: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '800',
  },
  remoteVideoLabel: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  remoteVideoSub: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '500',
  },
  pipBox: {
    position: 'absolute',
    top: 16,
    right: 28,
    width: 88,
    height: 124,
    backgroundColor: '#0F172A',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#38BDF8',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  pipLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  pipFlipBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 10,
    width: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pipFlipBadgeText: {
    fontSize: 11,
  },

  /* Controls */
  controlsArea: {
    paddingHorizontal: 24,
    paddingBottom: 32,
    gap: 20,
  },

  /* Incoming call buttons */
  incomingRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginBottom: 16,
  },
  incomingBtnWrapper: {
    alignItems: 'center',
    gap: 8,
  },
  bigCallBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  declineCallBtn: {
    backgroundColor: '#DC2626',
    shadowColor: '#DC2626',
  },
  acceptCallBtn: {
    backgroundColor: '#16A34A',
    shadowColor: '#16A34A',
  },
  bigCallBtnIcon: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
  },
  bigCallBtnLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },

  /* In-call control row */
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
  },
  actionBtnWrapper: {
    alignItems: 'center',
    gap: 6,
  },
  circleBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  circleBtnActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#60A5FA',
  },
  circleBtnIcon: {
    fontSize: 24,
  },
  circleBtnLabel: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
  },
  endCallBtn: {
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 32,
    gap: 10,
    elevation: 6,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
  },
  endCallBtnDisabled: {
    backgroundColor: '#7F1D1D',
    elevation: 0,
    shadowOpacity: 0,
  },
  endCallIcon: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    transform: [{ rotate: '135deg' }],
  },
  endCallLabel: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  closeCallBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeCallBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  simConnectBtn: {
    marginTop: 18,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 20,
    backgroundColor: 'rgba(52, 211, 153, 0.15)',
    borderWidth: 1,
    borderColor: '#34D399',
  },
  simConnectBtnText: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '700',
  },
  historyTopBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  historyTopBtnText: {
    fontSize: 16,
  },
  historyModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  historyModalCard: {
    width: '100%',
    borderRadius: 20,
    padding: 20,
    maxHeight: '80%',
    elevation: 8,
  },
  historyModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(150, 150, 150, 0.2)',
  },
  historyModalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  historyCloseBtn: {
    padding: 6,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  historyCallTypeIcon: {
    fontSize: 20,
  },
  historyPeerName: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  historyMetaText: {
    fontSize: 12,
  },
  historyStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  historyDoneBtn: {
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
});
