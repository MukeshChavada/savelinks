/**
 * Extracts title, canonical URL, best thumbnail candidates, and embedded/direct
 * media stream URLs from the active webpage. Executed on demand.
 */
(() => {
  function pickMeta(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const val = el?.getAttribute('content') || el?.getAttribute('href');
      if (val && val.trim()) return val.trim();
    }
    return '';
  }

  function toAbsUrl(raw) {
    if (!raw) return '';
    try {
      return new URL(raw, location.href).toString();
    } catch {
      return '';
    }
  }

  const title =
    pickMeta(['meta[property="og:title"]', 'meta[name="twitter:title"]']) ||
    document.title ||
    location.hostname;

  const metaImage = toAbsUrl(
    pickMeta([
      'meta[property="og:image"]',
      'meta[property="og:image:secure_url"]',
      'meta[name="twitter:image"]',
      'meta[name="twitter:image:src"]',
      'link[rel="image_src"]'
    ])
  );

  let fallbackImage = '';
  if (!metaImage) {
    const videos = Array.from(document.querySelectorAll('video[poster]'));
    for (const v of videos) {
      const poster = toAbsUrl(v.getAttribute('poster'));
      if (poster) {
        fallbackImage = poster;
        break;
      }
    }

    if (!fallbackImage) {
      let bestScore = 0;
      const imgs = Array.from(document.images || []);
      for (const img of imgs) {
        if (!img.src || img.src.startsWith('data:image/svg')) continue;
        const rect = img.getBoundingClientRect();
        const w = Math.max(rect.width || 0, img.naturalWidth || 0);
        const h = Math.max(rect.height || 0, img.naturalHeight || 0);
        if (w < 120 || h < 80) continue;
        const area = w * h;
        if (area > bestScore) {
          bestScore = area;
          fallbackImage = img.currentSrc || img.src;
        }
      }
    }
  }

  const description = pickMeta([
    'meta[property="og:description"]',
    'meta[name="description"]'
  ]);

  // Discover direct media / embed candidates to offer as optional backup mirrors
  const mediaSources = [];
  const seen = new Set([location.href]);

  function addMediaCandidate(rawUrl, kind) {
    const abs = toAbsUrl(rawUrl);
    if (!abs || seen.has(abs)) return;
    if (
      abs.startsWith('blob:') ||
      abs.startsWith('data:') ||
      abs.startsWith('javascript:') ||
      abs.startsWith('about:')
    ) {
      return;
    }
    seen.add(abs);
    mediaSources.push({ url: abs, kind });
  }

  document.querySelectorAll('video').forEach((v) => {
    if (v.currentSrc) addMediaCandidate(v.currentSrc, 'video');
    if (v.src) addMediaCandidate(v.src, 'video');
    v.querySelectorAll('source[src]').forEach((s) => addMediaCandidate(s.src, 'video'));
  });

  document.querySelectorAll('audio').forEach((a) => {
    if (a.currentSrc) addMediaCandidate(a.currentSrc, 'audio');
    if (a.src) addMediaCandidate(a.src, 'audio');
    a.querySelectorAll('source[src]').forEach((s) => addMediaCandidate(s.src, 'audio'));
  });

  document.querySelectorAll('iframe[src]').forEach((frame) => {
    const src = frame.getAttribute('src') || '';
    if (/(youtube|youtu\.be|vimeo|dailymotion|player|embed|stream)/i.test(src)) {
      addMediaCandidate(src, 'embed');
    }
  });

  document.querySelectorAll('a[href]').forEach((a) => {
    const href = a.href || '';
    if (/\.(mp4|webm|mkv|m3u8|mpd|mp3|pdf|epub)(\?|#|$)/i.test(href)) {
      addMediaCandidate(href, 'direct-file');
    }
  });

  return {
    url: location.href,
    title: title.trim(),
    description: description.trim(),
    imageUrl: metaImage || fallbackImage || '',
    mediaSources: mediaSources.slice(0, 6)
  };
})();
