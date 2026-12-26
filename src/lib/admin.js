// The site studio. It edits the Markdown and JSON files in your GitHub
// repository from the browser. There is no server: your access token goes only
// to api.github.com. Edits collect as changes, and "Publish" makes one commit.
import YAML from 'yaml';
import { marked } from 'marked';
import { Engine } from '@/engine/index.js';
import { SHAPES } from '@/engine/shapes.js';

const snap = JSON.parse(document.getElementById('snap').textContent);
const $ = (s, e = document) => e.querySelector(s), SITE = 'src/data/site.json';
const S = { text: { ...snap.text }, media: [...snap.media], changes: {}, gh: null, head: null, view: 'overview', arg: null };

// ------------------------------------------------------------ small helpers
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false)); return e;
}
const btn = (label, onclick, cls = '', o = {}) => h('button', { type: 'button', className: 'b ' + cls, onclick, ...o }, label);
let tt; const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => (t.className = ''), bad ? 8000 : 3500); };
const store = (k, v, where = localStorage) => { try { v == null ? where.removeItem(k) : where.setItem(k, v); } catch {} }, load = (k, w = localStorage) => { try { return w.getItem(k); } catch { return null; } };
const size = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 70) || 'untitled';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function dialog(kids, wide) { const d = $('#dlg'); d.className = wide ? 'wide' : ''; d.replaceChildren(...[kids].flat()); if (!d.open) d.showModal(); return d; }
const closeDialog = () => $('#dlg').close();
function ask(title, text, yes, run, bad = true) { dialog([h('h2', {}, title), h('p', {}, text), h('div', { className: 'row' }, btn(yes, () => { closeDialog(); run(); }, bad ? 'bad' : 'main'), btn('Cancel', closeDialog))]); }

// ------------------------------------------------------------------- files
const read = (p) => (p in S.changes ? S.changes[p].text ?? null : S.text[p] ?? null);
const paths = (dir) => [...new Set([...Object.keys(S.text), ...Object.keys(S.changes)])].filter((p) => p.startsWith(dir) && /\.(mdx?|json)$/.test(p) && read(p) != null).sort();
function write(p, text) { if (S.text[p] === text) delete S.changes[p]; else S.changes[p] = { text }; changed(); }
function remove(p) { if (p in S.text || S.media.some((m) => m.path === p && !m.fresh)) S.changes[p] = { gone: true }; else delete S.changes[p]; S.media = S.media.filter((m) => m.path !== p || !m.fresh); changed(); }
function changed() {
  const t = {}; for (const [p, c] of Object.entries(S.changes)) if (c.text != null || c.gone) t[p] = c; // uploads are too big to keep here
  store('studio-changes', Object.keys(t).length ? JSON.stringify(t) : null); side();
}
function parse(text) { const m = (text || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/); if (!m) return { data: {}, body: text || '' }; try { return { data: YAML.parse(m[1]) || {}, body: m[2] }; } catch (e) { return { data: {}, body: m[2], error: e.message }; } }
function build(data, body) { const d = {}; for (const [k, v] of Object.entries(data)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length) && v !== false) d[k] = v; return `---\n${YAML.stringify(d, { lineWidth: 0 })}---\n${body.replace(/^\n*/, '\n').trimEnd()}\n`; }

// ------------------------------------------------------------------ GitHub
const b64 = (s) => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o); };
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
async function api(path, o = {}) {
  const r = await fetch(`https://api.github.com/repos/${S.gh.repo}${path}`, { ...o, body: o.body && JSON.stringify(o.body), headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${S.gh.token}`, 'X-GitHub-Api-Version': '2022-11-28' }, cache: 'no-store' });
  if (!r.ok) { const j = await r.json().catch(() => ({})); const why = { 401: 'GitHub did not accept the token. It may have expired.', 403: 'The token is not allowed to do this. It needs read and write access to Contents.', 404: 'GitHub cannot find this. Check the repository name, and that the token covers it.' }[r.status]; const e = new Error(why || j.message || `GitHub answered with error ${r.status}.`); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
async function pull() {
  const ref = await api(`/git/ref/heads/${encodeURIComponent(S.gh.branch)}`), commit = await api(`/git/commits/${ref.object.sha}`), tree = await api(`/git/trees/${commit.tree.sha}?recursive=1`);
  const want = tree.tree.filter((t) => t.type === 'blob' && (t.path === SITE || (t.path.startsWith('src/content/') && /\.mdx?$/.test(t.path))));
  if (!want.some((t) => t.path === SITE)) throw new Error('This branch does not have the new site yet. Upload the redesigned files first, then connect.');
  const text = {}; for (let i = 0; i < want.length; i += 6) await Promise.all(want.slice(i, i + 6).map(async (t) => { text[t.path] = unb64((await api(`/git/blobs/${t.sha}`)).content); }));
  S.head = ref.object.sha; S.tree = commit.tree.sha; S.text = text;
  S.media = [...tree.tree.filter((t) => t.path.startsWith('public/') && /\.(png|jpe?g|webp|gif|svg|mp4|webm|pdf)$/i.test(t.path)).map((t) => ({ path: t.path, size: t.size })), ...S.media.filter((m) => m.fresh)];
}
async function signIn(repo, branch, token, keep) {
  const old = S.gh; S.gh = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''), branch: branch.trim() || 'main', token: token.trim() };
  try { const r = await api(''); if (r.permissions && !r.permissions.push) throw new Error('This token can read the repository but not change it.'); await pull(); }
  catch (e) { S.gh = old; throw e; }
  store('studio-gh', JSON.stringify(S.gh), keep ? localStorage : sessionStorage);
}
function signOut() { S.gh = null; store('studio-gh', null); store('studio-gh', null, sessionStorage); S.text = { ...snap.text }; S.media = [...snap.media]; go('overview'); toast('Disconnected. The token was removed from this browser.'); }
async function publish(message) {
  const ref = await api(`/git/ref/heads/${encodeURIComponent(S.gh.branch)}`); let base = S.tree, head = S.head;
  if (ref.object.sha !== head) { // Someone, or another device, published in the meantime
    const before = S.text, media = S.media; await pull(); const clash = Object.keys(S.changes).filter((p) => before[p] !== S.text[p]);
    if (clash.length) { const e = new Error(`These files also changed on GitHub: ${clash.map((p) => p.split('/').pop()).join(', ')}. Your edits are still here. Review them, then publish again to replace the GitHub version.`); throw e; }
    base = S.tree; head = S.head;
  }
  const tree = []; for (const [p, c] of Object.entries(S.changes)) { if (c.gone) { tree.push({ path: p, mode: '100644', type: 'blob', sha: null }); continue; } const blob = await api('/git/blobs', { method: 'POST', body: { content: c.b64 ?? b64(c.text), encoding: 'base64' } }); tree.push({ path: p, mode: '100644', type: 'blob', sha: blob.sha }); }
  const t = await api('/git/trees', { method: 'POST', body: { base_tree: base, tree } }), c = await api('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [head] } });
  await api(`/git/refs/heads/${encodeURIComponent(S.gh.branch)}`, { method: 'PATCH', body: { sha: c.sha, force: false } });
  for (const [p, x] of Object.entries(S.changes)) { if (x.gone) { delete S.text[p]; S.media = S.media.filter((m) => m.path !== p); } else if (x.text != null) S.text[p] = x.text; }
  S.media.forEach((m) => delete m.fresh); S.head = c.sha; S.tree = t.sha; S.changes = {}; changed();
}

// ------------------------------------------------------------ content types
const F = {
  title: { k: 'title', label: 'Title', need: true }, tags: { k: 'tags', label: 'Tags', type: 'tags', hint: 'Separate with commas' }, draft: { k: 'draft', label: 'Draft (hidden from the site)', type: 'check' },
  cover: { k: 'coverImage', label: 'Cover image', type: 'image' }, alt: { k: 'coverAlt', label: 'What the cover image shows', hint: 'Read aloud by screen readers' }, location: { k: 'location', label: 'Place' }, lat: { k: 'lat', label: 'Latitude', type: 'num' }, lon: { k: 'lon', label: 'Longitude', type: 'num' }
};
const TYPES = {
  projects: { one: 'project', name: 'Projects', dir: 'src/content/projects/', url: '/projects/', title: (d) => d.title, sub: (d) => d.period, sort: (a, b) => (a.data.order ?? 99) - (b.data.order ?? 99), reorder: true, shape: true, fields: [F.title, { k: 'short', label: 'Short name', hint: 'Used in lists and the quick index' }, { k: 'lead', label: 'One-sentence summary', type: 'area' }, { k: 'period', label: 'When', hint: 'For example: Jun 2022 – Mar 2023' }, { k: 'facts', label: 'Key figures', type: 'pairs', hint: 'Up to three work best' }, { k: 'description', label: 'Full description', type: 'area' }, { k: 'description2', label: 'Key outcomes', type: 'lines' }, F.tags, F.cover, { k: 'featured', label: 'Show on the home page', type: 'check' }, { k: 'homeTitle', label: 'Home page title', hint: 'Leave the home page fields empty to use the details above' }, { k: 'homeText', label: 'Home page description', type: 'area' }, { k: 'homeLink', label: 'Home page link text' }, { k: 'homeImage', label: 'Home page image', type: 'image' }, { k: 'homeAlt', label: 'What the home page image shows' }, { k: 'homeCaption', label: 'Home page image caption' }, F.draft], fresh: () => ({ title: 'New project', shape: 'vortex', order: paths('src/content/projects/').length + 1, draft: true }) },
  experience: { one: 'role', name: 'Experience', dir: 'src/content/experience/', url: '/experience/', title: (d) => d.title, sub: (d) => d.company, sort: (a, b) => String(b.data.start).localeCompare(String(a.data.start)), fields: [F.title, { k: 'company', label: 'Organization', need: true }, { k: 'start', label: 'Start', hint: 'Year and month, like 2024-08' }, { k: 'end', label: 'End', hint: '2026-08, or Present' }, F.location, F.lat, F.lon, { k: 'summary', label: 'Summary', type: 'area' }, F.tags, F.draft], fresh: () => ({ title: 'New role', company: 'Organization', start: today().slice(0, 7), end: 'Present', draft: true }) },
  education: { one: 'degree', name: 'Education', dir: 'src/content/education/', title: (d) => d.degree, sub: (d) => d.school, sort: () => 0, fields: [{ k: 'degree', label: 'Degree', need: true }, { k: 'school', label: 'School', need: true }, { k: 'start', label: 'Start', need: true, hint: 'For example: Aug 2024' }, { k: 'end', label: 'End' }, F.location, F.lat, F.lon, { k: 'courses', label: 'Courses', type: 'tags', hint: 'Separate with commas' }, F.draft], fresh: () => ({ degree: 'New degree', school: 'School', start: 'Aug 2026', draft: true }) },
  news: { one: 'news item', name: 'News', dir: 'src/content/news/', url: '/news/', title: (d) => d.title, sub: (d) => `${d.date || ''} ${d.location || ''}`, sort: (a, b) => String(b.data.date).localeCompare(String(a.data.date)), fields: [F.title, { k: 'date', label: 'Date', type: 'date', need: true }, F.location, F.lat, F.lon, { k: 'description', label: 'Summary', type: 'area' }, F.cover, F.alt, F.tags, F.draft], fresh: () => ({ title: 'New update', date: today(), draft: true }) },
  blog: { one: 'post', name: 'Blog', dir: 'src/content/blog/', url: '/blog/', title: (d) => d.title, sub: (d) => d.date, sort: (a, b) => String(b.data.date).localeCompare(String(a.data.date)), fields: [F.title, { k: 'date', label: 'Date', type: 'date', need: true }, { k: 'description', label: 'Summary', type: 'area' }, F.cover, F.alt, F.tags, F.draft], fresh: () => ({ title: 'New post', date: today(), draft: true }) }
};
const entries = (t) => paths(TYPES[t].dir).map((p) => ({ p, ...parse(read(p)) })).sort(TYPES[t].sort);

// Things worth fixing, found by reading the files
function checks() {
  const out = [], have = new Set(S.media.filter((m) => !S.changes[m.path]?.gone).map((m) => '/' + m.path.slice(7)));
  for (const t in TYPES) for (const e of entries(t)) {
    const n = TYPES[t].title(e.data) || e.p.split('/').pop(), add = (m, bad) => out.push({ t, p: e.p, m: `${n}: ${m}`, bad });
    if (e.error) add('the settings at the top of the file cannot be read', true);
    for (const f of TYPES[t].fields) if (f.need && !e.data[f.k]) add(`${f.label.toLowerCase()} is missing`, true);
    if (t === 'news' && e.data.date && isNaN(new Date(e.data.date))) add('the date is not a real date', true);
    const used = [...e.body.replace(/<!--[\s\S]*?-->/g, '').matchAll(/(?:src="|\]\()(\/[^")\s]+)/g)].map((m) => m[1]); if (e.data.coverImage) used.push(e.data.coverImage);
    for (const u of new Set(used)) if (/\.(png|jpe?g|webp|gif|svg|mp4)$/i.test(u) && !have.has(u)) add(`file not found: ${u.split('/').pop()}`, true);
    if (e.p.endsWith('.mdx')) { const b = e.body.replace(/```[\s\S]*?```|`[^`]*`/g, ''); if (/<(?=[\s\d=])/.test(b) || /[{}]/.test(b)) add('uses < or { in the text, which can stop the site from building. Write “less than”, or put it in `code`', true); }
    if ((t === 'projects' || t === 'blog') && e.body.trim().length < 40) add('has no write-up yet');
    if (t === 'news' && e.data.date && new Date(e.data.date) < new Date() && /\bI will\b/.test(`${e.data.description} ${e.body}`)) add('is in the past but still says “I will”');
    if (e.data.location && e.data.lat == null && t !== 'projects') add('has no coordinates, so it is not on the globe');
    if (t === 'education' && e.data.end === 'Present' && new Date() - new Date(e.data.start) > 2.3 * 31.6e9) add('still says “Present” after more than two years');
  }
  for (const m of S.media) if (m.size > 3e6 && !S.changes[m.path]?.gone) out.push({ t: 'media', m: `${m.path.split('/').pop()} is ${size(m.size)}, which loads slowly` });
  return out.sort((a, b) => !!b.bad - !!a.bad);
}

// -------------------------------------------------------------- navigation
let engine = null;
function go(view, arg = null) { engine?.destroy(); engine = null; S.view = view; S.arg = arg; const v = $('#view'); v.replaceChildren(...[VIEWS[view](arg)].flat()); side(); v.focus({ preventScroll: true }); scrollTo(0, 0); }
function side() {
  const n = Object.keys(S.changes).length, item = (id, label, c) => h('button', { type: 'button', 'aria-current': S.view === id || (S.view === 'edit' && S.arg?.t === id) ? 'page' : null, onclick: () => go(id) }, label, c != null && h('span', {}, String(c)));
  $('#side').replaceChildren(h('b', {}, 'Site studio'), item('overview', 'Overview'), ...Object.entries(TYPES).map(([k, t]) => item(k, t.name, paths(t.dir).length)), item('media', 'Media'), item('settings', 'Site details'), item('look', 'Look and motion'), item('history', 'History'), item('backup', 'Backup'),
    h('div', { className: 'end' }, h('button', { type: 'button', className: 'go', disabled: !n, onclick: review }, n ? `Review and publish (${n})` : 'No changes to publish'), h('p', {}, S.gh ? `Connected to ${S.gh.repo}` : 'Trying it out. Nothing is saved to the site.'), h('a', { href: '../' }, 'View site')));
}
const head = (title, text, ...acts) => h('div', { className: 'head' }, h('div', {}, h('h1', {}, title), text && h('p', {}, text)), h('div', { className: 'row' }, acts));
const tryBar = () => !S.gh && h('div', { className: 'try' }, h('span', {}, 'You can try everything here. To publish changes, connect your GitHub repository.'), btn('Connect GitHub', connect, 'main'));

function connect() {
  const repo = h('input', { id: 'repo', value: snap.repo }), branch = h('input', { id: 'branch', value: 'main' }), token = h('input', { id: 'token', type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' }), keep = h('input', { type: 'checkbox', id: 'keep' }), err = h('p', { style: 'color:#b3230a', role: 'alert' });
  dialog(h('form', { className: 'form', onsubmit: async (e) => { e.preventDefault(); const b = $('button[type=submit]', e.target); b.disabled = true; b.textContent = 'Connecting…'; err.textContent = ''; try { await signIn(repo.value, branch.value, token.value, keep.checked); closeDialog(); go('overview'); toast('Connected. You are now editing the live repository.'); } catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = 'Connect'; } } },
    h('h2', {}, 'Connect GitHub'), h('div', {}, h('p', {}, 'Create a fine-grained access token that works on this one repository:'), h('ol', {}, h('li', {}, 'Open ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'GitHub’s new token page'), '.'), h('li', {}, 'Under Repository access, choose “Only select repositories” and pick this one.'), h('li', {}, 'Under Permissions, set Contents to “Read and write”.')), h('p', { className: 'note' }, 'The token is sent only to GitHub. It is forgotten when you close this tab, unless you tick the box below.')),
    h('div', { className: 'two' }, h('label', { className: 'f' }, 'Repository', repo), h('label', { className: 'f' }, 'Branch', branch)), h('label', { className: 'f' }, 'Access token', token), h('label', { className: 'c' }, keep, 'Remember on this device'), err, h('div', { className: 'row', style: 'margin:0' }, h('button', { type: 'submit', className: 'b main' }, 'Connect'), btn('Cancel', closeDialog))));
}
function diff(a = '', b = '') {
  const A = (a || '').split('\n'), B = (b || '').split('\n'); let s = 0, e = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  return h('div', { className: 'diff' }, s > 0 && `${A[s - 1]}\n`, A.slice(s, A.length - e).map((l) => h('del', {}, '- ' + l)), B.slice(s, B.length - e).map((l) => h('ins', {}, '+ ' + l)));
}
function review() {
  const list = Object.entries(S.changes), bad = checks().filter((c) => c.bad), msg = h('input', { id: 'msg', value: list.length === 1 ? `${list[0][1].gone ? 'Delete' : 'Update'} ${list[0][0].split('/').pop()}` : `Update ${list.length} files` });
  dialog([h('h2', {}, 'Review changes'), bad.length > 0 && h('div', { style: 'background:#fff1ed;padding:12px 16px;margin-bottom:14px' }, h('h3', {}, 'Fix these first'), h('ul', {}, bad.map((c) => h('li', {}, c.m)))),
    ...list.map(([p, c]) => h('details', { style: 'border-top:1px solid var(--line);padding:10px 0' }, h('summary', {}, h('strong', {}, p.split('/').pop()), c.gone ? ' deleted' : c.b64 ? ' uploaded' : S.text[p] == null ? ' new' : ' edited', ' ', btn('Discard', (e) => { e.preventDefault(); delete S.changes[p]; S.media = S.media.filter((m) => m.path !== p || !m.fresh); changed(); go(S.view === 'edit' ? S.arg.t : S.view); Object.keys(S.changes).length ? review() : closeDialog(); }, 's')), !c.b64 && diff(S.text[p], c.text))),
    h('label', { className: 'f', style: 'margin-top:14px' }, 'Describe the change', msg), h('div', { className: 'row' }, S.gh ? btn('Publish', async (e) => { e.target.disabled = true; e.target.textContent = 'Publishing…'; try { await publish(msg.value || 'Update site'); closeDialog(); go(S.view === 'edit' ? S.arg.t : S.view); toast('Published. Netlify usually needs a minute or two to rebuild the site.'); } catch (x) { closeDialog(); toast(x.message, true); } }, 'main') : btn('Connect GitHub to publish', connect, 'main'), btn('Keep editing', closeDialog))], true);
}

// ------------------------------------------------------------------- views
const VIEWS = {
  overview() {
    const c = checks();
    const recent = h('ul', { className: 'checks' }); if (S.gh) api(`/commits?sha=${encodeURIComponent(S.gh.branch)}&per_page=5`).then((l) => recent.replaceChildren(...l.map(commitRow))).catch((e) => recent.replaceChildren(h('li', {}, e.message)));
    return [head('Overview', 'Edit your site here. Changes go live only when you publish them.'), tryBar(),
      h('div', { className: 'nums' }, Object.entries(TYPES).map(([k, t]) => h('button', { type: 'button', onclick: () => go(k) }, h('b', {}, String(entries(k).length)), t.name))),
      h('div', { className: 'row', style: 'margin-top:16px' }, ['projects', 'news', 'blog', 'experience'].map((k) => btn(`Add a ${TYPES[k].one}`, () => create(k)))),
      h('h2', {}, c.length ? `Worth fixing (${c.length})` : 'Worth fixing'), h('ul', { className: 'checks' }, c.length ? c.map((q) => h('li', {}, h('span', {}, q.m), btn('Open', () => (q.p ? go('edit', { t: q.t, p: q.p }) : go('media')), 's'))) : h('li', {}, 'Nothing to fix.')),
      S.gh && [h('h2', {}, 'Recently published'), recent, btn('Disconnect GitHub', signOut, 's', { style: 'margin-top:20px' })]].filter(Boolean).flat();
  },
  ...Object.fromEntries(Object.keys(TYPES).map((t) => [t, () => listView(t)])),
  edit: editor, media: mediaView, settings, look, history, backup
};
const commitRow = (c) => h('li', {}, h('span', {}, h('strong', {}, c.commit.message.split('\n')[0]), h('br'), h('small', {}, new Date(c.commit.author.date).toLocaleString())), btn('Undo this change', () => revert(c.sha), 's'));

function create(t) {
  const T = TYPES[t], name = h('input', { id: 'newname', required: true });
  dialog(h('form', { className: 'form', onsubmit: (e) => { e.preventDefault(); const d = T.fresh(); d[t === 'education' ? 'degree' : 'title'] = name.value.trim(); let p = T.dir + slugify(name.value) + '.md', i = 2; while (read(p) != null) p = `${T.dir}${slugify(name.value)}-${i++}.md`; write(p, build(d, '')); closeDialog(); go('edit', { t, p }); } }, h('h2', {}, `Add a ${T.one}`), h('label', { className: 'f' }, t === 'education' ? 'Degree' : 'Title', name, h('small', {}, 'It starts as a draft, so it stays hidden until you are ready.')), h('div', { className: 'row', style: 'margin:0' }, h('button', { type: 'submit', className: 'b main' }, 'Add'), btn('Cancel', closeDialog)))); name.focus();
}
function setData(p, f) { const e = parse(read(p)); if (e.error) return toast('This file’s settings cannot be read. Open it to fix them.', true); f(e.data); write(p, build(e.data, e.body)); }
function listView(t) {
  const T = TYPES[t], ul = h('ul', { className: 'list' }), q = h('input', { type: 'search', id: 'find', placeholder: `Search ${T.name.toLowerCase()}`, 'aria-label': `Search ${T.name.toLowerCase()}`, style: 'max-width:280px' }); let from = null;
  const move = (a, b) => { const l = entries(t).map((e) => e.p); if (b < 0 || b >= l.length) return; l.splice(b, 0, ...l.splice(a, 1)); l.forEach((p, i) => { if (parse(read(p)).data.order !== i + 1) setData(p, (d) => (d.order = i + 1)); }); draw(); };
  const draw = () => {
    const all = entries(t); ul.replaceChildren(...all.map((e, i) => {
      if (q.value && !JSON.stringify(e).toLowerCase().includes(q.value.toLowerCase())) return null;
      return h('li', { draggable: !!T.reorder, ondragstart: () => (from = i), ondragover: (v) => { if (T.reorder && from != null) { v.preventDefault(); v.currentTarget.className = 'over'; } }, ondragleave: (v) => (v.currentTarget.className = ''), ondrop: () => { if (from != null) move(from, i); from = null; } },
        T.reorder ? h('button', { type: 'button', className: 'drag', 'aria-label': `Move ${T.title(e.data)}. Use the up and down arrow keys.`, title: 'Drag, or use the arrow keys', onkeydown: (v) => { const s = { ArrowUp: -1, ArrowDown: 1 }[v.key]; if (s) { v.preventDefault(); move(i, i + s); ul.children[Math.min(all.length - 1, Math.max(0, i + s))]?.querySelector('.drag').focus(); } } }, '⠿') : h('span'),
        h('div', {}, h('button', { type: 'button', className: 't', onclick: () => go('edit', { t, p: e.p }) }, T.title(e.data) || e.p), h('small', {}, T.sub(e.data))),
        h('div', { className: 'row' }, S.changes[e.p] && h('span', { className: 'flag ch' }, 'Not published'), e.data.draft && h('span', { className: 'flag' }, 'Draft'), t === 'projects' && btn(e.data.featured ? 'On home page' : 'Not on home page', () => { setData(e.p, (d) => (d.featured = !d.featured)); draw(); }, 's', { ariaPressed: !!e.data.featured }), btn(e.data.draft ? 'Show on site' : 'Hide', () => { setData(e.p, (d) => (d.draft = !d.draft)); draw(); }, 's'),
          btn('Copy', () => { const p = e.p.replace(/(\.mdx?)$/, '-copy$1'); write(p, build({ ...e.data, [t === 'education' ? 'degree' : 'title']: T.title(e.data) + ' (copy)', draft: true }, e.body)); draw(); }, 's'), btn('Delete', () => ask(`Delete this ${T.one}?`, `“${T.title(e.data)}” will be removed when you publish. You can bring it back later from History.`, 'Delete', () => { remove(e.p); draw(); }), 's bad')));
    }).filter(Boolean)); if (!ul.children.length) ul.append(h('li', {}, h('span'), h('span', {}, q.value ? 'Nothing matches your search.' : `Nothing here yet. Add your first ${T.one}.`)));
  };
  q.addEventListener('input', draw); draw();
  return [head(T.name, T.reorder ? 'Drag to change the order on the site.' : null, q, btn(`Add a ${T.one}`, () => create(t), 'main')), tryBar(), ul].filter(Boolean);
}

// Repeating rows: key figures, outcomes and similar
function repeat(items, make, blank, onchange) {
  const box = h('div', { className: 'rep' }), draw = () => box.replaceChildren(...items.map((it, i) => h('div', {}, make(it, i), btn('Remove', () => { items.splice(i, 1); onchange(items); draw(); }, 's'))), h('span', {}, btn('Add a row', () => { items.push(blank()); onchange(items); draw(); }, 's'))); draw(); return box;
}
function field(f, d, save) {
  const v = d[f.k], set = (x) => { d[f.k] = x; save(); }, id = 'f-' + f.k, wrap = (el) => h('label', { className: 'f' }, f.label, el, f.hint && h('small', {}, f.hint)), group = (el) => h('div', { className: 'form', style: 'gap:6px' }, h('strong', {}, f.label), el, f.hint && h('small', { className: 'note' }, f.hint));
  if (f.type === 'check') return h('label', { className: 'c' }, h('input', { type: 'checkbox', id, checked: !!v, onchange: (e) => set(e.target.checked) }), f.label);
  if (f.type === 'area') return wrap(h('textarea', { id, rows: 3, value: v ?? '', oninput: (e) => set(e.target.value) }));
  if (f.type === 'tags') return wrap(h('input', { id, value: (v || []).map((t) => String(t).trim()).join(', '), oninput: (e) => set(e.target.value.split(',').map((t) => t.trim()).filter(Boolean)) }));
  if (f.type === 'num') return wrap(h('input', { id, type: 'number', step: 'any', value: v ?? '', oninput: (e) => set(e.target.value === '' ? null : +e.target.value) }));
  if (f.type === 'date') return wrap(h('input', { id, type: 'date', value: v ?? '', oninput: (e) => set(e.target.value) }));
  if (f.type === 'lines') { const a = [...(v || [])]; return group(repeat(a, (t, i) => h('textarea', { rows: 2, value: t, 'aria-label': `${f.label} ${i + 1}`, oninput: (e) => { a[i] = e.target.value; set(a.filter(Boolean)); } }), () => '', (x) => set(x.filter(Boolean)))); }
  if (f.type === 'pairs') { const a = structuredClone(v || []), ok = () => set(a.filter((x) => x.value && x.label)); return group(repeat(a, (t) => h('div', { className: 'pair' }, h('input', { value: t.value, placeholder: '8.2 kg/s', 'aria-label': 'Figure', oninput: (e) => { t.value = e.target.value; ok(); } }), h('input', { value: t.label, placeholder: 'design mass flow', 'aria-label': 'What it means', oninput: (e) => { t.label = e.target.value; ok(); } })), () => ({ value: '', label: '' }), ok)); }
  if (f.type === 'image') { const i = h('input', { id, value: v ?? '', oninput: (e) => set(e.target.value) }); return h('div', { className: 'form', style: 'gap:6px' }, wrap(i), h('span', {}, btn('Choose an image', () => choose((u) => { i.value = u; set(u); }), 's'))); }
  return wrap(h('input', { id, value: v ?? '', required: f.need, oninput: (e) => set(e.target.value) }));
}
const src = (u) => { const m = S.changes['public' + u]; return m?.b64 ? `data:${m.type};base64,${m.b64}` : new URL('..' + u, location.href.replace(/\/?(index\.html)?(#.*)?$/, '/')).href; };

function preview3d(box, shape, extra = {}) {
  engine?.destroy(); engine = null; const c = h('canvas'); box.replaceChildren(c);
  try { engine = new Engine(c, { fixed: true, shape, density: 0.6, hues: getSite().theme.hues, places: [{ lat: 27.7, lon: 85.3 }, { lat: 43.1, lon: -70.9 }], ...extra }); paint3d(getSite().theme); engine.start(); let d = null; box.onpointerdown = (e) => { d = [e.clientX, e.clientY]; engine.dragging = true; box.setPointerCapture(e.pointerId); }; box.onpointermove = (e) => { if (d && engine) { engine.turn(e.clientX - d[0], e.clientY - d[1]); d = [e.clientX, e.clientY]; } }; box.onpointerup = () => { d = null; if (engine) engine.dragging = false; }; } catch { box.replaceChildren(h('p', { style: 'color:#fff;padding:20px' }, 'The 3D preview is not available in this browser.')); }
}
function editor({ t, p }) {
  const T = TYPES[t], e = parse(read(p)); if (read(p) == null) return VIEWS[t]();
  if (e.error) { const raw = h('textarea', { rows: 26, value: read(p), id: 'raw' }); return [head('Fix this file', e.error, btn('Save', () => { write(p, raw.value); go('edit', { t, p }); }, 'main')), raw]; }
  const d = e.data, md = h('textarea', { id: 'md', value: e.body.trim(), spellcheck: true }), frame = h('iframe', { title: 'Preview', sandbox: '' }), state = h('p', {}); let timer;
  const show = () => { const html = marked.parse(`${d.description2?.length ? '**Key outcomes**\n\n' + d.description2.map((x) => '- ' + x).join('\n') + '\n\n' : ''}${md.value}`).replace(/src="(\/[^"]+)"/g, (_, u) => `src="${src(u)}"`); frame.srcdoc = `<style>body{font:16px/1.6 Arial,sans-serif;color:#16181c;margin:22px}img,video{max-width:100%;height:auto}h1,h2,h3{line-height:1.15;letter-spacing:-.02em}figcaption{color:#555b86;font-size:14px;margin-top:6px}figure{margin:24px 0}hr{display:none}a{color:#16181c}</style><h1>${(T.title(d) || '').replace(/</g, '&lt;')}</h1><p>${(d.lead || d.description || d.summary || '').replace(/</g, '&lt;')}</p>${html}`; };
  const save = () => { write(p, build(d, md.value)); state.textContent = 'Kept in this browser. Publish when you are ready.'; clearTimeout(timer); timer = setTimeout(show, 350); };
  const wrapSel = (a, b = '', ph = '') => { const s = md.selectionStart, x = md.selectionEnd, sel = md.value.slice(s, x) || ph; md.setRangeText(a + sel + b, s, x, 'end'); md.focus(); save(); };
  md.addEventListener('input', save); md.addEventListener('paste', async (v) => { const f = [...v.clipboardData.files].find((q) => q.type.startsWith('image/')); if (f) { v.preventDefault(); const u = await upload(f, `public/images/uploads/${t}/${p.split('/').pop().replace(/\.mdx?$/, '')}`); wrapSel(`\n![Describe this image](${u})\n`); } });
  md.addEventListener('keydown', (v) => { if ((v.metaKey || v.ctrlKey) && 'bi'.includes(v.key)) { v.preventDefault(); v.key === 'b' ? wrapSel('**', '**', 'bold') : wrapSel('*', '*', 'italic'); } });
  const box = h('div', { className: 'shape', style: `background:${getSite().theme.surface}` }), picks = h('div', { className: 'shapes' }), drawPicks = () => picks.replaceChildren(...Object.entries(SHAPES).map(([k, s]) => h('button', { type: 'button', 'aria-pressed': String((d.shape || 'vortex') === k), onclick: () => { d.shape = k; save(); drawPicks(); engine?.stop && (engine.stop.shape = k); } }, s.label)));
  if (T.shape) { drawPicks(); setTimeout(() => preview3d(box, d.shape || 'vortex')); } setTimeout(show);
  return [head(T.title(d) || 'Untitled', p.split('/').pop(), btn(`All ${T.name.toLowerCase()}`, () => go(t)), T.url && !d.draft && S.text[p] && h('a', { href: '..' + T.url + p.split('/').pop().replace(/\.mdx?$/, '') + '/', target: '_blank', rel: 'noopener' }, 'View on site'), btn('Discard my edits', () => { delete S.changes[p]; changed(); go(S.text[p] == null ? t : 'edit', { t, p }); }, '', { disabled: !S.changes[p] })), state,
    h('div', { className: 'cols' }, h('div', { className: 'form' }, T.fields.filter((f) => !['lat', 'lon'].includes(f.k)).map((f) => field(f, d, save)), T.fields.includes(F.lat) && h('div', { className: 'two' }, field(F.lat, d, save), field(F.lon, d, save)),
      h('div', {}, h('label', { className: 'f', htmlFor: 'md', style: 'margin-bottom:6px' }, 'Write-up'), h('div', { className: 'bar' }, btn('Heading', () => wrapSel('\n## ', '\n', 'Heading'), 's'), btn('Bold', () => wrapSel('**', '**', 'bold'), 's'), btn('Italic', () => wrapSel('*', '*', 'italic'), 's'), btn('List', () => wrapSel('\n- ', '', 'item'), 's'), btn('Link', () => wrapSel('[', '](https://)', 'link text'), 's'), btn('Image', () => choose((u) => wrapSel(`\n![Describe this image](${u})\n`)), 's'), btn('Figure with caption', () => choose((u) => wrapSel(`\n<figure>\n  <img src="${u}" alt="Describe this image" />\n  <figcaption>\n    Caption\n  </figcaption>\n</figure>\n`)), 's')), md)),
      h('div', { className: 'stick form' }, T.shape && h('div', {}, h('strong', {}, '3D object'), box, picks), h('div', {}, h('strong', {}, 'Preview'), frame)))];
}

// Images are resized in the browser before upload, so pages stay fast
async function upload(file, dir = 'public/images/uploads') {
  let blob = file, name = slugify(file.name.replace(/\.[^.]+$/, '')), ext = file.name.split('.').pop().toLowerCase();
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) { const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); const w = await new Promise((r) => c.toBlob(r, 'image/webp', 0.86)); if (w && w.type === 'image/webp' && (w.size < file.size || k < 1)) { blob = w; ext = 'webp'; } }
  if (blob.size > 40e6) throw new Error(`${file.name} is ${size(blob.size)}. Keep files under 40 MB.`);
  const data = await new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.onerror = j; f.readAsDataURL(blob); });
  let p = `${dir}/${name}.${ext}`, i = 2; while (S.media.some((m) => m.path === p)) p = `${dir}/${name}-${i++}.${ext}`;
  S.changes[p] = { b64: data, type: blob.type }; S.media.unshift({ path: p, size: blob.size, fresh: true }); changed(); return p.slice(6);
}
function mediaGrid(onpick) {
  const ul = h('ul', { className: 'media' }), q = h('input', { type: 'search', placeholder: 'Search files', 'aria-label': 'Search files', id: 'mq', style: 'margin-bottom:16px;max-width:320px' }), pick = h('input', { type: 'file', multiple: true, id: 'up', accept: 'image/*,video/mp4,video/webm,application/pdf', style: 'position:absolute;clip-path:inset(50%);width:1px;min-height:1px' });
  const all = () => Object.values(TYPES).flatMap((T) => paths(T.dir)).map(read).join('') + read(SITE);
  const draw = () => { const used = all(); ul.replaceChildren(...S.media.filter((m) => !S.changes[m.path]?.gone && m.path.toLowerCase().includes(q.value.toLowerCase()) && (!onpick || /\.(png|jpe?g|webp|gif|svg)$/i.test(m.path))).map((m) => { const u = m.path.slice(6), pic = /\.(png|jpe?g|webp|gif|svg)$/i.test(u), on = used.includes(u); return h('li', {}, h('button', { type: 'button', className: 'pic', 'aria-label': onpick ? `Use ${u}` : `Copy the address of ${u}`, onclick: () => (onpick ? onpick(u) : navigator.clipboard?.writeText(u).then(() => toast('Address copied.')).catch(() => toast(u))) }, pic ? h('img', { src: src(u), loading: 'lazy', alt: '' }) : u.split('.').pop().toUpperCase()), h('span', {}, u.split('/').slice(-2).join('/')), h('span', { className: 'note' }, `${size(m.size)}${on ? '' : ', not used'}`), !onpick && h('span', {}, btn('Delete', () => ask('Delete this file?', on ? 'A page still uses this file. It will show a missing image after you publish.' : 'It will be removed when you publish.', 'Delete', () => { remove(m.path); draw(); }), 's bad'))); })); if (!ul.children.length) ul.append(h('li', {}, 'No files match.')); };
  const take = async (files) => { for (const f of files) try { await upload(f); } catch (e) { toast(e.message || 'That file could not be read.', true); } draw(); };
  pick.onchange = () => take(pick.files); q.oninput = draw; draw();
  const drop = h('div', { className: 'drop', ondragover: (e) => { e.preventDefault(); drop.classList.add('on'); }, ondragleave: () => drop.classList.remove('on'), ondrop: (e) => { e.preventDefault(); drop.classList.remove('on'); take(e.dataTransfer.files); } }, 'Drop files here, or ', btn('choose files', () => pick.click(), 's'), pick, h('p', { className: 'note' }, 'Large photos are resized and compressed for you.'));
  return [drop, q, ul];
}
const choose = (cb) => dialog([h('h2', {}, 'Choose an image'), ...mediaGrid((u) => { closeDialog(); cb(u); }), h('div', { className: 'row' }, btn('Cancel', closeDialog))], true);
function mediaView() { return [head('Media', 'Click a file to copy its address.'), tryBar(), ...mediaGrid()].filter(Boolean); }

const getSite = () => JSON.parse(read(SITE)), putSite = (s) => write(SITE, JSON.stringify(s, null, 2) + '\n');
function settings() {
  const s = getSite(), save = () => putSite(s), set = (title, o, fs) => h('fieldset', {}, h('legend', {}, title), fs.map((f) => field(f, o, save)));
  const pdf = h('input', { type: 'file', accept: 'application/pdf', id: 'cv', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; const data = await new Promise((r) => { const q = new FileReader(); q.onload = () => r(q.result.split(',')[1]); q.readAsDataURL(f); }); S.changes['public' + s.resume] = { b64: data, type: f.type }; changed(); toast('The new resume is ready to publish.'); } });
  const projects = entries('projects').map((e) => [e.p.split('/').pop().replace(/\.mdx?$/, ''), e.data.short || e.data.title]), pickOne = (label, v, opts, on) => h('label', { className: 'f' }, label, h('select', { onchange: (e) => on(e.target.value) }, opts.map(([a, b]) => h('option', { value: a, selected: a === v }, b))));
  return [head('Site details', 'Your name, introduction, links and home page sections.'), tryBar(), h('div', { className: 'form', style: 'gap:34px;max-width:760px' },
    set('About you', s, [{ k: 'name', label: 'Name' }, { k: 'role', label: 'Role' }, { k: 'focus', label: 'Focus', hint: 'Shown after the role' }, { k: 'intro', label: 'Introduction', type: 'area' }, { k: 'seeking', label: 'What you are looking for', type: 'area', hint: 'Used on the one-page version' }, { k: 'contact', label: 'Contact section text', type: 'area' }, { k: 'description', label: 'Description for search engines', type: 'area' }, { k: 'location', label: 'Location' }]),
    h('fieldset', {}, h('legend', {}, 'Resume'), h('label', { className: 'f' }, 'Replace the PDF', pdf, h('small', {}, 'The link on the site stays the same.'))),
    set('Links', s, [{ k: 'email', label: 'Email' }, { k: 'linkedin', label: 'LinkedIn' }, { k: 'github', label: 'GitHub' }, { k: 'analytics', label: 'Google Analytics ID', hint: 'Leave empty to turn analytics off' }]),
    set('Credential', s.credential, [{ k: 'label', label: 'Text' }, { k: 'url', label: 'Link' }]),
    set('Research section', s.research, [{ k: 'title', label: 'Heading' }, { k: 'text', label: 'Text', type: 'area' }]),
    set('Show on the home page', s.sections, [['research', 'Research'], ['projects', 'Projects'], ['skills', 'Skills'], ['path', 'Experience and education'], ['contact', 'Contact']].map(([k, label]) => ({ k, label, type: 'check' }))),
    h('fieldset', {}, h('legend', {}, 'Experience and education on the home page'), repeat(s.background, (k) => h('div', { className: 'form', style: 'gap:8px;padding-bottom:14px' }, field({ k: 'title', label: 'Title' }, k, save), field({ k: 'place', label: 'Place and date' }, k, save), field({ k: 'text', label: 'Text', type: 'area' }, k, save)), () => ({ title: '', place: '', text: '' }), save)),
    h('fieldset', {}, h('legend', {}, 'Skills'), repeat(s.skills, (k) => h('div', { className: 'form', style: 'gap:8px;padding-bottom:14px' }, field({ k: 'title', label: 'Group' }, k, save), field({ k: 'text', label: 'Sentence', type: 'area' }, k, save), field({ k: 'items', label: 'Skills', type: 'tags', hint: 'For search and the one-page version. Separate with commas' }, k, save), h('div', { className: 'two' }, field({ k: 'example', label: 'Example link text' }, k, save), pickOne('Example project', k.project, projects, (v) => { k.project = v; save(); }))), () => ({ title: '', text: '', items: [], example: '', project: projects[0]?.[0] }), save)))].filter(Boolean);
}
const paint3d = (T) => { if (!engine) return; engine.hues = T.hues || {}; engine.colors({ cDeep: T.surface, cSurf: T.surface, cInk: T.ink, cBody: T.deep, cHot: T.accent, cPale: T.glow }); };
function look() {
  const s = getSite(), box = h('div', { className: 'shape', style: 'height:420px' }), T = s.theme, lum = (c) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }, _ = (T.hues ??= {}, T.glow ??= '#ffffff'), ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }, warn = h('p', { role: 'status', className: 'note' });
  const apply = () => { putSite(s); paint3d(T); if (engine) engine.speed = s.motion.speed; box.style.background = T.surface; const low = [[T.ink, T.surface, 'Light mode text'], [T.nightInk, T.nightSurface, 'Dark mode text']].filter(([a, b]) => ratio(a, b) < 4.5).map((x) => x[2]); warn.textContent = low.length ? `Hard to read: ${low.join(', ')}. Choose colors with more contrast.` : 'All text has enough contrast.'; };
  const color = (k, label) => h('label', { className: 'c' }, h('input', { type: 'color', value: T[k], id: 'c-' + k, oninput: (e) => { T[k] = e.target.value; apply(); } }), label), slide = (k, label, a, b) => { const o = h('output', {}, s.motion[k].toFixed(1)); return h('label', { className: 'f' }, h('span', {}, label, ' ', o), h('input', { type: 'range', min: a, max: b, step: 0.1, value: s.motion[k], oninput: (e) => { s.motion[k] = +e.target.value; o.textContent = s.motion[k].toFixed(1); apply(); } })); };
  const looks = { Current: snapTheme(), Graphite: { ...T, surface: '#ffffff', ink: '#15181b', nightSurface: '#0e1012', nightInk: '#eef0f2' }, 'Warm grey': { ...T, surface: '#f3f1ee', ink: '#1d1a17', nightSurface: '#181614', nightInk: '#f1eeea' } };
  const three = h('div', { className: 'shapes' }, Object.entries(SHAPES).map(([k, q]) => h('button', { type: 'button', onclick: () => engine?.stop && (engine.stop.shape = k) }, q.label)));
  setTimeout(() => { preview3d(box, 'compressor', { density: 0.8 }); });
  return [head('Look and motion', 'Colors, speed and detail of the 3D scenes.'), tryBar(), h('div', { className: 'cols' }, h('div', { className: 'form' }, h('fieldset', {}, h('legend', {}, 'Ready-made palettes'), h('div', { className: 'row' }, Object.entries(looks).map(([n, v]) => btn(n, () => { Object.assign(T, v); apply(); go('look'); }, 's')))), h('fieldset', {}, h('legend', {}, 'Light mode'), h('div', { className: 'two' }, color('surface', 'Background'), color('ink', 'Text'))), h('fieldset', {}, h('legend', {}, '3D object colors'), h('p', { className: 'note' }, 'The pages stay neutral. Only the objects use these.'), h('div', { className: 'two' }, color('deep', 'Vortex pair'), color('accent', 'Accent parts'), color('glow', 'Light parts'), Object.entries(SHAPES).filter(([k]) => k !== 'vortex').map(([k, q]) => h('label', { className: 'c' }, h('input', { type: 'color', value: T.hues[k] || T.deep, oninput: (e) => { T.hues[k] = e.target.value; apply(); if (engine?.stop) engine.stop.shape = k; } }), q.label)))), h('fieldset', {}, h('legend', {}, 'Dark mode'), h('div', { className: 'two' }, color('nightSurface', 'Background'), color('nightInk', 'Text'))), warn, h('fieldset', {}, h('legend', {}, 'Motion'), slide('speed', 'Speed', 0.2, 2), slide('density', 'Amount of detail', 0.4, 1.5), h('p', { className: 'note' }, 'Slower devices reduce detail automatically. Visitors can also switch to calm motion.'))), h('div', { className: 'stick' }, box, three))].filter(Boolean);
}
const snapTheme = () => JSON.parse(snap.text[SITE]).theme;

async function revert(sha) {
  try { const c = await api(`/commits/${sha}`), parent = c.parents[0]?.sha; if (!parent) return toast('This is the first commit, so there is nothing before it.', true); let n = 0, skip = 0;
    for (const f of c.files) { if (!/^src\/(content|data)\//.test(f.filename) || !/\.(mdx?|json)$/.test(f.filename)) { skip++; continue; } if (f.status === 'added') { remove(f.filename); n++; continue; } const old = f.previous_filename || f.filename, r = await api(`/contents/${old.split('/').map(encodeURIComponent).join('/')}?ref=${parent}`); if (f.previous_filename) remove(f.filename); write(old, unb64(r.content)); n++; }
    toast(n ? `${n} file${n > 1 ? 's' : ''} put back as before${skip ? `. ${skip} other file${skip > 1 ? 's were' : ' was'} left alone` : ''}. Review and publish to finish.` : 'This change has no content files to undo.', !n); } catch (e) { toast(e.message, true); }
}
function history() {
  const ul = h('ul', { className: 'checks' }, h('li', {}, S.gh ? 'Loading…' : 'Connect GitHub to see everything you have published.')); if (S.gh) api(`/commits?sha=${encodeURIComponent(S.gh.branch)}&per_page=40`).then((l) => ul.replaceChildren(...l.map(commitRow))).catch((e) => ul.replaceChildren(h('li', {}, e.message)));
  return [head('History', 'Undoing a change puts the old text back for you to review. Nothing goes live until you publish.'), tryBar(), ul].filter(Boolean);
}
function backup() {
  const file = h('input', { type: 'file', accept: 'application/json', id: 'bk', onchange: async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (!j.files || j.kind !== 'site-studio') throw 0; let n = 0; for (const [p, t] of Object.entries(j.files)) if (/^src\/(content\/[\w-]+\/[^/]+\.mdx?|data\/site\.json)$/.test(p) && typeof t === 'string' && read(p) !== t) { write(p, t); n++; } toast(n ? `${n} files restored. Review and publish to finish.` : 'Everything already matches this backup.'); } catch { toast('That is not a studio backup file.', true); } } });
  return [head('Backup', 'Save all your text and settings as one file. Images stay in the repository.'), h('div', { className: 'form', style: 'max-width:560px;gap:28px' }, h('span', {}, btn('Download a backup', () => { const files = {}; for (const p of [...paths('src/content/'), SITE]) files[p] = read(p); const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ kind: 'site-studio', saved: new Date().toISOString(), files }, null, 1)], { type: 'application/json' })), download: `site-backup-${today()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'main')), h('label', { className: 'f' }, 'Restore from a backup', file))];
}

// ------------------------------------------------------------------- start
addEventListener('beforeunload', (e) => { if (Object.values(S.changes).some((c) => c.b64)) e.preventDefault(); });
addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (Object.keys(S.changes).length) review(); } });
(async () => {
  try { Object.assign(S.changes, JSON.parse(load('studio-changes') || '{}')); } catch {}
  const g = load('studio-gh') || load('studio-gh', sessionStorage);
  if (g) { try { S.gh = JSON.parse(g); await pull(); } catch (e) { S.gh = null; toast(e.message, true); } }
  for (const [p, c] of Object.entries(S.changes)) if (c.text != null && c.text === S.text[p]) delete S.changes[p];
  go('overview');
})();
