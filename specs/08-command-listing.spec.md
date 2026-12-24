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
- **The list appears and stays current without anyone running a command** (owner, 2026-12-24: "my concern is that people will not run agents command"). `art new` places it after `init`'s pointer, and every run of the shipped `art` refreshes a stale one (part 2, "Keeping it current"). `"artemis": { "agentsList": false }` turns that off. A project that has neither `init`'s pointer nor a block gets nothing until someone runs `art agents`.

## Scope

**In:**
1. The block and its text.
2. A new word of the shipped `art`, `art agents`, that writes the block and brings it up to date. `art init` does not change: it sets up a project, which has no commands to list yet (owner, 2026-12-24).
3. `art new` refreshing it.
4. `art doctor` saying when it is stale.
5. The docs, the changelog and `1.6.0`.

**Out:**
- A published tool (`cli({ root })` has no `init`, `new`, `doctor` or `agents`; a tool's own `agents` command still runs).
- Files other than AGENTS.md and CLAUDE.md.
- Any change to `help` output.
- The token claims in the README. They change after the measurement that follows this release, in a separate change.

## 1. The block

A marked block, which Artemis owns, in AGENTS.md (and CLAUDE.md, see part 2):

```markdown
<!-- art:commands (written by art: run `npx art agents` to update it, edits inside are replaced) -->
Every command is listed here: call the one you need directly, with `--json`, without `help --json --brief` first. `npx art help <command> --json` gives one command in full when its usage line is not enough.

- `npx art db reset [--keep-uploads]` Drop the local database (destructive, --dry-run)
- `npx art db status` Show applied and pending database migrations
- `npx art test` Run the unit tests
<!-- /art:commands -->
```

### The markers

- **`LISTING_START`** is `<!-- art:commands`.
  - The start line is a constant, and always says `npx art agents`: a published tool has no `agents` word, so `artemis.bin` must not change it (as the doctor fixes say `art agents`). The command lines keep `<bin>`.
  - It is found by its prefix, so its explanatory text can change between versions.
- **`LISTING_END`** is `<!-- /art:commands -->`.
- **Matching:** a marker counts only at the start of a line. The block is the first start marker and the first end marker after it. A marker in the middle of a line (prose or an example) is ignored.

### What `commandListing(listing: BriefListing): string` writes

It is pure, in a new `src/cli/listing.ts`. Its input is `briefListing` of a manifest from which every command and topic whose first word is `help` or in `WORD_NAMES` was removed first, so a hidden command or topic (`init.js`, `commands/state/x.js`) counts in neither the topic counts nor the fold threshold. Aliases do not count. That filter is a pure `visibleManifest(manifest)` in `src/cli/listing.ts`, used by `art agents`, `art new` and doctor. Its output is LF line endings, with no trailing newline.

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

**`findListing(text): ListingFound`** is pure, in `src/cli/listing.ts`. It finds the block once, for every caller: `{ kind: 'none' }`, `{ kind: 'complete', start, end, text }` or `{ kind: 'broken' }`, with `kind` from an as-const object.

**`placeListing(text, block, mode): { text: string; action: ListingAction }`** is pure, in the same file. It converts the block to the file's line ending (`eolOf`, exported from `agent-pointer.ts`).
- **`action`** is a value of the as-const `LISTING_ACTION`: `write`, `update`, `current`, `broken` or `skip`.
- **`mode`** is a value of the as-const `PLACE_MODE`:
  - `REPLACE_ONLY` allows rule 1 only (`art new`, and CLAUDE.md's refresh);
  - `PLACE` adds rule 2 (CLAUDE.md under `art agents`);
  - `APPEND` adds rules 2 and 3 (AGENTS.md under `art agents`).
- A rule the mode does not allow gives `skip`.

1. **Replace.** The file has a start marker and an end marker after it: the lines from the start marker through the end marker are replaced by the block. Everything before and after is kept byte for byte. The action is `update`, or `current` when the result equals the text.
2. **Place after the pointer.** The file has the pointer of `art init` and no start marker. "The pointer" is a line that contains both `POINTER_LEAD` ("This project's commands run through", a new constant that `pointerText` also uses) and `POINTER_MARKER`; every version of the pointer has both. The block goes after the pointer's paragraph: at the first blank line after that line, or at the end of the file.
   - There is exactly one blank line before the block and one after it. An existing blank line counts, there are never two, and a line of only spaces is blank.
   - At the end of the file, the block ends with one line ending and no blank line after it.
3. **Append** (`APPEND` mode only). No pointer and no start marker: the block is appended at the end of the file, with the same blank-line rule. A file that only mentions `help --json --brief` gets the block at its end, not after that mention.
4. **Broken block.** A start marker with no end marker after it: nothing is placed, and the action is `broken`. `art doctor` reports it.

Rules 2 and 3 give the action `write`.

**Which files:**
- **Refreshing and checking:** `art agents`, `art new` and `art doctor` refresh or check every file among AGENTS.md and CLAUDE.md (in the project root) that has a block, once per real path. A CLAUDE.md that is a link to AGENTS.md is written and reported once.
- **First placement, only by `art agents`:**
  - **AGENTS.md** gets the block by rule 2, or rule 3 without a pointer. A missing AGENTS.md is created, with `NEW_AGENTS_TITLE`, a blank line and the block, only when CLAUDE.md has no start marker (a broken block counts as having one) and does not get the block in this run. In a project whose only agent file is a CLAUDE.md with the pointer, the block goes there, and no AGENTS.md appears with a second copy.
  - **CLAUDE.md** gets it only by rule 2: when it exists, does not import AGENTS.md (`AGENTS_IMPORT`) and has the pointer. It never gets a block appended, and it is never created.
- **`art new`** refreshes (rule 1), and places the block by rule 2 (`PLACE` mode) in the files that get it first. It never appends by rule 3 and never creates AGENTS.md. This is how a project set up with `art init` gets its list without any extra command.
- **Every other run** only refreshes (rule 1); see "Keeping it current".

**Edges:**
- Reading and writing use `readTextIfExists`, `writeText`, `createExclusive` (a new AGENTS.md) and `realPathOrResolve` from `src/edges/files.ts`.
- They use `writeText`, not `writeAtomic`: its rename would replace a linked CLAUDE.md with a plain file.
- `src/edges/agents-file.ts` is not used: it reads the AGENTS.md shipped with Artemis.

### `art agents`

A new word of the shipped `art`, like `skill` and `doctor`: `AGENTS_WORD = 'agents'`.
- **Where it is added:** the `SHIPPED_WORDS` table in `launch.ts`, and `BUILTINS`, right after `skill`, with:
  - `AGENTS_USAGE_LINE = 'agents [--quiet] [--json]'`;
  - the description "Write the list of commands into AGENTS.md";
  - `args: []`, `flags: {}`, `examples: ['agents']`.
- **What follows from `BUILTINS`:** `WORD_NAMES`, `help --json`'s `builtins` and doctor's words check all derive from it, so they need no change of their own.
- **A project command called `agents`:** `art agents` warns about it on stderr, hidden by `--quiet`, as `skill` does (`AGENTS_SHADOW_WARNING`).

- **Usage:** `art agents [--json] [--quiet]`. It takes no arguments and no other flags. `--help` and `--help --json` are as for the other words. `--dry-run` and `--log` are usage errors (exit `2`), as for every built-in word; so are `--yes` and any argument, as for `init` and `doctor`.
  - It is not destructive: it changes nothing outside its own block, so it never asks.
- **What it does:**
  1. Finds the project with `projectOrThrow`, then checks the commands folder with `assertCommandsFolder`. That function and `missingCommandsError` move from `launch.ts` to `src/cli/project.ts`, and both callers use them. It works from any folder inside the project and never creates one.
  2. Loads the commands (`discover`). Each load warning goes to stderr once, hidden by `--quiet`. Commands that do not load are left out, as `help` leaves them out.
  3. Builds the block (`commandListing`) and places or refreshes it in each file, by the rules above.
- **No project** (no `package.json` upwards that is one, or no commands folder): exit `1` with the hint `projectOrThrow` or `assertCommandsFolder` gives.
- **A broken block** (rule 4): that file is left alone, with a warning on stderr hidden by `--quiet`: `Warning: <path> has a command listing with no end marker; put back the line <!-- /art:commands --> or delete the block.`
  - The file is listed in `broken` and gets no other text line.
  - When no file was written, updated or current, nothing was done. No broken-block warning prints, and it throws a `CommandError` (exit `1`) with the message "The command listing in <paths> has no end marker." (`<paths>` is every broken path, joined with ", ") and the hint "Put back the line <!-- /art:commands --> after it, or delete the block and run art agents again." Otherwise it warns and exits `0`.
- **A file it cannot read or write,** or a new AGENTS.md that `createExclusive` finds already there (it appeared during the run): exit `1`, with the path and the reason in the error, and the hint "Check that it is a file you can read and write." Files already written stay written.
- **Text output** (`<file>` is the absolute path): one line per file, `Wrote the command listing in <file>` (placed), `Updated the command listing in <file>` (changed) or `The command listing in <file> is up to date.`
- **`--json`:** the result is `{ written: string[], updated: string[], current: string[], broken: string[] }`, absolute paths. Each key is always present, as an empty array when it has none.
- **Pure core:** `planAgents({ dir, agents, claude }, block): AgentsStep[]`, in `src/cli/agents.ts`. The command is in `src/cli/agents-command.ts`, mirroring `skill.ts` and `skill-command.ts`.
  - **Input:** `agents` and `claude` are `TextFile | undefined` (missing files are `undefined`), and `dir` is the project root, where a missing AGENTS.md is created.
  - **Output:** one `{ path, action, text? }` per file, AGENTS.md first. `action` is a `ListingAction`, a value of `LISTING_ACTION`, the same object `placeListing` uses. `text` is there for `write` and `update`.
  - **The command** reads the files, calls it and writes.
- **`art init` is unchanged:** its code, result, text and contract stay as in 1.5.1.

### `art new`

After it writes the new command's file, `art new` brings the list up to date:
- it refreshes the block of each file that has a complete one (rule 1);
- it places a block by rule 2 (after `init`'s pointer) in AGENTS.md, and in CLAUDE.md under the first-placement rule, when the file has none.

It never appends (rule 3) and never creates a file. With `agentsList: false` it does neither.

- **Loading:** `NewCommandFn` returns a promise. `new` imports the commands (`discover`) only when it has something to do: a file with a block, or a file with `init`'s pointer and no block. It loads nothing otherwise. Load warnings print on stderr, hidden by `--quiet`.
- **Failures:** any failure (reading, loading or writing) is a warning on stderr, `Warning: could not update the command listing in <file>: <reason>` (absolute path), hidden by `--quiet`. A load failure belongs to no single file: then `<file>` is every file concerned, joined with ", ", in one warning. `new` still exits `0`: the command file is written, and that is what `new` promised.
- **The result:** text prints `Wrote the command listing in <file>` (placed) or `Updated the command listing in <file>` (refreshed) after the `Created` line. Under `--json`, the result gains `listing` (absolute paths, placed or refreshed), only when at least one file was.

### Keeping it current

Every run of the shipped `art` that has loaded the project's commands checks the list after the command finishes, and rewrites a block that is stale. That covers a project command, `help` in all its forms, and an unknown command.

- **Only a complete block is refreshed** (rule 1, `REPLACE_ONLY`). Nothing is placed, appended or created, so a project gets text only where `art agents` or `art new` put a block.
- **Only when stale:** the block is rewritten only when it differs from what would be written now (line endings normalized). Most runs read and compare, and write nothing.
- **Never under `--dry-run`,** which promises that nothing changes.
- **Silent:**
  - nothing on stdout, nothing in the `--json` envelope, and no change to the exit code;
  - a failure to read or write (a read-only checkout, a CI job, a file being written by a parallel run) is ignored;
  - `art doctor`'s `listing` check is where a list that could not be refreshed shows up.
- **Parallel runs:** the write goes through `writeAtomic` on the file's real path (`realPathOrResolve`), so a linked CLAUDE.md stays a link and two runs writing at once leave one complete block. Both write the same text.
- **Not for a published tool** (`cli({ root })`): it never writes into the project of the user who installed it. Not for `run()` callers either.
- **Not for the other built-in words** (`init`, `state`, `skill`, `doctor`, `history`): they do not load the commands for this, and `doctor` reports and never fixes. `agents` and `new` do their own writing, as above.
- **Commands that do not load** are left out, as everywhere. A run whose registry has load errors does not refresh, so a broken file never removes a command from the list by surprise.
- **Placement:** after the command's own output and audit line, in `src/cli/launch.ts` (the shipped route), through a pure `refreshPlan(files, block)` (in `src/cli/listing.ts`) that returns the files to write. The read and write go through the edges in `src/edges/files.ts`.

### The setting

`"artemis": { "agentsList": false }` in the project's `package.json` turns off the automatic part: `art new` neither places nor refreshes, and runs do not refresh.
- `art agents` still writes when it is run: running it is asking for it.
- `art doctor` still checks.
- `true` (the default) and `false` are the only values. Anything else is the existing error for a bad `artemis` key, and the shape hint in `settings.ts` names `agentsList`.

### `art init`: finding its own pointer

`art init` decides that a file already has its pointer when the file has a line containing both `POINTER_LEAD` and `POINTER_MARKER`, the same rule `placeListing` uses, instead of any mention of `POINTER_MARKER`.

What `init` writes, its result and the rest of its contract do not change. It now adds its pointer in two cases where it used to skip it:
- a file whose only mention of `help --json --brief` is the block's lead line (`art agents` run before `art init`);
- a hand-written AGENTS.md that names the command.

A file that already has the pointer still gets nothing.

### `art doctor`

One new check, `listing` (`DOCTOR_CHECK.LISTING`, added to the `as const` object), after `words`.

**`DoctorFacts` gains `listing`:**
- **Each file with a block, or one that cannot be read:** `{ path, text }`, `{ path, noEnd: true }` or `{ path, problem }`, where `problem` is the reason it could not be read.
- **The expected block,** or `undefined` when the commands could not be read.

| Case | Status | Message / fix |
| --- | --- | --- |
| The commands could not be read (no folder, bad settings) | `ok` | "Not checked: the commands could not be read." |
| A file cannot be read | `warn` | "Cannot read <file>: <reason>." / "Check that it is a file you can read." |
| No file has a start marker | `ok` | "No command listing." |
| Every block equals the expected one (line endings normalized) | `ok` | "The command listing is up to date." |
| A block differs | `warn` | "The command listing in <file> is out of date." / "Run art agents to update it." |
| A start marker without an end | `warn` | "The command listing in <file> has no end marker." / "Put back the line `<!-- /art:commands -->` after it, or delete the block and run art agents." |

- **Order:**
  - The first row wins over everything.
  - Otherwise each file gives at most one sentence, from the first of these rows it matches: cannot be read, no end marker, out of date.
  - The two `ok` rows ("No command listing.", "up to date") apply only when no file gave a sentence.
- **`<file>`** is the file name (`AGENTS.md`, `CLAUDE.md`). `art agents` works from any folder of the project, so the fixes need no path.
- **More than one file:**
  - each file gets its own sentence, as above;
  - the sentences are joined with "; ", each keeping its capital and losing its trailing full stop except the last ("The command listing in AGENTS.md is out of date; The command listing in CLAUDE.md has no end marker.");
  - the fixes are joined the same way, and a fix that repeats is stated once.
- **Exit code:** a warning never makes `doctor` exit `1`.

## 3. Placement and rules

- **Pure:** `visibleManifest`, `findListing`, `commandListing`, `placeListing` and the doctor comparison in `src/cli/listing.ts`, and `planAgents` in `src/cli/agents.ts`. Their types are in models.ts.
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
- **The automatic part, in docs:**
  - AGENTS.md "Running the CLI": the `art agents` bullet says that `art new` places the list and every run keeps it current, and that `agentsList: false` turns that off;
  - the settings bullet gains `agentsList`;
  - docs/cli.md says the same, with the rules of "Keeping it current";
  - README's sentence becomes "`art new` writes the list of your commands into AGENTS.md and every run keeps it current, so an agent calls the right one first."
  - CHANGELOG **Added:** "The command list in AGENTS.md is placed by `art new` and kept current by every run (`agentsList: false` turns it off)."
  - CHANGELOG **Changed:** "`art init` recognises its pointer by both of its phrases."
- **`src/cli/constants.ts`:** the help text of `agents` (`AGENTS_HELP`, like `SKILL_HELP`); `NEW_HELP` and `DOCTOR_HELP` follow.
- **`docs/cli.md`:** an `art agents` section with the example block; the new and doctor sections; the lists of the binary's words (around lines 39, 134 and 344) gain `agents`.
- **The other lists of words:** README.md:154 gains `agents` (and the `new` it lacks today), and `scripts/check-bin.mjs`:368, which asserts the list, gains `agents`.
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
    - a folded project lists topics with their counts;
    - a topic of one command reads `(1 command)`;
    - a topic without a description has no double space;
    - the top-level commands come after the topics;
    - a custom `bin`;
    - built-ins left out;
    - no commands;
    - a description with a line break;
    - a usage with a backtick.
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
    - `--json` has `written`, `updated`, `current` and `broken`;
    - `--dry-run`, `--log`, `--yes` and an argument each exit 2 (four tests);
    - no project exits 1;
    - a missing commands folder exits 1;
    - only CLAUDE.md with the pointer: the block goes there and no AGENTS.md is created;
    - a lone broken block exits 1 with the hint;
    - a broken block next to a good file warns, exits 0 and is in `broken`;
    - a file it cannot write exits 1 with the hint;
    - a published tool's own `agents` command still runs;
    - a project command called `agents` is warned about by `art agents`;
    - a project command called `agents` is reported by doctor's words check.
  - **`art new`:**
    - refreshes an existing block, with `listing` in the JSON;
    - places nothing and loads nothing where there is no block;
    - a refresh that fails warns, and `new` exits 0.
  - **`art new`, placing:**
    - after `init`'s pointer, a project with no block gets one;
    - no pointer and no block: nothing is placed and nothing is loaded;
    - `agentsList: false`: nothing is placed or refreshed.
  - **Keeping it current:**
    - after a command file is added by hand, a run of a project command updates the block;
    - `help` updates it;
    - a run with nothing changed writes nothing (the file's mtime is unchanged);
    - `--dry-run` writes nothing;
    - a read-only AGENTS.md: the run's output, envelope and exit code are unchanged;
    - a load error: no refresh;
    - no block: nothing is written;
    - `agentsList: false`: no refresh;
    - a published tool writes nothing into the project;
    - `refreshPlan`: stale, current, broken and no block (four tests).
  - **The setting:**
    - `agentsList: "no"` is the bad-key error.
  - **`art init`:**
    - `art agents` then `art init`: the pointer is added;
    - a hand-written AGENTS.md that names `help --json --brief` gets the pointer;
    - a file with the pointer still gets nothing (existing tests unchanged).
  - **`art doctor`:**
    - each row of the table;
    - two files in different states;
    - a run from a subfolder checks the files of the project root;
    - an AGENTS.md that cannot be read.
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
- **Automatic, not a command to remember** (owner, 2026-12-24). `art new` places the list after `init`'s pointer, and every run refreshes a stale one, silently, only where a block exists, never under `--dry-run`, and never from a published tool. `agentsList: false` turns that off. `art agents` stays for a project that was not set up with `init`, and to force a refresh.
- **`art init` finds its own pointer by both of its phrases** (owner, 2026-12-24). Any mention of `help --json --brief` used to count, so `art agents` then `art init` left no pointer.
- **The block explains itself:** its first line tells the agent to call directly, whatever the pointer around it says.
- **The lead line says not to run `help --json --brief` first** (benchmark, 2026-12-24). Below a pointer that says "Start with `help --json --brief`", Haiku 5.5 still ran discovery in 10 of 50 runs and spent 7% more tokens than with a hand-made list. With this line it ran discovery in none and spent 0.93 M tokens against 0.96 M for scripts with a hand-written list.
