import { describe, expectTypeOf, test } from 'vitest';

import { defineCommand } from './define.js';
import type {
    CommandContext,
    DestructiveFn,
    InferArgs,
    InferFlags,
    InferResult,
    NoFlags,
    RunInput
} from '../models.js';

describe('inference: args', () => {
    test('a required arg is a string', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'a', required: true }],
            run: ({ args }) => expectTypeOf(args.a).toEqualTypeOf<string>()
        });
    });

    test('an optional arg is a string or undefined', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'a' }],
            run: ({ args }) => expectTypeOf(args.a).toEqualTypeOf<string | undefined>()
        });
    });

    test('an arg with a default is a string', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'a', default: 'world' }],
            run: ({ args }) => expectTypeOf(args.a).toEqualTypeOf<string>()
        });
    });

    test('an arg with choices is the union of its choices', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'color', required: true, choices: ['red', 'blue'] }],
            run: ({ args }) => expectTypeOf(args.color).toEqualTypeOf<'red' | 'blue'>()
        });
    });

    test('an optional arg with choices may also be undefined', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'color', choices: ['red', 'blue'] }],
            run: ({ args }) => expectTypeOf(args.color).toEqualTypeOf<'red' | 'blue' | undefined>()
        });
    });

    test('an arg with a default and choices is the union', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'color', default: 'red', choices: ['red', 'blue'] }],
            run: ({ args }) => expectTypeOf(args.color).toEqualTypeOf<'red' | 'blue'>()
        });
    });

    test('reading an undeclared arg is a type error', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'a', required: true }],
            run: ({ args }) => {
                expectTypeOf(args).not.toHaveProperty('b');

                // @ts-expect-error `b` is not declared
                return args.b;
            }
        });
    });

    test('a command with no args has no args to read', () => {
        defineCommand({
            description: 'x',
            run: ({ args }) => {
                expectTypeOf(args).toEqualTypeOf<Record<never, never>>();

                // @ts-expect-error nothing is declared
                return args.anything;
            }
        });
    });
});

describe('inference: flags', () => {
    test('a boolean flag is a boolean or undefined', () => {
        defineCommand({
            description: 'x',
            flags: { shout: { type: 'boolean' } },
            run: ({ flags }) => expectTypeOf(flags.shout).toEqualTypeOf<boolean | undefined>()
        });
    });

    test('a boolean flag with a default is a boolean', () => {
        defineCommand({
            description: 'x',
            flags: { shout: { type: 'boolean', default: false } },
            run: ({ flags }) => expectTypeOf(flags.shout).toEqualTypeOf<boolean>()
        });
    });

    test('a string flag is a string or undefined', () => {
        defineCommand({
            description: 'x',
            flags: { name: { type: 'string' } },
            run: ({ flags }) => expectTypeOf(flags.name).toEqualTypeOf<string | undefined>()
        });
    });

    test('a string flag with a default is a string', () => {
        defineCommand({
            description: 'x',
            flags: { name: { type: 'string', default: 'ana' } },
            run: ({ flags }) => expectTypeOf(flags.name).toEqualTypeOf<string>()
        });
    });

    test('a string flag with choices is the union of its choices', () => {
        defineCommand({
            description: 'x',
            flags: { size: { type: 'string', choices: ['small', 'large'] } },
            run: ({ flags }) =>
                expectTypeOf(flags.size).toEqualTypeOf<'small' | 'large' | undefined>()
        });
    });

    test('a string flag with a default and choices is the union', () => {
        defineCommand({
            description: 'x',
            flags: { size: { type: 'string', default: 'small', choices: ['small', 'large'] } },
            run: ({ flags }) => expectTypeOf(flags.size).toEqualTypeOf<'small' | 'large'>()
        });
    });

    test('a multiple flag is an array of strings or undefined', () => {
        defineCommand({
            description: 'x',
            flags: { tag: { type: 'string', multiple: true } },
            run: ({ flags }) => expectTypeOf(flags.tag).toEqualTypeOf<string[] | undefined>()
        });
    });

    test('a multiple flag with a default is an array of strings', () => {
        defineCommand({
            description: 'x',
            flags: { tag: { type: 'string', multiple: true, default: ['a'] } },
            run: ({ flags }) => expectTypeOf(flags.tag).toEqualTypeOf<string[]>()
        });
    });

    test('a multiple flag with choices is an array of their union', () => {
        defineCommand({
            description: 'x',
            flags: { tag: { type: 'string', multiple: true, choices: ['a', 'b'] } },
            run: ({ flags }) => expectTypeOf(flags.tag).toEqualTypeOf<('a' | 'b')[] | undefined>()
        });
    });

    test('reading an undeclared flag is a type error', () => {
        defineCommand({
            description: 'x',
            flags: { shout: { type: 'boolean' } },
            run: ({ flags }) => {
                expectTypeOf(flags).not.toHaveProperty('loud');

                // @ts-expect-error `loud` is not declared
                return flags.loud;
            }
        });
    });
});

describe('inference: destructive as a function', () => {
    test('a boolean flag it reads is a boolean or undefined', () => {
        defineCommand({
            description: 'x',
            flags: { 'no-prune': { type: 'boolean' } },
            destructive: ({ flags }) => {
                expectTypeOf(flags['no-prune']).toEqualTypeOf<boolean | undefined>();

                return !flags['no-prune'];
            },
            run: () => null
        });
    });

    test('a required arg it reads is a string', () => {
        defineCommand({
            description: 'x',
            args: [{ name: 'target', required: true }],
            destructive: ({ args }) => {
                expectTypeOf(args.target).toEqualTypeOf<string>();

                return args.target === 'db';
            },
            run: () => null
        });
    });

    test('reading a flag that is not declared is a type error', () => {
        defineCommand({
            description: 'x',
            flags: { keep: { type: 'boolean' } },
            destructive: ({ flags }) => {
                expectTypeOf(flags).not.toHaveProperty('other');

                // @ts-expect-error `other` is not declared
                return flags.other === true;
            },
            run: () => null
        });
    });

    test('returning something that is not a boolean is a type error', () => {
        expectTypeOf<DestructiveFn<[], NoFlags>>().returns.toEqualTypeOf<boolean>();

        defineCommand({
            description: 'x',
            // @ts-expect-error the function must return a boolean
            destructive: () => 'yes',
            run: () => null
        });
    });

    test('the definition keeps the function as given', () => {
        const command = defineCommand({
            description: 'x',
            destructive: () => true,
            run: () => null
        });

        expectTypeOf(command.destructive).toExtend<boolean | DestructiveFn<[], NoFlags>>();
    });
});

describe('inference: the exported helpers', () => {
    test('InferArgs derives the args of a declaration', () => {
        type Args = InferArgs<readonly [{ readonly name: 'a'; readonly required: true }]>;

        expectTypeOf<Args>().toEqualTypeOf<{ a: string }>();
    });

    test('InferFlags derives the flags of a declaration', () => {
        type Flags = InferFlags<{ readonly shout: { readonly type: 'boolean' } }>;

        expectTypeOf<Flags>().toEqualTypeOf<{ shout: boolean | undefined }>();
    });

    test('RunInput carries args, flags and the context', () => {
        type Input = RunInput<readonly [], Record<never, never>>;

        expectTypeOf<Input['ctx']>().toEqualTypeOf<CommandContext>();
    });

    test('a definition widened to the base types keeps working', () => {
        defineCommand({
            description: 'x',
            run: ({ ctx }) => expectTypeOf(ctx.json).toEqualTypeOf<boolean>()
        });
    });
});

describe('inference: result schemas', () => {
    test('a string', () => {
        expectTypeOf<InferResult<{ type: 'string' }>>().toEqualTypeOf<string>();
    });

    test('a number', () => {
        expectTypeOf<InferResult<{ type: 'number' }>>().toEqualTypeOf<number>();
    });

    test('an integer', () => {
        expectTypeOf<InferResult<{ type: 'integer' }>>().toEqualTypeOf<number>();
    });

    test('a boolean', () => {
        expectTypeOf<InferResult<{ type: 'boolean' }>>().toEqualTypeOf<boolean>();
    });

    test('null', () => {
        expectTypeOf<InferResult<{ type: 'null' }>>().toEqualTypeOf<null>();
    });

    test('a list of types', () => {
        expectTypeOf<InferResult<{ type: ['string', 'null'] }>>().toEqualTypeOf<string | null>();
    });

    test('an array with items', () => {
        expectTypeOf<InferResult<{ type: 'array'; items: { type: 'string' } }>>().toEqualTypeOf<
            string[]
        >();
    });

    test('an array without items', () => {
        expectTypeOf<InferResult<{ type: 'array' }>>().toEqualTypeOf<unknown[]>();
    });

    test('an object with required and optional keys', () => {
        expectTypeOf<
            InferResult<{
                type: 'object';
                properties: { a: { type: 'string' }; b: { type: 'number' } };
                required: ['a'];
            }>
        >().toEqualTypeOf<{ a: string; b?: number | undefined }>();
    });

    test('a required key without a property', () => {
        expectTypeOf<
            InferResult<{ type: 'object'; properties: Record<never, never>; required: ['a'] }>
        >().toEqualTypeOf<{ a: unknown }>();
    });

    test('an object without properties', () => {
        expectTypeOf<InferResult<{ type: 'object' }>>().toEqualTypeOf<Record<string, unknown>>();
    });

    test('an object or null', () => {
        expectTypeOf<
            InferResult<{ type: ['object', 'null']; properties: { a: { type: 'string' } } }>
        >().toEqualTypeOf<{ a?: string | undefined } | null>();
    });

    test('an enum', () => {
        expectTypeOf<InferResult<{ enum: ['a', 'b'] }>>().toEqualTypeOf<'a' | 'b'>();
    });

    test('a const', () => {
        expectTypeOf<InferResult<{ const: 'a' }>>().toEqualTypeOf<'a'>();
    });

    test('an anyOf', () => {
        expectTypeOf<
            InferResult<{ anyOf: [{ type: 'string' }, { type: 'null' }] }>
        >().toEqualTypeOf<string | null>();
    });

    test('a const before its type', () => {
        expectTypeOf<InferResult<{ const: 1; type: 'string' }>>().toEqualTypeOf<1>();
    });

    test('a schema outside the subset', () => {
        expectTypeOf<InferResult<{ $ref: '#/a' }>>().toEqualTypeOf<unknown>();
    });

    test('run may return what the schema describes, literals kept', () => {
        const command = defineCommand({
            description: 'x',
            result: {
                type: 'object',
                properties: { mode: { enum: ['a', 'b'] } },
                required: ['mode']
            },
            run: () => ({ mode: 'a' })
        });

        type Returned = { readonly mode: 'a' | 'b' };

        expectTypeOf(command.run).returns.toEqualTypeOf<Returned | Promise<Returned>>();
    });

    test('run that reads its input keeps the literals too', () => {
        const command = defineCommand({
            description: 'x',
            result: { enum: ['a', 'b'] },
            run: ({ ctx }) => (ctx.json ? 'a' : 'b')
        });

        expectTypeOf(command.run).returns.toEqualTypeOf<'a' | 'b' | Promise<'a' | 'b'>>();
    });

    test('run may be async', () => {
        const command = defineCommand({
            description: 'x',
            result: { type: 'array', items: { enum: [1, 2] } },
            run: async () => [1, 2]
        });

        type Returned = readonly (1 | 2)[];

        expectTypeOf(command.run).returns.toEqualTypeOf<Returned | Promise<Returned>>();
    });

    test('a missing required key is an error', () => {
        const command = defineCommand({
            description: 'x',
            result: { type: 'object', properties: { up: { type: 'boolean' } }, required: ['up'] },
            // @ts-expect-error `up` is missing
            run: () => ({})
        });

        expectTypeOf(command.run).returns.not.toBeUnknown();
    });

    test('a wrong primitive is an error', () => {
        const command = defineCommand({
            description: 'x',
            result: { type: 'string' },
            // @ts-expect-error a number is not a string
            run: () => 1
        });

        expectTypeOf(command.run).returns.toEqualTypeOf<string | Promise<string>>();
    });

    test('a command without result may return anything', () => {
        const command = defineCommand({ description: 'x', run: () => Symbol('anything') });

        expectTypeOf(command.run).returns.toBeUnknown();
    });
});
