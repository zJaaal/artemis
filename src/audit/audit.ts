import {
    AGENT_DETAIL_MARK,
    AGENT_FALSY,
    AGENT_MARKER_RULES,
    AGENT_NAME_ALIASES,
    AGENT_NAME_PATTERN,
    AGENT_SESSION_VARIABLES,
    AGENT_UNNAMED,
    AGENT_VERSION_MARK,
    AUDIT_ACTOR_MAX_LENGTH,
    AUDIT_ACTOR_RULES,
    AUDIT_SESSION_VARIABLE,
    DRY_RUN_FLAG_TOKEN,
    GLOBAL_FLAG_TOKENS,
    LOG_FLAG,
    LOG_FLAG_PREFIX,
    NEWLINE,
    OPTION_TOKEN,
    RESERVED_FLAGS,
    TERMINATOR,
    YES_FLAG_TOKENS
} from '../constants.js';
import type {
    ActorMatch,
    ActorNameFn,
    ActorOfFn,
    ActorRule,
    AgentMarkerRule,
    AgentNameOfFn,
    NamingRule,
    AuditLine,
    AuditArgvFn,
    ArgToken,
    BuildAuditLineFn,
    ParseAuditTextFn,
    StripGlobalFlagsFn
} from '../models.js';
import { isRecord } from '../utils/is-record.js';
import { beforeTerminator } from '../utils/terminator.js';

// Pure: who runs, the audit line of a run, and the lines of an audit file read back.

/** An actor's name as the trail keeps it: trimmed and cut, so `--by` matches what was written. */
export const actorName: ActorNameFn = (value) => value.trim().slice(0, AUDIT_ACTOR_MAX_LENGTH);

// Sets and maps, not objects: a name comes from the environment and may be `constructor`
const FALSY_VALUES: ReadonlySet<string> = new Set(AGENT_FALSY);
const UNNAMED_VALUES: ReadonlySet<string> = new Set(AGENT_UNNAMED);
const ALIASES: ReadonlyMap<string, string> = new Map(Object.entries(AGENT_NAME_ALIASES));

const SESSION_VARIABLES: ReadonlyMap<string, string> = new Map(
    Object.entries(AGENT_SESSION_VARIABLES)
);

const KNOWN_AGENTS: ReadonlySet<string> = new Set(AGENT_MARKER_RULES.map((rule) => rule.actor));

/** Whether a value, trimmed and lowercased, cannot name an agent. */
const namesNothing = (text: string): boolean =>
    FALSY_VALUES.has(text) || UNNAMED_VALUES.has(text) || !AGENT_NAME_PATTERN.test(text);

/** The part of a value that names the agent: `devin@1` is `devin`, `claude-code_2_agent` is `claude-code`. */
function namingPart(text: string): string {
    const version = text.lastIndexOf(AGENT_VERSION_MARK);

    const [name = ''] = text
        .slice(0, version === -1 ? undefined : version)
        .split(AGENT_DETAIL_MARK);

    return name;
}

/** The agent a value of `AI_AGENT` or `AGENT` names, or undefined when it names none. */
export const agentNameOf: AgentNameOfFn = (value) => {
    const text = value.trim().toLowerCase();

    if (namesNothing(text)) {
        return undefined;
    }

    const name = ALIASES.get(text) ?? namingPart(text);

    return name === '' ? undefined : name;
};

/** Whether a set variable holds what a marker rule looks for. */
function isMarked(rule: AgentMarkerRule, value: string): boolean {
    if ('is' in rule) {
        return value === rule.is;
    }

    if ('set' in rule) {
        return !FALSY_VALUES.has(value.trim().toLowerCase());
    }

    return !rule.isNot.includes(value);
}

/** The actor a naming rule reads from its value: the declared name as typed, else an agent's name. */
function namedBy(rule: NamingRule, value: string): ActorMatch | undefined {
    if (rule.declared) {
        const by = actorName(value);

        return by === '' ? undefined : { actor: { by }, sessionVariable: undefined };
    }

    const name = agentNameOf(value);

    if (name === undefined || (rule.knownOnly && !KNOWN_AGENTS.has(name))) {
        return undefined;
    }

    return {
        actor: { by: name, byGuessed: true },
        sessionVariable: SESSION_VARIABLES.get(name)
    };
}

/** What one rule finds in its variable; an empty one is not set. */
function matchOf(rule: ActorRule, value: string | undefined): ActorMatch | undefined {
    if (value === undefined || value === '') {
        return undefined;
    }

    if ('nameFromValue' in rule) {
        return namedBy(rule, value);
    }

    return isMarked(rule, value)
        ? { actor: { by: rule.actor, byGuessed: true }, sessionVariable: rule.session }
        : undefined;
}

/** The first rule that gives a name. */
function firstMatch(env: NodeJS.ProcessEnv): ActorMatch | undefined {
    for (const rule of AUDIT_ACTOR_RULES) {
        const match = matchOf(rule, env[rule.variable]);

        if (match !== undefined) {
            return match;
        }
    }

    return undefined;
}

/**
 * Who runs, from the environment, and in which session: the declared one, kept even when nobody is
 * found, else the variable of the agent that was found. Only the variables of the tables are read.
 */
export const actorOf: ActorOfFn = (env) => {
    const match = firstMatch(env);
    const declared = actorName(env[AUDIT_SESSION_VARIABLE] ?? '');
    const own = actorName(env[match?.sessionVariable ?? ''] ?? '');
    const session = declared || own;

    return session === '' ? match?.actor : { ...match?.actor, session };
};

/** Whether a flag token is a global flag that stands alone (not `--log`, which takes a value). */
const isStandalone = (token: string): boolean =>
    token !== LOG_FLAG && GLOBAL_FLAG_TOKENS.includes(token);

/**
 * The words of a command line that did not parse, without the whole words that are a global flag:
 * `--json`, `-y`, `--log <file>`, `--log=<file>` and the like, with the value of `--log`. A group of
 * short flags (`-fy`) is never touched: without a parse nobody can say what it holds. After `--`
 * everything is a plain argument, and `--` itself stays.
 */
export const stripGlobalFlags: StripGlobalFlagsFn = (tokens) => {
    const kept: string[] = [];

    for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index] ?? '';

        if (token === TERMINATOR) {
            kept.push(...tokens.slice(index));

            break;
        }

        if (token === LOG_FLAG) {
            index++;
        } else if (!isStandalone(token) && !token.startsWith(LOG_FLAG_PREFIX)) {
            kept.push(token);
        }
    }

    return kept;
};

/**
 * The words of a command line that parsed, as typed, without the options the parser says are global
 * and the value word they took (`--log x.log`). A group that holds a global and something else
 * (`-fy`) stays as typed: the parser's own tokens say which words are whose, so a value that looks
 * like a flag (`-nyes`) is never taken for one. Pure.
 */
export const auditArgv: AuditArgvFn = (raw, tokens) => {
    const options = tokens.filter((token) => token.kind === OPTION_TOKEN);
    const isGlobal = (token: ArgToken): boolean => RESERVED_FLAGS.includes(token.name ?? '');

    const sharedWithOther = new Set(
        options.filter((token) => !isGlobal(token)).map((token) => token.index)
    );

    const dropped = options
        .filter((token) => isGlobal(token) && !sharedWithOther.has(token.index))
        .flatMap((token) =>
            token.inlineValue === false ? [token.index, token.index + 1] : [token.index]
        );

    const gone = new Set(dropped);

    return raw.filter((_, index) => !gone.has(index));
};

/** The audit line of a run: what was asked, whether the command ran, how it ended and how long it took. */
export const buildAuditLine: BuildAuditLineFn = (facts) => {
    const { draft, plan, error } = facts;
    const flags = beforeTerminator(draft.tokens);
    const dryRun = draft.global?.dryRun ?? flags.includes(DRY_RUN_FLAG_TOKEN);
    const yes = draft.global?.yes ?? YES_FLAG_TOKENS.some((token) => flags.includes(token));

    return {
        time: new Date(facts.startedAt).toISOString(),
        command: facts.commandId,
        ...facts.actor,
        argv: draft.argv ?? stripGlobalFlags(draft.tokens),
        ran: draft.ran,
        dryRun,
        yes,
        exitCode: facts.exitCode,
        ms: facts.endedAt - facts.startedAt,
        ...(dryRun ? { plan: [...plan] } : {}),
        ...(error === undefined ? {} : { error }),
        ...(draft.isCaller && draft.id !== undefined ? { id: draft.id } : {}),
        ...(draft.parent === undefined ? {} : { parent: draft.parent })
    };
};

/** Whether a parsed line has what every reader needs: when, which command, whether it ran. */
const isAuditLine = (value: unknown): value is AuditLine =>
    isRecord(value) &&
    typeof value.time === 'string' &&
    typeof value.command === 'string' &&
    typeof value.ran === 'boolean' &&
    typeof value.exitCode === 'number';

/** The lines of an audit file, in file order. A line that is not one is skipped and counted. */
export const parseAuditText: ParseAuditTextFn = (text) => {
    const entries: AuditLine[] = [];
    let skipped = 0;

    text.split(NEWLINE)
        .filter((line) => line.trim() !== '')
        .forEach((line) => {
            const parsed = parseJson(line);

            if (isAuditLine(parsed)) {
                entries.push(parsed);
            } else {
                skipped++;
            }
        });

    return { entries, skipped };
};

/** The value of a line of JSON, or undefined when it is not JSON. */
function parseJson(line: string): unknown {
    try {
        return JSON.parse(line);
    } catch {
        // A half-written or hand-edited line is skipped and counted by the reader, never an error
        return undefined;
    }
}
