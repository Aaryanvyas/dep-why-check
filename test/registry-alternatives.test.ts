import { describe, expect, it } from 'vitest';
import { getAlternativeSuggestion } from '../src/analyzers/alternatives.js';
import { fetchRegistryInfo, fetchVulnerabilities } from '../src/analyzers/registry.js';

describe('alternatives', () => {
  it('marks fs.glob as Node 22+', () => {
    const alt = getAlternativeSuggestion('glob');
    expect(alt).toBeDefined();
    expect(alt!.alternative).toContain('fs.glob');
    expect(alt!.minNodeVersion).toBe('22');
  });

  it('returns undefined for unknown packages', () => {
    expect(getAlternativeSuggestion('some-random-pkg')).toBeUndefined();
  });
});

describe('registry and OSV lookups', () => {
  it('skips lookups cleanly in offline mode', async () => {
    const reg = await fetchRegistryInfo('lodash', '4.17.21', { offline: true });
    const osv = await fetchVulnerabilities('lodash', '4.17.21', { offline: true });
    expect(reg.skippedReason).toBe('offline mode');
    expect(osv.skippedReason).toBe('offline mode');
    expect(osv.vulnerabilities).toEqual([]);
  });

  it('parses npm registry metadata and OSV vulnerabilities', async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('registry.npmjs.org')) {
        return new Response(
          JSON.stringify({
            'dist-tags': { latest: '4.17.21' },
            time: { '4.17.21': '2021-02-20T15:42:16.891Z' },
            versions: { '4.17.21': {} },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          vulns: [
            {
              id: 'GHSA-xxxx-yyyy-zzzz',
              summary: 'Prototype pollution',
              database_specific: { severity: 'HIGH' },
              references: [{ type: 'ADVISORY', url: 'https://github.com/advisories/GHSA-xxxx-yyyy-zzzz' }],
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const reg = await fetchRegistryInfo('lodash', '4.17.21', { fetchFn: mockFetch });
    expect(reg.latestVersion).toBe('4.17.21');
    expect(reg.lastPublishDate).toBe('2021-02-20T15:42:16.891Z');
    expect(reg.skippedReason).toBeUndefined();

    const osv = await fetchVulnerabilities('lodash', '4.17.21', { fetchFn: mockFetch });
    expect(osv.vulnerabilities).toHaveLength(1);
    expect(osv.vulnerabilities[0].id).toBe('GHSA-xxxx-yyyy-zzzz');
    expect(osv.vulnerabilities[0].severity).toBe('HIGH');
  });

  it('returns skippedReason when network fails', async () => {
    const failingFetch = (async () => {
      throw new Error('ENOTFOUND');
    }) as unknown as typeof fetch;

    const reg = await fetchRegistryInfo('lodash', '4.17.21', { fetchFn: failingFetch });
    const osv = await fetchVulnerabilities('lodash', '4.17.21', { fetchFn: failingFetch });
    expect(reg.skippedReason).toBe('ENOTFOUND');
    expect(osv.skippedReason).toBe('ENOTFOUND');
  });
});

