import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyzeGraph } from '../src/analyzers/graph.js';
import { loadLockfile, parseNpmLockfile } from '../src/lockfile/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const expressDir = path.join(__dirname, 'fixtures', 'express-app');
const reactPeerDir = path.join(__dirname, 'fixtures', 'react-peer-app');
const workspacesDir = path.join(__dirname, 'fixtures', 'workspaces-app');

describe('lockfile + graph analyzer (real fixtures)', () => {
  it('traces transitive dependency chains back to root in express-app', async () => {
    const graph = await loadLockfile(expressDir);
    const analysis = analyzeGraph(graph, 'debug');

    expect(analysis.found).toBe(true);
    expect(analysis.instances).toHaveLength(1);
    expect(analysis.instances[0].isDirect).toBe(false);
    expect(analysis.instances[0].shortestChain.steps.map((s) => s.name)).toEqual([
      'express-app',
      'express',
      'debug',
    ]);
    expect(analysis.blastRadius.affectedRootDeps).toContain('express');
  });

  it('computes blast radius per instance for duplicate versions and npm: aliases in express-app', async () => {
    const graph = await loadLockfile(expressDir);
    const analysis = analyzeGraph(graph, 'ms');

    expect(analysis.found).toBe(true);
    expect(analysis.instances.length).toBeGreaterThanOrEqual(2);

    const hoisted = analysis.instances.find((i) => i.nodeId === 'node_modules/ms')!;
    expect(hoisted.blastRadius.directDependents).toEqual(['debug']);
    expect(hoisted.blastRadius.affectedRootDeps).toEqual(['express']);

    const aliased = analysis.instances.find((i) => i.nodeId === 'node_modules/my-ms')!;
    expect(aliased.isDirect).toBe(false);
    expect(aliased.alias).toBe('my-ms');
    expect(analysis.blastRadius.isDirectDependency).toBe(false);

    // Also resolvable by alias name, where it IS a direct dependency
    const byAlias = analyzeGraph(graph, 'my-ms');
    expect(byAlias.found).toBe(true);
    expect(byAlias.instances.map((i) => i.nodeId)).toEqual(['node_modules/my-ms']);
    expect(byAlias.instances[0].isDirect).toBe(true);
  });

  it('handles dev-only and optional dependencies in express-app', async () => {
    const graph = await loadLockfile(expressDir);

    const rimraf = analyzeGraph(graph, 'rimraf');
    expect(rimraf.found).toBe(true);
    expect(rimraf.instances[0].directKind).toBe('dev');
    expect(rimraf.instances[0].shortestChain.rootKind).toBe('dev');

    const fsevents = analyzeGraph(graph, 'fsevents');
    expect(fsevents.found).toBe(true);
    expect(fsevents.instances[0].directKind).toBe('optional');
    expect(fsevents.instances[0].shortestChain.rootKind).toBe('optional');
  });

  it('resolves peer dependents via nearest-ancestor lookup in react-peer-app', async () => {
    const graph = await loadLockfile(reactPeerDir);
    const analysis = analyzeGraph(graph, 'react');

    expect(analysis.found).toBe(true);
    expect(analysis.instances[0].isDirect).toBe(true);
    expect(analysis.blastRadius.requiredByPeer).toEqual(['react-dom']);
    expect(analysis.blastRadius.affectedRootDeps).toEqual([]);
    expect(analysis.blastRadius.peerAffectedRootDeps).toEqual(['react-dom']);
    expect(analysis.instances[0].dependents).toContainEqual(
      expect.objectContaining({
        name: 'react-dom',
        kind: 'peer',
        requiredByPeer: true,
      }),
    );
  });

  it('handles "link": true workspace entries in workspaces-app', async () => {
    const graph = await loadLockfile(workspacesDir);
    const ms = analyzeGraph(graph, 'ms');

    expect(ms.found).toBe(true);
    expect(ms.instances[0].shortestChain.steps.map((s) => s.name)).toEqual([
      'workspaces-app',
      '@ws/core',
      'ms',
    ]);

    const core = analyzeGraph(graph, '@ws/core');
    expect(core.found).toBe(true);
    expect(core.blastRadius.directDependents).toContain('@ws/cli');
  });

  it('returns clear not-found result when package is not in lockfile', async () => {
    const graph = await loadLockfile(expressDir);
    const analysis = analyzeGraph(graph, 'nonexistent-pkg');

    expect(analysis.found).toBe(false);
    expect(analysis.instances).toEqual([]);
  });

  it('breaks ties deterministically (alphabetically) for equal-length paths', () => {
    const graph = parseNpmLockfile({
      name: 'tie-app',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: {
        '': { name: 'tie-app', version: '1.0.0', dependencies: { 'beta-parent': '1.0.0', 'alpha-parent': '1.0.0' } },
        'node_modules/alpha-parent': { version: '1.0.0', dependencies: { 'tie-pkg': '1.0.0' } },
        'node_modules/beta-parent': { version: '1.0.0', dependencies: { 'tie-pkg': '1.0.0' } },
        'node_modules/tie-pkg': { version: '1.0.0' },
      },
    });
    const analysis = analyzeGraph(graph, 'tie-pkg');
    expect(analysis.instances[0].shortestChain.steps.map((s) => s.name)).toEqual([
      'tie-app',
      'alpha-parent',
      'tie-pkg',
    ]);
  });

  it('terminates cleanly on dependency cycles', () => {
    const graph = parseNpmLockfile({
      name: 'cycle-app',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: {
        '': { name: 'cycle-app', version: '1.0.0', dependencies: { 'cycle-a': '1.0.0' } },
        'node_modules/cycle-a': { version: '1.0.0', dependencies: { 'cycle-b': '1.0.0' } },
        'node_modules/cycle-b': { version: '1.0.0', dependencies: { 'cycle-a': '1.0.0' } },
      },
    });
    const analysis = analyzeGraph(graph, 'cycle-b');
    expect(analysis.found).toBe(true);
    expect(analysis.instances[0].shortestChain.steps.map((s) => s.name)).toEqual([
      'cycle-app',
      'cycle-a',
      'cycle-b',
    ]);
  });

  it('splits peer-only affectedRootDeps from non-peer affectedRootDeps', () => {
    const graph = parseNpmLockfile({
      name: 'peer-split-app',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: {
        '': {
          name: 'peer-split-app',
          version: '1.0.0',
          dependencies: { 'express-session': '1.0.0' },
          devDependencies: { 'connect-redis': '1.0.0' },
        },
        'node_modules/connect-redis': {
          version: '1.0.0',
          dev: true,
          peerDependencies: { 'express-session': '^1.0.0' },
        },
        'node_modules/express-session': {
          version: '1.0.0',
          dependencies: { ms: '2.0.0' },
        },
        'node_modules/ms': { version: '2.0.0' },
      },
    });
    const analysis = analyzeGraph(graph, 'ms');
    expect(analysis.blastRadius.affectedRootDeps).toEqual(['express-session']);
    expect(analysis.blastRadius.peerAffectedRootDeps).toEqual(['connect-redis']);
  });
});
