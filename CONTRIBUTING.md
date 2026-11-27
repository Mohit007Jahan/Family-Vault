# 🤝 Contributing to FamilyVault

Thank you for your interest in contributing to **FamilyVault**! FamilyVault is a security-first, local-first, zero-cloud family operating system designed to give families complete sovereign control over their communications, coordination, memories, and personal secrets.

Because FamilyVault handles critical family privacy, cryptographic keys, personal archives, and emergency safety telemetry, we enforce rigorous architectural and cryptographic standards. Please read this guide carefully before submitting issues or pull requests.

---

## 📑 Table of Contents

- [1. Non-Negotiable Core Tenets](#1-non-negotiable-core-tenets)
- [2. Monorepo Structure & Package Boundaries](#2-monorepo-structure--package-boundaries)
- [3. Development Environment Setup](#3-development-environment-setup)
- [4. Coding & Architecture Standards](#4-coding--architecture-standards)
  - [4.1 Clean Architecture & Inversion of Control](#41-clean-architecture--inversion-of-control)
  - [4.2 Cryptographic Hygiene](#42-cryptographic-hygiene)
  - [4.3 Strict TypeScript & Zero Any](#43-strict-typescript--zero-any)
  - [4.4 Native Android Modules & Hardware Surface Rendering](#44-native-android-modules--hardware-surface-rendering)
  - [4.5 UI Ergonomics, Touch Draggability & Cultural Design Standards](#45-ui-ergonomics-touch-draggability--cultural-design-standards)
- [5. Verification & Testing Requirements](#5-verification--testing-requirements)
- [6. Pull Request Lifecycle & Review Checklist](#6-pull-request-lifecycle--review-checklist)
- [7. Reporting Security Vulnerabilities](#7-reporting-security-vulnerabilities)

---

## 1. Non-Negotiable Core Tenets

Every contribution must honor the core tenets established in the [Master Architecture Specification](docs/pro_arch.md):

1. **Zero-Cloud & No Firebase**: Never introduce dependencies on Firebase (Auth, Firestore, Cloud Storage, Analytics, FCM) or centralized cloud databases.
2. **Local-First & Offline-First**: Every user feature must execute completely offline against the local encrypted database. Network connectivity is an enhancement for synchronization, never a hard prerequisite.
3. **Never Trust the Network**: All network paths (LAN, Wi-Fi Direct, Bluetooth, WebRTC, Relays) are treated as hostile. Plaintext data must never travel over any socket.
4. **Audited Cryptographic Primitives**: Never invent custom ciphers, hashing schemes, or MACs. Use only audited primitives: AES-256-GCM, Ed25519, X25519, Argon2id, HKDF, and SHA-256.
5. **No 24/7 Background Tracking**: Emergency location features must remain strictly time-bounded (15m, 1h, or explicit stop). Never introduce perpetual background tracking services.

---

## 2. Monorepo Structure & Package Boundaries

FamilyVault is organized as an NPM Workspaces monorepo. Dependencies flow strictly from outer layers to inner layers:

```
[apps/mobile] ──► [packages/core] ──► [packages/domain] ◄── [packages/crypto, storage, transport, sync]
```

- **`packages/shared-types`**: Universal TypeScript interfaces, enums, causal headers, and DTOs.
- **`packages/domain`**: Pure business models, entities, and abstract interfaces (Ports). Zero external dependencies.
- **`packages/crypto`**: Hardware keystore wrappers, AEAD encryption, Ed25519 signatures, X25519 key agreements.
- **`packages/protocol`**: E2EE state machines (X3DH, Double Ratchet, Sender Keys).
- **`packages/transport`**: Multi-radio multiplexer, LAN sockets, BLE, mDNS discovery.
- **`packages/sync`**: Vector Clocks, Lamport timestamps, ORSet CRDTs, Merkle tree state reconciliation.
- **`packages/storage`**: Encrypted SQLite / SQLCipher database engine and repository adapters.
- **`packages/core`**: Application services, use case orchestrators, dependency injection container.
- **`apps/mobile`**: React Native Bare CLI mobile client (Android Kotlin & iOS Swift).

---

## 3. Development Environment Setup

### 3.1 Prerequisites
- **Node.js**: `v20.x` or `v22.x` (LTS)
- **NPM**: `v10.x` or higher
- **JDK**: OpenJDK 17 or 19 (`C:\Program Files\Java\jdk-19` or `/usr/lib/jvm/java-19`)
- **Android SDK**: API 34 (Android 14) with Build Tools `34.0.0`
- **Android NDK**: `26.1.10909125`

### 3.2 Workspace Bootstrap
```bash
# Clone the repository
git clone https://github.com/YourUsername/FamilyVault.git
cd FamilyVault

# Install dependencies across all workspaces
npm install

# Build all TypeScript packages in dependency order
npm run build

# Run TypeScript compilation checks
npm run typecheck

# Fast incremental release build (warm Gradle daemon + bundle polyfills in ~2m):
fast_build.bat
# (or PowerShell: powershell -ExecutionPolicy Bypass -File fast_build.ps1)
```

---

## 4. Coding & Architecture Standards

### 4.1 Clean Architecture & Inversion of Control
- Screens (`apps/mobile/src/features/*`) must only interact with Application Services provided by `ServiceContainer.ts`.
- Never write direct SQL queries, raw socket transmissions, or file system operations inside React components.
- Wrap asynchronous calls in proper error boundaries and `try/catch` handlers.

### 4.2 Cryptographic Hygiene
- **Never use `Math.random()`** for security tokens, nonces, IVs, or entity IDs. Always use `CSPRNG` via `crypto.getRandomValues()`.
- Ensure nonces are **never reused** with the same symmetric key.
- Sensitive credentials, PIN hashes, and private keys must be stored in the hardware keystore via `KeyStoreService.ts`, never in unencrypted AsyncStorage.

### 4.3 Strict TypeScript & Zero Any
- All packages are compiled under `"strict": true`.
- Avoid using `any` or unchecked type assertions (`as any`). Define explicit interfaces in `packages/shared-types` or `packages/domain`.
- Maintain complete documentation comments and docstrings.

### 4.4 Native Android Modules & Hardware Surface Rendering
- Real-time media (video streaming, voice PCM) must avoid passing high-bandwidth Base64 frames across the Hermes JavaScript bridge.
- Video playback must utilize native hardware double-buffering via `NativeVideoView` (`TextureView`) with thread-synchronized canvas blitting (`synchronized(renderLock)`) to eliminate concurrent access crashes and flicker.
- Fast-path 16-bit decoding with `Bitmap.Config.RGB_565` and bilinear filtering/dithering (`Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG`) must be used for camera frames, cutting memory consumption in half for low-end device performance.
- Monotonic frame sequence tracking (`lastRenderedVideoFrameSeq`) must be enforced on UDP video streams to discard out-of-order delayed packets and prevent reverse-motion jitter.
- UDP kernel socket buffers must be generously allocated (1 MB for video, 256 KB for audio) with a dynamic 2-frame (40ms) underrun buffer gate in the audio playback thread to prevent clipping and distortion.

### 4.5 UI Ergonomics, Touch Draggability & Cultural Design Standards
- Horizontal action bars and toolbars (e.g. `quickBar` in `ChatScreen.tsx`) must be enclosed in horizontal `<ScrollView horizontal showsHorizontalScrollIndicator={false}>` with `flexShrink: 0` on child action pills. Never lock buttons inside a rigid horizontal `View` where overflow items become inaccessible.
- All cards and structural surfaces should adhere to the Bengali cultural aesthetic: incorporate `AlponaOrnamentalLine` flourishes (`~ ৹ ~ 🌺 ~ ৹ ~ ☀️ ~ ৹ ~ 🥭 ~ ৹ ~`), corner botanical glyphs (`❀`, `✿`, `❖`), and top accent borders (`borderTopWidth: 2.5 - 4`) with soft elevation.
- Ensure all user-facing strings and placeholders are localized in both English and Bengali ($\text{বাংলা}$), adhering to cultural conventions (e.g., default name suggestions like "Mohit Jahan" / "মোহিত জাহান").

---

## 5. Verification & Testing Requirements

Before submitting any code change, you must verify that all automated test suites pass:

```bash
# 1. Verify Cryptographic Primitives:
node scripts/verify-crypto.js

# 2. Verify Storage & Database Persistence:
node scripts/verify-storage.js

# 3. Verify Transport & Discovery:
node scripts/verify-transport.js

# 4. Verify Distributed Sync Engine:
node scripts/verify-sync.js

# 5. Verify Hardware Keystore Persistence:
node scripts/verify-keystore.js

# 6. Verify Mobile UI Bundling:
node scripts/build_bundles.js android
node scripts/patch-bundles.js
node scripts/test-bundle.js
```

All suites must exit with code `0` and **0 failures**.

---

## 6. Pull Request Lifecycle & Review Checklist

When submitting a Pull Request (PR):

1. **Title**: Follow Conventional Commits:
   - `feat(vault): add biometric prompt re-authentication on secret export`
   - `fix(transport): resolve UDP socket buffer overflow on Android 14`
   - `docs(readme): add detailed verification guide`
2. **Description**: Clearly explain:
   - What problem does this PR solve?
   - Which packages/files were modified?
   - How did you test and verify the fix?
3. **PR Checklist**:
   - [ ] `npm run build` succeeds across all 9 packages with 0 errors.
   - [ ] `node scripts/verify-crypto.js` passes (11/11).
   - [ ] `node scripts/verify-storage.js` passes (16/16).
   - [ ] No Firebase or third-party cloud analytics introduced.
   - [ ] No unencrypted sensitive data written to disk or logs.
   - [ ] All new UI strings localized in both English and Bangla ($\text{বাংলা}$).

---

## 7. Reporting Security Vulnerabilities

If you discover a security flaw, vulnerability, or cryptographic weakness:

- **Do NOT open a public issue.**
- Review our [**Security Policy (`SECURITY.md`)**](SECURITY.md) and report privately to `security@familyvault.local`.
- Include full attack vectors, reproduction steps, and impact assessments.

Thank you for helping keep FamilyVault secure and private for families everywhere! 🛡️
