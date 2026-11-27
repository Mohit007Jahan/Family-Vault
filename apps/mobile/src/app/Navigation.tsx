import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Image,
  BackHandler,
  Modal,
  Keyboard,
  Platform,
  StatusBar,
  Animated,
} from 'react-native';
import { useApp } from './AppProvider';
import { ConnectionBadge } from '../shared/components/ConnectionBadge';
import { ThemeSelector } from '../shared/components/ThemeSelector';
import { FamilyVaultLogo } from '../shared/components/FamilyVaultLogo';
import { AuthScreen } from '../features/auth/AuthScreen';
import { ChatScreen } from '../features/chat/ChatScreen';
import { OrganizerScreen } from '../features/organizer/OrganizerScreen';
import { SafetyScreen } from '../features/safety/SafetyScreen';
import { VaultScreen } from '../features/vault/VaultScreen';
import { SecurityCenterScreen } from '../features/security/SecurityCenterScreen';
import { MemoriesScreen } from '../features/memories/MemoriesScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { SeasonalBackground } from '../shared/components/SeasonalBackground';

type RootTab = 'CHATS' | 'ORGANIZER' | 'SAFETY' | 'VAULT' | 'MEMORIES' | 'SECURITY' | 'SETTINGS';

/**
 * ThemeHeaderTrim:
 * Authentic decorative design trim banner rendered beneath the top header.
 * Displays theme-specific folk art, geometric patterns, and seasonal flourishes.
 */
const ThemeHeaderTrim: React.FC<{ trimStyle?: string; primary: string; isDark: boolean }> = ({
  trimStyle = 'minimal_hairline',
  primary,
  isDark,
}) => {
  const getTrimContent = () => {
    switch (trimStyle) {
      case 'alpana_braid':
        return '◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇ ◆ ◇';
      case 'rain_ripples':
        return '〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰 〰';
      case 'sunburst_rays':
        return '▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲ ━ ▲';
      case 'cloud_scallop':
        return '☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁ ── ☁';
      case 'frost_crystals':
        return '❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅ ─ ❄ ─ ❅';
      case 'floral_garland':
        return '❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿ ━ ❀ ━ ✿';
      case 'star_constellation':
        return '★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★ · · ★';
      case 'neon_keyline':
        return '[ ════════════════════ ⚡ ════════════════════ ]';
      default:
        return null;
    }
  };

  const text = getTrimContent();
  if (!text) {
    return <View style={{ height: 2, backgroundColor: primary + '30' }} />;
  }

  return (
    <View
      style={{
        height: 14,
        backgroundColor: primary + (isDark ? '18' : '0E'),
        borderBottomWidth: 1,
        borderBottomColor: primary + '35',
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center',
      }}
      pointerEvents="none"
    >
      <Text
        style={{
          color: primary,
          fontSize: 9,
          fontWeight: '700',
          letterSpacing: 2,
          opacity: isDark ? 0.8 : 0.65,
        }}
        numberOfLines={1}
      >
        {text}
      </Text>
    </View>
  );
};

export const Navigation: React.FC = () => {
  const { isUnlocked, colors, lockApp, lang, setLang, motif } = useApp();
  const [activeTab, setActiveTab] = useState<RootTab>('CHATS');
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  // Animated gentle sway loop for seasonal header badge
  const headerSway = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(headerSway, { toValue: 1, duration: 2600, useNativeDriver: true }),
        Animated.timing(headerSway, { toValue: 0, duration: 2600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);

  const headerSwayRotate = headerSway.interpolate({
    inputRange: [0, 1],
    outputRange: ['-5deg', '5deg'],
  });

  const headerSwayScale = headerSway.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.04],
  });

  // Monitor keyboard visibility so the bottom navigation bar never covers the screen or floats above the keyboard while typing
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'android' ? 'keyboardDidShow' : 'keyboardWillShow',
      () => setIsKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'android' ? 'keyboardDidHide' : 'keyboardWillHide',
      () => setIsKeyboardVisible(false)
    );

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Prevent accidental app exit with hardware back button & dismiss keyboard first
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isKeyboardVisible) {
        Keyboard.dismiss();
        setIsKeyboardVisible(false);
        return true;
      }
      if (activeTab !== 'CHATS') {
        setActiveTab('CHATS');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab, isKeyboardVisible]);

  if (!isUnlocked) {
    return <AuthScreen />;
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Top Header Bar */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.outlineVariant || colors.surfaceVariant, borderBottomWidth: 1.5 }]}>
        <View style={styles.headerLeft}>
          <FamilyVaultLogo size="sm" shape="circle" variant="adaptive" />
          <View style={styles.headerTitleCol}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.appTitle, { color: colors.primary }]}>FamilyVault</Text>
              <Animated.View
                style={[
                  styles.headerSeasonBadge,
                  {
                    backgroundColor: colors.badgeBg || colors.primaryContainer,
                    borderColor: colors.badgeBorder || (colors.primary + '40'),
                    transform: [{ rotate: headerSwayRotate }, { scale: headerSwayScale }],
                  },
                ]}
              >
                <Text style={[styles.headerSeasonBadgeText, { color: colors.badgeText || colors.primary }]} numberOfLines={1}>
                  {colors.seasonalSymbol || '🌾'} {colors.seasonalFruitSymbol || ''} {colors.seasonalFlowerSymbol || ''}
                </Text>
              </Animated.View>
            </View>
            <ConnectionBadge />
          </View>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={lang === 'en' ? 'Switch to Bengali' : 'Switch to English'}
            style={[
              styles.headerActionBtn,
              {
                backgroundColor: colors.surfaceVariant,
                borderColor: colors.outline,
                borderRadius: colors.buttonRadius || 10,
              },
            ]}
            onPress={() => setLang(lang === 'en' ? 'bn' : 'en')}
          >
            <Text style={[styles.headerActionText, { color: colors.onSurface }]}>
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Seasonal theme selector"
            style={[
              styles.headerActionBtn,
              {
                backgroundColor: colors.surfaceVariant,
                borderColor: colors.outline,
                borderRadius: colors.buttonRadius || 10,
              },
            ]}
            onPress={() => setShowThemeModal(true)}
          >
            <Text style={styles.headerActionIcon}>{colors.seasonalSymbol || '🎨'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Lock vault"
            style={[
              styles.headerActionBtn,
              {
                backgroundColor: colors.surfaceVariant,
                borderColor: colors.outline,
                borderRadius: colors.buttonRadius || 10,
              },
            ]}
            onPress={lockApp}
          >
            <Text style={styles.headerActionIcon}>🔒</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Theme-Specific Ornamental Header Trim Bar */}
      <ThemeHeaderTrim
        trimStyle={colors.headerTrimStyle}
        primary={colors.primary}
        isDark={colors.isDark}
      />

      {/* Full Seasonal Theme Selector Modal */}
      <Modal
        visible={showThemeModal}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowThemeModal(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <ThemeSelector onClose={() => setShowThemeModal(false)} />
        </SafeAreaView>
      </Modal>

      {/* Main Content Area Wrapped in Atmospheric Seasonal Background */}
      <SeasonalBackground style={styles.content}>
        {activeTab === 'CHATS' ? <ChatScreen /> : null}
        {activeTab === 'ORGANIZER' ? <OrganizerScreen /> : null}
        {activeTab === 'SAFETY' ? <SafetyScreen /> : null}
        {activeTab === 'VAULT' ? <VaultScreen /> : null}
        {activeTab === 'MEMORIES' ? <MemoriesScreen /> : null}
        {activeTab === 'SECURITY' ? <SecurityCenterScreen /> : null}
        {activeTab === 'SETTINGS' ? <SettingsScreen /> : null}
      </SeasonalBackground>

      {/* Bottom Navigation Bar - Automatically hidden while typing on keyboard so it never covers the screen */}
      {!isKeyboardVisible && (
        <View style={[styles.tabBar, { backgroundColor: colors.surface, borderTopColor: colors.primary, borderTopWidth: 2 }]}>
        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'CHATS' }}
          accessibilityLabel={lang === 'bn' ? 'বার্তা' : 'Chats'}
          style={styles.tabItem}
          onPress={() => setActiveTab('CHATS')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'CHATS' && { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>💬</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'CHATS' ? colors.primary : colors.outline }]}>
            {lang === 'bn' ? 'বার্তা' : 'Chats'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'ORGANIZER' }}
          accessibilityLabel={lang === 'bn' ? 'ক্যালেন্ডার' : 'Organizer'}
          style={styles.tabItem}
          onPress={() => setActiveTab('ORGANIZER')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'ORGANIZER' && { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>📅</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'ORGANIZER' ? colors.primary : colors.outline }]}>
            {lang === 'bn' ? 'ক্যালেন্ডার' : 'Organizer'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'SAFETY' }}
          accessibilityLabel={lang === 'bn' ? 'নিরাপত্তা' : 'Safety'}
          style={styles.tabItem}
          onPress={() => setActiveTab('SAFETY')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'SAFETY' && { backgroundColor: colors.primaryContainer, borderColor: colors.error + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>🚨</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'SAFETY' ? colors.error : colors.outline }]}>
            {lang === 'bn' ? 'নিরাপত্তা' : 'Safety'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'VAULT' }}
          accessibilityLabel={lang === 'bn' ? 'ভল্ট' : 'Vault'}
          style={styles.tabItem}
          onPress={() => setActiveTab('VAULT')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'VAULT' && { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>🔐</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'VAULT' ? colors.primary : colors.outline }]}>
            {lang === 'bn' ? 'ভল্ট' : 'Vault'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'MEMORIES' }}
          accessibilityLabel={lang === 'bn' ? 'স্মৃতি' : 'Memories'}
          style={styles.tabItem}
          onPress={() => setActiveTab('MEMORIES')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'MEMORIES' && { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>📸</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'MEMORIES' ? colors.primary : colors.outline }]}>
            {lang === 'bn' ? 'স্মৃতি' : 'Memories'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'SECURITY' }}
          accessibilityLabel={lang === 'bn' ? 'সুরক্ষা' : 'Security'}
          style={styles.tabItem}
          onPress={() => setActiveTab('SECURITY')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'SECURITY' && { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>🛡️</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'SECURITY' ? colors.primary : colors.outline }]}>
            {lang === 'bn' ? 'সুরক্ষা' : 'Security'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'SETTINGS' }}
          accessibilityLabel={lang === 'bn' ? 'সেটিংস' : 'Settings'}
          style={styles.tabItem}
          onPress={() => setActiveTab('SETTINGS')}
        >
          <View style={[styles.tabIconWrap, activeTab === 'SETTINGS' && { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '60', borderWidth: 1 }]}>
            <Text style={styles.tabIcon}>⚙️</Text>
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === 'SETTINGS' ? colors.primary : colors.outline }]}>
            {lang === 'bn' ? 'সেটিংস' : 'Settings'}
          </Text>
        </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: Platform.OS === 'android' ? Math.max((StatusBar.currentHeight || 0) * 0.25, 8) : 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 6,
  },
  headerLogo: {
    width: 32,
    height: 32,
    borderRadius: 8,
    marginRight: 8,
  },
  headerTitleCol: {
    justifyContent: 'center',
    gap: 2,
    flexShrink: 1,
  },
  appTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  headerSeasonBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 2,
  },
  headerSeasonBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 34,
    minWidth: 34,
  },
  headerActionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  headerActionIcon: {
    fontSize: 15,
  },
  content: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 3,
    paddingBottom: Platform.OS === 'ios' ? 14 : 5,
    borderTopWidth: 1,
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingHorizontal: 1,
    minHeight: 44,
  },
  tabIconWrap: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 12,
    marginBottom: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIcon: {
    fontSize: 17,
  },
  tabLabel: {
    fontSize: 8.5,
    fontWeight: '700',
    textAlign: 'center',
  },
});
