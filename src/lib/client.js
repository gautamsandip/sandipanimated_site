// Runs once per visit. Page-specific setup happens in `page()`, which is
// called again after every page change.

const root = document.documentElement, $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let engine = null, booting = false;

function theme() {
  $('[data-night-toggle]')?.setAttribute('aria-pressed', root.hasAttribute('data-night'));
  $('[data-calm-toggle]')?.setAttribute('aria-pressed', root.hasAttribute('data-calm'));
  if (!engine) return;
  const c = getComputedStyle(root), v = (n) => c.getPropertyValue(n).trim();
  engine.colors({ cSurf: v('--surf'), cDeep: v('--surf'), cInk: v('--ink'), cBody: v('--object'), cHot: v('--object-hot'), cPale: v('--object-pale') });
  engine.calm = root.hasAttribute('data-calm');
}
async function boot() {
  const canvas = $('#tank'); if (engine || booting || !canvas || !stages.length) return; // pages without a panel never load the 3D code
  booting = true;
  try {
    const { Engine } = await import('@/engine/index.js');
    engine = new Engine(canvas, JSON.parse(canvas.dataset.config || '{}'));
    window.__gl = engine; root.setAttribute('data-gl', '');
    canvas.addEventListener('webglcontextlost', () => { root.removeAttribute('data-gl'); window.__gl = null; engine.stopLoop(); open(null); enter(null); engine = null; });
    engine.paused = true; engine.start(); theme(); pick();
  } catch (e) { engine = null; console.warn('3D is unavailable here, showing the still images.', e); canvas.hidden = true; }
}

// -------------------------------------------------------------- Panels
// Pages have several places for 3D but only ever one canvas. It moves to
// the panel on screen, and every other panel shows its still image.
let stages = [], stage = null, opened = null;
const tuned = { depth: 0.85, strength: 1 }; // what the research sliders say
function enter(next) {
  if (next === stage) return;
  if (stage) { stage.removeAttribute('data-live'); const g = $('[data-grab]', stage); if (g) { g.hidden = true; g.removeAttribute('tabindex'); } }
  stage = next; engine.paused = !next; if (!next) return;
  next.prepend($('#tank'));
  engine.setStage({ view: next.dataset.view || 'object', shape: next.dataset.shape, side: 0, zoom: +(next.dataset.zoom || 1), lift: +(next.dataset.lift || 0), ...(next.dataset.view === 'tank' ? tuned : {}) });
  next.setAttribute('data-live', ''); const g = $('[data-grab]', next); if (g) { g.hidden = false; g.tabIndex = 0; }
}
function open(next) {
  opened = next;
  $$('[data-explore]').forEach((b) => {
    const on = next?.id === b.dataset.explore, cap = b.closest('[data-model]').querySelector('figcaption');
    b.setAttribute('aria-pressed', on); b.textContent = on ? 'Show image' : 'Explore 3D model';
    b.setAttribute('aria-label', `${b.textContent}: ${b.dataset.name}`);
    cap.textContent = on ? 'Simplified 3D model. Drag to rotate, or use the arrow keys.' : cap.dataset.still ?? '';
  });
  pick();
}
function pick() {
  if (!engine || !stages.length) return;
  const seen = (el) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
  if (opened && !seen(opened)) return open(null);
  if (opened) return enter(opened);
  let best = null, most = 0;
  for (const el of stages) if ('auto' in el.dataset) { const n = seen(el); if (n > most) { most = n; best = el; } }
  enter(best);
}

// ------------------------------------------------------------- the pointer
let drag = null;
addEventListener('pointermove', (e) => {
  if (!engine) return;
  if (drag) { engine.turn(e.clientX - drag.x, e.pointerType === 'touch' ? 0 : e.clientY - drag.y); drag = { x: e.clientX, y: e.clientY }; }
  engine.pointer(e.clientX, e.clientY);
}, { passive: true });
addEventListener('pointerdown', (e) => {
  if (!engine) return;
  if (e.target.closest?.('[data-grab]')) { drag = { x: e.clientX, y: e.clientY }; engine.dragging = true; root.setAttribute('data-dragging', ''); }
  if (!e.target.closest?.('a,button,input,textarea,dialog')) engine.pointer(e.clientX, e.clientY, true);
}, { passive: true });
const drop = () => { drag = null; if (engine) engine.dragging = false; root.removeAttribute('data-dragging'); };
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);

// ------------------------------------------------- header, search, lightbox
document.addEventListener('click', (e) => {
  const t = e.target.closest?.('button,a,img'); if (!t) return;
  if (t.matches('[data-night-toggle]')) { save('night', root.toggleAttribute('data-night') ? '1' : '0'); theme(); }
  if (t.matches('[data-calm-toggle]')) { save('calm', root.toggleAttribute('data-calm') ? '1' : '0'); theme(); }
  if (t.matches('[data-menu]')) t.setAttribute('aria-expanded', $('.top').toggleAttribute('data-open'));
  if (t.closest('.top nav a, .top .home')) { $('.top').removeAttribute('data-open'); $('[data-menu]').setAttribute('aria-expanded', 'false'); }
  if (t.matches('[data-search]')) openSearch();
  if (t.matches('.prose img, img.photo:not(a img)')) { const d = $('#light'), im = $('img', d); im.src = t.currentSrc || t.src; im.alt = t.alt; $('figcaption', d).textContent = t.closest('figure')?.querySelector('figcaption')?.textContent.trim() || t.alt; d.showModal(); }
  if (t.matches('[data-explore]')) { const s = document.getElementById(t.dataset.explore); open(opened === s ? null : s); }
  if (t.matches('[data-close]')) t.closest('dialog').close();
});
document.addEventListener('click', (e) => { if (e.target.matches?.('dialog')) e.target.close(); });
addEventListener('keydown', (e) => {
  if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) { e.preventDefault(); openSearch(); }
  if (e.target.matches?.('[data-grab]') && /^Arrow/.test(e.key)) { e.preventDefault(); engine?.turn({ ArrowLeft: -22, ArrowRight: 22 }[e.key] || 0, { ArrowUp: -22, ArrowDown: 22 }[e.key] || 0); }
});
let index;
async function openSearch() {
  const d = $('#search'); if (!d || d.open) return; d.showModal(); $('#q').value = ''; $('#q').focus();
  index ??= fetch(new URL('search.json', new URL(root.dataset.base || '/', location.href))).then((r) => r.json()).catch(() => []);
  hits('');
}
async function hits(q) {
  const all = (await index) || [], words = q.toLowerCase().split(/\s+/).filter(Boolean), ul = $('#hits');
  const list = all.map((d) => { let n = 0; for (const w of words) { const a = d.title.toLowerCase().includes(w) ? 6 : 0, b = d.tags.toLowerCase().includes(w) ? 3 : 0, c = d.text.toLowerCase().includes(w) ? 1 : 0; if (!(a + b + c)) return null; n += a + b + c; } return { d, n }; }).filter(Boolean).sort((a, b) => b.n - a.n).slice(0, 8);
  ul.replaceChildren(...list.map(({ d }) => { const li = document.createElement('li'), a = document.createElement('a'), s = document.createElement('span'); a.href = d.href; a.textContent = d.title; s.textContent = d.kind; a.append(s); li.append(a); return li; }));
  if (!list.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = `Nothing matches “${q}”. Try a tool, a place or a project name.`; ul.append(li); }
}
document.addEventListener('input', (e) => { if (e.target.id === 'q') hits(e.target.value); });
document.addEventListener('click', (e) => { if (e.target.closest?.('#hits a')) $('#search').close(); });

addEventListener('scroll', pick, { passive: true }); addEventListener('resize', pick);

// ---------------------------------------------------------------- each page
function page() {
  stages = $$('[data-stage]'); stage = opened = null; if (engine) engine.paused = true; boot(); theme();
  $$('.top nav a').forEach((a) => { const p = new URL(a.href, location.href).pathname; p !== '/' && location.pathname.startsWith(p) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });

  // Research: the visitor moves the vortices and watches the surface respond
  for (const [id, key] of [['depth', 'depth'], ['strength', 'strength']]) {
    const el = document.getElementById(id); if (!el) continue;
    const set = () => { tuned[key] = +el.value; if (engine && stage?.dataset.view === 'tank') engine[key] = tuned[key]; el.style.setProperty('--f', ((el.value - el.min) / (el.max - el.min)) * 100 + '%'); const h = +$('#depth').value, g = +$('#strength').value, u = g * (1 / h - h / (4 + h * h)), dip = Math.round(((u * u) / 0.993) * 100); $('#dip').textContent = dip < 1 ? 'less than 1%' : dip + '%'; };
    el.addEventListener('input', set); set();
  }
  // Filters on the projects page
  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    $$('[data-filter]').forEach((q) => q.setAttribute('aria-pressed', q === b)); const f = b.dataset.filter;
const cards = $$('[data-cards] > li'), shown = cards.filter((c) => (c.hidden = !!f && !c.dataset.in.split('|').includes(f), !c.hidden)).length;
    $('[data-count]').textContent = `${shown} project${shown === 1 ? '' : 's'}`; pick();
  }));
  // Contact form: sent to Netlify in the background
  const form = $('form[data-contact]');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault(); const out = $('output', form), b = $('button', form); b.disabled = true; out.textContent = 'Sending…';
    try { const r = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString() }); if (!r.ok) throw 0; form.reset(); out.textContent = 'Message sent. I will reply by email.'; }
    catch { out.textContent = `The message was not sent. Please email ${form.dataset.contact} instead.`; } b.disabled = false;
  });
  // Contents list on long pages
  const toc = $('.toc ul'), heads = $$('.prose h2');
  if (toc && !toc.children.length) { heads.forEach((h) => { const li = document.createElement('li'), a = document.createElement('a'); a.href = '#' + h.id; a.textContent = h.textContent; li.append(a); toc.append(li); }); if (heads.length < 2) toc.closest('.toc').hidden = true; }
  if (heads.length > 1) { const io = new IntersectionObserver((es) => es.forEach((q) => { if (q.isIntersecting) $$('.toc a').forEach((a) => a.toggleAttribute('data-now', a.hash === '#' + q.target.id)); }), { rootMargin: '-10% 0px -75% 0px' }); heads.forEach((h) => io.observe(h)); }
  pick();
}
document.addEventListener('astro:page-load', page);
