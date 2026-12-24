import { describe, expect, test } from 'vitest';

import { art, envelope } from '../test/art.js';
import { HINTS_FIXTURE_DIR } from '../test/constants.js';

const hintFor = async (...argv: string[]): Promise<string | undefined> =>
    (
        envelope(await art([...argv, '--json'], { commandsDir: HINTS_FIXTURE_DIR })) as {
            hint?: string;
        }
    ).hint;

describe('the hint of an unknown command, surest guess first', () => {
    test('words that describe a command win over a distant spelling', async () => {
        expect(await hintFor('run', 'tests')).toBe('Did you mean one of: "test"?');
    });

    test('a transposed name that matches nothing by meaning is found by spelling', async () => {
        expect(await hintFor('tets')).toBe('Did you mean "test"?');
    });

    test('the start of a name suggests it', async () => {
        expect(await hintFor('tes')).toBe('Did you mean "test"?');
    });

    test('a typo inside a topic suggests the command of the topic', async () => {
        expect(await hintFor('db', 'stats')).toBe('Did you mean "db status"?');
    });

    test('inside a topic, the search by meaning stays in the topic', async () => {
        expect(await hintFor('db', 'pending')).toBe('Did you mean one of: "db status"?');
    });

    test('a word that nothing matches gets the listing', async () => {
        expect(await hintFor('zzzzzzzz')).toBe(
            'Run "art help --json --brief" to see the commands.'
        );
    });

    test('help of an unknown command guesses in the same order', async () => {
        expect(await hintFor('help', 'run', 'tests')).toBe('Did you mean one of: "test"?');
    });
});
