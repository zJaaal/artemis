import { describe, expect, test } from 'vitest';

import {
    HEALTH_FAILING_RUNS,
    HEALTH_PREVIEW_RUNS,
    HEALTH_STALE_DAYS,
    MS_PER_DAY,
    DOCTOR_STATUS,
    DOCTOR_CHECK,
    EXIT_CODE
} from '../constants.js';
import type { AuditLine, DoctorCheck, HealthFacts } from '../models.js';
import { RUN_MS } from '../test/constants.js';
import { healthChecks } from './health.js';

const MANY_LINES = 1000;
const NOW = Date.parse('2026-11-13T12:00:00.000Z');
const RECENT = '2026-11-12T12:00:00.000Z';

const line = (overrides: Partial<AuditLine>): AuditLine => ({
    time: RECENT,
    command: 'build',
    argv: [],
    ran: true,
    dryRun: false,
    yes: false,
    exitCode: EXIT_CODE.OK,
    ms: RUN_MS,
    ...overrides
});

const times = (count: number, overrides: Partial<AuditLine>): AuditLine[] =>
    Array.from({ length: count }, () => line(overrides));

const LOADED = [
    { id: 'build', destructive: false },
    { id: 'db reset', destructive: true }
];

const checksOf = (entries: AuditLine[], overrides: Partial<HealthFacts> = {}): DoctorCheck[] =>
    healthChecks({ history: { present: true, entries }, loaded: LOADED, now: NOW, ...overrides });

const ids = (checks: DoctorCheck[]): string[] => checks.map((check) => check.id);

/** How far past the stale limit an old run is. */
const STALE_MARGIN_DAYS = 40;

describe('healthChecks: no history', () => {
    test('no audit file is one ok check, "no history yet"', () => {
        expect(
            healthChecks({ history: { present: false, entries: [] }, loaded: LOADED, now: NOW })
        ).toEqual([
            { id: DOCTOR_CHECK.HISTORY, status: DOCTOR_STATUS.OK, message: 'no history yet' }
        ]);
    });

    test('an empty file says the same', () => {
        expect(checksOf([])).toEqual([
            { id: DOCTOR_CHECK.HISTORY, status: DOCTOR_STATUS.OK, message: 'no history yet' }
        ]);
    });

    test('a file that cannot be read is a warning with a fix, never a failure', () => {
        const [check] = healthChecks({
            history: { present: true, entries: [], problem: 'Cannot read the audit trail: EACCES' },
            loaded: LOADED,
            now: NOW
        });

        expect([check?.status, check?.fix]).toEqual([
            DOCTOR_STATUS.WARN,
            expect.stringContaining('permissions')
        ]);
    });
});

describe('healthChecks: nothing wrong', () => {
    test('says how many runs it looked at', () => {
        expect(checksOf(times(HEALTH_FAILING_RUNS + 1, {}))).toEqual([
            {
                id: DOCTOR_CHECK.HISTORY,
                status: DOCTOR_STATUS.OK,
                message: `no problems in the last ${HEALTH_FAILING_RUNS + 1} runs`
            }
        ]);
    });
});

describe('healthChecks: failing', () => {
    test('a command whose last 3 real runs all failed is reported, naming it', () => {
        const [check] = checksOf(times(HEALTH_FAILING_RUNS, { exitCode: EXIT_CODE.FAILED }));

        expect(check).toMatchObject({
            id: DOCTOR_CHECK.HISTORY_FAILING,
            status: DOCTOR_STATUS.WARN,
            message: expect.stringContaining('build'),
            fix: 'build: Run art history build to see the errors.'
        });
    });

    test('one success among the last 3 clears it', () => {
        const entries = [
            line({ exitCode: EXIT_CODE.FAILED }),
            line({ exitCode: EXIT_CODE.OK }),
            line({ exitCode: EXIT_CODE.FAILED })
        ];

        expect(ids(checksOf(entries))).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('an old success followed by 3 failures is reported', () => {
        const entries = [
            line({ exitCode: EXIT_CODE.OK }),
            ...times(HEALTH_FAILING_RUNS, { exitCode: EXIT_CODE.FAILED })
        ];

        expect(ids(checksOf(entries))).toEqual([DOCTOR_CHECK.HISTORY_FAILING]);
    });

    test('fewer than 3 real runs is not enough', () => {
        expect(
            ids(checksOf(times(HEALTH_FAILING_RUNS - 1, { exitCode: EXIT_CODE.FAILED })))
        ).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('a usage error (ran false) never counts as a failure', () => {
        expect(
            ids(checksOf(times(HEALTH_FAILING_RUNS + 2, { ran: false, exitCode: EXIT_CODE.USAGE })))
        ).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('a dry run is not a real run, so it does not break a streak either', () => {
        const entries = [
            line({ exitCode: EXIT_CODE.FAILED }),
            line({ exitCode: EXIT_CODE.FAILED, dryRun: true }),
            line({ exitCode: EXIT_CODE.OK, dryRun: true }),
            line({ exitCode: EXIT_CODE.FAILED }),
            line({ exitCode: EXIT_CODE.FAILED })
        ];

        expect(ids(checksOf(entries))).toEqual([DOCTOR_CHECK.HISTORY_FAILING]);
    });

    test('several commands are one check naming each, with a fix for each', () => {
        const entries = [
            ...times(HEALTH_FAILING_RUNS, { exitCode: EXIT_CODE.FAILED }),
            ...times(HEALTH_FAILING_RUNS, { command: 'db reset', exitCode: EXIT_CODE.FAILED })
        ];

        expect(checksOf(entries)).toEqual([
            expect.objectContaining({
                id: DOCTOR_CHECK.HISTORY_FAILING,
                message: expect.stringMatching(/build.*db reset/),
                fix: 'build: Run art history build to see the errors.\ndb reset: Run art history db reset to see the errors.'
            })
        ]);
    });
});

describe('healthChecks: only previewed', () => {
    const dry = (count: number, overrides: Partial<AuditLine> = {}) =>
        times(count, { command: 'db reset', dryRun: true, ...overrides });

    test('a destructive command with 3 dry runs and no real run is reported', () => {
        expect(checksOf(dry(HEALTH_PREVIEW_RUNS))[0]).toMatchObject({
            id: DOCTOR_CHECK.HISTORY_PREVIEWED,
            status: DOCTOR_STATUS.WARN,
            message: expect.stringContaining('db reset'),
            fix: expect.stringMatching(/^db reset: Run it with --yes/)
        });
    });

    test('2 dry runs are not enough', () => {
        expect(ids(checksOf(dry(HEALTH_PREVIEW_RUNS - 1)))).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('one real run clears it', () => {
        const entries = [...dry(HEALTH_PREVIEW_RUNS), line({ command: 'db reset' })];

        expect(ids(checksOf(entries))).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('a command that is not destructive is not reported', () => {
        expect(
            ids(checksOf(times(HEALTH_PREVIEW_RUNS + 2, { command: 'build', dryRun: true })))
        ).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('a dry run that did not run (a usage error) is not a preview', () => {
        expect(
            ids(checksOf(dry(HEALTH_PREVIEW_RUNS + 2, { ran: false, exitCode: EXIT_CODE.USAGE })))
        ).toEqual([DOCTOR_CHECK.HISTORY]);
    });
});

describe('healthChecks: stale', () => {
    const daysAgo = (days: number): string => new Date(NOW - days * MS_PER_DAY).toISOString();

    test('a command whose newest line is older than 60 days is reported', () => {
        expect(checksOf([line({ time: daysAgo(HEALTH_STALE_DAYS + 1) })])[0]).toMatchObject({
            id: DOCTOR_CHECK.HISTORY_STALE,
            status: DOCTOR_STATUS.WARN,
            message: expect.stringContaining('build'),
            fix: 'build: Delete the file if the command is no longer used.'
        });
    });

    test('exactly 60 days is not stale yet', () => {
        expect(ids(checksOf([line({ time: daysAgo(HEALTH_STALE_DAYS) })]))).toEqual([
            DOCTOR_CHECK.HISTORY
        ]);
    });

    test('a recent run after an old one is not stale', () => {
        const entries = [
            line({ time: daysAgo(HEALTH_STALE_DAYS + STALE_MARGIN_DAYS) }),
            line({ time: daysAgo(1) })
        ];

        expect(ids(checksOf(entries))).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('an unusable time is never stale', () => {
        expect(ids(checksOf([line({ time: 'yesterday' })]))).toEqual([DOCTOR_CHECK.HISTORY]);
    });
});

describe('healthChecks: a fix that names its command', () => {
    test('each stale command has its own part of the fix, one per line', () => {
        const old = new Date(NOW - (HEALTH_STALE_DAYS + 1) * MS_PER_DAY).toISOString();

        const checks = checksOf([line({ time: old }), line({ time: old, command: 'db reset' })]);

        expect(checks[0]?.fix).toBe(
            'build: Delete the file if the command is no longer used.\ndb reset: Delete the file if the command is no longer used.'
        );
    });

    test('each previewed command has its own part of the fix', () => {
        const destructive = [
            { id: 'db reset', destructive: true },
            { id: 'db wipe', destructive: true }
        ];

        const entries = [
            ...times(HEALTH_PREVIEW_RUNS, { command: 'db reset', dryRun: true }),
            ...times(HEALTH_PREVIEW_RUNS, { command: 'db wipe', dryRun: true })
        ];

        expect(checksOf(entries, { loaded: destructive })[0]?.fix).toMatch(
            /^db reset: .*\.\ndb wipe: .*\.$/
        );
    });
});

describe('healthChecks: many lines of one command', () => {
    test('are counted as the runs looked at', () => {
        expect(checksOf(times(MANY_LINES, {}))).toEqual([
            {
                id: DOCTOR_CHECK.HISTORY,
                status: DOCTOR_STATUS.OK,
                message: `no problems in the last ${MANY_LINES} runs`
            }
        ]);
    });
});

describe('healthChecks: commands that are gone', () => {
    test('a command that no longer exists produces nothing', () => {
        const entries = times(HEALTH_FAILING_RUNS + 2, {
            command: 'removed',
            exitCode: EXIT_CODE.FAILED
        });

        expect(ids(checksOf(entries))).toEqual([DOCTOR_CHECK.HISTORY]);
    });

    test('a gone command is not counted in the runs looked at', () => {
        const entries = [
            ...times(HEALTH_FAILING_RUNS - 1, {}),
            ...times(HEALTH_FAILING_RUNS + 2, { command: 'removed' })
        ];

        expect(checksOf(entries)[0]?.message).toBe(
            `no problems in the last ${HEALTH_FAILING_RUNS - 1} runs`
        );
    });

    test('when the commands could not be listed nothing is ignored as gone', () => {
        const entries = times(HEALTH_FAILING_RUNS, {
            command: 'removed',
            exitCode: EXIT_CODE.FAILED
        });

        expect(ids(checksOf(entries, { loaded: undefined }))).toEqual([
            DOCTOR_CHECK.HISTORY_FAILING
        ]);
    });
});

describe('healthChecks: invoked commands', () => {
    test('counts the failing runs of a command that another one invoked', () => {
        const invoked = times(HEALTH_FAILING_RUNS, {
            parent: 'aaaaaaaa',
            exitCode: EXIT_CODE.FAILED
        });

        expect(ids(checksOf([...invoked, line({ id: 'aaaaaaaa', command: 'db reset' })]))).toEqual([
            DOCTOR_CHECK.HISTORY_FAILING
        ]);
    });
});
