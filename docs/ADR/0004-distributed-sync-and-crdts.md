# ADR-0004: Distributed State Reconciliation via Vector Clocks & CRDTs

**Status:** Accepted  
**Date:** 2026-10-12  
**Deciders:** Lead Architect, Database Engineer, Systems Engineer  

---

## Context
In a local-first family platform, multiple devices may concurrently edit shopping lists, tasks, notes, or calendar events while offline. When devices reconnect over LAN or nearby radios, a simplistic "Last Write Wins" (LWW) policy causes catastrophic data loss due to mobile wall-clock skew and race conditions.

## Decision
We implement a hybrid distributed reconciliation strategy in `packages/sync`:
1. **Chat Messages**: Immutable append-only log with Lamport sequence counters and UUID deduplication.
2. **Shopping Lists & Tasks**: State-based Conflict-Free Replicated Data Types (OR-Set CRDTs) allowing concurrent additions, item checks, and removals without data loss.
3. **Shared Notes**: Paragraph block-level CRDTs with concurrent branch preservation.
4. **Calendar Events**: Vector clock causality tracking with branch reconciliation warnings for conflicting edits.
5. **Two-Phase Merkle Reconciliation**: Compact Merkle tree root hash exchange allows instant sync checks without transferring unchanged data blocks.

## Consequences
* **Positive**: Provably deterministic eventual consistency without a central server. Zero data loss during concurrent offline edits.
* **Negative**: Slightly higher metadata storage overhead per entity (vector clocks and element tags).
