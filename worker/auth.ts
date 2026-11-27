import type { Env } from './types';

export const COOKIE = 'start_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const enc = new TextEncoder();

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode('start-session:' + secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Constant-time string compare (hash both first so lengths don't leak). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b))
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Session token = "<expiry>.<signature>". Signed with the admin password, so
 *  changing the password logs out every session. */
export async function makeSession(env: Env, now = Date.now()): Promise<{ token: string; maxAge: number }> {
  const exp = String(Math.floor(now / 1000) + MAX_AGE);
  return { token: `${exp}.${await hmac(env.ADMIN_PASSWORD ?? '', exp)}`, maxAge: MAX_AGE };
}

export async function checkSession(env: Env, token: string | undefined, now = Date.now()): Promise<boolean> {
  if (!token || !env.ADMIN_PASSWORD) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < now) return false;
  return safeEqual(sig, await hmac(env.ADMIN_PASSWORD, exp));
}
