# FamilyVault - Transport Architecture & Multi-Radio Networking (transport_architecture.md)

**Document Version:** 1.0.0  
**Scope:** Networking Layers, Radio Adapters, Transport Multiplexing & Connection Lifecycle  
**Target:** React Native Core (`packages/transport`), Android Kotlin & iOS Swift Native Adapters  

---

## 1. Unified Transport Manager (`ITransportManager`)

FamilyVault abstracts all physical and network transport mediums behind a unified, polymorphic interface. The presentation layer and application use cases interact exclusively with `ITransportManager` without awareness of whether data travels via local Wi-Fi, BLE, WebRTC, or an encrypted relay.

```mermaid
graph TD
    UI[Presentation & Application Layer] -->|Encrypted Envelope| TM[TransportManager]
    
    TM --> Router[Dynamic Routing & Priority Engine]
    
    Router --> LAN[LanTransport - mDNS/NSD + TLS]
    Router --> Nearby[NearbyTransport - Wi-Fi Direct / Multipeer]
    Router --> BLE[BluetoothTransport - BLE GATT L2CAP]
    Router --> P2P[InternetP2PTransport - WebRTC DataChannels]
    Router --> Relay[RelayTransport - Zero-Knowledge WSS Fallback]
    Router --> Queue[OfflineStoreAndForwardQueue]
```

### 1.1 Canonical `ITransportDriver` Interface

Every concrete transport driver implements the following strict contract:

```typescript
export interface ITransportDriver {
  readonly id: TransportType;
  readonly capabilities: TransportCapabilities;
  
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  
  connect(peerId: string, options?: ConnectionOptions): Promise<ITransportConnection>;
  disconnect(peerId: string): Promise<void>;
  
  sendPacket(peerId: string, packet: EncryptedPacket): Promise<DeliveryReceipt>;
  sendStream(peerId: string, stream: ReadableStream<Uint8Array>): Promise<DeliveryReceipt>;
  sendFile(peerId: string, fileDescriptor: FileTransferDescriptor): Promise<FileTransferProgress>;
  
  getHealth(): TransportHealthStatus;
  onPacketReceived(handler: (packet: EncryptedPacket) => void): Subscription;
  onPeerDiscovered(handler: (peer: DiscoveredPeer) => void): Subscription;
  onConnectionStateChanged(handler: (state: ConnectionStateEvent) => void): Subscription;
}
```

---

## 2. Dynamic Routing & Priority Evaluation Matrix

When a payload is enqueued for transmission, the `DynamicRoutingEngine` evaluates the optimal route based on physical constraints:

```mermaid
flowchart TD
    Start([Enqueue Outbound Packet]) --> Inspect[Inspect Payload Size & Urgency]
    Inspect --> Q1{Is Peer on Direct LAN?}
    Q1 -- Yes --> SendLAN[Transmit via LanTransport - Direct TLS]
    Q1 -- No --> Q2{Is Nearby High-BW Available?}
    Q2 -- Yes --> SendNearby[Transmit via NearbyTransport - Wi-Fi Direct / Multipeer]
    Q2 -- No --> Q3{Is Direct Internet P2P Active?}
    Q3 -- Yes --> SendP2P[Transmit via InternetP2PTransport - WebRTC]
    Q3 -- No --> Q4{Is Packet < 512 bytes & BLE Connected?}
    Q4 -- Yes --> SendBLE[Transmit via BluetoothTransport - BLE L2CAP]
    Q4 -- No --> Q5{Is Zero-Knowledge Relay Reachable?}
    Q5 -- Yes --> SendRelay[Transmit via RelayTransport - WSS Encrypted Envelope]
    Q5 -- No --> Enqueue[Store in Local Encrypted Outbox Queue]
```

### 2.1 Adaptive Metric Scoring Parameters

$$\text{Route Score } S = w_1 \cdot B + w_2 \cdot (1000 - L) + w_3 \cdot P - w_4 \cdot E$$

Where:
* $B$: Effective link bandwidth (Kbps)
* $L$: Round-trip latency (ms)
* $P$: Privacy score (Direct LAN = 100, Nearby = 95, Internet P2P = 85, Relay = 60)
* $E$: Radio energy consumption penalty (BLE = 5, Wi-Fi = 25, Cellular = 40)
* $w_1, w_2, w_3, w_4$: Contextual weights adjusted for payload category (e.g., SOS alert vs 4K video)

---

## 3. Local Network (LAN) Transport

Operates when devices share a home Wi-Fi network, local hotspot, or Ethernet LAN.

1. **Privacy-Preserving Service Discovery**:
   * Uses Android Network Service Discovery (NSD) and iOS Bonjour / Local Network APIs.
   * Service Type: `_familyvault._tcp`.
   * **Zero Plaintext Metadata**: Broadcasts contain no usernames, phone numbers, family names, or emails.
   * **Rotating Opaque Discovery Tokens**: Discovery records announce an ephemeral 16-byte random token updated every 15 minutes:
     $$\text{DiscoveryTXT} = \langle \text{Token}_{\text{epoch}}, \text{Port}, \text{ProtoVer} \rangle$$
2. **Direct Connection & Framing**:
   * Direct TCP socket wrapped in TLS 1.3 with mutual authentication (mTLS) using Device Identity Keys ($IK$).
   * Protocol Framing: 4-byte big-endian length prefix followed by protobuf/CBOR-encoded authenticated envelope.

---

## 4. Nearby Radio Transports (Wi-Fi Direct & Bluetooth)

FamilyVault splits Bluetooth into two distinct subsystems:
1. `BluetoothDiscovery`: Low-power BLE advertising and scanning for beacon discovery and pairing handshakes.
2. `BluetoothTransport`: Low-bandwidth data transmission over BLE L2CAP Connection-Oriented Channels (CoC) or GATT characteristics.

### 4.1 Native Platform Adapters

* **Android (`native/android`)**:
  * Employs Google Play Services Nearby Connections API (P2P_STAR / P2P_CLUSTER topology) with automatic fallback to Wi-Fi Direct (P2P) and Bluetooth classic/BLE.
  * Native Kotlin service manages foreground lifecycles and background radio constraints.
* **iOS (`native/ios`)**:
  * Employs Apple Multipeer Connectivity (`MCSession`, `MCNearbyServiceAdvertiser`, `MCNearbyServiceBrowser`) for high-bandwidth local transfer.
  * CoreBluetooth peripheral and central managers for low-power background discovery.

### 4.2 Transport Switching Protocol
```text
1. Discover peer via BLE (Battery impact: Low)
2. Perform application-layer Ed25519 challenge-response authentication
3. Exchange available transport capabilities (Wi-Fi Direct, Local IP, WebRTC)
4. If payload > 64 KB:
     Negotiate high-bandwidth connection (Wi-Fi Direct / Multipeer)
     Migrate transfer channel seamlessly
5. Complete transmission & gracefully idle radios
```

---

## 5. Direct Internet P2P & NAT Traversal (WebRTC DataChannels)

When peers are remote without shared local radios:
1. **Direct Connection Establishment**:
   * Employs WebRTC DataChannels for low-latency, bidirectional, reliable ordered message transmission.
   * ICE (Interactive Connectivity Establishment) handles STUN binding and NAT traversal.
2. **DTLS Certificate Authentication**:
   * During the DTLS handshake, both endpoints sign their DTLS self-signed certificate fingerprint with their FamilyVault Device Identity Key ($IK$).
   * Completely prevents STUN/TURN server MITM attacks.

---

## 6. Zero-Knowledge Relay Fallback (`RelayTransport`)

When both direct local radios and direct internet P2P NAT traversal fail (e.g. symmetric NAT on mobile carrier networks):

1. **Stateless Relay Architecture**:
   * Light, self-hostable Node.js / Go / Rust service.
   * Communicates exclusively via Secure WebSockets (WSS).
2. **Zero-Knowledge Envelope Protocol**:
   * Relay receives strictly:
     $$\text{Envelope} = \langle \text{RecipientEphemeralID}, \text{IV}, \text{EncryptedPayload}, \text{Expiry} \rangle$$
   * Relay has zero access to user identity keys, ratchet states, or message plaintext.
3. **Strict Ephemeral Retention**:
   * Packets buffered only until the recipient connects or TTL expires (maximum 72 hours).
   * Packets instantly deleted from memory/disk upon delivery confirmation.

### 6.1 Relay Setup Options (In-App Smartphone, Home PC & Cloud VPS)

FamilyVault supports three distinct deployment options for family relays, including a 100% mobile option requiring no computer:

#### Option 1: Direct In-App Smartphone Relay (100% Mobile - No PC Required)
*Ideal for families without a PC or server:*
- Any family smartphone, spare phone, or tablet running FamilyVault can act as the family's dedicated relay hub.
- Step 1: Connect the phone to Home Wi-Fi, OR enable its **Portable Mobile Hotspot** (all family phones connect to this hotspot).
- Step 2: In Settings → Global Relay, tap **"📱 Set as Phone Relay"** (or tap **"📖 Setup Relay Guide"** → **"1-Tap: Set This Phone as Family Relay"**).
- Step 3: The app automatically registers the phone's local IP and listening port (`ws://<IP>:45679`) as the family relay.
- Step 4: Share an invite pass or QR code from Family Management. All members connect to this phone relay automatically with zero typing!

#### Option 2: Quick Home PC Setup (Windows / macOS / Linux)
```bash
# Start relay listening on default port 45679:
node scripts/relay_server.js 45679
```

#### Option 3: 24/7 Production VPS (Ubuntu / Debian / Cloud)
```bash
# Install PM2 process manager:
npm install -g pm2

# Launch relay server with automated restarts:
pm2 start scripts/relay_server.js --name "familyvault-relay" -- 45679

# Persist across server reboots:
pm2 save
pm2 startup
```

#### Firewall & Port Configuration
- **TCP Port `45679`**: WebSocket and TLS relay connections for encrypted messaging envelopes and signaling.
- **UDP Port `45682`**: Low-latency voice packet forwarding.
- **UDP Port `45684`**: Video packet forwarding.

#### Client Configuration & In-App Guide
1. In the FamilyVault mobile app, navigate to **Settings** → **Global Family Relay (Worldwide)**.
2. Tap **"📖 How to Setup Relay Guide & Instructions / রিলে সার্ভার সেটআপ নির্দেশিকা"** for in-app bilingual instructions and one-click command copy buttons.
3. Configure the relay URL (e.g., `ws://192.168.1.100:45679` for local testing or `wss://relay.yourdomain.com:45679` for public WAN) and tap **"Ping"** to verify connectivity.
4. Any family invite pass created automatically embeds this relay URL, allowing family members abroad to connect seamlessly.

---

## 7. Current Connection Status Indicator (Privacy-Safe UX)

The user interface exposes a high-level, reassuring connection status badge without exposing raw IP addresses or technical jargon:

| Mode State | Display Label | Visual Badge | Meaning |
| :--- | :--- | :--- | :--- |
| **DIRECT_LAN** | "Direct Home Wi-Fi" | Green Dot + Wi-Fi Icon | Fastest, 100% private local transmission |
| **NEARBY_P2P** | "Direct Nearby P2P" | Teal Dot + Device Icon | High-speed direct wireless link without router |
| **BLUETOOTH** | "Nearby Bluetooth" | Blue Dot + BLE Icon | Low-power direct radio link |
| **DIRECT_INTERNET** | "Direct Internet P2P" | Cyan Dot + Globe Icon | Secure direct peer-to-peer over WAN |
| **RELAY** | "Encrypted Relay" | Amber Dot + Shield Icon | End-to-end encrypted via zero-knowledge relay |
| **OFFLINE** | "Offline (Queued)" | Gray Dot + Clock Icon | Securely stored on-device; auto-sends when near |

---

## 8. Real-Time Media Streaming: Native Audio HAL & Zero-Flicker TextureView Video

Real-time audio/video transmission over UDP requires low-latency, jitter-tolerant processing that avoids bridge serialization bottlenecks:

```mermaid
flowchart LR
    subgraph AudioPipeline ["Audio Stream Pipeline"]
        Mic[Microphone Hardware] -->|Voice PCM| AEC[Hardware AEC & NS]
        AEC -->|UDP Port 45682| NetRx[UDP Receiver]
        NetRx -->|Enqueue| RingQ[25-Frame Ring Jitter Buffer]
        RingQ -->|60ms Pre-Buffer| AudioTrack[AudioTrack Playback]
    end

    subgraph VideoPipeline ["Video Stream Pipeline"]
        Cam[Camera2 Hardware] -->|JPEG| NativeReg[NativeVideoRegistry]
        NativeReg -->|UDP Port 45684| RemoteRx[UDP Video Receiver]
        RemoteRx -->|Direct Bitmap| TextureView[NativeVideoView - TextureView Canvas]
    end
```

### 8.1 Native Audio Hardware AEC, Kernel Buffers & Underrun Protection
1. **Hardware AEC / NS**: `AudioRecord` is initialized with `USAGE_VOICE_COMMUNICATION`. Android HAL hardware acoustic echo cancellation and noise suppression are engaged.
2. **Asynchronous Ring Jitter Buffer & Underrun Gate**: Incoming UDP voice chunks are enqueued into a thread-safe `LinkedBlockingQueue<ByteArray>(25)`. A dedicated consumer thread enforces a 60ms initial buffer and a dynamic 2-frame (40ms) underrun gate if network delivery drops, eliminating popping, audio gaps, and robotic distortions.
3. **256 KB Voice Socket Buffers**: The voice receive and send datagram sockets are enlarged to 256 KB (`256 * 1024`) to absorb OS-level UDP bursts without dropping packets.

### 8.2 NativeVideoView Hardware TextureView (0% Flicker & Zero Jitter)
1. **Thread-Synchronized Direct Canvas Rendering**: Decoded video frames render to a hardware double-buffered `TextureView` (`NativeVideoView.kt`). The `lockCanvas()` and `unlockCanvasAndPost()` pipeline is guarded by `synchronized(renderLock)` to eliminate surface collision crashes.
2. **RGB_565 Hardware Blit Optimization**: Frame decoding uses `Bitmap.Config.RGB_565` (16-bit color, 50% less RAM, hardware blit acceleration) paired with `Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG` for crisp bilinear filtering, ensuring fluid 20 FPS video even on budget mobile processors.
3. **Monotonic Frame Sequencing**: Frames are tracked with a monotonic sequence counter (`lastRenderedVideoFrameSeq`). Stale, delayed UDP packets arriving out of order are discarded immediately to eliminate reverse-motion video jitter.
4. **1 MB Video Socket Buffers**: The video receive and send datagram sockets are expanded to 1 MB (`1024 * 1024`) to eliminate packet loss during high-motion frames.
5. **Zero JS Bridge Serialization**: Frames bypass the JavaScript bridge completely, eliminating Fresco drawable rebuilds and Hermes GC latency.

---

## 9. In-Chat High-Speed File Beam (Wi-Fi Direct) & Ergonomics

For large media files, database backups, and uncompressed video:
1. **Wi-Fi Direct P2P Group**: Devices negotiate an ad-hoc Wi-Fi Direct connection operating at 50–100 Mbps.
2. **In-Chat Touch-Draggable Docking**: Directly accessible via the `⚡ Beam` illuminated action pill button (`#0284C7`, border `#38BDF8`, elevation 3) inside a horizontal touch-draggable `<ScrollView horizontal>` in `ChatScreen.tsx`. All action buttons feature `flexShrink: 0`, preventing clipping on narrow screens.
3. **Chunked Streaming & Progress**: Files stream in authenticated chunks with real-time transfer percentage updates and automatic fallback to standard P2P if interrupted.
