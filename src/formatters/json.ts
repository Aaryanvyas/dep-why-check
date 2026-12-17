import type { PackageReport } from '../types.js';

/**
 * Format a `PackageReport` as pretty-printed JSON.
 */
export function formatJson(report: PackageReport): string {
  return JSON.stringify(report, null, 2);
}

