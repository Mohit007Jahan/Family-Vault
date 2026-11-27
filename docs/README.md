# 📚 FamilyVault Technical Documentation & Architecture Blueprints

Welcome to the **FamilyVault Architecture and Engineering Specifications** directory. This repository contains the canonical specifications, mathematical proofs, security threat models, and architectural blueprints governing the FamilyVault platform.

---

## 📑 Specification Index

| Document | Primary Focus | Key Subsystems & Topics Covered |
|---|---|---|
| [**`pro_arch.md`**](pro_arch.md) | **Master Production Architecture Specification** | Clean Architecture decomposition, Monorepo package boundaries, dependency rules, domain entity models, and runtime lifecycles. |
| [**`security_architecture.md`**](security_architecture.md) | **Security & Cryptographic Engineering Blueprint** | Cipher suites, Hardware Keystore integration, Duress PIN & Decoy Vault, Shared Family Vault cryptographic segregation, `FLAG_SECURE` screen security, and forward secrecy. |
| [**`encryption_architecture.md`**](encryption_architecture.md) | **E2EE Protocol & Ratchet Mechanics** | Detailed Double Ratchet state machines, X3DH key agreements, Group Sender Keys, AEAD packet structures, and replay attack prevention. |
| [**`transport_architecture.md`**](transport_architecture.md) | **Multi-Radio Networking & Routing** | `ITransportManager` abstraction, dynamic radio routing hierarchy, Native Audio HAL & Jitter Buffer, NativeVideoView TextureView streaming, Wi-Fi Direct Beam in Chat, LAN sockets, and zero-knowledge relays. |
| [**`sync_protocol.md`**](sync_protocol.md) | **Distributed State Reconciliation & CRDTs** | Vector Clocks, Lamport timestamps, Observed-Remove Sets (OR-Set), Last-Write-Wins registers, and Merkle tree state synchronization. |
| [**`threat_model.md`**](threat_model.md) | **Threat Modeling & Adversary Analysis** | Formal adversary capabilities (passive LAN eavesdropper, malicious relay operator, physical device thief, physical coercion), attack trees, and mitigation proofs. |
| [**`privacy_architecture.md`**](privacy_architecture.md) | **Zero-Knowledge Privacy Framework** | Zero-Cloud mandate, metadata minimization rules, differential privacy guidelines, and time-bounded location sharing policies. |
| [**`backup_architecture.md`**](backup_architecture.md) | **Sovereign Backup & Disaster Recovery** | 1-Tap Encrypted USB / SD-Card Cold Backup (`.fvbackup`), PBKDF2 + AES-256-GCM, QR code migration flows, social recovery with M-of-N secret sharing, and identity restoration. |
| [**`authorization_matrix.md`**](authorization_matrix.md) | **Role-Based Access Control (RBAC)** | Family roles (Owner, Adult, Teen, Child, Guest), privilege matrices across Vault, Chat, Organizer, Safety, and Settings. |
| [**`data_classification.md`**](data_classification.md) | **Data Classification & Protection Tiers** | Strict categorization of data into 4 sensitivity tiers (Public, Internal, Confidential, Restricted/Vault), storage rules, and retention policies. |
| [**`technology_decisions.md`**](technology_decisions.md) | **Technology Selection Rationales** | Detailed evaluation of libraries, trade-off analysis, Hermes engine selection, and the **Technology Rejection Log** (Why No Firebase). |
| [**`TESTING_AND_VERIFICATION.md`**](TESTING_AND_VERIFICATION.md) | **Quality Assurance & Physical Device Testing** | Automated test suites (Crypto, Storage, Transport, Sync, UI), physical device test protocols (Duress, Call AV, Beam, Helplines), fast build scripts, and build integrity verification. |
| [**`ADR/`**](ADR/) | **Architecture Decision Records** | Chronological record of major architectural decisions: Database, Transport, Cryptography, Sync/CRDTs, and Firebase Elimination. |

---

## 🧭 Documentation Reading Roadmap

To explore FamilyVault based on your role and objectives, follow these curated reading paths:

### 👨‍👩‍👧‍👦 For Family Users & System Administrators
1. [**Root README Quick Start (`../README.md#4-step-by-step-user--multi-device-setup-guide`)**](../README.md#4-step-by-step-user--multi-device-setup-guide): Complete step-by-step installation, onboarding, and multi-device connection instructions.
2. [**Privacy Architecture (`privacy_architecture.md`)**](privacy_architecture.md): Understand why FamilyVault has zero tracking, zero cloud dependencies, and strictly time-bounded location sharing.
3. [**Backup & Recovery Guide (`backup_architecture.md`)**](backup_architecture.md): How to create sovereign encrypted device backups and migrate to a new smartphone without relying on third-party cloud accounts.

### 💻 For Mobile & TypeScript Developers
1. [**Monorepo Package Ecosystem (`../README.md#6-monorepo-package-ecosystem`)**](../README.md#6-monorepo-package-ecosystem): Understand the 9 NPM workspaces (`shared-types`, `domain`, `crypto`, `protocol`, `transport`, `sync`, `storage`, `core`, `apps/mobile`).
2. [**Master Production Architecture (`pro_arch.md`)**](pro_arch.md): Clean Architecture, dependency inversion rules, and service container lifecycles.
3. [**Technology Selection Rationales (`technology_decisions.md`)**](technology_decisions.md): Learn why React Native Bare CLI, Hermes, SQLCipher, and custom polyfills were chosen.
4. [**Testing & Verification Guide (`TESTING_AND_VERIFICATION.md`)**](TESTING_AND_VERIFICATION.md): How to run the automated verification suites (`verify-crypto.js`, `verify-storage.js`, `verify-sync.js`) and test on physical devices.
5. [**Contributing Guidelines (`../CONTRIBUTING.md`)**](../CONTRIBUTING.md): Coding conventions, strict TypeScript rules, and PR submission checklist.

### 🔒 For Cryptographers & Security Auditors
1. [**Security Architecture & Engineering (`security_architecture.md`)**](security_architecture.md): Hardware Keystore / Secure Enclave integration, key derivation (Argon2id), and storage encryption.
2. [**End-to-End Encryption Architecture (`encryption_architecture.md`)**](encryption_architecture.md): Signal Double Ratchet algorithm, X3DH prekey pools, Group Sender Keys, and AEAD packet formats.
3. [**Threat Model & Attack Trees (`threat_model.md`)**](threat_model.md): Comprehensive analysis of adversary models (LAN eavesdroppers, physical phone theft, compromised ephemeral relays).
4. [**Cryptographic Authorization Matrix (`authorization_matrix.md`)**](authorization_matrix.md): Fine-grained access control rules separating administrative powers from private vault keys.
5. [**Security Policy & Vulnerability Disclosure (`../SECURITY.md`)**](../SECURITY.md): Responsible disclosure policy and reporting channels.

---

## 🏛️ System Invariants Quick Reference

```
1. ZERO-CLOUD:          No centralized database. No permanent cloud storage.
2. LOCAL-FIRST:         100% functionality without internet access.
3. DEVICE-FIRST:        Data belongs exclusively to user devices.
4. ZERO-KNOWLEDGE:      Encryption keys never leave hardware keystores unencrypted.
5. NO FIREBASE:         Completely free from Big Tech surveillance backends.
6. AUDITED CRYPTO:      Signal Double Ratchet, X3DH, AES-256-GCM, Ed25519, Argon2id.
7. TIME-BOUNDED SAFETY: Emergency SOS with user-controlled temporary location sharing.
8. BENGALI HERITAGE:    Adaptive UI celebrating Bengal's 6 seasons (ষড়ঋতু).
```

---

<div align="center">
<sub>FamilyVault Technical Documentation • Maintained by the Core Engineering Team</sub>
</div>
