# FamilyVault - Backup, Disaster Recovery & Key Custody (backup_architecture.md)

**Document Version:** 1.0.0  
**Scope:** Encrypted Backup Bundles, Key Export/Import, Disaster Recovery Protocols  
**Target:** Local-First Storage & Offline Archives  

---

## 1. Cardinal Architectural Separation: Account vs Key Recovery

In traditional centralized services (e.g. Firebase, standard web apps), "Password Reset" resets the user's password on a remote server, granting immediate access to historical cloud data. 

In FamilyVault's Zero-Knowledge and End-to-End Encrypted architecture:

$$\mathbf{Account\ Identity\ Recovery} \neq \mathbf{Cryptographic\ Key\ Recovery}$$

```mermaid
graph TD
    subgraph AccountRecovery ["Account Recovery (Identity & Membership)"]
        FamilyOwner[Family Owner Device]
        Vouch[Cryptographic Vouching / Re-enrollment]
        NewDevice[New Physical Device]
        FamilyOwner -->|Signs Re-Admission Certificate| NewDevice
    end

    subgraph KeyRecovery ["Cryptographic Key Recovery (Historic Content Access)"]
        RecoveryPhrase[24-Word BIP-39 Seed Phrase]
        EncryptedBackupArchive[Encrypted Backup Archive]
        Argon2id[Argon2id Key Derivation]
        DecryptedDB[Restored Historic Database]
        
        RecoveryPhrase --> Argon2id
        EncryptedBackupArchive --> Argon2id
        Argon2id --> DecryptedDB
    end
```

### 1.1 Fundamental Recovery Invariant
* **No Server or Family Admin can restore lost encryption keys.**
* If a user loses their physical device AND loses their 24-word recovery seed phrase / backup archive, their historic private chat messages and personal vault documents are **mathematically unrecoverable**.
* FamilyVault clearly communicates this reality to users during onboarding without ambiguous promises.

---

## 2. Encrypted Backup Archive Specification (.fvbackup)

FamilyVault supports generating portable, encrypted, standalone backup archives (`.fvbackup` format) that users can safely export to external USB storage, personal NAS, SD cards, or cloud drives.

### 2.1 Cryptographic Container Structure
```text
+-----------------------------------------------------------------------+
| Magic Header: "FVBACKUP" (8 bytes)                                     |
+-----------------------------------------------------------------------+
| Format Version: 0x0001 (2 bytes)                                      |
+-----------------------------------------------------------------------+
| KDF Salt: Random 32 bytes                                             |
+-----------------------------------------------------------------------+
| KDF Parameters: Argon2id (m=64MB, t=4, p=2) (4 bytes)                  |
+-----------------------------------------------------------------------+
| AEAD Nonce: Random 12 bytes (96 bits)                                 |
+-----------------------------------------------------------------------+
| Ciphertext Payload: AES-256-GCM Encrypted TAR.GZ Stream              |
|   ├── sqlite_master.db (Encrypted SQLite dump)                        |
|   ├── media/ (Compressed attachments)                                 |
|   └── vault/ (Encrypted Personal Vault documents)                     |
+-----------------------------------------------------------------------+
| AEAD Authentication Tag: 16 bytes (128 bits)                          |
+-----------------------------------------------------------------------+
```

### 2.2 Backup Passphrase & Seed Phrase Derivation
The backup encryption key is derived using Argon2id:

$$K_{\text{backup}} = \text{Argon2id}(\text{Passphrase}, \text{Salt}, m=65536, t=4, p=2, \text{keyLen}=32)$$

Alternatively, the user can utilize their 24-word BIP-39 mnemonic seed phrase. The mnemonic is normalized via NFKD and derived through HKDF-Expand into the 256-bit backup key.

### 2.3 1-Tap USB / SD Cold Backup Implementation

FamilyVault provides an automated 1-tap backup workflow in [`ColdBackupService.ts`](../packages/core/src/ColdBackupService.ts) and [`NativeStorageModule.kt`](../apps/mobile/android/app/src/main/java/com/familyvault/NativeStorageModule.kt):

1. **State Aggregation**:
   - Compiles local SQLite tables, personal/shared vault records, user identities, and device keys into an atomic JSON snapshot.
2. **Encryption Engine**:
   - Derives a 256-bit encryption key using PBKDF2-HMAC-SHA256 (60,000 iterations) with a 32-byte CSPRNG salt.
   - Encrypts payload via AES-256-GCM with a 96-bit random nonce and 128-bit authentication tag.
3. **Native Direct Export**:
   - `NativeStorageModule.saveFileToDownloads` writes the binary stream to the Android public Downloads directory or external USB-OTG / SD-Card storage via MediaStore/Storage Access Framework.
   - Triggers native Android share intent (`Share.share`) allowing direct export to physical flash drives.
4. **Atomic Restore & Integrity Validation**:
   - Restoring a `.fvbackup` archive verifies the SHA-256 integrity hash and GCM authentication tag prior to touching the active database, preventing corrupted state transitions.

---

## 3. Device-to-Device Direct Migration (Air-Gapped QR / LAN Clone)

When a user upgrades to a new phone, FamilyVault enables direct device-to-device migration over a local Wi-Fi / Wi-Fi Direct connection without creating an intermediate backup file:

```mermaid
sequenceDiagram
    autonumber
    participant OldPhone as Old Device
    participant NewPhone as New Device
    
    NewPhone->>NewPhone: 1. Generate Ephemeral X25519 Keypair & Display QR
    OldPhone->>OldPhone: 2. Scan QR, Verify Ephemeral Key
    OldPhone->>NewPhone: 3. Establish Direct TLS Socket over LAN
    OldPhone->>OldPhone: 4. User Authorizes Transfer via Biometrics / PIN
    OldPhone->>NewPhone: 5. Stream Database & Vault Blobs Encrypted with Session Key
    NewPhone->>NewPhone: 6. Re-encrypt Database with New Device Keystore DEK
    NewPhone->>NewPhone: 7. Enrolls New Device with Family Owner
    OldPhone->>OldPhone: 8. Securely Wipes Session Keys on Old Device (Optional Reset)
```

---

## 4. Disaster Recovery Scenarios & Playbook

| Scenario | Recovery Path | Historic Data Status |
| :--- | :--- | :--- |
| **User buys new phone, old phone still functional** | Direct Device-to-Device Transfer over LAN | 100% restored. Old phone gracefully decommissioned. |
| **Phone lost/stolen, user has .fvbackup file + password** | Install FamilyVault $\rightarrow$ Import `.fvbackup` $\rightarrow$ Re-enroll with Family Owner | 100% restored up to backup timestamp. |
| **Phone lost, user has 24-word recovery phrase, no backup file** | Re-enroll new device with Family Owner $\rightarrow$ Sync recent family records from peers | Recovers family identity, group memberships, and recent group history synced from family peers. |
| **Phone destroyed, no backup file, no seed phrase** | Re-register as new member $\rightarrow$ Family Owner admits new device $\rightarrow$ Old device revoked | Historic 1:1 messages lost. Starts fresh; family connection restored. |
