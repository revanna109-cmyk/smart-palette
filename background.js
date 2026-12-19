/**
 * Smart Palette — Background Service Worker (v5.6.0)
 * - Frameless toolbar popup fallback (chrome.action.openPopup) on restricted pages (no OS title bar!)
 * - Clean deduplicated History (keeps only the latest URL per normalized page/title, combines visit counts)
 * - Client Workspaces (save, switch, open in new window, update, delete)
 * - One-keystroke Current-Page SEO Snapshot & Audit tools (PageSpeed, Rich Results, site:, robots.txt, sitemap.xml)
 * - Sleep Inactive Tabs (chrome.tabs.discard) to free RAM
 * - Live Google Autocomplete, Recently Closed Tabs, and Downloads
 */

const RESTRICTED_PREFIXES = [
  'chrome://',
  'brave://',
  'chrome-extension://',
  'chrome-search://',
  'edge://',
  'about:',
  'moz-extension://',
  'devtools://',
  'view-source:',
  'file://',
  'https://chromewebstore.google.com',
  'https://chrome.google.com/webstore',
  'https://microsoftedge.microsoft.com/addons',
  'https://addons.mozilla.org',
];

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'dclid', 'msclkid', 'mc_cid', 'mc_eid',
  'pli', 'authuser', 'usp', 'ved', 'ei', 'oq', 'gs_lcrp', 'sourceid', 'ie', 'sclient',
  'ref', 'ref_src', 'ref_url', 'si', 'feature',
]);

const TAB_GROUP_COLORS = {
  grey: '#9aa0a6',
  blue: '#60cdff',
  red: '#ff7b7b',
  yellow: '#fce100',
  green: '#6ccb5f',
  pink: '#f472b6',
  purple: '#c084fc',
  cyan: '#22d3ee',
  orange: '#fb923c',
};

let mruTabIds = [];
let fallbackWindowId = null;
let toggleInFlight = false;
let lastShortcutCloseAt = 0;
let cachedUiPrefs = null;
let cachedDownloads = null;
let cachedDownloadsAt = 0;
let cachedClosedRaw = null;
let cachedClosedAt = 0;
const SHORT_CACHE_TTL_MS = 15000;
let prefetchedFastData = null;
let cachedSafeModeCfg = null;

chrome.storage?.onChanged?.addListener?.((changes, area) => {
  if (area !== 'local') return;
  if (changes.cmdpalPreview || changes.cmdpalThemeMode) {
    cachedUiPrefs = {
      preview: changes.cmdpalPreview ? Boolean(changes.cmdpalPreview.newValue) : Boolean(cachedUiPrefs?.preview),
      theme: changes.cmdpalThemeMode ? (changes.cmdpalThemeMode.newValue || 'auto') : (cachedUiPrefs?.theme || 'auto'),
    };
  }
  if (changes.cmdpalSafeMode) {
    cachedSafeModeCfg = null;
  }
});
let lastOverlayTabId = null;
let cachedBookmarks = null;
let cachedBookmarksAt = 0;
let cachedHistoryRaw = null;
let cachedHistoryAt = 0;
const STATIC_CACHE_TTL_MS = 20000;

// === LIGHTWEIGHT ACTIVE TAB DWELL TIME TRACKER (Incognito-safe) ===
let activeDwell = { tabId: null, urlKey: '', startedAt: 0 };
let dwellStatsCache = null;

async function ensureDwellCache() {
  if (dwellStatsCache) return dwellStatsCache;
  try {
    const s = await chrome.storage.local.get(['cmdpalDwellStats']);
    dwellStatsCache = s.cmdpalDwellStats && typeof s.cmdpalDwellStats === 'object' ? s.cmdpalDwellStats : {};
  } catch {
    dwellStatsCache = {};
  }
  return dwellStatsCache;
}

async function flushDwell(reason = '') {
  if (!activeDwell.urlKey || !activeDwell.startedAt) return;
  const elapsed = Math.min(Date.now() - activeDwell.startedAt, 2 * 60 * 60 * 1000);
  const key = activeDwell.urlKey;
  activeDwell.startedAt = reason === 'keep' ? Date.now() : 0;
  if (reason !== 'keep') {
    activeDwell.tabId = null;
    activeDwell.urlKey = '';
  }
  if (elapsed < 3000) return; // ignore brief <3s tab flips
  const stats = await ensureDwellCache();
  const prev = stats[key] || { totalMs: 0, lastMs: 0, lastAt: 0 };
  stats[key] = {
    totalMs: (prev.totalMs || 0) + elapsed,
    lastMs: elapsed,
    lastAt: Date.now(),
  };
  // Cap map size at 400 most-recent pages
  const entries = Object.entries(stats);
  if (entries.length > 420) {
    entries.sort((a, b) => (b[1].lastAt || 0) - (a[1].lastAt || 0));
    dwellStatsCache = Object.fromEntries(entries.slice(0, 350));
  }
  chrome.storage.local.set({ cmdpalDwellStats: dwellStatsCache }).catch(() => {});
}


// --- Personalization Engine: Cold-Start Routine Miner & Live Next-Tab Transitions (v5.2.0) ---
let transitionsCache = null;
let lastTransition = { key: '', host: '', at: 0 };
let profileMineRunning = false;

function getTimeBucketKey(ts = Date.now()) {
  const d = new Date(ts);
  const day = d.getDay();
  const isWe = day === 0 || day === 6;
  const h = d.getHours();
  const slot = h >= 6 && h < 11 ? 'morning' : h >= 11 && h < 16 ? 'workday' : h >= 16 && h < 21 ? 'evening' : 'night';
  return `${isWe ? 'we' : 'wd'}-${slot}`;
}

function getHostFromKey(urlKey) {
  if (!urlKey) return '';
  return urlKey.split('/')[0] || '';
}

async function ensureTransitionsCache() {
  if (transitionsCache) return transitionsCache;
  try {
    const s = await chrome.storage.local.get(['cmdpalTransitions']);
    transitionsCache = s.cmdpalTransitions && typeof s.cmdpalTransitions === 'object' ? s.cmdpalTransitions : {};
  } catch {
    transitionsCache = {};
  }
  return transitionsCache;
}

async function recordTabTransition(fromHost, toKey) {
  if (!fromHost || !toKey) return;
  const toHost = getHostFromKey(toKey);
  if (!toHost || fromHost === toHost) return;
  const map = await ensureTransitionsCache();
  const now = Date.now();
  const targets = map[fromHost] || {};
  const prev = targets[toKey] || { count: 0, lastAt: 0 };
  targets[toKey] = { count: Math.min((prev.count || 0) + 1, 50), lastAt: now };
  const tEntries = Object.entries(targets).sort((a, b) => (b[1].count || 0) - (a[1].count || 0) || (b[1].lastAt || 0) - (a[1].lastAt || 0));
  map[fromHost] = Object.fromEntries(tEntries.slice(0, 6));
  const hostEntries = Object.entries(map);
  if (hostEntries.length > 130) {
    hostEntries.sort((a, b) => {
      const maxA = Math.max(...Object.values(a[1]).map((v) => v.lastAt || 0), 0);
      const maxB = Math.max(...Object.values(b[1]).map((v) => v.lastAt || 0), 0);
      return maxB - maxA;
    });
    transitionsCache = Object.fromEntries(hostEntries.slice(0, 110));
  }
  chrome.storage.local.set({ cmdpalTransitions: transitionsCache }).catch(() => {});
}

async function mineColdStartProfile(force = false) {
  if (profileMineRunning) return;
  profileMineRunning = true;
  try {
    const stored = await chrome.storage.local.get(['cmdpalProfile']);
    const existing = stored?.cmdpalProfile;
    if (!force && existing?.updatedAt && Date.now() - existing.updatedAt < 30 * 60 * 1000) {
      return;
    }
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const items = await chrome.history.search({ text: '', startTime: thirtyDaysAgo, maxResults: 180 });
    const clean = items
      .filter((h) => h.url && !isNoisyHistoryUrl(h.url))
      .sort((a, b) => ((b.visitCount || 1) * 3 + (b.typedCount || 0) * 5) - ((a.visitCount || 1) * 3 + (a.typedCount || 0) * 5))
      .slice(0, 45);

    const buckets = {};
    const visitTimeline = [];
    await Promise.all(
      clean.map(async (h) => {
        const key = getHistoryDedupeKey(h.url);
        if (!key) return;
        try {
          const visits = await chrome.history.getVisits({ url: h.url });
          const recentVisits = visits.filter((v) => v.visitTime && v.visitTime >= thirtyDaysAgo).slice(-25);
          for (const v of recentVisits) {
            const bk = getTimeBucketKey(v.visitTime);
            if (!buckets[bk]) buckets[bk] = {};
            buckets[bk][key] = (buckets[bk][key] || 0) + 1;
            visitTimeline.push({ time: v.visitTime, key, host: getHostFromKey(key) });
          }
        } catch {
          const bk = getTimeBucketKey(h.lastVisitTime || Date.now());
          if (!buckets[bk]) buckets[bk] = {};
          buckets[bk][key] = (buckets[bk][key] || 0) + Math.min(h.visitCount || 1, 5);
        }
      })
    );

    const trimmedBuckets = {};
    for (const [bk, counts] of Object.entries(buckets)) {
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 30);
      trimmedBuckets[bk] = Object.fromEntries(top);
    }

    await chrome.storage.local.set({
      cmdpalProfile: { updatedAt: Date.now(), buckets: trimmedBuckets },
    });

    const tMap = await ensureTransitionsCache();
    if (Object.keys(tMap).length < 15 && visitTimeline.length > 2) {
      visitTimeline.sort((a, b) => a.time - b.time);
      for (let i = 1; i < visitTimeline.length; i++) {
        const prev = visitTimeline[i - 1];
        const curr = visitTimeline[i];
        const dt = curr.time - prev.time;
        if (dt > 0 && dt <= 180000 && prev.host && curr.host && prev.host !== curr.host) {
          if (!tMap[prev.host]) tMap[prev.host] = {};
          const ex = tMap[prev.host][curr.key] || { count: 0, lastAt: 0 };
          tMap[prev.host][curr.key] = { count: Math.min(ex.count + 1, 20), lastAt: Math.max(ex.lastAt, curr.time) };
        }
      }
      chrome.storage.local.set({ cmdpalTransitions: tMap }).catch(() => {});
    }
  } catch {
    // ignore background mining errors
  } finally {
    profileMineRunning = false;
  }
}

setTimeout(() => { mineColdStartProfile(false); }, 2500);

if (chrome.alarms?.onAlarm) {
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (!alarm?.name?.startsWith('cmdpal-timer:')) return;
    try {
      const store = await chrome.storage.local.get(['cmdpalActiveTimers']);
      const timers = store?.cmdpalActiveTimers || {};
      const info = timers[alarm.name] || {};
      delete timers[alarm.name];
      chrome.storage.local.set({ cmdpalActiveTimers: timers }).catch(() => {});
      const title = info.label ? `Timer Done: ${info.label}` : 'Command Palette Timer Done';
      const msg = info.durationText ? `Your ${info.durationText} timer has finished.` : 'Your timer has finished.';
      if (chrome.notifications?.create) {
        chrome.notifications.create(alarm.name, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('images/logo-128.png'),
          title,
          message: msg,
          priority: 2,
        });
      }
    } catch {
      // ignore notification errors
    }
  });
}

async function startDwellForTab(tabId) {
  if (!tabId) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || tab.incognito || !tab.url || isRestrictedUrl(tab.url)) {
      await flushDwell();
      return;
    }
    const key = getHistoryDedupeKey(tab.url);
    if (activeDwell.tabId === tabId && activeDwell.urlKey === key && activeDwell.startedAt) return;
    const now = Date.now();
    const nextHost = getHostFromKey(key);
    if (lastTransition.host && nextHost && lastTransition.host !== nextHost && now - lastTransition.at <= 180000) {
      recordTabTransition(lastTransition.host, key);
    }
    lastTransition = { key, host: nextHost, at: now };
    await flushDwell();
    activeDwell = { tabId, urlKey: key, startedAt: now };
  } catch {
    await flushDwell();
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.active && !tab.incognito) {
    startDwellForTab(tabId);
  }
});

chrome.downloads?.onCreated?.addListener(() => { cachedDownloads = null; cachedDownloadsAt = 0; });
chrome.tabs.onRemoved.addListener((tabId) => {
  cachedClosedRaw = null; cachedClosedAt = 0;
  if (activeDwell.tabId === tabId) flushDwell();
});

chrome.windows.onFocusChanged.addListener((winId) => {
  if (winId === chrome.windows.WINDOW_ID_NONE) {
    flushDwell();
  } else {
    chrome.tabs.query({ active: true, windowId: winId })
      .then((tabs) => {
        if (tabs[0]?.id) startDwellForTab(tabs[0].id);
      })
      .catch(() => {});
  }
});

const TRANSITION_LABELS = {
  typed: 'Typed URL',
  auto_bookmark: 'Bookmark',
  link: 'Link',
  reload: 'Reload',
  generated: 'Search / Omnibox',
  auto_toplevel: 'Top-level',
  form_submit: 'Form',
};

async function getHistoryDetails(rawUrl) {
  if (!rawUrl || !/^https?:/.test(rawUrl)) return null;
  const key = getHistoryDedupeKey(rawUrl);
  const stats = await ensureDwellCache();
  let dwell = stats[key] ? { ...stats[key] } : null;
  // Include live active session elapsed time if user is currently on this page
  if (activeDwell.urlKey === key && activeDwell.startedAt) {
    const live = Math.max(0, Date.now() - activeDwell.startedAt);
    dwell = {
      totalMs: (dwell?.totalMs || 0) + live,
      lastMs: live,
      lastAt: Date.now(),
      live: true,
    };
  }
  let visits = [];
  try {
    if (chrome.history?.getVisits) {
      visits = await chrome.history.getVisits({ url: rawUrl });
    }
  } catch {
    visits = [];
  }
  visits.sort((a, b) => (b.visitTime || 0) - (a.visitTime || 0));
  const recentVisits = visits.slice(0, 4).map((v) => ({
    time: v.visitTime || 0,
    via: TRANSITION_LABELS[v.transition] || 'Link',
  }));
  const firstVisitTime = visits.length ? visits[visits.length - 1].visitTime || 0 : 0;
  const lastVisitTime = visits.length ? visits[0].visitTime || 0 : 0;
  const primaryVia = recentVisits[0]?.via || '';
  return {
    totalVisits: visits.length,
    firstVisitTime,
    lastVisitTime,
    primaryVia,
    recentVisits,
    dwell,
  };
}

function closePreviousOverlay(exceptTabId = null) {
  if (lastOverlayTabId !== null && lastOverlayTabId !== exceptTabId) {
    const prevId = lastOverlayTabId;
    lastOverlayTabId = null;
    chrome.tabs.sendMessage(prevId, { type: 'CMDPAL_DESTROY' }).catch(() => {});
  }
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  closePreviousOverlay(tabId);
  startDwellForTab(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  mruTabIds = [tabId, ...mruTabIds.filter((id) => id !== tabId)].slice(0, 120);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  mruTabIds = mruTabIds.filter((id) => id !== tabId);
  // If user manually paused Safe Mode during a meeting, re-arm auto-detect once the meeting ends
  chrome.tabs.query({}).then(async (tabs) => {
    const meeting = detectActiveMeeting(tabs);
    if (!meeting.active) {
      const cfg = await getSafeModeConfig();
      if (cfg.manual === false) {
        cfg.manual = null;
        await chrome.storage.local.set({ cmdpalSafeMode: cfg }).catch(() => {});
      }
    }
  }).catch(() => {});
});

chrome.windows.onRemoved.addListener((winId) => {
  if (winId === fallbackWindowId) {
    fallbackWindowId = null;
  }
});

function isRestrictedUrl(url) {
  if (!url) return true;
  const lower = url.toLowerCase();
  return RESTRICTED_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function stripTrackingParams(rawUrl) {
  try {
    const u = new URL(rawUrl);
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        u.searchParams.delete(key);
      }
    }
    u.hash = '';
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function getHistoryDedupeKey(rawUrl) {
  try {
    const clean = stripTrackingParams(rawUrl);
    const u = new URL(clean);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    // Canonicalize Google Docs, Sheets, Slides, Forms, and Drive file URLs to one stable file key
    if (host === 'docs.google.com') {
      const m = u.pathname.match(/^\/(document|spreadsheets|presentation|forms)(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/i);
      if (m) return `docs.google.com/${m[1].toLowerCase()}/d/${m[2]}`;
    }
    if (host === 'drive.google.com') {
      const m = u.pathname.match(/^\/file(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/i);
      if (m) return `drive.google.com/file/d/${m[1]}`;
    }
    for (const p of ['pli', 'usp', 'slide', 'gid']) u.searchParams.delete(p);
    let path = u.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    if ((host === 'x.com' || host === 'twitter.com') && path === '/home') path = '/';
    const search = u.searchParams.toString();
    return `${host}${path}${search ? `?${search}` : ''}`;
  } catch {
    return (rawUrl || '').split('#')[0].replace(/\/+$/, '').toLowerCase();
  }
}

function isNoisyHistoryUrl(url) {
  if (!url) return true;
  const lower = url.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return true;
  if (/^https?:\/\/accounts\.google\.[a-z.]+\//i.test(lower)) return true;
  if (/^https?:\/\/(?:login\.microsoftonline\.com|[^/]*\.auth0\.com)\//i.test(lower)) return true;
  if (/\/(?:oauth\/authorize|oauth2\/auth|auth\/callback|signin\/oauth|v3\/signin|accounts\/setsid|checkcookie|interactivelogin|onboarding\/|account_picker|i\/flow\/login)/i.test(lower)) return true;
  return false;
}

// Frameless toolbar popup fallback (no Windows title bar!) with graceful window fallback
async function openRestrictedFallback(sourceWindow, sourceTab, initialPreview = false, initialTheme = 'auto') {
  const params = new URLSearchParams({
    mode: 'popup',
    incognito: sourceTab?.incognito ? '1' : '0',
    preview: initialPreview ? '1' : '0',
    theme: initialTheme || 'auto',
    sourceWindowId: String(sourceWindow?.id ?? ''),
    sourceTabId: String(sourceTab?.id ?? ''),
  });

  if (chrome.action?.openPopup && chrome.action?.setPopup) {
    try {
      await chrome.action.setPopup({ popup: `popup/palette.html?${params.toString()}` });
      const openOpts = sourceWindow?.id ? { windowId: sourceWindow.id } : undefined;
      try {
        await chrome.action.openPopup(openOpts);
      } catch {
        await chrome.action.openPopup();
      }
      // Reset popup back to empty so normal webpage clicks still trigger onClicked -> centered overlay
      setTimeout(() => {
        chrome.action.setPopup({ popup: '' }).catch(() => {});
      }, 350);
      return;
    } catch {
      chrome.action.setPopup({ popup: '' }).catch(() => {});
      // If a popup is already open (e.g. rapid double-press), close it instead of opening a duplicate OS window
      if (await hasOpenExtensionPopup()) {
        chrome.runtime.sendMessage({ type: 'CMDPAL_CLOSE_POPUP' }).catch(() => {});
        return;
      }
    }
  }

  // Secondary fallback: centered popup window if openPopup is unavailable
  if (fallbackWindowId !== null) {
    try {
      await chrome.windows.remove(fallbackWindowId);
      fallbackWindowId = null;
      return;
    } catch {
      fallbackWindowId = null;
    }
  }

  const width = 760;
  const height = 550;
  let left = 200;
  let top = 120;
  if (sourceWindow && typeof sourceWindow.left === 'number' && typeof sourceWindow.width === 'number') {
    left = Math.max(0, Math.round(sourceWindow.left + (sourceWindow.width - width) / 2));
    top = Math.max(0, Math.round((sourceWindow.top || 0) + Math.min(110, (sourceWindow.height || 700) * 0.14)));
  }

  params.set('mode', 'window');
  const win = await chrome.windows.create({
    url: chrome.runtime.getURL(`popup/palette.html?${params.toString()}`),
    type: 'popup',
    width,
    height,
    left,
    top,
    focused: true,
  });
  fallbackWindowId = win?.id ?? null;
}

async function hasOpenExtensionPopup() {
  try {
    if (chrome.runtime.getContexts) {
      const ctxs = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] });
      if (Array.isArray(ctxs) && ctxs.length > 0) return true;
    }
  } catch {
    // ignore
  }
  return false;
}

async function closeAnyOpenPaletteWindows() {
  let closed = false;
  const palettePrefix = chrome.runtime.getURL('popup/palette.html');
  try {
    // Fast path: query ONLY popup windows without populating every normal browser tab!
    const popupWins = await chrome.windows.getAll({ populate: false, windowTypes: ['popup'] });
    if (popupWins.length === 0 && fallbackWindowId === null) return false;
    for (const w of popupWins) {
      if (w.id == null) continue;
      if (w.id === fallbackWindowId) {
        await chrome.windows.remove(w.id).catch(() => {});
        closed = true;
        continue;
      }
      const tabs = await chrome.tabs.query({ windowId: w.id }).catch(() => []);
      if (tabs.some((t) => (t.url || '').startsWith(palettePrefix))) {
        await chrome.windows.remove(w.id).catch(() => {});
        closed = true;
      }
    }
  } catch {
    // ignore
  }
  fallbackWindowId = null;
  return closed;
}

async function togglePaletteForActiveTab() {
  if (toggleInFlight) return;
  toggleInFlight = true;
  try {
    await togglePaletteForActiveTabImpl();
  } finally {
    toggleInFlight = false;
  }
}

async function togglePaletteForActiveTabImpl() {
  // Single parallel IPC batch for instant (<15ms) opening!
  const prefsPromise = cachedUiPrefs
    ? Promise.resolve(cachedUiPrefs)
    : chrome.storage.local
        .get(['cmdpalPreview', 'cmdpalThemeMode'])
        .then((s) => {
          cachedUiPrefs = { preview: Boolean(s.cmdpalPreview), theme: s.cmdpalThemeMode || 'auto' };
          return cachedUiPrefs;
        })
        .catch(() => ({ preview: false, theme: 'auto' }));

  const [hasPopup, closedWindow, activeTabs, uiPrefs] = await Promise.all([
    hasOpenExtensionPopup(),
    closeAnyOpenPaletteWindows(),
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [])),
    prefsPromise,
  ]);

  if (hasPopup) {
    chrome.runtime.sendMessage({ type: 'CMDPAL_CLOSE_POPUP' }).catch(() => {});
    return;
  }
  if (closedWindow) {
    return;
  }

  const activeTab = activeTabs[0] || null;
  const currentWindow = activeTab?.windowId ? { id: activeTab.windowId } : await chrome.windows.getLastFocused({ populate: false }).catch(() => null);
  const initialPreview = Boolean(uiPrefs?.preview);
  const initialTheme = uiPrefs?.theme || 'auto';

  if (!activeTab?.id || isRestrictedUrl(activeTab.url)) {
    closePreviousOverlay(null);
    await openRestrictedFallback(currentWindow, activeTab, initialPreview, initialTheme);
    return;
  }

  closePreviousOverlay(activeTab.id);

  // Speculatively pre-warm fast palette data while the tab mounts/wakes the overlay iframe (0ms wait on CMDPAL_GET_DATA!)
  const prefetchIncognito = Boolean(activeTab.incognito);
  prefetchedFastData = {
    tabId: activeTab.id,
    incognito: prefetchIncognito,
    at: Date.now(),
    promise: gatherPaletteData(
      { tab: activeTab },
      { stage: 'fast', mode: 'overlay', incognito: prefetchIncognito }
    ).catch(() => null),
  };

  try {
    await chrome.tabs.sendMessage(activeTab.id, {
      type: 'CMDPAL_TOGGLE',
      incognito: Boolean(activeTab.incognito),
      preview: initialPreview,
      theme: initialTheme,
    });
    lastOverlayTabId = activeTab.id;
    return;
  } catch {
    // Inject dynamically if tab was already open
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      files: ['content/overlay.js'],
    });
    await chrome.tabs.sendMessage(activeTab.id, {
      type: 'CMDPAL_TOGGLE',
      incognito: Boolean(activeTab.incognito),
      preview: initialPreview,
      theme: initialTheme,
    });
    lastOverlayTabId = activeTab.id;
  } catch {
    lastOverlayTabId = null;
    await openRestrictedFallback(currentWindow, activeTab, initialPreview, initialTheme);
  }
}

chrome.action.onClicked.addListener(() => {
  togglePaletteForActiveTab();
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-command-palette') {
    if (Date.now() - lastShortcutCloseAt < 320) return;
    togglePaletteForActiveTab();
  }
});

chrome.runtime.onStartup?.addListener?.(() => {
  chrome.action?.setPopup?.({ popup: '' }).catch(() => {});
});

function parseBookmarkTitleAndTags(rawTitle) {
  const title = rawTitle || '';
  const tags = [];
  const cleaned = title
    .replace(/(^|\s)#([a-zA-Z0-9_-]+)/g, (match, lead, tag) => {
      tags.push(tag.toLowerCase());
      return '';
    })
    .trim();
  return { title: cleaned || title, tags };
}

function flattenBookmarks(nodes, pathParts = [], out = []) {
  for (const node of nodes) {
    if (node.url) {
      const { title, tags } = parseBookmarkTitleAndTags(node.title);
      out.push({
        id: `bm-${node.id}`,
        rawId: node.id,
        type: 'bookmark',
        title: title || node.url,
        url: node.url,
        folder: pathParts.filter(Boolean).join(' / '),
        tags,
        dateAdded: node.dateAdded || 0,
      });
    } else if (Array.isArray(node.children)) {
      const nextPath = node.title ? [...pathParts, node.title] : pathParts;
      flattenBookmarks(node.children, nextPath, out);
    }
  }
  return out;
}

function getFileBasename(filePath) {
  if (!filePath) return 'Downloaded File';
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

async function fetchGoogleSuggestions(query) {
  const q = (query || '').trim();
  if (!q || q.length < 2) return [];
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(q)}`;
  const resp = await fetch(url, { method: 'GET', cache: 'no-store' });
  if (!resp.ok) return [];
  const data = await resp.json();
  if (Array.isArray(data) && Array.isArray(data[1])) {
    return data[1].filter((s) => typeof s === 'string' && s.trim()).slice(0, 5);
  }
  return [];
}

function dedupeHistoryEntries(rawHistory, openTabDedupeKeys = new Set(), maxItems = 1500) {
  const sorted = [...(rawHistory || [])].sort((a, b) => (b.lastVisitTime || 0) - (a.lastVisitTime || 0));
  const byUrlKey = new Map();
  const byHostTitle = new Map();
  const history = [];

  for (const h of sorted) {
    if (isNoisyHistoryUrl(h.url)) continue;
    const urlKey = getHistoryDedupeKey(h.url);
    if (openTabDedupeKeys.has(urlKey)) continue;

    let host = '';
    try {
      host = new URL(h.url).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      host = '';
    }
    const cleanTitle = (h.title || '').trim().toLowerCase();
    const hostTitleKey = cleanTitle && host ? `${host}|${cleanTitle}` : '';

    if (byUrlKey.has(urlKey)) {
      const ex = byUrlKey.get(urlKey);
      ex.visitCount += h.visitCount || 1;
      ex.typedCount = (ex.typedCount || 0) + (h.typedCount || 0);
      ex.mergedCount = (ex.mergedCount || 0) + 1;
      continue;
    }
    if (hostTitleKey && byHostTitle.has(hostTitleKey)) {
      const ex = byHostTitle.get(hostTitleKey);
      ex.visitCount += h.visitCount || 1;
      ex.typedCount = (ex.typedCount || 0) + (h.typedCount || 0);
      ex.mergedCount = (ex.mergedCount || 0) + 1;
      continue;
    }

    const entry = {
      id: `hist-${h.id}`,
      rawId: h.id,
      type: 'history',
      title: h.title || h.url,
      url: h.url,
      visitCount: h.visitCount || 1,
      typedCount: h.typedCount || 0,
      mergedCount: 0,
      lastVisitTime: h.lastVisitTime || 0,
    };
    byUrlKey.set(urlKey, entry);
    if (hostTitleKey) byHostTitle.set(hostTitleKey, entry);
    history.push(entry);
    if (history.length >= maxItems) break;
  }
  return history;
}


// === SCREEN-SHARE & AUTO-MEETING SHIELD (v5.5.0, 100% Local) ===
function detectActiveMeeting(rawTabs = []) {
  for (const t of rawTabs) {
    const url = (t.url || '').toLowerCase();
    const title = (t.title || '').toLowerCase();
    if (!url || !url.startsWith('http')) continue;
    // Active call rooms across 15+ platforms (ignores landing pages!)
    if (/^https?:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}/i.test(url)) {
      return { active: true, platform: 'Google Meet', tabId: t.id };
    }
    if (/^https?:\/\/([a-z0-9-]+\.)?zoom\.us\/(wc|j|s)\//i.test(url)) {
      return { active: true, platform: 'Zoom', tabId: t.id };
    }
    if (/^https?:\/\/teams\.(microsoft|live)\.com\//i.test(url) && (t.audible || /meetup-join|calling|meeting|call|presenting|sharing/i.test(url + ' ' + title))) {
      return { active: true, platform: 'Microsoft Teams', tabId: t.id };
    }
    if (/^https?:\/\/app\.slack\.com\//i.test(url) && (t.audible || /\bhuddle\b|\bcall\b/i.test(title))) {
      return { active: true, platform: 'Slack Huddle', tabId: t.id };
    }
    if (/^https?:\/\/([a-z0-9-]+\.)?webex\.com\/(meet|wbxmjs)\//i.test(url)) {
      return { active: true, platform: 'Webex', tabId: t.id };
    }
    if (/^https?:\/\/meet\.jit\.si\/.+/i.test(url)) {
      return { active: true, platform: 'Jitsi Meet', tabId: t.id };
    }
    if (/^https?:\/\/whereby\.com\/.+/i.test(url)) {
      return { active: true, platform: 'Whereby', tabId: t.id };
    }
    if (/^https?:\/\/app\.gather\.town\/app\//i.test(url)) {
      return { active: true, platform: 'Gather', tabId: t.id };
    }
    if (/^https?:\/\/(www\.)?loom\.com\/record/i.test(url) || (/loom\.com/i.test(url) && /recording/i.test(title))) {
      return { active: true, platform: 'Loom', tabId: t.id };
    }
    if (/^https?:\/\/(app\.)?riverside\.fm\/studio/i.test(url)) {
      return { active: true, platform: 'Riverside', tabId: t.id };
    }
    if (/^https?:\/\/streamyard\.com\/.+/i.test(url) && !/streamyard\.com\/?$/.test(url)) {
      return { active: true, platform: 'StreamYard', tabId: t.id };
    }
    if (/^https?:\/\/discord\.com\/channels\//i.test(url) && t.audible) {
      return { active: true, platform: 'Discord Call', tabId: t.id };
    }
    // Universal active screen-share / recording heuristic
    if (t.audible && /\b(presenting|screen\s*shar|recording)\b/i.test(title)) {
      return { active: true, platform: 'Screen Share', tabId: t.id };
    }
  }
  return { active: false, platform: '', tabId: null };
}

async function getSafeModeConfig() {
  if (cachedSafeModeCfg) return { ...cachedSafeModeCfg, customBlock: [...cachedSafeModeCfg.customBlock], customAllow: [...cachedSafeModeCfg.customAllow] };
  try {
    const s = await chrome.storage.local.get(['cmdpalSafeMode']);
    const cfg = s?.cmdpalSafeMode && typeof s.cmdpalSafeMode === 'object' ? s.cmdpalSafeMode : {};
    cachedSafeModeCfg = {
      manual: typeof cfg.manual === 'boolean' ? cfg.manual : null,
      expiresAt: Number(cfg.expiresAt || 0),
      currentWindowOnly: Boolean(cfg.currentWindowOnly),
      customBlock: Array.isArray(cfg.customBlock) ? cfg.customBlock : [],
      customAllow: Array.isArray(cfg.customAllow) ? cfg.customAllow : [],
    };
    return { ...cachedSafeModeCfg, customBlock: [...cachedSafeModeCfg.customBlock], customAllow: [...cachedSafeModeCfg.customAllow] };
  } catch {
    return { manual: null, expiresAt: 0, currentWindowOnly: false, customBlock: [], customAllow: [] };
  }
}

async function getEffectiveSafeMode(rawTabs = null) {
  const tabs = rawTabs || (await chrome.tabs.query({}).catch(() => []));
  const cfg = await getSafeModeConfig();
  const meeting = detectActiveMeeting(tabs);
  const now = Date.now();
  let active = false;
  let reason = '';
  let autoDetected = false;

  if (cfg.expiresAt > now) {
    active = true;
    const mins = Math.max(1, Math.ceil((cfg.expiresAt - now) / 60000));
    reason = `Timer (${mins}m left)`;
  } else if (cfg.manual === true) {
    active = true;
    reason = 'Manual';
  } else if (cfg.manual === false) {
    active = false;
    reason = '';
  } else if (meeting.active) {
    active = true;
    autoDetected = true;
    reason = `${meeting.platform} detected`;
  }

  return {
    active,
    autoDetected,
    meetingPlatform: meeting.platform,
    reason,
    currentWindowOnly: cfg.currentWindowOnly,
    customBlock: cfg.customBlock,
    customAllow: cfg.customAllow,
  };
}

async function gatherPaletteData(sender, payload = {}) {
  const isFallbackMode = payload.mode === 'window' || payload.mode === 'popup';
  const incognito = isFallbackMode
    ? Boolean(payload.incognito)
    : Boolean(sender?.tab?.incognito);

  let sourceWindowId = isFallbackMode && payload.sourceWindowId
    ? Number(payload.sourceWindowId)
    : sender?.tab?.windowId ?? null;

  let sourceTabId = isFallbackMode && payload.sourceTabId
    ? Number(payload.sourceTabId)
    : sender?.tab?.id ?? null;

  if (!sourceTabId) {
    try {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active) {
        sourceTabId = active.id;
        sourceWindowId = active.windowId;
      }
    } catch {
      // ignore
    }
  }

  const isFastStage = payload.stage === 'fast';
  const nowTs = Date.now();
  const hasWarmFullHistory = Boolean(cachedHistoryRaw && nowTs - cachedHistoryAt < STATIC_CACHE_TTL_MS);

  const bookmarksPromise = (async () => {
    try {
      if (cachedBookmarks && nowTs - cachedBookmarksAt < STATIC_CACHE_TTL_MS) return cachedBookmarks;
      const tree = await chrome.bookmarks.getTree();
      const flat = flattenBookmarks(tree);
      cachedBookmarks = flat;
      cachedBookmarksAt = Date.now();
      return flat;
    } catch {
      return [];
    }
  })();

  const rawHistoryPromise = incognito
    ? Promise.resolve({ rawHistory: [], hasMoreHistory: false })
    : (async () => {
        try {
          if (hasWarmFullHistory) {
            return { rawHistory: cachedHistoryRaw, hasMoreHistory: isFastStage };
          }
          const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
          if (isFastStage) {
            const raw = await chrome.history.search({ text: '', startTime: thirtyDaysAgo, maxResults: 160 });
            return { rawHistory: raw, hasMoreHistory: true };
          }
          const raw = await chrome.history.search({ text: '', startTime: thirtyDaysAgo, maxResults: 3000 });
          cachedHistoryRaw = raw;
          cachedHistoryAt = Date.now();
          return { rawHistory: raw, hasMoreHistory: false };
        } catch {
          return { rawHistory: [], hasMoreHistory: false };
        }
      })();

  const rawClosedPromise = incognito
    ? Promise.resolve([])
    : (async () => {
        try {
          if (cachedClosedRaw && nowTs - cachedClosedAt < SHORT_CACHE_TTL_MS) return cachedClosedRaw;
          if (!chrome.sessions?.getRecentlyClosed) return [];
          const sessions = await chrome.sessions.getRecentlyClosed({ maxResults: 25 });
          cachedClosedRaw = sessions;
          cachedClosedAt = Date.now();
          return sessions;
        } catch {
          return [];
        }
      })();

  const downloadsPromise = incognito
    ? Promise.resolve([])
    : (async () => {
        try {
          if (cachedDownloads && nowTs - cachedDownloadsAt < SHORT_CACHE_TTL_MS) return cachedDownloads;
          if (!chrome.downloads?.search) return [];
          const rawDl = await chrome.downloads.search({ limit: 45, orderBy: ['-startTime'] });
          const mapped = rawDl.map((d) => ({
            id: `dl-${d.id}`,
            rawId: d.id,
            type: 'download',
            title: getFileBasename(d.filename),
            subtitle: d.filename || d.url || '',
            url: d.url || '',
            fileSize: d.fileSize || 0,
            mime: d.mime || '',
            state: d.state || 'complete',
            exists: d.exists !== false,
            lastVisitTime: d.startTime ? Date.parse(d.startTime) : 0,
          }));
          cachedDownloads = mapped;
          cachedDownloadsAt = Date.now();
          return mapped;
        } catch {
          return [];
        }
      })();

  // Single parallel batch across ALL Chrome APIs!
  const [allTabs, allWindows, tabGroups, bookmarks, rawHistRes, rawSessions, downloads] = await Promise.all([
    chrome.tabs.query({}),
    chrome.windows.getAll({ windowTypes: ['normal'] }),
    chrome.tabGroups?.query ? chrome.tabGroups.query({}).catch(() => []) : Promise.resolve([]),
    bookmarksPromise,
    rawHistoryPromise,
    rawClosedPromise,
    downloadsPromise,
  ]);

  const groupMap = new Map();
  for (const g of tabGroups) {
    groupMap.set(g.id, {
      id: g.id,
      name: g.title || 'Group',
      color: TAB_GROUP_COLORS[g.color] || '#60cdff',
    });
  }

  const windowIndexMap = new Map();
  allWindows.forEach((w, idx) => windowIndexMap.set(w.id, idx + 1));

  const tabs = allTabs
    .filter((t) => {
      if (t.windowId === fallbackWindowId) return false;
      if (incognito && !t.incognito) return false;
      if (!incognito && t.incognito) return false;
      return true;
    })
    .map((t) => {
      const mruIdx = mruTabIds.indexOf(t.id);
      return {
        id: `tab-${t.id}`,
        rawId: t.id,
        windowId: t.windowId,
        windowNum: windowIndexMap.get(t.windowId) || 1,
        isCurrentWindow: sourceWindowId !== null ? t.windowId === sourceWindowId : false,
        type: 'tab',
        title: t.title || t.url || 'Untitled Tab',
        url: t.url || '',
        favIconUrl: t.favIconUrl || '',
        active: t.id === sourceTabId,
        pinned: Boolean(t.pinned),
        audible: Boolean(t.audible),
        muted: Boolean(t.mutedInfo?.muted),
        sleeping: Boolean(t.discarded),
        group: t.groupId && t.groupId !== -1 ? groupMap.get(t.groupId) || null : null,
        lastAccessed: t.lastAccessed || 0,
        mruRank: mruIdx === -1 ? 9999 : mruIdx,
      };
    })
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (a.mruRank !== b.mruRank) return a.mruRank - b.mruRank;
      return (b.lastAccessed || 0) - (a.lastAccessed || 0);
    });

  const openTabDedupeKeys = new Set(tabs.map((t) => getHistoryDedupeKey(t.url)));
  // Always cap fast-stage history to 120 items (even with warm 30-day cache) to keep IPC payload tiny (<50KB)
  const histLimit = isFastStage ? 120 : 1500;
  const historyItems = dedupeHistoryEntries(rawHistRes.rawHistory || [], openTabDedupeKeys, histLimit);

  const seenClosed = new Set();
  const closedTabs = [];
  for (const s of rawSessions || []) {
    const tabList = s.tab ? [s.tab] : s.window?.tabs || [];
    for (const ct of tabList) {
      if (!ct.url || isNoisyHistoryUrl(ct.url)) continue;
      const k = getHistoryDedupeKey(ct.url);
      if (openTabDedupeKeys.has(k) || seenClosed.has(k)) continue;
      seenClosed.add(k);
      closedTabs.push({
        id: `closed-${ct.sessionId || s.lastModified}-${closedTabs.length}`,
        sessionId: ct.sessionId || s.window?.sessionId || '',
        type: 'closed',
        title: ct.title || ct.url,
        url: ct.url,
        favIconUrl: ct.favIconUrl || '',
        lastVisitTime: (s.lastModified || 0) * 1000,
      });
    }
  }

  const safeMode = await getEffectiveSafeMode(allTabs);

  return {
    tabs,
    bookmarks,
    history: historyItems,
    hasMoreHistory: Boolean(rawHistRes.hasMoreHistory),
    closedTabs,
    downloads,
    incognito,
    sourceWindowId,
    sourceTabId,
    safeMode,
  };
}


// === ON-DEMAND ZERO-RAM SEO AUDIT EXTRACTORS (run only when invoked) ===
function extractHeadingOutline() {
  const nodes = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  let prevLevel = 0;
  let skippedCount = 0;
  let h1Count = 0;
  const items = nodes.slice(0, 120).map((el) => {
    const level = Number(el.tagName[1]);
    if (level === 1) h1Count++;
    const skipped = prevLevel > 0 && level > prevLevel + 1;
    if (skipped) skippedCount++;
    prevLevel = level;
    return {
      tag: el.tagName,
      level,
      text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120) || '(empty)',
      skipped,
    };
  });
  return {
    url: location.href,
    total: nodes.length,
    h1Count,
    skippedCount,
    items,
  };
}

function scanAndHighlightMissingAlt() {
  const STYLE_ID = '__cmdpal_seo_alt_style';
  let styleEl = document.getElementById(STYLE_ID);
  const imgs = Array.from(document.querySelectorAll('img'));
  const missing = [];
  for (const img of imgs) {
    const alt = img.getAttribute('alt');
    const isMissing = alt === null || alt.trim() === '';
    if (isMissing) {
      missing.push({
        src: (img.currentSrc || img.src || '').slice(0, 140),
        name: (img.currentSrc || img.src || 'inline-img').split('/').pop().split('?')[0].slice(0, 48) || 'image',
        w: img.naturalWidth || img.width || 0,
        h: img.naturalHeight || img.height || 0,
      });
    }
  }
  let highlighted = false;
  if (styleEl) {
    styleEl.remove();
    imgs.forEach((img) => img.classList.remove('__cmdpal_missing_alt'));
  } else if (missing.length > 0) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = '.__cmdpal_missing_alt { outline: 3px dashed #ef4444 !important; outline-offset: -3px !important; }';
    document.head.appendChild(styleEl);
    for (const img of imgs) {
      const alt = img.getAttribute('alt');
      if (alt === null || alt.trim() === '') img.classList.add('__cmdpal_missing_alt');
    }
    highlighted = true;
  }
  return {
    url: location.href,
    totalImages: imgs.length,
    missingCount: missing.length,
    highlighted,
    missing: missing.slice(0, 60),
  };
}

function extractJsonLdSchema() {
  const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  const blocks = scripts.slice(0, 12).map((s, idx) => {
    const raw = (s.textContent || '').trim();
    try {
      const parsed = JSON.parse(raw);
      const types = [];
      const collect = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        if (obj['@type']) types.push(Array.isArray(obj['@type']) ? obj['@type'].join(', ') : String(obj['@type']));
        if (Array.isArray(obj['@graph'])) obj['@graph'].forEach(collect);
      };
      if (Array.isArray(parsed)) parsed.forEach(collect);
      else collect(parsed);
      return {
        index: idx + 1,
        valid: true,
        types: types.length ? [...new Set(types)].join(', ') : 'Object',
        pretty: JSON.stringify(parsed, null, 2).slice(0, 6000),
      };
    } catch (e) {
      return {
        index: idx + 1,
        valid: false,
        types: 'Invalid JSON',
        pretty: raw.slice(0, 4000),
      };
    }
  });
  return { url: location.href, count: scripts.length, blocks };
}

function toggleLinkHighlighter() {
  const STYLE_ID = '__cmdpal_seo_link_style';
  const existing = document.getElementById(STYLE_ID);
  const anchors = Array.from(document.querySelectorAll('a[href]'));
  const host = location.hostname.replace(/^www\./, '').toLowerCase();
  let nofollowCount = 0;
  let externalCount = 0;

  if (existing) {
    existing.remove();
    anchors.forEach((a) => {
      a.classList.remove('__cmdpal_lnk_nofollow', '__cmdpal_lnk_ext');
    });
    return { active: false, nofollowCount: 0, externalCount: 0, total: anchors.length };
  }

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .__cmdpal_lnk_nofollow { outline: 2px dashed #f59e0b !important; background: rgba(245,158,11,0.14) !important; }
    .__cmdpal_lnk_ext { outline: 2px solid #3b82f6 !important; }
  `;
  document.head.appendChild(style);

  for (const a of anchors) {
    const rel = (a.getAttribute('rel') || '').toLowerCase();
    let isExt = false;
    try {
      const u = new URL(a.href);
      if (u.protocol.startsWith('http')) {
        isExt = u.hostname.replace(/^www\./, '').toLowerCase() !== host;
      }
    } catch {
      isExt = false;
    }
    if (rel.includes('nofollow') || rel.includes('sponsored') || rel.includes('ugc')) {
      nofollowCount++;
      a.classList.add('__cmdpal_lnk_nofollow');
    } else if (isExt) {
      externalCount++;
      a.classList.add('__cmdpal_lnk_ext');
    }
  }
  return { active: true, nofollowCount, externalCount, total: anchors.length };
}

function extractAllPageLinksTsv() {
  const host = location.hostname.replace(/^www\./, '').toLowerCase();
  const seen = new Set();
  const rows = ['Anchor Text\tURL\tType\tRel'];
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.href;
    if (!href || !/^https?:/.test(href) || seen.has(href)) continue;
    seen.add(href);
    let type = 'Internal';
    try {
      type = new URL(href).hostname.replace(/^www\./, '').toLowerCase() === host ? 'Internal' : 'External';
    } catch {
      type = 'Other';
    }
    const text = (a.innerText || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 120) || '(no text)';
    const rel = (a.getAttribute('rel') || 'follow').trim();
    rows.push(`${text}\t${href}\t${type}\t${rel}`);
  }
  return { count: rows.length - 1, tsv: rows.join('\n') };
}

// Read-only SEO Snapshot extractor run inside the active tab

function extractOgHreflang() {
  const getMeta = (sel) => (document.querySelector(sel)?.getAttribute('content') || '').trim();
  const ogTitle = getMeta('meta[property="og:title" i]');
  const ogDesc = getMeta('meta[property="og:description" i]');
  const ogImage = getMeta('meta[property="og:image" i]');
  const ogType = getMeta('meta[property="og:type" i]');
  const twitterCard = getMeta('meta[name="twitter:card" i]');
  const hreflangs = Array.from(document.querySelectorAll('link[rel="alternate" i][hreflang]')).slice(0, 30).map((el) => ({
    lang: (el.getAttribute('hreflang') || '').trim(),
    href: (el.href || el.getAttribute('href') || '').trim(),
  }));
  return { url: location.href, ogTitle, ogDesc, ogImage, ogType, twitterCard, hreflangs };
}

function extractWordCountKeywords() {
  const clone = document.body ? document.body.cloneNode(true) : null;
  if (!clone) return { url: location.href, wordCount: 0, charCount: 0, readMins: 0, keywords: [] };
  clone.querySelectorAll('script, style, noscript, svg, nav, footer, header, aside, iframe').forEach((n) => n.remove());
  const rawText = (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
  const words = rawText.toLowerCase().match(/[a-z0-9]{2,}/g) || [];
  const stop = new Set([
    'the','and','for','that','this','with','you','are','from','your','have','not','but','all','can','was','more','will','our','out','about','get','has','one','they','been','their','what','when','which','who','into','than','then','them','also','just','like','over','some','only','such','very','how','its','any','may','new','use','using','used','here','there','each','make','made','most','other','where','does','well','much','many','both','after','before','through','between','should','could','would','while','these','those','because','being','during','without','within'
  ]);
  const counts = new Map();
  for (const w of words) {
    if (w.length < 3 || /^\d+$/.test(w) || stop.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  const total = words.length;
  const keywords = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([word, count]) => ({
      word,
      count,
      density: total > 0 ? ((count / total) * 100).toFixed(2) : '0.00',
    }));
  return {
    url: location.href,
    wordCount: total,
    charCount: rawText.length,
    readMins: Math.max(1, Math.round(total / 220)),
    keywords,
  };
}

function extractPageSeoSnapshot() {
  const title = (document.title || '').trim();
  const metaDescEl = document.querySelector('meta[name="description" i]');
  const metaDesc = (metaDescEl?.getAttribute('content') || '').trim();
  const canonicalEl = document.querySelector('link[rel="canonical" i]');
  const canonical = (canonicalEl?.getAttribute('href') || '').trim();
  const robotsEl = document.querySelector('meta[name="robots" i], meta[name="googlebot" i]');
  const robots = (robotsEl?.getAttribute('content') || '').trim();
  const h1Els = Array.from(document.querySelectorAll('h1'));
  const h1Count = h1Els.length;
  const firstH1 = (h1Els[0]?.innerText || h1Els[0]?.textContent || '').trim().slice(0, 120);

  const schemaTypes = [];
  document.querySelectorAll('script[type="application/ld+json"]').forEach((sc) => {
    try {
      const parsed = JSON.parse(sc.textContent || '{}');
      const collect = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) {
          obj.forEach(collect);
          return;
        }
        if (obj['@type']) {
          const t = Array.isArray(obj['@type']) ? obj['@type'].join(', ') : String(obj['@type']);
          if (!schemaTypes.includes(t)) schemaTypes.push(t);
        }
        if (obj['@graph']) collect(obj['@graph']);
      };
      collect(parsed);
    } catch {
      // ignore invalid JSON-LD
    }
  });

  const isNoindex = /noindex/i.test(robots);
  return {
    url: location.href,
    title,
    titleLen: title.length,
    metaDesc,
    metaDescLen: metaDesc.length,
    canonical: canonical || 'Missing',
    robots: robots || 'index, follow (default)',
    isNoindex,
    h1Count,
    firstH1: firstH1 || 'Missing',
    schemaTypes: schemaTypes.length ? schemaTypes : ['None detected'],
  };
}

async function getActiveTabInfo(targetTabId, targetWindowId) {
  if (targetTabId) {
    try {
      return await chrome.tabs.get(targetTabId);
    } catch {
      // fall through
    }
  }
  const q = targetWindowId ? { active: true, windowId: targetWindowId } : { active: true, currentWindow: true };
  const [tab] = await chrome.tabs.query(q);
  return tab || null;
}

async function runAction(msg, sender) {
  const { action, item, openInNewTab, sourceWindowId, sourceTabId } = msg;
  const targetWindowId = sourceWindowId ? Number(sourceWindowId) : sender?.tab?.windowId;
  const targetTabId = sourceTabId ? Number(sourceTabId) : sender?.tab?.id;

  switch (action) {
    case 'switch-tab': {
      await chrome.windows.update(item.windowId, { focused: true });
      await chrome.tabs.update(item.rawId, { active: true });
      return { ok: true, close: true, message: `Switched to ${item.title}` };
    }

    case 'close-tab': {
      await chrome.tabs.remove(item.rawId);
      return { ok: true, close: false, message: `Closed "${item.title}"` };
    }

    case 'toggle-pin': {
      const nextPinned = !item.pinned;
      await chrome.tabs.update(item.rawId, { pinned: nextPinned });
      return { ok: true, close: false, message: nextPinned ? `Pinned "${item.title}"` : `Unpinned "${item.title}"` };
    }

    case 'toggle-mute': {
      const nextMuted = !item.muted;
      await chrome.tabs.update(item.rawId, { muted: nextMuted });
      return { ok: true, close: false, message: nextMuted ? `Muted "${item.title}"` : `Unmuted "${item.title}"` };
    }

    case 'open-url': {
      if (!item?.url) return { ok: false, message: 'Invalid URL' };
      const createOpts = { url: item.url, active: !msg.background };
      if (targetWindowId && targetWindowId !== fallbackWindowId) {
        createOpts.windowId = targetWindowId;
      }
      await chrome.tabs.create(createOpts);
      if (!msg.background && targetWindowId && targetWindowId !== fallbackWindowId) {
        await chrome.windows.update(targetWindowId, { focused: true }).catch(() => {});
      }
      return { ok: true, close: !msg.background, message: `Opened ${item.title || item.url}` };
    }

    case 'restore-closed': {
      if (item.sessionId && chrome.sessions?.restore) {
        await chrome.sessions.restore(item.sessionId);
        return { ok: true, close: true, message: `Restored "${item.title}"` };
      }
      await chrome.tabs.create({ url: item.url, active: true });
      return { ok: true, close: true, message: `Reopened "${item.title}"` };
    }

    case 'open-download': {
      await chrome.downloads.open(item.rawId);
      return { ok: true, close: true, message: `Opened ${item.title}` };
    }

    case 'show-download': {
      chrome.downloads.show(item.rawId);
      return { ok: true, close: true, message: `Showing ${item.title} in folder` };
    }

    case 'delete-history': {
      await chrome.history.deleteUrl({ url: item.url });
      return { ok: true, close: false, message: 'Removed from history' };
    }

    case 'edit-bookmark': {
      const editUrl = chrome.runtime.getURL(`popup/editBookmark.html?bookmarkId=${encodeURIComponent(item.rawId)}`);
      await chrome.tabs.create({ url: editUrl, active: true });
      return { ok: true, close: true, message: 'Opened bookmark editor' };
    }

    // === WORKSPACES ===
    case 'workspace-save': {
      const name = (msg.name || '').trim();
      if (!name) return { ok: false, message: 'Workspace name required' };
      const winId = targetWindowId || (await chrome.windows.getLastFocused()).id;
      const winTabs = await chrome.tabs.query({ windowId: winId });
      const urls = winTabs
        .filter((t) => t.url && !t.url.startsWith('chrome-extension://'))
        .map((t) => ({ title: t.title || t.url, url: t.url, pinned: Boolean(t.pinned) }));
      if (urls.length === 0) return { ok: false, message: 'No savable tabs in this window' };

      const stored = await chrome.storage.local.get(['cmdpalWorkspaces']);
      const workspaces = Array.isArray(stored.cmdpalWorkspaces) ? stored.cmdpalWorkspaces : [];
      const existingIdx = workspaces.findIndex((w) => w.name.toLowerCase() === name.toLowerCase());
      const entry = {
        id: existingIdx >= 0 ? workspaces[existingIdx].id : `ws-${Date.now()}`,
        name,
        tabs: urls,
        updatedAt: Date.now(),
      };
      if (existingIdx >= 0) workspaces[existingIdx] = entry;
      else workspaces.unshift(entry);
      await chrome.storage.local.set({ cmdpalWorkspaces: workspaces });
      return { ok: true, close: false, message: `Saved Workspace "${name}" (${urls.length} tabs)` };
    }

    case 'workspace-open': {
      const ws = item;
      if (!ws?.tabs?.length) return { ok: false, message: 'Workspace has no tabs' };
      if (msg.replaceWindow && targetWindowId && targetWindowId !== fallbackWindowId) {
        const oldTabs = await chrome.tabs.query({ windowId: targetWindowId });
        for (let i = 0; i < ws.tabs.length; i++) {
          await chrome.tabs.create({
            windowId: targetWindowId,
            url: ws.tabs[i].url,
            pinned: Boolean(ws.tabs[i].pinned),
            active: i === 0,
          });
        }
        const oldIds = oldTabs.filter((t) => !t.pinned).map((t) => t.id);
        if (oldIds.length) await chrome.tabs.remove(oldIds).catch(() => {});
        return { ok: true, close: true, message: `Switched window to "${ws.name}"` };
      } else {
        const newWin = await chrome.windows.create({ url: ws.tabs[0].url, focused: true });
        for (let i = 1; i < ws.tabs.length; i++) {
          await chrome.tabs.create({
            windowId: newWin.id,
            url: ws.tabs[i].url,
            pinned: Boolean(ws.tabs[i].pinned),
            active: false,
          });
        }
        return { ok: true, close: true, message: `Opened Workspace "${ws.name}" (${ws.tabs.length} tabs)` };
      }
    }

    case 'workspace-delete': {
      const stored = await chrome.storage.local.get(['cmdpalWorkspaces']);
      const workspaces = (stored.cmdpalWorkspaces || []).filter((w) => w.id !== item.id);
      await chrome.storage.local.set({ cmdpalWorkspaces: workspaces });
      return { ok: true, close: false, message: `Deleted Workspace "${item.name}"` };
    }

    // === SEO AUDIT & CURRENT-PAGE TOOLS ===
    case 'cmd-seo-snapshot': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) {
        return { ok: false, message: 'Open a live webpage to run SEO Snapshot' };
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPageSeoSnapshot,
      });
      const snapshot = results?.[0]?.result;
      if (!snapshot) return { ok: false, message: 'Could not read page metadata' };
      return { ok: true, close: false, seoSnapshot: snapshot, message: 'SEO Snapshot loaded in Preview Pane' };
    }

    case 'cmd-seo-pagespeed':
    case 'cmd-seo-rich-results':
    case 'cmd-seo-site-index':
    case 'cmd-seo-robots':
    case 'cmd-seo-sitemap':
    case 'cmd-open-wp-admin':
    case 'cmd-open-wayback':
    case 'cmd-open-gsc': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.url || isRestrictedUrl(tab.url)) {
        return { ok: false, message: 'Open a live webpage first' };
      }
      const u = new URL(tab.url);
      let dest = '';
      if (action === 'cmd-seo-pagespeed') {
        dest = `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(tab.url)}`;
      } else if (action === 'cmd-seo-rich-results') {
        dest = `https://search.google.com/test/rich-results?url=${encodeURIComponent(tab.url)}`;
      } else if (action === 'cmd-seo-site-index') {
        dest = `https://www.google.com/search?q=${encodeURIComponent(`site:${u.hostname}${u.pathname}`)}`;
      } else if (action === 'cmd-seo-robots') {
        dest = `${u.origin}/robots.txt`;
      } else if (action === 'cmd-seo-sitemap') {
        dest = `${u.origin}/sitemap.xml`;
      } else if (action === 'cmd-open-wp-admin') {
        dest = `${u.origin}/wp-admin/`;
      } else if (action === 'cmd-open-wayback') {
        dest = `https://web.archive.org/web/*/${tab.url}`;
      } else if (action === 'cmd-open-gsc') {
        const bareHost = u.hostname.replace(/^www\./, '');
        dest = `https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(`sc-domain:${bareHost}`)}`;
      }
      await chrome.tabs.create({ url: dest, active: true });
      return { ok: true, close: true, message: 'Opened in new tab' };
    }

    case 'cmd-seo-inspector': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: installSeoDataLayerBridge });
      } catch {
        // ignore if MAIN world script blocked on restricted page
      }
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/seo-inspector.js'] });
      return { ok: true, close: true, message: 'Smart Palette Inspector toggled' };
    }

    case 'cmd-seo-og-hreflang': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractOgHreflang });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not read OG / hreflang tags' };
      return { ok: true, close: false, seoPanel: { kind: 'og', data }, message: 'OG & Hreflang loaded in sidebar' };
    }

    case 'cmd-seo-wordcount': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractWordCountKeywords });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not analyze page text' };
      return { ok: true, close: false, seoPanel: { kind: 'words', data }, message: `${data.wordCount.toLocaleString()} words analyzed` };
    }

    case 'cmd-seo-http-status': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.url || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const targetUrl = tab.url;
      let status = 0;
      let statusText = '';
      let finalUrl = targetUrl;
      let redirected = false;
      let server = '';
      let contentType = '';
      try {
        let resp = await fetch(targetUrl, { method: 'HEAD', redirect: 'follow', cache: 'no-store' });
        if (resp.status === 405 || resp.status === 403) {
          resp = await fetch(targetUrl, { method: 'GET', redirect: 'follow', cache: 'no-store' });
        }
        status = resp.status;
        statusText = resp.statusText || '';
        finalUrl = resp.url || targetUrl;
        redirected = Boolean(resp.redirected || finalUrl !== targetUrl);
        server = resp.headers.get('server') || '';
        contentType = resp.headers.get('content-type') || '';
      } catch (e) {
        return { ok: false, message: `Status check blocked or failed: ${e.message || e}` };
      }
      return {
        ok: true,
        close: false,
        seoPanel: { kind: 'status', data: { url: targetUrl, finalUrl, status, statusText, redirected, server, contentType } },
        message: `HTTP ${status}${redirected ? ' (Redirected)' : ''}`,
      };
    }

    case 'cmd-seo-headings': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractHeadingOutline });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not read headings' };
      return { ok: true, close: false, seoPanel: { kind: 'headings', data }, message: `${data.total} headings loaded in sidebar` };
    }

    case 'cmd-seo-alt-scan': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanAndHighlightMissingAlt });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not scan images' };
      return { ok: true, close: false, seoPanel: { kind: 'alt', data }, message: data.missingCount ? `${data.missingCount} missing alt (${data.highlighted ? 'highlighted' : 'cleared'})` : 'All images have alt text!' };
    }

    case 'cmd-seo-schema': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractJsonLdSchema });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not read schema' };
      return { ok: true, close: false, seoPanel: { kind: 'schema', data }, message: `${data.count} JSON-LD block${data.count === 1 ? '' : 's'} found` };
    }

    case 'cmd-seo-highlight-links': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: toggleLinkHighlighter });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not highlight links' };
      return {
        ok: true,
        close: true,
        message: data.active ? `Links highlighted: ${data.nofollowCount} nofollow (amber), ${data.externalCount} external (blue)` : 'Link highlights cleared',
      };
    }

    case 'cmd-seo-copy-links-tsv': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.id || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractAllPageLinksTsv });
      const data = results?.[0]?.result;
      if (!data) return { ok: false, message: 'Could not extract links' };
      return { ok: true, close: true, copyText: data.tsv, copyLabel: `${data.count} links (TSV for Sheets)` };
    }

    case 'cmd-copy-title-url-tsv': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.url) return { ok: false, message: 'No active tab URL' };
      const clean = stripTrackingParams(tab.url);
      const tsv = `${(tab.title || '').replace(/[\t\r\n]+/g, ' ').trim()}\t${clean}`;
      return { ok: true, close: true, copyText: tsv, copyLabel: 'Title + Clean URL (TSV)' };
    }

    case 'cmd-copy-all-tabs-tsv': {
      const tabs = await chrome.tabs.query(targetWindowId ? { windowId: targetWindowId } : { currentWindow: true });
      const rows = ['Title	Clean URL'];
      for (const t of tabs) {
        if (!t.url || isRestrictedUrl(t.url)) continue;
        rows.push(`${(t.title || '').replace(/[\t\r\n]+/g, ' ').trim()}\t${stripTrackingParams(t.url)}`);
      }
      return { ok: true, close: true, copyText: rows.join('\n'), copyLabel: `${rows.length - 1} tabs (TSV for Sheets)` };
    }

    case 'cmd-toggle-safe-mode': {
      const cfg = await getSafeModeConfig();
      const durMin = Number(msg.durationMinutes || 0);
      if (durMin > 0) {
        cfg.manual = true;
        cfg.expiresAt = Date.now() + durMin * 60000;
      } else {
        const eff = await getEffectiveSafeMode();
        if (eff.active) {
          cfg.manual = eff.autoDetected ? false : null;
          cfg.expiresAt = 0;
        } else {
          cfg.manual = true;
          cfg.expiresAt = 0;
        }
      }
      await chrome.storage.local.set({ cmdpalSafeMode: cfg }).catch(() => {});
      const next = await getEffectiveSafeMode();
      return {
        ok: true,
        close: false,
        safeMode: next,
        message: next.active
          ? `Screen-Share Safe Mode ON (${next.reason || 'Active'})`
          : 'Screen-Share Safe Mode OFF',
      };
    }

    case 'cmd-safe-window-only': {
      const cfg = await getSafeModeConfig();
      cfg.currentWindowOnly = !cfg.currentWindowOnly;
      await chrome.storage.local.set({ cmdpalSafeMode: cfg }).catch(() => {});
      const next = await getEffectiveSafeMode();
      return {
        ok: true,
        close: false,
        safeMode: next,
        message: cfg.currentWindowOnly
          ? 'Safe Mode: Current Window Tabs Only ON'
          : 'Safe Mode: All Windows Tabs visible',
      };
    }

    case 'cmd-safe-hide-domain': {
      const domain = String(msg.domain || '').toLowerCase().replace(/^www\./, '').trim();
      if (!domain) return { ok: false, message: 'No domain to hide' };
      const cfg = await getSafeModeConfig();
      cfg.customAllow = cfg.customAllow.filter((d) => d !== domain);
      if (!cfg.customBlock.includes(domain)) cfg.customBlock.push(domain);
      await chrome.storage.local.set({ cmdpalSafeMode: cfg }).catch(() => {});
      const next = await getEffectiveSafeMode();
      return { ok: true, close: false, safeMode: next, message: `Hidden "${domain}" in Safe Mode` };
    }

    case 'cmd-safe-allow-domain': {
      const domain = String(msg.domain || '').toLowerCase().replace(/^www\./, '').trim();
      if (!domain) return { ok: false, message: 'No domain to allow' };
      const cfg = await getSafeModeConfig();
      cfg.customBlock = cfg.customBlock.filter((d) => d !== domain);
      if (!cfg.customAllow.includes(domain)) cfg.customAllow.push(domain);
      await chrome.storage.local.set({ cmdpalSafeMode: cfg }).catch(() => {});
      const next = await getEffectiveSafeMode();
      return { ok: true, close: false, safeMode: next, message: `Allowed "${domain}" in Safe Mode` };
    }

    case 'cmd-reset-learning': {
      await chrome.storage.local.remove([
        'cmdpalProfile',
        'cmdpalTransitions',
        'cmdpalDwellStats',
        'cmdpalContextHabits',
        'cmdpalSkipPenalties',
        'cmdpalUsage',
      ]).catch(() => {});
      dwellStatsCache = {};
      transitionsCache = {};
      return { ok: true, close: false, message: 'Cleared all local ranking & personalization data' };
    }

    case 'cmd-open-incognito': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.url || isRestrictedUrl(tab.url)) return { ok: false, message: 'Open a live webpage first' };
      await chrome.windows.create({ url: tab.url, incognito: true, focused: true });
      return { ok: true, close: true, message: 'Opened in Incognito window' };
    }

    case 'cmd-copy-clean-url': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.url) return { ok: false, message: 'No active tab URL' };
      return { ok: true, close: false, copyValue: stripTrackingParams(tab.url), copyLabel: 'Clean URL' };
    }

    case 'cmd-copy-all-tab-urls': {
      const winId = targetWindowId || (await chrome.windows.getLastFocused()).id;
      const winTabs = await chrome.tabs.query({ windowId: winId });
      const urls = winTabs.filter((t) => t.url && /^https?:/.test(t.url)).map((t) => t.url);
      if (!urls.length) return { ok: false, message: 'No webpage tabs to copy' };
      return { ok: true, close: false, copyValue: urls.join('\n'), copyLabel: `${urls.length} tab URLs` };
    }

    // === PERFORMANCE & TAB SLEEPING ===
    case 'cmd-sleep-inactive': {
      const winId = targetWindowId || (await chrome.windows.getLastFocused()).id;
      const winTabs = await chrome.tabs.query({ windowId: winId });
      let slept = 0;
      for (const t of winTabs) {
        if (t.active || t.pinned || t.audible || t.discarded) continue;
        try {
          await chrome.tabs.discard(t.id);
          slept++;
        } catch {
          // skip undiscardable tabs
        }
      }
      return {
        ok: true,
        close: false,
        message: slept > 0 ? `Put ${slept} inactive tab${slept === 1 ? '' : 's'} to sleep to free RAM` : 'No eligible background tabs to sleep',
      };
    }

    case 'cmd-bookmark-current': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab?.url || isRestrictedUrl(tab.url)) return { ok: false, message: 'Cannot bookmark this browser page' };
      const existing = await chrome.bookmarks.search({ url: tab.url });
      if (existing.length > 0) return { ok: true, close: false, message: 'Page is already bookmarked' };
      await chrome.bookmarks.create({ title: tab.title || tab.url, url: tab.url });
      cachedBookmarks = null;
      return { ok: true, close: false, message: `Bookmarked "${tab.title || tab.url}"` };
    }

    case 'cmd-close-duplicates': {
      const allTabs = await chrome.tabs.query({});
      const seen = new Set();
      const dupIds = [];
      for (const t of allTabs) {
        if (!t.url || t.windowId === fallbackWindowId) continue;
        const key = `${t.incognito ? '1' : '0'}|${getHistoryDedupeKey(t.url)}`;
        if (seen.has(key) && !t.pinned) dupIds.push(t.id);
        else seen.add(key);
      }
      if (dupIds.length > 0) await chrome.tabs.remove(dupIds);
      return {
        ok: true,
        close: false,
        message: dupIds.length > 0 ? `Closed ${dupIds.length} duplicate tab${dupIds.length === 1 ? '' : 's'}` : 'No duplicate tabs found',
      };
    }

    case 'cmd-smart-toggle-audio': {
      // Live query across ALL windows (never uses stale cached state.tabs)
      const allTabs = await chrome.tabs.query({});
      const audibleUnmuted = allTabs.filter((t) => t.audible && !t.mutedInfo?.muted);
      if (audibleUnmuted.length > 0) {
        for (const t of audibleUnmuted) {
          await chrome.tabs.update(t.id, { muted: true });
        }
        const label = audibleUnmuted.length === 1 ? `"${(audibleUnmuted[0].title || 'tab').slice(0, 32)}"` : `${audibleUnmuted.length} audio tabs`;
        return { ok: true, close: false, message: `Muted ${label}` };
      }
      // If none are unmuted+audible, check if any audible tab is currently muted and unmute it
      const audibleMuted = allTabs.filter((t) => t.audible && t.mutedInfo?.muted);
      if (audibleMuted.length > 0) {
        for (const t of audibleMuted) {
          await chrome.tabs.update(t.id, { muted: false });
        }
        return { ok: true, close: false, message: `Unmuted "${(audibleMuted[0].title || 'tab').slice(0, 32)}"` };
      }
      // Fallback: if user has a muted tab (e.g., muted YouTube/Spotify whose audible flag dropped), unmute the most recent one
      const anyMuted = allTabs.filter((t) => t.mutedInfo?.muted).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
      if (anyMuted.length > 0) {
        await chrome.tabs.update(anyMuted[0].id, { muted: false });
        return { ok: true, close: false, message: `Unmuted "${(anyMuted[0].title || 'tab').slice(0, 32)}"` };
      }
      // Final fallback: mute the highlighted tab if provided
      if (item?.type === 'tab' && item.rawId) {
        const nextMuted = !item.muted;
        await chrome.tabs.update(item.rawId, { muted: nextMuted });
        return { ok: true, close: false, message: `${nextMuted ? 'Muted' : 'Unmuted'} "${(item.title || 'tab').slice(0, 32)}"` };
      }
      return { ok: false, close: false, message: 'No audio tab detected (tab may be silent or paused)' };
    }

    case 'cmd-mute-all': {
      const audible = await chrome.tabs.query({ audible: true });
      let count = 0;
      for (const t of audible) {
        if (!t.mutedInfo?.muted) {
          await chrome.tabs.update(t.id, { muted: true });
          count++;
        }
      }
      return {
        ok: true,
        close: false,
        message: count > 0 ? `Muted ${count} audible tab${count === 1 ? '' : 's'}` : 'No unmuted audible tabs',
      };
    }

    case 'cmd-unmute-all': {
      const muted = await chrome.tabs.query({ muted: true });
      for (const t of muted) await chrome.tabs.update(t.id, { muted: false });
      return {
        ok: true,
        close: false,
        message: muted.length > 0 ? `Unmuted ${muted.length} tab${muted.length === 1 ? '' : 's'}` : 'No muted tabs found',
      };
    }

    case 'cmd-close-right': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab) return { ok: false, message: 'No active tab' };
      const winTabs = await chrome.tabs.query({ windowId: tab.windowId });
      const toClose = winTabs.filter((t) => t.index > tab.index && !t.pinned).map((t) => t.id);
      if (toClose.length > 0) await chrome.tabs.remove(toClose);
      return {
        ok: true,
        close: false,
        message: toClose.length > 0 ? `Closed ${toClose.length} tab${toClose.length === 1 ? '' : 's'} to the right` : 'No tabs to the right',
      };
    }

    case 'cmd-pin-active': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab) return { ok: false, message: 'No active tab' };
      await chrome.tabs.update(tab.id, { pinned: !tab.pinned });
      return { ok: true, close: false, message: !tab.pinned ? 'Pinned active tab' : 'Unpinned active tab' };
    }

    case 'cmd-move-new-window': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab) return { ok: false, message: 'No active tab' };
      await chrome.windows.create({ tabId: tab.id, focused: true });
      return { ok: true, close: true, message: 'Moved tab to new window' };
    }

    case 'cmd-group-by-domain': {
      if (!chrome.tabs.group) return { ok: false, message: 'Tab Groups not supported' };
      const winId = targetWindowId || (await chrome.windows.getLastFocused()).id;
      const winTabs = await chrome.tabs.query({ windowId: winId });
      const byHost = new Map();
      for (const t of winTabs) {
        if (t.pinned || !t.url || t.groupId !== -1) continue;
        try {
          const host = new URL(t.url).hostname.replace(/^www\./, '');
          if (!host) continue;
          if (!byHost.has(host)) byHost.set(host, []);
          byHost.get(host).push(t.id);
        } catch {
          // skip
        }
      }
      let groupsCreated = 0;
      const paletteColors = ['blue', 'purple', 'cyan', 'green', 'orange', 'pink', 'yellow'];
      for (const [host, ids] of byHost.entries()) {
        if (ids.length >= 2) {
          const groupId = await chrome.tabs.group({ tabIds: ids });
          if (chrome.tabGroups?.update) {
            await chrome.tabGroups.update(groupId, {
              title: host.split('.')[0],
              color: paletteColors[groupsCreated % paletteColors.length],
            });
          }
          groupsCreated++;
        }
      }
      return {
        ok: true,
        close: false,
        message: groupsCreated > 0 ? `Created ${groupsCreated} tab group${groupsCreated === 1 ? '' : 's'}` : 'Need 2+ ungrouped tabs on the same domain',
      };
    }

    case 'cmd-hard-reload': {
      const tab = await getActiveTabInfo(targetTabId, targetWindowId);
      if (!tab) return { ok: false, message: 'No active tab' };
      await chrome.tabs.reload(tab.id, { bypassCache: true });
      return { ok: true, close: true, message: 'Hard reloaded page (cache bypassed)' };
    }

    case 'cmd-focus-mode': {
      const winId = targetWindowId || (await chrome.windows.getLastFocused()).id;
      const winTabs = await chrome.tabs.query({ windowId: winId });
      let mutedCount = 0;
      let sleptCount = 0;
      for (const t of winTabs) {
        if (t.active || t.pinned) continue;
        if (t.audible && !t.mutedInfo?.muted) {
          try {
            await chrome.tabs.update(t.id, { muted: true });
            mutedCount++;
          } catch {}
        }
        if (!t.discarded && !t.audible) {
          try {
            await chrome.tabs.discard(t.id);
            sleptCount++;
          } catch {}
        }
      }
      return {
        ok: true,
        close: true,
        message: `Focus Mode: muted ${mutedCount}, slept ${sleptCount} background tab${sleptCount === 1 ? '' : 's'}`,
      };
    }

    case 'cmd-start-timer': {
      const mins = Math.max(0.1, Number(extra.minutes) || 0);
      if (!mins || !chrome.alarms?.create) return { ok: false, message: 'Timer unavailable' };
      const alarmName = `cmdpal-timer:${Date.now()}`;
      const label = (extra.label || '').trim();
      const durationText = extra.durationText || `${mins}m`;
      const store = await chrome.storage.local.get(['cmdpalActiveTimers']);
      const timers = store?.cmdpalActiveTimers || {};
      timers[alarmName] = { label, durationText, endsAt: Date.now() + mins * 60000 };
      await chrome.storage.local.set({ cmdpalActiveTimers: timers });
      chrome.alarms.create(alarmName, { delayInMinutes: mins });
      return {
        ok: true,
        close: true,
        message: label ? `Timer set for ${durationText}: ${label}` : `Timer set for ${durationText}`,
      };
    }

    case 'cmd-reopen-closed': {
      if (!chrome.sessions?.restore) return { ok: false, message: 'Sessions API unavailable' };
      await chrome.sessions.restore();
      return { ok: true, close: true, message: 'Restored last closed tab' };
    }

    case 'cmd-open-manager': {
      await chrome.tabs.create({ url: chrome.runtime.getURL('popup/bookmarkManager.html'), active: true });
      return { ok: true, close: true, message: 'Opened Bookmark Manager' };
    }

    case 'cmd-open-options': {
      await chrome.tabs.create({ url: chrome.runtime.getURL('popup/bookmarkManager.html#options'), active: true });
      return { ok: true, close: true, message: 'Opened Options' };
    }

    case 'bookmark-url': {
      if (!item?.url || !/^https?:/.test(item.url)) {
        return { ok: false, message: 'Cannot bookmark this item' };
      }
      await chrome.bookmarks.create({ title: item.title || item.url, url: item.url });
      cachedBookmarks = null;
      return { ok: true, close: false, message: `Bookmarked "${item.title || item.url}"` };
    }

    default:
      return { ok: false, message: `Unknown action: ${action}` };
  }
}

function installSeoDataLayerBridge() {
  if (window.__cmdpalSeoBridgeActive) {
    window.postMessage({ __cmdpalSeoHello: true }, '*');
    return;
  }
  window.__cmdpalSeoBridgeActive = true;

  const extractEvent = (item) => {
    try {
      if (!item || typeof item !== 'object') return null;
      const name = item.event || (Array.isArray(item) && item[0] === 'event' ? item[1] : null) || (item[0] === 'event' ? item[1] : null);
      if (!name) return null;
      let preview = '';
      try {
        const clone = {};
        for (const k of Object.keys(item)) {
          if (k === 'event' || k === 'gtm.uniqueEventId') continue;
          const v = item[k];
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') clone[k] = v;
        }
        const s = JSON.stringify(clone);
        if (s && s !== '{}') preview = s;
      } catch {}
      return { name: String(name), preview, time: new Date().toLocaleTimeString() };
    } catch {
      return null;
    }
  };

  const sendInitSnapshot = () => {
    const gtmIds = window.google_tag_manager ? Object.keys(window.google_tag_manager).filter((k) => /^GTM-|^G-/.test(k)) : [];
    const existingEvents = [];
    if (Array.isArray(window.dataLayer)) {
      for (const entry of window.dataLayer.slice(-30)) {
        const ev = extractEvent(entry);
        if (ev) existingEvents.push(ev);
      }
    }
    window.postMessage({ __cmdpalSeoBridge: true, kind: 'init', gtmIds, events: existingEvents }, '*');
  };
  sendInitSnapshot();

  let origPush = null;
  if (Array.isArray(window.dataLayer)) {
    origPush = window.dataLayer.push.bind(window.dataLayer);
    window.dataLayer.push = function (...args) {
      for (const a of args) {
        const ev = extractEvent(a);
        if (ev) window.postMessage({ __cmdpalSeoBridge: true, kind: 'push', events: [ev] }, '*');
      }
      return origPush(...args);
    };
  }

  const onBridgeMsg = (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.__cmdpalSeoHello) {
      sendInitSnapshot();
      return;
    }
    if (e.data.__cmdpalSeoTeardown) {
      if (origPush && Array.isArray(window.dataLayer)) {
        window.dataLayer.push = origPush;
      }
      window.__cmdpalSeoBridgeActive = false;
      window.removeEventListener('message', onBridgeMsg);
    }
  };
  window.addEventListener('message', onBridgeMsg);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'CMDPAL_GET_DATA') {
    const senderTabId = sender?.tab?.id ?? null;
    const canUsePrefetch =
      msg.stage === 'fast' &&
      msg.mode === 'overlay' &&
      prefetchedFastData &&
      prefetchedFastData.tabId === senderTabId &&
      Date.now() - prefetchedFastData.at < 2500;
    const dataPromise = canUsePrefetch
      ? prefetchedFastData.promise.then((d) => d || gatherPaletteData(sender, msg))
      : gatherPaletteData(sender, msg);
    if (canUsePrefetch) prefetchedFastData = null;
    dataPromise
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (msg.type === 'CMDPAL_GET_FULL_HISTORY') {
    (async () => {
      try {
        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
        let rawHistory = cachedHistoryRaw && Date.now() - cachedHistoryAt < STATIC_CACHE_TTL_MS ? cachedHistoryRaw : null;
        if (!rawHistory) {
          rawHistory = await chrome.history.search({ text: '', startTime: thirtyDaysAgo, maxResults: 3000 });
          cachedHistoryRaw = rawHistory;
          cachedHistoryAt = Date.now();
        }
        const openTabs = await chrome.tabs.query({});
        const openKeys = new Set(openTabs.filter((t) => !t.incognito).map((t) => getHistoryDedupeKey(t.url)));
        const items = dedupeHistoryEntries(rawHistory, openKeys, 1500);
        mineColdStartProfile(false);
        sendResponse({ ok: true, history: items });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (msg.type === 'CMDPAL_SEO_FETCH_RAW' && msg.url) {
    (async () => {
      try {
        const t0 = Date.now();
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 12000);
        let resp;
        try {
          resp = await fetch(msg.url, { method: 'GET', redirect: 'follow', credentials: 'omit', signal: ac.signal });
        } finally {
          clearTimeout(timer);
        }
        const ttfbMs = Date.now() - t0;
        const headers = {};
        for (const h of ['x-robots-tag', 'link', 'cache-control', 'server', 'content-type', 'vary', 'content-encoding', 'strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-powered-by', 'cf-ray', 'x-vercel-id', 'x-cache', 'age', 'x-netlify-id']) {
          const val = resp.headers.get(h);
          if (val) headers[h] = val;
        }
        const rawText = await resp.text();
        sendResponse({
          ok: true,
          data: {
            status: resp.status,
            redirected: resp.redirected,
            finalUrl: resp.url,
            ttfbMs,
            headers,
            html: rawText.slice(0, 450000),
          },
        });
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
    })();
    return true;
  }

  if (msg.type === 'CMDPAL_GET_HISTORY_DETAILS') {
    getHistoryDetails(msg.url)
      .then((details) => sendResponse({ ok: true, details }))
      .catch(() => sendResponse({ ok: false, details: null }));
    return true;
  }

  if (msg.type === 'CMDPAL_GOOGLE_SUGGEST') {
    fetchGoogleSuggestions(msg.query)
      .then((suggestions) => sendResponse({ ok: true, suggestions }))
      .catch(() => sendResponse({ ok: false, suggestions: [] }));
    return true;
  }

  if (msg.type === 'CMDPAL_RUN_ACTION') {
    (async () => {
      try {
        if (msg.clearDraft) {
          await chrome.storage.local.set({ cmdpalLastQuery: '', cmdpalLastScope: 'all' }).catch(() => {});
        }
        const res = await runAction(msg, sender);
        if (res?.close) {
          await chrome.storage.local.set({ cmdpalLastQuery: '', cmdpalLastScope: 'all' }).catch(() => {});
        }
        sendResponse(res);
      } catch (err) {
        sendResponse({ ok: false, message: String(err) });
      }
    })();
    return true;
  }

  if (msg.type === 'CMDPAL_CLOSE_OVERLAY') {
    if (msg.reason === 'shortcut') {
      lastShortcutCloseAt = Date.now();
    }
    if (msg.mode === 'window') {
      closeAnyOpenPaletteWindows().finally(() => sendResponse({ ok: true }));
      return true;
    }
    if (sender?.tab?.id) {
      chrome.tabs.sendMessage(sender.tab.id, { type: 'CMDPAL_CLOSE' }).catch(() => {});
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === 'CMDPAL_RESIZE_OVERLAY') {
    if (msg.mode === 'window' && fallbackWindowId !== null) {
      chrome.windows.update(fallbackWindowId, { width: msg.preview ? 940 : 760 }).catch(() => {});
    } else if (sender?.tab?.id) {
      chrome.tabs.sendMessage(sender.tab.id, { type: 'CMDPAL_RESIZE', preview: Boolean(msg.preview) }).catch(() => {});
    }
    sendResponse({ ok: true });
  }
});
