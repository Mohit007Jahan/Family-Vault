# 🛡️ Security Policy for FamilyVault

**Document Classification:** Canonical Security Policy & Vulnerability Management  
**Applicability:** All FamilyVault Monorepo Packages, Native Modules, Mobile Clients, and Infrastructure  
**Version:** 1.2.1 (Current Production)  

---

> [!IMPORTANT]
> **Zero-Cloud & Absolute Digital Sovereignty**  
> FamilyVault is engineered from first principles with **strictly 0% cloud dependencies**. There is **no Firebase, no AWS Cognito, no centralized database, and no telemetry tracking**. All messages, credentials, vault archives, calendar events, memories, and emergency beacons originate, execute, and stay encrypted directly on your family's personal hardware devices.

---

## 1. Absolute Security Invariants (Non-Negotiable)

FamilyVault is engineered as a zero-knowledge, local-first, device-first family operating system. The following six security mandates are hard architectural invariants:

1. **Zero-Cloud & No Centralized Database**:
   - The application **never** transmits plaintext data, encryption keys, passwords, or personal archives to any centralized server.
   - **Strictly No Firebase**: Firebase Auth, Firestore, Cloud Storage, Firebase Cloud Messaging (FCM), and Google Analytics are entirely prohibited.
2. **End-to-End Encryption by Default**:
   - All messages, voice/video streams, calendar events, tasks, notes, files, and location packets are encrypted at the application layer prior to transport.
   - Intermediate network hops, local Wi-Fi routers, cellular carriers, and ephemeral relays observe only opaque AEAD ciphertext.
3. **Audited Cryptographic Primitives**:
   - Only audited, standard cryptographic primitives are permitted:
     - **Asymmetric Signatures**: Ed25519 (RFC 8032)
     - **Key Agreement**: X25519 ECDH (RFC 7748) / Signal X3DH Handshake
     - **Symmetric Encryption**: AES-256-GCM (NIST SP 800-38D) with unique 96-bit nonces
     - **Ratchet Protocol**: Signal Double Ratchet Algorithm with Forward Secrecy (FS) and Post-Compromise Security (PCS)
     - **Key Derivation**: HKDF-SHA256 (RFC 5869) and Argon2id ($m=64\text{ MB}, t=4, p=2$)
4. **Hardware-Backed Key Protection**:
   - Master Database Encryption Keys (DEKs) and Device Identity Keys ($IK$) must reside inside the physical hardware security module: Android Keystore (`KeyStore` / `StrongBox` / `TEE`) or iOS `Secure Enclave`.
   - Private keys are never stored in unencrypted storage (`AsyncStorage`, plain JSON, or standard Shared Preferences).
5. **No 24/7 Perpetual Background Tracking**:
   - Location sharing is strictly time-bounded (15 minutes, 1 hour, or explicit user termination).
   - Historical GPS breadcrumb logs are never written to permanent disk storage.
6. **Zero Tracking Telemetry**:
   - No commercial analytics, advertising SDKs, crash trackers (Crashlytics, Sentry), or fingerprinting scripts are allowed in client builds.

---

## 2. Supported Versions

Security updates and patches are actively maintained for the following versions:

| Version | Status | Supported Until |
| :--- | :---: | :--- |
| **1.2.x** | ✅ Active Maintenance | Current Production Release |
| **1.1.x** | 🔄 Security Backports | 2027-06-01 |
| **1.0.x** | 🔄 Legacy LTS | 2026-12-31 |
| **< 1.0.0** | ❌ Deprecated | End of Life (Upgrade Mandatory) |

---

## 3. Cryptographic Threat Model & Threat Boundaries

FamilyVault's security boundaries are strictly enforced across four operational planes:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        TRUSTED COMPUTING BASE                          │
│   • OS Hardware Security Module (Android StrongBox / iOS Secure Enclave)│
│   • Isolated Personal Vault (Argon2id + User PIN derivation)           │
│   • Authenticated SQLCipher Database (At-Rest AES-256-GCM)             │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
              ┌────────────────────┴────────────────────┐
              ▼                                         ▼
┌───────────────────────────┐             ┌───────────────────────────┐
│     Untrusted Physical    │             │     Untrusted Network     │
│   • Lost / Stolen Device  │             │   • Rogue Wi-Fi / LAN     │
│   • Shoulder Surfing      │             │   • Passive RF Eavesdropper│
│   • Hostile Inspection    │             │   • Malicious Relay Hop   │
└───────────────────────────┘             └───────────────────────────┘
```

### 3.1 Defense Strategies by Scenario

- **Rogue Wi-Fi Access Point / Man-in-the-Middle**:
  - The local network is treated as hostile.
  - Mutual challenge-response authentication using Ed25519 identity keys is required before exchanging data.
  - Replayed packets are rejected via monotonic Lamport timestamps and Vector Clocks.
- **Physical Device Theft**:
  - Full-disk database encryption with hardware-bound keys prevents chip-off SQLite extraction.
  - Biometric hardware prompt and user PIN lock access.
  - After 5 minutes of background inactivity, the application automatically locks.
- **Compromised Ephemeral Relay**:
  - Relays are zero-knowledge blind mailboxes. They route opaque packets using rotating ephemeral routing tokens (rotated every 15 minutes).
  - Relay operators cannot decrypt payloads or forge valid sender signatures.
- **Rogue Family Member**:
  - Personal Vault items (passwords, banking records, private notes) are encrypted under an isolated Vault Master Key derived from the user's secret PIN.
  - Family Owners and Admins have **zero technical access** to an individual member's personal vault.

---

### 3.2 Hardware Screen Security & Anti-Surveillance (`FLAG_SECURE`)

To protect private family communications, child safety photos, and personal vault items from visual exfiltration side-channels:

1. **Native OS Window Protection**:
   - `MainActivity.kt` enforces `WindowManager.LayoutParams.FLAG_SECURE` upon application startup.
   - Blocks OS screenshot capture (`Power + Volume Down`), displaying a system security restriction message.
   - Prevents native and third-party screen recording apps or background services from capturing application framebuffers.
   - Shields Android Recent Apps (Task Switcher) previews, replacing thumbnail snapshots with an opaque protected frame.
2. **Native Bridge Interface & Runtime Auditing**:
   - Exposed through `NativeStorageModule.kt` via `setScreenSecurity(enabled)` and `isScreenSecurityEnabled()`.
   - Users can audit and toggle the hardware screen protection under **Settings** → **Security Controls**.

---

### 3.3 Duress PIN & Decoy Vault Coercion Defense

To protect users subjected to physical coercion, hostile border checks, or kidnapping:

1. **Constant-Time Verification**:
   - The user can configure a secondary Duress PIN in `SettingsScreen.tsx`.
   - When entered on the app lock screen, `AuthService.ts` executes a constant-time SHA-256 hash comparison against `fv_auth_duress_pin_hash`.
2. **Decoy State Simulation**:
   - The app unlocks into an innocuous, fully responsive Decoy state.
   - `VaultService.ts` intercepts all queries and returns synthetic records (everyday grocery notes, gym Wi-Fi credentials).
   - `ChatScreen.tsx` switches to simulated household shopping chatter with isolated participant identifiers (`decoy-self` / `decoy-partner`).
   - Authentic personal and shared vault records, real family conversation history, and duress configuration menus are completely hidden.

---

### 3.4 Shared Family Vault Cryptographic Separation

FamilyVault maintains strict cryptographic isolation between personal records and shared family documents:

1. **Personal Vault Master Key**: Derived per-device from the user's secret PIN combined with the physical device hardware ID ($m=64\text{ MB}, t=4, p=2$). No other family member can decrypt personal items.
2. **Shared Family Vault Key**: Derived deterministically from the `familyId` master secret using HKDF-SHA256 (`family_vault_shared_v1`). Any authenticated member of the family can encrypt/decrypt shared items, enabling decentralized P2P synchronization without exposing personal secrets.
3. **P2P Envelope Broadcast**: Shared vault mutations are broadcasted as `VAULT_SYNC` packets (`UPSERT`, `DELETE`, `FULL_SYNC`) encrypted under AES-256-GCM.

---

### 3.5 1-Tap Cold Backup Container Security (`.fvbackup`)

For offline disaster recovery, FamilyVault generates encrypted archive bundles:

1. **Key Derivation**: The archive master key is derived from the user-selected backup passphrase using PBKDF2-HMAC-SHA256 with 60,000 iterations and a cryptographically secure 32-byte salt.
2. **Authenticated Encryption**: Complete SQLite databases, vault secrets, and configuration state are encrypted using AES-256-GCM with a 96-bit random nonce and 128-bit authentication tag.
3. **Atomic Verification**: Restoring an archive performs pre-flight SHA-256 checksum and auth-tag verification before atomic database replacement.

---

### 3.6 Audio & Video Calling Channel Security & Frame Isolation

FamilyVault's peer-to-peer AV communications maintain strict cryptographic and memory boundaries:

1. **Native Frame Isolation**: Camera frames and audio buffers are processed entirely within native Android OS memory (`NativeVideoView.kt`, `NativeNetworkModule.kt`). Media streams never serialize to plaintext strings in the JavaScript/Hermes heap, preventing memory extraction or third-party inspection.
2. **Monotonic Frame Sequencing**: Monotonic frame counters (`lastRenderedVideoFrameSeq`) prevent packet replay and out-of-order packet injection attacks on live UDP video streams.
3. **Socket Hardening & Jitter Guard**: 1 MB video and 256 KB voice datagram buffers paired with 40ms underrun protection protect against denial-of-service starvation and buffer exhaustion attacks during high-traffic bursts.

---

## 4. Reporting a Security Vulnerability

We deeply appreciate the efforts of security researchers, privacy advocates, and the open-source community in keeping FamilyVault safe.

If you believe you have discovered a vulnerability, cryptographic defect, timing attack, or bypass:

### 4.1 Responsible Disclosure Protocol

1. **Do NOT open a public GitHub issue, pull request, or discussion thread.**
2. Prepare a detailed, encrypted disclosure report containing:
   - A clear description of the vulnerability and attack vector.
   - Affected package, file path, and line numbers.
   - Step-by-step reproduction instructions or a minimal Proof of Concept (PoC).
   - Analysis of potential impact (Confidentiality, Integrity, Availability).
3. Email your report to our designated security contact:
   - **Primary Security Email:** `security@familyvault.local`
   - **Repository Maintainer:** Mohit Jahan

### 4.2 Response Timelines & SLA

| Phase | Target SLA | Description |
| :--- | :---: | :--- |
| **Initial Acknowledgment** | **< 24 Hours** | Confirmation of receipt and assignment of a lead security engineer. |
| **Triage & Reproduction** | **< 48 Hours** | Verification of vulnerability severity and impact assessment. |
| **Remediation & Patch** | **< 7 Days** | Development, verification, and automated testing of the security fix. |
| **Public Advisory & Release** | **Coordinated** | Coordinated disclosure alongside release notes and updated binaries. |

---

## 5. Vulnerability Severity Ratings (CVSS v3.1)

We evaluate reported vulnerabilities using the Common Vulnerability Scoring System (CVSS v3.1):

- **Critical (CVSS 9.0–10.0)**:
  - Remote code execution (RCE) via socket or packet parser.
  - Compromise of private Identity Keys ($IK$) or Double Ratchet root keys.
  - Extraction of plaintext Personal Vault documents without user PIN or biometrics.
- **High (CVSS 7.0–8.9)**:
  - Bypass of family admission authorization certificates.
  - Passive decryption of group or direct messages by a non-member.
  - Unauthenticated spoofing of Emergency SOS panic alerts.
- **Medium (CVSS 4.0–6.9)**:
  - Timing side-channels in cryptographic verification loops.
  - Denial of Service (DoS) forcing application crash via malformed socket frames.
  - Leakage of metadata beyond documented boundaries.
- **Low (CVSS 0.1–3.9)**:
  - Non-sensitive information disclosure in sanitized debug logs.
  - UI state inconsistencies without data compromise.

---

## 6. Safe Harbor Policy

We consider security research conducted under this policy to be:
- **Authorized**: We will not pursue legal action against researchers who discover and report vulnerabilities in good faith following these guidelines.
- **Coordinated**: We ask that you give us reasonable time to remediate the vulnerability before public disclosure.
- **Responsible**: Do not access, modify, or destroy real family data; do not execute denial-of-service attacks against production mesh networks.

---

<div align="center">
<sub>FamilyVault is committed to mathematically verifiable privacy and sovereign security.</sub>
</div>
