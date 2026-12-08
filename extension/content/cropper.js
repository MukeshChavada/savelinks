(() => {
  if (window.__SAVELINKS_CROPPER_LISTENER_READY__) return;
  window.__SAVELINKS_CROPPER_LISTENER_READY__ = true;

  const MSG_INIT = 'SAVELINKS_CROP_OVERLAY_INIT';
  const MSG_SAVE = 'SAVELINKS_CROP_COMPLETE_SAVE';

  const ASPECT_MAP = {
    free: null,
    '16:9': 16 / 9,
    '4:3': 4 / 3,
    '1:1': 1,
    '9:16': 9 / 16
  };

  let activeHost = null;

  function cleanup() {
    if (activeHost) {
      activeHost.remove();
      activeHost = null;
    }
    window.removeEventListener('keydown', onKeyDown, true);
  }

  let onEnterConfirm = null;
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    } else if (e.key === 'Enter' && typeof onEnterConfirm === 'function') {
      const tag = e.composedPath?.()?.[0]?.tagName;
      if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
        e.preventDefault();
        onEnterConfirm();
      }
    }
  }

  function formatFolderOptions(folders) {
    const byParent = new Map();
    const ids = new Set(folders.map((f) => f.id));
    for (const f of folders) {
      const p = f.parentId && ids.has(f.parentId) ? f.parentId : null;
      if (!byParent.has(p)) byParent.set(p, []);
      byParent.get(p).push(f);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
    }

    const flat = [];
    function walk(parentId, depth) {
      for (const f of byParent.get(parentId) || []) {
        flat.push({ ...f, depth });
        walk(f.id, depth + 1);
      }
    }
    walk(null, 0);
    return flat;
  }

  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.textContent = message;
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '2147483647',
      padding: '12px 18px',
      borderRadius: '12px',
      background: isError ? '#991b1b' : '#0f172a',
      color: '#f8fafc',
      border: `1px solid ${isError ? '#f87171' : '#38bdf8'}`,
      boxShadow: '0 12px 30px rgba(0,0,0,0.4)',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '13px',
      fontWeight: '600'
    });
    document.documentElement.appendChild(toast);
    setTimeout(() => toast.remove(), 2400);
  }

  function launchOverlay({
    screenshotDataUrl,
    draft,
    folders,
    vaultEnabled = false,
    ghostUnlocked = false,
    autoVaultMatched = false,
    duplicate = null,
    defaultAspect = '16:9',
    cropMaxWidth = 720,
    cropQuality = 0.82
  }) {
    cleanup();

    const host = document.createElement('div');
    host.id = 'savelinks-cropper-host';
    Object.assign(host.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      margin: '0',
      padding: '0'
    });
    activeHost = host;

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
        .root {
          position: fixed;
          inset: 0;
          user-select: none;
          overflow: hidden;
          cursor: crosshair;
        }
        .bg-img {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: fill;
          pointer-events: none;
        }
        .scrim {
          position: absolute;
          inset: 0;
          background: rgba(6, 10, 20, 0.56);
          pointer-events: none;
        }
        .topbar {
          position: fixed;
          top: 14px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.94);
          border: 1px solid rgba(148, 163, 184, 0.32);
          color: #f8fafc;
          font-size: 12.5px;
          box-shadow: 0 12px 32px rgba(0,0,0,0.45);
          z-index: 6;
          cursor: default;
          white-space: nowrap;
        }
        .sep {
          width: 1px;
          height: 16px;
          background: rgba(148, 163, 184, 0.25);
          margin: 0 3px;
        }
        .pill-btn {
          border: 1px solid rgba(148, 163, 184, 0.28);
          background: rgba(255, 255, 255, 0.07);
          color: #e2e8f0;
          border-radius: 999px;
          padding: 4px 10px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .pill-btn:hover { background: rgba(99, 102, 241, 0.35); border-color: #818cf8; color: #fff; }
        .pill-btn.active { background: #6366f1; border-color: #818cf8; color: #fff; }
        .pill-btn.danger:hover { background: rgba(239, 68, 68, 0.45); border-color: #f87171; }
        .selection {
          position: fixed;
          border: 2px solid #38bdf8;
          box-shadow: 0 0 0 9999px rgba(6, 10, 20, 0.58);
          background: transparent;
          display: none;
          z-index: 4;
          cursor: move;
        }
        .handle {
          position: absolute;
          width: 12px;
          height: 12px;
          background: #38bdf8;
          border: 2px solid #0f172a;
          border-radius: 50%;
          display: none;
        }
        .selection.ready .handle { display: block; }
        .h-nw { top: -6px; left: -6px; cursor: nwse-resize; }
        .h-ne { top: -6px; right: -6px; cursor: nesw-resize; }
        .h-sw { bottom: -6px; left: -6px; cursor: nesw-resize; }
        .h-se { bottom: -6px; right: -6px; cursor: nwse-resize; }

        .box-toolbar {
          position: absolute;
          right: 0;
          bottom: -38px;
          display: none;
          align-items: center;
          gap: 6px;
          background: rgba(15, 23, 42, 0.96);
          border: 1px solid rgba(56, 189, 248, 0.45);
          padding: 4px 8px;
          border-radius: 10px;
          box-shadow: 0 8px 24px rgba(0,0,0,0.5);
          cursor: default;
          white-space: nowrap;
        }
        .selection.ready .box-toolbar { display: flex; }
        .dim-text { font-size: 11px; color: #38bdf8; font-weight: 700; margin-right: 4px; }
        .mini-ok {
          border: none;
          border-radius: 7px;
          padding: 4px 10px;
          font-size: 11.5px;
          font-weight: 700;
          background: linear-gradient(135deg, #6366f1, #06b6d4);
          color: #fff;
          cursor: pointer;
        }
        .mini-reset {
          border: 1px solid rgba(148, 163, 184, 0.3);
          border-radius: 7px;
          padding: 4px 8px;
          font-size: 11.5px;
          font-weight: 600;
          background: #1e293b;
          color: #e2e8f0;
          cursor: pointer;
        }
        .modal-backdrop {
          position: fixed;
          inset: 0;
          display: none;
          align-items: center;
          justify-content: center;
          background: rgba(6, 10, 20, 0.72);
          z-index: 10;
          cursor: default;
        }
        .modal-backdrop.open { display: flex; }
        .card {
          width: min(460px, 92vw);
          background: #111827;
          color: #f1f5f9;
          border: 1px solid rgba(148, 163, 184, 0.25);
          border-radius: 16px;
          padding: 18px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 15px;
          font-weight: 700;
        }
        .preview-wrap {
          background: #090d16;
          border: 1px solid rgba(148, 163, 184, 0.2);
          border-radius: 10px;
          padding: 8px;
          display: flex;
          justify-content: center;
          max-height: 175px;
          overflow: hidden;
        }
        .preview-wrap img {
          max-width: 100%;
          max-height: 158px;
          object-fit: contain;
          border-radius: 6px;
        }
        .notice {
          padding: 8px 10px;
          border-radius: 9px;
          font-size: 12px;
          background: rgba(245, 158, 11, 0.14);
          border: 1px solid rgba(245, 158, 11, 0.45);
          color: #fde68a;
        }
        .notice.vault {
          background: rgba(139, 92, 246, 0.14);
          border-color: rgba(139, 92, 246, 0.45);
          color: #ddd6fe;
        }
        label {
          display: flex;
          flex-direction: column;
          gap: 5px;
          font-size: 12px;
          font-weight: 600;
          color: #94a3b8;
        }
        input, select {
          width: 100%;
          padding: 8px 10px;
          border-radius: 9px;
          border: 1px solid rgba(148, 163, 184, 0.28);
          background: #1e293b;
          color: #f8fafc;
          font-size: 13px;
          outline: none;
        }
        input:focus, select:focus { border-color: #6366f1; }
        .row {
          display: grid;
          grid-template-columns: 1fr 135px;
          gap: 10px;
        }
        .vault-check {
          display: flex;
          flex-direction: row;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          border-radius: 9px;
          background: rgba(99, 102, 241, 0.1);
          border: 1px solid rgba(99, 102, 241, 0.3);
          color: #e2e8f0;
          cursor: pointer;
        }
        .vault-check input { width: auto; }
        .actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 4px;
        }
        .btn {
          border: none;
          border-radius: 9px;
          padding: 9px 14px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .btn-ghost { background: #1e293b; color: #cbd5e1; }
        .btn-ghost:hover { background: #334155; }
        .btn-primary {
          background: linear-gradient(135deg, #6366f1, #06b6d4);
          color: #ffffff;
        }
        .btn-primary:hover { filter: brightness(1.08); }
        .btn-primary:disabled { opacity: 0.6; cursor: wait; }
        .err { color: #fca5a5; font-size: 12px; min-height: 16px; }
        .hidden { display: none !important; }
      </style>
      <div class="root" id="root">
        <img class="bg-img" id="bgImg" alt="" />
        <div class="scrim" id="scrim"></div>
        <div class="selection" id="selection">
          <div class="handle h-nw" data-handle="nw"></div>
          <div class="handle h-ne" data-handle="ne"></div>
          <div class="handle h-sw" data-handle="sw"></div>
          <div class="handle h-se" data-handle="se"></div>
          <div class="box-toolbar" id="boxToolbar">
            <span class="dim-text" id="dimBadge">0 × 0</span>
            <button class="mini-reset" id="redrawBtn" type="button">↺ Redraw</button>
            <button class="mini-ok" id="useCropBtn" type="button">✓ Use Crop (Enter)</button>
          </div>
        </div>
        <div class="topbar" id="topbar">
          <span>✂️ Drag to crop:</span>
          <button class="pill-btn aspect-btn" data-aspect="free" type="button">Free</button>
          <button class="pill-btn aspect-btn" data-aspect="16:9" type="button">16:9</button>
          <button class="pill-btn aspect-btn" data-aspect="4:3" type="button">4:3</button>
          <button class="pill-btn aspect-btn" data-aspect="1:1" type="button">1:1</button>
          <button class="pill-btn aspect-btn" data-aspect="9:16" type="button">9:16</button>
          <span class="sep"></span>
          <button class="pill-btn" id="fullBtn" type="button">Full Screen</button>
          <button class="pill-btn danger" id="cancelTopBtn" type="button">Cancel (Esc)</button>
        </div>

        <div class="modal-backdrop" id="modalBackdrop">
          <form class="card" id="saveForm">
            <div class="card-head">
              <span>Save Link with Cropped Image</span>
              <button class="pill-btn" id="recropBtn" type="button">Re-adjust Crop</button>
            </div>
            <div class="preview-wrap"><img id="previewImg" alt="Cropped preview" /></div>

            <div id="dupNotice" class="notice hidden"></div>
            <div id="autoVaultNotice" class="notice vault hidden">🔒 Auto-Vault rule matched — will save privately.</div>

            <label>
              Title
              <input id="titleInput" type="text" required />
            </label>
            <div class="row">
              <label>
                Folder
                <select id="folderSelect"></select>
              </label>
              <label>
                Type
                <select id="typeSelect">
                  <option value="website">Website</option>
                  <option value="video">Video</option>
                  <option value="reel">Reel / Short</option>
                  <option value="image">Image</option>
                  <option value="audio">Audio</option>
                  <option value="book">Book / Doc</option>
                </select>
              </label>
            </div>
            <label>
              Backup / Mirror URL (Optional)
              <input id="backupInput" type="url" placeholder="https://mirror-site.com/..." />
            </label>

            <label id="vaultCheckWrap" class="vault-check hidden">
              <input id="vaultCheckbox" type="checkbox" />
              <span>🔒 Save inside Private Vault (PIN protected)</span>
            </label>

            <label id="ghostCheckWrap" class="vault-check hidden">
              <input id="ghostCheckbox" type="checkbox" />
              <span>👻 Save inside More Private (Ghost Vault)</span>
            </label>

            <div class="err" id="errText"></div>
            <div class="actions">
              <button class="btn btn-ghost" id="cancelModalBtn" type="button">Cancel</button>
              <button class="btn btn-ghost hidden" id="updateExistingBtn" type="button">Update Existing Thumbnail</button>
              <button class="btn btn-primary" id="saveBtn" type="submit">Save Link</button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.documentElement.appendChild(host);
    window.addEventListener('keydown', onKeyDown, true);

    const root = shadow.getElementById('root');
    const bgImg = shadow.getElementById('bgImg');
    const scrim = shadow.getElementById('scrim');
    const selection = shadow.getElementById('selection');
    const dimBadge = shadow.getElementById('dimBadge');
    const topbar = shadow.getElementById('topbar');
    const boxToolbar = shadow.getElementById('boxToolbar');
    const modalBackdrop = shadow.getElementById('modalBackdrop');
    const previewImg = shadow.getElementById('previewImg');
    const dupNotice = shadow.getElementById('dupNotice');
    const autoVaultNotice = shadow.getElementById('autoVaultNotice');
    const titleInput = shadow.getElementById('titleInput');
    const folderSelect = shadow.getElementById('folderSelect');
    const typeSelect = shadow.getElementById('typeSelect');
    const backupInput = shadow.getElementById('backupInput');
    const vaultCheckWrap = shadow.getElementById('vaultCheckWrap');
    const vaultCheckbox = shadow.getElementById('vaultCheckbox');
    const ghostCheckWrap = shadow.getElementById('ghostCheckWrap');
    const ghostCheckbox = shadow.getElementById('ghostCheckbox');
    const errText = shadow.getElementById('errText');
    const saveBtn = shadow.getElementById('saveBtn');
    const updateExistingBtn = shadow.getElementById('updateExistingBtn');
    const aspectBtns = Array.from(shadow.querySelectorAll('.aspect-btn'));

    bgImg.src = screenshotDataUrl;
    titleInput.value = draft.title || '';
    typeSelect.value = draft.mediaType || 'website';
    if (Array.isArray(draft.backupUrls) && draft.backupUrls[0]) {
      const firstMirror = typeof draft.backupUrls[0] === 'string'
        ? draft.backupUrls[0]
        : draft.backupUrls[0].url;
      backupInput.value = firstMirror || '';
    }

    if (vaultEnabled) {
      vaultCheckWrap.classList.remove('hidden');
      vaultCheckbox.checked = Boolean(draft.isPrivate || autoVaultMatched);
      if (autoVaultMatched) {
        autoVaultNotice.classList.remove('hidden');
      }
    }

    if (ghostUnlocked || draft.isMorePrivate) {
      ghostCheckWrap.classList.remove('hidden');
      ghostCheckbox.checked = Boolean(draft.isMorePrivate);
    }

    if (duplicate?.item) {
      dupNotice.textContent = `⚠️ Already saved as "${duplicate.item.title}". You can update its thumbnail or save a new copy.`;
      dupNotice.classList.remove('hidden');
      updateExistingBtn.classList.remove('hidden');
      saveBtn.textContent = 'Save Copy';
    }

    const orderedFolders = formatFolderOptions(folders || []);
    for (const f of orderedFolders) {
      const opt = document.createElement('option');
      opt.value = f.id;
      const prefix = f.depth > 0 ? `${'  '.repeat(f.depth)}↳ ` : '';
      opt.textContent = `${prefix}${f.icon || '📁'} ${f.name}`;
      if (f.id === draft.folderId) opt.selected = true;
      folderSelect.appendChild(opt);
    }

    let currentAspect = ASPECT_MAP[defaultAspect] !== undefined ? defaultAspect : '16:9';
    let croppedDataUrl = '';
    let box = { x: 0, y: 0, w: 0, h: 0 };
    let mode = 'idle'; // 'idle' | 'draw' | 'ready' | 'move' | 'resize'
    let activeHandle = '';
    let dragAnchor = { x: 0, y: 0 };
    let startBox = { x: 0, y: 0, w: 0, h: 0 };

    function setAspect(aspectKey) {
      currentAspect = aspectKey;
      aspectBtns.forEach((b) => b.classList.toggle('active', b.dataset.aspect === aspectKey));
      const ratio = ASPECT_MAP[aspectKey];
      if (ratio && box.w >= 20) {
        box.h = Math.min(window.innerHeight - box.y, Math.max(20, Math.round(box.w / ratio)));
        updateBoxUi();
      }
    }
    setAspect(currentAspect);

    function updateBoxUi() {
      selection.style.left = `${Math.round(box.x)}px`;
      selection.style.top = `${Math.round(box.y)}px`;
      selection.style.width = `${Math.round(box.w)}px`;
      selection.style.height = `${Math.round(box.h)}px`;
      dimBadge.textContent = `${Math.round(box.w)} × ${Math.round(box.h)}`;

      // Flip toolbar inside/above if selection hits bottom edge
      if (box.y + box.h + 44 > window.innerHeight) {
        boxToolbar.style.bottom = 'auto';
        boxToolbar.style.top = box.y > 46 ? '-38px' : '8px';
      } else {
        boxToolbar.style.top = 'auto';
        boxToolbar.style.bottom = '-38px';
      }
    }

    function cropRect(x, y, w, h) {
      const img = bgImg;
      const scaleX = img.naturalWidth / window.innerWidth;
      const scaleY = img.naturalHeight / window.innerHeight;

      const sx = Math.max(0, Math.round(x * scaleX));
      const sy = Math.max(0, Math.round(y * scaleY));
      const sw = Math.max(1, Math.round(w * scaleX));
      const sh = Math.max(1, Math.round(h * scaleY));

      const downscale = sw > cropMaxWidth ? cropMaxWidth / sw : 1;
      const outW = Math.max(1, Math.round(sw * downscale));
      const outH = Math.max(1, Math.round(sh * downscale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      const webp = canvas.toDataURL('image/webp', cropQuality);
      return webp.startsWith('data:image/webp')
        ? webp
        : canvas.toDataURL('image/jpeg', Math.min(0.9, cropQuality + 0.03));
    }

    function openSaveModal(dataUrl) {
      croppedDataUrl = dataUrl;
      previewImg.src = dataUrl;
      modalBackdrop.classList.add('open');
      topbar.style.display = 'none';
      onEnterConfirm = null;
      titleInput.focus();
      titleInput.select();
    }

    function confirmCurrentSelection() {
      if (box.w < 20 || box.h < 20) return;
      openSaveModal(cropRect(box.x, box.y, box.w, box.h));
    }

    function resetCropMode(keepBox = false) {
      modalBackdrop.classList.remove('open');
      topbar.style.display = 'flex';
      errText.textContent = '';
      if (!keepBox) {
        mode = 'idle';
        selection.style.display = 'none';
        selection.classList.remove('ready');
        scrim.style.display = 'block';
        onEnterConfirm = null;
      } else {
        mode = 'ready';
        selection.classList.add('ready');
        onEnterConfirm = confirmCurrentSelection;
      }
    }

    aspectBtns.forEach((btn) =>
      btn.addEventListener('click', () => setAspect(btn.dataset.aspect))
    );

    root.addEventListener('mousedown', (e) => {
      if (
        modalBackdrop.classList.contains('open') ||
        topbar.contains(e.target) ||
        boxToolbar.contains(e.target)
      ) {
        return;
      }

      if (e.target.classList?.contains('handle')) {
        mode = 'resize';
        activeHandle = e.target.dataset.handle;
        dragAnchor = { x: e.clientX, y: e.clientY };
        startBox = { ...box };
        e.preventDefault();
        return;
      }

      if (mode === 'ready' && selection.contains(e.target)) {
        mode = 'move';
        dragAnchor = { x: e.clientX, y: e.clientY };
        startBox = { ...box };
        e.preventDefault();
        return;
      }

      mode = 'draw';
      selection.classList.remove('ready');
      onEnterConfirm = null;
      dragAnchor = { x: e.clientX, y: e.clientY };
      box = { x: e.clientX, y: e.clientY, w: 0, h: 0 };
      scrim.style.display = 'none';
      selection.style.display = 'block';
      updateBoxUi();
    });

    root.addEventListener('mousemove', (e) => {
      const ratio = ASPECT_MAP[currentAspect];

      if (mode === 'draw') {
        const dx = e.clientX - dragAnchor.x;
        const dy = e.clientY - dragAnchor.y;
        let w = Math.abs(dx);
        let h = ratio ? w / ratio : Math.abs(dy);

        let x = dx >= 0 ? dragAnchor.x : dragAnchor.x - w;
        let y = dy >= 0 ? dragAnchor.y : dragAnchor.y - h;

        x = Math.max(0, x);
        y = Math.max(0, y);
        w = Math.min(w, window.innerWidth - x);
        h = Math.min(h, window.innerHeight - y);

        box = { x, y, w, h };
        updateBoxUi();
      } else if (mode === 'move') {
        const dx = e.clientX - dragAnchor.x;
        const dy = e.clientY - dragAnchor.y;
        box.x = Math.max(0, Math.min(window.innerWidth - box.w, startBox.x + dx));
        box.y = Math.max(0, Math.min(window.innerHeight - box.h, startBox.y + dy));
        updateBoxUi();
      } else if (mode === 'resize') {
        const dx = e.clientX - dragAnchor.x;
        const dy = e.clientY - dragAnchor.y;
        let { x, y, w, h } = startBox;

        if (activeHandle.includes('e')) w = Math.max(24, startBox.w + dx);
        if (activeHandle.includes('s')) h = Math.max(24, startBox.h + dy);
        if (activeHandle.includes('w')) {
          w = Math.max(24, startBox.w - dx);
          x = startBox.x + (startBox.w - w);
        }
        if (activeHandle.includes('n')) {
          h = Math.max(24, startBox.h - dy);
          y = startBox.y + (startBox.h - h);
        }

        if (ratio) {
          h = w / ratio;
        }

        x = Math.max(0, x);
        y = Math.max(0, y);
        w = Math.min(w, window.innerWidth - x);
        h = Math.min(h, window.innerHeight - y);

        box = { x, y, w, h };
        updateBoxUi();
      }
    });

    root.addEventListener('mouseup', () => {
      if (mode === 'draw' || mode === 'move' || mode === 'resize') {
        if (box.w < 20 || box.h < 20) {
          resetCropMode(false);
        } else {
          mode = 'ready';
          selection.classList.add('ready');
          onEnterConfirm = confirmCurrentSelection;
        }
      }
    });

    shadow.getElementById('useCropBtn').addEventListener('click', confirmCurrentSelection);
    shadow.getElementById('redrawBtn').addEventListener('click', () => resetCropMode(false));
    shadow.getElementById('fullBtn').addEventListener('click', () => {
      openSaveModal(cropRect(0, 0, window.innerWidth, window.innerHeight));
    });
    shadow.getElementById('cancelTopBtn').addEventListener('click', cleanup);
    shadow.getElementById('cancelModalBtn').addEventListener('click', cleanup);
    shadow.getElementById('recropBtn').addEventListener('click', () => resetCropMode(true));

    async function submitSave({ updateExisting = false } = {}) {
      errText.textContent = '';
      saveBtn.disabled = true;
      updateExistingBtn.disabled = true;

      const backups = [...(draft.backupUrls || [])];
      const extraMirror = backupInput.value.trim();
      if (extraMirror) backups.unshift(extraMirror);

      try {
        const res = await chrome.runtime.sendMessage({
          type: MSG_SAVE,
          item: {
            folderId: folderSelect.value,
            title: titleInput.value.trim() || draft.title,
            primaryUrl: draft.primaryUrl,
            backupUrls: backups,
            mediaType: typeSelect.value,
            notes: draft.notes || '',
            isPrivate: vaultEnabled ? vaultCheckbox.checked : false,
            isMorePrivate: (ghostUnlocked || draft.isMorePrivate) ? ghostCheckbox.checked : false,
            thumbnailDataUrl: croppedDataUrl,
            allowDuplicate: !updateExisting,
            updateExistingIfDuplicate: updateExisting
          }
        });

        if (!res?.ok) {
          throw new Error(res?.error || 'Could not save link');
        }

        const folderLabel =
          folderSelect.options[folderSelect.selectedIndex]?.textContent?.trim() || 'Folder';
        cleanup();
        showToast(
          updateExisting
            ? `Updated thumbnail on "${res.item?.title || 'link'}"`
            : `Saved to ${folderLabel}`
        );
      } catch (err) {
        errText.textContent = err?.message || 'Save failed';
        saveBtn.disabled = false;
        updateExistingBtn.disabled = false;
      }
    }

    updateExistingBtn.addEventListener('click', () => submitSave({ updateExisting: true }));
    shadow.getElementById('saveForm').addEventListener('submit', (e) => {
      e.preventDefault();
      submitSave({ updateExisting: false });
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === MSG_INIT) {
      launchOverlay(message);
    }
  });
})();
