import { UsageError } from '../errors/errors.js';
import type { ParsePlainWordsFn } from '../models.js';
import { PLAIN_WORD_FLAGS } from './constants.js';

// Pure: the words of a word of the binary that takes no arguments, only `--quiet`, `--json` and `--help`.

const KNOWN_WORDS: readonly string[] = Object.values(PLAIN_WORD_FLAGS);

export const parsePlainWords: ParsePlainWordsFn = (words, { word, usage }) => {
    const unexpected = words.find((given) => !KNOWN_WORDS.includes(given));

    if (unexpected !== undefined) {
        throw new UsageError(`${word} takes no arguments, but got "${unexpected}"`, {
            usage,
            hint: `${word} takes --quiet, --json and --help.`
        });
    }

    return {
        json: words.includes(PLAIN_WORD_FLAGS.json),
        help: words.includes(PLAIN_WORD_FLAGS.help) || words.includes(PLAIN_WORD_FLAGS.helpShort),
        quiet: words.includes(PLAIN_WORD_FLAGS.quiet)
    };
};
