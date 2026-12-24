import { beforeAll, describe, expect, test } from 'vitest';

import { RESOLUTION_KIND } from '../constants.js';
import { discover } from '../discover/discover.js';
import type { Registry } from '../models.js';
import {
    clearTypo,
    closestName,
    typedWords,
    expandTopicAlias,
    isGlobalFlagToken,
    resolve,
    resolveCall,
    splitLeadingFlags,
    suggest
} from './resolve.js';
import {
    COMMANDS_FIXTURE_DIR,
    HINTS_FIXTURE_DIR,
    TOPIC_DEFAULTS_FIXTURE_DIR
} from '../test/constants.js';

let registry: Registry;

beforeAll(async () => {
    registry = await discover(COMMANDS_FIXTURE_DIR);
});

describe('resolve', () => {
    test('words are matched greedily and the rest stays as the command arguments', () => {
        expect(resolve(registry, ['math', 'add', '1', '2'])).toMatchObject({
            kind: RESOLUTION_KIND.COMMAND,
            entry: { id: 'math add' },
            rest: ['1', '2']
        });
    });

    test('"topic:command" resolves to the same command', () => {
        expect(resolve(registry, ['math:add', '1', '2'])).toMatchObject({
            kind: RESOLUTION_KIND.COMMAND,
            entry: { id: 'math add' },
            rest: ['1', '2']
        });
    });

    test('a declared alias resolves to its command', () => {
        expect(resolve(registry, ['m:add', '1'])).toMatchObject({
            kind: RESOLUTION_KIND.COMMAND,
            entry: { id: 'math add' },
            rest: ['1']
        });
    });

    test('flags end the words that name the command', () => {
        expect(resolve(registry, ['hello', '--json'])).toMatchObject({
            kind: RESOLUTION_KIND.COMMAND,
            entry: { id: 'hello' },
            rest: ['--json']
        });
    });

    test('a topic name alone resolves to the topic', () => {
        expect(resolve(registry, ['math'])).toMatchObject({
            kind: RESOLUTION_KIND.TOPIC,
            topic: { id: 'math' }
        });
    });

    test('"topic help" resolves to the topic', () => {
        expect(resolve(registry, ['math', 'help'])).toMatchObject({
            kind: RESOLUTION_KIND.TOPIC,
            topic: { id: 'math' }
        });
    });

    test('a word after a topic that is not one of its commands is unknown', () => {
        expect(resolve(registry, ['math', 'nope'])).toEqual({
            kind: RESOLUTION_KIND.UNKNOWN,
            name: 'math nope'
        });
    });

    test('a file starting with an underscore is not a command', () => {
        expect(resolve(registry, ['_helper'])).toEqual({
            kind: RESOLUTION_KIND.UNKNOWN,
            name: '_helper'
        });
    });
});

describe('suggest', () => {
    test('the closest name is suggested for a likely typo', () => {
        expect(suggest(registry, 'helo')).toBe('hello');
    });

    test('an alias can be the suggestion', () => {
        expect(suggest(registry, 'm:ad')).toBe('m:add');
    });

    test('nothing is suggested when no name is close', () => {
        expect(suggest(registry, 'completely-different')).toBeUndefined();
    });
});

describe('closestName', () => {
    let hints: Registry;

    beforeAll(async () => {
        hints = await discover(HINTS_FIXTURE_DIR);
    });

    test('answers the nearest name with its edit distance, however far', () => {
        expect(closestName(hints, 'bugzzzzz')).toEqual({ name: 'bug', distance: 5 });
    });

    test('of two names as near, answers the first listed', () => {
        expect(closestName(hints, 'zzz', ['zzy', 'zzx'])).toEqual({ name: 'zzy', distance: 1 });
    });
});

describe('clearTypo', () => {
    let hints: Registry;

    beforeAll(async () => {
        hints = await discover(HINTS_FIXTURE_DIR);
    });

    test('a name one edit away is a clear typo', () => {
        expect(clearTypo(hints, 'db stats')).toBe('db status');
    });

    test('the only name it starts wins over a nearer spelling', () => {
        expect(clearTypo(hints, 'con')).toBe('configure');
    });

    test('a name that is both a command and a topic is one name the start can give', () => {
        expect(clearTypo(hints, 'depl')).toBe('deploy');
    });

    test('a name as far as the typed word is long is not a clear typo', () => {
        expect(clearTypo(hints, 'x')).toBeUndefined();
    });

    test('the start of two names is not a clear typo', () => {
        expect(clearTypo(hints, 'sta')).toBeUndefined();
    });

    test('the start of a topic gives the topic, not one of its commands', () => {
        expect(clearTypo(hints, 'exper')).toBe('experiments');
    });

    test('the start of a command in a topic gives the command', () => {
        expect(clearTypo(hints, 'db sta')).toBe('db status');
    });
});

describe('typedWords', () => {
    test('are the words from the unknown one up to the first flag', () => {
        expect(typedWords(registry, ['math', 'no', 'such', '--x', 'y'], 'math no')).toEqual([
            'no',
            'such'
        ]);
    });
});

describe('splitLeadingFlags', () => {
    test('separates the flags typed before the command name', () => {
        expect(splitLeadingFlags(['--json', '-y', 'math', 'add', '1'])).toEqual({
            leading: ['--json', '-y'],
            rest: ['math', 'add', '1']
        });
    });

    test('leaves a command line that starts with a word alone', () => {
        expect(splitLeadingFlags(['math', '--json'])).toEqual({
            leading: [],
            rest: ['math', '--json']
        });
    });

    test('a line of only flags has nothing left over', () => {
        expect(splitLeadingFlags(['--json'])).toEqual({ leading: ['--json'], rest: [] });
    });

    test('-- ends the leading flags', () => {
        expect(splitLeadingFlags(['--json', '--', '--other'])).toEqual({
            leading: ['--json'],
            rest: ['--', '--other']
        });
    });

    test('the word after --log is its value and stays with the leading flags', () => {
        expect(splitLeadingFlags(['--log', 'b.log', 'math', 'add'])).toEqual({
            leading: ['--log', 'b.log'],
            rest: ['math', 'add']
        });
    });

    test('--log=file is one leading token', () => {
        expect(splitLeadingFlags(['--log=b.log', 'math'])).toEqual({
            leading: ['--log=b.log'],
            rest: ['math']
        });
    });

    test('--log at the end has no value to take', () => {
        expect(splitLeadingFlags(['--log'])).toEqual({ leading: ['--log'], rest: [] });
    });

    test('an empty line is empty on both sides', () => {
        expect(splitLeadingFlags([])).toEqual({ leading: [], rest: [] });
    });
});

describe('isGlobalFlagToken', () => {
    test.each([
        { token: '--help' },
        { token: '--json' },
        { token: '--yes' },
        { token: '-h' },
        { token: '-y' }
    ])('$token is global', ({ token }) => {
        expect(isGlobalFlagToken(token)).toBe(true);
    });

    test('a flag of some command is not global', () => {
        expect(isGlobalFlagToken('--shout')).toBe(false);
    });
});

describe('topic aliases and defaults', () => {
    let topics: Registry;

    beforeAll(async () => {
        topics = await discover(TOPIC_DEFAULTS_FIXTURE_DIR);
    });

    test.each([
        { name: 'data status', argv: ['data', 'status'] },
        { name: 'data:status', argv: ['data:status'] },
        { name: 'db status', argv: ['db', 'status'] }
    ])('$name resolves to the command', ({ argv }) => {
        expect(resolve(topics, argv)).toMatchObject({ entry: { id: 'db status' } });
    });

    test('resolve never applies a default', () => {
        expect(resolve(topics, ['data'])).toMatchObject({
            kind: RESOLUTION_KIND.TOPIC,
            topic: { id: 'db' }
        });
    });

    test('a topic alias typed first becomes the words of its topic', () => {
        expect(expandTopicAlias(topics, ['data', 'status'])).toEqual(['db', 'status']);
    });

    test('a topic alias after the first word is not expanded', () => {
        expect(expandTopicAlias(topics, ['x', 'data'])).toEqual(['x', 'data']);
    });

    test('a command alias wins over the topic alias expansion', () => {
        const clash = { ...topics, aliases: new Map([['data', 'db reset']]) };

        expect(resolve(clash, ['data'])).toMatchObject({ entry: { id: 'db reset' } });
    });

    test('a typo of a topic alias suggests the alias', () => {
        expect(suggest(topics, 'dta')).toBe('data');
    });

    const typed = (...rest: string[]) => resolveCall(topics, { leading: [], rest });

    test('a call of a topic with a default is its command, with what followed', () => {
        expect(typed('data', 'foo', '--json')).toMatchObject({
            kind: RESOLUTION_KIND.COMMAND,
            entry: { id: 'db status' },
            rest: ['foo', '--json']
        });
    });

    test('a call that asks for help stays at the topic', () => {
        expect(typed('db', '-h')).toMatchObject({ kind: RESOLUTION_KIND.TOPIC });
    });

    test('a help flag typed before the topic stays at the topic too', () => {
        expect(resolveCall(topics, { leading: ['--help'], rest: ['db'] })).toMatchObject({
            kind: RESOLUTION_KIND.TOPIC
        });
    });

    test('a word close to a child is a typo with that child suggested', () => {
        expect(typed('db', 'statsu')).toEqual({
            kind: RESOLUTION_KIND.TYPO,
            name: 'db statsu',
            suggestion: 'db status'
        });
    });

    test('a word after a flag of the command is not guarded', () => {
        expect(typed('db', '--verbose', 'statsu')).toMatchObject({ kind: RESOLUTION_KIND.COMMAND });
    });

    test('words outside any topic are unknown', () => {
        expect(typed('nothing')).toEqual({ kind: RESOLUTION_KIND.UNKNOWN, name: 'nothing' });
    });
});
