import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_FOLDER_ID,
  SCHEMA_VERSION,
  buildFolderTree,
  createBackupPayload,
  createFolder,
  createLinkItem,
  detectMediaType,
  extractKnownThumbnailUrl,
  filterAndSortLinks,
  findDuplicateLink,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  getActiveUrlEntry,
  getCanonicalUrlKey,
  getDescendantFolderIds,
  getFolderBreadcrumb,
  getNextMirrorIndex,
  normalizeUrl,
  shouldAutoVault,
  stepQueueIndex,
  validateBackupPayload,
  wouldCreateFolderCycle
} from '../extension/shared/schema.js';

import {
  createVaultKeyBundle,
  decryptWithWrappedKey,
  encryptWithPublicKey,
  generateRecoveryKey,
  generateSalt,
  hashSecret,
  isValidPinFormat,
  rewrapVaultPrivateKey,
  verifySecret
} from '../extension/shared/vault.js';

test('normalizeUrl validates and normalizes safe URLs and rejects unsafe schemes', () => {
  assert.equal(normalizeUrl('youtube.com/watch?v=abc'), 'https://youtube.com/watch?v=abc');
  assert.equal(normalizeUrl('  https://example.com/a  '), 'https://example.com/a');
  assert.equal(normalizeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeUrl('data:text/html,<script>'), null);
  assert.equal(normalizeUrl(''), null);
});

test('getCanonicalUrlKey & findDuplicateLink strip tracking params and unify YouTube links', () => {
  assert.equal(
    getCanonicalUrlKey('https://youtu.be/dQw4w9WgXcQ?si=sharetoken'),
    getCanonicalUrlKey('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')
  );
  assert.equal(
    getCanonicalUrlKey('https://www.example.com/post/?utm_source=x&fbclid=123&page=2'),
    'https://example.com/post?page=2'
  );

  const existing = createLinkItem({
    id: 'l1',
    title: 'Saved Tutorial',
    primaryUrl: 'https://www.youtube.com/watch?v=abc123XYZ',
    backupUrls: ['https://mirror.example.com/tutorial/?ref=share']
  });

  const dupPrimary = findDuplicateLink([existing], 'https://youtu.be/abc123XYZ?si=zzz');
  assert.equal(dupPrimary?.item.id, 'l1');
  assert.equal(dupPrimary?.matchedAs, 'primary');

  const dupMirror = findDuplicateLink([existing], 'https://mirror.example.com/tutorial?utm_medium=social');
  assert.equal(dupMirror?.item.id, 'l1');
  assert.equal(dupMirror?.matchedAs, 'mirror');

  assert.equal(findDuplicateLink([existing], 'https://different.example.com'), null);
});

test('detectMediaType classifies videos, reels, images, audio, books, and websites', () => {
  assert.equal(detectMediaType('https://www.instagram.com/reel/XYZ123/'), 'reel');
  assert.equal(detectMediaType('https://www.youtube.com/shorts/abc'), 'reel');
  assert.equal(detectMediaType('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'video');
  assert.equal(detectMediaType('https://cdn.example.com/clip.mp4'), 'video');
  assert.equal(detectMediaType('https://open.spotify.com/track/123'), 'audio');
  assert.equal(detectMediaType('https://example.com/poster.webp'), 'image');
  assert.equal(detectMediaType('https://example.com/handbook.pdf'), 'book');
  assert.equal(detectMediaType('https://news.ycombinator.com'), 'website');
});

test('extractKnownThumbnailUrl extracts YouTube thumbnail URLs', () => {
  assert.equal(
    extractKnownThumbnailUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
  );
  assert.equal(
    extractKnownThumbnailUrl('https://youtu.be/abc123XYZ'),
    'https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg'
  );
  assert.equal(
    extractKnownThumbnailUrl('https://www.youtube.com/shorts/short99'),
    'https://i.ytimg.com/vi/short99/hqdefault.jpg'
  );
  assert.equal(extractKnownThumbnailUrl('https://example.com'), null);
});

test('createLinkItem deduplicates backup mirrors and tracks active/next mirror cleanly', () => {
  const item = createLinkItem({
    title: 'Sample Video',
    primaryUrl: 'https://primary.example.com/v1',
    backupUrls: [
      'https://primary.example.com/v1',
      { url: 'https://mirror1.example.com/v1', label: 'Mirror A', status: 'broken' },
      { url: 'https://mirror2.example.com/v1', label: 'Mirror B', status: 'ok' },
      'https://mirror2.example.com/v1'
    ]
  });

  assert.equal(item.backupUrls.length, 2);
  assert.equal(getActiveUrlEntry(item).url, 'https://primary.example.com/v1');
  assert.equal(getNextMirrorIndex(item), 2);

  const onMirrorB = { ...item, activeUrlIndex: 2 };
  assert.equal(getActiveUrlEntry(onMirrorB).url, 'https://mirror2.example.com/v1');
  assert.equal(getNextMirrorIndex(onMirrorB), 0);
});

test('shouldAutoVault evaluates domains, subdomains, and keywords only when vault is enabled', () => {
  const settings = {
    vaultEnabled: true,
    autoVaultEnabled: true,
    autoVaultDomains: ['bank.example.com', 'proton.me'],
    autoVaultKeywords: ['confidential', 'tax']
  };

  assert.equal(
    shouldAutoVault({ primaryUrl: 'https://mail.proton.me/u/0/inbox', title: 'Mail' }, settings),
    true
  );
  assert.equal(
    shouldAutoVault({ primaryUrl: 'https://docs.example.com', title: '2026 Tax Return' }, settings),
    true
  );
  assert.equal(
    shouldAutoVault({ primaryUrl: 'https://news.example.com', title: 'Tech News' }, settings),
    false
  );
  assert.equal(
    shouldAutoVault(
      { primaryUrl: 'https://mail.proton.me', title: 'Secret' },
      { ...settings, vaultEnabled: false }
    ),
    false
  );
});

test('filterAndSortLinks enforces strict 2-tier Private Vault and Ghost Vault isolation', () => {
  const pub = createLinkItem({ id: 'pub1', title: 'Public', primaryUrl: 'https://a.com', isPrivate: false });
  const priv = createLinkItem({ id: 'priv1', title: 'Vault', primaryUrl: 'https://b.com', isPrivate: true });
  const ghost = createLinkItem({
    id: 'ghost1',
    title: 'Ghost',
    primaryUrl: 'https://c.com',
    isMorePrivate: true
  });

  assert.equal(ghost.isPrivate, true);
  assert.equal(ghost.isMorePrivate, true);

  const publicOnly = filterAndSortLinks([pub, priv, ghost], { privacyMode: 'public' });
  assert.deepEqual(publicOnly.map((i) => i.id), ['pub1']);

  const vaultOnly = filterAndSortLinks([pub, priv, ghost], { privacyMode: 'vault' });
  assert.deepEqual(vaultOnly.map((i) => i.id), ['priv1']);

  const ghostOnly = filterAndSortLinks([pub, priv, ghost], { privacyMode: 'ghost' });
  assert.deepEqual(ghostOnly.map((i) => i.id), ['ghost1']);
});

test('vault crypto hashing and verification work for PINs and recovery keys', async () => {
  assert.equal(isValidPinFormat('1234'), true);
  assert.equal(isValidPinFormat('12345678'), true);
  assert.equal(isValidPinFormat('123'), false);
  assert.equal(isValidPinFormat('abcd'), false);

  const salt = generateSalt();
  const hash = await hashSecret('4829', salt);
  assert.equal(await verifySecret('4829', hash, salt), true);
  assert.equal(await verifySecret('9999', hash, salt), false);

  const key = generateRecoveryKey();
  assert.match(key, /^SL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  const rSalt = generateSalt();
  const rHash = await hashSecret(key, rSalt);
  assert.equal(await verifySecret(key.toLowerCase(), rHash, rSalt), true);
});

test('folder tree, breadcrumbs, descendants, and cycle checks work properly', () => {
  const root = createFolder({ id: 'f_root', name: 'Coding', order: 0 });
  const sub = createFolder({ id: 'f_sub', name: 'JS', parentId: 'f_root', order: 0 });
  const leaf = createFolder({ id: 'f_leaf', name: 'Extensions', parentId: 'f_sub', order: 0 });
  const folders = [root, sub, leaf];

  const tree = buildFolderTree(folders);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].children[0].children[0].id, 'f_leaf');

  assert.deepEqual(
    getFolderBreadcrumb(folders, 'f_leaf').map((f) => f.id),
    ['f_root', 'f_sub', 'f_leaf']
  );

  assert.deepEqual(getDescendantFolderIds(folders, 'f_root', true).sort(), [
    'f_leaf',
    'f_root',
    'f_sub'
  ]);

  assert.equal(wouldCreateFolderCycle(folders, 'f_root', 'f_leaf'), true);
  assert.equal(wouldCreateFolderCycle(folders, 'f_root', 'f_root'), true);
  assert.equal(wouldCreateFolderCycle(folders, 'f_leaf', 'f_root'), false);
});

test('stepQueueIndex handles Prev/Next with loop and clamp modes', () => {
  assert.equal(stepQueueIndex(0, 5, -1, true), 4);
  assert.equal(stepQueueIndex(4, 5, 1, true), 0);
  assert.equal(stepQueueIndex(0, 5, -1, false), 0);
  assert.equal(stepQueueIndex(4, 5, 1, false), 4);
  assert.equal(stepQueueIndex(0, 0, 1, true), -1);
});

test('createBackupPayload isolates private & ghost links and validateBackupPayload sanitizes imports', () => {
  const folder = createFolder({ id: 'f_custom', name: 'Music' });
  const validLink = createLinkItem({
    id: 'l_ok',
    folderId: 'f_custom',
    title: 'Track 1',
    primaryUrl: 'https://music.example.com/1'
  });
  const privLink = createLinkItem({
    id: 'l_priv',
    folderId: 'f_custom',
    title: 'Private Doc',
    primaryUrl: 'https://secret.example.com/doc',
    isPrivate: true
  });
  const ghostLink = createLinkItem({
    id: 'l_ghost',
    folderId: 'f_custom',
    title: 'Ghost Item',
    primaryUrl: 'https://ghost.example.com/doc',
    isMorePrivate: true
  });
  const orphanLink = createLinkItem({
    id: 'l_orphan',
    folderId: 'missing_folder',
    title: 'Orphan',
    primaryUrl: 'https://example.com/orphan'
  });

  const publicBackup = createBackupPayload([folder], [validLink, privLink, ghostLink, orphanLink]);
  assert.equal(publicBackup.schemaVersion, SCHEMA_VERSION);
  assert.match(publicBackup.exportedAt, /^\d{2}-\d{2}-\d{4}$/);
  assert.equal(publicBackup.links.some((l) => l.id === 'l_priv'), false);
  assert.equal(publicBackup.links.some((l) => l.id === 'l_ghost'), false);

  const vaultBackup = createBackupPayload([folder], [validLink, privLink, ghostLink, orphanLink], {
    includePrivate: true,
    includeGhost: false
  });
  assert.equal(vaultBackup.links.some((l) => l.id === 'l_priv'), true);
  assert.equal(vaultBackup.links.some((l) => l.id === 'l_ghost'), false);

  const fullBackup = createBackupPayload([folder], [validLink, privLink, ghostLink, orphanLink], {
    includePrivate: true,
    includeGhost: true
  });
  assert.equal(fullBackup.links.some((l) => l.id === 'l_ghost'), true);

  const validated = validateBackupPayload(fullBackup);
  assert.equal(validated.folders.some((f) => f.id === DEFAULT_FOLDER_ID), true);
  assert.equal(validated.links.find((l) => l.id === 'l_ok').folderId, 'f_custom');
  assert.equal(validated.links.find((l) => l.id === 'l_orphan').folderId, DEFAULT_FOLDER_ID);
});

test('formatDateDDMMYYYY and formatDateTimeDDMMYYYY format dates strictly as DD-MM-YYYY', () => {
  const sample = new Date(2026, 2, 5, 9, 7); // 05 March 2026, 09:07 local
  assert.equal(formatDateDDMMYYYY(sample), '05-03-2026');
  assert.equal(formatDateTimeDDMMYYYY(sample), '05-03-2026 09:07');
  assert.equal(formatDateDDMMYYYY('invalid-date'), '');
});

test('hybrid RSA-OAEP + AES-256-GCM vault encryption supports locked backup, wrong-PIN rejection, recovery, and PIN rotation', async () => {
  const recoveryKey = generateRecoveryKey();
  const bundle = await createVaultKeyBundle('4829', recoveryKey);

  const secretItems = [
    createLinkItem({
      id: 'sec_1',
      title: 'Confidential Bank Portal',
      primaryUrl: 'https://secret.bank.example.com/vault',
      isPrivate: true,
      notes: 'Account #9988'
    })
  ];

  // Encrypt using ONLY publicKeyJwk (simulating auto-backup while Vault is LOCKED)
  const encrypted = await encryptWithPublicKey(secretItems, bundle.publicKeyJwk);
  const serialized = JSON.stringify(encrypted);
  assert.equal(serialized.includes('secret.bank.example.com'), false);
  assert.equal(serialized.includes('Confidential Bank Portal'), false);

  // Wrong PIN must fail decryption
  await assert.rejects(() =>
    decryptWithWrappedKey(encrypted, bundle.wrappedByPin, '0000')
  );

  // Right PIN decrypts and restores items identically
  const unlockedByPin = await decryptWithWrappedKey(encrypted, bundle.wrappedByPin, '4829');
  assert.equal(unlockedByPin.length, 1);
  assert.equal(unlockedByPin[0].primaryUrl, 'https://secret.bank.example.com/vault');
  assert.equal(unlockedByPin[0].notes, 'Account #9988');

  // Recovery key decrypts and allows rotating PIN without losing access to older backups
  const unlockedByRecovery = await decryptWithWrappedKey(
    encrypted,
    bundle.wrappedByRecovery,
    recoveryKey
  );
  assert.equal(unlockedByRecovery[0].id, 'sec_1');

  const nextRecovery = generateRecoveryKey();
  const rotated = await rewrapVaultPrivateKey(
    bundle.wrappedByRecovery,
    recoveryKey,
    '9191',
    nextRecovery
  );
  const decryptedWithNewPin = await decryptWithWrappedKey(
    encrypted,
    rotated.wrappedByPin,
    '9191'
  );
  assert.equal(decryptedWithNewPin[0].title, 'Confidential Bank Portal');
});
