# Changelog

What changed in each release, newest first. Breaking entries link to their section of [docs/upgrading.md](docs/upgrading.md). A change that is merged but not released yet goes under Unreleased.

## Unreleased

## 1.6.2 (2026-12-31)

### Changed

- `art new` says to run `art doctor --fix` once the command is filled in: a second Next: line that says why (`next` under `--json` holds the command alone) when it wrote the list, and a line in the stub. Filling the stub in changes its line in the list, which stayed stale with nothing pointing to the fix.
- Docs: the README shows the list of commands in AGENTS.md, and names `new` among the words of `art`.
- Docs: the README says what the kits are for, and that Artemis can run one copy of a dev stack per git worktree; the worktrees kit has a complete example, with the registry shared by every worktree, and the repo a runnable one, `examples/worktrees-stack` (up, down, list, remove), which CI runs in a repo with two worktrees.
- Docs: in a git worktree, the audit trail is that worktree's own and `git worktree remove` deletes it, and rotation keeps one older copy.

## 1.6.1 (2026-12-26)

### Changed

- Docs: the README says what the list of commands in AGENTS.md was measured to save and cost, in Claude Code: fewer tokens than plain scripts, about even with a hand-written list, a smaller saving above 40 commands, where the list folds, and no measurable cost in sessions that run no command.

## 1.6.0 (2026-12-25)

### Added

- The list of commands in AGENTS.md, so an agent calls the right command first instead of discovering it: in our runs it spent 14–18% fewer tokens than with plain scripts (see the README). `art new` writes it, `art doctor --fix` writes or updates it ([upgrading](docs/upgrading.md#upgrading-to-16)).
- The `listing` check of `art doctor`.
- `art help` warns on stderr when the list is out of date.

### Changed

- `art init` recognises its pointer by both of its phrases.

### Fixed

- On Windows, taking a store lock no longer fails with EPERM while another process releases it.

## 1.5.1 (2026-12-24)

### Changed

- An unknown command's hint suggests commands by meaning when no name is a clear typo: `art run tests` suggests `test`, not `bug`.
- Internal: `test:all` checks only the files git tracks.
- The Release workflow's summary shows the approve command with the stage id.

## 1.5.0 (2026-12-24)

### Added

- The audit trail says who ran a command: `by`, with `byGuessed: true` when it is guessed from the variables of common agents and CI, and `session` when it is known. `ARTEMIS_ACTOR` and `ARTEMIS_SESSION` declare them.
- A command run through `ctx.invoke` has its own line, linked to its caller by `id` and `parent`.
- `history` takes `--by`, `--session` and `--all`, and `readHistory` takes `by`, `session` and `all`.

### Changed

- `history` and `readHistory` sort by the time each command started, and hide invoked lines unless `--all` or a command is named.
- The health checks of `doctor` count invoked runs.
- Internal: string value sets and the remaining magic numbers are named constants (no behavior change).

## 1.4.0 (2026-12-24)

### Breaking

- `result` in `defineCommand` is a JSON Schema object: a field of that name with any other value is now a `TypeError` ([upgrading](docs/upgrading.md#upgrading-to-14)).

### Added

- A topic takes `aliases` and a `default` command in `_topic.js`; a word close to a command of the topic is suggested instead of running the default.
- `result` in `defineCommand`: `run` is typed against it, and `help <command> --json` shows it.
- The failure envelope of a bug has `at`, the line in the commands folder where it happened.

### Changed

- A `_topic.js` that fails to load, or does not export `defineTopic(...)`, is a warning.
- Fewer tokens: under `--json` the output of a child is no longer echoed to stderr.
- Fewer tokens: `tail` is at most 20 lines of 200 characters, and the lines of `errorLines` are cut at 200.
- Fewer tokens: the text help of a command, built-in or topic states the global flags in one line.

## 1.3.0 (2026-11-14)

### Breaking

- `new` is a word of the shipped `art`: a command or topic called `new` is hidden there ([upgrading](docs/upgrading.md#upgrading-to-13)).

### Added

- `art new <command words>... --description <text>` writes the file of a new command, never over one that exists.
- A published tool turns the audit trail on with `"artemis": { "audit": true }` and then has the word `history`; `run()` callers get `readHistory` and the documented `auditFile` option.
- `destructive` can be a function of the call's `args` and `flags`, so `start --no-prune` can skip the confirmation that `start` needs.
- `CHANGELOG.md`, backfilled to 0.1.0 and shipped in the package.
- Windows is tested in CI, with the same steps as Linux.

### Fixed

- `ctx.exec` starts `.cmd` and `.bat` files on Windows (`npm`, `pnpm`, `npx` and everything in `node_modules/.bin`): through `cmd.exe`, with every argument escaped so nothing in it is interpreted.
- Stopping a child of `ctx.exec` on Windows ends everything it started too (`taskkill /T /F`), where before a dev server's workers survived.
- The worktrees kit recognizes a checkout on Windows: paths are the real paths the disk reports (short names expanded) and compare without regard to case.
- The store's atomic write tries again on Windows when another process has the file open (EPERM, EACCES, EBUSY), instead of failing at once.
- A path under a file is "not a folder" on Windows too (it said "missing"), so `art state` with a `stateDir` under a file fails with a hint on every platform: "The state folder ... is not a folder" replaces "Cannot read the state folder".

## 1.2.0 (2026-11-14)

### Breaking

- Manifest entries leave out every key that holds its default, and `usage` has one new format ([upgrading](docs/upgrading.md#upgrading-to-12)).
- `history` is a word of the shipped `art`: a command or topic of that name is hidden ([upgrading](docs/upgrading.md#upgrading-to-12)).
- `help --agents` prints only the calling contract; `help --authoring` prints the rest ([upgrading](docs/upgrading.md#upgrading-to-12)).

### Added

- `help --search`, `help --authoring` and `art history`, with the audit trail in `<stateDir>/audit.jsonl`.
- `ctx.exec` with `detached` and `errorPattern`.
- The pointer `art init` adds to `AGENTS.md`, a "Writing a command" section in the generated skill, and command health in `art doctor`.

### Changed

- A usage error has a `hint` with the command's usage and the global flags, and an unknown command a better one.

## 1.1.0 (2026-11-12)

### Breaking

- `--dry-run`, `--quiet` and `--log` are global flags: a command that declares one throws a `TypeError` ([upgrading](docs/upgrading.md#upgrading-to-11)).
- `skill` and `doctor` are words of the shipped `art`: a command or topic of that name is hidden ([upgrading](docs/upgrading.md#upgrading-to-11)).
- The worktrees kit validates port bases, `slotStep` and `maxSlots` when `defineWorktrees` is called ([upgrading](docs/upgrading.md#upgrading-to-11)).

### Added

- `help --brief`, `destructive` and `dryRun`, `--dry-run`, `ctx.next`, `ctx.exec`, `--quiet` and `--log`.
- `art skill`, `art doctor` and `help --agents`.
- A `label` for named locks, and a check for ports already in use when a new slot is given out.

## 1.0.0 (2026-11-11)

### Breaking

- `ctx.prompt` is four methods that return the answer, on `@topcli/prompts` ([upgrading](docs/upgrading.md#upgrading-from-01)).
- The worktrees kit takes a `registry` document instead of `stateFile` ([upgrading](docs/upgrading.md#upgrading-from-01)).

### Added

- The store kit (`@zjaaal/artemis/store`), `art state` and the `"artemis": { "stateDir" }` setting.

## 0.1.2 (2026-11-11)

### Fixed

- `help <topic> --json` returns only that topic: the topic, its sub-topics and the commands under it.

## 0.1.1 (2026-11-11)

### Changed

- README positioning, and the release steps moved out of the README.

## 0.1.0 (2026-11-10)

Tagged and staged, never published.

### Added

- Artemis in strict TypeScript: commands found by walking a folder, `defineCommand`, `--json`, exit codes, the worktrees kit and the terminal kit.
