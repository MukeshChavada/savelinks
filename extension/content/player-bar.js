(() => {
  if (window.__SAVELINKS_PLAYER_MOUNTED__) {
    window.__SAVELINKS_PLAYER_REFRESH__?.();
    return;
  }
  window.__SAVELINKS_PLAYER_MOUNTED__ = true;

  const MSG = {
    GET_STATE: 'SAVELINKS_PLAYER_GET_STATE',
    NEXT: 'SAVELINKS_PLAYER_NEXT',
    PREV: 'SAVELINKS_PLAYER_PREV',
    JUMP: 'SAVELINKS_PLAYER_JUMP',
    SWITCH_MIRROR: 'SAVELINKS_PLAYER_SWITCH_MIRROR',
    TOGGLE_BROKEN: 'SAVELINKS_PLAYER_TOGGLE_BROKEN',
    TOGGLE_LOOP: 'SAVELINKS_PLAYER_TOGGLE_LOOP',
    ADD_MIRROR: 'SAVELINKS_PLAYER_ADD_MIRROR',
    STOP: 'SAVELINKS_PLAYER_STOP',
    OPEN_LIBRARY: 'SAVELINKS_OPEN_LIBRARY',
    STATE_CHANGED: 'SAVELINKS_PLAYER_STATE_CHANGED'
  };

  const POS_KEY = 'playerBarPos';
  const MIN_KEY = 'playerBarMinimized';

  const host = document.createElement('div');
  host.id = 'savelinks-player-host';
  Object.assign(host.style, {
    position: 'fixed',
    zIndex: '2147483646',
    bottom: '18px',
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'none'
  });

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      * {
        box-sizing: border-box;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 10px;
        border-radius: 14px;
        background: rgba(11, 15, 25, 0.92);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border: 1px solid rgba(148, 163, 184, 0.28);
        box-shadow: 0 14px 38px rgba(0, 0, 0, 0.55);
        color: #f1f5f9;
        font-size: 12.5px;
        max-width: min(94vw, 760px);
        position: relative;
        user-select: none;
      }
      .bar.minimized {
        padding: 5px 8px;
        border-radius: 999px;
      }
      .drag {
        cursor: grab;
        color: #64748b;
        font-size: 14px;
        padding: 2px 3px;
        line-height: 1;
      }
      .drag:active { cursor: grabbing; color: #94a3b8; }
      .thumb {
        width: 30px;
        height: 30px;
        border-radius: 7px;
        object-fit: cover;
        border: 1px solid rgba(148, 163, 184, 0.25);
        flex-shrink: 0;
      }
      .info {
        display: flex;
        flex-direction: column;
        min-width: 110px;
        max-width: 240px;
        gap: 1px;
      }
      .meta-row {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 10.5px;
        color: #94a3b8;
      }
      .folder-tag {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 120px;
      }
      .count-pill {
        color: #38bdf8;
        font-weight: 700;
        flex-shrink: 0;
      }
      .title {
        font-size: 12.5px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: #f8fafc;
      }
      .title.broken {
        color: #fca5a5;
        text-decoration: line-through;
      }
      .controls {
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .btn {
        border: 1px solid rgba(148, 163, 184, 0.25);
        background: rgba(30, 41, 59, 0.9);
        color: #f1f5f9;
        border-radius: 9px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        line-height: 1.1;
      }
      .btn:hover { background: rgba(51, 65, 85, 0.95); border-color: #818cf8; }
      .btn.primary {
        background: linear-gradient(135deg, #6366f1, #06b6d4);
        border-color: transparent;
        color: #fff;
      }
      .btn.primary:hover { filter: brightness(1.1); }
      .btn.icon { padding: 6px 8px; }
      .btn.active-warn {
        background: rgba(239, 68, 68, 0.22);
        border-color: rgba(248, 113, 113, 0.65);
        color: #fca5a5;
      }
      .btn.active-loop {
        border-color: rgba(56, 189, 248, 0.65);
        color: #38bdf8;
      }
      .btn.close:hover {
        background: rgba(239, 68, 68, 0.25);
        border-color: #f87171;
        color: #fca5a5;
      }
      .hidden { display: none !important; }

      .popover {
        position: absolute;
        bottom: calc(100% + 8px);
        right: 36px;
        width: 285px;
        background: #0f172a;
        border: 1px solid rgba(148, 163, 184, 0.3);
        border-radius: 12px;
        padding: 10px;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6);
        display: none;
        flex-direction: column;
        gap: 6px;
      }
      .popover.open { display: flex; }
      .pop-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 11.5px;
        font-weight: 700;
        color: #94a3b8;
      }
      .mirror-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 6px 8px;
        border-radius: 8px;
        background: #1e293b;
        border: 1px solid transparent;
        color: #e2e8f0;
        font-size: 12px;
        cursor: pointer;
        text-align: left;
      }
      .mirror-item:hover { border-color: #6366f1; }
      .mirror-item.current { border-color: #38bdf8; background: rgba(56, 189, 248, 0.12); }
      .mirror-item.broken { color: #fca5a5; }
      .mirror-url {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        flex: 1;
      }
      .add-mirror-form {
        display: flex;
        gap: 5px;
        margin-top: 4px;
      }
      .add-mirror-form input {
        flex: 1;
        background: #1e293b;
        border: 1px solid rgba(148, 163, 184, 0.3);
        color: #f8fafc;
        border-radius: 7px;
        padding: 5px 8px;
        font-size: 11.5px;
        outline: none;
      }
      .add-mirror-form input:focus { border-color: #6366f1; }
    </style>

    <div class="bar" id="bar">
      <span class="drag" id="dragHandle" title="Drag player bar">⋮⋮</span>
      <img class="thumb hidden" id="thumbImg" alt="" />
      <div class="info" id="infoBox">
        <div class="meta-row">
          <span class="folder-tag" id="folderTag">Folder</span>
          <span class="count-pill" id="countPill">1 / 1</span>
        </div>
        <div class="title" id="titleText">Loading...</div>
      </div>

      <div class="controls">
        <button class="btn" id="prevBtn" type="button" title="Previous link (Alt+Shift+Left)">⏮ Prev</button>
        <button class="btn primary" id="nextBtn" type="button" title="Next link (Alt+Shift+Right)">Next ⏭</button>
        <button class="btn" id="mirrorBtn" type="button" title="Switch or add backup mirror link">↻ Mirrors</button>
        <button class="btn icon" id="brokenBtn" type="button" title="Flag active link broken/working">⚠</button>
        <button class="btn icon" id="loopBtn" type="button" title="Toggle loop folder">🔁</button>
        <button class="btn icon" id="libBtn" type="button" title="Open Full Library">🗂</button>
        <button class="btn icon" id="minBtn" type="button" title="Minimize / Expand">−</button>
        <button class="btn icon close" id="stopBtn" type="button" title="Stop Link Player">✕</button>
      </div>

      <div class="popover" id="mirrorPopover">
        <div class="pop-head">
          <span>Links for this item</span>
          <button class="btn icon" id="closePopoverBtn" type="button">✕</button>
        </div>
        <div id="mirrorItemsList"></div>
        <form class="add-mirror-form" id="addMirrorForm">
          <input id="addMirrorInput" type="url" placeholder="Add backup URL..." required />
          <button class="btn primary" type="submit">+</button>
        </form>
      </div>
    </div>
  `;

  const bar = shadow.getElementById('bar');
  const dragHandle = shadow.getElementById('dragHandle');
  const thumbImg = shadow.getElementById('thumbImg');
  const infoBox = shadow.getElementById('infoBox');
  const folderTag = shadow.getElementById('folderTag');
  const countPill = shadow.getElementById('countPill');
  const titleText = shadow.getElementById('titleText');
  const prevBtn = shadow.getElementById('prevBtn');
  const nextBtn = shadow.getElementById('nextBtn');
  const mirrorBtn = shadow.getElementById('mirrorBtn');
  const brokenBtn = shadow.getElementById('brokenBtn');
  const loopBtn = shadow.getElementById('loopBtn');
  const libBtn = shadow.getElementById('libBtn');
  const minBtn = shadow.getElementById('minBtn');
  const stopBtn = shadow.getElementById('stopBtn');
  const mirrorPopover = shadow.getElementById('mirrorPopover');
  const mirrorItemsList = shadow.getElementById('mirrorItemsList');
  const closePopoverBtn = shadow.getElementById('closePopoverBtn');
  const addMirrorForm = shadow.getElementById('addMirrorForm');
  const addMirrorInput = shadow.getElementById('addMirrorInput');

  let currentState = null;
  let minimized = false;

  function mountHost() {
    if (!host.isConnected && document.documentElement) {
      document.documentElement.appendChild(host);
    }
  }

  function applySavedPosition() {
    chrome.storage?.local?.get([POS_KEY, MIN_KEY], (res) => {
      if (res?.[POS_KEY] && typeof res[POS_KEY].left === 'number' && typeof res[POS_KEY].top === 'number') {
        const clampedLeft = Math.max(8, Math.min(window.innerWidth - 180, res[POS_KEY].left));
        const clampedTop = Math.max(8, Math.min(window.innerHeight - 60, res[POS_KEY].top));
        host.style.left = `${clampedLeft}px`;
        host.style.top = `${clampedTop}px`;
        host.style.bottom = 'auto';
        host.style.transform = 'none';
      }
      minimized = Boolean(res?.[MIN_KEY]);
      applyMinimizedUi();
    });
  }

  function applyMinimizedUi() {
    bar.classList.toggle('minimized', minimized);
    infoBox.classList.toggle('hidden', minimized);
    thumbImg.classList.toggle('hidden', minimized || !currentState?.currentItem?.thumbnailDataUrl);
    mirrorBtn.classList.toggle('hidden', minimized);
    brokenBtn.classList.toggle('hidden', minimized);
    loopBtn.classList.toggle('hidden', minimized);
    libBtn.classList.toggle('hidden', minimized);
    minBtn.textContent = minimized ? '▢' : '−';
    minBtn.title = minimized ? 'Expand Player Bar' : 'Minimize Player Bar';
    if (minimized) mirrorPopover.classList.remove('open');
  }

  function renderMirrorPopover(state) {
    mirrorItemsList.innerHTML = '';
    const urls = state.allUrls || [];
    const activeIdx = state.activeEntry?.index ?? 0;

    for (const entry of urls) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mirror-item ${entry.index === activeIdx ? 'current' : ''} ${
        entry.status === 'broken' ? 'broken' : ''
      }`;
      const labelSpan = document.createElement('strong');
      labelSpan.textContent = entry.label;
      const urlSpan = document.createElement('span');
      urlSpan.className = 'mirror-url';
      urlSpan.textContent = entry.url;
      btn.append(labelSpan, urlSpan);

      btn.addEventListener('click', async () => {
        mirrorPopover.classList.remove('open');
        await chrome.runtime.sendMessage({
          type: MSG.SWITCH_MIRROR,
          targetIndex: entry.index
        });
      });
      mirrorItemsList.appendChild(btn);
    }
  }

  function renderState(state) {
    currentState = state;
    if (!state?.active || !state.currentItem) {
      host.style.display = 'none';
      mirrorPopover.classList.remove('open');
      return;
    }

    mountHost();
    host.style.display = 'block';

    const item = state.currentItem;
    folderTag.textContent = state.folderName || 'Queue';
    countPill.textContent = `${state.currentIndex + 1} / ${state.total}`;

    const activeLabel = state.activeEntry?.label || 'Primary';
    titleText.textContent =
      (state.allUrls?.length || 1) > 1 ? `${item.title} • ${activeLabel}` : item.title;
    titleText.title = `${item.title}\n${state.activeEntry?.url || item.primaryUrl}`;

    const isBroken = state.activeEntry?.status === 'broken';
    titleText.classList.toggle('broken', isBroken);
    brokenBtn.classList.toggle('active-warn', isBroken);
    loopBtn.classList.toggle('active-loop', Boolean(state.loop));

    if (item.thumbnailDataUrl && !minimized) {
      thumbImg.src = item.thumbnailDataUrl;
      thumbImg.classList.remove('hidden');
    } else {
      thumbImg.classList.add('hidden');
    }

    const totalUrls = state.allUrls?.length || 1;
    const activeNum = (state.activeEntry?.index || 0) + 1;
    mirrorBtn.textContent = totalUrls > 1 ? `↻ ${activeNum}/${totalUrls}` : '↻ +Mirror';

    applyMinimizedUi();
    renderMirrorPopover(state);
  }

  // Dragging logic
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;

  dragHandle.addEventListener('mousedown', (e) => {
    isDragging = true;
    const rect = host.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    host.style.left = `${rect.left}px`;
    host.style.top = `${rect.top}px`;
    host.style.bottom = 'auto';
    host.style.transform = 'none';
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const left = Math.max(4, Math.min(window.innerWidth - 140, e.clientX - offsetX));
    const top = Math.max(4, Math.min(window.innerHeight - 50, e.clientY - offsetY));
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
  });

  window.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    const rect = host.getBoundingClientRect();
    chrome.storage?.local?.set({
      [POS_KEY]: { left: Math.round(rect.left), top: Math.round(rect.top) }
    });
  });

  prevBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.PREV }));
  nextBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.NEXT }));
  brokenBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.TOGGLE_BROKEN }));
  loopBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.TOGGLE_LOOP }));
  libBtn.addEventListener('click', () =>
    chrome.runtime.sendMessage({
      type: MSG.OPEN_LIBRARY,
      folderId: currentState?.folderId || null
    })
  );
  stopBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.STOP }));

  minBtn.addEventListener('click', () => {
    minimized = !minimized;
    chrome.storage?.local?.set({ [MIN_KEY]: minimized });
    applyMinimizedUi();
  });

  mirrorBtn.addEventListener('click', () => {
    mirrorPopover.classList.toggle('open');
  });

  closePopoverBtn.addEventListener('click', () => {
    mirrorPopover.classList.remove('open');
  });

  addMirrorForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = addMirrorInput.value.trim();
    if (!url) return;
    const res = await chrome.runtime.sendMessage({
      type: MSG.ADD_MIRROR,
      url
    });
    if (res?.ok) {
      addMirrorInput.value = '';
      renderState(res.playerState);
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === MSG.STATE_CHANGED) {
      renderState(message.playerState);
    }
  });

  async function refresh() {
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.GET_STATE });
      if (res?.ok) renderState(res.playerState);
    } catch {
      // Extension context invalidated
    }
  }

  window.__SAVELINKS_PLAYER_REFRESH__ = refresh;
  applySavedPosition();
  refresh();
})();
