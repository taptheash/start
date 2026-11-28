import { useState } from 'react';
import { isUp, type PublicProject } from './api';

const palette = ['#f26b16', '#0ea5e9', '#22c55e', '#a855f7', '#eab308', '#ef4444', '#14b8a6', '#ec4899'];

function colorFor(s: string): string {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length] ?? palette[0]!;
}

/** The site's own favicon, falling back to a coloured monogram. */
/** Icons come through our own /api/icon proxy so a password-protected site
 *  can't trigger a browser login prompt. */
export function SiteIcon({ id, name, size = 40 }: { id: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (failed) {
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-xl font-semibold text-white"
        style={{ ...style, background: colorFor(name), fontSize: size * 0.42 }}
        aria-hidden
      >
        {name.trim().charAt(0).toUpperCase() || '?'}
      </div>
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-xl bg-white ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700"
      style={style}
    >
      <img
        src={`/api/icon/${encodeURIComponent(id)}`}
        alt=""
        className="rounded"
        style={{ width: size * 0.6, height: size * 0.6 }}
        onError={() => setFailed(true)}
        loading="lazy"
      />
    </div>
  );
}

export function StatusDot({ status }: { status: PublicProject['status'] }) {
  const up = isUp(status);
  if (up === undefined) return null;
  const label = up ? 'Online' : status === 'unreachable' ? 'Unreachable' : `Error ${status}`;
  return (
    <span className="relative flex h-2.5 w-2.5" title={label} aria-label={label}>
      {up && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-40" />}
      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${up ? 'bg-emerald-500' : 'bg-red-500'}`} />
    </span>
  );
}

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <a href="/" className="inline-flex items-center gap-2.5 text-stone-900 dark:text-stone-100">
      <img src="/favicon.svg" alt="" className={small ? 'h-7 w-7' : 'h-9 w-9'} />
      <span className={`font-semibold tracking-tight ${small ? 'text-base' : 'text-xl'}`}>
        taptheash<span className="text-ember-500">.us</span>
      </span>
    </a>
  );
}
