(() => {
  try {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('theme');
    const resolved =
      t === 'light' || t === 'dark'
        ? t
        : window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
  } catch {
    // ignore
  }
})();
