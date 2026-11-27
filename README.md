# start.taptheash.us

A self-updating start page listing every taptheash.us project, with a short description and a link.

## How it works

- **One Cloudflare Worker** (`start`) serves the React + Tailwind app and the API under `/api/*`.
- **Every hour** (cron) it asks the Cloudflare API for the taptheash.us zone's DNS records (A / AAAA / CNAME) and Worker custom domains. Every hostname it finds is a project.
- It then **visits each site** and reads its `og:site_name` / `<title>` and `meta description`, which become the default name and description.
- **Your edits always win.** At `/admin` you can rename, describe, hide, reorder, or add links that aren't subdomains. Clear a field to go back to what the site says.
- A subdomain removed from DNS drops off the start page and stays in a "no longer in DNS" list on `/admin` until you remove it.
- Data lives in the `start-projects` KV namespace (one `state` key).

Hidden by default: `start.` and `www.` (see `EXCLUDE_HOSTS` in `wrangler.jsonc`), plus `_service` records and wildcards.

## Secrets (Cloudflare dashboard → Workers → start → Settings → Variables and Secrets)

| Name | What |
| --- | --- |
| `CF_API_TOKEN` | Read-only API token: **Zone › Zone › Read**, **Zone › DNS › Read**, **Account › Workers Scripts › Read**, scoped to taptheash.us |
| `ADMIN_PASSWORD` | Password for `/admin` |

## Deploys

Workers Builds deploys `main` automatically (build command `npm run build`, deploy command `npx wrangler deploy`), same as Vault.

## Local dev

```sh
npm install
printf 'ADMIN_PASSWORD=dev\nCF_API_TOKEN=...\n' > .dev.vars
npm run build && npm run dev:worker   # http://localhost:8787
npm run check                          # typecheck + tests
```
