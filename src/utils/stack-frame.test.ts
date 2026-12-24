import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, test } from 'vitest';

import { commandFrame } from './stack-frame.js';

const commandsDir = path.resolve('project', 'commands');

const urlOf = (...parts: string[]): string => pathToFileURL(path.resolve('project', ...parts)).href;

const stackOf = (...frames: string[]): string =>
    ['TypeError: nothing to read', ...frames.map((frame) => `    at ${frame}`)].join('\n');

describe('commandFrame', () => {
    test.each([
        { name: 'a named function', frame: `run (${urlOf('commands', 'db', 'reset.js')}:12:5)` },
        { name: 'a bare frame', frame: `${urlOf('commands', 'db', 'reset.js')}:12:5` },
        { name: 'an async frame', frame: `async ${urlOf('commands', 'db', 'reset.js')}:12:5` }
    ])('reads $name', ({ frame }) => {
        expect(commandFrame(stackOf(frame), commandsDir)).toBe('commands/db/reset.js:12:5');
    });

    test('takes the first frame inside the folder, past the ones outside it', () => {
        const stack = stackOf(
            `read (${urlOf('lib', 'disk.js')}:1:1)`,
            `help (${urlOf('commands', '_helpers.js')}:3:7)`,
            `run (${urlOf('commands', 'hello.js')}:9:9)`
        );

        expect(commandFrame(stack, commandsDir)).toBe('commands/_helpers.js:3:7');
    });

    test('decodes the url of a path with spaces and brackets', () => {
        const stack = stackOf(`run (${urlOf('commands', 'my (old) file.js')}:2:4)`);

        expect(commandFrame(stack, commandsDir)).toBe('commands/my (old) file.js:2:4');
    });

    test('finds nothing when no frame is inside the folder', () => {
        const stack = stackOf(`read (${urlOf('lib', 'disk.js')}:1:1)`, 'node:internal/x:1:1');

        expect(commandFrame(stack, commandsDir)).toBeUndefined();
    });

    test('does not read a frame out of the message', () => {
        const stack = `Error: see ${urlOf('commands', 'hello.js')}:1:1`;

        expect(commandFrame(stack, commandsDir)).toBeUndefined();
    });
});
