# FamilyVault - Master Production Architecture Specification (pro_arch.md)

**Document Version:** 1.0.0  
**Security Classification:** Highly Detailed Engineering Blueprint  
**Authors:** Lead Software Architect, Security Engineer, Senior Mobile & Systems Engineers  
**Target Platform:** React Native (Bare CLI / New Architecture / Hermes), Android (Kotlin), iOS (Swift), Optional Core (Rust)

---

## 1. Executive Summary & Non-Negotiable Foundations

FamilyVault is a privacy-first, local-first, device-first, peer-to-peer (P2P) family communication and organizational operating system. It completely eliminates reliance on centralized cloud databases, proprietary backends (strictly **No Firebase**), and untrusted cloud intermediaries.

### 1.1 Non-Negotiable Principles

1. **Local-First Operational Independence**: Every core user capability (messaging, calendar, tasks, notes, shopping lists, vault storage, location alerts) executes fully offline against a structured, encrypted local database.
2. **Device-First Data Ownership**: Data records originate, execute, and reside on user-controlled hardware devices. Central infrastructure is strictly an optional, ephemeral, zero-knowledge store-and-forward relay.
3. **Zero-Knowledge Architecture**: No plaintext messages, media, document attachments, GPS coordinates, notes, encryption keys, or passwords ever reach intermediate network hops or relay servers.
4. **Peer-to-Peer Transport Priority**: Direct local networks (Wi-Fi / LAN), nearby radio links (Bluetooth Low Energy, Android Nearby Connections, iOS Multipeer Connectivity), and direct internet P2P (WebRTC data channels, direct TCP/TLS) take precedence over relay routing.
5. **Zero Trust Network Model**: The application considers all networks (home Wi-Fi, public hotspots, cellular links, Bluetooth discovery broadcasts, mDNS announcements) inherently hostile and MITM-vulnerable. All communication payloads are end-to-end authenticated, encrypted, and replay-protected at the protocol layer.
6. **No Home-Made Cryptography**: Security primitives strictly adhere to established, audited cryptographic standards: Double Ratchet algorithm, X3DH / PQXDH key agreements, Ed25519 signing, X25519 ECDH, AES-256-GCM / ChaCha20-Poly1305 authenticated symmetric encryption, and Argon2id / HKDF key derivation.

---

## 2. High-Level Architectural Decomposition

FamilyVault follows **Clean Architecture** combined with a modular, monorepo package structure. Strict dependency inversion ensures the UI never directly couples to native platform drivers, hardware radios, raw database drivers, or low-level sockets.

```mermaid
graph TD
    subgraph UI ["Presentation Layer (apps/mobile/src)"]
        Screens[Screens & Views]
        Components[Design System & Components]
        Nav[React Navigation 7+]
        Hooks[UI Hooks & Local State]
    end

    subgraph AppLayer ["Application Layer (packages/core)"]
        UseCases[Domain Use Cases & Interactors]
        StateOrch[State Orchestration]
        SecurityCenterService[Security & Device Center]
    end

    subgraph DomainLayer ["Domain Layer (packages/domain)"]
        Entities[Domain Entities & Aggregates]
        ValueObjects[Value Objects]
        RepoInterfaces[Repository Interfaces]
        TransportInterfaces[Transport Interfaces]
        CryptoInterfaces[Crypto Interfaces]
    end

    subgraph InfraLayer ["Infrastructure & Protocols (packages/*, native/*)"]
        TransportMgr["packages/transport (LAN, BLE, P2P, Relay)"]
        SyncEngine["packages/sync (Vector Clocks, Merkle Sync)"]
        CryptoEngine["packages/crypto & protocol (Double Ratchet, X3DH)"]
        StorageEngine["packages/storage (SQLCipher / OP-SQLite)"]
        NativeBridge["native/android & native/ios (Keystore, Keychain, NSD)"]
    end

    UI --> AppLayer
    AppLayer --> DomainLayer
    InfraLayer -.->|Implements| DomainLayer
```

### 2.1 Dependency Rule

* **Presentation Layer (`apps/mobile/src`)**: Consumes Application Use Cases and Design System. Has zero knowledge of SQL statements, network sockets, BLE GATT services, or cipher modes.
* **Application Layer (`packages/core`)**: Coordinates workflows, dispatches commands to domain use cases, coordinates offline queues, triggers background sync, and handles reactive state updates.
* **Domain Layer (`packages/domain`)**: Contains pure TypeScript domain models, business validation rules, state machines, entity aggregates, and interface definitions (Ports). It has **zero dependencies** on external frameworks, databases, or React Native APIs.
* **Infrastructure Layer (`packages/storage`, `packages/crypto`, `packages/transport`, `packages/sync`, `native/*`)**: Provides concrete implementations (Adapters) of domain ports.

---

## 3. Monorepo & Package Boundaries

```text
FamilyVault/
├── apps/
│   └── mobile/                       # React Native Bare Application
│       ├── android/                  # Android Native Project (Gradle, Kotlin)
│       ├── ios/                      # iOS Native Project (Xcode, Swift)
│       └── src/
│           ├── app/                  # App entrypoint, Navigation roots, Providers
│           ├── features/             # Feature slices (Auth, Chat, Organizer, Vault, etc.)
│           ├── shared/               # Shared UI components, theme engine, localization
│           └── infrastructure/       # DI container setup, Native module bindings
├── packages/
│   ├── shared-types/                 # Shared TypeScript interfaces & DTOs
│   ├── domain/                       # Core domain models, entities, repository interfaces
│   ├── core/                         # Use cases, application services, state machines
│   ├── crypto/                       # Cryptographic primitives (Argon2id, AES-GCM, Ed25519)
│   ├── protocol/                     # E2EE protocol engine (X3DH, Double Ratchet, SenderKeys)
│   ├── transport/                    # Transport abstraction & drivers (LAN, BLE, P2P, Relay)
│   ├── sync/                         # Conflict-free sync engine, Merkle trees, Vector clocks
│   └── storage/                      # SQLite/SQLCipher database drivers & schema migrations
├── native/
│   ├── android/                      # Standalone Kotlin native library modules
│   └── ios/                          # Standalone Swift native framework modules
├── docs/                             # Architecture and security specifications
├── tests/
│   ├── security/                     # Penetration tests, replay attacks, auth bypass suites
│   ├── protocol/                     # Protocol state machine & ratchet test vectors
│   └── integration/                  # Multi-device sync & offline queue integration tests
```

---

## 4. Cryptographic Identity & Trust Model

FamilyVault separates human users from their hardware devices, network sessions, and cryptographic keys.

```mermaid
classDiagram
    class User {
        +UUID userId
        +String fullName
        +String familyNickname
        +Timestamp createdAt
    }
    class Device {
        +UUID deviceId
        +UUID userId
        +Ed25519PublicKey identityKey
        +X25519PublicKey signedPreKey
        +DeviceTrustStatus trustStatus
        +String platform
        +Timestamp enrolledAt
    }
    class Family {
        +UUID familyId
        +String familyName
        +Ed25519PublicKey familyRootKey
        +UUID ownerUserId
    }
    class FamilyMembership {
        +UUID membershipId
        +UUID familyId
        +UUID userId
        +FamilyRole role
        +MembershipStatus status
        +Signature adminSignature
    }

    User "1" --> "1..*" Device : owns
    Family "1" --> "1..*" FamilyMembership : contains
    User "1" --> "1..*" FamilyMembership : holds
```

### 4.1 Identity Primitives

1. **User Identity (`userId`)**: Unique UUIDv4 representing the person within the family. It holds display attributes, profile nicknames, and preferences.
2. **Device Cryptographic Identity (`deviceId`)**:
   * **IK (Identity Key)**: Long-term Ed25519 / X25519 keypair generated strictly inside hardware-backed secure storage (Android Keystore / iOS Secure Enclave or Keychain).
   * **SPK (Signed Pre-Key)**: Medium-term X25519 keypair, periodically rotated and signed by the device's Identity Key.
   * **OPK (One-Time Pre-Keys)**: Pool of ephemeral X25519 keypairs consumed during asynchronous initial session establishment.
3. **Session Identity**: Symmetrical ratchet state maintained individually between Device Pairs `(DeviceA, DeviceB)`.
4. **Family Membership Identity**: Cryptographically signed credential linking a `userId` and approved `deviceId`s to a `familyId`. Invitations are signed by the Family Owner's Identity Key with cryptographic expiry timestamps and single-use nonces.

---

## 5. Transport Abstraction Architecture

To fulfill the local-first and multi-transport mandate without leaking networking mechanics into UI components, FamilyVault defines a uniform `ITransportManager` interface.

```mermaid
graph TD
    TM[TransportManager]
    
    TM --> DriverLAN[LanTransport - NSD/mDNS + TLS Sockets]
    TM --> DriverNearby[NearbyTransport - Wi-Fi Direct / Nearby Connections]
    TM --> DriverBLE[BluetoothTransport - BLE GATT L2CAP]
    TM --> DriverP2P[InternetP2PTransport - WebRTC DataChannels]
    TM --> DriverRelay[RelayTransport - Zero-Knowledge WSS Fallback]
    
    DriverLAN --> NetworkRouter((Local Network))
    DriverNearby --> RadioDirect((Direct Radio P2P))
    DriverBLE --> RadioBLE((BLE Mesh/GATT))
    DriverP2P --> WANInternet((Direct WAN NAT Traversal))
    DriverRelay --> CloudRelay((Encrypted Ephemeral Relay))
```

### 5.1 Dynamic Transport Switching & Priority Engine

When a packet is scheduled for transmission, the `TransportRouter` evaluates the routing priority:

$$\text{Priority Rank: } \text{Direct LAN} \rightarrow \text{Nearby High-BW} \rightarrow \text{Direct Internet P2P} \rightarrow \text{BLE Fallback} \rightarrow \text{Zero-Knowledge Relay} \rightarrow \text{Encrypted Outbound Queue}$$

The selection dynamically adapts based on:
* **Payload Size**: Large media transfers (>256 KB) bypass BLE immediately to prevent radio saturation.
* **Link State & Battery**: Low-power BLE is utilized for control pings, emergency SOS alerts, and sync vector exchanges when Wi-Fi is idle.
* **Privacy Policy**: If the user enforces "Local Only" mode, WAN P2P and Relay transports are hard-disabled at the driver gateway.

---

## 6. End-to-End Encryption (E2EE) Protocols

FamilyVault implements modern asynchronous end-to-end messaging protocols derived from audited Signal-family standards without inventing proprietary cryptography.

### 6.1 One-to-One Communications: X3DH / PQXDH & Double Ratchet

1. **Asynchronous Initial Handshake (X3DH)**:
   * Device A retrieves Device B's public Identity Key ($IK_B$), Signed Prekey ($SPK_B$), Prekey Signature, and an optional One-Time Prekey ($OPK_B$).
   * Device A generates ephemeral keypair ($EK_A$) and performs 4 Diffie-Hellman agreements:
     $$DH_1 = \text{ECDH}(IK_A, SPK_B)$$
     $$DH_2 = \text{ECDH}(EK_A, IK_B)$$
     $$DH_3 = \text{ECDH}(EK_A, SPK_B)$$
     $$DH_4 = \text{ECDH}(EK_A, OPK_B)$$
   * Master Secret $SK = \text{HKDF-Extract}(DH_1 \parallel DH_2 \parallel DH_3 \parallel DH_4)$.
2. **Double Ratchet**:
   * **KDF Chain Ratchet**: Generates fresh symmetric Message Encryption Keys ($MK$) for each packet, guaranteeing **Forward Secrecy**.
   * **DH Ratchet**: Executes an ECDH exchange on every round-trip reply, deriving a fresh Root Key and guaranteeing **Break-in Recovery (Post-Compromise Security)**.

### 6.2 Group Messaging: Group Sender Keys Protocol

To avoid $O(N^2)$ pairwise encryption overhead for family group chats while maintaining high security:
* Each member device generates a cryptographically secure **Sender Key** (comprising a 32-byte Chain Key and a signing keypair).
* The sender distributes this Sender Key to all authorized group members via their established 1:1 pairwise Double Ratchet sessions.
* For each group message, the sender advances its Sender Chain Key via HKDF, derives a message key, encrypts via AES-256-GCM, and signs the ciphertext with its sender signing key.
* **Group Rekeying Policy**: Whenever a member is removed or a device is revoked, all remaining members immediately generate and redistribute fresh Sender Keys. Revoked devices are permanently barred from deriving future message keys.

---

## 7. Local Storage & Hardware-Backed Key Hierarchy

```mermaid
graph TD
    HW[Hardware Keystore / Secure Enclave] -->|Protects| DEK[Database Encryption Key - 256-bit]
    HW -->|Protects| IdentitySign[Device Identity Private Key]
    
    DEK --> DB[(Local Encrypted SQLite - SQLCipher / AES-256)]
    
    DB --> TablesMessages[Messages & Envelopes]
    DB --> TablesOrganizer[Calendar, Tasks, Notes, Lists]
    DB --> TablesSync[Sync Checkpoints & Vector Clocks]
    DB --> TablesVaultMeta[Encrypted Vault Metadata]
    
    UserPass[User PIN / Biometrics] -->|Argon2id + Salt| VaultKey[Personal Vault Master Key]
    VaultKey --> FileStorage[Encrypted Media & Vault Blobs on Filesystem]
```

### 7.1 Separation of Local Storage Layers

1. **Structured Structured State (`packages/storage`)**:
   * Encrypted SQLite via SQLCipher / OP-SQLite utilizing AES-256-CBC with HMAC-SHA512 page integrity verification.
   * Database Encryption Key (DEK) is securely generated on initial install and held in Android Keystore / iOS Keychain.
2. **Binary Media & Vault File Storage**:
   * Stored as chunked encrypted files on the filesystem.
   * Encrypted using AES-256-GCM with a unique 96-bit nonce per chunk and authenticated metadata (size, content hash, MIME type).
3. **Personal Secure Vault**:
   * Isolated from the main database encryption key.
   * Unlocked exclusively via user biometric authentication or dedicated master PIN using Argon2id ($m=64\text{MB}, t=4, p=2$).
   * Family administrators and owners have **no cryptographic means** to access another member's private vault contents.

---

## 8. Conflict-Free Synchronization Engine (`packages/sync`)

The synchronization engine operates deterministically without relying on a central timestamp authority.

### 8.1 Vector Clocks & State-Based CRDTs

1. **Causal Tracking**: Every syncable record contains a composite causal identifier:
   * `entityId`: UUIDv4
   * `version`: Monotonically incrementing integer
   * `vectorClock`: Map of `{ [deviceId: string]: number }`
   * `updatedAt`: Device local timestamp (informational only)
   * `contentHash`: SHA-256 digest of normalized payload
2. **Conflict Resolution Policies by Domain Type**:
   * **Chat Messages**: Append-only log. Deduplication by unique `messageId` and monotonic sequence validation.
   * **Shopping Lists & Tasks**: Multi-value state-based CRDT / Observed-Remove Sets (OR-Set) allowing concurrent item additions, checks, and removals without data loss.
   * **Shared Notes**: Operational Transformation (OT) or block-level CRDT preserving multi-author paragraphs.
   * **Calendar Events**: Causal vector clock with latest deterministic deterministic update tie-break, preserving historical revision logs.

---

## 9. WebRTC Audio & Video Calling Architecture

FamilyVault provides direct peer-to-peer audio, video, and group calls:

1. **Signaling**: Exchanged over FamilyVault's authenticated E2EE transport abstraction (via LAN direct TLS sockets or zero-knowledge relay packets).
2. **Media Encryption**: Native WebRTC SRTP media streams utilizing DTLS 1.2/1.3 with AES-256-GCM.
3. **Identity Verification**: During call setup, DTLS certificate fingerprints are signed by each peer's FamilyVault Device Identity Key ($IK$), eliminating any potential MITM attack during STUN/TURN traversal.
4. **Local Network Bypass**: When peers are on the same Wi-Fi subnet, ICE candidates prioritize host candidates, establishing direct media streams without touching any external STUN/TURN infrastructure.

---

## 10. Bangladesh Six-Season Theme Engine & Design System

FamilyVault features an accessible, modern design system built around Bengali cultural heritage and high-legibility Material 3 principles:

* **Six Seasonal Themes**:
  1. *Grishsho* (Summer): Radiant terracotta, warm ochre, golden mango tones.
  2. *Borsha* (Monsoon): Deep slate indigo, lush emerald moss, raincloud gray.
  3. *Shorot* (Autumn): Kashful white, pristine azure sky, soft cerulean.
  4. *Hemonto* (Late Autumn): Golden paddy field, harvest amber, mist olive.
  5. *Sheet* (Winter): Frosted eucalyptus, fog pearl, crisp pine.
  6. *Boshonto* (Spring): Palash flame crimson, marigold yellow, vibrant coral.
* **Standard Themes**: Light, Dark, and true OLED AMOLED Black (0% battery drain on dark pixels).
* **Internationalization**: 100% string externalization supporting English and Bangla ($\text{বাংলা}$) with dynamic number formatting, localized date calendars, and RTL-ready layout abstractions.

---

## 11. Security Threat Model & Hardening Matrix

| Threat | Attack Vector | Architectural Mitigation |
| :--- | :--- | :--- |
| **Malicious LAN Peer** | Rogue device on same Wi-Fi sniffing or injecting packets | Zero-trust protocol framing; mutual TLS/Noise handshake; all discovery unauthenticated until E2EE pairing. |
| **Rogue Relay Server** | Compromised relay intercepting packets or spoofing peers | Relay receives only encrypted envelopes; has no access to private keys or ratchet states; packets integrity-signed. |
| **Device Theft / Extraction** | Extraction of physical SQLite database or flash storage | SQLCipher full database encryption with Keystore-backed DEK; Vault files protected under separate Argon2id key. |
| **Rooted / Jailbroken OS** | Attacker attaches Frida or debugger to memory space | Native hardware security checks; disabled debug hooks in release builds; sensitive keys retained in Secure Enclave. |
| **Stolen Invite Token** | Intercepted QR code or invite link by third party | One-time nonces; cryptographic expiration (15 min); optional recipient public key binding; anti-replay log. |
| **Member Revocation** | Revoked family member attempting to read past/new data | Instant Group Sender Key rotation; revocation signed by Owner; revoked device ID blacklisted in sync checkpoints. |

---

## 12. Verification & Phased Implementation Roadmap

Development strictly follows the ten-phase discipline defined in the project specification:
* **Phase 0**: Architectural Foundation & Threat Modeling (Current)
* **Phase 1**: Bare React Native Core, DI Container, Design System, Themes & Storage
* **Phase 2**: Identity, Hardware Keyrings, Family Roles & Device Trust
* **Phase 3**: Local LAN Messaging, Offline Queue & Clean Repositories
* **Phase 4**: Nearby Wi-Fi Direct, Multipeer & BLE Transports
* **Phase 5**: Resumable Merkle Sync Engine & Store-and-Forward
* **Phase 6**: Audited Double Ratchet & Group Sender Keys E2EE
* **Phase 7**: Encrypted Media Pipelines & WebRTC HD Audio/Video Calling
* **Phase 8**: Family Organizer (Calendar, Tasks, Notes, Lists, Reminders)
* **Phase 9**: Safety SOS, Time-Bounded Location & Isolated Biometric Vault
* **Phase 10**: System Hardening, Root/Tamper Detection & Production Release

---

## 13. Advanced Threat Defense, Decentralized Sync & Media Architecture

### 13.1 Physical Coercion Defense & Duress Decoy Architecture
To mitigate rubber-hose cryptanalysis, forced unlocks, or hostile interrogation:
1. **Constant-Time Verification**: A secondary Duress PIN is salted and hashed via SHA-256 (`fv_auth_duress_pin_hash`). When evaluated on the lock screen, constant-time comparisons prevent timing side-channels.
2. **Decoy State Machine**: Entering the Duress PIN transitions the application state to `isDuressModeState = true`.
   - `VaultService.ts` diverts queries to synthetic decoy records (routine groceries, public Wi-Fi credentials).
   - `ChatScreen.tsx` displays simulated family chatter with isolated participant IDs (`decoy-self` / `decoy-partner`).
   - Authentic financial/medical records, real family threads, and duress settings are masked.

### 13.2 Shared Family Vault Cryptographic Separation & P2P Sync
1. **Key Derivation**: While personal secrets use an Argon2id key bound to device hardware and user PIN, shared vault items use a deterministic master key derived from `familyId` with HKDF-SHA256 (`family_vault_shared_v1`).
2. **Envelope Broadcast**: Mutations are serialized into `VAULT_SYNC` envelopes (`UPSERT`, `DELETE`, `FULL_SYNC`) and broadcasted across connected peers over LAN or blind relays. Incoming envelopes are signature-verified, decrypted, and upserted into local storage.

### 13.3 1-Tap Cold Backup Container Specification (`.fvbackup`)
1. **Archive Encryption**: Databases, keyrings, and settings are serialized and encrypted using PBKDF2-HMAC-SHA256 (60,000 iterations) + AES-256-GCM with a 96-bit random nonce and 128-bit authentication tag.
2. **Native Intent Export**: Sanitize base64 payloads and export `.fvbackup` containers directly to USB drives, external SD cards, or Downloads.
3. **Atomic Verification**: Restoring validates pre-flight SHA-256 checksums and auth tags prior to atomic database replacement and re-keying.

### 13.4 Native Audio HAL AEC & Dynamic Jitter Guard
1. **Hardware AEC / NS**: Initializes `AudioRecord` with `USAGE_VOICE_COMMUNICATION`, enabling Android HAL hardware acoustic echo cancellation and noise suppression.
2. **25-Frame Ring Jitter Buffer & Underrun Gate**: Enqueues incoming UDP voice packets into a thread-safe `LinkedBlockingQueue<ByteArray>(25)`. A dedicated playback thread enforces a 60ms initial buffer and a dynamic 2-frame (40ms) underrun gate upon queue starvation, eliminating audio pops, crackles, and mutual muting.
3. **Buffer Hardening**: Voice datagram sockets are sized to 256 KB to absorb network transmission bursts.

### 13.5 Native Video Surface Blitting & Monotonic Sequencing
1. **Thread-Synchronized Surface Locking**: Decoded video frames render to a hardware double-buffered `TextureView` (`NativeVideoView.kt`). The `lockCanvas()` and `unlockCanvasAndPost()` pipeline is guarded by `synchronized(renderLock)` to eliminate surface collision crashes.
2. **Fast-Path 16-Bit RGB_565 Decoding**: Frames decode using `Bitmap.Config.RGB_565` (16-bit color, 50% less RAM, hardware blit acceleration) with bilinear filtering and dithering (`Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG`), providing smooth 20 FPS video even on budget hardware.
3. **Monotonic Frame Sequencing**: Monotonic frame counters (`lastRenderedVideoFrameSeq`) reject out-of-order and delayed UDP packets, preventing reverse video motion jitter.
4. **Buffer Hardening**: Video datagram sockets are sized to 1 MB.

### 13.6 In-Chat High-Speed File Beam & Touch-Draggable Drawer
1. **Wi-Fi Direct P2P Group**: Devices negotiate an ad-hoc Wi-Fi Direct connection operating at 50–100 Mbps.
2. **Touch-Draggable Ergonomics**: Docked inside an illuminated pill button (`#0284C7`, border `#38BDF8`, elevation 3) within a horizontal `<ScrollView horizontal>` in `ChatScreen.tsx`. All action buttons enforce `flexShrink: 0`, preventing compression on narrow screens.

### 13.7 Multi-Country Emergency Dispatch Matrix
1. **Verified Dispatch Lines**: Built-in emergency dispatch numbers across 10 regions: Bangladesh (999, 109, 1090), US (911, 988), UK (999, 111), India (112, 100), Canada (911, 988), Australia (000, 13 11 14), UAE (999, 998), Saudi Arabia (911, 997), Pakistan (15, 1122), and European Union (112).
2. **ICE Direct Dial**: Persistent 1-tap direct phone dialing (`tel:`) from the primary SOS screen.

### 13.8 Bengali Cultural Alpona Design Specification
1. **Alpona Folk Art Lines**: Reusable `AlponaOrnamentalLine` component (`~ ৹ ~ 🌺 ~ ৹ ~ ☀️ ~ ৹ ~ 🥭 ~ ৹ ~`) infuses traditional Bengal artistic heritage into headers and cards.
2. **Four-Corner Botanical Flourishes**: Cards feature botanical glyphs (`❀`, `✿`, `❖`), top accent borders (`borderTopWidth: 2.5 - 4`), and bottom border accents.

---

This document serves as the binding architectural contract for all subsequent modules and implementations.
