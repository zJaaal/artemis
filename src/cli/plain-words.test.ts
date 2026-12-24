import { describe, expect, test } from 'vitest';

import { UsageError } from '../errors/errors.js';
import { parsePlainWords } from './plain-words.js';

const read = (words: string[]) => parsePlainWords(words, { word: 'agents', usage: 'agents' });

describe('parsePlainWords', () => {
    test.each([
        { name: 'no words', words: [], expected: { json: false, help: false, quiet: false } },
        { name: '--json', words: ['--json'], expected: { json: true, help: false, quiet: false } },
        { name: '--help', words: ['--help'], expected: { json: false, help: true, quiet: false } },
        { name: '-h', words: ['-h'], expected: { json: false, help: true, quiet: false } },
        { name: '--quiet', words: ['--quiet'], expected: { json: false, help: false, quiet: true } }
    ])('reads $name', ({ words, expected }) => {
        expect(read(words)).toEqual(expected);
    });

    test('anything else is a usage error', () => {
        expect(() => read(['--yes'])).toThrow(UsageError);
    });
});
