import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DependencyEdge, DependencyKind, LockfileGraph, LockfileNode } from '../types.js';

interface NpmLockPackageEntry {
  name?: string;
  version?: string;
  dev?: boolean;
  optional?: boolean;
  peer?: boolean;
  link?: boolean;
  resolved?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

interface NpmLockfileRaw {
  name?: string;
  version?: string;
  lockfileVersion?: number;
  packages?: Record<string, NpmLockPackageEntry>;
}

/**
 * Extract the package name from a lockfile `packages` key.
 * Examples:
 * - "node_modules/lodash" -> "lodash"
 * - "node_modules/@babel/core" -> "@babel/core"
 * - "node_modules/a/node_modules/@scope/b" -> "@scope/b"
 */
export function extractPackageNameFromPath(nodeId: string): string {
  const marker = 'node_modules/';
  const idx = nodeId.lastIndexOf(marker);
  if (idx === -1) {
    return nodeId;
  }
  return nodeId.slice(idx + marker.length);
}

/**
 * Resolve a dependency name from a parent node ID by walking up `node_modules` directories,
 * matching Node/npm's hoisted nearest-ancestor resolution algorithm (including workspace links).
 */
export function resolveNpmDependency(
  parentId: string,
  depName: string,
  nodes: Map<string, LockfileNode>,
  linkMap: Map<string, string> = new Map(),
): string | undefined {
  const lookup = (candidate: string): string | undefined => {
    const target = linkMap.get(candidate) ?? candidate;
    return nodes.has(target) ? target : undefined;
  };

  if (parentId === '') {
    return lookup(`node_modules/${depName}`);
  }

  let current = parentId;
  while (current.length > 0) {
    const found = lookup(`${current}/node_modules/${depName}`);
    if (found) return found;

    const lastNm = current.lastIndexOf('/node_modules/');
    if (lastNm !== -1) {
      current = current.slice(0, lastNm);
    } else {
      current = '';
    }
  }

  return lookup(`node_modules/${depName}`);
}

/**
 * Parse a `package-lock.json` (v2 or v3) object into a normalized `LockfileGraph`.
 */
export function parseNpmLockfile(
  rawLockfile: unknown,
  rootManifest?: { name?: string; version?: string },
): LockfileGraph {
  const raw = rawLockfile as NpmLockfileRaw;
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid package-lock.json: expected a JSON object.');
  }

  const lockfileVersion = raw.lockfileVersion ?? 0;
  if (lockfileVersion < 2) {
    throw new Error(
      `Unsupported package-lock.json lockfileVersion (${lockfileVersion}). Only v2 and v3 are supported in this release.`,
    );
  }

  if (!raw.packages || typeof raw.packages !== 'object') {
    throw new Error('Invalid package-lock.json: missing "packages" map.');
  }

  const nodes = new Map<string, LockfileNode>();
  const byName = new Map<string, string[]>();
  const linkMap = new Map<string, string>();
  const workspaceNodeIds: string[] = [];

  const rootEntry = raw.packages[''] ?? {};
  const rootName = rootEntry.name ?? raw.name ?? rootManifest?.name ?? 'root';
  const rootVersion = rootEntry.version ?? raw.version ?? rootManifest?.version ?? '0.0.0';

  const indexByName = (key: string, nodeId: string) => {
    const list = byName.get(key) ?? [];
    if (!list.includes(nodeId)) {
      list.push(nodeId);
      byName.set(key, list);
    }
  };

  // First pass: collect workspace symlinks and create all real nodes
  for (const [nodeId, entry] of Object.entries(raw.packages)) {
    if (!entry || typeof entry !== 'object') continue;

    if (entry.link) {
      if (entry.resolved) {
        linkMap.set(nodeId, entry.resolved);
      }
      continue;
    }

    const isRoot = nodeId === '';
    const pathName = isRoot ? rootName : extractPackageNameFromPath(nodeId);
    const name = isRoot ? rootName : (entry.name ?? pathName);
    const alias = !isRoot && nodeId.includes('node_modules/') && pathName !== name ? pathName : undefined;
    const version = isRoot ? rootVersion : (entry.version ?? '0.0.0');

    nodes.set(nodeId, {
      id: nodeId,
      name,
      alias,
      version,
      dev: entry.dev,
      optional: entry.optional,
      peer: entry.peer,
      edges: [],
    });

    if (!isRoot) {
      indexByName(name, nodeId);
      if (alias) {
        indexByName(alias, nodeId);
      }
      // Track workspace package directories (entries outside node_modules/)
      if (!nodeId.includes('node_modules/')) {
        workspaceNodeIds.push(nodeId);
      }
    }
  }

  // Second pass: resolve dependency edges
  for (const [nodeId, entry] of Object.entries(raw.packages)) {
    const node = nodes.get(nodeId);
    if (!node || !entry || entry.link) continue;

    const seenDeps = new Set<string>();
    const addEdges = (deps: Record<string, string> | undefined, kind: DependencyKind) => {
      if (!deps) return;
      for (const [depName, versionRange] of Object.entries(deps)) {
        if (seenDeps.has(depName)) continue;
        const targetId = resolveNpmDependency(nodeId, depName, nodes, linkMap);
        if (targetId) {
          seenDeps.add(depName);
          const edge: DependencyEdge = {
            name: depName,
            targetId,
            kind,
            versionRange,
          };
          node.edges.push(edge);
        }
      }
    };

    // Order of precedence if a package appears in multiple sections
    addEdges(entry.dependencies, 'prod');
    addEdges(entry.optionalDependencies, 'optional');
    addEdges(entry.peerDependencies, 'peer');
    if (nodeId === '') {
      addEdges(entry.devDependencies, 'dev');
      // Connect root to workspace packages so transitive chains traverse workspaces
      for (const wsId of workspaceNodeIds) {
        const wsNode = nodes.get(wsId);
        if (wsNode && !seenDeps.has(wsNode.name)) {
          seenDeps.add(wsNode.name);
          node.edges.push({
            name: wsNode.name,
            targetId: wsId,
            kind: 'prod',
          });
        }
      }
    }
  }

  return {
    lockfileType: 'npm',
    lockfileVersion,
    rootName,
    rootVersion,
    nodes,
    byName,
  };
}

/**
 * Load and parse `package-lock.json` (and optional `package.json`) from a project directory.
 */
export async function loadNpmLockfile(cwd: string): Promise<LockfileGraph> {
  const lockfilePath = path.join(cwd, 'package-lock.json');
  let rawLockText: string;
  try {
    rawLockText = await readFile(lockfilePath, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      throw new Error(
        `No package-lock.json found in ${cwd}. Currently only npm lockfiles (v2/v3) are supported.`,
      );
    }
    throw err;
  }

  let rootManifest: { name?: string; version?: string } | undefined;
  try {
    const pkgText = await readFile(path.join(cwd, 'package.json'), 'utf8');
    rootManifest = JSON.parse(pkgText) as { name?: string; version?: string };
  } catch {
    // package.json is optional if lockfile already has root name/version
  }

  const parsed = JSON.parse(rawLockText) as unknown;
  return parseNpmLockfile(parsed, rootManifest);
}
