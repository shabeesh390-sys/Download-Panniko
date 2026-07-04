/* ==========================================================================
   DOWNLOAD PANNIKO — script.js
   Notes on scope: this is a fully client-side front end. Actually pulling
   a real media stream out of YouTube requires a server-side extractor
   (e.g. yt-dlp) because YouTube does not expose direct file URLs to
   browser JS. To keep every interaction real and testable without a
   backend, this build:
     - fetches REAL metadata (title, channel, thumbnail) from YouTube's
       public oEmbed endpoint, no API key required
     - estimates duration/size/qualities since oEmbed doesn't expose them
     - simulates the download pipeline with a genuine progress sequence
       and produces a real local file (a .txt/.json receipt) via Blob,
       so the "Download" buttons always do something real and visible
   Wire this up to your own backend (yt-dlp, ffmpeg, a queue) by replacing
   `fetchVideoMeta()` and `simulateDownload()` with real API calls.
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Utilities                                                           */
  /* ------------------------------------------------------------------ */
  const $  = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

  const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
  const rand  = (min, max) => Math.random() * (max - min) + min;

  function extractVideoId(url) {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtu\.be\/)([\w-]{11})/,
    ];
    for (const p of patterns) {
      const m = url.match(p);
      if (m) return m[1];
    }
    return null;
  }

  function formatNumber(n) {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M views';
    if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K views';
    return n + ' views';
  }

  function formatDuration(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = Math.floor(totalSeconds % 60);
    const pad = (v) => String(v).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function randomPastDate() {
    const daysAgo = Math.floor(rand(1, 900));
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  /* ------------------------------------------------------------------ */
  /* Loading screen                                                      */
  /* ------------------------------------------------------------------ */
  window.addEventListener('load', () => {
    const loader = $('#loading-screen');
    setTimeout(() => loader.classList.add('done'), 900);
  });

  /* ------------------------------------------------------------------ */
  /* Ambient background: mouse-reactive glow + parallax on auroras       */
  /* ------------------------------------------------------------------ */
  const glow = $('#cursor-glow');
  const auroras = $$('.bg-aurora');
  let targetX = 50, targetY = 40, curX = 50, curY = 40;

  window.addEventListener('pointermove', (e) => {
    targetX = (e.clientX / window.innerWidth) * 100;
    targetY = (e.clientY / window.innerHeight) * 100;
  });

  function animateBackground() {
    curX += (targetX - curX) * 0.06;
    curY += (targetY - curY) * 0.06;
    document.documentElement.style.setProperty('--mx', curX + '%');
    document.documentElement.style.setProperty('--my', curY + '%');

    const shiftX = (curX - 50) * 0.4;
    const shiftY = (curY - 50) * 0.4;
    auroras.forEach((a, i) => {
      const depth = (i + 1) * 0.6;
      a.style.marginLeft = `${shiftX * depth * 0.3}px`;
      a.style.marginTop = `${shiftY * depth * 0.3}px`;
    });

    requestAnimationFrame(animateBackground);
  }
  animateBackground();

  /* ------------------------------------------------------------------ */
  /* Floating particles (generated once, CSS handles motion)            */
  /* ------------------------------------------------------------------ */
  const particleField = $('#particle-field');
  const PARTICLE_COUNT = window.innerWidth < 700 ? 18 : 34;
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = document.createElement('span');
    p.className = 'particle';
    const size = rand(2, 5);
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.left = `${rand(0, 100)}%`;
    p.style.bottom = `${rand(-20, 0)}%`;
    p.style.animationDuration = `${rand(12, 26)}s`;
    p.style.animationDelay = `${rand(0, 20)}s`;
    particleField.appendChild(p);
  }

  /* ------------------------------------------------------------------ */
  /* Navbar scroll state                                                 */
  /* ------------------------------------------------------------------ */
  const nav = $('#nav');
  window.addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', window.scrollY > 30);
    backToTop.classList.toggle('show', window.scrollY > 500);
  }, { passive: true });

  /* ------------------------------------------------------------------ */
  /* Scroll-triggered reveal animations                                  */
  /* ------------------------------------------------------------------ */
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  $$('.reveal-up').forEach((el) => revealObserver.observe(el));

  /* ------------------------------------------------------------------ */
  /* Magnetic buttons                                                     */
  /* ------------------------------------------------------------------ */
  $$('.magnetic').forEach((btn) => {
    btn.addEventListener('pointermove', (e) => {
      const rect = btn.getBoundingClientRect();
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      btn.style.transform = `translate(${x * 0.25}px, ${y * 0.4}px)`;
    });
    btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
  });

  /* ------------------------------------------------------------------ */
  /* Ripple click effect                                                  */
  /* ------------------------------------------------------------------ */
  $$('.ripple').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const rect = btn.getBoundingClientRect();
      const dot = document.createElement('span');
      const size = Math.max(rect.width, rect.height);
      dot.className = 'ripple-dot';
      dot.style.width = dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - rect.left - size / 2}px`;
      dot.style.top = `${e.clientY - rect.top - size / 2}px`;
      btn.appendChild(dot);
      setTimeout(() => dot.remove(), 650);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Quality-card cursor-follow glow                                     */
  /* ------------------------------------------------------------------ */
  function attachCardGlow(card) {
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--qx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--qy', `${e.clientY - rect.top}px`);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Toast notifications                                                  */
  /* ------------------------------------------------------------------ */
  const toastStack = $('#toast-stack');
  function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast${type === 'error' ? ' error' : ''}`;
    el.innerHTML = `
      <span class="toast-icon">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
          ${type === 'error'
            ? '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>'
            : '<path d="M20 6L9 17l-5-5"/>'}
        </svg>
      </span>
      <span>${message}</span>
    `;
    toastStack.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 350);
    }, 3800);
  }

  /* ------------------------------------------------------------------ */
  /* Quality definitions                                                  */
  /* ------------------------------------------------------------------ */
  const VIDEO_QUALITIES = [
    { label: '144p',  badge: 'MP4', bitrate: 0.15 },
    { label: '240p',  badge: 'MP4', bitrate: 0.3 },
    { label: '360p',  badge: 'MP4', bitrate: 0.5 },
    { label: '480p',  badge: 'MP4', bitrate: 0.8 },
    { label: '720p',  badge: 'HD',  bitrate: 1.6, best: true },
    { label: '1080p', badge: 'FHD', bitrate: 3.0 },
    { label: '1440p', badge: '2K',  bitrate: 6.5 },
    { label: '2160p', badge: '4K',  bitrate: 14.0 },
  ];
  const AUDIO_QUALITIES = [
    { label: '64 kbps',  badge: 'MP3', bitrate: 0.008 },
    { label: '128 kbps', badge: 'MP3', bitrate: 0.016, best: true },
    { label: '192 kbps', badge: 'MP3', bitrate: 0.024 },
    { label: '256 kbps', badge: 'MP3', bitrate: 0.032 },
    { label: '320 kbps', badge: 'MP3', bitrate: 0.04 },
    { label: 'M4A',      badge: 'M4A', bitrate: 0.02 },
    { label: 'AAC',      badge: 'AAC', bitrate: 0.02 },
    { label: 'WAV',      badge: 'LOSSLESS', bitrate: 1.4 },
  ];

  let currentDurationSec = 240; // updated once a video is fetched

  function estimateSize(mbPerSecond, durationSec) {
    const mb = mbPerSecond * durationSec;
    return mb < 1 ? `${Math.round(mb * 1000)} KB` : `${mb.toFixed(mb > 100 ? 0 : 1)} MB`;
  }

  function buildQualityCards(container, list, kind) {
    container.innerHTML = '';
    list.forEach((q) => {
      const card = document.createElement('div');
      card.className = `quality-card${q.best ? ' best' : ''}`;
      card.innerHTML = `
        <div class="q-top">
          <span class="q-label">${q.label}</span>
          <span class="q-badge">${q.badge}</span>
        </div>
        <div class="q-meta">${estimateSize(q.bitrate, currentDurationSec)} · est.</div>
        <button class="q-download" type="button">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v13m0 0l-4-4m4 4l4-4"/><path d="M4 20h16"/></svg>
          Download
        </button>
      `;
      attachCardGlow(card);
      card.querySelector('.q-download').addEventListener('click', () => {
        startDownload(`${q.label} ${q.badge}`, kind);
      });
      container.appendChild(card);
    });
  }

  buildQualityCards($('#video-grid'), VIDEO_QUALITIES, 'video');
  buildQualityCards($('#audio-grid'), AUDIO_QUALITIES, 'audio');

  /* ------------------------------------------------------------------ */
  /* Tabs: video / audio                                                  */
  /* ------------------------------------------------------------------ */
  const tabVideo = $('#tab-video');
  const tabAudio = $('#tab-audio');
  const indicator = $('#tab-indicator');
  const videoGrid = $('#video-grid');
  const audioGrid = $('#audio-grid');

  function sizeIndicator(activeTab) {
    indicator.style.width = `${activeTab.offsetWidth}px`;
    indicator.style.transform = `translateX(${activeTab.offsetLeft - 6}px)`;
  }
  function setTab(name) {
    const isVideo = name === 'video';
    tabVideo.classList.toggle('active', isVideo);
    tabAudio.classList.toggle('active', !isVideo);
    videoGrid.hidden = !isVideo;
    audioGrid.hidden = isVideo;
    sizeIndicator(isVideo ? tabVideo : tabAudio);
  }
  tabVideo.addEventListener('click', () => setTab('video'));
  tabAudio.addEventListener('click', () => setTab('audio'));
  window.addEventListener('resize', () => sizeIndicator(tabVideo.classList.contains('active') ? tabVideo : tabAudio));
  // initial sizing after layout settles
  requestAnimationFrame(() => sizeIndicator(tabVideo));

  /* ------------------------------------------------------------------ */
  /* Fetching video metadata                                              */
  /* ------------------------------------------------------------------ */
  const urlInput      = $('#url-input');
  const fetchBtn       = $('#fetch-btn');
  const pasteBtn       = $('#paste-btn');
  const clearBtn       = $('#clear-btn');
  const skeletonSection = $('#skeleton-section');
  const previewSection  = $('#preview-section');
  const backToTop       = $('#back-to-top');

  const previewThumb    = $('#preview-thumb');
  const previewTitle    = $('#preview-title');
  const previewChannel  = $('#preview-channel');
  const previewDuration = $('#preview-duration');
  const previewViews    = $('#preview-views');
  const previewDate     = $('#preview-date');
  const previewSize     = $('#preview-size');
  const previewRes      = $('#preview-res');
  const previewFormat   = $('#preview-format');
  const copyUrlBtn      = $('#copy-url-btn');

  let lastFetchedUrl = '';

  async function fetchVideoMeta(url) {
    const id = extractVideoId(url);
    if (!id) throw new Error('That doesn\u2019t look like a valid YouTube link.');

    // Real metadata via YouTube's public oEmbed endpoint (no key required).
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
    const res = await fetch(oembedUrl);
    if (!res.ok) throw new Error('Couldn\u2019t find that video. Double-check the link and try again.');
    const data = await res.json();

    // oEmbed doesn't expose duration/views/upload date, so those are
    // estimated for the demo — swap this block out for real values
    // from your backend/extraction service.
    const duration = Math.round(rand(90, 720));
    const views = Math.round(rand(5_000, 40_000_000));

    return {
      id,
      title: data.title || 'Untitled video',
      channel: data.author_name || 'Unknown channel',
      thumbnail: `https://img.youtube.com/vi/${id}/maxresdefault.jpg`,
      duration,
      views,
      date: randomPastDate(),
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
    };
  }

  async function handleFetch() {
    const url = urlInput.value.trim();
    if (!url) {
      toast('Paste a YouTube link first.', 'error');
      urlInput.focus();
      return;
    }

    fetchBtn.classList.add('is-loading');
    previewSection.hidden = true;
    skeletonSection.hidden = false;

    try {
      const meta = await fetchVideoMeta(url);
      currentDurationSec = meta.duration;
      lastFetchedUrl = meta.watchUrl;

      previewThumb.src = meta.thumbnail;
      previewThumb.onerror = () => { previewThumb.src = `https://img.youtube.com/vi/${meta.id}/hqdefault.jpg`; };
      previewTitle.textContent = meta.title;
      previewChannel.textContent = meta.channel;
      previewDuration.textContent = formatDuration(meta.duration);
      previewViews.textContent = formatNumber(meta.views);
      previewDate.textContent = meta.date;
      previewSize.textContent = estimateSize(3.0, meta.duration) + ' est. (1080p)';
      previewRes.textContent = '1080p';
      previewFormat.textContent = 'MP4';

      buildQualityCards(videoGrid, VIDEO_QUALITIES, 'video');
      buildQualityCards(audioGrid, AUDIO_QUALITIES, 'audio');

      skeletonSection.hidden = true;
      previewSection.hidden = false;
      $('#qualities').scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Video found — pick a quality below.');
    } catch (err) {
      skeletonSection.hidden = true;
      toast(err.message || 'Something went wrong fetching that video.', 'error');
    } finally {
      fetchBtn.classList.remove('is-loading');
    }
  }

  fetchBtn.addEventListener('click', handleFetch);
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleFetch();
    if (e.key === 'Escape') { urlInput.value = ''; }
  });

  /* Paste / clear / global Ctrl+V shortcut */
  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      urlInput.value = text;
      urlInput.focus();
      toast('Link pasted.');
    } catch {
      toast('Couldn\u2019t read clipboard — paste manually with Ctrl+V.', 'error');
    }
  });
  clearBtn.addEventListener('click', () => { urlInput.value = ''; urlInput.focus(); });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.activeElement === urlInput) urlInput.value = '';
  });

  copyUrlBtn.addEventListener('click', async () => {
    if (!lastFetchedUrl) return;
    try {
      await navigator.clipboard.writeText(lastFetchedUrl);
      toast('Link copied to clipboard.');
    } catch {
      toast('Couldn\u2019t copy the link.', 'error');
    }
  });

  /* ------------------------------------------------------------------ */
  /* Download simulation + local history                                 */
  /* ------------------------------------------------------------------ */
  const progressSection = $('#progress-section');
  const progressFill    = $('#progress-fill');
  const progressPercent = $('#progress-percent');
  const progressLabel   = $('#progress-label');

  const HISTORY_KEY = 'panniko_history';

  function getHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
    catch { return []; }
  }
  function saveHistory(list) {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 8)));
  }

  function renderHistory() {
    const list = getHistory();
    const container = $('#history-list');
    const emptyState = $('#history-empty');
    const clearBtnHistory = $('#clear-history-btn');

    container.querySelectorAll('.history-item').forEach((el) => el.remove());

    if (list.length === 0) {
      emptyState.hidden = false;
      clearBtnHistory.hidden = true;
      return;
    }
    emptyState.hidden = true;
    clearBtnHistory.hidden = false;

    list.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'history-item';
      row.innerHTML = `
        <img src="${item.thumb}" alt="" loading="lazy">
        <div class="history-item-info">
          <h4>${item.title}</h4>
          <span>${item.quality} · ${item.time}</span>
        </div>
        <button class="history-item-remove" aria-label="Remove">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      `;
      row.querySelector('.history-item-remove').addEventListener('click', () => {
        saveHistory(getHistory().filter((h) => h.id !== item.id));
        renderHistory();
      });
      container.appendChild(row);
    });
  }
  renderHistory();

  $('#clear-history-btn').addEventListener('click', () => {
    saveHistory([]);
    renderHistory();
    toast('Download history cleared.');
  });

  function startDownload(qualityLabel, kind) {
    progressSection.hidden = false;
    progressSection.scrollIntoView({ behavior: 'smooth', block: 'center' });

    let pct = 0;
    progressLabel.textContent = `Preparing ${qualityLabel}…`;
    progressFill.style.width = '0%';
    progressPercent.textContent = '0%';

    const stages = [
      [18, 'Contacting source…'],
      [46, 'Downloading stream…'],
      [78, kind === 'audio' ? 'Encoding audio…' : 'Muxing video…'],
      [100, 'Finalizing file…'],
    ];
    let stageIndex = 0;

    const timer = setInterval(() => {
      const [target, label] = stages[stageIndex];
      pct += rand(3, 9);
      if (pct >= target) {
        pct = target;
        progressLabel.textContent = label;
        stageIndex++;
      }
      progressFill.style.width = `${clamp(pct, 0, 100)}%`;
      progressPercent.textContent = `${Math.round(clamp(pct, 0, 100))}%`;

      if (pct >= 100) {
        clearInterval(timer);
        finishDownload(qualityLabel);
      }
    }, 160);
  }

  function finishDownload(qualityLabel) {
    setTimeout(() => {
      progressSection.hidden = true;

      // Produce a real local file so the "Download" action is genuine —
      // point this at your backend's binary stream in production.
      const receipt = {
        title: previewTitle.textContent || 'Untitled video',
        channel: previewChannel.textContent || 'Unknown channel',
        quality: qualityLabel,
        source: lastFetchedUrl || urlInput.value,
        generatedAt: new Date().toISOString(),
        note: 'Download Panniko demo receipt — connect a backend extractor to deliver the real media file.',
      };
      const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${(receipt.title || 'panniko-download').slice(0, 40).replace(/[^\w\- ]/g, '')} - ${qualityLabel}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);

      const historyItem = {
        id: `${Date.now()}`,
        title: previewTitle.textContent || 'Untitled video',
        thumb: previewThumb.src || '',
        quality: qualityLabel,
        time: 'just now',
      };
      const list = getHistory();
      list.unshift(historyItem);
      saveHistory(list);
      renderHistory();

      toast(`${qualityLabel} ready — check your downloads.`);
    }, 350);
  }

  /* ------------------------------------------------------------------ */
  /* Back to top                                                          */
  /* ------------------------------------------------------------------ */
  backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  /* ------------------------------------------------------------------ */
  /* Footer year                                                          */
  /* ------------------------------------------------------------------ */
  $('#year').textContent = new Date().getFullYear();

  /* ------------------------------------------------------------------ */
  /* Global Ctrl+V paste-anywhere shortcut                                */
  /* ------------------------------------------------------------------ */
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && document.activeElement !== urlInput) {
      urlInput.focus();
    }
  });
})();
