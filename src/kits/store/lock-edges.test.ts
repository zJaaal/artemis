import { spawnSync } from 'node:child_process';

import { describe, expect, test } from 'vitest';

import { isProcessAlive, now, pause, sleep } from './lock-edges.js';
import { NO_OTHER_USERS_PROCESS, TEN_MINUTES_MS } from '../../test/constants.js';

/** The pid of a process that ran and finished: real, and certainly not alive. */
const finishedProcessId = (): number => spawnSync(process.execPath, ['-e', '']).pid;

const INIT_PID = 1;
const CLOCK_TOLERANCE_MS = 1000;
const PAUSE_MS = 30;
/** A timer may fire a moment early by the clock that measures it. */
const TIMER_TOLERANCE_MS = 5;

describe('isProcessAlive', () => {
    test('this very process is alive', () => {
        expect(isProcessAlive(process.pid)).toBe(true);
    });

    test('a process that finished is not alive', () => {
        expect(isProcessAlive(finishedProcessId())).toBe(false);
    });

    test.skipIf(NO_OTHER_USERS_PROCESS)(
        'a process owned by someone else still counts as alive',
        () => {
            expect(isProcessAlive(INIT_PID)).toBe(true);
        }
    );
});

describe('now and pause', () => {
    test('now is the current time in ms', () => {
        expect(Math.abs(now() - Date.now())).toBeLessThan(CLOCK_TOLERANCE_MS);
    });

    test('pause blocks for at least the time asked', () => {
        const started = performance.now();

        pause(PAUSE_MS);

        expect(performance.now() - started).toBeGreaterThanOrEqual(PAUSE_MS - TIMER_TOLERANCE_MS);
    });
});

describe('sleep', () => {
    test('resolves after at least the time asked', async () => {
        const started = performance.now();

        await sleep(PAUSE_MS);

        expect(performance.now() - started).toBeGreaterThanOrEqual(PAUSE_MS - TIMER_TOLERANCE_MS);
    });

    test('aborting it ends the wait early, without an error', async () => {
        const controller = new AbortController();
        const waiting = sleep(TEN_MINUTES_MS, controller.signal);

        controller.abort();

        await expect(waiting).resolves.toBeUndefined();
    });

    test('a signal that is already aborted ends it at once', async () => {
        await expect(sleep(TEN_MINUTES_MS, AbortSignal.abort())).resolves.toBeUndefined();
    });
});
