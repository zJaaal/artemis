import { describe, expect, test } from 'vitest';

import {
    BRIEF_FOLD_THRESHOLD,
    DOCTOR_STATUS,
    LISTING_ACTION,
    LISTING_END,
    LISTING_FOLDED_LEAD,
    LISTING_KIND,
    LISTING_START,
    LISTING_START_LINE,
    PLACE_MODE
} from '../constants.js';
import { briefListing } from '../help/help.js';
import type { Manifest, ManifestCommand, TopicEntry } from '../models.js';
import { pointerText } from './agent-pointer.js';
import {
    LISTING_NONE,
    LISTING_NOT_CHECKED,
    LISTING_OUTDATED_FIX,
    LISTING_UNREADABLE_FIX,
    LISTING_UP_TO_DATE
} from './constants.js';
import {
    commandListing,
    findListing,
    listingBlock,
    listingCheck,
    placeListing,
    staleListings,
    visibleManifest
} from './listing.js';

const command = (id: string, extra: Partial<ManifestCommand> = {}): ManifestCommand => ({
    id,
    description: `Runs ${id}`,
    usage: id,
    args: [],
    flags: [],
    ...extra
});

const manifestOf = (
    commands: ManifestCommand[],
    topics: TopicEntry[] = [],
    bin = 'art'
): Manifest => ({ bin, commands, topics, globalFlags: [] });

const blockOf = (everything: Manifest): string => commandListing(briefListing(everything));

const linesOf = (everything: Manifest): string[] => blockOf(everything).split('\n');

/** One command more than the fold threshold, `db` topic with all but the top-level ones. */
const folded = (description = 'The database'): Manifest =>
    manifestOf(
        [
            ...Array.from({ length: BRIEF_FOLD_THRESHOLD }, (_, index) => command(`db c${index}`)),
            command('test')
        ],
        [{ id: 'db', description }]
    );

const TOPIC_LINE = `- \`npx art help db --json --brief\` The database (${BRIEF_FOLD_THRESHOLD} commands)`;

describe('commandListing', () => {
    test('starts with the start line and the lead line', () => {
        expect(linesOf(manifestOf([command('test')])).slice(0, 3)).toEqual([
            LISTING_START_LINE,
            'Every command is listed here: call the one you need directly, with `--json`, without `help --json --brief` first. `npx art help <command> --json` gives one command in full when its usage line is not enough.',
            ''
        ]);
    });

    test('writes one line per command', () => {
        const everything = manifestOf([command('db reset', { usage: 'db reset [--keep]' })]);

        expect(linesOf(everything).slice(3)).toEqual([
            '- `npx art db reset [--keep]` Runs db reset',
            LISTING_END
        ]);
    });

    test.each([
        { name: 'destructive', notes: { destructive: true as const }, suffix: '(destructive)' },
        { name: 'dry run', notes: { dryRun: true as const }, suffix: '(--dry-run)' },
        {
            name: 'both',
            notes: { destructive: true as const, dryRun: true as const },
            suffix: '(destructive, --dry-run)'
        }
    ])('notes a command that is $name', ({ notes, suffix }) => {
        expect(linesOf(manifestOf([command('wipe', notes)]))).toContain(
            `- \`npx art wipe\` Runs wipe ${suffix}`
        );
    });

    test('keeps the order of the manifest', () => {
        const lines = linesOf(manifestOf([command('b'), command('a')]));

        expect(lines.slice(3, 5)).toEqual(['- `npx art b` Runs b', '- `npx art a` Runs a']);
    });

    test('a folded project lists its topics with their counts', () => {
        expect(linesOf(folded())[3]).toBe(TOPIC_LINE);
    });

    test('a folded list has the folded lead line', () => {
        expect(linesOf(folded())[1]).toBe(LISTING_FOLDED_LEAD);
    });

    test('the top-level commands come after the topics', () => {
        expect(linesOf(folded()).slice(3)).toEqual([
            TOPIC_LINE,
            '- `npx art test` Runs test',
            LISTING_END
        ]);
    });

    test('a topic of one command reads (1 command)', () => {
        const everything = folded();

        const single = manifestOf(
            [...everything.commands, command('cache clear')],
            [...everything.topics, { id: 'cache', description: 'The cache' }]
        );

        expect(linesOf(single)).toContain(
            '- `npx art help cache --json --brief` The cache (1 command)'
        );
    });

    test('a topic without a description has no double space', () => {
        expect(linesOf(folded(''))[3]).toBe(
            `- \`npx art help db --json --brief\` (${BRIEF_FOLD_THRESHOLD} commands)`
        );
    });

    test('calls the bin of the project', () => {
        const lines = linesOf(manifestOf([command('test')], [], 'mytool'));

        expect([lines[1]?.includes('`npx mytool help <command> --json`'), lines[3]]).toEqual([
            true,
            '- `npx mytool test` Runs test'
        ]);
    });

    test('lists no built-in words', () => {
        const everything = { ...manifestOf([command('test')]), builtins: [command('doctor')] };

        expect(blockOf(everything)).not.toContain('npx art doctor');
    });

    test('with no commands is the lead line and no list', () => {
        expect(linesOf(manifestOf([]))).toHaveLength(3);
    });

    test('folds a line break in a description into one space', () => {
        const everything = manifestOf([command('a', { description: 'One\r\n  two\n' })]);

        expect(linesOf(everything)[3]).toBe('- `npx art a` One two');
    });

    test('wraps a usage with a backtick in a double-backtick span', () => {
        const everything = manifestOf([command('a', { usage: 'a <`x`>' })]);

        expect(linesOf(everything)[3]).toBe('- `` npx art a <`x`> `` Runs a');
    });
});

describe('visibleManifest', () => {
    const ids = (everything: Manifest): string[] =>
        visibleManifest(everything).commands.map((entry) => entry.id);

    test('removes a command hidden by a word', () => {
        expect(ids(manifestOf([command('init'), command('test')]))).toEqual(['test']);
    });

    test('removes a hidden topic and its commands', () => {
        const everything = manifestOf(
            [command('state show'), command('test')],
            [{ id: 'state', description: '' }]
        );

        expect([ids(everything), visibleManifest(everything).topics]).toEqual([['test'], []]);
    });

    test('removes a command called help', () => {
        expect(ids(manifestOf([command('help'), command('test')]))).toEqual(['test']);
    });

    test('a project of one command over the threshold, one of them hidden, no longer folds', () => {
        const everything = manifestOf([
            ...Array.from({ length: BRIEF_FOLD_THRESHOLD }, (_, index) => command(`db c${index}`)),
            command('init')
        ]);

        expect(listingBlock(everything)).toContain('`npx art db c0`');
    });
});

const block = `${LISTING_START_LINE}\nnew\n${LISTING_END}`;
const old = `${LISTING_START} (older text) -->\nold\n${LISTING_END}`;

describe('findListing', () => {
    test('finds none', () => {
        expect(findListing('# A\n')).toEqual({ kind: LISTING_KIND.NONE });
    });

    test('finds a complete block', () => {
        expect(findListing(`a\n${old}\nb\n`)).toMatchObject({
            kind: LISTING_KIND.COMPLETE,
            text: old
        });
    });

    test('a start marker without an end is broken', () => {
        expect(findListing(`${LISTING_START_LINE}\nx\n`)).toEqual({ kind: LISTING_KIND.BROKEN });
    });

    test('an end marker before the start counts as broken', () => {
        expect(findListing(`${LISTING_END}\n${LISTING_START_LINE}\n`)).toEqual({
            kind: LISTING_KIND.BROKEN
        });
    });
});

describe('placeListing', () => {
    const pointer = pointerText('art');

    test('replaces the block and keeps what is around it byte for byte', () => {
        const before = '# T  \r\n\n\n';
        const after = ' trailing\n\n\n  x';

        expect(placeListing(`${before}${old}${after}`, block, PLACE_MODE.REPLACE_ONLY)).toEqual({
            text: `${before}${block.replaceAll('\n', '\r\n')}${after}`,
            action: LISTING_ACTION.UPDATE
        });
    });

    test('a block that is already the same is current', () => {
        const text = `a\n${block}\nb\n`;

        expect(placeListing(text, block, PLACE_MODE.APPEND)).toEqual({
            text,
            action: LISTING_ACTION.CURRENT
        });
    });

    test('ignores a marker in the middle of a line', () => {
        const text = `Write ${LISTING_START} to start.\n`;

        expect(placeListing(text, block, PLACE_MODE.REPLACE_ONLY).action).toBe(LISTING_ACTION.SKIP);
    });

    test('places the block after the pointer with one blank line on each side', () => {
        const text = `# A\n\n${pointer}\n\n\n## More\n`;

        expect(placeListing(text, block, PLACE_MODE.PLACE)).toEqual({
            text: `# A\n\n${pointer}\n\n${block}\n\n## More\n`,
            action: LISTING_ACTION.WRITE
        });
    });

    test('places the block at the end when the pointer is the last paragraph', () => {
        expect(placeListing(`${pointer}\n  \n`, block, PLACE_MODE.PLACE).text).toBe(
            `${pointer}\n\n${block}\n`
        );
    });

    test('appends to a file that only mentions help --json --brief', () => {
        const text = 'Run `art help --json --brief`.\n\nMore.';

        expect(placeListing(text, block, PLACE_MODE.APPEND)).toEqual({
            text: `${text}\n\n${block}\n`,
            action: LISTING_ACTION.WRITE
        });
    });

    test('leaves a broken block alone', () => {
        const text = `${LISTING_START_LINE}\nx\n`;

        expect(placeListing(text, block, PLACE_MODE.APPEND)).toEqual({
            text,
            action: LISTING_ACTION.BROKEN
        });
    });

    test('writes in the CRLF of the file', () => {
        expect(placeListing('a\r\n', block, PLACE_MODE.APPEND).text).toBe(
            `a\r\n\r\n${block.replaceAll('\n', '\r\n')}\r\n`
        );
    });
});

const AGENTS = '/work/app/AGENTS.md';
const CLAUDE = '/work/app/CLAUDE.md';

describe('listingCheck', () => {
    test('is not checked when the commands could not be read', () => {
        const facts = { files: [{ path: AGENTS, noEnd: true as const }], expected: undefined };

        expect(listingCheck(facts)).toEqual({
            status: DOCTOR_STATUS.OK,
            message: LISTING_NOT_CHECKED
        });
    });

    test('warns about a file that cannot be read', () => {
        const files = [{ path: AGENTS, problem: 'denied' }];

        expect(listingCheck({ files, expected: block })).toEqual({
            status: DOCTOR_STATUS.WARN,
            message: 'Cannot read AGENTS.md: denied.',
            fix: LISTING_UNREADABLE_FIX
        });
    });

    test('says there is no listing', () => {
        expect(listingCheck({ files: [], expected: block }).message).toBe(LISTING_NONE);
    });

    test('a block with CRLF endings is up to date', () => {
        const files = [{ path: AGENTS, text: block.replaceAll('\n', '\r\n') }];

        expect(listingCheck({ files, expected: block })).toEqual({
            status: DOCTOR_STATUS.OK,
            message: LISTING_UP_TO_DATE
        });
    });

    test('warns about a block that differs', () => {
        expect(listingCheck({ files: [{ path: AGENTS, text: old }], expected: block })).toEqual({
            status: DOCTOR_STATUS.WARN,
            message: 'The command listing in AGENTS.md is out of date.',
            fix: LISTING_OUTDATED_FIX
        });
    });

    test('warns about a block without an end', () => {
        const files = [{ path: CLAUDE, noEnd: true as const }];

        expect(listingCheck({ files, expected: block })).toEqual({
            status: DOCTOR_STATUS.WARN,
            message: 'The command listing in CLAUDE.md has no end marker.',
            fix: `Put back the line ${LISTING_END} after it, or delete the block and run art doctor --fix.`
        });
    });

    test('gives each of two files its sentence', () => {
        const files = [
            { path: AGENTS, text: old },
            { path: CLAUDE, noEnd: true as const }
        ];

        expect(listingCheck({ files, expected: block }).message).toBe(
            'The command listing in AGENTS.md is out of date; The command listing in CLAUDE.md has no end marker.'
        );
    });

    test('states a fix that repeats once', () => {
        const files = [
            { path: AGENTS, text: old },
            { path: CLAUDE, text: old }
        ];

        expect(listingCheck({ files, expected: block }).fix).toBe(LISTING_OUTDATED_FIX);
    });
});

describe('staleListings', () => {
    test('names a file whose block differs', () => {
        expect(staleListings([{ path: AGENTS, text: old }], block)).toEqual(['AGENTS.md']);
    });

    test('does not name a current block, whatever its line endings', () => {
        const files = [{ path: AGENTS, text: block.replaceAll('\n', '\r\n') }];

        expect(staleListings(files, block)).toEqual([]);
    });

    test('does not name a broken block', () => {
        expect(staleListings([{ path: AGENTS, noEnd: true }], block)).toEqual([]);
    });

    test('names nothing where there is no block', () => {
        expect(staleListings([], block)).toEqual([]);
    });
});
