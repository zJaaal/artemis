[Back to the README](../README.md)

# How files become commands

| What you write                 | What you get                                                    |
| ------------------------------ | --------------------------------------------------------------- |
| `commands/hello.js`            | `art hello`                                                     |
| `commands/db/migrate.js`       | `art db migrate`, and also `art db:migrate`                     |
| `commands/db/_topic.js`        | the `db` group: its description, aliases and default command    |
| `commands/_shared.js`          | nothing: files and folders starting with `_` or `.` are private |
| `aliases: ['m']` in a command  | `art m` runs it too                                             |
| `aliases: ['data']` in a topic | `art data migrate` is `art db migrate`                          |
| `default: 'status'` in a topic | `art db` runs `db status`                                       |

- Only `.js` files are commands. A folder with at least one command becomes a topic automatically, however deep.
- A file that does not default-export `defineCommand(...)`, or that throws when it loads, is **skipped with a warning** on stderr, so one bad file does not take the CLI down.
- An alias that is already the name of a command, a topic or another alias is ignored with a warning. Topic aliases are claimed after command aliases.
- Words are matched greedily: `art db migrate --force` is the command `db migrate` with the flag `--force`.
- A mistyped name suggests the closest one: `Did you mean "hello"?`.

A topic file:

```js
// commands/db/_topic.js
import { defineTopic } from '@zjaaal/artemis';

export default defineTopic({ description: 'Database tasks', aliases: ['data'], default: 'status' });
```

- **`aliases`** are other words for the topic, typed as the first word of a call: each is one word with no `:` that does not start with `-`, `_` or `.`.
- **`default`** is the file name, without `.js`, of a command directly in the folder. A call that names only the topic runs it, and the words and flags after the topic are that command's: `art db --json` is `art db status --json`, and `art db foo` is `art db status foo`. Its own parsing, confirmation and `--dry-run` apply, and the audit trail records `db status`.
    - A word close in spelling to a command or sub-topic of the topic is an unknown command with a suggestion, never the default (`art db rset`: `Did you mean "db reset"?`).
    - `art db --help`, `art db help` and `art help db` show the topic. `art db foo --help` shows the default command.
    - A default that is not a command in the topic is ignored with a warning, and so is a `_topic.js` that does not load or does not export `defineTopic(...)`.

## Writing a command: `defineCommand`

```js
import { defineCommand, CommandError } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Add two numbers', // required, one line
    aliases: ['sum'],
    args: [
        { name: 'a', required: true, description: 'First number' },
        { name: 'b', required: true, description: 'Second number' }
    ],
    flags: {
        round: { type: 'boolean', short: 'r', description: 'Round the result' }
    },
    examples: ['math add 1 2'],
    run({ args, flags, ctx }) {
        const sum = Number(args.a) + Number(args.b);

        if (Number.isNaN(sum)) {
            throw new CommandError('Both arguments must be numbers', { hint: 'Try: math add 1 2' });
        }

        ctx.log(`sum: ${sum}`);

        return { sum: flags.round ? Math.round(sum) : sum };
    }
});
```

**`result`** is an optional JSON Schema of what `run` returns. It must be an object; it is kept as written and never checked at runtime. It shows in one command's entry only (`help <command> --json` and `<command> --help --json`). With `// @ts-check` (or in TypeScript) `run` must return the type it describes, or a promise of it:

| Schema                                      | Type                                               |
| ------------------------------------------- | -------------------------------------------------- |
| `{ type: 'string' \| 'boolean' \| 'null' }` | the same                                           |
| `{ type: 'number' \| 'integer' }`           | `number`                                           |
| `{ type: [a, b] }`, `{ anyOf: [...] }`      | the union of each                                  |
| `{ type: 'array', items }`                  | an array of the items (`unknown[]` without them)   |
| `{ type: 'object', properties, required }`  | the `required` keys, the other properties optional |
| `{ enum: [...] }`, `{ const: v }`           | those literal values                               |
| anything else                               | `unknown`                                          |

### Definition fields

| Field         | Required | What it is                                                                                                          |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| `description` | yes      | One line, shown by `help` and `help --json`.                                                                        |
| `run`         | yes      | `({ args, flags, ctx }) => result`. May be `async`. The result is printed under `--json`.                           |
| `args`        |          | Positional arguments, in order.                                                                                     |
| `flags`       |          | Flags, by name.                                                                                                     |
| `aliases`     |          | Other names the command answers to.                                                                                 |
| `examples`    |          | Example invocations, without the binary name. Shown by `--help` and `help --json`.                                  |
| `destructive` |          | `true` for a command that changes or deletes data nobody can get back, or a function of the call. Enforced (below). |
| `dryRun`      |          | `true` when the command honors `--dry-run` (below).                                                                 |
| anything else |          | Passes through untouched, so a project can build its own conventions on top.                                        |

**Args** (`{ name, description?, required?, default?, choices? }`): a required arg cannot have a default, and a required arg cannot come after an optional one. `choices` limits the allowed values.

**Flags** (`{ type, short?, multiple?, default?, choices?, description? }`):

- `type` is `'boolean'` or `'string'`.
- `short` is a single character (`-s`).
- `multiple: true` lets a string flag repeat (`--tag a --tag b` gives `['a', 'b']`), and its `default` is then an array of strings.
- `default` must match the type: a boolean for a boolean flag, a string for a string flag.
- `help`, `json`, `yes`, `dry-run`, `quiet` and `log` (and `-h`, `-y`) are reserved: every command already has them.

`defineCommand` throws a `TypeError` right away, with a message that names the problem, if a definition breaks one of these rules.

**`destructive: true`** is enforced before `run`: in a terminal Artemis asks ("art wipe changes or deletes data that cannot be recovered. Continue?", default no; declining is `Cancelled.`, exit `1`), with `--yes` it runs, and with nobody to answer (a pipe, an agent, `--json`) it fails before `run` with the hint "Pass --yes to confirm." and, when the command supports a dry run, "Pass --dry-run first to see what it would do.". Drop your own confirm. `ctx.invoke` of a destructive command passes the caller's `--yes` and `--dry-run` along; without them it asks again or fails the caller, because a confirmation covers the command the user named, not the ones it calls.

**`destructive` as a function** decides per call, for a command that deletes only some of the time. It gets the parsed `args` and `flags`, typed from the definition (defaults applied), and answers `true` or `false`:

```js
export default defineCommand({
    description: 'Start dotCMS (data is pruned unless --no-prune)',
    destructive: ({ flags }) => !flags['no-prune'],
    flags: { 'no-prune': { type: 'boolean', description: 'Keep the data' } },
    run({ flags, ctx }) {
        // ...
    }
});
```

It is called once per call, after the command line parsed and before the confirmation step, so a confirmation, a refusal and `--yes` work as they do for `true`; it is called with `--yes` and `--dry-run` too, so a broken function fails the same way on every call, but its answer only matters when neither is passed. `ctx.invoke` calls the function of the invoked command with that command's own `args` and `flags`. A function that throws, or returns anything but a boolean, is a bug in the command: it fails before `run` like a plain `Error` from `run` (exit `1`, a stack), and a non-boolean answer says `destructive() of "<id>" returned <value>; it must return true or false`. Everywhere a command is described (`--help`, `help --json`, the brief listing, `art skill`, `art doctor`) a function counts as `destructive: true`, because the reader cannot run it: text help adds "(depends on the arguments and flags)", and the manifest says `destructive: true` with no new key.

**`dryRun: true`** says the command honors `ctx.dryRun`. `--dry-run` on any other command is a usage error (exit `2`), so nothing ever runs by surprise. Under `--dry-run` nothing is asked, `ctx.plan(step)` collects steps, `ctx.exec` starts no child (it adds itself to the plan), and the envelope gets `dryRun: true` and `plan` (`[]` when nothing was planned). In text mode the plan prints as a list after the command's own output (or "Nothing to do."), and `--quiet` never hides it. A call that must run to tell you what it would do (`git rev-parse`) passes `readOnly: true` to `ctx.exec`: it runs for real, captured, and adds nothing to the plan. A command that needs the output of any other call checks `ctx.dryRun`. `ctx.invoke` of a command with `dryRun: true` passes `--dry-run` along and appends its plan to the caller's; invoking one without it under `--dry-run` fails the caller with exit `1`.

### Results and errors

- **Return a value** from `run` to give the command a result. With `--json` it becomes the `result` of the output object.
- **Throw `CommandError(message, { hint })`** for a failure the caller can fix. The message and the hint are shown without a stack trace, and the command exits `1`. Put in `hint` what to do about it.
- **Throw `UsageError(message, { hint, usage })`** when the command line itself is wrong. It exits `2`.
- **Any other error** is treated as a bug: it exits `1` and prints a stack trace.

### The `ctx` your command receives

| Field                          | What it does                                                                                                                                                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.log(...)`                 | Human output on stdout. **Silent under `--json`**, so stdout stays one JSON object.                                                                                                                                                      |
| `ctx.warn(...)`                | Progress and warnings on stderr. Never mixes with `--json` output.                                                                                                                                                                       |
| `ctx.prompt`                   | Asks the user: `confirm`, `text`, `select` and `multiselect`, each returning the answer itself. When nobody can answer it throws a `CommandError` with `hint`. See [Prompts](cli.md#prompts).                                            |
| `ctx.interactive`              | `true` only when a prompt may be shown. See [Prompts](cli.md#prompts).                                                                                                                                                                   |
| `ctx.json`                     | Whether the run was asked for `--json`.                                                                                                                                                                                                  |
| `ctx.quiet`                    | Whether the run was asked for `--quiet`.                                                                                                                                                                                                 |
| `ctx.dryRun`                   | Whether `--dry-run` was passed (only ever `true` for a command with `dryRun: true`).                                                                                                                                                     |
| `ctx.plan(step)`               | Under `--dry-run`, describes one thing the command would do. A no-op otherwise.                                                                                                                                                          |
| `ctx.next(...lines)`           | Suggests what to run after this succeeds: what follows the bin (`'dotcms wait --instance x --json'`), which Artemis adds. Goes out as `next` in the envelope; printed as `Next:` lines on stderr in text mode.                           |
| `ctx.exec(cmd, args, options)` | Runs a child process, never through a shell (on Windows, a `.cmd` file goes through `cmd.exe`, escaped). Its output follows `--quiet`, `--log` and `--json`. See "Running children" below.                                               |
| `ctx.style`                    | Color helpers (`bold`, `dim`, `red`, `green`, `yellow`, `cyan`); plain text when color is off.                                                                                                                                           |
| `ctx.commands`                 | Every discovered command, for building lists of commands to run in order.                                                                                                                                                                |
| `ctx.invoke(id, argv)`         | Runs another command by id or alias and returns its result. It inherits `--json`, `--yes`, `--dry-run`, `--quiet` and the `--log` file. A bad call (unknown command, wrong arguments, `--help`) fails the calling command with exit `1`. |

### Running children: `ctx.exec`

```js
const { code, output } = await ctx.exec('docker', ['compose', 'up', '-d'], { cwd: '/srv/app' });
```

`args` is an array and nothing in it is interpreted (no shell), so a value with spaces or `$(...)` reaches the child as one unchanged string.

**On Windows** `npm`, `pnpm`, `npx`, `yarn` and everything in `node_modules/.bin` are `.cmd` files, which Node will not start without a shell. So there a bare command (no path, no extension) is looked up through the folder of the call (`cwd`), `PATH` and `PATHEXT` (default `.COM;.EXE;.BAT;.CMD`) in the `env` of the call, and a `.cmd` or `.bat` file, found that way or given with its path, runs as `cmd.exe /d /s /c "<file> <args>"` (the `ComSpec` of the call's environment, or `cmd.exe`), with every argument quoted and escaped the way `cross-spawn` does it, so that nothing in it is interpreted by `cmd.exe`: `a&b`, `%PATH%`, `"q"` and `^` reach the program unchanged. So "never through a shell" holds for everything but a Windows `.cmd` file, which goes through `cmd.exe` with that escaping. `.exe` files start directly, as everywhere. Stopping a child (the end of `run`, a timeout) ends its whole tree there with `taskkill /T /F`, since Windows has no process groups and no polite signal for a console process: the child gets no chance to clean up. A detached child is never stopped by Artemis. Options: `cwd`, `env` (default: the process environment), `capture` (return the output instead of showing it), `readOnly` (the call changes nothing, so it runs even under `--dry-run`, captured), `reject` (default `true`: a non-zero exit throws; `false` returns `{ code }`), `timeoutMs` (SIGTERM, then SIGKILL after 5 s; always throws) and `errorPattern` (below). It resolves to `{ code, output, skipped }` (and `errorLines` with `reject: false`, below): `output` is stdout and stderr interleaved, and empty when the output went to the terminal or the call was skipped.

How the child's output travels is the first row that applies:

| Mode                    | Child stdout                                     | Child stderr           | Kept for `tail` |
| ----------------------- | ------------------------------------------------ | ---------------------- | --------------- |
| `capture` or `readOnly` | into `output`, not shown                         | same                   | yes             |
| `--quiet`               | piped, not shown                                 | piped, not shown       | yes             |
| `--json`                | piped, not shown (stdout stays one object)       | piped, not shown       | yes             |
| text with `--log`       | piped, shown on stdout                           | piped, shown on stderr | yes             |
| text, none of the above | inherited: colors and progress bars keep working | inherited              | no              |

`--log` is a copy of every piped row, not a mode of its own. Piping loses the child's colors and progress bars, so text mode keeps the child on your terminal unless something needs the bytes (`--json`, `--quiet`, `--log` or `capture`): a person who runs with `--log` gives them up for that run.

A child that exits non-zero fails the command (exit `1`) with "<command> exited with code N", and the failure envelope carries `tail`, the last 20 lines of the child (each cut at 200 characters). In text mode, when the output was hidden (`--quiet` or `capture`), the tail is printed under the error so a person sees why. A missing executable is "<command> was not found". Output comes back in `output` only to a call that passes `capture` or `readOnly`; every other call returns `''`, so a child that runs for hours does not grow Artemis's memory. Every child a command started is killed when its `run` ends, concurrent ones included. On macOS and Linux only the child itself is signalled, and on Windows the child and everything it started are ended (`taskkill /T /F`). So on macOS and Linux a process the child started (a dev server behind `npm run dev`) keeps running and keeps its port (under `--json`, `--quiet`, `--log` or `capture` its output pipe stays open and is read and thrown away while Artemis runs; once Artemis exits the pipe closes, and a grandchild that writes then may die), so run the program itself (not `npm run dev`) or stop it in its own way. A `timeoutMs` ends the child the same way: only the child on macOS and Linux, the child and everything it started on Windows. A SIGTERM sent to Artemis alone is not forwarded to its children: signal the process group.

**`errorPattern`** keeps the lines of a failed child that match a `RegExp`, next to `tail`. The whole output is read as it streams (the same cleaned lines `tail` sees, from stdout and stderr), so a build that printed its one error line long before the last 20 still gets it: the first 20 matches, each cut at 200 characters, go into the error as `errorLines`, out in the envelope right after `tail`, and in text under "Error lines" (before the tail, when the output was hidden). With `reject: false`, a non-zero exit returns `{ code, output, skipped, errorLines }`. When nothing matches, or the child succeeded, there is no `errorLines`. It **pipes** a child that would have shown itself on the terminal (the child's output still reaches stdout and stderr, but it loses its colors and progress bars), and a pattern with the `g` or `y` flag is a `TypeError`, because those make `test` remember where it was.

```js
await ctx.exec('mvn', ['package'], { errorPattern: /\[ERROR\]/ });
```

**`detached`** starts a child meant to outlive the command, such as a dev server:

```js
const { pid } = await ctx.exec('npm', ['run', 'dev'], { detached: true, logFile: '.logs/dev.log' });
```

It takes only `cwd`, `env`, `detached: true` and a `logFile` that is not empty (anything else, or a `logFile` without `detached`, is a `TypeError`, found even under `--dry-run`). The child is spawned in its own process group with no stdin, its stdout and stderr appended to `logFile` (relative to the child's folder; its folders are created), and the call resolves to `{ pid, skipped: false }` as soon as it has started. Its output goes only to that file: never to the terminal, `--log` or `tail`. Artemis does not track it and never kills it when `run` ends, so the command records the `pid` (the [store kit](kits/store.md) is the place) and offers its own stop command. On Windows, when the program is a `.cmd` file (`npm`, `pnpm`, `npx`), the `pid` is the one of the `cmd.exe` that runs it: end it with `taskkill /pid <pid> /T /F`, which ends the program under it too, because `process.kill(pid)` ends only `cmd.exe`. A missing folder, a program that is not there and a log file that cannot be opened are errors like any other. Under `--dry-run` it is planned (`start npm run dev in the background, output in .logs/dev.log`) and resolves to `{ pid: null, skipped: true }`.

`tail`, `--log` and the lines of a plan hold what was passed or printed, as it is. A secret passed as an argument shows up there; pass secrets through `env`, which is never shown.

### Typed arguments and flags

`run({ args, flags })` is typed from the definition, so command files get editor feedback even in plain JavaScript with `// @ts-check`:

```js
// @ts-check
import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Pick a color',
    args: [{ name: 'color', choices: ['red', 'blue'], default: 'red' }],
    flags: { tag: { type: 'string', multiple: true } },
    run({ args, flags }) {
        args.color; // 'red' | 'blue'
        flags.tag; // string[] | undefined
        // args.size  -> type error: not declared
    }
});
```

| Declared as                           | `run` sees                                          |
| ------------------------------------- | --------------------------------------------------- |
| a required arg, or one with a default | `string`                                            |
| an optional arg                       | `string \| undefined`                               |
| `choices`                             | the union of the choices                            |
| a boolean flag                        | `boolean \| undefined` (`boolean` with a default)   |
| a string flag                         | `string \| undefined` (`string` with a default)     |
| a `multiple` flag                     | `string[] \| undefined` (`string[]` with a default) |

The helper types `InferArgs`, `InferFlags`, `RunInput`, `Command`, `CommandDefinition`, `CommandContext`, `ArgDefinition`, `FlagDefinition` and `RunOptions` are exported for TypeScript users.
