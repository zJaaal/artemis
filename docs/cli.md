[Back to the README](../README.md)

# Using the CLI

```
art <topic> <command> [args] [flags]
```

### Flags every command has

| Flag           | What it does                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `-h, --help`   | Show help for the command.                                                                                                                                                                                                           |
| `--json`       | Print the result (or the error) as one JSON object on stdout.                                                                                                                                                                        |
| `-y, --yes`    | Never prompt; use flags, saved values or defaults.                                                                                                                                                                                   |
| `--dry-run`    | Say what the command would do, and do none of it. Only for commands with `dryRun: true`; a usage error on any other.                                                                                                                 |
| `--quiet`      | Hide warnings, `Next:` lines, the version warning and child output. The result, the dry-run plan and errors still print.                                                                                                             |
| `--log <file>` | Write everything the command and its child processes print to this file (truncated at the start), even what `--quiet` hides. Its absolute path is `log` in the envelope. A file that cannot be opened fails before the command runs. |

Global flags may be typed before or after the command name: `art --json math add 1 2` and `art math add 1 2 --json` are the same. Any other flag has to come after the command. After `--`, everything is a plain argument (`art echo -- --json` echoes the text `--json`).

### Getting help

| Ask                                  | You get                                                                                                    |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `art` or `art help`                  | the topics and top-level commands                                                                          |
| `art <topic>` or `art <topic> help`  | every command inside the topic (`art <topic>` runs its default command instead, when it has one)           |
| `art <topic> --help`                 | every command inside the topic                                                                             |
| `art <command> --help`               | the command's arguments, flags, defaults, choices, aliases and examples                                    |
| `art help --json`                    | the manifest of every command, as data                                                                     |
| `art help <topic> --json`            | the manifest narrowed to one topic: same shape, only its commands                                          |
| `art help <command> --json`          | the manifest entry of one command, with its `result` schema                                                |
| `art help --json --brief`            | ids, one-line descriptions and `usage` (and `destructive`, `dryRun` when true), and how to get one in full |
| `art help <topic> --json --brief`    | the same, narrowed to one topic                                                                            |
| `art help --search "<words>" --json` | the best five commands for what you want to do (`art help <topic> --search` stays in a topic)              |
| `art help --agents`                  | the calling contract: the "Calling a command" section of the [AGENTS.md](../AGENTS.md) of the running copy |
| `art help --authoring`               | how to write a command and set a project up: the other two sections of that AGENTS.md                      |

On the shipped `art`, when the [command list](#the-command-list-in-agentsmd) in AGENTS.md or CLAUDE.md differs from what would be written now, `help` in any form, bare `art`, a topic and `--help` add one line on stderr: `Warning: the command list in AGENTS.md is out of date: run art doctor --fix.` (`--agents` and `--authoring` do not). `--quiet` hides it, it is never in the `--json` envelope, it never changes the exit code, and nothing is written. There is none when a command file does not load or an alias clashes.

On the shipped `art`, `help` also lists the words the binary handles itself (`init`, `state`, `skill`, `doctor`, `history` and `new`) under **Built-in**, and `help --json` adds them as a top-level `builtins` array in the same shape as `commands`. `art help state` and `art help init` (with or without `--json`) describe them like a command, and a typo close to one suggests it. A tool published with its own bin file has no `builtins`, unless it turns auditing on (`"artemis": { "audit": true }`): then it has `builtins: ["history"]`, and the word.

### The JSON contract

With `--json`, every call prints **exactly one object** on stdout and nothing else:

```jsonc
// success
{ "ok": true, "command": "math add", "result": { "sum": 3 } }

// failure
{ "ok": false, "command": "math add", "error": "Both arguments must be numbers", "hint": "Try: math add 1 2" }
```

`hint` is left out when there is none, and `command` is `null` when no command was resolved (for example an unknown command). Warnings go to stderr, so stdout stays parseable.

More keys come after those, always in this order (`dryRun`, `plan`, `next`, `log`, `tail`, `errorLines`, `checks`, `fixed`, `at`) and only when they apply:

```jsonc
// success: ctx.next collected a line, and --log was given
{ "ok": true, "command": "dotcms start", "result": { "instance": "bench-art" },
  "next": ["art dotcms wait --instance bench-art --json"], "log": "/abs/start.log" }

// success under --dry-run
{ "ok": true, "command": "dotcms prune", "result": { "pruned": false }, "dryRun": true,
  "plan": ["docker volume rm dotcms-bench-art_dbdata"] }

// failure of a child run through ctx.exec
{ "ok": false, "command": "dotcms build", "error": "mvn exited with code 1",
  "hint": "Full log: /abs/build.log", "log": "/abs/build.log", "tail": ["[ERROR] Failed to execute goal ..."] }
```

`dryRun` and `plan` are on every success under `--dry-run` (`plan` is `[]` when nothing was planned), `next` when `ctx.next` collected a line (under `--dry-run` too, never on failure), `log` whenever the `--log` file was opened, `tail` only on a failure that came from `ctx.exec` with output, and `errorLines` (right after `tail`) when that call had an `errorPattern` and some lines matched. A failing `art doctor` adds `checks` (and `fixed` with `--fix`), and `at` is only on a bug (a plain error) with a frame in the commands folder: `commands/db/reset.js:12:5`. Under `--json` the output of a child is not printed: it is in `tail` and in the `--log` file.

A usage error on a command (an unknown flag, a missing or extra argument, a value outside the choices) has a `hint` that says what is valid: the command's `usage` and the global flags, `"db prune [target] [--older-than <value>] [--all]. Global: --help --json --yes --dry-run --quiet --log <file>"`. An error that has a hint of its own keeps it. An unknown command's hint suggests the name it is clearly a typo of (one edit away, or the only name that starts with what was typed). Otherwise it suggests the commands whose text matches the words typed, as `help --search` does, then the closest spelling, then ids that share a word. If nothing fits, it says how to list the commands.

The manifest from `help --json` has this shape:

```jsonc
{
    "bin": "art",
    "topics": [{ "id": "math", "description": "Arithmetic" }],
    "commands": [
        {
            "id": "math add",
            "description": "Add two numbers",
            "usage": "art math add <a> <b> [flags]",
            "aliases": ["sum"],
            "args": [
                {
                    "name": "a",
                    "description": "First number",
                    "required": true,
                    "default": null,
                    "choices": null
                }
            ],
            "flags": [
                {
                    "name": "round",
                    "type": "boolean",
                    "short": "r",
                    "multiple": false,
                    "description": "Round the result",
                    "default": null,
                    "choices": null
                }
            ],
            "examples": ["math add 1 2"]
        }
    ],
    "globalFlags": [/* help, json, yes, dry-run, quiet, log */]
}
```

A key whose value is its default is left out of an entry: `aliases` and `examples` when empty, `destructive` and `dryRun` when `false`; on an arg `required` when `false`, and `default` and `choices` when it has none; on a flag `short`, `default` and `choices` when it has none, and `multiple` when `false`. `id`, `description`, `usage`, `args` and `flags` are always there. A topic entry has `aliases` and `default` only when set, and `result` is only in the entry of one command, when set (see [commands](commands.md)). `usage` is the id, then the args (`<name>` required, `[name]` optional, `<a|b>` or `[a|b]` for choices), then the flags (`[--all]`, `[--older-than <value>]`, `[--mode <a|b>]`, `...` after a repeatable one), with no bin and no global flags. The brief manifest of `help --json --brief` leaves out everything but what an agent needs before it calls:

```jsonc
{
    "bin": "art",
    "topics": [{ "id": "dotcms", "description": "Run dotCMS instances", "commands": 2 }],
    "commands": [
        {
            "id": "dotcms start",
            "description": "Start the instance of this worktree",
            "usage": "dotcms start [--slot <value>]"
        },
        {
            "id": "dotcms prune",
            "description": "Delete an instance's data",
            "usage": "dotcms prune [--all]",
            "destructive": true,
            "dryRun": true
        }
    ],
    "builtins": ["init", "state", "skill", "doctor", "history", "new"], // the shipped art only (a tool with auditing on: history)
    "globalFlags": "--help --json --yes --dry-run --quiet --log <file>",
    "more": "art help <command> --json",
    "search": "art help --search <words> --json"
}
```

`topics` lists every topic that has a command in the listing, at any depth, by full id, with the number of commands under it (nested topics included; a topic with no description has no `description`). A project of more than 40 commands gets a **folded** top level: only the top-level topics, and the commands that sit in no topic, with `more` set to `art help <topic> --json --brief`. A topic listing is never folded: its direct sub-topics and every command under it. `help <command> --json --brief` is a usage error: one command is already the small level.

`help --search "<words>"` splits the query into words (lowercase, no one-character words, no stop words) and scores each command by how many of them match a word of its text: its id, aliases, description, examples, its args' and flags' names and descriptions, and the descriptions of its topics. A word matches an equal word, or a longer one it is a prefix of when it has at least 4 characters; a match in the id adds one. It returns at most five, best first, and no match is `matches: []` with exit `0`. Built-in words are not searched.

### Exit codes

| Code | Meaning                                                                            | In code            |
| ---- | ---------------------------------------------------------------------------------- | ------------------ |
| `0`  | success                                                                            | `EXIT_CODE.OK`     |
| `1`  | the command failed (a `CommandError`, or a bug)                                    | `EXIT_CODE.FAILED` |
| `2`  | the command line was wrong: unknown command, bad or missing argument, unknown flag | `EXIT_CODE.USAGE`  |

### `art state`: see and reset what the app keeps

An app that keeps state (see the [store kit](kits/store.md)) keeps it in one folder, `"artemis": { "stateDir" }` in `package.json` (default `state`). `state` is a word of the shipped `art`, like `init`, so you and your agent can look at it without reading code:

```console
$ art state                       # list the documents: name, version, path
$ art state steps                 # show one (its JSON, the version wrapper included)
$ art state steps --reset         # delete it, so the app starts again from its defaults (asks first)
$ art state steps --reset --yes   # the same, with no question
```

- Under `--json` it prints one object: `{ dir, documents: [{ name, version, file }] }` for the list, `{ name, version, file, data }` for a document and `{ name, file, reset: true }` for a reset. A document that cannot be read is listed with `version: null` and an `error`, and a reset deletes it anyway.
- A reset never prompts under `--json` or without a terminal: without `--yes` it fails with the hint `Pass --yes to reset without a question.`
- A reset takes the document's lock, so it never removes a file in the middle of an update.
- An unknown document, or a name that could not be a document, exits `1` and lists the ones that exist. A wrong command line (a second argument, an unknown flag, `--reset` with no document) exits `2`.
- `state` only exists on the shipped `art` / `artemis`. A command of yours called `state` is hidden there, with a warning, and still runs through a tool published with `cli({ root })`.

### Prompts

`ctx.prompt` has four questions. Each returns the answer itself, so there is nothing to destructure:

```js
async run({ ctx }) {
    if (!ctx.interactive) return { confirmed: true };

    const confirmed = await ctx.prompt.confirm('Sure?'); // boolean; `initial: true` makes Return answer yes
    const name = await ctx.prompt.text('Name?', { initial: 'world' }); // string; Return answers `initial`

    const runner = await ctx.prompt.select('Runner?', {
        choices: [
            { label: 'Node', value: 'node', description: 'The default' },
            { label: 'Deno', value: 'deno' }
        ]
    }); // 'node' | 'deno' in TypeScript

    const steps = await ctx.prompt.multiselect('Steps?', {
        choices: [
            { label: 'Build', value: 'build', selected: true },
            { label: 'Test', value: 'test' }
        ]
    }); // ('build' | 'test')[]

    return { confirmed, name, runner, steps };
}
```

- In a terminal the user answers. Choice values are strings, and with literal choices TypeScript narrows the answer to their union (choices built at runtime give `string`).
- `--yes` and `--json` mean nobody can answer, so `ctx.interactive` is `false` and every question throws a `CommandError`. The same happens when there is no terminal (a pipe, an agent, CI).
- **`--yes` never answers a question with its default.** What `--yes` means is the command's decision: it reads `ctx.interactive` (or `flags.yes`) and skips the question, as in the example above. A `confirm` with `initial: true` still throws under `--yes`.
- The hint of that error says how to answer without a prompt. Pass your own: `ctx.prompt.confirm('Sure?', { hint: 'Pass --yes to accept the default.' })`. Without one, the hint says to pass `--yes`, or, when `--yes` or `--json` was already passed, that the command asks regardless and has to be answered with the flags it documents.
- Ctrl+C at a question fails the command with `Cancelled.` (exit `1`).
- The good pattern: check `ctx.interactive`, and fall back to flags, saved values or defaults when it is `false`.

### `art history`: what ran

`history` is a word of the shipped `art`, like `state`. Every run of a project command through the shipped `art` appends one line to `audit.jsonl` in the state folder, after the result is printed, and every command it runs through `ctx.invoke` appends one of its own when it ends:

```jsonc
{
    "time": "2026-11-13T10:02:11.391Z",
    "command": "db reset",
    "by": "claude-code",
    "byGuessed": true,
    "session": "4f0c2b7a",
    "argv": [],
    "ran": true,
    "dryRun": false,
    "yes": true,
    "exitCode": 0,
    "ms": 1840,
    "plan": ["delete .data/db.json"],
    "error": "...",
    "parent": "9d31e0aa"
}
```

`command` is the id (also when an alias was typed), `argv` is what followed it without the global flags, `ran` is `false` for a usage error and for a refused or declined confirmation, `plan` is there on a dry run and `error` on a failure. `--help`, `help`, topics, built-in words and unknown commands are not recorded (a call that reaches a topic's default is recorded as that command). A command run through `ctx.invoke` is recorded once it starts, a refused confirmation and a dry run included, with its caller's `id` as its `parent`; one that fails before that (unknown id, bad arguments) has no line, and its caller's line has the error. `id` is on a line only when it invoked something. `time` is when the command started. A failed write warns once per run on stderr (`--quiet` hides it) and never changes the exit code or the envelope. Past 1 MB the file is renamed to `audit.1.jsonl` (replacing an older one) and a new one starts. `"artemis": { "audit": false }` turns it off, and a tool published with `cli({ root })` does not write one. `art init` adds `/<stateDir>/audit*.jsonl` to `.gitignore`.

```console
$ art history                     # the 20 newest runs: time, command, dry run or exit code, arguments
$ art history db reset --limit 5  # the runs of one command (its id or an alias, a topic alias first too), at most 5
$ art history --all               # also the invoked commands, indented under their callers
$ art history --by claude-code    # the runs of one actor, guessed or declared
$ art history --session 4f0c2b7a  # the runs of one session
$ art history --json              # { entries, skipped }: the lines as written, and how many could not be read
```

Runs are listed newest first by the time each started, and a line names who ran it after the command (`db reset  claude-code?  exit 1`; the `?` marks a guess, and the session is only in `--json`). By default a command invoked by another is hidden, and its caller ends with how many it invoked, `(2 invoked)`. `--all` shows them under it, oldest first, and `--limit` counts the top-level runs, each with all its children. A line whose caller's line is not in the file (killed, still running, rotated away) is listed like a top-level one. Command words list every run of that command, invoked or not, flat, and `--all` changes nothing there.

#### Who ran it

`by` comes from the environment, and the first rule that matches wins:

| Variable                                                       | `by`                                                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `ARTEMIS_ACTOR`                                                | its value (declared: no `byGuessed`), trimmed and cut at 64 characters                         |
| `AI_AGENT`                                                     | the agent its value names (`claude-code_2-1-325_agent` is `claude-code`, `devin@1` is `devin`) |
| `AGENT`                                                        | the same, only for an agent named in the rows below                                            |
| `CLAUDE_CODE_IS_COWORK`                                        | `claude-cowork`                                                                                |
| `AMP_CURRENT_THREAD_ID`                                        | `amp`                                                                                          |
| `QWEN_CODE=1`                                                  | `qwen-code`                                                                                    |
| `KILO=1`                                                       | `kilo`                                                                                         |
| `CLAUDECODE=1`                                                 | `claude-code`                                                                                  |
| `GEMINI_CLI=1`                                                 | `gemini-cli`                                                                                   |
| `CODEX_THREAD_ID`, `CODEX_CI`, `CODEX_SANDBOX`                 | `codex`                                                                                        |
| `CURSOR_AGENT`, `CURSOR_EXTENSION_HOST_ROLE=agent-exec`        | `cursor`                                                                                       |
| `COPILOT_CLI=1`, `COPILOT_AGENT=1`, `COPILOT_AGENT_SESSION_ID` | `github-copilot`                                                                               |
| `OPENCODE=1`                                                   | `opencode`                                                                                     |
| `GOOSE_TERMINAL=1`                                             | `goose`                                                                                        |
| `AUGMENT_AGENT`                                                | `augment`                                                                                      |
| `CLINE_ACTIVE=true`                                            | `cline`                                                                                        |
| `ROO_ACTIVE=true`                                              | `roo`                                                                                          |
| `ANTIGRAVITY_AGENT`                                            | `antigravity`                                                                                  |
| `CRUSH=1`                                                      | `crush`                                                                                        |
| `PI_CODING_AGENT=true`                                         | `pi`                                                                                           |
| `TRAE_AI_SHELL_ID`                                             | `trae`                                                                                         |
| `JUNIE_DATA`                                                   | `junie`                                                                                        |
| `GITHUB_ACTIONS=true`                                          | `github-actions`                                                                               |
| `CI`, other than `false` or `0`                                | `ci`                                                                                           |

A variable shown without a value counts when it is set and not `0`, `false`, `no` or `off`. Everything but `ARTEMIS_ACTOR` is a guess (`byGuessed: true`). The label changes nothing else: a detected agent never implies `--yes`, never skips a confirmation and never changes output. It is not proof either, since anything that runs as you can set the variable or edit the file.

`session` is `ARTEMIS_SESSION` (trimmed, cut at 64 characters), or else the variable of the agent found: `CLAUDE_CODE_SESSION_ID` (claude-code), `CODEX_THREAD_ID` (codex), `AMP_CURRENT_THREAD_ID` (amp), `COPILOT_AGENT_SESSION_ID` (github-copilot) or `OPENCODE_SESSION_ID` (opencode). A declared session needs no actor: the line then has `session` and no `by`.

##### Naming your agents

Claude Code, in `.claude/settings.json` (it applies to every command the session runs):

```json
{ "env": { "ARTEMIS_ACTOR": "reviewer" } }
```

Any harness, from the shell:

```sh
ARTEMIS_ACTOR=builder codex                     # this one start
export ARTEMIS_ACTOR=builder; codex             # or every start from this shell
```

GitHub Actions, on the job:

```yaml
env:
    ARTEMIS_ACTOR: nightly-cleanup
```

An orchestrator sets both variables in each worker's environment when it starts it, one name per worker:

```sh
ARTEMIS_ACTOR=worker-tests ARTEMIS_SESSION=task-42 codex
```

Without `ARTEMIS_ACTOR`, common agents are still guessed.

#### What the trail keeps

**Your data stays on your machine.** The audit trail is a local file, and it keeps every run exactly as it was typed, arguments included, so mind personal data and secrets in arguments. Artemis collects nothing and sends nothing anywhere.

The file is `audit.jsonl` in the state folder (`"artemis": { "stateDir" }`, default `state`), one JSON object per line:

| Field                        | What it holds                                                    |
| ---------------------------- | ---------------------------------------------------------------- |
| `time`                       | when the command started (ISO, UTC)                              |
| `command`                    | the command id                                                   |
| `by`, `byGuessed`, `session` | who ran it, whether that is a guess, and the session, when known |
| `argv`                       | the arguments and flags as typed, without the global flags       |
| `ran`                        | `false` for a usage error or a refused confirmation              |
| `dryRun`, `yes`              | whether `--dry-run` and `--yes` applied                          |
| `exitCode`, `ms`             | how it ended and how long it took                                |
| `plan`                       | the steps of a dry run                                           |
| `error`                      | the message of a failure                                         |
| `id`, `parent`               | the links between a command and what it invoked                  |

- It stays on the machine: Artemis sends nothing anywhere.
- Arguments are stored as typed, so they can hold personal data or secrets. Nothing is redacted: pass secrets through the environment or a prompt, not as arguments, and set `"audit": false` in a project that handles sensitive data.
- `plan` steps and `error` messages are the command author's text.
- Of the environment, only the variables named above are read.
- The file rotates at 1 MB, and deleting it is safe. Rotating keeps one older copy, `audit.1.jsonl`, so runs older than that are dropped; two runs that rotate at the same moment can lose that older copy.

**In a git worktree, the trail is that worktree's own, and it is deleted with it.** A worktree is a checkout of its own, so `art` there uses the state folder inside it, and `git worktree remove` deletes that folder (it is ignored by git) with everything that ran there. Keep a copy of `audit.jsonl` first if you need it, or set `stateDir` to an absolute path, which every checkout then shares (it is per machine, so not something to commit for a team). A trail shared by every worktree is planned.

With no audit file it says "Nothing recorded yet." (`entries: []` under `--json`). `art state` does not list the audit files, and `--dry-run` and `--log` are refused (exit `2`).

On a published tool (the `cli({ root })` of [Your own command name](project.md#your-own-command-name)) the trail is off unless the tool's own `package.json` says `"artemis": { "audit": true }`. Then the tool has the word `history` too, with the same output, filters and flags and its own name in the usage line (`mytool history --json`); a command or topic of the tool called `history` is hidden behind the word, with the same warning. Its state folder is inside its package, so for a tool installed from npm set an absolute `stateDir` (or leave auditing off): nothing detects it. A program that calls [`run()`](run.md) gets `readHistory` to build its own.

### `art new`: write a command

```console
$ art new db reset --description "Delete the local database and rebuild it" --destructive --supports-dry-run
Created /work/app/commands/db/reset.js
Updated the command listing in /work/app/AGENTS.md
Next: art db reset --help
Next: art doctor --fix  # after you fill in db reset: updates its line in AGENTS.md
```

`art new <command words>... --description <text> [--arg <name>]... [--flag <name>]... [--destructive] [--supports-dry-run] [--json] [--quiet]` is a word of the shipped `art` that writes one command file, `<commandsDir>/<word 1>/.../<word n>.js`, creating the folders. Each word is lowercase letters, digits and dashes, and the first may not be a word of the binary (`help`, `init`, `state`, `skill`, `doctor`, `history`, `new`). `--arg <name>` adds a required argument and `--flag <name>` a boolean flag (repeat them; each is described `TODO: describe`); `--destructive` writes `destructive: true` and `--supports-dry-run` writes `dryRun: true` with a `ctx.plan` and `ctx.dryRun` block. The file is a working stub: it loads, `art <words> --help` works, and the body says where the work goes. It never overwrites anything: a file that exists, a topic folder of that name, or an earlier word that is already a command is exit `1` with nothing written. A wrong command line (a bad word, no `--description`, a reserved flag, `--yes`, `--dry-run`, `--log`) is exit `2`. Under `--json`: `{ "ok": true, "command": "new", "result": { "id": "db reset", "file": "..." }, "next": ["art db reset --help"] }`, and `listing` and a second `next` when it wrote the list (below). A tool reserves nothing, so it has no `new`.

`new` also adds the command to the [command list](#the-command-list-in-agentsmd): it updates the block of AGENTS.md and CLAUDE.md, or places one after the pointer of `art init`. It prints `Wrote the command listing in <file>` or `Updated the command listing in <file>` after the `Created` line and, under `--json`, adds `listing` (the absolute paths it changed) to the result. A list it cannot write is a warning, and `new` still exits `0`. When it wrote the list, a second Next: line says `art doctor --fix` and why, as a shell comment so the line still pastes (`next` under `--json` holds the command alone), and the stub says it too: the list has the stub's line, so filling the command in (a new description, args or flags) leaves it stale until `doctor --fix` runs.

### The command list in AGENTS.md

The shipped `art` writes the list of your commands into AGENTS.md, so an agent calls the right one without asking `help` first. It is a marked block:

```text
<!-- art:commands (written by art: art new and art doctor --fix update it, edits inside are replaced) -->
Every command is listed here: call the one you need directly, with `--json`, without `help --json --brief` first. `npx art help <command> --json` gives one command in full when its usage line is not enough.

- `npx art db reset [--keep-uploads]` Drop the local database (destructive, --dry-run)
- `npx art db status` Show applied and pending database migrations
- `npx art test` Run the unit tests
<!-- /art:commands -->
```

- **It is text in every session:** about 30 tokens per command (650 for 21 commands, about 1,200 at 40). Past 40 commands it lists the topics, with the number of commands in each, and the commands that are in no topic. Measured in Claude Code: in coding sessions that ran no command it did not measurably change what agents spent, since the same text is read every turn and cached; when agents call commands it saves tokens, less once it folds to topics (see the README). Delete the block if you do not want it: only `art new` or `art doctor --fix` puts it back.
- **Who writes it:** `art new` updates a block, or places one after the `## Commands` pointer of `art init`. `art doctor --fix` also appends it at the end of an AGENTS.md without a pointer, and creates a missing AGENTS.md. CLAUDE.md gets the block only when it has the pointer and does not import AGENTS.md; a project whose only agent file is such a CLAUDE.md gets no AGENTS.md. A command filled in after `art new`, or a file written by hand in the commands folder, leaves the list stale until `art doctor --fix`: nothing updates it on its own.
- **Only the block is replaced,** in the file's line endings. A block with no `<!-- /art:commands -->` line is left alone, and `art doctor` says so. The markers count at the start of a line only.
- **Stale:** `art help` [warns](#getting-help), and `art doctor` reports it.
- Commands hidden by a word of the binary are not listed. A tool published with `cli({ root })` has no list.

### `art skill` and `art doctor`

`skill` and `doctor` are words of the shipped `art`, like `init` and `state`. They are not reserved for a tool published with `cli({ root })`.

```console
$ art skill                                   # print a short SKILL.md built from your commands
$ art skill --write .claude/skills/art/SKILL.md   # write it (creating folders); asks before overwriting
$ art doctor                                  # check the install and the project, with a fix for each problem
$ art doctor --fix                            # write or update the command list first, then check
```

`art skill` fills a fixed template from the manifest: frontmatter with the bin and the package description (always a quoted YAML string), how to find and call a command, a short "Writing a command" section that sends an agent to `help --authoring`, the destructive commands (with `--dry-run` where marked; the first 20, then "and N more") and up to ten examples. It has no usage line, argument or flag, and points at `help <command> --json` for those, so it never goes stale. It never overwrites a file without asking: in a terminal it asks, and otherwise it needs `--yes`.

`art doctor` reports `version`, `range` (the range the project asks for against the version that runs), `installed` (the copy the project installs, found as Node resolves a package), `project`, `module`, `commands`, `words` (no command hides a word of the binary), `listing` (the command listing of AGENTS.md and CLAUDE.md matches the commands: a warning when it is out of date, has no end marker or cannot be read, and `art doctor --fix` updates it), `state` and `history`, each `ok`, `warn` or `fail`, with a `fix` for every one that is not ok. It exits `1` only when a check fails, and with no project it reports `version`, `installed` and `project` (which fails). The health of the commands comes from the audit trail and is only ever a warning: `history-failing` (a command whose last 3 real runs, invoked ones included, all failed), `history-previewed` (a destructive command with at least 3 dry runs and no real run) and `history-stale` (a command whose newest run is older than 60 days); a command that no longer exists is ignored, and with no audit file `history` says "no history yet". On every other run of the shipped `art`, one line on stderr says when the running version is not the one the project wants or installs (`--quiet` hides it, and it never enters the JSON envelope). Ranges understood: exact, `^` (with its 0.x meaning), `~`, `>=`, `>`, `<=`, `<`, `*`, `x`-ranges, partials and `||`; anything else (`workspace:`, `file:`, `link:`, a git URL, a tag, a space-joined range, a prerelease) is "not checked", never a warning.

`art doctor [--fix] [--quiet] [--json]`. `--fix` writes or updates the [command list](#the-command-list-in-agentsmd) and nothing else, then runs every check. It prints `Wrote the command listing in <file>` or `Updated the command listing in <file>` for each file it changed; under `--json` the output has `fixed: { "written": [], "updated": [] }` (absolute paths), in the result on success and next to `checks` on a failure. A file it cannot read or write does not stop it: the other files are fixed and every check runs, and then it exits `1` with the path and the reason.
