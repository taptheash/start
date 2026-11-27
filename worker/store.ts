import type { Env, Project, PublicProject, State } from './types';

const KEY = 'state';

export async function loadState(env: Env): Promise<State> {
  const s = await env.STORE.get<State>(KEY, 'json');
  return s ?? { projects: {} };
}

export async function saveState(env: Env, state: State): Promise<void> {
  await env.STORE.put(KEY, JSON.stringify(state));
}

function titleCase(s: string): string {
  return s
    .split(/[-_.]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Display name: your name → site title → prettified subdomain. */
export function displayName(p: Project, zone: string): string {
  if (p.custom.name) return p.custom.name;
  if (p.auto.title) return p.auto.title;
  const host = hostOf(p.url);
  if (host === zone) return titleCase(zone.split('.')[0] ?? zone);
  const sub = host.endsWith('.' + zone) ? host.slice(0, -zone.length - 1) : host;
  return titleCase(sub);
}

export function displayDescription(p: Project): string {
  return p.custom.description ?? p.auto.description ?? '';
}

export function sortProjects(list: Project[], zone: string): Project[] {
  return [...list].sort((a, b) => {
    const ao = a.order ?? Number.MAX_SAFE_INTEGER;
    const bo = b.order ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return displayName(a, zone).localeCompare(displayName(b, zone));
  });
}

export function toPublic(p: Project, zone: string): PublicProject {
  return {
    id: p.id,
    url: p.url,
    host: hostOf(p.url),
    name: displayName(p, zone),
    description: displayDescription(p),
    status: p.auto.status,
    firstSeen: p.firstSeen
  };
}

export function publicList(state: State, zone: string): PublicProject[] {
  const visible = Object.values(state.projects).filter((p) => !p.hidden && !p.gone);
  return sortProjects(visible, zone).map((p) => toPublic(p, zone));
}
