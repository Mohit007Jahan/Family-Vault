# FamilyVault - Technology Selection Rationale & Decisions (technology_decisions.md)

**Document Version:** 1.0.0  
**Scope:** Architecture Standards, Library Selection Criteria, Monorepo Tooling  

---

## 1. Technology Evaluation Framework

Before introducing any external library, FamilyVault evaluates ten mandatory criteria:
1. **Maintenance Activity**: Recent releases within 6 months, active maintainers, responsive security patches.
2. **Platform Parity**: Full support across Android (SDK 26+) and iOS (iOS 15+).
3. **React Native New Architecture**: Native compatibility with TurboModules and Fabric (JSI-based, zero reliance on legacy asynchronous bridge).
4. **Security Track Record**: Clean CVE history, cryptographic hygiene, zero tracking telemetry.
5. **Licensing**: Permissive open-source licenses (MIT, Apache 2.0, BSD-3). No viral GPL or AGPL in mobile client builds.
6. **Native Dependency Weight**: Clean native builds without conflicting transitive C++ symbols or bloated binaries.
7. **Upgrade Path**: Standard semantic versioning.
8. **Offline-First Compatibility**: Operates with zero network round trips.
9. **Memory & Battery Profile**: Negligible CPU idling impact and zero perpetual polling loops.
10. **Native Alternatives**: Whether a small native Kotlin/Swift adapter is safer, smaller, and more maintainable than a third-party wrapper.

---

## 2. Core Technology Decisions Matrix

| Subsystem | Selected Technology | Evaluated Alternatives | Final Architecture Decision Rationale |
| :--- | :--- | :--- | :--- |
| **Mobile Framework** | **React Native Bare CLI (New Architecture / Hermes)** | Flutter, Expo Managed, Native Solo (Kotlin+Swift) | Enables unified TypeScript domain/UI logic while allowing direct native access to Android Keystore, iOS Secure Enclave, Nearby Connections, and Wi-Fi Direct. Bare CLI prevents third-party cloud lock-in. |
| **Local Database Engine** | **SQLCipher / OP-SQLite (AES-256-CBC)** | AsyncStorage, WatermelonDB, Realm, MMKV | AsyncStorage has zero encryption at rest and poor relational query performance. MMKV lacks structured ACID transactions. SQLCipher provides military-grade page-level AES-256 encryption with HMAC page authentication and fast JSI execution. |
| **Cryptographic Engine** | **Signal-Family Double Ratchet + @noble/curves + libsodium bindings** | Custom WebCrypto scripts, Forge, CryptoJS | Never invent custom cryptography. Noble libraries provide audited, zero-dependency, constant-time Ed25519, X25519, and SHA-256 primitives in pure TypeScript/Wasm, integrated with native Keystore/Keychain for hardware key storage. |
| **Navigation** | **React Navigation 7+** | React Native Navigation (Wix) | Standardized, highly customizable, deep integration with React state and modal sheets, zero native compilation collisions with the New Architecture. |
| **LAN Discovery** | **Native Kotlin NSD / Swift Bonjour Adapters** | react-native-zeroconf | Native adapters avoid unmaintained third-party bridge bugs, adhere strictly to iOS 14+ Local Network permission rules, and support background lifecycle events cleanly. |
| **Audio/Video Calls** | **react-native-webrtc** | Custom WebRTC engine, Agora, Twilio | Standard WebRTC protocol, open-source, supports direct peer-to-peer media streams over LAN and DTLS-SRTP encryption without cloud vendor lock-in. |
| **UI Design System** | **Custom Material 3 Pastel System + React Native Reanimated** | React Native Paper, NativeBase | Third-party UI libraries are bloated and do not support the Bangladesh six-season theme engine natively. A custom lightweight token-based design system guarantees 60/120 FPS rendering. |
| **Internationalization** | **i18next / react-i18next** | Custom JSON dictionaries | Proven industry standard supporting dynamic pluralization, interpolation, language switching without app restart, and full English / Bangla ($\text{বাংলা}$) dictionaries. |

---

## 3. Technology Rejection Log (What We Will Never Use)

1. **Firebase (Auth, Firestore, Cloud Storage, FCM, Analytics)**:
   * **REJECTED**: Direct violation of the zero-knowledge and local-first mandate. Centralizes unencrypted family graphs and telemetry on Google servers.
2. **AsyncStorage for Sensitive Records**:
   * **REJECTED**: Unencrypted XML/JSON storage on Android/iOS disk.
3. **Redux / Giant Global Stores**:
   * **REJECTED**: Replaced by Clean Architecture Use Cases and scoped React Context/Hooks for reactive UI updates, preventing unneeded app-wide re-renders.
4. **Third-Party Commercial Analytics (AppsFlyer, Mixpanel, Amplitude)**:
   * **REJECTED**: Strict privacy prohibition. No external vendor receives any device metrics.
