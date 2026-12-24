# SPEC 07 — The audit trail says who ran a command and what it invoked

> **Status:** Draft
> **Depends on:** SPEC 06 (released as `1.4.0`, merged in `c1d49fa`), the refactor in `add34f3`
> **Date:** 2026-12-24
> **Source:** issue #21 (ten days of the trail in the owner's dotCMS tool: 96 runs, by a person, by Warp panes and by agents); the owner's go of 2026-12-24, with "guess the actor from known markers, and mark the guess"
> **Release:** `1.5.0`

## Why this spec exists

The trail answers "what ran, when, with which arguments, confirmed or not". It cannot answer "what did the agent do":

1. **Every line looks the same,** whoever ran it. "Did an agent run `prune --yes` on its own?" has no answer.
2. **A command run through `ctx.invoke` leaves no line.** `dotcms wait` runs `flags apply`, `site alias` and `colors set` on every start, and the trail has no line for any of them. When one fails, it shows only that `wait` exited 1.
3. **`art history` can list runs out of order.** A line is appended when its run ends, but `time` is when it started.

**Token rule** (owner, spec 06): a new key appears only when it holds something. A person's runs in a project that never sets an actor print exactly what 1.4.0 prints.

## Scope

**In:** the actor (part 1); a line per invoked command, linked to its caller (part 2); the order and shape of `history` (part 3); the docs, the changelog and `1.5.0` (part 4).

**Out:**
- markers for agents other than those below (a follow-up issue lists them);
- a run id on every line;
- recording an invoke that fails before its command is parsed;
- changing what `doctor`'s health checks mean.

## 1. Who ran it: `by`

**The value** is worked out once per run by a pure `actorOf(env): Actor | undefined` (in `src/audit/audit.ts`, `Actor = { by: string; byGuessed?: true }` in models.ts). `env` is the one the run already resolves (`RunOptions.env`, else `process.env`, as `src/run/world.ts` does). The first rule that matches wins:

| # | When | Line gets |
| --- | --- | --- |
| 1 | `ARTEMIS_ACTOR` holds something after trimming | `by: <that value>`, cut to `AUDIT_ACTOR_MAX_LENGTH` (64) characters |
| 2 | `CLAUDECODE` is `1` | `by: "claude-code", byGuessed: true` |
| 3 | `GITHUB_ACTIONS` is `true` | `by: "github-actions", byGuessed: true` |
| 4 | `CI` is set and not `false` or `0` | `by: "ci", byGuessed: true` |
| — | none | no `by` and no `byGuessed` |

- **The markers** are one `as const` table in `src/constants.ts` (`AUDIT_ACTOR_MARKERS`: variable, the value that matches, actor name), read in order. The variable name `ARTEMIS_ACTOR` is a constant too.
- **On the line,** `by` (and `byGuessed`) come right after `command`. Every line of the run carries the same actor, invoked ones included.
- **`art history --by <actor>`** keeps the lines whose `by` equals it exactly, guessed or not. `--by` takes a value like `--limit` (`--by x` or `--by=x`), and a missing value is a usage error (exit 2). It combines with the command words and `--limit`. `readHistory(file, { command, limit, by })` gains the same option.
- **Text `history`** prints the actor after the command, with a trailing `?` when guessed: `… dotcms prune  hefesto  exit 0  --yes`, `… db reset  claude-code?  exit 1`. A line without `by` prints as in 1.4.0.

## 2. Invoked commands get their own line

- **Recorded:** a command run through `ctx.invoke` that got as far as `execute` (its words parsed and its id resolved) is recorded when it ends, through the same `recordAudit` path, to the same `auditFile`. That covers a refused confirmation (`ran: false`), a dry run (with the `plan` steps it added) and a failure (`error`). An invoke that throws before that (unknown id, bad arguments, `--help`, `--log`, `--dry-run` refused) gets no line of its own; the caller's line carries the error, as today.
- **What the line holds:**
  - `command`: the invoked id.
  - `argv`: the words given to `invoke`, without global flags (`auditArgv`, as for a typed call).
  - `dryRun` and `yes`: the effective values after inheriting from the caller.
  - `exitCode`: `0`, or the code the thrown error would give (`exitCodeOf`, as for a typed call).
  - `ms`.
- **Linking them:**
  - A line that invoked something gains `id`: 8 hexadecimal characters from a new edge, `newRunId()` in `src/edges/`, made when the run starts. It is written only when the run invoked at least one command.
  - Each invoked line gains `parent`: the `id` of the run that invoked it.
  - An invoke inside an invoke chains: its `parent` is the inner caller, which then gets its own `id`.
- **Order in the file:** an invoked run ends first, so its line is appended before its caller's. Readers sort (part 3).
- **`doctor`'s health checks** read every line, invoked ones included, as runs of their command: a step that keeps failing inside `wait` now shows as failing. The checks keep their meaning; they see more runs.

## 3. `art history`: order and shape

- **Newest first by `time`** (the start). Lines with the same `time` keep their reverse file order. `selectHistory` sorts; the file stays append-only.
- **By default, only lines without `parent`.** A line whose run invoked others shows how many in text (`… dotcms wait  exit 1  (3 invoked)`). `--json` gives the same lines, with `id` and no extra count key, since `id` is the link.
- **`--all`** adds the invoked lines.
  - **Text:** each invoked line sits under its caller, indented two spaces per level, in start order (oldest first under the caller). An invoked line whose caller is not in the listing (cut by `--limit`, or the caller line is missing) is listed on its own, unindented.
  - **`--json`:** every line, flat, newest first, each with its `id`/`parent`.
  - **`--limit`:** counts top-level lines only. Their invoked lines come with them.
- **Command words** (`art history flags apply`) match every line of that command, invoked or not, without `--all`: asking for a command means its runs, however they were started. These lines are listed flat.
- **`readHistory`** gains `all?: boolean` with the same meaning. `HistoryRead` keeps its shape.

## 4. Docs, changelog, release

- **`AGENTS.md`:**
  - The `art history` bullet (Running the CLI) names `by`, `byGuessed`, `--by`, `--all`, `id`/`parent`, and that the list is newest first by start time.
  - One sentence for whoever runs agents: "Set `ARTEMIS_ACTOR` in an agent's environment (a session, a CI job, an orchestrator's worker) to name it in the trail."
  - In "Calling a command", the `art history` bullet mentions `--by`.
- **`docs/cli.md`:** the history section follows the same changes, with a short table of the markers.
- **`CHANGELOG.md`:** `## 1.5.0 (<date of the implementing commit>)`, with the coordinator adjusting it at merge.
  - **Added:** `by`/`byGuessed`, `--by`, a line per invoked command with `id`/`parent`, `--all`.
  - **Changed:** `history` sorts by start time and hides invoked lines unless `--all` or a command is named; doctor's health checks count invoked runs.
  - The existing Unreleased line (the refactor) moves under 1.5.0 too.
- **`package.json`:** `1.5.0`, and the PR carries the `release` label.

## Acceptance

- `pnpm run test:all` (with the local `bench/` and `.orchestration/` set aside), build, `check-exports`, `check-bin` and `check-lock` pass. CI passes on Linux and Windows.
- **Tests beside their source,** one case each:
  - **Actor:** each row of the actor table; trimming and the 64-character cut; `ARTEMIS_ACTOR` winning over a marker.
  - **Invoked lines:**
    - one line per invoked command, with `parent` equal to the caller's `id`;
    - no `id` on a run that invoked nothing;
    - a chained invoke;
    - an invoked dry run carries its own plan steps;
    - an invoked refusal has `ran: false`;
    - an invoke that fails parsing gets no line.
  - **`history`:**
    - sorting by `time`, and the tie rule;
    - the default hides invoked lines, and `(n invoked)` is shown;
    - `--all` in text (indentation, an orphan listed flat) and in JSON;
    - `--limit` with `--all`;
    - command words matching invoked lines;
    - `--by`, guessed and declared;
    - `--by` with no value (exit 2).
  - **Health:** counts a failing invoked command.
- **Unchanged output:** with no actor set and no invoke, the line written and `art history` output equal 1.4.0's, so existing audit and history expectations stay unedited. The one exception is a test that relied on file order where `time` differs; name it if there is one.

## Decisions

- **The actor comes from the environment, never from a flag:** whoever starts the agent declares it once, and the agent cannot forget it per call.
- **A guess is marked** (owner, 2026-12-24): `byGuessed: true`, and `?` in text, so a guessed name is never read as a declared one.
- **`id` only on a caller:** the caller's line is written last, so it knows by then whether it invoked anything. Lines that invoke nothing pay nothing (token rule).
- **Hidden by default, shown when asked by name:** the default listing stays what a person typed, and asking for one command shows all its runs.
