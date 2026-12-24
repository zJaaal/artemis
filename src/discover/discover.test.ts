import path from 'node:path';

import { describe, expect, test } from 'vitest';

import { discover } from './discover.js';
import {
    ALIAS_CLASH_FIXTURE_DIR,
    ALIAS_TOPIC_FIXTURE_DIR,
    BAD_COMMANDS_FIXTURE_DIR,
    COMMANDS_FIXTURE_DIR,
    MISSING_FIXTURE_DIR,
    TOPIC_BROKEN_FIXTURE_DIR,
    TOPIC_CLASH_FIXTURE_DIR,
    TOPIC_DEFAULTS_FIXTURE_DIR,
    TOPIC_OLD_FIXTURE_DIR
} from '../test/constants.js';

describe('discover', () => {
    test('a top-level file is a command named after the file', async () => {
        const registry = await discover(COMMANDS_FIXTURE_DIR);

        expect(registry.commands.get('hello')?.definition.description).toBe('Greet someone');
    });

    test('a file inside a folder is a command named after the folder path', async () => {
        const registry = await discover(COMMANDS_FIXTURE_DIR);

        expect([...registry.commands.keys()]).toContain('math add');
    });

    test('a folder with commands is a topic described by its _topic.js', async () => {
        const registry = await discover(COMMANDS_FIXTURE_DIR);

        expect(registry.topics.get('math')).toEqual({ id: 'math', description: 'Arithmetic' });
    });

    test('files starting with an underscore are not commands', async () => {
        const registry = await discover(COMMANDS_FIXTURE_DIR);

        expect([...registry.commands.keys()]).not.toContain('_helper');
    });

    test('aliases point at their command id', async () => {
        const registry = await discover(COMMANDS_FIXTURE_DIR);

        expect(registry.aliases.get('m:add')).toBe('math add');
    });

    test('a file that does not export a command is skipped with a warning', async () => {
        const registry = await discover(BAD_COMMANDS_FIXTURE_DIR);

        expect(registry.warnings).toContainEqual(
            expect.stringContaining('oops.js is not a command')
        );
    });

    test('a file that fails to load is skipped with a warning', async () => {
        const registry = await discover(BAD_COMMANDS_FIXTURE_DIR);

        expect(registry.warnings).toContainEqual(
            expect.stringMatching(/throws\.js failed to load and was skipped: this file cannot/)
        );
    });

    test('a bad file does not take the good ones down', async () => {
        const registry = await discover(BAD_COMMANDS_FIXTURE_DIR);

        expect([...registry.commands.keys()]).toEqual(['good']);
    });

    test('an alias that is already a command is ignored with a warning', async () => {
        const registry = await discover(ALIAS_CLASH_FIXTURE_DIR);

        expect(registry.warnings).toEqual(['alias "b" of "a" is already taken; ignored']);
    });

    test('a missing commands folder is a warning, not a crash', async () => {
        const registry = await discover(MISSING_FIXTURE_DIR);

        expect(registry.warnings).toEqual([`commands folder not found: ${MISSING_FIXTURE_DIR}`]);
    });

    test('an alias that is the name of a topic is ignored with a warning, so the topic stays reachable', async () => {
        const registry = await discover(ALIAS_TOPIC_FIXTURE_DIR);

        expect(registry.warnings).toEqual(['alias "math" of "solo" is already taken; ignored']);
        expect(registry.aliases.has('math')).toBe(false);
    });
});

describe('discover: topic aliases and defaults', () => {
    test('a topic alias points at its topic id', async () => {
        const registry = await discover(TOPIC_DEFAULTS_FIXTURE_DIR);

        expect(registry.topicAliases.get('data')).toBe('db');
    });

    test('a topic entry carries its aliases and the full id of its default', async () => {
        const registry = await discover(TOPIC_DEFAULTS_FIXTURE_DIR);

        expect(registry.topics.get('db')).toEqual({
            id: 'db',
            description: 'The database',
            aliases: ['data'],
            default: 'db status'
        });
    });

    test('a topic with neither has neither key', async () => {
        const registry = await discover(TOPIC_DEFAULTS_FIXTURE_DIR);

        expect(registry.topics.get('db seed')).toEqual({ id: 'db seed', description: '' });
    });

    test.each([
        {
            name: 'a command id',
            warning: 'alias "solo" of topic "alpha" is already taken; ignored'
        },
        { name: 'a topic id', warning: 'alias "beta" of topic "alpha" is already taken; ignored' },
        {
            name: 'a command alias',
            warning: 'alias "s" of topic "alpha" is already taken; ignored'
        },
        {
            name: 'an earlier alias of the same topic',
            warning: 'alias "x" of topic "alpha" is already taken; ignored'
        },
        {
            name: 'an alias of a topic with an earlier id',
            warning: 'alias "x" of topic "beta" is already taken; ignored'
        },
        {
            name: 'a default that is no command',
            warning: 'default "nope" of topic "alpha" is not a command in it; ignored'
        },
        {
            name: 'a default that is a sub-topic',
            warning: 'default "inner" of topic "beta" is not a command in it; ignored'
        }
    ])('$name is a warning', async ({ warning }) => {
        const registry = await discover(TOPIC_CLASH_FIXTURE_DIR);

        expect(registry.warnings).toContain(warning);
    });

    test('only the claimed aliases are on the entry, and a refused default is not', async () => {
        const registry = await discover(TOPIC_CLASH_FIXTURE_DIR);

        expect(registry.topics.get('alpha')).toEqual({
            id: 'alpha',
            description: '',
            aliases: ['x']
        });
    });

    test('topics keep the order the walk registered them in, sub-topics first', async () => {
        const registry = await discover(TOPIC_CLASH_FIXTURE_DIR);

        expect([...registry.topics.keys()]).toEqual(['alpha', 'beta inner', 'beta']);
    });

    test.each([
        {
            name: 'a topic file that throws',
            warning: `${path.join('throws', '_topic.js')} failed to load and was skipped: this topic cannot load`
        },
        {
            name: 'a topic file without defineTopic',
            warning: `${path.join('plain', '_topic.js')} is not a topic (default export must come from defineTopic); skipped`
        }
    ])('$name is a warning', async ({ warning }) => {
        const registry = await discover(TOPIC_BROKEN_FIXTURE_DIR);

        expect(registry.warnings).toContain(warning);
    });

    test('a topic of an older copy of Artemis loads with no warning', async () => {
        const registry = await discover(TOPIC_OLD_FIXTURE_DIR);

        expect([registry.topics.get('legacy'), registry.warnings]).toEqual([
            { id: 'legacy', description: 'From an older copy' },
            []
        ]);
    });

    test('a topic with a broken file still exists, with nothing from it', async () => {
        const registry = await discover(TOPIC_BROKEN_FIXTURE_DIR);

        expect(registry.topics.get('plain')).toEqual({ id: 'plain', description: '' });
    });
});
