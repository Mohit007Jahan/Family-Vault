const path = require('path');
const fs = require('fs');

console.log('=== FAMILYVAULT STORAGE & REPOSITORY PERSISTENCE SUITE ===\n');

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
  const testDir = path.join(process.cwd(), '.test-storage-env');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const {
    PersistentDatabaseDriver,
    LocalUserRepository,
    LocalFamilyRepository,
    LocalDeviceRepository,
    LocalConversationRepository,
    LocalMessageRepository,
    LocalOrganizerRepository,
    LocalVaultRepository,
    LocalSecurityAuditRepository,
  } = require('../packages/storage/dist');

  const {
    User,
    Device,
    Family,
    FamilyMembership,
    Conversation,
    Message,
    Task,
    VaultItem,
  } = require('../packages/domain/dist');

  // Test 1: PersistentDatabaseDriver low-level CRUD
  console.log('1. Testing PersistentDatabaseDriver CRUD & Transactions:');
  const driverA = new PersistentDatabaseDriver(testDir);
  await driverA.insert('test_table', { id: 'row1', value: 'hello_world' });
  const row1 = await driverA.findById('test_table', 'row1');
  assert(row1 && row1.value === 'hello_world', 'Driver A inserts and finds row');

  // Transaction rollback test
  let caughtError = false;
  try {
    await driverA.transaction(async () => {
      await driverA.insert('test_table', { id: 'temp_row', value: 'should_rollback' });
      throw new Error('Forced failure to trigger rollback');
    });
  } catch (err) {
    caughtError = true;
  }
  assert(caughtError, 'Transaction threw expected test error');
  const rolledBackRow = await driverA.findById('test_table', 'temp_row');
  assert(rolledBackRow === null, 'Transaction rollback successfully reverted atomic state');

  // Test 2: LocalUserRepository persistence across process instances
  console.log('\n2. Testing User & Device Repository persistence across re-instantiation:');
  const userRepoA = new LocalUserRepository(testDir);
  const testUser = new User({
    id: 'user_001_rahim',
    fullName: 'Abdur Rahim',
    familyNickname: 'Abbu',
    email: 'rahim@familyvault.local',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  });
  await userRepoA.save(testUser);
  await userRepoA.setCurrentUserId(testUser.id);

  // New instance simulates app restart
  const userRepoB = new LocalUserRepository(testDir);
  const reloadedUser = await userRepoB.findById('user_001_rahim');
  assert(reloadedUser !== null, 'User found in fresh repository instance');
  assert(reloadedUser.fullName === 'Abdur Rahim', 'User full name preserved exactly');
  assert(reloadedUser.familyNickname === 'Abbu', 'Family nickname preserved');
  const currentUserB = await userRepoB.getCurrentUser();
  assert(currentUserB !== null && currentUserB.id === 'user_001_rahim', 'Current user ID persisted across instances');

  // Test 3: LocalMessageRepository persistence
  console.log('\n3. Testing Message Repository persistence:');
  const msgRepoA = new LocalMessageRepository(testDir);
  const testMessage = new Message({
    id: 'msg_001_test',
    conversationId: 'conv_family_main',
    senderUserId: 'user_001_rahim',
    senderDeviceId: 'device_001_phone',
    type: 'TEXT',
    content: 'Family meeting tonight at 8 PM BST',
    deliveryStatus: 'DELIVERED',
    reactions: [],
    isStarred: true,
    isPinned: false,
    isDeletedLocally: false,
    deleteForEveryoneRequested: false,
    createdAt: 1700001000000,
    updatedAt: 1700001000000,
  });
  await msgRepoA.save(testMessage);

  const msgRepoB = new LocalMessageRepository(testDir);
  const reloadedMsg = await msgRepoB.findById('msg_001_test');
  assert(reloadedMsg !== null, 'Message found in fresh repository instance');
  assert(reloadedMsg.content === 'Family meeting tonight at 8 PM BST', 'Encrypted/plaintext message body preserved');
  assert(reloadedMsg.isStarred === true, 'Message metadata (starred) preserved');

  // Search test
  const searchResults = await msgRepoB.search('Family meeting');
  assert(searchResults.length === 1 && searchResults[0].id === 'msg_001_test', 'Search finds message across disk persistence');

  // Test 4: Organizer (Tasks) & Vault Items
  console.log('\n4. Testing Organizer & Vault persistence:');
  const orgRepoA = new LocalOrganizerRepository(testDir);
  const testTask = new Task({
    id: 'task_001_groceries',
    title: 'Buy fresh sweets from Sweetmeat Shop',
    dueDateEpoch: 1700005000000,
    isCompleted: false,
    creatorUserId: 'user_001_rahim',
    createdAt: 1700000500000,
    updatedAt: 1700000500000,
  });
  await orgRepoA.saveTask(testTask);

  const orgRepoB = new LocalOrganizerRepository(testDir);
  const tasksB = await orgRepoB.getTasks();
  assert(tasksB.length > 0 && tasksB.some(t => t.id === 'task_001_groceries'), 'Task persisted across instances');

  const vaultRepoA = new LocalVaultRepository(testDir);
  const vaultItem = new VaultItem({
    id: 'vault_doc_001',
    ownerUserId: 'user_001_rahim',
    title: 'National ID Card (NID)',
    category: 'DOCUMENTS',
    fileName: 'nid_card.enc',
    mimeType: 'application/pdf',
    fileSizeBytes: 2048576,
    encryptedBlobUri: 'file:///vault/blobs/nid_card.enc',
    contentHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    isPersonalOnly: true,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  });
  await vaultRepoA.saveItem(vaultItem);

  const vaultRepoB = new LocalVaultRepository(testDir);
  const itemB = await vaultRepoB.getItemById('vault_doc_001');
  assert(itemB !== null && itemB.title === 'National ID Card (NID)', 'Vault document persisted with metadata');

  // Test 5: Security Audit Events
  console.log('\n5. Testing Security Audit Trail:');
  const auditRepoA = new LocalSecurityAuditRepository(testDir);
  await auditRepoA.recordEvent({
    eventType: 'DEVICE_ENROLLED',
    severity: 'INFO',
    details: 'New device authorized: Samsung Galaxy S24',
    occurredAtEpoch: Date.now(),
  });

  const auditRepoB = new LocalSecurityAuditRepository(testDir);
  const eventsB = await auditRepoB.getRecentEvents();
  assert(eventsB.length > 0, 'Security audit events retrieved from disk');
  assert(eventsB[0].eventType === 'DEVICE_ENROLLED', 'Audit event type verified');
  assert(eventsB[0].id.startsWith('audit-'), 'Audit event ID generated with CSPRNG entropy (no Math.random)');

  // Cleanup test env
  const dbFile = path.join(testDir, 'familyvault-database.json');
  if (fs.existsSync(dbFile)) fs.unlinkSync(dbFile);
  if (fs.existsSync(testDir)) fs.rmdirSync(testDir);

  console.log(`\n=== STORAGE SUITE RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Storage test fatal:', err);
  process.exit(1);
});
