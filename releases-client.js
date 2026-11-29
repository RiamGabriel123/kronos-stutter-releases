(() => {
  'use strict';

  const REPO = 'RiamGabriel123/kronos-stutter-releases';
  const API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
  const MANIFEST_URL = 'manifest.json';
  const CACHE_KEY = 'kronos_stutter_rel_cache_v2';
  const CACHE_TTL_MS = 10 * 60 * 1000;

  function detectVisitorOs() {
    const plat = (
      (navigator.userAgentData && navigator.userAgentData.platform) ||
      navigator.platform ||
      navigator.userAgent ||
      ''
    ).toLowerCase();
    if (plat.includes('mac') || plat.includes('darwin')) return 'macos';
    if (plat.includes('linux') || plat.includes('x11')) return 'linux';
    return 'windows';
  }

  function formatDatePtBr(iso) {
    if (!iso) return 'Recente';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${bytes} B`;
  }

  function parseSemVer(raw) {
    const clean = String(raw || '').trim().replace(/^[vV]/, '').split('+')[0];
    if (!clean) return null;
    const dash = clean.indexOf('-');
    const core = dash >= 0 ? clean.slice(0, dash) : clean;
    const pre = dash >= 0 ? clean.slice(dash + 1).toLowerCase() : '';
    const nums = core.split('.').map((n) => Number.parseInt(n, 10));
    if (nums.length === 0 || nums.some((n) => !Number.isFinite(n))) return null;
    while (nums.length < 3) nums.push(0);
    let channel = 'stable';
    if (pre) {
      if (pre.includes('alpha')) channel = 'alpha';
      else if (pre.includes('beta')) channel = 'beta';
      else if (pre.includes('rc')) channel = 'rc';
      else channel = 'prerelease';
    }
    return { major: nums[0], minor: nums[1], patch: nums[2], pre, channel, isPrerelease: Boolean(pre), raw: clean };
  }

  function comparePre(a, b) {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    const pa = a.split('.');
    const pb = b.split('.');
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if (i >= pa.length) return -1;
      if (i >= pb.length) return 1;
      if (pa[i] === pb[i]) continue;
      const na = /^\d+$/.test(pa[i]);
      const nb = /^\d+$/.test(pb[i]);
      if (na && nb) {
        const d = Number(pa[i]) - Number(pb[i]);
        if (d !== 0) return d < 0 ? -1 : 1;
      } else if (na !== nb) {
        return na ? -1 : 1;
      } else {
        return pa[i] < pb[i] ? -1 : 1;
      }
    }
    return 0;
  }

  function compareSemVerDesc(aStr, bStr) {
    const a = parseSemVer(aStr);
    const b = parseSemVer(bStr);
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    if (a.major !== b.major) return b.major - a.major;
    if (a.minor !== b.minor) return b.minor - a.minor;
    if (a.patch !== b.patch) return b.patch - a.patch;
    return comparePre(b.pre, a.pre);
  }

  function parseChangelogFromMarkdown(body) {
    const raw = String(body || '').replace(/\r\n/g, '\n').trim();
    const out = { added: [], fixed: [], performance: [], ui: [], other: [], markdown: raw };
    if (!raw) return out;
    let bucket = 'auto';
    for (const lineRaw of raw.split('\n')) {
      const line = lineRaw.trim();
      if (!line) continue;
      if (/^#{1,4}\s+/.test(line)) {
        const h = line.replace(/^#{1,4}\s+/, '').toLowerCase();
        if (/nov|feat|recurs|adicion/.test(h)) bucket = 'added';
        else if (/fix|corri|bug|ajuste/.test(h)) bucket = 'fixed';
        else if (/perf|desemp|otim|cpu/.test(h)) bucket = 'performance';
        else if (/ui|interfac|visual|layout/.test(h)) bucket = 'ui';
        else bucket = 'auto';
        continue;
      }
      const clean = line.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '').replace(/`/g, '').trim();
      if (!clean || clean.startsWith('(Para publicação automática')) continue;
      if (bucket !== 'auto') {
        out[bucket].push(clean);
        continue;
      }
      const low = clean.toLowerCase();
      if (/cpu|desemp|otim|travamento|memória|latência|estátic|\/mt|60 fps/.test(low)) out.performance.push(clean);
      else if (/fix|corri|bug|erro|ableton|piano roll/.test(low)) out.fixed.push(clean);
      else if (/ui|interface|layout|botão|modal|painel|stutter|curva|preset/.test(low)) out.ui.push(clean);
      else if (/windows|macos|vst3|au|standalone|instalador|novo|att|adicion/.test(low)) out.added.push(clean);
      else out.other.push(clean);
    }
    return out;
  }

  function classifyRawAsset(asset) {
    const name = asset.name || '';
    const low = name.toLowerCase();
    if (low === 'version.json' || low === 'manifest.json' || low === 'sha256sums.txt' || low.endsWith('.sha256')) {
      return null;
    }
    let os = null;
    let format = 'archive';
    let arch = 'x64';
    let label = name;

    if (low.includes('win') || low.endsWith('.exe') || low.endsWith('.msi')) {
      os = 'windows';
      arch = low.includes('arm64') ? 'arm64' : 'x64';
      if (low.endsWith('.exe')) {
        format = 'installer-exe';
        label = 'Instalador Windows (.exe · VST3 + Standalone)';
      } else if (low.endsWith('.msi')) {
        format = 'installer-msi';
        label = 'Instalador MSI Windows (x64)';
      } else if (low.includes('clap')) {
        format = 'clap';
        label = 'Plugin CLAP (Windows x64)';
      } else if (low.includes('vst3')) {
        format = 'vst3';
        label = 'Bundle VST3 Portátil (Windows x64)';
      }
    } else if (low.includes('mac') || low.includes('osx') || low.endsWith('.pkg') || low.endsWith('.dmg')) {
      os = 'macos';
      arch = 'universal';
      if (low.endsWith('.pkg')) {
        format = 'installer-pkg';
        label = 'Instalador PKG macOS Universal (VST3 + AU + Standalone · Intel & Apple Silicon)';
      } else if (low.endsWith('.dmg')) {
        format = 'installer-dmg';
        label = 'Imagem DMG macOS Universal (Intel & Apple Silicon)';
      } else if (low.includes('clap')) {
        format = 'clap';
        label = 'Plugin CLAP macOS Universal';
      } else if (low.includes('au') || low.includes('component')) {
        format = 'au';
        label = 'Audio Unit (.component · macOS Universal)';
      } else if (low.includes('vst3')) {
        format = 'vst3';
        label = 'Bundle VST3 macOS Universal';
      }
    } else if (low.includes('linux') || low.endsWith('.tar.gz') || low.endsWith('.appimage') || low.endsWith('.deb')) {
      os = 'linux';
      arch = 'x64';
      format = low.includes('clap') ? 'clap' : low.includes('vst3') ? 'vst3' : 'archive';
      label = `Pacote Linux (${name})`;
    }

    if (!os) return null;
    return {
      name,
      os,
      format,
      arch,
      label,
      size_bytes: Number(asset.size || 0),
      size_human: formatBytes(Number(asset.size || 0)),
      download_url: asset.browser_download_url,
      sha256: '',
    };
  }

  function normalizeGitHubApiReleases(apiList, fallbackManifest) {
    const manifestMap = new Map();
    if (fallbackManifest && Array.isArray(fallbackManifest.releases)) {
      for (const r of fallbackManifest.releases) manifestMap.set(r.tag_name, r);
    }

    const releases = apiList
      .filter((r) => !r.draft && parseSemVer(r.tag_name))
      .sort((a, b) => compareSemVerDesc(a.tag_name, b.tag_name))
      .map((r) => {
        const sv = parseSemVer(r.tag_name);
        const existing = manifestMap.get(r.tag_name);
        const shaLookup = new Map();
        if (existing && Array.isArray(existing.assets)) {
          for (const a of existing.assets) {
            if (a.sha256) shaLookup.set(a.name, a.sha256);
          }
        }
        const assets = [];
        for (const raw of r.assets || []) {
          const item = classifyRawAsset(raw);
          if (item) {
            if (shaLookup.has(item.name)) item.sha256 = shaLookup.get(item.name);
            assets.push(item);
          }
        }
        const isPre = Boolean(r.prerelease || sv.isPrerelease);
        return {
          tag_name: r.tag_name,
          version: sv.raw,
          name: r.name || `Kronos Stutter ${r.tag_name}`,
          channel: isPre && sv.channel === 'stable' ? 'beta' : sv.channel,
          prerelease: isPre,
          published_at: r.published_at || r.created_at || '',
          html_url: r.html_url,
          notes: r.body || '',
          changelog: (existing && existing.changelog) || parseChangelogFromMarkdown(r.body || ''),
          assets,
        };
      });

    return {
      source: 'github-api+manifest',
      releases,
      latest_stable: releases.find((r) => !r.prerelease) || null,
      latest_prerelease: releases.find((r) => r.prerelease) || null,
    };
  }

  async function loadReleaseState() {
    let manifest = null;
    try {
      const mResp = await fetch(MANIFEST_URL, { cache: 'no-cache' });
      if (mResp.ok) manifest = await mResp.json();
    } catch (_) {
      // ignore if absent locally before build
    }

    // Read cached GitHub API response if fresh (< 10 min)
    try {
      const cachedRaw = localStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS && Array.isArray(cached.apiList) && cached.apiList.length > 0) {
          return normalizeGitHubApiReleases(cached.apiList, manifest);
        }
      }
    } catch (_) {}

    // Attempt live GitHub Releases API (no token exposed; graceful fallback to CDN manifest.json)
    try {
      const apiResp = await fetch(API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (apiResp.ok) {
        const apiList = await apiResp.json();
        if (Array.isArray(apiList) && apiList.length > 0) {
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), apiList }));
          } catch (_) {}
          return normalizeGitHubApiReleases(apiList, manifest);
        }
      }
    } catch (_) {}

    if (manifest && Array.isArray(manifest.releases)) {
      return {
        source: 'manifest-cdn',
        releases: manifest.releases,
        latest_stable: manifest.latest_stable || null,
        latest_prerelease: manifest.latest_prerelease || null,
      };
    }

    return { source: 'unavailable', releases: [], latest_stable: null, latest_prerelease: null };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function channelBadgeClass(channel) {
    if (channel === 'alpha') return 'eyebrow coral';
    if (channel === 'beta' || channel === 'rc' || channel === 'prerelease') return 'eyebrow';
    return 'eyebrow mint';
  }

  function channelLabel(channel) {
    if (channel === 'alpha') return 'Alpha Experimental';
    if (channel === 'beta') return 'Beta Preview';
    if (channel === 'rc') return 'Release Candidate';
    return 'Estável Oficial';
  }

  function pickPrimaryAssetForOs(release, os) {
    if (!release || !Array.isArray(release.assets)) return null;
    const osAssets = release.assets.filter((a) => a.os === os);
    if (osAssets.length === 0) return null;
    if (os === 'windows') {
      return osAssets.find((a) => a.format === 'installer-exe') || osAssets[0];
    }
    if (os === 'macos') {
      return osAssets.find((a) => a.format === 'installer-pkg') || osAssets.find((a) => a.format === 'installer-dmg') || osAssets[0];
    }
    return osAssets[0];
  }

  function populateHeaderAndHero(state, visitorOs) {
    const rel = state.latest_stable || state.latest_prerelease || state.releases[0];
    if (!rel) return;

    const navBtn = document.querySelector('[data-bind="nav-download"]');
    if (navBtn) {
      navBtn.textContent = `Baixar Grátis v${rel.version}`;
    }

    const heroBtn = document.querySelector('[data-bind="hero-download"]');
    const primaryAsset = pickPrimaryAssetForOs(rel, visitorOs) || rel.assets[0];
    if (heroBtn) {
      if (primaryAsset) {
        const osName = visitorOs === 'macos' ? 'macOS Universal' : visitorOs === 'linux' ? 'Linux' : 'Windows (x64)';
        heroBtn.textContent = `Baixar Grátis v${rel.version} · ${osName}`;
        heroBtn.setAttribute('href', primaryAsset.download_url);
      } else {
        heroBtn.textContent = `Baixar Grátis v${rel.version}`;
        heroBtn.setAttribute('href', '#download');
      }
    }

    const heroPill = document.querySelector('[data-bind="hero-release-pill"]');
    if (heroPill) {
      const sizeStr = primaryAsset ? ` · ${primaryAsset.size_human}` : '';
      heroPill.textContent = `100% Gratuito · Versão atual v${rel.version} (${channelLabel(rel.channel)}) · Lançado em ${formatDatePtBr(rel.published_at)}${sizeStr}`;
    }
  }

  function renderDownloadCenter(state, visitorOs) {
    const root = document.getElementById('downloadCenterRoot');
    if (!root) return;

    if (!state.releases.length) {
      root.replaceChildren(el('p', 'dl-meta-line', 'Nenhuma release encontrada no momento. Consulte o repositório oficial no GitHub.'));
      return;
    }

    let selectedChannel = state.latest_stable ? 'stable' : 'prerelease';
    let selectedOs = visitorOs;

    // Default to Windows if visitor is Linux and no Linux release asset exists
    const getTargetRelease = () => {
      if (selectedChannel === 'prerelease' && state.latest_prerelease) return state.latest_prerelease;
      return state.latest_stable || state.releases[0];
    };

    const hasAnyLinuxAsset = state.releases.some((r) => (r.assets || []).some((a) => a.os === 'linux'));
    if (selectedOs === 'linux' && !hasAnyLinuxAsset) selectedOs = 'windows';

    const draw = () => {
      const rel = getTargetRelease();
      const panel = el('div', 'dl-panel');

      // Top metadata & channel selector
      const topRow = el('div', 'dl-top-row');
      const leftMeta = el('div');
      leftMeta.appendChild(el('span', channelBadgeClass(rel.channel), `100% Gratuito · ${channelLabel(rel.channel)}`));
      leftMeta.appendChild(el('h3', 'dl-ver-title', `Kronos Stutter v${rel.version}`));
      leftMeta.appendChild(
        el(
          'div',
          'dl-meta-line',
          `Lançamento: ${formatDatePtBr(rel.published_at)} · Tag ${rel.tag_name} · Fonte: ${state.source === 'github-api+manifest' ? 'GitHub Releases API' : 'Manifesto CDN'}`
        )
      );
      topRow.appendChild(leftMeta);

      const chanBar = el('div', 'dl-channel-bar');
      if (state.latest_stable) {
        const bStable = el('button', `btn ${selectedChannel === 'stable' ? 'btn-mint' : ''}`, `Estável (v${state.latest_stable.version})`);
        bStable.type = 'button';
        bStable.addEventListener('click', () => {
          selectedChannel = 'stable';
          draw();
        });
        chanBar.appendChild(bStable);
      }
      if (state.latest_prerelease) {
        const bPre = el('button', `btn ${selectedChannel === 'prerelease' ? 'btn-primary' : ''}`, `Beta / Experimental (v${state.latest_prerelease.version})`);
        bPre.type = 'button';
        bPre.addEventListener('click', () => {
          selectedChannel = 'prerelease';
          draw();
        });
        chanBar.appendChild(bPre);
      } else {
        chanBar.appendChild(el('span', 'hud-badge', 'Nenhuma Beta pendente'));
      }
      topRow.appendChild(chanBar);
      panel.appendChild(topRow);

      // OS Selector Tabs (Windows, macOS, plus Linux ONLY when official Linux binaries exist)
      const osTabs = el('div', 'dl-os-tabs');
      osTabs.setAttribute('role', 'tablist');
      const osOptions = [
        { id: 'windows', label: 'Windows (x64)' },
        { id: 'macos', label: 'macOS (Intel & Apple Silicon)' },
      ];
      if (hasAnyLinuxAsset) osOptions.push({ id: 'linux', label: 'Linux (x64)' });

      for (const opt of osOptions) {
        const btn = el('button', `dl-os-tab ${selectedOs === opt.id ? 'is-active' : ''}`);
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(selectedOs === opt.id));
        btn.appendChild(el('span', '', opt.label));
        if (opt.id === visitorOs) {
          btn.appendChild(el('span', 'dl-detect-tag', 'Seu sistema'));
        }
        btn.addEventListener('click', () => {
          selectedOs = opt.id;
          draw();
        });
        osTabs.appendChild(btn);
      }
      panel.appendChild(osTabs);

      // Available assets strictly filtered to selected OS
      const osAssets = (rel.assets || []).filter((a) => a.os === selectedOs);
      const grid = el('div', 'dl-assets-grid');

      if (osAssets.length > 0) {
        osAssets.forEach((asset, idx) => {
          const card = el('div', `dl-asset-card ${idx === 0 ? 'is-primary' : ''}`);
          const head = el('div', 'dl-asset-head');
          const info = el('div');
          info.appendChild(el('h4', '', asset.label));
          info.appendChild(
            el('p', 'dl-meta-line', `${asset.name} · ${asset.size_human} · Arquitetura ${asset.arch.toUpperCase()}`)
          );
          head.appendChild(info);
          card.appendChild(head);

          if (asset.sha256) {
            const shaBox = el('div', 'dl-sha-box', `SHA-256: ${asset.sha256}`);
            card.appendChild(shaBox);
          }

          const actions = el('div', 'media-export-row');
          const dlLink = el('a', `btn ${idx === 0 ? 'btn-primary' : 'btn-mint'}`, `Baixar (${asset.size_human})`);
          dlLink.href = asset.download_url;
          dlLink.rel = 'noopener';
          actions.appendChild(dlLink);

          if (asset.sha256) {
            const copyBtn = el('button', 'media-link', 'Copiar SHA-256');
            copyBtn.type = 'button';
            copyBtn.addEventListener('click', () => {
              navigator.clipboard?.writeText(asset.sha256).then(() => {
                copyBtn.textContent = 'SHA-256 copiado!';
                setTimeout(() => { copyBtn.textContent = 'Copiar SHA-256'; }, 2000);
              }).catch(() => {});
            });
            actions.appendChild(copyBtn);
          }
          card.appendChild(actions);
          grid.appendChild(card);
        });
      } else {
        const emptyCard = el('div', 'dl-asset-card');
        const platformTitle = selectedOs === 'macos' ? 'macOS Universal (VST3 / AU .pkg)' : selectedOs;
        emptyCard.appendChild(el('h4', '', `${platformTitle} — Build via GitHub Actions macOS Runner`));
        emptyCard.appendChild(
          el(
            'p',
            'dl-meta-line',
            `Esta release (${rel.tag_name}) ainda não possui pacote publicado para ${platformTitle}. ` +
            'O workflow multiplataforma para macOS Universal (Intel + Apple Silicon · VST3 + AU + Standalone) já está configurado no CI/CD e aparecerá aqui automaticamente assim que a próxima release com runner macOS for publicada.'
          )
        );
        const relPage = el('a', 'btn', 'Ver Release no GitHub');
        relPage.href = rel.html_url;
        relPage.target = '_blank';
        relPage.rel = 'noopener noreferrer';
        emptyCard.appendChild(relPage);
        grid.appendChild(emptyCard);
      }
      panel.appendChild(grid);

      // Release changelog highlights + link to dedicated changelog.html
      const notesCard = el('div', 'dl-notes-card');
      notesCard.appendChild(el('strong', '', `Notas da versão v${rel.version}`));
      notesCard.appendChild(el('p', 'dl-meta-line', rel.notes || 'Correções e melhorias gerais de estabilidade.'));
      const notesRow = el('div', 'media-export-row');
      const clLink = el('a', 'btn', 'Ver Histórico Completo de Versões');
      clLink.href = 'changelog.html';
      notesRow.appendChild(clLink);
      const ghLink = el('a', 'media-link', 'Página oficial no GitHub');
      ghLink.href = rel.html_url;
      ghLink.target = '_blank';
      ghLink.rel = 'noopener noreferrer';
      notesRow.appendChild(ghLink);
      notesCard.appendChild(notesRow);
      panel.appendChild(notesCard);

      // Previous versions selector when > 1 release exists
      const older = state.releases.filter((r) => r.tag_name !== rel.tag_name);
      if (older.length > 0) {
        const prevWrap = el('div', 'dl-prev-list');
        prevWrap.appendChild(el('strong', '', 'Versões anteriores disponíveis'));
        for (const oldRel of older.slice(0, 4)) {
          const row = el('div', 'dl-prev-row');
          row.appendChild(
            el('span', '', `v${oldRel.version} (${channelLabel(oldRel.channel)}) · ${formatDatePtBr(oldRel.published_at)}`)
          );
          const links = el('div', 'media-export-row');
          for (const a of (oldRel.assets || []).slice(0, 2)) {
            const aBtn = el('a', 'media-link', `${a.os.toUpperCase()} · ${a.size_human}`);
            aBtn.href = a.download_url;
            aBtn.rel = 'noopener';
            links.appendChild(aBtn);
          }
          row.appendChild(links);
          prevWrap.appendChild(row);
        }
        panel.appendChild(prevWrap);
      }

      root.replaceChildren(panel);
    };

    draw();
  }

  function renderChangelogPage(state) {
    const root = document.getElementById('changelogRoot');
    if (!root) return;

    let filter = 'all';
    const filterButtons = Array.from(document.querySelectorAll('[data-cl-filter]'));

    const draw = () => {
      filterButtons.forEach((b) => {
        const active = b.getAttribute('data-cl-filter') === filter;
        b.classList.toggle('btn-primary', active);
        b.setAttribute('aria-pressed', String(active));
      });

      const items = state.releases.filter((r) => {
        if (filter === 'stable') return !r.prerelease;
        if (filter === 'prerelease') return r.prerelease;
        return true;
      });

      if (items.length === 0) {
        root.replaceChildren(
          el('div', 'release-entry', 'Nenhuma versão encontrada para o filtro selecionado no momento.')
        );
        return;
      }

      const frag = document.createDocumentFragment();
      items.forEach((rel, idx) => {
        const entry = el('article', 'release-entry');
        const head = el('div', 'release-head');
        const left = el('div');
        const badges = el('div', 'release-badges');
        if (idx === 0 && !rel.prerelease) badges.appendChild(el('span', 'eyebrow mint', 'Mais recente'));
        badges.appendChild(el('span', channelBadgeClass(rel.channel), channelLabel(rel.channel)));
        left.appendChild(badges);
        left.appendChild(el('h2', 'dl-ver-title', `${rel.name} (v${rel.version})`));
        left.appendChild(el('div', 'dl-meta-line', `Publicado em ${formatDatePtBr(rel.published_at)} · Tag ${rel.tag_name}`));
        head.appendChild(left);

        const ghBtn = el('a', 'btn', 'Abrir Release no GitHub');
        ghBtn.href = rel.html_url;
        ghBtn.target = '_blank';
        ghBtn.rel = 'noopener noreferrer';
        head.appendChild(ghBtn);
        entry.appendChild(head);

        // Categorized changelog groups
        const ch = rel.changelog || parseChangelogFromMarkdown(rel.notes);
        const groups = [
          { key: 'added', title: 'Novas funcionalidades' },
          { key: 'fixed', title: 'Correções de bugs' },
          { key: 'performance', title: 'Melhorias de desempenho' },
          { key: 'ui', title: 'Alterações de interface' },
          { key: 'other', title: 'Notas gerais' },
        ].filter((g) => Array.isArray(ch[g.key]) && ch[g.key].length > 0);

        if (groups.length > 0) {
          const cols = el('div', 'changelog-columns');
          for (const g of groups) {
            const box = el('div', 'changelog-group');
            box.appendChild(el('h4', '', g.title));
            const ul = el('ul');
            for (const line of ch[g.key]) ul.appendChild(el('li', '', line));
            box.appendChild(ul);
            cols.appendChild(box);
          }
          entry.appendChild(cols);
        } else if (rel.notes) {
          entry.appendChild(el('p', 'dl-meta-line', rel.notes));
        }

        // Assets + SHA-256
        if (Array.isArray(rel.assets) && rel.assets.length > 0) {
          const grid = el('div', 'dl-assets-grid');
          for (const asset of rel.assets) {
            const card = el('div', 'dl-asset-card');
            card.appendChild(el('h4', '', asset.label));
            card.appendChild(el('div', 'dl-meta-line', `${asset.name} · ${asset.size_human}`));
            if (asset.sha256) card.appendChild(el('div', 'dl-sha-box', `SHA-256: ${asset.sha256}`));
            const row = el('div', 'media-export-row');
            const aLink = el('a', 'btn btn-mint', `Baixar (${asset.size_human})`);
            aLink.href = asset.download_url;
            aLink.rel = 'noopener';
            row.appendChild(aLink);
            card.appendChild(row);
            grid.appendChild(card);
          }
          entry.appendChild(grid);
        }

        frag.appendChild(entry);
      });

      root.replaceChildren(frag);
    };

    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        filter = btn.getAttribute('data-cl-filter') || 'all';
        draw();
      });
    });

    draw();
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const visitorOs = detectVisitorOs();
    const state = await loadReleaseState();
    populateHeaderAndHero(state, visitorOs);
    renderDownloadCenter(state, visitorOs);
    renderChangelogPage(state);
  });
})();
