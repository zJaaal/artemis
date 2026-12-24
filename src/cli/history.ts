import { actorName } from '../audit/audit.js';
import { ID_SEPARATOR, TERMINATOR } from '../constants.js';
import { UsageError } from '../errors/errors.js';
import type {
    AuditLine,
    HistoryLineFn,
    HistoryRow,
    HistoryRowLineFn,
    HistoryRowsFn,
    HistorySelection,
    HistoryWords,
    NewestFirstFn,
    ParseHistoryWordsFn
} from '../models.js';
import { isFlagToken } from '../utils/flag-token.js';
import { isText } from '../utils/is-text.js';
import {
    HISTORY_BY_HINT,
    HISTORY_BY_PREFIX,
    HISTORY_COLUMN_SEPARATOR,
    HISTORY_EXIT_LABEL,
    HISTORY_GUESSED_MARK,
    HISTORY_INDENT,
    HISTORY_INVOKED_LABEL,
    HISTORY_SESSION_HINT,
    HISTORY_SESSION_PREFIX,
    HISTORY_DEFAULT_LIMIT,
    HISTORY_DRY_RUN_TEXT,
    HISTORY_FLAGS,
    HISTORY_LIMIT_HINT,
    HISTORY_LIMIT_PREFIX,
    HISTORY_USAGE_LINE,
    HISTORY_WORD,
    POSITIVE_INTEGER,
    HISTORY_MIN_LIMIT
} from './constants.js';

// Pure: the words after `history`, which runs to show, and how a run reads as a line of text.

const usageError = (message: string, hint: string): UsageError =>
    new UsageError(message, { usage: HISTORY_USAGE_LINE, hint });

/** The value of `--limit`: a whole number of runs, 1 or more. */
function limitOf(value: string | undefined): number {
    if (value === undefined || !POSITIVE_INTEGER.test(value)) {
        throw usageError(
            `${HISTORY_FLAGS.limit} needs a whole number, ${HISTORY_MIN_LIMIT} or more${value === undefined ? '' : `, but got "${value}"`}`,
            HISTORY_LIMIT_HINT
        );
    }

    return Number(value);
}

/** The value of `--by` or `--session`, trimmed and cut as the trail keeps it; it cannot be empty. */
function nameOf(value: string | undefined, message: string, hint: string): string {
    if (value === undefined || actorName(value) === '') {
        throw usageError(message, hint);
    }

    return actorName(value);
}

const byOf = (value: string | undefined): string =>
    nameOf(value, `${HISTORY_FLAGS.by} needs the name of an actor`, HISTORY_BY_HINT);

const sessionOf = (value: string | undefined): string =>
    nameOf(value, `${HISTORY_FLAGS.session} needs the id of a session`, HISTORY_SESSION_HINT);

/** The word after a flag that takes a value; another flag is not one. */
const valueAfter = (words: readonly string[], index: number): string | undefined => {
    const value = words[index + 1];

    return value !== undefined && isFlagToken(value) ? undefined : value;
};

/** Applies one flag that stands alone; an unknown one (`--dry-run`, `--log` too) is a usage error. */
function applyFlag(read: HistoryWords, flag: string): HistoryWords {
    switch (flag) {
        case HISTORY_FLAGS.json:
            return { ...read, json: true };
        case HISTORY_FLAGS.help:
        case HISTORY_FLAGS.helpShort:
            return { ...read, help: true };
        case HISTORY_FLAGS.quiet:
            return { ...read, quiet: true };
        case HISTORY_FLAGS.all:
            return { ...read, all: true };
        default:
            throw usageError(
                `Unknown option "${flag}"`,
                `${HISTORY_WORD} takes --limit, --by, --session, --all, --quiet, --json and --help.`
            );
    }
}

/**
 * Reads the words after `history`: the words of a command id (every word, and every word after `--`),
 * `--limit <n>` or `--limit=<n>`, `--quiet`, `--json` and `--help`. Anything else is a usage error
 * (exit 2), `--dry-run` and `--log` included, which a built-in word never takes.
 */
export const parseHistoryWords: ParseHistoryWordsFn = (words) => {
    let read: HistoryWords = {
        command: [],
        limit: HISTORY_DEFAULT_LIMIT,
        json: false,
        help: false,
        quiet: false
    };

    let terminated = false;

    for (let index = 0; index < words.length; index++) {
        const word = words[index] ?? '';

        if (!terminated && word === TERMINATOR) {
            terminated = true;
        } else if (terminated || !isFlagToken(word)) {
            read = { ...read, command: [...read.command, word] };
        } else if (word === HISTORY_FLAGS.limit) {
            read = { ...read, limit: limitOf(valueAfter(words, index)) };
            index++;
        } else if (word === HISTORY_FLAGS.by) {
            read = { ...read, by: byOf(valueAfter(words, index)) };
            index++;
        } else if (word.startsWith(HISTORY_BY_PREFIX)) {
            read = { ...read, by: byOf(word.slice(HISTORY_BY_PREFIX.length)) };
        } else if (word === HISTORY_FLAGS.session) {
            read = { ...read, session: sessionOf(valueAfter(words, index)) };
            index++;
        } else if (word.startsWith(HISTORY_SESSION_PREFIX)) {
            read = { ...read, session: sessionOf(word.slice(HISTORY_SESSION_PREFIX.length)) };
        } else if (word.startsWith(HISTORY_LIMIT_PREFIX)) {
            read = { ...read, limit: limitOf(word.slice(HISTORY_LIMIT_PREFIX.length)) };
        } else {
            read = applyFlag(read, word);
        }
    }

    return read;
};

const compareText = (first: string, second: string): number => {
    if (first === second) {
        return 0;
    }

    return first < second ? -1 : 1;
};

/** The runs newest first by the time each started; runs of the same time in reverse file order. */
export const newestFirst: NewestFirstFn = (entries) =>
    // The sort is stable, so reversing first leaves runs of the same time in reverse file order
    [...entries].reverse().sort((first, second) => compareText(second.time, first.time));

/** The invoked runs under each caller's id, oldest first; runs of the same time in file order. */
function groupByParent(entries: readonly AuditLine[]): Map<string, AuditLine[]> {
    const groups = new Map<string, AuditLine[]>();

    entries.forEach((entry) => {
        if (entry.parent !== undefined) {
            const siblings = groups.get(entry.parent) ?? [];

            siblings.push(entry);
            groups.set(entry.parent, siblings);
        }
    });

    groups.forEach((siblings) =>
        siblings.sort((first, second) => compareText(first.time, second.time))
    );

    return groups;
}

const passes = (value: string | undefined, wanted: string | undefined): boolean =>
    wanted === undefined || value === wanted;

/** Whether a run is of the actor and the session asked for. */
const isWanted = (entry: AuditLine, { by, session }: HistorySelection): boolean =>
    passes(entry.by, by) && passes(entry.session, session);

/** A run nobody invoked, or whose caller's line is not there (killed, still running, rotated away). */
const isTopLevel = (entry: AuditLine, ids: ReadonlySet<string | undefined>): boolean =>
    entry.parent === undefined || !ids.has(entry.parent);

/**
 * The runs to show, in the order to show them. By default the top-level ones, newest first; with
 * `all`, each followed by what it invoked; with a command id, every run of that command, flat.
 */
export const historyRows: HistoryRowsFn = (entries, selection) => {
    const { commandId, limit, all } = selection;
    const invokedBy = groupByParent(entries);

    const childrenOf = ({ id }: AuditLine): AuditLine[] =>
        id === undefined ? [] : (invokedBy.get(id) ?? []);

    const rowOf = (entry: AuditLine, depth: number): HistoryRow => ({
        entry,
        depth,
        invoked: childrenOf(entry).length
    });

    const wanted = newestFirst(entries).filter((entry) => isWanted(entry, selection));

    if (commandId !== undefined) {
        return wanted
            .filter((entry) => entry.command === commandId)
            .slice(0, limit)
            .map((entry) => rowOf(entry, 0));
    }

    const ids = new Set(entries.map((entry) => entry.id));
    const top = wanted.filter((entry) => isTopLevel(entry, ids)).slice(0, limit);

    if (!all) {
        return top.map((entry) => rowOf(entry, 0));
    }

    // A hand-edited file could make a run its own descendant: each is listed once
    const listed = new Set<AuditLine>();

    const withInvoked = (entry: AuditLine, depth: number): HistoryRow[] => {
        listed.add(entry);

        const children = childrenOf(entry).filter(
            (child) => !listed.has(child) && isWanted(child, selection)
        );

        return [rowOf(entry, depth), ...children.flatMap((child) => withInvoked(child, depth + 1))];
    };

    return top.flatMap((entry) => withInvoked(entry, 0));
};

/** The actor of a run as text, with a mark when it is a guess; nothing when the line has none. */
const actorText = ({ by, byGuessed }: AuditLine): string[] =>
    isText(by) ? [`${by}${byGuessed ? HISTORY_GUESSED_MARK : ''}`] : [];

/** One run as text: the time as written (UTC), the command, who ran it, `dry run` or the exit code, and the arguments. */
export const historyLine: HistoryLineFn = (entry) =>
    [
        entry.time,
        entry.command,
        ...actorText(entry),
        entry.dryRun ? HISTORY_DRY_RUN_TEXT : `${HISTORY_EXIT_LABEL} ${entry.exitCode}`,
        Array.isArray(entry.argv) ? entry.argv.join(ID_SEPARATOR) : ''
    ]
        .join(HISTORY_COLUMN_SEPARATOR)
        .trimEnd();

/** A row as text: indented under its caller, with how many commands it invoked at the end. */
export const historyRowLine: HistoryRowLineFn = ({ entry, depth, invoked }) => {
    const line = `${HISTORY_INDENT.repeat(depth)}${historyLine(entry)}`;

    return invoked > 0
        ? `${line}${HISTORY_COLUMN_SEPARATOR}(${invoked} ${HISTORY_INVOKED_LABEL})`
        : line;
};
