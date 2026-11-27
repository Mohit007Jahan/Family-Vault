# FamilyVault - Data Classification & Handling Policy (data_classification.md)

**Document Version:** 1.0.0  
**Security Scope:** Data Lifecycle, Storage Controls, In-Flight Protection & Retention  

---

## 1. Classification Hierarchy & Criteria

FamilyVault classifies all information entities into five distinct security sensitivity tiers. Each tier imposes strict, non-negotiable handling, storage, encryption, and logging constraints.

```mermaid
graph TD
    SECRET["1. SECRET (Cryptographic Keys, Passwords, Master Vault Keys)"]
    HIGHLY_PRIVATE["2. HIGHLY_PRIVATE (GPS Locations, SOS Alerts, Vault Media, Identity Proofs)"]
    PRIVATE["3. PRIVATE (Chat Messages, Media Attachments, Calendar, Tasks, Notes)"]
    INTERNAL["4. INTERNAL (Local Sync Checkpoints, Vector Clocks, Transport Stats, Caches)"]
    PUBLIC["5. PUBLIC (Discovery Beacons, Protocol Versions, Open App Assets)"]
    
    SECRET --> HIGHLY_PRIVATE
    HIGHLY_PRIVATE --> PRIVATE
    PRIVATE --> INTERNAL
    INTERNAL --> PUBLIC
```

---

## 2. Classification Definitions & Concrete Entity Inventory

### 2.1 SECRET (Level 5)
* **Definition**: Information whose disclosure results in complete catastrophic loss of confidentiality and integrity for the device or family.
* **Entities**:
  * Device Identity Private Keys ($IK_{\text{priv}}$)
  * Signed Prekey Private Keys ($SPK_{\text{priv}}$)
  * One-Time Prekey Private Keys ($OPK_{\text{priv}}$)
  * Double Ratchet Root & Chain Keys ($RK, CK, MK$)
  * Group Sender Chain Keys & Seed Material
  * SQLCipher Database Encryption Key (Master DEK)
  * Personal Secure Vault Master Key ($VK$)
  * Account Password Hash (Argon2id digest) & Salt
  * Biometric hardware-backed auth tokens
* **Storage Requirement**: Android Keystore / iOS Secure Enclave / iOS Keychain with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`. Never persisted in plain SQLite or files.
* **Transit Rule**: **NEVER TRANSMITTED UNDER ANY CIRCUMSTANCE**.
* **Logging Rule**: Absolutely prohibited. Any log statement touching Level 5 triggers immediate build failure in CI.

### 2.2 HIGHLY_PRIVATE (Level 4)
* **Definition**: Sensitive personal, biometric, physical safety, or high-consequence data that could threaten physical safety or personal privacy if leaked.
* **Entities**:
  * Real-time GPS coordinates and live-sharing breadcrumbs
  * Safe-Arrival geofence boundaries
  * Emergency SOS activation records and battery telemetry
  * Personal Secure Vault documents (passports, financial records, medical PDFs)
  * Emergency Contact details and direct dial numbers
* **Storage Requirement**: Stored inside isolated personal vault partition or encrypted SQLite with short retention policies. Vault files stored as AES-256-GCM encrypted chunks.
* **Transit Rule**: End-to-End Encrypted via Double Ratchet / Sender Keys. Transmission of live location requires explicit time-bound countdown (15m, 1h, until canceled).
* **Logging Rule**: Stripped. GPS coordinates sanitized to `[REDACTED_COORDS]`.

### 2.3 PRIVATE (Level 3)
* **Definition**: Everyday family communication and organizational records intended exclusively for authorized family participants.
* **Entities**:
  * 1:1 and Group chat messages, voice notes, polls, reactions
  * Shared media gallery photos and home videos
  * Shared Family Calendar events, birthdays, anniversaries
  * Shared Family Tasks, shopping lists, and reminders
  * Shared Notes and markdown documents
  * Family Timeline posts, memories, and comments
* **Storage Requirement**: Stored in encrypted SQLite (SQLCipher). Attachments stored as encrypted blobs on filesystem.
* **Transit Rule**: End-to-End Encrypted (E2EE). Ephemeral zero-knowledge relay transit permitted only inside encrypted envelopes.
* **Logging Rule**: Stripped. Text content sanitized to `[REDACTED_MSG_LEN=...]`.

### 2.4 INTERNAL (Level 2)
* **Definition**: Operational telemetry, state machines, and transport metadata needed to operate synchronization and networking without exposing content.
* **Entities**:
  * Sync state checkpoints, Merkle tree node hashes, Vector Clocks
  * Transport health indicators (latency, packet loss, bandwidth tier)
  * Ephemeral device routing IDs and session handshake IDs
  * Local database migration schema version numbers
* **Storage Requirement**: Standard encrypted database tables.
* **Transit Rule**: Authenticated and integrity-protected over transport sessions.
* **Logging Rule**: Permitted in debug logging; sanitized in production telemetry.

### 2.5 PUBLIC (Level 1)
* **Definition**: Data designed for unauthenticated broadcast, discovery, or open application resources.
* **Entities**:
  * Bluetooth Low Energy discovery Service UUIDs (FamilyVault standard)
  * mDNS service type strings (`_familyvault._tcp`)
  * Rotating, opaque ephemeral discovery tokens (no names, no emails)
  * Application version strings and protocol capability flags
  * Default static app assets (logos, Bangladesh seasonal color palettes)
* **Storage Requirement**: Standard application package assets.
* **Transit Rule**: Unencrypted discovery broadcasts over LAN/BLE.
* **Logging Rule**: Fully permissible.

---

## 3. Data Sensitivity Handling Matrix

| Tier | At-Rest Encryption | In-Transit Encryption | Storage Location | Retention / Deletion | Permitted in Logs? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SECRET** | Hardware Keystore / Secure Enclave | **NEVER TRANSMITTED** | Secure Enclave / Keychain | Zeroed upon reset / secure wipe | **NEVER (Fatal error)** |
| **HIGHLY_PRIVATE** | AES-256-GCM + User Biometrics | E2EE (Double Ratchet) | Isolated Vault / Encrypted DB | GPS: Auto-expiring; Vault: User controlled | **NEVER (Sanitized)** |
| **PRIVATE** | SQLCipher AES-256-CBC | E2EE (Double Ratchet / Sender Keys) | Local Encrypted SQLite | Controlled by Family & User | **NEVER (Redacted)** |
| **INTERNAL** | SQLCipher AES-256-CBC | TLS / Noise / Encrypted Envelope | Local Database Metadata | Monotonically updated | Safe identifiers only |
| **PUBLIC** | Cleartext / Bundled | Open Broadcast | App Bundle / Memory | Ephemeral / Static | Yes |

---

## 4. Anti-Data-Leakage Protocols

1. **No External Analytics Leakage**: Firebase Analytics and all commercial analytics SDKs are completely excluded.
2. **Crash Dumps & Bug Reporting**: Crash dumps must run through an offline sanitization pipeline that purges memory dumps, file paths, and environment variables before local presentation to the user.
3. **Notification Content Leakage**: Push notifications display zero PRIVATE or HIGHLY_PRIVATE content on the lock screen. Only opaque notifications (`"New encrypted message received"`) are processed, with decryption deferred until user unlocks the device.
4. **Display & Framebuffer Leakage (`FLAG_SECURE`)**: Visual rendering of SECRET, HIGHLY_PRIVATE, and PRIVATE data on-screen is protected at the hardware compositor level using `FLAG_SECURE`. Operating system level screenshots, third-party screen recorders, and task-switcher snapshot caches are strictly suppressed from capturing unencrypted application data.
