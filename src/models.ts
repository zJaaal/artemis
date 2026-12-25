import type { ResolveHook } from 'node:module';
import type { ParseArgsConfig } from 'node:util';

import type { AbstractPromptOptions } from '@topcli/prompts';

import type {
    EXIT_CODE,
    FOLDER_PROBLEM,
    STYLE_CODES,
    FLAG_TYPE,
    EXEC_ECHO,
    RANGE_OPERATOR,
    CHILD_STREAM,
    RESOLUTION_KIND,
    QUESTION_KIND,
    PROMPT_OUTCOME,
    DOCTOR_STATUS,
    DOCTOR_CHECK,
    RANGE_VERDICT,
    DESTRUCTIVE_PLAN,
    CHOICE_SUBJECT,
    CLI_ROUTE,
    HIDDEN_BY,
    INIT_STEP,
    FILE_MODE,
    STATE_PLAN,
    LISTING_KIND,
    LISTING_ACTION,
    PLACE_MODE,
    FILE_ACCESS
} from './constants.js';
import type { LockOptions } from './kits/store/models.js';
import type { CommandError, UsageError } from './errors/errors.js';

// ---------------------------------------------------------------------------------------------
// Definitions: what a command file declares
// ---------------------------------------------------------------------------------------------

export type FlagType = (typeof FLAG_TYPE)[keyof typeof FLAG_TYPE];

export type FlagDefinition = {
    type: FlagType;
    short?: string;
    multiple?: boolean;
    default?: boolean | string | readonly string[];
    choices?: readonly string[];
    description?: string;
};

export type FlagDefinitions = Record<string, FlagDefinition>;

/** What a command without `flags` declares. */
export type NoFlags = Record<never, FlagDefinition>;

export type ArgDefinition = {
    name: string;
    description?: string;
    required?: boolean;
    default?: string;
    choices?: readonly string[];
};

export type ArgDefinitions = readonly ArgDefinition[];

// ---------------------------------------------------------------------------------------------
// Inference: what run() receives, derived from the definition (types only, no runtime effect)
// ---------------------------------------------------------------------------------------------

/** The union of a definition's `choices`, or `string` when it has none. */
type ChoiceOf<TDefinition> = TDefinition extends {
    readonly choices: readonly (infer TChoice extends string)[];
}
    ? TChoice
    : string;

type ArgValue<TArg extends ArgDefinition> = TArg extends { readonly required: true }
    ? ChoiceOf<TArg>
    : TArg extends { readonly default: string }
      ? ChoiceOf<TArg>
      : ChoiceOf<TArg> | undefined;

// A flag declared with the wide `FlagDefinition` itself (not as a constant) has no known value type.
type FlagValue<TFlag extends FlagDefinition> = FlagDefinition extends TFlag
    ? unknown
    : TFlag extends { readonly type: typeof FLAG_TYPE.BOOLEAN }
      ? TFlag extends { readonly default: boolean }
          ? boolean
          : boolean | undefined
      : TFlag extends { readonly multiple: true }
        ? TFlag extends { readonly default: readonly string[] }
            ? ChoiceOf<TFlag>[]
            : ChoiceOf<TFlag>[] | undefined
        : TFlag extends { readonly default: string }
          ? ChoiceOf<TFlag>
          : ChoiceOf<TFlag> | undefined;

/** A required or defaulted arg is a string; an optional one may be undefined; `choices` narrow it. */
export type InferArgs<TArgs extends ArgDefinitions> = {
    [TArg in TArgs[number] as TArg['name']]: ArgValue<TArg>;
};

/** Boolean flags are booleans, string flags strings, `multiple` ones arrays; a default removes `undefined`. */
export type InferFlags<TFlags extends FlagDefinitions> = {
    -readonly [TName in keyof TFlags]: FlagValue<TFlags[TName]>;
};

// ---------------------------------------------------------------------------------------------
// Result schemas: the type of `result` in a definition, read from its JSON Schema (types only)
// ---------------------------------------------------------------------------------------------

/** A JSON Schema, kept as written: a plain object Artemis never reads at runtime. */
export type JsonSchema = Readonly<Record<string, unknown>>;

type Flatten<T> = { [K in keyof T]: T[K] };

/** The names in `required`; none when the list is not written as constants. */
type RequiredKeys<TSchema> = TSchema extends {
    readonly required: readonly (infer TKey extends string)[];
}
    ? string extends TKey
        ? never
        : TKey
    : never;

type ObjectResult<TSchema> = TSchema extends { readonly properties: infer TProperties }
    ? Flatten<
          {
              [K in RequiredKeys<TSchema>]: K extends keyof TProperties
                  ? InferResult<TProperties[K]>
                  : unknown;
          } & {
              [K in Exclude<keyof TProperties, RequiredKeys<TSchema>>]?:
                  InferResult<TProperties[K]> | undefined;
          }
      >
    : Record<string, unknown>;

type ArrayResult<TSchema> = TSchema extends { readonly items: infer TItems }
    ? InferResult<TItems>[]
    : unknown[];

/** One `type` name, with the sibling keywords of the schema it stands in. */
type TypeResult<TName, TSchema> = TName extends 'string'
    ? string
    : TName extends 'number' | 'integer'
      ? number
      : TName extends 'boolean'
        ? boolean
        : TName extends 'null'
          ? null
          : TName extends 'array'
            ? ArrayResult<TSchema>
            : TName extends 'object'
              ? ObjectResult<TSchema>
              : unknown;

/**
 * The type a JSON Schema describes, for the subset `const`, `enum`, `anyOf` and `type` (with
 * `properties`, `required` and `items`), read in that order. Anything else is `unknown`.
 */
export type InferResult<TSchema> = TSchema extends { readonly const: infer TValue }
    ? TValue
    : TSchema extends { readonly enum: readonly (infer TValue)[] }
      ? TValue
      : TSchema extends { readonly anyOf: readonly (infer TOption)[] }
        ? InferResult<TOption>
        : TSchema extends { readonly type: readonly (infer TName)[] }
          ? TypeResult<TName, TSchema>
          : TSchema extends { readonly type: infer TName }
            ? TypeResult<TName, TSchema>
            : unknown;

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

/** Color helpers; they return the text untouched when color is off. */
export type StyleFn = (text: unknown) => string;
export type StyleCodes = Record<string, number>;
export type Style = Record<keyof typeof STYLE_CODES, StyleFn>;

export type LogFn = (...parts: unknown[]) => void;
export type InvokeFn = (id: string, argv?: string[]) => Promise<unknown>;

// ---------------------------------------------------------------------------------------------
// ctx.prompt: Artemis's own types, so no question format of a library is promised. Values are
// strings because the library returns strings, and a CLI answer is text anyway.
// ---------------------------------------------------------------------------------------------

/** The hint of the error thrown when nobody can answer. */
/** Whether a question can be asked, and whether `--yes` or `--json` is why it cannot. */
export type PrompterMode = { interactive: boolean; flagsSkipQuestions: boolean };
export type PromptOptions = { hint?: string };
export type ConfirmOptions = PromptOptions & { initial?: boolean };
export type TextOptions = PromptOptions & { initial?: string };
export type Choice<TValue extends string> = {
    label: string;
    value: TValue;
    description?: string;
};
export type SelectOptions<TValue extends string> = PromptOptions & {
    choices: readonly Choice<TValue>[];
};
export type MultiselectOptions<TValue extends string> = PromptOptions & {
    choices: readonly (Choice<TValue> & { selected?: boolean })[];
};

/** `ctx.prompt`: four questions that return the answer itself. */
export type Prompter = {
    /** Yes or no. `initial` is what pressing Return answers; default false. */
    confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>;
    /** Free text. `initial` is returned when the user just presses Return. */
    text: (message: string, options?: TextOptions) => Promise<string>;
    /** One of the choices, by its `value`. */
    select: <const TValue extends string>(
        message: string,
        options: SelectOptions<TValue>
    ) => Promise<TValue>;
    /** Any number of the choices, by their `value`s. */
    multiselect: <const TValue extends string>(
        message: string,
        options: MultiselectOptions<TValue>
    ) => Promise<TValue[]>;
};

export type QuestionKind = (typeof QUESTION_KIND)[keyof typeof QUESTION_KIND];

/** One question as the edge receives it, before it is mapped onto the library. */
export type Question =
    | { kind: typeof QUESTION_KIND.CONFIRM; message: string; options: ConfirmOptions }
    | { kind: typeof QUESTION_KIND.TEXT; message: string; options: TextOptions }
    | { kind: typeof QUESTION_KIND.SELECT; message: string; options: SelectOptions<string> }
    | {
          kind: typeof QUESTION_KIND.MULTISELECT;
          message: string;
          options: MultiselectOptions<string>;
      };

/** The terminal a question is asked on: stdin to read keys from, stdout to draw on. */
export type PromptStreams = {
    stdin: NonNullable<AbstractPromptOptions['stdin']>;
    stdout: NonNullable<AbstractPromptOptions['stdout']>;
};

/** Asks one question of the library with these streams and signal; resolves with the raw answer. */
export type AskFn = (
    question: Question,
    streams: PromptStreams,
    signal: AbortSignal
) => Promise<unknown>;

export type PromptOutcomeKind = (typeof PROMPT_OUTCOME)[keyof typeof PROMPT_OUTCOME];

/** What came of a question: the answer, or the user gave up (Ctrl+C). */
export type PromptOutcome =
    | { kind: typeof PROMPT_OUTCOME.ANSWERED; answer: unknown }
    | { kind: typeof PROMPT_OUTCOME.CANCELLED };

/** Asks a question on the terminal, and reports Ctrl+C as a cancellation. */
export type AskQuestionFn = (question: Question, streams?: PromptStreams) => Promise<PromptOutcome>;

export type IsAbortFn = (error: unknown) => boolean;
export type IsBooleanFn = (value: unknown) => value is boolean;
export type IsTextFn = (value: unknown) => value is string;
/** A range comparator split into its operator (`>=`, `^`, or none) and what follows it. */
export type SplitOperator = { op: string; rest: string };

export type IsNonEmptyTextFn = (value: unknown) => value is string;
export type IsTextListFn = (value: unknown) => value is string[];

/** The `ctx` a command receives. */
export type CommandContext = {
    json: boolean;
    interactive: boolean;
    style: Style;
    /** Human-readable output on stdout. Suppressed with --json. */
    log: LogFn;
    /** Progress and warnings on stderr; they never mix with --json output. */
    warn: LogFn;
    /** Asks the user, or throws a CommandError with a hint when nobody can answer. */
    prompt: Prompter;
    /** Every discovered command. */
    commands: CommandEntry[];
    /** Runs another command by id or alias and returns its result. Inherits --json, --yes and --dry-run. */
    invoke: InvokeFn;
    /** `--dry-run` was passed (only ever true for a command with `dryRun: true`). */
    dryRun: boolean;
    /** Under `--dry-run`: describes one thing the command would do. A no-op otherwise. */
    plan: PlanFn;
    /** Suggests what to run after this succeeds: what follows the bin, which Artemis adds. */
    next: NextFn;
    /** `--quiet` was passed. */
    quiet: boolean;
    /** Runs a child process whose output follows `--quiet`, `--log` and `--json`. Never through a shell. */
    exec: ExecFn;
};

export type PlanFn = (step: string) => void;
/** What an agent would type after the bin (`'dotcms wait --instance x --json'`). */
export type NextFn = (...lines: string[]) => void;

/** Where output goes, and what the command was told about how it runs. */
export type ContextParts = {
    io: IO;
    global: GlobalFlags;
    interactive: boolean;
    style: Style;
    registry: Registry;
    invoke: InvokeFn;
    /** Adds a step of `ctx.plan` to this command's plan and to every caller's above it. */
    addStep: AddStepFn;
    /** The name help shows (`art`): put in front of every line `ctx.next` is given. */
    bin: string;
    /** Where `ctx.next` collects its lines; the caller reads them after the command succeeds. */
    next: string[];
    exec: ExecFn;
    /** The `--log` file: `ctx.log` and `ctx.warn` lines are copied into it, whatever hides them. */
    logFile: LogSink | undefined;
};

export type CreateContextFn = (parts: ContextParts) => CommandContext;

export type RunInput<TArgs extends ArgDefinitions, TFlags extends FlagDefinitions> = {
    args: InferArgs<TArgs>;
    flags: InferFlags<TFlags>;
    ctx: CommandContext;
};

/** The value itself, or one with its arrays read-only: what a returned constant may be. */
type ReadonlyValue<T> = T extends object ? { readonly [K in keyof T]: ReadonlyValue<T[K]> } : T;

/**
 * What `run` may return: what `result` describes or a promise of it, and anything without one.
 * `defineCommand` constrains the return type of `run` with it, which keeps a returned literal as
 * it is written.
 */
export type RunResult<TResult extends JsonSchema | undefined> = [TResult] extends [JsonSchema]
    ? JsonSchema extends TResult
        ? unknown
        : ReadonlyValue<InferResult<TResult>> | Promise<ReadonlyValue<InferResult<TResult>>>
    : unknown;

export type RunFn<
    TArgs extends ArgDefinitions,
    TFlags extends FlagDefinitions,
    TReturn = unknown
> = (input: RunInput<TArgs, TFlags>) => TReturn;

/**
 * `destructive` as a function of the call: it gets the parsed `args` and `flags` of `run` (typed from the
 * definition) and says whether this call changes or deletes data.
 */
export type DestructiveFn<TArgs extends ArgDefinitions, TFlags extends FlagDefinitions> = (
    input: Pick<RunInput<TArgs, TFlags>, 'args' | 'flags'>
) => boolean;

// Trade-off, accepted: the index signature keeps extra fields passing through untouched (the dotCMS
// `step` convention) but means a typo in a field name is not a type error. Known fields stay typed.
export type CommandDefinition<
    TArgs extends ArgDefinitions = ArgDefinitions,
    TFlags extends FlagDefinitions = FlagDefinitions,
    TResult extends JsonSchema | undefined = JsonSchema | undefined,
    TReturn extends RunResult<TResult> = RunResult<TResult>
> = {
    description: string;
    run: RunFn<TArgs, TFlags, TReturn>;
    /** A JSON Schema of what `run` returns: typed and shown in the command's own help, never checked. */
    result?: TResult;
    args?: TArgs;
    flags?: TFlags;
    aliases?: readonly string[];
    examples?: readonly string[];
    /**
     * Changes or deletes data the user cannot get back. It asks in a terminal and needs `--yes` otherwise.
     * A function decides per call, from the parsed `args` and `flags`. Default false.
     */
    destructive?: boolean | DestructiveFn<TArgs, TFlags>;
    /** Honors `ctx.dryRun`: under `--dry-run` it reports what it would do and does none of it. Default false. */
    dryRun?: boolean;
    [extra: string]: unknown;
};

/** What `defineCommand` returns: the definition with its defaults filled in. */
export type Command<
    TArgs extends ArgDefinitions = ArgDefinitions,
    TFlags extends FlagDefinitions = FlagDefinitions,
    TResult extends JsonSchema | undefined = JsonSchema | undefined,
    TReturn extends RunResult<TResult> = RunResult<TResult>
> = CommandDefinition<TArgs, TFlags, TResult, TReturn> & {
    args: TArgs;
    flags: TFlags;
    aliases: readonly string[];
    examples: readonly string[];
    destructive: boolean | DestructiveFn<TArgs, TFlags>;
    dryRun: boolean;
};

/** What `defineTopic` takes. */
export type TopicDefinition = {
    description?: string;
    /** Other words for the topic, typed as the first word of a call. */
    aliases?: readonly string[];
    /** The command of the folder that a call naming only the topic runs: its file name without `.js`. */
    default?: string;
};

/** What `defineTopic` returns. */
export type Topic = {
    readonly description: string;
    readonly aliases: readonly string[];
    readonly default?: string;
};

export type DefineCommandFn = <
    const TArgs extends ArgDefinitions = [],
    const TFlags extends FlagDefinitions = NoFlags,
    const TResult extends JsonSchema | undefined = undefined,
    const TReturn extends RunResult<TResult> = RunResult<TResult>
>(
    definition: CommandDefinition<TArgs, TFlags, TResult, TReturn>
) => Command<TArgs, TFlags, TResult>;

/** Whether a value carries a `Symbol.for` tag (a definition's, or an error's), which survives two copies of the package. */
export type IsTaggedFn = (value: unknown, tag: symbol) => boolean;
export type IsCommandErrorFn = (value: unknown) => value is CommandErrorShape;
export type IsUsageErrorFn = (value: unknown) => value is UsageErrorShape;

export type DefineTopicFn = (definition?: TopicDefinition) => Topic;
export type IsCommandFn = (value: unknown) => value is Command;
export type IsTopicFn = (value: unknown) => value is Topic;

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

export type ExitCode = (typeof EXIT_CODE)[keyof typeof EXIT_CODE];

/** What a failure looks like to the reporter, whichever copy of Artemis threw it. */
export type CommandErrorShape = Error & {
    hint: string | undefined;
    exitCode: ExitCode;
};
export type UsageErrorShape = CommandErrorShape & {
    usage: string | undefined;
    /** Set by `parse()` for a resolved project command: the usage hint is built for it. Absent on an older copy of Artemis. */
    fromCommand?: boolean | undefined;
};

export type CommandErrorOptions = {
    hint?: string | undefined;
    exitCode?: ExitCode;
    cause?: unknown;
};
/** What a failed `ctx.exec` adds to a CommandError: the last lines of the child, and whether a person must be shown them. */
export type ExecErrorOptions = CommandErrorOptions & {
    tail: readonly string[];
    /** True when the child's output was hidden (`--quiet`, `capture`) and the run is not `--json`. */
    showTail: boolean;
    /** The lines of its output that matched `errorPattern`; left out when none did. */
    errorLines?: readonly string[] | undefined;
};
export type ExecErrorShape = CommandErrorShape & {
    tail: readonly string[];
    showTail: boolean;
    errorLines?: readonly string[] | undefined;
};
export type IsExecErrorFn = (value: unknown) => value is ExecErrorShape;

export type UsageErrorOptions = {
    hint?: string | undefined;
    usage?: string | undefined;
    /** The error comes from parsing the argv of a resolved project command. */
    fromCommand?: boolean;
};

/** The words of a text for search and suggestions: lowercase, without short and stop words. */
export type WordsOfFn = (text: string) => string[];

/** What `--search` took from the words after `help`: whether it was typed, its value, and the topic words left. */
export type SearchRead = { present: boolean; query: string | undefined; words: string[] };
export type ReadSearchFn = (tokens: readonly string[]) => SearchRead;

/** Words of the commands by word and by long-enough prefix, each pointing at the commands that have it. */
export type WordIndex = { whole: Map<string, Set<number>>; prefixed: Map<string, Set<number>> };

export type SearchCommandsFn = (input: {
    commands: readonly ManifestCommand[];
    topics: readonly TopicEntry[];
    query: string;
    topicId?: string | undefined;
}) => ManifestCommand[];

/** What a brief listing shows: which topics and which commands, and how to go one step further. */
export type ShownListing = {
    topics: TopicEntry[];
    commands: ManifestCommand[];
    more: string;
    /** What `more` points at, as the text listing says it: one command in full, or a topic to open. */
    moreLabel: string;
};

/** The result of `help --search`: the query as typed, the best commands as brief entries, how to read one in full. */
export type SearchResult = { query: string; matches: BriefCommand[]; more: string };

export type SearchResultFn = (
    everything: Manifest,
    query: string,
    topicId?: string
) => SearchResult;

// ---------------------------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------------------------

export type GlobalFlags = {
    help: boolean;
    json: boolean;
    yes: boolean;
    dryRun: boolean;
    quiet: boolean;
    /** The `--log` file, as typed. */
    log: string | undefined;
};

export type ParsedCommandLine = {
    args: Record<string, string | undefined>;
    flags: Record<string, unknown>;
    global: GlobalFlags;
    /** What the parser read, word by word: which words are options, and which words are their values. */
    tokens: readonly ArgToken[];
};

/** One token of `parseArgs`, as far as the audit needs it: `index` is the word it came from (a group such as `-fy` shares one). */
export type ArgToken = {
    kind: string;
    index: number;
    name?: string | undefined;
    /** Whether the value was typed in the same word (`--log=x`, `-nyes`); false when it is the next word. */
    inlineValue?: boolean | undefined;
};

export type ParseTarget = Pick<Command, 'args' | 'flags'>;
export type ParseFn = (
    definition: ParseTarget,
    argv: readonly string[],
    usage: string
) => ParsedCommandLine;

export type ParseOptions = NonNullable<ParseArgsConfig['options']>;
export type ParseOptionDescriptor = ParseOptions[string];
export type ParsedValues = Record<string, string | boolean | (string | boolean)[] | undefined>;

export type ChoiceSubject = (typeof CHOICE_SUBJECT)[keyof typeof CHOICE_SUBJECT];

/** A value to check against the `choices` of the arg or flag it was given for. */
export type ChoiceCheck = {
    kind: ChoiceSubject;
    name: string;
    value: unknown;
    choices: readonly string[] | undefined;
    usage: string;
};

// ---------------------------------------------------------------------------------------------
// Discovery and resolution
// ---------------------------------------------------------------------------------------------

export type CommandEntry = { id: string; file: string; definition: Command };
export type TopicEntry = {
    id: string;
    description: string;
    /** The aliases the topic got: absent when it has none. */
    aliases?: string[];
    /** The full id of the command a typed call of the topic runs: absent when it has none. */
    default?: string;
};

/** What a topic file asks for, before discovery has checked it against the commands. */
export type TopicClaim = { aliases: readonly string[]; default: string | undefined };

export type Registry = {
    commands: Map<string, CommandEntry>;
    topics: Map<string, TopicEntry>;
    /** Alias -> command id. */
    aliases: Map<string, string>;
    /** Topic alias -> topic id. */
    topicAliases: Map<string, string>;
    warnings: string[];
};

export type DiscoverFn = (commandsDir: string) => Promise<Registry>;

/** What discovery needs to know about a folder entry. */
export type DirectoryEntry = { name: string; isDirectory: boolean };

/** Where discovery is: the registry being filled and the folder it started from. */
export type WalkContext = {
    registry: Registry;
    root: string;
    /** Topic id -> what its topic file asks for. */
    topicClaims: Map<string, TopicClaim>;
};

export type ListDirectoryFn = (dir: string) => DirectoryEntry[];
export type PathExistsFn = (path: string) => boolean;
export type IsFileFn = (path: string) => boolean;
export type IsFolderFn = (path: string) => boolean;

export type FolderProblem = (typeof FOLDER_PROBLEM)[keyof typeof FOLDER_PROBLEM];
/** Why a child cannot run in a folder, or undefined when it can: it is a folder this user can enter. */
export type FolderProblemFn = (folder: string) => FolderProblem | undefined;
export type MakeDirectoryFn = (dir: string) => void;
export type ReadTextIfExistsFn = (file: string) => string | undefined;
/** What reading a file that may be going away needs from the machine: the read and a pause. Injected so a test fakes them. */
export type BusyReadEdges = {
    read: ReadTextIfExistsFn;
    sleep: SleepSyncFn;
};
/** As `ReadTextIfExistsFn`, trying again while the file is busy. */
export type ReadTextWhenFreeFn = (
    file: string,
    edges?: Partial<BusyReadEdges>
) => string | undefined;
/** Creates the file only if it does not exist yet; false means someone else has it. */
export type CreateExclusiveFn = (file: string, text: string) => boolean;
/** When a file was last written, in ms since the epoch, or undefined when it is not there. */
export type ModifiedAtFn = (file: string) => number | undefined;
export type RealPathFn = (path: string) => string;

/** Whether two paths (already real paths) are one folder: case does not count on Windows, and everywhere else it does. */
export type SamePathFn = (a: string, b: string, platform: NodeJS.Platform) => boolean;

/** The platform this process runs on (`process.platform`). */
export type PlatformFn = () => NodeJS.Platform;
export type WorkingDirectoryFn = () => string;
export type ProcessIdFn = () => number;
export type ErrorCodeFn = (error: unknown) => string | undefined;
export type GitRootFn = (cwd: string) => string | null;
export type WriteTextFn = (file: string, text: string) => void;
/** Adds text to the end of a file that exists. */
export type AppendTextFn = (file: string, text: string) => void;
export type RemoveFileFn = (file: string) => void;
/** Replaces a file with this text so that nobody ever reads it half written. */
export type WriteAtomicFn = (file: string, text: string) => void;

/** What renaming a file into place needs from the machine: the rename, a pause, and the platform. Injected so a test fakes them. */
export type RenameEdges = {
    rename: (from: string, to: string) => void;
    sleep: SleepSyncFn;
    platform: NodeJS.Platform;
};

/** Renames `from` over `to`; on Windows it tries again when another process has `to` open. */
export type RenameWithRetryFn = (from: string, to: string, edges?: RenameEdges) => void;

/** Waits, blocking the thread: `writeAtomic` is synchronous. */
export type SleepSyncFn = (ms: number) => void;

/** Ends a process and every process it started (Windows has no process groups), without blocking. A process that never started has no pid, and nothing to end. */
export type KillTreeFn = (pid: number | undefined) => Promise<void>;
/** The `*.json` files of a folder, by name: never a temporary file or a lock. A missing folder has none. */
export type ListJsonFilesFn = (dir: string) => string[];
export type HomeDirectoryFn = () => string;
export type ImportDefaultFn = (file: string) => Promise<unknown>;
export type IsThenableFn = (value: unknown) => value is PromiseLike<unknown>;
export type MessageOfFn = (error: unknown) => string;

/** A topic named on a command line, and what was typed after it. */
export type TopicCall = { topic: TopicEntry; rest: string[] };

export type ResolutionKind = (typeof RESOLUTION_KIND)[keyof typeof RESOLUTION_KIND];

export type Resolution =
    | { kind: typeof RESOLUTION_KIND.COMMAND; entry: CommandEntry; rest: string[] }
    | { kind: typeof RESOLUTION_KIND.TOPIC; topic: TopicEntry; rest: string[] }
    | { kind: typeof RESOLUTION_KIND.UNKNOWN; name: string };

export type ResolveFn = (registry: Registry, argv: readonly string[]) => Resolution;

/** What a typed call runs: `typo` is a word after a topic with a default that is close to `suggestion`. */
export type CallResolution =
    Resolution | { kind: typeof RESOLUTION_KIND.TYPO; name: string; suggestion: string };

export type ResolveCallFn = (registry: Registry, line: LeadingFlags) => CallResolution;

/** The flags typed before the command name, and everything from the command name on. */
export type LeadingFlags = { leading: string[]; rest: string[] };
export type SplitLeadingFlagsFn = (argv: readonly string[]) => LeadingFlags;
export type IsGlobalFlagTokenFn = (token: string) => boolean;
export type BeforeTerminatorFn = (argv: readonly string[]) => string[];
export type JsonRequestedFn = (argv: readonly string[]) => boolean;
/** The exit code a failed run ends with. */
export type ExitCodeOfFn = (error: unknown) => ExitCode;
/** The exit code of a failure: the one a tagged error carries when it is a failure code, else 1. */
export type FailureCodeOfFn = (value: unknown) => ExitCode;
/** `extraNames` are words the registry does not know but a caller may mean (the binary's built-ins). */
export type SuggestFn = (
    registry: Registry,
    name: string,
    extraNames?: readonly string[]
) => string | undefined;
/** An unknown command, as its hint needs it. */
export type UnknownCall = {
    bin: string;
    registry: Registry;
    builtins: readonly Builtin[];
    /** The command that was not found, with the topic it was typed in. */
    name: string;
    /** The words from the one that was not found up to the first flag. */
    typed: readonly string[];
};

/** The name nearest in spelling to what was typed, and its edit distance. */
export type ClosestName = { name: string; distance: number };

export type ClosestNameFn = (
    registry: Registry,
    name: string,
    extraNames?: readonly string[]
) => ClosestName | undefined;
export type ClearTypoFn = SuggestFn;
export type TypedWordsFn = (
    registry: Registry,
    argv: readonly string[],
    unknownName: string
) => string[];
export type FindCommandFn = (registry: Registry, id: string) => CommandEntry | undefined;
export type ExpandTopicAliasFn = (registry: Registry, tokens: readonly string[]) => string[];

// ---------------------------------------------------------------------------------------------
// Help and the manifest
// ---------------------------------------------------------------------------------------------

export type CreateStyleFn = (enabled: boolean) => Style;

/** A name and its explanation, one line of a help table. */
export type TableRow = readonly [name: string, text: string | undefined];

/** What a help listing shows: topics and the commands under them. */
export type HelpChildren = { topics: TopicEntry[]; commands: CommandEntry[] };
/** The usage of a project command: its id, args and flags, with no bin and no global flags. */
export type UsageFn = (entry: CommandEntry) => string;
export type RootHelpFn = (
    bin: string,
    registry: Registry,
    style: Style,
    builtins?: readonly Builtin[]
) => string;
export type TopicHelpFn = (
    bin: string,
    registry: Registry,
    topic: TopicEntry,
    style: Style
) => string;
/** The manifest entry of one command in full. */
export type CommandManifestFn = (entry: CommandEntry) => ManifestCommand;
export type CommandHelpFn = (bin: string, entry: CommandEntry, style: Style) => string;
export type BuiltinHelpFn = (bin: string, builtin: Builtin, style: Style) => string;
/** One word of a binary, as help prints it: a command file's entry and a built-in both fit. */
export type HelpSubject = {
    description: string;
    usage: string;
    args: readonly ArgDefinition[];
    flags: FlagDefinitions;
    aliases: readonly string[];
    examples: readonly string[];
    destructive?: boolean | DestructiveFn<ArgDefinitions, FlagDefinitions>;
    dryRun?: boolean;
};

/** An argument in the manifest. A key that holds its default (`required` false, no `default`, no `choices`) is left out. */
export type ManifestArg = {
    name: string;
    description: string;
    required?: true;
    default?: string;
    choices?: readonly string[];
};

/** A flag in the manifest. A key that holds its default (no `short`, `default` or `choices`, not `multiple`) is left out. */
export type ManifestFlag = {
    name: string;
    type: FlagDefinition['type'];
    short?: string;
    multiple?: true;
    description: string;
    default?: boolean | string | readonly string[];
    choices?: readonly string[];
};

/** A command in the manifest. A key that holds its default (no aliases, no examples, not destructive, no dry run) is left out. */
export type ManifestCommand = {
    id: string;
    description: string;
    usage: string;
    aliases?: readonly string[];
    args: ManifestArg[];
    flags: ManifestFlag[];
    examples?: readonly string[];
    destructive?: true;
    dryRun?: true;
    /** Only in the entry of one command in full. */
    result?: JsonSchema;
};

/** Everything help shows, as data: what an agent reads to know which commands exist. */
export type Manifest = {
    bin: string;
    topics: TopicEntry[];
    commands: ManifestCommand[];
    globalFlags: ManifestFlag[];
    /** The words the shipped binary handles itself (`init`, `state`). Absent on a published tool's CLI. */
    builtins?: ManifestCommand[];
};

/** A word of the shipped binary that is not a command file: what help needs to list and describe it. */
export type Builtin = {
    id: string;
    description: string;
    /** Its fixed usage line, with no bin: a built-in is not a command file, so it writes its own. */
    usage: string;
    args: readonly ArgDefinition[];
    flags: FlagDefinitions;
    examples: readonly string[];
};

/** What a call to a command says about how it will be confirmed. */
export type DestructiveCall = {
    bin: string;
    id: string;
    destructive: boolean;
    supportsDryRun: boolean;
    dryRun: boolean;
    yes: boolean;
    /** Whether anyone can answer: a terminal, and neither `--yes` nor `--json`. */
    interactive: boolean;
};

/** What `destructive` is worth: a function counts as destructive, because the reader cannot run it. */
export type CanDestroyFn = (
    value: boolean | DestructiveFn<ArgDefinitions, FlagDefinitions> | undefined
) => boolean;

/** The answer of a `destructive` function for one call, as a boolean, or the bug that it is not one. */
export type ResolveDestructiveFn = (
    entry: CommandEntry,
    parsed: Pick<ParsedCommandLine, 'args' | 'flags'>
) => boolean;

export type DestructivePlan = (typeof DESTRUCTIVE_PLAN)[keyof typeof DESTRUCTIVE_PLAN];
export type PlanDestructiveFn = (call: DestructiveCall) => DestructivePlan;
export type ConfirmDestructiveFn = (call: DestructiveCall) => Promise<void>;

// ---------------------------------------------------------------------------------------------
// ctx.exec
// ---------------------------------------------------------------------------------------------

export type ExecOptions = {
    cwd?: string;
    /** Default: the process environment. */
    env?: NodeJS.ProcessEnv;
    /** Return the output instead of showing it (`git rev-parse`, `docker ps`). Default false. */
    capture?: boolean;
    /** The call changes nothing, so it runs even under `--dry-run`, captured. Implies `capture`. Default false. */
    readOnly?: boolean;
    /** A non-zero exit throws. Default true. A timeout throws regardless. */
    reject?: boolean;
    /** Kills the child (SIGTERM, then SIGKILL after the grace period) and throws. Default: none. */
    timeoutMs?: number;
    /** A failed child keeps the lines of its output that match, next to its `tail`. It makes the call piped. No `g` or `y` flag. */
    errorPattern?: RegExp;
};

/** The options of a child meant to outlive the command: nothing else (no `capture`, `timeoutMs`...) goes with `detached`. */
export type ExecDetachedOptions = {
    cwd?: string;
    /** Default: the process environment. */
    env?: NodeJS.ProcessEnv;
    /** The child outlives the command: it is never killed when `run` ends and never awaited. */
    detached: true;
    /** Where its stdout and stderr are appended, relative to its folder. Required, never empty. */
    logFile: string;
};

/** `pid` is the child's; `null` and `skipped` under `--dry-run`, where nothing started. */
export type ExecDetachedResult = { pid: number | null; skipped: boolean };

export type ExecResult = {
    /** 0 when skipped under `--dry-run`. */
    code: number;
    /** Stdout and stderr interleaved; '' when the output went to the terminal (inherit mode) or the call was skipped. */
    output: string;
    /** True under `--dry-run` for a call without `readOnly`: nothing ran. */
    skipped: boolean;
    /** With `errorPattern` and `reject: false`: the lines that matched, when the child failed and any did. */
    errorLines?: string[];
};

/** Opens the `--log` file, truncated. `cwd` is what a relative path is relative to. */
export type OpenLogFileFn = (file: string, cwd: string) => LogSink;

// ---------------------------------------------------------------------------------------------
// Version ranges (the doctor and the every-run warning)
// ---------------------------------------------------------------------------------------------

/** major, minor, patch. */
export type Version = readonly [major: number, minor: number, patch: number];

/** Whether a version is inside a range, or the range is a form the checker does not understand. */
export type RangeVerdict = (typeof RANGE_VERDICT)[keyof typeof RANGE_VERDICT];

export type RangeOperator = (typeof RANGE_OPERATOR)[keyof typeof RANGE_OPERATOR];

/** One bound a version has to meet: `>= 1.2.3`, `< 2.0.0`, `= 1.2.3`. */
export type Bound = {
    op: Exclude<RangeOperator, typeof RANGE_OPERATOR.CARET | typeof RANGE_OPERATOR.TILDE>;
    version: Version;
};

/** What a range body (`1`, `1.2`, `1.2.3`, `1.x`) says: the numbers given, in order. A `*` first part gives none. */
export type RangeBody = { numbers: number[] };

/** What the words after `doctor` ask for. */
export type DoctorWordsRead = { json: boolean; help: boolean; quiet: boolean; fix: boolean };

export type ParseVersionFn = (text: string) => Version | undefined;
export type CheckRangeFn = (version: string, range: string) => RangeVerdict;

// ---------------------------------------------------------------------------------------------
// `art doctor` and the every-run version warning
// ---------------------------------------------------------------------------------------------

export type DoctorCheckId = (typeof DOCTOR_CHECK)[keyof typeof DOCTOR_CHECK];

export type DoctorStatus = (typeof DOCTOR_STATUS)[keyof typeof DOCTOR_STATUS];

export type DoctorCheck = {
    id: DoctorCheckId;
    status: DoctorStatus;
    message: string;
    /** What to run or change; present on `warn` and `fail`. */
    fix?: string;
};

/** The copy of Artemis that is running: its version, and the folder of its package. `version` is undefined when its package.json could not be read. */
export type RunningPackage = { version: string | undefined; root: string };

/** A copy of Artemis inside a project's node_modules. */
export type LocalCopy = { version: string; root: string };

/** What the install checks need, read by edges: pure code decides from it. */
export type InstallFacts = {
    running: RunningPackage;
    /** The project's range for Artemis in `dependencies` or `devDependencies`; undefined when it has none. */
    range: string | undefined;
    /** The project's own copy, found the way Node resolves a package; undefined when there is none. */
    local: LocalCopy | undefined;
};

export type InstallCheckFn = (facts: InstallFacts) => DoctorCheck;

export type HiddenBy = (typeof HIDDEN_BY)[keyof typeof HIDDEN_BY];

/** A built-in word that something of the project hides: a command file, a topic folder or an alias (of the command or topic `target`). */
export type HiddenWord = {
    word: string;
    by: HiddenBy;
    target?: string;
};

/** What the doctor found out about the project, read by edges: the checks decide from it. */
export type DoctorFacts = {
    running: RunningPackage;
    local: LocalCopy | undefined;
    /** Undefined when no project was found from the current folder. */
    project: Project | undefined;
    /** The commands folder: whether it is there, what discovery warned about, or why the settings could not be read. */
    commands:
        | {
              dir: string;
              exists: boolean;
              warnings: readonly string[];
              problem?: string;
              /** Every alias with the id of its command, to see which one is called like a built-in word. */
              aliases?: readonly (readonly [alias: string, id: string])[];
              topicAliases?: readonly (readonly [alias: string, id: string])[];
              /** Every command that loads, and whether it is destructive: what the health checks need. */
              loaded?: readonly { id: string; destructive: boolean }[];
          }
        | undefined;
    /** The built-in words a project command, topic or alias hides, and what hides each. */
    hiddenWords: readonly HiddenWord[];
    /** The command listing of AGENTS.md and CLAUDE.md, when there is a project. */
    listing: ListingFacts | undefined;
    /** The audit trail, when there is a project: what it holds, or why it cannot be read. */
    history: DoctorHistory | undefined;
    /** The clock, in milliseconds, for "not run for 60 days". */
    now: number;
    /** The state folder: whether it is there, the documents that cannot be read, or why it cannot be listed. */
    state:
        | {
              dir: string;
              exists: boolean;
              unreadable: readonly { name: string; error: string }[];
              problem?: string;
          }
        | undefined;
};

/** What discovery found, and the command listing those commands give; `block` is undefined when they could not be read. */
export type ReadCommands = { commands: DoctorFacts['commands']; block: string | undefined };

/** The audit trail as the doctor reads it: absent, unreadable (`problem`), or the lines it holds in file order. */
export type DoctorHistory = {
    present: boolean;
    entries: readonly AuditLine[];
    problem?: string;
};

/** What the health checks decide from: the trail, the commands that exist (none known when they do not load), and the time. */
export type HealthFacts = {
    history: DoctorHistory;
    loaded: readonly { id: string; destructive: boolean }[] | undefined;
    now: number;
};

export type HealthChecksFn = (facts: HealthFacts) => DoctorCheck[];

export type RunDoctorFn = (facts: DoctorFacts) => DoctorCheck[];

/** What `art doctor --json` says when something failed: the error, the first fix as the hint, and every check. */
export type DoctorFailure = { error: string; hint: string | undefined; checks: DoctorCheck[] };
export type DoctorFailureFn = (checks: readonly DoctorCheck[]) => DoctorFailure | undefined;

/** `art doctor [--fix] [--quiet] [--json]`. Returns the exit code. */
export type DoctorCommandFn = (
    words: string[],
    options: CliOptions,
    cwd: string
) => Promise<number>;

/** What the skill says about the project besides its commands: the package's name and description. */
export type SkillPackage = { name: string | undefined; description: string | undefined };

/** The `SKILL.md` a manifest and a package give: short, fixed and never stale. */
/** `commandsDir` is the commands folder relative to the project, written with forward slashes. */
export type BuildSkillFn = (manifest: Manifest, pkg: SkillPackage, commandsDir: string) => string;

/** What the words after `skill` ask for. */
export type SkillWords = {
    /** `--write <path>`: where to put the file; none prints it. */
    write: string | undefined;
    yes: boolean;
    json: boolean;
    help: boolean;
    quiet: boolean;
};

export type ParseSkillWordsFn = (words: readonly string[]) => SkillWords;

/** `art skill [--write <path>] [--yes] [--quiet] [--json]`. Returns the exit code. */
export type SkillCommandFn = (words: string[], options: CliOptions, cwd: string) => Promise<number>;

/** Reads the AGENTS.md that ships beside the running copy; undefined when it is not there. */
/** The lines of a markdown section, from its exact heading to the next `## ` heading (headings inside code fences do not count); undefined when the heading is missing. */
export type MarkdownSectionFn = (markdown: string, heading: string) => string | undefined;

export type ReadAgentsFn = () => { file: string; markdown: string } | undefined;

export type ReadRunningPackageFn = () => RunningPackage;
export type FindLocalCopyFn = (projectRoot: string) => LocalCopy | undefined;

/** What the wanted range of a manifest is, if it names Artemis. */
export type RangeOfFn = (manifest: Record<string, unknown>) => string | undefined;

/** What `createExec` needs to know about the run it belongs to. */
export type ExecRun = {
    io: IO;
    global: GlobalFlags;
    log: LogSink | undefined;
    /** The children this command started that have not ended yet: killed when its `run` ends. */
    children: Set<ChildHandle>;
    /** Where a skipped call adds itself under `--dry-run`. */
    addStep: AddStepFn;
    /** The folder the run was given: where a child starts, and what a relative `cwd` is relative to. */
    cwd?: string | undefined;
};

/** The `--log` file: an open file everything is copied into. */
export type LogSink = {
    /** The absolute path, as the envelope reports it. */
    path: string;
    write: (text: string) => void;
    close: () => void;
    /** Why the file could not be written (a full disk), once it failed: later text is dropped, the run goes on. */
    failure: () => string | undefined;
};

/**
 * `ctx.exec`. With `{ detached: true, logFile }` it starts a child that outlives the command and
 * resolves to its pid; with anything else it runs a child and waits for it.
 */
export type ExecFn = {
    (
        command: string,
        args: readonly string[] | undefined,
        options: ExecDetachedOptions
    ): Promise<ExecDetachedResult>;
    (command: string, args?: readonly string[], options?: ExecOptions): Promise<ExecResult>;
};

/** What the edge needs to start a child that outlives the command, with its output appended to a file. */
export type SpawnDetachedRequest = {
    command: string;
    args: readonly string[];
    cwd: string | undefined;
    env: NodeJS.ProcessEnv | undefined;
    /** Where its stdout and stderr go (appended), relative to `cwd`; its folders are created. */
    logFile: string;
};

/** How starting a detached child went: its pid, or why it did not start. */
export type DetachedOutcome = Pick<SpawnOutcome, 'notFound' | 'cwdProblem' | 'startError'> & {
    pid: number | undefined;
};

export type IsDetachedOptionsFn = (
    options: ExecOptions | ExecDetachedOptions
) => options is ExecDetachedOptions;
export type AssertExecOptionsFn = (options: ExecOptions | ExecDetachedOptions) => void;
export type DetachedPlannedLineFn = (
    command: string,
    args: readonly string[],
    logFile: string
) => string;

export type SpawnDetachedFn = (request: SpawnDetachedRequest) => Promise<DetachedOutcome>;

/** Which stream a piece of child output came from. */
export type ChildStream = (typeof CHILD_STREAM)[keyof typeof CHILD_STREAM];

/** What the spawn edge needs to start one child. Never a shell: `args` is an array. */
export type SpawnRequest = {
    command: string;
    args: readonly string[];
    cwd: string | undefined;
    env: NodeJS.ProcessEnv | undefined;
    /** Pipe stdout and stderr (stdin ignored), or inherit all three from the terminal. */
    pipe: boolean;
    timeoutMs: number | undefined;
    /** How long a child gets after SIGTERM before SIGKILL. Default: `EXEC_KILL_GRACE_MS`. */
    killGraceMs?: number;
    /** How a tree of processes is ended on Windows. Default: `killTree` (taskkill). A test passes its own to see whether it is called. */
    killTree?: KillTreeFn;
    /** Called with each chunk of output as it arrives (piped only). */
    onData: (chunk: string, stream: ChildStream) => void;
};

/** How a child ended. */
export type SpawnOutcome = {
    code: number;
    timedOut: boolean;
    /** The executable could not be started (ENOENT). */
    notFound: boolean;
    /** Why the folder to run in cannot be used: it is missing (Node reports that with the same ENOENT as a missing program), it is not a folder, or this user cannot enter it. */
    cwdProblem: FolderProblem | undefined;
    /** The caller ended it (`stop`, when the run ended), as opposed to the timeout: not a failure. */
    stopped: boolean;
    /** Why it could not start, when the cause is neither a missing program nor a folder problem (permission to run the program, say). */
    startError: string | undefined;
    /** The signal that ended it (an OOM kill, a crash), when it had no exit code. */
    signal: string | undefined;
};

/** What a child's end is built from: the exit code, and why it did not run or how it was ended when that applies. */
export type SpawnFinish = Pick<SpawnOutcome, 'code' | 'notFound' | 'cwdProblem'> & {
    startError?: string | undefined;
    signal?: string | undefined;
};

export type ChildHandle = {
    done: Promise<SpawnOutcome>;
    /** SIGTERM, then SIGKILL after the grace period; resolves when the child is gone. */
    stop: () => Promise<void>;
};

export type SpawnChildFn = (request: SpawnRequest) => ChildHandle;

export type ExecEcho = (typeof EXEC_ECHO)[keyof typeof EXEC_ECHO];

/** How `ctx.exec` runs a child, decided from the flags of the run and the options of the call. */
export type ExecMode = {
    pipe: boolean;
    /** Where piped output is shown: nowhere, or split like the child's own streams. */
    echo: ExecEcho;
    /** Whether the last lines are kept for `tail`. */
    keep: boolean;
};

export type ExecModeInput = {
    capture: boolean;
    quiet: boolean;
    json: boolean;
    log: boolean;
    /** The call has an `errorPattern`, so its output has to be read. */
    errorPattern: boolean;
};
export type PickExecModeFn = (input: ExecModeInput) => ExecMode;

/** Splits a child's output into cleaned lines, per stream, each bounded by `maxChars`. */
export type LineReader = {
    push: (stream: ChildStream, chunk: string) => void;
    /** Closes the lines still being written. */
    flush: () => void;
};

export type CreateLineReaderFn = (maxChars: number, onLine: (line: string) => void) => LineReader;

/** The first lines of a child's output that match a pattern, each cut. */
export type ErrorLineCollector = {
    add: (line: string) => void;
    lines: () => string[];
};

export type OutputKeeperOptions = {
    tailLines: number;
    /** Each line of the tail is cut at this many characters. */
    tailChars: number;
    /** Without it nothing is matched, and the reader is as small as the tail's lines. */
    errorPattern: RegExp | undefined;
    /** How many matching lines are kept. */
    errorLines: number;
};

/** What a child printed that is worth keeping: its last lines, and the lines that match `errorPattern`. */
export type OutputKeeper = {
    push: (stream: ChildStream, chunk: string) => void;
    /** Closes the lines still being written and returns the last ones. */
    tail: () => string[];
    /** Closes the lines still being written and returns the first matches. */
    errorLines: () => string[];
};

export type CreateOutputKeeperFn = (options: OutputKeeperOptions) => OutputKeeper;
export type CreateErrorLinesFn = (
    pattern: RegExp,
    maxLines: number,
    maxChars: number
) => ErrorLineCollector;

/** One line of the brief manifest: what an agent needs before it calls. `destructive` and `dryRun` only when true. */
export type BriefCommand = {
    id: string;
    description: string;
    usage: string;
    destructive?: true;
    dryRun?: true;
};

/** A topic of the brief listing: `commands` is how many commands sit under it, nested topics included. */
export type BriefTopic = { id: string; description?: string; commands: number };

/** `help --json --brief`: ids and one-line descriptions, and how to get one command in full. */
export type BriefManifest = {
    bin: string;
    topics: BriefTopic[];
    commands: BriefCommand[];
    /** The ids of the words of the shipped binary, as in the full manifest. Absent on a published tool's CLI. */
    builtins?: string[];
    /** The global flags, stated once. */
    globalFlags: string;
    more: string;
    /** How to search the commands by intent. */
    search: string;
};

/** The brief manifest with the label its text listing gives its `more` line. */
export type BriefListing = { brief: BriefManifest; moreLabel: string };
export type BriefListingFn = (everything: Manifest, topicId?: string) => BriefListing;

export type DescribeBuiltinsFn = (builtins: readonly Builtin[]) => ManifestCommand[];

export type ManifestFn = (
    bin: string,
    registry: Registry,
    builtins?: readonly Builtin[]
) => Manifest;

/** The manifest narrowed to one topic: the topic and its sub-topics, and every command under it. Same shape. */
export type TopicManifestFn = (everything: Manifest, topicId: string) => Manifest;

// ---------------------------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------------------------

/** Where output goes. A node `Writable`, such as `process.stdout`, fits. */
export type OutputSink = { write: (chunk: string) => unknown; isTTY?: boolean };

export type IO = { stdout: OutputSink; stderr: OutputSink };

export type RunOptions = {
    /** Name shown in help and usage lines. Required: a library does not know what it is called. */
    bin: string;
    /** Folder to discover commands in. */
    commandsDir: string;
    stdout?: OutputSink | undefined;
    stderr?: OutputSink | undefined;
    /** Whether prompts may be shown. Default: stdin and stdout are terminals. */
    interactive?: boolean | undefined;
    /** Default: stdout is a terminal and NO_COLOR is unset. */
    color?: boolean | undefined;
    env?: NodeJS.ProcessEnv | undefined;
    /** Words the binary handles itself, listed by help. The shipped `art` passes `init` and `state`; a tool passes none. */
    builtins?: readonly Builtin[] | undefined;
    /** The folder a relative `--log` path is resolved against. Default: the current folder of the process. */
    cwd?: string | undefined;
    /** The absolute path of the audit trail. Without it `run()` records nothing; the shipped `art` passes it. */
    auditFile?: string | undefined;
    /** Called after help describing commands was printed with exit 0. The shipped `art` passes it. */
    onHelp?: OnHelp | undefined;
    /** The audit trail's edges, for a test: the append and the clock. */
    audit?: Partial<AuditEdges> | undefined;
};

export type RunCliFn = (argv: string[], options: RunOptions) => Promise<number>;

/** What the process offers when the caller did not say: its streams, environment and terminals. */
export type SystemProcess = {
    stdout: OutputSink;
    stderr: OutputSink;
    env: NodeJS.ProcessEnv;
    /** The command line, without the node and script words. */
    args: string[];
    stdinIsTTY: boolean;
    stdoutIsTTY: boolean;
};

export type CurrentProcessFn = () => SystemProcess;

/** The options that describe the host a run happens in; `run()` and `cli()` both take them. */
export type HostOptions = Pick<
    RunOptions,
    'stdout' | 'stderr' | 'interactive' | 'color' | 'env' | 'audit'
>;

/** What a run resolved from the host options and the process, before any command is looked at. */
export type Environment = { io: IO; style: Style; canPrompt: boolean; env: NodeJS.ProcessEnv };

export type World = Environment & { bin: string; cwd?: string | undefined };

export type ResolveWorldFn = (options: HostOptions) => Environment;

/** The id of the command a run is about, filled in as the command line is understood. */
export type RunState = {
    commandId: string | undefined;
    /** What the audit trail needs, filled in as the command line is understood. */
    audit: AuditDraft;
};

/**
 * What a run knows about itself for its audit line. `recordable` is set once a project command is
 * resolved and its words are about to be parsed; `--help` takes it back. `tokens` are the words
 * after the command id, global flags still in them. `ran` is set when the command's `run` starts.
 */
export type AuditDraft = {
    recordable: boolean;
    tokens: string[];
    ran: boolean;
    /** The words as typed without the global options, once the words parsed; a usage error has none. */
    argv?: string[];
    /** What the parser read, once the words parsed: it knows `-fy` is `--yes`. A usage error has none, and the tokens stand in. */
    global?: Pick<GlobalFlags, 'dryRun' | 'yes'>;
    /** Made when the command starts; on the line only when it turns out to be a caller. */
    id?: string | undefined;
    /** Set when one of its `ctx.invoke` calls reached the invoked command. */
    isCaller?: true;
    /** The `id` of the command that invoked this one. */
    parent?: string | undefined;
};

/**
 * Who ran a command, and in which session. `byGuessed` when the name was not declared. A declared
 * session can be there with no `by`.
 */
export type Actor = { by?: string; byGuessed?: true; session?: string };

/** A rule whose variable gives away an agent or a CI: the name is the rule's. */
export type AgentMarkerRule = {
    variable: string;
    actor: string;
    /** The variable that holds the session, read when this rule names the actor. */
    session?: string;
} & (
    | { is: string }
    /** Present, and not a value that says off. */
    | { set: true }
    /** Present, and none of these values. */
    | { isNot: readonly string[] }
);

/** A rule whose value is the name. `declared` is kept as typed; `knownOnly` takes only known agents. */
export type NamingRule = {
    variable: string;
    nameFromValue: true;
    declared?: true;
    knownOnly?: true;
};

export type ActorRule = AgentMarkerRule | NamingRule;

/** The actor a rule found, and the variable that may hold its session. */
export type ActorMatch = { actor: Actor; sessionVariable: string | undefined };

/** The name a value of `AI_AGENT` or `AGENT` gives, if it gives one. */
export type AgentNameOfFn = (value: string) => string | undefined;

export type ActorNameFn = (value: string) => string;
export type ActorOfFn = (env: NodeJS.ProcessEnv) => Actor | undefined;

/** One line of the audit trail. `plan` only on a dry run, `error` only on a failure. */
export type AuditLine = {
    time: string;
    command: string;
    by?: string;
    byGuessed?: true;
    /** The session of whoever ran it, when known. */
    session?: string;
    argv: string[];
    ran: boolean;
    dryRun: boolean;
    yes: boolean;
    exitCode: number;
    ms: number;
    plan?: string[];
    error?: string;
    /** Only on a caller: a run that invoked another command. */
    id?: string;
    /** Only on an invoked command: the `id` of its caller. */
    parent?: string;
};

/** What `buildAuditLine` is made from. */
export type AuditFacts = {
    commandId: string;
    actor?: Actor | undefined;
    draft: AuditDraft;
    startedAt: number;
    endedAt: number;
    exitCode: number;
    plan: readonly string[];
    error: string | undefined;
};

/** Appends one line to the audit file, rotating it first when it is full. Throws when it cannot write. */
export type AppendAuditFn = (file: string, line: string) => void;

/** How a run ended, for its audit line: when it started, its exit code, what failed it and its plan. */
export type AuditOutcome = {
    startedAt: number;
    code: number;
    error: unknown;
    plan: readonly string[];
};

/** What a manifest entry is made of: a command's definition or a built-in, with its id and usage. */
export type DescribedWord = {
    id: string;
    description: string;
    usage: string;
    aliases: readonly string[];
    args: readonly ArgDefinition[];
    flags: FlagDefinitions;
    examples: readonly string[];
    destructive?: boolean | DestructiveFn<ArgDefinitions, FlagDefinitions> | undefined;
    dryRun?: boolean | undefined;
};

/** The words of a parsed command line without its global options. */
export type AuditArgvFn = (raw: readonly string[], tokens: readonly ArgToken[]) => string[];

export type StripGlobalFlagsFn = (tokens: readonly string[]) => string[];
export type BuildAuditLineFn = (facts: AuditFacts) => AuditLine;

/** The lines of an audit file that could be read, in file order, and how many could not. */
export type AuditRead = { entries: AuditLine[]; skipped: number };
export type ParseAuditTextFn = (text: string) => AuditRead;

export type NewRunIdFn = () => string;

/** Where the audit line goes, the clock and the ids. Edges, injected so a test fakes them. */
export type AuditEdges = {
    append: (file: string, line: string) => void;
    now: () => number;
    newRunId: NewRunIdFn;
};

/** What one audit line is recorded from; the recorder adds the actor and the end of the clock. */
export type RecordFacts = Omit<AuditFacts, 'actor' | 'endedAt' | 'error'> & {
    /** What failed the command, if anything did. */
    error: unknown;
};

/** The one writer of a run's audit lines. */
export type Recorder = Pick<AuditEdges, 'now' | 'newRunId'> & {
    record: (facts: RecordFacts) => void;
};

export type RecorderParts = {
    file: string;
    edges: AuditEdges;
    actor: Actor | undefined;
    quiet: boolean;
    io: IO;
    style: Style;
};

export type CreateRecorderFn = (parts: RecorderParts) => Recorder;

/** Adds one step to the plan of a dry run. */
export type AddStepFn = (step: string) => void;

/** What one command execution fills in as it goes: its line's draft and where its plan steps go. */
export type Execution = { draft: AuditDraft; addStep: AddStepFn };

/** What one run collects across the commands it invokes: the dry-run plan. */
export type RunScope = {
    plan: string[];
    /** The `--log` file, once opened: every line a command and its children print is copied here. */
    log?: LogSink | undefined;
};

/** What running a command gives back: its result, and the lines it suggested to run next. */
export type Executed = { result: unknown; next: string[] };

/** Everything the steps of one run share. */
export type Session = World & {
    registry: Registry;
    wantsJson: boolean;
    state: RunState;
    builtins: readonly Builtin[] | undefined;
    scope: RunScope;
    /** Without an audit file there is none. */
    recorder: Recorder | undefined;
    onHelp: OnHelp | undefined;
};

/** What help prints as text, and what it prints under --json. */
export type HelpOutput = { text: string; data: unknown };

/** An error as the user sees it. */
export type ErrorReport = {
    message: string;
    hint: string | undefined;
    usage: string | undefined;
    /** True when `hint` was built from the usage, so the separate Usage line would repeat it. */
    usageHint: boolean;
    /** Only for a plain error, which means a bug. */
    stack: string | undefined;
    /** The last lines of a failed child, when `ctx.exec` made this error. */
    tail: readonly string[] | undefined;
    /** The lines of a failed child that matched its `errorPattern`. */
    errorLines: readonly string[] | undefined;
    showTail: boolean;
    exitCode: ExitCode;
};

export type ReportContext = {
    io: IO;
    style: Style;
    json: boolean;
    commandId: string | undefined;
    /** The name usage lines show. Only `run()` sets it: a usage line is printed with the bin in front when it is. */
    bin?: string | undefined;
    /** The absolute path of the `--log` file, when one was opened. */
    log?: string | undefined;
    /** The real path of the commands folder, to say where a bug happened under `--json`. */
    commandsDir?: string | undefined;
};

/** A line of a stack that names a file. */
export type StackFrame = { file: string; line: string; column: string };
export type CommandFrameFn = (stack: string, commandsDir: string) => string | undefined;

export type ReportErrorFn = (error: unknown, context: ReportContext) => number;

// ---------------------------------------------------------------------------------------------
// The shipped binary: which project it runs, and with what settings
// ---------------------------------------------------------------------------------------------

/** What a project may put under the "artemis" key of its package.json. Both fields are optional. */
export type ArtemisConfig = {
    /** Relative to the folder of that package.json. Default "commands". */
    commandsDir?: string;
    /** The name help and usage lines show. */
    bin?: string;
    /** Where the store kit keeps its documents, relative to the folder of that package.json. Default "state". Read by `art state` and `defineStore({ project })`. */
    stateDir?: string;
    /** `false` turns the audit trail off. Default true. */
    audit?: boolean;
};

/** The folder holding the nearest qualifying package.json, and what that file says. */
export type Project = { root: string; manifest: Record<string, unknown> };

/** How a run got started: the shipped binary (`art`, `artemis`) or a project's own bin file. */
export type CliRoute = (typeof CLI_ROUTE)[keyof typeof CLI_ROUTE];

/** The settings a run uses, after defaults. `commandsDir` is absolute. */
export type CliSettings = { bin: string; commandsDir: string };

/** What a folder's package.json says: an object, or the error of a file that cannot be read or parsed. */
export type ManifestRead =
    { manifest: Record<string, unknown>; text: string } | { error: CommandError };

/**
 * Reads the package.json of a folder; undefined when the folder has none. An edge. It never throws
 * for a bad file: it returns the error, and the search decides what to do with it.
 */
export type ReadManifestFn = (dir: string) => ManifestRead | undefined;

/**
 * Which package.json is the project, from positive signals only (nothing is inferred about what a
 * file is not). Shipped route: the nearest one with an "artemis" key (declared, usually by `init`) or
 * a commands folder next to it. Own route (`cli({ root })`): the nearest one with the identity of a
 * package (a name, a `bin` or an "artemis" key), and never past the folder of an installed package,
 * so a published tool cannot climb into the project that installed it. Markers and templates carry
 * none of these signals. A package.json that cannot be read or parsed is an error, never skipped.
 * Pure: the disk is only looked at through `readManifest` and `isFolder`.
 */
export type FindProjectFn = (
    start: string,
    readManifest: ReadManifestFn,
    isFolder: IsFolderFn,
    route: CliRoute
) => Project | undefined;

/** The folder the store kit keeps its documents in (absolute). Throws a CommandError when the "artemis" key has a bad shape. */
export type ResolveStateDirFn = (project: Project) => string;

/**
 * Where the audit trail goes (absolute), or undefined when it is off. The shipped route records unless
 * the project says `"audit": false`; a project's own bin file (a published tool) only with `"audit": true`.
 */
export type ResolveAuditFileFn = (project: Project, route: CliRoute) => string | undefined;

/** The project of a folder, or a CommandError that says what to create (`noProjectError` of the route). */
export type ProjectOrThrowFn = (cwd: string, route: CliRoute) => Project;

/** What to say when no project is found from a folder upwards. */
export type NoProjectErrorFn = (start: string, route: CliRoute) => CommandError;

/** Throws a CommandError with a hint when the "artemis" key has a bad shape. */
export type ResolveSettingsFn = (project: Project, route: CliRoute) => CliSettings;

/**
 * The name help and usage lines show. Both routes use the checked `"artemis".bin` first. The shipped
 * binary then shows `art`, never the name of an unrelated CLI the project publishes. A project's own
 * bin file (`cli({ root })`) shows the single key of its `bin` object, or the package name without
 * its scope when `bin` is a string (npm names the command that way), and falls back to `art`.
 */
export type ResolveBinNameFn = (
    config: ArtemisConfig,
    manifest: Record<string, unknown>,
    route: CliRoute
) => string;

export type IsRecordFn = (value: unknown) => value is Record<string, unknown>;

/** What `cli()` takes: the host options of `run()`, plus where to look for the project. */
export type CliOptions = HostOptions & {
    /** The command line, without the node and script words. Default: the arguments of this process. */
    argv?: string[] | undefined;
    /** Shipped route: where to start looking. Default: the current folder. */
    cwd?: string | undefined;
    /** Own route: where the bin file is (`import.meta.url`). The search starts from its folder. */
    root?: string | URL | undefined;
};

export type CliFn = (options?: CliOptions) => Promise<number>;

/** The folder a `root` points at: itself when it is a folder, else the folder of the file. */
export type FolderOfRootFn = (root: string | URL) => string;

/** The module resolution hook that falls back to the running copy of the package. */
export type ResolveHookFn = ResolveHook;

// ---------------------------------------------------------------------------------------------
// `init`: making a folder a project
// ---------------------------------------------------------------------------------------------

/** What `init` needs to know about a folder; an edge reads it from the disk. */
export type InitInput = {
    dir: string;
    /** The text of the package.json, or undefined when there is none. */
    manifestText: string | undefined;
    manifest: Record<string, unknown> | undefined;
    /** Where the commands go: the configured folder, or `commands`. Absolute. */
    commandsDir: string;
    commandsDirExists: boolean;
    commandsDirIsEmpty: boolean;
    /** Whether a command or topic named `init` is already there, which the `init` word would hide. */
    shadowsCommand: boolean;
    /** What the agent pointer and the gitignore line need; without it `init` writes neither. */
    pointer?: PointerInput;
};

/** A text file of the folder: where it is, the file it really is (links followed), and what it holds. */
export type TextFile = { path: string; real: string; text: string };

/** What the pointer and the gitignore line are decided from. */
export type PointerInput = {
    dir: string;
    /** The name the pointer tells an agent to run: the `bin` setting, default `art`. */
    bin: string;
    agents: TextFile | undefined;
    claude: TextFile | undefined;
    gitignore: TextFile | undefined;
    /** The `.gitignore` line for the audit files; undefined when the state folder is outside the project. */
    gitignoreLine: string | undefined;
};

export type PointerText = (bin: string) => string;

export type AppendedTextFn = (existing: string, addition: string) => string;
export type PlanPointerFn = (input: PointerInput) => InitStep[];
export type GitignoreLineFn = (dir: string, stateDir: string) => string | undefined;

export type InitStepKind = (typeof INIT_STEP)[keyof typeof INIT_STEP];
export type FileMode = (typeof FILE_MODE)[keyof typeof FILE_MODE];

/** One thing `init` does. It never overwrites a file that exists. */
export type InitStep =
    | { kind: typeof INIT_STEP.FOLDER; path: string }
    /** `create` fails if the file appears in the meantime; `update` is the one deliberate rewrite, of package.json. */
    /** `append` adds `text` to the end of a file that exists, and changes nothing else in it. */
    | { kind: typeof INIT_STEP.FILE; mode: FileMode; path: string; text: string };

export type InitPlan = {
    steps: InitStep[];
    /** What was already there and is left alone. */
    kept: string[];
    warnings: string[];
};

/** Pure: decides what to create, from what the folder already has. */
export type PlanInitFn = (input: InitInput) => InitPlan;

/** `created` are the files made new (or the package.json that gained its key), `changed` the files text was appended to. */
export type InitResult = {
    root: string;
    created: string[];
    changed: string[];
    kept: string[];
    warnings: string[];
};

/** Reads the folder, plans, and does it. Throws a CommandError for a package.json it cannot use. */
export type InitProjectFn = (dir: string) => InitResult;

export type DetectIndentFn = (text: string) => string;
/** The text of a JSON object with one more property at the end, and nothing else changed. */
export type AddKeyFn = (text: string, key: string, valueText: string) => string;
export type IsInstalledPackageRootFn = (dir: string) => boolean;
export type PackageNameForFn = (dir: string) => string;

/** What `<word> --help` prints for a built-in word: its usage text, or under --json its manifest entry. */
export type WordHelpFn = (word: {
    id: string;
    text: string;
    json: boolean;
    /** A tool's own bin: the text's leading `Usage: ` becomes `Usage: <bin> `. The shipped words pass none. */
    bin?: string | undefined;
}) => string;

/** `art init [folder] [--json]`. Returns the exit code. */
export type InitCommandFn = (words: string[], options: CliOptions, cwd: string) => number;

// ---------------------------------------------------------------------------------------------
// The command listing in AGENTS.md
// ---------------------------------------------------------------------------------------------

export type ListingAction = (typeof LISTING_ACTION)[keyof typeof LISTING_ACTION];
export type PlaceMode = (typeof PLACE_MODE)[keyof typeof PLACE_MODE];

/** The block of a file: none, complete (from `start` to `end` of the text) or without an end marker. */
export type ListingFound =
    | { kind: typeof LISTING_KIND.NONE }
    | { kind: typeof LISTING_KIND.COMPLETE; start: number; end: number; text: string }
    | { kind: typeof LISTING_KIND.BROKEN };

export type PlacedListing = { text: string; action: ListingAction };

export type VisibleManifestFn = (everything: Manifest) => Manifest;
export type FindListingFn = (text: string) => ListingFound;
export type CommandListingFn = (listing: BriefListing) => string;
export type ListingBlockFn = (everything: Manifest) => string;
export type PlaceListingFn = (text: string, block: string, mode: PlaceMode) => PlacedListing;

/** A file with a block, or one that cannot be read, as `doctor` found it. */
export type ListingFileFact =
    | { path: string; text: string }
    | { path: string; noEnd: true }
    | { path: string; problem: string };

/** What the `listing` check of `doctor` decides from; `expected` is undefined when the commands could not be read. */
export type ListingFacts = { files: readonly ListingFileFact[]; expected: string | undefined };

/** What `doctor` says of one file with a problem, and how to fix it. */
export type ListingProblem = { message: string; fix: string };

export type StaleListingsFn = (files: readonly ListingFileFact[], block: string) => string[];

/** What `run()` calls after it printed help describing commands: the shipped `art` checks the list. */
export type OnHelp = (registry: Registry) => void;

export type StaleWarningInput = {
    project: Pick<Project, 'root'>;
    bin: string;
    host: HostOptions;
};
export type StaleWarningFn = (input: StaleWarningInput) => OnHelp;

export type ListingCheckFn = (facts: ListingFacts) => Omit<DoctorCheck, 'id'>;

/** The files the listing lives in; a missing one is undefined. `dir` is where a missing AGENTS.md goes. */
export type FixInput = {
    dir: string;
    agents: TextFile | undefined;
    claude: TextFile | undefined;
};

/** What happens to one file; `text` is there for a file to write. */
export type FixStep = { path: string; action: ListingAction; text?: string };

export type AgentFilePathsFn = (root: string) => [agents: string, claude: string];
export type ReadAgentFileFn = (file: string) => TextFile | undefined;

/** A file the listing may live in, as read from disk: its content, or why it could not be read. */
export type AgentFileRead = { path: string; real: string } & (
    { text: string } | { problem: string }
);

export type ReadAgentFilesFn = (root: string) => AgentFileRead[];
export type ListingFileOfFn = (read: AgentFileRead) => ListingFileFact | undefined;

/** What `art new` did to the listing: the files it wrote, and what to warn about. */
export type ListingRefresh = FixedListing & { warnings: string[] };
export type RefreshListingFn = (
    root: string,
    settings: Pick<CliSettings, 'bin' | 'commandsDir'>
) => Promise<ListingRefresh>;

/** `APPEND` for `doctor --fix`, `PLACE` for `art new`, which creates no file and appends nothing. */
export type FixMode = typeof PLACE_MODE.APPEND | typeof PLACE_MODE.PLACE;

export type FileAccess = (typeof FILE_ACCESS)[keyof typeof FILE_ACCESS];

/** A file of the listing that could not be read or written, and why. */
export type ListingFailure = { access: FileAccess; path: string; reason: string };

/** The files whose block was placed (`written`) or changed (`updated`): the `fixed` key of `doctor --fix`. */
export type FixedListing = { written: string[]; updated: string[] };

export type ListingWrite = FixedListing & { failures: ListingFailure[] };

export type WrittenLinesFn = (files: FixedListing) => string[];

export type WriteListingInput = {
    root: string;
    reads: readonly AgentFileRead[];
    block: string;
    mode: FixMode;
};
export type WriteListingFn = (input: WriteListingInput) => ListingWrite;

/** A file to write; a new one is never written over another. */
export type ProblemWritingInput = { file: string; text: string; isNew: boolean };
export type ProblemWritingFn = (input: ProblemWritingInput) => string | undefined;

/** One file of the listing, and what to do to its block. */
export type ListingStepInput = { file: TextFile; block: string; mode: PlaceMode };
export type ListingStepFn = (input: ListingStepInput) => FixStep;

export type ListingFailureFn = (
    failures: readonly ListingFailure[],
    checks: readonly DoctorCheck[]
) => DoctorFailure | undefined;

/** What `doctor` found, and what `--fix` did before it looked. */
export type DoctorGathered = { facts: DoctorFacts; outcome: ListingWrite };
export type GatherFactsInput = { cwd: string; clock: () => number; fix: boolean };
export type GatherFactsFn = (input: GatherFactsInput) => Promise<DoctorGathered>;

export type PlanFixFn = (input: FixInput, block: string, mode: FixMode) => FixStep[];

// ---------------------------------------------------------------------------------------------
// `art state`
// ---------------------------------------------------------------------------------------------

/** What the words after `state` ask for. */
export type StateWords = {
    /** The document to show or reset; none lists them all. */
    name: string | undefined;
    reset: boolean;
    yes: boolean;
    json: boolean;
    help: boolean;
    /** `--quiet`: hides the warnings of the word. */
    quiet: boolean;
};

export type ParseStateWordsFn = (words: readonly string[]) => StateWords;

/** What a state call needs to decide: its words, whether anyone can answer, and which documents exist. */
export type StateInput = {
    words: StateWords;
    interactive: boolean;
    existing: readonly string[];
};

export type StatePlanKind = (typeof STATE_PLAN)[keyof typeof STATE_PLAN];

/** What to do. `ask` says a reset needs the person to confirm first. */
export type StatePlan =
    | { kind: typeof STATE_PLAN.LIST }
    | { kind: typeof STATE_PLAN.SHOW; name: string }
    | { kind: typeof STATE_PLAN.UNKNOWN; name: string }
    | { kind: typeof STATE_PLAN.RESET; name: string; ask: boolean }
    | { kind: typeof STATE_PLAN.CANNOT_ASK; name: string };

export type PlanStateFn = (input: StateInput) => StatePlan;

/** What `art state` is given besides the words: how its lock waits, so a test never sleeps. */
export type StateEdges = { lock: LockOptions };

/** Refuses a flag typed before `state` that is not a global one (a UsageError). */
/** What a built-in word prints when it succeeds: the envelope under `--json`, the text otherwise. */
export type PrintResultFn = (
    io: IO,
    print: {
        json: boolean;
        command: string | null;
        text: string;
        result: unknown;
        /** The envelope keys after `result`, already in their fixed order. */
        extras?: Record<string, unknown>;
    }
) => void;

/** The failure envelope as one line of JSON: `ok`, `command`, `error`, then `hint`, `log`, `tail`, `errorLines`, `checks`, `fixed` and `at` when there are any. */
export type FailureEnvelopeFn = (
    command: string | null,
    error: string,
    keys?: {
        hint?: string | undefined;
        log?: string | undefined;
        tail?: readonly string[] | undefined;
        errorLines?: readonly string[] | undefined;
        checks?: readonly DoctorCheck[] | undefined;
        fixed?: FixedListing | undefined;
        at?: string | undefined;
    }
) => string;

/** The success envelope as one line of JSON: `ok`, `command`, `result`, then `extras` in the order given. */
export type SuccessEnvelopeFn = (
    command: string | null,
    result: unknown,
    extras?: Record<string, unknown>
) => string;

export type AssertLeadingFlagsFn = (leading: readonly string[], word: string) => void;

/** A word the shipped binary runs itself: it gets the command line without the word, and the folder it runs in. */
export type ShippedWord = {
    word: string;
    run: (words: string[], host: HostOptions, cwd: string) => number | Promise<number>;
};

/** `art state [<doc>] [--reset] [--yes] [--json]`. Returns the exit code. */
export type StateCommandFn = (
    words: string[],
    host: CliOptions,
    cwd: string,
    edges?: StateEdges
) => Promise<number>;

/** What every step of a state call shares: where output goes, which folder, and how it was asked. */
export type StateRun = {
    io: IO;
    /** The state folder, absolute. */
    dir: string;
    cwd: string;
    json: boolean;
    interactive: boolean;
    /** The names of the documents in the folder. */
    existing: readonly string[];
    lock: LockOptions;
};

export type ShadowsWordFn = (commandsDir: string, word: string) => boolean;
/** What in the commands folder hides a word of the binary: a command file, a topic folder, or nothing. */
export type ShadowKindFn = (
    commandsDir: string,
    word: string
) => typeof HIDDEN_BY.FILE | typeof HIDDEN_BY.FOLDER | undefined;
export type IsFlagTokenFn = (token: string) => boolean;
export type FlagWithoutCommandFn = (
    flag: string,
    bin: string | undefined,
    subject?: string
) => UsageError;

// ---------------------------------------------------------------------------------------------
// `art history`
// ---------------------------------------------------------------------------------------------

/** What the words after `history` ask for. */
export type HistoryWords = {
    /** The words of the command id to filter by, joined by spaces; none shows every command. */
    command: string[];
    limit: number;
    /** `--by`: only the runs of this actor. */
    by?: string;
    /** `--session`: only the runs of this session. */
    session?: string;
    /** `--all`: the invoked runs under their callers too. */
    all?: true;
    json: boolean;
    help: boolean;
    quiet: boolean;
};

export type ParseHistoryWordsFn = (words: readonly string[]) => HistoryWords;

/** Which runs to show. */
export type HistorySelection = {
    /** One command id: every one of its runs, invoked or not, flat. */
    commandId: string | undefined;
    by?: string | undefined;
    session?: string | undefined;
    /** How many top-level runs; with a command id, how many runs. */
    limit: number;
    all?: boolean | undefined;
};

/** One run to show: how deep it sits under its caller, and how many commands it invoked. */
export type HistoryRow = { entry: AuditLine; depth: number; invoked: number };

export type HistoryRowsFn = (
    entries: readonly AuditLine[],
    selection: HistorySelection
) => HistoryRow[];

/** The lines newest first by `time`; lines of the same time in reverse file order. */
export type NewestFirstFn = (entries: readonly AuditLine[]) => AuditLine[];

export type HistoryRowLineFn = (row: HistoryRow) => string;

export type HistoryLineFn = (entry: AuditLine) => string;

/** What `history` needs to know about where it runs: the project and its settings, found once by the launcher. */
export type HistoryContext = { project: Project; settings: CliSettings };

export type HistoryCommandFn = (
    parsed: HistoryWords,
    host: CliOptions,
    context: HistoryContext
) => Promise<number>;

/** What `readHistory` takes besides the file: which runs, how many at most, and `all` for the invoked ones. */
export type ReadHistoryOptions = {
    command?: string | undefined;
    by?: string | undefined;
    session?: string | undefined;
    limit?: number | undefined;
    all?: boolean | undefined;
};

/** The runs `readHistory` found, newest first, and how many lines of the file were not runs. */
export type HistoryRead = { entries: AuditLine[]; skipped: number };

/** The recorded runs of an audit file, newest first. A missing file has none. */
export type ReadHistoryFn = (auditFile: string, options?: ReadHistoryOptions) => HistoryRead;

/** What `art history` reads: the rows its text prints, and the entries `--json` returns. */
export type ReadHistoryRowsFn = (
    auditFile: string,
    options?: ReadHistoryOptions
) => HistoryRead & { rows: HistoryRow[] };

// ---------------------------------------------------------------------------------------------
// `art new`
// ---------------------------------------------------------------------------------------------

/** The words after `new`, as typed: nothing is checked yet but the shape of the flags. */
export type NewWords = {
    words: string[];
    description: string | undefined;
    args: string[];
    flags: string[];
    destructive: boolean;
    supportsDryRun: boolean;
    json: boolean;
    quiet: boolean;
    help: boolean;
};

/** What `new` writes a command from, once every word, name and the description are valid. */
export type NewSpec = {
    words: string[];
    description: string;
    args: string[];
    flags: string[];
    destructive: boolean;
    supportsDryRun: boolean;
};

export type ParseNewWordsFn = (words: readonly string[]) => NewWords;

/** Checks what was typed after `new`; a UsageError (exit 2) says what is wrong. */
export type CheckNewFn = (read: NewWords) => NewSpec;

/** The source of a new command file: the stub of the spec, as Prettier leaves it. */
export type RenderCommandFn = (spec: NewSpec) => string;

/** Where the file of a command id goes: `<commandsDir>/<word 1>/.../<word n>.js`. */
export type CommandFileFn = (commandsDir: string, words: readonly string[]) => string;

/** `art new <command words>... --description <text> ...`: writes the file, returns the exit code. */
export type NewCommandFn = (words: string[], host: HostOptions, cwd: string) => Promise<number>;

// ---------------------------------------------------------------------------------------------
// Windows: `.cmd` and `.bat` files
// ---------------------------------------------------------------------------------------------

/** What `ctx.exec` spawns: the program, its arguments, and whether Node must leave the arguments as they are. */
export type Launch = {
    command: string;
    args: readonly string[];
    /** `windowsVerbatimArguments`: the arguments are already a `cmd.exe` command line, escaped. */
    verbatim: boolean;
};

/** Where a command is looked for on Windows: the folder of the call, and its environment. */
export type CommandLookup = { cwd: string | undefined; env: NodeJS.ProcessEnv };

export type LaunchRequest = Pick<SpawnRequest, 'command' | 'args' | 'cwd' | 'env'>;

/** The value of an environment variable, whatever the case of its name (Windows does not care). */
export type EnvValueFn = (env: NodeJS.ProcessEnv, name: string) => string | undefined;

/** Every file a bare command could be on Windows: each folder of the call and of PATH, with each extension of PATHEXT. */
export type WindowsCandidatesFn = (command: string, lookup: CommandLookup) => string[];

/** `cmd.exe`'s arguments for running a batch file with these arguments, every one escaped so nothing in it is interpreted. */
export type CmdArgumentsFn = (file: string, args: readonly string[]) => string[];

/** How to start a command on this platform: as given, or through `cmd.exe` when it is a batch file on Windows. */
export type LaunchOfFn = (request: LaunchRequest, platform?: NodeJS.Platform) => Launch;

/** `--x=value` taken apart: the name, and the value when there was an equals sign. */
export type InlineFlag = { name: string; inline: string | undefined };

/** An earlier word of a new command's id that is already a command file: the words up to it, and its file. */
export type EarlierCommand = { prefix: string; file: string };
