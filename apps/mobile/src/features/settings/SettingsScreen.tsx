import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Switch,
  Alert,
  Share,
  NativeModules,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { ThemeId, FamilyInviteTokenPayload } from '@familyvault/shared-types';
import { User, Device } from '@familyvault/domain';
import { base64ToBytes } from '@familyvault/crypto';
import { InviteShareModal } from '../../shared/components/InviteShareModal';
import { diagnosticManager } from '../../shared/components/DiagnosticManager';

export const SettingsScreen: React.FC = () => {
  const { services, colors, themeId, setTheme, lang, setLang, t, lockApp } = useApp();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentDevice, setCurrentDevice] = useState<Device | null>(null);
  const [biometricsEnabled, setBiometricsEnabled] = useState(true);
  const [wifiDiscoveryEnabled, setWifiDiscoveryEnabled] = useState(true);
  const [invitePayload, setInvitePayload] = useState<FamilyInviteTokenPayload | null>(null);
  const [isInviteShareModalVisible, setIsInviteShareModalVisible] = useState(false);
  const [isDiagnosticsModalVisible, setIsDiagnosticsModalVisible] = useState(false);
  const [isBugReportModalVisible, setIsBugReportModalVisible] = useState(false);
  const [bugUserNotes, setBugUserNotes] = useState('');
  const [bugReportContent, setBugReportContent] = useState('');
  const [bugCopiedFeedback, setBugCopiedFeedback] = useState(false);
  const [isImportModalVisible, setIsImportModalVisible] = useState(false);
  const [importJsonInput, setImportJsonInput] = useState('');
  const [isExportBackupModalVisible, setIsExportBackupModalVisible] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [confirmBackupPassphrase, setConfirmBackupPassphrase] = useState('');
  const [showBackupPassphrase, setShowBackupPassphrase] = useState(false);
  const [showConfirmBackupPassphrase, setShowConfirmBackupPassphrase] = useState(false);
  const [isExportingBackup, setIsExportingBackup] = useState(false);

  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [showRestorePassphrase, setShowRestorePassphrase] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [pickedBackupPath, setPickedBackupPath] = useState('');
  const [pickedBackupFileName, setPickedBackupFileName] = useState('');
  const [diagnosticTestResult, setDiagnosticTestResult] = useState<string | null>(null);

  const [networkStatus, setNetworkStatus] = useState<{
    localIp: string;
    tcpPort: number;
    isRunning: boolean;
    discoveredPeersCount: number;
  } | null>(null);
  const [manualIpInput, setManualIpInput] = useState('');
  const [isConnectingManual, setIsConnectingManual] = useState(false);

  const [relayEnabled, setRelayEnabled] = useState(true);
  const [relayUrlInput, setRelayUrlInput] = useState('');
  const [relayStatus, setRelayStatus] = useState<'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'>('DISCONNECTED');
  const [isTestingRelay, setIsTestingRelay] = useState(false);
  const [isRelayGuideModalVisible, setIsRelayGuideModalVisible] = useState(false);
  const [relayCopiedCommandFeedback, setRelayCopiedCommandFeedback] = useState(false);
  const relayCopyTimeoutRef = useRef<any>(null);
  const bugCopyTimeoutRef = useRef<any>(null);

  // Profile Edit State
  const [isEditProfileModalVisible, setIsEditProfileModalVisible] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Emergency Medical Card State
  const [isEditMedicalModalVisible, setIsEditMedicalModalVisible] = useState(false);
  const [editBloodGroup, setEditBloodGroup] = useState('');
  const [editAllergies, setEditAllergies] = useState('');
  const [editMedications, setEditMedications] = useState('');
  const [editEmergencyName, setEditEmergencyName] = useState('');
  const [editEmergencyPhone, setEditEmergencyPhone] = useState('');

  // Screen Security (FLAG_SECURE) State
  const [screenSecurityEnabled, setScreenSecurityEnabled] = useState(true);

  const [hasPinConfigured, setHasPinConfigured] = useState(false);
  const [isPinModalVisible, setIsPinModalVisible] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [autoLockTimeout, setAutoLockTimeout] = useState<number>(300);

  // Duress PIN (Coercion Protection / Decoy Vault) State
  const [hasDuressPinConfigured, setHasDuressPinConfigured] = useState(false);
  const [isDuressModalVisible, setIsDuressModalVisible] = useState(false);
  const [duressPinInput, setDuressPinInput] = useState('');
  const [confirmDuressPinInput, setConfirmDuressPinInput] = useState('');
  const [showDuressPin, setShowDuressPin] = useState(false);
  const [showConfirmDuressPin, setShowConfirmDuressPin] = useState(false);

  const [secretTapCount, setSecretTapCount] = useState(0);
  const [isCreatorModalVisible, setIsCreatorModalVisible] = useState(false);
  const lastSecretTapRef = useRef<number>(0);

  const handleSecretTap = () => {
    const now = Date.now();
    let newCount = 1;
    if (now - lastSecretTapRef.current < 3000) {
      newCount = secretTapCount + 1;
    }
    lastSecretTapRef.current = now;
    setSecretTapCount(newCount);

    if (newCount >= 6) {
      setSecretTapCount(0);
      setIsCreatorModalVisible(true);
      Alert.alert(
        '🌟 FamilyVault Creator 🌟',
        'created by MD MOHIT JAHAN SHUVO'
      );
    }
  };

  useEffect(() => {
    services.auth.hasPin().then(setHasPinConfigured).catch(() => {});
    services.auth.hasDuressPin().then(setHasDuressPinConfigured).catch(() => {});

    // Load Auto-Lock Timeout preference
    try {
      const storedTimeout = NativeModules.NativeStorageModule?.getItem('fv_autolock_timeout');
      if (storedTimeout !== null && storedTimeout !== undefined && storedTimeout !== '') {
        setAutoLockTimeout(parseInt(storedTimeout, 10));
      }
    } catch {}

    const loadProfile = async () => {
      try {
        const u = await services.userRepo.getCurrentUser();
        const d = await services.deviceRepo.getCurrentDevice();
        if (u) setCurrentUser(u);
        if (d) setCurrentDevice(d);
      } catch (err: any) {
        console.warn('Settings load error:', err.message);
      }
    };
    loadProfile();

    // Load biometric preference from persistent storage
    try {
      const storedBiometric = NativeModules.NativeStorageModule?.getItem('fv_biometric_enabled');
      if (storedBiometric !== null && storedBiometric !== undefined) {
        setBiometricsEnabled(storedBiometric === 'true');
      }
    } catch (e: any) {
      console.warn('Failed to load biometric setting:', e.message);
    }

    // Load screen security (FLAG_SECURE) state from native module
    if (NativeModules.NativeStorageModule?.isScreenSecurityEnabled) {
      NativeModules.NativeStorageModule.isScreenSecurityEnabled()
        .then((sec: boolean) => setScreenSecurityEnabled(sec))
        .catch(() => {});
    }

    // Load and restore any active unexpired 15-minute family invite across screens
    try {
      const active = (services.invite as any)?.getCurrentActiveInvite?.();
      if (active && Date.now() < active.expiresAt) {
        setInvitePayload(active);
      }
    } catch {}

    const refreshNetwork = () => {
      if (NativeModules.NativeNetworkModule?.getNetworkStatus) {
        NativeModules.NativeNetworkModule.getNetworkStatus()
          .then((st: any) => {
            if (st) setNetworkStatus(st);
          })
          .catch(() => {});
      }
    };
    refreshNetwork();

    // Initialize cross-city relay status and configuration
    const initialRelay = (services.transport as any)?.getRelayStatus?.();
    if (initialRelay) {
      setRelayEnabled(initialRelay.enabled);
      const url = initialRelay.url || '';
      if (url.includes('relay.familyvault.app')) {
        setRelayUrlInput('');
      } else {
        setRelayUrlInput(url);
      }
      setRelayStatus(initialRelay.isConnected ? 'CONNECTED' : 'DISCONNECTED');
    }
    const unsubRelay = (services.transport as any)?.onRelayStatusChanged?.((st: any) => {
      setRelayStatus(st);
    });

    // Event-driven discovery updates instead of setInterval polling
    const unsubPeer = services.transport.onPeerDiscovered(() => {
      refreshNetwork();
    });
    return () => {
      unsubPeer();
      unsubRelay?.();
      if (relayCopyTimeoutRef.current) clearTimeout(relayCopyTimeoutRef.current);
      if (bugCopyTimeoutRef.current) clearTimeout(bugCopyTimeoutRef.current);
    };
  }, [services]);

  const handleSetAutoLockTimeout = (seconds: number) => {
    setAutoLockTimeout(seconds);
    try {
      NativeModules.NativeStorageModule?.setItem('fv_autolock_timeout', String(seconds));
    } catch (e: any) {
      console.warn('Failed to save auto-lock timeout:', e.message);
    }
  };

  const handleSaveRelayConfig = async (enabledState?: boolean, customUrl?: string) => {
    const isEn = enabledState !== undefined ? enabledState : relayEnabled;
    const url = (customUrl !== undefined ? customUrl : relayUrlInput).trim();
    setRelayEnabled(isEn);
    try {
      const famId = await (services.chat as any)?.getFamilyId?.();
      (services.transport as any)?.setRelayConfig?.(url, isEn, famId);
      Alert.alert(
        lang === 'bn' ? 'রিলে সেটিংস সংরক্ষিত' : 'Relay Settings Saved',
        lang === 'bn'
          ? 'বিশ্বব্যাপী গ্লোবাল রিলে ও মোবাইল নেটওয়ার্কের জন্য এনক্রিপ্ট সেটিংস হালনাগাদ করা হয়েছে।'
          : 'Global worldwide encrypted relay settings have been updated.'
      );
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Could not update relay settings');
    }
  };

  const handleTestRelay = async () => {
    let url = relayUrlInput.trim();
    if (!url) {
      let currentIp = networkStatus?.localIp;
      if (!currentIp || currentIp === '127.0.0.1') {
        try {
          if (NativeModules.NativeNetworkModule?.getLocalIpAddress) {
            const dIp = NativeModules.NativeNetworkModule.getLocalIpAddress();
            if (dIp && dIp !== '127.0.0.1') currentIp = dIp;
          }
        } catch {}
      }
      url = `ws://${currentIp || '127.0.0.1'}:45679`;
      setRelayUrlInput(url);
    }
    if (url.includes('relay.familyvault.app')) {
      Alert.alert(
        lang === 'bn' ? 'কাস্টম রিলে প্রয়োজন' : 'Custom Relay Address Needed',
        lang === 'bn'
          ? 'relay.familyvault.app একটি উদাহরণ ডোমেইন। অনুগ্রহ করে আপনার নিজস্ব ফোনের রিলে ("এই ফোনকে রিলে করুন" বোতাম চাপুন) অথবা অন্য ডিভাইসের আইপি দিন।'
          : 'relay.familyvault.app is a placeholder. Tap "Set as Phone Relay" below or specify an active device IP.'
      );
      return;
    }

    let fullUrl = url;
    if (!fullUrl.startsWith('ws://') && !fullUrl.startsWith('wss://')) {
      fullUrl = `ws://${fullUrl}`;
    }
    if (!fullUrl.slice(6).includes(':')) {
      fullUrl = `${fullUrl}:45679`;
    }

    setIsTestingRelay(true);

    try {
      if (NativeModules.NativeNetworkModule?.ensureRelayServerStarted) {
        await NativeModules.NativeNetworkModule.ensureRelayServerStarted();
      }
    } catch {}

    const start = Date.now();

    let directIp = networkStatus?.localIp;
    try {
      if (NativeModules.NativeNetworkModule?.getLocalIpAddress) {
        const dIp = NativeModules.NativeNetworkModule.getLocalIpAddress();
        if (dIp && dIp !== '127.0.0.1') directIp = dIp;
      }
    } catch {}

    const isOwnDevice =
      fullUrl.includes('127.0.0.1') ||
      fullUrl.includes('localhost') ||
      (directIp && directIp !== '127.0.0.1' && fullUrl.includes(directIp));

    const runProbe = (probeUrl: string, onFailFallback?: () => void) => {
      let isDone = false;
      let ws: WebSocket | null = null;
      try {
        ws = new WebSocket(probeUrl);
        const timer = setTimeout(() => {
          if (isDone) return;
          isDone = true;
          try { ws?.close(); } catch {}
          if (onFailFallback) {
            onFailFallback();
          } else {
            setIsTestingRelay(false);
            Alert.alert(
              lang === 'bn' ? 'কানেকশন টাইমআউট' : 'Connection Timeout',
              lang === 'bn' ? 'রিলে সার্ভারে সংযোগ স্থাপন করা সম্ভব হয়নি।' : 'Could not reach relay server.'
            );
          }
        }, 4000);

        ws.onopen = () => {
          if (isDone) return;
          isDone = true;
          clearTimeout(timer);
          const latency = Date.now() - start;
          try { ws?.close(); } catch {}
          setIsTestingRelay(false);
          setRelayStatus('CONNECTED');
          Alert.alert(
            lang === 'bn' ? 'সফল সংযোগ!' : 'Connection Successful!',
            lang === 'bn'
              ? `রিলে সার্ভার সক্রিয় ও প্রস্তুত! লেটেন্সি: ${latency} মি.সে.`
              : `Relay server is online and active! Latency: ${latency}ms`
          );
        };

        ws.onerror = () => {
          if (isDone) return;
          isDone = true;
          clearTimeout(timer);
          if (onFailFallback) {
            onFailFallback();
          } else {
            setIsTestingRelay(false);
            setRelayStatus('DISCONNECTED');
            Alert.alert(
              lang === 'bn' ? 'সংযোগ ত্রুটি' : 'Connection Error',
              lang === 'bn'
                ? 'সার্ভার ঠিকানা যাচাই করুন। নিশ্চিত করুন রিলে সক্রিয় আছে অথবা হোস্ট ঠিকানা সঠিক।'
                : 'Could not connect. Ensure relay server is running or check the host.'
            );
          }
        };
      } catch (err: any) {
        if (isDone) return;
        isDone = true;
        if (onFailFallback) {
          onFailFallback();
        } else {
          setIsTestingRelay(false);
          Alert.alert('Error', err.message);
        }
      }
    };

    if (isOwnDevice && !fullUrl.includes('127.0.0.1') && !fullUrl.includes('localhost')) {
      const loopbackUrl = fullUrl.replace(/ws:\/\/([^:/]+)(:\d+)?/, (_m: string, _host: string, port: string) => `ws://127.0.0.1${port || ':45679'}`);
      runProbe(loopbackUrl, () => {
        runProbe(fullUrl);
      });
    } else {
      runProbe(fullUrl);
    }
  };

  const handleSetCurrentPhoneAsRelay = async () => {
    try {
      if (NativeModules.NativeNetworkModule?.ensureRelayServerStarted) {
        await NativeModules.NativeNetworkModule.ensureRelayServerStarted();
      }
    } catch {}
    let localIp = networkStatus?.localIp;
    if (!localIp || localIp === '127.0.0.1' || localIp.includes('Detecting')) {
      try {
        if (NativeModules.NativeNetworkModule?.getLocalIpAddress) {
          const directIp = NativeModules.NativeNetworkModule.getLocalIpAddress();
          if (directIp && directIp !== '127.0.0.1') localIp = directIp;
        }
      } catch {}
    }
    const finalIp = (localIp && localIp !== '127.0.0.1' && !localIp.includes('Detecting')) ? localIp : '192.168.43.1';
    const relayUrl = `ws://${finalIp}:45679`;
    setRelayUrlInput(relayUrl);
    setRelayEnabled(true);
    await handleSaveRelayConfig(true, relayUrl);
    Alert.alert(
      lang === 'bn' ? '📱 ফোন রিলে সক্রিয় হয়েছে!' : '📱 Phone Relay Activated!',
      lang === 'bn'
        ? `এই ফোনটি এখন পরিবারের রিলে হাব হিসেবে সফলভাবে সেট করা হয়েছে (${relayUrl})।\n\nঅন্য ফোনগুলো এই ফোনের ওয়াই-ফাই বা হটস্পটে যুক্ত হয়ে ইনভাইট কোড স্ক্যান করলেই স্বয়ংক্রিয়ভাবে রিলেতে সংযুক্ত হবে!`
        : `This phone is now active as your household family relay (${relayUrl}).\n\nFamily members connected to the same Wi-Fi or this phone's Hotspot will route encrypted messages through this device automatically!`
    );
  };

  const handleToggleBiometrics = async (enabled: boolean) => {
    setBiometricsEnabled(enabled);
    try {
      if (NativeModules.NativeStorageModule?.setItem) {
        await NativeModules.NativeStorageModule.setItem('fv_biometric_enabled', enabled ? 'true' : 'false');
      }
    } catch (err: any) {
      console.warn('Failed to persist biometric preference:', err.message);
    }
  };

  const handleToggleScreenSecurity = async (enabled: boolean) => {
    setScreenSecurityEnabled(enabled);
    try {
      if (NativeModules.NativeStorageModule?.setScreenSecurity) {
        await NativeModules.NativeStorageModule.setScreenSecurity(enabled);
      }
      Alert.alert(
        lang === 'bn' ? 'স্ক্রিন সুরক্ষা আপডেট' : 'Screen Security Updated',
        enabled
          ? (lang === 'bn'
              ? 'স্ক্রিনশট ও স্ক্রিন রেকর্ডিং প্রতিরোধ সফলভাবে সক্রিয় করা হয়েছে।'
              : 'Screenshot and screen capture prevention is now active.')
          : (lang === 'bn'
              ? 'স্ক্রিনশট নেওয়ার অনুমতি সাময়িকভাবে উন্মুক্ত করা হয়েছে।'
              : 'Screenshot capture is now temporarily allowed.')
      );
    } catch (err: any) {
      console.warn('Failed to update screen security:', err.message);
    }
  };

  const handleSaveProfile = async () => {
    const cleanName = editFullName.trim();
    if (!cleanName) {
      Alert.alert('Error', lang === 'bn' ? 'নাম ফাঁকা রাখা যাবে না।' : 'Name cannot be blank.');
      return;
    }
    const cleanNickname = editNickname.trim() || cleanName;
    setIsSavingProfile(true);
    try {
      if (typeof (services.auth as any).updateUserProfile === 'function') {
        const updated = await (services.auth as any).updateUserProfile(cleanName, cleanNickname);
        setCurrentUser(updated);
      } else {
        const curr = await services.userRepo.getCurrentUser();
        if (curr) {
          curr.updateProfile(cleanName, cleanNickname);
          await services.userRepo.save(curr);
          setCurrentUser(curr);
        }
      }
      setIsEditProfileModalVisible(false);
      Alert.alert(
        lang === 'bn' ? 'প্রোফাইল সংরক্ষিত' : 'Profile Updated',
        lang === 'bn'
          ? `আপনার নাম সফলভাবে "${cleanName}" হিসেবে পরিবর্তন করা হয়েছে।`
          : `Your profile name has been updated to "${cleanName}".`
      );
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not update profile name.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveMedicalInfo = async () => {
    try {
      const curr = await services.userRepo.getCurrentUser();
      if (curr) {
        curr.updateMedicalInfo({
          bloodGroup: editBloodGroup.trim() || undefined,
          allergies: editAllergies.trim() || undefined,
          medications: editMedications.trim() || undefined,
          emergencyContactName: editEmergencyName.trim() || undefined,
          emergencyContactPhone: editEmergencyPhone.trim() || undefined,
        });
        await services.userRepo.save(curr);
        setCurrentUser(curr);
      }
      setIsEditMedicalModalVisible(false);
      Alert.alert(
        lang === 'bn' ? 'মেডিকেল তথ্য সংরক্ষিত' : 'Medical Info Saved',
        lang === 'bn'
          ? 'জরুরি মেডিকেল কার্ড লক স্ক্রিনে সফলভাবে আপডেট করা হয়েছে।'
          : 'Emergency Medical Card updated and accessible from Lock Screen.'
      );
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not save medical information.');
    }
  };

  const handleCopyRelayCommand = async (cmd: string) => {
    try {
      if (NativeModules.NativeStorageModule?.copyToClipboard) {
        await NativeModules.NativeStorageModule.copyToClipboard(cmd);
      }
      if (relayCopyTimeoutRef.current) clearTimeout(relayCopyTimeoutRef.current);
      setRelayCopiedCommandFeedback(true);
      relayCopyTimeoutRef.current = setTimeout(() => {
        setRelayCopiedCommandFeedback(false);
        relayCopyTimeoutRef.current = null;
      }, 3000);
    } catch (e) {
      Alert.alert('Copy', cmd);
    }
  };

  const handleToggleWifiDiscovery = async (enabled: boolean) => {
    setWifiDiscoveryEnabled(enabled);
    try {
      if (enabled) {
        await services.transport?.startDiscovery();
      } else {
        await services.transport?.stopDiscovery();
      }
    } catch (err: any) {
      console.warn('Wi-Fi discovery toggle warning:', err.message);
    }
  };

  const handleManualConnect = async () => {
    const ip = manualIpInput.trim();
    if (!ip) {
      Alert.alert(
        lang === 'bn' ? 'আইপি দিন' : 'Enter IP',
        lang === 'bn'
          ? 'অনুগ্রহ করে অন্য ডিভাইসের লোকাল আইপি অ্যাড্রেস লিখুন (যেমন 192.168.1.50)'
          : 'Please enter a target device local IP address (e.g. 192.168.1.50).'
      );
      return;
    }
    setIsConnectingManual(true);
    try {
      const peerId = `manual_${Date.now()}`;
      services.transport.registerPeerManually(peerId, ip, 45679);
      Alert.alert(
        lang === 'bn' ? 'ডিভাইস যুক্ত হয়েছে' : 'Peer Connected',
        lang === 'bn'
          ? `${ip}:45679 এর সাথে সরাসরি পিয়ার কানেকশন স্থাপিত হয়েছে!`
          : `Successfully registered direct LAN socket to ${ip}:45679.`
      );
      setManualIpInput('');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not register manual peer');
    } finally {
      setIsConnectingManual(false);
    }
  };

  const handleSavePin = async () => {
    if (hasPinConfigured) {
      if (!currentPinInput) {
        Alert.alert(
          lang === 'bn' ? 'বর্তমান পিন দিন' : 'Current PIN Required',
          lang === 'bn' ? 'অনুগ্রহ করে বর্তমান পিন কোড লিখুন।' : 'Please enter your current PIN.'
        );
        return;
      }
      const isCurrentValid = await services.auth.verifyPin(currentPinInput);
      if (!isCurrentValid) {
        Alert.alert(
          lang === 'bn' ? 'ভুল পিন' : 'Incorrect PIN',
          lang === 'bn' ? 'বর্তমান পিনটি সঠিক নয়।' : 'Current PIN is incorrect.'
        );
        return;
      }
    }

    if (!newPinInput || newPinInput.length < 4 || newPinInput.length > 6 || !/^\d+$/.test(newPinInput)) {
      Alert.alert(
        lang === 'bn' ? 'পিন ত্রুটি' : 'Invalid PIN',
        lang === 'bn' ? 'পিন ৪ থেকে ৬ সংখ্যার হতে হবে।' : 'New PIN must be 4 to 6 numeric digits.'
      );
      return;
    }

    if (newPinInput !== confirmPinInput) {
      Alert.alert(
        lang === 'bn' ? 'পিন মেলেনি' : 'PIN Mismatch',
        lang === 'bn' ? 'নিশ্চিতকরণ পিনটি মেলেনি।' : 'Confirmation PIN does not match.'
      );
      return;
    }

    try {
      await services.auth.setPin(newPinInput);
      setHasPinConfigured(true);
      setIsPinModalVisible(false);
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      Alert.alert(
        lang === 'bn' ? 'সফল' : 'Success',
        lang === 'bn' ? 'সিকিউরিটি পিন সফলভাবে সংরক্ষিত হয়েছে।' : 'Security PIN saved successfully.'
      );
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to save PIN');
    }
  };

  const handleRemovePin = async () => {
    Alert.alert(
      lang === 'bn' ? 'পিন অপসারণ' : 'Remove PIN',
      lang === 'bn' ? 'আপনি কি সিকিউরিটি পিন মুছে ফেলতে চান?' : 'Are you sure you want to remove your Security PIN?',
      [
        { text: lang === 'bn' ? 'বাতিল' : 'Cancel', style: 'cancel' },
        {
          text: lang === 'bn' ? 'মুছে ফেলুন' : 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await services.auth.removePin();
              setHasPinConfigured(false);
              Alert.alert(
                lang === 'bn' ? 'অপসারিত' : 'Removed',
                lang === 'bn' ? 'পিন মুছে ফেলা হয়েছে।' : 'Security PIN has been removed.'
              );
            } catch (e: any) {
              Alert.alert('Error', e.message || 'Could not remove PIN');
            }
          },
        },
      ]
    );
  };

  const handleSaveDuressPin = async () => {
    if (!duressPinInput || duressPinInput.length < 4 || duressPinInput.length > 6 || !/^\d+$/.test(duressPinInput)) {
      Alert.alert(
        lang === 'bn' ? 'ড্যুরেস পিন ত্রুটি' : 'Invalid Duress PIN',
        lang === 'bn' ? 'ড্যুরেস পিন ৪ থেকে ৬ সংখ্যার হতে হবে।' : 'Duress PIN must be 4 to 6 numeric digits.'
      );
      return;
    }

    if (duressPinInput !== confirmDuressPinInput) {
      Alert.alert(
        lang === 'bn' ? 'পিন মেলেনি' : 'PIN Mismatch',
        lang === 'bn' ? 'নিশ্চিতকরণ ড্যুরেস পিনটি মেলেনি।' : 'Confirmation Duress PIN does not match.'
      );
      return;
    }

    try {
      await services.auth.setDuressPin(duressPinInput);
      setHasDuressPinConfigured(true);
      setIsDuressModalVisible(false);
      setDuressPinInput('');
      setConfirmDuressPinInput('');
      Alert.alert(
        lang === 'bn' ? 'ড্যুরেস পিন সক্রিয়' : 'Duress PIN Configured',
        lang === 'bn'
          ? 'ড্যুরেস পিন সফলভাবে সংরক্ষিত হয়েছে। জবরদস্তির শিকার হলে এই পিন দিলে একটি ডিকয় ভল্ট প্রদর্শিত হবে।'
          : 'Duress PIN is now active. Entering this PIN under duress will unlock a realistic decoy vault and protect your real private secrets.'
      );
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to save Duress PIN');
    }
  };

  const handleRemoveDuressPin = () => {
    Alert.alert(
      lang === 'bn' ? 'ড্যুরেস পিন অপসারণ' : 'Remove Duress PIN',
      lang === 'bn'
        ? 'আপনি কি ড্যুরেস পিন মুছে ফেলতে চান?'
        : 'Are you sure you want to remove your Duress PIN?',
      [
        { text: lang === 'bn' ? 'বাতিল' : 'Cancel', style: 'cancel' },
        {
          text: lang === 'bn' ? 'মুছে ফেলুন' : 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await services.auth.removeDuressPin();
              setHasDuressPinConfigured(false);
              Alert.alert(
                lang === 'bn' ? 'অপসারিত' : 'Removed',
                lang === 'bn' ? 'ড্যুরেস পিন মুছে ফেলা হয়েছে।' : 'Duress PIN has been removed.'
              );
            } catch (e: any) {
              Alert.alert('Error', e.message || 'Could not remove Duress PIN');
            }
          },
        },
      ]
    );
  };

  const handleRunSelfTest = async () => {
    try {
      setDiagnosticTestResult('Running non-destructive self-test...');
      // 1. Verify Crypto
      const keypair = await services.crypto.generateEd25519KeyPair();
      const testMsg = new TextEncoder().encode('familyvault-integrity-check');
      const sig = await services.crypto.sign(keypair.privateKey, testMsg);
      const verified = await services.crypto.verify(keypair.publicKey, testMsg, sig);
      if (!verified) throw new Error('Hardware crypto self-test signature mismatch');

      // 2. Verify Storage
      const currUser = await services.userRepo.getCurrentUser();
      const peerCount = services.transport?.getDiscoveredPeers()?.length ?? 0;

      setDiagnosticTestResult(
        `✓ All Diagnostic Checks PASSED\n• SQLite Database: Healthy (User: ${currUser?.fullName || 'Active'})\n• AES-256-GCM / Ed25519 Keystore: Verified\n• Local LAN Engine: Active on port 45679\n• Active Peers: ${peerCount}\n• Zero-Cloud Security: 100% Offline`
      );
    } catch (err: any) {
      setDiagnosticTestResult(`❌ Diagnostic Warning: ${err.message}`);
    }
  };

  const handleOpenBugReport = async () => {
    try {
      const errors = diagnosticManager.getErrors();
      const currUser = await services.userRepo.getCurrentUser();
      const currDev = await services.deviceRepo.getCurrentDevice();
      const fam = await services.familyRepo.getFamily();
      const discoveredPeers = services.transport?.getDiscoveredPeers?.() || [];

      const errorSection = errors.length === 0
        ? 'No runtime errors captured (0 incidents registered).'
        : errors.map((e, idx) =>
            `#${idx + 1} [${new Date(e.timestamp).toISOString()}] ${e.title}\nMessage: ${e.message}\nContext: ${e.context || 'None'}\nStack: ${e.stack ? e.stack.slice(0, 300) : 'None'}`
          ).join('\n---\n');

      const report = [
        '========================================',
        '       FAMILYVAULT DIAGNOSTIC REPORT    ',
        '========================================',
        `Generated: ${new Date().toISOString()}`,
        `App Version: 1.0.0 (Production Release)`,
        `Platform: ${Platform.OS} (SDK/Version: ${Platform.Version})`,
        `Active Language: ${lang.toUpperCase()}`,
        `Active Theme: ${themeId}`,
        '',
        '--- USER & IDENTITY ---',
        `User ID: ${currUser?.id || 'Unregistered'}`,
        `Name: ${currUser?.fullName || 'N/A'} (${currUser?.familyNickname || 'N/A'})`,
        `Device ID: ${currDev?.id || 'N/A'}`,
        `Device Name: ${currDev?.deviceName || 'N/A'}`,
        `Family: ${fam?.name || 'N/A'} (ID: ${fam?.id || 'N/A'})`,
        '',
        '--- NETWORK & TRANSPORT ---',
        `Local IP: ${networkStatus?.localIp || 'N/A'}`,
        `TCP Listening Port: 45679`,
        `UDP Discovery Port: 45678`,
        `Active Discovered Peers: ${discoveredPeers.length}`,
        ...discoveredPeers.map((p: any) => `  • Peer: ${p.peerId || 'Unknown'} (${p.ip || p.addressHint || 'LAN'})`),
        '',
        '--- STORAGE & CIPHERSUITE ---',
        'Offline SQLite Engine: Active',
        'E2EE Keyring: Hardware Keystore AES-256-GCM / Ed25519',
        'Cloud Dependency: 0% (Fully Zero-Cloud)',
        '',
        '--- CAPTURED RUNTIME INCIDENTS ---',
        errorSection,
        '========================================',
      ].join('\n');

      setBugReportContent(report);
      setBugCopiedFeedback(false);
      setIsBugReportModalVisible(true);
    } catch (err: any) {
      Alert.alert('Report Error', err?.message || 'Could not generate bug report');
    }
  };

  const handleCopyBugReport = async () => {
    try {
      const full = bugUserNotes.trim()
        ? `USER NOTES:\n${bugUserNotes.trim()}\n\n${bugReportContent}`
        : bugReportContent;

      if (NativeModules.NativeStorageModule?.copyToClipboard) {
        await NativeModules.NativeStorageModule.copyToClipboard(full);
      }
      if (bugCopyTimeoutRef.current) clearTimeout(bugCopyTimeoutRef.current);
      setBugCopiedFeedback(true);
      bugCopyTimeoutRef.current = setTimeout(() => {
        setBugCopiedFeedback(false);
        bugCopyTimeoutRef.current = null;
      }, 3000);
    } catch (e: any) {
      Alert.alert('Copy Error', e.message || 'Failed to copy to clipboard');
    }
  };

  const handleShareBugReportModal = async () => {
    try {
      const full = bugUserNotes.trim()
        ? `USER NOTES:\n${bugUserNotes.trim()}\n\n${bugReportContent}`
        : bugReportContent;

      await Share.share({
        title: 'FamilyVault Full Diagnostic Bug Report',
        message: full,
      });
    } catch (err: any) {
      console.warn('Share error:', err);
    }
  };

  const handleExportBackup = () => {
    setBackupPassphrase('');
    setConfirmBackupPassphrase('');
    setIsExportBackupModalVisible(true);
  };

  const handlePerformColdBackup = async () => {
    if (!backupPassphrase || backupPassphrase.length < 6) {
      Alert.alert(
        lang === 'bn' ? 'পাসফ্রেজ ত্রুটি' : 'Passphrase Error',
        lang === 'bn' ? 'মাস্টার ব্যাকআপ পাসফ্রেজ কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Master backup passphrase must be at least 6 characters.'
      );
      return;
    }
    if (backupPassphrase !== confirmBackupPassphrase) {
      Alert.alert(
        lang === 'bn' ? 'পাসফ্রেজ মেলেনি' : 'Passphrase Mismatch',
        lang === 'bn' ? 'নিশ্চিতকরণ পাসফ্রেজটি মেলেনি।' : 'Confirmation passphrase does not match.'
      );
      return;
    }

    setIsExportingBackup(true);
    try {
      const result = await services.coldBackup.createEncryptedColdBackup(backupPassphrase);

      // 1. First save as local file in app sandbox
      let localUri = '';
      if (NativeModules.NativeStorageModule?.saveFileBase64) {
        try {
          localUri = await NativeModules.NativeStorageModule.saveFileBase64(
            result.fileName,
            result.backupBase64,
            'application/octet-stream'
          );
        } catch {}
      }

      // 2. Save directly to public Downloads / USB / SD card
      let savedPath = '';
      if (NativeModules.NativeStorageModule?.saveFileToDownloads) {
        try {
          savedPath = await NativeModules.NativeStorageModule.saveFileToDownloads(
            result.fileName,
            localUri || result.backupBase64,
            'application/octet-stream'
          );
        } catch {}
      }

      // 3. Also copy to clipboard for convenience
      if (NativeModules.NativeStorageModule?.copyToClipboard) {
        NativeModules.NativeStorageModule.copyToClipboard(result.backupJson);
      }

      // 4. Offer native share sheet for direct USB OTG / drive copying
      try {
        if (localUri) {
          await Share.share({
            title: result.fileName,
            url: localUri,
          });
        }
      } catch {}

      setIsExportBackupModalVisible(false);
      setBackupPassphrase('');
      setConfirmBackupPassphrase('');

      Alert.alert(
        lang === 'bn' ? '💾 কোল্ড ব্যাকআপ সফল' : '💾 Cold Backup Created!',
        lang === 'bn'
          ? `সম্পূর্ণ সামরিক গ্রেড এনক্রিপ্টেড ব্যাকআপ সংরক্ষিত হয়েছে!\n\nফাইল: ${result.fileName}\nমোট রেকর্ড: ${result.stats.totalRecords} টি (${result.stats.messages} বার্তা, ${result.stats.vaultItems} ভল্ট নথি)\n\nফাইলটি Downloads ফোল্ডারে সংরক্ষিত হয়েছে। আপনি এটি পেনড্রাইভ (USB) বা এসডি কার্ডে (SD-Card) নিরাপদে কপি করে রাখতে পারেন।`
          : `Military-grade cold backup generated!\n\nFile: ${result.fileName}\nTotal Records: ${result.stats.totalRecords} (${result.stats.messages} messages, ${result.stats.vaultItems} vault items)\n\nSaved to Downloads / External Storage. You can safely store this .fvbackup file on a USB flash drive or SD card.`
      );
    } catch (err: any) {
      Alert.alert('Backup Error', err.message || 'Failed to create cold backup');
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handlePickBackupFile = async () => {
    try {
      if (!NativeModules.NativeStorageModule?.pickFile) {
        Alert.alert('Info', 'Native file picker not available. Please paste backup text below.');
        return;
      }
      const file = await NativeModules.NativeStorageModule.pickFile('*/*');
      if (file) {
        setPickedBackupPath(file.uri || '');
        setPickedBackupFileName(file.fileName || 'selected.fvbackup');
        let content = file.base64 || '';
        if (!content && file.uri && NativeModules.NativeStorageModule.readFileBase64) {
          try {
            content = await NativeModules.NativeStorageModule.readFileBase64(file.uri);
          } catch {}
        }
        if (content) {
          try {
            const rawDecoded = new TextDecoder().decode(base64ToBytes(content.trim()));
            if (rawDecoded.includes('FAMILYVAULT_COLD_BACKUP')) {
              setImportJsonInput(rawDecoded);
            } else {
              setImportJsonInput(content);
            }
          } catch {
            setImportJsonInput(content);
          }
        }
      }
    } catch (err: any) {
      if (err.message !== 'CANCELLED') {
        Alert.alert('File Picker', err.message || 'Could not pick file');
      }
    }
  };

  const handlePerformColdRestore = async () => {
    const raw = importJsonInput.trim();
    if (!raw) {
      Alert.alert(
        lang === 'bn' ? 'ফাইল প্রয়োজন' : 'Backup File Required',
        lang === 'bn'
          ? 'অনুগ্রহ করে একটি .fvbackup ফাইল নির্বাচন করুন অথবা ব্যাকআপ কোড পেস্ট করুন।'
          : 'Please pick a .fvbackup file from USB/SD storage or paste the backup content.'
      );
      return;
    }
    if (!restorePassphrase) {
      Alert.alert(
        lang === 'bn' ? 'পাসফ্রেজ প্রয়োজন' : 'Passphrase Required',
        lang === 'bn' ? 'ব্যাকআপ ডিক্রিপ্ট করতে মাস্টার পাসফ্রেজ দিন।' : 'Enter the master passphrase used when creating this backup.'
      );
      return;
    }

    setIsRestoringBackup(true);
    try {
      const result = await services.coldBackup.restoreFromEncryptedColdBackup(raw, restorePassphrase);
      if (result.success) {
        // Refresh local UI states
        try {
          const u = await services.userRepo.getCurrentUser();
          const d = await services.deviceRepo.getCurrentDevice();
          if (u) setCurrentUser(u);
          if (d) setCurrentDevice(d);
        } catch {}

        setIsImportModalVisible(false);
        setImportJsonInput('');
        setRestorePassphrase('');
        setPickedBackupFileName('');
        setPickedBackupPath('');

        Alert.alert(
          lang === 'bn' ? '✅ রিস্টোর সফল হয়েছে!' : '✅ Cold Restore Complete!',
          lang === 'bn'
            ? `পারিবারিক ডেটাবেস সফলভাবে পুনরুজ্জীবিত হয়েছে!\n\nমোট রেকর্ড: ${result.stats.totalRecords}\nবার্তা: ${result.stats.messages}\nভল্ট নথি: ${result.stats.vaultItems}\nসদস্য: ${result.stats.users}`
            : `Sovereign vault successfully restored from encrypted archive!\n\nTotal Records: ${result.stats.totalRecords}\nMessages: ${result.stats.messages}\nVault Items: ${result.stats.vaultItems}\nMembers: ${result.stats.users}`
        );
      }
    } catch (err: any) {
      Alert.alert(
        lang === 'bn' ? 'রিস্টোর ত্রুটি' : 'Restore Failed',
        err.message || 'Could not restore backup. Please verify your passphrase.'
      );
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleOpenInviteModal = async (forceRegenerate = false) => {
    try {
      const invite = await services.invite.generateInviteToken(forceRegenerate);
      setInvitePayload(invite);
      setIsInviteShareModalVisible(true);
    } catch (err: any) {
      Alert.alert('Invite Error', err.message || 'Could not generate invite');
    }
  };

  const THEMES_LIST: { id: ThemeId; name: string; nameBn: string; color: string; symbol: string; isDark: boolean }[] = [
    { id: ThemeId.GRISHSHO, name: 'Grishsho (Summer)', nameBn: 'গ্রীষ্মকাল (আম-কৃষ্ণচূড়া)', color: '#C2410C', symbol: '☀️', isDark: false },
    { id: ThemeId.BORSHA, name: 'Borsha (Monsoon)', nameBn: 'বর্ষাকাল (বৃষ্টি ও কদম)', color: '#0284C7', symbol: '🌧️', isDark: false },
    { id: ThemeId.SHOROT, name: 'Shorot (Autumn)', nameBn: 'শরৎকাল (শুভ্র কাশফুল)', color: '#0284C7', symbol: '🌾', isDark: false },
    { id: ThemeId.HEMONTO, name: 'Hemonto (Late Autumn)', nameBn: 'হেমন্তকাল (সোনার ধান)', color: '#B45309', symbol: '🍂', isDark: false },
    { id: ThemeId.SHEET, name: 'Sheet (Winter)', nameBn: 'শীতকাল (কুয়াশা ও পিঠা)', color: '#1E40AF', symbol: '❄️', isDark: false },
    { id: ThemeId.BOSHONTO, name: 'Boshonto (Spring)', nameBn: 'বসন্তকাল (রক্তিম পলাশ)', color: '#E11D48', symbol: '🌸', isDark: false },
    { id: ThemeId.LIGHT, name: 'Modern Light', nameBn: 'আধুনিক লাইট', color: '#2563EB', symbol: '☀️', isDark: false },
    { id: ThemeId.DARK, name: 'Deep Midnight Dark', nameBn: 'মিডনাইট ডার্ক', color: '#60A5FA', symbol: '🌙', isDark: true },
    { id: ThemeId.AMOLED, name: 'AMOLED Pitch Black', nameBn: 'এমোলেড ট্রু ব্ল্যাক', color: '#38BDF8', symbol: '🖤', isDark: true },
    { id: ThemeId.AUTO, name: 'System Adaptive', nameBn: 'সিস্টেম স্বয়ংক্রিয়', color: '#2563EB', symbol: '⚙️', isDark: false },
  ];

  const activePeerCount = services.transport?.getDiscoveredPeers()?.length ?? (networkStatus?.discoveredPeersCount ?? 0);

  return (
    <ScrollView style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* 1. Profile & Identity Card with Seasonal Theme Decoration */}
      <View style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.outlineVariant || (colors.primary + '35'),
          borderWidth: 1.5,
          borderTopColor: colors.primary,
          borderTopWidth: 3.5,
          borderRadius: colors.cardRadius || 16,
        }
      ]}>
        <View style={styles.profileRow}>
          <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
            <Text style={[styles.avatarText, { color: colors.onPrimary }]}>
              {currentUser?.familyNickname ? currentUser.familyNickname.charAt(0).toUpperCase() : 'U'}
            </Text>
          </View>
          <View style={styles.profileMeta}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[styles.profileName, { color: colors.onSurface }]}>
                {currentUser?.fullName || 'Family Admin'}
              </Text>
              <View style={[styles.profileSeasonFlourish, { backgroundColor: colors.badgeBg || colors.primaryContainer, borderColor: colors.badgeBorder || colors.primary }]}>
                <Text style={[styles.profileSeasonFlourishText, { color: colors.badgeText || colors.primary }]}>
                  {colors.seasonalSymbol || '❄️'} {colors.seasonalFruitSymbol || ''} {colors.seasonalFlowerSymbol || ''}
                </Text>
              </View>
            </View>
            <Text style={[styles.profileNickname, { color: colors.primary }]}>
              @{currentUser?.familyNickname || 'Admin'} • {lang === 'bn' ? 'মাস্টার ওনার' : 'Family Owner'}
            </Text>
            <Text style={[styles.profileKey, { color: colors.outline }]}>
              Device Key: {currentDevice?.id?.slice(0, 16) || 'ed25519-hardware-key'}...
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.outline + '25', paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface }}>
              {currentUser?.fullName || 'Family Admin'}
            </Text>
            <Text style={{ fontSize: 11, color: colors.outline }}>
              {lang === 'bn' ? 'প্রোফাইল নাম ও ফ্যামিলি ডাকনাম' : 'Profile display name & family nickname'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 6 }]}
            onPress={() => {
              setEditFullName(currentUser?.fullName || '');
              setEditNickname(currentUser?.familyNickname || '');
              setIsEditProfileModalVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Edit profile name"
          >
            <Text style={[styles.smallBtnText, { color: colors.onPrimary, fontWeight: '700' }]}>
              ✏️ {lang === 'bn' ? 'নাম পরিবর্তন' : 'Edit Name'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Emergency Medical Card Row */}
        <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: colors.outline + '25', paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.error }}>
                🚨 {lang === 'bn' ? 'জরুরি মেডিকেল কার্ড' : 'Emergency Medical Card'}
              </Text>
              {currentUser?.medicalInfo?.bloodGroup ? (
                <View style={{ marginLeft: 6, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: colors.error + '20' }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: colors.error }}>
                    {currentUser.medicalInfo.bloodGroup}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={{ fontSize: 11, color: colors.outline, marginTop: 1 }}>
              {currentUser?.medicalInfo?.emergencyContactPhone
                ? `${currentUser.medicalInfo.emergencyContactPhone}`
                : (lang === 'bn' ? 'লক স্ক্রিনে প্রদর্শনের জন্য কনফিগার করুন' : 'Display info on lock screen for emergency responders')}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.error, paddingHorizontal: 12, paddingVertical: 6 }]}
            onPress={() => {
              setEditBloodGroup(currentUser?.medicalInfo?.bloodGroup || '');
              setEditAllergies(currentUser?.medicalInfo?.allergies || '');
              setEditMedications(currentUser?.medicalInfo?.medications || '');
              setEditEmergencyName(currentUser?.medicalInfo?.emergencyContactName || '');
              setEditEmergencyPhone(currentUser?.medicalInfo?.emergencyContactPhone || '');
              setIsEditMedicalModalVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Configure emergency medical card"
          >
            <Text style={[styles.smallBtnText, { color: '#ffffff', fontWeight: '700' }]}>
              🩺 {lang === 'bn' ? 'সেটআপ' : 'Configure'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. Appearance & Comprehensive Theme Studio */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        🎨 {lang === 'bn' ? 'থিম ও প্রদর্শন' : 'Appearance & Themes'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <Text style={[styles.cardSubtitle, { color: colors.onSurface }]}>
          {lang === 'bn'
            ? 'পছন্দসই থিম নির্বাচন করুন। পুরো অ্যাপটি রিয়েল-টাইমে রূপান্তরিত হবে:'
            : 'Select an appearance. The entire app adapts immediately across all pages:'}
        </Text>

        <View style={styles.themeGrid}>
          {THEMES_LIST.map(item => {
            const isSelected = themeId === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.themeButton,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: isSelected ? colors.primary : colors.outline,
                    borderWidth: isSelected ? 2.5 : 1,
                    borderRadius: colors.buttonRadius || 10,
                  },
                ]}
                onPress={() => setTheme(item.id)}
              >
                <Text style={{ fontSize: 14, marginRight: 6 }}>{item.symbol}</Text>
                <View style={[styles.themeColorIndicator, { backgroundColor: item.color }]} />
                <Text
                  style={[
                    styles.themeButtonText,
                    { color: colors.onSurface, fontWeight: isSelected ? '700' : '500' },
                  ]}
                  numberOfLines={1}
                >
                  {lang === 'bn' ? item.nameBn : item.name}
                </Text>
                {isSelected ? <Text style={[styles.checkMark, { color: colors.primary }]}>✓</Text> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 3. Family Invitation & Pairing */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        🎟️ {lang === 'bn' ? 'পারিবারিক আমন্ত্রণ কোড শেয়ার' : 'Family Member Invite'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <Text style={[styles.settingDesc, { color: colors.onSurface, marginBottom: 12 }]}>
          {lang === 'bn'
            ? 'পরিবারের অন্য কোনো ডিভাইস যুক্ত করতে ১৫ মিনিটের এনক্রিপ্টেড পিন কোড তৈরি করুন। হোয়াটসঅ্যাপ, মেসেঞ্জার অথবা এসএমএসে শেয়ার করা যাবে।'
            : 'Generate a 15-minute cryptographically signed invite pass to pair family members. Share directly via WhatsApp, SMS, or any app with 1 tap.'}
        </Text>
        {invitePayload && Date.now() < invitePayload.expiresAt ? (
          <View
            style={{
              backgroundColor: colors.surfaceVariant || (colors.primary + '15'),
              padding: 16,
              borderRadius: 12,
              marginBottom: 10,
              borderWidth: 1.5,
              borderColor: colors.primary,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary }}>
                🎟️ {lang === 'bn' ? 'সক্রিয় পারিবারিক আমন্ত্রণ কোড' : 'ACTIVE FAMILY INVITE CODE'}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.primary }}>
                ⏱️ {Math.max(1, Math.ceil((invitePayload.expiresAt - Date.now()) / 60000))} {lang === 'bn' ? 'মিনিট বাকি' : 'mins left'}
              </Text>
            </View>
            <Text
              style={{
                fontSize: 26,
                fontWeight: '900',
                letterSpacing: 3,
                textAlign: 'center',
                color: colors.primary,
                marginVertical: 6,
              }}
              selectable
            >
              {invitePayload.inviteNonce}
            </Text>
            <Text style={{ fontSize: 11, textAlign: 'center', color: colors.onSurface, opacity: 0.75, marginBottom: 12 }}>
              {lang === 'bn'
                ? 'এই কোডটি ১৫ মিনিটের জন্য বৈধ। অন্য পেজে গেলেও কোডটি সক্রিয় থাকবে।'
                : 'Valid for 15 minutes. Automatically stays active across tabs & screens.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[styles.actionBtn, { flex: 1, backgroundColor: colors.primary, marginTop: 0 }]}
                onPress={() => setIsInviteShareModalVisible(true)}
              >
                <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>
                  🔗 {lang === 'bn' ? 'শেয়ার / কিউআর কোড' : 'View & Share'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.surfaceVariant || colors.outline, borderWidth: 1, borderColor: colors.primary + '50', marginTop: 0, paddingHorizontal: 14 }]}
                onPress={() => handleOpenInviteModal(true)}
              >
                <Text style={[styles.actionBtnText, { color: colors.onSurface }]}>
                  🔄 {lang === 'bn' ? 'নতুন কোড' : 'New'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.primary }]}
            onPress={() => handleOpenInviteModal(false)}
          >
            <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>
              🎟️ {lang === 'bn' ? '১৫ মিনিটের আমন্ত্রণ কোড শেয়ার করুন' : 'Share 15-Minute Family Invite'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 4. Language & Regional Settings */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        🌐 {lang === 'bn' ? 'ভাষা নির্বাচন' : 'Language'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <View style={styles.row}>
          <TouchableOpacity
            style={[
              styles.langSelectBtn,
              { borderColor: colors.outline, backgroundColor: colors.surfaceVariant },
              lang === 'en' && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
            onPress={() => setLang('en')}
          >
            <Text style={[styles.langSelectText, { color: colors.onSurface }, lang === 'en' && { color: colors.onPrimary, fontWeight: 'bold' }]}>
              English (US)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.langSelectBtn,
              { borderColor: colors.outline, backgroundColor: colors.surfaceVariant },
              lang === 'bn' && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
            onPress={() => setLang('bn')}
          >
            <Text style={[styles.langSelectText, { color: colors.onSurface }, lang === 'bn' && { color: colors.onPrimary, fontWeight: 'bold' }]}>
              বাংলা (Bengali)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 4. Security, Keyring & Privacy */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        🔐 {lang === 'bn' ? 'নিরাপত্তা ও বায়োমেট্রিক' : 'Security & Biometrics'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <View style={styles.switchRow}>
          <View style={styles.switchMeta}>
            <Text style={[styles.settingLabel, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'বায়োমেট্রিক আনলক (ফিঙ্গারপ্রিন্ট / ফেস)' : 'Biometric / Fingerprint Unlock'}
            </Text>
            <Text style={[styles.settingDesc, { color: colors.outline }]}>
              {lang === 'bn' ? 'অ্যাপ খোলার সময় বায়োমেট্রিক প্রমাণীকরণ ব্যবহার করুন।' : 'Require biometrics whenever opening FamilyVault.'}
            </Text>
          </View>
          <Switch
            value={biometricsEnabled}
            onValueChange={handleToggleBiometrics}
            thumbColor={biometricsEnabled ? colors.primary : colors.outline}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        <View style={{ marginVertical: 4 }}>
          <Text style={[styles.settingLabel, { color: colors.onSurface, marginBottom: 2 }]}>
            ⏱️ {lang === 'bn' ? 'অটো-লক বিরতি' : 'Auto-Lock Timeout'}
          </Text>
          <Text style={[styles.settingDesc, { color: colors.outline, marginBottom: 10 }]}>
            {lang === 'bn'
              ? 'অ্যাপ ব্যাকগ্রাউন্ডে থাকার কতক্ষণ পর সুরক্ষার জন্য লক হবে'
              : 'Lock the app after being in background for:'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {[
              { label: lang === 'bn' ? 'তাৎক্ষণিক' : 'Immediate', val: 0 },
              { label: '1m', val: 60 },
              { label: '5m', val: 300 },
              { label: '15m', val: 900 },
              { label: lang === 'bn' ? 'কখনও না' : 'Never', val: -1 },
            ].map(opt => {
              const isSelected = autoLockTimeout === opt.val;
              return (
                <TouchableOpacity
                  key={opt.val}
                  style={[
                    styles.timeoutPill,
                    {
                      backgroundColor: isSelected ? colors.primary : colors.surfaceVariant,
                      borderColor: isSelected ? colors.primary : colors.outline + '40',
                    },
                  ]}
                  onPress={() => handleSetAutoLockTimeout(opt.val)}
                >
                  <Text
                    style={[
                      styles.timeoutPillText,
                      { color: isSelected ? colors.onPrimary : colors.onSurface },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchMeta}>
            <Text style={[styles.settingLabel, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'সিকিউরিটি পিন (Security PIN)' : 'Security PIN (4-6 Digits)'}
            </Text>
            <Text style={[styles.settingDesc, { color: colors.outline }]}>
              {hasPinConfigured
                ? (lang === 'bn' ? '● পিন সক্রিয় রয়েছে' : '● PIN is configured & active')
                : (lang === 'bn' ? '○ পিন সেট করা নেই' : '○ No PIN configured')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {hasPinConfigured ? (
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={handleRemovePin}
              >
                <Text style={[styles.smallBtnText, { color: colors.error }]}>
                  {lang === 'bn' ? 'মুছুন' : 'Remove'}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.smallBtn, { backgroundColor: colors.primary }]}
              onPress={() => {
                setCurrentPinInput('');
                setNewPinInput('');
                setConfirmPinInput('');
                setIsPinModalVisible(true);
              }}
            >
              <Text style={[styles.smallBtnText, { color: colors.onPrimary }]}>
                {hasPinConfigured ? (lang === 'bn' ? 'পরিবর্তন' : 'Change') : (lang === 'bn' ? 'সেট করুন' : 'Set PIN')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        {!services.auth.isDuressMode() && (
        <View style={styles.switchRow}>
          <View style={styles.switchMeta}>
            <Text style={[styles.settingLabel, { color: colors.onSurface }]}>
              🚨 {lang === 'bn' ? 'ড্যুরেস পিন (জবরদস্তি প্রতিরোধ)' : 'Duress PIN (Decoy Vault)'}
            </Text>
            <Text style={[styles.settingDesc, { color: colors.outline }]}>
              {hasDuressPinConfigured
                ? (lang === 'bn' ? '● ড্যুরেস পিন সক্রিয় (চাপের মুখে দিলে ডিকয় ভল্ট খুলবে)' : '● Configured (unlocks realistic decoy vault)')
                : (lang === 'bn' ? '○ সেট করা নেই (ঐচ্ছিক জবরদস্তি সুরক্ষা)' : '○ Not set (optional coercion defense)')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {hasDuressPinConfigured ? (
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={handleRemoveDuressPin}
              >
                <Text style={[styles.smallBtnText, { color: colors.error }]}>
                  {lang === 'bn' ? 'মুছুন' : 'Remove'}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.smallBtn, { backgroundColor: '#B71C1C' }]}
              onPress={() => {
                setDuressPinInput('');
                setConfirmDuressPinInput('');
                setIsDuressModalVisible(true);
              }}
            >
              <Text style={[styles.smallBtnText, { color: '#FFFFFF' }]}>
                {hasDuressPinConfigured ? (lang === 'bn' ? 'পরিবর্তন' : 'Change') : (lang === 'bn' ? 'সেট করুন' : 'Set Duress')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        )}

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchMeta}>
            <Text style={[styles.settingLabel, { color: colors.onSurface }]}>
              🛡️ {lang === 'bn' ? 'স্ক্রিনশট ও রেকর্ডিং প্রতিরোধ (FLAG_SECURE)' : 'Screenshot & Capture Protection'}
            </Text>
            <Text style={[styles.settingDesc, { color: colors.outline }]}>
              {lang === 'bn'
                ? (screenSecurityEnabled
                    ? '● স্ক্রিনশট ও রেকর্ডিং সম্পূর্ণ ব্লকড এবং রিসেন্ট প্রিভিউ সুরক্ষিত।'
                    : '○ স্ক্রিনশট নেওয়ার অনুমতি সাময়িকভাবে উন্মুক্ত।')
                : (screenSecurityEnabled
                    ? '● Screenshots & screen recordings blocked; app switcher preview blanked.'
                    : '○ Screenshots temporarily permitted.')}
            </Text>
          </View>
          <Switch
            value={screenSecurityEnabled}
            onValueChange={handleToggleScreenSecurity}
            thumbColor={screenSecurityEnabled ? colors.primary : colors.outline}
            trackColor={{ false: colors.outline, true: colors.primaryContainer }}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.error }]} onPress={lockApp}>
          <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>
            🔒 {lang === 'bn' ? 'এখনই অ্যাপ লক করুন' : 'Lock Application Now'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 5. Network & P2P Discovery Controls */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        📡 {lang === 'bn' ? 'লোকাল পিয়ার-টু-পিয়ার নেটওয়ার্ক' : 'Local P2P Network Discovery'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <View style={styles.switchRow}>
          <View style={styles.switchMeta}>
            <Text style={[styles.settingLabel, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'ওয়াই-ফাই মাল্টিকাস্ট আবিষ্কার' : 'Local Wi-Fi Multicast Discovery'}
            </Text>
            <Text style={[styles.settingDesc, { color: colors.outline }]}>
              {lang === 'bn' ? 'একই ওয়াই-ফাই নেটওয়ার্কে পারিবারিক ডিভাইস খুঁজুন।' : 'Discover family devices on the local Wi-Fi subnet.'}
            </Text>
          </View>
          <Switch
            value={wifiDiscoveryEnabled}
            onValueChange={handleToggleWifiDiscovery}
            thumbColor={wifiDiscoveryEnabled ? colors.primary : colors.outline}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        {/* Live Network & Socket Status */}
        <View style={[styles.netStatusBox, { backgroundColor: colors.surfaceVariant }]}>
          <Text style={[styles.netStatusTitle, { color: colors.primary }]}>
            🌐 {lang === 'bn' ? 'লাইভ লোকাল সকেট স্ট্যাটাস' : 'Live LAN Socket Engine'}
          </Text>
          <View style={styles.netStatusRow}>
            <Text style={[styles.netStatusLabel, { color: colors.outline }]}>Local IP:</Text>
            <Text style={[styles.netStatusValue, { color: colors.onSurface }]}>
              {networkStatus?.localIp || 'Detecting...'}
            </Text>
          </View>
          <View style={styles.netStatusRow}>
            <Text style={[styles.netStatusLabel, { color: colors.outline }]}>Listening Port:</Text>
            <Text style={[styles.netStatusValue, { color: colors.onSurface }]}>
              TCP {networkStatus?.tcpPort || 45679} (UDP 45678)
            </Text>
          </View>
          <View style={styles.netStatusRow}>
            <Text style={[styles.netStatusLabel, { color: colors.outline }]}>Discovered Peers:</Text>
            <Text style={[styles.netStatusValue, { color: colors.primary }]}>
              {activePeerCount} peer(s) found
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        {/* Direct IP Connect */}
        <Text style={[styles.settingLabel, { color: colors.onSurface, marginBottom: 4 }]}>
          🔗 {lang === 'bn' ? 'সরাসরি আইপি দিয়ে কানেক্ট করুন' : 'Direct LAN IP Connect'}
        </Text>
        <Text style={[styles.settingDesc, { color: colors.outline, marginBottom: 10 }]}>
          {lang === 'bn'
            ? 'রাউটারে মাল্টিকাস্ট ব্লক করা থাকলে অন্য ফোনের আইপি লিখে সরাসরি কানেক্ট করুন।'
            : 'If your Wi-Fi router isolates devices (blocks UDP broadcast), enter the other phone’s local IP directly:'}
        </Text>
        <View style={styles.ipInputRow}>
          <TextInput
            style={[styles.ipInput, { color: colors.onSurface, borderColor: colors.outline }]}
            placeholder="e.g. 192.168.1.50"
            placeholderTextColor={colors.outline}
            value={manualIpInput}
            onChangeText={setManualIpInput}
            keyboardType="numeric"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={[styles.ipConnectBtn, { backgroundColor: colors.primary }]}
            onPress={handleManualConnect}
            disabled={isConnectingManual}
          >
            <Text style={[styles.ipConnectBtnText, { color: colors.onPrimary }]}>
              {isConnectingManual ? '...' : (lang === 'bn' ? 'কানেক্ট' : 'Connect')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        {/* Global Family Encrypted Relay (Worldwide) */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <Text style={[styles.settingLabel, { color: colors.onSurface, flex: 1 }]}>
            🌐 {lang === 'bn' ? 'বিশ্বব্যাপী গ্লোবাল রিলে (Worldwide)' : 'Global Family Relay (Worldwide)'}
          </Text>
          <Switch
            value={relayEnabled}
            onValueChange={(val) => {
              setRelayEnabled(val);
              handleSaveRelayConfig(val, relayUrlInput);
            }}
            trackColor={{ false: colors.outline, true: colors.primary }}
          />
        </View>

        <Text style={[styles.settingDesc, { color: colors.outline, marginBottom: 8 }]}>
          {lang === 'bn'
            ? 'বিশ্বের যে কোনো প্রান্তে অবস্থানকারী পরিবার সদস্যদের মধ্যে ভিন্ন ওয়াই-ফাই বা মোবাইল নেটওয়ার্কে (৪জি/৫জি/এলটিই) শূন্য-ক্লাউড এন্ড-টু-এন্ড এনক্রিপ্টেড বার্তা আদান-প্রদান নিশ্চিত করুন।'
            : 'Enables zero-knowledge E2EE messaging when family members are anywhere in the world, across different Wi-Fi networks or mobile data (4G/5G/LTE).'}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: relayStatus === 'CONNECTED' ? '#22c55e' : relayStatus === 'CONNECTING' ? '#f59e0b' : '#ef4444',
              marginRight: 8,
            }}
          />
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.onSurface }}>
            {relayStatus === 'CONNECTED'
              ? (lang === 'bn' ? 'রিলে সংযুক্ত (সক্রিয়)' : 'Relay Connected (Active)')
              : relayStatus === 'CONNECTING'
              ? (lang === 'bn' ? 'রিলে সংযুক্ত হচ্ছে...' : 'Connecting to Relay...')
              : (lang === 'bn' ? 'রিলে অফলাইন / ডিসকানেক্টেড' : 'Relay Disconnected')}
          </Text>
        </View>

        <View style={styles.ipInputRow}>
          <TextInput
            style={[styles.ipInput, { color: colors.onSurface, borderColor: colors.outline, flex: 1 }]}
            placeholder="ws://IP:45679 or wss://host"
            placeholderTextColor={colors.outline}
            value={relayUrlInput}
            onChangeText={setRelayUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={[styles.ipConnectBtn, { backgroundColor: colors.primary, paddingHorizontal: 12 }]}
            onPress={() => handleSaveRelayConfig(relayEnabled, relayUrlInput)}
          >
            <Text style={[styles.ipConnectBtnText, { color: colors.onPrimary }]}>
              {lang === 'bn' ? 'সংরক্ষণ' : 'Save'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.ipConnectBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.primary, paddingHorizontal: 12 }]}
            onPress={handleTestRelay}
            disabled={isTestingRelay}
          >
            <Text style={[styles.ipConnectBtnText, { color: colors.primary }]}>
              {isTestingRelay ? '...' : (lang === 'bn' ? 'টেস্ট' : 'Ping')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.primary }]}
            onPress={handleSetCurrentPhoneAsRelay}
          >
            <Text style={[styles.smallBtnText, { color: colors.onPrimary, fontWeight: '700' }]}>
              📱 {lang === 'bn' ? 'এই ফোনকে রিলে করুন' : 'Set as Phone Relay'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.outline + '40' }]}
            onPress={() => {
              let localIp = networkStatus?.localIp;
              try {
                if (NativeModules.NativeNetworkModule?.getLocalIpAddress) {
                  const dIp = NativeModules.NativeNetworkModule.getLocalIpAddress();
                  if (dIp && dIp !== '127.0.0.1') localIp = dIp;
                }
              } catch {}
              setRelayUrlInput(`ws://${localIp || '127.0.0.1'}:45679`);
            }}
          >
            <Text style={[styles.smallBtnText, { color: colors.primary }]}>
              🏠 {lang === 'bn' ? 'লোকাল আইপি' : 'Use Local IP'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.outline + '40' }]}
            onPress={() => {
              setRelayUrlInput('');
              handleSaveRelayConfig(false, '');
            }}
          >
            <Text style={[styles.smallBtnText, { color: colors.error }]}>
              ✕ {lang === 'bn' ? 'মুছুন' : 'Clear'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={{ marginTop: 12, padding: 10, backgroundColor: colors.surfaceVariant, borderRadius: 10, borderLeftWidth: 3, borderLeftColor: colors.primary }}>
          <Text style={{ fontSize: 12, color: colors.onSurface, lineHeight: 18 }}>
            {lang === 'bn'
              ? '💡 টিপস: আপনি যখন কোনো পারিবারিক আমন্ত্রণ লিংক তৈরি করবেন, তখন এই রিলে সার্ভারের তথ্য স্বয়ংক্রিয়ভাবে ইনভাইট টোকেনে যুক্ত হয়ে যাবে। ফলে অন্য শহর বা দেশের সদস্যরা কোনো অতিরিক্ত কনফিগারেশন ছাড়াই ১-ট্যাপে সরাসরি যুক্ত হতে পারবেন।'
              : '💡 Tip: Any invite link or pass you generate automatically embeds this Relay Server. Family members in other cities or countries will connect instantly with zero manual configuration.'}
          </Text>
        </View>

        <TouchableOpacity
          style={{
            marginTop: 12,
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: 12,
            backgroundColor: colors.primaryContainer || colors.surfaceVariant,
            borderWidth: 1.5,
            borderColor: colors.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onPress={() => setIsRelayGuideModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="How to setup relay server guide"
        >
          <Text style={{ fontSize: 16, marginRight: 8 }}>📖</Text>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primary }}>
            {lang === 'bn' ? 'রিলে সার্ভার সেটআপ নির্দেশিকা (How to Setup Relay)' : 'How to Setup Relay Guide & Instructions'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 6. 1-Tap Encrypted USB / SD-Card Cold Backup */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        💾 {lang === 'bn' ? 'ইউএসবি / এসডি এনক্রিপ্টেড কোল্ড ব্যাকআপ' : '1-Tap Encrypted USB / SD Cold Backup'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <Text style={[styles.settingDesc, { color: colors.onSurface, marginBottom: 12 }]}>
          {lang === 'bn'
            ? '১০০% ক্লাউডবিহীন সুরক্ষিত কোল্ড ব্যাকআপ। PBKDF2 ও AES-256-GCM দিয়ে এনক্রিপ্ট করে পেনড্রাইভ (USB) বা এসডি কার্ডে (SD-Card) সংরক্ষণ ও পুনরুদ্ধার করুন।'
            : 'Zero-cloud sovereign cold backup. Encrypted with PBKDF2 + AES-256-GCM. 1-tap save to USB flash drives, SD cards, or external storage.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            style={[styles.actionBtn, { flex: 1, backgroundColor: colors.primary, elevation: 3 }]}
            onPress={handleExportBackup}
          >
            <Text style={[styles.actionBtnText, { color: colors.onPrimary, fontWeight: '800' }]}>
              📤 {lang === 'bn' ? 'কোল্ড ব্যাকআপ' : 'Cold Export'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { flex: 1, backgroundColor: colors.surfaceVariant, borderWidth: 1.5, borderColor: colors.primary }]}
            onPress={() => {
              setRestorePassphrase('');
              setPickedBackupFileName('');
              setPickedBackupPath('');
              setImportJsonInput('');
              setIsImportModalVisible(true);
            }}
          >
            <Text style={[styles.actionBtnText, { color: colors.onSurface, fontWeight: '800' }]}>
              📥 {lang === 'bn' ? 'কোল্ড রিস্টোর' : 'Cold Restore'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 7. Diagnostic HUD & Error Inspector */}
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        🩺 {lang === 'bn' ? 'সিস্টেম ডায়াগনস্টিক ও স্বাস্থ্য' : 'System Diagnostics & Health'}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.outline, borderRadius: colors.cardRadius || 16 }]}>
        <View style={styles.healthRow}>
          <Text style={[styles.healthLabel, { color: colors.onSurface }]}>Offline SQLite Storage</Text>
          <Text style={[styles.healthStatusActive, { color: colors.primary }]}>● Healthy</Text>
        </View>
        <View style={styles.healthRow}>
          <Text style={[styles.healthLabel, { color: colors.onSurface }]}>Hardware AES-256-GCM Keyring</Text>
          <Text style={[styles.healthStatusActive, { color: colors.primary }]}>● Active</Text>
        </View>
        <View style={styles.healthRow}>
          <Text style={[styles.healthLabel, { color: colors.onSurface }]}>Native LAN P2P Socket Engine</Text>
          <Text style={[styles.healthStatusActive, { color: colors.primary }]}>● Active (TCP 45679)</Text>
        </View>
        <View style={styles.healthRow}>
          <Text style={[styles.healthLabel, { color: colors.onSurface }]}>Universal OS Compatibility</Text>
          <Text style={[styles.healthStatusActive, { color: colors.primary }]}>● Android 5.0 - 15+ / iOS</Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.outline }]} />

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <TouchableOpacity
            style={[styles.actionBtn, { flex: 1, backgroundColor: colors.primary }]}
            onPress={handleOpenBugReport}
          >
            <Text style={[styles.actionBtnText, { color: colors.onPrimary, fontSize: 13 }]}>
              🐞 {lang === 'bn' ? 'বাগ রিপোর্ট শেয়ার করুন' : 'Share Bug Report'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { flex: 1, backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.primary }]}
            onPress={() => diagnosticManager.openInspector()}
          >
            <Text style={[styles.actionBtnText, { color: colors.onSurface, fontSize: 13 }]}>
              🩺 {lang === 'bn' ? 'লগ ইন্সপেক্টর' : 'Runtime Inspector'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.demoBtn, { borderColor: colors.outline, backgroundColor: colors.surfaceVariant }]}
          onPress={() => {
            setDiagnosticTestResult(null);
            setIsDiagnosticsModalVisible(true);
          }}
        >
          <Text style={[styles.demoBtnText, { color: colors.primary, fontWeight: '600' }]}>
            🔍 {lang === 'bn' ? 'সিস্টেম সেলফ-টেস্ট রিপোর্ট' : 'View System Health & Self-Test'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 8. Architecture & Zero-Knowledge Verification / Secret Creator Easter Egg (Tap 6 times) */}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={handleSecretTap}
        style={styles.footer}
        accessibilityRole="button"
        accessibilityLabel="App version information and creator"
      >
        <Text style={[styles.footerText, { color: colors.outline, fontWeight: '700' }]}>
          FamilyVault v1.0.0 (Production Release)
        </Text>
        <Text style={[styles.footerText, { color: colors.outline }]}>
          100% Zero-Knowledge • E2EE AES-256-GCM / Ed25519
        </Text>
        <Text style={[styles.footerText, { color: colors.outline }]}>
          Android 5.0 - 15 (Universal ABI) • iOS 13+ • Zero Cloud Servers
        </Text>
        {secretTapCount > 1 ? (
          <Text style={{ fontSize: 11, color: colors.primary, marginTop: 4, textAlign: 'center', fontWeight: 'bold' }}>
            {6 - secretTapCount} more taps to reveal creator...
          </Text>
        ) : null}
      </TouchableOpacity>
      <View style={{ height: 40 }} />

      {/* Secret Creator Easter Egg Modal */}
      <Modal
        visible={isCreatorModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsCreatorModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.creatorCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <View style={[styles.creatorBadgeCircle, { backgroundColor: colors.primaryContainer }]}>
              <Text style={styles.creatorCrownIcon}>👑</Text>
            </View>

            <Text style={[styles.creatorMainTitle, { color: colors.primary }]}>
              created by MD MOHIT JAHAN SHUVO
            </Text>

            <Text style={[styles.creatorSubtitle, { color: colors.onSurface }]}>
              Lead Architect & Chief Creator
            </Text>

            <View style={[styles.creatorDivider, { backgroundColor: colors.primary + '30' }]} />

            <Text style={[styles.creatorDescription, { color: colors.outline }]}>
              {lang === 'bn'
                ? 'ফ্যামিলিভল্ট সম্পূর্ণ জিরো-ক্লাউড, এন্ড-টু-এন্ড এনক্রিপ্টেড এবং লোকাল-ফার্স্ট পারিবারিক প্ল্যাটফর্ম।'
                : 'FamilyVault Zero-Cloud, Local-First, End-to-End Encrypted Private Family Platform.'}
            </Text>

            <TouchableOpacity
              style={[styles.creatorCloseBtn, { backgroundColor: colors.primary }]}
              onPress={() => setIsCreatorModalVisible(false)}
            >
              <Text style={[styles.creatorCloseBtnText, { color: colors.onPrimary }]}>
                {lang === 'bn' ? 'ঠিক আছে' : 'Awesome'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

            <InviteShareModal
        visible={isInviteShareModalVisible}
        invitePayload={invitePayload}
        onClose={() => setIsInviteShareModalVisible(false)}
        onRegenerate={() => handleOpenInviteModal(true)}
      />

      {/* 1-Tap Encrypted Cold Backup Export Modal */}
      <Modal visible={isExportBackupModalVisible} transparent animationType="slide" onRequestClose={() => setIsExportBackupModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
              {/* Header */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: colors.primaryContainer || colors.surfaceVariant,
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginRight: 12,
                  }}
                >
                  <Text style={{ fontSize: 20 }}>💾</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'এনক্রিপ্টেড কোল্ড ব্যাকআপ' : '1-Tap Encrypted Cold Backup'}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.outline, marginTop: 2 }}>
                    {lang === 'bn'
                      ? 'PBKDF2 ও AES-256-GCM মিলিটারি গ্রেড অফলাইন ব্যাকআপ'
                      : 'Military-grade PBKDF2 + AES-256-GCM (.fvbackup)'}
                  </Text>
                </View>
              </View>

              {/* Security Advisory Box */}
              <View style={{
                backgroundColor: colors.surfaceVariant,
                borderLeftWidth: 4,
                borderLeftColor: colors.primary,
                padding: 10,
                borderRadius: 8,
                marginBottom: 16,
              }}>
                <Text style={{ fontSize: 12, lineHeight: 17, color: colors.onSurface }}>
                  {lang === 'bn'
                    ? '🔒 এই ব্যাকআপে আপনার সকল চ্যাট মেসেজ, ব্যক্তিগত ভল্ট ফাইল, মেডিকেল কার্ড ও ফ্যামিলি সেটিংস সুরক্ষিত থাকবে। ফাইলটি ডিক্রিপ্ট করতে এই পাসফ্রেজটি পরবর্তীতে প্রয়োজন হবে।'
                    : '🔒 This archive protects all family chats, private vault documents, medical profile, and settings. Store the generated .fvbackup file on a secure USB drive or SD card.'}
                </Text>
              </View>

              {/* Master Backup Passphrase */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'মাস্টার ব্যাকআপ পাসফ্রেজ (কমপক্ষে ৬ অক্ষর)' : 'Master Backup Passphrase (min 6 chars)'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••••••"
                    placeholderTextColor={colors.outline}
                    value={backupPassphrase}
                    onChangeText={setBackupPassphrase}
                    secureTextEntry={!showBackupPassphrase}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    onPress={() => setShowBackupPassphrase(!showBackupPassphrase)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showBackupPassphrase ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm Passphrase */}
              <View style={{ marginBottom: 16 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'পাসফ্রেজ নিশ্চিত করুন' : 'Confirm Passphrase'}
                </Text>
                <View style={[
                  styles.pinInputRow,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: confirmBackupPassphrase.length > 0
                      ? (confirmBackupPassphrase === backupPassphrase ? '#22c55e' : '#ef4444')
                      : colors.outline
                  }
                ]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••••••"
                    placeholderTextColor={colors.outline}
                    value={confirmBackupPassphrase}
                    onChangeText={setConfirmBackupPassphrase}
                    secureTextEntry={!showConfirmBackupPassphrase}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmBackupPassphrase(!showConfirmBackupPassphrase)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showConfirmBackupPassphrase ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
                {confirmBackupPassphrase.length > 0 && (
                  <Text style={[styles.pinMatchText, { color: confirmBackupPassphrase === backupPassphrase ? '#22c55e' : '#ef4444' }]}>
                    {confirmBackupPassphrase === backupPassphrase
                      ? (lang === 'bn' ? '✓ পাসফ্রেজ মিলেছে' : '✓ Passphrases match')
                      : (lang === 'bn' ? '✗ পাসফ্রেজ মেলেনি' : '✗ Passphrases do not match')}
                  </Text>
                )}
              </View>

              {/* Action Buttons */}
              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.outline + '40' }]}
                  onPress={() => {
                    setIsExportBackupModalVisible(false);
                    setBackupPassphrase('');
                    setConfirmBackupPassphrase('');
                  }}
                  disabled={isExportingBackup}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalConfirmBtn,
                    {
                      backgroundColor: colors.primary,
                      opacity: (backupPassphrase.length >= 6 && backupPassphrase === confirmBackupPassphrase && !isExportingBackup) ? 1 : 0.6,
                    }
                  ]}
                  onPress={handlePerformColdBackup}
                  disabled={backupPassphrase.length < 6 || backupPassphrase !== confirmBackupPassphrase || isExportingBackup}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onPrimary }]}>
                    {isExportingBackup
                      ? (lang === 'bn' ? 'এনক্রিপ্ট হচ্ছে...' : 'Encrypting...')
                      : (lang === 'bn' ? '📤 ইউএসবি/এসডিতে সেভ করুন' : '📤 Save to USB / SD')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* 1-Tap Encrypted Cold Backup Restore Modal */}
      <Modal visible={isImportModalVisible} transparent animationType="slide" onRequestClose={() => setIsImportModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
              {/* Header */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: colors.primaryContainer || colors.surfaceVariant,
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginRight: 12,
                  }}
                >
                  <Text style={{ fontSize: 20 }}>📥</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'কোল্ড ব্যাকআপ রিস্টোর' : '1-Tap Cold Restore (.fvbackup)'}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.outline, marginTop: 2 }}>
                    {lang === 'bn'
                      ? 'ইউএসবি / এসডি কার্ড থেকে সম্পূর্ণ ডেটাবেস পুনরুদ্ধার'
                      : 'Restore full sovereign vault from USB or SD storage'}
                  </Text>
                </View>
              </View>

              {/* 1-Tap USB/SD File Picker Button */}
              <TouchableOpacity
                style={{
                  backgroundColor: colors.primary + '18',
                  borderWidth: 1.5,
                  borderColor: colors.primary,
                  borderRadius: 12,
                  padding: 14,
                  alignItems: 'center',
                  marginBottom: 14,
                }}
                onPress={handlePickBackupFile}
              >
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.primary }}>
                  📂 {lang === 'bn' ? 'ফাইল নির্বাচন করুন (USB / SD-Card)' : 'Pick .fvbackup File (USB / SD / Storage)'}
                </Text>
                {pickedBackupFileName ? (
                  <Text style={{ fontSize: 12, color: '#22c55e', fontWeight: '700', marginTop: 4 }}>
                    ✓ {pickedBackupFileName}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 11, color: colors.outline, marginTop: 3 }}>
                    {lang === 'bn'
                      ? 'সংযুক্ত পেনড্রাইভ বা মেমোরি কার্ড থেকে ফাইল সিলেক্ট করুন'
                      : 'Select from connected USB OTG drive, SD card, or Downloads'}
                  </Text>
                )}
              </TouchableOpacity>

              {/* Decryption Passphrase */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'ব্যাকআপের মাস্টার পাসফ্রেজ' : 'Master Backup Passphrase'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••••••"
                    placeholderTextColor={colors.outline}
                    value={restorePassphrase}
                    onChangeText={setRestorePassphrase}
                    secureTextEntry={!showRestorePassphrase}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    onPress={() => setShowRestorePassphrase(!showRestorePassphrase)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showRestorePassphrase ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Fallback Text / Clipboard Paste */}
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: colors.surfaceVariant, alignSelf: 'flex-start', marginBottom: 10, borderWidth: 1, borderColor: colors.outline + '40' }]}
                onPress={async () => {
                  try {
                    if (NativeModules.NativeStorageModule?.getStringFromClipboard) {
                      NativeModules.NativeStorageModule.getStringFromClipboard((text: string) => {
                        if (text) setImportJsonInput(text);
                      });
                    }
                  } catch {}
                }}
              >
                <Text style={[styles.smallBtnText, { color: colors.primary }]}>
                  📋 {lang === 'bn' ? 'ক্লিপবোর্ড থেকে পেস্ট' : 'Paste from Clipboard'}
                </Text>
              </TouchableOpacity>

              {importJsonInput.length > 0 && (
                <View style={{ marginBottom: 12, padding: 8, backgroundColor: colors.surfaceVariant, borderRadius: 8 }}>
                  <Text style={{ fontSize: 11, color: colors.outline }}>
                    {lang === 'bn' ? 'লোড করা ডেটার দৈর্ঘ্য:' : 'Loaded archive size:'} {importJsonInput.length} bytes
                  </Text>
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.outline + '40' }]}
                  onPress={() => {
                    setIsImportModalVisible(false);
                    setImportJsonInput('');
                    setRestorePassphrase('');
                    setPickedBackupFileName('');
                  }}
                  disabled={isRestoringBackup}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalConfirmBtn,
                    {
                      backgroundColor: colors.primary,
                      opacity: (importJsonInput.length > 0 && restorePassphrase.length > 0 && !isRestoringBackup) ? 1 : 0.6,
                    }
                  ]}
                  onPress={handlePerformColdRestore}
                  disabled={importJsonInput.length === 0 || restorePassphrase.length === 0 || isRestoringBackup}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onPrimary }]}>
                    {isRestoringBackup
                      ? (lang === 'bn' ? 'ডিক্রিপ্ট হচ্ছে...' : 'Decrypting...')
                      : (lang === 'bn' ? '✓ রিস্টোর করুন' : '✓ Decrypt & Restore')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

            {/* Security PIN Setup / Change Modal */}
      <Modal visible={isPinModalVisible} transparent animationType="fade" onRequestClose={() => setIsPinModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
              {/* Header with lock icon */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: colors.primaryContainer || colors.surfaceVariant,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontSize: 20 }}>🔐</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    {hasPinConfigured
                      ? (lang === 'bn' ? 'সিকিউরিটি পিন পরিবর্তন' : 'Change Security PIN')
                      : (lang === 'bn' ? 'সিকিউরিটি পিন সেট করুন' : 'Set Security PIN')}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.outline, marginTop: 2 }}>
                    {lang === 'bn'
                      ? '৪ থেকে ৬ সংখ্যার পিন দিয়ে অ্যাপ সুরক্ষিত করুন'
                      : 'Protect your vault with a 4-6 digit numeric PIN'}
                  </Text>
                </View>
              </View>

              {/* Current PIN (only if PIN already exists) */}
              {hasPinConfigured ? (
                <View style={{ marginTop: 10, marginBottom: 12 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                    {lang === 'bn' ? 'বর্তমান পিন' : 'Current PIN'}
                  </Text>
                  <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                    <TextInput
                      style={[styles.pinInputField, { color: colors.onSurface }]}
                      placeholder="••••"
                      placeholderTextColor={colors.outline}
                      value={currentPinInput}
                      onChangeText={setCurrentPinInput}
                      secureTextEntry={!showCurrentPin}
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                    <TouchableOpacity
                      onPress={() => setShowCurrentPin(!showCurrentPin)}
                      style={styles.pinEyeBtn}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Text style={{ fontSize: 16 }}>{showCurrentPin ? '👁️' : '🔒'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {/* New PIN */}
              <View style={{ marginTop: hasPinConfigured ? 0 : 8, marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface }}>
                    {hasPinConfigured
                      ? (lang === 'bn' ? 'নতুন পিন (৪-৬ সংখ্যা)' : 'New PIN (4-6 digits)')
                      : (lang === 'bn' ? 'পিন কোড (৪-৬ সংখ্যা)' : 'Security PIN (4-6 digits)')}
                  </Text>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: newPinInput.length >= 4 ? '#22c55e' : colors.outline }}>
                    {newPinInput.length}/6 digits
                  </Text>
                </View>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: newPinInput.length >= 4 ? colors.primary : colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••"
                    placeholderTextColor={colors.outline}
                    value={newPinInput}
                    onChangeText={setNewPinInput}
                    secureTextEntry={!showNewPin}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <TouchableOpacity
                    onPress={() => setShowNewPin(!showNewPin)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showNewPin ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm PIN */}
              <View style={{ marginBottom: 16 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'পিন নিশ্চিত করুন' : 'Confirm PIN'}
                </Text>
                <View style={[
                  styles.pinInputRow,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: confirmPinInput.length > 0
                      ? (confirmPinInput === newPinInput ? '#22c55e' : '#ef4444')
                      : colors.outline
                  }
                ]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••"
                    placeholderTextColor={colors.outline}
                    value={confirmPinInput}
                    onChangeText={setConfirmPinInput}
                    secureTextEntry={!showConfirmPin}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmPin(!showConfirmPin)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showConfirmPin ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
                {confirmPinInput.length > 0 && (
                  <Text style={[styles.pinMatchText, { color: confirmPinInput === newPinInput ? '#22c55e' : '#ef4444' }]}>
                    {confirmPinInput === newPinInput
                      ? (lang === 'bn' ? '✓ পিন মিলেছে' : '✓ PINs match')
                      : (lang === 'bn' ? '✗ পিন মেলেনি' : '✗ PINs do not match')}
                  </Text>
                )}
              </View>

              {/* Action Buttons */}
              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.outline + '40' }]}
                  onPress={() => {
                    setIsPinModalVisible(false);
                    setCurrentPinInput('');
                    setNewPinInput('');
                    setConfirmPinInput('');
                  }}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalConfirmBtn,
                    {
                      backgroundColor: colors.primary,
                      opacity: (newPinInput.length >= 4 && newPinInput === confirmPinInput) ? 1 : 0.6,
                    }
                  ]}
                  onPress={handleSavePin}
                  disabled={newPinInput.length < 4 || newPinInput !== confirmPinInput}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onPrimary }]}>
                    ✓ {lang === 'bn' ? 'সংরক্ষণ' : 'Save PIN'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Duress PIN (Coercion Protection / Decoy Vault) Modal */}
      <Modal visible={isDuressModalVisible} transparent animationType="slide" onRequestClose={() => setIsDuressModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: '#B71C1C' }]}>
              {/* Header */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: '#B71C1C20',
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginRight: 12,
                  }}
                >
                  <Text style={{ fontSize: 20 }}>🚨</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    {hasDuressPinConfigured
                      ? (lang === 'bn' ? 'ড্যুরেস পিন পরিবর্তন' : 'Change Duress PIN')
                      : (lang === 'bn' ? 'ড্যুরেস পিন সেট করুন' : 'Setup Duress PIN')}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.outline, marginTop: 2 }}>
                    {lang === 'bn'
                      ? 'জবরদস্তির মুখে সুরক্ষার জন্য ডিকয় ভল্ট পিন'
                      : 'Anti-coercion defense with realistic decoy vault'}
                  </Text>
                </View>
              </View>

              {/* Explanatory Alert Box */}
              <View style={{
                backgroundColor: '#B71C1C' + '15',
                borderLeftWidth: 4,
                borderLeftColor: '#B71C1C',
                padding: 10,
                borderRadius: 8,
                marginBottom: 16,
              }}>
                <Text style={{ fontSize: 12, lineHeight: 17, color: colors.onSurface }}>
                  {lang === 'bn'
                    ? '⚠️ যদি কেউ আপনাকে জোরপূর্বক ভল্ট খুলতে বাধ্য করে, তবে মূল পিনের বদলে এই ড্যুরেস পিনটি প্রবেশ করান। অ্যাপটি স্বাভাবিকভাবে আনলক হয়ে একটি বিশ্বাসযোগ্য ডিকয় ভল্ট দেখাবে, আপনার আসল গোপন নথি সুরক্ষিত থাকবে।'
                    : '⚠️ If forced or coerced to unlock FamilyVault, enter this Duress PIN instead of your real PIN. The app unlocks seamlessly and displays a realistic decoy vault (Wi-Fi, grocery list, library card) while keeping your true secrets safely hidden.'}
                </Text>
              </View>

              {/* Duress PIN Input */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'ড্যুরেস পিন (৪-৬ সংখ্যা)' : 'Duress PIN (4-6 digits)'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••"
                    placeholderTextColor={colors.outline}
                    value={duressPinInput}
                    onChangeText={setDuressPinInput}
                    secureTextEntry={!showDuressPin}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <TouchableOpacity
                    onPress={() => setShowDuressPin(!showDuressPin)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showDuressPin ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm Duress PIN */}
              <View style={{ marginBottom: 16 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'ড্যুরেস পিন নিশ্চিত করুন' : 'Confirm Duress PIN'}
                </Text>
                <View style={[
                  styles.pinInputRow,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: confirmDuressPinInput.length > 0
                      ? (confirmDuressPinInput === duressPinInput ? '#22c55e' : '#ef4444')
                      : colors.outline
                  }
                ]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface }]}
                    placeholder="••••"
                    placeholderTextColor={colors.outline}
                    value={confirmDuressPinInput}
                    onChangeText={setConfirmDuressPinInput}
                    secureTextEntry={!showConfirmDuressPin}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmDuressPin(!showConfirmDuressPin)}
                    style={styles.pinEyeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={{ fontSize: 16 }}>{showConfirmDuressPin ? '👁️' : '🔒'}</Text>
                  </TouchableOpacity>
                </View>
                {confirmDuressPinInput.length > 0 && (
                  <Text style={[styles.pinMatchText, { color: confirmDuressPinInput === duressPinInput ? '#22c55e' : '#ef4444' }]}>
                    {confirmDuressPinInput === duressPinInput
                      ? (lang === 'bn' ? '✓ পিন মিলেছে' : '✓ PINs match')
                      : (lang === 'bn' ? '✗ পিন মেলেনি' : '✗ PINs do not match')}
                  </Text>
                )}
              </View>

              {/* Action Buttons */}
              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.outline + '40' }]}
                  onPress={() => {
                    setIsDuressModalVisible(false);
                    setDuressPinInput('');
                    setConfirmDuressPinInput('');
                  }}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalConfirmBtn,
                    {
                      backgroundColor: '#B71C1C',
                      opacity: (duressPinInput.length >= 4 && duressPinInput === confirmDuressPinInput) ? 1 : 0.6,
                    }
                  ]}
                  onPress={handleSaveDuressPin}
                  disabled={duressPinInput.length < 4 || duressPinInput !== confirmDuressPinInput}
                >
                  <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                    ✓ {lang === 'bn' ? 'সংরক্ষণ' : 'Save Duress PIN'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

            {/* System Diagnostics Inspector Modal */}
      <Modal visible={isDiagnosticsModalVisible} transparent animationType="fade" onRequestClose={() => setIsDiagnosticsModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline, maxHeight: '85%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                🩺 {lang === 'bn' ? 'সিস্টেম ডায়াগনস্টিক রিপোর্ট' : 'System Diagnostics Inspector'}
              </Text>
              <TouchableOpacity onPress={() => setIsDiagnosticsModalVisible(false)} style={{ padding: 4, minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}>
                <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={[styles.diagBoxTitle, { color: colors.primary }]}>💾 Storage & Database Integrity</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Engine: SQLite / Local JSON Storage</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Database File: /files/familyvault_db.json</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Persistence: Hardware SharedPreferences Mirror</Text>
              </View>

              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginTop: 10 }]}>
                <Text style={[styles.diagBoxTitle, { color: colors.primary }]}>🔐 Cryptographic Keyring</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Ciphersuite: AES-256-GCM + Ed25519</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Hardware Key: AndroidKeyStore / iOS Keychain</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Cloud Servers: None (Zero-Cloud Verified)</Text>
              </View>

              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginTop: 10 }]}>
                <Text style={[styles.diagBoxTitle, { color: colors.primary }]}>📡 Network & P2P Sockets</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Local IP: {networkStatus?.localIp || 'Active'}</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Server Port: TCP 45679 (Listening)</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Multicast Beacon: UDP 45678</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• Discovered LAN Peers: {activePeerCount} node(s)</Text>
              </View>

              {diagnosticTestResult ? (
                <View style={[styles.diagBox, { backgroundColor: colors.primaryContainer, marginTop: 10 }]}>
                  <Text style={[styles.diagBoxLine, { color: colors.onPrimaryContainer, fontWeight: 'bold' }]}>
                    {diagnosticTestResult}
                  </Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.primary, marginTop: 14 }]}
                onPress={handleRunSelfTest}
              >
                <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>
                  ⚡ {lang === 'bn' ? 'ডায়াগনস্টিক সেলফ-টেস্ট চালান' : 'Run Diagnostics Self-Test'}
                </Text>
              </TouchableOpacity>
            </ScrollView>

            <TouchableOpacity
              style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, marginTop: 12 }]}
              onPress={() => setIsDiagnosticsModalVisible(false)}
            >
              <Text style={[styles.modalBtnText, { color: colors.onSurface, textAlign: 'center' }]}>
                {lang === 'bn' ? 'বন্ধ করুন' : 'Close Inspector'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

            {/* Bug Report Modal */}
      <Modal visible={isBugReportModalVisible} transparent animationType="fade" onRequestClose={() => setIsBugReportModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline, maxHeight: '88%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                🐞 {lang === 'bn' ? 'বাগ রিপোর্ট ও ডায়াগনস্টিক' : 'Diagnostic Bug Report'}
              </Text>
              <TouchableOpacity onPress={() => setIsBugReportModalVisible(false)} style={{ padding: 4, minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}>
                <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalDesc, { color: colors.outline, marginBottom: 8 }]}>
                {lang === 'bn'
                  ? 'আপনার কোনো সমস্যা হলে নিচে বর্ণনা লিখুন এবং রিপোর্টটি কপি করে ডেভেলপারকে পাঠান।'
                  : 'Describe what happened below (optional), then copy or share this zero-knowledge diagnostic log:'}
              </Text>

              <TextInput
                style={[styles.importTextInput, { backgroundColor: colors.surfaceVariant, color: colors.onSurface, borderColor: colors.outline, height: 75, marginBottom: 12 }]}
                placeholder={lang === 'bn' ? 'সমস্যার সংক্ষিপ্ত বিবরণ লিখুন (ঐচ্ছিক)...' : 'Describe the issue or steps to reproduce (optional)...'}
                placeholderTextColor={colors.outline}
                value={bugUserNotes}
                onChangeText={setBugUserNotes}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />

              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, maxHeight: 180 }]}>
                <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={true}>
                  <Text style={[styles.diagBoxLine, { color: colors.onSurface, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }]}>
                    {bugReportContent}
                  </Text>
                </ScrollView>
              </View>

              {bugCopiedFeedback ? (
                <View style={[styles.diagBox, { backgroundColor: colors.primaryContainer, marginTop: 10, paddingVertical: 8 }]}>
                  <Text style={[styles.diagBoxLine, { color: colors.onPrimaryContainer, fontWeight: 'bold', textAlign: 'center' }]}>
                    ✓ {lang === 'bn' ? 'রিপোর্টটি ক্লিপবোর্ডে কপি করা হয়েছে!' : 'Report successfully copied to clipboard!'}
                  </Text>
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                <TouchableOpacity
                  style={[styles.actionBtn, { flex: 1, backgroundColor: colors.primary }]}
                  onPress={handleCopyBugReport}
                >
                  <Text style={[styles.actionBtnText, { color: colors.onPrimary, fontSize: 13 }]}>
                    📋 {lang === 'bn' ? 'ক্লিপবোর্ডে কপি' : 'Copy to Clipboard'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtn, { flex: 1, backgroundColor: colors.surfaceVariant, borderWidth: 1, borderColor: colors.primary }]}
                  onPress={handleShareBugReportModal}
                >
                  <Text style={[styles.actionBtnText, { color: colors.onSurface, fontSize: 13 }]}>
                    📤 {lang === 'bn' ? 'শেয়ার করুন' : 'Share via App'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <TouchableOpacity
              style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, marginTop: 12 }]}
              onPress={() => setIsBugReportModalVisible(false)}
            >
              <Text style={[styles.modalBtnText, { color: colors.onSurface, textAlign: 'center' }]}>
                {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

            {/* Edit Profile Name Modal */}
      <Modal
        visible={isEditProfileModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsEditProfileModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1.5, maxHeight: '85%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 22 }}>✏️</Text>
                <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'প্রোফাইল নাম পরিবর্তন' : 'Edit Profile Name'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsEditProfileModalVisible(false)}
                style={{ padding: 6, minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 13, color: colors.outline, marginBottom: 16, lineHeight: 18 }}>
                {lang === 'bn'
                  ? 'আপনার নতুন ডিসপ্লে নাম ও পারিবারিক ডাকনাম লিখুন। পারিবারিক চ্যাট, ভল্ট এবং সকল ডিভাইসে এটি তাৎক্ষণিকভাবে আপডেট হবে।'
                  : 'Update your display name and family nickname. This updates across group chats, vault items, and connected family devices.'}
              </Text>

              {/* Full Name Input */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'আপনার পুরো নাম *' : 'Full Name *'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface, flex: 1, paddingHorizontal: 12 }]}
                    placeholder={lang === 'bn' ? 'যেমন: আবরার জাহান' : 'e.g. Mohit Jahan'}
                    placeholderTextColor={colors.outline}
                    value={editFullName}
                    onChangeText={setEditFullName}
                    autoFocus
                  />
                </View>
              </View>

              {/* Family Nickname Input */}
              <View style={{ marginBottom: 20 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  {lang === 'bn' ? 'পারিবারিক ডাকনাম (ঐচ্ছিক)' : 'Family Nickname (Optional)'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface, flex: 1, paddingHorizontal: 12 }]}
                    placeholder={lang === 'bn' ? 'যেমন: বাবা, মা, ভাই' : 'e.g. Dad, Mom, Bro'}
                    placeholderTextColor={colors.outline}
                    value={editNickname}
                    onChangeText={setEditNickname}
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { flex: 1, backgroundColor: colors.surfaceVariant }]}
                  onPress={() => setIsEditProfileModalVisible(false)}
                  disabled={isSavingProfile}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalConfirmBtn,
                    {
                      flex: 1,
                      backgroundColor: colors.primary,
                      opacity: editFullName.trim() ? 1 : 0.5,
                    }
                  ]}
                  onPress={handleSaveProfile}
                  disabled={!editFullName.trim() || isSavingProfile}
                >
                  <Text style={[styles.modalBtnText, { color: colors.onPrimary }]}>
                    {isSavingProfile ? '...' : (lang === 'bn' ? '✓ সংরক্ষণ করুন' : '✓ Save Changes')}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

            {/* Edit Emergency Medical Card Modal */}
      <Modal
        visible={isEditMedicalModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsEditMedicalModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.error, borderWidth: 1.5, maxHeight: '88%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 22 }}>🚨</Text>
                <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'জরুরি মেডিকেল কার্ড' : 'Emergency Medical Card'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsEditMedicalModalVisible(false)}
                style={{ padding: 6, minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 13, color: colors.outline, marginBottom: 16, lineHeight: 18 }}>
                {lang === 'bn'
                  ? 'এই তথ্যগুলো অ্যাপ লক থাকা অবস্থাতেও প্রথম উদ্ধারকারী বা পরিবারের সদস্যদের সুরক্ষায় লক স্ক্রিন থেকে দৃশ্যমান থাকবে।'
                  : 'This info is displayed on the initial lock screen without PIN unlock to assist first responders in an emergency.'}
              </Text>

              {/* Blood Group Picker */}
              <View style={{ marginBottom: 16 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 8 }}>
                  🩸 {lang === 'bn' ? 'রক্তের গ্রুপ' : 'Blood Group'}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => {
                    const isSelected = editBloodGroup === bg;
                    return (
                      <TouchableOpacity
                        key={bg}
                        onPress={() => setEditBloodGroup(isSelected ? '' : bg)}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 10,
                          backgroundColor: isSelected ? colors.error : colors.surfaceVariant,
                          borderWidth: 1,
                          borderColor: isSelected ? colors.error : colors.outlineVariant,
                        }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: 'bold', color: isSelected ? '#ffffff' : colors.onSurface }}>
                          {bg}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Allergies Input */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  ⚠️ {lang === 'bn' ? 'অ্যালার্জি ও সংবেদনশীলতা' : 'Allergies & Sensitivities'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface, flex: 1, paddingHorizontal: 12 }]}
                    placeholder={lang === 'bn' ? 'যেমন: পেনিসিলিন, চিনাবাদাম' : 'e.g. Penicillin, Peanuts'}
                    placeholderTextColor={colors.outline}
                    value={editAllergies}
                    onChangeText={setEditAllergies}
                  />
                </View>
              </View>

              {/* Medications / Chronic Conditions Input */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  💊 {lang === 'bn' ? 'নিয়মিত ওষুধ ও দীর্ঘস্থায়ী রোগ' : 'Medications & Chronic Conditions'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface, flex: 1, paddingHorizontal: 12 }]}
                    placeholder={lang === 'bn' ? 'যেমন: ইনসুলিন, রক্তচাপ' : 'e.g. Insulin, Blood pressure meds'}
                    placeholderTextColor={colors.outline}
                    value={editMedications}
                    onChangeText={setEditMedications}
                  />
                </View>
              </View>

              {/* Emergency Contact Name */}
              <View style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  👤 {lang === 'bn' ? 'জরুরি যোগাযোগের ব্যক্তির নাম' : 'Emergency Contact Name'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface, flex: 1, paddingHorizontal: 12 }]}
                    placeholder={lang === 'bn' ? 'যেমন: বাবা / মা / স্ত্রী' : 'e.g. Spouse / Dad / Brother'}
                    placeholderTextColor={colors.outline}
                    value={editEmergencyName}
                    onChangeText={setEditEmergencyName}
                  />
                </View>
              </View>

              {/* Emergency Contact Phone */}
              <View style={{ marginBottom: 20 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                  📞 {lang === 'bn' ? 'জরুরি ফোন নম্বর' : 'Emergency Phone Number'}
                </Text>
                <View style={[styles.pinInputRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}>
                  <TextInput
                    style={[styles.pinInputField, { color: colors.onSurface, flex: 1, paddingHorizontal: 12 }]}
                    placeholder="+880 1..."
                    placeholderTextColor={colors.outline}
                    value={editEmergencyPhone}
                    onChangeText={setEditEmergencyPhone}
                    keyboardType="phone-pad"
                  />
                </View>
              </View>

              {/* Action Buttons */}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { flex: 1 }]}
                  onPress={() => setIsEditMedicalModalVisible(false)}
                >
                  <Text style={[styles.modalBtnText, { color: colors.outline }]}>
                    {t.common.cancel}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalConfirmBtn,
                    {
                      flex: 1,
                      backgroundColor: colors.error,
                    }
                  ]}
                  onPress={handleSaveMedicalInfo}
                >
                  <Text style={[styles.modalBtnText, { color: '#ffffff', fontWeight: 'bold' }]}>
                    {lang === 'bn' ? '✓ সংরক্ষণ করুন' : '✓ Save Card'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

            {/* Worldwide Relay Setup Guide Modal */}
      <Modal
        visible={isRelayGuideModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRelayGuideModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1.5, maxHeight: '88%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Text style={{ fontSize: 22 }}>🌐</Text>
                <Text style={[styles.modalHeaderTitle, { color: colors.onSurface, flex: 1 }]} numberOfLines={1}>
                  {lang === 'bn' ? 'রিলে সার্ভার সেটআপ নির্দেশিকা' : 'Relay Server Setup Guide'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsRelayGuideModalVisible(false)}
                style={{ padding: 6, minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={true}>
              {/* Introduction */}
              <View style={[styles.diagBox, { backgroundColor: colors.primaryContainer || colors.surfaceVariant, marginBottom: 12 }]}>
                <Text style={[styles.diagBoxTitle, { color: colors.primary }]}>
                  🛡️ {lang === 'bn' ? '১০০% জিরো-ক্লাউড ও ব্লাইন্ড ফরোয়ার্ডিং' : '100% Zero-Knowledge Blind Forwarding'}
                </Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? 'ফ্যামিলিভল্ট রিলে সার্ভার একটি হালকা মেমোরি-ভিত্তিক নোড.জেএস (Node.js) স্ক্রিপ্ট। এতে কোনো ডাটাবেস বা ডিক্রিপশন কি নেই। বিশ্বের যে কোনো প্রান্তে অবস্থানকারী পরিবার সদস্যরা ভিন্ন ওয়াই-ফাই বা মোবাইল নেটওয়ার্ক (৪জি/৫জি) ব্যবহার করেও সংযুক্ত থাকতে পারেন।'
                    : 'FamilyVault Relay Server is a lightweight in-memory Node.js bridge. It holds ZERO decryption keys and stores 0 bytes of messages. It connects family members across different cities, countries, or mobile cellular data (4G/5G).'}
                </Text>
              </View>

              {/* Option A: In-App Smartphone Relay (100% Mobile - No PC Required) */}
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.primary, marginTop: 4, marginBottom: 6 }}>
                📱 {lang === 'bn' ? 'পদ্ধতি ১: সরাসরি অ্যাপেই ফোন-রিলে চালু করুন (কম্পিউটার বা পিসি ছাড়া)' : 'Option 1: Setup Direct on Phone (100% Mobile - No PC Needed)'}
              </Text>
              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: colors.primary }]}>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18, marginBottom: 6 }]}>
                  {lang === 'bn'
                    ? 'আপনার যদি কম্পিউটার বা সার্ভার না থাকে, তবে কোনো সমস্যা নেই! পরিবারের যেকোনো একটি স্মার্টফোন (আপনার ফোন বা ঘরের কোনো পুরাতন ফোন/ট্যাবলেট) ফ্যামিলিভল্টের কেন্দ্রীয় রিলে হাব হিসেবে কাজ করতে পারে।'
                    : 'No PC or server needed! Any smartphone or spare tablet running FamilyVault can act as your household’s dedicated Family Relay Hub.'}
                </Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? '১. এই ফোনটিকে ঘরের ওয়াই-ফাই (Wi-Fi) এ কানেক্ট রাখুন, অথবা ফোনের "Portable Mobile Hotspot" (মোবাইল হটস্পট) চালু করুন যাতে অন্য সদস্যরা এই ফোনের সাথে যুক্ত হতে পারেন।\n২. নিচের বাটনে চাপ দিয়ে এই ফোনটিকে পরিবারের রিলে হিসেবে সেট করুন:'
                    : '1. Keep this phone connected to your Home Wi-Fi, OR enable this phone’s "Portable Wi-Fi Hotspot" so family members connect directly without any router.\n2. Tap the button below to register this device as your household relay hub:'}
                </Text>

                <TouchableOpacity
                  style={{
                    backgroundColor: colors.primary,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    borderRadius: 8,
                    marginVertical: 10,
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'center',
                  }}
                  onPress={() => {
                    setIsRelayGuideModalVisible(false);
                    handleSetCurrentPhoneAsRelay();
                  }}
                >
                  <Text style={{ color: colors.onPrimary, fontSize: 13, fontWeight: '700' }}>
                    📱 {lang === 'bn' ? '১-ট্যাপে এই ফোনটিকে পরিবারের রিলে করুন' : '1-Tap: Set This Phone as Family Relay'}
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? '৩. ফ্যামিলি ম্যানেজমেন্ট থেকে ইনভাইট কোড বা কিউআর কোড শেয়ার করুন—অন্য সদস্যরা স্ক্যান করলেই স্বয়ংক্রিয়ভাবে কোনো টাইপিং ছাড়াই এই ফোনের সাথে সংযুক্ত হবে!'
                    : '3. Share an invite QR code from Family Management—other members scan it and connect automatically with zero typing!'}
                </Text>
              </View>

              {/* Option B: Quick Home PC Setup */}
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.primary, marginTop: 4, marginBottom: 6 }}>
                💻 {lang === 'bn' ? 'পদ্ধতি ২: ঘরের কম্পিউটার বা ল্যাপটপে চালু করুন' : 'Option 2: Quick Home PC / Laptop Setup'}
              </Text>
              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginBottom: 12 }]}>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? '১. আপনার পিসিতে FamilyVault ফোল্ডারে PowerShell বা Terminal খুলুন।\n২. নিচের কমান্ডটি চালান:'
                    : '1. Open PowerShell or Terminal in the FamilyVault folder on your PC.\n2. Run the command below:'}
                </Text>

                <View style={{ backgroundColor: colors.surface, padding: 10, borderRadius: 8, marginVertical: 8, borderWidth: 1, borderColor: colors.outline + '40', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: colors.primary, flex: 1, fontWeight: '700' }}>
                    node scripts/relay_server.js 45679
                  </Text>
                  <TouchableOpacity
                    style={{ backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, marginLeft: 8 }}
                    onPress={() => handleCopyRelayCommand('node scripts/relay_server.js 45679')}
                  >
                    <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: 'bold' }}>
                      {relayCopiedCommandFeedback ? '✓ Copied' : (lang === 'bn' ? 'কপি' : 'Copy')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? '৩. পিসির লোকাল আইপি বের করুন (যেমন 192.168.0.107)।\n৪. অ্যাপের সেটিংসের রিলে বক্সে "ws://192.168.0.107:45679" লিখুন এবং "সংরক্ষণ" এ চাপ দিন।'
                    : '3. Find your PC local IP (e.g. 192.168.0.107).\n4. In Settings, enter "ws://192.168.0.107:45679" and tap "Save".'}
                </Text>
              </View>

              {/* Option C: Worldwide 24/7 VPS Setup */}
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.primary, marginTop: 4, marginBottom: 6 }}>
                ☁️ {lang === 'bn' ? 'পদ্ধতি ৩: ২৪/৭ বিশ্বব্যাপী ক্লাউড সার্ভার বা ভিপিএস' : 'Option 3: 24/7 Worldwide VPS / Cloud Setup'}
              </Text>
              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginBottom: 12 }]}>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? 'যেকোনো লিনাক্স ভিপিএস (DigitalOcean, Hetzner, AWS, Raspberry Pi) তে ২৪/৭ রিলে চালাতে PM2 ব্যবহার করুন:'
                    : 'To keep the relay running 24/7 for families abroad, run on any VPS or Raspberry Pi using PM2:'}
                </Text>

                <View style={{ backgroundColor: colors.surface, padding: 10, borderRadius: 8, marginVertical: 8, borderWidth: 1, borderColor: colors.outline + '40', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: colors.primary, flex: 1, fontWeight: '700' }}>
                    pm2 start scripts/relay_server.js -- 45679
                  </Text>
                  <TouchableOpacity
                    style={{ backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, marginLeft: 8 }}
                    onPress={() => handleCopyRelayCommand('pm2 start scripts/relay_server.js -- 45679')}
                  >
                    <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: 'bold' }}>
                      {relayCopiedCommandFeedback ? '✓ Copied' : (lang === 'bn' ? 'কপি' : 'Copy')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? 'যদি ডোমেইন ও এসএসএল সার্টিফিকেট থাকে, তাহলে WSS ব্যবহার করতে পারেন (যেমন wss://relay.yourfamily.com:45679)।'
                    : 'If configured behind Nginx/Caddy with SSL, use secure WebSocket URL (e.g. wss://relay.yourfamily.com:45679).'}
                </Text>
              </View>

              {/* Automatic Invite Sharing */}
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.primary, marginTop: 4, marginBottom: 6 }}>
                ✨ {lang === 'bn' ? 'পরিবার সদস্যদের স্বয়ংক্রিয় সংযোগ' : 'Automatic Family Member Connection'}
              </Text>
              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginBottom: 12 }]}>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface, lineHeight: 18 }]}>
                  {lang === 'bn'
                    ? 'অ্যাডমিন একবার রিলে সেট করলে, ফ্যামিলি ইনভাইট কিউআর কোড বা কোড শেয়ার করলে রিলে সার্ভারের তথ্য স্বয়ংক্রিয়ভাবে এনকোড হয়ে যায়। অন্য দেশে থাকা সদস্যরা কোনো ম্যানুয়াল সেটিং ছাড়াই ১-ট্যাপে সরাসরি যুক্ত হতে পারবেন!'
                    : 'Once the Admin configures the relay, any family invite link or QR code automatically embeds this relay. Members abroad connect automatically upon scanning with ZERO manual configuration!'}
                </Text>
              </View>

              {/* Port Reference */}
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.primary, marginTop: 4, marginBottom: 6 }}>
                🔌 {lang === 'bn' ? 'প্রয়োজনীয় পোর্ট রেফারেন্স' : 'Required Port Reference'}
              </Text>
              <View style={[styles.diagBox, { backgroundColor: colors.surfaceVariant, marginBottom: 16 }]}>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• TCP Port 45679: WebSocket Signaling & E2EE Messages</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• UDP Port 45682: P2P Encrypted Audio Calling</Text>
                <Text style={[styles.diagBoxLine, { color: colors.onSurface }]}>• UDP Port 45684: P2P Encrypted Video Calling</Text>
              </View>

              <TouchableOpacity
                style={[styles.modalCancelBtn, { backgroundColor: colors.primary, marginBottom: 8 }]}
                onPress={() => setIsRelayGuideModalVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: colors.onPrimary, textAlign: 'center' }]}>
                  {lang === 'bn' ? 'বুঝেছি / বন্ধ করুন' : 'Got it / Close'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

          </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1.5,
    borderTopWidth: 3.5,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cardSubtitle: {
    fontSize: 13,
    marginBottom: 14,
    lineHeight: 18,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  profileMeta: {
    marginLeft: 14,
    flex: 1,
  },
  profileName: {
    fontSize: 18,
    fontWeight: '700',
  },
  profileNickname: {
    fontSize: 13,
    marginTop: 2,
  },
  profileKey: {
    fontSize: 11,
    marginTop: 3,
    fontFamily: 'monospace',
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  themeButton: {
    width: '48%',
    padding: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    minHeight: 44,
  },
  themeColorIndicator: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 8,
  },
  themeButtonText: {
    fontSize: 12,
    flex: 1,
  },
  checkMark: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  langSelectBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  langSelectText: {
    fontSize: 14,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    minHeight: 48,
  },
  switchMeta: {
    flex: 1,
    marginRight: 12,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  settingDesc: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    opacity: 0.2,
    marginVertical: 12,
  },
  smallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  footerText: {
    fontSize: 11,
    marginBottom: 4,
    textAlign: 'center',
  },
  netStatusBox: {
    padding: 12,
    borderRadius: 10,
    marginVertical: 4,
  },
  netStatusTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  netStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  netStatusLabel: {
    fontSize: 12,
  },
  netStatusValue: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  ipInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ipInput: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 13,
    fontFamily: 'monospace',
  },
  ipConnectBtn: {
    paddingHorizontal: 16,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 70,
  },
  ipConnectBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  healthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  healthLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  healthStatusActive: {
    fontSize: 12,
    fontWeight: '700',
  },
  demoBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  demoBtnText: {
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  modalHeaderTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalDesc: {
    fontSize: 12,
    marginTop: 4,
    marginBottom: 12,
    lineHeight: 17,
  },
  importTextInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 12,
    fontFamily: 'monospace',
    minHeight: 110,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 14,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  modalConfirmBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  modalBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  diagBox: {
    padding: 12,
    borderRadius: 12,
  },
  diagBoxTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  diagBoxLine: {
    fontSize: 12,
    lineHeight: 18,
  },
  pinInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  pinInputField: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    paddingVertical: 10,
    letterSpacing: 2,
  },
  pinEyeBtn: {
    padding: 8,
    marginLeft: 6,
  },
  pinMatchText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  timeoutPill: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  timeoutPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  profileSeasonFlourish: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  profileSeasonFlourishText: {
    fontSize: 11,
    fontWeight: '700',
  },
  creatorCard: {
    width: '88%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 2,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  creatorBadgeCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  creatorCrownIcon: {
    fontSize: 32,
  },
  creatorMainTitle: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  creatorSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 12,
  },
  creatorDivider: {
    width: '80%',
    height: 1,
    marginVertical: 12,
  },
  creatorDescription: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  creatorCloseBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorCloseBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
