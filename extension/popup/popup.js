import {
  DEFAULT_FOLDER_ID,
  buildFolderTree,
  detectMediaType,
  getDomain,
  shouldAutoVault
} from '../shared/schema.js';
import { saveNewFolder } from '../shared/db.js';
import { MSG, sendRuntimeMessage } from '../shared/messaging.js';

const el = {
  openHelpBtn: document.getElementById('openHelpBtn'),
  openLibraryBtn: document.getElementById('openLibraryBtn'),
  playerCard: document.getElementById('playerCard'),
  playerFolderBadge: document.getElementById('playerFolderBadge'),
  playerCounter: document.getElementById('playerCounter'),
  playerTitle: document.getElementById('playerTitle'),
  playerPrevBtn: document.getElementById('playerPrevBtn'),
  playerNextBtn: document.getElementById('playerNextBtn'),
  playerMirrorBtn: document.getElementById('playerMirrorBtn'),
  playerBrokenBtn: document.getElementById('playerBrokenBtn'),
  playerStopBtn: document.getElementById('playerStopBtn'),

  dupBanner: document.getElementById('dupBanner'),
  dupText: document.getElementById('dupText'),
  dupUpdateBtn: document.getElementById('dupUpdateBtn'),
  dupOpenLibBtn: document.getElementById('dupOpenLibBtn'),

  saveForm: document.getElementById('saveForm'),
  thumbPreview: document.getElementById('thumbPreview'),
  thumbPlaceholder: document.getElementById('thumbPlaceholder'),
  autoThumbBtn: document.getElementById('autoThumbBtn'),
  fullCaptureBtn: document.getElementById('fullCaptureBtn'),
  cropPageBtn: document.getElementById('cropPageBtn'),
  clearThumbBtn: document.getElementById('clearThumbBtn'),

  titleInput: document.getElementById('titleInput'),
  urlInput: document.getElementById('urlInput'),
  folderSelect: document.getElementById('folderSelect'),
  typeSelect: document.getElementById('typeSelect'),
  toggleNewFolderBtn: document.getElementById('toggleNewFolderBtn'),
  newFolderRow: document.getElementById('newFolderRow'),
  newFolderNameInput: document.getElementById('newFolderNameInput'),
  createFolderBtn: document.getElementById('createFolderBtn'),

  mediaSourcesBox: document.getElementById('mediaSourcesBox'),
  mediaSourcesChips: document.getElementById('mediaSourcesChips'),

  addMirrorRowBtn: document.getElementById('addMirrorRowBtn'),
  mirrorsList: document.getElementById('mirrorsList'),
  mirrorCountLabel: document.getElementById('mirrorCountLabel'),

  vaultRow: document.getElementById('vaultRow'),
  vaultCheckbox: document.getElementById('vaultCheckbox'),
  vaultRowLabel: document.getElementById('vaultRowLabel'),
  autoVaultBadge: document.getElementById('autoVaultBadge'),
  ghostRow: document.getElementById('ghostRow'),
  ghostCheckbox: document.getElementById('ghostCheckbox'),

  notesInput: document.getElementById('notesInput'),
  statusMsg: document.getElementById('statusMsg'),
  playFolderBtn: document.getElementById('playFolderBtn'),
  saveBtn: document.getElementById('saveBtn')
};

let activeTab = null;
let folders = [];
let appSettings = {};
let vaultStatus = {};
let currentThumbDataUrl = null;
let currentThumbSourceUrl = null;
let duplicateInfo = null;
let dupCheckTimer = null;

function showStatus(text, isError = false) {
  el.statusMsg.textContent = text;
  el.statusMsg.className = `status ${isError ? 'err' : 'ok'}`;
  el.statusMsg.classList.remove('hidden');
}

function clearStatus() {
  el.statusMsg.classList.add('hidden');
}

function setThumbnailPreview(dataUrl, sourceUrl = null, displayFallbackUrl = null) {
  currentThumbDataUrl = dataUrl || null;
  currentThumbSourceUrl = sourceUrl || null;
  const displaySrc = currentThumbDataUrl || displayFallbackUrl;
  if (displaySrc) {
    el.thumbPreview.src = displaySrc;
    el.thumbPreview.classList.remove('hidden');
    el.thumbPlaceholder.classList.add('hidden');
  } else {
    el.thumbPreview.removeAttribute('src');
    el.thumbPreview.classList.add('hidden');
    el.thumbPlaceholder.classList.remove('hidden');
  }
}

function renderFolders(selectedId) {
  const tree = buildFolderTree(folders);
  el.folderSelect.innerHTML = '';

  function appendNodes(nodes) {
    for (const node of nodes) {
      const opt = document.createElement('option');
      opt.value = node.id;
      const prefix = node.depth > 0 ? `${'  '.repeat(node.depth)}↳ ` : '';
      opt.textContent = `${prefix}${node.icon || '📁'} ${node.name}`;
      if (node.id === selectedId) opt.selected = true;
      el.folderSelect.appendChild(opt);
      if (node.children?.length) appendNodes(node.children);
    }
  }
  appendNodes(tree);
}

function renderPlayerBanner(playerState) {
  if (!playerState?.active || !playerState.currentItem) {
    el.playerCard.classList.add('hidden');
    return;
  }

  el.playerCard.classList.remove('hidden');
  el.playerFolderBadge.textContent = playerState.folderName || 'Queue';
  el.playerCounter.textContent = `${playerState.currentIndex + 1} / ${playerState.total}`;
  const activeLabel = playerState.activeEntry?.label || 'Primary';
  el.playerTitle.textContent = `${playerState.currentItem.title} (${activeLabel})`;

  const totalMirrors = playerState.allUrls?.length || 1;
  if (totalMirrors > 1) {
    const mirrorIdx = (playerState.activeEntry?.index || 0) + 1;
    el.playerMirrorBtn.textContent = `↻ ${mirrorIdx}/${totalMirrors}`;
    el.playerMirrorBtn.classList.remove('hidden');
  } else {
    el.playerMirrorBtn.classList.add('hidden');
  }

  const isBroken = playerState.activeEntry?.status === 'broken';
  el.playerBrokenBtn.classList.toggle('active', isBroken);
}

function evaluateAutoVault() {
  el.ghostRow.classList.toggle('hidden', !vaultStatus?.ghostUnlocked);
  if (!vaultStatus?.ghostUnlocked) {
    el.ghostCheckbox.checked = false;
  }

  if (!vaultStatus?.enabled) {
    el.vaultRow.classList.add('hidden');
    return;
  }
  el.vaultRow.classList.remove('hidden');
  el.vaultRowLabel.textContent = `${vaultStatus.displayIcon || '🔒'} Save to ${
    vaultStatus.displayName || 'Private Vault'
  }`;

  const matched = shouldAutoVault(
    {
      primaryUrl: el.urlInput.value.trim(),
      title: el.titleInput.value.trim(),
      notes: el.notesInput.value.trim()
    },
    appSettings
  );

  el.autoVaultBadge.classList.toggle('hidden', !matched);
  if (matched) {
    el.vaultCheckbox.checked = true;
  }
}

async function runDuplicateCheck(url) {
  if (!url) {
    duplicateInfo = null;
    el.dupBanner.classList.add('hidden');
    el.saveBtn.textContent = 'Save Link';
    return;
  }
  const res = await sendRuntimeMessage(MSG.CHECK_DUPLICATE, { url });
  if (res?.ok && res.duplicate) {
    duplicateInfo = res;
    el.dupText.textContent = `Already saved in ${res.existingFolderName}: "${res.existing.title}"`;
    el.dupBanner.classList.remove('hidden');
    el.saveBtn.textContent = 'Save Copy';
  } else {
    duplicateInfo = null;
    el.dupBanner.classList.add('hidden');
    el.saveBtn.textContent = 'Save Link';
  }
}

function renderMediaSources(sources = []) {
  if (!sources.length) {
    el.mediaSourcesBox.classList.add('hidden');
    return;
  }
  el.mediaSourcesBox.classList.remove('hidden');
  el.mediaSourcesChips.innerHTML = '';

  for (const s of sources) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'source-chip';
    btn.textContent = `+ ${s.kind}: ${getDomain(s.url) || s.url}`;
    btn.title = s.url;
    btn.addEventListener('click', () => {
      const existing = collectMirrorUrls();
      if (!existing.includes(s.url)) {
        addMirrorInputRow(s.url);
      }
      btn.remove();
      if (!el.mediaSourcesChips.children.length) {
        el.mediaSourcesBox.classList.add('hidden');
      }
    });
    el.mediaSourcesChips.appendChild(btn);
  }
}

function addMirrorInputRow(initialUrl = '') {
  const row = document.createElement('div');
  row.className = 'mirror-row';
  const input = document.createElement('input');
  input.type = 'url';
  input.placeholder = 'https://backup-mirror.com/...';
  input.value = initialUrl;

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'mirror-del';
  del.textContent = '✕';
  del.title = 'Remove backup link';
  del.addEventListener('click', () => {
    row.remove();
    updateMirrorCountLabel();
  });

  row.append(input, del);
  el.mirrorsList.appendChild(row);
  updateMirrorCountLabel();
  if (!initialUrl) input.focus();
}

function updateMirrorCountLabel() {
  const count = el.mirrorsList.querySelectorAll('input').length;
  el.mirrorCountLabel.textContent = count > 0 ? `(${count})` : '';
}

function collectMirrorUrls() {
  return Array.from(el.mirrorsList.querySelectorAll('input'))
    .map((inp) => inp.value.trim())
    .filter(Boolean);
}

async function fetchAutoThumbnail() {
  if (!activeTab) return;
  el.autoThumbBtn.disabled = true;
  el.autoThumbBtn.textContent = '...';
  try {
    const res = await sendRuntimeMessage(MSG.EXTRACT_PAGE_META, { tabId: activeTab.id });
    if (res?.ok) {
      if (!el.titleInput.value.trim() && res.meta?.title) {
        el.titleInput.value = res.meta.title;
      }
      if (res.thumbnailPreview) {
        setThumbnailPreview(res.thumbnailPreview, res.meta?.imageUrl || null);
      } else if (res.meta?.imageUrl) {
        setThumbnailPreview(null, res.meta.imageUrl, res.meta.imageUrl);
      }
      if (Array.isArray(res.meta?.mediaSources)) {
        renderMediaSources(res.meta.mediaSources);
      }
      evaluateAutoVault();
    }
  } finally {
    el.autoThumbBtn.disabled = false;
    el.autoThumbBtn.textContent = '✨ Auto';
  }
}

async function captureFullScreen() {
  if (!activeTab) return;
  el.fullCaptureBtn.disabled = true;
  el.fullCaptureBtn.textContent = '...';
  try {
    const res = await sendRuntimeMessage(MSG.CAPTURE_VISIBLE_TAB, {
      windowId: activeTab.windowId
    });
    if (res?.ok && res.dataUrl) {
      setThumbnailPreview(res.dataUrl, null);
    } else {
      showStatus(res?.error || 'Could not capture this page.', true);
    }
  } finally {
    el.fullCaptureBtn.disabled = false;
    el.fullCaptureBtn.textContent = '📷 Screen';
  }
}

async function submitSave({ updateExisting = false } = {}) {
  clearStatus();
  el.saveBtn.disabled = true;
  el.saveBtn.textContent = 'Saving...';

  try {
    const res = await sendRuntimeMessage(MSG.SAVE_LINK, {
      item: {
        folderId: el.folderSelect.value,
        title: el.titleInput.value.trim(),
        primaryUrl: el.urlInput.value.trim(),
        backupUrls: collectMirrorUrls(),
        mediaType: el.typeSelect.value,
        notes: el.notesInput.value.trim(),
        isPrivate: vaultStatus?.enabled ? el.vaultCheckbox.checked : false,
        isMorePrivate: vaultStatus?.ghostUnlocked ? el.ghostCheckbox.checked : false,
        thumbnailDataUrl: currentThumbDataUrl,
        thumbnailSourceUrl: currentThumbSourceUrl,
        allowDuplicate: Boolean(duplicateInfo && !updateExisting),
        updateExistingIfDuplicate: updateExisting
      }
    });

    if (!res?.ok) {
      throw new Error(res?.error || 'Failed to save link.');
    }

    const folderLabel =
      el.folderSelect.options[el.folderSelect.selectedIndex]?.textContent?.trim() || 'Folder';
    showStatus(
      updateExisting
        ? `Updated existing link in ${folderLabel}!`
        : res.item?.isPrivate
        ? `Saved to ${vaultStatus.displayName || 'Private Vault'}!`
        : `Saved to ${folderLabel}!`
    );
    el.saveBtn.textContent = '✓ Saved';
    await runDuplicateCheck(el.urlInput.value.trim());
    setTimeout(() => {
      el.saveBtn.disabled = false;
      el.saveBtn.textContent = duplicateInfo ? 'Save Copy' : 'Save Link';
    }, 1100);
  } catch (err) {
    showStatus(err?.message || 'Could not save link.', true);
    el.saveBtn.disabled = false;
    el.saveBtn.textContent = duplicateInfo ? 'Save Copy' : 'Save Link';
  }
}

async function init() {
  const [tabs, initRes] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }),
    sendRuntimeMessage(MSG.GET_INITIAL_DATA)
  ]);

  activeTab = tabs[0] || null;
  if (initRes?.ok) {
    folders = initRes.folders || [];
    appSettings = initRes.settings || {};
    vaultStatus = initRes.vaultStatus || {};
    renderFolders(initRes.lastFolderId || DEFAULT_FOLDER_ID);
    renderPlayerBanner(initRes.playerState);
  }

  if (activeTab?.url && !activeTab.url.startsWith('chrome://') && !activeTab.url.startsWith('opera://')) {
    el.urlInput.value = activeTab.url;
    el.titleInput.value = activeTab.title || '';
    el.typeSelect.value = detectMediaType(activeTab.url);
    evaluateAutoVault();
    await Promise.all([fetchAutoThumbnail(), runDuplicateCheck(activeTab.url)]);
  } else {
    evaluateAutoVault();
  }
}

el.urlInput.addEventListener('input', () => {
  const val = el.urlInput.value.trim();
  if (val) el.typeSelect.value = detectMediaType(val);
  evaluateAutoVault();
  clearTimeout(dupCheckTimer);
  dupCheckTimer = setTimeout(() => runDuplicateCheck(val), 250);
});

el.titleInput.addEventListener('input', evaluateAutoVault);
el.notesInput.addEventListener('input', evaluateAutoVault);

el.autoThumbBtn.addEventListener('click', fetchAutoThumbnail);
el.fullCaptureBtn.addEventListener('click', captureFullScreen);
el.clearThumbBtn.addEventListener('click', () => setThumbnailPreview(null, null));

el.cropPageBtn.addEventListener('click', async () => {
  clearStatus();
  const res = await sendRuntimeMessage(MSG.START_CROP_SESSION, {
    draft: {
      folderId: el.folderSelect.value,
      title: el.titleInput.value.trim(),
      primaryUrl: el.urlInput.value.trim(),
      backupUrls: collectMirrorUrls(),
      mediaType: el.typeSelect.value,
      notes: el.notesInput.value.trim(),
      isPrivate: vaultStatus?.enabled ? el.vaultCheckbox.checked : false,
      isMorePrivate: vaultStatus?.ghostUnlocked ? el.ghostCheckbox.checked : false
    }
  });
  if (res?.ok) {
    window.close();
  } else {
    showStatus(res?.error || 'Unable to launch cropper on this page.', true);
  }
});

el.dupUpdateBtn.addEventListener('click', () => submitSave({ updateExisting: true }));
el.dupOpenLibBtn.addEventListener('click', async () => {
  await sendRuntimeMessage(MSG.OPEN_LIBRARY, {
    folderId: duplicateInfo?.existing?.folderId || null
  });
  window.close();
});

el.toggleNewFolderBtn.addEventListener('click', () => {
  el.newFolderRow.classList.toggle('hidden');
  if (!el.newFolderRow.classList.contains('hidden')) {
    el.newFolderNameInput.focus();
  }
});

el.createFolderBtn.addEventListener('click', async () => {
  const name = el.newFolderNameInput.value.trim();
  if (!name) return;
  const created = await saveNewFolder({ name, icon: '📁' });
  folders.push(created);
  renderFolders(created.id);
  el.newFolderNameInput.value = '';
  el.newFolderRow.classList.add('hidden');
  showStatus(`Created folder "${created.name}"`);
});

el.addMirrorRowBtn.addEventListener('click', () => addMirrorInputRow());

el.saveForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submitSave({ updateExisting: false });
});

el.playFolderBtn.addEventListener('click', async () => {
  clearStatus();
  const res = await sendRuntimeMessage(MSG.PLAYER_START_FOLDER, {
    folderId: el.folderSelect.value,
    includeSubfolders: true
  });
  if (!res?.ok) {
    showStatus(res?.error || 'No links in selected folder.', true);
  } else {
    renderPlayerBanner(res.playerState);
  }
});

el.openHelpBtn.addEventListener('click', async () => {
  await sendRuntimeMessage(MSG.OPEN_LIBRARY, { openHelp: true });
  window.close();
});

el.openLibraryBtn.addEventListener('click', async () => {
  await sendRuntimeMessage(MSG.OPEN_LIBRARY, { folderId: el.folderSelect.value });
  window.close();
});

el.playerPrevBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.PLAYER_PREV);
  if (res?.playerState) renderPlayerBanner(res.playerState);
});

el.playerNextBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.PLAYER_NEXT);
  if (res?.playerState) renderPlayerBanner(res.playerState);
});

el.playerMirrorBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.PLAYER_SWITCH_MIRROR);
  if (res?.playerState) renderPlayerBanner(res.playerState);
});

el.playerBrokenBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.PLAYER_TOGGLE_BROKEN);
  if (res?.playerState) renderPlayerBanner(res.playerState);
});

el.playerStopBtn.addEventListener('click', async () => {
  const res = await sendRuntimeMessage(MSG.PLAYER_STOP);
  if (res?.playerState) renderPlayerBanner(res.playerState);
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === MSG.PLAYER_STATE_CHANGED) {
    renderPlayerBanner(message.playerState);
  } else if (message?.type === MSG.VAULT_STATUS_CHANGED) {
    vaultStatus = message.vaultStatus || {};
    evaluateAutoVault();
  }
});

init();
