import { describe, expect, test } from 'vitest';

import { defineCommand, defineTopic, isCommand, isTopic } from './define.js';
import type { LooseDefineFn } from '../test/models.js';

const run = () => ({ ok: true });

/** What a JavaScript caller can do: hand `defineCommand` anything. */
const defineLoosely = defineCommand as LooseDefineFn;

describe('defineCommand: required parts', () => {
    test('a description is required', () => {
        expect(() => defineLoosely({ run })).toThrow('defineCommand: a description is required');
    });

    test('a run function is required', () => {
        expect(() => defineLoosely({ description: 'x' })).toThrow(
            'defineCommand: a run function is required'
        );
    });

    test('nothing at all is not a definition', () => {
        expect(() => defineLoosely(undefined)).toThrow('defineCommand: a description is required');
    });
});

describe('defineCommand: args', () => {
    test('every arg needs a name', () => {
        expect(() => defineCommand({ description: 'x', run, args: [{ name: '' }] })).toThrow(
            'defineCommand: every arg needs a name'
        );
    });

    test('an arg cannot be required and have a default', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                args: [{ name: 'a', required: true, default: '1' }]
            })
        ).toThrow('defineCommand: arg "a" cannot be required and have a default');
    });

    test('a required arg cannot come after an optional one', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                args: [{ name: 'a' }, { name: 'b', required: true }]
            })
        ).toThrow('defineCommand: required arg "b" cannot come after an optional one');
    });

    test('optional args may follow required ones', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                args: [{ name: 'a', required: true }, { name: 'b' }]
            })
        ).not.toThrow();
    });
});

describe('defineCommand: flags', () => {
    test.each([
        { name: 'help' },
        { name: 'json' },
        { name: 'yes' },
        { name: 'dry-run' },
        { name: 'quiet' },
        { name: 'log' }
    ])('the flag --$name is reserved', ({ name }) => {
        expect(() =>
            defineCommand({ description: 'x', run, flags: { [name]: { type: 'boolean' } } })
        ).toThrow(`defineCommand: flag "--${name}" is reserved by Artemis`);
    });

    test.each([{ short: 'h' }, { short: 'y' }])(
        'the short flag -$short is reserved',
        ({ short }) => {
            expect(() =>
                defineCommand({
                    description: 'x',
                    run,
                    flags: { mine: { type: 'boolean', short } }
                })
            ).toThrow(`defineCommand: short flag "-${short}" is reserved by Artemis`);
        }
    );

    test('a flag needs the type boolean or string', () => {
        expect(() =>
            defineLoosely({ description: 'x', run, flags: { count: { type: 'number' } } })
        ).toThrow('defineCommand: flag "--count" needs type "boolean" or "string"');
    });
});

describe('defineCommand: flags the parser would reject', () => {
    test('a short flag with more than one character is refused', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                flags: { round: { type: 'boolean', short: 'rr' } }
            })
        ).toThrow('defineCommand: short flag "-rr" of "--round" must be a single character');
    });

    test('a string default on a boolean flag is refused', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                flags: { loud: { type: 'boolean', default: 'yes' } }
            })
        ).toThrow('defineCommand: the default of flag "--loud" must be a boolean');
    });

    test('a boolean default on a string flag is refused', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                flags: { name: { type: 'string', default: true } }
            })
        ).toThrow('defineCommand: the default of flag "--name" must be a string');
    });

    test('a repeatable flag needs an array of strings as its default', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                flags: { tag: { type: 'string', multiple: true, default: 'a' } }
            })
        ).toThrow('defineCommand: the default of flag "--tag" must be an array of strings');
    });

    test('a repeatable flag with an array default is fine', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                flags: { tag: { type: 'string', multiple: true, default: ['a'] } }
            })
        ).not.toThrow();
    });

    test('the defaults of the right type are fine', () => {
        expect(() =>
            defineCommand({
                description: 'x',
                run,
                flags: {
                    loud: { type: 'boolean', default: false, short: 'l' },
                    name: { type: 'string', default: 'ana' }
                }
            })
        ).not.toThrow();
    });
});

describe('defineCommand: the result', () => {
    test('defaults are filled in', () => {
        const command = defineCommand({ description: 'x', run });

        expect([command.args, command.flags, command.aliases, command.examples]).toEqual([
            [],
            {},
            [],
            []
        ]);
    });

    test('the result is frozen', () => {
        expect(Object.isFrozen(defineCommand({ description: 'x', run }))).toBe(true);
    });

    test('the result is recognised as a command', () => {
        expect(isCommand(defineCommand({ description: 'x', run }))).toBe(true);
    });

    test('a plain object is not a command', () => {
        expect(isCommand({ description: 'Forgot defineCommand' })).toBe(false);
    });

    test('extra fields pass through untouched', () => {
        const command = defineCommand({ description: 'x', run, step: { order: 3, enabled: true } });

        expect(command.step).toEqual({ order: 3, enabled: true });
    });
});

describe('defineTopic', () => {
    test('a topic keeps its description and is recognised as a topic', () => {
        const topic = defineTopic({ description: 'Arithmetic' });

        expect([topic.description, isTopic(topic)]).toEqual(['Arithmetic', true]);
    });

    test('a topic without a description has an empty one', () => {
        expect(defineTopic().description).toBe('');
    });

    test('a topic is not a command, and a command is not a topic', () => {
        expect([
            isCommand(defineTopic()),
            isTopic(defineCommand({ description: 'x', run }))
        ]).toEqual([false, false]);
    });
});

describe('defineCommand: the destructive and dryRun markers', () => {
    test('both default to false', () => {
        const command = defineCommand({ description: 'x', run });

        expect([command.destructive, command.dryRun]).toEqual([false, false]);
    });

    test('they are kept when declared', () => {
        const command = defineCommand({ description: 'x', run, destructive: true, dryRun: true });

        expect([command.destructive, command.dryRun]).toEqual([true, true]);
    });

    test('destructive may be a function, kept as given', () => {
        const decide = () => true;

        expect(defineCommand({ description: 'x', run, destructive: decide }).destructive).toBe(
            decide
        );
    });

    test('dryRun may not be a function', () => {
        expect(() => defineLoosely({ description: 'x', run, dryRun: () => true })).toThrow(
            'defineCommand: dryRun must be true or false'
        );
    });

    test.each([
        { name: 'destructive', value: 'yes' },
        { name: 'dryRun', value: 1 },
        { name: 'destructive', value: null }
    ])('$name: $value is a TypeError', ({ name, value }) => {
        expect(() => defineLoosely({ description: 'x', run, [name]: value })).toThrow(
            `defineCommand: ${name} must be true or false`
        );
    });
});

describe('defineTopic: aliases and default', () => {
    test('a topic without aliases has an empty list', () => {
        expect(defineTopic().aliases).toEqual([]);
    });

    test('a topic without a default has no default key', () => {
        expect(Object.keys(defineTopic())).not.toContain('default');
    });

    test('keeps the aliases and the default it is given', () => {
        expect(defineTopic({ aliases: ['exp'], default: 'list' })).toMatchObject({
            aliases: ['exp'],
            default: 'list'
        });
    });

    test('aliases that are not an array are a TypeError', () => {
        expect(() => defineTopic({ aliases: 'exp' as unknown as string[] })).toThrow(
            new TypeError('defineTopic: aliases must be an array of words')
        );
    });

    test.each([
        { name: 'an empty word', alias: '' },
        { name: 'two words', alias: 'a b' },
        { name: 'a colon', alias: 'a:b' },
        { name: 'a leading dash', alias: '-a' },
        { name: 'a leading underscore', alias: '_a' },
        { name: 'a leading dot', alias: '.a' },
        { name: 'a number', alias: 1 }
    ])('an alias with $name is a TypeError naming it', ({ alias }) => {
        expect(() => defineTopic({ aliases: [alias as string] })).toThrow(
            new TypeError(
                `defineTopic: alias "${String(alias)}" must be one word with no ":" that does not start with "-", "_" or "."`
            )
        );
    });

    test.each([
        { name: 'two words', word: 'a b' },
        { name: 'a leading underscore', word: '_a' },
        { name: 'a number', word: 1 }
    ])('a default with $name is a TypeError', ({ word }) => {
        expect(() => defineTopic({ default: word as string })).toThrow(
            new TypeError('defineTopic: default must be one word')
        );
    });
});

describe('defineCommand: result', () => {
    test('keeps the schema as written', () => {
        const schema = { type: 'object', 'x-note': 'kept' };

        expect(defineCommand({ description: 'x', run, result: schema }).result).toBe(schema);
    });

    test.each([
        { name: 'null', value: null },
        { name: 'an array', value: [] },
        { name: 'a string', value: 'object' },
        { name: 'a function', value: () => ({}) }
    ])('$name is a TypeError', ({ value }) => {
        expect(() => defineLoosely({ description: 'x', run, result: value })).toThrow(
            new TypeError('defineCommand: result must be a JSON Schema object')
        );
    });
});
