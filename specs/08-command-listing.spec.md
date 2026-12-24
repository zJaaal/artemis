# SPEC 08 — The command listing in AGENTS.md

> **Status:** Draft
> **Depends on:** SPEC 07 (released as `1.5.0`), `1.5.1`
> **Date:** 2026-12-24
> **Source:** the benchmark of 2026-12-24. With the commands and their usage lines in AGENTS.md, the agents of the ten-task suite spent about 25% fewer tokens and turns than with today's Artemis, on Haiku 5.5 and Sonnet 5.5, and every run passed. The owner then said: "add that and measure".
> **Release:** `1.6.0`

## Why this spec exists

An agent that opens an Artemis project reads AGENTS.md, then calls `art help --json --brief` to learn what exists, then calls the command it needs. That discovery call and its extra turn are most of what Artemis costs over plain scripts.

Put the list in AGENTS.md, and the agent calls the right command first. A list a person keeps by hand goes stale the first time a command is added. Artemis can write this one from the definitions and keep it current.

**Token rule:**
- The list is one line per command, and folds to topics in a large project.
- Nothing is written unless someone runs `art agents`: a project that never runs it gets nothing new, and `art init` is unchanged.

## Scope

**In:**
1. The block and its text.
2. A new word of the shipped `art`, `art agents`, that writes the block and brings it up to date. `art init` does not change: it sets up a project, which has no commands to list yet (owner, 2026-12-24).
3. `art new` refreshing it.
4. `art doctor` saying when it is stale.
5. The docs, the changelog and `1.6.0`.

**Out:**
- A published tool (`cli({ root })` has no `init`, `new` or `doctor`).
- Files other than AGENTS.md and CLAUDE.md.
- Any change to `help` output.
- The token claims in the README. They change after the measurement that follows this release, in a separate change.

## 1. The block

A marked block, which Artemis owns, in AGENTS.md (and CLAUDE.md, see part 2):

```markdown
<!-- art:commands (written by art: run `npx art agents` to update it, edits inside are replaced) -->
Call the one you need directly, with `--json`; `npx art help <command> --json` gives one command in full.

- `npx art db reset [--keep-uploads]` Drop the local database (destructive, --dry-run)
- `npx art db status` Show applied and pending database migrations
- `npx art test` Run the unit tests
<!-- /art:commands -->
```

### The markers

- **`LISTING_START`** is `<!-- art:commands`.
  - The whole start line is a constant template with `bin`: `` <!-- art:commands (written by <bin>: run `npx <bin> agents` to update it, edits inside are replaced) --> ``.
  - It is found by its prefix, so its explanatory text can change between versions.
- **`LISTING_END`** is `<!-- /art:commands -->`.
- **Matching:** a marker counts only at the start of a line. The block is the first start marker and the first end marker after it. A marker in the middle of a line (prose or an example) is ignored.

### What `commandListing(listing: BriefListing): string` writes

It is pure, in a new `src/cli/listing.ts`. Its input is `briefListing(manifest(...))` as it is. `commandListing` itself drops every command and topic whose first word is a word of the binary (`WORD_NAMES`) or `help`, so `init.js` or an `agents/` folder is not listed. Aliases do not count. Whether the list folds stays as `briefListing` decided. Its output is LF line endings, with no trailing newline.

- **The start marker line,** then the **lead line** (as above, with `npx <bin>`, `bin` = `listing.brief.bin`), then a blank line, then the list, then the **end marker** line.
- **Not folded:** one line per command, in the brief listing's order: `` - `npx <bin> <usage>` <description><notes> ``.
  - The notes come from the helpers `help.ts` already uses for `--brief` text (`withNotes`, and the destructive and dry-run notes of `briefRows`), exported and reused, not redeclared: ` (destructive)`, ` (--dry-run)` or ` (destructive, --dry-run)`.
- **Folded** (when `listing.moreLabel` is `BRIEF_TOPIC_LABEL`, that is, more than `BRIEF_FOLD_THRESHOLD` commands):
  - first one line per topic: `` - `npx <bin> help <topic> --json --brief` <description> (<n> commands) ``, with the count note from `topicRows` (`(1 command)` for one), and with no description and no double space when the topic has none;
  - then the commands that are in no topic, as above.
- **No commands at all:** the lead line, and no list.
- **Safe text:**
  - Line breaks in a usage or description become one space (`LINE_BREAKS`, as `buildSkill` does), so a description is one line and can never put a marker at the start of a line.
  - A usage that contains a backtick is wrapped in a double-backtick code span (` `` … `` `).
- **Built-in words** are never listed.

## 2. Where it goes, and how it is updated

**`placeListing(text, block): { text: string; changed: boolean }`** is pure, in `src/cli/listing.ts`. It converts the block to the file's line ending (`eolOf`, exported from `agent-pointer.ts`).

1. **Replace.** The file has a start marker and an end marker after it: the lines from the start marker through the end marker are replaced by the block. Everything before and after is kept byte for byte. `changed` is `false` when the result equals the text.
2. **Place after the pointer.** The file has the pointer of `art init` and no start marker. "The pointer" is a line that contains both `POINTER_LEAD` ("This project's commands run through", a new constant that `pointerText` also uses) and `POINTER_MARKER`; every version of the pointer has both. The block goes after the pointer's paragraph: at the first blank line after that line, or at the end of the file.
   - There is exactly one blank line before the block and one after it. An existing blank line counts, there are never two, and a line of only spaces is blank.
   - At the end of the file, the block ends with one line ending and no blank line after it.
3. **Append.** No pointer and no start marker: the block is appended at the end of the file, with the same blank-line rule. Only `art agents` uses this rule, and only for AGENTS.md (see "Which files"). A file that only mentions `help --json --brief` gets the block at its end, not after that mention.
4. **Broken block.** A start marker with no end marker after it: nothing is placed (`changed: false`). `art doctor` reports it.

**Which files:**
- **Refreshing and checking:** `art agents`, `art new` and `art doctor` refresh or check every file among AGENTS.md and CLAUDE.md (in the project root) that has a block, once per real path. A CLAUDE.md that is a link to AGENTS.md is written and reported once.
- **First placement, only by `art agents`:**
  - **AGENTS.md** gets the block by rule 2, or rule 3 without a pointer. A missing AGENTS.md is created with `NEW_AGENTS_TITLE`, a blank line and the block.
  - **CLAUDE.md** gets it only by rule 2: when it exists, does not import AGENTS.md (`AGENTS_IMPORT`) and has the pointer. It never gets a block appended, and it is never created.
- **`art new`** only refreshes (rule 1). It never places a block.

**Edges:**
- Reading and writing use `readTextIfExists`, `writeText` and `realPathOrResolve` from `src/edges/files.ts`.
- They use `writeText`, not `writeAtomic`: its rename would replace a linked CLAUDE.md with a plain file.
- `src/edges/agents-file.ts` is not used: it reads the AGENTS.md shipped with Artemis.

### `art agents`

A new word of the shipped `art`, like `skill` and `doctor`: `AGENTS_WORD = 'agents'`.
- **Where it is added:** the `launch.ts` word table, and `BUILTINS`, right after `skill`, with:
  - `AGENTS_USAGE_LINE = 'agents [--quiet] [--json]'`;
  - the description "Write the list of commands into AGENTS.md";
  - `args: []`, `flags: {}`, `examples: ['agents']`.
- **What follows from `BUILTINS`:** `WORD_NAMES`, `help --json`'s `builtins` and doctor's words check all derive from it, so they need no change of their own.
- **A project command called `agents`:** `art agents` warns about it on stderr, hidden by `--quiet`, as `skill` does (`AGENTS_SHADOW_WARNING`).

- **Usage:** `art agents [--json] [--quiet]`. It takes no arguments and no other flags. `--help` and `--help --json` are as for the other words. `--dry-run`, `--log` and `--yes` are usage errors (exit `2`), like every built-in word.
  - It is not destructive: it changes nothing outside its own block, so it never asks.
- **What it does:**
  1. Finds the project with `projectOrThrow`, then checks the commands folder with `assertCommandsFolder`. That function is today's private `missingCommandsError` check in `launch.ts`, moved to `src/cli/project.ts` and used by both. It works from any folder inside the project and never creates one.
  2. Loads the commands (`discover`). Each load warning goes to stderr once, hidden by `--quiet`. Commands that do not load are left out, as `help` leaves them out.
  3. Builds the block (`commandListing`) and places or refreshes it in each file, by the rules above.
- **No project** (no `package.json` upwards that is one, or no commands folder): exit `1` with the hint `projectOrThrow` or `assertCommandsFolder` gives.
- **A broken block** (rule 4): that file is left alone, with a warning on stderr hidden by `--quiet`: `Warning: <path> has a command listing with no end marker; put back the line <!-- /art:commands --> or delete the block.`
  - The file gets no text line and is in none of `written`, `updated` or `current`.
  - The run exits `0`, even when it is the only file.
- **A file it cannot read or write:** exit `1`, with the path and the reason in the error. Files already written stay written.
- **Text output** (`<file>` is the absolute path): one line per file, `Wrote the command listing in <file>` (placed), `Updated the command listing in <file>` (changed) or `The command listing in <file> is up to date.`
- **`--json`:** the result is `{ written: string[], updated: string[], current: string[] }`, absolute paths. Each key is always present, as an empty array when it has none.
- **Pure core:** `planAgents({ dir, agents, claude }, block): AgentsStep[]`, in `src/cli/agents.ts`. The command is in `src/cli/agents-command.ts`, mirroring `skill.ts` and `skill-command.ts`.
  - **Input:** `agents` and `claude` are `TextFile | undefined` (missing files are `undefined`), and `dir` is the project root, where a missing AGENTS.md is created.
  - **Output:** one `{ path, action, text? }` per file, AGENTS.md first. `action` is a value of the as-const `AGENTS_ACTION`: `write`, `update`, `current`, `broken` or `skip`. `text` is there for `write` and `update`.
  - **The command** reads the files, calls it and writes.
- **`art init` is unchanged:** its code, result, text and contract stay as in 1.5.1.

### `art new`

After it writes the new command's file, `art new` refreshes the block of each file that already has a complete one (rule 1 only; it never places a block where there is none).

- **Loading:** `NewCommandFn` returns a promise. `new` imports the commands (`discover`) only when at least one file has a block, and loads nothing otherwise. Load warnings print on stderr, hidden by `--quiet`.
- **Failures:** any failure of the refresh (reading, loading or writing) is a warning on stderr, `Warning: could not update the command listing in <file>: <reason>` (absolute path), hidden by `--quiet`. A load failure gives one warning per file that has a block, each naming its file. `new` still exits `0`: the command file is written, and that is what `new` promised.
- **The result:** text prints `Updated the command listing in <file>` after the `Created` line. Under `--json`, the result gains `listing` (absolute paths), only when at least one file was refreshed.

### `art doctor`

One new check, `listing` (`DOCTOR_CHECK.LISTING`, added to the `as const` object), after `words`.

**`DoctorFacts` gains `listing`:**
- **Each file with a block:** its path, and its block's text or `noEnd: true`.
- **The expected block,** or `undefined` when the commands could not be read.

| Case | Status | Message / fix |
| --- | --- | --- |
| The commands could not be read (no folder, bad settings); this row wins over every other | `ok` | "Not checked: the commands could not be read." |
| No file has a start marker | `ok` | "No command listing." |
| Every block equals the expected one (line endings normalized) | `ok` | "The command listing is up to date." |
| A block differs | `warn` | "The command listing in <file> is out of date." / "Run art agents to update it." |
| A start marker without an end | `warn` | "The command listing in <file> has no end marker." / "Put back the line `<!-- /art:commands -->` after it, or delete the block and run art agents." |

- **Order:** the rows apply top to bottom; the first that matches wins.
- **`<file>`** is the file name (`AGENTS.md`, `CLAUDE.md`). `art agents` works from any folder of the project, so the fixes need no path.
- **More than one file:**
  - each file gets its own sentence, and a missing end marker wins over out of date for that file;
  - the sentences are joined with "; ", each without its trailing full stop except the last ("The command listing in AGENTS.md is out of date; the command listing in CLAUDE.md has no end marker.");
  - the fixes are joined the same way, and a fix that repeats is stated once.
- **Exit code:** a warning never makes `doctor` exit `1`.

## 3. Placement and rules

- **Pure:** `commandListing`, `placeListing` and the doctor comparison, in `src/cli/listing.ts`. Their types are in models.ts.
- **Constants:** markers, the start-line template, the lead line, `POINTER_LEAD`, `AGENTS_WORD`, its usage line and its text lines go in `src/constants.ts` or `src/cli/constants.ts`, following where their neighbours live. The as-const rule applies to any value set.
- **No new suffix constants:** the note text is reused from `help.ts`.
- **The pointer:** its text and size are unchanged (`INIT_POINTER_MAX_BYTES`), apart from using `POINTER_LEAD`.

## 4. Docs, changelog, release

- **`AGENTS.md`:**
  - **Line 7,** "There is no list to keep up to date": add that `art agents` writes the list in AGENTS.md from the commands and keeps it current.
  - **"Running the CLI":**
    - a new `art agents` bullet, next to `art skill`;
    - add `agents` to every sentence that lists the words of the binary ("`init`, `state`, `skill`, `doctor`, `history` and `new`");
    - the `art new` and `art doctor` bullets: the refresh, and the `listing` check.
  - **"Calling a command":** one line saying that a project whose AGENTS.md has a command listing (written by `art agents`) can be called directly from it. `help --agents` prints this section under `AGENTS_DOC_MAX_BYTES` (5,120; it is at 4,804), so this line adds at most 315 bytes, and the cap does not move.
  - **"Adding a command":** after the `art new` sentence, add "then `art agents` updates the list in AGENTS.md (`new` does it on its own when the list is there)".
- **`src/cli/constants.ts`:** the help text of `agents` (`AGENTS_HELP`, like `SKILL_HELP`); `NEW_HELP` and `DOCTOR_HELP` follow.
- **`docs/cli.md`:** an `art agents` section with the example block; the new and doctor sections.
- **`docs/upgrading.md`:** "Upgrading to 1.6". `agents` is a new word of the shipped `art`, so a project command called `agents` cannot be run through it any more (`art doctor` says so); rename it.
- **README:**
  - The Quick start gains one sentence: "`npx art agents` writes the list of your commands into AGENTS.md, so an agent calls the right one first; `art new` keeps it current."
  - The token claims are not touched (see Scope).
- **`CHANGELOG.md`:** `## 1.6.0 (<date>)`, adjusted at merge.
  - **Added:** `art agents`; the `listing` doctor check.
  - **Changed:** `art new` refreshes an existing listing. `agents` is a reserved word of the shipped `art`.
- **`package.json`:** `1.6.0`, with the `release` label.

## Acceptance

- `pnpm run test:all`, build, `check-exports`, `check-bin` and `check-lock` pass. CI passes on Linux and Windows.
- **Tests beside their source,** one case each:
  - **`commandListing`:**
    - the lead line;
    - one command line;
    - the destructive suffix, the dry-run suffix and both (three tests);
    - the order;
    - a folded project (topics with counts, `(1 command)`, a topic without a description, then top-level commands);
    - a custom `bin`;
    - built-ins left out;
    - a command hidden by a built-in left out;
    - no commands;
    - a description with a line break;
    - a usage with a backtick.
  - **`placeListing`:**
    - rule 1, with the text around the block kept byte for byte;
    - rule 1 with no change;
    - a marker in the middle of a line ignored;
    - rule 2 after the pointer, with one blank line on each side;
    - rule 2 when the pointer is the last paragraph;
    - rule 3, a file that only mentions `help --json --brief`;
    - rule 4, a broken block;
    - CRLF kept.
  - **`planAgents`:**
    - write;
    - update;
    - current;
    - broken;
    - CLAUDE.md without a pointer skipped;
    - a linked CLAUDE.md once.
  - **`art agents`:**
    - a project with a pointer gets the block after it;
    - a project with no AGENTS.md gets one;
    - a second run reports it current and changes nothing;
    - after a command file is added, a run updates the block;
    - it runs from a subfolder;
    - a broken command file is left out, with its warning;
    - a broken block warns and exits 0;
    - `--json` has `written`, `updated` and `current`;
    - `--dry-run` exits 2;
    - no project exits 1;
    - a project command called `agents` is warned about by `art agents` and reported by doctor's words check;
    - `commandListing` leaves out an `agents/` topic and a command named `help`.
  - **`art new`:**
    - refreshes an existing block, with `listing` in the JSON;
    - places nothing and loads nothing where there is no block;
    - a refresh that fails warns, and `new` exits 0.
  - **`art doctor`:**
    - each row of the table;
    - two files in different states;
    - a run from a subfolder finds the listing.
  - **Intended edits:** the two tests in `src/cli/doctor.test.ts` that list the check ids in order gain `listing`, the tests in `src/cli/launch.test.ts` that list the built-ins' ids and usages in order gain `agents` after `skill`, and the other words lists that name the built-ins gain `agents`. No other existing expectation changes.
- **`check-bin`:** `art init` then `art agents` in a temporary project writes a block that lists `hello`, and `art doctor` reports `listing` as `ok`.

## After this spec (not part of it)

The coordinator measures, locally in `bench/`, with nothing committed:
- **Artemis 1.6.0** with the listing written by `art agents`;
- **the bash project with a hand-written listing** of every script and its usage, in the same format.

The README token claims change on that result, in a separate change. The measured project has 21 commands; a project near the 40-command fold, where long usage lines make the block cost more, is a follow-up measurement (Argos, spec 08 review).

## Decisions

- **The block, not a separate file:** agents read AGENTS.md first. A separate file is one more read.
- **A command of its own, not `art init`** (owner, 2026-12-24: "init is init, the name implies there are no commands"). `art init` keeps its contract, stays synchronous and loads no commands.
- **Named `agents`** (owner, 2026-12-24): it says the file it writes and who it is for. It reserves the word, so `doctor`'s words check warns about a project command with that name.
- **`art new` refreshes on its own,** so an agent that adds commands keeps the list right without being told. It never creates the block: only `art agents` does.
- **The block explains itself:** its first line tells the agent to call directly, whatever the pointer around it says.
