// The lock on /admin/. It runs on Netlify before the page is served.
//
// Only the GitHub account below can get in. GitHub's access token is kept in an
// encrypted cookie that page scripts cannot read, and the studio reaches GitHub
// only through /auth/api, which allows just the calls it needs on this one repository.
//
// Needs two environment variables in Netlify. Without them, nobody gets in.
//   ADMIN_GITHUB_CLIENT_ID, ADMIN_GITHUB_CLIENT_SECRET
const OWNER = 144087146; // gautamsandip. The number never changes, even if the name does.
const REPO = 'gautamsandip/sandipanimated_site', BRANCH = 'main';
const SESSION = '__Host-studio', PENDING = '__Host-studio-login';

const SHA = '[0-9a-f]{40}', ALLOWED = {
  GET: new RegExp(`^(/git/ref/heads/${BRANCH}|/git/(commits|trees|blobs)/${SHA}|/commits(/${SHA})?|/contents/.+)$`),
  POST: /^\/git\/(blobs|trees|commits)$/,
  PATCH: new RegExp(`^/git/refs/heads/${BRANCH}$`),
};

const env = () => ({ id: Netlify.env.get('ADMIN_GITHUB_CLIENT_ID'), secret: Netlify.env.get('ADMIN_GITHUB_CLIENT_SECRET') });

// ---------------------------------------------------------------- cookies
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = (s) => crypto.subtle.digest('SHA-256', enc.encode(s));
const key = async (secret) => crypto.subtle.importKey('raw', await sha256(`studio-cookie:${secret}`), 'AES-GCM', false, ['encrypt', 'decrypt']);

// The cookie's name is bound into the encryption, so one cannot stand in for the other.
async function seal(name, data, seconds, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), text = enc.encode(JSON.stringify({ ...data, until: Date.now() + seconds * 1000 }));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, await key(secret), text);
  return `${name}=${b64(iv)}.${b64(box)}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
}
async function open(name, request, secret) {
  const raw = (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  if (!raw) return null;
  try {
    const [iv, box] = raw.slice(name.length + 1).split('.').map(unb64);
    const data = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, await key(secret), box)));
    return data.until > Date.now() ? data : null;
  } catch { return null; }
}
const clear = (name) => `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

// -------------------------------------------------------------- responses
const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
const STUDIO_CSP = "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const json = (data, status = 200) => Response.json(data, { status, headers: PRIVATE });
function redirect(to, cookies = []) {
  const headers = new Headers({ ...PRIVATE, Location: to }); cookies.forEach((c) => headers.append('Set-Cookie', c));
  return new Response(null, { status: 302, headers });
}
function page(status, title, text, action) {
  const headers = new Headers({ ...PRIVATE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP });
  if (status !== 401) headers.append('Set-Cookie', clear(PENDING));
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="icon" href="/favicon.svg"><style>
:root{color-scheme:light dark;--bg:#f2f3f5;--ink:#16181c;--soft:#5b6068}@media(prefers-color-scheme:dark){:root{--bg:#16181c;--ink:#f0f1f3;--soft:#a9aeb7}}
body{margin:0;min-height:100vh;display:grid;align-items:center;background:var(--bg);color:var(--ink);font:400 1.05rem/1.55 system-ui,sans-serif}main{width:min(26rem,100% - 3rem);margin:auto;padding:3rem 0}
h1{font-size:1.9rem;line-height:1.15;letter-spacing:-.02em;margin:0 0 .7rem}p{margin:0 0 1.8rem;color:var(--soft)}.go{display:flex;align-items:center;justify-content:center;gap:.6rem;min-height:3rem;border-radius:4px;background:var(--ink);color:var(--bg);font-weight:600;text-decoration:none}.back{display:inline-block;margin-top:1.4rem;color:inherit}a:focus-visible{outline:3px solid #ff4260;outline-offset:3px}
</style></head><body><main><h1>${title}</h1><p>${text}</p>${action ? `<a class="go" href="/auth/login"><svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.34c-2.23.48-2.7-1.07-2.7-1.07-.36-.93-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.77-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.01.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.11.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>${action}</a>` : ''}<a class="back" href="/">Back to the site</a></main></body></html>`, { status, headers });
}
const failed = () => page(400, 'Sign-in didn’t finish', 'It may have been cancelled, or the page was open too long. Nothing was changed.', 'Try again');

// ------------------------------------------------------------------ GitHub
const github = (url, token, init = {}) => fetch(url, { ...init, headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'site-studio', Authorization: `Bearer ${token}`, ...init.headers } });
// Ask GitHub to cancel a token. If that fails, it still expires by itself.
const revoke = ({ id, secret }, token) => fetch(`https://api.github.com/applications/${id}/token`, { method: 'DELETE', headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'site-studio', Authorization: `Basic ${btoa(`${id}:${secret}`)}` }, body: JSON.stringify({ access_token: token }) }).catch(() => {});

async function login(url, { id, secret }) {
  const state = random(), verifier = random(), to = new URL('https://github.com/login/oauth/authorize');
  to.search = new URLSearchParams({ client_id: id, redirect_uri: `${url.origin}/auth/callback`, state, code_challenge: b64(await sha256(verifier)), code_challenge_method: 'S256', allow_signup: 'false', prompt: 'select_account' });
  return redirect(to.href, [await seal(PENDING, { state, verifier }, 600, secret)]);
}

async function callback(request, url, app) {
  const pending = await open(PENDING, request, app.secret), code = url.searchParams.get('code');
  if (!pending || !code || url.searchParams.get('state') !== pending.state) return failed();
  const r = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'site-studio' }, body: JSON.stringify({ client_id: app.id, client_secret: app.secret, code, redirect_uri: `${url.origin}/auth/callback`, code_verifier: pending.verifier }) });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) return failed(); // GitHub reports a bad code or secret with status 200
  const u = await github('https://api.github.com/user', t.access_token), user = u.ok ? await u.json() : null;
  if (user?.id !== OWNER) { await revoke(app, t.access_token); return user ? page(403, 'This account can’t open the studio', 'Only the owner of this site can. If that is you, choose your other GitHub account.', 'Use another account') : failed(); }
  const seconds = Math.min(t.expires_in || 28800, 28800);
  return redirect('/admin/', [await seal(SESSION, { user: user.id, login: user.login, token: t.access_token }, seconds, app.secret), clear(PENDING)]);
}

async function proxy(request, url, session) {
  const path = url.pathname.slice('/auth/api'.length), rule = Object.hasOwn(ALLOWED, request.method) && ALLOWED[request.method];
  if (!rule || !rule.test(path) || /%2f|%5c|%2e|\\/i.test(path)) return json({ message: 'The studio is not allowed to do that.' }, 403);
  const base = `https://api.github.com/repos/${REPO}`, to = new URL(base + path + url.search);
  if (!to.href.startsWith(`${base}/`)) return json({ message: 'The studio is not allowed to do that.' }, 403);
  const send = request.method !== 'GET';
  const r = await github(to.href, session.token, { method: request.method, redirect: 'manual', ...(send && { body: request.body, duplex: 'half', headers: { 'Content-Type': 'application/json' } }) });
  return new Response(r.body, { status: r.status, headers: { ...PRIVATE, 'Content-Type': 'application/json' } });
}

// ------------------------------------------------------------------- routes
export default async (request, context) => {
  const url = new URL(request.url), path = url.pathname, app = env(), auth = path.startsWith('/auth/');
  if (!app.id || !app.secret) return page(503, 'Sign-in isn’t set up yet', 'The site owner needs to add the GitHub app details in Netlify, then deploy again.');
  if (path === '/auth/login') return login(url, app);
  if (path === '/auth/callback') return callback(request, url, app);

  let session = await open(SESSION, request, app.secret);
  if (session?.user !== OWNER) session = null;

  if (!auth) {
    if (!session) return page(401, 'Site studio', 'Sign in with the GitHub account that owns this site to edit it.', 'Sign in with GitHub');
    const r = await context.next(), headers = new Headers(r.headers);
    for (const [k, v] of Object.entries({ ...PRIVATE, 'Content-Security-Policy': STUDIO_CSP })) headers.set(k, v);
    return new Response(r.body, { status: r.status, headers });
  }

  // Other sites cannot send this header, so they cannot act through the owner's cookie.
  if (request.headers.get('x-studio') !== '1' || (request.headers.has('origin') && request.headers.get('origin') !== url.origin)) return json({ message: 'Not allowed.' }, 403);
  if (path === '/auth/logout' && request.method === 'POST') {
    if (session) await revoke(app, session.token);
    return new Response(null, { status: 204, headers: { ...PRIVATE, 'Set-Cookie': clear(SESSION) } });
  }
  if (!session) return json({ message: 'Signed out.' }, 401);
  if (path === '/auth/me') return json({ login: session.login, repo: REPO, branch: BRANCH });
  if (path.startsWith('/auth/api/')) return proxy(request, url, session);
  return json({ message: 'Not found.' }, 404);
};

// Covers any capitalization, doubled slashes and %-encoded letters. If this ever crashes, the page stays shut.
export const config = {
  pattern: ['^/+([aA]|%[46]1)([dD]|%[46]4)([mM]|%[46][dD])([iI]|%[46]9)([nN]|%[46][eE])((/|%2[fF]).*)?$', '^/auth/.*$'],
  onError: 'fail',
};
