import { access } from 'node:fs/promises';
import path from 'node:path';
import type { LockfileGraph } from '../types.js';
import { loadNpmLockfile } from './npm.js';
import { loadPnpmLockfile } from './pnpm.js';

export { parseNpmLockfile, loadNpmLockfile, extractPackageNameFromPath, resolveNpmDependency } from './npm.js';
export {
  parsePnpmYaml,
  parsePnpmLockfile,
  loadPnpmLockfile,
  parsePnpmPackageKey,
  parsePnpmNpmAlias,
  stripPnpmPeerSuffix,
} from './pnpm.js';

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Discover and load the project's lockfile.
 * Supports npm (`package-lock.json` v2/v3) and pnpm (`pnpm-lock.yaml` v5/v6/v9).
 */
export async function loadLockfile(cwd: string): Promise<LockfileGraph> {
  if (await fileExists(path.join(cwd, 'package-lock.json'))) {
    return loadNpmLockfile(cwd);
  }
  if (await fileExists(path.join(cwd, 'pnpm-lock.yaml'))) {
    return loadPnpmLockfile(cwd);
  }
  throw new Error(
    `No supported lockfile (package-lock.json or pnpm-lock.yaml) found in ${cwd}.`,
  );
}

