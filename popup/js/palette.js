/**
 * Windows 11 Command Palette — Live Extension UI Controller (v4.0.0)
 * - Client Workspaces (w): save current window tabs, switch, open in new window, update, delete
 * - Current-Page SEO Snapshot & 1-keystroke Audit Launchers (PageSpeed, Rich Results, site:, robots.txt, sitemap.xml)
 * - Deduplicated History (latest URL only), Searchable Recently Closed Tabs, and Downloads (d)
 * - Hardware-friendly Tab Sleeping (chrome.tabs.discard) & Performance Mode (reduced blur)
 * - Frameless toolbar popup fallback on chrome:// & New Tab pages (no Windows title bar)
 * - Live Google Autocomplete + Search Bangs (g, yt, gh, maps, amzn) + Smart Frecency Ranking
 * - Default Precise search (persisted), Auto/Dark/Light device theme, Always opens links in new tab
 */

const params = new URLSearchParams(window.location.search);
const RUN_MODE = params.get('mode') === 'window' ? 'window' : params.get('mode') === 'popup' ? 'popup' : 'overlay';
const IS_INCOGNITO = params.get('incognito') === '1';
const IS_MAC = /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent || navigator.platform || '');
const INITIAL_PREVIEW = params.get('preview') === '1';
const SOURCE_WINDOW_ID = params.get('sourceWindowId') || '';
const SOURCE_TAB_ID = params.get('sourceTabId') || '';

if (RUN_MODE === 'window') document.body.classList.add('mode-window');
if (RUN_MODE === 'popup') document.body.classList.add('mode-popup');

const SEARCH_ENGINES = {
  google: {
    label: 'Google',
    icon: 'G',
    placeholder: 'Search Google...',
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  youtube: {
    label: 'YouTube',
    icon: 'YT',
    placeholder: 'Search YouTube...',
    buildUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  github: {
    label: 'GitHub',
    icon: 'GH',
    placeholder: 'Search GitHub...',
    buildUrl: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
  },
  maps: {
    label: 'Maps',
    icon: 'GM',
    placeholder: 'Search Maps...',
    buildUrl: (q) => `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
  },
  amazon: {
    label: 'Amazon',
    icon: 'AZ',
    placeholder: 'Search Amazon...',
    buildUrl: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
  },
};

const BUILTIN_COMMANDS = [
  {
    id: 'cmd-toggle-safe-mode',
    type: 'command',
    actionKey: 'cmd-toggle-safe-mode',
    slash: '/safe',
    title: 'Toggle Screen-Share Safe Mode',
    subtitle: 'Hide personal & sensitive history during calls while keeping work history searchable (also: /safe 30m, /safe 1h)',
    keywords: 'safe meeting shield privacy screen share present call hide history nsfw',
    shortcut: '/safe',
  },
  {
    id: 'cmd-safe-window-only',
    type: 'command',
    actionKey: 'cmd-safe-window-only',
    slash: '/safewindow',
    title: 'Safe Mode: Toggle Current Window Tabs Only',
    subtitle: 'Isolate open tabs to only the current browser window during client screen shares',
    keywords: 'safe window isolate client tabs privacy meeting',
    shortcut: '/safewindow',
  },
  {
    id: 'cmd-reset-learning',
    type: 'command',
    actionKey: 'cmd-reset-learning',
    slash: '/resetdata',
    title: 'Clear Local Personalization & Ranking Data',
    subtitle: 'Wipe locally stored usage counts, dwell stats, and transitions (100% on-device)',
    keywords: 'reset clear learning privacy data forget wipe local storage',
    shortcut: '/resetdata',
  },
  // Workspaces
  {
    id: 'cmd-ws-save',
    type: 'command',
    title: 'Save Current Window as Workspace',
    subtitle: 'Save all tabs in this window as a named workspace (e.g., Client A)',
    shortcut: 'Workspace',
    actionKey: 'local-workspace-save',
  },
  {
    id: 'cmd-shortcut-add',
    type: 'command',
    title: 'Add Custom Shortcut / Snippet',
    subtitle: 'Bind keywords (e.g. "client gsc") to any URL or reusable text snippet',
    shortcut: 's ',
    slash: '/shortcut',
    keywords: 'shortcut snippet trigger alias',
    actionKey: 'local-shortcut-add',
  },
  {
    id: 'cmd-shortcut-manage',
    type: 'command',
    title: 'View & Manage Custom Shortcuts',
    subtitle: 'List all saved shortcuts & snippets to edit (F2) or delete (Shift+Del)',
    shortcut: '/shortcuts',
    slash: '/shortcuts',
    keywords: 'shortcuts snippets list view manage edit delete remove custom',
    actionKey: 'local-shortcut-manage',
  },
  // Instant Office Creation (Google Workspace — uses Default Google Account u/N)
  {
    id: 'cmd-new-doc',
    type: 'command',
    title: 'New Google Doc',
    subtitle: 'Create a blank Google Document in a new tab',
    shortcut: '/doc',
    slash: '/doc',
    keywords: 'new doc docs document google doc write',
    googlePath: 'https://docs.google.com/document/u/{u}/create',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-sheet',
    type: 'command',
    title: 'New Google Sheet',
    subtitle: 'Create a blank Google Spreadsheet in a new tab',
    shortcut: '/sheet',
    slash: '/sheet',
    keywords: 'new sheet sheets spreadsheet google sheet',
    googlePath: 'https://docs.google.com/spreadsheets/u/{u}/create',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-slide',
    type: 'command',
    title: 'New Google Slide',
    subtitle: 'Create a blank Google Slides deck in a new tab',
    shortcut: '/slide',
    slash: '/slide',
    keywords: 'new slide slides presentation deck google slide',
    googlePath: 'https://docs.google.com/presentation/u/{u}/create',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-form',
    type: 'command',
    title: 'New Google Form',
    subtitle: 'Create a blank Google Form in a new tab',
    shortcut: '/form',
    slash: '/form',
    keywords: 'new form forms survey questionnaire',
    googlePath: 'https://docs.google.com/forms/u/{u}/create',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-cal',
    type: 'command',
    title: 'New Google Calendar Event',
    subtitle: 'Schedule a new event in Google Calendar',
    shortcut: '/cal',
    slash: '/cal',
    keywords: 'new cal calendar event schedule meeting invite',
    googlePath: 'https://calendar.google.com/calendar/u/{u}/r/eventedit',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-meet',
    type: 'command',
    title: 'New Google Meet Call',
    subtitle: 'Start an instant Google Meet video call',
    shortcut: '/meet',
    slash: '/meet',
    keywords: 'new meet meeting call video google meet',
    googlePath: 'https://meet.google.com/new?authuser={u}',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-mail',
    type: 'command',
    title: 'New Gmail Compose',
    subtitle: 'Open a blank Gmail compose window',
    shortcut: '/mail',
    slash: '/mail',
    keywords: 'new mail email gmail compose write send',
    googlePath: 'https://mail.google.com/mail/u/{u}/?view=cm&fs=1',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-new-keep',
    type: 'command',
    title: 'New Google Keep Note',
    subtitle: 'Open Google Keep to jot down a quick note',
    shortcut: '/keep',
    slash: '/keep',
    keywords: 'new keep note notes memo checklist',
    googlePath: 'https://keep.google.com/u/{u}/#home',
    actionKey: 'local-google-new',
  },
  {
    id: 'cmd-google-account',
    type: 'command',
    title: 'Switch Default Google Account (for /doc, /sheet, /meet)',
    subtitle: 'Cycle which Google account index (u/0, u/1, u/2...) opens /doc, /sheet, /cal, /meet & /mail',
    shortcut: '/account',
    slash: '/account',
    keywords: 'account google profile work authuser switch u0 u1',
    actionKey: 'local-cycle-google-account',
  },
  // Microsoft 365 & Design/Notes Creation
  {
    id: 'cmd-new-word',
    type: 'command',
    title: 'New Microsoft Word Document',
    subtitle: 'Create a new Word document online (word.new)',
    shortcut: '/word',
    slash: '/word',
    keywords: 'new word docx microsoft office document',
    openUrl: 'https://word.new',
    actionKey: 'local-open-new',
  },
  {
    id: 'cmd-new-excel',
    type: 'command',
    title: 'New Microsoft Excel Workbook',
    subtitle: 'Create a new Excel spreadsheet online (excel.new)',
    shortcut: '/excel',
    slash: '/excel',
    keywords: 'new excel xlsx microsoft spreadsheet workbook',
    openUrl: 'https://excel.new',
    actionKey: 'local-open-new',
  },
  {
    id: 'cmd-new-ppt',
    type: 'command',
    title: 'New Microsoft PowerPoint Deck',
    subtitle: 'Create a new PowerPoint presentation online (ppt.new)',
    shortcut: '/ppt',
    slash: '/ppt',
    keywords: 'new ppt powerpoint pptx microsoft slides deck',
    openUrl: 'https://ppt.new',
    actionKey: 'local-open-new',
  },
  {
    id: 'cmd-new-notion',
    type: 'command',
    title: 'New Notion Page',
    subtitle: 'Create a fresh Notion page (notion.new)',
    shortcut: '/notion',
    slash: '/notion',
    keywords: 'new notion page wiki note',
    openUrl: 'https://notion.new',
    actionKey: 'local-open-new',
  },
  {
    id: 'cmd-new-canva',
    type: 'command',
    title: 'New Canva Design',
    subtitle: 'Start a new Canva design (canva.new)',
    shortcut: '/canva',
    slash: '/canva',
    keywords: 'new canva design graphic banner',
    openUrl: 'https://canva.new',
    actionKey: 'local-open-new',
  },
  {
    id: 'cmd-new-miro',
    type: 'command',
    title: 'New Miro Board',
    subtitle: 'Start a new Miro whiteboard (miro.new)',
    shortcut: '/miro',
    slash: '/miro',
    keywords: 'new miro board whiteboard diagram',
    openUrl: 'https://miro.new',
    actionKey: 'local-open-new',
  },
  // Daily Office Utilities
  {
    id: 'cmd-copy-title-url-clean',
    type: 'command',
    title: 'Copy Current Page as Title — URL',
    subtitle: 'Copy active tab as "Page Title — https://..." ready for Slack, Teams, or Email',
    shortcut: '/copy',
    slash: '/copy',
    keywords: 'copy title url link share slack teams email',
    actionKey: 'local-copy-title-url',
  },
  {
    id: 'cmd-copy-all-tabs-clean',
    type: 'command',
    title: 'Copy All Open Tabs (Clean Bullet List)',
    subtitle: 'Copy every open tab in this window as "- Title — URL" for sharing or handoffs',
    shortcut: '/copytabs',
    slash: '/copytabs',
    keywords: 'copytabs copy tabs links bullet list share handoff',
    actionKey: 'local-copy-all-tabs-clean',
  },
  {
    id: 'cmd-focus-mode',
    type: 'command',
    title: 'Focus Mode (Mute & Sleep Background Tabs)',
    subtitle: 'Silence audio and sleep unpinned background tabs so you can focus',
    shortcut: '/focus',
    slash: '/focus',
    keywords: 'focus mode mute sleep quiet concentrate distractions',
    actionKey: 'cmd-focus-mode',
  },
  {
    id: 'cmd-hard-reload',
    type: 'command',
    title: 'Hard Reload Current Page (Bypass Cache)',
    subtitle: 'Force-refresh the active tab ignoring cached assets',
    shortcut: '/reload',
    slash: '/reload',
    keywords: 'reload refresh hard cache clear stuck',
    actionKey: 'cmd-hard-reload',
  },
  {
    id: 'cmd-timer-hint',
    type: 'command',
    title: 'Quick Timer — Type "timer 25m" or "remind 10m standup"',
    subtitle: 'Press Enter to fill "timer 25m " and start a desktop notification timer',
    shortcut: '/timer',
    slash: '/timer',
    keywords: 'timer pomodoro alarm remind countdown minutes',
    actionKey: 'local-timer-hint',
  },
  {
    id: 'cmd-tz-hint',
    type: 'command',
    title: 'Timezone Converter — Type "3pm est to ist" or "time in london"',
    subtitle: 'Press Enter to try an instant timezone conversion right in the search bar',
    shortcut: '/tz',
    slash: '/tz',
    keywords: 'tz timezone time zone convert est pst ist utc gmt london tokyo',
    actionKey: 'local-tz-hint',
  },
  {
    id: 'cmd-seo-inspector',
    type: 'command',
    title: 'Smart Palette Inspector (Docked SEO & Dev Sidebar)',
    subtitle: 'Open live acrylic sidebar: Verdicts, Tech Stack, Raw vs JS, SERP/Schema, CWV/Assets, Tracking, X-Ray & Compare',
    shortcut: 'DevTools',
    actionKey: 'cmd-seo-inspector',
  },
  {
    id: 'cmd-seo-og-hreflang',
    type: 'command',
    title: 'SEO: Open Graph & Hreflang Check',
    subtitle: 'Preview og:title, og:image, Twitter card & hreflang tags in sidebar',
    shortcut: 'OG',
    actionKey: 'cmd-seo-og-hreflang',
  },
  {
    id: 'cmd-seo-wordcount',
    type: 'command',
    title: 'SEO: Word Count & Top Keywords',
    subtitle: 'Analyze word count, reading time & top keyword densities in sidebar',
    shortcut: 'Copy',
    actionKey: 'cmd-seo-wordcount',
  },
  {
    id: 'cmd-seo-http-status',
    type: 'command',
    title: 'SEO: Check HTTP Status / Redirect',
    subtitle: 'Check live HTTP status code (200/301/404), redirect target & headers',
    shortcut: 'HTTP',
    actionKey: 'cmd-seo-http-status',
  },
  // SEO & Audit Commands
  {
    id: 'cmd-seo-snapshot',
    type: 'command',
    title: 'SEO Snapshot (Current Page)',
    subtitle: 'Inspect live Title, Meta Description, Canonical, Robots/noindex, H1s & Schema',
    shortcut: 'SEO',
    actionKey: 'cmd-seo-snapshot',
  },
  {
    id: 'cmd-seo-pagespeed',
    type: 'command',
    title: 'SEO: Check Current Page in PageSpeed Insights',
    subtitle: 'Run Core Web Vitals & performance audit on the active tab URL',
    shortcut: 'SEO',
    actionKey: 'cmd-seo-pagespeed',
  },
  {
    id: 'cmd-seo-rich-results',
    type: 'command',
    title: 'SEO: Check Current Page in Rich Results Test',
    subtitle: 'Validate structured data & JSON-LD schema on the active tab URL',
    shortcut: 'SEO',
    actionKey: 'cmd-seo-rich-results',
  },
  {
    id: 'cmd-seo-site-index',
    type: 'command',
    title: 'SEO: Google Index Check (site: current URL)',
    subtitle: 'Check if the active page is indexed in Google Search',
    shortcut: 'SEO',
    actionKey: 'cmd-seo-site-index',
  },
  {
    id: 'cmd-seo-robots',
    type: 'command',
    title: 'SEO: Open /robots.txt (Current Site)',
    subtitle: 'Open robots.txt for the active tab domain in a new tab',
    shortcut: 'SEO',
    actionKey: 'cmd-seo-robots',
  },
  {
    id: 'cmd-seo-sitemap',
    type: 'command',
    title: 'SEO: Open /sitemap.xml (Current Site)',
    subtitle: 'Open sitemap.xml for the active tab domain in a new tab',
    shortcut: 'SEO',
    actionKey: 'cmd-seo-sitemap',
  },
  {
    id: 'cmd-seo-headings',
    type: 'command',
    title: 'SEO: Heading Outline (H1–H6)',
    subtitle: 'Inspect page heading hierarchy in sidebar & flag skipped levels or missing H1s',
    shortcut: 'Audit',
    actionKey: 'cmd-seo-headings',
  },
  {
    id: 'cmd-seo-alt-scan',
    type: 'command',
    title: 'SEO: Missing Alt Text Scanner',
    subtitle: 'List images missing alt text in sidebar & toggle red outlines on the live page',
    shortcut: 'Audit',
    actionKey: 'cmd-seo-alt-scan',
  },
  {
    id: 'cmd-seo-schema',
    type: 'command',
    title: 'SEO: View JSON-LD Schema',
    subtitle: 'Pretty-print structured data blocks on the active page in sidebar with Copy',
    shortcut: 'Schema',
    actionKey: 'cmd-seo-schema',
  },
  {
    id: 'cmd-seo-highlight-links',
    type: 'command',
    title: 'SEO: Highlight Nofollow & External Links',
    subtitle: 'Toggle amber (nofollow/sponsored) & blue (external) link outlines on page',
    shortcut: 'Links',
    actionKey: 'cmd-seo-highlight-links',
  },
  {
    id: 'cmd-seo-copy-links-tsv',
    type: 'command',
    title: 'SEO: Copy All Page Links (TSV for Sheets)',
    subtitle: 'Copy Anchor Text, URL, Internal/External & Rel columns ready for Google Sheets',
    shortcut: 'Sheets',
    actionKey: 'cmd-seo-copy-links-tsv',
  },
  {
    id: 'cmd-copy-title-url-tsv',
    type: 'command',
    title: 'Copy Title + Clean URL (TSV for Sheets)',
    subtitle: 'Copy active tab Title and clean URL as 2 tab-separated columns',
    shortcut: 'Sheets',
    actionKey: 'cmd-copy-title-url-tsv',
  },
  {
    id: 'cmd-copy-all-tabs-tsv',
    type: 'command',
    title: 'Copy All Tab Titles + URLs (TSV for Sheets)',
    subtitle: 'Copy every open webpage tab in this window as 2-column Sheets data',
    shortcut: 'Sheets',
    actionKey: 'cmd-copy-all-tabs-tsv',
  },
  {
    id: 'cmd-open-incognito',
    type: 'command',
    title: 'Open in Incognito (Clean SERP Check)',
    subtitle: 'Re-open the active tab URL in Incognito for unpersonalized checks',
    shortcut: '/incognito',
    slash: '/incognito',
    keywords: 'incognito private window logged out',
    actionKey: 'cmd-open-incognito',
  },
  {
    id: 'cmd-open-wp-admin',
    type: 'command',
    title: 'Open /wp-admin (Current Site)',
    subtitle: 'Jump straight to the WordPress admin dashboard for the active domain',
    shortcut: 'WP',
    actionKey: 'cmd-open-wp-admin',
  },
  {
    id: 'cmd-open-wayback',
    type: 'command',
    title: 'Open in Wayback Machine',
    subtitle: 'Inspect historical snapshots of the active URL on archive.org',
    shortcut: 'Archive',
    actionKey: 'cmd-open-wayback',
  },
  {
    id: 'cmd-open-gsc',
    type: 'command',
    title: 'Open in Google Search Console',
    subtitle: 'Open GSC Performance report for the active domain in a new tab',
    shortcut: 'GSC',
    actionKey: 'cmd-open-gsc',
  },
  {
    id: 'cmd-copy-clean-url',
    type: 'command',
    title: 'Copy Clean URL (Strip Tracking Params)',
    subtitle: 'Copy active tab URL without utm_, fbclid, gclid, or pli parameters',
    shortcut: 'Copy',
    actionKey: 'cmd-copy-clean-url',
  },
  {
    id: 'cmd-copy-all-tab-urls',
    type: 'command',
    title: 'Copy All Open Tab URLs (This Window)',
    subtitle: 'Copy every webpage URL in this window as a clean list for sheets or emails',
    shortcut: 'Copy',
    actionKey: 'cmd-copy-all-tab-urls',
  },
  // Performance & RAM
  {
    id: 'cmd-sleep-inactive',
    type: 'command',
    title: 'Sleep Inactive Tabs (Free RAM)',
    subtitle: 'Discard background tabs in this window while keeping them visible & searchable',
    shortcut: '/sleep',
    slash: '/sleep',
    keywords: 'sleep ram memory discard tabs',
    actionKey: 'cmd-sleep-inactive',
  },
  {
    id: 'cmd-toggle-perf',
    type: 'command',
    title: 'Toggle Performance Mode (Reduced Blur)',
    subtitle: 'Disable heavy backdrop blur for instant 60fps snap on integrated graphics',
    shortcut: 'Speed',
    actionKey: 'local-toggle-perf',
  },
  {
    id: 'cmd-show-shortcuts',
    type: 'command',
    title: 'Keyboard Shortcuts & Prefixes',
    subtitle: 'View all palette hotkeys, scope prefixes (t, w, b, h, d, >), and search bangs',
    shortcut: '?',
    actionKey: 'local-show-shortcuts',
  },
  // Core Browser Actions
  {
    id: 'cmd-bookmark-current',
    type: 'command',
    title: 'Bookmark Current Page',
    subtitle: 'Save the active browser tab directly to your bookmarks',
    shortcut: '/bookmark',
    slash: '/bookmark',
    keywords: 'bookmark save favorite',
    actionKey: 'cmd-bookmark-current',
  },
  {
    id: 'cmd-close-duplicates',
    type: 'command',
    title: 'Close Duplicate Tabs',
    subtitle: 'Scan all browser windows and close tabs with duplicate URLs',
    shortcut: '/dups',
    slash: '/dups',
    keywords: 'dups duplicates close clean tabs',
    actionKey: 'cmd-close-duplicates',
  },
  {
    id: 'cmd-mute-all',
    type: 'command',
    title: 'Mute All Audible Tabs',
    subtitle: 'Silence background audio across open browser windows',
    shortcut: '/mute',
    slash: '/mute',
    keywords: 'mute silence audio quiet',
    actionKey: 'cmd-mute-all',
  },
  {
    id: 'cmd-unmute-all',
    type: 'command',
    title: 'Unmute All Muted Tabs',
    subtitle: 'Restore audio on all currently muted tabs',
    shortcut: 'Audio',
    actionKey: 'cmd-unmute-all',
  },
  {
    id: 'cmd-group-by-domain',
    type: 'command',
    title: 'Group Tabs by Domain',
    subtitle: 'Auto-organize ungrouped tabs in this window into Tab Groups',
    shortcut: '/group',
    slash: '/group',
    keywords: 'group tabs domain organize clean',
    actionKey: 'cmd-group-by-domain',
  },
  {
    id: 'cmd-close-right',
    type: 'command',
    title: 'Close Tabs to the Right',
    subtitle: 'Close all unpinned tabs to the right of the active tab',
    shortcut: 'Tabs',
    actionKey: 'cmd-close-right',
  },
  {
    id: 'cmd-pin-active',
    type: 'command',
    title: 'Pin / Unpin Active Tab',
    subtitle: 'Toggle pinned state for the currently focused tab',
    shortcut: '/pin',
    slash: '/pin',
    keywords: 'pin unpin tab',
    actionKey: 'cmd-pin-active',
  },
  {
    id: 'cmd-move-new-window',
    type: 'command',
    title: 'Move Active Tab to New Window',
    subtitle: 'Detach the current tab into its own browser window',
    shortcut: 'Window',
    actionKey: 'cmd-move-new-window',
  },
  {
    id: 'cmd-reopen-closed',
    type: 'command',
    title: 'Reopen Last Closed Tab',
    subtitle: 'Restore the most recently closed tab or window',
    shortcut: 'Ctrl+Shift+T',
    actionKey: 'cmd-reopen-closed',
  },
  {
    id: 'cmd-open-manager',
    type: 'command',
    title: 'Open Bookmark Manager & AI Cleanup',
    subtitle: 'Launch full-tab bookmark organizer, duplicate finder & undo log',
    shortcut: 'Extension',
    actionKey: 'cmd-open-manager',
  },
  {
    id: 'cmd-open-options',
    type: 'command',
    title: 'Open Extension Options',
    subtitle: 'Configure scoring weights, bookmark rules, and preferences',
    shortcut: 'Settings',
    actionKey: 'cmd-open-options',
  },
  {
    id: 'cmd-toggle-google-suggest',
    type: 'command',
    title: 'Toggle Live Google Suggestions',
    subtitle: 'Turn Google autocomplete suggestions on or off in the dropdown',
    shortcut: 'Search',
    actionKey: 'local-toggle-google-suggest',
  },
  {
    id: 'cmd-toggle-preview',
    type: 'command',
    title: 'Toggle Split Preview Pane',
    subtitle: 'Show or hide the right-side details preview pane',
    shortcut: 'Ctrl+P',
    actionKey: 'local-toggle-preview',
  },
  {
    id: 'cmd-theme-auto',
    type: 'command',
    title: 'Theme: Auto (Match Device)',
    subtitle: 'Automatically follow your OS light or dark appearance',
    shortcut: 'Theme',
    actionKey: 'local-theme-auto',
  },
  {
    id: 'cmd-theme-dark',
    type: 'command',
    title: 'Theme: Acrylic Dark',
    subtitle: 'Always use Smart Palette dark acrylic glass theme',
    shortcut: 'Theme',
    actionKey: 'local-theme-dark',
  },
  {
    id: 'cmd-theme-light',
    type: 'command',
    title: 'Theme: Acrylic Light',
    subtitle: 'Always use Smart Palette light acrylic glass theme',
    shortcut: 'Theme',
    actionKey: 'local-theme-light',
  },
  {
    id: 'cmd-reset-ranking',
    type: 'command',
    title: 'Reset Smart Ranking Memory',
    subtitle: 'Clear learned frequency, query habits, and pinned favorites',
    shortcut: 'Reset',
    actionKey: 'local-reset-ranking',
  },
];

const SCOPE_META = {
  all: { label: 'All', placeholder: 'Start typing...' },
  tabs: { label: 'Tabs', placeholder: 'Search tabs...' },
  workspaces: { label: 'Workspaces', placeholder: 'Search workspaces...' },
  snippets: { label: 'Shortcuts', placeholder: 'Search shortcuts...' },
  bookmarks: { label: 'Bookmarks', placeholder: 'Search bookmarks...' },
  history: { label: 'History', placeholder: 'Search history...' },
  downloads: { label: 'Downloads', placeholder: 'Search downloads...' },
  commands: { label: 'Commands', placeholder: 'Type /doc, /sheet, /meet, /timer, /tz...' },
  tags: { label: 'Tags', placeholder: 'Filter by #tag...' },
  calc: { label: 'Calculator', placeholder: 'Type a calculation...' },
  shortcuts: { label: 'Shortcuts', placeholder: 'Search shortcuts...' },
  google: SEARCH_ENGINES.google,
  youtube: SEARCH_ENGINES.youtube,
  github: SEARCH_ENGINES.github,
  maps: SEARCH_ENGINES.maps,
  amazon: SEARCH_ENGINES.amazon,
};

const THEME_ICONS = {
  auto: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
  dark: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  light: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
};

const state = {
  tabs: [],
  bookmarks: [],
  history: [],
  closedTabs: [],
  downloads: [],
  workspaces: [],
  customShortcuts: [],
  googleSuggestions: [],
  googleSuggestEnabled: true,
  perfMode: false,
  seoSnapshot: null,
  incognito: IS_INCOGNITO,
  safeMode: { active: false, autoDetected: false, meetingPlatform: '', reason: '', currentWindowOnly: false, customBlock: [], customAllow: [] },
  scope: 'all',
  query: '',
  searchMode: 'phrase', // 'phrase' (all words, any order — default) or 'precise' (exact contiguous phrase)
  preview: INITIAL_PREVIEW,
  themeMode: 'auto',
  selectedIndex: 0,
  flyoutOpen: false,
  flyoutIndex: 0,
  mouseMoved: false,
  visibleResults: [],
  loading: true,
  usage: {},
  queryHabits: {},
  contextHabits: {},
  skipPenalties: {},
  pinnedKeys: {},
  dwellStats: {},
  profile: null,
  transitions: {},
  googleAccountIndex: 0,
};

let suggestTimer = null;
let inputRenderRaf = 0;
let fullHistoryTimer = null;
let fullHistoryReqId = 0;
let suggestReqId = 0;
let userTypedSinceOpen = false;
let clearScopeOnFirstReplace = false;
let inputAutoSelected = false;

let draftPersistTimer = null;
function persistDraftState(immediate = true) {
  if (state.incognito || !chrome.storage?.local) return;
  const writeNow = () => {
    draftPersistTimer = null;
    const scopeToSave = state.scope === 'shortcuts' ? 'all' : state.scope;
    chrome.storage.local
      .set({
        cmdpalLastQuery: state.query || '',
        cmdpalLastScope: scopeToSave,
      })
      .catch(() => {});
  };
  if (draftPersistTimer) clearTimeout(draftPersistTimer);
  if (immediate) {
    writeNow();
  } else {
    draftPersistTimer = setTimeout(writeNow, 180);
  }
}

function clearDraftState() {
  state.query = '';
  state.googleSuggestions = [];
  state.selectedIndex = 0;
  clearScopeOnFirstReplace = false;
  inputAutoSelected = false;
  if (els.paletteInput) els.paletteInput.value = '';
  if (els.clearInputBtn) els.clearInputBtn.classList.remove('visible');
  if (state.scope !== 'all') setScope('all', true);
  if (!state.incognito && chrome.storage?.local) {
    chrome.storage.local
      .set({
        cmdpalLastQuery: '',
        cmdpalLastScope: 'all',
      })
      .catch(() => {});
  }
}

const els = {
  cmdPalette: document.getElementById('cmdPalette'),
  scenarioBanner: document.getElementById('scenarioBanner'),
  scenarioBannerText: document.getElementById('scenarioBannerText'),
  scenarioBannerTag: document.getElementById('scenarioBannerTag'),
  workspaceSaveBar: document.getElementById('workspaceSaveBar'),
  workspaceNameInput: document.getElementById('workspaceNameInput'),
  workspaceSaveConfirm: document.getElementById('workspaceSaveConfirm'),
  workspaceSaveCancel: document.getElementById('workspaceSaveCancel'),
  shortcutSaveBar: document.getElementById('shortcutSaveBar'),
  shortcutTriggerInput: document.getElementById('shortcutTriggerInput'),
  shortcutTitleInput: document.getElementById('shortcutTitleInput'),
  shortcutValueInput: document.getElementById('shortcutValueInput'),
  shortcutSaveConfirm: document.getElementById('shortcutSaveConfirm'),
  shortcutSaveCancel: document.getElementById('shortcutSaveCancel'),
  activeScopeChip: document.getElementById('activeScopeChip'),
  activeScopeLabel: document.getElementById('activeScopeLabel'),
  paletteInput: document.getElementById('paletteInput'),
  clearInputBtn: document.getElementById('clearInputBtn'),
  searchModeBtn: document.getElementById('searchModeBtn'),
  searchModeLabel: document.getElementById('searchModeLabel'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  themeIcon: document.getElementById('themeIcon'),
  themeLabel: document.getElementById('themeLabel'),
  safeModeBtn: document.getElementById('safeModeBtn'),
  previewToggleBtn: document.getElementById('previewToggleBtn'),
  progressTrack: document.getElementById('progressTrack'),
  scopeStrip: document.getElementById('scopeStrip'),
  resultsList: document.getElementById('resultsList'),
  previewPane: document.getElementById('previewPane'),
  footerStatus: document.getElementById('footerStatus'),
  primaryActionBtn: document.getElementById('primaryActionBtn'),
  primaryActionLabel: document.getElementById('primaryActionLabel'),
  secondaryActionBtn: document.getElementById('secondaryActionBtn'),
  googleQuickBtn: document.getElementById('googleQuickBtn'),
  googleQuickDivider: document.getElementById('googleQuickDivider'),
  secondaryActionLabel: document.getElementById('secondaryActionLabel'),
  moreActionsBtn: document.getElementById('moreActionsBtn'),
  actionsFlyout: document.getElementById('actionsFlyout'),
  toastStack: document.getElementById('toastStack'),
};

if (INITIAL_PREVIEW) {
  els.cmdPalette.classList.add('with-preview', 'preview-open-enter');
  document.body.classList.add('has-preview');
  els.previewToggleBtn.classList.add('active');
  setTimeout(() => els.cmdPalette.classList.remove('preview-open-enter'), 300);
}

const systemDarkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function getCanonicalUrlKey(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    // Canonicalize Google Docs, Sheets, Slides, Forms, and Drive files (case-sensitive IDs!)
    if (host === 'docs.google.com') {
      const m = u.pathname.match(/^\/(document|spreadsheets|presentation|forms)(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/i);
      if (m) return `docs.google.com/${m[1].toLowerCase()}/d/${m[2]}`;
    }
    if (host === 'drive.google.com') {
      const m = u.pathname.match(/^\/file(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/i);
      if (m) return `drive.google.com/file/d/${m[1]}`;
    }
    const stripParams = ['pli', 'usp', 'slide', 'gid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'];
    for (const p of stripParams) u.searchParams.delete(p);
    let cleanPath = u.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    if ((host === 'x.com' || host === 'twitter.com') && cleanPath === '/home') cleanPath = '/';
    const search = u.searchParams.toString();
    return `${host}${cleanPath}${search ? `?${search}` : ''}`;
  } catch {
    return (url || '').split('#')[0].replace(/\/+$/, '').toLowerCase();
  }
}

function normalizeUrlKey(url) {
  const c = getCanonicalUrlKey(url);
  return c ? `url:${c}` : '';
}

function getSmartKey(item) {
  if (!item) return '';
  if (item.type === 'command') return `cmd:${item.actionKey}`;
  if (item.type === 'workspace') return `ws:${item.id}`;
  if (item.type === 'download') return `dl:${item.title}`.toLowerCase();
  if (item.url) return normalizeUrlKey(item.url);
  return item.id || '';
}

function getCurrentTimeBucketKey(ts = Date.now()) {
  const d = new Date(ts);
  const day = d.getDay();
  const isWe = day === 0 || day === 6;
  const h = d.getHours();
  const slot = h >= 6 && h < 11 ? 'morning' : h >= 11 && h < 16 ? 'workday' : h >= 16 && h < 21 ? 'evening' : 'night';
  return `${isWe ? 'we' : 'wd'}-${slot}`;
}

function persistSmartMemory() {
  if (!chrome.storage?.local) return;
  const usageEntries = Object.entries(state.usage);
  if (usageEntries.length > 400) {
    usageEntries.sort((a, b) => (b[1].lastUsed || 0) - (a[1].lastUsed || 0));
    state.usage = Object.fromEntries(usageEntries.slice(0, 400));
  }
  const habitEntries = Object.entries(state.queryHabits);
  if (habitEntries.length > 250) {
    habitEntries.sort((a, b) => (b[1].lastUsed || 0) - (a[1].lastUsed || 0));
    state.queryHabits = Object.fromEntries(habitEntries.slice(0, 250));
  }
  const ctxHabitEntries = Object.entries(state.contextHabits || {});
  if (ctxHabitEntries.length > 200) {
    ctxHabitEntries.sort((a, b) => (b[1].lastUsed || 0) - (a[1].lastUsed || 0));
    state.contextHabits = Object.fromEntries(ctxHabitEntries.slice(0, 200));
  }
  const skipEntries = Object.entries(state.skipPenalties || {});
  if (skipEntries.length > 150) {
    skipEntries.sort((a, b) => (b[1].lastAt || 0) - (a[1].lastAt || 0));
    state.skipPenalties = Object.fromEntries(skipEntries.slice(0, 150));
  }
  chrome.storage.local
    .set({
      cmdpalUsage: state.usage,
      cmdpalQueryHabits: state.queryHabits,
      cmdpalContextHabits: state.contextHabits,
      cmdpalSkipPenalties: state.skipPenalties,
      cmdpalPinnedKeys: state.pinnedKeys,
    })
    .catch(() => {});
}

function recordSelection(item) {
  if (!item || item.type === 'calc' || item.type === 'websearch' || item.type === 'suggest' || state.incognito) return;
  const key = getSmartKey(item);
  if (!key) return;

  const now = Date.now();
  const hour = new Date(now).getHours();
  const prev = state.usage[key] || { count: 0, lastUsed: 0, hours: {} };
  const hours = { ...(prev.hours || {}) };
  hours[hour] = (hours[hour] || 0) + 1;

  state.usage[key] = { count: (prev.count || 0) + 1, lastUsed: now, hours };

  const q = state.query.trim().toLowerCase();
  if (q.length >= 1 && q.length <= 32) {
    const prevHabit = state.queryHabits[q];
    if (prevHabit && prevHabit.key === key) {
      state.queryHabits[q] = { key, count: prevHabit.count + 1, lastUsed: now };
    } else {
      state.queryHabits[q] = { key, count: 1, lastUsed: now };
    }

    // Context-scoped query habit: remember what user picks for `q` while on a specific domain
    const { activeDomain } = getActiveBrandContext(state.tabs);
    if (activeDomain) {
      const ctxKey = `${activeDomain}|${q}`;
      const prevCtx = state.contextHabits[ctxKey];
      state.contextHabits[ctxKey] =
        prevCtx && prevCtx.key === key
          ? { key, count: prevCtx.count + 1, lastUsed: now }
          : { key, count: 1, lastUsed: now };
    }

    // Skip-correction negative feedback: if user skipped rank #0 to pick a lower item, gently demote rank #0 for this query
    if (state.skipPenalties[`${q}|${key}`]) {
      delete state.skipPenalties[`${q}|${key}`];
    }
    if (state.selectedIndex > 0 && state.visibleResults && state.visibleResults[0]) {
      const skippedKey = getSmartKey(state.visibleResults[0]);
      if (skippedKey && skippedKey !== key) {
        const spKey = `${q}|${skippedKey}`;
        const prevSp = state.skipPenalties[spKey];
        state.skipPenalties[spKey] = {
          count: Math.min((prevSp?.count || 0) + 1, 6),
          lastAt: now,
        };
      }
    }
  }
  persistSmartMemory();
}

function togglePinFavorite(item) {
  const key = getSmartKey(item);
  if (!key) return;
  if (state.pinnedKeys[key]) {
    delete state.pinnedKeys[key];
    showToast(`Unpinned "${item.title}" from Top`);
  } else {
    state.pinnedKeys[key] = true;
    showToast(`Pinned "${item.title}" to Top`);
  }
  persistSmartMemory();
  renderResults();
}

function forgetItemRanking(item) {
  const key = getSmartKey(item);
  if (!key) return;
  delete state.usage[key];
  delete state.pinnedKeys[key];
  for (const [q, h] of Object.entries(state.queryHabits)) {
    if (h.key === key) delete state.queryHabits[q];
  }
  persistSmartMemory();
  showToast(`Cleared ranking memory for "${item.title}"`);
  renderResults();
}

function resetAllRanking() {
  state.usage = {};
  state.queryHabits = {};
  state.pinnedKeys = {};
  persistSmartMemory();
  showToast('Smart ranking memory reset');
  renderResults();
}


const MAJOR_PLATFORMS = [
  { id: 'x', title: 'X (Home)', url: 'https://x.com/', hosts: ['x.com', 'twitter.com'], aliases: ['x', 'twitter'], allowSingleChar: true },
  { id: 'youtube', title: 'YouTube', url: 'https://www.youtube.com/', hosts: ['youtube.com', 'm.youtube.com'], aliases: ['youtube', 'yt'], allowSingleChar: false },
  { id: 'gmail', title: 'Gmail', url: 'https://mail.google.com/', hosts: ['mail.google.com'], aliases: ['gmail', 'mail'], allowSingleChar: false },
  { id: 'chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com/', hosts: ['chatgpt.com', 'chat.openai.com'], aliases: ['chatgpt', 'gpt'], allowSingleChar: false },
  { id: 'gemini', title: 'Gemini', url: 'https://gemini.google.com/', hosts: ['gemini.google.com'], aliases: ['gemini'], allowSingleChar: false },
  { id: 'claude', title: 'Claude', url: 'https://claude.ai/', hosts: ['claude.ai'], aliases: ['claude'], allowSingleChar: false },
  { id: 'perplexity', title: 'Perplexity', url: 'https://www.perplexity.ai/', hosts: ['perplexity.ai'], aliases: ['perplexity'], allowSingleChar: false },
  { id: 'reddit', title: 'Reddit', url: 'https://www.reddit.com/', hosts: ['reddit.com', 'old.reddit.com'], aliases: ['reddit'], allowSingleChar: false },
  { id: 'instagram', title: 'Instagram', url: 'https://www.instagram.com/', hosts: ['instagram.com'], aliases: ['instagram', 'insta', 'ig'], allowSingleChar: false },
  { id: 'linkedin', title: 'LinkedIn', url: 'https://www.linkedin.com/', hosts: ['linkedin.com'], aliases: ['linkedin', 'li'], allowSingleChar: false },
  { id: 'whatsapp', title: 'WhatsApp Web', url: 'https://web.whatsapp.com/', hosts: ['web.whatsapp.com', 'whatsapp.com'], aliases: ['whatsapp', 'wa'], allowSingleChar: false },
  { id: 'github', title: 'GitHub', url: 'https://github.com/', hosts: ['github.com'], aliases: ['github', 'gh'], allowSingleChar: false },
  { id: 'facebook', title: 'Facebook', url: 'https://www.facebook.com/', hosts: ['facebook.com'], aliases: ['facebook', 'fb'], allowSingleChar: false },
  { id: 'discord', title: 'Discord', url: 'https://discord.com/app', hosts: ['discord.com'], aliases: ['discord'], allowSingleChar: false },
  { id: 'spotify', title: 'Spotify', url: 'https://open.spotify.com/', hosts: ['open.spotify.com', 'spotify.com'], aliases: ['spotify'], allowSingleChar: false },
  { id: 'netflix', title: 'Netflix', url: 'https://www.netflix.com/', hosts: ['netflix.com'], aliases: ['netflix'], allowSingleChar: false },
  { id: 'twitch', title: 'Twitch', url: 'https://www.twitch.tv/', hosts: ['twitch.tv'], aliases: ['twitch'], allowSingleChar: false },
  { id: 'pinterest', title: 'Pinterest', url: 'https://www.pinterest.com/', hosts: ['pinterest.com'], aliases: ['pinterest'], allowSingleChar: false },
  { id: 'notion', title: 'Notion', url: 'https://www.notion.so/', hosts: ['notion.so', 'notion.site'], aliases: ['notion'], allowSingleChar: false },
  { id: 'figma', title: 'Figma', url: 'https://www.figma.com/', hosts: ['figma.com'], aliases: ['figma'], allowSingleChar: false },
  { id: 'canva', title: 'Canva', url: 'https://www.canva.com/', hosts: ['canva.com'], aliases: ['canva'], allowSingleChar: false },
  { id: 'slack', title: 'Slack', url: 'https://app.slack.com/', hosts: ['app.slack.com', 'slack.com'], aliases: ['slack'], allowSingleChar: false },
  { id: 'drive', title: 'Google Drive', url: 'https://drive.google.com/', hosts: ['drive.google.com'], aliases: ['drive', 'gdrive'], allowSingleChar: false },
  { id: 'calendar', title: 'Google Calendar', url: 'https://calendar.google.com/', hosts: ['calendar.google.com'], aliases: ['calendar', 'gcal'], allowSingleChar: false },
  { id: 'docs', title: 'Google Docs', url: 'https://docs.google.com/document/u/0/', hosts: ['docs.google.com'], pathPrefix: '/document', aliases: ['docs', 'gdocs'], allowSingleChar: false },
  { id: 'sheets', title: 'Google Sheets', url: 'https://docs.google.com/spreadsheets/u/0/', hosts: ['docs.google.com'], pathPrefix: '/spreadsheets', aliases: ['sheets', 'gsheets'], allowSingleChar: false },
  { id: 'amazon', title: 'Amazon', url: 'https://www.amazon.in/', hosts: ['amazon.in', 'amazon.com'], aliases: ['amazon', 'amzn'], allowSingleChar: false },
  { id: 'flipkart', title: 'Flipkart', url: 'https://www.flipkart.com/', hosts: ['flipkart.com'], aliases: ['flipkart'], allowSingleChar: false },
  { id: 'analytics', title: 'Google Analytics', url: 'https://analytics.google.com/', hosts: ['analytics.google.com'], aliases: ['analytics', 'ga4'], allowSingleChar: false },
  { id: 'gsc', title: 'Google Search Console', url: 'https://search.google.com/search-console', hosts: ['search.google.com'], pathPrefix: '/search-console', aliases: ['gsc', 'search console'], allowSingleChar: false },
];

function urlMatchesPlatform(rawUrl, platform) {
  if (!rawUrl || !platform) return false;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    const hostOk = platform.hosts.some((h) => host === h || host.endsWith('.' + h));
    if (!hostOk) return false;
    if (platform.pathPrefix && !u.pathname.toLowerCase().startsWith(platform.pathPrefix)) return false;
    return true;
  } catch {
    return false;
  }
}

function isPlatformHomepageUrl(rawUrl, platform) {
  if (!urlMatchesPlatform(rawUrl, platform)) return false;
  try {
    const u = new URL(rawUrl);
    const pClean = u.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    if (platform.pathPrefix) {
      return pClean === platform.pathPrefix || pClean === platform.pathPrefix + '/u/0' || pClean === platform.pathPrefix + '/u/1';
    }
    return pClean === '/' || pClean === '/home' || pClean === '/app' || pClean === '/feed';
  } catch {
    return false;
  }
}

function findMatchedMajorPlatforms(qLower, pool) {
  if (!qLower) return [];
  const matched = [];
  for (const p of MAJOR_PLATFORMS) {
    const aliasMatch = p.aliases.some((a) => a === qLower || (qLower.length >= 2 && a.startsWith(qLower)));
    if (aliasMatch) {
      matched.push(p);
      continue;
    }
    if (qLower.length === 1 && p.aliases[0].startsWith(qLower)) {
      const hasPresence = p.allowSingleChar || (pool || []).some((it) => it.url && urlMatchesPlatform(it.url, p));
      if (hasPresence) matched.push(p);
    }
  }
  return matched;
}

const GENERIC_CONTEXT_HOSTS = new Set([
  'google.com', 'docs.google.com', 'drive.google.com', 'mail.google.com', 'calendar.google.com',
  'analytics.google.com', 'search.google.com', 'youtube.com', 'github.com', 'chatgpt.com',
  'claude.ai', 'gemini.google.com', 'perplexity.ai', 'linkedin.com', 'twitter.com', 'x.com',
  'reddit.com', 'amazon.in', 'amazon.com', 'localhost', '127.0.0.1',
]);

function isHistoryClutterUrl(rawUrl) {
  if (!rawUrl) return false;
  const u = rawUrl.toLowerCase();
  if (/^https?:\/\/(?:www\.)?google\.[a-z.]+\/search\b/.test(u)) return true;
  if (/^https?:\/\/(?:www\.)?(?:bing\.com\/search|duckduckgo\.com\/\?q=|search\.yahoo\.com)/.test(u)) return true;
  if (/^https?:\/\/(?:accounts\.google\.com|login\.microsoftonline\.com|[^/]*\.auth0\.com)/.test(u)) return true;
  if (/\/(?:oauth|oauth2|signin|sign-in|login|sso|auth\/callback|onboarding|account_picker|i\/flow\/login)(?:[/?#]|$)/.test(u)) return true;
  return false;
}

function getActiveBrandContext(tabs) {
  const activeTab = (tabs || []).find((t) => t.active && t.isCurrentWindow) || (tabs || []).find((t) => t.active);
  if (!activeTab || !activeTab.url || !/^https?:\/\//i.test(activeTab.url)) {
    return { activeDomain: '', activeBrandToken: '' };
  }
  try {
    const host = new URL(activeTab.url).hostname.replace(/^www\./i, '').toLowerCase();
    if (!host) return { activeDomain: '', activeBrandToken: '' };
    if (GENERIC_CONTEXT_HOSTS.has(host)) return { activeDomain: host, activeBrandToken: '' };
    const parts = host.split('.').filter(Boolean);
    // Pick primary domain label (e.g. app.acme.io -> acme, docs.example.com -> example)
    let brand = parts[0] || '';
    if (parts.length >= 3 && ['app', 'www', 'admin', 'portal', 'docs', 'blog', 'shop', 'doctors', 'staging', 'dev'].includes(parts[0])) {
      brand = parts[1] || parts[0];
    }
    return {
      activeDomain: host,
      activeBrandToken: brand.length >= 4 ? brand : '',
    };
  } catch {
    return { activeDomain: '', activeBrandToken: '' };
  }
}

// Fast 1-edit Damerau-Levenshtein check (handles 1 missing, 1 extra, 1 wrong, or 1 swapped adjacent char)
function withinOneEdit(a, b) {
  if (!a || !b) return false;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return true;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (la === lb) {
      // Adjacent transposition check (e.g. gamil -> gmail)
      if (i + 1 < la && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2;
        j += 2;
      } else {
        i++;
        j++;
      }
    } else if (la > lb) {
      i++;
    } else {
      j++;
    }
  }
  if (i < la || j < lb) edits++;
  return edits <= 1;
}

function typoRescueScore(item, queryLower) {
  if (!queryLower || queryLower.length < 3) return 0;
  const qTokens = queryLower.split(/\s+/).filter(Boolean);
  if (qTokens.length === 0) return 0;
  const titleWords = (item.title || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const triggerWords = (item.trigger || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const allWords = [...triggerWords, ...titleWords];
  if (allWords.length === 0) return 0;

  let firstWordHit = false;
  for (let ti = 0; ti < qTokens.length; ti++) {
    const qt = qTokens[ti];
    let matchedTok = false;
    for (let wi = 0; wi < allWords.length; wi++) {
      const w = allWords[wi];
      if (qt.length < 3) {
        if (w.startsWith(qt)) {
          matchedTok = true;
          if (ti === 0 && (wi === 0 || (titleWords[0] && w === titleWords[0]))) firstWordHit = true;
          break;
        }
      } else {
        const wSlice = w.length > qt.length + 1 ? w.slice(0, qt.length) : w;
        if (w.startsWith(qt) || withinOneEdit(qt, w) || (w.length >= qt.length && withinOneEdit(qt, wSlice))) {
          matchedTok = true;
          if (ti === 0 && (wi === 0 || (titleWords[0] && w === titleWords[0]))) firstWordHit = true;
          break;
        }
      }
    }
    if (!matchedTok) return 0;
  }
  return firstWordHit ? 140 : 95;
}

function computeSmartScore(item, textScore, queryLower, ctx) {
  const key = getSmartKey(item);
  const now = Date.now();
  const currentHour = new Date(now).getHours();
  let score = textScore;

  if (state.pinnedKeys[key]) score += 420;

  if (item.type === 'snippet' && queryLower) {
    const trig = (item.trigger || '').toLowerCase().trim();
    const isSingleWord = !/\s/.test(queryLower);
    if (trig === queryLower) score += 450;
    else if (trig.startsWith(queryLower)) score += 240;
    else if (!isSingleWord && queryLower.split(/\s+/).every((w) => trig.includes(w))) score += 300;
  }

  if (item.type === 'command' && item.slash && queryLower) {
    const cleanQ = queryLower.replace(/^\/+/, '');
    const cleanSlash = item.slash.toLowerCase().replace(/^\/+/, '');
    if (cleanQ && cleanSlash === cleanQ) score += 320;
    else if (cleanQ && cleanQ.length >= 2 && cleanSlash.startsWith(cleanQ)) score += 150;
  }

  if (queryLower) {
    const exactHabit = state.queryHabits[queryLower];
    if (exactHabit && exactHabit.key === key) {
      const daysSince = Math.max(0, (now - exactHabit.lastUsed) / 86400000);
      const decay = Math.pow(0.5, daysSince / 21);
      score += (135 + Math.min(exactHabit.count * 15, 75)) * decay;
    } else {
      // Prefix Muscle Memory: if user repeatedly picked this item for a longer query starting with queryLower (e.g. "ar" -> "a")
      let bestPrefixBoost = 0;
      for (const [hq, h] of Object.entries(state.queryHabits)) {
        if (h && h.key === key && hq.length > queryLower.length && hq.startsWith(queryLower)) {
          const daysSince = Math.max(0, (now - (h.lastUsed || 0)) / 86400000);
          const decay = Math.pow(0.5, daysSince / 21);
          const boost = Math.min(95, (38 + (h.count || 1) * 18)) * decay;
          if (boost > bestPrefixBoost) bestPrefixBoost = boost;
        }
      }
      score += bestPrefixBoost;
    }

    // Context-Scoped Query Habit (same query means different things on different active sites)
    if (ctx && ctx.activeDomain && state.contextHabits) {
      const ch = state.contextHabits[`${ctx.activeDomain}|${queryLower}`];
      if (ch && ch.key === key) {
        const daysSince = Math.max(0, (now - (ch.lastUsed || 0)) / 86400000);
        const decay = Math.pow(0.5, daysSince / 21);
        score += (110 + Math.min((ch.count || 1) * 15, 60)) * decay;
      }
    }

    // Skip-Correction Negative Feedback (demote rank #0 items the user repeatedly passed over for this query)
    if (state.skipPenalties) {
      const sp = state.skipPenalties[`${queryLower}|${key}`];
      if (sp && sp.count > 0) {
        const daysSince = Math.max(0, (now - (sp.lastAt || 0)) / 86400000);
        const decay = Math.pow(0.5, daysSince / 14);
        score -= Math.min(120, sp.count * 45) * decay;
      }
    }

    // Lightweight Query-Intent Routing (document vs action keywords)
    if (/\b(pdf|sheet|sheets|doc|docs|slide|slides|csv|xlsx|docx|report|audit|deck|invoice|proposal)\b/.test(queryLower)) {
      if (item.type === 'download') {
        score += 32;
      } else if (item.url && /docs\.google\.com|drive\.google\.com|\.pdf($|\?)/i.test(item.url)) {
        score += 32;
      }
    }
    if (
      item.type === 'command' &&
      /\b(new|doc|sheet|slide|form|cal|meet|mail|keep|word|excel|ppt|notion|canva|miro|timer|focus|account|mute|unmute|close|sleep|pin|unpin|dark|light|theme|clear|copy|copytabs|export|seo|audit|inspect|duplicate|duplicates|workspace|shortcut|reload|group|incognito)\b/.test(queryLower)
    ) {
      score += 36;
    }
  }

  // Smart Palette Usage (frequency + recency + time-of-day)
  const u = state.usage[key];
  if (u && u.count > 0) {
    const minsSince = Math.max(0, (now - u.lastUsed) / 60000);
    const daysSince = minsSince / 1440;
    const decay = Math.pow(0.5, daysSince / 14);
    score += Math.min(72, Math.log2(1 + u.count) * 24 * decay);
    if (minsSince <= 15) score += 28;
    else if (minsSince <= 90) score += 18;
    else if (daysSince <= 1) score += 10;
    const hourHits =
      (u.hours?.[currentHour] || 0) +
      (u.hours?.[(currentHour + 23) % 24] || 0) * 0.5 +
      (u.hours?.[(currentHour + 1) % 24] || 0) * 0.5;
    if (hourHits >= 2) score += Math.min(hourHits * 3, 12);
  }

  // Smart Browser Recency (last opened/closed time — gives strong lift to sites you just checked even with 1 visit)
  const lastTouch = item.lastAccessed || item.lastVisitTime || 0;
  if (lastTouch > 0) {
    const minsAgo = Math.max(0, (now - lastTouch) / 60000);
    if (minsAgo <= 5) score += 68;
    else if (minsAgo <= 15) score += 48;
    else if (minsAgo <= 60) score += 30;
    else if (minsAgo <= 360) score += 18;
    else if (minsAgo <= 1440) score += 12;
    else if (minsAgo <= 10080) score += 5;
  }

  // Smart Browser Visit Frequency (capped so prefix-match tier still wins cleanly)
  if (item.visitCount && item.visitCount > 1) {
    const daysSinceVisit = item.lastVisitTime ? Math.max(0, (now - item.lastVisitTime) / 86400000) : 7;
    const visitDecay = Math.pow(0.5, daysSinceVisit / 21);
    score += Math.min(42, Math.log2(1 + item.visitCount) * 6.5 * visitDecay);
  }

  // Dwell-Time Weighting (real work time spent on page vs 2-second bounces)
  if (item.url && state.dwellStats) {
    const d = state.dwellStats[getCanonicalUrlKey(item.url)] || state.dwellStats[normalizeUrlKey(item.url)];
    if (d && d.totalMs >= 15000) {
      const dwellMins = d.totalMs / 60000;
      const daysSinceDwell = d.lastAt ? Math.max(0, (now - d.lastAt) / 86400000) : 7;
      const dwellDecay = Math.pow(0.5, daysSinceDwell / 14);
      score += Math.min(45, Math.log2(1 + dwellMins) * 9 * dwellDecay);
    }
  }

  // Cold-Start Routine Bucket Boost (day-1 personalized time-of-day + weekday/weekend habits)
  if (item.url && state.profile?.buckets) {
    const bucketKey = (ctx && ctx.timeBucket) || getCurrentTimeBucketKey(now);
    const bucket = state.profile.buckets[bucketKey];
    if (bucket) {
      const cKey = getCanonicalUrlKey(item.url);
      const bHits = cKey ? bucket[cKey] || 0 : 0;
      if (bHits > 0) {
        score += Math.min(42, Math.log2(1 + bHits) * 16);
      }
    }
  }

  // Next-Tab Transition Graph Boost (predicts what you usually open right after the current domain)
  if (item.url && ctx && ctx.activeDomain && state.transitions?.[ctx.activeDomain]) {
    const cKey = getCanonicalUrlKey(item.url);
    const tr = cKey ? state.transitions[ctx.activeDomain][cKey] : null;
    if (tr && tr.count > 0) {
      const daysSinceTr = tr.lastAt ? Math.max(0, (now - tr.lastAt) / 86400000) : 7;
      const trDecay = Math.pow(0.5, daysSinceTr / 21);
      score += Math.min(65, (24 + tr.count * 12) * trDecay);
    }
  }

  // Active-Tab Context Awareness (boost same client/brand items when browsing their site)
  if (queryLower && ctx && ctx.activeBrandToken) {
    const itemText = `${item.title || ''} ${item.trigger || ''} ${item.url || ''} ${item.folder || ''}`.toLowerCase();
    if (
      (ctx.activeDomain && (item.url || '').toLowerCase().includes(ctx.activeDomain)) ||
      itemText.includes(ctx.activeBrandToken)
    ) {
      score += 38;
    }
  }

  // Auto-Demote History Clutter (SERPs, OAuth/login, onboarding, account_picker) — never demotes bookmarks/tabs/shortcuts
  const isClutter = (item.type === 'history' || item.type === 'closed') && isHistoryClutterUrl(item.url);
  if (isClutter) {
    score -= 120;
  } else if (item.url && /^https?:\/\//i.test(item.url) && item.type !== 'download') {
    // Homepage priority: clean root URLs (/ or /home) naturally outrank deep /settings or /status/... subpages
    try {
      const pu = new URL(item.url);
      const pClean = pu.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      if (pClean === '/' || pClean === '/home') score += 32;
      else if (pClean.split('/').filter(Boolean).length >= 3) score -= 10;
    } catch {}
  }

  // Bookmarks Bar & Pinned-Tab "Favorites" Authority
  if (item.isBookmarksBar) score += 26;
  else if (item.isBookmarked && item.type !== 'bookmark') score += 14;

  if (item.type === 'tab') {
    if (!queryLower) {
      if (item.active) score -= 60;
      else if (item.mruRank === 1) score += 38;
      else if (item.mruRank > 1 && item.mruRank < 8) score += 20 - item.mruRank * 2;
    } else {
      score += item.active ? 2 : 10;
    }
    if (item.pinned) score += 32;
  } else if (item.type === 'workspace') {
    score += 18;
  } else if (item.type === 'bookmark') {
    score += item.isBookmarksBar ? 14 : 12;
  } else if (item.type === 'closed') {
    score += queryLower ? 4 : -4;
  } else if (item.type === 'download') {
    score += queryLower ? 2 : -10;
  } else if (item.type === 'command') {
    if (item.actionKey === 'cmd-mute-all' && ctx.hasAudibleTab) score += 45;
    if (item.actionKey === 'cmd-close-duplicates' && ctx.hasDuplicateTabs) score += 32;
    if (item.actionKey === 'cmd-sleep-inactive' && ctx.awakeTabCount >= 10) score += 22;
    if (!queryLower && !u) score -= 8;
    if (queryLower && queryLower.length <= 2 && state.scope === 'all') score -= 35;
  }

  return score;
}


// === 4-TIER LOCAL SCREEN-SHARE PRIVACY FILTER (v5.5.0) ===
const SAFE_SENSITIVE_TLDS = /\.(xxx|adult|porn|sex|cam)$/i;
// Obfuscated adult stems (base64, decoded locally at runtime)
const SAFE_ADULT_STEMS = [
  'cG9ybg==', 'eHZpZGVvcw==', 'eG54eA==', 'cmVkdHViZQ==', 'b25seWZhbnM=',
  'Y2hhdHVyYmF0ZQ==', 'aGVudGFp', 'bnNmdw==', 'ZXJvdGlj', 'eW91cG9ybg==', 'c3BhbmtiYW5n',
].map((b) => { try { return atob(b); } catch { return ''; } }).filter(Boolean);

const SAFE_PRIVATE_PATH_RE = /\/(reset-password|forgot-password|verify-otp|2fa|mfa|netbanking|checkout|payment|billing\/cards)\b/i;

const SAFE_PERSONAL_DOMAINS = [
  'instagram.com', 'facebook.com', 'fb.com', 'x.com', 'twitter.com', 'reddit.com',
  'tiktok.com', 'netflix.com', 'primevideo.com', 'hotstar.com', 'disneyplus.com',
  'twitch.tv', 'pinterest.com', '9gag.com', 'tinder.com', 'bumble.com', 'hinge.co',
  'web.whatsapp.com', 'whatsapp.com', 'web.telegram.org', 't.me', 'messages.google.com',
  'discord.com', 'amazon.in', 'amazon.com', 'flipkart.com', 'myntra.com', 'ajio.com',
  'swiggy.com', 'zomato.com', 'blinkit.com', 'zeptonow.com', 'ebay.com', 'etsy.com',
  'naukri.com', 'indeed.com', 'glassdoor.com', 'glassdoor.co.in',
  'zerodha.com', 'kite.zerodha.com', 'groww.in', 'upstox.com', 'coinbase.com', 'binance.com',
  'hdfcbank.com', 'icicibank.com', 'onlinesbi.sbi', 'paytm.com', 'phonepe.com',
];
const SAFE_PERSONAL_DOMAIN_SET = new Set(SAFE_PERSONAL_DOMAINS);

function getItemHostname(item) {
  if (!item?.url) return '';
  try {
    return new URL(item.url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function isAlwaysSensitiveItem(item) {
  if (!item || !item.url) return false;
  const host = getItemHostname(item);
  const full = `${host} ${item.url} ${item.title || ''}`.toLowerCase();
  if (SAFE_SENSITIVE_TLDS.test(host)) return true;
  if (SAFE_ADULT_STEMS.some((s) => full.includes(s))) return true;
  if (SAFE_PRIVATE_PATH_RE.test(item.url)) return true;
  return false;
}

function isDomainListed(host, list = []) {
  if (!host || !Array.isArray(list) || list.length === 0) return false;
  return list.some((d) => host === d || host.endsWith('.' + d));
}

function isItemBlockedInSafeMode(item) {
  const sm = state.safeMode;
  if (!sm?.active) return false;
  if (!item) return false;
  if (item.type === 'command' || item.type === 'calc' || item.type === 'timezone' || item.type === 'timer') return false;
  if (item.type === 'download' || item.type === 'closed') return true;
  if (item.type === 'tab' && sm.currentWindowOnly && !item.isCurrentWindow) return true;

  const host = getItemHostname(item);
  if (isAlwaysSensitiveItem(item)) return true;
  if (isDomainListed(host, sm.customBlock)) return true;
  if (isDomainListed(host, sm.customAllow)) return false;

  if (host) {
    if (SAFE_PERSONAL_DOMAIN_SET.has(host)) return true;
    const dot = host.indexOf('.');
    if (dot !== -1 && SAFE_PERSONAL_DOMAIN_SET.has(host.slice(dot + 1))) return true;
  }
  if (host === 'youtube.com' && /\/shorts\//i.test(item.url || '')) return true;
  return false;
}

function updateSafeModeUi() {
  if (!els.safeModeBtn) return;
  const sm = state.safeMode || {};
  const active = Boolean(sm.active);
  els.safeModeBtn.classList.toggle('safe-active', active);
  els.safeModeBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  els.safeModeBtn.title = active
    ? `Screen-Share Safe Mode ON (${sm.reason || 'Active'})${sm.currentWindowOnly ? ' • Current Window Only' : ''} — Click to turn off`
    : 'Screen-Share Safe Mode: Off. Click or type /safe to protect screen shares';
}

function parseInlineSafeCommand(rawQuery) {
  const m = rawQuery.trim().match(/^\/?(?:safe|meeting|shield)\s+(\d+)\s*(m|min|mins|h|hr|hrs)?$/i);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0 || num > 720) return null;
  const unit = (m[2] || 'm').toLowerCase();
  const minutes = unit.startsWith('h') ? num * 60 : num;
  return {
    id: `inline-safe-${minutes}`,
    type: 'command',
    actionKey: 'cmd-toggle-safe-mode',
    durationMinutes: minutes,
    title: `Enable Screen-Share Safe Mode for ${minutes >= 60 && minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}m`}`,
    subtitle: 'Hides personal & sensitive history while keeping work history searchable',
    shortcut: '/safe',
  };
}

function scheduleGoogleSuggestions(skipImmediateClearRender = false) {
  if (suggestTimer) {
    clearTimeout(suggestTimer);
    suggestTimer = null;
  }
  const q = state.query.trim();
  const allowedScope = state.scope === 'all' || state.scope === 'google';
  const looksLikeMath = /^[0-9(].*[+\-*/^%].*[0-9)]$/.test(q);
  const looksLikeUrl = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q) && !q.includes(' ');

  if (!state.googleSuggestEnabled || state.incognito || state.safeMode?.active || !allowedScope || q.length < 2 || looksLikeMath || looksLikeUrl) {
    ++suggestReqId;
    if (state.googleSuggestions.length > 0) {
      state.googleSuggestions = [];
      if (!skipImmediateClearRender) renderResults();
    }
    return;
  }

  const reqId = ++suggestReqId;
  suggestTimer = setTimeout(async () => {
    suggestTimer = null;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'CMDPAL_GOOGLE_SUGGEST', query: q });
      if (reqId !== suggestReqId || state.query.trim() !== q) return;
      const next = res?.ok && Array.isArray(res.suggestions) ? res.suggestions : [];
      // Skip DOM repaint if suggestions didn't actually change
      if (next.length === state.googleSuggestions.length && next.every((v, i) => v === state.googleSuggestions[i])) return;
      state.googleSuggestions = next;
      renderResults();
    } catch {
      if (reqId === suggestReqId) state.googleSuggestions = [];
    }
  }, 200);
}

function applyTheme(mode, persist = false) {
  state.themeMode = mode === 'dark' || mode === 'light' ? mode : 'auto';
  const resolved = state.themeMode === 'auto' ? (systemDarkMedia.matches ? 'dark' : 'light') : state.themeMode;
  document.documentElement.setAttribute('data-theme', resolved);
  els.themeIcon.innerHTML = THEME_ICONS[state.themeMode];
  els.themeLabel.textContent = state.themeMode === 'auto' ? 'Auto' : state.themeMode === 'dark' ? 'Dark' : 'Light';
  els.themeToggleBtn.title = `Theme: ${els.themeLabel.textContent} (${resolved}). Click to cycle Auto / Dark / Light`;
  if (persist && chrome.storage?.local) {
    chrome.storage.local.set({ cmdpalThemeMode: state.themeMode }).catch(() => {});
  }
}

function applyPerfMode(enabled, persist = false) {
  state.perfMode = Boolean(enabled);
  document.body.classList.toggle('perf-mode', state.perfMode);
  if (persist && chrome.storage?.local) {
    chrome.storage.local.set({ cmdpalPerfMode: state.perfMode }).catch(() => {});
  }
}

systemDarkMedia.addEventListener('change', () => {
  if (state.themeMode === 'auto') applyTheme('auto', false);
});

function cycleTheme() {
  const order = ['auto', 'dark', 'light'];
  const next = order[(order.indexOf(state.themeMode) + 1) % order.length];
  applyTheme(next, true);
  showToast(
    next === 'auto'
      ? `Theme set to Auto (${systemDarkMedia.matches ? 'Dark' : 'Light'})`
      : `Theme set to Mica ${next === 'dark' ? 'Dark' : 'Light'}`
  );
}

function safeEvaluateMath(input) {
  const src = input.trim().replace(/,/g, '');
  if (!src || !/^[0-9+\-*/().%\s^]+$/.test(src)) return null;
  let pos = 0;
  const skipWs = () => { while (pos < src.length && /\s/.test(src[pos])) pos++; };

  function parseExpression() {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const ch = src[pos];
      if (ch === '+' || ch === '-') {
        pos++;
        const right = parseTerm();
        if (right === null) return null;
        left = ch === '+' ? left + right : left - right;
      } else break;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    if (left === null) return null;
    while (true) {
      skipWs();
      const ch = src[pos];
      if (ch === '*' || ch === '/' || ch === '%') {
        pos++;
        const right = parsePower();
        if (right === null) return null;
        if (ch === '*') left *= right;
        else if (ch === '/') { if (right === 0) return null; left /= right; }
        else { if (right === 0) return null; left %= right; }
      } else break;
    }
    return left;
  }

  function parsePower() {
    let base = parseUnary();
    if (base === null) return null;
    skipWs();
    if (src[pos] === '^') {
      pos++;
      const exp = parsePower();
      if (exp === null) return null;
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    skipWs();
    if (src[pos] === '+') { pos++; return parseUnary(); }
    if (src[pos] === '-') { pos++; const val = parseUnary(); return val === null ? null : -val; }
    return parsePrimary();
  }

  function parsePrimary() {
    skipWs();
    if (src[pos] === '(') {
      pos++;
      const val = parseExpression();
      skipWs();
      if (src[pos] !== ')') return null;
      pos++;
      return val;
    }
    const start = pos;
    let seenDot = false;
    while (pos < src.length) {
      const c = src[pos];
      if (c >= '0' && c <= '9') pos++;
      else if (c === '.' && !seenDot) { seenDot = true; pos++; }
      else break;
    }
    if (pos === start) return null;
    const num = Number(src.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  }

  const result = parseExpression();
  skipWs();
  if (result === null || pos !== src.length || !Number.isFinite(result)) return null;
  return Number.isInteger(result)
    ? result.toLocaleString()
    : Number(result.toFixed(6)).toLocaleString(undefined, { maximumFractionDigits: 6 });
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

function formatRelativeTime(ts) {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

function getDomainInitials(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host.slice(0, 2).toUpperCase() || 'WB';
  } catch {
    return 'WB';
  }
}

const COMMAND_LOGO_URLS = {
  'cmd-seo-pagespeed': 'https://pagespeed.web.dev/',
  'cmd-seo-rich-results': 'https://search.google.com/test/rich-results',
  'cmd-seo-site-index': 'https://www.google.com/',
  'cmd-open-gsc': 'https://search.google.com/search-console',
  'cmd-open-wayback': 'https://web.archive.org/',
  'cmd-open-wp-admin': 'https://wordpress.org/',
  'pf-bangs': 'https://www.google.com/',
};

const FLUENT_ICONS = {
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  workspace: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="10" y2="11"/><line x1="14" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="10" y2="15"/><line x1="14" y1="15" x2="16" y2="15"/><line x1="8" y1="19" x2="16" y2="19"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/><polyline points="12 7 12 12 15 14"/></svg>',
  tabs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="4" x2="9" y2="9"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  seo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  sleep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="6" y1="9" x2="6" y2="9"/><line x1="10" y1="9" x2="10" y2="9"/><line x1="14" y1="9" x2="14" y2="9"/><line x1="18" y1="9" x2="18" y2="9"/><line x1="7" y1="15" x2="17" y2="15"/></svg>',
  volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3"/></svg>',
};

function getFallbackIconMeta(item) {
  const id = String(item.id || '');
  const title = String(item.title || '').toLowerCase();

  if (item.type === 'download') return { svg: FLUENT_ICONS.download, accent: true };
  if (item.type === 'workspace') return { svg: FLUENT_ICONS.workspace, accent: true };
  if (item.type === 'calc') return { svg: FLUENT_ICONS.calc, accent: true };
  if (item.type === 'url') return { svg: FLUENT_ICONS.link, accent: false };
  if (item.type === 'suggest' || item.type === 'websearch') return { svg: FLUENT_ICONS.search, accent: true };
  if (item.type === 'bookmark') return { svg: FLUENT_ICONS.bookmark, accent: false };
  if (item.type === 'history' || item.type === 'closed') return { svg: FLUENT_ICONS.history, accent: false };
  if (item.type === 'tab') return { svg: FLUENT_ICONS.globe, accent: false };

  // Commands & shortcut cheat sheet items
  if (id === 'cmd-ws-save' || id === 'pf-w') return { svg: FLUENT_ICONS.workspace, accent: true };
  if (id === 'cmd-seo-snapshot' || id.includes('seo') || title.includes('robots') || title.includes('sitemap')) return { svg: FLUENT_ICONS.seo, accent: true };
  if (id.includes('copy') || title.includes('copy ')) return { svg: FLUENT_ICONS.copy, accent: false };
  if (id === 'cmd-sleep-inactive') return { svg: FLUENT_ICONS.sleep, accent: true };
  if (id === 'cmd-toggle-perf') return { svg: FLUENT_ICONS.bolt, accent: true };
  if (id === 'cmd-show-shortcuts' || id.startsWith('sc-')) return { svg: FLUENT_ICONS.keyboard, accent: false };
  if (id === 'cmd-bookmark-current' || id === 'pf-b') return { svg: FLUENT_ICONS.bookmark, accent: false };
  if (id === 'cmd-close-duplicates' || title.includes('reset ranking')) return { svg: FLUENT_ICONS.trash, accent: false };
  if (id.includes('mute') || title.includes('audio')) return { svg: FLUENT_ICONS.volume, accent: false };
  if (title.includes('theme') || title.includes('dark') || title.includes('light')) return { svg: FLUENT_ICONS.palette, accent: false };
  if (id === 'pf-t') return { svg: FLUENT_ICONS.tabs, accent: false };
  if (id === 'pf-h') return { svg: FLUENT_ICONS.history, accent: false };
  if (id === 'pf-d') return { svg: FLUENT_ICONS.download, accent: true };
  if (id === 'pf-tag') return { svg: FLUENT_ICONS.tag, accent: false };
  if (id === 'pf-calc') return { svg: FLUENT_ICONS.calc, accent: true };
  if (id === 'pf-cmd') return { svg: FLUENT_ICONS.code, accent: false };
  if (id === 'sc-open') return { svg: FLUENT_ICONS.key, accent: true };
  return { svg: FLUENT_ICONS.code, accent: false };
}

function applyFallbackIcon(wrap, item) {
  const meta = getFallbackIconMeta(item);
  wrap.innerHTML = meta.svg;
  if (meta.accent) {
    wrap.style.background = 'var(--accent-soft)';
    wrap.style.color = 'var(--accent-text)';
    wrap.style.borderColor = 'var(--accent-border)';
  }
}

function getLogoTargetUrl(item) {
  // Always keep crisp download arrow SVG on Downloads for instant visual recognition
  if (item.type === 'download') return '';
  if (item.url && /^https?:/.test(item.url)) return item.url;
  if (item.type === 'workspace' && Array.isArray(item.tabs)) {
    const firstWeb = item.tabs.find((t) => t?.url && /^https?:/.test(t.url));
    if (firstWeb) return firstWeb.url;
  }
  if (item.type === 'command' && COMMAND_LOGO_URLS[item.id]) {
    return COMMAND_LOGO_URLS[item.id];
  }
  return '';
}

function getFaviconUrl(item, size = 64) {
  if (item.type === 'download') return '';
  if (item.favIconUrl && /^https?:|^data:image\//.test(item.favIconUrl)) return item.favIconUrl;
  const targetUrl = getLogoTargetUrl(item);
  if (targetUrl && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(targetUrl)}&size=${size}`);
  }
  return '';
}

function buildIconElement(item, large = false) {
  const wrap = document.createElement('div');
  wrap.className = large ? 'preview-icon-lg' : 'item-icon';

  const targetUrl = getLogoTargetUrl(item);
  const favUrl = getFaviconUrl(item, large ? 64 : 32);

  if (!favUrl) {
    applyFallbackIcon(wrap, item);
    return wrap;
  }

  let remoteFallback = '';
  if (!state.incognito && targetUrl) {
    try {
      const host = new URL(targetUrl).hostname;
      if (host && host.includes('.')) {
        remoteFallback = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
      }
    } catch {
      remoteFallback = '';
    }
  }

  const img = document.createElement('img');
  img.src = favUrl;
  img.alt = '';
  img.decoding = 'async';
  let triedRemote = false;
  img.addEventListener('error', () => {
    if (!triedRemote && remoteFallback && img.src !== remoteFallback) {
      triedRemote = true;
      img.src = remoteFallback;
    } else {
      img.remove();
      applyFallbackIcon(wrap, item);
    }
  });
  wrap.appendChild(img);
  return wrap;
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:var(--accent);flex-shrink:0;"></span><span>${escapeHtml(message)}</span>`;
  els.toastStack.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.18s ease';
    setTimeout(() => toast.remove(), 200);
  }, 2400);
}

function copyText(text, label) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(`Copied ${label}`)).catch(() => fallbackCopy(text, label));
  } else {
    fallbackCopy(text, label);
  }
}

function fallbackCopy(text, label) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(`Copied ${label}`);
  } catch {
    showToast(`Could not copy ${label}`);
  }
  ta.remove();
}

function getBrandDomainLabel(url) {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
    // Only skip multi-app Google/localhost hosts so x.com, youtube.com, github.com, chatgpt.com ALL work!
    if (host === 'google.com' || host.endsWith('.google.com') || host === 'localhost' || host === '127.0.0.1') return '';
    const parts = host.split('.').filter(Boolean);
    let label = parts[0] || '';
    if (parts.length >= 3 && ['app', 'admin', 'portal', 'docs', 'blog', 'shop', 'doctors', 'staging', 'dev', 'm'].includes(parts[0])) {
      label = parts[1] || parts[0];
    }
    return label;
  } catch {
    return '';
  }
}

function stripUrlProtocol(str) {
  const s = (str || '').trim();
  if (/^javascript:/i.test(s)) return '';
  return s.replace(/^https?:\/\/(?:www\.)?/i, '').split(/[?#]/)[0];
}

const ACRONYM_STOP_WORDS = new Set(['of', 'the', 'and', 'for', 'in', 'on', 'to', 'a', 'an', 'at', 'by', 'with']);

function matchesAcronym(rawTitle, qLower) {
  if (!rawTitle || !qLower || qLower.length < 2 || qLower.length > 6) return 0;
  if (!/^[a-z0-9]+$/.test(qLower)) return 0;
  const clean = rawTitle.replace(/^\(\d+\)\s*/, '').trim();
  const words = clean.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (words.length < qLower.length) return 0;
  const initials = words.map((w) => w[0].toLowerCase()).join('');
  if (initials === qLower) return 2;
  const sigWords = words.filter((w) => !ACRONYM_STOP_WORDS.has(w.toLowerCase()));
  const sigInitials = sigWords.length >= qLower.length ? sigWords.map((w) => w[0].toLowerCase()).join('') : '';
  if (sigInitials === qLower) return 2;
  if (initials.startsWith(qLower) || (sigInitials && sigInitials.startsWith(qLower))) return 1;
  return 0;
}

function hasWordStartMatch(rawText, tok) {
  if (!rawText || !tok) return false;
  const lower = rawText.toLowerCase();
  let idx = lower.indexOf(tok);
  while (idx !== -1) {
    if (idx === 0) return true;
    const prev = rawText[idx - 1];
    const curr = rawText[idx];
    if (/[\s\-_/.:(\[|,+&~#]/.test(prev)) return true;
    if (/[a-z]/.test(prev) && /[A-Z]/.test(curr)) return true;
    idx = lower.indexOf(tok, idx + 1);
  }
  return false;
}

function matchScore(title, subtitle, extra, query, searchMode) {
  if (!query) return { matched: true, score: 1 };
  const q = query.toLowerCase().trim();
  if (!q) return { matched: true, score: 1 };
  const rawTitle = (title || '').trim();
  const rawSubClean = stripUrlProtocol(subtitle || '');
  const rawExtra = (extra || '').trim();
  const tTitle = rawTitle.toLowerCase();
  const tSubClean = rawSubClean.toLowerCase();
  const tHost = tSubClean.split('/')[0] || '';
  const tExtra = rawExtra.toLowerCase();

  if (tTitle === q || tExtra === q) return { matched: true, score: 340 };
  const titleIdx = tTitle.indexOf(q);
  if (titleIdx === 0) return { matched: true, score: 265 };
  if (tExtra && tExtra.startsWith(q)) return { matched: true, score: 260 };
  if (tHost && tHost.startsWith(q)) return { matched: true, score: 235 };
  if (hasWordStartMatch(rawTitle, q)) return { matched: true, score: 175 };

  if (searchMode === 'precise') {
    if (titleIdx > 0) return { matched: true, score: 110 - Math.min(titleIdx, 20) };
    const subIdx = tSubClean.indexOf(q);
    if (subIdx !== -1) return { matched: true, score: 85 - Math.min(subIdx, 20) };
    if (tExtra.includes(q)) return { matched: true, score: 120 };
    return { matched: false, score: 0 };
  }

  if (hasWordStartMatch(rawSubClean, q)) return { matched: true, score: 105 };
  if (hasWordStartMatch(rawExtra, q)) return { matched: true, score: 130 };

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) {
    const acr = matchesAcronym(rawTitle, q);
    if (acr === 2) return { matched: true, score: 170, isAcronym: true, exactAcronym: true };
    if (acr === 1) return { matched: true, score: 145, isAcronym: true, exactAcronym: false };
    if (q.length >= 4 && titleIdx > 0) return { matched: true, score: 90 - Math.min(titleIdx, 20) };
    return { matched: false, score: 0 };
  }

  const compactQ = tokens.join('');
  const brandHost = tHost.replace(/\./g, '');
  const compactTitle = tTitle.replace(/[^a-z0-9]/g, '');

  const rawCombined = `${rawTitle} ${rawSubClean} ${rawExtra}`;
  const allWordStarts = tokens.every((tok) => hasWordStartMatch(rawCombined, tok));

  if (!allWordStarts) {
    if (compactQ.length >= 3 && (tHost.startsWith(compactQ) || brandHost.startsWith(compactQ) || compactTitle.startsWith(compactQ))) {
      return { matched: true, score: 255 };
    }
    return { matched: false, score: 0 };
  }

  let titleHits = 0;
  let firstTokenStartsTitle = false;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (hasWordStartMatch(rawTitle, tok)) {
      titleHits++;
      if (i === 0 && tTitle.startsWith(tok)) firstTokenStartsTitle = true;
    }
  }

  if (titleHits === tokens.length) {
    return { matched: true, score: firstTokenStartsTitle ? 210 : 185 };
  }
  return { matched: true, score: Math.min(150, 115 + titleHits * 12 + (firstTokenStartsTitle ? 15 : 0)) };
}

function highlightText(text, query) {
  if (!query || !query.trim()) return escapeHtml(text);
  const q = query.trim();
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (state.searchMode === 'precise') {
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx !== -1) {
      return (
        escapeHtml(text.slice(0, idx)) +
        `<mark>${escapeHtml(text.slice(idx, idx + q.length))}</mark>` +
        escapeHtml(text.slice(idx + q.length))
      );
    }
    return escapeHtml(text);
  }

  // Phrase mode: ONLY highlight at word boundaries (start of string or after non-alphanumeric separator)
  const phraseRe = new RegExp(`(^|[^a-zA-Z0-9])(${escRe(q)})`, 'i');
  const pm = phraseRe.exec(text);
  if (pm) {
    const start = pm.index + pm[1].length;
    const end = start + pm[2].length;
    return (
      escapeHtml(text.slice(0, start)) +
      `<mark>${escapeHtml(text.slice(start, end))}</mark>` +
      escapeHtml(text.slice(end))
    );
  }

  const tokens = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (tokens.length <= 1) return escapeHtml(text);
  const pattern = tokens.map(escRe).join('|');
  const re = new RegExp(`(^|[^a-zA-Z0-9])(${pattern})`, 'gi');
  let out = '';
  let lastIndex = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    const matchStart = m.index + m[1].length;
    if (matchStart > lastIndex) out += escapeHtml(text.slice(lastIndex, matchStart));
    out += `<mark>${escapeHtml(m[2])}</mark>`;
    lastIndex = matchStart + m[2].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (lastIndex < text.length) out += escapeHtml(text.slice(lastIndex));
  return out;
}

function getCustomShortcutItems() {
  return (state.customShortcuts || []).map((s) => {
    const isUrl = /^https?:\/\//i.test(s.value || '');
    return {
      id: s.id,
      type: 'snippet',
      isUrl,
      title: s.title || s.trigger,
      subtitle: isUrl ? s.value : s.value,
      trigger: s.trigger || '',
      url: isUrl ? s.value : '',
      snippetText: s.value || '',
      lastVisitTime: s.updatedAt || 0,
    };
  });
}

function getWorkspaceItems() {
  return state.workspaces.map((w) => ({
    id: w.id,
    name: w.name,
    type: 'workspace',
    title: w.name,
    subtitle: `${w.tabs.length} saved tab${w.tabs.length === 1 ? '' : 's'} — ${w.tabs.slice(0, 3).map((t) => t.title).join(', ')}`,
    tabs: w.tabs,
    lastVisitTime: w.updatedAt || 0,
  }));
}

let cachedEnrichedPool = null;
let cachedPoolRefs = null;
function buildEnrichedPool() {
  if (
    cachedEnrichedPool &&
    cachedPoolRefs &&
    cachedPoolRefs[0] === state.tabs &&
    cachedPoolRefs[1] === state.bookmarks &&
    cachedPoolRefs[2] === state.history &&
    cachedPoolRefs[3] === state.closedTabs
  ) {
    return cachedEnrichedPool;
  }
  const historyByUrl = new Map();
  for (const h of state.history) {
    const k = normalizeUrlKey(h.url);
    const existing = historyByUrl.get(k);
    if (!existing) {
      historyByUrl.set(k, { ...h });
    } else {
      existing.visitCount = (existing.visitCount || 0) + (h.visitCount || 0);
      if ((h.lastVisitTime || 0) > (existing.lastVisitTime || 0)) existing.lastVisitTime = h.lastVisitTime;
    }
  }

  const bookmarkByUrl = new Map();
  for (const b of state.bookmarks) bookmarkByUrl.set(normalizeUrlKey(b.url), b);

  const openTabKeys = new Set();
  const enrichedTabs = state.tabs.map((t) => {
    const k = normalizeUrlKey(t.url);
    openTabKeys.add(k);
    const bm = bookmarkByUrl.get(k);
    const hist = historyByUrl.get(k);
    return {
      ...t,
      folder: bm?.folder || '',
      tags: bm?.tags || [],
      isBookmarked: Boolean(bm),
      isBookmarksBar: Boolean(bm && /bookmarks?\s*bar|favorites?\s*bar/i.test(bm.folder || '')),
      visitCount: hist?.visitCount || 0,
      lastVisitTime: hist?.lastVisitTime || t.lastAccessed || 0,
    };
  });

  const allEnrichedBookmarks = state.bookmarks.map((b) => {
    const hist = historyByUrl.get(normalizeUrlKey(b.url));
    return {
      ...b,
      isBookmarked: true,
      isBookmarksBar: /bookmarks?\s*bar|favorites?\s*bar/i.test(b.folder || ''),
      visitCount: hist?.visitCount || 0,
      lastVisitTime: hist?.lastVisitTime || 0,
    };
  });

  const enrichedBookmarks = allEnrichedBookmarks.filter((b) => !openTabKeys.has(normalizeUrlKey(b.url)));

  const cleanClosedTabs = [];
  const closedKeys = new Set();
  for (const c of state.closedTabs) {
    if (isHistoryClutterUrl(c.url)) continue;
    const k = normalizeUrlKey(c.url);
    if (!k || openTabKeys.has(k) || closedKeys.has(k)) continue;
    closedKeys.add(k);
    cleanClosedTabs.push(c);
  }

  const bookmarkKeys = new Set(state.bookmarks.map((b) => normalizeUrlKey(b.url)));

  const seenHistKeys = new Set();
  const enrichedHistory = [];
  const seenScopeHistKeys = new Set(closedKeys);
  const dedupedHistoryScope = [...cleanClosedTabs];
  for (const h of state.history) {
    const k = normalizeUrlKey(h.url);
    if (!k) continue;
    const merged = historyByUrl.get(k) || h;
    if (!seenScopeHistKeys.has(k)) {
      seenScopeHistKeys.add(k);
      dedupedHistoryScope.push(merged);
    }
    if (openTabKeys.has(k) || bookmarkKeys.has(k) || closedKeys.has(k) || seenHistKeys.has(k)) continue;
    seenHistKeys.add(k);
    enrichedHistory.push(merged);
  }

  cachedPoolRefs = [state.tabs, state.bookmarks, state.history, state.closedTabs];
  cachedEnrichedPool = { enrichedTabs, enrichedBookmarks, allEnrichedBookmarks, cleanClosedTabs, enrichedHistory, dedupedHistoryScope };
  return cachedEnrichedPool;
}

function buildGoogleSuggestionItems(query, engineKey = 'google') {
  const engine = SEARCH_ENGINES[engineKey] || SEARCH_ENGINES.google;
  const items = [];
  const seen = new Set();

  if (query) {
    seen.add(query.toLowerCase());
    items.push({
      id: `ws-${engineKey}-exact`,
      type: 'websearch',
      title: `Search ${engine.label} for "${query}"`,
      subtitle: 'Opens in a new tab',
      url: engine.buildUrl(query),
      engineIcon: engine.icon,
    });
  }

  if (engineKey === 'google' && state.googleSuggestions.length > 0) {
    for (const s of state.googleSuggestions) {
      const sl = s.toLowerCase();
      if (seen.has(sl)) continue;
      seen.add(sl);
      items.push({
        id: `sug-${sl}`,
        type: 'suggest',
        title: s,
        subtitle: 'Google Suggestion — opens in a new tab',
        url: engine.buildUrl(s),
        engineIcon: 'G',
      });
    }
  }
  return items;
}

const TZ_ALIASES = {
  ist: 'Asia/Kolkata',
  india: 'Asia/Kolkata',
  bengaluru: 'Asia/Kolkata',
  bangalore: 'Asia/Kolkata',
  mumbai: 'Asia/Kolkata',
  delhi: 'Asia/Kolkata',
  utc: 'UTC',
  gmt: 'Etc/GMT',
  est: 'America/New_York',
  edt: 'America/New_York',
  et: 'America/New_York',
  nyc: 'America/New_York',
  'new york': 'America/New_York',
  cst: 'America/Chicago',
  cdt: 'America/Chicago',
  ct: 'America/Chicago',
  chicago: 'America/Chicago',
  mst: 'America/Denver',
  mdt: 'America/Denver',
  mt: 'America/Denver',
  pst: 'America/Los_Angeles',
  pdt: 'America/Los_Angeles',
  pt: 'America/Los_Angeles',
  sf: 'America/Los_Angeles',
  la: 'America/Los_Angeles',
  seattle: 'America/Los_Angeles',
  london: 'Europe/London',
  bst: 'Europe/London',
  uk: 'Europe/London',
  cet: 'Europe/Paris',
  cest: 'Europe/Paris',
  paris: 'Europe/Paris',
  berlin: 'Europe/Berlin',
  dubai: 'Asia/Dubai',
  gst: 'Asia/Dubai',
  sgt: 'Asia/Singapore',
  singapore: 'Asia/Singapore',
  jst: 'Asia/Tokyo',
  tokyo: 'Asia/Tokyo',
  aest: 'Australia/Sydney',
  aedt: 'Australia/Sydney',
  sydney: 'Australia/Sydney',
};

function getTzOffsetMinutes(ianaTz, date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ianaTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const v = {};
  for (const pt of parts) v[pt.type] = pt.value;
  const h = v.hour === '24' ? 0 : Number(v.hour);
  const asUtc = Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day), h, Number(v.minute), Number(v.second));
  return Math.round((asUtc - date.getTime()) / 60000);
}

function parseTimerQuery(rawQ) {
  const q = (rawQ || '').trim().replace(/^\/+/, '');
  const m = q.match(/^(?:timer|remind|alarm)\s+(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b(?:\s+(.+))?$/i);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!isFinite(num) || num <= 0 || num > 1440) return null;
  const unit = m[2].toLowerCase();
  const label = (m[3] || '').trim();
  let minutes = num;
  let durationText = `${num}m`;
  if (unit.startsWith('s')) {
    minutes = Math.max(0.1, num / 60);
    durationText = `${num}s`;
  } else if (unit.startsWith('h')) {
    minutes = num * 60;
    durationText = `${num}h`;
  }
  return {
    id: 'cmd-live-timer',
    type: 'command',
    title: label ? `Start ${durationText} Timer: ${label}` : `Start ${durationText} Timer`,
    subtitle: 'Runs in background and fires a desktop notification when done',
    shortcut: 'Timer',
    actionKey: 'cmd-start-timer',
    timerMinutes: minutes,
    timerDurationText: durationText,
    timerLabel: label,
  };
}

function parseTimezoneQuery(rawQ) {
  const q = (rawQ || '').trim().replace(/^\/?(?:tz|timezone)\s+/i, '');
  if (!q) return null;
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const nowM = q.match(/^(?:time|now)\s+in\s+([a-z\s]+)$/i);
  if (nowM) {
    const targetKey = nowM[1].trim().toLowerCase();
    const targetTz = TZ_ALIASES[targetKey];
    if (!targetTz) return null;
    try {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat('en-US', {
        timeZone: targetTz,
        hour: 'numeric',
        minute: '2-digit',
        weekday: 'short',
        timeZoneName: 'short',
      }).format(now);
      return {
        id: 'tz-live',
        type: 'calc',
        title: `${targetKey.toUpperCase()} now: ${formatted}`,
        subtitle: `${targetTz} — Press Enter to copy`,
        value: formatted,
      };
    } catch {
      return null;
    }
  }

  const convM = q.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s+([a-z\s]+?)\s+(?:to|in)\s+([a-z\s]+)$/i);
  if (!convM) return null;
  let hours = parseInt(convM[1], 10);
  const mins = convM[2] ? parseInt(convM[2], 10) : 0;
  const ampm = (convM[3] || '').toLowerCase();
  const fromKey = convM[4].trim().toLowerCase();
  const toKey = convM[5].trim().toLowerCase();
  const fromTz = fromKey === 'local' ? localTz : TZ_ALIASES[fromKey];
  const toTz = toKey === 'local' ? localTz : TZ_ALIASES[toKey];
  if (!fromTz || !toTz || mins > 59 || hours > 23) return null;
  if (ampm === 'pm' && hours < 12) hours += 12;
  if (ampm === 'am' && hours === 12) hours = 0;

  try {
    const now = new Date();
    const dParts = {};
    for (const pt of new Intl.DateTimeFormat('en-US', { timeZone: fromTz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)) {
      dParts[pt.type] = pt.value;
    }
    const approxUtc = new Date(Date.UTC(Number(dParts.year), Number(dParts.month) - 1, Number(dParts.day), hours, mins, 0));
    const offsetMins = getTzOffsetMinutes(fromTz, approxUtc);
    const exactInstant = new Date(approxUtc.getTime() - offsetMins * 60000);

    const outStr = new Intl.DateTimeFormat('en-US', {
      timeZone: toTz,
      hour: 'numeric',
      minute: '2-digit',
      weekday: 'short',
      timeZoneName: 'short',
    }).format(exactInstant);
    const inStr = new Intl.DateTimeFormat('en-US', {
      timeZone: fromTz,
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(exactInstant);

    return {
      id: 'tz-live',
      type: 'calc',
      title: `${inStr} → ${outStr}`,
      subtitle: `Timezone Converter (${fromTz} → ${toTz}) — Press Enter to copy`,
      value: outStr,
    };
  } catch {
    return null;
  }
}

function buildSections() {
  const q = state.query.trim();
  const qLower = q.toLowerCase();
  const sections = [];

  if (SEARCH_ENGINES[state.scope]) {
    if (!q) return sections;
    const engine = SEARCH_ENGINES[state.scope];
    sections.push({
      label: state.scope === 'google' ? 'Google Search & Suggestions' : `${engine.label} Search`,
      items: buildGoogleSuggestionItems(q, state.scope),
    });
    return sections;
  }

  if (state.scope === 'calc' || (state.scope === 'all' && /^[0-9(].*[+\-*/^%].*[0-9)]$/.test(q))) {
    const answer = q ? safeEvaluateMath(q) : null;
    if (answer !== null) {
      sections.push({
        label: 'Calculator',
        items: [
          {
            id: 'calc-live',
            type: 'calc',
            title: `${q} = ${answer}`,
            subtitle: 'Inline Calculator — Press Enter to copy result',
            value: answer,
          },
        ],
      });
    }
  }
  if (state.scope === 'calc') return sections;

  if ((state.scope === 'all' || state.scope === 'commands') && q) {
    const timerItem = parseTimerQuery(q);
    if (timerItem) {
      sections.push({ label: 'Quick Timer', items: [timerItem], showTypePill: false });
    }
    const tzItem = parseTimezoneQuery(q);
    if (tzItem) {
      sections.push({ label: 'Timezone Converter', items: [tzItem], showTypePill: false });
    }
  }

  if (state.scope === 'shortcuts') {
    const keyItems = [
      { id: 'sc-open', type: 'command', title: 'Ctrl + ,  —  Open / Close Command Palette', subtitle: 'Press Enter to customize this shortcut in chrome://extensions/shortcuts', shortcut: 'Global', actionKey: 'local-open-ext-shortcuts' },
      { id: 'sc-google-quick', type: 'command', title: 'Shift + Enter  —  Instant Google Search', subtitle: 'Search your current query directly on Google from anywhere', shortcut: 'Search', actionKey: 'local-noop' },
      { id: 'sc-google-scope', type: 'command', title: 'Ctrl + G  —  Switch to Google Search Scope', subtitle: 'Keep your typed query and view live Google autocomplete suggestions', shortcut: 'Scope', actionKey: 'local-noop' },
      { id: 'sc-nav', type: 'command', title: '↑ / ↓  or  Ctrl + N  —  Move Selection Up / Down', subtitle: 'Navigate through results without touching the mouse', shortcut: 'Nav', actionKey: 'local-noop' },
      { id: 'sc-enter', type: 'command', title: 'Enter  —  Open in New Tab / Switch to Open Tab', subtitle: 'Bookmarks, history, and searches always open in a new tab; open tabs switch focus', shortcut: 'Primary', actionKey: 'local-noop' },
      { id: 'sc-ctrl-enter', type: 'command', title: 'Ctrl + Enter  —  Open in Background Tab', subtitle: 'Opens link in background (or replaces current window tabs for a Workspace)', shortcut: 'Secondary', actionKey: 'local-noop' },
      { id: 'sc-ctrl-k', type: 'command', title: 'Ctrl + K  —  More Actions Menu', subtitle: 'Pin to Top, Copy URL / Markdown, Forget Ranking, Close Tab, or Update Workspace', shortcut: 'Menu', actionKey: 'local-noop' },
      { id: 'sc-ctrl-c', type: 'command', title: 'Ctrl + C  —  Copy Highlighted URL / Result', subtitle: 'Copies the selected item URL, calculator answer, or snippet directly to clipboard', shortcut: 'Copy', actionKey: 'local-noop' },
      { id: 'sc-ctrl-shift-m', type: 'command', title: 'Ctrl + Shift + M  —  Copy as Markdown Link', subtitle: 'Copies highlighted item as [Title](URL) for docs, tickets, and notes', shortcut: 'Copy', actionKey: 'local-noop' },
      { id: 'sc-ctrl-m', type: 'command', title: 'Ctrl + M  —  Mute / Unmute Audio Tab', subtitle: 'Live-toggles mute on any audible tab across all windows (or the highlighted tab)', shortcut: 'Audio', actionKey: 'local-noop' },
      { id: 'sc-ctrl-f', type: 'command', title: 'Ctrl + F  —  Toggle Phrase / Precise Search', subtitle: 'Phrase (default) matches all words in any order (e.g. client slide); Precise matches exact phrase only', shortcut: 'Search', actionKey: 'local-noop' },
      { id: 'sc-ctrl-p', type: 'command', title: 'Ctrl + P  —  Toggle Split Preview Pane', subtitle: 'Show or hide full URL, visit stats, SEO Snapshot, and quick action buttons', shortcut: 'Layout', actionKey: 'local-noop' },
      { id: 'sc-alt-s', type: 'command', title: 'Alt + S  —  Pin / Unpin Item to Top', subtitle: 'Pins or unpins the highlighted item to the top of results', shortcut: 'Pin', actionKey: 'local-noop' },
      { id: 'sc-alt-pm', type: 'command', title: 'Alt + P / Alt + M  —  Pin or Mute Highlighted Tab', subtitle: 'Pin or mute the highlighted browser tab directly', shortcut: 'Tab', actionKey: 'local-noop' },
      { id: 'sc-shift-del', type: 'command', title: 'Shift + Del  —  Close Tab / Remove History / Delete Workspace', subtitle: 'Closes the highlighted tab, removes history, or deletes a saved workspace/shortcut', shortcut: 'Delete', actionKey: 'local-noop' },
      { id: 'sc-f2', type: 'command', title: 'F2  —  Edit Selected Bookmark', subtitle: 'Open the bookmark editor for the highlighted bookmark', shortcut: 'Edit', actionKey: 'local-noop' },
      { id: 'sc-bs', type: 'command', title: 'Esc / Ctrl + ,  —  Close Palette (Keeps Query)', subtitle: 'Dismisses palette while remembering your typed text (opening an item clears it fresh)', shortcut: 'Exit', actionKey: 'local-noop' },
    ];
    const prefixItems = [
      { id: 'pf-t', type: 'command', title: 't   —  Open Tabs', subtitle: 'Search and switch across all open browser tabs', shortcut: 't ', actionKey: 'local-jump-scope', targetScope: 'tabs' },
      { id: 'pf-w', type: 'command', title: 'w   —  Client Workspaces', subtitle: 'Launch or swap saved tab sets (e.g., per-client SEO workspaces)', shortcut: 'w ', actionKey: 'local-jump-scope', targetScope: 'workspaces' },
      { id: 'pf-b', type: 'command', title: 'b   —  Bookmarks', subtitle: 'Search saved bookmarks, folders, and #tags', shortcut: 'b ', actionKey: 'local-jump-scope', targetScope: 'bookmarks' },
      { id: 'pf-h', type: 'command', title: 'h   —  Deduplicated History & Recently Closed', subtitle: 'Latest URL per page/title from the last 30 days (no duplicate slide floods)', shortcut: 'h ', actionKey: 'local-jump-scope', targetScope: 'history' },
      { id: 'pf-d', type: 'command', title: 'd   —  Recent Downloads', subtitle: 'Open recent files or reveal them in Windows Explorer', shortcut: 'd ', actionKey: 'local-jump-scope', targetScope: 'downloads' },
      { id: 'pf-cmd', type: 'command', title: '/  or  >   —  Quick Office, Creation & Browser Commands', subtitle: 'Type /doc, /sheet, /slide, /meet, /cal, /mail, /timer, /tz, /focus, /group, /reload', shortcut: '/', actionKey: 'local-jump-scope', targetScope: 'commands' },
      { id: 'pf-tag', type: 'command', title: '#   —  Bookmark Tags', subtitle: 'Filter bookmarks by #tag', shortcut: '#', actionKey: 'local-jump-scope', targetScope: 'tags' },
      { id: 'pf-calc', type: 'command', title: '=   —  Live Calculator', subtitle: 'Evaluate math expressions instantly (Enter copies answer)', shortcut: '=', actionKey: 'local-jump-scope', targetScope: 'calc' },
      { id: 'pf-bangs', type: 'command', title: 'g / yt / gh / maps / amzn   —  Direct Web Search Bangs', subtitle: 'Search Google (with live autocomplete), YouTube, GitHub, Maps, or Amazon', shortcut: 'g ', actionKey: 'local-jump-scope', targetScope: 'google' },
    ];
    const filterFn = (it) => !q || `${it.title} ${it.subtitle} ${it.shortcut}`.toLowerCase().includes(q.toLowerCase());
    const fKeys = keyItems.filter(filterFn);
    const fPref = prefixItems.filter(filterFn);
    if (fKeys.length) sections.push({ label: 'Keyboard Shortcuts', items: fKeys, showTypePill: false });
    if (fPref.length) sections.push({ label: 'Scope & Search Prefixes (Enter to Switch)', items: fPref, showTypePill: false });
    return sections;
  }

  if (q && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q) && !q.includes(' ')) {
    sections.push({
      label: 'Direct Navigation',
      items: [
        {
          id: 'direct-url',
          type: 'url',
          title: `Go to https://${q}`,
          subtitle: 'Open URL in a new tab',
          url: `https://${q}`,
        },
      ],
    });
  }

  const { enrichedTabs, enrichedBookmarks, allEnrichedBookmarks, cleanClosedTabs, enrichedHistory, dedupedHistoryScope } = buildEnrichedPool();
  const uIdx = Number.isInteger(state.googleAccountIndex) ? state.googleAccountIndex : 0;
  const resolvedCommands = BUILTIN_COMMANDS.map((c) => {
    if (c.actionKey === 'local-cycle-google-account') {
      return {
        ...c,
        title: `Default Google Account: u/${uIdx} (Click or Enter to Switch)`,
        subtitle: `Currently opening /doc, /sheet, /slide, /cal, /meet & /mail in Google account u/${uIdx}`,
        shortcut: `/account (u/${uIdx})`,
      };
    }
    if (c.actionKey === 'local-google-new' && c.googlePath) {
      return {
        ...c,
        url: c.googlePath.replace('{u}', String(uIdx)),
        subtitle: `${c.subtitle} (Google account u/${uIdx})`,
      };
    }
    if (c.actionKey === 'local-open-new' && c.openUrl) {
      return { ...c, url: c.openUrl };
    }
    return c;
  });
  const workspaceItems = getWorkspaceItems();
  const customShortcutItems = getCustomShortcutItems();

  const seenTabUrls = new Set();
  let hasDuplicateTabs = false;
  let hasAudibleTab = false;
  let awakeTabCount = 0;
  for (const t of state.tabs) {
    if (t.audible && !t.muted) hasAudibleTab = true;
    if (!t.sleeping && t.isCurrentWindow) awakeTabCount++;
    const k = normalizeUrlKey(t.url);
    if (k && seenTabUrls.has(k)) hasDuplicateTabs = true;
    seenTabUrls.add(k);
  }
  const { activeDomain, activeBrandToken } = getActiveBrandContext(state.tabs);
  const timeBucket = getCurrentTimeBucketKey();
  const ctx = { hasAudibleTab, hasDuplicateTabs, awakeTabCount, activeDomain, activeBrandToken, timeBucket };

  let pool = [];
  if (state.scope === 'all') {
    pool = [...customShortcutItems, ...enrichedTabs, ...workspaceItems, ...enrichedBookmarks, ...cleanClosedTabs, ...enrichedHistory, ...state.downloads, ...resolvedCommands];
  } else if (state.scope === 'tabs') {
    pool = enrichedTabs;
  } else if (state.scope === 'workspaces') {
    const wsAdd = BUILTIN_COMMANDS.find((c) => c.id === 'cmd-ws-save');
    pool = [...(wsAdd ? [wsAdd] : []), ...workspaceItems];
  } else if (state.scope === 'snippets') {
    const scAdd = BUILTIN_COMMANDS.find((c) => c.id === 'cmd-shortcut-add');
    pool = [...(scAdd ? [scAdd] : []), ...customShortcutItems];
  } else if (state.scope === 'bookmarks') {
    pool = allEnrichedBookmarks;
  } else if (state.scope === 'history') {
    pool = dedupedHistoryScope;
  } else if (state.scope === 'downloads') {
    pool = state.downloads;
  } else if (state.scope === 'commands') {
    pool = resolvedCommands;
  } else if (state.scope === 'tags') {
    pool = state.bookmarks.filter((b) => b.tags && b.tags.length > 0);
  }

  const isSingleWordQuery = Boolean(qLower) && !/\s/.test(qLower) && state.searchMode === 'phrase';
  const startsWithMatches = [];
  const fallbackMatches = [];

  const inlineSafe = q ? parseInlineSafeCommand(q) : null;
  if (inlineSafe) {
    fallbackMatches.push({ item: inlineSafe, smartScore: 9999 });
  }

  for (const item of pool) {
    if (isItemBlockedInSafeMode(item)) continue;
    const extra = [
      item.trigger || '',
      item.folder || '',
      (item.tags || []).map((t) => `#${t}`).join(' '),
      item.group ? `@${item.group.name}` : '',
      (item.slash || '').replace(/^\//, ''),
      item.slash || '',
      item.shortcut || '',
      item.keywords || '',
    ].join(' ');
    const m = matchScore(item.title, item.url || item.subtitle, extra, q, state.searchMode);
    if (!m.matched) continue;

    if (isSingleWordQuery) {
      const tTitle = (item.title || '').replace(/^\(\d+\)\s*/, '').toLowerCase().trim();
      const tTrigger = (item.trigger || '').toLowerCase().trim();
      const tSlash = (item.slash || '').replace(/^\//, '').toLowerCase().trim();
      const tShortcut = (item.shortcut || '').replace(/^\//, '').toLowerCase().trim();
      const tBrand = getBrandDomainLabel(item.url || '');
      const startsSlash = Boolean((tSlash && tSlash.startsWith(qLower)) || (tShortcut && tShortcut.startsWith(qLower)));
      const startsFirstWord =
        tTitle.startsWith(qLower) ||
        (tTrigger && tTrigger.startsWith(qLower)) ||
        startsSlash ||
        (tBrand && tBrand.startsWith(qLower));
      const isClutterItem = (item.type === 'history' || item.type === 'closed') && isHistoryClutterUrl(item.url);
      if (startsFirstWord && !isClutterItem) {
        // Equal base text score so recency, history visits, and usage frequency purely decide ranking!
        const exactSlash = Boolean((tSlash && tSlash === qLower) || (tShortcut && tShortcut === qLower));
        const exactMatch = exactSlash || tTitle === qLower || tTrigger === qLower || tBrand === qLower;
        const baseScore = exactSlash ? 360 : exactMatch ? 340 : startsSlash ? 285 : 265;
        startsWithMatches.push({ item, smartScore: computeSmartScore(item, baseScore, qLower, ctx) });
      } else if (m.isAcronym && !isClutterItem) {
        const baseScore = m.exactAcronym ? 215 : 170;
        startsWithMatches.push({ item, smartScore: computeSmartScore(item, baseScore, qLower, ctx) });
      } else {
        fallbackMatches.push({ item, smartScore: computeSmartScore(item, m.score, qLower, ctx) });
      }
    } else {
      fallbackMatches.push({ item, smartScore: computeSmartScore(item, m.score, qLower, ctx) });
    }
  }

  // Single-word Phrase queries strictly show first-word / slash-command prefix matches whenever any exist
  let scored = isSingleWordQuery && startsWithMatches.length > 0 ? startsWithMatches : fallbackMatches;
  let isTypoRescue = false;

  // Zero-Result Typo Rescue: keep Phrase mode 100% strict when matches exist; rescue 1-char typos only on 0 hits
  if (scored.length === 0 && qLower && qLower.length >= 3 && state.searchMode === 'phrase') {
    const rescued = [];
    for (const item of pool) {
      if (isItemBlockedInSafeMode(item)) continue;
      const ts = typoRescueScore(item, qLower);
      if (ts > 0) {
        rescued.push({ item, smartScore: computeSmartScore(item, ts, qLower, ctx) });
      }
    }
    if (rescued.length > 0) {
      scored = rescued;
      isTypoRescue = true;
    }
  }

  // Smart Big-Platform Priority: Open Tabs (#1) -> Bookmarks on that platform (#2, e.g. specific Google account) -> Clean Homepage (#3) -> History below
  if (state.scope === 'all' && qLower && state.searchMode === 'phrase' && !isTypoRescue) {
    const matchedPlatforms = findMatchedMajorPlatforms(qLower, pool);
    if (matchedPlatforms.length > 0) {
      for (const p of matchedPlatforms) {
        const isStrongQuery = p.aliases.some((a) => a === qLower || (qLower.length >= 2 && a.startsWith(qLower))) || p.allowSingleChar;
        const tabBoost = isStrongQuery ? 280 : 75;
        const bookmarkBoost = isStrongQuery ? 240 : 65;
        const homeBoost = isStrongQuery ? 135 : 40;
        let hasHomepageEntry = false;
        let hasOpenHomeTab = false;
        let hasPlatformBookmark = false;
        const homeKey = normalizeUrlKey(p.url);

        const scoredIds = new Set(scored.map((e) => e.item.id));
        // Pull in open tabs and bookmarks on that platform even when searched via short alias (e.g. "ga4", "gsc", "yt", "gm")
        if (isStrongQuery) {
          for (const it of enrichedTabs) {
            if (!scoredIds.has(it.id) && it.url && urlMatchesPlatform(it.url, p)) {
              scored.push({ item: it, smartScore: computeSmartScore(it, 340, qLower, ctx) });
              scoredIds.add(it.id);
            }
          }
          for (const it of enrichedBookmarks) {
            if (!scoredIds.has(it.id) && it.url && urlMatchesPlatform(it.url, p)) {
              scored.push({ item: it, smartScore: computeSmartScore(it, 340, qLower, ctx) });
              scoredIds.add(it.id);
            }
          }
          for (const it of [...cleanClosedTabs, ...enrichedHistory]) {
            if (!scoredIds.has(it.id) && it.url && urlMatchesPlatform(it.url, p) && !isHistoryClutterUrl(it.url)) {
              const isHome = isPlatformHomepageUrl(it.url, p) || normalizeUrlKey(it.url) === homeKey;
              if (isHome) {
                scored.push({ item: it, smartScore: computeSmartScore(it, 340, qLower, ctx) });
                scoredIds.add(it.id);
                break;
              }
            }
          }
        }

        // First detect if user has any bookmark on this platform
        for (const entry of scored) {
          const it = entry.item;
          if (it.url && urlMatchesPlatform(it.url, p) && (it.type === 'bookmark' || (it.type === 'tab' && it.isBookmarked))) {
            hasPlatformBookmark = true;
            break;
          }
        }

        for (const entry of scored) {
          const it = entry.item;
          if (!it.url || !urlMatchesPlatform(it.url, p)) continue;
          const isHome = isPlatformHomepageUrl(it.url, p) || normalizeUrlKey(it.url) === homeKey;
          if (it.type === 'tab') {
            entry.smartScore += isHome ? tabBoost + 25 : tabBoost;
            if (isHome) {
              hasHomepageEntry = true;
              hasOpenHomeTab = true;
            }
          } else if (it.type === 'bookmark') {
            entry.smartScore += it.isBookmarksBar ? bookmarkBoost + 20 : bookmarkBoost;
            if (isHome) hasHomepageEntry = true;
          } else if (isHome && !isHistoryClutterUrl(it.url) && !hasPlatformBookmark) {
            entry.smartScore += homeBoost;
            hasHomepageEntry = true;
          }
        }

        // Only synthesize a generic root Homepage if the user has NO bookmark and NO homepage on that platform
        if (!hasPlatformBookmark && !hasHomepageEntry && !hasOpenHomeTab && isStrongQuery) {
          const synthItem = {
            id: `platform-${p.id}`,
            type: 'platform',
            title: p.title,
            subtitle: p.url.replace(/^https?:\/\/(?:www\.)?/i, ''),
            url: p.url,
            platformId: p.id,
          };
          scored.push({
            item: synthItem,
            smartScore: computeSmartScore(synthItem, 340, qLower, ctx) + homeBoost,
          });
        }
      }
    }
  }

  scored.sort((a, b) => b.smartScore - a.smartScore);

  if (state.scope === 'all') {
    if (q) {
      if (scored.length > 0) {
        sections.push({
          label: isTypoRescue ? 'Did you mean?' : 'Top Matches',
          items: scored.slice(0, isTypoRescue ? 10 : 35).map((s) => s.item),
          showTypePill: true,
        });
      }
      if (state.googleSuggestEnabled && !state.incognito && q.length >= 2) {
        const sugItems = buildGoogleSuggestionItems(q, 'google');
        if (sugItems.length > 0) {
          sections.push({
            label: scored.length > 0 ? 'Google Suggestions' : 'Google Search & Suggestions',
            items: sugItems,
            showTypePill: false,
          });
        }
      } else if (scored.length === 0) {
        sections.push({
          label: 'Web Search',
          items: buildGoogleSuggestionItems(q, 'google').slice(0, 1),
          showTypePill: false,
        });
      }
    } else {
      // Intent-Balanced 6-Slot "Suggested for You":
      // Slot 1: Immediate continuation (recent <3m closed tab or MRU #1 tab)
      // Slots 2-3: Context-predicted next step (transition graph from activeDomain or same brand/client)
      // Slots 4-5: Right-now routine (current weekday/weekend × time-of-day bucket)
      // Slot 6: Smart context utility (audio/duplicate/sleep/SEO command)
      // Backfill any remaining slots from highest-scored items
      const suggested = [];
      const suggestedIds = new Set();
      const suggestedKeys = new Set();
      const nowMs = Date.now();

      const tryAddSuggested = (entry) => {
        if (!entry || !entry.item || suggested.length >= 6) return false;
        const it = entry.item;
        if (it.type === 'tab' && it.active) return false;
        if ((it.type === 'history' || it.type === 'closed') && isHistoryClutterUrl(it.url)) return false;
        if (isAlwaysSensitiveItem(it)) return false;
        if (state.safeMode?.active && (it.type === 'history' || it.type === 'closed' || it.type === 'download')) return false;
        const sk = getSmartKey(it);
        if (suggestedIds.has(it.id) || (sk && suggestedKeys.has(sk))) return false;
        suggested.push(it);
        suggestedIds.add(it.id);
        if (sk) suggestedKeys.add(sk);
        return true;
      };

      // Slot 1: Immediate Continuation
      const recentClosed = scored.find(
        (s) => s.item.type === 'closed' && s.item.lastVisitTime && nowMs - s.item.lastVisitTime <= 180000
      );
      const mruOneTab = scored.find((s) => s.item.type === 'tab' && !s.item.active && s.item.mruRank === 1);
      if (!tryAddSuggested(recentClosed)) tryAddSuggested(mruOneTab);

      // Slots 2-3: Context-Predicted Next Step (transitions[activeDomain] + active brand/client items)
      let contextAdded = 0;
      const activeTransitions = ctx.activeDomain && state.transitions ? state.transitions[ctx.activeDomain] : null;
      if (activeTransitions) {
        const transCandidates = scored
          .filter((s) => s.item.url && activeTransitions[getCanonicalUrlKey(s.item.url)])
          .sort((a, b) => {
            const ta = activeTransitions[getCanonicalUrlKey(a.item.url)]?.count || 0;
            const tb = activeTransitions[getCanonicalUrlKey(b.item.url)]?.count || 0;
            return tb - ta || b.smartScore - a.smartScore;
          });
        for (const cand of transCandidates) {
          if (contextAdded >= 2) break;
          if (tryAddSuggested(cand)) contextAdded++;
        }
      }
      if (contextAdded < 2 && ctx.activeBrandToken) {
        for (const cand of scored) {
          if (contextAdded >= 2) break;
          const it = cand.item;
          if (it.type === 'command') continue;
          const hay = `${it.title || ''} ${it.url || ''} ${it.folder || ''}`.toLowerCase();
          if (hay.includes(ctx.activeBrandToken) && tryAddSuggested(cand)) contextAdded++;
        }
      }

      // Slots 4-5: Right-Now Routine (cold-start time bucket or current-hour usage)
      let routineAdded = 0;
      const curBucket = state.profile?.buckets?.[ctx.timeBucket];
      if (curBucket) {
        const routineCandidates = scored
          .filter((s) => s.item.url && curBucket[getCanonicalUrlKey(s.item.url)])
          .sort((a, b) => {
            const ba = curBucket[getCanonicalUrlKey(a.item.url)] || 0;
            const bb = curBucket[getCanonicalUrlKey(b.item.url)] || 0;
            return bb - ba || b.smartScore - a.smartScore;
          });
        for (const cand of routineCandidates) {
          if (routineAdded >= 2) break;
          if (tryAddSuggested(cand)) routineAdded++;
        }
      }
      if (routineAdded < 2) {
        const curHour = new Date(nowMs).getHours();
        const hourCandidates = scored.filter((s) => {
          const u = state.usage[getSmartKey(s.item)];
          return u && ((u.hours?.[curHour] || 0) >= 1 || u.count >= 2);
        });
        for (const cand of hourCandidates) {
          if (routineAdded >= 2) break;
          if (tryAddSuggested(cand)) routineAdded++;
        }
      }

      // Slot 6: Smart Context Utility
      const pickCmd = (actionKey) => scored.find((s) => s.item.type === 'command' && s.item.actionKey === actionKey);
      let utilPicked = false;
      if (ctx.hasAudibleTab) utilPicked = tryAddSuggested(pickCmd('cmd-mute-all'));
      if (!utilPicked && ctx.hasDuplicateTabs) utilPicked = tryAddSuggested(pickCmd('cmd-close-duplicates'));
      if (!utilPicked && ctx.awakeTabCount >= 10) utilPicked = tryAddSuggested(pickCmd('cmd-sleep-inactive'));
      if (!utilPicked && ctx.activeDomain) utilPicked = tryAddSuggested(pickCmd('cmd-seo-inspector'));

      // Backfill up to 6 diverse items
      for (const entry of scored) {
        if (suggested.length >= 6) break;
        tryAddSuggested(entry);
      }

      if (suggested.length > 0) {
        sections.push({ label: 'Suggested for You', items: suggested, showTypePill: true });
      }
      const remainingTabs = scored
        .filter((s) => s.item.type === 'tab' && !suggestedIds.has(s.item.id))
        .slice(0, 10)
        .map((s) => s.item);
      if (remainingTabs.length > 0) {
        sections.push({ label: 'Open Tabs', items: remainingTabs, showTypePill: false });
      }
      const remainingCmds = scored
        .filter((s) => s.item.type === 'command' && !suggestedIds.has(s.item.id))
        .slice(0, 5)
        .map((s) => s.item);
      if (remainingCmds.length > 0) {
        sections.push({ label: 'Quick Commands', items: remainingCmds, showTypePill: false });
      }
    }
  } else {
    const scopeLabels = {
      tabs: 'Open Tabs',
      workspaces: 'Saved Client Workspaces',
      snippets: 'Custom Shortcuts & Snippets',
      bookmarks: 'Bookmarks',
      history: 'Deduplicated History & Recently Closed',
      downloads: 'Recent Downloads',
      commands: 'SEO & Browser Commands',
      tags: 'Tagged Bookmarks',
    };
    if (scored.length > 0) {
      sections.push({
        label: isTypoRescue ? 'Did you mean?' : (scopeLabels[state.scope] || 'Results'),
        items: scored.slice(0, isTypoRescue ? 10 : 60).map((s) => s.item),
        showTypePill: state.scope === 'history' || isTypoRescue,
      });
    }
  }

  return sections;
}

function buildBadgesHtml(item, showTypePill) {
  const parts = [];
  const key = getSmartKey(item);
  if (state.pinnedKeys[key]) parts.push('<span class="meta-badge active-tab">★ Top</span>');

  if (item.type === 'calc') {
    parts.push(`<span class="meta-badge calc-result">${escapeHtml(item.value)}</span>`);
    return parts.join('');
  }

  if (item.type === 'snippet') {
    parts.push(`<span class="meta-badge active-tab">${item.isUrl ? 'Shortcut' : 'Snippet'}</span>`);
    if (item.trigger) parts.push(`<span class="meta-badge">${escapeHtml(item.trigger)}</span>`);
    return parts.join('');
  }
  if (item.type === 'workspace') {
    parts.push(`<span class="meta-badge active-tab">${item.tabs.length} tabs</span>`);
    if (item.lastVisitTime) parts.push(`<span class="meta-badge">${escapeHtml(formatRelativeTime(item.lastVisitTime))}</span>`);
    return parts.join('');
  }

  if (item.type === 'tab') {
    if (item.active) parts.push('<span class="meta-badge active-tab">Active</span>');
    else if (showTypePill) parts.push('<span class="meta-badge">Tab</span>');
    if (item.pinned) parts.push('<span class="meta-badge">Pinned</span>');
    if (item.audible && !item.muted) parts.push('<span class="meta-badge">Audio</span>');
    if (item.muted) parts.push('<span class="meta-badge">Muted</span>');
    if (item.sleeping) parts.push('<span class="meta-badge">Sleeping</span>');
    if (!item.isCurrentWindow && item.windowNum) parts.push(`<span class="meta-badge">Win ${item.windowNum}</span>`);
    if (item.group) {
      parts.push(
        `<span class="meta-badge"><span class="group-dot" style="background:${escapeHtml(item.group.color)}"></span>${escapeHtml(item.group.name)}</span>`
      );
    }
  } else if (item.type === 'bookmark') {
    if (showTypePill) parts.push('<span class="meta-badge">Bookmark</span>');
    if (item.tags && item.tags.length) parts.push(`<span class="meta-badge">#${escapeHtml(item.tags[0])}</span>`);
    else if (item.folder) {
      const leaf = item.folder.split('/').pop().trim();
      if (leaf) parts.push(`<span class="meta-badge">~${escapeHtml(leaf)}</span>`);
    }
  } else if (item.type === 'closed') {
    parts.push('<span class="meta-badge">Closed</span>');
    if (item.lastVisitTime) parts.push(`<span class="meta-badge">${escapeHtml(formatRelativeTime(item.lastVisitTime))}</span>`);
  } else if (item.type === 'download') {
    if (showTypePill) parts.push('<span class="meta-badge">Download</span>');
    const sz = formatFileSize(item.fileSize);
    if (sz) parts.push(`<span class="meta-badge">${escapeHtml(sz)}</span>`);
  } else if (item.type === 'history') {
    if (showTypePill) parts.push('<span class="meta-badge">History</span>');
    if (item.visitCount > 1) parts.push(`<span class="meta-badge">${item.visitCount} visits</span>`);
  } else if (item.type === 'command') {
    const cmdBadge = item.shortcut || item.slash || item.badge || '';
    if (cmdBadge) parts.push(`<span class="meta-badge">${escapeHtml(cmdBadge)}</span>`);
  } else if (item.type === 'platform') {
    parts.push('<span class="meta-badge active-tab">Home</span>');
  } else if (item.type === 'suggest' || item.type === 'websearch') {
    parts.push('<span class="meta-badge">Google</span>');
  }
  return parts.join('');
}

function renderResults() {
  const list = els.resultsList;
  list.innerHTML = '';
  visibleRowEls = [];
  lastSelectedRowEl = null;

  if (state.loading) {
    list.innerHTML = '<div class="empty-state"><div class="empty-state-sub">Indexing tabs, bookmarks, workspaces, and history...</div></div>';
    updateFooterAndPreview();
    return;
  }

  const sections = buildSections();
  if (sections.length === 0) {
    const emptyMsg = SEARCH_ENGINES[state.scope]
      ? `Start typing to search ${SEARCH_ENGINES[state.scope].label} in a new tab`
      : state.scope === 'calc'
        ? 'Example: 24 * 60 or (1999 * 1.18) / 2'
        : 'Try Phrase search (Ctrl+F), clear the scope chip, or type a query to search Google.';
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-title">${SEARCH_ENGINES[state.scope] ? `${SEARCH_ENGINES[state.scope].label} Search` : state.scope === 'calc' ? 'Type a math expression' : 'No matching items'}</div>
        <div class="empty-state-sub">${escapeHtml(emptyMsg)}</div>
      </div>`;
    state.visibleResults = [];
    updateFooterAndPreview();
    return;
  }

  const ordered = [];
  for (const sec of sections) {
    const header = document.createElement('div');
    header.className = 'section-label';
    header.innerHTML = `<span>${escapeHtml(sec.label)}</span><span>${sec.items.length}</span>`;
    list.appendChild(header);

    for (const item of sec.items) {
      const flatIdx = ordered.length;
      ordered.push(item);

      const row = document.createElement('div');
      row.className = 'result-item';
      row.setAttribute('role', 'option');
      row.dataset.index = String(flatIdx);

      const subtitleText = item.subtitle || (item.url ? item.url.replace(/^https?:\/\//, '') : '');
      row.appendChild(buildIconElement(item, false));

      const textDiv = document.createElement('div');
      textDiv.className = 'item-text';
      textDiv.innerHTML = `
        <div class="item-title">${highlightText(item.title, state.query)}</div>
        <div class="item-subtitle">${highlightText(subtitleText, state.query)}</div>
      `;
      row.appendChild(textDiv);

      const metaDiv = document.createElement('div');
      metaDiv.className = 'item-meta';
      metaDiv.innerHTML = buildBadgesHtml(item, sec.showTypePill);
      row.appendChild(metaDiv);

      row.addEventListener('click', () => {
        state.selectedIndex = flatIdx;
        renderSelectionOnly(false);
        executePrimaryAction();
      });

      row.addEventListener('mousemove', (ev) => {
        if (!state.mouseMoved || isScrollingResults) return;
        if (ev.clientX === lastHoverClientX && ev.clientY === lastHoverClientY) return;
        lastHoverClientX = ev.clientX;
        lastHoverClientY = ev.clientY;
        if (state.selectedIndex !== flatIdx) {
          state.selectedIndex = flatIdx;
          renderSelectionOnly(false, true);
        }
      });

      visibleRowEls[flatIdx] = row;
      list.appendChild(row);
    }
  }

  state.visibleResults = ordered;
  if (state.selectedIndex >= ordered.length) {
    state.selectedIndex = Math.max(0, ordered.length - 1);
  }
  lastSelectedRowEl = null;
  renderSelectionOnly(false, false);
}

let visibleRowEls = [];
let lastSelectedRowEl = null;
let isScrollingResults = false;
let scrollCooldownTimer = null;
let lastHoverClientX = -1;
let lastHoverClientY = -1;
let previewUpdateTimer = null;

if (els.resultsList) {
  const markScrolling = () => {
    isScrollingResults = true;
    if (scrollCooldownTimer) clearTimeout(scrollCooldownTimer);
    scrollCooldownTimer = setTimeout(() => {
      isScrollingResults = false;
      scrollCooldownTimer = null;
    }, 140);
  };
  els.resultsList.addEventListener('scroll', markScrolling, { passive: true });
  els.resultsList.addEventListener('wheel', markScrolling, { passive: true });
}

function renderSelectionOnly(scrollIntoView = true, deferPreview = scrollIntoView) {
  if (lastSelectedRowEl) {
    lastSelectedRowEl.classList.remove('selected');
    lastSelectedRowEl.setAttribute('aria-selected', 'false');
  }
  const nextRow = visibleRowEls[state.selectedIndex] || els.resultsList.querySelector(`.result-item[data-index="${state.selectedIndex}"]`);
  if (nextRow) {
    nextRow.classList.add('selected');
    nextRow.setAttribute('aria-selected', 'true');
    if (scrollIntoView) nextRow.scrollIntoView({ block: 'nearest' });
    lastSelectedRowEl = nextRow;
  } else {
    lastSelectedRowEl = null;
  }
  if (previewUpdateTimer) {
    clearTimeout(previewUpdateTimer);
    previewUpdateTimer = null;
  }
  if (deferPreview && state.preview) {
    previewUpdateTimer = setTimeout(() => {
      previewUpdateTimer = null;
      updateFooterAndPreview();
    }, 55);
  } else {
    updateFooterAndPreview();
  }
}

function getSelectedItem() {
  return state.visibleResults[state.selectedIndex] || null;
}

function renderSeoSnapshotPane(snap) {
  const titleBadge =
    snap.titleLen === 0 ? ['Missing', 'warn'] : snap.titleLen > 60 ? ['Truncated', 'warn'] : snap.titleLen < 30 ? ['Short', 'warn'] : ['Good', 'ok'];
  const descBadge =
    snap.metaDescLen === 0 ? ['Missing', 'warn'] : snap.metaDescLen > 155 ? ['Truncated', 'warn'] : snap.metaDescLen < 120 ? ['Short', 'warn'] : ['Good', 'ok'];
  const cleanUrl = (snap.url || '').split('#')[0].replace(/\/+$/, '');
  const cleanCanon = (snap.canonical || '').split('#')[0].replace(/\/+$/, '');
  const canonMismatch = Boolean(snap.canonical && snap.canonical !== 'None' && cleanCanon !== cleanUrl);

  const summaryText = [
    `URL: ${snap.url}`,
    `Title (${snap.titleLen}c - ${titleBadge[0]}): ${snap.title || 'Missing'}`,
    `Meta Description (${snap.metaDescLen}c - ${descBadge[0]}): ${snap.metaDesc || 'Missing'}`,
    `Canonical: ${snap.canonical}${canonMismatch ? ' [MISMATCH]' : ''}`,
    `Robots: ${snap.robots}`,
    `H1 (${snap.h1Count}): ${snap.firstH1}`,
    `Schema: ${snap.schemaTypes.join(', ')}`,
  ].join('\n');

  els.previewPane.innerHTML = `
    <div class="preview-hero">
      <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">SEO</div>
      <div class="preview-title">Live SEO Snapshot</div>
    </div>
    <div class="preview-status-pills">
      <span class="preview-status-pill ${titleBadge[1]}">Title: ${snap.titleLen}c (${titleBadge[0]})</span>
      <span class="preview-status-pill ${descBadge[1]}">Desc: ${snap.metaDescLen}c (${descBadge[0]})</span>
      ${canonMismatch ? '<span class="preview-status-pill warn">Canonical Mismatch</span>' : ''}
      ${snap.isNoindex ? '<span class="preview-status-pill warn">Noindex</span>' : ''}
    </div>
    <div class="preview-url">${escapeHtml(snap.url)}</div>
    <div class="preview-kv-list">
      <div class="preview-kv"><span>Title (${snap.titleLen}c)</span><span>${escapeHtml(snap.title || 'Missing')}</span></div>
      <div class="preview-kv"><span>Meta Desc (${snap.metaDescLen}c)</span><span>${escapeHtml((snap.metaDesc || 'Missing').slice(0, 120))}</span></div>
      <div class="preview-kv"><span>Canonical</span><span class="${canonMismatch ? 'seo-warn' : ''}">${escapeHtml((snap.canonical || 'None').replace(/^https?:\/\//, '').slice(0, 80))}</span></div>
      <div class="preview-kv"><span>Robots</span><span class="${snap.isNoindex ? 'seo-warn' : ''}">${escapeHtml(snap.robots)}</span></div>
      <div class="preview-kv"><span>H1 Count</span><span class="${snap.h1Count !== 1 ? 'seo-warn' : ''}">${snap.h1Count}</span></div>
      <div class="preview-kv"><span>Schema</span><span>${escapeHtml(snap.schemaTypes.join(', '))}</span></div>
    </div>
    <div class="preview-actions">
      <button class="preview-btn primary" type="button" id="copySeoBtn">Copy Snapshot</button>
      <button class="preview-btn" type="button" id="closeSeoBtn">Back</button>
    </div>
  `;
  document.getElementById('copySeoBtn')?.addEventListener('click', () => copyText(summaryText, 'SEO Snapshot'));
  document.getElementById('closeSeoBtn')?.addEventListener('click', () => {
    state.seoSnapshot = null;
    updateFooterAndPreview();
  });
}

function renderSeoPanelPane(panel) {
  const { kind, data } = panel;
  if (kind === 'headings') {
    const copyTxt = data.items.map((h) => `${'  '.repeat(h.level - 1)}${h.tag}: ${h.text}${h.skipped ? ' [SKIPPED LEVEL]' : ''}`).join('\n');
    els.previewPane.innerHTML = `
      <div class="preview-hero">
        <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">H1</div>
        <div class="preview-title">Heading Outline</div>
      </div>
      <div class="preview-status-pills">
        <span class="preview-status-pill">${data.total} total</span>
        <span class="preview-status-pill ${data.h1Count === 1 ? 'ok' : 'warn'}">${data.h1Count} H1</span>
        <span class="preview-status-pill ${data.skippedCount ? 'warn' : 'ok'}">${data.skippedCount} skipped</span>
      </div>
      <div class="seo-tree-list">
        ${data.items.map((h) => `<div class="seo-tree-row ${h.skipped ? 'warn' : ''}" style="padding-left:${7 + (h.level - 1) * 10}px;"><span class="seo-tree-tag">${h.tag}</span><span>${escapeHtml(h.text)}</span></div>`).join('') || '<div class="empty-state-sub">No headings found.</div>'}
      </div>
      <div class="preview-actions">
        <button class="preview-btn primary" type="button" id="copySeoBtn">Copy Outline</button>
        <button class="preview-btn" type="button" id="closeSeoBtn">Back</button>
      </div>
    `;
    document.getElementById('copySeoBtn')?.addEventListener('click', () => copyText(copyTxt, 'Heading outline'));
  } else if (kind === 'alt') {
    const copyTxt = data.missing.map((m) => `${m.name}\t${m.src}`).join('\n');
    els.previewPane.innerHTML = `
      <div class="preview-hero">
        <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">IMG</div>
        <div class="preview-title">Alt Text Scanner</div>
      </div>
      <div class="preview-status-pills">
        <span class="preview-status-pill">${data.totalImages} images</span>
        <span class="preview-status-pill ${data.missingCount ? 'warn' : 'ok'}">${data.missingCount} missing alt</span>
        ${data.highlighted ? '<span class="preview-status-pill warn">Outlined on Page</span>' : ''}
      </div>
      <div class="seo-tree-list">
        ${data.missing.map((m) => `<div class="seo-tree-row warn"><span class="seo-tree-tag">NO ALT</span><span>${escapeHtml(m.name)} (${m.w}×${m.h})</span></div>`).join('') || '<div class="preview-status-pill ok">Every image on this page has alt text.</div>'}
      </div>
      <div class="preview-actions">
        ${data.missingCount ? '<button class="preview-btn primary" type="button" id="copySeoBtn">Copy List (TSV)</button>' : ''}
        <button class="preview-btn" type="button" id="closeSeoBtn">Back</button>
      </div>
    `;
    document.getElementById('copySeoBtn')?.addEventListener('click', () => copyText(copyTxt, 'Missing alt list'));
  } else if (kind === 'schema') {
    const copyTxt = data.blocks.map((b) => `// Block ${b.index}: ${b.types}\n${b.pretty}`).join('\n\n');
    els.previewPane.innerHTML = `
      <div class="preview-hero">
        <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">LD</div>
        <div class="preview-title">JSON-LD Schema</div>
      </div>
      <div class="preview-status-pills">
        <span class="preview-status-pill ${data.count ? 'ok' : 'warn'}">${data.count} block${data.count === 1 ? '' : 's'} found</span>
      </div>
      ${data.blocks.map((b) => `<div class="preview-section-title">Block ${b.index}: ${escapeHtml(b.types)} ${b.valid ? '' : '(Invalid)'}</div><div class="seo-code-box">${escapeHtml(b.pretty)}</div>`).join('') || '<div class="preview-status-pill warn">No JSON-LD schema found on this page.</div>'}
      <div class="preview-actions">
        ${data.count ? '<button class="preview-btn primary" type="button" id="copySeoBtn">Copy Schema</button>' : ''}
        <button class="preview-btn" type="button" id="closeSeoBtn">Back</button>
      </div>
    `;
    document.getElementById('copySeoBtn')?.addEventListener('click', () => copyText(copyTxt, 'JSON-LD schema'));
  } else if (kind === 'og') {
    const copyTxt = [
      `OG Title: ${data.ogTitle || 'Missing'}`,
      `OG Description: ${data.ogDesc || 'Missing'}`,
      `OG Image: ${data.ogImage || 'Missing'}`,
      `Twitter Card: ${data.twitterCard || 'Missing'}`,
      `Hreflang (${data.hreflangs.length}):`,
      ...data.hreflangs.map((h) => `  ${h.lang}: ${h.href}`),
    ].join('\n');
    els.previewPane.innerHTML = `
      <div class="preview-hero">
        <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">OG</div>
        <div class="preview-title">Open Graph & Hreflang</div>
      </div>
      ${data.ogImage ? `<img src="${escapeHtml(data.ogImage)}" alt="OG Preview" style="width:100%;max-height:140px;object-fit:cover;border-radius:8px;border:1px solid var(--pill-border);" />` : ''}
      <div class="preview-kv-list">
        <div class="preview-kv"><span>og:title</span><span class="${data.ogTitle ? '' : 'seo-warn'}">${escapeHtml(data.ogTitle || 'Missing')}</span></div>
        <div class="preview-kv"><span>og:desc</span><span class="${data.ogDesc ? '' : 'seo-warn'}">${escapeHtml((data.ogDesc || 'Missing').slice(0, 100))}</span></div>
        <div class="preview-kv"><span>twitter:card</span><span>${escapeHtml(data.twitterCard || 'Missing')}</span></div>
        <div class="preview-kv"><span>Hreflang</span><span>${data.hreflangs.length} tags</span></div>
      </div>
      ${data.hreflangs.length ? `<div class="seo-tree-list">${data.hreflangs.map((h) => `<div class="seo-tree-row"><span class="seo-tree-tag">${escapeHtml(h.lang)}</span><span style="word-break:break-all;">${escapeHtml(h.href.replace(/^https?:\/\//, ''))}</span></div>`).join('')}</div>` : ''}
      <div class="preview-actions">
        <button class="preview-btn primary" type="button" id="copySeoBtn">Copy OG/Hreflang</button>
        <button class="preview-btn" type="button" id="closeSeoBtn">Back</button>
      </div>
    `;
    document.getElementById('copySeoBtn')?.addEventListener('click', () => copyText(copyTxt, 'OG & Hreflang'));
  } else if (kind === 'words') {
    const copyTxt = `Words: ${data.wordCount}\nRead Time: ${data.readMins} min\n\nTop Keywords:\n` + data.keywords.map((k) => `${k.word}\t${k.count}\t${k.density}%`).join('\n');
    els.previewPane.innerHTML = `
      <div class="preview-hero">
        <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">TXT</div>
        <div class="preview-title">Word Count & Keywords</div>
      </div>
      <div class="preview-status-pills">
        <span class="preview-status-pill accent">${data.wordCount.toLocaleString()} words</span>
        <span class="preview-status-pill">${data.readMins} min read</span>
      </div>
      <div class="seo-tree-list">
        ${data.keywords.map((k) => `<div class="seo-tree-row" style="justify-content:space-between;"><span><strong>${escapeHtml(k.word)}</strong></span><span class="preview-visit-via">${k.count}× (${k.density}%)</span></div>`).join('') || '<div class="empty-state-sub">No keywords found.</div>'}
      </div>
      <div class="preview-actions">
        <button class="preview-btn primary" type="button" id="copySeoBtn">Copy (TSV)</button>
        <button class="preview-btn" type="button" id="closeSeoBtn">Back</button>
      </div>
    `;
    document.getElementById('copySeoBtn')?.addEventListener('click', () => copyText(copyTxt, 'Word count & keywords'));
  } else if (kind === 'status') {
    const cls = data.status >= 200 && data.status < 300 ? 'ok' : 'warn';
    els.previewPane.innerHTML = `
      <div class="preview-hero">
        <div class="preview-icon-lg" style="background:var(--accent-soft);color:var(--accent-text);border-color:var(--accent-border);">${data.status || '?'}</div>
        <div class="preview-title">HTTP Status Check</div>
      </div>
      <div class="preview-status-pills">
        <span class="preview-status-pill ${cls}">HTTP ${data.status} ${escapeHtml(data.statusText)}</span>
        ${data.redirected ? '<span class="preview-status-pill warn">Redirected</span>' : '<span class="preview-status-pill ok">Direct</span>'}
      </div>
      <div class="preview-kv-list">
        <div class="preview-kv"><span>Requested</span><span>${escapeHtml(data.url.replace(/^https?:\/\//, '').slice(0, 70))}</span></div>
        ${data.redirected ? `<div class="preview-kv"><span>Final URL</span><span class="seo-warn">${escapeHtml(data.finalUrl.replace(/^https?:\/\//, '').slice(0, 70))}</span></div>` : ''}
        ${data.server ? `<div class="preview-kv"><span>Server</span><span>${escapeHtml(data.server)}</span></div>` : ''}
        ${data.contentType ? `<div class="preview-kv"><span>Content-Type</span><span>${escapeHtml(data.contentType.split(';')[0])}</span></div>` : ''}
      </div>
      <div class="preview-actions">
        <button class="preview-btn primary" type="button" id="closeSeoBtn">Back</button>
      </div>
    `;
  }
  document.getElementById('closeSeoBtn')?.addEventListener('click', () => {
    state.seoPanel = null;
    updateFooterAndPreview();
  });
}

const historyDetailsCache = new Map();
let lastPreviewReqKey = '';

function formatDuration(ms) {
  if (!ms || ms < 1000) return '<1s';
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

function formatExactDateTime(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const isYest = d.toDateString() === yest.toDateString();
    const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (isToday) return `Today, ${timeStr}`;
    if (isYest) return `Yesterday, ${timeStr}`;
    const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
    return `${dateStr}, ${timeStr}`;
  } catch {
    return '';
  }
}

function getFileExtensionLabel(name) {
  if (!name) return '';
  const m = String(name).match(/\.([a-zA-Z0-9]{1,8})$/);
  return m ? `.${m[1].toUpperCase()}` : '';
}

function splitUrlParts(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const base = `${u.origin}${u.pathname}`;
    const extra = `${u.search || ''}${u.hash || ''}`;
    return { base, extra, host: u.hostname.replace(/^www\./, '').toLowerCase() };
  } catch {
    return { base: rawUrl || '', extra: '', host: '' };
  }
}

function recordCalcHistory(expr, value) {
  if (!expr || !value || !chrome.storage?.local) return;
  chrome.storage.local.get(['cmdpalCalcHistory']).then((res) => {
    const list = Array.isArray(res.cmdpalCalcHistory) ? res.cmdpalCalcHistory : [];
    const next = [{ expr, value, at: Date.now() }, ...list.filter((x) => x.expr !== expr)].slice(0, 6);
    state.calcHistory = next;
    chrome.storage.local.set({ cmdpalCalcHistory: next }).catch(() => {});
  }).catch(() => {});
}

async function fetchHistoryDetailsForSidebar(item, kvList, visitsWrap, reqKey) {
  if (!item?.url || !/^https?:/.test(item.url) || state.incognito) return;
  let details = historyDetailsCache.get(item.url);
  if (!details) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'CMDPAL_GET_HISTORY_DETAILS', url: item.url });
      if (res?.ok && res.details) {
        details = res.details;
        historyDetailsCache.set(item.url, details);
      }
    } catch {
      details = null;
    }
  }
  if (!details || lastPreviewReqKey !== reqKey) return;

  const extraRows = [];
  if (details.dwell && details.dwell.totalMs >= 1000) {
    extraRows.push([
      details.dwell.live ? 'Time Spent (Live)' : 'Time Spent',
      `${formatDuration(details.dwell.totalMs)} total • ${formatDuration(details.dwell.lastMs)} last`,
    ]);
  }
  if (details.firstVisitTime) {
    extraRows.push(['First Seen', formatExactDateTime(details.firstVisitTime)]);
  }
  if (details.primaryVia) {
    extraRows.push(['Opened Via', details.primaryVia]);
  }

  for (const [k, v] of extraRows) {
    const row = document.createElement('div');
    row.className = 'preview-kv';
    row.innerHTML = `<span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span>`;
    kvList.appendChild(row);
  }

  if (Array.isArray(details.recentVisits) && details.recentVisits.length > 0 && visitsWrap) {
    visitsWrap.innerHTML = `<div class="preview-section-title">Recent Visits</div>`;
    const list = document.createElement('div');
    list.className = 'preview-visits';
    for (const v of details.recentVisits) {
      const r = document.createElement('div');
      r.className = 'preview-visit-row';
      r.innerHTML = `<span>${escapeHtml(formatExactDateTime(v.time))}</span><span class="preview-visit-via">${escapeHtml(v.via)}</span>`;
      list.appendChild(r);
    }
    visitsWrap.appendChild(list);
  }
}

function updateFooterAndPreview() {
  const item = getSelectedItem();
  const count = state.visibleResults.length;
  const modeTag = state.searchMode === 'precise' ? 'Precise' : 'Phrase';
  const perfTag = state.perfMode ? ' • Fast' : '';
  const safeTag = state.safeMode?.active ? ' • Safe Mode' : '';
  const extra = (state.incognito ? ' • Incognito' : RUN_MODE === 'popup' ? ' • Frameless' : RUN_MODE === 'window' ? ' • Window' : '') + safeTag + ' • Built by Revanna';
  els.footerStatus.textContent = `${count} result${count === 1 ? '' : 's'} • ${modeTag}${perfTag}${extra}`;

  if (state.seoSnapshot) {
    renderSeoSnapshotPane(state.seoSnapshot);
  } else if (state.seoPanel) {
    renderSeoPanelPane(state.seoPanel);
  }

  if (!item) {
    els.primaryActionLabel.textContent = 'Open in New Tab';
    els.secondaryActionLabel.textContent = 'Background Tab';
    if (!state.seoSnapshot) {
      els.previewPane.innerHTML = '<div class="empty-state" style="padding:24px 8px;"><div class="empty-state-sub">Select an item to inspect details.</div></div>';
    }
    return;
  }

  if (item.type === 'tab') {
    els.primaryActionLabel.textContent = item.active ? 'Focus Tab' : 'Switch to Tab';
    els.secondaryActionLabel.textContent = 'Close Tab';
  } else if (item.type === 'workspace') {
    els.primaryActionLabel.textContent = 'Open Workspace';
    els.secondaryActionLabel.textContent = 'Replace Window';
  } else if (item.type === 'closed') {
    els.primaryActionLabel.textContent = 'Restore Tab';
    els.secondaryActionLabel.textContent = 'Background Tab';
  } else if (item.type === 'download') {
    els.primaryActionLabel.textContent = 'Open File';
    els.secondaryActionLabel.textContent = 'Show in Folder';
  } else if (item.type === 'command') {
    els.primaryActionLabel.textContent = 'Run Command';
    els.secondaryActionLabel.textContent = 'Run';
  } else if (item.type === 'calc') {
    els.primaryActionLabel.textContent = 'Copy Result';
    els.secondaryActionLabel.textContent = 'Copy Equation';
  } else {
    els.primaryActionLabel.textContent = 'Open in New Tab';
    els.secondaryActionLabel.textContent = 'Background Tab';
  }

  const showGoogleQuick = Boolean(state.query.trim()) && state.scope !== 'google' && item?.type !== 'websearch' && item?.type !== 'suggest';
  if (els.googleQuickBtn) els.googleQuickBtn.style.display = showGoogleQuick ? 'inline-flex' : 'none';
  if (els.googleQuickDivider) els.googleQuickDivider.style.display = showGoogleQuick ? 'inline-block' : 'none';

  if (state.seoSnapshot || state.seoPanel) return;

  const key = getSmartKey(item);
  const usageInfo = state.usage[key];
  const reqKey = `${item.id}|${item.url || ''}`;
  lastPreviewReqKey = reqKey;

  const isWebItem = Boolean(item.url && /^https?:/.test(item.url) && item.type !== 'download');
  const urlParts = isWebItem ? splitUrlParts(item.url) : { base: '', extra: '', host: '' };

  // Find matching bookmark for tabs / history / closed tabs
  const matchingBookmark =
    isWebItem && item.type !== 'bookmark'
      ? state.bookmarks.find((b) => b.url && b.url.split('#')[0] === item.url.split('#')[0])
      : null;

  // Domain rollup across history & open tabs
  let domainHistCount = 0;
  let domainTabCount = 0;
  let dupTabCount = 0;
  if (isWebItem && urlParts.host) {
    for (const h of state.history) {
      if (h.url && h.url.toLowerCase().includes(urlParts.host)) domainHistCount++;
    }
    for (const t of state.tabs) {
      if (t.url && t.url.toLowerCase().includes(urlParts.host)) domainTabCount++;
      if (item.type === 'tab' && t.url && t.url.split('#')[0] === item.url.split('#')[0]) dupTabCount++;
    }
  }

  const kvRows = [];
  const safeType = String(item.type || 'item');
  kvRows.push(['Type', safeType.charAt(0).toUpperCase() + safeType.slice(1)]);

  if (item.type === 'workspace') {
    kvRows.push(['Saved Tabs', `${item.tabs.length} tabs`]);
    if (item.lastVisitTime) kvRows.push(['Updated', formatExactDateTime(item.lastVisitTime)]);
  } else if (item.type === 'download') {
    const ext = getFileExtensionLabel(item.title);
    if (ext) kvRows.push(['File Type', ext]);
    if (item.url && /^https?:/.test(item.url)) {
      kvRows.push(['Source', splitUrlParts(item.url).host || item.url]);
    }
    if (item.fileSize) kvRows.push(['File Size', formatFileSize(item.fileSize)]);
    if (item.lastVisitTime) kvRows.push(['Downloaded', formatExactDateTime(item.lastVisitTime)]);
    const dlStatus =
      item.state === 'in_progress'
        ? 'Downloading'
        : item.state === 'interrupted'
          ? 'Interrupted'
          : item.exists === false
            ? 'Moved / Deleted'
            : 'Available';
    kvRows.push(['Status', dlStatus]);
  } else if (item.type === 'calc') {
    kvRows.push(['Expression', item.subtitle || item.title]);
    kvRows.push(['Result', String(item.copyValue || item.title)]);
  } else {
    if (usageInfo?.count) kvRows.push(['Palette Opens', `${usageInfo.count} time${usageInfo.count === 1 ? '' : 's'}`]);
    if (item.windowNum) {
      const winTabs = state.tabs.filter((t) => t.windowId === item.windowId);
      const posIdx = winTabs.findIndex((t) => t.id === item.id);
      const posStr = posIdx >= 0 ? ` • Tab ${posIdx + 1}/${winTabs.length}` : '';
      kvRows.push(['Window', `Window ${item.windowNum}${posStr}`]);
    }
    if (item.group) kvRows.push(['Tab Group', item.group.name]);
    if (item.folder) kvRows.push(['Folder', item.folder]);
    if (matchingBookmark?.folder) kvRows.push(['Bookmarked In', matchingBookmark.folder]);
    if (item.tags && item.tags.length) kvRows.push(['Tags', item.tags.map((t) => `#${t}`).join(', ')]);
    if (item.visitCount) {
      const typedNote = item.typedCount > 0 ? ` (${item.typedCount} typed)` : '';
      kvRows.push(['Browser Visits', `${item.visitCount}${typedNote}`]);
    }
    if (item.mergedCount > 0) kvRows.push(['Duplicates Merged', `${item.mergedCount} older URLs`]);
    if (isWebItem && (domainHistCount > 1 || domainTabCount > 1)) {
      const parts = [];
      if (domainTabCount > 0) parts.push(`${domainTabCount} open`);
      if (domainHistCount > 0) parts.push(`${domainHistCount} in history`);
      kvRows.push(['Domain', `${urlParts.host} (${parts.join(', ')})`]);
    }
    if (item.lastAccessed) kvRows.push(['Last Active', `${formatExactDateTime(item.lastAccessed)} (${formatRelativeTime(item.lastAccessed)})`]);
    if (item.lastVisitTime && !item.lastAccessed) kvRows.push(['Last Opened', `${formatExactDateTime(item.lastVisitTime)} (${formatRelativeTime(item.lastVisitTime)})`]);
  }

  els.previewPane.innerHTML = '';
  const hero = document.createElement('div');
  hero.className = 'preview-hero';
  hero.appendChild(buildIconElement(item, true));
  const titleEl = document.createElement('div');
  titleEl.className = 'preview-title';
  titleEl.textContent = item.title;
  hero.appendChild(titleEl);
  els.previewPane.appendChild(hero);

  // Status pills row for tabs, bookmarks, downloads
  const statusPills = [];
  if (item.type === 'tab') {
    if (item.pinned) statusPills.push(['Pinned', 'accent']);
    if (item.sleeping) statusPills.push(['Sleeping (RAM Saved)', 'ok']);
    if (item.audible && !item.muted) statusPills.push(['Playing Audio', 'accent']);
    if (item.muted) statusPills.push(['Muted', '']);
    if (dupTabCount > 1) statusPills.push([`${dupTabCount}× Open`, 'warn']);
  }
  if (matchingBookmark) statusPills.push(['Bookmarked', 'ok']);
  if (item.type === 'download') {
    if (item.exists === false) statusPills.push(['File Missing', 'warn']);
    else if (item.state === 'complete') statusPills.push(['Ready to Open', 'ok']);
    else if (item.state === 'interrupted') statusPills.push(['Interrupted', 'warn']);
  }
  if (statusPills.length > 0) {
    const pillRow = document.createElement('div');
    pillRow.className = 'preview-status-pills';
    pillRow.innerHTML = statusPills
      .map(([lbl, cls]) => `<span class="preview-status-pill ${cls}">${escapeHtml(lbl)}</span>`)
      .join('');
    els.previewPane.appendChild(pillRow);
  }

  // Workspace saved tabs visual list with real favicons
  if (item.type === 'workspace') {
    const wsTitle = document.createElement('div');
    wsTitle.className = 'preview-section-title';
    wsTitle.textContent = `Saved Tabs (${item.tabs.length})`;
    els.previewPane.appendChild(wsTitle);
    const wsList = document.createElement('div');
    wsList.className = 'preview-ws-list';
    for (const t of item.tabs) {
      const row = document.createElement('div');
      row.className = 'preview-ws-row';
      const iconUrl = getFaviconUrl({ url: t.url }, 32);
      if (iconUrl) {
        const img = document.createElement('img');
        img.src = iconUrl;
        img.alt = '';
        img.addEventListener('error', () => img.remove());
        row.appendChild(img);
      }
      const span = document.createElement('span');
      span.textContent = t.title || t.url;
      row.appendChild(span);
      wsList.appendChild(row);
    }
    els.previewPane.appendChild(wsList);
  } else {
    const urlBox = document.createElement('div');
    urlBox.className = 'preview-url';
    urlBox.textContent =
      item.type === 'download'
        ? item.subtitle
        : isWebItem
          ? urlParts.base
          : item.url || item.subtitle || 'Built-in browser command';
    els.previewPane.appendChild(urlBox);

    if (isWebItem && urlParts.extra) {
      const paramTitle = document.createElement('div');
      paramTitle.className = 'preview-section-title';
      paramTitle.textContent = 'Query / Hash Params';
      els.previewPane.appendChild(paramTitle);
      const paramBox = document.createElement('div');
      paramBox.className = 'preview-params';
      paramBox.textContent = urlParts.extra;
      els.previewPane.appendChild(paramBox);
    }
  }

  const kvList = document.createElement('div');
  kvList.className = 'preview-kv-list';
  kvList.innerHTML = kvRows
    .map(([k, v]) => `<div class="preview-kv"><span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span></div>`)
    .join('');
  els.previewPane.appendChild(kvList);

  // Lazy recent visits timeline slot (for web items)
  const visitsWrap = document.createElement('div');
  els.previewPane.appendChild(visitsWrap);

  // Calculator GST presets + recent calculations
  if (item.type === 'calc' && !isNaN(Number(item.copyValue))) {
    const numVal = Number(item.copyValue);
    const gstPlus = +(numVal * 1.18).toFixed(2);
    const gstMinus = +(numVal / 1.18).toFixed(2);
    const calcGrid = document.createElement('div');
    calcGrid.className = 'preview-actions';
    calcGrid.innerHTML = `
      <button class="preview-btn" type="button" data-cgst="${gstPlus}">+18% GST: ${gstPlus}</button>
      <button class="preview-btn" type="button" data-cgst="${gstMinus}">-18% GST: ${gstMinus}</button>
    `;
    calcGrid.querySelectorAll('[data-cgst]').forEach((b) => {
      b.addEventListener('click', () => copyText(b.dataset.cgst, 'GST result'));
    });
    els.previewPane.appendChild(calcGrid);

    if (Array.isArray(state.calcHistory) && state.calcHistory.length > 0) {
      const hTitle = document.createElement('div');
      hTitle.className = 'preview-section-title';
      hTitle.textContent = 'Recent Calculations';
      els.previewPane.appendChild(hTitle);
      const hList = document.createElement('div');
      hList.className = 'preview-visits';
      for (const ch of state.calcHistory.slice(0, 5)) {
        const row = document.createElement('div');
        row.className = 'preview-calc-row';
        row.innerHTML = `<span>${escapeHtml(ch.expr)}</span><strong>${escapeHtml(String(ch.value))}</strong>`;
        row.addEventListener('click', () => copyText(String(ch.value), 'Result'));
        hList.appendChild(row);
      }
      els.previewPane.appendChild(hList);
    }
  }

  const actGrid = document.createElement('div');
  actGrid.className = 'preview-actions';
  actGrid.innerHTML = `
    <button class="preview-btn primary" type="button" data-pact="primary">${escapeHtml(els.primaryActionLabel.textContent)}</button>
    ${item.type === 'workspace' ? '<button class="preview-btn" type="button" data-pact="ws-replace">Replace Win</button>' : ''}
    ${item.type === 'workspace' ? '<button class="preview-btn" type="button" data-pact="ws-update">Update Tabs</button>' : ''}
    ${item.type === 'workspace' ? '<button class="preview-btn" type="button" data-pact="ws-del" style="color:var(--danger)">Delete</button>' : ''}
    ${item.type === 'snippet' ? '<button class="preview-btn" type="button" data-pact="sc-del" style="color:var(--danger)">Delete</button>' : ''}
    ${item.type === 'download' ? '<button class="preview-btn" type="button" data-pact="show-dl">Show Folder</button>' : ''}
    ${isWebItem && !matchingBookmark && item.type !== 'bookmark' ? '<button class="preview-btn" type="button" data-pact="bm-save">★ Bookmark</button>' : ''}
    ${item.url ? '<button class="preview-btn" type="button" data-pact="copy-url">Copy URL</button>' : ''}
    ${item.url && item.type !== 'download' ? '<button class="preview-btn" type="button" data-pact="copy-md">Copy MD</button>' : ''}
    ${isWebItem ? '<button class="preview-btn" type="button" data-pact="seo-psi">PageSpeed</button>' : ''}
    ${isWebItem ? '<button class="preview-btn" type="button" data-pact="seo-rich">Rich Results</button>' : ''}
    ${isWebItem ? '<button class="preview-btn" type="button" data-pact="seo-site">site:</button>' : ''}
    ${item.type !== 'suggest' && item.type !== 'websearch' && item.type !== 'calc' ? `<button class="preview-btn" type="button" data-pact="pin-fav">${state.pinnedKeys[key] ? 'Unpin Top' : '★ Pin Top'}</button>` : ''}
    ${item.type === 'tab' ? '<button class="preview-btn" type="button" data-pact="close" style="color:var(--danger)">Close Tab</button>' : ''}
  `;
  actGrid.querySelectorAll('[data-pact]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.pact;
      if (a === 'primary') executePrimaryAction();
      else if (a === 'ws-replace') sendBgAction('workspace-open', item, { replaceWindow: true });
      else if (a === 'ws-update') sendBgAction('workspace-save', item, { name: item.name });
      else if (a === 'ws-del') sendBgAction('workspace-delete', item);
      else if (a === 'sc-edit') openShortcutSaveBar(item);
      else if (a === 'sc-del') deleteCustomShortcut(item);
      else if (a === 'show-dl') sendBgAction('show-download', item);
      else if (a === 'bm-save') sendBgAction('bookmark-url', item);
      else if (a === 'copy-url') copyText(item.url, 'URL');
      else if (a === 'copy-md') copyText(`[${item.title}](${item.url})`, 'Markdown link');
      else if (a === 'seo-psi') sendBgAction('open-url', { url: `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(item.url)}` }, { openInNewTab: true });
      else if (a === 'seo-rich') sendBgAction('open-url', { url: `https://search.google.com/test/rich-results?url=${encodeURIComponent(item.url)}` }, { openInNewTab: true });
      else if (a === 'seo-site') sendBgAction('open-url', { url: `https://www.google.com/search?q=${encodeURIComponent('site:' + item.url)}` }, { openInNewTab: true });
      else if (a === 'pin-fav') togglePinFavorite(item);
      else if (a === 'close') sendBgAction('close-tab', item);
    });
  });
  els.previewPane.appendChild(actGrid);

  // Lazy-load visit timeline & dwell time for web items (never blocks palette open!)
  if (isWebItem && !state.incognito && (item.type === 'history' || item.type === 'tab' || item.type === 'bookmark' || item.type === 'closed')) {
    fetchHistoryDetailsForSidebar(item, kvList, visitsWrap, reqKey);
  }

  if (state.flyoutOpen) renderFlyout();
}

function renderFlyout() {
  const item = getSelectedItem();
  if (!item) { closeFlyout(); return; }
  const key = getSmartKey(item);
  const actions = [{ label: els.primaryActionLabel.textContent, kbd: '↵', run: () => executePrimaryAction() }];

  if (item.type === 'workspace') {
    actions.push({ label: 'Switch Current Window to Workspace', kbd: 'Ctrl+↵', run: () => sendBgAction('workspace-open', item, { replaceWindow: true }) });
    actions.push({ label: 'Update with Current Window Tabs', kbd: '↻', run: () => sendBgAction('workspace-save', item, { name: item.name }) });
    actions.push({ sep: true });
    actions.push({ label: 'Delete Workspace', kbd: 'Del', danger: true, run: () => sendBgAction('workspace-delete', item) });
  } else if (item.type === 'download') {
    actions.push({ label: 'Show in Folder', kbd: 'Ctrl+↵', run: () => sendBgAction('show-download', item) });
  }

  if (item.url) {
    if (item.type !== 'download') {
      actions.push({
        label: 'Open in Background Tab',
        kbd: 'Ctrl+↵',
        run: () => {
          recordSelection(item);
          sendBgAction('open-url', item, { openInNewTab: true, background: true });
        },
      });
    }
    actions.push({ label: 'Copy URL', kbd: 'Ctrl+C', run: () => copyText(item.url, 'URL') });
    const itemHost = getItemHostname(item);
    if (itemHost) {
      const isBlocked = isDomainListed(itemHost, state.safeMode?.customBlock);
      const isAllowed = isDomainListed(itemHost, state.safeMode?.customAllow);
      if (!isBlocked) {
        actions.push({ label: `Hide ${itemHost} in Safe Mode`, kbd: 'Shield', run: () => sendBgAction('cmd-safe-hide-domain', item, { domain: itemHost }) });
      }
      if (isBlocked || !isAllowed) {
        actions.push({ label: `Allow ${itemHost} in Safe Mode`, kbd: 'Shield', run: () => sendBgAction('cmd-safe-allow-domain', item, { domain: itemHost }) });
      }
    }
    if (item.type !== 'download') {
      actions.push({ label: 'Copy as Markdown', kbd: 'Ctrl+Shift+M', run: () => copyText(`[${item.title}](${item.url})`, 'Markdown link') });
    }
  }

  if (item.type !== 'calc' && item.type !== 'websearch' && item.type !== 'suggest') {
    actions.push({ sep: true });
    actions.push({
      label: state.pinnedKeys[key] ? 'Unpin from Top' : 'Pin to Top (Favorite)',
      kbd: 'Alt+S',
      run: () => togglePinFavorite(item),
    });
    if (state.usage[key]) {
      actions.push({ label: 'Forget Ranking Score', kbd: '↺', run: () => forgetItemRanking(item) });
    }
  }

  if (item.type === 'tab') {
    actions.push({ sep: true });
    actions.push({ label: item.pinned ? 'Unpin Browser Tab' : 'Pin Browser Tab', kbd: 'Alt+P', run: () => sendBgAction('toggle-pin', item) });
    actions.push({ label: item.muted ? 'Unmute Tab' : 'Mute Tab', kbd: 'Alt+M', run: () => sendBgAction('toggle-mute', item) });
    actions.push({ label: 'Close Tab', kbd: 'Shift+Del', danger: true, run: () => sendBgAction('close-tab', item) });
  } else if (item.type === 'bookmark') {
    actions.push({ sep: true });
    actions.push({ label: 'Edit Bookmark & Tags', kbd: 'F2', run: () => sendBgAction('edit-bookmark', item) });
  } else if (item.type === 'history') {
    actions.push({ sep: true });
    actions.push({ label: 'Remove from History', kbd: 'Shift+Del', danger: true, run: () => sendBgAction('delete-history', item) });
  } else if (item.type === 'snippet') {
    actions.push({ sep: true });
    actions.push({ label: 'Edit Custom Shortcut', kbd: 'F2', run: () => openShortcutSaveBar(item) });
    actions.push({ label: 'Delete Custom Shortcut', kbd: 'Shift+Del', danger: true, run: () => deleteCustomShortcut(item) });
  }

  els.actionsFlyout.innerHTML = '';
  let btnIdx = 0;
  actions.forEach((a) => {
    if (a.sep) {
      const sep = document.createElement('div');
      sep.className = 'flyout-sep';
      els.actionsFlyout.appendChild(sep);
      return;
    }
    const myIdx = btnIdx++;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `flyout-item${a.danger ? ' danger' : ''}${myIdx === state.flyoutIndex ? ' active' : ''}`;
    btn.dataset.flyoutIdx = String(myIdx);
    btn.setAttribute('role', 'menuitem');
    btn.innerHTML = `<span>${escapeHtml(a.label)}</span><kbd>${escapeHtml(a.kbd)}</kbd>`;
    btn.addEventListener('mouseenter', () => {
      state.flyoutIndex = myIdx;
      updateFlyoutHighlight();
    });
    btn.addEventListener('click', () => { closeFlyout(); a.run(); });
    els.actionsFlyout.appendChild(btn);
  });
}

function updateFlyoutHighlight() {
  els.actionsFlyout.querySelectorAll('.flyout-item').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.flyoutIdx) === state.flyoutIndex);
  });
}

function toggleFlyout() {
  state.flyoutOpen = !state.flyoutOpen;
  state.flyoutIndex = 0;
  els.actionsFlyout.classList.toggle('open', state.flyoutOpen);
  els.moreActionsBtn.classList.toggle('open', state.flyoutOpen);
  els.moreActionsBtn.setAttribute('aria-expanded', String(state.flyoutOpen));
  if (state.flyoutOpen) renderFlyout();
}

function closeFlyout() {
  state.flyoutOpen = false;
  els.actionsFlyout.classList.remove('open');
  els.moreActionsBtn.classList.remove('open');
  els.moreActionsBtn.setAttribute('aria-expanded', 'false');
}

function closePalette(reason = 'default') {
  if (RUN_MODE === 'overlay') {
    try {
      window.parent.postMessage({ type: 'CMDPAL_CLOSE_REQUEST', reason }, '*');
    } catch {
      // fallback to background message below
    }
  }
  try {
    chrome.runtime?.sendMessage?.({ type: 'CMDPAL_CLOSE_OVERLAY', mode: RUN_MODE, reason })?.catch?.(() => {});
  } catch {
    // ignore invalidated extension context so window.close() still runs
  }
  if (RUN_MODE === 'window' || RUN_MODE === 'popup') {
    try { window.close(); } catch {}
  }
}

function openWorkspaceSaveBar() {
  els.workspaceSaveBar.classList.add('open');
  els.workspaceNameInput.value = '';
  els.workspaceNameInput.focus();
}

function closeWorkspaceSaveBar() {
  els.workspaceSaveBar.classList.remove('open');
  els.paletteInput.focus();
}

async function confirmSaveWorkspace() {
  const name = els.workspaceNameInput.value.trim();
  if (!name) {
    showToast('Enter a workspace name first');
    els.workspaceNameInput.focus();
    return;
  }
  closeWorkspaceSaveBar();
  await sendBgAction('workspace-save', null, { name });
  const saved = await chrome.storage.local.get(['cmdpalWorkspaces']);
  state.workspaces = Array.isArray(saved.cmdpalWorkspaces) ? saved.cmdpalWorkspaces : [];
  renderResults();
}

const DRAFT_CLEARING_ACTIONS = new Set([
  'switch-tab',
  'restore-closed',
  'workspace-open',
  'open-download',
  'cmd-start-timer',
  'cmd-hard-reload',
  'cmd-focus-mode',
  'cmd-move-new-window',
  'cmd-reopen-closed',
  'cmd-open-manager',
  'cmd-open-options',
  'cmd-open-incognito',
  'cmd-open-wp-admin',
  'cmd-open-wayback',
  'cmd-open-gsc',
  'cmd-seo-pagespeed',
  'cmd-seo-rich-results',
  'cmd-seo-site-index',
  'cmd-seo-robots',
  'cmd-seo-sitemap',
]);

async function sendBgAction(action, item, extra = {}) {
  const willClose = DRAFT_CLEARING_ACTIONS.has(action) || (action === 'open-url' && !extra.background);
  if (willClose) {
    // Clear draft synchronously BEFORE tab switch can tear down the overlay iframe or close the popup!
    clearDraftState();
  }
  const res = await chrome.runtime.sendMessage({
    type: 'CMDPAL_RUN_ACTION',
    action,
    item,
    clearDraft: willClose,
    sourceWindowId: SOURCE_WINDOW_ID,
    sourceTabId: SOURCE_TAB_ID,
    ...extra,
  });

  if (res?.copyValue) {
    copyText(res.copyValue, res.copyLabel || 'text');
    return;
  }

  if (res?.seoSnapshot) {
    state.seoSnapshot = res.seoSnapshot;
    state.seoPanel = null;
    if (!state.preview) setPreview(true, false);
    renderSeoSnapshotPane(res.seoSnapshot);
  }
  if (res?.seoPanel) {
    state.seoPanel = res.seoPanel;
    state.seoSnapshot = null;
    if (!state.preview) setPreview(true, false);
    renderSeoPanelPane(res.seoPanel);
  }

  if (res?.safeMode) {
    state.safeMode = res.safeMode;
    updateSafeModeUi();
    scheduleGoogleSuggestions();
    renderResults();
  }
  if (res?.message) showToast(res.message);

  if (action === 'workspace-save' || action === 'workspace-delete') {
    const saved = await chrome.storage.local.get(['cmdpalWorkspaces']);
    state.workspaces = Array.isArray(saved.cmdpalWorkspaces) ? saved.cmdpalWorkspaces : [];
  }

  if (res?.close) {
    clearDraftState();
    closePalette();
  }
  else await refreshData();
}

function executePrimaryAction() {
  const item = getSelectedItem();
  if (!item) return;
  closeFlyout();
  state.seoSnapshot = null;
  recordSelection(item);

  if (item.type === 'tab') {
    sendBgAction('switch-tab', item);
  } else if (item.type === 'snippet') {
    if (item.isUrl && item.url) {
      sendBgAction('open-url', item, { openInNewTab: true, background: false });
    } else {
      copyText(item.snippetText || item.subtitle, 'Snippet');
    }
  } else if (item.type === 'workspace') {
    sendBgAction('workspace-open', item, { replaceWindow: false });
  } else if (item.type === 'closed') {
    sendBgAction('restore-closed', item);
  } else if (item.type === 'download') {
    sendBgAction('open-download', item);
  } else if (item.type === 'calc') {
    copyText(item.value, `result (${item.value})`);
  } else if (item.type === 'command') {
    if (item.actionKey === 'local-workspace-save') {
      openWorkspaceSaveBar();
    } else if (item.actionKey === 'local-shortcut-add') {
      openShortcutSaveBar();
    } else if (item.actionKey === 'local-shortcut-manage') {
      state.query = '';
      els.paletteInput.value = '';
      els.clearInputBtn.classList.remove('visible');
      setScope('snippets');
    } else if (item.actionKey === 'local-toggle-perf') {
      applyPerfMode(!state.perfMode, true);
      showToast(`Performance Mode (Reduced Blur) ${state.perfMode ? 'enabled' : 'disabled'}`);
      updateFooterAndPreview();
    } else if (item.actionKey === 'local-show-shortcuts') {
      els.paletteInput.value = '';
      state.query = '';
      setScope('shortcuts');
    } else if (item.actionKey === 'local-jump-scope' && item.targetScope) {
      els.paletteInput.value = '';
      state.query = '';
      setScope(item.targetScope);
    } else if (item.actionKey === 'local-open-ext-shortcuts') {
      sendBgAction('open-url', { url: 'chrome://extensions/shortcuts' }, { openInNewTab: true, background: false });
    } else if (item.actionKey === 'local-noop') {
      showToast(item.title.split('—')[0].trim());
    } else if (item.actionKey === 'local-toggle-preview') {
      setPreview(!state.preview, true);
    } else if (item.actionKey === 'local-toggle-google-suggest') {
      state.googleSuggestEnabled = !state.googleSuggestEnabled;
      chrome.storage?.local?.set({ cmdpalGoogleSuggest: state.googleSuggestEnabled }).catch(() => {});
      if (!state.googleSuggestEnabled) state.googleSuggestions = [];
      showToast(`Live Google Suggestions ${state.googleSuggestEnabled ? 'enabled' : 'disabled'}`);
      renderResults();
    } else if (item.actionKey === 'local-theme-auto') {
      applyTheme('auto', true);
      showToast('Theme set to Auto (matches device)');
    } else if (item.actionKey === 'local-theme-dark') {
      applyTheme('dark', true);
      showToast('Theme set to Mica Dark');
    } else if (item.actionKey === 'local-theme-light') {
      applyTheme('light', true);
      showToast('Theme set to Mica Light');
    } else if (item.actionKey === 'local-google-new' && item.url) {
      sendBgAction('open-url', item, { openInNewTab: true, background: false });
    } else if (item.actionKey === 'local-open-new' && item.url) {
      sendBgAction('open-url', item, { openInNewTab: true, background: false });
    } else if (item.actionKey === 'local-cycle-google-account') {
      state.googleAccountIndex = ((Number(state.googleAccountIndex) || 0) + 1) % 5;
      chrome.storage?.local?.set({ cmdpalGoogleAccountIndex: state.googleAccountIndex }).catch(() => {});
      showToast(`Default Google Account set to u/${state.googleAccountIndex}`);
      renderResults();
    } else if (item.actionKey === 'local-copy-title-url') {
      const activeTab = (state.tabs || []).find((t) => t.active && t.isCurrentWindow) || (state.tabs || []).find((t) => t.active);
      if (activeTab?.url) {
        const cleanUrl = activeTab.url.replace(/([?&])(utm_[^&]+|fbclid=[^&]+|gclid=[^&]+)&?/gi, '$1').replace(/[?&]$/, '');
        copyText(`${activeTab.title || cleanUrl} — ${cleanUrl}`, 'Title + URL');
      } else {
        showToast('No active webpage to copy');
      }
    } else if (item.actionKey === 'local-copy-all-tabs-clean') {
      const webTabs = (state.tabs || []).filter((t) => t.isCurrentWindow !== false && /^https?:\/\//i.test(t.url || ''));
      if (webTabs.length > 0) {
        const lines = webTabs.map((t) => `- ${t.title || t.url} — ${t.url}`).join('\n');
        copyText(lines, `${webTabs.length} tab links`);
      } else {
        showToast('No open webpage tabs to copy');
      }
    } else if (item.actionKey === 'local-timer-hint') {
      els.paletteInput.value = 'timer 25m ';
      state.query = 'timer 25m ';
      els.clearInputBtn.classList.add('visible');
      renderResults();
      els.paletteInput.focus();
    } else if (item.actionKey === 'local-tz-hint') {
      els.paletteInput.value = '3pm est to ist';
      state.query = '3pm est to ist';
      els.clearInputBtn.classList.add('visible');
      renderResults();
      els.paletteInput.focus();
    } else if (item.actionKey === 'cmd-start-timer') {
      sendBgAction('cmd-start-timer', item, {
        minutes: item.timerMinutes,
        durationText: item.timerDurationText,
        label: item.timerLabel,
      });
    } else if (item.actionKey === 'local-reset-ranking') {
      resetAllRanking();
    } else {
      sendBgAction(item.actionKey, item, item.durationMinutes ? { durationMinutes: item.durationMinutes } : {});
    }
  } else {
    sendBgAction('open-url', item, { openInNewTab: true, background: false });
  }
}

function executeSecondaryAction() {
  const item = getSelectedItem();
  if (!item) return;
  closeFlyout();

  if (item.type === 'tab') {
    sendBgAction('close-tab', item);
  } else if (item.type === 'snippet') {
    if (item.isUrl && item.url) {
      recordSelection(item);
      sendBgAction('open-url', item, { openInNewTab: true, background: true });
    } else {
      copyText(item.snippetText || item.subtitle, 'Snippet');
    }
  } else if (item.type === 'workspace') {
    sendBgAction('workspace-open', item, { replaceWindow: true });
  } else if (item.type === 'download') {
    sendBgAction('show-download', item);
  } else if (item.type === 'calc') {
    copyText(item.title, 'equation');
  } else if (item.type === 'command') {
    executePrimaryAction();
  } else {
    recordSelection(item);
    sendBgAction('open-url', item, { openInNewTab: true, background: true });
  }
}

function setScope(newScope, skipPersist = false) {
  if (!skipPersist) clearScopeOnFirstReplace = false;
  state.scope = newScope;
  state.googleSuggestions = [];
  const meta = SCOPE_META[newScope] || SCOPE_META.all;
  els.paletteInput.placeholder = meta.placeholder;
  if (newScope === 'all') {
    els.activeScopeChip.classList.remove('visible');
  } else {
    els.activeScopeLabel.textContent = meta.label;
    els.activeScopeChip.classList.add('visible');
  }
  els.scopeStrip.querySelectorAll('.scope-pill-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.scope === newScope);
  });
  state.selectedIndex = 0;
  if (!skipPersist) persistDraftState();
  renderResults();
  scheduleGoogleSuggestions();
  els.paletteInput.focus();
}

function setPreview(enabled, persist = false) {
  const next = Boolean(enabled);
  const changed = next !== state.preview;
  state.preview = next;
  els.cmdPalette.classList.toggle('with-preview', state.preview);
  document.body.classList.toggle('has-preview', state.preview);
  els.previewToggleBtn.classList.toggle('active', state.preview);
  if (changed && persist && state.preview) {
    els.cmdPalette.classList.add('preview-animating');
    setTimeout(() => els.cmdPalette.classList.remove('preview-animating'), 160);
  }
  if (changed || persist) {
    chrome.runtime.sendMessage({ type: 'CMDPAL_RESIZE_OVERLAY', mode: RUN_MODE, preview: state.preview }).catch(() => {});
  }
  if (persist && chrome.storage?.local) {
    chrome.storage.local.set({ cmdpalPreview: state.preview }).catch(() => {});
  }
}

function setSearchMode(mode, persist = false) {
  state.searchMode = mode === 'precise' ? 'precise' : 'phrase';
  els.searchModeLabel.textContent = state.searchMode === 'precise' ? 'Precise' : 'Phrase';
  els.searchModeBtn.classList.toggle('active', state.searchMode === 'phrase');
  els.searchModeBtn.title =
    state.searchMode === 'phrase'
      ? 'Search Mode: Phrase (all words, any order). Click or press Ctrl+F for Precise exact-phrase mode'
      : 'Search Mode: Precise (exact contiguous phrase). Click or press Ctrl+F for Phrase mode';
  if (persist && chrome.storage?.local) {
    chrome.storage.local.set({ cmdpalSearchMode: state.searchMode }).catch(() => {});
  }
}

function scheduleFullHistoryHydration() {
  if (state.incognito) return;
  if (fullHistoryTimer) clearTimeout(fullHistoryTimer);
  const reqId = ++fullHistoryReqId;
  fullHistoryTimer = setTimeout(async () => {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'CMDPAL_GET_FULL_HISTORY' });
      if (reqId !== fullHistoryReqId || !res?.ok || !Array.isArray(res.history)) return;
      const prevSelectedId = state.visibleResults?.[state.selectedIndex]?.id || null;
      state.history = res.history;
      renderResults();
      if (prevSelectedId && state.visibleResults?.length) {
        const nextIdx = state.visibleResults.findIndex((it) => it.id === prevSelectedId);
        if (nextIdx >= 0 && nextIdx !== state.selectedIndex) {
          state.selectedIndex = nextIdx;
          renderSelectionOnly(false);
        }
      }
    } catch {
      // ignore background hydration failure
    }
  }, 25);
}

async function refreshData({ silent = false, preFetched = null } = {}) {
  if (!silent) els.progressTrack.classList.add('active');
  let shouldHydrateFullHistory = false;
  try {
    const res =
      preFetched ||
      (await chrome.runtime.sendMessage({
        type: 'CMDPAL_GET_DATA',
        stage: 'fast',
        mode: RUN_MODE,
        incognito: IS_INCOGNITO,
        sourceWindowId: SOURCE_WINDOW_ID,
        sourceTabId: SOURCE_TAB_ID,
      }));
    if (res?.ok && res.data) {
      state.tabs = res.data.tabs || [];
      state.bookmarks = res.data.bookmarks || [];
      state.history = res.data.history || [];
      state.closedTabs = res.data.closedTabs || [];
      state.downloads = res.data.downloads || [];
      state.incognito = Boolean(res.data.incognito);
      if (res.data.safeMode) state.safeMode = res.data.safeMode;
      updateSafeModeUi();
      shouldHydrateFullHistory = Boolean(res.data.hasMoreHistory);
    }
  } catch (err) {
    if (!silent) showToast(`Data sync error: ${err.message || err}`);
  } finally {
    state.loading = false;
    els.progressTrack.classList.remove('active');
    updateScenarioBanner();
    renderResults();
    if (shouldHydrateFullHistory) scheduleFullHistoryHydration();
  }
}

function updateScenarioBanner() {
  els.scenarioBanner.classList.remove('visible', 'incognito');
  if (state.incognito) {
    els.scenarioBanner.classList.add('visible', 'incognito');
    els.scenarioBannerText.textContent = 'Incognito isolation active — history, downloads & Google suggestions are paused.';
    els.scenarioBannerTag.textContent = 'PRIVATE';
  }
}

window.addEventListener('mousemove', () => { state.mouseMoved = true; }, { once: true });

els.workspaceNameInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    e.preventDefault();
    confirmSaveWorkspace();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeWorkspaceSaveBar();
  }
});
els.workspaceSaveConfirm.addEventListener('click', confirmSaveWorkspace);
els.workspaceSaveCancel.addEventListener('click', closeWorkspaceSaveBar);

els.paletteInput.addEventListener('input', (e) => {
  const val = e.target.value;
  if (clearScopeOnFirstReplace) {
    clearScopeOnFirstReplace = false;
    if (state.scope !== 'all') setScope('all', true);
  }
  if (state.scope === 'all') {
    const prefixMap = [
      ['t ', 'tabs'],
      ['w ', 'workspaces'],
      ['s ', 'snippets'],
      ['b ', 'bookmarks'],
      ['h ', 'history'],
      ['d ', 'downloads'],
      ['g ', 'google'],
      ['yt ', 'youtube'],
      ['gh ', 'github'],
      ['maps ', 'maps'],
      ['amzn ', 'amazon'],
      ['> ', 'commands'],
      ['>', 'commands'],
      ['/ ', 'commands'],
      ['/', 'commands'],
      ['#', 'tags'],
      ['= ', 'calc'],
      ['=', 'calc'],
      ['? ', 'shortcuts'],
      ['?', 'shortcuts'],
    ];
    for (const [prefix, targetScope] of prefixMap) {
      if (val.toLowerCase() === prefix) {
        e.target.value = '';
        state.query = '';
        setScope(targetScope);
        return;
      }
    }
  }
  const prevQuery = state.query || '';
  userTypedSinceOpen = true;
  inputAutoSelected = false;
  state.query = val;
  els.clearInputBtn.classList.toggle('visible', val.length > 0);
  state.selectedIndex = 0;
  // Clear stale Google suggestions BEFORE rendering when query shrinks (Backspace) or drops below 2 chars
  if (state.googleSuggestions.length > 0 && (val.trim().length < 2 || val.length < prevQuery.length)) {
    state.googleSuggestions = [];
  }
  persistDraftState(false);
  scheduleGoogleSuggestions(true);
  if (!inputRenderRaf) {
    inputRenderRaf = requestAnimationFrame(() => {
      inputRenderRaf = 0;
      renderResults();
    });
  }
});

window.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229 || e.which === 229) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === ',' || e.code === 'Comma')) {
    e.preventDefault();
    e.stopPropagation();
    persistDraftState();
    closePalette('shortcut');
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    if (els.workspaceSaveBar?.classList.contains('open')) {
      closeWorkspaceSaveBar();
    } else if (els.shortcutSaveBar?.classList.contains('open')) {
      closeShortcutSaveBar();
    } else if (state.flyoutOpen) {
      closeFlyout();
    } else if (state.seoSnapshot || state.seoPanel) {
      state.seoSnapshot = null;
      state.seoPanel = null;
      updateFooterAndPreview();
    } else {
      persistDraftState();
      closePalette('escape');
    }
  }
}, true);

document.getElementById('closePaletteBtn')?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  persistDraftState();
  closePalette('button');
});

window.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229 || e.which === 229) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
    clearScopeOnFirstReplace = false;
    inputAutoSelected = false;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && document.activeElement === els.paletteInput) {
    inputAutoSelected = false;
  }
  if (els.workspaceSaveBar.classList.contains('open') || els.shortcutSaveBar.classList.contains('open')) return;

  if ((e.ctrlKey || e.metaKey) && (e.key === ',' || e.code === 'Comma')) {
    e.preventDefault();
    persistDraftState();
    closePalette('shortcut');
    return;
  }

  if (e.key === 'Escape') {
    e.preventDefault();
    if (state.flyoutOpen) closeFlyout();
    else if (state.seoSnapshot || state.seoPanel) {
      state.seoSnapshot = null;
      state.seoPanel = null;
      updateFooterAndPreview();
    } else {
      persistDraftState();
      closePalette();
    }
    return;
  }

  if (e.key === 'Backspace' && els.paletteInput.value === '' && state.scope !== 'all') {
    e.preventDefault();
    setScope('all');
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    toggleFlyout();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    setPreview(!state.preview, true);
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    setSearchMode(state.searchMode === 'phrase' ? 'precise' : 'phrase', true);
    renderResults();
    return;
  }

  // Ctrl+C: Copy highlighted item's URL (or result/snippet) when no text is manually selected in the search box
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
    const hasManualInputSel =
      document.activeElement === els.paletteInput &&
      els.paletteInput.selectionStart !== els.paletteInput.selectionEnd &&
      !inputAutoSelected;
    if (!hasManualInputSel || state.flyoutOpen) {
      const item = getSelectedItem();
      if (item?.url) {
        e.preventDefault();
        closeFlyout();
        copyText(item.url, 'URL');
        return;
      } else if (item?.type === 'calc' && item.value) {
        e.preventDefault();
        closeFlyout();
        copyText(item.value, 'result');
        return;
      } else if (item?.type === 'snippet' && item.snippetText) {
        e.preventDefault();
        closeFlyout();
        copyText(item.snippetText, 'snippet');
        return;
      }
    }
  }

  // Ctrl+M: Toggle mute on audio-playing tab(s) (or highlighted tab)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    closeFlyout();
    toggleAudioTabMute();
    return;
  }

  // Ctrl+Shift+M: Copy highlighted item as Markdown link [Title](URL)
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'm') {
    const item = getSelectedItem();
    if (item?.url && item.type !== 'download') {
      e.preventDefault();
      closeFlyout();
      copyText(`[${item.title}](${item.url})`, 'Markdown link');
      return;
    }
  }

  // Alt+S: Pin / Unpin highlighted item to Top (Favorite)
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 's') {
    const item = getSelectedItem();
    if (item && item.type !== 'calc' && item.type !== 'websearch' && item.type !== 'suggest') {
      e.preventDefault();
      closeFlyout();
      togglePinFavorite(item);
      return;
    }
  }

  // Alt+P / Alt+M: Pin or Mute highlighted browser tab
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'm')) {
    const item = getSelectedItem();
    if (item?.type === 'tab') {
      e.preventDefault();
      closeFlyout();
      sendBgAction(e.key.toLowerCase() === 'p' ? 'toggle-pin' : 'toggle-mute', item);
      return;
    }
  }

  // Shift+Delete (or Shift+Backspace on macOS, or Delete when flyout is open / input empty): Close highlighted tab or remove history item
  const isDeleteTrigger =
    (e.key === 'Delete' && (e.shiftKey || state.flyoutOpen || els.paletteInput.value === '')) ||
    (IS_MAC && e.shiftKey && e.key === 'Backspace');
  if (isDeleteTrigger) {
    const item = getSelectedItem();
    if (item?.type === 'tab') {
      e.preventDefault();
      closeFlyout();
      sendBgAction('close-tab', item);
      return;
    } else if (item?.type === 'history') {
      e.preventDefault();
      closeFlyout();
      sendBgAction('delete-history', item);
      return;
    } else if (item?.type === 'workspace') {
      e.preventDefault();
      closeFlyout();
      sendBgAction('workspace-delete', item);
      return;
    } else if (item?.type === 'snippet') {
      e.preventDefault();
      closeFlyout();
      deleteCustomShortcut(item.id);
      return;
    }
  }

  if (e.key === 'F2') {
    const item = getSelectedItem();
    if (item?.type === 'bookmark') {
      e.preventDefault();
      closeFlyout();
      sendBgAction('edit-bookmark', item);
    } else if (item?.type === 'snippet') {
      e.preventDefault();
      closeFlyout();
      openShortcutSaveBar(item);
    }
    return;
  }

  if (e.key === 'ArrowDown' || (e.ctrlKey && e.key.toLowerCase() === 'n')) {
    e.preventDefault();
    if (state.flyoutOpen) {
      const btns = els.actionsFlyout.querySelectorAll('.flyout-item');
      if (btns.length > 0) {
        state.flyoutIndex = (state.flyoutIndex + 1) % btns.length;
        updateFlyoutHighlight();
      }
      return;
    }
    if (state.visibleResults.length > 0) {
      state.selectedIndex = (state.selectedIndex + 1) % state.visibleResults.length;
      renderSelectionOnly(true);
    }
    return;
  }

  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (state.flyoutOpen) {
      const btns = els.actionsFlyout.querySelectorAll('.flyout-item');
      if (btns.length > 0) {
        state.flyoutIndex = (state.flyoutIndex - 1 + btns.length) % btns.length;
        updateFlyoutHighlight();
      }
      return;
    }
    if (state.visibleResults.length > 0) {
      state.selectedIndex = (state.selectedIndex - 1 + state.visibleResults.length) % state.visibleResults.length;
      renderSelectionOnly(true);
    }
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
    e.preventDefault();
    closeFlyout();
    setScope(state.scope === 'google' ? 'all' : 'google');
    els.paletteInput.focus();
    return;
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    if (state.flyoutOpen) {
      const activeBtn = els.actionsFlyout.querySelector(`.flyout-item[data-flyout-idx="${state.flyoutIndex}"]`);
      if (activeBtn) {
        activeBtn.click();
        return;
      }
      closeFlyout();
    }
    if (e.shiftKey && state.query.trim()) {
      const q = state.query.trim();
      sendBgAction('open-url', { title: `Search Google for "${q}"`, url: `https://www.google.com/search?q=${encodeURIComponent(q)}` }, { openInNewTab: true, background: false });
      return;
    }
    if (e.ctrlKey || e.metaKey) executeSecondaryAction();
    else executePrimaryAction();
  }
});

if (RUN_MODE === 'window') {
  const openedAt = Date.now();
  window.addEventListener('blur', () => {
    if (Date.now() - openedAt < 350) return;
    setTimeout(() => {
      if (!document.hasFocus()) closePalette();
    }, 120);
  });
}

els.activeScopeChip.addEventListener('click', () => setScope('all'));
els.paletteInput.addEventListener('mousedown', () => { inputAutoSelected = false; });
els.clearInputBtn.addEventListener('click', () => {
  userTypedSinceOpen = true;
  clearScopeOnFirstReplace = false;
  inputAutoSelected = false;
  state.query = '';
  state.googleSuggestions = [];
  els.paletteInput.value = '';
  els.clearInputBtn.classList.remove('visible');
  persistDraftState();
  renderResults();
  els.paletteInput.focus();
});
els.searchModeBtn.addEventListener('click', () => {
  setSearchMode(state.searchMode === 'phrase' ? 'precise' : 'phrase', true);
  renderResults();
});
els.themeToggleBtn.addEventListener('click', cycleTheme);
els.safeModeBtn?.addEventListener('click', () => sendBgAction('cmd-toggle-safe-mode', null));
els.previewToggleBtn.addEventListener('click', () => setPreview(!state.preview, true));
els.primaryActionBtn.addEventListener('click', executePrimaryAction);
els.secondaryActionBtn.addEventListener('click', executeSecondaryAction);
els.googleQuickBtn?.addEventListener('click', () => {
  const q = state.query.trim();
  if (!q) return;
  sendBgAction('open-url', { title: `Search Google for "${q}"`, url: `https://www.google.com/search?q=${encodeURIComponent(q)}` }, { openInNewTab: true, background: false });
});
els.moreActionsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleFlyout();
});

document.addEventListener('click', (e) => {
  if (state.flyoutOpen && !els.actionsFlyout.contains(e.target) && !els.moreActionsBtn.contains(e.target)) {
    closeFlyout();
  }
});

els.scopeStrip.querySelectorAll('.scope-pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => setScope(btn.dataset.scope));
});


let editingShortcutId = null;

function openShortcutSaveBar(editItem = null) {
  els.shortcutSaveBar.classList.add('open');
  if (editItem && editItem.id) {
    editingShortcutId = editItem.id;
    els.shortcutTriggerInput.value = editItem.trigger || '';
    els.shortcutTitleInput.value = editItem.title || '';
    els.shortcutValueInput.value = editItem.value || editItem.url || '';
    if (els.shortcutSaveConfirm) els.shortcutSaveConfirm.textContent = 'Update';
  } else {
    editingShortcutId = null;
    const activeTab = state.tabs.find((t) => t.active && t.isCurrentWindow) || state.tabs.find((t) => t.active);
    const currentUrl = activeTab && /^https?:\/\//i.test(activeTab.url || '') ? activeTab.url : '';
    const currentTitle = currentUrl && activeTab?.title ? activeTab.title : '';
    els.shortcutTriggerInput.value = '';
    els.shortcutTitleInput.value = currentTitle;
    els.shortcutValueInput.value = currentUrl;
    if (els.shortcutSaveConfirm) els.shortcutSaveConfirm.textContent = 'Save';
  }
  els.shortcutTriggerInput.focus();
  els.shortcutTriggerInput.select();
}

function closeShortcutSaveBar() {
  editingShortcutId = null;
  if (els.shortcutSaveConfirm) els.shortcutSaveConfirm.textContent = 'Save';
  els.shortcutSaveBar.classList.remove('open');
  els.paletteInput.focus();
}

function confirmSaveShortcut() {
  const trigger = (els.shortcutTriggerInput.value || '').trim();
  const title = (els.shortcutTitleInput.value || '').trim();
  const value = (els.shortcutValueInput.value || '').trim();
  if (!trigger || !value) {
    showToast('Enter both keywords and a URL or snippet');
    return;
  }
  const normalizedVal = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(value) ? `https://${value}` : value;
  const wasEditing = Boolean(editingShortcutId);
  const entry = {
    id: editingShortcutId || `sc-${Date.now()}`,
    trigger,
    title: title || trigger,
    value: normalizedVal,
    updatedAt: Date.now(),
  };
  state.customShortcuts = [
    entry,
    ...(state.customShortcuts || []).filter(
      (x) => x.id !== entry.id && x.trigger.toLowerCase() !== trigger.toLowerCase()
    ),
  ];
  chrome.storage?.local?.set({ cmdpalCustomShortcuts: state.customShortcuts }).catch(() => {});
  closeShortcutSaveBar();
  showToast(wasEditing ? `Updated shortcut "${trigger}"` : `Saved shortcut "${trigger}"`);
  renderResults();
}

function deleteCustomShortcut(itemOrId) {
  const targetId = typeof itemOrId === 'string' ? itemOrId : itemOrId?.id;
  if (!targetId) return;
  const found = (state.customShortcuts || []).find((x) => x.id === targetId);
  const label = (typeof itemOrId === 'object' && itemOrId?.title) || found?.title || found?.trigger || 'shortcut';
  state.customShortcuts = (state.customShortcuts || []).filter((x) => x.id !== targetId);
  chrome.storage?.local?.set({ cmdpalCustomShortcuts: state.customShortcuts }).catch(() => {});
  showToast(`Deleted shortcut "${label}"`);
  renderResults();
}

[els.shortcutTriggerInput, els.shortcutTitleInput, els.shortcutValueInput].forEach((inp) => {
  inp?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmSaveShortcut();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeShortcutSaveBar();
    }
  });
});
els.shortcutSaveConfirm?.addEventListener('click', confirmSaveShortcut);
els.shortcutSaveCancel?.addEventListener('click', closeShortcutSaveBar);

if (IS_MAC && document.querySelectorAll) {
  document.querySelectorAll('kbd').forEach((k) => {
    if (k.textContent.trim() === 'Ctrl') k.textContent = '⌘';
  });
}

let initialDropInPlayed = false;

function renderLoadingSkeleton() {
  if (!els.resultsList || userTypedSinceOpen || !state.loading) return;
  els.resultsList.innerHTML = `
    <div class="sp-skeleton-wrap" aria-hidden="true">
      <div class="sp-skeleton-row"><div class="sp-skeleton-ico"></div><div class="sp-skeleton-lines"><div class="sp-skeleton-line" style="width:48%"></div><div class="sp-skeleton-line sub" style="width:72%"></div></div></div>
      <div class="sp-skeleton-row"><div class="sp-skeleton-ico"></div><div class="sp-skeleton-lines"><div class="sp-skeleton-line" style="width:38%"></div><div class="sp-skeleton-line sub" style="width:62%"></div></div></div>
      <div class="sp-skeleton-row"><div class="sp-skeleton-ico"></div><div class="sp-skeleton-lines"><div class="sp-skeleton-line" style="width:54%"></div><div class="sp-skeleton-line sub" style="width:44%"></div></div></div>
    </div>
  `;
}

function triggerResultsDropIn() {
  if (!els.resultsList || initialDropInPlayed || userTypedSinceOpen) return;
  initialDropInPlayed = true;
  els.resultsList.classList.add('sp-drop-in');
  setTimeout(() => els.resultsList?.classList.remove('sp-drop-in'), 110);
}

async function init() {
  // Beat 1: Focus input immediately on Frame 0 so you can type before any async IPC finishes
  try { els.paletteInput.focus(); } catch {}
  const skeletonTimer = setTimeout(renderLoadingSkeleton, 25);
  let restoredQuery = '';
  // Kick off background data fetch in parallel with storage read to halve cold-boot latency
  const fastDataPromise = chrome.runtime
    .sendMessage({
      type: 'CMDPAL_GET_DATA',
      stage: 'fast',
      mode: RUN_MODE,
      incognito: IS_INCOGNITO,
      sourceWindowId: SOURCE_WINDOW_ID,
      sourceTabId: SOURCE_TAB_ID,
    })
    .catch(() => null);
  try {
    const saved = await chrome.storage.local.get([
      'cmdpalThemeMode',
      'cmdpalPreview',
      'cmdpalSearchMode',
      'cmdpalPerfMode',
      'cmdpalGoogleSuggest',
      'cmdpalUsage',
      'cmdpalQueryHabits',
      'cmdpalContextHabits',
      'cmdpalSkipPenalties',
      'cmdpalPinnedKeys',
      'cmdpalWorkspaces',
      'cmdpalCustomShortcuts',
      'cmdpalLastQuery',
      'cmdpalLastScope',
      'cmdpalCalcHistory',
      'cmdpalDwellStats',
      'cmdpalProfile',
      'cmdpalTransitions',
      'cmdpalGoogleAccountIndex',
    ]);
    applyTheme(saved.cmdpalThemeMode || 'auto', false);
    if (typeof saved.cmdpalPreview === 'boolean' && saved.cmdpalPreview !== state.preview) setPreview(saved.cmdpalPreview, false);
    setSearchMode(saved.cmdpalSearchMode === 'precise' ? 'precise' : 'phrase', false);
    if (saved.cmdpalPerfMode) applyPerfMode(true, false);
    if (typeof saved.cmdpalGoogleSuggest === 'boolean') state.googleSuggestEnabled = saved.cmdpalGoogleSuggest;
    if (saved.cmdpalUsage && typeof saved.cmdpalUsage === 'object') state.usage = saved.cmdpalUsage;
    if (saved.cmdpalQueryHabits && typeof saved.cmdpalQueryHabits === 'object') state.queryHabits = saved.cmdpalQueryHabits;
    if (saved.cmdpalContextHabits && typeof saved.cmdpalContextHabits === 'object') state.contextHabits = saved.cmdpalContextHabits;
    if (saved.cmdpalSkipPenalties && typeof saved.cmdpalSkipPenalties === 'object') state.skipPenalties = saved.cmdpalSkipPenalties;
    if (saved.cmdpalPinnedKeys && typeof saved.cmdpalPinnedKeys === 'object') state.pinnedKeys = saved.cmdpalPinnedKeys;
    if (Array.isArray(saved.cmdpalWorkspaces)) state.workspaces = saved.cmdpalWorkspaces;
    if (Array.isArray(saved.cmdpalCustomShortcuts)) state.customShortcuts = saved.cmdpalCustomShortcuts;
    if (Array.isArray(saved.cmdpalCalcHistory)) state.calcHistory = saved.cmdpalCalcHistory;
    if (saved.cmdpalDwellStats && typeof saved.cmdpalDwellStats === 'object') state.dwellStats = saved.cmdpalDwellStats;
    if (saved.cmdpalProfile && typeof saved.cmdpalProfile === 'object') state.profile = saved.cmdpalProfile;
    if (saved.cmdpalTransitions && typeof saved.cmdpalTransitions === 'object') state.transitions = saved.cmdpalTransitions;
    if (Number.isInteger(saved.cmdpalGoogleAccountIndex) && saved.cmdpalGoogleAccountIndex >= 0 && saved.cmdpalGoogleAccountIndex <= 9) {
      state.googleAccountIndex = saved.cmdpalGoogleAccountIndex;
    }

    if (!IS_INCOGNITO && !userTypedSinceOpen) {
      if (saved.cmdpalLastScope && SCOPE_META[saved.cmdpalLastScope] && saved.cmdpalLastScope !== 'shortcuts') {
        setScope(saved.cmdpalLastScope, true);
        if (saved.cmdpalLastScope !== 'all') clearScopeOnFirstReplace = true;
      }
      if (typeof saved.cmdpalLastQuery === 'string' && saved.cmdpalLastQuery.length > 0) {
        restoredQuery = saved.cmdpalLastQuery;
        state.query = restoredQuery;
        els.paletteInput.value = restoredQuery;
        els.clearInputBtn.classList.add('visible');
        els.paletteInput.focus();
        els.paletteInput.select();
        inputAutoSelected = true;
      }
    }
  } catch {
    applyTheme('auto', false);
    setSearchMode('phrase', false);
  }

  const preFetched = await fastDataPromise;
  clearTimeout(skeletonTimer);
  await refreshData({ silent: true, preFetched });
  // Beat 2: Smooth 85ms micro-cascade drop-in when initial results arrive (skipped if user already typed)
  triggerResultsDropIn();
  els.paletteInput.focus();
  if (restoredQuery && !userTypedSinceOpen) {
    els.paletteInput.select();
    inputAutoSelected = true;
    scheduleGoogleSuggestions();
  }
}

let wakeRefreshTimer = null;
window.addEventListener('message', (e) => {
  if (e.data?.type !== 'CMDPAL_WAKE') return;
  userTypedSinceOpen = false;
  clearScopeOnFirstReplace = state.scope !== 'all';
  closeFlyout();
  // Focus immediately on Frame 0 with zero forced layout reflow
  try { window.focus(); } catch {}
  els.paletteInput.focus();
  if (els.paletteInput.value) {
    els.paletteInput.select();
    inputAutoSelected = true;
  } else {
    inputAutoSelected = false;
  }
  // Defer background refresh until right after the 105ms GPU open glide finishes (zero animation stutter!)
  if (wakeRefreshTimer) clearTimeout(wakeRefreshTimer);
  wakeRefreshTimer = setTimeout(() => {
    wakeRefreshTimer = null;
    chrome.storage?.local?.get(['cmdpalDwellStats', 'cmdpalProfile', 'cmdpalTransitions', 'cmdpalLastQuery', 'cmdpalLastScope']).then((s) => {
      if (s?.cmdpalDwellStats && typeof s.cmdpalDwellStats === 'object') state.dwellStats = s.cmdpalDwellStats;
      if (s?.cmdpalProfile && typeof s.cmdpalProfile === 'object') state.profile = s.cmdpalProfile;
      if (s?.cmdpalTransitions && typeof s.cmdpalTransitions === 'object') state.transitions = s.cmdpalTransitions;
      if (!IS_INCOGNITO && !userTypedSinceOpen && typeof s?.cmdpalLastQuery === 'string' && s.cmdpalLastQuery === '' && (state.query || els.paletteInput.value)) {
        state.query = '';
        els.paletteInput.value = '';
        els.clearInputBtn.classList.remove('visible');
        inputAutoSelected = false;
        if (state.scope !== 'all') setScope('all', true);
        renderResults();
      }
    }).catch(() => {});
    refreshData({ silent: true });
  }, 135);
});

function toggleAudioTabMute() {
  const sel = getSelectedItem();
  sendBgAction('cmd-smart-toggle-audio', sel?.type === 'tab' ? sel : null);
}

if ((RUN_MODE === 'popup' || RUN_MODE === 'window') && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'CMDPAL_CLOSE_POPUP') {
      persistDraftState();
      window.close();
    }
  });
}

init();
