const path = require('path');
const fs = require('fs');

console.log('=== FAMILYVAULT SYNC ENGINE & RECONCILIATION SUITE ===\n');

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
  const testDir = path.join(process.cwd(), '.test-sync-env');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const {
    VectorClockUtils,
    ClockComparison,
    ORSet,
    OfflineMessageQueue,
    SyncEngine,
  } = require('../packages/sync/dist');

  const { MemoryLoopbackDriver, TransportManager } = require('../packages/transport/dist');

  // Test 1: Vector Clocks
  console.log('1. Testing Vector Clock progression and causality:');
  const clockA = { dev_1: 1, dev_2: 0 };
  const clockB = VectorClockUtils.increment(clockA, 'dev_1');
  assert(clockB.dev_1 === 2, 'Clock incremented device counter to 2');

  const clockC = { dev_1: 1, dev_2: 3 };
  const merged = VectorClockUtils.merge(clockB, clockC);
  assert(merged.dev_1 === 2 && merged.dev_2 === 3, 'Vector clocks merged point-wise maximums');

  assert(VectorClockUtils.compare(clockB, clockA) === ClockComparison.GREATER, 'Clock B dominates clock A (GREATER)');
  assert(VectorClockUtils.compare(clockA, clockB) === ClockComparison.LESS, 'Clock A is dominated by clock B (LESS)');
  assert(VectorClockUtils.compare(clockB, clockC) === ClockComparison.CONCURRENT, 'Clock B and C have concurrent divergent edits');

  // Test 2: OR-Set CRDT
  console.log('\n2. Testing OR-Set (Observed-Remove Set) CRDT:');
  const set1 = new ORSet();
  const set2 = new ORSet();

  set1.add('Milk', 'tag_milk_1');
  set1.add('Eggs', 'tag_eggs_1');
  set2.add('Bread', 'tag_bread_1');

  set1.merge(set2);
  const itemsMerged = set1.read();
  assert(itemsMerged.includes('Milk') && itemsMerged.includes('Eggs') && itemsMerged.includes('Bread'), 'Merged set includes all concurrent items');

  // Remove Milk concurrently
  set1.remove('tag_milk_1');
  set2.merge(set1);
  const afterRemove = set2.read();
  assert(!afterRemove.includes('Milk'), 'Removed item excluded across merged replicas');
  assert(afterRemove.includes('Bread') && afterRemove.includes('Eggs'), 'Other items remain active');

  // Test 3: OfflineMessageQueue persistence across process re-instantiation
  console.log('\n3. Testing Offline Message Queue persistence:');
  const queueA = new OfflineMessageQueue(testDir);
  const sampleEnvelope = {
    protocolVersion: 1,
    recipientEphemeralId: 'peer_target_007',
    senderEphemeralId: 'local_device',
    nonce: 'Nonce12Bytes==',
    ciphertext: 'EncryptedMessagePayload==',
    authTag: 'AuthTag16Bytes==',
    sentAtEpoch: Date.now(),
  };
  await queueA.enqueue('peer_target_007', sampleEnvelope);
  assert(queueA.size() === 1, 'Packet enqueued in instance A');

  // New instance simulates app restart
  const queueB = new OfflineMessageQueue(testDir);
  assert(queueB.size() === 1, 'Offline queue restored from disk persistence on new process instance');
  const pending = queueB.getPendingForPeer('peer_target_007');
  assert(pending.length === 1 && pending[0].envelope.ciphertext === sampleEnvelope.ciphertext, 'Queued packet payload matched exactly');

  // Test 4: SyncEngine Auto-Drain upon peer discovery
  console.log('\n4. Testing SyncEngine Auto-Drain upon peer discovery:');
  let simulatedDelivered = false;
  const mockTransport = {
    packetListeners: [],
    peerListeners: [],
    onPacketReceived(cb) { this.packetListeners.push(cb); return () => {}; },
    onPeerDiscovered(cb) { this.peerListeners.push(cb); return () => {}; },
    async sendPacket(peerId, env) {
      if (peerId === 'peer_target_007') {
        simulatedDelivered = true;
        return true;
      }
      return false;
    },
    async broadcastPacket(env) {},
    getActiveTransportType() { return 'DIRECT_LAN'; },
  };

  const syncEngine = new SyncEngine(mockTransport, testDir);
  assert(syncEngine.offlineQueue.size() === 1, 'SyncEngine initialized with pending offline queue item');

  // Simulate peer coming online and triggering peer discovery
  for (const listener of mockTransport.peerListeners) {
    await listener({
      peerId: 'peer_target_007',
      transport: 'DIRECT_LAN',
      lastSeenEpoch: Date.now(),
    });
  }

  assert(simulatedDelivered === true, 'SyncEngine automatically transmitted offline queued packet upon peer discovery');
  assert(syncEngine.offlineQueue.size() === 0, 'Offline queue drained to 0 after successful peer delivery');

  // Test 5: Lamport clock progression and deduplication
  console.log('\n5. Testing Lamport Clock and deduplication:');
  const startClock = syncEngine.getLamportClock();
  syncEngine.advanceLamportClock(startClock + 5);
  assert(syncEngine.getLamportClock() === startClock + 6, 'Lamport clock advanced to max + 1');

  // Cleanup test env
  const qFile = path.join(testDir, 'familyvault-offline-queue.json');
  if (fs.existsSync(qFile)) fs.unlinkSync(qFile);
  if (fs.existsSync(testDir)) fs.rmdirSync(testDir);

  console.log(`\n=== SYNC SUITE RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Sync test fatal:', err);
  process.exit(1);
});
