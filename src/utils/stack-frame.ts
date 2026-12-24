import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FRAME_PATH_SEPARATOR, NEWLINE, STACK_FRAME_PATTERN } from '../constants.js';
import type { CommandFrameFn, StackFrame } from '../models.js';
import { relativeInside } from './points-outside.js';

/** The file, line and column of a line of a stack, when it is a frame of an ES module. */
function readFrame(text: string): StackFrame | undefined {
    const [, url, line, column] = STACK_FRAME_PATTERN.exec(text) ?? [];

    if (url === undefined || !URL.canParse(url)) {
        return undefined;
    }

    return { file: fileURLToPath(url), line: line ?? '', column: column ?? '' };
}

/**
 * Where in the commands folder a stack goes through: the first frame whose file is inside it, as
 * `commands/db/reset.js:12:5`, relative to the folder that holds the commands folder and with `/`
 * on every platform. Undefined when no frame is inside it. `commandsDir` is a real path, as the
 * frames of Node are.
 */
export const commandFrame: CommandFrameFn = (stack, commandsDir) => {
    const frame = stack
        .split(NEWLINE)
        .map(readFrame)
        .find((read) => read && relativeInside(read.file, commandsDir) !== undefined);

    if (!frame) {
        return undefined;
    }

    const relative = path.relative(path.dirname(commandsDir), frame.file);
    const printed = relative.split(path.sep).join(FRAME_PATH_SEPARATOR);

    return `${printed}:${frame.line}:${frame.column}`;
};
