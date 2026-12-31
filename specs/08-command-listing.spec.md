# SPEC 08 — The command listing in AGENTS.md

> **Status:** Approved
> **Depends on:** SPEC 07 (released as `1.5.0`), `1.5.1`
> **Date:** 2026-12-24
> **Source:** the benchmark of 2026-12-24. With the commands and their usage lines in AGENTS.md, the agents of the ten-task suite spent about 25% fewer tokens and turns than with today's Artemis, on Haiku 5.5 and Sonnet 5.5, and every run passed. The owner then said: "add that and measure".
> **Release:** `1.6.0`

## Why this spec exists

An agent that opens an Artemis project reads AGENTS.md, then calls `art help --json --brief` to learn what exists, then calls the command it needs. That discovery call and its extra turn are most of what Artemis costs over plain scripts.

Put the list in AGENTS.md, and the agent calls the right command first. A list a person keeps by hand goes stale the first time a command is added. Artemis can write this one from the definitions and keep it current.

**Token rule:**
- The list is one line per command, and folds to topics in a large project.
- It is not free: AGENTS.md is read in every session, so the list costs tokens even in a session that runs no command (about 30 per command, about 650 for the 21 of the benchmark, about 1,200 at 40; above that it lists topics, plus every command that is in no topic). It pays off when agents call commands. The docs say both (part 4).

**How it stays current** (owner, 2026-12-24):
- **No word of its own,** and nothing is written on an ordinary run, which would race between parallel runs.
- **`art new` writes it,** so `art new` becomes the documented way to add a command.
- **`art doctor --fix` writes or updates it** for everything else.
- **`art help` warns** when it is stale.

## Scope

**In:**
1. The block and its text.
2. `art new` placing and refreshing it.
3. `art doctor`: the `listing` check, and `--fix`, which writes or updates the list.
4. `art help`: one warning on stderr when the list is stale.
5. `art init` finding its own pointer by both of its phrases.
6. The docs (the token cost, and `art new` as the way to add a command), the changelog and `1.6.0`.

**Out:**
- A published tool (`cli({ root })` has no `init`, `new` or `doctor`, and its `help` never warns about a list).
- Files other than AGENTS.md and CLAUDE.md.
- Any change to `help` output on stdout or in its JSON.
- Writing anything on a run of a project command.
- The token claims in the README beyond the cost bullet of part 4. The savings claim changes after the measurement that follows this release.

## 1. The block

A marked block, which Artemis owns, in AGENTS.md (and CLAUDE.md, see part 2):

```markdown
<!-- art:commands (written by art: art new and art doctor --fix update it, edits inside are replaced) -->
Every command is listed here: call the one you need directly, with `--json`, without `help --json --brief` first. `npx art help <command> --json` gives one command in full when its usage line is not enough.

- `npx art db reset [--keep-uploads]` Drop the local database (destructive, --dry-run)
- `npx art db status` Show applied and pending database migrations
- `npx art test` Run the unit tests
<!-- /art:commands -->
```

### The markers

- **`LISTING_START`** is `<!-- art:commands`.
  - The start line is a constant, and always says `art`: a published tool has no `new` or `doctor`, so `artemis.bin` must not change it. The command lines keep `<bin>`.
  - It is found by its prefix, so its explanatory text can change between versions.
- **`LISTING_END`** is `<!-- /art:commands -->`.
- **Matching:** a marker counts only at the start of a line. The block is the first start marker and the first end marker after it. A marker in the middle of a line (prose or an example) is ignored.

### What `commandListing(listing: BriefListing): string` writes

It is pure, in a new `src/cli/listing.ts`. Its input is `briefListing` of a manifest from which every command and topic whose first word is `help` or in `WORD_NAMES` was removed first, so a hidden command or topic (`init.js`, `commands/state/x.js`) counts in neither the topic counts nor the fold threshold. Aliases do not count. That filter is a pure `visibleManifest(manifest)` in `src/cli/listing.ts`, used by `art new`, `art doctor` and `art help`. Its output is LF line endings, with no trailing newline.

- **The start marker line,** then the **lead line** (as above, with `npx <bin>`, `bin` = `listing.brief.bin`), then a blank line, then the list, then the **end marker** line.
- **A folded list has its own lead line** (`LISTING_FOLDED_LEAD`): "This project has too many commands to list them all: open a topic with its line below, then call the command you need with `--json`."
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

**`findListing(text): ListingFound`** is pure, in `src/cli/listing.ts`. It finds the block once, for every caller: `{ kind: 'none' }`, `{ kind: 'complete', start, end, text }` or `{ kind: 'broken' }`, with `kind` from an as-const object.

**`placeListing(text, block, mode): { text: string; action: ListingAction }`** is pure, in the same file. It converts the block to the file's line ending (`eolOf`, exported from `agent-pointer.ts`).
- **`action`** is a value of the as-const `LISTING_ACTION`: `write`, `update`, `current`, `broken` or `skip`.
- **`mode`** is a value of the as-const `PLACE_MODE`:
  - `REPLACE_ONLY` allows rule 1 only;
  - `PLACE` adds rule 2 (`art new`, and CLAUDE.md under `doctor --fix`);
  - `APPEND` adds rules 2 and 3 (AGENTS.md under `doctor --fix`).
- A rule the mode does not allow gives `skip`.

1. **Replace.** The file has a start marker and an end marker after it: the lines from the start marker through the end marker are replaced by the block. Everything before and after is kept byte for byte. The action is `update`, or `current` when the result equals the text.
2. **Place after the pointer.** The file has the pointer of `art init` and no start marker. "The pointer" is a line that contains both `POINTER_LEAD` ("This project's commands run through", a new constant that `pointerText` also uses) and `POINTER_MARKER`; every version of the pointer has both. The block goes after the pointer's paragraph: at the first blank line after that line, or at the end of the file.
   - There is exactly one blank line before the block and one after it. An existing blank line counts, there are never two, and a line of only spaces is blank.
   - At the end of the file, the block ends with one line ending and no blank line after it.
3. **Append** (`APPEND` mode only). No pointer and no start marker: the block is appended at the end of the file, with the same blank-line rule. A file that only mentions `help --json --brief` gets the block at its end, not after that mention.
4. **Broken block.** A start marker with no end marker after it: nothing is placed, and the action is `broken`. `art doctor` reports it.

Rules 2 and 3 give the action `write`.

**Which files:**
- **Refreshing and checking:** `art new`, `art doctor` and `art help` refresh, check or compare every file among AGENTS.md and CLAUDE.md (in the project root) that has a block, once per real path. A CLAUDE.md that is a link to AGENTS.md is written and reported once.
- **First placement:**
  - **By `art new`:** rule 2 only (`PLACE`), in AGENTS.md and, under the CLAUDE.md rule below, in CLAUDE.md. It never appends by rule 3 and never creates a file. A project set up with `art init` gets its list from its first `art new`.
  - **By `art doctor --fix`:**
    - **AGENTS.md** gets the block by rule 2, or rule 3 without a pointer. A missing AGENTS.md is created, with `NEW_AGENTS_TITLE`, a blank line and the block, only when CLAUDE.md has no start marker (a broken block counts as having one) and does not get the block in this run. In a project whose only agent file is a CLAUDE.md with the pointer, the block goes there, and no AGENTS.md appears with a second copy.
    - **CLAUDE.md** gets it only by rule 2: when it exists, does not import AGENTS.md (`AGENTS_IMPORT`) and has the pointer. It never gets a block appended, and it is never created.
- **`art help`** writes nothing.

**Edges:**
- Reading and writing use `readTextIfExists`, `writeText`, `createExclusive` (a new AGENTS.md) and `realPathOrResolve` from `src/edges/files.ts`.
- They use `writeText`, not `writeAtomic`: its rename would replace a linked CLAUDE.md with a plain file.
- `src/edges/agents-file.ts` is not used: it reads the AGENTS.md shipped with Artemis.

### `art new`

After it writes the new command's file, `art new` brings the list up to date:
- it refreshes the block of each file that has a complete one (rule 1);
- it places a block by rule 2 (after `init`'s pointer) where there is none, as "Which files" says.

- **Loading:** `NewCommandFn` returns a promise. `new` imports the commands (`discover`) only when it has something to do: a file with a block, or a file with `init`'s pointer and no block. It loads nothing otherwise. Load warnings print on stderr, hidden by `--quiet`.
- **Failures:** any failure (reading, loading or writing) is a warning on stderr, `Warning: could not update the command listing in <file>: <reason>` (absolute path), hidden by `--quiet`. A load failure belongs to no single file: then `<file>` is every file concerned, joined with ", ", in one warning. `new` still exits `0`: the command file is written, and that is what `new` promised.
- **The result:** text prints `Wrote the command listing in <file>` (placed) or `Updated the command listing in <file>` (refreshed) after the `Created` line. Under `--json`, the result gains `listing` (absolute paths, placed or refreshed), only when at least one file was.

### `art help`: a warning when the list is stale

**When:** a run of the shipped `art` that printed help describing commands and returned exit `0`: the word `help` in any form, bare `art`, a topic shown (`art db`), and `--help` on a command or topic. `help --agents` and `help --authoring` do not count. Then it compares the block of each file that has a complete one with what would be written now (line endings normalized).
- **When one differs:** one line on stderr, `Warning: the command list in <file> is out of date: run art doctor --fix.` (`<file>` the file name; two files are joined as `AGENTS.md and CLAUDE.md`).
- **Hidden by `--quiet`.** It is never in the `--json` envelope, never changes the exit code, and nothing is written.
- **No warning when:**
  - no file has a block, or a block is broken (`doctor` reports that);
  - the files cannot be read (ignored, with a comment saying why: a warning must never make help fail);
  - the registry has any warning (a file that does not load, an alias clash), since then the list may differ for that reason alone.
- **Not on any other run,** and not for a published tool or a `run()` caller.
- **Placement:**
  - a pure `staleListings(files, block): string[]` in `src/cli/listing.ts`;
  - `RunOptions` gains an optional `onHelp(registry)` callback, which `run()` calls after it printed help describing commands with exit `0`;
  - the shipped route in `src/cli/launch.ts` passes it, as it passes `auditFile`; a published tool and a `run()` caller pass none;
  - the reads go through `readTextIfExists`.

### `art init`: finding its own pointer

`art init` decides that a file already has its pointer when the file has a line containing both `POINTER_LEAD` and `POINTER_MARKER`, the same rule `placeListing` uses, instead of any mention of `POINTER_MARKER`.

What `init` writes, its result and the rest of its contract do not change. It now adds its pointer in two cases where it used to skip it:
- a file whose only mention of `help --json --brief` is the block's lead line (a block written by `doctor --fix` before `init`);
- a hand-written AGENTS.md that names the command.

A file that already has the pointer still gets nothing.

### `art doctor`

One new check, `listing` (`DOCTOR_CHECK.LISTING`, added to the `as const` object), after `words`, and one new flag, `--fix`.

#### `art doctor --fix`

`art doctor [--fix] [--json] [--quiet]`. `--fix` writes or updates the command list, then runs every check as usual, so the `listing` check reports the state after the fix.
- **It fixes the list only.** Every other check's `fix` stays an instruction for a person.
- **What it writes:** the placement rules above ("First placement, by `art doctor --fix`"), through a pure `planFix({ dir, agents, claude }, block, mode): FixStep[]`, where `mode` is `APPEND` for `--fix` and `PLACE` for `art new` (both use it, so the per-file choice of import, pointer and link is made once). That is the `planAgents` already built, renamed, in `src/cli/listing-fix.ts`.
  - `agents` and `claude` are `TextFile | undefined`.
  - Each step is `{ path, action, text? }`, AGENTS.md first, with `action` a `ListingAction`.
- **Loading:** it loads the commands once, for both the fix and the checks. It prints no load warnings: the `commands` check lists them, as today. A registry with load errors still gets a list, without the broken commands, and the `commands` check fails as it does today.
- **Nothing to build from:** no project, a bad `artemis` key or a missing commands folder. `--fix` writes nothing (never an empty list over a good one), `fixed` has two empty arrays, and the checks report the problem with exit `1`, as today.
- **A broken block** is left alone. The `listing` check reports it.
- **A file it cannot read or write,** or a new AGENTS.md that `createExclusive` finds already there: it does not stop doctor. The other files are still fixed and every check still runs. Then doctor exits `1`, with the path and the reason in the error and the hint "Check that it is a file you can read and write.", in the failure envelope with its `checks` and `fixed`.
  - **Which error wins:** the file error wins over "N checks failed". Its message is "Could not <read|write> <path>: <reason>.", and two failures are joined with "; ". The hint is the one above.
  - **Text mode** prints the checks, then the usual Error and Hint lines.
  - **The `listing` check is unaffected:** a file that could not be written is still reported as out of date.
- **Text:** before the checks, one line per file it changed: `Wrote the command listing in <file>` or `Updated the command listing in <file>` (absolute paths). Nothing when it changed nothing.
- **`--json`:** with `--fix`, the output gains `fixed: { written: string[], updated: string[] }` (absolute paths, each always present). It goes in the result on success, and next to `checks` in the failure envelope when a check fails (`failureEnvelope` takes the key; docs/cli.md lists `fixed` among the envelope keys, around lines 55 and 71). Without `--fix`, there is no `fixed`.
- **Not destructive:** it changes nothing outside its own block, so it never asks. `--yes`, `--dry-run`, `--log` and any argument stay usage errors (exit `2`), as today.
- **The parser:** doctor's own `DOCTOR_FLAGS` gains `fix`. Its usage-error hint (today "doctor takes --quiet, --json and --help") becomes "doctor takes --fix, --quiet, --json and --help."
- **The `doctor` entry of `BUILTINS`:**
  - `DOCTOR_USAGE_LINE` becomes `doctor [--fix] [--quiet] [--json]`;
  - `flags` gains `fix: { type: 'boolean', description: 'Write or update the command list' }`;
  - so `help --json`, `art doctor --help` and the docs show it.

**`DoctorFacts` gains `listing`:**
- **Each file with a block, or one that cannot be read:** `{ path, text }`, `{ path, noEnd: true }` or `{ path, problem }`, where `problem` is the reason it could not be read.
- **The expected block,** or `undefined` when the commands could not be read.

| Case | Status | Message / fix |
| --- | --- | --- |
| The commands could not be read (no folder, bad settings) | `ok` | "Not checked: the commands could not be read." |
| A file cannot be read | `warn` | "Cannot read <file>: <reason>." / "Check that it is a file you can read." |
| No file has a start marker | `ok` | "No command listing: art doctor --fix writes one." |
| Every block equals the expected one (line endings normalized) | `ok` | "The command listing is up to date." |
| A block differs | `warn` | "The command listing in <file> is out of date." / "Run art doctor --fix to update it." |
| A start marker without an end | `warn` | "The command listing in <file> has no end marker." / "Put back the line `<!-- /art:commands -->` after it, or delete the block and run art doctor --fix." |

- **Order:**
  - The first row wins over everything.
  - Otherwise each file gives at most one sentence, from the first of these rows it matches: cannot be read, no end marker, out of date.
  - The two `ok` rows ("No command listing.", "up to date") apply only when no file gave a sentence.
- **`<file>`** is the file name (`AGENTS.md`, `CLAUDE.md`). `art doctor --fix` works from any folder of the project, so the fixes need no path.
- **More than one file:**
  - each file gets its own sentence, as above;
  - the sentences are joined with "; ", each keeping its capital and losing its trailing full stop except the last ("The command listing in AGENTS.md is out of date; The command listing in CLAUDE.md has no end marker.");
  - the fixes are joined the same way, and a fix that repeats is stated once.
- **Exit code:** a warning never makes `doctor` exit `1`.

## 3. Placement and rules

- **Pure:** `visibleManifest`, `findListing`, `commandListing`, `placeListing`, `staleListings` and the doctor comparison in `src/cli/listing.ts`, and `planFix` in `src/cli/listing-fix.ts`. Their types are in models.ts.
- **Removed from the build so far:**
  - the `agents` word: `AGENTS_WORD`, its `BUILTINS` entry, `SHIPPED_WORDS` row, usage line, help text and shadow warning;
  - `src/cli/agents-command.ts` and its tests;
  - every list of the binary's words goes back to what it was in 1.5.1.

  - `plain-words.ts` and the move of `assertCommandsFolder`/`missingCommandsError` to `project.ts` go back to 1.5.1, since each now has one user (`DOCTOR_FLAGS` returns, with `fix`).
  - The constants left from the word are renamed: `AGENTS_FILE_HINT` becomes `LISTING_FILE_HINT` (same text), and `AGENTS_APPEARED_REASON` becomes `LISTING_APPEARED_REASON`, "it appeared while art doctor --fix was running".

  `listing-files.ts` stays.
- **`listing-refresh.ts` changes,** for `art new`: it calls `planFix` in `PLACE` mode, loads when a file has a block or has the pointer without one, and returns `written` and `updated`.
- **The pointer check** (both phrases) lives in `agent-pointer.ts`, used by `init` and by `listing.ts`, which already imports from it (the other way round would be a circular import).
- **Constants:** markers, the start line, the lead line, `POINTER_LEAD`, the text lines and the warning go in `src/constants.ts` or `src/cli/constants.ts`, following where their neighbours live. The as-const rule applies to any value set.
- **No new suffix constants:** the note text is reused from `help.ts`.
- **The pointer:** its text and size are unchanged (`INIT_POINTER_MAX_BYTES`), apart from using `POINTER_LEAD`.

## 4. Docs, changelog, release

- **`art new` is the way to add a command.**
  - AGENTS.md "Adding a command": the opening ("Drop a file in the commands folder and the command exists") becomes "Add a command with `npx art new <words> --description \"...\"`: it writes the file and adds the command to the list in AGENTS.md. A file written by hand works too, but leaves the list stale until `art doctor --fix`."
  - Line 7, "There is no list to keep up to date", says the list in AGENTS.md is written by Artemis (`art new`, `art doctor --fix`).
- **The token cost, stated plainly:**
  - **README, "What to expect, and what not to":** a bullet. "**The command list in AGENTS.md costs tokens in every session.** About 30 per command (650 for 21 commands, about 1,200 at 40); above 40 it lists topics, plus every command that is in no topic. It pays off when agents call commands. It is a loss in sessions that never do: delete the block, and only `art new` or `art doctor --fix` puts it back."
  - **`docs/cli.md`:** the same numbers, in the section on the list.
- **AGENTS.md "Running the CLI":**
  - the `art new` bullet says it places and refreshes the list;
  - the `art doctor` bullet gains the `listing` check and `--fix`;
  - the `help` sentence mentions the stale-list warning.
  - Each of these lists of words stays as in 1.5.1 (no `agents`).
- **AGENTS.md "Calling a command":** one line saying that a project whose AGENTS.md has a command listing can be called directly from it. `help --agents` stays under `AGENTS_DOC_MAX_BYTES` (5,120), and the cap does not move.
- **`src/cli/constants.ts`:** `NEW_HELP` and `DOCTOR_HELP` (with `--fix`) follow.
- **`docs/cli.md`:**
  - a section on the list, with the example block, how it is written (`new`, `doctor --fix`) and the warning;
  - the new, doctor and help sections.
- **README Quick start:** "`art new` writes the file of a new command and adds it to the list of commands in AGENTS.md, so an agent calls the right one first."
- **`docs/upgrading.md`:** the `agents` entry is removed. "Upgrading to 1.6" says:
  - `art new` now edits AGENTS.md (its own block) and loads the commands;
  - `art init` run again now adds its pointer to a file whose owner reworded the pointer in their own words, since it recognises only its own text.
- **`CHANGELOG.md`,** `## 1.6.0 (<date>)`, adjusted at merge:
  - **Added:**
    - "The list of commands in AGENTS.md: `art new` writes it and `art doctor --fix` writes or updates it."
    - "The `listing` check of `art doctor`."
    - "`art help` warns on stderr when the list is out of date."
  - **Changed:**
    - "`art new` places and refreshes the list."
    - "`art init` recognises its pointer by both of its phrases."
- **`package.json`:** `1.6.0`, with the `release` label.

## Acceptance

- `pnpm run test:all`, build, `check-exports`, `check-bin` and `check-lock` pass. CI passes on Linux and Windows.
- **Tests beside their source,** one case each:
  - **`commandListing`:**
    - the lead line;
    - one command line;
    - the destructive suffix, the dry-run suffix and both (three tests);
    - the order;
    - a folded project lists topics with their counts;
    - a topic of one command reads `(1 command)`;
    - a topic without a description has no double space;
    - the top-level commands come after the topics;
    - a custom `bin`;
    - built-ins left out;
    - no commands;
    - a description with a line break;
    - a usage with a backtick;
    - a folded list has the folded lead line.
  - **`visibleManifest`:**
    - a hidden command (`init.js`) is removed;
    - a hidden topic (`state/`) and its commands are removed;
    - a command named `help` is removed;
    - a project of 41 commands, one of them hidden, no longer folds.
  - **`findListing`:**
    - none;
    - complete;
    - broken;
    - an end marker before the start counts as broken.
  - **`placeListing`:**
    - rule 1, with the text around the block kept byte for byte;
    - rule 1 with no change;
    - a marker in the middle of a line ignored;
    - rule 2 after the pointer, with one blank line on each side;
    - rule 2 when the pointer is the last paragraph;
    - rule 3, a file that only mentions `help --json --brief`;
    - rule 4, a broken block;
    - CRLF kept.
  - **`planFix`** (the renamed `planAgents` tests):
    - write;
    - update;
    - current;
    - broken;
    - CLAUDE.md without a pointer skipped;
    - a linked CLAUDE.md once;
    - `PLACE` with no AGENTS.md creates nothing;
    - `PLACE` with an AGENTS.md that has no pointer and no block skips it.
  - **`art doctor --fix`:**
    - a project with a pointer gets the block after it;
    - a project with no AGENTS.md gets one;
    - a second run changes nothing and prints no fix line;
    - after a command file is added by hand, it updates the block;
    - it runs from a subfolder;
    - a broken command file is left out, and the `commands` check lists it;
    - `--json` has `fixed` with `written` and `updated`;
    - `--json` without `--fix` has no `fixed`;
    - only CLAUDE.md with the pointer: the block goes there and no AGENTS.md is created;
    - a broken block is left alone and the check warns;
    - a file it cannot write, in text: the checks print, then the Error and Hint lines, exit 1;
    - the `listing` check after `--fix` is `ok`;
    - `--fix` with an argument exits 2;
    - `--fix` with `--yes` exits 2;
    - `--fix` with `--dry-run` exits 2;
    - nothing to build from: no project, no commands folder, a bad `artemis` key (three tests), nothing written and exit 1;
    - a file it cannot write, with `--json`: the checks still run, exit 1, `checks` and `fixed` in the envelope;
    - a broken command file: the list is written, doctor exits 1, `fixed` in the failure envelope.
  - **`art new`:**
    - refreshes an existing block, with `listing` in the JSON;
    - after `init`'s pointer, a project with no block gets one;
    - no pointer and no block: nothing is placed and nothing is loaded;
    - a refresh that fails warns, and `new` exits 0.
  - **`art help`, the warning:**
    - a stale block prints the warning on stderr;
    - a topic shown (`art db`) warns;
    - `--help` on a command warns;
    - `help --agents` does not;
    - the `help` of a published tool never warns;
    - `--quiet` hides it;
    - under `--json`, stdout is still one object;
    - a current block prints nothing;
    - no block prints nothing;
    - a load error prints no warning;
    - help writes nothing (the file is unchanged);
    - `staleListings`: stale, current, broken and no block (four tests).
  - **`art init`:**
    - a block written before `init`: the pointer is added;
    - a hand-written AGENTS.md that names `help --json --brief` gets the pointer;
    - a file with the pointer still gets nothing.
  - **`art doctor`:**
    - each row of the table;
    - two files in different states;
    - a run from a subfolder checks the files of the project root;
    - an AGENTS.md that cannot be read.
  - **Intended edits:** the two tests in `src/cli/doctor.test.ts` that list the check ids in order gain `listing`, the built-in lists return to their 1.5.1 contents, and doctor's healthy-check count includes `listing`. `src/cli/agent-pointer.test.ts:127` (a file that mentions the command in its own words is left alone) now expects the pointer to be added. No other existing expectation changes.
- **`check-bin`:** `art init`, then `art new greet --description "Greet"`, in a temporary project writes a block that lists `hello` and `greet`, and `art doctor` reports `listing` as `ok`.

## After this spec (not part of it)

The coordinator measures, locally in `bench/`, with nothing committed:
- **Artemis 1.6.0** with the listing written by `art doctor --fix`;
- **the bash project with a hand-written listing** of every script and its usage, in the same format.

The README token claims change on that result, in a separate change. The measured project has 21 commands; a project near the 40-command fold, where long usage lines make the block cost more, is a follow-up measurement (Argos, spec 08 review).

## Decisions

- **The block, not a separate file:** agents read AGENTS.md first. A separate file is one more read.
- **Not `art init`** (owner, 2026-12-24: "init is init, the name implies there are no commands").
- **No `agents` word, and no write on ordinary runs** (owner, 2026-12-24: "every run of art can create race conditions, but the concept of agents command feels off"). The list is written when commands change (`art new`) or on request (`art doctor --fix`), and `help` warns when it is stale.
- **`art new` is the way to add a command** (owner, 2026-12-24: "we need to enforce the practice of using new for every new command"). A file written by hand still works. The stale list is the signal, and `doctor --fix` is the repair.
- **`art new` points to `doctor --fix` for the stub it fills in** (owner, 2026-12-31, after trying it: filling in the stub left the list stale and nothing said so). When `new` wrote the list, it prints a second Next: line, `<bin> doctor --fix  # after you fill in <id>: updates its line in <files>` (the reason a shell comment, so the line pastes; `next` under `--json` holds `<bin> doctor --fix` alone), and the stub carries a second comment line saying to run `art doctor --fix` once it is filled in. Still no write on ordinary runs.
- **The cost is stated** (owner, 2026-12-24: "make it clear that the tokens usage will increase on list of commands").
- **`art init` finds its own pointer by both of its phrases** (owner, 2026-12-24). Any mention of `help --json --brief` used to count, so a list written before `init` left no pointer.
- **The block explains itself:** its first line tells the agent to call directly, whatever the pointer around it says.
- **The lead line says not to run `help --json --brief` first** (benchmark, 2026-12-24). Below a pointer that says "Start with `help --json --brief`", Haiku 5.5 still ran discovery in 10 of 50 runs and spent 7% more tokens than with a hand-made list. With this line it ran discovery in none and spent 0.93 M tokens against 0.96 M for scripts with a hand-written list.
