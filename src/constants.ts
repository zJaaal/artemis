import type { StdioOptions } from 'node:child_process';

import type { ActorRule, AgentMarkerRule, ExecMode, FlagDefinition, StyleCodes } from './models.js';

export const BYTES_PER_KB = 1024;
/** Where the words of the command line start in `process.argv`: after node and the script. */
export const ARGV_WORDS_START = 2;

/** Exit codes: 0 success, 1 the command failed, 2 the command line was wrong. */
export const EXIT_CODE = { OK: 0, FAILED: 1, USAGE: 2 } as const;

/** The exit codes of a failure: a failed run never exits with OK. */
export const FAILURE_CODES = [EXIT_CODE.FAILED, EXIT_CODE.USAGE] as const;

// Symbol.for, so a definition is recognised even if two copies of Artemis end up loaded
export const COMMAND_TAG = Symbol.for('artemis.command');
export const TOPIC_TAG = Symbol.for('artemis.topic');

// Errors are tagged the same way, so an error thrown by another copy of Artemis (a project's own
// local copy under a global `art`) is still recognised: `instanceof` only knows one copy.
export const COMMAND_ERROR_TAG = Symbol.for('artemis.command-error');
export const USAGE_ERROR_TAG = Symbol.for('artemis.usage-error');
export const EXEC_ERROR_TAG = Symbol.for('artemis.exec-error');

/** The type of the value a flag takes. */
export const FLAG_TYPE = { BOOLEAN: 'boolean', STRING: 'string' } as const;
export const FLAG_TYPES = Object.values(FLAG_TYPE);

/** A short flag is a single character (`-s`); the parser rejects anything else. */
export const SHORT_FLAG_LENGTH = 1;

/** The flags every command gets. Their names and shorts are reserved. */
export const GLOBAL_FLAGS = {
    help: { type: FLAG_TYPE.BOOLEAN, short: 'h', description: 'Show help for the command' },
    json: {
        type: FLAG_TYPE.BOOLEAN,
        description: 'Print the result (or the error) as JSON on stdout'
    },
    yes: {
        type: FLAG_TYPE.BOOLEAN,
        short: 'y',
        description: 'Never prompt; use flags, saved values or defaults'
    },
    'dry-run': {
        type: FLAG_TYPE.BOOLEAN,
        description: 'Say what the command would do, and do none of it'
    },
    quiet: {
        type: FLAG_TYPE.BOOLEAN,
        description:
            'Hide warnings, Next: lines, the version warning and child output; the result and errors still print'
    },
    log: {
        type: FLAG_TYPE.STRING,
        description: 'Write everything the command and its child processes print to this file'
    }
} as const satisfies Record<string, FlagDefinition>;

/** The value a flag takes, as a usage line writes it: only `--log` takes one, a file. */
const GLOBAL_FLAG_VALUE = ' <file>';

/** The global flags as one line, long names in their declared order: what a brief listing and a usage hint state once. */
export const GLOBAL_FLAGS_TEXT: string = Object.entries(GLOBAL_FLAGS)
    .map(([name, flag]) => `--${name}${flag.type === FLAG_TYPE.STRING ? GLOBAL_FLAG_VALUE : ''}`)
    .join(' ');

export const RESERVED_FLAGS: readonly string[] = Object.keys(GLOBAL_FLAGS);

/** The global flags as typed on a command line: `--json`, `-y`, ... */
export const GLOBAL_FLAG_TOKENS: readonly string[] = Object.entries(GLOBAL_FLAGS).flatMap(
    ([name, flag]) => [`--${name}`, ...('short' in flag ? [`-${flag.short}`] : [])]
);

/** Why a child cannot run in a folder: it is not there, it is not a folder, or this user cannot enter it. */
export const FOLDER_PROBLEM = {
    MISSING: 'missing',
    NOT_A_FOLDER: 'not-a-folder',
    NO_ACCESS: 'no-access'
} as const;
export const EXEC_FOLDER_ACCESS_HINT = "Check the folder's permissions, or pass another cwd.";
export const EXEC_NOT_A_FOLDER_HINT = 'Pass a folder as cwd.';

/** The kind `parseArgs` gives the tokens that are options. */
export const OPTION_TOKEN = 'option';
export const RESERVED_SHORTS: readonly string[] = Object.values(GLOBAL_FLAGS).flatMap((flag) =>
    'short' in flag ? [flag.short] : []
);

export const HELP_WORD = 'help';
/** A frame of an ES module in a stack: `at fn (file:///x.js:1:2)`; the url, the line and the column. */
export const STACK_FRAME_PATTERN = /^\s+at .*?(file:\/\/.+):(\d+):(\d+)\)?$/;
export const FRAME_PATH_SEPARATOR = '/';
/** The two spellings of the help flag. */
export const HELP_FLAGS: readonly string[] = ['--help', '-h'];
/** A topic alias or default: one word with no ":" that does not start with "-", "_" or ".". */
export const TOPIC_WORD_PATTERN = /^[^-_.\s:][^\s:]*$/;

/** Ends the flags: everything after it is a plain argument. */
export const TERMINATOR = '--';
export const JSON_FLAG = '--json';
export const LOG_FLAG = '--log';
export const LOG_FLAG_PREFIX = '--log=';
export const DRY_RUN_FLAG = '--dry-run';
export const QUIET_FLAG = '--quiet';
export const FLAG_PREFIX = '-';

/** Files and folders starting with one of these are private: helpers, data, the topic file. */
export const PRIVATE_PREFIXES = ['_', '.'] as const;
export const COMMAND_EXTENSION = '.js';
export const TOPIC_FILE = '_topic.js';

/** Words of a command id are joined with this ("uve config set"); "uve:config:set" also works. */
export const ID_SEPARATOR = ' ';
/** Written after the closing bracket of a repeatable flag in a usage line. */
export const USAGE_REPEAT = '...';
export const ALIAS_SEPARATOR = ':';

/** Node appends a paragraph about "--" to unknown option errors; the first sentence is the useful part. */
export const ERROR_SENTENCE_SEPARATOR = '. ';

/** A typo is suggested when it is within this many edits, or a third of the name's length. */
export const SUGGEST_MIN_DISTANCE = 2;
export const SUGGEST_LENGTH_DIVISOR = 3;
/** The edit distance of a typo clear enough that no search by meaning is needed. */
export const CLEAR_TYPO_DISTANCE = 1;

export const ANSI_ESCAPE = '\u001b[';
export const ANSI_RESET = 0;

/** Shows the cursor again: a question that is cancelled may leave it hidden. */
export const SHOW_CURSOR = `${ANSI_ESCAPE}?25h`;

/** Ctrl+C reaches the prompt edge as this key with `ctrl` set, because stdin is in raw mode. */
export const INTERRUPT_KEY = 'c';

/** SGR codes of each style. */
export const STYLE_CODES = {
    bold: 1,
    dim: 2,
    red: 31,
    green: 32,
    yellow: 33,
    cyan: 36
} as const satisfies StyleCodes;

export const DEFAULT_COLOR_ENV = 'NO_COLOR';

export const NOT_INTERACTIVE_MESSAGE =
    'This command needs input, but it is not running interactively.';
export const NOT_INTERACTIVE_HINT = 'Pass --yes to skip the question.';
/**
 * `--yes` and `--json` never answer a question, so when one of them was passed and the command asks
 * anyway, "pass --yes" would send the caller round in a circle: it has to answer another way.
 */
export const ASKS_REGARDLESS_HINT =
    'This command asks even with --yes or --json: answer it with the flags it documents (see --help).';
export const CANCELLED_MESSAGE = 'Cancelled.';
export const DESTRUCTIVE_CONFIRM_HINT = 'Pass --yes to confirm.';
/** A word that starts like `FOO=1`: an environment assignment, not a command. */
export const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
export const NEXT_PREFIX = 'Next:';
/** `ctx.exec`: how much of a failed child is kept, and how long a child gets to stop after SIGTERM. */
export const EXEC_TAIL_LINES = 20;
export const EXEC_TAIL_LINE_CHARS = 200;
/** How many lines matching `errorPattern` a failed child keeps: the first ones. */
export const EXEC_ERROR_LINES = 20;
/** The longest line `errorPattern` reads whole: a line that never ends (a progress bar) must not grow without limit. */
export const EXEC_ERROR_LINE_BUFFER_CHARS = 64 * BYTES_PER_KB;
export const EXEC_PATTERN_STATEFUL_FLAGS = ['g', 'y'] as const;
export const EXEC_PATTERN_STATEFUL =
    'ctx.exec: errorPattern cannot have the g or y flag, they make test() remember where it was';
/** Where piped child output is shown: nowhere, or split like the child's own streams. */
export const EXEC_ECHO = { NONE: 'none', SPLIT: 'split' } as const;
/** What a child shown to a terminal becomes when its output has to be read: piped, and still shown stream by stream. */
export const EXEC_PIPED_SHOWN: ExecMode = { pipe: true, echo: EXEC_ECHO.SPLIT, keep: true };
export const ERROR_LINES_HEADING = 'Error lines';
export const EXEC_START_HINT = 'Check that it is an executable this user may run.';
export const EXEC_KILL_GRACE_MS = 5000;
/** After a child exits, how long its output pipes get to drain before they are cut (a grandchild may hold them open). */
export const EXEC_DRAIN_MS = 200;
export const MS_PER_SECOND = 1000;
export const EXEC_NOT_FOUND_HINT = 'Install it, or check PATH.';
export const EXEC_LOG_HINT_PREFIX = 'Full log:';
export const EXEC_NO_LOG_HINT = 'Run again with --log <file> to keep its full output.';
export const LINE_BREAK = '\n';
/** `w` creates the file or empties the one that is there. */
export const LOG_FILE_OPEN_MODE = 'w';
/** The log is written in batches: when this much is waiting, or this long after the first line waits. */
export const LOG_FLUSH_BYTES = 64 * BYTES_PER_KB;
export const LOG_FLUSH_MS = 100;
export const LOG_FILE_HINT = 'Check the folder exists and can be written.';
/** Version ranges: the forms the checker understands. Anything else is "not checked", never a warning. */
export const RANGE_OR = '||';
export const RANGE_WILDCARDS: readonly string[] = ['*', 'x', 'X'];
/** The operators of a range comparator, the longer before its prefix, so `>=` is not read as `>`. */
export const RANGE_OPERATOR = {
    AT_LEAST: '>=',
    AT_MOST: '<=',
    ABOVE: '>',
    BELOW: '<',
    CARET: '^',
    TILDE: '~',
    EQUAL: '='
} as const;
export const RANGE_OPERATORS = Object.values(RANGE_OPERATOR);
export const VERSION_PREFIXES = ['v', 'V'] as const;
export const VERSION_PART = /^\d+$/;
export const VERSION_SEPARATOR = '.';
export const VERSION_PARTS_MAX = 3;
export const WHITESPACE = /\s/;
export const RANGE_PRERELEASE_MARKS: readonly string[] = ['-', '+'];
/** The package the doctor and the version warning look for, and where npm puts a copy of it. */
export const ARTEMIS_PACKAGE = '@zjaaal/artemis';
export const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies'] as const;
export const DOCTOR_COMMAND_HINT = 'Run art doctor.';
export const VERSION_WARNING_LABEL = 'warning:';
/** `art skill`: how many examples the generated skill lists at most, and the file `help --agents` prints. */
/** The destructive commands the generated skill lists before it says how many more there are. */
export const SKILL_MAX_DESTRUCTIVE = 20;
/** The most bytes the "Writing a command" section may take, with the default bin and commands folder. */
export const SKILL_AUTHORING_MAX_BYTES = 900;
/** The most bytes the generated skill of the fixture project may take. */
export const SKILL_MAX_BYTES = 4 * BYTES_PER_KB;
export const SKILL_MAX_EXAMPLES = 10;
export const AGENTS_FILE = 'AGENTS.md';
export const LINE_BREAKS = /\s*[\r\n]+\s*/g;
export const DRY_RUN_HEADER = 'Dry run, nothing was changed. It would:';
export const DRY_RUN_EMPTY = 'Nothing to do.';
export const DRY_RUN_FIRST_HINT = 'Pass --dry-run first to see what it would do.';

export const TABLE_INDENT = '  ';
export const TABLE_GAP = '  ';
export const SECTION_SEPARATOR = '\n\n';
export const NOTE_SEPARATOR = '; ';

/** What help says about the two markers of a command definition. */
export const DESTRUCTIVE_NOTE =
    'Changes or deletes data that cannot be recovered. It asks first; pass --yes to confirm without a question.';
/** Said after the Destructive line of a command whose `destructive` is a function of the call. */
export const DESTRUCTIVE_BY_CALL_NOTE = '(depends on the arguments and flags)';
export const DRY_RUN_NOTE = 'Says what it would do and changes nothing.';

/** The tail of the line a brief manifest ends with: how to get one command in full. */
export const BRIEF_MORE_SUFFIX = 'help <command> --json';
/** Above this many commands the top-level brief listing shows topics instead of commands. */
export const BRIEF_FOLD_THRESHOLD = 40;
/** The labels of the `more` line of the text listing: one command in full, or a topic to open. */
export const BRIEF_COMMAND_LABEL = 'One command in full:';
export const BRIEF_TOPIC_LABEL = 'One topic in full:';
export const BRIEF_TOPIC_MORE_SUFFIX = 'help <topic> --json --brief';
export const BRIEF_SEARCH_SUFFIX = 'help --search <words> --json';
export const BRIEF_FLAG = '--brief';
/** The flags that make `help` print the brief JSON listing. */
export const BRIEF_LISTING_FLAGS = '--json --brief';
/** Search and "did you mean": text is split on anything that is not a Unicode letter or digit. */
export const SEARCH_WORD_SPLIT = /[^\p{L}\p{N}]+/u;
/** Words shorter than this are dropped: a one-character word says nothing. */
export const SEARCH_MIN_WORD_CHARS = 2;
/** The separator between choices in a usage line: `<a|b>`. */
export const CHOICE_SEPARATOR = '|';
export const SEARCH_STOP_WORDS: readonly string[] = [
    'the',
    'and',
    'for',
    'with',
    'from',
    'into',
    'of',
    'to',
    'in',
    'on',
    'an'
];
export const SEARCH_FLAG = '--search';
/** The flags of `help` that cannot go with a search. */
export const SEARCH_CLASH_FLAGS: readonly string[] = ['--brief', '--agents', '--authoring'];
export const SEARCH_FLAG_PREFIX = `${SEARCH_FLAG}=`;
/** A query word matches a longer command word it is a prefix of, when it has at least this many characters. */
export const SEARCH_PREFIX_MIN = 4;
/** Added once to the score of a command when a query word matches a word of its id. */
export const SEARCH_ID_BONUS = 1;
export const SEARCH_MAX_MATCHES = 5;
export const SEARCH_NO_MATCH_TEXT = 'No command matches.';
export const SEARCH_EXAMPLE = 'reset database';
export const SEARCH_STOP_WORD_SET: ReadonlySet<string> = new Set(SEARCH_STOP_WORDS);
/** The most ids "did you mean one of" names. */
export const UNKNOWN_COMMAND_MAX_IDS = 3;
/** What a usage hint says after the usage line, before the global flags. */
export const USAGE_HINT_GLOBAL = 'Global:';
export const AGENTS_FLAG = '--agents';
export const AUTHORING_FLAG = '--authoring';
/** The sections of the shipped AGENTS.md, found by their exact heading line. A missing one is a bug in the package. */
export const AGENTS_CALLING_HEADING = '## Calling a command (the contract an agent relies on)';
export const AGENTS_ADDING_HEADING = '## Adding a command (for an agent writing its own tooling)';
export const AGENTS_RUNNING_HEADING = '## Running the CLI';
/** What `help --agents` must stay under, in bytes: it is what a calling agent reads up front. */
export const AGENTS_DOC_MAX_BYTES = 5 * BYTES_PER_KB;
/** Starts a section of AGENTS.md. */
export const MARKDOWN_SECTION_START = '## ';
export const MARKDOWN_FENCE = '```';
export const SECTION_JOINER = '\n\n';

export const NO_COMMAND = null;

/** What a document file ends with, and what a file being written ends with until it is renamed into place. */
export const JSON_EXTENSION = '.json';
export const TEMP_SUFFIX = '.tmp';

/** Node system error codes the framework reacts to. */
export const ERROR_CODE = {
    EXISTS: 'EEXIST',
    MISSING: 'ENOENT',
    NOT_A_DIRECTORY: 'ENOTDIR',
    PERMISSION_DENIED: 'EPERM',
    ACCESS_DENIED: 'EACCES',
    BUSY: 'EBUSY',
    MODULE_NOT_FOUND: 'ERR_MODULE_NOT_FOUND',
    ABORTED: 'ABORT_ERR'
} as const;

/**
 * How a read fails on Windows while another process is deleting the file: Windows keeps a deleted
 * file in a "delete pending" state until the last handle closes, and opening it then says EPERM or
 * EBUSY instead of ENOENT. So the read is tried again, briefly.
 */
export const BUSY_READ_RETRIES = 10;
export const BUSY_READ_RETRY_MS = 20;
export const BUSY_READ_CODES: readonly string[] = [ERROR_CODE.PERMISSION_DENIED, ERROR_CODE.BUSY];

/** The errors that mean this user may not enter a folder. */
export const NO_ACCESS_CODES: readonly string[] = [
    ERROR_CODE.ACCESS_DENIED,
    ERROR_CODE.PERMISSION_DENIED
];

/** The package a command file imports the framework from. */
export const PACKAGE_NAME = '@zjaaal/artemis';

/** The shipped binary finds its project through the nearest package.json. */
export const MANIFEST_FILE = 'package.json';
export const CONFIG_KEY = 'artemis';

/** Where npm puts an installed package: a tool in here is always its own package, whatever it holds. */
export const NODE_MODULES = 'node_modules';
export const SCOPE_FOLDER_PREFIX = '@';
export const DEFAULT_COMMANDS_FOLDER = 'commands';
export const DEFAULT_STATE_FOLDER = 'state';
export const DEFAULT_BIN_NAME = 'art';
export const FLAG_WITHOUT_COMMAND_SUBJECT = 'There is no command for';
/** Said where a version cannot be read. */
export const UNKNOWN_VERSION_TEXT = 'an unknown version';
export const VERSION_NOT_CHECKED = 'not checked: the running version is unknown';

/** npm names the command of a string `bin` after the package, without its `@scope/`. */
export const SCOPE_PREFIX = /^@[^/]+\//;

/** A string that is a URL, such as `file:///app/bin.js` or `http://x`, and not a path (`C:\\x` is a path). */
export const URL_LIKE = /^(file:|[a-z][a-z0-9+.-]*:\/\/)/i;

/** How `ctx.exec` starts a child: stdin ignored and both output streams piped, or everything inherited. */
export const EXEC_STDIO_PIPED: StdioOptions = ['ignore', 'pipe', 'pipe'];
/** What a detached call that never started has in common: no pid, and neither a missing program nor a folder problem until said. */
export const DETACHED_NOT_STARTED = {
    pid: undefined,
    notFound: false,
    cwdProblem: undefined
} as const;
/** A detached child: no stdin; stdout and stderr are the log file, whose descriptor is filled in at spawn. */
export const EXEC_DETACHED_STDIN = 'ignore' as const;
export const EXEC_DETACHED_LOG_MODE = 'a';
/** The keys a detached call may have: anything else is a `TypeError`. */
export const EXEC_DETACHED_KEYS: readonly string[] = ['cwd', 'env', 'detached', 'logFile'];
export const EXEC_DETACHED_NEEDS_LOGFILE =
    'ctx.exec: detached: true needs a logFile (a path that is not empty) for the output of the child';
export const EXEC_LOGFILE_WITHOUT_DETACHED = 'ctx.exec: logFile only goes with detached: true';
export const EXEC_STDIO_INHERITED: StdioOptions = 'inherit';
export const EXEC_OUTPUT_ENCODING = 'utf8';

/** Piped output is split into lines for `tail`; a Windows child ends them with a carriage return too. */
export const LINE_END = '\n';
export const CARRIAGE_RETURN = /\r$/;

/** The mode of a child that writes straight to the terminal: nothing is read or kept. */
export const EXEC_INHERITED: ExecMode = { pipe: false, echo: EXEC_ECHO.NONE, keep: false };

/** The mode of a piped child whose output nobody is shown but `tail` keeps. */
export const EXEC_PIPED_HIDDEN: ExecMode = { pipe: true, echo: EXEC_ECHO.NONE, keep: true };

/** How many words of the command line a leading flag takes: itself, or itself and its value (`--log file`). */
export const FLAG_ALONE_WORDS = 1;
export const FLAG_WITH_VALUE_WORDS = 2;

/** A version range body has one to three numbers: `1`, `1.2` or `1.2.3`. */
export const VERSION_MAJOR_ONLY = 1;
export const VERSION_MAJOR_MINOR = 2;
export const VERSION_MAJOR_INDEX = 0;
export const VERSION_MINOR_INDEX = 1;
export const VERSION_PATCH_INDEX = 2;

// ---------------------------------------------------------------------------------------------
// The audit trail
// ---------------------------------------------------------------------------------------------

/** One line per run of a project command, appended here under the state folder. */
export const AUDIT_FILE_NAME = 'audit.jsonl';
/** What the file becomes when it passes `AUDIT_MAX_BYTES`: one old file, replaced each time. */
export const AUDIT_ROTATED_FILE_NAME = 'audit.1.jsonl';
export const AUDIT_MAX_BYTES = BYTES_PER_KB * BYTES_PER_KB;
export const AUDIT_CONFIG_KEY = 'audit';
export const AUDIT_WRITE_WARNING = 'could not write the audit trail';

/** The variable whoever starts an agent sets to name it in the trail, and the one for its session. */
export const AUDIT_ACTOR_VARIABLE = 'ARTEMIS_ACTOR';
export const AUDIT_SESSION_VARIABLE = 'ARTEMIS_SESSION';
/** How many hexadecimal characters the id that links invoked lines to their caller has. */
export const AUDIT_ID_LENGTH = 8;

/** An actor's name, and a session's id, is cut at this many characters. */
export const AUDIT_ACTOR_MAX_LENGTH = 64;

/** Values that say a variable is off, once trimmed and lowercased. */
export const AGENT_FALSY = ['', '0', 'false', 'no', 'off'] as const;
/** Values that say an agent is there without naming it. */
export const AGENT_UNNAMED = ['1', 'true', 'yes', 'on'] as const;
/** What a value of `AI_AGENT` or `AGENT` may look like. */
export const AGENT_NAME_PATTERN = new RegExp(`^[a-z0-9_@.-]{1,${AUDIT_ACTOR_MAX_LENGTH}}$`);
/** Spellings that name an agent the trail knows by another name. */
export const AGENT_NAME_ALIASES = {
    github_copilot_vscode_agent: 'github-copilot',
    'github-copilot-cli': 'github-copilot',
    copilot: 'github-copilot'
} as const;
/** What follows an agent's name in a value: `devin@1`, `claude-code_2-1-325_agent`. */
export const AGENT_VERSION_MARK = '@';
export const AGENT_DETAIL_MARK = '_';

/** The variable that holds each agent's session. */
export const AGENT_SESSION_VARIABLES = {
    'claude-code': 'CLAUDE_CODE_SESSION_ID',
    codex: 'CODEX_THREAD_ID',
    amp: 'AMP_CURRENT_THREAD_ID',
    'github-copilot': 'COPILOT_AGENT_SESSION_ID',
    opencode: 'OPENCODE_SESSION_ID'
} as const;

/**
 * The variables agents set for themselves, read in order. Wrappers and derivatives come before the
 * tool they wrap, because they set its marker too. Their actors are the agent names known to `AGENT`.
 */
export const AGENT_MARKER_RULES = [
    { variable: 'CLAUDE_CODE_IS_COWORK', actor: 'claude-cowork', set: true },
    {
        variable: 'AMP_CURRENT_THREAD_ID',
        actor: 'amp',
        set: true,
        session: AGENT_SESSION_VARIABLES.amp
    },
    { variable: 'QWEN_CODE', actor: 'qwen-code', is: '1' },
    { variable: 'KILO', actor: 'kilo', is: '1' },
    {
        variable: 'CLAUDECODE',
        actor: 'claude-code',
        is: '1',
        session: AGENT_SESSION_VARIABLES['claude-code']
    },
    { variable: 'GEMINI_CLI', actor: 'gemini-cli', is: '1' },
    {
        variable: 'CODEX_THREAD_ID',
        actor: 'codex',
        set: true,
        session: AGENT_SESSION_VARIABLES.codex
    },
    { variable: 'CODEX_CI', actor: 'codex', set: true, session: AGENT_SESSION_VARIABLES.codex },
    {
        variable: 'CODEX_SANDBOX',
        actor: 'codex',
        set: true,
        session: AGENT_SESSION_VARIABLES.codex
    },
    { variable: 'CURSOR_AGENT', actor: 'cursor', set: true },
    { variable: 'CURSOR_EXTENSION_HOST_ROLE', actor: 'cursor', is: 'agent-exec' },
    {
        variable: 'COPILOT_CLI',
        actor: 'github-copilot',
        is: '1',
        session: AGENT_SESSION_VARIABLES['github-copilot']
    },
    {
        variable: 'COPILOT_AGENT',
        actor: 'github-copilot',
        is: '1',
        session: AGENT_SESSION_VARIABLES['github-copilot']
    },
    {
        variable: 'COPILOT_AGENT_SESSION_ID',
        actor: 'github-copilot',
        set: true,
        session: AGENT_SESSION_VARIABLES['github-copilot']
    },
    { variable: 'OPENCODE', actor: 'opencode', is: '1', session: AGENT_SESSION_VARIABLES.opencode },
    { variable: 'GOOSE_TERMINAL', actor: 'goose', is: '1' },
    { variable: 'AUGMENT_AGENT', actor: 'augment', set: true },
    { variable: 'CLINE_ACTIVE', actor: 'cline', is: 'true' },
    { variable: 'ROO_ACTIVE', actor: 'roo', is: 'true' },
    { variable: 'ANTIGRAVITY_AGENT', actor: 'antigravity', set: true },
    { variable: 'CRUSH', actor: 'crush', is: '1' },
    { variable: 'PI_CODING_AGENT', actor: 'pi', is: 'true' },
    { variable: 'TRAE_AI_SHELL_ID', actor: 'trae', set: true },
    { variable: 'JUNIE_DATA', actor: 'junie', set: true }
] as const satisfies readonly AgentMarkerRule[];

/**
 * Who runs, read from the environment: the first rule that gives a name wins. A detected agent is
 * only a label, never a permission. Sources, as read on 2026-12-24: agents.md issue 136, std-env
 * `src/agents.ts`, `@vercel/detect-agent`, agent-detect/ai-agent-detect,
 * sunsided/detect-coding-agent and iloveitaly/is-ai-agent.
 */
export const AUDIT_ACTOR_RULES = [
    { variable: AUDIT_ACTOR_VARIABLE, nameFromValue: true, declared: true },
    { variable: 'AI_AGENT', nameFromValue: true },
    // Too generic a name to trust a value the table does not know
    { variable: 'AGENT', nameFromValue: true, knownOnly: true },
    ...AGENT_MARKER_RULES,
    { variable: 'GITHUB_ACTIONS', actor: 'github-actions', is: 'true' },
    { variable: 'CI', actor: 'ci', isNot: ['false', '0'] }
] as const satisfies readonly ActorRule[];
export const NEWLINE = '\n';
export const POSIX_SEPARATOR = '/';
export const PARENT_FOLDER = '..';
export const YES_FLAG_TOKENS: readonly string[] = ['--yes', '-y'];
export const DRY_RUN_FLAG_TOKEN = '--dry-run';

// ---------------------------------------------------------------------------------------------
// Doctor: command health from the audit trail
// ---------------------------------------------------------------------------------------------

/** A command whose last this-many real runs all failed is reported. */
export const HEALTH_FAILING_RUNS = 3;
/** A destructive command with this many dry runs and no real run is reported. */
export const HEALTH_PREVIEW_RUNS = 3;
/** A command whose newest run is older than this many days is reported. */
export const HEALTH_STALE_DAYS = 60;
export const MS_PER_DAY = 24 * 60 * 60 * MS_PER_SECOND;

// ---------------------------------------------------------------------------------------------
// `art init`: the agent pointer and the gitignore line
// ---------------------------------------------------------------------------------------------

export const AGENTS_DOC_FILE = 'AGENTS.md';
export const CLAUDE_DOC_FILE = 'CLAUDE.md';
export const GITIGNORE_FILE = '.gitignore';
/** A file that already has this text already has the pointer, whatever its bin. */
export const POINTER_MARKER = 'help --json --brief';
/** The line of CLAUDE.md that imports AGENTS.md: the pointer is then already read. */
export const AGENTS_IMPORT = /^@AGENTS\.md\b/m;
/** What a new AGENTS.md starts with, before the pointer. */
export const NEW_AGENTS_TITLE = '# AGENTS.md';
/** The most bytes the pointer may take with the default bin. */
export const INIT_POINTER_MAX_BYTES = 400;
/** How the pointer of every version starts; with `POINTER_MARKER` it is how the listing finds it. */
export const POINTER_LEAD = "This project's commands run through";
export const CRLF_EOL = '\r\n';
export const LF_EOL = '\n';

// The command listing `art new` and `art doctor --fix` write into AGENTS.md and CLAUDE.md.

/** A marker counts at the start of a line only. The start marker is found by this prefix, so its text can change. */
export const LISTING_START = '<!-- art:commands';
export const LISTING_END = '<!-- /art:commands -->';
/** The start line always says `art`: a published tool has no `new` or `doctor`. */
export const LISTING_START_LINE = `${LISTING_START} (written by art: art new and art doctor --fix update it, edits inside are replaced) -->`;
/** How the listing calls a binary. */
export const LISTING_RUNNER = 'npx';
/** The lead line, around the call of `help <command> --json`. */
export const LISTING_LEAD_START = `Every command is listed here: call the one you need directly, with \`--json\`, without \`${POINTER_MARKER}\` first. `;
export const LISTING_LEAD_END = ' gives one command in full when its usage line is not enough.';
/** A folded list has no line for every command, so its lead says how to reach one. */
export const LISTING_FOLDED_LEAD =
    'This project has too many commands to list them all: open a topic with its line below, then call the command you need with `--json`.';
export const CODE_SPAN = '`';
/** Wraps a code span that holds a backtick; the spaces are stripped by Markdown. */
export const CODE_SPAN_DOUBLE_OPEN = '`` ';
export const CODE_SPAN_DOUBLE_CLOSE = ' ``';

/** What could not be done to a file of the listing. */
export const FILE_ACCESS = { READ: 'read', WRITE: 'write' } as const;

/** What the search for the block found. */
export const LISTING_KIND = { NONE: 'none', COMPLETE: 'complete', BROKEN: 'broken' } as const;
/** What happens to the block of a file. */
export const LISTING_ACTION = {
    WRITE: 'write',
    UPDATE: 'update',
    CURRENT: 'current',
    BROKEN: 'broken',
    SKIP: 'skip'
} as const;
/** Which of the placement rules a caller allows: replace; also after the pointer; also at the end. */
export const PLACE_MODE = {
    REPLACE_ONLY: 'replace-only',
    PLACE: 'place',
    APPEND: 'append'
} as const;

// ---------------------------------------------------------------------------------------------
// Windows: starting `.cmd` and `.bat` files, and stopping a tree of processes
// ---------------------------------------------------------------------------------------------

/** What `process.platform` says on Windows. */
export const WINDOWS_PLATFORM = 'win32';

/** What Windows looks for when a command has no extension and PATHEXT says nothing. */
export const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';
export const PATHEXT_VARIABLE = 'PATHEXT';
export const PATH_VARIABLE = 'PATH';
export const COMSPEC_VARIABLE = 'ComSpec';
export const DEFAULT_COMSPEC = 'cmd.exe';

/** The separator of PATH and PATHEXT on Windows. */
export const WINDOWS_LIST_SEPARATOR = ';';

/** A file that only `cmd.exe` can start: a batch file. */
export const CMD_SCRIPT_PATTERN = /\.(?:cmd|bat)$/i;

/** An npm shim in `node_modules/.bin`: it hands its arguments to a second `cmd.exe`, so they are escaped twice. */
export const CMD_SHIM_PATTERN = /node_modules[\\/]\.bin[\\/][^\\/]+\.cmd$/i;

/** Every character `cmd.exe` gives a meaning to (and space), as `cross-spawn` lists them: each gets a `^` before it. */
export const CMD_META_CHARACTERS = /([()\][%!^"`<>&|;, *?])/g;

/** The arguments that make `cmd.exe` run one command line and stop (`/d` no AutoRun, `/s` keep the quotes, `/c` run). */
export const CMD_SWITCHES: readonly string[] = ['/d', '/s', '/c'];

/** The two rules for quoting an argument that `cmd.exe` hands to a program (https://qntm.org/cmd): backslashes before a quote, and at the end. */
export const CMD_QUOTE_BACKSLASHES = /(?=(\\+?)?)\1"/g;
export const CMD_TRAILING_BACKSLASHES = /(?=(\\+?)?)\1$/;
export const CMD_CARET = '^$1';
export const CMD_DOUBLED_BACKSLASHES = '$1$1';
export const CMD_ESCAPED_QUOTE = '$1$1\\"';

/** Windows refuses to rename over a file another process has open (EPERM, EACCES or EBUSY): try again, briefly. */
export const ATOMIC_RENAME_RETRIES = 10;
export const ATOMIC_RENAME_RETRY_MS = 20;
export const ATOMIC_RENAME_RETRY_CODES: readonly string[] = [
    ERROR_CODE.PERMISSION_DENIED,
    ERROR_CODE.ACCESS_DENIED,
    ERROR_CODE.BUSY
];

/** Windows has no process groups and no polite signal: `taskkill /T /F` ends a process and everything it started. */
export const TASKKILL_COMMAND = 'taskkill';
export const TASKKILL_ARGUMENTS: readonly string[] = ['/T', '/F'];
export const TASKKILL_PID_FLAG = '/pid';

/** The double quote that wraps an argument for `cmd.exe`. */
export const DOUBLE_QUOTE = '"';
/** A command with no path separator in it: a name to look up, not a path. */
export const BARE_COMMAND_PATTERN = /^[^\\/]+$/;

// ---------------------------------------------------------------------------------------------
// Value sets
// ---------------------------------------------------------------------------------------------

/** Which stream a piece of child output came from. */
export const CHILD_STREAM = { STDOUT: 'stdout', STDERR: 'stderr' } as const;

/** What a command line names. */
export const RESOLUTION_KIND = {
    COMMAND: 'command',
    TOPIC: 'topic',
    UNKNOWN: 'unknown',
    TYPO: 'typo'
} as const;

/** The questions of `ctx.prompt`. */
export const QUESTION_KIND = {
    CONFIRM: 'confirm',
    TEXT: 'text',
    SELECT: 'select',
    MULTISELECT: 'multiselect'
} as const;

/** What came of a question. */
export const PROMPT_OUTCOME = { ANSWERED: 'answered', CANCELLED: 'cancelled' } as const;

/** The verdict of a doctor check, as `art doctor --json` reports it. */
export const DOCTOR_STATUS = { OK: 'ok', WARN: 'warn', FAIL: 'fail' } as const;

/** The ids of the doctor checks, as `art doctor --json` reports them. */
export const DOCTOR_CHECK = {
    VERSION: 'version',
    RANGE: 'range',
    INSTALLED: 'installed',
    PROJECT: 'project',
    MODULE: 'module',
    COMMANDS: 'commands',
    WORDS: 'words',
    LISTING: 'listing',
    STATE: 'state',
    HISTORY: 'history',
    HISTORY_FAILING: 'history-failing',
    HISTORY_PREVIEWED: 'history-previewed',
    HISTORY_STALE: 'history-stale'
} as const;

/** Whether a version is inside a range. */
export const RANGE_VERDICT = {
    SATISFIED: 'satisfied',
    UNSATISFIED: 'unsatisfied',
    NOT_CHECKED: 'not-checked'
} as const;

/** What happens to a destructive call. */
export const DESTRUCTIVE_PLAN = { RUN: 'run', ASK: 'ask', REFUSE: 'refuse' } as const;

/** What a value checked against `choices` was given for, as the error says it. */
export const CHOICE_SUBJECT = { ARGUMENT: 'argument', FLAG_VALUE: 'value for flag' } as const;

/** How a run got started: the shipped binary or a project's own bin file. */
export const CLI_ROUTE = { SHIPPED: 'shipped', OWN: 'own' } as const;

/** What of a project hides a word of the binary. */
export const HIDDEN_BY = {
    FILE: 'file',
    FOLDER: 'folder',
    ALIAS: 'alias',
    TOPIC_ALIAS: 'topic-alias'
} as const;

/** What one step of `init` makes. */
export const INIT_STEP = { FOLDER: 'folder', FILE: 'file' } as const;

/** How `init` writes a file. */
export const FILE_MODE = { CREATE: 'create', UPDATE: 'update', APPEND: 'append' } as const;

/** What `art state` does. */
export const STATE_PLAN = {
    LIST: 'list',
    SHOW: 'show',
    UNKNOWN: 'unknown',
    RESET: 'reset',
    CANNOT_ASK: 'cannot-ask'
} as const;
