# depcheck-why (`why`)

Explain why any package is in your JavaScript/TypeScript project's dependency tree, in plain English.

Requires **Node.js 20+**.

## Usage

```bash
npx depcheck-why <package>
```

Or install globally / locally to use the `why` command directly:

```bash
npm install -g depcheck-why
why lodash
```

### Options

- `--json` — Output machine-readable JSON
- `--offline` — Skip npm registry and OSV vulnerability lookups
- `--no-color` — Disable ANSI colors in terminal output
- `--cwd <dir>` — Project directory to inspect (defaults to current working directory)
- `-h, --help` — Show help message
- `-v, --version` — Show version number

## What It Checks

- **Installed version & size**: Exact version(s) in `package-lock.json` and on-disk `node_modules` size
- **Dependency chain**: Shortest path back to the root app (including duplicate hoisted/nested versions and peer dependencies)
- **Source & script usage**: Scans `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, `.mts`, `.cts` files and `package.json` `"scripts"`
- **Maintenance & security**: Optional npm registry publish/deprecation status and [OSV](https://osv.dev/) vulnerability lookups (with graceful offline/failure fallback)
- **Plain-English verdict**: Whether it is safe to remove and what else would break
- **Suggested alternatives**: Native Node/Web APIs or lighter replacements when known (e.g., `fetch()`, `crypto.randomUUID()`, `fs.rm()`, `fs.glob` on Node 22+)

## Roadmap

- `pnpm-lock.yaml` and `yarn.lock` support
- `package-lock.json` v1 support
- `--all-paths` flag to display every dependency chain, not just the shortest
- `.vue` and `.svelte` single-file component import scanning
- Exclusive transitive size calculation

