(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const videos = Array.from(document.querySelectorAll('video.showcase-video'));

  // ---------------------------------------------------------------------------
  // 1. Smart Video Lazy Hydration & Viewport Playback (60 FPS without bloat)
  // ---------------------------------------------------------------------------
  function hydrateVideoSources(video) {
    if (video.dataset.hydrated === '1') return;
    const sources = video.querySelectorAll('source[data-src]');
    sources.forEach((srcEl) => {
      srcEl.setAttribute('src', srcEl.getAttribute('data-src'));
      srcEl.removeAttribute('data-src');
    });
    if (sources.length > 0) {
      video.load();
    }
    video.dataset.hydrated = '1';
  }

  function muteAllVideos(exceptVideo) {
    videos.forEach((v) => {
      if (v !== exceptVideo && !v.muted) {
        v.muted = true;
        const btn = document.querySelector(`[data-audio-toggle="${v.id}"]`);
        if (btn) {
          btn.classList.remove('active-audio');
          btn.setAttribute('aria-pressed', 'false');
          btn.textContent = btn.dataset.mutedLabel || 'Ativar áudio';
        }
      }
    });
  }

  const preloadObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          hydrateVideoSources(entry.target);
          preloadObserver.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '420px 0px' }
  );

  const playbackObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        if (entry.isIntersecting && !prefersReducedMotion) {
          hydrateVideoSources(video);
          video.play().catch(() => {});
        } else if (!video.paused) {
          video.pause();
        }
      });
    },
    { threshold: 0.22 }
  );

  videos.forEach((v) => {
    preloadObserver.observe(v);
    playbackObserver.observe(v);
  });

  // Per-video audio & play/pause controls
  document.addEventListener('click', (ev) => {
    const audioBtn = ev.target.closest('[data-audio-toggle]');
    if (audioBtn) {
      const targetId = audioBtn.getAttribute('data-audio-toggle');
      const video = document.getElementById(targetId);
      if (!video) return;
      hydrateVideoSources(video);

      if (video.muted) {
        stopAbEngine();
        muteAllVideos(video);
        video.muted = false;
        video.volume = 0.92;
        video.play().catch(() => {});
        audioBtn.classList.add('active-audio');
        audioBtn.setAttribute('aria-pressed', 'true');
        audioBtn.textContent = 'Áudio ativo';
      } else {
        video.muted = true;
        audioBtn.classList.remove('active-audio');
        audioBtn.setAttribute('aria-pressed', 'false');
        audioBtn.textContent = audioBtn.dataset.mutedLabel || 'Ativar áudio';
      }
      return;
    }

    const zoomBtn = ev.target.closest('[data-modal-video]');
    if (zoomBtn) {
      openVideoModal(
        zoomBtn.getAttribute('data-modal-video'),
        zoomBtn.getAttribute('data-modal-title') || 'Kronos Stutter'
      );
    }
  });

  // ---------------------------------------------------------------------------
  // 2. Fullscreen Cinema Video Modal
  // ---------------------------------------------------------------------------
  const modal = document.getElementById('videoModal');
  const modalTitle = document.getElementById('videoModalTitle');
  const modalPlayer = document.getElementById('videoModalPlayer');
  const modalCloseBtn = document.getElementById('videoModalClose');

  function openVideoModal(slug, title) {
    if (!modal || !modalPlayer) return;
    muteAllVideos(null);
    stopAbEngine();
    modalTitle.textContent = title;
    modalPlayer.innerHTML = `
      <source src="assets/videos/${slug}.mp4" type="video/mp4">
      <source src="assets/videos/${slug}.webm" type="video/webm">
    `;
    modalPlayer.muted = false;
    modalPlayer.volume = 0.92;
    modal.hidden = false;
    modalPlayer.load();
    modalPlayer.play().catch(() => {});
    modalCloseBtn.focus();
  }

  function closeVideoModal() {
    if (!modal || modal.hidden) return;
    modalPlayer.pause();
    modalPlayer.innerHTML = '';
    modal.hidden = true;
  }

  if (modalCloseBtn && modal) {
    modalCloseBtn.addEventListener('click', closeVideoModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeVideoModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeVideoModal();
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Interactive Phase-Locked Web Audio Before / After A/B Console
  // ---------------------------------------------------------------------------
  const AB_TRACKS = [
    {
      id: 'techhouse',
      title: 'TechHouse Groove · 128 BPM',
      meta: 'Stutter 1/8 → 1/32 EXP · Tape Stop 1B · Stereo 65%',
      dryUrl: 'assets/audio/ab_01_techhouse_dry.m4a',
      wetUrl: 'assets/audio/ab_01_techhouse_wet.m4a',
      fallbackDry: 'assets/audio/ab_01_techhouse_dry.wav',
      fallbackWet: 'assets/audio/ab_01_techhouse_wet.wav',
    },
    {
      id: 'vocal',
      title: 'Vocal Formant Catch · Complex',
      meta: 'Complex 16-Step (Play / Roll / Stuck / Rise) · Formant 72%',
      dryUrl: 'assets/audio/ab_02_vocal_catch_dry.m4a',
      wetUrl: 'assets/audio/ab_02_vocal_catch_wet.m4a',
      fallbackDry: 'assets/audio/ab_02_vocal_catch_dry.wav',
      fallbackWet: 'assets/audio/ab_02_vocal_catch_wet.wav',
    },
    {
      id: 'neuro',
      title: 'Neuro Filter Sweep · 24dB',
      meta: 'HPF/LPF 24dB Auto-Sweep EXP · 1/16 → 1/64 · Space Tail 48%',
      dryUrl: 'assets/audio/ab_03_neuro_filter_dry.m4a',
      wetUrl: 'assets/audio/ab_03_neuro_filter_wet.m4a',
      fallbackDry: 'assets/audio/ab_03_neuro_filter_dry.wav',
      fallbackWet: 'assets/audio/ab_03_neuro_filter_wet.wav',
    },
    {
      id: 'pluck',
      title: 'Melodic Pluck Drop · Pitch +12',
      meta: 'Pitch Ramp +12 st · Fade Out 55% · Stereo 100% · Tape Stop 2B',
      dryUrl: 'assets/audio/ab_04_pluck_drop_dry.m4a',
      wetUrl: 'assets/audio/ab_04_pluck_drop_wet.m4a',
      fallbackDry: 'assets/audio/ab_04_pluck_drop_dry.wav',
      fallbackWet: 'assets/audio/ab_04_pluck_drop_wet.wav',
    },
  ];

  const abState = {
    ctx: null,
    trackIndex: 0,
    mode: 'wet', // 'dry' | 'wet'
    playing: false,
    offsetSec: 0,
    startedAtCtx: 0,
    durationSec: 7.5,
    srcDry: null,
    srcWet: null,
    gainDry: null,
    gainWet: null,
    cache: new Map(), // id -> { dryBuf, wetBuf, peaksDry, peaksWet }
    rafId: 0,
  };

  const abCanvas = document.getElementById('abWaveCanvas');
  const abPlayBtn = document.getElementById('abPlayBtn');
  const abBtnDry = document.getElementById('abModeDry');
  const abBtnWet = document.getElementById('abModeWet');
  const abTimeEl = document.getElementById('abTimeReadout');
  const abPresetDesc = document.getElementById('abPresetDesc');
  const abDownloadDry = document.getElementById('abDownloadDry');
  const abDownloadWet = document.getElementById('abDownloadWet');
  const abTabs = Array.from(document.querySelectorAll('.ab-preset-tab'));

  function ensureAudioContext() {
    if (!abState.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      abState.ctx = new AC();
    }
    if (abState.ctx.state === 'suspended') {
      abState.ctx.resume().catch(() => {});
    }
    return abState.ctx;
  }

  async function fetchDecodedAudio(ctx, primaryUrl, fallbackUrl) {
    for (const url of [primaryUrl, fallbackUrl]) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        return await ctx.decodeAudioData(arr);
      } catch (_) {
        // try next fallback format
      }
    }
    throw new Error('Falha ao carregar áudio A/B');
  }

  function extractPeaks(audioBuffer, bins = 180) {
    const ch0 = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(ch0.length / bins));
    const peaks = new Float32Array(bins);
    for (let i = 0; i < bins; i++) {
      let mx = 0;
      const start = i * step;
      const end = Math.min(ch0.length, start + step);
      for (let s = start; s < end; s += 4) {
        const v = Math.abs(ch0[s]);
        if (v > mx) mx = v;
      }
      peaks[i] = Math.min(1, mx);
    }
    return peaks;
  }

  async function loadTrack(index) {
    const track = AB_TRACKS[index];
    const ctx = ensureAudioContext();
    if (!abState.cache.has(track.id)) {
      abTimeEl.textContent = 'Carregando stems lossless/AAC...';
      const [dryBuf, wetBuf] = await Promise.all([
        fetchDecodedAudio(ctx, track.dryUrl, track.fallbackDry),
        fetchDecodedAudio(ctx, track.wetUrl, track.fallbackWet),
      ]);
      abState.cache.set(track.id, {
        dryBuf,
        wetBuf,
        peaksDry: extractPeaks(dryBuf),
        peaksWet: extractPeaks(wetBuf),
      });
    }
    const entry = abState.cache.get(track.id);
    abState.durationSec = Math.min(entry.dryBuf.duration, entry.wetBuf.duration);
    drawAbWaveform();
    return entry;
  }

  function stopAbSourcesOnly() {
    if (abState.srcDry) {
      try { abState.srcDry.stop(); } catch (_) {}
      abState.srcDry.disconnect();
      abState.srcDry = null;
    }
    if (abState.srcWet) {
      try { abState.srcWet.stop(); } catch (_) {}
      abState.srcWet.disconnect();
      abState.srcWet = null;
    }
  }

  function stopAbEngine() {
    if (!abState.playing) return;
    const elapsed = (abState.ctx.currentTime - abState.startedAtCtx) + abState.offsetSec;
    abState.offsetSec = elapsed % abState.durationSec;
    stopAbSourcesOnly();
    abState.playing = false;
    if (abPlayBtn) abPlayBtn.textContent = 'Tocar Comparação';
    if (abState.rafId) cancelAnimationFrame(abState.rafId);
    drawAbWaveform();
  }

  async function startAbEngine(offsetOverride) {
    muteAllVideos(null);
    const entry = await loadTrack(abState.trackIndex);
    const ctx = ensureAudioContext();
    stopAbSourcesOnly();

    if (typeof offsetOverride === 'number') {
      abState.offsetSec = Math.max(0, Math.min(offsetOverride, abState.durationSec - 0.05));
    }

    const srcDry = ctx.createBufferSource();
    const srcWet = ctx.createBufferSource();
    srcDry.buffer = entry.dryBuf;
    srcWet.buffer = entry.wetBuf;
    srcDry.loop = true;
    srcWet.loop = true;
    srcDry.loopEnd = abState.durationSec;
    srcWet.loopEnd = abState.durationSec;

    const gainDry = ctx.createGain();
    const gainWet = ctx.createGain();
    gainDry.gain.value = abState.mode === 'dry' ? 1 : 0;
    gainWet.gain.value = abState.mode === 'wet' ? 1 : 0;

    srcDry.connect(gainDry).connect(ctx.destination);
    srcWet.connect(gainWet).connect(ctx.destination);

    const startAt = ctx.currentTime + 0.015;
    srcDry.start(startAt, abState.offsetSec % abState.durationSec);
    srcWet.start(startAt, abState.offsetSec % abState.durationSec);

    abState.srcDry = srcDry;
    abState.srcWet = srcWet;
    abState.gainDry = gainDry;
    abState.gainWet = gainWet;
    abState.startedAtCtx = startAt;
    abState.playing = true;

    if (abPlayBtn) abPlayBtn.textContent = 'Pausar Comparação';
    tickAbVisual();
  }

  function setAbMode(nextMode) {
    abState.mode = nextMode;
    abBtnDry.classList.toggle('is-active', nextMode === 'dry');
    abBtnWet.classList.toggle('is-active', nextMode === 'wet');
    abBtnDry.setAttribute('aria-pressed', String(nextMode === 'dry'));
    abBtnWet.setAttribute('aria-pressed', String(nextMode === 'wet'));

    if (abState.ctx && abState.gainDry && abState.gainWet) {
      const now = abState.ctx.currentTime;
      const rampEnd = now + 0.014;
      abState.gainDry.gain.setTargetAtTime(nextMode === 'dry' ? 1 : 0, now, 0.005);
      abState.gainWet.gain.setTargetAtTime(nextMode === 'wet' ? 1 : 0, now, 0.005);
      void rampEnd;
    }
    drawAbWaveform();
  }

  function getAbProgress01() {
    if (!abState.playing || !abState.ctx) {
      return (abState.offsetSec % abState.durationSec) / abState.durationSec;
    }
    const pos = Math.max(0, (abState.ctx.currentTime - abState.startedAtCtx) + abState.offsetSec);
    return (pos % abState.durationSec) / abState.durationSec;
  }

  function drawAbWaveform() {
    if (!abCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = abCanvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width * dpr));
    const h = Math.max(80, Math.round(rect.height * dpr));
    if (abCanvas.width !== w || abCanvas.height !== h) {
      abCanvas.width = w;
      abCanvas.height = h;
    }
    const ctx2d = abCanvas.getContext('2d');
    ctx2d.clearRect(0, 0, w, h);

    // Subtle bar grid (4 bars)
    ctx2d.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx2d.lineWidth = 1;
    for (let b = 1; b < 4; b++) {
      const x = Math.round((w * b) / 4);
      ctx2d.beginPath();
      ctx2d.moveTo(x, 0);
      ctx2d.lineTo(x, h);
      ctx2d.stroke();
    }

    const track = AB_TRACKS[abState.trackIndex];
    const cached = abState.cache.get(track.id);
    const peaks = cached
      ? (abState.mode === 'dry' ? cached.peaksDry : cached.peaksWet)
      : null;

    const midY = h * 0.5;
    const barCount = peaks ? peaks.length : 140;
    const barW = w / barCount;
    const activeCol = abState.mode === 'dry' ? '#7ea3ff' : '#ffb547';
    const prog01 = getAbProgress01();

    for (let i = 0; i < barCount; i++) {
      const val = peaks
        ? peaks[i]
        : (0.22 + 0.55 * Math.abs(Math.sin(i * 0.24) * Math.cos(i * 0.07)));
      const bh = Math.max(3 * dpr, val * (h * 0.78));
      const x = i * barW;
      const past = i / barCount <= prog01;
      ctx2d.fillStyle = past ? activeCol : 'rgba(255,255,255,0.22)';
      ctx2d.fillRect(x, midY - bh * 0.5, Math.max(1.5 * dpr, barW - 1.5), bh);
    }

    // Playhead needle
    const px = prog01 * w;
    ctx2d.strokeStyle = '#35cb94';
    ctx2d.lineWidth = 2 * dpr;
    ctx2d.beginPath();
    ctx2d.moveTo(px, 0);
    ctx2d.lineTo(px, h);
    ctx2d.stroke();

    if (abTimeEl) {
      const curSec = prog01 * abState.durationSec;
      const label = abState.mode === 'dry' ? 'ORIGINAL (DRY)' : 'KRONOS STUTTER (PROCESSADO)';
      abTimeEl.textContent = `${label} · ${curSec.toFixed(2)}s / ${abState.durationSec.toFixed(2)}s`;
    }
  }

  function tickAbVisual() {
    drawAbWaveform();
    if (abState.playing) {
      abState.rafId = requestAnimationFrame(tickAbVisual);
    }
  }

  if (abPlayBtn) {
    abPlayBtn.addEventListener('click', () => {
      if (abState.playing) stopAbEngine();
      else startAbEngine().catch(() => {});
    });

    abBtnDry.addEventListener('click', () => {
      setAbMode('dry');
      if (!abState.playing) startAbEngine().catch(() => {});
    });

    abBtnWet.addEventListener('click', () => {
      setAbMode('wet');
      if (!abState.playing) startAbEngine().catch(() => {});
    });

    abTabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => {
        const wasPlaying = abState.playing;
        stopAbEngine();
        abState.trackIndex = idx;
        abState.offsetSec = 0;
        abTabs.forEach((t, j) => t.classList.toggle('is-active', j === idx));
        const info = AB_TRACKS[idx];
        if (abPresetDesc) abPresetDesc.textContent = info.meta;
        if (abDownloadDry) abDownloadDry.href = info.fallbackDry;
        if (abDownloadWet) abDownloadWet.href = info.fallbackWet;
        loadTrack(idx).then(() => {
          if (wasPlaying) startAbEngine(0).catch(() => {});
        }).catch(() => {});
      });
    });

    if (abCanvas) {
      abCanvas.addEventListener('click', (ev) => {
        const rect = abCanvas.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const seekSec = u * abState.durationSec;
        abState.offsetSec = seekSec;
        if (abState.playing) {
          startAbEngine(seekSec).catch(() => {});
        } else {
          drawAbWaveform();
        }
      });
    }

    drawAbWaveform();
    window.addEventListener('resize', drawAbWaveform, { passive: true });
  }

  // ---------------------------------------------------------------------------
  // 4. FAQ Accordion
  // ---------------------------------------------------------------------------
  document.querySelectorAll('.faq-trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      const panel = document.getElementById(btn.getAttribute('aria-controls'));
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      if (panel) panel.hidden = open;
    });
  });
})();
