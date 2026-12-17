import type { LockfileGraph } from '../types.js';
import { loadNpmLockfile } from './npm.js';

export { parseNpmLockfile, loadNpmLockfile, extractPackageNameFromPath, resolveNpmDependency } from './npm.js';

/**
 * Discover and load the project's lockfile.
 * Currently supports npm (`package-lock.json` v2/v3); pnpm and yarn are planned.
 */
export async function loadLockfile(cwd: string): Promise<LockfileGraph> {
  return loadNpmLockfile(cwd);
}

