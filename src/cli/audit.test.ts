import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
    AUDIT_FILE_NAME,
    AUDIT_MAX_BYTES,
    AUDIT_ROTATED_FILE_NAME,
    EXIT_CODE
} from '../constants.js';
import type { AuditEdges, AuditLine } from '../models.js';
import { commandSource, makeAuditProject, writeCommand } from '../test/project.js';
import { createSink } from '../test/sink.js';
import { createTempFolders } from '../test/temp.js';
import { cli } from './index.js';

const folders = createTempFolders();

afterEach(() => folders.cleanUp());

const START = Date.parse('2026-11-13T10:02:11.391Z');
const COMMAND_MS = 250;

/** The ids a run hands out, in the order its commands start. */
const FIRST_ID = 'aaaaaaaa';
const SECOND_ID = 'bbbbbbbb';
const THIRD_ID = 'cccccccc';

const listedIds = (): (() => string) => {
    const ids = [FIRST_ID, SECOND_ID, THIRD_ID];

    return () => ids.shift() ?? '';
};

/** A command that does what `body` says, in an async `run({ ctx })`. */
const writeCaller = (root: string, name: string, body: string, fields = ''): void =>
    writeCommand(
        path.join(root, 'commands'),
        name,
        `import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Invokes other commands',
    ${fields}
    run: async ({ ctx }) => {
        ${body}
    }
});
`
    );

/** A clock that says START the first time and START + COMMAND_MS after: a run lasts exactly that. */
const steppedClock = (): (() => number) => {
    const calls: number[] = [];

    return () => {
        calls.push(calls.length);

        return START + (calls.length > 1 ? COMMAND_MS : 0);
    };
};

const art = async (
    argv: string[],
    cwd: string,
    audit?: Partial<AuditEdges>,
    env: NodeJS.ProcessEnv = {}
) => {
    const stdout = createSink();
    const stderr = createSink();

    const code = await cli({
        argv,
        cwd,
        stdout,
        stderr,
        env,
        interactive: false,
        color: false,
        audit: { now: steppedClock(), newRunId: listedIds(), ...audit }
    });

    return { code, out: stdout.text, err: stderr.text };
};

const projectRoot = (manifest: Record<string, unknown> = {}): string => {
    const root = folders.make('artemis-audit-');

    return makeAuditProject(root, manifest);
};

const trailOf = (root: string, name = AUDIT_FILE_NAME): AuditLine[] => {
    const file = path.join(root, 'state', name);

    return fs.existsSync(file)
        ? fs
              .readFileSync(file, 'utf8')
              .split('\n')
              .filter(Boolean)
              .map((line) => JSON.parse(line) as AuditLine)
        : [];
};

describe('the audit trail: one line per run of a project command', () => {
    test('a successful run has every field', async () => {
        const root = projectRoot();

        await art(['greet', 'ana', '--json'], root);

        expect(trailOf(root)).toEqual([
            {
                time: '2026-11-13T10:02:11.391Z',
                command: 'greet',
                argv: ['ana'],
                ran: true,
                dryRun: false,
                yes: false,
                exitCode: EXIT_CODE.OK,
                ms: COMMAND_MS
            }
        ]);
    });

    test('an alias is recorded as the id of its command', async () => {
        const root = projectRoot();

        await art(['hi', '--json'], root);

        expect(trailOf(root)[0]?.command).toBe('greet');
    });

    test('argv is what followed the command, without any global flag or the value of --log', async () => {
        const root = projectRoot();

        await art(['--json', 'greet', 'ana', '--log', 'x.log', '-y', '--quiet'], root);

        expect(trailOf(root)[0]).toMatchObject({ argv: ['ana'], yes: true });
    });

    test('argv keeps -- and what follows it, even a flag-looking word', async () => {
        const root = projectRoot();

        await art(['greet', '--json', '--', '--json'], root);

        expect(trailOf(root)[0]?.argv).toEqual(['--', '--json']);
    });

    test('a failure has the exit code and the error message', async () => {
        const root = projectRoot();

        await art(['boom', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({
            ran: true,
            exitCode: EXIT_CODE.FAILED,
            error: 'it failed'
        });
    });

    test('a dry run has the plan and dryRun true', async () => {
        const root = projectRoot();

        await art(['db', 'reset', '--dry-run', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({
            command: 'db reset',
            ran: true,
            dryRun: true,
            plan: ['delete .data/db.json']
        });
    });

    test('a run that is not a dry run has no plan key', async () => {
        const root = projectRoot();

        await art(['db', 'reset', '--yes', '--json'], root);

        expect(trailOf(root)[0]).not.toHaveProperty('plan');
    });

    test('a success has no error key', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root);

        expect(trailOf(root)[0]).not.toHaveProperty('error');
    });

    test('a usage error is recorded with ran false and exit 2', async () => {
        const root = projectRoot();

        await art(['greet', '--bogus', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({
            command: 'greet',
            ran: false,
            exitCode: EXIT_CODE.USAGE,
            error: expect.stringContaining('--bogus')
        });
    });

    test('a refused confirmation (no --yes, nobody to answer) is ran false, exit 1', async () => {
        const root = projectRoot();

        await art(['db', 'reset', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ ran: false, exitCode: EXIT_CODE.FAILED });
    });

    test('--dry-run on a command that does not support it is a recorded usage error', async () => {
        const root = projectRoot();

        await art(['greet', '--dry-run', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({
            ran: false,
            dryRun: true,
            exitCode: EXIT_CODE.USAGE
        });
    });

    test('several runs are several lines, in order', async () => {
        const root = projectRoot();

        await art(['greet', 'a', '--json'], root);
        await art(['greet', 'b', '--json'], root);

        expect(trailOf(root).map((line) => line.argv)).toEqual([['a'], ['b']]);
    });
});

describe('the audit trail: who ran it', () => {
    test('a declared actor is on the line, after the command', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root, undefined, { ARTEMIS_ACTOR: 'hefesto' });

        expect(Object.entries(trailOf(root)[0] ?? {}).slice(1, 3)).toEqual([
            ['command', 'greet'],
            ['by', 'hefesto']
        ]);
    });

    test('a guessed actor is marked', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root, undefined, { CLAUDECODE: '1' });

        expect(trailOf(root)[0]).toMatchObject({ by: 'claude-code', byGuessed: true });
    });

    test('a detected agent confirms nothing: a destructive command is still refused', async () => {
        const root = projectRoot();

        await art(['db', 'reset', '--json'], root, undefined, { CLAUDECODE: '1' });

        expect(trailOf(root)[0]).toMatchObject({
            ran: false,
            yes: false,
            exitCode: EXIT_CODE.FAILED,
            by: 'claude-code'
        });
    });

    test('a usage error carries the actor too', async () => {
        const root = projectRoot();

        await art(['greet', '--bogus', '--json'], root, undefined, { ARTEMIS_ACTOR: 'hefesto' });

        expect(trailOf(root)[0]).toMatchObject({ ran: false, by: 'hefesto' });
    });
});

describe('the audit trail: the session', () => {
    test('is on the line when the agent has one', async () => {
        const root = projectRoot();
        const env = { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's-1' };

        await art(['greet', '--json'], root, undefined, env);

        expect(trailOf(root)[0]?.session).toBe('s-1');
    });

    test('a declared session is on the line with no actor', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root, undefined, { ARTEMIS_SESSION: 'job-7' });

        expect([trailOf(root)[0]?.session, trailOf(root)[0]?.by]).toEqual(['job-7', undefined]);
    });

    test('history --session finds a run that has a session and no actor', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root, undefined, { ARTEMIS_SESSION: 'job-7' });
        await art(['greet', '--json'], root);

        const result = await art(['history', '--session', 'job-7', '--json'], root);

        expect(JSON.parse(result.out).result.entries).toMatchObject([{ session: 'job-7' }]);
    });

    test('no other variable of the environment reaches the line', async () => {
        const root = projectRoot();
        const env = { CLAUDECODE: '1', GITHUB_TOKEN: 'ghp_not_for_the_trail' };

        await art(['greet', '--json'], root, undefined, env);

        expect(JSON.stringify(trailOf(root))).not.toContain('ghp_not_for_the_trail');
    });
});

describe('the audit trail: flags the parser reads', () => {
    const grouped = (): string => {
        const root = projectRoot();

        writeCommand(
            path.join(root, 'commands'),
            'ship',
            commandSource(
                "flags: { force: { type: 'boolean', short: 'f' }, name: { type: 'string', short: 'n' } }"
            )
        );

        return root;
    };

    test('a grouped short flag (-fy) is yes: true, as the run saw it', async () => {
        const root = grouped();

        await art(['ship', '-fy', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ yes: true, argv: ['-fy'] });
    });

    test('a grouped short flag does not turn yes on when it is not there (-f)', async () => {
        const root = grouped();

        await art(['ship', '-f', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ yes: false });
    });

    test('a string flag whose value spells global letters keeps its word (-nyes)', async () => {
        const root = grouped();

        await art(['ship', '-nyes', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ yes: false, argv: ['-nyes'] });
    });

    test('a group with a value that spells global letters keeps its word (-fnhey)', async () => {
        const root = grouped();

        await art(['ship', '-fnhey', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ yes: false, argv: ['-fnhey'] });
    });

    test('--log and its value are not in argv, nor is -y', async () => {
        const root = grouped();

        await art(['ship', '--log', 'x.log', '-y', '--json', 'target'], root);

        expect(trailOf(root)[0]).toMatchObject({ argv: ['target'], yes: true });
    });

    test('a usage error drops only whole global words and never touches a group', async () => {
        const root = grouped();

        await art(['ship', '-fy', '--bogus', '--yes', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ ran: false, argv: ['-fy', '--bogus'] });
    });

    test('a usage error falls back to the words typed', async () => {
        const root = grouped();

        await art(['ship', '--bogus', '--yes', '--dry-run', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ ran: false, yes: true, dryRun: true });
    });
});

describe('the audit trail: what is not recorded', () => {
    test.each([
        ['--help on a command', ['greet', '--help']],
        ['help itself', ['help']],
        ['help --json --brief', ['help', '--json', '--brief']],
        ['a topic', ['db']],
        ['a built-in word', ['doctor', '--json']],
        ['an unknown command', ['nope', '--json']]
    ])('%s', async (_name, argv) => {
        const root = projectRoot();

        await art(argv, root);

        expect(trailOf(root)).toEqual([]);
    });
});

describe('the audit trail: invoked commands', () => {
    test('a command run through ctx.invoke has its own line, linked to its caller', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "return ctx.invoke('greet', ['x']);");

        await art(['both', '--json'], root);

        expect(trailOf(root)).toMatchObject([
            { command: 'greet', argv: ['x'], ran: true, parent: FIRST_ID },
            { command: 'both', id: FIRST_ID }
        ]);
    });

    test('each invoke is one line, all of them under the same caller', async () => {
        const root = projectRoot();

        writeCaller(
            root,
            'both',
            "await ctx.invoke('greet', ['a']); await ctx.invoke('greet', ['b']);"
        );

        await art(['both', '--json'], root);

        expect(trailOf(root).map((line) => [line.argv, line.parent])).toEqual([
            [['a'], FIRST_ID],
            [['b'], FIRST_ID],
            [[], undefined]
        ]);
    });

    test('a run that invoked nothing has no id', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root);

        expect(trailOf(root)[0]).not.toHaveProperty('id');
    });

    test('a chained invoke points at its inner caller, which has its own id', async () => {
        const root = projectRoot();

        writeCaller(root, 'middle', "return ctx.invoke('greet');");
        writeCaller(root, 'outer', "return ctx.invoke('middle');");

        await art(['outer', '--json'], root);

        expect(trailOf(root).map(({ command, id, parent }) => [command, id, parent])).toEqual([
            ['greet', undefined, SECOND_ID],
            ['middle', SECOND_ID, FIRST_ID],
            ['outer', FIRST_ID, undefined]
        ]);
    });

    test('the words of the invoke are kept without the global flags', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "return ctx.invoke('greet', ['x', '--quiet']);");

        await art(['both', '--json'], root);

        expect(trailOf(root)[0]?.argv).toEqual(['x']);
    });

    test('an invoked dry run carries its own steps, and the caller keeps all of them', async () => {
        const root = projectRoot();

        writeCaller(
            root,
            'plans',
            "ctx.plan('first'); await ctx.invoke('db reset');",
            'dryRun: true,'
        );

        await art(['plans', '--dry-run', '--json'], root);

        expect(trailOf(root).map((line) => [line.dryRun, line.plan])).toEqual([
            [true, ['delete .data/db.json']],
            [true, ['first', 'delete .data/db.json']]
        ]);
    });

    test('concurrent invoked dry runs keep their own plans, and the caller has them as made', async () => {
        const root = projectRoot();

        const twoSteps = (name: string): void =>
            writeCaller(
                root,
                name,
                `ctx.plan('${name} 1'); await null; ctx.plan('${name} 2');`,
                'dryRun: true,'
            );

        twoSteps('one');
        twoSteps('two');

        writeCaller(
            root,
            'both',
            "await Promise.all([ctx.invoke('one'), ctx.invoke('two')]);",
            'dryRun: true,'
        );

        await art(['both', '--dry-run', '--json'], root);

        expect(trailOf(root).map((line) => [line.command, line.plan])).toEqual([
            ['one', ['one 1', 'one 2']],
            ['two', ['two 1', 'two 2']],
            ['both', ['one 1', 'two 1', 'one 2', 'two 2']]
        ]);
    });

    test('an invoked refusal has ran false', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "return ctx.invoke('db reset');");

        await art(['both', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({
            command: 'db reset',
            ran: false,
            exitCode: EXIT_CODE.FAILED,
            parent: FIRST_ID
        });
    });

    test('an invoked failure has its exit code and its error', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "return ctx.invoke('boom');");

        await art(['both', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({
            command: 'boom',
            ran: true,
            exitCode: EXIT_CODE.FAILED,
            error: 'it failed'
        });
    });

    test('an invoked command inherits yes', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "return ctx.invoke('db reset');");

        await art(['both', '--yes', '--json'], root);

        expect(trailOf(root)[0]).toMatchObject({ command: 'db reset', yes: true, ran: true });
    });

    test('an invoked line carries the actor of the run', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "return ctx.invoke('greet');");

        await art(['both', '--json'], root, undefined, { ARTEMIS_ACTOR: 'hefesto' });

        expect(trailOf(root).map((line) => line.by)).toEqual(['hefesto', 'hefesto']);
    });

    test.each([
        { name: 'a bad argument', invoke: "ctx.invoke('greet', ['--bogus'])" },
        { name: 'an unknown command', invoke: "ctx.invoke('nope')" },
        { name: '--help', invoke: "ctx.invoke('greet', ['--help'])" },
        { name: '--dry-run it does not support', invoke: "ctx.invoke('greet', ['--dry-run'])" }
    ])('an invoke that fails before it starts has no line: $name', async ({ invoke }) => {
        const root = projectRoot();

        writeCaller(root, 'both', `return ${invoke};`);

        await art(['both', '--json'], root);

        expect(trailOf(root).map((line) => [line.command, line.id])).toEqual([['both', undefined]]);
    });

    test('an invoked line is written when its invoke ends, before the result is printed', async () => {
        const root = projectRoot();
        const order: string[] = [];

        writeCaller(root, 'both', "await ctx.invoke('greet');");

        await cli({
            argv: ['both', '--json'],
            cwd: root,
            stdout: { write: () => order.push('stdout') },
            stderr: createSink(),
            env: {},
            interactive: false,
            color: false,
            audit: { append: () => order.push('audit') }
        });

        expect(order).toEqual(['audit', 'stdout', 'audit']);
    });
});

describe('the audit trail: settings', () => {
    test('"audit": false turns it off', async () => {
        const root = projectRoot({ artemis: { audit: false } });

        await art(['greet', '--json'], root);

        expect(trailOf(root)).toEqual([]);
    });

    test('"audit": true records', async () => {
        const root = projectRoot({ artemis: { audit: true } });

        await art(['greet', '--json'], root);

        expect(trailOf(root)).toHaveLength(1);
    });

    test('a value that is not a boolean is a configuration error naming the key', async () => {
        const root = projectRoot({ artemis: { audit: 'no' } });
        const result = await art(['greet', '--json'], root);

        expect(JSON.parse(result.out)).toMatchObject({
            ok: false,
            error: expect.stringContaining('"artemis".audit must be true or false')
        });
    });

    test('it is written under the stateDir of the project', async () => {
        const root = projectRoot({ artemis: { stateDir: 'data/state' } });

        await art(['greet', '--json'], root);

        expect(fs.existsSync(path.join(root, 'data', 'state', AUDIT_FILE_NAME))).toBe(true);
    });
});

describe('the audit trail: a published tool does not audit', () => {
    test('cli({ root }) writes nothing', async () => {
        const root = projectRoot({ bin: { tool: 'bin/tool.js' } });

        fs.mkdirSync(path.join(root, 'bin'));
        fs.writeFileSync(path.join(root, 'bin', 'tool.js'), '');

        const code = await cli({
            argv: ['greet', '--json'],
            root: path.join(root, 'bin', 'tool.js'),
            stdout: createSink(),
            stderr: createSink(),
            env: {},
            interactive: false,
            color: false
        });

        expect([code, trailOf(root)]).toEqual([EXIT_CODE.OK, []]);
    });
});

describe('the audit trail: rotation and failed writes', () => {
    test('a file past the limit is renamed to audit.1.jsonl and a new one starts', async () => {
        const root = projectRoot();
        const file = path.join(root, 'state', AUDIT_FILE_NAME);

        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${'x'.repeat(AUDIT_MAX_BYTES + 1)}\n`);

        await art(['greet', '--json'], root);

        expect([
            trailOf(root).length,
            fs.existsSync(path.join(root, 'state', AUDIT_ROTATED_FILE_NAME))
        ]).toEqual([1, true]);
    });

    test('an older audit.1.jsonl is replaced', async () => {
        const root = projectRoot();
        const folder = path.join(root, 'state');

        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, AUDIT_ROTATED_FILE_NAME), 'old\n');

        fs.writeFileSync(
            path.join(folder, AUDIT_FILE_NAME),
            `${'y'.repeat(AUDIT_MAX_BYTES + 1)}\n`
        );

        await art(['greet', '--json'], root);

        expect(fs.readFileSync(path.join(folder, AUDIT_ROTATED_FILE_NAME), 'utf8')).toMatch(/^y+/);
    });

    test('a file at the limit is not rotated yet', async () => {
        const root = projectRoot();
        const folder = path.join(root, 'state');

        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, AUDIT_FILE_NAME), 'z'.repeat(AUDIT_MAX_BYTES));

        await art(['greet', '--json'], root);

        expect(fs.existsSync(path.join(folder, AUDIT_ROTATED_FILE_NAME))).toBe(false);
    });

    const failing: Partial<AuditEdges> = {
        append: () => {
            throw new Error('disk full');
        }
    };

    test('a failed write warns on stderr and keeps the exit code and the envelope', async () => {
        const root = projectRoot();
        const result = await art(['greet', '--json'], root, failing);

        expect([result.code, JSON.parse(result.out).ok, result.err]).toEqual([
            EXIT_CODE.OK,
            true,
            expect.stringContaining('could not write the audit trail')
        ]);
    });

    test('--quiet hides the warning', async () => {
        const root = projectRoot();

        expect((await art(['greet', '--json', '--quiet'], root, failing)).err).toBe('');
    });

    test('a failed write does not turn a failure into another exit code', async () => {
        const root = projectRoot();

        expect((await art(['boom', '--json'], root, failing)).code).toBe(EXIT_CODE.FAILED);
    });

    test('a run with several lines that all fail to be written warns once', async () => {
        const root = projectRoot();

        writeCaller(root, 'both', "await ctx.invoke('greet'); await ctx.invoke('greet');");

        const result = await art(['both', '--json'], root, failing);

        expect(result.err.split('could not write the audit trail')).toHaveLength(2);
    });

    test('the line is written after the envelope is printed', async () => {
        const root = projectRoot();
        const order: string[] = [];
        const stdout = { write: () => order.push('stdout') };

        await cli({
            argv: ['greet', '--json'],
            cwd: root,
            stdout,
            stderr: createSink(),
            env: {},
            interactive: false,
            color: false,
            audit: { append: () => order.push('audit') }
        });

        expect(order).toEqual(['stdout', 'audit']);
    });
});

describe('art state ignores the audit files', () => {
    test('they are not documents', async () => {
        const root = projectRoot();

        await art(['greet', '--json'], root);

        const result = await art(['state', '--json'], root);

        expect(JSON.parse(result.out).result.documents).toEqual([]);
    });
});
