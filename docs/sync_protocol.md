# FamilyVault - Synchronization Protocol & Conflict Resolution (sync_protocol.md)

**Document Version:** 1.0.0  
**Scope:** Distributed State Reconciliation, Vector Clocks, CRDTs, Store-and-Forward Pipelines  
**Target:** Core Synchronization Engine (`packages/sync`)  

---

## 1. SyncEngine Architectural Mission

In a local-first, multi-device family environment, devices disconnect, sleep, transition between local radios, and experience network partitions. The `SyncEngine` guarantees eventual consistency across all authorized family devices without a central master database.

```mermaid
graph TD
    subgraph LocalDevice ["Local Device A"]
        LocalDB[(Encrypted SQLite)]
        SyncMgr[SyncEngine Coordinator]
        OutboxQueue[Encrypted Outbox Queue]
        MerkleTree[Local State Merkle Tree]
    end

    subgraph TransportMesh ["Multi-Transport Layer"]
        LAN[Direct LAN]
        Nearby[Nearby Radios]
        Relay[Zero-Knowledge Relay]
    end

    subgraph RemoteDevice ["Remote Device B"]
        RemoteSync[Remote SyncEngine]
        RemoteDB[(Encrypted SQLite)]
    end

    LocalDB --> MerkleTree
    SyncMgr --> OutboxQueue
    SyncMgr --> MerkleTree
    SyncMgr <--> TransportMesh <--> RemoteSync
    RemoteSync --> RemoteDB
```

---

## 2. Distributed State Representation & Causal Metadata

Every synchronizable entity in FamilyVault encapsulates a strict causal metadata header:

```typescript
export interface CausalHeader {
  readonly entityId: string;           // UUIDv4
  readonly entityType: EntityType;     // 'MESSAGE' | 'TASK' | 'CALENDAR' | 'NOTE' | etc.
  readonly version: number;            // Monotonic entity version
  readonly vectorClock: VectorClock;   // Map<DeviceId, MonotonicCounter>
  readonly lamportTimestamp: number;   // Logical lamport time
  readonly authorDeviceId: string;     // Creator / Mutator Device ID
  readonly contentHash: string;        // SHA-256 digest of normalized payload
  readonly parentHash?: string;        // Hash of previous revision (for notes/documents)
}
```

### 2.1 Vector Clock Semantics

Let $V_A$ and $V_B$ be vector clocks representing states on Device A and Device B:
1. **$V_A$ dominates $V_B$ ($V_B \le V_A$)**: State on A is strictly newer; B simply accepts A's update.
2. **$V_B$ dominates $V_A$ ($V_A \le V_B$)**: State on B is strictly newer; A accepts B's update.
3. **Concurrent / Divergent ($V_A \parallel V_B$)**: Neither dominates; a true concurrent offline edit occurred. Dispatches to the domain-specific Conflict Resolution Strategy.

---

## 3. Domain-Specific Conflict Resolution Strategies

FamilyVault **rejects** a global "Last Write Wins" (LWW) policy because physical wall-clock timestamps on mobile devices suffer from clock skew, drift, and user manipulation.

| Domain Entity | Conflict Resolution Algorithm | Mechanical Behavior | Data Loss Risk |
| :--- | :--- | :--- | :--- |
| **Chat Messages** | Append-Only Log | Messages are immutable. Deduplicated by `messageId`. Inserted in order of Lamport timestamp. | Zero |
| **Tasks & To-Dos** | State-Based CRDT (LWW-Element-Set) | Task fields (title, due date) resolve via Lamport clock. Completion checkbox is monotonic (once checked, checked state wins until explicitly re-opened by human). | Zero |
| **Shopping Lists** | Observed-Remove Set (OR-Set CRDT) | Additions generate unique tag IDs. Removing an item removes observed tags. Concurrent additions of the same item name are merged seamlessly. | Zero |
| **Shared Notes** | Block-Level CRDT / Diff3 Merge | Notes split into paragraph blocks. Non-overlapping block edits merge automatically. Overlapping edits preserve both versions side-by-side with author annotations. | Zero |
| **Calendar Events** | Vector Clock + Revision Branching | Conflicting edits to the same event produce an event with an alert badge: *"Conflicting updates from [Dad] and [Mom]. Choose preferred time."* | Zero |
| **Safe-Arrival & SOS** | Monotonic Sequence | Strictly ordered by sequence counter. Older duplicate SOS broadcasts acknowledged and ignored. | Zero |

---

## 4. Efficient Sync Protocol: Two-Phase Merkle Reconciliation

When two family devices connect (via LAN, Nearby, or Relay), transferring full databases is bandwidth-prohibitive. FamilyVault uses a lightweight **Two-Phase Merkle Tree Exchange**:

```mermaid
sequenceDiagram
    autonumber
    participant A as Device A
    participant B as Device B
    
    Note over A,B: Phase 1: Compact State Fingerprint
    A->>B: SyncHello(Root Merkle Hash, LastKnownSyncCheckpoint)
    B->>B: Compare Root Merkle Hash with Local Root
    
    alt Root Hashes Match
        B->>A: SyncAck(InSync: true)
        Note over A,B: No Data Transfer Needed (0 bytes payload)
    else Root Hashes Differ
        B->>A: SyncChallenge(Differing Branch Bucket Hashes)
        Note over A,B: Phase 2: Targeted Delta Resolution
        A->>B: SyncResponse(List of Missing Entity Headers [ID, Version, Hash])
        B->>A: SyncRequest(Required Entity IDs)
        A->>B: SyncData(Encrypted Entity Payloads)
        B->>B: Verify Hashes & Apply CRDT Merges
        B->>A: SyncComplete(Updated Checkpoint)
    end
```

---

## 5. Offline Store-and-Forward & Intermediate Relay Delivery

When a destination device is temporarily offline or unreachable:

1. **Local Encrypted Outbox Queue**:
   * Outbound messages are encrypted on the sender's device and stored in the local SQLite `outbox_queue` table with retry metadata.
   * State machine: `QUEUED` $\rightarrow$ `ATTEMPTING` $\rightarrow$ `STORED_ON_RELAY` $\rightarrow$ `DELIVERED` $\rightarrow$ `ACKNOWLEDGED`.
2. **Intermediate Trusted Family Device Hop (Opportunistic Mesh)**:
   * If Device A cannot reach Device C (Grandma's tablet), but Device A meets Device B (Dad's phone) over local Wi-Fi:
   * Device A can forward the encrypted ciphertext envelope to Device B marked with `ForwardingAllowed: true`.
   * **Crucial Security Property**: Because the payload is encrypted with Device C's pairwise Double Ratchet key, Device B **cannot inspect or modify** the content. Device B merely buffers the encrypted blob and delivers it to Device C when they meet.
3. **Loop & Replay Prevention**:
   * Every forwarded envelope contains:
     * Hop limit counter (decremented at each hop; max = 3);
     * Sender signature over the delivery header;
     * Unique envelope UUID checked against an in-memory bloom filter and database deduplication index.

---

## 6. Large File Transfer & Resumable Chunking

For attachments larger than 256 KB (videos, voice notes, PDFs):
1. **Chunked Pipeline**: Files are partitioned into uniform 64 KB chunks.
2. **Chunk Merkle Tree**: Each chunk is hashed with BLAKE3/SHA-256; a root hash represents the entire file.
3. **Resumable Bitmask**: The receiving peer maintains a bitmask of verified received chunks. If a transfer disconnects at 85%, reconnecting via a different transport (e.g. switching from Wi-Fi Direct to Relay) resumes strictly from the missing 15% without restarting from 0%.
