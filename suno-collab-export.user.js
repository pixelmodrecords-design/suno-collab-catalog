// ==UserScript==
// @name         Suno Collab Export
// @namespace    kaptn-kaese.suno-collab
// @version      0.9.9
// @description  🚀 Export Data downloads all open Community Projects plus your submitted ones (submitted=true, for "Waiting for decision") as a JSON file for the Suno Collab Catalog. Also: link to Community Projects in the toolbox panel and copy style + lyrics on song pages.
// @match        https://suno.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // ---------------------------------------------------------------
  // Purpose: the collab page loads its entries via API. This
  // script only listens to what the page itself loads (response
  // data, no credentials, no headers, no cookies in the export)
  // and turns it into a JSON file for the catalog.
  // ---------------------------------------------------------------

  const W = window;

  const clipCaptures = [];    // Song data, memory only, never exported
  const seenClipBodies = new Set();
  const MAX_CLIP_CAPTURES = 50;

  function looksRelevant(url, text) {
    // Only collab-list responses count as export-relevant.
    return /marketplace\/community\/projects/i.test(url);
  }

  function looksClipRelevant(url) {
    // Responses that may carry the song page's clip data. They
    // stay separate from collab exports and are only used when
    // the copy button is pressed on a song page.
    return /\/a\/api\//i.test(url) ||
      /\/api\/(clip|clips|feed|gen|library|playlist|search|unified)(\/|\?|$)/i.test(url);
  }

  function store(url, text) {
    try {
      if (!text || text.length > 5_000_000) return;
      const isCollabList = looksRelevant(url, text);
      const isClipData = !isCollabList && looksClipRelevant(url);
      if (!isClipData) return;
      let data;
      try { data = JSON.parse(text); } catch { return; }
      const key = url + '|' + text.length + '|' + text.slice(0, 200);
      {
        if (seenClipBodies.has(key)) return;
        seenClipBodies.add(key);
        clipCaptures.push({ url, time: new Date().toISOString(), data });
        if (clipCaptures.length > MAX_CLIP_CAPTURES) clipCaptures.shift();
      }
    } catch (e) { /* never disturb the page */ }
  }

  // --- listen to fetch ---
  // The headers the page itself uses to load the collab list are
  // remembered in memory only (never exported) so the export
  // button can reuse them. Without them Suno answers 401.
  let capturedListHeaders = null;
  let capturedApiHeaders = null;
  function rememberHeaders(url, init, requestObj) {
    try {
      const isCollabList = /marketplace\/community\/projects/i.test(url);
      if (!isCollabList && !looksClipRelevant(url)) return;
      const h = {};
      const src = (init && init.headers) || (requestObj && requestObj.headers);
      if (!src) return;
      if (typeof src.forEach === 'function') src.forEach((v, k) => { h[k] = v; });
      else if (Array.isArray(src)) src.forEach(([k, v]) => { h[k] = v; });
      else Object.assign(h, src);
      if (!Object.keys(h).length) return;
      // In this page's memory only, never in the export.
      capturedApiHeaders = h;
      if (isCollabList) capturedListHeaders = h;
    } catch (e) { /* ignore */ }
  }

  const origFetch = W.fetch ? W.fetch.bind(W) : null;
  if (origFetch) {
    W.fetch = async function (...args) {
      try {
        const url0 = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
        rememberHeaders(url0, args[1], typeof args[0] === 'object' ? args[0] : null);
      } catch (e) { /* ignore */ }
      const res = await origFetch.apply(this, args);
      try {
        const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
        if (looksRelevant(url) || looksClipRelevant(url)) {
          res.clone().text().then(t => store(url, t)).catch(() => {});
        }
      } catch (e) { /* ignore */ }
      return res;
    };
  }

  // --- listen to XMLHttpRequest ---
  const origOpen = W.XMLHttpRequest.prototype.open;
  const origSend = W.XMLHttpRequest.prototype.send;
  W.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__kaeseUrl = url;
    return origOpen.call(this, method, url, ...rest);
  };
  W.XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', () => {
      try { store(this.__kaeseUrl || '', this.responseText || ''); } catch (e) { /* ignore */ }
    });
    return origSend.apply(this, args);
  };

  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  // --- Copy style + lyrics on song pages ---
  async function sunoAuthHeaders(preferListHeaders = false) {
    const source = preferListHeaders
      ? (capturedListHeaders || capturedApiHeaders)
      : (capturedApiHeaders || capturedListHeaders);
    if (source) {
      const h = {};
      for (const [k, v] of Object.entries(source)) {
        if (/^(host|cookie|content-length|connection)$/i.test(k)) continue;
        h[k] = v;
      }
      if (Object.keys(h).length) return h;
    }
    const h = { accept: 'application/json' };
    try {
      if (W.Clerk && W.Clerk.session) {
        const t = await W.Clerk.session.getToken();
        if (t) h.authorization = 'Bearer ' + t;
      }
    } catch (e) { /* try without a token */ }
    return h;
  }

  function currentSongId() {
    const m = location.pathname.match(new RegExp('^/song/(' + UUID.source + ')', 'i'));
    return m ? m[1] : null;
  }

  function firstString(...values) {
    for (const v of values) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  }

  function clipDataFromObject(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const meta = obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : {};
    const lyrics = firstString(meta.prompt, obj.lyrics, obj.lyric, obj.prompt);
    const style = firstString(
      meta.tags, obj.tags, obj.style, meta.style,
      meta.gpt_description_prompt, obj.gpt_description_prompt
    );
    const title = firstString(obj.title, obj.name);
    if (!lyrics && !style) return null;
    const user = obj.user && typeof obj.user === 'object' ? obj.user : {};
    return {
      id: firstString(obj.id, obj.clip_id, obj.song_id),
      title,
      creator: firstString(
        obj.display_name, obj.handle, obj.username,
        user.display_name, user.handle, user.username
      ),
      style,
      exclude: firstString(meta.negative_tags, obj.negative_tags, obj.exclude),
      lyrics,
      model: firstString(obj.model_name, obj.major_model_version, meta.model_name),
    };
  }

  function findClipData(node, songId, depth = 0, best = null) {
    if (!node || typeof node !== 'object' || depth > 10) return best;
    if (Array.isArray(node)) {
      for (const item of node) best = findClipData(item, songId, depth + 1, best);
      return best;
    }
    const candidate = clipDataFromObject(node);
    if (candidate && (!songId || candidate.id.toLowerCase() === songId.toLowerCase())) {
      const score =
        (candidate.lyrics ? 10000 + Math.min(candidate.lyrics.length, 6000) : 0) +
        (candidate.style ? 3000 + Math.min(candidate.style.length, 1000) : 0) +
        (candidate.title ? 500 : 0);
      if (!best || score > best.score) best = { ...candidate, score };
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') {
        best = findClipData(value, songId, depth + 1, best);
      }
    }
    return best;
  }

  function mergeSongData(base, extra) {
    if (!extra) return base;
    if (!base) return { ...extra };
    const out = { ...base };
    for (const key of ['title', 'creator', 'style', 'exclude', 'model']) {
      if (!out[key] && extra[key]) out[key] = extra[key];
    }
    if (extra.lyrics && extra.lyrics.length > (out.lyrics || '').length) {
      out.lyrics = extra.lyrics;
    }
    if (extra.style && extra.style.length > (out.style || '').length) {
      out.style = extra.style;
    }
    return out;
  }

  function capturedSongData(songId) {
    let best = null;
    for (const capture of clipCaptures) {
      best = mergeSongData(best, findClipData(capture.data, songId));
    }
    return best;
  }

  function embeddedSongData(songId) {
    let best = null;
    const scripts = document.querySelectorAll(
      'script#__NEXT_DATA__, script[type="application/json"]'
    );
    scripts.forEach(script => {
      const text = script.textContent || '';
      if (!text.includes(songId) || text.length > 5_000_000) return;
      try { best = mergeSongData(best, findClipData(JSON.parse(text), songId)); }
      catch (e) { /* not JSON, ignore */ }
    });
    return best;
  }

  async function fetchedSongData(songId) {
    if (!origFetch) return null;
    const headers = await sunoAuthHeaders();
    headers.accept = headers.accept || 'application/json';
    const endpoints = [
      'https://studio-api.prod.suno.com/api/clip/' + songId,
      '/a/api/clip/' + songId,
      'https://studio-api-prod.suno.com/api/clip/' + songId,
      '/api/clip/' + songId,
    ];
    let best = null;
    for (const url of endpoints) {
      try {
        const res = await origFetch(url, { credentials: 'include', headers });
        if (!res.ok) continue;
        const data = await res.json();
        best = mergeSongData(best, findClipData(data, songId));
        if (best && best.lyrics && best.style) break;
      } catch (e) { /* try the next route */ }
    }
    return best;
  }

  function cleanDomText(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function domSongData(songId) {
    const titleEl = document.querySelector('h1');
    const title = cleanDomText(
      (titleEl && (titleEl.innerText || titleEl.textContent)) ||
      document.title.replace(/\s*[|–-]\s*Suno.*$/i, '')
    );

    let lyrics = '';
    let bestScore = -Infinity;
    document.querySelectorAll('pre, section, article, div, p').forEach(el => {
      if (el.closest && el.closest('#kaese-panel')) return;
      const text = cleanDomText(el.innerText || el.textContent);
      if (text.length < 80 || text.length > 7000) return;
      const tags = (text.match(/\[(Intro|Verse|Pre-Chorus|Chorus|Post-Chorus|Bridge|Final Chorus|Outro|Hook|Refrain|Drop|Build|Breakdown|Interlude|Instrumental)[^\]]*\]/gi) || []).length;
      const lines = text.split('\n').filter(Boolean).length;
      if (!tags || lines < 4) return;
      const uiPenalty = /(community collab|more options|create song|sign up|log in)/i.test(text) ? 2500 : 0;
      const score = tags * 2000 + Math.min(lines, 80) * 20 - text.length / 5 - uiPenalty;
      if (score > bestScore) {
        bestScore = score;
        lyrics = text.replace(/^lyrics\s*\n/i, '').trim();
      }
    });

    let style = '';
    document.querySelectorAll('div, span, p, h2, h3').forEach(el => {
      if (style) return;
      const label = cleanDomText(el.innerText || el.textContent);
      if (!/^(style|styles|style prompt)$/i.test(label)) return;
      const candidates = [
        el.nextElementSibling,
        el.parentElement && el.parentElement.nextElementSibling,
        el.parentElement,
      ];
      for (const candidate of candidates) {
        if (!candidate) continue;
        let text = cleanDomText(candidate.innerText || candidate.textContent)
          .replace(/^(style|styles|style prompt)\s*:?\s*/i, '')
          .trim();
        if (text.length >= 3 && text.length <= 1200 && !/\[(Verse|Chorus|Bridge)/i.test(text)) {
          style = text;
          break;
        }
      }
    });
    if (!style) {
      const chips = Array.from(document.querySelectorAll('a[href*="/style/"]'))
        .map(a => cleanDomText(a.innerText || a.textContent))
        .filter(Boolean);
      if (chips.length) style = [...new Set(chips)].join(', ');
    }

    if (!lyrics && !style) return null;
    return { id: songId, title, creator: '', style, exclude: '', lyrics, model: '' };
  }

  async function getSongData(songId) {
    let data = mergeSongData(capturedSongData(songId), embeddedSongData(songId));
    if (!data || !data.lyrics || !data.style) {
      data = mergeSongData(data, await fetchedSongData(songId));
    }
    if (!data || !data.lyrics || !data.style) {
      data = mergeSongData(data, domSongData(songId));
    }
    return data;
  }

  function formatSongData(data, songId) {
    const lines = [];
    lines.push('Title: ' + (data.title || 'Unknown'));
    if (data.creator) lines.push('Creator: ' + data.creator);
    if (data.model) lines.push('Model: ' + data.model);
    lines.push('Song: https://suno.com/song/' + songId);
    lines.push('');
    lines.push('Style Prompt:');
    lines.push(data.style || '[not found]');
    if (data.exclude) {
      lines.push('');
      lines.push('Exclude:');
      lines.push(data.exclude);
    }
    lines.push('');
    lines.push('Lyrics:');
    lines.push(data.lyrics || '[not found]');
    return lines.join('\n');
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && W.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
      }
      throw new Error('Clipboard API not available');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (!ok) throw e;
    }
  }

  // --- One shared, collapsible panel ---
  // Fork of v0.9.0: collab export and song-copy buttons belong
  // to the same tool, so one panel instead of two. Outside its
  // area, a section is greyed out instead of hidden, so you
  // always see what exists and where it works. The Community
  // Projects link at the top is always active.
  let panel, panelKey, panelOpen = false, panelAnnounced = false;

  function buildPanel() {
    if (!document.body) return;
    try {
      buildPanelInner();
    } catch (e) {
      // Never give up silently: log the error to the console and
      // reset panelKey so the next interval run retries building.
      try { console.error('[Suno Toolbox] Panel error', e); } catch (_) { /* ignore */ }
      panelKey = null;
    }
  }

  function buildPanelInner() {
    const onCollab = location.pathname.startsWith('/community-collab');
    const songId = currentSongId();
    const key = (onCollab ? 'collab' : songId ? 'song:' + songId : 'other');
    // Suno is an SPA: on navigation our panel leaves the DOM
    // while the variable still points at it. Then rebuild, or
    // the button is gone for good. If the panel still stands and
    // the area matches, do nothing.
    if (panel && document.body.contains(panel) && panelKey === key) return;
    const stale = document.getElementById('kaese-panel');
    if (stale && stale !== panel) stale.remove();
    if (panel && panel.parentNode) panel.remove();
    panel = null; panelKey = key;

    panel = document.createElement('div');
    panel.id = 'kaese-panel';
    panel.setAttribute('data-kaese-version', '0.9.9');
    panel.style.cssText = [
      'position:fixed', 'right:12px', 'top:84px', 'z-index:999999',
      'background:#161616', 'color:#f2f2f2', 'border:2px solid #f59e0b',
      'border-radius:12px', 'padding:10px 12px', 'font:13px system-ui,sans-serif',
      'box-shadow:0 4px 18px rgba(0,0,0,.5)',
      'width:min(260px,calc(100vw - 24px))', 'box-sizing:border-box',
    ].join(';');

    const title = document.createElement('div');
    title.style.cssText = 'font-weight:700;cursor:pointer;user-select:none';
    title.title = 'Click to expand/collapse';
    panel.appendChild(title);
    const body = document.createElement('div');
    body.style.cssText = 'margin-top:6px;max-height:calc(100vh - 170px);overflow-y:auto';
    panel.appendChild(body);
    const renderTitle = () => {
      title.textContent = '🧀 Suno Toolbox  ' + (panelOpen ? '▾' : '▸');
      body.style.display = panelOpen ? '' : 'none';
    };
    title.addEventListener('click', () => { panelOpen = !panelOpen; renderTitle(); });
    renderTitle();

    const section = (label, active, inactiveHint) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'margin:8px 0;padding:8px;border:1px solid #333;border-radius:10px;' +
        (active ? '' : 'opacity:.45;filter:grayscale(1)');
      const head = document.createElement('div');
      head.textContent = label;
      head.style.cssText = 'font-weight:700;font-size:12px;margin-bottom:6px';
      wrap.appendChild(head);
      if (!active && inactiveHint) {
        const hint = document.createElement('div');
        hint.textContent = inactiveHint;
        hint.style.cssText = 'color:#999;font-size:11px;margin-bottom:6px';
        wrap.appendChild(hint);
      }
      body.appendChild(wrap);
      return wrap;
    };

    const mkBtn = (wrap, label, fn, primary, enabled) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = !enabled;
      b.style.cssText = 'display:block;width:100%;margin:4px 0;padding:' + (primary ? '10px' : '8px') +
        ';border-radius:8px;border:1px solid ' + (primary && enabled ? '#f59e0b' : '#444') +
        ';background:' + (primary && enabled ? '#3a2a08' : '#242424') +
        ';color:#f2f2f2;cursor:' + (enabled ? 'pointer' : 'not-allowed') + ';font:inherit;' +
        (primary ? 'font-weight:700;' : 'font-size:12px;');
      if (enabled) b.addEventListener('click', fn);
      wrap.appendChild(b);
      return b;
    };

    // Always active, on any Suno page: jump to Community
    // Projects. Hence at the top of the panel, not in a section
    // that greys out outside its area.
    mkBtn(body, '🔗 Open Community Projects', () => { location.href = 'https://suno.com/community-collab'; }, false, true);

    // Section 1: Community Projects export
    const collabWrap = section('🚀 Community Projects', onCollab,
      onCollab ? '' : 'Only active on the Community Projects page.');
    const statusEl = document.createElement('div');
    statusEl.style.cssText = 'color:#f59e0b;margin:6px 0;min-height:14px;font-size:12px';
    collabWrap.appendChild(statusEl);

    async function fetchAllAndExport() {
      const projects = [];
      const seen = new Set();
      const headers = await sunoAuthHeaders(true);
      for (let page = 1; page <= 100; page++) {
        statusEl.textContent = 'Loading page ' + page + ' … (' + projects.length + ' entries)';
        const url = '/a/api/marketplace/community/projects/?sort=new&status=OPEN&page_size=50&page=' + page;
        let res;
        try {
          res = await origFetch(url, { credentials: 'include', headers });
        } catch (e) {
          statusEl.textContent = 'Loading failed: ' + e.message;
          return;
        }
        if (!res.ok) {
          statusEl.textContent = 'API responded with ' + res.status + '. Reload the page, scroll a bit (so Suno loads once itself), then press Export again.';
          return;
        }
        const data = await res.json();
        const list = data.projects || [];
        let sawDateless = false;
        for (const pr of list) {
          // No deadline = old stock from before the feature
          // (Sept./Oct.); creators never resolve those. Skip them
          // so the count is the collabs actually workable.
          if (!pr.deadline) { sawDateless = true; continue; }
          if (seen.has(pr.id)) continue;
          seen.add(pr.id);
          projects.push({
            ...pr,
            collab_url: 'https://suno.com/community-collab/c/' + pr.id,
            original_song_url: pr.original_clip_id ? 'https://suno.com/song/' + pr.original_clip_id : null,
            remix_url: pr.original_clip_id ? 'https://suno.com/create?song_id=' + pr.original_clip_id : null,
          });
        }
        if (!data.has_more || list.length === 0 || sawDateless) break;
      }
      // Submitted collabs: the real filter from the collab
      // diagnostic of 2026-12-24 (submitted=true). This lets the
      // catalog show "Waiting for decision" with status,
      // award_due_at, completed_at and resolution_reason.
      const submitted = [];
      const submittedSeen = new Set();
      let submittedError = '';
      try {
        for (let page = 1; page <= 20; page++) {
          statusEl.textContent = 'Loading your submitted collabs, page ' + page + ' … (' + submitted.length + ' entries)';
          const u = '/a/api/marketplace/community/projects/?sort=new&submitted=true&page_size=50&page=' + page;
          const r = await origFetch(u, { credentials: 'include', headers });
          if (!r.ok) { submittedError = 'API responded with ' + r.status; break; }
          const d = await r.json();
          const list = d.projects || [];
          for (const pr of list) {
            if (submittedSeen.has(pr.id)) continue;
            submittedSeen.add(pr.id);
            submitted.push({
              ...pr,
              submitted_by_me: true,
              collab_url: 'https://suno.com/community-collab/c/' + pr.id,
              original_song_url: pr.original_clip_id ? 'https://suno.com/song/' + pr.original_clip_id : null,
              remix_url: pr.original_clip_id ? 'https://suno.com/create?song_id=' + pr.original_clip_id : null,
            });
          }
          if (!d.has_more || list.length === 0) break;
        }
      } catch (e) {
        // The open-collabs export stays valid, but the error is
        // shown honestly below instead of as "0 submitted".
        submittedError = (e && e.message) || String(e);
      }
      const payload = {
        exported_at: new Date().toISOString(),
        page: location.href,
        mode: 'auto-fetch-all',
        count: projects.length,
        projects,
        submitted_count: submitted.length,
        submitted_projects: submitted,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'suno-collab-alle-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      statusEl.textContent = submittedError
        ? '⚠️ ' + projects.length + ' collabs downloaded, but your submitted ones could not be loaded completely (' + submittedError + ', ' + submitted.length + ' included). Import the file into the Suno Collab Catalog anyway, and press Export again if needed.'
        : '✅ ' + projects.length + ' collabs + ' + submitted.length + ' submitted downloaded as JSON. Import the file into the Suno Collab Catalog.';
    }

    mkBtn(collabWrap, '🚀 Export Data', fetchAllAndExport, true, onCollab);
    const hint = document.createElement('div');
    hint.textContent = 'Import the JSON file into the catalog.';
    hint.style.cssText = 'color:#888;margin-top:6px;font-size:11px';
    collabWrap.appendChild(hint);

    // Section 2: Copy song (style + lyrics)
    const songWrap = section('🧀 Copy Song', !!songId,
      songId ? '' : 'Only active on a song page.');
    const songStatusEl = document.createElement('div');
    songStatusEl.setAttribute('aria-live', 'polite');
    songStatusEl.style.cssText = 'color:#fbbf24;font-size:11px;line-height:1.35;min-height:15px;margin-top:4px';

    const copySong = (mode) => async (ev) => {
      const idAtClick = currentSongId();
      if (!idAtClick) return;
      const b = ev.currentTarget;
      b.disabled = true;
      songStatusEl.textContent = 'Loading song data …';
      try {
        const data = await getSongData(idAtClick);
        if (!data || (!data.lyrics && !data.style)) {
          songStatusEl.textContent = '❌ Lyrics/style not found. Reload the page and press again.';
          return;
        }
        if (mode === 'lyrics' && !data.lyrics) {
          songStatusEl.textContent = '❌ Lyrics not found, style would be available.';
          return;
        }
        const text = mode === 'lyrics' ? data.lyrics : formatSongData(data, idAtClick);
        await copyText(text);
        if (mode === 'lyrics') {
          songStatusEl.textContent = '✅ Lyrics copied (' + data.lyrics.length + ' characters).';
        } else if (data.lyrics && data.style) {
          songStatusEl.textContent = '✅ Style + lyrics copied.';
        } else {
          songStatusEl.textContent = '⚠️ Copied, but ' +
            (!data.lyrics ? 'lyrics' : 'style') + ' not found.';
        }
      } catch (e) {
        songStatusEl.textContent = '❌ Copying failed: ' + (e && e.message ? e.message : e);
      } finally {
        b.disabled = false;
      }
    };

    mkBtn(songWrap, '🧀 Copy Style + Lyrics', copySong('all'), true, !!songId);
    mkBtn(songWrap, 'Copy Lyrics Only', copySong('lyrics'), false, !!songId);
    songWrap.appendChild(songStatusEl);

    document.body.appendChild(panel);
    if (!panelAnnounced) {
      panelAnnounced = true;
      try { console.info('[Suno Toolbox] v0.9.9 (fork of v0.9.0) ready.'); } catch (_) { /* ignore */ }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildPanel);
  } else {
    buildPanel();
  }
  setInterval(buildPanel, 2000);
})();
