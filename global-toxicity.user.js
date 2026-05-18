// ==UserScript==
// @name         Global Toxicity - Torn Global XID Collector
// @namespace    https://greasyfork.org/users/loneblackbear
// @version      1.1.0
// @description  Tongue-in-cheek Torn Global chat XID collector. Saves visible Global chat player XIDs locally and exports a comma-delimited list for YATA.
// @author       LoneBlackBear / ChatGPT
// @match        https://www.torn.com/*
// @grant        GM_setClipboard
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const SCRIPT_NAME = 'Global Toxicity';
  const STORAGE_KEY = 'global_toxicity_xids_v1';
  const SETTINGS_KEY = 'global_toxicity_settings_v1';
  const SCAN_INTERVAL_MS = 20000; // gentle fallback scan; Torn-friendly, no server polling

  const DEFAULT_SETTINGS = {
    paused: false,
    panelOpen: false,
    buttonPos: null,
  };

  let panelEl = null;
  let buttonEl = null;
  let observer = null;
  let scanTimer = null;
  let lastCount = 0;
  let suppressNextClick = false;

  function loadSettings() {
    try {
      return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
    } catch (_) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function getXids() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.from(new Set(raw.map(String).filter(isValidXid))).sort((a, b) => Number(a) - Number(b));
    } catch (_) {
      return [];
    }
  }

  function saveXids(xids) {
    const clean = Array.from(new Set(xids.map(String).filter(isValidXid))).sort((a, b) => Number(a) - Number(b));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    lastCount = clean.length;
    updateUI();
  }

  function isValidXid(xid) {
    return /^\d{2,10}$/.test(String(xid || ''));
  }

  function extractXidFromHref(href) {
    if (!href) return null;
    const patterns = [
      /profiles\.php\?XID=(\d+)/i,
      /XID=(\d+)/i,
      /\/profiles\.php#\/?p=profile&XID=(\d+)/i,
      /player=(\d+)/i,
    ];
    for (const pattern of patterns) {
      const match = String(href).match(pattern);
      if (match && isValidXid(match[1])) return match[1];
    }
    return null;
  }

  function looksLikeGlobalChatNode(node) {
    if (!node || node.nodeType !== 1) return false;
    const text = (node.textContent || '').toLowerCase();
    const cls = (node.className || '').toString().toLowerCase();
    const id = (node.id || '').toLowerCase();
    return (
      text.includes('global') ||
      cls.includes('global') ||
      id.includes('global') ||
      cls.includes('chat') ||
      id.includes('chat')
    );
  }

  function findLikelyGlobalContainers() {
    const candidates = Array.from(document.querySelectorAll([
      '[class*="global" i]',
      '[id*="global" i]',
      '[class*="chat" i]',
      '[id*="chat" i]',
      '[aria-label*="global" i]',
      '[title*="global" i]'
    ].join(',')));

    const filtered = candidates.filter(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 40) return false;
      return looksLikeGlobalChatNode(el);
    });

    return filtered.length ? filtered : [document.body];
  }

  function scanForXids() {
    const settings = loadSettings();
    if (settings.paused) return 0;

    const current = new Set(getXids());
    const before = current.size;
    const containers = findLikelyGlobalContainers();

    for (const container of containers) {
      const links = container.querySelectorAll('a[href*="profiles.php"], a[href*="XID="], a[href*="player="]');
      for (const link of links) {
        const xid = extractXidFromHref(link.getAttribute('href')) || extractXidFromHref(link.href);
        if (xid) current.add(xid);
      }
    }

    if (current.size !== before) saveXids(Array.from(current));
    return current.size - before;
  }

  function copyText(text) {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(text, 'text');
      toast('Copied XID list to clipboard.');
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => toast('Copied XID list to clipboard.'),
      () => fallbackCopy(text)
    );
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast('Copied XID list to clipboard.');
    } catch (_) {
      toast('Copy failed. Select the text manually.');
    }
    ta.remove();
  }

  function injectStyles() {
    if (document.getElementById('gtx-style')) return;
    const style = document.createElement('style');
    style.id = 'gtx-style';
    style.textContent = `
      #gtx-button {
        position: fixed;
        right: 18px;
        bottom: 92px;
        z-index: 999999;
        padding: 8px 12px;
        border: 1px solid #36f5c7;
        border-radius: 10px;
        background: linear-gradient(180deg, #071714, #03100d);
        color: #baffef;
        font: 700 12px Arial, sans-serif;
        box-shadow: 0 0 14px rgba(54,245,199,.35), inset 0 0 10px rgba(54,245,199,.12);
        cursor: move;
        letter-spacing: .4px;
        user-select: none;
        touch-action: none;
      }
      #gtx-button:hover { filter: brightness(1.18); }
      #gtx-panel {
        position: fixed;
        right: 18px;
        bottom: 135px;
        width: 360px;
        max-width: calc(100vw - 36px);
        z-index: 999999;
        border: 1px solid #36f5c7;
        border-radius: 14px;
        background: rgba(3, 15, 14, .96);
        color: #d9fff7;
        box-shadow: 0 0 24px rgba(54,245,199,.32), inset 0 0 18px rgba(54,245,199,.08);
        font-family: Arial, sans-serif;
        overflow: hidden;
      }
      #gtx-panel.gtx-hidden { display: none; }
      .gtx-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 12px;
        background: linear-gradient(90deg, rgba(54,245,199,.18), rgba(54,245,199,.04));
        border-bottom: 1px solid rgba(54,245,199,.35);
      }
      .gtx-title { font-weight: 800; font-size: 14px; letter-spacing: .6px; }
      .gtx-sub { font-size: 11px; opacity: .8; margin-top: 2px; }
      .gtx-close {
        border: 1px solid rgba(54,245,199,.45);
        background: #061c18;
        color: #d9fff7;
        border-radius: 8px;
        cursor: pointer;
        padding: 3px 8px;
      }
      .gtx-body { padding: 12px; }
      .gtx-stats {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        margin-bottom: 10px;
      }
      .gtx-stat {
        border: 1px solid rgba(54,245,199,.24);
        border-radius: 10px;
        padding: 8px;
        background: rgba(54,245,199,.05);
      }
      .gtx-label { font-size: 10px; opacity: .75; text-transform: uppercase; }
      .gtx-value { font-size: 18px; font-weight: 800; margin-top: 2px; }
      #gtx-output {
        width: 100%;
        height: 110px;
        box-sizing: border-box;
        border: 1px solid rgba(54,245,199,.35);
        border-radius: 10px;
        background: #020b09;
        color: #cffff7;
        padding: 8px;
        resize: vertical;
        font: 12px Consolas, Monaco, monospace;
      }
      .gtx-actions {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 8px;
        margin-top: 10px;
      }
      .gtx-actions button {
        border: 1px solid rgba(54,245,199,.45);
        border-radius: 10px;
        background: #06221d;
        color: #d9fff7;
        cursor: pointer;
        padding: 8px 6px;
        font-weight: 700;
        font-size: 12px;
      }
      .gtx-actions button:hover { filter: brightness(1.2); }
      .gtx-note {
        margin-top: 10px;
        font-size: 11px;
        opacity: .72;
        line-height: 1.35;
      }
      #gtx-toast {
        position: fixed;
        right: 18px;
        bottom: 55px;
        z-index: 1000000;
        background: #061c18;
        color: #d9fff7;
        border: 1px solid rgba(54,245,199,.45);
        border-radius: 10px;
        padding: 8px 12px;
        box-shadow: 0 0 18px rgba(54,245,199,.25);
        font: 12px Arial, sans-serif;
      }
    `;
    document.head.appendChild(style);
  }

  function createButton() {
    if (buttonEl || document.getElementById('gtx-button')) return;
    buttonEl = document.createElement('button');
    buttonEl.id = 'gtx-button';
    buttonEl.type = 'button';
    buttonEl.textContent = 'Toxic';
    buttonEl.title = 'Click to open. Drag to move.';
    applySavedButtonPosition();
    buttonEl.addEventListener('pointerdown', startButtonMove);
    buttonEl.addEventListener('click', (event) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      togglePanel();
    });
    document.body.appendChild(buttonEl);
  }


  function applySavedButtonPosition() {
    const settings = loadSettings();
    const pos = settings.buttonPos;
    if (!buttonEl || !pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') return;
    const safeLeft = Math.max(4, Math.min(window.innerWidth - 70, pos.left));
    const safeTop = Math.max(4, Math.min(window.innerHeight - 34, pos.top));
    buttonEl.style.left = `${safeLeft}px`;
    buttonEl.style.top = `${safeTop}px`;
    buttonEl.style.right = 'auto';
    buttonEl.style.bottom = 'auto';
  }

  function saveButtonPosition(left, top) {
    const settings = loadSettings();
    settings.buttonPos = { left, top };
    saveSettings(settings);
  }

  function startButtonMove(event) {
    if (!buttonEl || event.button !== 0) return;
    const rect = buttonEl.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    let moved = false;

    buttonEl.setPointerCapture?.(event.pointerId);

    function moveButton(moveEvent) {
      const left = Math.max(4, Math.min(window.innerWidth - rect.width - 4, moveEvent.clientX - offsetX));
      const top = Math.max(4, Math.min(window.innerHeight - rect.height - 4, moveEvent.clientY - offsetY));
      const dx = Math.abs(left - rect.left);
      const dy = Math.abs(top - rect.top);
      if (dx > 3 || dy > 3) moved = true;
      buttonEl.style.left = `${left}px`;
      buttonEl.style.top = `${top}px`;
      buttonEl.style.right = 'auto';
      buttonEl.style.bottom = 'auto';
    }

    function stopButtonMove(upEvent) {
      buttonEl.removeEventListener('pointermove', moveButton);
      buttonEl.removeEventListener('pointerup', stopButtonMove);
      buttonEl.removeEventListener('pointercancel', stopButtonMove);
      buttonEl.releasePointerCapture?.(event.pointerId);
      if (moved) {
        const finalRect = buttonEl.getBoundingClientRect();
        saveButtonPosition(finalRect.left, finalRect.top);
        suppressNextClick = true;
        toast('Toxic button position saved.');
      }
    }

    buttonEl.addEventListener('pointermove', moveButton);
    buttonEl.addEventListener('pointerup', stopButtonMove);
    buttonEl.addEventListener('pointercancel', stopButtonMove);
  }


  function createPanel() {
    if (panelEl || document.getElementById('gtx-panel')) return;
    panelEl = document.createElement('div');
    panelEl.id = 'gtx-panel';
    panelEl.className = loadSettings().panelOpen ? '' : 'gtx-hidden';
    panelEl.innerHTML = `
      <div class="gtx-head">
        <div>
          <div class="gtx-title">${SCRIPT_NAME}</div>
          <div class="gtx-sub">Global chat XID collector for YATA exports</div>
        </div>
        <button class="gtx-close" type="button">×</button>
      </div>
      <div class="gtx-body">
        <div class="gtx-stats">
          <div class="gtx-stat"><div class="gtx-label">Collected</div><div class="gtx-value" id="gtx-count">0</div></div>
          <div class="gtx-stat"><div class="gtx-label">Scanner</div><div class="gtx-value" id="gtx-state">ON</div></div>
        </div>
        <textarea id="gtx-output" spellcheck="false"></textarea>
        <div class="gtx-actions">
          <button type="button" id="gtx-copy">Copy</button>
          <button type="button" id="gtx-pause">Pause</button>
          <button type="button" id="gtx-clear">Clear</button>
        </div>
        <div class="gtx-note">Open Global chat and let messages appear. New visible player XIDs are added automatically, with no duplicates.</div>
      </div>
    `;
    document.body.appendChild(panelEl);

    panelEl.querySelector('.gtx-close').addEventListener('click', () => setPanelOpen(false));
    panelEl.querySelector('#gtx-copy').addEventListener('click', () => copyText(getXids().join(',')));
    panelEl.querySelector('#gtx-pause').addEventListener('click', togglePause);
    panelEl.querySelector('#gtx-clear').addEventListener('click', clearList);
    panelEl.querySelector('#gtx-output').addEventListener('input', importFromTextarea);
    updateUI();
  }

  function setPanelOpen(open) {
    const settings = loadSettings();
    settings.panelOpen = !!open;
    saveSettings(settings);
    if (panelEl) panelEl.classList.toggle('gtx-hidden', !open);
    if (open) {
      scanForXids();
      updateUI();
    }
  }

  function togglePanel() {
    const isOpen = panelEl && !panelEl.classList.contains('gtx-hidden');
    setPanelOpen(!isOpen);
  }

  function togglePause() {
    const settings = loadSettings();
    settings.paused = !settings.paused;
    saveSettings(settings);
    updateUI();
    toast(settings.paused ? 'Scanner paused.' : 'Scanner resumed.');
  }

  function clearList() {
    const confirmed = confirm('Clear all saved Global Toxicity XIDs?');
    if (!confirmed) return;
    saveXids([]);
    toast('Saved XID list cleared.');
  }

  function importFromTextarea() {
    const out = document.getElementById('gtx-output');
    if (!out) return;
    const matches = out.value.match(/\d{2,10}/g) || [];
    saveXids(matches);
  }

  function updateUI() {
    const xids = getXids();
    const settings = loadSettings();
    if (buttonEl) buttonEl.textContent = `Toxic ${xids.length ? '(' + xids.length + ')' : ''}`;
    if (!panelEl) return;
    const count = panelEl.querySelector('#gtx-count');
    const state = panelEl.querySelector('#gtx-state');
    const pause = panelEl.querySelector('#gtx-pause');
    const output = panelEl.querySelector('#gtx-output');
    if (count) count.textContent = String(xids.length);
    if (state) state.textContent = settings.paused ? 'OFF' : 'ON';
    if (pause) pause.textContent = settings.paused ? 'Resume' : 'Pause';
    if (output && document.activeElement !== output) output.value = xids.join(',');
  }

  function toast(message) {
    const old = document.getElementById('gtx-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'gtx-toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  function startObserver() {
    if (observer) observer.disconnect();
    observer = new MutationObserver((mutations) => {
      const settings = loadSettings();
      if (settings.paused) return;
      let shouldScan = false;
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1 && looksLikeGlobalChatNode(node)) {
            shouldScan = true;
            break;
          }
        }
        if (shouldScan) break;
      }
      if (shouldScan) scanForXids();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function boot() {
    if (!document.body) return setTimeout(boot, 500);
    injectStyles();
    createButton();
    createPanel();
    scanForXids();
    startObserver();
    window.addEventListener('resize', applySavedButtonPosition);
    if (scanTimer) clearInterval(scanTimer);
    scanTimer = setInterval(scanForXids, SCAN_INTERVAL_MS);
  }

  boot();
})();
