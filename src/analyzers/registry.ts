import type { RegistryInfo, VulnerabilityInfo, VulnerabilityResult } from '../types.js';

export type FetchLike = typeof fetch;

const DEFAULT_TIMEOUT_MS = 2500;

interface NpmPackument {
  'dist-tags'?: { latest?: string };
  time?: Record<string, string>;
  versions?: Record<string, { deprecated?: string }>;
}

interface OsvResponse {
  vulns?: Array<{
    id: string;
    summary?: string;
    details?: string;
    severity?: Array<{ type: string; score: string }>;
    database_specific?: { severity?: string };
    references?: Array<{ type: string; url: string }>;
  }>;
}

function formatErrorReason(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return 'request timed out';
    }
    return err.message;
  }
  return String(err);
}

/**
 * Fetch package maintenance & publish metadata from the npm registry.
 * Never throws; returns `skippedReason` if offline or if the request fails.
 */
export async function fetchRegistryInfo(
  packageName: string,
  installedVersion: string,
  options: { offline?: boolean; timeoutMs?: number; fetchFn?: FetchLike } = {},
): Promise<RegistryInfo> {
  if (options.offline) {
    return { skippedReason: 'offline mode' };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = `https://registry.npmjs.org/${encodeURIComponent(packageName)}`;

  try {
    const res = await fetchFn(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return { skippedReason: `HTTP ${res.status}` };
    }

    const data = (await res.json()) as NpmPackument;
    const latestVersion = data['dist-tags']?.latest;
    const lastPublishDate =
      data.time?.[installedVersion] ??
      (latestVersion ? data.time?.[latestVersion] : undefined) ??
      data.time?.modified;
    const deprecated = data.versions?.[installedVersion]?.deprecated;

    return {
      latestVersion,
      lastPublishDate,
      deprecated,
    };
  } catch (err) {
    return { skippedReason: formatErrorReason(err) };
  }
}

/**
 * Query OSV (https://api.osv.dev/v1/query) for known vulnerabilities affecting `packageName@installedVersion`.
 * Never throws; returns `skippedReason` if offline or if the request fails.
 */
export async function fetchVulnerabilities(
  packageName: string,
  installedVersion: string,
  options: { offline?: boolean; timeoutMs?: number; fetchFn?: FetchLike } = {},
): Promise<VulnerabilityResult> {
  if (options.offline) {
    return { vulnerabilities: [], skippedReason: 'offline mode' };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const res = await fetchFn('https://api.osv.dev/v1/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        package: { name: packageName, ecosystem: 'npm' },
        version: installedVersion,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return { vulnerabilities: [], skippedReason: `HTTP ${res.status}` };
    }

    const data = (await res.json()) as OsvResponse;
    const vulnerabilities: VulnerabilityInfo[] = (data.vulns ?? []).map((v) => {
      const severity =
        v.database_specific?.severity ??
        v.severity?.[0]?.score;
      const advisoryUrl =
        v.references?.find((r) => r.type === 'ADVISORY')?.url ??
        v.references?.[0]?.url ??
        `https://osv.dev/vulnerability/${v.id}`;

      return {
        id: v.id,
        summary: v.summary ?? v.details?.slice(0, 120),
        severity,
        url: advisoryUrl,
      };
    });

    return { vulnerabilities };
  } catch (err) {
    return { vulnerabilities: [], skippedReason: formatErrorReason(err) };
  }
}

