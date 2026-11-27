# 🧪 Testing & Verification Guide (TESTING_AND_VERIFICATION.md)

**Document Version:** 1.1.0  
**Status:** Canonical Quality Assurance & Verification Specification  
**Scope:** Automated Test Suites, Static Analysis, Cryptographic Validation, Keystore Persistence, Relay Verification, and Physical Device Testing  

---

## 📑 Table of Contents

- [1. Quality Assurance Philosophy & Testing Pyramid](#1-quality-assurance-philosophy--testing-pyramid)
- [2. Automated Verification Suites](#2-automated-verification-suites)
  - [2.1 Static Analysis & TypeScript Typecheck](#21-static-analysis--typescript-typecheck)
  - [2.2 Cryptographic Primitive Suite](#22-cryptographic-primitive-suite)
  - [2.3 Storage & Persistence Suite](#23-storage--persistence-suite)
  - [2.4 Transport & Mesh Networking Suite](#24-transport--mesh-networking-suite)
  - [2.5 Synchronization & CRDT Convergence Suite](#25-synchronization--crdt-convergence-suite)
  - [2.6 UI State Machine & Flow Suite](#26-ui-state-machine--flow-suite)
  - [2.7 Hermes Bundle VM Execution Test](#27-hermes-bundle-vm-execution-test)
  - [2.8 Hardware Keystore Persistence Suite](#28-hardware-keystore-persistence-suite)
  - [2.9 Zero-Knowledge Relay Integration Suite](#29-zero-knowledge-relay-integration-suite)
- [3. Physical Android Device Test Protocol](#3-physical-android-device-test-protocol)
  - [3.1 Chat UI & Instant Optimistic Messaging](#31-chat-ui--instant-optimistic-messaging)
  - [3.2 Call Screen Status Bar & Contrast Verification](#32-call-screen-status-bar--contrast-verification)
  - [3.3 Vault Modal & Soft Keyboard Scrolling Verification](#33-vault-modal--soft-keyboard-scrolling-verification)
  - [3.4 Safety SOS & Offline Geolocation Verification](#34-safety-sos--offline-geolocation-verification)
  - [3.5 Family Onboarding & App Restart Persistence Verification](#35-family-onboarding--app-restart-persistence-verification)
  - [3.6 Bengali 6-Season Adaptive Theming & Particle Verification](#36-bengali-6-season-adaptive-theming--particle-verification)
  - [3.7 Sovereign Family Memories & Photo Timeline Verification](#37-sovereign-family-memories--photo-timeline-verification)
  - [3.8 Security Center & Device Trust Auditor Verification](#38-security-center--device-trust-auditor-verification)
  - [3.9 Cross-City / Cross-Country Relay Multi-Device Verification](#39-cross-city--cross-country-relay-multi-device-verification)
  - [3.10 Secret Creator Easter Egg Verification](#310-secret-creator-easter-egg-verification)
  - [3.11 Profile Name & Nickname Edit Verification](#311-profile-name--nickname-edit-verification)
  - [3.12 Screenshot & Screen Recording Prevention (FLAG_SECURE) Verification](#312-screenshot--screen-recording-prevention-flag_secure-verification)
  - [3.13 In-App Relay Setup Guide Verification](#313-in-app-relay-setup-guide-verification)
  - [3.14 Duress PIN & Decoy Vault Verification](#314-duress-pin--decoy-vault-verification)
  - [3.15 1-Tap Cold Backup & Restore Verification](#315-1-tap-cold-backup--restore-verification)
  - [3.16 High-Speed Wi-Fi Direct Beam & Draggable Quick Action Bar Verification](#316-high-speed-wi-fi-direct-beam--draggable-quick-action-bar-verification)
  - [3.17 Native Hardware Audio Call (Echo Cancellation & Jitter Buffer) Verification](#317-native-hardware-audio-call-echo-cancellation--jitter-buffer-verification)
  - [3.18 Native TextureView Video Call (0% Flicker & RGB_565 Fast-Path) Verification](#318-native-textureview-video-call-0-flicker--rgb_565-fast-path-verification)
  - [3.19 Safety SOS 10-Country Helplines & ICE Dialing Verification](#319-safety-sos-10-country-helplines--ice-dialing-verification)
  - [3.20 Shared Family Vault P2P Sync Verification](#320-shared-family-vault-p2p-sync-verification)
  - [3.21 Bengali Cultural Alpona Motifs & Universal Card Decoration Verification](#321-bengali-cultural-alpona-motifs--universal-card-decoration-verification)
  - [3.22 Onboarding Identity Preset Verification](#322-onboarding-identity-preset-verification)
- [4. Release APK Build & Integrity Verification](#4-release-apk-build--integrity-verification)
- [5. Release iOS IPA Build, Sideloading & Integrity Verification](#5-release-ios-ipa-build-sideloading--integrity-verification)

---

## 1. Quality Assurance Philosophy & Testing Pyramid

In a sovereign, zero-knowledge, local-first operating system, software regressions can directly jeopardize user confidentiality or lock users out of their personal archives. FamilyVault employs a multi-tier testing strategy:

```
                  ┌──────────────────────────────┐
                  │    Physical Device Testing   │
                  │   (UI, Hardware Enclave, GPS)│
                  ├──────────────────────────────┤
                  │    Hermes VM Bundle Test     │
                  │   (Polyfills & Engine Safety)│
                  ├──────────────────────────────┤
                  │   Integration Suites (8x)    │
                  │(Crypto, Storage, Keystore,   │
                  │ Relay, Sync, Transport, UI)  │
                  ├──────────────────────────────┤
                  │   100% Strict Typecheck      │
                  │  (Composite tsc -b across 9) │
                  └──────────────────────────────┘
```

---

## 2. Automated Verification Suites

### 2.1 Static Analysis & TypeScript Typecheck

FamilyVault strictly prohibits TypeScript `any` escapes and enforces composite project references across all 9 monorepo packages.

```bash
# Execute composite typecheck across all packages:
npm run typecheck
```

**Validation Criteria:**
- Output MUST exit with `0` errors.
- Every package (`shared-types`, `domain`, `crypto`, `protocol`, `transport`, `sync`, `storage`, `core`, and `apps/mobile`) must compile cleanly.

---

### 2.2 Cryptographic Primitive Suite

Validates that all cryptographic algorithms produce deterministic, standard-compliant results and that constant-time guarantees hold.

```bash
node scripts/verify-crypto.js
```

**Test Coverage:**
1. **CSPRNG High-Entropy Generation**: Validates 32-byte non-zero random output from hardware-backed entropy sources.
2. **AES-256-GCM AEAD Encryption**:
   - Ciphertext length matches plaintext length.
   - Generates a valid 16-byte authentication tag.
   - Successful decryption recovers the exact original plaintext.
   - **Tamper Detection**: Bit-flipped ciphertext is rejected with an authentication failure error.
3. **Ed25519 Signatures (RFC 8032)**: Validates digital signature generation and verification with public keys.
4. **X25519 Diffie-Hellman Key Agreement (RFC 7748)**: Verifies that both Alice and Bob compute identical shared secrets.

**Expected Output:**
```text
=== FAMILYVAULT CRYPTOGRAPHIC VALIDATION SUITE ===
  [PASS] CSPRNG returns correct 32 bytes length
  [PASS] CSPRNG returns non-zero high-entropy data
  [PASS] Pure AES-256-GCM ciphertext length equals plaintext length
  [PASS] Pure AES-256-GCM produces valid 16-byte authentication tag
  [PASS] Pure AES-256-GCM successfully decrypts to exact plaintext
  [PASS] Tampered ciphertext is detected and rejected with auth failure
  [PASS] Ed25519 signature successfully validates with public key
  [PASS] X25519 Diffie-Hellman generates identical shared secrets
=== RESULTS: 11 passed, 0 failed ===
```

---

### 2.3 Storage & Persistence Suite

Validates encrypted SQLite schema creation, atomic transactions, and entity repository persistence across restarts.

```bash
node scripts/verify-storage.js
```

**Expected Output:**
```text
=== FAMILYVAULT STORAGE & REPOSITORY PERSISTENCE SUITE ===
  [PASS] Driver inserts and finds row
  [PASS] Transaction rollback successfully reverted atomic state
  [PASS] User & Device Repository persistence across re-instantiation
  [PASS] Message Repository persistence across disk instances
  [PASS] Task & Vault document persisted with metadata
  [PASS] Security audit trail persisted without Math.random
=== STORAGE SUITE RESULTS: 16 passed, 0 failed ===
```

---

### 2.4 Transport & Mesh Networking Suite

Validates dynamic radio switching, packet serialization, and discovery framing.

```bash
node scripts/verify-transport.js
```

---

### 2.5 Synchronization & CRDT Convergence Suite

Validates state-based Observed-Remove Sets (OR-Set), Vector Clock monotonicity, and Merkle tree branch reconciliation.

```bash
node scripts/verify-sync.js
```

---

### 2.6 UI State Machine & Flow Suite

Validates authentication, navigation, and state machines across all feature slices.

```bash
node scripts/verify-ui-flows.js
```

---

### 2.7 Hermes Bundle VM Execution Test

Validates that the production Metro bundle loads and executes inside Node's V8 VM without undefined runtime global references:

```bash
# Generate bundle:
node scripts/build_bundles.js android

# Patch polyfills:
node scripts/patch-bundles.js

# Test in VM:
node scripts/test-bundle.js
```

---

### 2.8 Hardware Keystore Persistence Suite

Validates that cryptographic secret keys stored via `KeyStoreService` survive process death, application restarts, and simulated operating system reboots.

```bash
node scripts/verify-keystore.js
```

**Expected Output:**
```text
=== FAMILYVAULT KEYSTORE PERSISTENCE SUITE ===
  [PASS] Store A successfully caches and retrieves key
  [PASS] Store B (new process instance) successfully finds key on disk
  [PASS] Store B retrieved identical bytes from disk persistence
  [PASS] Key remains deleted across process instances
=== KEYSTORE RESULTS: 4 passed, 0 failed ===
```

---

### 2.9 Zero-Knowledge Relay Integration Suite

Validates that the lightweight Node.js relay server runs cleanly and accepts blind WebSocket connections:

```bash
# Start relay server:
node scripts/relay_server.js 45679

# In a separate terminal, test health endpoint:
curl http://localhost:45679/health
```

**Expected Health Response:**
```json
{"status":"healthy","uptime":5,"rooms":0,"activeInvites":0}
```

---

## 3. Physical Android Device Test Protocol

### 3.1 Chat UI & Instant Optimistic Messaging
- [ ] **Test Step**: Send a text message in Family Group.
- [ ] **Expected Result**: The message bubble appears **instantly** in the feed with `✓` without any visual delay or UI freezing.
- [ ] **Test Step**: Collapse and expand the search bar and attachment drawer.
- [ ] **Expected Result**: Controls collapse smoothly to maximize chat reading space.
- [ ] **Test Step**: Send a message while peer is offline; reconnect peer.
- [ ] **Expected Result**: The offline outbox automatically drains and synchronizes.

### 3.2 Call Screen Status Bar & Contrast Verification
- [ ] **Test Step**: Initiate a peer call on a light seasonal theme (e.g. Grishsho or Sheet).
- [ ] **Expected Result**: Call header elements respect status bar cutouts; all button labels and text remain high-contrast and legible.

### 3.3 Vault Modal & Soft Keyboard Scrolling Verification
- [ ] **Test Step**: Navigate to **Vault** → Tap **"+ New Secret"**.
- [ ] **Test Step**: Tap inside the "Secret Value / Password" text field to open the Android soft keyboard.
- [ ] **Expected Result**:
  - The modal card limits its height to 85% of the screen.
  - The inner form smoothly scrolls up.
  - The **"Cancel"** and **"Save Encrypted Item"** buttons remain accessible and can be scrolled into view and tapped while the keyboard is active.

### 3.4 Safety SOS & Offline Geolocation Verification
- [ ] **Test Step**: Navigate to **Safety** screen on a device without active Google Play Services or on airplane mode.
- [ ] **Test Step**: Tap **"Trigger SOS"** or **"Share Live Location"**.
- [ ] **Expected Result**:
  - **NO** popup error dialog stating `"Location Error: Geolocation is unavailable on this device"` appears.
  - The native Android `LocationManager` queries the device's hardware GPS/Network provider directly.
  - If location coordinates are completely disabled at the OS level, safe fallback coordinates are attached without interrupting the emergency broadcast.

### 3.5 Family Onboarding & App Restart Persistence Verification
- [ ] **Test Step**: Register a new Family on Device A.
- [ ] **Test Step**: Generate a family invite code.
- [ ] **Test Step**: On Device B, enter the invite code to join.
- [ ] **Expected Result**: Enrollment succeeds immediately without failing on uncompleted LAN discovery.
- [ ] **Test Step**: Send 3 messages in the family chat.
- [ ] **Test Step**: Force close the app from Android Recent Apps, then reopen.
- [ ] **Expected Result**:
  - Family membership remains active (no reset to onboarding).
  - All 3 messages persist and render in the chat feed.

### 3.6 Bengali 6-Season Adaptive Theming & Particle Verification
- [ ] **Test Step**: Navigate to **Settings** → **Cultural Theme Engine**.
- [ ] **Test Step**: Cycle through all 6 seasons (**গ্রীষ্ম, বর্ষা, শরৎ, হেমন্ত, শীত, বসন্ত**).
- [ ] **Expected Result**:
  - Primary, surface, card, and text colors transition smoothly.
  - 60fps floating weather particles (sparks, rain ripples, clouds, dew, snowflakes, flower petals) render smoothly without dropped frames.
  - Atmospheric background watermarks (Kashful, Lotus, Aman paddy, Mustard blossoms, Shimul petals) appear crisp with 0.16–0.22 opacity.
  - All labels remain legible in both English and Bangla ($\text{বাংলা}$).

### 3.7 Sovereign Family Memories & Photo Timeline Verification
- [ ] **Test Step**: Navigate to **Memories** tab.
- [ ] **Test Step**: Tap **"Add Memory"** and select a photo or preset image with caption.
- [ ] **Expected Result**: The memory post appears chronologically in the timeline with sender avatar and formatted date.
- [ ] **Test Step**: React with an emoji (❤️, 👏, 🌟).
- [ ] **Expected Result**: Reaction count increments and persists locally.

### 3.8 Security Center & Device Trust Auditor Verification
- [ ] **Test Step**: Navigate to **Security** tab.
- [ ] **Expected Result**:
  - Overall Security Score (0–100%) is displayed with health recommendations.
  - Active device list shows current device marked as `VERIFIED`.
- [ ] **Test Step**: Inspect Security Audit Event log.
- [ ] **Expected Result**: Log displays recent events (`AUTH_SUCCESS`, `KEY_VERIFIED`, etc.) with timestamps.

### 3.9 Cross-City / Cross-Country Relay Multi-Device Verification
- [ ] **Test Step**: Start relay server via `node scripts/relay_server.js 45679`.
- [ ] **Test Step**: Configure relay URL in Settings on Device A and Device B (on different Wi-Fi networks or mobile 4G/5G).
- [ ] **Test Step**: Tap **"Ping"** on both devices.
- [ ] **Expected Result**: Status indicator turns green (`🟢 Relay Connected`).
- [ ] **Test Step**: Send message from Device A to Device B.
- [ ] **Expected Result**: Message is securely delivered via blind relay and decrypted on Device B.

### 3.10 Secret Creator Easter Egg Verification
- [ ] **Test Step**: Navigate to **Settings** tab.
- [ ] **Test Step**: Scroll to bottom and tap the version label `FamilyVault v1.0.0` rapidly 6 times.
- [ ] **Expected Result**:
  - Tap counter displays remaining taps needed.
  - On the 6th tap, a golden modal appears: `"created by MD MOHIT JAHAN SHUVO - Lead Architect & Chief Creator"`.

### 3.11 Profile Name & Nickname Edit Verification
- [ ] **Test Step**: Navigate to **Settings** tab.
- [ ] **Test Step**: In the Profile & Identity card, tap **"✏️ Edit Name / নাম পরিবর্তন"**.
- [ ] **Test Step**: Enter a new Full Name (e.g., `Abrar Jahan`) and Family Nickname (e.g., `Dad`), then tap **"Save Changes / সংরক্ষণ করুন"**.
- [ ] **Expected Result**:
  - The profile card immediately displays the updated names.
  - All chat headers, drawer headers, and member lists refresh instantly.
  - Force close and reopen the app: updated names persist cleanly from SQLite without reverting.

### 3.12 Screenshot & Screen Recording Prevention (`FLAG_SECURE`) Verification
- [ ] **Test Step**: With FamilyVault open, attempt to take a hardware screenshot (`Power + Volume Down`).
- [ ] **Expected Result**:
  - Android rejects the screenshot with a system alert: *"Can't take screenshot due to security policy"* (or produces an entirely blank black PNG).
- [ ] **Test Step**: Open the Android Recent Apps / Task-Switcher view.
- [ ] **Expected Result**: The FamilyVault app thumbnail appears as a solid black / blank shielded window with zero visible content.
- [ ] **Test Step**: Run a third-party screen recording application and interact with FamilyVault.
- [ ] **Expected Result**: The resulting video recording shows pure black frames whenever FamilyVault is on screen.
- [ ] **Test Step**: Navigate to **Settings** → **Security Controls** and inspect the **"🛡️ Screenshot & Screen Capture Protection"** status.

### 3.13 In-App Relay Setup Guide Verification
- [ ] **Test Step**: Navigate to **Settings** tab → **Global Family Relay (Worldwide)** card.
- [ ] **Test Step**: Tap **"📖 How to Setup Relay Guide & Instructions / রিলে সার্ভার সেটআপ নির্দেশিকা"**.
- [ ] **Expected Result**:
  - An interactive bilingual modal opens cleanly.
  - Highlights **Option 1: Setup Direct on Phone (100% Mobile - No PC Required)**.
  - Tap **"📱 1-Tap: Set This Phone as Family Relay"**: the app sets this phone's IP and port (`ws://<IP>:45679`), saves configuration, and displays an active confirmation alert.
  - Also displays copyable terminal commands for Option 2 (Home PC) and Option 3 (24/7 VPS).
- [ ] **Test Step**: On the Relay Card itself, tap **"📱 Set as Phone Relay / এই ফোনকে রিলে করুন"**.
- [ ] **Expected Result**: Relay URL input immediately populates with `ws://<Local_IP>:45679` and saves configuration.

### 3.14 Duress PIN & Decoy Vault Verification
1. Navigate to **Settings** → **Security** → **Duress PIN (Coercion Defense)**.
2. Set a 4-digit secondary Duress PIN (e.g., `9999`).
3. Lock the application.
4. On the lock screen, enter `9999`.
5. - [ ] **Expected Result**: App unlocks into Decoy mode. Personal Vault displays mock items (grocery notes, gym Wi-Fi). Real sensitive records and Duress settings are hidden. Chat feed renders mock family chores chatter.

### 3.15 1-Tap Cold Backup & Restore Verification
1. Navigate to **Settings** → **Encrypted Cold Backup & Restore**.
2. Tap **Create Cold Backup Now (.fvbackup)**.
3. - [ ] **Expected Result**: Backup generated, encrypted via PBKDF2 + AES-256-GCM, saved to Downloads directory, and Android share sheet opens.
4. Tap **Restore Cold Backup Archive**, select the generated archive, and enter passphrase.
5. - [ ] **Expected Result**: Checksum verified, database atomically replaced, and state restored.

### 3.16 High-Speed Wi-Fi Direct Beam & Draggable Quick Action Bar Verification
1. In `ChatScreen.tsx`, observe the bottom action bar below the message input.
2. Swipe left and right across the toolbar.
3. - [ ] **Expected Result**: Toolbar smoothly scrolls horizontally with zero clipping. All buttons (Voice, Photo, Video, File, Poll, Beam) maintain full size without compression (`flexShrink: 0`).
4. Observe the `⚡ Beam (WiFi)` action button.
5. - [ ] **Expected Result**: Rendered as an illuminated, rounded pill button (`#0284C7`, border `#38BDF8`, elevation 3) with comfortable right margin (`paddingRight: 24`).
6. Tap `⚡ Beam (WiFi)`.
7. - [ ] **Expected Result**: Beam modal opens, initiates Wi-Fi Direct discovery, displays transfer progress, and transfers media at 50–100 Mbps.

### 3.17 Native Hardware Audio Call (Echo Cancellation & Jitter Buffer) Verification
1. Initiate an audio call between two physical devices placed 30 cm apart.
2. Speak continuously into both devices simultaneously.
3. - [ ] **Expected Result**: Hardware AEC suppresses acoustic feedback loops. Dynamic 2-frame (40ms) underrun jitter protection prevents dropouts, clicks, pops, and mutual muting.
4. Test on a budget 2 GB RAM device:
5. - [ ] **Expected Result**: Memory remains under 65 MB, voice audio stays fluid and crystal clear.

### 3.18 Native TextureView Video Call (0% Flicker & RGB_565 Fast-Path) Verification
1. Initiate a video call between two physical devices.
2. Observe remote and local video feeds.
3. - [ ] **Expected Result**: Native double-buffered `NativeVideoView` renders smooth 20 FPS video with zero screen flicker or white flashes.
4. Verify surface synchronization:
5. - [ ] **Expected Result**: `synchronized(renderLock)` prevents canvas locking collisions during rapid call toggling or orientation changes.
6. Verify anti-jitter:
7. - [ ] **Expected Result**: Monotonic frame counters (`lastRenderedVideoFrameSeq`) ensure out-of-order UDP packets are discarded without reverse motion stutter.
8. Verify video rendering:
9. - [ ] **Expected Result**: Fast-path 16-bit `RGB_565` blitting with bilinear filtering and dithering ensures high clarity with minimal GPU texture transfer latency.

### 3.19 Safety SOS 10-Country Helplines & ICE Dialing Verification
1. Open the **Safety** screen and tap the `📞 Helplines & ICE` tab.
2. Tap country chips (`BD`, `US`, `UK`, `IN`, `CA`, `AU`, `AE`, `SA`, `PK`, `EU`).
3. - [ ] **Expected Result**: Country-specific emergency dispatch numbers display immediately. Tapping an action button opens the native phone dialer (`tel:`).
4. Verify ICE direct dialing:
5. - [ ] **Expected Result**: Pre-configured emergency contacts are rendered prominently with 1-tap call triggers.

### 3.20 Shared Family Vault P2P Sync Verification
1. On Device A, open **Vault** → **Shared Family Vault** and add a new shared document.
2. Connect Device B to the same LAN / Relay.
3. - [ ] **Expected Result**: Device B receives `VAULT_SYNC` packet, decrypts record using the shared family key, and displays the document in the Shared Vault list.

### 3.21 Bengali Cultural Alpona Motifs & Universal Card Decoration Verification
1. Browse across all primary screens: **Chats**, **Organizer**, **Safety**, **Vault**, **Memories**, **Security Center**, **Settings**, and **Call**.
2. - [ ] **Expected Result**: All primary cards feature top accent borders (`borderTopWidth: 2.5 - 4`), 4-corner botanical flourishes (`❀`, `✿`, `❖`), and soft elevation.
3. In `ChatScreen.tsx`, check the empty state welcome card and top header divider.
4. - [ ] **Expected Result**: Displays the authentic `AlponaOrnamentalLine` motif (`~ ৹ ~ 🌺 ~ ৹ ~ ☀️ ~ ৹ ~ 🥭 ~ ৹ ~`).

### 3.22 Onboarding Identity Preset Verification
1. Open the onboarding signup screen on a fresh app installation.
2. Inspect the **Full Name** input field placeholder.
3. - [ ] **Expected Result**: Placeholder displays **"Mohit Jahan"** in English and **"মোহিত জাহান"** in Bengali mode.

---

## 4. Release APK Build & Integrity Verification

To compile the production release APK with warm Gradle caching and polyfill injection:

```cmd
# Fast Incremental Build (~2 minutes):
fast_build.bat
```
*(or PowerShell: `powershell -ExecutionPolicy Bypass -File fast_build.ps1`)*

```powershell
# Clean Build via Script:
powershell -ExecutionPolicy Bypass -File scripts\build_apk.ps1
```

```bash
# Manual Gradle execution (Linux / macOS / Windows):
cd apps/mobile/android
./gradlew assembleRelease -x lint --daemon
```

### Artifact Locations:
- **Gradle Release Output**:
  `apps/mobile/android/app/build/outputs/apk/release/FamilyVault.apk`
- **Root Directory Target**:
  `FamilyVault.apk`

### Artifact Integrity Checks:
```powershell
# Verify file size (36,042,098 bytes / 34.37 MB):
Get-Item FamilyVault.apk | Select-Object Length

# Verify SHA256 checksum:
Get-FileHash -Path FamilyVault.apk -Algorithm SHA256
```

**Target SHA-256**:
`d632be8e9fe19cbd17143ef81bd67971eedc16f0ea896592129916608b695cbc`

---

## 5. Release iOS IPA Build, Sideloading & Integrity Verification

To compile the production release iOS JavaScript bundle, configure the Hermes engine, and package the standalone `.ipa` archive via a single command:

```cmd
# Fast 1-Command Build (~15s):
fast_build_ipa.bat
```
*(or via npm: `npm run build:ipa`, or PowerShell: `powershell -ExecutionPolicy Bypass -File fast_build_ipa.ps1`)*

```bash
# Direct Node CLI execution:
node scripts/build_ipa.js
```

### Artifact Locations:
- **Xcode / Payload App Bundle**:
  `apps/mobile/ios/build/Payload/FamilyVault.app`
- **Root Directory Target**:
  `FamilyVault.ipa`

### Artifact Integrity Checks:
```bash
# Automated integrity inspection:
npm run check:ipa
```
```powershell
# Manual PowerShell verification:
Get-Item FamilyVault.ipa | Select-Object Length
Get-FileHash -Path FamilyVault.ipa -Algorithm SHA256
```

**Target SHA-256**:
`bfb173059d63a4aa554df88a9d9b18cbdbf41ca114f150ac8da06f1f1fd599d9`

> [!IMPORTANT]
> **APK vs IPA Binary Composition Note:**
> - **Android APK (34.37 MB)**: Includes 4 full native C++ architecture libraries (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`) totalling ~30 MB, plus ~3.5 MB of Dalvik bytecode (`classes.dex`), and the JavaScript bundle.
> - **Windows-Bundled IPA (2.68 MB)**: Contains 100% of the TypeScript codebase, UI screens, and cryptographic engines in `main.jsbundle` (5.2 MB raw, 2.68 MB compressed) plus `Info.plist` and asset catalogs.
> - **Full Native Mach-O Compilation (25–35 MB)**: Apple's native Mach-O compiler and iOS SDK are proprietary to macOS. To build the full native binary with CocoaPods frameworks and executable Mach-O payload, build on a Mac or trigger our GitHub Actions workflow at [`.github/workflows/build-ios.yml`](../.github/workflows/build-ios.yml).

### iOS Sideloading & Device Verification Protocol:
1. Connect physical iPhone or iPad to PC via USB cable.
2. Launch **Sideloadly** or **AltServer**.
3. Drag `FamilyVault.ipa` into Sideloadly and enter your Apple ID to sign and install.
4. On iPhone, navigate to **Settings** → **General** → **VPN & Device Management** and trust the developer certificate.
5. Launch **FamilyVault**: verify zero crash, Hermes engine boot, local SQLite initialization, Bonjour / mDNS peer discovery, and seasonal theme rendering.
