import { describe, expect, test } from 'vitest';

import { AUDIT_ACTOR_MAX_LENGTH, EXIT_CODE } from '../constants.js';
import type { AuditLine, HistorySelection } from '../models.js';
import { RUN_MS } from '../test/constants.js';
import { thrownBy } from '../test/thrown.js';
import { HISTORY_DEFAULT_LIMIT } from './constants.js';
import { historyLine, historyRowLine, historyRows, parseHistoryWords } from './history.js';

const line = (overrides: Partial<AuditLine>): AuditLine => ({
    time: '2026-11-13T10:00:00.000Z',
    command: 'db reset',
    argv: [],
    ran: true,
    dryRun: false,
    yes: false,
    exitCode: EXIT_CODE.OK,
    ms: RUN_MS,
    ...overrides
});

describe('parseHistoryWords', () => {
    test('no words asks for every command, the default number of runs', () => {
        expect(parseHistoryWords([])).toEqual({
            command: [],
            limit: HISTORY_DEFAULT_LIMIT,
            json: false,
            help: false,
            quiet: false
        });
    });

    test('every word is part of the command id', () => {
        expect(parseHistoryWords(['db', 'reset']).command).toEqual(['db', 'reset']);
    });

    test('every word after -- is part of the id, even one that looks like a flag', () => {
        expect(parseHistoryWords(['--', '--json']).command).toEqual(['--json']);
    });

    test('--limit takes the next word', () => {
        expect(parseHistoryWords(['--limit', '5']).limit).toBe(5);
    });

    test('--limit=5 works too', () => {
        expect(parseHistoryWords(['--limit=5']).limit).toBe(5);
    });

    test('flags may come before or after the command words', () => {
        expect(parseHistoryWords(['--limit', '3', 'db', '--json', 'reset'])).toMatchObject({
            command: ['db', 'reset'],
            limit: 3,
            json: true
        });
    });

    test.each(['0', '-1', '1.5', 'abc', ''])('--limit %s is a usage error', (value) => {
        expect(() => parseHistoryWords(['--limit', value])).toThrow(/whole number/);
    });

    test('--limit with no value is a usage error', () => {
        expect(() => parseHistoryWords(['--limit'])).toThrow(/whole number/);
    });

    test('--limit followed by a flag has no value', () => {
        expect(() => parseHistoryWords(['--limit', '--json'])).toThrow(/whole number/);
    });

    test('--by takes the next word', () => {
        expect(parseHistoryWords(['--by', 'hefesto']).by).toBe('hefesto');
    });

    test('--by=<actor> works too', () => {
        expect(parseHistoryWords(['--by=claude-code']).by).toBe('claude-code');
    });

    test('--by is trimmed and cut like ARTEMIS_ACTOR', () => {
        const long = ` ${'a'.repeat(AUDIT_ACTOR_MAX_LENGTH + 1)} `;

        expect(parseHistoryWords(['--by', long]).by).toBe('a'.repeat(AUDIT_ACTOR_MAX_LENGTH));
    });

    test.each([
        { name: '--by with no value', words: ['--by'] },
        { name: '--by=', words: ['--by='] },
        { name: '--by followed by a flag', words: ['--by', '--json'] },
        { name: 'a blank --by', words: ['--by', '  '] }
    ])('$name is a usage error', ({ words }) => {
        expect(thrownBy(() => parseHistoryWords(words))).toMatchObject({
            exitCode: EXIT_CODE.USAGE
        });
    });

    test('no --by has no by key', () => {
        expect(parseHistoryWords([])).not.toHaveProperty('by');
    });

    test('--session takes the next word', () => {
        expect(parseHistoryWords(['--session', 'abc']).session).toBe('abc');
    });

    test('--session=<id> works too', () => {
        expect(parseHistoryWords(['--session=abc']).session).toBe('abc');
    });

    test.each([
        { name: '--session with no value', words: ['--session'] },
        { name: '--session=', words: ['--session='] }
    ])('$name is a usage error', ({ words }) => {
        expect(thrownBy(() => parseHistoryWords(words))).toMatchObject({
            exitCode: EXIT_CODE.USAGE
        });
    });

    test('--all is read', () => {
        expect(parseHistoryWords(['--all']).all).toBe(true);
    });

    test('no --all has no all key', () => {
        expect(parseHistoryWords([])).not.toHaveProperty('all');
    });

    test.each(['--dry-run', '--log', '--yes', '--bogus'])('%s is a usage error', (flag) => {
        expect(() => parseHistoryWords([flag])).toThrow(/Unknown option/);
    });

    test('-h and --help ask for help, --quiet and --json are read', () => {
        expect(parseHistoryWords(['-h', '--quiet', '--json'])).toMatchObject({
            help: true,
            quiet: true,
            json: true
        });
    });
});

const rowsOf = (entries: AuditLine[], selection: Partial<HistorySelection> = {}) =>
    historyRows(entries, { commandId: undefined, limit: 10, ...selection });

/** Each row as its command and depth, the shape of a view. */
const viewOf = (entries: AuditLine[], selection: Partial<HistorySelection> = {}) =>
    rowsOf(entries, selection).map((row) => `${row.depth}:${row.entry.command}`);

const timesOf = (entries: AuditLine[], selection: Partial<HistorySelection> = {}) =>
    rowsOf(entries, selection).map((row) => row.entry.time);

describe('historyRows: order', () => {
    const entries = [
        line({ time: 't1', command: 'a' }),
        line({ time: 't2', command: 'b' }),
        line({ time: 't3', command: 'a' })
    ];

    test('the newest first', () => {
        expect(timesOf(entries)).toEqual(['t3', 't2', 't1']);
    });

    test('by time, not by the place in the file', () => {
        expect(timesOf([line({ time: 't2' }), line({ time: 't1' })])).toEqual(['t2', 't1']);
    });

    test('runs of the same time are in reverse file order', () => {
        expect(viewOf([line({ command: 'first' }), line({ command: 'second' })])).toEqual([
            '0:second',
            '0:first'
        ]);
    });

    test('at most the limit', () => {
        expect(timesOf(entries, { limit: 2 })).toEqual(['t3', 't2']);
    });

    test('does not change the entries it was given', () => {
        rowsOf(entries, { limit: 1 });

        expect(entries.map((entry) => entry.time)).toEqual(['t1', 't2', 't3']);
    });
});

/** `wait` invoked `flags` and then `site`, which invoked `colors`; the lines are in the order they end. */
const family = [
    line({ time: 't0', command: 'build' }),
    line({ time: 't2', command: 'flags', parent: 'w' }),
    line({ time: 't4', command: 'colors', parent: 's' }),
    line({ time: 't3', command: 'site', parent: 'w', id: 's' }),
    line({ time: 't1', command: 'wait', id: 'w' })
];

describe('historyRows: invoked runs', () => {
    test('are hidden by default', () => {
        expect(viewOf(family)).toEqual(['0:wait', '0:build']);
    });

    test('a run counts the commands it invoked directly', () => {
        expect(rowsOf(family).map((row) => row.invoked)).toEqual([2, 0]);
    });

    test('one whose caller is not in the file is shown, flat', () => {
        expect(viewOf([line({ command: 'flags', parent: 'gone' })])).toEqual(['0:flags']);
    });

    test('an orphan counts toward the limit', () => {
        const entries = [
            line({ time: 't1', command: 'build' }),
            line({ time: 't2', command: 'flags', parent: 'gone' })
        ];

        expect(viewOf(entries, { limit: 1 })).toEqual(['0:flags']);
    });

    test('with all, each sits under its caller, oldest first', () => {
        expect(viewOf(family, { all: true })).toEqual([
            '0:wait',
            '1:flags',
            '1:site',
            '2:colors',
            '0:build'
        ]);
    });

    test('siblings of the same time keep file order', () => {
        const entries = [
            line({ command: 'first', parent: 'w' }),
            line({ command: 'second', parent: 'w' }),
            line({ command: 'wait', id: 'w' })
        ];

        expect(viewOf(entries, { all: true })).toEqual(['0:wait', '1:first', '1:second']);
    });

    test('the limit counts top-level runs, and a listed one brings its children', () => {
        expect(viewOf(family, { all: true, limit: 1 })).toEqual([
            '0:wait',
            '1:flags',
            '1:site',
            '2:colors'
        ]);
    });

    test('a caller cut by the limit takes its children with it', () => {
        const entries = [...family, line({ time: 't9', command: 'newest' })];

        expect(viewOf(entries, { all: true, limit: 1 })).toEqual(['0:newest']);
    });

    test('a run that is its own descendant is listed once', () => {
        const entries = [
            line({ command: 'wait', id: 'w' }),
            line({ command: 'again', id: 'w', parent: 'w' })
        ];

        expect(viewOf(entries, { all: true })).toEqual(['0:wait', '1:again']);
    });
});

describe('historyRows: filters', () => {
    test('a command id lists all its runs, invoked or not, flat', () => {
        const entries = [...family, line({ time: 't9', command: 'flags' })];

        expect(viewOf(entries, { commandId: 'flags' })).toEqual(['0:flags', '0:flags']);
    });

    test('with a command id every run counts toward the limit', () => {
        const entries = [...family, line({ time: 't9', command: 'flags' })];

        expect(timesOf(entries, { commandId: 'flags', limit: 1 })).toEqual(['t9']);
    });

    test('all has no effect with a command id', () => {
        expect(viewOf(family, { commandId: 'site', all: true })).toEqual(['0:site']);
    });

    test('with a command id a run still counts what it invoked', () => {
        expect(rowsOf(family, { commandId: 'site' })[0]?.invoked).toBe(1);
    });

    test('by keeps the runs of one actor, guessed or declared', () => {
        const entries = [
            line({ time: 't1', by: 'ci', byGuessed: true }),
            line({ time: 't2', by: 'hefesto' }),
            line({ time: 't3', by: 'ci' }),
            line({ time: 't4' })
        ];

        expect(timesOf(entries, { by: 'ci' })).toEqual(['t3', 't1']);
    });

    test('by alone leaves the invoked runs hidden', () => {
        const entries = [
            line({ command: 'flags', parent: 'w', by: 'ci' }),
            line({ command: 'wait', id: 'w', by: 'ci' })
        ];

        expect(viewOf(entries, { by: 'ci' })).toEqual(['0:wait']);
    });

    test('session keeps the runs of one session', () => {
        const entries = [line({ time: 't1', session: 'one' }), line({ time: 't2' })];

        expect(timesOf(entries, { session: 'one' })).toEqual(['t1']);
    });
});

describe('historyRowLine', () => {
    test('a run that invoked nothing is its line', () => {
        expect(historyRowLine({ entry: line({}), depth: 0, invoked: 0 })).toBe(
            historyLine(line({}))
        );
    });

    test('ends with how many commands it invoked, after the arguments', () => {
        expect(historyRowLine({ entry: line({ argv: ['x'] }), depth: 0, invoked: 2 })).toBe(
            `2026-11-13T10:00:00.000Z  db reset  exit ${EXIT_CODE.OK}  x  (2 invoked)`
        );
    });

    test('is indented two spaces per level', () => {
        expect(historyRowLine({ entry: line({}), depth: 2, invoked: 0 })).toBe(
            `    ${historyLine(line({}))}`
        );
    });
});

describe('historyLine', () => {
    test('is the time, the command, the exit code and the arguments', () => {
        expect(historyLine(line({ argv: ['--force', 'x'], exitCode: EXIT_CODE.FAILED }))).toBe(
            `2026-11-13T10:00:00.000Z  db reset  exit ${EXIT_CODE.FAILED}  --force x`
        );
    });

    test('has a declared actor after the command', () => {
        expect(historyLine(line({ by: 'hefesto', argv: ['--yes'] }))).toBe(
            `2026-11-13T10:00:00.000Z  db reset  hefesto  exit ${EXIT_CODE.OK}  --yes`
        );
    });

    test('marks a guessed actor with ?', () => {
        expect(historyLine(line({ by: 'claude-code', byGuessed: true }))).toBe(
            `2026-11-13T10:00:00.000Z  db reset  claude-code?  exit ${EXIT_CODE.OK}`
        );
    });

    test('says dry run for a dry run', () => {
        expect(historyLine(line({ dryRun: true }))).toBe(
            '2026-11-13T10:00:00.000Z  db reset  dry run'
        );
    });
});
