export interface PublicProject {
  id: string;
  url: string;
  host: string;
  name: string;
  description: string;
  status?: number | 'unreachable';
  firstSeen: string;
}

export interface AdminProject extends PublicProject {
  source: 'dns' | 'manual';
  auto: { title?: string; description?: string; status?: number | 'unreachable'; checkedAt?: string };
  custom: { name?: string; description?: string };
  hidden: boolean;
  order?: number;
  lastSeen: string;
  gone: boolean;
}

export interface AdminData {
  projects: AdminProject[];
  lastRun: string | null;
  lastError: string | null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch('/api' + path, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined || init?.method ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : init?.method ? '{}' : undefined,
    credentials: 'same-origin'
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data;
}

export function isUp(status: PublicProject['status']): boolean | undefined {
  if (status === undefined) return undefined;
  // 401/403 means it's up and behind a login (like Vault) — that counts as up.
  return typeof status === 'number' && status < 500 && status !== 404;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return `${Math.floor(s / 86400)} days ago`;
}
