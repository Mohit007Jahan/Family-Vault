import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
  Share,
} from 'react-native';
import { diagnosticManager, CapturedError } from './DiagnosticManager';
import { useApp } from '../../app/AppProvider';

export const DiagnosticErrorModal: React.FC = () => {
  const { colors } = useApp();
  const [errors, setErrors] = useState<CapturedError[]>([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [selectedError, setSelectedError] = useState<CapturedError | null>(null);
  const [isBadgeDismissed, setIsBadgeDismissed] = useState(false);
  const [isStackExpanded, setIsStackExpanded] = useState(false);
  const prevCountRef = React.useRef(0);

  // Subscribe once on mount, unsubscribe on unmount (prevents infinite re-subscription loop)
  useEffect(() => {
    diagnosticManager.init();
    const unsubscribe = diagnosticManager.subscribe(errs => {
      setErrors(errs);
      if (errs.length > prevCountRef.current) {
        setIsBadgeDismissed(false); // Only wake badge when a genuine NEW error arrives
      }
      prevCountRef.current = errs.length;

      setSelectedError(prev => {
        if (errs.length === 0) return null;
        if (!prev || !errs.some(e => e.id === prev.id)) {
          return errs[0] || null;
        }
        return prev;
      });
    });

    const unsubInspector = diagnosticManager.onOpenInspector(() => {
      setIsModalVisible(true);
      setIsBadgeDismissed(false);
    });

    return () => {
      unsubscribe();
      unsubInspector();
    };
  }, []);

  const latest = errors[0];

  const handleShareError = async (err: CapturedError) => {
    try {
      await Share.share({
        title: `FamilyVault Diagnostic: ${err.title}`,
        message: `FamilyVault Error Diagnostics\nIncident: ${err.title}\nDetails: ${err.message}\nContext: ${err.context || 'None'}\nTime: ${new Date(err.timestamp).toISOString()}\n\nExecution Trace:\n${err.stack || 'No stack trace available'}`,
      });
    } catch {}
  };

  const handleShareAll = async () => {
    try {
      const summary = errors.map((e, idx) =>
        `#${idx + 1} [${new Date(e.timestamp).toLocaleTimeString()}] ${e.title}\nDetails: ${e.message}\nContext: ${e.context || 'N/A'}\nStack: ${e.stack ? e.stack.slice(0, 300) : 'None'}`
      ).join('\n---\n');

      await Share.share({
        title: 'FamilyVault System Diagnostic Report',
        message: `FamilyVault System Diagnostic Report\nGenerated: ${new Date().toISOString()}\nTotal Incidents: ${errors.length}\n\n${summary || 'All services operational. No runtime errors captured.'}`,
      });
    } catch {}
  };

  const showFloatingBadge = errors.length > 0 && !isBadgeDismissed;

  return (
    <>
      {/* Sleek Floating Badge above bottom navigation bar */}
      {showFloatingBadge && (
        <View style={styles.floatingBadgeContainer}>
          <TouchableOpacity
            style={[styles.floatingPill, { backgroundColor: colors.error }]}
            activeOpacity={0.8}
            onPress={() => {
              setSelectedError(latest || null);
              setIsStackExpanded(false);
              setIsModalVisible(true);
            }}
          >
            <Text style={styles.pillEmoji}>🐞</Text>
            <Text style={[styles.pillCount, { color: colors.onPrimary }]}>{errors.length}</Text>
            <Text style={[styles.pillLabel, { color: colors.onPrimary }]}>{errors.length === 1 ? 'Notice' : 'Notices'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.dismissPillBtn, { backgroundColor: colors.surfaceVariant }]}
            onPress={() => setIsBadgeDismissed(true)}
          >
            <Text style={[styles.dismissPillText, { color: colors.onSurface }]}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Clean Diagnostic Inspection Modal */}
      <Modal visible={isModalVisible} transparent animationType="fade" onRequestClose={() => setIsModalVisible(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setIsModalVisible(false)}
        >
          <TouchableOpacity
            style={[styles.modalContainer, { backgroundColor: colors.surface, borderColor: colors.outline }]}
            activeOpacity={1}
            onPress={() => {}} // Prevent closing when tapping inside
          >
            {/* Modal Header */}
            <View style={[styles.modalHeader, { borderBottomColor: colors.surfaceVariant }]}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.onSurface }]}>🩺 Runtime Diagnostics</Text>
                <Text style={[styles.modalSub, { color: colors.outline }]}>
                  {errors.length === 0 ? 'All Systems Operational' : `${errors.length} incident(s) registered`}
                </Text>
              </View>
              <View style={styles.headerBtnRow}>
                {errors.length > 0 ? (
                  <TouchableOpacity
                    style={[styles.clearBtn, { backgroundColor: colors.surfaceVariant }]}
                    onPress={() => {
                      diagnosticManager.clearErrors();
                      setSelectedError(null);
                      setIsBadgeDismissed(true);
                      setIsModalVisible(false);
                    }}
                  >
                    <Text style={[styles.clearBtnText, { color: colors.onSurface }]}>Clear All</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={() => setIsModalVisible(false)}
                >
                  <Text style={[styles.closeBtnText, { color: colors.outline }]}>✕</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Zero Errors - Healthy System View */}
            {errors.length === 0 ? (
              <View style={{ padding: 20, alignItems: 'center' }}>
                <Text style={{ fontSize: 44, marginBottom: 12 }}>🛡️</Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.primary, marginBottom: 6 }}>
                  System Status: Healthy
                </Text>
                <Text style={{ fontSize: 13, color: colors.onSurface, textAlign: 'center', lineHeight: 20, marginBottom: 16 }}>
                  No runtime exceptions or application crashes have occurred. All offline database, E2EE cryptographic, and LAN socket drivers are operating normally.
                </Text>
                <TouchableOpacity
                  style={[styles.shareBtn, { backgroundColor: colors.primary, width: '100%' }]}
                  onPress={handleShareAll}
                >
                  <Text style={[styles.shareBtnText, { color: colors.onPrimary }]}>📤 Export System Health Report</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Explanatory Help Notice */}
                <View style={[styles.bannerInfo, { backgroundColor: colors.surfaceVariant, borderLeftColor: colors.primary }]}>
                  <Text style={[styles.bannerText, { color: colors.onSurface }]}>
                    ℹ️ Each entry represents 1 runtime event. Internal call frames are collapsed for clarity.
                  </Text>
                </View>

                {/* Error selector tabs */}
                {errors.length > 1 && (
                  <ScrollView horizontal style={styles.tabsRow} showsHorizontalScrollIndicator={false}>
                    {errors.map((err, idx) => (
                      <TouchableOpacity
                        key={err.id}
                        style={[
                          styles.tabChip,
                          { backgroundColor: colors.surfaceVariant },
                          selectedError?.id === err.id && { backgroundColor: colors.primary },
                        ]}
                        onPress={() => {
                          setSelectedError(err);
                          setIsStackExpanded(false);
                        }}
                      >
                        <Text
                          style={[
                            styles.tabChipText,
                            { color: colors.onSurface },
                            selectedError?.id === err.id && { color: colors.onPrimary, fontWeight: '700' },
                          ]}
                        >
                          #{idx + 1} {err.title.slice(0, 16)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}

                {/* Error Detail Display */}
                {selectedError && (
                  <ScrollView style={styles.detailScroll}>
                    <View style={[styles.errorCard, { backgroundColor: colors.surfaceVariant, borderLeftColor: colors.error }]}>
                      <Text style={[styles.errorTitle, { color: colors.onSurface }]}>{selectedError.title}</Text>
                      <Text style={[styles.errorTime, { color: colors.outline }]}>
                        {new Date(selectedError.timestamp).toLocaleTimeString()}
                        {selectedError.context ? ` • ${selectedError.context}` : ''}
                      </Text>
                      <Text style={[styles.errorMessage, { color: colors.error }]}>{selectedError.message}</Text>
                    </View>

                    {selectedError.stack ? (
                      <View style={[styles.stackBox, { backgroundColor: colors.background, borderColor: colors.outline, borderWidth: 1 }]}>
                        <TouchableOpacity
                          style={styles.stackToggleHeader}
                          onPress={() => setIsStackExpanded(!isStackExpanded)}
                        >
                          <Text style={[styles.stackTitle, { color: colors.outline }]}>
                            {isStackExpanded ? '▼ Hide Technical Call Stack' : '▶ View Technical Call Stack'}
                          </Text>
                          <Text style={[styles.stackSub, { color: colors.outline }]}>
                            {isStackExpanded ? '(Collapse)' : '(For Developers)'}
                          </Text>
                        </TouchableOpacity>
                        {isStackExpanded ? (
                          <Text style={[styles.stackText, { color: colors.onSurface }]}>{selectedError.stack}</Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={[styles.shareBtn, { backgroundColor: colors.primary }]}
                        onPress={() => handleShareError(selectedError)}
                      >
                        <Text style={[styles.shareBtnText, { color: colors.onPrimary }]}>📤 Share Log</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.dismissBtn, { backgroundColor: colors.surfaceVariant }]}
                        onPress={() => {
                          diagnosticManager.dismissError(selectedError.id);
                        }}
                      >
                        <Text style={[styles.dismissBtnText, { color: colors.onSurface }]}>Dismiss</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      style={{ marginTop: 12, paddingVertical: 10, alignItems: 'center' }}
                      onPress={handleShareAll}
                    >
                      <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '600' }}>
                        📋 Share Full System Incident Summary
                      </Text>
                    </TouchableOpacity>
                  </ScrollView>
                )}
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  floatingBadgeContainer: {
    position: 'absolute',
    bottom: 76,
    right: 14,
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  floatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    minHeight: 36,
  },
  pillEmoji: {
    fontSize: 14,
    marginRight: 4,
  },
  pillCount: {
    fontWeight: 'bold',
    fontSize: 12,
    marginRight: 4,
  },
  pillLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  dismissPillBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissPillText: {
    fontSize: 11,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 16,
  },
  modalContainer: {
    borderRadius: 16,
    maxHeight: '80%',
    padding: 16,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingBottom: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 11,
    marginTop: 2,
  },
  headerBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    minHeight: 32,
    justifyContent: 'center',
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 6,
    minHeight: 32,
    minWidth: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  tabsRow: {
    flexDirection: 'row',
    marginVertical: 10,
    maxHeight: 40,
  },
  tabChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginRight: 6,
    minHeight: 32,
    justifyContent: 'center',
  },
  tabChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  detailScroll: {
    marginTop: 8,
  },
  errorCard: {
    borderRadius: 10,
    padding: 12,
    borderLeftWidth: 4,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  errorTime: {
    fontSize: 11,
    marginTop: 2,
    marginBottom: 6,
  },
  errorMessage: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'monospace',
  },
  bannerInfo: {
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
    borderLeftWidth: 3,
  },
  bannerText: {
    fontSize: 11,
    lineHeight: 15,
  },
  stackBox: {
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
  },
  stackToggleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    minHeight: 32,
  },
  stackTitle: {
    fontSize: 11,
    fontWeight: '700',
  },
  stackSub: {
    fontSize: 10,
  },
  stackText: {
    fontSize: 10,
    fontFamily: 'monospace',
    lineHeight: 14,
    marginTop: 8,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    marginBottom: 6,
  },
  shareBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  shareBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  dismissBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
