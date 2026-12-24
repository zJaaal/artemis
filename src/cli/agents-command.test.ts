import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
    DOCTOR_CHECK,
    EXIT_CODE,
    LISTING_END,
    LISTING_START,
    LISTING_START_LINE,
    NEW_AGENTS_TITLE
} from '../constants.js';
import { READ_ONLY_MODE, ROOT_UID } from '../test/constants.js';
import type { Envelope } from '../test/models.js';
import { withMode } from '../test/permissions.js';
import { commandSource, makeProject, writeCommand } from '../test/project.js';
import { createSink } from '../test/sink.js';
import { createTempFolders } from '../test/temp.js';
import { pointerText } from './agent-pointer.js';
import { AGENTS_APPEARED_REASON, AGENTS_FILE_HINT } from './constants.js';
import { cli } from './index.js';

const folders = createTempFolders();
const isRoot = process.getuid?.() === ROOT_UID;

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

const envelope = (out: string): Envelope => JSON.parse(out) as Envelope;

const newProject = (): string => {
    const root = folders.make('artemis-agents-');

    makeProject(root, { greeting: 'project', manifest: { type: 'module' } });

    return root;
};

const agentsFile = (root: string): string => path.join(root, 'AGENTS.md');
const claudeFile = (root: string): string => path.join(root, 'CLAUDE.md');
const read = (file: string): string => fs.readFileSync(file, 'utf8');
const pointer = pointerText('art');
const HELLO_LINE = '- `npx art hello` Say hello from project';
const BROKEN = `${LISTING_START_LINE}\n`;

describe('art agents: what it writes', () => {
    test('puts the block after the pointer', async () => {
        const root = newProject();

        fs.writeFileSync(agentsFile(root), `${pointer}\n\n## More\n`);
        await art(['agents'], root);

        expect(read(agentsFile(root))).toMatch(
            /new <words>[^\n]*\n\n<!-- art:commands[\s\S]*\n<!-- \/art:commands -->\n\n## More\n$/
        );
    });

    test('creates a missing AGENTS.md', async () => {
        const root = newProject();

        await art(['agents'], root);

        expect(read(agentsFile(root))).toMatch(
            new RegExp(`^${NEW_AGENTS_TITLE}\n\n${LISTING_START}[\\s\\S]*${HELLO_LINE}`)
        );
    });

    test('says it wrote the file', async () => {
        const root = newProject();

        expect((await art(['agents'], root)).out).toBe(
            `Wrote the command listing in ${agentsFile(root)}\n`
        );
    });

    test('a second run says it is current and changes nothing', async () => {
        const root = newProject();

        await art(['agents'], root);

        const before = read(agentsFile(root));
        const { out } = await art(['agents'], root);

        expect([out, read(agentsFile(root))]).toEqual([
            `The command listing in ${agentsFile(root)} is up to date.\n`,
            before
        ]);
    });

    test('updates the block after a command file is added', async () => {
        const root = newProject();

        await art(['agents'], root);
        writeCommand(path.join(root, 'commands'), 'added', commandSource('aliases: []'));

        const { out } = await art(['agents'], root);

        expect([out, read(agentsFile(root))]).toEqual([
            `Updated the command listing in ${agentsFile(root)}\n`,
            expect.stringContaining('`npx art added`')
        ]);
    });

    test('runs from a subfolder, on the files of the root', async () => {
        const root = newProject();
        const deep = path.join(root, 'src', 'deep');

        fs.mkdirSync(deep, { recursive: true });
        await art(['agents'], deep);

        expect([fs.existsSync(agentsFile(root)), fs.existsSync(agentsFile(deep))]).toEqual([
            true,
            false
        ]);
    });

    test('leaves out a broken command file, with its warning', async () => {
        const root = newProject();

        writeCommand(path.join(root, 'commands'), 'bad', 'export default (');

        const { err } = await art(['agents'], root);

        expect([err, read(agentsFile(root)).includes('npx art bad')]).toEqual([
            expect.stringContaining('bad.js'),
            false
        ]);
    });

    test('--quiet hides that warning', async () => {
        const root = newProject();

        writeCommand(path.join(root, 'commands'), 'bad', 'export default (');

        expect((await art(['agents', '--quiet'], root)).err).toBe('');
    });

    test('--json has written, updated, current and broken', async () => {
        const root = newProject();

        expect(envelope((await art(['agents', '--json'], root)).out).result).toEqual({
            written: [agentsFile(root)],
            updated: [],
            current: [],
            broken: []
        });
    });

    test('puts the block in a lone CLAUDE.md with the pointer and creates no AGENTS.md', async () => {
        const root = newProject();

        fs.writeFileSync(claudeFile(root), `${pointer}\n`);
        await art(['agents'], root);

        expect([
            read(claudeFile(root)).includes(HELLO_LINE),
            fs.existsSync(agentsFile(root))
        ]).toEqual([true, false]);
    });
});

describe('art agents: usage', () => {
    test.each([
        { name: '--dry-run', extra: ['--dry-run'] },
        { name: '--log', extra: ['--log', 'x.log'] },
        { name: '--yes', extra: ['--yes'] },
        { name: 'an argument', extra: ['somewhere'] }
    ])('$name exits with a usage error', async ({ extra }) => {
        expect((await art(['agents', ...extra], newProject())).code).toBe(EXIT_CODE.USAGE);
    });

    test('--help prints its usage and works with no project', async () => {
        const { out } = await art(['agents', '--help'], folders.make('artemis-agents-'));

        expect(out).toMatch(/^Usage: agents /);
    });
});

describe('art agents: failures', () => {
    test('with no project exits 1', async () => {
        expect((await art(['agents'], folders.make('artemis-agents-'))).code).toBe(
            EXIT_CODE.FAILED
        );
    });

    test('with no commands folder exits 1', async () => {
        const root = newProject();

        fs.rmSync(path.join(root, 'commands'), { recursive: true });
        fs.writeFileSync(path.join(root, 'package.json'), '{ "artemis": {} }');

        expect((await art(['agents'], root)).code).toBe(EXIT_CODE.FAILED);
    });

    test('a lone broken block exits 1 with the hint', async () => {
        const root = newProject();

        fs.writeFileSync(agentsFile(root), BROKEN);

        const run = await art(['agents', '--json'], root);

        expect([run.code, envelope(run.out), run.err]).toEqual([
            EXIT_CODE.FAILED,
            expect.objectContaining({
                error: `The command listing in ${agentsFile(root)} has no end marker.`,
                hint: `Put back the line ${LISTING_END} after it, or delete the block and run art agents again.`
            }),
            ''
        ]);
    });

    test('a broken block next to a good file warns, exits 0 and is in broken', async () => {
        const root = newProject();

        fs.writeFileSync(agentsFile(root), `${pointer}\n`);
        fs.writeFileSync(claudeFile(root), BROKEN);

        const run = await art(['agents', '--json'], root);

        expect([run.code, envelope(run.out).result, run.err]).toEqual([
            EXIT_CODE.OK,
            expect.objectContaining({ broken: [claudeFile(root)] }),
            `Warning: ${claudeFile(root)} has a command listing with no end marker; put back the line ${LISTING_END} or delete the block.\n`
        ]);
    });

    test('a file it cannot read exits 1 with the hint', async () => {
        const root = newProject();

        fs.mkdirSync(agentsFile(root));

        expect(envelope((await art(['agents', '--json'], root)).out)).toMatchObject({
            error: expect.stringContaining(agentsFile(root)),
            hint: AGENTS_FILE_HINT
        });
    });

    test.skipIf(isRoot)('a file it cannot write exits 1 with the hint', async () => {
        const root = newProject();

        fs.writeFileSync(agentsFile(root), '# A\n');

        const run = await withMode(agentsFile(root), READ_ONLY_MODE, () =>
            art(['agents', '--json'], root)
        );

        expect([run.code, envelope(run.out)]).toEqual([
            EXIT_CODE.FAILED,
            expect.objectContaining({
                error: expect.stringContaining(`Could not write ${agentsFile(root)}`),
                hint: AGENTS_FILE_HINT
            })
        ]);
    });

    // A link to nowhere reads as a missing file and refuses an exclusive create, as a file that
    // appears between the two does
    test('a new AGENTS.md that appears during the run exits 1', async () => {
        const root = newProject();

        fs.symlinkSync('nowhere.md', agentsFile(root));

        const run = await art(['agents', '--json'], root);

        expect([run.code, envelope(run.out)]).toEqual([
            EXIT_CODE.FAILED,
            expect.objectContaining({
                error: `Could not write ${agentsFile(root)}: ${AGENTS_APPEARED_REASON}`,
                hint: AGENTS_FILE_HINT
            })
        ]);
    });
});

describe('art agents: the word', () => {
    test('a published tool runs its own agents command', async () => {
        const root = newProject();
        const stdout = createSink();

        writeCommand(path.join(root, 'commands'), 'agents', commandSource('aliases: []'));

        await cli({
            argv: ['agents', '--json'],
            root,
            stdout,
            stderr: createSink(),
            env: {},
            interactive: false,
            color: false
        });

        expect(envelope(stdout.text).result).toEqual({ done: true });
    });

    test('warns about a project command called agents', async () => {
        const root = newProject();

        writeCommand(path.join(root, 'commands'), 'agents', commandSource('aliases: []'));

        expect((await art(['agents'], root)).err).toContain('"agents"');
    });

    test('does not list a project command called agents', async () => {
        const root = newProject();

        writeCommand(path.join(root, 'commands'), 'agents', commandSource('aliases: []'));
        await art(['agents'], root);

        expect(read(agentsFile(root))).not.toContain('- `npx art agents`');
    });

    test('doctor reports a project command called agents', async () => {
        const root = newProject();

        writeCommand(path.join(root, 'commands'), 'agents', commandSource('aliases: []'));

        const { checks } = envelope((await art(['doctor', '--json'], root)).out).result as {
            checks: { id: string; message: string }[];
        };

        expect(checks.find((check) => check.id === DOCTOR_CHECK.WORDS)?.message).toContain(
            '"agents"'
        );
    });
});
