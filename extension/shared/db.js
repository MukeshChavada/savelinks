import {
  DEFAULT_FOLDER_ID,
  DEFAULT_SETTINGS,
  createBackupPayload,
  createFolder,
  createLinkItem,
  findDuplicateLink,
  getStarterFolders,
  validateBackupPayload,
  wouldCreateFolderCycle
} from './schema.js';
import { decryptWithWrappedKey, encryptWithPublicKey } from './vault.js';
import { MSG } from './messaging.js';

const DB_NAME = 'SaveLinksDB';
const DB_VERSION = 1;
const STORE_FOLDERS = 'folders';
const STORE_LINKS = 'links';
const STORE_META = 'meta';
const SETTINGS_KEY = 'appSettings';
const BACKUP_HISTORY_KEY = 'backupHistory';

export const META_LOCAL_DIR_HANDLE = 'localBackupDirHandle';
export const META_PENDING_VAULT = 'pendingEncryptedVault';
export const META_PENDING_GHOST = 'pendingEncryptedGhost';

let dbPromise = null;
let localMutationListener = null;

export function setOnDbMutatedListener(fn) {
  localMutationListener = typeof fn === 'function' ? fn : null;
}

function notifyDbChanged({ triggerBackup = true } = {}) {
  try {
    if (typeof BroadcastChannel === 'function') {
      const ch = new BroadcastChannel('savelinks_db');
      ch.postMessage({ type: MSG.DB_UPDATED, triggerBackup, ts: Date.now() });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: MSG.DB_UPDATED, triggerBackup }).catch(() => {});
    }
  } catch {
    // No active receiver
  }

  if (triggerBackup && localMutationListener) {
    try {
      localMutationListener();
    } catch {
      // ignore
    }
  }
}

export function openDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        const folderStore = db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
        folderStore.createIndex('parentId', 'parentId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_LINKS)) {
        const linkStore = db.createObjectStore(STORE_LINKS, { keyPath: 'id' });
        linkStore.createIndex('folderId', 'folderId', { unique: false });
        linkStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open SaveLinksDB'));
    };
  });

  return dbPromise;
}

function runTx(storeNames, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));

        Promise.resolve(fn(tx))
          .then((res) => {
            result = res;
          })
          .catch((err) => {
            try {
              tx.abort();
            } catch {
              // ignore
            }
            reject(err);
          });
      })
  );
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getMetaValue(key, fallback = null) {
  return runTx([STORE_META], 'readonly', async (tx) => {
    const row = await reqToPromise(tx.objectStore(STORE_META).get(key));
    return row ? row.value : fallback;
  });
}

export async function setMetaValue(key, value) {
  await runTx([STORE_META], 'readwrite', (tx) => {
    tx.objectStore(STORE_META).put({ key, value });
  });
}

export async function deleteMetaValue(key) {
  await runTx([STORE_META], 'readwrite', (tx) => {
    tx.objectStore(STORE_META).delete(key);
  });
}

export async function ensureSeeded() {
  const seeded = await runTx([STORE_META, STORE_FOLDERS], 'readwrite', async (tx) => {
    const metaStore = tx.objectStore(STORE_META);
    const folderStore = tx.objectStore(STORE_FOLDERS);
    const flag = await reqToPromise(metaStore.get('seeded'));
    if (flag?.value) return true;

    const existing = await reqToPromise(folderStore.getAll());
    if (existing.length === 0) {
      for (const folder of getStarterFolders()) {
        folderStore.put(folder);
      }
    }
    metaStore.put({ key: 'seeded', value: true });
    return false;
  });
  return seeded;
}

export async function getAllFolders() {
  await ensureSeeded();
  return runTx([STORE_FOLDERS], 'readonly', (tx) =>
    reqToPromise(tx.objectStore(STORE_FOLDERS).getAll())
  );
}

export async function getAllLinks() {
  await ensureSeeded();
  return runTx([STORE_LINKS], 'readonly', (tx) =>
    reqToPromise(tx.objectStore(STORE_LINKS).getAll())
  );
}

export async function getLibrarySnapshot() {
  await ensureSeeded();
  return runTx([STORE_FOLDERS, STORE_LINKS], 'readonly', async (tx) => {
    const [folders, links] = await Promise.all([
      reqToPromise(tx.objectStore(STORE_FOLDERS).getAll()),
      reqToPromise(tx.objectStore(STORE_LINKS).getAll())
    ]);
    return { folders, links };
  });
}

export async function getLinkById(id) {
  await ensureSeeded();
  return runTx([STORE_LINKS], 'readonly', (tx) =>
    reqToPromise(tx.objectStore(STORE_LINKS).get(id))
  );
}

export async function findExistingDuplicate(
  url,
  { excludeId = null, stripTracking = true, includePrivate = false, includeGhost = false } = {}
) {
  const links = await getAllLinks();
  const scope = links.filter((l) => {
    if (l.isMorePrivate) return Boolean(includeGhost);
    if (l.isPrivate) return Boolean(includePrivate);
    return true;
  });
  return findDuplicateLink(scope, url, { excludeId, stripTracking });
}

export async function saveNewFolder(input) {
  await ensureSeeded();
  const folder = createFolder(input);
  await runTx([STORE_FOLDERS], 'readwrite', (tx) => {
    tx.objectStore(STORE_FOLDERS).put(folder);
  });
  notifyDbChanged();
  return folder;
}

export async function updateFolder(id, patch) {
  await ensureSeeded();
  const updated = await runTx([STORE_FOLDERS], 'readwrite', async (tx) => {
    const store = tx.objectStore(STORE_FOLDERS);
    const all = await reqToPromise(store.getAll());
    const current = all.find((f) => f.id === id);
    if (!current) throw new Error('Folder not found');

    const nextParent =
      patch.parentId !== undefined ? patch.parentId || null : current.parentId;
    if (wouldCreateFolderCycle(all, id, nextParent)) {
      throw new Error('Cannot move a folder inside itself or its subfolder.');
    }

    const next = createFolder({
      ...current,
      ...patch,
      id: current.id,
      parentId: id === DEFAULT_FOLDER_ID ? null : nextParent,
      createdAt: current.createdAt,
      updatedAt: Date.now()
    });
    store.put(next);
    return next;
  });
  notifyDbChanged();
  return updated;
}

export async function deleteFolder(id) {
  if (id === DEFAULT_FOLDER_ID) {
    throw new Error('The Inbox folder cannot be deleted.');
  }
  await ensureSeeded();

  await runTx([STORE_FOLDERS, STORE_LINKS], 'readwrite', async (tx) => {
    const folderStore = tx.objectStore(STORE_FOLDERS);
    const linkStore = tx.objectStore(STORE_LINKS);

    const target = await reqToPromise(folderStore.get(id));
    if (!target) return;

    const fallbackFolderId = target.parentId || DEFAULT_FOLDER_ID;
    const allFolders = await reqToPromise(folderStore.getAll());
    for (const f of allFolders) {
      if (f.parentId === id) {
        folderStore.put({
          ...f,
          parentId: target.parentId || null,
          updatedAt: Date.now()
        });
      }
    }

    const allLinks = await reqToPromise(linkStore.getAll());
    for (const link of allLinks) {
      if (link.folderId === id) {
        linkStore.put({
          ...link,
          folderId: fallbackFolderId,
          updatedAt: Date.now()
        });
      }
    }

    folderStore.delete(id);
  });

  notifyDbChanged();
}

export async function saveNewLink(input) {
  await ensureSeeded();
  const existingLinks = await getAllLinks();
  const folderLinks = existingLinks.filter(
    (l) => l.folderId === (input.folderId || DEFAULT_FOLDER_ID)
  );
  const maxOrder = folderLinks.reduce((m, l) => Math.max(m, l.order || 0), -1);

  const item = createLinkItem({
    ...input,
    order: Number.isFinite(input.order) ? input.order : maxOrder + 1
  });

  await runTx([STORE_LINKS], 'readwrite', (tx) => {
    tx.objectStore(STORE_LINKS).put(item);
  });
  notifyDbChanged();
  return item;
}

export async function updateLink(id, patch, { silentBackup = false } = {}) {
  await ensureSeeded();
  const updated = await runTx([STORE_LINKS], 'readwrite', async (tx) => {
    const store = tx.objectStore(STORE_LINKS);
    const current = await reqToPromise(store.get(id));
    if (!current) throw new Error('Link item not found');

    const next = createLinkItem({
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: Date.now()
    });
    store.put(next);
    return next;
  });
  notifyDbChanged({ triggerBackup: !silentBackup });
  return updated;
}

export async function deleteLink(id) {
  await ensureSeeded();
  await runTx([STORE_LINKS], 'readwrite', (tx) => {
    tx.objectStore(STORE_LINKS).delete(id);
  });
  notifyDbChanged();
}

export async function bulkUpdateLinks(linkIds, patchFnOrObject) {
  await ensureSeeded();
  const idSet = new Set(linkIds);
  if (!idSet.size) return 0;

  let count = 0;
  await runTx([STORE_LINKS], 'readwrite', async (tx) => {
    const store = tx.objectStore(STORE_LINKS);
    const all = await reqToPromise(store.getAll());
    const now = Date.now();
    for (const item of all) {
      if (!idSet.has(item.id)) continue;
      const patch =
        typeof patchFnOrObject === 'function' ? patchFnOrObject(item) : patchFnOrObject;
      store.put({
        ...item,
        ...patch,
        id: item.id,
        updatedAt: now
      });
      count++;
    }
  });
  notifyDbChanged();
  return count;
}

export async function bulkMoveLinks(linkIds, targetFolderId) {
  return bulkUpdateLinks(linkIds, { folderId: targetFolderId || DEFAULT_FOLDER_ID });
}

export async function bulkDeleteLinks(linkIds) {
  await ensureSeeded();
  const idSet = new Set(linkIds);
  if (!idSet.size) return 0;

  await runTx([STORE_LINKS], 'readwrite', (tx) => {
    const store = tx.objectStore(STORE_LINKS);
    for (const id of idSet) {
      store.delete(id);
    }
  });
  notifyDbChanged();
  return idSet.size;
}

/**
 * Builds a complete backup JSON payload.
 * Public links are plain JSON; Private Vault & Ghost Vault items are encrypted
 * via Hybrid RSA-OAEP + AES-256-GCM so they can be backed up even while LOCKED,
 * and automatically restored back into Vault/Ghost when unlocked after reinstall.
 */
export async function buildEncryptedBackupPayload({
  includePlainPrivate = false,
  includePlainGhost = false,
  recordHistory = true,
  historyAction = 'Export JSON'
} = {}) {
  const [{ folders, links }, settings, pendingVault, pendingGhost] = await Promise.all([
    getLibrarySnapshot(),
    getSettings(),
    getMetaValue(META_PENDING_VAULT, null),
    getMetaValue(META_PENDING_GHOST, null)
  ]);

  const payload = createBackupPayload(folders, links, {
    includePrivate: includePlainPrivate,
    includeGhost: includePlainGhost
  });

  if (!includePlainPrivate && settings.vaultEnabled && settings.vaultPinHash) {
    const vaultLinks = links.filter((l) => l.isPrivate && !l.isMorePrivate);
    const auth = {
      pinHash: settings.vaultPinHash,
      pinSalt: settings.vaultPinSalt,
      recoveryHash: settings.vaultRecoveryHash,
      recoverySalt: settings.vaultRecoverySalt,
      publicKeyJwk: settings.vaultPublicKeyJwk,
      wrappedKeyByPin: settings.vaultWrappedKeyByPin,
      wrappedKeyByRecovery: settings.vaultWrappedKeyByRecovery,
      hint: settings.vaultHint || '',
      displayName: settings.vaultDisplayName || 'Private Vault',
      displayIcon: settings.vaultDisplayIcon || '🔒',
      autoLockMinutes: settings.vaultAutoLockMinutes ?? 5
    };

    if (vaultLinks.length > 0 && settings.vaultPublicKeyJwk) {
      payload.encryptedVault = {
        auth,
        payload: await encryptWithPublicKey(vaultLinks, settings.vaultPublicKeyJwk)
      };
    } else if (pendingVault?.payload) {
      payload.encryptedVault = {
        auth: pendingVault.auth || auth,
        payload: pendingVault.payload
      };
    } else {
      payload.encryptedVault = { auth, payload: null };
    }
  }

  if (!includePlainGhost && settings.ghostEnabled && settings.ghostPinHash) {
    const ghostLinks = links.filter((l) => l.isMorePrivate);
    const auth = {
      pinHash: settings.ghostPinHash,
      pinSalt: settings.ghostPinSalt,
      recoveryHash: settings.ghostRecoveryHash,
      recoverySalt: settings.ghostRecoverySalt,
      publicKeyJwk: settings.ghostPublicKeyJwk,
      wrappedKeyByPin: settings.ghostWrappedKeyByPin,
      wrappedKeyByRecovery: settings.ghostWrappedKeyByRecovery,
      contextMenu: Boolean(settings.ghostContextMenu)
    };

    if (ghostLinks.length > 0 && settings.ghostPublicKeyJwk) {
      payload.encryptedGhost = {
        auth,
        payload: await encryptWithPublicKey(ghostLinks, settings.ghostPublicKeyJwk)
      };
    } else if (pendingGhost?.payload) {
      payload.encryptedGhost = {
        auth: pendingGhost.auth || auth,
        payload: pendingGhost.payload
      };
    } else {
      payload.encryptedGhost = { auth, payload: null };
    }
  }

  if (recordHistory) {
    const encryptedCount =
      (payload.encryptedVault?.payload ? 1 : 0) + (payload.encryptedGhost?.payload ? 1 : 0);
    await appendBackupHistory({
      action: historyAction,
      detail: encryptedCount ? 'Public + Encrypted Vaults' : 'Public links',
      folderCount: payload.folders.length,
      linkCount: links.length
    });
  }

  return payload;
}

export async function exportBackupJson({ includePrivate = false, includeGhost = false } = {}) {
  return buildEncryptedBackupPayload({
    includePlainPrivate: includePrivate,
    includePlainGhost: includeGhost,
    recordHistory: true,
    historyAction: 'Export JSON'
  });
}

export async function importBackupJson(
  payload,
  { mode = 'merge', historyAction = null } = {}
) {
  const { folders, links } = validateBackupPayload(payload);
  await ensureSeeded();

  await runTx([STORE_FOLDERS, STORE_LINKS, STORE_META], 'readwrite', async (tx) => {
    const folderStore = tx.objectStore(STORE_FOLDERS);
    const linkStore = tx.objectStore(STORE_LINKS);
    const metaStore = tx.objectStore(STORE_META);

    if (mode === 'replace') {
      folderStore.clear();
      linkStore.clear();
      metaStore.delete(META_PENDING_VAULT);
      metaStore.delete(META_PENDING_GHOST);
    }

    for (const folder of folders) {
      folderStore.put(folder);
    }
    for (const link of links) {
      linkStore.put(link);
    }
    metaStore.put({ key: 'seeded', value: true });

    if (payload.encryptedVault?.payload) {
      metaStore.put({ key: META_PENDING_VAULT, value: payload.encryptedVault });
    }
    if (payload.encryptedGhost?.payload) {
      metaStore.put({ key: META_PENDING_GHOST, value: payload.encryptedGhost });
    }
  });

  const settingsPatch = {};
  if (payload.encryptedVault?.auth?.pinHash) {
    const a = payload.encryptedVault.auth;
    settingsPatch.vaultEnabled = true;
    settingsPatch.vaultPinHash = a.pinHash;
    settingsPatch.vaultPinSalt = a.pinSalt;
    settingsPatch.vaultRecoveryHash = a.recoveryHash || '';
    settingsPatch.vaultRecoverySalt = a.recoverySalt || '';
    settingsPatch.vaultPublicKeyJwk = a.publicKeyJwk || null;
    settingsPatch.vaultWrappedKeyByPin = a.wrappedKeyByPin || null;
    settingsPatch.vaultWrappedKeyByRecovery = a.wrappedKeyByRecovery || null;
    settingsPatch.vaultHint = a.hint || '';
    settingsPatch.vaultDisplayName = a.displayName || 'Private Vault';
    settingsPatch.vaultDisplayIcon = a.displayIcon || '🔒';
    settingsPatch.vaultAutoLockMinutes = a.autoLockMinutes ?? 5;
  }

  if (payload.encryptedGhost?.auth?.pinHash) {
    const g = payload.encryptedGhost.auth;
    settingsPatch.ghostEnabled = true;
    settingsPatch.ghostPinHash = g.pinHash;
    settingsPatch.ghostPinSalt = g.pinSalt;
    settingsPatch.ghostRecoveryHash = g.recoveryHash || '';
    settingsPatch.ghostRecoverySalt = g.recoverySalt || '';
    settingsPatch.ghostPublicKeyJwk = g.publicKeyJwk || null;
    settingsPatch.ghostWrappedKeyByPin = g.wrappedKeyByPin || null;
    settingsPatch.ghostWrappedKeyByRecovery = g.wrappedKeyByRecovery || null;
    settingsPatch.ghostContextMenu = Boolean(g.contextMenu);
  }

  if (Object.keys(settingsPatch).length > 0) {
    await saveSettings(settingsPatch);
  }

  await appendBackupHistory({
    action: historyAction || `Import (${mode})`,
    detail:
      payload.encryptedVault?.payload || payload.encryptedGhost?.payload
        ? 'Public + Encrypted Vaults queued'
        : payload?.app || 'JSON Backup',
    folderCount: folders.length,
    linkCount: links.length
  });

  notifyDbChanged({ triggerBackup: false });
  return {
    folderCount: folders.length,
    linkCount: links.length,
    hasEncryptedVault: Boolean(payload.encryptedVault?.payload),
    hasEncryptedGhost: Boolean(payload.encryptedGhost?.payload)
  };
}

/**
 * Decrypts any pending encrypted Private or Ghost links stored during backup restore,
 * inserting them right back into their folders when the user enters their PIN / Recovery Key.
 */
export async function decryptAndRestorePendingTier(tier, secret, { isRecoveryKey = false } = {}) {
  const metaKey = tier === 'ghost' ? META_PENDING_GHOST : META_PENDING_VAULT;
  const pending = await getMetaValue(metaKey, null);
  if (!pending?.payload) return 0;

  const settings = await getSettings();
  const auth = pending.auth || {};
  const wrappedKey = isRecoveryKey
    ? auth.wrappedKeyByRecovery ||
      (tier === 'ghost' ? settings.ghostWrappedKeyByRecovery : settings.vaultWrappedKeyByRecovery)
    : auth.wrappedKeyByPin ||
      (tier === 'ghost' ? settings.ghostWrappedKeyByPin : settings.vaultWrappedKeyByPin);

  if (!wrappedKey) {
    throw new Error('Encrypted key wrapper is missing for this vault backup.');
  }

  const decryptedList = await decryptWithWrappedKey(pending.payload, wrappedKey, secret);
  if (!Array.isArray(decryptedList)) {
    throw new Error('Decrypted vault backup was invalid.');
  }

  const folders = await getAllFolders();
  const folderIds = new Set(folders.map((f) => f.id));

  let restored = 0;
  await runTx([STORE_LINKS, STORE_META], 'readwrite', (tx) => {
    const linkStore = tx.objectStore(STORE_LINKS);
    const metaStore = tx.objectStore(STORE_META);

    for (const raw of decryptedList) {
      try {
        const item = createLinkItem({
          ...raw,
          folderId: folderIds.has(raw.folderId) ? raw.folderId : DEFAULT_FOLDER_ID,
          isPrivate: true,
          isMorePrivate: tier === 'ghost'
        });
        linkStore.put(item);
        restored++;
      } catch {
        // skip invalid
      }
    }
    metaStore.delete(metaKey);
  });

  notifyDbChanged({ triggerBackup: false });
  return restored;
}

export async function getStoragePref(key, fallback = null) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return fallback;
  const res = await chrome.storage.local.get(key);
  return res[key] !== undefined ? res[key] : fallback;
}

export async function setStoragePref(key, value) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  await chrome.storage.local.set({ [key]: value });
}

export async function getSessionPref(key, fallback = null) {
  if (typeof chrome === 'undefined') return fallback;
  const area = chrome.storage?.session || chrome.storage?.local;
  if (!area) return fallback;
  const res = await area.get(key);
  return res[key] !== undefined ? res[key] : fallback;
}

export async function setSessionPref(key, value) {
  if (typeof chrome === 'undefined') return;
  const area = chrome.storage?.session || chrome.storage?.local;
  if (!area) return;
  await area.set({ [key]: value });
}

export async function getSettings() {
  const saved = await getStoragePref(SETTINGS_KEY, {});
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...(patch || {}) };
  await setStoragePref(SETTINGS_KEY, next);
  return next;
}

export async function getBackupHistory() {
  return getStoragePref(BACKUP_HISTORY_KEY, []);
}

export async function appendBackupHistory(entry) {
  const list = await getBackupHistory();
  const next = [
    {
      id: `bk_${Date.now()}`,
      timestamp: Date.now(),
      ...entry
    },
    ...(Array.isArray(list) ? list : [])
  ].slice(0, 25);
  await setStoragePref(BACKUP_HISTORY_KEY, next);
  return next;
}
