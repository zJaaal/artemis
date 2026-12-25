import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { LISTING_END, LISTING_START_LINE } from '../constants.js';
import { commandSource, makeProject, writeCommand } from '../test/project.js';
import { createSink } from '../test/sink.js';
import { createTempFolders } from '../test/temp.js';
import { LISTING_STALE_PREFIX, LISTING_STALE_SUFFIX } from './constants.js';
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

const WARNING = `${LISTING_STALE_PREFIX}AGENTS.md${LISTING_STALE_SUFFIX}\n`;
const STALE_BLOCK = `${LISTING_START_LINE}\nold\n${LISTING_END}\n`;

const agentsFile = (root: string): string => path.join(root, 'AGENTS.md');

const newProject = (agents?: string): string => {
    const root = folders.make('artemis-stale-');

    makeProject(root, { greeting: 'project', manifest: { type: 'module' } });
    writeCommand(path.join(root, 'commands'), 'db/seed', commandSource('aliases: []'));

    if (agents !== undefined) {
        fs.writeFileSync(agentsFile(root), agents);
    }

    return root;
};

describe('art help: a stale command list', () => {
    test.each([
        { name: 'help', argv: ['help'] },
        { name: 'bare art', argv: [] },
        { name: 'help --brief', argv: ['help', '--brief'] },
        { name: 'a search', argv: ['help', '--search', 'seed'] },
        { name: 'a topic shown', argv: ['db'] },
        { name: '--help on a command', argv: ['hello', '--help'] }
    ])('$name warns on stderr', async ({ argv }) => {
        expect((await art(argv, newProject(STALE_BLOCK))).err).toBe(WARNING);
    });

    test('beside a broken block, names only the stale file', async () => {
        const root = newProject(STALE_BLOCK);

        fs.writeFileSync(path.join(root, 'CLAUDE.md'), `${LISTING_START_LINE}\n`);

        expect((await art(['help'], root)).err).toBe(WARNING);
    });

    test('names both files', async () => {
        const root = newProject(STALE_BLOCK);

        fs.writeFileSync(path.join(root, 'CLAUDE.md'), STALE_BLOCK);

        expect((await art(['help'], root)).err).toContain('AGENTS.md and CLAUDE.md');
    });

    test.each([
        { name: 'help --agents', argv: ['help', '--agents'] },
        { name: 'help --authoring', argv: ['help', '--authoring'] },
        { name: 'a run of a command', argv: ['hello'] },
        { name: 'an unknown command', argv: ['help', 'nothing'] },
        { name: '--quiet', argv: ['help', '--quiet'] }
    ])('$name does not warn', async ({ argv }) => {
        expect((await art(argv, newProject(STALE_BLOCK))).err).not.toContain(LISTING_STALE_PREFIX);
    });

    test('under --json stdout is one object and the exit code does not change', async () => {
        const run = await art(['help', '--json'], newProject(STALE_BLOCK));

        expect([run.code, JSON.parse(run.out).ok, run.err]).toEqual([0, true, WARNING]);
    });

    test('a current block prints nothing', async () => {
        const root = newProject('');

        await art(['doctor', '--fix'], root);

        expect((await art(['help'], root)).err).toBe('');
    });

    test('no block prints nothing', async () => {
        expect((await art(['help'], newProject('# A\n'))).err).toBe('');
    });

    test('a file it cannot read is ignored', async () => {
        const root = newProject();

        fs.mkdirSync(agentsFile(root));

        const run = await art(['help'], root);

        expect([run.code, run.err]).toEqual([0, '']);
    });

    test('a command that does not load prints no warning of the list', async () => {
        const root = newProject(STALE_BLOCK);

        writeCommand(path.join(root, 'commands'), 'bad', 'export default (');

        expect((await art(['help'], root)).err).not.toContain(LISTING_STALE_PREFIX);
    });

    test('writes nothing', async () => {
        const root = newProject(STALE_BLOCK);

        await art(['help'], root);

        expect(fs.readFileSync(agentsFile(root), 'utf8')).toBe(STALE_BLOCK);
    });

    test('a published tool never warns', async () => {
        const root = newProject(STALE_BLOCK);
        const stderr = createSink();

        await cli({
            argv: ['help'],
            root,
            stdout: createSink(),
            stderr,
            env: {},
            interactive: false,
            color: false
        });

        expect(stderr.text).toBe('');
    });
});
