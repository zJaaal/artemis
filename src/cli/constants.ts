import { FLAG_TYPE, DOCTOR_STATUS, DOCTOR_CHECK, HELP_WORD } from '../constants.js';
import type { Builtin } from '../models.js';

/** A word the shipped `art` handles itself, like `help`: it makes a folder a project. */
export const INIT_WORD = 'init';
export const INIT_USAGE_LINE = `${INIT_WORD} [--quiet] [--json]`;
export const INIT_HELP = `Usage: ${INIT_USAGE_LINE}\n\nMakes the current folder a project: a package.json with an "artemis" key, a commands/ folder and a sample command. Nothing that exists is overwritten. It takes no arguments: go to the folder first.`;

/** The only flags \`init\` takes: it is a fixed word of the binary, not a command, so it needs no more. */
export const INIT_FLAGS = {
    json: '--json',
    help: '--help',
    helpShort: '-h',
    quiet: '--quiet'
} as const;

/** What `init` writes for the declaration, and the fields of a package.json it has to create. */
export const INIT_DECLARATION = { commandsDir: 'commands' } as const;
export const NEW_MANIFEST_FIELDS = { private: true, type: 'module' } as const;

/** The command `init` writes so that `art hello` works right away. */
export const SAMPLE_COMMAND_FILE = 'hello.js';
export const SAMPLE_COMMAND_SOURCE = `import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Say hello',
    args: [{ name: 'name', description: 'Who to greet', default: 'world' }],
    run({ args, ctx }) {
        const greeting = \`hello \${args.name}\`;

        ctx.log(greeting);

        return { greeting };
    }
});
`;

export const FALLBACK_PACKAGE_NAME = 'project';
export const DEFAULT_INDENT_SPACES = 2;
export const INDENT_PATTERN = /^([ \t]+)"/m;
export const PACKAGE_NAME_INVALID = /[^a-z0-9._-]+/g;
export const PACKAGE_NAME_EDGES = /^[-._]+|-+$/g;

export const TYPE_WARNING =
    'Your package.json does not say "type": "module". Command files are ES modules, so Node prints a warning for each one until it does.';

export const SHADOW_WARNING =
    'This project has a command or topic called "init", and the init word of this binary hides it: it cannot be run through here. Rename it.';
export const CRLF = '\r\n';
export const LF = '\n';

/** `state` is the second word of the shipped binary that is not a command file: it lists, shows and resets what the app keeps. */
export const STATE_WORD = 'state';
export const STATE_USAGE_LINE = `${STATE_WORD} [<doc>] [--reset] [--yes] [--quiet] [--json]`;
export const STATE_HELP = `Usage: ${STATE_USAGE_LINE}

Lists the documents the app keeps in its state folder, shows one, or resets one so the app starts again from its defaults.

  ${STATE_WORD}                   list the documents
  ${STATE_WORD} <doc>             show one
  ${STATE_WORD} <doc> --reset     delete it (asks first; --yes skips the question)

The folder is "artemis".stateDir in package.json (default "state").`;

export const STATE_FLAGS = {
    json: '--json',
    help: '--help',
    helpShort: '-h',
    yes: '--yes',
    yesShort: '-y',
    reset: '--reset',
    quiet: '--quiet'
} as const;

export const STATE_SHADOW_WARNING =
    'This project has a command or topic called "state", and the state word of this binary hides it: it cannot be run through here. Rename it.';

export const STATE_RESET_HINT = 'Pass --yes to reset without a question.';
export const STATE_RECOVERY_HINT = 'Reset it with --reset to start again from the defaults.';
export const NO_STATE_YET = 'No state yet in';

/** `doctor` checks the install and the project, and says how to fix each problem. */
export const DOCTOR_WORD = 'doctor';
export const DOCTOR_USAGE_LINE = `${DOCTOR_WORD} [--fix] [--quiet] [--json]`;
export const DOCTOR_HELP = `Usage: ${DOCTOR_USAGE_LINE}

Checks the install and the project: which Artemis runs and which one the project wants, that the commands load, that no command hides a word of this binary, that the command list in AGENTS.md is up to date, and that the state documents can be read. Every problem comes with a fix. It exits 1 when a check fails (warnings do not).

  --fix   first writes or updates the command list in AGENTS.md (and CLAUDE.md), and fixes nothing else`;

export const DOCTOR_FLAGS = {
    fix: '--fix',
    json: '--json',
    help: '--help',
    helpShort: '-h',
    quiet: '--quiet'
} as const;

/** `skill` writes a short SKILL.md from the manifest, so an agent finds the commands without reading a page. */
export const SKILL_WORD = 'skill';
export const SKILL_USAGE_LINE = `${SKILL_WORD} [--write <path>] [--yes] [--quiet] [--json]`;
export const SKILL_HELP = `Usage: ${SKILL_USAGE_LINE}

Prints a short SKILL.md built from the commands of this project: how to find a command, how to call it, which ones are destructive and a few examples. With --write <path> it writes the file instead (creating the folders), and asks before it overwrites one (--yes skips the question).`;

export const SKILL_FLAGS = {
    json: '--json',
    help: '--help',
    helpShort: '-h',
    yes: '--yes',
    yesShort: '-y',
    quiet: '--quiet',
    write: '--write'
} as const;

export const SKILL_SHADOW_WARNING =
    'This project has a command or topic called "skill", and the skill word of this binary hides it: it cannot be run through here. Rename it.';
export const SKILL_OVERWRITE_HINT_PREFIX = 'Pass --yes to overwrite';
export const SKILL_WRITE_HINT = 'Give --write the path of a file, in a folder that can be created.';

/** The warning of `art help`, around the names of the files whose list is out of date. */
export const LISTING_STALE_PREFIX = 'Warning: the command list in ';
export const LISTING_STALE_SUFFIX = ' is out of date: run art doctor --fix.';
export const LISTING_STALE_JOINER = ' and ';
export const LISTING_REFRESH_FAILED_PREFIX = 'could not update the command listing in ';
export const LISTING_FILE_HINT = 'Check that it is a file you can read and write.';
export const LISTING_APPEARED_REASON = 'it appeared while art doctor --fix was running';
export const LISTING_WRITTEN_PREFIX = 'Wrote the command listing in ';
export const LISTING_UPDATED_PREFIX = 'Updated the command listing in ';

/** `history` shows what the audit trail recorded: the newest runs of project commands first. */
export const HISTORY_WORD = 'history';
/** The fewest runs `--limit` may ask for. */
export const HISTORY_MIN_LIMIT = 1;
/** What `--limit` takes: a whole number, 1 or more. */
export const POSITIVE_INTEGER = /^[1-9]\d*$/;
export const HISTORY_USAGE_LINE = `${HISTORY_WORD} [command words]... [--limit <n>] [--by <actor>] [--session <id>] [--all] [--json] [--quiet]`;
export const HISTORY_DEFAULT_LIMIT = 20;
export const HISTORY_HELP = `Usage: ${HISTORY_USAGE_LINE}

Shows the runs of project commands that the audit trail recorded, the newest first by the time each started: when, which command, who ran it when that is known (with ? when guessed), whether it was a dry run or its exit code, and its arguments. Commands run through ctx.invoke are hidden and counted on their caller, as (2 invoked); --all shows them indented under it. The command words filter to one command (its id, or an alias) and list all its runs; --by and --session keep one actor or session; --limit says how many to show (default ${HISTORY_DEFAULT_LIMIT}).

The trail is audit.jsonl in the state folder ("artemis".stateDir in package.json, default "state"), and "artemis": { "audit": false } turns it off.`;

export const HISTORY_FLAGS = {
    json: '--json',
    help: '--help',
    helpShort: '-h',
    quiet: '--quiet',
    limit: '--limit',
    by: '--by',
    session: '--session',
    all: '--all'
} as const;

export const HISTORY_SHADOW_WARNING =
    'This project has a command or topic called "history", and the history word of this binary hides it: it cannot be run through here. Rename it.';
export const HISTORY_LIMIT_HINT = `Give --limit a whole number of runs, ${HISTORY_MIN_LIMIT} or more: history --limit 5`;
export const NOTHING_RECORDED = 'Nothing recorded yet.';
export const HISTORY_DRY_RUN_TEXT = 'dry run';
export const HISTORY_EXIT_LABEL = 'exit';
/** What follows the name of a guessed actor. */
export const HISTORY_GUESSED_MARK = '?';
/** Between the fields of a run as text. */
export const HISTORY_COLUMN_SEPARATOR = '  ';
export const HISTORY_LIMIT_PREFIX = `${HISTORY_FLAGS.limit}=`;
export const HISTORY_BY_HINT = `Give ${HISTORY_FLAGS.by} the name of an actor, as the trail shows it: ${HISTORY_WORD} ${HISTORY_FLAGS.by} claude-code`;
export const HISTORY_BY_PREFIX = `${HISTORY_FLAGS.by}=`;
export const HISTORY_SESSION_HINT = `Give ${HISTORY_FLAGS.session} the id of a session, as ${HISTORY_WORD} --json shows it: ${HISTORY_WORD} ${HISTORY_FLAGS.session} 1a2b3c4d`;
export const HISTORY_SESSION_PREFIX = `${HISTORY_FLAGS.session}=`;
/** How far text indents a run per level under its caller. */
export const HISTORY_INDENT = '  ';
/** What follows the number of commands a run invoked. */
export const HISTORY_INVOKED_LABEL = 'invoked';

/** `new` writes the file of a new command, so an agent need not remember the layout. */
export const NEW_WORD = 'new';
export const NEW_USAGE_LINE = `${NEW_WORD} <command words>... --description <text> [--arg <name>]... [--flag <name>]... [--destructive] [--supports-dry-run] [--json] [--quiet]`;
export const NEW_HELP = `Usage: ${NEW_USAGE_LINE}

Writes the file of a new command in the commands folder of the project: one word per level, so "${NEW_WORD} db reset" is commands/db/reset.js, run as "db reset". The file is a working stub: it loads, has --help, and says where the work goes. It never overwrites a file, and refuses a name that is already a command or a topic.

  --description <text>   what the command does, one line (required)
  --arg <name>           a required argument (repeat for more)
  --flag <name>          a boolean flag (repeat for more)
  --destructive          writes "destructive: true"
  --supports-dry-run     writes "dryRun: true" and a ctx.plan / ctx.dryRun block

The command list in AGENTS.md is brought up to date, or written after the pointer of art init.`;

export const NEW_FLAGS = {
    json: '--json',
    help: '--help',
    helpShort: '-h',
    quiet: '--quiet',
    description: '--description',
    arg: '--arg',
    flag: '--flag',
    destructive: '--destructive',
    supportsDryRun: '--supports-dry-run'
} as const;

/** The flags of `new` that take a value, as `--x value` or `--x=value`. */
export const NEW_VALUE_FLAGS: readonly string[] = [
    NEW_FLAGS.description,
    NEW_FLAGS.arg,
    NEW_FLAGS.flag
];

/** What a command word, and the name of an arg or a flag, may look like. */
export const NEW_WORD_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const NEW_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

/** A name an object can use as a key without quotes (what Prettier leaves unquoted). */
export const IDENTIFIER_PATTERN = /^[a-z][a-z0-9]*$/;

/** A line break: a description is one line. */
export const NEWLINE_PATTERN = /[\r\n]/;

/** What `"type"` says in a package.json of ES modules. */
export const MODULE_TYPE = 'module';
/** Separates a flag from its value in `--x=value`. */
export const EQUALS_SIGN = '=';
/** The characters of a JavaScript string literal that `new` writes: the quotes and the escape. */
export const SINGLE_QUOTE = "'";
export const BACKSLASH = '\\';

export const NEW_PLACEHOLDER = 'TODO: describe';
export const NEW_PLAN_PLACEHOLDER = 'TODO: describe each step this command takes';
export const NEW_WORK_COMMENT =
    '// TODO: the work. ctx.exec runs a program. For a failure the caller can fix, throw new CommandError(message, { hint }) (add CommandError to the import above).';
/** The stub's second comment line: filling it in leaves the list of commands stale until this runs. */
export const NEW_LISTING_COMMENT =
    '// Once it is filled in, run art doctor --fix: it updates the list of commands in AGENTS.md.';
/** What follows the bin in the Next: line `new` prints when it wrote a list: filling the stub in makes it stale. */
export const NEW_NEXT_FIX = 'doctor --fix';
/**
 * Why, after that Next: line in text: a shell comment, so the line still pastes as a command.
 * Under `--json` the reason is left out, and `next` holds commands only.
 */
export const NEW_NEXT_FIX_REASON_PREFIX = '  # after you fill in ';
export const NEW_NEXT_FIX_REASON_MIDDLE = ': updates its line in ';

/** The width Prettier wraps at in this repository, and the indent of one level: a new file is written to match. */
export const NEW_PRINT_WIDTH = 100;
export const NEW_INDENT = '    ';

/** The words of the shipped binary that help lists under "Built-in" and `help --json` under "builtins". */
export const BUILTINS: readonly Builtin[] = [
    {
        id: INIT_WORD,
        usage: INIT_USAGE_LINE,
        description: 'Make the current folder a project',
        args: [],
        flags: {},
        examples: [INIT_WORD]
    },
    {
        id: STATE_WORD,
        usage: STATE_USAGE_LINE,
        description: 'List, show or reset the documents the app keeps',
        args: [{ name: 'doc', description: 'The document to show or reset' }],
        flags: {
            reset: {
                type: FLAG_TYPE.BOOLEAN,
                description: 'Delete the document so the app starts again from its defaults'
            }
        },
        examples: [STATE_WORD, `${STATE_WORD} steps`, `${STATE_WORD} steps --reset --yes`]
    },
    {
        id: SKILL_WORD,
        usage: SKILL_USAGE_LINE,
        description: 'Write a short SKILL.md for agents, from the commands of this project',
        args: [],
        flags: {
            write: {
                type: FLAG_TYPE.STRING,
                description: 'Write the file here instead of printing it'
            }
        },
        examples: [SKILL_WORD, `${SKILL_WORD} --write .claude/skills/art/SKILL.md`]
    },
    {
        id: DOCTOR_WORD,
        usage: DOCTOR_USAGE_LINE,
        description: 'Check the install and the project, and say how to fix each problem',
        args: [],
        flags: {
            fix: { type: FLAG_TYPE.BOOLEAN, description: 'Write or update the command list' }
        },
        examples: [DOCTOR_WORD]
    },
    {
        id: HISTORY_WORD,
        usage: HISTORY_USAGE_LINE,
        description: 'Show the recorded runs of project commands, newest first',
        args: [
            { name: 'command', description: 'Only this command, by id or alias (several words)' }
        ],
        flags: {
            limit: {
                type: FLAG_TYPE.STRING,
                description: `How many runs to show (default ${HISTORY_DEFAULT_LIMIT})`
            },
            by: { type: FLAG_TYPE.STRING, description: 'Only the runs of this actor' },
            session: { type: FLAG_TYPE.STRING, description: 'Only the runs of this session' },
            all: {
                type: FLAG_TYPE.BOOLEAN,
                description: 'Show the invoked commands under their callers'
            }
        },
        examples: [HISTORY_WORD, `${HISTORY_WORD} db reset`, `${HISTORY_WORD} --limit 5 --json`]
    },
    {
        id: NEW_WORD,
        usage: NEW_USAGE_LINE,
        description: 'Write the file of a new command, ready to fill in',
        args: [
            {
                name: 'words',
                required: true,
                description: 'The words of the command id (several words are a topic and a command)'
            }
        ],
        flags: {
            description: {
                type: FLAG_TYPE.STRING,
                description: 'What the command does, one line (required)'
            },
            arg: {
                type: FLAG_TYPE.STRING,
                multiple: true,
                description: 'A required argument (repeatable)'
            },
            flag: {
                type: FLAG_TYPE.STRING,
                multiple: true,
                description: 'A boolean flag (repeatable)'
            },
            destructive: { type: FLAG_TYPE.BOOLEAN, description: 'Mark it destructive' },
            'supports-dry-run': {
                type: FLAG_TYPE.BOOLEAN,
                description: 'Mark it as honoring --dry-run'
            }
        },
        examples: [
            `${NEW_WORD} hello --description "Say hello"`,
            `${NEW_WORD} db reset --description "Delete the local database" --destructive --supports-dry-run`
        ]
    }
];

/** The one word a published tool gets, when it turns auditing on: `history`. */
export const HISTORY_BUILTINS: readonly Builtin[] = BUILTINS.filter(
    (builtin) => builtin.id === HISTORY_WORD
);

/** What a word's help text starts with: a tool's bin goes right after it. */
export const USAGE_PREFIX = 'Usage: ';

/** Every word the shipped binary handles itself: a project command or topic with one of these names is hidden. */
export const WORD_NAMES: readonly string[] = BUILTINS.map((builtin) => builtin.id);
/** The first words the binary keeps for itself: `help` and its own words. */
export const BINARY_WORDS: readonly string[] = [HELP_WORD, ...WORD_NAMES];

/** The `listing` check of `doctor`, and what joins the sentences of more than one file. */
export const LISTING_NOT_CHECKED = 'Not checked: the commands could not be read.';
export const LISTING_NONE = 'No command listing: art doctor --fix writes one.';
export const LISTING_UP_TO_DATE = 'The command listing is up to date.';
export const LISTING_UNREADABLE_FIX = 'Check that it is a file you can read.';
export const LISTING_OUTDATED_FIX = 'Run art doctor --fix to update it.';
export const SENTENCE_END = '.';
export const SENTENCE_JOINER = '; ';

/** How `doctor` lays out a check in text: the status label, the id padded to the longest, the fix under it. */
export const DOCTOR_STATUS_LABEL = {
    [DOCTOR_STATUS.OK]: 'ok  ',
    [DOCTOR_STATUS.WARN]: 'warn',
    [DOCTOR_STATUS.FAIL]: 'FAIL'
} as const;
export const DOCTOR_ID_WIDTH = DOCTOR_CHECK.HISTORY_PREVIEWED.length;
export const DOCTOR_FIX_INDENT = '      ';

export const SKILL_WRITE_PREFIX = `${SKILL_FLAGS.write}=`;
export const DOCTOR_SINGULAR_FAILED = '1 check failed';

/** Between the names of the commands a health check lists. */
export const LIST_SEPARATOR = ', ';
