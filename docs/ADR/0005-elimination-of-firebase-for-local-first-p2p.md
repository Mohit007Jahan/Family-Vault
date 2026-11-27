# ADR-0005: Total Elimination of Firebase in Favor of Local-First P2P Architecture

**Status:** Accepted  
**Date:** 2026-10-12  
**Deciders:** Lead Architect, Security Engineer, Privacy Officer  

---

## Context
Conventional consumer apps rely heavily on Firebase (Authentication, Firestore, Cloud Functions, Cloud Storage, Firebase Cloud Messaging, Firebase Analytics) for ease of rapid prototyping. However, Firebase inherently centralizes plaintext or server-decryptable user data on Google infrastructure, requires perpetual internet access for core operations, permits third-party telemetry scraping, and fails completely when local networks lose internet backhaul.

## Decision
We enforce a permanent, strict architectural ban on all Firebase SDKs and dependencies throughout FamilyVault:
1. **Authentication**: Replaced by decentralized cryptographic identities ($IK, SPK$), local biometric/PIN unlock, and cryptographically signed family invitation tokens.
2. **Database & Storage**: Replaced by local-first encrypted SQLite (SQLCipher) on-device and direct peer-to-peer syncing.
3. **Transport & Push**: Replaced by direct LAN (mDNS/TLS), nearby P2P (Nearby Connections / Multipeer), direct WebRTC, and an optional self-hostable, zero-knowledge ephemeral relay.
4. **Analytics**: Completely removed. Replaced by local privacy-safe redacted diagnostics with zero external telemetry.

## Consequences
* **Positive**: Absolute data sovereignty for families, zero cloud recurring vendor lock-in or licensing fees, operational resilience in disaster/offline zones, adherence to strict zero-knowledge principles.
* **Negative**: Requires implementing complete P2P networking, discovery, and conflict resolution pipelines on-device rather than delegating to cloud backend services.
