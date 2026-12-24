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

A marked block in AGENTS.md, which Artemis owns:

```markdown
<!-- art:commands (written by art: run `npx art init` to update it, edits inside are replaced) -->
Call the one you need directly, with `--json`; `npx art help <command> --json` gives one command in full.

- `npx art db reset [--keep-uploads]` Drop the local database (destructive, --dry-run)
- `npx art db status` Show applied and pending database migrations
- `npx art test` Run the unit tests
<!-- /art:commands -->
```

- **Markers:** `LISTING_START` is `<!-- art:commands`, which opens a comment that ends on the same line, and `LISTING_END` is `<!-- /art:commands -->`. Both are constants. The start marker is found by prefix, so its explanatory text can change between versions.
- **Lines:** a pure `commandListing(brief, bin): string` (in a new `src/cli/listing.ts`) builds the block from the brief manifest (`briefListing(manifest(...))`), so it is exactly what `help --json --brief` would tell an agent:
  - **The lead line,** as above, with `npx <bin>`.
  - **One line per command,** in the brief listing's order: `` - `npx <bin> <usage>` <description> ``, followed by ` (destructive)`, ` (--dry-run)` or ` (destructive, --dry-run)` when those apply.
  - **Folded:** when the brief listing folds (more than `BRIEF_FOLD_THRESHOLD`, 40, commands), the block lists the topics as `` - `npx <bin> help <topic> --json --brief` <description> (<n> commands) `` and then the commands that are in no topic, each as above, after the lead line.
  - **Built-in words** (`init`, `history`, …) are not listed.
- **The words of `bin`:** the shipped `art` uses `bin` (so `"artemis".bin` is honoured), the same `bin` the pointer of `art init` uses.
- **Line endings:** the file's own line endings are kept (`eolOf`, as `appendedText` does).

## 2. Where it goes, and how it is updated

A pure `placeListing(text, block): { text: string; changed: boolean }` (in `src/cli/listing.ts`):

1. **The file has both markers,** start before end: everything from the start of the start marker's line to the end of the end marker's line is replaced by the block. When the result equals the text, `changed` is `false`.
2. **The file has the pointer** of `art init` (it contains `POINTER_MARKER`) **and no start marker:** the block goes right after the pointer's paragraph, the first blank line after the line holding `POINTER_MARKER`, or the end of the file. A blank line goes before it and after it.
3. **Otherwise** (no pointer, no markers): nothing is placed and `changed` is `false`. The listing only ever joins a pointer that `art init` wrote, and never appears in a file Artemis did not set up.
4. **A start marker with no end marker after it** (a broken block): nothing is placed and `changed` is `false`. `art doctor` reports it.

Files: AGENTS.md, and CLAUDE.md when it gets the pointer today (it exists and does not import AGENTS.md: `AGENTS_IMPORT`).

### `art init`

- **First run:** after appending the pointer, as today, it places the listing (rule 2). A new AGENTS.md gets the title, the pointer and the listing.
- **Later runs** bring the block up to date (rule 1), with the file mode `FILE_MODE.UPDATE` in the plan and the report.
  - **The contract changes in one place:** "it never overwrites a file and running it again changes nothing" becomes "it never overwrites anything but its own marked command listing, which it brings up to date; when the commands have not changed, running it again changes nothing".
- **The existing rules hold:** the step's text in the report is "updated the command listing in AGENTS.md", and under `--json` it is in the result's list of steps as today's appends are. A run with no change still reports nothing changed.
- **Commands that do not load** (a broken file) are left out of the listing, exactly as `help` leaves them out. The load warnings print as they do today.

### `art new`

After it writes the new command's file, `art new` refreshes the listing of each file that already has a complete block (rule 1 only; it never places a block where there is none). A refresh that fails to write is a warning on stderr, never a failure of `new`: the command file is written, and that is what `new` promised. Under `--json` the result gains `listing: ["AGENTS.md", …]` (the files refreshed), only when there is at least one.

### `art doctor`

A new check, `listing` (`DOCTOR_CHECK.LISTING`), after `words`:

| Case | Status | Message / fix |
| --- | --- | --- |
| No file has a start marker | `ok` | "no command listing" |
| Every block equals what would be written now | `ok` | "the command listing is up to date" |
| A block differs | `warn` | "the command listing in AGENTS.md is out of date" / "Run art init to update it." |
| A start marker without an end | `warn` | "the command listing in AGENTS.md has no end marker" / "Put back the line `<!-- /art:commands -->` after it, or delete the block and run art init." |

A warning never makes `doctor` exit `1`. The check compares the text between the markers, with line endings normalized.

## 3. Placement and rules

- **Pure:** `commandListing`, `placeListing` and the doctor comparison, in `src/cli/listing.ts`.
- **Edges:** reading and writing use the existing edges for agent files (`src/edges/agents-file.ts`).
- **Types and constants:** types in models.ts; markers, the lead line and the suffixes in `src/constants.ts` (the as-const rule for value sets applies).
- **The pointer's text and size are unchanged** (`INIT_POINTER_MAX_BYTES`).

## 4. Docs, changelog, release

- **`AGENTS.md`:**
  - "Running the CLI", the `art init` bullet: the listing, and the changed "running it again" sentence.
  - The `art new` bullet: the refresh.
  - The `art doctor` bullet: the new check.
  - "Calling a command": one line saying that a project set up with `art init` lists its commands in AGENTS.md, so an agent can call directly.
- **`docs/cli.md`:** the init, new and doctor sections, with the example block above.
- **README:** the Quick start sentence about what `init` creates gains "and a list of your commands for agents, kept current by `art init` and `art new`". The token claims are not touched (see Scope).
- **`CHANGELOG.md`:** `## 1.6.0 (<date>)`, adjusted at merge.
  - **Added:** the listing; the `listing` doctor check.
  - **Changed:** `art init` updates its listing on later runs; `art new` refreshes it.
- **`package.json`:** `1.6.0`, with the `release` label.

## Acceptance

- `pnpm run test:all`, build, `check-exports`, `check-bin` and `check-lock` pass. CI passes on Linux and Windows.
- **Tests beside their source,** one case each:
  - **`commandListing`:**
    - the lead line, one command line, and each of the three suffixes;
    - the order;
    - a folded project (topics with counts, then top-level commands);
    - a custom `bin`;
    - built-ins left out.
  - **`placeListing`:**
    - rule 1, replacing the block with the text around it kept byte for byte;
    - rule 1 with no change (`changed: false`);
    - rule 2 after the pointer;
    - rule 2 when the pointer is the last paragraph;
    - rule 3, no pointer, nothing placed;
    - rule 4, a broken block;
    - CRLF kept.
  - **`art init`:**
    - a new project gets the listing;
    - a second run with no change changes nothing;
    - after adding a command file, a run updates the block (the report says so);
    - CLAUDE.md gets it under the same rule as the pointer;
    - a broken command file is left out.
  - **`art new`:**
    - refreshes an existing block, with `listing` in the JSON;
    - places nothing where there is no block;
    - a refresh that fails to write warns, and `new` still exits 0.
  - **`art doctor`:** each row of the table.
- **`check-bin`:** `art init` in a temporary project writes a block that lists `hello`, and `art doctor` reports `listing` as `ok`.

## After this spec (not part of it)

The coordinator measures, locally in `bench/`, with nothing committed:
- **Artemis 1.6.0** with the listing written by `art init`;
- **the bash project with a hand-written listing** of every script and its usage, in the same format.

The README token claims change on that result, in a separate change.

## Decisions

- **The block, not a separate file:** agents read AGENTS.md first. A separate file is one more read.
- **Only where `art init` set up a pointer:** Artemis never adds text to a file it did not set up.
- **`art init` is the one command to remember** for updating, and `art new` refreshes on its own, so an agent that adds commands keeps the list right without being told.
- **The block explains itself:** its first line tells the agent to call directly. A project initialised before 1.6.0 keeps its old pointer sentence and still gets the right advice.
