import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Animated,
  Alert as RNAlert,
  AlertButton,
  Dimensions,
} from 'react-native';
import { useApp } from '../../app/AppProvider';

interface AlertState {
  visible: boolean;
  title: string;
  message?: string;
  buttons?: AlertButton[];
  cancelable?: boolean;
}

type AlertListener = (state: AlertState) => void;
const alertListeners = new Set<AlertListener>();

let currentAlertState: AlertState = { visible: false, title: '' };

export const dispatchCustomAlert = (
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: { cancelable?: boolean; onDismiss?: () => void }
) => {
  const defaultButtons: AlertButton[] = [
    { text: 'OK', style: 'default' },
  ];
  currentAlertState = {
    visible: true,
    title: title || '',
    message: message || '',
    buttons: buttons && buttons.length > 0 ? buttons : defaultButtons,
    cancelable: options?.cancelable ?? true,
  };
  alertListeners.forEach(listener => listener(currentAlertState));
};

// Monkey-patch React Native's Alert.alert once on module load
let isPatched = false;
export const initCustomAlertInterceptor = () => {
  if (isPatched) return;
  isPatched = true;
  try {
    (RNAlert as any).alert = (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      options?: any
    ) => {
      dispatchCustomAlert(title, message, buttons, options);
    };
  } catch (err) {
    console.warn('[FamilyAlertModal] Failed to intercept Alert.alert:', err);
  }
};

// Automatically install interceptor
initCustomAlertInterceptor();

export const FamilyAlertModal: React.FC = () => {
  const { colors, motif, lang } = useApp();
  const [alert, setAlert] = useState<AlertState>(currentAlertState);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    const listener: AlertListener = (newState) => {
      setAlert({ ...newState });
      if (newState.visible) {
        Animated.parallel([
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 180,
            useNativeDriver: true,
          }),
          Animated.spring(scaleAnim, {
            toValue: 1,
            friction: 7,
            tension: 70,
            useNativeDriver: true,
          }),
        ]).start();
      }
    };
    alertListeners.add(listener);
    return () => {
      alertListeners.delete(listener);
    };
  }, [fadeAnim, scaleAnim]);

  const handleDismiss = (onPressCallback?: () => void) => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 0.92,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setAlert(prev => ({ ...prev, visible: false }));
      if (typeof onPressCallback === 'function') {
        try {
          onPressCallback();
        } catch (e) {
          console.warn('[FamilyAlertModal] Button callback error:', e);
        }
      }
    });
  };

  if (!alert.visible) return null;

  // Determine contextual dialog icon
  const tLower = (alert.title + ' ' + (alert.message || '')).toLowerCase();
  let icon = '💬';
  let iconBg = colors.primary;

  if (tLower.includes('delete') || tLower.includes('remove') || tLower.includes('মুছুন') || tLower.includes('মুছে')) {
    icon = '🗑️';
    iconBg = '#DC2626';
  } else if (tLower.includes('error') || tLower.includes('fail') || tLower.includes('ত্রুটি') || tLower.includes('ব্যর্থ')) {
    icon = '⚠️';
    iconBg = '#EF4444';
  } else if (tLower.includes('safe') || tLower.includes('check-in') || tLower.includes('নিরাপদ') || tLower.includes('সুরক্ষা')) {
    icon = '🛡️';
    iconBg = '#16A34A';
  } else if (tLower.includes('success') || tLower.includes('saved') || tLower.includes('posted') || tLower.includes('সফল') || tLower.includes('সংরক্ষিত')) {
    icon = '✅';
    iconBg = '#16A34A';
  } else if (tLower.includes('vault') || tLower.includes('pin') || tLower.includes('lock') || tLower.includes('ভল্ট')) {
    icon = '🔒';
    iconBg = '#0284C7';
  } else if (tLower.includes('call') || tLower.includes('কল')) {
    icon = '📞';
    iconBg = '#2563EB';
  } else if (tLower.includes('invite') || tLower.includes('আমন্ত্রণ')) {
    icon = '✉️';
    iconBg = '#7C3AED';
  }

  const buttons = alert.buttons || [{ text: 'OK', style: 'default' }];
  const isSingleButton = buttons.length === 1;

  return (
    <Modal
      transparent
      visible={alert.visible}
      animationType="none"
      onRequestClose={() => {
        if (alert.cancelable !== false) {
          handleDismiss();
        }
      }}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[
            styles.backdrop,
            { opacity: fadeAnim },
          ]}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              if (alert.cancelable !== false) {
                handleDismiss();
              }
            }}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.outline || colors.surfaceVariant,
              transform: [{ scale: scaleAnim }],
              opacity: fadeAnim,
            },
          ]}
        >
          {/* Seasonal Theme Motif Top Stripe */}
          <View
            style={[
              styles.motifTopStripe,
              { backgroundColor: colors.primary },
            ]}
          />

          {/* Icon Header */}
          <View style={styles.iconContainer}>
            <View style={[styles.iconCircle, { backgroundColor: iconBg + '22', borderColor: iconBg + '55' }]}>
              <Text style={styles.iconText}>{icon}</Text>
            </View>
          </View>

          {/* Dialog Content */}
          <View style={styles.contentCol}>
            <Text style={[styles.dialogTitle, { color: colors.onSurface }]}>
              {alert.title}
            </Text>
            {alert.message ? (
              <Text style={[styles.dialogMessage, { color: colors.onSurface + 'CC' }]}>
                {alert.message}
              </Text>
            ) : null}
          </View>

          {/* Action Buttons */}
          <View style={[styles.buttonRow, !isSingleButton && styles.multiButtonRow]}>
            {buttons.map((btn, idx) => {
              const isCancel = btn.style === 'cancel' || btn.text?.toLowerCase() === 'cancel' || btn.text === 'বাতিল';
              const isDestructive = btn.style === 'destructive' || btn.text?.toLowerCase() === 'delete' || btn.text === 'মুছুন';

              let btnBg = colors.primary;
              let btnTextColor = '#FFFFFF';
              let btnBorderColor = 'transparent';

              if (isCancel) {
                btnBg = colors.surfaceVariant;
                btnTextColor = colors.onSurface;
                btnBorderColor = colors.outline || colors.surfaceVariant;
              } else if (isDestructive) {
                btnBg = '#DC2626';
                btnTextColor = '#FFFFFF';
              }

              return (
                <TouchableOpacity
                  key={idx}
                  activeOpacity={0.82}
                  style={[
                    styles.actionBtn,
                    !isSingleButton && styles.flexBtn,
                    {
                      backgroundColor: btnBg,
                      borderColor: btnBorderColor,
                      borderWidth: isCancel ? 1 : 0,
                    },
                  ]}
                  onPress={() => handleDismiss(btn.onPress)}
                >
                  <Text style={[styles.actionBtnText, { color: btnTextColor }]}>
                    {btn.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5, 13, 26, 0.78)',
  },
  card: {
    width: Math.min(width - 48, 380),
    borderRadius: 24,
    borderWidth: 1.2,
    overflow: 'hidden',
    elevation: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
  },
  motifTopStripe: {
    height: 4,
    width: '100%',
  },
  iconContainer: {
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 8,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconText: {
    fontSize: 28,
  },
  contentCol: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 22,
    alignItems: 'center',
  },
  dialogTitle: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.2,
    marginBottom: 8,
  },
  dialogMessage: {
    fontSize: 14.5,
    fontWeight: '500',
    lineHeight: 22,
    textAlign: 'center',
  },
  buttonRow: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 10,
  },
  multiButtonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flexBtn: {
    flex: 1,
  },
  actionBtn: {
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
