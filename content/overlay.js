/**
 * Smart Palette — Ultra-Fast Shadow DOM Overlay Content Script (v5.6.0)
 * - Instant Frame-1 reveal with crisp 75ms GPU micro-snap (no wait-for-load delay)
 * - Parks a single warm iframe on the active tab for <16ms reopen on repeat shortcuts
 * - Immediately destroys/unmounts the iframe on tab switch (0 MB RAM on background tabs)
 */

(() => {
  const HOST_ID = 'smart-palette-extension-host';
  const INSTANCE_KEY = `${chrome.runtime?.id || 'ext'}:5.7.5`;
  const EXT_ORIGIN = (() => { try { return new URL(chrome.runtime.getURL('')).origin; } catch { return ''; } })();
  if (window.__WIN11_CMDPAL_INSTANCE__ === INSTANCE_KEY) return;
  // Clean up any stale overlay left over from a previous extension reload
  try {
    if (typeof window.__WIN11_CMDPAL_CLEANUP__ === 'function') window.__WIN11_CMDPAL_CLEANUP__();
    const staleHost = document.getElementById(HOST_ID) || document.getElementById('win11-cmdpal-extension-host');
    if (staleHost && staleHost.parentNode) staleHost.parentNode.removeChild(staleHost);
  } catch {
    // ignore
  }
  window.__WIN11_CMDPAL_INSTANCE__ = INSTANCE_KEY;
  let hostEl = null;
  let backdropEl = null;
  let iframeEl = null;
  let isOpen = false;
  let isClosing = false;
  let lastShortcutCloseAt = 0;
  let closeTimer = null;
  let previousActiveEl = null;
  let previousSelection = null;

  function saveHostFocus() {
    previousActiveEl = document.activeElement;
    previousSelection = null;
    if (
      previousActiveEl &&
      (previousActiveEl.tagName === 'INPUT' || previousActiveEl.tagName === 'TEXTAREA')
    ) {
      try {
        previousSelection = {
          start: previousActiveEl.selectionStart,
          end: previousActiveEl.selectionEnd,
        };
      } catch {
        previousSelection = null;
      }
    }
  }

  function restoreHostFocus() {
    if (previousActiveEl && typeof previousActiveEl.focus === 'function' && document.contains(previousActiveEl)) {
      try {
        previousActiveEl.focus({ preventScroll: true });
        if (previousSelection && typeof previousActiveEl.setSelectionRange === 'function') {
          previousActiveEl.setSelectionRange(previousSelection.start, previousSelection.end);
        }
      } catch {
        // ignore focus restoration failures
      }
    }
    previousActiveEl = null;
    previousSelection = null;
  }

  function mountShell(incognito, initialPreview, initialTheme) {
    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    hostEl.style.cssText =
      'all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; display: block !important; pointer-events: auto !important;';

    const shadow = hostEl.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
      }
      .backdrop {
        position: fixed;
        inset: 0;
        background: rgba(8, 10, 14, 0.34);
        display: flex;
        justify-content: center;
        align-items: flex-start;
        padding-top: min(12vh, 96px);
        box-sizing: border-box;
        opacity: 0;
        transition: opacity 0.095s cubic-bezier(0.16, 1, 0.3, 1);
        will-change: opacity;
      }
      .backdrop.ready {
        opacity: 1;
      }
      .backdrop.closing {
        opacity: 0;
        transition: opacity 0.065s ease-in;
      }
      @media (prefers-color-scheme: light) {
        .backdrop {
          background: rgba(15, 23, 42, 0.12);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .backdrop, .frame {
          animation: none !important;
          transition: none !important;
          opacity: 1 !important;
          transform: none !important;
        }
      }
      /* GPU-only translate3d + opacity glide (no scale() to avoid Skia backdrop-filter re-rasterization stutter) */
      .frame {
        width: min(748px, 94vw);
        height: min(540px, 78vh);
        border: none;
        border-radius: 12px;
        background: transparent;
        color-scheme: normal;
        contain: layout style;
        opacity: 0;
        transform: translate3d(0, -6px, 0);
        transition:
          opacity 0.1s cubic-bezier(0.16, 1, 0.3, 1),
          transform 0.11s cubic-bezier(0.16, 1, 0.3, 1);
        will-change: transform, opacity;
      }
      .frame.with-preview {
        width: min(928px, 95vw);
      }
      .frame.ready {
        opacity: 1;
        transform: translate3d(0, 0, 0);
      }
      .frame.closing {
        opacity: 0;
        transform: translate3d(0, -4px, 0);
        transition: opacity 0.065s ease-in, transform 0.065s ease-in;
      }
      .frame.animate-resize {
        transition:
          width 0.1s cubic-bezier(0.2, 0.9, 0.3, 1),
          opacity 0.075s ease-out,
          transform 0.08s ease-out;
      }
    `;

    backdropEl = document.createElement('div');
    backdropEl.className = 'backdrop';
    const handleBackdropDismiss = (e) => {
      if (e.target === backdropEl) {
        e.preventDefault();
        e.stopPropagation();
        closeOverlay(false, 'backdrop');
      }
    };
    backdropEl.addEventListener('pointerdown', handleBackdropDismiss);
    backdropEl.addEventListener('mousedown', handleBackdropDismiss);

    iframeEl = document.createElement('iframe');
    iframeEl.className = initialPreview ? 'frame with-preview' : 'frame';
    iframeEl.allow = 'clipboard-write';
    iframeEl.title = 'Smart Palette — Built by Revanna';
    const params = new URLSearchParams({
      mode: 'overlay',
      incognito: incognito ? '1' : '0',
      preview: initialPreview ? '1' : '0',
      theme: initialTheme || 'auto',
    });
    iframeEl.src = chrome.runtime.getURL(`popup/palette.html?${params.toString()}`);

    backdropEl.appendChild(iframeEl);
    shadow.appendChild(style);
    shadow.appendChild(backdropEl);

    const mountTarget = document.fullscreenElement || document.documentElement;
    mountTarget.appendChild(hostEl);

    iframeEl.addEventListener('load', () => {
      if (isOpen && iframeEl) {
        try {
          iframeEl.focus();
        } catch {
          // ignore
        }
      }
    });
  }

  function openOverlay(incognito = false, initialPreview = false, initialTheme = 'auto') {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
      isClosing = false;
    }

    if (isOpen && hostEl) {
      closeOverlay(false);
      return;
    }

    const reusingWarmShell = Boolean(hostEl && iframeEl && backdropEl && document.contains(hostEl));

    if (!reusingWarmShell) {
      teardownOverlay();
      saveHostFocus();
      mountShell(incognito, initialPreview, initialTheme);
    } else {
      saveHostFocus();
      // Instant <16ms warm wake on the same tab!
      iframeEl.classList.toggle('with-preview', Boolean(initialPreview));
      backdropEl.classList.remove('closing', 'ready');
      iframeEl.classList.remove('closing', 'ready');
      hostEl.style.setProperty('visibility', 'visible', 'important');
      hostEl.style.setProperty('pointer-events', 'auto', 'important');
    }

    isOpen = true;
    isClosing = false;
    window.addEventListener('keydown', captureKeydown, true);
    document.addEventListener('keydown', captureKeydown, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    // Beat 1 (Frame 0): Reveal the acrylic search shell immediately so typing works on the very first millisecond
    if (reusingWarmShell) {
      try {
        iframeEl.focus();
        iframeEl.contentWindow?.postMessage(
          { type: 'CMDPAL_WAKE', preview: Boolean(initialPreview) },
          '*'
        );
      } catch {}
    }
    requestAnimationFrame(() => {
      if (!isOpen || !iframeEl || !backdropEl) return;
      backdropEl.classList.add('ready');
      iframeEl.classList.add('ready');
      try { iframeEl.focus(); } catch {}
    });
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      teardownOverlay();
    }
  }

  function handleFullscreenChange() {
    if (isOpen || (hostEl && hostEl.style.visibility !== 'hidden')) {
      closeOverlay(false, 'fullscreen');
    }
  }

  function parkOverlay() {
    if (!hostEl) return;
    hostEl.style.setProperty('visibility', 'hidden', 'important');
    hostEl.style.setProperty('pointer-events', 'none', 'important');
    if (backdropEl) backdropEl.classList.remove('ready', 'closing');
    if (iframeEl) {
      iframeEl.classList.remove('ready', 'closing');
      try { iframeEl.blur(); } catch {}
    }
    isOpen = false;
    isClosing = false;
    if (document.visibilityState === 'visible') {
      try { window.focus(); } catch {}
      restoreHostFocus();
    } else {
      previousActiveEl = null;
      previousSelection = null;
    }
  }

  function teardownOverlay() {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    window.removeEventListener('keydown', captureKeydown, true);
    document.removeEventListener('keydown', captureKeydown, true);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
    if (hostEl && hostEl.parentNode) {
      hostEl.parentNode.removeChild(hostEl);
    }
    hostEl = null;
    backdropEl = null;
    iframeEl = null;
    isOpen = false;
    isClosing = false;
    if (document.visibilityState === 'visible') {
      restoreHostFocus();
    } else {
      previousActiveEl = null;
      previousSelection = null;
    }
  }

  function closeOverlay(destroy = false, reason = 'default') {
    if (reason === 'shortcut') {
      lastShortcutCloseAt = Date.now();
    }
    if (destroy) {
      teardownOverlay();
      return;
    }
    const hostVisible = Boolean(hostEl && hostEl.style.visibility !== 'hidden' && hostEl.style.display !== 'none');
    if (!isOpen && !hostVisible) return;
    if (isClosing) {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      parkOverlay();
      return;
    }
    window.removeEventListener('keydown', captureKeydown, true);

    if (!iframeEl || !backdropEl) {
      teardownOverlay();
      return;
    }

    isClosing = true;
    if (hostEl) hostEl.style.setProperty('pointer-events', 'none', 'important');
    backdropEl.classList.remove('ready');
    iframeEl.classList.remove('ready');
    backdropEl.classList.add('closing');
    iframeEl.classList.add('closing');
    closeTimer = setTimeout(() => {
      closeTimer = null;
      parkOverlay();
    }, 60);
  }

  function captureKeydown(e) {
    const hostVisible = Boolean(hostEl && hostEl.style.visibility !== 'hidden' && hostEl.style.display !== 'none');
    if (!isOpen && !hostVisible) return;
    const isShortcut = (e.ctrlKey || e.metaKey) && (e.key === ',' || e.code === 'Comma');
    if (e.key === 'Escape' || isShortcut) {
      e.preventDefault();
      e.stopPropagation();
      closeOverlay(false, isShortcut ? 'shortcut' : 'escape');
    }
  }

  // Direct <1ms channels from the palette iframe (atomic cold-boot reveal + instant close)
  function handleIframeMessage(e) {
    if (!e.data?.type) return;
    const fromFrame = Boolean(iframeEl && e.source === iframeEl.contentWindow);
    const fromExt = Boolean(EXT_ORIGIN && e.origin === EXT_ORIGIN);
    if (!fromFrame && !fromExt) return;
    if (e.data.type === 'CMDPAL_READY') {
      if (typeof window.__spRevealPending === 'function') window.__spRevealPending();
      return;
    }
    if (e.data.type === 'CMDPAL_CLOSE_REQUEST') {
      closeOverlay(false, e.data.reason || 'default');
    }
  }
  window.addEventListener('message', handleIframeMessage);
  window.__WIN11_CMDPAL_CLEANUP__ = () => {
    window.removeEventListener('message', handleIframeMessage);
    teardownOverlay();
  };

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'CMDPAL_TOGGLE') {
      if (isOpen) {
        closeOverlay(false, 'toggle');
      } else {
        // Prevent macOS/Windows bounce-reopen when keydown closed the overlay right before chrome.commands.onCommand fired
        if (Date.now() - lastShortcutCloseAt < 320) return;
        openOverlay(Boolean(msg.incognito), Boolean(msg.preview), msg.theme || 'auto');
      }
    } else if (msg.type === 'CMDPAL_CLOSE') {
      closeOverlay(false);
    } else if (msg.type === 'CMDPAL_DESTROY') {
      teardownOverlay();
    } else if (msg.type === 'CMDPAL_RESIZE' && iframeEl) {
      const nextPreview = Boolean(msg.preview);
      const currentlyPreview = iframeEl.classList.contains('with-preview');
      if (nextPreview !== currentlyPreview) {
        iframeEl.classList.add('animate-resize');
        iframeEl.classList.toggle('with-preview', nextPreview);
        setTimeout(() => {
          if (iframeEl) iframeEl.classList.remove('animate-resize');
        }, 120);
      }
    }
  });
})();
