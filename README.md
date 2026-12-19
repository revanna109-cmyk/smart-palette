# Smart Palette — Command Palette by Revanna

A fast, 100% local-first **Command Palette** and **Docked Technical SEO & Developer Inspector** for Chrome, Brave, Edge, and Chromium browsers (Manifest V3).

Press **`Ctrl + ,`** (Windows/Linux) or **`Control + ,`** (macOS) on any tab to search open tabs, bookmarks, workspaces, browsing history, downloads, custom shortcuts, and `/` slash commands—or launch the docked 7-tab SEO & Dev Inspector without leaving your active page.

![Smart Palette Dark Acrylic Mode](screenshots/01-smart-palette-dark.png)

---

## Highlights

- **Instant Acrylic Command Palette (`Ctrl + ,`)** — Search across Open Tabs, Saved Workspaces, Bookmarks, History, Downloads, Google Suggestions, and `/` Commands with Two-Beat Progressive Reveal (instant input focus, zero background RAM overhead when closed).
- **Precision Phrase & Fuzzy Matching** — Word-start matching in `Phrase` mode (no noisy mid-word highlights) with one-click toggle to `Fuzzy` mode, plus local-only recency and usage ranking.
- **Docked Smart Palette Inspector (7 Tabs)** — Audit any live page in a native-feeling acrylic right-side drawer synced with your Light/Dark theme:
  1. **Verdicts** — Prioritized Critical, High, and Quick-Win SEO/technical issues with one-click element `Locate` and `Copy Fix Ticket`.
  2. **HTML & Stack** — Raw server HTML vs. client-hydrated DOM diffing, HTTP status & security headers, and tech stack detection.
  3. **Meta & Schema** — Live Google SERP preview, title/meta pixel & character counters, Open Graph / Twitter / Hreflang audit, JSON-LD viewer (`Copy JSON`), and Heading Tree.
  4. **CWV & Assets** — Live Core Web Vitals (LCP, CLS, INP, TTFB), render-blocking scripts, and failed asset diagnostics.
  5. **Tracking** — Detects GA4, Google Tag Manager, Meta Pixel, and live `dataLayer` events.
  6. **X-Ray & A11y** — Visual on-page overlays for headings, links, images missing `alt` text, and accessibility checks.
  7. **Compare** — Snapshot a staging or baseline URL and diff it side-by-side against production or a competitor page.
- **Auto Screen-Share Safe Mode (`/safe`)** — Automatically hides personal or sensitive browsing history during screen shares, with timed modes (`/safe 30m`, `/safe 1h`) and current-window tab isolation (`/safewindow`).
- **One-Keystroke Office & Browser `/Commands`** — Create blank Google Docs (`/doc`), Sheets (`/sheet`), Slides (`/slide`), Calendar events (`/cal`), Meet rooms (`/meet`), Microsoft Word (`/word`), Excel (`/excel`), PowerPoint (`/ppt`), switch Google accounts (`/account`), or sleep inactive tabs (`/sleep`) to free RAM.
- **Custom Shortcuts & Snippets** — Bind your own keywords (e.g., `gsc` or `standup`) to URLs or reusable text snippets.
- **100% Local-First Privacy** — Zero external telemetry, zero analytics servers, and zero cloud tracking. See [`PRIVACY.md`](PRIVACY.md) for details.

---

## Screenshots

### Light Acrylic Mode & Built-In `/Commands`
![Smart Palette Light Acrylic Mode](screenshots/02-smart-palette-commands-light.png)

### Docked SEO & Dev Inspector — Actionable Verdicts
![Smart Palette Inspector Verdicts](screenshots/03-inspector-verdicts-dark.png)

### Docked SEO & Dev Inspector — Live SERP Preview & JSON-LD Schema
![Smart Palette Inspector Meta and Schema](screenshots/04-inspector-meta-schema.png)

---

## Installation (Chrome, Brave, Edge & Arc)

1. **Download or clone this repository:**
   ```bash
   git clone https://github.com/revanna109-cmyk/smart-palette.git
   ```
   *(Or click **Code → Download ZIP** and extract the folder.)*
2. Open your browser's Extensions page:
   - **Chrome:** `chrome://extensions`
   - **Brave:** `brave://extensions`
   - **Edge:** `edge://extensions`
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the cloned `smart-palette` folder (the folder containing `manifest.json`).
5. *(Optional)* Customize your keyboard shortcut at `chrome://extensions/shortcuts` (or `brave://extensions/shortcuts`).

---

## Keyboard Shortcuts & Scopes

| Shortcut / Prefix | Action |
| :--- | :--- |
| `Ctrl + ,` *(macOS: `Control + ,`)* | Open / close Smart Palette |
| `t ` | Scope search to **Open Tabs** |
| `w ` | Scope search to **Workspaces** |
| `b ` | Scope search to **Bookmarks** |
| `h ` | Scope search to **History** |
| `d ` | Scope search to **Downloads** |
| `/ ` | Scope search to **Commands** (`/doc`, `/sheet`, `/slide`, `/safe`, `/sleep`, `/seo`, etc.) |
| `g ` | Search directly on **Google** |
| `Ctrl + K` | Open contextual **Actions** menu for the selected item |
| `Shift + Enter` | Search current query on Google |
| `Esc` | Clear scope/query or close Smart Palette |

---

## Privacy & License

- **Privacy:** Smart Palette runs strictly inside your local browser profile. Read [`PRIVACY.md`](PRIVACY.md) for the full permission breakdown.
- **License:** Released under the [MIT License](LICENSE).

Built by **Revanna**.
