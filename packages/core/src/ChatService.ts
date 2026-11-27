import {
  IConversationRepository,
  IMessageRepository,
  IDeviceRepository,
  IUserRepository,
  IFamilyRepository,
  ITransportPort,
  ICryptoPort,
  Conversation,
  ConversationType,
  Message,
} from '@familyvault/domain';
import {
  UUID,
  MessageType,
  MessageDeliveryStatus,
} from '@familyvault/shared-types';
import { EnvelopePacker } from '@familyvault/protocol';
import { base64ToBytes, bytesToBase64 } from '@familyvault/crypto';

function generateCryptoMessageId(): string {
  const ts = Date.now();
  let randHex = '';
  const gCrypto = typeof crypto !== 'undefined' ? crypto : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : null);
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    gCrypto.getRandomValues(bytes);
    randHex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  } else {
    randHex = ((ts ^ 0x123456 ^ (Math.floor(Math.random() * 0xffffff))) & 0xffffff).toString(16);
  }
  return `msg-${ts}-${randHex}`;
}

/**
 * Unicode-aware string slicing that respects surrogate pairs (emojis, complex scripts).
 */
function unicodeSlice(text: string, maxLen = 40): string {
  if (!text) return '';
  return [...text].slice(0, maxLen).join('');
}

function getNativeStorage(): any {
  try {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : typeof global !== 'undefined' ? (global as any) : null;
    if (g?.NativeModules?.NativeStorageModule) {
      return g.NativeModules.NativeStorageModule;
    }
    const RN = typeof require !== 'undefined' ? require('react-native') : null;
    if (RN?.NativeModules?.NativeStorageModule) {
      return RN.NativeModules.NativeStorageModule;
    }
  } catch {}
  return null;
}

export class ChatService {
  private messageChangeListeners: ((convId: UUID) => void)[] = [];
  private newMsgListeners: ((msg: Message) => void)[] = [];
  private currentDevice: any = null;
  private deviceLoaded: Promise<void>;
  private deviceLoadedResolve!: () => void;
  private familyId = 'family-default-vault';
  private deliveryTimeoutTimers = new Map<string, any>();
  private recentReceivedFiles = new Map<string, string>();
  private processedMessageIds = new Set<string>();
  private processedPacketFingerprints = new Set<string>();
  private lastNotificationTime = new Map<string, number>();
  private notifiedMessageIds = new Set<string>();
  private pendingOutboxMessageIds = new Set<string>();
  private outboxRetryAttempts = new Map<string, { count: number; lastAttempt: number }>();
  private lastPeerDiscoveryFlush = 0;
  private outboxFlushInterval: any = null;
  private isFlushingOutbox = false;
  private conversationKeyCache = new Map<string, Uint8Array>();

  constructor(
    private readonly convRepo: IConversationRepository,
    private readonly msgRepo: IMessageRepository,
    private readonly deviceRepo: IDeviceRepository,
    private readonly userRepo: IUserRepository,
    private readonly transport: ITransportPort,
    private readonly crypto?: ICryptoPort,
    private readonly familyRepo?: IFamilyRepository
  ) {
    this.deviceLoaded = new Promise<void>(resolve => {
      this.deviceLoadedResolve = resolve;
    });
    this.initDeviceAndFamily();

    // Listen for inbound encrypted P2P packets
    this.transport.onPacketReceived(this.handleInboundPacket.bind(this));

    // Listen for incoming streamed files (FV.txt Section 42 & 32)
    if (typeof (this.transport as any).onFileReceived === 'function') {
      (this.transport as any).onFileReceived(this.handleInboundFile.bind(this));
    }

    // Start store-and-forward outbox processor
    this.startOutboxWorker();

    // When peers are discovered, flush pending outbox messages throttled to once every 25s
    if (typeof (this.transport as any).onPeerDiscovered === 'function') {
      (this.transport as any).onPeerDiscovered(() => {
        const now = Date.now();
        if (now - this.lastPeerDiscoveryFlush > 25000) {
          this.lastPeerDiscoveryFlush = now;
          this.flushOutbox().catch(() => {});
        }
      });
    }

    // When relay connection status changes to CONNECTED, flush outbox
    if (typeof (this.transport as any).onRelayStatusChanged === 'function') {
      (this.transport as any).onRelayStatusChanged((status: string) => {
        if (status === 'CONNECTED') {
          this.flushOutbox().catch(() => {});
        }
      });
    }
  }

  private startOutboxWorker(): void {
    if (this.outboxFlushInterval) {
      clearInterval(this.outboxFlushInterval);
    }
    // Check outbox every 15 seconds for unacknowledged messages with exponential backoff
    this.outboxFlushInterval = setInterval(() => {
      this.flushOutbox().catch(() => {});
    }, 15000);
  }

  /**
   * Scans all conversations for unacknowledged messages (deliveryStatus === SENT or FAILED)
   * and automatically re-transmits them over available transports (LAN + Worldwide Relay).
   * Employs exponential backoff and retry pacing to prevent network saturation and UI freezing!
   */
  async flushOutbox(): Promise<void> {
    if (this.isFlushingOutbox) return;
    this.isFlushingOutbox = true;
    try {
      // If no peers are currently discovered and relay is not connected, skip outbox retry to save CPU
      const peers = typeof (this.transport as any)?.getDiscoveredPeers === 'function'
        ? (this.transport as any).getDiscoveredPeers()
        : [];
      const isRelayUp = typeof (this.transport as any)?.isRelayConnected === 'function'
        ? (this.transport as any).isRelayConnected()
        : false;
      if (peers.length === 0 && !isRelayUp) {
        return;
      }

      if (!this.currentDevice) {
        try {
          this.currentDevice = await this.deviceRepo.getCurrentDevice();
        } catch {}
      }
      let currentUser: any = null;
      try {
        currentUser = await this.userRepo.getCurrentUser();
      } catch {}

      if (!this.currentDevice && !currentUser) return;

      const myDeviceId = this.currentDevice?.id;
      const myUserId = currentUser?.id;
      const conversations = await this.convRepo.getAll();
      const now = Date.now();
      const maxAgeMs = 7 * 24 * 60 * 60 * 1000; // 7 days

      for (const conv of conversations) {
        const msgs = await this.msgRepo.getByConversation(conv.id);
        const unacked = msgs.filter(
          m =>
            ((myDeviceId && m.senderDeviceId === myDeviceId) || (myUserId && m.senderUserId === myUserId)) &&
            (m.deliveryStatus === MessageDeliveryStatus.SENT || m.deliveryStatus === MessageDeliveryStatus.FAILED) &&
            !m.isDeletedLocally &&
            now - m.createdAt < maxAgeMs
        );

        for (const msg of unacked) {
          // Exponential backoff check:
          // Minimum 10 seconds after creation before first retry to allow normal direct delivery
          if (now - msg.createdAt < 10000) {
            continue;
          }

          const retryInfo = this.outboxRetryAttempts.get(msg.id) || { count: 0, lastAttempt: 0 };
          const backoffDelay = retryInfo.count === 0 ? 10000
                             : retryInfo.count === 1 ? 25000
                             : retryInfo.count === 2 ? 60000
                             : 120000;

          if (now - retryInfo.lastAttempt < backoffDelay) {
            continue;
          }

          // If reached 5 retries, back off to at most once per 5 minutes to avoid burning CPU / battery
          if (retryInfo.count >= 5 && now - retryInfo.lastAttempt < 300000) {
            continue;
          }

          retryInfo.count += 1;
          retryInfo.lastAttempt = now;
          this.outboxRetryAttempts.set(msg.id, retryInfo);
          this.pendingOutboxMessageIds.add(msg.id);

          // Re-transmit encrypted payload in background
          this.broadcastEncryptedPayload(conv.id, myDeviceId || msg.senderDeviceId, {
            messageId: msg.id,
            type: msg.type,
            content: msg.content,
            attachments: msg.attachments,
            poll: (msg as any).poll,
            sentAt: msg.createdAt,
            isOutboxRetry: true,
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('[ChatService] Outbox flush warning:', err);
    } finally {
      this.isFlushingOutbox = false;
    }
  }

  private async handleInboundFile(event: { fileId: string; fileName: string; uri: string }): Promise<void> {
    try {
      if (!event || !event.fileId || !event.uri) return;
      this.recentReceivedFiles.set(event.fileId, event.uri);
      if (event.fileName) {
        this.recentReceivedFiles.set(event.fileName, event.uri);
      }

      // Scan conversations to associate local downloaded file with message attachment
      const conversations = await this.convRepo.getAll();
      for (const conv of conversations) {
        const msgs = await this.msgRepo.getByConversation(conv.id);
        for (const msg of msgs) {
          if (msg.attachments && msg.attachments.length > 0) {
            let changed = false;
            for (const att of msg.attachments) {
              if (
                att.id === event.fileId ||
                att.fileName === event.fileName ||
                (event.fileId && att.id && (event.fileId.includes(att.id) || att.id.includes(event.fileId))) ||
                (event.fileName && att.fileName && (event.fileName.includes(att.fileName) || att.fileName.includes(event.fileName)))
              ) {
                (att as any).encryptedUri = event.uri;
                changed = true;
              }
            }
            if (changed) {
              await this.msgRepo.save(msg);
              this.notifyChanges(conv.id);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[ChatService] handleInboundFile error:', err);
    }
  }

  private async initDeviceAndFamily(): Promise<void> {
    try {
      this.currentDevice = await this.deviceRepo.getCurrentDevice();
    } catch (e) {
      console.warn('[ChatService] Failed to load current device:', e);
    }
    try {
      if (this.familyRepo) {
        const fam = typeof (this.familyRepo as any).getFamily === 'function'
          ? await this.familyRepo.getFamily()
          : typeof (this.familyRepo as any).getDefaultFamily === 'function'
          ? await (this.familyRepo as any).getDefaultFamily()
          : null;
        if (fam && fam.id) {
          this.familyId = fam.id;
        }
      }
    } catch (e) {
      console.warn('[ChatService] Failed to load family info:', e);
    }
    this.deviceLoadedResolve();
    // Immediately attempt to sync outbox unacknowledged messages
    this.flushOutbox().catch(() => {});
  }

  setFamilyId(familyId: string): void {
    this.familyId = familyId;
  }

  async getFamilyId(): Promise<string> {
    if (this.familyId && this.familyId !== 'family-default-vault') {
      return this.familyId;
    }
    if (this.familyRepo) {
      try {
        const fam = typeof (this.familyRepo as any).getFamily === 'function'
          ? await this.familyRepo.getFamily()
          : typeof (this.familyRepo as any).getDefaultFamily === 'function'
          ? await (this.familyRepo as any).getDefaultFamily()
          : null;
        if (fam && fam.id) {
          this.familyId = fam.id;
          return fam.id;
        }
      } catch {}
    }
    return this.familyId || 'family-default-vault';
  }

  private async deriveConversationKey(convId: string): Promise<Uint8Array> {
    if (!this.crypto) {
      throw new Error('CryptoPort required for conversation encryption');
    }
    const effectiveConvId = convId || 'family-main-chat';
    const cached = this.conversationKeyCache.get(effectiveConvId);
    if (cached) return cached;

    const familyId = await this.getFamilyId();
    const key = await this.crypto.sha256(
      new TextEncoder().encode(`conv-key:${familyId}:${effectiveConvId}`)
    );
    this.conversationKeyCache.set(effectiveConvId, key);
    return key;
  }

  private scheduleDeliveryTimeout(messageId: string, conversationId: string): void {
    if (this.deliveryTimeoutTimers.has(messageId)) {
      clearTimeout(this.deliveryTimeoutTimers.get(messageId));
    }
    // In Telegram / Signal / Local-first P2P, sent messages remain in SENT status (single tick ✓)
    // while queued in local encrypted storage and re-broadcast periodically to peers.
    const timer = setTimeout(async () => {
      this.deliveryTimeoutTimers.delete(messageId);
      // Keep SENT status intact with single checkmark; offline peers will sync on reconnect
    }, 60000);
    this.deliveryTimeoutTimers.set(messageId, timer);
  }

  private async handleInboundPacket(envelope: any): Promise<void> {
    try {
      if (!envelope) return;

      // 1. Immediate Delivery ACK handling (must execute before message packet deduplication)
      if (envelope.action === 'DELIVERY_ACK' && envelope.messageId) {
        if (this.deliveryTimeoutTimers.has(envelope.messageId)) {
          clearTimeout(this.deliveryTimeoutTimers.get(envelope.messageId));
          this.deliveryTimeoutTimers.delete(envelope.messageId);
        }
        this.pendingOutboxMessageIds.delete(envelope.messageId);
        this.outboxRetryAttempts.delete(envelope.messageId);
        const existing = await this.msgRepo.findById(envelope.messageId);
        if (existing && existing.deliveryStatus === MessageDeliveryStatus.SENT) {
          existing.setDeliveryStatus(MessageDeliveryStatus.DELIVERED);
          await this.msgRepo.save(existing);
          this.notifyChanges(existing.conversationId);
        }
        return;
      }

      // Early device check to block self loopback echoes immediately
      await this.deviceLoaded;
      if (!this.currentDevice) {
        try {
          this.currentDevice = await this.deviceRepo.getCurrentDevice();
        } catch {}
      }
      if (this.currentDevice && envelope.senderEphemeralId === this.currentDevice.id) {
        return; // Ignore loopback echo of our own sent message immediately!
      }
      if (!envelope.recipientEphemeralId) return;
      if (envelope.recipientEphemeralId === 'broadcast' || envelope.authTag === 'call-tag') {
        return; // Handled by CallService or discovery engine
      }

      // 2. Early deduplication: prevent redundant decryption, processing, file saves, and multi-notifications
      const fingerprint = envelope.messageId ||
        envelope.authTag ||
        (typeof envelope.ciphertext === 'string' ? envelope.ciphertext.slice(0, 32) : null);
      if (fingerprint) {
        if (this.processedPacketFingerprints.has(fingerprint)) {
          // Immediately ACK duplicate via UNICAST so sender knows it arrived (never broadcast)
          if (this.currentDevice && envelope.messageId && envelope.senderEphemeralId) {
            const ackPacket = {
              protocolVersion: 1,
              action: 'DELIVERY_ACK',
              messageId: envelope.messageId,
              recipientEphemeralId: envelope.senderEphemeralId,
              senderEphemeralId: this.currentDevice.id,
              sentAtEpoch: Date.now(),
            };
            const senderIp = (envelope as any).fromIp;
            if (senderIp && senderIp !== '127.0.0.1') {
              this.transport.sendPacket(senderIp, ackPacket as any).catch(() => {});
            }
            this.transport.sendPacket(envelope.senderEphemeralId, ackPacket as any).catch(() => {});
          }
          return;
        }
        this.processedPacketFingerprints.add(fingerprint);
        if (this.processedPacketFingerprints.size > 2000) {
          const iter = this.processedPacketFingerprints.values();
          for (let i = 0; i < 500; i++) {
            const val = iter.next().value;
            if (val) this.processedPacketFingerprints.delete(val);
          }
        }
      }

      const convId = envelope.recipientEphemeralId;

      let decryptedContent = '';
      if (this.crypto && envelope.ciphertext && envelope.nonce && envelope.authTag) {
        const ciphertextBytes = typeof envelope.ciphertext === 'string'
          ? base64ToBytes(envelope.ciphertext)
          : envelope.ciphertext;
        const nonceBytes = typeof envelope.nonce === 'string'
          ? base64ToBytes(envelope.nonce)
          : envelope.nonce;
        const authTagBytes = typeof envelope.authTag === 'string'
          ? base64ToBytes(envelope.authTag)
          : envelope.authTag;

        const candidateKeys: Uint8Array[] = [];
        try {
          candidateKeys.push(await this.deriveConversationKey(convId));
        } catch {}
        candidateKeys.push(
          await this.crypto.sha256(new TextEncoder().encode('conv-key:family-main-chat')),
          await this.crypto.sha256(new TextEncoder().encode(`conv-key:${convId}`)),
          await this.crypto.sha256(new TextEncoder().encode(`conv-key:family-default-vault:${convId}`))
        );
        if (this.familyId) {
          candidateKeys.push(
            await this.crypto.sha256(new TextEncoder().encode(`conv-key:${this.familyId}:${convId}`))
          );
        }

        for (const candKey of candidateKeys) {
          try {
            const dec = await this.crypto.decryptAesGcm(
              candKey,
              ciphertextBytes,
              nonceBytes,
              authTagBytes
            );
            const text = new TextDecoder().decode(dec);
            if (text) {
              decryptedContent = text;
              break;
            }
          } catch {}
        }

        if (!decryptedContent) {
          console.warn('[ChatService] Packet decryption failed across all keys for conv:', convId);
          return;
        }
      }

      if (!decryptedContent) return;

      let parsedPayload: any = null;
      let msgType: MessageType = MessageType.TEXT;
      let msgContent = decryptedContent;
      let msgAttachments: any[] | undefined = undefined;
      let msgPoll: any = undefined;

      try {
        if (decryptedContent.trim().startsWith('{')) {
          parsedPayload = JSON.parse(decryptedContent);
          if (parsedPayload.action === 'POLL_VOTE') {
            await this.votePoll(parsedPayload.messageId, parsedPayload.optionId, parsedPayload.voterUserId);
            return;
          }
          if (parsedPayload.action === 'MESSAGE_REACTION') {
            await this.addReaction(parsedPayload.messageId, parsedPayload.emoji, parsedPayload.userId);
            return;
          }
          if (parsedPayload.action === 'MESSAGE_PIN') {
            await this.pinMessage(parsedPayload.messageId, parsedPayload.isPinned, true);
            return;
          }
          if (parsedPayload.content !== undefined) msgContent = parsedPayload.content;
          if (parsedPayload.type) msgType = parsedPayload.type;
          if (parsedPayload.attachments) msgAttachments = parsedPayload.attachments;
          if (parsedPayload.poll) msgPoll = parsedPayload.poll;
        }
      } catch {}

      // FIX sender identity: look up sender by device ID in deviceRepo, fallback to 'unknown:...'
      const senderDevId = envelope.senderEphemeralId || 'remote_device';
      let senderUserId = `unknown:${senderDevId.slice(0, 8)}`;
      try {
        const peerDevice = await this.deviceRepo.findById(senderDevId);
        if (peerDevice && peerDevice.userId) {
          senderUserId = peerDevice.userId;
        }
      } catch {}

      // Resolve local file URI if the file transfer completed before or concurrently, or save base64 payload
      if (msgAttachments && Array.isArray(msgAttachments)) {
        const natStorage = getNativeStorage();
        for (const att of msgAttachments) {
          if (att) {
            // Adaptive LocalSend-style direct base64 transfer (FV.txt Section 42 & 32)
            if (att.dataBase64 && natStorage?.saveFileBase64) {
              try {
                const targetName = att.fileName || `media_${att.id || Date.now()}`;
                const savedUri = await natStorage.saveFileBase64(targetName, att.dataBase64, att.mimeType);
                if (savedUri) {
                  att.encryptedUri = savedUri;
                  delete att.dataBase64;
                  this.recentReceivedFiles.set(att.id, savedUri);
                  if (att.fileName) this.recentReceivedFiles.set(att.fileName, savedUri);
                }
              } catch (e) {
                console.warn('[ChatService] Failed to auto-save received base64 media:', e);
              }
            } else if (att.thumbnailBase64 && natStorage?.saveFileBase64) {
              try {
                const thumbName = `thumb_${att.fileName || att.id || Date.now()}.jpg`;
                const savedThumb = await natStorage.saveFileBase64(thumbName, att.thumbnailBase64, 'image/jpeg');
                if (savedThumb) {
                  att.thumbnailUri = savedThumb;
                  delete att.thumbnailBase64;
                }
              } catch (e) {}
            }

            // Check if stream already arrived
            if (att.id && this.recentReceivedFiles.has(att.id)) {
              att.encryptedUri = this.recentReceivedFiles.get(att.id);
            } else if (att.fileName && this.recentReceivedFiles.has(att.fileName)) {
              att.encryptedUri = this.recentReceivedFiles.get(att.fileName);
            }
          }
        }
      }

      const msgId = parsedPayload?.messageId || envelope.messageId || generateCryptoMessageId();
      
      // Deduplication: prevent processing duplicate incoming packets (TCP, UDP broadcast, Relay echo)
      if (this.processedMessageIds.has(msgId)) {
        return;
      }
      this.processedMessageIds.add(msgId);
      if (this.processedMessageIds.size > 2000) {
        const iter = this.processedMessageIds.values();
        for (let i = 0; i < 500; i++) {
          const val = iter.next().value;
          if (val) this.processedMessageIds.delete(val);
        }
      }

      // Check database to ensure no duplicate message entry
      const existing = await this.msgRepo.findById(msgId);
      if (existing) {
        return;
      }

      const inboundMsg = new Message({
        id: msgId,
        conversationId: convId,
        senderUserId,
        senderDeviceId: senderDevId,
        type: msgType,
        content: msgContent,
        replyToMessageId: parsedPayload?.replyToMessageId,
        replyToAuthorName: parsedPayload?.replyToAuthorName,
        replyToSnippet: parsedPayload?.replyToSnippet,
        attachments: msgAttachments,
        poll: msgPoll,
        reactions: [],
        deliveryStatus: MessageDeliveryStatus.DELIVERED,
        isStarred: false,
        isPinned: false,
        isDeletedLocally: false,
        deleteForEveryoneRequested: false,
        createdAt: parsedPayload?.sentAt || envelope.sentAtEpoch || Date.now(),
        updatedAt: parsedPayload?.sentAt || envelope.sentAtEpoch || Date.now(),
      });

      await this.msgRepo.save(inboundMsg);

      let conv = await this.convRepo.findById(convId);
      if (!conv && convId === 'family-main-chat') {
        conv = await this.getOrCreateDefaultConversation();
      }
      if (conv) {
        conv.recordNewMessage(unicodeSlice(decryptedContent, 40), Date.now());
        await this.convRepo.save(conv);
      }

      this.notifyChanges(convId);
      for (const l of this.newMsgListeners) {
        try { l(inboundMsg); } catch {}
      }

      // Check if message is from self
      const currentUser = await this.userRepo.getCurrentUser();
      const isFromSelf = (this.currentDevice && senderDevId === this.currentDevice.id) ||
                         (currentUser && senderUserId === currentUser.id);

      const msgIdForNotif = parsedPayload?.messageId || envelope.messageId;
      if (!isFromSelf && (!msgIdForNotif || !this.notifiedMessageIds.has(msgIdForNotif))) {
        if (msgIdForNotif) {
          this.notifiedMessageIds.add(msgIdForNotif);
          if (this.notifiedMessageIds.size > 2000) {
            const firstKey = this.notifiedMessageIds.values().next().value;
            if (firstKey) this.notifiedMessageIds.delete(firstKey);
          }
        }

        // Debounce notifications so exactly 1 single notification card is shown/updated
        const now = Date.now();
        const lastNotif = this.lastNotificationTime.get(convId) || 0;
        if (now - lastNotif > 1500) {
          this.lastNotificationTime.set(convId, now);
          try {
            const nat = getNativeStorage();
            if (nat && typeof nat.showNotification === 'function') {
              nat.showNotification(
                1001,
                'Family Message',
                unicodeSlice(msgContent, 60)
              ).catch(() => {});
            }
          } catch {}
        }
      }

      // Send DELIVERY_ACK back to sender peer via direct IP and unicast ONLY (never broadcast)
      if (this.currentDevice && envelope.senderEphemeralId) {
        const ackPacket = {
          protocolVersion: 1,
          action: 'DELIVERY_ACK',
          messageId: msgId,
          recipientEphemeralId: envelope.senderEphemeralId,
          senderEphemeralId: this.currentDevice.id,
          sentAtEpoch: Date.now(),
        };

        const senderIp = (envelope as any).fromIp;
        if (senderIp && senderIp !== '127.0.0.1') {
          // Direct TCP ACK to sender IP
          this.transport.sendPacket(senderIp, ackPacket as any).catch(() => {});
        }
        this.transport.sendPacket(envelope.senderEphemeralId, ackPacket as any).catch(() => {});
      }
    } catch (err) {
      console.error('[ChatService] Error processing inbound packet:', err);
    }
  }

  private notifyChanges(convId: UUID): void {
    for (const listener of this.messageChangeListeners) {
      try { listener(convId); } catch {}
    }
  }

  onMessagesChanged(callback: (convId: UUID) => void): () => void {
    this.messageChangeListeners.push(callback);
    return () => {
      this.messageChangeListeners = this.messageChangeListeners.filter(l => l !== callback);
    };
  }

  onNewMessage(callback: (msg: Message) => void): () => void {
    this.newMsgListeners.push(callback);
    return () => {
      this.newMsgListeners = this.newMsgListeners.filter(l => l !== callback);
    };
  }

  async getOrCreateDefaultConversation(): Promise<Conversation> {
    const defaultConvId = 'family-main-chat';
    let conv = await this.convRepo.findById(defaultConvId);
    if (!conv) {
      const currentUser = await this.userRepo.getCurrentUser();
      conv = new Conversation({
        id: defaultConvId,
        type: ConversationType.GROUP,
        title: 'Family Group Chat',
        members: currentUser ? [{ userId: currentUser.id, role: 'ADMIN', joinedAt: Date.now() }] : [],
        isPinned: true,
        isMuted: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      await this.convRepo.save(conv);
    }
    return conv;
  }

  async getConversations(): Promise<Conversation[]> {
    return this.convRepo.getAll();
  }

  async getMessages(conversationId: UUID): Promise<Message[]> {
    return this.msgRepo.getByConversation(conversationId);
  }

  private async broadcastEncryptedPayload(
    conversationId: UUID,
    currentDeviceId: string,
    payloadObj: any
  ): Promise<void> {
    const rawStr = JSON.stringify(payloadObj);
    let nonce: any = new Uint8Array(12);
    let ciphertext: any = new TextEncoder().encode(rawStr);
    let authTag: any = new Uint8Array(16);

    if (this.crypto) {
      nonce = this.crypto.randomBytes(12);
      const conversationKey = await this.deriveConversationKey(conversationId);
      const encResult = await this.crypto.encryptAesGcm(
        conversationKey,
        new TextEncoder().encode(rawStr),
        nonce
      );
      ciphertext = encResult.ciphertext;
      authTag = encResult.authTag;
    }

    const envelope = EnvelopePacker.pack(
      conversationId,
      currentDeviceId,
      nonce,
      ciphertext,
      authTag
    );
    if (payloadObj.action === 'POLL_VOTE') {
      (envelope as any).messageId = `vote_${payloadObj.messageId}_${payloadObj.voterUserId}_${Date.now()}`;
      (envelope as any).action = 'POLL_VOTE';
    } else if (payloadObj.action === 'MESSAGE_REACTION') {
      (envelope as any).messageId = `react_${payloadObj.messageId}_${payloadObj.userId}_${payloadObj.emoji}_${Date.now()}`;
      (envelope as any).action = 'MESSAGE_REACTION';
    } else {
      (envelope as any).messageId = payloadObj.messageId;
    }
    await this.transport.broadcastPacket(envelope);
  }

  async sendTextMessage(
    conversationId: UUID,
    text: string,
    replyTo?: { messageId: UUID; authorName: string; snippet: string }
  ): Promise<Message> {
    const currentUser = await this.userRepo.getCurrentUser();
    const currentDevice = await this.deviceRepo.getCurrentDevice();
    if (!currentUser || !currentDevice) {
      throw new Error('User and device must be enrolled to send messages');
    }
    this.currentDevice = currentDevice;

    const messageId = generateCryptoMessageId();
    const message = new Message({
      id: messageId,
      conversationId,
      senderUserId: currentUser.id,
      senderDeviceId: currentDevice.id,
      type: MessageType.TEXT,
      content: text,
      replyToMessageId: replyTo?.messageId,
      replyToAuthorName: replyTo?.authorName,
      replyToSnippet: replyTo?.snippet,
      reactions: [],
      deliveryStatus: MessageDeliveryStatus.SENT,
      isStarred: false,
      isPinned: false,
      isDeletedLocally: false,
      deleteForEveryoneRequested: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    // 1. Immediately persist message locally
    await this.msgRepo.save(message);
    this.pendingOutboxMessageIds.add(messageId);
    this.processedMessageIds.add(messageId);
    this.processedPacketFingerprints.add(messageId);

    // 2. Immediately update conversation metadata
    let conv = await this.convRepo.findById(conversationId);
    if (!conv && conversationId === 'family-main-chat') {
      conv = await this.getOrCreateDefaultConversation();
    }
    if (conv) {
      conv.recordNewMessage(unicodeSlice(text, 40), Date.now());
      await this.convRepo.save(conv);
    }

    // 3. Immediately notify UI listeners so message renders with 0ms lag!
    this.notifyChanges(conversationId);

    // 4. Schedule delivery timeout
    this.scheduleDeliveryTimeout(messageId, conversationId);

    // 5. Broadcast encrypted payload in background without blocking UI thread!
    this.broadcastEncryptedPayload(conversationId, currentDevice.id, {
      messageId,
      type: MessageType.TEXT,
      content: text,
      replyToMessageId: replyTo?.messageId,
      replyToAuthorName: replyTo?.authorName,
      replyToSnippet: replyTo?.snippet,
      sentAt: Date.now(),
    }).catch(err => {
      console.warn('[ChatService] Background message broadcast error:', err);
    });

    return message;
  }

  async addReaction(messageId: UUID, emoji: string, userIdOverride?: string): Promise<void> {
    const userId = userIdOverride || (await this.userRepo.getCurrentUser())?.id;
    if (!userId) return;
    const msg = await this.msgRepo.findById(messageId);
    if (msg) {
      msg.addReaction(userId, emoji);
      await this.msgRepo.save(msg);
      this.notifyChanges(msg.conversationId);

      // If reacted locally, broadcast reaction packet to all peers across LAN and Worldwide Relay
      if (!userIdOverride) {
        const currentDevice = await this.deviceRepo.getCurrentDevice();
        if (currentDevice) {
          this.broadcastEncryptedPayload(msg.conversationId, currentDevice.id, {
            action: 'MESSAGE_REACTION',
            messageId,
            emoji,
            userId,
          }).catch(err => {
            console.warn('[ChatService] Broadcast reaction error:', err);
          });
        }
      }
    }
  }

  async pinMessage(messageId: UUID, isPinned?: boolean, isRemote?: boolean): Promise<boolean> {
    const msg = await this.msgRepo.findById(messageId);
    if (!msg) return false;

    if (isPinned !== undefined) {
      if (typeof (msg as any).setPinned === 'function') {
        (msg as any).setPinned(isPinned);
      } else {
        (msg as any)._isPinned = isPinned;
      }
    } else {
      msg.togglePin();
    }

    await this.msgRepo.save(msg);
    this.notifyChanges(msg.conversationId);

    // If pinned locally, broadcast pin packet to all peers
    if (!isRemote) {
      const currentDevice = await this.deviceRepo.getCurrentDevice();
      if (currentDevice) {
        this.broadcastEncryptedPayload(msg.conversationId, currentDevice.id, {
          action: 'MESSAGE_PIN',
          messageId,
          isPinned: msg.isPinned,
        }).catch(err => {
          console.warn('[ChatService] Broadcast pin error:', err);
        });
      }
    }

    return msg.isPinned;
  }

  async deleteMessage(messageId: UUID, forEveryone: boolean): Promise<void> {
    const msg = await this.msgRepo.findById(messageId);
    if (!msg) return;
    if (forEveryone) {
      msg.requestDeleteForEveryone();
    } else {
      msg.deleteLocally();
    }
    await this.msgRepo.save(msg);
    this.notifyChanges(msg.conversationId);
  }

  async searchMessages(query: string, conversationId?: UUID): Promise<Message[]> {
    return this.msgRepo.search(query, conversationId);
  }

  async toggleStar(messageId: UUID): Promise<void> {
    const msg = await this.msgRepo.findById(messageId);
    if (msg) {
      msg.toggleStar();
      await this.msgRepo.save(msg);
      this.notifyChanges(msg.conversationId);
    }
  }

  async togglePin(messageId: UUID): Promise<void> {
    const msg = await this.msgRepo.findById(messageId);
    if (msg) {
      msg.togglePin();
      await this.msgRepo.save(msg);
      this.notifyChanges(msg.conversationId);
    }
  }

  async sendMediaMessage(
    conversationId: UUID,
    type: MessageType,
    content: string,
    attachments: any[] = [],
    replyTo?: { messageId: UUID; authorName: string; snippet: string }
  ): Promise<Message> {
    const currentUser = await this.userRepo.getCurrentUser();
    const currentDevice = await this.deviceRepo.getCurrentDevice();
    if (!currentUser || !currentDevice) {
      throw new Error('User and device must be enrolled to send messages');
    }
    this.currentDevice = currentDevice;

    const messageId = generateCryptoMessageId();

    // Sanitize attachments: keep thumbnailBase64 for instant preview, but omit huge dataBase64 (>64KB)
    // from persistent storage and JSON network envelopes to eliminate memory saturation and UI freezing!
    // Native TCP file streaming (sendFileStream) streams the raw binary file directly with 0 memory overhead.
    const sanitizedAttachments = (attachments || []).map((att: any) => {
      if (att && att.dataBase64 && att.dataBase64.length > 64000) {
        const { dataBase64, ...rest } = att;
        return rest;
      }
      return att;
    });

    const message = new Message({
      id: messageId,
      conversationId,
      senderUserId: currentUser.id,
      senderDeviceId: currentDevice.id,
      type,
      content,
      replyToMessageId: replyTo?.messageId,
      replyToAuthorName: replyTo?.authorName,
      replyToSnippet: replyTo?.snippet,
      attachments: sanitizedAttachments,
      reactions: [],
      deliveryStatus: MessageDeliveryStatus.SENT,
      isStarred: false,
      isPinned: false,
      isDeletedLocally: false,
      deleteForEveryoneRequested: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await this.msgRepo.save(message);
    this.pendingOutboxMessageIds.add(messageId);
    this.processedMessageIds.add(messageId);
    this.processedPacketFingerprints.add(messageId);

    let conv = await this.convRepo.findById(conversationId);
    if (conv) {
      conv.recordNewMessage(unicodeSlice(content, 40), Date.now());
      await this.convRepo.save(conv);
    }

    // Immediately notify UI
    this.notifyChanges(conversationId);

    // Schedule delivery timeout
    this.scheduleDeliveryTimeout(messageId, conversationId);

    // Broadcast encrypted media payload in background with sanitized attachments
    this.broadcastEncryptedPayload(conversationId, currentDevice.id, {
      messageId,
      type,
      content,
      replyToMessageId: replyTo?.messageId,
      replyToAuthorName: replyTo?.authorName,
      replyToSnippet: replyTo?.snippet,
      attachments: sanitizedAttachments,
      sentAt: Date.now(),
    }).catch(err => {
      console.warn('[ChatService] Media broadcast error:', err);
    });

    return message;
  }

  async createPoll(
    conversationId: UUID,
    question: string,
    optionTexts: string[],
    allowMultipleChoices: boolean = false,
    durationMinutes?: number
  ): Promise<Message> {
    const currentUser = await this.userRepo.getCurrentUser();
    const currentDevice = await this.deviceRepo.getCurrentDevice();
    if (!currentUser || !currentDevice) {
      throw new Error('User and device must be enrolled to create polls');
    }

    const messageId = generateCryptoMessageId();
    const options = optionTexts.map((text, idx) => ({
      id: `opt-${idx + 1}`,
      text,
      voterUserIds: [],
    }));

    const expiresAt = durationMinutes && durationMinutes > 0 ? Date.now() + durationMinutes * 60 * 1000 : undefined;

    const message = new Message({
      id: messageId,
      conversationId,
      senderUserId: currentUser.id,
      senderDeviceId: currentDevice.id,
      type: MessageType.POLL,
      content: `📊 Poll: ${question}`,
      poll: {
        question,
        options,
        allowMultipleChoices,
        isClosed: false,
        expiresAt,
      },
      reactions: [],
      deliveryStatus: MessageDeliveryStatus.SENT,
      isStarred: false,
      isPinned: false,
      isDeletedLocally: false,
      deleteForEveryoneRequested: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await this.msgRepo.save(message);
    this.pendingOutboxMessageIds.add(messageId);
    this.processedMessageIds.add(messageId);
    this.processedPacketFingerprints.add(messageId);

    // Immediately notify UI
    this.notifyChanges(conversationId);

    // Schedule delivery timeout
    this.scheduleDeliveryTimeout(messageId, conversationId);

    // Broadcast poll payload to all peers in background
    this.broadcastEncryptedPayload(conversationId, currentDevice.id, {
      messageId,
      type: MessageType.POLL,
      content: message.content,
      poll: message.poll,
      sentAt: Date.now(),
    }).catch(() => {});

    return message;
  }

  async votePoll(messageId: UUID, optionId: string, voterIdOverride?: string): Promise<void> {
    const voterId = voterIdOverride || (await this.userRepo.getCurrentUser())?.id;
    if (!voterId) return;
    const msg = await this.msgRepo.findById(messageId);
    if (!msg || !msg.poll || msg.poll.isClosed) return;

    if (msg.poll.expiresAt && Date.now() > msg.poll.expiresAt) {
      if (!msg.poll.isClosed) {
        const closedPoll = { ...msg.poll, isClosed: true };
        if (typeof (msg as any).setPoll === 'function') {
          (msg as any).setPoll(closedPoll);
        } else {
          (msg as any)._poll = closedPoll;
        }
        await this.msgRepo.save(msg);
        this.notifyChanges(msg.conversationId);
      }
      return;
    }

    const allowMultiple = msg.poll.allowMultipleChoices ?? false;
    const updatedOptions = msg.poll.options.map(opt => {
      const hasVoted = opt.voterUserIds.includes(voterId);
      if (opt.id === optionId) {
        return {
          ...opt,
          voterUserIds: hasVoted
            ? opt.voterUserIds.filter(id => id !== voterId)
            : [...opt.voterUserIds, voterId],
        };
      } else {
        return {
          ...opt,
          voterUserIds: allowMultiple
            ? opt.voterUserIds
            : opt.voterUserIds.filter(id => id !== voterId),
        };
      }
    });

    const updatedPoll = {
      ...msg.poll,
      options: updatedOptions,
    };

    // FIX poll mutation: use formal setPoll setter method on Message entity
    if (typeof (msg as any).setPoll === 'function') {
      (msg as any).setPoll(updatedPoll);
    } else {
      (msg as any)._poll = updatedPoll;
    }
    await this.msgRepo.save(msg);
    this.notifyChanges(msg.conversationId);

    // If voted locally, broadcast vote packet
    if (!voterIdOverride) {
      const currentDevice = await this.deviceRepo.getCurrentDevice();
      if (currentDevice) {
        await this.broadcastEncryptedPayload(msg.conversationId, currentDevice.id, {
          action: 'POLL_VOTE',
          messageId,
          optionId,
          voterUserId: voterId,
        });
      }
    }
  }

  async createDirectOrGroupConversation(
    title: string,
    type: ConversationType = ConversationType.DIRECT
  ): Promise<Conversation> {
    const currentUser = await this.userRepo.getCurrentUser();
    const convId = `conv-${Date.now()}`;
    const conv = new Conversation({
      id: convId,
      type,
      title,
      members: currentUser ? [{ userId: currentUser.id, role: 'ADMIN', joinedAt: Date.now() }] : [],
      isPinned: false,
      isMuted: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await this.convRepo.save(conv);
    return conv;
  }

  /**
   * FIX 'Private Direct' DM: Creates or retrieves a deterministic 1-on-1 private conversation
   * with the selected peer, using sorted IDs: 'dm:' + [myId, peerId].sort().join(':')
   */
  async getOrCreateDirectConversation(peerUserId: string, peerName?: string): Promise<Conversation> {
    const currentUser = await this.userRepo.getCurrentUser();
    if (!currentUser) {
      throw new Error('Current user must be enrolled to create direct chat');
    }
    const myId = currentUser.id;
    const convId = 'dm:' + [myId, peerUserId].sort().join(':');
    let conv = await this.convRepo.findById(convId);
    if (!conv) {
      conv = new Conversation({
        id: convId,
        type: ConversationType.DIRECT,
        title: peerName || `Direct Chat (${peerUserId.slice(0, 8)})`,
        members: [
          { userId: myId, role: 'ADMIN', joinedAt: Date.now() },
          { userId: peerUserId, role: 'MEMBER', joinedAt: Date.now() },
        ],
        isPinned: false,
        isMuted: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      await this.convRepo.save(conv);
    }
    return conv;
  }

  dispose(): void {
    if (this.outboxFlushInterval) {
      clearInterval(this.outboxFlushInterval);
      this.outboxFlushInterval = null;
    }
    for (const timer of this.deliveryTimeoutTimers.values()) {
      clearTimeout(timer);
    }
    this.deliveryTimeoutTimers.clear();
  }
}
