const fs = require('fs');
const path = require('path');
const vm = require('vm');

const bundlePath = path.resolve(__dirname, '../apps/mobile/android/app/src/main/assets/index.android.bundle');
const code = fs.readFileSync(bundlePath, 'utf8');

console.log('Bundle size:', code.length, 'bytes');

// Create mock environment similar to Hermes / JSC in React Native
const context = {
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  setInterval: setInterval,
  clearInterval: clearInterval,
  setImmediate: setImmediate,
  clearImmediate: clearImmediate,
  process: { env: { NODE_ENV: 'production' } },
  Date: Date,
  Math: Math,
  Array: Array,
  Object: Object,
  String: String,
  Number: Number,
  Boolean: Boolean,
  RegExp: RegExp,
  Error: Error,
  TypeError: TypeError,
  RangeError: RangeError,
  SyntaxError: SyntaxError,
  ReferenceError: ReferenceError,
  Promise: Promise,
  Map: Map,
  Set: Set,
  WeakMap: WeakMap,
  WeakSet: WeakSet,
  Symbol: Symbol,
  JSON: JSON,
  Uint8Array: Uint8Array,
  Uint16Array: Uint16Array,
  Uint32Array: Uint32Array,
  Int8Array: Int8Array,
  Int16Array: Int16Array,
  Int32Array: Int32Array,
  Float32Array: Float32Array,
  Float64Array: Float64Array,
  ArrayBuffer: ArrayBuffer,
  DataView: DataView,
  __fbBatchedBridgeConfig: { remoteModuleConfig: [] },
  nativeCallSyncHook: () => null,
  nativeFlushQueueImmediate: () => null,
  __turboModuleProxy: (name) => {
    return {
      getConstants: () => ({
        isTesting: true,
        reactNativeVersion: { major: 0, minor: 75, patch: 2 },
        Version: 34,
        Release: '14',
        Model: 'Pixel',
        ServerHost: 'localhost',
        scriptURL: 'index.android.bundle',
      }),
      reportFatalException: () => {},
      reportSoftException: () => {},
      updateExceptionMessage: () => {},
      dismissRedbox: () => {},
    };
  },
};
context.global = context;
context.window = context;
context.globalThis = context;
context.self = context;

vm.createContext(context);

try {
  console.log('Evaluating index.android.bundle in VM...');
  vm.runInContext(code, context);
  console.log('[SUCCESS] Bundle executed to completion without top-level errors!');
} catch (err) {
  console.error('[CRASH IN BUNDLE]', err);
}
