import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  NativeModules,
  KeyboardAvoidingView,
  Platform,
  Image,
  Share,
  Linking,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { VaultItem, VaultItemCategory } from '@familyvault/domain';
import { bytesToBase64 } from '@familyvault/crypto';

// Payload contracts for structured encrypted items
export type VaultPayloadType = 'LOGIN' | 'CARD' | 'IDENTITY' | 'NOTE' | 'FILE';

export interface VaultLoginPayload {
  vaultType: 'LOGIN';
  username: string;
  password: string;
  url?: string;
  notes?: string;
}

export interface VaultCardPayload {
  vaultType: 'CARD';
  cardholder: string;
  cardNumber: string;
  expiry: string;
  cvv: string;
  cardPin?: string;
  bankName?: string;
  cardBrand?: string;
  notes?: string;
}

export interface VaultIdentityPayload {
  vaultType: 'IDENTITY';
  idType: 'PASSPORT' | 'NID' | 'DRIVING_LICENSE' | 'BIRTH_CERTIFICATE' | 'OTHER';
  fullName: string;
  idNumber: string;
  issueDate?: string;
  expiryDate?: string;
  country?: string;
  attachmentUri?: string;
  attachmentName?: string;
  notes?: string;
}

export interface VaultNotePayload {
  vaultType: 'NOTE';
  content: string;
  tags?: string;
}

export interface VaultFilePayload {
  vaultType: 'FILE';
  fileName: string;
  fileSize: number;
  mimeType: string;
  uri: string;
  notes?: string;
}

export type DecryptedVaultData =
  | VaultLoginPayload
  | VaultCardPayload
  | VaultIdentityPayload
  | VaultNotePayload
  | VaultFilePayload
  | { vaultType: 'RAW'; content: string };

export function getItemVaultType(item: VaultItem): VaultPayloadType {
  if (
    item.mimeType === 'application/x-vault-login' ||
    (item.fileName?.startsWith('login') && item.fileName?.endsWith('.vault'))
  ) {
    return 'LOGIN';
  }
  if (
    item.mimeType === 'application/x-vault-card' ||
    (item.fileName?.startsWith('card') && item.fileName?.endsWith('.vault'))
  ) {
    return 'CARD';
  }
  if (
    item.mimeType === 'application/x-vault-identity' ||
    item.category === VaultItemCategory.PASSPORT_ID
  ) {
    return 'IDENTITY';
  }
  if (
    item.mimeType === 'application/x-vault-note' ||
    item.category === VaultItemCategory.PRIVATE_MEDIA
  ) {
    return 'NOTE';
  }
  if (
    item.mimeType === 'application/x-vault-file' ||
    item.category === VaultItemCategory.DOCUMENT
  ) {
    return 'FILE';
  }
  // Fallbacks for legacy database rows
  if (item.category === VaultItemCategory.FINANCIAL_LEGAL) {
    if (/card|visa|master|amex|bank|credit|debit/i.test(item.title)) {
      return 'CARD';
    }
    return 'LOGIN';
  }
  return 'FILE';
}

function parseDecryptedPayload(rawText: string): DecryptedVaultData {
  if (!rawText) return { vaultType: 'RAW', content: '' };
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.vaultType) {
        return parsed as DecryptedVaultData;
      }
      if (parsed.type === 'VAULT_FILE') {
        return {
          vaultType: 'FILE',
          fileName: parsed.fileName || 'Encrypted File',
          fileSize: parsed.fileSize || 0,
          mimeType: parsed.mimeType || 'application/octet-stream',
          uri: parsed.uri || '',
          notes: parsed.notes || '',
        };
      }
    } catch {}
  }
  return { vaultType: 'RAW', content: rawText };
}

// Password Generator Utility
function generateSecurePassword(
  length: number,
  useUpper: boolean,
  useLower: boolean,
  useDigits: boolean,
  useSymbols: boolean
): string {
  let chars = '';
  if (useUpper) chars += 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // exclude ambiguous I, O
  if (useLower) chars += 'abcdefghijkmnopqrstuvwxyz'; // exclude ambiguous l
  if (useDigits) chars += '23456789'; // exclude 0, 1
  if (useSymbols) chars += '!@#$%^&*()-_=+[]{}|;:,.<>?';

  if (!chars) chars = 'abcdefghijkmnopqrstuvwxyz23456789';

  let pwd = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * chars.length);
    pwd += chars.charAt(idx);
  }
  return pwd;
}

function evaluatePasswordStrength(password: string): { label: string; score: number; color: string } {
  if (!password) return { label: 'Empty', score: 0, color: '#888' };
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;

  if (score <= 2) return { label: 'Weak', score: 1, color: '#f87171' };
  if (score <= 4) return { label: 'Fair', score: 2, color: '#fbbf24' };
  if (score === 5) return { label: 'Strong', score: 3, color: '#34d399' };
  return { label: 'Unbreakable', score: 4, color: '#10b981' };
}

function detectCardBrand(num: string): string {
  const clean = num.replace(/\s+/g, '');
  if (/^4/.test(clean)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(clean)) return 'MASTERCARD';
  if (/^3[47]/.test(clean)) return 'AMEX';
  if (/^6(?:011|5)/.test(clean)) return 'DISCOVER';
  return 'CARD';
}

function formatCardNumber(num: string): string {
  const clean = num.replace(/\D/g, '').slice(0, 19);
  return clean.replace(/(\d{4})/g, '$1 ').trim();
}

function formatExpiry(val: string): string {
  const clean = val.replace(/\D/g, '').slice(0, 4);
  if (clean.length >= 3) {
    return `${clean.slice(0, 2)}/${clean.slice(2, 4)}`;
  }
  return clean;
}

function getExpiryBadge(expiryStr?: string): { label: string; isExpired: boolean; isSoon: boolean } | null {
  if (!expiryStr) return null;
  const expDate = new Date(expiryStr);
  if (isNaN(expDate.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: 'EXPIRED', isExpired: true, isSoon: false };
  }
  if (diffDays <= 90) {
    return { label: `${diffDays}d left`, isExpired: false, isSoon: true };
  }
  return { label: `Valid (${diffDays}d)`, isExpired: false, isSoon: false };
}

export const VaultScreen: React.FC = () => {
  const { services, t, colors, lang } = useApp();
  const [isUnlocked, setIsUnlocked] = useState(services.vault.isUnlocked());
  const [items, setItems] = useState<VaultItem[]>([]);
  const [isPersonalVaultTab, setIsPersonalVaultTab] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Shared Family Folders & Role Access (suggestion.txt Step 7)
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [itemFolderId, setItemFolderId] = useState<string>('general');
  const [itemAccessScope, setItemAccessScope] = useState<'ALL' | 'PARENTS_ONLY'>('ALL');
  const [editFolderId, setEditFolderId] = useState<string>('general');
  const [editAccessScope, setEditAccessScope] = useState<'ALL' | 'PARENTS_ONLY'>('ALL');
  const [currentUser, setCurrentUser] = useState<any>(null);

  useEffect(() => {
    services.userRepo.getCurrentUser().then(u => {
      if (u) setCurrentUser(u);
    }).catch(() => {});
  }, [services.userRepo]);

  const isParentOrAdmin = useMemo(() => {
    if (!currentUser) return false;
    const role = (currentUser.role || '').toUpperCase();
    return (
      role === 'OWNER' ||
      role === 'FAMILY_ADMIN' ||
      role === 'VAULT_OWNER' ||
      role === 'ADMIN' ||
      currentUser.isOwner === true
    );
  }, [currentUser]);

  const standardFolders = useMemo(() => [
    { id: 'ALL', name: 'All Folders', nameBn: 'সকল ফোল্ডার', icon: '📁', lock: false },
    { id: 'medical', name: 'Medical Records', nameBn: 'মেডিকেল রেকর্ড', icon: '🏥', lock: false },
    { id: 'property', name: 'Property Deeds', nameBn: 'সম্পত্তির দলিল', icon: '🏠', lock: true },
    { id: 'school', name: 'School Reports', nameBn: 'স্কুল ও পরীক্ষার রেজাল্ট', icon: '🎓', lock: false },
    { id: 'financial', name: 'Financial & Legal', nameBn: 'আর্থিক ও আইনি নথি', icon: '💼', lock: true },
    { id: 'general', name: 'General Family', nameBn: 'পারিবারিক সাধারণ', icon: '👨‍👩‍👧‍👦', lock: false },
  ], []);

  const getFolderBadge = (folderId?: string) => {
    switch (folderId) {
      case 'medical': return { icon: '🏥', label: lang === 'bn' ? 'মেডিকেল' : 'Medical' };
      case 'property': return { icon: '🏠', label: lang === 'bn' ? 'সম্পত্তি' : 'Property' };
      case 'school': return { icon: '🎓', label: lang === 'bn' ? 'শিক্ষা' : 'School' };
      case 'financial': return { icon: '💼', label: lang === 'bn' ? 'আর্থিক' : 'Financial' };
      case 'general':
      default: return { icon: '📁', label: lang === 'bn' ? 'সাধারণ' : 'General' };
    }
  };

  const isLoadingRef = useRef(false);

  // New item modal
  const [isAddModalVisible, setIsAddModalVisible] = useState(false);
  const [activeTabType, setActiveTabType] = useState<VaultPayloadType>('LOGIN');
  const [targetVaultIsPersonal, setTargetVaultIsPersonal] = useState(true);

  // Form Fields - Login
  const [loginTitle, setLoginTitle] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginUrl, setLoginUrl] = useState('');
  const [loginNotes, setLoginNotes] = useState('');
  const [isLoginPwdVisible, setIsLoginPwdVisible] = useState(false);

  // Form Fields - Card
  const [cardTitle, setCardTitle] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardPin, setCardPin] = useState('');
  const [cardBank, setCardBank] = useState('');
  const [cardNotes, setCardNotes] = useState('');

  // Form Fields - Identity
  const [idTitle, setIdTitle] = useState('');
  const [idType, setIdType] = useState<'PASSPORT' | 'NID' | 'DRIVING_LICENSE' | 'BIRTH_CERTIFICATE' | 'OTHER'>('NID');
  const [idFullName, setIdFullName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [idIssueDate, setIdIssueDate] = useState('');
  const [idExpiryDate, setIdExpiryDate] = useState('');
  const [idCountry, setIdCountry] = useState('');
  const [idNotes, setIdNotes] = useState('');

  // Form Fields - Note
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');

  // Form Fields - File
  const [fileTitle, setFileTitle] = useState('');
  const [fileNotes, setFileNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    uri: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    base64?: string;
  } | null>(null);

  // View item modal & decryption
  const [selectedItem, setSelectedItem] = useState<VaultItem | null>(null);
  const [decryptedData, setDecryptedData] = useState<DecryptedVaultData | null>(null);
  const [isSecretRevealed, setIsSecretRevealed] = useState(false);

  // Comprehensive Edit item state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [isEditPwdVisible, setIsEditPwdVisible] = useState(false);
  const [editUrl, setEditUrl] = useState('');
  const [editCardholder, setEditCardholder] = useState('');
  const [editCardNumber, setEditCardNumber] = useState('');
  const [editExpiry, setEditExpiry] = useState('');
  const [editCvv, setEditCvv] = useState('');
  const [editCardPin, setEditCardPin] = useState('');
  const [editBankName, setEditBankName] = useState('');
  const [editIdType, setEditIdType] = useState<'PASSPORT' | 'NID' | 'DRIVING_LICENSE' | 'BIRTH_CERTIFICATE' | 'OTHER'>('NID');
  const [editFullName, setEditFullName] = useState('');
  const [editIdNumber, setEditIdNumber] = useState('');
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editAttachmentUri, setEditAttachmentUri] = useState('');
  const [editAttachmentName, setEditAttachmentName] = useState('');
  const [editNoteContent, setEditNoteContent] = useState('');
  const [editNoteTags, setEditNoteTags] = useState('');
  const [editFileName, setEditFileName] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [vaultPinInput, setVaultPinInput] = useState('');

  // Standalone Generator Tool Modal
  const [isGenModalVisible, setIsGenModalVisible] = useState(false);
  const [genLength, setGenLength] = useState(16);
  const [genUpper, setGenUpper] = useState(true);
  const [genLower, setGenLower] = useState(true);
  const [genDigits, setGenDigits] = useState(true);
  const [genSymbols, setGenSymbols] = useState(true);
  const [generatedPassword, setGeneratedPassword] = useState('');

  const loadItems = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    try {
      if (services.auth.isDuressMode()) {
        services.vault.setDuressMode(true);
        const docs = await services.vault.getVaultItems(true);
        setItems(docs);
      } else if (isPersonalVaultTab) {
        if (services.vault.isUnlocked()) {
          const docs = await services.vault.getVaultItems(true);
          setItems(docs);
        } else {
          setItems([]);
        }
      } else {
        const docs = await services.vault.getVaultItems(false);
        setItems(docs);
      }
    } catch (e: any) {
      console.warn('Load vault error:', e?.message || e);
    } finally {
      isLoadingRef.current = false;
    }
  }, [services.vault, isPersonalVaultTab]);

  useEffect(() => {
    if (isUnlocked || !isPersonalVaultTab) {
      loadItems();
      if (!isPersonalVaultTab && typeof (services.vault as any).syncSharedVault === 'function') {
        (services.vault as any).syncSharedVault().catch(() => {});
      }
    }
  }, [isUnlocked, isPersonalVaultTab, loadItems, services.vault]);

  useEffect(() => {
    let unsub: any;
    if (typeof (services.vault as any).addChangeListener === 'function') {
      unsub = (services.vault as any).addChangeListener(() => {
        loadItems();
      });
    }
    return () => {
      if (typeof unsub === 'function') unsub();
      else if (unsub?.remove) unsub.remove();
    };
  }, [services.vault, loadItems]);

  const handleUnlock = async () => {
    try {
      if (NativeModules.NativeStorageModule?.authenticateWithBiometrics) {
        const result = await NativeModules.NativeStorageModule.authenticateWithBiometrics(
          lang === 'bn' ? 'ব্যক্তিগত ভল্ট আনলক করুন' : 'Unlock Personal Vault',
          lang === 'bn' ? 'গোপন নথি দেখতে বায়োমেট্রিক দিন' : 'Verify fingerprint or face to access private vault'
        );
        if (result === false) {
          Alert.alert(
            lang === 'bn' ? 'যাচাই ব্যর্থ' : 'Authentication Required',
            lang === 'bn' ? 'ব্যক্তিগত ভল্ট খুলতে বায়োমেট্রিক বা পিন প্রয়োজন।' : 'Biometric or device PIN verification is required.'
          );
          return;
        }
      }
      services.vault.unlockVaultWithBiometrics();
      setIsUnlocked(true);
    } catch (err: any) {
      Alert.alert(
        lang === 'bn' ? 'যাচাই ব্যর্থ' : 'Authentication Required',
        err?.message || (lang === 'bn' ? 'ব্যক্তিগত ভল্ট খুলতে বায়োমেট্রিক বা পিন প্রয়োজন।' : 'Biometric or device PIN verification is required.')
      );
    }
  };

  const handleUnlockWithPin = async () => {
    if (!vaultPinInput || vaultPinInput.length < 4) {
      Alert.alert(
        'PIN Required',
        lang === 'bn' ? 'অনুগ্রহ করে ৪-৬ সংখ্যার সিকিউরিটি পিন দিন।' : 'Please enter your 4-6 digit Security PIN.'
      );
      return;
    }
    try {
      const isValid = await services.auth.verifyPin(vaultPinInput);
      if (!isValid) {
        Alert.alert(
          lang === 'bn' ? 'ভুল পিন' : 'Incorrect PIN',
          lang === 'bn' ? 'ভুল পিন কোড দেওয়া হয়েছে।' : 'The PIN entered is incorrect.'
        );
        return;
      }
      services.vault.unlockVaultWithBiometrics();
      setIsUnlocked(true);
      setVaultPinInput('');
    } catch (err: any) {
      Alert.alert('Unlock Error', err?.message || 'Could not unlock vault');
    }
  };

  const handleLock = () => {
    services.vault.lockVault();
    setIsUnlocked(false);
    setItems([]);
  };

  const handleRegeneratePassword = () => {
    const pwd = generateSecurePassword(genLength, genUpper, genLower, genDigits, genSymbols);
    setGeneratedPassword(pwd);
  };

  const handleOpenGenerator = () => {
    const pwd = generateSecurePassword(genLength, genUpper, genLower, genDigits, genSymbols);
    setGeneratedPassword(pwd);
    setIsGenModalVisible(true);
  };

  const handleCopyText = (text: string, label: string) => {
    if (!text) return;
    try {
      if (NativeModules.NativeStorageModule?.copyToClipboard) {
        NativeModules.NativeStorageModule.copyToClipboard(text);
      }
    } catch {}
    Alert.alert(
      lang === 'bn' ? 'কপি সম্পন্ন' : 'Copied to Clipboard',
      `${label} ${lang === 'bn' ? 'ক্লিপবোর্ডে কপি করা হয়েছে।' : 'copied to your clipboard.'}`
    );
  };

  const handleCopyAllCardDetails = (card: VaultCardPayload) => {
    const details = [
      `Cardholder: ${card.cardholder || ''}`,
      `Number: ${card.cardNumber}`,
      `Expires: ${card.expiry}`,
      `CVV: ${card.cvv}`,
      card.cardPin ? `PIN: ${card.cardPin}` : '',
      card.bankName ? `Bank: ${card.bankName}` : '',
      card.notes ? `Notes: ${card.notes}` : '',
    ].filter(Boolean).join('\n');
    handleCopyText(details, 'Card Details');
  };

  const handlePickFile = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickFile) {
        const res = await NativeModules.NativeStorageModule.pickFile('*/*');
        if (res?.uri) {
          setSelectedFile(res);
          if (!fileTitle.trim()) {
            setFileTitle(res.fileName || 'Encrypted File');
          }
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('File Picker Error', err?.message || 'Could not pick file');
      }
    }
  };

  const handlePickIdentityScan = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickFile) {
        const res = await NativeModules.NativeStorageModule.pickFile('image/*');
        if (res?.uri) {
          setSelectedFile(res);
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('File Picker Error', err?.message || 'Could not pick document photo');
      }
    }
  };

  const handlePickEditScan = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickFile) {
        const res = await NativeModules.NativeStorageModule.pickFile('image/*');
        if (res?.uri) {
          setEditAttachmentUri(res.uri);
          setEditAttachmentName(res.fileName || 'document_scan.jpg');
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('File Picker Error', err?.message || 'Could not pick document photo');
      }
    }
  };

  const handleSaveNewItem = async () => {
    try {
      let title = '';
      let category = VaultItemCategory.DOCUMENT;
      let payloadObj: any = null;
      let fileName = 'item.vault';
      let mimeType = 'text/plain';

      if (activeTabType === 'LOGIN') {
        if (!loginTitle.trim()) {
          Alert.alert('Required', lang === 'bn' ? 'অনুগ্রহ করে অ্যাকাউন্টের নাম দিন।' : 'Please enter account/service title.');
          return;
        }
        title = loginTitle.trim();
        category = VaultItemCategory.FINANCIAL_LEGAL;
        fileName = 'login.vault';
        mimeType = 'application/x-vault-login';
        payloadObj = {
          vaultType: 'LOGIN',
          username: loginUsername.trim(),
          password: loginPassword,
          url: loginUrl.trim(),
          notes: loginNotes.trim(),
        };
      } else if (activeTabType === 'CARD') {
        if (!cardTitle.trim() || !cardNumber.trim()) {
          Alert.alert('Required', lang === 'bn' ? 'কার্ডের নাম ও নম্বর প্রদান করুন।' : 'Please enter card label and number.');
          return;
        }
        title = cardTitle.trim();
        category = VaultItemCategory.FINANCIAL_LEGAL;
        fileName = 'card.vault';
        mimeType = 'application/x-vault-card';
        payloadObj = {
          vaultType: 'CARD',
          cardholder: cardHolder.trim(),
          cardNumber: cardNumber.trim(),
          expiry: cardExpiry.trim(),
          cvv: cardCvv.trim(),
          cardPin: cardPin.trim(),
          bankName: cardBank.trim(),
          cardBrand: detectCardBrand(cardNumber),
          notes: cardNotes.trim(),
        };
      } else if (activeTabType === 'IDENTITY') {
        if (!idTitle.trim() || !idNumber.trim()) {
          Alert.alert('Required', lang === 'bn' ? 'ডকুমেন্টের নাম ও নম্বর লিখুন।' : 'Please enter document title and ID number.');
          return;
        }
        title = idTitle.trim();
        category = VaultItemCategory.PASSPORT_ID;
        fileName = 'identity.vault';
        mimeType = 'application/x-vault-identity';
        payloadObj = {
          vaultType: 'IDENTITY',
          idType,
          fullName: idFullName.trim(),
          idNumber: idNumber.trim(),
          issueDate: idIssueDate.trim(),
          expiryDate: idExpiryDate.trim(),
          country: idCountry.trim(),
          attachmentUri: selectedFile?.uri || '',
          attachmentName: selectedFile?.fileName || '',
          notes: idNotes.trim(),
        };
      } else if (activeTabType === 'NOTE') {
        if (!noteTitle.trim() || !noteContent.trim()) {
          Alert.alert('Required', lang === 'bn' ? 'নোটের শিরোনাম ও বিবরণ লিখুন।' : 'Please enter note title and content.');
          return;
        }
        title = noteTitle.trim();
        category = VaultItemCategory.PRIVATE_MEDIA;
        fileName = 'note.vault';
        mimeType = 'application/x-vault-note';
        payloadObj = {
          vaultType: 'NOTE',
          content: noteContent.trim(),
          tags: noteTags.trim(),
        };
      } else if (activeTabType === 'FILE') {
        if (!fileTitle.trim() && !selectedFile) {
          Alert.alert('Required', lang === 'bn' ? 'ফাইল নির্বাচন করুন বা শিরোনাম লিখুন।' : 'Please pick a file or enter title.');
          return;
        }
        title = fileTitle.trim() || selectedFile?.fileName || 'Encrypted File';
        category = VaultItemCategory.DOCUMENT;
        fileName = selectedFile?.fileName || `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}.vault`;
        mimeType = selectedFile?.mimeType || 'application/x-vault-file';
        payloadObj = {
          vaultType: 'FILE',
          fileName: selectedFile?.fileName || title,
          fileSize: selectedFile?.fileSize || 0,
          mimeType: selectedFile?.mimeType || 'application/octet-stream',
          uri: selectedFile?.uri || '',
          notes: fileNotes.trim(),
        };
      }

      const serializedSecret = JSON.stringify(payloadObj);
      await services.vault.createCustomSecret(
        title,
        category,
        serializedSecret,
        targetVaultIsPersonal,
        fileName,
        mimeType,
        targetVaultIsPersonal ? undefined : itemFolderId,
        targetVaultIsPersonal ? 'ALL' : itemAccessScope
      );

      // Reset Form State
      setItemFolderId('general');
      setItemAccessScope('ALL');
      setLoginTitle('');
      setLoginUsername('');
      setLoginPassword('');
      setLoginUrl('');
      setLoginNotes('');
      setCardTitle('');
      setCardHolder('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
      setCardPin('');
      setCardBank('');
      setCardNotes('');
      setIdTitle('');
      setIdFullName('');
      setIdNumber('');
      setIdIssueDate('');
      setIdExpiryDate('');
      setIdCountry('');
      setIdNotes('');
      setNoteTitle('');
      setNoteContent('');
      setNoteTags('');
      setFileTitle('');
      setFileNotes('');
      setSelectedFile(null);
      setIsAddModalVisible(false);

      await loadItems();

      Alert.alert(
        lang === 'bn' ? 'ভল্ট এনক্রিপ্ট সম্পন্ন' : 'Encrypted & Stored',
        lang === 'bn'
          ? 'তথ্য হার্ডওয়্যার AES-256-GCM এনক্রিপশন দিয়ে নিরাপদে সংরক্ষিত হয়েছে।'
          : 'Record encrypted with AES-256-GCM and stored securely in local vault.'
      );
    } catch (err: any) {
      Alert.alert('Vault Error', err?.message || 'Could not save item');
    }
  };

  const handleSelectItem = async (item: VaultItem) => {
    if (!item.isPersonalOnly && item.accessScope === 'PARENTS_ONLY' && !isParentOrAdmin && item.ownerUserId !== currentUser?.id) {
      Alert.alert(
        lang === 'bn' ? 'অ্যাক্সেস সংরক্ষিত' : 'Parents Only Access',
        lang === 'bn'
          ? 'এই ফোল্ডার বা নথির অ্যাক্সেস শুধুমাত্র পিতা-মাতা এবং ফ্যামিলি অ্যাডমিনদের জন্য সীমাবদ্ধ।'
          : 'This shared folder/document is restricted to Parents and Family Admins only.'
      );
      return;
    }
    setSelectedItem(item);
    setIsSecretRevealed(false);
    setIsEditing(false);
    try {
      const rawText = await services.vault.getDecryptedSecret(item);
      const parsed = parseDecryptedPayload(rawText);
      setDecryptedData(parsed);
    } catch (err: any) {
      setDecryptedData({ vaultType: 'RAW', content: `[Decryption Failed: ${err?.message || err}]` });
    }
  };

  const handleStartEdit = () => {
    if (!selectedItem || !decryptedData) return;
    setEditTitle(selectedItem.title);
    setEditFolderId(selectedItem.folderId || 'general');
    setEditAccessScope(selectedItem.accessScope || 'ALL');

    if (decryptedData.vaultType === 'LOGIN') {
      setEditUsername(decryptedData.username || '');
      setEditPassword(decryptedData.password || '');
      setEditUrl(decryptedData.url || '');
      setEditNotes(decryptedData.notes || '');
      setIsEditPwdVisible(false);
    } else if (decryptedData.vaultType === 'CARD') {
      setEditCardholder(decryptedData.cardholder || '');
      setEditCardNumber(decryptedData.cardNumber || '');
      setEditExpiry(decryptedData.expiry || '');
      setEditCvv(decryptedData.cvv || '');
      setEditCardPin(decryptedData.cardPin || '');
      setEditBankName(decryptedData.bankName || '');
      setEditNotes(decryptedData.notes || '');
    } else if (decryptedData.vaultType === 'IDENTITY') {
      setEditIdType(decryptedData.idType || 'NID');
      setEditFullName(decryptedData.fullName || '');
      setEditIdNumber(decryptedData.idNumber || '');
      setEditExpiryDate(decryptedData.expiryDate || '');
      setEditCountry(decryptedData.country || '');
      setEditNotes(decryptedData.notes || '');
      setEditAttachmentUri(decryptedData.attachmentUri || '');
      setEditAttachmentName(decryptedData.attachmentName || '');
    } else if (decryptedData.vaultType === 'NOTE') {
      setEditNoteContent(decryptedData.content || '');
      setEditNoteTags(decryptedData.tags || '');
    } else if (decryptedData.vaultType === 'FILE') {
      setEditFileName(decryptedData.fileName || '');
      setEditNotes(decryptedData.notes || '');
    } else {
      setEditNotes(decryptedData.content || '');
    }

    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!selectedItem || !decryptedData) return;
    try {
      let updatedPayload: any = null;
      let fileName = selectedItem.fileName;
      let mimeType = selectedItem.mimeType;
      let category = selectedItem.category;

      if (decryptedData.vaultType === 'LOGIN') {
        if (!editTitle.trim()) {
          Alert.alert('Required', 'Please enter account title.');
          return;
        }
        updatedPayload = {
          vaultType: 'LOGIN',
          username: editUsername.trim(),
          password: editPassword,
          url: editUrl.trim(),
          notes: editNotes.trim(),
        };
        fileName = 'login.vault';
        mimeType = 'application/x-vault-login';
        category = VaultItemCategory.FINANCIAL_LEGAL;
      } else if (decryptedData.vaultType === 'CARD') {
        if (!editTitle.trim() || !editCardNumber.trim()) {
          Alert.alert('Required', 'Please enter card label and number.');
          return;
        }
        updatedPayload = {
          vaultType: 'CARD',
          cardholder: editCardholder.trim(),
          cardNumber: editCardNumber.trim(),
          expiry: editExpiry.trim(),
          cvv: editCvv.trim(),
          cardPin: editCardPin.trim(),
          bankName: editBankName.trim(),
          cardBrand: detectCardBrand(editCardNumber),
          notes: editNotes.trim(),
        };
        fileName = 'card.vault';
        mimeType = 'application/x-vault-card';
        category = VaultItemCategory.FINANCIAL_LEGAL;
      } else if (decryptedData.vaultType === 'IDENTITY') {
        if (!editTitle.trim() || !editIdNumber.trim()) {
          Alert.alert('Required', 'Please enter document title and ID number.');
          return;
        }
        updatedPayload = {
          vaultType: 'IDENTITY',
          idType: editIdType,
          fullName: editFullName.trim(),
          idNumber: editIdNumber.trim(),
          issueDate: (decryptedData as any).issueDate || '',
          expiryDate: editExpiryDate.trim(),
          country: editCountry.trim(),
          attachmentUri: editAttachmentUri || (decryptedData as any).attachmentUri || '',
          attachmentName: editAttachmentName || (decryptedData as any).attachmentName || '',
          notes: editNotes.trim(),
        };
        fileName = 'identity.vault';
        mimeType = 'application/x-vault-identity';
        category = VaultItemCategory.PASSPORT_ID;
      } else if (decryptedData.vaultType === 'NOTE') {
        if (!editTitle.trim() || !editNoteContent.trim()) {
          Alert.alert('Required', 'Please enter note title and content.');
          return;
        }
        updatedPayload = {
          vaultType: 'NOTE',
          content: editNoteContent.trim(),
          tags: editNoteTags.trim(),
        };
        fileName = 'note.vault';
        mimeType = 'application/x-vault-note';
        category = VaultItemCategory.PRIVATE_MEDIA;
      } else if (decryptedData.vaultType === 'FILE') {
        updatedPayload = {
          ...decryptedData,
          fileName: editFileName.trim() || (decryptedData as any).fileName,
          notes: editNotes.trim(),
        };
        fileName = editFileName.trim() || selectedItem.fileName;
        mimeType = (decryptedData as any).mimeType || selectedItem.mimeType;
        category = VaultItemCategory.DOCUMENT;
      } else {
        updatedPayload = editNotes.trim();
      }

      const serialized = typeof updatedPayload === 'string' ? updatedPayload : JSON.stringify(updatedPayload);
      const updated = await services.vault.updateVaultSecret(
        selectedItem.id,
        editTitle.trim() || selectedItem.title,
        category,
        serialized,
        selectedItem.isPersonalOnly,
        fileName,
        mimeType,
        selectedItem.isPersonalOnly ? undefined : editFolderId,
        selectedItem.isPersonalOnly ? 'ALL' : editAccessScope
      );

      setSelectedItem(updated);
      setDecryptedData(parseDecryptedPayload(serialized));
      setIsEditing(false);
      await loadItems();

      Alert.alert(
        lang === 'bn' ? 'আপডেট সম্পন্ন' : 'Updated',
        lang === 'bn' ? 'নথিটি সফলভাবে রি-এনক্রিপ্ট ও সংরক্ষণ করা হয়েছে।' : 'Record re-encrypted and updated successfully.'
      );
    } catch (err: any) {
      Alert.alert('Update Error', err?.message || 'Failed to update record');
    }
  };

  const handleToggleVaultAccess = async () => {
    if (!selectedItem || !decryptedData) return;
    const newIsPersonal = !selectedItem.isPersonalOnly;
    const confirmMsg = newIsPersonal
      ? (lang === 'bn' ? 'এই রেকর্ডটি ব্যক্তিগত ভল্টে স্থানান্তর করতে চান? এটি পরিবারের সদস্যরা আর দেখতে পারবেন না।' : 'Move to Personal Vault? Family members will no longer have access.')
      : (lang === 'bn' ? 'এই রেকর্ডটি পারিবারিক ভল্টে শেয়ার করতে চান? পরিবারের সব সদস্য এটি দেখতে পারবেন।' : 'Share with Family Vault? All family members will be able to view this record.');

    Alert.alert(
      lang === 'bn' ? 'ভল্ট পরিবর্তন' : 'Change Vault Access',
      confirmMsg,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: lang === 'bn' ? 'পরিবর্তন করুন' : 'Confirm',
          onPress: async () => {
            try {
              const rawText = await services.vault.getDecryptedSecret(selectedItem);
              const updated = await services.vault.updateVaultSecret(
                selectedItem.id,
                selectedItem.title,
                selectedItem.category,
                rawText,
                newIsPersonal,
                selectedItem.fileName,
                selectedItem.mimeType
              );
              setSelectedItem(updated);
              await loadItems();
              Alert.alert(
                lang === 'bn' ? 'স্থানান্তর সম্পন্ন' : 'Access Changed',
                newIsPersonal
                  ? (lang === 'bn' ? 'রেকর্ডটি ব্যক্তিগত ভল্টে স্থানান্তরিত হয়েছে।' : 'Record moved to Personal Vault.')
                  : (lang === 'bn' ? 'রেকর্ডটি পারিবারিক শেয়ার্ড ভল্টে যুক্ত হয়েছে।' : 'Record shared with Family Vault.')
              );
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Could not change vault access');
            }
          },
        },
      ]
    );
  };

  const handleDeleteItem = (id: string) => {
    Alert.alert(
      t.common.delete,
      lang === 'bn' ? 'নথিটি চিরতরে মুছতে চান?' : 'Permanently delete this encrypted item?',
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
          style: 'destructive',
          onPress: async () => {
            try {
              await services.vault.deleteVaultItem(id);
              if (selectedItem?.id === id) {
                setSelectedItem(null);
                setDecryptedData(null);
              }
              await loadItems();
            } catch (err: any) {
              Alert.alert('Delete Error', err?.message || 'Could not delete item');
            }
          },
        },
      ]
    );
  };

  const handleOpenFileOrShare = (uri: string, fileName: string, mimeType?: string) => {
    if (!uri) return;
    try {
      if (NativeModules.NativeStorageModule?.viewDocumentInApp) {
        NativeModules.NativeStorageModule.viewDocumentInApp(uri, fileName)
          .catch(() => {
            if (NativeModules.NativeStorageModule?.openFile) {
              NativeModules.NativeStorageModule.openFile(uri, mimeType || '*/*').catch(() => {});
            }
          });
      } else if (NativeModules.NativeStorageModule?.openFile) {
        NativeModules.NativeStorageModule.openFile(uri, mimeType || '*/*').catch(() => {});
      }
    } catch (e: any) {
      console.warn('In-app view file error:', e);
    }
  };

  // Accurate Category, Folder & Search Filter (suggestion.txt Step 7)
  const filteredItems = items.filter(item => {
    // 1. Shared Folders filter
    if (!isPersonalVaultTab && selectedFolder !== 'ALL') {
      const fId = item.folderId;
      if (fId) {
        if (fId !== selectedFolder) return false;
      } else {
        if (selectedFolder === 'medical' && item.category !== VaultItemCategory.MEDICAL_RECORD) return false;
        if (selectedFolder === 'property' && item.category !== VaultItemCategory.PROPERTY_DEEDS && !/property|deed|land|flat|house/i.test(item.title)) return false;
        if (selectedFolder === 'school' && item.category !== VaultItemCategory.SCHOOL_REPORTS && !/school|exam|result|certificate|grade/i.test(item.title)) return false;
        if (selectedFolder === 'financial' && item.category !== VaultItemCategory.FINANCIAL_LEGAL && !/bank|tax|tin|bin|finance|legal/i.test(item.title)) return false;
        if (selectedFolder === 'general' && (item.category === VaultItemCategory.MEDICAL_RECORD || item.category === VaultItemCategory.PROPERTY_DEEDS || item.category === VaultItemCategory.SCHOOL_REPORTS)) return false;
      }
    }

    // 2. Type category filter
    const itemType = getItemVaultType(item);
    const matchesCategory =
      categoryFilter === 'ALL' ||
      categoryFilter === itemType;

    if (!matchesCategory) return false;

    // 3. Search query
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.fileName.toLowerCase().includes(q)
    );
  });

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* Top Vault Switcher Row with Seasonal Theme Accent */}
      <View style={[styles.vaultTypeRow, { backgroundColor: colors.surface, borderBottomColor: colors.primary + '35', borderBottomWidth: 1.5 }]}>
        <TouchableOpacity
          style={[
            styles.vaultTypeBtn,
            isPersonalVaultTab ? { borderBottomColor: colors.primary, borderBottomWidth: 3 } : null,
          ]}
          onPress={() => setIsPersonalVaultTab(true)}
        >
          <Text
            style={[
              styles.vaultTypeText,
              { color: isPersonalVaultTab ? colors.primary : colors.outline },
            ]}
          >
            {isPersonalVaultTab ? (colors.seasonalSymbol || '🔐') : '🔐'} {lang === 'bn' ? 'ব্যক্তিগত ভল্ট' : 'Personal Vault'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.vaultTypeBtn,
            !isPersonalVaultTab ? { borderBottomColor: colors.primary, borderBottomWidth: 3 } : null,
          ]}
          onPress={() => setIsPersonalVaultTab(false)}
        >
          <Text
            style={[
              styles.vaultTypeText,
              { color: !isPersonalVaultTab ? colors.primary : colors.outline },
            ]}
          >
            {!isPersonalVaultTab ? (colors.seasonalSymbol || '👨‍👩‍👧‍👦') : '👨‍👩‍👧‍👦'} {lang === 'bn' ? 'পারিবারিক শেয়ার্ড ভল্ট' : 'Shared Family Vault'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Lock State for Personal Vault */}
      {isPersonalVaultTab && !isUnlocked ? (
        <View style={styles.lockedContainer}>
          <View style={[styles.lockIconCircle, { backgroundColor: colors.surfaceVariant }]}>
            <Text style={styles.lockIcon}>🛡️</Text>
          </View>
          <Text style={[styles.lockTitle, { color: colors.onSurface }]}>
            {lang === 'bn' ? 'ব্যক্তিগত ভল্ট লক করা' : 'Personal Vault Locked'}
          </Text>
          <Text style={[styles.lockSubtitle, { color: colors.outline }]}>
            {lang === 'bn'
              ? 'জিরো-নলেজ হার্ডওয়্যার এনক্রিপশন (AES-256-GCM)। শুধুমাত্র আপনার বায়োমেট্রিক বা সিকিউরিটি পিন দিয়ে এই নথিগুলি খোলা সম্ভব।'
              : 'Zero-knowledge hardware AES-256-GCM encryption. Accessible only via your verified fingerprint or security PIN.'}
          </Text>

          <TouchableOpacity
            style={[styles.unlockBtn, { backgroundColor: colors.primary }]}
            onPress={handleUnlock}
          >
            <Text style={[styles.unlockBtnText, { color: colors.onPrimary }]}>
              👆 {lang === 'bn' ? 'বায়োমেট্রিক দিয়ে খুলুন' : 'Unlock with Biometrics'}
            </Text>
          </TouchableOpacity>

          <View style={styles.orDividerRow}>
            <View style={[styles.orDividerLine, { backgroundColor: colors.outline }]} />
            <Text style={[styles.orDividerText, { color: colors.outline }]}>
              {lang === 'bn' ? 'অথবা সিকিউরিটি পিন' : 'OR SECURITY PIN'}
            </Text>
            <View style={[styles.orDividerLine, { backgroundColor: colors.outline }]} />
          </View>

          <View style={styles.pinInputRow}>
            <TextInput
              style={[
                styles.pinInput,
                {
                  color: colors.onSurface,
                  backgroundColor: colors.surfaceVariant,
                  borderColor: colors.outline,
                },
              ]}
              placeholder={lang === 'bn' ? '৪-৬ সংখ্যার পিন' : 'Enter 4-6 digit PIN'}
              placeholderTextColor={colors.outline}
              value={vaultPinInput}
              onChangeText={setVaultPinInput}
              keyboardType="numeric"
              secureTextEntry
              maxLength={6}
            />
            <TouchableOpacity
              style={[styles.pinUnlockBtn, { backgroundColor: colors.primary }]}
              onPress={handleUnlockWithPin}
            >
              <Text style={[styles.pinUnlockBtnText, { color: colors.onPrimary }]}>
                {lang === 'bn' ? 'আনলক' : 'Unlock'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.unlockedContainer}>
          {/* Action Header */}
          <View style={styles.vaultHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.vaultTitle, { color: colors.onSurface }]}>
                {isPersonalVaultTab
                  ? (lang === 'bn' ? '🔐 ব্যক্তিগত সুরক্ষিত ভল্ট' : '🔐 Personal Secure Vault')
                  : (lang === 'bn' ? '👨‍👩‍👧‍👦 পারিবারিক শেয়ার্ড ভল্ট' : '👨‍👩‍👧‍👦 Family Shared Vault')}
              </Text>
              <Text style={[styles.vaultSubtitle, { color: colors.outline }]}>
                {items.length} {lang === 'bn' ? 'টি সুরক্ষিত আইটেম • AES-256-GCM' : 'encrypted items • AES-256-GCM'}
              </Text>
            </View>

            <View style={styles.headerBtns}>
              {/* Standalone Generator Tool Button */}
              <TouchableOpacity
                style={[styles.generatorToolBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={handleOpenGenerator}
              >
                <Text style={[styles.generatorToolText, { color: colors.primary }]}>⚡ Gen</Text>
              </TouchableOpacity>

              {/* Add Secret Button */}
              <TouchableOpacity
                style={[styles.addSecretBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  setTargetVaultIsPersonal(isPersonalVaultTab);
                  setIsAddModalVisible(true);
                }}
              >
                <Text style={[styles.addSecretBtnText, { color: colors.onPrimary }]}>
                  + {lang === 'bn' ? 'যোগ করুন' : 'Add'}
                </Text>
              </TouchableOpacity>

              {/* Lock Button for Personal Vault */}
              {isPersonalVaultTab ? (
                <TouchableOpacity
                  style={[styles.lockNowBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={handleLock}
                >
                  <Text style={[styles.lockNowText, { color: colors.onSurface }]}>🔒 Lock</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* Search Bar */}
          <View
            style={[
              styles.searchBar,
              { backgroundColor: colors.surface, borderColor: colors.outline, borderWidth: 1 },
            ]}
          >
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              style={[styles.searchInput, { color: colors.onSurface }]}
              placeholder={lang === 'bn' ? 'পাসওয়ার্ড, কার্ড বা ফাইল খুঁজুন...' : 'Search passwords, cards, IDs, files...'}
              placeholderTextColor={colors.outline}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearSearchBtn}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Shared Family Folders Bar (suggestion.txt Step 7) */}
          {!isPersonalVaultTab && (
            <View style={{ marginBottom: 6 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.filterScroll}
                contentContainerStyle={styles.filterScrollContent}
              >
                {standardFolders.map(f => {
                  const isSelected = selectedFolder === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      style={[
                        styles.filterChip,
                        isSelected
                          ? { backgroundColor: colors.primary }
                          : { backgroundColor: colors.surfaceVariant, borderColor: colors.outline + '40', borderWidth: 1 },
                      ]}
                      onPress={() => setSelectedFolder(f.id)}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          isSelected
                            ? { color: colors.onPrimary, fontWeight: 'bold' }
                            : { color: colors.onSurface },
                        ]}
                      >
                        {f.icon} {lang === 'bn' ? f.nameBn : f.name} {f.lock ? '🔒' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Category Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScroll}
            contentContainerStyle={styles.filterScrollContent}
          >
            {[
              { id: 'ALL', label: lang === 'bn' ? 'সব' : 'All', icon: '🌟' },
              { id: 'LOGIN', label: lang === 'bn' ? 'পাসওয়ার্ড' : 'Passwords', icon: '🔑' },
              { id: 'CARD', label: lang === 'bn' ? 'কার্ড ও ব্যাংক' : 'Cards & Banks', icon: '💳' },
              { id: 'IDENTITY', label: lang === 'bn' ? 'আইডি ও পাসপোর্ট' : 'IDs & Passports', icon: '🪪' },
              { id: 'NOTE', label: lang === 'bn' ? 'সিক্রেট নোট' : 'Secure Notes', icon: '📝' },
              { id: 'FILE', label: lang === 'bn' ? 'ডকুমেন্ট ও ফাইল' : 'Documents & Files', icon: '📁' },
            ].map(f => (
              <TouchableOpacity
                key={f.id}
                style={[
                  styles.filterChip,
                  categoryFilter === f.id
                    ? { backgroundColor: colors.primary }
                    : { backgroundColor: colors.surfaceVariant },
                ]}
                onPress={() => setCategoryFilter(f.id)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    categoryFilter === f.id
                      ? { color: colors.onPrimary, fontWeight: 'bold' }
                      : { color: colors.onSurface },
                  ]}
                >
                  {f.icon} {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Item List */}
          {filteredItems.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🛡️</Text>
              <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
                {searchQuery
                  ? (lang === 'bn' ? 'কোনো ফলাফল পাওয়া যায়নি' : 'No matching vault items')
                  : (lang === 'bn' ? 'ভল্টে এখনও কোনো আইটেম নেই' : 'No Encrypted Items Yet')}
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.outline }]}>
                {searchQuery
                  ? (lang === 'bn' ? 'অন্য কোনো নাম বা কি-ওয়ার্ড দিয়ে অনুসন্ধান করুন।' : 'Try searching with another keyword or name.')
                  : (lang === 'bn'
                    ? 'লগইন পাসওয়ার্ড, ব্যাংক কার্ড, পাসপোর্ট, প্রেসক্রিপশন বা গোপন ফাইল সুরক্ষিত রাখতে নিচের বোতাম চাপুন।'
                    : 'Safely store logins, bank cards, passports, driver licenses, or secret notes with hardware-level AES-256-GCM encryption.')}
              </Text>
              <TouchableOpacity
                style={[styles.emptyActionBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  setTargetVaultIsPersonal(isPersonalVaultTab);
                  setIsAddModalVisible(true);
                }}
              >
                <Text style={[styles.emptyActionText, { color: colors.onPrimary }]}>
                  + {lang === 'bn' ? 'নতুন এনক্রিপ্ট করা আইটেম যোগ করুন' : 'Add First Encrypted Item'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={filteredItems}
              keyExtractor={item => item.id}
              contentContainerStyle={{ paddingBottom: 32 }}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const itemType = getItemVaultType(item);

                let iconEmoji = '📁';
                let typeBadge = 'FILE';
                let badgeBg = '#38bdf820';
                let badgeColor = '#38bdf8';

                if (itemType === 'LOGIN') {
                  iconEmoji = '🔑';
                  typeBadge = 'PASS';
                  badgeBg = '#6366f120';
                  badgeColor = '#818cf8';
                } else if (itemType === 'CARD') {
                  iconEmoji = '💳';
                  typeBadge = 'CARD';
                  badgeBg = '#10b98120';
                  badgeColor = '#34d399';
                } else if (itemType === 'IDENTITY') {
                  iconEmoji = '🪪';
                  typeBadge = 'ID';
                  badgeBg = '#f59e0b20';
                  badgeColor = '#fbbf24';
                } else if (itemType === 'NOTE') {
                  iconEmoji = '📝';
                  typeBadge = 'NOTE';
                  badgeBg = '#a855f720';
                  badgeColor = '#c084fc';
                }

                return (
                  <TouchableOpacity
                    style={[
                      styles.docCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.outline,
                        borderWidth: 1,
                      },
                    ]}
                    onPress={() => handleSelectItem(item)}
                  >
                    <View style={[styles.docIconCircle, { backgroundColor: colors.surfaceVariant }]}>
                      <Text style={styles.docIcon}>{iconEmoji}</Text>
                    </View>

                    <View style={styles.docInfo}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.docTitle, { color: colors.onSurface }]} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text
                          style={[
                            styles.typeBadge,
                            { backgroundColor: badgeBg, color: badgeColor },
                          ]}
                        >
                          {typeBadge}
                        </Text>
                      </View>
                      <Text style={[styles.docMeta, { color: colors.outline }]}>
                        {(item.fileSizeBytes / 1024).toFixed(1)} KB •{' '}
                        {new Date(item.props.createdAt).toLocaleDateString()}
                        {item.isPersonalOnly ? ' • 🔒 Personal' : ' • 👨‍👩‍👧‍👦 Shared'}
                      </Text>
                      {!item.isPersonalOnly && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <View style={[styles.folderChipBadge, { backgroundColor: colors.surfaceVariant }]}>
                            <Text style={[styles.folderChipText, { color: colors.onSurface }]}>
                              {getFolderBadge(item.folderId).icon} {getFolderBadge(item.folderId).label}
                            </Text>
                          </View>
                          {item.accessScope === 'PARENTS_ONLY' ? (
                            <View style={[styles.folderChipBadge, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1 }]}>
                              <Text style={[styles.folderChipText, { color: '#B45309', fontWeight: 'bold' }]}>
                                🔒 {lang === 'bn' ? 'পিতা-মাতা' : 'Parents Only'}
                              </Text>
                            </View>
                          ) : (
                            <View style={[styles.folderChipBadge, { backgroundColor: '#E0F2FE' }]}>
                              <Text style={[styles.folderChipText, { color: '#0369A1' }]}>
                                👨‍👩‍👧‍👦 {lang === 'bn' ? 'পরিবার' : 'Whole Family'}
                              </Text>
                            </View>
                          )}
                        </View>
                      )}
                    </View>

                    <View style={styles.cardActions}>
                      {!item.isPersonalOnly && item.accessScope === 'PARENTS_ONLY' && !isParentOrAdmin && item.ownerUserId !== currentUser?.id ? (
                        <Text
                          style={[
                            styles.secureTag,
                            { color: '#DC2626', backgroundColor: '#FEE2E2', borderColor: '#F87171', borderWidth: 1 },
                          ]}
                        >
                          🔒 {lang === 'bn' ? 'লক করা' : 'Restricted'}
                        </Text>
                      ) : (
                        <Text
                          style={[
                            styles.secureTag,
                            { color: colors.primary, backgroundColor: colors.surfaceVariant },
                          ]}
                        >
                          AES-256
                        </Text>
                      )}
                      <TouchableOpacity
                        onPress={() => handleDeleteItem(item.id)}
                        style={styles.delDocBtn}
                      >
                        <Text style={styles.delDocText}>🗑️</Text>
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      )}

      {/* Standalone Password Generator Modal */}
      <Modal visible={isGenModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.generatorModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              ⚡ {lang === 'bn' ? 'পাসওয়ার্ড জেনারেটর' : 'Password Generator'}
            </Text>

            {/* Password Display Box */}
            <View style={[styles.pwdDisplayBox, { backgroundColor: colors.surfaceVariant }]}>
              <Text style={[styles.pwdDisplayText, { color: colors.onSurface }]} selectable>
                {generatedPassword || '••••••••••••'}
              </Text>
              <TouchableOpacity onPress={handleRegeneratePassword} style={styles.diceBtn}>
                <Text style={{ fontSize: 22 }}>🎲</Text>
              </TouchableOpacity>
            </View>

            {/* Strength Meter */}
            {(() => {
              const strength = evaluatePasswordStrength(generatedPassword);
              return (
                <View style={styles.strengthRow}>
                  <Text style={[styles.strengthLabel, { color: colors.outline }]}>
                    {lang === 'bn' ? 'শক্তি:' : 'Strength:'}{' '}
                    <Text style={{ color: strength.color, fontWeight: '700' }}>{strength.label}</Text>
                  </Text>
                  <View style={styles.strengthBarContainer}>
                    {[1, 2, 3, 4].map(idx => (
                      <View
                        key={idx}
                        style={[
                          styles.strengthSegment,
                          {
                            backgroundColor: idx <= strength.score ? strength.color : colors.outline,
                          },
                        ]}
                      />
                    ))}
                  </View>
                </View>
              );
            })()}

            {/* Length Controls */}
            <View style={styles.genOptionRow}>
              <Text style={[styles.genOptionLabel, { color: colors.onSurface }]}>
                {lang === 'bn' ? 'দৈর্ঘ্য:' : 'Length:'} {genLength}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.stepperBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => {
                    const next = Math.max(8, genLength - 2);
                    setGenLength(next);
                    setGeneratedPassword(generateSecurePassword(next, genUpper, genLower, genDigits, genSymbols));
                  }}
                >
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.onSurface }}>-</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.stepperBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => {
                    const next = Math.min(32, genLength + 2);
                    setGenLength(next);
                    setGeneratedPassword(generateSecurePassword(next, genUpper, genLower, genDigits, genSymbols));
                  }}
                >
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.onSurface }}>+</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Character Set Toggles */}
            <View style={styles.genTogglesRow}>
              {[
                { label: 'A-Z', active: genUpper, set: setGenUpper },
                { label: 'a-z', active: genLower, set: setGenLower },
                { label: '0-9', active: genDigits, set: setGenDigits },
                { label: '!@#$', active: genSymbols, set: setGenSymbols },
              ].map(opt => (
                <TouchableOpacity
                  key={opt.label}
                  style={[
                    styles.genToggleChip,
                    opt.active
                      ? { backgroundColor: colors.primary }
                      : { backgroundColor: colors.surfaceVariant },
                  ]}
                  onPress={() => {
                    opt.set(!opt.active);
                    setTimeout(handleRegeneratePassword, 50);
                  }}
                >
                  <Text
                    style={[
                      styles.genToggleChipText,
                      { color: opt.active ? colors.onPrimary : colors.onSurface },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Actions */}
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={[styles.actionChip, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => setIsGenModalVisible(false)}
              >
                <Text style={[styles.actionChipText, { color: colors.onSurface }]}>
                  {t.common.cancel}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionChip, { backgroundColor: colors.primary }]}
                onPress={() => {
                  handleCopyText(generatedPassword, 'Password');
                  setIsGenModalVisible(false);
                }}
              >
                <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>
                  📋 {lang === 'bn' ? 'কপি করুন' : 'Copy'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionChip, { backgroundColor: colors.primary }]}
                onPress={() => {
                  setLoginPassword(generatedPassword);
                  setActiveTabType('LOGIN');
                  setIsGenModalVisible(false);
                  setIsAddModalVisible(true);
                }}
              >
                <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>
                  ➕ {lang === 'bn' ? 'ভল্টে ব্যবহার করুন' : 'Use in Vault'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add New Item Modal */}
      <Modal visible={isAddModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={true}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                🔐 {lang === 'bn' ? 'নতুন ভল্ট আইটেম যুক্ত করুন' : 'Add Encrypted Vault Item'}
              </Text>

              {/* Template Category Selector Tabs */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 12 }}
                contentContainerStyle={{ gap: 6 }}
              >
                {[
                  { type: 'LOGIN' as VaultPayloadType, label: '🔑 Login / Pass' },
                  { type: 'CARD' as VaultPayloadType, label: '💳 Bank Card' },
                  { type: 'IDENTITY' as VaultPayloadType, label: '🪪 Passport / ID' },
                  { type: 'NOTE' as VaultPayloadType, label: '📝 Secure Note' },
                  { type: 'FILE' as VaultPayloadType, label: '📁 Encrypted File' },
                ].map(tTab => (
                  <TouchableOpacity
                    key={tTab.type}
                    style={[
                      styles.templateTabBtn,
                      activeTabType === tTab.type
                        ? { backgroundColor: colors.primary }
                        : { backgroundColor: colors.surfaceVariant },
                    ]}
                    onPress={() => setActiveTabType(tTab.type)}
                  >
                    <Text
                      style={[
                        styles.templateTabText,
                        { color: activeTabType === tTab.type ? colors.onPrimary : colors.onSurface },
                      ]}
                    >
                      {tTab.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Destination Vault Switcher */}
              <View style={[styles.vaultDestRow, { backgroundColor: colors.surfaceVariant }]}>
                <TouchableOpacity
                  style={[
                    styles.vaultDestBtn,
                    targetVaultIsPersonal ? { backgroundColor: colors.primary } : null,
                  ]}
                  onPress={() => setTargetVaultIsPersonal(true)}
                >
                  <Text
                    style={[
                      styles.vaultDestText,
                      { color: targetVaultIsPersonal ? colors.onPrimary : colors.onSurface },
                    ]}
                  >
                    🔐 {lang === 'bn' ? 'ব্যক্তিগত ভল্ট' : 'Personal Only'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.vaultDestBtn,
                    !targetVaultIsPersonal ? { backgroundColor: colors.primary } : null,
                  ]}
                  onPress={() => setTargetVaultIsPersonal(false)}
                >
                  <Text
                    style={[
                      styles.vaultDestText,
                      { color: !targetVaultIsPersonal ? colors.onPrimary : colors.onSurface },
                    ]}
                  >
                    👨‍👩‍👧‍👦 {lang === 'bn' ? 'পারিবারিক শেয়ার্ড' : 'Family Shared'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Shared Folder & Access Scope Selector (suggestion.txt Step 7) */}
              {!targetVaultIsPersonal && (
                <View style={{ marginBottom: 12, padding: 10, borderRadius: 12, backgroundColor: colors.surfaceVariant }}>
                  <Text style={[styles.fieldLabel, { color: colors.onSurface, fontWeight: '700', marginBottom: 6 }]}>
                    📁 {lang === 'bn' ? 'শেয়ার্ড ফোল্ডার নির্বাচন করুন:' : 'Select Shared Folder:'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
                    {[
                      { id: 'general', name: 'General', nameBn: 'সাধারণ', icon: '👨‍👩‍👧‍👦' },
                      { id: 'medical', name: 'Medical', nameBn: 'মেডিকেল', icon: '🏥' },
                      { id: 'property', name: 'Property', nameBn: 'সম্পত্তি', icon: '🏠' },
                      { id: 'school', name: 'School', nameBn: 'শিক্ষা', icon: '🎓' },
                      { id: 'financial', name: 'Financial', nameBn: 'আর্থিক', icon: '💼' },
                    ].map(f => (
                      <TouchableOpacity
                        key={f.id}
                        style={[
                          styles.templateTabBtn,
                          itemFolderId === f.id
                            ? { backgroundColor: colors.primary }
                            : { backgroundColor: colors.surface },
                        ]}
                        onPress={() => setItemFolderId(f.id)}
                      >
                        <Text
                          style={[
                            styles.templateTabText,
                            { color: itemFolderId === f.id ? colors.onPrimary : colors.onSurface },
                          ]}
                        >
                          {f.icon} {lang === 'bn' ? f.nameBn : f.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <Text style={[styles.fieldLabel, { color: colors.onSurface, fontWeight: '700', marginBottom: 6 }]}>
                    🛡️ {lang === 'bn' ? 'অ্যাক্সেস পারমিশন:' : 'Access Permission:'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      style={[
                        styles.vaultDestBtn,
                        itemAccessScope === 'ALL'
                          ? { backgroundColor: colors.primary }
                          : { backgroundColor: colors.surface, borderColor: colors.outline + '40', borderWidth: 1 },
                      ]}
                      onPress={() => setItemAccessScope('ALL')}
                    >
                      <Text style={[styles.vaultDestText, { color: itemAccessScope === 'ALL' ? colors.onPrimary : colors.onSurface }]}>
                        👨‍👩‍👧‍👦 {lang === 'bn' ? 'সকল পরিবার সদস্য' : 'Whole Family'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.vaultDestBtn,
                        itemAccessScope === 'PARENTS_ONLY'
                          ? { backgroundColor: '#F59E0B' }
                          : { backgroundColor: colors.surface, borderColor: colors.outline + '40', borderWidth: 1 },
                      ]}
                      onPress={() => setItemAccessScope('PARENTS_ONLY')}
                    >
                      <Text style={[styles.vaultDestText, { color: itemAccessScope === 'PARENTS_ONLY' ? '#FFFFFF' : colors.onSurface }]}>
                        🔒 {lang === 'bn' ? 'শুধুমাত্র পিতা-মাতা' : 'Parents Only'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Dynamic Form: LOGIN */}
              {activeTabType === 'LOGIN' ? (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Account / Service Title:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="e.g. Google, Wi-Fi, Netflix, Bank"
                    placeholderTextColor={colors.outline}
                    value={loginTitle}
                    onChangeText={setLoginTitle}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Username / Email / Mobile:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="name@example.com or username"
                    placeholderTextColor={colors.outline}
                    autoCapitalize="none"
                    value={loginUsername}
                    onChangeText={setLoginUsername}
                  />

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[styles.fieldLabel, { color: colors.outline, marginBottom: 0 }]}>
                      Password / Secret:
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        const pwd = generateSecurePassword(16, true, true, true, true);
                        setLoginPassword(pwd);
                        setIsLoginPwdVisible(true);
                      }}
                    >
                      <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                        🎲 {lang === 'bn' ? 'অটো-জেনারেট' : 'Auto-Generate'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.pwdInputContainer}>
                    <TextInput
                      style={[
                        styles.input,
                        { flex: 1, color: colors.onSurface, borderColor: colors.outline },
                      ]}
                      placeholder="Enter strong password"
                      placeholderTextColor={colors.outline}
                      secureTextEntry={!isLoginPwdVisible}
                      value={loginPassword}
                      onChangeText={setLoginPassword}
                    />
                    <TouchableOpacity
                      style={styles.eyeBtn}
                      onPress={() => setIsLoginPwdVisible(!isLoginPwdVisible)}
                    >
                      <Text style={{ fontSize: 16 }}>{isLoginPwdVisible ? '🙈' : '👁️'}</Text>
                    </TouchableOpacity>
                  </View>

                  {loginPassword ? (
                    (() => {
                      const st = evaluatePasswordStrength(loginPassword);
                      return (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -2 }}>
                          <Text style={{ fontSize: 11, color: colors.outline }}>
                            Strength: <Text style={{ color: st.color, fontWeight: '700' }}>{st.label}</Text>
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 3, flex: 1 }}>
                            {[1, 2, 3, 4].map(idx => (
                              <View
                                key={idx}
                                style={{
                                  height: 4,
                                  flex: 1,
                                  borderRadius: 2,
                                  backgroundColor: idx <= st.score ? st.color : colors.outline + '40',
                                }}
                              />
                            ))}
                          </View>
                        </View>
                      );
                    })()
                  ) : null}

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Website / App URL (Optional):</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="https://..."
                    placeholderTextColor={colors.outline}
                    autoCapitalize="none"
                    value={loginUrl}
                    onChangeText={setLoginUrl}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>
                    2FA Backup Keys / Notes (Optional):
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      { color: colors.onSurface, borderColor: colors.outline, height: 70, textAlignVertical: 'top' },
                    ]}
                    placeholder="Emergency codes, security answers..."
                    placeholderTextColor={colors.outline}
                    multiline
                    value={loginNotes}
                    onChangeText={setLoginNotes}
                  />
                </View>
              ) : null}

              {/* Dynamic Form: CARD */}
              {activeTabType === 'CARD' ? (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Card / Bank Label:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="e.g. City Bank Visa / Salary Debit"
                    placeholderTextColor={colors.outline}
                    value={cardTitle}
                    onChangeText={setCardTitle}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Cardholder Name:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="NAME SURNAME"
                    placeholderTextColor={colors.outline}
                    autoCapitalize="characters"
                    value={cardHolder}
                    onChangeText={setCardHolder}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>
                    Card Number ({detectCardBrand(cardNumber)}):
                  </Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="0000 0000 0000 0000"
                    placeholderTextColor={colors.outline}
                    keyboardType="numeric"
                    value={cardNumber}
                    onChangeText={txt => setCardNumber(formatCardNumber(txt))}
                  />

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Expiry (MM/YY):</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        placeholder="MM/YY"
                        placeholderTextColor={colors.outline}
                        keyboardType="numeric"
                        maxLength={5}
                        value={cardExpiry}
                        onChangeText={txt => setCardExpiry(formatExpiry(txt))}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>CVV / CVC:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        placeholder="123"
                        placeholderTextColor={colors.outline}
                        keyboardType="numeric"
                        maxLength={4}
                        secureTextEntry
                        value={cardCvv}
                        onChangeText={setCardCvv}
                      />
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>ATM PIN (Optional):</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        placeholder="4-digit PIN"
                        placeholderTextColor={colors.outline}
                        keyboardType="numeric"
                        maxLength={6}
                        secureTextEntry
                        value={cardPin}
                        onChangeText={setCardPin}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Bank / Issuer:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        placeholder="e.g. Standard Chartered"
                        placeholderTextColor={colors.outline}
                        value={cardBank}
                        onChangeText={setCardBank}
                      />
                    </View>
                  </View>

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Additional Notes:</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { color: colors.onSurface, borderColor: colors.outline, height: 60, textAlignVertical: 'top' },
                    ]}
                    placeholder="Account number, branch, phone..."
                    placeholderTextColor={colors.outline}
                    multiline
                    value={cardNotes}
                    onChangeText={setCardNotes}
                  />
                </View>
              ) : null}

              {/* Dynamic Form: IDENTITY */}
              {activeTabType === 'IDENTITY' ? (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Document Title:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="e.g. My Bangladesh Passport / National ID"
                    placeholderTextColor={colors.outline}
                    value={idTitle}
                    onChangeText={setIdTitle}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Document Type:</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {[
                      { type: 'PASSPORT' as const, label: '🛂 Passport' },
                      { type: 'NID' as const, label: '🪪 National ID' },
                      { type: 'DRIVING_LICENSE' as const, label: '🚗 Driver License' },
                      { type: 'BIRTH_CERTIFICATE' as const, label: '📜 Birth Cert' },
                      { type: 'OTHER' as const, label: '📄 Other ID' },
                    ].map(item => (
                      <TouchableOpacity
                        key={item.type}
                        style={[
                          styles.catChip,
                          idType === item.type
                            ? { backgroundColor: colors.primary }
                            : { backgroundColor: colors.surfaceVariant },
                        ]}
                        onPress={() => setIdType(item.type)}
                      >
                        <Text
                          style={[
                            styles.catChipText,
                            { color: idType === item.type ? colors.onPrimary : colors.onSurface },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Full Legal Name:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="As printed on document"
                    placeholderTextColor={colors.outline}
                    value={idFullName}
                    onChangeText={setIdFullName}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Document / ID Number:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="e.g. A01234567 or NID number"
                    placeholderTextColor={colors.outline}
                    value={idNumber}
                    onChangeText={setIdNumber}
                  />

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Expiry Date:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={colors.outline}
                        value={idExpiryDate}
                        onChangeText={setIdExpiryDate}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Country / Authority:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        placeholder="e.g. Bangladesh"
                        placeholderTextColor={colors.outline}
                        value={idCountry}
                        onChangeText={setIdCountry}
                      />
                    </View>
                  </View>

                  {/* Photo / Scan Attachment */}
                  <TouchableOpacity
                    style={[
                      styles.attachmentBtn,
                      { borderColor: colors.primary, backgroundColor: colors.surfaceVariant, marginTop: 6 },
                    ]}
                    onPress={handlePickIdentityScan}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' }}>
                      📸 {selectedFile ? `Attached: ${selectedFile.fileName}` : (lang === 'bn' ? 'ডকুমেন্টের স্ক্যান / ছবি যুক্ত করুন' : 'Attach Document Photo / Scan')}
                    </Text>
                  </TouchableOpacity>

                  {selectedFile ? (
                    <View style={styles.attachmentChipRow}>
                      <Text style={{ color: colors.outline, fontSize: 12 }}>
                        {selectedFile.fileName} • {((selectedFile.fileSize || 0) / 1024).toFixed(1)} KB
                      </Text>
                      <TouchableOpacity onPress={() => setSelectedFile(null)}>
                        <Text style={{ color: colors.error, fontWeight: '700', fontSize: 13 }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Dynamic Form: NOTE */}
              {activeTabType === 'NOTE' ? (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Note Title:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="e.g. Family Safe Combination / Door Code"
                    placeholderTextColor={colors.outline}
                    value={noteTitle}
                    onChangeText={setNoteTitle}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Confidential Note Content:</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { color: colors.onSurface, borderColor: colors.outline, height: 110, textAlignVertical: 'top' },
                    ]}
                    placeholder="Enter confidential notes, recovery seeds, locker instructions..."
                    placeholderTextColor={colors.outline}
                    multiline
                    value={noteContent}
                    onChangeText={setNoteContent}
                  />

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Tags / Keywords:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="#wifi #locker #emergency"
                    placeholderTextColor={colors.outline}
                    value={noteTags}
                    onChangeText={setNoteTags}
                  />
                </View>
              ) : null}

              {/* Dynamic Form: FILE */}
              {activeTabType === 'FILE' ? (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>File Label / Description:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    placeholder="e.g. Land Deed / Medical Report"
                    placeholderTextColor={colors.outline}
                    value={fileTitle}
                    onChangeText={setFileTitle}
                  />

                  <TouchableOpacity
                    style={[
                      styles.attachmentBtn,
                      { borderColor: colors.primary, backgroundColor: colors.surfaceVariant, marginTop: 4 },
                    ]}
                    onPress={handlePickFile}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' }}>
                      📁 {selectedFile ? `File: ${selectedFile.fileName}` : (lang === 'bn' ? 'ফাইল / ছবি / পিডিএফ নির্বাচন করুন' : 'Pick Any File / Image / PDF')}
                    </Text>
                  </TouchableOpacity>

                  {selectedFile ? (
                    <View style={styles.attachmentChipRow}>
                      <Text style={{ color: colors.outline, fontSize: 12 }}>
                        {selectedFile.fileName} • {((selectedFile.fileSize || 0) / 1024).toFixed(1)} KB
                      </Text>
                      <TouchableOpacity onPress={() => setSelectedFile(null)}>
                        <Text style={{ color: colors.error, fontWeight: '700', fontSize: 13 }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Notes / Explanation (Optional):</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { color: colors.onSurface, borderColor: colors.outline, height: 70, textAlignVertical: 'top' },
                    ]}
                    placeholder="Describe what this file contains..."
                    placeholderTextColor={colors.outline}
                    multiline
                    value={fileNotes}
                    onChangeText={setFileNotes}
                  />
                </View>
              ) : null}

              {/* Save & Cancel Actions */}
              <View style={styles.modalActionRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setIsAddModalVisible(false)}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.outline }]}>
                    {t.common.cancel}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.submitBtn, { backgroundColor: colors.primary }]}
                  onPress={handleSaveNewItem}
                >
                  <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>
                    🔒 {lang === 'bn' ? 'এনক্রিপ্ট করে সংরক্ষণ করুন' : 'Encrypt & Save'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Decrypt & View Item Modal */}
      <Modal visible={!!selectedItem} transparent animationType="fade">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={true}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[styles.modalTitle, { color: colors.onSurface, marginBottom: 0, flex: 1 }]}>
                  🔓 {selectedItem?.title}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.vaultBadgePill,
                    {
                      backgroundColor: selectedItem?.isPersonalOnly ? colors.surfaceVariant : colors.primaryContainer,
                    },
                  ]}
                  onPress={handleToggleVaultAccess}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: selectedItem?.isPersonalOnly ? colors.outline : colors.primary,
                    }}
                  >
                    {selectedItem?.isPersonalOnly
                      ? (lang === 'bn' ? '🔒 ব্যক্তিগত' : '🔒 Personal')
                      : (lang === 'bn' ? '👨‍👩‍👧‍👦 শেয়ার্ড' : '👨‍👩‍👧‍👦 Shared')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Security Banner */}
              <View style={[styles.viewerMetaBox, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={[styles.viewerMetaText, { color: colors.outline }]}>
                  Encryption: AES-256-GCM Verified • SHA-256: {selectedItem?.contentHash?.slice(0, 16) ?? 'N/A'}...
                </Text>
                <Text style={[styles.viewerMetaText, { color: colors.outline }]}>
                  Created: {selectedItem ? new Date(selectedItem.props.createdAt).toLocaleString() : ''}
                </Text>
              </View>

              {/* Edit Mode View: Full structured editing for all types */}
              {isEditing ? (
                <View style={{ gap: 8, marginTop: 10 }}>
                  <Text style={[styles.fieldLabel, { color: colors.outline }]}>Title / Label:</Text>
                  <TextInput
                    style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                    value={editTitle}
                    onChangeText={setEditTitle}
                  />

                  {/* Editing LOGIN */}
                  {decryptedData?.vaultType === 'LOGIN' ? (
                    <>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Username / Email:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editUsername}
                        onChangeText={setEditUsername}
                        autoCapitalize="none"
                      />

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={[styles.fieldLabel, { color: colors.outline, marginBottom: 0 }]}>Password:</Text>
                        <TouchableOpacity
                          onPress={() => {
                            const pwd = generateSecurePassword(16, true, true, true, true);
                            setEditPassword(pwd);
                            setIsEditPwdVisible(true);
                          }}
                        >
                          <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                            🎲 {lang === 'bn' ? 'অটো-জেনারেট' : 'Auto-Generate'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.pwdInputContainer}>
                        <TextInput
                          style={[
                            styles.input,
                            { flex: 1, color: colors.onSurface, borderColor: colors.outline },
                          ]}
                          secureTextEntry={!isEditPwdVisible}
                          value={editPassword}
                          onChangeText={setEditPassword}
                        />
                        <TouchableOpacity
                          style={styles.eyeBtn}
                          onPress={() => setIsEditPwdVisible(!isEditPwdVisible)}
                        >
                          <Text style={{ fontSize: 16 }}>{isEditPwdVisible ? '🙈' : '👁️'}</Text>
                        </TouchableOpacity>
                      </View>

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Website / App URL:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editUrl}
                        onChangeText={setEditUrl}
                        autoCapitalize="none"
                      />

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Notes & 2FA Codes:</Text>
                      <TextInput
                        style={[
                          styles.input,
                          { color: colors.onSurface, borderColor: colors.outline, height: 80, textAlignVertical: 'top' },
                        ]}
                        multiline
                        value={editNotes}
                        onChangeText={setEditNotes}
                      />
                    </>
                  ) : null}

                  {/* Editing CARD */}
                  {decryptedData?.vaultType === 'CARD' ? (
                    <>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Cardholder Name:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editCardholder}
                        onChangeText={setEditCardholder}
                        autoCapitalize="characters"
                      />

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Card Number:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editCardNumber}
                        onChangeText={txt => setEditCardNumber(formatCardNumber(txt))}
                        keyboardType="numeric"
                      />

                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>Expiry (MM/YY):</Text>
                          <TextInput
                            style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                            value={editExpiry}
                            onChangeText={txt => setEditExpiry(formatExpiry(txt))}
                            keyboardType="numeric"
                            maxLength={5}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>CVV:</Text>
                          <TextInput
                            style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                            value={editCvv}
                            onChangeText={setEditCvv}
                            keyboardType="numeric"
                            maxLength={4}
                            secureTextEntry
                          />
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>ATM PIN:</Text>
                          <TextInput
                            style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                            value={editCardPin}
                            onChangeText={setEditCardPin}
                            keyboardType="numeric"
                            maxLength={6}
                            secureTextEntry
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>Bank / Issuer:</Text>
                          <TextInput
                            style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                            value={editBankName}
                            onChangeText={setEditBankName}
                          />
                        </View>
                      </View>

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Notes:</Text>
                      <TextInput
                        style={[
                          styles.input,
                          { color: colors.onSurface, borderColor: colors.outline, height: 70, textAlignVertical: 'top' },
                        ]}
                        multiline
                        value={editNotes}
                        onChangeText={setEditNotes}
                      />
                    </>
                  ) : null}

                  {/* Editing IDENTITY */}
                  {decryptedData?.vaultType === 'IDENTITY' ? (
                    <>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Document Type:</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {[
                          { type: 'PASSPORT' as const, label: '🛂 Passport' },
                          { type: 'NID' as const, label: '🪪 National ID' },
                          { type: 'DRIVING_LICENSE' as const, label: '🚗 Driver License' },
                          { type: 'BIRTH_CERTIFICATE' as const, label: '📜 Birth Cert' },
                          { type: 'OTHER' as const, label: '📄 Other ID' },
                        ].map(item => (
                          <TouchableOpacity
                            key={item.type}
                            style={[
                              styles.catChip,
                              editIdType === item.type
                                ? { backgroundColor: colors.primary }
                                : { backgroundColor: colors.surfaceVariant },
                            ]}
                            onPress={() => setEditIdType(item.type)}
                          >
                            <Text
                              style={[
                                styles.catChipText,
                                { color: editIdType === item.type ? colors.onPrimary : colors.onSurface },
                              ]}
                            >
                              {item.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Full Legal Name:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editFullName}
                        onChangeText={setEditFullName}
                      />

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Document / ID Number:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editIdNumber}
                        onChangeText={setEditIdNumber}
                      />

                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>Expiry Date:</Text>
                          <TextInput
                            style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                            value={editExpiryDate}
                            onChangeText={setEditExpiryDate}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor={colors.outline}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>Country / Authority:</Text>
                          <TextInput
                            style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                            value={editCountry}
                            onChangeText={setEditCountry}
                          />
                        </View>
                      </View>

                      <TouchableOpacity
                        style={[
                          styles.attachmentBtn,
                          { borderColor: colors.primary, backgroundColor: colors.surfaceVariant, marginTop: 4 },
                        ]}
                        onPress={handlePickEditScan}
                      >
                        <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' }}>
                          📸 {editAttachmentName ? `Replace Scan: ${editAttachmentName}` : 'Attach / Replace Document Photo'}
                        </Text>
                      </TouchableOpacity>

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Notes:</Text>
                      <TextInput
                        style={[
                          styles.input,
                          { color: colors.onSurface, borderColor: colors.outline, height: 70, textAlignVertical: 'top' },
                        ]}
                        multiline
                        value={editNotes}
                        onChangeText={setEditNotes}
                      />
                    </>
                  ) : null}

                  {/* Editing NOTE */}
                  {decryptedData?.vaultType === 'NOTE' ? (
                    <>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Note Content:</Text>
                      <TextInput
                        style={[
                          styles.input,
                          { color: colors.onSurface, borderColor: colors.outline, height: 140, textAlignVertical: 'top' },
                        ]}
                        multiline
                        value={editNoteContent}
                        onChangeText={setEditNoteContent}
                      />

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Tags / Keywords:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editNoteTags}
                        onChangeText={setEditNoteTags}
                      />
                    </>
                  ) : null}

                  {/* Editing FILE */}
                  {decryptedData?.vaultType === 'FILE' ? (
                    <>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>File Display Name:</Text>
                      <TextInput
                        style={[styles.input, { color: colors.onSurface, borderColor: colors.outline }]}
                        value={editFileName}
                        onChangeText={setEditFileName}
                      />

                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>File Notes:</Text>
                      <TextInput
                        style={[
                          styles.input,
                          { color: colors.onSurface, borderColor: colors.outline, height: 80, textAlignVertical: 'top' },
                        ]}
                        multiline
                        value={editNotes}
                        onChangeText={setEditNotes}
                      />
                    </>
                  ) : null}

                  {/* Editing RAW fallback */}
                  {decryptedData?.vaultType === 'RAW' ? (
                    <>
                      <Text style={[styles.fieldLabel, { color: colors.outline }]}>Raw Content:</Text>
                      <TextInput
                        style={[
                          styles.input,
                          { color: colors.onSurface, borderColor: colors.outline, height: 120, textAlignVertical: 'top' },
                        ]}
                        multiline
                        value={editNotes}
                        onChangeText={setEditNotes}
                      />
                    </>
                  ) : null}

                  {/* Shared Folder & Access Scope in Edit Mode (suggestion.txt Step 7) */}
                  {!selectedItem?.isPersonalOnly && (
                    <View style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: colors.surfaceVariant }}>
                      <Text style={[styles.fieldLabel, { color: colors.onSurface, fontWeight: '700', marginBottom: 6 }]}>
                        📁 {lang === 'bn' ? 'ফোল্ডার পরিবর্তন করুন:' : 'Change Folder:'}
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
                        {[
                          { id: 'general', name: 'General', nameBn: 'সাধারণ', icon: '👨‍👩‍👧‍👦' },
                          { id: 'medical', name: 'Medical', nameBn: 'মেডিকেল', icon: '🏥' },
                          { id: 'property', name: 'Property', nameBn: 'সম্পত্তি', icon: '🏠' },
                          { id: 'school', name: 'School', nameBn: 'শিক্ষা', icon: '🎓' },
                          { id: 'financial', name: 'Financial', nameBn: 'আর্থিক', icon: '💼' },
                        ].map(f => (
                          <TouchableOpacity
                            key={f.id}
                            style={[
                              styles.templateTabBtn,
                              editFolderId === f.id
                                ? { backgroundColor: colors.primary }
                                : { backgroundColor: colors.surface },
                            ]}
                            onPress={() => setEditFolderId(f.id)}
                          >
                            <Text
                              style={[
                                styles.templateTabText,
                                { color: editFolderId === f.id ? colors.onPrimary : colors.onSurface },
                              ]}
                            >
                              {f.icon} {lang === 'bn' ? f.nameBn : f.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>

                      <Text style={[styles.fieldLabel, { color: colors.onSurface, fontWeight: '700', marginBottom: 6 }]}>
                        🛡️ {lang === 'bn' ? 'অ্যাক্সেস পারমিশন:' : 'Access Permission:'}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          style={[
                            styles.vaultDestBtn,
                            editAccessScope === 'ALL'
                              ? { backgroundColor: colors.primary }
                              : { backgroundColor: colors.surface, borderColor: colors.outline + '40', borderWidth: 1 },
                          ]}
                          onPress={() => setEditAccessScope('ALL')}
                        >
                          <Text style={[styles.vaultDestText, { color: editAccessScope === 'ALL' ? colors.onPrimary : colors.onSurface }]}>
                            👨‍👩‍👧‍👦 {lang === 'bn' ? 'সকল পরিবার সদস্য' : 'Whole Family'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.vaultDestBtn,
                            editAccessScope === 'PARENTS_ONLY'
                              ? { backgroundColor: '#F59E0B' }
                              : { backgroundColor: colors.surface, borderColor: colors.outline + '40', borderWidth: 1 },
                          ]}
                          onPress={() => setEditAccessScope('PARENTS_ONLY')}
                        >
                          <Text style={[styles.vaultDestText, { color: editAccessScope === 'PARENTS_ONLY' ? '#FFFFFF' : colors.onSurface }]}>
                            🔒 {lang === 'bn' ? 'শুধুমাত্র পিতা-মাতা' : 'Parents Only'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  <View style={styles.modalActionRow}>
                    <TouchableOpacity
                      style={styles.cancelBtn}
                      onPress={() => setIsEditing(false)}
                    >
                      <Text style={[styles.cancelBtnText, { color: colors.outline }]}>
                        {t.common.cancel}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.submitBtn, { backgroundColor: colors.primary }]}
                      onPress={handleSaveEdit}
                    >
                      <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>
                        💾 {lang === 'bn' ? 'সংরক্ষণ করুন' : 'Save Changes'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                /* Inspection Content View */
                <View style={{ gap: 10, marginTop: 6 }}>
                  {/* Specialized Template: LOGIN */}
                  {decryptedData?.vaultType === 'LOGIN' ? (
                    <View style={{ gap: 8 }}>
                      {decryptedData.url ? (
                        <TouchableOpacity
                          style={[styles.loginUrlBox, { backgroundColor: colors.surfaceVariant }]}
                          onPress={() => {
                            if (decryptedData.url) {
                              const target = decryptedData.url.startsWith('http') ? decryptedData.url : `https://${decryptedData.url}`;
                              Linking.openURL(target).catch(() => {});
                            }
                          }}
                        >
                          <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                            🌐 {decryptedData.url}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

                      {/* Username Row */}
                      <View style={[styles.detailRowBox, { backgroundColor: colors.surfaceVariant }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Username / Email</Text>
                          <Text style={[styles.detailFieldValue, { color: colors.onSurface }]} selectable>
                            {decryptedData.username || '(None)'}
                          </Text>
                        </View>
                        {decryptedData.username ? (
                          <TouchableOpacity
                            style={[styles.smallCopyBtn, { backgroundColor: colors.primary }]}
                            onPress={() => handleCopyText(decryptedData.username, 'Username')}
                          >
                            <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '700' }}>Copy</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      {/* Password Row */}
                      <View style={[styles.detailRowBox, { backgroundColor: colors.surfaceVariant }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Password</Text>
                          <Text
                            style={[
                              styles.detailFieldValue,
                              { color: colors.onSurface },
                              !isSecretRevealed ? styles.maskedText : null,
                            ]}
                            selectable={isSecretRevealed}
                          >
                            {isSecretRevealed
                              ? decryptedData.password
                              : '•'.repeat(Math.max(8, Math.min(24, decryptedData.password.length)))}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={[styles.smallEyeBtn, { backgroundColor: colors.surface }]}
                          onPress={() => setIsSecretRevealed(!isSecretRevealed)}
                        >
                          <Text style={{ fontSize: 13 }}>{isSecretRevealed ? '🙈' : '👁️'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallCopyBtn, { backgroundColor: colors.primary }]}
                          onPress={() => handleCopyText(decryptedData.password, 'Password')}
                        >
                          <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '700' }}>Copy</Text>
                        </TouchableOpacity>
                      </View>

                      {decryptedData.notes ? (
                        <View style={[styles.detailNotesBox, { backgroundColor: colors.surfaceVariant }]}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Notes & 2FA Codes</Text>
                          <Text style={{ color: colors.onSurface, fontSize: 13, marginTop: 2 }} selectable>
                            {decryptedData.notes}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Specialized Template: CARD */}
                  {decryptedData?.vaultType === 'CARD' ? (
                    <View style={{ gap: 10 }}>
                      {/* Virtual Card Graphic */}
                      <View style={[styles.virtualCardGraphic, { backgroundColor: '#0f172a' }]}>
                        <View style={styles.cardHeaderRow}>
                          <Text style={styles.cardChipIcon}>💳</Text>
                          <Text style={styles.cardBrandBadge}>{decryptedData.cardBrand || 'CARD'}</Text>
                        </View>

                        <Text style={styles.cardNumDisplay} selectable>
                          {isSecretRevealed
                            ? decryptedData.cardNumber
                            : decryptedData.cardNumber.replace(/\d{4}\s(?=\d)/g, '•••• ')}
                        </Text>

                        <View style={styles.cardFooterRow}>
                          <View>
                            <Text style={styles.cardSmallLabel}>CARDHOLDER</Text>
                            <Text style={styles.cardHolderDisplay}>{decryptedData.cardholder || 'VALUED MEMBER'}</Text>
                          </View>
                          <View>
                            <Text style={styles.cardSmallLabel}>EXPIRES</Text>
                            <Text style={styles.cardExpiryDisplay}>{decryptedData.expiry || 'MM/YY'}</Text>
                          </View>
                        </View>
                      </View>

                      {/* Card Details & Actions */}
                      <View style={styles.cardActionGrid}>
                        <TouchableOpacity
                          style={[styles.cardGridBtn, { backgroundColor: colors.surfaceVariant }]}
                          onPress={() => setIsSecretRevealed(!isSecretRevealed)}
                        >
                          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                            {isSecretRevealed ? '🙈 Hide' : '👁️ Reveal'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.cardGridBtn, { backgroundColor: colors.primary }]}
                          onPress={() => handleCopyText(decryptedData.cardNumber.replace(/\s+/g, ''), 'Card Number')}
                        >
                          <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 12 }}>
                            📋 Copy Number
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.cardGridBtn, { backgroundColor: colors.surfaceVariant }]}
                          onPress={() => handleCopyAllCardDetails(decryptedData)}
                        >
                          <Text style={{ color: colors.onSurface, fontWeight: '700', fontSize: 12 }}>
                            📋 Copy All
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {/* CVV & PIN Row */}
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={[styles.detailRowBox, { flex: 1, backgroundColor: colors.surfaceVariant }]}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>CVV / CVC</Text>
                            <Text style={[styles.detailFieldValue, { color: colors.onSurface }]} selectable>
                              {isSecretRevealed ? decryptedData.cvv : '•••'}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={[styles.smallCopyBtn, { backgroundColor: colors.primary }]}
                            onPress={() => handleCopyText(decryptedData.cvv, 'CVV')}
                          >
                            <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '700' }}>Copy</Text>
                          </TouchableOpacity>
                        </View>

                        {decryptedData.cardPin ? (
                          <View style={[styles.detailRowBox, { flex: 1, backgroundColor: colors.surfaceVariant }]}>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>ATM PIN</Text>
                              <Text style={[styles.detailFieldValue, { color: colors.onSurface }]} selectable>
                                {isSecretRevealed ? decryptedData.cardPin : '••••'}
                              </Text>
                            </View>
                            <TouchableOpacity
                              style={[styles.smallCopyBtn, { backgroundColor: colors.primary }]}
                              onPress={() => handleCopyText(decryptedData.cardPin || '', 'Card PIN')}
                            >
                              <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '700' }}>Copy</Text>
                            </TouchableOpacity>
                          </View>
                        ) : null}
                      </View>

                      {decryptedData.bankName ? (
                        <View style={[styles.detailNotesBox, { backgroundColor: colors.surfaceVariant }]}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Bank / Issuer</Text>
                          <Text style={{ color: colors.onSurface, fontSize: 13, marginTop: 2 }}>
                            {decryptedData.bankName}
                          </Text>
                        </View>
                      ) : null}

                      {decryptedData.notes ? (
                        <View style={[styles.detailNotesBox, { backgroundColor: colors.surfaceVariant }]}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Additional Notes</Text>
                          <Text style={{ color: colors.onSurface, fontSize: 13, marginTop: 2 }} selectable>
                            {decryptedData.notes}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Specialized Template: IDENTITY */}
                  {decryptedData?.vaultType === 'IDENTITY' ? (
                    <View style={{ gap: 8 }}>
                      <View style={[styles.detailRowBox, { backgroundColor: colors.surfaceVariant }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Full Legal Name</Text>
                          <Text style={[styles.detailFieldValue, { color: colors.onSurface }]} selectable>
                            {decryptedData.fullName || '(None)'}
                          </Text>
                        </View>
                      </View>

                      <View style={[styles.detailRowBox, { backgroundColor: colors.surfaceVariant }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>
                            {decryptedData.idType} Number
                          </Text>
                          <Text style={[styles.detailFieldValue, { color: colors.onSurface }]} selectable>
                            {decryptedData.idNumber}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={[styles.smallCopyBtn, { backgroundColor: colors.primary }]}
                          onPress={() => handleCopyText(decryptedData.idNumber, 'ID Number')}
                        >
                          <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '700' }}>Copy</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        {decryptedData.expiryDate ? (
                          <View style={[styles.detailRowBox, { flex: 1, backgroundColor: colors.surfaceVariant }]}>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Expires</Text>
                              <Text style={[styles.detailFieldValue, { color: colors.onSurface }]}>
                                {decryptedData.expiryDate}
                              </Text>
                              {(() => {
                                const badge = getExpiryBadge(decryptedData.expiryDate);
                                if (!badge) return null;
                                return (
                                  <Text
                                    style={{
                                      fontSize: 10,
                                      fontWeight: '700',
                                      marginTop: 2,
                                      color: badge.isExpired ? colors.error : badge.isSoon ? '#f59e0b' : '#10b981',
                                    }}
                                  >
                                    ● {badge.label}
                                  </Text>
                                );
                              })()}
                            </View>
                          </View>
                        ) : null}

                        {decryptedData.country ? (
                          <View style={[styles.detailRowBox, { flex: 1, backgroundColor: colors.surfaceVariant }]}>
                            <View>
                              <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Country</Text>
                              <Text style={[styles.detailFieldValue, { color: colors.onSurface }]}>
                                {decryptedData.country}
                              </Text>
                            </View>
                          </View>
                        ) : null}
                      </View>

                      {/* Photo / Scan Preview */}
                      {decryptedData.attachmentUri ? (
                        <View style={{ marginTop: 4 }}>
                          <Text style={[styles.fieldLabel, { color: colors.outline }]}>Document Scan / Photo:</Text>
                          <Image
                            source={{ uri: decryptedData.attachmentUri }}
                            style={styles.idScanPreviewImage}
                            resizeMode="contain"
                          />
                          <TouchableOpacity
                            style={[styles.actionChip, { backgroundColor: colors.primary, marginTop: 6 }]}
                            onPress={() =>
                              handleOpenFileOrShare(
                                decryptedData.attachmentUri || '',
                                decryptedData.attachmentName || 'id_document.jpg',
                                'image/*'
                              )
                            }
                          >
                            <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>
                              📤 {lang === 'bn' ? 'স্ক্যান ওপেন / শেয়ার করুন' : 'Open / Export Document Photo'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}

                      {decryptedData.notes ? (
                        <View style={[styles.detailNotesBox, { backgroundColor: colors.surfaceVariant }]}>
                          <Text style={[styles.detailFieldLabel, { color: colors.outline }]}>Notes</Text>
                          <Text style={{ color: colors.onSurface, fontSize: 13, marginTop: 2 }} selectable>
                            {decryptedData.notes}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Specialized Template: NOTE */}
                  {decryptedData?.vaultType === 'NOTE' ? (
                    <View style={{ gap: 8 }}>
                      <View
                        style={[
                          styles.decryptedPayloadBox,
                          { backgroundColor: colors.surfaceVariant, borderColor: colors.outline, borderWidth: 1 },
                        ]}
                      >
                        <Text style={[styles.decryptedText, { color: colors.onSurface }]} selectable>
                          {decryptedData.content}
                        </Text>
                      </View>
                      {decryptedData.tags ? (
                        <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                          🏷️ {decryptedData.tags}
                        </Text>
                      ) : null}
                      <TouchableOpacity
                        style={[styles.actionChip, { backgroundColor: colors.primary, alignSelf: 'flex-start' }]}
                        onPress={() => handleCopyText(decryptedData.content, 'Note Content')}
                      >
                        <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>
                          📋 {lang === 'bn' ? 'নোট কপি করুন' : 'Copy Note'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  {/* Specialized Template: FILE */}
                  {decryptedData?.vaultType === 'FILE' ? (
                    <View style={{ gap: 8 }}>
                      <View
                        style={[
                          styles.decryptedPayloadBox,
                          { backgroundColor: colors.surfaceVariant, borderColor: colors.outline, borderWidth: 1 },
                        ]}
                      >
                        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.onSurface }}>
                          📁 {decryptedData.fileName}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.outline, marginTop: 3 }}>
                          {((decryptedData.fileSize || 0) / 1024).toFixed(1)} KB • {decryptedData.mimeType}
                        </Text>
                        {decryptedData.notes ? (
                          <Text style={{ fontSize: 13, color: colors.onSurface, marginTop: 6 }} selectable>
                            📝 {decryptedData.notes}
                          </Text>
                        ) : null}
                      </View>

                      {decryptedData.mimeType?.startsWith('image/') && decryptedData.uri ? (
                        <Image
                          source={{ uri: decryptedData.uri }}
                          style={{ width: '100%', height: 220, borderRadius: 10, marginVertical: 4 }}
                          resizeMode="contain"
                        />
                      ) : null}

                      <TouchableOpacity
                        style={[styles.actionChip, { backgroundColor: colors.primary, marginTop: 4 }]}
                        onPress={() =>
                          handleOpenFileOrShare(decryptedData.uri, decryptedData.fileName, decryptedData.mimeType)
                        }
                      >
                        <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>
                          📤 {lang === 'bn' ? 'ফাইল ওপেন / শেয়ার করুন' : 'Open / Export Decrypted File'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  {/* Fallback / RAW Text View */}
                  {decryptedData?.vaultType === 'RAW' ? (
                    <View style={{ gap: 8 }}>
                      <View
                        style={[
                          styles.decryptedPayloadBox,
                          { backgroundColor: colors.surfaceVariant, borderColor: colors.outline, borderWidth: 1 },
                        ]}
                      >
                        <Text
                          style={[
                            styles.decryptedText,
                            { color: colors.onSurface },
                            !isSecretRevealed ? styles.maskedText : null,
                          ]}
                          selectable={isSecretRevealed}
                        >
                          {isSecretRevealed
                            ? decryptedData.content
                            : '•'.repeat(Math.max(8, Math.min(32, decryptedData.content.length)))}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          style={[styles.actionChip, { backgroundColor: colors.surfaceVariant }]}
                          onPress={() => setIsSecretRevealed(!isSecretRevealed)}
                        >
                          <Text style={[styles.actionChipText, { color: colors.onSurface }]}>
                            {isSecretRevealed ? '🙈 Hide' : '👁️ Reveal'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.actionChip, { backgroundColor: colors.primary }]}
                          onPress={() => handleCopyText(decryptedData.content, 'Decrypted Data')}
                        >
                          <Text style={[styles.actionChipText, { color: colors.onPrimary }]}>📋 Copy</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}

                  {/* Actions Footer */}
                  <View style={styles.modalActionRow}>
                    <TouchableOpacity
                      style={[styles.deleteItemBtn, { backgroundColor: colors.surfaceVariant }]}
                      onPress={() => selectedItem && handleDeleteItem(selectedItem.id)}
                    >
                      <Text style={[styles.deleteItemBtnText, { color: colors.error }]}>🗑️ Delete</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.actionChip, { backgroundColor: colors.surfaceVariant }]}
                      onPress={handleStartEdit}
                    >
                      <Text style={[styles.actionChipText, { color: colors.onSurface }]}>✏️ Edit</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.submitBtn, { backgroundColor: colors.primary }]}
                      onPress={() => setSelectedItem(null)}
                    >
                      <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>Close</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  beamToolBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  beamToolText: {
    fontSize: 12,
    fontWeight: '700',
  },
  beamBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  beamBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  beamModalCard: {
    width: '92%',
    maxWidth: 480,
    borderRadius: 20,
    padding: 18,
    elevation: 8,
  },
  beamSpeedBadge: {
    padding: 10,
    borderRadius: 10,
  },
  beamFileBox: {
    padding: 10,
    borderRadius: 10,
  },
  beamNoPeersBox: {
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginVertical: 8,
  },
  beamPeerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    marginBottom: 6,
  },
  folderChipBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  folderChipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  container: {
    flex: 1,
  },
  vaultTypeRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    elevation: 2,
  },
  vaultTypeBtn: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  vaultTypeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  lockedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  lockIconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  lockIcon: {
    fontSize: 48,
  },
  lockTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  lockSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  unlockBtn: {
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 12,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
    width: '85%',
  },
  unlockBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  orDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
    width: '85%',
  },
  orDividerLine: {
    flex: 1,
    height: 1,
  },
  orDividerText: {
    marginHorizontal: 10,
    fontSize: 11,
    fontWeight: '700',
  },
  pinInputRow: {
    width: '85%',
    flexDirection: 'row',
    gap: 8,
  },
  pinInput: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
    textAlign: 'center',
  },
  pinUnlockBtn: {
    borderRadius: 10,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
    height: 48,
  },
  pinUnlockBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  unlockedContainer: {
    flex: 1,
    padding: 14,
  },
  vaultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  vaultTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  vaultSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  generatorToolBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  generatorToolText: {
    fontWeight: '800',
    fontSize: 12,
  },
  addSecretBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 38,
    justifyContent: 'center',
  },
  addSecretBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  lockNowBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 38,
    justifyContent: 'center',
  },
  lockNowText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
    marginBottom: 8,
  },
  searchIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  filterScroll: {
    maxHeight: 44,
    marginBottom: 10,
  },
  filterScrollContent: {
    gap: 6,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    minHeight: 34,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 54,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyActionBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    minHeight: 48,
    justifyContent: 'center',
  },
  emptyActionText: {
    fontWeight: '700',
    fontSize: 13,
  },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderTopWidth: 3,
    marginBottom: 8,
    minHeight: 64,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  docIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  docIcon: {
    fontSize: 20,
  },
  docInfo: {
    flex: 1,
  },
  docTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  typeBadge: {
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  docMeta: {
    fontSize: 11,
  },
  cardActions: {
    alignItems: 'flex-end',
    gap: 6,
  },
  secureTag: {
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  delDocBtn: {
    padding: 6,
    minHeight: 32,
    minWidth: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  delDocText: {
    fontSize: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: Platform.OS === 'android' ? 'flex-start' : 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 24 : 48,
    paddingBottom: 24,
  },
  modalCard: {
    borderRadius: 16,
    maxHeight: Platform.OS === 'android' ? '92%' : '88%',
    width: '100%',
    overflow: 'hidden',
  },
  generatorModalCard: {
    borderRadius: 16,
    padding: 20,
    width: '100%',
    alignSelf: 'center',
    marginTop: 'auto',
    marginBottom: 'auto',
  },
  modalScrollContent: {
    padding: 18,
    paddingBottom: 140,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
  },
  templateTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 36,
    justifyContent: 'center',
  },
  templateTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  vaultDestRow: {
    flexDirection: 'row',
    borderRadius: 8,
    padding: 3,
    marginBottom: 12,
  },
  vaultDestBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaultDestText: {
    fontSize: 12,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    minHeight: 44,
  },
  pwdInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyeBtn: {
    padding: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    minHeight: 32,
    justifyContent: 'center',
  },
  catChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  attachmentBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 18,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  submitBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  submitBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  vaultBadgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  viewerMetaBox: {
    padding: 8,
    borderRadius: 8,
    gap: 2,
    marginVertical: 8,
  },
  viewerMetaText: {
    fontSize: 11,
  },
  loginUrlBox: {
    padding: 10,
    borderRadius: 8,
    marginBottom: 4,
  },
  detailRowBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    gap: 8,
  },
  detailFieldLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  detailFieldValue: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  smallCopyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    minHeight: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallEyeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    minHeight: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  detailNotesBox: {
    padding: 10,
    borderRadius: 8,
  },
  virtualCardGraphic: {
    borderRadius: 14,
    padding: 16,
    height: 180,
    justifyContent: 'space-between',
    elevation: 4,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardChipIcon: {
    fontSize: 28,
  },
  cardBrandBadge: {
    color: '#38bdf8',
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 1,
  },
  cardNumDisplay: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 2,
    textAlign: 'center',
    fontFamily: 'monospace',
  },
  cardFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  cardSmallLabel: {
    color: '#94a3b8',
    fontSize: 9,
    fontWeight: '700',
  },
  cardHolderDisplay: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  cardExpiryDisplay: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  cardActionGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  cardGridBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  idScanPreviewImage: {
    width: '100%',
    height: 180,
    borderRadius: 8,
    backgroundColor: '#000',
    marginTop: 4,
  },
  decryptedPayloadBox: {
    padding: 12,
    borderRadius: 10,
    minHeight: 60,
  },
  decryptedText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'monospace',
  },
  maskedText: {
    letterSpacing: 2,
  },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deleteItemBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    marginRight: 'auto',
    minHeight: 44,
    justifyContent: 'center',
  },
  deleteItemBtnText: {
    fontWeight: '700',
    fontSize: 12,
  },
  pwdDisplayBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    marginVertical: 10,
  },
  pwdDisplayText: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 1,
    flex: 1,
  },
  diceBtn: {
    padding: 6,
    marginLeft: 8,
  },
  strengthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  strengthLabel: {
    fontSize: 12,
  },
  strengthBarContainer: {
    flexDirection: 'row',
    gap: 4,
    width: 100,
  },
  strengthSegment: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  genOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  genOptionLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  stepperBtn: {
    width: 34,
    height: 34,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genTogglesRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  genToggleChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genToggleChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
