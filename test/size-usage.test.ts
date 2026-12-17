import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeSize, formatBytes } from '../src/analyzers/size.js';
import { analyzeUsage } from '../src/analyzers/usage.js';
import type { InstalledInstance } from '../src/types.js';

const tempDirs: string[] = [];

async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'depcheck-why-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('size analyzer', () => {
  it('sums on-disk bytes per instance without double-counting nested node_modules', async () => {
    const dir = await makeTempProject();
    await mkdir(path.resolve(dir, 'node_modules', 'debug', 'node_modules', 'ms'), { recursive: true });
    await writeFile(path.resolve(dir, 'node_modules', 'debug', 'index.js'), 'a'.repeat(100));
    await writeFile(
      path.resolve(dir, 'node_modules', 'debug', 'node_modules', 'ms', 'index.js'),
      'b'.repeat(50),
    );

    const instances: InstalledInstance[] = [
      {
        nodeId: 'node_modules/debug',
        name: 'debug',
        version: '2.6.9',
        isDirect: false,
        shortestChain: { steps: [], rootKind: 'prod' },
        dependents: [],
        blastRadius: { directDependents: [], affectedRootDeps: [], requiredByPeer: [] },
      },
    ];

    const size = await analyzeSize(dir, instances);
    expect(size.bytes).toBe(100);
    expect(size.formatted).toBe('100 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('reports not on disk gracefully when node_modules is missing', async () => {
    const dir = await makeTempProject();
    const instances: InstalledInstance[] = [
      {
        nodeId: 'node_modules/missing',
        name: 'missing',
        version: '1.0.0',
        isDirect: true,
        shortestChain: { steps: [], rootKind: 'prod' },
        dependents: [],
        blastRadius: { directDependents: [], affectedRootDeps: [], requiredByPeer: [] },
      },
    ];

    const size = await analyzeSize(dir, instances);
    expect(size.bytes).toBe(0);
    expect(size.installedOnDisk).toBe(false);
    expect(size.formatted).toBe('not on disk');
  });
});

describe('usage analyzer', () => {
  it('detects ES imports, require, dynamic import, subpath imports, and script usage', async () => {
    const dir = await makeTempProject();
    await mkdir(path.resolve(dir, 'src'), { recursive: true });
    await writeFile(
      path.resolve(dir, 'package.json'),
      JSON.stringify({
        name: 'app',
        scripts: {
          lint: 'eslint src/',
        },
      }),
    );
    await writeFile(
      path.resolve(dir, 'src', 'index.ts'),
      [
        "import _ from 'lodash';",
        "import debounce from 'lodash/debounce';",
        "const lodashExtra = require('lodash-extra');",
        "const lazy = await import('lodash');",
      ].join('\n'),
    );

    const lodashUsage = await analyzeUsage(dir, 'lodash');
    expect(lodashUsage.isUsedInSource).toBe(true);
    expect(lodashUsage.isUsedInScripts).toBe(false);
    expect(lodashUsage.hits.map((h) => ({ line: h.line, kind: h.kind }))).toEqual([
      { line: 1, kind: 'import' },
      { line: 2, kind: 'import' },
      { line: 4, kind: 'dynamic-import' },
    ]);

    const eslintUsage = await analyzeUsage(dir, 'eslint');
    expect(eslintUsage.isUsedInSource).toBe(false);
    expect(eslintUsage.isUsedInScripts).toBe(true);
    expect(eslintUsage.hits[0].specifier).toBe('scripts.lint');
    expect(eslintUsage.scannedDirs).toEqual(['src']);
  });

  it('detects package references in config files and workflows', async () => {
    const dir = await makeTempProject();
    await mkdir(path.resolve(dir, '.github', 'workflows'), { recursive: true });
    await writeFile(path.resolve(dir, '.eslintrc.json'), '{"extends": ["eslint-config-airbnb"]}');
    await writeFile(path.resolve(dir, '.github', 'workflows', 'ci.yml'), 'run: npx rimraf dist\n');

    const eslintCfg = await analyzeUsage(dir, 'eslint-config-airbnb');
    expect(eslintCfg.isUsedInConfig).toBe(true);
    expect(eslintCfg.hits[0]).toEqual({
      file: '.eslintrc.json',
      line: 1,
      kind: 'config',
      specifier: 'eslint-config-airbnb',
    });

    const workflowCfg = await analyzeUsage(dir, 'rimraf');
    expect(workflowCfg.isUsedInConfig).toBe(true);
    expect(workflowCfg.hits[0].file).toBe('.github/workflows/ci.yml');
  });

  it('detects package references in package.json config keys, .husky/*, and Dockerfile', async () => {
    const dir = await makeTempProject();
    await mkdir(path.resolve(dir, '.husky'), { recursive: true });
    await writeFile(
      path.resolve(dir, 'package.json'),
      JSON.stringify({
        name: 'app',
        jest: { preset: 'ts-jest' },
        'lint-staged': { '*.ts': ['prettier --write'] },
      }),
    );
    await writeFile(path.resolve(dir, '.husky', 'pre-commit'), 'npx eslint .\n');
    await writeFile(path.resolve(dir, 'Dockerfile'), 'RUN npm install -g pm2\n');

    const jestUsage = await analyzeUsage(dir, 'ts-jest');
    expect(jestUsage.isUsedInConfig).toBe(true);
    expect(jestUsage.hits[0]).toMatchObject({ file: 'package.json', kind: 'config', specifier: 'jest config' });

    const huskyUsage = await analyzeUsage(dir, 'eslint');
    expect(huskyUsage.isUsedInConfig).toBe(true);
    expect(huskyUsage.hits[0].file).toBe('.husky/pre-commit');

    const dockerUsage = await analyzeUsage(dir, 'pm2');
    expect(dockerUsage.isUsedInConfig).toBe(true);
    expect(dockerUsage.hits[0].file).toBe('Dockerfile');
  });
});

