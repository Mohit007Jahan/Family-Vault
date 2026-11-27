const path = require('path');
const fs = require('fs');

console.log('=== FAMILYVAULT UI FLOWS & REACTIVITY SUITE ===\n');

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
  const {
    ServiceContainer,
    ThemeService,
    LocalizationService,
  } = require('../packages/core/dist');

  const { ThemeId } = require('../packages/shared-types/dist');

  // Test 1: ServiceContainer Instantiation
  console.log('1. Testing Core ServiceContainer & Dependency Graph:');
  const services = new ServiceContainer();
  assert(services.auth !== undefined, 'AuthService wired into ServiceContainer');
  assert(services.chat !== undefined, 'ChatService wired into ServiceContainer');
  assert(services.theme !== undefined, 'ThemeService wired into ServiceContainer');
  assert(services.localization !== undefined, 'LocalizationService wired into ServiceContainer');
  assert(services.vault !== undefined, 'VaultService wired into ServiceContainer');

  // Test 2: PIN Unlock & Biometric Workflow
  console.log('\n2. Testing App Lock/Unlock Lifecycle:');
  assert(services.auth.isAppUnlocked() === false, 'App begins in secure locked state');
  await services.auth.setPin('1234');
  services.auth.lockApp();
  const unlocked = await services.auth.unlockWithBiometricsOrPin('1234');
  assert(unlocked === true && services.auth.isAppUnlocked() === true, 'App unlocked successfully via authentication flow');
  services.auth.lockApp();
  assert(services.auth.isAppUnlocked() === false, 'App returned to locked state upon user action');

  // Test 3: Bangladeshi Seasonal Themes & Core Palettes
  console.log('\n3. Testing Bangladeshi 6 Seasonal Themes + Core Palettes:');
  const themeService = new ThemeService();
  const allThemes = [
    ThemeId.GRISHSHO,
    ThemeId.BORSHA,
    ThemeId.SHOROT,
    ThemeId.HEMONTO,
    ThemeId.SHEET,
    ThemeId.BOSHONTO,
    ThemeId.LIGHT,
    ThemeId.DARK,
    ThemeId.AMOLED,
  ];

  for (const tid of allThemes) {
    themeService.setTheme(tid);
    const colors = themeService.getColors();
    assert(
      colors && colors.primary && colors.background && colors.surface,
      `Theme ${tid} provides full color palette (primary: ${colors.primary}, bg: ${colors.background})`
    );
  }

  // Test 4: Localization (Bangla & English completeness)
  console.log('\n4. Testing Localization Dictionaries (English & Bangla):');
  const locService = new LocalizationService();

  locService.setLanguage('en');
  const tEn = locService.t();
  assert(tEn.common.cancel === 'Cancel', 'English translation loaded');
  assert(tEn.chat.title !== undefined, 'English chat strings present');

  locService.setLanguage('bn');
  const tBn = locService.t();
  assert(tBn.common.cancel === 'বাতিল', 'Bangla translation for "Cancel" (বাতিল) loaded');
  assert(tBn.common.save === 'সংরক্ষণ করুন', 'Bangla translation for "Save" loaded');
  assert(tBn.chat.title !== undefined, 'Bangla chat strings present');

  // Test 5: Chat Event-Driven Reactivity (Zero Polling)
  console.log('\n5. Testing Chat Reactive Event Subscriptions (Zero Polling):');
  let notifiedConvId = null;
  const unsubscribe = services.chat.onMessagesChanged(convId => {
    notifiedConvId = convId;
  });

  // Mock enrollment to allow sending
  const { User, Device } = require('../packages/domain/dist');
  const currentUser = new User({
    id: 'user_tester_001',
    fullName: 'Test Parent',
    familyNickname: 'Ammu',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  const currentDevice = new Device({
    id: 'dev_tester_001',
    userId: currentUser.id,
    deviceName: 'Parent Phone',
    platform: 'android',
    identityPublicKey: 'TestPubKeyEd25519...',
    signedPrekeyPublicKey: 'TestSpkKeyX25519...',
    signedPrekeySignature: 'TestSig...',
    trustStatus: 'TRUSTED',
    enrolledAt: Date.now(),
    lastSeenAt: Date.now(),
  });
  await services.userRepo.save(currentUser);
  await services.deviceRepo.save(currentDevice);
  await services.userRepo.setCurrentUserId(currentUser.id);
  await services.deviceRepo.setCurrentDeviceId(currentDevice.id);

  // Send message
  await services.chat.sendTextMessage('family-main-chat', 'Testing reactive UI notification');
  assert(notifiedConvId === 'family-main-chat', 'ChatService fired reactive onMessagesChanged event instantly without polling');

  unsubscribe();

  console.log(`\n=== UI FLOWS & REACTIVITY SUITE: ${passed} passed, ${failed} failed ===`);
  services.dispose();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('UI flow test fatal:', err);
  process.exit(1);
});
