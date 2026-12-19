# Good First Bugs & Enhancements

Once you create and push the GitHub repository, you can seed these starter issues with `gh issue create` (and contributors can claim any of them by commenting `/assign`).

## Good First Bugs

1. **`bug: compareSemver treats pre-release versions as equal to release versions`** (`bug`, `good first issue`)
   - `compareSemver` in `src/formatters/plain-english.ts` strips `-prerelease` tags (`a.split('-')[0]`), so `3.0.0-beta.1` compares as `>= 3.0.0` before falling back to `localeCompare`.
   - Fix: sort release versions ahead of pre-release versions with the same `major.minor.patch` and add unit tests in `test/verdict.test.ts`.

2. **`bug: usage scanner skips dot-directories like .storybook and .vitepress`** (`bug`, `good first issue`)
   - `collectFiles` in `src/analyzers/usage.ts` skips all hidden directories except `.github` and `.husky`.
   - Fix: allow known config dot-directories (e.g. `.storybook`, `.vitepress`, `.config`) or scan config files inside them, with tests in `test/size-usage.test.ts`.

3. **`bug: usage scanner does not respect custom .gitignore directories`** (`bug`, `good first issue`)
   - `src/analyzers/usage.ts` uses a hardcoded `SKIP_DIRS` list (`node_modules`, `dist`, `build`, `coverage`, etc.).
   - Fix: read top-level `.gitignore` directory entries (e.g. `out/`, `.output/`, `storybook-static/`) so generated build artifacts aren't scanned as source files.

4. **`bug: transitive npm: alias edges are not resolved when nested`** (`bug`, `good first issue`)
   - Verify and add fixture tests for `npm:` aliases declared inside a dependency (not only root `package.json`) in `src/lockfile/npm.ts` and `test/graph.test.ts`.

## Good First Enhancements

5. **`enhancement: add --all-paths flag to display every dependency chain`** (`enhancement`, `good first issue`)
   - Currently `src/analyzers/graph.ts` returns only `shortestChain` per installed instance.
   - Add `--all-paths` to `src/cli.ts` and render all simple paths (cycle-safe) from root to `<pkg>`.

6. **`enhancement: support .vue and .svelte script blocks in usage scanner`** (`enhancement`, `good first issue`)
   - Extend `src/analyzers/usage.ts` to extract `<script>` blocks from `.vue` and `.svelte` files and scan them for `import` / `require` / dynamic `import()`.

7. **`enhancement: add pnpm-lock.yaml parser`** (`enhancement`)
   - Implement `src/lockfile/pnpm.ts` and wire auto-detection into `src/lockfile/index.ts`.

8. **`enhancement: add yarn.lock (v1 & Berry) parser`** (`enhancement`)
   - Implement `src/lockfile/yarn.ts` and wire auto-detection into `src/lockfile/index.ts`.

9. **`enhancement: expand built-in native/lighter alternatives database`** (`enhancement`, `good first issue`)
   - Add well-known legacy packages (e.g., `node-sass` -> `sass`, `request` -> `fetch()`, `mkdirp` / `rimraf` / `uuid` / `chalk` edge notes) to `src/analyzers/alternatives.ts` with tests.

---

### Quick Seed Script (after `git push`)

```bash
gh issue create --title "bug: compareSemver treats pre-release versions as equal to release versions" --label "bug,good first issue" --body "See GOOD_FIRST_ISSUES.md #1. Comment /assign to claim."
gh issue create --title "bug: usage scanner skips dot-directories like .storybook and .vitepress" --label "bug,good first issue" --body "See GOOD_FIRST_ISSUES.md #2. Comment /assign to claim."
gh issue create --title "bug: usage scanner does not respect custom .gitignore directories" --label "bug,good first issue" --body "See GOOD_FIRST_ISSUES.md #3. Comment /assign to claim."
gh issue create --title "bug: transitive npm: alias edges are not resolved when nested" --label "bug,good first issue" --body "See GOOD_FIRST_ISSUES.md #4. Comment /assign to claim."
gh issue create --title "enhancement: add --all-paths flag to display every dependency chain" --label "enhancement,good first issue" --body "See GOOD_FIRST_ISSUES.md #5. Comment /assign to claim."
gh issue create --title "enhancement: support .vue and .svelte script blocks in usage scanner" --label "enhancement,good first issue" --body "See GOOD_FIRST_ISSUES.md #6. Comment /assign to claim."
gh issue create --title "enhancement: add pnpm-lock.yaml parser" --label "enhancement" --body "See GOOD_FIRST_ISSUES.md #7. Comment /assign to claim."
gh issue create --title "enhancement: add yarn.lock (v1 & Berry) parser" --label "enhancement" --body "See GOOD_FIRST_ISSUES.md #8. Comment /assign to claim."
gh issue create --title "enhancement: expand built-in native/lighter alternatives database" --label "enhancement,good first issue" --body "See GOOD_FIRST_ISSUES.md #9. Comment /assign to claim."
```

