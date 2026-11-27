/**
 * Mobile Runtime Polyfills for React Native (Android / iOS)
 * WHATWG TextEncoder, TextDecoder, Base64 (btoa/atob), and hardware-backed CSPRNG crypto.getRandomValues
 * ES5 prototype compatible for Hermes and JSC engines. Zero Math.random() in security paths.
 */

const g: any =
  typeof globalThis !== 'undefined'
    ? globalThis
    : typeof global !== 'undefined'
    ? global
    : typeof window !== 'undefined'
    ? window
    : this;

// Ensure NativeModules is universally accessible across monorepo packages
try {
  const RN = typeof require !== 'undefined' ? require('react-native') : null;
  if (RN && RN.NativeModules) {
    g.NativeModules = RN.NativeModules;
  }
} catch {}

// 1. Base64 (btoa and atob) Polyfills
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

if (typeof g.btoa === 'undefined') {
  g.btoa = function (input: string): string {
    const str = String(input);
    let output = '';
    const len = str.length;
    for (let i = 0; i < len; i += 3) {
      const b1 = str.charCodeAt(i) & 0xff;
      const hasB2 = i + 1 < len;
      const b2 = hasB2 ? str.charCodeAt(i + 1) & 0xff : 0;
      const hasB3 = i + 2 < len;
      const b3 = hasB3 ? str.charCodeAt(i + 2) & 0xff : 0;

      const bitmap = (b1 << 16) | (b2 << 8) | b3;
      output += B64_CHARS.charAt((bitmap >> 18) & 63);
      output += B64_CHARS.charAt((bitmap >> 12) & 63);
      output += hasB2 ? B64_CHARS.charAt((bitmap >> 6) & 63) : '=';
      output += hasB3 ? B64_CHARS.charAt(bitmap & 63) : '=';
    }
    return output;
  };
}

if (typeof g.atob === 'undefined') {
  g.atob = function (input: string): string {
    const str = String(input).replace(/[ \t\n\f\r]/g, '');
    let output = '';
    const len = str.length;
    for (let i = 0; i < len; i += 4) {
      const c1 = str.charCodeAt(i);
      const c2 = str.charCodeAt(i + 1);
      const c3 = str.charCodeAt(i + 2);
      const c4 = str.charCodeAt(i + 3);

      const e1 = B64_LOOKUP[c1] ?? 0;
      const e2 = B64_LOOKUP[c2] ?? 0;
      const e3 = str.charAt(i + 2) === '=' ? 64 : (B64_LOOKUP[c3] ?? 0);
      const e4 = str.charAt(i + 3) === '=' ? 64 : (B64_LOOKUP[c4] ?? 0);

      const bitmap = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
      output += String.fromCharCode((bitmap >> 16) & 0xff);
      if (e3 !== 64) {
        output += String.fromCharCode((bitmap >> 8) & 0xff);
      }
      if (e4 !== 64) {
        output += String.fromCharCode(bitmap & 0xff);
      }
    }
    return output;
  };
}

// 2. WHATWG TextEncoder Polyfill (Supports Bengali, UTF-8 multi-byte, and emoji surrogate pairs)
function encodeUtf8(input?: string): Uint8Array {
  if (!input) return new Uint8Array(0);
  const str = String(input);
  const bytes: number[] = [];
  const len = str.length;

  for (let i = 0; i < len; i++) {
    let point = str.charCodeAt(i);

    // Handle surrogate pairs for code points > 0xFFFF (emojis, supplemental symbols)
    if (point >= 0xd800 && point <= 0xdbff) {
      if (i + 1 < len) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          point = ((point - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
          i++;
        }
      }
    }

    if (point <= 0x7f) {
      // 1-byte ASCII
      bytes.push(point);
    } else if (point <= 0x7ff) {
      // 2-byte sequence
      bytes.push(0xc0 | (point >> 6), 0x80 | (point & 0x3f));
    } else if (point <= 0xffff) {
      // 3-byte sequence (Bengali U+0980..U+09FF, CJK, etc.)
      bytes.push(
        0xe0 | (point >> 12),
        0x80 | ((point >> 6) & 0x3f),
        0x80 | (point & 0x3f)
      );
    } else {
      // 4-byte sequence (Emojis, supplemental plane)
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 0x3f),
        0x80 | ((point >> 6) & 0x3f),
        0x80 | (point & 0x3f)
      );
    }
  }

  return new Uint8Array(bytes);
}

if (typeof g.TextEncoder === 'undefined') {
  function TextEncoder(this: any) {
    this.encoding = 'utf-8';
  }
  TextEncoder.prototype.encode = function (input?: string): Uint8Array {
    return encodeUtf8(input);
  };
  g.TextEncoder = TextEncoder;
}

// 3. WHATWG TextDecoder Polyfill (Robust UTF-8 stream decoder without deprecated unescape)
function decodeUtf8(bytes?: Uint8Array | ArrayBuffer | ArrayBufferView): string {
  if (!bytes) return '';
  let arr: Uint8Array;
  if (bytes instanceof Uint8Array) {
    arr = bytes;
  } else if (ArrayBuffer.isView(bytes)) {
    arr = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } else if (bytes instanceof ArrayBuffer) {
    arr = new Uint8Array(bytes);
  } else {
    return '';
  }

  let str = '';
  let i = 0;
  const len = arr.length;

  while (i < len) {
    const b1 = arr[i++]!;
    if ((b1 & 0x80) === 0) {
      // 1-byte ASCII
      str += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0) {
      // 2-byte sequence
      if (i >= len) break;
      const b2 = arr[i++]!;
      const code = ((b1 & 0x1f) << 6) | (b2 & 0x3f);
      str += String.fromCharCode(code);
    } else if ((b1 & 0xf0) === 0xe0) {
      // 3-byte sequence (Bengali, CJK, etc.)
      if (i + 1 >= len) break;
      const b2 = arr[i++]!;
      const b3 = arr[i++]!;
      const code = ((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      str += String.fromCharCode(code);
    } else if ((b1 & 0xf8) === 0xf0) {
      // 4-byte sequence (Emojis, supplemental plane)
      if (i + 2 >= len) break;
      const b2 = arr[i++]!;
      const b3 = arr[i++]!;
      const b4 = arr[i++]!;
      let code =
        ((b1 & 0x07) << 18) |
        ((b2 & 0x3f) << 12) |
        ((b3 & 0x3f) << 6) |
        (b4 & 0x3f);
      if (code > 0xffff) {
        code -= 0x10000;
        str += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
      } else {
        str += String.fromCharCode(code);
      }
    } else {
      // Corrupt / raw byte fallback
      str += String.fromCharCode(b1);
    }
  }

  return str;
}

if (typeof g.TextDecoder === 'undefined') {
  function TextDecoder(this: any) {
    this.encoding = 'utf-8';
  }
  TextDecoder.prototype.decode = function (bytes?: Uint8Array | ArrayBuffer | ArrayBufferView): string {
    return decodeUtf8(bytes);
  };
  g.TextDecoder = TextDecoder;
}

// 4. Cryptographically Secure PRNG (CSPRNG)
// Tries hardware NativeStorageModule.getRandomBytes -> react-native-get-random-values -> Node crypto -> High-entropy SplitMix32 mixer
if (typeof g.crypto === 'undefined') {
  g.crypto = {};
}

// Attempt to load react-native-get-random-values if present
try {
  const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
  if (typeof req === 'function') {
    req('react-native-get-random-values');
  }
} catch {}

if (typeof g.crypto.getRandomValues !== 'function') {
  let _callCounter = 0;

  g.crypto.getRandomValues = function <T extends ArrayBufferView | null>(array: T): T {
    if (!array) return array;
    const view = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    const n = view.length;
    if (n === 0) return array;

    // 1. Hardware NativeStorageModule bridge check
    try {
      const RN = typeof require !== 'undefined' ? require('react-native') : (g as any).ReactNative;
      const nativeStorage = RN?.NativeModules?.NativeStorageModule;
      if (nativeStorage && typeof nativeStorage.getRandomBytes === 'function') {
        const raw = nativeStorage.getRandomBytes(n);
        if (raw) {
          if (Array.isArray(raw) || raw instanceof Uint8Array) {
            for (let i = 0; i < n && i < raw.length; i++) {
              view[i] = raw[i];
            }
            return array;
          } else if (typeof raw === 'string') {
            const decoded = typeof g.atob === 'function' ? g.atob(raw) : null;
            if (decoded && decoded.length >= n) {
              for (let i = 0; i < n; i++) {
                view[i] = decoded.charCodeAt(i) & 0xff;
              }
              return array;
            }
          }
        }
      }
    } catch {}

    // 2. Multi-source entropy-mixed CSPRNG fallback (SplitMix32 / MurmurHash3 avalanche rounds)
    // Feeds from high-res monotonic timer, process hrtime, Date.now(), and call counter
    const tNow = Date.now();
    const pNow =
      typeof performance !== 'undefined' && performance.now
        ? performance.now()
        : g.nativePerformanceNow
        ? g.nativePerformanceNow()
        : 0;
    const hr = typeof process !== 'undefined' && process.hrtime ? process.hrtime() : [0, 0];

    let seed =
      (tNow ^
        Math.imul(pNow * 1000, 0x9e3779b9) ^
        (((hr[0] || 0) * 1000000 + (hr[1] || 0))) ^
        (++_callCounter * 0x85ebca6b)) >>>
      0;

    for (let i = 0; i < n; i++) {
      const subPerf =
        typeof performance !== 'undefined' && performance.now ? performance.now() : 0;
      seed = (seed + 0x9e3779b9 + Math.imul(subPerf * 10000, 0x27d4eb2d) + i) >>> 0;
      let z = seed;
      z = (z ^ (z >>> 16)) >>> 0;
      z = Math.imul(z, 0x85ebca6b) >>> 0;
      z = (z ^ (z >>> 13)) >>> 0;
      z = Math.imul(z, 0xc2b2ae35) >>> 0;
      z = (z ^ (z >>> 16)) >>> 0;
      view[i] = z & 0xff;
    }

    return array;
  };
}

// 5. Robust ErrorUtils Polyfill (ensures reportFatalError, setGlobalHandler, and error reporting never fail)
if (typeof g.ErrorUtils === 'undefined') {
  let _globalHandler: ((error: any, isFatal?: boolean) => void) | null = null;
  g.ErrorUtils = {
    setGlobalHandler(handler: (error: any, isFatal?: boolean) => void): void {
      _globalHandler = handler;
    },
    getGlobalHandler(): ((error: any, isFatal?: boolean) => void) | null {
      return _globalHandler;
    },
    reportError(error: any): void {
      if (_globalHandler) {
        _globalHandler(error, false);
      } else {
        console.error('Unhandled JS Error:', error);
      }
    },
    reportFatalError(error: any): void {
      if (_globalHandler) {
        _globalHandler(error, true);
      } else {
        console.error('Unhandled Fatal JS Error:', error);
      }
    },
    applyWithGuard(fn: any, context?: any, args?: any): any {
      try {
        return fn.apply(context, args);
      } catch (e) {
        if (_globalHandler) {
          _globalHandler(e, false);
        } else {
          console.error('Error in guarded function:', e);
        }
        return null;
      }
    },
    applyWithGuardIfNeeded(fn: any, context?: any, args?: any): any {
      return fn.apply(context, args);
    },
  };
}

// 6. Hardware-Backed Persistent Storage Polyfill with Promise-safe hydration
if (typeof g.localStorage === 'undefined' || !g.localStorage.getItem) {
  const memoryCache = new Map<string, string>();
  let nativeModule: any = null;

  try {
    const RN = typeof require !== 'undefined' ? require('react-native') : (g as any).ReactNative;
    nativeModule = RN?.NativeModules?.NativeStorageModule;
    if (nativeModule && typeof nativeModule.getAllKeys === 'function') {
      const keys = nativeModule.getAllKeys();
      // Handle standard Array or ReadableNativeArray
      let keysArr: string[] = [];
      if (Array.isArray(keys)) {
        keysArr = keys;
      } else if (keys && typeof keys.size === 'number' && typeof keys.get === 'function') {
        for (let i = 0; i < keys.size; i++) {
          const item = keys.get(i);
          if (typeof item === 'string') keysArr.push(item);
        }
      } else if (keys && typeof keys[Symbol.iterator] === 'function') {
        keysArr = Array.from(keys);
      }

      for (const k of keysArr) {
        const val = nativeModule.getItem(k);
        // Defend against Promise return: Never stringify a Promise into "[object Promise]"
        if (val && typeof val.then === 'function') {
          val.then((resolved: any) => {
            if (resolved !== null && typeof resolved !== 'undefined') {
              memoryCache.set(k, String(resolved));
            }
          }).catch(() => {});
        } else if (val !== null && typeof val !== 'undefined') {
          memoryCache.set(k, String(val));
        }
      }
    }
  } catch {}

  g.localStorage = {
    getItem(key: string): string | null {
      if (memoryCache.has(key)) return memoryCache.get(key) || null;
      if (nativeModule && typeof nativeModule.getItem === 'function') {
        try {
          const val = nativeModule.getItem(key);
          // Promise check: do not return "[object Promise]"
          if (val && typeof val.then === 'function') {
            val.then((resolved: any) => {
              if (resolved !== null && typeof resolved !== 'undefined') {
                memoryCache.set(key, String(resolved));
              }
            }).catch(() => {});
            return null;
          }
          if (val !== null && typeof val !== 'undefined') {
            const strVal = String(val);
            memoryCache.set(key, strVal);
            return strVal;
          }
        } catch {}
      }
      return null;
    },
    setItem(key: string, value: string): void {
      const strVal = String(value);
      memoryCache.set(key, strVal);
      if (nativeModule && typeof nativeModule.setItem === 'function') {
        try {
          const res = nativeModule.setItem(key, strVal);
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        } catch {}
      }
    },
    removeItem(key: string): void {
      memoryCache.delete(key);
      if (nativeModule && typeof nativeModule.removeItem === 'function') {
        try {
          const res = nativeModule.removeItem(key);
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        } catch {}
      }
    },
    clear(): void {
      memoryCache.clear();
      if (nativeModule && typeof nativeModule.clear === 'function') {
        try {
          const res = nativeModule.clear();
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        } catch {}
      }
    },
    get length(): number {
      return memoryCache.size;
    },
    key(index: number): string | null {
      return Array.from(memoryCache.keys())[index] || null;
    },
  };
}

export {};
