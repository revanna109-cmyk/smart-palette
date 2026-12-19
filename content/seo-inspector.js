/**
 * Smart Palette — Docked SEO & Dev Inspector Sidebar (v5.7.0)
 * Built by Revanna
 * - Injected strictly on-demand when the user runs "Smart Palette Inspector"
 * - 0 MB RAM when closed: removes Shadow DOM, X-Ray overlays, observers, and MAIN-world dataLayer hook
 * - 7 Unified SEO + Developer Tabs:
 *   1. Verdicts (Root-Cause + Severity Filters + Copy Dev Fix Tickets)
 *   2. HTML & Stack (Tech Stack Fingerprint + HTTP/Security Headers + Raw vs JS SSR Diff)
 *   3. Meta & Schema (Live Google SERP Preview + OG/Hreflang + Heading Tree + JSON-LD Viewer)
 *   4. CWV & Assets (LCP/CLS/INP/FCP/TTFB + DOM Budget + Render-Blocking + Failed 4xx/5xx + Media)
 *   5. Tracking (GA4/GTM/Pixels + Duplicate Warnings + Live Network Hits + Copyable dataLayer)
 *   6. X-Ray & A11y (Live Page Overlays for LCP/Headings/Images/Links/Landmarks/Overflow + A11y Checks)
 *   7. Compare (2-Page Snapshot Diff with Color-Coded Deltas + Markdown Export)
 */
(() => {
  const HOST_ID = 'smart-palette-inspector-host';
  const LEGACY_HOST_ID = 'cmdpal-seo-inspector-host';
  const XRAY_CLASS = 'sp-inspector-xray-badge';
  const PULSE_ID = 'sp-inspector-locate-pulse';

  // Toggle off if already open
  const existing = document.getElementById(HOST_ID) || document.getElementById(LEGACY_HOST_ID);
  if (existing) {
    existing.dispatchEvent(new CustomEvent('cmdpal-seo-close'));
    return;
  }

  // --- Utilities ---
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const trunc = (s, n = 90) => {
    const str = String(s || '').trim();
    return str.length > n ? `${str.slice(0, n - 1)}…` : str;
  };

  const getCssSelector = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return `#${el.id}`;
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && depth < 4) {
      let seg = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift(`#${cur.id}`);
        break;
      }
      if (cur.className && typeof cur.className === 'string') {
        const cls = cur.className
          .trim()
          .split(/\s+/)
          .filter((c) => c && !c.startsWith('cmdpal-') && !c.startsWith('sp-inspector-'))
          .slice(0, 2);
        if (cls.length) seg += '.' + cls.join('.');
      }
      parts.unshift(seg);
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(' > ');
  };

  const formatMs = (ms) => {
    if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
  };

  const BRAND_SVG = `
    <svg width="20" height="20" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M48 20.5L32 10L13 21.5C11.4 22.5 11.4 24.8 13 25.8L37 40.2L44 35.9L21.8 22.6L32 16.4L41.8 22.8L48 20.5Z" fill="var(--brand-mark-top)"/>
      <path d="M12.2 23.6V30.4C12.2 31.6 12.8 32.7 13.8 33.3L33.5 45.2L37.8 42.6L14.8 28.8C13.2 27.8 12.2 25.8 12.2 23.6Z" fill="var(--brand-mark-top-shade)"/>
      <path d="M16 43.5L32 54L51 42.5C52.6 41.5 52.6 39.2 51 38.2L27 23.8L20 28.1L42.2 41.4L32 47.6L22.2 41.2L16 43.5Z" fill="var(--brand-mark-accent)"/>
      <path d="M51.8 40.4V33.6C51.8 32.4 51.2 31.3 50.2 30.7L30.5 18.8L26.2 21.4L49.2 35.2C50.8 36.2 51.8 38.2 51.8 40.4Z" fill="var(--brand-mark-accent-shade)"/>
    </svg>
  `;

  // --- Inspector State ---
  const st = {
    tab: 'verdicts',
    sevFilter: 'all',
    minimized: false,
    theme: window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark',
    rawFetch: null,
    rawLoading: true,
    cwv: { lcpMs: null, lcpEl: null, cls: 0, clsCount: 0, inpMs: null, fcpMs: null, ttfbMs: null },
    ga: { gtmIds: [], gaIds: [], pixels: [], events: [], networkHits: [], duplicates: [] },
    xray: { lcp: false, headings: false, images: false, links: false, landmarks: false, overflow: false },
    domAudit: null,
    verdicts: [],
    healthScore: 100,
    baseline: null,
    observers: [],
  };

  // --- Load saved theme & comparison baseline ---
  chrome.storage?.local?.get(['cmdpalThemeMode', 'cmdpalSeoBaseline']).then((saved) => {
    if (saved?.cmdpalThemeMode === 'dark' || saved?.cmdpalThemeMode === 'light') {
      st.theme = saved.cmdpalThemeMode;
    }
    if (saved?.cmdpalSeoBaseline && typeof saved.cmdpalSeoBaseline === 'object') {
      st.baseline = saved.cmdpalSeoBaseline;
    }
    applyDrawerTheme();
    render();
  }).catch(() => {});

  // --- Tech Stack & Pixel Detection (100% Local) ---
  function detectTechStack(headers = {}) {
    const stack = [];
    const add = (name, cat) => {
      if (!stack.some((s) => s.name === name)) stack.push({ name, cat });
    };
    const html = document.documentElement?.outerHTML?.slice(0, 60000) || '';
    const gen = (document.querySelector('meta[name="generator"]')?.content || '').toLowerCase();
    const scriptSrcs = Array.from(document.querySelectorAll('script[src]')).map((s) => (s.src || '').toLowerCase());
    const linkHrefs = Array.from(document.querySelectorAll('link[href]')).map((l) => (l.href || '').toLowerCase());
    const allUrls = [...scriptSrcs, ...linkHrefs];

    // Frameworks & CMS
    if (document.getElementById('__next') || allUrls.some((u) => u.includes('/_next/'))) add('Next.js', 'Framework');
    if (document.getElementById('__nuxt') || allUrls.some((u) => u.includes('/_nuxt/'))) add('Nuxt', 'Framework');
    if (document.querySelector('[data-reactroot], [data-reactid]') || html.includes('__REACT_DEVTOOLS_GLOBAL_HOOK__')) add('React', 'Framework');
    if (document.querySelector('[data-v-app]') || html.includes('data-v-')) add('Vue.js', 'Framework');
    if (document.querySelector('[ng-version]')) add('Angular', 'Framework');
    if (allUrls.some((u) => u.includes('/_astro/')) || gen.includes('astro')) add('Astro', 'Framework');
    if (html.includes('svelte-') || allUrls.some((u) => u.includes('svelte'))) add('Svelte', 'Framework');
    if (gen.includes('wordpress') || allUrls.some((u) => u.includes('/wp-content/') || u.includes('/wp-includes/'))) add('WordPress', 'CMS');
    if (gen.includes('shopify') || allUrls.some((u) => u.includes('cdn.shopify.com'))) add('Shopify', 'Ecommerce');
    if (gen.includes('webflow') || html.includes('data-wf-page')) add('Webflow', 'CMS');
    if (gen.includes('wix') || allUrls.some((u) => u.includes('wixstatic.com'))) add('Wix', 'CMS');
    if (gen.includes('drupal') || allUrls.some((u) => u.includes('/sites/default/files/'))) add('Drupal', 'CMS');
    if (allUrls.some((u) => u.includes('woocommerce'))) add('WooCommerce', 'Ecommerce');
    if (allUrls.some((u) => u.includes('tailwind')) || document.querySelector('[class*="flex "][class*="items-center"]')) add('Tailwind CSS', 'CSS');
    if (allUrls.some((u) => u.includes('bootstrap'))) add('Bootstrap', 'CSS');

    // CDN / Hosting from Headers
    const srv = (headers['server'] || '').toLowerCase();
    if (headers['cf-ray'] || srv.includes('cloudflare')) add('Cloudflare', 'CDN');
    if (headers['x-vercel-id'] || srv.includes('vercel')) add('Vercel', 'Hosting');
    if (headers['x-netlify-id'] || srv.includes('netlify')) add('Netlify', 'Hosting');
    if (srv.includes('nginx')) add('Nginx', 'Server');
    if (srv.includes('apache')) add('Apache', 'Server');
    if (srv.includes('litespeed')) add('LiteSpeed', 'Server');
    if (headers['x-powered-by']) add(trunc(headers['x-powered-by'], 24), 'Runtime');

    // Marketing & Analytics Pixels
    const pixels = [];
    if (allUrls.some((u) => u.includes('connect.facebook.net') || u.includes('fbevents.js'))) {
      add('Meta Pixel', 'Analytics');
      pixels.push('Meta Pixel');
    }
    if (allUrls.some((u) => u.includes('snap.licdn.com') || u.includes('insight.min.js'))) {
      add('LinkedIn Insight', 'Analytics');
      pixels.push('LinkedIn Insight');
    }
    if (allUrls.some((u) => u.includes('clarity.ms'))) {
      add('MS Clarity', 'Analytics');
      pixels.push('Microsoft Clarity');
    }
    if (allUrls.some((u) => u.includes('hotjar.com'))) {
      add('Hotjar', 'Analytics');
      pixels.push('Hotjar');
    }
    if (allUrls.some((u) => u.includes('googletagmanager.com/gtm.js'))) add('GTM', 'Analytics');
    if (allUrls.some((u) => u.includes('googletagmanager.com/gtag/js'))) add('GA4 / gtag', 'Analytics');
    st.ga.pixels = pixels;

    return stack;
  }

  // --- DOM Extraction (Rendered Page) ---
  function extractRenderedDom() {
    const title = (document.title || '').trim();
    const metaDesc = (document.querySelector('meta[name="description"]')?.content || '').trim();
    const robots = (document.querySelector('meta[name="robots"]')?.content || '').trim();
    const canonical = (document.querySelector('link[rel="canonical"]')?.href || '').trim();
    const viewport = (document.querySelector('meta[name="viewport"]')?.content || '').trim();
    const htmlLang = (document.documentElement.getAttribute('lang') || '').trim();

    // Open Graph, Twitter, Hreflang
    const og = {
      title: (document.querySelector('meta[property="og:title"]')?.content || '').trim(),
      description: (document.querySelector('meta[property="og:description"]')?.content || '').trim(),
      image: (document.querySelector('meta[property="og:image"]')?.content || '').trim(),
      type: (document.querySelector('meta[property="og:type"]')?.content || '').trim(),
      twitterCard: (document.querySelector('meta[name="twitter:card"]')?.content || '').trim(),
    };
    const hreflangs = Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]')).map((el) => ({
      lang: (el.getAttribute('hreflang') || '').trim(),
      href: (el.getAttribute('href') || '').trim(),
    }));

    // Headings
    const h1Els = Array.from(document.querySelectorAll('h1')).filter((el) => !el.closest(`#${HOST_ID}`));
    const h1Texts = h1Els.map((el) => (el.innerText || el.textContent || '').trim()).filter(Boolean);
    const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
      .filter((el) => !el.closest(`#${HOST_ID}`))
      .map((el) => ({
        tag: el.tagName,
        level: Number(el.tagName[1]),
        text: (el.innerText || el.textContent || '').trim(),
        el,
      }));

    let headingSkips = 0;
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].level - headings[i - 1].level > 1) {
        headingSkips++;
        headings[i].skipped = true;
      }
    }

    // Word count
    const bodyText = (document.body?.innerText || '').trim();
    const words = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

    // DOM Size & Render-Blocking Assets
    const domNodeCount = document.querySelectorAll('*').length;
    const totalScripts = document.querySelectorAll('script').length;
    const totalStyles = document.querySelectorAll('link[rel="stylesheet"]').length;
    const renderBlocking = [];
    for (const sc of document.querySelectorAll('head script[src]')) {
      if (!sc.async && !sc.defer && sc.type !== 'module') {
        renderBlocking.push({ kind: 'JS', url: sc.src });
      }
    }
    for (const ln of document.querySelectorAll('head link[rel="stylesheet"][href]')) {
      const media = (ln.getAttribute('media') || '').trim().toLowerCase();
      if (!media || media === 'all' || media === 'screen') {
        renderBlocking.push({ kind: 'CSS', url: ln.href });
      }
    }

    // Links
    const host = location.hostname.replace(/^www\./i, '').toLowerCase();
    const allLinks = Array.from(document.querySelectorAll('a'));
    let internalLinks = 0;
    let externalLinks = 0;
    const nofollowInternal = [];
    const emptyLinks = [];
    for (const a of allLinks) {
      if (a.closest(`#${HOST_ID}`)) continue;
      const href = (a.getAttribute('href') || '').trim();
      const rel = (a.getAttribute('rel') || '').toLowerCase();
      if (!href || href === '#' || href.startsWith('javascript:')) {
        emptyLinks.push({ text: trunc(a.innerText || a.getAttribute('aria-label') || '(empty)', 40), href: href || '(missing)', el: a });
        continue;
      }
      try {
        const u = new URL(href, location.href);
        if (!/^https?:$/i.test(u.protocol)) continue;
        const lh = u.hostname.replace(/^www\./i, '').toLowerCase();
        if (lh === host || lh.endsWith(`.${host}`)) {
          internalLinks++;
          if (rel.includes('nofollow')) {
            nofollowInternal.push({ text: trunc(a.innerText || u.pathname, 40), href: u.pathname, el: a });
          }
        } else {
          externalLinks++;
        }
      } catch {}
    }

    // Images (missing alt & oversized)
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => !img.closest(`#${HOST_ID}`));
    const missingAlt = [];
    const oversizedImages = [];
    for (const img of imgs) {
      const alt = img.getAttribute('alt');
      const rect = img.getBoundingClientRect();
      const visible = rect.width > 8 && rect.height > 8;
      if (alt === null || alt.trim() === '') {
        if (visible) missingAlt.push({ src: img.currentSrc || img.src || '(no src)', w: Math.round(rect.width), h: Math.round(rect.height), el: img });
      }
      if (visible && img.naturalWidth > 0 && rect.width > 0) {
        if (img.naturalWidth > rect.width * 2.2 && img.naturalWidth >= 800) {
          oversizedImages.push({
            src: img.currentSrc || img.src || '',
            natW: img.naturalWidth,
            natH: img.naturalHeight,
            renW: Math.round(rect.width),
            renH: Math.round(rect.height),
            lazy: img.loading === 'lazy',
            el: img,
          });
        }
      }
    }

    // JSON-LD Schema (full pretty blocks for Schema Viewer)
    const schemaScripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    const schemaTypes = [];
    const schemaBlocks = [];
    let invalidSchemaCount = 0;
    for (const sc of schemaScripts) {
      const rawJson = (sc.textContent || '').trim();
      try {
        const parsed = JSON.parse(rawJson);
        const nodes = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
        const blockTypes = [];
        for (const n of nodes) {
          const t = n?.['@type'];
          if (Array.isArray(t)) {
            schemaTypes.push(...t);
            blockTypes.push(...t);
          } else if (t) {
            schemaTypes.push(String(t));
            blockTypes.push(String(t));
          }
        }
        schemaBlocks.push({
          valid: true,
          types: [...new Set(blockTypes)],
          pretty: JSON.stringify(parsed, null, 2),
        });
      } catch (err) {
        invalidSchemaCount++;
        schemaBlocks.push({
          valid: false,
          types: ['Invalid JSON-LD'],
          error: String(err?.message || 'Parse error'),
          pretty: rawJson.slice(0, 2000),
        });
      }
    }

    // Accessibility & Dev Hygiene Checks
    const hasMain = Boolean(document.querySelector('main, [role="main"]'));
    const landmarks = Array.from(document.querySelectorAll('header, nav, main, footer, aside, [role="main"], [role="navigation"]')).filter(
      (el) => !el.closest(`#${HOST_ID}`)
    );

    const idMap = new Map();
    for (const el of document.querySelectorAll('[id]')) {
      if (el.closest(`#${HOST_ID}`)) continue;
      const id = el.id;
      if (!id) continue;
      idMap.set(id, (idMap.get(id) || 0) + 1);
    }
    const duplicateIds = Array.from(idMap.entries())
      .filter(([, c]) => c > 1)
      .map(([id, count]) => ({ id, count }));

    const unlabeledControls = [];
    for (const el of document.querySelectorAll('button, input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea')) {
      if (el.closest(`#${HOST_ID}`)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const hasLabel =
        (el.getAttribute('aria-label') || '').trim() ||
        (el.getAttribute('aria-labelledby') || '').trim() ||
        (el.getAttribute('title') || '').trim() ||
        (el.tagName === 'BUTTON' && (el.innerText || '').trim()) ||
        (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) ||
        el.closest('label');
      if (!hasLabel) {
        unlabeledControls.push({ tag: el.tagName.toLowerCase(), selector: getCssSelector(el), el });
      }
    }

    // Horizontal overflow elements
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const overflowEls = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest(`#${HOST_ID}`)) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 2) {
        overflowEls.push({ selector: getCssSelector(el), excessPx: Math.round(r.right - vw), el });
        if (overflowEls.length >= 25) break;
      }
    }

    // Failed network resources (4xx/5xx)
    const failedAssets = [];
    try {
      const resEntries = performance.getEntriesByType('resource') || [];
      for (const r of resEntries) {
        if (r.responseStatus && r.responseStatus >= 400) {
          failedAssets.push({ url: r.name, status: r.responseStatus, type: r.initiatorType });
        }
      }
    } catch {}

    return {
      url: location.href,
      title,
      metaDesc,
      robots,
      canonical,
      viewport,
      htmlLang,
      og,
      hreflangs,
      h1Count: h1Els.length,
      h1First: h1Texts[0] || '',
      h1Els,
      headings,
      headingSkips,
      words,
      domNodeCount,
      totalScripts,
      totalStyles,
      renderBlocking,
      internalLinks,
      externalLinks,
      nofollowInternal,
      emptyLinks,
      totalImages: imgs.length,
      missingAlt,
      oversizedImages,
      schemaCount: schemaScripts.length,
      schemaTypes: [...new Set(schemaTypes)],
      schemaBlocks,
      invalidSchemaCount,
      failedAssets,
      hasMain,
      landmarks,
      duplicateIds,
      unlabeledControls,
      overflowEls,
      techStack: detectTechStack(st.rawFetch?.headers || {}),
    };
  }

  // --- Parse Raw HTML (from background.js fetch) for SSR vs CSR JS Diff ---
  function parseRawHtml(htmlText, pageUrl) {
    if (!htmlText) return null;
    try {
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const title = (doc.querySelector('title')?.textContent || '').trim();
      const metaDesc = (doc.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim();
      const robots = (doc.querySelector('meta[name="robots"]')?.getAttribute('content') || '').trim();
      const canonicalRaw = (doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || '').trim();
      let canonical = canonicalRaw;
      try {
        if (canonicalRaw) canonical = new URL(canonicalRaw, pageUrl).href;
      } catch {}
      const h1Els = Array.from(doc.querySelectorAll('h1'));
      const h1First = (h1Els[0]?.textContent || '').trim();
      const schemaCount = doc.querySelectorAll('script[type="application/ld+json"]').length;

      const cloneBody = doc.body ? doc.body.cloneNode(true) : null;
      if (cloneBody) {
        cloneBody.querySelectorAll('script,style,noscript,svg').forEach((n) => n.remove());
      }
      const rawText = (cloneBody?.textContent || '').trim();
      const words = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;

      const host = new URL(pageUrl).hostname.replace(/^www\./i, '').toLowerCase();
      let internalLinks = 0;
      for (const a of doc.querySelectorAll('a[href]')) {
        try {
          const u = new URL(a.getAttribute('href'), pageUrl);
          const lh = u.hostname.replace(/^www\./i, '').toLowerCase();
          if (lh === host || lh.endsWith(`.${host}`)) internalLinks++;
        } catch {}
      }

      return { title, metaDesc, robots, canonical, h1Count: h1Els.length, h1First, schemaCount, words, internalLinks };
    } catch {
      return null;
    }
  }

  // --- Correlate SEO + Developer Signals into Prioritized Verdicts ---
  function computeVerdicts() {
    const d = st.domAudit;
    if (!d) return;
    const raw = st.rawFetch?.parsed || null;
    const hdr = st.rawFetch?.headers || {};
    const verdicts = [];
    let score = 100;

    const add = (severity, category, title, cause, fix, el = null, actual = '', expected = '', code = '') => {
      verdicts.push({ severity, category, title, cause, fix, el, selector: el ? getCssSelector(el) : '', actual, expected, code });
      if (severity === 'critical') score -= 18;
      else if (severity === 'high') score -= 9;
      else score -= 4;
    };

    // 1. Indexing / HTTP Header Conflicts
    const xRobots = (hdr['x-robots-tag'] || '').toLowerCase();
    const metaRobots = (d.robots || '').toLowerCase();
    if (st.rawFetch && st.rawFetch.status >= 400) {
      add('critical', 'Indexing', `HTTP ${st.rawFetch.status} Error`, `Server returned HTTP ${st.rawFetch.status} for this URL.`, 'Fix server route or return a proper 301 redirect if moved.', null, `HTTP ${st.rawFetch.status}`, 'HTTP 200');
    }
    if (xRobots.includes('noindex')) {
      add(
        'critical',
        'Indexing',
        'Blocked by HTTP X-Robots-Tag: noindex',
        `Server header X-Robots-Tag is "${hdr['x-robots-tag']}"${metaRobots && !metaRobots.includes('noindex') ? ' (conflicts with HTML meta robots!)' : ''}. Google will NOT index this page.`,
        'Remove noindex from Nginx/Apache/Cloudflare/app HTTP response headers for production pages.',
        null,
        `X-Robots-Tag: ${hdr['x-robots-tag']}`,
        'No noindex header'
      );
    } else if (metaRobots.includes('noindex')) {
      add('critical', 'Indexing', 'Page Set to Meta Noindex', `<meta name="robots" content="${d.robots}"> blocks Google indexing.`, 'Remove noindex if this page should rank in organic search.', document.querySelector('meta[name="robots"]'), d.robots, 'index, follow', '<meta name="robots" content="index, follow">');
    }

    // 2. Canonical Check (HTML + HTTP Link header)
    const linkHeader = hdr['link'] || '';
    const hdrCanonicalMatch = linkHeader.match(/<([^>]+)>\s*;\s*rel=["']?canonical["']?/i);
    if (hdrCanonicalMatch && d.canonical && hdrCanonicalMatch[1] !== d.canonical) {
      add('critical', 'Canonical', 'HTTP Link Canonical Conflicts with HTML Canonical', `HTTP header points to ${hdrCanonicalMatch[1]} while HTML points to ${d.canonical}.`, 'Keep only one consistent canonical target across HTTP headers and HTML.', null, hdrCanonicalMatch[1], d.canonical);
    } else if (!d.canonical) {
      const cleanUrl = d.url.split('?')[0];
      add('high', 'Canonical', 'Missing Canonical Tag', 'No <link rel="canonical"> found on this page, increasing duplicate-URL risk (UTM params, trailing slashes).', 'Add a self-referencing canonical tag in <head>.', null, '(missing)', cleanUrl, `<link rel="canonical" href="${cleanUrl}">`);
    } else {
      const cleanCur = d.url.split('#')[0].replace(/\/$/, '');
      const cleanCan = d.canonical.split('#')[0].replace(/\/$/, '');
      if (cleanCur !== cleanCan) {
        add('high', 'Canonical', 'Non-Self-Referencing Canonical', `Canonical points to a different URL (${trunc(d.canonical, 65)}).`, 'Verify this is intentional; otherwise update canonical to the current clean URL.', document.querySelector('link[rel="canonical"]'), d.canonical, d.url);
      }
    }

    // 3. Raw HTML vs Rendered DOM (JS Crawl Risk)
    if (raw) {
      if (!raw.h1First && d.h1First) {
        add('high', 'JS / SSR', 'H1 Is Client-Side JS Only', 'H1 is missing in raw server HTML and only appears after JavaScript executes.', 'Server-render (SSR/SSG) the H1 so Googlebot sees it in the first crawl wave.', d.h1Els[0], 'Raw: missing → Rendered: present', 'Present in Raw HTML');
      }
      if (!raw.canonical && d.canonical) {
        add('high', 'JS / SSR', 'Canonical Injected by JavaScript', 'Canonical tag is absent in raw HTML and only injected client-side.', 'Output <link rel="canonical"> directly in the initial server HTML.', null, 'Raw: missing', 'Present in Raw HTML');
      }
      if (raw.schemaCount === 0 && d.schemaCount > 0) {
        add('quick', 'JS / SSR', 'JSON-LD Schema Injected by JS Only', `${d.schemaCount} schema block(s) only appear after JS runs (0 in raw HTML).`, 'Render JSON-LD in raw HTML for faster, more reliable rich-result parsing.', null, `Raw: 0 → Rendered: ${d.schemaCount}`, 'Rendered in Raw HTML');
      }
      if (d.words >= 250 && raw.words < d.words * 0.35) {
        add('high', 'JS / SSR', 'High JavaScript Content Dependency', `Only ${raw.words} words in raw HTML vs ${d.words} words after JS (${Math.round((raw.words / Math.max(1, d.words)) * 100)}% SSR).`, 'Enable SSR/SSG or pre-rendering for primary body copy and internal links.', null, `Raw: ${raw.words}w / Rendered: ${d.words}w`, '>70% content in Raw HTML');
      }
    }

    // 4. Title, Meta, H1
    if (!d.title) {
      add('critical', 'On-Page', 'Missing Title Tag', 'Page has no <title> element.', 'Add a unique 50–60 character keyword-targeted title tag.', null, '(empty)', '50–60 chars', '<title>Primary Keyword | Brand Name</title>');
    } else if (d.title.length < 25 || d.title.length > 65) {
      add('quick', 'On-Page', `Title Length ${d.title.length < 25 ? 'Too Short' : 'Will Truncate in SERP'} (${d.title.length} chars)`, `"${trunc(d.title, 70)}"`, 'Aim for 50–60 characters so the full value proposition displays cleanly in Google.', null, `${d.title.length} chars`, '50–60 chars');
    }
    if (!d.metaDesc) {
      add('high', 'On-Page', 'Missing Meta Description', 'No meta description found; Google will auto-generate a snippet from body text.', 'Write a compelling 135–155 character meta description with primary keyword and CTA.', null, '(missing)', '135–155 chars', '<meta name="description" content="Concise 140-char value proposition and CTA.">');
    } else if (d.metaDesc.length > 165) {
      add('quick', 'On-Page', `Meta Description Too Long (${d.metaDesc.length} chars)`, 'Likely to truncate in Google search results.', 'Tighten to 135–155 characters with key value prop upfront.', null, `${d.metaDesc.length} chars`, '135–155 chars');
    }
    if (d.h1Count === 0) {
      add('high', 'On-Page', 'Missing H1 Heading', 'No <h1> element found on the page.', 'Add a single descriptive H1 matching the page topic and search intent.', null, '0 H1s', '1 H1');
    } else if (d.h1Count > 1) {
      add('quick', 'On-Page', `Multiple H1 Tags (${d.h1Count})`, 'Multiple H1 headings dilute primary topic hierarchy.', 'Keep one main H1 for the page headline and convert secondary ones to H2.', d.h1Els[1], `${d.h1Count} H1s`, '1 H1');
    }

    // 5. Core Web Vitals, DOM & Render-Blocking (Dev + SEO)
    if (st.cwv.lcpMs !== null) {
      const lcpEl = st.cwv.lcpEl;
      const isLazyLcp = lcpEl && lcpEl.tagName === 'IMG' && lcpEl.loading === 'lazy';
      if (isLazyLcp) {
        add('critical', 'CWV / LCP', 'Hero LCP Image Has loading="lazy"!', `Your LCP image (${formatMs(st.cwv.lcpMs)}) is lazy-loaded, directly delaying Largest Contentful Paint.`, 'Remove loading="lazy" from the hero image and add fetchpriority="high".', lcpEl, 'loading="lazy"', 'eager + fetchpriority="high"', '<img src="..." fetchpriority="high" decoding="async">');
      } else if (st.cwv.lcpMs > 2500) {
        add('high', 'CWV / LCP', `Slow LCP (${formatMs(st.cwv.lcpMs)})`, `LCP element <${lcpEl?.tagName?.toLowerCase() || 'unknown'}> exceeds Google's 2.5s "Good" threshold.`, 'Preload the LCP asset, serve WebP/AVIF at exact display dimensions, and defer render-blocking scripts.', lcpEl, formatMs(st.cwv.lcpMs), '< 2.50s');
      }
    }
    if (st.cwv.cls > 0.1) {
      add('high', 'CWV / CLS', `Layout Shift Exceeds Threshold (CLS ${st.cwv.cls.toFixed(3)})`, `${st.cwv.clsCount} layout shift(s) detected on page.`, 'Set explicit width/height or CSS aspect-ratio on images, ads, and dynamic banners.', null, st.cwv.cls.toFixed(3), '< 0.100');
    }
    const blockingJs = d.renderBlocking.filter((r) => r.kind === 'JS');
    if (blockingJs.length >= 2) {
      add('high', 'Dev / Perf', `${blockingJs.length} Render-Blocking <script> Tag(s) in <head>`, `Synchronous scripts in <head> pause HTML parsing before First Contentful Paint.`, 'Add defer or async to non-critical head scripts.', null, `${blockingJs.length} sync scripts`, '0 blocking JS', '<script src="..." defer></script>');
    }
    if (d.domNodeCount > 1800) {
      add('quick', 'Dev / Perf', `Large DOM Tree (${d.domNodeCount.toLocaleString()} nodes)`, 'Excessive DOM size increases memory usage, style recalculation time, and INP latency.', 'Virtualize long lists, prune hidden modals/DOM wrappers, and simplify nested containers.', null, `${d.domNodeCount} nodes`, '< 1,500 nodes');
    }

    // 6. Media, Schema, Links, Network, A11y & Security
    if (d.oversizedImages.length > 0) {
      const topImg = d.oversizedImages[0];
      add('quick', 'Media', `${d.oversizedImages.length} Oversized Image(s)`, `e.g. ${topImg.natW}×${topImg.natH}px served inside a ${topImg.renW}×${topImg.renH}px box.`, 'Resize/compress images to 1–2× display dimensions and serve WebP/AVIF.', topImg.el, `${topImg.natW}×${topImg.natH}px`, `~${topImg.renW * 2}×${topImg.renH * 2}px`);
    }
    if (d.missingAlt.length > 0) {
      add('quick', 'Media / A11y', `${d.missingAlt.length} Visible Image(s) Missing Alt Text`, 'Missing alt text hurts image SEO and screen-reader accessibility.', 'Add concise descriptive alt attributes to meaningful images (or alt="" for decorative ones).', d.missingAlt[0].el, `${d.missingAlt.length} missing`, '0 missing');
    }
    if (d.invalidSchemaCount > 0) {
      add('high', 'Schema', `${d.invalidSchemaCount} Invalid JSON-LD Block(s)`, 'Syntax error prevents Google from parsing structured data.', 'Validate and fix malformed JSON-LD syntax in the Meta & Schema tab.', null, `${d.invalidSchemaCount} invalid`, 'Valid JSON-LD');
    } else if (d.schemaCount === 0) {
      add('quick', 'Schema', 'No JSON-LD Structured Data Found', 'Missing structured data limits rich snippet eligibility (Organization, Breadcrumb, FAQ, Product).', 'Add valid JSON-LD matching the page template.', null, '0 blocks', '1+ valid schema');
    }
    if (d.nofollowInternal.length > 0) {
      add('quick', 'Links', `${d.nofollowInternal.length} Internal Link(s) Marked nofollow`, 'Nofollow on internal links wastes internal PageRank flow.', 'Remove rel="nofollow" from internal navigation/content links.', d.nofollowInternal[0].el, `${d.nofollowInternal.length} nofollow`, '0 internal nofollow');
    }
    if (d.failedAssets.length > 0) {
      add('high', 'Network', `${d.failedAssets.length} Failed Asset Request(s) (4xx/5xx)`, `e.g. HTTP ${d.failedAssets[0].status} on ${trunc(d.failedAssets[0].url, 60)}.`, 'Fix broken asset URLs or remove dead references.', null, `HTTP ${d.failedAssets[0].status}`, 'HTTP 200');
    }
    if (d.duplicateIds.length > 0) {
      add('quick', 'Dev / A11y', `${d.duplicateIds.length} Duplicate DOM ID(s) Found`, `e.g. #${d.duplicateIds[0].id} appears ${d.duplicateIds[0].count}×. Breaks label associations, anchor links, and JS selectors.`, 'Ensure every id attribute is unique across the document.', document.getElementById(d.duplicateIds[0].id), `#${d.duplicateIds[0].id} (${d.duplicateIds[0].count}×)`, 'Unique IDs');
    }
    if (!d.htmlLang) {
      add('quick', 'Dev / A11y', 'Missing <html lang> Attribute', 'Screen readers and search engines rely on lang to identify the primary document language.', 'Add a valid BCP 47 language attribute on the root element.', null, '(missing)', 'lang="en"', '<html lang="en">');
    }
    if (d.overflowEls.length > 0) {
      add('quick', 'Dev / Layout', `${d.overflowEls.length} Element(s) Overflow Viewport Horizontally`, `e.g. ${d.overflowEls[0].selector} extends +${d.overflowEls[0].excessPx}px past viewport width.`, 'Inspect width/min-width/padding rules or apply overflow-x: clip on the wrapper.', d.overflowEls[0].el, `+${d.overflowEls[0].excessPx}px`, '0px overflow');
    }
    if (st.rawFetch && location.protocol === 'https:' && !hdr['strict-transport-security']) {
      add('quick', 'Security', 'Missing HSTS Header', 'Strict-Transport-Security header not present on HTTPS response.', 'Add Strict-Transport-Security: max-age=31536000; includeSubDomains on your CDN/server.', null, '(missing)', 'HSTS enabled');
    }

    // 7. GA4 / GTM Duplicate Event Bugs
    if (st.ga.duplicates.length > 0) {
      add(
        'high',
        'Tracking',
        `Duplicate Analytics Event: ${st.ga.duplicates[0].name} (${st.ga.duplicates[0].count}×)`,
        'The same event fired multiple times on this page load — often caused by hardcoded gtag.js + GTM firing together.',
        'Remove duplicate gtag/GTM triggers so each event fires exactly once per action.',
        null,
        `${st.ga.duplicates[0].count} fires`,
        '1 fire'
      );
    }

    const order = { critical: 0, high: 1, quick: 2 };
    verdicts.sort((a, b) => order[a.severity] - order[b.severity]);
    st.verdicts = verdicts;
    st.healthScore = Math.max(0, Math.min(100, score));
  }

  // --- PerformanceObservers (Live CWV + GA4 Network Hits) ---
  function startObservers() {
    try {
      const nav = performance.getEntriesByType('navigation')?.[0];
      if (nav) st.cwv.ttfbMs = Math.max(0, nav.responseStart - nav.requestStart);
      const paints = performance.getEntriesByType('paint') || [];
      const fcp = paints.find((p) => p.name === 'first-contentful-paint');
      if (fcp) st.cwv.fcpMs = fcp.startTime;
    } catch {}

    const addObs = (type, cb) => {
      try {
        const obs = new PerformanceObserver((list) => cb(list.getEntries()));
        obs.observe({ type, buffered: true });
        st.observers.push(obs);
      } catch {}
    };

    addObs('largest-contentful-paint', (entries) => {
      const last = entries[entries.length - 1];
      if (last) {
        st.cwv.lcpMs = last.startTime;
        st.cwv.lcpEl = last.element || st.cwv.lcpEl;
        computeVerdicts();
        render();
      }
    });

    addObs('layout-shift', (entries) => {
      let changed = false;
      for (const e of entries) {
        if (!e.hadRecentInput) {
          st.cwv.cls += e.value || 0;
          st.cwv.clsCount++;
          changed = true;
        }
      }
      if (changed) {
        computeVerdicts();
        render();
      }
    });

    addObs('event', (entries) => {
      let changed = false;
      for (const e of entries) {
        if (e.duration && (st.cwv.inpMs === null || e.duration > st.cwv.inpMs)) {
          st.cwv.inpMs = e.duration;
          changed = true;
        }
      }
      if (changed) render();
    });

    const ingestResources = (entries) => {
      let changed = false;
      for (const r of entries) {
        const u = r.name || '';
        if (/google-analytics\.com\/(?:g\/collect|collect)|analytics\.google\.com\/g\/collect/i.test(u)) {
          try {
            const parsed = new URL(u);
            const en = parsed.searchParams.get('en') || 'hit';
            const tid = parsed.searchParams.get('tid') || '';
            if (tid && !st.ga.gaIds.includes(tid)) st.ga.gaIds.push(tid);
            const sig = `${Math.round(r.startTime)}:${en}:${tid}`;
            if (!st.ga.networkHits.some((h) => h.sig === sig)) {
              st.ga.networkHits.unshift({ sig, event: en, tid, status: r.responseStatus || 204, time: new Date().toLocaleTimeString() });
              if (st.ga.networkHits.length > 40) st.ga.networkHits.pop();
              changed = true;
            }
          } catch {}
        } else if (/googletagmanager\.com\/gtm\.js\?id=(GTM-[A-Z0-9]+)/i.test(u)) {
          const m = u.match(/id=(GTM-[A-Z0-9]+)/i);
          if (m && !st.ga.gtmIds.includes(m[1])) {
            st.ga.gtmIds.push(m[1]);
            changed = true;
          }
        }
      }
      if (changed) {
        recomputeDuplicateEvents();
        computeVerdicts();
        render();
      }
    };

    try {
      ingestResources(performance.getEntriesByType('resource') || []);
    } catch {}
    addObs('resource', ingestResources);
  }

  function recomputeDuplicateEvents() {
    const counts = new Map();
    for (const h of st.ga.networkHits) {
      if (!h.event) continue;
      counts.set(h.event, (counts.get(h.event) || 0) + 1);
    }
    const dups = [];
    for (const [name, count] of counts.entries()) {
      if (count >= 2 && ['page_view', 'generate_lead', 'purchase', 'sign_up', 'begin_checkout'].includes(name)) {
        dups.push({ name, count });
      }
    }
    st.ga.duplicates = dups;
  }

  function onWindowMessage(e) {
    if (e.source !== window || !e.data || !e.data.__cmdpalSeoBridge) return;
    const msg = e.data;
    if (msg.kind === 'init' || msg.kind === 'push') {
      if (Array.isArray(msg.gtmIds)) {
        for (const id of msg.gtmIds) if (id && !st.ga.gtmIds.includes(id)) st.ga.gtmIds.push(id);
      }
      if (Array.isArray(msg.events)) {
        for (const ev of msg.events) {
          st.ga.events.unshift(ev);
          if (st.ga.events.length > 50) st.ga.events.pop();
        }
      }
      render();
    }
  }
  window.addEventListener('message', onWindowMessage);
  window.postMessage({ __cmdpalSeoHello: true }, '*');

  // --- Fetch Raw HTML + Real HTTP Headers via background.js ---
  function fetchRawAndHeaders() {
    st.rawLoading = true;
    render();
    chrome.runtime.sendMessage({ type: 'CMDPAL_SEO_FETCH_RAW', url: location.href }, (res) => {
      st.rawLoading = false;
      if (chrome.runtime.lastError) {
        st.rawFetch = { error: chrome.runtime.lastError.message || 'Extension worker unavailable' };
        computeVerdicts();
        render();
        return;
      }
      if (res?.ok && res.data) {
        st.rawFetch = {
          ...res.data,
          parsed: parseRawHtml(res.data.html || '', res.data.finalUrl || location.href),
        };
        if (st.domAudit) {
          st.domAudit.techStack = detectTechStack(res.data.headers || {});
        }
      } else {
        st.rawFetch = { error: res?.error || 'Could not fetch raw HTML' };
      }
      computeVerdicts();
      render();
    });
  }

  // --- On-Page X-Ray Overlays & Locate Pulse ---
  function clearXray() {
    document.querySelectorAll(`.${XRAY_CLASS}`).forEach((el) => el.remove());
  }

  function addXrayBadge(el, text, bg, border) {
    if (!el || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const box = document.createElement('div');
    box.className = XRAY_CLASS;
    box.style.cssText = `
      position:absolute;left:${r.left + window.scrollX}px;top:${r.top + window.scrollY}px;
      width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:2147483640;
      border:2px solid ${border};border-radius:4px;box-sizing:border-box;
    `;
    const tag = document.createElement('span');
    tag.textContent = text;
    tag.style.cssText = `
      position:absolute;top:-1px;left:-1px;background:${bg};color:#fff;font:700 10px/1.2 system-ui,sans-serif;
      padding:2px 5px;border-radius:3px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);
    `;
    box.appendChild(tag);
    document.body.appendChild(box);
  }

  function applyXrayOverlays() {
    clearXray();
    const d = st.domAudit;
    if (!d) return;
    if (st.xray.lcp && st.cwv.lcpEl) {
      addXrayBadge(st.cwv.lcpEl, `LCP ${formatMs(st.cwv.lcpMs)}`, '#2563eb', '#60cdff');
    }
    if (st.xray.headings) {
      const colors = { H1: '#dc2626', H2: '#2563eb', H3: '#7c3aed', H4: '#059669', H5: '#d97706', H6: '#475569' };
      for (const h of d.headings.slice(0, 80)) {
        const c = colors[h.tag] || '#2563eb';
        addXrayBadge(h.el, h.tag, c, c);
      }
    }
    if (st.xray.images) {
      for (const im of d.missingAlt.slice(0, 50)) {
        addXrayBadge(im.el, 'NO ALT', '#dc2626', '#ef4444');
      }
      for (const im of d.oversizedImages.slice(0, 40)) {
        addXrayBadge(im.el, `OVERSIZED ${im.natW}×${im.natH}`, '#d97706', '#f59e0b');
      }
    }
    if (st.xray.links) {
      for (const lk of d.nofollowInternal.slice(0, 40)) {
        addXrayBadge(lk.el, 'INT NOFOLLOW', '#dc2626', '#ef4444');
      }
      for (const lk of d.emptyLinks.slice(0, 40)) {
        addXrayBadge(lk.el, 'EMPTY LINK', '#d97706', '#f59e0b');
      }
    }
    if (st.xray.landmarks) {
      for (const lm of d.landmarks.slice(0, 30)) {
        const role = lm.getAttribute('role') || lm.tagName.toLowerCase();
        addXrayBadge(lm, `<${role}>`, '#0d9488', '#14b8a6');
      }
    }
    if (st.xray.overflow) {
      for (const ov of d.overflowEls.slice(0, 25)) {
        addXrayBadge(ov.el, `OVERFLOW +${ov.excessPx}px`, '#e11d48', '#f43f5e');
      }
    }
  }

  function locateElement(el) {
    if (!el || !el.scrollIntoView) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      document.getElementById(PULSE_ID)?.remove();
      const r = el.getBoundingClientRect();
      const pulse = document.createElement('div');
      pulse.id = PULSE_ID;
      pulse.style.cssText = `
        position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;
        border:3px solid #3b6bff;border-radius:6px;background:rgba(59,107,255,0.16);
        box-shadow:0 0 0 6px rgba(96,205,255,0.32);pointer-events:none;z-index:2147483646;
        transition:opacity 0.4s ease;
      `;
      document.body.appendChild(pulse);
      setTimeout(() => { pulse.style.opacity = '0'; }, 1600);
      setTimeout(() => pulse.remove(), 2100);
    }, 260);
  }

  // --- Clipboard + Toast ---
  function copyToClipboard(text, label) {
    navigator.clipboard.writeText(text).then(() => showToast(`Copied ${label}`)).catch(() => showToast('Copy failed'));
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = shadow.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function buildAuditTsv() {
    const d = st.domAudit;
    const rows = [['Severity', 'Category', 'Issue', 'Cause', 'Recommended Fix', 'Actual', 'Expected', 'Selector', 'URL']];
    for (const v of st.verdicts) {
      rows.push([v.severity.toUpperCase(), v.category, v.title, v.cause, v.fix, v.actual, v.expected, v.selector, d?.url || location.href]);
    }
    return rows.map((r) => r.map((c) => String(c || '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
  }

  function buildAuditMarkdown() {
    const d = st.domAudit;
    const lines = [
      `# Smart Palette SEO & Dev Audit`,
      `- **URL:** ${d?.url || location.href}`,
      `- **Health Score:** ${st.healthScore}/100`,
      `- **Stack:** ${(d?.techStack || []).map((t) => t.name).join(', ') || 'Unknown'}`,
      `- **CWV:** LCP ${formatMs(st.cwv.lcpMs)} | CLS ${st.cwv.cls.toFixed(3)} | INP ${formatMs(st.cwv.inpMs)} | DOM ${d?.domNodeCount || 0} nodes`,
      ``,
      `## Prioritized Findings (${st.verdicts.length})`,
    ];
    if (st.verdicts.length === 0) {
      lines.push('- No critical or high-priority issues detected.');
    } else {
      for (const v of st.verdicts) {
        lines.push(`- **[${v.severity.toUpperCase()} · ${v.category}] ${v.title}**`);
        lines.push(`  - *Cause:* ${v.cause}`);
        lines.push(`  - *Fix:* ${v.fix}`);
        if (v.selector) lines.push(`  - *Selector:* \`${v.selector}\``);
      }
    }
    lines.push('', '_Generated by Smart Palette Inspector — Built by Revanna_');
    return lines.join('\n');
  }

  function buildFixTicket(v) {
    return [
      `### [${v.severity.toUpperCase()} — ${v.category}] ${v.title}`,
      `**Page:** ${location.href}`,
      v.selector ? `**Element:** \`${v.selector}\`` : null,
      v.actual ? `**Actual:** ${v.actual}` : null,
      v.expected ? `**Expected:** ${v.expected}` : null,
      `**Why it matters:** ${v.cause}`,
      `**Recommended Fix:** ${v.fix}`,
      v.code ? `\n\`\`\`html\n${v.code}\n\`\`\`` : null,
    ].filter(Boolean).join('\n');
  }

  function buildCurrentSnapshot() {
    const d = st.domAudit;
    const raw = st.rawFetch?.parsed;
    return {
      url: location.href,
      savedAt: Date.now(),
      title: d?.title || '',
      titleLen: d?.title?.length || 0,
      metaLen: d?.metaDesc?.length || 0,
      h1: d?.h1First || '',
      h1Count: d?.h1Count || 0,
      headingsCount: d?.headings?.length || 0,
      words: d?.words || 0,
      rawWords: raw?.words ?? null,
      domNodeCount: d?.domNodeCount || 0,
      internalLinks: d?.internalLinks || 0,
      externalLinks: d?.externalLinks || 0,
      schemaTypes: d?.schemaTypes || [],
      lcpMs: st.cwv.lcpMs,
      cls: st.cwv.cls,
      status: st.rawFetch?.status ?? null,
      xRobots: st.rawFetch?.headers?.['x-robots-tag'] || '',
      healthScore: st.healthScore,
    };
  }

  function formatDelta(cur, base, lowerIsBetter = false) {
    if (cur === null || base === null || cur === undefined || base === undefined) return '';
    const diff = cur - base;
    if (Math.abs(diff) < 0.001) return '';
    const improved = lowerIsBetter ? diff < 0 : diff > 0;
    const sign = diff > 0 ? '+' : '';
    const val = Number.isInteger(diff) ? `${sign}${diff}` : `${sign}${diff.toFixed(2)}`;
    return ` <span class="delta ${improved ? 'd-good' : 'd-bad'}">(${val})</span>`;
  }

  // --- Mount Shadow DOM Docked Drawer (Exact Smart Palette Acrylic Glass System) ---
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all:initial;position:fixed;top:0;right:0;height:100vh;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      :host {
        /* Exact Smart Palette Dark Acrylic tokens */
        --bg: linear-gradient(180deg, rgba(36, 36, 40, 0.78) 0%, rgba(22, 22, 26, 0.85) 100%);
        --bg-card: rgba(255, 255, 255, 0.05);
        --bg-card-hover: rgba(255, 255, 255, 0.088);
        --footer-bg: rgba(20, 20, 22, 0.52);
        --border: rgba(255, 255, 255, 0.12);
        --divider: rgba(255, 255, 255, 0.075);
        --fg: #ffffff;
        --fg2: rgba(255, 255, 255, 0.68);
        --fg3: rgba(255, 255, 255, 0.45);
        --accent: #60cdff;
        --accent-soft: rgba(96, 205, 255, 0.13);
        --accent-border: rgba(96, 205, 255, 0.28);
        --cobalt: #3b6bff;
        --cobalt-soft: rgba(59, 107, 255, 0.18);
        --cobalt-border: rgba(59, 107, 255, 0.36);
        --brand-mark-top: #f8fafc;
        --brand-mark-top-shade: #cbd5e1;
        --brand-mark-accent: #3b6bff;
        --brand-mark-accent-shade: #2448c7;
        --crit: #ff7b7b;
        --crit-bg: rgba(255, 123, 123, 0.15);
        --high: #fbbf24;
        --high-bg: rgba(251, 191, 36, 0.14);
        --ok: #34d399;
        --ok-bg: rgba(52, 211, 153, 0.14);
        --serp-bg: rgba(15, 17, 23, 0.65);
        --serp-title: #8ab4f8;
        --code-bg: rgba(0, 0, 0, 0.34);
        --shadow: inset 1px 0 0 rgba(255, 255, 255, 0.08), -14px 0 46px rgba(0, 0, 0, 0.62);
        font-family: "Segoe UI Variable Text", "Segoe UI", "Inter", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      }
      :host([data-theme="light"]) {
        /* Exact Smart Palette Light Acrylic tokens */
        --bg: linear-gradient(180deg, rgba(252, 253, 255, 0.78) 0%, rgba(244, 246, 251, 0.85) 100%);
        --bg-card: rgba(0, 0, 0, 0.036);
        --bg-card-hover: rgba(0, 0, 0, 0.068);
        --footer-bg: rgba(240, 242, 247, 0.62);
        --border: rgba(0, 0, 0, 0.10);
        --divider: rgba(0, 0, 0, 0.075);
        --fg: #1a1a1a;
        --fg2: rgba(0, 0, 0, 0.64);
        --fg3: rgba(0, 0, 0, 0.45);
        --accent: #005fb8;
        --accent-soft: rgba(0, 95, 184, 0.10);
        --accent-border: rgba(0, 95, 184, 0.26);
        --cobalt: #2563eb;
        --cobalt-soft: rgba(37, 99, 235, 0.11);
        --cobalt-border: rgba(37, 99, 235, 0.26);
        --brand-mark-top: #111827;
        --brand-mark-top-shade: #374151;
        --brand-mark-accent: #2563eb;
        --brand-mark-accent-shade: #1d4ed8;
        --crit: #d13438;
        --crit-bg: rgba(209, 52, 56, 0.11);
        --high: #b45309;
        --high-bg: rgba(217, 119, 6, 0.12);
        --ok: #047857;
        --ok-bg: rgba(16, 185, 129, 0.12);
        --serp-bg: rgba(255, 255, 255, 0.88);
        --serp-title: #1a0dab;
        --code-bg: rgba(15, 23, 42, 0.06);
        --shadow: inset 1px 0 0 rgba(255, 255, 255, 0.7), -12px 0 38px rgba(15, 23, 42, 0.18);
      }
      * { box-sizing: border-box; }
      .drawer {
        pointer-events: auto;
        width: 452px;
        max-width: 95vw;
        height: 100vh;
        background: var(--bg);
        backdrop-filter: blur(22px) saturate(165%) brightness(0.88);
        -webkit-backdrop-filter: blur(22px) saturate(165%) brightness(0.88);
        border-left: 1px solid var(--border);
        box-shadow: var(--shadow);
        color: var(--fg);
        display: flex;
        flex-direction: column;
        animation: slideIn 140ms cubic-bezier(0.16, 1, 0.3, 1);
        -webkit-font-smoothing: antialiased;
      }
      :host([data-theme="light"]) .drawer {
        backdrop-filter: blur(22px) saturate(185%) brightness(1.06);
        -webkit-backdrop-filter: blur(22px) saturate(185%) brightness(1.06);
      }
      @keyframes slideIn {
        from { transform: translateX(32px); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
      }
      .drawer.minimized { display: none; }
      .mini-pill {
        display: none;
        pointer-events: auto;
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: var(--bg);
        backdrop-filter: blur(24px) saturate(160%);
        -webkit-backdrop-filter: blur(24px) saturate(160%);
        color: var(--fg);
        border: 1px solid var(--border);
        border-radius: 999px;
        padding: 7px 13px 7px 10px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
        align-items: center;
        gap: 8px;
      }
      .mini-pill.show { display: inline-flex; }
      .mini-pill svg { width: 17px; height: 17px; display: block; }
      .hdr {
        padding: 11px 14px 10px;
        border-bottom: 1px solid var(--divider);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-shrink: 0;
      }
      .hdr-left { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1; }
      .brand-mark {
        width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;
        background: transparent; flex-shrink: 0;
      }
      .brand-mark svg { display: block; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.18)); }
      .hdr-title-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .hdr-title { font-size: 13.5px; font-weight: 700; letter-spacing: -0.01em; white-space: nowrap; }
      .hdr-pill {
        font-size: 10px; font-weight: 700; padding: 1.5px 6px; border-radius: 999px;
        background: var(--cobalt-soft); color: var(--accent); border: 1px solid var(--cobalt-border);
        letter-spacing: 0.02em; text-transform: uppercase; flex-shrink: 0;
      }
      .hdr-url { font-size: 11px; color: var(--fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 215px; margin-top: 1px; }
      .score-ring {
        min-width: 30px; height: 26px; padding: 0 7px; border-radius: 7px; display: inline-flex;
        align-items: center; justify-content: center; font-size: 12px; font-weight: 800; flex-shrink: 0;
      }
      .score-ok { background: var(--ok-bg); color: var(--ok); }
      .score-warn { background: var(--high-bg); color: var(--high); }
      .score-bad { background: var(--crit-bg); color: var(--crit); }
      .hdr-btns { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
      .icon-btn {
        background: var(--bg-card); color: var(--fg2); border: 1px solid var(--border);
        border-radius: 6px; height: 26px; padding: 0 7px; font-size: 11.5px; font-weight: 600;
        cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      }
      .icon-btn:hover { background: var(--bg-card-hover); color: var(--fg); border-color: var(--accent-border); }
      .tabs {
        display: flex; gap: 3px; padding: 7px 10px; border-bottom: 1px solid var(--divider);
        overflow-x: auto; flex-shrink: 0; scrollbar-width: none;
      }
      .tabs::-webkit-scrollbar { display: none; }
      .tab-btn {
        background: transparent; color: var(--fg2); border: 1px solid transparent;
        border-radius: 7px; padding: 5px 8.5px; font-size: 11.5px; font-weight: 600;
        cursor: pointer; white-space: nowrap; transition: background 0.12s, color 0.12s;
      }
      .tab-btn:hover { background: var(--bg-card); color: var(--fg); }
      .tab-btn.active {
        background: var(--accent-soft); border-color: var(--accent-border); color: var(--fg);
      }
      .body {
        flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
        padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 10px;
        transform: translateZ(0); will-change: scroll-position; contain: layout paint;
      }
      .body::-webkit-scrollbar { width: 6px; }
      .body::-webkit-scrollbar-thumb { background: var(--border); border-radius: 999px; }
      .ftr {
        padding: 8px 14px;
        border-top: 1px solid var(--divider);
        background: var(--footer-bg);
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 11px; color: var(--fg3); flex-shrink: 0;
      }
      .ftr-brand { display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--fg2); }
      .ftr-actions { display: flex; align-items: center; gap: 6px; }
      .kpi-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .kpi-row-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .kpi {
        background: var(--bg-card); border: 1px solid var(--border); border-radius: 9px; padding: 8px 9px;
      }
      .kpi-lbl { font-size: 10px; color: var(--fg3); text-transform: uppercase; letter-spacing: 0.04em; }
      .kpi-val { font-size: 14.5px; font-weight: 700; margin-top: 2px; }
      .filter-bar { display: flex; gap: 5px; flex-wrap: wrap; }
      .chip {
        background: var(--bg-card); color: var(--fg2); border: 1px solid var(--border);
        border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 600; cursor: pointer;
      }
      .chip:hover { background: var(--bg-card-hover); color: var(--fg); }
      .chip.active { background: var(--accent-soft); border-color: var(--accent-border); color: var(--fg); }
      .stack-wrap { display: flex; flex-wrap: wrap; gap: 5px; }
      .stack-tag {
        display: inline-flex; align-items: center; gap: 4px;
        background: var(--cobalt-soft); border: 1px solid var(--cobalt-border);
        color: var(--fg); border-radius: 6px; padding: 3px 7px; font-size: 11px; font-weight: 600;
      }
      .stack-cat { font-size: 9.5px; color: var(--fg3); text-transform: uppercase; }
      .card {
        background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px; padding: 10px 11px;
        display: flex; flex-direction: column; gap: 6px;
        content-visibility: auto; contain-intrinsic-size: auto 96px;
      }
      .card-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .badge {
        font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px; text-transform: uppercase;
      }
      .b-critical { background: var(--crit-bg); color: var(--crit); }
      .b-high { background: var(--high-bg); color: var(--high); }
      .b-quick { background: var(--bg-card-hover); color: var(--fg2); }
      .b-ok { background: var(--ok-bg); color: var(--ok); }
      .card-title { font-size: 12.5px; font-weight: 700; line-height: 1.3; }
      .card-desc { font-size: 11.5px; color: var(--fg2); line-height: 1.4; word-break: break-word; }
      .card-fix {
        font-size: 11.5px; color: var(--fg); background: var(--accent-soft);
        border-left: 2px solid var(--accent); padding: 5px 8px; border-radius: 4px; line-height: 1.38;
      }
      .card-actions { display: flex; gap: 6px; margin-top: 2px; flex-wrap: wrap; }
      .btn-sm {
        background: var(--bg-card-hover); color: var(--fg); border: 1px solid var(--border);
        border-radius: 6px; padding: 3.5px 8.5px; font-size: 11px; font-weight: 600; cursor: pointer;
        text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
      }
      .btn-sm:hover { border-color: var(--accent); color: var(--accent); }
      .tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
      .tbl th, .tbl td { text-align: left; padding: 6px 6px; border-bottom: 1px solid var(--divider); vertical-align: top; word-break: break-word; }
      .tbl th { color: var(--fg3); font-weight: 600; font-size: 10px; text-transform: uppercase; }
      .tbl tr:last-child td, .tbl tr:last-child th { border-bottom: none; }
      .toggle-row {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        background: var(--bg-card); border: 1px solid var(--border); border-radius: 9px; padding: 9px 11px; cursor: pointer;
      }
      .toggle-row:hover { background: var(--bg-card-hover); }
      .switch {
        width: 34px; height: 19px; border-radius: 999px; background: var(--border); position: relative; flex-shrink: 0; transition: background 0.15s;
      }
      .switch.on { background: var(--cobalt); }
      .switch::after {
        content: ""; position: absolute; width: 13px; height: 13px; border-radius: 50%; background: #fff;
        top: 3px; left: 3px; transition: transform 0.15s;
      }
      .switch.on::after { transform: translateX(15px); }
      .sec-lbl { font-size: 10.5px; font-weight: 700; color: var(--fg3); text-transform: uppercase; letter-spacing: 0.05em; margin-top: 2px; }
      .mono { font-family: "Cascadia Code", Consolas, ui-monospace, monospace; font-size: 11px; }
      .serp-box {
        background: var(--serp-bg); border: 1px solid var(--border); border-radius: 9px; padding: 10px 12px;
        display: flex; flex-direction: column; gap: 3px;
      }
      .serp-url { font-size: 11px; color: var(--fg2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .serp-title { font-size: 15px; font-weight: 600; color: var(--serp-title); line-height: 1.28; }
      .serp-desc { font-size: 12px; color: var(--fg2); line-height: 1.42; }
      .h-row {
        display: flex; align-items: baseline; gap: 6px; padding: 4px 6px; border-radius: 6px;
        cursor: pointer; font-size: 11.5px;
      }
      .h-row:hover { background: var(--bg-card-hover); }
      .h-tag {
        font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px;
        background: var(--cobalt-soft); color: var(--accent); flex-shrink: 0;
      }
      .h-skip { font-size: 9.5px; color: var(--high); font-weight: 700; }
      pre.code-box {
        margin: 0; padding: 8px; border-radius: 7px; background: var(--code-bg); border: 1px solid var(--divider);
        font-family: "Cascadia Code", Consolas, ui-monospace, monospace; font-size: 10.5px; line-height: 1.4;
        color: var(--fg2); max-height: 180px; overflow: auto; white-space: pre-wrap; word-break: break-word;
      }
      .delta { font-size: 10.5px; font-weight: 700; }
      .d-good { color: var(--ok); }
      .d-bad { color: var(--crit); }
      .toast {
        position: fixed; bottom: 48px; right: 24px; background: #18181b; color: #fff;
        border: 1px solid rgba(255,255,255,0.16); padding: 7px 12px; border-radius: 8px;
        font-size: 12px; font-weight: 600; opacity: 0; pointer-events: none; transition: opacity 0.15s; z-index: 99;
      }
      .toast.show { opacity: 1; }
    </style>

    <div class="drawer" id="drawer">
      <div class="hdr">
        <div class="hdr-left">
          <div class="brand-mark" title="Smart Palette — Built by Revanna">${BRAND_SVG}</div>
          <div style="min-width:0;flex:1;">
            <div class="hdr-title-row">
              <div class="hdr-title">Smart Palette</div>
              <span class="hdr-pill">Inspector</span>
              <div class="score-ring score-ok" id="scoreRing" title="SEO & Dev Health Score">—</div>
            </div>
            <div class="hdr-url" id="hdrUrl"></div>
          </div>
        </div>
        <div class="hdr-btns">
          <button class="icon-btn" id="btnTheme" title="Switch Dark / Light theme">☀</button>
          <button class="icon-btn" id="btnRescan" title="Re-scan current page">↻</button>
          <button class="icon-btn" id="btnCopyMd" title="Copy full Markdown audit report">MD</button>
          <button class="icon-btn" id="btnMin" title="Minimize">–</button>
          <button class="icon-btn" id="btnClose" title="Close Inspector (0 MB RAM)">×</button>
        </div>
      </div>
      <div class="tabs" id="tabBar">
        <button class="tab-btn active" data-tab="verdicts">Verdicts</button>
        <button class="tab-btn" data-tab="jsdiff">HTML &amp; Stack</button>
        <button class="tab-btn" data-tab="meta">Meta &amp; Schema</button>
        <button class="tab-btn" data-tab="cwv">CWV &amp; Assets</button>
        <button class="tab-btn" data-tab="ga4">Tracking</button>
        <button class="tab-btn" data-tab="xray">X-Ray &amp; A11y</button>
        <button class="tab-btn" data-tab="compare">Compare</button>
      </div>
      <div class="body" id="body"></div>
      <div class="ftr">
        <div class="ftr-brand">Smart Palette • Built by Revanna</div>
        <div class="ftr-actions">
          <button class="btn-sm" id="btnCopyTsv" title="Copy audit as Google Sheets TSV">Copy TSV</button>
        </div>
      </div>
      <div class="toast" id="toast"></div>
    </div>
    <button class="mini-pill" id="miniPill">${BRAND_SVG} <span>Smart Palette</span> <span id="miniScore" class="score-ring score-ok" style="height:20px;font-size:11px;"></span></button>
  `;

  document.documentElement.appendChild(host);

  function applyDrawerTheme() {
    host.setAttribute('data-theme', st.theme);
    const btnTheme = shadow.getElementById('btnTheme');
    if (btnTheme) btnTheme.textContent = st.theme === 'dark' ? '☀' : '☾';
  }

  function closeInspector() {
    clearXray();
    document.getElementById(PULSE_ID)?.remove();
    for (const obs of st.observers) {
      try { obs.disconnect(); } catch {}
    }
    st.observers = [];
    window.removeEventListener('message', onWindowMessage);
    window.postMessage({ __cmdpalSeoTeardown: true }, '*');
    host.remove();
  }

  host.addEventListener('cmdpal-seo-close', closeInspector);

  // Wire header & footer controls
  shadow.getElementById('btnClose').addEventListener('click', closeInspector);
  shadow.getElementById('btnTheme').addEventListener('click', () => {
    st.theme = st.theme === 'dark' ? 'light' : 'dark';
    applyDrawerTheme();
    chrome.storage?.local?.set({ cmdpalThemeMode: st.theme }).catch(() => {});
  });
  shadow.getElementById('btnMin').addEventListener('click', () => {
    st.minimized = true;
    shadow.getElementById('drawer').classList.add('minimized');
    shadow.getElementById('miniPill').classList.add('show');
  });
  shadow.getElementById('miniPill').addEventListener('click', () => {
    st.minimized = false;
    shadow.getElementById('drawer').classList.remove('minimized');
    shadow.getElementById('miniPill').classList.remove('show');
  });
  shadow.getElementById('btnRescan').addEventListener('click', () => {
    st.domAudit = extractRenderedDom();
    fetchRawAndHeaders();
    computeVerdicts();
    applyXrayOverlays();
    render();
    showToast('Page re-scanned');
  });
  shadow.getElementById('btnCopyMd').addEventListener('click', () => {
    copyToClipboard(buildAuditMarkdown(), 'Markdown Report');
  });
  shadow.getElementById('btnCopyTsv').addEventListener('click', () => {
    copyToClipboard(buildAuditTsv(), 'Sheets TSV');
  });
  shadow.getElementById('tabBar').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    st.tab = btn.dataset.tab;
    shadow.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === st.tab));
    render();
  });

  // --- Render Active Tab ---
  function render() {
    const d = st.domAudit;
    const scoreCls = st.healthScore >= 80 ? 'score-ok' : st.healthScore >= 55 ? 'score-warn' : 'score-bad';
    const scoreRing = shadow.getElementById('scoreRing');
    const hdrUrl = shadow.getElementById('hdrUrl');
    const miniScore = shadow.getElementById('miniScore');
    if (scoreRing) {
      scoreRing.textContent = String(st.healthScore);
      scoreRing.className = `score-ring ${scoreCls}`;
    }
    if (miniScore) {
      miniScore.textContent = String(st.healthScore);
      miniScore.className = `score-ring ${scoreCls}`;
    }
    if (hdrUrl) hdrUrl.textContent = location.hostname + location.pathname;

    const body = shadow.getElementById('body');
    if (!body || !d) return;

    // TAB 1: VERDICTS
    if (st.tab === 'verdicts') {
      const crit = st.verdicts.filter((v) => v.severity === 'critical').length;
      const high = st.verdicts.filter((v) => v.severity === 'high').length;
      const quick = st.verdicts.filter((v) => v.severity === 'quick').length;
      const visible = st.sevFilter === 'all' ? st.verdicts : st.verdicts.filter((v) => v.severity === st.sevFilter);

      body.innerHTML = `
        <div class="kpi-row">
          <div class="kpi"><div class="kpi-lbl">Critical</div><div class="kpi-val" style="color:var(--crit)">${crit}</div></div>
          <div class="kpi"><div class="kpi-lbl">High</div><div class="kpi-val" style="color:var(--high)">${high}</div></div>
          <div class="kpi"><div class="kpi-lbl">Quick Wins</div><div class="kpi-val">${quick}</div></div>
        </div>
        <div class="filter-bar">
          <button class="chip ${st.sevFilter === 'all' ? 'active' : ''}" data-sev="all">All (${st.verdicts.length})</button>
          <button class="chip ${st.sevFilter === 'critical' ? 'active' : ''}" data-sev="critical">Critical (${crit})</button>
          <button class="chip ${st.sevFilter === 'high' ? 'active' : ''}" data-sev="high">High (${high})</button>
          <button class="chip ${st.sevFilter === 'quick' ? 'active' : ''}" data-sev="quick">Quick (${quick})</button>
        </div>
        ${visible.length === 0 ? `<div class="card"><div class="card-title" style="color:var(--ok)">✓ No issues in this view</div><div class="card-desc">Indexability, canonical, headings, CWV, schema, and DOM checks look clean.</div></div>` : ''}
        ${visible.map((v) => {
          const origIdx = st.verdicts.indexOf(v);
          return `
          <div class="card">
            <div class="card-top">
              <span class="badge b-${v.severity}">${v.severity}</span>
              <span style="font-size:10.5px;color:var(--fg3);font-weight:600;">${esc(v.category)}</span>
            </div>
            <div class="card-title">${esc(v.title)}</div>
            <div class="card-desc">${esc(v.cause)}</div>
            <div class="card-fix"><strong>Fix:</strong> ${esc(v.fix)}</div>
            <div class="card-actions">
              ${v.el ? `<button class="btn-sm" data-loc="${origIdx}">Locate</button>` : ''}
              <button class="btn-sm" data-ticket="${origIdx}">Copy Fix Ticket</button>
              ${v.code ? `<button class="btn-sm" data-code="${origIdx}">Copy Snippet</button>` : ''}
            </div>
          </div>`;
        }).join('')}
      `;
      body.querySelectorAll('[data-sev]').forEach((b) =>
        b.addEventListener('click', () => {
          st.sevFilter = b.dataset.sev;
          render();
        })
      );
      body.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => locateElement(st.verdicts[Number(b.dataset.loc)]?.el)));
      body.querySelectorAll('[data-ticket]').forEach((b) => b.addEventListener('click', () => copyToClipboard(buildFixTicket(st.verdicts[Number(b.dataset.ticket)]), 'Dev Fix Ticket')));
      body.querySelectorAll('[data-code]').forEach((b) => b.addEventListener('click', () => copyToClipboard(st.verdicts[Number(b.dataset.code)]?.code || '', 'Code Snippet')));
      return;
    }

    // TAB 2: HTML & STACK (Raw vs JS + Headers + Tech Stack)
    if (st.tab === 'jsdiff') {
      const raw = st.rawFetch?.parsed;
      const hdr = st.rawFetch?.headers || {};
      const status = st.rawFetch?.status;
      const ssrPct = raw && d.words > 0 ? Math.min(100, Math.round((raw.words / d.words) * 100)) : null;
      const riskLabel = !raw ? (st.rawLoading ? 'Checking…' : 'Unavailable') : ssrPct >= 70 && (raw.h1First || !d.h1First) ? 'Safe SSR' : ssrPct >= 35 ? 'Partial CSR' : 'High JS Crawl Risk';
      const riskCls = riskLabel === 'Safe SSR' ? 'b-ok' : riskLabel === 'Partial CSR' ? 'b-high' : 'b-critical';
      const origin = location.origin;

      body.innerHTML = `
        <div class="card">
          <div class="card-top">
            <div class="card-title">Detected Tech Stack</div>
            <span style="font-size:10.5px;color:var(--fg3);">${d.techStack.length} detected</span>
          </div>
          ${d.techStack.length ? `
            <div class="stack-wrap">
              ${d.techStack.map((t) => `<span class="stack-tag">${esc(t.name)} <span class="stack-cat">${esc(t.cat)}</span></span>`).join('')}
            </div>
          ` : '<div class="card-desc">No major framework or CMS fingerprints detected.</div>'}
          <div class="card-actions" style="margin-top:4px;">
            <a class="btn-sm" href="${esc(origin)}/robots.txt" target="_blank" rel="noopener">Open robots.txt ↗</a>
            <a class="btn-sm" href="${esc(origin)}/sitemap.xml" target="_blank" rel="noopener">Open sitemap.xml ↗</a>
          </div>
        </div>

        <div class="card">
          <div class="card-top">
            <div class="card-title">HTTP, Indexability &amp; Security Headers</div>
            <span class="badge ${riskCls}">${esc(riskLabel)}</span>
          </div>
          <table class="tbl">
            <tr><th>Status</th><td class="mono">${status ? `HTTP ${status}${st.rawFetch.redirected ? ' (Redirected)' : ''}` : (st.rawLoading ? 'Fetching…' : esc(st.rawFetch?.error || '—'))}</td></tr>
            <tr><th>TTFB / Enc</th><td class="mono">${st.rawFetch?.ttfbMs ? formatMs(st.rawFetch.ttfbMs) : formatMs(st.cwv.ttfbMs)} · ${esc(hdr['content-encoding'] || 'uncompressed/unknown')}</td></tr>
            <tr><th>X-Robots-Tag</th><td class="mono">${esc(hdr['x-robots-tag'] || '(none)')}</td></tr>
            <tr><th>Link Header</th><td class="mono">${esc(trunc(hdr['link'] || '(none)', 70))}</td></tr>
            <tr><th>Cache / Server</th><td class="mono">${esc(trunc(hdr['cache-control'] || '—', 32))} · ${esc(hdr['server'] || '—')}</td></tr>
            <tr><th>HSTS / CSP</th><td class="mono">${hdr['strict-transport-security'] ? 'HSTS ✓' : 'No HSTS'} · ${hdr['content-security-policy'] ? 'CSP ✓' : 'No CSP'}</td></tr>
          </table>
        </div>

        <div class="sec-lbl">Raw Server HTML vs. Rendered DOM</div>
        <div class="card" style="padding:6px 8px;">
          <table class="tbl">
            <thead><tr><th>Signal</th><th>Raw HTML</th><th>Rendered DOM</th></tr></thead>
            <tbody>
              <tr><td>Title</td><td>${esc(trunc(raw?.title || '—', 34))}</td><td>${esc(trunc(d.title || '—', 34))}</td></tr>
              <tr><td>H1</td><td>${esc(trunc(raw?.h1First || '(missing)', 34))}</td><td>${esc(trunc(d.h1First || '(missing)', 34))}</td></tr>
              <tr><td>Canonical</td><td class="mono">${esc(trunc(raw?.canonical || '(missing)', 32))}</td><td class="mono">${esc(trunc(d.canonical || '(missing)', 32))}</td></tr>
              <tr><td>Words</td><td class="mono">${raw ? raw.words : '—'}</td><td class="mono">${d.words}${ssrPct !== null ? ` (${ssrPct}% SSR)` : ''}</td></tr>
              <tr><td>Int. Links</td><td class="mono">${raw ? raw.internalLinks : '—'}</td><td class="mono">${d.internalLinks}</td></tr>
              <tr><td>JSON-LD</td><td class="mono">${raw ? raw.schemaCount : '—'}</td><td class="mono">${d.schemaCount}</td></tr>
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    // TAB 3: META & SCHEMA (NEW: SERP Preview + OG/Hreflang + Heading Tree + JSON-LD Viewer)
    if (st.tab === 'meta') {
      const tLen = d.title.length;
      const mLen = d.metaDesc.length;
      const tBadge = tLen >= 30 && tLen <= 60 ? 'b-ok' : tLen === 0 ? 'b-critical' : 'b-high';
      const mBadge = mLen >= 110 && mLen <= 160 ? 'b-ok' : mLen === 0 ? 'b-high' : 'b-quick';

      body.innerHTML = `
        <div class="sec-lbl">Live Google SERP Preview</div>
        <div class="serp-box">
          <div class="serp-url">${esc(location.origin + location.pathname)}</div>
          <div class="serp-title">${esc(trunc(d.title || '(Missing Title Tag)', 65))}</div>
          <div class="serp-desc">${esc(trunc(d.metaDesc || 'No meta description set — Google will auto-extract a snippet from the page body.', 160))}</div>
          <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap;">
            <span class="badge ${tBadge}">Title: ${tLen} chars</span>
            <span class="badge ${mBadge}">Meta: ${mLen} chars</span>
            <span class="badge ${d.canonical ? 'b-ok' : 'b-high'}">Canonical: ${d.canonical ? 'Set' : 'Missing'}</span>
          </div>
        </div>

        <div class="card" style="padding:7px 9px;">
          <div class="card-title">Open Graph, Twitter &amp; Hreflang</div>
          <table class="tbl">
            <tr><th>og:title</th><td>${esc(trunc(d.og.title || '(missing)', 52))}</td></tr>
            <tr><th>og:image</th><td class="mono">${esc(trunc(d.og.image || '(missing)', 48))}</td></tr>
            <tr><th>twitter:card</th><td class="mono">${esc(d.og.twitterCard || '(missing)')}</td></tr>
            <tr><th>Hreflang</th><td class="mono">${d.hreflangs.length ? esc(d.hreflangs.map((h) => h.lang).slice(0, 8).join(', ')) : '(none)'}</td></tr>
          </table>
        </div>

        <div class="sec-lbl">JSON-LD Structured Data (${d.schemaBlocks.length})</div>
        ${d.schemaBlocks.length === 0 ? '<div class="card"><div class="card-desc">No JSON-LD blocks found on this page.</div></div>' : d.schemaBlocks.map((sb, i) => `
          <div class="card">
            <div class="card-top">
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                ${sb.types.map((t) => `<span class="badge ${sb.valid ? 'b-ok' : 'b-critical'}">${esc(t)}</span>`).join('')}
              </div>
              <button class="btn-sm" data-copy-schema="${i}">Copy JSON</button>
            </div>
            ${sb.error ? `<div class="card-desc" style="color:var(--crit)">${esc(sb.error)}</div>` : ''}
            <pre class="code-box">${esc(sb.pretty.slice(0, 1800))}${sb.pretty.length > 1800 ? '\n… (click Copy JSON for full block)' : ''}</pre>
          </div>
        `).join('')}

        <div class="sec-lbl">Heading Outline (${d.headings.length} headings · ${d.headingSkips} skip${d.headingSkips === 1 ? '' : 's'})</div>
        <div class="card" style="padding:6px 6px;gap:2px;">
          ${d.headings.length === 0 ? '<div class="card-desc" style="padding:4px;">No headings found.</div>' : d.headings.slice(0, 60).map((h, i) => `
            <div class="h-row" data-hidx="${i}" style="padding-left:${6 + (h.level - 1) * 12}px;">
              <span class="h-tag">${h.tag}</span>
              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(h.text || '(empty)')}</span>
              ${h.skipped ? '<span class="h-skip">SKIP</span>' : ''}
            </div>
          `).join('')}
        </div>
      `;
      body.querySelectorAll('[data-copy-schema]').forEach((b) =>
        b.addEventListener('click', () => copyToClipboard(d.schemaBlocks[Number(b.dataset.copySchema)]?.pretty || '', 'JSON-LD'))
      );
      body.querySelectorAll('[data-hidx]').forEach((row) =>
        row.addEventListener('click', () => locateElement(d.headings[Number(row.dataset.hidx)]?.el))
      );
      return;
    }

    // TAB 4: CWV & ASSETS
    if (st.tab === 'cwv') {
      const lcpColor = st.cwv.lcpMs === null ? '' : st.cwv.lcpMs <= 2500 ? 'var(--ok)' : st.cwv.lcpMs <= 4000 ? 'var(--high)' : 'var(--crit)';
      const clsColor = st.cwv.cls <= 0.1 ? 'var(--ok)' : st.cwv.cls <= 0.25 ? 'var(--high)' : 'var(--crit)';
      const inpColor = st.cwv.inpMs === null ? '' : st.cwv.inpMs <= 200 ? 'var(--ok)' : st.cwv.inpMs <= 500 ? 'var(--high)' : 'var(--crit)';
      const lcpEl = st.cwv.lcpEl;

      body.innerHTML = `
        <div class="kpi-row">
          <div class="kpi"><div class="kpi-lbl">LCP</div><div class="kpi-val" style="color:${lcpColor}">${formatMs(st.cwv.lcpMs)}</div></div>
          <div class="kpi"><div class="kpi-lbl">CLS</div><div class="kpi-val" style="color:${clsColor}">${st.cwv.cls.toFixed(3)}</div></div>
          <div class="kpi"><div class="kpi-lbl">INP</div><div class="kpi-val" style="color:${inpColor}">${formatMs(st.cwv.inpMs)}</div></div>
        </div>
        <div class="kpi-row-4">
          <div class="kpi"><div class="kpi-lbl">FCP</div><div class="kpi-val" style="font-size:12.5px;">${formatMs(st.cwv.fcpMs)}</div></div>
          <div class="kpi"><div class="kpi-lbl">DOM</div><div class="kpi-val" style="font-size:12.5px;color:${d.domNodeCount > 1800 ? 'var(--high)' : ''}">${d.domNodeCount}</div></div>
          <div class="kpi"><div class="kpi-lbl">Scripts</div><div class="kpi-val" style="font-size:12.5px;">${d.totalScripts}</div></div>
          <div class="kpi"><div class="kpi-lbl">4xx/5xx</div><div class="kpi-val" style="font-size:12.5px;color:${d.failedAssets.length ? 'var(--crit)' : 'var(--ok)'}">${d.failedAssets.length}</div></div>
        </div>
        <div class="card">
          <div class="card-title">LCP Hero Element</div>
          ${lcpEl ? `
            <div class="card-desc mono">&lt;${esc(lcpEl.tagName.toLowerCase())}&gt; ${esc(trunc(getCssSelector(lcpEl), 60))}</div>
            ${lcpEl.tagName === 'IMG' ? `<div class="card-desc">Natural: ${lcpEl.naturalWidth}×${lcpEl.naturalHeight}px · loading="${esc(lcpEl.loading || 'eager')}" · fetchpriority="${esc(lcpEl.getAttribute('fetchpriority') || 'auto')}"</div>` : ''}
            <div class="card-actions"><button class="btn-sm" id="btnLocateLcp">Locate LCP Element</button></div>
          ` : '<div class="card-desc">Scroll or interact to capture LCP element.</div>'}
        </div>
        <div class="sec-lbl">Render-Blocking Head Assets (${d.renderBlocking.length})</div>
        ${d.renderBlocking.length === 0 ? '<div class="card"><div class="card-desc" style="color:var(--ok)">No synchronous render-blocking scripts or stylesheets in &lt;head&gt;.</div></div>' : `
          <div class="card" style="padding:6px 8px;">
            <table class="tbl">
              <thead><tr><th>Type</th><th>Resource</th></tr></thead>
              <tbody>
                ${d.renderBlocking.slice(0, 12).map((rb) => `<tr><td><span class="badge ${rb.kind === 'JS' ? 'b-high' : 'b-quick'}">${rb.kind}</span></td><td class="mono">${esc(trunc(rb.url.split('/').pop() || rb.url, 46))}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        `}
        ${d.failedAssets.length ? `
          <div class="sec-lbl">Failed Requests (${d.failedAssets.length})</div>
          <div class="card" style="padding:6px 8px;">
            <table class="tbl">
              <thead><tr><th>HTTP</th><th>URL</th></tr></thead>
              <tbody>
                ${d.failedAssets.slice(0, 10).map((f) => `<tr><td><span class="badge b-critical">${f.status}</span></td><td class="mono">${esc(trunc(f.url, 46))}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
        <div class="sec-lbl">Oversized Images (${d.oversizedImages.length}) · Missing Alt (${d.missingAlt.length})</div>
        ${d.oversizedImages.length === 0 && d.missingAlt.length === 0 ? '<div class="card"><div class="card-desc" style="color:var(--ok)">All visible images are sized well and have alt text.</div></div>' : ''}
        ${d.oversizedImages.slice(0, 8).map((im, i) => `
          <div class="card">
            <div class="card-desc mono">${esc(trunc(im.src.split('/').pop() || im.src, 52))}</div>
            <div class="card-desc">Natural <strong>${im.natW}×${im.natH}</strong> → Rendered <strong>${im.renW}×${im.renH}</strong></div>
            <div class="card-actions"><button class="btn-sm" data-oimg="${i}">Locate</button></div>
          </div>
        `).join('')}
        ${d.missingAlt.slice(0, 8).map((im, i) => `
          <div class="card">
            <div class="card-desc mono">Missing alt: ${esc(trunc(im.src.split('/').pop() || im.src, 48))} (${im.w}×${im.h}px)</div>
            <div class="card-actions"><button class="btn-sm" data-malt="${i}">Locate</button></div>
          </div>
        `).join('')}
      `;
      body.querySelector('#btnLocateLcp')?.addEventListener('click', () => locateElement(st.cwv.lcpEl));
      body.querySelectorAll('[data-oimg]').forEach((b) => b.addEventListener('click', () => locateElement(d.oversizedImages[Number(b.dataset.oimg)]?.el)));
      body.querySelectorAll('[data-malt]').forEach((b) => b.addEventListener('click', () => locateElement(d.missingAlt[Number(b.dataset.malt)]?.el)));
      return;
    }

    // TAB 5: TRACKING (GA4 / GTM / Pixels + dataLayer)
    if (st.tab === 'ga4') {
      body.innerHTML = `
        <div class="card">
          <div class="card-title">Detected Tracking &amp; Pixels</div>
          <div class="card-desc"><strong>GA4 IDs:</strong> <span class="mono">${esc(st.ga.gaIds.join(', ') || 'None detected yet')}</span></div>
          <div class="card-desc"><strong>GTM IDs:</strong> <span class="mono">${esc(st.ga.gtmIds.join(', ') || 'None detected')}</span></div>
          <div class="card-desc"><strong>Other Pixels:</strong> <span class="mono">${esc(st.ga.pixels.join(', ') || 'None detected')}</span></div>
          ${st.ga.duplicates.length ? `<div class="card-fix" style="border-color:var(--crit);background:var(--crit-bg);"><strong>Duplicate Warning:</strong> ${st.ga.duplicates.map((x) => `${esc(x.name)} (${x.count}×)`).join(', ')}</div>` : ''}
        </div>
        <div class="sec-lbl">Live GA4 Network Hits (${st.ga.networkHits.length})</div>
        ${st.ga.networkHits.length === 0 ? '<div class="card"><div class="card-desc">No GA4 g/collect hits captured yet. Click buttons or reload to see live hits.</div></div>' : `
          <div class="card" style="padding:6px 8px;">
            <table class="tbl">
              <thead><tr><th>Event</th><th>Measurement ID</th><th>Time</th></tr></thead>
              <tbody>
                ${st.ga.networkHits.slice(0, 20).map((h) => `<tr><td class="mono"><strong>${esc(h.event)}</strong></td><td class="mono">${esc(h.tid || '—')}</td><td class="mono">${esc(h.time)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        `}
        <div class="sec-lbl">dataLayer Events (${st.ga.events.length})</div>
        ${st.ga.events.length === 0 ? '<div class="card"><div class="card-desc">No dataLayer pushes seen yet. Interact with forms or buttons to watch live pushes.</div></div>' : st.ga.events.slice(0, 20).map((ev, i) => `
          <div class="card">
            <div class="card-top">
              <strong class="mono">${esc(ev.name)}</strong>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="mono" style="color:var(--fg3)">${esc(ev.time)}</span>
                <button class="btn-sm" data-dlcopy="${i}">Copy</button>
              </div>
            </div>
            ${ev.preview ? `<div class="card-desc mono">${esc(trunc(ev.preview, 120))}</div>` : ''}
          </div>
        `).join('')}
      `;
      body.querySelectorAll('[data-dlcopy]').forEach((b) =>
        b.addEventListener('click', () => {
          const ev = st.ga.events[Number(b.dataset.dlcopy)];
          copyToClipboard(ev?.preview || JSON.stringify(ev, null, 2), 'dataLayer Event');
        })
      );
      return;
    }

    // TAB 6: X-RAY & A11Y
    if (st.tab === 'xray') {
      const toggles = [
        { key: 'lcp', title: 'LCP Hero Element Box', desc: 'Cobalt/cyan outline + timing badge on the exact Largest Contentful Paint element.' },
        { key: 'headings', title: 'Heading Hierarchy (H1–H6)', desc: 'Color-coded H1–H6 badges painted on every heading across the page.' },
        { key: 'images', title: 'Missing Alt & Oversized Images', desc: 'Red outline on missing-alt images, amber badge on oversized images.' },
        { key: 'links', title: 'Internal Nofollow & Empty Links', desc: 'Highlights internal nofollow links and broken/empty # links.' },
        { key: 'landmarks', title: 'Semantic Landmarks (<main>, <nav>)', desc: 'Outlines header, nav, main, aside, and footer regions for structure & A11y QA.' },
        { key: 'overflow', title: 'Horizontal Overflow Debugger', desc: 'Highlights any element extending past the viewport width (mobile/responsive bugs).' },
      ];
      body.innerHTML = `
        <div class="card">
          <div class="card-title">Accessibility &amp; Dev Hygiene Snapshot</div>
          <table class="tbl">
            <tr><th>&lt;html lang&gt;</th><td class="mono">${d.htmlLang ? `<span style="color:var(--ok)">${esc(d.htmlLang)} ✓</span>` : '<span style="color:var(--high)">Missing</span>'}</td></tr>
            <tr><th>&lt;main&gt; Landmark</th><td class="mono">${d.hasMain ? '<span style="color:var(--ok)">Present ✓</span>' : '<span style="color:var(--high)">Missing</span>'}</td></tr>
            <tr><th>Duplicate IDs</th><td class="mono">${d.duplicateIds.length ? `<span style="color:var(--high)">${d.duplicateIds.length} found</span>` : '<span style="color:var(--ok)">0 ✓</span>'}</td></tr>
            <tr><th>Unlabeled Inputs</th><td class="mono">${d.unlabeledControls.length ? `<span style="color:var(--high)">${d.unlabeledControls.length} found</span>` : '<span style="color:var(--ok)">0 ✓</span>'}</td></tr>
            <tr><th>Horiz. Overflow</th><td class="mono">${d.overflowEls.length ? `<span style="color:var(--crit)">${d.overflowEls.length} element(s)</span>` : '<span style="color:var(--ok)">0 ✓</span>'}</td></tr>
          </table>
          ${d.unlabeledControls.length ? `<div class="card-actions"><button class="btn-sm" id="btnLocUnlabeled">Locate First Unlabeled Control</button></div>` : ''}
        </div>
        <div class="sec-lbl">Live On-Page X-Ray Overlays</div>
        ${toggles.map((t) => `
          <div class="toggle-row" data-xray="${t.key}">
            <div>
              <div class="card-title">${t.title}</div>
              <div class="card-desc">${t.desc}</div>
            </div>
            <div class="switch ${st.xray[t.key] ? 'on' : ''}"></div>
          </div>
        `).join('')}
      `;
      body.querySelector('#btnLocUnlabeled')?.addEventListener('click', () => locateElement(d.unlabeledControls[0]?.el));
      body.querySelectorAll('[data-xray]').forEach((row) => {
        row.addEventListener('click', () => {
          const k = row.dataset.xray;
          st.xray[k] = !st.xray[k];
          applyXrayOverlays();
          render();
        });
      });
      return;
    }

    // TAB 7: COMPARE
    if (st.tab === 'compare') {
      const cur = buildCurrentSnapshot();
      const base = st.baseline;
      body.innerHTML = `
        <div class="card">
          <div class="card-title">2-Page Snapshot Compare</div>
          <div class="card-desc">Save Staging or your Client page as a baseline, open Production or a Competitor URL, and spot SEO + performance diffs instantly.</div>
          <div class="card-actions">
            <button class="btn-sm" id="btnSaveBase">Save Current Page as Baseline</button>
            ${base ? '<button class="btn-sm" id="btnCopyCmp">Copy Diff MD</button><button class="btn-sm" id="btnClearBase">Clear</button>' : ''}
          </div>
        </div>
        ${base ? `
          <div class="card" style="padding:6px 8px;">
            <table class="tbl">
              <thead><tr><th>Metric</th><th>Baseline</th><th>Current Page</th></tr></thead>
              <tbody>
                <tr><td>URL</td><td class="mono">${esc(trunc(base.url.replace(/^https?:\/\//, ''), 24))}</td><td class="mono">${esc(trunc(cur.url.replace(/^https?:\/\//, ''), 24))}</td></tr>
                <tr><td>Health Score</td><td class="mono"><strong>${base.healthScore}</strong></td><td class="mono"><strong>${cur.healthScore}</strong>${formatDelta(cur.healthScore, base.healthScore, false)}</td></tr>
                <tr><td>Title Len</td><td class="mono">${base.titleLen}</td><td class="mono">${cur.titleLen}</td></tr>
                <tr><td>Meta Len</td><td class="mono">${base.metaLen}</td><td class="mono">${cur.metaLen}</td></tr>
                <tr><td>H1 Count</td><td class="mono">${base.h1Count}</td><td class="mono">${cur.h1Count}</td></tr>
                <tr><td>Words</td><td class="mono">${base.words}</td><td class="mono">${cur.words}${formatDelta(cur.words, base.words, false)}</td></tr>
                <tr><td>DOM Nodes</td><td class="mono">${base.domNodeCount ?? '—'}</td><td class="mono">${cur.domNodeCount}${base.domNodeCount != null ? formatDelta(cur.domNodeCount, base.domNodeCount, true) : ''}</td></tr>
                <tr><td>Int. Links</td><td class="mono">${base.internalLinks}</td><td class="mono">${cur.internalLinks}${formatDelta(cur.internalLinks, base.internalLinks, false)}</td></tr>
                <tr><td>Schema</td><td class="mono">${esc((base.schemaTypes || []).join(', ') || 'None')}</td><td class="mono">${esc((cur.schemaTypes || []).join(', ') || 'None')}</td></tr>
                <tr><td>LCP</td><td class="mono">${formatMs(base.lcpMs)}</td><td class="mono">${formatMs(cur.lcpMs)}</td></tr>
                <tr><td>CLS</td><td class="mono">${(base.cls || 0).toFixed(3)}</td><td class="mono">${(cur.cls || 0).toFixed(3)}</td></tr>
              </tbody>
            </table>
          </div>
        ` : '<div class="card"><div class="card-desc">No baseline saved yet. Click <strong>Save Current Page as Baseline</strong> above.</div></div>'}
      `;
      body.querySelector('#btnSaveBase')?.addEventListener('click', () => {
        st.baseline = buildCurrentSnapshot();
        chrome.storage?.local?.set({ cmdpalSeoBaseline: st.baseline }).catch(() => {});
        render();
        showToast('Baseline saved! Open another page to compare');
      });
      body.querySelector('#btnCopyCmp')?.addEventListener('click', () => {
        const md = [
          `# Smart Palette 2-Page SEO & Dev Comparison`,
          `| Metric | Baseline (${base.url}) | Current (${cur.url}) |`,
          `|---|---|---|`,
          `| Health Score | ${base.healthScore} | ${cur.healthScore} |`,
          `| Title Length | ${base.titleLen} | ${cur.titleLen} |`,
          `| Meta Length | ${base.metaLen} | ${cur.metaLen} |`,
          `| Words | ${base.words} | ${cur.words} |`,
          `| DOM Nodes | ${base.domNodeCount ?? '—'} | ${cur.domNodeCount} |`,
          `| Internal Links | ${base.internalLinks} | ${cur.internalLinks} |`,
          `| Schema | ${(base.schemaTypes || []).join(', ') || 'None'} | ${(cur.schemaTypes || []).join(', ') || 'None'} |`,
          `| LCP | ${formatMs(base.lcpMs)} | ${formatMs(cur.lcpMs)} |`,
          `| CLS | ${(base.cls || 0).toFixed(3)} | ${(cur.cls || 0).toFixed(3)} |`,
        ].join('\n');
        copyToClipboard(md, 'Comparison Markdown');
      });
      body.querySelector('#btnClearBase')?.addEventListener('click', () => {
        st.baseline = null;
        chrome.storage?.local?.remove(['cmdpalSeoBaseline']).catch(() => {});
        render();
        showToast('Baseline cleared');
      });
    }
  }

  // --- Boot ---
  st.domAudit = extractRenderedDom();
  applyDrawerTheme();
  startObservers();
  computeVerdicts();
  render();
  fetchRawAndHeaders();
})();
