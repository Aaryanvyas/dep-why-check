import { access, lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { InstalledInstance, SizeInfo } from '../types.js';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return unitIdx === 0 ? `${value} B` : `${value.toFixed(1)} ${units[unitIdx]}`;
}

async function dirExists(dirPath: string): Promise<boolean> {
  try {
    await access(dirPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sum file sizes in a package directory, skipping any nested `node_modules`
 * so nested dependencies are not double-counted.
 */
async function getDirSizeBytes(dirPath: string): Promise<number> {
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }

  let total = 0;
  for (const entry of entries) {
    if (entry.name === 'node_modules') continue;
    const fullPath = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await getDirSizeBytes(fullPath);
    } else if (entry.isFile()) {
      try {
        const st = await lstat(fullPath);
        total += st.size;
      } catch {
        // Ignore unreadable files
      }
    }
  }
  return total;
}

/**
 * Calculate on-disk size in `node_modules` for all installed instances of a package.
 */
export async function analyzeSize(cwd: string, instances: InstalledInstance[]): Promise<SizeInfo> {
  const byInstance: Array<{ nodeId: string; version: string; bytes: number; exists: boolean }> = [];
  let totalBytes = 0;
  let anyExists = false;

  for (const inst of instances) {
    // nodeId uses POSIX "/" segments; split explicitly instead of path.join(cwd, nodeId)
    const segments = inst.nodeId.split('/').filter(Boolean);
    const pkgDir = path.resolve(cwd, ...segments);
    const exists = await dirExists(pkgDir);
    if (exists) anyExists = true;
    const bytes = exists ? await getDirSizeBytes(pkgDir) : 0;
    byInstance.push({ nodeId: inst.nodeId, version: inst.version, bytes, exists });
    totalBytes += bytes;
  }

  return {
    bytes: totalBytes,
    formatted: anyExists ? formatBytes(totalBytes) : 'not on disk',
    installedOnDisk: anyExists,
    byInstance,
  };
}
