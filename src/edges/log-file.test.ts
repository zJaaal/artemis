import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test, vi } from 'vitest';

import { LOG_FILE_HINT, LOG_FLUSH_BYTES, LOG_FLUSH_MS } from '../constants.js';
import { createTempFolders } from '../test/temp.js';
import { openLogFile } from './log-file.js';

const folders = createTempFolders();

afterEach(() => {
    vi.restoreAllMocks();
    folders.cleanUp();
});

const FLUSH_WAIT_MS = LOG_FLUSH_MS * 3;
const LINE_CHARS = 99;
const EXTRA_LINES = 10;

describe('openLogFile', () => {
    test('a relative path is resolved against the folder it is given', () => {
        const cwd = folders.make('artemis-log-');
        const log = openLogFile('a.log', cwd);

        log.close();

        expect(log.path).toBe(path.join(cwd, 'a.log'));
    });

    test('what is written lands in the file, in order', () => {
        const cwd = folders.make('artemis-log-');
        const log = openLogFile('a.log', cwd);

        log.write('one\n');
        log.write('two\n');
        log.close();

        expect(fs.readFileSync(log.path, 'utf8')).toBe('one\ntwo\n');
    });

    test('a file that is already there is truncated', () => {
        const cwd = folders.make('artemis-log-');

        fs.writeFileSync(path.join(cwd, 'a.log'), 'old content that is longer\n');

        openLogFile('a.log', cwd).close();

        expect(fs.readFileSync(path.join(cwd, 'a.log'), 'utf8')).toBe('');
    });

    test('a folder that does not exist is a CommandError that says how to fix it', () => {
        const cwd = folders.make('artemis-log-');

        expect(() => openLogFile(path.join('missing', 'a.log'), cwd)).toThrow(
            expect.objectContaining({ hint: LOG_FILE_HINT })
        );
    });

    test('writing after close does nothing and does not throw', () => {
        const cwd = folders.make('artemis-log-');
        const log = openLogFile('a.log', cwd);

        log.close();

        expect(() => log.write('late\n')).not.toThrow();
    });

    test('closing twice is harmless', () => {
        const cwd = folders.make('artemis-log-');
        const log = openLogFile('a.log', cwd);

        log.close();

        expect(() => log.close()).not.toThrow();
    });
});

describe('openLogFile: batched writes', () => {
    test('a line waiting is written after the flush delay, without a close', async () => {
        const cwd = folders.make('artemis-log-');
        const log = openLogFile('a.log', cwd);

        log.write('waiting\n');
        await new Promise((resolve) => setTimeout(resolve, FLUSH_WAIT_MS));

        expect(fs.readFileSync(path.join(cwd, 'a.log'), 'utf8')).toBe('waiting\n');

        log.close();
    });

    test('a big write goes out at once, and every line arrives in order', () => {
        const cwd = folders.make('artemis-log-');
        const log = openLogFile('a.log', cwd);
        const line = `${'x'.repeat(LINE_CHARS)}\n`;
        const count = Math.ceil(LOG_FLUSH_BYTES / line.length) + EXTRA_LINES;

        Array.from({ length: count }, () => line).forEach((chunk) => log.write(chunk));
        log.close();

        expect(fs.readFileSync(path.join(cwd, 'a.log'), 'utf8')).toBe(line.repeat(count));
    });
});

describe('openLogFile: a write that fails', () => {
    const fullDisk = (): void => {
        vi.spyOn(fs, 'writeSync').mockImplementation(() => {
            throw new Error('ENOSPC: no space left on device');
        });
    };

    test('does not throw from close, and says why the log is incomplete', () => {
        const log = openLogFile('a.log', folders.make('artemis-log-'));

        fullDisk();
        log.write('lost\n');
        log.close();

        expect(log.failure()).toMatch(/ENOSPC/);
    });

    test('does not crash the flush timer', async () => {
        const log = openLogFile('a.log', folders.make('artemis-log-'));

        fullDisk();
        log.write('lost\n');
        await new Promise((resolve) => setTimeout(resolve, FLUSH_WAIT_MS));

        expect(log.failure()).toMatch(/ENOSPC/);

        log.close();
    });

    test('a log that never failed reports nothing', () => {
        const log = openLogFile('a.log', folders.make('artemis-log-'));

        log.write('fine\n');
        log.close();

        expect(log.failure()).toBeUndefined();
    });
});
