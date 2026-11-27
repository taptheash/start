import { useEffect, useMemo, useRef, useState } from 'react';
import { api, timeAgo, type PublicProject } from './api';
import { Brand, SiteIcon, StatusDot } from './ui';

const NEW_DAYS = 7;

export default function App() {
  const [projects, setProjects] = useState<PublicProject[] | null>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ projects: PublicProject[]; lastRun: string | null }>('/projects')
      .then((d) => {
        setProjects(d.projects);
        setLastRun(d.lastRun);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  // "/" focuses search; Enter on a single match opens it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== search.current) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shown = useMemo(() => {
    if (!projects) return [];
    const t = q.trim().toLowerCase();
    if (!t) return projects;
    return projects.filter((p) => `${p.name} ${p.host} ${p.description}`.toLowerCase().includes(t));
  }, [projects, q]);

  return (
    <div className="app-bg min-h-screen text-stone-800 dark:text-stone-200">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <header className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Brand />
            <p className="mt-3 text-stone-500 dark:text-stone-400">
              Everything running on taptheash.us
              {projects && projects.length > 0 && (
                <span className="text-stone-400 dark:text-stone-500"> · {projects.length} projects</span>
              )}
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && shown.length === 1 && shown[0]) window.location.href = shown[0].url;
                if (e.key === 'Escape') setQ('');
              }}
              placeholder="Search projects"
              aria-label="Search projects"
              className="w-full rounded-xl border border-stone-200 bg-white/80 px-4 py-2.5 pr-10 text-sm shadow-sm outline-none backdrop-blur transition placeholder:text-stone-400 focus:border-ember-400 focus:ring-4 focus:ring-ember-500/15 dark:border-stone-800 dark:bg-stone-900/70"
            />
            <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-stone-200 px-1.5 text-xs text-stone-400 dark:border-stone-700">
              /
            </kbd>
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            Couldn't load projects: {error}
          </div>
        )}

        {!projects && !error && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-2xl bg-stone-200/60 dark:bg-stone-800/50" />
            ))}
          </div>
        )}

        {projects && projects.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 p-10 text-center text-stone-500 dark:border-stone-700">
            No projects found yet. The first scan runs within the hour — or{' '}
            <a href="/admin" className="text-ember-600 underline-offset-2 hover:underline">
              run one now
            </a>
            .
          </div>
        )}

        {projects && projects.length > 0 && shown.length === 0 && (
          <p className="py-10 text-center text-stone-500">Nothing matches “{q}”.</p>
        )}

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const isNew = Date.now() - Date.parse(p.firstSeen) < NEW_DAYS * 86400 * 1000;
            return (
              <li key={p.id}>
                <a
                  href={p.url}
                  className="group flex h-full flex-col rounded-2xl border border-stone-200/80 bg-white/75 p-5 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-ember-300 hover:shadow-lg hover:shadow-ember-500/5 focus:outline-none focus-visible:ring-4 focus-visible:ring-ember-500/25 dark:border-stone-800 dark:bg-stone-900/60 dark:hover:border-ember-700"
                >
                  <div className="flex items-start gap-3.5">
                    <SiteIcon url={p.url} name={p.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate font-semibold text-stone-900 dark:text-stone-50">{p.name}</h2>
                        {isNew && (
                          <span className="rounded-full bg-ember-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ember-700 dark:bg-ember-950 dark:text-ember-300">
                            New
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <StatusDot status={p.status} />
                        <span className="truncate">{p.host}</span>
                      </div>
                    </div>
                    <svg
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      className="h-4 w-4 text-stone-300 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ember-500 dark:text-stone-600"
                      aria-hidden
                    >
                      <path d="M5.5 4.5a1 1 0 0 0 0 2h6.09l-7.3 7.29a1 1 0 1 0 1.42 1.42l7.29-7.3v6.09a1 1 0 1 0 2 0v-8.5a1 1 0 0 0-1-1h-8.5Z" />
                    </svg>
                  </div>
                  <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    {p.description || <span className="italic text-stone-400 dark:text-stone-500">No description yet</span>}
                  </p>
                </a>
              </li>
            );
          })}
        </ul>

        <footer className="mt-14 flex items-center justify-between border-t border-stone-200 pt-6 text-xs text-stone-400 dark:border-stone-800 dark:text-stone-500">
          <span>Updates itself hourly · last scan {timeAgo(lastRun)}</span>
          <a href="/admin" className="hover:text-ember-600">
            Edit
          </a>
        </footer>
      </div>
    </div>
  );
}
