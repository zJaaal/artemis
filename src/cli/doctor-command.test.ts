import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
    EXIT_CODE,
    HEALTH_PREVIEW_RUNS,
    DOCTOR_STATUS,
    DOCTOR_CHECK,
    LISTING_START_LINE,
    LISTING_END
} from '../constants.js';
import type { DoctorCheck } from '../models.js';
import { RUN_MS } from '../test/constants.js';
import { commandSource, makeProject, writeCommand } from '../test/project.js';
import { createSink } from '../test/sink.js';
import { createTempFolders } from '../test/temp.js';
import type { Envelope } from '../test/models.js';
import {
    DOCTOR_FIX_INDENT,
    LISTING_NONE,
    LISTING_NOT_CHECKED,
    LISTING_OUTDATED_FIX,
    LISTING_UNREADABLE_FIX,
    LISTING_UP_TO_DATE
} from './constants.js';
import { cli } from './index.js';

const folders = createTempFolders();

afterEach(() => folders.cleanUp());

const art = async (argv: string[], cwd: string) => {
    const stdout = createSink();
    const stderr = createSink();

    const code = await cli({
        argv,
        cwd,
        stdout,
        stderr,
        env: {},
        interactive: false,
        color: false
    });

    return { code, out: stdout.text, err: stderr.text };
};

const checksOf = (out: string): DoctorCheck[] => {
    const parsed = JSON.parse(out) as Envelope & { result?: { checks: DoctorCheck[] } };

    return parsed.result?.checks ?? (parsed.checks as DoctorCheck[]);
};

const statusOf = (out: string, id: string): string | undefined =>
    checksOf(out).find((check) => check.id === id)?.status;

const newProject = (
    manifest: Record<string, unknown> = { type: 'module', artemis: {} }
): string => {
    const root = folders.make('artemis-doctor-');

    makeProject(root, { greeting: 'project', manifest });

    return root;
};

/** version, range, installed, project, module, commands, words, listing, state and the history check. */
const HEALTHY_CHECKS = 10;

describe('art doctor: a healthy project', () => {
    test('exits 0', async () => {
        expect((await art(['doctor'], newProject())).code).toBe(EXIT_CODE.OK);
    });

    test('under --json it is one ok envelope with the version and every check', async () => {
        const { out } = await art(['doctor', '--json'], newProject());

        expect(JSON.parse(out)).toMatchObject({
            ok: true,
            command: 'doctor',
            result: { checks: expect.any(Array) }
        });
    });

    test('text mode prints one line per check', async () => {
        const { out } = await art(['doctor'], newProject());

        expect(out.trim().split('\n')).toHaveLength(HEALTHY_CHECKS);
    });
});

describe('art doctor: with only warnings', () => {
    test('a package.json without "type": "module" warns and still exits 0', async () => {
        const root = newProject({});
        const result = await art(['doctor', '--json'], root);

        expect([result.code, statusOf(result.out, DOCTOR_CHECK.MODULE)]).toEqual([
            EXIT_CODE.OK,
            DOCTOR_STATUS.WARN
        ]);
    });

    test('a state document that cannot be read warns, naming the reset', async () => {
        const root = newProject();

        fs.mkdirSync(path.join(root, 'state'));
        fs.writeFileSync(path.join(root, 'state', 'steps.json'), '{ not json');

        const { out } = await art(['doctor', '--json'], root);

        expect(checksOf(out).find((check) => check.id === DOCTOR_CHECK.STATE)?.fix).toBe(
            'art state steps --reset'
        );
    });

    test('a command called doctor is reported as hidden by the words check', async () => {
        const root = newProject();

        fs.writeFileSync(
            path.join(root, 'commands', 'doctor.js'),
            "import { defineCommand } from '@zjaaal/artemis';\nexport default defineCommand({ description: 'mine', run: () => 1 });\n"
        );

        expect(statusOf((await art(['doctor', '--json'], root)).out, DOCTOR_CHECK.WORDS)).toBe(
            DOCTOR_STATUS.WARN
        );
    });
});

describe('art doctor: a command that hides a built-in word through an alias or a folder', () => {
    const command = (aliases: string): string =>
        `import { defineCommand } from '@zjaaal/artemis';\nexport default defineCommand({ description: 'mine', aliases: ${aliases}, run: () => 1 });\n`;

    test('an alias called like a word is reported, naming the command it belongs to', async () => {
        const root = newProject();

        fs.writeFileSync(path.join(root, 'commands', 'check.js'), command("['doctor']"));

        const { out } = await art(['doctor', '--json'], root);

        expect(checksOf(out).find((check) => check.id === DOCTOR_CHECK.WORDS)?.message).toContain(
            '"doctor" (an alias of "check")'
        );
    });

    test('a topic alias called like a word is reported, naming the topic', async () => {
        const root = newProject();

        fs.mkdirSync(path.join(root, 'commands', 'checks'));
        fs.writeFileSync(path.join(root, 'commands', 'checks', 'x.js'), command('[]'));

        fs.writeFileSync(
            path.join(root, 'commands', 'checks', '_topic.js'),
            "import { defineTopic } from '@zjaaal/artemis';\nexport default defineTopic({ aliases: ['doctor'] });\n"
        );

        const { out } = await art(['doctor', '--json'], root);

        expect(checksOf(out).find((check) => check.id === DOCTOR_CHECK.WORDS)?.message).toContain(
            '"doctor" (an alias of topic "checks")'
        );
    });

    test('a topic folder called like a word is reported with a fix that names the folder', async () => {
        const root = newProject();

        fs.mkdirSync(path.join(root, 'commands', 'state'));
        fs.writeFileSync(path.join(root, 'commands', 'state', 'x.js'), command('[]'));

        const { out } = await art(['doctor', '--json'], root);

        expect(checksOf(out).find((check) => check.id === DOCTOR_CHECK.WORDS)?.fix).toContain(
            'Rename the folder'
        );
    });
});

describe('art doctor: with a failure', () => {
    test('a commands folder that is missing fails, exit 1', async () => {
        const root = newProject();

        fs.rmSync(path.join(root, 'commands'), { recursive: true });

        expect((await art(['doctor'], root)).code).toBe(EXIT_CODE.FAILED);
    });

    test('the failing envelope has ok: false, the error, the first fix as hint and every check', async () => {
        const root = newProject();

        fs.rmSync(path.join(root, 'commands'), { recursive: true });

        const failure = JSON.parse((await art(['doctor', '--json'], root)).out);

        expect(failure).toMatchObject({
            ok: false,
            command: 'doctor',
            error: '1 check failed',
            hint: expect.stringContaining('commandsDir'),
            checks: expect.any(Array)
        });
    });

    test('a file that does not load fails the commands check', async () => {
        const root = newProject();

        fs.writeFileSync(path.join(root, 'commands', 'broken.js'), 'export default (');

        expect(statusOf((await art(['doctor', '--json'], root)).out, DOCTOR_CHECK.COMMANDS)).toBe(
            DOCTOR_STATUS.FAIL
        );
    });

    test('in text mode the checks print, then the error and the hint on stderr', async () => {
        const root = newProject();

        fs.rmSync(path.join(root, 'commands'), { recursive: true });

        const result = await art(['doctor'], root);

        expect(result.err).toMatch(/Error: 1 check failed[\s\S]*Hint:/);
    });
});

describe('art doctor: with no project', () => {
    test('the project check fails and the run exits 1', async () => {
        const result = await art(['doctor', '--json'], folders.make('artemis-doctor-'));

        expect([result.code, statusOf(result.out, DOCTOR_CHECK.PROJECT)]).toEqual([
            EXIT_CODE.FAILED,
            DOCTOR_STATUS.FAIL
        ]);
    });

    test('only version, installed and project are reported', async () => {
        const result = await art(['doctor', '--json'], folders.make('artemis-doctor-'));

        expect(checksOf(result.out).map((check) => check.id)).toEqual([
            DOCTOR_CHECK.VERSION,
            DOCTOR_CHECK.INSTALLED,
            DOCTOR_CHECK.PROJECT
        ]);
    });
});

describe('art doctor: the every-run warning', () => {
    test('never prints on doctor, which reports the same facts as checks', async () => {
        const root = newProject({
            type: 'module',
            devDependencies: { '@zjaaal/artemis': '^99.0.0' }
        });

        const result = await art(['doctor'], root);

        expect(result.code).toBe(EXIT_CODE.OK);
        expect(result.err).not.toMatch(/Run art doctor/);
    });

    test('and the range check says so', async () => {
        const root = newProject({
            type: 'module',
            devDependencies: { '@zjaaal/artemis': '^99.0.0' }
        });

        expect(statusOf((await art(['doctor', '--json'], root)).out, DOCTOR_CHECK.RANGE)).toBe(
            DOCTOR_STATUS.WARN
        );
    });
});

describe('art doctor: its flags', () => {
    test('--help prints its usage and exits 0 with no project needed', async () => {
        const result = await art(['doctor', '--help'], folders.make('artemis-doctor-'));

        expect([result.code, result.out]).toEqual([
            EXIT_CODE.OK,
            expect.stringContaining('Usage: doctor')
        ]);
    });

    test('--quiet is accepted', async () => {
        expect((await art(['doctor', '--quiet'], newProject())).code).toBe(EXIT_CODE.OK);
    });

    test('--dry-run is a usage error', async () => {
        expect((await art(['doctor', '--dry-run'], newProject())).code).toBe(EXIT_CODE.USAGE);
    });

    test('--log is a usage error', async () => {
        expect((await art(['doctor', '--log', 'x.log'], newProject())).code).toBe(EXIT_CODE.USAGE);
    });

    test('an argument is a usage error', async () => {
        expect((await art(['doctor', 'now'], newProject())).code).toBe(EXIT_CODE.USAGE);
    });

    test('help --json lists it under builtins', async () => {
        const root = newProject();
        const { out } = await art(['help', '--json'], root);

        expect(
            JSON.parse(out).result.builtins.map((builtin: { id: string }) => builtin.id)
        ).toContain('doctor');
    });

    test('doctor --help --json is its manifest entry', async () => {
        const { out } = await art(['doctor', '--help', '--json'], folders.make('artemis-doctor-'));

        expect(JSON.parse(out)).toMatchObject({
            ok: true,
            command: 'doctor',
            result: { id: 'doctor' }
        });
    });
});

describe('art doctor: the health of the commands, from the audit trail', () => {
    const NOW = Date.parse('2026-11-13T12:00:00.000Z');

    const runDoctor = async (root: string) => {
        const stdout = createSink();

        await cli({
            argv: ['doctor', '--json'],
            cwd: root,
            stdout,
            stderr: createSink(),
            env: {},
            interactive: false,
            color: false,
            audit: { now: () => NOW }
        });

        return stdout.text;
    };

    const writeTrail = (root: string, lines: object[]): void => {
        const file = path.join(root, 'state', 'audit.jsonl');

        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);
    };

    const failedRun = {
        time: '2026-11-12T12:00:00.000Z',
        command: 'hello',
        argv: [],
        ran: true,
        dryRun: false,
        yes: false,
        exitCode: EXIT_CODE.FAILED,
        ms: RUN_MS
    };

    test('no audit file is an ok "no history yet"', async () => {
        const out = await runDoctor(newProject());

        expect(checksOf(out).find((check) => check.id === DOCTOR_CHECK.HISTORY)).toMatchObject({
            status: DOCTOR_STATUS.OK,
            message: 'no history yet'
        });
    });

    test('three failed runs of a command that exists is a warning, and doctor still exits 0', async () => {
        const root = newProject();

        writeTrail(root, [failedRun, failedRun, failedRun]);

        const result = await art(['doctor', '--json'], root);

        expect([result.code, statusOf(result.out, DOCTOR_CHECK.HISTORY_FAILING)]).toEqual([
            EXIT_CODE.OK,
            DOCTOR_STATUS.WARN
        ]);
    });

    test('runs of a command that no longer exists produce nothing', async () => {
        const root = newProject();
        const gone = { ...failedRun, command: 'removed' };

        writeTrail(root, [gone, gone, gone]);

        expect(statusOf(await runDoctor(root), DOCTOR_CHECK.HISTORY_FAILING)).toBeUndefined();
    });

    test('a run older than 60 days is stale, by the injected clock', async () => {
        const root = newProject();

        writeTrail(root, [
            { ...failedRun, exitCode: EXIT_CODE.OK, time: '2026-01-01T00:00:00.000Z' }
        ]);

        expect(statusOf(await runDoctor(root), DOCTOR_CHECK.HISTORY_STALE)).toBe(
            DOCTOR_STATUS.WARN
        );
    });

    test('a line that is not JSON does not break doctor', async () => {
        const root = newProject();
        const file = path.join(root, 'state', 'audit.jsonl');

        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, 'garbage\n');

        expect(statusOf(await runDoctor(root), DOCTOR_CHECK.HISTORY)).toBe(DOCTOR_STATUS.OK);
    });

    test('a command called history is reported as hidden by the words check', async () => {
        const root = newProject();

        fs.writeFileSync(path.join(root, 'commands', 'history.js'), 'export default 1;\n');

        expect(statusOf((await art(['doctor', '--json'], root)).out, DOCTOR_CHECK.WORDS)).toBe(
            DOCTOR_STATUS.WARN
        );
    });
});

describe('art doctor: a command that is destructive by call', () => {
    const dryRun = {
        time: '2026-11-12T12:00:00.000Z',
        command: 'start',
        argv: [],
        ran: true,
        dryRun: true,
        yes: false,
        exitCode: EXIT_CODE.OK,
        ms: RUN_MS
    };

    test('counts as destructive: only ever previewed is reported', async () => {
        const root = newProject();
        const file = path.join(root, 'state', 'audit.jsonl');

        writeCommand(
            path.join(root, 'commands'),
            'start',
            commandSource(
                "destructive: ({ flags }) => !flags.keep, flags: { keep: { type: 'boolean' } }, dryRun: true"
            )
        );

        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${JSON.stringify(dryRun)}\n`.repeat(HEALTH_PREVIEW_RUNS));

        expect(
            statusOf((await art(['doctor', '--json'], root)).out, DOCTOR_CHECK.HISTORY_PREVIEWED)
        ).toBe(DOCTOR_STATUS.WARN);
    });
});

describe('art doctor: a fix with one line per command', () => {
    const failed = (command: string) => ({
        time: '2026-11-12T12:00:00.000Z',
        command,
        argv: [],
        ran: true,
        dryRun: false,
        yes: false,
        exitCode: EXIT_CODE.FAILED,
        ms: RUN_MS
    });

    const projectWithTwoFailing = (): string => {
        const root = newProject();

        fs.writeFileSync(
            path.join(root, 'commands', 'other.js'),
            "import { defineCommand } from '@zjaaal/artemis';\nexport default defineCommand({ description: 'Other', run: () => ({}) });\n"
        );

        const file = path.join(root, 'state', 'audit.jsonl');
        const lines = ['hello', 'other'].flatMap((id) => [failed(id), failed(id), failed(id)]);

        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);

        return root;
    };

    test('text prints each fix on its own indented line', async () => {
        const { out } = await art(['doctor'], projectWithTwoFailing());

        expect(out).toContain(
            `${DOCTOR_FIX_INDENT}fix: hello: Run art history hello to see the errors.\n${DOCTOR_FIX_INDENT}other: Run art history other to see the errors.`
        );
    });

    test('--json holds the lines separated by a newline', async () => {
        const { out } = await art(['doctor', '--json'], projectWithTwoFailing());

        expect(checksOf(out).find((check) => check.id === DOCTOR_CHECK.HISTORY_FAILING)?.fix).toBe(
            'hello: Run art history hello to see the errors.\nother: Run art history other to see the errors.'
        );
    });
});

describe('art doctor: the listing check', () => {
    const listingOf = async (cwd: string) =>
        checksOf((await art(['doctor', '--json'], cwd)).out).find(
            (check) => check.id === DOCTOR_CHECK.LISTING
        );

    const listedProject = async (): Promise<string> => {
        const root = newProject();

        fs.writeFileSync(path.join(root, 'AGENTS.md'), `${LISTING_START_LINE}\n${LISTING_END}\n`);

        await art(['new', 'listed', '--description', 'x'], root);

        return root;
    };

    const addCommand = (root: string): void =>
        writeCommand(path.join(root, 'commands'), 'added', commandSource('aliases: []'));

    test('is ok and not checked when there is no commands folder', async () => {
        const root = newProject();

        fs.rmSync(path.join(root, 'commands'), { recursive: true });

        expect(await listingOf(root)).toMatchObject({
            status: DOCTOR_STATUS.OK,
            message: LISTING_NOT_CHECKED
        });
    });

    test('is not checked with a bad "artemis" key', async () => {
        const root = newProject({ type: 'module', artemis: { commandsDir: 1 } });

        expect((await listingOf(root))?.message).toBe(LISTING_NOT_CHECKED);
    });

    test('says there is no listing', async () => {
        expect((await listingOf(newProject()))?.message).toBe(LISTING_NONE);
    });

    test('says it is up to date', async () => {
        expect((await listingOf(await listedProject()))?.message).toBe(LISTING_UP_TO_DATE);
    });

    test('warns that it is out of date', async () => {
        const root = await listedProject();

        addCommand(root);

        expect(await listingOf(root)).toMatchObject({
            status: DOCTOR_STATUS.WARN,
            message: 'The command listing in AGENTS.md is out of date.',
            fix: LISTING_OUTDATED_FIX
        });
    });

    test('an out of date listing does not make doctor fail', async () => {
        const root = await listedProject();

        addCommand(root);

        expect((await art(['doctor'], root)).code).toBe(EXIT_CODE.OK);
    });

    test('warns about a block with no end marker', async () => {
        const root = newProject();

        fs.writeFileSync(path.join(root, 'AGENTS.md'), `${LISTING_START_LINE}\n`);

        expect(await listingOf(root)).toMatchObject({
            status: DOCTOR_STATUS.WARN,
            message: 'The command listing in AGENTS.md has no end marker.'
        });
    });

    test('warns about an AGENTS.md that cannot be read', async () => {
        const root = newProject();

        fs.mkdirSync(path.join(root, 'AGENTS.md'));

        expect(await listingOf(root)).toMatchObject({
            status: DOCTOR_STATUS.WARN,
            message: expect.stringMatching(/^Cannot read AGENTS\.md: /),
            fix: LISTING_UNREADABLE_FIX
        });
    });

    test('gives two files in different states a sentence each', async () => {
        const root = await listedProject();

        addCommand(root);
        fs.writeFileSync(path.join(root, 'CLAUDE.md'), `${LISTING_START_LINE}\n`);

        expect((await listingOf(root))?.message).toBe(
            'The command listing in AGENTS.md is out of date; The command listing in CLAUDE.md has no end marker.'
        );
    });

    test('from a subfolder checks the files of the project root', async () => {
        const root = await listedProject();
        const deep = path.join(root, 'src');

        fs.mkdirSync(deep);
        addCommand(root);

        expect((await listingOf(deep))?.status).toBe(DOCTOR_STATUS.WARN);
    });
});
