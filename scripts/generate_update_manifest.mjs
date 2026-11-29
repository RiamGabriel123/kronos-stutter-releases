#!/usr/bin/env node
/**
 * generate_update_manifest.mjs
 * Builds public CDN manifest.json directly from GitHub Releases + SHA256SUMS.txt
 * Zero external npm dependencies (requires Node.js >= 20).
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_REPO = process.env.KRONOS_UPDATE_REPO || 'RiamGabriel123/kronos-stutter-releases';
const SITE_URL = 'https://riamgabriel123.github.io/kronos-stutter-releases/';

function parseArgs(argv) {
  const opts = {
    repo: DEFAULT_REPO,
    out: 'manifest.json',
    verifyLinks: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (a === '--verify-links') opts.verifyLinks = true;
  }
  return opts;
}

function normalizeVer(raw) {
  return String(raw || '').trim().replace(/^[vV]/, '');
}

function parseSemVer(raw) {
  const clean = normalizeVer(raw).split('+')[0];
  if (!clean) return null;
  const dash = clean.indexOf('-');
  const core = dash >= 0 ? clean.slice(0, dash) : clean;
  const pre = dash >= 0 ? clean.slice(dash + 1).toLowerCase() : '';
  const nums = core.split('.').map((p) => Number.parseInt(p, 10));
  if (nums.length === 0 || nums.length > 3 || nums.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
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
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    if (i >= pa.length) return -1;
    if (i >= pb.length) return 1;
    if (pa[i] === pb[i]) continue;
    const na = /^\d+$/.test(pa[i]);
    const nb = /^\d+$/.test(pb[i]);
    if (na && nb) {
      const va = Number(pa[i]);
      const vb = Number(pb[i]);
      if (va !== vb) return va < vb ? -1 : 1;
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

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function classifyAsset(asset, shaMap) {
  const name = asset.name || '';
  const low = name.toLowerCase();
  // Exclude metadata/checksum manifests from binary download buttons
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
    } else {
      format = 'archive';
      label = 'Pacote Windows (x64)';
    }
  } else if (low.includes('mac') || low.includes('osx') || low.includes('darwin') || low.endsWith('.pkg') || low.endsWith('.dmg')) {
    os = 'macos';
    arch = low.includes('arm64') && !low.includes('universal') ? 'arm64' : 'universal';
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
    } else {
      format = 'archive';
      label = 'Pacote macOS Universal (Intel & Apple Silicon)';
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
    download_count: Number(asset.download_count || 0),
    sha256: shaMap.get(name) || shaMap.get(low) || '',
  };
}

function parseChangelog(body) {
  const raw = String(body || '').replace(/\r\n/g, '\n').trim();
  const res = { added: [], fixed: [], performance: [], ui: [], other: [], markdown: raw };
  if (!raw) return res;

  let currentBucket = 'auto';
  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,4}\s+/.test(line)) {
      const h = line.replace(/^#{1,4}\s+/, '').toLowerCase();
      if (/nov|feat|recurs|adicion/.test(h)) currentBucket = 'added';
      else if (/fix|corri|bug|ajuste/.test(h)) currentBucket = 'fixed';
      else if (/perf|desemp|otim|cpu/.test(h)) currentBucket = 'performance';
      else if (/ui|interfac|visual|layout/.test(h)) currentBucket = 'ui';
      else currentBucket = 'auto';
      continue;
    }

    const cleanBullet = line
      .replace(/^[-*•]\s+/, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim();

    if (!cleanBullet || /^\*\(.*\)\*$/.test(line) || cleanBullet.startsWith('(Para publicação automática')) {
      continue;
    }

    if (currentBucket !== 'auto') {
      res[currentBucket].push(cleanBullet);
      continue;
    }

    const low = cleanBullet.toLowerCase();
    if (/cpu|desemp|otim|travamento|memória|latência|estátic|\/mt|60 fps/.test(low)) {
      res.performance.push(cleanBullet);
    } else if (/fix|corri|bug|erro|ableton|piano roll|dependência/.test(low)) {
      res.fixed.push(cleanBullet);
    } else if (/ui|interface|layout|botão|modal|painel|stutter|curva|preset/.test(low)) {
      res.ui.push(cleanBullet);
    } else if (/windows|macos|vst3|au|standalone|instalador|novo|att|adicion|compat/.test(low)) {
      res.added.push(cleanBullet);
    } else {
      res.other.push(cleanBullet);
    }
  }
  return res;
}

function ghHeaders(accept = 'application/vnd.github+json') {
  const headers = {
    'User-Agent': 'KronosAudioLab-ManifestBot/1.0',
    Accept: accept,
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.RELEASES_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchShaMap(assets) {
  const map = new Map();
  const sumAsset = assets.find((a) => String(a.name || '').toLowerCase() === 'sha256sums.txt');
  if (!sumAsset || !sumAsset.browser_download_url) return map;

  try {
    const resp = await fetch(sumAsset.browser_download_url, {
      headers: { 'User-Agent': 'KronosAudioLab-ManifestBot/1.0' },
      redirect: 'follow',
    });
    if (!resp.ok) return map;
    const text = await resp.text();
    for (const line of text.split(/\r?\n/)) {
      const m = /^([a-fA-F0-9]{64})\s+\*?(.+?)\s*$/.exec(line.trim());
      if (m) {
        const hash = m[1].toLowerCase();
        const fname = m[2].trim();
        map.set(fname, hash);
        map.set(fname.toLowerCase(), hash);
      }
    }
  } catch (_) {
    // Non-fatal; checksum remains empty if asset unavailable
  }
  return map;
}

async function verifyAssetUrl(url) {
  let resp = await fetch(url, { method: 'HEAD', redirect: 'follow' });
  if (resp.status === 405 || resp.status === 403) {
    resp = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      redirect: 'follow',
    });
  }
  return resp.status;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const apiUrl = `https://api.github.com/repos/${opts.repo}/releases?per_page=50`;
  console.log(`Fetching releases from ${apiUrl}...`);

  const resp = await fetch(apiUrl, { headers: ghHeaders() });
  if (!resp.ok) {
    throw new Error(`GitHub Releases API returned HTTP ${resp.status} ${resp.statusText}`);
  }

  const rawReleases = await resp.json();
  const validReleases = (Array.isArray(rawReleases) ? rawReleases : [])
    .filter((r) => !r.draft && parseSemVer(r.tag_name) !== null)
    .sort((a, b) => compareSemVerDesc(a.tag_name, b.tag_name));

  const releasesOut = [];
  for (const rel of validReleases) {
    const sv = parseSemVer(rel.tag_name);
    const isPre = Boolean(rel.prerelease || sv.isPrerelease);
    const channel = isPre && sv.channel === 'stable' ? 'beta' : sv.channel;
    const shaMap = await fetchShaMap(rel.assets || []);

    const assets = [];
    for (const rawAsset of rel.assets || []) {
      const item = classifyAsset(rawAsset, shaMap);
      if (item) assets.push(item);
    }

    const winPrimary =
      assets.find((a) => a.os === 'windows' && a.format === 'installer-exe') ||
      assets.find((a) => a.os === 'windows') ||
      null;
    const macPrimary =
      assets.find((a) => a.os === 'macos' && a.format === 'installer-pkg') ||
      assets.find((a) => a.os === 'macos' && a.format === 'installer-dmg') ||
      assets.find((a) => a.os === 'macos') ||
      null;
    const linuxPrimary = assets.find((a) => a.os === 'linux') || null;

    const formatsSet = new Set(assets.map((a) => a.format));
    const changelog = parseChangelog(rel.body || '');

    releasesOut.push({
      tag_name: rel.tag_name,
      version: sv.raw,
      name: rel.name || `Kronos Stutter ${rel.tag_name}`,
      channel,
      prerelease: isPre,
      published_at: rel.published_at || rel.created_at || '',
      html_url: rel.html_url,
      download_win: winPrimary ? winPrimary.download_url : '',
      download_mac: macPrimary ? macPrimary.download_url : '',
      download_linux: linuxPrimary ? linuxPrimary.download_url : '',
      notes: changelog.markdown,
      changelog,
      compatibility: {
        windows: Boolean(winPrimary),
        macos: Boolean(macPrimary),
        macos_arch: macPrimary ? ['arm64', 'x86_64'] : [],
        linux: Boolean(linuxPrimary),
        formats: Array.from(formatsSet),
        daws: ['FL Studio', 'Ableton Live', 'Logic Pro', 'Steinberg Cubase', 'Studio One', 'REAPER'],
      },
      assets,
    });
  }

  const latestStable = releasesOut.find((r) => !r.prerelease) || null;
  const latestPrerelease = releasesOut.find((r) => r.prerelease) || null;
  const primary = latestStable || latestPrerelease;

  if (opts.verifyLinks) {
    for (const r of releasesOut) {
      for (const a of r.assets) {
        const status = await verifyAssetUrl(a.download_url);
        console.log(`  [${status}] ${r.tag_name} -> ${a.name}`);
        if (status >= 400) {
          throw new Error(`Broken download asset URL (${status}): ${a.download_url}`);
        }
      }
    }
  }

  const manifest = {
    schema_version: 2,
    generated_at: new Date().toISOString(),
    repo: opts.repo,
    site_url: SITE_URL,
    pricing: 'free',
    version: primary ? primary.version : '1.0.0',
    latest_version: primary ? primary.version : '1.0.0',
    channel: primary ? primary.channel : 'stable',
    published_at: primary ? primary.published_at : '',
    notes: primary ? primary.notes : '',
    changelog: primary ? primary.changelog : { added: [], fixed: [], performance: [], ui: [], other: [], markdown: '' },
    download_win: primary ? primary.download_win : '',
    download_mac: primary ? primary.download_mac : '',
    download_page: primary ? primary.html_url : `https://github.com/${opts.repo}/releases`,
    compatibility: primary ? primary.compatibility : { windows: true, macos: false, linux: false, formats: [], daws: [] },
    assets: primary ? primary.assets : [],
    latest_stable: latestStable,
    latest_prerelease: latestPrerelease,
    releases: releasesOut,
  };

  const outPath = path.resolve(opts.out);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Manifest written: ${outPath} (${releasesOut.length} release(s), latest_stable=${latestStable?.version ?? 'none'})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
