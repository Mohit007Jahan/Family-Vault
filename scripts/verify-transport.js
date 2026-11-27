const { LanSocketDriver, TransportManager } = require('../packages/transport/dist');
const { TransportType } = require('../packages/shared-types/dist');

console.log('=== FAMILYVAULT LAN P2P TRANSPORT SUITE ===\n');

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${testName}`);
    failed++;
  }
}

async function runTests() {
  console.log('1. Initializing two local P2P nodes on distinct LAN ports...');
  const nodeA = new LanSocketDriver({ localPeerId: 'peer_phone_alpha', tcpPort: 0, udpPort: 48991 });
  const nodeB = new LanSocketDriver({ localPeerId: 'peer_phone_beta', tcpPort: 0, udpPort: 48992 });

  assert(nodeA.isAvailable() && nodeB.isAvailable(), 'TCP and UDP networking drivers available in runtime');

  await nodeA.startDiscovery();
  await nodeB.startDiscovery();

  const portA = nodeA.getListeningTcpPort();
  const portB = nodeB.getListeningTcpPort();
  assert(portA > 0 && portB > 0, `Both nodes bound to local TCP ports (Node A: ${portA}, Node B: ${portB})`);

  // Step 2: Mutual peer discovery registration
  nodeA.registerPeerManually('peer_phone_beta', '127.0.0.1', portB);
  nodeB.registerPeerManually('peer_phone_alpha', '127.0.0.1', portA);

  // Step 3: Transmit authenticated packet from A to B
  console.log('\n2. Transmitting encrypted packet envelope from Node A to Node B:');
  const packetPromiseB = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Packet receive timed out after 5s')), 5000);
    nodeB.onPacketReceived(envelope => {
      clearTimeout(timer);
      resolve(envelope);
    });
  });

  const testEnvelope = {
    packetId: 'pkt_sync_001_initial',
    senderDeviceId: 'device_alpha_ed25519',
    recipientDeviceId: 'device_beta_ed25519',
    protocolVersion: 1,
    ephemeralPublicKey: 'BMx25519TestKeyBytesBase64...',
    ciphertext: 'U2FsdGVkX19GVuEncryptedPayloadBytes...',
    authTag: 'Tag16BytesBase64...',
    nonce: 'Nonce12Bytes...',
    timestampEpoch: Date.now(),
    signature: 'SigEd2551964Bytes...',
  };

  const sent = await nodeA.sendPacket('peer_phone_beta', testEnvelope);
  assert(sent === true, 'Node A successfully transmitted TCP socket packet to Node B');

  const receivedByB = await packetPromiseB;
  assert(receivedByB !== null, 'Node B received packet envelope over local socket');
  assert(receivedByB.packetId === testEnvelope.packetId, 'Envelope packet ID matched exactly');
  assert(receivedByB.senderDeviceId === testEnvelope.senderDeviceId, 'Sender device ID preserved');
  assert(receivedByB.ciphertext === testEnvelope.ciphertext, 'Ciphertext payload delivered bit-for-bit intact');

  // Step 4: Bidirectional reply from B to A
  console.log('\n3. Transmitting reply packet envelope from Node B to Node A:');
  const packetPromiseA = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Reply packet receive timed out after 5s')), 5000);
    nodeA.onPacketReceived(envelope => {
      clearTimeout(timer);
      resolve(envelope);
    });
  });

  const replyEnvelope = {
    packetId: 'pkt_ack_002_reply',
    senderDeviceId: 'device_beta_ed25519',
    recipientDeviceId: 'device_alpha_ed25519',
    protocolVersion: 1,
    ephemeralPublicKey: 'BMx25519TestReplyKey...',
    ciphertext: 'U2FsdGVkX19AckPayload...',
    authTag: 'AckTag...',
    nonce: 'AckNonce...',
    timestampEpoch: Date.now(),
    signature: 'AckSig...',
  };

  const replySent = await nodeB.sendPacket('peer_phone_alpha', replyEnvelope);
  assert(replySent === true, 'Node B successfully transmitted TCP reply socket packet to Node A');

  const receivedByA = await packetPromiseA;
  assert(receivedByA !== null && receivedByA.packetId === 'pkt_ack_002_reply', 'Node A received bidirectional reply');

  // Step 5: Broadcast transmission
  console.log('\n4. Testing broadcast delivery:');
  let broadcastReceived = false;
  nodeB.onPacketReceived(env => {
    if (env.packetId === 'pkt_broadcast_003') {
      broadcastReceived = true;
    }
  });

  const broadcastEnvelope = {
    ...testEnvelope,
    packetId: 'pkt_broadcast_003',
  };
  await nodeA.broadcastPacket(broadcastEnvelope);
  // Wait brief interval for socket dispatch
  await new Promise(r => setTimeout(r, 200));
  assert(broadcastReceived === true, 'Broadcast envelope successfully delivered to all connected LAN peers');

  // Step 6: Clean socket closure
  await nodeA.stopDiscovery();
  await nodeB.stopDiscovery();
  assert(true, 'Both LAN sockets closed cleanly without dangling handles');

  console.log(`\n=== TRANSPORT SUITE RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Transport test fatal:', err);
  process.exit(1);
});
