import { app } from './app';
import { scan } from './discover';
import { loadState, saveState } from './store';
import type { Env } from './types';

export default {
  fetch: app.fetch,

  // Hourly: re-scan the zone so new subdomains appear and descriptions stay fresh.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const next = await scan(env, await loadState(env));
        await saveState(env, next);
        if (next.lastError) console.error('scan failed:', next.lastError);
      })()
    );
  }
} satisfies ExportedHandler<Env>;
