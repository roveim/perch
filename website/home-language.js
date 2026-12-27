/* Homepage only. Deliberately independent of gallery, video, and analytics. */
(function () {
  const link = document.querySelector('[data-home-language]');
  if (!link) return;
  const locales = JSON.parse(document.querySelector('#home-language-index').textContent);
  const key = 'perch:website:language-mode';
  const legacyKey = 'perch:site-language:v1';
  const normalized = raw => String(raw || '').trim().replace(/_/g, '-').toLowerCase();
  const aliases = Object.fromEntries(locales.map(({ tag }) => [normalized(tag), tag]));
  const zh = v => /(?:^|-)(hant|tw|hk|mo)(?:-|$)/.test(v) ? 'zh-TW' : 'zh-CN';
  function match(raw) {
    const tag = normalized(raw), base = tag.split('-')[0];
    if (aliases[tag]) return aliases[tag];
    if (base === 'zh') return aliases[normalized(zh(tag))];
    if (base === 'pt') return aliases['pt-br'];
    if (['nb','nn','no'].includes(base)) return aliases.nb;
    if (base === 'tl') return aliases.fil;
    return aliases[base];
  }
  const detected = (navigator.languages?.length ? navigator.languages : [navigator.language])
    .map(match).find(Boolean) || 'en';
  const items = new Map(locales.map(l => [l.tag, l]));
  const pathFor = id => id === 'zh-CN' ? '/zh' : '/' + id.toLowerCase();
  function relativePage(id) {
    const url = new URL(location.href);
    url.pathname = pathFor(id);
    return url.pathname + url.search + url.hash;
  }
  if (link.dataset.homeLanguage === 'auto' && location.pathname === '/') {
    let mode;
    try { mode = localStorage.getItem(key) || (localStorage.getItem(legacyKey) === 'en' ? 'en' : null); } catch {}
    const target = mode === 'en' ? 'en' : detected;
    // Keep the English render on root when English is selected; this does not add a redirect hop.
    if (target !== 'en') {
      window.perchHomeLanguageRedirect = true;
      location.replace(relativePage(target));
      return;
    }
  }
  const fromEnglish = normalized(document.documentElement.lang) === 'en';
  if (fromEnglish && detected === 'en') return;
  const next = fromEnglish ? detected : 'en';
  link.href = relativePage(next);
  link.lang = next;
  link.hreflang = next;
  link.textContent = items.get(next).name;
  link.hidden = false;
  link.addEventListener('click', () => {
    try { localStorage.setItem(key, next === 'en' ? 'en' : 'browser'); } catch {}
  });
})();
