import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { AUDIT_ACTOR_MAX_LENGTH, AUDIT_FILE_NAME, EXIT_CODE } from '../constants.js';
import { CommandError } from '../errors/errors.js';
import type { AuditLine, ReadHistoryOptions } from '../models.js';
import { RUN_MS, OVER_LIMIT } from '../test/constants.js';
import { createTempFolders } from '../test/temp.js';
import { thrownBy } from '../test/thrown.js';
import { HISTORY_DEFAULT_LIMIT } from './constants.js';
import { readHistory } from './read-history.js';

const folders = createTempFolders();

afterEach(() => folders.cleanUp());

const line = (overrides: Partial<AuditLine> = {}): AuditLine => ({
    time: '2026-11-12T12:00:00.000Z',
    command: 'greet',
    argv: [],
    ran: true,
    dryRun: false,
    yes: false,
    exitCode: EXIT_CODE.OK,
    ms: RUN_MS,
    ...overrides
});

/** An audit file with these lines, one per line, and any raw text after them. */
const trailWith = (lines: AuditLine[], extra = ''): string => {
    const file = path.join(folders.make('artemis-read-history-'), AUDIT_FILE_NAME);

    fs.writeFileSync(file, `${lines.map((entry) => JSON.stringify(entry)).join('\n')}\n${extra}`);

    return file;
};

describe('readHistory: what it returns', () => {
    test('the runs of the file, newest first', () => {
        const file = trailWith([line({ ms: 1 }), line({ ms: 2 }), line({ ms: 3 })]);

        expect(readHistory(file).entries.map((entry) => entry.ms)).toEqual([3, 2, 1]);
    });

    test('a line that is not a run is counted as skipped, not thrown', () => {
        const file = trailWith([line()], 'this is not json\n');

        expect(readHistory(file).skipped).toBe(1);
    });

    test('one command id keeps only its runs', () => {
        const file = trailWith([line({ command: 'greet' }), line({ command: 'db reset' })]);

        expect(readHistory(file, { command: 'db reset' }).entries.map((e) => e.command)).toEqual([
            'db reset'
        ]);
    });

    test('an alias is not resolved: it matches no id', () => {
        const file = trailWith([line({ command: 'greet' })]);

        expect(readHistory(file, { command: 'hi' }).entries).toEqual([]);
    });

    test('at most `limit` runs, the newest', () => {
        const file = trailWith([line({ ms: 1 }), line({ ms: 2 }), line({ ms: 3 })]);

        expect(readHistory(file, { limit: 2 }).entries.map((entry) => entry.ms)).toEqual([3, 2]);
    });

    test('the default limit is HISTORY_DEFAULT_LIMIT', () => {
        const file = trailWith(
            Array.from({ length: HISTORY_DEFAULT_LIMIT + OVER_LIMIT }, () => line())
        );

        expect(readHistory(file).entries).toHaveLength(HISTORY_DEFAULT_LIMIT);
    });
});

describe('readHistory: by', () => {
    test('keeps the runs of one actor', () => {
        const file = trailWith([line({ by: 'hefesto', ms: 1 }), line({ ms: 2 })]);

        expect(readHistory(file, { by: 'hefesto' }).entries.map((entry) => entry.ms)).toEqual([1]);
    });

    test('a long name matches what was cut when it was written', () => {
        const file = trailWith([line({ by: 'a'.repeat(AUDIT_ACTOR_MAX_LENGTH) })]);
        const long = 'a'.repeat(AUDIT_ACTOR_MAX_LENGTH + 1);

        expect(readHistory(file, { by: long }).entries).toHaveLength(1);
    });
});

describe('readHistory: invoked runs', () => {
    const invoking = (): string =>
        trailWith([
            line({ command: 'flags', time: 't2', parent: 'w' }),
            line({ command: 'wait', time: 't1', id: 'w' })
        ]);

    const commandsOf = (file: string, options: ReadHistoryOptions = {}): string[] =>
        readHistory(file, options).entries.map((entry) => entry.command);

    test('are left out by default', () => {
        expect(commandsOf(invoking())).toEqual(['wait']);
    });

    test('all gives every line, flat, newest first', () => {
        expect(commandsOf(invoking(), { all: true })).toEqual(['flags', 'wait']);
    });

    test('session keeps the runs of one session', () => {
        const file = trailWith([line({ session: 'one', ms: 1 }), line({ ms: 2 })]);

        expect(readHistory(file, { session: 'one' }).entries.map((entry) => entry.ms)).toEqual([1]);
    });
});

describe('readHistory: a trail with lines of 1.4.0 and of 1.5.0', () => {
    const invoked = { by: 'hefesto', session: 'one' };

    const mixed = (): string =>
        trailWith([
            line({ time: 't1' }),
            line({ time: 't4' }),
            line({ time: 't3', parent: 'w', ...invoked }),
            line({ time: 't2', id: 'w', ...invoked })
        ]);

    const timesOf = (options: ReadHistoryOptions = {}): string[] =>
        readHistory(mixed(), options).entries.map((entry) => entry.time);

    test('the default leaves out the invoked line', () => {
        expect(timesOf()).toEqual(['t4', 't2', 't1']);
    });

    test('all gives every line, newest first', () => {
        expect(timesOf({ all: true })).toEqual(['t4', 't3', 't2', 't1']);
    });

    test('by keeps only the caller of that actor', () => {
        expect(timesOf({ by: 'hefesto' })).toEqual(['t2']);
    });

    test('session keeps only the caller of that session', () => {
        expect(timesOf({ session: 'one' })).toEqual(['t2']);
    });
});

describe('readHistory: a file that is not there or cannot be read', () => {
    test('a missing file has no runs', () => {
        const file = path.join(folders.make('artemis-read-history-'), AUDIT_FILE_NAME);

        expect(readHistory(file)).toEqual({ entries: [], skipped: 0 });
    });

    test('a path that is a folder is the CommandError art history throws, naming the file', () => {
        const folder = folders.make('artemis-read-history-');
        const error = thrownBy(() => readHistory(folder));

        expect(error).toMatchObject({
            message: expect.stringContaining(`Cannot read the audit trail ${folder}`)
        });
    });

    test('and it is a CommandError with a hint', () => {
        const error = thrownBy(() => readHistory(folders.make('artemis-read-history-')));

        expect(error).toBeInstanceOf(CommandError);
    });
});

describe('readHistory: a limit that is not a whole number above 0', () => {
    test.each([
        { name: 'zero', limit: 0 },
        { name: 'a negative number', limit: -1 },
        { name: 'a fraction', limit: 1.5 },
        { name: 'not a number', limit: Number.NaN }
    ])('$name is a TypeError', ({ limit }) => {
        const file = trailWith([line()]);

        expect(thrownBy(() => readHistory(file, { limit }))).toBeInstanceOf(TypeError);
    });
});
