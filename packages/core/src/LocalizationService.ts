import { SupportedLanguage } from '@familyvault/shared-types';

export interface TranslationDictionary {
  common: {
    appName: string;
    cancel: string;
    save: string;
    delete: string;
    confirm: string;
    offline: string;
    directLan: string;
    nearbyP2p: string;
    directInternet: string;
    encryptedRelay: string;
    close: string;
    error: string;
    success: string;
  };
  auth: {
    title: string;
    fullName: string;
    familyNickname: string;
    familyName: string;
    createAccount: string;
    unlockVault: string;
    inviteCode: string;
    joinFamily: string;
    quickStart: string;
    enterCode: string;
  };
  chat: {
    title: string;
    typeMessage: string;
    send: string;
    voiceNote: string;
    searchMessages: string;
    deletedMessage: string;
    reply: string;
    copy: string;
    star: string;
    pin: string;
  };
  organizer: {
    calendar: string;
    tasks: string;
    notes: string;
    shoppingLists: string;
    reminders: string;
    addItem: string;
    dueSoon: string;
    completed: string;
    priority: string;
    low: string;
    medium: string;
    high: string;
  };
  safety: {
    sosTitle: string;
    triggerSos: string;
    liveLocation: string;
    stopSharing: string;
    batteryLevel: string;
    checkIn: string;
    safeArrival: string;
    emergencyContacts: string;
    resolve: string;
    resolved: string;
    locationServicesRequired: string;
  };
  vault: {
    title: string;
    personalOnly: string;
    sharedFamily: string;
    importDoc: string;
    unlockBiometrics: string;
    lockNow: string;
    documents: string;
    passports: string;
    financial: string;
    medical: string;
    privateNotes: string;
    copied: string;
    updated: string;
  };
  memories: {
    title: string;
    postMemory: string;
    captionPlaceholder: string;
    albums: string;
    timeline: string;
    createAlbum: string;
    emptyTimeline: string;
  };
  settings: {
    title: string;
    profile: string;
    deviceSecurity: string;
    biometrics: string;
    network: string;
    wifiDiscovery: string;
    bluetooth: string;
    autoLock: string;
    backup: string;
    recovery: string;
    exportBackup: string;
    importBackup: string;
    diagnosticTitle: string;
    runDiagnostics: string;
    lockNow: string;
  };
  call: {
    incomingCall: string;
    outgoingCall: string;
    calling: string;
    ringing: string;
    connected: string;
    callEnded: string;
    mute: string;
    unmute: string;
    speaker: string;
    camera: string;
    flip: string;
    accept: string;
    decline: string;
    endCall: string;
    busy: string;
  };
  security: {
    title: string;
    auditLog: string;
    trustScore: string;
    verifiedDevices: string;
    hardwareProtection: string;
    encryptionStatus: string;
  };
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  en: {
    common: {
      appName: 'FamilyVault',
      cancel: 'Cancel',
      save: 'Save',
      delete: 'Delete',
      confirm: 'Confirm',
      offline: 'Offline (Queued)',
      directLan: 'Direct Home Wi-Fi',
      nearbyP2p: 'Direct Nearby P2P',
      directInternet: 'Direct Internet P2P',
      encryptedRelay: 'Encrypted Relay',
      close: 'Close',
      error: 'Error',
      success: 'Success',
    },
    auth: {
      title: 'Private Family Platform',
      fullName: 'Full Name',
      familyNickname: 'Family Nickname',
      familyName: 'Family Name',
      createAccount: 'Create Family Account',
      unlockVault: 'Unlock Vault',
      inviteCode: 'Family Invitation Token',
      joinFamily: 'Join Family with Invite Code',
      quickStart: 'Instant Quick Start',
      enterCode: 'Enter 15-minute invite code',
    },
    chat: {
      title: 'Family Messages',
      typeMessage: 'Type an encrypted message...',
      send: 'Send',
      voiceNote: 'Hold to record voice note',
      searchMessages: 'Search encrypted messages',
      deletedMessage: 'This message was deleted',
      reply: 'Reply',
      copy: 'Copy',
      star: 'Star',
      pin: 'Pin',
    },
    organizer: {
      calendar: 'Family Calendar',
      tasks: 'Family Tasks',
      notes: 'Shared Notes',
      shoppingLists: 'Shopping Lists',
      reminders: 'Reminders',
      addItem: 'Add Item',
      dueSoon: 'Due Soon',
      completed: 'Completed',
      priority: 'Priority',
      low: 'Low',
      medium: 'Medium',
      high: 'High',
    },
    safety: {
      sosTitle: 'Family Emergency SOS',
      triggerSos: 'TRIGGER SOS ALERT',
      liveLocation: 'Share Live Location',
      stopSharing: 'Stop Location Sharing',
      batteryLevel: 'Battery',
      checkIn: 'Send Check-In',
      safeArrival: 'Safe Arrival',
      emergencyContacts: 'Emergency Contacts',
      resolve: 'Mark as Resolved',
      resolved: 'Resolved',
      locationServicesRequired: 'Location services not configured',
    },
    vault: {
      title: 'Secure Vault',
      personalOnly: 'Personal Documents (Private)',
      sharedFamily: 'Shared Family Vault',
      importDoc: 'Import Secure File',
      unlockBiometrics: 'Unlock with Biometrics / PIN',
      lockNow: 'Lock Vault',
      documents: 'Documents',
      passports: 'Passports & IDs',
      financial: 'Financial & Legal',
      medical: 'Medical Records',
      privateNotes: 'Private Notes',
      copied: 'Secret copied to clipboard',
      updated: 'Secret updated successfully',
    },
    memories: {
      title: 'Family Memories',
      postMemory: 'Post Memory',
      captionPlaceholder: 'Share a family moment or story...',
      albums: 'Albums',
      timeline: 'Timeline',
      createAlbum: 'Create Album',
      emptyTimeline: 'No memories posted yet. Be the first to share!',
    },
    settings: {
      title: 'Settings & Security',
      profile: 'Family Member Profile',
      deviceSecurity: 'Device Security & Keystore',
      biometrics: 'Biometric / PIN Protection',
      network: 'Local P2P Network',
      wifiDiscovery: 'Home Wi-Fi Auto-Discovery',
      bluetooth: 'Bluetooth P2P Mesh',
      autoLock: 'Auto-Lock Timeout',
      backup: 'Encrypted Vault Backup',
      recovery: 'Disaster Recovery & Restore',
      exportBackup: 'Export Encrypted Backup',
      importBackup: 'Import Backup File',
      diagnosticTitle: 'P2P Network Diagnostics',
      runDiagnostics: 'Run Self-Test',
      lockNow: 'Lock App Now',
    },
    call: {
      incomingCall: 'Incoming Call',
      outgoingCall: 'Calling...',
      calling: 'Calling...',
      ringing: 'Ringing...',
      connected: 'Connected',
      callEnded: 'Call Ended',
      mute: 'Mute',
      unmute: 'Unmute',
      speaker: 'Speaker',
      camera: 'Camera',
      flip: 'Flip',
      accept: 'Accept',
      decline: 'Decline',
      endCall: 'End Call',
      busy: 'Line Busy',
    },
    security: {
      title: 'Security Center',
      auditLog: 'Tamper-Evident Audit Log',
      trustScore: 'Family Mesh Trust Score',
      verifiedDevices: 'Verified Devices',
      hardwareProtection: 'Hardware Enclave Protection',
      encryptionStatus: 'End-to-End Encryption Active',
    },
  },
  bn: {
    common: {
      appName: 'ফ্যামিলিভল্ট',
      cancel: 'বাতিল',
      save: 'সংরক্ষণ করুন',
      delete: 'মুছে ফেলুন',
      confirm: 'নিশ্চিত করুন',
      offline: 'অফলাইন (কিউড)',
      directLan: 'সরাসরি হোম ওয়াই-ফাই',
      nearbyP2p: 'কাছাকাছি সরাসরি পি২পি',
      directInternet: 'সরাসরি ইন্টারনেট পি২পি',
      encryptedRelay: 'এনক্রিপ্ট করা রিলে',
      close: 'বন্ধ করুন',
      error: 'ত্রুটি',
      success: 'সফল',
    },
    auth: {
      title: 'ব্যক্তিগত পারিবারিক প্ল্যাটফর্ম',
      fullName: 'পুরো নাম',
      familyNickname: 'পারিবারিক ডাকনাম',
      familyName: 'পরিবারের নাম',
      createAccount: 'পারিবারিক অ্যাকাউন্ট তৈরি করুন',
      unlockVault: 'ভল্ট আনলক করুন',
      inviteCode: 'পারিবারিক আমন্ত্রণ কোড',
      joinFamily: 'আমন্ত্রণ কোড দিয়ে পরিবারে যোগ দিন',
      quickStart: 'তাৎক্ষণিক ডেমো শুরু করুন',
      enterCode: '১৫ মিনিটের কোডটি লিখুন',
    },
    chat: {
      title: 'পারিবারিক বার্তা',
      typeMessage: 'এনক্রিপ্ট করা বার্তা লিখুন...',
      send: 'পাঠান',
      voiceNote: 'ভয়েস রেকর্ড করতে চেপে রাখুন',
      searchMessages: 'বার্তা খুঁজুন',
      deletedMessage: 'এই বার্তাটি মুছে ফেলা হয়েছে',
      reply: 'উত্তর দিন',
      copy: 'কপি',
      star: 'স্টার',
      pin: 'পিন',
    },
    organizer: {
      calendar: 'পারিবারিক ক্যালেন্ডার',
      tasks: 'কাজের তালিকা',
      notes: 'শেয়ার করা নোট',
      shoppingLists: 'বাজারের তালিকা',
      reminders: 'অনুস্মারক',
      addItem: 'নতুন যুক্ত করুন',
      dueSoon: 'শীঘ্রই সমাপ্তব্য',
      completed: 'সম্পন্ন',
      priority: 'অগ্রাধিকার',
      low: 'কম',
      medium: 'সাধারণ',
      high: 'জরুরি',
    },
    safety: {
      sosTitle: 'জরুরি এসওএস সংকেত',
      triggerSos: 'জরুরি সংকেত পাঠান',
      liveLocation: 'লাইভ অবস্থান শেয়ার করুন',
      stopSharing: 'অবস্থান শেয়ার বন্ধ করুন',
      batteryLevel: 'ব্যাটারি',
      checkIn: 'চেক-ইন পাঠান',
      safeArrival: 'নিরাপদ আগমন বার্তা',
      emergencyContacts: 'জরুরি যোগাযোগসমূহ',
      resolve: 'সমাধান চিহ্নিত করুন',
      resolved: 'সমাধানকৃত',
      locationServicesRequired: 'লোকেশন সার্ভিস কনফিগার করা নেই',
    },
    vault: {
      title: 'নিরাপদ ভল্ট',
      personalOnly: 'ব্যক্তিগত নথি (সম্পূর্ণ গোপন)',
      sharedFamily: 'পারিবারিক শেয়ার্ড ভল্ট',
      importDoc: 'ফাইল যুক্ত করুন',
      unlockBiometrics: 'বায়োমেট্রিক / পিন দিয়ে আনলক করুন',
      lockNow: 'ভল্ট লক করুন',
      documents: 'নথিপত্র',
      passports: 'পাসপোর্ট ও এনআইডি',
      financial: 'ব্যাংক ও আর্থিক',
      medical: 'মেডিকেল রেকর্ড',
      privateNotes: 'গোপন নোট',
      copied: 'গোপন তথ্য ক্লিপবোর্ডে কপি হয়েছে',
      updated: 'তথ্য সফলভাবে আপডেট করা হয়েছে',
    },
    memories: {
      title: 'পারিবারিক স্মৃতি',
      postMemory: 'স্মৃতি শেয়ার করুন',
      captionPlaceholder: 'পারিবারিক মুহূর্ত বা গল্প লিখুন...',
      albums: 'অ্যালবামসমূহ',
      timeline: 'টাইমলাইন',
      createAlbum: 'নতুন অ্যালবাম',
      emptyTimeline: 'এখনও কোনো স্মৃতি পোস্ট করা হয়নি। প্রথম স্মৃতি শেয়ার করুন!',
    },
    settings: {
      title: 'সেটিংস ও নিরাপত্তা',
      profile: 'পারিবারিক প্রোফাইল',
      deviceSecurity: 'ডিভাইস নিরাপত্তা ও কি-স্টোর',
      biometrics: 'বায়োমেট্রিক ও পিন সুরক্ষা',
      network: 'লোকাল পি২পি নেটওয়ার্ক',
      wifiDiscovery: 'হোম ওয়াই-ফাই অটো-ডিসকভারি',
      bluetooth: 'ব্লুটুথ পি২পি মেশ',
      autoLock: 'অটো-লক সময়সীমা',
      backup: 'এনক্রিপ্ট করা ব্যাকআপ',
      recovery: 'পুনরুদ্ধার ও রিস্টোর',
      exportBackup: 'এনক্রিপ্ট করা ফাইল রপ্তানি',
      importBackup: 'ব্যাকআপ ফাইল আমদানি',
      diagnosticTitle: 'পি২পি নেটওয়ার্ক ডায়াগনস্টিক',
      runDiagnostics: 'সেলফ-টেস্ট চালান',
      lockNow: 'এখনই অ্যাপ লক করুন',
    },
    call: {
      incomingCall: 'ইনকামিং কল আসছে',
      outgoingCall: 'কল করা হচ্ছে...',
      calling: 'কল হচ্ছে...',
      ringing: 'রিং হচ্ছে...',
      connected: 'সংযোগ স্থাপিত হয়েছে',
      callEnded: 'কল সমাপ্ত',
      mute: 'মিউট',
      unmute: 'আনমিউট',
      speaker: 'লাউডস্পিকার',
      camera: 'ক্যামেরা',
      flip: 'ঘোরান',
      accept: 'গ্রহণ করুন',
      decline: 'প্রত্যাখ্যান',
      endCall: 'কল কাটুন',
      busy: 'ব্যস্ত আছেন',
    },
    security: {
      title: 'নিরাপত্তা কেন্দ্র',
      auditLog: 'নিরাপত্তা অডিট লগ',
      trustScore: 'পারিবারিক নেটওয়ার্ক ট্রাস্ট স্কোর',
      verifiedDevices: 'যাচাইকৃত ডিভাইসসমূহ',
      hardwareProtection: 'হার্ডওয়্যার এনক্লেভ সুরক্ষা',
      encryptionStatus: 'এন্ড-টু-এন্ড এনক্রিপশন সক্রিয়',
    },
  },
};

interface ISimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): ISimpleStorage {
  try {
    const RN = typeof require !== 'undefined' ? require('react-native') : null;
    const nat =
      RN?.NativeModules?.NativeStorageModule ||
      (typeof globalThis !== 'undefined' ? (globalThis as any)?.NativeModules?.NativeStorageModule : null);
    if (nat && typeof nat.getItem === 'function') {
      return {
        getItem: (k: string) => {
          try {
            const v = nat.getItem(k);
            return v !== null && v !== undefined ? String(v) : null;
          } catch {
            return null;
          }
        },
        setItem: (k: string, v: string) => {
          try {
            nat.setItem(k, v);
          } catch {}
        },
      };
    }
  } catch {}

  try {
    if (typeof localStorage !== 'undefined' && typeof (localStorage as any).getItem === 'function') {
      return localStorage;
    }
  } catch {}

  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) || null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
}

export class LocalizationService {
  private currentLanguage: SupportedLanguage = 'en';
  private changeListeners: Array<(lang: SupportedLanguage) => void> = [];

  constructor(private readonly storage: ISimpleStorage = getDefaultStorage()) {
    try {
      const saved = this.storage.getItem('fv_active_lang');
      if (saved === 'en' || saved === 'bn') {
        this.currentLanguage = saved;
      }
    } catch {}
  }

  addChangeListener(listener: (lang: SupportedLanguage) => void): () => void {
    this.changeListeners.push(listener);
    return () => {
      this.removeChangeListener(listener);
    };
  }

  removeChangeListener(listener: (lang: SupportedLanguage) => void): void {
    this.changeListeners = this.changeListeners.filter(l => l !== listener);
  }

  getLanguage(): SupportedLanguage {
    return this.currentLanguage;
  }

  setLanguage(lang: SupportedLanguage): void {
    this.currentLanguage = lang;
    try {
      this.storage.setItem('fv_active_lang', lang);
    } catch {}
    for (const listener of this.changeListeners) {
      try {
        listener(lang);
      } catch {}
    }
  }

  t(): TranslationDictionary {
    return TRANSLATIONS[this.currentLanguage];
  }

  formatDate(epoch: number): string {
    try {
      const locale = this.currentLanguage === 'bn' ? 'bn-BD' : 'en-US';
      return new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      }).format(new Date(epoch));
    } catch {
      const d = new Date(epoch);
      return (
        d.toLocaleDateString() +
        ' ' +
        d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    }
  }
}
