import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { useApp } from '../../app/AppProvider';

export const ConnectionBadge: React.FC = () => {
  const { services, colors, lang } = useApp();
  const [summary, setSummary] = useState(() => services.transport.getNetworkSummary());
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    const updateSummary = () => {
      try {
        const next = services.transport.getNetworkSummary();
        setSummary(prev => {
          if (
            prev.hardwareType === next.hardwareType &&
            prev.peerCount === next.peerCount &&
            prev.statusText === next.statusText &&
            prev.statusTextBn === next.statusTextBn
          ) {
            return prev;
          }
          return next;
        });
      } catch {}
    };

    updateSummary();

    // Event-driven listener on peer discovery
    const unsub = services.transport.onPeerDiscovered(() => {
      updateSummary();
    });

    let unsubChange: (() => void) | null = null;
    if (typeof (services.transport as any).addChangeListener === 'function') {
      unsubChange = (services.transport as any).addChangeListener(() => {
        updateSummary();
      });
    }

    // Reduced 10-second fallback interval with shallow comparison to avoid re-renders
    const interval = setInterval(updateSummary, 10000);

    return () => {
      unsub();
      if (unsubChange) unsubChange();
      clearInterval(interval);
    };
  }, [services]);

  let dotColor = colors.outline;
  let badgeBorderColor = colors.outline;

  if (summary.peerCount > 0) {
    dotColor = '#10B981';
    badgeBorderColor = 'rgba(16, 185, 129, 0.35)';
  } else {
    switch (summary.hardwareType) {
      case 'WIFI':
        dotColor = '#06B6D4';
        badgeBorderColor = 'rgba(6, 182, 212, 0.27)';
        break;
      case 'CELLULAR':
        dotColor = '#F59E0B';
        badgeBorderColor = 'rgba(245, 158, 11, 0.27)';
        break;
      case 'BLUETOOTH':
        dotColor = '#3B82F6';
        badgeBorderColor = 'rgba(59, 130, 246, 0.27)';
        break;
      case 'OFFLINE':
      default:
        dotColor = colors.outline;
        badgeBorderColor = 'rgba(148, 163, 184, 0.2)';
        break;
    }
  }

  const displayText = lang === 'bn' ? summary.statusTextBn : summary.statusText;

  return (
    <>
      <TouchableOpacity
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Network status: ${displayText}`}
        onPress={() => setShowDetails(true)}
        style={[
          styles.container,
          {
            backgroundColor: colors.surfaceVariant,
            borderColor: badgeBorderColor,
          },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <Text style={[styles.text, { color: colors.onSurface }]} numberOfLines={1}>
          {displayText}
        </Text>
      </TouchableOpacity>

      {/* Network Details Modal */}
      <Modal visible={showDetails} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
            <View style={styles.modalHeader}>
              <View style={[styles.largeDot, { backgroundColor: dotColor }]} />
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                {lang === 'bn' ? 'নেটওয়ার্ক ও সংযোগ তথ্য' : 'Network & Transport Status'}
              </Text>
            </View>

            <View style={[styles.infoBox, { backgroundColor: colors.surfaceVariant }]}>
              <Text style={[styles.infoLabel, { color: colors.outline }]}>
                {lang === 'bn' ? 'বর্তমান নেটওয়ার্ক মাধ্যম' : 'Active Physical Interface'}
              </Text>
              <Text style={[styles.infoValue, { color: colors.onSurface }]}>
                {summary.hardwareType === 'WIFI'
                  ? 'Wi-Fi / Local Subnet'
                  : summary.hardwareType === 'CELLULAR'
                  ? 'Cellular Mobile Data'
                  : summary.hardwareType === 'BLUETOOTH'
                  ? 'Bluetooth Low Energy P2P'
                  : 'Offline (No Radio Available)'}
              </Text>

              <Text style={[styles.infoLabel, { color: colors.outline, marginTop: 10 }]}>
                {lang === 'bn' ? 'সংযুক্ত পারিবারিক ডিভাইস' : 'Connected Family Peers'}
              </Text>
              <Text style={[styles.infoValue, { color: summary.peerCount > 0 ? colors.primary : colors.onSurface }]}>
                {summary.peerCount > 0
                  ? `${summary.peerCount} ${lang === 'bn' ? 'ডিভাইস সক্রিয় ও সংযুক্ত' : 'device(s) active on local network'}`
                  : lang === 'bn'
                  ? 'কোনো পিয়ার পাওয়া যায়নি (একই ওয়াই-ফাই বা হটস্পটে সংযুক্ত হন)'
                  : 'Searching subnet... (Ensure other family devices are on the same Wi-Fi or Hotspot)'}
              </Text>

              <Text style={[styles.infoLabel, { color: colors.outline, marginTop: 10 }]}>
                {lang === 'bn' ? 'এনক্রিপশন প্রটোকল' : 'Security Protocol'}
              </Text>
              <Text style={[styles.infoValue, { color: colors.primary }]}>
                E2EE AES-256-GCM + Double Ratchet (100% Zero-Cloud)
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: colors.primary }]}
              onPress={() => setShowDetails(false)}
            >
              <Text style={[styles.closeBtnText, { color: colors.onPrimary }]}>{lang === 'bn' ? 'ঠিক আছে' : 'Dismiss'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: 180,
    minHeight: 26,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  largeDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    flex: 1,
  },
  infoBox: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  closeBtnText: {
    fontWeight: '800',
    fontSize: 14,
  },
});
