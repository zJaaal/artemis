import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { EXIT_CODE } from '../constants.js';
import type { AuditLine } from '../models.js';
import { art, envelope } from '../test/art.js';
import { TOPIC_DEFAULTS_FIXTURE_DIR } from '../test/constants.js';
import { createTempFolders } from '../test/temp.js';

const folders = createTempFolders();

afterEach(() => folders.cleanUp());

const call = (...argv: string[]) => art(argv, { commandsDir: TOPIC_DEFAULTS_FIXTURE_DIR });

describe('a typed call of a topic with a default', () => {
    test('the topic alone runs the default command with no arguments', async () => {
        expect(envelope(await call('db', '--json'))).toEqual({
            ok: true,
            command: 'db status',
            result: { args: {}, flags: {} }
        });
    });

    test('words and flags after the topic are the default command’s', async () => {
        expect(envelope(await call('db', 'foo', 'bar', '--verbose', '--json')).result).toEqual({
            args: { first: 'foo', second: 'bar' },
            flags: { verbose: true }
        });
    });

    test('a short argument is not a typo of a short command', async () => {
        expect(envelope(await call('db', '5', '--json'))).toMatchObject({
            command: 'db status',
            result: { args: { first: '5' } }
        });
    });

    test('a topic alias reaches the default too', async () => {
        expect(envelope(await call('data', '--json')).command).toBe('db status');
    });

    test('topic:command through an alias names the command', async () => {
        expect(envelope(await call('data:status', '--json')).command).toBe('db status');
    });

    test('global flags before and after the topic go to the default command', async () => {
        expect(envelope(await call('--json', 'db', '-y')).command).toBe('db status');
    });

    test('help as a word before another reaches the default', async () => {
        expect(envelope(await call('db', 'help', 'foo', '--json')).result).toMatchObject({
            args: { first: 'help', second: 'foo' }
        });
    });

    test('help after another word reaches the default', async () => {
        expect(envelope(await call('db', 'foo', 'help', '--json')).result).toMatchObject({
            args: { first: 'foo', second: 'help' }
        });
    });

    test.each([
        { name: 'the name of a command', word: 'reset' },
        { name: 'the help flag', word: '--help' }
    ])('$name after -- is an argument of the default', async ({ word }) => {
        expect(envelope(await call('db', '--json', '--', word))).toMatchObject({
            command: 'db status',
            result: { args: { first: word } }
        });
    });

    test('an argument the default does not take is a usage error', async () => {
        const result = await call('db', 'one', 'two', 'three', '--json');

        expect([result.code, envelope(result).command]).toEqual([EXIT_CODE.USAGE, 'db status']);
    });

    test('a destructive default asks for --yes as usual', async () => {
        const result = await call('cache', '--json');

        expect([result.code, envelope(result).hint]).toEqual([
            EXIT_CODE.FAILED,
            expect.stringContaining('Pass --yes to confirm.')
        ]);
    });

    test('a destructive default takes --dry-run', async () => {
        expect(envelope(await call('cache', '--dry-run', '--yes', '--json'))).toMatchObject({
            command: 'cache clear',
            dryRun: true,
            plan: ['remove the cache folder']
        });
    });

    test('a destructive default takes --log', async () => {
        const log = path.join(folders.make('artemis-topic-'), 'run.log');

        await call('cache', '--yes', `--log=${log}`);

        expect(fs.readFileSync(log, 'utf8')).toContain('cache');
    });

    test('the audit line names the default command', async () => {
        const auditFile = path.join(folders.make('artemis-topic-'), 'audit.jsonl');

        await art(['data', 'foo'], { commandsDir: TOPIC_DEFAULTS_FIXTURE_DIR, auditFile });

        expect(JSON.parse(fs.readFileSync(auditFile, 'utf8')) as AuditLine).toMatchObject({
            command: 'db status',
            argv: ['foo']
        });
    });
});

describe('the typo guard', () => {
    test('a word close to a command of the topic is unknown, with that command suggested', async () => {
        const result = await call('db', 'rset', '--json');

        expect(envelope(result)).toEqual({
            ok: false,
            command: null,
            error: 'Unknown command "db rset".',
            hint: 'Did you mean "db reset"?'
        });
    });

    test('an exact command after a global flag says where flags go', async () => {
        const result = await call('db', '--json', 'reset');

        expect([result.code, envelope(result).hint]).toEqual([
            EXIT_CODE.USAGE,
            'Flags go after the command: art db reset <flags>'
        ]);
    });

    test.each([
        { name: 'a sub-topic of the topic', argv: ['db', 'sed'], hint: 'db seed' },
        { name: 'a word followed by help', argv: ['db', 'rset', 'help'], hint: 'db reset' },
        { name: 'a word with --help', argv: ['db', 'rset', '--help'], hint: 'db reset' },
        { name: 'a word after a global flag', argv: ['db', '-y', 'rset'], hint: 'db reset' },
        { name: 'a topic alias', argv: ['data', 'rset'], hint: 'db reset' }
    ])('$name is guarded', async ({ argv, hint }) => {
        const result = await call(...argv, '--json');

        expect([result.code, envelope(result).hint]).toEqual([
            EXIT_CODE.USAGE,
            `Did you mean "${hint}"?`
        ]);
    });
});

describe('help of a topic with a default', () => {
    test.each([
        { name: 'db --help', argv: ['db', '--help'] },
        { name: '--help db', argv: ['--help', 'db'] },
        { name: 'db --json -h', argv: ['db', '--json', '-h'] },
        { name: 'db help', argv: ['db', 'help'] },
        { name: 'db help --json', argv: ['db', 'help', '--json'] },
        { name: 'help db', argv: ['help', 'db'] },
        { name: 'data --help', argv: ['data', '--help'] }
    ])('$name shows the topic', async ({ argv }) => {
        expect((await call(...argv)).out).toContain('db reset');
    });

    test('--help after a word shows the default command', async () => {
        expect((await call('db', 'foo', '--help')).out).toContain('Usage  art db status');
    });

    test('help of a word under the topic is still unknown', async () => {
        const result = await call('help', 'db', 'foo');

        expect([result.code, result.err]).toEqual([
            EXIT_CODE.USAGE,
            expect.stringContaining('Unknown command "db foo"')
        ]);
    });
});

describe('a topic without a default', () => {
    test('an extra word is still an unknown command', async () => {
        const result = await art(['math', 'nope', 'help']);

        expect(result.code).toBe(EXIT_CODE.USAGE);
    });
});
