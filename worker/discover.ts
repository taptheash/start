import type { Env, Project, State } from './types';

const API = 'https://api.cloudflare.com/client/v4';

interface CfResponse<T> {
  success: boolean;
  errors?: { message: string }[];
  result: T;
  result_info?: { page: number; total_pages: number };
}

async function cf<T>(env: Env, path: string): Promise<CfResponse<T>> {
  const res = await fetch((env.CF_API_BASE ?? API) + path, {
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' }
  });
  const body = (await res.json()) as CfResponse<T>;
  if (!res.ok || !body.success) {
    const msg = body.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
    throw new Error(`Cloudflare API ${path.split('?')[0]}: ${msg}`);
  }
  return body;
}

/** Hostnames that should be considered for listing, from a DNS record name. */
export function isListableHost(name: string, zone: string, exclude: Set<string>): boolean {
  const n = name.toLowerCase().replace(/\.$/, '');
  if (exclude.has(n)) return false;
  if (n !== zone && !n.endsWith('.' + zone)) return false;
  // Service records (_dmarc, _domainkey, _acme-challenge…) and wildcards aren't sites.
  if (n.split('.').some((label) => label.startsWith('_') || label === '*')) return false;
  return true;
}

/** Every web-facing hostname in the zone: DNS A/AAAA/CNAME records + Worker custom domains. */
export async function listHosts(env: Env): Promise<string[]> {
  const zone = env.ZONE_NAME.toLowerCase();
  const exclude = new Set(
    (env.EXCLUDE_HOSTS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const zones = await cf<{ id: string; account: { id: string } }[]>(
    env,
    `/zones?name=${encodeURIComponent(zone)}`
  );
  const z = zones.result[0];
  if (!z) throw new Error(`Zone ${zone} not found — check the API token's zone access`);

  const hosts = new Set<string>();

  let page = 1;
  for (;;) {
    const recs = await cf<{ name: string; type: string }[]>(
      env,
      `/zones/${z.id}/dns_records?per_page=500&page=${page}`
    );
    for (const r of recs.result) {
      if (['A', 'AAAA', 'CNAME'].includes(r.type) && isListableHost(r.name, zone, exclude)) {
        hosts.add(r.name.toLowerCase());
      }
    }
    const info = recs.result_info;
    if (!info || info.page >= info.total_pages) break;
    page++;
  }

  // Worker custom domains (like vault.taptheash.us) don't always show as plain DNS records.
  try {
    const doms = await cf<{ hostname: string }[]>(
      env,
      `/accounts/${z.account.id}/workers/domains?zone_name=${encodeURIComponent(zone)}`
    );
    for (const d of doms.result) {
      if (isListableHost(d.hostname, zone, exclude)) hosts.add(d.hostname.toLowerCase());
    }
  } catch (e) {
    // Token may lack Workers Scripts Read; DNS results still stand.
    console.warn('workers/domains lookup skipped:', (e as Error).message);
  }

  return [...hosts].sort();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function clean(s: string | undefined, max: number): string | undefined {
  if (!s) return undefined;
  const t = decodeEntities(s).replace(/\s+/g, ' ').trim();
  if (!t) return undefined;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

function metaContent(html: string, attr: 'name' | 'property', key: string): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const k = tag.match(new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, 'i'));
    if (k?.[1]?.toLowerCase() !== key) continue;
    const c = tag.match(/\bcontent\s*=\s*"([^"]*)"/i) ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i);
    if (c?.[1]) return c[1];
  }
  return undefined;
}

/** Pull a title and description out of a page's HTML. */
export function parsePage(html: string): { title?: string; description?: string } {
  const title =
    metaContent(html, 'property', 'og:site_name') ??
    metaContent(html, 'property', 'og:title') ??
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const description =
    metaContent(html, 'name', 'description') ??
    metaContent(html, 'property', 'og:description') ??
    metaContent(html, 'name', 'twitter:description');
  return { title: clean(title, 80), description: clean(description, 300) };
}

/** Visit a site and read what it says about itself. Never throws. */
export async function probe(url: string): Promise<Project['auto']> {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'start.taptheash.us indexer', Accept: 'text/html' },
      signal: AbortSignal.timeout(8000)
    });
    let parsed: { title?: string; description?: string } = {};
    if ((res.headers.get('content-type') ?? '').includes('html')) {
      const text = (await res.text()).slice(0, 256 * 1024);
      parsed = parsePage(text);
    } else {
      await res.body?.cancel();
    }
    return { ...parsed, status: res.status, checkedAt };
  } catch {
    return { status: 'unreachable', checkedAt };
  }
}

/**
 * Fold a scan into the saved state. Pure, so it's easy to test.
 * - new hostnames are added with what the scan read
 * - existing ones get fresh `auto` data; your `custom` edits are never touched
 * - hostnames that vanished from DNS are marked `gone` (and come back if they reappear)
 * - manual entries are refreshed but never marked gone
 */
export function mergeScan(
  state: State,
  hosts: string[],
  probes: Map<string, Project['auto']>,
  now: string
): State {
  const projects: Record<string, Project> = { ...state.projects };
  const seen = new Set(hosts);

  for (const host of hosts) {
    const auto = probes.get(host) ?? {};
    const prev = projects[host];
    if (prev) {
      projects[host] = { ...prev, auto: keepGoodAuto(prev.auto, auto), lastSeen: now, gone: false };
    } else {
      projects[host] = {
        id: host,
        url: `https://${host}`,
        source: 'dns',
        auto,
        custom: {},
        hidden: false,
        firstSeen: now,
        lastSeen: now,
        gone: false
      };
    }
  }

  for (const [id, p] of Object.entries(projects)) {
    if (p.source === 'manual') {
      const auto = probes.get(id);
      if (auto) projects[id] = { ...p, auto: keepGoodAuto(p.auto, auto) };
    } else if (!seen.has(id) && !p.gone) {
      projects[id] = { ...p, gone: true };
    }
  }

  return { ...state, projects, lastRun: now, lastError: undefined };
}

/** If a site is briefly down, keep the last title/description we read from it. */
function keepGoodAuto(prev: Project['auto'], next: Project['auto']): Project['auto'] {
  const ok = typeof next.status === 'number' && next.status < 400;
  if (ok) return next;
  return { ...prev, status: next.status, checkedAt: next.checkedAt };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx] as T);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Full scan: list hosts, visit each, merge. Returns the new state (caller saves it). */
export async function scan(env: Env, state: State): Promise<State> {
  const now = new Date().toISOString();
  if (!env.CF_API_TOKEN) {
    return { ...state, lastRun: now, lastError: 'CF_API_TOKEN secret is not set' };
  }
  try {
    const hosts = await listHosts(env);
    const manual = Object.values(state.projects).filter((p) => p.source === 'manual');
    const targets: { id: string; url: string }[] = [
      ...hosts.map((h) => ({ id: h, url: `https://${h}` })),
      ...manual.map((p) => ({ id: p.id, url: p.url }))
    ];
    const results = await mapLimit(targets, 6, (t) => probe(t.url));
    const probes = new Map(targets.map((t, i) => [t.id, results[i] ?? {}]));
    return mergeScan(state, hosts, probes, now);
  } catch (e) {
    return { ...state, lastRun: now, lastError: (e as Error).message };
  }
}
