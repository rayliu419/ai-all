#!/usr/bin/env node
// skill-radar —— 每周扫一遍 skill / 插件 / MCP 市场，产出 md + html 榜单。
//
// 用法：
//   node docs-for-ai/skill-radar/scripts/scan.mjs            # 抓取 + 生成
//   node docs-for-ai/skill-radar/scripts/scan.mjs --render   # 只用 last-scan.json 重新生成（改 picks 后用）
//
// 产物：
//   docs/ai-market/skill-radar.md / .html    最新一期（人读）
//   docs/ai-market/archive/<date>.md         历史快照
//   docs-for-ai/skill-radar/state/last-scan.json   原始数据缓存
//   docs-for-ai/skill-radar/state/seen.json        去重状态（判断"本周新增"）
//
// 零依赖，Node >= 18（用内置 fetch）。

import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, '../../..');
const STATE_DIR = path.join(ROOT, 'docs-for-ai/skill-radar/state');
const OUT_DIR = path.join(ROOT, 'docs/ai-market');
const ARCHIVE_DIR = path.join(OUT_DIR, 'archive');

const NOW = new Date();
const LOCAL_TZ = 'Asia/Shanghai';
const localDate = (d) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: LOCAL_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(d),
  );
const localDateTime = (d) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: LOCAL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(d));
const TODAY = localDate(NOW);
const DAY = 86400e3;
const WEEK_AGO = new Date(NOW - 7 * DAY);
const MONTH_AGO = new Date(NOW - 30 * DAY);

const GB_TOKEN = process.env.GITHUB_TOKEN || '';
const UA = 'skill-radar/1.0 (+https://github.com/rayliu419/ai-all)';

const SECTIONS = [
  { key: 'official', title: '官方 Skills（anthropics/skills）', note: 'Anthropic 官方仓库，每个 skill 自带 SKILL.md 说明，质量最稳。' },
  { key: 'skillsSh', title: '社区热门 Skills（skills.sh 安装量）', note: '按安装量排序 —— 安装量比 star 更接近“真的有人在用”。' },
  { key: 'awesome', title: '精选合集（awesome-claude-skills）', note: '人工策展清单，说明写得比自动抓取准。' },
  { key: 'ghNew', title: '新冒头的 Skills 仓库（GitHub topic）', note: 'topic:claude-skills，近 30 天有推送，按 star 排序。' },
  { key: 'dsh', title: 'DeepSeek / DSH 插件（npm）', note: 'keywords:dsh-plugin / deepseek-harness，按周下载量排序；新包即使下载少也保留。' },
  { key: 'mcp', title: 'MCP Servers（官方 registry 本周新增 / 更新）', note: 'registry.modelcontextprotocol.io 的 updated_since 结果，含远程接入地址。' },
];

// ---------- 小工具 ----------

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clean = (s = '') =>
  String(s)
    .replace(/\s+/g, ' ')
    .replace(/[|]/g, '\\|')
    .trim();

const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s || '');

const fmtNum = (n) => {
  if (!n && n !== 0) return '';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k';
  return String(n);
};

const ago = (d) => {
  if (!d) return '';
  const days = Math.floor((NOW - new Date(d)) / DAY);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  if (days < 30) return `${days} 天前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${Math.floor(days / 365)} 年前`;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const shortDate = (d) => (d ? `${String(d).slice(5, 7)}/${String(d).slice(8, 10)}` : '');

async function get(url, { json = true, timeout = 25000, headers = {} } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, ...(json ? { accept: 'application/json' } : {}), ...headers },
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status} ${url}`);
        await sleep(1200 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return json ? await res.json() : await res.text();
    } catch (e) {
      lastErr = e;
      await sleep(800 * (attempt + 1));
    }
  }
  throw lastErr;
}

// 从 SKILL.md / README 的 YAML frontmatter 里抠 description
function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const body = m[1];
  const out = {};
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (!kv) continue;
    const [, k, v] = kv;
    if (v && !/^[>|][+-]?\d*$/.test(v)) {
      out[k] = v.replace(/^["']|["']$/g, '');
    } else {
      // 折叠块：收集后续缩进行
      const buf = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) buf.push(lines[++i].trim());
      out[k] = buf.join(' ');
    }
  }
  return out;
}

// ---------- 来源 1：anthropics/skills 官方仓库 ----------

async function scanOfficial() {
  const tree = await get('https://api.github.com/repos/anthropics/skills/git/trees/HEAD?recursive=1');
  const paths = (tree.tree || []).filter((t) => t.path.endsWith('SKILL.md')).map((t) => t.path).slice(0, 60);
  const items = [];
  for (const p of paths) {
    try {
      const raw = await get(`https://raw.githubusercontent.com/anthropics/skills/HEAD/${p}`, { json: false, timeout: 15000 });
      const fm = parseFrontmatter(raw);
      const name = fm.name || p.split('/').slice(-2, -1)[0];
      items.push({
        id: `official:${name}`,
        name,
        url: `https://github.com/anthropics/skills/blob/HEAD/${p}`,
        desc: trunc(clean(fm.description || ''), 240) || '（SKILL.md 没有 description）',
        heatValue: 0,
        heat: '官方',
        sub: p.split('/')[0],
        updated: '',
      });
    } catch {
      /* 单个失败不影响整批 */
    }
    await sleep(60);
  }
  return items;
}

// ---------- 来源 2：skills.sh 安装量榜 ----------

const SKILL_QUERIES = [
  'pdf', 'docx', 'xlsx', 'slides', 'design', 'frontend', 'react', 'code-review', 'test', 'debug',
  'git', 'sql', 'database', 'api', 'browser', 'playwright', 'scrape', 'search', 'research', 'writing',
  'data', 'chart', 'image', 'video', 'audio', 'security', 'deploy', 'docker', 'k8s', 'aws',
  'notion', 'github', 'jira', 'slack', 'email', 'calendar', 'memory', 'agent', 'mcp', 'skill',
  'python', 'typescript', 'go', 'rust', 'mobile', 'ios', 'android', 'excel', 'markdown', 'obsidian',
];

const decodeEntities = (s = '') =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&hellip;/g, '…')
    .replace(/&#x27;/g, "'");

// 详情页的 og:description 就是这个 skill 自己 SKILL.md 的 description。
// URL 形态有两种：3 段 id 走 /<owner>/<repo>/<skill>，2 段（source 是域名）走 /skills/<source>/<skill>。
async function skillDetail(s) {
  const candidates = [`https://www.skills.sh/${s.id}`, `https://www.skills.sh/skills/${s.id}`];
  for (const url of candidates) {
    try {
      const html = await get(url, { json: false, timeout: 15000 });
      const m =
        html.match(/og:description"\s+content="([^"]*)"/) || html.match(/<meta name="description" content="([^"]*)"/);
      return { url, desc: m ? trunc(decodeEntities(m[1]).replace(/\s+/g, ' ').trim(), 240) : '' };
    } catch {
      /* 试下一个 URL 形态 */
    }
  }
  return null; // 两种都打不开：宁可不收，也不要放个 404 链接
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        try {
          out[i] = await fn(items[i], i);
        } catch {
          out[i] = null;
        }
      }
    }),
  );
  return out;
}

async function scanSkillsSh() {
  const seen = new Map();
  for (const q of SKILL_QUERIES) {
    try {
      const r = await get(`https://www.skills.sh/api/search?q=${encodeURIComponent(q)}`);
      for (const s of r.skills || []) {
        if (!seen.has(s.id)) seen.set(s.id, s);
      }
    } catch {
      /* 忽略单个 query 失败 */
    }
    await sleep(80);
  }

  const top = [...seen.values()]
    .filter((s) => (s.installs || 0) > 0)
    .sort((a, b) => (b.installs || 0) - (a.installs || 0))
    .slice(0, 48);

  // 详情页拿真实 description（并行 8 路，约 10 秒）
  const details = await mapLimit(top, 8, skillDetail);

  return top
    .map((s, i) => ({ s, d: details[i] }))
    .filter((x) => x.d)
    .map(({ s, d }) => ({
      id: `skills.sh:${s.id}`,
      name: s.name,
      url: d.url,
      desc: d.desc, // 兜底：稍后用其他来源的说明补
      heatValue: s.installs || 0,
      heat: `安装 ${fmtNum(s.installs)}`,
      sub: s.source,
      updated: '',
    }));
}

// ---------- 来源 3：awesome-claude-skills 清单 ----------

async function scanAwesome() {
  const raw = await get('https://raw.githubusercontent.com/travisvn/awesome-claude-skills/HEAD/README.md', {
    json: false,
  });
  const items = [];
  let heading = '';
  for (const line of raw.split(/\r?\n/)) {
    const h = line.match(/^#{2,3}\s+(.*)$/);
    if (h) {
      heading = h[1].replace(/[*_`]/g, '').trim();
      continue;
    }
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 4) continue;
    const nameCell = cells[1];
    const link = nameCell.match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
    if (!link) continue;
    const name = link[1].replace(/[*`]/g, '').trim();
    const url = link[2];
    const descCells = cells.slice(2, -1).filter((c) => c && !/^-+$/.test(c) && !/^[\p{Emoji}\s]+$/u.test(c));
    const desc = clean(descCells.join(' · ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
    if (!desc || /^description$/i.test(desc)) continue;
    items.push({
      id: `awesome:${url}`,
      name,
      url,
      desc: trunc(desc, 220),
      heatValue: 0,
      heat: '',
      sub: heading,
      updated: '',
    });
  }
  return items;
}

// ---------- 来源 4：GitHub 新仓库（topic） ----------

async function ghSearchRepos(q, sort = 'stars') {
  const h = GB_TOKEN ? { authorization: `Bearer ${GB_TOKEN}` } : {};
  const r = await get(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=${sort}&order=desc&per_page=30`,
    { headers: h },
  );
  return r.items || [];
}

async function scanGhNew() {
  const since = MONTH_AGO.toISOString().slice(0, 10);
  const items = [];
  for (const topic of ['claude-skills', 'claude-code-skills']) {
    try {
      const repos = await ghSearchRepos(`topic:${topic} pushed:>${since}`);
      for (const r of repos) {
        items.push({
          id: `gh:${r.full_name}`,
          name: r.full_name,
          url: r.html_url,
          desc: trunc(clean(r.description || ''), 220) || '（仓库没有 description）',
          heatValue: r.stargazers_count || 0,
          heat: `★ ${fmtNum(r.stargazers_count)}`,
          sub: topic,
          updated: r.pushed_at || '',
          _repo: r.full_name,
        });
      }
    } catch (e) {
      console.warn(`  ! github topic ${topic} 失败: ${e.message}`);
    }
    await sleep(400);
  }
  // 同名仓库只留一条
  const m = new Map();
  for (const it of items) if (!m.has(it.id)) m.set(it.id, it);
  return [...m.values()].sort((a, b) => b.heatValue - a.heatValue).slice(0, 30);
}

// ---------- 来源 5：npm 上的 DSH 插件 ----------

const NPM_QUERIES = ['keywords:dsh-plugin', 'keywords:deepseek-harness', 'keywords:dsh', 'text=dsh-plugin'];

async function scanNpm() {
  const pkgs = new Map();
  for (const q of NPM_QUERIES) {
    try {
      const r = await get(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=100`);
      for (const o of r.objects || []) {
        const p = o.package || {};
        if (!pkgs.has(p.name)) {
          pkgs.set(p.name, {
            name: p.name,
            desc: p.description || '',
            date: p.date || '',
            version: p.version,
            links: p.links || {},
            keywords: p.keywords || [],
            weekly: o.downloads?.weekly || 0,
            monthly: o.downloads?.monthly || 0,
          });
        }
      }
    } catch (e) {
      console.warn(`  ! npm "${q}" 失败: ${e.message}`);
    }
    await sleep(200);
  }

  const all = [...pkgs.values()].filter((p) => {
    const hay = `${p.name} ${p.desc} ${(p.keywords || []).join(' ')}`.toLowerCase();
    const isCore = p.name.startsWith('@deepseek-ai/'); // harness 自己的内部包，不是能装的插件
    return !isCore && (hay.includes('dsh') || hay.includes('deepseek'));
  });

  const fresh = all.filter((p) => p.date && new Date(p.date) >= WEEK_AGO);
  const popular = all.filter((p) => p.weekly >= 20).sort((a, b) => b.weekly - a.weekly).slice(0, 30);

  const merged = new Map();
  for (const p of [...fresh.sort((a, b) => b.weekly - a.weekly), ...popular]) merged.set(p.name, p);

  return [...merged.values()]
    .sort((a, b) => b.weekly - a.weekly)
    .slice(0, 40)
    .map((p) => ({
      id: `npm:${p.name}`,
      name: p.name,
      url: p.links.npm || `https://www.npmjs.com/package/${p.name}`,
      desc: trunc(clean(p.desc), 220) || '（npm 上没有 description）',
      heatValue: p.weekly,
      heat: `${fmtNum(p.weekly)}/周`,
      sub: p.links.repository ? p.links.repository.replace(/^git\+/, '').replace(/\.git$/, '') : '',
      updated: p.date,
    }));
}

// ---------- 来源 6：MCP 官方 registry ----------

async function scanMcp() {
  const since = new Date(NOW - 8 * DAY).toISOString();
  let cursor = '';
  const items = [];
  for (let page = 0; page < 6; page++) {
    const url =
      `https://registry.modelcontextprotocol.io/v0/servers?limit=100&version=latest&updated_since=${encodeURIComponent(since)}` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
    const r = await get(url);
    for (const o of r.servers || []) {
      const s = o.server || {};
      const meta = o._meta?.['io.modelcontextprotocol.registry/official'] || {};
      const repo = (s.repository?.url || '').replace(/^git\+/, '').replace(/\.git$/, '');
      const remote = (s.remotes || [])[0]?.url || '';
      items.push({
        id: `mcp:${s.name}@${s.version}`,
        name: s.title || s.name,
        url: s.websiteUrl || repo || remote || `https://registry.modelcontextprotocol.io`,
        desc: trunc(clean(s.description || ''), 200) || '（registry 没有 description）',
        heatValue: repo ? 1e6 : 0,
        heat: `更新 ${shortDate(meta.publishedAt || meta.updatedAt)}`,
        sub: remote ? `remote: ${remote}` : repo ? 'stdio / repo' : '',
        updated: meta.publishedAt || meta.updatedAt || '',
      });
    }
    cursor = r.metadata?.nextCursor || '';
    if (!cursor) break;
  }
  // 同名 server 只留最新一版，避免同一项目刷屏
  const byName = new Map();
  for (const it of items) {
    const key = it.name.toLowerCase();
    const prev = byName.get(key);
    if (!prev || (it.updated || '') > (prev.updated || '')) byName.set(key, it);
  }
  return [...byName.values()]
    .sort((a, b) => b.heatValue - a.heatValue || String(b.updated).localeCompare(String(a.updated)))
    .slice(0, 60);
}

// ---------- 去重 / 新增判定 ----------

function loadJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function markNew(items, seen) {
  let fresh = 0;
  for (const it of items) {
    const prev = seen[it.id];
    it.isNew = !prev;
    if (it.isNew) {
      seen[it.id] = { first: TODAY, last: TODAY };
      fresh++;
    } else {
      prev.last = TODAY;
    }
  }
  return fresh;
}

function pruneSeen(seen) {
  const cutoff = new Date(NOW - 200 * DAY).toISOString().slice(0, 10);
  for (const [k, v] of Object.entries(seen)) if (v.last < cutoff) delete seen[k];
}

// ---------- 渲染 ----------

function renderMd(payload, picks) {
  const { sources, sections } = payload;
  const generatedAt = localDateTime(payload.generatedAt);
  const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const L = [];
  L.push('# Skill / 插件雷达');
  L.push('');
  L.push(`> 自动生成于 ${generatedAt} · 每周一次 · 源：skills.sh / npm / MCP registry / GitHub`);
  L.push('');

  if (picks) {
    L.push('## 本周值得看');
    L.push('');
    L.push(picks.trim());
    L.push('');
  }

  const newItems = sections
    .flatMap((s) => s.items)
    .filter((i) => i.isNew)
    .sort((a, b) => b.heatValue - a.heatValue);
  const firstRun = newItems.length === sections.flatMap((s) => s.items).length && newItems.length > 0;
  if (newItems.length) {
    L.push(firstRun ? `## 首次扫描收录（${newItems.length}）` : `## 本周新增（${newItems.length}）`);
    L.push('');
    L.push('| 名称 | 链接 | 说明 | 热度 | 板块 |');
    L.push('| --- | --- | --- | --- | --- |');
    for (const i of newItems.slice(0, 25)) {
      L.push(`| ${cell(i.name)} | ${cell(i.url)} | ${cell(i.desc)} | ${cell(i.heat)} | ${cell(i.sectionTitle)} |`);
    }
    L.push('');
  }

  for (const s of sections) {
    if (!s.items.length) continue;
    L.push(`## ${s.title}`);
    L.push('');
    L.push(`*${s.note}*`);
    L.push('');
    L.push('| 名称 | 链接 | 说明 | 热度 |');
    L.push('| --- | --- | --- | --- |');
    for (const i of s.items.slice(0, 45)) {
      const badge = i.isNew ? ' 🆕' : '';
      L.push(`| ${cell(i.name)}${badge} | ${cell(i.url)} | ${cell(i.desc)} | ${cell(i.heat)} |`);
    }
    L.push('');
  }

  L.push('---');
  L.push('');
  L.push('来源状态：');
  for (const s of sources) {
    L.push(`- ${s.ok ? '✅' : '❌'} \`${s.key}\` ${s.count} 条${s.error ? ` — ${s.error}` : ''}`);
  }
  L.push('');
  L.push(`<sub>原始数据：\`docs-for-ai/skill-radar/state/last-scan.json\`</sub>`);
  L.push('');
  return L.join('\n');
}

function renderHtml(payload, picks) {
  const { sources, sections } = payload;
  const generatedAt = localDateTime(payload.generatedAt);
  const newItems = sections
    .flatMap((s) => s.items.map((i) => ({ ...i, sectionTitle: s.title })))
    .filter((i) => i.isNew)
    .sort((a, b) => b.heatValue - a.heatValue);
  const totalItems = sections.reduce((n, s) => n + s.items.length, 0);
  const firstRun = newItems.length === totalItems && totalItems > 0;

  const row = (i) => `
        <tr class="${i.isNew ? 'is-new' : ''}" data-new="${i.isNew ? 1 : 0}" data-text="${esc(
          (i.name + ' ' + i.desc + ' ' + (i.sub || '')).toLowerCase(),
        )}">
          <td class="c-name"><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.name)}</a>${
            i.isNew ? '<span class="badge">NEW</span>' : ''
          }${i.sub ? `<span class="sub">${esc(i.sub)}</span>` : ''}</td>
          <td class="c-desc">${esc(i.desc)}</td>
          <td class="c-heat">${esc(i.heat)}</td>
        </tr>`;

  const sectionHtml = (s) =>
    s.items.length
      ? `<section id="${s.key}">
      <h2>${esc(s.title)}<span class="count">${s.items.length}</span></h2>
      <p class="note">${esc(s.note)}</p>
      <table>
        <thead><tr><th>名称</th><th>说明</th><th>热度</th></tr></thead>
        <tbody>${s.items.map(row).join('')}</tbody>
      </table>
    </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Skill / 插件雷达 · ${generatedAt.slice(0, 10)}</title>
<style>
  :root { --bg:#f5faf6; --card:#e8f5ec; --line:#c3dbcc; --ink:#2d3a31; --muted:#5f7266; --accent:#A83E1E; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.65 -apple-system,"PingFang SC","Segoe UI",system-ui,sans-serif; }
  .page { max-width: 1080px; margin: 0 auto; padding: 40px 28px 80px; }
  header.top { border-bottom:2px solid var(--line); padding-bottom:18px; margin-bottom:26px; }
  h1 { font-size:26px; margin:0 0 6px; letter-spacing:.5px; }
  .meta { color:var(--muted); font-size:13.5px; }
  .stats { display:flex; gap:18px; flex-wrap:wrap; margin-top:12px; }
  .stat { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:6px 12px; font-size:13px; }
  .stat b { color:var(--accent); }
  .toolbar { position:sticky; top:0; background:var(--bg); padding:12px 0; display:flex; gap:12px; align-items:center; border-bottom:1px solid var(--line); z-index:5; }
  .toolbar input[type=search] { flex:1; padding:8px 12px; border:1px solid var(--line); border-radius:8px; background:#fff; font:inherit; }
  .toolbar label { font-size:13px; color:var(--muted); white-space:nowrap; }
  .picks { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:16px 20px; margin:24px 0; }
  .picks h2 { margin:0 0 10px; font-size:16px; }
  .picks ul { margin:0; padding-left:20px; }
  section { margin:36px 0 0; scroll-margin-top: 64px; }
  h2 { font-size:17px; margin:0 0 4px; padding-left:10px; border-left:4px solid var(--accent); }
  h2 .count { font-size:12px; color:var(--muted); font-weight:400; margin-left:8px; }
  .note { color:var(--muted); font-size:13px; margin:4px 0 12px 14px; }
  table { width:100%; border-collapse:collapse; background:#fff; border:1px solid var(--line); border-radius:8px; overflow:hidden; }
  th { text-align:left; font-size:12.5px; color:var(--muted); font-weight:600; background:var(--card); padding:8px 12px; border-bottom:1px solid var(--line); }
  td { padding:9px 12px; border-bottom:1px solid #eef6f0; vertical-align:top; font-size:13.5px; }
  tr:last-child td { border-bottom:none; }
  tr:hover td { background:#f3fbf5; }
  .c-name { width:30%; }
  .c-name a { color:var(--ink); font-weight:600; text-decoration:none; border-bottom:1px dotted var(--line); }
  .c-name a:hover { color:var(--accent); border-color:var(--accent); }
  .sub { display:block; color:var(--muted); font-size:11.5px; margin-top:2px; word-break:break-all; }
  .c-heat { width:12%; white-space:nowrap; color:var(--muted); font-size:12.5px; }
  .badge { display:inline-block; background:var(--accent); color:#fff; font-size:10px; padding:1px 5px; border-radius:4px; margin-left:6px; vertical-align:middle; }
  tr.is-new td { background:#fffdf8; }
  footer { margin-top:48px; padding-top:14px; border-top:1px solid var(--line); color:var(--muted); font-size:12.5px; }
  .src { display:inline-block; margin-right:10px; }
  .ok { color:#2f7d4f; } .bad { color:var(--accent); }
  @media (max-width:720px){ .c-desc { font-size:12.5px; } .c-heat{ display:none; } }
</style>
</head>
<body>
<div class="page">

<header class="top">
  <h1>Skill / 插件雷达</h1>
  <div class="meta">生成于 ${esc(generatedAt)} · 每周自动更新 · 数据源：skills.sh / npm / MCP registry / GitHub</div>
  <div class="stats">
    <span class="stat">${firstRun ? '首次收录' : '本周新增'} <b>${newItems.length}</b></span>
    <span class="stat">收录条目 <b>${totalItems}</b></span>
    ${sections
      .filter((s) => s.items.length)
      .map((s) => `<span class="stat">${esc(s.title.split('（')[0])} <b>${s.items.length}</b></span>`)
      .join('')}
  </div>
</header>

<div class="toolbar">
  <input type="search" id="q" placeholder="搜名字 / 说明 / 仓库…（例如 pdf、browser、dsh）" autocomplete="off"/>
  <label><input type="checkbox" id="onlyNew"/> 只看本周新增</label>
</div>

${picks ? `<div class="picks"><h2>本周值得看</h2>${picks}</div>` : ''}

${newItems.length ? `<section id="new">
  <h2>${firstRun ? '首次扫描收录' : '本周新增'}<span class="count">${newItems.length}</span></h2>
  <p class="note">${
    firstRun
      ? '第一次扫描，全部条目都算「新」；下周起这里只列真正新出现的条目。'
      : '本次与上次扫描之间新出现的条目，跨板块汇总。'
  }</p>
  <table><thead><tr><th>名称</th><th>说明</th><th>热度</th></tr></thead><tbody>
  ${newItems.slice(0, 25).map(row).join('')}
  </tbody></table>
</section>` : ''}

${sections.map(sectionHtml).join('\n')}

<footer>
  ${sources
    .map(
      (s) =>
        `<span class="src"><span class="${s.ok ? 'ok' : 'bad'}">${s.ok ? '✓' : '✗'}</span> ${esc(s.key)} ${s.count}</span>`,
    )
    .join('')}
  <br/>原始数据 <code>docs-for-ai/skill-radar/state/last-scan.json</code> · 生成脚本 <code>docs-for-ai/skill-radar/scripts/scan.mjs</code>
</footer>
</div>

<script>
const q = document.getElementById('q');
const onlyNew = document.getElementById('onlyNew');
function apply() {
  const term = q.value.trim().toLowerCase();
  const wantNew = onlyNew.checked;
  document.querySelectorAll('tbody tr').forEach(tr => {
    const hit = (!term || tr.dataset.text.includes(term)) && (!wantNew || tr.dataset.new === '1');
    tr.style.display = hit ? '' : 'none';
  });
  document.querySelectorAll('section').forEach(sec => {
    const rows = [...sec.querySelectorAll('tbody tr')];
    if (!rows.length) return;
    sec.style.display = rows.some(r => r.style.display !== 'none') ? '' : 'none';
  });
}
q.addEventListener('input', apply);
onlyNew.addEventListener('change', apply);
</script>
</body>
</html>`;
}

// ---------- main ----------

function readPicks() {
  const f = path.join(STATE_DIR, 'picks.md');
  if (!fs.existsSync(f)) return '';
  const raw = fs.readFileSync(f, 'utf8').trim();
  if (!raw) return '';
  // md 用原文；html 用极简的 markdown→html（只处理列表和加粗）
  return raw;
}

function picksToHtml(picks) {
  if (!picks) return '';
  const lines = picks.split(/\r?\n/).filter((l) => l.trim());
  const out = [];
  let inList = false;
  for (const l of lines) {
    const bullet = l.match(/^\s*[-*]\s+(.*)$/);
    const htmlize = (s) =>
      esc(s)
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
    if (bullet) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${htmlize(bullet[1])}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${htmlize(l)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('\n');
}

async function fetchAll() {
  const sources = [];
  const sections = [];

  const runners = [
    ['official', scanOfficial],
    ['skillsSh', scanSkillsSh],
    ['awesome', scanAwesome],
    ['ghNew', scanGhNew],
    ['dsh', scanNpm],
    ['mcp', scanMcp],
  ];

  const results = await Promise.all(
    runners.map(async ([key, fn]) => {
      try {
        const items = await fn();
        sources.push({ key, ok: true, count: items.length });
        return { key, items };
      } catch (e) {
        console.warn(`! ${key} 失败: ${e.message}`);
        sources.push({ key, ok: false, count: 0, error: e.message });
        return { key, items: [] };
      }
    }),
  );

  for (const { key, items } of results) {
    const meta = SECTIONS.find((s) => s.key === key);
    sections.push({ ...meta, items });
  }
  sources.sort((a, b) => SECTIONS.findIndex((s) => s.key === a.key) - SECTIONS.findIndex((s) => s.key === b.key));

  // 用官方 / awesome 的说明补 skills.sh 的空描述
  const descIndex = new Map();
  for (const s of sections) {
    for (const it of s.items) {
      if (!it.desc) continue;
      const k = (it.sub || '').toLowerCase() + '::' + it.name.toLowerCase();
      if (!descIndex.has(k)) descIndex.set(k, it.desc);
      if (it.sub && !descIndex.has(it.sub.toLowerCase())) descIndex.set(it.sub.toLowerCase(), it.desc);
    }
  }
  for (const s of sections) {
    for (const it of s.items) {
      if (it.desc) continue;
      const byName = descIndex.get((it.sub || '').toLowerCase() + '::' + it.name.toLowerCase());
      const byRepo = descIndex.get((it.sub || '').toLowerCase());
      it.desc = byName || byRepo || `出自 ${it.sub} 的 skill（skills.sh 有收录，说明待补）`;
    }
  }

  // 排序 + 新增判定
  const seenPath = path.join(STATE_DIR, 'seen.json');
  const seen = loadJson(seenPath, {});
  let fresh = 0;
  for (const s of sections) {
    s.items.sort((a, b) => b.heatValue - a.heatValue);
    for (const it of s.items) it.sectionTitle = s.title;
    fresh += markNew(s.items, seen);
  }
  pruneSeen(seen);

  const payload = {
    generatedAt: NOW.toISOString(),
    date: TODAY,
    fresh,
    sources,
    sections,
  };

  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(seenPath, JSON.stringify(seen, null, 2));
  fs.writeFileSync(path.join(STATE_DIR, 'last-scan.json'), JSON.stringify(payload));
  return { payload, fresh };
}

function writeReports(payload) {
  const picks = readPicks();
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  const md = renderMd(payload, picks);
  const html = renderHtml(payload, picksToHtml(picks));
  fs.writeFileSync(path.join(OUT_DIR, 'skill-radar.md'), md);
  fs.writeFileSync(path.join(OUT_DIR, 'skill-radar.html'), html);
  fs.writeFileSync(path.join(ARCHIVE_DIR, `${payload.date}.md`), md);
  return { md, html };
}

async function main() {
  const renderOnly = process.argv.includes('--render');
  let payload;

  if (renderOnly) {
    payload = loadJson(path.join(STATE_DIR, 'last-scan.json'), null);
    if (!payload) {
      console.error('没有 last-scan.json，先跑一次完整抓取');
      process.exit(1);
    }
  } else {
    const r = await fetchAll();
    payload = r.payload;
  }

  const { md } = writeReports(payload);

  const newCount = payload.sections.flatMap((s) => s.items).filter((i) => i.isNew).length;
  console.log(`✅ 生成完成 — ${payload.sections.reduce((n, s) => n + s.items.length, 0)} 条，新增 ${newCount}`);
  for (const s of payload.sections) console.log(`   ${s.items.length.toString().padStart(3)}  ${s.key}  ${s.title}`);
  for (const s of payload.sources.filter((x) => !x.ok)) console.log(`   ⚠️  ${s.key} 失败: ${s.error}`);
  console.log(`📄 docs/ai-market/skill-radar.md (${md.length} chars)`);
}

main().catch((e) => {
  console.error('💥', e);
  process.exit(1);
});
