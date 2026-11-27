import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  NativeModules,
  Modal,
  SafeAreaView,
  StatusBar,
  Linking,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { ThemeSelector } from '../../shared/components/ThemeSelector';
import { SeasonalBackground } from '../../shared/components/SeasonalBackground';
import { SeasonalCard } from '../../shared/components/SeasonalCard';
import { SeasonalInput } from '../../shared/components/SeasonalInput';
import { FamilyVaultLogo } from '../../shared/components/FamilyVaultLogo';
import { User } from '@familyvault/domain';

type AuthMode = 'UNLOCK' | 'CREATE' | 'JOIN';

export const AuthScreen: React.FC = () => {
  const { services, unlockApp, t, colors, lang, setLang, motif } = useApp();

  const [existingUser, setExistingUser] = useState<User | null>(null);
  const [mode, setMode] = useState<AuthMode>('CREATE');
  const [showThemeModal, setShowThemeModal] = useState(false);

  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [unlockPin, setUnlockPin] = useState('');
  const [inviteNonce, setInviteNonce] = useState('');
  const [joinRelayUrl, setJoinRelayUrl] = useState('');
  const [nearbyInvites, setNearbyInvites] = useState<{ familyName: string; nonce: string }[]>([]);
  const [isMedicalModalVisible, setIsMedicalModalVisible] = useState(false);

  useEffect(() => {
    const checkUser = async () => {
      try {
        const u = await services.userRepo.getCurrentUser();
        if (u) {
          setExistingUser(u);
          setMode('UNLOCK');
        } else {
          setMode('CREATE');
        }
      } catch {
        setMode('CREATE');
      }
    };
    checkUser();
  }, [services]);

  // Scan for nearby Wi-Fi / LAN invites while on the JOIN screen
  useEffect(() => {
    if (mode !== 'JOIN') return;
    try {
      services.transport.startDiscovery().catch(() => {});
    } catch {}

    const scanNearby = () => {
      try {
        const peers = services.transport.getDiscoveredPeers();
        const found: { familyName: string; nonce: string }[] = [];
        for (const p of peers as any[]) {
          if (p.inviteNonce) {
            found.push({
              familyName: p.familyName || 'Family Vault',
              nonce: p.inviteNonce,
            });
          }
        }
        setNearbyInvites(prev => {
          if (prev.length !== found.length) return found;
          const isDifferent = found.some(
            (item, i) => !prev[i] || item.nonce !== prev[i]?.nonce || item.familyName !== prev[i]?.familyName
          );
          return isDifferent ? found : prev;
        });
      } catch {}
    };
    scanNearby();
    const interval = setInterval(scanNearby, 2000);
    return () => clearInterval(interval);
  }, [mode, services]);

  const handleQuickStart = async () => {
    try {
      await services.auth.ensureEnrolled('Family Admin', 'Admin', 'Our Family Vault');
      unlockApp();
    } catch (e: any) {
      Alert.alert('Setup Error', e.message || 'Could not auto-enroll.');
    }
  };

  const handleRegister = async () => {
    const fName = fullName.trim();
    const nName = nickname.trim();
    const famName = familyName.trim();

    if (!fName) {
      Alert.alert(
        'Validation',
        lang === 'bn' ? 'অনুগ্রহ করে আপনার নাম লিখুন।' : 'Please enter your full name.'
      );
      return;
    }
    if (!famName) {
      Alert.alert(
        'Validation',
        lang === 'bn' ? 'অনুগ্রহ করে আপনার পরিবারের নাম লিখুন।' : 'Please enter your family name.'
      );
      return;
    }
    if (pin.length < 4 || pin !== confirmPin) {
      Alert.alert(
        'PIN Mismatch',
        lang === 'bn'
          ? '৪-৬ সংখ্যার পিন এবং নিশ্চিতকরণ পিন হুবহু একই হতে হবে।'
          : 'Please enter a 4-6 digit PIN and ensure both PIN fields match.'
      );
      return;
    }

    try {
      await services.auth.registerInitialAccount({
        fullName: fName,
        familyNickname: nName || fName,
        familyName: famName,
        password: pin,
      });
      unlockApp();
    } catch (e: any) {
      Alert.alert('Registration Error', e.message || 'Could not register family.');
    }
  };

  const handleJoin = async () => {
    const fName = fullName.trim();
    const nName = nickname.trim() || fName;

    if (!fName) {
      Alert.alert(
        'Validation',
        lang === 'bn' ? 'অনুগ্রহ করে আপনার নাম লিখুন।' : 'Please enter your full name.'
      );
      return;
    }
    if (!inviteNonce.trim()) {
      Alert.alert(
        'Validation',
        lang === 'bn' ? 'অনুগ্রহ করে আমন্ত্রণ কোড লিখুন।' : 'Please enter the invite nonce code.'
      );
      return;
    }

    try {
      await services.auth.joinFamilyWithInvite({
        fullName: fName,
        familyNickname: nName,
        inviteNonce: inviteNonce.trim(),
        relayUrl: joinRelayUrl.trim() || undefined,
      });
      unlockApp();
    } catch (e: any) {
      Alert.alert('Join Error', e.message || 'Could not join family.');
    }
  };

  const handleUnlockExisting = async () => {
    try {
      const { NativeModules } = require('react-native');
      if (NativeModules.NativeStorageModule?.authenticateWithBiometrics) {
        const result = await NativeModules.NativeStorageModule.authenticateWithBiometrics(
          lang === 'bn' ? 'ফ্যামিলিভল্ট আনলক করুন' : 'Unlock FamilyVault',
          lang === 'bn' ? 'বায়োমেট্রিক বা পিন যাচাই করুন' : 'Scan your fingerprint or verify device PIN to proceed'
        );
        if (result === false) {
          Alert.alert(
            lang === 'bn' ? 'যাচাই ব্যর্থ' : 'Authentication Failed',
            lang === 'bn' ? 'বায়োমেট্রিক যাচাই সম্পন্ন হয়নি।' : 'Biometric verification was not successful.'
          );
          return;
        }
      }
      await services.auth.ensureEnrolled();
      unlockApp();
    } catch (e: any) {
      Alert.alert(
        lang === 'bn' ? 'যাচাই ব্যর্থ হয়েছে' : 'Authentication Failed',
        e.message || (lang === 'bn' ? 'বায়োমেট্রিক বা পিন মেলেনি।' : 'Biometric verification was cancelled or failed.')
      );
    }
  };

  const handleUnlockWithPin = async () => {
    if (!unlockPin || unlockPin.length < 4) {
      Alert.alert(
        'PIN Required',
        lang === 'bn' ? 'আপনার ৪-৬ সংখ্যার পিন লিখুন।' : 'Please enter your 4-6 digit PIN.'
      );
      return;
    }
    try {
      const hasPin = await services.auth.hasPin();
      if (!hasPin) {
        Alert.alert(
          lang === 'bn' ? 'কোনো পিন সেট করা নেই' : 'No PIN Configured',
          lang === 'bn'
            ? 'এই ডিভাইসে কোনো নিরাপত্তা পিন সংরক্ষিত নেই। অনুগ্রহ করে বায়োমেট্রিক ব্যবহার করে আনলক করুন।'
            : 'No security PIN is configured. Please unlock using biometrics.'
        );
        return;
      }
      const isValid = await services.auth.verifyPin(unlockPin);
      if (!isValid) {
        Alert.alert(
          lang === 'bn' ? 'ভুল পিন' : 'Incorrect PIN',
          lang === 'bn' ? 'প্রদত্ত পিন কোডটি সঠিক নয়।' : 'The PIN entered is incorrect.'
        );
        return;
      }
      if (services.auth.isDuressMode()) {
        services.vault.setDuressMode(true);
      }
      await services.auth.ensureEnrolled();
      unlockApp();
    } catch (e: any) {
      Alert.alert('Unlock Error', e.message || 'Incorrect PIN or authentication error');
    }
  };

  return (
    <SeasonalBackground style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={{ paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header Area with Animated Seasonal Flourish */}
          <View style={styles.header}>
            <View style={[styles.logoWrap, { shadowColor: colors.primary }]}>
              <FamilyVaultLogo size="lg" style={{ marginBottom: 10 }} />
            </View>
            <Text style={[styles.title, { color: colors.primary }]}>{t.common.appName}</Text>
            <Text style={[styles.subtitle, { color: colors.onSurface }]}>
              {lang === 'bn'
                ? 'সুরক্ষিত • লোকাল-ফার্স্ট • পিয়ার-টু-পিয়ার পারিবারিক প্ল্যাটফর্ম'
                : 'Security-First • Local-First • P2P Private Family Platform'}
            </Text>

            {/* Seasonal Motif Ribbon Header Badge */}
            <View
              style={[
                styles.seasonHeaderRibbon,
                {
                  backgroundColor: colors.badgeBg || colors.primaryContainer || (colors.primary + '18'),
                  borderColor: colors.badgeBorder || (colors.primary + '35'),
                },
              ]}
            >
              <Text style={[styles.seasonHeaderRibbonText, { color: colors.badgeText || colors.primary }]}>
                {colors.seasonalSymbol || '🌾'} {lang === 'bn' ? motif?.nameBn : motif?.nameEn} • {colors.seasonalFruitSymbol || '🍈'} {colors.seasonalFlowerSymbol || '🌼'} {colors.seasonalCropSymbol || '🌾'} {colors.seasonalAnimalSymbol || '🐇'} {colors.seasonalBirdSymbol || '🕊️'}
              </Text>
            </View>
          </View>

          {/* Controls Row: Language Switcher and Seasonal Theme Pill */}
          <View style={styles.headerControlsRow}>
            <View style={styles.langSwitch}>
              <TouchableOpacity
                style={[
                  styles.langBtn,
                  { backgroundColor: colors.surfaceVariant, borderColor: colors.outlineVariant || colors.outline },
                  lang === 'en' && { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
                onPress={() => setLang('en')}
              >
                <Text
                  style={[
                    styles.langText,
                    { color: colors.onSurface },
                    lang === 'en' && { color: colors.onPrimary },
                  ]}
                >
                  English
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.langBtn,
                  { backgroundColor: colors.surfaceVariant, borderColor: colors.outlineVariant || colors.outline },
                  lang === 'bn' && { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
                onPress={() => setLang('bn')}
              >
                <Text
                  style={[
                    styles.langText,
                    { color: colors.onSurface },
                    lang === 'bn' && { color: colors.onPrimary },
                  ]}
                >
                  বাংলা
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[
                styles.themePillBtn,
                {
                  backgroundColor: colors.badgeBg || colors.surfaceVariant,
                  borderColor: colors.badgeBorder || colors.outline,
                },
              ]}
              onPress={() => setShowThemeModal(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Select theme"
            >
              <Text style={[styles.themePillText, { color: colors.badgeText || colors.onSurface }]}>
                {motif?.emojis || '🎨'} {lang === 'bn' ? motif?.nameBn : motif?.nameEn} ▾
              </Text>
            </TouchableOpacity>
          </View>

          {/* Seasonal Theme Selector Modal */}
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

          {/* ========================================================================= */}
          {/* UNLOCK MODE CARD */}
          {/* ========================================================================= */}
          {mode === 'UNLOCK' ? (
            <SeasonalCard
              title={
                lang === 'bn'
                  ? `স্বাগতম, ${existingUser?.familyNickname || ''}!`
                  : `Welcome Back, ${existingUser?.familyNickname || 'Family Member'}!`
              }
              subtitle={
                lang === 'bn'
                  ? 'আপনার এনক্রিপ্টেড ডিভাইস-ফার্স্ট ফ্যামিলিভল্ট অ্যাক্সেস করতে আনলক করুন।'
                  : 'Unlock to access your secure, end-to-end encrypted Family Vault.'
              }
            >
              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: colors.buttonRadius || 14,
                    shadowColor: colors.primary,
                  },
                ]}
                onPress={handleUnlockExisting}
              >
                <Text style={[styles.buttonText, { color: colors.onPrimary }]}>
                  🔒  {lang === 'bn' ? 'বায়োমেট্রিক দিয়ে আনলক করুন' : 'Unlock with Biometrics'}  {colors.seasonalSymbol || '❄️'}
                </Text>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={[styles.dividerLine, { backgroundColor: colors.outlineVariant || colors.outline }]} />
                <Text style={[styles.dividerText, { color: colors.primary }]}>
                  {colors.seasonalFlowerSymbol || '🌼'} {lang === 'bn' ? 'বা পিন কোড' : 'OR PIN'} {colors.seasonalCropSymbol || '🌾'}
                </Text>
                <View style={[styles.dividerLine, { backgroundColor: colors.outlineVariant || colors.outline }]} />
              </View>

              <SeasonalInput
                icon={`🔐 ${colors.seasonalSymbol || '❄️'}`}
                placeholder={lang === 'bn' ? 'আপনার ৪-৬ সংখ্যার পিন লিখুন' : 'Enter your 4-6 digit PIN'}
                value={unlockPin}
                onChangeText={setUnlockPin}
                keyboardType="numeric"
                secureTextEntry
                maxLength={6}
              />

              <TouchableOpacity
                style={[
                  styles.secondaryButton,
                  {
                    borderColor: colors.primary,
                    backgroundColor: colors.primaryContainer + '30',
                    borderRadius: colors.buttonRadius || 14,
                  },
                ]}
                onPress={handleUnlockWithPin}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>
                  🔢  {lang === 'bn' ? 'পিন দিয়ে আনলক করুন' : 'Unlock with PIN'}  {colors.seasonalFlowerSymbol || '🌻'}
                </Text>
              </TouchableOpacity>

              {/* Emergency Lock Screen Medical Card Trigger */}
              <TouchableOpacity
                activeOpacity={0.8}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 11,
                  paddingHorizontal: 16,
                  borderRadius: colors.buttonRadius || 14,
                  backgroundColor: colors.error + '18',
                  borderWidth: 1.5,
                  borderColor: colors.error + '45',
                  marginTop: 10,
                }}
                onPress={() => setIsMedicalModalVisible(true)}
              >
                <Text style={{ fontSize: 16, marginRight: 6 }}>🚨</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.error }}>
                  {lang === 'bn' ? 'জরুরি মেডিকেল কার্ড' : 'Emergency Medical Card'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setMode('CREATE')} style={styles.switchButton}>
                <Text style={[styles.switchText, { color: colors.primary }]}>
                  ➕  {lang === 'bn' ? 'নতুন পারিবারিক অ্যাকাউন্ট তৈরি করুন' : 'Create Another Account'}  {colors.seasonalFruitSymbol || '🍊'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setMode('JOIN')} style={styles.switchButton}>
                <Text style={[styles.switchText, { color: colors.primary }]}>
                  🎟️  {lang === 'bn' ? 'আমন্ত্রণ কোড দিয়ে যোগ দিন' : 'Join Existing Family with Invite Code'}  {colors.seasonalBirdSymbol || '🦆'}
                </Text>
              </TouchableOpacity>
            </SeasonalCard>
          ) : null}

          {/* ========================================================================= */}
          {/* CREATE MODE CARD */}
          {/* ========================================================================= */}
          {mode === 'CREATE' ? (
            <SeasonalCard
              title={lang === 'bn' ? 'পারিবারিক অ্যাকাউন্ট সেটআপ' : 'Setup Your Family Vault'}
              subtitle={
                lang === 'bn'
                  ? 'আপনার ডিভাইসেই এনক্রিপশন কি তৈরি হবে। কোনো ক্লাউড সার্ভারের ওপর নির্ভরতা নেই।'
                  : 'Hardware encryption keys are generated locally on your device. Zero external server dependencies.'
              }
            >
              {/* Full Name with Seasonal Leaf/Flower */}
              <SeasonalInput
                icon={`👤 🍃`}
                placeholder={lang === 'bn' ? 'আপনার পূর্ণ নাম (যেমন: মোহিত জাহান)' : 'Your Full Name (e.g. Mohit Jahan)'}
                value={fullName}
                onChangeText={setFullName}
              />

              {/* Nickname with Seasonal Fruit */}
              <SeasonalInput
                icon={colors.seasonalFruitSymbol || '🍈'}
                placeholder={lang === 'bn' ? 'পারিবারিক ডাকনাম (যেমন: বাবা / আব্বু)' : 'Family Nickname (e.g. Dad, Mom, Bro)'}
                value={nickname}
                onChangeText={setNickname}
              />

              {/* Family Name with Seasonal Crop */}
              <SeasonalInput
                icon={colors.seasonalCropSymbol || '🌾'}
                placeholder={lang === 'bn' ? 'পরিবারের নাম (যেমন: জাহান পরিবার)' : 'Family Name (e.g. Jahan Family)'}
                value={familyName}
                onChangeText={setFamilyName}
              />

              {/* PIN Inputs with Security Lock & Seasonal Weather */}
              <SeasonalInput
                icon={`🔐 ${colors.seasonalSymbol || '🌾'}`}
                placeholder={lang === 'bn' ? 'একটি ৪-৬ সংখ্যার সিকিউর পিন সেট করুন' : 'Set a 4-6 digit Secure PIN'}
                value={pin}
                onChangeText={setPin}
                keyboardType="numeric"
                secureTextEntry
                maxLength={6}
              />

              <SeasonalInput
                icon={`🛡️ ${colors.seasonalFlowerSymbol || '🌼'}`}
                placeholder={lang === 'bn' ? 'পিনটি পুনরায় নিশ্চিত করুন' : 'Confirm your 4-6 digit PIN'}
                value={confirmPin}
                onChangeText={setConfirmPin}
                keyboardType="numeric"
                secureTextEntry
                maxLength={6}
              />

              {/* Primary Action Button Decorated with Seasonal Motifs */}
              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: colors.buttonRadius || 14,
                    shadowColor: colors.primary,
                  },
                ]}
                onPress={handleRegister}
              >
                <Text style={[styles.buttonText, { color: colors.onPrimary }]}>
                  {colors.seasonalSymbol || '🛡️'}  {lang === 'bn' ? 'অ্যাকাউন্ট তৈরি করুন ও শুরু করুন' : 'Create Account & Get Started'}  {colors.seasonalBirdSymbol || '🕊️'}
                </Text>
              </TouchableOpacity>

              {/* Quick 1-tap Start Button Decorated with Seasonal Flower */}
              <TouchableOpacity
                style={[
                  styles.quickStartBtn,
                  {
                    borderColor: colors.primary,
                    backgroundColor: colors.primaryContainer + '35',
                    borderRadius: colors.buttonRadius || 14,
                  },
                ]}
                onPress={handleQuickStart}
              >
                <Text style={[styles.quickStartText, { color: colors.primary }]}>
                  ⚡  {lang === 'bn' ? '১-ক্লিকে তাৎক্ষণিক ডেমো শুরু করুন' : 'Instant 1-Click Quick Start'}  {colors.seasonalFlowerSymbol || '🌼'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setMode('JOIN')} style={styles.switchButton}>
                <Text style={[styles.switchText, { color: colors.primary }]}>
                  🎟️  {lang === 'bn' ? 'আমন্ত্রণ কোড আছে? এখানে ট্যাপ করুন' : 'Have an Invite Code? Tap to Join'}  {colors.seasonalFruitSymbol || '🍈'}
                </Text>
              </TouchableOpacity>

              {existingUser ? (
                <TouchableOpacity onPress={() => setMode('UNLOCK')} style={styles.switchButton}>
                  <Text style={[styles.switchText, { color: colors.primary }]}>
                    ↩️  {lang === 'bn' ? 'বিদ্যমান অ্যাকাউন্টে ফিরে যান' : 'Back to Existing Account'}  {colors.seasonalCropSymbol || '🌾'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </SeasonalCard>
          ) : null}

          {/* ========================================================================= */}
          {/* JOIN MODE CARD */}
          {/* ========================================================================= */}
          {mode === 'JOIN' ? (
            <SeasonalCard
              title={lang === 'bn' ? 'আমন্ত্রণ কোড দিয়ে পরিবারে যোগ দিন' : 'Join Family with Invite Code'}
              subtitle={
                lang === 'bn'
                  ? 'পরিবারের অন্য কোনো ডিভাইস থেকে তৈরি করা ১৫ মিনিটের ওয়ান-টাইম আমন্ত্রণ কোডটি নিচে লিখুন।'
                  : 'Enter the 15-minute single-use invite nonce generated from another family device.'
              }
            >
              <SeasonalInput
                icon={`👤 🍃`}
                placeholder={lang === 'bn' ? 'আপনার পূর্ণ নাম' : 'Your Full Name'}
                value={fullName}
                onChangeText={setFullName}
              />

              <SeasonalInput
                icon={colors.seasonalFruitSymbol || '🍈'}
                placeholder={lang === 'bn' ? 'আপনার ডাকনাম' : 'Your Nickname'}
                value={nickname}
                onChangeText={setNickname}
              />

              <SeasonalInput
                icon={`🎟️ 🔑`}
                placeholder={lang === 'bn' ? 'আমন্ত্রণ কোড (যেমন: FV-8K2-4M9)' : 'Invite Code (e.g. FV-8K2-4M9)'}
                value={inviteNonce}
                onChangeText={txt => {
                  setInviteNonce(txt);
                  const matchRelay = txt.match(/wss?:\/\/[^\s\)\"\']+/i);
                  if (matchRelay && !joinRelayUrl) {
                    setJoinRelayUrl(matchRelay[0].trim());
                  }
                }}
                autoCapitalize="characters"
              />

              <SeasonalInput
                icon={`🌐 📡`}
                placeholder={lang === 'bn' ? 'গ্লোবাল রিলে সার্ভার (যেমন: ws://ip:45679, ঐচ্ছিক)' : 'Global Relay Server (e.g. ws://ip:45679, optional)'}
                value={joinRelayUrl}
                onChangeText={setJoinRelayUrl}
                autoCapitalize="none"
              />

              <TouchableOpacity
                style={[
                  styles.quickStartBtn,
                  {
                    borderColor: colors.outlineVariant || colors.outline,
                    backgroundColor: colors.surfaceVariant,
                    borderRadius: colors.buttonRadius || 12,
                    marginTop: 2,
                    marginBottom: 14,
                  },
                ]}
                onPress={async () => {
                  try {
                    const nat = NativeModules.NativeStorageModule;
                    if (nat && typeof nat.getStringFromClipboard === 'function') {
                      const text = await nat.getStringFromClipboard();
                      if (text && text.trim()) {
                        const trimmed = text.trim();
                        setInviteNonce(trimmed);
                        const matchRelay = trimmed.match(/wss?:\/\/[^\s\)\"\']+/i);
                        if (matchRelay) {
                          setJoinRelayUrl(matchRelay[0].trim());
                        }
                        return;
                      }
                    }
                  } catch {}
                  Alert.alert('Clipboard', lang === 'bn' ? 'ক্লিপবোর্ডে কোনো কোড পাওয়া যায়নি।' : 'No invite code found in clipboard.');
                }}
              >
                <Text style={[styles.quickStartText, { color: colors.primary, fontSize: 13 }]}>
                  📋  {lang === 'bn' ? 'ক্লিপবোর্ড থেকে পেস্ট করুন' : 'Paste Code / Token from Clipboard'}  {colors.seasonalFlowerSymbol || '🌼'}
                </Text>
              </TouchableOpacity>

              {nearbyInvites.length > 0 ? (
                <View style={{ marginBottom: 12 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary, marginBottom: 6 }}>
                    📡 {lang === 'bn' ? 'আশপাশের পারিবারিক নেটওয়ার্ক পাওয়া গেছে:' : 'Nearby Family Invitation Detected:'}
                  </Text>
                  {nearbyInvites.map((inv, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        backgroundColor: colors.surfaceVariant,
                        borderWidth: 1,
                        borderColor: colors.primary,
                        marginBottom: 6,
                      }}
                      onPress={() => setInviteNonce(inv.nonce)}
                    >
                      <Text style={{ fontSize: 13, color: colors.onSurface }}>
                        👨‍👩‍👧‍👦 <Text style={{ fontWeight: 'bold' }}>{inv.familyName}</Text> • PIN:{' '}
                        <Text style={{ color: colors.primary, fontWeight: 'bold' }}>{inv.nonce}</Text>{' '}
                        ({lang === 'bn' ? 'অটো-ফিল করতে ট্যাপ করুন' : 'Tap to auto-fill'})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: colors.buttonRadius || 14,
                    shadowColor: colors.primary,
                  },
                ]}
                onPress={handleJoin}
              >
                <Text style={[styles.buttonText, { color: colors.onPrimary }]}>
                  {colors.seasonalSymbol || '🔗'}  {lang === 'bn' ? 'পরিবারে যুক্ত হোন' : 'Join Family Now'}  {colors.seasonalBirdSymbol || '🕊️'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setMode('CREATE')} style={styles.switchButton}>
                <Text style={[styles.switchText, { color: colors.primary }]}>
                  ↩️  {lang === 'bn' ? 'নতুন পরিবার তৈরিতে ফিরে যান' : 'Back to Create Family'}  {colors.seasonalCropSymbol || '🌾'}
                </Text>
              </TouchableOpacity>
            </SeasonalCard>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Emergency Medical Card Modal (Accessible from Lock Screen without PIN) */}
      <Modal
        visible={isMedicalModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsMedicalModalVisible(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 18 }}>
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: colors.cardRadius || 20,
              padding: 20,
              borderWidth: 2,
              borderColor: colors.error,
              elevation: 8,
              shadowColor: colors.error,
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.3,
              shadowRadius: 8,
              maxHeight: '85%',
            }}
          >
            {/* Header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ fontSize: 24, marginRight: 8 }}>🚨</Text>
                <View>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: colors.error }}>
                    {lang === 'bn' ? 'জরুরি মেডিকেল কার্ড' : 'Emergency Medical Card'}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.outline }}>
                    {lang === 'bn' ? 'লক স্ক্রিন ইমার্জেন্সি ইনফো' : 'Lock Screen Emergency Info'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setIsMedicalModalVisible(false)}
                style={{ padding: 6, borderRadius: 20, backgroundColor: colors.surfaceVariant }}
              >
                <Text style={{ fontSize: 14, color: colors.outline, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              {/* User Identity */}
              <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.surfaceVariant || (colors.primary + '10') }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.outline, textTransform: 'uppercase' }}>
                  {lang === 'bn' ? 'রোগী / সদস্য' : 'Individual'}
                </Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.onSurface, marginTop: 2 }}>
                  {existingUser?.fullName || 'Family Member'}
                </Text>
                {existingUser?.familyNickname ? (
                  <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '600', marginTop: 1 }}>
                    ({existingUser.familyNickname})
                  </Text>
                ) : null}
              </View>

              {/* Blood Group */}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1, padding: 12, borderRadius: 12, backgroundColor: colors.error + '12', borderWidth: 1, borderColor: colors.error + '30', alignItems: 'center' }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.error, textTransform: 'uppercase' }}>
                    🩸 {lang === 'bn' ? 'রক্তের গ্রুপ' : 'Blood Group'}
                  </Text>
                  <Text style={{ fontSize: 22, fontWeight: '900', color: colors.error, marginTop: 4 }}>
                    {existingUser?.medicalInfo?.bloodGroup || (lang === 'bn' ? 'অনির্ধারিত' : 'Not Set')}
                  </Text>
                </View>
              </View>

              {/* Allergies */}
              <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.surfaceVariant || (colors.primary + '10') }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.outline, textTransform: 'uppercase' }}>
                  ⚠️ {lang === 'bn' ? 'অ্যালার্জি ও সতর্কতা' : 'Allergies & Cautions'}
                </Text>
                <Text style={{ fontSize: 14, fontWeight: '600', color: colors.onSurface, marginTop: 3 }}>
                  {existingUser?.medicalInfo?.allergies || (lang === 'bn' ? 'কোনো পরিচিত অ্যালার্জি নথিভুক্ত নেই' : 'No known allergies recorded')}
                </Text>
              </View>

              {/* Chronic Conditions / Medications */}
              <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.surfaceVariant || (colors.primary + '10') }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.outline, textTransform: 'uppercase' }}>
                  💊 {lang === 'bn' ? 'চিকিৎসা ও ওষুধ' : 'Conditions & Medications'}
                </Text>
                <Text style={{ fontSize: 14, fontWeight: '600', color: colors.onSurface, marginTop: 3 }}>
                  {existingUser?.medicalInfo?.medications || existingUser?.medicalInfo?.emergencyNotes || (lang === 'bn' ? 'কোনো দীর্ঘমেয়াদী রোগ বা ওষুধ নথিভুক্ত নেই' : 'None recorded')}
                </Text>
              </View>

              {/* Emergency Contact */}
              {existingUser?.medicalInfo?.emergencyContactPhone ? (
                <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.primaryContainer, borderWidth: 1, borderColor: colors.primary + '40' }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' }}>
                    📞 {lang === 'bn' ? 'জরুরি যোগাযোগ' : 'Emergency Contact'}
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.onSurface, marginTop: 3 }}>
                    {existingUser.medicalInfo.emergencyContactName || (lang === 'bn' ? 'পারিবারিক অভিভাবক' : 'Primary Guardian')}
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.outline, marginTop: 1 }}>
                    {existingUser.medicalInfo.emergencyContactPhone}
                  </Text>
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: colors.primary,
                      borderRadius: 10,
                      paddingVertical: 8,
                      marginTop: 10,
                    }}
                    onPress={() => {
                      if (existingUser.medicalInfo?.emergencyContactPhone) {
                        Linking.openURL(`tel:${existingUser.medicalInfo.emergencyContactPhone}`).catch(() => {
                          Alert.alert('Phone Call', existingUser.medicalInfo?.emergencyContactPhone || '');
                        });
                      }
                    }}
                  >
                    <Text style={{ color: colors.onPrimary || '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                      📞 {lang === 'bn' ? 'এখনই কল করুন' : 'Call Contact Now'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.surfaceVariant }}>
                  <Text style={{ fontSize: 12, color: colors.outline, textAlign: 'center' }}>
                    {lang === 'bn'
                      ? 'জরুরি ফোন নম্বর সেটিংস থেকে যোগ করা যাবে।'
                      : 'Emergency contact can be configured in app Settings.'}
                  </Text>
                </View>
              )}
            </ScrollView>

            <TouchableOpacity
              style={{
                marginTop: 14,
                backgroundColor: colors.surfaceVariant,
                borderRadius: 12,
                paddingVertical: 10,
                alignItems: 'center',
              }}
              onPress={() => setIsMedicalModalVisible(false)}
            >
              <Text style={{ fontSize: 14, fontWeight: '600', color: colors.onSurface }}>
                {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>
    </SeasonalBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    paddingTop: Platform.OS === 'android' ? Math.max((StatusBar.currentHeight || 0) * 0.4, 16) : 16,
  },
  header: {
    alignItems: 'center',
    marginVertical: 14,
  },
  logoWrap: {
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  subtitle: {
    fontSize: 13,
    opacity: 0.85,
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  seasonHeaderRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 10,
  },
  seasonHeaderRibbonText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  headerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    flexWrap: 'wrap',
    gap: 8,
  },
  langSwitch: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    marginRight: 6,
    minHeight: 36,
    justifyContent: 'center',
  },
  langText: {
    fontSize: 12,
    fontWeight: '700',
  },
  themePillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  primaryButton: {
    padding: 14,
    alignItems: 'center',
    marginTop: 6,
    minHeight: 50,
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 3,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  secondaryButton: {
    borderWidth: 1.5,
    padding: 12,
    alignItems: 'center',
    marginBottom: 8,
    minHeight: 48,
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    marginHorizontal: 10,
    fontSize: 12,
    fontWeight: '700',
  },
  quickStartBtn: {
    borderWidth: 1.5,
    padding: 12,
    alignItems: 'center',
    marginTop: 10,
    minHeight: 48,
    justifyContent: 'center',
  },
  quickStartText: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchButton: {
    marginTop: 14,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  switchText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
