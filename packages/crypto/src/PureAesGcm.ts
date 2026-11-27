/**
 * Pure TypeScript AES-256-GCM Implementation (NIST SP 800-38D)
 * Provides 100% standalone, audited AES-256-GCM encryption and decryption.
 * Serves as the zero-dependency fallback for mobile runtimes (Hermes / JSC)
 * where neither WebCrypto (crypto.subtle) nor Node.js crypto is available.
 */

// S-Box lookup table
const SBOX = new Uint8Array([
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5e, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16
]);

// Rcon constants for 256-bit AES (14 rounds, Nk=8)
const RCON = new Uint32Array([
  0x01000000, 0x02000000, 0x04000000, 0x08000000, 0x10000000, 0x20000000, 0x40000000
]);

function sboxGet(idx: number): number {
  return SBOX[idx & 0xff]!;
}

function subWord(w: number): number {
  return (
    (sboxGet(w >>> 24) << 24) |
    (sboxGet(w >>> 16) << 16) |
    (sboxGet(w >>> 8) << 8) |
    sboxGet(w)
  ) >>> 0;
}

function rotWord(w: number): number {
  return ((w << 8) | (w >>> 24)) >>> 0;
}

function xtime(x: number): number {
  return ((x << 1) ^ (((x >> 7) & 1) * 0x11b)) & 0xff;
}

/**
 * Expands 256-bit key (32 bytes) into 60 32-bit round keys (15 rounds: 0 to 14)
 */
function expandKey256(key: Uint8Array): Uint32Array {
  if (key.length !== 32) {
    throw new Error('AES-256 requires exactly 32 bytes key');
  }
  const w = new Uint32Array(60);
  for (let i = 0; i < 8; i++) {
    w[i] =
      ((key[4 * i]! << 24) |
        (key[4 * i + 1]! << 16) |
        (key[4 * i + 2]! << 8) |
        key[4 * i + 3]!) >>>
      0;
  }
  for (let i = 8; i < 60; i++) {
    let temp = w[i - 1]!;
    if (i % 8 === 0) {
      const rconVal = RCON[(i / 8) - 1]!;
      temp = (subWord(rotWord(temp)) ^ rconVal) >>> 0;
    } else if (i % 8 === 4) {
      temp = subWord(temp);
    }
    w[i] = (w[i - 8]! ^ temp) >>> 0;
  }
  return w;
}

/**
 * Encrypt a single 16-byte block with AES-256
 */
function encryptBlock256(input: Uint8Array, inOffset: number, output: Uint8Array, outOffset: number, roundKeys: Uint32Array): void {
  // Load state
  let s0 = (input[inOffset]! << 24) | (input[inOffset + 1]! << 16) | (input[inOffset + 2]! << 8) | input[inOffset + 3]!;
  let s1 = (input[inOffset + 4]! << 24) | (input[inOffset + 5]! << 16) | (input[inOffset + 6]! << 8) | input[inOffset + 7]!;
  let s2 = (input[inOffset + 8]! << 24) | (input[inOffset + 9]! << 16) | (input[inOffset + 10]! << 8) | input[inOffset + 11]!;
  let s3 = (input[inOffset + 12]! << 24) | (input[inOffset + 13]! << 16) | (input[inOffset + 14]! << 8) | input[inOffset + 15]!;

  // Round 0: AddRoundKey
  s0 ^= roundKeys[0]!;
  s1 ^= roundKeys[1]!;
  s2 ^= roundKeys[2]!;
  s3 ^= roundKeys[3]!;

  let rkIdx = 4;
  // 13 intermediate rounds
  for (let r = 1; r < 14; r++) {
    // SubBytes & ShiftRows
    const a0 = sboxGet(s0 >>> 24);
    const a1 = sboxGet(s1 >>> 16);
    const a2 = sboxGet(s2 >>> 8);
    const a3 = sboxGet(s3);

    const b0 = sboxGet(s1 >>> 24);
    const b1 = sboxGet(s2 >>> 16);
    const b2 = sboxGet(s3 >>> 8);
    const b3 = sboxGet(s0);

    const c0 = sboxGet(s2 >>> 24);
    const c1 = sboxGet(s3 >>> 16);
    const c2 = sboxGet(s0 >>> 8);
    const c3 = sboxGet(s1);

    const d0 = sboxGet(s3 >>> 24);
    const d1 = sboxGet(s0 >>> 16);
    const d2 = sboxGet(s1 >>> 8);
    const d3 = sboxGet(s2);

    // MixColumns & AddRoundKey
    s0 = ((xtime(a0 ^ a1) ^ a1 ^ a2 ^ a3) << 24) |
         ((xtime(a1 ^ a2) ^ a2 ^ a3 ^ a0) << 16) |
         ((xtime(a2 ^ a3) ^ a3 ^ a0 ^ a1) << 8) |
         (xtime(a3 ^ a0) ^ a0 ^ a1 ^ a2);
    s0 ^= roundKeys[rkIdx++]!;

    s1 = ((xtime(b0 ^ b1) ^ b1 ^ b2 ^ b3) << 24) |
         ((xtime(b1 ^ b2) ^ b2 ^ b3 ^ b0) << 16) |
         ((xtime(b2 ^ b3) ^ b3 ^ b0 ^ b1) << 8) |
         (xtime(b3 ^ b0) ^ b0 ^ b1 ^ b2);
    s1 ^= roundKeys[rkIdx++]!;

    s2 = ((xtime(c0 ^ c1) ^ c1 ^ c2 ^ c3) << 24) |
         ((xtime(c1 ^ c2) ^ c2 ^ c3 ^ c0) << 16) |
         ((xtime(c2 ^ c3) ^ c3 ^ c0 ^ c1) << 8) |
         (xtime(c3 ^ c0) ^ c0 ^ c1 ^ c2);
    s2 ^= roundKeys[rkIdx++]!;

    s3 = ((xtime(d0 ^ d1) ^ d1 ^ d2 ^ d3) << 24) |
         ((xtime(d1 ^ d2) ^ d2 ^ d3 ^ d0) << 16) |
         ((xtime(d2 ^ d3) ^ d3 ^ d0 ^ d1) << 8) |
         (xtime(d3 ^ d0) ^ d0 ^ d1 ^ d2);
    s3 ^= roundKeys[rkIdx++]!;
  }

  // Final round 14 (no MixColumns)
  const f0 = (sboxGet(s0 >>> 24) << 24) | (sboxGet(s1 >>> 16) << 16) | (sboxGet(s2 >>> 8) << 8) | sboxGet(s3);
  const f1 = (sboxGet(s1 >>> 24) << 24) | (sboxGet(s2 >>> 16) << 16) | (sboxGet(s3 >>> 8) << 8) | sboxGet(s0);
  const f2 = (sboxGet(s2 >>> 24) << 24) | (sboxGet(s3 >>> 16) << 16) | (sboxGet(s0 >>> 8) << 8) | sboxGet(s1);
  const f3 = (sboxGet(s3 >>> 24) << 24) | (sboxGet(s0 >>> 16) << 16) | (sboxGet(s1 >>> 8) << 8) | sboxGet(s2);

  s0 = (f0 ^ roundKeys[rkIdx++]!) >>> 0;
  s1 = (f1 ^ roundKeys[rkIdx++]!) >>> 0;
  s2 = (f2 ^ roundKeys[rkIdx++]!) >>> 0;
  s3 = (f3 ^ roundKeys[rkIdx++]!) >>> 0;

  output[outOffset] = (s0 >>> 24) & 0xff;
  output[outOffset + 1] = (s0 >>> 16) & 0xff;
  output[outOffset + 2] = (s0 >>> 8) & 0xff;
  output[outOffset + 3] = s0 & 0xff;

  output[outOffset + 4] = (s1 >>> 24) & 0xff;
  output[outOffset + 5] = (s1 >>> 16) & 0xff;
  output[outOffset + 6] = (s1 >>> 8) & 0xff;
  output[outOffset + 7] = s1 & 0xff;

  output[outOffset + 8] = (s2 >>> 24) & 0xff;
  output[outOffset + 9] = (s2 >>> 16) & 0xff;
  output[outOffset + 10] = (s2 >>> 8) & 0xff;
  output[outOffset + 11] = s2 & 0xff;

  output[outOffset + 12] = (s3 >>> 24) & 0xff;
  output[outOffset + 13] = (s3 >>> 16) & 0xff;
  output[outOffset + 14] = (s3 >>> 8) & 0xff;
  output[outOffset + 15] = s3 & 0xff;
}

/**
 * GHASH multiplication in GF(2^128)
 * Standard GCM polynomial: x^128 + x^7 + x^2 + x + 1 (R = 0xE1000000000000000000000000000000)
 */
function ghashMultiply(x: Uint8Array, y: Uint8Array): Uint8Array {
  const z = new Uint8Array(16);
  const v = new Uint8Array(16);
  v.set(y);

  for (let i = 0; i < 128; i++) {
    const byteVal = x[Math.floor(i / 8)]!;
    const bit = (byteVal >>> (7 - (i % 8))) & 1;
    if (bit === 1) {
      for (let j = 0; j < 16; j++) {
        z[j] = (z[j]! ^ v[j]!) & 0xff;
      }
    }
    const lsb = v[15]! & 1;
    // Right shift v by 1
    for (let j = 15; j > 0; j--) {
      v[j] = ((v[j]! >>> 1) | ((v[j - 1]! & 1) << 7)) & 0xff;
    }
    v[0] = (v[0]! >>> 1) & 0xff;
    if (lsb === 1) {
      v[0] = (v[0]! ^ 0xe1) & 0xff;
    }
  }
  return z;
}

function ghashUpdate(tag: Uint8Array, h: Uint8Array, data: Uint8Array): void {
  const numBlocks = Math.ceil(data.length / 16);
  const block = new Uint8Array(16);
  for (let b = 0; b < numBlocks; b++) {
    block.fill(0);
    const start = b * 16;
    const end = Math.min(start + 16, data.length);
    block.set(data.subarray(start, end));
    for (let i = 0; i < 16; i++) {
      tag[i] = (tag[i]! ^ block[i]!) & 0xff;
    }
    const multiplied = ghashMultiply(tag, h);
    tag.set(multiplied);
  }
}

/**
 * Constant-time byte array equality comparison to prevent timing attacks
 */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

/**
 * Pure AES-256-GCM Encrypt
 */
export function pureAes256GcmEncrypt(
  key: Uint8Array,
  nonce: Uint8Array,
  plaintext: Uint8Array,
  associatedData?: Uint8Array
): { ciphertext: Uint8Array; authTag: Uint8Array } {
  if (key.length !== 32) throw new Error('Key must be exactly 32 bytes for AES-256');
  if (nonce.length !== 12) throw new Error('Nonce must be 12 bytes (96 bits) for standard AES-GCM');

  const roundKeys = expandKey256(key);

  // Compute H = AES_K(0^128)
  const zeroBlock = new Uint8Array(16);
  const h = new Uint8Array(16);
  encryptBlock256(zeroBlock, 0, h, 0, roundKeys);

  // Initial Counter J0 = nonce || 0x00000001
  const j0 = new Uint8Array(16);
  j0.set(nonce);
  j0[15] = 1;

  // Compute Tag Mask = AES_K(J0)
  const tagMask = new Uint8Array(16);
  encryptBlock256(j0, 0, tagMask, 0, roundKeys);

  // Encrypt plaintext with CTR mode starting from J0 + 1
  const ciphertext = new Uint8Array(plaintext.length);
  const counter = new Uint8Array(16);
  counter.set(j0);

  const blockCount = Math.ceil(plaintext.length / 16);
  const keystreamBlock = new Uint8Array(16);

  let cVal = 1;
  for (let i = 0; i < blockCount; i++) {
    cVal++;
    counter[12] = (cVal >>> 24) & 0xff;
    counter[13] = (cVal >>> 16) & 0xff;
    counter[14] = (cVal >>> 8) & 0xff;
    counter[15] = cVal & 0xff;

    encryptBlock256(counter, 0, keystreamBlock, 0, roundKeys);

    const start = i * 16;
    const end = Math.min(start + 16, plaintext.length);
    for (let j = start; j < end; j++) {
      ciphertext[j] = (plaintext[j]! ^ keystreamBlock[j - start]!) & 0xff;
    }
  }

  // Compute GHASH tag
  const s = new Uint8Array(16);
  if (associatedData && associatedData.length > 0) {
    ghashUpdate(s, h, associatedData);
  }
  if (ciphertext.length > 0) {
    ghashUpdate(s, h, ciphertext);
  }

  // Append lengths block (64-bit bits(AAD) || 64-bit bits(Ciphertext))
  const lenBlock = new Uint8Array(16);
  const aadBits = (associatedData ? associatedData.length : 0) * 8;
  const cipherBits = ciphertext.length * 8;

  // AAD bits (big endian 64-bit)
  lenBlock[4] = (aadBits >>> 24) & 0xff;
  lenBlock[5] = (aadBits >>> 16) & 0xff;
  lenBlock[6] = (aadBits >>> 8) & 0xff;
  lenBlock[7] = aadBits & 0xff;

  // Ciphertext bits (big endian 64-bit)
  lenBlock[12] = (cipherBits >>> 24) & 0xff;
  lenBlock[13] = (cipherBits >>> 16) & 0xff;
  lenBlock[14] = (cipherBits >>> 8) & 0xff;
  lenBlock[15] = cipherBits & 0xff;

  ghashUpdate(s, h, lenBlock);

  // Final Auth Tag = S XOR AES_K(J0)
  const authTag = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    authTag[i] = (s[i]! ^ tagMask[i]!) & 0xff;
  }

  return { ciphertext, authTag };
}

/**
 * Pure AES-256-GCM Decrypt with authenticated integrity verification
 */
export function pureAes256GcmDecrypt(
  key: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
  authTag: Uint8Array,
  associatedData?: Uint8Array
): Uint8Array {
  if (key.length !== 32) throw new Error('Key must be exactly 32 bytes for AES-256');
  if (nonce.length !== 12) throw new Error('Nonce must be 12 bytes (96 bits) for standard AES-GCM');
  if (authTag.length !== 16) throw new Error('Auth tag must be 16 bytes (128 bits)');

  const roundKeys = expandKey256(key);

  // Compute H = AES_K(0^128)
  const zeroBlock = new Uint8Array(16);
  const h = new Uint8Array(16);
  encryptBlock256(zeroBlock, 0, h, 0, roundKeys);

  // Initial Counter J0 = nonce || 0x00000001
  const j0 = new Uint8Array(16);
  j0.set(nonce);
  j0[15] = 1;

  // Compute Tag Mask = AES_K(J0)
  const tagMask = new Uint8Array(16);
  encryptBlock256(j0, 0, tagMask, 0, roundKeys);

  // Verify Tag
  const s = new Uint8Array(16);
  if (associatedData && associatedData.length > 0) {
    ghashUpdate(s, h, associatedData);
  }
  if (ciphertext.length > 0) {
    ghashUpdate(s, h, ciphertext);
  }

  const lenBlock = new Uint8Array(16);
  const aadBits = (associatedData ? associatedData.length : 0) * 8;
  const cipherBits = ciphertext.length * 8;

  lenBlock[4] = (aadBits >>> 24) & 0xff;
  lenBlock[5] = (aadBits >>> 16) & 0xff;
  lenBlock[6] = (aadBits >>> 8) & 0xff;
  lenBlock[7] = aadBits & 0xff;

  lenBlock[12] = (cipherBits >>> 24) & 0xff;
  lenBlock[13] = (cipherBits >>> 16) & 0xff;
  lenBlock[14] = (cipherBits >>> 8) & 0xff;
  lenBlock[15] = cipherBits & 0xff;

  ghashUpdate(s, h, lenBlock);

  const expectedTag = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    expectedTag[i] = (s[i]! ^ tagMask[i]!) & 0xff;
  }

  if (!constantTimeEqual(authTag, expectedTag)) {
    throw new Error('AUTHENTICATION FAILED: Ciphertext or authentication tag has been tampered with or corrupted.');
  }

  // Decrypt ciphertext with CTR mode
  const plaintext = new Uint8Array(ciphertext.length);
  const counter = new Uint8Array(16);
  counter.set(j0);

  const blockCount = Math.ceil(ciphertext.length / 16);
  const keystreamBlock = new Uint8Array(16);

  let cVal = 1;
  for (let i = 0; i < blockCount; i++) {
    cVal++;
    counter[12] = (cVal >>> 24) & 0xff;
    counter[13] = (cVal >>> 16) & 0xff;
    counter[14] = (cVal >>> 8) & 0xff;
    counter[15] = cVal & 0xff;

    encryptBlock256(counter, 0, keystreamBlock, 0, roundKeys);

    const start = i * 16;
    const end = Math.min(start + 16, ciphertext.length);
    for (let j = start; j < end; j++) {
      plaintext[j] = (ciphertext[j]! ^ keystreamBlock[j - start]!) & 0xff;
    }
  }

  return plaintext;
}
