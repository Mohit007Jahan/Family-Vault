# FamilyVault - Comprehensive Threat Model & Security Risk Analysis (threat_model.md)

**Document Version:** 1.0.0  
**Methodology:** STRIDE (Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege) + Formal Cryptographic Risk Modeling  
**Target:** FamilyVault P2P & Local-First Platform  

---

## 1. System Scope, Boundary & Security Assumptions

FamilyVault operates across multiple untrusted physical environments, operating systems, and network mediums.

### 1.1 Non-Trusted Zones (Hostile by Default)
* **Local Area Networks (LAN / Wi-Fi)**: Public cafés, shared apartment routers, compromised home IoT subnets, unencrypted Wi-Fi hotspots.
* **Nearby Wireless Radios**: Bluetooth Low Energy (BLE) advertising, Wi-Fi Direct probes, Apple Multipeer discovery beacons.
* **Internet Transit & Routing**: ISP backbones, public DNS, public STUN/TURN relays, carrier cellular data networks.
* **Self-Hosted / Ephemeral Relays**: Relays are treated as potentially untrustworthy, monitored, or compromised at any point in time.

### 1.2 Trusted Computing Base (TCB)
The TCB is restricted to the local device application sandbox, OS Secure Enclave / Android Keystore, and authorized local hardware memory during active application execution.

---

## 2. Threat Actor Personas & Profiles

1. **Passive Network Eavesdropper ($T_1$)**: Sniffs traffic on Wi-Fi, LAN, or cellular backbones; captures packet dumps, mDNS broadcasts, and BLE advertisements.
2. **Active Network Adversary / Man-in-the-Middle ($T_2$)**: Injects, drops, modifies, or replays packets on Wi-Fi or relay sockets; spoofs DNS; operates rogue Wi-Fi APs or rogue BLE peripherals.
3. **Compromised or Malicious Relay Operator ($T_3$)**: Controls the external signaling/relay server; inspects buffered packets, attempts traffic correlation, tries to forge delivery confirmations.
4. **Physical Device Thief ($T_4$)**: Obtains physical possession of an unlocked or locked device; attempts flash memory chip-off, ADB extraction, or local database dumping.
5. **Malicious or Rogue Family Member ($T_5$)**: Legitimate family participant attempting unauthorized privilege escalation, accessing other members' private personal vaults, or scraping location history.
6. **Revoked Ex-Member / Compromised Old Device ($T_6$)**: Possesses old keys and historic group memberships; attempts to eavesdrop on newly posted family messages.
7. **Compromised Mobile OS / Local Malware ($T_7$)**: Root/jailbreak exploits, malicious background apps attempting keyboard logging, accessibility scraping, or memory inspection.

---

## 3. Systematic Threat Analysis & Mitigation Matrix

| Threat ID | Threat / Attack Scenario | Affected Asset | Likelihood | Impact | Architectural Mitigation | Residual Risk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TH-01** | **Malicious LAN Peer / Rogue AP**: Sniffs local network or injects forged packets into mDNS/NSD service discovery. | Chat messages, family roster, presence metadata. | High | Critical | Zero-trust protocol framing. Discovery broadcasts contain zero personal info (only rotating opaque ephemeral tokens). Mutual TLS / Noise protocol on all direct socket connections. | Traffic volume correlation if an attacker monitors packet timings on local subnet. |
| **TH-02** | **Rogue Bluetooth Peer**: Injects spoofed BLE GATT commands or spoofs device pairing beacons. | Device connectivity, BLE pairing channels. | Medium | High | BLE is restricted to discovery and pairing signaling. All payload exchanges require application-layer Ed25519 signature verification and DH key agreement. | Denial of Service through BLE radio jamming or battery depletion via repeated advertising floods. |
| **TH-03** | **Stolen Physical Device**: Flash storage extraction or offline analysis of SQLite files. | Local chat history, organizer entries, cached media. | Medium | Critical | SQLCipher AES-256 database encryption with hardware-backed key derivation (Android Keystore / iOS Keychain). Encrypted media blobs on filesystem. | Device left unlocked at the moment of physical theft before auto-lock triggers. |
| **TH-04** | **Rooted / Jailbroken OS**: Malware with superuser permissions attempts process memory scraping. | Ephemeral session keys, in-memory plaintext. | Low | High | Native integrity detection (SafetyNet/Play Integrity, iOS jailbreak signals); debug flags stripped in release; zero persistence of private keys in user-space RAM; master keys locked in hardware Keystore. | Kernel-level zero-day spyware operating inside the OS kernel prior to hardware enclave isolation. |
| **TH-05** | **Compromised Ephemeral Relay**: Relay operator attempts to inspect or tamper with message envelopes. | Message contents, attachment payloads, user keys. | Medium | Low | Zero-knowledge design. Relay only receives encrypted envelopes ($C = \text{E2EE}(\text{Data})$) with ephemeral recipient headers. Relay lacks cryptographic keys and ratchet states. | Metadata correlation (packet size, approximate delivery timestamps, and opaque routing IDs). |
| **TH-06** | **Malicious Family Member**: Attempting to access another member's private documents. | Private Personal Vault items. | Low | Critical | Strict cryptographic boundary: Personal Vaults are encrypted under user-specific master keys derived from user PIN/Biometrics via Argon2id. Family owner/admin has no key access. | Shoulder surfing or physical coercion of the user to unlock biometrics. |
| **TH-07** | **Revoked Family Member / Stolen Ex-Device**: Old member attempts to decrypt new group messages. | New group messages, shared calendar, location updates. | Medium | High | Instant Group Sender Key rotation upon revocation event. Revocation certificate signed by Owner identity key; ratchet chains severed; revoked device ID blacklisted. | Revoked member retains local copy of historical messages received prior to revocation (inherent to recipient devices). |
| **TH-08** | **Stolen / Intercepted Family Invite Token**: Attacker captures QR code or invite link. | Family membership admission. | Medium | Critical | Invite tokens are cryptographically signed by Family Owner, contain an ephemeral one-time nonce ($N$), strict expiration (15 min), and optional target public key binding. Used tokens permanently burned. | Attacker intercepts QR code and completes enrollment before legitimate recipient within 15-minute window. |
| **TH-09** | **Replay Attacks**: Replaying intercepted encrypted envelopes to induce state confusion. | Sync engine, message sequence, payment/organizer state. | High | High | Monotonic sequence counters, unique message UUIDs, Double Ratchet skipped message keys handling, and replay cache in local database with bloom filters. | Minor CPU consumption while rejecting duplicate cryptographic envelopes. |
| **TH-10** | **Peer Impersonation**: Attacker claims to be an authorized family device over LAN. | Device trust, messaging integrity. | Medium | Critical | Cryptographic device identity ($IK$). Every connection undergoes mutual authentication via signed challenge-response before any data sync. | None. Cryptographically impossible without compromising the private Identity Key. |
| **TH-11** | **Packet Tampering**: Flipping bits in transit or truncating message chunks. | Integrity of transferred messages and media. | High | Critical | Authenticated Encryption with Associated Data (AEAD) using AES-256-GCM / Poly1305. Any bit modification results in authentication tag verification failure and immediate drop. | Dropped packets require retransmission via transport retry logic. |
| **TH-12** | **Stale Synchronization State**: Partitioned peer rejoins and attempts to overwrite newer records. | Shared notes, tasks, shopping lists, calendar. | High | Medium | Vector clocks and state-based Conflict-Free Replicated Data Types (CRDTs). Stale overwrites mathematically rejected; deterministic concurrent merges. | Concurrent divergent edits in non-CRDT fields require user conflict resolution prompt. |
| **TH-13** | **Malicious Media Attachment**: Malicious crafted PDF, MP4, or image exploiting parser zero-days. | App process stability, device execution context. | Low | Critical | Media files parsed in isolated sandboxed processes; file type validation against magic bytes; strict dimension and size limits; no execution of active script content. | Native OS media decoding vulnerability before OS patch is applied. |
| **TH-14** | **Supply Chain / Dependency Compromise**: Malicious npm package injection. | Application bundle integrity, private key exfiltration. | Medium | Critical | Monorepo package isolation; pinned package versions with hash lockfiles; strict audit (`npm audit`); zero third-party telemetry/analytics SDKs; no remote dynamic code evaluation. | Undetected zero-day vulnerability in deep peer dependencies. |
| **TH-15** | **Accidental Plaintext Logging**: Developer logs or crash reports leaking secrets. | Passwords, PINs, keys, message plaintext, location. | High | Critical | Custom Redacted Logger (`SecureLogger`). Plaintext strings, keys, tokens, and coordinates are stripped at the framework level. Zero telemetry sent to external vendors. | Uncaught native crash tombstone generated by OS displaying raw stack registers. |
| **TH-16** | **Notification Plaintext Leakage**: Push notifications exposing private message contents on lockscreen. | Message content, sender name. | High | High | Ephemeral notifications contain generic text ("You have a new message"). Actual decryption occurs on-device only after local app wake-up. | System notification tray shows generic arrival timestamp. |
| **TH-17** | **Location Metadata Leakage**: Continuous background location tracking exposing family patterns. | Real-time GPS location history. | Medium | Critical | Time-bounded sharing (15m, 1h, explicit stop). Zero permanent server-side retention. GPS precision truncated for battery and safety. Background location requires foreground notification. | Local device stores active live-sharing session until expired. |
| **TH-18** | **Screen Scraping & Visual Snooping**: Spyware, malicious accessibility apps, or task-switcher caching capturing visible UI. | Decrypted messages, vault notes, personal photos. | Medium | High | Hardware-enforced `FLAG_SECURE` window flags. Android OS blocks screenshot key combinations, renders black video in screen recorders, and blanks task-switcher thumbnails. | User photographing physical device screen with an external camera (analog hole). |

---

## 4. Cryptographic Proof & Protocol Bounds

1. **Forward Secrecy (FS)**: Once an ephemeral message key $MK$ is derived from the ratchet chain and the message is decrypted, $MK$ is overwritten in memory with zeros. An attacker compromising the device at time $t_2$ cannot decrypt messages exchanged at $t_1 < t_2$.
2. **Post-Compromise Security (PCS)**: If an attacker temporarily compromises the symmetric ratchet state at time $t_1$, the next round of Diffie-Hellman ratchet exchange initiated by an uncompromised peer restores complete secrecy for all subsequent messages $t_3 > t_1$.
3. **Zero-Knowledge Infrastructure Bound**: Let $\mathcal{R}$ be the relay server. $\mathcal{R}$ observes only tuple $\langle \text{RecipientID}_{\text{ephemeral}}, \text{IV}, C, \text{Timestamp}_{\text{quantized}} \rangle$. Because $C = \text{AEAD}_{MK}(P)$ and $MK$ is derived via DH agreements known exclusively to the endpoint devices, the mutual information $I(P; \mathcal{R}) = 0$.

---

## 5. Security Threat Model Certification

This threat model establishes that FamilyVault's architecture provides defense-in-depth across the physical, radio, network, transport, cryptographic, and storage layers.
