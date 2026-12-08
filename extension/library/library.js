import {
  DEFAULT_FOLDER_ID,
  MEDIA_LABELS,
  buildFolderTree,
  detectMediaType,
  filterAndSortLinks,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  getActiveUrlEntry,
  getDomain,
  getFolderBreadcrumb
} from '../shared/schema.js';
import {
  META_LOCAL_DIR_HANDLE,
  appendBackupHistory,
  buildEncryptedBackupPayload,
  bulkDeleteLinks,
  bulkMoveLinks,
  bulkUpdateLinks,
  deleteFolder,
  deleteLink,
  deleteMetaValue,
  exportBackupJson,
  getBackupHistory,
  getLibrarySnapshot,
  getMetaValue,
  getSettings,
  getStoragePref,
  importBackupJson,
  saveNewFolder,
  saveNewLink,
  setMetaValue,
  setOnDbMutatedListener,
  setStoragePref,
  updateFolder,
  updateLink
} from '../shared/db.js';
import { MSG, sendRuntimeMessage } from '../shared/messaging.js';
import { HELP_SECTIONS } from './help-data.js';

const THEME_KEY = 'libraryTheme';
const VIEW_KEY = 'libraryViewMode';

const MEDIA_ICONS = {
  website: '🌐',
  video: '🎬',
  reel: '📱',
  image: '🖼️',
  audio: '🎵',
  book: '📚'
};

const el = {
  statsLabel: document.getElementById('statsLabel'),
  countAll: document.getElementById('countAll'),
  countFav: document.getElementById('countFav'),
  countBroken: document.getElementById('countBroken'),
  navItems: Array.from(document.querySelectorAll('.nav-item[data-view]')),
  vaultNavBtn: document.getElementById('vaultNavBtn'),
  vaultNavLabel: document.getElementById('vaultNavLabel'),
  vaultStateBadge: document.getElementById('vaultStateBadge'),
  folderTree: document.getElementById('folderTree'),
  newRootFolderBtn: document.getElementById('newRootFolderBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),

  breadcrumbs: document.getElementById('breadcrumbs'),
  searchInput: document.getElementById('searchInput'),
  typeFilter: document.getElementById('typeFilter'),
  sortSelect: document.getElementById('sortSelect'),
  viewBtns: Array.from(document.querySelectorAll('.view-btn')),
  selectModeBtn: document.getElementById('selectModeBtn'),
  lockVaultTopBtn: document.getElementById('lockVaultTopBtn'),
  addLinkBtn: document.getElementById('addLinkBtn'),
  playFolderBtn: document.getElementById('playFolderBtn'),
  helpBtn: document.getElementById('helpBtn'),

  subfoldersBar: document.getElementById('subfoldersBar'),
  reconnectBackupBanner: document.getElementById('reconnectBackupBanner'),
  reconnectBackupText: document.getElementById('reconnectBackupText'),
  reconnectBackupBtn: document.getElementById('reconnectBackupBtn'),
  dismissReconnectBtn: document.getElementById('dismissReconnectBtn'),
  bulkBar: document.getElementById('bulkBar'),
  selectAllCheck: document.getElementById('selectAllCheck'),
  selectedCountBadge: document.getElementById('selectedCountBadge'),
  bulkPlayBtn: document.getElementById('bulkPlayBtn'),
  bulkMoveFolderSelect: document.getElementById('bulkMoveFolderSelect'),
  bulkMoveBtn: document.getElementById('bulkMoveBtn'),
  bulkVaultBtn: document.getElementById('bulkVaultBtn'),
  bulkDeleteBtn: document.getElementById('bulkDeleteBtn'),

  playerBanner: document.getElementById('playerBanner'),
  pbFolder: document.getElementById('pbFolder'),
  pbCount: document.getElementById('pbCount'),
  pbTitle: document.getElementById('pbTitle'),
  pbPrevBtn: document.getElementById('pbPrevBtn'),
  pbNextBtn: document.getElementById('pbNextBtn'),
  pbMirrorBtn: document.getElementById('pbMirrorBtn'),
  pbStopBtn: document.getElementById('pbStopBtn'),

  linksContainer: document.getElementById('linksContainer'),
  emptyState: document.getElementById('emptyState'),
  emptyAddBtn: document.getElementById('emptyAddBtn'),

  // Link Modal
  linkModal: document.getElementById('linkModal'),
  linkModalTitle: document.getElementById('linkModalTitle'),
  linkForm: document.getElementById('linkForm'),
  closeLinkModalBtn: document.getElementById('closeLinkModalBtn'),
  cancelLinkModalBtn: document.getElementById('cancelLinkModalBtn'),
  modalThumbImg: document.getElementById('modalThumbImg'),
  modalThumbEmpty: document.getElementById('modalThumbEmpty'),
  modalThumbFile: document.getElementById('modalThumbFile'),
  modalClearThumbBtn: document.getElementById('modalClearThumbBtn'),
  modalTitle: document.getElementById('modalTitle'),
  modalUrl: document.getElementById('modalUrl'),
  modalFolder: document.getElementById('modalFolder'),
  modalType: document.getElementById('modalType'),
  modalAddMirrorBtn: document.getElementById('modalAddMirrorBtn'),
  modalMirrorsList: document.getElementById('modalMirrorsList'),
  modalTags: document.getElementById('modalTags'),
  modalFav: document.getElementById('modalFav'),
  modalBroken: document.getElementById('modalBroken'),
  modalPrivateWrap: document.getElementById('modalPrivateWrap'),
  modalPrivate: document.getElementById('modalPrivate'),
  modalMorePrivateWrap: document.getElementById('modalMorePrivateWrap'),
  modalMorePrivate: document.getElementById('modalMorePrivate'),
  modalNotes: document.getElementById('modalNotes'),
  linkFormErr: document.getElementById('linkFormErr'),

  // Folder Modal
  folderModal: document.getElementById('folderModal'),
  folderModalTitle: document.getElementById('folderModalTitle'),
  folderForm: document.getElementById('folderForm'),
  closeFolderModalBtn: document.getElementById('closeFolderModalBtn'),
  cancelFolderModalBtn: document.getElementById('cancelFolderModalBtn'),
  folderIconInput: document.getElementById('folderIconInput'),
  folderNameInput: document.getElementById('folderNameInput'),
  folderParentSelect: document.getElementById('folderParentSelect'),
  folderFormErr: document.getElementById('folderFormErr'),

  // Vault PIN Modal
  vaultPinModal: document.getElementById('vaultPinModal'),
  vaultModalHeading: document.getElementById('vaultModalHeading'),
  vaultPinForm: document.getElementById('vaultPinForm'),
  closeVaultModalBtn: document.getElementById('closeVaultModalBtn'),
  cancelVaultModalBtn: document.getElementById('cancelVaultModalBtn'),
  vaultUnlockView: document.getElementById('vaultUnlockView'),
  vaultHintDisplay: document.getElementById('vaultHintDisplay'),
  unlockPinInput: document.getElementById('unlockPinInput'),
  showRecoverBtn: document.getElementById('showRecoverBtn'),
  vaultRecoverView: document.getElementById('vaultRecoverView'),
  recoverKeyInput: document.getElementById('recoverKeyInput'),
  recoverNewPinInput: document.getElementById('recoverNewPinInput'),
  backToPinBtn: document.getElementById('backToPinBtn'),
  vaultModalErr: document.getElementById('vaultModalErr'),
  submitVaultModalBtn: document.getElementById('submitVaultModalBtn'),

  // Settings Modal
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsModalBtn: document.getElementById('closeSettingsModalBtn'),
  sTabs: Array.from(document.querySelectorAll('.s-tab')),
  sPanels: Array.from(document.querySelectorAll('.s-panel')),
  pinSetupForm: document.getElementById('pinSetupForm'),
  currentPinField: document.getElementById('currentPinField'),
  setupCurrentPin: document.getElementById('setupCurrentPin'),
  newPinLabel: document.getElementById('newPinLabel'),
  setupNewPin: document.getElementById('setupNewPin'),
  setupHintInput: document.getElementById('setupHintInput'),
  recoveryKeyBox: document.getElementById('recoveryKeyBox'),
  recoveryKeyText: document.getElementById('recoveryKeyText'),
  stealthNameInput: document.getElementById('stealthNameInput'),
  stealthIconSelect: document.getElementById('stealthIconSelect'),
  autoLockSelect: document.getElementById('autoLockSelect'),
  saveStealthBtn: document.getElementById('saveStealthBtn'),
  vaultSettingsStatus: document.getElementById('vaultSettingsStatus'),

  ghostSetupForm: document.getElementById('ghostSetupForm'),
  ghostCurrentPinField: document.getElementById('ghostCurrentPinField'),
  ghostSetupCurrentPin: document.getElementById('ghostSetupCurrentPin'),
  ghostNewPinLabel: document.getElementById('ghostNewPinLabel'),
  ghostSetupNewPin: document.getElementById('ghostSetupNewPin'),
  ghostContextMenuCheck: document.getElementById('ghostContextMenuCheck'),
  ghostRecoveryKeyBox: document.getElementById('ghostRecoveryKeyBox'),
  ghostRecoveryKeyText: document.getElementById('ghostRecoveryKeyText'),
  ghostRecoverForm: document.getElementById('ghostRecoverForm'),
  ghostRecoverKeyInput: document.getElementById('ghostRecoverKeyInput'),
  ghostRecoverNewPinInput: document.getElementById('ghostRecoverNewPinInput'),
  ghostSettingsStatus: document.getElementById('ghostSettingsStatus'),

  autoVaultEnabledCheck: document.getElementById('autoVaultEnabledCheck'),
  autoVaultKeywordsInput: document.getElementById('autoVaultKeywordsInput'),
  autoVaultDomainsInput: document.getElementById('autoVaultDomainsInput'),
  dedupeStripCheck: document.getElementById('dedupeStripCheck'),
  defaultAspectSelect: document.getElementById('defaultAspectSelect'),
  cropQualitySelect: document.getElementById('cropQualitySelect'),
  saveRulesBtn: document.getElementById('saveRulesBtn'),
  rulesSettingsStatus: document.getElementById('rulesSettingsStatus'),

  localFolderStatus: document.getElementById('localFolderStatus'),
  chooseLocalFolderBtn: document.getElementById('chooseLocalFolderBtn'),
  syncLocalFolderBtn: document.getElementById('syncLocalFolderBtn'),
  restoreLocalFolderBtn: document.getElementById('restoreLocalFolderBtn'),
  clearLocalFolderBtn: document.getElementById('clearLocalFolderBtn'),
  downloadsBackupStatus: document.getElementById('downloadsBackupStatus'),
  backupDownloadsNowBtn: document.getElementById('backupDownloadsNowBtn'),
  autoBackupDownloadsCheck: document.getElementById('autoBackupDownloadsCheck'),
  driveConnStatus: document.getElementById('driveConnStatus'),
  driveDisconnectBtn: document.getElementById('driveDisconnectBtn'),
  driveSetupBox: document.getElementById('driveSetupBox'),
  driveRedirectInput: document.getElementById('driveRedirectInput'),
  copyDriveRedirectBtn: document.getElementById('copyDriveRedirectBtn'),
  googleClientIdInput: document.getElementById('googleClientIdInput'),
  driveConnectBtn: document.getElementById('driveConnectBtn'),
  driveConnectedBox: document.getElementById('driveConnectedBox'),
  autoBackupDriveCheck: document.getElementById('autoBackupDriveCheck'),
  driveBackupNowBtn: document.getElementById('driveBackupNowBtn'),
  driveRestoreNowBtn: document.getElementById('driveRestoreNowBtn'),

  includePrivateExportWrap: document.getElementById('includePrivateExportWrap'),
  includePrivateExportCheck: document.getElementById('includePrivateExportCheck'),
  includeGhostExportWrap: document.getElementById('includeGhostExportWrap'),
  includeGhostExportCheck: document.getElementById('includeGhostExportCheck'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  importModeSelect: document.getElementById('importModeSelect'),
  importJsonFile: document.getElementById('importJsonFile'),
  backupStatus: document.getElementById('backupStatus'),
  backupHistoryList: document.getElementById('backupHistoryList'),

  // Help Modal
  helpModal: document.getElementById('helpModal'),
  closeHelpModalBtn: document.getElementById('closeHelpModalBtn'),
  doneHelpBtn: document.getElementById('doneHelpBtn'),
  helpSearchInput: document.getElementById('helpSearchInput'),
  helpTabsNav: document.getElementById('helpTabsNav'),
  helpContentArea: document.getElementById('helpContentArea')
};

let folders = [];
let allLinks = [];
let appSettings = {};
let vaultStatus = {
  enabled: false,
  unlocked: false,
  ghostEnabled: false,
  ghostUnlocked: false,
  displayName: 'Private Vault',
  displayIcon: '🔒'
};

let activeView = 'ALL'; // 'ALL' | 'FAVORITES' | 'BROKEN' | 'VAULT' | 'GHOST' | 'FOLDER'
let activeFolderId = null;
let viewMode = 'grid'; // 'grid' | 'list' | 'compact'
let selectMode = false;
const selectedIds = new Set();
const collapsedFolders = new Set();

let editingLinkId = null;
let editingThumbDataUrl = null;
let editingFolderId = null;
let recoverMode = false;
let lastEscTime = 0;
let lastActivityTouch = 0;

function compressFileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 720;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.82);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function getPublicLinks() {
  return allLinks.filter((l) => !l.isPrivate && !l.isMorePrivate);
}

function getActivePrivacyMode() {
  if (activeView === 'GHOST' && vaultStatus.ghostUnlocked) return 'ghost';
  if (activeView === 'VAULT' && vaultStatus.unlocked) return 'vault';
  return 'public';
}

function getFilteredItems() {
  return filterAndSortLinks(allLinks, {
    folderId: activeView === 'FOLDER' ? activeFolderId : 'ALL',
    includeSubfolders: true,
    folders,
    mediaType: el.typeFilter.value,
    search: el.searchInput.value,
    onlyFavorites: activeView === 'FAVORITES',
    onlyBroken: activeView === 'BROKEN',
    privacyMode: getActivePrivacyMode(),
    sortBy: el.sortSelect.value
  });
}

function renderVaultUI() {
  const icon = vaultStatus.displayIcon || '🔒';
  const name = vaultStatus.displayName || 'Private Vault';
  el.vaultNavLabel.textContent = `${icon} ${name}`;

  const anyUnlocked = Boolean(vaultStatus.unlocked || vaultStatus.ghostUnlocked);

  if (!vaultStatus.enabled) {
    el.vaultStateBadge.textContent = 'Setup';
    el.vaultNavBtn.classList.remove('unlocked');
  } else if (vaultStatus.unlocked) {
    const privCount = allLinks.filter((l) => l.isPrivate && !l.isMorePrivate).length;
    el.vaultStateBadge.textContent = `Open (${privCount})`;
    el.vaultNavBtn.classList.add('unlocked');
  } else {
    el.vaultStateBadge.textContent = 'Locked';
    el.vaultNavBtn.classList.remove('unlocked');
  }

  el.lockVaultTopBtn.classList.toggle('hidden', !anyUnlocked);
  el.vaultNavBtn.classList.toggle('active', activeView === 'VAULT');
  el.bulkVaultBtn.classList.toggle(
    'hidden',
    !(vaultStatus.enabled && vaultStatus.unlocked) && !vaultStatus.ghostUnlocked
  );
}

function renderStatsAndNav() {
  const pub = getPublicLinks();
  el.statsLabel.textContent = `${pub.length} links • ${folders.length} folders`;
  el.countAll.textContent = String(pub.length);
  el.countFav.textContent = String(pub.filter((l) => l.isFavorite).length);
  el.countBroken.textContent = String(
    pub.filter((l) => l.isBroken || (l.backupUrls || []).some((b) => b.status === 'broken')).length
  );

  for (const btn of el.navItems) {
    btn.classList.toggle('active', activeView === btn.dataset.view);
  }
  renderVaultUI();
}

function renderFolderTree() {
  const tree = buildFolderTree(folders);
  const directCounts = new Map();
  for (const l of getPublicLinks()) {
    directCounts.set(l.folderId, (directCounts.get(l.folderId) || 0) + 1);
  }

  el.folderTree.innerHTML = '';

  function renderNode(node) {
    const row = document.createElement('div');
    row.className = `folder-row ${
      activeView === 'FOLDER' && activeFolderId === node.id ? 'active' : ''
    }`;
    row.style.paddingLeft = `${8 + node.depth * 14}px`;

    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      row.classList.add('drop-target');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      row.classList.remove('drop-target');
      const linkId = e.dataTransfer?.getData('text/savelinks-id');
      if (linkId) {
        await updateLink(linkId, { folderId: node.id });
        await loadData();
      }
    });

    const main = document.createElement('div');
    main.className = 'folder-main';

    const hasChildren = node.children?.length > 0;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'icon-act';
    toggle.textContent = hasChildren ? (collapsedFolders.has(node.id) ? '▸' : '▾') : '·';
    toggle.style.visibility = hasChildren ? 'visible' : 'hidden';
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (collapsedFolders.has(node.id)) collapsedFolders.delete(node.id);
      else collapsedFolders.add(node.id);
      renderFolderTree();
    });

    const icon = document.createElement('span');
    icon.textContent = node.icon || '📁';

    const name = document.createElement('span');
    name.className = 'folder-name';
    name.textContent = node.name;

    main.append(toggle, icon, name);
    main.addEventListener('click', () => {
      activeView = 'FOLDER';
      activeFolderId = node.id;
      selectedIds.clear();
      renderAll();
    });

    const countSpan = document.createElement('span');
    countSpan.className = 'count folder-count';
    countSpan.textContent = String(directCounts.get(node.id) || 0);

    const actions = document.createElement('div');
    actions.className = 'folder-actions';

    const addSub = document.createElement('button');
    addSub.type = 'button';
    addSub.className = 'icon-act';
    addSub.textContent = '+';
    addSub.title = 'Add subfolder';
    addSub.addEventListener('click', (e) => {
      e.stopPropagation();
      openFolderModal({ parentId: node.id });
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-act';
    editBtn.textContent = '✎';
    editBtn.title = 'Rename / move folder';
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openFolderModal({ folder: node });
    });

    actions.append(addSub, editBtn);

    if (node.id !== DEFAULT_FOLDER_ID) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-act';
      delBtn.textContent = '🗑';
      delBtn.title = 'Delete folder';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm(`Delete folder "${node.name}"?\nLinks move safely to its parent or Inbox.`)) {
          return;
        }
        await deleteFolder(node.id);
        if (activeFolderId === node.id) {
          activeView = 'ALL';
          activeFolderId = null;
        }
        await loadData();
      });
      actions.append(delBtn);
    }

    row.append(main, countSpan, actions);
    el.folderTree.appendChild(row);

    if (hasChildren && !collapsedFolders.has(node.id)) {
      for (const child of node.children) {
        renderNode(child);
      }
    }
  }

  for (const root of tree) renderNode(root);
}

function renderSubfoldersBar() {
  if (activeView !== 'FOLDER' || !activeFolderId) {
    el.subfoldersBar.classList.add('hidden');
    return;
  }
  const children = folders.filter((f) => f.parentId === activeFolderId);
  if (!children.length) {
    el.subfoldersBar.classList.add('hidden');
    return;
  }

  el.subfoldersBar.classList.remove('hidden');
  el.subfoldersBar.innerHTML = '';

  for (const child of children) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'sub-chip';
    chip.textContent = `${child.icon || '📁'} ${child.name}`;
    chip.addEventListener('click', () => {
      activeFolderId = child.id;
      renderAll();
    });
    el.subfoldersBar.appendChild(chip);
  }
}

function renderBreadcrumbs() {
  el.breadcrumbs.innerHTML = '';
  const rootBtn = document.createElement('button');
  rootBtn.type = 'button';
  rootBtn.className = 'crumb-btn';
  rootBtn.textContent =
    activeView === 'FAVORITES'
      ? '⭐ Favorites'
      : activeView === 'BROKEN'
      ? '⚠️ Broken / Needs Check'
      : activeView === 'GHOST'
      ? '👻 More Private (Ghost Mode)'
      : activeView === 'VAULT'
      ? `${vaultStatus.displayIcon || '🔒'} ${vaultStatus.displayName || 'Private Vault'}`
      : '🏠 All Links';
  rootBtn.addEventListener('click', () => {
    activeView = 'ALL';
    activeFolderId = null;
    renderAll();
  });
  el.breadcrumbs.appendChild(rootBtn);

  if (activeView === 'FOLDER' && activeFolderId) {
    const chain = getFolderBreadcrumb(folders, activeFolderId);
    for (const f of chain) {
      const sep = document.createElement('span');
      sep.textContent = '›';
      sep.className = 'muted-small';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'crumb-btn';
      btn.textContent = `${f.icon || '📁'} ${f.name}`;
      btn.addEventListener('click', () => {
        activeView = 'FOLDER';
        activeFolderId = f.id;
        renderAll();
      });
      el.breadcrumbs.append(sep, btn);
    }
  }
}

function updateBulkUi(visibleItems) {
  el.selectModeBtn.classList.toggle('active', selectMode);
  el.bulkBar.classList.toggle('hidden', !selectMode);
  el.linksContainer.classList.toggle('select-active', selectMode);

  if (!selectMode) return;

  const visibleIds = new Set(visibleItems.map((i) => i.id));
  for (const id of Array.from(selectedIds)) {
    if (!visibleIds.has(id)) selectedIds.delete(id);
  }

  const count = selectedIds.size;
  el.selectedCountBadge.textContent = `${count} selected`;
  el.selectAllCheck.checked = visibleItems.length > 0 && count === visibleItems.length;

  el.bulkPlayBtn.disabled = count === 0;
  el.bulkMoveBtn.disabled = count === 0;
  el.bulkVaultBtn.disabled = count === 0;
  el.bulkDeleteBtn.disabled = count === 0;
  el.bulkVaultBtn.textContent =
    activeView === 'GHOST'
      ? '🔓 Move out of Ghost'
      : activeView === 'VAULT'
      ? '🔓 Move to Public'
      : '🔒 Move to Vault';
}

function renderLinks() {
  const items = getFilteredItems();

  el.linksContainer.classList.toggle('list-mode', viewMode === 'list');
  el.linksContainer.classList.toggle('compact-mode', viewMode === 'compact');
  for (const b of el.viewBtns) {
    b.classList.toggle('active', b.dataset.mode === viewMode);
  }

  el.linksContainer.innerHTML = '';
  updateBulkUi(items);

  if (!items.length) {
    el.emptyState.classList.remove('hidden');
    return;
  }
  el.emptyState.classList.add('hidden');

  for (const item of items) {
    const activeEntry = getActiveUrlEntry(item);
    const activeUrl = activeEntry?.url || item.primaryUrl;
    const mirrorCount = item.backupUrls?.length || 0;
    const isChecked = selectedIds.has(item.id);

    const card = document.createElement('article');
    card.className = `card ${item.isBroken ? 'broken' : ''} ${isChecked ? 'selected' : ''}`;
    card.draggable = true;
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer?.setData('text/savelinks-id', item.id);
    });

    const selectWrap = document.createElement('div');
    selectWrap.className = 'card-select-wrap';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'card-select-cb';
    cb.checked = isChecked;
    cb.addEventListener('change', () => {
      if (cb.checked) {
        selectedIds.add(item.id);
        selectMode = true;
      } else {
        selectedIds.delete(item.id);
      }
      card.classList.toggle('selected', cb.checked);
      updateBulkUi(items);
    });
    selectWrap.appendChild(cb);

    const cover = document.createElement('div');
    cover.className = 'card-cover';
    cover.title = 'Click to play from this link';
    cover.addEventListener('click', () => playFromItem(item));

    if (item.thumbnailDataUrl) {
      const img = document.createElement('img');
      img.src = item.thumbnailDataUrl;
      img.alt = item.title;
      img.loading = 'lazy';
      cover.appendChild(img);
    } else {
      const fallback = document.createElement('div');
      fallback.className = 'card-cover-fallback';
      const icon = document.createElement('div');
      icon.textContent = MEDIA_ICONS[item.mediaType] || '🌐';
      const lbl = document.createElement('span');
      lbl.textContent = getDomain(activeUrl) || MEDIA_LABELS[item.mediaType] || 'Link';
      fallback.append(icon, lbl);
      cover.appendChild(fallback);
    }

    const badges = document.createElement('div');
    badges.className = 'card-badges';

    const leftBadges = document.createElement('div');
    leftBadges.style.display = 'flex';
    leftBadges.style.gap = '4px';

    const typePill = document.createElement('span');
    typePill.className = 'pill';
    typePill.textContent = `${MEDIA_ICONS[item.mediaType] || '🌐'} ${
      MEDIA_LABELS[item.mediaType] || 'Link'
    }`;
    leftBadges.appendChild(typePill);

    if (mirrorCount > 0) {
      const mPill = document.createElement('span');
      mPill.className = 'pill mirror';
      mPill.textContent = `+${mirrorCount} mirror${mirrorCount > 1 ? 's' : ''}`;
      leftBadges.appendChild(mPill);
    }

    if (item.isBroken) {
      const bPill = document.createElement('span');
      bPill.className = 'pill broken';
      bPill.textContent = 'Broken';
      leftBadges.appendChild(bPill);
    }

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `fav-btn ${item.isFavorite ? 'active' : ''}`;
    favBtn.textContent = item.isFavorite ? '★' : '☆';
    favBtn.title = 'Toggle Favorite';
    favBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await updateLink(item.id, { isFavorite: !item.isFavorite });
      await loadData();
    });

    badges.append(leftBadges, favBtn);
    cover.appendChild(badges);

    const body = document.createElement('div');
    body.className = 'card-body';

    const titleEl = document.createElement('div');
    titleEl.className = 'card-title';
    titleEl.textContent = item.title;
    titleEl.addEventListener('click', () => playFromItem(item));

    const domainEl = document.createElement('div');
    domainEl.className = 'card-domain';
    domainEl.textContent = `${getDomain(activeUrl)} • ${activeEntry?.label || 'Primary'}`;
    domainEl.title = activeUrl;

    body.append(titleEl, domainEl);
    if (item.notes) {
      const notesEl = document.createElement('div');
      notesEl.className = 'card-notes';
      notesEl.textContent = item.notes;
      body.appendChild(notesEl);
    }

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'card-btn play';
    playBtn.textContent = '▶ Play';
    playBtn.addEventListener('click', () => playFromItem(item));

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'card-btn icon';
    openBtn.textContent = '↗';
    openBtn.title = 'Open active link in new tab';
    openBtn.addEventListener('click', () => chrome.tabs.create({ url: activeUrl, active: true }));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'card-btn icon';
    editBtn.textContent = '✎';
    editBtn.title = 'Edit link, mirrors & image';
    editBtn.addEventListener('click', () => openLinkModal(item));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'card-btn icon danger';
    delBtn.textContent = '🗑';
    delBtn.title = 'Delete link';
    delBtn.addEventListener('click', async () => {
      if (!confirm(`Delete "${item.title}"?`)) return;
      await deleteLink(item.id);
      await loadData();
    });

    actions.append(playBtn, openBtn, editBtn, delBtn);
    card.append(selectWrap, cover, body, actions);
    el.linksContainer.appendChild(card);
  }
}

function renderPlayerBanner(playerState) {
  if (!playerState?.active || !playerState.currentItem) {
    el.playerBanner.classList.add('hidden');
    return;
  }
  if (
    (playerState.currentItem.isMorePrivate && !vaultStatus.ghostUnlocked) ||
    (playerState.currentItem.isPrivate && !playerState.currentItem.isMorePrivate && !vaultStatus.unlocked)
  ) {
    el.playerBanner.classList.add('hidden');
    return;
  }

  el.playerBanner.classList.remove('hidden');
  el.pbFolder.textContent = playerState.folderName || 'Queue';
  el.pbCount.textContent = `${playerState.currentIndex + 1} / ${playerState.total}`;
  el.pbTitle.textContent = `${playerState.currentItem.title} (${
    playerState.activeEntry?.label || 'Primary'
  })`;

  const totalMirrors = playerState.allUrls?.length || 1;
  if (totalMirrors > 1) {
    el.pbMirrorBtn.textContent = `↻ ${(playerState.activeEntry?.index || 0) + 1}/${totalMirrors}`;
    el.pbMirrorBtn.classList.remove('hidden');
  } else {
    el.pbMirrorBtn.classList.add('hidden');
  }
}

function renderAll() {
  populateFolderSelect(el.bulkMoveFolderSelect, DEFAULT_FOLDER_ID);
  renderStatsAndNav();
  renderFolderTree();
  renderSubfoldersBar();
  renderBreadcrumbs();
  renderLinks();
}

async function loadData() {
  const [snapshot, vRes, settings] = await Promise.all([
    getLibrarySnapshot(),
    sendRuntimeMessage(MSG.VAULT_GET_STATUS),
    getSettings()
  ]);
  folders = snapshot.folders;
  appSettings = settings;
  vaultStatus = vRes?.vaultStatus || vaultStatus;
  allLinks = snapshot.links.filter((l) => {
    if (l.isMorePrivate) return Boolean(vaultStatus.ghostUnlocked);
    if (l.isPrivate) return Boolean(vaultStatus.unlocked);
    return true;
  });

  if (activeView === 'VAULT' && !vaultStatus.unlocked) {
    activeView = 'ALL';
    activeFolderId = null;
  }
  if (activeView === 'GHOST' && !vaultStatus.ghostUnlocked) {
    activeView = 'ALL';
    activeFolderId = null;
  }
  renderAll();
}

async function playFromItem(item) {
  const res = await sendRuntimeMessage(MSG.PLAYER_START_FOLDER, {
    folderId: activeView === 'FOLDER' && activeFolderId ? activeFolderId : 'ALL',
    includeSubfolders: true,
    privacyMode: getActivePrivacyMode(),
    onlyFavorites: activeView === 'FAVORITES',
    onlyBroken: activeView === 'BROKEN',
    startItemId: item.id
  });
  if (res?.playerState) renderPlayerBanner(res.playerState);
}

// Select / Folder helpers
function populateFolderSelect(selectEl, selectedId, excludeFolderId = null) {
  const tree = buildFolderTree(folders);
  selectEl.innerHTML = '';

  if (selectEl === el.folderParentSelect) {
    const rootOpt = document.createElement('option');
    rootOpt.value = '';
    rootOpt.textContent = 'Top Level (No Parent)';
    selectEl.appendChild(rootOpt);
  }

  function walk(nodes) {
    for (const node of nodes) {
      if (excludeFolderId && node.id === excludeFolderId) continue;
      const opt = document.createElement('option');
      opt.value = node.id;
      const prefix = node.depth > 0 ? `${'  '.repeat(node.depth)}↳ ` : '';
      opt.textContent = `${prefix}${node.icon || '📁'} ${node.name}`;
      if (node.id === selectedId) opt.selected = true;
      selectEl.appendChild(opt);
      if (node.children?.length) walk(node.children);
    }
  }
  walk(tree);
}

function setModalThumbPreview(dataUrl) {
  editingThumbDataUrl = dataUrl || null;
  if (editingThumbDataUrl) {
    el.modalThumbImg.src = editingThumbDataUrl;
    el.modalThumbImg.classList.remove('hidden');
    el.modalThumbEmpty.classList.add('hidden');
  } else {
    el.modalThumbImg.removeAttribute('src');
    el.modalThumbImg.classList.add('hidden');
    el.modalThumbEmpty.classList.remove('hidden');
  }
}

function addModalMirrorRow(entry = { label: '', url: '', status: 'unknown' }) {
  const row = document.createElement('div');
  row.className = 'mirror-edit-row';

  const labelInput = document.createElement('input');
  labelInput.type = 'text';
  labelInput.placeholder = 'Label (e.g. Mirror 1)';
  labelInput.value = entry.label || '';

  const urlInput = document.createElement('input');
  urlInput.type = 'url';
  urlInput.placeholder = 'https://backup-url...';
  urlInput.value = entry.url || '';

  const statusSel = document.createElement('select');
  statusSel.innerHTML = `
    <option value="unknown">Unknown</option>
    <option value="ok">Working</option>
    <option value="broken">Broken</option>
  `;
  statusSel.value = entry.status || 'unknown';

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'card-btn icon danger';
  delBtn.textContent = '✕';
  delBtn.addEventListener('click', () => row.remove());

  row.append(labelInput, urlInput, statusSel, delBtn);
  el.modalMirrorsList.appendChild(row);
}

function openLinkModal(item = null) {
  editingLinkId = item?.id || null;
  el.linkModalTitle.textContent = item ? 'Edit Saved Link' : 'Add New Link';
  el.linkFormErr.textContent = '';

  const defaultFolder =
    item?.folderId ||
    (activeView === 'FOLDER' && activeFolderId ? activeFolderId : DEFAULT_FOLDER_ID);

  populateFolderSelect(el.modalFolder, defaultFolder);
  el.modalTitle.value = item?.title || '';
  el.modalUrl.value = item?.primaryUrl || '';
  el.modalType.value = item?.mediaType || 'website';
  el.modalTags.value = (item?.tags || []).join(', ');
  el.modalFav.checked = Boolean(item?.isFavorite);
  el.modalBroken.checked = Boolean(item?.isBroken);
  el.modalPrivateWrap.classList.toggle('hidden', !vaultStatus.enabled);
  el.modalPrivate.checked = item
    ? Boolean(item.isPrivate && !item.isMorePrivate)
    : activeView === 'VAULT';
  el.modalMorePrivateWrap.classList.toggle('hidden', !vaultStatus.ghostUnlocked);
  el.modalMorePrivate.checked = item ? Boolean(item.isMorePrivate) : activeView === 'GHOST';
  el.modalNotes.value = item?.notes || '';
  setModalThumbPreview(item?.thumbnailDataUrl || null);

  el.modalMirrorsList.innerHTML = '';
  for (const mirror of item?.backupUrls || []) {
    addModalMirrorRow(mirror);
  }

  el.linkModal.classList.remove('hidden');
  el.modalTitle.focus();
}

function closeLinkModal() {
  el.linkModal.classList.add('hidden');
}

function openFolderModal({ folder = null, parentId = null } = {}) {
  editingFolderId = folder?.id || null;
  el.folderModalTitle.textContent = folder ? 'Edit Folder' : 'New Folder';
  el.folderFormErr.textContent = '';
  el.folderIconInput.value = folder?.icon || '📁';
  el.folderNameInput.value = folder?.name || '';

  const selectedParent = folder ? folder.parentId || '' : parentId || '';
  populateFolderSelect(el.folderParentSelect, selectedParent, folder?.id || null);
  el.folderParentSelect.disabled = folder?.id === DEFAULT_FOLDER_ID;

  el.folderModal.classList.remove('hidden');
  el.folderNameInput.focus();
}

function closeFolderModal() {
  el.folderModal.classList.add('hidden');
}

// Vault Modal
function setVaultModalMode(isRecover) {
  recoverMode = isRecover;
  el.vaultModalErr.textContent = '';
  el.vaultUnlockView.classList.toggle('hidden', isRecover);
  el.vaultRecoverView.classList.toggle('hidden', !isRecover);
  el.vaultModalHeading.textContent = isRecover
    ? '🔑 Recover Vault Access'
    : `${vaultStatus.displayIcon || '🔒'} Unlock ${vaultStatus.displayName || 'Private Vault'}`;
  el.submitVaultModalBtn.textContent = isRecover ? 'Reset PIN & Unlock' : 'Unlock Vault';
  if (isRecover) el.recoverKeyInput.focus();
  else el.unlockPinInput.focus();
}

function openVaultModal() {
  el.unlockPinInput.value = '';
  el.recoverKeyInput.value = '';
  el.recoverNewPinInput.value = '';
  if (vaultStatus.hint) {
    el.vaultHintDisplay.textContent = `Hint: ${vaultStatus.hint}`;
    el.vaultHintDisplay.classList.remove('hidden');
  } else {
    el.vaultHintDisplay.classList.add('hidden');
  }
  el.vaultPinModal.classList.remove('hidden');
  setVaultModalMode(false);
}

function closeVaultModal() {
  el.vaultPinModal.classList.add('hidden');
}

// Settings Modal
function switchSettingsTab(tabKey) {
  el.sTabs.forEach((b) => b.classList.toggle('active', b.dataset.stab === tabKey));
  el.sPanels.forEach((p) => p.classList.toggle('hidden', p.id !== `stab-${tabKey}`));
}

async function renderBackupHistory() {
  const list = await getBackupHistory();
  el.backupHistoryList.innerHTML = '';
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'muted-small';
    empty.textContent = 'No backup or restore events recorded yet.';
    el.backupHistoryList.appendChild(empty);
    return;
  }

  for (const row of list) {
    const div = document.createElement('div');
    div.className = 'history-row';
    const left = document.createElement('span');
    left.textContent = `${row.action} (${row.linkCount || 0} links, ${row.folderCount || 0} folders)`;
    const right = document.createElement('span');
    right.className = 'muted-small';
    right.textContent = formatDateTimeDDMMYYYY(row.timestamp);
    div.append(left, right);
    el.backupHistoryList.appendChild(div);
  }
}

let localFolderSyncTimer = null;

async function writeBackupToDirectoryHandle(handle, { requestIfNeeded = false } = {}) {
  if (!handle) return { ok: false, reason: 'no-handle' };
  let perm = await handle.queryPermission({ mode: 'readwrite' });
  if (perm !== 'granted' && requestIfNeeded) {
    perm = await handle.requestPermission({ mode: 'readwrite' });
  }
  if (perm !== 'granted') {
    return { ok: false, reason: 'permission-needed' };
  }

  const payload = await buildEncryptedBackupPayload({
    includePlainPrivate: false,
    includePlainGhost: false,
    recordHistory: false
  });
  const json = JSON.stringify(payload, null, 2);

  const fileHandle = await handle.getFileHandle('savelinks-autobackup.json', { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(json);
  await writable.close();

  await appendBackupHistory({
    action: 'Auto-Backup (Local Folder)',
    detail: `${handle.name}/savelinks-autobackup.json`,
    folderCount: payload.folders.length,
    linkCount: payload.links.length
  });

  return { ok: true, name: handle.name, count: payload.links.length };
}

async function checkLocalFolderReconnectBanner() {
  if (!appSettings.autoBackupLocalFolderEnabled) {
    el.reconnectBackupBanner.classList.add('hidden');
    return;
  }
  const handle = await getMetaValue(META_LOCAL_DIR_HANDLE, null);
  if (!handle) {
    el.reconnectBackupBanner.classList.add('hidden');
    return;
  }
  const perm = await handle.queryPermission({ mode: 'readwrite' }).catch(() => 'denied');
  if (perm === 'prompt') {
    el.reconnectBackupText.textContent = `📂 Reconnect local backup folder "${handle.name}" to resume automatic saves after browser restart.`;
    el.reconnectBackupBanner.classList.remove('hidden');
  } else {
    el.reconnectBackupBanner.classList.add('hidden');
  }
}

function scheduleLocalFolderAutoSync() {
  if (!appSettings.autoBackupLocalFolderEnabled) return;
  clearTimeout(localFolderSyncTimer);
  localFolderSyncTimer = setTimeout(async () => {
    try {
      const handle = await getMetaValue(META_LOCAL_DIR_HANDLE, null);
      if (handle) {
        const res = await writeBackupToDirectoryHandle(handle, { requestIfNeeded: false });
        if (!res.ok && res.reason === 'permission-needed') {
          checkLocalFolderReconnectBanner();
        }
      }
    } catch {
      // ignore background local sync error
    }
  }, 1500);
}

async function refreshBackupSettingsUi() {
  const [dirHandle, statusRes] = await Promise.all([
    getMetaValue(META_LOCAL_DIR_HANDLE, null),
    sendRuntimeMessage(MSG.BACKUP_GET_STATUS)
  ]);

  if (dirHandle) {
    const perm = await dirHandle.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt');
    el.localFolderStatus.textContent =
      perm === 'granted'
        ? `🟢 Connected: "${dirHandle.name}" (auto-saving savelinks-autobackup.json)`
        : `🟡 Selected: "${dirHandle.name}" (click Sync Folder Now to grant permission)`;
    el.syncLocalFolderBtn.classList.remove('hidden');
    el.restoreLocalFolderBtn.classList.remove('hidden');
    el.clearLocalFolderBtn.classList.remove('hidden');
  } else {
    el.localFolderStatus.textContent = 'No custom PC folder selected yet';
    el.syncLocalFolderBtn.classList.add('hidden');
    el.restoreLocalFolderBtn.classList.add('hidden');
    el.clearLocalFolderBtn.classList.add('hidden');
  }

  el.autoBackupDownloadsCheck.checked = appSettings.autoBackupDownloadsEnabled !== false;

  const st = statusRes?.status || {};
  el.downloadsBackupStatus.textContent = st.lastDownloadsAt
    ? `Last saved: ${formatDateTimeDDMMYYYY(st.lastDownloadsAt)}`
    : 'Saves automatically even when Library tab is closed';

  el.driveRedirectInput.value = st.driveRedirectUrl || '';
  el.googleClientIdInput.value = appSettings.googleClientId || '';
  el.autoBackupDriveCheck.checked = Boolean(appSettings.autoBackupDriveEnabled);

  if (st.driveConnected) {
    el.driveConnStatus.textContent = st.lastDriveAt
      ? `🟢 Connected (${st.driveEmail}) • Last backup: ${formatDateTimeDDMMYYYY(st.lastDriveAt)}`
      : `🟢 Connected (${st.driveEmail})`;
    el.driveSetupBox.classList.add('hidden');
    el.driveConnectedBox.classList.remove('hidden');
    el.driveDisconnectBtn.classList.remove('hidden');
  } else {
    el.driveConnStatus.textContent = st.lastDriveError
      ? `⚠️ ${st.lastDriveError}`
      : 'Not connected';
    el.driveSetupBox.classList.remove('hidden');
    el.driveConnectedBox.classList.add('hidden');
    el.driveDisconnectBtn.classList.add('hidden');
  }
}

async function openSettingsModal(defaultTab = 'vault') {
  appSettings = await getSettings();
  el.vaultSettingsStatus.textContent = '';
  el.rulesSettingsStatus.textContent = '';
  el.backupStatus.textContent = '';
  el.recoveryKeyBox.classList.add('hidden');

  el.currentPinField.classList.toggle('hidden', !vaultStatus.enabled);
  el.newPinLabel.textContent = vaultStatus.enabled
    ? 'New Vault PIN (4–8 digits)'
    : 'Set Vault PIN (4–8 digits)';
  el.setupCurrentPin.value = '';
  el.setupNewPin.value = '';
  el.setupHintInput.value = appSettings.vaultHint || '';

  el.stealthNameInput.value = appSettings.vaultDisplayName || 'Private Vault';
  el.stealthIconSelect.value = appSettings.vaultDisplayIcon || '🔒';
  el.autoLockSelect.value = String(appSettings.vaultAutoLockMinutes ?? 5);

  el.ghostSettingsStatus.textContent = '';
  el.ghostRecoveryKeyBox.classList.add('hidden');
  el.ghostCurrentPinField.classList.toggle('hidden', !vaultStatus.ghostEnabled);
  el.ghostNewPinLabel.textContent = vaultStatus.ghostEnabled
    ? 'New Ghost Passcode (4–8 digits)'
    : 'Set Ghost Passcode (4–8 digits, different from Vault PIN)';
  el.ghostSetupCurrentPin.value = '';
  el.ghostSetupNewPin.value = '';
  el.ghostContextMenuCheck.checked = Boolean(appSettings.ghostContextMenu);
  el.ghostRecoverKeyInput.value = '';
  el.ghostRecoverNewPinInput.value = '';

  el.autoVaultEnabledCheck.checked = appSettings.autoVaultEnabled !== false;
  el.autoVaultKeywordsInput.value = (appSettings.autoVaultKeywords || []).join(', ');
  el.autoVaultDomainsInput.value = (appSettings.autoVaultDomains || []).join(', ');
  el.dedupeStripCheck.checked = appSettings.dedupeStripTracking !== false;
  el.defaultAspectSelect.value = appSettings.defaultCropAspect || '16:9';
  el.cropQualitySelect.value = String(appSettings.cropQuality || 0.82);

  el.includePrivateExportWrap.classList.toggle('hidden', !vaultStatus.unlocked);
  el.includePrivateExportCheck.checked = false;
  el.includeGhostExportWrap.classList.toggle('hidden', !vaultStatus.ghostUnlocked);
  el.includeGhostExportCheck.checked = false;

  await Promise.all([refreshBackupSettingsUi(), renderBackupHistory()]);
  switchSettingsTab(defaultTab);
  el.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  el.settingsModal.classList.add('hidden');
}

// Interactive Help Guide Modal
let activeHelpSectionId = HELP_SECTIONS[0]?.id || 'quickstart';

function renderHelpModal() {
  const query = el.helpSearchInput.value.trim().toLowerCase();

  el.helpTabsNav.innerHTML = '';
  for (const sec of HELP_SECTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `help-tab-btn ${!query && activeHelpSectionId === sec.id ? 'active' : ''}`;
    btn.textContent = sec.tabLabel;
    btn.addEventListener('click', () => {
      el.helpSearchInput.value = '';
      activeHelpSectionId = sec.id;
      renderHelpModal();
    });
    el.helpTabsNav.appendChild(btn);
  }

  el.helpContentArea.innerHTML = '';

  if (query) {
    const matchingCards = [];
    const matchingShortcuts = [];

    for (const sec of HELP_SECTIONS) {
      for (const card of sec.cards || []) {
        const text = `${sec.title} ${card.badge} ${card.title} ${card.body}`.toLowerCase();
        if (text.includes(query)) matchingCards.push(card);
      }
      if (sec.hiddenNote) {
        const text = `${sec.hiddenNote.summary} ${sec.hiddenNote.body}`.toLowerCase();
        if (text.includes(query)) {
          matchingCards.push({
            badge: '👻 Hidden Vault',
            title: sec.hiddenNote.summary,
            body: sec.hiddenNote.body
          });
        }
      }
      for (const sc of sec.shortcuts || []) {
        const text = `${sc.keys} ${sc.action}`.toLowerCase();
        if (text.includes(query)) matchingShortcuts.push(sc);
      }
    }

    const head = document.createElement('div');
    head.className = 'help-section-head';
    const h3 = document.createElement('h3');
    h3.textContent = `Search Results (${matchingCards.length + matchingShortcuts.length})`;
    head.appendChild(h3);
    el.helpContentArea.appendChild(head);

    if (!matchingCards.length && !matchingShortcuts.length) {
      const empty = document.createElement('p');
      empty.className = 'muted-small';
      empty.textContent = `No help topics matched "${el.helpSearchInput.value}". Try searching "crop", "mirror", "backup", or "vault".`;
      el.helpContentArea.appendChild(empty);
      return;
    }

    if (matchingCards.length) {
      el.helpContentArea.appendChild(buildHelpCardsGrid(matchingCards));
    }
    if (matchingShortcuts.length) {
      el.helpContentArea.appendChild(buildShortcutsList(matchingShortcuts));
    }
    return;
  }

  const section = HELP_SECTIONS.find((s) => s.id === activeHelpSectionId) || HELP_SECTIONS[0];
  if (!section) return;

  const head = document.createElement('div');
  head.className = 'help-section-head';
  const h3 = document.createElement('h3');
  h3.textContent = section.title;
  const intro = document.createElement('p');
  intro.className = 'muted-small';
  intro.textContent = section.intro;
  head.append(h3, intro);
  el.helpContentArea.appendChild(head);

  if (section.cards?.length) {
    el.helpContentArea.appendChild(buildHelpCardsGrid(section.cards));
  }
  if (section.shortcuts?.length) {
    el.helpContentArea.appendChild(buildShortcutsList(section.shortcuts));
  }
  if (section.hiddenNote) {
    const details = document.createElement('details');
    details.className = 'ghost-details';
    const sum = document.createElement('summary');
    sum.textContent = section.hiddenNote.summary;
    const p = document.createElement('p');
    p.className = 'muted-small';
    p.style.marginTop = '8px';
    p.textContent = section.hiddenNote.body;
    details.append(sum, p);
    el.helpContentArea.appendChild(details);
  }
}

function buildHelpCardsGrid(cards) {
  const grid = document.createElement('div');
  grid.className = 'help-cards-grid';
  for (const card of cards) {
    const item = document.createElement('div');
    item.className = 'help-card';
    const badge = document.createElement('span');
    badge.className = 'help-badge';
    badge.textContent = card.badge;
    const h4 = document.createElement('h4');
    h4.textContent = card.title;
    const p = document.createElement('p');
    p.textContent = card.body;
    item.append(badge, h4, p);
    grid.appendChild(item);
  }
  return grid;
}

function buildShortcutsList(shortcuts) {
  const wrap = document.createElement('div');
  wrap.className = 'help-shortcuts-table';
  for (const sc of shortcuts) {
    const row = document.createElement('div');
    row.className = 'shortcut-row';
    const desc = document.createElement('span');
    desc.textContent = sc.action;
    const kbd = document.createElement('kbd');
    kbd.textContent = sc.keys;
    row.append(desc, kbd);
    wrap.appendChild(row);
  }
  return wrap;
}

function openHelpModal(sectionId = 'quickstart') {
  activeHelpSectionId = sectionId;
  el.helpSearchInput.value = '';
  renderHelpModal();
  el.helpModal.classList.remove('hidden');
  el.helpSearchInput.focus();
}

function closeHelpModal() {
  el.helpModal.classList.add('hidden');
}

// Event Listeners
for (const btn of el.navItems) {
  btn.addEventListener('click', () => {
    activeView = btn.dataset.view;
    activeFolderId = null;
    selectedIds.clear();
    renderAll();
  });
}

el.vaultNavBtn.addEventListener('click', () => {
  if (!vaultStatus.enabled) {
    openSettingsModal('vault');
    return;
  }
  if (!vaultStatus.unlocked) {
    openVaultModal();
    return;
  }
  activeView = 'VAULT';
  activeFolderId = null;
  selectedIds.clear();
  renderAll();
});

el.lockVaultTopBtn.addEventListener('click', async () => {
  await sendRuntimeMessage(MSG.VAULT_LOCK);
  await loadData();
});

el.reconnectBackupBtn.addEventListener('click', async () => {
  const handle = await getMetaValue(META_LOCAL_DIR_HANDLE, null);
  if (!handle) return;
  const res = await writeBackupToDirectoryHandle(handle, { requestIfNeeded: true });
  if (res.ok) {
    el.reconnectBackupBanner.classList.add('hidden');
  }
});

el.dismissReconnectBtn.addEventListener('click', () => {
  el.reconnectBackupBanner.classList.add('hidden');
});

el.searchInput.addEventListener('input', renderLinks);
el.searchInput.addEventListener('keydown', async (e) => {
  if (e.key !== 'Enter') return;
  const candidate = el.searchInput.value.trim();
  if (!vaultStatus.ghostEnabled || !/^\d{4,8}$/.test(candidate)) return;

  const res = await sendRuntimeMessage(MSG.GHOST_UNLOCK, { pin: candidate });
  if (res?.ok) {
    e.preventDefault();
    el.searchInput.value = '';
    activeView = 'GHOST';
    activeFolderId = null;
    selectedIds.clear();
    await loadData();
  }
});
el.typeFilter.addEventListener('change', renderLinks);
el.sortSelect.addEventListener('change', renderLinks);

for (const btn of el.viewBtns) {
  btn.addEventListener('click', async () => {
    viewMode = btn.dataset.mode;
    await setStoragePref(VIEW_KEY, viewMode);
    renderLinks();
  });
}

el.selectModeBtn.addEventListener('click', () => {
  selectMode = !selectMode;
  if (!selectMode) selectedIds.clear();
  renderLinks();
});

el.selectAllCheck.addEventListener('change', () => {
  const items = getFilteredItems();
  if (el.selectAllCheck.checked) {
    items.forEach((i) => selectedIds.add(i.id));
  } else {
    selectedIds.clear();
  }
  renderLinks();
});

el.bulkPlayBtn.addEventListener('click', async () => {
  const ids = Array.from(selectedIds);
  if (!ids.length) return;
  const res = await sendRuntimeMessage(MSG.PLAYER_START_ITEMS, {
    itemIds: ids,
    label: 'Selected'
  });
  if (res?.playerState) renderPlayerBanner(res.playerState);
});

el.bulkMoveBtn.addEventListener('click', async () => {
  const ids = Array.from(selectedIds);
  if (!ids.length) return;
  await bulkMoveLinks(ids, el.bulkMoveFolderSelect.value);
  selectedIds.clear();
  await loadData();
});

el.bulkVaultBtn.addEventListener('click', async () => {
  const ids = Array.from(selectedIds);
  if (!ids.length) return;
  if (activeView === 'GHOST') {
    await bulkUpdateLinks(ids, { isMorePrivate: false, isPrivate: false });
  } else {
    const makePrivate = activeView !== 'VAULT';
    await bulkUpdateLinks(ids, { isPrivate: makePrivate, isMorePrivate: false });
  }
  selectedIds.clear();
  await loadData();
});

el.bulkDeleteBtn.addEventListener('click', async () => {
  const ids = Array.from(selectedIds);
  if (!ids.length) return;
  if (!confirm(`Delete ${ids.length} selected links permanently?`)) return;
  await bulkDeleteLinks(ids);
  selectedIds.clear();
  await loadData();
});

el.themeToggleBtn.addEventListener('click', async () => {
  const isLight = document.body.classList.toggle('light');
  await setStoragePref(THEME_KEY, isLight ? 'light' : 'dark');
});

el.newRootFolderBtn.addEventListener('click', () => openFolderModal());
el.addLinkBtn.addEventListener('click', () => openLinkModal());
el.emptyAddBtn.addEventListener('click', () => openLinkModal());
el.settingsBtn.addEventListener('click', () => openSettingsModal('vault'));
el.helpBtn.addEventListener('click', () => openHelpModal());
el.closeHelpModalBtn.addEventListener('click', closeHelpModal);
el.doneHelpBtn.addEventListener('click', closeHelpModal);
el.helpSearchInput.addEventListener('input', renderHelpModal);

el.playFolderBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.PLAYER_START_FOLDER, {
    folderId: activeView === 'FOLDER' && activeFolderId ? activeFolderId : 'ALL',
    includeSubfolders: true,
    privacyMode: getActivePrivacyMode(),
    onlyFavorites: activeView === 'FAVORITES',
    onlyBroken: activeView === 'BROKEN'
  });
  if (!res?.ok) {
    alert(res?.error || 'No links to play in this view.');
  } else {
    renderPlayerBanner(res.playerState);
  }
});

el.pbPrevBtn.addEventListener('click', () => sendRuntimeMessage(MSG.PLAYER_PREV));
el.pbNextBtn.addEventListener('click', () => sendRuntimeMessage(MSG.PLAYER_NEXT));
el.pbMirrorBtn.addEventListener('click', () => sendRuntimeMessage(MSG.PLAYER_SWITCH_MIRROR));
el.pbStopBtn.addEventListener('click', () => sendRuntimeMessage(MSG.PLAYER_STOP));

el.modalUrl.addEventListener('input', () => {
  if (!editingLinkId && el.modalUrl.value.trim()) {
    el.modalType.value = detectMediaType(el.modalUrl.value.trim());
  }
});

el.modalAddMirrorBtn.addEventListener('click', () => addModalMirrorRow());
el.modalClearThumbBtn.addEventListener('click', () => setModalThumbPreview(null));

el.modalThumbFile.addEventListener('change', async () => {
  const file = el.modalThumbFile.files?.[0];
  if (!file) return;
  try {
    const dataUrl = await compressFileToDataUrl(file);
    setModalThumbPreview(dataUrl);
  } catch (err) {
    el.linkFormErr.textContent = err.message;
  }
  el.modalThumbFile.value = '';
});

el.linkModal.addEventListener('paste', async (e) => {
  const items = e.clipboardData?.items || [];
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) setModalThumbPreview(await compressFileToDataUrl(file));
      break;
    }
  }
});

el.closeLinkModalBtn.addEventListener('click', closeLinkModal);
el.cancelLinkModalBtn.addEventListener('click', closeLinkModal);

el.linkForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.linkFormErr.textContent = '';

  const mirrorRows = Array.from(el.modalMirrorsList.querySelectorAll('.mirror-edit-row'));
  const backupUrls = mirrorRows
    .map((row) => {
      const inputs = row.querySelectorAll('input');
      const sel = row.querySelector('select');
      return {
        label: inputs[0].value.trim(),
        url: inputs[1].value.trim(),
        status: sel.value
      };
    })
    .filter((m) => m.url);

  const payload = {
    folderId: el.modalFolder.value,
    title: el.modalTitle.value.trim(),
    primaryUrl: el.modalUrl.value.trim(),
    mediaType: el.modalType.value,
    backupUrls,
    tags: el.modalTags.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    isFavorite: el.modalFav.checked,
    isBroken: el.modalBroken.checked,
    isMorePrivate: vaultStatus.ghostUnlocked ? el.modalMorePrivate.checked : false,
    isPrivate:
      (vaultStatus.ghostUnlocked && el.modalMorePrivate.checked) ||
      (vaultStatus.enabled && el.modalPrivate.checked),
    notes: el.modalNotes.value.trim(),
    thumbnailDataUrl: editingThumbDataUrl
  };

  try {
    if (editingLinkId) {
      await updateLink(editingLinkId, payload);
    } else {
      await saveNewLink(payload);
    }
    closeLinkModal();
    await loadData();
  } catch (err) {
    el.linkFormErr.textContent = err?.message || 'Could not save link.';
  }
});

el.closeFolderModalBtn.addEventListener('click', closeFolderModal);
el.cancelFolderModalBtn.addEventListener('click', closeFolderModal);

el.folderForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.folderFormErr.textContent = '';
  const data = {
    name: el.folderNameInput.value.trim(),
    icon: el.folderIconInput.value.trim() || '📁',
    parentId: el.folderParentSelect.value || null
  };

  try {
    if (editingFolderId) {
      await updateFolder(editingFolderId, data);
    } else {
      const created = await saveNewFolder(data);
      activeView = 'FOLDER';
      activeFolderId = created.id;
    }
    closeFolderModal();
    await loadData();
  } catch (err) {
    el.folderFormErr.textContent = err?.message || 'Could not save folder.';
  }
});

// Vault PIN / Recovery events
el.closeVaultModalBtn.addEventListener('click', closeVaultModal);
el.cancelVaultModalBtn.addEventListener('click', closeVaultModal);
el.showRecoverBtn.addEventListener('click', () => setVaultModalMode(true));
el.backToPinBtn.addEventListener('click', () => setVaultModalMode(false));

el.vaultPinForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.vaultModalErr.textContent = '';

  if (recoverMode) {
    const res = await sendRuntimeMessage(MSG.VAULT_RECOVER_WITH_KEY, {
      recoveryKey: el.recoverKeyInput.value.trim(),
      newPin: el.recoverNewPinInput.value.trim()
    });
    if (!res?.ok) {
      el.vaultModalErr.textContent = res?.error || 'Recovery failed.';
      return;
    }
    closeVaultModal();
    activeView = 'VAULT';
    await loadData();
    alert(`PIN reset! Your NEW Recovery Key is:\n${res.recoveryKey}\n\nPlease save it somewhere safe.`);
    return;
  }

  const res = await sendRuntimeMessage(MSG.VAULT_UNLOCK, {
    pin: el.unlockPinInput.value.trim()
  });
  if (!res?.ok) {
    el.vaultModalErr.textContent = res?.error || 'Incorrect PIN.';
    el.unlockPinInput.select();
    return;
  }
  closeVaultModal();
  activeView = 'VAULT';
  await loadData();
  if (res.restoredCount > 0) {
    alert(`Unlocked! Decrypted and restored ${res.restoredCount} Private Vault link(s) from your backup.`);
  }
});

// Settings events
el.closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
el.sTabs.forEach((tab) =>
  tab.addEventListener('click', () => switchSettingsTab(tab.dataset.stab))
);

el.pinSetupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.vaultSettingsStatus.textContent = '';
  const res = await sendRuntimeMessage(MSG.VAULT_SETUP_PIN, {
    currentPin: el.setupCurrentPin.value.trim(),
    newPin: el.setupNewPin.value.trim(),
    hint: el.setupHintInput.value.trim()
  });

  if (!res?.ok) {
    el.vaultSettingsStatus.textContent = res?.error || 'Could not update PIN.';
    return;
  }
  el.recoveryKeyText.textContent = res.recoveryKey;
  el.recoveryKeyBox.classList.remove('hidden');
  el.vaultSettingsStatus.textContent = 'Vault PIN updated and unlocked!';
  el.setupCurrentPin.value = '';
  el.setupNewPin.value = '';
  await loadData();
  el.currentPinField.classList.toggle('hidden', !vaultStatus.enabled);
  el.includePrivateExportWrap.classList.toggle('hidden', !vaultStatus.unlocked);
});

el.saveStealthBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
    patch: {
      vaultDisplayName: el.stealthNameInput.value.trim() || 'Private Vault',
      vaultDisplayIcon: el.stealthIconSelect.value,
      vaultAutoLockMinutes: Number(el.autoLockSelect.value)
    }
  });
  if (res?.ok) {
    el.vaultSettingsStatus.textContent = 'Vault preferences saved!';
    await loadData();
  }
});

el.ghostSetupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.ghostSettingsStatus.textContent = '';
  const res = await sendRuntimeMessage(MSG.GHOST_SETUP_PIN, {
    currentPin: el.ghostSetupCurrentPin.value.trim(),
    newPin: el.ghostSetupNewPin.value.trim(),
    contextMenu: el.ghostContextMenuCheck.checked
  });

  if (!res?.ok) {
    el.ghostSettingsStatus.textContent = res?.error || 'Could not update Ghost passcode.';
    return;
  }
  el.ghostRecoveryKeyText.textContent = res.recoveryKey;
  el.ghostRecoveryKeyBox.classList.remove('hidden');
  el.ghostSettingsStatus.textContent = 'Ghost Vault passcode saved & unlocked!';
  el.ghostSetupCurrentPin.value = '';
  el.ghostSetupNewPin.value = '';
  await loadData();
  el.ghostCurrentPinField.classList.toggle('hidden', !vaultStatus.ghostEnabled);
  el.includeGhostExportWrap.classList.toggle('hidden', !vaultStatus.ghostUnlocked);
});

el.ghostContextMenuCheck.addEventListener('change', async () => {
  if (!vaultStatus.ghostEnabled) return;
  const res = await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
    patch: { ghostContextMenu: el.ghostContextMenuCheck.checked }
  });
  if (res?.ok) {
    appSettings = res.settings;
    el.ghostSettingsStatus.textContent = el.ghostContextMenuCheck.checked
      ? 'Right-click Ghost menu enabled.'
      : 'Right-click Ghost menu hidden for 100% stealth.';
  }
});

el.ghostRecoverForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.ghostSettingsStatus.textContent = '';
  const res = await sendRuntimeMessage(MSG.GHOST_RECOVER_WITH_KEY, {
    recoveryKey: el.ghostRecoverKeyInput.value.trim(),
    newPin: el.ghostRecoverNewPinInput.value.trim()
  });
  if (!res?.ok) {
    el.ghostSettingsStatus.textContent = res?.error || 'Ghost recovery failed.';
    return;
  }
  el.ghostRecoveryKeyText.textContent = res.recoveryKey;
  el.ghostRecoveryKeyBox.classList.remove('hidden');
  el.ghostSettingsStatus.textContent = 'Ghost passcode reset! Save your NEW Recovery Key above.';
  el.ghostRecoverKeyInput.value = '';
  el.ghostRecoverNewPinInput.value = '';
  await loadData();
});

document.querySelectorAll('.kw-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const kw = chip.dataset.kw;
    const current = el.autoVaultKeywordsInput.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!current.includes(kw)) current.push(kw);
    el.autoVaultKeywordsInput.value = current.join(', ');
  });
});

el.saveRulesBtn.addEventListener('click', async () => {
  const keywords = el.autoVaultKeywordsInput.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const domains = el.autoVaultDomainsInput.value
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const res = await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
    patch: {
      autoVaultEnabled: el.autoVaultEnabledCheck.checked,
      autoVaultKeywords: keywords,
      autoVaultDomains: domains,
      dedupeStripTracking: el.dedupeStripCheck.checked,
      defaultCropAspect: el.defaultAspectSelect.value,
      cropQuality: Number(el.cropQualitySelect.value)
    }
  });
  if (res?.ok) {
    appSettings = res.settings;
    el.rulesSettingsStatus.textContent = 'Smart rules & capture preferences saved!';
  }
});

el.chooseLocalFolderBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = '';
  if (typeof window.showDirectoryPicker !== 'function') {
    el.backupStatus.textContent = 'Custom folder picker is unavailable in this browser.';
    return;
  }
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await setMetaValue(META_LOCAL_DIR_HANDLE, handle);
    await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
      patch: { autoBackupLocalFolderEnabled: true }
    });
    appSettings.autoBackupLocalFolderEnabled = true;
    const writeRes = await writeBackupToDirectoryHandle(handle, { requestIfNeeded: true });
    el.backupStatus.textContent = writeRes.ok
      ? `Local folder "${handle.name}" connected! Saved encrypted backup (${writeRes.count} public + encrypted vaults).`
      : 'Folder selected.';
    el.reconnectBackupBanner.classList.add('hidden');
    await Promise.all([refreshBackupSettingsUi(), renderBackupHistory()]);
  } catch (err) {
    if (err?.name !== 'AbortError') {
      el.backupStatus.textContent = `Could not select folder: ${err.message}`;
    }
  }
});

el.syncLocalFolderBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = '';
  const handle = await getMetaValue(META_LOCAL_DIR_HANDLE, null);
  if (!handle) return;
  try {
    const res = await writeBackupToDirectoryHandle(handle, { requestIfNeeded: true });
    el.backupStatus.textContent = res.ok
      ? `Synced to "${res.name}/savelinks-autobackup.json".`
      : 'Permission is required to write to this folder.';
    await Promise.all([refreshBackupSettingsUi(), renderBackupHistory()]);
  } catch (err) {
    el.backupStatus.textContent = `Folder sync failed: ${err.message}`;
  }
});

el.restoreLocalFolderBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = '';
  const handle = await getMetaValue(META_LOCAL_DIR_HANDLE, null);
  if (!handle) return;
  try {
    let perm = await handle.queryPermission({ mode: 'read' });
    if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'read' });
    if (perm !== 'granted') {
      el.backupStatus.textContent = 'Read permission is required to restore from this folder.';
      return;
    }
    const fileHandle = await handle.getFileHandle('savelinks-autobackup.json');
    const file = await fileHandle.getFile();
    const parsed = JSON.parse(await file.text());
    const mode = el.importModeSelect.value;
    const res = await sendRuntimeMessage(MSG.RESTORE_BACKUP_PAYLOAD, {
      payload: parsed,
      mode,
      historyAction: `Restore from Local Folder (${mode})`
    });
    if (!res?.ok) throw new Error(res?.error || 'Restore failed.');

    const vaultNote =
      res.hasEncryptedVault || res.hasEncryptedGhost
        ? ' Unlock your Vault / Ghost with your PIN to decrypt hidden links.'
        : '';
    el.backupStatus.textContent = `Restored ${res.linkCount} public links & ${res.folderCount} folders from "${handle.name}".${vaultNote}`;
    await Promise.all([loadData(), renderBackupHistory()]);
  } catch (err) {
    el.backupStatus.textContent = `Restore from folder failed: ${err.message}`;
  }
});

el.clearLocalFolderBtn.addEventListener('click', async () => {
  await deleteMetaValue(META_LOCAL_DIR_HANDLE);
  await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
    patch: { autoBackupLocalFolderEnabled: false }
  });
  appSettings.autoBackupLocalFolderEnabled = false;
  el.reconnectBackupBanner.classList.add('hidden');
  el.backupStatus.textContent = 'Removed custom local backup folder.';
  await refreshBackupSettingsUi();
});

el.autoBackupDownloadsCheck.addEventListener('change', async () => {
  const res = await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
    patch: { autoBackupDownloadsEnabled: el.autoBackupDownloadsCheck.checked }
  });
  if (res?.ok) {
    appSettings = res.settings;
    el.backupStatus.textContent = el.autoBackupDownloadsCheck.checked
      ? 'Background auto-save to Downloads\\SaveLinks-Backups\\ enabled.'
      : 'Background auto-save to Downloads paused.';
  }
});

el.backupDownloadsNowBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = 'Saving to Downloads\\SaveLinks-Backups\\...';
  const res = await sendRuntimeMessage(MSG.BACKUP_RUN_NOW, {
    runDownloads: true,
    runDrive: false
  });
  el.backupStatus.textContent = res?.ok
    ? 'Saved to Downloads\\SaveLinks-Backups\\savelinks-latest-backup.json!'
    : res?.error || 'Backup failed.';
  await Promise.all([refreshBackupSettingsUi(), renderBackupHistory()]);
});

el.copyDriveRedirectBtn.addEventListener('click', async () => {
  if (!el.driveRedirectInput.value) return;
  await navigator.clipboard.writeText(el.driveRedirectInput.value).catch(() => {});
  el.backupStatus.textContent = 'Copied Extension Redirect URI to clipboard!';
});

el.driveConnectBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = 'Opening Google sign-in...';
  const clientId = el.googleClientIdInput.value.trim();
  const res = await sendRuntimeMessage(MSG.DRIVE_CONNECT, { clientId });
  if (!res?.ok) {
    el.backupStatus.textContent = res?.error || 'Google Drive connection failed.';
    return;
  }
  appSettings.googleClientId = clientId;
  appSettings.autoBackupDriveEnabled = true;
  el.backupStatus.textContent = `Connected Google Drive as ${res.email}!`;
  await refreshBackupSettingsUi();
});

el.driveDisconnectBtn.addEventListener('click', async () => {
  await sendRuntimeMessage(MSG.DRIVE_DISCONNECT);
  appSettings.autoBackupDriveEnabled = false;
  el.backupStatus.textContent = 'Disconnected Google Drive.';
  await refreshBackupSettingsUi();
});

el.autoBackupDriveCheck.addEventListener('change', async () => {
  const res = await sendRuntimeMessage(MSG.SAVE_SETTINGS, {
    patch: { autoBackupDriveEnabled: el.autoBackupDriveCheck.checked }
  });
  if (res?.ok) {
    appSettings = res.settings;
    el.backupStatus.textContent = el.autoBackupDriveCheck.checked
      ? 'Google Drive auto-backup enabled.'
      : 'Google Drive auto-backup paused.';
  }
});

el.driveBackupNowBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = 'Uploading encrypted backup to Google Drive...';
  const res = await sendRuntimeMessage(MSG.DRIVE_BACKUP_NOW);
  el.backupStatus.textContent = res?.ok && !res.status?.lastDriveError
    ? 'Uploaded to Google Drive (SaveLinks_Backups/savelinks-autobackup.json)!'
    : res?.status?.lastDriveError || res?.error || 'Drive upload failed.';
  await Promise.all([refreshBackupSettingsUi(), renderBackupHistory()]);
});

el.driveRestoreNowBtn.addEventListener('click', async () => {
  el.backupStatus.textContent = 'Downloading backup from Google Drive...';
  const mode = el.importModeSelect.value;
  const res = await sendRuntimeMessage(MSG.DRIVE_RESTORE_NOW, { mode });
  if (!res?.ok) {
    el.backupStatus.textContent = res?.error || 'Drive restore failed.';
    return;
  }
  const vaultNote =
    res.hasEncryptedVault || res.hasEncryptedGhost
      ? ' Unlock Vault / Ghost with your PIN to decrypt hidden links.'
      : '';
  el.backupStatus.textContent = `Restored ${res.linkCount} public links & ${res.folderCount} folders from Google Drive (${mode}).${vaultNote}`;
  await Promise.all([loadData(), refreshBackupSettingsUi(), renderBackupHistory()]);
});

el.exportJsonBtn.addEventListener('click', async () => {
  const includePrivate = vaultStatus.unlocked && el.includePrivateExportCheck.checked;
  const includeGhost = vaultStatus.ghostUnlocked && el.includeGhostExportCheck.checked;
  const payload = await exportBackupJson({ includePrivate, includeGhost });
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `savelinks-backup-${formatDateDDMMYYYY(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(url);
  el.backupStatus.textContent = `Exported ${payload.links.length} public links across ${payload.folders.length} folders (encrypted vaults included if set).`;
  await renderBackupHistory();
});

el.importJsonFile.addEventListener('change', async () => {
  const file = el.importJsonFile.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const mode = el.importModeSelect.value;
    const res = await sendRuntimeMessage(MSG.RESTORE_BACKUP_PAYLOAD, {
      payload: parsed,
      mode
    });
    if (!res?.ok) throw new Error(res?.error || 'Import failed.');
    const vaultNote =
      res.hasEncryptedVault || res.hasEncryptedGhost
        ? ' Unlock Vault / Ghost with your PIN to restore encrypted links.'
        : '';
    el.backupStatus.textContent = `Imported ${res.linkCount} public links and ${res.folderCount} folders (${mode}).${vaultNote}`;
    await Promise.all([loadData(), renderBackupHistory()]);
  } catch (err) {
    el.backupStatus.textContent = `Import failed: ${err.message}`;
  }
  el.importJsonFile.value = '';
});

// Panic Boss Lock (Alt+L or Double-Esc) + Modal Esc + Activity heartbeat
window.addEventListener('keydown', async (e) => {
  const anyUnlocked = Boolean(vaultStatus.unlocked || vaultStatus.ghostUnlocked);
  if (e.altKey && (e.key === 'l' || e.key === 'L')) {
    if (anyUnlocked) {
      e.preventDefault();
      await sendRuntimeMessage(MSG.VAULT_LOCK);
      await loadData();
    }
    return;
  }

  if (e.key === 'Escape') {
    const modalOpen =
      !el.linkModal.classList.contains('hidden') ||
      !el.folderModal.classList.contains('hidden') ||
      !el.vaultPinModal.classList.contains('hidden') ||
      !el.settingsModal.classList.contains('hidden') ||
      !el.helpModal.classList.contains('hidden');

    if (modalOpen) {
      closeLinkModal();
      closeFolderModal();
      closeVaultModal();
      closeSettingsModal();
      closeHelpModal();
      return;
    }

    const now = Date.now();
    if (now - lastEscTime < 450 && anyUnlocked) {
      lastEscTime = 0;
      await sendRuntimeMessage(MSG.VAULT_LOCK);
      await loadData();
    } else {
      lastEscTime = now;
    }
  }
});

function pingVaultActivity() {
  if (!vaultStatus.unlocked && !vaultStatus.ghostUnlocked) return;
  const now = Date.now();
  if (now - lastActivityTouch > 30000) {
    lastActivityTouch = now;
    sendRuntimeMessage(MSG.VAULT_TOUCH_ACTIVITY).catch(() => {});
  }
}

window.addEventListener('pointerdown', pingVaultActivity, { passive: true });
window.addEventListener('keydown', pingVaultActivity, { passive: true });

try {
  setOnDbMutatedListener(() => scheduleLocalFolderAutoSync());
} catch {
  // ignore
}

try {
  const ch = new BroadcastChannel('savelinks_db');
  ch.onmessage = (event) => {
    loadData();
    if (event.data?.triggerBackup !== false) {
      scheduleLocalFolderAutoSync();
    }
  };
} catch {
  // ignore
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === MSG.DB_UPDATED) {
    loadData();
    if (message.triggerBackup !== false) {
      scheduleLocalFolderAutoSync();
    }
  } else if (message?.type === MSG.VAULT_STATUS_CHANGED) {
    loadData();
  } else if (message?.type === MSG.PLAYER_STATE_CHANGED) {
    renderPlayerBanner(message.playerState);
  }
});

async function init() {
  const [theme, savedView, playerRes] = await Promise.all([
    getStoragePref(THEME_KEY, 'dark'),
    getStoragePref(VIEW_KEY, 'grid'),
    sendRuntimeMessage(MSG.PLAYER_GET_STATE)
  ]);

  if (theme === 'light') document.body.classList.add('light');
  if (['grid', 'list', 'compact'].includes(savedView)) viewMode = savedView;

  const params = new URLSearchParams(location.search);
  const reqFolder = params.get('folder');
  await loadData();
  await checkLocalFolderReconnectBanner();

  if (reqFolder && folders.some((f) => f.id === reqFolder)) {
    activeView = 'FOLDER';
    activeFolderId = reqFolder;
    renderAll();
  }

  if (playerRes?.ok) {
    renderPlayerBanner(playerRes.playerState);
  }

  if (params.get('help') === '1') {
    openHelpModal();
  }
}

init();
