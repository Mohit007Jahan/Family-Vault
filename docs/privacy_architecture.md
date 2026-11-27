# FamilyVault - Privacy Architecture & Metadata Minimization (privacy_architecture.md)

**Document Version:** 1.0.0  
**Scope:** Privacy Engineering, Metadata Protection, Location Guardrails, Safe Telemetry  

---

## 1. Metadata Minimization & Honest Boundaries

End-to-End Encryption secures message payloads. However, privacy engineering requires protecting the **envelope metadata** (who talks to whom, when, and how frequently).

### 1.1 Metadata Protection Guarantees & Technical Realities

```text
┌─────────────────────────────────────────────────────────────┐
│ E2EE Protected (Cryptographically Sealed)                   │
│   • Message Text & Media Content                            │
│   • Audio/Voice Waveforms & Document Filenames              │
│   • Contact Profile Photos & Family Nicknames               │
│   • Personal Vault Records & Geofence Coordinates           │
└─────────────────────────────────────────────────────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ Transmitted Envelope (Opaque / Minimally Exposed)           │
│   • Ephemeral Routing Tokens (Rotated every 15 mins)        │
│   • Quantized Packet Sizes (Padded to 256-byte increments)  │
│   • Quantized Delivery Epochs (No millisecond precision)    │
└─────────────────────────────────────────────────────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────┐
│ Physical Network Observability (Adversary Reality)          │
│   • Packet presence on physical Wi-Fi or relay connection   │
│   • Radio signal presence (RF emissions of active device)   │
└─────────────────────────────────────────────────────────────┘
```

FamilyVault documents these limitations honestly: no cryptographic software can conceal the fact that an RF antenna is emitting electromagnetic signals during transmission.

---

## 2. Location Privacy Guardrails & Life-Safety Boundaries

Live location sharing is an optional, high-consequence feature designed strictly for family safety and emergency awareness.

```mermaid
stateDiagram-v2
    [*] --> INACTIVE
    INACTIVE --> ACTIVE_15MIN: User Selects 15 Minutes
    INACTIVE --> ACTIVE_1HOUR: User Selects 1 Hour
    INACTIVE --> ACTIVE_INDEFINITE: User Selects Until Disabled
    
    ACTIVE_15MIN --> INACTIVE: 15-Minute Timer Expires
    ACTIVE_1HOUR --> INACTIVE: 1-Hour Timer Expires
    ACTIVE_INDEFINITE --> INACTIVE: User Clicks "Stop Sharing"
    ACTIVE_15MIN --> INACTIVE: Immediate User Stop
    ACTIVE_1HOUR --> INACTIVE: Immediate User Stop
```

### 2.1 Non-Negotiable Location Safeguards
1. **Zero Permanent Location Tracking**: FamilyVault never writes a continuous historical GPS breadcrumb database. Coordinates exist in ephemeral memory buffers only while active sharing is in progress.
2. **Explicit User Initiation**: Background location never activates spontaneously without the user actively selecting a duration.
3. **Persistent UI Notification Badge**: While active sharing is running, an inescapable OS notification and in-app banner is visible: *"You are sharing your live location with [Family]. Tap to stop."*
4. **Instant Revocation Button**: A single tap on the emergency header stops GPS polling and transmits a signed revocation frame to all peers.
5. **Safe Arrival Geofencing**:
   * Evaluated **strictly on-device**. The device monitors OS geofence events locally.
   * Only upon crossing the boundary does the device transmit a discrete event: `"[Alice] safely arrived at [Home]"`. Raw GPS coordinates of the journey are never uploaded or retained.

---

## 3. Privacy-Preserving Notifications

FamilyVault decouples remote push wake-up signaling from message content:

```mermaid
sequenceDiagram
    autonumber
    participant Sender as Sender Device
    participant Relay as Ephemeral Relay / Push Gateway
    participant OS as Apple APNs / Google Push
    participant Recipient as Recipient Device
    
    Sender->>Relay: Transmit Encrypted Message Envelope
    Relay->>OS: Send Wakeup Push (Zero Payload Content)
    Note over OS: Notification contains: "New encrypted message received"
    OS->>Recipient: Silent Background Wakeup or Generic Alert
    Recipient->>Recipient: App Wakes Up in Background
    Recipient->>Relay: Fetch Encrypted Envelope over TLS
    Recipient->>Recipient: Decrypt Locally with Double Ratchet Key
    Recipient->>Recipient: Post Local Notification with Sender Nickname (if app unlocked)
```

* **Lockscreen Privacy Mode**: If the user configures "Conceal Message Preview", even local on-device notifications show only generic alerts.

---

## 4. Privacy-Safe Observability & Redacted Logging

The codebase enforces a mandatory wrapper: `SecureLogger`.

```typescript
// Strict Logging Invariant
SecureLogger.info('Transport', 'Connection established with peer', {
  peerToken: obfuscateToken(peerId),   // Shows only first 4 chars
  transport: 'DIRECT_LAN',
  latencyMs: 14,
});

// FATAL ERROR IN CI PIPELINE IF ANY OF THESE ARE LOGGED:
// - message.body
// - coordinates.latitude / longitude
// - privateKey / masterKey / password
// - attachmentUri / rawFilename
```

Any attempt to log variables matching sensitive data classifications fails automated static analysis tests.

---

## 5. On-Screen Display Privacy & Visual Protection (`FLAG_SECURE`)

Even with perfect cryptographic encryption at rest and in transit, private messages, medical notes, and family photos become vulnerable when rendered on a physical screen:

1. **Anti-Screen-Scraping Protection**:
   - `FLAG_SECURE` window enforcement prevents rogue background applications or accessibility services from silently scraping displayed text or capturing snapshots.
2. **Task-Switcher Snapshot Redaction**:
   - When switching between apps, the mobile operating system takes a snapshot of the current view to display in the App Switcher / Recent Apps overview.
   - Without `FLAG_SECURE`, this snapshot is saved as an unencrypted JPEG to disk.
   - With FamilyVault's window protection, Android automatically suppresses this snapshot, displaying an opaque shielded card.
3. **Hardware Key Screenshot Restriction**:
   - Prevents accidental or unauthorized captures of sensitive vault records, child photos, and emergency coordinates. Users manage this protection via **Settings** → **Security Controls**.
