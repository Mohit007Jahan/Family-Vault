# ADR-0002: Transport Manager Abstraction & Priority Routing

**Status:** Accepted  
**Date:** 2026-10-12  
**Deciders:** Lead Architect, Networking Engineer, Security Engineer  

---

## Context
Mobile devices traverse diverse network topologies: home Wi-Fi routers, ad-hoc offline areas without cell coverage, remote internet over 5G, and Bluetooth proximity. Exposing distinct network APIs (sockets, BLE characteristics, WebRTC channels, WebSockets) to UI screens creates unmaintainable coupling and fragile code.

## Decision
We establish a unified, polymorphic `ITransportManager` with pluggable drivers:
1. `LanTransport`: Local Wi-Fi discovery (NSD/Bonjour) + direct TLS sockets.
2. `NearbyTransport`: Android Nearby Connections / iOS Multipeer Connectivity.
3. `BluetoothTransport`: BLE GATT / L2CAP for low-power discovery and emergency signaling.
4. `InternetP2PTransport`: WebRTC DataChannels for direct internet connections.
5. `RelayTransport`: Zero-knowledge ephemeral WSS relay fallback.

An intelligent routing engine dynamically prioritizes routes based on payload category, link latency, bandwidth, and battery cost.

## Consequences
* **Positive**: The UI layer deals strictly with `transportManager.send(packet)`. Adding new radio transports (e.g. Wi-Fi Aware or future desktop adapters) requires zero changes to the UI or use cases.
* **Negative**: Requires maintaining connection state machines and fallback transitions across multiple native radio drivers.
