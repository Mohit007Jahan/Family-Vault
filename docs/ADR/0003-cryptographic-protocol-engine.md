# ADR-0003: Audited Double Ratchet & Group Sender Keys E2EE Protocol

**Status:** Accepted  
**Date:** 2026-10-12  
**Deciders:** Lead Architect, Security Engineer, Cryptographic Architect  

---

## Context
End-to-End Encryption is a non-negotiable core requirement of FamilyVault. Inventing custom cryptographic handshakes, ratchets, or signature formats introduces critical vulnerabilities (replay attacks, key compromise, lack of forward secrecy). The protocol must support asynchronous offline messaging, forward secrecy, post-compromise security, multi-device fanout, and scalable family group messaging.

## Decision
1. **1:1 Messaging**: Adopt the proven **Double Ratchet Protocol** coupled with **X3DH** (Extended Triple Diffie-Hellman) prekey exchanges utilizing Curve25519 (Ed25519 / X25519), HKDF-SHA256, and AES-256-GCM.
2. **Group Messaging**: Implement the **Group Sender Keys Protocol** (Signal-compatible), where each member derives and distributes a chain key via 1:1 pairwise ratchets. Member revocation instantly triggers fresh group Sender Key generation and distribution.
3. **Hardware Isolation**: Identity keys are generated in Android Keystore / iOS Keychain; private keys never leave the hardware sandbox.

## Consequences
* **Positive**: Formally proven cryptographic properties: Forward Secrecy, Break-in Recovery, Replay Protection, Zero-Knowledge Transport.
* **Negative**: Managing prekey pools and ratchet states across intermittent offline sync requires careful state machine serialization.
