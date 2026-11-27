export interface Env {
  ASSETS: Fetcher;
  STORE: KVNamespace;
  ZONE_NAME: string;
  SELF_HOST: string;
  EXCLUDE_HOSTS?: string;
  CF_API_TOKEN?: string;
  ADMIN_PASSWORD?: string;
  /** Tests only: point the Cloudflare API somewhere else. */
  CF_API_BASE?: string;
}

/** One listed site. Keyed by hostname (or "manual-<id>" for hand-added links). */
export interface Project {
  id: string;
  url: string;
  source: 'dns' | 'manual';
  /** What the scanner last read from the live site. Refreshed every scan. */
  auto: {
    title?: string;
    description?: string;
    status?: number | 'unreachable';
    checkedAt?: string;
  };
  /** Your edits. Always win over `auto`; clear a field to fall back. */
  custom: { name?: string; description?: string };
  hidden: boolean;
  order?: number;
  firstSeen: string;
  lastSeen: string;
  /** No longer in DNS. Dropped from the public page, kept for the admin page. */
  gone: boolean;
}

export interface State {
  projects: Record<string, Project>;
  lastRun?: string;
  lastError?: string;
}

/** What the public page gets. */
export interface PublicProject {
  id: string;
  url: string;
  host: string;
  name: string;
  description: string;
  status?: number | 'unreachable';
  firstSeen: string;
}
