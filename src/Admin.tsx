import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, timeAgo, type AdminData, type AdminProject } from './api';
import { Brand, SiteIcon, StatusDot } from './ui';

const input =
  'w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none transition placeholder:text-stone-400 focus:border-ember-400 focus:ring-4 focus:ring-ember-500/15 dark:border-stone-700 dark:bg-stone-900';
const btn =
  'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50';
const btnPrimary = `${btn} bg-ember-500 text-white hover:bg-ember-600`;
const btnGhost = `${btn} border border-stone-200 bg-white hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800`;

export default function Admin() {
  const [session, setSession] = useState<{ admin: boolean; passwordSet: boolean } | null>(null);

  const refreshSession = useCallback(() => {
    api<{ admin: boolean; passwordSet: boolean }>('/session').then(setSession).catch(() =>
      setSession({ admin: false, passwordSet: true })
    );
  }, []);
  useEffect(refreshSession, [refreshSession]);

  return (
    <div className="app-bg min-h-screen text-stone-800 dark:text-stone-200">
      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Brand small />
            <span className="rounded-md bg-stone-200/70 px-2 py-0.5 text-xs font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
              Edit
            </span>
          </div>
          {session?.admin && (
            <button
              className="text-sm text-stone-500 hover:text-ember-600"
              onClick={() => api('/logout', { method: 'POST' }).then(refreshSession)}
            >
              Sign out
            </button>
          )}
        </header>
        {!session ? null : session.admin ? <Editor onSignedOut={refreshSession} /> : <Login passwordSet={session.passwordSet} onDone={refreshSession} />}
      </div>
    </div>
  );
}

function Login({ passwordSet, onDone }: { passwordSet: boolean; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!passwordSet) {
    return (
      <Card>
        <h1 className="font-semibold">Almost there</h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Set an <code className="rounded bg-stone-100 px-1 dark:bg-stone-800">ADMIN_PASSWORD</code> secret on the{' '}
          <b>start</b> Worker in the Cloudflare dashboard, then reload this page.
        </p>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-sm">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api('/login', { method: 'POST', body: { password: pw } });
            onDone();
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="font-semibold">Sign in to edit</h1>
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Password"
          className={`${input} mt-4`}
        />
        {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
        <button className={`${btnPrimary} mt-4 w-full`} disabled={busy || !pw}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </Card>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-2xl border border-stone-200/80 bg-white/80 p-5 shadow-sm backdrop-blur dark:border-stone-800 dark:bg-stone-900/70 ${className}`}
    >
      {children}
    </div>
  );
}

function Editor({ onSignedOut }: { onSignedOut: () => void }) {
  const [data, setData] = useState<AdminData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [showGone, setShowGone] = useState(false);

  const call = useCallback(
    async (path: string, init?: { method?: string; body?: unknown }) => {
      try {
        setErr(null);
        setData(await api<AdminData>(path, init));
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) onSignedOut();
        else setErr((e as Error).message);
        throw e;
      }
    },
    [onSignedOut]
  );

  useEffect(() => {
    call('/admin/projects').catch(() => {});
  }, [call]);

  if (!data) return err ? <p className="text-red-600">{err}</p> : null;

  const active = data.projects.filter((p) => !p.gone);
  const gone = data.projects.filter((p) => p.gone);

  const move = (id: string, dir: -1 | 1) => {
    const ids = active.map((p) => p.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    call('/admin/reorder', { method: 'POST', body: { ids } }).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <div className="font-medium">
            {active.length} sites · last scan {timeAgo(data.lastRun)}
          </div>
          <div className="text-stone-500 dark:text-stone-400">
            New subdomains on taptheash.us are added automatically every hour.
          </div>
        </div>
        <button
          className={btnGhost}
          disabled={scanning}
          onClick={async () => {
            setScanning(true);
            await call('/admin/scan', { method: 'POST' }).catch(() => {});
            setScanning(false);
          }}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} aria-hidden>
            <path d="M15.31 4.69A7 7 0 0 0 3.07 9H1l3 3 3-3H5.1a5 5 0 0 1 8.79-2.9l1.42-1.41ZM16 8l-3 3h1.9a5 5 0 0 1-8.79 2.9l-1.42 1.41A7 7 0 0 0 16.93 11H19l-3-3Z" />
          </svg>
          {scanning ? 'Scanning…' : 'Scan now'}
        </button>
      </Card>

      {data.lastError && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <b>Last scan had a problem:</b> {data.lastError}
        </div>
      )}
      {err && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{err}</div>}

      <ul className="space-y-3">
        {active.map((p, i) => (
          <Row
            key={p.id}
            p={p}
            first={i === 0}
            last={i === active.length - 1}
            onMove={(d) => move(p.id, d)}
            onSave={(patch) => call(`/admin/projects/${encodeURIComponent(p.id)}`, { method: 'PATCH', body: patch })}
            onDelete={() => call(`/admin/projects/${encodeURIComponent(p.id)}`, { method: 'DELETE' })}
          />
        ))}
      </ul>

      <AddLink onAdd={(body) => call('/admin/projects', { method: 'POST', body })} />

      {gone.length > 0 && (
        <div>
          <button className="text-sm text-stone-500 hover:text-ember-600" onClick={() => setShowGone(!showGone)}>
            {showGone ? '▾' : '▸'} {gone.length} no longer in DNS (hidden from the start page)
          </button>
          {showGone && (
            <ul className="mt-3 space-y-2">
              {gone.map((p) => (
                <li key={p.id} className="flex items-center justify-between rounded-xl border border-dashed border-stone-300 px-4 py-3 text-sm dark:border-stone-700">
                  <span>
                    <b>{p.name}</b> <span className="text-stone-500">· {p.host} · last seen {timeAgo(p.lastSeen)}</span>
                  </span>
                  <button
                    className="text-red-600 hover:underline"
                    onClick={() => call(`/admin/projects/${encodeURIComponent(p.id)}`, { method: 'DELETE' }).catch(() => {})}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface RowProps {
  p: AdminProject;
  first: boolean;
  last: boolean;
  onMove: (dir: -1 | 1) => void;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => Promise<void>;
}

function Row({ p, first, last, onMove, onSave, onDelete }: RowProps) {
  const [name, setName] = useState(p.custom.name ?? '');
  const [desc, setDesc] = useState(p.custom.description ?? '');
  const [url, setUrl] = useState(p.url);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Pick up server changes (e.g. after a scan) when not mid-edit.
  useEffect(() => {
    setName(p.custom.name ?? '');
    setDesc(p.custom.description ?? '');
    setUrl(p.url);
  }, [p.custom.name, p.custom.description, p.url]);

  const dirty =
    name !== (p.custom.name ?? '') || desc !== (p.custom.description ?? '') || (p.source === 'manual' && url !== p.url);

  const save = async () => {
    setSaving(true);
    try {
      const patch: Record<string, unknown> = { name, description: desc };
      if (p.source === 'manual' && url !== p.url) patch.url = url;
      await onSave(patch);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      /* error shown above */
    } finally {
      setSaving(false);
    }
  };

  const fallbackName = p.auto.title ?? p.name;
  const fallbackDesc = p.auto.description ?? 'No description found on the site — write one here';

  return (
    <li className={`rounded-2xl border bg-white/80 p-4 shadow-sm backdrop-blur transition dark:bg-stone-900/70 ${p.hidden ? 'border-dashed border-stone-300 opacity-60 dark:border-stone-700' : 'border-stone-200/80 dark:border-stone-800'}`}>
      <div className="flex gap-4">
        <div className="flex flex-col items-center gap-1">
          <SiteIcon url={p.url} name={p.name} size={36} />
          <div className="mt-1 flex flex-col">
            <button aria-label="Move up" disabled={first} onClick={() => onMove(-1)} className="rounded px-1 text-stone-400 hover:text-ember-600 disabled:opacity-30">
              ▲
            </button>
            <button aria-label="Move down" disabled={last} onClick={() => onMove(1)} className="rounded px-1 text-stone-400 hover:text-ember-600 disabled:opacity-30">
              ▼
            </button>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <StatusDot status={p.auto.status} />
            <a href={p.url} target="_blank" rel="noreferrer" className="truncate hover:text-ember-600">
              {p.host}
            </a>
            {p.source === 'manual' && <Badge>Added by hand</Badge>}
            {p.hidden && <Badge>Hidden</Badge>}
            {typeof p.auto.status === 'number' && p.auto.status >= 400 && <Badge>HTTP {p.auto.status}</Badge>}
            {p.auto.status === 'unreachable' && <Badge>Unreachable</Badge>}
          </div>

          {p.source === 'manual' && (
            <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL" />
          )}
          <input
            className={`${input} font-medium`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={fallbackName}
            aria-label="Name"
          />
          <textarea
            className={`${input} min-h-[64px] resize-y`}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder={fallbackDesc}
            aria-label="Description"
            rows={2}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-stone-400">Leave blank to use what the site itself says.</p>
            <div className="flex items-center gap-2">
              {p.source === 'manual' && (
                <button className={`${btn} text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40`} onClick={() => onDelete().catch(() => {})}>
                  Delete
                </button>
              )}
              <button className={btnGhost} onClick={() => onSave({ hidden: !p.hidden }).catch(() => {})}>
                {p.hidden ? 'Show' : 'Hide'}
              </button>
              <button className={btnPrimary} disabled={!dirty || saving} onClick={save}>
                {saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">{children}</span>;
}

function AddLink({ onAdd }: { onAdd: (b: { url: string; name: string; description: string }) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  if (!open) {
    return (
      <button className="text-sm text-stone-500 hover:text-ember-600" onClick={() => setOpen(true)}>
        + Add a link that isn't a taptheash.us subdomain
      </button>
    );
  }
  return (
    <Card>
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onAdd({ url, name, description });
            setUrl('');
            setName('');
            setDescription('');
            setOpen(false);
          } catch {
            /* error shown above */
          }
        }}
      >
        <div className="text-sm font-medium">Add a link</div>
        <input className={input} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required />
        <input className={input} placeholder="Name (optional — read from the site)" value={name} onChange={(e) => setName(e.target.value)} />
        <textarea className={input} placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button className={btnPrimary}>Add</button>
        </div>
      </form>
    </Card>
  );
}
