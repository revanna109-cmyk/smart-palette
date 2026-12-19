# Privacy Policy — Smart Palette by Revanna

**Effective Date:** December 19, 2026  
**Developer:** Revanna

Smart Palette by Revanna is designed to be **100% local-first**. We do not operate any backend servers, we do not collect analytics or telemetry, and we never sell, rent, or transmit your browsing data to third parties.

## 1. Data Stored Locally on Your Device
All extension data is stored strictly on your device using Chrome's built-in `chrome.storage.local` API:
- **Personalization & Smart Ranking**: Usage counts, active tab dwell time, time-of-day routines, and tab transition counts used solely to rank your own tabs, bookmarks, and history faster. You can wipe all local learning data anytime with the `/resetdata` command.
- **Workspaces, Custom Shortcuts & Preferences**: Saved workspace tab groups, theme/preview settings, default Google account index, and Screen-Share Safe Mode allowlist/blocklist domains.

## 2. Browser Permissions & Why They Are Used
- `tabs`, `tabGroups`, `sessions`: Search, switch, mute, sleep, and restore your open and recently closed tabs, and detect active meeting tabs for Screen-Share Safe Mode.
- `bookmarks`, `history`, `downloads`, `favicon`: Provide instant local search across your browser items.
- `scripting` & `<all_urls>`: Inject the Shadow DOM command palette overlay onto the active webpage when triggered by your keyboard shortcut, and run user-initiated on-page SEO checks.
- `alarms`, `notifications`: Power the local `/timer` countdown utility.
- `storage`: Save your preferences and local ranking index on-device.

## 3. External Network Requests (User-Initiated Only)
The extension makes **no background tracking requests**. External requests occur only for two explicit user features:
1. **Google Autocomplete Suggestions**: When enabled and outside Incognito / Safe Mode, your typed search query is sent directly to Google's suggestion endpoint to show search completions.
2. **On-Demand SEO Checks**: When you explicitly run an SEO audit command (such as HTTP status, redirect check, `robots.txt`, or `sitemap.xml`), the extension fetches only the URL you requested with `credentials: 'omit'`.

## 4. Screen-Share Safe Mode & Incognito Isolation
- In **Incognito** windows, browsing history, downloads, and Google Autocomplete are automatically paused.
- In **Screen-Share Safe Mode** (auto-enabled during active browser meetings or toggled via `/safe`), personal/sensitive categories, downloads, and Google Autocomplete are hidden while keeping work history searchable.

## 5. Contact
For questions or support regarding this extension, contact Revanna via the Chrome Web Store support page.
