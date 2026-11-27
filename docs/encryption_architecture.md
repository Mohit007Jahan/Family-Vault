# FamilyVault - End-to-End Encryption Architecture (encryption_architecture.md)

**Document Version:** 1.0.0  
**Compliance:** Strict Audited Signal-Family Cryptographic Standards  
**Package:** `packages/protocol` & `packages/crypto`  

---

## 1. Asynchronous Double Ratchet Session Architecture

FamilyVault integrates an asynchronous cryptographic engine based on the audited Double Ratchet specification (RFC / Signal Protocol) paired with X3DH / PQXDH prekey handshakes.

```mermaid
graph TD
    subgraph Handshake ["Initial Handshake: X3DH Key Agreement"]
        IK_A[Alice IK - Ed25519]
        EK_A[Alice Ephemeral - X25519]
        IK_B[Bob IK - Ed25519]
        SPK_B[Bob Signed Prekey - X25519]
        OPK_B[Bob One-Time Prekey - X25519]
        DH[4-Way ECDH Agreement]
        SK[Shared Master Secret SK]
    end

    subgraph RatchetEngine ["Double Ratchet Engine"]
        RootChain[Root Key Derivation Chain]
        SendChain[Sending Symmetric Chain]
        RecvChain[Receiving Symmetric Chain]
        DH_Ratchet[Diffie-Hellman Ratchet Step]
    end

    Handshake --> RootChain
    RootChain --> SendChain
    RootChain --> RecvChain
    DH_Ratchet --> RootChain
```

---

## 2. Mathematical Formalization of 1:1 Messaging

### 2.1 Key Derivation Functions (KDF Chains)
Every conversation session maintains three distinct ratchet chains:

1. **Root Key Chain**:
   $$RK_{i}, CK_{\text{recv}} = \text{KDF}_{RK}(RK_{i-1}, \text{ECDH}(DH_{\text{local}}, DH_{\text{remote}}))$$
2. **Sending Chain**:
   $$CK_{\text{send}}^{j+1}, MK_{\text{send}}^{j} = \text{KDF}_{CK}(CK_{\text{send}}^{j})$$
3. **Receiving Chain**:
   $$CK_{\text{recv}}^{k+1}, MK_{\text{recv}}^{k} = \text{KDF}_{CK}(CK_{\text{recv}}^{k})$$

Where $MK$ is the 32-byte Message Key utilized for authenticated symmetric encryption:

$$C = \text{AES-256-GCM}_{MK}(\text{Plaintext}, \text{Nonce}, \text{AssociatedData})$$
$$\text{AssociatedData} = IK_A \parallel IK_B \parallel \text{SequenceNumber} \parallel \text{RatchetCounter}$$

### 2.2 Security Guarantees Delivered
* **Forward Secrecy**: Once $MK$ encrypts or decrypts a message, $MK$ is wiped from memory. Previous messages remain sealed even if current device keys are compromised.
* **Break-in Recovery (Post-Compromise Security)**: Every round trip of messages executes a DH Ratchet step using fresh ephemeral Curve25519 keys, restoring secrecy if intermediate state was observed.

---

## 3. Multi-Device End-to-End Fanout

A human user $U$ owns a set of registered devices $\mathcal{D}_U = \{D_1, D_2, \dots, D_m\}$.

```mermaid
sequenceDiagram
    autonumber
    participant AlicePhone as Alice (Phone)
    participant AliceTablet as Alice (Tablet)
    participant BobPhone as Bob (Phone)
    participant BobTablet as Bob (Tablet)
    
    Note over AlicePhone: Alice drafts: "Dinner is ready!"
    AlicePhone->>AlicePhone: 1. Derive Pairwise Message Keys for All Target Devices
    AlicePhone->>AliceTablet: Encrypt via Pairwise Session (AlicePhone <-> AliceTablet)
    AlicePhone->>BobPhone: Encrypt via Pairwise Session (AlicePhone <-> BobPhone)
    AlicePhone->>BobTablet: Encrypt via Pairwise Session (AlicePhone <-> BobTablet)
```

1. **Independent Cryptographic Identities**: Each device maintains its own distinct $(IK, SPK, OPK)$ keypair.
2. **Client-Side Fanout**: When Alice sends a 1:1 message to Bob, Alice's phone encrypts separate envelopes for:
   * Bob's Phone ($D_{\text{Bob}, 1}$)
   * Bob's Tablet ($D_{\text{Bob}, 2}$)
   * Alice's Tablet ($D_{\text{Alice}, 2}$) (so Alice's other devices stay synchronized with her sent messages)
3. **Zero Shared Private Keys**: No private keys are ever synchronized across devices over the air.

---

## 4. Group Messaging: Sender Keys Protocol

To eliminate $O(N^2)$ encryption scaling in family groups containing multiple members and devices, FamilyVault implements the **Group Sender Keys Protocol**:

```mermaid
graph TD
    subgraph GroupSetup ["Group Key Distribution (1:1 Double Ratchet)"]
        AliceSenderKey[Alice Sender Key: ChainKey + SigningKey]
        AliceSenderKey -->|Encrypted via 1:1 Ratchet| MemberB[Bob's Devices]
        AliceSenderKey -->|Encrypted via 1:1 Ratchet| MemberC[Carol's Devices]
        AliceSenderKey -->|Encrypted via 1:1 Ratchet| MemberD[David's Devices]
    end

    subgraph MessageBroadcast ["Group Message Broadcast (O(1) Encryption)"]
        Payload[Plaintext Group Message] --> Encrypt[Encrypt with Alice's Current MessageKey]
        Encrypt --> Ciphertext[Single Ciphertext Envelope]
        Ciphertext --> Fanout[Delivered to All Members via LAN / Mesh / Relay]
    end
```

### 4.1 Sender Key Lifecycle & Rekeying Rules
* **Forward Advancing**: For each group message, the sender advances their Sender Chain Key and derives a fresh message key.
* **Member Addition**: When a new member is admitted to the group, existing members do **not** share historic Sender Keys. The new member receives fresh Sender Keys for future messages only. **Historical group messages cannot be decrypted by newly joined members by default**.
* **Member Revocation**: When a member is removed from the family or group:
  1. The group administrator issues a signed revocation certificate;
  2. All surviving members immediately erase their current Sender Keys;
  3. Every surviving member generates a fresh Sender Key and redistributes it exclusively to the remaining authorized members via pairwise 1:1 ratchets.
  4. The revoked member's device can never decrypt subsequent group messages.

---

## 5. Media & Attachment Encryption Pipeline

Attachments (photos, voice notes, PDFs, videos) are handled through a dedicated streaming AEAD pipeline:

```mermaid
flowchart TD
    RawFile[Raw Media File] --> GenKey[Generate Random 256-bit MediaKey]
    GenKey --> Split[Partition into 64 KB Chunks]
    Split --> EncChunk[Encrypt Each Chunk: AES-256-GCM + Monotonic Chunk Nonce]
    EncChunk --> HashChunk[Calculate BLAKE3 / SHA-256 Merkle Root Digest]
    HashChunk --> Package[Assemble Encrypted Media Descriptor: Key, Hash, Mime, Size]
    Package --> E2EEMsg[Encrypt Media Descriptor inside Double Ratchet Text Message]
    EncChunk --> StoreTransfer[Store Encrypted Chunks & Transfer via Best Transport]
```

1. **Transient Plaintext Lifecycle**: Decrypted media files reside only in secure app cache directories. Cache files are bound to the app lifecycle and purged automatically when the media viewer unmounts.
2. **Zero Plaintext Thumbnails**: Image thumbnails are encrypted using the same pipeline. No unencrypted image previews ever leak to OS gallery indices or disk caches.
