import { describe, expect, it } from 'vitest';
import { checkSession, makeSession } from '../worker/auth';
import type { Env } from '../worker/types';

const env = { ADMIN_PASSWORD: 'hunter2' } as Env;

describe('sessions', () => {
  it('accepts a fresh token and rejects tampering, expiry and password change', async () => {
    const { token } = await makeSession(env);
    expect(await checkSession(env, token)).toBe(true);
    expect(await checkSession(env, token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')))).toBe(false);
    expect(await checkSession(env, token, Date.now() + 31 * 86400 * 1000)).toBe(false);
    expect(await checkSession({ ADMIN_PASSWORD: 'new' } as Env, token)).toBe(false);
    expect(await checkSession(env, undefined)).toBe(false);
    expect(await checkSession(env, 'garbage')).toBe(false);
  });
});
