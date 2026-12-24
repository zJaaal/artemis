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
- A project that never runs `art init` gets nothing new.

## Scope

**In:**
1. The block and its text.
2. `art init` writing it and bringing it up to date.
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
<!-- art:commands (written by art: run `npx art init` to update it, edits inside are replaced) -->
Call the one you need directly, with `--json`; `npx art help <command> --json` gives one command in full.

- `npx art db reset [--keep-uploads]` Drop the local database (destructive, --dry-run)
- `npx art db status` Show applied and pending database migrations
- `npx art test` Run the unit tests
<!-- /art:commands -->
```

### The markers

- **`LISTING_START`** is `<!-- art:commands`.
  - The whole start line is a constant template with `bin`: `` <!-- art:commands (written by <bin>: run `npx <bin> init` to update it, edits inside are replaced) --> ``.
  - It is found by its prefix, so its explanatory text can change between versions.
- **`LISTING_END`** is `<!-- /art:commands -->`.
- **Matching:** a marker counts only at the start of a line. The block is the first start marker and the first end marker after it. A marker in the middle of a line (prose or an example) is ignored.

### What `commandListing(listing: BriefListing): string` writes

It is pure, in a new `src/cli/listing.ts`. Its input is `briefListing(manifest(...))`, minus the project commands hidden by a word of the binary (`init.js` is not listed as a command). Its output is LF line endings, with no trailing newline.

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
3. **Leave alone.** No pointer and no start marker: nothing is placed (`changed: false`). A file that only mentions `help --json --brief` gets nothing.
4. **Broken block.** A start marker with no end marker after it: nothing is placed (`changed: false`). `art doctor` reports it.

**Which files:**
- **Refreshing and checking:** `art init`, `art new` and `art doctor` refresh or check every file among AGENTS.md and CLAUDE.md (in the project root) that has a block, once per real path. A CLAUDE.md that is a link to AGENTS.md is written and reported once.
- **First placement (rule 2):** only into the files that get the pointer today. That is AGENTS.md, and CLAUDE.md when it exists and does not import AGENTS.md (`AGENTS_IMPORT`).

**Edges:**
- Reading and writing use `readTextIfExists`, `writeText` and `realPathOrResolve` from `src/edges/files.ts`.
- They use `writeText`, not `writeAtomic`: its rename would replace a linked CLAUDE.md with a plain file.
- `src/edges/agents-file.ts` is not used: it reads the AGENTS.md shipped with Artemis.

### `art init`

- **The flow:** `initProject` and `InitProjectFn`/`InitCommandFn` return promises, and the existing callers and tests await them.
  1. It reads, plans and applies its plan as today (pointer appended, sample command written).
  2. It runs `discover` on the commands folder.
  3. It refreshes or places the listing in each file, per the rules above, as a second step.
  - Init now imports the project's command files. Their load warnings go into the result's `warnings`, which are printed as today and hidden by `--quiet`. Commands that do not load are left out of the listing, as `help` leaves them out.
- **The result** gains `listing: string[]`: the absolute paths whose block was placed or updated.
  - They are never added to `created` or `changed`, so a new AGENTS.md is in both `created` and `listing`.
  - Text prints one line each, `Updated the command listing in <file>`, after the `Created` and `Changed` lines.
  - "Already a project: nothing to create." prints only when `listing` is empty too.
  - Under `--json`, `listing` is in the result (an empty array when nothing changed, like `created`).
- **The contract,** in every place it is stated:
  - AGENTS.md says today: "It never overwrites a file (it only appends), and running it again changes nothing".
  - It becomes: "It never overwrites a file (it only appends), except its own marked command listing, which it brings up to date: running it again changes nothing unless the commands changed."

### `art new`

After it writes the new command's file, `art new` refreshes the block of each file that already has a complete one (rule 1 only; it never places a block where there is none).

- **Loading:** `NewCommandFn` returns a promise. `new` imports the commands (`discover`) only when at least one file has a block, and loads nothing otherwise. Load warnings print on stderr, hidden by `--quiet`.
- **Failures:** any failure of the refresh (reading, loading or writing) is one warning on stderr, `Warning: could not update the command listing in <file>: <reason>`, hidden by `--quiet`. `new` still exits `0`: the command file is written, and that is what `new` promised.
- **The result:** text prints `Updated the command listing in <file>` after the `Created` line. Under `--json`, the result gains `listing` (absolute paths), only when at least one file was refreshed.

### `art doctor`

One new check, `listing` (`DOCTOR_CHECK.LISTING`, added to the `as const` object), after `words`.

**`DoctorFacts` gains `listing`:**
- **Each file with a block:** its path, and its block's text or `noEnd: true`.
- **The expected block,** or `undefined` when the commands could not be read.

| Case | Status | Message / fix |
| --- | --- | --- |
| The commands could not be read (no folder, bad settings) | `ok` | "Not checked: the commands could not be read." |
| No file has a start marker | `ok` | "No command listing." |
| Every block equals the expected one (line endings normalized) | `ok` | "The command listing is up to date." |
| A block differs | `warn` | "The command listing in <file> is out of date." / "Run art init in <project root> to update it." |
| A start marker without an end | `warn` | "The command listing in <file> has no end marker." / "Put back the line `<!-- /art:commands -->` after it, or delete the block and run art init in <project root>." |

- **More than one file:** each file gets its own sentence (a missing end marker wins over out of date for that file). The messages are joined with "; ", and so are the fixes, as `words` and `state` do.
- **Exit code:** a warning never makes `doctor` exit `1`.

## 3. Placement and rules

- **Pure:** `commandListing`, `placeListing` and the doctor comparison, in `src/cli/listing.ts`. Their types are in models.ts.
- **Constants:** markers, the start-line template, the lead line, `POINTER_LEAD` and the init/new text lines go in `src/constants.ts` or `src/cli/constants.ts`, following where their neighbours live. The as-const rule applies to any value set.
- **No new suffix constants:** the note text is reused from `help.ts`.
- **The pointer:** its text and size are unchanged (`INIT_POINTER_MAX_BYTES`), apart from using `POINTER_LEAD`.

## 4. Docs, changelog, release

- **`AGENTS.md`:**
  - **Line 7,** "There is no list to keep up to date": add that the list in AGENTS.md is written and updated by Artemis.
  - **The `art init` bullet:** the listing, and the contract sentence, exactly as above.
  - **The `art new` and `art doctor` bullets:** the refresh, and the `listing` check.
  - **"Calling a command":** one line saying that a project set up with `art init` lists its commands in AGENTS.md, so an agent can call directly. `help --agents` prints this section under `AGENTS_DOC_MAX_BYTES` (5,120; it is at 4,804), so this line adds at most 315 bytes, and the cap does not move.
- **`src/cli/constants.ts`:** `INIT_HELP` ("Nothing that exists is overwritten"), `NEW_HELP` and `DOCTOR_HELP` follow.
- **Comments:** the contract comments in `src/models.ts` (around the init types) and above `planInit` and `initProject` in `src/cli/init.ts`.
- **`docs/cli.md`:** the init, new and doctor sections, with the example block.
- **`docs/upgrading.md`:** "Upgrading to 1.6". `art init` may now change AGENTS.md and CLAUDE.md on later runs, inside its marked block only, and it imports the project's commands.
- **README:**
  - The Quick start sentence "It never overwrites anything, running it again changes nothing" changes to the new contract.
  - It gains "and a list of your commands for agents, kept current by `art init` and `art new`".
  - The token claims are not touched (see Scope).
- **`CHANGELOG.md`:** `## 1.6.0 (<date>)`, adjusted at merge.
  - **Added:** the listing; the `listing` doctor check.
  - **Changed:** `art init` updates its listing on later runs and imports the commands; `art new` refreshes it. The `init` result gains `listing`.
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
  - **`art init`:**
    - a new project gets the listing (`created` and `listing`);
    - a second run with no change changes nothing (`listing` empty, "Already a project");
    - after a command file is added, a run updates the block;
    - CLAUDE.md under the pointer rule;
    - a CLAUDE.md linked to AGENTS.md is written once;
    - a broken command file is left out, with its warning.
  - **`art new`:**
    - refreshes an existing block, with `listing` in the JSON;
    - places nothing and loads nothing where there is no block;
    - a refresh that fails warns, and `new` exits 0.
  - **`art doctor`:**
    - each row of the table;
    - two files in different states;
    - a run from a subfolder names the project root in the fix.
  - **Intended edits:** the two tests in `src/cli/doctor.test.ts` that list the check ids in order gain `listing`, and the init tests now await `initProject`. No other existing expectation changes.
- **`check-bin`:** `art init` in a temporary project writes a block that lists `hello`, and `art doctor` reports `listing` as `ok`.

## After this spec (not part of it)

The coordinator measures, locally in `bench/`, with nothing committed:
- **Artemis 1.6.0** with the listing written by `art init`;
- **the bash project with a hand-written listing** of every script and its usage, in the same format.

The README token claims change on that result, in a separate change. The measured project has 21 commands; a project near the 40-command fold, where long usage lines make the block cost more, is a follow-up measurement (Argos, spec 08 review).

## Decisions

- **The block, not a separate file:** agents read AGENTS.md first. A separate file is one more read.
- **Only where `art init` set up a pointer:** Artemis never adds text to a file it did not set up.
- **`art init` is the one command to remember** for updating, and `art new` refreshes on its own, so an agent that adds commands keeps the list right without being told.
- **The block explains itself:** its first line tells the agent to call directly. A project initialised before 1.6.0 keeps its old pointer sentence and still gets the right advice.
