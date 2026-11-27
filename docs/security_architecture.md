# FamilyVault - Security Architecture & Cryptographic Engineering (security_architecture.md)

**Document Version:** 1.0.0  
**Authors:** Senior Security Engineer, Cryptographic Architect  
**Status:** Canonical Security Blueprint  

---

## 1. Cryptographic Primitives & Approved Cipher Suites

FamilyVault strictly enforces the **Absolute Security Prohibitions** outlined in the master specification. No custom cryptography is permitted.

### 1.1 Cipher Suites & Primitives

| Purpose | Standard Primitive | Key Length / Parameters | Security Properties |
| :--- | :--- | :--- | :--- |
| **Asymmetric Signatures** | Ed25519 (EdDSA over Curve25519) | 256-bit key | High performance, immune to side-channel timing attacks, deterministic signatures. |
| **Asymmetric Key Agreement** | X25519 (ECDH over Curve25519) | 256-bit key | Efficient scalar multiplication, standardized Diffie-Hellman, post-quantum upgrade path to ML-KEM / PQXDH. |
| **Symmetric Bulk Encryption** | AES-256-GCM / ChaCha20-Poly1305 | 256-bit key, 96-bit unique nonce | Authenticated Encryption with Associated Data (AEAD); ciphertext integrity and confidentiality. |
| **Password Key Derivation** | Argon2id | $m=64\text{ MB}, t=4\text{ iterations}, p=2\text{ lanes}$ | Resistant to GPU/ASIC cracking, memory-hard, side-channel resistant. |
| **Key Derivation Function** | HKDF (RFC 5869) with SHA-256 | 256-bit input key material | Cryptographically strong pseudo-random key expansion. |
| **Cryptographic Hashing** | SHA-256 / BLAKE3 | 256-bit digest | Collision resistance, Merkle tree construction, content hashing. |
| **Local Database At-Rest** | SQLCipher AES-256-CBC | 256-bit key + HMAC-SHA512 page auth | Per-page encryption with PBKDF2/Argon2 key derivation. |

---

## 2. Hardware-Backed Key Hierarchy & Keyrings

Private keys are never stored in unprotected storage (e.g. AsyncStorage, plain JSON, or standard shared preferences).

```mermaid
graph TD
    subgraph Hardware ["Hardware Security Module (HSM)"]
        SE[Secure Enclave / Android Keystore]
        MasterDEK[Database Encryption Key - Master DEK]
        DevicePrivIK[Device Identity Private Key - Ed25519]
    end

    subgraph SecureKeyring ["Application Keyring"]
        DevicePubIK[Device Identity Public Key]
        SPK[Signed Prekey - X25519]
        OPK[One-Time Prekeys Pool]
    end

    subgraph Database ["Encrypted SQLite Database (SQLCipher)"]
        Sessions[Double Ratchet Session States]
        SenderKeys[Group Sender Keys - Encrypted]
        OutboxQueue[Encrypted Outbound Packets]
    end

    subgraph BiometricVault ["Isolated Personal Vault"]
        UserPin[User PIN / Biometric Auth]
        ArgonDerive[Argon2id KDF Engine]
        VaultMasterKey[Vault Master Key - Isolated 256-bit]
    end

    SE --> MasterDEK
    SE --> DevicePrivIK
    MasterDEK --> Database
    UserPin --> ArgonDerive --> VaultMasterKey
```

### 2.1 Key Lifecycle & States
Every cryptographic key adheres to a strictly defined state machine:

```text
[GENERATED] ──> [ACTIVE] ──> [ROTATING] ──> [DEPRECATED] ──> [REVOKED/DESTROYED]
```

1. **Device Identity Key ($IK$)**: Generated once upon device enrollment inside the hardware keystore. Never leaves the physical device. Destroyed upon account reset or remote wipe.
2. **Signed Prekey ($SPK$)**: Generated during initialization, rotated every 7 days. Signed by $IK$. Old $SPK$s are retained in deprecated state for 14 days to handle out-of-order asynchronous handshakes, then securely erased.
3. **One-Time Prekeys ($OPK$)**: Pool of 100 ephemeral keys published to peers/relays. Once an $OPK$ is consumed in an X3DH handshake, it is immediately deleted from the local keyring.
4. **Group Sender Keys**: Maintained per group per device. Immediately rotated whenever group membership changes (member added or revoked).

---

## 3. Device Registration, Verification & Trust Model

FamilyVault distinguishes between four device trust levels:

```mermaid
stateDiagram-v2
    [*] --> UNTRUSTED: Newly Discovered
    UNTRUSTED --> PROVISIONAL: Challenge-Response Valid
    PROVISIONAL --> VERIFIED: Out-of-Band Fingerprint / QR Scan
    PROVISIONAL --> REVOKED: Admin Revocation or Key Change
    VERIFIED --> REVOKED: Compromise Reported or Revoked by Owner
    REVOKED --> [*]: Key Material Purged
```

### 3.1 Device Trust Verification Workflows
1. **Out-of-Band QR Code Verification**:
   * Device A displays a QR code containing:
     $$\text{Payload} = \langle \text{deviceId}, IK_A, \text{Timestamp}, \text{Sign}_{IK_A}(\dots) \rangle$$
   * Device B scans the QR code, verifies the signature against $IK_A$, and marks Device A as `VERIFIED`.
2. **Short Authentication String (SAS)**:
   * During an interactive pairing session over LAN or Nearby transport, both devices derive a mutual SAS string via HKDF from the session handshake transcripts:
     $$\text{SAS} = \text{Truncate}(\text{HKDF}(\text{Transcript}), 6\text{ digits})$$
   * Both family members verbally verify the 6-digit code or visual emojis on their respective screens.
3. **Untrusted Key Change Warning**:
   * If a contact's Device Identity Key changes (e.g. following a phone replacement), the session is instantly frozen with a high-priority security warning: *"Security keys have changed. Messages cannot be delivered until verified."*

---

## 4. Zero-Memory Retention & Secure Buffer Sanitization

To mitigate cold-boot memory extraction attacks and garbage collection leakage:
1. **Sensitive In-Memory Buffers**: All byte arrays containing raw private keys, decrypted plaintext, or intermediate ratchet secrets are allocated in zeroable byte buffers.
2. **Explicit Memory Erasure**: Immediately after cryptographic operations, buffers are sanitized using `crypto.randomFillSync()` or explicit zeroing loops prior to deallocation.
3. **No String Representation for Secrets**: Plaintext passwords and cryptographic keys are never converted to immutable JavaScript strings (which cannot be zeroed from garbage collection heap space).

---

## 5. Mobile OS Integrity & Environment Attestation

FamilyVault incorporates a Defense-in-Depth posture regarding host operating system integrity:

1. **Risk Signal Collection**:
   * **Root / Jailbreak Detection**: Checks for su binaries, test-keys, Magisk mounts, Cydia/Substrate dylibs, sandbox integrity violations.
   * **Emulator / Debugger Detection**: Inspects QEMU hardware fingerprints, USB debugging flags, `ptrace` attachment state.
2. **Proportional Security Response (Non-Bricking)**:
   * Detection of root or debugging does **not** corrupt user data or brick the application.
   * Instead, FamilyVault:
     1. Alerts the user to the elevated security risk;
     2. Disables automatic biometric unlock (requiring manual password entry);
     3. Locks down Personal Vault auto-export capabilities;
     4. Restricts local cache persistence for high-sensitivity attachments.

---

## 6. Certificate Pinning & Network Transport Hardening

Where optional external infrastructure is engaged (self-hosted relay, STUN/TURN servers):
1. **Public Key Pinning (HPKP / SPKI)**: TLS connections pin the Subject Public Key Information (SPKI) SHA-256 hashes of the target servers.
2. **Backup Pins**: Every pin configuration includes at least one active production pin and two cold backup rotation pins.
3. **Revocation & Fallback**: In the event of a pin mismatch or MITM attempt, the connection fails closed immediately. Direct LAN and Nearby transports continue to operate normally.

---

## 7. Hardware Screen Security & Anti-Surveillance (`FLAG_SECURE`)

FamilyVault recognizes visual side-channels and display framebuffer scraping as critical threat vectors for personal family communications and encrypted vault items:

1. **Native Window Manager Integration**:
   - In [`MainActivity.kt`](../apps/mobile/android/app/src/main/java/com/familyvault/MainActivity.kt), `window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)` is initialized during `onCreate()`.
   - Android SurfaceFlinger treats the application window as secure content, suppressing screen capture at the hardware compositor layer.
2. **Mitigated Attack Vectors**:
   - **Hardware Key Screenshots**: Triggers the OS-level security block policy.
   - **Background Screen Recording Apps**: Captured video feeds render black frames when FamilyVault is visible.
   - **Recent Apps Task Switcher Previews**: Android renders an opaque blank thumbnail in the recents switcher, preventing shoulder surfers from inspecting sensitive chat bubbles or banking notes.
   - **Remote Screen Casting / HDMI Mirroring**: Protected from accidental projection to untrusted external monitors.
3. **Native Bridge Interface**:
   - `NativeStorageModule.kt` exposes `@ReactMethod fun setScreenSecurity(enabled: Boolean, promise: Promise)` and `@ReactMethod fun isScreenSecurityEnabled(promise: Promise)`.
   - Allows users to audit the status and manage screen protection within **Settings** → **Security Controls**.

---

## 8. Physical Coercion Defense & Duress Decoy Architecture

To protect users against rubber-hose cryptanalysis, forced unlocks, or hostile interrogation:

1. **Duress PIN Registration**:
   - Users can establish a secondary PIN in Settings, salted and hashed via SHA-256 (`fv_auth_duress_pin_hash`).
2. **State Decoupling & Decoy Vault**:
   - When unlocked with the Duress PIN, `AuthService.ts` flags `isDuressModeState = true`.
   - `VaultService.ts` diverts all reads to `getDecoyVaultItems()`, surfacing believable non-sensitive entries (groceries, home Wi-Fi) while hiding genuine sensitive records.
   - `ChatScreen.tsx` presents simulated household chatter with decoupled participant identities (`decoy-self` / `decoy-partner`).
   - Sensitive features (export, cold backup, and duress PIN settings) are masked.
3. **Graceful Deactivation**:
   - Locking the application immediately clears the duress session state.

---

## 9. Cryptographic Segregation: Personal Vault vs Shared Family Vault

FamilyVault strictly segregates personal secrets from shared family documents:

```
Personal Item   --> Encrypted via User Vault Key (PIN + Device ID + Argon2id)
Shared Item     --> Encrypted via Shared Family Key (familyId + HKDF-SHA256)
```

1. **Personal Vault**: Only decryptable on the specific hardware device with the user's personal PIN. Admins and other family members have zero cryptographic access.
2. **Shared Family Vault**: Encrypted using a deterministic family master key derived from `familyId` with context `family_vault_shared_v1`.
3. **Decentralized P2P Sync**: Shared records are serialized into `VAULT_SYNC` packets (`UPSERT`, `DELETE`, `FULL_SYNC`) and broadcasted over the active transport layer (LAN / Relay). Peers verify signatures, decrypt the payload, and upsert records into local storage.

---

## 10. Real-Time Calling Memory Isolation & Anti-Replay Architecture

FamilyVault ensures real-time AV media streams do not leak across memory boundaries or suffer from replay vulnerabilities:

1. **Native Heap Confinement**: Video and voice packets are decoded directly in native Kotlin/C++ memory (`NativeVideoView.kt`, `NativeNetworkModule.kt`). Uncompressed image buffers and raw PCM audio never cross into the JavaScript/Hermes heap as Base64 strings, eliminating memory inspection side-channels.
2. **Surface Locking Synchronization**: All canvas updates are thread-synchronized (`synchronized(renderLock)`), preventing concurrent buffer access race conditions and display surface memory corruptions.
3. **Monotonic Frame Sequence Verification**: Inbound UDP video packets carry a monotonic sequence number (`lastRenderedVideoFrameSeq`). Stale, duplicated, or delayed frames from previous epochs are rejected to eliminate replay attacks and reverse jitter.
4. **Buffer Hardening & Starvation Protection**: Datagram sockets are sized to 1 MB (video) and 256 KB (voice), coupled with a 2-frame (40ms) dynamic underrun gate to insulate against packet flood denial-of-service and buffer starvation distortions.
