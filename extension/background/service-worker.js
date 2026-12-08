import {
  DEFAULT_FOLDER_ID,
  detectMediaType,
  extractKnownThumbnailUrl,
  filterAndSortLinks,
  getActiveUrlEntry,
  getAllItemUrls,
  getNextMirrorIndex,
  normalizeBackupUrls,
  normalizeUrl,
  shouldAutoVault,
  stepQueueIndex
} from '../shared/schema.js';
import {
  createVaultKeyBundle,
  generateRecoveryKey,
  generateSalt,
  hashSecret,
  isValidPinFormat,
  rewrapVaultPrivateKey,
  verifySecret
} from '../shared/vault.js';
import {
  appendBackupHistory,
  buildEncryptedBackupPayload,
  decryptAndRestorePendingTier,
  deleteLink,
  ensureSeeded,
  findExistingDuplicate,
  getAllFolders,
  getLibrarySnapshot,
  getLinkById,
  getSessionPref,
  getSettings,
  getStoragePref,
  importBackupJson,
  saveNewLink,
  saveSettings,
  setOnDbMutatedListener,
  setSessionPref,
  setStoragePref,
  updateLink
} from '../shared/db.js';
import {
  connectGoogleDrive,
  disconnectGoogleDrive,
  getDriveConnectionState,
  getDriveRedirectUrl,
  restoreBackupFromDrive,
  uploadBackupToDrive
} from '../shared/drive.js';
import { MSG } from '../shared/messaging.js';

const PLAYER_STATE_KEY = 'playerState';
const LAST_FOLDER_KEY = 'lastFolderId';
const VAULT_UNLOCKED_KEY = 'vaultUnlocked';
const GHOST_UNLOCKED_KEY = 'ghostUnlocked';
const VAULT_ACTIVITY_KEY = 'vaultLastActivity';
const VAULT_ALARM_NAME = 'savelinks_vault_autolock';
const BACKUP_ALARM_NAME = 'savelinks_autobackup';
const BACKUP_STATUS_KEY = 'autoBackupStatus';

const DEFAULT_PLAYER_STATE = {
  active: false,
  tabId: null,
  folderId: 'ALL',
  folderName: 'All Links',
  includeSubfolders: true,
  privacyMode: 'public',
  loop: true,
  queueIds: [],
  currentIndex: 0
};

function isRestrictedUrl(url = '') {
  return (
    !url ||
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('opera://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('https://chrome.google.com/webstore') ||
    url.startsWith('https://chromewebstore.google.com')
  );
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function compressBlobToDataUrl(blob, maxWidth = 720, quality = 0.82) {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    let outBlob;
    try {
      outBlob = await canvas.convertToBlob({ type: 'image/webp', quality });
    } catch {
      outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    }
    const buf = await outBlob.arrayBuffer();
    const mime = outBlob.type || 'image/jpeg';
    return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
  } finally {
    bitmap.close();
  }
}

async function fetchAndCompressImageUrl(imageUrl, maxWidth = 720, quality = 0.82) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('data:image/')) {
    const res = await fetch(imageUrl);
    const blob = await res.blob();
    return compressBlobToDataUrl(blob, maxWidth, quality);
  }
  const normalized = normalizeUrl(imageUrl);
  if (!normalized) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(normalized, { signal: controller.signal });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType && !contentType.startsWith('image/')) return null;
    const blob = await res.blob();
    if (!blob.size) return null;
    return await compressBlobToDataUrl(blob, maxWidth, quality);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function captureVisibleTabCompressed(windowId, maxWidth = 720, quality = 0.8) {
  const rawDataUrl = await chrome.tabs.captureVisibleTab(windowId, {
    format: 'jpeg',
    quality: 86
  });
  const res = await fetch(rawDataUrl);
  const blob = await res.blob();
  return compressBlobToDataUrl(blob, maxWidth, quality);
}

async function extractTabMeta(tabId, tabUrl, tabTitle) {
  let meta = {
    url: tabUrl || '',
    title: tabTitle || '',
    description: '',
    imageUrl: '',
    mediaSources: []
  };

  if (tabId && !isRestrictedUrl(tabUrl)) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/page-meta.js']
      });
      if (results?.[0]?.result) {
        meta = { ...meta, ...results[0].result };
      }
    } catch {
      // Restricted page or PDF viewer
    }
  }

  const ytThumb = extractKnownThumbnailUrl(meta.url || tabUrl);
  if (!meta.imageUrl && ytThumb) {
    meta.imageUrl = ytThumb;
  }
  return meta;
}

async function sendToastToTab(tabId, toast) {
  if (!tabId) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || isRestrictedUrl(tab.url)) return;
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/toast.js']
    });
    await chrome.tabs.sendMessage(tabId, { type: MSG.SHOW_TOAST, toast });
  } catch {
    // Ignore on restricted pages
  }
}

function canViewItem(item, vaultStatus) {
  if (!item) return false;
  if (item.isMorePrivate) return Boolean(vaultStatus?.ghostUnlocked);
  if (item.isPrivate) return Boolean(vaultStatus?.unlocked);
  return true;
}

// ─── Background Encrypted Auto-Backup Engine ──────────────────
async function getAutoBackupStatus() {
  const [status, drive] = await Promise.all([
    getStoragePref(BACKUP_STATUS_KEY, {}),
    getDriveConnectionState()
  ]);
  return {
    lastDownloadsAt: status.lastDownloadsAt || null,
    lastDriveAt: status.lastDriveAt || null,
    lastLocalFolderAt: status.lastLocalFolderAt || null,
    lastDriveError: status.lastDriveError || '',
    driveConnected: drive.connected,
    driveEmail: drive.email || '',
    driveRedirectUrl: getDriveRedirectUrl()
  };
}

async function downloadBackupToDownloadsFolder(payload) {
  if (!chrome.downloads?.download) return false;
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const dataUrl = `data:application/json;base64,${arrayBufferToBase64(jsonBytes.buffer)}`;

  const downloadId = await new Promise((resolve, reject) => {
    chrome.downloads.download(
      {
        url: dataUrl,
        filename: 'SaveLinks-Backups/savelinks-latest-backup.json',
        conflictAction: 'overwrite',
        saveAs: false
      },
      (id) => {
        if (chrome.runtime.lastError || !id) {
          reject(new Error(chrome.runtime.lastError?.message || 'Download backup failed'));
          return;
        }
        resolve(id);
      }
    );
  });

  // Erase the automated entry from Chrome's download history list once completed (file stays on disk!)
  setTimeout(() => {
    chrome.downloads.erase({ id: downloadId }).catch(() => {});
  }, 4000);
  return true;
}

async function runBackgroundAutoBackup({
  force = false,
  runDownloads = true,
  runDrive = true
} = {}) {
  const settings = await getSettings();
  const shouldDownloads = runDownloads && (force || settings.autoBackupDownloadsEnabled !== false);
  const shouldDrive =
    runDrive && settings.googleClientId && (force || settings.autoBackupDriveEnabled);

  if (!shouldDownloads && !shouldDrive) return { ok: true, skipped: true };

  const payload = await buildEncryptedBackupPayload({
    includePlainPrivate: false,
    includePlainGhost: false,
    recordHistory: false
  });

  const statusPrev = await getStoragePref(BACKUP_STATUS_KEY, {});
  const nextStatus = { ...statusPrev };

  if (shouldDownloads) {
    try {
      await downloadBackupToDownloadsFolder(payload);
      nextStatus.lastDownloadsAt = Date.now();
      await appendBackupHistory({
        action: force ? 'Manual PC Backup' : 'Auto-Backup (Downloads)',
        detail: 'SaveLinks-Backups/savelinks-latest-backup.json',
        folderCount: payload.folders.length,
        linkCount: payload.links.length
      });
    } catch {
      // ignore download errors silently in background
    }
  }

  if (shouldDrive) {
    try {
      const driveRes = await uploadBackupToDrive(payload, settings.googleClientId, {
        interactive: force
      });
      if (driveRes.ok) {
        nextStatus.lastDriveAt = Date.now();
        nextStatus.lastDriveError = '';
        await appendBackupHistory({
          action: force ? 'Manual Drive Backup' : 'Auto-Backup (Google Drive)',
          detail: driveRes.fileName,
          folderCount: payload.folders.length,
          linkCount: payload.links.length
        });
      } else {
        nextStatus.lastDriveError = driveRes.error || 'Reconnect required';
      }
    } catch (err) {
      nextStatus.lastDriveError = err?.message || 'Google Drive upload failed';
    }
  }

  await setStoragePref(BACKUP_STATUS_KEY, nextStatus);
  return { ok: true, status: await getAutoBackupStatus() };
}

function scheduleAutoBackup() {
  if (!chrome.alarms) return;
  chrome.alarms.create(BACKUP_ALARM_NAME, { when: Date.now() + 15000 });
}

setOnDbMutatedListener(() => {
  scheduleAutoBackup();
});

// ─── 2-Tier Vault & Ghost Management ──────────────────────────
async function getVaultStatus() {
  const settings = await getSettings();
  const vaultEnabled = Boolean(settings.vaultEnabled && settings.vaultPinHash);
  const ghostEnabled = Boolean(settings.ghostEnabled && settings.ghostPinHash);

  let unlocked = vaultEnabled ? Boolean(await getSessionPref(VAULT_UNLOCKED_KEY, false)) : false;
  let ghostUnlocked = ghostEnabled ? Boolean(await getSessionPref(GHOST_UNLOCKED_KEY, false)) : false;

  const lastActivity = Number(await getSessionPref(VAULT_ACTIVITY_KEY, 0));
  const limitMin = Number(settings.vaultAutoLockMinutes ?? 5);

  if ((unlocked || ghostUnlocked) && limitMin > 0 && lastActivity > 0) {
    if (Date.now() - lastActivity > limitMin * 60 * 1000) {
      unlocked = false;
      ghostUnlocked = false;
      await Promise.all([
        setSessionPref(VAULT_UNLOCKED_KEY, false),
        setSessionPref(GHOST_UNLOCKED_KEY, false)
      ]);
    }
  }

  return {
    enabled: vaultEnabled,
    unlocked,
    ghostEnabled,
    ghostUnlocked,
    displayName: settings.vaultDisplayName || 'Private Vault',
    displayIcon: settings.vaultDisplayIcon || '🔒',
    hint: settings.vaultHint || '',
    autoLockMinutes: limitMin
  };
}

async function broadcastVaultStatus() {
  const vaultStatus = await getVaultStatus();
  chrome.runtime
    .sendMessage({ type: MSG.VAULT_STATUS_CHANGED, vaultStatus })
    .catch(() => {});
  return vaultStatus;
}

async function scheduleVaultAutoLockAlarm(minutes) {
  if (!chrome.alarms) return;
  await chrome.alarms.clear(VAULT_ALARM_NAME);
  if (Number(minutes) > 0) {
    chrome.alarms.create(VAULT_ALARM_NAME, { delayInMinutes: Number(minutes) });
  }
}

async function touchVaultActivity() {
  const status = await getVaultStatus();
  if (!status.unlocked && !status.ghostUnlocked) return status;
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(status.autoLockMinutes);
  return status;
}

async function lockVault() {
  await Promise.all([
    setSessionPref(VAULT_UNLOCKED_KEY, false),
    setSessionPref(GHOST_UNLOCKED_KEY, false),
    setSessionPref(VAULT_ACTIVITY_KEY, 0)
  ]);
  if (chrome.alarms) await chrome.alarms.clear(VAULT_ALARM_NAME);

  const enriched = await getEnrichedPlayerState();
  if (
    enriched.active &&
    (enriched.privacyMode === 'vault' ||
      enriched.privacyMode === 'ghost' ||
      enriched.currentItem?.isPrivate ||
      enriched.currentItem?.isMorePrivate)
  ) {
    await stopPlayer();
  }

  const vaultStatus = await broadcastVaultStatus();
  return { ok: true, vaultStatus };
}

async function lockGhost() {
  await setSessionPref(GHOST_UNLOCKED_KEY, false);
  const enriched = await getEnrichedPlayerState();
  if (
    enriched.active &&
    (enriched.privacyMode === 'ghost' || enriched.currentItem?.isMorePrivate)
  ) {
    await stopPlayer();
  }
  const vaultStatus = await broadcastVaultStatus();
  return { ok: true, vaultStatus };
}

async function setupVaultPin({ currentPin = '', newPin, hint = '' } = {}) {
  const settings = await getSettings();
  if (settings.vaultEnabled && settings.vaultPinHash) {
    const validCurrent = await verifySecret(
      currentPin,
      settings.vaultPinHash,
      settings.vaultPinSalt
    );
    if (!validCurrent) {
      return { ok: false, error: 'Current PIN is incorrect.' };
    }
  }

  if (!isValidPinFormat(newPin)) {
    return { ok: false, error: 'PIN must be 4 to 8 digits (0–9).' };
  }

  if (settings.ghostEnabled && settings.ghostPinHash) {
    const sameAsGhost = await verifySecret(newPin, settings.ghostPinHash, settings.ghostPinSalt);
    if (sameAsGhost) {
      return { ok: false, error: 'Vault PIN must be different from your Ghost passcode.' };
    }
  }

  const pinSalt = generateSalt();
  const pinHash = await hashSecret(newPin, pinSalt);
  const recoveryKey = generateRecoveryKey();
  const recoverySalt = generateSalt();
  const recoveryHash = await hashSecret(recoveryKey, recoverySalt);
  const keyBundle = await createVaultKeyBundle(newPin, recoveryKey);

  await saveSettings({
    vaultEnabled: true,
    vaultPinHash: pinHash,
    vaultPinSalt: pinSalt,
    vaultRecoveryHash: recoveryHash,
    vaultRecoverySalt: recoverySalt,
    vaultPublicKeyJwk: keyBundle.publicKeyJwk,
    vaultWrappedKeyByPin: keyBundle.wrappedByPin,
    vaultWrappedKeyByRecovery: keyBundle.wrappedByRecovery,
    vaultHint: String(hint || '').trim().slice(0, 120)
  });

  await setSessionPref(VAULT_UNLOCKED_KEY, true);
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(settings.vaultAutoLockMinutes ?? 5);
  scheduleAutoBackup();
  const vaultStatus = await broadcastVaultStatus();

  return { ok: true, recoveryKey, vaultStatus };
}

async function unlockVault(pin) {
  const settings = await getSettings();
  if (!settings.vaultEnabled || !settings.vaultPinHash) {
    return { ok: false, error: 'Private Vault PIN is not configured yet.' };
  }
  const ok = await verifySecret(pin, settings.vaultPinHash, settings.vaultPinSalt);
  if (!ok) {
    return { ok: false, error: 'Incorrect PIN.' };
  }

  // Upgrade legacy PIN setups seamlessly to hybrid encryption keys
  if (!settings.vaultPublicKeyJwk) {
    const bundle = await createVaultKeyBundle(pin);
    await saveSettings({
      vaultPublicKeyJwk: bundle.publicKeyJwk,
      vaultWrappedKeyByPin: bundle.wrappedByPin
    });
  }

  const restoredCount = await decryptAndRestorePendingTier('vault', pin, {
    isRecoveryKey: false
  }).catch(() => 0);

  await setSessionPref(VAULT_UNLOCKED_KEY, true);
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(settings.vaultAutoLockMinutes ?? 5);
  const vaultStatus = await broadcastVaultStatus();
  return { ok: true, restoredCount, vaultStatus };
}

async function recoverVaultWithKey({ recoveryKey, newPin } = {}) {
  const settings = await getSettings();
  if (!settings.vaultRecoveryHash || !settings.vaultRecoverySalt) {
    return { ok: false, error: 'No recovery key was configured for this vault.' };
  }
  const validKey = await verifySecret(
    recoveryKey,
    settings.vaultRecoveryHash,
    settings.vaultRecoverySalt
  );
  if (!validKey) {
    return { ok: false, error: 'Invalid recovery key.' };
  }
  if (!isValidPinFormat(newPin)) {
    return { ok: false, error: 'New PIN must be 4 to 8 digits (0–9).' };
  }

  // Decrypt any pending backup BEFORE rotating keys
  const restoredCount = await decryptAndRestorePendingTier('vault', recoveryKey, {
    isRecoveryKey: true
  }).catch(() => 0);

  const pinSalt = generateSalt();
  const pinHash = await hashSecret(newPin, pinSalt);
  const nextRecoveryKey = generateRecoveryKey();
  const recoverySalt = generateSalt();
  const recoveryHash = await hashSecret(nextRecoveryKey, recoverySalt);

  let publicKeyJwk = settings.vaultPublicKeyJwk;
  let wrappedKeyByPin = null;
  let wrappedKeyByRecovery = null;

  if (settings.vaultWrappedKeyByRecovery && publicKeyJwk) {
    const rewrapped = await rewrapVaultPrivateKey(
      settings.vaultWrappedKeyByRecovery,
      recoveryKey,
      newPin,
      nextRecoveryKey
    );
    wrappedKeyByPin = rewrapped.wrappedByPin;
    wrappedKeyByRecovery = rewrapped.wrappedByRecovery;
  } else {
    const bundle = await createVaultKeyBundle(newPin, nextRecoveryKey);
    publicKeyJwk = bundle.publicKeyJwk;
    wrappedKeyByPin = bundle.wrappedByPin;
    wrappedKeyByRecovery = bundle.wrappedByRecovery;
  }

  await saveSettings({
    vaultEnabled: true,
    vaultPinHash: pinHash,
    vaultPinSalt: pinSalt,
    vaultRecoveryHash: recoveryHash,
    vaultRecoverySalt: recoverySalt,
    vaultPublicKeyJwk: publicKeyJwk,
    vaultWrappedKeyByPin: wrappedKeyByPin,
    vaultWrappedKeyByRecovery: wrappedKeyByRecovery
  });

  await setSessionPref(VAULT_UNLOCKED_KEY, true);
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(settings.vaultAutoLockMinutes ?? 5);
  scheduleAutoBackup();
  const vaultStatus = await broadcastVaultStatus();

  return { ok: true, recoveryKey: nextRecoveryKey, restoredCount, vaultStatus };
}

async function setupGhostPin({ currentPin = '', newPin, contextMenu = false } = {}) {
  const settings = await getSettings();
  if (settings.ghostEnabled && settings.ghostPinHash) {
    const validCurrent = await verifySecret(
      currentPin,
      settings.ghostPinHash,
      settings.ghostPinSalt
    );
    if (!validCurrent) {
      return { ok: false, error: 'Current Ghost passcode is incorrect.' };
    }
  }

  if (!isValidPinFormat(newPin)) {
    return { ok: false, error: 'Ghost passcode must be 4 to 8 digits (0–9).' };
  }

  if (settings.vaultEnabled && settings.vaultPinHash) {
    const sameAsVault = await verifySecret(newPin, settings.vaultPinHash, settings.vaultPinSalt);
    if (sameAsVault) {
      return { ok: false, error: 'Ghost passcode must be different from your Private Vault PIN.' };
    }
  }

  const pinSalt = generateSalt();
  const pinHash = await hashSecret(newPin, pinSalt);
  const recoveryKey = generateRecoveryKey();
  const recoverySalt = generateSalt();
  const recoveryHash = await hashSecret(recoveryKey, recoverySalt);
  const keyBundle = await createVaultKeyBundle(newPin, recoveryKey);

  await saveSettings({
    ghostEnabled: true,
    ghostPinHash: pinHash,
    ghostPinSalt: pinSalt,
    ghostRecoveryHash: recoveryHash,
    ghostRecoverySalt: recoverySalt,
    ghostPublicKeyJwk: keyBundle.publicKeyJwk,
    ghostWrappedKeyByPin: keyBundle.wrappedByPin,
    ghostWrappedKeyByRecovery: keyBundle.wrappedByRecovery,
    ghostContextMenu: Boolean(contextMenu)
  });

  await setupContextMenus();
  await setSessionPref(GHOST_UNLOCKED_KEY, true);
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(settings.vaultAutoLockMinutes ?? 5);
  scheduleAutoBackup();
  const vaultStatus = await broadcastVaultStatus();

  return { ok: true, recoveryKey, vaultStatus };
}

async function unlockGhost(passcode) {
  const settings = await getSettings();
  if (!settings.ghostEnabled || !settings.ghostPinHash) {
    return { ok: false };
  }
  const ok = await verifySecret(passcode, settings.ghostPinHash, settings.ghostPinSalt);
  if (!ok) {
    return { ok: false };
  }

  if (!settings.ghostPublicKeyJwk) {
    const bundle = await createVaultKeyBundle(passcode);
    await saveSettings({
      ghostPublicKeyJwk: bundle.publicKeyJwk,
      ghostWrappedKeyByPin: bundle.wrappedByPin
    });
  }

  const restoredCount = await decryptAndRestorePendingTier('ghost', passcode, {
    isRecoveryKey: false
  }).catch(() => 0);

  await setSessionPref(GHOST_UNLOCKED_KEY, true);
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(settings.vaultAutoLockMinutes ?? 5);
  const vaultStatus = await broadcastVaultStatus();
  return { ok: true, restoredCount, vaultStatus };
}

async function recoverGhostWithKey({ recoveryKey, newPin } = {}) {
  const settings = await getSettings();
  if (!settings.ghostRecoveryHash || !settings.ghostRecoverySalt) {
    return { ok: false, error: 'No Ghost recovery key configured.' };
  }
  const validKey = await verifySecret(
    recoveryKey,
    settings.ghostRecoveryHash,
    settings.ghostRecoverySalt
  );
  if (!validKey) {
    return { ok: false, error: 'Invalid Ghost recovery key.' };
  }
  if (!isValidPinFormat(newPin)) {
    return { ok: false, error: 'New Ghost passcode must be 4 to 8 digits.' };
  }

  const restoredCount = await decryptAndRestorePendingTier('ghost', recoveryKey, {
    isRecoveryKey: true
  }).catch(() => 0);

  const pinSalt = generateSalt();
  const pinHash = await hashSecret(newPin, pinSalt);
  const nextRecoveryKey = generateRecoveryKey();
  const recoverySalt = generateSalt();
  const recoveryHash = await hashSecret(nextRecoveryKey, recoverySalt);

  let publicKeyJwk = settings.ghostPublicKeyJwk;
  let wrappedKeyByPin = null;
  let wrappedKeyByRecovery = null;

  if (settings.ghostWrappedKeyByRecovery && publicKeyJwk) {
    const rewrapped = await rewrapVaultPrivateKey(
      settings.ghostWrappedKeyByRecovery,
      recoveryKey,
      newPin,
      nextRecoveryKey
    );
    wrappedKeyByPin = rewrapped.wrappedByPin;
    wrappedKeyByRecovery = rewrapped.wrappedByRecovery;
  } else {
    const bundle = await createVaultKeyBundle(newPin, nextRecoveryKey);
    publicKeyJwk = bundle.publicKeyJwk;
    wrappedKeyByPin = bundle.wrappedByPin;
    wrappedKeyByRecovery = bundle.wrappedByRecovery;
  }

  await saveSettings({
    ghostEnabled: true,
    ghostPinHash: pinHash,
    ghostPinSalt: pinSalt,
    ghostRecoveryHash: recoveryHash,
    ghostRecoverySalt: recoverySalt,
    ghostPublicKeyJwk: publicKeyJwk,
    ghostWrappedKeyByPin: wrappedKeyByPin,
    ghostWrappedKeyByRecovery: wrappedKeyByRecovery
  });

  await setSessionPref(GHOST_UNLOCKED_KEY, true);
  await setSessionPref(VAULT_ACTIVITY_KEY, Date.now());
  await scheduleVaultAutoLockAlarm(settings.vaultAutoLockMinutes ?? 5);
  scheduleAutoBackup();
  const vaultStatus = await broadcastVaultStatus();

  return { ok: true, recoveryKey: nextRecoveryKey, restoredCount, vaultStatus };
}

// ─── Link Player Controller ───────────────────────────────────
async function getRawPlayerState() {
  const saved = await getStoragePref(PLAYER_STATE_KEY, DEFAULT_PLAYER_STATE);
  return { ...DEFAULT_PLAYER_STATE, ...saved };
}

async function saveRawPlayerState(state) {
  await setStoragePref(PLAYER_STATE_KEY, state);
  return state;
}

async function getEnrichedPlayerState() {
  const state = await getRawPlayerState();
  if (!state.active || !state.queueIds.length) {
    return {
      ...state,
      active: false,
      currentItem: null,
      activeEntry: null,
      allUrls: [],
      total: 0
    };
  }

  const idx = Math.min(Math.max(0, state.currentIndex), state.queueIds.length - 1);
  const currentId = state.queueIds[idx];
  const currentItem = currentId ? await getLinkById(currentId) : null;

  if (!currentItem) {
    return {
      ...state,
      currentIndex: idx,
      currentItem: null,
      activeEntry: null,
      allUrls: [],
      total: state.queueIds.length
    };
  }

  return {
    ...state,
    currentIndex: idx,
    currentItem,
    activeEntry: getActiveUrlEntry(currentItem),
    allUrls: getAllItemUrls(currentItem),
    total: state.queueIds.length
  };
}

async function injectPlayerBarIfNeeded(tabId) {
  if (!tabId) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || isRestrictedUrl(tab.url)) return;
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/player-bar.js']
    });
  } catch {
    // Restricted page
  }
}

async function broadcastPlayerState() {
  const enriched = await getEnrichedPlayerState();
  if (enriched.tabId) {
    chrome.tabs
      .sendMessage(enriched.tabId, {
        type: MSG.PLAYER_STATE_CHANGED,
        playerState: enriched
      })
      .catch(() => {});
  }
  chrome.runtime
    .sendMessage({
      type: MSG.PLAYER_STATE_CHANGED,
      playerState: enriched
    })
    .catch(() => {});
  return enriched;
}

async function navigatePlayerTab(state, url) {
  let tab = null;
  if (state.tabId) {
    try {
      tab = await chrome.tabs.get(state.tabId);
    } catch {
      tab = null;
    }
  }

  if (tab) {
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    return tab.id;
  }

  const created = await chrome.tabs.create({ url, active: true });
  return created.id;
}

async function startPlayerQueue({
  items,
  folderId = 'ALL',
  folderName = 'Queue',
  includeSubfolders = true,
  privacyMode = 'public',
  startItemId = null,
  loop = true,
  targetTabId = null
}) {
  if (!items.length) {
    return { ok: false, error: 'No playable links found in this view.' };
  }

  let startIndex = 0;
  if (startItemId) {
    const found = items.findIndex((i) => i.id === startItemId);
    if (found >= 0) startIndex = found;
  }

  const prev = await getRawPlayerState();
  const preferredTabId = targetTabId || prev.tabId || null;
  const firstItem = items[startIndex];
  const activeEntry = getActiveUrlEntry(firstItem);

  const nextState = {
    active: true,
    tabId: preferredTabId,
    folderId,
    folderName,
    includeSubfolders,
    privacyMode,
    loop: Boolean(loop),
    queueIds: items.map((i) => i.id),
    currentIndex: startIndex
  };

  const tabId = await navigatePlayerTab(nextState, activeEntry.url);
  nextState.tabId = tabId;
  await saveRawPlayerState(nextState);
  await updateLink(firstItem.id, { lastPlayedAt: Date.now() }, { silentBackup: true }).catch(() => {});
  await injectPlayerBarIfNeeded(tabId);
  const enriched = await broadcastPlayerState();
  return { ok: true, playerState: enriched };
}

async function startPlayer({
  folderId = 'ALL',
  includeSubfolders = true,
  privacyMode = 'public',
  onlyFavorites = false,
  onlyBroken = false,
  startItemId = null,
  loop = true,
  targetTabId = null
} = {}) {
  const vaultStatus = await getVaultStatus();

  if (privacyMode === 'ghost' && !vaultStatus.ghostUnlocked) {
    return { ok: false, error: 'Unlock Ghost Vault first to play these links.' };
  }
  if (privacyMode === 'vault' && !vaultStatus.unlocked) {
    return { ok: false, error: 'Unlock Private Vault first to play private links.' };
  }

  const safePrivacyMode =
    privacyMode === 'ghost'
      ? 'ghost'
      : privacyMode === 'vault'
      ? 'vault'
      : 'public';

  const { folders, links } = await getLibrarySnapshot();
  const items = filterAndSortLinks(links, {
    folderId,
    includeSubfolders,
    folders,
    onlyFavorites,
    onlyBroken,
    privacyMode: safePrivacyMode,
    sortBy: 'custom'
  });

  const folder = folders.find((f) => f.id === folderId);
  const folderName =
    safePrivacyMode === 'ghost'
      ? '👻 Ghost Vault'
      : safePrivacyMode === 'vault'
      ? `${vaultStatus.displayIcon} ${vaultStatus.displayName}`
      : onlyFavorites
      ? '⭐ Favorites'
      : folderId === 'ALL'
      ? 'All Links'
      : folder
      ? `${folder.icon} ${folder.name}`
      : 'Folder';

  return startPlayerQueue({
    items,
    folderId,
    folderName,
    includeSubfolders,
    privacyMode: safePrivacyMode,
    startItemId,
    loop,
    targetTabId
  });
}

async function startPlayerFromIds({ itemIds = [], label = 'Selected Links', loop = true } = {}) {
  const vaultStatus = await getVaultStatus();
  const all = [];
  for (const id of itemIds) {
    const item = await getLinkById(id);
    if (!canViewItem(item, vaultStatus)) continue;
    all.push(item);
  }
  const hasGhost = all.some((i) => i.isMorePrivate);
  const hasPrivate = all.some((i) => i.isPrivate);
  return startPlayerQueue({
    items: all,
    folderId: 'SELECTION',
    folderName: `${label} (${all.length})`,
    privacyMode: hasGhost ? 'ghost' : hasPrivate ? 'vault' : 'public',
    loop
  });
}

async function stepPlayer(delta) {
  const state = await getRawPlayerState();
  if (!state.active || !state.queueIds.length) {
    return { ok: false, error: 'Player is not active.' };
  }

  const vaultStatus = await getVaultStatus();
  let queueIds = [...state.queueIds];
  let idx = state.currentIndex;

  for (let attempts = 0; attempts < queueIds.length; attempts++) {
    const nextIdx = stepQueueIndex(idx, queueIds.length, delta, state.loop);
    if (nextIdx < 0) break;
    const candidate = await getLinkById(queueIds[nextIdx]);
    if (canViewItem(candidate, vaultStatus)) {
      const activeEntry = getActiveUrlEntry(candidate);
      const nextState = { ...state, queueIds, currentIndex: nextIdx };
      const tabId = await navigatePlayerTab(nextState, activeEntry.url);
      nextState.tabId = tabId;
      await saveRawPlayerState(nextState);
      await updateLink(candidate.id, { lastPlayedAt: Date.now() }, { silentBackup: true }).catch(() => {});
      await injectPlayerBarIfNeeded(tabId);
      const enriched = await broadcastPlayerState();
      return { ok: true, playerState: enriched };
    }
    queueIds.splice(nextIdx, 1);
    if (nextIdx <= idx && idx > 0) idx--;
  }

  await saveRawPlayerState({ ...DEFAULT_PLAYER_STATE });
  await broadcastPlayerState();
  return { ok: false, error: 'No playable items left in queue.' };
}

async function jumpPlayer(index) {
  const state = await getRawPlayerState();
  if (!state.active || !state.queueIds.length) {
    return { ok: false, error: 'Player is not active.' };
  }
  const safeIdx = Math.min(Math.max(0, Number(index) || 0), state.queueIds.length - 1);
  const item = await getLinkById(state.queueIds[safeIdx]);
  if (!item) return stepPlayer(1);

  const vaultStatus = await getVaultStatus();
  if (!canViewItem(item, vaultStatus)) {
    return { ok: false, error: 'Vault is locked.' };
  }

  const activeEntry = getActiveUrlEntry(item);
  const nextState = { ...state, currentIndex: safeIdx };
  const tabId = await navigatePlayerTab(nextState, activeEntry.url);
  nextState.tabId = tabId;
  await saveRawPlayerState(nextState);
  await updateLink(item.id, { lastPlayedAt: Date.now() }, { silentBackup: true }).catch(() => {});
  await injectPlayerBarIfNeeded(tabId);
  const enriched = await broadcastPlayerState();
  return { ok: true, playerState: enriched };
}

async function switchPlayerMirror(targetIndex = null) {
  const enriched = await getEnrichedPlayerState();
  if (!enriched.active || !enriched.currentItem) {
    return { ok: false, error: 'No active playing item.' };
  }
  const item = enriched.currentItem;
  const totalUrls = 1 + (item.backupUrls?.length || 0);
  if (totalUrls <= 1) {
    return { ok: false, error: 'No backup mirror links on this item.' };
  }

  const nextMirrorIdx =
    targetIndex !== null && Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < totalUrls
      ? targetIndex
      : getNextMirrorIndex(item);

  const updated = await updateLink(item.id, { activeUrlIndex: nextMirrorIdx });
  const activeEntry = getActiveUrlEntry(updated);
  const tabId = await navigatePlayerTab(enriched, activeEntry.url);
  if (tabId !== enriched.tabId) {
    await saveRawPlayerState({ ...(await getRawPlayerState()), tabId });
  }
  await injectPlayerBarIfNeeded(tabId);
  const nextEnriched = await broadcastPlayerState();
  return { ok: true, playerState: nextEnriched };
}

async function toggleBrokenCurrent() {
  const enriched = await getEnrichedPlayerState();
  if (!enriched.active || !enriched.currentItem) {
    return { ok: false, error: 'No active playing item.' };
  }
  const item = enriched.currentItem;
  const activeIdx = item.activeUrlIndex || 0;

  if (activeIdx === 0) {
    await updateLink(item.id, { isBroken: !item.isBroken });
  } else {
    const backups = (item.backupUrls || []).map((b, i) =>
      i + 1 !== activeIdx ? b : { ...b, status: b.status === 'broken' ? 'ok' : 'broken' }
    );
    await updateLink(item.id, { backupUrls: backups });
  }

  const nextEnriched = await broadcastPlayerState();
  return { ok: true, playerState: nextEnriched };
}

async function addMirrorToCurrent(rawUrl, label = '') {
  const enriched = await getEnrichedPlayerState();
  if (!enriched.active || !enriched.currentItem) {
    return { ok: false, error: 'No active playing item.' };
  }
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) {
    return { ok: false, error: 'Enter a valid http/https URL.' };
  }
  const item = enriched.currentItem;
  const nextBackups = [
    ...(item.backupUrls || []),
    { url: normalized, label: label || `Mirror ${(item.backupUrls?.length || 0) + 1}`, status: 'unknown' }
  ];
  await updateLink(item.id, { backupUrls: nextBackups });
  const nextEnriched = await broadcastPlayerState();
  return { ok: true, playerState: nextEnriched };
}

async function stopPlayer() {
  const prev = await getRawPlayerState();
  const prevTabId = prev.tabId;
  await saveRawPlayerState({ ...DEFAULT_PLAYER_STATE });
  const enriched = await getEnrichedPlayerState();

  if (prevTabId) {
    chrome.tabs
      .sendMessage(prevTabId, {
        type: MSG.PLAYER_STATE_CHANGED,
        playerState: enriched
      })
      .catch(() => {});
  }
  chrome.runtime
    .sendMessage({
      type: MSG.PLAYER_STATE_CHANGED,
      playerState: enriched
    })
    .catch(() => {});
  return { ok: true, playerState: enriched };
}

async function openLibraryPage(folderId = null, { openHelp = false } = {}) {
  const baseUrl = chrome.runtime.getURL('library/library.html');
  const params = new URLSearchParams();
  if (folderId) params.set('folder', folderId);
  if (openHelp) params.set('help', '1');
  const qs = params.toString();
  const targetUrl = qs ? `${baseUrl}?${qs}` : baseUrl;

  const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (tabs.length > 0) {
    const tab = tabs[0];
    await chrome.tabs.update(tab.id, { active: true, url: targetUrl });
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    return tab;
  }
  return chrome.tabs.create({ url: targetUrl, active: true });
}

async function startCropSessionOnActiveTab(draft = null) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || isRestrictedUrl(tab.url)) {
    return {
      ok: false,
      error: 'Cannot crop on browser internal pages. Try on a normal webpage.'
    };
  }

  let screenshotDataUrl;
  try {
    screenshotDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'png'
    });
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to capture this tab.' };
  }

  const [meta, folders, lastFolderId, settings, vaultStatus] = await Promise.all([
    extractTabMeta(tab.id, tab.url, tab.title),
    getAllFolders(),
    getStoragePref(LAST_FOLDER_KEY, DEFAULT_FOLDER_ID),
    getSettings(),
    getVaultStatus()
  ]);

  const mergedDraft = {
    folderId: draft?.folderId || lastFolderId || DEFAULT_FOLDER_ID,
    title: draft?.title || meta.title || tab.title || tab.url,
    primaryUrl: draft?.primaryUrl || meta.url || tab.url,
    backupUrls: draft?.backupUrls || [],
    notes: draft?.notes || '',
    isPrivate: Boolean(draft?.isPrivate),
    isMorePrivate: Boolean(draft?.isMorePrivate),
    mediaType: draft?.mediaType || detectMediaType(draft?.primaryUrl || tab.url)
  };

  const dup = await findExistingDuplicate(mergedDraft.primaryUrl, {
    stripTracking: settings.dedupeStripTracking !== false,
    includePrivate: vaultStatus.unlocked,
    includeGhost: vaultStatus.ghostUnlocked
  });
  const autoVaultMatched = shouldAutoVault(mergedDraft, settings);

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['content/cropper.js']
  });

  await chrome.tabs.sendMessage(tab.id, {
    type: MSG.CROP_OVERLAY_INIT,
    screenshotDataUrl,
    draft: mergedDraft,
    folders,
    vaultEnabled: Boolean(settings.vaultEnabled && settings.vaultPinHash),
    ghostUnlocked: Boolean(vaultStatus.ghostUnlocked),
    autoVaultMatched,
    duplicate: dup,
    defaultAspect: settings.defaultCropAspect || '16:9',
    cropMaxWidth: settings.cropMaxWidth || 720,
    cropQuality: settings.cropQuality || 0.82
  });

  return { ok: true };
}

async function handleSaveLinkRequest(payload) {
  const [settings, vaultStatus] = await Promise.all([getSettings(), getVaultStatus()]);
  if (payload.isMorePrivate && !settings.ghostEnabled) {
    return {
      ok: false,
      error: 'Configure your Ghost Vault passcode in Library Settings first.'
    };
  }

  const stripTracking = settings.dedupeStripTracking !== false;
  const dup = await findExistingDuplicate(payload.primaryUrl, {
    stripTracking,
    includePrivate: vaultStatus.unlocked,
    includeGhost: vaultStatus.ghostUnlocked
  });

  let thumbnailDataUrl = payload.thumbnailDataUrl || null;
  const thumbnailSourceUrl = payload.thumbnailSourceUrl || null;

  if (!thumbnailDataUrl && thumbnailSourceUrl) {
    thumbnailDataUrl = await fetchAndCompressImageUrl(
      thumbnailSourceUrl,
      settings.cropMaxWidth || 720,
      settings.cropQuality || 0.82
    );
  }

  if (!thumbnailDataUrl && payload.fallbackCaptureWindowId) {
    try {
      thumbnailDataUrl = await captureVisibleTabCompressed(
        payload.fallbackCaptureWindowId,
        settings.cropMaxWidth || 720,
        settings.cropQuality || 0.8
      );
    } catch {
      // Proceed without thumbnail
    }
  }

  if (dup && !payload.allowDuplicate) {
    if (payload.updateExistingIfDuplicate) {
      const existing = dup.item;
      const mergedBackups = normalizeBackupUrls(
        [...(existing.backupUrls || []), ...(payload.backupUrls || [])],
        existing.primaryUrl
      );
      const updated = await updateLink(existing.id, {
        thumbnailDataUrl: thumbnailDataUrl || existing.thumbnailDataUrl,
        thumbnailSourceUrl: thumbnailSourceUrl || existing.thumbnailSourceUrl,
        backupUrls: mergedBackups,
        notes: payload.notes ? `${existing.notes ? `${existing.notes}\n` : ''}${payload.notes}` : existing.notes
      });
      return { ok: true, item: updated, updatedExisting: true };
    }

    const folders = await getAllFolders();
    const folder = folders.find((f) => f.id === dup.item.folderId);
    return {
      ok: false,
      duplicate: true,
      existing: dup.item,
      matchedAs: dup.matchedAs,
      existingFolderName: folder ? `${folder.icon} ${folder.name}` : 'Library',
      error: `Already saved in ${folder ? folder.name : 'Library'}.`
    };
  }

  const autoPriv = shouldAutoVault(payload, settings);
  const isMorePrivate = Boolean(payload.isMorePrivate);
  const saved = await saveNewLink({
    ...payload,
    isMorePrivate,
    isPrivate: Boolean(payload.isPrivate || autoPriv || isMorePrivate),
    thumbnailDataUrl,
    thumbnailSourceUrl
  });

  if (saved.folderId && !saved.isMorePrivate) {
    await setStoragePref(LAST_FOLDER_KEY, saved.folderId);
  }

  return { ok: true, item: saved, autoVaulted: autoPriv };
}

async function quickSaveTab(tab, { isPrivate = false, isMorePrivate = false } = {}) {
  if (!tab || isRestrictedUrl(tab.url)) return;
  const lastFolderId = await getStoragePref(LAST_FOLDER_KEY, DEFAULT_FOLDER_ID);
  const meta = await extractTabMeta(tab.id, tab.url, tab.title);
  const res = await handleSaveLinkRequest({
    folderId: lastFolderId,
    title: meta.title || tab.title,
    primaryUrl: meta.url || tab.url,
    isPrivate,
    isMorePrivate,
    thumbnailSourceUrl: meta.imageUrl || null,
    fallbackCaptureWindowId: tab.windowId
  });

  if (res.duplicate) {
    await sendToastToTab(tab.id, {
      variant: 'warn',
      title: 'Already Saved',
      message: `"${res.existing.title}" is already in ${res.existingFolderName}.`
    });
  } else if (res.ok) {
    await sendToastToTab(tab.id, {
      variant: res.item.isMorePrivate || res.item.isPrivate ? 'vault' : 'ok',
      title: res.item.isMorePrivate
        ? 'Saved Securely'
        : res.item.isPrivate
        ? 'Saved to Private Vault'
        : 'Saved to SaveLinks',
      message: res.item.isMorePrivate ? 'Stored in hidden vault.' : res.item.title
    });
  } else if (res.error) {
    await sendToastToTab(tab.id, {
      variant: 'err',
      title: 'Save Failed',
      message: res.error
    });
  }
}

async function setupContextMenus() {
  if (!chrome.contextMenus) return;
  const settings = await getSettings();

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'savelinks-save-page',
      title: 'Save Current Page to SaveLinks',
      contexts: ['page']
    });
    chrome.contextMenus.create({
      id: 'savelinks-crop-save',
      title: 'Crop Image & Save Page to SaveLinks',
      contexts: ['page', 'image']
    });
    chrome.contextMenus.create({
      id: 'savelinks-save-link',
      title: 'Save This Link to SaveLinks',
      contexts: ['link']
    });
    chrome.contextMenus.create({
      id: 'savelinks-save-image',
      title: 'Save Image URL to SaveLinks',
      contexts: ['image']
    });

    if (settings.ghostEnabled && settings.ghostContextMenu) {
      chrome.contextMenus.create({
        id: 'savelinks-save-ghost',
        title: '👻 Save Page to More Private',
        contexts: ['page', 'link']
      });
      chrome.contextMenus.create({
        id: 'savelinks-crop-ghost',
        title: '✂️👻 Crop & Save to More Private',
        contexts: ['page']
      });
    }
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureSeeded();
  await setupContextMenus();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureSeeded();
  await setupContextMenus();
});

chrome.alarms?.onAlarm.addListener(async (alarm) => {
  if (alarm.name === VAULT_ALARM_NAME) {
    await lockVault();
  } else if (alarm.name === BACKUP_ALARM_NAME) {
    await runBackgroundAutoBackup({ force: false });
  }
});

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  const lastFolderId = await getStoragePref(LAST_FOLDER_KEY, DEFAULT_FOLDER_ID);

  if (info.menuItemId === 'savelinks-crop-save') {
    await startCropSessionOnActiveTab();
    return;
  }

  if (info.menuItemId === 'savelinks-crop-ghost') {
    await startCropSessionOnActiveTab({ isPrivate: true, isMorePrivate: true });
    return;
  }

  if (info.menuItemId === 'savelinks-save-ghost' && tab) {
    if (info.linkUrl) {
      const thumb = extractKnownThumbnailUrl(info.linkUrl);
      const res = await handleSaveLinkRequest({
        folderId: lastFolderId,
        title: info.selectionText || info.linkUrl,
        primaryUrl: info.linkUrl,
        isPrivate: true,
        isMorePrivate: true,
        thumbnailSourceUrl: thumb
      });
      await sendToastToTab(
        tab.id,
        res.ok
          ? { variant: 'vault', title: 'Saved Securely', message: 'Stored in hidden vault.' }
          : { variant: 'warn', title: 'Notice', message: res.error || 'Could not save.' }
      );
    } else {
      await quickSaveTab(tab, { isPrivate: true, isMorePrivate: true });
    }
    return;
  }

  if (info.menuItemId === 'savelinks-save-link' && info.linkUrl) {
    const thumb = extractKnownThumbnailUrl(info.linkUrl);
    const res = await handleSaveLinkRequest({
      folderId: lastFolderId,
      title: info.selectionText || info.linkUrl,
      primaryUrl: info.linkUrl,
      thumbnailSourceUrl: thumb
    });
    if (tab?.id) {
      await sendToastToTab(
        tab.id,
        res.duplicate
          ? { variant: 'warn', title: 'Already Saved', message: `Already in ${res.existingFolderName}.` }
          : { variant: res.item?.isPrivate ? 'vault' : 'ok', title: 'Link Saved', message: res.item?.title || info.linkUrl }
      );
    }
    return;
  }

  if (info.menuItemId === 'savelinks-save-image' && info.srcUrl) {
    const res = await handleSaveLinkRequest({
      folderId: lastFolderId,
      title: tab?.title ? `Image from ${tab.title}` : 'Saved Image',
      primaryUrl: info.srcUrl,
      mediaType: 'image',
      thumbnailSourceUrl: info.srcUrl
    });
    if (tab?.id) {
      await sendToastToTab(
        tab.id,
        res.duplicate
          ? { variant: 'warn', title: 'Image Already Saved', message: `Already in ${res.existingFolderName}.` }
          : { variant: 'ok', title: 'Image Link Saved', message: res.item?.title || 'Saved' }
      );
    }
    return;
  }

  if (info.menuItemId === 'savelinks-save-page' && tab) {
    await quickSaveTab(tab);
  }
});

chrome.commands?.onCommand.addListener(async (command) => {
  if (command === 'player-prev') {
    await stepPlayer(-1);
  } else if (command === 'player-next') {
    await stepPlayer(1);
  } else if (command === 'player-next-mirror') {
    await switchPlayerMirror();
  } else if (command === 'quick-crop-save') {
    await startCropSessionOnActiveTab();
  } else if (command === 'quick-save-page') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) await quickSaveTab(tab);
  } else if (command === 'quick-save-ghost') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) await quickSaveTab(tab, { isPrivate: true, isMorePrivate: true });
  } else if (command === 'crop-save-ghost') {
    await startCropSessionOnActiveTab({ isPrivate: true, isMorePrivate: true });
  } else if (command === 'panic-lock-vault') {
    await lockVault();
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await sendToastToTab(tab.id, {
        variant: 'vault',
        title: 'All Vaults Locked',
        message: 'Private items are now hidden.'
      });
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getRawPlayerState();
  if (state.active && state.tabId === tabId) {
    await stopPlayer();
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  const state = await getRawPlayerState();
  if (!state.active || state.tabId !== tabId) return;

  if (changeInfo.status === 'complete' || changeInfo.url) {
    await injectPlayerBarIfNeeded(tabId);
    const enriched = await getEnrichedPlayerState();
    chrome.tabs
      .sendMessage(tabId, {
        type: MSG.PLAYER_STATE_CHANGED,
        playerState: enriched
      })
      .catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case MSG.DB_UPDATED: {
        if (message.triggerBackup !== false) {
          scheduleAutoBackup();
        }
        return { ok: true };
      }

      case MSG.GET_INITIAL_DATA: {
        const [snapshot, lastFolderId, playerState, vaultStatus, settings] = await Promise.all([
          getLibrarySnapshot(),
          getStoragePref(LAST_FOLDER_KEY, DEFAULT_FOLDER_ID),
          getEnrichedPlayerState(),
          getVaultStatus(),
          getSettings()
        ]);
        const visibleLinks = snapshot.links.filter((l) => canViewItem(l, vaultStatus));
        return {
          ok: true,
          folders: snapshot.folders,
          links: visibleLinks,
          lastFolderId,
          playerState,
          vaultStatus,
          settings
        };
      }

      case MSG.CHECK_DUPLICATE: {
        const [settings, vaultStatus] = await Promise.all([getSettings(), getVaultStatus()]);
        const dup = await findExistingDuplicate(message.url, {
          excludeId: message.excludeId || null,
          stripTracking: settings.dedupeStripTracking !== false,
          includePrivate: vaultStatus.unlocked,
          includeGhost: vaultStatus.ghostUnlocked
        });
        if (!dup) return { ok: true, duplicate: false };
        const folders = await getAllFolders();
        const folder = folders.find((f) => f.id === dup.item.folderId);
        return {
          ok: true,
          duplicate: true,
          existing: dup.item,
          matchedAs: dup.matchedAs,
          existingFolderName: folder ? `${folder.icon} ${folder.name}` : 'Library'
        };
      }

      case MSG.EXTRACT_PAGE_META: {
        const tabId = message.tabId || sender.tab?.id;
        const tab = tabId ? await chrome.tabs.get(tabId) : null;
        if (!tab) return { ok: false, error: 'Active tab not found.' };
        const [meta, settings] = await Promise.all([
          extractTabMeta(tab.id, tab.url, tab.title),
          getSettings()
        ]);
        let thumbnailPreview = null;
        if (meta.imageUrl) {
          thumbnailPreview = await fetchAndCompressImageUrl(
            meta.imageUrl,
            settings.cropMaxWidth || 720,
            settings.cropQuality || 0.82
          );
        }
        return { ok: true, meta, thumbnailPreview };
      }

      case MSG.CAPTURE_VISIBLE_TAB: {
        const windowId = message.windowId || sender.tab?.windowId;
        const settings = await getSettings();
        const dataUrl = await captureVisibleTabCompressed(
          windowId,
          settings.cropMaxWidth || 720,
          settings.cropQuality || 0.82
        );
        return { ok: true, dataUrl };
      }

      case MSG.START_CROP_SESSION: {
        return startCropSessionOnActiveTab(message.draft || null);
      }

      case MSG.SAVE_LINK:
      case MSG.CROP_COMPLETE_SAVE: {
        return handleSaveLinkRequest(message.item);
      }

      case MSG.UPDATE_LINK: {
        const updated = await updateLink(message.id, message.patch || {});
        return { ok: true, item: updated };
      }

      case MSG.DELETE_LINK: {
        await deleteLink(message.id);
        return { ok: true };
      }

      case MSG.GET_SETTINGS: {
        const settings = await getSettings();
        return { ok: true, settings };
      }

      case MSG.SAVE_SETTINGS: {
        const settings = await saveSettings(message.patch || {});
        await setupContextMenus();
        const vaultStatus = await broadcastVaultStatus();
        return { ok: true, settings, vaultStatus };
      }

      case MSG.BACKUP_GET_STATUS: {
        return { ok: true, status: await getAutoBackupStatus() };
      }

      case MSG.BACKUP_RUN_NOW: {
        return runBackgroundAutoBackup({
          force: true,
          runDownloads: message.runDownloads !== false,
          runDrive: message.runDrive !== false
        });
      }

      case MSG.DRIVE_CONNECT: {
        const settings = await getSettings();
        const clientId = message.clientId || settings.googleClientId;
        if (message.clientId) {
          await saveSettings({ googleClientId: String(message.clientId).trim() });
        }
        const res = await connectGoogleDrive(clientId);
        if (res.ok) {
          await saveSettings({ autoBackupDriveEnabled: true });
        }
        return { ...res, status: await getAutoBackupStatus() };
      }

      case MSG.DRIVE_DISCONNECT: {
        await disconnectGoogleDrive();
        await saveSettings({ autoBackupDriveEnabled: false });
        return { ok: true, status: await getAutoBackupStatus() };
      }

      case MSG.DRIVE_BACKUP_NOW: {
        return runBackgroundAutoBackup({
          force: true,
          runDownloads: false,
          runDrive: true
        });
      }

      case MSG.DRIVE_RESTORE_NOW: {
        const settings = await getSettings();
        const clientId = message.clientId || settings.googleClientId;
        const driveRes = await restoreBackupFromDrive(clientId);
        if (!driveRes.ok) return driveRes;
        const imported = await importBackupJson(driveRes.payload, {
          mode: message.mode || 'merge',
          historyAction: `Restore from Drive (${message.mode || 'merge'})`
        });
        const vaultStatus = await broadcastVaultStatus();
        return { ok: true, ...imported, vaultStatus };
      }

      case MSG.RESTORE_BACKUP_PAYLOAD: {
        const imported = await importBackupJson(message.payload, {
          mode: message.mode || 'merge',
          historyAction: message.historyAction || null
        });
        const vaultStatus = await broadcastVaultStatus();
        return { ok: true, ...imported, vaultStatus };
      }

      case MSG.VAULT_GET_STATUS: {
        const vaultStatus = await getVaultStatus();
        return { ok: true, vaultStatus };
      }

      case MSG.VAULT_SETUP_PIN: {
        return setupVaultPin(message);
      }

      case MSG.VAULT_UNLOCK: {
        return unlockVault(message.pin);
      }

      case MSG.VAULT_RECOVER_WITH_KEY: {
        return recoverVaultWithKey(message);
      }

      case MSG.VAULT_LOCK: {
        return lockVault();
      }

      case MSG.GHOST_SETUP_PIN: {
        return setupGhostPin(message);
      }

      case MSG.GHOST_UNLOCK: {
        return unlockGhost(message.pin);
      }

      case MSG.GHOST_RECOVER_WITH_KEY: {
        return recoverGhostWithKey(message);
      }

      case MSG.GHOST_LOCK: {
        return lockGhost();
      }

      case MSG.VAULT_TOUCH_ACTIVITY: {
        const vaultStatus = await touchVaultActivity();
        return { ok: true, vaultStatus };
      }

      case MSG.PLAYER_GET_STATE: {
        const playerState = await getEnrichedPlayerState();
        return { ok: true, playerState };
      }

      case MSG.PLAYER_START_FOLDER: {
        return startPlayer(message);
      }

      case MSG.PLAYER_START_ITEMS: {
        return startPlayerFromIds(message);
      }

      case MSG.PLAYER_NEXT: {
        return stepPlayer(1);
      }

      case MSG.PLAYER_PREV: {
        return stepPlayer(-1);
      }

      case MSG.PLAYER_JUMP: {
        return jumpPlayer(message.index);
      }

      case MSG.PLAYER_SWITCH_MIRROR: {
        return switchPlayerMirror(
          message.targetIndex !== undefined ? message.targetIndex : null
        );
      }

      case MSG.PLAYER_TOGGLE_BROKEN: {
        return toggleBrokenCurrent();
      }

      case MSG.PLAYER_TOGGLE_LOOP: {
        const curr = await getRawPlayerState();
        await saveRawPlayerState({ ...curr, loop: !curr.loop });
        const enriched = await broadcastPlayerState();
        return { ok: true, playerState: enriched };
      }

      case MSG.PLAYER_ADD_MIRROR: {
        return addMirrorToCurrent(message.url, message.label);
      }

      case MSG.PLAYER_STOP: {
        return stopPlayer();
      }

      case MSG.OPEN_LIBRARY: {
        await openLibraryPage(message.folderId || null, {
          openHelp: Boolean(message.openHelp)
        });
        return { ok: true };
      }

      default:
        return { ok: false, error: 'Unknown message type' };
    }
  })()
    .then(sendResponse)
    .catch((err) => {
      sendResponse({ ok: false, error: err?.message || String(err) });
    });

  return true;
});
