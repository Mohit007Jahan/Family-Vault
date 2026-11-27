import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  NativeModules,
  Image,
  Share,
  ScrollView,
  SafeAreaView,
  Keyboard,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { Message } from '@familyvault/domain';
import { MessageType, CallType, MessageDeliveryStatus } from '@familyvault/shared-types';

const getWaveHeights = (id: string) => {
  const baseHeights = [8, 14, 22, 12, 18, 26, 16, 24, 28, 14, 20, 24, 18, 26, 12, 20, 16, 22, 10, 6];
  let seed = 0;
  for (let i = 0; i < (id || '').length; i++) {
    seed = (seed + id.charCodeAt(i) * (i + 1)) % 17;
  }
  return baseHeights.map((h, i) => Math.max(5, Math.min(28, h + ((seed + i * 3) % 9) - 4)));
};

export const ChatScreen: React.FC = () => {
  const { services, t, colors, lang, motif } = useApp();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [activeConvId, setActiveConvId] = useState<string>('family-main-chat');
  const [showStarredOnly, setShowStarredOnly] = useState<boolean>(false);
  const [pinnedIndex, setPinnedIndex] = useState<number>(0);
  const flatListRef = useRef<FlatList<any>>(null);
  const [mediaFilter, setMediaFilter] = useState<'ALL' | 'PHOTOS' | 'DOCS' | 'POLLS'>('ALL');
  const [replyingToMessage, setReplyingToMessage] = useState<Message | null>(null);
  const [familyMembersMap, setFamilyMembersMap] = useState<Record<string, string>>({});
  const [allFamilyMembersList, setAllFamilyMembersList] = useState<{ id: string; name: string }[]>([]);
  const [selectedSenderId, setSelectedSenderId] = useState<string | null>(null);
  const [isSenderFilterModalVisible, setIsSenderFilterModalVisible] = useState(false);
  const [isDateJumpModalVisible, setIsDateJumpModalVisible] = useState(false);

  // Wi-Fi Direct High-Speed File Beam state (Point-to-Point Local Send)
  const [isBeamModalVisible, setIsBeamModalVisible] = useState(false);
  const [beamTargetPeer, setBeamTargetPeer] = useState<any>(null);
  const [beamSelectedFile, setBeamSelectedFile] = useState<{
    fileName: string;
    uri: string;
    fileSize: number;
    mimeType?: string;
  } | null>(null);
  const [isBeaming, setIsBeaming] = useState(false);
  const [beamProgress, setBeamProgress] = useState<{
    percentage: number;
    speedMbps: number;
    bytesTransferred: number;
    totalBytes: number;
  } | null>(null);

  const nearbyBeamPeers = useMemo(() => {
    try {
      if (services.transport && typeof (services.transport as any).getDiscoveredPeers === 'function') {
        const peers = (services.transport as any).getDiscoveredPeers();
        if (Array.isArray(peers)) {
          return peers.filter((p: any) => p && p.ip && p.ip !== '127.0.0.1');
        }
      }
    } catch {}
    return [];
  }, [services.transport, isBeamModalVisible]);

  useEffect(() => {
    if (services.auth.isDuressMode()) {
      const selfName = lang === 'bn' ? 'আপনি' : 'You';
      const homeName = lang === 'bn' ? 'বাসা' : 'Home';
      setFamilyMembersMap({
        'decoy-self': selfName,
        'decoy-partner': homeName,
      });
      setAllFamilyMembersList([
        { id: 'decoy-self', name: selfName },
        { id: 'decoy-partner', name: homeName },
      ]);
      return;
    }
    services.userRepo.getAllFamilyMembers().then(members => {
      const map: Record<string, string> = {};
      const list: { id: string; name: string }[] = [];
      for (const m of members) {
        const name = m.familyNickname || m.fullName;
        map[m.id] = name;
        list.push({ id: m.id, name });
      }
      setFamilyMembersMap(map);
      setAllFamilyMembersList(list);
    }).catch(() => {});
  }, [lang, services.auth]);

  const getSenderName = (userId?: string) => {
    if (!userId) return lang === 'bn' ? 'সদস্য' : 'Member';
    if (userId === currentUserId || userId === 'decoy-self') return lang === 'bn' ? 'আপনি' : 'You';
    return familyMembersMap[userId] || (lang === 'bn' ? 'পরিবারের সদস্য' : 'Family Member');
  };

  const handleInitiateReply = (msg: Message) => {
    setReplyingToMessage(msg);
  };

  const handleJumpToMessage = (messageId: string) => {
    const idx = displayedMessages.findIndex(m => m.id === messageId);
    if (idx >= 0 && flatListRef.current) {
      try {
        flatListRef.current.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
      } catch {
        flatListRef.current.scrollToOffset({ offset: idx * 90, animated: true });
      }
    } else {
      Alert.alert(
        lang === 'bn' ? 'বার্তা পাওয়া যায়নি' : 'Message Not Found',
        lang === 'bn' ? 'মূল বার্তাটি বর্তমান স্ক্রিন বা ফিল্টারে নেই।' : 'Original message is not in current view or filter.'
      );
    }
  };

  const messageDates = useMemo(() => {
    const map = new Map<string, { dateStr: string; label: string; count: number; firstMsgId: string; timestamp: number }>();
    const todayStr = new Date().toDateString();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toDateString();

    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (!m || m.isDeletedLocally) continue;
      const d = new Date(m.createdAt);
      const ds = d.toDateString();
      let label = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      if (ds === todayStr) label = lang === 'bn' ? 'আজ (Today)' : 'Today';
      else if (ds === yesterdayStr) label = lang === 'bn' ? 'গতকাল (Yesterday)' : 'Yesterday';

      if (!map.has(ds)) {
        map.set(ds, { dateStr: ds, label, count: 1, firstMsgId: m.id, timestamp: m.createdAt });
      } else {
        const entry = map.get(ds)!;
        entry.count += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [messages, lang]);

  const handleJumpToDate = (targetMsgId: string) => {
    setIsDateJumpModalVisible(false);
    const idx = displayedMessages.findIndex(m => m.id === targetMsgId);
    if (idx >= 0 && flatListRef.current) {
      try {
        flatListRef.current.scrollToIndex({ index: idx, animated: true, viewPosition: 0.2 });
      } catch {
        flatListRef.current.scrollToOffset({ offset: idx * 90, animated: true });
      }
    } else {
      Alert.alert(
        lang === 'bn' ? 'তারিখ জাম্প' : 'Date Jump',
        lang === 'bn'
          ? 'এই তারিখের বার্তাগুলো বর্তমান ফিল্টারে লুকানো রয়েছে।'
          : 'Messages from this date are hidden by the current active filter.'
      );
    }
  };

  const mediaCounts = useMemo(() => {
    let photos = 0;
    let docs = 0;
    let polls = 0;
    for (const m of messages) {
      if (m.isDeletedLocally) continue;
      if (m.type === MessageType.IMAGE || m.type === MessageType.VIDEO) photos++;
      else if (m.type === MessageType.DOCUMENT) docs++;
      else if (m.type === MessageType.POLL && m.poll) polls++;
    }
    return { all: messages.length, photos, docs, polls };
  }, [messages]);

  const displayedMessages = useMemo(() => {
    let result = messages;
    if (mediaFilter === 'PHOTOS') {
      result = result.filter(
        m =>
          (m.type === MessageType.IMAGE || m.type === MessageType.VIDEO) &&
          !m.isDeletedLocally &&
          m.attachments &&
          m.attachments.length > 0
      );
    } else if (mediaFilter === 'DOCS') {
      result = result.filter(
        m =>
          m.type === MessageType.DOCUMENT &&
          !m.isDeletedLocally &&
          m.attachments &&
          m.attachments.length > 0
      );
    } else if (mediaFilter === 'POLLS') {
      result = result.filter(m => m.type === MessageType.POLL && m.poll);
    }

    if (selectedSenderId) {
      result = result.filter(m => m.senderUserId === selectedSenderId);
    }

    return result;
  }, [messages, mediaFilter, selectedSenderId]);

  // Fullscreen Media Viewer Modal state
  const [previewMedia, setPreviewMedia] = useState<{
    uri: string;
    name: string;
    type: 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  } | null>(null);

  const handleOpenMedia = async (
    uri?: string,
    name?: string,
    type: 'IMAGE' | 'VIDEO' | 'DOCUMENT' = 'IMAGE',
    base64?: string
  ) => {
    let effectiveUri = uri;
    if (base64 && (!effectiveUri || !(await NativeModules.NativeStorageModule?.fileExists?.(effectiveUri)))) {
      try {
        const mime = type === 'VIDEO' ? 'video/mp4' : type === 'IMAGE' ? 'image/jpeg' : 'application/octet-stream';
        const saved = await NativeModules.NativeStorageModule?.saveFileBase64?.(name || `media_${Date.now()}`, base64, mime);
        if (saved) effectiveUri = saved;
      } catch {}
    }

    if (!effectiveUri) {
      Alert.alert(
        lang === 'bn' ? 'ফাইল পাওয়া যায়নি' : 'Media Not Found',
        lang === 'bn'
          ? 'মিডিয়া ফাইল এখনও ডিভাইসে ডাউনলোড হচ্ছে বা পাওয়া যায়নি।'
          : 'Media file is not yet available or stored on this device.'
      );
      return;
    }

    if (type === 'VIDEO') {
      if (NativeModules.NativeStorageModule?.playVideoInApp) {
        NativeModules.NativeStorageModule.playVideoInApp(effectiveUri, name).catch(() => {
          setPreviewMedia({ uri: effectiveUri!, name: name || 'Family Video', type });
        });
        return;
      }
    }

    if (type === 'DOCUMENT') {
      if (NativeModules.NativeStorageModule?.viewDocumentInApp) {
        try {
          await NativeModules.NativeStorageModule.viewDocumentInApp(effectiveUri, name);
          return;
        } catch {}
      }
      if (NativeModules.NativeStorageModule?.openFile) {
        try {
          await NativeModules.NativeStorageModule.openFile(effectiveUri, null);
          return;
        } catch (openErr: any) {
          Alert.alert(
            lang === 'bn' ? 'ফাইল ওপেন ত্রুটি' : 'Cannot Open Document',
            lang === 'bn'
              ? 'এই ফাইলটি ডিভাইসে খুঁজে পাওয়া যায়নি।'
              : (openErr?.message || 'File not found on device.')
          );
          return;
        }
      }
    }

    setPreviewMedia({ uri: effectiveUri, name: name || 'Media', type });
  };

  const handleDownloadFile = async (att?: { fileName?: string; encryptedUri?: string; dataBase64?: string; mimeType?: string; thumbnailBase64?: string }) => {
    if (!att) return;
    const fileName = att.fileName || `file_${Date.now()}`;
    const uriOrB64 = att.encryptedUri || att.dataBase64 || att.thumbnailBase64;
    if (!uriOrB64) {
      Alert.alert(
        lang === 'bn' ? 'ফাইল পাওয়া যায়নি' : 'File Unavailable',
        lang === 'bn' ? 'ফাইলটি ডাউনলোড করার জন্য পর্যাপ্ত ডেটা নেই।' : 'File content is not yet available to download.'
      );
      return;
    }
    try {
      if (NativeModules.NativeStorageModule?.saveFileToDownloads) {
        const res = await NativeModules.NativeStorageModule.saveFileToDownloads(
          fileName,
          uriOrB64,
          att.mimeType || 'application/octet-stream'
        );
        if (res?.success) {
          Alert.alert(
            lang === 'bn' ? 'ডাউনলোড সম্পন্ন হয়েছে' : 'Download Complete',
            lang === 'bn'
              ? `ফাইলটি সফলভাবে সেভ হয়েছে:\nDownloads/FamilyVault/${fileName}`
              : `File saved successfully to:\nDownloads/FamilyVault/${fileName}`
          );
        }
      } else {
        Alert.alert('Download Error', 'Native download module is not available');
      }
    } catch (err: any) {
      Alert.alert(
        lang === 'bn' ? 'ডাউনলোড ব্যর্থ' : 'Download Failed',
        err?.message || 'Could not save file to device storage'
      );
    }
  };

  // Poll creation modal
  const [isPollModalVisible, setIsPollModalVisible] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [pollDurationMinutes, setPollDurationMinutes] = useState<number | null>(null);

  // In-App File Explorer Modal state (zero external app resolver sheets)
  const [isFilePickerModalVisible, setIsFilePickerModalVisible] = useState(false);
  const [inAppFiles, setInAppFiles] = useState<{ name: string; uri: string; size: number; lastModified: number; mimeType: string }[]>([]);
  const [fileFilterQuery, setFileFilterQuery] = useState('');
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileIcon = (name: string): string => {
    const ext = name.split('.').pop()?.toLowerCase() || '';
    if (['doc', 'docx'].includes(ext)) return '📝';
    if (['xls', 'xlsx', 'csv'].includes(ext)) return '📊';
    if (['ppt', 'pptx'].includes(ext)) return '📑';
    if (ext === 'pdf') return '📕';
    if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return '🖼️';
    if (['mp4', 'mkv', 'webm', '3gp', 'mov'].includes(ext)) return '🎬';
    if (['mp3', 'm4a', 'wav', 'aac', 'ogg'].includes(ext)) return '🎵';
    if (['zip', 'rar', 'tar', 'gz', '7z'].includes(ext)) return '📦';
    if (['txt', 'log', 'md', 'json'].includes(ext)) return '📄';
    if (ext === 'apk') return '🤖';
    return '📄';
  };

  const openInAppFilePicker = async () => {
    setIsFilePickerModalVisible(true);
    setIsLoadingFiles(true);
    setFileFilterQuery('');
    try {
      if (NativeModules.NativeStorageModule?.listStorageFiles) {
        const files = await NativeModules.NativeStorageModule.listStorageFiles(null);
        setInAppFiles(files || []);
      }
    } catch {
      setInAppFiles([]);
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleSelectInAppFile = async (file: { name: string; uri: string; size: number; mimeType: string }) => {
    setIsFilePickerModalVisible(false);
    try {
      const docId = `doc-${Date.now()}`;
      await services.chat.sendMediaMessage(
        activeConvId,
        MessageType.DOCUMENT,
        `📄 ${file.name || 'Family Document'}`,
        [
          {
            id: docId,
            mimeType: file.mimeType || 'application/octet-stream',
            fileName: file.name,
            sizeBytes: file.size || 1024,
            contentHash: `sha256-doc-${Date.now()}`,
            encryptedUri: file.uri,
          },
        ]
      );

      try {
        const peers = services.transport?.getDiscoveredPeers?.() || [];
        for (const p of peers) {
          const targetHost = (p as any).ip || (p as any).addressHint?.split(':')[0];
          if (targetHost && /^\d+\.\d+\.\d+\.\d+$/.test(targetHost)) {
            services.transport.sendFileStream?.(targetHost, file.uri, docId).catch(() => {});
          }
        }
      } catch {}

      await loadMessages(activeConvId);
    } catch (e: any) {
      Alert.alert(lang === 'bn' ? 'ফাইল পাঠাতে ত্রুটি' : 'Send File Error', e.message || 'Could not send file');
    }
  };

  // Member / Contact selector for Private Direct messaging
  const [isMemberSelectorVisible, setIsMemberSelectorVisible] = useState(false);
  const [selectedPeer, setSelectedPeer] = useState<{ id: string; name: string; isOnline: boolean } | null>(null);
  const [contactList, setContactList] = useState<{ id: string; name: string; nickname?: string; isOnline: boolean }[]>([]);

  const loadContacts = async () => {
    try {
      const members = await services.userRepo.getAllFamilyMembers();
      const peers = services.transport?.getDiscoveredPeers?.() || [];
      const list: { id: string; name: string; nickname?: string; isOnline: boolean }[] = [];

      for (const m of members) {
        if (m.id !== currentUserId) {
          list.push({
            id: m.id,
            name: m.fullName,
            nickname: m.familyNickname,
            isOnline: peers.some(
              (p: any) =>
                p.userId === m.id ||
                p.peerId === m.id ||
                (p as any).deviceId === m.id
            ),
          });
        }
      }
      for (const p of peers) {
        const pUserId = (p as any).userId;
        const pDevId = (p as any).deviceId || p.peerId;
        const pName =
          (p as any).userName ||
          (p as any).deviceName ||
          (p.peerId ? `Device ${p.peerId.slice(0, 8)}` : 'LAN Peer');
        const pNick = (p as any).userNickname;

        if (pUserId && pUserId !== currentUserId) {
          if (!list.some(item => item.id === pUserId)) {
            list.push({
              id: pUserId,
              name: pName,
              nickname: pNick,
              isOnline: true,
            });
          }
        } else if (!pUserId && pDevId && pDevId !== currentUserId) {
          if (!list.some(item => item.id === pDevId || item.id === p.peerId)) {
            list.push({
              id: pDevId,
              name: pName,
              isOnline: true,
            });
          }
        }
      }
      setContactList(list);
    } catch (e) {
      console.warn('[ChatScreen] Error loading contacts:', e);
    }
  };

  useEffect(() => {
    loadContacts();
    let unsubPeer: (() => void) | undefined;
    let peerTimer: any = null;
    if (typeof services.transport?.onPeerDiscovered === 'function') {
      unsubPeer = services.transport.onPeerDiscovered(() => {
        if (!peerTimer) {
          peerTimer = setTimeout(() => {
            peerTimer = null;
            loadContacts();
          }, 10000);
        }
      });
    }
    return () => {
      if (peerTimer) clearTimeout(peerTimer);
      if (typeof unsubPeer === 'function') unsubPeer();
    };
  }, [services, currentUserId]);

  // Voice recording and playback state (FV.txt Section 41)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceRecordDuration, setVoiceRecordDuration] = useState(0);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [playbackElapsed, setPlaybackElapsed] = useState<number>(0);

  useEffect(() => {
    let timer: any = null;
    if (playingAudioId) {
      setPlaybackElapsed(0);
      timer = setInterval(() => {
        setPlaybackElapsed(prev => prev + 1);
      }, 1000);
    } else {
      setPlaybackElapsed(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [playingAudioId]);

  useEffect(() => {
    if (playingAudioId) {
      const playingMsg = messages.find(m => m.id === playingAudioId);
      const dur = playingMsg?.attachments?.[0]?.durationSeconds || 7;
      if (playbackElapsed >= dur) {
        setPlayingAudioId(null);
        setPlaybackElapsed(0);
      }
    }
  }, [playingAudioId, playbackElapsed, messages]);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [showAttachmentsBar, setShowAttachmentsBar] = useState(false);

  useEffect(() => {
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setIsInputFocused(false);
      setShowAttachmentsBar(false);
    });
    return () => hideSub.remove();
  }, []);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isRecordingVoice) {
      interval = setInterval(() => {
        setVoiceRecordDuration(prev => prev + 1);
      }, 1000);
    } else {
      setVoiceRecordDuration(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecordingVoice]);

  const loadMessages = async (convId = activeConvId) => {
    try {
      if (services.auth.isDuressMode()) {
        const now = Date.now();
        const decoyMsgs: Message[] = [
          new Message({
            id: 'decoy-msg-4',
            conversationId: 'decoy-main',
            senderUserId: 'decoy-self',
            senderDeviceId: 'decoy-device-self',
            content: lang === 'bn' ? 'বিদ্যুৎ বিল অনলাইনে পরিশোধ করেছি। বাজার শেষ করে ফিরছি।' : 'Electric bill was paid online. On my way back from grocery store!',
            type: MessageType.TEXT,
            deliveryStatus: MessageDeliveryStatus.READ,
            reactions: [],
            isStarred: false,
            isPinned: false,
            isDeletedLocally: false,
            deleteForEveryoneRequested: false,
            createdAt: now - 1000 * 60 * 8,
            updatedAt: now - 1000 * 60 * 8,
          }),
          new Message({
            id: 'decoy-msg-3',
            conversationId: 'decoy-main',
            senderUserId: 'decoy-partner',
            senderDeviceId: 'decoy-device-partner',
            content: lang === 'bn' ? 'কফি আছে, শুধু ডিশ সোপ লাগবে। রাতের খাবার পৌনে আটটায় রেডি থাকবে।' : 'Coffee is stocked, just get dish soap. Dinner will be ready at 7:45 PM.',
            type: MessageType.TEXT,
            deliveryStatus: MessageDeliveryStatus.READ,
            reactions: [],
            isStarred: false,
            isPinned: false,
            isDeletedLocally: false,
            deleteForEveryoneRequested: false,
            createdAt: now - 1000 * 60 * 18,
            updatedAt: now - 1000 * 60 * 18,
          }),
          new Message({
            id: 'decoy-msg-2',
            conversationId: 'decoy-main',
            senderUserId: 'decoy-self',
            senderDeviceId: 'decoy-device-self',
            content: lang === 'bn' ? 'আমি সুপারমার্কেটে আছি। কফি বা ডিশ সোপ কি লাগবে?' : 'I am at the supermarket right now. Do we need ground coffee or dish soap?',
            type: MessageType.TEXT,
            deliveryStatus: MessageDeliveryStatus.READ,
            reactions: [],
            isStarred: false,
            isPinned: false,
            isDeletedLocally: false,
            deleteForEveryoneRequested: false,
            createdAt: now - 1000 * 60 * 25,
            updatedAt: now - 1000 * 60 * 25,
          }),
          new Message({
            id: 'decoy-msg-1',
            conversationId: 'decoy-main',
            senderUserId: 'decoy-partner',
            senderDeviceId: 'decoy-device-partner',
            content: lang === 'bn' ? 'আসার পথে ডিম, আটার রুটি ও ২ লিটার দুধ নিয়ে এসো।' : 'Please remember to pick up eggs, whole wheat bread, and milk on your way back!',
            type: MessageType.TEXT,
            deliveryStatus: MessageDeliveryStatus.READ,
            reactions: [],
            isStarred: false,
            isPinned: false,
            isDeletedLocally: false,
            deleteForEveryoneRequested: false,
            createdAt: now - 1000 * 60 * 35,
            updatedAt: now - 1000 * 60 * 35,
          }),
        ];
        setMessages(decoyMsgs);
        return;
      }
      let msgs: Message[] = [];
      if (searchQuery.trim()) {
        msgs = await services.chat.searchMessages(searchQuery, convId);
      } else {
        msgs = await services.chat.getMessages(convId);
      }
      if (showStarredOnly) {
        msgs = msgs.filter(m => m.isStarred);
      }
      setMessages(msgs);
    } catch (e: any) {
      console.warn('Error loading messages:', e.message);
    }
  };

  const loadMessagesRef = useRef(loadMessages);
  loadMessagesRef.current = loadMessages;

  // 1. Initial setup and live message listeners (only re-runs when activeConvId changes)
  useEffect(() => {
    let isMounted = true;
    const init = async () => {
      try {
        await services.auth.ensureEnrolled();
        const user = await services.userRepo.getCurrentUser();
        if (user && isMounted) {
          setCurrentUserId(user.id);
        }
        await services.chat.getOrCreateDefaultConversation();
        if (isMounted) {
          await loadMessagesRef.current(activeConvId);
        }
        // Automatically flush outbox of any unsent / unacknowledged messages
        services.chat.flushOutbox?.().catch(() => {});
      } catch (err: any) {
        console.warn('Init chat error:', err.message);
      }
    };
    init();

    let msgUpdateTimer: any = null;
    const unsubscribeChanged = services.chat.onMessagesChanged((changedConvId: string) => {
      if (changedConvId === activeConvId) {
        if (!msgUpdateTimer) {
          msgUpdateTimer = setTimeout(() => {
            msgUpdateTimer = null;
            loadMessagesRef.current(activeConvId);
          }, 300);
        }
      }
    });

    // Instant 0ms render for inbound incoming messages without database re-query lag!
    const unsubscribeNew = typeof services.chat.onNewMessage === 'function'
      ? services.chat.onNewMessage((newMsg: Message) => {
          if (newMsg && newMsg.conversationId === activeConvId) {
            setMessages(prev => (prev.some(m => m.id === newMsg.id) ? prev : [newMsg, ...prev]));
          }
        })
      : undefined;

    const unsubFile = typeof (services.transport as any)?.onFileReceived === 'function'
      ? (services.transport as any).onFileReceived(() => {
          if (!msgUpdateTimer) {
            msgUpdateTimer = setTimeout(() => {
              msgUpdateTimer = null;
              loadMessagesRef.current(activeConvId);
            }, 300);
          }
        })
      : undefined;

    return () => {
      isMounted = false;
      if (msgUpdateTimer) clearTimeout(msgUpdateTimer);
      unsubscribeChanged();
      unsubscribeNew?.();
      unsubFile?.();
    };
  }, [activeConvId]);

  // 2. Filter / search query updates (re-fetches messages without re-initializing or re-subscribing)
  useEffect(() => {
    loadMessages(activeConvId);
  }, [searchQuery, showStarredOnly, activeConvId]);

  const handleSend = async () => {
    if (!inputText.trim()) return;
    const text = inputText.trim();
    setInputText('');

    if (services.auth.isDuressMode()) {
      const decoySendMsg: any = {
        id: `decoy-${Date.now()}`,
        conversationId: 'decoy-main',
        senderUserId: 'decoy-self',
        authorUserId: 'decoy-self',
        type: MessageType.TEXT,
        content: text,
        reactions: [],
        deliveryStatus: MessageDeliveryStatus.READ,
        isStarred: false,
        isPinned: false,
        isDeletedLocally: false,
        deleteForEveryoneRequested: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setMessages(prev => [decoySendMsg, ...prev]);
      setReplyingToMessage(null);
      return;
    }

    const replyContext = replyingToMessage ? {
      messageId: replyingToMessage.id,
      authorName: getSenderName(replyingToMessage.senderUserId),
      snippet: replyingToMessage.type === MessageType.POLL
        ? (replyingToMessage.poll?.question || '📊 Poll')
        : (replyingToMessage.content || (replyingToMessage.attachments?.[0]?.fileName || 'Attachment')),
    } : undefined;
    setReplyingToMessage(null);

    // 0ms instant optimistic UI render for zero-lag messaging
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: any = {
      id: tempId,
      conversationId: activeConvId,
      senderUserId: currentUserId || 'me',
      senderDeviceId: 'local-device',
      type: MessageType.TEXT,
      content: text,
      replyToMessageId: replyContext?.messageId,
      replyToAuthorName: replyContext?.authorName,
      replyToSnippet: replyContext?.snippet,
      reactions: [],
      deliveryStatus: MessageDeliveryStatus.SENT,
      isStarred: false,
      isPinned: false,
      isDeletedLocally: false,
      deleteForEveryoneRequested: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setMessages(prev => [optimisticMsg, ...prev.filter(m => m.id !== tempId)]);

    try {
      const realMsg = await services.chat.sendTextMessage(activeConvId, text, replyContext);
      if (realMsg) {
        setMessages(prev => prev.map(m => (m.id === tempId ? realMsg : m)));
      }
    } catch (err: any) {
      Alert.alert(lang === 'bn' ? 'বার্তা পাঠাতে ত্রুটি' : 'Failed to Send', err.message || 'Unknown error');
      await loadMessages(activeConvId);
    }
  };

  const handleToggleVoiceNote = async () => {
    if (!isRecordingVoice) {
      try {
        if (NativeModules.NativeStorageModule?.startVoiceRecording) {
          await NativeModules.NativeStorageModule.startVoiceRecording();
          setIsRecordingVoice(true);
        } else {
          Alert.alert('Voice Note', 'Voice recording not supported on this platform');
        }
      } catch (err: any) {
        Alert.alert('Recording Failed', err.message || 'Could not access microphone');
      }
    } else {
      try {
        if (NativeModules.NativeStorageModule?.stopVoiceRecording) {
          const res = await NativeModules.NativeStorageModule.stopVoiceRecording();
          setIsRecordingVoice(false);
          if (res?.uri) {
            const durSec = Math.max(1, Math.round((res.durationMs || 1000) / 1000));
            const formattedDur = `${Math.floor(durSec / 60)}:${(durSec % 60).toString().padStart(2, '0')}`;
            const vnId = `vn-${Date.now()}`;
            await services.chat.sendMediaMessage(
              activeConvId,
              MessageType.AUDIO_VOICE_NOTE,
              `🎤 Voice Note (${formattedDur})`,
              [
                {
                  id: vnId,
                  mimeType: res.mimeType || 'audio/mp4',
                  fileName: res.fileName || 'voice_note.m4a',
                  sizeBytes: res.fileSize || 42000,
                  contentHash: `sha256-vn-${Date.now()}`,
                  encryptedUri: res.uri,
                  dataBase64: res.base64 || undefined,
                  durationSeconds: durSec,
                },
              ]
            );

            // Stream audio file to peers directly over TCP file stream
            try {
              const peers = services.transport?.getDiscoveredPeers?.() || [];
              for (const p of peers) {
                const targetHost = (p as any).ip || (p as any).addressHint?.split(':')[0] || p.peerId;
                if (targetHost) {
                  services.transport.sendFileStream?.(targetHost, res.uri, vnId).catch(() => {});
                }
              }
            } catch {}

            await loadMessages(activeConvId);
          }
        }
      } catch (err: any) {
        setIsRecordingVoice(false);
        Alert.alert('Voice Note Error', err.message || 'Failed to save recording');
      }
    }
  };

  const handlePlayVoiceNote = async (
    messageId: string,
    uri?: string,
    base64?: string,
    fileName?: string
  ) => {
    try {
      if (playingAudioId === messageId) {
        if (NativeModules.NativeStorageModule?.stopAudio) {
          await NativeModules.NativeStorageModule.stopAudio();
        }
        setPlayingAudioId(null);
        return;
      }

      let playableUri = uri;
      if (base64 && (!playableUri || !(await NativeModules.NativeStorageModule?.fileExists?.(playableUri)))) {
        try {
          const saved = await NativeModules.NativeStorageModule?.saveFileBase64?.(
            fileName || `vn_${messageId}.m4a`,
            base64,
            'audio/mp4'
          );
          if (saved) playableUri = saved;
        } catch {}
      }

      if (NativeModules.NativeStorageModule?.playAudio && playableUri) {
        await NativeModules.NativeStorageModule.playAudio(playableUri);
        setPlayingAudioId(messageId);
      } else {
        Alert.alert('Voice Note', 'Audio file not found or not available locally');
      }
    } catch (err: any) {
      setPlayingAudioId(null);
      if (err?.code === 'FILE_NOT_FOUND' || err?.message?.includes('not available') || err?.message?.includes('ENOENT') || err?.message?.includes('No such file')) {
        Alert.alert(
          lang === 'bn' ? 'ভয়েস নোট অনুপলব্ধ' : 'Voice Note Transferring',
          lang === 'bn'
            ? 'এই ভয়েস নোট ফাইলটি এখনও ডিভাইসে সম্পূর্ণ ডাউনলোড বা সিঙ্ক হয়নি।'
            : 'This voice note is still transferring or being saved locally.'
        );
      } else {
        Alert.alert(lang === 'bn' ? 'প্লেব্যাক ত্রুটি' : 'Playback Error', err.message || 'Could not play voice note');
      }
    }
  };

  const handleSendPhoto = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickImage) {
        const res = await NativeModules.NativeStorageModule.pickImage();
        if (res?.uri) {
          const picId = `pic-${Date.now()}`;
          await services.chat.sendMediaMessage(
            activeConvId,
            MessageType.IMAGE,
            `📷 ${res.fileName || 'Family Photo'}`,
            [
              {
                id: picId,
                mimeType: res.mimeType || 'image/jpeg',
                fileName: res.fileName || 'photo.jpg',
                sizeBytes: res.fileSize || 1024,
                contentHash: `sha256-${Date.now()}`,
                encryptedUri: res.uri,
                thumbnailBase64: res.thumbnailBase64 || undefined,
                dataBase64: res.base64 || undefined,
              },
            ]
          );

          // Stream full-resolution photo directly over TCP socket
          try {
            const peers = services.transport?.getDiscoveredPeers?.() || [];
            for (const p of peers) {
              const targetHost = (p as any).ip || (p as any).addressHint?.split(':')[0];
              if (targetHost && /^\d+\.\d+\.\d+\.\d+$/.test(targetHost)) {
                services.transport.sendFileStream?.(targetHost, res.uri, picId).catch(() => {});
              }
            }
          } catch {}

          await loadMessages(activeConvId);
          return;
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('Photo Error', err.message);
      }
    }
  };

  const handleSendVideo = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickVideo) {
        const res = await NativeModules.NativeStorageModule.pickVideo();
        if (res?.uri) {
          const videoId = `vid-${Date.now()}`;
          await services.chat.sendMediaMessage(
            activeConvId,
            MessageType.VIDEO,
            `🎥 ${res.fileName || 'Family Video'}`,
            [
              {
                id: videoId,
                mimeType: res.mimeType || 'video/mp4',
                fileName: res.fileName || 'video.mp4',
                sizeBytes: res.fileSize || 1024,
                contentHash: `sha256-vid-${Date.now()}`,
                encryptedUri: res.uri,
                thumbnailBase64: res.thumbnailBase64 || undefined,
                dataBase64: res.base64 || undefined,
                durationSeconds: 15,
              },
            ]
          );

          // Stream 4K/HD video directly over TCP file stream bypassing Binder limits
          try {
            const peers = services.transport?.getDiscoveredPeers?.() || [];
            for (const p of peers) {
              const targetHost = (p as any).ip || (p as any).addressHint?.split(':')[0];
              if (targetHost && /^\d+\.\d+\.\d+\.\d+$/.test(targetHost)) {
                services.transport.sendFileStream?.(targetHost, res.uri, videoId).catch(() => {});
              }
            }
          } catch {}

          await loadMessages(activeConvId);
          return;
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('Video Error', err.message);
      }
    }
  };

  const handlePickDocumentNative = async () => {
    setIsFilePickerModalVisible(false);
    try {
      if (NativeModules.NativeStorageModule?.pickFile) {
        const res = await NativeModules.NativeStorageModule.pickFile('*/*');
        if (res?.uri) {
          const docId = `doc-${Date.now()}`;
          const ext = (res.fileName || '').split('.').pop()?.toLowerCase() || '';
          const fileIcon = ['doc', 'docx'].includes(ext) ? '📝' :
                           ['xls', 'xlsx', 'csv'].includes(ext) ? '📊' :
                           ['ppt', 'pptx'].includes(ext) ? '📑' :
                           ext === 'pdf' ? '📕' :
                           ['zip', 'rar', '7z'].includes(ext) ? '📦' :
                           ext === 'apk' ? '🤖' : '📄';
          await services.chat.sendMediaMessage(
            activeConvId,
            MessageType.DOCUMENT,
            `${fileIcon} ${res.fileName || 'Family Document'}`,
            [
              {
                id: docId,
                mimeType: res.mimeType || 'application/octet-stream',
                fileName: res.fileName || 'document.dat',
                sizeBytes: res.fileSize || 1024,
                contentHash: `sha256-doc-${Date.now()}`,
                encryptedUri: res.uri,
                dataBase64: res.base64 || undefined,
              },
            ]
          );

          // Stream document directly to LAN peers without size limits
          try {
            const peers = services.transport?.getDiscoveredPeers?.() || [];
            for (const p of peers) {
              const targetHost = (p as any).ip || (p as any).addressHint?.split(':')[0];
              if (targetHost && /^\d+\.\d+\.\d+\.\d+$/.test(targetHost)) {
                services.transport.sendFileStream?.(targetHost, res.uri, docId).catch(() => {});
              }
            }
          } catch {}

          await loadMessages(activeConvId);
          return;
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('Document Error', err.message);
      }
    }
  };

  const handleSendDocument = async () => {
    handlePickDocumentNative();
  };

  const handleVoiceCall = () => {
    if (activeConvId === 'family-main-chat') {
      services.call.startCall(activeConvId, lang === 'bn' ? 'পারিবারিক গ্রুপ ভয়েস কল' : 'Family Voice Group', CallType.VOICE);
    } else {
      services.call.startCall(
        activeConvId,
        selectedPeer?.name || (lang === 'bn' ? 'পরিবারের সদস্য' : 'Family Member'),
        CallType.VOICE,
        selectedPeer?.id
      );
    }
  };

  const handleVideoCall = () => {
    if (activeConvId === 'family-main-chat') {
      services.call.startCall(activeConvId, lang === 'bn' ? 'পারিবারিক গ্রুপ ভিডিও কল' : 'Family Video Group', CallType.VIDEO);
    } else {
      services.call.startCall(
        activeConvId,
        selectedPeer?.name || (lang === 'bn' ? 'পরিবারের সদস্য' : 'Family Member'),
        CallType.VIDEO,
        selectedPeer?.id
      );
    }
  };

  const handleOpenChatBeam = async () => {
    try {
      if (!NativeModules.NativeStorageModule?.pickFile) {
        Alert.alert('Info', 'Native file picker not available.');
        return;
      }
      const file = await NativeModules.NativeStorageModule.pickFile('*/*');
      if (file && file.uri) {
        setBeamSelectedFile({
          fileName: file.fileName || 'Shared_File',
          uri: file.uri,
          fileSize: file.fileSize || 1024,
          mimeType: file.mimeType || 'application/octet-stream',
        });
        setBeamTargetPeer(nearbyBeamPeers[0] || null);
        setIsBeamModalVisible(true);
      }
    } catch (e: any) {
      if (e.message !== 'CANCELLED') {
        Alert.alert('Beam Picker', e.message || 'Could not pick file for high-speed beam');
      }
    }
  };

  const handleStartChatBeam = async () => {
    if (!beamTargetPeer || !beamTargetPeer.ip) {
      Alert.alert(
        'Select Target',
        lang === 'bn' ? 'অনুগ্রহ করে নিকটবর্তী পরিবারের ডিভাইস নির্বাচন করুন।' : 'Please select a nearby family device.'
      );
      return;
    }
    if (!beamSelectedFile) return;

    setIsBeaming(true);
    setBeamProgress({
      percentage: 0,
      speedMbps: 75.0,
      bytesTransferred: 0,
      totalBytes: beamSelectedFile.fileSize || 1024,
    });

    try {
      const ok = await (services.transport as any).beamFileDirect(
        beamTargetPeer.ip,
        beamSelectedFile.uri,
        `chat-beam-${Date.now()}`,
        (prog: any) => {
          setBeamProgress(prog);
        }
      );
      if (ok) {
        const sizeMb = (beamSelectedFile.fileSize / (1024 * 1024)).toFixed(1);
        Alert.alert(
          lang === 'bn' ? '⚡ বিম সম্পন্ন হয়েছে!' : '⚡ High-Speed Beam Complete!',
          `${beamSelectedFile.fileName} (${sizeMb} MB) ${lang === 'bn' ? 'সফলভাবে ওয়াই-ফাই ডিরেক্টে পাঠানো হয়েছে।' : 'was beamed directly over local Wi-Fi at 50-100 Mbps.'}`
        );

        // Send confirmation in active conversation
        try {
          await services.chat.sendTextMessage(
            activeConvId,
            `⚡ [High-Speed Wi-Fi Beam] ${beamSelectedFile.fileName} (${sizeMb} MB)`
          );
          await loadMessages(activeConvId);
        } catch {}

        setIsBeamModalVisible(false);
        setBeamSelectedFile(null);
      }
    } catch (err: any) {
      Alert.alert('Beam Failed', err?.message || 'Could not beam file to peer');
    } finally {
      setIsBeaming(false);
      setBeamProgress(null);
    }
  };

  const handleCreatePoll = async () => {
    const trimmedQuestion = pollQuestion.trim();
    const validOptions = pollOptions.map(o => o.trim()).filter(o => o.length > 0);
    if (!trimmedQuestion || validOptions.length < 2) {
      Alert.alert(
        lang === 'bn' ? 'তথ্য অসম্পূর্ণ' : 'Incomplete Poll',
        lang === 'bn' ? 'প্রশ্ন এবং অন্তত ২টি বিকল্প লিখুন।' : 'Please enter a question and at least 2 options.'
      );
      return;
    }

    try {
      await services.chat.createPoll(activeConvId, trimmedQuestion, validOptions, pollAllowMultiple, pollDurationMinutes || undefined);
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollAllowMultiple(false);
      setPollDurationMinutes(null);
      setIsPollModalVisible(false);
      await loadMessages(activeConvId);
    } catch (err: any) {
      Alert.alert('Poll Error', err.message);
    }
  };

  const handleVotePoll = async (msgId: string, optId: string) => {
    try {
      if (currentUserId) {
        setMessages(prev =>
          prev.map(m => {
            if (m.id === msgId && m.poll) {
              const allowMultiple = m.poll.allowMultipleChoices ?? false;
              const updatedOptions = m.poll.options.map((opt: any) => {
                const hasVoted = opt.voterUserIds.includes(currentUserId);
                if (opt.id === optId) {
                  return {
                    ...opt,
                    voterUserIds: hasVoted
                      ? opt.voterUserIds.filter((id: string) => id !== currentUserId)
                      : [...opt.voterUserIds, currentUserId],
                  };
                } else {
                  return {
                    ...opt,
                    voterUserIds: allowMultiple
                      ? opt.voterUserIds
                      : opt.voterUserIds.filter((id: string) => id !== currentUserId),
                  };
                }
              });
              const clone = Object.assign(Object.create(Object.getPrototypeOf(m)), m);
              clone._poll = { ...m.poll, options: updatedOptions };
              return clone;
            }
            return m;
          })
        );
      }
      await services.chat.votePoll(msgId, optId);
    } catch (err: any) {
      console.warn('Vote poll error:', err.message);
      await loadMessages(activeConvId);
    }
  };

  const handleToggleStar = async (msgId: string) => {
    try {
      await services.chat.toggleStar(msgId);
      await loadMessages(activeConvId);
    } catch (err: any) {
      console.warn('Toggle star error:', err.message);
    }
  };

  const handleTogglePin = async (msgId: string) => {
    try {
      setMessages(prev =>
        prev.map(m => {
          if (m.id === msgId) {
            const clone = Object.assign(Object.create(Object.getPrototypeOf(m)), m);
            if (typeof clone.togglePin === 'function') {
              clone.togglePin();
            } else {
              clone._isPinned = !clone._isPinned;
            }
            return clone;
          }
          return m;
        })
      );
      await services.chat.pinMessage(msgId);
    } catch (err: any) {
      console.warn('Toggle pin error:', err.message);
      await loadMessages(activeConvId);
    }
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    try {
      if (currentUserId) {
        setMessages(prev =>
          prev.map(m => {
            if (m.id === messageId) {
              const clone = Object.assign(Object.create(Object.getPrototypeOf(m)), m);
              if (typeof clone.addReaction === 'function') {
                clone.addReaction(currentUserId, emoji);
              }
              return clone;
            }
            return m;
          })
        );
      }
      await services.chat.addReaction(messageId, emoji);
    } catch (err: any) {
      console.warn('Add reaction error:', err.message);
      await loadMessages(activeConvId);
    }
  };

  const handleDelete = (messageId: string) => {
    Alert.alert(
      t.common.delete,
      lang === 'bn' ? 'আপনি কীভাবে মুছতে চান?' : 'How would you like to delete this message?',
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: lang === 'bn' ? 'আমার জন্য মুছুন' : 'Delete for Me',
          onPress: async () => {
            try {
              await services.chat.deleteMessage(messageId, false);
              await loadMessages(activeConvId);
            } catch (err: any) {
              Alert.alert('Delete Error', err.message || 'Could not delete message');
            }
          },
        },
        {
          text: lang === 'bn' ? 'সবার জন্য মুছুন' : 'Request Delete for Everyone',
          style: 'destructive',
          onPress: async () => {
            try {
              await services.chat.deleteMessage(messageId, true);
              await loadMessages(activeConvId);
            } catch (err: any) {
              Alert.alert('Delete Error', err.message || 'Could not delete message');
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: Message }) => {
    const isMe = currentUserId ? item.senderUserId === currentUserId : true;
    const isPoll = item.type === MessageType.POLL && item.poll;

    return (
      <TouchableOpacity
        activeOpacity={0.96}
        onLongPress={() => handleInitiateReply(item)}
        delayLongPress={280}
        style={[
          styles.messageBubble,
          { borderRadius: colors.cardRadius || 16 },
          isMe
            ? [styles.myBubble, { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '55', borderWidth: 1.5 }]
            : [styles.theirBubble, { backgroundColor: colors.surface, borderColor: colors.outlineVariant || (colors.primary + '30'), borderWidth: 1.5 }],
        ]}
      >
        {/* Quoted Reply Context Bubble */}
        {item.replyToMessageId ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleJumpToMessage(item.replyToMessageId!)}
            style={{
              backgroundColor: isMe ? (colors.primary + '22') : (colors.surfaceVariant || '#f1f5f9'),
              borderLeftWidth: 3.5,
              borderLeftColor: colors.primary,
              borderRadius: 8,
              paddingVertical: 4,
              paddingHorizontal: 8,
              marginBottom: 6,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary, marginBottom: 2 }}>
              ↩ {item.replyToAuthorName || (lang === 'bn' ? 'উত্তর' : 'Reply')}
            </Text>
            <Text
              style={{ fontSize: 12, color: colors.onSurface, opacity: 0.85 }}
              numberOfLines={2}
            >
              {item.replyToSnippet || (lang === 'bn' ? 'মূল বার্তা' : 'Original message')}
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* Pinned / Star indicator */}
        {(item.isPinned || item.isStarred) ? (
          <View style={styles.badgeRow}>
            {item.isPinned ? <Text style={[styles.pinText, { color: colors.primary }]}>📌 Pinned</Text> : null}
            {item.isStarred ? <Text style={styles.starText}>⭐ Starred</Text> : null}
          </View>
        ) : null}

        {/* Media Attachments Display */}
        {item.type === MessageType.IMAGE && !item.isDeletedLocally ? (
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() =>
              handleOpenMedia(
                item.attachments?.[0]?.encryptedUri,
                item.attachments?.[0]?.fileName || 'Family Photo',
                'IMAGE',
                item.attachments?.[0]?.dataBase64 || item.attachments?.[0]?.thumbnailBase64
              )
            }
            style={styles.imageCard}
          >
            {(item.attachments?.[0]?.encryptedUri || item.attachments?.[0]?.thumbnailUri || item.attachments?.[0]?.thumbnailBase64 || item.attachments?.[0]?.dataBase64) ? (
              <Image
                source={{
                  uri: item.attachments[0].thumbnailUri || item.attachments[0].encryptedUri || (item.attachments[0].thumbnailBase64
                    ? `data:image/jpeg;base64,${item.attachments[0].thumbnailBase64}`
                    : item.attachments[0].dataBase64
                    ? `data:image/jpeg;base64,${item.attachments[0].dataBase64}`
                    : undefined),
                }}
                style={{ width: '100%', height: 180, borderRadius: 10 }}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.imagePlaceholder, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={styles.imageIcon}>🖼️</Text>
                <Text style={[styles.mediaTitle, { color: colors.onSurface }]}>
                  {item.attachments?.[0]?.fileName || 'Family Photo Snapshot'}
                </Text>
                <Text style={[styles.mediaSub, { color: colors.outline }]}>
                  {item.attachments?.[0]?.sizeBytes ? `${(item.attachments[0].sizeBytes / 1024).toFixed(1)} KB • ` : ''}E2EE AES-256-GCM
                </Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 6, position: 'absolute', bottom: 8, right: 8 }}>
              <View style={styles.tapToViewPill}>
                <Text style={styles.tapToViewText}>🔍 {lang === 'bn' ? 'দেখুন' : 'View'}</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                style={[styles.tapToViewPill, { backgroundColor: '#0284C7' }]}
                onPress={() => handleDownloadFile(item.attachments?.[0])}
              >
                <Text style={[styles.tapToViewText, { color: '#ffffff' }]}>⬇ {lang === 'bn' ? 'সেভ' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        ) : null}

        {item.type === MessageType.VIDEO && !item.isDeletedLocally ? (
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() =>
              handleOpenMedia(
                item.attachments?.[0]?.encryptedUri,
                item.attachments?.[0]?.fileName || 'Family Video',
                'VIDEO',
                item.attachments?.[0]?.dataBase64 || item.attachments?.[0]?.thumbnailBase64
              )
            }
            style={styles.imageCard}
          >
            {(item.attachments?.[0]?.thumbnailBase64 || item.attachments?.[0]?.thumbnailUri) ? (
              <View style={{ width: '100%', height: 180, position: 'relative' }}>
                <Image
                  source={{
                    uri: item.attachments[0].thumbnailBase64
                      ? `data:image/jpeg;base64,${item.attachments[0].thumbnailBase64}`
                      : item.attachments[0].thumbnailUri,
                  }}
                  style={{ width: '100%', height: 180, borderRadius: 10 }}
                  resizeMode="cover"
                />
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(0,0,0,0.3)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 36, color: '#ffffff' }}>▶</Text>
                </View>
              </View>
            ) : (
              <View style={[styles.imagePlaceholder, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={styles.imageIcon}>🎬</Text>
                <Text style={[styles.mediaTitle, { color: colors.onSurface }]}>
                  ▶ {item.attachments?.[0]?.fileName || 'Family Video Moment'}
                </Text>
                <Text style={[styles.mediaSub, { color: colors.outline }]}>
                  {item.attachments?.[0]?.sizeBytes ? `${(item.attachments[0].sizeBytes / 1024).toFixed(1)} KB • ` : ''}Zero-Cloud P2P
                </Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 6, position: 'absolute', bottom: 8, right: 8 }}>
              <View style={styles.tapToViewPill}>
                <Text style={styles.tapToViewText}>▶ {lang === 'bn' ? 'প্লে' : 'Play'}</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                style={[styles.tapToViewPill, { backgroundColor: '#0284C7' }]}
                onPress={() => handleDownloadFile(item.attachments?.[0])}
              >
                <Text style={[styles.tapToViewText, { color: '#ffffff' }]}>⬇ {lang === 'bn' ? 'সেভ' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        ) : null}

        {item.type === MessageType.AUDIO_VOICE_NOTE && !item.isDeletedLocally ? (
          <View style={[styles.voiceNoteWrap, { backgroundColor: colors.surface }]}>
            <TouchableOpacity
              style={[
                styles.voicePlayBtn,
                { backgroundColor: playingAudioId === item.id ? colors.error : colors.primary },
              ]}
              onPress={() => {
                const att = item.attachments?.[0];
                handlePlayVoiceNote(item.id, att?.encryptedUri, att?.dataBase64, att?.fileName);
              }}
            >
              <Text style={[styles.voicePlayIcon, { color: colors.onPrimary }]}>
                {playingAudioId === item.id ? '⏹' : '▶'}
              </Text>
            </TouchableOpacity>
            <View style={{ flex: 1, paddingVertical: 2, paddingHorizontal: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', height: 28, gap: 2.5 }}>
                {getWaveHeights(item.id).map((h, idx, arr) => {
                  const durationSec = item.attachments?.[0]?.durationSeconds || 7;
                  const progress = playingAudioId === item.id ? Math.min(1, playbackElapsed / durationSec) : 0;
                  const isPlayed = playingAudioId === item.id && (idx / arr.length) <= progress;
                  return (
                    <View
                      key={idx}
                      style={{
                        width: 3.5,
                        height: h,
                        borderRadius: 2,
                        backgroundColor: isPlayed
                          ? colors.primary
                          : playingAudioId === item.id
                          ? colors.outlineVariant
                          : '#94A3B8',
                      }}
                    />
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 }}>
                <Text style={[styles.voiceDuration, { color: colors.outline }]}>
                  {(() => {
                    const durationSec = item.attachments?.[0]?.durationSeconds || 7;
                    if (playingAudioId === item.id) {
                      const curM = Math.floor(playbackElapsed / 60);
                      const curS = (playbackElapsed % 60).toString().padStart(2, '0');
                      const totM = Math.floor(durationSec / 60);
                      const totS = (durationSec % 60).toString().padStart(2, '0');
                      return `${curM}:${curS} / ${totM}:${totS}`;
                    }
                    const totM = Math.floor(durationSec / 60);
                    const totS = (durationSec % 60).toString().padStart(2, '0');
                    return `${totM}:${totS}`;
                  })()}
                </Text>
                {playingAudioId === item.id ? (
                  <Text style={{ fontSize: 10, color: colors.primary, fontWeight: '700' }}>
                    {lang === 'bn' ? 'চলছে...' : 'Playing...'}
                  </Text>
                ) : null}
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 12,
                backgroundColor: colors.surfaceVariant,
                marginLeft: 4,
                alignSelf: 'center',
              }}
              onPress={() => handleDownloadFile(item.attachments?.[0])}
            >
              <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>⬇</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {item.type === MessageType.DOCUMENT && !item.isDeletedLocally ? (
          <View style={[styles.docWrap, { backgroundColor: colors.surface, justifyContent: 'space-between' }]}>
            <TouchableOpacity
              activeOpacity={0.8}
              style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}
              onPress={() => {
                handleOpenMedia(
                  item.attachments?.[0]?.encryptedUri,
                  item.attachments?.[0]?.fileName || 'Document',
                  'DOCUMENT',
                  item.attachments?.[0]?.dataBase64
                );
              }}
            >
              <Text style={styles.docIcon}>
                {(() => {
                  const ext = (item.attachments?.[0]?.fileName || '').split('.').pop()?.toLowerCase() || '';
                  if (['doc', 'docx'].includes(ext)) return '📝';
                  if (['xls', 'xlsx', 'csv'].includes(ext)) return '📊';
                  if (['ppt', 'pptx'].includes(ext)) return '📑';
                  if (ext === 'pdf') return '📕';
                  if (['zip', 'rar', '7z'].includes(ext)) return '📦';
                  if (ext === 'apk') return '🤖';
                  return '📄';
                })()}
              </Text>
              <View style={[styles.docMeta, { flex: 1 }]}>
                <Text style={[styles.docName, { color: colors.onSurface }]} numberOfLines={1}>
                  {item.attachments?.[0]?.fileName || 'Family_Vault_Document'}
                </Text>
                <Text style={[styles.docSize, { color: colors.outline }]}>
                  {(((item.attachments?.[0]?.sizeBytes || 1024) / 1024)).toFixed(1)} KB • {lang === 'bn' ? 'দেখুন' : 'View'}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              style={{
                backgroundColor: colors.primary,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 16,
              }}
              onPress={() => handleDownloadFile(item.attachments?.[0])}
            >
              <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
                ⬇ {lang === 'bn' ? 'সেভ' : 'Download'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Content (caption or text message) */}
        {item.content && item.type !== MessageType.AUDIO_VOICE_NOTE && item.type !== MessageType.DOCUMENT ? (
          <Text style={[styles.messageText, { color: isMe ? colors.onPrimaryContainer : colors.onSurface }]}>
            {item.isDeletedLocally ? t.chat.deletedMessage : item.content}
          </Text>
        ) : null}

        {/* Poll Renderer with Percentage Progress Bars, Deadlines & Winner Banner */}
        {isPoll && item.poll && !item.isDeletedLocally ? (() => {
          const totalVotes = item.poll.options.reduce((sum, o) => sum + (o.voterUserIds?.length || 0), 0);
          const allowMultiple = item.poll.allowMultipleChoices ?? false;
          const isExpired = item.poll.isClosed || (item.poll.expiresAt ? Date.now() > item.poll.expiresAt : false);

          // Find winning option when expired
          let maxVotes = 0;
          let winningOption: any = null;
          if (isExpired && totalVotes > 0) {
            for (const opt of item.poll.options) {
              const count = opt.voterUserIds?.length || 0;
              if (count > maxVotes) {
                maxVotes = count;
                winningOption = opt;
              }
            }
          }

          // Format deadline remaining
          let deadlineText = '';
          if (item.poll.expiresAt) {
            if (isExpired) {
              deadlineText = lang === 'bn' ? '🔒 সমাপ্ত' : '🔒 Closed';
            } else {
              const diffMs = item.poll.expiresAt - Date.now();
              const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
              const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
              if (diffHrs > 0) {
                deadlineText = `⏳ ${diffHrs}h ${diffMins}m ${lang === 'bn' ? 'বাকি' : 'left'}`;
              } else {
                deadlineText = `⏳ ${diffMins}m ${lang === 'bn' ? 'বাকি' : 'left'}`;
              }
            }
          }

          return (
            <View style={[styles.pollContainer, { backgroundColor: colors.surfaceVariant || (colors.primary + '10'), borderRadius: 14, padding: 12, marginTop: 4 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                  <Text style={{ fontSize: 16, marginRight: 6 }}>📊</Text>
                  <Text style={[styles.pollQuestion, { color: colors.onSurface, fontWeight: '700', fontSize: 15, flex: 1 }]}>
                    {item.poll.question}
                  </Text>
                </View>
                {deadlineText ? (
                  <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: isExpired ? (colors.outline + '25') : (colors.primary + '20') }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: isExpired ? colors.outline : colors.primary }}>
                      {deadlineText}
                    </Text>
                  </View>
                ) : null}
              </View>

              {item.poll.options.map(opt => {
                const voteCount = opt.voterUserIds?.length || 0;
                const percent = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                const hasVoted = currentUserId ? (opt.voterUserIds || []).includes(currentUserId) : false;

                return (
                  <TouchableOpacity
                    key={opt.id}
                    activeOpacity={0.78}
                    disabled={isExpired}
                    style={[
                      styles.pollOptionBtn,
                      {
                        backgroundColor: colors.surface,
                        borderColor: hasVoted ? colors.primary : colors.outlineVariant || (colors.primary + '35'),
                        borderWidth: hasVoted ? 1.5 : 1,
                        position: 'relative',
                        overflow: 'hidden',
                        marginVertical: 4,
                        opacity: isExpired && !hasVoted ? 0.75 : 1,
                      },
                    ]}
                    onPress={() => !isExpired && handleVotePoll(item.id, opt.id)}
                  >
                    {/* Animated Fill Bar representing voting percentage */}
                    {totalVotes > 0 && (
                      <View
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${percent}%`,
                          backgroundColor: hasVoted ? colors.primary + '28' : (colors.primary + '14'),
                        }}
                      />
                    )}

                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, zIndex: 2 }}>
                      <Text style={{ fontSize: 14, marginRight: 6, color: hasVoted ? colors.primary : colors.outline }}>
                        {allowMultiple ? (hasVoted ? '☑' : '☐') : (hasVoted ? '◉' : '○')}
                      </Text>
                      <Text
                        style={[
                          styles.pollOptionText,
                          { color: colors.onSurface, fontWeight: hasVoted ? '700' : '500', flex: 1 },
                        ]}
                      >
                        {opt.text}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.pollVoteCount,
                        { color: hasVoted ? colors.primary : colors.outline, fontWeight: '700', zIndex: 2 },
                      ]}
                    >
                      {totalVotes > 0 ? `${percent}%` : ''} {voteCount > 0 ? `(${voteCount})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {/* Winner Celebration Card when poll has ended */}
              {winningOption && maxVotes > 0 && (
                <View
                  style={{
                    marginTop: 8,
                    padding: 8,
                    borderRadius: 10,
                    backgroundColor: colors.primary + '18',
                    borderWidth: 1.5,
                    borderColor: colors.primary,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontSize: 20, marginRight: 8 }}>🏆</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' }}>
                      {lang === 'bn' ? 'চূড়ান্ত ফলাফল / বিজয়ী' : 'Final Result / Winner'}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginTop: 1 }}>
                      {winningOption.text} ({maxVotes} {maxVotes === 1 ? (lang === 'bn' ? 'ভোট' : 'vote') : (lang === 'bn' ? 'ভোট' : 'votes')})
                    </Text>
                  </View>
                </View>
              )}

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.outlineVariant || (colors.primary + '20') }}>
                <Text style={{ fontSize: 11, color: colors.outline, fontWeight: '600' }}>
                  {totalVotes} {totalVotes === 1 ? (lang === 'bn' ? 'ভোট' : 'vote') : (lang === 'bn' ? 'ভোট' : 'votes')}
                </Text>
                <Text style={{ fontSize: 11, color: colors.outline }}>
                  {allowMultiple ? (lang === 'bn' ? 'একাধিক উত্তর অনুমোদিত' : 'Multiple choices allowed') : (lang === 'bn' ? 'একক ভোট' : 'Single choice')}
                </Text>
              </View>
            </View>
          );
        })() : null}

        {/* Aggregated Reaction Badges */}
        {(() => {
          const reactionGroups: { [emoji: string]: { count: number; hasReacted: boolean } } = {};
          for (const r of item.reactions || []) {
            const group = reactionGroups[r.emoji] || { count: 0, hasReacted: false };
            group.count += 1;
            if (currentUserId && r.userId === currentUserId) {
              group.hasReacted = true;
            }
            reactionGroups[r.emoji] = group;
          }
          const entries = Object.entries(reactionGroups);
          if (entries.length === 0) return null;

          return (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {entries.map(([emoji, data]) => (
                <TouchableOpacity
                  key={emoji}
                  activeOpacity={0.7}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 14,
                    backgroundColor: data.hasReacted ? colors.primary + '25' : (colors.surfaceVariant || colors.surface),
                    borderWidth: 1,
                    borderColor: data.hasReacted ? colors.primary : (colors.outlineVariant || (colors.primary + '30')),
                  }}
                  onPress={() => handleReaction(item.id, emoji)}
                >
                  <Text style={{ fontSize: 13, marginRight: 4 }}>{emoji}</Text>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: data.hasReacted ? colors.primary : colors.onSurface }}>
                    {data.count}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          );
        })()}

        {/* Bubble Footer with Delivery Status & Seasonal Motif */}
        <View style={styles.bubbleFooter}>
          <Text style={[styles.timestamp, { color: isMe ? colors.onPrimaryContainer : colors.outline }]}>
            {colors.seasonalSymbol ? `${colors.seasonalSymbol} ` : ''}{new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
          {isMe ? (
            <Text
              style={[
                styles.deliveryStatusText,
                {
                  color:
                    item.deliveryStatus === MessageDeliveryStatus.DELIVERED ||
                    item.deliveryStatus === MessageDeliveryStatus.READ
                      ? colors.primary
                      : item.deliveryStatus === MessageDeliveryStatus.FAILED
                      ? colors.error
                      : colors.outline,
                },
              ]}
            >
              {item.deliveryStatus === MessageDeliveryStatus.DELIVERED ||
              item.deliveryStatus === MessageDeliveryStatus.READ
                ? ' ✓✓'
                : item.deliveryStatus === MessageDeliveryStatus.FAILED
                ? ' ⚠️'
                : ' ✓'}
            </Text>
          ) : null}
        </View>

        {/* Reaction and Star Bar */}
        <View style={styles.reactionRow}>
          {['❤️', '👍', '😊', '🔥', '🎉'].map(emoji => {
            const hasReacted = currentUserId && (item.reactions || []).some(r => r.userId === currentUserId && r.emoji === emoji);
            return (
              <TouchableOpacity
                key={emoji}
                onPress={() => handleReaction(item.id, emoji)}
                style={[
                  styles.reactBtn,
                  hasReacted && { backgroundColor: colors.primary + '25', borderRadius: 8 },
                ]}
              >
                <Text style={{ fontSize: 15 }}>{emoji}</Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity onPress={() => handleToggleStar(item.id)} style={styles.reactBtn}>
            <Text style={{ fontSize: 15 }}>{item.isStarred ? '⭐' : '☆'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleTogglePin(item.id)}
            style={[styles.reactBtn, item.isPinned && { backgroundColor: colors.primary + '25', borderRadius: 8 }]}
          >
            <Text style={{ fontSize: 15 }}>{item.isPinned ? '📌' : '📍'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleInitiateReply(item)}
            style={[styles.reactBtn, { backgroundColor: colors.primary + '18', borderRadius: 8 }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Reply to this message"
          >
            <Text style={{ fontSize: 15 }}>↩️</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => handleDelete(item.id)} style={styles.reactBtn}>
            <Text style={{ fontSize: 15 }}>🗑️</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: 'transparent' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.container, { backgroundColor: 'transparent' }]}>
        {/* Conversation Switcher Header */}
        <View style={[styles.convHeader, { backgroundColor: colors.surface, borderBottomColor: colors.surfaceVariant }]}>
          {activeConvId === 'family-main-chat' ? (
            <View style={styles.convTabs}>
              <TouchableOpacity
                style={[
                  styles.convTab,
                  { borderBottomColor: colors.primary, borderBottomWidth: 3 },
                ]}
                onPress={() => setActiveConvId('family-main-chat')}
              >
                <Text
                  style={[
                    styles.convTabText,
                    { color: colors.primary, fontWeight: 'bold' },
                  ]}
                >
                  {colors.seasonalSymbol || '👨‍👩‍👧‍👦'} {services.auth.isDuressMode() ? (lang === 'bn' ? 'দৈনন্দিন পারিবারিক নোট' : 'Household Notes') : (lang === 'bn' ? 'পারিবারিক গ্রুপ' : 'Family Group')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.convTab}
                onPress={async () => {
                  await loadContacts();
                  setIsMemberSelectorVisible(true);
                }}
              >
                <Text
                  style={[
                    styles.convTabText,
                    { color: colors.outline },
                  ]}
                >
                  💬 {lang === 'bn' ? 'ব্যক্তিগত বার্তা' : 'Private Direct'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, paddingVertical: 4 }}>
              <TouchableOpacity
                style={[styles.backToGroupBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => {
                  setActiveConvId('family-main-chat');
                  loadMessages('family-main-chat');
                }}
              >
                <Text style={[styles.backToGroupText, { color: colors.primary }]}>
                  ← {lang === 'bn' ? 'গ্রুপ' : 'Group'}
                </Text>
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={[styles.directPeerTitle, { color: colors.onSurface }]} numberOfLines={1}>
                  👤 {selectedPeer?.name || (lang === 'bn' ? 'ব্যক্তিগত চ্যাট' : 'Private Direct')}
                </Text>
                <Text style={[styles.directPeerSub, { color: colors.primary }]}>
                  🔒 E2EE Direct • {selectedPeer?.isOnline ? (lang === 'bn' ? 'অনলাইন' : 'Online on LAN') : 'P2P'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.switchPeerBtn, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}
                onPress={async () => {
                  await loadContacts();
                  setIsMemberSelectorVisible(true);
                }}
              >
                <Text style={[styles.switchPeerText, { color: colors.primary }]}>
                  👥 {lang === 'bn' ? 'বদলান' : 'Switch'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Header Right Actions: Search, Audio Call, Video Call, Starred Filter */}
          <View style={styles.headerRightActions}>
            <TouchableOpacity
              style={[
                styles.callHeaderBtn,
                { backgroundColor: colors.surfaceVariant },
                isSearchOpen && { backgroundColor: colors.primaryContainer, borderColor: colors.primary, borderWidth: 1 },
              ]}
              onPress={() => {
                setIsSearchOpen(prev => !prev);
                if (isSearchOpen) setSearchQuery('');
              }}
              accessibilityLabel="Search messages"
            >
              <Text style={styles.callHeaderIcon}>🔍</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.callHeaderBtn, { backgroundColor: colors.surfaceVariant }]}
              onPress={handleVoiceCall}
            >
              <Text style={styles.callHeaderIcon}>📞</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.callHeaderBtn, { backgroundColor: colors.surfaceVariant }]}
              onPress={handleVideoCall}
            >
              <Text style={styles.callHeaderIcon}>📹</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.callHeaderBtn,
                { backgroundColor: colors.surfaceVariant },
                isDateJumpModalVisible && { backgroundColor: colors.primaryContainer, borderColor: colors.primary, borderWidth: 1 },
              ]}
              onPress={() => setIsDateJumpModalVisible(true)}
              accessibilityLabel="Jump to calendar date"
            >
              <Text style={styles.callHeaderIcon}>📅</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.starFilterBtn,
                { borderColor: colors.outline },
                showStarredOnly && { backgroundColor: colors.primaryContainer },
              ]}
              onPress={() => setShowStarredOnly(!showStarredOnly)}
            >
              <Text style={styles.starFilterText}>{showStarredOnly ? '⭐' : '☆'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Decorative Bengali Alpona Motif Ribbon Line */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 2, opacity: 0.75 }}>
          <Text style={{ fontSize: 9, color: colors.primary + '80', letterSpacing: 2 }}>
            {`~ ৹ ~ ${colors.seasonalFlowerSymbol || '🌸'} ~ ৹ ~ ${colors.seasonalCropSymbol || '🌾'} ~ ৹ ~ ${colors.seasonalFruitSymbol || '🥭'} ~ ৹ ~`}
          </Text>
        </View>

        {/* Collapsible Search Bar - Takes 0 vertical space when closed! */}
        {isSearchOpen && (
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.surface,
                borderRadius: colors.cardRadius || 12,
                borderColor: colors.primary,
                borderWidth: 1.5,
                shadowColor: colors.primary,
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.12,
                shadowRadius: 3,
                elevation: 2,
              },
            ]}
          >
            <Text style={{ marginRight: 6, fontSize: 16 }}>🔍</Text>
            <TextInput
              style={[styles.searchInput, { color: colors.onSurface }]}
              placeholder={t.chat.searchMessages}
              placeholderTextColor={colors.outline}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} style={{ padding: 4 }}>
                <Text style={{ color: colors.outline, fontSize: 14 }}>✕</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => {
                setIsSearchOpen(false);
                setSearchQuery('');
              }}
              style={{ padding: 4, marginLeft: 4 }}
            >
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                {lang === 'bn' ? 'বন্ধ' : 'Close'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Pinned Messages Notice Board Banner */}
        {(() => {
          const pinnedList = messages.filter(m => m.isPinned);
          if (pinnedList.length === 0) return null;
          const currentPinned = pinnedList[pinnedIndex % pinnedList.length] || pinnedList[0];
          if (!currentPinned) return null;

          const snippet = currentPinned.content
            ? currentPinned.content.slice(0, 55) + (currentPinned.content.length > 55 ? '...' : '')
            : currentPinned.poll
            ? `📊 ${currentPinned.poll.question}`
            : currentPinned.attachments && currentPinned.attachments.length > 0
            ? `📎 ${currentPinned.attachments[0]?.fileName || (lang === 'bn' ? 'সংযুক্ত ফাইল' : 'Attachment')}`
            : (lang === 'bn' ? 'পিন করা বার্তা' : 'Pinned Message');

          return (
            <TouchableOpacity
              activeOpacity={0.85}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginHorizontal: 12,
                marginTop: 6,
                marginBottom: 4,
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: colors.surface,
                borderRadius: colors.cardRadius ? Math.min(colors.cardRadius, 12) : 12,
                borderLeftWidth: 4,
                borderLeftColor: colors.primary,
                borderColor: colors.outlineVariant || (colors.primary + '30'),
                borderWidth: 1,
                elevation: 2,
                shadowColor: colors.primary,
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.1,
                shadowRadius: 2,
              }}
              onPress={() => {
                if (pinnedList.length > 1) {
                  setPinnedIndex(prev => (prev + 1) % pinnedList.length);
                }
                const idx = messages.findIndex(m => m.id === currentPinned.id);
                if (idx >= 0 && flatListRef.current) {
                  try {
                    flatListRef.current.scrollToIndex({ index: idx, animated: true });
                  } catch {}
                }
              }}
            >
              <Text style={{ fontSize: 16, marginRight: 8 }}>📌</Text>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' }}>
                    {lang === 'bn' ? 'পারিবারিক নোটিশ' : 'Family Notice'}
                    {pinnedList.length > 1 ? ` (${(pinnedIndex % pinnedList.length) + 1}/${pinnedList.length})` : ''}
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.outline }}>
                    {new Date(currentPinned.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                  </Text>
                </View>
                <Text style={{ fontSize: 13, color: colors.onSurface, fontWeight: '500', marginTop: 1 }} numberOfLines={1}>
                  {snippet}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => handleTogglePin(currentPinned.id)}
                style={{ padding: 6, marginLeft: 8 }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={{ fontSize: 13, color: colors.outline }}>✕</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })()}

        {/* In-Chat Media & Document Filter Bar */}
        <View style={{ marginHorizontal: 12, marginTop: 4, marginBottom: 6 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
            {[
              { id: 'ALL', label: lang === 'bn' ? 'সব' : 'All', icon: '💬', count: mediaCounts.all },
              { id: 'PHOTOS', label: lang === 'bn' ? 'ছবি ও ভিডিও' : 'Photos & Videos', icon: '🖼️', count: mediaCounts.photos },
              { id: 'DOCS', label: lang === 'bn' ? 'ডকুমেন্ট' : 'Documents', icon: '📄', count: mediaCounts.docs },
              { id: 'POLLS', label: lang === 'bn' ? 'পোল' : 'Polls', icon: '📊', count: mediaCounts.polls },
            ].map(tab => {
              const isActive = mediaFilter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  activeOpacity={0.75}
                  onPress={() => setMediaFilter(tab.id as any)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 11,
                    paddingVertical: 5,
                    borderRadius: 16,
                    backgroundColor: isActive ? (colors.primary + '20') : (colors.surfaceVariant || colors.surface),
                    borderWidth: 1.5,
                    borderColor: isActive ? colors.primary : (colors.outlineVariant || (colors.primary + '20')),
                  }}
                >
                  <Text style={{ fontSize: 13, marginRight: 5 }}>{tab.icon}</Text>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: isActive ? '700' : '500',
                      color: isActive ? colors.primary : colors.onSurface,
                    }}
                  >
                    {tab.label}
                  </Text>
                  {tab.count > 0 && (
                    <View
                      style={{
                        marginLeft: 5,
                        paddingHorizontal: 5,
                        paddingVertical: 1,
                        borderRadius: 10,
                        backgroundColor: isActive ? colors.primary : (colors.outline + '25'),
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '700',
                          color: isActive ? (colors.onPrimary || '#ffffff') : colors.outline,
                        }}
                      >
                        {tab.count}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Sender Filter Bar with Active Member Badge */}
        <View style={{ marginHorizontal: 12, marginBottom: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setIsSenderFilterModalVisible(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 10,
              paddingVertical: 4.5,
              borderRadius: 16,
              backgroundColor: selectedSenderId ? (colors.primary + '20') : (colors.surfaceVariant || colors.surface),
              borderWidth: 1,
              borderColor: selectedSenderId ? colors.primary : (colors.outlineVariant || (colors.primary + '25')),
            }}
          >
            <Text style={{ fontSize: 13, marginRight: 5 }}>👤</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: selectedSenderId ? colors.primary : colors.onSurface }}>
              {selectedSenderId ? `${getSenderName(selectedSenderId)}` : (lang === 'bn' ? 'সকল সদস্য' : 'All Members')}
            </Text>
            <Text style={{ fontSize: 10, marginLeft: 4, color: selectedSenderId ? colors.primary : colors.outline }}>▾</Text>
          </TouchableOpacity>

          {selectedSenderId && (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setSelectedSenderId(null)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 12,
                backgroundColor: colors.surfaceVariant,
              }}
            >
              <Text style={{ fontSize: 11, color: colors.error, fontWeight: '700' }}>
                ✕ {lang === 'bn' ? 'ফিল্টার মুছুন' : 'Clear Filter'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Filtered Media Grid View (PHOTOS) */}
        {mediaFilter === 'PHOTOS' ? (
          displayedMessages.length === 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
              <Text style={{ fontSize: 44, marginBottom: 10 }}>🖼️</Text>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.onSurface, textAlign: 'center' }}>
                {lang === 'bn' ? 'কোন ছবি বা ভিডিও পাওয়া যায়নি' : 'No photos or videos yet'}
              </Text>
              <Text style={{ fontSize: 13, color: colors.outline, textAlign: 'center', marginTop: 6, lineHeight: 18 }}>
                {lang === 'bn'
                  ? 'চ্যাটে শেয়ার করা পারিবারিক ছবি ও ভিডিও এখানে একটি গ্যালারি গ্রিডে প্রদর্শিত হবে।'
                  : 'Family photos and videos shared in this chat will appear here in a clean gallery grid.'}
              </Text>
            </View>
          ) : (
            <FlatList
              key="chat-photos-grid-2"
              data={displayedMessages}
              keyExtractor={item => item.id}
              numColumns={2}
              contentContainerStyle={{ padding: 8, gap: 8 }}
              columnWrapperStyle={{ gap: 8 }}
              renderItem={({ item }) => {
                const att = item.attachments?.[0];
                const isVideo = item.type === MessageType.VIDEO;
                const thumbUri =
                  att?.thumbnailUri ||
                  att?.encryptedUri ||
                  (att?.thumbnailBase64
                    ? `data:image/jpeg;base64,${att.thumbnailBase64}`
                    : att?.dataBase64
                    ? `data:image/jpeg;base64,${att.dataBase64}`
                    : undefined);
                const sizeLabel = att?.sizeBytes
                  ? `${(att.sizeBytes / 1024).toFixed(0)} KB`
                  : 'Media';

                return (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() =>
                      handleOpenMedia(
                        att?.encryptedUri,
                        att?.fileName || (isVideo ? 'Family Video' : 'Family Photo'),
                        isVideo ? 'VIDEO' : 'IMAGE',
                        att?.dataBase64 || att?.thumbnailBase64
                      )
                    }
                    style={{
                      flex: 1,
                      aspectRatio: 1,
                      borderRadius: 12,
                      overflow: 'hidden',
                      backgroundColor: colors.surfaceVariant || colors.surface,
                      borderWidth: 1.5,
                      borderColor: colors.outlineVariant || (colors.primary + '25'),
                      position: 'relative',
                    }}
                  >
                    {thumbUri ? (
                      <Image source={{ uri: thumbUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    ) : (
                      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                        <Text style={{ fontSize: 32 }}>{isVideo ? '🎬' : '🖼️'}</Text>
                      </View>
                    )}
                    {isVideo && (
                      <View
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          backgroundColor: 'rgba(0,0,0,0.25)',
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 30, color: '#ffffff' }}>▶</Text>
                      </View>
                    )}
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        backgroundColor: 'rgba(0,0,0,0.65)',
                        paddingHorizontal: 8,
                        paddingVertical: 5,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <View style={{ flex: 1, marginRight: 6 }}>
                        <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                          {att?.fileName || (isVideo ? 'Video' : 'Photo')}
                        </Text>
                        <Text style={{ color: '#ffffffcc', fontSize: 9 }}>
                          {sizeLabel} • {new Date(item.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => handleDownloadFile(att)}
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 3,
                          borderRadius: 8,
                          backgroundColor: colors.primary,
                        }}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: 'bold' }}>⬇</Text>
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )
        ) : mediaFilter === 'DOCS' ? (
          displayedMessages.length === 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
              <Text style={{ fontSize: 44, marginBottom: 10 }}>📄</Text>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.onSurface, textAlign: 'center' }}>
                {lang === 'bn' ? 'কোন ডকুমেন্ট পাওয়া যায়নি' : 'No documents found'}
              </Text>
              <Text style={{ fontSize: 13, color: colors.outline, textAlign: 'center', marginTop: 6, lineHeight: 18 }}>
                {lang === 'bn'
                  ? 'চ্যাটে শেয়ার করা পিডিএফ, প্রেসক্রিপশন ও পারিবারিক ফাইল এখানে তালিকাভুক্ত হবে।'
                  : 'PDFs, prescriptions, and important files shared in this chat will appear here.'}
              </Text>
            </View>
          ) : (
            <FlatList
              key="chat-docs-list-1"
              data={displayedMessages}
              keyExtractor={item => item.id}
              contentContainerStyle={{ padding: 12, gap: 10 }}
              renderItem={({ item }) => {
                const att = item.attachments?.[0];
                const sizeFormatted = att?.sizeBytes
                  ? att.sizeBytes > 1024 * 1024
                    ? `${(att.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                    : `${Math.round(att.sizeBytes / 1024)} KB`
                  : 'File';
                return (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() =>
                      handleOpenMedia(
                        att?.encryptedUri,
                        att?.fileName || 'Document',
                        'DOCUMENT',
                        att?.dataBase64
                      )
                    }
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      padding: 12,
                      backgroundColor: colors.surface,
                      borderRadius: colors.cardRadius || 12,
                      borderWidth: 1,
                      borderColor: colors.outlineVariant || (colors.primary + '25'),
                      elevation: 1,
                    }}
                  >
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        backgroundColor: colors.primaryContainer,
                        justifyContent: 'center',
                        alignItems: 'center',
                        marginRight: 12,
                      }}
                    >
                      <Text style={{ fontSize: 22 }}>📄</Text>
                    </View>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: colors.onSurface }} numberOfLines={1}>
                        {att?.fileName || 'Family Document'}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.outline, marginTop: 2 }}>
                        {sizeFormatted} • {new Date(item.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </Text>
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => handleDownloadFile(att)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 12,
                        backgroundColor: colors.primary,
                      }}
                    >
                      <Text style={{ fontSize: 12, color: colors.onPrimary || '#ffffff', fontWeight: '700' }}>
                        ⬇ {lang === 'bn' ? 'সেভ' : 'Save'}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              }}
            />
          )
        ) : mediaFilter === 'POLLS' ? (
          displayedMessages.length === 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
              <Text style={{ fontSize: 44, marginBottom: 10 }}>📊</Text>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.onSurface, textAlign: 'center' }}>
                {lang === 'bn' ? 'কোন পোল পাওয়া যায়নি' : 'No polls in this chat'}
              </Text>
              <Text style={{ fontSize: 13, color: colors.outline, textAlign: 'center', marginTop: 6, lineHeight: 18 }}>
                {lang === 'bn'
                  ? 'পারিবারিক সিদ্ধান্ত ও ভোটের সমস্ত পোল এখানে সহজে খুঁজে পাবেন।'
                  : 'All family decision polls will be organized here for easy voting and review.'}
              </Text>
            </View>
          ) : (
            <FlatList
              key="chat-polls-list-1"
              data={displayedMessages}
              keyExtractor={item => item.id}
              renderItem={renderItem}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
            />
          )
        ) : /* mediaFilter === 'ALL' */ messages.length === 0 ? (
          <View
            style={[styles.emptyContainer, { flex: 1, justifyContent: 'center', paddingHorizontal: 20 }]}
            onTouchStart={Keyboard.dismiss}
          >
            <View
              style={[
                styles.seasonalWelcomeCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.outline + '40',
                  borderTopColor: colors.primary,
                  borderTopWidth: 4,
                  borderBottomColor: colors.primary + '35',
                  borderBottomWidth: 2,
                  borderRadius: colors.cardRadius || 18,
                  shadowColor: colors.primary,
                  shadowOffset: { width: 0, height: 3 },
                  shadowOpacity: 0.16,
                  shadowRadius: 6,
                  elevation: colors.cardElevation || 3,
                  position: 'relative',
                  overflow: 'hidden',
                },
              ]}
            >
              {/* Corner Botanical Flourishes */}
              <View style={{ position: 'absolute', top: 8, left: 10 }} pointerEvents="none">
                <Text style={{ fontSize: 15, color: colors.primary + '65' }}>❀</Text>
              </View>
              <View style={{ position: 'absolute', top: 8, right: 10 }} pointerEvents="none">
                <Text style={{ fontSize: 15, color: colors.primary + '65' }}>✿</Text>
              </View>
              <View style={{ position: 'absolute', bottom: 8, left: 10 }} pointerEvents="none">
                <Text style={{ fontSize: 14, color: colors.primary + '45' }}>❖</Text>
              </View>
              <View style={{ position: 'absolute', bottom: 8, right: 10 }} pointerEvents="none">
                <Text style={{ fontSize: 14, color: colors.primary + '45' }}>❖</Text>
              </View>

              <View style={[styles.seasonalIconBadge, { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '30', borderWidth: 1 }]}>
                <Text style={styles.seasonalIconEmoji}>
                  {motif.emojis ? motif.emojis.split(' ').slice(0, 3).join(' ') : '🌸 ☀️ 🌿'}
                </Text>
              </View>

              {/* Cultural Alpona Decorative Motif Ribbon */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: 11, color: colors.primary + '75', letterSpacing: 3, fontWeight: '700' }}>
                  {`~ ৹ ~ ${colors.seasonalFlowerSymbol || '🌸'} ~ ৹ ~ ${colors.seasonalSymbol || '☀️'} ~ ৹ ~ ${colors.seasonalFruitSymbol || '🥭'} ~ ৹ ~`}
                </Text>
              </View>

              <Text style={[styles.seasonalCardTitle, { color: colors.primary }]}>
                {lang === 'bn' ? motif.nameBn : motif.nameEn}
              </Text>

              <Text style={[styles.seasonalCardTagline, { color: colors.onSurface }]}>
                {motif.tagline || (lang === 'bn' ? 'পারিবারিক গোপনীয় ভল্ট' : 'Private Family Vault')}
              </Text>

              {motif.bengaliMonths ? (
                <View style={[styles.seasonalMonthPill, { backgroundColor: colors.surfaceVariant, borderColor: colors.primary + '25', borderWidth: 1 }]}>
                  <Text style={[styles.seasonalMonthText, { color: colors.primary }]}>
                    🗓️ {motif.bengaliMonths}
                  </Text>
                </View>
              ) : null}

              <View style={[styles.seasonalDivider, { backgroundColor: colors.outline + '25' }]} />

              <Text style={[styles.seasonalCardSub, { color: colors.outline }]}>
                🔒 {lang === 'bn'
                  ? '১০০% জিরো-ক্লাউড ও লোকাল পি২পি এনক্রিপ্টেড। পরিবারের সদস্যদের নিরাপদ বার্তা পাঠান।'
                  : '100% Zero-Cloud & Local P2P E2EE. Send an encrypted message, photo, video, or file below.'}
              </Text>
            </View>
          </View>
        ) : (
          <FlatList
            key="chat-main-messages-1"
            ref={flatListRef}
            data={messages}
            keyExtractor={item => item.id}
            renderItem={renderItem}
            inverted={!searchQuery.trim()}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={20}
            maxToRenderPerBatch={10}
            windowSize={11}
            removeClippedSubviews={true}
          />
        )}

        {/* Collapsible Attachments Drawer (Smooth horizontal scrollable bar so all actions including Beam are 100% visible and accessible!) */}
        {showAttachmentsBar && (
          <View style={{ backgroundColor: colors.surface, borderTopColor: colors.primary + '30', borderTopWidth: 1, elevation: 3 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[
                styles.quickBar,
                {
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  alignItems: 'center',
                  paddingRight: 24,
                },
              ]}
              keyboardShouldPersistTaps="handled"
            >
              <TouchableOpacity
                style={[
                  styles.quickActionBtn,
                  {
                    backgroundColor: isRecordingVoice ? colors.error : (colors.surfaceVariant || colors.surface),
                    borderColor: isRecordingVoice ? colors.error : colors.primary + '35',
                    borderWidth: 1,
                    borderRadius: Math.round((colors.cardRadius || 14) * 0.7),
                  },
                ]}
                onPress={handleToggleVoiceNote}
              >
                <Text
                  style={[
                    styles.quickActionText,
                    { color: isRecordingVoice ? '#FFFFFF' : colors.onSurface, fontWeight: isRecordingVoice ? 'bold' : '600' },
                  ]}
                >
                  {isRecordingVoice
                    ? `⏹ ${lang === 'bn' ? 'রেকর্ডিং' : 'Recording'} (${Math.floor(voiceRecordDuration / 60)}:${(voiceRecordDuration % 60).toString().padStart(2, '0')})`
                    : `🎤 ${lang === 'bn' ? 'ভয়েস' : 'Voice'}`}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickActionBtn,
                  {
                    backgroundColor: colors.surfaceVariant || colors.surface,
                    borderColor: colors.primary + '35',
                    borderWidth: 1,
                    borderRadius: Math.round((colors.cardRadius || 14) * 0.7),
                  },
                ]}
                onPress={() => {
                  setShowAttachmentsBar(false);
                  handleSendPhoto();
                }}
              >
                <Text style={[styles.quickActionText, { color: colors.onSurface }]}>📷 {lang === 'bn' ? 'ছবি' : 'Photo'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickActionBtn,
                  {
                    backgroundColor: colors.surfaceVariant || colors.surface,
                    borderColor: colors.primary + '35',
                    borderWidth: 1,
                    borderRadius: Math.round((colors.cardRadius || 14) * 0.7),
                  },
                ]}
                onPress={() => {
                  setShowAttachmentsBar(false);
                  handleSendVideo();
                }}
              >
                <Text style={[styles.quickActionText, { color: colors.onSurface }]}>🎥 {lang === 'bn' ? 'ভিডিও' : 'Video'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickActionBtn,
                  {
                    backgroundColor: colors.surfaceVariant || colors.surface,
                    borderColor: colors.primary + '35',
                    borderWidth: 1,
                    borderRadius: Math.round((colors.cardRadius || 14) * 0.7),
                  },
                ]}
                onPress={() => {
                  setShowAttachmentsBar(false);
                  handleSendDocument();
                }}
              >
                <Text style={[styles.quickActionText, { color: colors.onSurface }]}>📄 {lang === 'bn' ? 'ফাইল' : 'File'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickActionBtn,
                  {
                    backgroundColor: colors.surfaceVariant || colors.surface,
                    borderColor: colors.primary + '35',
                    borderWidth: 1,
                    borderRadius: Math.round((colors.cardRadius || 14) * 0.7),
                  },
                ]}
                onPress={() => {
                  setShowAttachmentsBar(false);
                  setIsPollModalVisible(true);
                }}
              >
                <Text style={[styles.quickActionText, { color: colors.onSurface }]}>📊 {lang === 'bn' ? 'ভোট' : 'Poll'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickActionBtn,
                  {
                    backgroundColor: '#0284C7',
                    borderColor: '#38BDF8',
                    borderWidth: 1.5,
                    borderRadius: Math.round((colors.cardRadius || 14) * 0.7),
                    paddingHorizontal: 14,
                    shadowColor: '#0284C7',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.25,
                    shadowRadius: 4,
                    elevation: 3,
                  },
                ]}
                onPress={() => {
                  setShowAttachmentsBar(false);
                  handleOpenChatBeam();
                }}
              >
                <Text style={[styles.quickActionText, { color: '#FFFFFF', fontWeight: 'bold' }]}>⚡ {lang === 'bn' ? 'বিম (WiFi)' : 'Beam (P2P)'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}

        {/* Voice Recording Active Floating Pill */}
        {isRecordingVoice && (
          <View style={[styles.recordingIndicatorBar, { backgroundColor: colors.error, borderColor: '#FFFFFF', borderWidth: 1 }]}>
            <Text style={styles.recordingIndicatorText}>
              🔴 {lang === 'bn' ? 'ভয়েস রেকর্ড হচ্ছে...' : 'Recording Voice...'} ({Math.floor(voiceRecordDuration / 60)}:{(voiceRecordDuration % 60).toString().padStart(2, '0')})
            </Text>
            <TouchableOpacity onPress={handleToggleVoiceNote} style={styles.recordingStopBtn}>
              <Text style={styles.recordingStopBtnText}>⏹ {lang === 'bn' ? 'পাঠান' : 'Send'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Docked Reply Context Preview Banner */}
        {replyingToMessage && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.surfaceVariant || colors.surface,
              borderLeftWidth: 4,
              borderLeftColor: colors.primary,
              paddingVertical: 7,
              paddingHorizontal: 12,
              borderTopWidth: 1,
              borderTopColor: colors.outlineVariant || (colors.primary + '30'),
            }}
          >
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                ↩ {lang === 'bn' ? 'উত্তর দিচ্ছেন:' : 'Replying to'} {getSenderName(replyingToMessage.senderUserId)}
              </Text>
              <Text style={{ fontSize: 12, color: colors.onSurface, opacity: 0.85 }} numberOfLines={1}>
                {replyingToMessage.type === MessageType.POLL
                  ? (replyingToMessage.poll?.question || '📊 Poll')
                  : (replyingToMessage.content || (replyingToMessage.attachments?.[0]?.fileName || 'Media attachment'))}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setReplyingToMessage(null)}
              style={{ padding: 6, minHeight: 32, minWidth: 32, justifyContent: 'center', alignItems: 'center' }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={{ fontSize: 16, color: colors.outline, fontWeight: '700' }}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Composer - Crisp Elevated Clean Surface */}
        <View style={[styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.primary + '35', borderTopWidth: 1.5, elevation: 3 }]}>
          <TouchableOpacity
            style={[
              styles.attachToggleBtn,
              {
                backgroundColor: showAttachmentsBar ? colors.primary : colors.surfaceVariant,
                borderColor: colors.primary + '40',
                borderWidth: 1,
              },
            ]}
            onPress={() => setShowAttachmentsBar(prev => !prev)}
            accessibilityLabel="Toggle attachments drawer"
          >
            <Text style={{ fontSize: 18, color: showAttachmentsBar ? colors.onPrimary : colors.onSurface }}>
              {showAttachmentsBar ? '✕' : '📎'}
            </Text>
          </TouchableOpacity>

          <TextInput
            style={[
              styles.input,
              {
                color: colors.onSurface,
                borderColor: colors.primary + '55',
                backgroundColor: colors.surface,
                borderRadius: Math.round((colors.cardRadius || 14) * 1.5),
                borderWidth: 1.5,
              },
            ]}
            placeholder={t.chat.typeMessage}
            placeholderTextColor={colors.outline}
            value={inputText}
            onChangeText={setInputText}
            onFocus={() => {
              setIsInputFocused(true);
            }}
            onBlur={() => {
              setIsInputFocused(false);
            }}
            multiline
          />

          {inputText.trim() ? (
            <TouchableOpacity
              style={[styles.sendButton, { backgroundColor: colors.primary }]}
              onPress={() => {
                handleSend();
                setShowAttachmentsBar(false);
                Keyboard.dismiss();
              }}
            >
              <Text style={[styles.sendButtonText, { color: colors.onPrimary }]}>➔</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.sendButton,
                { backgroundColor: isRecordingVoice ? colors.error : colors.primary },
              ]}
              onPress={handleToggleVoiceNote}
              accessibilityLabel="Record voice note"
            >
              <Text style={[styles.sendButtonText, { color: colors.onPrimary, fontSize: 16 }]}>
                {isRecordingVoice ? '⏹' : '🎤'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Modern Dynamic Poll Creation Modal */}
        <Modal visible={isPollModalVisible} transparent animationType="slide" onRequestClose={() => setIsPollModalVisible(false)}>
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.outlineVariant || (colors.primary + '35'),
                  borderWidth: 1.5,
                  borderRadius: colors.cardRadius || 18,
                  maxHeight: '85%',
                  elevation: 8,
                },
              ]}
            >
              {/* Header */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: 22, marginRight: 8 }}>📊</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalTitle, { color: colors.onSurface, marginBottom: 2, fontSize: 18 }]}>
                    {lang === 'bn' ? 'পারিবারিক পোল তৈরি করুন' : 'Create Family Poll'}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.outline }}>
                    {lang === 'bn' ? 'পরিবারের সদস্যদের মতামত জানতে প্রশ্ন ও অপশন লিখুন' : 'Ask family members to vote on a decision'}
                  </Text>
                </View>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={{ marginVertical: 8 }}
              >
                {/* Question Input */}
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: 6, marginBottom: 4 }}>
                  ❓ {lang === 'bn' ? 'ভোটের প্রশ্ন' : 'Poll Question'}
                </Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    {
                      color: colors.onSurface,
                      backgroundColor: colors.surfaceVariant || (colors.primary + '08'),
                      borderColor: colors.outlineVariant || (colors.primary + '35'),
                      borderRadius: 12,
                      minHeight: 48,
                      fontSize: 15,
                    },
                  ]}
                  placeholder={lang === 'bn' ? 'প্রশ্ন লিখুন (যেমন: রাতের খাবারে কী রান্না হবে?)' : 'Question (e.g., Where should we eat?)'}
                  placeholderTextColor={colors.outline}
                  value={pollQuestion}
                  onChangeText={setPollQuestion}
                  multiline
                />

                {/* Dynamic Options List */}
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: 14, marginBottom: 6 }}>
                  📝 {lang === 'bn' ? 'বিকল্পসমূহ' : 'Options'}
                </Text>
                {pollOptions.map((opt, idx) => (
                  <View key={`opt-${idx}`} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 4 }}>
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: colors.primary + '20',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 8,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.primary }}>
                        {idx + 1}
                      </Text>
                    </View>
                    <TextInput
                      style={[
                        styles.modalInput,
                        {
                          flex: 1,
                          color: colors.onSurface,
                          backgroundColor: colors.surfaceVariant || (colors.primary + '08'),
                          borderColor: colors.outlineVariant || (colors.primary + '35'),
                          borderRadius: 12,
                          minHeight: 44,
                        },
                      ]}
                      placeholder={lang === 'bn' ? `বিকল্প ${idx + 1}` : `Option ${idx + 1}`}
                      placeholderTextColor={colors.outline}
                      value={opt}
                      onChangeText={val => {
                        const updated = [...pollOptions];
                        updated[idx] = val;
                        setPollOptions(updated);
                      }}
                    />
                    {pollOptions.length > 2 && (
                      <TouchableOpacity
                        style={{ padding: 8, marginLeft: 4 }}
                        onPress={() => {
                          const updated = pollOptions.filter((_, i) => i !== idx);
                          setPollOptions(updated);
                        }}
                      >
                        <Text style={{ fontSize: 16, color: colors.error, fontWeight: 'bold' }}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}

                {/* Add Option Button (up to 8 options) */}
                {pollOptions.length < 8 && (
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      marginTop: 6,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderStyle: 'dashed',
                      borderColor: colors.primary,
                      backgroundColor: colors.primary + '10',
                    }}
                    onPress={() => setPollOptions([...pollOptions, ''])}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary }}>
                      ➕ {lang === 'bn' ? 'আরও বিকল্প যোগ করুন' : 'Add Another Option'}
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Multiple Choices Toggle */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: colors.surfaceVariant || (colors.primary + '08'),
                    padding: 12,
                    borderRadius: 12,
                    marginTop: 14,
                    borderWidth: 1,
                    borderColor: pollAllowMultiple ? colors.primary : (colors.outlineVariant || 'transparent'),
                  }}
                  onPress={() => setPollAllowMultiple(!pollAllowMultiple)}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface }}>
                      ☑️ {lang === 'bn' ? 'একাধিক উত্তর অনুমোদিত' : 'Allow Multiple Answers'}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.outline, marginTop: 2 }}>
                      {lang === 'bn'
                        ? 'পরিবারের সদস্যরা ১টির বেশি বিকল্পে ভোট দিতে পারবেন'
                        : 'Family members can select more than one option'}
                    </Text>
                  </View>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      borderWidth: 2,
                      borderColor: colors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: pollAllowMultiple ? colors.primary : 'transparent',
                    }}
                  >
                    {pollAllowMultiple ? <Text style={{ color: colors.onPrimary, fontSize: 13, fontWeight: 'bold' }}>✓</Text> : null}
                  </View>
                </TouchableOpacity>
                {/* Poll Duration / Deadline Selector */}
                <View style={{ marginTop: 14 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface, marginBottom: 6 }}>
                    ⏱️ {lang === 'bn' ? 'ভোটের সময়সীমা (ঐচ্ছিক)' : 'Poll Deadline (Optional)'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      { label: lang === 'bn' ? 'সীমাহীন' : 'No limit', value: null },
                      { label: lang === 'bn' ? '১ ঘণ্টা' : '1 Hour', value: 60 },
                      { label: lang === 'bn' ? '৪ ঘণ্টা' : '4 Hours', value: 240 },
                      { label: lang === 'bn' ? '২৪ ঘণ্টা' : '24 Hours', value: 1440 },
                    ].map(dur => {
                      const isSelected = pollDurationMinutes === dur.value;
                      return (
                        <TouchableOpacity
                          key={String(dur.value)}
                          activeOpacity={0.75}
                          onPress={() => setPollDurationMinutes(dur.value)}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 12,
                            backgroundColor: isSelected ? colors.primary + '25' : (colors.surfaceVariant || colors.surface),
                            borderWidth: 1.5,
                            borderColor: isSelected ? colors.primary : (colors.outlineVariant || 'transparent'),
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: isSelected ? '700' : '500',
                              color: isSelected ? colors.primary : colors.onSurface,
                            }}
                          >
                            {dur.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </ScrollView>

              {/* Action Buttons */}
              <View style={[styles.modalActionRow, { marginTop: 12 }]}>
                <TouchableOpacity
                  style={[styles.cancelBtn, { paddingHorizontal: 16, paddingVertical: 10 }]}
                  onPress={() => {
                    setIsPollModalVisible(false);
                    setPollQuestion('');
                    setPollOptions(['', '']);
                    setPollAllowMultiple(false);
                    setPollDurationMinutes(null);
                  }}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.outline, fontSize: 14, fontWeight: '600' }]}>{t.common.cancel}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: 12,
                      paddingHorizontal: 20,
                      paddingVertical: 11,
                      elevation: 2,
                    },
                  ]}
                  onPress={handleCreatePoll}
                >
                  <Text style={[styles.submitBtnText, { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 }]}>
                    📊 {lang === 'bn' ? 'পোল তৈরি করুন' : 'Create Poll'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

                        {/* Private Direct Member & Peer Selector Modal */}
        <Modal
          visible={isMemberSelectorVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setIsMemberSelectorVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline, maxHeight: '80%' }]}>
              <View style={styles.modalHeaderRow}>
                <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                  👥 {lang === 'bn' ? 'সদস্য বা পিয়ার নির্বাচন করুন' : 'Select Member or Peer'}
                </Text>
                <TouchableOpacity onPress={() => setIsMemberSelectorVisible(false)} style={styles.modalCloseBtn}>
                  <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.modalSubDescription, { color: colors.outline }]}>
                {lang === 'bn'
                  ? 'সরাসরি এন্ড-টু-এন্ড এনক্রিপ্টেড ১-অন-১ চ্যাট ও কলের জন্য নির্বাচন করুন।'
                  : 'Start a direct end-to-end encrypted 1-on-1 private chat or secure call.'}
              </Text>

              <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 12 }}>
                {contactList.length === 0 ? (
                  <View style={{ padding: 24, alignItems: 'center' }}>
                    <Text style={{ fontSize: 32, marginBottom: 8 }}>🔍</Text>
                    <Text style={{ color: colors.onSurface, fontWeight: 'bold', fontSize: 15 }}>
                      {lang === 'bn' ? 'কোনো সদস্য পাওয়া যায়নি' : 'No Other Members Found'}
                    </Text>
                    <Text style={{ color: colors.outline, textAlign: 'center', marginTop: 4, fontSize: 13 }}>
                      {lang === 'bn'
                        ? 'আপনার পরিবারের অন্য ডিভাইস যুক্ত করতে আমন্ত্রণ কোড শেয়ার করুন।'
                        : 'Share an invite code with family members to connect their devices over LAN.'}
                    </Text>
                  </View>
                ) : (
                  contactList.map((contact, idx) => (
                    <TouchableOpacity
                      key={contact.id || idx}
                      style={[
                        styles.contactRow,
                        { backgroundColor: colors.surfaceVariant, borderColor: colors.outline },
                      ]}
                      onPress={async () => {
                        try {
                          const conv = await services.chat.getOrCreateDirectConversation(contact.id, contact.name);
                          setSelectedPeer({ id: contact.id, name: contact.name, isOnline: contact.isOnline });
                          setActiveConvId(conv.id);
                          setIsMemberSelectorVisible(false);
                          await loadMessages(conv.id);
                        } catch (err: any) {
                          Alert.alert('Error', err.message || 'Could not open conversation');
                        }
                      }}
                    >
                      <View style={[styles.contactAvatar, { backgroundColor: colors.primary }]}>
                        <Text style={[styles.contactAvatarText, { color: colors.onPrimary }]}>
                          {contact.name ? contact.name.charAt(0).toUpperCase() : 'F'}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.contactName, { color: colors.onSurface }]}>
                          {contact.name}
                        </Text>
                        <Text style={[styles.contactMeta, { color: colors.outline }]}>
                          {contact.nickname ? `${contact.nickname} • ` : ''}
                          {contact.isOnline ? (lang === 'bn' ? '🟢 ওয়াই-ফাই সক্রিয়' : '🟢 Online on LAN') : '🔒 E2EE P2P'}
                        </Text>
                      </View>
                      <Text style={{ color: colors.primary, fontWeight: 'bold', fontSize: 16 }}>→</Text>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, marginTop: 14 }]}
                onPress={() => setIsMemberSelectorVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: colors.onSurface, textAlign: 'center' }]}>
                  {t.common.cancel}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

                        {/* In-App File Explorer Modal */}
        <Modal
          visible={isFilePickerModalVisible}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setIsFilePickerModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.outline, maxHeight: '82%' }]}>
              <View style={styles.modalHeaderRow}>
                <View>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    📄 {lang === 'bn' ? 'ফাইল ও ডকুমেন্ট নির্বাচন করুন' : 'Select In-App Document'}
                  </Text>
                  <Text style={[styles.modalSubDescription, { color: colors.outline }]}>
                    {lang === 'bn' ? 'ডিভাইসের ডাউনলোড ও ডকুমেন্টস ফোল্ডার' : 'Local device Downloads & Documents folder'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setIsFilePickerModalVisible(false)}
                  style={styles.modalCloseBtn}
                >
                  <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* Search Bar */}
              <TextInput
                style={[styles.modalInput, { backgroundColor: colors.surfaceVariant, color: colors.onSurface, borderColor: colors.outline, marginBottom: 10 }]}
                placeholder={lang === 'bn' ? 'ফাইল খুঁজুন...' : 'Search file name...'}
                placeholderTextColor={colors.outline}
                value={fileFilterQuery}
                onChangeText={setFileFilterQuery}
              />

              <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
                {isLoadingFiles ? (
                  <View style={{ padding: 24, alignItems: 'center' }}>
                    <Text style={{ color: colors.outline }}>
                      {lang === 'bn' ? 'ফাইল লোড হচ্ছে...' : 'Scanning device storage...'}
                    </Text>
                  </View>
                ) : (
                  (() => {
                    const filtered = inAppFiles.filter(f =>
                      !fileFilterQuery.trim() || f.name.toLowerCase().includes(fileFilterQuery.toLowerCase().trim())
                    );
                    if (filtered.length === 0) {
                      return (
                        <View style={{ padding: 24, alignItems: 'center' }}>
                          <Text style={{ fontSize: 32, marginBottom: 8 }}>📂</Text>
                          <Text style={{ color: colors.outline, textAlign: 'center' }}>
                            {lang === 'bn' ? 'কোনো ফাইল পাওয়া যায়নি।' : 'No files found in storage.'}
                          </Text>
                        </View>
                      );
                    }
                    return filtered.map((file, idx) => (
                      <TouchableOpacity
                        key={file.uri || idx}
                        style={[styles.contactRow, { backgroundColor: colors.surfaceVariant, borderColor: colors.outline }]}
                        onPress={() => handleSelectInAppFile(file)}
                      >
                        <View style={[styles.contactAvatar, { backgroundColor: colors.primary + '22' }]}>
                          <Text style={{ fontSize: 20 }}>{getFileIcon(file.name)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.contactName, { color: colors.onSurface }]} numberOfLines={1}>
                            {file.name}
                          </Text>
                          <Text style={[styles.contactMeta, { color: colors.outline }]}>
                            {formatFileSize(file.size)} • {new Date(file.lastModified).toLocaleDateString()}
                          </Text>
                        </View>
                        <Text style={{ color: colors.primary, fontWeight: 'bold', fontSize: 14 }}>→</Text>
                      </TouchableOpacity>
                    ));
                  })()
                )}
              </ScrollView>

              {/* System SAF Browser Option */}
              <TouchableOpacity
                style={[styles.submitBtn, { backgroundColor: colors.surfaceVariant, marginTop: 10, borderColor: colors.primary, borderWidth: 1 }]}
                onPress={handlePickDocumentNative}
              >
                <Text style={[styles.submitBtnText, { color: colors.primary, textAlign: 'center' }]}>
                  📁 {lang === 'bn' ? 'সিস্টেম স্টোরেজ ব্রাউজার খুলুন...' : 'Browse Android System Storage...'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, marginTop: 8 }]}
                onPress={() => setIsFilePickerModalVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: colors.onSurface, textAlign: 'center' }]}>
                  {t.common.cancel}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

                        {/* Fullscreen Media Viewer Modal */}
        <Modal
          visible={!!previewMedia}
          transparent={false}
          animationType="fade"
          onRequestClose={() => setPreviewMedia(null)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: '#000000' }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 16,
                paddingVertical: 12,
                backgroundColor: 'rgba(0,0,0,0.85)',
              }}
            >
              <TouchableOpacity
                onPress={() => setPreviewMedia(null)}
                style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)' }}
              >
                <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '700' }}>✕ {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}</Text>
              </TouchableOpacity>
              <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '600', maxWidth: '50%' }} numberOfLines={1}>
                {previewMedia?.name || 'Media Preview'}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  if (previewMedia) {
                    handleDownloadFile({ fileName: previewMedia.name, encryptedUri: previewMedia.uri });
                  }
                }}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#0284C7' }}
              >
                <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>
                  ⬇ {lang === 'bn' ? 'ডাউনলোড' : 'Download'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 8 }}>
              {previewMedia?.type === 'IMAGE' && previewMedia.uri ? (
                <View style={{ width: '100%', height: '100%', position: 'relative' }}>
                  <Image
                    source={{ uri: previewMedia.uri }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="contain"
                    onError={() => {
                      Alert.alert(
                        lang === 'bn' ? 'ছবি প্রদর্শনে ত্রুটি' : 'Image Display Error',
                        lang === 'bn'
                          ? 'ছবিটি এখনও ডিভাইসে সম্পূর্ণ ডাউনলোড হয়নি বা স্থানান্তর হচ্ছে।'
                          : 'Image file is still transferring or unavailable.'
                      );
                      setPreviewMedia(null);
                    }}
                  />
                  <TouchableOpacity
                    onPress={() => handleDownloadFile({ fileName: previewMedia.name, encryptedUri: previewMedia.uri })}
                    style={{
                      position: 'absolute',
                      bottom: 24,
                      alignSelf: 'center',
                      backgroundColor: '#0284C7',
                      paddingHorizontal: 24,
                      paddingVertical: 12,
                      borderRadius: 24,
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.4,
                      shadowRadius: 4,
                      elevation: 4,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>
                      ⬇ {lang === 'bn' ? 'ছবিটি ডাউনলোড করুন' : 'Download Photo to Device'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{ alignItems: 'center', padding: 24 }}>
                  <Text style={{ fontSize: 64, marginBottom: 16 }}>
                    {previewMedia?.type === 'VIDEO' ? '🎬' : '📄'}
                  </Text>
                  <Text style={{ color: '#ffffff', fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 8 }}>
                    {previewMedia?.name}
                  </Text>
                  <Text style={{ color: '#aaaaaa', fontSize: 12, textAlign: 'center', marginBottom: 24, paddingHorizontal: 16 }}>
                    {previewMedia?.uri}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      if (previewMedia?.uri) {
                        if (previewMedia.type === 'VIDEO') {
                          NativeModules.NativeStorageModule?.playVideoInApp?.(previewMedia.uri, previewMedia.name);
                        } else {
                          NativeModules.NativeStorageModule?.viewDocumentInApp?.(previewMedia.uri, previewMedia.name);
                        }
                        setPreviewMedia(null);
                      }
                    }}
                    style={{ backgroundColor: colors.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 24 }}
                  >
                    <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 15 }}>
                      {lang === 'bn' ? 'অ্যাপে সম্পূর্ণ দেখুন' : 'View Full File in App'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      if (previewMedia) {
                        handleDownloadFile({ fileName: previewMedia.name, encryptedUri: previewMedia.uri });
                      }
                    }}
                    style={{
                      backgroundColor: '#0284C7',
                      paddingHorizontal: 24,
                      paddingVertical: 12,
                      borderRadius: 24,
                      marginTop: 12,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>
                      ⬇ {lang === 'bn' ? 'ডিভাইসে ডাউনলোড করুন' : 'Download File to Device'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </SafeAreaView>
        </Modal>

        {/* Calendar Date Jump Modal */}
        <Modal visible={isDateJumpModalVisible} transparent animationType="fade" onRequestClose={() => setIsDateJumpModalVisible(false)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.primary, maxHeight: '80%' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 22, marginRight: 8 }}>📅</Text>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'তারিখ অনুযায়ী জাম্প করুন' : 'Jump to Calendar Date'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setIsDateJumpModalVisible(false)} style={{ padding: 6 }}>
                  <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={{ fontSize: 12, color: colors.outline, marginBottom: 14 }}>
                {lang === 'bn'
                  ? 'চ্যাট হিস্ট্রির যে কোনো তারিখে সরাসরি স্ক্রোল করতে একটি দিন বেছে নিন:'
                  : 'Select an active conversation date to jump directly to its first message:'}
              </Text>

              <ScrollView showsVerticalScrollIndicator={false}>
                {messageDates.length === 0 ? (
                  <View style={{ padding: 24, alignItems: 'center' }}>
                    <Text style={{ fontSize: 32, marginBottom: 8 }}>📅</Text>
                    <Text style={{ color: colors.outline, textAlign: 'center' }}>
                      {lang === 'bn' ? 'কোনো মেসেজ হিস্ট্রি পাওয়া যায়নি।' : 'No messages found in history.'}
                    </Text>
                  </View>
                ) : (
                  messageDates.map(d => (
                    <TouchableOpacity
                      key={d.dateStr}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: colors.surfaceVariant,
                        padding: 12,
                        borderRadius: 12,
                        marginBottom: 8,
                        borderWidth: 1,
                        borderColor: colors.outlineVariant || (colors.primary + '20'),
                      }}
                      onPress={() => handleJumpToDate(d.firstMsgId)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                        <Text style={{ fontSize: 16, marginRight: 10 }}>🗓️</Text>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: colors.onSurface }}>
                          {d.label}
                        </Text>
                      </View>
                      <View style={{ backgroundColor: colors.primary + '20', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                          {d.count} {d.count === 1 ? (lang === 'bn' ? 'বার্তা' : 'msg') : (lang === 'bn' ? 'বার্তা' : 'msgs')}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, marginTop: 12 }]}
                onPress={() => setIsDateJumpModalVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Sender Filter Modal */}
        <Modal visible={isSenderFilterModalVisible} transparent animationType="fade" onRequestClose={() => setIsSenderFilterModalVisible(false)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.primary, maxHeight: '80%' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 22, marginRight: 8 }}>👤</Text>
                  <Text style={[styles.modalHeaderTitle, { color: colors.onSurface }]}>
                    {lang === 'bn' ? 'প্রেরক অনুযায়ী ফিল্টার' : 'Filter by Sender'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setIsSenderFilterModalVisible(false)} style={{ padding: 6 }}>
                  <Text style={{ fontSize: 18, color: colors.outline }}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={{ fontSize: 12, color: colors.outline, marginBottom: 14 }}>
                {lang === 'bn'
                  ? 'পরিবারের নির্দিষ্ট সদস্যের পাঠানো বার্তাগুলো আলাদাভাবে দেখতে নির্বাচন করুন:'
                  : 'Select a family member to isolate and view only their sent messages:'}
              </Text>

              <ScrollView showsVerticalScrollIndicator={false}>
                {/* All Members Option */}
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: selectedSenderId === null ? (colors.primary + '20') : colors.surfaceVariant,
                    padding: 12,
                    borderRadius: 12,
                    marginBottom: 8,
                    borderWidth: 1.5,
                    borderColor: selectedSenderId === null ? colors.primary : (colors.outlineVariant || (colors.primary + '20')),
                  }}
                  onPress={() => {
                    setSelectedSenderId(null);
                    setIsSenderFilterModalVisible(false);
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, marginRight: 10 }}>👥</Text>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: colors.onSurface }}>
                      {lang === 'bn' ? 'সকল পরিবারের সদস্য' : 'All Family Members'}
                    </Text>
                  </View>
                  {selectedSenderId === null ? (
                    <Text style={{ fontSize: 14, color: colors.primary, fontWeight: '800' }}>✓</Text>
                  ) : null}
                </TouchableOpacity>

                {/* Individual Members */}
                {allFamilyMembersList.map(member => {
                  const isSelected = selectedSenderId === member.id;
                  const memberMsgCount = messages.filter(m => m.senderUserId === member.id && !m.isDeletedLocally).length;
                  return (
                    <TouchableOpacity
                      key={member.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: isSelected ? (colors.primary + '20') : colors.surfaceVariant,
                        padding: 12,
                        borderRadius: 12,
                        marginBottom: 8,
                        borderWidth: 1.5,
                        borderColor: isSelected ? colors.primary : (colors.outlineVariant || (colors.primary + '20')),
                      }}
                      onPress={() => {
                        setSelectedSenderId(member.id);
                        setIsSenderFilterModalVisible(false);
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                        <Text style={{ fontSize: 18, marginRight: 10 }}>
                          {member.id === currentUserId ? '⭐' : '👤'}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.onSurface }}>
                            {member.name} {member.id === currentUserId ? (lang === 'bn' ? '(আপনি)' : '(You)') : ''}
                          </Text>
                          <Text style={{ fontSize: 11, color: colors.outline, marginTop: 1 }}>
                            {memberMsgCount} {memberMsgCount === 1 ? (lang === 'bn' ? 'বার্তা' : 'message') : (lang === 'bn' ? 'বার্তা' : 'messages')}
                          </Text>
                        </View>
                      </View>
                      {isSelected ? (
                        <Text style={{ fontSize: 14, color: colors.primary, fontWeight: '800' }}>✓</Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceVariant, marginTop: 12 }]}
                onPress={() => setIsSenderFilterModalVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* High-Speed Wi-Fi Direct File Beam Modal (Point-to-Point Local Send) */}
        <Modal visible={isBeamModalVisible} transparent animationType="slide" onRequestClose={() => !isBeaming && setIsBeamModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <View style={[styles.beamModalCard, { backgroundColor: colors.surface }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <Text style={[styles.modalTitle, { color: colors.onSurface, marginBottom: 0 }]}>
                  ⚡ {lang === 'bn' ? 'ওয়াই-ফাই ডিরেক্ট ফাইল বিম' : 'Wi-Fi Direct File Beam'}
                </Text>
                <TouchableOpacity onPress={() => !isBeaming && setIsBeamModalVisible(false)}>
                  <Text style={{ fontSize: 18, color: colors.outline, fontWeight: '700' }}>✕</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.beamSpeedBadge, { backgroundColor: '#E0F2FE', borderColor: '#0284C7', borderWidth: 1 }]}>
                <Text style={{ fontSize: 12, color: '#0369A1', fontWeight: '700' }}>
                  🚀 {lang === 'bn' ? 'জিরো ডাটা খরচ • ৫০-১০০ এমবিপিএস গতি' : 'Zero Mobile Data • 50-100 Mbps Local Hotspot'}
                </Text>
                <Text style={{ fontSize: 11, color: '#0284C7', marginTop: 2 }}>
                  {lang === 'bn'
                    ? 'লোকাল ওয়াই-ফাই বা হটস্পট ব্যবহার করে ৪কে ভিডিও ও ভারী ফাইল সরাসরি ডিভাইসে পাঠান।'
                    : 'Direct point-to-point hardware transmission for large 4K family videos and files.'}
                </Text>
              </View>

              <Text style={[styles.fieldLabel, { color: colors.onSurface, fontWeight: '700', marginTop: 12 }]}>
                {lang === 'bn' ? 'ফাইল:' : 'Item to Beam:'}
              </Text>
              <View style={[styles.beamFileBox, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.onSurface }} numberOfLines={1}>
                  📄 {beamSelectedFile?.fileName || 'Selected File'}
                </Text>
                <Text style={{ fontSize: 11, color: colors.outline, marginTop: 2 }}>
                  Size: {((beamSelectedFile?.fileSize || 0) / (1024 * 1024)).toFixed(1)} MB • Direct TCP Streaming
                </Text>
              </View>

              <Text style={[styles.fieldLabel, { color: colors.onSurface, fontWeight: '700', marginTop: 12 }]}>
                {lang === 'bn' ? 'নিকটবর্তী পরিবার ডিভাইস নির্বাচন করুন:' : 'Select Nearby Family Peer:'}
              </Text>

              {nearbyBeamPeers.length === 0 ? (
                <View style={[styles.beamNoPeersBox, { backgroundColor: colors.surfaceVariant }]}>
                  <Text style={{ fontSize: 24, textAlign: 'center' }}>📡</Text>
                  <Text style={{ fontSize: 13, color: colors.onSurface, textAlign: 'center', fontWeight: '700', marginTop: 6 }}>
                    {lang === 'bn' ? 'কোনো ডিভাইস পাওয়া যায়নি' : 'Scanning for Nearby Devices...'}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.outline, textAlign: 'center', marginTop: 2 }}>
                    {lang === 'bn'
                      ? 'অন্য ডিভাইসটিতে FamilyVault চালু রাখুন এবং একই ওয়াই-ফাই বা হটস্পটে সংযুক্ত থাকুন।'
                      : 'Ensure the other family member has FamilyVault open on the same Wi-Fi or mobile hotspot.'}
                  </Text>
                </View>
              ) : (
                <ScrollView style={{ maxHeight: 160, marginVertical: 8 }}>
                  {nearbyBeamPeers.map(p => {
                    const isSelected = beamTargetPeer?.peerId === p.peerId || beamTargetPeer?.ip === p.ip;
                    return (
                      <TouchableOpacity
                        key={p.peerId}
                        style={[
                          styles.beamPeerRow,
                          {
                            backgroundColor: isSelected ? (colors.primaryContainer || '#E0F2FE') : colors.surfaceVariant,
                            borderColor: isSelected ? colors.primary : colors.outline + '40',
                            borderWidth: 1.5,
                          },
                        ]}
                        onPress={() => setBeamTargetPeer(p)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.onSurface }}>
                            📱 {p.deviceName || (p as any).userName || 'Family Member Device'}
                          </Text>
                          <Text style={{ fontSize: 11, color: colors.outline }}>
                            IP: {p.ip} • Port: {p.tcpPort || 45680}
                          </Text>
                        </View>
                        {isSelected ? (
                          <Text style={{ fontSize: 14, color: colors.primary, fontWeight: 'bold' }}>✓</Text>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* Live Progress Bar when Beaming */}
              {isBeaming && beamProgress && (
                <View style={{ marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: colors.surfaceVariant }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                      ⚡ Beaming: {beamProgress.percentage}%
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#16A34A' }}>
                      {beamProgress.speedMbps} MB/s
                    </Text>
                  </View>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.outline + '40', overflow: 'hidden' }}>
                    <View
                      style={{
                        width: `${Math.min(100, Math.max(5, beamProgress.percentage))}%`,
                        height: '100%',
                        backgroundColor: colors.primary,
                        borderRadius: 4,
                      }}
                    />
                  </View>
                  <Text style={{ fontSize: 11, color: colors.outline, marginTop: 4, textAlign: 'center' }}>
                    {((beamProgress.bytesTransferred || 0) / (1024 * 1024)).toFixed(1)} MB / {((beamProgress.totalBytes || 1) / (1024 * 1024)).toFixed(1)} MB
                  </Text>
                </View>
              )}

              <View style={[styles.modalActionRow, { marginTop: 16 }]}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  disabled={isBeaming}
                  onPress={() => setIsBeamModalVisible(false)}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.outline }]}>{lang === 'bn' ? 'বাতিল' : 'Cancel'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: isBeaming ? '#94A3B8' : '#0284C7' },
                  ]}
                  disabled={isBeaming || nearbyBeamPeers.length === 0}
                  onPress={handleStartChatBeam}
                >
                  <Text style={[styles.submitBtnText, { color: '#FFFFFF' }]}>
                    {isBeaming
                      ? (lang === 'bn' ? 'বিম হচ্ছে...' : 'Beaming...')
                      : (lang === 'bn' ? '⚡ বিম শুরু করুন' : '⚡ Start Beam')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

                      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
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
  fieldLabel: {
    fontSize: 13,
    marginBottom: 4,
  },
  convHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
  },
  convTabs: {
    flexDirection: 'row',
    gap: 12,
  },
  convTab: {
    paddingVertical: 10,
    paddingHorizontal: 6,
    minHeight: 44,
    justifyContent: 'center',
  },
  convTabText: {
    fontSize: 13,
    fontWeight: '700',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  callHeaderBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callHeaderIcon: {
    fontSize: 16,
  },
  starFilterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  starFilterText: {
    fontSize: 13,
    fontWeight: '700',
  },
  searchBox: {
    padding: 6,
    marginHorizontal: 12,
    marginTop: 6,
    borderRadius: 8,
  },
  searchInput: {
    fontSize: 13,
    padding: 8,
    minHeight: 36,
  },
  listContent: {
    padding: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: 10,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
  },
  seasonalWelcomeCard: {
    alignItems: 'center',
    padding: 24,
    borderWidth: 1,
    width: '100%',
  },
  seasonalIconBadge: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 24,
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonalIconEmoji: {
    fontSize: 26,
    letterSpacing: 4,
  },
  seasonalCardTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
    textAlign: 'center',
  },
  seasonalCardTagline: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
    lineHeight: 18,
  },
  seasonalMonthPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    marginBottom: 10,
  },
  seasonalMonthText: {
    fontSize: 11,
    fontWeight: '700',
  },
  seasonalDivider: {
    width: '80%',
    height: 1,
    marginVertical: 10,
  },
  seasonalCardSub: {
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
  },
  messageBubble: {
    maxWidth: '82%',
    padding: 12,
    borderRadius: 16,
    marginVertical: 4,
  },
  myBubble: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 2,
  },
  theirBubble: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 4,
  },
  pinText: {
    fontSize: 10,
    fontWeight: '700',
  },
  starText: {
    fontSize: 10,
    fontWeight: '700',
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  pollContainer: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.1)',
  },
  pollQuestion: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 8,
  },
  pollOptionBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 6,
    minHeight: 44,
    alignItems: 'center',
  },
  pollOptionText: {
    fontSize: 13,
  },
  pollVoteCount: {
    fontSize: 12,
    fontWeight: '700',
  },
  bubbleFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 4,
  },
  timestamp: {
    fontSize: 10,
  },
  reactionRow: {
    flexDirection: 'row',
    marginTop: 6,
    gap: 8,
    alignItems: 'center',
  },
  reactBtn: {
    padding: 4,
    minHeight: 28,
    minWidth: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickBar: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  quickActionBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  composer: {
    flexDirection: 'row',
    padding: 8,
    alignItems: 'center',
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 100,
    minHeight: 44,
  },
  attachToggleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  sendButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 14,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 44,
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 16,
    gap: 12,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontWeight: '700',
  },
  submitBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  submitBtnText: {
    fontWeight: '700',
  },
  imageCard: {
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 6,
  },
  imagePlaceholder: {
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  mediaTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  mediaSub: {
    fontSize: 11,
    marginTop: 2,
  },
  voiceNoteWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 20,
    marginBottom: 6,
    gap: 10,
  },
  voicePlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  voicePlayIcon: {
    fontSize: 13,
    marginLeft: 2,
  },
  waveFormWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  waveBars: {
    fontSize: 16,
    letterSpacing: 2,
    fontWeight: '900',
  },
  voiceDuration: {
    fontSize: 11,
    fontWeight: '700',
  },
  docWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    marginBottom: 6,
    gap: 10,
  },
  docIcon: {
    fontSize: 26,
  },
  docMeta: {
    flex: 1,
  },
  docName: {
    fontSize: 13,
    fontWeight: '700',
  },
  docSize: {
    fontSize: 11,
    marginTop: 2,
  },
  deliveryStatusText: {
    fontSize: 11,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  backToGroupBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  backToGroupText: {
    fontSize: 12,
    fontWeight: '700',
  },
  directPeerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  directPeerSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  switchPeerBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  switchPeerText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  modalHeaderTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalCloseBtn: {
    padding: 4,
    minHeight: 36,
    minWidth: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubDescription: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 8,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    gap: 12,
  },
  contactAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contactAvatarText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  contactName: {
    fontSize: 14,
    fontWeight: '700',
  },
  contactMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  modalCancelBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  tapToViewPill: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  tapToViewText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  recordingIndicatorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginHorizontal: 12,
    marginBottom: 6,
    elevation: 3,
  },
  recordingIndicatorText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  recordingStopBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  recordingStopBtnText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '800',
  },
});
