import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Env, Project, State } from './types';
import { loadState, saveState, publicList, sortProjects, displayName, displayDescription, hostOf } from './store';
import { scan, probe } from './discover';
import { COOKIE, checkSession, makeSession, safeEqual } from './auth';

type Ctx = { Bindings: Env };

const STALE_MS = 2 * 60 * 60 * 1000;
const MAX_FAILS = 10;

export const app = new Hono<Ctx>().basePath('/api');

// Mutating requests must be JSON: with SameSite=Strict cookies this blocks cross-site form posts.
app.use('*', async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method)) {
    if (!(c.req.header('content-type') ?? '').includes('application/json')) {
      return c.json({ error: 'JSON body required' }, 415);
    }
  }
  await next();
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
});

app.get('/projects', async (c) => {
  const state = await loadState(c.env);
  const stale = !state.lastRun || Date.now() - Date.parse(state.lastRun) > STALE_MS;
  if (stale) {
    // Belt-and-braces for the hourly cron: refresh in the background.
    c.executionCtx.waitUntil(scan(c.env, state).then((s) => saveState(c.env, s)));
  }
  return c.json({ projects: publicList(state, c.env.ZONE_NAME), lastRun: state.lastRun ?? null });
});

// Site icons are fetched here, server-side, never by the visitor's browser.
// A password-protected site (Basic auth) would otherwise pop a login prompt
// just for its favicon. Our response never carries WWW-Authenticate.
app.get('/icon/:id', async (c) => {
  const state = await loadState(c.env);
  const p = state.projects[c.req.param('id')];
  if (!p) return c.body(null, 404);
  let origin: string;
  try {
    origin = new URL(p.url).origin;
  } catch {
    return c.body(null, 404);
  }
  try {
    const res = await fetch(`${origin}/favicon.ico`, {
      headers: { 'User-Agent': 'start.taptheash.us indexer' },
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      cf: { cacheTtl: 86400, cacheEverything: true }
    });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !(type.startsWith('image/') || type.includes('icon'))) {
      await res.body?.cancel();
      return c.body(null, 404, { 'Cache-Control': 'public, max-age=3600' });
    }
    return new Response(res.body, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' }
    });
  } catch {
    return c.body(null, 404, { 'Cache-Control': 'public, max-age=600' });
  }
});

app.get('/session', async (c) => {
  return c.json({
    admin: await checkSession(c.env, getCookie(c, COOKIE)),
    passwordSet: Boolean(c.env.ADMIN_PASSWORD)
  });
});

app.post('/login', async (c) => {
  if (!c.env.ADMIN_PASSWORD) return c.json({ error: 'ADMIN_PASSWORD secret is not set' }, 503);
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  const failKey = `fail:${ip}`;
  const fails = Number((await c.env.STORE.get(failKey)) ?? 0);
  if (fails >= MAX_FAILS) return c.json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);

  const { password } = await c.req.json<{ password?: string }>().catch(() => ({ password: undefined }));
  if (!password || !(await safeEqual(password, c.env.ADMIN_PASSWORD))) {
    await c.env.STORE.put(failKey, String(fails + 1), { expirationTtl: 15 * 60 });
    return c.json({ error: 'Wrong password' }, 401);
  }
  await c.env.STORE.delete(failKey);
  const { token, maxAge } = await makeSession(c.env);
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Strict',
    path: '/',
    maxAge
  });
  return c.json({ ok: true });
});

app.post('/logout', (c) => {
  deleteCookie(c, COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// ---- Admin -----------------------------------------------------------------

const admin = new Hono<Ctx>();

admin.use('*', async (c, next) => {
  if (!(await checkSession(c.env, getCookie(c, COOKIE)))) return c.json({ error: 'Not signed in' }, 401);
  await next();
});

function adminView(state: State, zone: string) {
  return {
    lastRun: state.lastRun ?? null,
    lastError: state.lastError ?? null,
    projects: sortProjects(Object.values(state.projects), zone).map((p) => ({
      ...p,
      host: hostOf(p.url),
      name: displayName(p, zone),
      description: displayDescription(p)
    }))
  };
}

admin.get('/projects', async (c) => c.json(adminView(await loadState(c.env), c.env.ZONE_NAME)));

function validUrl(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function trimOrUndef(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().slice(0, max);
  return t ? t : undefined;
}

interface Patch {
  name?: string | null;
  description?: string | null;
  hidden?: boolean;
  order?: number | null;
  url?: string;
}

admin.patch('/projects/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<Patch>();
  const state = await loadState(c.env);
  const p = state.projects[id];
  if (!p) return c.json({ error: 'Not found' }, 404);

  const next: Project = { ...p, custom: { ...p.custom } };
  // Empty string or null clears your edit and falls back to what the site says.
  if ('name' in body) next.custom.name = trimOrUndef(body.name, 80);
  if ('description' in body) next.custom.description = trimOrUndef(body.description, 500);
  if (typeof body.hidden === 'boolean') next.hidden = body.hidden;
  if ('order' in body) next.order = typeof body.order === 'number' ? body.order : undefined;
  if (body.url !== undefined) {
    if (p.source !== 'manual') return c.json({ error: 'Only hand-added links can change URL' }, 400);
    const u = validUrl(body.url);
    if (!u) return c.json({ error: 'Enter a full http(s) URL' }, 400);
    next.url = u;
  }
  state.projects[id] = next;
  await saveState(c.env, state);
  return c.json(adminView(state, c.env.ZONE_NAME));
});

admin.post('/projects', async (c) => {
  const body = await c.req.json<{ url?: string; name?: string; description?: string }>();
  const url = validUrl(body.url);
  if (!url) return c.json({ error: 'Enter a full http(s) URL' }, 400);
  const state = await loadState(c.env);
  const now = new Date().toISOString();
  const id = `manual-${crypto.randomUUID().slice(0, 8)}`;
  state.projects[id] = {
    id,
    url,
    source: 'manual',
    auto: await probe(url),
    custom: { name: trimOrUndef(body.name, 80), description: trimOrUndef(body.description, 500) },
    hidden: false,
    firstSeen: now,
    lastSeen: now,
    gone: false
  };
  await saveState(c.env, state);
  return c.json(adminView(state, c.env.ZONE_NAME));
});

admin.delete('/projects/:id', async (c) => {
  const state = await loadState(c.env);
  const id = c.req.param('id');
  const p = state.projects[id];
  if (!p) return c.json({ error: 'Not found' }, 404);
  if (p.source === 'dns' && !p.gone) {
    return c.json({ error: 'This site is still in DNS, so the next scan would re-add it. Hide it instead.' }, 400);
  }
  delete state.projects[id];
  await saveState(c.env, state);
  return c.json(adminView(state, c.env.ZONE_NAME));
});

admin.post('/reorder', async (c) => {
  const { ids } = await c.req.json<{ ids?: string[] }>();
  if (!Array.isArray(ids)) return c.json({ error: 'ids required' }, 400);
  const state = await loadState(c.env);
  ids.forEach((id, i) => {
    const p = state.projects[id];
    if (p) state.projects[id] = { ...p, order: i };
  });
  await saveState(c.env, state);
  return c.json(adminView(state, c.env.ZONE_NAME));
});

admin.post('/scan', async (c) => {
  const state = await scan(c.env, await loadState(c.env));
  await saveState(c.env, state);
  return c.json(adminView(state, c.env.ZONE_NAME));
});

app.route('/admin', admin);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
