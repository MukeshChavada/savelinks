/**
 * Core data models, validation, canonical URL deduplication, folder hierarchy,
 * backup-link logic, auto-vault rules, and player queue utilities.
 */

export const SCHEMA_VERSION = 3;
export const DEFAULT_FOLDER_ID = 'folder_inbox';

export const MEDIA_TYPES = [
  'website',
  'video',
  'reel',
  'image',
  'audio',
  'book'
];

export const MEDIA_LABELS = {
  website: 'Website',
  video: 'Video',
  reel: 'Reel / Short',
  image: 'Image',
  audio: 'Audio',
  book: 'Book / Doc'
};

export const DEFAULT_SETTINGS = {
  vaultEnabled: false,
  vaultPinHash: '',
  vaultPinSalt: '',
  vaultRecoveryHash: '',
  vaultRecoverySalt: '',
  vaultPublicKeyJwk: null,
  vaultWrappedKeyByPin: null,
  vaultWrappedKeyByRecovery: null,
  vaultHint: '',
  vaultDisplayName: 'Private Vault',
  vaultDisplayIcon: '🔒',
  vaultAutoLockMinutes: 5,
  ghostEnabled: false,
  ghostPinHash: '',
  ghostPinSalt: '',
  ghostRecoveryHash: '',
  ghostRecoverySalt: '',
  ghostPublicKeyJwk: null,
  ghostWrappedKeyByPin: null,
  ghostWrappedKeyByRecovery: null,
  ghostContextMenu: false,
  autoVaultEnabled: true,
  autoVaultKeywords: ['confidential', 'secret', 'private', 'banking', 'personal'],
  autoVaultDomains: [],
  dedupeStripTracking: true,
  defaultCropAspect: '16:9',
  cropMaxWidth: 720,
  cropQuality: 0.82,
  autoBackupDownloadsEnabled: true,
  autoBackupLocalFolderEnabled: false,
  autoBackupDriveEnabled: false,
  googleClientId: ''
};

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'feature',
  's',
  't_src'
]);

export function generateId(prefix = 'id') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Formats a Date or timestamp strictly as DD-MM-YYYY in local time.
 */
export function formatDateDDMMYYYY(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  return `${dd}-${mm}-${yyyy}`;
}

/**
 * Formats a Date or timestamp as DD-MM-YYYY HH:MM in local time.
 */
export function formatDateTimeDDMMYYYY(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${formatDateDDMMYYYY(d)} ${hh}:${min}`;
}

export function getStarterFolders(now = Date.now()) {
  return [
    {
      id: DEFAULT_FOLDER_ID,
      name: 'Inbox',
      parentId: null,
      icon: '📥',
      color: '#6366f1',
      order: 0,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'folder_videos',
      name: 'Videos & Reels',
      parentId: null,
      icon: '🎬',
      color: '#ec4899',
      order: 1,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'folder_reading',
      name: 'Books & Reading',
      parentId: null,
      icon: '📚',
      color: '#10b981',
      order: 2,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'folder_images',
      name: 'Images & Art',
      parentId: null,
      icon: '🖼️',
      color: '#f59e0b',
      order: 3,
      createdAt: now,
      updatedAt: now
    }
  ];
}

/**
 * Safely normalizes user-entered URLs and rejects unsafe schemes like javascript: or data:.
 */
export function normalizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  let trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return null;
  }

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:', 'file:', 'ftp:'].includes(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractYouTubeId(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      return u.pathname.slice(1).split('/')[0] || null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      if (u.pathname === '/watch') {
        return u.searchParams.get('v');
      }
      const match = u.pathname.match(/^\/(shorts|embed|live)\/([^/?#]+)/);
      if (match) return match[2];
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Produces a canonical comparison key for duplicate URL detection:
 * - Unifies YouTube watch / youtu.be / shorts links to `yt:<id>`
 * - Strips tracking query parameters (utm_*, fbclid, gclid, si, ref, etc.)
 * - Normalizes host casing, www prefix, and trailing slashes
 */
export function getCanonicalUrlKey(rawUrl, { stripTracking = true } = {}) {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) return '';

  const ytId = extractYouTubeId(normalized);
  if (ytId) {
    return `yt:${ytId}`;
  }

  try {
    const u = new URL(normalized);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    let pathname = u.pathname || '/';
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    const params = new URLSearchParams(u.search);
    if (stripTracking) {
      for (const key of Array.from(params.keys())) {
        if (TRACKING_QUERY_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
          params.delete(key);
        }
      }
    }
    params.sort();
    const qs = params.toString();
    return `${u.protocol}//${host}${pathname}${qs ? `?${qs}` : ''}`;
  } catch {
    return normalized.toLowerCase();
  }
}

/**
 * Finds an existing link whose primaryUrl or any backupUrl matches the candidate URL.
 */
export function findDuplicateLink(links, candidateUrl, { excludeId = null, stripTracking = true } = {}) {
  const targetKey = getCanonicalUrlKey(candidateUrl, { stripTracking });
  if (!targetKey) return null;

  for (const item of links) {
    if (excludeId && item.id === excludeId) continue;
    if (getCanonicalUrlKey(item.primaryUrl, { stripTracking }) === targetKey) {
      return { item, matchedAs: 'primary' };
    }
    for (const mirror of item.backupUrls || []) {
      if (getCanonicalUrlKey(mirror.url, { stripTracking }) === targetKey) {
        return { item, matchedAs: 'mirror', mirror };
      }
    }
  }
  return null;
}

export function getDomain(url) {
  try {
    const host = new URL(url).hostname;
    return host.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function extractKnownThumbnailUrl(url) {
  const ytId = extractYouTubeId(url);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }
  return null;
}

export function detectMediaType(url) {
  if (!url) return 'website';
  const lower = url.toLowerCase();

  if (
    /instagram\.com\/reels?\//i.test(lower) ||
    /youtube\.com\/shorts\//i.test(lower) ||
    /tiktok\.com\//i.test(lower) ||
    /facebook\.com\/reel\//i.test(lower) ||
    /snapchat\.com\/spotlight/i.test(lower)
  ) {
    return 'reel';
  }

  if (
    /\.(mp4|webm|mkv|mov|m3u8|mpd)(\?|#|$)/i.test(lower) ||
    /youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|twitch\.tv|rumble\.com/i.test(lower)
  ) {
    return 'video';
  }

  if (
    /\.(mp3|wav|ogg|flac|m4a|aac|opus)(\?|#|$)/i.test(lower) ||
    /spotify\.com|soundcloud\.com|music\.youtube\.com|bandcamp\.com/i.test(lower)
  ) {
    return 'audio';
  }

  if (
    /\.(jpe?g|png|webp|gif|svg|avif|bmp)(\?|#|$)/i.test(lower) ||
    /imgur\.com|unsplash\.com|pexels\.com|deviantart\.com|artstation\.com/i.test(lower)
  ) {
    return 'image';
  }

  if (
    /\.(pdf|epub|mobi|azw3|djvu)(\?|#|$)/i.test(lower) ||
    /archive\.org|gutenberg\.org|books\.google|docs\.google\.com\/document|medium\.com|substack\.com/i.test(lower)
  ) {
    return 'book';
  }

  return 'website';
}

export function shouldAutoVault(itemData, settings) {
  if (!settings?.vaultEnabled || !settings?.autoVaultEnabled) return false;
  if (itemData?.isPrivate) return true;

  const url = itemData?.primaryUrl || itemData?.url || '';
  const host = getDomain(url).toLowerCase();

  const domains = Array.isArray(settings.autoVaultDomains) ? settings.autoVaultDomains : [];
  for (const rawDomain of domains) {
    const clean = String(rawDomain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
    if (clean && (host === clean || host.endsWith(`.${clean}`))) {
      return true;
    }
  }

  const keywords = Array.isArray(settings.autoVaultKeywords) ? settings.autoVaultKeywords : [];
  if (keywords.length > 0) {
    const haystack = [
      url,
      itemData?.title || '',
      itemData?.notes || '',
      ...(itemData?.tags || [])
    ]
      .join(' ')
      .toLowerCase();

    for (const kw of keywords) {
      const cleanKw = String(kw || '').trim().toLowerCase();
      if (cleanKw && haystack.includes(cleanKw)) {
        return true;
      }
    }
  }

  return false;
}

export function normalizeBackupUrls(backupUrls = [], primaryUrl = '') {
  const seen = new Set(primaryUrl ? [primaryUrl] : []);
  const result = [];

  for (let i = 0; i < backupUrls.length; i++) {
    const entry = backupUrls[i];
    const rawUrl = typeof entry === 'string' ? entry : entry?.url;
    const normalized = normalizeUrl(rawUrl);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);

    const status =
      entry && typeof entry === 'object' && ['unknown', 'ok', 'broken'].includes(entry.status)
        ? entry.status
        : 'unknown';

    result.push({
      id: entry?.id || generateId('mir'),
      url: normalized,
      label:
        (typeof entry?.label === 'string' && entry.label.trim()) ||
        `Mirror ${result.length + 1}`,
      status
    });
  }
  return result;
}

export function createFolder({
  id = generateId('folder'),
  name,
  parentId = null,
  icon = '📁',
  color = '#6366f1',
  order = 0,
  createdAt = Date.now(),
  updatedAt = Date.now()
}) {
  const cleanName = String(name || 'Untitled Folder').trim() || 'Untitled Folder';
  return {
    id,
    name: cleanName.slice(0, 60),
    parentId: parentId || null,
    icon: icon || '📁',
    color: color || '#6366f1',
    order: Number.isFinite(order) ? order : 0,
    createdAt,
    updatedAt
  };
}

export function createLinkItem({
  id = generateId('link'),
  folderId = DEFAULT_FOLDER_ID,
  title,
  primaryUrl,
  backupUrls = [],
  activeUrlIndex = 0,
  mediaType,
  thumbnailDataUrl = null,
  thumbnailSourceUrl = null,
  notes = '',
  tags = [],
  isFavorite = false,
  isBroken = false,
  isPrivate = false,
  isMorePrivate = false,
  order = 0,
  createdAt = Date.now(),
  updatedAt = Date.now(),
  lastPlayedAt = null
}) {
  const cleanPrimary = normalizeUrl(primaryUrl);
  if (!cleanPrimary) {
    throw new Error('A valid http/https URL is required.');
  }

  const cleanBackups = normalizeBackupUrls(backupUrls, cleanPrimary);
  const totalUrls = 1 + cleanBackups.length;
  const safeIndex =
    Number.isInteger(activeUrlIndex) && activeUrlIndex >= 0 && activeUrlIndex < totalUrls
      ? activeUrlIndex
      : 0;

  const detectedType = MEDIA_TYPES.includes(mediaType)
    ? mediaType
    : detectMediaType(cleanPrimary);

  const cleanTitle =
    String(title || '').trim() || getDomain(cleanPrimary) || cleanPrimary;

  const cleanTags = Array.isArray(tags)
    ? [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 15)
    : [];

  const finalMorePrivate = Boolean(isMorePrivate);
  const finalPrivate = Boolean(isPrivate || finalMorePrivate);

  return {
    id,
    folderId: folderId || DEFAULT_FOLDER_ID,
    title: cleanTitle.slice(0, 200),
    primaryUrl: cleanPrimary,
    backupUrls: cleanBackups,
    activeUrlIndex: safeIndex,
    mediaType: detectedType,
    thumbnailDataUrl: typeof thumbnailDataUrl === 'string' ? thumbnailDataUrl : null,
    thumbnailSourceUrl: typeof thumbnailSourceUrl === 'string' ? thumbnailSourceUrl : null,
    notes: String(notes || '').slice(0, 2000),
    tags: cleanTags,
    isFavorite: Boolean(isFavorite),
    isBroken: Boolean(isBroken),
    isPrivate: finalPrivate,
    isMorePrivate: finalMorePrivate,
    order: Number.isFinite(order) ? order : 0,
    createdAt,
    updatedAt,
    lastPlayedAt
  };
}

export function getAllItemUrls(item) {
  if (!item) return [];
  const entries = [
    {
      index: 0,
      id: 'primary',
      url: item.primaryUrl,
      label: 'Primary',
      status: item.isBroken ? 'broken' : 'ok',
      isPrimary: true
    }
  ];
  const backups = Array.isArray(item.backupUrls) ? item.backupUrls : [];
  backups.forEach((b, idx) => {
    entries.push({
      index: idx + 1,
      id: b.id,
      url: b.url,
      label: b.label || `Mirror ${idx + 1}`,
      status: b.status || 'unknown',
      isPrimary: false
    });
  });
  return entries;
}

export function getActiveUrlEntry(item) {
  const entries = getAllItemUrls(item);
  if (!entries.length) return null;
  const idx =
    Number.isInteger(item.activeUrlIndex) &&
    item.activeUrlIndex >= 0 &&
    item.activeUrlIndex < entries.length
      ? item.activeUrlIndex
      : 0;
  return entries[idx];
}

export function getNextMirrorIndex(item) {
  const entries = getAllItemUrls(item);
  if (entries.length <= 1) return 0;

  const current = getActiveUrlEntry(item)?.index ?? 0;
  for (let offset = 1; offset < entries.length; offset++) {
    const candidate = (current + offset) % entries.length;
    if (entries[candidate].status !== 'broken') {
      return candidate;
    }
  }
  return (current + 1) % entries.length;
}

export function getDescendantFolderIds(folders, rootFolderId, includeSelf = true) {
  const byParent = new Map();
  for (const f of folders) {
    const key = f.parentId || null;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(f.id);
  }

  const visited = new Set();
  const stack = [rootFolderId];
  const result = [];

  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || visited.has(curr)) continue;
    visited.add(curr);
    if (curr !== rootFolderId || includeSelf) {
      result.push(curr);
    }
    const children = byParent.get(curr) || [];
    for (const childId of children) {
      stack.push(childId);
    }
  }
  return result;
}

export function wouldCreateFolderCycle(folders, folderId, newParentId) {
  if (!newParentId) return false;
  if (folderId === newParentId) return true;
  const descendants = getDescendantFolderIds(folders, folderId, true);
  return descendants.includes(newParentId);
}

export function getFolderBreadcrumb(folders, folderId) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain = [];
  const seen = new Set();
  let curr = byId.get(folderId);
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    chain.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : null;
  }
  return chain;
}

export function buildFolderTree(folders) {
  const sorted = [...folders].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)
  );
  const childrenMap = new Map();
  const idSet = new Set(sorted.map((f) => f.id));

  for (const folder of sorted) {
    const parent = folder.parentId && idSet.has(folder.parentId) ? folder.parentId : null;
    if (!childrenMap.has(parent)) childrenMap.set(parent, []);
    childrenMap.get(parent).push(folder);
  }

  function attach(parentId, depth) {
    const nodes = childrenMap.get(parentId) || [];
    return nodes.map((folder) => ({
      ...folder,
      depth,
      children: attach(folder.id, depth + 1)
    }));
  }

  return attach(null, 0);
}

/**
 * Filters & sorts links with strict 2-tier Vault isolation:
 * - `'public'` (default): excludes both `isPrivate` and `isMorePrivate`.
 * - `'vault'`: ONLY regular private links (`isPrivate && !isMorePrivate`).
 * - `'ghost'`: ONLY 2nd-level More Private links (`isMorePrivate`).
 * - `'all_unlocked'`: all items.
 */
export function filterAndSortLinks(
  links,
  {
    folderId = 'ALL',
    includeSubfolders = true,
    folders = [],
    mediaType = 'ALL',
    search = '',
    onlyFavorites = false,
    onlyBroken = false,
    privacyMode = 'public',
    sortBy = 'custom'
  } = {}
) {
  let allowedFolders = null;
  if (folderId && folderId !== 'ALL') {
    if (includeSubfolders && folders.length) {
      allowedFolders = new Set(getDescendantFolderIds(folders, folderId, true));
    } else {
      allowedFolders = new Set([folderId]);
    }
  }

  const query = String(search || '').trim().toLowerCase();

  const filtered = links.filter((item) => {
    const isGhost = Boolean(item.isMorePrivate);
    const isPriv = Boolean(item.isPrivate || isGhost);
    if (privacyMode === 'public' && isPriv) return false;
    if (privacyMode === 'vault' && (!isPriv || isGhost)) return false;
    if (privacyMode === 'ghost' && !isGhost) return false;

    if (allowedFolders && !allowedFolders.has(item.folderId)) return false;
    if (onlyFavorites && !item.isFavorite) return false;
    if (onlyBroken) {
      const hasBrokenMirror = (item.backupUrls || []).some((b) => b.status === 'broken');
      if (!item.isBroken && !hasBrokenMirror) return false;
    }
    if (mediaType && mediaType !== 'ALL' && item.mediaType !== mediaType) return false;

    if (query) {
      const haystack = [
        item.title,
        item.primaryUrl,
        item.notes,
        ...(item.tags || []),
        ...(item.backupUrls || []).map((b) => `${b.url} ${b.label || ''}`)
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
    if (sortBy === 'newest') return (b.createdAt || 0) - (a.createdAt || 0);
    if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
    const orderDiff = (a.order ?? 0) - (b.order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  return filtered;
}

export function stepQueueIndex(currentIndex, length, delta, loop = true) {
  if (!Number.isInteger(length) || length <= 0) return -1;
  const base = Number.isInteger(currentIndex) && currentIndex >= 0 ? currentIndex : 0;
  if (loop) {
    return (((base + delta) % length) + length) % length;
  }
  const next = base + delta;
  if (next < 0) return 0;
  if (next >= length) return length - 1;
  return next;
}

export function createBackupPayload(
  folders,
  links,
  { includePrivate = false, includeGhost = false } = {}
) {
  const safeLinks = links.filter((l) => {
    if (l.isMorePrivate) return Boolean(includeGhost);
    if (l.isPrivate) return Boolean(includePrivate);
    return true;
  });
  return {
    app: 'SaveLinks',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: formatDateDDMMYYYY(new Date()),
    includesPrivate: Boolean(includePrivate),
    includesGhost: Boolean(includeGhost),
    folders,
    links: safeLinks
  };
}

export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Backup file must be a JSON object.');
  }
  if (!Array.isArray(payload.folders) || !Array.isArray(payload.links)) {
    throw new Error('Backup file is missing "folders" or "links" arrays.');
  }

  const folders = payload.folders
    .filter((f) => f && typeof f === 'object' && f.id && f.name)
    .map((f) => createFolder(f));

  const folderIds = new Set(folders.map((f) => f.id));
  if (!folderIds.has(DEFAULT_FOLDER_ID)) {
    folders.unshift(getStarterFolders()[0]);
    folderIds.add(DEFAULT_FOLDER_ID);
  }

  const links = [];
  for (const raw of payload.links) {
    if (!raw || typeof raw !== 'object') continue;
    try {
      const targetFolderId = folderIds.has(raw.folderId) ? raw.folderId : DEFAULT_FOLDER_ID;
      links.push(createLinkItem({ ...raw, folderId: targetFolderId }));
    } catch {
      // Skip malformed URL items cleanly while preserving valid links
    }
  }

  return { folders, links };
}
