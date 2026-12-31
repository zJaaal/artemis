# Contributing

## Working on Artemis itself

- Read `docs/CODE_STANDARDS.md` first. It is binding: types in `models.ts`, constants in `constants.ts`, no magic numbers, no enums, no `any`, pure logic with side effects at the edges (`src/edges/`), no nested loops, JSDoc on exports, tests per section 7.
- `pnpm run test:all` runs `tsc`, `eslint`, `prettier --check` and `vitest` (type tests included). It must pass before a change is done. `pnpm run build` emits `dist/`, and `pnpm run check-exports` verifies the package entry points after a build, `pnpm run check-bin` runs the packed `art` and `artemis` in temporary projects, `pnpm run check-lock` races real processes for the registry lock, and `pnpm run check-example` runs `examples/worktrees-stack` in a git repo with worktrees, with a fake `docker`.
- Specs live in `specs/`. Work follows the spec: if something looks wrong, change the spec, not the code by surprise.
- Tests sit beside their source (`foo.ts` and `foo.test.ts`). Test helpers and the fixture command trees are in `src/test/` and only tests import from there. One case per test, no branching around assertions, no snapshots, fake only the edges (clock, prompts, terminal), never our own modules.

## Releasing

- A PR that changes behavior adds a line under `## Unreleased` in `CHANGELOG.md`; a release PR moves those lines under a `## <version> (<YYYY-MM-DD>)` heading (the release check fails a labelled PR without it).
- A release is a PR with the `release` label that bumps `version` in `package.json`. The "Release check" workflow keeps the two together: a labelled PR must bump to a new, higher, untagged version, and a PR without the label must leave `version` alone. Code PRs merge without a release and wait for the next release PR.
- Merging a release PR runs the Release workflow: the checks, then `npm stage publish --provenance`, then the tag `v<version>` on the merged commit. Any other merge stages nothing.
- Nothing is public until the owner approves the staged package with 2FA. The Release workflow log prints `staged with id <uuid>`; approve with `npx -y npm@12.2.1 stage approve <stage id>` (`npm stage list @zjaaal/artemis` also shows the id, once logged in). The run's summary shows the command with the id.
- If staging fails, re-run the workflow: the tag is only pushed after a successful stage. If staging succeeded but the tag push failed, do not re-run it (that would stage the version again): push the tag by hand on the merge commit (`git tag v<version> <merge commit> && git push origin v<version>`), then approve as usual.
