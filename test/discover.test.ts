import { describe, expect, it } from 'vitest';
import { isListableHost, mergeScan, parsePage } from '../worker/discover';
import { publicList } from '../worker/store';
import type { State } from '../worker/types';

const zone = 'taptheash.us';
const ex = new Set(['start.taptheash.us', 'www.taptheash.us']);

describe('isListableHost', () => {
  it('keeps real subdomains and the apex', () => {
    expect(isListableHost('vault.taptheash.us', zone, ex)).toBe(true);
    expect(isListableHost('taptheash.us', zone, ex)).toBe(true);
  });
  it('drops excluded, service, wildcard and foreign names', () => {
    expect(isListableHost('start.taptheash.us', zone, ex)).toBe(false);
    expect(isListableHost('_dmarc.taptheash.us', zone, ex)).toBe(false);
    expect(isListableHost('sel._domainkey.taptheash.us', zone, ex)).toBe(false);
    expect(isListableHost('*.taptheash.us', zone, ex)).toBe(false);
    expect(isListableHost('example.com', zone, ex)).toBe(false);
    expect(isListableHost('nottaptheash.us', zone, ex)).toBe(false);
  });
});

describe('parsePage', () => {
  it('prefers og:site_name and meta description, decodes entities', () => {
    const html = `<html><head><title>Ignored</title>
      <meta property="og:site_name" content="Vault">
      <meta content="Notes &amp; lists, built to last." name="description"></head></html>`;
    expect(parsePage(html)).toEqual({ title: 'Vault', description: 'Notes & lists, built to last.' });
  });
  it('falls back to <title> and og:description', () => {
    const html = `<title>
      Doug's   List </title><meta property='og:description' content='Classifieds'>`;
    expect(parsePage(html)).toEqual({ title: "Doug's List", description: 'Classifieds' });
  });
  it('handles pages with nothing', () => {
    expect(parsePage('<html></html>')).toEqual({ title: undefined, description: undefined });
  });
});

describe('mergeScan', () => {
  const t0 = '2026-11-01T00:00:00.000Z';
  const t1 = '2026-11-02T00:00:00.000Z';

  it('adds new hosts, keeps edits, marks vanished hosts gone, revives returning ones', () => {
    let s: State = { projects: {} };
    s = mergeScan(
      s,
      ['vault.taptheash.us', 'old.taptheash.us'],
      new Map([
        ['vault.taptheash.us', { title: 'Vault', description: 'auto', status: 200 }],
        ['old.taptheash.us', { title: 'Old', status: 200 }]
      ]),
      t0
    );
    expect(Object.keys(s.projects)).toHaveLength(2);

    s.projects['vault.taptheash.us']!.custom.description = 'My words';
    s = mergeScan(
      s,
      ['vault.taptheash.us', 'tradeup.taptheash.us'],
      new Map([
        ['vault.taptheash.us', { title: 'Vault 2', description: 'auto2', status: 200 }],
        ['tradeup.taptheash.us', { title: 'Trade-up', status: 200 }]
      ]),
      t1
    );
    const v = s.projects['vault.taptheash.us']!;
    expect(v.custom.description).toBe('My words');
    expect(v.auto.title).toBe('Vault 2');
    expect(v.firstSeen).toBe(t0);
    expect(s.projects['old.taptheash.us']!.gone).toBe(true);
    expect(s.projects['tradeup.taptheash.us']!.firstSeen).toBe(t1);

    const pub = publicList(s, zone);
    expect(pub.map((p) => p.host)).toEqual(['tradeup.taptheash.us', 'vault.taptheash.us']);
    expect(pub.find((p) => p.host === 'vault.taptheash.us')!.description).toBe('My words');

    s = mergeScan(s, ['old.taptheash.us'], new Map(), t1);
    expect(s.projects['old.taptheash.us']!.gone).toBe(false);
  });

  it('keeps the last good title when a site is briefly down', () => {
    let s = mergeScan({ projects: {} }, ['a.taptheash.us'], new Map([['a.taptheash.us', { title: 'A', status: 200 }]]), t0);
    s = mergeScan(s, ['a.taptheash.us'], new Map([['a.taptheash.us', { status: 'unreachable' as const }]]), t1);
    expect(s.projects['a.taptheash.us']!.auto).toMatchObject({ title: 'A', status: 'unreachable' });
  });

  it('never marks hand-added links gone', () => {
    const s: State = {
      projects: {
        'manual-1': {
          id: 'manual-1', url: 'https://github.com/taptheash', source: 'manual', auto: {}, custom: { name: 'GitHub' },
          hidden: false, firstSeen: t0, lastSeen: t0, gone: false
        }
      }
    };
    expect(mergeScan(s, [], new Map(), t1).projects['manual-1']!.gone).toBe(false);
  });

  it('uses a tidy subdomain name when the site has no title', () => {
    const s = mergeScan({ projects: {} }, ['fantasy-portal.taptheash.us'], new Map(), t0);
    expect(publicList(s, zone)[0]!.name).toBe('Fantasy Portal');
  });
});
