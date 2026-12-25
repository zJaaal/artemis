import path from 'node:path';

import { describe, expect, test } from 'vitest';

import {
    LISTING_ACTION,
    LISTING_END,
    LISTING_START_LINE,
    NEW_AGENTS_TITLE,
    PLACE_MODE
} from '../constants.js';
import type { FixMode, TextFile } from '../models.js';
import { pointerText } from './agent-pointer.js';
import { planFix } from './listing-fix.js';

const dir = path.join(path.sep, 'work', 'app');
const block = `${LISTING_START_LINE}\nnew\n${LISTING_END}`;
const pointer = `${pointerText('art')}\n`;

const file = (name: string, text: string, real = name): TextFile => ({
    path: path.join(dir, name),
    real: path.join(dir, real),
    text
});

const fix = (
    agents: TextFile | undefined,
    claude: TextFile | undefined,
    mode: FixMode = PLACE_MODE.APPEND
) => planFix({ dir, agents, claude }, block, mode);

const actions = (agents: TextFile | undefined, claude: TextFile | undefined, mode?: FixMode) =>
    fix(agents, claude, mode).map(({ path: at, action }) => [path.basename(at), action]);

describe('planFix', () => {
    test('creates a missing AGENTS.md with the title and the block', () => {
        expect(fix(undefined, undefined)).toEqual([
            {
                path: path.join(dir, 'AGENTS.md'),
                action: LISTING_ACTION.WRITE,
                text: `${NEW_AGENTS_TITLE}\n\n${block}\n`
            }
        ]);
    });

    test('updates a block that differs', () => {
        const agents = file('AGENTS.md', `${LISTING_START_LINE}\nold\n${LISTING_END}\n`);

        expect(fix(agents, undefined)).toEqual([
            { path: agents.path, action: LISTING_ACTION.UPDATE, text: `${block}\n` }
        ]);
    });

    test('leaves a current block with no text to write', () => {
        const agents = file('AGENTS.md', `${block}\n`);

        expect(fix(agents, undefined)).toEqual([
            { path: agents.path, action: LISTING_ACTION.CURRENT }
        ]);
    });

    test('reports a broken block', () => {
        const agents = file('AGENTS.md', `${LISTING_START_LINE}\n`);

        expect(fix(agents, undefined)).toEqual([
            { path: agents.path, action: LISTING_ACTION.BROKEN }
        ]);
    });

    test('skips a CLAUDE.md without the pointer', () => {
        expect(actions(file('AGENTS.md', ''), file('CLAUDE.md', '# C\n'))).toEqual([
            ['AGENTS.md', LISTING_ACTION.WRITE],
            ['CLAUDE.md', LISTING_ACTION.SKIP]
        ]);
    });

    test('takes a linked CLAUDE.md once', () => {
        const agents = file('AGENTS.md', pointer);
        const claude = file('CLAUDE.md', pointer, 'AGENTS.md');

        expect(actions(agents, claude)).toEqual([['AGENTS.md', LISTING_ACTION.WRITE]]);
    });

    test('puts the block in a CLAUDE.md with the pointer and creates no AGENTS.md', () => {
        expect(actions(undefined, file('CLAUDE.md', pointer))).toEqual([
            ['CLAUDE.md', LISTING_ACTION.WRITE]
        ]);
    });

    test('creates no AGENTS.md beside a broken block', () => {
        expect(actions(undefined, file('CLAUDE.md', `${LISTING_START_LINE}\n`))).toEqual([
            ['CLAUDE.md', LISTING_ACTION.BROKEN]
        ]);
    });

    test('never places a block in a CLAUDE.md that imports AGENTS.md', () => {
        const claude = file('CLAUDE.md', `@AGENTS.md\n\n${pointer}`);

        expect(actions(undefined, claude)).toEqual([
            ['AGENTS.md', LISTING_ACTION.WRITE],
            ['CLAUDE.md', LISTING_ACTION.SKIP]
        ]);
    });

    test('PLACE with no AGENTS.md creates nothing', () => {
        expect(fix(undefined, undefined, PLACE_MODE.PLACE)).toEqual([]);
    });

    test('PLACE skips an AGENTS.md with no pointer and no block', () => {
        expect(actions(file('AGENTS.md', '# A\n'), undefined, PLACE_MODE.PLACE)).toEqual([
            ['AGENTS.md', LISTING_ACTION.SKIP]
        ]);
    });
});
