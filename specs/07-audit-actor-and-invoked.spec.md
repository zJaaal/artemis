# SPEC 07 — The audit trail says who ran a command and what it invoked

> **Status:** Approved
> **Depends on:** SPEC 06 (released as `1.4.0`, merged in `c1d49fa`), the refactor in `add34f3`
> **Date:** 2026-12-24 (revised the same day after four review rounds by the implementer and two by the rules reviewer)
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

**The value** is worked out once per run by a pure `actorOf(env): Actor | undefined` in `src/audit/audit.ts` (`Actor = { by: string; byGuessed?: true }` in models.ts). `env` is the one the run resolves (`RunOptions.env`, else `process.env`); `Environment` (`src/run/world.ts`) gains `env` so the run can pass it. The first rule that matches wins. An empty value counts as unset, and values match exactly, case included:

**Rules, in order** (`AUDIT_ACTOR_RULES`, one `as const` table in `src/constants.ts`; the first rule that gives a name wins):

1. **`ARTEMIS_ACTOR`**, trimmed and not empty: `by` is the value, cut to `AUDIT_ACTOR_MAX_LENGTH` (64). Declared: no `byGuessed`.
2. **`AI_AGENT`**, the shared convention (agents.md issue 136; Claude Code sets `AI_AGENT=claude-code_<version>_agent`): its value names the agent, and `byGuessed: true`. The value is read by a pure `agentNameOf(value): string | undefined`:
   - It is trimmed and lowercased.
   - **No name:** a value in `AGENT_FALSY` (`''`, `0`, `false`, `no`, `off`) or `AGENT_UNNAMED` (`1`, `true`, `yes`, `on`), or one that does not match `^[a-z0-9_@.-]{1,64}$`. The rules go on.
   - **An exact alias in `AGENT_NAME_ALIASES`** gives its name: `github_copilot_vscode_agent`, `github-copilot-cli` and `copilot` all become `github-copilot`.
   - **Otherwise the part that names the agent:** cut at the last `@` (`devin@1` becomes `devin`), then at the first `_` (`claude-code_2-1-325_agent` becomes `claude-code`).
3. **`AGENT`**, the older convention: the same reading, but kept only when the name is one of the agent names this table knows (`AGENT=build-01` is ignored: the name is too generic to trust). `byGuessed: true`.
4. **Vendor markers,** each `byGuessed: true`, in this order. Wrappers and derivatives come before the tool they wrap, because they set its marker too:

| Actor | Variable | Matches |
| --- | --- | --- |
| `claude-cowork` | `CLAUDE_CODE_IS_COWORK` | set |
| `amp` | `AMP_CURRENT_THREAD_ID` | set (Amp also sets `CLAUDECODE`) |
| `qwen-code` | `QWEN_CODE` | `1` (it inherits `GEMINI_CLI`) |
| `kilo` | `KILO` | `1` (it also sets `OPENCODE`) |
| `claude-code` | `CLAUDECODE` | `1` |
| `gemini-cli` | `GEMINI_CLI` | `1` |
| `codex` | `CODEX_THREAD_ID`, `CODEX_CI`, `CODEX_SANDBOX` | set (one row each) |
| `cursor` | `CURSOR_AGENT` | set |
| `cursor` | `CURSOR_EXTENSION_HOST_ROLE` | `agent-exec` |
| `github-copilot` | `COPILOT_CLI`, `COPILOT_AGENT` | `1` |
| `github-copilot` | `COPILOT_AGENT_SESSION_ID` | set |
| `opencode` | `OPENCODE` | `1` |
| `goose` | `GOOSE_TERMINAL` | `1` |
| `augment` | `AUGMENT_AGENT` | set |
| `cline` | `CLINE_ACTIVE` | `true` |
| `roo` | `ROO_ACTIVE` | `true` |
| `antigravity` | `ANTIGRAVITY_AGENT` | set |
| `crush` | `CRUSH` | `1` |
| `pi` | `PI_CODING_AGENT` | `true` |
| `trae` | `TRAE_AI_SHELL_ID` | set |
| `junie` | `JUNIE_DATA` | set |

5. **CI:** `GITHUB_ACTIONS` is `true` gives `github-actions`, then `CI` set and not `false` or `0` gives `ci`. Both `byGuessed: true`.

**No rule:** no `by` and no `byGuessed`.

- **Row shapes**, the only four (`ActorRule` in models.ts). Adding an agent is adding a row:
  - `{ variable, actor, is }`: the exact value.
  - `{ variable, actor, set: true }`: present, and not in `AGENT_FALSY` once trimmed and lowercased.
  - `{ variable, actor, isNot }`: present and not one of those values (`CI`).
  - `{ variable, nameFromValue: true, declared?: true, knownOnly?: true }`: the name comes from the value. `ARTEMIS_ACTOR` is the `declared` row: kept as typed apart from the trim and the cut, with no `byGuessed`. `AI_AGENT` reads through `agentNameOf`. `AGENT` is `knownOnly`.
- **Left out on purpose,** because they mark a platform rather than an agent, or only one library knows them: `REPL_ID`, Devin's `/opt/.devin` file (a disk check, not the environment), Kiro's `TERM_PROGRAM`, Aider's OpenRouter variables, `CURSOR_TRACE_ID`, `GOOSE_PROVIDER`, and the `COPILOT_MODEL`/`COPILOT_GITHUB_TOKEN` family (people export them in their profiles).
- **Never a permission:** a detected agent changes nothing but the label. It never implies `--yes`, never skips a confirmation and never changes output (the convention's own security note).
- **Sources,** in a comment above the table: agents.md issue 136, std-env `src/agents.ts`, `@vercel/detect-agent`, agent-detect/ai-agent-detect, sunsided/detect-coding-agent and iloveitaly/is-ai-agent, as read on 2026-12-24.
- **The session** (owner, 2026-12-24): `actorOf` also returns `session?: string`, so `Actor = { by: string; byGuessed?: true; session?: string }`.
  - **Declared:** `ARTEMIS_SESSION`, trimmed and not empty, cut to `AUDIT_ACTOR_MAX_LENGTH`, whoever `by` is, and kept even when no rule gives a `by` (a declared value is never dropped; the line then has `session` and no `by`). So `actorOf` returns `{ by?, byGuessed?, session? }`, or `undefined` when all three are absent. An orchestrator or a CI job sets it per worker.
  - **Otherwise from the matched row:** a row may name one `session` variable, read when that row decides `by`:
    - `claude-code` (both the `CLAUDECODE` row and an `AI_AGENT` name of `claude-code`): `CLAUDE_CODE_SESSION_ID`
    - `codex`: `CODEX_THREAD_ID`
    - `amp`: `AMP_CURRENT_THREAD_ID`
    - `github-copilot`: `COPILOT_AGENT_SESSION_ID`
    - `opencode`: `OPENCODE_SESSION_ID`
  - **For an `AI_AGENT` or `AGENT` name,** the session variable is looked up by name in an `AGENT_SESSION_VARIABLES` table (`as const`, in `src/constants.ts`).
  - **Only the variables these tables name are ever read.** Nothing else from the environment reaches the line. Many agent environments hold tokens (`*_TOKEN`), and a trail on disk must never pick them up.
  - On the line, `session` comes right after `by`/`byGuessed`, only when known. `art history --session <id>` filters on it, read like `--by`. Text output never prints it; `--json` carries it. `readHistory` gains `session`.
- **On the line,** `by` and `byGuessed` come right after `command`. Every line of a run carries the same actor, invoked lines included.
- **`art history --by <actor>`** is a filter: it keeps the lines whose `by` equals the value, guessed or not. The value is trimmed and cut like `ARTEMIS_ACTOR`, so a long name still matches itself. It takes a value like `--limit` (`--by x` or `--by=x`); a missing or empty value is a usage error (exit 2). `readHistory(file, { command, limit, by, all })` gains `by` and `all`.
- **Text `history`** prints the actor after the command, with a trailing `?` when guessed:
  - `… dotcms prune  hefesto  exit 0  --yes`
  - `… db reset  claude-code?  exit 1`

  A line without `by` prints as in 1.4.0.

## 2. Invoked commands get their own line

- **One recorder per run.** `run()` builds a recorder (file, edges, actor, quiet, `io` and `style` for the warning, and whether it already warned) in its own module, `src/run/recorder.ts`, with its type in models.ts and a test beside it, and puts it on the `Session`. Without an `auditFile` the `Session` has no recorder and `newRunId` is never called. `id` and `parent` are the line's last keys, after `error`. The recorder is shared so both a typed call and `ctx.invoke` write through it. `AuditEdges` gains `newRunId` (new edge `src/edges/run-id.ts`: `AUDIT_ID_LENGTH` (8) hexadecimal characters), next to `append` and `now`.
- **What gets recorded:** a command run through `ctx.invoke` that reaches `execute` gets a line when it ends. That covers a refused confirmation (`ran: false`), a dry run and a failure (`error`). An invoke that throws before `execute` (unknown id, bad arguments, `--help`, `--log`, `--dry-run` refused) gets no line; the caller's line carries the error, as today.
- **Each invoke's own state.** Each invoke gets its own `AuditDraft` and its own plan array, passed to `execute`. `createContext` and `createExec` take `addStep: (step: string) => void` (typed in models.ts) instead of `plan: string[]`; an invoke's `addStep` pushes to its own array and calls its caller's. Tests that passed an array to those two change their setup, not their expectations. Nothing is shared with the caller's draft. A plan step goes to the invoke's array and to every caller's array above it, so a caller's plan is exactly what 1.4.0 records and concurrent invokes (`Promise.all`) never mix.
- **The line:**
  - `time`: the clock when `execute` starts (after parsing), so a confirmation wait is in `ms`.
  - `command`: the invoked id.
  - `argv`: the words given to `invoke`, without global flags (`auditArgv`).
  - `dryRun` and `yes`: the values after inheriting from the caller.
  - `exitCode`: `0`, or `exitCodeOf(error)`. That is a new pure export of `src/run/report.ts`, extracted from `failureCodeOf`, which `describeError` uses too.
  - `ms`, `plan` (dry run only) and `error`.
- **Linking them:**
  - A run becomes a caller when one of its invokes reaches `execute`. A caller's line gains `id`, made when the run starts.
  - Each invoked line gains `parent`, the caller's `id`.
  - A chained invoke's `parent` is its inner caller, which gets its own `id`.
  - A run that invoked nothing has no `id`.
- **When lines are written:**
  - An invoked line is appended when its invoke ends, which is before the caller's result is printed. Only the typed call's line keeps "after the result".
  - A failed write warns once per run, not once per line.
  - The `recordAudit` comment, `docs/cli.md` and `docs/run.md` say this.
- **`doctor`'s health checks** read invoked lines as runs of their command, so a step that keeps failing inside `wait` shows as failing. AGENTS.md's doctor bullet says "their last 3 real runs, invoked ones included".

## 3. `art history`: order and shape

- **One pure selection,** `historyRows(entries, selection): HistoryRow[]` in `src/cli/history.ts` (`HistoryRow = { entry, depth, invoked }` in models.ts). `src/cli/read-history.ts` gets one internal function (not exported from `src/index.ts`) that reads the file and returns `{ rows, entries, skipped }`: `rows` from `historyRows`, and `entries` the flat list described next. The text prints the rows; `readHistory` (`{ entries, skipped }`) and `--json` return the entries, and `HistoryRead` keeps its shape. The flat list of entries is the file's lines sorted once (newest first, ties in reverse file order), keeping only the entries `historyRows` chose, never a re-sort of the rows. It replaces `selectHistory`; `historyLine(entry)` keeps its signature, and the row renderer adds the indent and the count. `HistoryWords` gains `by?: string` and `all?: true`, each present only when passed.
- **Order:** newest first by `time`, compared as strings (ISO UTC, and tests may use any string). Top-level lines with the same `time` keep reverse file order. Lines under one caller go oldest first, and ties keep file order.
- **Top-level** means a line with no `parent`, or an orphan: a line whose `parent` matches no `id` in the file (the caller was killed, is still running, or rotated away). Orphans show in the default view, flat, and count toward `--limit` like any top-level line.
- **Default:** top-level lines only.
  - `invoked` counts the direct children found in the whole file.
  - Text adds `(n invoked)` at the end of the line, after the arguments, when it is above 0. That happens in every view.
  - `--json` adds no count key; `id` is the link.
- **`--all`** adds the children of each listed top-level line.
  - Text indents them two spaces per level.
  - `--json` returns every line, flat, newest first.
  - `--limit` counts top-level lines; a listed line brings its children, and a cut line takes its children with it.
- **Command words** (`art history flags apply`) list every line of that command, invoked or not, flat. Each line counts toward `--limit`, and `--all` has no effect.
- **`--by`** only filters. Without `--all`, children stay hidden.

## 4. Docs, changelog, release

- **`AGENTS.md`** ("Calling a command" is printed by `help --agents` under a 5 KB cap, so it gets only a few words):
  - **"Running the CLI":**
    - The `art history` bullet names `by`, `byGuessed`, `--by`, `--all`, `id`/`parent`, invoked lines, and the order by start time.
    - One sentence for whoever runs agents: "Set `ARTEMIS_ACTOR` in an agent's environment (a session, a CI job, an orchestrator's worker) to name it in the trail."
    - One sentence on what it is not: "`by` is a label for agents that cooperate, not proof: anything that runs as you can set the variable or edit the file. A trail that must resist tampering needs a signer or a remote log the agent cannot reach."
    - The `art doctor` bullet says invoked runs count.
  - **"Calling a command":** the `art history` bullet gains `[--by <actor>]`.
- **`docs/cli.md`, a short section "What the trail keeps"** (owner, 2026-12-24: documented, nothing redacted). It covers:
  - every field of a line, and where the file lives;
  - that it stays on the machine, and Artemis sends nothing;
  - that arguments are stored as typed, so they can hold personal data or secrets: pass secrets through the environment or a prompt, not as arguments, and set `"audit": false` in a project that handles sensitive data;
  - that `plan` steps and `error` messages are the command author's text;
  - that the file rotates at 1 MB, and deleting it is safe.

  It opens with the same statement as the README bullet below, word for word.
- **AGENTS.md, the `art history` bullet in "Running the CLI"** (what agents read about the trail) carries the statement itself, not only a link: "The trail is a local file kept exactly as typed, arguments included, so keep personal data and secrets out of arguments; Artemis collects nothing and sends nothing."
- **`README.md`, "What to expect, and what not to"** gains one bullet, after "It is not a sandbox" (owner, 2026-12-24), this text:

  > **Your data stays on your machine.** The audit trail is a local file, and it keeps every run exactly as it was typed, arguments included, so mind personal data and secrets in arguments. Artemis collects nothing and sends nothing anywhere.

  It links to the "What the trail keeps" section.
- **`src/cli/constants.ts` and `src/cli/history.ts`:** `HISTORY_USAGE_LINE`, `HISTORY_HELP`, the `history` entry of `BUILTINS` (help --json) and the "history takes …" hint gain `--by` and `--all`.
- **`docs/run.md`:** what is recorded (invoked lines, when they are written), and the `by`/`all` options of `readHistory`.
- **`docs/cli.md`:** the history section follows the same changes, with a short table of the markers. Two sentences there change: the one after the sample line, which says a command run through `ctx.invoke` is not recorded, and the one that says a failed write warns once.
- **`CHANGELOG.md`:** `## 1.5.0 (<date of the implementing commit>)`, with the coordinator adjusting it at merge.
  - **Added:** `by`/`byGuessed`, `--by`, a line per invoked command with `id`/`parent`, `--all`.
  - **Changed:** `history` sorts by start time and hides invoked lines unless `--all` or a command is named; doctor's health checks count invoked runs.
  - The existing Unreleased line (the refactor) moves under 1.5.0 too.
- **`package.json`:** `1.5.0`, and the PR carries the `release` label.

## Acceptance

- `pnpm run test:all` (with the local `bench/` and `.orchestration/` set aside), build, `check-exports`, `check-bin` and `check-lock` pass. CI passes on Linux and Windows.
- **Tests beside their source,** one case each:
  - **Session:** `ARTEMIS_SESSION` winning; each row's session variable; a session variable set without its agent's marker is not read; no other variable reaches the line (a fake `*_TOKEN` in the test env is absent from the line); `--session` filter.
  - **Actor:** every row of the table as a `test.each` with named rows and written-out expected values; each overlap pair (Amp with `CLAUDECODE`, Qwen with `GEMINI_CLI`, Kilo with `OPENCODE`, Cowork with `CLAUDECODE`); `agentNameOf` on each value form (`claude-code_2-1-325_agent`, `devin@1`, `github_copilot_vscode_agent`, `pi`, `1`, `false`, a value that breaks the pattern); `AGENT` with a known and an unknown name; `AI_AGENT` winning over a vendor marker; `CI=false` and an empty `CI`; a blank `ARTEMIS_ACTOR` falling through to a marker; trimming and the 64-character cut; `ARTEMIS_ACTOR` winning over a marker.
  - **Invoked lines:**
    - one line per invoked command, with `parent` equal to the caller's `id`;
    - no `id` on a run that invoked nothing;
    - a chained invoke;
    - an invoked dry run carries its own steps;
    - two concurrent invoked dry runs keep their own plans, and the caller's plan is unchanged;
    - an invoked refusal has `ran: false`;
    - an invoked failure carries its `exitCode` and `error`;
    - inherited `yes`;
    - an invoked line carries the actor;
    - an invoke that fails parsing gets no line and makes no caller;
    - one warning per run when writes fail;
    - the `newRunId` edge.
  - **`history` and `readHistory`:**
    - sorting by `time` as strings, and the tie rules;
    - the default hides children but shows orphans;
    - `(n invoked)`;
    - `--all` in text (indentation) and in JSON;
    - `--limit` with `--all`, and a cut caller taking its children;
    - command words listing invoked lines flat;
    - `--by` and `--by=x`, guessed and declared, and a long value matching its cut;
    - `--by` with no value and `--by=` (exit 2);
    - `readHistory` with `by` and with `all`.
  - **Health:** counts a failing invoked command.
- **Tests that assert whole lines** pass their own `env`, so a run under Claude Code or CI does not add `by`.
- **Unchanged output:** with no actor and no invoke, the line written and `art history` equal 1.4.0's, and existing expectations stay unedited. The intended edits: `src/cli/audit.test.ts` "a command run through ctx.invoke is not a separate line" now asserts the opposite, and the `selectHistory` tests of `src/cli/history.test.ts` move to `historyRows`.

## Decisions

- **The actor comes from the environment, never from a flag:** whoever starts the agent declares it once, and the agent cannot forget it per call.
- **Detection covers the common harnesses** (owner, 2026-12-24): one table, rows only, from the six detection libraries and the agents.md convention; markers only one library knows are left out.
- **A guess is marked** (owner, 2026-12-24): `byGuessed: true`, and `?` in text, so a guessed name is never read as a declared one.
- **`id` only on a caller:** the caller's line is written last, so it knows by then whether it invoked anything. Lines that invoke nothing pay nothing (token rule).
- **Hidden by default, shown when asked by name:** the default listing stays what a person typed, and asking for one command shows all its runs.
