// X-ray: see into the page and capture it in reading order. Runs inside a tile
// through the power-up bridge; its controls live in the micro-map.
const api = __4pi_powerup;
const LIFE = api.signal;
const MAX_CAPTURES_AT_ONCE = 300;

const root = api.overlay();
const hl = document.createElement('div');
hl.style.cssText = 'position:fixed;display:none;pointer-events:none;border:1.5px solid hsla(207,90%,60%,.95);background:hsla(207,90%,60%,.14);border-radius:4px;';
const tag = document.createElement('div');
tag.style.cssText = 'position:absolute;left:0;top:-20px;padding:1px 6px;font:11px/16px -apple-system,sans-serif;color:#fff;background:hsla(207,90%,40%,.95);border-radius:3px;white-space:nowrap;';
hl.appendChild(tag);
root.appendChild(hl);

const isOwn = (n) => n === root.host || (n.getRootNode && n.getRootNode() === root);

  const PLAYER_SEL = '.html5-video-player, ytd-player, .video-player, .video-js, .vjs-tech, .plyr, .jwplayer, [data-video]';
  function deepElementsFromPoint(x, y) {
    const out = [];
    const seen = new Set();
    const walk = (root, depth) => {
      let list = [];
      try { list = root.elementsFromPoint(x, y); } catch (e) { return; }
      for (const n of list) {
        if (seen.has(n)) continue;
        seen.add(n);
        out.push(n);
        if (n.shadowRoot && depth < 4) walk(n.shadowRoot, depth + 1);
      }
    };
    walk(document, 0);
    return out;
  }

  function findVideoInTree(el, clientX, clientY) {
    if (!el) return null;
    if (el.tagName === 'VIDEO') return el;

    // 1. Video under the cursor (transparent click shields / play overlays) - tag checks only, no subtree scans
    if (typeof clientX === 'number' && typeof clientY === 'number') {
      for (const n of deepElementsFromPoint(clientX, clientY)) {
        if (n.tagName === 'VIDEO' && !isOwn(n)) return n;
      }
    }

    // 2. Inside the element
    try {
      const v = el.querySelector('video');
      if (v) return v;
    } catch (e) { }

    // 3. Open shadow root of the element itself (web-component players)
    try {
      if (el.shadowRoot) {
        const v = el.shadowRoot.querySelector('video');
        if (v) return v;
      }
    } catch (e) { }

    // 4. Nearest known player container
    try {
      const c = el.closest(PLAYER_SEL);
      if (c) {
        const v = c.querySelector('video');
        if (v) return v;
      }
    } catch (e) { }

    // 5. Sibling overlay (shield / play button next to the video). isVideoTarget() still has to confirm
    //    by geometry, so a nearby heading in the same parent is not mistaken for the video.
    try {
      const p = el.parentElement;
      if (p && p !== document.body && p !== document.documentElement) {
        const v = p.querySelector('video');
        if (v) return v;
      }
    } catch (e) { }

    return null;
  }

  // Geometric test: is `el` the video itself, a transparent overlay on it, or a tight wrapper around it?
  // (Elements merely *near* the video, like a heading above it, are not video.)
  function isVideoTarget(el, videoEl) {
    if (!videoEl || !el) return false;
    if (el === videoEl || el.tagName === 'VIDEO') return true;

    const vr = videoEl.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (vr.width < 2 || vr.height < 2 || er.width < 1 || er.height < 1) return false;

    const ix = Math.max(0, Math.min(vr.right, er.right) - Math.max(vr.left, er.left));
    const iy = Math.max(0, Math.min(vr.bottom, er.bottom) - Math.max(vr.top, er.top));
    const inter = ix * iy;
    if (inter === 0) return false;

    const elArea = er.width * er.height;
    const vidArea = vr.width * vr.height;
    const elOnVideo = inter / elArea;    // share of `el` lying on top of the video
    const videoUnderEl = inter / vidArea; // share of the video covered by `el`

    // Shield / play button / control bar sitting on the video
    if (elOnVideo > 0.9) {
      const root = el.closest(PLAYER_SEL);
      if (videoUnderEl > 0.5 || (root && root.contains(videoEl))) return true;
    }
    // Wrapper hugging the video (player div, link around a clip)
    if (el.contains(videoEl) && videoUnderEl > 0.9 && elArea <= vidArea * 1.5) return true;

    return false;
  }

  function extractVideoDetails(videoEl) {
    const currentSrc = videoEl.currentSrc || videoEl.src || '';
    const sourceEl = videoEl.querySelector('source');
    const sourceSrc = (sourceEl && sourceEl.src) || '';
    const dataSrc = videoEl.getAttribute('data-src') || videoEl.getAttribute('data-orig-src') || videoEl.getAttribute('data-url') || '';

    // Direct HTTP URL candidate (not a blob)
    let directSrc = '';
    let directGuess = false; // true when the URL came from page-wide heuristics, not this element
    if (currentSrc && !currentSrc.startsWith('blob:')) {
      directSrc = currentSrc;
    } else if (sourceSrc && !sourceSrc.startsWith('blob:')) {
      directSrc = sourceSrc;
    } else if (dataSrc && !dataSrc.startsWith('blob:')) {
      directSrc = dataSrc;
    }

    // Page-wide heuristics only make sense when there's a single video; otherwise they'd attach the wrong URL.
    let singleVideo = true;
    try { singleVideo = document.querySelectorAll('video').length <= 1; } catch (e) { }

    if (!directSrc && singleVideo) {
      try {
        const metaVid = document.querySelector('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[name="twitter:player:stream"]');
        if (metaVid && metaVid.content) {
          directSrc = metaVid.content;
          directGuess = true;
        }
      } catch (e) { }
    }

    if (!directSrc && singleVideo) {
      try {
        const resources = performance.getEntriesByType('resource');
        for (let i = resources.length - 1; i >= 0; i--) {
          const name = resources[i].name;
          if (/\.(mp4|webm|m3u8|mpd)(\?.*)?$/i.test(name)) {
            directSrc = name;
            directGuess = true;
            break;
          }
        }
      } catch (e) { }
    }

    const isBlob = (currentSrc && currentSrc.startsWith('blob:')) ||
      (videoEl.src && videoEl.src.startsWith('blob:')) ||
      videoEl.srcObject != null;
    const blobUrl = currentSrc.startsWith('blob:') ? currentSrc : (videoEl.src && videoEl.src.startsWith('blob:') ? videoEl.src : '');

    // Visual frame via canvas (same-origin / CORS / blob). Skipped until a frame exists (readyState >= 2), else it's black.
    let frameData = null;
    try {
      const w = videoEl.videoWidth || videoEl.clientWidth || 640;
      const h = videoEl.videoHeight || videoEl.clientHeight || 360;
      if (videoEl.readyState >= 2 && w > 0 && h > 0) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(w, 1280);
        canvas.height = Math.min(h, Math.round(1280 * (h / w)));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        frameData = canvas.toDataURL('image/jpeg', 0.85);
      }
    } catch (e) {
      // Cross-origin without CORS taints the canvas
    }

    const poster = videoEl.poster || frameData || '';
    const dur = videoEl.duration;
    const duration = Number.isFinite(dur) && dur > 0 ? formatDuration(dur) : (dur === Infinity ? 'LIVE' : '');
    const resolution = videoEl.videoWidth && videoEl.videoHeight ? `${videoEl.videoWidth}\u00D7${videoEl.videoHeight}` : '';
    const ct = videoEl.currentTime;
    const currentTime = Number.isFinite(ct) && ct > 0 ? formatDuration(ct) : '';

    return {
      directSrc,
      directGuess,
      blobUrl,
      isBlob,
      poster,
      frameData,
      duration,
      resolution,
      currentTime
    };
  }

  function formatDuration(sec) {
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => (n < 10 ? '0' : '') + n;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  const POST_SEL = 'article, [role="article"], [itemtype*="Posting"], [itemtype*="NewsArticle"], [data-testid="tweet"], [data-testid="post-container"], shreddit-post, shreddit-comment, .thing, .tweet, .post, .status, .feed-shared-update-v2, ytd-rich-item-renderer, ytd-video-renderer, ytd-comment-thread-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer';
  const META_SEL = 'time, [data-testid="User-Name"], [itemprop="author"], [rel="author"], .author, .username, .byline';
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SELECT', 'OPTION', 'TEXTAREA', 'INPUT', 'HEAD', 'LINK', 'META', 'TITLE', 'CANVAS', 'AUDIO', 'MAP']);
  const INLINE_TAGS = new Set(['A', 'SPAN', 'B', 'I', 'EM', 'STRONG', 'SMALL', 'CODE', 'ABBR', 'MARK', 'U', 'S', 'SUB', 'SUP', 'LABEL', 'FONT', 'TIME']);
  const NOISE_RE = /^[\d\s.,:\u00B7\u2022\-\u2013\u2014kmbhdws%+]*$/i; // "12", "1.2K", "5h", "\u00B7" ...

  const sigOf = (n) => n.tagName + '.' + ((n.classList && n.classList[0]) || '');
  const weightOf = (n) => Math.min((n.textContent || '').length, 400) + (n.querySelector('img, video') ? 150 : 0);

  function spacedText(el) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const out = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    }
    return out.join(' ');
  }

  // No semantic post markup on the page? Find the repeated-card list (a feed) by structure instead.
  function detectCards(root) {
    const out = new Set();
    try {
      if (root.querySelector(POST_SEL)) return out;
      let best = null, bestScore = 0, scanned = 0;
      for (const el of root.querySelectorAll('*')) {
        if (++scanned > 30000) break;
        const n = el.childElementCount;
        if (n < 3 || n > 500) continue;
        const counts = new Map();
        for (const c of el.children) counts.set(sigOf(c), (counts.get(sigOf(c)) || 0) + 1);
        let topK = null, topN = 0;
        counts.forEach((v, k) => { if (v > topN) { topN = v; topK = k; } });
        if (topN < 3 || topN < n * 0.6) continue;
        const kids = Array.from(el.children).filter(c => sigOf(c) === topK);
        const sample = kids.slice(0, 8);
        const avg = sample.reduce((a, c) => a + weightOf(c), 0) / sample.length;
        if (avg < 60) continue;
        if (topN * avg > bestScore) { bestScore = topN * avg; best = kids; }
      }
      if (best) best.forEach(k => out.add(k));
    } catch (e) { }
    return out;
  }

  // The post an element belongs to: semantic markup first, then "one of 3+ similar sibling cards".
  function findPostFor(el) {
    if (!el || !el.closest) return null;
    const semantic = el.closest(POST_SEL);
    if (semantic && !isOwn(semantic)) return semantic;
    let n = el;
    for (let i = 0; n && i < 25 && n !== document.body && n !== document.documentElement; i++, n = n.parentElement) {
      const parent = n.parentElement;
      if (!parent) break;
      const sig = sigOf(n);
      let same = 0;
      for (const c of parent.children) { if (sigOf(c) === sig && ++same >= 3) break; }
      if (same >= 3 && weightOf(n) >= 60) return n;
    }
    return null;
  }

  // <time datetime> is exact but unfriendly: show it in the reader's locale when it parses
  function fmtTime(raw, fallback) {
    const d = raw ? new Date(raw) : null;
    return d && !isNaN(d) ? d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : (fallback || raw || '');
  }

  function quickMeta(post) {
    const m = {};
    try {
      const t = post.querySelector('time');
      if (t) {
        m.time = fmtTime(t.getAttribute('datetime'), spacedText(t));
        const a = t.closest('a');
        if (a && a.href) m.permalink = a.href;
      }
      const au = post.querySelector(META_SEL.replace('time, ', ''));
      if (au) { const txt = spacedText(au); if (txt && txt.length <= 120) m.author = txt; }
    } catch (e) { }
    return m;
  }

  // Walks `root` in document order and returns { blocks, meta, truncated }.
  // block = { kind: heading|text|link|image|video|svg, post: nearest post element or null, ... }
  function extractBlocks(root, opts) {
    opts = opts || {};
    const MAX_NODES = 120000;
    const blocks = [];
    const meta = new Map();
    const cards = opts.detectCards ? detectCards(root) : new Set();
    const seenVid = new Set();
    const seenImg = new Set();
    const postIds = new Map();
    const pageOrigin = location.origin;
    let nodes = 0, truncated = false, flushes = 0;
    let buf = '';
    let anchors = [];

    const pid = (p) => { if (!p) return 0; if (!postIds.has(p)) postIds.set(p, postIds.size + 1); return postIds.get(p); };
    const tidy = (t) => t.replace(/[ \t\r\f\v\u00A0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const metaOf = (p) => { let m = meta.get(p); if (!m) { m = {}; meta.set(p, m); } return m; };

    // Turns the text gathered so far into one block (or a link block if the whole thing is a single link)
    function flush(post) {
      flushes++;
      const text = tidy(buf);
      const links = anchors;
      buf = '';
      anchors = [];
      if (!text) return;
      if (text.length <= 6 && NOISE_RE.test(text)) return;          // counts, timestamps, separators
      const last = blocks[blocks.length - 1];
      if (last && last.post === post && last.text === text) return;  // immediate duplicate
      if (links.length === 1 && tidy(links[0].text) === text && /^https?:/i.test(links[0].href)) {
        blocks.push({ kind: 'link', text, href: links[0].href, post });
        return;
      }
      const ext = [];
      links.forEach(l => {
        try {
          if (/^https?:/i.test(l.href) && new URL(l.href).origin !== pageOrigin && !ext.some(x => x.href === l.href)) {
            ext.push({ text: tidy(l.text) || l.href, href: l.href });
          }
        } catch (e) { }
      });
      blocks.push({ kind: 'text', text, links: ext.slice(0, 6), post });
    }

    function pushImage(src, alt, post) {
      const k = pid(post) + '|' + src;
      if (seenImg.has(k)) return;
      seenImg.add(k);
      blocks.push({ kind: 'image', src, alt: alt || '', post });
    }

    function takeImage(img, post) {
      const r = img.getBoundingClientRect();
      if (r.width < 64 && r.height < 64) {
        if (img.alt && r.width < 32 && r.height < 32) buf += img.alt; // inline emoji stays inside its sentence
        return;                                                        // avatars / icons / trackers are dropped
      }
      const src = resolveImg(img);
      if (!src) return;
      flush(post);
      pushImage(src, img.alt, post);
    }

    function takeVideo(v, post) {
      if (seenVid.has(v)) return;
      const r = v.getBoundingClientRect();
      if (r.width < 60 && r.height < 60) return;
      seenVid.add(v);
      flush(post);
      blocks.push({ kind: 'video', el: v, post });
    }

    const kidsOf = (el) => {
      if (el.shadowRoot) return el.shadowRoot.childNodes;
      if (el.tagName === 'SLOT' && el.assignedNodes) {
        const a = el.assignedNodes({ flatten: true });
        if (a.length) return a;
      }
      return el.childNodes;
    };

    function walk(node, post) {
      if (++nodes > MAX_NODES) { truncated = true; return; }
      if (node.nodeType === 3) { buf += node.nodeValue.replace(/\s+/g, ' '); return; }
      if (node.nodeType !== 1) return;
      const el = node;
      const tn = el.tagName;
      if (SKIP_TAGS.has(tn) || isOwn(el)) return;
      if (tn === 'BR') { buf += '\n'; return; }

      let cs = null;
      try { cs = getComputedStyle(el); } catch (e) { }
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return;
      if (el.getAttribute('aria-hidden') === 'true' && !el.querySelector('img, video')) return;
      const role = el.getAttribute('role');
      if ((tn === 'BUTTON' || role === 'button') && !el.querySelector('img, video')) return; // action bars, counters

      // Entering a post: close the text gathered so far, then everything below belongs to this post
      let p = post;
      if (cards.has(el) || el.matches(POST_SEL) || (el === root && opts.rootIsPost)) { flush(post); p = el; }

      // Author / timestamp become the post's label instead of loose text
      if (p && p !== el && el.matches(META_SEL)) {
        const t = spacedText(el);
        if (t && t.length <= 120) {
          flush(p);
          const m = metaOf(p);
          if (tn === 'TIME') {
            if (!m.time) {
              m.time = fmtTime(el.getAttribute('datetime'), t);
              const a = el.closest('a');
              if (a && a.href) m.permalink = a.href;
            }
          } else if (!m.author) {
            m.author = t;
          }
          return;
        }
      }

      if (tn === 'IMG') { takeImage(el, p); return; }
      if (tn === 'PICTURE') { const im = el.querySelector('img'); if (im) takeImage(im, p); return; }
      if (tn === 'VIDEO') { takeVideo(el, p); return; }
      if (tn === 'svg' || tn === 'SVG') {
        const r = el.getBoundingClientRect();
        if (r.width >= 150 && r.height >= 150) { flush(p); blocks.push({ kind: 'svg', el, post: p }); }
        return; // small SVGs are icons
      }
      // A player wrapper counts as its <video>; its poster image and control labels are not separate content
      if (el.matches(PLAYER_SEL + ', [data-testid="videoPlayer"], [data-testid="videoComponent"]')) {
        const v = el.querySelector('video');
        if (v) { takeVideo(v, p); return; }
      }
      if (/^H[1-6]$/.test(tn) || role === 'heading') {
        const text = tidy(spacedText(el));
        if (text) {
          flush(p);
          const level = /^H[1-6]$/.test(tn) ? tn.toLowerCase() : 'h' + Math.min(6, Math.max(1, parseInt(el.getAttribute('aria-level'), 10) || 2));
          blocks.push({ kind: 'heading', level, text, post: p });
          return;
        }
      }
      if (cs && cs.backgroundImage && cs.backgroundImage !== 'none' && !el.querySelector('img, video')) {
        const m = cs.backgroundImage.match(/url\(["']?(.+?)["']?\)/);
        if (m && m[1] && !/^data:image\/svg/.test(m[1])) {
          const r = el.getBoundingClientRect();
          if (r.width >= 120 && r.height >= 120) { flush(p); pushImage(absUrl(m[1]), 'CSS Background Image', p); }
        }
      }

      // Block-level elements end the current run of text; inline ones (links, spans, <b>...) continue it
      const inline = cs ? (cs.display.startsWith('inline') || cs.display === 'contents') : INLINE_TAGS.has(tn);
      if (!inline) flush(p);
      const startLen = buf.length, f0 = flushes;
      for (const c of kidsOf(el)) walk(c, p);
      if (tn === 'A' && el.href && flushes === f0 && buf.length > startLen) {
        anchors.push({ text: buf.slice(startLen), href: el.href });
      }
      if (!inline) flush(p);
    }

    walk(root, null);
    flush(null);
    return { blocks, meta, truncated };
  }

  function getCleanText(el) {
    if (!el) return '';
    // innerText provides true rendered text with natural linebreaks
    if (typeof el.innerText === 'string' && el.innerText.trim()) {
      return el.innerText.trim();
    }
    // Fallback: full textContent
    return (el.textContent || '').replace(/[ \t]+/g, ' ').trim();
  }

  const LAZY_SRC_ATTRS = ['data-src', 'data-lazy-src', 'data-original', 'data-lazy', 'data-url'];
  const LAZY_SRCSET_ATTRS = ['data-srcset', 'data-lazy-srcset'];

  function absUrl(u, base) {
    try { return new URL(u, base || document.baseURI).href; } catch (e) { return u; }
  }

  // Spec-style srcset parser: a URL is a run of non-whitespace, so commas inside URLs
  // (CDN paths like /w_300,h_200/x.jpg) survive. Returns [{ url, sz }].
  function parseSrcset(str) {
    const out = [];
    if (!str) return out;
    const n = str.length;
    let i = 0;
    while (i < n) {
      while (i < n && /[\s,]/.test(str[i])) i++;
      if (i >= n) break;
      let j = i;
      while (j < n && !/\s/.test(str[j])) j++;
      let url = str.slice(i, j);
      i = j;
      let desc = '';
      if (url.endsWith(',')) {
        url = url.replace(/,+$/, '');
      } else {
        let k = i;
        while (k < n && str[k] !== ',') k++;
        desc = str.slice(i, k).trim();
        i = k;
      }
      if (!url) continue;
      let sz = 1000; // no descriptor == 1x
      const m = desc.match(/(\d+(?:\.\d+)?)\s*([wx])/i);
      if (m) sz = m[2].toLowerCase() === 'w' ? parseFloat(m[1]) : parseFloat(m[1]) * 1000;
      out.push({ url, sz });
    }
    return out;
  }

  function bestOfSrcset(str) {
    let best = null;
    parseSrcset(str).forEach(c => { if (!best || c.sz > best.sz) best = c; });
    return best;
  }

  function srcsetAttr(node) {
    let v = node.getAttribute('srcset');
    for (let i = 0; !v && i < LAZY_SRCSET_ATTRS.length; i++) v = node.getAttribute(LAZY_SRCSET_ATTRS[i]);
    return v || '';
  }

  function resolveImg(img) {
    const base = img.baseURI || document.baseURI;

    // 1. Highest resolution candidate from the <img>'s own srcset (or its lazy-load twin)
    const own = bestOfSrcset(srcsetAttr(img));
    if (own) return absUrl(own.url, base);

    // 2. Parent <picture> element sources
    const pic = img.closest('picture');
    if (pic) {
      let best = null;
      pic.querySelectorAll('source').forEach(s => {
        const c = bestOfSrcset(srcsetAttr(s));
        if (c && (!best || c.sz > best.sz)) best = c;
      });
      if (best) return absUrl(best.url, base);
    }

    // 3. Current source - but if it's a lazy-load placeholder, prefer the real URL from data-* attributes
    const cur = img.currentSrc || img.src || '';
    const placeholder = !cur || (/^data:image\//i.test(cur) && cur.length < 2000);
    if (placeholder) {
      for (const a of LAZY_SRC_ATTRS) {
        const v = img.getAttribute(a);
        if (v && v.trim()) return absUrl(v.trim(), base);
      }
    }
    return cur || null;
  }


// ── Blocks → one capture per post ──────────────────────────────────
function videoMedia(v) {
  const d = extractVideoDetails(v);
  const http = /^https?:/i.test(d.directSrc) ? d.directSrc : '';
  let note = '';
  if (!d.frameData && !http) note = 'Protected or streamed video: its poster and the page address were kept.';
  else if (!http && d.isBlob) note = 'Streamed video: a frame was kept, the stream has no address.';
  return { kind: 'video', url: http || undefined, dataUrl: d.frameData || undefined, poster: /^https:/i.test(d.poster) ? d.poster : undefined, duration: d.duration, resolution: d.resolution, note };
}

function toCapture(blocks, meta, title) {
  const lines = [];
  const media = [];
  let heading = '';
  for (const b of blocks) {
    if (b.kind === 'heading') { if (!heading) heading = b.text; lines.push(b.text); }
    else if (b.kind === 'text') {
      lines.push(b.text);
      (b.links || []).forEach((l) => lines.push(l.text === l.href ? l.href : l.text + ' ' + l.href));
    } else if (b.kind === 'link') lines.push(b.text === b.href ? b.href : b.text + ' ' + b.href);
    else if (b.kind === 'image') {
      if (/^https:/i.test(b.src)) media.push({ kind: 'image', url: b.src, alt: b.alt || undefined });
      else if (/^data:image\//i.test(b.src)) media.push({ kind: 'image', dataUrl: b.src, alt: b.alt || undefined });
    } else if (b.kind === 'video') {
      const v = videoMedia(b.el);
      media.push(v);
      if (!v.dataUrl && v.poster) media.push({ kind: 'image', url: v.poster, alt: 'Video poster' });
    }
  }
  const m = meta || {};
  const text = lines.join('\n\n');
  return {
    title: title || heading || m.author || text.split('\n')[0].slice(0, 80) || (media.length ? 'Media' : ''),
    text,
    url: m.permalink || location.href,
    meta: { author: m.author || '', time: m.time || '', permalink: m.permalink || '' },
    media,
  };
}

function sendCapture(c) {
  if (!c.text && !c.media.length) return false;
  api.send('capture', c);
  return true;
}

function capturesOf(res, max) {
  const out = [];
  const byPost = new Map();
  const loose = [];
  const order = [];
  res.blocks.forEach((b) => {
    if (!b.post) { loose.push(b); return; }
    let g = byPost.get(b.post);
    if (!g) { g = []; byPost.set(b.post, g); order.push({ post: b.post, blocks: g }); }
    g.push(b);
  });
  if (loose.length && !order.length) out.push(toCapture(loose, null, document.title));
  for (const it of order) {
    if (out.length >= max) break;
    const m = res.meta.get(it.post);
    out.push(toCapture(it.blocks, m && (m.author || m.time) ? m : quickMeta(it.post)));
  }
  return out;
}

let captured = 0;
let mode = 'off';
function report(status) {
  api.setState({ status, mode });
}

function captureAll() {
  report('Capturing the page…');
  const t0 = performance.now();
  const res = extractBlocks(document.body, { detectCards: true });
  const list = capturesOf(res, MAX_CAPTURES_AT_ONCE);
  let sent = 0;
  list.forEach((c) => { if (sendCapture(c)) sent++; });
  captured += sent;
  const note = res.truncated ? ' (stopped at the node limit)' : (sent >= MAX_CAPTURES_AT_ONCE ? ' (stopped at ' + MAX_CAPTURES_AT_ONCE + ')' : '');
  report(sent ? sent + ' captured' + note : 'Nothing to capture on this page');
  return { sent, blocks: res.blocks.length, truncated: res.truncated, ms: Math.round(performance.now() - t0) };
}

function quickMetaOf(el) {
  const post = el.closest ? el.closest(POST_SEL) : null;
  return post && !isOwn(post) ? quickMeta(post) : null;
}

function captureItem(el, x, y) {
  const v = findVideoInTree(el, x, y);
  if (v && isVideoTarget(el, v)) return toCapture([{ kind: 'video', el: v }], quickMetaOf(v));
  if (el.tagName === 'IMG' || el.tagName === 'PICTURE') {
    const img = el.tagName === 'PICTURE' ? el.querySelector('img') : el;
    const src = img && resolveImg(img);
    if (src) return toCapture([{ kind: 'image', src, alt: img.alt }], quickMetaOf(img));
  }
  if (el.tagName === 'A' && el.href) {
    return toCapture([{ kind: 'link', text: getCleanText(el) || el.href, href: el.href }], quickMetaOf(el));
  }
  const res = extractBlocks(el, {});
  if (res.blocks.length) return toCapture(res.blocks, quickMetaOf(el));
  return toCapture([{ kind: 'text', text: getCleanText(el) }], quickMetaOf(el));
}

function capturePost(el) {
  const post = findPostFor(el) || el;
  const res = extractBlocks(post, { rootIsPost: true });
  if (!res.blocks.length) return null;
  const m = res.meta.get(post);
  return toCapture(res.blocks, m && (m.author || m.time) ? m : quickMeta(post));
}

// ── Picking: chosen from the micro-map ─────────────────────────────
let hovered = null;

function hideHL() { hl.style.display = 'none'; hovered = null; }

function showHL(el) {
  const target = mode === 'post' ? (findPostFor(el) || el) : el;
  hovered = el;
  const r = target.getBoundingClientRect();
  hl.style.display = 'block';
  hl.style.left = r.left + 'px';
  hl.style.top = r.top + 'px';
  hl.style.width = r.width + 'px';
  hl.style.height = r.height + 'px';
  tag.textContent = mode === 'post' ? 'Whole post' : target.tagName.toLowerCase();
}

let frame = 0;
function onMove(e) {
  if (mode === 'off' || frame) return;
  const x = e.clientX, y = e.clientY;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const top = deepElementsFromPoint(x, y).filter((n) => !isOwn(n))[0];
    if (top && top !== hovered) showHL(top);
  });
}

function swallow(e) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); }

function onClick(e) {
  if (mode === 'off') return;
  swallow(e);
  const el = deepElementsFromPoint(e.clientX, e.clientY).filter((n) => !isOwn(n))[0];
  if (!el) return;
  const c = mode === 'post' ? capturePost(el) : captureItem(el, e.clientX, e.clientY);
  if (c && sendCapture(c)) { captured++; report('Captured: ' + (c.title || 'item').slice(0, 60)); }
  else report('Nothing to capture there');
}

function setMode(next) {
  mode = next === 'item' || next === 'post' ? next : 'off';
  document.documentElement.style.cursor = mode === 'off' ? '' : 'crosshair';
  api.holdCursor(mode !== 'off'); // picking uses clicks: no magic cursor on them
  if (mode === 'off') hideHL();
  report(mode === 'off' ? 'Ready' : mode === 'post' ? 'Click a post to capture it' : 'Click anything to capture it');
}

document.addEventListener('mousemove', onMove, { capture: true, passive: true, signal: LIFE });
document.addEventListener('click', onClick, { capture: true, signal: LIFE });
['mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach((t) => {
  document.addEventListener(t, (e) => { if (mode !== 'off') swallow(e); }, { capture: true, signal: LIFE });
});
window.addEventListener('scroll', hideHL, { capture: true, passive: true, signal: LIFE });

// ── Video controls ─────────────────────────────────────────────────
function largestVideo() {
  let best = null, area = 0;
  document.querySelectorAll('video').forEach((v) => {
    const r = v.getBoundingClientRect();
    const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    if (a > area) { area = a; best = v; }
  });
  return best;
}

function captureVideoNow() {
  const v = largestVideo();
  if (!v) return report('No video in view');
  const c = toCapture([{ kind: 'video', el: v }], quickMetaOf(v), document.title);
  c.meta.at = formatDuration(v.currentTime || 0);
  if (sendCapture(c)) captured++;
  report(c.media[0].note || 'Video captured');
}

api.onControl((control, value) => {
  if (control === 'mode') setMode(value);
  else if (control === 'capture-all') captureAll();
  else if (control === 'video') captureVideoNow();
});

api.onStop(() => {
  document.documentElement.style.cursor = '';
  if (frame) cancelAnimationFrame(frame);
});

setMode('off');
