import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  Linking,
  TextInput,
  Modal,
  NativeModules,
  KeyboardAvoidingView,
  Platform,
  Vibration,
  PermissionsAndroid,
} from 'react-native';

import { useApp } from '../../app/AppProvider';
import { LocationShareDuration } from '@familyvault/shared-types';
import { LocationShare, EmergencyEvent } from '@familyvault/domain';

const { NativeStorageModule } = NativeModules;

const getNativeStorage = () => {
  try {
    return (NativeModules as any)?.NativeStorageModule || null;
  } catch {
    return null;
  }
};

const getStoredSafetyItem = (key: string): string | null => {
  try {
    const nat = getNativeStorage();
    if (nat && typeof nat.getItem === 'function') {
      const val = nat.getItem(key);
      if (typeof val === 'string' && val.length > 0) return val;
    }
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(key);
      if (typeof val === 'string' && val.length > 0) return val;
    }
  } catch {}
  return null;
};

const setStoredSafetyItem = (key: string, value: string): void => {
  try {
    const nat = getNativeStorage();
    if (nat && typeof nat.setItem === 'function') {
      nat.setItem(key, value);
    }
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {}
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const RNGeolocation: any = (() => {
  try {
    return require('react-native').default?.Geolocation ?? null;
  } catch {
    return null;
  }
})();

interface CustomContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

interface MedicalID {
  fullName: string;
  bloodGroup: string;
  allergies: string;
  medications: string;
  conditions: string;
  emergencyContact: string;
  emergencyPhone: string;
  isOrganDonor: boolean;
  notes: string;
}

const DEFAULT_MEDICAL_ID: MedicalID = {
  fullName: '',
  bloodGroup: 'O+',
  allergies: 'None reported',
  medications: 'None',
  conditions: 'None',
  emergencyContact: 'Family Member',
  emergencyPhone: '',
  isOrganDonor: false,
  notes: '',
};

const DEFAULT_CUSTOM_CONTACTS: CustomContact[] = [
  { id: 'c1', name: 'Family Doctor', phone: '01711000000', relation: 'Medical' },
  { id: 'c2', name: 'Emergency Relative', phone: '01811000000', relation: 'Family' },
];

type SafetyTab = 'sos' | 'helplines' | 'radar' | 'checkin' | 'defense' | 'medical';
type RegionKey = 'bd' | 'us' | 'uk' | 'in' | 'ca' | 'au' | 'ae' | 'sa' | 'pk' | 'eu';

const REGIONAL_HELPLINES: Record<RegionKey, { label: string; flag: string; numbers: Array<{ name: string; number: string; role: string }> }> = {
  bd: {
    label: 'Bangladesh',
    flag: '🇧🇩',
    numbers: [
      { name: 'National Emergency Service', number: '999', role: 'Police • Ambulance • Fire' },
      { name: 'Violence Against Women & Children', number: '109', role: 'Support & Legal Aid' },
      { name: 'Child Protection Helpline', number: '1098', role: 'Ministry of Social Welfare' },
      { name: 'National Ambulance Service', number: '19933', role: 'Medical Emergency & Transfer' },
      { name: 'Fire Service & Civil Defence', number: '16163', role: 'Disaster & Fire Rescue' },
    ],
  },
  us: {
    label: 'United States',
    flag: '🇺🇸',
    numbers: [
      { name: 'Emergency Services', number: '911', role: 'Police • Fire • Medical' },
      { name: 'Suicide & Crisis Lifeline', number: '988', role: '24/7 Mental Health Support' },
      { name: 'Poison Control Center', number: '18002221222', role: 'Poisoning Emergency Advice' },
    ],
  },
  uk: {
    label: 'United Kingdom',
    flag: '🇬🇧',
    numbers: [
      { name: 'Emergency Services', number: '999', role: 'Police • Ambulance • Fire' },
      { name: 'NHS Medical Advice', number: '111', role: 'Urgent Non-Emergency Health' },
      { name: 'Police Non-Emergency', number: '101', role: 'Local Constabulary' },
    ],
  },
  in: {
    label: 'India',
    flag: '🇮🇳',
    numbers: [
      { name: 'National Emergency Number', number: '112', role: 'All-in-One Emergency Response' },
      { name: 'Police Control Room', number: '100', role: 'Law Enforcement' },
      { name: 'Ambulance Emergency', number: '102', role: 'Medical Support' },
      { name: 'Fire Control Room', number: '101', role: 'Fire Emergency' },
      { name: 'Women Helpline', number: '1091', role: 'Women in Distress' },
    ],
  },
  ca: {
    label: 'Canada',
    flag: '🇨🇦',
    numbers: [
      { name: 'Emergency Services', number: '911', role: 'Police • Fire • Paramedics' },
      { name: 'Suicide Crisis Helpline', number: '988', role: 'Toll-free 24/7 Support' },
      { name: 'Health Services Non-Emergency', number: '811', role: 'Health Advice & Info' },
    ],
  },
  au: {
    label: 'Australia',
    flag: '🇦🇺',
    numbers: [
      { name: 'Emergency Services (Triple Zero)', number: '000', role: 'Police • Fire • Ambulance' },
      { name: 'Police Assistance Line', number: '131444', role: 'Non-Emergency Police Support' },
      { name: 'Lifeline Crisis Support', number: '131114', role: '24/7 Crisis Support' },
    ],
  },
  ae: {
    label: 'United Arab Emirates',
    flag: '🇦🇪',
    numbers: [
      { name: 'Police Emergency', number: '999', role: 'Emergency Police Dispatch' },
      { name: 'Ambulance / Medical', number: '998', role: 'National Ambulance Emergency' },
      { name: 'Civil Defence (Fire)', number: '997', role: 'Fire & Rescue Operations' },
    ],
  },
  sa: {
    label: 'Saudi Arabia',
    flag: '🇸🇦',
    numbers: [
      { name: 'Unified Emergency Services', number: '911', role: 'Police • Civil Defense • Traffic' },
      { name: 'Saudi Red Crescent (Ambulance)', number: '997', role: 'Medical Emergencies' },
      { name: 'Civil Defense (Fire & Rescue)', number: '998', role: 'Fire & Disaster Rescue' },
    ],
  },
  pk: {
    label: 'Pakistan',
    flag: '🇵🇰',
    numbers: [
      { name: 'Police Madadgar', number: '15', role: 'Emergency Police Assistance' },
      { name: 'Rescue 1122 Ambulance & Fire', number: '1122', role: 'Emergency Medical & Disaster' },
      { name: 'Fire Brigade', number: '16', role: 'Fire Emergency Services' },
      { name: 'Edhi Emergency Ambulance', number: '115', role: '24/7 Nationwide Ambulance' },
    ],
  },
  eu: {
    label: 'European Union',
    flag: '🇪🇺',
    numbers: [
      { name: 'Single European Emergency', number: '112', role: 'Pan-EU Police • Medical • Fire' },
    ],
  },
};

export const SafetyScreen: React.FC = () => {
  const { services, t, colors, lang } = useApp();

  // Navigation Tab
  const [activeTab, setActiveTab] = useState<SafetyTab>('sos');

  // Core Safety Data
  const [activeShares, setActiveShares] = useState<LocationShare[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyEvent[]>([]);
  const [discoveredPeers, setDiscoveredPeers] = useState<any[]>([]);
  const [currentCoords, setCurrentCoords] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const [deviceBattery, setDeviceBattery] = useState<number>(85);

  // SOS Countdown State
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [isMySosActive, setIsMySosActive] = useState<boolean>(false);
  const [mySosStartEpoch, setMySosStartEpoch] = useState<number | null>(null);
  const [sosElapsedSeconds, setSosElapsedSeconds] = useState<number>(0);
  const countdownIntervalRef = useRef<any>(null);
  const liveSyncIntervalRef = useRef<any>(null);

  // Safe Arrival Check-in
  const [customPlaceInput, setCustomPlaceInput] = useState('');
  const [recentCheckIns, setRecentCheckIns] = useState<Array<{
    id: string;
    placeName: string;
    timestamp: number;
    latitude: number;
    longitude: number;
    battery: number;
  }>>([]);

  // Defense Tools State
  const [isSirenActive, setIsSirenActive] = useState(false);
  const [isTorchActive, setIsTorchActive] = useState(false);
  const [isStrobeActive, setIsStrobeActive] = useState(false);
  const strobeIntervalRef = useRef<any>(null);

  // Fake Escape Call State
  const [fakeCallModalVisible, setFakeCallModalVisible] = useState(false);
  const [fakeCallSecondsLeft, setFakeCallSecondsLeft] = useState<number | null>(null);
  const [fakeCallCaller, setFakeCallCaller] = useState('Mom');
  const [isFakeCallConnected, setIsFakeCallConnected] = useState(false);
  const [fakeCallTimerSec, setFakeCallTimerSec] = useState(0);
  const fakeCallIntervalRef = useRef<any>(null);

  // Safety Walk / Dead Man's Timer
  const [walkTimerSeconds, setWalkTimerSeconds] = useState<number | null>(null);
  const [walkDurationChoice, setWalkDurationChoice] = useState<number>(15 * 60); // 15 mins default
  const walkIntervalRef = useRef<any>(null);

  // Medical ID State
  const [medicalId, setMedicalId] = useState<MedicalID>(DEFAULT_MEDICAL_ID);
  const [isMedicalModalVisible, setIsMedicalModalVisible] = useState(false);
  const [editMedical, setEditMedical] = useState<MedicalID>(DEFAULT_MEDICAL_ID);

  // Helplines & Contacts State
  const [selectedRegion, setSelectedRegion] = useState<RegionKey>('bd');
  const [customContacts, setCustomContacts] = useState<CustomContact[]>(DEFAULT_CUSTOM_CONTACTS);
  const [isAddContactModalVisible, setIsAddContactModalVisible] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactRelation, setNewContactRelation] = useState('');

  // -------------------------------------------------------------------------
  // Lifecycle & Hardware Telemetry
  // -------------------------------------------------------------------------

  const ensureLocationPermission = async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    try {
      const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
      const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
      if (!fine || !coarse) return true;
      const granted = await PermissionsAndroid.requestMultiple([fine, coarse]);
      return (
        granted[fine] === PermissionsAndroid.RESULTS.GRANTED ||
        granted[coarse] === PermissionsAndroid.RESULTS.GRANTED
      );
    } catch {
      return false;
    }
  };

  const fetchTelemetry = useCallback(async () => {
    // 1. Battery
    try {
      if (NativeStorageModule && typeof NativeStorageModule.getBatteryLevel === 'function') {
        const lvl = await NativeStorageModule.getBatteryLevel();
        if (typeof lvl === 'number' && lvl >= 0) {
          setDeviceBattery(lvl);
        }
      }
    } catch {}

    // 2. Real GPS Location
    try {
      await ensureLocationPermission();
      if (NativeStorageModule && typeof NativeStorageModule.getCurrentLocation === 'function') {
        const loc = await NativeStorageModule.getCurrentLocation();
        if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
          setCurrentCoords({
            latitude: loc.latitude,
            longitude: loc.longitude,
            accuracy: Math.round(loc.accuracy || 15),
          });
          return;
        }
      }
    } catch (locErr) {
      console.warn('[SafetyScreen] Native location fetch warning:', locErr);
    }

    const geo = RNGeolocation || (NativeModules as any).RNCGeolocation || (global as any)?.navigator?.geolocation;
    if (geo && typeof geo.getCurrentPosition === 'function') {
      geo.getCurrentPosition(
        (pos: any) => {
          setCurrentCoords({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy || 20),
          });
        },
        () => {},
        { timeout: 5000, maximumAge: 30000, enableHighAccuracy: true }
      );
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      const shares = await services.safety.getActiveShares();
      const events = await services.safety.getEmergencyEvents();
      const peers = services.transport?.getDiscoveredPeers?.() || [];
      setActiveShares(shares);
      setEmergencies(events);
      setDiscoveredPeers(peers);

      // Check if user has an active unresolved SOS
      const activeUnresolved = events.filter(e => !e.isResolved);
      if (activeUnresolved.length > 0) {
        setIsMySosActive(true);
        if (!mySosStartEpoch && activeUnresolved[0]) {
          setMySosStartEpoch(activeUnresolved[0].triggeredAtEpoch);
        }
      } else {
        setIsMySosActive(false);
      }
    } catch (e: any) {
      console.warn('[SafetyScreen] load error:', e.message);
    }
  }, [services.safety, services.transport, mySosStartEpoch]);

  const loadLocalSettings = useCallback(() => {
    try {
      const storedContacts = getStoredSafetyItem('fv_custom_emergency_contacts');
      if (storedContacts) {
        const parsed = JSON.parse(storedContacts);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCustomContacts(parsed);
        }
      }
    } catch {}

    try {
      const storedMed = getStoredSafetyItem('fv_medical_id');
      if (storedMed) {
        const parsed = JSON.parse(storedMed);
        if (parsed && typeof parsed === 'object') {
          setMedicalId(parsed);
          setEditMedical(parsed);
        }
      }
    } catch {}

    try {
      const storedCheckIns = getStoredSafetyItem('fv_recent_checkins');
      if (storedCheckIns) {
        const parsed = JSON.parse(storedCheckIns);
        if (Array.isArray(parsed)) {
          setRecentCheckIns(parsed);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadData();
    loadLocalSettings();
    fetchTelemetry();

    const unsub = services.safety.addChangeListener(loadData);
    const unsubPeer = services.transport?.onPeerDiscovered?.(() => { loadData(); });

    // Dynamic background location broadcast for active shares (every 20s)
    liveSyncIntervalRef.current = setInterval(async () => {
      await fetchTelemetry();
      try {
        const active = await services.safety.getActiveShares();
        if (active.length > 0 && currentCoords) {
          await services.safety.updateLiveLocation(
            {
              latitude: currentCoords.latitude,
              longitude: currentCoords.longitude,
              accuracyMeters: currentCoords.accuracy,
            },
            deviceBattery
          );
        }
      } catch {}
    }, 20000);

    return () => {
      unsub();
      try { unsubPeer?.(); } catch {}
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      if (liveSyncIntervalRef.current) clearInterval(liveSyncIntervalRef.current);
      if (strobeIntervalRef.current) clearInterval(strobeIntervalRef.current);
      if (fakeCallIntervalRef.current) clearInterval(fakeCallIntervalRef.current);
      if (walkIntervalRef.current) clearInterval(walkIntervalRef.current);

      // Clean up hardware state on unmount
      try {
        NativeStorageModule?.stopEmergencySiren();
        NativeStorageModule?.stopSosStrobe?.();
        NativeStorageModule?.setTorchMode(false);
        NativeStorageModule?.stopRingtone();
        NativeStorageModule?.stopFakeCallVoice?.();
      } catch {}
    };
  }, [loadData, loadLocalSettings, fetchTelemetry, services.safety, currentCoords, deviceBattery]);

  // Elapsed time tracker for active SOS
  useEffect(() => {
    let timer: any = null;
    if (isMySosActive && mySosStartEpoch) {
      timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - mySosStartEpoch) / 1000);
        setSosElapsedSeconds(elapsed > 0 ? elapsed : 0);
      }, 1000);
    } else {
      setSosElapsedSeconds(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isMySosActive, mySosStartEpoch]);

  // -------------------------------------------------------------------------
  // SOS Command Center Logic
  // -------------------------------------------------------------------------

  const cancelSosCountdown = () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setSosCountdown(null);
    try {
      Vibration.cancel();
    } catch {}
  };

  const startSosCountdown = () => {
    cancelSosCountdown();
    try {
      Vibration.vibrate(200);
    } catch {}
    let remaining = 5;
    setSosCountdown(remaining);

    countdownIntervalRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownIntervalRef.current) {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        setSosCountdown(null);
        executeSosBroadcast();
      } else {
        setSosCountdown(remaining);
        try {
          Vibration.vibrate(100);
        } catch {}
      }
    }, 1000);
  };

  const executeSosBroadcast = async () => {
    cancelSosCountdown();
    setIsMySosActive(true);
    setMySosStartEpoch(Date.now());

    // Trigger siren deterrent immediately on SOS activation
    try {
      NativeStorageModule?.startEmergencySiren()?.catch?.(() => {});
      setIsSirenActive(true);
    } catch {}

    try {
      try {
        await services.auth.ensureEnrolled();
      } catch (authErr) {
        console.warn('[SafetyScreen] ensureEnrolled warning during SOS:', authErr);
      }
      await fetchTelemetry();

      const coord = currentCoords || {
        latitude: 0,
        longitude: 0,
        accuracy: 999,
      };

      await services.safety.triggerEmergencySOS(
        {
          latitude: coord.latitude,
          longitude: coord.longitude,
          accuracyMeters: coord.accuracy,
        },
        deviceBattery
      );

      await loadData();

      Alert.alert(
        lang === 'bn' ? 'জরুরি সংকেত প্রেরিত!' : '🚨 SOS BROADCAST DISPATCHED!',
        lang === 'bn'
          ? 'আপনার জিপিএস অবস্থান এবং ব্যাটারি পরিবারের সকল ডিভাইসে এনক্রিপ্ট করে পাঠানো হয়েছে।'
          : 'High-priority distress packet broadcasted across all local P2P and encrypted channels.'
      );
    } catch (err: any) {
      console.warn('[SafetyScreen] SOS dispatch warning:', err?.message || err);
      await loadData();
    }
  };

  const handleResolveMySos = async () => {
    try {
      const active = emergencies.filter(e => !e.isResolved);
      for (const ev of active) {
        await services.safety.resolveEmergency(ev.id);
      }
      setIsMySosActive(false);
      setMySosStartEpoch(null);

      // Turn off siren and strobe
      try {
        await NativeStorageModule?.stopEmergencySiren();
        setIsSirenActive(false);
        await stopStrobe();
      } catch {}

      await loadData();
      Alert.alert(
        lang === 'bn' ? 'জরুরি অবস্থা সমাধান সম্পন্ন' : 'Emergency Resolved',
        lang === 'bn' ? 'পরিবারকে জানানো হয়েছে যে আপনি এখন নিরাপদ।' : 'Family notified: You are safe now.'
      );
    } catch (err: any) {
      Alert.alert('Resolve Error', err.message);
    }
  };

  const handleSendSosSms = () => {
    const lat = currentCoords?.latitude;
    const lon = currentCoords?.longitude;
    const mapsLink = (lat !== undefined && lon !== undefined)
      ? `https://maps.google.com/?q=${lat},${lon}`
      : '(Location acquiring...)';
    const smsBody = lang === 'bn'
      ? `জরুরি এসওএস সতর্কতা! আমি বিপদে আছি। আমার বর্তমান অবস্থান: ${mapsLink} ব্যাটারি: ${deviceBattery}%`
      : `EMERGENCY SOS ALERT! I need help. My current location: ${mapsLink} Battery: ${deviceBattery}%`;
    const targetNumbers = customContacts.map(c => c.phone).filter(Boolean).join(',');
    const url = targetNumbers
      ? `sms:${targetNumbers}?body=${encodeURIComponent(smsBody)}`
      : `sms:?body=${encodeURIComponent(smsBody)}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('SMS Error', 'Could not open messaging application.');
    });
  };

  const handleResolvePeerEmergency = async (id: string) => {
    try {
      await services.safety.resolveEmergency(id);
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  // -------------------------------------------------------------------------
  // Live Location Radar Logic
  // -------------------------------------------------------------------------

  const handleStartShare = async (duration: LocationShareDuration) => {
    try {
      try {
        await services.auth.ensureEnrolled();
      } catch (authErr) {
        console.warn('[SafetyScreen] ensureEnrolled warning during share:', authErr);
      }
      await fetchTelemetry();
      const coord = currentCoords;
      if (!coord) {
        Alert.alert(
          lang === 'bn' ? 'অবস্থান পাওয়া যায়নি' : 'Location Not Ready',
          lang === 'bn'
            ? 'লাইভ অবস্থান শেয়ার করতে অনুগ্রহ করে ডিভাইসের জিপিএস চালু করুন এবং পুনরায় চেষ্টা করুন।'
            : 'Real device coordinates not acquired yet. Please ensure GPS/Location is turned on and try again.'
        );
        return;
      }

      await services.safety.startLiveLocationShare(
        duration,
        {
          latitude: coord.latitude,
          longitude: coord.longitude,
          accuracyMeters: coord.accuracy,
        },
        deviceBattery
      );

      await loadData();
      Alert.alert(
        lang === 'bn' ? 'লাইভ অবস্থান সক্রিয়' : 'Live Sharing Active',
        lang === 'bn'
          ? 'আপনার অবস্থান পরিবারের সাথে সরাসরি শেয়ার হচ্ছে।'
          : 'Your real-time GPS location is now continuously shared with trusted family devices.'
      );
    } catch (err: any) {
      Alert.alert('Location Error', err.message);
    }
  };

  const handleStopShare = async (id: string) => {
    try {
      await services.safety.stopLiveLocationShare(id);
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  const openGoogleMaps = (lat?: number, lon?: number) => {
    if (lat === undefined || lon === undefined || isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) {
      Alert.alert(
        lang === 'bn' ? 'অবস্থান পাওয়া যায়নি' : 'Location Not Available',
        lang === 'bn'
          ? 'ডিভাইসের জিপিএস অবস্থান এখনও পাওয়া যায়নি। অনুগ্রহ করে জিপিএস চালু করুন এবং পুনরায় চেষ্টা করুন।'
          : 'Real device coordinates not acquired yet. Please ensure GPS/Location is enabled in your device settings and refresh.'
      );
      fetchTelemetry();
      return;
    }
    const url = `https://maps.google.com/?q=${lat},${lon}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Maps Error', 'Could not open navigation application.');
    });
  };

  // -------------------------------------------------------------------------
  // Safe Arrival Check-in
  // -------------------------------------------------------------------------

  const handleCheckIn = async (placeName: string) => {
    if (!placeName.trim()) return;
    try {
      try {
        await services.auth.ensureEnrolled();
      } catch (authErr) {
        console.warn('[SafetyScreen] ensureEnrolled warning during check-in:', authErr);
      }
      await fetchTelemetry();

      const coord = currentCoords || { latitude: 0, longitude: 0, accuracy: 999 };
      await services.safety.sendCheckIn(
        placeName.trim(),
        {
          latitude: coord.latitude,
          longitude: coord.longitude,
          accuracyMeters: coord.accuracy,
        },
        deviceBattery
      );

      setCustomPlaceInput('');
      const newRecord = {
        id: `ci-${Date.now()}`,
        placeName: placeName.trim(),
        timestamp: Date.now(),
        latitude: coord.latitude,
        longitude: coord.longitude,
        battery: deviceBattery,
      };
      setRecentCheckIns(prev => {
        const updated = [newRecord, ...prev.slice(0, 19)];
        setStoredSafetyItem('fv_recent_checkins', JSON.stringify(updated));
        return updated;
      });
      await loadData();

      Alert.alert(
        lang === 'bn' ? 'নিরাপদ আগমন নিশ্চিতকরণ' : 'Safe Arrival Announced',
        lang === 'bn'
          ? `পরিবারকে জানানো হয়েছে: আপনি "${placeName}"-এ নিরাপদভাবে পৌঁছেছেন।`
          : `Broadcasted: Arrived safely at "${placeName}". Logged in family group chat.`
      );
    } catch (err: any) {
      Alert.alert('Check-In Error', err.message);
    }
  };

  // -------------------------------------------------------------------------
  // Defense Tools Logic
  // -------------------------------------------------------------------------

  const toggleSiren = async () => {
    if (isSirenActive) {
      try {
        await NativeStorageModule?.stopEmergencySiren();
        setIsSirenActive(false);
      } catch {}
    } else {
      try {
        await NativeStorageModule?.startEmergencySiren();
        setIsSirenActive(true);
      } catch {
        Alert.alert('Siren', 'Could not trigger native siren hardware.');
      }
    }
  };

  const ensureCameraPermission = async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    try {
      const camPerm = PermissionsAndroid.PERMISSIONS.CAMERA;
      if (!camPerm) return true;
      const granted = await PermissionsAndroid.check(camPerm);
      if (granted) return true;
      const res = await PermissionsAndroid.request(camPerm, {
        title: lang === 'bn' ? 'ক্যামেরা অনুমতি' : 'Camera / Flashlight Permission',
        message:
          lang === 'bn'
            ? 'টর্চলাইট এবং এসওএস স্ট্রোব ফ্ল্যাশ ব্যবহারের জন্য ক্যামেরা অনুমতি প্রয়োজন।'
            : 'Camera permission is required to operate the flashlight and emergency SOS strobe.',
        buttonPositive: 'OK',
      });
      return res === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return true;
    }
  };

  const toggleTorch = async () => {
    if (isStrobeActive) {
      stopStrobe();
    }
    const nextState = !isTorchActive;
    if (nextState) {
      const permitted = await ensureCameraPermission();
      if (!permitted) {
        Alert.alert('Permission Denied', 'Camera permission is needed to toggle flashlight.');
        return;
      }
    }
    setIsTorchActive(nextState);
    try {
      await NativeStorageModule?.setTorchMode(nextState);
    } catch {}
  };

  const toggleStrobe = async () => {
    if (isStrobeActive) {
      await stopStrobe();
    } else {
      await startStrobe();
    }
  };

  const startStrobe = async () => {
    const permitted = await ensureCameraPermission();
    if (!permitted) {
      Alert.alert('Permission Denied', 'Camera permission is needed for SOS strobe.');
      return;
    }
    setIsTorchActive(false);
    setIsStrobeActive(true);
    try {
      if (NativeStorageModule && typeof NativeStorageModule.startSosStrobe === 'function') {
        const res = await NativeStorageModule.startSosStrobe();
        if (res) return;
      }
    } catch {}

    // Fallback if native strobe method missing or fails
    let torchOn = false;
    strobeIntervalRef.current = setInterval(async () => {
      torchOn = !torchOn;
      try {
        await NativeStorageModule?.setTorchMode(torchOn);
      } catch {}
    }, 350);
  };

  const stopStrobe = async () => {
    if (strobeIntervalRef.current) {
      clearInterval(strobeIntervalRef.current);
      strobeIntervalRef.current = null;
    }
    setIsStrobeActive(false);
    setIsTorchActive(false);
    try {
      if (NativeStorageModule && typeof NativeStorageModule.stopSosStrobe === 'function') {
        await NativeStorageModule.stopSosStrobe();
      } else {
        await NativeStorageModule?.setTorchMode(false);
      }
    } catch {}
  };

  // Fake Escape Call Logic
  const scheduleFakeCall = (seconds: number) => {
    if (fakeCallIntervalRef.current) {
      clearInterval(fakeCallIntervalRef.current);
      fakeCallIntervalRef.current = null;
    }

    if (seconds <= 0) {
      setFakeCallSecondsLeft(null);
      triggerFakeCallRing();
      return;
    }

    let remaining = seconds;
    setFakeCallSecondsLeft(remaining);

    fakeCallIntervalRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (fakeCallIntervalRef.current) {
          clearInterval(fakeCallIntervalRef.current);
          fakeCallIntervalRef.current = null;
        }
        setFakeCallSecondsLeft(null);
        triggerFakeCallRing();
      } else {
        setFakeCallSecondsLeft(remaining);
      }
    }, 1000);
  };

  const triggerFakeCallRing = () => {
    setFakeCallModalVisible(true);
    setIsFakeCallConnected(false);
    setFakeCallTimerSec(0);
    try {
      NativeStorageModule?.startRingtone();
    } catch {}
  };

  const answerFakeCall = () => {
    try {
      NativeStorageModule?.stopRingtone();
    } catch {}
    setIsFakeCallConnected(true);
    try {
      if (NativeStorageModule && typeof NativeStorageModule.playFakeCallVoice === 'function') {
        NativeStorageModule.playFakeCallVoice(fakeCallCaller);
      }
    } catch {}
    fakeCallIntervalRef.current = setInterval(() => {
      setFakeCallTimerSec(p => p + 1);
    }, 1000);
  };

  const endFakeCall = () => {
    if (fakeCallIntervalRef.current) clearInterval(fakeCallIntervalRef.current);
    try {
      NativeStorageModule?.stopRingtone();
      if (NativeStorageModule && typeof NativeStorageModule.stopFakeCallVoice === 'function') {
        NativeStorageModule.stopFakeCallVoice();
      }
    } catch {}
    setFakeCallModalVisible(false);
    setIsFakeCallConnected(false);
    setFakeCallSecondsLeft(null);
  };

  // Safety Walk / Dead Man's Timer Logic
  const startWalkTimer = (durationSeconds: number) => {
    setWalkDurationChoice(durationSeconds);
    setWalkTimerSeconds(durationSeconds);

    if (walkIntervalRef.current) clearInterval(walkIntervalRef.current);

    walkIntervalRef.current = setInterval(() => {
      setWalkTimerSeconds(prev => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(walkIntervalRef.current);
          walkIntervalRef.current = null;
          // Trigger Emergency SOS automatically!
          executeSosBroadcast();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const cancelWalkTimer = () => {
    if (walkIntervalRef.current) {
      clearInterval(walkIntervalRef.current);
      walkIntervalRef.current = null;
    }
    setWalkTimerSeconds(null);
    Alert.alert('Safe Walk Ended', 'Timer disarmed. Stay safe!');
  };

  // -------------------------------------------------------------------------
  // Medical ID & Contacts Management
  // -------------------------------------------------------------------------

  const saveMedicalId = () => {
    setMedicalId(editMedical);
    const json = JSON.stringify(editMedical);
    setStoredSafetyItem('fv_medical_id', json);
    setIsMedicalModalVisible(false);
    Alert.alert('Medical ID Updated', 'Your emergency medical profile is securely saved.');
  };

  const handleDial = (number: string, label: string) => {
    Alert.alert(
      `Call ${label}?`,
      `Dial ${number} on your cellular phone line?`,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: '📞 Call Now',
          onPress: async () => {
            const clean = number.replace(/[^0-9+]/g, '');
            try {
              await Linking.openURL(`tel:${clean}`);
            } catch {
              Alert.alert('Dialer Error', 'Could not open native phone dialer.');
            }
          },
        },
      ]
    );
  };

  const saveCustomContacts = (contacts: CustomContact[]) => {
    setCustomContacts(contacts);
    const json = JSON.stringify(contacts);
    setStoredSafetyItem('fv_custom_emergency_contacts', json);
  };

  const handleAddCustomContact = () => {
    if (!newContactName.trim() || !newContactPhone.trim()) {
      Alert.alert('Incomplete', 'Please provide a name and telephone number.');
      return;
    }
    const updated = [
      ...customContacts,
      {
        id: `c_${Date.now()}`,
        name: newContactName.trim(),
        phone: newContactPhone.trim(),
        relation: newContactRelation.trim() || 'Family',
      },
    ];
    saveCustomContacts(updated);
    setNewContactName('');
    setNewContactPhone('');
    setNewContactRelation('');
    setIsAddContactModalVisible(false);
  };

  const handleDeleteCustomContact = (id: string) => {
    const updated = customContacts.filter(c => c.id !== id);
    saveCustomContacts(updated);
  };

  // -------------------------------------------------------------------------
  // Render Helpers
  // -------------------------------------------------------------------------

  const formatTimer = (totalSeconds: number): string => {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const computeDistanceStr = (lat1: number, lon1: number, lat2: number, lon2: number): string => {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c;
    if (d < 1000) return `${Math.round(d)}m away`;
    return `${(d / 1000).toFixed(1)}km away`;
  };

  const renderTacticalRadarScope = () => {
    const scopeSize = 250;
    const center = scopeSize / 2;
    return (
      <View style={[styles.radarScopeCard, { backgroundColor: '#070D19', borderColor: colors.primary }]}>
        <View style={styles.radarScopeHeader}>
          <Text style={[styles.radarScopeTitle, { color: colors.primary }]}>
            🛰️ {lang === 'bn' ? 'ট্যাকটিক্যাল লাইভ রেডার' : 'TACTICAL LIVE RADAR'}
          </Text>
          <View style={styles.radarLiveBadge}>
            <View style={styles.radarLiveDot} />
            <Text style={styles.radarLiveText}>
              {discoveredPeers.length + activeShares.length > 0 ? 'ACTIVE SWEEP' : 'STANDBY'}
            </Text>
          </View>
        </View>

        {/* Circular Radar Container */}
        <View style={{ alignItems: 'center', marginVertical: 12 }}>
          <View style={[styles.radarCircleContainer, { width: scopeSize, height: scopeSize }]}>
            {/* Concentric Range Rings */}
            <View style={[styles.radarRing, { width: scopeSize * 0.85, height: scopeSize * 0.85, borderRadius: (scopeSize * 0.85) / 2 }]} />
            <View style={[styles.radarRing, { width: scopeSize * 0.60, height: scopeSize * 0.60, borderRadius: (scopeSize * 0.60) / 2 }]} />
            <View style={[styles.radarRing, { width: scopeSize * 0.35, height: scopeSize * 0.35, borderRadius: (scopeSize * 0.35) / 2 }]} />
            
            {/* Crosshairs */}
            <View style={[styles.radarCrosshairH, { width: scopeSize, top: center }]} />
            <View style={[styles.radarCrosshairV, { height: scopeSize, left: center }]} />

            {/* Compass Cardinal Marks */}
            <Text style={[styles.radarCompass, { top: 4, left: center - 5 }]}>N</Text>
            <Text style={[styles.radarCompass, { bottom: 4, left: center - 5 }]}>S</Text>
            <Text style={[styles.radarCompass, { left: 6, top: center - 8 }]}>W</Text>
            <Text style={[styles.radarCompass, { right: 6, top: center - 8 }]}>E</Text>

            {/* Range Labels */}
            <Text style={[styles.radarRangeLabel, { top: center - (scopeSize * 0.85) / 2 + 2, left: center + 4 }]}>5 km</Text>
            <Text style={[styles.radarRangeLabel, { top: center - (scopeSize * 0.60) / 2 + 2, left: center + 4 }]}>1 km</Text>
            <Text style={[styles.radarRangeLabel, { top: center - (scopeSize * 0.35) / 2 + 2, left: center + 4 }]}>100 m</Text>

            {/* Central Blip: YOU */}
            <View style={[styles.radarCenterBlip, { left: center - 7, top: center - 7 }]}>
              <View style={styles.radarCenterPulse} />
            </View>
            <Text style={[styles.radarCenterLabel, { left: center - 12, top: center + 10 }]}>YOU</Text>

            {/* Plotted Active Share Blips */}
            {activeShares.map((share, idx) => {
              let angle = (idx * 1.3 + 0.6);
              let distNorm = 0.45;
              if (currentCoords && share.latestCoordinate) {
                const dLat = share.latestCoordinate.latitude - currentCoords.latitude;
                const dLon = share.latestCoordinate.longitude - currentCoords.longitude;
                angle = Math.atan2(dLon, dLat);
                const distMeters = Math.sqrt(dLat * dLat + dLon * dLon) * 111000;
                distNorm = Math.min(0.85, Math.max(0.2, (distMeters / 5000) * 0.85));
              }
              const r = (scopeSize / 2) * distNorm;
              const bx = center + r * Math.sin(angle) - 6;
              const by = center - r * Math.cos(angle) - 6;
              const pName = share.senderUserName || 'Family';
              return (
                <View key={share.id} style={[styles.radarPeerBlipWrap, { left: bx, top: by }]}>
                  <View style={[styles.radarPeerBlip, { backgroundColor: '#10B981' }]} />
                  <Text style={styles.radarPeerLabel} numberOfLines={1}>{pName.slice(0, 8)}</Text>
                </View>
              );
            })}

            {/* Direct LAN peers plotted in inner ring */}
            {activeShares.length === 0 && discoveredPeers.map((peer, idx) => {
              const angle = (idx * (2 * Math.PI / Math.max(1, discoveredPeers.length))) + 0.3;
              const r = (scopeSize / 2) * 0.35;
              const bx = center + r * Math.sin(angle) - 6;
              const by = center - r * Math.cos(angle) - 6;
              const pName = peer.userName || peer.deviceName || `Peer ${idx + 1}`;
              return (
                <View key={peer.peerId || idx} style={[styles.radarPeerBlipWrap, { left: bx, top: by }]}>
                  <View style={[styles.radarPeerBlip, { backgroundColor: '#38BDF8' }]} />
                  <Text style={styles.radarPeerLabel} numberOfLines={1}>{pName.slice(0, 8)}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* 1-Tap Google Maps Button */}
        <TouchableOpacity
          style={[styles.radarGoogleMapsBtn, { backgroundColor: colors.primary }]}
          onPress={() => {
            if (currentCoords) {
              openGoogleMaps(currentCoords.latitude, currentCoords.longitude);
            } else {
              openGoogleMaps();
            }
          }}
        >
          <Text style={[styles.radarGoogleMapsBtnText, { color: colors.onPrimary }]}>
            🗺️ {lang === 'bn' ? 'গুগল ম্যাপে আমার লাইভ অবস্থান দেখুন' : 'View My Live Position in Google Maps'}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  const activePeerEmergencies = emergencies.filter(e => !e.isResolved);

  return (
    <View style={styles.screenWrapper}>
      {/* 1. High-Priority Incoming Family Emergency Banner */}
      {activePeerEmergencies.length > 0 ? (
        <View style={[styles.crimsonAlertCard, { backgroundColor: '#7F1D1D', borderColor: '#EF4444' }]}>
          <Text style={styles.crimsonAlertHeader}>⚠️ ACTIVE FAMILY EMERGENCY SOS</Text>
          {activePeerEmergencies.map(em => (
            <View key={em.id} style={styles.crimsonAlertRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.crimsonAlertSender}>
                  👤 {em.senderName || 'Family Member'}
                </Text>
                <Text style={styles.crimsonAlertDetails}>
                  📍 {em.coordinate.latitude.toFixed(4)}, {em.coordinate.longitude.toFixed(4)} • 🔋 {em.batteryPercentage}%
                </Text>
                <Text style={styles.crimsonAlertTime}>
                  Triggered: {new Date(em.triggeredAtEpoch).toLocaleTimeString()}
                </Text>
              </View>
              <View style={styles.crimsonAlertActions}>
                <TouchableOpacity
                  style={styles.crimsonActionMapBtn}
                  onPress={() => openGoogleMaps(em.coordinate.latitude, em.coordinate.longitude)}
                >
                  <Text style={styles.crimsonActionMapText}>🗺️ Maps</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.crimsonActionResolveBtn}
                  onPress={() => handleResolvePeerEmergency(em.id)}
                >
                  <Text style={styles.crimsonActionResolveText}>✓ Resolved</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* 2. Executive Segmented Navigation Header */}
      <View style={[styles.tabBarContainer, { backgroundColor: colors.surface, borderBottomColor: colors.surfaceVariant }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabScrollContent}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'sos' && [styles.activeTabItem, { borderColor: '#EF4444', backgroundColor: colors.surfaceVariant }]]}
            onPress={() => setActiveTab('sos')}
          >
            <Text style={[styles.tabText, activeTab === 'sos' && { color: '#EF4444', fontWeight: '700' }]}>
              🚨 SOS
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'helplines' && [styles.activeTabItem, { borderColor: colors.primary, backgroundColor: colors.surfaceVariant }]]}
            onPress={() => setActiveTab('helplines')}
          >
            <Text style={[styles.tabText, activeTab === 'helplines' && { color: colors.primary, fontWeight: '700' }]}>
              📞 Helplines & ICE
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'radar' && [styles.activeTabItem, { borderColor: colors.primary, backgroundColor: colors.surfaceVariant }]]}
            onPress={() => setActiveTab('radar')}
          >
            <Text style={[styles.tabText, activeTab === 'radar' && { color: colors.primary, fontWeight: '700' }]}>
              🛰️ Radar
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'checkin' && [styles.activeTabItem, { borderColor: colors.primary, backgroundColor: colors.surfaceVariant }]]}
            onPress={() => setActiveTab('checkin')}
          >
            <Text style={[styles.tabText, activeTab === 'checkin' && { color: colors.primary, fontWeight: '700' }]}>
              📍 Check-In
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'defense' && [styles.activeTabItem, { borderColor: colors.primary, backgroundColor: colors.surfaceVariant }]]}
            onPress={() => setActiveTab('defense')}
          >
            <Text style={[styles.tabText, activeTab === 'defense' && { color: colors.primary, fontWeight: '700' }]}>
              🛡️ Defense
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'medical' && [styles.activeTabItem, { borderColor: colors.primary, backgroundColor: colors.surfaceVariant }]]}
            onPress={() => setActiveTab('medical')}
          >
            <Text style={[styles.tabText, activeTab === 'medical' && { color: colors.primary, fontWeight: '700' }]}>
              🪪 Medical ID
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* 3. Main Dynamic Content */}
      <ScrollView style={styles.scrollContainer} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* ================================================================= */}
        {/* TAB 1: SOS COMMAND CENTER */}
        {/* ================================================================= */}
        {activeTab === 'sos' ? (
          <View style={styles.tabContent}>
            {/* Telemetry Status Bar */}
            <View style={[styles.telemetryBar, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
              <View style={styles.telemetryItem}>
                <Text style={[styles.telemetryLabel, { color: colors.outline }]}>GPS SATELLITE</Text>
                <Text style={[styles.telemetryValue, { color: colors.onSurface }]}>
                  {currentCoords
                    ? `${currentCoords.latitude.toFixed(4)}, ${currentCoords.longitude.toFixed(4)} (±${currentCoords.accuracy}m)`
                    : 'Locating...'}
                </Text>
              </View>
              <View style={styles.telemetryItemRight}>
                <Text style={[styles.telemetryLabel, { color: colors.outline }]}>BATTERY</Text>
                <Text style={[styles.telemetryValue, { color: deviceBattery < 20 ? '#EF4444' : '#10B981' }]}>
                  🔋 {deviceBattery}%
                </Text>
              </View>
              <TouchableOpacity
                onPress={fetchTelemetry}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: colors.surfaceVariant,
                  marginLeft: 8,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>🔄</Text>
              </TouchableOpacity>
            </View>

            {/* Active SOS In-Progress Card */}
            {isMySosActive ? (
              <View style={styles.activeDistressCard}>
                <Text style={styles.activeDistressHeader}>🚨 EMERGENCY SOS ACTIVE</Text>
                <Text style={styles.activeDistressSub}>
                  Broadcasting live encrypted telemetry across local Wi-Fi, Bluetooth mesh, and P2P network.
                </Text>
                <View style={styles.distressTimerBox}>
                  <Text style={styles.distressTimerLabel}>ELAPSED TIME</Text>
                  <Text style={styles.distressTimerValue}>{formatTimer(sosElapsedSeconds)}</Text>
                </View>
                {currentCoords ? (
                  <TouchableOpacity
                    style={styles.distressMapBtn}
                    onPress={() => openGoogleMaps(currentCoords.latitude, currentCoords.longitude)}
                  >
                    <Text style={styles.distressMapBtnText}>🗺️ View My Broadcast Location in Google Maps</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity style={styles.distressResolveBtn} onPress={handleResolveMySos}>
                  <Text style={styles.distressResolveBtnText}>✓ I AM SAFE NOW (DISARM SOS)</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smsDistressBtn} onPress={handleSendSosSms}>
                  <Text style={styles.smsDistressBtnText}>
                    📱 {lang === 'bn' ? 'অফলাইন এসএমএসের মাধ্যমে এসওএস পাঠান' : 'Send SOS via Offline SMS (Zero-Data / No Internet)'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : sosCountdown !== null ? (
              /* Countdown In-Progress Card */
              <View style={styles.countdownCard}>
                <Text style={styles.countdownTitle}>DISPATCHING SOS IN</Text>
                <View style={styles.countdownCircle}>
                  <Text style={styles.countdownNumber}>{sosCountdown}</Text>
                </View>
                <Text style={styles.countdownHint}>Hold or tap cancel to abort false alarm</Text>
                <TouchableOpacity style={styles.countdownCancelBtn} onPress={cancelSosCountdown}>
                  <Text style={styles.countdownCancelBtnText}>✕ CANCEL SOS</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.countdownInstantBtn} onPress={executeSosBroadcast}>
                  <Text style={styles.countdownInstantBtnText}>⚡ Send Immediately (No Delay)</Text>
                </TouchableOpacity>
              </View>
            ) : (
              /* Standby SOS Trigger Button */
              <View style={[styles.sosCommandCard, { backgroundColor: colors.surface }]}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.sosButtonBig}
                  onPress={startSosCountdown}
                >
                  <View style={styles.sosInnerRing}>
                    <Text style={styles.sosSymbol}>🚨</Text>
                    <Text style={styles.sosTitleBig}>EMERGENCY SOS</Text>
                    <Text style={styles.sosSubtitleSmall}>5s Guard Delay</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity style={styles.instantBypassBtn} onPress={executeSosBroadcast}>
                  <Text style={styles.instantBypassText}>⚡ Send Instant SOS (Skip 5s Delay)</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.smsFallbackBtn} onPress={handleSendSosSms}>
                  <Text style={styles.smsFallbackBtnText}>
                    📱 {lang === 'bn' ? 'অফলাইন এসএমএসে এসওএস পাঠান (নো ইন্টারনেট)' : 'Send SOS via Offline SMS (Zero-Data / No Internet)'}
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.sosExplainer, { color: colors.outline }]}>
                  {lang === 'bn'
                    ? 'জরুরি বাটনে চাপলে পরিবারের সকল ডিভাইসে আপনার আসল জিপিএস অবস্থান, রিয়েল-টাইম ব্যাটারি এবং সতর্কবার্তা পাঠানো হবে।'
                    : 'Transmits timestamped GPS coordinates, real battery level, and high-priority alarms to all family devices.'}
                </Text>
              </View>
            )}

            {/* Direct ICE Emergency Contacts */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <View style={styles.medCardHeader}>
                <View>
                  <Text style={[styles.sectionTitle, { color: colors.onSurface, marginBottom: 2 }]}>
                    👨‍👩‍👧‍👦 {lang === 'bn' ? 'জরুরি পরিচিতি (ICE Contacts)' : 'Emergency Contacts (ICE)'}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.outline }}>
                    {lang === 'bn' ? '১-ট্যাপে সরাসরি সেলুলার কল করুন' : '1-Tap direct cellular calling'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.editMedBtn, { backgroundColor: colors.primary }]}
                  onPress={() => setIsAddContactModalVisible(true)}
                >
                  <Text style={[styles.editMedBtnText, { color: colors.onPrimary }]}>+ Add</Text>
                </TouchableOpacity>
              </View>

              {customContacts.length === 0 && !medicalId.emergencyPhone ? (
                <Text style={[styles.emptyHint, { color: colors.outline, marginTop: 8 }]}>
                  {lang === 'bn'
                    ? 'কোনো জরুরি যোগাযোগ নম্বর যোগ করা হয়নি। দ্রুত ডায়াল করার জন্য যোগ করুন।'
                    : 'No emergency contacts added yet. Tap + Add to set up trusted family or medical numbers.'}
                </Text>
              ) : (
                <View style={{ marginTop: 8 }}>
                  {customContacts.map(c => (
                    <View key={c.id} style={[styles.helplineRow, { borderBottomColor: colors.surfaceVariant }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.helplineName, { color: colors.onSurface }]}>{c.name}</Text>
                        <Text style={[styles.helplineRole, { color: colors.outline }]}>
                          {c.relation} • {c.phone}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.callCircleBtn, { backgroundColor: '#10B981', marginRight: 4 }]}
                        onPress={() => handleDial(c.phone, c.name)}
                      >
                        <Text style={{ fontSize: 16 }}>📞</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  {medicalId.emergencyPhone && !customContacts.some(c => c.phone === medicalId.emergencyPhone) && (
                    <View style={[styles.helplineRow, { borderBottomColor: colors.surfaceVariant }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.helplineName, { color: colors.onSurface }]}>
                          🏥 {medicalId.emergencyContact || 'Medical Contact'}
                        </Text>
                        <Text style={[styles.helplineRole, { color: colors.outline }]}>
                          Medical ID • {medicalId.emergencyPhone}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.callCircleBtn, { backgroundColor: '#10B981', marginRight: 4 }]}
                        onPress={() => handleDial(medicalId.emergencyPhone, medicalId.emergencyContact || 'Medical Emergency')}
                      >
                        <Text style={{ fontSize: 16 }}>📞</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Country Emergency Helplines Quick-Dial Card */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <View style={{ marginBottom: 10 }}>
                <Text style={[styles.sectionTitle, { color: colors.onSurface, marginBottom: 2 }]}>
                  🌍 {lang === 'bn' ? 'জাতীয় জরুরি হেল্পলাইন (দেশভিত্তিক)' : 'Country Emergency Helplines'}
                </Text>
                <Text style={{ fontSize: 12, color: colors.outline }}>
                  {lang === 'bn'
                    ? 'দেশ নির্বাচন করে সরাসরি পুলিশ, অ্যাম্বুলেন্স বা ফায়ার সার্ভিসে কল করুন'
                    : 'Select your country for instant 1-tap dispatch to police, ambulance, or fire'}
                </Text>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
                {(['bd', 'us', 'uk', 'in', 'ca', 'au', 'ae', 'sa', 'pk', 'eu'] as RegionKey[]).map(r => (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.selectableChip,
                      { backgroundColor: selectedRegion === r ? colors.primary : colors.surfaceVariant },
                    ]}
                    onPress={() => setSelectedRegion(r)}
                  >
                    <Text
                      style={[
                        styles.selectableChipText,
                        { color: selectedRegion === r ? colors.onPrimary : colors.onSurface },
                      ]}
                    >
                      {REGIONAL_HELPLINES[r].flag} {REGIONAL_HELPLINES[r].label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={{ marginTop: 8 }}>
                {REGIONAL_HELPLINES[selectedRegion].numbers.map(n => (
                  <TouchableOpacity
                    key={n.number}
                    style={[styles.helplineRow, { borderBottomColor: colors.surfaceVariant }]}
                    onPress={() => handleDial(n.number, n.name)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.helplineName, { color: colors.onSurface }]}>{n.name}</Text>
                      <Text style={[styles.helplineRole, { color: colors.outline }]}>{n.role}</Text>
                    </View>
                    <View style={[styles.helplineBadge, { backgroundColor: '#EF4444' }]}>
                      <Text style={[styles.helplineNumber, { color: '#FFFFFF', fontWeight: '700' }]}>📞 {n.number}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Recent Emergency Alerts History */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>📋 SOS Event Log</Text>
              {emergencies.length === 0 ? (
                <Text style={[styles.emptyHint, { color: colors.outline }]}>No emergency alerts on record.</Text>
              ) : (
                emergencies.slice(0, 5).map(ev => (
                  <View key={ev.id} style={[styles.historyRow, { borderBottomColor: colors.surfaceVariant }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.historyTitle, { color: ev.isResolved ? '#10B981' : '#EF4444' }]}>
                        {ev.isResolved ? '✅ Resolved' : '🚨 Active Alarm'} • {ev.senderName || 'Family Member'}
                      </Text>
                      <Text style={[styles.historySub, { color: colors.outline }]}>
                        {new Date(ev.triggeredAtEpoch).toLocaleString()} • Battery: {ev.batteryPercentage}%
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.historyMapBtn, { backgroundColor: colors.surfaceVariant }]}
                      onPress={() => openGoogleMaps(ev.coordinate.latitude, ev.coordinate.longitude)}
                    >
                      <Text style={{ fontSize: 16 }}>🗺️</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}

        {/* ================================================================= */}
        {/* TAB 2: LIVE RADAR & LOCATION SHARING */}
        {/* ================================================================= */}
        {activeTab === 'radar' ? (
          <View style={styles.tabContent}>
            {/* Tactical Live Radar Scope */}
            {renderTacticalRadarScope()}

            {/* Share My Location Section */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>🛰️ {lang === 'bn' ? 'আমার লাইভ অবস্থান শেয়ার করুন' : 'Share My Real-Time Location'}</Text>
              <Text style={[styles.sectionDesc, { color: colors.outline }]}>
                {lang === 'bn'
                  ? 'লোকাল ওয়াই-ফাই মেশ এবং পি২পি নেটওয়ার্কের মাধ্যমে পরিবারের সাথে এনক্রিপ্টেড জিপিএস আপডেট শেয়ার করুন।'
                  : 'Securely stream encrypted GPS updates to family devices via local P2P mesh and Wi-Fi.'}
              </Text>

              <View style={styles.durationRow}>
                <TouchableOpacity
                  style={[styles.durationChip, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => handleStartShare(LocationShareDuration.FIFTEEN_MINUTES)}
                >
                  <Text style={[styles.durationChipText, { color: colors.onSurface }]}>⏱️ 15 Min</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.durationChip, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => handleStartShare(LocationShareDuration.ONE_HOUR)}
                >
                  <Text style={[styles.durationChipText, { color: colors.onSurface }]}>⏱️ 1 Hour</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.durationChip, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => handleStartShare(LocationShareDuration.UNTIL_DISABLED)}
                >
                  <Text style={[styles.durationChipText, { color: colors.onSurface }]}>🔄 Until Stopped</Text>
                </TouchableOpacity>
              </View>

              {/* Active shares list */}
              {activeShares.length > 0 ? (
                <View style={styles.activeSharesList}>
                  <Text style={[styles.subSectionTitle, { color: colors.onSurface }]}>Currently Active Shares:</Text>
                  {activeShares.map(sh => (
                    <View key={sh.id} style={[styles.shareItemRow, { backgroundColor: colors.surfaceVariant }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.shareItemTitle, { color: colors.onSurface }]}>
                          🟢 {sh.senderUserName || 'Family Member'}
                        </Text>
                        <Text style={[styles.shareItemSub, { color: colors.outline }]}>
                          Duration: {sh.duration} • 🔋 {sh.batteryPercentage ?? 85}%
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.stopShareBtn}
                        onPress={() => handleStopShare(sh.id)}
                      >
                        <Text style={styles.stopShareBtnText}>Stop</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Nearby Connected Family Devices on Local Wi-Fi / LAN */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>
                📶 {lang === 'bn' ? 'সরাসরি ওয়াই-ফাই মেশে ডিভাইস' : 'Direct LAN Devices'} ({discoveredPeers.length})
              </Text>
              {discoveredPeers.length === 0 ? (
                <View style={styles.emptyRadarBox}>
                  <Text style={styles.emptyRadarIcon}>📡</Text>
                  <Text style={[styles.emptyHint, { color: colors.outline, textAlign: 'center' }]}>
                    {lang === 'bn'
                      ? 'কাছাকাছি লোকাল ওয়াই-ফাই বা হটস্পটে পরিবার খুঁজছে...'
                      : 'Listening for family devices on the local Wi-Fi or hotspot network...'}
                  </Text>
                </View>
              ) : (
                discoveredPeers.map((p, idx) => {
                  const pName = p.userName || p.userNickname || p.deviceName || (p.peerId ? `Device ${p.peerId.slice(0, 6)}` : 'Family Peer');
                  const pIp = p.ip || (p.addressHint ? p.addressHint.split(':')[0] : 'Direct Wi-Fi');
                  return (
                    <View key={p.peerId || idx} style={[styles.shareItemRow, { backgroundColor: colors.surfaceVariant, marginBottom: 8, padding: 12, borderRadius: 10 }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.shareItemTitle, { color: colors.onSurface, fontWeight: '700' }]}>
                          🟢 {pName}
                        </Text>
                        <Text style={[styles.shareItemSub, { color: colors.outline, fontSize: 11 }]}>
                          Direct LAN • {pIp} • P2P Ready
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.radarMapNavBtn, { backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }]}
                        onPress={() => {
                          Alert.alert('Device Status', `${pName} is connected and reachable via Direct LAN (${pIp}).`);
                        }}
                      >
                        <Text style={[styles.radarMapNavBtnText, { color: colors.onPrimary, fontSize: 12 }]}>✓ Connected</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </View>

            {/* Family Members on Radar */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>👨‍👩‍👧‍👦 Family Members on Radar</Text>
              {activeShares.length === 0 ? (
                <View style={styles.emptyRadarBox}>
                  <Text style={styles.emptyRadarIcon}>📡</Text>
                  <Text style={[styles.emptyHint, { color: colors.outline, textAlign: 'center' }]}>
                    No family members are broadcasting their live location right now.
                  </Text>
                </View>
              ) : (
                activeShares.map(share => (
                  <View key={share.id} style={[styles.radarMemberCard, { borderColor: colors.surfaceVariant }]}>
                    <View style={styles.radarMemberHeader}>
                      <View style={styles.radarAvatarBadge}>
                        <Text style={{ fontSize: 20 }}>👤</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={[styles.radarMemberName, { color: colors.onSurface }]}>
                          {share.senderUserName || 'Family Member'}
                        </Text>
                        <Text style={[styles.radarMemberSub, { color: colors.outline }]}>
                          🔋 Battery: {share.batteryPercentage ?? 85}% • Accuracy: ±{share.latestCoordinate?.accuracyMeters ?? 15}m
                        </Text>
                      </View>
                    </View>

                    {share.latestCoordinate ? (
                      <View style={styles.radarCoordBox}>
                        <Text style={[styles.radarCoordText, { color: colors.outline }]}>
                          Lat: {share.latestCoordinate.latitude.toFixed(5)}, Lon: {share.latestCoordinate.longitude.toFixed(5)}
                          {currentCoords
                            ? ` • 📍 ${computeDistanceStr(
                                currentCoords.latitude,
                                currentCoords.longitude,
                                share.latestCoordinate.latitude,
                                share.latestCoordinate.longitude
                              )}`
                            : ''}
                        </Text>
                        <TouchableOpacity
                          style={[styles.radarMapNavBtn, { backgroundColor: colors.primary }]}
                          onPress={() => openGoogleMaps(share.latestCoordinate!.latitude, share.latestCoordinate!.longitude)}
                        >
                          <Text style={[styles.radarMapNavBtnText, { color: colors.onPrimary }]}>🗺️ Open in Google Maps</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}

        {/* ================================================================= */}
        {/* TAB 3: SAFE ARRIVAL CHECK-IN */}
        {/* ================================================================= */}
        {activeTab === 'checkin' ? (
          <View style={styles.tabContent}>
            {/* 1. Current Safe Arrival Status Card */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <View style={styles.checkInStatusHeader}>
                <Text style={[styles.sectionTitle, { color: colors.onSurface, marginBottom: 0 }]}>
                  📍 {lang === 'bn' ? 'বর্তমান নিরাপদ অবস্থান স্ট্যাটাস' : 'Current Safe Arrival Status'}
                </Text>
                {recentCheckIns.length > 0 && (
                  <View style={styles.statusActiveBadge}>
                    <Text style={styles.statusActiveBadgeText}>✓ {lang === 'bn' ? 'নিরাপদ' : 'CHECKED IN'}</Text>
                  </View>
                )}
              </View>

              {recentCheckIns.length > 0 && recentCheckIns[0] ? (
                <View style={[styles.currentCheckInHighlight, { backgroundColor: colors.surfaceVariant }]}>
                  <Text style={styles.currentCheckInIcon}>🏠</Text>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.currentCheckInPlace, { color: colors.onSurface }]}>
                      {recentCheckIns[0]?.placeName || 'Safe Location'}
                    </Text>
                    <Text style={[styles.currentCheckInMeta, { color: colors.outline }]}>
                      🕒 {new Date(recentCheckIns[0]?.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • 🔋 {recentCheckIns[0]?.battery || 85}% Battery
                    </Text>
                    <Text style={[styles.currentCheckInCoords, { color: colors.outline }]}>
                      {recentCheckIns[0]?.latitude && recentCheckIns[0]?.longitude
                        ? `Lat: ${recentCheckIns[0].latitude.toFixed(4)}, Lon: ${recentCheckIns[0].longitude.toFixed(4)}`
                        : (lang === 'bn' ? 'অবস্থান রেকর্ড নেই' : 'No Coordinates Stored')}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.checkInMapBtn, { backgroundColor: colors.primary }]}
                    onPress={() => openGoogleMaps(recentCheckIns[0]?.latitude, recentCheckIns[0]?.longitude)}
                  >
                    <Text style={{ fontSize: 16 }}>🗺️</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.emptyCheckInBox}>
                  <Text style={styles.emptyCheckInIcon}>📍</Text>
                  <Text style={[styles.emptyHint, { color: colors.outline, textAlign: 'center' }]}>
                    {lang === 'bn'
                      ? 'এখনও কোনো চেক-ইন করা হয়নি। নিচে পছন্দের বাটনে চাপ দিয়ে নিরাপদ আগমন ঘোষণা করুন।'
                      : 'No safe arrival check-in on record. Tap any preset below to announce your safe arrival.'}
                  </Text>
                </View>
              )}
            </View>

            {/* 2. 1-Tap Safe Arrival Presets */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>📍 1-Tap Safe Arrival Presets</Text>
              <Text style={[styles.sectionDesc, { color: colors.outline }]}>
                Quickly let your family know you arrived safely without typing. Posts instant notification & GPS coordinates to group chat.
              </Text>

              <View style={styles.checkInGrid}>
                {[
                  { name: 'Home', icon: '🏠' },
                  { name: 'Office / Work', icon: '🏢' },
                  { name: 'School / Campus', icon: '🏫' },
                  { name: 'Hospital / Clinic', icon: '🏥' },
                  { name: 'Gym / Sports', icon: '🏋️' },
                  { name: 'Airport / Station', icon: '✈️' },
                  { name: 'Market / Mall', icon: '🛒' },
                  { name: 'Friend’s House', icon: '🤝' },
                ].map(item => (
                  <TouchableOpacity
                    key={item.name}
                    style={[styles.presetCheckInBtn, { backgroundColor: colors.surfaceVariant }]}
                    onPress={() => handleCheckIn(item.name)}
                  >
                    <Text style={styles.presetIcon}>{item.icon}</Text>
                    <Text style={[styles.presetLabel, { color: colors.onSurface }]}>{item.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 3. Custom Location Check-In */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>✍️ Custom Place Check-In</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                placeholder="Where are you? (e.g. Dhanmondi Lake, Grand Restaurant...)"
                placeholderTextColor={colors.outline}
                value={customPlaceInput}
                onChangeText={setCustomPlaceInput}
              />
              <TouchableOpacity
                style={[styles.customCheckInSubmit, { backgroundColor: colors.primary }]}
                onPress={() => handleCheckIn(customPlaceInput)}
              >
                <Text style={[styles.customCheckInSubmitText, { color: colors.onPrimary }]}>
                  📍 Broadcast Safe Arrival Check-In
                </Text>
              </TouchableOpacity>
            </View>

            {/* 4. Safe Arrival History Log */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>
                📋 {lang === 'bn' ? 'নিরাপদ আগমনের পূর্ববর্তী রেকর্ড' : 'Safe Arrival History'} ({recentCheckIns.length})
              </Text>
              {recentCheckIns.length === 0 ? (
                <Text style={[styles.emptyHint, { color: colors.outline }]}>
                  {lang === 'bn' ? 'কোনো পূর্ববর্তী চেক-ইন রেকর্ড নেই।' : 'No previous check-in records.'}
                </Text>
              ) : (
                recentCheckIns.slice(0, 8).map(item => (
                  <View key={item.id} style={[styles.historyRow, { borderBottomColor: colors.surfaceVariant }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.historyTitle, { color: colors.onSurface, fontWeight: '700' }]}>
                        📍 {item.placeName}
                      </Text>
                      <Text style={[styles.historySub, { color: colors.outline, fontSize: 12 }]}>
                        {new Date(item.timestamp).toLocaleString()} • 🔋 {item.battery || 85}%
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.historyMapBtn, { backgroundColor: colors.surfaceVariant }]}
                      onPress={() => openGoogleMaps(item.latitude, item.longitude)}
                    >
                      <Text style={{ fontSize: 16 }}>🗺️</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}

        {/* ================================================================= */}
        {/* TAB 4: DEFENSE & PERSONAL SAFETY TOOLS */}
        {/* ================================================================= */}
        {activeTab === 'defense' ? (
          <View style={styles.tabContent}>
            {/* Active Siren Pulsing Banner */}
            {isSirenActive && (
              <View style={styles.activeSirenPulsingBanner}>
                <Text style={styles.activeSirenBannerTitle}>🚨 LOUD DISTRESS SIREN IS BLARING</Text>
                <Text style={styles.activeSirenBannerSub}>Synthesized dual-tone siren & maximum volume vibration active.</Text>
                <TouchableOpacity style={styles.activeSirenStopBtn} onPress={toggleSiren}>
                  <Text style={styles.activeSirenStopBtnText}>🛑 STOP SIREN NOW</Text>
                </TouchableOpacity>
              </View>
            )}
            {/* Distress Siren Deterrent */}
            <View style={[styles.defenseCard, { backgroundColor: colors.surface }]}>
              <View style={styles.defenseCardHeader}>
                <Text style={styles.defenseIcon}>🔊</Text>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.defenseTitle, { color: colors.onSurface }]}>Loud Distress Siren</Text>
                  <Text style={[styles.defenseSub, { color: colors.outline }]}>
                    Plays continuous maximum-volume alarm audio and violent vibration to startle assailants or summon nearby help.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.defenseActionBtn, { backgroundColor: isSirenActive ? '#EF4444' : colors.primary }]}
                onPress={toggleSiren}
              >
                <Text style={styles.defenseActionBtnText}>
                  {isSirenActive ? '🛑 STOP DISTRESS SIREN' : '🔊 ACTIVATE LOUD SIREN'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Steady Flashlight Torch */}
            <View style={[styles.defenseCard, { backgroundColor: colors.surface }]}>
              <View style={styles.defenseCardHeader}>
                <Text style={styles.defenseIcon}>💡</Text>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.defenseTitle, { color: colors.onSurface }]}>Ultra-Bright Flashlight</Text>
                  <Text style={[styles.defenseSub, { color: colors.outline }]}>
                    Continuous camera LED illumination for dark alleyways, power outages, and night walking.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.defenseActionBtn, { backgroundColor: isTorchActive ? '#EF4444' : '#10B981' }]}
                onPress={toggleTorch}
              >
                <Text style={styles.defenseActionBtnText}>
                  {isTorchActive ? '🛑 TURN OFF FLASHLIGHT' : '💡 TURN ON FLASHLIGHT'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* SOS Strobe Flashlight */}
            <View style={[styles.defenseCard, { backgroundColor: colors.surface }]}>
              <View style={styles.defenseCardHeader}>
                <Text style={styles.defenseIcon}>🔦</Text>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.defenseTitle, { color: colors.onSurface }]}>SOS Strobe Flashlight</Text>
                  <Text style={[styles.defenseSub, { color: colors.outline }]}>
                    Rapidly pulses the camera LED flash in Morse code SOS (... --- ...) to signal distress in dark environments.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.defenseActionBtn, { backgroundColor: isStrobeActive ? '#EF4444' : '#F59E0B' }]}
                onPress={toggleStrobe}
              >
                <Text style={styles.defenseActionBtnText}>
                  {isStrobeActive ? '🛑 STOP STROBE LIGHT' : '🔦 START SOS STROBE FLASH'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Fake Escape Call */}
            <View style={[styles.defenseCard, { backgroundColor: colors.surface }]}>
              <View style={styles.defenseCardHeader}>
                <Text style={styles.defenseIcon}>📞</Text>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.defenseTitle, { color: colors.onSurface }]}>Fake Escape Call</Text>
                  <Text style={[styles.defenseSub, { color: colors.outline }]}>
                    Discreetly excuse yourself from dangerous, uncomfortable, or predatory situations with a realistic incoming call.
                  </Text>
                </View>
              </View>

              {/* Caller Choice */}
              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Caller Identity:</Text>
              <View style={styles.chipRow}>
                {['Mom', 'Dad', 'Boss / Office', 'Police Officer'].map(caller => (
                  <TouchableOpacity
                    key={caller}
                    style={[
                      styles.selectableChip,
                      { backgroundColor: fakeCallCaller === caller ? colors.primary : colors.surfaceVariant },
                    ]}
                    onPress={() => setFakeCallCaller(caller)}
                  >
                    <Text
                      style={[
                        styles.selectableChipText,
                        { color: fakeCallCaller === caller ? colors.onPrimary : colors.onSurface },
                      ]}
                    >
                      {caller}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Timer Choice */}
              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Trigger In:</Text>
              <View style={styles.chipRow}>
                {[
                  { label: '⚡ Ring Now', sec: 0 },
                  { label: '⚡ 10s', sec: 10 },
                  { label: '⏱️ 30s', sec: 30 },
                  { label: '⏱️ 1 Min', sec: 60 },
                ].map(item => (
                  <TouchableOpacity
                    key={item.label}
                    style={[styles.selectableChip, { backgroundColor: colors.surfaceVariant }]}
                    onPress={() => scheduleFakeCall(item.sec)}
                  >
                    <Text style={[styles.selectableChipText, { color: colors.onSurface }]}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {fakeCallSecondsLeft !== null ? (
                <View style={styles.activeTimerBanner}>
                  <Text style={styles.activeTimerBannerText}>
                    {`⏳ Fake call from "${fakeCallCaller}" ringing in ${fakeCallSecondsLeft}s...`}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Safety Walk / Dead Man's Timer */}
            <View style={[styles.defenseCard, { backgroundColor: colors.surface }]}>
              <View style={styles.defenseCardHeader}>
                <Text style={styles.defenseIcon}>🚶</Text>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.defenseTitle, { color: colors.onSurface }]}>Safety Walk / Dead Man’s Timer</Text>
                  <Text style={[styles.defenseSub, { color: colors.outline }]}>
                    Walking home alone? Set a timer. If you do not disarm it before time runs out, an emergency SOS is automatically triggered to your family!
                  </Text>
                </View>
              </View>

              {walkTimerSeconds !== null ? (
                <View style={styles.walkActiveBox}>
                  <Text style={styles.walkTimerLabel}>SAFETY WALK ACTIVE</Text>
                  <Text style={styles.walkTimerCountdown}>{formatTimer(walkTimerSeconds)}</Text>
                  <Text style={styles.walkTimerSub}>
                    Auto-SOS will trigger if you don't check in before 00:00.
                  </Text>
                  <TouchableOpacity style={styles.walkDisarmBtn} onPress={cancelWalkTimer}>
                    <Text style={styles.walkDisarmBtnText}>✓ I Arrived Safely (Cancel Timer)</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.chipRow}>
                  {[
                    { label: '5 Min Walk', sec: 5 * 60 },
                    { label: '15 Min Walk', sec: 15 * 60 },
                    { label: '30 Min Walk', sec: 30 * 60 },
                  ].map(w => (
                    <TouchableOpacity
                      key={w.label}
                      style={[styles.selectableChip, { backgroundColor: colors.surfaceVariant }]}
                      onPress={() => startWalkTimer(w.sec)}
                    >
                      <Text style={[styles.selectableChipText, { color: colors.onSurface }]}>🚶 {w.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </View>
        ) : null}

        {/* ================================================================= */}
        {/* TAB 5: MEDICAL ID CARD */}
        {/* ================================================================= */}
        {activeTab === 'medical' ? (
          <View style={styles.tabContent}>
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <View style={styles.medCardHeader}>
                <View>
                  <Text style={[styles.sectionTitle, { color: colors.onSurface, marginBottom: 2 }]}>
                    🪪 Emergency Medical ID
                  </Text>
                  <Text style={[styles.sectionDesc, { color: colors.outline }]}>
                    Offline accessible in medical distress situations.
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.editMedBtn, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    setEditMedical(medicalId);
                    setIsMedicalModalVisible(true);
                  }}
                >
                  <Text style={[styles.editMedBtnText, { color: colors.onPrimary }]}>✏️ Edit</Text>
                </TouchableOpacity>
              </View>

              {/* Medical Information Grid */}
              <View style={styles.medGrid}>
                <View style={[styles.medBadge, { backgroundColor: '#FEE2E2', borderColor: '#EF4444' }]}>
                  <Text style={styles.medBadgeLabel}>BLOOD GROUP</Text>
                  <Text style={styles.medBadgeValue}>{medicalId.bloodGroup || 'Not Set'}</Text>
                </View>

                <View style={[styles.medBadge, { backgroundColor: colors.surfaceVariant }]}>
                  <Text style={[styles.medBadgeLabel, { color: colors.outline }]}>ORGAN DONOR</Text>
                  <Text style={[styles.medBadgeValue, { color: colors.onSurface }]}>
                    {medicalId.isOrganDonor ? 'Yes' : 'No'}
                  </Text>
                </View>
              </View>

              <View style={styles.medDetailItem}>
                <Text style={[styles.medFieldLabel, { color: colors.outline }]}>Full Name</Text>
                <Text style={[styles.medFieldValue, { color: colors.onSurface }]}>
                  {medicalId.fullName || 'Not provided'}
                </Text>
              </View>

              <View style={styles.medDetailItem}>
                <Text style={[styles.medFieldLabel, { color: colors.outline }]}>Known Allergies</Text>
                <Text style={[styles.medFieldValue, { color: '#EF4444' }]}>
                  {medicalId.allergies || 'None reported'}
                </Text>
              </View>

              <View style={styles.medDetailItem}>
                <Text style={[styles.medFieldLabel, { color: colors.outline }]}>Current Medications</Text>
                <Text style={[styles.medFieldValue, { color: colors.onSurface }]}>
                  {medicalId.medications || 'None'}
                </Text>
              </View>

              <View style={styles.medDetailItem}>
                <Text style={[styles.medFieldLabel, { color: colors.outline }]}>Medical Conditions</Text>
                <Text style={[styles.medFieldValue, { color: colors.onSurface }]}>
                  {medicalId.conditions || 'None'}
                </Text>
              </View>

              <View style={styles.medDetailItem}>
                <Text style={[styles.medFieldLabel, { color: colors.outline }]}>Emergency ICE Contact</Text>
                <Text style={[styles.medFieldValue, { color: colors.onSurface }]}>
                  {medicalId.emergencyContact || 'Family'} {medicalId.emergencyPhone ? `(${medicalId.emergencyPhone})` : ''}
                </Text>
              </View>

              {medicalId.emergencyPhone ? (
                <TouchableOpacity
                  style={[styles.medCallBtn, { backgroundColor: '#10B981' }]}
                  onPress={() => handleDial(medicalId.emergencyPhone, medicalId.emergencyContact)}
                >
                  <Text style={styles.medCallBtnText}>📞 Call Emergency Contact</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* ================================================================= */}
        {/* TAB 6: HELPLINES & FAMILY CONTACTS */}
        {/* ================================================================= */}
        {activeTab === 'helplines' ? (
          <View style={styles.tabContent}>
            {/* Regional Selector */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>🌍 Official Emergency Helplines</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
                {(['bd', 'us', 'uk', 'in', 'ca', 'au', 'ae', 'sa', 'pk', 'eu'] as RegionKey[]).map(r => (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.selectableChip,
                      { backgroundColor: selectedRegion === r ? colors.primary : colors.surfaceVariant },
                    ]}
                    onPress={() => setSelectedRegion(r)}
                  >
                    <Text
                      style={[
                        styles.selectableChipText,
                        { color: selectedRegion === r ? colors.onPrimary : colors.onSurface },
                      ]}
                    >
                      {REGIONAL_HELPLINES[r].flag} {REGIONAL_HELPLINES[r].label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Numbers list */}
              <View style={{ marginTop: 12 }}>
                {REGIONAL_HELPLINES[selectedRegion].numbers.map(n => (
                  <TouchableOpacity
                    key={n.number}
                    style={[styles.helplineRow, { borderBottomColor: colors.surfaceVariant }]}
                    onPress={() => handleDial(n.number, n.name)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.helplineName, { color: colors.onSurface }]}>{n.name}</Text>
                      <Text style={[styles.helplineRole, { color: colors.outline }]}>{n.role}</Text>
                    </View>
                    <View style={[styles.helplineBadge, { backgroundColor: colors.surfaceVariant }]}>
                      <Text style={[styles.helplineNumber, { color: colors.primary }]}>📞 {n.number}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Custom Family Emergency Contacts */}
            <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
              <View style={styles.medCardHeader}>
                <Text style={[styles.sectionTitle, { color: colors.onSurface, marginBottom: 0 }]}>
                  👨‍👩‍👧‍👦 Personal Emergency Contacts
                </Text>
                <TouchableOpacity
                  style={[styles.editMedBtn, { backgroundColor: colors.primary }]}
                  onPress={() => setIsAddContactModalVisible(true)}
                >
                  <Text style={[styles.editMedBtnText, { color: colors.onPrimary }]}>+ Add</Text>
                </TouchableOpacity>
              </View>

              {customContacts.length === 0 ? (
                <Text style={[styles.emptyHint, { color: colors.outline, marginTop: 12 }]}>
                  No personal emergency contacts added.
                </Text>
              ) : (
                customContacts.map(c => (
                  <View key={c.id} style={[styles.helplineRow, { borderBottomColor: colors.surfaceVariant }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.helplineName, { color: colors.onSurface }]}>{c.name}</Text>
                      <Text style={[styles.helplineRole, { color: colors.outline }]}>
                        {c.relation} • {c.phone}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <TouchableOpacity
                        style={[styles.callCircleBtn, { backgroundColor: colors.primary }]}
                        onPress={() => handleDial(c.phone, c.name)}
                      >
                        <Text style={{ fontSize: 16 }}>📞</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDeleteCustomContact(c.id)}>
                        <Text style={{ fontSize: 16 }}>🗑️</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* ================================================================= */}
      {/* MODAL: FAKE ESCAPE CALL (INCOMING CALL SCREEN) */}
      {/* ================================================================= */}
      <Modal visible={fakeCallModalVisible} transparent animationType="slide">
        <View style={styles.fakeCallModalContainer}>
          <View style={styles.fakeCallTopSection}>
            <View style={styles.fakeCallAvatarBox}>
              <Text style={{ fontSize: 50 }}>👤</Text>
            </View>
            <Text style={styles.fakeCallCallerName}>{fakeCallCaller}</Text>
            <Text style={styles.fakeCallStatus}>
              {isFakeCallConnected ? `Connected (${formatTimer(fakeCallTimerSec)})` : 'Incoming Mobile Call...'}
            </Text>
          </View>

          {isFakeCallConnected ? (
            <View style={styles.fakeCallConnectedSection}>
              <View style={styles.fakeCallActionsRow}>
                <View style={styles.fakeCallActionIcon}>
                  <Text style={{ fontSize: 24 }}>🔇</Text>
                  <Text style={styles.fakeCallActionLabel}>Mute</Text>
                </View>
                <View style={styles.fakeCallActionIcon}>
                  <Text style={{ fontSize: 24 }}>🔊</Text>
                  <Text style={styles.fakeCallActionLabel}>Speaker</Text>
                </View>
                <View style={styles.fakeCallActionIcon}>
                  <Text style={{ fontSize: 24 }}>⌨️</Text>
                  <Text style={styles.fakeCallActionLabel}>Keypad</Text>
                </View>
              </View>

              <TouchableOpacity style={styles.fakeCallEndBtn} onPress={endFakeCall}>
                <Text style={styles.fakeCallEndBtnText}>🔴 End Call</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.fakeCallRingingSection}>
              <TouchableOpacity style={styles.fakeCallDeclineBtn} onPress={endFakeCall}>
                <Text style={styles.fakeCallDeclineBtnText}>✕ Decline</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.fakeCallAcceptBtn} onPress={answerFakeCall}>
                <Text style={styles.fakeCallAcceptBtnText}>📞 Accept</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      {/* ================================================================= */}
      {/* MODAL: EDIT MEDICAL ID */}
      {/* ================================================================= */}
      <Modal visible={isMedicalModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalCardTitle, { color: colors.onSurface }]}>Edit Medical ID</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Full Name</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                value={editMedical.fullName}
                onChangeText={t => setEditMedical({ ...editMedical, fullName: t })}
                placeholder="Your full name"
                placeholderTextColor={colors.outline}
              />

              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Blood Group</Text>
              <View style={styles.chipRow}>
                {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map(bg => (
                  <TouchableOpacity
                    key={bg}
                    style={[
                      styles.selectableChip,
                      { backgroundColor: editMedical.bloodGroup === bg ? '#EF4444' : colors.surfaceVariant },
                    ]}
                    onPress={() => setEditMedical({ ...editMedical, bloodGroup: bg })}
                  >
                    <Text
                      style={[
                        styles.selectableChipText,
                        { color: editMedical.bloodGroup === bg ? '#FFF' : colors.onSurface },
                      ]}
                    >
                      {bg}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Known Allergies</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                value={editMedical.allergies}
                onChangeText={t => setEditMedical({ ...editMedical, allergies: t })}
                placeholder="e.g. Penicillin, Peanuts..."
                placeholderTextColor={colors.outline}
              />

              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Current Medications</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                value={editMedical.medications}
                onChangeText={t => setEditMedical({ ...editMedical, medications: t })}
                placeholder="e.g. Insulin, Inhaler..."
                placeholderTextColor={colors.outline}
              />

              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Medical Conditions</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                value={editMedical.conditions}
                onChangeText={t => setEditMedical({ ...editMedical, conditions: t })}
                placeholder="e.g. Diabetes, Asthma..."
                placeholderTextColor={colors.outline}
              />

              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Emergency ICE Contact Name</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                value={editMedical.emergencyContact}
                onChangeText={t => setEditMedical({ ...editMedical, emergencyContact: t })}
                placeholder="e.g. Spouse / Brother"
                placeholderTextColor={colors.outline}
              />

              <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Emergency ICE Phone Number</Text>
              <TextInput
                style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
                value={editMedical.emergencyPhone}
                onChangeText={t => setEditMedical({ ...editMedical, emergencyPhone: t })}
                placeholder="e.g. +8801700000000"
                keyboardType="phone-pad"
                placeholderTextColor={colors.outline}
              />
            </ScrollView>

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setIsMedicalModalVisible(false)}
              >
                <Text style={{ color: colors.outline }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: colors.primary }]}
                onPress={saveMedicalId}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>Save Medical ID</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ================================================================= */}
      {/* MODAL: ADD EMERGENCY CONTACT */}
      {/* ================================================================= */}
      <Modal visible={isAddContactModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalCardTitle, { color: colors.onSurface }]}>Add Personal Contact</Text>

            <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Name:</Text>
            <TextInput
              style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
              placeholder="e.g. Uncle / Doctor"
              placeholderTextColor={colors.outline}
              value={newContactName}
              onChangeText={setNewContactName}
            />

            <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Phone Number:</Text>
            <TextInput
              style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
              placeholder="e.g. 01712345678"
              placeholderTextColor={colors.outline}
              keyboardType="phone-pad"
              value={newContactPhone}
              onChangeText={setNewContactPhone}
            />

            <Text style={[styles.fieldMiniLabel, { color: colors.outline }]}>Relation / Role:</Text>
            <TextInput
              style={[styles.textInput, { color: colors.onSurface, borderColor: colors.surfaceVariant }]}
              placeholder="e.g. Family / Neighbor"
              placeholderTextColor={colors.outline}
              value={newContactRelation}
              onChangeText={setNewContactRelation}
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setIsAddContactModalVisible(false)}
              >
                <Text style={{ color: colors.outline }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: colors.primary }]}
                onPress={handleAddCustomContact}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>Save Contact</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  crimsonAlertCard: {
    padding: 14,
    borderBottomWidth: 2,
  },
  crimsonAlertHeader: {
    color: '#FCA5A5',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 1,
    marginBottom: 8,
  },
  crimsonAlertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  crimsonAlertSender: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  crimsonAlertDetails: {
    color: '#FECACA',
    fontSize: 12,
    marginTop: 2,
  },
  crimsonAlertTime: {
    color: '#F87171',
    fontSize: 11,
    marginTop: 2,
  },
  crimsonAlertActions: {
    flexDirection: 'column',
    gap: 6,
    marginLeft: 10,
  },
  crimsonActionMapBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  crimsonActionMapText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  crimsonActionResolveBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  crimsonActionResolveText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  tabBarContainer: {
    borderBottomWidth: 1,
  },
  tabScrollContent: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  tabItem: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeTabItem: {
    borderWidth: 1.5,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#888',
  },
  scrollContainer: {
    flex: 1,
  },
  tabContent: {
    padding: 16,
    gap: 16,
  },
  telemetryBar: {
    flexDirection: 'row',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  telemetryItem: {
    flex: 1,
  },
  telemetryItemRight: {
    alignItems: 'flex-end',
  },
  telemetryLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  telemetryValue: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  sosCommandCard: {
    padding: 24,
    borderRadius: 20,
    alignItems: 'center',
  },
  sosButtonBig: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  sosInnerRing: {
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosSymbol: {
    fontSize: 44,
  },
  sosTitleBig: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 6,
  },
  sosSubtitleSmall: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  instantBypassBtn: {
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderRadius: 12,
  },
  instantBypassText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  sosExplainer: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 14,
    lineHeight: 18,
    paddingHorizontal: 10,
  },
  countdownCard: {
    backgroundColor: '#7F1D1D',
    padding: 24,
    borderRadius: 20,
    alignItems: 'center',
  },
  countdownTitle: {
    color: '#FCA5A5',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 1,
  },
  countdownCircle: {
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 4,
    borderColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 18,
    backgroundColor: '#991B1B',
  },
  countdownNumber: {
    color: '#FFFFFF',
    fontSize: 64,
    fontWeight: '900',
  },
  countdownHint: {
    color: '#FCA5A5',
    fontSize: 12,
    marginBottom: 16,
  },
  countdownCancelBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 14,
    marginBottom: 10,
    width: '100%',
    alignItems: 'center',
  },
  countdownCancelBtnText: {
    color: '#DC2626',
    fontWeight: '800',
    fontSize: 15,
  },
  countdownInstantBtn: {
    paddingVertical: 8,
  },
  countdownInstantBtnText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
  },
  activeDistressCard: {
    backgroundColor: '#7F1D1D',
    padding: 20,
    borderRadius: 20,
  },
  activeDistressHeader: {
    color: '#FCA5A5',
    fontWeight: '900',
    fontSize: 16,
    letterSpacing: 1,
  },
  activeDistressSub: {
    color: '#FECACA',
    fontSize: 12,
    marginTop: 6,
    lineHeight: 18,
  },
  distressTimerBox: {
    backgroundColor: '#991B1B',
    padding: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginVertical: 14,
  },
  distressTimerLabel: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  distressTimerValue: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    marginTop: 2,
  },
  distressMapBtn: {
    backgroundColor: '#B91C1C',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  distressMapBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 13,
  },
  distressResolveBtn: {
    backgroundColor: '#059669',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  distressResolveBtnText: {
    color: '#FFF',
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  sectionCard: {
    padding: 16,
    borderRadius: 16,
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
    marginBottom: 4,
  },
  sectionDesc: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  emptyHint: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  historySub: {
    fontSize: 11,
    marginTop: 2,
  },
  historyMapBtn: {
    padding: 8,
    borderRadius: 8,
  },
  durationRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  durationChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  durationChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  activeSharesList: {
    marginTop: 12,
    gap: 8,
  },
  subSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  shareItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
  },
  shareItemTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  shareItemSub: {
    fontSize: 11,
    marginTop: 2,
  },
  stopShareBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  stopShareBtnText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
  },
  emptyRadarBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyRadarIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  radarMemberCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
  },
  radarMemberHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  radarAvatarBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarMemberName: {
    fontSize: 14,
    fontWeight: '700',
  },
  radarMemberSub: {
    fontSize: 11,
    marginTop: 2,
  },
  radarCoordBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150, 150, 150, 0.15)',
    gap: 8,
  },
  radarCoordText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  radarMapNavBtn: {
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  radarMapNavBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  checkInGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  presetCheckInBtn: {
    width: '48%',
    padding: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  presetIcon: {
    fontSize: 22,
    marginRight: 10,
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    marginBottom: 10,
  },
  customCheckInSubmit: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  customCheckInSubmitText: {
    fontSize: 13,
    fontWeight: '700',
  },
  defenseCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderTopWidth: 3.5,
    gap: 12,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  defenseCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  defenseIcon: {
    fontSize: 28,
  },
  defenseTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  defenseSub: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 2,
  },
  defenseActionBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  defenseActionBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fieldMiniLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  selectableChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  selectableChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  activeTimerBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 10,
    borderRadius: 8,
  },
  activeTimerBannerText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  walkActiveBox: {
    backgroundColor: '#7F1D1D',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  walkTimerLabel: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  walkTimerCountdown: {
    color: '#FFF',
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 4,
  },
  walkTimerSub: {
    color: '#FECACA',
    fontSize: 11,
    textAlign: 'center',
    marginBottom: 12,
  },
  walkDisarmBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    width: '100%',
    alignItems: 'center',
  },
  walkDisarmBtnText: {
    color: '#FFF',
    fontWeight: '800',
    fontSize: 13,
  },
  medCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  editMedBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  editMedBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  medGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  medBadge: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  medBadgeLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#DC2626',
  },
  medBadgeValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#DC2626',
    marginTop: 2,
  },
  medDetailItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(150, 150, 150, 0.1)',
  },
  medFieldLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  medFieldValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  medCallBtn: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  medCallBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  helplineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  helplineName: {
    fontSize: 13,
    fontWeight: '700',
  },
  helplineRole: {
    fontSize: 11,
    marginTop: 2,
  },
  helplineBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 8,
  },
  helplineNumber: {
    fontSize: 12,
    fontWeight: '800',
  },
  callCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fakeCallModalContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'space-between',
    paddingVertical: 80,
    paddingHorizontal: 24,
  },
  fakeCallTopSection: {
    alignItems: 'center',
  },
  fakeCallAvatarBox: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  fakeCallCallerName: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
  },
  fakeCallStatus: {
    color: '#94A3B8',
    fontSize: 15,
    marginTop: 8,
  },
  fakeCallRingingSection: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
  },
  fakeCallDeclineBtn: {
    backgroundColor: '#EF4444',
    width: 130,
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
  },
  fakeCallDeclineBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '800',
  },
  fakeCallAcceptBtn: {
    backgroundColor: '#10B981',
    width: 130,
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
  },
  fakeCallAcceptBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '800',
  },
  fakeCallConnectedSection: {
    width: '100%',
    alignItems: 'center',
    gap: 30,
  },
  fakeCallActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
  },
  fakeCallActionIcon: {
    alignItems: 'center',
  },
  fakeCallActionLabel: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 6,
  },
  fakeCallEndBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 40,
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
  },
  fakeCallEndBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
  },
  modalCardTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 14,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 16,
  },
  modalCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  modalSaveBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  smsDistressBtn: {
    backgroundColor: '#991B1B',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  smsDistressBtnText: {
    color: '#FEE2E2',
    fontWeight: '700',
    fontSize: 13,
  },
  smsFallbackBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  smsFallbackBtnText: {
    color: '#EF4444',
    fontWeight: '700',
    fontSize: 13,
  },
  radarScopeCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  radarScopeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 4,
  },
  radarScopeTitle: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  radarLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  radarLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  radarLiveText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  radarCircleContainer: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#030712',
    borderRadius: 125,
    borderWidth: 2,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    overflow: 'hidden',
  },
  radarRing: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  radarCrosshairH: {
    position: 'absolute',
    height: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
  },
  radarCrosshairV: {
    position: 'absolute',
    width: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
  },
  radarCompass: {
    position: 'absolute',
    color: 'rgba(56, 189, 248, 0.7)',
    fontSize: 10,
    fontWeight: '900',
  },
  radarRangeLabel: {
    position: 'absolute',
    color: 'rgba(148, 163, 184, 0.6)',
    fontSize: 9,
    fontWeight: '600',
  },
  radarCenterBlip: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#00F5FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radarCenterPulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  radarCenterLabel: {
    position: 'absolute',
    color: '#00F5FF',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  radarPeerBlipWrap: {
    position: 'absolute',
    alignItems: 'center',
  },
  radarPeerBlip: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  radarPeerLabel: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    marginTop: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  radarGoogleMapsBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  radarGoogleMapsBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  checkInStatusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusActiveBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  statusActiveBadgeText: {
    color: '#10B981',
    fontWeight: '800',
    fontSize: 11,
  },
  currentCheckInHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
  },
  currentCheckInIcon: {
    fontSize: 28,
  },
  currentCheckInPlace: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 2,
  },
  currentCheckInMeta: {
    fontSize: 12,
    marginBottom: 2,
  },
  currentCheckInCoords: {
    fontSize: 11,
  },
  checkInMapBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  emptyCheckInBox: {
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  emptyCheckInIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  activeSirenPulsingBanner: {
    backgroundColor: '#EF4444',
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 16,
  },
  activeSirenBannerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  activeSirenBannerSub: {
    color: '#FEE2E2',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  activeSirenStopBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 12,
  },
  activeSirenStopBtnText: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '900',
  },
});
