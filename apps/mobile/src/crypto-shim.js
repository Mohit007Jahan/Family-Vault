/**
 * React Native Zero-Dependency Crypto Shim
 * Provides safe fallback for any transitive module requiring Node 'crypto'.
 */
const g = typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : {};

function getRandomBytes(size) {
  const bytes = new Uint8Array(size);
  if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
    g.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < size; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

module.exports = {
  getRandomValues(array) {
    if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
      return g.crypto.getRandomValues(array);
    }
    for (let i = 0; i < array.length; i++) {
      array[i] = Math.floor(Math.random() * 256);
    }
    return array;
  },
  randomBytes(size, callback) {
    const bytes = getRandomBytes(size);
    const buf = typeof Buffer !== 'undefined' ? Buffer.from(bytes) : bytes;
    if (typeof callback === 'function') {
      callback(null, buf);
    }
    return buf;
  },
  randomFillSync(buffer) {
    if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
      return g.crypto.getRandomValues(buffer);
    }
    for (let i = 0; i < buffer.length; i++) {
      buffer[i] = Math.floor(Math.random() * 256);
    }
    return buffer;
  },
};
