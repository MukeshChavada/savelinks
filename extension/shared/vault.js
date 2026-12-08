/**
 * Cryptographic PIN hashing, Recovery Key generation, PBKDF2 key wrapping,
 * and Hybrid RSA-OAEP + AES-256-GCM encryption for Vault & Ghost backups.
 */

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBuffer(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function generateSalt(byteLength = 16) {
  const arr = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export function generateRecoveryKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `SL-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function isValidPinFormat(pin) {
  const s = String(pin || '').trim();
  return /^\d{4,8}$/.test(s);
}

export async function hashSecret(secret, salt) {
  const clean = String(secret || '').trim().toUpperCase();
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${clean}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifySecret(secret, expectedHash, salt) {
  if (!expectedHash || !salt) return false;
  const computed = await hashSecret(secret, salt);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveAesKeyFromSecret(secret, saltBase64, iterations = 100000) {
  const clean = String(secret || '').trim().toUpperCase();
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(clean),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBuffer(saltBase64),
      iterations,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptBufferWithSecret(plainBuffer, secret) {
  const saltBytes = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(saltBytes);
  globalThis.crypto.getRandomValues(iv);

  const saltB64 = bufferToBase64(saltBytes.buffer);
  const aesKey = await deriveAesKeyFromSecret(secret, saltB64);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    plainBuffer
  );

  return {
    salt: saltB64,
    iv: bufferToBase64(iv.buffer),
    data: bufferToBase64(ciphertext)
  };
}

async function decryptBufferWithSecret(wrapped, secret) {
  if (!wrapped?.salt || !wrapped?.iv || !wrapped?.data) {
    throw new Error('Missing wrapped key metadata.');
  }
  const aesKey = await deriveAesKeyFromSecret(secret, wrapped.salt);
  return globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBuffer(wrapped.iv) },
    aesKey,
    base64ToBuffer(wrapped.data)
  );
}

/**
 * Generates an RSA-OAEP 2048-bit keypair and wraps the private key separately
 * with both the user's PIN and their Recovery Key using PBKDF2 + AES-256-GCM.
 */
export async function createVaultKeyBundle(pin, recoveryKey = null) {
  const keyPair = await globalThis.crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256'
    },
    true,
    ['encrypt', 'decrypt']
  );

  const publicKeyJwk = await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const pkcs8Private = await globalThis.crypto.subtle.exportKey('pkcs8', keyPair.privateKey);

  const wrappedByPin = await encryptBufferWithSecret(pkcs8Private, pin);
  const wrappedByRecovery = recoveryKey
    ? await encryptBufferWithSecret(pkcs8Private, recoveryKey)
    : null;

  return {
    publicKeyJwk,
    wrappedByPin,
    wrappedByRecovery
  };
}

/**
 * Re-wraps an existing PKCS8 private key (after unwrapping via Recovery Key)
 * with a newly chosen PIN and new Recovery Key so old encrypted backups remain readable.
 */
export async function rewrapVaultPrivateKey(wrappedByRecovery, recoveryKey, newPin, newRecoveryKey) {
  const pkcs8Private = await decryptBufferWithSecret(wrappedByRecovery, recoveryKey);
  const wrappedByPin = await encryptBufferWithSecret(pkcs8Private, newPin);
  const wrappedByNewRecovery = await encryptBufferWithSecret(pkcs8Private, newRecoveryKey);
  return { wrappedByPin, wrappedByRecovery: wrappedByNewRecovery };
}

/**
 * Encrypts a JSON-serializable payload using a fresh AES-256-GCM key,
 * then wraps that AES key with the Vault's RSA-OAEP public key.
 * Works even when the Vault is LOCKED because only the public key is needed!
 */
export async function encryptWithPublicKey(dataObj, publicKeyJwk) {
  if (!publicKeyJwk) throw new Error('Vault public encryption key is missing.');

  const rsaPub = await globalThis.crypto.subtle.importKey(
    'jwk',
    publicKeyJwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );

  const aesKey = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const plaintext = new TextEncoder().encode(JSON.stringify(dataObj));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    plaintext
  );

  const rawAes = await globalThis.crypto.subtle.exportKey('raw', aesKey);
  const wrappedKey = await globalThis.crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    rsaPub,
    rawAes
  );

  return {
    alg: 'RSA-OAEP-256+AES-256-GCM',
    iv: bufferToBase64(iv.buffer),
    wrappedKey: bufferToBase64(wrappedKey),
    ciphertext: bufferToBase64(ciphertext)
  };
}

/**
 * Decrypts a hybrid-encrypted payload using the user's PIN (or Recovery Key)
 * to unwrap the RSA-OAEP private key in memory, then decrypting the AES-GCM payload.
 */
export async function decryptWithWrappedKey(encryptedPayload, wrappedPrivateKey, secret) {
  if (!encryptedPayload?.ciphertext || !encryptedPayload?.wrappedKey || !encryptedPayload?.iv) {
    throw new Error('Malformed encrypted vault payload.');
  }

  const pkcs8Private = await decryptBufferWithSecret(wrappedPrivateKey, secret);
  const rsaPriv = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pkcs8Private,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt']
  );

  const rawAes = await globalThis.crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    rsaPriv,
    base64ToBuffer(encryptedPayload.wrappedKey)
  );

  const aesKey = await globalThis.crypto.subtle.importKey(
    'raw',
    rawAes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const plainBuffer = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBuffer(encryptedPayload.iv) },
    aesKey,
    base64ToBuffer(encryptedPayload.ciphertext)
  );

  return JSON.parse(new TextDecoder().decode(plainBuffer));
}
