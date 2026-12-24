# SPEC 06 — Topic aliases and defaults, result schemas, and the Windows grandchild pipe

> **Status:** Approved
> **Depends on:** SPEC 05 (released as `1.3.0`, merged in `112aee6`)
> **Date:** 2026-12-24 (revised the same day after three review rounds)
> **Source:** issues #17, #12 and #20; the owner's answers of 2026-12-24 (a topic default takes flags and arguments; result schemas are shown in the manifest and type-checked, with no runtime check; keep everything as cheap in tokens as possible)
> **Release:** `1.4.0`

## Why this spec exists

- **#17:** a long topic name (`experiments`) has to be typed in full, and a topic word on its own (`art db`) can only print help. Commands already have aliases, but topics have none.
- **#12:** an agent learns from `help --json` how to call a command, but not what `result` will hold, so it has to call the command to find out.
- **#20:** one `spawnChild` test is skipped on Windows, with no diagnosis.

**Token rule (owner):** an agent should pay nothing for a feature it does not use. A new key appears only when it is set, and the result schema appears only where one command is described in full.

## Scope

**In:** topic `aliases` and `default` in `_topic.js` (part 1); `result` in `defineCommand` (part 2); diagnosing #20 (part 3); the docs, the changelog and the `1.4.0` bump (part 4); four token savings from the token review of 2026-12-24 (part 5).

**Out:** `ctx.invoke` through a topic alias or a topic default (it keeps taking a command id or a command alias); `art new` refusing an alias as a word (follow-up); a runtime check of results; result schemas for built-in words; TypeScript command files (#13); the audit trail changes (#21).

## 1. Topics: aliases and a default command (#17)

### Definition

```js
// commands/experiments/_topic.js
export default defineTopic({ description: 'Feature experiments', aliases: ['exp'], default: 'list' });
```

- `aliases`: an optional array of words. Each word is a non-empty string with no whitespace and no `:` that does not start with `-`, `_` or `.`. A value that is not an array throws `TypeError('defineTopic: aliases must be an array of words')`; a bad item (not a string, or breaking the form) throws `TypeError('defineTopic: alias "<a>" must be one word with no ":" that does not start with "-", "_" or "."')`, with `<a>` as `String(item)`.
- `default`: an optional single word of the same form (the file name, without `.js`, of a command directly inside the folder). Anything else throws `TypeError('defineTopic: default must be one word')`.
- `Topic` and `TopicDefinition` (models.ts) gain both keys. `defineTopic` returns `aliases: []` when none are given and leaves `default` out when it is not given. Discovery reads `topic.aliases ?? []`, because a project's own older copy of Artemis (which wins over a global `art`) returns a topic without the key.

### Discovery

- **A `_topic.js` that fails to load, or whose default export is not from `defineTopic`, is now a registry warning** (until now it was dropped silently), with the same wording as for command files:
  - `<relative path> failed to load and was skipped: <message>`
  - `<relative path> is not a topic (default export must come from defineTopic); skipped`

  The topic still exists, with no description, aliases or default.
- **Topic aliases are claimed after command aliases,** over a copy of the topics sorted by id (the walk registers topics post-order; the `topics` Map and the manifest keep their order). An alias is taken when it is a command id, a topic id, a command alias or an earlier topic alias. A taken alias is dropped with the warning `alias "<alias>" of topic "<id>" is already taken; ignored`. The registry gains `topicAliases: Map<alias, topic id>`.
- **`default` is kept only when `<topic id> <default>` is a command in the registry** (a direct child command, not a sub-topic). Otherwise it gets the warning `default "<word>" of topic "<id>" is not a command in it; ignored`. `TopicEntry` gains `aliases?: string[]` (present only when at least one was claimed) and `default?: string`, which holds the **full command id** (`experiments list`), present only when it is valid.

### Resolution (`src/resolve/resolve.ts`)

1. **Command aliases first, as today:** a command alias in `first` still wins.
2. **Topic alias expansion:** after `first` is split on `:`, a first token that is a topic alias is replaced by the words of its topic id. So `exp list`, `exp:list` and `experiments list` all resolve the same way. Only the first word is expanded, as with command aliases. The expansion is exported as `expandTopicAlias(registry, tokens): string[]` and is used by resolution and by `art history`'s filter: the whole typed string is tried first as a command id or alias (as today), else `expandTopicAlias` then `findCommand` (`art history exp list` filters to `experiments list`). `art history exp:list` stays unsupported, as `art history experiments:list` is today.
3. **The default** is applied only for a typed call, never by `resolve` itself. The decision (topic help, typo guard, or the default command with its tokens) is an exported pure function in `src/resolve/resolve.ts` (JSDoc, its type in models.ts; `editDistance` and `maxSuggestDistance` stay private), which `dispatch` in `run.ts` only calls, so `help`, `--brief`, `--search` and `history` keep seeing a topic. When the longest match is a topic that has a `default`, the call runs that command:
   - `art db` runs `db status` with no arguments.
   - `art db --json -y` runs `db status --json -y`.
   - `art db foo bar` (no command or sub-topic `db foo`) runs `db status foo bar`: the words after the topic become the default command's tokens (owner's choice: flags and arguments). The default's own parsing rejects an argument it does not take (exit 2), and its `destructive` confirmation applies as usual.
   - **Typo guard** (owner, 2026-12-24): when the first word after the topic is close in spelling to the last word of a command or sub-topic directly in that topic (`editDistance(word, child) <= maxSuggestDistance(word)`, the rule `suggest` uses, and also `editDistance(word, child) < word.length`, so a short argument such as `5` is never taken for a typo of a short command such as `up`; owner, 2026-12-24), the call is the unknown-command error with that suggestion (`art db rset`: `Did you mean "db reset"?`), never the default. Any other word goes to the default.
   - **Help:** `--help` or `-h` anywhere before `--`, with no words after the topic (`art db --help`, `art --help db`, `art db --json -h`), and `art db help` (`help` as the only word after the topic; global flags are skipped when finding it) show the topic's help. `art db foo help` reaches the default. With words after the topic, `--help` shows the default command's help (`art db foo --help` is `db status foo --help`). `art help db` shows the topic and `art help db foo` stays an unknown command (help never applies a default). `art db help foo` reaches the default (`help` is special only as the only word after the topic).
   - Everything downstream treats the call exactly as if `db status` had been typed: audit (`command: "db status"`), `--dry-run`, `--log`, the confirmation and usage errors.
4. **A topic without a default is unchanged:** it shows its help, extra words are an unknown command, and `--log` and `--dry-run` are refused.

`suggest` also offers topic aliases.

### Help and doctor

- **Text topic help** (`topicHelp`) adds the lines `Aliases  exp` (comma-separated, the label style command help already uses) and `Default  experiments list`, directly under the title with no blank line between, each only when set. The root listing is unchanged.
- **The manifest (`help --json`, `help <topic> --json`):** topic entries carry `aliases` and `default` only when set, so for a project that uses neither the output is byte-for-byte what 1.3.0 prints. `BriefTopic` (`--brief`) is unchanged.
- **`art doctor`:** a topic alias that is a word of the binary (`new`, `history`, …) is reported by the existing hidden-word check, as a command alias is today, named `"<word>" (an alias of topic "<id>")`, with the fix `Remove "<word>" from the aliases of topic "<id>"; <bin> <word> runs the built-in.` (the same ending the command-alias fix has). The doctor's registry warnings now include the new topic warnings automatically.

## 2. Result schemas (#12)

```js
export default defineCommand({
    description: 'Show the instance status',
    result: {
        type: 'object',
        properties: { instance: { type: 'string' }, up: { type: 'boolean' } },
        required: ['instance', 'up']
    },
    run: () => ({ instance: 'main', up: true })
});
```

- **`result` is optional and is a JSON Schema object**, kept verbatim. `defineCommand` checks only that it is a plain object (not null, not an array) and otherwise throws `TypeError('defineCommand: result must be a JSON Schema object')`. It does not check the schema further, and Artemis never checks a returned value against it at runtime.
- **Where it shows (token rule):** `result` is added to the one-command manifest entry only, that is `help <command> --json` and a command's `--help --json`. The full `help --json`, `help <topic> --json`, `--brief`, `--search` and the text help leave it out. `ManifestCommand` gains `result?: JsonSchema` (`JsonSchema` is a new type in models.ts: a plain object, `Readonly<Record<string, unknown>>`).
- **Type check:** `CommandDefinition` gains a third type parameter `TResult` (a `const` parameter of `defineCommand`). With a `result`, `run` must return `InferResult<TResult>` or a promise of it; without one, `run` returns `unknown` (as today). `InferResult` covers this subset and maps everything else to `unknown`. Keywords are read in this order and the first one present decides: `const`, `enum`, `anyOf`, `type`. Each member of a `type` array reads the sibling `properties`/`required`/`items` (`{ type: ['object', 'null'], properties }` is the object or `null`). A key in `required` that is missing from `properties` is typed `unknown`. An optional key is `k?: T | undefined`. `JsonSchema` and `InferResult` are type exports of `src/index.ts`.

| Schema | Type |
| --- | --- |
| `{ type: 'string' }` | `string` |
| `{ type: 'number' }`, `{ type: 'integer' }` | `number` |
| `{ type: 'boolean' }` | `boolean` |
| `{ type: 'null' }` | `null` |
| `{ type: [a, b] }` | the union of each |
| `{ type: 'array', items: S }` | `InferResult<S>[]` (no `items`: `unknown[]`) |
| `{ type: 'object', properties: P, required: R }` | the keys in `R` required, the other keys of `P` optional (no `properties`: `Record<string, unknown>`) |
| `{ enum: [...] }`, `{ const: v }` | the union of the literal values, or `v` |
| `{ anyOf: [...] }` | the union of each |

  Type tests (`.test-d.ts`) cover each row, a mismatch that must be an error (a missing required key, a wrong primitive), an async `run`, and a command without `result` that still returns anything. Every existing type test keeps passing unchanged.

## 3. The Windows grandchild pipe (#20)

This is a diagnosis first, because nobody knows the cause. The most likely one is timing. Node takes more than a second to start on the Windows runner, and the test waits a fixed `LATE_WRITE_MS * 2` (1.2 s) after the parent exits. A grandchild that has not started by then has written nothing, which matches "neither `ok` nor `dead`".

- **The test** "a grandchild keeps its pipe after the drain" changes in three ways:
  - The grandchild writes `started` to a second marker as its first statement.
  - The fixed wait becomes `vi.waitFor` on the result marker, with a timeout of `GRANDCHILD_LIFETIME_MS`; the test's own timeout is `GRANDCHILD_LIFETIME_MS * 2`, so vitest's 5 s default never hides the diagnosis.
  - The assertion is one object inside the `waitFor`: `expect(readMarkers(...)).toEqual({ started: true, result: 'ok' })`, where `readMarkers` (a helper in `src/test/`) returns `started: false` and `result: undefined` for missing files (no conditional in the test), so a failure shows whether the grandchild started.
- **The test runs on Windows too:** the `skipIf` and `UNDIAGNOSED_GRANDCHILD_PIPE` are removed. The coordinator runs the Windows CI job twice; if it passes, the PR closes #20 as a test timing bug.
- **If it still fails:** the start marker says which case it is (the grandchild never started, or it started and died or wrote nothing). The skip goes back with the finding recorded in #20, and the fix comes back to the owner as its own decision. This PR does not change `spawnChild`.

## 5. Token savings (owner, 2026-12-24: folded into this spec)

Measured on a 10-command project. Agent shells read stderr too, so what goes to stderr costs tokens.

1. **`--json` stops echoing child output.** `pickExecMode` (`src/context/exec.ts`) makes `json` a third named term of the `capture || quiet` branch, which returns `EXEC_PIPED_HIDDEN`. `'stderr'` leaves `ExecMode.echo` (models.ts) and its branch leaves `echo` in `run-exec.ts`. Both child streams are still read for `tail`, `errorLines` and `--log`, and stdout stays one object. Measured: a 300-line child costs 11,383 B under `--json` today, against 81 B with `--quiet`. A person running `--json` in a terminal loses the live progress; `--log` still has it.
2. **A smaller `tail`:** `EXEC_TAIL_LINES` goes to 20 and `EXEC_TAIL_LINE_CHARS` to 200 (`src/constants.ts`). `errorLines` keeps its 20 lines, now cut at 200 characters too (it shares `tailChars`; owner's token rule).
3. **Text help states the global flags in one line, not a table,** for one command's, one built-in's and one topic's help: the section becomes `Global flags  <GLOBAL_FLAGS_TEXT>`, the string usage errors already use. The root help (`art`, `art help`) keeps the table. Measured: 480 of the 613 B of a command's `--help`.
4. **A bug under `--json` says where it happened.** When a plain `Error` (not a `CommandError` or `UsageError`) fails a command, the failure envelope gains `at` as its last key. `at` is the first stack frame whose file is inside the commands folder, written as `<path relative to the folder that holds the commands folder>:<line>:<column>` (`commands/db/reset.js:12:5`). It is left out when no frame is in the commands folder. The text output (the dim stack) is unchanged. Placement: a pure `src/utils/stack-frame.ts` exports `commandFrame(stack, commandsDir): string | undefined`; it reads `file://` frames (decoded with `fileURLToPath`), keeps the first inside the folder with the existing `relativeInside`, and prints `/` separators on every platform. `run.ts` resolves the folder with the existing edge `realPathOrResolve` (`src/edges/files.ts`), because Node reports ES module frames by their real path, only when a plain `Error` failed under `--json`, and passes it through `ReportContext`. Types in models.ts, the frame pattern in constants.ts.

Tests, beside their source, one case each:
- item 1: under `--json` nothing of the child reaches stderr; `tail` is still filled; `--log` still has the output;
- item 2: the new limits for `tail` and `errorLines`;
- item 3: a command, a built-in and a topic print the one line; the root still prints the table;
- item 4: a frame in a command file; a frame in a `_helpers.js`; no frame in the folder, no key; a `CommandError`, no key; a symlinked commands folder; `at` is the last key; the text output has no `at`.

Existing expectations this spec edits, and only these: the `--json` cases of the mode table in `src/context/exec.test.ts`; `src/context/run-exec.test.ts` "--json shows the child on stderr" (renamed "--json shows nothing of the child on stderr", expecting empty stderr); the two `EXEC_TAIL_LINE_CHARS` cases of `src/context/error-pattern.test.ts` (new limit); the global-flags section of text-help expectations.

## 4. Docs, changelog, release

- **`AGENTS.md`:**
  - Under "Adding a command", the `_topic.js` line names `aliases` and `default`, and a short rule says what `art db foo` does.
  - Under "Calling a command", the manifest description names `result` (one command's entry only) and the topic keys.
  - The definition rules: `result`, when given, must be an object (the "any other field passes through" rule says so).
  - Part 5: the `ctx.exec` bullet ("under `--json` the child's stdout goes to stderr"), the `errorPattern` bullet ("the last 40"), the `tail` numbers and the envelope's key list (`at`).
- **`docs/commands.md`:** the table and the topic-file section gain aliases and a default, and the `defineCommand` section gains `result` with the subset table in short. Part 5: the `--json` row of the output table, and the `tail`/`errorLines` numbers ("40 lines, 500 characters", "the last 40").
- **`CHANGELOG.md`:** under `## 1.4.0 (<date of the implementing commit, YYYY-MM-DD>)` (the coordinator adjusts it at merge):
  - **Added:** topic aliases and defaults, `result`.
  - **Changed:** a broken `_topic.js` is now a warning; under `--json` a child's output is no longer echoed to stderr; `tail` is at most 20 lines of 200 characters, and `errorLines` lines are cut at 200; text help of a command, built-in or topic states the global flags in one line.
  - **Added** also: `at` on the failure envelope of a bug.
  - **Breaking:** a `result` field that was passed through untouched and is not an object is now a `TypeError`, with a `docs/upgrading.md` section "Upgrading to 1.4".
- **`package.json`:** `version` becomes `1.4.0`. The PR carries the `release` label.
- **README:** unchanged, unless a sentence there contradicts the above.

## Acceptance

- `pnpm run test:all`, `pnpm run build`, `check-exports`, `check-bin` and `check-lock` pass, and CI passes on Linux (Node 22, 24) and Windows (Node 24).
- Every behavior in parts 1–3 and 5 has a test beside its source (CONTRIBUTING rules), including every warning text, `exp:list`, `art db foo` reaching the default, `art db --help` showing the topic, and the audit line of a default call naming the default command.
- A project without topic aliases, defaults or `result` prints what 1.3.0 prints: every existing help, manifest and brief test passes with its expectations unedited (except the global-flags section of text help, part 5), and two new tests: no topic entry of `help --json` has `aliases` or `default`, and `help <command> --json` of a command without `result` has no `result` key (no golden copies, no snapshots).

## Decisions

- **The topic default takes flags and arguments** (owner, 2026-12-24). Help words always show the topic, so the default never hides help.
- **The result is shown and type-checked, with no runtime check** (owner, 2026-12-24).
- **`result` only in one command's entry:** an agent reads the brief listing first and the full manifest when it wants everything, and both would pay for every schema in them; one command's entry is read only when that command is about to be called (owner's token rule).
- **A topic alias is one word, expanded only as the first word,** like a command alias. One rule for both.
- **A topic default is stored as the child's word and shown as the full id:** the folder can be renamed without editing `_topic.js`, and an agent reads the id it can call.
