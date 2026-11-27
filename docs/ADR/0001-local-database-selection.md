# ADR-0001: Local Database Engine Selection

**Status:** Accepted  
**Date:** 2026-10-12  
**Deciders:** Lead Architect, Database Engineer, Security Engineer  

---

## Context
FamilyVault requires a high-performance, structured local database capable of storing messages, contact states, vector clocks, organizer entries, and offline queues. The database must operate with zero network round-trips, support ACID transactions, execute under the React Native New Architecture (JSI / TurboModules), and guarantee military-grade encryption at rest.

## Alternatives Considered
1. **AsyncStorage / MMKV**: Key-value stores lack relational querying, indexing, and transactional ACID guarantees needed for complex multi-device sync and search. AsyncStorage does not provide encryption at rest.
2. **Realm / MongoDB Realm**: High binary footprint, complex schema migrations, historically tied to proprietary cloud sync offerings.
3. **WatermelonDB**: Relational SQLite abstraction, but relies on an external sync protocol assuming a centralized REST backend, conflicting with our P2P architecture.
4. **SQLCipher / OP-SQLite**: Full relational SQLite engine compiled with SQLCipher (AES-256-CBC page-level encryption, HMAC-SHA512 page integrity). Direct JSI synchronous bindings for sub-millisecond queries.

## Decision
We select **SQLCipher / OP-SQLite** as the core database engine for FamilyVault.
The Database Encryption Key (DEK) is generated on initial installation using a cryptographically secure random number generator and sealed inside the Android Keystore (Android) and iOS Keychain (iOS).

## Consequences
* **Positive**: Full SQL querying, indexes for sub-10ms search, proven cryptographic security at rest, React Native New Architecture JSI support.
* **Negative**: Requires native compilation during Gradle/Xcode builds. Native libraries must be configured cleanly in monorepo structure.
