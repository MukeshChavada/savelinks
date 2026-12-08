(() => {
  if (window.__SAVELINKS_TOAST_READY__) return;
  window.__SAVELINKS_TOAST_READY__ = true;

  const MSG_SHOW_TOAST = 'SAVELINKS_SHOW_TOAST';
  let hostEl = null;
  let listEl = null;

  function ensureContainer() {
    if (hostEl?.isConnected && listEl) return listEl;

    hostEl = document.createElement('div');
    hostEl.id = 'savelinks-toast-host';
    Object.assign(hostEl.style, {
      position: 'fixed',
      bottom: '22px',
      right: '22px',
      zIndex: '2147483647',
      pointerEvents: 'none'
    });

    const shadow = hostEl.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .list {
          display: flex;
          flex-direction: column;
          gap: 10px;
          align-items: flex-end;
          font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        }
        .card {
          width: 330px;
          max-width: calc(100vw - 36px);
          background: rgba(15, 23, 42, 0.96);
          backdrop-filter: blur(14px);
          border: 1px solid rgba(148, 163, 184, 0.3);
          border-radius: 13px;
          color: #f8fafc;
          padding: 12px 14px;
          display: flex;
          gap: 10px;
          align-items: flex-start;
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5);
          pointer-events: auto;
          position: relative;
          overflow: hidden;
          transform: translateY(18px);
          opacity: 0;
          transition: transform 0.25s ease, opacity 0.25s ease;
        }
        .card.show { transform: translateY(0); opacity: 1; }
        .card.warn { border-color: rgba(245, 158, 11, 0.55); }
        .card.err { border-color: rgba(239, 68, 68, 0.55); }
        .card.ok { border-color: rgba(56, 189, 248, 0.55); }
        .icon { font-size: 18px; line-height: 1.1; flex-shrink: 0; }
        .body { flex: 1; min-width: 0; }
        .title { font-size: 13px; font-weight: 700; margin-bottom: 2px; }
        .desc { font-size: 12px; color: #cbd5e1; line-height: 1.35; word-break: break-word; }
        .close {
          background: none;
          border: none;
          color: #94a3b8;
          cursor: pointer;
          font-size: 15px;
          line-height: 1;
          padding: 0 3px;
        }
        .close:hover { color: #fff; }
        .bar {
          position: absolute;
          left: 0;
          bottom: 0;
          height: 3px;
          width: 100%;
          background: linear-gradient(90deg, #6366f1, #06b6d4);
          transform-origin: left;
          animation: shrink 4.2s linear forwards;
        }
        .card.warn .bar { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
        .card.err .bar { background: #ef4444; }
        @keyframes shrink {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
      </style>
      <div class="list" id="list"></div>
    `;

    listEl = shadow.getElementById('list');
    document.documentElement.appendChild(hostEl);
    return listEl;
  }

  function showToast({ variant = 'ok', title = 'SaveLinks', message = '' } = {}) {
    const list = ensureContainer();
    const card = document.createElement('div');
    card.className = `card ${variant}`;

    const iconMap = { ok: '✅', warn: '⚠️', err: '❌', vault: '🔒' };
    const icon = document.createElement('span');
    icon.className = 'icon';
    icon.textContent = iconMap[variant] || '✅';

    const body = document.createElement('div');
    body.className = 'body';

    const titleEl = document.createElement('div');
    titleEl.className = 'title';
    titleEl.textContent = title;

    const descEl = document.createElement('div');
    descEl.className = 'desc';
    descEl.textContent = message;

    body.append(titleEl, descEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close';
    closeBtn.textContent = '×';

    const bar = document.createElement('div');
    bar.className = 'bar';

    card.append(icon, body, closeBtn, bar);
    list.appendChild(card);

    const dismiss = () => {
      card.classList.remove('show');
      setTimeout(() => {
        card.remove();
        if (!list.children.length && hostEl) {
          hostEl.remove();
          hostEl = null;
          listEl = null;
        }
      }, 260);
    };

    closeBtn.addEventListener('click', dismiss);
    requestAnimationFrame(() => card.classList.add('show'));
    setTimeout(dismiss, 4200);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === MSG_SHOW_TOAST) {
      showToast(message.toast || message);
    }
  });
})();
